package com.pstracker.catalog_service.global.config;

import com.google.auth.oauth2.GoogleCredentials;
import com.google.firebase.FirebaseApp;
import jakarta.annotation.PostConstruct;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Configuration;

import java.io.IOException;
import java.lang.reflect.Method;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class FirebaseConfigTest {

    @BeforeEach
    @AfterEach
    void cleanUpFirebaseApps() {
        for (FirebaseApp app : List.copyOf(FirebaseApp.getApps())) {
            app.delete();
        }
    }

    @Test
    @DisplayName("FirebaseConfig.init()은 Spring 7이 인식하는 jakarta.annotation.PostConstruct를 사용해야 한다")
    void initMethod_ShouldUseJakartaPostConstruct() throws NoSuchMethodException {
        Method initMethod = FirebaseConfig.class.getDeclaredMethod("init");

        assertThat(initMethod.isAnnotationPresent(PostConstruct.class)).isTrue();
    }

    @Test
    @DisplayName("Spring 컨테이너 기동 시 FirebaseConfig.init()이 자동 호출되어 DEFAULT FirebaseApp이 초기화되어야 한다")
    void springContextStartup_ShouldInvokePostConstructAndInitializeFirebaseApp() {
        StubSuccessFirebaseConfig.reset();

        try (AnnotationConfigApplicationContext context =
                     new AnnotationConfigApplicationContext(StubSuccessFirebaseConfig.class)) {
            assertThat(context.getBean(StubSuccessFirebaseConfig.class)).isNotNull();
            assertThat(StubSuccessFirebaseConfig.loadCallCount.get()).isEqualTo(1);
            assertThat(FirebaseApp.getApps()).hasSize(1);
            assertThat(FirebaseApp.getInstance().getName()).isEqualTo(FirebaseApp.DEFAULT_APP_NAME);
        }
    }

    @Test
    @DisplayName("인증 파일 로드 실패(IOException) 시에도 앱 기동이 중단되지 않아야 한다")
    void springContextStartup_WhenCredentialsMissing_ShouldNotFailContextStartup() {
        StubFailureFirebaseConfig.reset();

        try (AnnotationConfigApplicationContext context =
                     new AnnotationConfigApplicationContext(StubFailureFirebaseConfig.class)) {
            assertThat(context.getBean(StubFailureFirebaseConfig.class)).isNotNull();
            assertThat(StubFailureFirebaseConfig.loadCallCount.get()).isEqualTo(1);
            assertThat(FirebaseApp.getApps()).isEmpty();
        }
    }

    @Configuration
    static class StubSuccessFirebaseConfig extends FirebaseConfig {
        static final AtomicInteger loadCallCount = new AtomicInteger();

        static void reset() {
            loadCallCount.set(0);
        }

        @Override
        protected GoogleCredentials loadCredentials() {
            loadCallCount.incrementAndGet();
            return mock(GoogleCredentials.class);
        }
    }

    @Configuration
    static class StubFailureFirebaseConfig extends FirebaseConfig {
        static final AtomicInteger loadCallCount = new AtomicInteger();

        static void reset() {
            loadCallCount.set(0);
        }

        @Override
        protected GoogleCredentials loadCredentials() throws IOException {
            loadCallCount.incrementAndGet();
            throw new IOException("test missing firebase-service-account.json");
        }
    }
}
