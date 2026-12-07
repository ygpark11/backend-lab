#!/usr/bin/env bash
# PS-Tracker Blue-Green 배포 공용 헬퍼 함수

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MSA_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
COMPOSE_FILE="${MSA_DIR}/docker-compose-brain.yml"
RUNTIME_DIR="${MSA_DIR}/deploy/runtime"
LOCK_FILE="/tmp/pstracker-deploy.lock"
GATEWAY_CONTAINER="ps-tracker-gateway"

log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"
}

acquire_lock() {
    exec 9>"${LOCK_FILE}"
    if ! flock -w 300 9; then
        log "ERROR: 다른 배포/롤백 작업이 300초 이상 진행 중이라 락을 획득하지 못했습니다."
        exit 1
    fi
}

ensure_runtime_dir() {
    mkdir -p "${RUNTIME_DIR}"
    if [ ! -f "${RUNTIME_DIR}/active-backend.inc" ]; then
        echo "server catalog-service-blue:8080;" > "${RUNTIME_DIR}/active-backend.inc"
    fi
    if [ ! -f "${RUNTIME_DIR}/active-frontend.inc" ]; then
        echo "server frontend-blue:80;" > "${RUNTIME_DIR}/active-frontend.inc"
    fi
}

opposite_color() {
    if [ "$1" = "blue" ]; then
        echo "green"
    else
        echo "blue"
    fi
}

is_container_running() {
    local name="$1"
    [ "$(docker inspect -f '{{.State.Running}}' "${name}" 2>/dev/null || echo "false")" = "true" ]
}

container_exists() {
    local name="$1"
    docker inspect "${name}" >/dev/null 2>&1
}

detect_active_color() {
    local target="$1" # backend | frontend
    local color_file="${RUNTIME_DIR}/${target}.color"
    local blue_container green_container

    if [ "${target}" = "backend" ]; then
        blue_container="ps-tracker-api-blue"
        green_container="ps-tracker-api-green"
    else
        blue_container="ps-tracker-web-blue"
        green_container="ps-tracker-web-green"
    fi

    if [ -f "${color_file}" ]; then
        local saved
        saved="$(tr -d '[:space:]' < "${color_file}")"
        if [ "${saved}" = "blue" ] || [ "${saved}" = "green" ]; then
            echo "${saved}"
            return 0
        fi
    fi

    if is_container_running "${blue_container}"; then
        echo "blue"
    elif is_container_running "${green_container}"; then
        echo "green"
    else
        # 최초 배포 시 green을 현재값으로 간주해 blue를 먼저 기동한다.
        echo "green"
    fi
}

wait_for_container_healthy() {
    local container="$1"
    local timeout_sec="$2"
    local elapsed=0

    while [ "${elapsed}" -lt "${timeout_sec}" ]; do
        local status
        status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "${container}" 2>/dev/null || echo "missing")"
        if [ "${status}" = "healthy" ]; then
            return 0
        fi
        if [ "${status}" = "unhealthy" ] || [ "${status}" = "missing" ]; then
            log "ERROR: 컨테이너 ${container} 상태가 비정상입니다 (status=${status})."
            return 1
        fi
        if ! is_container_running "${container}"; then
            log "ERROR: 컨테이너 ${container}가 예기치 않게 종료되었습니다."
            return 1
        fi
        sleep 2
        elapsed=$((elapsed + 2))
    done

    log "ERROR: 컨테이너 ${container}가 ${timeout_sec}초 내에 healthy 상태에 도달하지 못했습니다."
    return 1
}

atomic_switch_upstream() {
    local inc_file="$1"
    local upstream_line="$2"
    local backup_file="${inc_file}.bak"
    local tmp_file="${inc_file}.tmp"

    if [ -f "${inc_file}" ]; then
        cp "${inc_file}" "${backup_file}"
    fi

    printf '%s\n' "${upstream_line}" > "${tmp_file}"
    mv -f "${tmp_file}" "${inc_file}"

    if is_container_running "${GATEWAY_CONTAINER}"; then
        if ! docker exec "${GATEWAY_CONTAINER}" nginx -t >/dev/null 2>&1; then
            log "ERROR: nginx -t 문법/업스트림 검증 실패! 직전 설정으로 원복합니다."
            docker exec "${GATEWAY_CONTAINER}" nginx -t || true
            if [ -f "${backup_file}" ]; then
                mv -f "${backup_file}" "${inc_file}"
            fi
            return 1
        fi

        docker exec "${GATEWAY_CONTAINER}" nginx -s reload
        log "nginx-gateway 무중단 리로드 완료 → ${upstream_line}"
    else
        log "nginx-gateway가 아직 미기동 상태라 업스트림 파일만 선반영했습니다 → ${upstream_line}"
    fi

    rm -f "${backup_file}"
}

ensure_gateway_and_caddy() {
    cd "${MSA_DIR}"
    if ! is_container_running "${GATEWAY_CONTAINER}"; then
        if is_container_running "ps-tracker-api"; then
            log "INFO: 기존 단일 컨테이너(ps-tracker-api)가 호스트 8080 포트를 점유 중입니다."
            log "INFO: 새 Blue/Green 슬롯은 정상 기동·검증 완료되었으며, 최초 1회 전환(Cutover) 후 nginx-gateway가 활성화됩니다."
            exit 1
        fi
        log "nginx-gateway 최초 기동 중..."
        docker compose -f "${COMPOSE_FILE}" up -d --wait --wait-timeout 30 nginx-gateway
    fi
    if ! is_container_running "ps-tracker-caddy"; then
        log "caddy 기동 중..."
        docker compose -f "${COMPOSE_FILE}" up -d caddy
    fi
}
