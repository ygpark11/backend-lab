package com.pstracker.catalog_service.global.config;

import com.pstracker.catalog_service.ai.service.AiService;
import com.pstracker.catalog_service.catalog.scheduler.AiDescriptionScheduler;
import com.pstracker.catalog_service.catalog.scheduler.CrawlerScheduler;
import com.pstracker.catalog_service.member.domain.Member;
import com.pstracker.catalog_service.member.domain.Role;
import com.pstracker.catalog_service.member.repository.MemberRepository;
import com.pstracker.catalog_service.notification.scheduler.PushScheduler;
import com.pstracker.catalog_service.scraping.domain.ScrapingRequest;
import com.pstracker.catalog_service.scraping.domain.ScrapingRequestStatus;
import com.pstracker.catalog_service.scraping.repository.ScrapingRequestRepository;
import com.pstracker.catalog_service.scraping.scheduler.GameCandidateCleanupScheduler;
import com.pstracker.catalog_service.scraping.scheduler.ScrapingScheduler;
import com.pstracker.catalog_service.scraping.service.ScrapingQueueManager;
import com.pstracker.catalog_service.search.GameSearchSyncScheduler;
import net.javacrumbs.shedlock.core.LockConfiguration;
import net.javacrumbs.shedlock.core.LockProvider;
import net.javacrumbs.shedlock.core.SimpleLock;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;

import java.lang.reflect.Method;
import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("test")
class ShedLockAndQueueLockTest {

    @Autowired private LockProvider lockProvider;
    @Autowired private ScrapingQueueManager scrapingQueueManager;
    @Autowired private ScrapingRequestRepository scrapingRequestRepository;
    @Autowired private MemberRepository memberRepository;

    @MockitoBean private AiService aiService;

    @Test
    @DisplayName("ShedLock은 동일 작업명에 대해 선점된 락이 유효한 동안 두 번째 인스턴스의 동시 진입을 차단한다")
    void shedLock_blocksConcurrentExecutionForSameTaskName() {
        Instant now = Instant.now();
        LockConfiguration config = new LockConfiguration(
                now,
                "test_blue_green_overlap_lock",
                Duration.ofSeconds(30),
                Duration.ofSeconds(5)
        );

        Optional<SimpleLock> firstLock = lockProvider.lock(config);
        assertThat(firstLock).isPresent();

        // Blue가 락을 점유 중인 동안 Green이 동일 작업명으로 진입 시도 → 차단되어야 함
        Optional<SimpleLock> secondLock = lockProvider.lock(config);
        assertThat(secondLock).isEmpty();

        firstLock.get().unlock();
    }

    @Test
    @DisplayName("모든 @Scheduled 메서드에 고유한 @SchedulerLock이 선언되어 Blue-Green 중복 실행을 방지한다")
    void allScheduledMethods_haveUniqueSchedulerLockAnnotation() {
        List<Class<?>> schedulerClasses = List.of(
                ScrapingScheduler.class,
                CrawlerScheduler.class,
                PushScheduler.class,
                AiDescriptionScheduler.class,
                GameCandidateCleanupScheduler.class,
                GameSearchSyncScheduler.class
        );

        Set<String> lockNames = new HashSet<>();
        int scheduledCount = 0;

        for (Class<?> clazz : schedulerClasses) {
            for (Method method : clazz.getDeclaredMethods()) {
                if (method.isAnnotationPresent(Scheduled.class)) {
                    scheduledCount++;
                    SchedulerLock lock = method.getAnnotation(SchedulerLock.class);
                    assertThat(lock)
                            .as("%s.%s()에 @SchedulerLock 누락", clazz.getSimpleName(), method.getName())
                            .isNotNull();
                    assertThat(lock.name()).isNotBlank();
                    assertThat(lockNames.add(lock.name()))
                            .as("중복된 @SchedulerLock 이름: %s", lock.name())
                            .isTrue();
                }
            }
        }

        assertThat(scheduledCount).isEqualTo(9);
    }

    @Test
    @Transactional
    @DisplayName("ScrapingQueueManager는 비관적 락 조회로 가장 오래된 PENDING 요청 1건만 PROCESSING으로 전환한다")
    void scrapingQueueManager_marksOldestPendingRequestAsProcessing() {
        Member member = memberRepository.save(Member.builder()
                .email("queue-lock@test.com")
                .password("encoded")
                .nickname("큐테스터")
                .role(Role.USER)
                .build());

        ScrapingRequest first = scrapingRequestRepository.save(ScrapingRequest.builder()
                .member(member)
                .psStoreId("PS-QUEUE-001")
                .targetUrl("https://store.playstation.com/ko-kr/product/PS-QUEUE-001")
                .build());

        ScrapingRequest picked = scrapingQueueManager.markNextRequestAsProcessing();
        assertThat(picked).isNotNull();
        assertThat(picked.getId()).isEqualTo(first.getId());
        assertThat(picked.getStatus()).isEqualTo(ScrapingRequestStatus.PROCESSING);
        assertThat(scrapingQueueManager.markNextRequestAsProcessing()).isNull();
    }
}
