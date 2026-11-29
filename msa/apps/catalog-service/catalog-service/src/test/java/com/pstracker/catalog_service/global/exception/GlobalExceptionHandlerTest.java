package com.pstracker.catalog_service.global.exception;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import static org.assertj.core.api.Assertions.assertThat;

class GlobalExceptionHandlerTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();

    @Test
    @DisplayName("BusinessException은 ErrorCode의 HTTP 상태코드와 메시지를 반환한다")
    void handleBusinessException_returnsErrorCodeStatusAndMessage() {
        BusinessException ex = new BusinessException(ErrorCode.GAME_NOT_FOUND, "게임을 찾을 수 없습니다. id=42");

        ResponseEntity<ErrorResponse> response = handler.handleBusinessException(ex);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().message()).isEqualTo("게임을 찾을 수 없습니다. id=42");
    }

    @Test
    @DisplayName("JSON 파싱 오류와 필수 파라미터 누락은 500 대신 400 Bad Request를 반환한다")
    void handleMalformedBodyAndMissingParam_returns400() {
        ResponseEntity<ErrorResponse> bodyRes = handler.handleHttpMessageNotReadableException(
                new HttpMessageNotReadableException("bad json", (org.springframework.http.HttpInputMessage) null));
        assertThat(bodyRes.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(bodyRes.getBody()).isNotNull();

        ResponseEntity<ErrorResponse> paramRes = handler.handleMissingServletRequestParameterException(
                new MissingServletRequestParameterException("q", "String"));
        assertThat(paramRes.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(paramRes.getBody()).isNotNull();
        assertThat(paramRes.getBody().message()).contains("q");
    }

    @Test
    @DisplayName("없는 경로(404)와 미지원 HTTP 메서드(405)는 500 대신 각각 404/405를 반환한다")
    void handleNotFoundAndMethodNotAllowed_returns404And405() {
        ResponseEntity<ErrorResponse> notFoundRes = handler.handleNoResourceFoundException(
                new NoResourceFoundException(HttpMethod.GET, "/wp-login.php", "/wp-login.php"));
        assertThat(notFoundRes.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(notFoundRes.getBody()).isNotNull();

        ResponseEntity<ErrorResponse> methodNotAllowedRes = handler.handleMethodNotSupportedException(
                new HttpRequestMethodNotSupportedException("DELETE"));
        assertThat(methodNotAllowedRes.getStatusCode()).isEqualTo(HttpStatus.METHOD_NOT_ALLOWED);
        assertThat(methodNotAllowedRes.getBody()).isNotNull();
        assertThat(methodNotAllowedRes.getBody().message()).contains("DELETE");
    }

    @Test
    @DisplayName("예상하지 못한 Exception은 500 Internal Server Error와 안전한 기본 메시지를 반환한다")
    void handleUnexpectedException_returns500WithGenericMessage() {
        RuntimeException ex = new NullPointerException("sensitive internal detail");

        ResponseEntity<ErrorResponse> response = handler.handleUnexpectedException(ex);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().message()).isEqualTo("서버 내부 오류가 발생했습니다.");
    }
}
