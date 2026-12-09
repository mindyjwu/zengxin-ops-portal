#!/usr/bin/env bash
# 建立監控與告警（在 Google Cloud Shell 執行，用有「監控編輯者」以上權限的帳號；通常是專案擁有者）。可以重複執行：已存在的會略過，警示會依目前設定更新。
# 先用 DRY_RUN=1 scripts/gcp/monitoring.sh 看會做什麼（不連 Google）。
# 需要：PROJECT_ID、PORTAL_URL（https://...）、ALERT_EMAILS（逗號分隔，至少 2 個人；只有 1 個人時要明確設 ALLOW_SINGLE_ALERT_EMAIL=1）。
. "$(dirname "$0")/lib.sh"; load_config
: "${PORTAL_URL:?要設定 PORTAL_URL（https://...）}"; : "${ALERT_EMAILS:?要設定 ALERT_EMAILS（收告警的 email，逗號分隔，至少 2 個人）}"
case "$PORTAL_URL" in https://*) ;; *) echo "PORTAL_URL 要是 https:// 開頭" >&2; exit 2;; esac
HOST="${PORTAL_URL#https://}"; HOST="${HOST%%/*}"; HOST="${HOST%%:*}"
EMAILS=(); IFS=',' read -ra RAW <<< "$ALERT_EMAILS"
for e in "${RAW[@]}"; do e="$(printf '%s' "$e" | tr -d '[:space:]')"; case "$e" in ?*@?*.?*) EMAILS+=("$e");; "") ;; *) echo "ALERT_EMAILS 裡有看起來不是 email 的值：$e" >&2; exit 2;; esac; done
if [ "${#EMAILS[@]}" -lt 2 ] && [ "${ALLOW_SINGLE_ALERT_EMAIL:-0}" != 1 ]; then echo "告警至少要通知 2 個人（一個人請假就收不到）。確定只有 1 個人時再設 ALLOW_SINGLE_ALERT_EMAIL=1。" >&2; exit 2; fi
NODE_TOOL="$(dirname "$0")/monitoring.js"; API="https://monitoring.googleapis.com/v3/projects/${PROJECT_ID}"
UPTIME_NAME="zengxin-portal-readyz"
api() { curl -fsS -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "Content-Type: application/json" "$@"; }

say "通知管道（email）：每個收件人一個，已存在的略過"
CHANNELS=()
for e in "${EMAILS[@]}"; do
  if [ "$DRY_RUN" = 1 ]; then
    echo "+ (查有沒有 $e 的通知管道；沒有就建立)"; echo "+ curl -X POST ${API}/notificationChannels -d {type:email, displayName:'誠馨入口告警 $e', labels:{email_address:$e}}"; CHANNELS+=("projects/${PROJECT_ID}/notificationChannels/<管道編號>"); continue
  fi
  ch="$(api "${API}/notificationChannels" | node "$NODE_TOOL" channel-for "$e")"
  if [ -z "$ch" ]; then ch="$(api -X POST "${API}/notificationChannels" -d "{\"type\":\"email\",\"displayName\":\"誠馨入口告警 $e\",\"labels\":{\"email_address\":\"$e\"}}" | node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(0,"utf8")).name)')"; echo "已建立通知管道：$e"; else echo "已存在：$e"; fi
  CHANNELS+=("$ch")
done

say "運作時間檢查：每分鐘打 https://${HOST}/readyz（要回 200 而且內容含 \"ok\":true，也檢查憑證）"
EXISTING_CHECK=""; [ "$DRY_RUN" = 1 ] || EXISTING_CHECK="$(gcloud monitoring uptime list-configs --project "$PROJECT_ID" --filter="displayName=$UPTIME_NAME" --format='value(name)')"
if [ -n "$EXISTING_CHECK" ]; then
  echo "已存在：$UPTIME_NAME（要改請到主控台，或先刪掉再執行）"
else
  run gcloud monitoring uptime create "$UPTIME_NAME" --project "$PROJECT_ID" --resource-type=uptime-url --resource-labels="host=${HOST},project_id=${PROJECT_ID}" \
    --path=/readyz --protocol=https --status-codes=200 --matcher-content='"ok":true' --matcher-type=contains-string --validate-ssl=true --period=1 --timeout=10
fi
if [ "$DRY_RUN" = 1 ]; then CHECK_ID="<檢查編號>"; else
  CHECK_ID=""   # 剛建好的檢查有時要等幾秒才查得到，所以多試幾次；還是找不到就明確失敗（不要用空的編號建出永遠不會響的警示）
  for _ in 1 2 3 4 5 6; do
    CHECK_ID="$(gcloud monitoring uptime list-configs --project "$PROJECT_ID" --filter="displayName=$UPTIME_NAME" --format='value(name)' | node "$NODE_TOOL" check-id)"
    [ -n "$CHECK_ID" ] && break; sleep "${UPTIME_LOOKUP_WAIT:-5}"
  done
  [ -n "$CHECK_ID" ] || { echo "找不到運作時間檢查 $UPTIME_NAME 的編號。稍後再執行一次這個腳本（已建立的會略過）。" >&2; exit 1; }
fi

say "三條警示：網站連不上、5xx 比例（預設 1%）、資料庫磁碟（預設 80%）。已存在的會依目前設定更新"
OUT="$(mktemp -d)"; trap 'rm -rf "$OUT"' EXIT
CHANNEL_LIST="$(IFS=,; echo "${CHANNELS[*]}")"
PROJECT_ID="$PROJECT_ID" SERVICE="$SERVICE" SQL_INSTANCE="$SQL_INSTANCE" CHECK_ID="$CHECK_ID" CHANNELS="$CHANNEL_LIST" ERROR_RATIO="${ERROR_RATIO:-0.01}" DISK_THRESHOLD="${DISK_THRESHOLD:-0.8}" node "$NODE_TOOL" policies "$OUT" >/dev/null
for f in "$OUT"/*.json; do
  name="$(basename "$f" .json)"
  if [ "$DRY_RUN" = 1 ]; then echo "+ (查有沒有警示 $name；有就更新、沒有就建立)"; echo "+ gcloud monitoring policies create --project $PROJECT_ID --policy-from-file=$name.json   # $(node -e 'const p=JSON.parse(require("fs").readFileSync(process.argv[1]));console.log(p.conditions[0].displayName)' "$f")"; continue; fi
  existing="$(gcloud monitoring policies list --project "$PROJECT_ID" --filter="displayName=$name" --format='value(name)')"
  if [ -n "$existing" ]; then runq gcloud monitoring policies update "$existing" --project "$PROJECT_ID" --policy-from-file="$f"; echo "已更新：$name"; else runq gcloud monitoring policies create --project "$PROJECT_ID" --policy-from-file="$f"; echo "已建立：$name"; fi
done

say "完成。請照 docs/GCP_CHECKLIST.md G 區「測試告警」真的測一次（從沒收過告警，就不知道它會不會響）。"
