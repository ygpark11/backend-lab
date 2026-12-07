package com.pstracker.catalog_service.global.config;

import lombok.extern.slf4j.Slf4j;
import net.javacrumbs.shedlock.core.LockProvider;
import net.javacrumbs.shedlock.provider.jdbctemplate.JdbcTemplateLockProvider;
import net.javacrumbs.shedlock.spring.annotation.EnableSchedulerLock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;

/**
 * Blue-Green 무중단 배포 오버랩 구간에서 두 인스턴스(Blue/Green)가
 * 동일한 @Scheduled 작업을 중복 실행하지 않도록 MySQL 기반 ShedLock 분산 락을 구성한다.
 */
@Slf4j
@Configuration
@EnableSchedulerLock(defaultLockAtMostFor = "10m")
public class ShedLockConfig {

    private static final String CREATE_SHEDLOCK_TABLE_SQL = """
            CREATE TABLE IF NOT EXISTS shedlock (
                name VARCHAR(64) NOT NULL,
                lock_until TIMESTAMP(3) NOT NULL,
                locked_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
                locked_by VARCHAR(255) NOT NULL,
                PRIMARY KEY (name)
            )
            """;

    @Bean
    public LockProvider lockProvider(DataSource dataSource) {
        JdbcTemplate jdbcTemplate = new JdbcTemplate(dataSource);
        ensureShedLockTable(jdbcTemplate);

        return new JdbcTemplateLockProvider(
                JdbcTemplateLockProvider.Configuration.builder()
                        .withJdbcTemplate(jdbcTemplate)
                        .usingDbTime()
                        .build()
        );
    }

    private void ensureShedLockTable(JdbcTemplate jdbcTemplate) {
        try {
            jdbcTemplate.execute(CREATE_SHEDLOCK_TABLE_SQL);
        } catch (Exception e) {
            // 최소 권한 DB 계정이거나 이미 생성된 환경에서 DDL 권한이 없어도 기동을 막지 않는다.
            log.warn("shedlock 테이블 자동 생성을 건너뜁니다 (사전 생성 여부 확인 필요): {}", e.getMessage());
        }
    }
}
