// 시그널 노트 정적 마크다운 로더 (Vite eager glob)

export const NOTE_CATEGORIES = [
    { id: 'ALL', label: '전체', desc: '세일 브리핑, 화제작 구매 분석, PS 실전 가이드 전체 목록' },
    { id: 'SALE_BRIEFING', label: '세일 브리핑', desc: '주요 프로모션의 역대 최저가와 함정 할인 데이터 정리' },
    { id: 'BUY_OR_WAIT', label: '살까 말까', desc: '화제작 1편의 가격 이력·할인 방어력·에디션 차액 심층 분석' },
    { id: 'PS_GUIDE', label: 'PS 가이드', desc: 'PS Plus 요금제, 연간 세일 주기, 구매 판단 실전 가이드' },
];

export const CATEGORY_LABEL_MAP = Object.fromEntries(
    NOTE_CATEGORIES.map(({ id, label }) => [id, label])
);

function parseArrayValue(raw) {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) return [];
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return [];
    return inner
        .split(',')
        .map((item) => item.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
}

function parseFrontmatter(rawText) {
    const normalized = rawText.replace(/\r\n/g, '\n').trim();
    if (!normalized.startsWith('---\n')) {
        return { data: {}, body: normalized };
    }

    const endIdx = normalized.indexOf('\n---\n', 4);
    if (endIdx === -1) {
        return { data: {}, body: normalized };
    }

    const headerBlock = normalized.slice(4, endIdx);
    const body = normalized.slice(endIdx + 5).trim();
    const data = {};

    for (const line of headerBlock.split('\n')) {
        const colonIdx = line.indexOf(':');
        if (colonIdx === -1) continue;
        const key = line.slice(0, colonIdx).trim();
        const rawValue = line.slice(colonIdx + 1).trim();

        if (rawValue.startsWith('[') && rawValue.endsWith(']')) {
            data[key] = parseArrayValue(rawValue);
        } else if (rawValue === 'true' || rawValue === 'false') {
            data[key] = rawValue === 'true';
        } else if (/^\d+$/.test(rawValue)) {
            data[key] = Number(rawValue);
        } else {
            data[key] = rawValue.replace(/^["']|["']$/g, '');
        }
    }

    return { data, body };
}

const rawNoteModules = import.meta.glob('../content/notes/*.md', {
    query: '?raw',
    import: 'default',
    eager: true,
});

const ALL_NOTES = Object.entries(rawNoteModules)
    .map(([filePath, rawContent]) => {
        const fileName = filePath.split('/').pop()?.replace(/\.md$/, '') || '';
        const { data, body } = parseFrontmatter(rawContent);
        const gameIds = Array.isArray(data.gameIds)
            ? data.gameIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0)
            : [];

        return {
            slug: data.slug || fileName,
            title: data.title || fileName,
            subtitle: data.subtitle || '',
            category: data.category || 'PS_GUIDE',
            publishedAt: data.publishedAt || '',
            updatedAt: data.updatedAt || data.publishedAt || '',
            readMinutes: Number(data.readMinutes) || 4,
            summary: data.summary || '',
            highlightStat: data.highlightStat || '',
            coverImage: data.coverImage || '',
            coverGallery: Array.isArray(data.coverGallery) ? data.coverGallery : [],
            tags: Array.isArray(data.tags) ? data.tags : [],
            gameIds,
            featured: Boolean(data.featured),
            body,
        };
    })
    .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));

export function getAllNotes() {
    return ALL_NOTES;
}

export function getNoteBySlug(slug) {
    return ALL_NOTES.find((note) => note.slug === slug) || null;
}

export function getRelatedNotes(currentNote, limit = 3) {
    if (!currentNote) return [];
    const others = ALL_NOTES.filter((n) => n.slug !== currentNote.slug);
    const sameCategory = others.filter((n) => n.category === currentNote.category);
    const differentCategory = others.filter((n) => n.category !== currentNote.category);
    return [...sameCategory, ...differentCategory].slice(0, limit);
}
