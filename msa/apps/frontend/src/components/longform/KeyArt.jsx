import React from 'react';
import { heroRect, keyArtRect, keyArtSrc } from './artLayout';
import { STAGE_H, STAGE_W } from './engine';

/** 상자를 채우는 키아트. 느린 확대는 scale(인물 기준 transform)로 해야 픽셀 떨림이 없다 */
export function KeyArt({ imageUrl, focus, w, h, rect, scale = 1, x = 0, y = 0, style }) {
    const r = rect ?? keyArtRect(w, h, focus);
    if (!imageUrl) return null;
    return (
        <img
            src={keyArtSrc(imageUrl)} alt="" decoding="sync"
            style={{
                position: 'absolute', left: r.left, top: r.top, width: r.width, height: r.height, maxWidth: 'none', objectFit: 'cover',
                transform: `translate(${x}px, ${y}px) scale(${scale})`, transformOrigin: `${focus.x * 100}% ${focus.y * 100}%`,
                filter: focus.boost > 1 ? `brightness(${focus.boost}) contrast(1.06)` : undefined, ...style,
            }}
        />
    );
}

/** 롱폼 히어로 무대: 전체 화면 키아트 + 왼쪽·아래 글자 자리 음영 (오프닝과 인트로가 함께 써서 이어 붙는다) */
export function HeroArt({ imageUrl, focus, scale = 1, x = 0, y = 0 }) {
    return (
        <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: '#06060c' }}>
            <KeyArt imageUrl={imageUrl} focus={focus} w={STAGE_W} h={STAGE_H} rect={heroRect(focus)} scale={scale} x={x} y={y} />
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(4,4,10,0.9) 0%, rgba(4,4,10,0.76) 30%, rgba(4,4,10,0.3) 50%, transparent 64%)' }} />
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(0deg, rgba(4,4,10,0.72) 0%, transparent 34%)' }} />
        </div>
    );
}
