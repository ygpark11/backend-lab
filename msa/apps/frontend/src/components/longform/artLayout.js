// 16:9 원본 키아트를 화면 비율에 맞춰 자르는 계산 (순수 함수).
// 스토어 원본은 대부분 16:9라 세로로 가운데를 자르면 인물 얼굴이 잘린다. 게임마다 인물 위치(focus)를 두고 그 점을 기준으로 자른다.
import { STAGE_H, STAGE_W, clamp } from './engine';
import { getOptimizedSrc } from '../../utils/imageUtils';

const ART_RATIO = 16 / 9;
const DEFAULT_FOCUS = { x: 0.62, y: 0.32, boost: 1 };

// 인물 얼굴(없으면 중심 피사체)의 위치 비율. boost는 어두운 원본의 밝기 보정값이다.
// 표에 없는 게임은 기본값을 쓰고, 어긋나면 URL의 focus=게임ID:0.57x0.25 로 맞춘다
const FOCUS = {
    391: { x: 0.70, y: 0.27 }, 2301: { x: 0.64, y: 0.30 }, 819: { x: 0.61, y: 0.22 }, 2112: { x: 0.64, y: 0.35 },
    269: { x: 0.65, y: 0.42 }, 1739: { x: 0.68, y: 0.25, boost: 1.45 }, 2084: { x: 0.66, y: 0.30 }, 3713: { x: 0.49, y: 0.20 },
    279: { x: 0.57, y: 0.25, boost: 1.9 }, 891: { x: 0.79, y: 0.45, boost: 1.5 }, 1782: { x: 0.74, y: 0.28, boost: 1.3 },
    81: { x: 0.74, y: 0.45 }, 263: { x: 0.58, y: 0.40 }, 436: { x: 0.64, y: 0.18 }, 700: { x: 0.55, y: 0.30 },
    387: { x: 0.61, y: 0.35 }, 3930: { x: 0.60, y: 0.45 }, 4008: { x: 0.57, y: 0.35 }, 818: { x: 0.67, y: 0.50, boost: 1.25 },
    462: { x: 0.60, y: 0.50 }, 388: { x: 0.61, y: 0.40, boost: 1.2 }, 821: { x: 0.53, y: 0.60 }, 424: { x: 0.62, y: 0.30 },
    1929: { x: 0.68, y: 0.50, boost: 1.3 }, 5: { x: 0.71, y: 0.30 }, 52: { x: 0.59, y: 0.25 }, 791: { x: 0.59, y: 0.40 },
};

/** 화면을 가득 채우는 키아트용 고해상도 주소 */
export const keyArtSrc = (url) => getOptimizedSrc(url, 2560);

/** "279:0.57x0.25,391:0.7x0.3" → { 279: { x, y } } */
export function parseFocus(str) {
    const out = {};
    for (const part of (str ?? '').split(',')) {
        const m = part.trim().match(/^(\d+):([\d.]+)x([\d.]+)$/);
        if (m) out[m[1]] = { x: clamp(Number(m[2])), y: clamp(Number(m[3])) };
    }
    return out;
}

export const focusOf = (gameId, overrides = {}) => ({ ...DEFAULT_FOCUS, ...FOCUS[gameId], ...overrides[gameId] });

/** "391:레드 데드 리뎀션 2|279:바이오하자드 RE:4" → { 391: '...', 279: '...' } (이름에 콜론이 있을 수 있어 첫 콜론에서만 나눈다) */
export function parseLabels(str) {
    const out = {};
    for (const part of (str ?? '').split('|')) {
        const at = part.indexOf(':');
        if (at > 0 && part.slice(at + 1).trim()) out[part.slice(0, at).trim()] = part.slice(at + 1).trim();
    }
    return out;
}

/** 상자(w x h)를 덮는 키아트의 위치·크기. 인물(focus)을 상자의 (targetX, targetY) 비율 지점에 최대한 맞춘다 */
export function keyArtRect(w, h, focus, { targetX = 0.5, targetY = 0.4, zoom = 1 } = {}) {
    const ih = Math.max(h, w / ART_RATIO) * zoom;
    const iw = ih * ART_RATIO;
    return {
        width: iw,
        height: ih,
        left: clamp(w * targetX - focus.x * iw, w - iw, 0),
        top: clamp(h * targetY - focus.y * ih, h - ih, 0),
    };
}

// 1920x1080 히어로 구도: 왼쪽에 가격을 놓을 자리를 비우고 인물을 오른쪽에 둔다
export const HERO_TARGET_X = 0.73;
export function heroRect(focus) {
    return keyArtRect(STAGE_W, STAGE_H, focus, { targetX: HERO_TARGET_X, targetY: 0.34, zoom: clamp(HERO_TARGET_X / focus.x, 1, 1.28) });
}

// 오프닝 마지막 프레임과 1번 게임 인트로 첫 프레임의 키아트 배율. 같아야 컷이 보이지 않는다
export const HERO_SEAM_SCALE = 1.06;

/** 가격 문자열을 maxWidth 안에 넣는 글자 크기 (숫자 약 0.57em, 쉼표 약 0.25em, "원" 0.4em) */
export function fitPriceSize(text, maxWidth, maxSize) {
    const em = Array.from(text).reduce((acc, ch) => acc + (ch === ',' ? 0.25 : 0.57), 0.45);
    return Math.min(maxSize, Math.floor(maxWidth / em));
}

/** 한 줄 제목을 maxWidth 안에 넣는 글자 크기 */
export function fitTitleSize(text, maxWidth, maxSize, minSize) {
    const em = Array.from(text).reduce((acc, ch) => acc + (/[가-힣]/.test(ch) ? 0.9 : ch === ' ' || ch === ':' ? 0.28 : 0.62), 0);
    return Math.max(minSize, Math.min(maxSize, Math.floor(maxWidth / em)));
}
