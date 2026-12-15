/**
 * 這個倉庫與示範網站是公開的：牛津時薪制的真實計薪規則（時薪級距與門檻、轉場時薪、AA 加給金額、加班倍率）不能出現在裡面。
 * 程式裡只有範例規則（假數字）；真實規則由人資在連後端版輸入、存在資料庫。
 * 這支測試掃描所有被 git 追蹤的文字檔：凡是長得像「規則設定」的寫法，數字都必須是範例規則的假數字。
 * （測試裡不列真實數字：只列允許的假數字，其他一律擋下。）
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT = require('../server/hourly-rules.default.json');

/** 允許出現的數字：範例規則本身，加上測試裡刻意改成的另一組假數字 */
const ALLOWED = {
  tier: new Set(DEFAULT.tiers.flatMap(t => [t.early, t.other]).concat([301, 310, 320, 330, 340, 360])),
  lt: new Set(DEFAULT.tiers.map(t => t.lt).filter(x => x != null).concat([100, 140])),
  transfer: new Set([DEFAULT.transferRate, 250, 300]),
  aa: new Set(Object.values(DEFAULT.aa)),
  mult: new Set(DEFAULT.ot.map(o => o.mult).concat([1.5, 1, 2, 3, 0, -1, 99]))
};

/** 找出「寫成規則設定樣子，但數字不是範例規則」的地方；回傳 [{ kind, text }] */
function findRealLookingRules(text) {
  const hits = [], n = s => (s === 'null' ? null : +s);
  // 級距：{lt: 數字或 null, early: 數字, other: 數字}（JSON 或 JS 寫法都抓）
  for (const m of text.matchAll(/lt["']?\s*:\s*(\d+|null)\s*,\s*["']?early["']?\s*:\s*(\d+)\s*,\s*["']?other["']?\s*:\s*(\d+)/g)) {
    if (n(m[1]) != null && !ALLOWED.lt.has(n(m[1]))) hits.push({ kind: 'tier threshold', text: m[0] });
    if (!ALLOWED.tier.has(n(m[2])) || !ALLOWED.tier.has(n(m[3]))) hits.push({ kind: 'tier rate', text: m[0] });
  }
  // 轉場時薪
  for (const m of text.matchAll(/transferRate["']?\s*:\s*(\d+)/g)) if (!ALLOWED.transfer.has(+m[1])) hits.push({ kind: 'transfer rate', text: m[0] });
  // AA 加給：aa:{AA05:數字, AA06:數字, AA11:數字}
  for (const m of text.matchAll(/["']?AA05["']?\s*:\s*(\d+)\s*,\s*["']?AA06["']?\s*:\s*(\d+)\s*,\s*["']?AA11["']?\s*:\s*(\d+)/g))
    if (![m[1], m[2], m[3]].every(v => ALLOWED.aa.has(+v))) hits.push({ kind: 'AA add-on', text: m[0] });
  // 加班倍率：mult: 數字（規則表裡的 14 段）
  for (const m of text.matchAll(/["']?band["']?\s*:\s*["'][^"']*["']\s*,\s*["']?mult["']?\s*:\s*(-?[0-9]+(?:\.[0-9]+)?)/g)) if (!ALLOWED.mult.has(+m[1])) hits.push({ kind: 'overtime multiplier', text: m[0] });
  // 文字說明裡把時薪、加給寫成一串數字
  for (const m of text.matchAll(/時薪\s*\d{3}\s*[／/、]\s*\d{3}/g)) hits.push({ kind: 'prose hourly rates', text: m[0] });
  for (const m of text.matchAll(/AA05[^\n|]{0,12}(?:各|＝|=)\s*\d{2,3}/g)) hits.push({ kind: 'prose AA add-on', text: m[0] });
  return hits;
}

const BINARY = /\.(pdf|xlsx?|png|jpe?g|gif|ico|woff2?|ttf|zip|gz|mjs\.map|webp|heic)$/i;
const SKIP = /^(node_modules|vendor|\.git|test-results|playwright-report)\//;
function trackedTextFiles() {
  let list;
  try { list = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, maxBuffer: 1 << 26 }).toString('utf8').split('\0').filter(Boolean); }
  catch (e) { list = []; const walk = d => { for (const f of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const rel = path.join(d, f.name); if (f.isDirectory()) { if (!SKIP.test(rel + '/')) walk(rel); } else list.push(rel); } }; walk('.'); }
  // 這支測試自己要放「偵測器的假例子」，所以不掃它自己（它只含假數字，內容由上面的偵測器測試把關）
  return list.filter(f => f !== '__tests__/no-real-pay-rules.test.js' && !SKIP.test(f) && !BINARY.test(f) && !/^__tests__\/fixtures\//.test(f) && fs.existsSync(path.join(ROOT, f)));
}

describe('the detector itself (fake numbers only)', () => {
  test('it flags rule-looking settings whose numbers are not the sample ones, and accepts the sample ones', () => {
    expect(findRealLookingRules('tiers:[{lt:777,early:911,other:922}]').map(h => h.kind).sort()).toEqual(['tier rate', 'tier threshold']);
    expect(findRealLookingRules('{"lt": null, "early": 988, "other": 340}').map(h => h.kind)).toEqual(['tier rate']);
    expect(findRealLookingRules('transferRate: 777').map(h => h.kind)).toEqual(['transfer rate']);
    expect(findRealLookingRules("aa:{AA05:71, AA06:72, AA11:73}").map(h => h.kind)).toEqual(['AA add-on']);
    expect(findRealLookingRules("{day:'平日加班',band:'第9-10小時',mult:7.77}").map(h => h.kind)).toEqual(['overtime multiplier']);
    expect(findRealLookingRules('時薪 811／822／833').map(h => h.kind)).toEqual(['prose hourly rates']);
    expect(findRealLookingRules('AA05 與 AA06 各 91').map(h => h.kind)).toEqual(['prose AA add-on']);
    expect(findRealLookingRules('AA05 各 91').map(h => h.kind)).toEqual(['prose AA add-on']);
    expect(findRealLookingRules("{name:'別的表', mult:7}").map(h => h.kind)).toEqual([]);   // 不是加班規則表的 mult 不誤抓
    expect(findRealLookingRules(JSON.stringify(DEFAULT))).toEqual([]);                  // 範例規則本身通過
  });
});

describe('the public repository', () => {
  test('the old file name is gone and the shipped defaults are labelled as made-up numbers', () => {
    expect(fs.existsSync(path.join(ROOT, 'server', 'ox-config.json'))).toBe(false);
    expect(DEFAULT.note).toContain('假數字');
    expect(DEFAULT.tiers).toHaveLength(3); expect(DEFAULT.ot).toHaveLength(14);
  });
  test('no tracked text file contains a rule-looking setting with real-looking numbers', () => {
    const bad = [];
    for (const f of trackedTextFiles()) {
      let text; try { text = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { continue; }
      for (const h of findRealLookingRules(text)) bad.push(`${f}: ${h.kind}: ${h.text.slice(0, 60)}`);
    }
    expect(bad).toEqual([]);
  });
  test('the demo site and the server use the same sample rules (so neither can drift back to real ones)', () => {
    const html = fs.readFileSync(path.join(ROOT, 'ltc-portal.html'), 'utf8');
    const m = html.match(/const OX_DEFAULT = (\{[\s\S]*?\n\});/); expect(m).not.toBeNull();
    const demo = Function('"use strict"; return (' + m[1] + ')')();
    const { note, ...server } = DEFAULT;
    expect(demo).toEqual(server);
  });
});
