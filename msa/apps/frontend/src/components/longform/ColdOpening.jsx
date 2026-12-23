// 롱폼 오프닝 cold 버전 — ?view=longform-opening&open=cold
//
// 첫 프레임부터 1번 게임 키아트와 정가를 화면 가득 보여주고, 1초 안에 할인가가 꽂힌다.
// 끝에서 검은 화면으로 페이드하지 않는다. 마지막 프레임(키아트만 남음)이 1번 게임 cold 인트로의 첫 프레임과 같아 그대로 이어진다.
import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { STAGE_H, STAGE_W, alpha, anim, buildTimeline, clamp, ease, lerp, parseDurations, prog, shake } from './engine';
import { SALE_RED, fmt } from './gameModel';
import { HERO_SEAM_SCALE, fitPriceSize, fitTitleSize, focusOf, keyArtRect, keyArtSrc } from './artLayout';
import { HeroArt, KeyArt } from './KeyArt';
import { FONT_FAMILY, LF_CONTRACT_VERSION, useLongformRuntime, useStageScale } from './runtime';
import { Grain } from './primitives';
import { Vignette } from './chrome';

// 박자 (초)
const STRIKE_AT = 0.4;
const SHRINK_AT = 0.66;
const LAND_AT = 0.92;
const STAMP_AT = 1.4;
const RAIL_AT = 2.1;
const POP_AT = 3.1; // 나머지 게임을 하나씩 짚는다 (정지 구간 방지)
const OUT_DUR = 0.36;

const SMALL = 62; // 정가가 물러난 뒤의 글자 크기
const CARD_W = 266;
const CARD_H = 150;
const TEXT_SHADOW = '0 6px 34px rgba(0,0,0,0.8)';

export default function ColdOpening({ games, facts, labels, overrides, renderMode, freezeAt, durationsParam }) {
    const timeline = useMemo(() => buildTimeline(['opening'], parseDurations(durationsParam)), [durationsParam]);
    const dur = timeline.total;
    const lead = games[0];
    const hasDrop = lead.original > lead.current;

    const manifest = useMemo(() => ({
        version: LF_CONTRACT_VERSION,
        kind: 'opening',
        style: 'cold',
        width: STAGE_W,
        height: STAGE_H,
        total: dur,
        transition: 0,
        scenes: timeline.scenes.map((s) => ({ ...s, facts })),
        cues: [
            { t: 0, type: 'whoosh', scene: 'opening' },
            { t: LAND_AT, type: 'impactBig', scene: 'opening' },
            { t: STAMP_AT, type: 'impact', scene: 'opening' },
            { t: RAIL_AT, type: 'whoosh', scene: 'opening' },
            { t: Math.round((dur - OUT_DUR) * 1000) / 1000, type: 'whoosh', scene: 'opening' },
        ],
    }), [dur, facts, timeline]);

    const imageUrls = useMemo(() => games.map((g) => g.imageUrl).filter(Boolean), [games]);
    const extraSrcs = useMemo(() => imageUrls.map(keyArtSrc), [imageUrls]);
    const { t } = useLongformRuntime({ manifest, total: dur, imageUrls, extraSrcs, renderMode, freezeAt });
    const scale = useStageScale(STAGE_W, STAGE_H);

    // 키아트: 빠르게 물러난 뒤 천천히 밀고 들어가 HERO_SEAM_SCALE에서 정확히 끝난다
    const hit = t >= LAND_AT ? 0.05 * Math.exp(-7 * (t - LAND_AT)) * clamp((dur - t) / 0.5) : 0;
    const artScale = lerp(1.2, 1, anim(t, 0, 0.6, ease.outExpo)) + (HERO_SEAM_SCALE - 1) * prog(t, 0, dur) + hit;
    const s1 = shake(t, LAND_AT, { amp: 22, duration: 0.5 });
    const s2 = shake(t, STAMP_AT, { amp: 12, duration: 0.35 });
    const sx = s1.x + s2.x;
    const sy = s1.y + s2.y;
    const flash = t >= LAND_AT ? Math.pow(1 - prog(t, LAND_AT, 0.28), 2) : 0;

    const out = anim(t, dur - OUT_DUR, OUT_DUR * 0.85, ease.inCubic);
    const name = labels[lead.id] || lead.title;
    const priceText = fmt(lead.current);
    const priceSize = fitPriceSize(priceText, 880, 280);
    const originalText = hasDrop ? fmt(lead.original) : '';
    const bigOriginal = fitPriceSize(originalText, 840, 270) / SMALL;

    const strike = anim(t, STRIKE_AT, 0.24, ease.outCubic);
    const shrink = anim(t, SHRINK_AT, 0.24, ease.inOutCubic);
    const land = hasDrop ? prog(t, LAND_AT - 0.1, 0.2) : 1;
    const landE = ease.outBack(land, 1.4);
    const stamp = prog(t, STAMP_AT - 0.08, 0.26);

    const [, month, day] = facts.saleEndDate?.split('-') ?? [];
    const endLabel = month ? `${Number(month)}월 ${Number(day)}일 마감` : '기간 한정';
    const allLow = games.every((g) => g.atl);
    const rest = games.slice(1);
    const popStep = Math.min(0.3, Math.max(0.12, (dur - OUT_DUR - POP_AT - 0.42) / Math.max(1, rest.length - 1)));
    const railW = rest.length * CARD_W + (rest.length - 1) * 24;

    return createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            <div style={{
                position: 'relative', width: STAGE_W, height: STAGE_H, flexShrink: 0, overflow: 'hidden',
                transform: `scale(${scale})`, fontFamily: FONT_FAMILY, color: '#fff', userSelect: 'none', WebkitFontSmoothing: 'antialiased',
            }}>
                <HeroArt imageUrl={lead.imageUrl} focus={focusOf(lead.id, overrides)} scale={artScale} x={sx * 0.6} y={sy * 0.6} />
                <Vignette />

                <div style={{ position: 'absolute', inset: 0, opacity: 1 - out, transform: `translate(${sx - out * 140}px, ${sy}px)` }}>
                    <div style={{ position: 'absolute', left: 96, top: 96, display: 'flex', alignItems: 'center', gap: 22, whiteSpace: 'nowrap' }}>
                        <span style={{ padding: '8px 24px', borderRadius: 14, background: SALE_RED, fontSize: 42, fontWeight: 900 }}>{endLabel}</span>
                        <span style={{ fontSize: 46, fontWeight: 900, textShadow: TEXT_SHADOW }}>{allLow ? '역대 최저가' : '할인 추천'} {games.length}선</span>
                    </div>
                    <div style={{ position: 'absolute', left: 96, top: 196, fontSize: fitTitleSize(name, 960, 100, 60), fontWeight: 900, lineHeight: 1.1, letterSpacing: '-0.03em', whiteSpace: 'nowrap', textShadow: TEXT_SHADOW }}>
                        {name}
                    </div>

                    {/* 정가: 할인가 자리에 크게 있다가 취소선이 그어지면 위로 물러난다 */}
                    {hasDrop && (
                        <div style={{
                            position: 'absolute', left: 96, top: 344, fontSize: SMALL, fontWeight: 900, lineHeight: 1, letterSpacing: '-0.05em', whiteSpace: 'nowrap',
                            transformOrigin: 'left top', transform: `translateY(${(1 - shrink) * 92}px) scale(${lerp(bigOriginal, 1, shrink)})`,
                            color: `rgba(255,255,255,${lerp(1, 0.72, shrink)})`, textShadow: TEXT_SHADOW,
                        }}>
                            {originalText}<span style={{ fontSize: '0.4em', marginLeft: '0.05em' }}>원</span>
                            <span style={{ position: 'absolute', left: -4, top: '45%', height: 6, width: `calc(${strike * 100}% + ${strike * 8}px)`, borderRadius: 3, background: SALE_RED, transform: 'rotate(-4deg)', transformOrigin: 'left center' }} />
                        </div>
                    )}
                    {lead.rate > 0 && stamp > 0 && (
                        <div style={{
                            position: 'absolute', left: hasDrop ? 390 : 96, top: 322, padding: '4px 24px', borderRadius: 18, background: SALE_RED,
                            fontSize: 92, fontWeight: 900, lineHeight: 1.08, letterSpacing: '-0.04em', opacity: clamp(stamp * 4),
                            transform: `rotate(-4deg) scale(${lerp(2.4, 1, ease.outBack(stamp, 2))})`, boxShadow: `0 14px 44px ${alpha(SALE_RED, 0.55)}`,
                        }}>
                            -{lead.rate}%
                        </div>
                    )}
                    {land > 0 && (
                        <div style={{
                            position: 'absolute', left: 96, top: 450, display: 'flex', alignItems: 'baseline', lineHeight: 1, whiteSpace: 'nowrap',
                            transformOrigin: '30% 50%', transform: `scale(${lerp(2.2, 1, landE)})`, opacity: clamp(land * 3),
                            textShadow: '0 8px 0 rgba(0,0,0,0.5), 0 16px 60px rgba(0,0,0,0.85)',
                        }}>
                            <span style={{ fontSize: priceSize, fontWeight: 900, letterSpacing: '-0.055em' }}>{priceText}</span>
                            <span style={{ fontSize: Math.round(priceSize * 0.38), fontWeight: 900, marginLeft: 14 }}>원</span>
                        </div>
                    )}
                </div>

                {/* 나머지 게임: 가격이 읽히는 크기로 아래에서 올라온다 */}
                <div style={{ position: 'absolute', left: (STAGE_W - railW) / 2, top: 806, width: railW, height: 240 }}>
                    {rest.map((g, i) => {
                        const p = anim(t, RAIL_AT + i * 0.07, 0.55, ease.outBack);
                        const focus = focusOf(g.id, overrides);
                        const pop = Math.sin(prog(t, POP_AT + i * popStep, 0.42) * Math.PI);
                        return (
                            <div key={g.id} style={{ position: 'absolute', left: i * (CARD_W + 24), top: 0, width: CARD_W, zIndex: pop > 0 ? 1 : 0, transform: `translateY(${(1 - p) * 300 + out * 300 - pop * 26}px) scale(${1 + pop * 0.13})` }}>
                                <div style={{ position: 'relative', width: CARD_W, height: CARD_H, borderRadius: 16, overflow: 'hidden', background: '#11131c', boxShadow: '0 18px 44px rgba(0,0,0,0.65), inset 0 0 0 2px rgba(255,255,255,0.2)' }}>
                                    <KeyArt imageUrl={g.imageUrl} focus={focus} rect={keyArtRect(CARD_W, CARD_H, focus, { zoom: 1.35 })} />
                                </div>
                                <div style={{ marginTop: 12, textAlign: 'center', fontSize: 46, fontWeight: 900, lineHeight: 1.1, letterSpacing: '-0.04em', whiteSpace: 'nowrap', textShadow: TEXT_SHADOW }}>
                                    {fmt(g.current)}<span style={{ fontSize: 26, marginLeft: 3 }}>원</span>
                                </div>
                            </div>
                        );
                    })}
                </div>

                {flash > 0 && <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at 28% 54%, rgba(255,255,255,0.8), rgba(255,255,255,0.18) 45%, transparent 75%)', opacity: flash }} />}
                <Grain t={t} />
            </div>
        </div>,
        document.body,
    );
}
