import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, Calendar, Circle, Clock, Square, Triangle, X as XIcon } from 'lucide-react';
import SEO from '../components/common/SEO';
import PSGameImage from '../components/common/PSGameImage';
import NoteMarkdown from '../components/notes/NoteMarkdown';
import NoteGameCards from '../components/notes/NoteGameCards';
import NotFoundPage from './NotFoundPage';
import { CATEGORY_LABEL_MAP, getNoteBySlug, getRelatedNotes } from '../utils/notesLoader';

const NoteDetailPage = () => {
    const { slug } = useParams();
    const note = getNoteBySlug(slug);
    const [readProgress, setReadProgress] = useState(0);

    useEffect(() => {
        window.scrollTo(0, 0);
    }, [slug]);

    useEffect(() => {
        const handleScroll = () => {
            const doc = document.documentElement;
            const total = doc.scrollHeight - window.innerHeight;
            if (total <= 0) {
                setReadProgress(0);
                return;
            }
            const ratio = Math.min(100, Math.max(0, (window.scrollY / total) * 100));
            setReadProgress(ratio);
        };
        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    if (!note) {
        return <NotFoundPage />;
    }

    const relatedNotes = getRelatedNotes(note, 3);
    const canonicalUrl = `https://ps-signal.com/notes/${note.slug}`;
    const categoryLabel = CATEGORY_LABEL_MAP[note.category] || '가이드';
    const gallery = note.coverGallery && note.coverGallery.length > 0
        ? note.coverGallery
        : (note.coverImage ? [note.coverImage] : []);
    const heroImage = gallery[0] || '';

    const articleJsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: note.title,
        description: note.summary,
        image: heroImage || 'https://ps-signal.com/icon-512.png',
        datePublished: note.publishedAt,
        dateModified: note.updatedAt,
        author: {
            '@type': 'Organization',
            name: 'PS Tracker',
            url: 'https://ps-signal.com/',
        },
        publisher: {
            '@type': 'Organization',
            name: 'PS Tracker',
            url: 'https://ps-signal.com/',
            logo: {
                '@type': 'ImageObject',
                url: 'https://ps-signal.com/icon-512.png',
            },
        },
        mainEntityOfPage: canonicalUrl,
    };

    return (
        <div className="min-h-screen bg-base text-primary pt-20 sm:pt-24 pb-16 px-4 sm:px-6 lg:px-8 relative overflow-x-hidden transition-colors duration-500">
            <SEO
                title={note.title}
                description={note.summary}
                image={heroImage || undefined}
                url={canonicalUrl}
                type="article"
                jsonLd={articleJsonLd}
            />

            {/* 상단 읽기 진행률 바 */}
            <div className="fixed top-0 left-0 right-0 h-[3px] z-[60] pointer-events-none bg-transparent">
                <div
                    className="h-full bg-gradient-to-r from-ps-blue via-cyan-400 to-emerald-400 transition-[width] duration-150 ease-out"
                    style={{ width: `${readProgress}%` }}
                />
            </div>

            {/* 앰비언트 히어로 아트워크 배경 */}
            {heroImage && (
                <div className="absolute top-0 left-0 w-full h-[460px] z-0 pointer-events-none select-none overflow-hidden [mask-image:linear-gradient(to_bottom,#000_35%,transparent)] [-webkit-mask-image:linear-gradient(to_bottom,#000_35%,transparent)]">
                    <PSGameImage
                        src={heroImage}
                        alt=""
                        priority
                        width={640}
                        className="absolute inset-0 w-full h-full object-cover opacity-20 dark:opacity-30 blur-[14px] scale-110"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-base to-transparent" />
                </div>
            )}

            <div className="absolute top-20 right-10 pointer-events-none flex gap-8 rotate-12 scale-150 opacity-[0.02] dark:opacity-[0.03] text-primary">
                <Triangle className="w-40 h-40 stroke-[2px]" />
                <Circle className="w-40 h-40 stroke-[2px]" />
                <XIcon className="w-40 h-40 stroke-[2px]" />
                <Square className="w-40 h-40 stroke-[2px]" />
            </div>

            <article className="max-w-3xl mx-auto relative z-10 space-y-8 break-keep">
                <nav aria-label="노트 이동 경로" className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                        to="/notes"
                        className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-secondary hover:text-primary transition-colors shrink-0 whitespace-nowrap"
                    >
                        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                        시그널 노트 목록
                    </Link>
                    {note.highlightStat && (
                        <span className="px-2.5 py-1 rounded-lg bg-surface border border-divider text-[11px] font-black text-ps-blue tabular-nums whitespace-nowrap">
                            {note.highlightStat}
                        </span>
                    )}
                </nav>

                <header className="space-y-5">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-muted tabular-nums">
                        <span className="px-2.5 py-0.5 rounded-full bg-ps-blue/10 border border-ps-blue/25 text-ps-blue font-black">
                            {categoryLabel}
                        </span>
                        <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                            작성 {note.publishedAt}
                        </span>
                        {note.updatedAt && note.updatedAt !== note.publishedAt && (
                            <span>· 업데이트 {note.updatedAt}</span>
                        )}
                        <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            약 {note.readMinutes}분
                        </span>
                    </div>

                    <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-primary leading-tight">
                        {note.title}
                    </h1>

                    {note.subtitle && (
                        <p className="text-base sm:text-lg font-bold text-secondary leading-relaxed">
                            {note.subtitle}
                        </p>
                    )}

                    {/* 에디토리얼 커버 & 핵심 요약: 단일 타이틀은 1:1 키아트 + 요약 2열 카드, 다중 타이틀은 3장 콜라주 */}
                    {gallery.length === 1 ? (
                        <div className="relative rounded-3xl overflow-hidden border border-divider-strong bg-surface shadow-lg">
                            <PSGameImage
                                src={gallery[0]}
                                alt=""
                                width={640}
                                className="absolute inset-0 w-full h-full object-cover blur-2xl scale-125 opacity-10 dark:opacity-25 pointer-events-none select-none"
                            />
                            <div className="relative z-10 flex flex-col sm:flex-row items-center sm:items-stretch gap-5 sm:gap-6 p-4 sm:p-6">
                                <div className="relative w-full max-w-[260px] sm:w-[220px] md:w-[240px] aspect-square rounded-2xl overflow-hidden border border-divider-strong dark:border-white/20 shadow-2xl shrink-0 bg-base">
                                    <PSGameImage
                                        src={gallery[0]}
                                        alt={note.title}
                                        priority
                                        width={480}
                                        className="w-full h-full object-cover"
                                    />
                                </div>

                                <div className="w-full flex-1 min-w-0 flex flex-col justify-between gap-4 py-0.5 text-left">
                                    <div className="space-y-2.5">
                                        <p className="text-xs font-black tracking-wider uppercase text-ps-blue flex items-center gap-1.5">
                                            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                                            핵심 요약
                                        </p>
                                        {note.summary && (
                                            <p className="text-sm sm:text-[15px] leading-7 text-primary font-medium">
                                                {note.summary}
                                            </p>
                                        )}
                                    </div>

                                    {note.tags.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5 pt-3 border-t border-divider">
                                            {note.tags.slice(0, 4).map((tag) => (
                                                <span
                                                    key={tag}
                                                    className="text-[11px] font-bold text-secondary bg-base border border-divider px-2.5 py-0.5 rounded-full"
                                                >
                                                    #{tag}
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    ) : (
                        <>
                            {gallery.length > 1 && (
                                <div className="relative rounded-3xl overflow-hidden border border-divider-strong bg-surface shadow-lg">
                                    <div className="relative h-44 sm:h-56 w-full overflow-hidden flex items-center justify-center gap-3 sm:gap-5 px-4">
                                        <PSGameImage
                                            src={gallery[0]}
                                            alt=""
                                            width={640}
                                            className="absolute inset-0 w-full h-full object-cover blur-md scale-110 opacity-45"
                                        />
                                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-black/20" />
                                        {gallery.slice(0, 3).map((src, idx) => (
                                            <div
                                                key={`${src}-${idx}`}
                                                className={`relative z-10 aspect-[3/4] rounded-xl overflow-hidden border border-white/25 shadow-2xl ${
                                                    idx === 1
                                                        ? 'h-[86%] z-20'
                                                        : idx === 0
                                                            ? 'h-[74%] -rotate-2'
                                                            : 'h-[74%] rotate-2'
                                                }`}
                                            >
                                                <PSGameImage
                                                    src={src}
                                                    alt={note.title}
                                                    width={360}
                                                    className="w-full h-full object-cover"
                                                />
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {note.summary && (
                                <div className="p-4 sm:p-5 rounded-2xl bg-surface border border-divider-strong space-y-1.5 shadow-sm">
                                    <p className="text-xs font-black tracking-wider uppercase text-ps-blue flex items-center gap-1.5">
                                        <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                                        핵심 요약
                                    </p>
                                    <p className="text-sm leading-7 text-primary font-medium">{note.summary}</p>
                                </div>
                            )}
                        </>
                    )}
                </header>

                <NoteMarkdown content={note.body} />

                <NoteGameCards gameIds={note.gameIds} />

                {note.tags.length > 0 && (
                    <div className="pt-6 border-t border-divider flex flex-wrap gap-2">
                        {note.tags.map((tag) => (
                            <span key={tag} className="text-xs font-bold text-secondary bg-surface border border-divider px-3 py-1 rounded-full">
                                #{tag}
                            </span>
                        ))}
                    </div>
                )}

                {relatedNotes.length > 0 && (
                    <section className="pt-8 border-t border-divider space-y-4">
                        <h2 className="text-lg font-black text-primary">함께 읽으면 좋은 시그널 노트</h2>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                            {relatedNotes.map((rel) => (
                                <Link
                                    key={rel.slug}
                                    to={`/notes/${rel.slug}`}
                                    className="group p-4 rounded-2xl bg-surface border border-divider hover:border-ps-blue/50 flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5"
                                >
                                    <div className="space-y-1.5">
                                        <span className="text-[11px] font-black text-ps-blue">
                                            {CATEGORY_LABEL_MAP[rel.category] || '가이드'}
                                        </span>
                                        <h3 className="text-sm font-black text-primary leading-snug line-clamp-2 group-hover:text-ps-blue transition-colors">
                                            {rel.title}
                                        </h3>
                                    </div>
                                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-muted group-hover:text-ps-blue">
                                        자세히 보기 <ArrowRight className="w-3 h-3" aria-hidden="true" />
                                    </span>
                                </Link>
                            ))}
                        </div>
                    </section>
                )}
            </article>
        </div>
    );
};

export default NoteDetailPage;
