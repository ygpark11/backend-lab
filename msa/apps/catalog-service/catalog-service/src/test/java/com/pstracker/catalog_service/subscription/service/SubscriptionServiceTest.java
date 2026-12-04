package com.pstracker.catalog_service.subscription.service;

import com.pstracker.catalog_service.ai.service.AiService;
import com.pstracker.catalog_service.subscription.domain.PsPlusMonthlyHistory;
import com.pstracker.catalog_service.subscription.domain.PsPlusPricing;
import com.pstracker.catalog_service.subscription.domain.PsPlusTier;
import com.pstracker.catalog_service.subscription.dto.PsPlusBenefitCollectRequest;
import com.pstracker.catalog_service.subscription.dto.PsPlusCollectRequest;
import com.pstracker.catalog_service.subscription.dto.PsPlusPricingResponse;
import com.pstracker.catalog_service.subscription.event.PsPlusDiscountEvent;
import com.pstracker.catalog_service.subscription.repository.PsPlusHistoryRepository;
import com.pstracker.catalog_service.subscription.repository.PsPlusMonthlyHistoryRepository;
import com.pstracker.catalog_service.subscription.repository.PsPlusPricingRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
@RecordApplicationEvents
class SubscriptionServiceTest {

    @Autowired private SubscriptionService subscriptionService;
    @Autowired private PsPlusPricingRepository psPlusPricingRepository;
    @Autowired private PsPlusHistoryRepository psPlusHistoryRepository;
    @Autowired private PsPlusMonthlyHistoryRepository psPlusMonthlyHistoryRepository;
    @Autowired private EntityManager em;
    @Autowired private ApplicationEvents applicationEvents;

    @MockitoBean private AiService aiService;

    // ==================== 기존 테스트 (유지) ====================

    @Test
    @DisplayName("PS Plus 가격 최초 적재 시 PsPlusPricing의 updatedAt이 설정되어야 한다.")
    void upsertPsPlusPrices_newInsert_shouldSetUpdatedAt() {
        subscriptionService.upsertPsPlusPrices(buildRequest(PsPlusTier.ESSENTIAL, 6500, 17000, 57000));
        em.flush(); em.clear();

        PsPlusPricing pricing = psPlusPricingRepository.findByTier(PsPlusTier.ESSENTIAL).orElseThrow();
        assertThat(pricing.getUpdatedAt()).isNotNull();
    }

    @Test
    @DisplayName("PS Plus 가격 변경 시 PsPlusPricing의 updatedAt이 갱신되어야 한다.")
    void upsertPsPlusPrices_priceChange_shouldUpdateUpdatedAt() throws InterruptedException {
        subscriptionService.upsertPsPlusPrices(buildRequest(PsPlusTier.SPECIAL, 10500, 27500, 89000));
        em.flush(); em.clear();

        LocalDateTime firstUpdatedAt = psPlusPricingRepository.findByTier(PsPlusTier.SPECIAL).orElseThrow().getUpdatedAt();
        Thread.sleep(10);

        subscriptionService.upsertPsPlusPrices(buildRequest(PsPlusTier.SPECIAL, 10500, 27500, 44500));
        em.flush(); em.clear();

        PsPlusPricing updated = psPlusPricingRepository.findByTier(PsPlusTier.SPECIAL).orElseThrow();
        assertThat(updated.getUpdatedAt()).isAfterOrEqualTo(firstUpdatedAt);
    }

    @Test
    @DisplayName("PS Plus 혜택 수집 시 PsPlusMonthlyHistory의 createdAt, updatedAt이 설정되어야 한다.")
    void collectPsPlusBenefits_shouldSetTimestamps() {
        PsPlusBenefitCollectRequest request = new PsPlusBenefitCollectRequest(
                List.of(new PsPlusBenefitCollectRequest.BenefitGameDto(
                        PsPlusMonthlyHistory.BenefitType.ESSENTIAL,
                        "BENEFIT-TEST-001", "무료 게임", "http://img.com/free.jpg", "free-game"
                ))
        );
        subscriptionService.collectPsPlusBenefits(request);
        em.flush(); em.clear();

        PsPlusMonthlyHistory history = psPlusMonthlyHistoryRepository.findAll().stream()
                .filter(h -> h.getPsStoreId().equals("BENEFIT-TEST-001"))
                .findFirst().orElseThrow();
        assertThat(history.getCreatedAt()).isNotNull();
        assertThat(history.getUpdatedAt()).isNotNull();
    }

    // ==================== 조회 응답 (TierPriceDto) 테스트 ====================

    @Test
    @DisplayName("PS Plus 가격 데이터가 비어 있으면 null 대신 빈 DTO를 반환한다.")
    void getLatestPricing_emptyTable_returnsEmptyDto() {
        subscriptionService.refreshPsPlusPricingCache();
        psPlusPricingRepository.deleteAll();
        em.flush(); em.clear();

        PsPlusPricingResponse response = subscriptionService.getLatestPricing();

        assertThat(response).isNotNull();
        assertThat(response.hasPricingData()).isFalse();
        assertThat(response.isPromotionActive()).isFalse();
        assertThat(response.pricingData()).isEmpty();
    }

    @Test
    @DisplayName("정가 == 판매가(프로모션 없음) 시 TierPriceDto에 할인 정보가 없어야 한다.")
    void getLatestPricing_noPromotion_noDiscountInDto() {
        // given: 1M/3M/12M 모두 정가 == 판매가
        subscriptionService.upsertPsPlusPrices(
                buildRequest(PsPlusTier.ESSENTIAL, 6500, 17000, 57000, 6500, 17000, 57000));
        em.flush(); em.clear();

        // when
        PsPlusPricingResponse response = subscriptionService.getLatestPricing();
        PsPlusPricingResponse.TierPriceDto dto =
                response.pricingData().get(PsPlusTier.ESSENTIAL);

        // then: 정가 노출, 할인 정보 없음
        assertThat(response.isPromotionActive()).isFalse();
        assertThat(response.promotionDiscountRate()).isEqualTo(0);
        assertThat(dto.price12Month()).isEqualTo(57000);
        assertThat(dto.discountPrice12Month()).isNull();
        assertThat(dto.discountRate12Month()).isEqualTo(0);
        assertThat(dto.discountPrice1Month()).isNull();
        assertThat(dto.discountRate1Month()).isEqualTo(0);
    }

    @Test
    @DisplayName("12개월만 프로모션 중일 때 12개월만 할인 정보가 노출되고 1/3개월은 정가만 노출된다.")
    void getLatestPricing_promotionOnly12Month_correctDiscountDto() {
        // given: 1M/3M 정가, 12M만 할인 (57,000 → 28,500 = 50%)
        subscriptionService.upsertPsPlusPrices(
                buildRequest(PsPlusTier.ESSENTIAL, 6500, 17000, 28500, 6500, 17000, 57000));
        em.flush(); em.clear();

        // when
        PsPlusPricingResponse response = subscriptionService.getLatestPricing();
        PsPlusPricingResponse.TierPriceDto dto =
                response.pricingData().get(PsPlusTier.ESSENTIAL);

        // then - 최상위 프로모션 요약 반영
        assertThat(response.isPromotionActive()).isTrue();
        assertThat(response.promotionDiscountRate()).isEqualTo(50);

        // then - 12개월: 정가 노출, 할인가/할인율 정상
        assertThat(dto.price12Month()).isEqualTo(57000);
        assertThat(dto.discountPrice12Month()).isEqualTo(28500);
        assertThat(dto.discountRate12Month()).isEqualTo(50);

        // then - 1개월/3개월: 할인 정보 없음
        assertThat(dto.discountPrice1Month()).isNull();
        assertThat(dto.discountRate1Month()).isEqualTo(0);
        assertThat(dto.discountPrice3Month()).isNull();
        assertThat(dto.discountRate3Month()).isEqualTo(0);
    }

    @Test
    @DisplayName("할인율은 (정가 - 할인가) / 정가 * 100 반올림으로 계산된다.")
    void getLatestPricing_discountRate_roundedCorrectly() {
        // given: 정가 89,000 할인가 58,900 → (89000-58900)/89000 = 33.82...% → 34%
        subscriptionService.upsertPsPlusPrices(
                buildRequest(PsPlusTier.SPECIAL, 10500, 27500, 58900, 10500, 27500, 89000));
        em.flush(); em.clear();

        // when
        PsPlusPricingResponse.TierPriceDto dto =
                subscriptionService.getLatestPricing().pricingData().get(PsPlusTier.SPECIAL);

        // then
        assertThat(dto.discountRate12Month()).isEqualTo(34);
    }

    // ==================== 수집 중복 방지 (isSamePrice) 테스트 ====================

    @Test
    @DisplayName("판매가와 정가 모두 동일하면 이력이 추가로 적재되지 않는다.")
    void upsertPsPlusPrices_samePriceAndOriginal_noAdditionalHistory() {
        // given: 최초 적재
        subscriptionService.upsertPsPlusPrices(
                buildRequest(PsPlusTier.ESSENTIAL, 6500, 17000, 57000, 6500, 17000, 57000));
        em.flush(); em.clear();
        long countAfterFirst = psPlusHistoryRepository.count();

        // when: 동일 가격/정가 재수집
        subscriptionService.upsertPsPlusPrices(
                buildRequest(PsPlusTier.ESSENTIAL, 6500, 17000, 57000, 6500, 17000, 57000));
        em.flush(); em.clear();

        // then: 이력 추가 없음
        assertThat(psPlusHistoryRepository.count()).isEqualTo(countAfterFirst);
    }

    @Test
    @DisplayName("판매가는 동일하나 정가만 변경(소니 공식 가격 인상)되면 이력이 적재된다.")
    void upsertPsPlusPrices_originalPriceChangedOnly_historyRecorded() {
        // given: 최초 적재 (정가 == 판매가)
        subscriptionService.upsertPsPlusPrices(
                buildRequest(PsPlusTier.DELUXE, 13000, 33000, 109000, 13000, 33000, 109000));
        em.flush(); em.clear();
        long countAfterFirst = psPlusHistoryRepository.count();

        // when: 판매가 동일, 12개월 정가만 인상
        subscriptionService.upsertPsPlusPrices(
                buildRequest(PsPlusTier.DELUXE, 13000, 33000, 109000, 13000, 33000, 139000));
        em.flush(); em.clear();

        // then: 정가 변경 감지 → 이력 1건 추가, PsPlusPricing 정가 갱신
        assertThat(psPlusHistoryRepository.count()).isEqualTo(countAfterFirst + 1);
        PsPlusPricing pricing = psPlusPricingRepository.findByTier(PsPlusTier.DELUXE).orElseThrow();
        assertThat(pricing.getOriginalPrice12Month()).isEqualTo(139000);
    }

    @Test
    @DisplayName("프로모션 시작(판매가 인하) 시 이력이 적재된다.")
    void upsertPsPlusPrices_promotionStart_historyRecorded() {
        // given: 평시
        subscriptionService.upsertPsPlusPrices(
                buildRequest(PsPlusTier.ESSENTIAL, 6500, 17000, 57000, 6500, 17000, 57000));
        em.flush(); em.clear();
        long countAfterNormal = psPlusHistoryRepository.count();

        // when: 12개월 프로모션 시작
        subscriptionService.upsertPsPlusPrices(
                buildRequest(PsPlusTier.ESSENTIAL, 6500, 17000, 28500, 6500, 17000, 57000));
        em.flush(); em.clear();

        // then: 이력 1건 추가
        assertThat(psPlusHistoryRepository.count()).isEqualTo(countAfterNormal + 1);
    }

    @Test
    @DisplayName("프로모션 중 동일 가격 재수집 시 이력이 추가되지 않는다.")
    void upsertPsPlusPrices_duringPromotion_samePrice_noAdditionalHistory() {
        // given: 프로모션 적재
        subscriptionService.upsertPsPlusPrices(
                buildRequest(PsPlusTier.ESSENTIAL, 6500, 17000, 28500, 6500, 17000, 57000));
        em.flush(); em.clear();
        long countAfterPromo = psPlusHistoryRepository.count();

        // when: 동일 가격 재수집 (크롤러 중복 실행)
        subscriptionService.upsertPsPlusPrices(
                buildRequest(PsPlusTier.ESSENTIAL, 6500, 17000, 28500, 6500, 17000, 57000));
        em.flush(); em.clear();

        // then: 이력 추가 없음
        assertThat(psPlusHistoryRepository.count()).isEqualTo(countAfterPromo);
    }

    // ==================== 차트 이력 discountRate 테스트 ====================

    @Test
    @DisplayName("이력의 originalPrice가 없으면(크롤러 업데이트 전) 차트 discountRate는 0이다.")
    void getLatestPricing_historyWithoutOriginalPrice_discountRateIsZero() {
        // given: originalPrice 미포함 수집
        subscriptionService.upsertPsPlusPrices(buildRequest(PsPlusTier.ESSENTIAL, 6500, 17000, 28500));
        em.flush(); em.clear();

        // when
        List<PsPlusPricingResponse.PsPlusPriceHistoryDto> history =
                subscriptionService.getLatestPricing()
                        .historyData().get(PsPlusTier.ESSENTIAL).get("price12Month");

        // then: originalPrice fallback = price → discountRate = 0
        assertThat(history).isNotEmpty();
        assertThat(history.get(0).discountRate()).isEqualTo(0);
    }

    @Test
    @DisplayName("이력의 originalPrice가 있으면 차트 discountRate가 정확하게 계산된다.")
    void getLatestPricing_historyWithOriginalPrice_discountRateCorrect() {
        // given: originalPrice 포함 수집 (57,000 → 28,500 = 50%)
        subscriptionService.upsertPsPlusPrices(
                buildRequest(PsPlusTier.ESSENTIAL, 6500, 17000, 28500, 6500, 17000, 57000));
        em.flush(); em.clear();

        // when
        List<PsPlusPricingResponse.PsPlusPriceHistoryDto> history =
                subscriptionService.getLatestPricing()
                        .historyData().get(PsPlusTier.ESSENTIAL).get("price12Month");

        // then: (57000 - 28500) / 57000 * 100 = 50%
        assertThat(history).isNotEmpty();
        assertThat(history.get(0).price()).isEqualTo(28500);
        assertThat(history.get(0).discountRate()).isEqualTo(50);
    }

    // ==================== 상태 전이(정가/할인가 × 가격/종료일) 이력·알림 테스트 ====================

    @Test
    @DisplayName("[최초 적재] 할인가로 최초 적재되어도 할인 시작 알림은 발송되지 않는다.")
    void transition_initialInsertWithDiscount_noEvent() {
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 12000, 31000, 69120, 12000, 31000, 86400,
                null, null, LocalDate.of(2026, 11, 30)));
        em.flush(); em.clear();

        assertThat(applicationEvents.stream(PsPlusDiscountEvent.class).count()).isEqualTo(0);
    }

    @Test
    @DisplayName("[정가 → 할인가] 종료일 유무와 무관하게 이력이 1건 적재되고 할인 시작 이벤트가 1회 발행된다.")
    void transition_normalToDiscount_recordsHistoryAndPublishesEvent() {
        // given: 정가 상태 (ESSENTIAL, SPECIAL)
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 12000, 31000, 86400, 12000, 31000, 86400, null, null, null));
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.SPECIAL, 18000, 50500, 145800, 18000, 50500, 145800, null, null, null));
        em.flush(); em.clear();
        long historyBefore = psPlusHistoryRepository.count();

        // when 1: ESSENTIAL 정가 → 할인가 (종료일 포함)
        LocalDate endDate = LocalDate.of(2026, 11, 30);
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 12000, 31000, 69120, 12000, 31000, 86400, null, null, endDate));
        // when 2: SPECIAL 정가 → 할인가 (종료일 없음, 11/17 실제 케이스)
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.SPECIAL, 18000, 50500, 109350, 18000, 50500, 145800, null, null, null));
        em.flush(); em.clear();

        // then
        assertThat(psPlusHistoryRepository.count()).isEqualTo(historyBefore + 2);
        assertThat(applicationEvents.stream(PsPlusDiscountEvent.class).count()).isEqualTo(2);

        PsPlusPricing essential = psPlusPricingRepository.findByTier(PsPlusTier.ESSENTIAL).orElseThrow();
        assertThat(essential.getPrice12Month()).isEqualTo(69120);
        assertThat(essential.getSaleEndDate12Month()).isEqualTo(endDate);

        PsPlusPricing special = psPlusPricingRepository.findByTier(PsPlusTier.SPECIAL).orElseThrow();
        assertThat(special.getPrice12Month()).isEqualTo(109350);
        assertThat(special.getSaleEndDate12Month()).isNull();
    }

    @Test
    @DisplayName("[정가 → 할인가] 3개 티어 동시 할인 시작 시 이벤트는 1회만 발행된다.")
    void transition_normalToDiscount_multiTier_publishesSingleEvent() {
        // given: 3개 티어 정가
        subscriptionService.upsertPsPlusPrices(new PsPlusCollectRequest(Map.of(
                PsPlusTier.ESSENTIAL, tierReq(12000, 31000, 86400, 12000, 31000, 86400, null, null, null),
                PsPlusTier.SPECIAL,   tierReq(18000, 50500, 145800, 18000, 50500, 145800, null, null, null),
                PsPlusTier.DELUXE,    tierReq(21000, 59500, 171000, 21000, 59500, 171000, null, null, null)
        )));
        em.flush(); em.clear();
        long historyBefore = psPlusHistoryRepository.count();

        // when: 3개 티어 동시 할인 시작
        subscriptionService.upsertPsPlusPrices(new PsPlusCollectRequest(Map.of(
                PsPlusTier.ESSENTIAL, tierReq(12000, 31000, 69120, 12000, 31000, 86400, null, null, null),
                PsPlusTier.SPECIAL,   tierReq(18000, 50500, 109350, 18000, 50500, 145800, null, null, null),
                PsPlusTier.DELUXE,    tierReq(21000, 59500, 114570, 21000, 59500, 171000, null, null, null)
        )));
        em.flush(); em.clear();

        // then
        assertThat(psPlusHistoryRepository.count()).isEqualTo(historyBefore + 3);
        assertThat(applicationEvents.stream(PsPlusDiscountEvent.class).count()).isEqualTo(1);
    }

    @Test
    @DisplayName("[할인가 → 정가] 종료일 유무와 무관하게 이력이 적재되고 할인 시작 이벤트는 발행되지 않는다.")
    void transition_discountToNormal_recordsHistoryAndNoEvent() {
        // given: 할인 상태 (ESSENTIAL 미래 종료일 있음, SPECIAL 종료일 없음)
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 12000, 31000, 69120, 12000, 31000, 86400,
                null, null, LocalDate.now(java.time.ZoneId.of("Asia/Seoul")).plusDays(5)));
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.SPECIAL, 18000, 50500, 109350, 18000, 50500, 145800,
                null, null, null));
        em.flush(); em.clear();
        long historyBefore = psPlusHistoryRepository.count();

        // when: 정가 복귀
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 12000, 31000, 86400, 12000, 31000, 86400, null, null, null));
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.SPECIAL, 18000, 50500, 145800, 18000, 50500, 145800, null, null, null));
        em.flush(); em.clear();

        // then
        assertThat(psPlusHistoryRepository.count()).isEqualTo(historyBefore + 2);
        assertThat(applicationEvents.stream(PsPlusDiscountEvent.class).count()).isEqualTo(0);

        PsPlusPricing essential = psPlusPricingRepository.findByTier(PsPlusTier.ESSENTIAL).orElseThrow();
        assertThat(essential.getPrice12Month()).isEqualTo(86400);
        assertThat(essential.getSaleEndDate12Month()).isNull();
    }

    @Test
    @DisplayName("[정가 → 정가] 공식 가격 인상 시 이력이 적재되지만 할인 이벤트는 발행되지 않는다.")
    void transition_normalToNormal_msrpIncrease_recordsHistoryAndNoEvent() {
        // given: 기존 정가
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 12000, 31000, 86400, 12000, 31000, 86400, null, null, null));
        em.flush(); em.clear();
        long historyBefore = psPlusHistoryRepository.count();

        // when: 정가 인상 (판매가 == 정가 유지)
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 13000, 34000, 96000, 13000, 34000, 96000, null, null, null));
        em.flush(); em.clear();

        // then
        assertThat(psPlusHistoryRepository.count()).isEqualTo(historyBefore + 1);
        assertThat(applicationEvents.stream(PsPlusDiscountEvent.class).count()).isEqualTo(0);
        assertThat(psPlusPricingRepository.findByTier(PsPlusTier.ESSENTIAL).orElseThrow().getPrice12Month())
                .isEqualTo(96000);
    }

    @Test
    @DisplayName("[정가 → 정가] 가격 동일하고 종료일만 변경된 경우 이력과 알림 모두 발생하지 않는다.")
    void transition_normalToNormal_endDateOnlyChanged_noHistoryNoEvent() {
        // given
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 12000, 31000, 86400, 12000, 31000, 86400, null, null, null));
        em.flush(); em.clear();
        long historyBefore = psPlusHistoryRepository.count();

        // when: 종료일만 변동
        LocalDate strayEndDate = LocalDate.of(2026, 12, 31);
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 12000, 31000, 86400, 12000, 31000, 86400, null, null, strayEndDate));
        em.flush(); em.clear();

        // then
        assertThat(psPlusHistoryRepository.count()).isEqualTo(historyBefore);
        assertThat(applicationEvents.stream(PsPlusDiscountEvent.class).count()).isEqualTo(0);
        assertThat(psPlusPricingRepository.findByTier(PsPlusTier.ESSENTIAL).orElseThrow().getSaleEndDate12Month())
                .isEqualTo(strayEndDate);
    }

    @Test
    @DisplayName("[할인가 → 할인가] 9/19 재현: 할인 중 유효한 종료일이 있는데 null 수신 시 기존 종료일을 보존하고 이력·알림도 발생하지 않는다.")
    void transition_discountToDiscount_activeEndDatePreservedWhenIncomingNull() {
        // given: 할인 시작 + 아직 지나지 않은 마감일 (오늘 + 10일)
        LocalDate activeEndDate = LocalDate.now(java.time.ZoneId.of("Asia/Seoul")).plusDays(10);
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 12000, 31000, 73440, 12000, 31000, 86400,
                null, null, activeEndDate));
        em.flush(); em.clear();
        long historyBefore = psPlusHistoryRepository.count();

        // when: 다음 날 동일 할인가 + 종료일 null로 수집
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 12000, 31000, 73440, 12000, 31000, 86400,
                null, null, null));
        em.flush(); em.clear();

        // then: 기존 유효 종료일이 null로 지워지지 않고 보존되며, 이력·알림 모두 발생하지 않음
        PsPlusPricing updated = psPlusPricingRepository.findByTier(PsPlusTier.ESSENTIAL).orElseThrow();
        assertThat(updated.getPrice12Month()).isEqualTo(73440);
        assertThat(updated.getSaleEndDate12Month()).isEqualTo(activeEndDate);
        assertThat(psPlusHistoryRepository.count()).isEqualTo(historyBefore);
        assertThat(applicationEvents.stream(PsPlusDiscountEvent.class).count()).isEqualTo(0);
    }

    @Test
    @DisplayName("[할인가 → 할인가] 기존 종료일이 이미 만료된 상태에서 null 수신 시 종료일은 null로 정리되고 이력·알림은 발생하지 않는다.")
    void transition_discountToDiscount_expiredEndDateClearedWhenIncomingNull() {
        // given: 마감일이 이미 어제로 지난 상태
        LocalDate expiredEndDate = LocalDate.now(java.time.ZoneId.of("Asia/Seoul")).minusDays(1);
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 12000, 31000, 73440, 12000, 31000, 86400,
                null, null, expiredEndDate));
        em.flush(); em.clear();
        long historyBefore = psPlusHistoryRepository.count();

        // when: 동일 할인가 + 종료일 null로 수집
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 12000, 31000, 73440, 12000, 31000, 86400,
                null, null, null));
        em.flush(); em.clear();

        // then: 만료된 종료일은 null로 정리되고, 이력 중복·알림 재발송 없음
        PsPlusPricing updated = psPlusPricingRepository.findByTier(PsPlusTier.ESSENTIAL).orElseThrow();
        assertThat(updated.getPrice12Month()).isEqualTo(73440);
        assertThat(updated.getSaleEndDate12Month()).isNull();
        assertThat(psPlusHistoryRepository.count()).isEqualTo(historyBefore);
        assertThat(applicationEvents.stream(PsPlusDiscountEvent.class).count()).isEqualTo(0);
    }

    @Test
    @DisplayName("[할인가 → 할인가] 종료일 뒤늦게 추가(null→날짜) 또는 연장(날짜→연장날짜) 시 이력·알림은 발생하지 않는다.")
    void transition_discountToDiscount_endDateAddedOrExtended_noDuplicateHistoryNoEvent() {
        // given: 종료일 없이 할인 시작
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 12000, 31000, 69120, 12000, 31000, 86400, null, null, null));
        em.flush(); em.clear();
        long historyBefore = psPlusHistoryRepository.count();

        // when 1: 종료일 뒤늦게 채워짐 (null → 2026-11-30)
        LocalDate initialEnd = LocalDate.of(2026, 11, 30);
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 12000, 31000, 69120, 12000, 31000, 86400, null, null, initialEnd));
        em.flush(); em.clear();

        assertThat(psPlusPricingRepository.findByTier(PsPlusTier.ESSENTIAL).orElseThrow().getSaleEndDate12Month())
                .isEqualTo(initialEnd);

        // when 2: 할인 기간 연장 (2026-11-30 → 2026-12-03)
        LocalDate extendedEnd = LocalDate.of(2026, 12, 3);
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 12000, 31000, 69120, 12000, 31000, 86400, null, null, extendedEnd));
        em.flush(); em.clear();

        // then
        assertThat(psPlusPricingRepository.findByTier(PsPlusTier.ESSENTIAL).orElseThrow().getSaleEndDate12Month())
                .isEqualTo(extendedEnd);
        assertThat(psPlusHistoryRepository.count()).isEqualTo(historyBefore);
        assertThat(applicationEvents.stream(PsPlusDiscountEvent.class).count()).isEqualTo(0);
    }

    @Test
    @DisplayName("[할인가 → 할인가] 할인 도중 추가 인하 시 이력은 적재되지만 할인 시작 이벤트는 중복 발행되지 않는다.")
    void transition_discountToDiscount_deeperDiscount_recordsHistoryAndNoEvent() {
        // given: 15% 할인 중 (86,400 → 73,440)
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 12000, 31000, 73440, 12000, 31000, 86400,
                null, null, LocalDate.of(2026, 11, 30)));
        em.flush(); em.clear();
        long historyBefore = psPlusHistoryRepository.count();

        // when: 20% 할인으로 추가 인하 (86,400 → 69,120)
        subscriptionService.upsertPsPlusPrices(buildRequest(
                PsPlusTier.ESSENTIAL, 12000, 31000, 69120, 12000, 31000, 86400,
                null, null, LocalDate.of(2026, 11, 30)));
        em.flush(); em.clear();

        // then: 가격 변동 이력은 기록되지만, 이미 할인 중이었으므로 할인 시작 이벤트 미발행
        assertThat(psPlusPricingRepository.findByTier(PsPlusTier.ESSENTIAL).orElseThrow().getPrice12Month())
                .isEqualTo(69120);
        assertThat(psPlusHistoryRepository.count()).isEqualTo(historyBefore + 1);
        assertThat(applicationEvents.stream(PsPlusDiscountEvent.class).count()).isEqualTo(0);
    }

    // ==================== 헬퍼 ====================

    /** originalPrice/saleEndDate 없이 수집 (크롤러 업데이트 전 기존 방식) */
    private PsPlusCollectRequest buildRequest(PsPlusTier tier, int p1m, int p3m, int p12m) {
        return buildRequest(tier, p1m, p3m, p12m, null, null, null, null, null, null);
    }

    /** originalPrice 포함, saleEndDate 없이 수집 */
    private PsPlusCollectRequest buildRequest(PsPlusTier tier,
                                              int p1m, int p3m, int p12m,
                                              Integer orig1m, Integer orig3m, Integer orig12m) {
        return buildRequest(tier, p1m, p3m, p12m, orig1m, orig3m, orig12m, null, null, null);
    }

    /** originalPrice + saleEndDate 포함 수집 */
    private PsPlusCollectRequest buildRequest(PsPlusTier tier,
                                              int p1m, int p3m, int p12m,
                                              Integer orig1m, Integer orig3m, Integer orig12m,
                                              LocalDate sed1m, LocalDate sed3m, LocalDate sed12m) {
        return new PsPlusCollectRequest(Map.of(tier, tierReq(p1m, p3m, p12m, orig1m, orig3m, orig12m, sed1m, sed3m, sed12m)));
    }

    private PsPlusCollectRequest.TierPriceReq tierReq(int p1m, int p3m, int p12m,
                                                      Integer orig1m, Integer orig3m, Integer orig12m,
                                                      LocalDate sed1m, LocalDate sed3m, LocalDate sed12m) {
        return PsPlusCollectRequest.TierPriceReq.builder()
                .price1Month(p1m)
                .price3Month(p3m)
                .price12Month(p12m)
                .originalPrice1Month(orig1m)
                .originalPrice3Month(orig3m)
                .originalPrice12Month(orig12m)
                .saleEndDate1Month(sed1m)
                .saleEndDate3Month(sed3m)
                .saleEndDate12Month(sed12m)
                .build();
    }
}
