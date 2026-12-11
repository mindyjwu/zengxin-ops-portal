/**
 * 後端 API（第一版切片：登入、權限、打卡、稽核紀錄）。
 * createApp 把資料庫與 Google 驗證做成參數傳進來，測試時可以換成假的。
 */
const express = require('express');
require('./async-safe');   // 非同步路由出錯要回 500，不能讓程序結束
const { makeSession, readSession, parseCookies } = require('./auth');
const { createLoginLimiter } = require('./rate-limit');
const { can, requireCap, canViewPage, canEditPage, pageCode } = require('./permissions');
const { clientIp, punchRecord } = require('../backend/punch-ip');
const { employeesRouter } = require('./employees');
const { requestsRouter, canSee, OPEN } = require('./requests');
const { bizRouter } = require('./biz');
const { requestAttachmentsRouter } = require('./attachments');
const { createStorage } = require('./storage');
const { svcRouter } = require('./svc');
const { hourlyRouter } = require('./hourly');
const { payslipsRouter } = require('./pay-months');
const { splitRouter } = require('./split');
const { salaryRouter } = require('./salary');
const { insuranceRouter } = require('./insurance');
const { resolveModules } = require('./config');
const path = require('path');

function createApp({ db, verifyGoogle, config, storage }) {
  const cfg = { sessionSecret: '', allowedDomain: '', allowedOrigins: [], trustedHops: 1, devLogin: false, production: false, googleClientId: '', ...config };
  if (cfg.production && cfg.sessionSecret.length < 32) throw new Error('正式環境必須設定至少 32 字元的 SESSION_SECRET');
  /* 檔案儲存層：index.js 依環境變數建好傳進來；測試與本機沒傳就用記憶體；正式環境沒傳就不收附件（回 503），不會偷偷存到會消失的地方 */
  const files = storage !== undefined ? storage : (cfg.production ? null : createStorage({ storageDriver: 'memory' }));
  const maxUploadBytes = cfg.maxUploadBytes || 10 * 1024 * 1024;
  const modules = cfg.modules || resolveModules('', cfg.production), on = m => modules.includes(m);   // 模組開關：沒開的模組，路由不掛（回 404），選單也不顯示
  const app = express();
  app.disable('x-powered-by');
  // 一般請求上限 50KB；仁寶彙總那一條路由自己放寬到 4MB（在 svc.js）
  app.use((req, res, next) => req.path === '/api/svc/imports' ? next() : express.json({ limit: '50kb' })(req, res, next));

  /* 安全標頭：不讓別的網站把我們嵌進去、不讓瀏覽器亂猜檔案類型 */
  app.use((req, res, next) => {
    const loginPage = req.path === '/' || req.path === '/index.html';
    if (cfg.production) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');      // 只准用 HTTPS 連（瀏覽器記一年）
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store',
      /* 只允許自己的程式碼與 Google 登入的腳本，擋掉別人注入的腳本。
         登入頁多放行「style 屬性」（style-src-attr）：Google 登入按鈕會替自己的元素加行內樣式；屬性不能執行程式，所以影響很小，其他頁面不放行 */
      'Content-Security-Policy': "default-src 'self'; script-src 'self' https://accounts.google.com; frame-src https://accounts.google.com; connect-src 'self' https://accounts.google.com; style-src 'self' https://accounts.google.com; " + (loginPage ? "style-src-attr 'unsafe-inline'; " : '') + "img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" });
    next();
  });
  /* 會改資料的請求：如果帶了 Origin，必須是我們允許的網站（擋跨站偽造請求） */
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.headers.origin && cfg.allowedOrigins.length && !cfg.allowedOrigins.includes(req.headers.origin)) return res.status(403).json({ error: 'bad_origin' });
    next();
  });

  const ipOf = req => clientIp(req.headers, req.socket.remoteAddress, cfg.trustedHops);
  const audit = async (req, action, target, detail) =>
    db.query('INSERT INTO audit_log (actor_id, action, target, detail, ip) VALUES ($1,$2,$3,$4,$5)', [req.user ? req.user.id : null, action, target || null, detail ? JSON.stringify(detail) : null, ipOf(req)]);

  /* 辨識登入者：讀 cookie → 驗簽章 → 查員工（離職或停用的人立刻失效） */
  app.use(async (req, res, next) => {
    const s = readSession(parseCookies(req.headers.cookie).zx_session, cfg.sessionSecret);
    if (s) {
      const r = await db.query("SELECT id, name, email, role, unit_id FROM employees WHERE id=$1 AND status='active'", [s.sub]);
      if (r.rows[0]) req.user = r.rows[0];
    }
    next();
  });

  /* 登入失敗限流（B1）：計數放資料庫，幾個實例共用；成功登入不算，辦公室同一個 IP 的大家早上一起登入不會被擋 */
  const failLimit = createLoginLimiter(db, { max: cfg.loginFailMax || 20, windowMs: (cfg.loginWindowMin || 10) * 60_000 });
  const setSession = (res, empId) => {
    const attrs = ['HttpOnly', 'Path=/', 'SameSite=Lax', 'Max-Age=28800'].concat(cfg.production ? ['Secure'] : []);
    res.set('Set-Cookie', `zx_session=${makeSession(empId, cfg.sessionSecret)}; ${attrs.join('; ')}`);
  };
  const login = async (req, res, email) => {
    const r = await db.query("SELECT id, name, role FROM employees WHERE lower(email)=lower($1) AND status='active'", [email]);
    if (!r.rows[0]) { await audit(req, 'login_denied', email, { reason: 'not_an_employee' }); return false; }   // 呼叫端回 403（先記失敗次數，再回應）
    req.user = r.rows[0]; setSession(res, r.rows[0].id);
    await audit(req, 'login_ok', r.rows[0].id);
    res.json({ id: r.rows[0].id, name: r.rows[0].name, role: r.rows[0].role });
    return true;
  };

  app.get('/healthz', (req, res) => res.json({ ok: true }));                                                  // 活著嗎（不碰資料庫）
  app.get('/readyz', async (req, res) => { try { await db.query('SELECT 1'); res.json({ ok: true }); } catch (e) { res.status(503).json({ ok: false }); } });   // 資料庫連得上嗎（部署後的檢查用）
  /* 登入頁需要知道 Google 用戶端 ID（公開識別碼，不是密碼）與有沒有開假登入 */
  app.get('/auth/config', (req, res) => res.json({ googleClientId: cfg.googleClientId || '', devLogin: !!(cfg.devLogin && !cfg.production) }));

  app.post('/auth/google', async (req, res) => {
    const key = 'ip:' + (ipOf(req) || 'unknown');
    let gate;
    try { gate = await failLimit.check(key); } catch (e) { console.error('登入限流查詢失敗', e.message); return res.status(503).json({ error: 'try_again_later' }); }   // 限流查不到就不放行（寧可暫時不能登入）
    if (gate.blocked) { res.set('Retry-After', String(gate.retryAfterSec)); return res.status(429).json({ error: 'too_many_attempts', retryAfterSec: gate.retryAfterSec }); }
    let status = 0, body = null;   // 失敗時先記次數再回應，這樣回應之後馬上再試的人一定算得到
    try {
      const g = await verifyGoogle(String((req.body || {}).idToken || ''));
      if (!g.emailVerified) throw new Error('email_not_verified');
      if (cfg.allowedDomain && g.hd !== cfg.allowedDomain) throw new Error('wrong_domain');
      if (await login(req, res, g.email)) return;
      status = 403; body = { error: 'not_an_employee' };
    } catch (e) {
      await audit(req, 'login_denied', null, { reason: String(e.message || 'invalid_token').slice(0, 80) }).catch(() => {});
      status = 401; body = { error: 'invalid_login' };
    }
    try {
      const n = await failLimit.fail(key);
      if (n === failLimit.max) await audit(req, 'login_rate_limited', key, { failures: n, windowMinutes: failLimit.windowMs / 60_000 });   // 只在剛好到上限時記一筆，被攻擊時不會把稽核紀錄灌爆
    } catch (e) { console.error('登入失敗次數沒記到', e.message); }
    res.status(status).json(body);
  });

  /* 開發與測試用的假登入：只有明確開啟、且不是正式環境才存在 */
  if (cfg.devLogin && !cfg.production) app.post('/auth/dev-login', async (req, res) => { if (!(await login(req, res, String((req.body || {}).email || '')))) res.status(403).json({ error: 'not_an_employee' }); });

  app.post('/auth/logout', async (req, res) => {
    if (req.user) await audit(req, 'logout', req.user.id);
    res.set('Set-Cookie', 'zx_session=; HttpOnly; Path=/; Max-Age=0'); res.json({ ok: true });
  });

  const needLogin = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'login_required' });
  app.get('/api/me', needLogin, (req, res) => res.json({ id: req.user.id, name: req.user.name, role: req.user.role, unit: req.user.unit_id, canSeeLocation: can(req.user.role, 'punchLoc'),
    canListEmployees: can(req.user.role, 'mgmt') && can(req.user.role, 'exportAll'), canEditEmployees: can(req.user.role, 'editEmp'), canChangeRole: can(req.user.role, 'perms'), canSeeAudit: can(req.user.role, 'perms'),
    modules, canSvcView: on('svc') && canViewPage(req.user.role, 'svc.case'), canSvcImport: on('svc') && canEditPage(req.user.role, 'svc.case'), canSvcPay: on('svc') && can(req.user.role, 'salary'),
    canPayView: on('pay') && can(req.user.role, 'salary') && canViewPage(req.user.role, 'pay.run'), canPayEdit: on('pay') && can(req.user.role, 'salary') && pageCode(req.user.role, 'pay.run') === '可編輯', canPayEarly: on('pay') && can(req.user.role, 'editEmp') && can(req.user.role, 'salary'),
    canSeeReceipts: can(req.user.role, 'finalize') || (can(req.user.role, 'mgmt') && can(req.user.role, 'exportAll')) }));

  /* 打卡：IP 由伺服器自己讀；回傳給手機的內容不含位置（位置只給後台） */
  app.post('/api/punch', needLogin, async (req, res) => {
    const { kind, clientAt, offline } = req.body || {};
    if (!['in', 'out'].includes(kind)) return res.status(400).json({ error: 'bad_kind' });
    const ca = clientAt ? new Date(clientAt) : null;
    if (clientAt && (isNaN(ca) || ca.getTime() > Date.now() + 5 * 60_000)) return res.status(400).json({ error: 'bad_client_time' });
    const offices = (await db.query('SELECT name, cidrs FROM offices')).rows;
    const rec = punchRecord({ empId: req.user.id, type: kind, headers: req.headers, socketAddress: req.socket.remoteAddress, offices, trustedHops: cfg.trustedHops });
    const minute = t => new Date(Math.floor(t.getTime() / 60000) * 60000);   // 打卡一律以「分」為單位：秒數捨去，算工時、遲到、加班都只看到分鐘（12/3 會議決定）
    const r = await db.query('INSERT INTO punches (emp_id, kind, at, client_at, offline_queued, ip, net_kind, net_place, keep_until) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id, at',
      [req.user.id, kind, minute(new Date()).toISOString(), ca ? minute(ca).toISOString() : null, !!offline, rec.ip, rec.netKind, rec.netPlace, rec.keepUntil]);
    await audit(req, 'punch', req.user.id, { kind, offline: !!offline });
    res.status(201).json({ id: r.rows[0].id, at: r.rows[0].at, kind });
  });

  /* 查打卡：自己的永遠可以看（不含位置）；別人的要有管理權限，位置還要有 punchLoc，而且每次查都留紀錄 */
  app.get('/api/punches', needLogin, async (req, res) => {
    const emp = String(req.query.emp || req.user.id);
    const mine = emp === req.user.id;
    if (!mine && !(can(req.user.role, 'mgmt') && can(req.user.role, 'exportAll'))) { await audit(req, 'denied', '/api/punches', { emp }); return res.status(403).json({ error: 'forbidden' }); }
    const withLoc = can(req.user.role, 'punchLoc') && !mine;
    const r = await db.query(`SELECT id, emp_id, kind, at, client_at, offline_queued${withLoc ? ', ip, net_kind, net_place' : ''} FROM punches WHERE emp_id=$1 ORDER BY at DESC LIMIT 200`, [emp]);
    if (!mine) await audit(req, 'view_punches', emp, { rows: r.rows.length, withLocation: withLoc });
    res.json(r.rows);
  });

  app.get('/api/audit', needLogin, requireCap('perms', audit), async (req, res) => {
    const r = await db.query('SELECT id, at, actor_id, action, target, detail, ip FROM audit_log ORDER BY id DESC LIMIT 200');
    res.json(r.rows);
  });

  app.use('/api/employees', needLogin, employeesRouter({ db, audit }));
  /* 沒開的模組：整個路徑回 404（不是「有路由但沒權限」；連登入與否都不看，不洩漏任何東西） */
  const moduleOff = (...paths) => paths.forEach(p => app.use(p, (req, res) => res.status(404).json({ error: 'module_disabled' })));
  if (on('svc')) app.use('/api/svc', needLogin, svcRouter({ db, audit })); else moduleOff('/api/svc');
  if (on('pay')) {
    app.use('/api/pay/hourly', needLogin, hourlyRouter({ db, audit }));
    app.use('/api/pay/split', needLogin, splitRouter({ db, audit }));
    app.use('/api/pay/salary', needLogin, salaryRouter({ db, audit }));
    app.use('/api/pay/insurance', needLogin, insuranceRouter({ audit }));
    app.use('/api/payslips', needLogin, payslipsRouter({ db, audit }));
  } else moduleOff('/api/pay', '/api/payslips');
  app.use('/api/biz', needLogin, bizRouter({ db, audit }));          // 簽核申請單（報價、出差、零佣金）：屬 core 模組
  app.use('/api/requests/:id/attachments', needLogin, requestAttachmentsRouter({ db, audit, storage: files, maxBytes: maxUploadBytes, canSee, OPEN }));
  app.use('/api', needLogin, requestsRouter({ db, audit }));
  app.use(express.static(path.join(__dirname, '..', 'web'), { index: 'index.html', maxAge: 0 }));

  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'file_too_large', maxBytes: maxUploadBytes });
    console.error(err); res.status(500).json({ error: 'server_error' });
  });   // eslint-disable-line no-unused-vars
  return app;
}

module.exports = { createApp };
