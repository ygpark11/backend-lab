import React from 'react';
import { alpha, anim, clamp, ease, lerp, prog } from '../engine';
import { SALE_RED } from '../gameModel';
import { KineticText, SignalMark } from '../primitives';
import { riseIn } from '../motion';
import { HERO_SEAM_SCALE, fitTitleSize } from '../artLayout';
import { HeroArt } from '../KeyArt';

/**
 * cold 인트로: 로고 암전 없이 첫 프레임부터 키아트가 화면을 채운다.
 *   1번 게임은 cold 오프닝의 마지막 프레임(HERO_SEAM_SCALE)에서 이어지고, 나머지 게임은 하드컷 뒤 빠르게 물러나며 시작한다.
 *   중간에 한 번 더 밀고 들어가 정지 화면처럼 보이는 구간을 없앤다.
 */
export default function ColdIntroScene({ lt, dur, model, accent, cold }) {
    const { meta } = model;
    const t = Math.max(0, lt);
    const continued = meta.index === 1;
    const settle = continued ? 0 : 0.16 * (1 - anim(t, 0, 0.5, ease.outExpo));
    const punch = 0.1 * anim(t, dur * 0.52, 0.3, ease.outQuart);
    const artScale = HERO_SEAM_SCALE + settle + punch + 0.05 * prog(t, 0, dur);

    const title = cold.label || meta.title;
    const metaLine = [meta.publisher, meta.genre, meta.releaseYear].filter(Boolean).join(' · ');
    const metaSize = Math.max(24, Math.min(32, Math.round((32 * 50) / metaLine.length))); // 긴 제작사명도 한 줄로
    const lamp = Math.floor(t * 4) % 3;
    const index = meta.index && meta.count ? `${String(meta.index).padStart(2, '0')} / ${String(meta.count).padStart(2, '0')}` : null;

    return (
        <div style={{ position: 'absolute', inset: 0 }}>
            <HeroArt imageUrl={meta.imageUrl} focus={cold.focus} scale={artScale} />
            <div style={{ position: 'absolute', left: 120, top: 0, bottom: 0, width: 900, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-start', gap: 28 }}>
                {index && (
                    <div style={{ padding: '6px 22px', borderRadius: 12, background: SALE_RED, fontSize: 38, fontWeight: 900, letterSpacing: '0.04em', fontVariantNumeric: 'tabular-nums', ...riseIn(t, 0.05, 0.4, 18) }}>
                        {index}
                    </div>
                )}
                <h1 style={{ margin: 0, fontSize: fitTitleSize(title, 780, 128, 76), fontWeight: 900, lineHeight: 1.1, letterSpacing: '-0.03em', wordBreak: 'keep-all', textShadow: '0 8px 44px rgba(0,0,0,0.85)' }}>
                    <KineticText text={title} t={t} start={0.12} stagger={0.02} dur={0.45} />
                </h1>
                {metaLine.length > 0 && (
                    <div style={{ fontSize: metaSize, fontWeight: 700, whiteSpace: 'nowrap', color: 'rgba(255,255,255,0.8)', ...riseIn(t, 0.7, 0.5, 14) }}>{metaLine}</div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginTop: 16, opacity: clamp(prog(t, dur * 0.5, 0.2) * 1.5), transform: `translateX(${lerp(-50, 0, anim(t, dur * 0.5, 0.45, ease.outExpo))}px)` }}>
                    <div style={{ fontSize: 62, fontWeight: 900, letterSpacing: '-0.02em', whiteSpace: 'nowrap', textShadow: `0 6px 34px rgba(0,0,0,0.85), 0 0 40px ${alpha(accent, 0.35)}` }}>
                        {`${cold.question[0]} `}
                        <span style={{ color: '#9dbbff' }}>{cold.question[1]}</span>
                    </div>
                    <SignalMark height={44} lit={[0, 1, 2].map((i) => (i === lamp ? 1 : 0))} />
                </div>
            </div>
        </div>
    );
}
