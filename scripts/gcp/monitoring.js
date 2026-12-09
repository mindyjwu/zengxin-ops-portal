/**
 * 告警規則（B2）：把三條 Cloud Monitoring 警示寫成 JSON，給 scripts/gcp/monitoring.sh 用；也有兩個小工具，讓 shell 不必靠 jq。
 * 純函式，不連 Google，所以可以在沒有雲端帳號的地方測試格式（__tests__/gcp-monitoring.test.js）。
 *
 * 用法（shell 呼叫）：
 *   node monitoring.js policies <輸出資料夾>   讀環境變數 PROJECT_ID、SERVICE、SQL_INSTANCE、CHECK_ID、CHANNELS（逗號分隔的通知管道名稱）、ERROR_RATIO、DISK_THRESHOLD
 *   node monitoring.js channel-for <email>     從標準輸入讀 notificationChannels 清單 JSON，印出這個 email 的管道名稱（沒有就印空白）
 *   node monitoring.js check-id                從標準輸入讀 uptime list-configs 的 name，印出最後一段（檢查編號）
 */
const fs = require('fs');
const path = require('path');

const RUNBOOK = '維運手冊：docs/RUNBOOK.md';

function buildPolicies({ project, service = 'zengxin-portal', sqlInstance = 'zengxin-pg', checkId, channels = [], errorRatio = 0.01, diskThreshold = 0.8 }) {
  if (!project) throw new Error('缺 project');
  if (!checkId) throw new Error('缺 uptime 檢查編號');
  if (!(errorRatio > 0 && errorRatio < 1)) throw new Error('ERROR_RATIO 要在 0 到 1 之間');
  if (!(diskThreshold > 0 && diskThreshold < 1)) throw new Error('DISK_THRESHOLD 要在 0 到 1 之間');
  const base = { combiner: 'OR', enabled: true, notificationChannels: channels, alertStrategy: { autoClose: '1800s' } };
  const doc = (what, todo) => ({ mimeType: 'text/markdown', content: `**${what}**\n\n${todo}\n\n${RUNBOOK}（第 1 節「看狀況」、第 2 節「部署與回滾」）` });
  const cloudRun = `resource.type="cloud_run_revision" AND resource.labels.service_name="${service}" AND metric.type="run.googleapis.com/request_count"`;
  const perSeries = { alignmentPeriod: '300s', perSeriesAligner: 'ALIGN_RATE', crossSeriesReducer: 'REDUCE_SUM' };
  return {
    'zengxin-uptime-readyz': {
      ...base, displayName: 'zengxin-uptime-readyz',
      documentation: doc('網站連不上或資料庫連不上（/readyz 失敗）', '1. 打開網址看看是不是真的連不上。2. 執行 `curl -s https://網址/readyz`：503 代表資料庫連不上，先看 Cloud SQL。3. 最近剛部署的話，先回滾（RUNBOOK 第 2 節）。'),
      conditions: [{ displayName: '/readyz 連續失敗（至少 2 個地點同時失敗，持續 2 分鐘）', conditionThreshold: {
        filter: `metric.type="monitoring.googleapis.com/uptime_check/check_passed" AND metric.label.check_id="${checkId}" AND resource.type="uptime_url"`,
        aggregations: [{ alignmentPeriod: '60s', perSeriesAligner: 'ALIGN_NEXT_OLDER', crossSeriesReducer: 'REDUCE_COUNT_FALSE', groupByFields: ['resource.label.*'] }],
        comparison: 'COMPARISON_GT', thresholdValue: 1, duration: '120s', trigger: { count: 1 } } }]
    },
    'zengxin-cloudrun-5xx': {
      ...base, displayName: 'zengxin-cloudrun-5xx',
      documentation: doc(`伺服器錯誤（5xx）比例超過 ${errorRatio * 100}%，持續 5 分鐘`, '1. 到 Cloud Run 看記錄：`gcloud run services logs read zengxin-portal --region asia-east1 --limit 100`。2. 最近剛部署的話，先回滾。3. 夜間幾乎沒人用時，一兩個錯誤就可能超過比例；確認是不是只有零星幾筆。'),
      conditions: [{ displayName: `5xx 佔全部請求超過 ${errorRatio * 100}%（5 分鐘）`, conditionThreshold: {
        filter: `${cloudRun} AND metric.labels.response_code_class="5xx"`, aggregations: [perSeries],
        denominatorFilter: cloudRun, denominatorAggregations: [perSeries],
        comparison: 'COMPARISON_GT', thresholdValue: errorRatio, duration: '300s', trigger: { count: 1 } } }]
    },
    'zengxin-cloudsql-disk': {
      ...base, displayName: 'zengxin-cloudsql-disk',
      documentation: doc(`資料庫磁碟使用率超過 ${diskThreshold * 100}%`, '資料庫磁碟設定為自動擴充，但要看一下是什麼在變大（稽核紀錄、打卡紀錄、附件中繼資料）。確認帳單與預算沒有異常，必要時提高磁碟上限。'),
      conditions: [{ displayName: `磁碟使用率超過 ${diskThreshold * 100}%（5 分鐘）`, conditionThreshold: {
        filter: `resource.type="cloudsql_database" AND resource.labels.database_id="${project}:${sqlInstance}" AND metric.type="cloudsql.googleapis.com/database/disk/utilization"`,
        aggregations: [{ alignmentPeriod: '300s', perSeriesAligner: 'ALIGN_MEAN' }],
        comparison: 'COMPARISON_GT', thresholdValue: diskThreshold, duration: '300s', trigger: { count: 1 } } }]
    }
  };
}

/** 從 notificationChannels 清單找出這個 email 的管道名稱（比對時不分大小寫） */
function channelFor(listJson, email) {
  const list = (JSON.parse(listJson || '{}').notificationChannels) || [];
  const hit = list.find(c => c.type === 'email' && String((c.labels || {}).email_address || '').toLowerCase() === String(email).toLowerCase());
  return hit ? hit.name : '';
}

if (require.main === module) {
  const [cmd, arg] = process.argv.slice(2), env = process.env;
  const stdin = () => fs.readFileSync(0, 'utf8');
  if (cmd === 'policies') {
    const ps = buildPolicies({ project: env.PROJECT_ID, service: env.SERVICE, sqlInstance: env.SQL_INSTANCE, checkId: env.CHECK_ID,
      channels: String(env.CHANNELS || '').split(',').filter(Boolean), errorRatio: +(env.ERROR_RATIO || 0.01), diskThreshold: +(env.DISK_THRESHOLD || 0.8) });
    fs.mkdirSync(arg, { recursive: true });
    for (const [name, p] of Object.entries(ps)) fs.writeFileSync(path.join(arg, name + '.json'), JSON.stringify(p, null, 2));
    console.log(Object.keys(ps).join('\n'));
  } else if (cmd === 'channel-for') console.log(channelFor(stdin(), arg));
  else if (cmd === 'check-id') { const t = stdin().trim(); console.log(t ? t.split('/').pop() : ''); }
  else { console.error('用法：node monitoring.js policies <資料夾> | channel-for <email> | check-id'); process.exit(2); }
}

module.exports = { buildPolicies, channelFor };
