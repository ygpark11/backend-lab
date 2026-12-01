import React, { useState, useEffect, useRef } from 'react';
import {
    X, Megaphone, Rocket, Wrench, Info, CalendarDays, ChevronRight,
    Triangle, Circle, Square, AlertTriangle, Loader2, Edit2, Trash2, Plus,
    Bold, Quote, List, IndentIncrease, IndentDecrease, Eye, PenLine, FileText
} from 'lucide-react';
import client from '../api/client';
import { useCurrentUser } from '../hooks/useCurrentUser';
import toast from 'react-hot-toast';

const NOTICE_TEMPLATES = {
    UPDATE: `> 이번 업데이트의 핵심 변경 사항을 한 줄로 요약해 주세요.

- 주요 신규 기능
  - 세부 설명을 입력하세요.
  - **강조할 키워드**는 이렇게 표시할 수 있습니다.

- 개선 사항
  - 세부 개선 내용을 입력하세요.`,
    FIX: `> 서비스 이용에 불편을 드려 죄송합니다. 확인된 오류를 수정했습니다.

- 수정된 오류
  - **오류 발생 영역**: 원인 및 수정 내용을 입력하세요.
  - 추가 수정 사항을 입력하세요.

- 참고 사항
  - 정상 반영을 위해 필요 시 새로고침(F5)을 권장합니다.`,
    MAINTENANCE: `> 안정적인 서비스 제공을 위해 서버 점검이 진행됩니다.

- 점검 일시
  - **2026년 00월 00일 (요일) 00:00 ~ 00:00** (약 0시간)

- 점검 영향
  - 점검 시간 동안 서비스 접속 및 트로피 동기화가 일시 중단됩니다.

- 주요 작업 내용
  - 작업 내용을 입력하세요.`,
    INFO: `> 공지사항의 핵심 안내 문구를 입력하세요.

- 안내 사항
  - 세부 내용을 입력하세요.
  - **중요 안내** 내용을 입력하세요.

항상 PS Tracker를 이용해 주셔서 감사합니다.`
};

const getTypeConfig = (type) => {
    switch (type) {
        case 'UPDATE': // 업데이트 (Blue 벤토 토큰)
            return {
                icon: <Rocket className="w-3.5 h-3.5" />,
                label: '업데이트',
                color: 'text-blue-600 dark:text-blue-500',
                bg: 'bg-[var(--bento-blue-from)]',
                border: 'border-[color:var(--bento-blue-border)]',
                glow: 'drop-shadow-[0_0_8px_rgba(59,130,246,0.5)]',
                NodeIcon: X,
                nodeStyle: 'stroke-[4px]'
            };
        case 'FIX': // 버그 수정 (Cyan 벤토 토큰)
            return {
                icon: <Wrench className="w-3.5 h-3.5" />,
                label: '버그 수정',
                color: 'text-cyan-600 dark:text-cyan-500',
                bg: 'bg-[var(--bento-cyan-from)]',
                border: 'border-[color:var(--bento-cyan-border)]',
                glow: 'drop-shadow-[0_0_8px_rgba(6,182,212,0.5)]',
                NodeIcon: Triangle,
                nodeStyle: 'stroke-[3px]'
            };
        case 'MAINTENANCE': // 서버 점검 (Red 벤토 토큰)
            return {
                icon: <AlertTriangle className="w-3.5 h-3.5" />,
                label: '서버 점검',
                color: 'text-red-600 dark:text-red-500',
                bg: 'bg-[var(--bento-red-from)]',
                border: 'border-[color:var(--bento-red-border)]',
                glow: 'drop-shadow-[0_0_8px_rgba(239,68,68,0.5)]',
                NodeIcon: Circle,
                nodeStyle: 'stroke-[3px]'
            };
        case 'INFO': // 일반 공지 (Pink 벤토 토큰)
        default:
            return {
                icon: <Info className="w-3.5 h-3.5" />,
                label: '공지사항',
                color: 'text-pink-600 dark:text-pink-500',
                bg: 'bg-[var(--bento-pink-from)]',
                border: 'border-[color:var(--bento-pink-border)]',
                glow: 'drop-shadow-[0_0_8px_rgba(236,72,153,0.5)]',
                NodeIcon: Square,
                nodeStyle: 'stroke-[3px]'
            };
    }
};

// 날짜 포맷 변환 함수 (YYYY. MM. DD)
const formatDate = (dateStr) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    return `${date.getFullYear()}. ${String(date.getMonth() + 1).padStart(2, '0')}. ${String(date.getDate()).padStart(2, '0')}`;
};

const renderInlineText = (text) => {
    if (!text || !text.includes('**')) return text;

    const parts = text.split(/(\*\*[^*\n]+?\*\*)/g);
    return parts.map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return (
                <strong key={idx} className="font-bold text-primary">
                    {part.slice(2, -2)}
                </strong>
            );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
};

const SmartTextRenderer = ({ content, config }) => {
    if (!content) return null;

    return (
        <div className="text-sm md:text-base text-secondary leading-[1.7]">
            {content.split('\n').map((line, idx) => {
                if (!line.trim()) {
                    return <div key={idx} className="h-4 md:h-5"></div>;
                }

                const leadingSpaces = line.match(/^(\s*)/)[1];
                const indentLevel = Math.floor(leadingSpaces.replace(/\t/g, '  ').length / 2);
                const indentStyle = { paddingLeft: indentLevel > 0 ? `${indentLevel * 1.2}rem` : '0' };
                const trimmedLine = line.trim();

                // 인용구 (Blockquote)
                if (trimmedLine.startsWith('> ')) {
                    const cleanText = trimmedLine.substring(2);
                    return (
                        <div key={idx} style={indentStyle} className="mt-2 mb-2">
                            <div className={`pl-3 md:pl-4 py-1.5 md:py-2 border-l-[3px] ${config.border} bg-surface-hover rounded-r-lg`}>
                                <span className="text-secondary font-medium italic drop-shadow-sm">{renderInlineText(cleanText)}</span>
                            </div>
                        </div>
                    );
                }

                // 리스트
                if (trimmedLine.startsWith('- ') || trimmedLine.startsWith('* ')) {
                    const cleanText = trimmedLine.substring(2);
                    const isSubList = indentLevel > 0;

                    return (
                        <div key={idx} style={indentStyle} className="flex items-start gap-2.5 mt-2 ml-1 md:ml-2">
                            {isSubList ? (
                                <div className="w-1.5 h-1.5 rounded-full border border-secondary shrink-0 mt-[8.5px] md:mt-[10.5px] opacity-70" />
                            ) : (
                                <ChevronRight className={`w-4 h-4 md:w-5 md:h-5 ${config.color} shrink-0 mt-[3px] md:mt-1 opacity-70`} />
                            )}
                            <span className="text-secondary group-hover/card:text-primary transition-colors font-medium">{renderInlineText(cleanText)}</span>
                        </div>
                    );
                }

                // 일반 텍스트
                return (
                    <div key={idx} style={indentStyle} className="mb-1 text-secondary group-hover/card:text-primary transition-colors">
                        {renderInlineText(trimmedLine)}
                    </div>
                );
            })}
        </div>
    );
};

const NoticeModal = ({ isOpen, onClose }) => {
    const [notices, setNotices] = useState([]);
    const [page, setPage] = useState(0);
    const [hasMore, setHasMore] = useState(true);
    const [isLoading, setIsLoading] = useState(false);

    const [isEditing, setIsEditing] = useState(false);
    const [editorTab, setEditorTab] = useState('write');
    const [editingCreatedAt, setEditingCreatedAt] = useState(null);
    const [showTemplateConfirm, setShowTemplateConfirm] = useState(false);
    const [formData, setFormData] = useState({ type: 'INFO', title: '', content: '' });

    const { isAdmin } = useCurrentUser();
    const observerTarget = useRef(null);
    const textareaRef = useRef(null);

    const openNewNotice = () => {
        setFormData({ type: 'INFO', title: '', content: '' });
        setEditingCreatedAt(null);
        setEditorTab('write');
        setShowTemplateConfirm(false);
        setIsEditing(true);
    };

    const closeEditor = () => {
        setIsEditing(false);
        setEditorTab('write');
        setShowTemplateConfirm(false);
        setEditingCreatedAt(null);
    };

    const updateContentWithSelection = (newValue, nextSelStart, nextSelEnd) => {
        setFormData(prev => ({ ...prev, content: newValue }));
        setShowTemplateConfirm(false);
        requestAnimationFrame(() => {
            if (textareaRef.current) {
                textareaRef.current.focus();
                textareaRef.current.setSelectionRange(nextSelStart, nextSelEnd);
            }
        });
    };

    const handleApplyTemplate = () => {
        const template = NOTICE_TEMPLATES[formData.type] || NOTICE_TEMPLATES.INFO;
        setEditorTab('write');
        updateContentWithSelection(template, template.length, template.length);
    };

    const handleTemplateRequest = () => {
        if (!formData.content.trim()) {
            handleApplyTemplate();
            return;
        }
        setShowTemplateConfirm(true);
    };

    const handleToggleBold = () => {
        const el = textareaRef.current;
        if (!el) return;

        const value = formData.content;
        const start = el.selectionStart;
        const end = el.selectionEnd;

        if (start === end) {
            const placeholder = '강조 텍스트';
            const nextValue = `${value.slice(0, start)}**${placeholder}**${value.slice(end)}`;
            updateContentWithSelection(nextValue, start + 2, start + 2 + placeholder.length);
            return;
        }

        const selected = value.slice(start, end);
        if (selected.startsWith('**') && selected.endsWith('**') && selected.length >= 4) {
            const unwrapped = selected.slice(2, -2);
            const nextValue = `${value.slice(0, start)}${unwrapped}${value.slice(end)}`;
            updateContentWithSelection(nextValue, start, start + unwrapped.length);
            return;
        }

        if (value.slice(start - 2, start) === '**' && value.slice(end, end + 2) === '**') {
            const nextValue = `${value.slice(0, start - 2)}${selected}${value.slice(end + 2)}`;
            updateContentWithSelection(nextValue, start - 2, end - 2);
            return;
        }

        const nextValue = `${value.slice(0, start)}**${selected}**${value.slice(end)}`;
        updateContentWithSelection(nextValue, start + 2, end + 2);
    };

    const handleToggleLinePrefix = (prefix) => {
        const el = textareaRef.current;
        if (!el) return;

        const value = formData.content;
        const start = el.selectionStart;
        const end = el.selectionEnd;

        const lineStart = value.lastIndexOf('\n', start - 1) + 1;
        const effectiveEnd = end > start && value[end - 1] === '\n' ? end - 1 : end;
        const lineEndIdx = value.indexOf('\n', effectiveEnd);
        const lineEnd = lineEndIdx === -1 ? value.length : lineEndIdx;

        const block = value.slice(lineStart, lineEnd);
        const lines = block.split('\n');
        const targetLines = lines.length === 1 ? lines : lines.filter(line => line.trim().length > 0);

        const hasPrefix = (line) => {
            const trimmed = line.trimStart();
            if (prefix === '- ') return trimmed.startsWith('- ') || trimmed.startsWith('* ');
            return trimmed.startsWith(prefix);
        };

        const shouldRemove = targetLines.length > 0 && targetLines.every(hasPrefix);

        const updatedLines = lines.map((line) => {
            if (lines.length > 1 && !line.trim()) return line;

            const indentMatch = line.match(/^(\s*)/);
            const indent = indentMatch ? indentMatch[1] : '';
            const rest = line.slice(indent.length);

            if (shouldRemove) {
                if (prefix === '- ' && (rest.startsWith('- ') || rest.startsWith('* '))) {
                    return indent + rest.slice(2);
                }
                if (rest.startsWith(prefix)) {
                    return indent + rest.slice(prefix.length);
                }
                return line;
            }

            const cleanedRest = rest.replace(/^(?:> |- |\* )/, '');
            return `${indent}${prefix}${cleanedRest}`;
        });

        const updatedBlock = updatedLines.join('\n');
        const nextValue = `${value.slice(0, lineStart)}${updatedBlock}${value.slice(lineEnd)}`;

        if (start === end) {
            const delta = updatedBlock.length - block.length;
            const nextPos = Math.max(lineStart, start + delta);
            updateContentWithSelection(nextValue, nextPos, nextPos);
        } else {
            updateContentWithSelection(nextValue, lineStart, lineStart + updatedBlock.length);
        }
    };

    const handleIndent = (direction) => {
        const el = textareaRef.current;
        if (!el) return;

        const value = formData.content;
        const start = el.selectionStart;
        const end = el.selectionEnd;

        const lineStart = value.lastIndexOf('\n', start - 1) + 1;
        const effectiveEnd = end > start && value[end - 1] === '\n' ? end - 1 : end;
        const lineEndIdx = value.indexOf('\n', effectiveEnd);
        const lineEnd = lineEndIdx === -1 ? value.length : lineEndIdx;

        const block = value.slice(lineStart, lineEnd);
        const lines = block.split('\n');

        let firstLineDelta = 0;
        let totalDelta = 0;

        const updatedLines = lines.map((line, idx) => {
            let nextLine = line;
            if (direction > 0) {
                nextLine = `  ${line}`;
            } else {
                nextLine = line.replace(/^(\t| {1,2})/, '');
            }
            const delta = nextLine.length - line.length;
            if (idx === 0) firstLineDelta = delta;
            totalDelta += delta;
            return nextLine;
        });

        const updatedBlock = updatedLines.join('\n');
        const nextValue = `${value.slice(0, lineStart)}${updatedBlock}${value.slice(lineEnd)}`;

        if (start === end) {
            const nextPos = Math.max(lineStart, start + firstLineDelta);
            updateContentWithSelection(nextValue, nextPos, nextPos);
        } else {
            const nextStart = Math.max(lineStart, start + firstLineDelta);
            const nextEnd = Math.max(nextStart, end + totalDelta);
            updateContentWithSelection(nextValue, nextStart, nextEnd);
        }
    };

    const handleTextareaKeyDown = (e) => {
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;

        if (e.key === 'Tab') {
            e.preventDefault();
            handleIndent(e.shiftKey ? -1 : 1);
            return;
        }

        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
            e.preventDefault();
            handleToggleBold();
            return;
        }

        if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const el = textareaRef.current;
            if (!el || el.selectionStart !== el.selectionEnd) return;

            const value = formData.content;
            const pos = el.selectionStart;
            const lineStart = value.lastIndexOf('\n', pos - 1) + 1;
            const lineEndIdx = value.indexOf('\n', pos);
            const lineEnd = lineEndIdx === -1 ? value.length : lineEndIdx;

            const beforeCursor = value.slice(lineStart, pos);
            const afterCursor = value.slice(pos, lineEnd);
            const listMatch = beforeCursor.match(/^(\s*)(- |\* )(.*)$/);

            if (listMatch) {
                const [, indent, marker, rest] = listMatch;
                e.preventDefault();

                if (!rest.trim() && !afterCursor.trim()) {
                    const nextValue = `${value.slice(0, lineStart)}${value.slice(lineEnd)}`;
                    updateContentWithSelection(nextValue, lineStart, lineStart);
                } else {
                    const insertion = `\n${indent}${marker}`;
                    const nextValue = `${value.slice(0, pos)}${insertion}${value.slice(pos)}`;
                    const nextPos = pos + insertion.length;
                    updateContentWithSelection(nextValue, nextPos, nextPos);
                }
            }
        }
    };

    const fetchNotices = async (pageNumber) => {
        if (isLoading) return;
        setIsLoading(true);
        try {
            const res = await client.get('/api/v1/notices', {
                params: { page: pageNumber, size: 10 }
            });

            const { content, last } = res.data;

            if (pageNumber === 0 && content.length > 0) {
                const latestId = content[0].id;
                localStorage.setItem('ps_last_notice_id', latestId.toString());
            }

            setNotices(prev => pageNumber === 0 ? content : [...prev, ...content]);
            setHasMore(!last);

        } catch (error) {
            console.error('공지사항 로드 실패:', error.response?.status === 401 ? '인증 오류(Security 확인 필요)' : error);
        } finally {
            setIsLoading(false);
        }
    };

    const handleSubmit = async () => {
        if (!formData.title.trim() || !formData.content.trim()) {
            toast.error('제목과 내용을 모두 입력해주세요.');
            return;
        }

        const toastId = toast.loading(formData.id ? '수정 중...' : '등록 중...');
        try {
            if (formData.id) {
                await client.put(`/api/v1/notices/${formData.id}`, formData);
                toast.success('공지사항이 수정되었습니다.', { id: toastId });
            } else {
                await client.post('/api/v1/notices', formData);
                toast.success('공지사항이 등록되었습니다.', { id: toastId });
            }

            closeEditor();
            setFormData({ type: 'INFO', title: '', content: '' });
            setPage(0);
            setHasMore(true);
            setNotices([]);
            fetchNotices(0);

        } catch (error) {
            toast.error(error.response?.data?.message || '요청 처리에 실패했습니다.', { id: toastId });
        }
    };

    const handleDelete = (id) => {
        toast((t) => (
            <div className="flex flex-col gap-3 min-w-[250px] bg-base text-primary p-2 border border-divider rounded-xl shadow-2xl">
                <div className="flex items-center gap-3">
                    <div className="bg-red-500/10 p-2 rounded-lg"><AlertTriangle className="w-6 h-6 text-red-600 dark:text-red-500" /></div>
                    <div>
                        <h4 className="font-bold text-sm text-red-600 dark:text-red-500">공지사항 삭제</h4>
                        <p className="text-xs text-secondary">정말 이 공지사항을 삭제하시겠습니까?</p>
                    </div>
                </div>
                <div className="flex gap-2 mt-2">
                    <button onClick={async () => {
                        toast.dismiss(t.id);
                        const toastId = toast.loading('데이터 파쇄 중...');
                        try {
                            await client.delete(`/api/v1/notices/${id}`);
                            toast.success('삭제가 완료되었습니다.', { id: toastId });
                            setNotices(prev => prev.filter(notice => notice.id !== id));
                        } catch (error) {
                            toast.error('삭제 실패: 권한을 확인하세요.', { id: toastId });
                        }
                    }} className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2 rounded-lg text-xs font-bold transition-colors">
                        네, 삭제합니다
                    </button>
                    <button onClick={() => toast.dismiss(t.id)} className="flex-1 bg-surface hover:bg-surface-hover text-secondary hover:text-primary py-2 rounded-lg text-xs font-bold transition-colors border border-divider">
                        취소
                    </button>
                </div>
            </div>
        ), {
            duration: 5000,
            style: { background: 'transparent', boxShadow: 'none', padding: 0 }
        });
    };

    const handleEditClick = (notice) => {
        setFormData({
            id: notice.id,
            type: notice.type,
            title: notice.title,
            content: notice.content
        });
        setEditingCreatedAt(notice.createdAt);
        setEditorTab('write');
        setShowTemplateConfirm(false);
        setIsEditing(true);
    };

    useEffect(() => {
        if (isOpen) {
            document.body.style.overflow = 'hidden';

            setPage(0);
            setHasMore(true);
            setNotices([]);
            fetchNotices(0);
        } else {
            document.body.style.overflow = '';
            closeEditor();
        }

        return () => {
            document.body.style.overflow = '';
        };
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen || !hasMore || isLoading) return;

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries[0].isIntersecting) {
                    setPage((prevPage) => {
                        const nextPage = prevPage + 1;
                        fetchNotices(nextPage);
                        return nextPage;
                    });
                }
            },
            { threshold: 1.0 }
        );

        if (observerTarget.current) {
            observer.observe(observerTarget.current);
        }

        return () => observer.disconnect();
    }, [isOpen, hasMore, isLoading]);

    if (!isOpen) return null;

    const previewConfig = getTypeConfig(formData.type);

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-0 md:p-6 bg-backdrop backdrop-blur-sm animate-fadeIn"
            onClick={() => { if (!isEditing) onClose(); }}
        >
            <div
                className="bg-base md:border md:border-divider md:rounded-2xl w-full h-full md:h-auto md:max-h-[85vh] max-w-3xl shadow-2xl relative overflow-hidden flex flex-col animate-in zoom-in-95 duration-200"
                onClick={(e) => e.stopPropagation()}
            >

                {/* 헤더 */}
                <div className="shrink-0 bg-surface p-4 md:p-6 border-b border-divider flex justify-between items-center relative overflow-hidden">
                    <div className="absolute -left-10 -top-10 w-32 h-32 bg-[var(--bento-blue-from)] rounded-full blur-3xl pointer-events-none"></div>
                    <div className="relative z-10 flex-1 min-w-0 pr-4">
                        <div className="flex items-center gap-3 mb-1 md:mb-2">
                            <Megaphone className="w-5 h-5 md:w-6 md:h-6 text-ps-blue drop-shadow-sm shrink-0" />
                            <h2 className="text-lg md:text-2xl font-black text-primary truncate">새로운 소식</h2>

                            {isAdmin && !isEditing && (
                                <button
                                    onClick={openNewNotice}
                                    className="hidden sm:flex shrink-0 items-center gap-1.5 px-2.5 py-1 bg-[var(--bento-blue-from)] hover:bg-ps-blue/20 text-ps-blue hover:text-blue-600 border border-[color:var(--bento-blue-border)] rounded-lg text-xs font-bold transition-colors ml-auto"
                                >
                                    <Plus className="w-3.5 h-3.5" /> 공지 작성
                                </button>
                            )}
                        </div>
                        <div className="flex items-center justify-between">
                            <p className="text-secondary text-xs md:text-sm truncate">PS Tracker의 생생한 업데이트 소식을 확인하세요.</p>
                        </div>
                    </div>

                    <div className="relative z-10 flex items-center gap-2">
                        {isAdmin && !isEditing && (
                            <button onClick={openNewNotice} className="sm:hidden p-2 rounded-full bg-[var(--bento-blue-from)] text-ps-blue border border-[color:var(--bento-blue-border)]">
                                <Plus className="w-5 h-5" />
                            </button>
                        )}
                        <button
                            onClick={() => isEditing ? closeEditor() : onClose()}
                            className="p-2 rounded-full bg-base hover:bg-surface-hover text-secondary hover:text-primary border border-transparent hover:border-divider transition-colors"
                        >
                            <X className="w-5 h-5 md:w-6 md:h-6" />
                        </button>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto custom-scrollbar p-4 md:p-8 bg-base">
                    {isEditing ? (
                        <div className="animate-fadeIn space-y-4 md:space-y-5">
                            <div>
                                <label className="block text-xs md:text-sm font-bold text-secondary mb-1.5 md:mb-2">공지 타입</label>
                                <div className="flex flex-col sm:flex-row gap-2">
                                    <select
                                        value={formData.type}
                                        onChange={(e) => {
                                            setFormData({ ...formData, type: e.target.value });
                                            setShowTemplateConfirm(false);
                                        }}
                                        className="flex-1 bg-surface border border-divider rounded-xl px-4 py-3 text-primary focus:border-ps-blue outline-none transition-all appearance-none text-sm md:text-base shadow-inner"
                                    >
                                        <option value="INFO" className="bg-base text-primary">일반 공지 (INFO)</option>
                                        <option value="UPDATE" className="bg-base text-primary">기능 업데이트 (UPDATE)</option>
                                        <option value="FIX" className="bg-base text-primary">버그 수정 (FIX)</option>
                                        <option value="MAINTENANCE" className="bg-base text-primary">서버 점검 (MAINTENANCE)</option>
                                    </select>
                                    <button
                                        type="button"
                                        onClick={handleTemplateRequest}
                                        className={`shrink-0 flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-0 rounded-xl border text-xs md:text-sm font-bold transition-colors ${previewConfig.bg} ${previewConfig.color} ${previewConfig.border} hover:opacity-90`}
                                    >
                                        <FileText className="w-4 h-4 shrink-0" />
                                        <span>{previewConfig.label} 템플릿 채우기</span>
                                    </button>
                                </div>

                                {showTemplateConfirm && (
                                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-surface border border-divider text-xs md:text-sm animate-fadeIn">
                                        <span className="text-secondary font-medium">
                                            작성 중인 본문을 <strong className="text-primary">{previewConfig.label}</strong> 템플릿으로 덮어쓸까요?
                                        </span>
                                        <div className="flex items-center gap-1.5 ml-auto">
                                            <button
                                                type="button"
                                                onClick={handleApplyTemplate}
                                                className="px-3 py-1.5 rounded-lg bg-ps-blue hover:bg-blue-600 text-white font-bold text-xs transition-colors"
                                            >
                                                덮어쓰기
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setShowTemplateConfirm(false)}
                                                className="px-3 py-1.5 rounded-lg bg-base hover:bg-surface-hover border border-divider text-secondary hover:text-primary font-bold text-xs transition-colors"
                                            >
                                                취소
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div>
                                <label className="block text-xs md:text-sm font-bold text-secondary mb-1.5 md:mb-2">제목</label>
                                <input
                                    type="text"
                                    value={formData.title}
                                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                    placeholder="공지사항 제목을 입력하세요"
                                    className="w-full bg-surface border border-divider rounded-xl px-4 py-3 text-primary placeholder-muted focus:border-ps-blue outline-none transition-all text-sm md:text-base shadow-inner"
                                />
                            </div>

                            <div>
                                <div className="flex items-center justify-between gap-2 mb-1.5 md:mb-2">
                                    <label className="text-xs md:text-sm font-bold text-secondary">내용</label>
                                    <div className="inline-flex items-center p-0.5 bg-surface border border-divider rounded-lg">
                                        <button
                                            type="button"
                                            onClick={() => setEditorTab('write')}
                                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold transition-colors ${
                                                editorTab === 'write'
                                                    ? 'bg-ps-blue text-white shadow-sm'
                                                    : 'text-secondary hover:text-primary'
                                            }`}
                                        >
                                            <PenLine className="w-3.5 h-3.5" /> 작성
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setEditorTab('preview')}
                                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold transition-colors ${
                                                editorTab === 'preview'
                                                    ? 'bg-ps-blue text-white shadow-sm'
                                                    : 'text-secondary hover:text-primary'
                                            }`}
                                        >
                                            <Eye className="w-3.5 h-3.5" /> 미리보기
                                        </button>
                                    </div>
                                </div>

                                {editorTab === 'write' ? (
                                    <div className="bg-surface border border-divider rounded-xl overflow-hidden focus-within:border-ps-blue transition-all shadow-inner">
                                        {/* 포맷팅 미니 툴바 */}
                                        <div className="flex flex-wrap items-center gap-1 px-2 sm:px-2.5 py-1.5 sm:py-2 border-b border-divider bg-base/40">
                                            <button
                                                type="button"
                                                onMouseDown={(e) => e.preventDefault()}
                                                onClick={handleToggleBold}
                                                title="굵게 (Ctrl+B)"
                                                aria-label="굵게"
                                                className="flex items-center gap-1 px-2.5 py-2 sm:px-2 sm:py-1.5 rounded-lg text-xs font-bold text-secondary hover:text-primary hover:bg-surface-hover active:bg-surface-hover transition-colors"
                                            >
                                                <Bold className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                                                <span className="hidden sm:inline">굵게</span>
                                            </button>
                                            <div className="w-px h-4 bg-divider mx-0.5" />
                                            <button
                                                type="button"
                                                onMouseDown={(e) => e.preventDefault()}
                                                onClick={() => handleToggleLinePrefix('> ')}
                                                title="인용구 (> )"
                                                aria-label="인용구"
                                                className="flex items-center gap-1 px-2.5 py-2 sm:px-2 sm:py-1.5 rounded-lg text-xs font-bold text-secondary hover:text-primary hover:bg-surface-hover active:bg-surface-hover transition-colors"
                                            >
                                                <Quote className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                                                <span className="hidden sm:inline">인용구</span>
                                            </button>
                                            <button
                                                type="button"
                                                onMouseDown={(e) => e.preventDefault()}
                                                onClick={() => handleToggleLinePrefix('- ')}
                                                title="목록 (- )"
                                                aria-label="목록"
                                                className="flex items-center gap-1 px-2.5 py-2 sm:px-2 sm:py-1.5 rounded-lg text-xs font-bold text-secondary hover:text-primary hover:bg-surface-hover active:bg-surface-hover transition-colors"
                                            >
                                                <List className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                                                <span className="hidden sm:inline">목록</span>
                                            </button>
                                            <div className="w-px h-4 bg-divider mx-0.5" />
                                            <button
                                                type="button"
                                                onMouseDown={(e) => e.preventDefault()}
                                                onClick={() => handleIndent(1)}
                                                title="들여쓰기 (Tab)"
                                                aria-label="들여쓰기"
                                                className="flex items-center gap-1 px-2.5 py-2 sm:px-2 sm:py-1.5 rounded-lg text-xs font-bold text-secondary hover:text-primary hover:bg-surface-hover active:bg-surface-hover transition-colors"
                                            >
                                                <IndentIncrease className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                                                <span className="hidden sm:inline">들여쓰기</span>
                                            </button>
                                            <button
                                                type="button"
                                                onMouseDown={(e) => e.preventDefault()}
                                                onClick={() => handleIndent(-1)}
                                                title="내어쓰기 (Shift+Tab)"
                                                aria-label="내어쓰기"
                                                className="flex items-center gap-1 px-2.5 py-2 sm:px-2 sm:py-1.5 rounded-lg text-xs font-bold text-secondary hover:text-primary hover:bg-surface-hover active:bg-surface-hover transition-colors"
                                            >
                                                <IndentDecrease className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                                                <span className="hidden sm:inline">내어쓰기</span>
                                            </button>
                                        </div>

                                        <textarea
                                            ref={textareaRef}
                                            value={formData.content}
                                            onChange={(e) => {
                                                setFormData({ ...formData, content: e.target.value });
                                                if (showTemplateConfirm) setShowTemplateConfirm(false);
                                            }}
                                            onKeyDown={handleTextareaKeyDown}
                                            placeholder="내용을 입력하거나 상단의 템플릿 채우기 버튼을 눌러 시작해 보세요."
                                            className="w-full h-56 md:h-72 bg-transparent px-4 py-3 text-primary placeholder-muted outline-none resize-none custom-scrollbar text-sm md:text-base leading-relaxed"
                                        />

                                        <div className="px-3.5 py-2 border-t border-divider/70 bg-base/25 text-[11px] text-muted flex flex-wrap gap-x-3 gap-y-1">
                                            <span className="sm:hidden">상단 툴바로 서식 적용</span>
                                            <span className="hidden sm:inline"><strong className="text-secondary">Tab / Shift+Tab</strong> 들여쓰기</span>
                                            <span className="hidden sm:inline"><strong className="text-secondary">Ctrl+B</strong> **굵게**</span>
                                            <span><strong className="text-secondary">Enter</strong> 목록 자동 이어쓰기</span>
                                            <span><strong className="text-secondary">빈 줄</strong> 문단 나눔</span>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="bg-surface border border-divider rounded-2xl p-4 md:p-6 shadow-sm min-h-[16rem] md:min-h-[20rem] group/card">
                                        <div className="flex flex-wrap justify-between items-center gap-3 mb-3 md:mb-4">
                                            <div className="flex items-center gap-2">
                                                <span className={`flex items-center gap-1.5 px-2 py-0.5 md:px-2.5 md:py-1 rounded-md text-[10px] md:text-xs font-bold border ${previewConfig.bg} ${previewConfig.color} ${previewConfig.border}`}>
                                                    {previewConfig.icon} {previewConfig.label}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-1 md:gap-1.5 text-secondary text-[10px] md:text-xs font-bold">
                                                <CalendarDays className="w-3 h-3 md:w-3.5 md:h-3.5" />
                                                {formatDate(editingCreatedAt || new Date().toISOString())}
                                            </div>
                                        </div>

                                        <h3 className="text-base md:text-xl font-bold text-primary mb-3 md:mb-5 tracking-tight leading-snug">
                                            {formData.title.trim() || <span className="text-muted font-normal">제목을 입력하세요</span>}
                                        </h3>

                                        {formData.content.trim() ? (
                                            <SmartTextRenderer content={formData.content} config={previewConfig} />
                                        ) : (
                                            <div className="py-10 text-center text-muted text-xs md:text-sm">
                                                작성된 내용이 없습니다. 작성 탭에서 내용을 입력하거나 템플릿을 채워보세요.
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            <div className="flex gap-3 pt-4 border-t border-divider pb-6 md:pb-0">
                                <button
                                    type="button"
                                    onClick={closeEditor}
                                    className="flex-1 bg-surface hover:bg-surface-hover border border-divider text-secondary hover:text-primary font-bold py-3 md:py-3.5 rounded-xl transition-colors text-sm md:text-base"
                                >
                                    취소
                                </button>
                                <button
                                    type="button"
                                    onClick={handleSubmit}
                                    className="flex-1 bg-ps-blue hover:bg-blue-600 text-white font-black py-3 md:py-3.5 rounded-xl shadow-[0_0_20px_rgba(59,130,246,0.4)] transition-colors text-sm md:text-base"
                                >
                                    {formData.id ? '수정하기' : '등록하기'}
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="relative">

                            {/* 타임라인 세로 선 */}
                            {(notices.length > 0 || (isLoading && page === 0)) && (
                                <div className="absolute top-2 bottom-2 left-[12px] md:left-[21px] w-[2px] bg-gradient-to-b from-divider-strong via-divider to-transparent rounded-full"></div>
                            )}

                            <div className="space-y-6 md:space-y-8 pb-10 md:pb-0">
                                {isLoading && page === 0 ? (
                                    Array.from({ length: 3 }).map((_, idx) => (
                                        <div key={`skeleton-${idx}`} className="relative pl-8 md:pl-16 group animate-pulse">
                                            <div className="absolute left-0 md:left-[7px] top-4 md:top-6 w-6 h-6 md:w-7 md:h-7 rounded-full bg-surface border border-divider"></div>
                                            <div className="bg-surface border border-divider rounded-2xl p-5 md:p-6 h-32">
                                                <div className="flex gap-2 mb-4">
                                                    <div className="w-20 h-6 bg-divider rounded-md"></div>
                                                    <div className="w-16 h-6 bg-divider rounded-md"></div>
                                                </div>
                                                <div className="w-3/4 h-5 bg-divider rounded mb-2"></div>
                                                <div className="w-1/2 h-4 bg-divider rounded"></div>
                                            </div>
                                        </div>
                                    ))
                                ) : notices.length === 0 && !isLoading ? (
                                    <div className="text-center py-20 text-muted font-bold">
                                        등록된 공지사항이 없습니다.
                                    </div>
                                ) : (
                                    notices.map((notice) => {
                                        const config = getTypeConfig(notice.type);
                                        const NodeIcon = config.NodeIcon;

                                        return (
                                            <div key={notice.id} className="relative pl-8 md:pl-16 group">
                                                {/* 타임라인 노드(아이콘) */}
                                                <div className={`absolute left-0 md:left-[7px] top-4 md:top-5 w-6 h-6 md:w-7 md:h-7 rounded-full bg-base border border-divider flex items-center justify-center z-10 shadow-sm group-hover:scale-125 group-hover:border-[color:var(--bento-${config.color.split('-')[1]}-border-hover)] transition-all duration-300`}>
                                                    <NodeIcon className={`w-3 h-3 md:w-3.5 md:h-3.5 ${config.color} ${config.nodeStyle} ${config.glow}`} />
                                                </div>

                                                <div className="bg-surface border border-divider hover:border-[color:var(--bento-blue-border-hover)] rounded-2xl p-4 md:p-6 transition-all shadow-sm group-hover:shadow-md relative group/card">

                                                    {isAdmin && (
                                                        <div className="absolute top-3 md:top-4 right-3 md:right-4 flex items-center gap-1.5 opacity-100 md:opacity-30 group-hover/card:opacity-100 transition-opacity z-20 bg-surface md:bg-transparent pl-2 rounded-l-md">
                                                            <button onClick={() => handleEditClick(notice)} className="p-1.5 bg-blue-500/10 hover:bg-blue-500/30 text-blue-600 dark:text-blue-500 rounded-md transition-colors border border-blue-500/20" title="수정">
                                                                <Edit2 className="w-3.5 h-3.5 md:w-4 md:h-4" />
                                                            </button>
                                                            <button onClick={() => handleDelete(notice.id)} className="p-1.5 bg-red-500/10 hover:bg-red-500/30 text-red-600 dark:text-red-500 rounded-md transition-colors border border-red-500/20" title="삭제">
                                                                <Trash2 className="w-3.5 h-3.5 md:w-4 md:h-4" />
                                                            </button>
                                                        </div>
                                                    )}

                                                    <div className={`flex flex-wrap justify-between items-center gap-3 mb-3 md:mb-4 ${isAdmin ? 'pr-16' : ''}`}>
                                                        <div className="flex items-center gap-2">
                                                            <span className={`flex items-center gap-1.5 px-2 py-0.5 md:px-2.5 md:py-1 rounded-md text-[10px] md:text-xs font-bold border ${config.bg} ${config.color} ${config.border}`}>
                                                                {config.icon} {config.label}
                                                            </span>
                                                        </div>
                                                        <div className="flex items-center gap-1 md:gap-1.5 text-secondary text-[10px] md:text-xs font-bold">
                                                            <CalendarDays className="w-3 h-3 md:w-3.5 md:h-3.5" />
                                                            {formatDate(notice.createdAt)}
                                                        </div>
                                                    </div>

                                                    <h3 className="text-base md:text-xl font-bold text-primary mb-3 md:mb-5 tracking-tight transition-colors leading-snug">
                                                        {notice.title}
                                                    </h3>

                                                    <SmartTextRenderer content={notice.content} config={config} />

                                                </div>
                                            </div>
                                        );
                                    })
                                )}

                                {!isLoading && hasMore && notices.length > 0 && (
                                    <div ref={observerTarget} className="h-4 w-full" />
                                )}

                                {isLoading && page > 0 && (
                                    <div className="flex justify-center py-6">
                                        <Loader2 className="w-6 h-6 text-secondary animate-spin" />
                                    </div>
                                )}

                                {!isLoading && !hasMore && notices.length > 0 && (
                                    <div className="py-10 md:py-12 text-center flex flex-col items-center gap-3 opacity-50 border-t border-divider mt-6 md:mt-10">
                                        <div className="w-1.5 h-1.5 md:w-2 md:h-2 rounded-full bg-secondary"></div>
                                        <p className="text-secondary font-bold text-xs md:text-sm">모든 공지사항을 확인하셨습니다</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>

            </div>
        </div>
    );
};

export default NoticeModal;