import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronRight, Circle, Gamepad2, Square, Triangle, X } from 'lucide-react';
import client from '../../api/client';
import PSGameImage from '../common/PSGameImage';
import { buildDetailPreview } from '../../utils/detailPreview';

function cleanTitle(title) {
    if (!title) return '';
    const langKeywords = ['한국어', '영어', '일본어', '중국어', '태국어', '독일어', '프랑스어', '스페인어'];
    const indices = langKeywords.map((k) => title.indexOf(k)).filter((i) => i !== -1);
    let cleaned = title;
    if (indices.length > 0) {
        const firstLangIdx = Math.min(...indices);
        const parenIdx = cleaned.lastIndexOf('(', firstLangIdx);
        if (parenIdx > 0) cleaned = cleaned.slice(0, parenIdx).trim();
    }
    return cleaned.replace(/\s+PS[45][™]?\s*(?:[&]\s*PS[45][™]?)?$/, '').trim();
}

function renderVerdictBadge(verdict) {
    switch (verdict) {
        case 'BUY_NOW':
            return (
                <span className="inline-flex items-center gap-1 text-[11px] font-black text-green-600 dark:text-green-400">
                    <Circle className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    역대 최저가
                </span>
            );
        case 'GOOD_OFFER':
            return (
                <span className="inline-flex items-center gap-1 text-[11px] font-black text-yellow-600 dark:text-yellow-400">
                    <Triangle className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    괜찮은 가격
                </span>
            );
        case 'WAIT':
            return (
                <span className="inline-flex items-center gap-1 text-[11px] font-black text-red-500">
                    <X className="w-3.5 h-3.5 stroke-[3px]" aria-hidden="true" />
                    대기 권장
                </span>
            );
        default:
            return (
                <span className="inline-flex items-center gap-1 text-[11px] font-black text-ps-blue">
                    <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    추적 중
                </span>
            );
    }
}

const NoteGameCards = ({ gameIds = [] }) => {
    const location = useLocation();
    const idsKey = Array.isArray(gameIds) ? gameIds.join(',') : '';
    const [result, setResult] = useState({ key: '', games: [] });

    useEffect(() => {
        if (!idsKey) return undefined;
        const targetIds = idsKey.split(',').map(Number).filter((id) => Number.isFinite(id) && id > 0);
        if (targetIds.length === 0) return undefined;

        let cancelled = false;

        Promise.allSettled(targetIds.map((id) => client.get(`/api/v1/games/${id}`)))
            .then((responses) => {
                if (cancelled) return;
                const loaded = responses
                    .filter((r) => r.status === 'fulfilled' && r.value?.data)
                    .map((r) => r.value.data);
                setResult({ key: idsKey, games: loaded });
            });

        return () => {
            cancelled = true;
        };
    }, [idsKey]);

    if (!idsKey) return null;

    const loading = result.key !== idsKey;
    const games = loading ? [] : result.games;

    if (!loading && games.length === 0) return null;

    return (
        <section className="pt-8 border-t border-divider space-y-4">
            <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-lg font-black text-primary">
                    <Gamepad2 className="w-5 h-5 text-ps-blue shrink-0" aria-hidden="true" />
                    이 노트에 언급된 게임 실시간 가격
                </h2>
                <span className="text-[11px] font-bold text-muted">현재 스토어 기준</span>
            </div>

            {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {gameIds.slice(0, 4).map((id) => (
                        <div key={id} className="h-24 rounded-2xl bg-surface border border-divider animate-pulse" />
                    ))}
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {games.map((game) => {
                        const score = game.mcMetaScore || game.igdbCriticScore;
                        const preview = buildDetailPreview({
                            id: game.id,
                            name: game.title,
                            imageUrl: game.imageUrl,
                            currentPrice: game.currentPrice,
                            originalPrice: game.originalPrice,
                            discountRate: game.discountRate,
                            priceVerdict: game.priceVerdict,
                            isPlusExclusive: game.isPlusExclusive,
                            saleEndDate: game.saleEndDate,
                            allTimeLowPrice: game.lowestPrice,
                        });

                        return (
                            <Link
                                key={game.id}
                                to={`/games/${game.id}`}
                                state={{ background: location, preview }}
                                className="group flex items-center gap-3.5 p-3 rounded-2xl bg-surface border border-divider hover:border-ps-blue/50 hover:bg-surface-hover transition-all active:scale-[0.99]"
                            >
                                <div className="relative w-16 h-20 rounded-xl overflow-hidden bg-base shrink-0 border border-divider">
                                    <PSGameImage
                                        src={game.imageUrl}
                                        alt={cleanTitle(game.title)}
                                        width={240}
                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    />
                                </div>

                                <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex items-center gap-2">
                                        {renderVerdictBadge(game.priceVerdict)}
                                        {score > 0 && (
                                            <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-base border border-divider text-secondary">
                                                MC {score}
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-sm font-black text-primary line-clamp-1 group-hover:text-ps-blue transition-colors break-keep">
                                        {cleanTitle(game.title)}
                                    </p>
                                    <div className="flex items-baseline gap-2 flex-wrap">
                                        <span className="text-sm font-black text-primary">
                                            {game.currentPrice > 0 ? `₩${game.currentPrice.toLocaleString()}` : '가격 확인'}
                                        </span>
                                        {game.discountRate > 0 && (
                                            <span className="text-[11px] font-black text-ps-blue bg-ps-blue/10 px-1.5 py-0.5 rounded">
                                                -{game.discountRate}%
                                            </span>
                                        )}
                                        {game.lowestPrice > 0 && (
                                            <span className="text-[11px] font-bold text-muted">
                                                최저 ₩{game.lowestPrice.toLocaleString()}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <ChevronRight className="w-4 h-4 text-muted group-hover:text-ps-blue group-hover:translate-x-0.5 transition-all shrink-0" aria-hidden="true" />
                            </Link>
                        );
                    })}
                </div>
            )}
        </section>
    );
};

export default NoteGameCards;
