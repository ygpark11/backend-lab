#!/usr/bin/env node
/**
 * 시그널 노트 품질 검증 및 public/sitemap-pages.xml 자동 동기화 스크립트.
 *
 * 검사 항목:
 * 1. Frontmatter 필수 필드(slug, title, category, publishedAt, summary) 및 중복 slug 검사
 * 2. :::widget ... ::: JSON 문법 검증
 * 3. 이모지 금지(NO_EMOJI_RULE) 및 과장·단정 표현 금지 검사
 * 4. public/sitemap-pages.xml의 모든 /notes/* URL 및 lastmod 자동 갱신
 *
 * 사용법:
 *   npm run notes:sync
 *   npm run notes:sync -- --check   (파일 수정 없이 검증만 수행)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, '..');
const NOTES_DIR = path.join(FRONTEND_ROOT, 'src', 'content', 'notes');
const SITEMAP_PATH = path.join(FRONTEND_ROOT, 'public', 'sitemap-pages.xml');

const VALID_CATEGORIES = new Set(['SALE_BRIEFING', 'BUY_OR_WAIT', 'PS_GUIDE']);
const VALID_WIDGETS = new Set([
    'price-steps',
    'edition-vs',
    'score-gap',
    'defense-spectrum',
    'plus-monthly',
    'trap-alert',
    'deadline-board',
    'value-meter',
]);

// NO_EMOJI_RULE: 서로게이트 페어 기반 이모지 및 장식 기호 탐지
const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

// 과장·단정 표현 금지 리스트 (단, '불확실'은 신중한 완곡 표현이므로 제외)
const EXAGGERATION_PATTERN = /(무려|100%|(?<!불)확실|압도적|최정상|극단적|단 1원|교과서적|손에 꼽|고민이 필요 없|망설일 이유|무조건|금물|완벽|대박|충격|역대급)/g;

function parseFrontmatter(rawText) {
    const normalized = rawText.replace(/\r\n/g, '\n').trim();
    if (!normalized.startsWith('---\n')) {
        return { data: {}, body: normalized };
    }
    const endIdx = normalized.indexOf('\n---\n', 4);
    if (endIdx === -1) {
        return { data: {}, body: normalized };
    }
    const header = normalized.slice(4, endIdx);
    const body = normalized.slice(endIdx + 5).trim();
    const data = {};

    for (const line of header.split('\n')) {
        const idx = line.indexOf(':');
        if (idx === -1) continue;
        const key = line.slice(0, idx).trim();
        const val = line.slice(idx + 1).trim();
        data[key] = val.replace(/^["']|["']$/g, '');
    }
    return { data, body };
}

function validateWidgets(body, fileName, errors) {
    const lines = body.split('\n');
    let i = 0;
    let widgetCount = 0;
    while (i < lines.length) {
        const trimmed = lines[i].trim();
        if (trimmed.startsWith(':::widget ')) {
            const widgetType = trimmed.slice(':::widget '.length).trim();
            if (!VALID_WIDGETS.has(widgetType)) {
                errors.push(`${fileName}: 알 수 없는 위젯 타입 '${widgetType}'`);
            }
            i += 1;
            const jsonLines = [];
            while (i < lines.length && lines[i].trim() !== ':::') {
                jsonLines.push(lines[i]);
                i += 1;
            }
            if (i >= lines.length || lines[i].trim() !== ':::') {
                errors.push(`${fileName}: :::widget ${widgetType} 블록이 ':::'로 닫히지 않았습니다.`);
                break;
            }
            try {
                JSON.parse(jsonLines.join('\n'));
                widgetCount += 1;
            } catch (e) {
                errors.push(`${fileName}: :::widget ${widgetType} JSON 파싱 오류 (${e.message})`);
            }
        }
        i += 1;
    }
    return widgetCount;
}

function buildSitemapXml(notes) {
    const latestNoteDate = notes[0]?.updatedAt || notes[0]?.publishedAt || new Date().toISOString().slice(0, 10);

    const staticTop = [
        { loc: 'https://ps-signal.com/', lastmod: latestNoteDate, changefreq: 'daily', priority: '1.0' },
        { loc: 'https://ps-signal.com/notes', lastmod: latestNoteDate, changefreq: 'weekly', priority: '0.9' },
    ];

    const noteUrls = notes.map((note) => ({
        loc: `https://ps-signal.com/notes/${note.slug}`,
        lastmod: note.updatedAt || note.publishedAt,
        changefreq: note.category === 'PS_GUIDE' ? 'monthly' : 'weekly',
        priority: '0.8',
    }));

    const staticBottom = [
        { loc: 'https://ps-signal.com/ps-plus', lastmod: latestNoteDate, changefreq: 'daily', priority: '0.9' },
        { loc: 'https://ps-signal.com/monthly-games', lastmod: latestNoteDate, changefreq: 'daily', priority: '0.8' },
        { loc: 'https://ps-signal.com/curation', lastmod: latestNoteDate, changefreq: 'daily', priority: '0.7' },
        { loc: 'https://ps-signal.com/insights', lastmod: latestNoteDate, changefreq: 'daily', priority: '0.7' },
        { loc: 'https://ps-signal.com/discover', lastmod: latestNoteDate, changefreq: 'daily', priority: '0.6' },
        { loc: 'https://ps-signal.com/arcade', lastmod: latestNoteDate, changefreq: 'monthly', priority: '0.5' },
        { loc: 'https://ps-signal.com/guide', lastmod: latestNoteDate, changefreq: 'monthly', priority: '0.7' },
        { loc: 'https://ps-signal.com/about', lastmod: latestNoteDate, changefreq: 'monthly', priority: '0.6' },
        { loc: 'https://ps-signal.com/privacy', lastmod: '2026-11-04', changefreq: 'yearly', priority: '0.3' },
        { loc: 'https://ps-signal.com/terms', lastmod: '2026-11-04', changefreq: 'yearly', priority: '0.3' },
    ];

    const entries = [...staticTop, ...noteUrls, ...staticBottom];
    const blocks = entries.map(
        (u) =>
            `    <url>\n` +
            `        <loc>${u.loc}</loc>\n` +
            `        <lastmod>${u.lastmod}</lastmod>\n` +
            `        <changefreq>${u.changefreq}</changefreq>\n` +
            `        <priority>${u.priority}</priority>\n` +
            `    </url>`
    );

    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${blocks.join('\n\n')}\n</urlset>\n`;
}

function main() {
    const checkOnly = process.argv.includes('--check');
    const files = fs.readdirSync(NOTES_DIR).filter((f) => f.endsWith('.md')).sort();

    if (files.length === 0) {
        console.error('[notes:sync] 노트 파일이 없습니다.');
        process.exit(1);
    }

    const errors = [];
    const notes = [];
    const seenSlugs = new Set();
    let totalWidgets = 0;

    for (const fileName of files) {
        const fullPath = path.join(NOTES_DIR, fileName);
        const raw = fs.readFileSync(fullPath, 'utf8');
        const { data, body } = parseFrontmatter(raw);

        for (const req of ['slug', 'title', 'category', 'publishedAt', 'summary']) {
            if (!data[req]) {
                errors.push(`${fileName}: 필수 frontmatter '${req}' 누락`);
            }
        }

        if (data.category && !VALID_CATEGORIES.has(data.category)) {
            errors.push(`${fileName}: 허용되지 않은 category '${data.category}'`);
        }

        if (data.slug) {
            if (seenSlugs.has(data.slug)) {
                errors.push(`${fileName}: 중복 slug '${data.slug}'`);
            }
            seenSlugs.add(data.slug);
        }

        if (EMOJI_PATTERN.test(raw)) {
            errors.push(`${fileName}: 이모지가 포함되어 있습니다 (NO_EMOJI_RULE 위반)`);
        }

        const exaggerations = [...raw.matchAll(EXAGGERATION_PATTERN)].map((m) => m[0]);
        if (exaggerations.length > 0) {
            errors.push(`${fileName}: 과장·단정 표현 감지 -> [${[...new Set(exaggerations)].join(', ')}]`);
        }

        totalWidgets += validateWidgets(body, fileName, errors);

        notes.push({
            fileName,
            slug: data.slug,
            category: data.category,
            publishedAt: data.publishedAt,
            updatedAt: data.updatedAt || data.publishedAt,
        });
    }

    if (errors.length > 0) {
        console.error('[notes:sync] 검증 실패:');
        for (const err of errors) {
            console.error(`  - ${err}`);
        }
        process.exit(1);
    }

    notes.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
    const nextXml = buildSitemapXml(notes);
    const prevXml = fs.existsSync(SITEMAP_PATH) ? fs.readFileSync(SITEMAP_PATH, 'utf8') : '';

    if (checkOnly) {
        console.log(`[notes:sync] 검증 통과: 노트 ${notes.length}편, 모션 위젯 ${totalWidgets}개, 이모지·과장 표현 0건`);
        if (nextXml.replace(/\r\n/g, '\n') !== prevXml.replace(/\r\n/g, '\n')) {
            console.error('[notes:sync] public/sitemap-pages.xml이 최신 상태가 아닙니다. npm run notes:sync를 실행하세요.');
            process.exit(1);
        }
        return;
    }

    fs.writeFileSync(SITEMAP_PATH, nextXml, 'utf8');
    console.log(`[notes:sync] 완료: 노트 ${notes.length}편 검증(모션 위젯 ${totalWidgets}개, 위반 0건) 및 sitemap-pages.xml 동기화 완료`);
}

main();
