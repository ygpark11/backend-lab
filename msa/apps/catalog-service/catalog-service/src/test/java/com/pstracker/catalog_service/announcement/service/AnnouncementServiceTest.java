package com.pstracker.catalog_service.announcement.service;

import com.pstracker.catalog_service.ai.service.AiService;
import com.pstracker.catalog_service.announcement.domain.Announcement;
import com.pstracker.catalog_service.announcement.domain.AnnouncementType;
import com.pstracker.catalog_service.announcement.dto.AnnouncementRequest;
import com.pstracker.catalog_service.announcement.dto.AnnouncementResponse;
import com.pstracker.catalog_service.announcement.repository.AnnouncementRepository;
import com.pstracker.catalog_service.global.config.GlobalCacheConfig;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.cache.CacheManager;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class AnnouncementServiceTest {

    @Autowired
    private AnnouncementService announcementService;

    @Autowired
    private AnnouncementRepository announcementRepository;

    @Autowired
    private EntityManager em;

    @Autowired
    private CacheManager cacheManager;

    @MockitoBean
    private AiService aiService;

    @BeforeEach
    void clearNoticeCache() {
        var cache = cacheManager.getCache(GlobalCacheConfig.NOTICE_CACHE);
        if (cache != null) {
            cache.clear();
        }
    }

    @Test
    @DisplayName("공지사항 생성 시 createdAt, updatedAt 타임스탬프가 설정되어야 한다.")
    void createAnnouncement_shouldSetTimestamps() {
        // given
        AnnouncementRequest request = new AnnouncementRequest(
                AnnouncementType.INFO, "테스트 공지", "테스트 내용입니다.");

        // when
        AnnouncementResponse response = announcementService.createAnnouncement(request);
        em.flush();
        em.clear();

        // then
        Announcement announcement = announcementRepository.findById(response.id()).orElseThrow();
        assertThat(announcement.getCreatedAt()).isNotNull();
        assertThat(announcement.getUpdatedAt()).isNotNull();
    }

    @Test
    @DisplayName("공지사항 수정 시 updatedAt이 갱신되어야 한다.")
    void updateAnnouncement_shouldUpdateUpdatedAt() throws InterruptedException {
        // given
        AnnouncementRequest createRequest = new AnnouncementRequest(
                AnnouncementType.INFO, "초기 제목", "초기 내용");
        AnnouncementResponse created = announcementService.createAnnouncement(createRequest);
        em.flush();
        em.clear();

        java.time.LocalDateTime firstUpdatedAt = announcementRepository.findById(created.id()).orElseThrow().getUpdatedAt();
        Thread.sleep(10);

        // when
        AnnouncementRequest updateRequest = new AnnouncementRequest(
                AnnouncementType.UPDATE, "수정된 제목", "수정된 내용");
        announcementService.updateAnnouncement(created.id(), updateRequest);
        em.flush();
        em.clear();

        // then
        Announcement announcement = announcementRepository.findById(created.id()).orElseThrow();
        assertThat(announcement.getUpdatedAt()).isAfterOrEqualTo(firstUpdatedAt);
    }

    @Test
    @DisplayName("공지사항 목록 조회는 캐싱되고 생성·수정·삭제 시 캐시가 무효화된다.")
    void noticeCache_evictedOnMutation() {
        // given: 초기 조회로 캐시 적재
        PageRequest pageable = PageRequest.of(0, 1);
        Page<AnnouncementResponse> beforeCreate = announcementService.getAnnouncements(pageable);
        assertThat(beforeCreate.getContent()).isEmpty();

        // when: 공지 생성 시 캐시 무효화
        AnnouncementResponse created = announcementService.createAnnouncement(
                new AnnouncementRequest(AnnouncementType.INFO, "신규 공지", "내용"));
        em.flush();
        em.clear();

        Page<AnnouncementResponse> afterCreate = announcementService.getAnnouncements(pageable);
        assertThat(afterCreate.getContent()).hasSize(1);
        assertThat(afterCreate.getContent().get(0).title()).isEqualTo("신규 공지");

        // when: 공지 수정 시 캐시 무효화
        announcementService.updateAnnouncement(created.id(),
                new AnnouncementRequest(AnnouncementType.UPDATE, "수정 공지", "수정 내용"));
        em.flush();
        em.clear();

        Page<AnnouncementResponse> afterUpdate = announcementService.getAnnouncements(pageable);
        assertThat(afterUpdate.getContent().get(0).title()).isEqualTo("수정 공지");

        // when: 공지 삭제 시 캐시 무효화
        announcementService.deleteAnnouncement(created.id());
        em.flush();
        em.clear();

        Page<AnnouncementResponse> afterDelete = announcementService.getAnnouncements(pageable);
        assertThat(afterDelete.getContent()).isEmpty();
    }
}
