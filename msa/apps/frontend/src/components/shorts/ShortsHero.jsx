// 쇼츠 hook=hero 첫 장면 — 화면을 채우는 키아트 + 게임 이름 + 최대 크기 가격
//
// 0프레임이 쇼츠 탭 썸네일로 쓰이므로 이름·가격·할인율은 처음부터 완성된 상태로 보인다.
// 그 뒤 0.5초 가격 타격, 1.0초 역대 최저가 배지 + 카메라 밀기로 1.5초까지 정지 구간을 없앤다.
import React from 'react';
import { alpha, anim, clamp, ease, lerp, prog } from '../longform/engine';
import { SALE_RED, fmt } from '../longform/gameModel';
import { fitPriceSize, fitTitleSize, keyArtRect } from '../longform/artLayout';
import { KeyArt } from '../longform/KeyArt';

export const HERO_PRICE_AT = 0.5;
export const HERO_BADGE_AT = 1.0;

const ART_W = 1080;
const ART_H = 1330;
const TEXT_W = 826; // x 64~890 (오른쪽 액션 버튼 열을 피한다)
const SHADOW = '0 6px 30px rgba(0,0,0,0.9)';

/** 전체 폭 키아트가 도킹 위치(dock)의 포스터로 줄어든다 */
export function HeroPoster({ meta, focus, lt, dockP, dock, kenBurns, borderColor, glow }) {
    const x = lerp(0, dock.x, dockP);
    const y = lerp(0, dock.y, dockP);
    const w = lerp(ART_W, dock.w, dockP);
    const h = lerp(ART_H, dock.h, dockP);
    const free = 1 - dockP;
    const settle = 0.16 * (1 - anim(lt, 0, 0.42, ease.outExpo));
    const hit = lt >= HERO_PRICE_AT ? 0.04 * Math.exp(-9 * (lt - HERO_PRICE_AT)) : 0;
    const punch = 0.12 * anim(lt, HERO_BADGE_AT, 0.2, ease.outQuart);
    const scale = 1 + (settle + hit + punch + 0.03 * lt) * free + (kenBurns - 1) * dockP;
    const rect = keyArtRect(w, h, focus, { targetX: 0.5, targetY: lerp(0.36, 0.38, dockP) });
    // 아래쪽은 투명하게 사라져 가격 뒤 배경과 이어진다. 도킹하면 마스크를 푼다
    const mask = dockP < 1 ? `linear-gradient(to bottom, #000 ${lerp(60, 100, dockP)}%, transparent ${lerp(98, 130, dockP)}%)` : undefined;
    return (
        <div style={{
            position: 'absolute', left: x, top: y, width: w, height: h, borderRadius: 22 * dockP,
            boxShadow: dockP > 0.5 ? `0 30px 90px rgba(0,0,0,${0.8 * (dockP * 2 - 1)}), 0 0 70px ${alpha(glow, 0.45 * (dockP * 2 - 1))}` : undefined,
        }}>
            <div style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', overflow: 'hidden', WebkitMaskImage: mask, maskImage: mask }}>
                <KeyArt imageUrl={meta.imageUrl} focus={focus} rect={rect} scale={scale} />
                <div style={{ position: 'absolute', inset: 0, opacity: free, background: 'linear-gradient(180deg, rgba(4,4,10,0.5) 0%, transparent 20%, transparent 50%, rgba(4,4,10,0.78) 78%)' }} />
            </div>
            <div style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', border: `2px solid ${borderColor}`, opacity: clamp(dockP * 2 - 1) }} />
        </div>
    );
}

/** 할인율이 약하면 할인율 대신 가격대나 신기록을 앞세운다 */
function leadHook(price) {
    if (price.rate >= 60) return { rateSize: 128, chip: null };
    if (price.current < 10000) return { rateSize: 76, chip: `${Math.floor(price.current / 1000)}천원대` };
    if (price.current < 20000) return { rateSize: 76, chip: '1만원대' };
    if (price.atl === 'new') return { rateSize: 76, chip: '역대 최저가 갱신' };
    return { rateSize: price.rate >= 40 ? 104 : 76, chip: null };
}

export function HeroText({ title, price, lt, exit, dockP, badge, tag }) {
    const { rateSize, chip } = leadHook(price);
    const priceText = fmt(price.current);
    const priceSize = fitPriceSize(priceText, TEXT_W, 236);
    const titleSize = fitTitleSize(title, TEXT_W, 104, 62);
    // 도킹이 시작되면 가격만 남기고 나머지 글자는 먼저 비켜 포스터와 겹치지 않게 한다
    const side = { opacity: 1 - clamp(dockP * 4) };
    // 5자리 가격이 가장 커지는 순간에도 '원'이 화면 오른쪽(1080)을 넘지 않는 크기
    const hit = lt >= HERO_PRICE_AT ? 0.16 * Math.exp(-11 * (lt - HERO_PRICE_AT)) : 0;
    const windup = 0.07 * prog(lt, 0.3, 0.2) * (lt < HERO_PRICE_AT ? 1 : 0);
    const badgeP = prog(lt, HERO_BADGE_AT - 0.06, 0.24);
    // '역대 최저가 갱신'을 이미 앞세웠으면 같은 말을 배지로 되풀이하지 않는다
    const showBadge = badge && badgeP > 0 && chip !== '역대 최저가 갱신';
    const flash = lt >= HERO_PRICE_AT ? Math.pow(1 - prog(lt, HERO_PRICE_AT, 0.22), 2) : 0;

    return (
        <div style={{ position: 'absolute', inset: 0, opacity: 1 - clamp(exit * 1.4), transform: `translateY(${exit * -70}px)` }}>
            {tag && (
                <div style={{ position: 'absolute', left: 64, top: 108, display: 'flex', alignItems: 'center', gap: 18, whiteSpace: 'nowrap', ...side }}>
                    <span style={{ padding: '6px 22px', borderRadius: 14, background: SALE_RED, fontSize: 50, fontWeight: 900, letterSpacing: '-0.02em' }}>{tag.date}</span>
                    <span style={{ fontSize: 50, fontWeight: 900, letterSpacing: '-0.02em', textShadow: SHADOW }}>{tag.title}</span>
                </div>
            )}
            <div style={{ position: 'absolute', left: 64, width: TEXT_W, bottom: 1920 - 1350, display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                {showBadge && (
                    <div style={{ marginBottom: 16, transformOrigin: 'left center', transform: `scale(${lerp(1.9, 1, ease.outBack(badgeP, 2))})`, opacity: clamp(badgeP * 4) * side.opacity }}>{badge}</div>
                )}
                <div style={{ fontSize: titleSize, fontWeight: 900, lineHeight: 1.12, letterSpacing: '-0.03em', wordBreak: 'keep-all', textShadow: SHADOW, ...side }}>{title}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 22, marginTop: 14, whiteSpace: 'nowrap', ...side }}>
                    {price.rate > 0 && (
                        <span style={{ padding: '2px 24px', borderRadius: 20, background: SALE_RED, fontSize: rateSize, fontWeight: 900, lineHeight: 1.1, letterSpacing: '-0.045em', transform: 'rotate(-2deg)', boxShadow: `0 14px 40px ${alpha(SALE_RED, 0.5)}` }}>
                            -{price.rate}%
                        </span>
                    )}
                    {chip && <span style={{ fontSize: 68, fontWeight: 900, letterSpacing: '-0.03em', color: '#FFE04A', textShadow: SHADOW }}>{chip}</span>}
                    {price.original && !chip && (
                        <span style={{ position: 'relative', fontSize: 56, fontWeight: 800, color: 'rgba(255,255,255,0.8)', textShadow: SHADOW }}>
                            {fmt(price.original)}원
                            <span style={{ position: 'absolute', left: -4, top: '50%', height: 7, borderRadius: 4, background: SALE_RED, width: '104%' }} />
                        </span>
                    )}
                </div>
                <div style={{
                    display: 'flex', alignItems: 'baseline', lineHeight: 1, marginTop: 10, whiteSpace: 'nowrap', transformOrigin: 'left 60%',
                    transform: `scale(${1 - windup + hit})`, textShadow: '0 8px 0 rgba(0,0,0,0.5), 0 14px 50px rgba(0,0,0,0.9)',
                }}>
                    <span style={{ fontSize: priceSize, fontWeight: 900, letterSpacing: '-0.055em' }}>{priceText}</span>
                    <span style={{ fontSize: Math.round(priceSize * 0.38), fontWeight: 900, marginLeft: 10 }}>원</span>
                </div>
            </div>
            {flash > 0 && <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at 42% 64%, rgba(255,255,255,0.7), transparent 60%)', opacity: flash }} />}
        </div>
    );
}
