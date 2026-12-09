/** 告警（B2）：三條警示的格式、通知管道至少兩個人、DRY_RUN 不連 Google。真正建立要有雲端帳號，第一次要在測試專案演練並實測告警會響。 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildPolicies, channelFor } = require('../scripts/gcp/monitoring');

const root = path.resolve(__dirname, '..');
const shim = fs.mkdtempSync(path.join(os.tmpdir(), 'fakegcloud-mon-')); fs.writeFileSync(path.join(shim, 'gcloud'), '#!/bin/sh\necho "gcloud 不該被呼叫: $*" >&2\nexit 99\n', { mode: 0o755 });
fs.writeFileSync(path.join(shim, 'curl'), '#!/bin/sh\necho "curl 不該被呼叫: $*" >&2\nexit 99\n', { mode: 0o755 });
afterAll(() => fs.rmSync(shim, { recursive: true, force: true }));
const sh = extra => spawnSync('bash', [path.join(root, 'scripts/gcp/monitoring.sh')], { env: { PATH: `${shim}:${process.env.PATH}`, HOME: os.tmpdir(), DRY_RUN: '1', PROJECT_ID: 'zengxin-test', PORTAL_URL: 'https://portal.example.com', ALERT_EMAILS: 'a@example.com,b@example.com', ...extra }, encoding: 'utf8' });
const P = (over = {}) => buildPolicies({ project: 'zengxin-test', checkId: 'abc123', channels: ['projects/zengxin-test/notificationChannels/1', 'projects/zengxin-test/notificationChannels/2'], ...over });

describe('policy definitions', () => {
  test('three policies, each notifying every channel, each with a short "what to do" that points to the runbook', () => {
    const ps = P(); expect(Object.keys(ps).sort()).toEqual(['zengxin-cloudrun-5xx', 'zengxin-cloudsql-disk', 'zengxin-uptime-readyz']);
    for (const [name, p] of Object.entries(ps)) {
      expect(p.displayName).toBe(name); expect(p.enabled).toBe(true); expect(p.notificationChannels).toHaveLength(2); expect(p.conditions).toHaveLength(1);
      expect(p.documentation.content).toContain('docs/RUNBOOK.md'); expect(p.documentation.mimeType).toBe('text/markdown');
    }
  });
  test('uptime: watches this check only, fires when 2 or more locations fail for 2 minutes', () => {
    const c = P()['zengxin-uptime-readyz'].conditions[0].conditionThreshold;
    expect(c.filter).toContain('uptime_check/check_passed'); expect(c.filter).toContain('check_id="abc123"'); expect(c.filter).toContain('resource.type="uptime_url"');
    expect(c).toMatchObject({ comparison: 'COMPARISON_GT', thresholdValue: 1, duration: '120s' }); expect(c.aggregations[0].crossSeriesReducer).toBe('REDUCE_COUNT_FALSE');
  });
  test('5xx: a ratio of 5xx to all requests of this Cloud Run service, 1% for 5 minutes by default, tunable', () => {
    const c = P()['zengxin-cloudrun-5xx'].conditions[0].conditionThreshold;
    expect(c.filter).toContain('service_name="zengxin-portal"'); expect(c.filter).toContain('response_code_class="5xx"');
    expect(c.denominatorFilter).toContain('service_name="zengxin-portal"'); expect(c.denominatorFilter).not.toContain('5xx');
    expect(c).toMatchObject({ thresholdValue: 0.01, duration: '300s', comparison: 'COMPARISON_GT' }); expect(c.denominatorAggregations).toEqual(c.aggregations);
    expect(P({ errorRatio: 0.05 })['zengxin-cloudrun-5xx'].conditions[0].conditionThreshold.thresholdValue).toBe(0.05);
  });
  test('disk: this Cloud SQL instance, above 80% for 5 minutes by default', () => {
    const c = P()['zengxin-cloudsql-disk'].conditions[0].conditionThreshold;
    expect(c.filter).toContain('database_id="zengxin-test:zengxin-pg"'); expect(c.filter).toContain('database/disk/utilization'); expect(c).toMatchObject({ thresholdValue: 0.8, duration: '300s' });
    expect(P({ sqlInstance: 'other', diskThreshold: 0.9 })['zengxin-cloudsql-disk'].conditions[0].conditionThreshold).toMatchObject({ thresholdValue: 0.9 });
  });
  test('bad numbers and missing ids are refused instead of producing a policy that never fires', () => {
    for (const bad of [{ errorRatio: 0 }, { errorRatio: 1 }, { errorRatio: -1 }, { errorRatio: NaN }, { diskThreshold: 0 }, { diskThreshold: 1.5 }, { checkId: '' }, { project: '' }]) expect(() => P(bad)).toThrow();
  });
  test('the policies are plain JSON (they survive being written to a file and read back)', () => { const ps = P(); expect(JSON.parse(JSON.stringify(ps))).toEqual(ps); });
});

describe('channel lookup', () => {
  const list = JSON.stringify({ notificationChannels: [{ name: 'projects/p/notificationChannels/9', type: 'email', labels: { email_address: 'Admin@Example.com' } }, { name: 'projects/p/notificationChannels/8', type: 'sms', labels: { number: '1' } }] });
  test('finds an email channel ignoring case, ignores other types, empty when missing or when the list is empty', () => {
    expect(channelFor(list, 'admin@example.com')).toBe('projects/p/notificationChannels/9'); expect(channelFor(list, 'other@example.com')).toBe(''); expect(channelFor('{}', 'a@b.co')).toBe(''); expect(channelFor('', 'a@b.co')).toBe('');
  });
});

describe('monitoring.sh (dry run)', () => {
  test('it never calls gcloud or curl, and shows the whole flow: channels, uptime check on /readyz, three policies', () => {
    const r = sh({}), o = r.stdout; expect(r.status).toBe(0); expect(r.stderr).not.toContain('不該被呼叫');
    expect(o).toContain('a@example.com'); expect(o).toContain('b@example.com');
    expect(o).toContain('gcloud monitoring uptime create zengxin-portal-readyz'); expect(o).toContain('host=portal.example.com,project_id=zengxin-test'); expect(o).toContain('--path=/readyz'); expect(o).toContain('--validate-ssl=true'); expect(o).toContain('--period=1');
    for (const n of ['zengxin-uptime-readyz', 'zengxin-cloudrun-5xx', 'zengxin-cloudsql-disk']) expect(o).toContain(`--policy-from-file=${n}.json`);
  });
  test('at least two people must be notified unless one is explicitly allowed', () => {
    const one = sh({ ALERT_EMAILS: 'a@example.com' }); expect(one.status).not.toBe(0); expect(one.stderr).toContain('2 個人');
    expect(sh({ ALERT_EMAILS: 'a@example.com', ALLOW_SINGLE_ALERT_EMAIL: '1' }).status).toBe(0);
    expect(sh({ ALERT_EMAILS: 'a@example.com, a2@example.com ,' }).status).toBe(0);                                  // 空白與多餘逗號沒關係
  });
  test('bad input is refused: not an email, a missing address list, a non-https URL', () => {
    expect(sh({ ALERT_EMAILS: 'a@example.com,notanemail' }).status).not.toBe(0); expect(sh({ ALERT_EMAILS: '' }).status).not.toBe(0);
    expect(sh({ PORTAL_URL: 'http://portal.example.com' }).status).not.toBe(0); expect(sh({ PORTAL_URL: '' }).status).not.toBe(0); expect(sh({ PROJECT_ID: '' }).status).not.toBe(0);
  });
  test('thresholds from the environment reach the policies', () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'pol-')); const r = spawnSync('node', [path.join(root, 'scripts/gcp/monitoring.js'), 'policies', out], { env: { ...process.env, PROJECT_ID: 'p1', CHECK_ID: 'zz', CHANNELS: 'c1,c2', ERROR_RATIO: '0.05', DISK_THRESHOLD: '0.9' }, encoding: 'utf8' });
    expect(r.status).toBe(0); const j = n => JSON.parse(fs.readFileSync(path.join(out, n + '.json'), 'utf8'));
    expect(j('zengxin-cloudrun-5xx').conditions[0].conditionThreshold.thresholdValue).toBe(0.05); expect(j('zengxin-cloudsql-disk').conditions[0].conditionThreshold.thresholdValue).toBe(0.9); expect(j('zengxin-uptime-readyz').notificationChannels).toEqual(['c1', 'c2']);
    fs.rmSync(out, { recursive: true, force: true });
  });
});

/* 真正執行的那一條路（不是 DRY_RUN）：用假的 gcloud 與 curl 記錄呼叫、回罐頭資料，驗證「已存在就略過／更新、不存在才建立」 */
describe('monitoring.sh (real path with fake gcloud and curl)', () => {
  const mkTools = ({ channels = [], uptimeName = '', policies = {} }) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'faketools-')), log = path.join(dir, 'calls.log');
    fs.writeFileSync(path.join(dir, 'channels.json'), JSON.stringify({ notificationChannels: channels }));
    fs.writeFileSync(path.join(dir, 'gcloud'), `#!/bin/sh
echo "gcloud $*" >> "${log}"
case "$*" in
  "auth print-access-token") echo fake-token;;
  *"uptime create"*) touch "${dir}/created";;
  *"policies create"*) f=\$(echo "$*" | sed 's/.*--policy-from-file=//'); cp "$f" "${dir}/policy-\$(basename "$f")";;
  *"uptime list-configs"*) if [ -n "${uptimeName}" ]; then echo "${uptimeName}"; elif [ -f "${dir}/created" ]; then echo "projects/zengxin-test/uptimeCheckConfigs/new1"; fi;;
  *"policies list"*) case "$*" in ${Object.entries(policies).map(([n, id]) => `*"displayName=${n}"*) echo "${id}";;`).join(' ')} esac;;
esac
exit 0
`, { mode: 0o755 });
    fs.writeFileSync(path.join(dir, 'curl'), `#!/bin/sh
echo "curl $*" >> "${log}"
case "$*" in
  *"-X POST"*) echo '{"name":"projects/zengxin-test/notificationChannels/NEW"}';;
  *) cat "${dir}/channels.json";;
esac
`, { mode: 0o755 });
    return { dir, calls: () => fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) };
  };
  const real = (tools, extra = {}) => spawnSync('bash', [path.join(root, 'scripts/gcp/monitoring.sh')], { env: { PATH: `${tools.dir}:${process.env.PATH}`, HOME: os.tmpdir(), PROJECT_ID: 'zengxin-test', PORTAL_URL: 'https://portal.example.com', ALERT_EMAILS: 'a@example.com,b@example.com', UPTIME_LOOKUP_WAIT: '0', ...extra }, encoding: 'utf8' });
  const ch = (n, email) => ({ name: `projects/zengxin-test/notificationChannels/${n}`, type: 'email', labels: { email_address: email } });

  test('first run: creates both channels, the uptime check and the three policies (with the channel names inside)', () => {
    const t = mkTools({}), r = real(t); expect(r.status).toBe(0); const c = t.calls();
    expect(c.filter(x => x.startsWith('curl') && x.includes('-X POST'))).toHaveLength(2);
    expect(c.some(x => x.startsWith('gcloud monitoring uptime create zengxin-portal-readyz'))).toBe(true);
    expect(c.filter(x => x.startsWith('gcloud monitoring policies create'))).toHaveLength(3); expect(c.some(x => x.includes('policies update'))).toBe(false);
    expect(r.stdout).toContain('已建立：zengxin-uptime-readyz'); fs.rmSync(t.dir, { recursive: true, force: true });
  });
  test('second run: existing channels, check and policies are reused or updated, nothing is created twice', () => {
    const t = mkTools({ channels: [ch(1, 'A@example.com'), ch(2, 'b@example.com')], uptimeName: 'projects/zengxin-test/uptimeCheckConfigs/chk9', policies: { 'zengxin-uptime-readyz': 'projects/zengxin-test/alertPolicies/1', 'zengxin-cloudrun-5xx': 'projects/zengxin-test/alertPolicies/2', 'zengxin-cloudsql-disk': 'projects/zengxin-test/alertPolicies/3' } });
    const r = real(t); expect(r.status).toBe(0); const c = t.calls();
    expect(c.some(x => x.includes('-X POST'))).toBe(false); expect(c.some(x => x.includes('uptime create'))).toBe(false); expect(c.some(x => x.includes('policies create'))).toBe(false);
    expect(c.filter(x => x.includes('policies update projects/zengxin-test/alertPolicies/'))).toHaveLength(3); expect(r.stdout).toContain('已存在：zengxin-portal-readyz'); expect(r.stdout).toContain('已更新：zengxin-cloudsql-disk');
    fs.rmSync(t.dir, { recursive: true, force: true });
  });
  test('the new check id ends up inside the uptime policy; if the id can never be found the script fails loudly and creates no policy', () => {
    const t = mkTools({}), r = real(t); expect(r.status).toBe(0);
    const up = JSON.parse(fs.readFileSync(path.join(t.dir, 'policy-zengxin-uptime-readyz.json'), 'utf8'));
    expect(up.conditions[0].conditionThreshold.filter).toContain('check_id="new1"'); expect(up.notificationChannels).toEqual(['projects/zengxin-test/notificationChannels/NEW', 'projects/zengxin-test/notificationChannels/NEW']);
    fs.rmSync(t.dir, { recursive: true, force: true });
    const t2 = mkTools({}); fs.writeFileSync(path.join(t2.dir, 'gcloud'), '#!/bin/sh\necho "gcloud $*" >> "' + path.join(t2.dir, 'calls.log') + '"\ncase "$*" in "auth print-access-token") echo tok;; esac\nexit 0\n', { mode: 0o755 });
    const r2 = real(t2); expect(r2.status).toBe(1); expect(r2.stderr).toContain('找不到運作時間檢查'); expect(t2.calls().some(x => x.includes('policies create'))).toBe(false); fs.rmSync(t2.dir, { recursive: true, force: true });
  });
  test('a failing API call stops the script instead of pretending it worked', () => {
    const t = mkTools({}); fs.writeFileSync(path.join(t.dir, 'curl'), '#!/bin/sh\nexit 22\n', { mode: 0o755 });
    const r = real(t); expect(r.status).not.toBe(0); expect(t.calls().some(x => x.includes('policies create'))).toBe(false); fs.rmSync(t.dir, { recursive: true, force: true });
  });
});
