import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { HelmetProvider } from 'react-helmet-async';

createRoot(document.getElementById('root')).render(
    <StrictMode>
        <HelmetProvider>
            <App />
        </HelmetProvider>
    </StrictMode>,
)

// Sentry(+Session Replay)는 첫 화면 렌더링(LCP)을 막지 않도록 별도 청크로 지연 초기화
const loadSentry = () => {
    import('./utils/sentry')
        .then(({ initSentry }) => initSentry())
        .catch(() => { /* 청크 로드 실패·차단 환경에서는 오류 수집만 생략 */ });
};

if ('requestIdleCallback' in window) {
    window.requestIdleCallback(loadSentry, { timeout: 2000 });
} else {
    setTimeout(loadSentry, 0);
}