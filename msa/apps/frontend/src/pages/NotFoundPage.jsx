import React from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Circle, Gamepad2, Plus, Square, Triangle, X as XIcon } from 'lucide-react';
import SEO from '../components/common/SEO';

const NotFoundPage = () => (
    <div className="min-h-screen bg-base text-primary pt-24 pb-16 px-4 sm:px-6 lg:px-8 relative overflow-x-hidden flex items-center justify-center transition-colors duration-500">
        <SEO
            title="페이지를 찾을 수 없습니다"
            description="요청하신 페이지가 존재하지 않거나 주소가 변경되었습니다."
            noindex
        />

        <div className="absolute top-20 right-10 pointer-events-none flex gap-8 rotate-12 scale-150 opacity-[0.02] dark:opacity-[0.03] text-primary">
            <Triangle className="w-40 h-40 stroke-[2px]" />
            <Circle className="w-40 h-40 stroke-[2px]" />
            <XIcon className="w-40 h-40 stroke-[2px]" />
            <Square className="w-40 h-40 stroke-[2px]" />
        </div>

        <div className="max-w-md w-full text-center relative z-10 space-y-6 break-keep">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-surface border border-divider text-ps-blue shadow-sm">
                <Gamepad2 className="w-8 h-8" aria-hidden="true" />
            </div>

            <div className="space-y-2">
                <p className="text-xs font-black tracking-widest uppercase text-muted">404 Not Found</p>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-primary">
                    페이지를 찾을 수 없습니다
                </h1>
                <p className="text-sm text-secondary leading-relaxed">
                    주소가 잘못 입력되었거나 삭제된 페이지입니다. 아래 메뉴에서 원하시는 게임 가격이나 분석 노트를 확인해 보세요.
                </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
                <Link
                    to="/games"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-ps-blue text-white font-bold text-sm hover:bg-blue-600 active:scale-95 transition-all"
                >
                    <Gamepad2 className="w-4 h-4" aria-hidden="true" />
                    게임 목록 보기
                </Link>
                <Link
                    to="/notes"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-surface border border-divider text-primary font-bold text-sm hover:bg-surface-hover active:scale-95 transition-all"
                >
                    <BookOpen className="w-4 h-4" aria-hidden="true" />
                    시그널 노트
                </Link>
                <Link
                    to="/ps-plus"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-surface border border-divider text-primary font-bold text-sm hover:bg-surface-hover active:scale-95 transition-all"
                >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    PS Plus 비교
                </Link>
            </div>
        </div>
    </div>
);

export default NotFoundPage;
