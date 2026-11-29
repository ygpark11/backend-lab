package com.pstracker.catalog_service.notification.service;

import com.google.firebase.FirebaseApp;
import com.pstracker.catalog_service.member.domain.Member;
import com.pstracker.catalog_service.notification.domain.FcmToken;
import com.pstracker.catalog_service.notification.repository.FcmTokenRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class FcmServiceTest {

    @InjectMocks
    private FcmService fcmService;

    @Mock
    private FcmTokenRepository fcmTokenRepository;

    @BeforeEach
    @AfterEach
    void cleanUpFirebaseApps() {
        for (FirebaseApp app : List.copyOf(FirebaseApp.getApps())) {
            app.delete();
        }
    }

    @Test
    @DisplayName("토큰 목록이 비어 있으면 0을 반환해야 한다")
    void sendMulticastMessage_EmptyTokens_ReturnsZero() {
        int result = fcmService.sendMulticastMessage(List.of(), "title", "body", Map.of("url", "/games"));

        assertThat(result).isZero();
        verifyNoInteractions(fcmTokenRepository);
    }

    @Test
    @DisplayName("FirebaseApp이 미초기화 상태이면 예외를 던지지 않고 0을 반환하며 토큰을 삭제하지 않아야 한다")
    void sendMulticastMessage_WhenFirebaseNotInitialized_ReturnsZeroWithoutDeletingTokens() {
        Member member = mock(Member.class);
        lenient().when(member.isNightModeEnabled()).thenReturn(false);

        FcmToken token = mock(FcmToken.class);
        lenient().when(token.getMember()).thenReturn(member);
        lenient().when(token.getToken()).thenReturn("sample-token");

        int result = fcmService.sendMulticastMessage(List.of(token), "할인 마감 임박!", "테스트 본문", Map.of("url", "/games"));

        assertThat(result).isZero();
        verify(fcmTokenRepository, never()).deleteAll(any());
    }
}
