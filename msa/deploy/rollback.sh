#!/usr/bin/env bash
# PS-Tracker Blue-Green 즉시 롤백 스크립트 (재빌드 없이 직전 stop 컨테이너 재기동 + 스위칭)
# Usage: ./deploy/rollback.sh <backend|frontend>

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "${SCRIPT_DIR}/common.sh"

TARGET="${1:-}"
if [ "${TARGET}" != "backend" ] && [ "${TARGET}" != "frontend" ]; then
    echo "Usage: $0 <backend|frontend>"
    exit 1
fi

main() {
    acquire_lock
    ensure_runtime_dir
    cd "${MSA_DIR}"

    local current_color prev_color
    local current_service prev_service current_container prev_container
    local inc_file upstream_port health_timeout drain_seconds

    current_color="$(detect_active_color "${TARGET}")"
    prev_color="$(opposite_color "${current_color}")"

    if [ "${TARGET}" = "backend" ]; then
        current_service="catalog-service-${current_color}"
        prev_service="catalog-service-${prev_color}"
        current_container="ps-tracker-api-${current_color}"
        prev_container="ps-tracker-api-${prev_color}"
        inc_file="${RUNTIME_DIR}/active-backend.inc"
        upstream_port="8080"
        health_timeout=120
        drain_seconds=5
    else
        current_service="frontend-${current_color}"
        prev_service="frontend-${prev_color}"
        current_container="ps-tracker-web-${current_color}"
        prev_container="ps-tracker-web-${prev_color}"
        inc_file="${RUNTIME_DIR}/active-frontend.inc"
        upstream_port="80"
        health_timeout=30
        drain_seconds=3
    fi

    log "=== ${TARGET} 즉시 롤백 시작 (${current_color} → ${prev_color}) ==="

    if ! container_exists "${prev_container}"; then
        log "ERROR: 직전 슬롯 컨테이너(${prev_container})가 존재하지 않아 즉시 롤백할 수 없습니다."
        exit 1
    fi

    # docker compose up 대신 docker start를 사용해 직전 이미지/설정의 컨테이너를 그대로 살린다.
    if ! is_container_running "${prev_container}"; then
        log "[1/4] 직전 슬롯 컨테이너 재기동 (${prev_container})..."
        docker start "${prev_container}" >/dev/null
    else
        log "[1/4] 직전 슬롯 컨테이너(${prev_container})가 이미 실행 중입니다."
    fi

    log "[2/4] 직전 슬롯 헬스체크 대기 (최대 ${health_timeout}초)..."
    if ! wait_for_container_healthy "${prev_container}" "${health_timeout}"; then
        log "ERROR: 롤백 대상 컨테이너(${prev_container}) 헬스체크 실패!"
        docker logs --tail 60 "${prev_container}" || true
        exit 1
    fi

    log "[3/4] nginx-gateway 업스트림 원복 (${prev_service}:${upstream_port})..."
    atomic_switch_upstream "${inc_file}" "server ${prev_service}:${upstream_port};"
    echo "${prev_color}" > "${RUNTIME_DIR}/${TARGET}.color"

    if is_container_running "${current_container}"; then
        log "[4/4] 문제 슬롯(${current_container}) 드레이닝 ${drain_seconds}초 대기 후 중지..."
        sleep "${drain_seconds}"
        docker compose -f "${COMPOSE_FILE}" stop "${current_service}"
    fi

    local prev_tag="unknown"
    if [ -f "${RUNTIME_DIR}/${TARGET}.${prev_color}.tag" ]; then
        prev_tag="$(cat "${RUNTIME_DIR}/${TARGET}.${prev_color}.tag")"
    fi

    log "=== ${TARGET} 롤백 완료 (Active: ${prev_color}, tag=${prev_tag}) ==="
}

main "$@"
