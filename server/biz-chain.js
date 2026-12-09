/**
 * 簽核申請單的簽核路徑（純函式，不碰資料庫）。規則取自展示站（ltc-portal.html 的 bizPath、bizLevels、bizChain），測試逐項對照。
 *
 *  1. 依申請人的職稱在組織圖 V3 的位置往上排（approval-v3.json）；
 *  2. 圖上有、但現在沒有人的職位＝空缺，自動略過（仍留在路徑上顯示）；
 *  3. 職稱不在 V3 圖上（護理師、系統管理員）或沒設定職稱：改依直屬主管一路往上；
 *  4. 金額規則決定要簽到第幾層：只算「有人」的層，空缺不算一層；
 *  5. 同一個職位有好幾個人時（例如好幾位日照社工）：暫定先選申請人的直屬主管（如果他是這個職位），否則員編最小的。需求端還沒說誰簽，這是暫定的。
 */
const V3 = require('./approval-v3.json');

const TITLE_ZH = Object.fromEntries(Object.entries(V3.titles).map(([k, v]) => [k, v.zh]));
const isGlobal = label => V3.global.includes(label);

/** 申請人職稱往上的職位名稱；職稱不在 V3 圖上就回 null */
function v3Tail(title) {
  if (!title) return null;
  for (const c of V3.chains) {
    const i = c.chain.findIndex(label => (V3.roles[label] || []).includes(title));
    if (i >= 0) return c.chain.slice(i + 1);
  }
  return null;
}

/** 這個職位現在由誰擔任（沒有人就回 null＝空缺） */
const active = s => (s.status || 'active') === 'active';   // staff 可以含已停用的人（走直屬主管時要穿過他們）；能簽核的只有在職的人
function holderOf(label, applicant, staff) {
  const titles = V3.roles[label] || [], ok = s => active(s) && s.id !== applicant.id && titles.includes(s.title);
  const sameUnit = staff.filter(s => ok(s) && s.unit_id === applicant.unit_id);
  const pool = isGlobal(label) ? (sameUnit.length ? sameUnit : staff.filter(ok)) : sameUnit;   // 跨單位的職位（管理者、老闆、人資…）本單位沒有人就找別的單位；其餘只找本單位
  if (!pool.length) return null;
  const mine = pool.find(s => s.id === applicant.manager_id);
  return (mine || pool.slice().sort((a, b) => (a.id < b.id ? -1 : 1))[0]).id;
}

/** 依直屬主管一路往上（職稱不在 V3 圖上時）；離職的主管略過、避免繞圈 */
function managerChain(applicant, staff) {
  const byId = new Map(staff.map(s => [s.id, s])), out = [], seen = new Set([applicant.id]);
  let cur = applicant.manager_id;
  while (cur && !seen.has(cur)) {
    seen.add(cur); const m = byId.get(cur);
    if (m && active(m)) out.push({ label: TITLE_ZH[m.title] || '直屬主管', approverId: m.id });   // 離職（停用）的主管不簽，但他的主管還是要往上找
    cur = m ? m.manager_id : null;
  }
  return out;
}

/** 完整路徑（還沒依金額截斷）：[{label, approverId|null}]；fallback＝true 表示是依直屬主管排的 */
function buildPath(applicant, staff) {
  const tail = v3Tail(applicant.title);
  if (!tail) return { fallback: true, steps: managerChain(applicant, staff) };
  return { fallback: false, steps: tail.map(label => ({ label, approverId: holderOf(label, applicant, staff) })) };
}

/** 金額對應的簽核層數：取「起算金額 ≤ 申請金額」中最高的那一列；'all'＝每一層 */
function levelsFor(amount, rules) {
  let lv = 'all';
  for (const r of (rules || []).slice().sort((a, b) => a.min - b.min)) if (amount >= r.min) lv = r.levels;
  return lv;
}

/** 依層數截斷：只算有人的層，空缺不算一層但留在路徑上 */
function truncate(steps, levels) {
  if (levels === 'all') return steps.slice();
  const out = []; let n = 0;
  for (const s of steps) { out.push(s); if (s.approverId && ++n >= +levels) break; }
  return out;
}

function chainFor(applicant, staff, amount, rules) {
  const { fallback, steps } = buildPath(applicant, staff), levels = levelsFor(amount, rules);
  return { fallback, levels, steps: truncate(steps, levels) };
}

/** 檢查金額規則設定：第一列起算 0；其餘起算金額嚴格遞增；層數是 'all' 或 1–5；最多 10 列。回傳錯誤代碼或 null */
function checkRules(rules) {
  if (!Array.isArray(rules) || !rules.length || rules.length > 10) return 'bad_rules';
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i];
    if (!r || typeof r !== 'object' || !Number.isInteger(r.min) || r.min < 0 || r.min > 1e10) return 'bad_rules';
    if (i === 0 ? r.min !== 0 : r.min <= rules[i - 1].min) return 'bad_rules';
    if (!(r.levels === 'all' || (Number.isInteger(r.levels) && r.levels >= 1 && r.levels <= 5))) return 'bad_rules';
  }
  return null;
}

module.exports = { V3, TITLE_ZH, v3Tail, holderOf, buildPath, levelsFor, truncate, chainFor, checkRules };
