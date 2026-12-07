#!/usr/bin/env bash
# Blue-Green 무중단 배포 실전 검증 프로브 스크립트
# 배포가 진행되는 동안 외부 HTTPS API와 내부 크롤러 포트(:8080)에 연속 요청을 보내 에러율(0%)을 측정한다.
# Usage: ./deploy/verify-zero-downtime.sh [DURATION_SEC] [PUBLIC_URL] [INTERNAL_URL]

set -euo pipefail

DURATION_SEC="${1:-90}"
PUBLIC_URL="${2:-https://ps-signal.com/api/v1/games/search?size=1}"
INTERNAL_URL="${3:-http://127.0.0.1:8080/actuator/health}"
INTERVAL_SEC="${INTERVAL_SEC:-0.5}"

pub_ok=0
pub_fail=0
int_ok=0
int_fail=0

end_ts=$(( $(date +%s) + DURATION_SEC ))

echo "=== 무중단 검증 시작 (${DURATION_SEC}초, 간격 ${INTERVAL_SEC}초) ==="
echo "Public  : ${PUBLIC_URL}"
echo "Internal: ${INTERNAL_URL}"

while [ "$(date +%s)" -lt "${end_ts}" ]; do
    ts="$(date '+%H:%M:%S')"
    pub_code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "${PUBLIC_URL}" || echo "000")"
    int_code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "${INTERNAL_URL}" || echo "000")"

    if [ "${pub_code}" = "200" ]; then
        pub_ok=$((pub_ok + 1))
    else
        pub_fail=$((pub_fail + 1))
        echo "[${ts}] WARN Public FAIL  : HTTP ${pub_code}"
    fi

    if [ "${int_code}" = "200" ]; then
        int_ok=$((int_ok + 1))
    else
        int_fail=$((int_fail + 1))
        echo "[${ts}] WARN Internal FAIL: HTTP ${int_code}"
    fi

    sleep "${INTERVAL_SEC}"
done

echo ""
echo "=== 무중단 검증 결과 ==="
echo "Public   : OK=${pub_ok}, FAIL=${pub_fail}"
echo "Internal : OK=${int_ok}, FAIL=${int_fail}"

if [ "${pub_fail}" -gt 0 ] || [ "${int_fail}" -gt 0 ]; then
    echo "RESULT: FAILED (다운타임 감지됨)"
    exit 1
fi

echo "RESULT: PASSED (100% 무중단, 에러 0건)"
