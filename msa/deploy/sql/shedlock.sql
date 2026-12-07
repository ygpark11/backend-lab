-- Blue-Green 무중단 배포 오버랩 구간 @Scheduled 중복 실행 방지용 ShedLock 테이블
-- (ShedLockConfig 기동 시 CREATE TABLE IF NOT EXISTS로도 자동 보장되나, 운영 DB 사전 검증/수동 적용용으로 보관)
CREATE TABLE IF NOT EXISTS shedlock (
    name       VARCHAR(64)  NOT NULL,
    lock_until TIMESTAMP(3) NOT NULL,
    locked_at  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    locked_by  VARCHAR(255) NOT NULL,
    PRIMARY KEY (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
