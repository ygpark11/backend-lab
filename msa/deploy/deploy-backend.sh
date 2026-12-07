#!/usr/bin/env bash
# PS-Tracker Backend (catalog-service) Blue-Green 무중단 배포 스크립트
# Usage: ./deploy/deploy-backend.sh [IMAGE_TAG]

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "${SCRIPT_DIR}/common.sh"

IMAGE_TAG="${1:-latest}"
DRAIN_SECONDS="${DRAIN_SECONDS:-8}"

backend_smoke_test() {
    local container="$1"

    log "스모크 테스트 및 캐시 워밍 실행 (${container})..."

    # 1. Actuator Health UP 검증
    docker exec "${container}" bash -c \
        "exec 3<>/dev/tcp/127.0.0.1/8080 && printf 'GET /actuator/health HTTP/1.0\r\nHost: localhost\r\n\r\n' >&3 && resp=\$(cat <&3) && echo \"\$resp\" | head -n 1 | grep -q '200' && echo \"\$resp\" | grep -q '\"status\":\"UP\"'" \
        || return 1

    # 2. 실제 DB + QueryDSL 읽기 API 검증
    docker exec "${container}" bash -c \
        "exec 3<>/dev/tcp/127.0.0.1/8080 && printf 'GET /api/v1/games/search?size=1 HTTP/1.0\r\nHost: localhost\r\n\r\n' >&3 && head -n 1 <&3 | grep -q '200'" \
        || return 1

    # 3. Caffeine 인사이트 캐시 사전 워밍 (전환 직후 콜드 스타트 지연 완화)
    docker exec "${container}" bash -c \
        "exec 3<>/dev/tcp/127.0.0.1/8080 && printf 'GET /api/v1/insights/summary HTTP/1.0\r\nHost: localhost\r\n\r\n' >&3 && head -n 1 <&3 | grep -q '200'" \
        || return 1

    log "스모크 테스트 통과 (${container})"
}

main() {
    acquire_lock
    ensure_runtime_dir
    cd "${MSA_DIR}"

    local current_color next_color current_service next_service current_container next_container
    current_color="$(detect_active_color backend)"
    next_color="$(opposite_color "${current_color}")"

    current_service="catalog-service-${current_color}"
    next_service="catalog-service-${next_color}"
    current_container="ps-tracker-api-${current_color}"
    next_container="ps-tracker-api-${next_color}"

    log "=== Backend Blue-Green 배포 시작 ==="
    log "현재 Active: ${current_color} | 배포 대상 Idle: ${next_color} | 이미지 태그: ${IMAGE_TAG}"

    # 1. Idle 슬롯 이미지 Pull
    log "[1/6] 이미지 Pull (${next_service}, tag=${IMAGE_TAG})"
    BACKEND_IMAGE_TAG="${IMAGE_TAG}" docker compose -f "${COMPOSE_FILE}" pull "${next_service}"

    # 2. Idle 슬롯 기동 및 Docker healthcheck 통과 대기
    log "[2/6] Idle 컨테이너 기동 및 헬스체크 대기 (${next_container})"
    if ! BACKEND_IMAGE_TAG="${IMAGE_TAG}" docker compose -f "${COMPOSE_FILE}" up -d --wait --wait-timeout 120 "${next_service}"; then
        log "ERROR: ${next_container} 기동/헬스체크 실패! 기존 Active(${current_color})는 그대로 유지됩니다."
        docker logs --tail 60 "${next_container}" || true
        docker compose -f "${COMPOSE_FILE}" stop "${next_service}" || true
        exit 1
    fi

    # 3. 애플리케이션 레벨 스모크 테스트 + 캐시 워밍
    log "[3/6] 스모크 테스트 검증 (${next_container})"
    if ! backend_smoke_test "${next_container}"; then
        log "ERROR: ${next_container} 스모크 테스트 실패! 기존 Active(${current_color})는 그대로 유지됩니다."
        docker logs --tail 60 "${next_container}" || true
        docker compose -f "${COMPOSE_FILE}" stop "${next_service}" || true
        exit 1
    fi

    # 4. nginx-gateway 업스트림 원자 전환 + 무중단 reload
    log "[4/6] 트래픽 스위칭 (${current_color} → ${next_color})"
    if ! atomic_switch_upstream "${RUNTIME_DIR}/active-backend.inc" "server ${next_service}:8080;"; then
        log "ERROR: 게이트웨이 전환 실패! Idle 컨테이너를 중지합니다."
        docker compose -f "${COMPOSE_FILE}" stop "${next_service}" || true
        exit 1
    fi
    ensure_gateway_and_caddy

    # 5. 게이트웨이 경유 최종 헬스 검증
    log "[5/6] nginx-gateway 경유 라우팅 최종 확인"
    if ! docker exec "${GATEWAY_CONTAINER}" wget -q -O - "http://127.0.0.1:18080/actuator/health" | grep -q '"status":"UP"'; then
        log "ERROR: 게이트웨이 경유 헬스 검증 실패! 직전 슬롯(${current_color})으로 즉시 복구합니다."
        atomic_switch_upstream "${RUNTIME_DIR}/active-backend.inc" "server ${current_service}:8080;" || true
        docker compose -f "${COMPOSE_FILE}" stop "${next_service}" || true
        exit 1
    fi

    echo "${next_color}" > "${RUNTIME_DIR}/backend.color"
    echo "${IMAGE_TAG}" > "${RUNTIME_DIR}/backend.${next_color}.tag"

    # 6. In-flight 요청 드레이닝 후 구 슬롯 Graceful Stop (즉시 롤백용 컨테이너 보존)
    if is_container_running "${current_container}"; then
        log "[6/6] 기존 슬롯(${current_container}) 커넥션 드레이닝 ${DRAIN_SECONDS}초 대기 후 Graceful Stop..."
        sleep "${DRAIN_SECONDS}"
        docker compose -f "${COMPOSE_FILE}" stop "${current_service}"
        log "기존 슬롯(${current_container}) 중지 완료 (롤백 대비 컨테이너 보존)"
    else
        log "[6/6] 중지할 기존 Active 컨테이너(${current_container})가 없어 건너뜁니다."
    fi

    # dangling 이미지만 안전 정리 (stop된 롤백용 컨테이너 이미지는 자동 보존됨)
    docker image prune -f >/dev/null 2>&1 || true

    log "=== Backend Blue-Green 배포 완료 (Active: ${next_color}, tag=${IMAGE_TAG}) ==="
}

main "$@"
