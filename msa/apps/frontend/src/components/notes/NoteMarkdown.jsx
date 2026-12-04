import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Circle, Square, Triangle, X } from 'lucide-react';
import NoteVisualWidget from './NoteVisualWidget';

const NoteInternalLink = ({ to, children }) => {
    const location = useLocation();
    const isGameDetail = /^\/games\/\d+$/.test(to);
    return (
        <Link
            to={to}
            state={isGameDetail ? { background: location } : undefined}
            className="font-bold text-ps-blue underline underline-offset-2 hover:opacity-80"
        >
            {children}
        </Link>
    );
};

const TIER_BADGE_MAP = {
    S: 'text-slate-700 dark:text-slate-200 border-slate-400/40 bg-slate-500/15',
    A: 'text-amber-700 dark:text-amber-300 border-amber-500/40 bg-amber-500/15',
    B: 'text-ps-blue border-ps-blue/35 bg-ps-blue/15',
    C: 'text-orange-600 dark:text-orange-400 border-orange-500/35 bg-orange-500/15',
    D: 'text-red-600 dark:text-red-400 border-red-500/35 bg-red-500/15',
};

function renderInlineCodeToken(codeText, key) {
    const normalized = codeText.trim().toUpperCase().replace(/_/g, ' ');

    if (normalized === 'BUY NOW') {
        return (
            <span
                key={key}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-green-500/15 border border-green-500/35 text-green-600 dark:text-green-400 text-[0.78em] font-black tracking-wide align-middle whitespace-nowrap"
            >
                <Circle className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                BUY NOW
            </span>
        );
    }

    if (normalized === 'GOOD OFFER') {
        return (
            <span
                key={key}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-yellow-500/15 border border-yellow-500/35 text-yellow-700 dark:text-yellow-400 text-[0.78em] font-black tracking-wide align-middle whitespace-nowrap"
            >
                <Triangle className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                GOOD OFFER
            </span>
        );
    }

    if (normalized === 'WAIT') {
        return (
            <span
                key={key}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-500/15 border border-red-500/35 text-red-600 dark:text-red-400 text-[0.78em] font-black tracking-wide align-middle whitespace-nowrap"
            >
                <X className="w-3 h-3 stroke-[3px] shrink-0" aria-hidden="true" />
                WAIT
            </span>
        );
    }

    if (normalized === 'TRACKING') {
        return (
            <span
                key={key}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-ps-blue/15 border border-ps-blue/35 text-ps-blue text-[0.78em] font-black tracking-wide align-middle whitespace-nowrap"
            >
                <Square className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                TRACKING
            </span>
        );
    }

    const tierMatch = codeText.trim().match(/^([SABCD])급(?:\s+.+)?$/);
    if (tierMatch) {
        return (
            <span
                key={key}
                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[0.82em] font-black align-middle whitespace-nowrap ${TIER_BADGE_MAP[tierMatch[1]]}`}
            >
                {codeText.trim()}
            </span>
        );
    }

    return (
        <code key={key} className="px-1.5 py-0.5 rounded-md bg-surface border border-divider text-xs font-bold text-primary">
            {codeText}
        </code>
    );
}

// 인라인 서식(**굵게**, `코드`/신호등, [링크](url))을 XSS 안전하게 React 엘리먼트로 변환
function renderInline(text) {
    const tokens = [];
    const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
    let lastIndex = 0;
    let match;

    while ((match = pattern.exec(text)) !== null) {
        if (match.index > lastIndex) {
            tokens.push(text.slice(lastIndex, match.index));
        }

        const raw = match[0];
        const key = `${match.index}-${raw.slice(0, 8)}`;

        if (raw.startsWith('**') && raw.endsWith('**')) {
            tokens.push(
                <strong key={key} className="font-black text-primary">
                    {raw.slice(2, -2)}
                </strong>
            );
        } else if (raw.startsWith('`') && raw.endsWith('`')) {
            tokens.push(renderInlineCodeToken(raw.slice(1, -1), key));
        } else if (raw.startsWith('[')) {
            const linkMatch = raw.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
            if (linkMatch) {
                const [, label, href] = linkMatch;
                if (href.startsWith('/')) {
                    tokens.push(
                        <NoteInternalLink key={key} to={href}>
                            {label}
                        </NoteInternalLink>
                    );
                } else if (/^https?:\/\//.test(href)) {
                    tokens.push(
                        <a
                            key={key}
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-ps-blue underline underline-offset-2 hover:opacity-80"
                        >
                            {label}
                        </a>
                    );
                } else {
                    tokens.push(label);
                }
            } else {
                tokens.push(raw);
            }
        }

        lastIndex = pattern.lastIndex;
    }

    if (lastIndex < text.length) {
        tokens.push(text.slice(lastIndex));
    }

    return tokens;
}

function parseTableRow(line) {
    return line
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => cell.trim());
}

function isTableSeparator(line) {
    return /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(line.trim());
}

function parseBlocks(markdown) {
    const lines = markdown.replace(/\r\n/g, '\n').split('\n');
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];
        const trimmed = line.trim();

        if (!trimmed) {
            i += 1;
            continue;
        }

        // 커스텀 데이터 비주얼 위젯 블록: :::widget <type> ... :::
        if (trimmed.startsWith(':::widget ')) {
            const widgetType = trimmed.slice(':::widget '.length).trim();
            i += 1;
            const jsonLines = [];
            while (i < lines.length && lines[i].trim() !== ':::') {
                jsonLines.push(lines[i]);
                i += 1;
            }
            if (i < lines.length && lines[i].trim() === ':::') {
                i += 1;
            }
            try {
                const payload = JSON.parse(jsonLines.join('\n'));
                blocks.push({ type: 'widget', widgetType, payload });
            } catch {
                // 잘못된 JSON 블록은 본문 렌더링을 깨지 않도록 생략
            }
            continue;
        }

        if (trimmed.startsWith('## ')) {
            blocks.push({ type: 'h2', text: trimmed.slice(3).trim() });
            i += 1;
            continue;
        }

        if (trimmed.startsWith('### ')) {
            blocks.push({ type: 'h3', text: trimmed.slice(4).trim() });
            i += 1;
            continue;
        }

        if (trimmed.startsWith('> ')) {
            const quoteLines = [];
            while (i < lines.length && lines[i].trim().startsWith('> ')) {
                quoteLines.push(lines[i].trim().slice(2).trim());
                i += 1;
            }
            blocks.push({ type: 'blockquote', lines: quoteLines });
            continue;
        }

        if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
            const headers = parseTableRow(trimmed);
            i += 2;
            const rows = [];
            while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
                rows.push(parseTableRow(lines[i]));
                i += 1;
            }
            blocks.push({ type: 'table', headers, rows });
            continue;
        }

        if (/^[-*]\s+/.test(trimmed)) {
            const items = [];
            while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
                items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
                i += 1;
            }
            blocks.push({ type: 'ul', items });
            continue;
        }

        if (/^\d+\.\s+/.test(trimmed)) {
            const items = [];
            while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
                items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
                i += 1;
            }
            blocks.push({ type: 'ol', items });
            continue;
        }

        const paragraphLines = [];
        while (
            i < lines.length &&
            lines[i].trim() !== '' &&
            !lines[i].trim().startsWith(':::widget ') &&
            !lines[i].trim().startsWith('## ') &&
            !lines[i].trim().startsWith('### ') &&
            !lines[i].trim().startsWith('> ') &&
            !/^[-*]\s+/.test(lines[i].trim()) &&
            !/^\d+\.\s+/.test(lines[i].trim()) &&
            !(lines[i].trim().includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
        ) {
            paragraphLines.push(lines[i].trim());
            i += 1;
        }
        blocks.push({ type: 'p', text: paragraphLines.join(' ') });
    }

    return blocks;
}

function stripMarkdownBold(text) {
    return (text || '').replace(/\*\*/g, '').trim();
}

function classifyColumn(header) {
    const h = stripMarkdownBold(header);
    if (h === '등급') return 'tier';
    if (h.includes('메타') || h.includes('유저')) return 'score';
    if (h.includes('마감')) return 'deadline';
    if (h.includes('차액') || h.includes('절감액')) return 'savings';
    if ((h.includes('정가') || h.includes('일반판')) && !h.includes('할인가') && !h.includes('할인율')) return 'originalPrice';
    if (h.includes('할인가') || h.includes('판매가') || h.includes('현재가') || (h.includes('12개월') && !h.includes('절감률'))) return 'price';
    if (h.includes('할인율') || h.includes('절감률')) return 'discount';
    if (h.includes('포인트') || h.includes('비고') || h.includes('전략') || h.includes('행동') || h.includes('특징') || h.includes('해석')) {
        return 'note';
    }
    return 'default';
}

// 본문/비고 셀 내부의 방어력 등급(S~D급) 및 핵심 키워드 강조
function renderNoteHighlights(text) {
    const plain = stripMarkdownBold(text);
    const pattern = /([SABCD]급|역대 최저가 갱신|역대 최저가 동률)/g;
    const parts = [];
    let lastIndex = 0;
    let match;

    while ((match = pattern.exec(plain)) !== null) {
        if (match.index > lastIndex) {
            parts.push(plain.slice(lastIndex, match.index));
        }
        const token = match[0];
        const key = `${match.index}-${token}`;
        if (/^[SABCD]급$/.test(token)) {
            const tierKey = token[0];
            parts.push(
                <span
                    key={key}
                    className={`inline-flex items-center px-1.5 py-0.5 mr-0.5 rounded text-[10px] font-black border align-middle ${TIER_BADGE_MAP[tierKey]}`}
                >
                    {token}
                </span>
            );
        } else {
            parts.push(
                <span key={key} className="font-bold text-green-600 dark:text-green-400">
                    {token}
                </span>
            );
        }
        lastIndex = pattern.lastIndex;
    }

    if (lastIndex < plain.length) {
        parts.push(plain.slice(lastIndex));
    }

    return parts.length > 0 ? parts : plain;
}

// 표 셀의 컬럼 성격에 맞춰 PS Tracker 아이덴티티 색상·위계 자동 적용
function renderSemanticCell(cell, colType, colIdx) {
    const plain = stripMarkdownBold(cell);

    if (colType === 'tier') {
        const tierMatch = plain.match(/^([SABCD])급(?:\s+(.+))?$/);
        if (tierMatch) {
            const [, tierKey] = tierMatch;
            return (
                <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-black border whitespace-nowrap ${TIER_BADGE_MAP[tierKey]}`}
                >
                    {plain}
                </span>
            );
        }
    }

    if (colType === 'originalPrice') {
        const priceMatch = plain.match(/^([0-9,]+원)(?:\s*(.+))?$/);
        if (priceMatch) {
            const [, amount, extra] = priceMatch;
            return (
                <span className="inline-flex flex-wrap items-center gap-1 whitespace-nowrap">
                    <span className="text-muted line-through font-medium">{amount}</span>
                    {extra && <span className="text-[11px] text-muted font-medium">{extra}</span>}
                </span>
            );
        }
        return <span className="text-muted line-through font-medium whitespace-nowrap">{plain}</span>;
    }

    if (colType === 'score') {
        const scoreMatch = plain.match(/^(\d{1,3})\s*\/\s*(\d+(?:\.\d+)?)$/);
        if (scoreMatch) {
            const meta = Number(scoreMatch[1]);
            const user = scoreMatch[2];
            const metaBadgeClass = meta >= 75
                ? 'bg-score-green-bg text-score-green-text'
                : meta >= 50
                    ? 'bg-score-yellow-bg text-score-yellow-text'
                    : 'bg-red-500/15 text-red-500';
            return (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className={`px-1.5 py-0.5 rounded font-black text-[11px] leading-none ${metaBadgeClass}`}>
                        {meta}
                    </span>
                    <span className="text-muted text-[11px]">/</span>
                    <span className="font-bold text-zinc-700 dark:text-zinc-200 text-xs">{user}</span>
                </span>
            );
        }
    }

    if (colType === 'deadline') {
        return (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-base border border-divider text-[11px] font-bold text-zinc-700 dark:text-zinc-200 whitespace-nowrap">
                {plain}
            </span>
        );
    }

    if (colType === 'savings') {
        return (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-green-500/15 border border-green-500/30 text-green-600 dark:text-green-400 text-xs font-black whitespace-nowrap">
                {plain}
            </span>
        );
    }

    if (colType === 'price') {
        const discountInParen = plain.match(/^(.*?)\s*\((-\d+%)\)\s*$/);
        if (discountInParen) {
            const [, pricePart, discountPart] = discountInParen;
            const editionSplit = pricePart.match(/^(디럭스|얼티밋|컴플리트|디렉터스\s*컷)\s+(.+)$/);
            return (
                <span className="inline-flex flex-wrap items-center gap-1.5">
                    {editionSplit ? (
                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                            <span className="text-[11px] font-bold text-secondary">{editionSplit[1]}</span>
                            <span className="font-black text-primary">{editionSplit[2]}</span>
                        </span>
                    ) : (
                        <span className="font-black text-primary whitespace-nowrap">{pricePart}</span>
                    )}
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-ps-blue/15 border border-ps-blue/30 text-ps-blue text-[11px] font-black leading-tight whitespace-nowrap">
                        {discountPart}
                    </span>
                </span>
            );
        }
        return <span className="font-black text-primary whitespace-nowrap">{plain}</span>;
    }

    if (colType === 'discount') {
        const pctMatch = plain.match(/^(.*?)\(?(-?\d+(?:\.\d+)?%(?:\s*절감)?)\)?(.*)$/);
        if (pctMatch) {
            const [, before, badge, after] = pctMatch;
            return (
                <span className="inline-flex flex-wrap items-center gap-1.5">
                    {before.trim() && <span className="text-xs text-secondary">{before.trim()}</span>}
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-ps-blue/15 border border-ps-blue/30 text-ps-blue text-[11px] font-black leading-tight whitespace-nowrap">
                        {badge}
                    </span>
                    {after.trim() && <span className="text-[11px] text-muted">{after.trim()}</span>}
                </span>
            );
        }
        return <span className="font-bold text-secondary whitespace-nowrap">{plain}</span>;
    }

    if (colType === 'note') {
        const isBoldAll = cell.trim().startsWith('**') && cell.trim().endsWith('**');
        return (
            <span className={isBoldAll ? 'font-bold text-primary' : 'text-zinc-700 dark:text-zinc-200'}>
                {renderNoteHighlights(cell)}
            </span>
        );
    }

    if (colIdx === 0) {
        return <span className="font-black text-primary">{plain}</span>;
    }

    return renderInline(cell);
}

const NoteTable = ({ headers, rows }) => {
    const colTypes = headers.map((h) => classifyColumn(h));
    const origPriceIdx = colTypes.indexOf('originalPrice');
    const priceIdx = colTypes.indexOf('price');
    const hasDealPriceHero = origPriceIdx > 0 && priceIdx > 0;

    return (
        <div className="my-1">
            {/* 모바일(< sm): 가로 스크롤·타이틀 쪼개짐 없는 세로 카드 리스트 */}
            <div className="sm:hidden space-y-2.5 tabular-nums">
                {rows.map((row, rIdx) => {
                    const remainingCols = headers
                        .map((header, cIdx) => ({
                            header: stripMarkdownBold(header),
                            cell: row[cIdx] ?? '',
                            colType: colTypes[cIdx],
                            cIdx,
                        }))
                        .filter(({ cIdx }) => {
                            if (cIdx === 0) return false;
                            if (hasDealPriceHero && (cIdx === origPriceIdx || cIdx === priceIdx)) return false;
                            return true;
                        });

                    const shortCols = remainingCols.filter(
                        ({ colType, cell }) => colType !== 'note' && stripMarkdownBold(cell).length <= 22
                    );
                    const longCols = remainingCols.filter(
                        ({ colType, cell }) => colType === 'note' || stripMarkdownBold(cell).length > 22
                    );

                    return (
                        <div
                            key={rIdx}
                            className="rounded-2xl bg-surface border border-divider-strong p-3.5 shadow-sm space-y-2.5 relative overflow-hidden"
                        >
                            <div className="h-0.5 w-full absolute top-0 left-0 bg-gradient-to-r from-ps-blue/80 via-cyan-400/40 to-transparent" />

                            {/* 카드 헤더: 1열 타이틀 풀폭 */}
                            <div className="text-sm font-black text-primary leading-snug pt-0.5">
                                {renderSemanticCell(row[0] ?? '', colTypes[0], 0)}
                            </div>

                            {/* 딜 표 전용 가격 스트립 (정가 취소선 -> 할인가 + 할인율 배지) */}
                            {hasDealPriceHero && (
                                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 py-2 px-3 rounded-xl bg-base border border-divider">
                                    <span className="text-xs">
                                        {renderSemanticCell(row[origPriceIdx] ?? '', 'originalPrice', origPriceIdx)}
                                    </span>
                                    <span className="text-sm">
                                        {renderSemanticCell(row[priceIdx] ?? '', 'price', priceIdx)}
                                    </span>
                                </div>
                            )}

                            {/* 짧은 메타 항목 2열 그리드 */}
                            {shortCols.length > 0 && (
                                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 pt-0.5">
                                    {shortCols.map(({ header, cell, colType, cIdx }) => (
                                        <div key={cIdx} className="space-y-0.5 min-w-0">
                                            <dt className="text-[10px] font-bold text-muted">{header}</dt>
                                            <dd className="text-xs leading-5">
                                                {renderSemanticCell(cell, colType, cIdx)}
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                            )}

                            {/* 핵심 포인트·비고·전략 등 긴 설명은 풀폭 */}
                            {longCols.length > 0 && (
                                <div className="space-y-1.5 pt-2 border-t border-divider">
                                    {longCols.map(({ header, cell, colType, cIdx }) => (
                                        <div key={cIdx} className="space-y-0.5">
                                            <p className="text-[10px] font-bold text-muted">{header}</p>
                                            <p className="text-xs leading-5">
                                                {renderSemanticCell(cell, colType, cIdx)}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>

            {/* 태블릿·PC(sm:+): 정보 위계 및 Identity 컬러가 반영된 비교 표 */}
            <div className="hidden sm:block overflow-x-auto rounded-2xl border border-divider-strong bg-surface shadow-sm">
                <div className="h-0.5 w-full bg-gradient-to-r from-ps-blue via-cyan-400/60 to-transparent" />
                <table className="w-full text-left border-collapse text-xs sm:text-[13px] tabular-nums">
                    <thead>
                        <tr className="border-b border-divider-strong bg-base">
                            {headers.map((header, hIdx) => (
                                <th
                                    key={hIdx}
                                    className="px-3.5 py-3 font-black text-[11px] tracking-wide text-secondary whitespace-nowrap"
                                >
                                    {renderInline(header)}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-divider">
                        {rows.map((row, rIdx) => (
                            <tr
                                key={rIdx}
                                className="odd:bg-transparent even:bg-black/[0.02] dark:even:bg-white/[0.02] hover:bg-surface-hover transition-colors"
                            >
                                {row.map((cell, cIdx) => {
                                    const colType = colTypes[cIdx];
                                    const isCompactCol =
                                        colType === 'originalPrice' ||
                                        colType === 'score' ||
                                        colType === 'deadline' ||
                                        colType === 'savings' ||
                                        colType === 'tier';

                                    return (
                                        <td
                                            key={cIdx}
                                            className={`px-3.5 py-3 align-middle leading-5 ${
                                                isCompactCol ? 'whitespace-nowrap' : ''
                                            } ${cIdx === 0 ? 'font-bold text-primary' : 'text-secondary'}`}
                                        >
                                            {renderSemanticCell(cell, colType, cIdx)}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

const NoteMarkdown = ({ content }) => {
    const blocks = parseBlocks(content || '');

    return (
        <div className="space-y-6 text-sm sm:text-[15.5px] leading-7 sm:leading-8 text-secondary break-keep">
            {blocks.map((block, idx) => {
                if (block.type === 'widget') {
                    return (
                        <NoteVisualWidget
                            key={idx}
                            widgetType={block.widgetType}
                            payload={block.payload}
                        />
                    );
                }

                if (block.type === 'h2') {
                    return (
                        <h2
                            key={idx}
                            className="pt-6 text-xl sm:text-2xl font-black tracking-tight text-primary border-t border-divider-strong first:border-t-0 first:pt-0 flex items-center gap-2.5"
                        >
                            <span className="w-1 h-5 rounded-full bg-ps-blue shrink-0" aria-hidden="true" />
                            <span>{renderInline(block.text)}</span>
                        </h2>
                    );
                }

                if (block.type === 'h3') {
                    return (
                        <h3 key={idx} className="pt-1 text-base sm:text-lg font-black text-primary">
                            {renderInline(block.text)}
                        </h3>
                    );
                }

                if (block.type === 'blockquote') {
                    return (
                        <blockquote
                            key={idx}
                            className="p-4 sm:p-5 rounded-2xl bg-surface border border-divider-strong border-l-4 border-l-ps-blue space-y-1.5 text-sm leading-7 text-primary shadow-sm"
                        >
                            {block.lines.map((qLine, qIdx) => (
                                <p key={qIdx}>{renderInline(qLine)}</p>
                            ))}
                        </blockquote>
                    );
                }

                if (block.type === 'table') {
                    return <NoteTable key={idx} headers={block.headers} rows={block.rows} />;
                }

                if (block.type === 'ul') {
                    return (
                        <ul key={idx} className="space-y-2.5 pl-1">
                            {block.items.map((item, itemIdx) => (
                                <li key={itemIdx} className="flex items-start gap-2.5">
                                    <span className="mt-2.5 w-1.5 h-1.5 rounded-full bg-ps-blue shrink-0" aria-hidden="true" />
                                    <span>{renderInline(item)}</span>
                                </li>
                            ))}
                        </ul>
                    );
                }

                if (block.type === 'ol') {
                    return (
                        <ol key={idx} className="space-y-2.5 pl-1">
                            {block.items.map((item, itemIdx) => (
                                <li key={itemIdx} className="flex items-start gap-2.5">
                                    <span className="mt-0.5 w-5 h-5 rounded-md bg-ps-blue/10 border border-ps-blue/25 text-ps-blue text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums">
                                        {itemIdx + 1}
                                    </span>
                                    <span>{renderInline(item)}</span>
                                </li>
                            ))}
                        </ol>
                    );
                }

                return <p key={idx}>{renderInline(block.text)}</p>;
            })}
        </div>
    );
};

export default NoteMarkdown;
