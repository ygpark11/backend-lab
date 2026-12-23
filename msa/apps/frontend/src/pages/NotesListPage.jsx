import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, BookOpen, Calendar, Circle, Clock, Square, Triangle, X as XIcon } from 'lucide-react';
import SEO from '../components/common/SEO';
import PSGameImage from '../components/common/PSGameImage';
import { CATEGORY_LABEL_MAP, getAllNotes, NOTE_CATEGORIES } from '../utils/notesLoader';

function getCategoryBadgeStyle(category) {
    switch (category) {
        case 'SALE_BRIEFING':
            return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35';
        case 'BUY_OR_WAIT':
            return 'bg-green-500/15 text-green-700 dark:text-green-300 border-green-500/35';
        default:
            return 'bg-ps-blue/15 text-ps-blue border-ps-blue/35';
    }
}

function getCoverCategoryStyle(category) {
    switch (category) {
        case 'SALE_BRIEFING':
            return {
                pill: 'bg-black/75 border-amber-400/40 text-amber-300',
                dot: 'bg-amber-400',
            };
        case 'BUY_OR_WAIT':
            return {
                pill: 'bg-black/75 border-emerald-400/40 text-emerald-300',
                dot: 'bg-emerald-400',
            };
        default:
            return {
                pill: 'bg-black/75 border-blue-400/40 text-blue-300',
                dot: 'bg-blue-400',
            };
    }
}

function renderHighlightStatBadge(stat) {
    const parts = stat.split('·').map((s) => s.trim()).filter(Boolean);

    if (parts.length === 2) {
        const isFirstDiscount = /-\d+%/.test(parts[0]);
        const isSecondDiscount = /-\d+%/.test(parts[1]);

        if (isFirstDiscount || isSecondDiscount) {
            return (
                <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-xl bg-black/80 backdrop-blur-md border border-white/15 shadow-lg text-[11px] font-black tracking-tight tabular-nums">
                    {parts.map((part, idx) => {
                        const isDisc = (idx === 0 && isFirstDiscount) || (idx === 1 && isSecondDiscount);
                        return isDisc ? (
                            <span key={part} className="px-1.5 py-0.5 rounded-md bg-ps-blue text-white text-[10px] font-black leading-none">
                                {part}
                            </span>
                        ) : (
                            <span key={part} className="text-white px-0.5">
                                {part}
                            </span>
                        );
                    })}
                </span>
            );
        }

        return (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-black/80 backdrop-blur-md border border-white/15 shadow-lg text-[11px] font-black tracking-tight tabular-nums">
                <span className="text-white">{parts[0]}</span>
                <span className="text-white/40">·</span>
                <span className="text-blue-300">{parts[1]}</span>
            </span>
        );
    }

    return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-black/80 backdrop-blur-md border border-emerald-400/35 shadow-lg text-[11px] font-black text-emerald-300 tracking-tight tabular-nums">
            {stat}
        </span>
    );
}

// 노트 카드 상단 비주얼 배너: 단일 커버 또는 3장 포스터 콜라주 + 다크 글래스 뱃지
const NoteCoverVisual = ({ note, featured = false }) => {
    const gallery = note.coverGallery && note.coverGallery.length > 0
        ? note.coverGallery
        : (note.coverImage ? [note.coverImage] : []);

    if (gallery.length === 0) return null;
    const catStyle = getCoverCategoryStyle(note.category);

    return (
        <div className={`relative overflow-hidden bg-base shrink-0 pointer-events-none ${
            featured
                ? 'aspect-[16/9] lg:aspect-auto lg:h-full lg:min-h-[280px] rounded-2xl border border-divider'
                : 'aspect-[16/9] border-b border-divider'
        }`}>
            {/* 앰비언트 배경 블러 */}
            <PSGameImage
                src={gallery[0]}
                alt=""
                width={640}
                className="absolute inset-0 w-full h-full object-cover scale-110 blur-md opacity-55"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-black/25" />

            {/* 포스터 아트워크 레이어 */}
            {gallery.length >= 3 ? (
                <div className="relative z-10 h-full w-full flex items-center justify-center gap-2.5 sm:gap-3 px-4 py-4">
                    {gallery.slice(0, 3).map((src, idx) => (
                        <div
                            key={`${src}-${idx}`}
                            className={`relative aspect-[3/4] rounded-xl overflow-hidden border border-white/20 shadow-2xl transition-transform duration-500 transform-gpu ${
                                idx === 1
                                    ? 'h-[86%] z-20 group-hover:scale-105'
                                    : idx === 0
                                        ? 'h-[74%] -rotate-3 opacity-90 group-hover:-rotate-6'
                                        : 'h-[74%] rotate-3 opacity-90 group-hover:rotate-6'
                            }`}
                        >
                            <PSGameImage
                                src={src}
                                alt={note.title}
                                width={320}
                                className="w-full h-full object-cover"
                            />
                        </div>
                    ))}
                </div>
            ) : (
                <div className="relative z-10 h-full w-full flex items-center justify-center p-4">
                    <div className="relative h-[88%] aspect-square rounded-xl overflow-hidden border border-white/25 shadow-2xl group-hover:scale-105 transition-transform duration-500 transform-gpu">
                        <PSGameImage
                            src={gallery[0]}
                            alt={note.title}
                            width={480}
                            className="w-full h-full object-cover"
                        />
                    </div>
                </div>
            )}

            {/* 좌상단: 카테고리 아이덴티티 글래스 배지 */}
            <span className={`absolute top-3 left-3 z-20 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full backdrop-blur-md border text-[10px] sm:text-[11px] font-black tracking-wide shadow-sm ${catStyle.pill}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${catStyle.dot}`} aria-hidden="true" />
                {CATEGORY_LABEL_MAP[note.category] || '가이드'}
            </span>

            {/* 우하단: 핵심 실측 지표 2단 위계 배지 */}
            {note.highlightStat && (
                <div className="absolute bottom-3 right-3 z-20">
                    {renderHighlightStatBadge(note.highlightStat)}
                </div>
            )}
        </div>
    );
};

const NotesListPage = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const activeCategory = searchParams.get('category') || 'ALL';
    const allNotes = getAllNotes();

    const filteredNotes = activeCategory === 'ALL'
        ? allNotes
        : allNotes.filter((note) => note.category === activeCategory);

    const featuredNote = activeCategory === 'ALL'
        ? filteredNotes.find((note) => note.featured) || filteredNotes[0]
        : null;

    const gridNotes = featuredNote
        ? filteredNotes.filter((note) => note.slug !== featuredNote.slug)
        : filteredNotes;

    const handleCategoryChange = (categoryId) => {
        if (categoryId === 'ALL') {
            setSearchParams({});
        } else {
            setSearchParams({ category: categoryId });
        }
    };

    return (
        <div className="min-h-screen bg-base text-primary pt-20 sm:pt-24 pb-16 px-4 sm:px-6 lg:px-8 relative overflow-x-hidden transition-colors duration-500">
            <SEO
                title="시그널 노트 - PS 세일 분석 및 구매 가이드"
                description="PS Store 한국 스토어 실측 가격 이력을 바탕으로 정리한 세일 브리핑, 화제작 구매 타이밍 분석, PS Plus 구독 전략 가이드 모음입니다."
                url="https://ps-signal.com/notes"
            />

            {/* 배경 오로라 & PS 심볼 워터마크 */}
            <div className="hidden md:block absolute top-[-8%] left-[-8%] w-[45vw] h-[45vw] rounded-full blur-[130px] pointer-events-none bg-ps-blue/10" />
            <div className="absolute top-20 right-10 pointer-events-none flex gap-8 rotate-12 scale-150 opacity-[0.02] dark:opacity-[0.03] text-primary">
                <Triangle className="w-40 h-40 stroke-[2px]" />
                <Circle className="w-40 h-40 stroke-[2px]" />
                <XIcon className="w-40 h-40 stroke-[2px]" />
                <Square className="w-40 h-40 stroke-[2px]" />
            </div>

            <div className="max-w-5xl mx-auto relative z-10 space-y-7 sm:space-y-9 break-keep">
                <header className="space-y-3">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-ps-blue/10 border border-ps-blue/25 text-ps-blue text-xs font-black tracking-wider uppercase">
                        <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        Signal Notes
                    </div>
                    <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-primary">
                        시그널 노트
                    </h1>
                    <p className="text-sm sm:text-base text-secondary leading-relaxed max-w-2xl">
                        PS Tracker가 매일 축적한 한국 PS Store 가격 이력과 할인 방어력 데이터를 바탕으로, 지금 사도 되는 타이틀과 기다려야 할 구간을 정리합니다.
                    </p>
                </header>

                {/* 카테고리 필터 (모바일 수평 스크롤 대응) */}
                <nav
                    aria-label="시그널 노트 카테고리"
                    className="flex items-center gap-2 overflow-x-auto pb-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
                >
                    {NOTE_CATEGORIES.map(({ id, label }) => {
                        const isActive = activeCategory === id;
                        const count = id === 'ALL'
                            ? allNotes.length
                            : allNotes.filter((n) => n.category === id).length;
                        return (
                            <button
                                key={id}
                                type="button"
                                onClick={() => handleCategoryChange(id)}
                                className={`shrink-0 whitespace-nowrap px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-all active:scale-95 ${
                                    isActive
                                        ? 'bg-primary text-[color:var(--color-bg-base)] border-primary shadow-sm'
                                        : 'bg-surface border-divider text-secondary hover:text-primary hover:bg-surface-hover'
                                }`}
                            >
                                {label} <span className="opacity-70 ml-1 tabular-nums">{count}</span>
                            </button>
                        );
                    })}
                </nav>

                {/* 대표 노트 (2열 에디토리얼 히어로 카드) */}
                {featuredNote && (
                    <article className="group relative rounded-3xl bg-surface border border-divider-strong hover:border-ps-blue/60 p-4 sm:p-6 shadow-md hover:shadow-2xl transition-all duration-300 overflow-hidden">
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-stretch">
                            <div className="lg:col-span-5">
                                <NoteCoverVisual note={featuredNote} featured />
                            </div>

                            <div className="lg:col-span-7 flex flex-col justify-between py-1">
                                <div>
                                    <div className="flex flex-wrap items-center gap-2 mb-3">
                                        <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black border ${getCategoryBadgeStyle(featuredNote.category)}`}>
                                            {CATEGORY_LABEL_MAP[featuredNote.category] || '가이드'}
                                        </span>
                                        <span className="text-xs font-bold text-muted flex items-center gap-1 tabular-nums">
                                            <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                                            {featuredNote.publishedAt}
                                        </span>
                                        <span className="text-xs font-bold text-muted flex items-center gap-1 tabular-nums">
                                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                                            약 {featuredNote.readMinutes}분
                                        </span>
                                    </div>

                                    <h2 className="text-xl sm:text-2xl font-black text-primary leading-snug group-hover:text-ps-blue transition-colors">
                                        <Link
                                            to={`/notes/${featuredNote.slug}`}
                                            className="after:content-[''] after:absolute after:inset-0 after:z-30"
                                        >
                                            {featuredNote.title}
                                        </Link>
                                    </h2>

                                    <p className="mt-3 text-sm sm:text-[15px] leading-7 text-secondary">
                                        {featuredNote.summary}
                                    </p>
                                </div>

                                <div className="mt-5 flex items-center justify-between gap-3 pt-4 border-t border-divider">
                                    <div className="flex flex-wrap gap-1.5">
                                        {featuredNote.tags.slice(0, 4).map((tag) => (
                                            <span key={tag} className="text-[11px] font-bold text-muted bg-base border border-divider px-2 py-0.5 rounded-md">
                                                #{tag}
                                            </span>
                                        ))}
                                    </div>
                                    <span className="inline-flex items-center gap-1 text-xs font-black text-ps-blue shrink-0">
                                        전문 읽기 <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                                    </span>
                                </div>
                            </div>
                        </div>
                    </article>
                )}

                {/* 노트 목록 그리드 */}
                <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {gridNotes.map((note) => (
                        <article
                            key={note.slug}
                            className="group relative flex flex-col rounded-2xl bg-surface border border-divider hover:border-ps-blue/50 overflow-hidden shadow-sm hover:-translate-y-1 hover:shadow-xl transition-all duration-300 transform-gpu"
                        >
                            <NoteCoverVisual note={note} />

                            <div className="p-5 flex-1 flex flex-col justify-between">
                                <div className="space-y-2.5">
                                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-muted tabular-nums">
                                        <span>{note.publishedAt}</span>
                                        <span>· 약 {note.readMinutes}분</span>
                                    </div>

                                    <h2 className="text-base sm:text-lg font-black text-primary leading-snug group-hover:text-ps-blue transition-colors">
                                        <Link
                                            to={`/notes/${note.slug}`}
                                            className="after:content-[''] after:absolute after:inset-0 after:z-30"
                                        >
                                            {note.title}
                                        </Link>
                                    </h2>

                                    <p className="text-xs sm:text-sm leading-6 text-secondary line-clamp-3">
                                        {note.summary}
                                    </p>
                                </div>

                                <div className="mt-4 pt-3.5 border-t border-divider flex items-center justify-between gap-2">
                                    <div className="flex flex-wrap gap-1.5 min-w-0">
                                        {note.tags.slice(0, 3).map((tag) => (
                                            <span key={tag} className="text-[11px] font-bold text-muted truncate">
                                                #{tag}
                                            </span>
                                        ))}
                                    </div>
                                    <span className="inline-flex items-center gap-1 text-xs font-black text-ps-blue shrink-0">
                                        읽기 <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                                    </span>
                                </div>
                            </div>
                        </article>
                    ))}
                </section>
            </div>
        </div>
    );
};

export default NotesListPage;
