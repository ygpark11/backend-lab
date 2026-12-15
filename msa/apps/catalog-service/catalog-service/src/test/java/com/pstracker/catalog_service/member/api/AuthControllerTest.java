package com.pstracker.catalog_service.member.api;

import com.pstracker.catalog_service.global.config.SecurityConfig;
import com.pstracker.catalog_service.global.security.AuthConstants;
import com.pstracker.catalog_service.global.security.CustomAccessDeniedHandler;
import com.pstracker.catalog_service.global.security.JwtAuthenticationEntryPoint;
import com.pstracker.catalog_service.global.security.JwtToken;
import com.pstracker.catalog_service.global.security.JwtTokenProvider;
import com.pstracker.catalog_service.global.security.MemberPrincipal;
import com.pstracker.catalog_service.global.security.OAuth2AuthenticationSuccessHandler;
import com.pstracker.catalog_service.global.security.RefreshTokenStore;
import com.pstracker.catalog_service.member.controller.AuthController;
import com.pstracker.catalog_service.member.service.CustomOAuth2UserService;
import com.pstracker.catalog_service.member.service.MemberService;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(AuthController.class)
@Import(SecurityConfig.class)
class AuthControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean private MemberService memberService;
    @MockitoBean private JwtTokenProvider jwtTokenProvider;
    @MockitoBean private RefreshTokenStore refreshTokenStore;
    @MockitoBean private CustomOAuth2UserService customOAuth2UserService;
    @MockitoBean private OAuth2AuthenticationSuccessHandler oAuth2AuthenticationSuccessHandler;
    @MockitoBean private JwtAuthenticationEntryPoint jwtAuthenticationEntryPoint;
    @MockitoBean private CustomAccessDeniedHandler customAccessDeniedHandler;
    @MockitoBean private ClientRegistrationRepository clientRegistrationRepository;

    @BeforeEach
    void setupSecurityMocks() throws Exception {
        doAnswer(invocation -> {
            HttpServletResponse response = invocation.getArgument(1);
            response.sendError(HttpServletResponse.SC_UNAUTHORIZED);
            return null;
        }).when(jwtAuthenticationEntryPoint).commence(any(), any(), any());
    }

    @Test
    @DisplayName("유효한 Refresh Token 쿠키로 /reissue 요청 시 Rotation 수행 후 새 Access/Refresh 쿠키를 발급한다")
    void reissue_validRefreshToken_setsNewAccessAndRefreshCookies() throws Exception {
        MemberPrincipal principal = new MemberPrincipal(1L, "user@test.com", "USER");
        Authentication auth = new UsernamePasswordAuthenticationToken(principal, "", principal.getAuthorities());

        when(jwtTokenProvider.validateRefreshToken("valid-refresh")).thenReturn(true);
        when(jwtTokenProvider.getAuthentication("valid-refresh")).thenReturn(auth);
        when(jwtTokenProvider.generateToken(auth)).thenReturn(
                JwtToken.builder()
                        .grantType("Bearer")
                        .accessToken("new-access-token")
                        .refreshToken("new-refresh-token")
                        .build()
        );
        when(refreshTokenStore.rotate(eq("valid-refresh"), eq(1L), eq("new-refresh-token"), any()))
                .thenReturn(RefreshTokenStore.RotationResult.ROTATED);

        mockMvc.perform(post("/api/v1/auth/reissue")
                        .cookie(new Cookie(AuthConstants.REFRESH_TOKEN, "valid-refresh")))
                .andExpect(status().isOk())
                .andExpect(header().stringValues(HttpHeaders.SET_COOKIE,
                        hasItem(containsString("accessToken=new-access-token"))))
                .andExpect(header().stringValues(HttpHeaders.SET_COOKIE,
                        hasItem(containsString("refreshToken=new-refresh-token"))));
    }

    @Test
    @DisplayName("이미 폐기/탈취 감지된 Refresh Token으로 /reissue 요청 시 401을 반환하고 쿠키를 삭제한다")
    void reissue_compromisedRefreshToken_returns401AndClearsCookies() throws Exception {
        MemberPrincipal principal = new MemberPrincipal(1L, "user@test.com", "USER");
        Authentication auth = new UsernamePasswordAuthenticationToken(principal, "", principal.getAuthorities());

        when(jwtTokenProvider.validateRefreshToken("stolen-refresh")).thenReturn(true);
        when(jwtTokenProvider.getAuthentication("stolen-refresh")).thenReturn(auth);
        when(jwtTokenProvider.generateToken(auth)).thenReturn(
                JwtToken.builder()
                        .grantType("Bearer")
                        .accessToken("new-access-token")
                        .refreshToken("new-refresh-token")
                        .build()
        );
        when(refreshTokenStore.rotate(eq("stolen-refresh"), eq(1L), eq("new-refresh-token"), any()))
                .thenReturn(RefreshTokenStore.RotationResult.COMPROMISED);

        mockMvc.perform(post("/api/v1/auth/reissue")
                        .cookie(new Cookie(AuthConstants.REFRESH_TOKEN, "stolen-refresh")))
                .andExpect(status().isUnauthorized())
                .andExpect(header().stringValues(HttpHeaders.SET_COOKIE,
                        hasItem(containsString("Max-Age=0"))));
    }

    @Test
    @DisplayName("/logout 요청 시 서버 저장소의 Refresh Token을 폐기하고 쿠키를 삭제한다")
    void logout_revokesRefreshTokenAndClearsCookies() throws Exception {
        MemberPrincipal principal = new MemberPrincipal(1L, "user@test.com", "USER");
        when(jwtTokenProvider.validateAccessToken("valid-access")).thenReturn(true);
        when(jwtTokenProvider.getAuthentication("valid-access"))
                .thenReturn(new UsernamePasswordAuthenticationToken(principal, "", principal.getAuthorities()));

        mockMvc.perform(post("/api/v1/auth/logout")
                        .header("Origin", "http://localhost:5173")
                        .cookie(new Cookie(AuthConstants.ACCESS_TOKEN, "valid-access"),
                                new Cookie(AuthConstants.REFRESH_TOKEN, "active-refresh")))
                .andExpect(status().isOk())
                .andExpect(header().stringValues(HttpHeaders.SET_COOKIE,
                        hasItem(containsString("Max-Age=0"))));

        verify(refreshTokenStore).revoke("active-refresh");
    }

    @Test
    @DisplayName("허용되지 않은 Origin에서 인증 쿠키와 함께 상태 변경 요청 시 CSRF 필터가 403으로 차단한다")
    void csrf_invalidOriginWithCookie_returns403() throws Exception {
        mockMvc.perform(post("/api/v1/auth/reissue")
                        .header("Origin", "https://evil.example.com")
                        .cookie(new Cookie(AuthConstants.REFRESH_TOKEN, "valid-refresh")))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Access Token 을 refreshToken 쿠키에 담아 /reissue 요청 시 401 을 반환한다")
    void reissue_invalidRefreshToken_returns401() throws Exception {
        when(jwtTokenProvider.validateRefreshToken("access-token-in-refresh-cookie")).thenReturn(false);

        mockMvc.perform(post("/api/v1/auth/reissue")
                        .cookie(new Cookie(AuthConstants.REFRESH_TOKEN, "access-token-in-refresh-cookie")))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("빈 이메일/비밀번호로 /login 요청 시 400 Bad Request를 반환하고 서비스를 호출하지 않는다")
    void login_blankFields_returns400() throws Exception {
        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"\",\"password\":\"\"}"))
                .andExpect(status().isBadRequest());

        verify(memberService, never()).login(any());
    }
}
