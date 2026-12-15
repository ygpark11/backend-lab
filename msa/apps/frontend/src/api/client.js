import axios from 'axios';
import toast from 'react-hot-toast';

export const BASE_URL = import.meta.env.MODE === 'development'
    ? 'http://localhost:8080'
    : '';

const client = axios.create({
    baseURL: BASE_URL,
    headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
    },
    withCredentials: true,
});

/**
 * ===============================
 * 🔐 Refresh Token Race Control
 * ===============================
 */
let isRefreshing = false;
let refreshSubscribers = [];

function subscribeTokenRefresh(onSuccess, onFailure) {
    refreshSubscribers.push({ onSuccess, onFailure });
}

function onRefreshed() {
    refreshSubscribers.forEach(({ onSuccess }) => onSuccess());
    refreshSubscribers = [];
}

// 재발급 실패 시 대기 중이던 요청에도 실패를 전달해야 영원히 대기(pending) 상태로 남지 않음
function onRefreshFailed() {
    refreshSubscribers.forEach(({ onFailure }) => onFailure());
    refreshSubscribers = [];
}

client.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config || {};

        if (originalRequest?.url && !originalRequest.url.includes('/actuator/health') && !originalRequest.url.includes('/arcade/')) {
            if (!error.response || [502, 503, 504].includes(error.response?.status)) {
                window.dispatchEvent(new Event('backend-booting'));
                return Promise.reject(error);
            }
        }

        if (!error.response) {
            return Promise.reject(error);
        }

        const status = error.response.status;

        // 403 Forbidden
        if (status === 403) {
            toast.error("이 작업을 수행할 권한이 없습니다.", {
                id: 'forbidden-error',
                style: {
                    borderRadius: '10px',
                    background: '#333',
                    color: '#fff',
                },
            });
            return Promise.reject(error);
        }

        // 429 Too Many Requests
        if (status === 429) {
            toast.error("요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.", {
                id: 'rate-limit-error',
                style: {
                    borderRadius: '10px',
                    background: '#333',
                    color: '#fff',
                },
            });
            return Promise.reject(error);
        }

        // 401 Unauthorized
        if (status === 401 && !originalRequest._retry) {
            // 🚨 reissue 요청 자체가 401이면 무한 루프 방지를 위해 즉시 거절
            if (originalRequest?.url?.includes('/reissue')) {
                return Promise.reject(error);
            }

            originalRequest._retry = true;

            // 이미 다른 요청이 토큰 재발급을 진행 중일 때
            if (isRefreshing) {
                // 새로운 Promise를 만들어 대기열에 넣고 기다림
                return new Promise((resolve, reject) => {
                    subscribeTokenRefresh(
                        // 재발급이 성공하면 원래 요청을 다시 수행
                        () => resolve(client(originalRequest)),
                        // 재발급이 실패하면 원래 401 에러로 종료 (호출부 catch에서 처리)
                        () => reject(error),
                    );
                });
            }

            // 내가 총대 메고 재발급 시작
            isRefreshing = true;

            try {
                // 토큰 재발급 요청
                await client.post('/api/v1/auth/reissue');

                // 성공 시 대기 중이던 요청들에게 신호 보냄
                onRefreshed();

                // 내 원래 요청 재수행
                return client(originalRequest);

            } catch (reissueError) {
                console.error("토큰 재발급 실패");

                // 재발급 실패 시 대기 중인 요청에 실패를 알리고 대기열 비우기
                onRefreshFailed();

                // 비로그인 개방형으로 변경하기 위해 주석
                /*if (window.location.pathname !== '/') {
                    window.location.href = '/';
                }*/

                //그냥 에러만 반환해서 컴포넌트 단에서 잡도록 위임
                return Promise.reject(reissueError);
            } finally {
                // 성공하든 실패하든 플래그 초기화
                isRefreshing = false;
            }
        }

        return Promise.reject(error);
    }
);

export default client;