import React from 'react';
import { Link } from 'react-router-dom';
import {
    Activity,
    ArrowRight,
    BookOpen,
    Circle,
    Database,
    Gamepad2,
    Mail,
    Shield,
    Siren,
    Square,
    Triangle,
    X as XIcon,
} from 'lucide-react';
import SEO from '../components/common/SEO';
import { ContactEmail } from '../components/legal/LegalPageLayout';

const CORE_FEATURES = [
    {
        Icon: Siren,
        title: '가격 신호등과 역대 최저가 비교',
        desc: '단순 할인율 숫자에 속지 않도록, 과거 수집 이력 중 최저가와 현재 판매가를 비교해 구매 적절성을 네 가지 신호등으로 안내합니다.',
        to: '/guide',
        linkText: '판단 기준 자세히 보기',
    },
    {
        Icon: Shield,
        title: '할인 방어력과 다음 세일 주기 추정',
        desc: '출시 이후 가장 깊었던 할인폭을 기준으로 S급 철벽부터 D급 낙하산까지 방어 등급을 분류하고, 과거 할인 간격으로 다음 예상 시기를 계산합니다.',
        to: '/games',
        linkText: '게임 가격 목록 보기',
    },
    {
        Icon: BookOpen,
        title: '시그널 노트: 데이터 기반 세일 브리핑',
        desc: '주요 PS Store 프로모션과 화제작을 대상으로 실제 가격 이력, 에디션 가격 역전 여부, 플레이타임 대비 비용을 정리한 분석 노트를 발행합니다.',
        to: '/notes',
        linkText: '시그널 노트 읽기',
    },
    {
        Icon: Activity,
        title: 'PS Plus 구독권 및 월간 게임 아카이브',
        desc: '에센셜, 스페셜, 프리미엄 구독권의 기간별 가격 변동 추이와 매달 제공되는 월간 게임 이력을 한곳에서 추적합니다.',
        to: '/ps-plus',
        linkText: 'PS Plus 요금제 비교',
    },
];

const AboutPage = () => (
    <div className="min-h-screen bg-base text-primary pt-20 sm:pt-24 pb-12 sm:pb-16 px-4 sm:px-6 lg:px-8 relative overflow-x-hidden transition-colors duration-500">
        <SEO
            title="서비스 소개"
            description="PS Tracker(ps-signal.com)의 운영 취지, PlayStation Store 가격 데이터 수집 방식, 시그널 노트 편집 원칙과 문의 방법을 안내합니다."
            url="https://ps-signal.com/about"
        />

        <div className="absolute top-20 right-10 pointer-events-none flex gap-8 rotate-12 scale-150 opacity-[0.02] dark:opacity-[0.03] text-primary">
            <Triangle className="w-40 h-40 stroke-[2px]" />
            <Circle className="w-40 h-40 stroke-[2px]" />
            <XIcon className="w-40 h-40 stroke-[2px]" />
            <Square className="w-40 h-40 stroke-[2px]" />
        </div>

        <div className="max-w-3xl mx-auto relative z-10 space-y-12 text-sm sm:text-[15px] leading-7 text-secondary break-keep">
            <header className="space-y-4">
                <p className="text-xs font-bold tracking-wider uppercase text-muted">About PS Tracker</p>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-primary">
                    할인율 숫자가 아니라, 과거 가격 기록으로 판단합니다
                </h1>
                <p>
                    <strong className="text-primary">PS Tracker (ps-signal.com)</strong>는 PlayStation Store(대한민국)에 등록된 PS4 및 PS5 게임의 가격 변동을 매일 기록하고 분석하는 독립 정보 서비스입니다.
                </p>
                <p>
                    스토어에 "50% 할인" 배지가 붙어 있어도, 석 달 전에 이미 65%까지 내려갔던 타이틀이라면 지금 구매하는 것이 손해일 수 있습니다. 반대로 평소 할인을 거의 하지 않던 타이틀이 25% 할인에 들어갔다면 지금이 드문 기회일 수 있습니다. PS Tracker는 이런 구매 타이밍 판단을 감이 아니라 <strong className="text-primary">축적된 가격 이력과 정량 지표</strong>로 돕기 위해 만들어졌습니다.
                </p>
            </header>

            <section className="space-y-4">
                <h2 className="flex items-center gap-2 text-lg sm:text-xl font-black text-primary">
                    <Gamepad2 className="w-5 h-5 text-ps-blue shrink-0" aria-hidden="true" />
                    무엇을 제공하나요
                </h2>
                <div className="grid gap-4 sm:grid-cols-2">
                    {CORE_FEATURES.map(({ Icon, title, desc, to, linkText }) => (
                        <article key={title} className="p-5 rounded-2xl bg-surface border border-divider flex flex-col justify-between gap-4">
                            <div className="space-y-2">
                                <div className="flex items-center gap-2 text-primary font-black">
                                    <Icon className="w-4 h-4 text-ps-blue shrink-0" aria-hidden="true" />
                                    <h3 className="text-base font-black">{title}</h3>
                                </div>
                                <p className="text-sm leading-6 text-secondary">{desc}</p>
                            </div>
                            <Link to={to} className="inline-flex items-center gap-1 text-xs font-bold text-ps-blue hover:underline">
                                {linkText} <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                            </Link>
                        </article>
                    ))}
                </div>
            </section>

            <section className="space-y-4">
                <h2 className="flex items-center gap-2 text-lg sm:text-xl font-black text-primary">
                    <Database className="w-5 h-5 text-ps-blue shrink-0" aria-hidden="true" />
                    데이터 수집 및 콘텐츠 작성 원칙
                </h2>
                <ul className="list-disc pl-5 space-y-2">
                    <li>
                        <strong className="text-primary">일일 가격 추적:</strong> 매일 PlayStation Store(한국) 공개 스토어 가격을 수집하며, 가격이 실제로 변동된 시점만 이력으로 저장합니다.
                    </li>
                    <li>
                        <strong className="text-primary">외부 지표 결합:</strong> 게임 완성도와 볼륨을 함께 판단할 수 있도록 Metacritic(미집계 시 IGDB) 평점과 HowLongToBeat 플레이타임 지표를 함께 제공합니다.
                    </li>
                    <li>
                        <strong className="text-primary">데이터 기반 편집:</strong> 시그널 노트의 세일 브리핑과 구매 분석 글은 모두 서비스 데이터베이스에 실제로 축적된 가격 이력, 방어 등급, 에디션 구성 차액을 근거로 작성합니다.
                    </li>
                    <li>
                        <strong className="text-primary">독립 운영 고지:</strong> PS Tracker는 Sony Interactive Entertainment Inc.(SIE)와 제휴하거나 승인받지 않은 독립 프로젝트이며, 결제 전 최종 가격과 혜택은 반드시 공식 PlayStation Store에서 확인해 주세요.
                    </li>
                </ul>
            </section>

            <section className="space-y-4">
                <h2 className="flex items-center gap-2 text-lg sm:text-xl font-black text-primary">
                    <Mail className="w-5 h-5 text-ps-blue shrink-0" aria-hidden="true" />
                    문의 및 오류 제보
                </h2>
                <div className="p-5 rounded-2xl bg-surface border border-divider space-y-2">
                    <p>
                        가격 정보 오차 제보, 누락된 게임 등록 요청, 서비스 개선 제안, 개인정보 및 저작권 관련 문의는 아래 이메일로 보내주시면 확인 후 답변드립니다.
                    </p>
                    <p className="pt-1">
                        <strong className="text-primary">운영팀 이메일:</strong> <ContactEmail />
                    </p>
                    <p className="text-xs text-muted pt-1">
                        관련 정책은 <Link to="/terms" className="font-bold text-ps-blue underline underline-offset-2">이용약관</Link> 및{' '}
                        <Link to="/privacy" className="font-bold text-ps-blue underline underline-offset-2">개인정보처리방침</Link>에서 확인하실 수 있습니다.
                    </p>
                </div>
            </section>
        </div>
    </div>
);

export default AboutPage;
