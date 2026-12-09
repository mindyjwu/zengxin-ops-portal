/**
 * 各角色在連後端版網站看到什麼（從真正的權限程式算出來，不是手寫）：docs/LOGIN_AND_VIEWS.md 的角色表由這裡產生，
 * __tests__/role-views.test.js 檢查文件裡的表和程式算出來的一模一樣，權限改了而文件沒改，測試會失敗。
 * 規則和 server/app.js 的 /api/me 旗標一致：canListEmployees、canEditEmployees、canChangeRole／canSeeAudit、canSvcView／canSvcImport、
 * canPayView／canPayEdit、canSeeReceipts、canSeeLocation。
 */
const { can, pageCode, canViewPage, canEditPage, roleKeys } = require('../server/permissions');
const { roles } = require('../server/roles.json');

const mark = b => (b ? '✓' : '—');
function viewsOf(role) {
  const c = k => can(role, k);
  return {
    role, name: roles[role].zh,
    staffList: c('mgmt') && c('exportAll'), editStaff: c('editEmp'), adminTools: c('perms'),
    svc: canEditPage(role, 'svc.case') ? '匯入' : canViewPage(role, 'svc.case') ? '檢視' : '—',
    pay: c('salary') && pageCode(role, 'pay.run') === '可編輯' ? '編輯' : c('salary') && canViewPage(role, 'pay.run') ? '檢視' : '—',
    receipts: c('finalize') || (c('mgmt') && c('exportAll')), location: c('punchLoc'), hrFinal: c('finalize')
  };
}
function viewsTable() {
  const head = '| 角色 | 員工名單 | 新增與修改員工（含職稱、直屬主管） | 改角色、稽核紀錄、簽核金額規則 | 仁寶 | 薪資頁 | 待補收據 | 打卡位置（後台） | 請假的人資複核 |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |';
  return head + '\n' + roleKeys.map(viewsOf).map(v => `| ${v.name} | ${mark(v.staffList)} | ${mark(v.editStaff)} | ${mark(v.adminTools)} | ${v.svc} | ${v.pay} | ${mark(v.receipts)} | ${mark(v.location)} | ${mark(v.hrFinal)} |`).join('\n');
}
module.exports = { viewsOf, viewsTable };
if (require.main === module) console.log(viewsTable());
