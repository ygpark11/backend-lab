import React from 'react';
import { Link } from 'react-router-dom';
import NoteVisualWidget from './NoteVisualWidget';

// 인라인 서식(**굵게**, `코드`, [링크](url))을 XSS 안전하게 React 엘리먼트로 변환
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
            tokens.push(
                <code key={key} className="px-1.5 py-0.5 rounded-md bg-surface border border-divider text-xs font-bold text-primary">
                    {raw.slice(1, -1)}
                </code>
            );
        } else if (raw.startsWith('[')) {
            const linkMatch = raw.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
            if (linkMatch) {
                const [, label, href] = linkMatch;
                if (href.startsWith('/')) {
                    tokens.push(
                        <Link key={key} to={href} className="font-bold text-ps-blue underline underline-offset-2 hover:opacity-80">
                            {label}
                        </Link>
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
                            className="pt-6 text-xl sm:text-2xl font-black tracking-tight text-primary border-t border-divider/60 first:border-t-0 first:pt-0 flex items-center gap-2.5"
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
                            className="p-4 sm:p-5 rounded-2xl bg-surface/90 border border-divider-strong border-l-4 border-l-ps-blue space-y-1.5 text-sm leading-7 text-primary/90 shadow-sm"
                        >
                            {block.lines.map((qLine, qIdx) => (
                                <p key={qIdx}>{renderInline(qLine)}</p>
                            ))}
                        </blockquote>
                    );
                }

                if (block.type === 'table') {
                    return (
                        <div key={idx} className="space-y-1.5">
                            <div className="overflow-x-auto rounded-2xl border border-divider-strong bg-surface/95 shadow-sm">
                                <div className="h-0.5 w-full bg-gradient-to-r from-ps-blue via-cyan-400/60 to-transparent" />
                                <table className="w-full min-w-[460px] text-left border-collapse text-xs sm:text-sm tabular-nums">
                                    <thead>
                                        <tr className="border-b border-divider bg-base/80">
                                            {block.headers.map((header, hIdx) => (
                                                <th
                                                    key={hIdx}
                                                    className="px-3.5 sm:px-4 py-3 font-black text-[11px] sm:text-xs tracking-wide text-primary whitespace-nowrap"
                                                >
                                                    {renderInline(header)}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-divider/60">
                                        {block.rows.map((row, rIdx) => (
                                            <tr
                                                key={rIdx}
                                                className="odd:bg-transparent even:bg-base/35 hover:bg-surface-hover/70 transition-colors"
                                            >
                                                {row.map((cell, cIdx) => (
                                                    <td
                                                        key={cIdx}
                                                        className={`px-3.5 sm:px-4 py-3 align-top leading-6 ${
                                                            cIdx === 0 ? 'font-bold text-primary' : 'text-secondary'
                                                        }`}
                                                    >
                                                        {renderInline(cell)}
                                                    </td>
                                                ))}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <p className="sm:hidden text-[11px] font-bold text-muted text-right pr-1">
                                표를 좌우로 밀어 전체 항목을 확인할 수 있습니다
                            </p>
                        </div>
                    );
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
