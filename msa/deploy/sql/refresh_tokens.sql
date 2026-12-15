-- Refresh Token 해시 저장 및 Rotation / 로그아웃 즉시 폐기 / 재사용(탈취) 감지용 테이블
-- (RefreshTokenStore 기동 시 CREATE TABLE IF NOT EXISTS로도 자동 보장되나, 운영 DB 사전 검증/수동 적용용으로 보관)
CREATE TABLE IF NOT EXISTS refresh_tokens (
    token_hash  VARCHAR(64) NOT NULL,
    member_id   BIGINT      NOT NULL,
    expires_at  TIMESTAMP   NOT NULL,
    created_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    replaced_at TIMESTAMP   NULL,
    revoked_at  TIMESTAMP   NULL,
    PRIMARY KEY (token_hash),
    INDEX idx_refresh_tokens_member_id (member_id),
    INDEX idx_refresh_tokens_expires_at (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
