// 썸네일 비교용 시안 — ?view=longform-thumbnail&variant=hero|drop|lineup (없으면 기존 화면)
// 168px 폭으로 줄어도 읽히도록 글자는 두세 덩어리만 남긴다. 세 시안은 서로 다른 가설을 검증하므로 주인공이 다르다.
//   hero   인물의 시선    drop   가격 낙차    lineup   여러 게임
// 오른쪽 아래에는 YouTube 영상 길이 표시가 덮이므로 글자를 두지 않는다
import React from 'react';
import { STAGE_H, STAGE_W } from './engine';
import { SALE_RED, fmt } from './gameModel';
import { fitPriceSize, focusOf, heroRect, keyArtRect } from './artLayout';
import { KeyArt } from './KeyArt';

const OUTLINE = '0 6px 0 rgba(0,0,0,0.55), 0 14px 44px rgba(0,0,0,0.85)';
const PRICE_YELLOW = '#FFE04A';

function Price({ value, maxWidth, maxSize, color = '#fff' }) {
    const text = fmt(value);
    const size = fitPriceSize(text, maxWidth, maxSize);
    return (
        <div style={{ display: 'flex', alignItems: 'baseline', lineHeight: 0.92, color, textShadow: OUTLINE, whiteSpace: 'nowrap' }}>
            <span style={{ fontSize: size, fontWeight: 900, letterSpacing: '-0.055em' }}>{text}</span>
            <span style={{ fontSize: Math.round(size * 0.4), fontWeight: 900, marginLeft: size * 0.05 }}>원</span>
        </div>
    );
}

function RateStamp({ rate, size, style }) {
    if (!(rate > 0)) return null;
    return (
        <div style={{
            display: 'inline-block', padding: `${size * 0.06}px ${size * 0.2}px`, borderRadius: size * 0.14, background: SALE_RED, color: '#fff',
            fontSize: size, fontWeight: 900, lineHeight: 1.05, letterSpacing: '-0.045em', whiteSpace: 'nowrap', boxShadow: '0 16px 44px rgba(0,0,0,0.55)', ...style,
        }}>
            -{rate}%
        </div>
    );
}

function HeroVariant({ main, overrides }) {
    const focus = focusOf(main.id, overrides);
    return (
        <>
            <KeyArt imageUrl={main.imageUrl} focus={focus} rect={heroRect(focus)} />
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(4,4,10,0.82) 0%, rgba(4,4,10,0.6) 32%, transparent 58%)' }} />
            <div style={{ position: 'absolute', left: 76, top: 0, bottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-start', gap: 52 }}>
                <RateStamp rate={main.rate} size={250} style={{ transform: 'rotate(-3deg)' }} />
                <Price value={main.current} maxWidth={1000} maxSize={360} />
            </div>
        </>
    );
}

function DropVariant({ main, overrides }) {
    const focus = focusOf(main.id, overrides);
    const original = main.original > main.current ? fmt(main.original) : null;
    return (
        <>
            <KeyArt imageUrl={main.imageUrl} focus={focus} rect={heroRect(focus)} />
            <div style={{ position: 'absolute', inset: 0, background: SALE_RED, clipPath: 'polygon(0 0, 1166px 0, 966px 1080px, 0 1080px)' }} />
            <div style={{ position: 'absolute', inset: 0, background: '#08080f', clipPath: 'polygon(0 0, 1140px 0, 940px 1080px, 0 1080px)' }} />
            <div style={{ position: 'absolute', left: 70, top: 0, bottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-start', gap: 26 }}>
                {original && (
                    <div style={{ position: 'relative', fontSize: 190, fontWeight: 900, lineHeight: 1, letterSpacing: '-0.05em', color: 'rgba(255,255,255,0.62)', whiteSpace: 'nowrap' }}>
                        {original}
                        <span style={{ position: 'absolute', left: -14, right: -14, top: '46%', height: 24, borderRadius: 8, background: SALE_RED, transform: 'rotate(-5deg)' }} />
                    </div>
                )}
                <svg width="190" height="120" viewBox="0 0 190 120"><path d="M62 0 H128 V52 H182 L95 118 L8 52 H62 Z" fill={SALE_RED} /></svg>
                <Price value={main.current} maxWidth={880} maxSize={330} color={PRICE_YELLOW} />
            </div>
        </>
    );
}

const PANELS = [
    { x: 0, w: 800, clip: 'polygon(0 0, 800px 0, 660px 1080px, 0 1080px)' },
    { x: 660, w: 720, clip: 'polygon(140px 0, 720px 0, 580px 1080px, 0 1080px)' },
    { x: 1240, w: 680, clip: 'polygon(140px 0, 680px 0, 680px 1080px, 0 1080px)' },
];

function LineupVariant({ games, main, overrides, headline }) {
    // 대표 게임 다음에는 가격이 싼 순서로 두 개 (여러 개를 싸게 산다는 약속)
    const others = games.filter((g) => g.id !== main.id).sort((a, b) => a.current - b.current).slice(0, 2);
    return (
        <>
            {[main, ...others].map((g, i) => {
                const { x, w, clip } = PANELS[i];
                const focus = focusOf(g.id, overrides);
                return (
                    <div key={g.id} style={{ position: 'absolute', left: x, top: 0, width: w, height: STAGE_H, clipPath: clip, overflow: 'hidden' }}>
                        <KeyArt imageUrl={g.imageUrl} focus={focus} rect={keyArtRect(w, STAGE_H, focus, { targetX: 0.52, targetY: 0.45, zoom: 1.12 })} />
                        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(0deg, rgba(4,4,10,0.9) 0%, rgba(4,4,10,0.55) 26%, transparent 46%)' }} />
                    </div>
                );
            })}
            {[main, ...others].map((g, i) => (
                <div key={g.id} style={{ position: 'absolute', left: [48, 722, 1312][i], top: 806 }}>
                    <Price value={g.current} maxWidth={[580, 500, 540][i]} maxSize={172} />
                </div>
            ))}
            <div style={{ position: 'absolute', left: 48, top: 44, padding: '12px 40px', borderRadius: 26, background: SALE_RED, fontSize: 150, fontWeight: 900, lineHeight: 1.12, letterSpacing: '-0.045em', whiteSpace: 'nowrap', boxShadow: '0 18px 50px rgba(0,0,0,0.6)' }}>
                {headline}
            </div>
        </>
    );
}

const VARIANTS = { hero: HeroVariant, drop: DropVariant, lineup: LineupVariant };

export default function ThumbnailVariant({ variant, games, main, overrides }) {
    const Variant = VARIANTS[variant] ?? HeroVariant;
    const headline = `${games.every((g) => g.atl) ? '역대 최저가' : '할인 추천'} ${games.length}선`;
    return (
        <div style={{ position: 'absolute', left: 0, top: 0, width: STAGE_W, height: STAGE_H, background: '#06060c' }}>
            <Variant games={games} main={main} overrides={overrides} headline={headline} />
        </div>
    );
}
