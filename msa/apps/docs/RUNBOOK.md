# 🛠️ 운영 가이드 (Runbook)

로컬 실행, 운영 서버 배포, 외부 서비스 초기 설정 등 실제 운영에 필요한 절차를 정리한 운영자용 가이드입니다.

---

## 1. 환경 변수 설정

보안을 위해 `.env` 파일은 깃허브에 업로드되지 않습니다.

### `.env` (Backend & Runtime)
서버 실행 시점에 주입되는 OS 환경변수입니다. `apps/catalog-service` 및 운영 서버 루트에 위치해야 합니다.

```bash
# [Database]
MYSQL_ROOT_PASSWORD=your_root_password
MYSQL_DATABASE=pstracker
MYSQL_USER=pstracker_user
MYSQL_PASSWORD=your_db_password
MYSQL_EXPORTER_DSN=alloy_exporter:your_exporter_password@(mysql:3306)/

# [Application]
APP_PROFILE=prod
LOG_LEVEL=INFO

# [Security & Auth]
JWT_SECRET=your_very_long_base64_secret_key_minimum_32_chars
OAUTH_CLIENT_ID=your_google_client_id
OAUTH_CLIENT_SECRET=your_google_client_secret

# [External API]
DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/...
GOOGLE_AI_KEY=your_gemini_api_key
FIREBASE_CONFIG_PATH=/app/firebase-service-account.json  # docker-compose-brain.yml 기본값과 동일 (호스트 ./firebase-service-account.json 볼륨 마운트 필수)

# [Search — Meilisearch (프로덕션 필수, 최소 16바이트 이상)]
MEILI_MASTER_KEY=your_48_char_hex_master_key
...
```

> ⚠️ React 앱은 Docker Image 빌드 시점에 환경변수가 JS 코드로 치환됩니다. 운영 배포 시에는 `.env`가 아닌 GitHub Actions Secrets와 Docker Build Args로 주입해야 합니다. 상세 설명 → [DEPLOYMENT.md](DEPLOYMENT.md)

---

## 2. 로컬 개발 환경 실행

Brain(Java/DB)과 Hand(Crawler)를 하나의 Docker Compose로 통합 실행합니다.

```bash
# 프로젝트 루트(msa/)에서 실행
docker compose -f docker-compose-local.yml up -d --build

# 로그 확인 (실시간)
docker compose -f docker-compose-local.yml logs -f
```

| 서비스 | URL | 설명 |
| :--- | :--- | :--- |
| Frontend | `http://localhost` | React 앱 (Nginx) |
| Backend API | `http://localhost:8080` | Spring Boot API |
| DB Admin | `http://localhost:8090` | Adminer (MySQL GUI) |
| Crawler Logs | `docker logs -f ps-tracker-collector` | Playwright Headless 로그 |

---

## 3. 운영 서버 배포

### Node 1 (Brain, A1 ARM64 — Blue-Green 무중단 배포 & 즉시 롤백)
평시에는 `master` 푸시 시 GitHub Actions가 자동으로 Blue-Green 배포를 수행합니다. 수동 배포·롤백·무중단 검증이 필요할 때는 아래 스크립트를 사용합니다.

```bash
cd ~/backend-lab/msa

# 현재 Active 슬롯 및 컨테이너 상태 확인
cat deploy/runtime/backend.color deploy/runtime/frontend.color
docker compose -f docker-compose-brain.yml ps

# 수동 Blue-Green 배포 (특정 커밋 SHA 또는 latest)
./deploy/deploy-backend.sh latest
./deploy/deploy-frontend.sh latest

# 문제 발생 시 직전 중지 슬롯으로 즉시 롤백 (트래픽 전환 약 21초 / 전체 약 27초, rollback.yml도 지원)
./deploy/rollback.sh backend
./deploy/rollback.sh frontend

# 배포 중 무중단(0% 에러) 실전 검증 프로브 (120초 동안 외부 HTTPS + 내부 :8080 연속 호출)
./deploy/verify-zero-downtime.sh 120
```

> **ShedLock 분산 락 테이블:** Blue-Green 오버랩 구간의 스케줄러 중복 실행 방지를 위해 MySQL에 `shedlock` 테이블(`deploy/sql/shedlock.sql`)이 필요합니다. 최초 DB 구축 시 Adminer 또는 `mysql` CLI로 적용하세요.

### Meilisearch 초기 기동 및 수동 재색인 (Node 1)
`meilisearch`는 영구 데이터 인프라(`meili_data` 볼륨)로 `deploy-brain.yml`이 자동 재시작하지 않으므로 최초 1회 기동 후 상시 유지합니다.
```bash
# 최초 기동 (내부 네트워크 전용)
docker compose -f docker-compose-brain.yml up -d --wait meilisearch

# 상태 및 실측 리소스 확인 (현재 Active 슬롯 자동 참조)
ACTIVE_API="ps-tracker-api-$(cat deploy/runtime/backend.color)"
docker stats --no-stream ps-tracker-meilisearch "$ACTIVE_API"
docker logs --tail 50 "$ACTIVE_API" | grep -i meili
```
- 인덱스가 비어 있으면 `catalog-service` 기동 시 자동으로 전체 색인하며, 매일 `05:00 KST` 스케줄러(`GameSearchSyncScheduler`)가 전체 보정합니다.
- 수동 전체 재색인이 필요하면 관리자 권한으로 `POST /api/v1/admin/search/reindex`를 호출합니다.

### Node 2 (Collector Shard A, SHARD_ID=0)
```bash
docker compose -f docker-compose-hand.yml pull
docker compose -f docker-compose-hand.yml up -d
```

### Node 3 (Collector Shard B, SHARD_ID=1)
```bash
docker compose -f docker-compose-hand-3.yml pull
docker compose -f docker-compose-hand-3.yml up -d
```

### 네트워크 연결 확인
Node 1에서 수집기로 내부망 통신이 가능한지 확인합니다.
```bash
# Node 1 터미널에서 실행
curl http://10.0.0.61:5000/health  # Node 2 헬스 체크
# 예상 응답: {"status": "ok"}
```

---

## 4. Google OAuth2 초기 설정

Google Cloud Console에서 발급받아야 할 설정값입니다.

| 항목 | 설정값 |
| :--- | :--- |
| **Authorized JavaScript Origins** | `http://localhost:8080`, `https://ps-signal.com` |
| **Authorized Redirect URIs** | `http://localhost:8080/login/oauth2/code/google`<br>`https://ps-signal.com/login/oauth2/code/google` |
| **Scopes** | `email`, `profile` |

> Redirect URI의 `/login/oauth2/code/google`은 Spring Security 기본 경로입니다.

---

## 5. 시크릿 설정 파일

`application-secret.yml` (.gitignore 필수)

```yaml
spring:
  security:
    oauth2:
      client:
        registration:
          google:
            client-id: "발급받은_CLIENT_ID"
            client-secret: "발급받은_CLIENT_SECRET"
            scope:
              - email
              - profile
jwt:
  secret: "32글자_이상의_매우_긴_랜덤_시크릿_키_Base64_권장"
```

---

## 6. DB 백업 & 복구

### 백업 구성

| 항목 | 값 |
| :--- | :--- |
| **스크립트** | `/home/ubuntu/db_backup.sh` |
| **로그** | `/home/ubuntu/backup.log` |
| **스케줄** | 매일 23:00 KST (`cron: 0 14 * * *` — UTC 기준) |
| **저장소** | Oracle Object Storage (`ps-tracker-backup` 버킷, 네임스페이스: `<your-oci-namespace>`) |
| **보관 정책** | 최근 7일치 유지, 초과분 자동 삭제 |
| **파일명 형식** | `pstracker_YYYY-MM-DD.sql.gz` |

백업 방식: `mysqldump --single-transaction --no-tablespaces | gzip | oci os object put` (스트리밍, 디스크 미사용)

### 백업 상태 확인

```bash
# 최근 백업 로그 확인
tail -20 /home/ubuntu/backup.log

# Object Storage 목록 확인
oci os object list --bucket-name ps-tracker-backup --query 'data[].{name:name,size:size}' --output table
```

### DB 복구 절차

```bash
# 1. 복구할 백업 파일 다운로드
oci os object get \
  --bucket-name ps-tracker-backup \
  --name pstracker_YYYY-MM-DD.sql.gz \
  --file /home/ubuntu/restore.sql.gz

# 2. 압축 해제 후 DB 복구
gunzip -c /home/ubuntu/restore.sql.gz | \
  docker exec -i ps-tracker-db \
  mysql -u root -p"${MYSQL_ROOT_PASSWORD}" pstracker

# 3. 복구 완료 후 임시 파일 삭제
rm /home/ubuntu/restore.sql.gz
```

> 복구 실행 전 현재 DB를 별도로 백업해두는 것을 권장합니다. DB 복구 완료 후에는 관리자 API `POST /api/v1/admin/search/reindex`로 Meilisearch 인덱스를 최신 DB 상태와 동기화하세요.
