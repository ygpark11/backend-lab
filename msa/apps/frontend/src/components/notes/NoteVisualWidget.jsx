import React, { useEffect, useRef, useState } from 'react';
import {
    AlertTriangle,
    ArrowDownRight,
    CheckCircle2,
    Layers,
    Shield,
    Sparkles,
    TrendingDown,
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
            { threshold: 0.15 }
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, [visible]);

    return [ref, visible];
}

// 1. 계단식 가격 하락 타임라인 (price-steps)
const PriceStepsWidget = ({ title, subtitle, items = [] }) => {
    const [ref, visible] = useReveal();
    const maxPrice = Math.max(...items.map((item) => Number(item.price) || 0), 1);

    return (
        <figure
            ref={ref}
            className="my-7 rounded-3xl bg-surface/95 border border-divider-strong p-5 sm:p-6 shadow-md overflow-hidden relative"
        >
            <div className="absolute -top-16 -right-16 w-44 h-44 bg-ps-blue/10 blur-3xl rounded-full pointer-events-none" />

            <figcaption className="relative z-10 mb-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-black tracking-wider uppercase text-ps-blue mb-1">
                        <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Price Drop Timeline</span>
                    </div>
                    <h3 className="text-base sm:text-lg font-black text-primary">{title}</h3>
                    {subtitle && <p className="text-xs text-secondary mt-0.5">{subtitle}</p>}
                </div>
            </figcaption>

            <div className="relative z-10 space-y-3">
                {items.map((item, idx) => {
                    const price = Number(item.price) || 0;
                    const pct = Math.max(Math.round((price / maxPrice) * 100), 12);
                    const isLowest = Boolean(item.isLowest);

                    return (
                        <div key={`${item.date}-${idx}`} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-2 min-w-0">
                                    <span className="font-black text-muted tabular-nums shrink-0">{item.date}</span>
                                    <span className={`font-bold truncate ${isLowest ? 'text-green-600 dark:text-green-400' : 'text-secondary'}`}>
                                        {item.label}
                                    </span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                                    {item.discount && (
                                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                            isLowest
                                                ? 'bg-green-500/15 text-green-600 dark:text-green-400 border border-green-500/30'
                                                : 'bg-ps-blue/10 text-ps-blue border border-ps-blue/20'
                                        }`}>
                                            {item.discount}
                                        </span>
                                    )}
                                    <span className={`font-black text-sm ${isLowest ? 'text-green-600 dark:text-green-400' : 'text-primary'}`}>
                                        ₩{price.toLocaleString()}
                                    </span>
                                </div>
                            </div>

                            <div className="w-full h-3 rounded-full bg-base border border-divider overflow-hidden">
                                <div
                                    className={`h-full rounded-full transition-all duration-700 ease-out transform-gpu ${
                                        isLowest
                                            ? 'bg-gradient-to-r from-emerald-500 to-green-400 shadow-[0_0_12px_rgba(34,197,94,0.45)]'
                                            : 'bg-gradient-to-r from-ps-blue/80 to-blue-400/80'
                                    }`}
                                    style={{
                                        width: visible ? `${pct}%` : '4%',
                                        transitionDelay: `${idx * 90}ms`,
                                    }}
                                />
                            </div>
                        </div>
                    );
                })}
            </div>
        </figure>
    );
};

// 2. 에디션 가격 역전 모션 비교 (edition-vs)
const EditionVsWidget = ({ title, subtitle, items = [] }) => {
    const [ref, visible] = useReveal();

    return (
        <figure
            ref={ref}
            className="my-7 rounded-3xl bg-surface/95 border border-divider-strong p-5 sm:p-6 shadow-md overflow-hidden relative"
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
                        <div key={item.name} className="p-3.5 sm:p-4 rounded-2xl bg-base/80 border border-divider space-y-2.5">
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
            className="my-7 rounded-3xl bg-surface/95 border border-divider-strong p-5 sm:p-6 shadow-md overflow-hidden"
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
                            className={`p-4 rounded-2xl bg-base/80 border space-y-3 ${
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
const DEFENSE_TIERS = [
    { key: 'S', label: 'S급 철벽', range: '0%', color: 'from-slate-400 to-slate-200', badge: 'text-slate-700 dark:text-slate-200 border-slate-400/40 bg-slate-500/10' },
    { key: 'A', label: 'A급 방패', range: '~25%', color: 'from-amber-500 to-yellow-300', badge: 'text-amber-700 dark:text-amber-300 border-amber-500/40 bg-amber-500/10' },
    { key: 'B', label: 'B급 일반', range: '26~40%', color: 'from-ps-blue to-cyan-400', badge: 'text-ps-blue border-ps-blue/40 bg-ps-blue/10' },
    { key: 'C', label: 'C급 솜방패', range: '41~59%', color: 'from-orange-500 to-amber-400', badge: 'text-orange-600 dark:text-orange-400 border-orange-500/40 bg-orange-500/10' },
    { key: 'D', label: 'D급 낙하산', range: '60%+', color: 'from-red-500 to-rose-400', badge: 'text-red-500 border-red-500/40 bg-red-500/10' },
];

const DefenseSpectrumWidget = ({ title, subtitle, highlight = '', examples = [] }) => {
    const [ref, visible] = useReveal();

    return (
        <figure
            ref={ref}
            className="my-7 rounded-3xl bg-surface/95 border border-divider-strong p-5 sm:p-6 shadow-md overflow-hidden"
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
                                        ? 'bg-base/80 border-divider'
                                        : 'bg-base/40 border-divider/50 opacity-45'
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
                            <div key={ex.name} className="p-3 rounded-xl bg-base/80 border border-divider space-y-1">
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
            className="my-7 rounded-3xl bg-surface/95 border border-divider-strong p-5 sm:p-6 shadow-md overflow-hidden"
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
                        <div key={item.tier} className="p-3.5 sm:p-4 rounded-2xl bg-base/80 border border-divider space-y-2">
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

const NoteVisualWidget = ({ widgetType, payload }) => {
    if (!payload) return null;

    switch (widgetType) {
        case 'price-steps':
            return <PriceStepsWidget {...payload} />;
        case 'edition-vs':
            return <EditionVsWidget {...payload} />;
        case 'score-gap':
            return <ScoreGapWidget {...payload} />;
        case 'defense-spectrum':
            return <DefenseSpectrumWidget {...payload} />;
        case 'plus-monthly':
            return <PlusMonthlyWidget {...payload} />;
        default:
            return null;
    }
};

export default NoteVisualWidget;
