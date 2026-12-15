package com.pstracker.catalog_service.global.security;

import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;

/**
 * MySQL(JdbcTemplate) 기반 Refresh Token 저장소.
 * - 원문 토큰 대신 SHA-256 해시만 저장하여 DB 유출 시에도 토큰 악용을 차단한다.
 * - Rotation(1회용 회전), 다중 탭 동시 재발급 유예(15초), 로그아웃 즉시 폐기,
 *   유예 시간 초과 재사용(탈취 의심) 시 해당 회원의 전체 Refresh Token 강제 폐기를 지원한다.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class RefreshTokenStore {

    /** 다중 탭 동시 Silent Refresh 경합을 허용하는 유예 시간 */
    private static final Duration ROTATION_GRACE_WINDOW = Duration.ofSeconds(15);

    private static final String CREATE_TABLE_SQL = """
            CREATE TABLE IF NOT EXISTS refresh_tokens (
                token_hash  VARCHAR(64) NOT NULL,
                member_id   BIGINT      NOT NULL,
                expires_at  TIMESTAMP   NOT NULL,
                created_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
                replaced_at TIMESTAMP   NULL,
                revoked_at  TIMESTAMP   NULL,
                PRIMARY KEY (token_hash)
            )
            """;

    private final JdbcTemplate jdbcTemplate;

    public enum RotationResult {
        /** 정상 회전 완료 — 새 Access + 새 Refresh 쿠키 모두 발급 */
        ROTATED,
        /** 다중 탭 동시 재발급 유예 구간(15초 이내) — 새 Access 쿠키만 발급 */
        GRACE_REUSE,
        /** 만료·미존재·로그아웃 폐기된 토큰 — 401 응답 */
        REJECTED,
        /** 이미 회전된 토큰의 비정상 재사용(탈취 의심) — 해당 회원 전체 토큰 폐기 + 쿠키 삭제 */
        COMPROMISED
    }

    private record TokenRow(Long memberId, Instant expiresAt, Instant replacedAt, Instant revokedAt) {}

    @PostConstruct
    public void ensureTable() {
        try {
            jdbcTemplate.execute(CREATE_TABLE_SQL);
        } catch (Exception e) {
            log.warn("refresh_tokens 테이블 자동 생성을 건너뜁니다 (사전 생성 여부 확인 필요): {}", e.getMessage());
        }
    }

    @Transactional
    public void save(Long memberId, String rawToken, Instant expiresAt) {
        String hash = sha256Hex(rawToken);
        jdbcTemplate.update(
                "INSERT INTO refresh_tokens (token_hash, member_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
                hash, memberId, Timestamp.from(expiresAt), Timestamp.from(Instant.now())
        );
    }

    @Transactional
    public RotationResult rotate(String oldRawToken, Long memberId, String newRawToken, Instant newExpiresAt) {
        String oldHash = sha256Hex(oldRawToken);
        Instant now = Instant.now();

        List<TokenRow> rows = jdbcTemplate.query(
                "SELECT member_id, expires_at, replaced_at, revoked_at FROM refresh_tokens WHERE token_hash = ?",
                (rs, rowNum) -> new TokenRow(
                        rs.getLong("member_id"),
                        rs.getTimestamp("expires_at").toInstant(),
                        rs.getTimestamp("replaced_at") != null ? rs.getTimestamp("replaced_at").toInstant() : null,
                        rs.getTimestamp("revoked_at") != null ? rs.getTimestamp("revoked_at").toInstant() : null
                ),
                oldHash
        );

        if (rows.isEmpty()) {
            return RotationResult.REJECTED;
        }

        TokenRow row = rows.getFirst();
        if (!row.memberId().equals(memberId) || row.revokedAt() != null || !row.expiresAt().isAfter(now)) {
            return RotationResult.REJECTED;
        }

        if (row.replacedAt() != null) {
            // 15초 이내 재요청은 다중 탭 동시 Silent Refresh로 간주해 정상 통과
            if (Duration.between(row.replacedAt(), now).compareTo(ROTATION_GRACE_WINDOW) <= 0) {
                return RotationResult.GRACE_REUSE;
            }
            // 유예 시간 이후의 구 Refresh Token 재사용은 탈취 징후로 판단해 전체 세션 무효화
            log.warn("이미 교체된 Refresh Token 비정상 재사용 감지! memberId={} 전체 세션 폐기", memberId);
            revokeAllByMemberId(memberId);
            return RotationResult.COMPROMISED;
        }

        // 조건부 UPDATE로 동시성 경합(Race Condition) 시 정확히 1개 요청만 회전 수행
        int updated = jdbcTemplate.update(
                "UPDATE refresh_tokens SET replaced_at = ? WHERE token_hash = ? AND replaced_at IS NULL AND revoked_at IS NULL",
                Timestamp.from(now), oldHash
        );
        if (updated == 0) {
            return RotationResult.GRACE_REUSE;
        }

        save(memberId, newRawToken, newExpiresAt);
        return RotationResult.ROTATED;
    }

    @Transactional
    public void revoke(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            return;
        }
        String hash = sha256Hex(rawToken);
        jdbcTemplate.update(
                "UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL",
                Timestamp.from(Instant.now()), hash
        );
    }

    @Transactional
    public void revokeAllByMemberId(Long memberId) {
        jdbcTemplate.update(
                "UPDATE refresh_tokens SET revoked_at = ? WHERE member_id = ? AND revoked_at IS NULL",
                Timestamp.from(Instant.now()), memberId
        );
    }

    /** 만료 후 1일이 지난 Refresh Token 레코드를 매일 새벽 정리 */
    @Scheduled(cron = "0 15 4 * * *")
    @SchedulerLock(name = "purgeExpiredRefreshTokens", lockAtLeastFor = "1m", lockAtMostFor = "10m")
    @Transactional
    public void purgeExpiredTokens() {
        Instant cutoff = Instant.now().minus(Duration.ofDays(1));
        int deleted = jdbcTemplate.update(
                "DELETE FROM refresh_tokens WHERE expires_at < ?",
                Timestamp.from(cutoff)
        );
        if (deleted > 0) {
            log.info("만료된 Refresh Token {}건 정리 완료", deleted);
        }
    }

    static String sha256Hex(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 알고리즘을 찾을 수 없습니다.", e);
        }
    }
}
