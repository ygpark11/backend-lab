import React, { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
    AlertTriangle,
    ArrowDownRight,
    CalendarClock,
    CheckCircle2,
    ChevronRight,
    Clock,
    Gem,
    Layers,
    Shield,
    Sparkles,
    TrendingDown,
    X as XIcon,
} from 'lucide-react';

// 뷰포트 진입 시 1회 애니메이션 트리거 (IntersectionObserver 미지원 환경·크롤러에서는 즉시 표시)
function useReveal() {
    const ref = useRef(null);
    const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');

    useEffect(() => {
        if (visible || !ref.current) return undefined;
        const el = ref.current;
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setVisible(true);
                    observer.disconnect();
                }
            },
            { threshold: 0.12 }
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, [visible]);

    return [ref, visible];
}

const DEFENSE_TIERS = [
    { key: 'S', label: 'S급 철벽', range: '0%', color: 'from-slate-400 to-slate-200', badge: 'text-slate-700 dark:text-slate-200 border-slate-400/40 bg-slate-500/15' },
    { key: 'A', label: 'A급 방패', range: '~25%', color: 'from-amber-500 to-yellow-300', badge: 'text-amber-700 dark:text-amber-300 border-amber-500/40 bg-amber-500/15' },
    { key: 'B', label: 'B급 일반', range: '26~40%', color: 'from-ps-blue to-cyan-400', badge: 'text-ps-blue border-ps-blue/35 bg-ps-blue/15' },
    { key: 'C', label: 'C급 솜방패', range: '41~59%', color: 'from-orange-500 to-amber-400', badge: 'text-orange-600 dark:text-orange-400 border-orange-500/35 bg-orange-500/15' },
    { key: 'D', label: 'D급 낙하산', range: '60%+', color: 'from-red-500 to-rose-400', badge: 'text-red-600 dark:text-red-400 border-red-500/35 bg-red-500/15' },
];

function getRevealClass(visible) {
    return `transition-all duration-500 ease-out transform-gpu ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2.5'
    }`;
}

// 1. 인터랙티브 SVG 계단식 가격 하락 추이 차트 (price-steps)
const PriceStepsWidget = ({ title, subtitle, items = [] }) => {
    const [ref, visible] = useReveal();
    const uid = useId().replace(/:/g, '');
    const lineGradId = `notePriceLine-${uid}`;
    const areaGradId = `notePriceArea-${uid}`;
    const defaultActive = Math.max(
        items.findIndex((item) => Boolean(item.isLowest)),
        items.length - 1,
        0
    );
    const [activeIdx, setActiveIdx] = useState(defaultActive);

    if (items.length === 0) return null;

    const safeIdx = Math.min(activeIdx, items.length - 1);
    const activeItem = items[safeIdx] || items[0];
    const prevItem = safeIdx > 0 ? items[safeIdx - 1] : null;
    const deltaFromPrev = prevItem ? Number(activeItem.price) - Number(prevItem.price) : 0;

    const prices = items.map((item) => Number(item.price) || 0);
    const maxPrice = Math.max(...prices, 1);
    const minPrice = Math.min(...prices, 0);
    const chartCeiling = Math.ceil((maxPrice * 1.08) / 1000) * 1000;
    const chartFloor = Math.max(0, Math.floor((minPrice * 0.65) / 1000) * 1000);
    const priceRange = Math.max(chartCeiling - chartFloor, 1);

    const W = 600;
    const H = 190;
    const padL = 62;
    const padR = 24;
    const padT = 22;
    const padB = 34;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;

    const points = items.map((item, idx) => {
        const x = items.length === 1
            ? padL + innerW / 2
            : padL + (idx / (items.length - 1)) * innerW;
        const y = padT + ((chartCeiling - (Number(item.price) || 0)) / priceRange) * innerH;
        return { ...item, x, y, idx };
    });

    // 계단식(Step-After) SVG 경로 생성
    const stepPath = points.reduce((acc, pt, idx) => {
        if (idx === 0) return `M ${pt.x} ${pt.y}`;
        const prev = points[idx - 1];
        const midX = prev.x + (pt.x - prev.x) * 0.55;
        return `${acc} L ${midX} ${prev.y} L ${midX} ${pt.y} L ${pt.x} ${pt.y}`;
    }, '');

    const areaPath = points.length > 0
        ? `${stepPath} L ${points[points.length - 1].x} ${padT + innerH} L ${points[0].x} ${padT + innerH} Z`
        : '';

    const yTicks = [chartCeiling, Math.round((chartCeiling + chartFloor) / 2), chartFloor];

    return (
        <figure
            ref={ref}
            className={`my-7 rounded-3xl bg-surface border border-divider-strong p-5 sm:p-6 shadow-md overflow-hidden relative ${getRevealClass(visible)}`}
        >
            <div className="absolute -top-16 -right-16 w-44 h-44 bg-ps-blue/10 blur-3xl rounded-full pointer-events-none" />

            <figcaption className="relative z-10 mb-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-black tracking-wider uppercase text-ps-blue mb-1">
                        <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Interactive Price Timeline</span>
                    </div>
                    <h3 className="text-base sm:text-lg font-black text-primary">{title}</h3>
                    {subtitle && <p className="text-xs text-secondary mt-0.5">{subtitle}</p>}
                </div>

                {/* 선택 시점 실시간 요약 배지 */}
                <div className="px-3.5 py-2.5 rounded-2xl bg-base border border-divider shrink-0 tabular-nums space-y-0.5">
                    <div className="flex items-center gap-2 text-[11px] font-bold text-muted">
                        <span>{activeItem.date}</span>
                        <span>·</span>
                        <span className="text-secondary truncate max-w-[160px]">{activeItem.label}</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <span className={`text-lg font-black ${activeItem.isLowest ? 'text-green-600 dark:text-green-400' : 'text-primary'}`}>
                            ₩{(Number(activeItem.price) || 0).toLocaleString()}
                        </span>
                        {activeItem.discount && (
                            <span className={`px-1.5 py-0.5 rounded-md text-[11px] font-black border ${
                                activeItem.isLowest
                                    ? 'bg-green-500/15 text-green-600 dark:text-green-400 border-green-500/30'
                                    : 'bg-ps-blue/15 text-ps-blue border-ps-blue/30'
                            }`}>
                                {activeItem.discount}
                            </span>
                        )}
                    </div>
                    {prevItem && deltaFromPrev !== 0 && (
                        <p className={`text-[11px] font-bold ${deltaFromPrev < 0 ? 'text-green-600 dark:text-green-400' : 'text-orange-500'}`}>
                            직전 구간 대비 {deltaFromPrev < 0 ? '-' : '+'}₩{Math.abs(deltaFromPrev).toLocaleString()}
                        </p>
                    )}
                </div>
            </figcaption>

            {/* 반응형 SVG 스텝 라인 차트 */}
            <div className="relative z-10 rounded-2xl bg-base border border-divider p-2 sm:p-3">
                <svg
                    viewBox={`0 0 ${W} ${H}`}
                    className="w-full h-auto block select-none"
                    role="img"
                    aria-label={title}
                >
                    <defs>
                        <linearGradient id={lineGradId} x1="0%" y1="0%" x2="100%" y2="0%">
                            <stop offset="0%" stopColor="#2563eb" />
                            <stop offset="65%" stopColor="#38bdf8" />
                            <stop offset="100%" stopColor="#22c55e" />
                        </linearGradient>
                        <linearGradient id={areaGradId} x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stopColor="#2563eb" stopOpacity="0.22" />
                            <stop offset="100%" stopColor="#22c55e" stopOpacity="0.01" />
                        </linearGradient>
                    </defs>

                    {/* 가로 눈금선 및 가격 라벨 */}
                    {yTicks.map((val, idx) => {
                        const y = padT + ((chartCeiling - val) / priceRange) * innerH;
                        return (
                            <g key={idx}>
                                <line
                                    x1={padL}
                                    y1={y}
                                    x2={W - padR}
                                    y2={y}
                                    stroke="currentColor"
                                    strokeOpacity="0.1"
                                    strokeDasharray="3 4"
                                />
                                <text
                                    x={padL - 8}
                                    y={y + 4}
                                    textAnchor="end"
                                    className="fill-muted text-[10px] font-bold"
                                >
                                    {val >= 10000 ? `${(val / 10000).toFixed(val % 10000 === 0 ? 0 : 1)}만` : `${val.toLocaleString()}`}
                                </text>
                            </g>
                        );
                    })}

                    {/* 영역 채움 */}
                    <path
                        d={areaPath}
                        fill={`url(#${areaGradId})`}
                        style={{
                            opacity: visible ? 1 : 0,
                            transition: 'opacity 700ms ease-out 250ms',
                        }}
                    />

                    {/* 드로잉 애니메이션 계단식 선 */}
                    <path
                        d={stepPath}
                        fill="none"
                        stroke={`url(#${lineGradId})`}
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        pathLength="100"
                        strokeDasharray="100"
                        strokeDashoffset={visible ? 0 : 100}
                        style={{ transition: 'stroke-dashoffset 950ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                    />

                    {/* 선택 노드 수직 가이드선 */}
                    {points[safeIdx] && (
                        <line
                            x1={points[safeIdx].x}
                            y1={padT}
                            x2={points[safeIdx].x}
                            y2={padT + innerH}
                            stroke={points[safeIdx].isLowest ? '#22c55e' : '#2563eb'}
                            strokeOpacity="0.35"
                            strokeWidth="1.5"
                            strokeDasharray="3 3"
                        />
                    )}

                    {/* 인터랙티브 데이터 노드 */}
                    {points.map((pt) => {
                        const isSelected = pt.idx === safeIdx;
                        const nodeColor = pt.isLowest ? '#22c55e' : '#3b82f6';
                        return (
                            <g
                                key={`${pt.date}-${pt.idx}`}
                                className="cursor-pointer"
                                onMouseEnter={() => setActiveIdx(pt.idx)}
                                onClick={() => setActiveIdx(pt.idx)}
                            >
                                {/* 터치 영역 확대용 투명 히트박스 */}
                                <circle cx={pt.x} cy={pt.y} r="18" fill="transparent" />
                                {isSelected && (
                                    <circle
                                        cx={pt.x}
                                        cy={pt.y}
                                        r="10"
                                        fill={nodeColor}
                                        fillOpacity="0.2"
                                    />
                                )}
                                <circle
                                    cx={pt.x}
                                    cy={pt.y}
                                    r={isSelected ? 5.5 : 4}
                                    fill={nodeColor}
                                    stroke="var(--color-bg-base)"
                                    strokeWidth="2"
                                />
                                <text
                                    x={pt.x}
                                    y={H - 10}
                                    textAnchor="middle"
                                    className={`text-[10px] font-bold ${
                                        isSelected ? 'fill-primary' : 'fill-muted'
                                    }`}
                                >
                                    {pt.date}
                                </text>
                            </g>
                        );
                    })}
                </svg>
            </div>

            {/* 시점 선택 탭 스트립 */}
            <div className="relative z-10 mt-3 flex items-center gap-1.5 overflow-x-auto pb-1 [&::-webkit-scrollbar]:hidden">
                {items.map((item, idx) => {
                    const isSelected = idx === safeIdx;
                    return (
                        <button
                            key={`${item.date}-${idx}`}
                            type="button"
                            onClick={() => setActiveIdx(idx)}
                            className={`shrink-0 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold tabular-nums transition-all active:scale-95 ${
                                isSelected
                                    ? item.isLowest
                                        ? 'bg-green-500/15 border-green-500/40 text-green-600 dark:text-green-400'
                                        : 'bg-ps-blue/15 border-ps-blue/40 text-ps-blue'
                                    : 'bg-base border-divider text-secondary hover:text-primary'
                            }`}
                        >
                            <span>{item.date}</span>
                            <span className="ml-1.5 font-black">
                                ₩{(Number(item.price) || 0).toLocaleString()}
                            </span>
                        </button>
                    );
                })}
            </div>
        </figure>
    );
};

// 2. 에디션 가격 역전 비교 (다중 막대 비교 + 단일 게임 구성품 카드 비교 지원)
const EditionVsWidget = ({ title, subtitle, items = [], modalState }) => {
    const [ref, visible] = useReveal();

    // 단일 게임 상세 구성품 비교 모드 (GameDetailPage 스타일 차용)
    const isSingleShowcase = items.length === 1 && Array.isArray(items[0]?.contents) && items[0].contents.length > 0;

    if (isSingleShowcase) {
        const item = items[0];
        const std = Number(item.standard) || 0;
        const dlx = Number(item.deluxe) || 0;
        const diff = std - dlx;

        return (
            <figure
                ref={ref}
                className={`my-7 rounded-3xl bg-surface border border-divider-strong p-5 sm:p-6 shadow-md overflow-hidden relative ${getRevealClass(visible)}`}
            >
                <div className="absolute -bottom-16 -right-16 w-48 h-48 bg-green-500/10 blur-3xl rounded-full pointer-events-none" />

                <figcaption className="relative z-10 mb-5 flex flex-wrap items-start justify-between gap-2">
                    <div>
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-black tracking-wider uppercase text-green-600 dark:text-green-400 mb-1">
                            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Edition Inversion & Contents</span>
                        </div>
                        <h3 className="text-base sm:text-lg font-black text-primary">{title}</h3>
                        {subtitle && <p className="text-xs text-secondary mt-0.5">{subtitle}</p>}
                    </div>
                    {diff > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-green-500/15 border border-green-500/35 text-green-600 dark:text-green-400 text-xs font-black tabular-nums">
                            <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
                            상위판이 ₩{diff.toLocaleString()} 더 저렴
                        </span>
                    )}
                </figcaption>

                <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {/* 좌측: 일반판 */}
                    <div className="rounded-2xl bg-base border border-divider p-4 flex flex-col justify-between gap-3">
                        <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-muted">
                                    {item.standardLabel || '스탠다드 일반판'}
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-surface border border-divider text-[10px] font-bold text-muted">
                                    할인 없음 · 정가
                                </span>
                            </div>
                            <p className="text-xl font-black text-muted line-through tabular-nums">
                                ₩{std.toLocaleString()}
                            </p>
                            <div className="pt-2 border-t border-divider">
                                <p className="text-[11px] font-bold text-muted mb-1.5">포함 항목</p>
                                <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-surface border border-divider text-[11px] font-bold text-secondary">
                                    게임 본편 단품
                                </span>
                            </div>
                        </div>

                        {item.standardId && (
                            <Link
                                to={`/games/${item.standardId}`}
                                state={modalState}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-muted hover:text-primary transition-colors"
                            >
                                일반판 가격 기록 보기 <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                            </Link>
                        )}
                    </div>

                    {/* 우측: 상위 에디션 (추천 강조) */}
                    <div className="rounded-2xl bg-base border border-ps-blue/50 p-4 flex flex-col justify-between gap-3 relative overflow-hidden shadow-sm">
                        <div className="h-0.5 w-full absolute top-0 left-0 bg-gradient-to-r from-ps-blue via-cyan-400 to-emerald-400" />

                        <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-black text-ps-blue">
                                    {item.deluxeLabel || '디지털 디럭스 에디션'}
                                </span>
                                {item.deluxeDiscount && (
                                    <span className="px-2 py-0.5 rounded-md bg-ps-blue/15 border border-ps-blue/35 text-ps-blue text-[11px] font-black tabular-nums">
                                        {item.deluxeDiscount}
                                    </span>
                                )}
                            </div>
                            <div className="flex items-baseline gap-2 tabular-nums">
                                <span className="text-2xl font-black text-green-600 dark:text-green-400">
                                    ₩{dlx.toLocaleString()}
                                </span>
                                {item.deluxeOriginal && (
                                    <span className="text-xs font-bold text-muted line-through">
                                        ₩{Number(item.deluxeOriginal).toLocaleString()}
                                    </span>
                                )}
                            </div>

                            <div className="pt-2.5 border-t border-divider space-y-2">
                                <p className="inline-flex items-center gap-1.5 text-[11px] font-black text-primary">
                                    <Gem className="w-3.5 h-3.5 text-ps-blue" aria-hidden="true" />
                                    이 에디션에 포함된 항목
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                    {item.contents.map((content) => (
                                        <span
                                            key={content}
                                            className="px-2 py-1 rounded-lg bg-surface border border-divider text-[11px] font-bold text-zinc-700 dark:text-zinc-200"
                                        >
                                            {content}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {item.deluxeId && (
                            <Link
                                to={`/games/${item.deluxeId}`}
                                state={modalState}
                                className="inline-flex items-center gap-1 text-xs font-black text-ps-blue hover:opacity-80 transition-opacity"
                            >
                                디럭스 실시간 가격·차트 보기 <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                            </Link>
                        )}
                    </div>
                </div>
            </figure>
        );
    }

    return (
        <figure
            ref={ref}
            className={`my-7 rounded-3xl bg-surface border border-divider-strong p-5 sm:p-6 shadow-md overflow-hidden relative ${getRevealClass(visible)}`}
        >
            <div className="absolute -bottom-16 -left-16 w-44 h-44 bg-green-500/10 blur-3xl rounded-full pointer-events-none" />

            <figcaption className="relative z-10 mb-5">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-black tracking-wider uppercase text-green-600 dark:text-green-400 mb-1">
                    <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Edition Price Inversion</span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-primary">{title}</h3>
                {subtitle && <p className="text-xs text-secondary mt-0.5">{subtitle}</p>}
            </figcaption>

            <div className="relative z-10 space-y-4">
                {items.map((item, idx) => {
                    const std = Number(item.standard) || 1;
                    const dlx = Number(item.deluxe) || 0;
                    const diff = std - dlx;
                    const dlxPct = Math.max(Math.round((dlx / std) * 100), 14);

                    return (
                        <div key={item.name} className="p-3.5 sm:p-4 rounded-2xl bg-base border border-divider space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm font-black text-primary">{item.name}</span>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-green-500/15 border border-green-500/30 text-green-600 dark:text-green-400 text-[11px] font-black tabular-nums">
                                    <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
                                    상위판 ₩{diff.toLocaleString()} 절감
                                </span>
                            </div>

                            <div className="space-y-1.5 text-[11px] sm:text-xs tabular-nums">
                                <div className="flex items-center gap-2">
                                    <span className="w-[74px] sm:w-24 text-muted font-bold shrink-0 whitespace-nowrap">일반판 정가</span>
                                    <div className="flex-1 h-2.5 rounded-full bg-surface border border-divider overflow-hidden">
                                        <div
                                            className="h-full rounded-full bg-zinc-400/50 dark:bg-zinc-600 transition-all duration-700 ease-out"
                                            style={{ width: visible ? '100%' : '8%', transitionDelay: `${idx * 80}ms` }}
                                        />
                                    </div>
                                    <span className="w-[68px] sm:w-20 text-right font-bold text-muted line-through shrink-0">
                                        ₩{std.toLocaleString()}
                                    </span>
                                </div>

                                <div className="flex items-center gap-2">
                                    <span className="w-[74px] sm:w-24 text-green-600 dark:text-green-400 font-black shrink-0 truncate">
                                        {item.deluxeLabel || '상위 에디션'}
                                    </span>
                                    <div className="flex-1 h-2.5 rounded-full bg-surface border border-divider overflow-hidden">
                                        <div
                                            className="h-full rounded-full bg-gradient-to-r from-ps-blue to-emerald-400 transition-all duration-700 ease-out"
                                            style={{ width: visible ? `${dlxPct}%` : '8%', transitionDelay: `${idx * 80 + 120}ms` }}
                                        />
                                    </div>
                                    <span className="w-[68px] sm:w-20 text-right font-black text-primary shrink-0">
                                        ₩{dlx.toLocaleString()}
                                    </span>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </figure>
    );
};

// 3. 메타스코어 vs 유저 평점 괴리 게이지 (score-gap)
const ScoreGapWidget = ({ title, subtitle, items = [] }) => {
    const [ref, visible] = useReveal();

    return (
        <figure
            ref={ref}
            className={`my-7 rounded-3xl bg-surface border border-divider-strong p-5 sm:p-6 shadow-md overflow-hidden ${getRevealClass(visible)}`}
        >
            <figcaption className="mb-5">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-black tracking-wider uppercase text-amber-600 dark:text-amber-400 mb-1">
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Critic vs User Score Gap</span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-primary">{title}</h3>
                {subtitle && <p className="text-xs text-secondary mt-0.5">{subtitle}</p>}
            </figcaption>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {items.map((item, idx) => {
                    const critic = Number(item.critic) || 0;
                    const user = Number(item.user) || 0;
                    const userNorm = Math.round(user * 10);
                    const gap = Math.abs(critic - userNorm);
                    const isWarn = gap >= 15;

                    return (
                        <div
                            key={item.name}
                            className={`p-4 rounded-2xl bg-base border space-y-3 ${
                                isWarn ? 'border-red-500/35' : 'border-divider'
                            }`}
                        >
                            <div className="flex items-start justify-between gap-2">
                                <span className="text-sm font-black text-primary leading-snug">{item.name}</span>
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                                    isWarn
                                        ? 'bg-red-500/15 text-red-500 border border-red-500/30'
                                        : 'bg-green-500/15 text-green-600 dark:text-green-400 border border-green-500/30'
                                }`}>
                                    {isWarn ? <AlertTriangle className="w-3 h-3" aria-hidden="true" /> : <CheckCircle2 className="w-3 h-3" aria-hidden="true" />}
                                    {gap}점 차이
                                </span>
                            </div>

                            <div className="space-y-2 text-xs tabular-nums">
                                <div className="space-y-1">
                                    <div className="flex justify-between font-bold">
                                        <span className="text-secondary">메타크리틱 전문가</span>
                                        <span className="text-primary font-black">{critic}점</span>
                                    </div>
                                    <div className="h-2 rounded-full bg-surface border border-divider overflow-hidden">
                                        <div
                                            className="h-full rounded-full bg-emerald-500 transition-all duration-700 ease-out"
                                            style={{ width: visible ? `${critic}%` : '4%', transitionDelay: `${idx * 100}ms` }}
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1">
                                    <div className="flex justify-between font-bold">
                                        <span className="text-secondary">실플레이 유저 (100점 환산)</span>
                                        <span className={`font-black ${isWarn ? 'text-red-500' : 'text-primary'}`}>
                                            {user.toFixed(1)} ({userNorm}점)
                                        </span>
                                    </div>
                                    <div className="h-2 rounded-full bg-surface border border-divider overflow-hidden">
                                        <div
                                            className={`h-full rounded-full transition-all duration-700 ease-out ${
                                                isWarn ? 'bg-red-500' : 'bg-ps-blue'
                                            }`}
                                            style={{ width: visible ? `${userNorm}%` : '4%', transitionDelay: `${idx * 100 + 120}ms` }}
                                        />
                                    </div>
                                </div>
                            </div>

                            {item.note && <p className="text-[11px] text-secondary leading-5">{item.note}</p>}
                        </div>
                    );
                })}
            </div>
        </figure>
    );
};

// 4. 할인 방어력 S~D 스펙트럼 (defense-spectrum)
const DefenseSpectrumWidget = ({ title, subtitle, highlight = '', examples = [] }) => {
    const [ref, visible] = useReveal();

    return (
        <figure
            ref={ref}
            className={`my-7 rounded-3xl bg-surface border border-divider-strong p-5 sm:p-6 shadow-md overflow-hidden ${getRevealClass(visible)}`}
        >
            <figcaption className="mb-5">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-black tracking-wider uppercase text-ps-blue mb-1">
                    <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Discount Defense Spectrum</span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-primary">{title}</h3>
                {subtitle && <p className="text-xs text-secondary mt-0.5">{subtitle}</p>}
            </figcaption>

            <div className="grid grid-cols-5 gap-1 sm:gap-2 mb-5">
                {DEFENSE_TIERS.map((tier, idx) => {
                    const active = !highlight || highlight === tier.key;
                    const focused = highlight === tier.key;

                    return (
                        <div
                            key={tier.key}
                            className={`rounded-xl sm:rounded-2xl p-1.5 sm:p-3 border text-center transition-all duration-500 transform-gpu ${
                                focused
                                    ? 'bg-ps-blue/15 border-ps-blue ring-2 ring-ps-blue/30 -translate-y-1 shadow-md'
                                    : active
                                        ? 'bg-base border-divider'
                                        : 'bg-base border-divider opacity-45'
                            }`}
                            style={{
                                opacity: visible ? (active ? 1 : 0.45) : 0,
                                transform: visible ? (focused ? 'translateY(-4px)' : 'translateY(0)') : 'translateY(8px)',
                                transitionDelay: `${idx * 70}ms`,
                            }}
                        >
                            <div className={`mx-auto w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-gradient-to-br ${tier.color} text-black font-black text-xs sm:text-sm flex items-center justify-center shadow-sm`}>
                                {tier.key}
                            </div>
                            <p className="mt-1.5 text-[10px] sm:text-xs font-black text-primary truncate">{tier.label.split(' ')[1]}</p>
                            <p className="text-[9px] sm:text-[10px] font-bold text-muted tabular-nums">{tier.range}</p>
                        </div>
                    );
                })}
            </div>

            {examples.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {examples.map((ex) => {
                        const tierMeta = DEFENSE_TIERS.find((t) => t.key === ex.tier) || DEFENSE_TIERS[2];
                        return (
                            <div key={ex.name} className="p-3 rounded-xl bg-base border border-divider space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-black border ${tierMeta.badge}`}>
                                        {ex.tier}급
                                    </span>
                                    <span className="text-[11px] font-black text-primary tabular-nums">{ex.cycle}</span>
                                </div>
                                <p className="text-xs font-black text-primary truncate">{ex.name}</p>
                                <p className="text-[11px] text-secondary">{ex.detail}</p>
                            </div>
                        );
                    })}
                </div>
            )}
        </figure>
    );
};

// 5. PS Plus 1개월 vs 12개월 월 환산 비교 (plus-monthly)
const PlusMonthlyWidget = ({ title, subtitle, items = [] }) => {
    const [ref, visible] = useReveal();
    const maxMonthly = Math.max(...items.map((item) => Number(item.oneMonth) || 0), 1);

    return (
        <figure
            ref={ref}
            className={`my-7 rounded-3xl bg-surface border border-divider-strong p-5 sm:p-6 shadow-md overflow-hidden ${getRevealClass(visible)}`}
        >
            <figcaption className="mb-5">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-black tracking-wider uppercase text-yellow-600 dark:text-yellow-400 mb-1">
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Monthly Cost Breakdown</span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-primary">{title}</h3>
                {subtitle && <p className="text-xs text-secondary mt-0.5">{subtitle}</p>}
            </figcaption>

            <div className="space-y-4">
                {items.map((item, idx) => {
                    const m1 = Number(item.oneMonth) || 0;
                    const m12 = Number(item.twelveMonthAvg) || 0;
                    const pct1 = Math.round((m1 / maxMonthly) * 100);
                    const pct12 = Math.round((m12 / maxMonthly) * 100);
                    const savePct = m1 > 0 ? Math.round(((m1 - m12) / m1) * 100) : 0;

                    return (
                        <div key={item.tier} className="p-3.5 sm:p-4 rounded-2xl bg-base border border-divider space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-black text-primary">{item.tier}</span>
                                <span className="px-2 py-0.5 rounded-full bg-yellow-500/15 border border-yellow-500/30 text-yellow-700 dark:text-yellow-400 text-[11px] font-black tabular-nums">
                                    12개월 구독 시 월 -{savePct}%
                                </span>
                            </div>

                            <div className="space-y-1.5 text-[11px] sm:text-xs tabular-nums">
                                <div className="flex items-center gap-2">
                                    <span className="w-[70px] sm:w-20 text-muted font-bold shrink-0 whitespace-nowrap">1개월권</span>
                                    <div className="flex-1 h-2.5 rounded-full bg-surface border border-divider overflow-hidden">
                                        <div
                                            className="h-full rounded-full bg-zinc-400/50 dark:bg-zinc-600 transition-all duration-700 ease-out"
                                            style={{ width: visible ? `${pct1}%` : '6%', transitionDelay: `${idx * 90}ms` }}
                                        />
                                    </div>
                                    <span className="w-[64px] sm:w-20 text-right font-bold text-secondary shrink-0">₩{m1.toLocaleString()}</span>
                                </div>

                                <div className="flex items-center gap-2">
                                    <span className="w-[70px] sm:w-20 text-ps-blue font-black shrink-0 whitespace-nowrap">12개월 환산</span>
                                    <div className="flex-1 h-2.5 rounded-full bg-surface border border-divider overflow-hidden">
                                        <div
                                            className="h-full rounded-full bg-gradient-to-r from-ps-blue to-yellow-400 transition-all duration-700 ease-out"
                                            style={{ width: visible ? `${pct12}%` : '6%', transitionDelay: `${idx * 90 + 110}ms` }}
                                        />
                                    </div>
                                    <span className="w-[64px] sm:w-20 text-right font-black text-primary shrink-0">₩{m12.toLocaleString()}</span>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </figure>
    );
};

// 6. 함정 할인 WAIT 경고 비교 카드 (trap-alert)
const TrapAlertWidget = ({ title, subtitle, items = [], modalState }) => {
    const [ref, visible] = useReveal();

    return (
        <figure
            ref={ref}
            className={`my-7 rounded-3xl bg-surface border border-red-500/35 p-5 sm:p-6 shadow-md overflow-hidden relative ${getRevealClass(visible)}`}
        >
            <div className="h-0.5 w-full absolute top-0 left-0 bg-gradient-to-r from-red-500 via-orange-400/70 to-transparent" />
            <div className="absolute -top-16 -right-16 w-44 h-44 bg-red-500/10 blur-3xl rounded-full pointer-events-none" />

            <figcaption className="relative z-10 mb-5">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-black tracking-wider uppercase text-red-500 mb-1">
                    <XIcon className="w-3.5 h-3.5 stroke-[3px]" aria-hidden="true" />
                    <span>WAIT Signal · Price Trap Check</span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-primary">{title}</h3>
                {subtitle && <p className="text-xs text-secondary mt-0.5">{subtitle}</p>}
            </figcaption>

            <div className="relative z-10 space-y-4">
                {items.map((item, idx) => {
                    const orig = Number(item.originalPrice) || 1;
                    const cur = Number(item.currentPrice) || 0;
                    const low = Number(item.lowestPrice) || 0;
                    const diff = cur - low;
                    const curPct = Math.max(Math.round((cur / orig) * 100), 16);
                    const lowPct = Math.max(Math.round((low / orig) * 100), 12);
                    const tierMeta = DEFENSE_TIERS.find((t) => t.key === item.tier);

                    return (
                        <div key={item.name} className="p-4 rounded-2xl bg-base border border-divider space-y-3.5">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/35 text-red-600 dark:text-red-400 text-[10px] font-black">
                                            <XIcon className="w-2.5 h-2.5 stroke-[3px]" aria-hidden="true" />
                                            대기 권장 · WAIT
                                        </span>
                                        {tierMeta && (
                                            <span className={`px-2 py-0.5 rounded-md border text-[10px] font-black ${tierMeta.badge}`}>
                                                {item.tier}급{item.cycle ? ` · ${item.cycle}` : ''}
                                            </span>
                                        )}
                                        {item.deadline && (
                                            <span className="px-2 py-0.5 rounded-md bg-surface border border-divider text-[10px] font-bold text-secondary">
                                                {item.deadline}
                                            </span>
                                        )}
                                    </div>
                                    {item.gameId ? (
                                        <Link
                                            to={`/games/${item.gameId}`}
                                            state={modalState}
                                            className="inline-flex items-center gap-1 text-sm sm:text-base font-black text-primary hover:text-ps-blue transition-colors"
                                        >
                                            <span>{item.name}</span>
                                            <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                                        </Link>
                                    ) : (
                                        <p className="text-sm sm:text-base font-black text-primary">{item.name}</p>
                                    )}
                                </div>

                                {diff > 0 && (
                                    <span className="px-2.5 py-1 rounded-xl bg-red-500/15 border border-red-500/35 text-red-600 dark:text-red-400 text-xs font-black tabular-nums shrink-0">
                                        역대 최저가 대비 +₩{diff.toLocaleString()}
                                    </span>
                                )}
                            </div>

                            <div className="space-y-2 text-[11px] sm:text-xs tabular-nums">
                                <div className="flex items-center gap-2">
                                    <span className="w-[78px] sm:w-28 text-muted font-bold shrink-0">정가</span>
                                    <div className="flex-1 h-2.5 rounded-full bg-surface border border-divider overflow-hidden">
                                        <div
                                            className="h-full rounded-full bg-zinc-400/50 dark:bg-zinc-600 transition-all duration-700 ease-out"
                                            style={{ width: visible ? '100%' : '8%' }}
                                        />
                                    </div>
                                    <span className="w-[74px] sm:w-24 text-right font-bold text-muted line-through shrink-0">
                                        ₩{orig.toLocaleString()}
                                    </span>
                                </div>

                                <div className="flex items-center gap-2">
                                    <span className="w-[78px] sm:w-28 text-red-600 dark:text-red-400 font-black shrink-0">
                                        현재가 {item.currentDiscount || ''}
                                    </span>
                                    <div className="flex-1 h-2.5 rounded-full bg-surface border border-divider overflow-hidden">
                                        <div
                                            className="h-full rounded-full bg-gradient-to-r from-orange-500 to-red-500 transition-all duration-700 ease-out"
                                            style={{ width: visible ? `${curPct}%` : '8%', transitionDelay: `${idx * 80 + 80}ms` }}
                                        />
                                    </div>
                                    <span className="w-[74px] sm:w-24 text-right font-black text-red-600 dark:text-red-400 shrink-0">
                                        ₩{cur.toLocaleString()}
                                    </span>
                                </div>

                                <div className="flex items-center gap-2">
                                    <span className="w-[78px] sm:w-28 text-green-600 dark:text-green-400 font-black shrink-0">
                                        최저가 {item.lowestDiscount || ''}
                                    </span>
                                    <div className="flex-1 h-2.5 rounded-full bg-surface border border-divider overflow-hidden">
                                        <div
                                            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-green-400 transition-all duration-700 ease-out"
                                            style={{ width: visible ? `${lowPct}%` : '8%', transitionDelay: `${idx * 80 + 160}ms` }}
                                        />
                                    </div>
                                    <span className="w-[74px] sm:w-24 text-right font-black text-green-600 dark:text-green-400 shrink-0">
                                        ₩{low.toLocaleString()}
                                    </span>
                                </div>
                            </div>

                            {(item.lowestDate || item.note) && (
                                <p className="text-[11px] text-secondary leading-5 pt-2 border-t border-divider">
                                    {item.lowestDate && <span className="font-bold text-primary">최저가 기록일 {item.lowestDate}</span>}
                                    {item.lowestDate && item.note && ' · '}
                                    {item.note}
                                </p>
                            )}
                        </div>
                    );
                })}
            </div>
        </figure>
    );
};

// 7. 마감일별 클릭형 체크리스트 보드 (deadline-board)
const DeadlineBoardWidget = ({ title, subtitle, groups = [], modalState }) => {
    const [ref, visible] = useReveal();

    return (
        <figure
            ref={ref}
            className={`my-7 rounded-3xl bg-surface border border-divider-strong p-5 sm:p-6 shadow-md overflow-hidden ${getRevealClass(visible)}`}
        >
            <figcaption className="mb-5">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-black tracking-wider uppercase text-ps-blue mb-1">
                    <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sale Deadline Board</span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-primary">{title}</h3>
                {subtitle && <p className="text-xs text-secondary mt-0.5">{subtitle}</p>}
            </figcaption>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {groups.map((group) => {
                    const isSoon = group.urgency === 'soon';
                    return (
                        <div
                            key={group.deadline}
                            className={`rounded-2xl bg-base border p-3.5 sm:p-4 space-y-3 ${
                                isSoon ? 'border-amber-500/35' : 'border-divider-strong'
                            }`}
                        >
                            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-divider">
                                <div className="flex items-center gap-2 min-w-0">
                                    <span
                                        className={`w-2 h-2 rounded-full shrink-0 ${
                                            isSoon ? 'bg-amber-500' : 'bg-ps-blue'
                                        }`}
                                        aria-hidden="true"
                                    />
                                    <span className="text-sm font-black text-primary truncate">{group.deadline}</span>
                                </div>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border shrink-0 ${
                                    isSoon
                                        ? 'bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-300'
                                        : 'bg-ps-blue/15 border-ps-blue/35 text-ps-blue'
                                }`}>
                                    {isSoon ? '먼저 마감' : '여유 마감'}
                                </span>
                            </div>

                            {group.caption && (
                                <p className="text-[11px] font-bold text-muted">{group.caption}</p>
                            )}

                            <div className="space-y-1.5">
                                {(group.items || []).map((item) => {
                                    const rowInner = (
                                        <>
                                            <div className="min-w-0 flex-1 space-y-0.5">
                                                <p className="text-xs sm:text-[13px] font-black text-primary group-hover:text-ps-blue transition-colors truncate">
                                                    {item.name}
                                                </p>
                                                <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
                                                    <span className="font-bold text-zinc-700 dark:text-zinc-200">
                                                        ₩{(Number(item.price) || 0).toLocaleString()}
                                                    </span>
                                                    {item.discount && (
                                                        <span className="px-1.5 py-0.5 rounded bg-ps-blue/15 text-ps-blue text-[10px] font-black leading-none">
                                                            {item.discount}
                                                        </span>
                                                    )}
                                                    {item.meta > 0 && (
                                                        <span className="px-1.5 py-0.5 rounded bg-score-green-bg text-score-green-text text-[10px] font-black leading-none">
                                                            MC {item.meta}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                            {item.gameId && (
                                                <ChevronRight className="w-4 h-4 text-muted group-hover:text-ps-blue group-hover:translate-x-0.5 transition-all shrink-0" aria-hidden="true" />
                                            )}
                                        </>
                                    );

                                    if (item.gameId) {
                                        return (
                                            <Link
                                                key={`${group.deadline}-${item.gameId}-${item.name}`}
                                                to={`/games/${item.gameId}`}
                                                state={modalState}
                                                className="group flex items-center justify-between gap-2 p-2.5 rounded-xl bg-surface border border-divider hover:border-ps-blue/50 hover:bg-surface-hover transition-all active:scale-[0.99]"
                                            >
                                                {rowInner}
                                            </Link>
                                        );
                                    }

                                    return (
                                        <div
                                            key={`${group.deadline}-${item.name}`}
                                            className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-surface border border-divider"
                                        >
                                            {rowInner}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    );
                })}
            </div>
        </figure>
    );
};

// 8. 인터랙티브 플레이타임·시간당 비용·평점 일치도 (value-meter)
const ValueMeterWidget = ({ title, subtitle, price = 0, critic = 0, user = 0, modes = [] }) => {
    const [ref, visible] = useReveal();
    const [selectedIdx, setSelectedIdx] = useState(Math.min(1, Math.max(modes.length - 1, 0)));

    if (modes.length === 0) return null;

    const safeIdx = Math.min(selectedIdx, modes.length - 1);
    const activeMode = modes[safeIdx] || modes[0];
    const hours = Math.max(Number(activeMode.hours) || 1, 0.1);
    const maxHours = Math.max(...modes.map((m) => Number(m.hours) || 0), 1);
    const costPerHour = Math.round((Number(price) || 0) / hours);
    const barPct = Math.max(Math.round((hours / maxHours) * 100), 14);

    const userNorm = Math.round((Number(user) || 0) * 10);
    const gap = Math.abs((Number(critic) || 0) - userNorm);
    const isAligned = gap < 10;

    return (
        <figure
            ref={ref}
            className={`my-7 rounded-3xl bg-surface border border-divider-strong p-5 sm:p-6 shadow-md overflow-hidden relative ${getRevealClass(visible)}`}
        >
            <div className="absolute -bottom-16 -right-16 w-44 h-44 bg-ps-blue/10 blur-3xl rounded-full pointer-events-none" />

            <figcaption className="relative z-10 mb-4">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-black tracking-wider uppercase text-ps-blue mb-1">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Playstyle Cost-Per-Hour</span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-primary">{title}</h3>
                {subtitle && <p className="text-xs text-secondary mt-0.5">{subtitle}</p>}
            </figcaption>

            {/* 플레이 스타일 인터랙티브 탭 */}
            <div className={`relative z-10 grid gap-1.5 mb-4 p-1 rounded-2xl bg-base border border-divider ${modes.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
                {modes.map((mode, idx) => {
                    const isSelected = idx === safeIdx;
                    return (
                        <button
                            key={mode.key || mode.label}
                            type="button"
                            onClick={() => setSelectedIdx(idx)}
                            className={`px-2 py-2 rounded-xl text-center transition-all active:scale-95 ${
                                isSelected
                                    ? 'bg-ps-blue text-white shadow-sm'
                                    : 'text-secondary hover:text-primary'
                            }`}
                        >
                            <p className="text-[11px] sm:text-xs font-black truncate">{mode.label}</p>
                            <p className={`text-[10px] font-bold tabular-nums ${isSelected ? 'text-white/85' : 'text-muted'}`}>
                                {mode.hours}시간
                            </p>
                        </button>
                    );
                })}
            </div>

            <div className="relative z-10 grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-stretch">
                {/* 시간당 비용 게이지 카드 */}
                <div className="sm:col-span-7 p-4 rounded-2xl bg-base border border-divider flex flex-col justify-between gap-3">
                    <div className="flex items-baseline justify-between gap-2 tabular-nums">
                        <div>
                            <p className="text-[11px] font-bold text-muted">선택 기준 시간당 비용</p>
                            <p className="text-2xl sm:text-3xl font-black text-primary tracking-tight mt-0.5">
                                약 ₩{costPerHour.toLocaleString()}
                                <span className="text-xs font-bold text-muted ml-1">/ 시간</span>
                            </p>
                        </div>
                        <span className="px-2 py-1 rounded-lg bg-ps-blue/15 border border-ps-blue/30 text-ps-blue text-xs font-black">
                            {hours}시간
                        </span>
                    </div>

                    <div className="space-y-1.5">
                        <div className="h-2.5 rounded-full bg-surface border border-divider overflow-hidden">
                            <div
                                className="h-full rounded-full bg-gradient-to-r from-ps-blue via-cyan-400 to-emerald-400 transition-all duration-500 ease-out"
                                style={{ width: visible ? `${barPct}%` : '8%' }}
                            />
                        </div>
                        {activeMode.note && (
                            <p className="text-[11px] text-secondary">{activeMode.note}</p>
                        )}
                    </div>
                </div>

                {/* 평점 일치도 카드 */}
                {(critic > 0 || user > 0) && (
                    <div className="sm:col-span-5 p-4 rounded-2xl bg-base border border-divider flex flex-col justify-between gap-3 tabular-nums">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-muted">평점 일치도</span>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black border ${
                                isAligned
                                    ? 'bg-green-500/15 border-green-500/35 text-green-600 dark:text-green-400'
                                    : 'bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-300'
                            }`}>
                                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                괴리 {gap}점
                            </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <div className="p-2.5 rounded-xl bg-surface border border-divider text-center">
                                <p className="text-[10px] font-bold text-muted">메타크리틱</p>
                                <p className="mt-1 inline-block px-2 py-0.5 rounded bg-score-green-bg text-score-green-text text-sm font-black">
                                    {critic}
                                </p>
                            </div>
                            <div className="p-2.5 rounded-xl bg-surface border border-divider text-center">
                                <p className="text-[10px] font-bold text-muted">유저 평점</p>
                                <p className="mt-1 text-base font-black text-primary">
                                    {Number(user).toFixed(1)}
                                    <span className="text-[10px] text-muted font-bold">/10</span>
                                </p>
                            </div>
                        </div>

                        <p className="text-[11px] text-secondary">
                            {isAligned ? '전문가·유저 평가가 고르게 일치' : '취향별 호불호 확인 권장'}
                        </p>
                    </div>
                )}
            </div>
        </figure>
    );
};

const NoteVisualWidget = ({ widgetType, payload }) => {
    const location = useLocation();
    if (!payload) return null;

    // 상세 페이지로 이동할 때 노트 스크롤 위치를 유지한 채 GameDetailPage 모달로 오버레이
    const modalState = { background: location };

    switch (widgetType) {
        case 'price-steps':
            return <PriceStepsWidget {...payload} />;
        case 'edition-vs':
            return <EditionVsWidget {...payload} modalState={modalState} />;
        case 'score-gap':
            return <ScoreGapWidget {...payload} />;
        case 'defense-spectrum':
            return <DefenseSpectrumWidget {...payload} />;
        case 'plus-monthly':
            return <PlusMonthlyWidget {...payload} />;
        case 'trap-alert':
            return <TrapAlertWidget {...payload} modalState={modalState} />;
        case 'deadline-board':
            return <DeadlineBoardWidget {...payload} modalState={modalState} />;
        case 'value-meter':
            return <ValueMeterWidget {...payload} />;
        default:
            return null;
    }
};

export default NoteVisualWidget;
