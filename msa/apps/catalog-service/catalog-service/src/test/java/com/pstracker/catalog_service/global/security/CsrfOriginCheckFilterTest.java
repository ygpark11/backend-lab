package com.pstracker.catalog_service.global.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

class CsrfOriginCheckFilterTest {

    private CsrfOriginCheckFilter filter;
    private FilterChain chain;

    @BeforeEach
    void setUp() {
        filter = new CsrfOriginCheckFilter(List.of("https://ps-signal.com", "https://www.ps-signal.com"));
        chain = mock(FilterChain.class);
    }

    @Test
    @DisplayName("허용된 Origin의 쿠키 포함 POST 요청은 통과한다")
    void allowedOrigin_passes() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/v1/wishlist");
        req.setCookies(new Cookie(AuthConstants.ACCESS_TOKEN, "jwt"));
        req.addHeader("Origin", "https://ps-signal.com");
        req.addHeader("Sec-Fetch-Site", "same-origin");
        MockHttpServletResponse res = new MockHttpServletResponse();

        filter.doFilter(req, res, chain);

        verify(chain).doFilter(req, res);
    }

    @Test
    @DisplayName("허용되지 않은 Origin의 쿠키 포함 POST 요청은 403으로 차단한다")
    void disallowedOrigin_blocked() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/v1/admin/games/1/refresh");
        req.setCookies(new Cookie(AuthConstants.ACCESS_TOKEN, "jwt"));
        req.addHeader("Origin", "https://attacker.evil");
        MockHttpServletResponse res = new MockHttpServletResponse();

        filter.doFilter(req, res, chain);

        assertThat(res.getStatus()).isEqualTo(403);
        verify(chain, never()).doFilter(req, res);
    }

    @Test
    @DisplayName("Sec-Fetch-Site가 cross-site인 쿠키 포함 DELETE 요청은 403으로 차단한다")
    void crossSiteFetchMetadata_blocked() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("DELETE", "/api/v1/admin/games/1");
        req.setCookies(new Cookie(AuthConstants.ACCESS_TOKEN, "jwt"));
        req.addHeader("Sec-Fetch-Site", "cross-site");
        MockHttpServletResponse res = new MockHttpServletResponse();

        filter.doFilter(req, res, chain);

        assertThat(res.getStatus()).isEqualTo(403);
        verify(chain, never()).doFilter(req, res);
    }

    @Test
    @DisplayName("안전한 GET 요청은 cross-site라도 차단하지 않는다")
    void safeGetMethod_passes() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/v1/games/1");
        req.setCookies(new Cookie(AuthConstants.ACCESS_TOKEN, "jwt"));
        req.addHeader("Sec-Fetch-Site", "cross-site");
        MockHttpServletResponse res = new MockHttpServletResponse();

        filter.doFilter(req, res, chain);

        verify(chain).doFilter(req, res);
    }
}
