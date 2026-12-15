package com.pstracker.catalog_service.global.security;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class RefreshTokenStoreTest {

    private JdbcTemplate jdbcTemplate;
    private RefreshTokenStore store;

    @BeforeEach
    void setUp() {
        DriverManagerDataSource ds = new DriverManagerDataSource(
                "jdbc:h2:mem:refresh_store_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1",
                "sa",
                ""
        );
        jdbcTemplate = new JdbcTemplate(ds);
        store = new RefreshTokenStore(jdbcTemplate);
        store.ensureTable();
    }

    @Test
    @DisplayName("저장된 Refresh Token은 정상 회전되며, 15초 유예 구간 내 재요청은 GRACE_REUSE를 반환한다")
    void rotate_andGraceReuse() {
        Instant exp = Instant.now().plusSeconds(3600);
        store.save(10L, "token-v1", exp);

        assertThat(store.rotate("token-v1", 10L, "token-v2", exp))
                .isEqualTo(RefreshTokenStore.RotationResult.ROTATED);

        // 다중 탭 동시 재발급 유예(15초 이내)
        assertThat(store.rotate("token-v1", 10L, "token-v2-dup", exp))
                .isEqualTo(RefreshTokenStore.RotationResult.GRACE_REUSE);

        // 새 토큰은 정상 사용 가능
        assertThat(store.rotate("token-v2", 10L, "token-v3", exp))
                .isEqualTo(RefreshTokenStore.RotationResult.ROTATED);
    }

    @Test
    @DisplayName("유예 시간(15초) 이후 구 Refresh Token을 재사용하면 COMPROMISED를 반환하고 해당 회원의 모든 토큰을 폐기한다")
    void rotate_reuseAfterGraceWindow_revokesAllMemberTokens() {
        Instant exp = Instant.now().plusSeconds(3600);
        store.save(20L, "old-token", exp);
        assertThat(store.rotate("old-token", 20L, "current-token", exp))
                .isEqualTo(RefreshTokenStore.RotationResult.ROTATED);

        // replaced_at을 60초 전으로 조작해 유예 시간 경과 시뮬레이션
        jdbcTemplate.update(
                "UPDATE refresh_tokens SET replaced_at = ? WHERE token_hash = ?",
                Timestamp.from(Instant.now().minusSeconds(60)),
                RefreshTokenStore.sha256Hex("old-token")
        );

        assertThat(store.rotate("old-token", 20L, "attacker-token", exp))
                .isEqualTo(RefreshTokenStore.RotationResult.COMPROMISED);

        // 피해자의 현재 토큰까지 함께 무효화되었는지 검증
        assertThat(store.rotate("current-token", 20L, "next-token", exp))
                .isEqualTo(RefreshTokenStore.RotationResult.REJECTED);
    }

    @Test
    @DisplayName("로그아웃으로 revoke된 Refresh Token은 재발급이 거부된다")
    void revoke_blocksSubsequentRotation() {
        Instant exp = Instant.now().plusSeconds(3600);
        store.save(30L, "logout-token", exp);
        store.revoke("logout-token");

        assertThat(store.rotate("logout-token", 30L, "new-token", exp))
                .isEqualTo(RefreshTokenStore.RotationResult.REJECTED);
    }

    @Test
    @DisplayName("DB에는 원문이 아닌 SHA-256 해시(64자)만 저장된다")
    void save_storesOnlyHashedToken() {
        store.save(40L, "plain-secret-refresh-token", Instant.now().plusSeconds(3600));

        Integer countPlain = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM refresh_tokens WHERE token_hash = ?",
                Integer.class,
                "plain-secret-refresh-token"
        );
        Integer countHashed = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM refresh_tokens WHERE token_hash = ?",
                Integer.class,
                RefreshTokenStore.sha256Hex("plain-secret-refresh-token")
        );

        assertThat(countPlain).isZero();
        assertThat(countHashed).isEqualTo(1);
    }
}
