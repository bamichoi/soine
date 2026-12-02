#!/usr/bin/env bash
# EC2 배포 스크립트 (ADR-0017 7-3). root로 실행한다. 어느 단계든 실패하면 멈추고, 그 뒤 단계는 하지 않는다.
#
# 사용법: sudo /opt/soine/deploy.sh <이미지 태그(짧은 커밋 해시)>
#
# 순서:
#   1. SSM /soine/prod/* 값을 읽어 env 파일(600, root)을 쓴다.
#      단델리온 연동 비밀(/soine/prod/dandelion/webhook-hmac/*)은 backend.env에 DANDELION_HMAC_*로 함께 쓴다(ADR-0020 3-3).
#      단델리온 외부 API 키·주소(/soine/prod/dandelion/external-key/*, external-api/BASE_URL)는 DANDELION_AGENT_*로 함께 쓴다(ADR-0021 3-2).
#      웹 푸시 VAPID 키(/soine/prod/web-push/*)는 VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY로 함께 쓴다(ADR-0027 9절).
#   2. ECR 로그인 → 이 태그의 이미지 3개를 pull한다.
#   3. 마이그레이션(prisma migrate deploy)을 일회성 컨테이너로 돌린다.
#   4. 최초 관리자(admin:bootstrap)를 일회성 컨테이너로 돌린다. 관리자가 있으면 건너뛴다.
#   5. docker compose up -d (backend → backoffice → choidolsang-web → caddy).
#   6. 컨테이너 안과 https://<API_HOST>/health 를 확인한다.
# 되돌리기: 이전 태그로 이 스크립트를 다시 돌린다(마지막 성공 태그는 /opt/soine/current-tag).
#
# 이 스크립트는 비밀값을 출력하지 않는다. set -x를 켜지 않는다.
set -euo pipefail

readonly AWS_REGION="${AWS_REGION:-ap-northeast-2}"
readonly SSM_PREFIX="${SOINE_SSM_PREFIX:-/soine/prod}"
readonly ENV_DIR="${SOINE_ENV_DIR:-/opt/soine/env}"
readonly STATE_DIR="${SOINE_STATE_DIR:-/opt/soine}"
readonly SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly COMPOSE_FILE="${SCRIPT_DIR}/compose.prod.yml"

log() {
  printf '[deploy %s] %s\n' "$(date -u +%H:%M:%S)" "$*"
}

die() {
  printf '[deploy] error: %s\n' "$*" >&2
  exit 1
}

usage() {
  echo "usage: $0 <image-tag>" >&2
  exit 2
}

[[ $# -eq 1 ]] || usage
IMAGE_TAG="$1"
[[ "$IMAGE_TAG" =~ ^[A-Za-z0-9._-]{1,128}$ ]] || die "invalid image tag"
[[ "$IMAGE_TAG" != latest ]] || die "use a commit tag, not latest"
[[ $EUID -eq 0 ]] || die "run as root (env files are root-only)"
[[ -f "$COMPOSE_FILE" && -f "${SCRIPT_DIR}/Caddyfile" ]] || die "compose.prod.yml and Caddyfile must sit next to this script"
command -v aws >/dev/null || die "aws CLI is required"
docker compose version >/dev/null || die "docker compose is required"

# ECR 주소는 인스턴스 역할의 계정으로 정한다. 따로 주려면 SOINE_IMAGE_REGISTRY를 넣는다.
if [[ -z "${SOINE_IMAGE_REGISTRY:-}" ]]; then
  account_id="$(aws sts get-caller-identity --query Account --output text)"
  SOINE_IMAGE_REGISTRY="${account_id}.dkr.ecr.${AWS_REGION}.amazonaws.com"
fi
export SOINE_IMAGE_REGISTRY SOINE_IMAGE_TAG="$IMAGE_TAG" SOINE_ENV_DIR="$ENV_DIR"

compose() {
  docker compose -f "$COMPOSE_FILE" "$@"
}

# 최초 관리자 비밀번호가 디스크에 남지 않도록, 끝나거나 실패하면 bootstrap.env를 지운다.
cleanup() {
  rm -f "${ENV_DIR}/bootstrap.env" "${ENV_DIR}"/.*.tmp
}
trap cleanup EXIT

# >>> dandelion-hmac (scripts/deploy-dandelion-hmac.test.mjs가 이 구간만 떼어 시험한다)
# 단델리온 연동 HMAC 비밀(ADR-0020 3-3). 사람이 확정해야 함: 비밀 전달 방식.
# SSM /soine/prod/dandelion/webhook-hmac/<키 id>(와 <키 id>-previous, SecureString)를 읽어
# backend.env 임시 파일에 DANDELION_HMAC_<키 id 대문자, - → _>(와 _PREVIOUS)로 이어 쓴다.
#   - 이름이 dnd-(choidolsang|goodplace)-NN(-previous)가 아니거나 값이 hex 64자(소문자)가 아니면 멈춘다.
#   - -previous만 있거나 현재 값과 이전 값이 같으면 멈춘다(백엔드도 시작하지 않는다).
#   - 파라미터가 하나도 없으면 배포는 계속한다. 연동만 꺼진다(연동 API 503).
#   - 값은 출력하지 않는다. 오류에는 키 id만 넣는다.
#   $1: 이어 쓸 임시 파일
append_dandelion_hmac() {
  local tmp="$1"
  local prefix="${SSM_PREFIX}/dandelion/webhook-hmac/"
  local parameters name value key_id base_id env_name index other
  local -a current_ids=() current_values=() previous_ids=() previous_values=()

  parameters="$(aws ssm get-parameters-by-path \
    --region "$AWS_REGION" \
    --path "$prefix" \
    --with-decryption \
    --query 'Parameters[].[Name,Value]' \
    --output text)"

  while IFS=$'\t' read -r name value; do
    [[ -n "$name" && "$name" != None ]] || continue
    key_id="${name##*/}"
    [[ "$name" == "${prefix}${key_id}" ]] || die "unexpected SSM parameter path under dandelion/webhook-hmac"
    [[ "$key_id" =~ ^dnd-(choidolsang|goodplace)-[0-9]{2}(-previous)?$ ]] ||
      die "invalid dandelion key id under dandelion/webhook-hmac"
    [[ "$value" =~ ^[0-9a-f]{64}$ ]] ||
      die "dandelion/webhook-hmac/${key_id} must be 64 lowercase hex characters"
    env_name="DANDELION_HMAC_$(printf '%s' "$key_id" | tr 'a-z-' 'A-Z_')"
    printf "%s='%s'\n" "$env_name" "$value" >>"$tmp"

    if [[ "$key_id" == *-previous ]]; then
      previous_ids+=("${key_id%-previous}")
      previous_values+=("$value")
    else
      current_ids+=("$key_id")
      current_values+=("$value")
    fi
  done <<<"$parameters"

  # 빈 배열은 set -u에서 펼치지 않는다(${arr[@]+...}).
  for index in ${previous_ids[@]+"${!previous_ids[@]}"}; do
    base_id="${previous_ids[$index]}"
    value=''

    for other in ${current_ids[@]+"${!current_ids[@]}"}; do
      if [[ "${current_ids[$other]}" == "$base_id" ]]; then
        value="${current_values[$other]}"
      fi
    done

    [[ -n "$value" ]] || die "dandelion/webhook-hmac/${base_id}-previous is set without ${base_id}"
    [[ "$value" != "${previous_values[$index]}" ]] ||
      die "dandelion/webhook-hmac/${base_id}-previous must differ from ${base_id}"
  done

  if [[ ${#current_ids[@]} -eq 0 ]]; then
    log "dandelion integration keys: none (integration disabled)"
  else
    log "dandelion integration keys: ${current_ids[*]} (${#previous_ids[@]} previous)"
  fi
}
# <<< dandelion-hmac

# >>> dandelion-external (scripts/deploy-dandelion-external.test.mjs가 이 구간만 떼어 시험한다)
# 단델리온 외부 API(에이전트 대화창) 키와 주소(ADR-0021 3-1, 3-2). 사람이 확정해야 함: 키 전달·교체 방식.
# soine이 단델리온을 부를 때 쓰는 키라 웹훅 비밀(dandelion/webhook-hmac)과 경로가 다르다.
#   키:   SSM /soine/prod/dandelion/external-key/<service>(와 <service>-previous, SecureString)
#         → DANDELION_AGENT_KEY_<SERVICE>(와 _PREVIOUS). service는 choidolsang, goodplace
#   주소: SSM /soine/prod/dandelion/external-api/BASE_URL (String) → DANDELION_AGENT_BASE_URL
#   - 이름이 틀림, 키가 SecureString이 아님, 주소가 String이 아님, 키가 dek_<12자>_<43자>가 아님,
#     주소가 https://…(끝 / 없음)가 아님, -previous만 있음, 현재=이전, 키는 있는데 주소 없음이면 멈춘다.
#   - 파라미터가 하나도 없으면 배포는 계속한다. 에이전트·후속 평가만 꺼진다(503 agent_unavailable).
#   - 값은 출력하지 않는다. 로그에는 서비스 이름과 개수, 주소가 있는지만 남긴다.
#   $1: 이어 쓸 임시 파일
append_dandelion_external() {
  local tmp="$1"
  local key_prefix="${SSM_PREFIX}/dandelion/external-key/"
  local api_prefix="${SSM_PREFIX}/dandelion/external-api/"
  local parameters name type value slot service env_name base_url='' index other
  local -a current_services=() current_values=() previous_services=() previous_values=()

  parameters="$(aws ssm get-parameters-by-path \
    --region "$AWS_REGION" \
    --path "$key_prefix" \
    --with-decryption \
    --query 'Parameters[].[Name,Type,Value]' \
    --output text)"

  while IFS=$'\t' read -r name type value; do
    [[ -n "$name" && "$name" != None ]] || continue
    slot="${name##*/}"
    [[ "$name" == "${key_prefix}${slot}" ]] || die "unexpected SSM parameter path under dandelion/external-key"
    [[ "$slot" =~ ^(choidolsang|goodplace)(-previous)?$ ]] ||
      die "invalid name under dandelion/external-key (choidolsang, goodplace, <service>-previous)"
    [[ "$type" == SecureString ]] || die "dandelion/external-key/${slot} must be a SecureString"
    [[ "$value" =~ ^dek_[a-z0-9]{12}_[A-Za-z0-9_-]{43}$ ]] ||
      die "dandelion/external-key/${slot} must look like dek_<12 chars>_<43 chars>"
    env_name="DANDELION_AGENT_KEY_$(printf '%s' "$slot" | tr 'a-z-' 'A-Z_')"
    printf "%s='%s'\n" "$env_name" "$value" >>"$tmp"
    service="${slot%-previous}"

    if [[ "$slot" == *-previous ]]; then
      previous_services+=("$service")
      previous_values+=("$value")
    else
      current_services+=("$service")
      current_values+=("$value")
    fi
  done <<<"$parameters"

  for index in ${previous_services[@]+"${!previous_services[@]}"}; do
    service="${previous_services[$index]}"
    value=''

    for other in ${current_services[@]+"${!current_services[@]}"}; do
      if [[ "${current_services[$other]}" == "$service" ]]; then
        value="${current_values[$other]}"
      fi
    done

    [[ -n "$value" ]] || die "dandelion/external-key/${service}-previous is set without ${service}"
    [[ "$value" != "${previous_values[$index]}" ]] ||
      die "dandelion/external-key/${service}-previous must differ from ${service}"
  done

  parameters="$(aws ssm get-parameters-by-path \
    --region "$AWS_REGION" \
    --path "$api_prefix" \
    --query 'Parameters[].[Name,Type,Value]' \
    --output text)"

  while IFS=$'\t' read -r name type value; do
    [[ -n "$name" && "$name" != None ]] || continue
    [[ "$name" == "${api_prefix}BASE_URL" ]] || die "only BASE_URL is allowed under dandelion/external-api"
    [[ "$type" == String ]] || die "dandelion/external-api/BASE_URL must be a String"
    [[ "$value" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[A-Za-z0-9._~/-]*)?$ && "$value" != */ ]] ||
      die "dandelion/external-api/BASE_URL must be an https:// URL without a trailing /"
    base_url="$value"
  done <<<"$parameters"

  if [[ ${#current_services[@]} -gt 0 && -z "$base_url" ]]; then
    die "dandelion/external-api/BASE_URL is required when a dandelion external key is set"
  fi

  if [[ -n "$base_url" ]]; then
    printf "DANDELION_AGENT_BASE_URL='%s'\n" "$base_url" >>"$tmp"
  fi

  if [[ ${#current_services[@]} -eq 0 ]]; then
    log "dandelion external keys: none (agent disabled), base url: ${base_url:+set}${base_url:-none}"
  else
    log "dandelion external keys: ${current_services[*]} (${#previous_services[@]} previous), base url: set"
  fi
}
# <<< dandelion-external

# >>> web-push (scripts/deploy-web-push.test.mjs가 이 구간만 떼어 시험한다)
# 백오피스 웹 푸시 VAPID 키(ADR-0027 9절). 사람이 확정해야 함: 비밀키 보관·전달 방식.
#   비밀키: SSM /soine/prod/web-push/VAPID_PRIVATE_KEY (SecureString, base64url 43자) → VAPID_PRIVATE_KEY
#   공개키: SSM /soine/prod/web-push/VAPID_PUBLIC_KEY  (String, base64url 87자)      → VAPID_PUBLIC_KEY
#   - 둘 중 하나만 있거나, 이름·타입·형식이 틀리면 멈춘다.
#   - 둘 다 없으면 배포는 계속한다. 푸시만 꺼진다(GET /admin/push/config 503, 예약 작업은 알림만 맞춘다).
#   - 키를 바꾸면 모든 기기가 다시 켜야 한다. 한 번 만들고 고정한다.
#   - 값은 출력하지 않는다. 로그에는 키가 있는지만 남긴다.
#   $1: 이어 쓸 임시 파일
append_web_push() {
  local tmp="$1"
  local prefix="${SSM_PREFIX}/web-push/"
  local parameters name type value key public_key='' private_key=''

  parameters="$(aws ssm get-parameters-by-path \
    --region "$AWS_REGION" \
    --path "$prefix" \
    --with-decryption \
    --query 'Parameters[].[Name,Type,Value]' \
    --output text)"

  while IFS=$'\t' read -r name type value; do
    [[ -n "$name" && "$name" != None ]] || continue
    key="${name##*/}"
    [[ "$name" == "${prefix}${key}" ]] || die "unexpected SSM parameter path under web-push"

    case "$key" in
      VAPID_PRIVATE_KEY)
        [[ "$type" == SecureString ]] || die "web-push/VAPID_PRIVATE_KEY must be a SecureString"
        [[ "$value" =~ ^[A-Za-z0-9_-]{43}$ ]] ||
          die "web-push/VAPID_PRIVATE_KEY must be 43 base64url characters"
        private_key="$value"
        ;;
      VAPID_PUBLIC_KEY)
        [[ "$type" == String ]] || die "web-push/VAPID_PUBLIC_KEY must be a String"
        [[ "$value" =~ ^[A-Za-z0-9_-]{87}$ ]] ||
          die "web-push/VAPID_PUBLIC_KEY must be 87 base64url characters"
        public_key="$value"
        ;;
      *)
        die "only VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are allowed under web-push"
        ;;
    esac
  done <<<"$parameters"

  if [[ -z "$public_key" && -z "$private_key" ]]; then
    log "web push keys: none (push disabled)"
    return 0
  fi

  [[ -n "$public_key" ]] || die "web-push/VAPID_PUBLIC_KEY is required when VAPID_PRIVATE_KEY is set"
  [[ -n "$private_key" ]] || die "web-push/VAPID_PRIVATE_KEY is required when VAPID_PUBLIC_KEY is set"

  printf "VAPID_PUBLIC_KEY='%s'\n" "$public_key" >>"$tmp"
  printf "VAPID_PRIVATE_KEY='%s'\n" "$private_key" >>"$tmp"
  log "web push keys: set"
}
# <<< web-push

# SSM 경로 하나를 env 파일 하나로 쓴다. 값은 출력하지 않는다.
#   $1: SSM 하위 경로(backend, caddy, bootstrap)  $2: 파일 이름  $3...: 꼭 있어야 하는 키
write_env_file() {
  local section="$1" file="$2"
  shift 2
  local target="${ENV_DIR}/${file}"
  local tmp="${ENV_DIR}/.${file}.tmp"
  local name key value
  local -a found=()

  local parameters
  # 프로세스 치환 안의 실패는 set -e에 걸리지 않으므로 먼저 변수로 받는다.
  parameters="$(aws ssm get-parameters-by-path \
    --region "$AWS_REGION" \
    --path "${SSM_PREFIX}/${section}/" \
    --with-decryption \
    --query 'Parameters[].[Name,Value]' \
    --output text)"

  ( umask 077 && : >"$tmp" )
  # 텍스트 출력은 "이름<TAB>값" 한 줄씩이다. 값에 줄바꿈이 있으면 다음 줄이 이름 검사에서 걸린다.
  while IFS=$'\t' read -r name value; do
    [[ -n "$name" && "$name" != None ]] || continue
    key="${name##*/}"
    [[ "$name" == "${SSM_PREFIX}/${section}/${key}" ]] || die "unexpected SSM parameter path under ${section}"
    [[ "$key" =~ ^[A-Z][A-Z0-9_]*$ ]] || die "invalid key name under ${section}"
    # 연동 비밀은 dandelion/webhook-hmac 경로에서만 받는다(같은 이름이 두 번 들어가지 않게).
    [[ "$key" != DANDELION_HMAC_* ]] || die "${section}/${key}: put dandelion secrets under dandelion/webhook-hmac"
    # 단델리온 외부 API 키·주소는 dandelion/external-key, dandelion/external-api 경로에서만 받는다.
    [[ "$key" != DANDELION_AGENT_* ]] || die "${section}/${key}: put dandelion agent keys under dandelion/external-key or external-api"
    # 웹 푸시 VAPID 키는 web-push 경로에서만 받는다(ADR-0027 9절).
    [[ "$key" != VAPID_* ]] || die "${section}/${key}: put web push keys under web-push"
    # compose env_file에서 작은따옴표 값은 글자 그대로 읽는다($ 치환 없음). 작은따옴표 자체는 못 쓴다.
    [[ "$value" != *"'"* ]] || die "${section}/${key} must not contain a single quote"
    printf "%s='%s'\n" "$key" "$value" >>"$tmp"
    found+=("$key")
  done <<<"$parameters"

  for key in "$@"; do
    [[ " ${found[*]-} " == *" ${key} "* ]] || die "missing SSM parameter ${SSM_PREFIX}/${section}/${key}"
  done

  # backend.env에는 단델리온 연동 비밀·웹 푸시 키를 같은 임시 파일에 이어 쓴 뒤 한 번에 옮긴다(반쯤 쓰인 파일이 남지 않게).
  if [[ "$section" == backend ]]; then
    append_dandelion_hmac "$tmp"
    append_dandelion_external "$tmp"
    append_web_push "$tmp"
  fi

  chmod 600 "$tmp"
  chown root:root "$tmp"
  mv -f "$tmp" "$target"
  log "wrote ${target} (${#found[@]} keys)"
}

# 1. env 파일
log "1/6 reading SSM ${SSM_PREFIX}"
install -d -m 700 -o root -g root "$ENV_DIR"
write_env_file backend backend.env DATABASE_URL ADMIN_SESSION_SECRET CHOIDOLSANG_WEB_URL BACKOFFICE_URL
write_env_file caddy caddy.env WEB_HOST ADMIN_HOST API_HOST
# 최초 관리자 값은 계정을 만든 뒤 지워도 된다. 관리자가 이미 있으면 bootstrap이 값을 보지 않는다.
write_env_file bootstrap bootstrap.env

api_host="$(sed -n "s/^API_HOST='\(.*\)'$/\1/p" "${ENV_DIR}/caddy.env")"
[[ -n "$api_host" ]] || die "API_HOST is empty"

# 2. 이미지
log "2/6 pulling images ${SOINE_IMAGE_REGISTRY}/soine/*:${IMAGE_TAG}"
aws ecr get-login-password --region "$AWS_REGION" |
  docker login --username AWS --password-stdin "$SOINE_IMAGE_REGISTRY" >/dev/null
compose pull backend backoffice choidolsang-web caddy

# 3. 마이그레이션. 실패하면 여기서 멈추고 돌고 있는 앱은 그대로 둔다.
log "3/6 prisma migrate deploy"
compose run --rm --no-deps migrate

# 4. 최초 관리자
log "4/6 admin bootstrap"
compose run --rm --no-deps admin-bootstrap
rm -f "${ENV_DIR}/bootstrap.env"

# 5. 앱 재시작. 바뀐 컨테이너만 다시 만든다. Caddyfile은 바인드 마운트라 따로 다시 읽힌다.
log "5/6 docker compose up"
compose up -d --remove-orphans --wait --wait-timeout 180 backend backoffice choidolsang-web
compose up -d caddy
# Caddy가 막 새로 떴으면 관리 API(2019)가 아직 안 열려 reload가 실패한다. 잠깐씩 기다리며 다시 시도한다.
reloaded=''
for _ in $(seq 1 15); do
  if compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1; then
    reloaded=1
    break
  fi
  sleep 2
done
[[ -n "$reloaded" ]] || die "caddy reload failed"

# 6. 확인. 첫 배포는 Caddy가 인증서를 받는 동안 잠깐 실패할 수 있어 몇 번 다시 시도한다.
log "6/6 health check https://${api_host}/health"
health=''
for _ in $(seq 1 30); do
  if health="$(curl -fsS --max-time 5 "https://${api_host}/health")"; then
    break
  fi
  health=''
  sleep 5
done
[[ "$health" == *'"status":"ok"'* ]] || die "health check failed. Roll back: $0 \$(cat ${STATE_DIR}/current-tag)"

printf '%s\n' "$IMAGE_TAG" >"${STATE_DIR}/current-tag"
log "done: ${IMAGE_TAG}"
