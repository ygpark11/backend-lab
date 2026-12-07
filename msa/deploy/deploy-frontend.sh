#!/usr/bin/env bash
# PS-Tracker Frontend (React Static SPA) Blue-Green 무중단 배포 스크립트
# Usage: ./deploy/deploy-frontend.sh [IMAGE_TAG]

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "${SCRIPT_DIR}/common.sh"

IMAGE_TAG="${1:-latest}"
DRAIN_SECONDS="${DRAIN_SECONDS:-3}"

frontend_smoke_test() {
    local container="$1"

    log "프론트엔드 스모크 테스트 실행 (${container})..."
    docker exec "${container}" wget -q -O /dev/null "http://127.0.0.1/healthz" || return 1
    docker exec "${container}" wget -q -O - "http://127.0.0.1/" | grep -qi "<!doctype html" || return 1
    log "프론트엔드 스모크 테스트 통과 (${container})"
}

main() {
    acquire_lock
    ensure_runtime_dir
    cd "${MSA_DIR}"

    local current_color next_color current_service next_service current_container next_container
    current_color="$(detect_active_color frontend)"
    next_color="$(opposite_color "${current_color}")"

    current_service="frontend-${current_color}"
    next_service="frontend-${next_color}"
    current_container="ps-tracker-web-${current_color}"
    next_container="ps-tracker-web-${next_color}"

    log "=== Frontend Blue-Green 배포 시작 ==="
    log "현재 Active: ${current_color} | 배포 대상 Idle: ${next_color} | 이미지 태그: ${IMAGE_TAG}"

    # 1. Idle 슬롯 이미지 Pull
    log "[1/5] 이미지 Pull (${next_service}, tag=${IMAGE_TAG})"
    FRONTEND_IMAGE_TAG="${IMAGE_TAG}" docker compose -f "${COMPOSE_FILE}" pull "${next_service}"

    # 2. Idle 슬롯 기동 및 헬스체크 대기
    log "[2/5] Idle 컨테이너 기동 및 헬스체크 대기 (${next_container})"
    if ! FRONTEND_IMAGE_TAG="${IMAGE_TAG}" docker compose -f "${COMPOSE_FILE}" up -d --wait --wait-timeout 60 "${next_service}"; then
        log "ERROR: ${next_container} 기동/헬스체크 실패! 기존 Active(${current_color})는 그대로 유지됩니다."
        docker logs --tail 40 "${next_container}" || true
        docker compose -f "${COMPOSE_FILE}" stop "${next_service}" || true
        exit 1
    fi

    # 3. 정적 SPA 스모크 테스트
    log "[3/5] 스모크 테스트 검증 (${next_container})"
    if ! frontend_smoke_test "${next_container}"; then
        log "ERROR: ${next_container} 스모크 테스트 실패! 기존 Active(${current_color})는 그대로 유지됩니다."
        docker logs --tail 40 "${next_container}" || true
        docker compose -f "${COMPOSE_FILE}" stop "${next_service}" || true
        exit 1
    fi

    # 4. nginx-gateway 업스트림 원자 전환 + 무중단 reload
    log "[4/5] 트래픽 스위칭 (${current_color} → ${next_color})"
    if ! atomic_switch_upstream "${RUNTIME_DIR}/active-frontend.inc" "server ${next_service}:80;"; then
        log "ERROR: 게이트웨이 전환 실패! Idle 컨테이너를 중지합니다."
        docker compose -f "${COMPOSE_FILE}" stop "${next_service}" || true
        exit 1
    fi
    ensure_gateway_and_caddy

    echo "${next_color}" > "${RUNTIME_DIR}/frontend.color"
    echo "${IMAGE_TAG}" > "${RUNTIME_DIR}/frontend.${next_color}.tag"

    # 5. 짧은 드레이닝 후 구 슬롯 중지 (롤백용 컨테이너 보존)
    if is_container_running "${current_container}"; then
        log "[5/5] 기존 슬롯(${current_container}) 드레이닝 ${DRAIN_SECONDS}초 대기 후 중지..."
        sleep "${DRAIN_SECONDS}"
        docker compose -f "${COMPOSE_FILE}" stop "${current_service}"
        log "기존 슬롯(${current_container}) 중지 완료 (롤백 대비 컨테이너 보존)"
    else
        log "[5/5] 중지할 기존 Active 컨테이너(${current_container})가 없어 건너뜁니다."
    fi

    docker image prune -f >/dev/null 2>&1 || true

    log "=== Frontend Blue-Green 배포 완료 (Active: ${next_color}, tag=${IMAGE_TAG}) ==="
}

main "$@"
