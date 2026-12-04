#!/usr/bin/env node
/**
 * 시그널 노트 작성을 위한 실시간 PS Tracker 실측 데이터 조회 스크립트.
 *
 * 사용법:
 *   npm run notes:data
 *   npm run notes:data -- --deadline 2026-12-21
 *   npm run notes:data -- --ids 844,271,266,630
 *   npm run notes:data -- --deadline 2026-12-21 --ids 844,271
 */

const BASE_URL = process.env.PS_SIGNAL_BASE_URL || 'https://ps-signal.com';

function parseArgs(argv) {
    const args = { deadline: null, ids: [], limit: 15 };
    for (let i = 0; i < argv.length; i += 1) {
        const token = argv[i];
        if (token === '--deadline' && argv[i + 1]) {
            args.deadline = argv[i + 1].trim();
            i += 1;
        } else if (token === '--ids' && argv[i + 1]) {
            args.ids = argv[i + 1]
                .split(',')
                .map((v) => Number(v.trim()))
                .filter((v) => Number.isFinite(v) && v > 0);
            i += 1;
        } else if (token === '--limit' && argv[i + 1]) {
            const n = Number(argv[i + 1]);
            if (Number.isFinite(n) && n > 0) args.limit = n;
            i += 1;
        }
    }
    return args;
}

async function fetchJson(path) {
    const res = await fetch(`${BASE_URL}${path}`, {
        headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
        throw new Error(`HTTP ${res.status} on ${path}`);
    }
    return res.json();
}

function won(n) {
    if (n === null || n === undefined) return '-';
    return `${Number(n).toLocaleString('ko-KR')}원`;
}

async function printOverview(deadline, limit) {
    const [summary, atlRes, waitRes, plusRes, monthlyRes] = await Promise.all([
        fetchJson('/api/v1/insights/summary'),
        fetchJson('/api/v1/games/search?isAllTimeLow=true&minMetaScore=75&sort=metaScore,desc&page=0&size=50'),
        fetchJson('/api/v1/games/search?minDiscountRate=25&minMetaScore=75&sort=metaScore,desc&page=0&size=50'),
        fetchJson('/api/v1/subscriptions/ps-plus/pricing'),
        fetchJson('/api/v1/subscriptions/benefits?benefitType=ESSENTIAL&page=0&size=2'),
    ]);

    console.log('=== 1. 전체 마켓 요약 ===');
    console.log(
        `추적 게임: ${summary.totalTrackedCount}개 | 할인 중: ${summary.totalDiscountedGames}개 | BUY_NOW(최저가): ${summary.verdictBuyNow}개 | GOOD_OFFER: ${summary.verdictGoodOffer}개 | WAIT: ${summary.verdictWait}개 | 카탈로그: ${summary.inCatalogCount}개 | 최종 동기화: ${summary.lastSyncTime}`
    );

    // 마감일 분포 집계
    const atlAll = atlRes.content || [];
    const deadlineCounts = new Map();
    for (const g of atlAll) {
        const key = g.saleEndDate || '미정';
        deadlineCounts.set(key, (deadlineCounts.get(key) || 0) + 1);
    }
    console.log('\n=== 2. 상위 역대 최저가(메타 75+) 마감일 분포 ===');
    for (const [d, count] of [...deadlineCounts.entries()].sort()) {
        console.log(`- ${d}: ${count}개`);
    }

    const filteredAtl = deadline
        ? atlAll.filter((g) => g.saleEndDate === deadline)
        : atlAll;

    console.log(`\n=== 3. 역대 최저가 핵심 후보 ${deadline ? `(마감일 ${deadline})` : '(전체)'} ===`);
    for (const g of filteredAtl.slice(0, limit)) {
        const flags = [
            g.inCatalog ? '카탈로그포함' : null,
            g.isPlusExclusive ? 'PLUS전용' : null,
            g.isPs5ProEnhanced ? 'PS5Pro' : null,
        ].filter(Boolean).join(', ');
        console.log(
            `id=${g.id} | ${g.name} | ${won(g.originalPrice)} -> ${won(g.price)} (-${g.discountRate}%) | MC=${g.displayScore ?? '-'} | 마감=${g.saleEndDate ?? '-'}${flags ? ` | [${flags}]` : ''}`
        );
    }

    const waitCandidates = (waitRes.content || [])
        .filter((g) => g.priceVerdict === 'WAIT')
        .filter((g) => !deadline || g.saleEndDate === deadline);

    console.log(`\n=== 4. 할인 중이지만 과거 최저가보다 비싼 WAIT 함정 후보 ${deadline ? `(마감일 ${deadline})` : '(전체)'} ===`);
    if (waitCandidates.length === 0) {
        console.log('(해당 조건 없음)');
    } else {
        for (const g of waitCandidates.slice(0, 10)) {
            const gap = (g.price || 0) - (g.allTimeLowPrice || 0);
            console.log(
                `id=${g.id} | ${g.name} | 현재 ${won(g.price)} (-${g.discountRate}%) vs 역대최저 ${won(g.allTimeLowPrice)} (+${won(gap)} 비쌈) | MC=${g.displayScore ?? '-'} | 마감=${g.saleEndDate ?? '-'}`
            );
        }
    }

    console.log('\n=== 5. PS Plus 현재 요금표 ===');
    const pricing = plusRes?.pricingData || {};
    for (const key of ['ESSENTIAL', 'SPECIAL', 'PREMIUM', 'DELUXE']) {
        const row = pricing[key];
        if (!row) continue;
        const m12Avg = row.price12Month ? Math.round(row.price12Month / 12) : null;
        console.log(
            `- ${key}: 1개월 ${won(row.price1Month)} | 3개월 ${won(row.price3Month)} | 12개월 ${won(row.price12Month)} (월 환산 ${won(m12Avg)})${row.discountPrice12Month ? ` | 12개월 할인가 ${won(row.discountPrice12Month)} (-${row.discountRate12Month}%)` : ''}`
        );
    }

    console.log('\n=== 6. 최근 월간 게임 (ESSENTIAL) ===');
    for (const month of monthlyRes?.content || []) {
        const list = (month.games || []).map((g) => `${g.title}(id=${g.gameId || '미추적'})`).join(', ');
        console.log(`- ${month.targetMonth}: ${list}`);
    }
}

async function printGameDetails(ids) {
    console.log('\n=== 상세 실측 데이터 (--ids) ===');
    for (const id of ids) {
        try {
            const g = await fetchJson(`/api/v1/games/${id}`);
            const critic = g.mcMetaScore ?? g.igdbCriticScore ?? null;
            const user = g.mcUserScore ?? null;
            const gap = critic !== null && user !== null ? Math.abs(critic - Math.round(user * 10)) : null;
            const hMain = g.hltbMainStory > 0 ? g.hltbMainStory : null;
            const hExtra = g.hltbMainExtra > 0 ? g.hltbMainExtra : null;
            const costPerHourMain = hMain && g.currentPrice > 0 ? Math.round(g.currentPrice / hMain) : null;
            const costPerHourExtra = hExtra && g.currentPrice > 0 ? Math.round(g.currentPrice / hExtra) : null;

            console.log(`\n--- [ID ${g.id}] ${g.title} ---`);
            console.log(`  현재가: ${won(g.currentPrice)} / 정가: ${won(g.originalPrice)} (-${g.discountRate}%) | 역대최저: ${won(g.lowestPrice)} | 판정: ${g.priceVerdict} | 마감: ${g.saleEndDate ?? '-'} | 카탈로그: ${g.inCatalog}`);
            console.log(`  평점: MC=${g.mcMetaScore ?? '-'} / User=${user ?? '-'} (괴리=${gap ?? '-'}점) | HLTB: 메인 ${hMain ?? '-'}h / 엑스트라 ${hExtra ?? '-'}h / 100% ${g.hltbCompletionist ?? '-'}h`);
            if (costPerHourMain || costPerHourExtra) {
                console.log(`  시간당 비용: 메인 약 ${won(costPerHourMain)}/h | 엑스트라 약 ${won(costPerHourExtra)}/h`);
            }
            if (g.defenseInfo) {
                const d = g.defenseInfo;
                console.log(`  방어력: ${d.tier} | 할인횟수 ${d.discountCount}회 | 최대 -${d.maxRate}% | 평균주기 ${d.monthsPerSale ? d.monthsPerSale.toFixed(1) : '-'}개월 | 다음예상 ${d.nextSaleEstimate ?? '-'}`);
            }
            console.log(`  포스터 URL: ${g.imageUrl || '-'}`);

            const history = g.priceHistory || [];
            console.log(`  전체 가격 이력 (${history.length}건):`);
            console.log('   ', history.map((h) => `${h.date}:${h.price}`).join(', '));

            const family = g.familyGames || [];
            if (family.length > 1) {
                console.log('  에디션 비교:');
                for (const ed of family) {
                    const diff = ed.currentPrice - g.currentPrice;
                    console.log(
                        `    - id=${ed.id} | ${ed.name} | 현재 ${won(ed.currentPrice)} / 정가 ${won(ed.originalPrice)} (-${ed.discountRate}%) [${ed.priceVerdict}]${ed.id !== g.id ? ` (기준 대비 ${diff >= 0 ? '+' : ''}${won(diff)})` : ' (기준)'}`
                    );
                }
            }
        } catch (err) {
            console.error(`  [ID ${id}] 조회 실패: ${err.message}`);
        }
    }
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    if (args.ids.length === 0 || args.deadline) {
        await printOverview(args.deadline, args.limit);
    }
    if (args.ids.length > 0) {
        await printGameDetails(args.ids);
    }
}

main().catch((err) => {
    console.error('[notes:data] 실행 오류:', err.message);
    process.exit(1);
});
