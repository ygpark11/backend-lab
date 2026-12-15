package com.pstracker.catalog_service.global.config;

import com.pstracker.catalog_service.global.security.*;
import com.pstracker.catalog_service.member.service.CustomOAuth2UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.DelegatingPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;

@Configuration
@EnableWebSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtTokenProvider jwtTokenProvider;
    private final CustomOAuth2UserService customOAuth2UserService;
    private final OAuth2AuthenticationSuccessHandler oAuth2AuthenticationSuccessHandler;

    private final JwtAuthenticationEntryPoint jwtAuthenticationEntryPoint;
    private final CustomAccessDeniedHandler customAccessDeniedHandler;

    @Value("${crawler.secret-key}")
    private String internalSecretKey;

    @Value("${app.cors.allowed-origins:http://localhost:5173,http://localhost}")
    private List<String> allowedOrigins;

    @Value("${app.auth.local-auth-enabled:true}")
    private boolean localAuthEnabled;

    @Bean
    public PasswordEncoder passwordEncoder() {
        // 추후 Argon2id 등 차세대 해시로 무중단 마이그레이션 가능한 DelegatingPasswordEncoder 사용
        // 기존 prefix 없는 BCrypt 해시("$2a$...")도 하위 호환 검증되도록 기본 매처 지정
        DelegatingPasswordEncoder delegating =
                (DelegatingPasswordEncoder) PasswordEncoderFactories.createDelegatingPasswordEncoder();
        delegating.setDefaultPasswordEncoderForMatches(new BCryptPasswordEncoder());
        return delegating;
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {

        InternalSecurityFilter internalSecurityFilter = new InternalSecurityFilter(internalSecretKey);
        CsrfOriginCheckFilter csrfOriginCheckFilter = new CsrfOriginCheckFilter(allowedOrigins);

        http
                // 1. CSRF 비활성화
                .csrf(AbstractHttpConfigurer::disable)

                // CORS 설정
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                // 2. 세션 정책 설정 (Stateless)
                .sessionManagement(session -> session
                        .sessionCreationPolicy(SessionCreationPolicy.STATELESS)
                )

                // 3. HTTP Basic & Form Login 비활성화
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)

                .exceptionHandling(exception -> exception
                        .authenticationEntryPoint(jwtAuthenticationEntryPoint) // 401 에러 처리
                        .accessDeniedHandler(customAccessDeniedHandler)        // 403 에러 처리
                )

                // 4. 요청별 권한 설정
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/api/v1/admin/**").hasRole("ADMIN")
                        .requestMatchers("/api/v1/games/manual-crawl").hasRole("ADMIN")

                        .requestMatchers(HttpMethod.GET, "/api/v1/notices/**").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/insights/**").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/scraping/candidates").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/arcade/**").permitAll()

                        .requestMatchers("/api/v1/notices/**").hasRole("ADMIN")

                        .requestMatchers(HttpMethod.POST, "/api/v1/games/*/vote").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/scraping/request/**").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/arcade/**").authenticated()

                        // 로그인 여부 확인용: 비로그인이면 컨트롤러가 204(재발급 토큰 없음) 또는 401(토큰 만료)로 직접 응답
                        .requestMatchers(HttpMethod.GET, "/api/v1/members/me").permitAll()
                        .requestMatchers("/api/v1/members/me/**").authenticated()

                        // 이메일/비밀번호 로컬 인증 (운영은 Google OAuth2 전용이므로 local-auth-enabled=false로 차단)
                        .requestMatchers("/api/v1/members/signup", "/api/v1/auth/login")
                        .access((authentication, context) ->
                                new org.springframework.security.authorization.AuthorizationDecision(localAuthEnabled))

                        // 인증 없이 접근 허용
                        .requestMatchers(
                                "/api/v1/games/**",
                                "/api/og/**",
                                "/api/internal/**",
                                "/api/v1/subscriptions/**",
                                "/api/v1/auth/reissue",
                                "/actuator/**",
                                "/favicon.ico",
                                "/error",
                                "/login/**",
                                "/oauth2/**"
                        ).permitAll()
                        // 그 외 모든 요청은 인증 필요
                        .anyRequest().authenticated()
                )
                .oauth2Login(oauth2 -> oauth2
                        .userInfoEndpoint(userInfo -> userInfo
                                .userService(customOAuth2UserService) // 1. 유저 정보 가져오기 및 저장
                        )
                        .successHandler(oAuth2AuthenticationSuccessHandler) // 2. 로그인 성공 시 토큰 발급
                )
                // 내부 시크릿 -> 쿠키 CSRF Origin 검증 -> JWT 필터 순서로 배치
                .addFilterBefore(internalSecurityFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(csrfOriginCheckFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(new JwtAuthenticationFilter(jwtTokenProvider), UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();

        // 프로파일별 허용 Origin (application.yml 기본: 로컬/도커, application-prod.yml: HTTPS 운영 도메인)
        configuration.setAllowedOrigins(allowedOrigins);

        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("*"));
        configuration.setAllowCredentials(true);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }
}