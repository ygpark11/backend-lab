#!/usr/bin/env bash
# Blue-Green 무중단 배포 실전 검증 프로브 스크립트
# 배포/롤백이 진행되는 동안 외부 HTTPS API와 내부 크롤러 포트(:8080)에 연속 요청을 보내
# 에러율(0%)과 응답 지연(avg / p95 / max ms)을 실측한다.
# Usage: ./deploy/verify-zero-downtime.sh [DURATION_SEC] [PUBLIC_URL] [INTERNAL_URL]

set -euo pipefail

DURATION_SEC="${1:-90}"
PUBLIC_URL="${2:-https://ps-signal.com/api/v1/games/search?size=1}"
INTERNAL_URL="${3:-http://127.0.0.1:8080/actuator/health}"
INTERVAL_SEC="${INTERVAL_SEC:-0.5}"
PROGRESS_EVERY="${PROGRESS_EVERY:-10}"

pub_ok=0
pub_fail=0
int_ok=0
int_fail=0
tick=0
summary_printed=0
interrupted=0

pub_lat_file="$(mktemp)"
int_lat_file="$(mktemp)"

calc_stats() {
    local file="$1"
    if [ ! -s "${file}" ]; then
        echo "avg=N/A, p95=N/A, max=N/A"
        return
    fi
    sort -n "${file}" | awk '
        {
            a[NR] = $1 * 1000.0
            sum += a[NR]
        }
        END {
            if (NR == 0) {
                printf "avg=N/A, p95=N/A, max=N/A"
                exit
            }
            p95_idx = int((NR * 95 + 99) / 100)
            if (p95_idx < 1) p95_idx = 1
            if (p95_idx > NR) p95_idx = NR
            printf "avg=%.1fms, p95=%.1fms, max=%.1fms", sum / NR, a[p95_idx], a[NR]
        }
    '
}

calc_rate() {
    local ok="$1"
    local fail="$2"
    awk -v ok="${ok}" -v fail="${fail}" 'BEGIN {
        total = ok + fail
        if (total == 0) { printf "0.00%%"; exit }
        printf "%.2f%%", (ok * 100.0) / total
    }'
}

print_summary() {
    if [ "${summary_printed}" -eq 1 ]; then
        return
    fi
    summary_printed=1

    local pub_stats int_stats pub_rate int_rate
    pub_stats="$(calc_stats "${pub_lat_file}")"
    int_stats="$(calc_stats "${int_lat_file}")"
    pub_rate="$(calc_rate "${pub_ok}" "${pub_fail}")"
    int_rate="$(calc_rate "${int_ok}" "${int_fail}")"

    rm -f "${pub_lat_file}" "${int_lat_file}"

    echo ""
    echo "=== 무중단 검증 결과 ($(date '+%Y-%m-%d %H:%M:%S')) ==="
    echo "Public   : OK=${pub_ok}, FAIL=${pub_fail} (성공률 ${pub_rate} | ${pub_stats})"
    echo "Internal : OK=${int_ok}, FAIL=${int_fail} (성공률 ${int_rate} | ${int_stats})"

    if [ "${pub_fail}" -gt 0 ] || [ "${int_fail}" -gt 0 ]; then
        echo "RESULT: FAILED (다운타임 감지됨)"
    elif [ "${pub_ok}" -eq 0 ] && [ "${int_ok}" -eq 0 ]; then
        echo "RESULT: NO_DATA (수집된 요청 없음)"
    else
        echo "RESULT: PASSED (100% 무중단, 에러 0건)"
    fi
}

on_interrupt() {
    interrupted=1
    print_summary
    if [ "${pub_fail}" -gt 0 ] || [ "${int_fail}" -gt 0 ]; then
        exit 1
    fi
    exit 0
}

trap on_interrupt INT TERM
trap print_summary EXIT

start_ts="$(date +%s)"
end_ts=$(( start_ts + DURATION_SEC ))

echo "=== 무중단 검증 시작 (${DURATION_SEC}초, 간격 ${INTERVAL_SEC}초) ==="
echo "Public  : ${PUBLIC_URL}"
echo "Internal: ${INTERNAL_URL}"
echo "(진행 현황은 ${PROGRESS_EVERY}회마다 출력되며, Ctrl+C 중단 시에도 누적 결과를 요약합니다)"

while [ "$(date +%s)" -lt "${end_ts}" ]; do
    ts="$(date '+%H:%M:%S')"
    pub_out="$(curl -s -o /dev/null -w '%{http_code} %{time_total}' --max-time 3 "${PUBLIC_URL}" || echo "000 0")"
    int_out="$(curl -s -o /dev/null -w '%{http_code} %{time_total}' --max-time 3 "${INTERNAL_URL}" || echo "000 0")"

    read -r pub_code pub_sec <<< "${pub_out}"
    read -r int_code int_sec <<< "${int_out}"

    if [ "${pub_code}" = "200" ]; then
        pub_ok=$((pub_ok + 1))
        echo "${pub_sec}" >> "${pub_lat_file}"
    else
        pub_fail=$((pub_fail + 1))
        echo "[${ts}] WARN Public FAIL  : HTTP ${pub_code} (${pub_sec}s)"
    fi

    if [ "${int_code}" = "200" ]; then
        int_ok=$((int_ok + 1))
        echo "${int_sec}" >> "${int_lat_file}"
    else
        int_fail=$((int_fail + 1))
        echo "[${ts}] WARN Internal FAIL: HTTP ${int_code} (${int_sec}s)"
    fi

    tick=$((tick + 1))
    if [ $((tick % PROGRESS_EVERY)) -eq 0 ]; then
        elapsed=$(( $(date +%s) - start_ts ))
        echo "[${ts}] 진행 ${elapsed}s/${DURATION_SEC}s | Public OK=${pub_ok} FAIL=${pub_fail} | Internal OK=${int_ok} FAIL=${int_fail}"
    fi

    sleep "${INTERVAL_SEC}"
done

print_summary

if [ "${pub_fail}" -gt 0 ] || [ "${int_fail}" -gt 0 ]; then
    exit 1
fi
