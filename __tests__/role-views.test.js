/** 登入頁與各角色畫面的說明（docs/LOGIN_AND_VIEWS.md）：角色表要和權限程式算出來的一樣，也要和網站實際回傳的 /api/me 旗標一致。 */
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const { createDb } = require('../server/db');
const { createApp } = require('../server/app');
const { roleKeys } = require('../server/permissions');
const { viewsOf, viewsTable } = require('../scripts/role-views');

test('the role table in the document is exactly what the permission code produces', () => {
  const doc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'LOGIN_AND_VIEWS.md'), 'utf8');
  expect(doc).toContain(viewsTable());
  expect(roleKeys).toHaveLength(15); expect(doc).toContain('角色共 15 種');
});

test('for every role, what the document says matches what /api/me tells the web page to show', async () => {
  const db = await createDb(), app = createApp({ db, verifyGoogle: async () => ({}), config: { sessionSecret: 'test-secret-test-secret-test-secret-00', devLogin: true } });
  try {
    await db.query("INSERT INTO units (id,name) VALUES ('J02','示範') ON CONFLICT DO NOTHING");
    for (const [i, role] of roleKeys.entries()) {
      await db.query("INSERT INTO employees (id,name,email,unit_id,role,hired_at) VALUES ($1,$2,$3,'J02',$4,'2024-01-01')", ['J02' + String(9000 + i), role, `${role}@example.test`, role]);
      const a = request.agent(app); expect((await a.post('/auth/dev-login').send({ email: `${role}@example.test` })).status).toBe(200);
      const me = (await a.get('/api/me')).body, v = viewsOf(role);
      expect({ role, list: me.canListEmployees, edit: me.canEditEmployees, change: me.canChangeRole, audit: me.canSeeAudit, svc: me.canSvcView, svcImport: me.canSvcImport, pay: me.canPayView, payEdit: me.canPayEdit, receipts: me.canSeeReceipts, loc: me.canSeeLocation })
        .toEqual({ role, list: v.staffList, edit: v.editStaff, change: v.adminTools, audit: v.adminTools, svc: v.svc !== '—', svcImport: v.svc === '匯入', pay: v.pay !== '—', payEdit: v.pay === '編輯', receipts: v.receipts, loc: v.location });
    }
  } finally { await db.close(); }
});

test('the login page promises what the server does: Google sign-in only, no password field; the failure messages in the document exist in the page', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8'), js = fs.readFileSync(path.join(__dirname, '..', 'web', 'login.js'), 'utf8'), doc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'LOGIN_AND_VIEWS.md'), 'utf8');
  expect(html).not.toMatch(/type="password"/i); expect(html).toContain('請用公司的 Google 帳號登入');
  for (const msg of ['這個帳號不在員工名單裡，請聯絡人資。', '登入沒有成功，請再試一次或聯絡管理員。', '嘗試次數太多，請稍後再試。']) { expect(js).toContain(msg); expect(doc).toContain(msg); }
});
