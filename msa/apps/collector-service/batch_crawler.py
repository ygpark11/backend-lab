import queue
import random
import os
import time
import re
import threading
import logging
import traceback
import gc
import hmac
import json
import zlib
from collections import Counter
from logging.handlers import RotatingFileHandler
from typing import Optional
from datetime import datetime
from urllib.parse import parse_qs, urlparse

# [Playwright Imports]
from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeoutError
from flask import Flask, jsonify, request
import requests
import ranking_crawler
import rating_worker
import browser_common
import ssr_product

# --- [1. 설정 및 로깅 초기화] ---
if not os.path.exists('logs'):
    os.makedirs('logs')

log_formatter = logging.Formatter('%(asctime)s [%(levelname)s] %(message)s', datefmt='%Y-%m-%d %H:%M:%S')
file_handler = RotatingFileHandler('logs/crawler.log', maxBytes=10*1024*1024, backupCount=5)
file_handler.setFormatter(log_formatter)
console_handler = logging.StreamHandler()
console_handler.setFormatter(log_formatter)

logger = logging.getLogger("PS-Collector")
logger.setLevel(logging.INFO)
if not logger.handlers:
    logger.addHandler(file_handler)
    logger.addHandler(console_handler)
logger.propagate = False

metadata_logger = logging.getLogger("Metadata-Worker")
metadata_logger.setLevel(logging.INFO)
if not metadata_logger.handlers:
    metadata_logger.addHandler(file_handler)
    metadata_logger.addHandler(console_handler)
metadata_logger.propagate = False

ranking_logger = logging.getLogger("Ranking-Crawler")
ranking_logger.setLevel(logging.INFO)
if not ranking_logger.handlers:
    ranking_logger.addHandler(file_handler)
    ranking_logger.addHandler(console_handler)
ranking_logger.propagate = False

logging.getLogger('werkzeug').setLevel(logging.ERROR)

app = Flask(__name__)
session = requests.Session()
session.headers.update({'Connection': 'keep-alive'})

BASE_URL = os.getenv("API_BASE_URL", "http://localhost:8080")
JAVA_API_URL = f"{BASE_URL}/api/v1/games/collect"
TARGET_API_URL = f"{BASE_URL}/api/v1/games/targets"
INSIGHT_REFRESH_API_URL = f"{BASE_URL}/api/v1/games/batch-complete"
INTERNAL_SYNC_URL = f"{BASE_URL}/api/internal/scraping/candidates/sync"
INTERNAL_CALLBACK_URL = f"{BASE_URL}/api/internal/scraping/callback"
DISCORD_WEBHOOK_URL = os.getenv("DISCORD_WEBHOOK_URL")
CRAWLER_SECRET_KEY = os.getenv("CRAWLER_SECRET_KEY", "")
SITE_BASE_URL = os.getenv("SITE_BASE_URL", "")

CURRENT_MODE = os.getenv("CRAWLER_MODE", "LOW").upper()
CONFIG = {
    "LOW": {
        "restart_interval": 15,
        "timeout": 40000,
        "sleep_min": 2.0,
        "sleep_max": 4.0,
        "block_fonts": True,
    },
    "HIGH": {
        "restart_interval": 200,
        "timeout": 30000,
        "sleep_min": 1.0,
        "sleep_max": 3.0,
        "block_fonts": False,
    }
}
CONF = CONFIG.get(CURRENT_MODE, CONFIG["LOW"])
MAX_BATCH_SEC = 10 * 3600  # 10시간: 정상 배치 최대 소요 초과 시 교착으로 판단
logger.info(f"🔧 Crawler Config: {CURRENT_MODE} | Engine: Playwright (Manual Stealth)")

SHARD_ID = int(os.getenv('SHARD_ID', '0'))
SHARD_TOTAL = int(os.getenv('SHARD_TOTAL', '1'))
logger.info(f"🔧 Shard Config: SHARD_ID={SHARD_ID}, SHARD_TOTAL={SHARD_TOTAL}")

# [글로벌 상태 및 스레드 락]
urgent_queue = queue.Queue()
active_requests = set()
crawler_lock = threading.Lock()
is_batch_running = False
is_vip_running = False
is_ranking_running = False
is_rating_running = False

# --- [2. 브라우저 매니저 (1코어 1기가 메모리 최적화)] ---
# 이미지·미디어·CSS는 항상 차단, LOW 모드에서는 폰트까지 차단
# (CSS 차단 시 DOM 셀렉터 기반 추출에는 영향 없음 → 메모리·로딩 시간 절감)
BLOCKED_RESOURCE_TYPES = {"image", "media", "stylesheet"} | ({"font"} if CONF.get("block_fonts") else set())

class BrowserManager(browser_common.BrowserManager):
    def __init__(self, p):
        super().__init__(
            p,
            restart_interval=CONF["restart_interval"],
            launch_args=browser_common.chromium_args(256, extra=("--disable-setuid-sandbox", "--disable-extensions")),
            logger=logger,
            context_options={"locale": "ko-KR", "timezone_id": "Asia/Seoul"},
        )

def setup_page(context):
    return browser_common.setup_page(context, CONF['timeout'], BLOCKED_RESOURCE_TYPES)

# --- [3. 공통 유틸리티 및 검증] ---
def human_like_delay(min_sec=None, max_sec=None):
    s_min = min_sec if min_sec is not None else CONF["sleep_min"]
    s_max = max_sec if max_sec is not None else CONF["sleep_max"]
    time.sleep(random.uniform(s_min, s_max))

def human_like_scroll(page):
    try:
        page.evaluate("window.scrollBy(0, document.body.scrollHeight / 4)")
        human_like_delay(1, 2)
        page.evaluate("window.scrollBy(0, document.body.scrollHeight / 3)")
        human_like_delay(0.5, 1.5)
    except: pass

def verify_secret(req_data):
    if not CRAWLER_SECRET_KEY:
        logger.error("CRAWLER_SECRET_KEY가 설정되지 않아 내부 요청을 거부합니다.")
        return False
    # X-Internal-Secret 헤더 우선 검증 (롤링 배포 중 하위 호환을 위해 본문 secretKey 폴백 허용)
    provided = request.headers.get('X-Internal-Secret') or (req_data.get('secretKey') if isinstance(req_data, dict) else None)
    if not isinstance(provided, str) or not provided:
        return False
    return hmac.compare_digest(provided, CRAWLER_SECRET_KEY)


# --- [4. Python 레벨 워치독 (Playwright 이벤트 루프 교착 안전망)] ---
# Playwright timeout(40s) + 1회 재시도(40s) + 여유(20s) = 100s
CRAWL_WATCHDOG_SEC = 100

def run_with_watchdog(bm, url):
    try:
        page = setup_page(bm.get_context())
    except Exception as e:
        logger.error(f"[Watchdog] 페이지 생성 실패: {e}")
        return None

    result = [None]
    done = threading.Event()
    watchdog_fired = threading.Event()

    def _watchdog():
        if not done.wait(timeout=CRAWL_WATCHDOG_SEC):
            logger.error(
                f"[Watchdog] {CRAWL_WATCHDOG_SEC}s 초과! 이벤트 루프 교착 의심 → "
                f"브라우저 강제 종료 시도: {url.split('/')[-1][:20]}"
            )
            watchdog_fired.set()

            # Playwright sync API는 greenlet 바인딩으로 다른 스레드에서 close() 호출 불가.
            # SIGKILL로 Chromium을 종료하면 main thread의 blocking Playwright call이
            # exception으로 unblock되어 자연스럽게 finally → bm 재시작 경로로 진입.
            browser_common.kill_chromium(logger)

            if not done.wait(timeout=10):
                logger.error("[Watchdog] SIGKILL 후 10초 경과, main thread 여전히 blocking")

    threading.Thread(target=_watchdog, daemon=True).start()

    try:
        result[0] = crawl_detail_and_send(page, url)
    except Exception as e:
        logger.error(f"Crawl error {url}: {e}")
    finally:
        done.set()
        try: page.close()
        except: pass

        if watchdog_fired.is_set():
            logger.warning("[Watchdog] 브라우저 재시작 중...")
            try: bm.browser.close()
            except: pass
            bm.browser = None
            bm.context = None
            gc.collect()
            time.sleep(3)
            try:
                bm.browser, bm.context = bm._create_browser()
                bm.request_count = 0
                logger.info("[Watchdog] 브라우저 재시작 완료.")
            except Exception as e:
                logger.error(f"[Watchdog] 브라우저 재시작 실패: {e}")

        bm.increment()

    return result[0]


# --- [5. VIP 새치기 로직 (안전한 콜백 처리)] ---
def check_and_run_vip(bm):
    global active_requests
    while True:
        # empty() 확인 후 get()은 다른 소비자가 먼저 꺼내 가면 무한 대기 → get_nowait()로 원자적 소비
        try:
            item = urgent_queue.get_nowait()
        except queue.Empty:
            break
        req_id, ps_store_id = item['request_id'], item['ps_store_id']

        logger.info(f"[VIP 새치기 발동!] 유저 요청 {ps_store_id} 즉시 수집 중...")
        context = bm.get_context()
        page = setup_page(context)

        status = "FAIL"
        error_msg = "Unknown"
        try:
            target_url = f"https://store.playstation.com/ko-kr/product/{ps_store_id}"
            res = crawl_detail_and_send(page, target_url, verbose=True)
            if res and not res.get("is_delisted"):
                status = "SUCCESS"
                error_msg = None
            else:
                error_msg = "단종 또는 데이터 파싱 실패"
        except Exception as e:
            error_msg = str(e)
        finally:
            try: page.close()
            except: pass
            bm.increment()

        callback_payload = {"requestId": req_id, "status": status, "errorMessage": error_msg}
        try:
            requests.post(INTERNAL_CALLBACK_URL, json=callback_payload, headers={"X-Internal-Secret": CRAWLER_SECRET_KEY}, timeout=10)
            logger.info(f"[VIP 콜백 완료] {status}")
        except Exception as e:
            logger.error(f"[VIP 콜백 실패] {e}")

        try: active_requests.remove(req_id)
        except: pass

def try_start_vip_worker() -> bool:
    """대기 중인 VIP 요청이 있고 브라우저를 쓰는 작업이 없을 때만 VIP 전담 워커를 기동한다.

    배치·랭킹 실행 중에는 각 루프가 check_and_run_vip로 큐를 직접 소비하므로 워커를 띄우지 않는다.
    (브라우저 2개 동시 기동 및 큐 경합 방지)
    crawler_lock은 재진입 불가이므로 락을 잡은 상태에서 호출하면 안 된다.
    """
    global is_vip_running
    with crawler_lock:
        if urgent_queue.empty():
            return False
        if is_vip_running or is_batch_running or is_ranking_running or is_rating_running:
            return False
        is_vip_running = True  # 락 안에서 선점 → 워커 중복 기동 방지

    threading.Thread(target=run_vip_only_logic, daemon=True).start()
    return True

def run_vip_only_logic():
    """try_start_vip_worker()가 is_vip_running을 선점한 뒤에만 호출된다."""
    global is_vip_running

    completed = False
    try:
        with sync_playwright() as p:
            bm = BrowserManager(p)
            check_and_run_vip(bm)
            time.sleep(1)
            bm.close()
        completed = True
    except Exception as e:
        logger.error(f"[VIP Worker] 전담 엔진 오류: {e}")
    finally:
        with crawler_lock:
            is_vip_running = False
        logger.info("[VIP Worker] 모든 새치기 처리 완료. 전담 엔진 종료.")

    # 종료 처리(브라우저 close 등) 중 도착한 요청 회수.
    # 엔진 자체가 실패한 경우엔 즉시 재기동 루프를 피하고 다음 트리거 시점에 처리한다.
    if completed and try_start_vip_worker():
        logger.info("[VIP Worker] 종료 중 도착한 요청 처리를 위해 재기동")

def crawl_ps_plus_prices_no_click(bm):
    logger.info("[Post-Phase] PS-Plus 구독권 가격 수집 시작")
    target_url = "https://www.playstation.com/ko-kr/ps-plus/"
    result_data = {}

    try:
        context = bm.get_context()
        page = setup_page(context)

        page.goto(target_url, wait_until="domcontentloaded", timeout=30000)
        page.wait_for_selector(".service-hub-tier-selector", state="attached", timeout=30000)

        # <script type="application/json"> 태그에서 직접 추출
        # MFE JS 렌더링 완료 여부와 무관하게 서버사이드 렌더링된 JSON을 즉시 파싱
        script_data = page.evaluate("""
            () => {
                const results = {};
                document.querySelectorAll('script[type="application/json"]').forEach(s => {
                    try {
                        const data = JSON.parse(s.textContent);
                        const tierId = data.args && data.args.tierId;
                        if (!tierId) return;
                        const cache = data.cache && data.cache.ROOT_QUERY;
                        if (!cache) return;
                        for (const [key, val] of Object.entries(cache)) {
                            if (!key.startsWith('tierSelectorOffersRetrieve') || !val || !val.offers) continue;
                            const hasPrice = val.offers.some(o => o.price && o.price.basePriceValue !== undefined);
                            if (!hasPrice) continue;
                            if (!results[tierId]) results[tierId] = {};
                            val.offers.forEach(offer => {
                                if (!offer.duration || !offer.price) return;
                                const base = offer.price.basePriceValue;
                                const sale = offer.price.discountedValue;
                                const endDate = offer.price.promotionEndDate || null;
                                const entry = { base, sale, endDate };
                                // 할인 중인데 promotionEndDate가 누락된 경우 원인 파악용 원본 스냅샷 첨부
                                if (sale != null && base != null && sale < base && !endDate) {
                                    entry.rawOffer = offer;
                                }
                                results[tierId][String(offer.duration.value)] = entry;
                            });
                        }
                    } catch(e) {}
                });
                return results;
            }
        """)

        tier_map = {"TIER_10": "ESSENTIAL", "TIER_20": "SPECIAL", "TIER_30": "DELUXE"}
        duration_map = {
            "1":  ("price1Month",  "originalPrice1Month",  "saleEndDate1Month"),
            "3":  ("price3Month",  "originalPrice3Month",  "saleEndDate3Month"),
            "12": ("price12Month", "originalPrice12Month", "saleEndDate12Month"),
        }
        missing_end_date_cases = []
        sample_raw_offer = None

        for tier_id, tier_name in tier_map.items():
            tier_offers = script_data.get(tier_id, {})
            if not tier_offers:
                logger.warning(f"[{tier_name}] 구독 데이터를 찾을 수 없습니다.")
                continue

            tier_prices = {}
            for months_str, offer in tier_offers.items():
                if months_str not in duration_map:
                    continue
                price_key, orig_key, end_key = duration_map[months_str]
                sale_price = offer["sale"]
                base_price = offer["base"]

                sale_end_date = None
                end_date_raw = offer.get("endDate")
                if end_date_raw:
                    m = re.search(r'(\d{4})-(\d{2})-(\d{2})', str(end_date_raw))
                    if m:
                        sale_end_date = f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
                    else:
                        logger.warning(f"[{tier_name}] {price_key} 프로모션 종료일 파싱 실패: {end_date_raw}")

                if sale_price is not None and base_price is not None and sale_price < base_price and sale_end_date is None:
                    raw_offer = offer.get("rawOffer")
                    if sample_raw_offer is None and raw_offer:
                        sample_raw_offer = (tier_name, months_str, raw_offer)
                    missing_end_date_cases.append(f"{tier_name} {months_str}M ({sale_price:,}/{base_price:,})")
                    logger.warning(
                        f"[{tier_name}] {months_str}개월 할인 중이나 promotionEndDate 누락 "
                        f"({sale_price:,}/{base_price:,}) | raw={json.dumps(raw_offer, ensure_ascii=False)[:800]}"
                    )

                tier_prices[price_key] = sale_price
                tier_prices[orig_key] = base_price
                tier_prices[end_key] = sale_end_date

            result_data[tier_name] = tier_prices
            logger.info(f"[{tier_name}] 파싱 완료: {tier_prices}")

        logger.info(f"구독권 파싱 완료: {result_data}")

        if missing_end_date_cases and SHARD_ID == 0:
            sample_block = ""
            if sample_raw_offer:
                s_tier, s_months, s_raw = sample_raw_offer
                offer_keys = list(s_raw.keys()) if isinstance(s_raw, dict) else []
                price_obj = s_raw.get("price") if isinstance(s_raw, dict) else None
                price_json = json.dumps(price_obj, ensure_ascii=False)[:700]
                sample_block = (
                    f"\n**🔍 샘플({s_tier} {s_months}M) offer 키:** `{offer_keys}`\n"
                    f"**📦 offer.price 원본:**\n```json\n{price_json}\n```"
                )
            send_discord_alert(
                f"## ⚠️ [PS-Tracker] PS Plus 할인 종료일 누락 감지\n"
                f"**🕒 시각:** {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n"
                f"**📋 대상:** {', '.join(missing_end_date_cases)}\n"
                f"할인가가 감지되었으나 `promotionEndDate`가 비어 있습니다. 소니 SSR JSON 구조 변경 여부를 확인하세요."
                f"{sample_block}"
            )

        api_url = f"{BASE_URL}/api/v1/subscriptions/ps-plus/collect"
        res = session.post(
            api_url,
            json={"data": result_data},
            headers={"X-Internal-Secret": CRAWLER_SECRET_KEY},
            timeout=30
        )

        if res.status_code == 200:
            logger.info("PS Plus 가격 백엔드 전송 완료!")
        else:
            logger.error(f"백엔드 전송 실패 ({res.status_code}): {res.text}")

    except Exception as e:
        logger.error(f"PS-Plus 파싱 중 에러 발생: {e}")
    finally:
        try: page.close()
        except: pass
        bm.increment()

def crawl_ps_plus_monthly_games(bm):
    logger.info("[PS-Plus Monthly] 월간 무료 게임 수집 시작")
    target_url = "https://www.playstation.com/ko-kr/ps-plus/whats-new/"
    base_url = "https://www.playstation.com"
    scraped_games = []

    try:
        context = bm.get_context()
        page = setup_page(context)

        page.goto(target_url, wait_until="domcontentloaded", timeout=30000)
        section_locator = page.locator(".cmp-experiencefragment--wn-latest-monthly-games-content")
        boxes_locator = section_locator.locator(".box:has(a.btn--cta[href*='/games/'])")
        boxes_count = boxes_locator.count()

        logger.info(f"발견된 게임 카드 수: {boxes_count}개")

        for i in range(boxes_count):
            box = boxes_locator.nth(i)
            title_loc = box.locator("h3.txt-style-medium-title")
            title = title_loc.text_content().strip() if title_loc.count() > 0 else "Unknown Title"

            link_loc = box.locator("a.btn--cta")
            slug = link_loc.get_attribute("href") if link_loc.count() > 0 else None

            img_loc = box.locator(".media-block--image")
            image_url = img_loc.get_attribute("data-src") if img_loc.count() > 0 else None

            if slug:
                scraped_games.append({
                    "benefitType": "ESSENTIAL",
                    "title": title,
                    "slug": slug,
                    "imageUrl": image_url
                })

        logger.info("[Step 2] 상세 페이지 진입 및 ps_store_id 추출 시작")

        valid_games = []
        for game in scraped_games:
            detail_url = base_url + game["slug"]
            page.goto(detail_url, wait_until="domcontentloaded", timeout=30000)
            human_like_delay(1.0, 2.5)

            wishlist_btn = page.locator('button[data-qa="wishlistToggle"]')
            try:
                wishlist_btn.first.wait_for(state="attached", timeout=30000)
                meta_str = wishlist_btn.first.get_attribute("data-telemetry-meta")
                if meta_str:
                    meta_json = json.loads(meta_str)
                    game["psStoreId"] = meta_json.get("productId")
                    valid_games.append(game)
                    logger.info(f"성공! ps_store_id 획득: {game['psStoreId']}")
            except Exception as e:
                logger.warning(f"찜 버튼 파싱 실패: {game['title']}")

        # 백엔드로 전송
        if valid_games:
            api_url = f"{BASE_URL}/api/v1/subscriptions/benefits/collect"
            payload = {"benefits": valid_games}

            res = session.post(api_url, json=payload, headers={"X-Internal-Secret": CRAWLER_SECRET_KEY}, timeout=30)
            if res.status_code == 200:
                logger.info("PS Plus 월간 게임 백엔드 전송 완료!")
            else:
                logger.error(f"백엔드 전송 실패 ({res.status_code}): {res.text}")

    except Exception as e:
        logger.error(f"PS-Plus 월간 게임 파싱 중 에러 발생: {e}")
    finally:
        try: page.close()
        except: pass
        bm.increment()

def crawl_ps_plus_catalog_games(bm):
    logger.info("[PS-Plus Catalog] 이번 달 스페셜 카탈로그 신작 수집 시작")
    target_url = "https://www.playstation.com/ko-kr/ps-plus/whats-new/"
    base_url = "https://www.playstation.com"
    scraped_games = []

    try:
        context = bm.get_context()
        page = setup_page(context)

        page.goto(target_url, wait_until="domcontentloaded", timeout=30000)

        catalog_carousel = page.locator("div.carousel").nth(1)
        catalog_cards = catalog_carousel.locator("a.card:not(.simple-carousel-clone)")
        boxes_count = catalog_cards.count()

        logger.info(f"발견된 카탈로그 게임 카드 수: {boxes_count}개")

        for i in range(boxes_count):
            card = catalog_cards.nth(i)

            title_loc = card.locator("h5.txt-block-utility__title")
            title = title_loc.text_content().strip() if title_loc.count() > 0 else "Unknown Title"

            slug = card.get_attribute("href")

            img_loc = card.locator("picture.media-block__img source").first
            image_url = img_loc.get_attribute("srcset") if img_loc.count() > 0 else None
            if image_url and "?" in image_url:
                image_url = image_url.split("?")[0]

            if slug:
                scraped_games.append({
                    "benefitType": "CATALOG",
                    "title": title,
                    "slug": slug,
                    "imageUrl": image_url
                })

        logger.info("[Step 2] 상세 페이지 진입 및 ps_store_id 추출 시작")

        valid_games = []
        for game in scraped_games:
            detail_url = base_url + game["slug"]
            page.goto(detail_url, wait_until="domcontentloaded", timeout=30000)
            human_like_delay(1.0, 2.5)

            wishlist_btn = page.locator('button[data-qa="wishlistToggle"]')
            try:
                wishlist_btn.first.wait_for(state="attached", timeout=30000)
                meta_str = wishlist_btn.first.get_attribute("data-telemetry-meta")
                if meta_str:
                    meta_json = json.loads(meta_str)
                    game["psStoreId"] = meta_json.get("productId")
                    valid_games.append(game)
                    logger.info(f"성공! ps_store_id 획득: {game['psStoreId']}")
            except Exception as e:
                logger.warning(f"찜 버튼 파싱 실패: {game['title']}")

        # 백엔드로 전송
        if valid_games:
            api_url = f"{BASE_URL}/api/v1/subscriptions/benefits/collect"
            payload = {"benefits": valid_games}

            res = session.post(api_url, json=payload, headers={"X-Internal-Secret": CRAWLER_SECRET_KEY}, timeout=30)
            if res.status_code == 200:
                logger.info("PS Plus 카탈로그 게임 백엔드 전송 완료!")
            else:
                logger.error(f"백엔드 전송 실패 ({res.status_code}): {res.text}")

    except Exception as e:
        logger.error(f"PS-Plus 카탈로그 게임 파싱 중 에러 발생: {e}")
    finally:
        try: page.close()
        except: pass
        bm.increment()

# --- [5. Phase 0: 신작 탐사 ] ---
def crawl_phase0_new_releases(bm):
    logger.info("▶️ [Phase 0] 신규 게임(진열장 후보군) 탐사 시작 (1페이지)")
    context = bm.get_context()
    page = setup_page(context)
    candidates = []

    try:
        new_games_url = "https://store.playstation.com/ko-kr/category/e1699f77-77e1-43ca-a296-26d08abacb0f/1"
        page.goto(new_games_url, timeout=CONF['timeout'], wait_until="domcontentloaded")
        human_like_delay(2, 4)
        human_like_scroll(page)

        try:
            page.wait_for_selector("a[href*='/concept/'], a[href*='/product/']", state="attached", timeout=15000)
        except PlaywrightTimeoutError:
            logger.warning("[Phase 0] wait_for_selector 타임아웃 - locator.all()로 직접 수집 시도")

        links = page.locator("a[href*='/concept/'], a[href*='/product/']").all()
        if not links:
            logger.error("[Phase 0] 게임 링크를 찾을 수 없음 - 페이지 로딩 실패")
            return

        for link in links:
            href = link.get_attribute("href")
            if href and ("/concept/" in href or "/product/" in href):
                full_url = f"https://store.playstation.com{href}" if href.startswith('/') else href
                if full_url not in candidates:
                    candidates.append(full_url)

        candidates = candidates[:36]
        logger.info(f"   👀 [Phase 0] 1페이지에서 {len(candidates)}개의 후보군 발굴 성공")

    except Exception as e:
        logger.error(f"[Phase 0] 최신 카테고리 로딩 실패: {e}")
        return
    finally:
        try: page.close()
        except: pass
        bm.increment()

    for href in candidates:
        check_and_run_vip(bm)

        url = href
        context = bm.get_context()
        page = setup_page(context)

        try:
            page.goto(url, timeout=CONF['timeout'], wait_until="domcontentloaded")
            human_like_delay(1, 2)
            human_like_scroll(page)

            if "/concept/" in url:
                # 이미지 URL 추출은 기존 방식 유지 (__NEXT_DATA__ 기반)
                next_data_text = page.evaluate(
                    "() => { const el = document.getElementById('__NEXT_DATA__'); return el ? el.textContent : ''; }"
                )
                image_url_from_html = extract_gamehub_image_url(next_data_text)

                # [신규] mfeCtaMain > wishlistToggle에서 productId 획득
                # 에디션 유무와 무관하게 항상 현재 기본 에디션의 productId를 반환
                ps_store_id = None
                try:
                    wishlist_btn = page.locator("div[data-qa='mfeCtaMain'] button[data-qa='wishlistToggle']")
                    wishlist_btn.wait_for(state="attached", timeout=10000)
                    meta_str = wishlist_btn.get_attribute("data-telemetry-meta")
                    if meta_str:
                        ps_store_id = json.loads(meta_str).get("productId")
                except Exception as e:
                    logger.warning(f"[Phase 0] wishlistToggle 획득 실패: {e}")

                if not ps_store_id:
                    logger.warning(f"[Phase 0 스킵] productId 획득 실패: {url}")
                    continue

                # [신규] 무료 판별: CTA 버튼 data-telemetry-meta의 originalPriceValue 기반
                # span#finalPrice 텍스트는 렌더링 타이밍에 따라 불안정 → 숫자값으로 대체
                try:
                    cta_btn = page.locator("div[data-qa='mfeCtaMain'] button[data-qa='mfeCtaMain#cta#action']")
                    cta_btn.wait_for(state="attached", timeout=10000)
                    meta_str = cta_btn.get_attribute("data-telemetry-meta")
                    if meta_str:
                        meta_json = json.loads(meta_str)
                        price_value = meta_json["productDetail"][0]["productPriceDetail"][0]["originalPriceValue"]
                        if price_value == 0:
                            logger.info(f"[Phase 0 스킵] 무료 게임 판정(F2P/체험판) -> {url}")
                            continue
                except Exception as e:
                    logger.warning(f"[Phase 0] 가격 파싱 실패, 유료로 간주: {e}")

                page.wait_for_selector("[data-qa='mfe-game-title#name']", timeout=25000)
                title = page.locator("[data-qa='mfe-game-title#name']").inner_text().strip()

                image_url = image_url_from_html
                if not image_url:
                    try:
                        img_loc = page.locator("img[data-qa='gameBackgroundImage#heroImage#image']")
                        if img_loc.count() > 0: image_url = img_loc.first.get_attribute("src").split("?")[0]
                    except: pass

                logger.info(f"[Phase 0 등록] 신작 수집소 전송: {title} ({ps_store_id})")
                session.post(INTERNAL_SYNC_URL, json={
                    "psStoreId": ps_store_id,
                    "title": title,
                    "imageUrl": image_url
                }, headers={"X-Internal-Secret": CRAWLER_SECRET_KEY}, timeout=30)

            elif "/product/" in url:
                ps_store_id = url.split('/')[-1]
                page.wait_for_selector("[data-qa='mfe-game-title#name']", timeout=25000)
                title = page.locator("[data-qa='mfe-game-title#name']").inner_text().strip()

                image_url = ""
                try:
                    prod_next_data = page.evaluate(
                        "() => { const el = document.getElementById('__NEXT_DATA__'); return el ? el.textContent : ''; }"
                    )
                    if prod_next_data:
                        image_url = extract_gamehub_image_url(prod_next_data)
                    if not image_url:
                        img_loc = page.locator("img[data-qa='gameBackgroundImage#heroImage#image']")
                        if img_loc.count() > 0: image_url = img_loc.first.get_attribute("src").split("?")[0]
                except: pass

                logger.info(f"[Phase 0 등록] {title} ({ps_store_id})")
                session.post(INTERNAL_SYNC_URL, json={
                    "psStoreId": ps_store_id,
                    "title": title,
                    "imageUrl": image_url
                }, headers={"X-Internal-Secret": CRAWLER_SECRET_KEY}, timeout=30)

        except Exception as e:
            logger.error(f"[Phase 0] {url} 분석 실패: {e}")
        finally:
            try: page.close()
            except: pass
            bm.increment()
    logger.info("[Phase 0] 신규 탐사 프로세스 전체 종료")

def extract_gamehub_image_url(json_text: str) -> str:
    """__NEXT_DATA__ JSON에서 GAMEHUB_COVER_ART 이미지 URL 추출 (Phase 0 신작 후보용).

    ⚠️ 첫 매칭을 반환하므로 연관 상품·Concept 이미지가 잡힐 수 있다.
    상품 상세 수집(crawl_detail_and_send / SSR)에서는 사용하지 말고 ssr_product.pick_image_url을 쓸 것.

    - 일반 JSON: product 페이지 ("role":"GAMEHUB_COVER_ART")
    - 이중 직렬화: concept 페이지 (\"role\":\"GAMEHUB_COVER_ART\")
    """
    # Case 1: 일반 JSON, role → url 순서
    m = re.search(
        r'"role"\s*:\s*"GAMEHUB_COVER_ART"[^}]*?"url"\s*:\s*"(https://image\.api\.playstation\.com/vulcan/[^"]+)"',
        json_text
    )
    if not m:
        # Case 2: 일반 JSON, url → role 순서
        m = re.search(
            r'"url"\s*:\s*"(https://image\.api\.playstation\.com/vulcan/[^"]+)"[^}]*?"role"\s*:\s*"GAMEHUB_COVER_ART"',
            json_text
        )
    if not m:
        # Case 3: 이중 직렬화, role → url 순서
        m = re.search(
            r'\\"role\\"\s*:\s*\\"GAMEHUB_COVER_ART\\"[^}]*?\\"url\\"\s*:\s*\\"(https://image\.api\.playstation\.com/vulcan/[^\\"]+)\\"',
            json_text
        )
    if not m:
        # Case 4: 이중 직렬화, url → role 순서
        m = re.search(
            r'\\"url\\"\s*:\s*\\"(https://image\.api\.playstation\.com/vulcan/[^\\"]+)\\"[^}]*?\\"role\\"\s*:\s*\\"GAMEHUB_COVER_ART\\"',
            json_text
        )
    return m.group(1).split("?")[0] if m else ""

_INVARIANT_NAME_KEY = re.compile(r'"invariantName"\s*:\s*')
_INVARIANT_NAME_KEY_ESCAPED = re.compile(r'\\"invariantName\\"\s*:\s*')
_JSON_DECODER = json.JSONDecoder()

def _find_double_serialized_value_end(text: str, start: int) -> int:
    """이중 직렬화 문자열 값(\\"...\\")의 닫는 \\" 위치를 반환. 못 찾으면 -1.

    바깥 레벨 이스케이프 토큰을 한 겹 해석하면서, 안쪽 문자열 기준으로
    이스케이프되지 않은 따옴표가 나오는 지점을 끝으로 판단한다.
    """
    i, n = start, len(text)
    inner_escape = False
    while i < n:
        token_start = i
        if text[i] == '\\' and i + 1 < n:
            nxt = text[i + 1]
            if nxt == 'u':
                decoded = text[i:i + 6]  # \uXXXX는 따옴표/백슬래시가 아니므로 내용 무관
                i += 6
            else:
                decoded = nxt
                i += 2
        else:
            decoded = text[i]
            i += 1

        if inner_escape:
            inner_escape = False
        elif decoded == '\\':
            inner_escape = True
        elif decoded == '"':
            return token_start
    return -1

def _decode_invariant_name(text: str) -> str | None:
    # 1) 일반 JSON: "invariantName": "..." → JSON 문자열 규칙 그대로 디코딩
    m = _INVARIANT_NAME_KEY.search(text)
    if m:
        try:
            value, _ = _JSON_DECODER.raw_decode(text, m.end())
            if isinstance(value, str):
                return value
        except ValueError as e:
            logger.warning(f"[englishTitle] 일반 JSON 디코딩 실패: {e}")

    # 2) 이중 직렬화(__NEXT_DATA__ 내부 JSON 문자열): \"invariantName\": \"...\"
    #    바깥 레벨을 한 번, 안쪽 레벨을 한 번 디코딩
    m = _INVARIANT_NAME_KEY_ESCAPED.search(text)
    if m and text.startswith('\\"', m.end()):
        value_start = m.end() + 2
        value_end = _find_double_serialized_value_end(text, value_start)
        if value_end != -1:
            try:
                inner_literal = json.loads('"' + text[value_start:value_end] + '"')
                return json.loads('"' + inner_literal + '"')
            except ValueError as e:
                logger.warning(f"[englishTitle] 이중 직렬화 디코딩 실패: {e}")
    return None

def mine_english_title(html_content: str) -> str | None:
    """__NEXT_DATA__ 텍스트에서 invariantName(영문 제목)을 추출해 정제한다.

    문자열은 json 모듈로 디코딩한다. 과거의 encode('utf-8').decode('unicode_escape') 방식은
    비ASCII 문자를 latin-1로 재해석해 é→Ã©, –→â\\x80\\x93 같은 깨짐을 만들었음.
    """
    try:
        # 정제 규칙(스마트 따옴표·™®©·전각&·공백)은 SSR 파서와 공유
        return ssr_product.clean_english_title(_decode_invariant_name(html_content))

    except Exception as e:
        # 예상치 못한 에러 발생 시 크롤러가 죽지 않도록 방어
        logger.warning(f"[englishTitle] 추출 실패: {e}")
        return None

DELISTED_CONFIRM_DELAY_SEC = 2
_REDIRECT_STATUS_CODES = {301, 302, 303, 307, 308}

def _is_off_product_page(url: str) -> bool:
    """상품 페이지를 요청했는데 상품 페이지가 아닌 곳에 도착했는지.

    단종 상품은 스토어가 /ko-kr/error?... 또는 스토어 홈(/ → /ko-kr/pages/latest)으로 리다이렉트한다.
    """
    return "/error" in url or "/product/" not in url

def _store_error_reason(error_url: str) -> str:
    """리다이렉트 사유. 오류 페이지면 파라미터(예: emptyRequiredBatarang/204), 아니면 도착 경로."""
    if "/error" not in error_url:
        return f"홈 리다이렉트 ({urlparse(error_url).path or '/'})"
    qs = parse_qs(urlparse(error_url).query)
    return f"{qs.get('widgetErrorType', ['?'])[0]}/{qs.get('widgetStatusCode', ['?'])[0]}"

def _confirm_delisted(target_url: str) -> bool | None:
    """브라우저 없이 HTTP 1회로 단종 여부 재확인.

    단종 상품은 스토어 서버가 즉시 /error 또는 홈(/)으로 302 리다이렉트하므로 렌더링 없이 판별 가능.
    Returns: True=재확인도 상품 페이지 밖으로 리다이렉트 (단종 확정), False=정상 응답 (일시 오류), None=확인 불가
    """
    time.sleep(DELISTED_CONFIRM_DELAY_SEC)
    try:
        res = requests.get(
            target_url,
            headers={"User-Agent": browser_common.random_user_agent(), "Accept-Language": "ko-KR"},
            allow_redirects=False, timeout=10, stream=True,  # 본문(HTML) 다운로드 생략
        )
        res.close()
    except Exception as e:
        logger.warning(f"[단종 재확인] 요청 실패: {target_url} -> {e}")
        return None

    if res.status_code in _REDIRECT_STATUS_CODES:
        return _is_off_product_page(res.headers.get("Location", ""))
    if res.status_code == 200:
        return False
    logger.warning(f"[단종 재확인] 예상 밖 응답 {res.status_code}: {target_url}")
    return None

def send_collected(payload: dict, via: str = "") -> None:
    """수집 결과를 오리지널 API(JAVA_API_URL)로 전송 (DOM·SSR 공통)."""
    title = payload["title"]
    try:
        res = session.post(JAVA_API_URL, json=payload, headers={"X-Internal-Secret": CRAWLER_SECRET_KEY}, timeout=30)
        if res.status_code == 200: logger.info(f"Sent{via}: {title} ({payload['currentPrice']} KRW)")
        else: logger.error(f"Server Error ({res.status_code}): {title}")
    except Exception as e: logger.error(f"Network Error sending {title}: {e}")

def crawl_detail_and_send(page, target_url, verbose=False):
    try:
        page.goto(target_url, timeout=CONF['timeout'], wait_until="commit")

        if _is_off_product_page(page.url):
            # 리다이렉트 1회만으로 단종 확정하면 스토어 일시 오류까지 오탐됨 → HTTP로 재확인
            reason = _store_error_reason(page.url)
            confirmed = _confirm_delisted(target_url)
            if confirmed:
                logger.warning(f"단종 의심 (URL 리다이렉트, 재확인 일치, 사유 {reason}): {target_url}")
                return {"is_delisted": True, "ps_store_id": target_url.split("/")[-1].split("?")[0]}
            if confirmed is None:
                # 확인 불가 시 오탐 방지를 우선: 오늘은 판정 보류 (미갱신 상태로 남아 다음 배치에서 재시도)
                logger.warning(f"[단종 판정 보류] 재확인 불가 (사유 {reason}): {target_url}")
                return None

            logger.warning(f"[단종 오탐] 일시 오류로 판단 (사유 {reason}) → 재수집: {target_url}")
            page.goto(target_url, timeout=CONF['timeout'], wait_until="commit")
            if _is_off_product_page(page.url):
                logger.warning(f"[단종 판정 보류] 재수집도 리다이렉트 (사유 {_store_error_reason(page.url)}): {target_url}")
                return None

        try:
            page.wait_for_selector("[data-qa='mfe-game-title#name']", state="attached", timeout=30000)
        except PlaywrightTimeoutError:
            try:
                page.reload(wait_until="commit")
                page.wait_for_selector("[data-qa='mfe-game-title#name']", state="attached", timeout=20000)
            except PlaywrightTimeoutError:
                return None

        title = page.locator("[data-qa='mfe-game-title#name']").inner_text().strip()

        # __NEXT_DATA__ 태그만 추출해서 영문 제목 + 이미지 URL 동시 추출 (page.content() 대비 약 2배 경량)
        next_data_text = page.evaluate(
            "() => { const el = document.getElementById('__NEXT_DATA__'); return el ? el.textContent : ''; }"
        )
        english_title = mine_english_title(next_data_text) if next_data_text else None

        # 이미지는 SSR 파서와 같은 규칙(ssr_product.pick_image_url)으로 '이 상품 자신'의 Apollo 캐시에서만 고른다.
        # (__NEXT_DATA__ 첫 매칭은 DLC·번들에 본편 이미지를 넣는 오염 원인이라 사용하지 않음)
        ps_store_id_for_img = target_url.split("/")[-1].split("?")[0]
        product_scripts = page.evaluate("""
            (key) => Array.from(document.querySelectorAll('script[type="application/json"]'))
                .filter(s => (s.id || '').startsWith('env:') && s.textContent.includes(key))
                .map(s => s.textContent)
        """, f"Product:{ps_store_id_for_img}") or []
        own_product = ssr_product.product_fields_from_texts(product_scripts, ps_store_id_for_img)
        del product_scripts

        publisher = "Batch Crawler"
        if page.locator("[data-qa='mfe-game-title#publisher']").count() > 0:
            publisher = page.locator("[data-qa='mfe-game-title#publisher']").first.inner_text().strip()

        try: page.wait_for_selector("[data-qa^='mfeCtaMain#offer']", timeout=15000)
        except: pass

        product_tags = page.locator("[data-qa^='mfe-game-title#productTag']").all()
        platform_set = set()
        is_ps5_pro_enhanced = False
        for el in product_tags:
            raw_text = el.text_content().strip().upper()
            if "PS5" in raw_text: platform_set.add("PS5")
            if "PS4" in raw_text: platform_set.add("PS4")
            if "VR2" in raw_text: platform_set.add("PS_VR2")
            elif "VR" in raw_text: platform_set.add("PS_VR")
            if not is_ps5_pro_enhanced:
                try:
                    inner = el.inner_text()
                    if "PS5 Pro 성능 향상" in inner or "PS5 Pro Enhanced" in inner:
                        is_ps5_pro_enhanced = True
                except: pass
        platforms = list(platform_set)

        if not is_ps5_pro_enhanced:
            try:
                for el in page.locator("[data-qa^='mfe-compatibility-notices#notices']").all():
                    if "PS5 Pro 성능 향상" in el.inner_text() or "PS5 Pro Enhanced" in el.inner_text():
                        is_ps5_pro_enhanced = True
                        break
            except: pass

        genre_ids = ""
        try: genre_ids = page.locator("[data-qa='gameInfo#releaseInformation#genre-value']").inner_text()
        except: pass

        release_date = None
        try:
            if page.locator("[data-qa='gameInfo#releaseInformation#releaseDate-value']").count() > 0:
                raw_date = page.locator("[data-qa='gameInfo#releaseInformation#releaseDate-value']").first.inner_text().strip()
                parts = raw_date.split("/")
                if len(parts) == 3: release_date = f"{parts[0]}-{parts[1].zfill(2)}-{parts[2].zfill(2)}"
                else: release_date = raw_date.replace("/", "-")
        except: pass

        best_offer_data = None
        min_price = float('inf')
        is_in_catalog_global = False

        for i in range(3):
            try:
                offer_loc = page.locator(f"[data-qa='mfeCtaMain#offer{i}']")
                if not offer_loc.is_visible(): continue

                offer_text = offer_loc.inner_text()
                try:
                    radio = offer_loc.locator("input[type='radio']")
                    if radio.count() > 0 and "UPSELL_PS_PLUS_GAME_CATALOG" in radio.get_attribute("value"):
                        is_in_catalog_global = True
                except: pass

                if not is_in_catalog_global and ("게임 카탈로그" in offer_text or "스페셜에 가입" in offer_text):
                    is_in_catalog_global = True

                try:
                    price_loc = offer_loc.locator(f"[data-qa='mfeCtaMain#offer{i}#finalPrice']")
                    if not price_loc.is_visible(): continue
                    current_price = int(re.sub(r'[^0-9]', '', price_loc.inner_text().strip()))
                    if current_price == 0: continue
                except: continue

                original_price = current_price
                try:
                    orig_loc = offer_loc.locator(f"[data-qa='mfeCtaMain#offer{i}#originalPrice']")
                    if orig_loc.is_visible(): original_price = int(re.sub(r'[^0-9]', '', orig_loc.inner_text()))
                except: pass

                is_plus_exclusive = False
                try:
                    if offer_loc.locator(".psw-c-t-ps-plus").count() > 0: is_plus_exclusive = True
                except: pass

                sale_end_date = None
                try:
                    desc_loc = offer_loc.locator(f"[data-qa='mfeCtaMain#offer{i}#discountDescriptor']")
                    if desc_loc.is_visible():
                        match = re.search(r'(\d{4})[./-](\d{1,2})[./-](\d{1,2})', desc_loc.inner_text())
                        if match: sale_end_date = f"{match.group(1)}-{match.group(2).zfill(2)}-{match.group(3).zfill(2)}"
                except: pass

                if current_price < min_price:
                    min_price = current_price
                    discount_rate = int(round(((original_price - current_price) / original_price) * 100)) if original_price > current_price else 0
                    best_offer_data = {
                        "originalPrice": original_price, "currentPrice": current_price,
                        "discountRate": discount_rate, "saleEndDate": sale_end_date, "isPlusExclusive": is_plus_exclusive
                    }
            except: continue

        if not best_offer_data: return None

        hero_src = None
        try:
            img_loc = page.locator("img[data-qa='gameBackgroundImage#heroImage#image']")
            if img_loc.count() > 0: hero_src = img_loc.first.get_attribute("src")
        except Exception as e:
            logger.warning(f"[image] 히어로 이미지 조회 실패: {e}")
        image_url = ssr_product.pick_image_url(own_product, hero_src)

        ps_store_id = target_url.split("/")[-1].split("?")[0]

        # [Edition Features 추출] 에디션 구성품 목록 (mfeUpsell 영역)
        edition_features = []
        try:
            upsell_section = page.locator('div[data-qa="mfeUpsell"]')
            if upsell_section.count() > 0:
                articles = upsell_section.locator("article")
                for i in range(articles.count()):
                    article = articles.nth(i)

                    link_loc = article.locator("a[href*='/product/']")
                    if link_loc.count() == 0:
                        continue
                    href = link_loc.first.get_attribute("href")
                    if not href:
                        continue
                    if href.split("?")[0].split("/")[-1] != ps_store_id:
                        continue

                    # 무료/데모 에디션 필터링
                    btn_meta = article.locator("button[data-telemetry-meta]")
                    if btn_meta.count() > 0:
                        try:
                            meta_json = json.loads(btn_meta.first.get_attribute("data-telemetry-meta") or "{}")
                            price_detail = meta_json.get("productDetail", [{}])[0].get("productPriceDetail", [{}])[0]
                            if price_detail.get("originalPriceValue", -1) == 0:
                                break
                        except Exception as e:
                            logger.warning(f"[features] 가격 메타 파싱 실패: {e}")

                    features_loc = article.locator("ul[data-qa$='#features'] > li")
                    for j in range(features_loc.count()):
                        text = features_loc.nth(j).text_content().strip()
                        if text:
                            edition_features.append(text)
                    break
        except Exception as e:
            logger.warning(f"[features] 에디션 구성품 추출 실패, 빈 배열로 처리: {e}")

        payload = {
            "psStoreId": ps_store_id, "title": title, "englishTitle": english_title, "publisher": publisher,
            "imageUrl": image_url, "description": "Full Data Crawler", "genreIds": genre_ids, "releaseDate": release_date,
            "originalPrice": best_offer_data["originalPrice"], "currentPrice": best_offer_data["currentPrice"],
            "discountRate": best_offer_data["discountRate"], "saleEndDate": best_offer_data["saleEndDate"],
            "isPlusExclusive": best_offer_data["isPlusExclusive"], "inCatalog": is_in_catalog_global, "platforms": platforms,
            "isPs5ProEnhanced": is_ps5_pro_enhanced, "editionContents": edition_features
        }

        send_collected(payload)
        return payload
    except Exception as e:
        logger.error(f"   Error: {target_url} -> {e}")
        return None


# --- [6-1. 상품 상세 수집: SSR(HTTP) 우선, 실패 시 브라우저(DOM) 대체] ---
# SSR 파서는 그림자 모드(226건, 14개 필드 100% 일치)로 검증 후 메인 경로로 승격.
# - SSR이 결과를 못 내면(리다이렉트·파싱 실패·값 검증 실패·HTTP 이상) 해당 건은 기존 DOM 경로로 처리
#   → 단종 판정·오탐 재확인은 항상 DOM 경로의 기존 로직을 탄다 (SSR 결과만으로 단종 판정하지 않음)
# - 서킷 브레이커: SSR 실패 연속 SSR_BREAKER_THRESHOLD회, 또는 HTTP 403/429(명시적 차단 신호) 1회면
#   이번 배치 잔여는 전부 DOM + 디스코드 즉시 알림
# - SSR_ENABLED=0 이면 전부 DOM (재배포 없이 환경변수로 롤백)
# - SSR_DELAY_MIN/MAX: SSR 요청 간격(초). 도입 초기는 보수적으로(7~11초 ≈ DOM 대비 2배 속도), 안정 확인 후 축소
SSR_ENABLED = os.getenv("SSR_ENABLED", "1") == "1"
SSR_DELAY_MIN = float(os.getenv("SSR_DELAY_MIN", "7"))
SSR_DELAY_MAX = float(os.getenv("SSR_DELAY_MAX", "11"))
SSR_BREAKER_THRESHOLD = 5
_SSR_BLOCK_STATUS = {403, 429}

class DetailCollector:
    def __init__(self) -> None:
        self.ssr_ok = 0
        self.dom_fallback = 0
        self.fail_reasons: Counter = Counter()
        self.consecutive_fail = 0
        self.tripped_at: Optional[str] = None

    def collect(self, bm, url: str):
        if SSR_ENABLED and self.tripped_at is None:
            res = self._try_ssr(url)
            if res is not None:
                return res
        self.dom_fallback += 1
        return run_with_watchdog(bm, url)

    def _try_ssr(self, url: str) -> Optional[dict]:
        pid = url.split("/")[-1].split("?")[0]
        human_like_delay(SSR_DELAY_MIN, SSR_DELAY_MAX)  # DOM(건당 ~20초)과 달리 즉시 끝나므로 간격을 명시적으로 둔다
        status = None
        try:
            fetched = ssr_product.fetch_product_html(url)
            status = fetched.status
            if status != 200:
                res, reason = None, f"HTTP {status}"
            elif _is_off_product_page(fetched.final_url):
                res, reason = None, "리다이렉트"
            else:
                res, reason = ssr_product.parse_product_html(fetched.text, url)
            fetched.text = ""  # 대용량 HTML 즉시 해제
        except Exception as e:
            res, reason = None, f"요청 오류 {type(e).__name__}"

        if res is None:
            self.fail_reasons[reason.split(" (")[0].split(":")[0]] += 1
            self.consecutive_fail += 1
            logger.warning(f"[SSR→DOM] {pid} | {reason}")
            if status in _SSR_BLOCK_STATUS:
                self._trip(f"HTTP {status} 응답 (차단 신호) — {pid}")
            elif self.consecutive_fail >= SSR_BREAKER_THRESHOLD:
                self._trip(f"연속 {self.consecutive_fail}회 실패 (마지막: {reason}) — {pid}")
            return None

        self.consecutive_fail = 0
        self.ssr_ok += 1
        send_collected(res, via="(SSR)")
        return res

    def _trip(self, cause: str) -> None:
        self.tripped_at = datetime.now().strftime("%H:%M")
        logger.error(f"[SSR 서킷 차단] {cause} → 이번 배치 잔여는 DOM으로 수집")
        send_discord_alert(
            f"## ⛔ [PS-Tracker] SSR 차단 의심 (Shard {SHARD_ID}/{SHARD_TOTAL})\n"
            f"**🕒 시각:** {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n"
            f"**🔎 사유:** {cause}\n"
            f"**📊 지금까지:** SSR 성공 {self.ssr_ok} / DOM {self.dom_fallback}\n"
            "→ 이번 배치 남은 상품은 브라우저(DOM)로 계속 수집합니다. "
            "반복되면 이 수집기의 `SSR_ENABLED=0` 또는 `SSR_DELAY_MIN/MAX` 상향을 검토하세요."
        )

    def summary(self) -> str:
        reasons = ", ".join(f"{k} {v}" for k, v in self.fail_reasons.most_common(5)) or "-"
        breaker = f" | ⛔ 서킷 차단 {self.tripped_at}" if self.tripped_at else ""
        return f"SSR {self.ssr_ok} / DOM {self.dom_fallback} (SSR 실패 사유: {reasons}){breaker}"


# --- [7. 유틸리티 (디스코드, 타겟조회, 캐시초기화)] ---
def fetch_update_targets():
    try:
        res = session.get(TARGET_API_URL, headers={"X-Internal-Secret": CRAWLER_SECRET_KEY}, timeout=10)
        if res.status_code == 200:
            targets = res.json()  # [{"id": Long, "url": String}, ...]
            logger.info(f"📥 Received {len(targets)} targets.")
            return targets
    except Exception as e:
        logger.error(f"Connection Error: {e}")
    return []

def send_discord_alert(message: str) -> None:
    """운영 경보 즉시 전송 (실패해도 수집은 계속)."""
    if not DISCORD_WEBHOOK_URL: return
    try:
        res = requests.post(DISCORD_WEBHOOK_URL, json={"content": message[:1900]}, timeout=10)
        if not res.ok:
            logger.error(f"Discord 전송 실패 ({res.status_code}, 경보): {res.text[:300]}")
    except Exception as e: logger.error(f"Failed to send Discord alert: {e}")

def send_discord_summary(total_scanned, deals_list, delisted_games, collect_route=""):
    if not DISCORD_WEBHOOK_URL: return
    try:
        total_deals, total_delisted = len(deals_list), len(delisted_games)
        if total_deals == 0 and total_delisted == 0: return

        message = f"## 📢 [PS-Tracker] 일일 수집 리포트 ({CURRENT_MODE})\n"
        message += f"**🗓️ 날짜:** {datetime.now().strftime('%Y-%m-%d')}\n"
        message += f"**📊 통계:** 총 `{total_scanned}`개 스캔 / **`{total_deals}`**개 할인 감지! 🔥\n"
        if collect_route:
            message += f"**⚙️ 수집 경로:** {collect_route}\n"
        message += "━━━━━━━━━━━━━━━━━━\n"

        if total_delisted > 0:
            message += "🚨 **[주의] 단종 의심 게임 (수동 삭제 필요)** 🚨\n"
            for g in delisted_games:
                game_id = g.get('game_id')
                if game_id and SITE_BASE_URL:
                    message += f"• `{g['ps_store_id']}` → [상세 확인]({SITE_BASE_URL}/games/{game_id})\n"
                else:
                    message += f"• `{g['ps_store_id']}`\n"
            message += "━━━━━━━━━━━━━━━━━━\n"

        if total_deals > 0:
            message += "**🏆 오늘의 Top 5 할인**\n"
            sorted_deals = sorted(deals_list, key=lambda x: x['discountRate'], reverse=True)[:5]
            for i, game in enumerate(sorted_deals, 1):
                sale_price = "{:,}".format(game['currentPrice'])
                plat_str = f" | `{'/'.join(game.get('platforms', []))}`" if game.get('platforms') else ""
                message += f"{i}️⃣ **[{game['discountRate']}%] {game['title']}**\n　 💰 **₩{sale_price}**{plat_str}\n　 ⏳ ~{game['saleEndDate'] or '상시 종료'}\n"
                if i < len(sorted_deals): message += "───\n"
            message += "━━━━━━━━━━━━━━━━━━\n"
            if total_deals > 5: message += f"외 **{total_deals - 5}**개의 할인이 더 있습니다!\n"

        message += "\n[🔗 실시간 최저가 확인하기](https://ps-signal.com)"
        res = requests.post(DISCORD_WEBHOOK_URL, json={"content": message}, timeout=10)
        # 디스코드는 거절 시에도 예외 없이 4xx를 반환 (예: content 2000자 초과 → 400) → 응답 코드로 실패 기록
        if not res.ok:
            logger.error(f"Discord 전송 실패 ({res.status_code}, 메시지 {len(message)}자): {res.text[:300]}")
    except Exception as e: logger.error(f"Failed to send Discord summary: {e}")

def refresh_java_server_cache():
    if not CRAWLER_SECRET_KEY: return
    try:
        res = requests.post(INSIGHT_REFRESH_API_URL, headers={"X-Internal-Secret": CRAWLER_SECRET_KEY}, timeout=10)
        if res.status_code == 200: logger.info("🧹 Java Server Insights Cache cleared successfully!")
    except Exception as e: logger.error(f"Network Error while clearing cache: {e}")


# --- [8. 메인 배치 로직] ---
def run_batch_crawler_logic():
    """
    배치 수집 메인 로직 (전 구간 sync 순차).
    - Phase 0 / Phase 1·2 / Post-Phase 구간마다 브라우저를 분리해 메모리가 겹치지 않음.
    - PS Plus(구독권 가격·월간 게임·카탈로그 신작)는 자정 직후 공식 스토어 캐시 지연을 피하기 위해
      배치 최후반(Post-Phase)에 실행하며, Phase 1·2 예외와 격리해 누락을 방지함.
    - VIP 요청은 Phase 0/1/2 루프에서 check_and_run_vip로 선점 처리.
    """
    global is_batch_running

    logger.info(f"[Crawler] Started. Mode: {CURRENT_MODE} (Shard {SHARD_ID}/{SHARD_TOTAL})")

    # 배치 전체 타임아웃 워치독: get_context() 내부 교착 등으로 is_batch_running이
    # 영구 고착되는 것을 방지. MAX_BATCH_SEC 초과 시 강제 초기화.
    batch_done = threading.Event()
    def _batch_watchdog():
        global is_batch_running
        if not batch_done.wait(timeout=MAX_BATCH_SEC):
            logger.critical(
                f"[Batch Watchdog] {MAX_BATCH_SEC // 3600}시간 초과 — 배치 교착 판정. "
                "is_batch_running 강제 초기화 + Chromium SIGKILL"
            )
            with crawler_lock:
                is_batch_running = False
            browser_common.kill_chromium(logger)
    threading.Thread(target=_batch_watchdog, daemon=True).start()

    collected_deals = []
    delisted_games = []
    visited_urls = set()
    total_processed_count = 0
    detail = DetailCollector()

    try:
        # ── Sync 구간: Phase 0 ─────────────────────────────────────────────
        with sync_playwright() as p:
            bm = BrowserManager(p)
            try:
                crawl_phase0_new_releases(bm)
            except Exception as e:
                logger.error(f"Phase 0 Error: {e}")
            finally:
                bm.close()

        gc.collect()
        logger.info("[Sync 구간 종료] Phase 0 완료. Phase 1/2 순차 수집 시작.")

        # ── Phase 1 + Phase 2: sync 순차 수집 ─────────────────────────────
        try:
            targets = fetch_update_targets()
            # Phase 2 제외 집합은 샤드 필터 전 전체 타겟으로 구성:
            # 다른 샤드가 Phase 1에서 갱신할 게임을 이 샤드의 Phase 2에서 중복 수집하지 않도록 함
            visited_urls.update(t['url'] for t in targets)
            if SHARD_TOTAL > 1:
                targets = [t for t in targets if zlib.crc32(t['url'].split('/')[-1].encode()) % SHARD_TOTAL == SHARD_ID]
                logger.info(f"[Shard {SHARD_ID}/{SHARD_TOTAL}] Phase 1 타겟 필터 완료: {len(targets)}개")

            with sync_playwright() as p:
                bm = BrowserManager(p)
                try:
                    # [Phase 1] 백엔드 타겟 갱신
                    if targets:
                        total_targets = len(targets)
                        logger.info(f"[Phase 1] Updating {total_targets} games...")
                        for i, target in enumerate(targets, 1):
                            url, game_id = target['url'], target['id']
                            check_and_run_vip(bm)
                            logger.info(f"[Phase 1] ({i}/{total_targets}) 처리 중: {url.split('/')[-1]}")
                            res = detail.collect(bm, url)
                            if res:
                                if res.get("is_delisted"):
                                    res['game_id'] = game_id
                                    delisted_games.append(res)
                                else:
                                    total_processed_count += 1
                                    if res.get("discountRate", 0) > 0:
                                        collected_deals.append(res)
                            visited_urls.add(url)
                        logger.info(f"[Phase 1] 완료. 처리: {total_processed_count}개")

                    # [Phase 2] Deep Discovery
                    logger.info("🔭 [Phase 2] Starting Deep Discovery ...")
                    base_category_path = "https://store.playstation.com/ko-kr/category/3f772501-f6f8-49b7-abac-874a88ca4897"
                    search_params = "?FULL_GAME=storeDisplayClassification&GAME_BUNDLE=storeDisplayClassification&PREMIUM_EDITION=storeDisplayClassification&ADD-ON_PACK=storeDisplayClassification"

                    phase2_pages = [p for p in range(1, 11) if (p - 1) % SHARD_TOTAL == SHARD_ID]
                    logger.info(f"[Shard {SHARD_ID}/{SHARD_TOTAL}] Phase 2 담당 페이지: {phase2_pages}")
                    for current_page_num in phase2_pages:
                        logger.info(f"Scanning Category Page {current_page_num}/10")
                        page_candidates = []

                        context = bm.get_context()
                        cat_page = setup_page(context)
                        try:
                            target_list_url = f"{base_category_path}/{current_page_num}{search_params}"
                            cat_page.goto(target_list_url, timeout=CONF['timeout'], wait_until="commit")
                            try:
                                cat_page.wait_for_selector("a[href*='/product/']", state="attached", timeout=30000)
                            except:
                                cat_page.reload(timeout=CONF['timeout'], wait_until="commit")
                                cat_page.wait_for_selector("a[href*='/product/']", state="attached", timeout=30000)

                            human_like_scroll(cat_page)

                            for el in cat_page.locator("a[href*='/product/']").all():
                                href = el.get_attribute("href")
                                if href:
                                    full_url = f"https://store.playstation.com{href}" if href.startswith("/") else href
                                    if "/ko-kr/product/" in full_url and full_url not in visited_urls:
                                        if full_url not in page_candidates:
                                            page_candidates.append(full_url)
                        except Exception as e:
                            logger.warning(f"List load failed: {e}")
                        finally:
                            try: cat_page.close()
                            except: pass
                        bm.increment()

                        if page_candidates:
                            logger.info(f"Found {len(page_candidates)} new candidates.")
                            for url in page_candidates:
                                check_and_run_vip(bm)
                                res = detail.collect(bm, url)
                                if res:
                                    if res.get("is_delisted"):
                                        delisted_games.append(res)
                                    else:
                                        total_processed_count += 1
                                        if res.get("discountRate", 0) > 0:
                                            collected_deals.append(res)
                                visited_urls.add(url)
                finally:
                    bm.close()
        except Exception as e:
            logger.error(f"[Phase 1/2] 수집 중 예외 발생 (Post-Phase는 계속 진행): {e}")
            logger.error(traceback.format_exc())

        gc.collect()

        # ── Post-Phase: PS Plus 구독권 가격 · 월간 게임 · 카탈로그 신작 ────
        try:
            with sync_playwright() as p:
                bm = BrowserManager(p)
                try:
                    try: crawl_ps_plus_prices_no_click(bm)
                    except Exception as e: logger.error(f"Post-Phase 1 Error: {e}")

                    try: crawl_ps_plus_monthly_games(bm)
                    except Exception as e: logger.error(f"Post-Phase 2 Error: {e}")

                    try: crawl_ps_plus_catalog_games(bm)
                    except Exception as e: logger.error(f"Post-Phase 3 Error: {e}")
                finally:
                    bm.close()
        except Exception as e:
            logger.error(f"Post-Phase Browser Error: {e}")

        gc.collect()

        logger.info("[System] Marathon finished. Sending reports...")
        logger.info(f"[수집 경로] {detail.summary()}")
        send_discord_summary(total_processed_count, collected_deals, delisted_games, detail.summary())
        refresh_java_server_cache()

    except Exception as e:
        logger.error(f"Critical Error: {e}")
        logger.error(traceback.format_exc())
    finally:
        batch_done.set()
        with crawler_lock:
            is_batch_running = False
        logger.info("Crawler finished.")

    # 마지막 check_and_run_vip 이후(리포트 전송 등) 도착한 요청 회수
    if try_start_vip_worker():
        logger.info("[VIP Worker] 배치 종료 후 밀린 VIP 요청 처리 시작")


# --- [9. Flask API 라우팅] ---
# 단건 수집 API
@app.route('/crawl/single', methods=['POST'])
def crawl_single_url():
    data = request.json or {}
    if not verify_secret(data): return jsonify({"error": "Unauthorized"}), 403

    target_url = data.get('url')
    if not target_url: return jsonify({"error": "URL is required"}), 400

    if is_batch_running or is_ranking_running or is_vip_running or is_rating_running:
        return jsonify({"status": "error", "message": "다른 수집 작업이 실행 중입니다. 잠시 후 시도해주세요."}), 429

    logger.info(f"Single Crawl Request: {target_url}")
    result = None

    try:
        with sync_playwright() as p:
            bm = BrowserManager(p)
            page = setup_page(bm.get_context())
            try:
                result = crawl_detail_and_send(page, target_url, verbose=True)
            finally:
                browser_common.close_with_kill_guard((page, bm.context, bm.browser), logger, "Single Crawl")
                gc.collect()

        if result:
            if result.get("is_delisted"): return jsonify({"status": "error", "message": "단종된 게임입니다."}), 404
            return jsonify({"status": "success", "data": result}), 200
        else:
            return jsonify({"status": "failed", "message": "Failed to parse data"}), 500
    except Exception as e:
        logger.error(f"🔥 Single Crawl Error: {e}")
        return jsonify({"status": "error", "message": str(e)}), 500

@app.route('/api/crawler/trigger', methods=['POST'])
def trigger_queue_crawl():
    data = request.json or {}
    if not verify_secret(data): return jsonify({"error": "Unauthorized"}), 403

    request_id, ps_store_id = data.get('requestId'), data.get('psStoreId')
    if not request_id or not ps_store_id: return jsonify({"error": "Bad Request"}), 400

    global active_requests

    with crawler_lock:
        if request_id in active_requests:
            return jsonify({"status": "ignored", "message": "Already processing"}), 200

        active_requests.add(request_id)
        urgent_queue.put({"request_id": request_id, "ps_store_id": ps_store_id})

    # 다른 작업 실행 중이면 큐에만 적재:
    # 배치·랭킹은 루프 내 check_and_run_vip로, VIP·평점·배치·랭킹 종료 시에는 try_start_vip_worker로 회수됨
    if try_start_vip_worker():
        logger.info("[VIP Worker] 새치기 전담 스레드 즉시 출발!")
        return jsonify({"status": "accepted", "message": "VIP task started"}), 202
    logger.info("[VIP Queue] 대기열 등록 (실행 중인 작업이 처리 예정)")
    return jsonify({"status": "accepted", "message": "Added to VIP queue"}), 202

@app.route('/run', methods=['POST'])
def trigger_crawl():
    data = request.json or {}
    if not verify_secret(data): return jsonify({"error": "Unauthorized"}), 403

    global is_batch_running
    with crawler_lock:
        if is_batch_running or is_ranking_running or is_vip_running or is_rating_running:
            return jsonify({"status": "running", "message": "다른 작업이 이미 실행 중입니다."}), 409
        is_batch_running = True  # 락 안에서 선점 설정 → 공백 제거

    threading.Thread(target=run_batch_crawler_logic, daemon=True).start()
    return jsonify({"status": "started"}), 200

def run_ranking_wrapper(ranking_types=None):
    global is_ranking_running

    try:
        vip_helpers = {
            'queue': urgent_queue,
            'active_requests': active_requests,
            'setup_page': setup_page,
            'crawl_detail_and_send': crawl_detail_and_send,
            'callback_url': INTERNAL_CALLBACK_URL,
            'secret_key': CRAWLER_SECRET_KEY
        }

        ranking_crawler.main(vip_helpers, ranking_types)
    finally:
        with crawler_lock:
            is_ranking_running = False
        logger.info("[Ranking] 랭킹 수집 종료. 시스템 상태 초기화.")

    # 마지막 페이지 이후 도착한 요청 회수
    if try_start_vip_worker():
        logger.info("[VIP Worker] 랭킹 종료 후 밀린 VIP 요청 처리 시작")

@app.route('/run-ranking', methods=['POST'])
def trigger_ranking_crawl():
    data = request.json or {}
    if not verify_secret(data): return jsonify({"error": "Unauthorized"}), 403

    global is_ranking_running
    with crawler_lock:
        if is_batch_running or is_ranking_running or is_vip_running or is_rating_running:
            logger.warning("다른 작업이 실행 중이라 랭킹 업데이트 요청을 거절합니다.")
            return jsonify({"status": "error", "message": "Other task is running"}), 409
        is_ranking_running = True  # 락 안에서 선점 설정 → 공백 제거

    ranking_types = data.get('types', None)  # None이면 전체 실행 (하위 호환)
    logger.info(f"[API] 랭킹 크롤러 백그라운드 실행 요청 수신 (types={ranking_types})")
    threading.Thread(target=run_ranking_wrapper, args=(ranking_types,), daemon=True).start()
    return jsonify({"status": "started", "message": "Ranking crawler triggered"}), 200

@app.route('/health', methods=['GET'])
def health_check():
    return jsonify({"status": "UP", "running": is_batch_running or is_ranking_running or is_vip_running or is_rating_running}), 200

def check_if_busy():
    return is_batch_running or is_ranking_running or is_vip_running or not urgent_queue.empty()

def set_rating_running(state):
    global is_rating_running
    is_rating_running = state
    # rating 완료 후 대기 중인 VIP 요청이 있으면 즉시 처리
    # (state=True 호출은 rating_worker가 crawler_lock을 잡은 상태이므로 False일 때만 락 진입)
    if not state and try_start_vip_worker():
        logger.info("[VIP Worker] rating 완료 후 밀린 VIP 요청 처리 시작")

if __name__ == '__main__':
    threading.Thread(target=rating_worker.start_polling, args=(BASE_URL, CRAWLER_SECRET_KEY, check_if_busy, set_rating_running, crawler_lock), daemon=True).start()

    app.run(host='0.0.0.0', port=5000, threaded=True, use_reloader=False)