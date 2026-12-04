import React, {useEffect, useRef, useState} from 'react';
import {Link, useLocation} from 'react-router-dom';
import {useTransitionNavigate} from '../hooks/useTransitionNavigate';

import {
    Activity,
    AlertTriangle,
    Bell,
    BellOff,
    BookOpen,
    CheckCheck,
    Flame,
    Gamepad2,
    Heart,
    HelpCircle,
    LogOut,
    Megaphone,
    Menu,
    Moon,
    Plus,
    CalendarDays,
    Settings,
    Shield,
    Sparkles,
    Sun,
    Trophy,
    UserCircle,
    X
} from 'lucide-react';
import toast from 'react-hot-toast';
import client from '../api/client';
import GuideModal from './GuideModal';
import NoticeModal from './NoticeModal';
import {useAuth} from '../contexts/AuthContext';
import { clearStorageOnLogout } from '../utils/logoutStorage';

const NOTICE_CHECK_CACHE_KEY = 'ps_notice_check_cache';
const NOTICE_CHECK_TTL_MS = 10 * 60 * 1000; // 10분 세션 쿨다운

const Navbar = () => {
    const navigate = useTransitionNavigate();
    const location = useLocation();
    const notiRef = useRef(null);
    const mobileMenuRef = useRef(null);
    const { isAuthenticated, openLoginModal, user } = useAuth();
    const isAdmin = isAuthenticated && user?.role === 'ROLE_ADMIN';

    const [isGuideOpen, setIsGuideOpen] = useState(false);
    const [isNoticeOpen, setIsNoticeOpen] = useState(false);
    const [isNotiOpen, setIsNotiOpen] = useState(false);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [unreadCount, setUnreadCount] = useState(0);
    const [activeTab, setActiveTab] = useState('unread');
    const [unreadNotis, setUnreadNotis] = useState([]);
    const [allNotis, setAllNotis] = useState([]);
    const [allPage, setAllPage] = useState(0);
    const [allHasNext, setAllHasNext] = useState(false);
    const [isNotiLoading, setIsNotiLoading] = useState(false);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [hasNewNotice, setHasNewNotice] = useState(false);
    const [isNavVisible, setIsNavVisible] = useState(true);
    const lastScrollYRef = useRef(0);
    const toggleNotificationRef = useRef(null);

    const [isLightMode, setIsLightMode] = useState(() => localStorage.getItem('ps-theme') === 'ps5');

    useEffect(() => {
        // 로그인하지 않은 유저에게는 알림 설정을 묻지 않음
        if (!isAuthenticated) return;

        let cancelled = false;

        const initNotificationToast = async () => {
            try {
                // FCM 지원 여부 체크 (청크 로드 실패·미지원 환경에서는 알림 유도 토스트만 생략)
                const { isSupported } = await import('../utils/fcm');
                const supported = await isSupported();

                if (cancelled || !supported || !('Notification' in window)) return;

                let hasSkipped = false;
                try {
                    hasSkipped = Boolean(sessionStorage.getItem('skipNotification'));
                } catch { /* 스토리지 접근 제한 환경 무시 */ }

                if (Notification.permission === 'default' && !hasSkipped) {
                    toast((t) => (
                        <div className="flex flex-col gap-3 min-w-[250px] bg-base p-4 rounded-xl border border-divider shadow-xl">
                            <div className="flex flex-col">
                                <span className="font-bold text-sm text-primary">찜한 게임 할인 알림 받기</span>
                                <span className="text-xs text-secondary mt-1">가격이 떨어지면 가장 먼저 알려드릴까요?</span>
                            </div>
                            <div className="flex gap-2">
                                <button className="bg-ps-blue text-white px-3 py-2 rounded-lg text-xs font-bold shadow-md flex-1 hover:bg-blue-600 transition-colors" onClick={async () => {
                                    toast.dismiss(t.id);
                                    try {
                                        const { requestFcmToken } = await import('../utils/fcm');
                                        await requestFcmToken();
                                        if ('Notification' in window && Notification.permission === 'granted') {
                                            toast.success('알림 설정 완료!');
                                        } else {
                                            toast.error('알림 차단됨');
                                        }
                                    } catch {
                                        toast.error('알림 설정을 불러오지 못했습니다. 새로고침 후 다시 시도해주세요.');
                                    }
                                }}>
                                    네, 받을래요!
                                </button>
                                <button className="bg-surface hover:bg-surface-hover border border-divider text-secondary px-3 py-2 rounded-lg text-xs font-bold flex-1 transition-colors" onClick={() => {
                                    toast.dismiss(t.id);
                                    try {
                                        sessionStorage.setItem('skipNotification', 'true');
                                    } catch { /* 스토리지 접근 제한 환경 무시 */ }
                                }}>
                                    나중에
                                </button>
                            </div>
                        </div>
                    ), {
                        id: 'fcm-permission-toast',
                        duration: 10000,
                        style: { background: 'transparent', boxShadow: 'none', padding: 0 }
                    });
                }
            } catch {
                // 미지원 브라우저·네트워크/배포 전환으로 인한 청크 로드 실패 시 알림 유도 토스트만 생략
            }
        };
        initNotificationToast();

        return () => {
            cancelled = true;
        };
    }, [isAuthenticated]);

    useEffect(() => {
        if (isLightMode) {
            document.documentElement.setAttribute('data-theme', 'ps5');
            document.documentElement.classList.remove('dark');
            localStorage.setItem('ps-theme', 'ps5');
        } else {
            document.documentElement.removeAttribute('data-theme');
            document.documentElement.classList.add('dark');
            localStorage.setItem('ps-theme', 'ps4');
        }
    }, [isLightMode]);

    useEffect(() => {
        toggleNotificationRef.current = toggleNotification;
    });

    useEffect(() => {
        const applyLatestNoticeId = (latestId) => {
            if (!latestId) return;
            try {
                const lastViewedId = localStorage.getItem('ps_last_notice_id');
                if (!lastViewedId || latestId > parseInt(lastViewedId, 10)) {
                    setHasNewNotice(true);
                }
            } catch { /* 스토리지 접근 제한 환경 무시 */ }
        };

        const checkNewNotice = async () => {
            // 같은 세션 내 10분 이내 재진입·새로고침 시 캐시된 최신 ID로 판별해 중복 호출 생략
            try {
                const cachedRaw = sessionStorage.getItem(NOTICE_CHECK_CACHE_KEY);
                if (cachedRaw) {
                    const cached = JSON.parse(cachedRaw);
                    if (cached?.checkedAt && (Date.now() - cached.checkedAt) < NOTICE_CHECK_TTL_MS) {
                        applyLatestNoticeId(cached.latestId);
                        return;
                    }
                }
            } catch { /* 스토리지 접근 제한·파싱 실패 시 API 조회로 폴백 */ }

            try {
                const res = await client.get('/api/v1/notices', { params: { page: 0, size: 1 } });
                const latestId = res.data?.content?.[0]?.id ?? null;
                try {
                    sessionStorage.setItem(
                        NOTICE_CHECK_CACHE_KEY,
                        JSON.stringify({ checkedAt: Date.now(), latestId })
                    );
                } catch { /* 스토리지 접근 제한 환경 무시 */ }
                applyLatestNoticeId(latestId);
            } catch (err) { console.error("공지사항 체크 실패", err); }
        };

        checkNewNotice();
    }, []);

    useEffect(() => {
        const handleScroll = () => {
            const currentScrollY = window.scrollY;
            if (currentScrollY > lastScrollYRef.current && currentScrollY > 50) {
                setIsNavVisible(false); setIsNotiOpen(false); setIsMobileMenuOpen(false);
            } else { setIsNavVisible(true); }
            lastScrollYRef.current = currentScrollY;
        };
        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    useEffect(() => {
        setIsNotiOpen(false);
        if (isAuthenticated) fetchUnreadCount();

        const handleRealtimeMessage = (event) => {
            const payload = event.detail || {};
            const title = payload.notification?.title || payload.title || payload.data?.title || '새로운 알림';
            const body = payload.notification?.body || payload.body || payload.data?.body || '';
            const pushGameId = payload.data?.gameId || payload.gameId;
            const pushUrl = payload.data?.url || payload.fcmOptions?.link;

            const toastStyle = "w-[340px] sm:w-[380px] max-w-[90vw] mx-auto bg-base shadow-2xl rounded-2xl pointer-events-auto flex flex-col gap-2 p-4 transition-all hover:bg-surface cursor-pointer border";

            if (title.includes('[공지]')) {
                setHasNewNotice(true);
                try { sessionStorage.removeItem(NOTICE_CHECK_CACHE_KEY); } catch { /* 무시 */ }
                toast.custom((t) => (
                    <div className={`${toastStyle} border-blue-600 dark:border-blue-500/50 ${t.visible ? 'animate-fadeIn' : 'animate-fadeOut'}`}
                         onClick={() => { toast.dismiss(t.id); setIsNoticeOpen(true); setHasNewNotice(false); }}>
                        <span className="font-black text-sm sm:text-base text-blue-600 dark:text-blue-500 flex items-center gap-2">
                            <Megaphone className="w-5 h-5"/> {title}
                        </span>
                        <span className="text-xs sm:text-sm text-secondary line-clamp-2 leading-relaxed pl-7">{body}</span>
                    </div>
                ), { duration: 5000, position: 'top-center' });
            } else {
                if (isAuthenticated) fetchUnreadCount();
                toast.custom((t) => (
                    <div className={`${toastStyle} border-green-600 dark:border-green-500/50 ${t.visible ? 'animate-fadeIn' : 'animate-fadeOut'}`}
                         onClick={() => {
                             toast.dismiss(t.id);
                             if (pushGameId) {
                                 const currentBackground = location.state?.background || location;
                                 navigate(`/games/${pushGameId}`, { state: { background: currentBackground } });
                                 return;
                             }
                             if (pushUrl) {
                                 try {
                                     const parsed = new URL(pushUrl, window.location.origin);
                                     if (parsed.origin === window.location.origin) {
                                         navigate(`${parsed.pathname}${parsed.search}${parsed.hash}`);
                                         return;
                                     }
                                 } catch { /* 잘못된 URL은 아래 알림창 폴백 */ }
                             }
                             toggleNotificationRef.current?.();
                         }}>
                        <span className="font-black text-sm sm:text-base text-green-600 dark:text-green-500 flex items-center gap-2">
                            <Bell className="w-5 h-5"/> {title}
                        </span>
                        <span className="text-xs sm:text-sm text-secondary line-clamp-2 leading-relaxed pl-7">{body}</span>
                    </div>
                ), { duration: 5000, position: 'top-center' });
            }
        };

        window.addEventListener('PS_NOTIFICATION_RECEIVED', handleRealtimeMessage);
        return () => window.removeEventListener('PS_NOTIFICATION_RECEIVED', handleRealtimeMessage);
    }, [location.pathname, location.state, isAuthenticated]);

    useEffect(() => {
        function handleClickOutside(event) {
            if (notiRef.current && !notiRef.current.contains(event.target)) setIsNotiOpen(false);
            if (mobileMenuRef.current && !mobileMenuRef.current.contains(event.target)) setIsMobileMenuOpen(false);
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const scrollToTop = () => window.scrollTo(0, 0);
    const handleMobileNavClick = () => {
        setIsMobileMenuOpen(false);
        window.scrollTo(0, 0);
    };
    const fetchUnreadCount = async () => {
        try {
            const res = await client.get('/api/notifications/unread-count');
            setUnreadCount(Math.max(0, Number(res.data) || 0));
        } catch (err) { console.error("알림 카운트 조회 실패", err); }
    };

    const fetchUnreadNotifications = async () => {
        setIsNotiLoading(true);
        try {
            const res = await client.get('/api/notifications?filter=unread');
            const content = res.data.content ?? [];
            setUnreadNotis(content);
            return content.length;
        } catch {
            toast.error("알림을 불러오지 못했습니다.");
            return 0;
        } finally {
            setIsNotiLoading(false);
        }
    };

    const fetchAllNotifications = async (page = 0, append = false) => {
        if (append) setIsLoadingMore(true);
        else setIsNotiLoading(true);
        try {
            const res = await client.get(`/api/notifications?filter=all&page=${page}&size=20`);
            const content = res.data.content ?? [];
            const hasNext = res.data.hasNext ?? false;
            setAllNotis(prev => append ? [...prev, ...content] : content);
            setAllPage(page);
            setAllHasNext(hasNext);
        } catch {
            toast.error("알림을 불러오지 못했습니다.");
        } finally {
            if (append) setIsLoadingMore(false);
            else setIsNotiLoading(false);
        }
    };

    const toggleNotification = async () => {
        if (isNotiOpen) { setIsNotiOpen(false); return; }
        setActiveTab('unread');
        setAllNotis([]);
        setAllPage(0);
        setAllHasNext(false);
        setIsNotiOpen(true);
        const count = await fetchUnreadNotifications();
        if (count === 0) {
            setActiveTab('all');
            await fetchAllNotifications(0);
        }
    };

    const handleTabChange = async (tab) => {
        if (activeTab === tab) return;
        setActiveTab(tab);
        if (tab === 'all' && allNotis.length === 0) {
            await fetchAllNotifications(0);
        }
    };

    const handleMarkAllAsRead = async () => {
        if (unreadCount === 0) return;
        const prevUnreadNotis = unreadNotis;
        const prevAllNotis = allNotis;
        const prevCount = unreadCount;
        setUnreadNotis([]);
        setAllNotis(prev => prev.map(n => ({ ...n, isRead: true })));
        setUnreadCount(0);
        try {
            await client.patch('/api/notifications/read-all');
        } catch {
            setUnreadNotis(prevUnreadNotis);
            setAllNotis(prevAllNotis);
            setUnreadCount(prevCount);
            toast.error("전체 읽음 처리에 실패했습니다.");
        }
    };

    const handleNotificationClick = (notiId, gameId, isRead) => {
        if (!isRead) {
            setUnreadNotis(prev => prev.filter(n => n.id !== notiId));
            setAllNotis(prev => prev.map(n => n.id === notiId ? { ...n, isRead: true } : n));
            setUnreadCount(prev => Math.max(0, prev - 1));
            client.patch(`/api/notifications/${notiId}/read`).catch(err =>
                console.error("알림 읽음 처리 실패", err)
            );
        }
        setIsNotiOpen(false);
        if (gameId) {
            const currentBackground = location.state?.background || location;
            navigate(`/games/${gameId}`, { state: { background: currentBackground } });
        }
    };

    const handleLogout = () => {
        toast((t) => (
            <div className="flex flex-col gap-4 min-w-[280px] bg-base border border-divider text-primary p-4 shadow-2xl rounded-2xl">
                <div className="flex items-center gap-3">
                    <div className="bg-red-500/10 p-2 rounded-lg"><AlertTriangle className="w-5 h-5 text-red-500" /></div>
                    <div className="flex flex-col"><span className="font-bold text-sm text-primary">로그아웃 하시겠습니까?</span><span className="text-[11px] text-secondary">안전하게 종료합니다.</span></div>
                </div>
                <div className="flex gap-2">
                    <button onClick={async () => { toast.dismiss(t.id); try { await client.post('/api/v1/auth/logout'); } finally { clearStorageOnLogout(); window.location.href = '/'; } }} className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2.5 rounded-xl text-xs font-bold transition-all shadow-lg">네, 로그아웃</button>
                    <button onClick={() => toast.dismiss(t.id)} className="flex-1 bg-base hover:bg-surface-hover text-secondary hover:text-primary py-2.5 rounded-xl text-xs font-bold transition-colors border border-divider">취소</button>
                </div>
            </div>
        ), { duration: 5000, position: 'top-center' });
    };

    return (
        <>
            <nav
                className={`fixed top-0 w-full z-50 bg-glass backdrop-blur-md border-b border-divider transition-transform duration-300 ease-in-out ${isNavVisible ? 'translate-y-0' : '-translate-y-full'}`}
                style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
            >
            <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">

                <div className="flex items-center gap-2 md:gap-3 min-w-0">
                    {/* 로고 */}
                    <Link
                        to="/"
                        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                        className="flex items-center gap-1.5 sm:gap-2 cursor-pointer group shrink-0 whitespace-nowrap"
                    >
                        <div className="bg-ps-blue p-1.5 rounded-lg transition-transform duration-300 md:group-hover:rotate-12 active:scale-95 active:rotate-12 shadow-[0_0_10px_rgba(0,112,209,0.5)]">
                            <Gamepad2 className="w-4 h-4 sm:w-5 sm:h-5 md:w-5 md:h-5 text-white" />
                        </div>
                        <span className="text-[15px] sm:text-lg font-black tracking-tighter italic bg-clip-text text-transparent bg-gradient-to-r from-primary to-secondary">
                                PS <span className="text-ps-blue">Tracker</span>
                            </span>
                    </Link>

                    {/* 데스크톱 메뉴 (max-w-7xl 1280px 내 6개 메뉴 + 우측 유틸리티 여유 폭 확보) */}
                    <div className="hidden xl:flex items-center gap-0.5 shrink-0">
                        <Link to="/games" onClick={scrollToTop} className={`whitespace-nowrap shrink-0 px-2 py-1.5 rounded-lg font-bold text-[13px] transition-colors flex items-center gap-1 ${location.pathname === '/games' || location.pathname === '/' ? 'text-primary bg-surface-hover border border-divider shadow-sm' : 'text-secondary hover:text-primary hover:bg-surface-hover'}`}>
                            <Gamepad2 className="w-3.5 h-3.5 shrink-0" /> 게임 목록
                        </Link>
                        <Link to="/curation" onClick={scrollToTop} className={`whitespace-nowrap shrink-0 px-2 py-1.5 rounded-lg font-bold text-[13px] transition-colors flex items-center gap-1 ${location.pathname.includes('/curation') ? 'text-amber-700 dark:text-amber-400 bg-amber-500/10 shadow-[0_0_10px_rgba(245,158,11,0.2)]' : 'text-secondary hover:text-primary hover:bg-surface-hover'}`}>
                            <Flame className="w-3.5 h-3.5 shrink-0" /> 큐레이션
                        </Link>
                        <Link to="/notes" onClick={scrollToTop} className={`whitespace-nowrap shrink-0 px-2 py-1.5 rounded-lg font-bold text-[13px] transition-colors flex items-center gap-1 ${location.pathname.startsWith('/notes') ? 'text-ps-blue bg-ps-blue/10 border border-ps-blue/25 shadow-sm' : 'text-secondary hover:text-primary hover:bg-surface-hover'}`}>
                            <BookOpen className="w-3.5 h-3.5 shrink-0" /> 시그널 노트
                        </Link>
                        <Link to="/discover" onClick={scrollToTop} className={`whitespace-nowrap shrink-0 px-2 py-1.5 rounded-lg font-bold text-[13px] transition-colors flex items-center gap-1 ${location.pathname.includes('/discover') ? 'text-blue-700 dark:text-blue-500 bg-blue-500/10 shadow-[0_0_10px_rgba(59,130,246,0.2)]' : 'text-secondary hover:text-primary hover:bg-surface-hover'}`}>
                            <Sparkles className="w-3.5 h-3.5 shrink-0" /> 신작 수집소
                        </Link>
                        <Link to="/insights" onClick={scrollToTop} className={`whitespace-nowrap shrink-0 px-2 py-1.5 rounded-lg font-bold text-[13px] transition-colors flex items-center gap-1 ${location.pathname.includes('/insights') ? 'text-purple-700 dark:text-purple-500 bg-purple-500/10 shadow-[0_0_10px_rgba(168,85,247,0.2)]' : 'text-secondary hover:text-primary hover:bg-surface-hover'}`}>
                            <Activity className="w-3.5 h-3.5 shrink-0" /> 통계 인사이트
                        </Link>
                        <Link to="/arcade" onClick={scrollToTop} className={`whitespace-nowrap shrink-0 px-2 py-1.5 rounded-lg font-bold text-[13px] transition-colors flex items-center gap-1 ${location.pathname.includes('/arcade') ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 shadow-[0_0_10px_rgba(16,185,129,0.2)]' : 'text-secondary hover:text-primary hover:bg-surface-hover'}`}>
                            <Trophy className="w-3.5 h-3.5 text-emerald-500 shrink-0" /> 미니게임
                        </Link>
                    </div>
                </div>

                {/* 우측 유틸리티 영역 */}
                <div className="flex items-center gap-0.5 sm:gap-1.5 xl:gap-0.5 shrink-0">

                    <Link
                        to="/ps-plus"
                        onClick={scrollToTop}
                        className={`hidden xl:flex relative p-1.5 rounded-full transition-colors group ${
                            location.pathname.includes('/ps-plus')
                                ? 'text-yellow-600 dark:text-yellow-500 bg-yellow-500/10'
                                : 'text-secondary hover:text-yellow-600 dark:hover:text-yellow-500 hover:bg-yellow-500/10'
                        }`}
                        title="PS Plus 구독권 가격"
                        aria-label="PS Plus 구독권 가격"
                    >
                        <Plus className="w-5 h-5 transition-transform group-active:scale-95" strokeWidth={2.5} />
                    </Link>

                    <Link
                        to="/monthly-games"
                        onClick={scrollToTop}
                        className={`hidden xl:flex relative p-1.5 rounded-full transition-colors group ${
                            location.pathname.includes('/monthly-games')
                                ? 'text-yellow-600 dark:text-yellow-500 bg-yellow-500/10'
                                : 'text-secondary hover:text-yellow-600 dark:hover:text-yellow-500 hover:bg-yellow-500/10'
                        }`}
                        title="PS Plus 월간 게임 아카이브"
                        aria-label="PS Plus 월간 게임 아카이브"
                    >
                        <CalendarDays className="w-5 h-5 transition-transform group-active:scale-95" />
                    </Link>

                    <div className="hidden xl:block w-[1px] h-4 bg-divider mx-1"></div>

                    <button onClick={() => setIsLightMode(!isLightMode)} className="text-secondary hover:text-primary transition-colors p-1.5 sm:p-2 xl:p-1.5 rounded-full hover:bg-surface-hover" title="테마 변경">
                        {isLightMode ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
                    </button>

                    <Link to="/terms" onClick={scrollToTop} className="hidden xl:block text-secondary hover:text-primary transition-colors p-1.5 rounded-full hover:bg-surface-hover" title="이용약관 및 개인정보처리방침" aria-label="이용약관 및 개인정보처리방침"><Shield className="w-5 h-5" /></Link>
                    <button onClick={() => setIsGuideOpen(true)} aria-label="초보자 가이드" title="초보자 가이드" className="hidden xl:block text-secondary hover:text-primary transition-colors p-1.5 rounded-full hover:bg-surface-hover"><HelpCircle className="w-5 h-5" /></button>

                    <button onClick={() => { setIsNoticeOpen(true); setHasNewNotice(false); }} aria-label="공지사항" title="공지사항" className="relative p-1.5 sm:p-2 xl:p-1.5 text-secondary transition-colors group md:hover:text-blue-600 active:text-blue-600 dark:md:hover:text-blue-500 dark:active:text-blue-500 hover:bg-surface-hover rounded-full">
                        <Megaphone className="w-5 h-5 transition-transform md:group-hover:scale-110 active:scale-95" />
                        {hasNewNotice && (
                            <>
                                <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-blue-600 dark:bg-blue-500 rounded-full animate-ping"></span>
                                <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-blue-600 dark:bg-blue-500 rounded-full border-2 border-base"></span>
                            </>
                        )}
                    </button>

                    {isAuthenticated ? (
                        <>
                        <div className="relative" ref={notiRef}>
                            {/* 벨 아이콘 + 숫자 뱃지 */}
                            <button onClick={toggleNotification} className="relative text-secondary transition-colors p-1.5 sm:p-2 xl:p-1.5 rounded-full md:hover:text-primary md:hover:bg-surface-hover active:bg-surface-hover">
                                <Bell className="w-5 h-5" />
                                {unreadCount > 0 && (
                                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] bg-red-500 text-white text-[10px] font-black rounded-full flex items-center justify-center px-1 border-2 border-base leading-none">
                                        {unreadCount > 9 ? '9+' : unreadCount}
                                    </span>
                                )}
                            </button>

                            {isNotiOpen && (
                                <div className="fixed sm:absolute top-[calc(72px+env(safe-area-inset-top,0px))] sm:top-full right-4 sm:right-0 left-4 sm:left-auto sm:mt-2 sm:w-80 md:w-96 bg-base border border-divider rounded-xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 z-[100] origin-top-right">

                                    {/* 헤더: 탭 + 액션 버튼 */}
                                    <div className="flex items-center justify-between px-3 py-2.5 border-b border-divider bg-surface/50">
                                        <div className="flex items-center gap-0.5 bg-surface rounded-lg p-0.5">
                                            <button
                                                onClick={() => handleTabChange('unread')}
                                                className={`px-3 py-1 rounded-md text-xs font-bold transition-all ${activeTab === 'unread' ? 'bg-base text-primary shadow-sm' : 'text-secondary hover:text-primary'}`}
                                            >
                                                안읽음{unreadCount > 0 && <span className="ml-1.5 text-ps-blue">{unreadCount > 9 ? '9+' : unreadCount}</span>}
                                            </button>
                                            <button
                                                onClick={() => handleTabChange('all')}
                                                className={`px-3 py-1 rounded-md text-xs font-bold transition-all ${activeTab === 'all' ? 'bg-base text-primary shadow-sm' : 'text-secondary hover:text-primary'}`}
                                            >
                                                전체
                                            </button>
                                        </div>
                                        <div className="flex items-center gap-0.5">
                                            <button
                                                onClick={handleMarkAllAsRead}
                                                disabled={unreadCount === 0}
                                                title="전체 읽음"
                                                className={`p-1.5 rounded-lg transition-colors ${unreadCount > 0 ? 'text-secondary hover:text-ps-blue hover:bg-blue-500/10' : 'text-muted opacity-40 cursor-not-allowed'}`}
                                            >
                                                <CheckCheck className="w-4 h-4" />
                                            </button>
                                            <button onClick={() => setIsNotiOpen(false)} className="p-1.5 hover:bg-surface-hover rounded-lg transition-colors">
                                                <X className="w-4 h-4 text-secondary" />
                                            </button>
                                        </div>
                                    </div>

                                    {/* 알림 목록 */}
                                    <ul className="max-h-[60vh] sm:max-h-[380px] overflow-y-auto custom-scrollbar">
                                        {isNotiLoading ? (
                                            [...Array(3)].map((_, i) => (
                                                <li key={i} className="px-4 py-3.5 border-b border-divider animate-pulse">
                                                    <div className="h-3.5 bg-surface rounded-md w-2/3 mb-2.5" />
                                                    <div className="h-3 bg-surface rounded-md w-full mb-1.5" />
                                                    <div className="h-3 bg-surface rounded-md w-1/2" />
                                                </li>
                                            ))
                                        ) : activeTab === 'unread' ? (
                                            unreadNotis.length === 0 ? (
                                                <li className="py-12 text-center flex flex-col items-center gap-3 text-muted">
                                                    <BellOff className="w-8 h-8 opacity-50" />
                                                    <span className="text-xs font-bold">새로운 알림이 없습니다.</span>
                                                </li>
                                            ) : unreadNotis.map(noti => (
                                                <li
                                                    key={noti.id}
                                                    onClick={() => handleNotificationClick(noti.id, noti.gameId, noti.isRead)}
                                                    className="px-4 py-3 border-b border-divider cursor-pointer bg-blue-500/10 hover:bg-blue-500/20 active:bg-blue-500/5 transition-colors"
                                                >
                                                    <div className="flex justify-between items-start mb-1">
                                                        <span className="text-sm font-bold text-blue-600 dark:text-blue-500 line-clamp-1 pr-2">{noti.title}</span>
                                                        <span className="h-1.5 w-1.5 rounded-full bg-ps-blue mt-1.5 shrink-0" />
                                                    </div>
                                                    <p className="text-xs text-secondary line-clamp-2">{noti.message}</p>
                                                    <p className="text-[10px] text-muted mt-1.5 text-right">{new Date(noti.createdAt).toLocaleDateString('ko-KR')}</p>
                                                </li>
                                            ))
                                        ) : (
                                            <>
                                                {allNotis.length === 0 ? (
                                                    <li className="py-12 text-center flex flex-col items-center gap-3 text-muted">
                                                        <BellOff className="w-8 h-8 opacity-50" />
                                                        <span className="text-xs font-bold">알림 내역이 없습니다.</span>
                                                    </li>
                                                ) : allNotis.map(noti => (
                                                    <li
                                                        key={noti.id}
                                                        onClick={() => handleNotificationClick(noti.id, noti.gameId, noti.isRead)}
                                                        className={`px-4 py-3 border-b border-divider cursor-pointer transition-all active:bg-surface/80 ${noti.isRead ? 'opacity-60 hover:opacity-100 hover:bg-surface-hover/80' : 'bg-blue-500/10 hover:bg-blue-500/20'}`}
                                                    >
                                                        <div className="flex justify-between items-start mb-1">
                                                            <span className={`text-sm font-bold line-clamp-1 pr-2 ${noti.isRead ? 'text-primary' : 'text-blue-600 dark:text-blue-500'}`}>{noti.title}</span>
                                                            {!noti.isRead && <span className="h-1.5 w-1.5 rounded-full bg-ps-blue mt-1.5 shrink-0" />}
                                                        </div>
                                                        <p className="text-xs text-secondary line-clamp-2">{noti.message}</p>
                                                        <p className="text-[10px] text-muted mt-1.5 text-right">{new Date(noti.createdAt).toLocaleDateString('ko-KR')}</p>
                                                    </li>
                                                ))}
                                                {allNotis.length > 0 && (
                                                    <li className="py-3 flex justify-center border-t border-divider">
                                                        {allHasNext ? (
                                                            <button
                                                                onClick={() => fetchAllNotifications(allPage + 1, true)}
                                                                disabled={isLoadingMore}
                                                                className="text-xs font-bold text-secondary hover:text-ps-blue transition-colors px-4 py-2 rounded-lg hover:bg-surface-hover disabled:opacity-50"
                                                            >
                                                                {isLoadingMore ? '불러오는 중...' : '더 보기'}
                                                            </button>
                                                        ) : (
                                                            <span className="text-[10px] text-muted">전체 알림을 불러왔습니다.</span>
                                                        )}
                                                    </li>
                                                )}
                                            </>
                                        )}
                                    </ul>
                                </div>
                            )}
                        </div>

                        <Link to="/profile" onClick={scrollToTop} className={`hidden xl:flex items-center gap-2 text-sm font-bold p-1.5 rounded-lg transition-colors active:scale-95 ${location.pathname.includes('/profile') ? 'text-primary bg-surface-hover border border-divider shadow-sm' : 'text-secondary hover:text-primary hover:bg-surface-hover'}`} aria-label="마이페이지">
                            <UserCircle className="w-5 h-5" />
                        </Link>

                        {isAdmin && (
                            <Link
                                to="/admin"
                                onClick={scrollToTop}
                                title="관리자 콘솔"
                                aria-label="관리자 콘솔"
                                className={`hidden xl:flex items-center gap-2 text-sm font-bold p-1.5 rounded-lg transition-colors active:scale-95 ${location.pathname.includes('/admin') ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20' : 'text-secondary hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-500/10'}`}
                            >
                                <Settings className="w-5 h-5" />
                            </Link>
                        )}

                        <button onClick={handleLogout} className="hidden xl:flex items-center gap-2 text-sm font-bold text-secondary p-1.5 rounded-lg transition-colors hover:text-red-500 hover:bg-surface-hover active:text-red-500" title="로그아웃" aria-label="로그아웃">
                            <LogOut className="w-5 h-5" />
                        </button>

                        <Link to="/wishlist" onClick={scrollToTop} aria-label="Wishlist" title="Wishlist" className="relative group bg-[var(--bento-pink-from)] border border-[color:var(--bento-pink-border)] hover:border-[color:var(--bento-pink-border-hover)] hover:[box-shadow:var(--bento-pink-shadow)] text-pink-600 dark:text-pink-500 p-1.5 sm:px-3.5 sm:py-1.5 xl:px-2.5 2xl:px-3.5 rounded-full transition-all duration-300 flex items-center justify-center active:scale-95 ml-0.5 sm:ml-1">
                            <Heart className="w-5 h-5 sm:w-4 sm:h-4 group-hover:fill-pink-500 transition-colors shrink-0" />
                            <span className="hidden sm:inline xl:hidden 2xl:inline font-bold text-[13px] ml-1.5 whitespace-nowrap">Wishlist</span>
                        </Link>
                        </>
                    ) : (
                        <button
                            onClick={openLoginModal}
                            aria-label="로그인"
                            aria-hidden={isAuthenticated === null}
                            disabled={isAuthenticated === null}
                            className={`${isAuthenticated === null ? 'invisible' : ''} relative group bg-[var(--bento-blue-from)] border border-[color:var(--bento-blue-border)] hover:border-[color:var(--bento-blue-border-hover)] hover:[box-shadow:var(--bento-blue-shadow)] text-ps-blue p-2 sm:px-3.5 sm:py-1.5 rounded-full transition-all duration-300 flex items-center justify-center gap-0 sm:gap-1.5 active:scale-95 ml-1`}>
                            <UserCircle className="w-5 h-5 transition-transform md:group-hover:scale-110 shrink-0" />
                            <span className="hidden sm:inline font-bold text-[13px] tracking-wide whitespace-nowrap">로그인</span>
                        </button>
                    )}

                    <div className="relative xl:hidden flex items-center ml-0.5 sm:ml-1" ref={mobileMenuRef}>
                        <button onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)} aria-label={isMobileMenuOpen ? '메뉴 닫기' : '메뉴 열기'} aria-expanded={isMobileMenuOpen} className={`p-2 rounded-xl transition-colors ${isMobileMenuOpen ? 'bg-surface-hover text-primary' : 'text-secondary hover:bg-surface-hover'}`}>
                            {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
                        </button>

                        {isMobileMenuOpen && (
                            <div className="fixed sm:absolute top-[calc(64px+env(safe-area-inset-top,0px)+8px)] sm:top-full left-3 right-3 sm:left-auto sm:right-0 sm:mt-3 sm:w-[360px] max-h-[calc(100dvh-5.5rem)] overflow-y-auto overscroll-contain bg-base border border-divider rounded-2xl shadow-2xl animate-in fade-in zoom-in-95 duration-200 z-50 origin-top-right">
                                {/* 모바일 핵심 서비스 영역 (2열 그리드로 한눈에 노출, 스크롤 불필요) */}
                                <div className="p-2.5 border-b border-divider bg-surface">
                                    <div className="grid grid-cols-2 gap-1.5">
                                        <Link to="/games" onClick={handleMobileNavClick} className={`flex items-center gap-2 px-2.5 py-2.5 rounded-xl text-[13px] font-bold transition-all whitespace-nowrap active:scale-95 ${location.pathname === '/games' || location.pathname === '/' ? 'bg-surface-hover border border-divider text-primary shadow-sm' : 'text-secondary hover:bg-surface-hover hover:text-primary'}`}>
                                            <div className="bg-[var(--bento-blue-from)] p-1.5 rounded-lg border border-[color:var(--bento-blue-border)] shadow-sm shrink-0"><Gamepad2 className="w-4 h-4 text-ps-blue" /></div>
                                            <span className="truncate">게임 목록</span>
                                        </Link>

                                        <Link to="/curation" onClick={handleMobileNavClick} className={`flex items-center gap-2 px-2.5 py-2.5 rounded-xl text-[13px] font-bold transition-all whitespace-nowrap active:scale-95 ${location.pathname.includes('/curation') ? 'bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 shadow-sm' : 'text-secondary hover:bg-surface-hover hover:text-primary'}`}>
                                            <div className="bg-amber-500/10 p-1.5 rounded-lg border border-amber-500/20 shadow-sm shrink-0"><Flame className="w-4 h-4 text-amber-500" /></div>
                                            <span className="truncate">큐레이션</span>
                                        </Link>

                                        <Link to="/notes" onClick={handleMobileNavClick} className={`flex items-center gap-2 px-2.5 py-2.5 rounded-xl text-[13px] font-bold transition-all whitespace-nowrap active:scale-95 ${location.pathname.startsWith('/notes') ? 'bg-ps-blue/10 border border-ps-blue/25 text-ps-blue shadow-sm' : 'text-secondary hover:bg-surface-hover hover:text-primary'}`}>
                                            <div className="bg-[var(--bento-cyan-from)] p-1.5 rounded-lg border border-[color:var(--bento-cyan-border)] shadow-sm shrink-0"><BookOpen className="w-4 h-4 text-ps-blue" /></div>
                                            <span className="truncate">시그널 노트</span>
                                        </Link>

                                        <Link to="/discover" onClick={handleMobileNavClick} className={`flex items-center gap-2 px-2.5 py-2.5 rounded-xl text-[13px] font-bold transition-all whitespace-nowrap active:scale-95 ${location.pathname.includes('/discover') ? 'bg-surface-hover border border-divider text-primary shadow-sm' : 'text-secondary hover:bg-surface-hover hover:text-primary'}`}>
                                            <div className="bg-[var(--bento-purple-from)] p-1.5 rounded-lg border border-[color:var(--bento-purple-border)] shadow-sm shrink-0"><Sparkles className="w-4 h-4 text-purple-500" /></div>
                                            <span className="truncate">신작 수집소</span>
                                        </Link>

                                        <Link to="/insights" onClick={handleMobileNavClick} className={`flex items-center gap-2 px-2.5 py-2.5 rounded-xl text-[13px] font-bold transition-all whitespace-nowrap active:scale-95 ${location.pathname.includes('/insights') ? 'bg-surface-hover border border-divider text-primary shadow-sm' : 'text-secondary hover:bg-surface-hover hover:text-primary'}`}>
                                            <div className="bg-[var(--bento-amber-from)] p-1.5 rounded-lg border border-[color:var(--bento-amber-border)] shadow-sm shrink-0"><Activity className="w-4 h-4 text-amber-500" /></div>
                                            <span className="truncate">통계 인사이트</span>
                                        </Link>

                                        <Link to="/arcade" onClick={handleMobileNavClick} className={`flex items-center gap-2 px-2.5 py-2.5 rounded-xl text-[13px] font-bold transition-all whitespace-nowrap active:scale-95 ${location.pathname.includes('/arcade') ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 shadow-sm' : 'text-secondary hover:bg-surface-hover hover:text-primary'}`}>
                                            <div className="bg-[var(--bento-emerald-from)] p-1.5 rounded-lg border border-[color:var(--bento-emerald-border)] shadow-sm shrink-0"><Trophy className="w-4 h-4 text-emerald-500" /></div>
                                            <span className="truncate">미니게임</span>
                                        </Link>
                                    </div>
                                </div>

                                {/* PS Plus 영역 (2열) */}
                                <div className="p-2.5 border-b border-divider bg-base">
                                    <div className="grid grid-cols-2 gap-1.5">
                                        <Link to="/ps-plus" onClick={handleMobileNavClick} className={`flex items-center gap-2 px-2.5 py-2.5 rounded-xl text-[13px] font-bold transition-all whitespace-nowrap active:scale-95 ${location.pathname.includes('/ps-plus') ? 'bg-yellow-500/10 text-yellow-600 dark:text-yellow-500' : 'text-secondary hover:bg-surface-hover hover:text-primary'}`}>
                                            <div className="bg-yellow-400 rounded p-0.5 text-black shrink-0">
                                                <Plus className="w-3.5 h-3.5" strokeWidth={4} />
                                            </div>
                                            <span className="truncate">PS Plus 구독권</span>
                                        </Link>

                                        <Link to="/monthly-games" onClick={handleMobileNavClick} className={`flex items-center gap-2 px-2.5 py-2.5 rounded-xl text-[13px] font-bold transition-all whitespace-nowrap active:scale-95 ${location.pathname.includes('/monthly-games') ? 'bg-yellow-500/10 text-yellow-600 dark:text-yellow-500' : 'text-secondary hover:bg-surface-hover hover:text-primary'}`}>
                                            <div className="bg-[var(--bento-yellow-from)] p-1 rounded border border-[color:var(--bento-yellow-border)] text-yellow-600 dark:text-yellow-500 shadow-sm shrink-0">
                                                <CalendarDays className="w-3.5 h-3.5" />
                                            </div>
                                            <span className="truncate">월간 게임</span>
                                        </Link>
                                    </div>
                                </div>

                                {/* 모바일 유틸리티 영역 (2열) */}
                                <div className="p-2.5 bg-surface">
                                    <div className="grid grid-cols-2 gap-1.5">
                                        {isAuthenticated && (
                                            <Link to="/profile" onClick={handleMobileNavClick} className={`flex items-center gap-2 px-2.5 py-2 rounded-xl text-[13px] font-bold transition-all whitespace-nowrap ${!isAdmin ? 'col-span-2' : ''} ${location.pathname.includes('/profile') ? 'bg-surface-hover text-primary' : 'text-secondary hover:text-primary hover:bg-surface-hover active:bg-surface'}`}>
                                                <UserCircle className="w-4 h-4 opacity-70 shrink-0" />
                                                <span className="truncate">마이페이지</span>
                                            </Link>
                                        )}

                                        {isAdmin && (
                                            <Link to="/admin" onClick={handleMobileNavClick} className={`flex items-center gap-2 px-2.5 py-2 rounded-xl text-[13px] font-bold transition-all whitespace-nowrap ${location.pathname.includes('/admin') ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400' : 'text-secondary hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-500/10'}`}>
                                                <Settings className="w-4 h-4 opacity-70 shrink-0" />
                                                <span className="truncate">관리자 콘솔</span>
                                            </Link>
                                        )}

                                        <button onClick={() => { setIsGuideOpen(true); setIsMobileMenuOpen(false); }} className="flex items-center gap-2 px-2.5 py-2 rounded-xl text-[13px] text-secondary hover:text-primary hover:bg-surface-hover active:bg-surface transition-colors whitespace-nowrap">
                                            <HelpCircle className="w-4 h-4 opacity-70 shrink-0" />
                                            <span className="truncate">초보자 가이드</span>
                                        </button>
                                        <Link to="/terms" onClick={handleMobileNavClick} className="flex items-center gap-2 px-2.5 py-2 rounded-xl text-[13px] text-secondary hover:text-primary hover:bg-surface-hover active:bg-surface transition-colors whitespace-nowrap">
                                            <Shield className="w-4 h-4 opacity-70 shrink-0" />
                                            <span className="truncate">법적 고지</span>
                                        </Link>

                                        {isAuthenticated && (
                                            <button onClick={() => { handleLogout(); setIsMobileMenuOpen(false); }} className="col-span-2 flex items-center justify-center gap-2 px-3 py-2 mt-1 rounded-xl text-[13px] font-bold text-red-600 dark:text-red-500 bg-[var(--bento-red-from)]/40 border border-[color:var(--bento-red-border)]/50 hover:bg-[var(--bento-red-from)] transition-colors active:scale-95">
                                                <LogOut className="w-4 h-4 opacity-80 shrink-0" /> 안전하게 로그아웃
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                </div>
            </div>
        </nav>

            <GuideModal isOpen={isGuideOpen} onClose={() => setIsGuideOpen(false)} />
            <NoticeModal isOpen={isNoticeOpen} onClose={() => setIsNoticeOpen(false)} />
        </>
    );
};

export default Navbar;
