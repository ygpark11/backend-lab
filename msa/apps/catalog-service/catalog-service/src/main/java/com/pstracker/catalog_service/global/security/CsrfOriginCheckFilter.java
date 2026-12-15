package com.pstracker.catalog_service.global.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.URI;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 쿠키 기반 JWT 인증 API의 CSRF 방어 필터 (Fetch Metadata + Origin/Referer 검증).
 * - 상태 변경 메서드(POST, PUT, PATCH, DELETE)이면서 인증 쿠키가 포함된 요청에 대해
 *   브라우저가 자동 부착하는 Origin / Sec-Fetch-Site / Referer 헤더를 검증한다.
 * - 허용되지 않은 출처(cross-site)에서 온 쿠키 요청은 403으로 차단한다.
 */
@Slf4j
public class CsrfOriginCheckFilter extends OncePerRequestFilter {

    private static final Set<String> UNSAFE_METHODS = Set.of("POST", "PUT", "PATCH", "DELETE");

    private final Set<String> allowedOrigins;

    public CsrfOriginCheckFilter(List<String> allowedOrigins) {
        this.allowedOrigins = allowedOrigins.stream()
                .map(String::trim)
                .map(o -> o.endsWith("/") ? o.substring(0, o.length() - 1) : o)
                .collect(Collectors.toUnmodifiableSet());
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {

        if (!UNSAFE_METHODS.contains(request.getMethod()) || !hasAuthCookie(request)) {
            filterChain.doFilter(request, response);
            return;
        }

        // 1. Fetch Metadata (현대 브라우저가 강제 부여, JS로 위조 불가)
        String fetchSite = request.getHeader("Sec-Fetch-Site");
        if ("cross-site".equalsIgnoreCase(fetchSite)) {
            log.warn("CSRF 의심 요청 차단 (Sec-Fetch-Site=cross-site): {} {}", request.getMethod(), request.getRequestURI());
            response.sendError(HttpServletResponse.SC_FORBIDDEN, "Cross-site request blocked");
            return;
        }

        // 2. Origin 헤더 검증
        String origin = request.getHeader("Origin");
        if (origin != null && !origin.isBlank()) {
            if (!isAllowedOrigin(origin)) {
                log.warn("CSRF 의심 요청 차단 (허용되지 않은 Origin={}): {} {}", origin, request.getMethod(), request.getRequestURI());
                response.sendError(HttpServletResponse.SC_FORBIDDEN, "Invalid Origin");
                return;
            }
            filterChain.doFilter(request, response);
            return;
        }

        // 3. Origin이 없을 경우 Referer의 출처 검증
        String referer = request.getHeader("Referer");
        if (referer != null && !referer.isBlank()) {
            String refererOrigin = extractOrigin(referer);
            if (refererOrigin == null || !isAllowedOrigin(refererOrigin)) {
                log.warn("CSRF 의심 요청 차단 (허용되지 않은 Referer={}): {} {}", referer, request.getMethod(), request.getRequestURI());
                response.sendError(HttpServletResponse.SC_FORBIDDEN, "Invalid Referer");
                return;
            }
        }

        filterChain.doFilter(request, response);
    }

    private boolean hasAuthCookie(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return false;
        }
        for (Cookie cookie : cookies) {
            if (AuthConstants.ACCESS_TOKEN.equals(cookie.getName())
                    || AuthConstants.REFRESH_TOKEN.equals(cookie.getName())) {
                return true;
            }
        }
        return false;
    }

    private boolean isAllowedOrigin(String origin) {
        String normalized = origin.endsWith("/") ? origin.substring(0, origin.length() - 1) : origin;
        return allowedOrigins.contains(normalized);
    }

    private String extractOrigin(String referer) {
        try {
            URI uri = URI.create(referer);
            if (uri.getScheme() == null || uri.getHost() == null) {
                return null;
            }
            return uri.getPort() == -1
                    ? uri.getScheme() + "://" + uri.getHost()
                    : uri.getScheme() + "://" + uri.getHost() + ":" + uri.getPort();
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
