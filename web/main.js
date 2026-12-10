/* 誠馨入口（連後端版）：單頁應用，資料全部來自伺服器 API。沒有行內腳本與樣式（內容安全政策）。 */
(async () => {
  const view = document.getElementById('view');
  const J = { 'Content-Type': 'application/json' };

  /* ---------- 小工具 ---------- */
  const api = async (url, opt) => { const r = await fetch(url, opt); let data = null; try { data = await r.json(); } catch (_) { /* 沒有內容 */ } return { ok: r.ok, status: r.status, data }; };
  const post = (url, body) => api(url, { method: 'POST', headers: J, body: JSON.stringify(body || {}) });
  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v === false || v == null) continue; if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
    return el;
  };
  const TZ = 'Asia/Taipei';
  const fmt = iso => iso ? new Intl.DateTimeFormat('zh-TW', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)).replace(/\//g, '-') : '';
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  const hrs = n => (+n).toFixed(1).replace(/\.0$/, '');
  /* 時間長度一律用「小時＋分鐘」顯示（12/10）：152 分鐘 → 2 小時 32 分；不到一小時只顯示分鐘 */
  const hm = m => { m = Math.max(0, Math.round(+m || 0)); const hh = Math.floor(m / 60), r = m % 60; return hh ? `${hh} 小時 ${r} 分` : `${r} 分`; };
  const STATUS = { delegate: ['待代理人確認', 'info'], pending: ['待主管簽核', 'warn'], countersign: ['待人資複核', 'info'], approved: ['已核准', 'ok'], rejected: ['已駁回', 'bad'], cancelled: ['已銷假', ''], withdrawn: ['已抽單', ''] };
  const KIND = { leave: '請假', overtime: '加班', punch_fix: '補打卡' };
  const chip = s => h('span', { class: 'chip ' + (STATUS[s] || ['', ''])[1] }, (STATUS[s] || [s])[0]);
  const ERR = {
    bad_period: '起訖時間不對。', bad_duration: '時間長度要大於 0，而且是整數分鐘。', overtime_over_12_hours: '加班一次最多 12 小時。', hours_exceed_period: '請假時數超過起訖時間。', unknown_leave_type: '假別不存在。',
    leave_type_for_designated_staff_only: '這個假別只有指定員工可以使用。', exceeds_per_event_limit: '超過每次事件的上限。', quota_exceeded: '超過額度。', leave_overlaps: '這段時間已經有請假申請。',
    bad_date_or_time: '日期或時間格式不對。', comp_must_be_pay_or_comp: '請選擇換加班費或補休。', hours_exceed_time_range: '加班時數超過起訖時間。',
    monthly_overtime_cap: '本月加班已超過上限（46 小時）。', cannot_fix_the_future: '不能補未來的打卡。', bad_kind: '請選擇上班或下班。', forbidden: '你沒有這個權限。', not_found: '找不到。', not_open: '這張單已經處理過了。',
    reject_needs_reason: '駁回要寫理由。', delegate_required: '請選一位職務代理人。', bad_delegate: '職務代理人要是在職的同事，而且不能是自己。', not_waiting_for_delegate: '這張單已經不在等代理人確認，不能改選。', same_delegate: '這已經是目前的代理人。', receipt_must_be_pdf_or_photo: '診所收據只收 PDF 或照片（jpg、png、heic 等）。', file_type_not_allowed: '這種檔案不能上傳。', content_does_not_match_extension: '檔案內容和副檔名對不起來，請確認檔案沒有壞掉。', empty_file: '檔案是空的。', file_too_large: '檔案太大。', too_many_attachments: '附件最多 5 個。', storage_not_configured: '系統還沒有設定檔案儲存，暫時不能上傳。', bad_summary: '匯入的內容格式不對。', no_data_for_month: '這個月還沒有資料。', bad_month: '月份格式不對。', bad_config: '規則設定不合理（級距要由小到大、倍率不能是負數）。', bad_rows: '沒有資料，或一次超過 600 人。', bad_emp_no: '工號格式不對。', bad_value: '有欄位不是正確的數字。', bad_ot: '加班分鐘要有 14 段。', duplicate_emp_no: '檔案裡有重複的工號。', month_published: '這個月已發布並鎖定，要改請先到「本月結果」退回修改。', blocking_warnings: '有嚴重提醒，請先處理或確認。', reason_required: '退回要寫原因（至少 5 個字）。', not_published: '這個月還沒發布。', no_svc_data: '這個月還沒有匯入仁寶檔（先到「仁寶」頁匯入）。', no_label_data: '這個月的仁寶檔是舊版匯入的，沒有「加班類型」資料，請重新匯入仁寶檔。', nobody_matched: '沒有任何一位居服員對得到員編，請先指定員編。', same_emp_no_twice: '兩位仁寶居服員指定到同一個員編，請檢查。', bad_day_type: '日別不對。', bad_label: '標籤不能空白。', bad_worker: '姓名不能空白。', bad_plan: '方案只能是 A 或 B。', bad_extra: '有不認得的加扣項。', bad_kind: '類型不對。', bad_date: '日期不對。', bad_amount: '金額要是 0 以上的數字。', corrects_required: '更正要指出更正哪一筆（要是這位同仁的）。', correction_date_mismatch: '更正的生效日要和被更正那一筆一樣。', corrects_only_for_correction: '只有「更正」才能指定被更正的那一筆。', unknown_employees: '名冊裡沒有這些員編，整份沒有匯入。', duplicate_row: '檔案裡同一個人同一天出現兩次。', only_approved_can_be_cancelled: '只有已核准的才能銷假。', login_required: '請重新登入。', server_error: '伺服器出錯，請稍後再試。'
  };
  const errText = (d) => { const base = ERR[d && d.error] || '失敗，請再試一次。'; return d && d.error === 'quota_exceeded' ? `${base}剩 ${hm(d.leftMin)}，你申請 ${hm(d.requestedMin)}。` : d && d.limitMinutes ? `${base}上限 ${hm(d.limitMinutes)}。` : base; };
  const msgBox = () => h('div', { class: 'msg hidden', role: 'status' });
  const say = (box, text, kind) => { box.textContent = text; box.className = 'msg ' + (kind || ''); };

  /* ---------- 登入狀態與選單 ---------- */
  const meR = await api('/api/me');
  if (!meR.ok) { location.href = '/'; return; }
  const me = meR.data;
  document.getElementById('who').textContent = `${me.name}（${me.id}）`;
  let inboxCount = 0;
  const nav = document.getElementById('nav');
  async function drawNav(current) {
    inboxCount = (await api('/api/requests/inbox')).data?.length || 0; const bizCount = (await api('/api/biz/requests/inbox')).data?.length || 0;   // 兩個徽章各算各的：待我簽核（請假等）、簽核申請單
    nav.textContent = '';
    const link = (text, href, extra) => h('a', { href, 'aria-current': current === href ? 'page' : false }, text, extra);
    nav.append(link('首頁', '#/home'), link('申請', '#/apply/leave'), link('我的申請', '#/mine'),
      link('待我簽核', '#/inbox', inboxCount ? h('span', { class: 'badge', 'aria-label': inboxCount + ' 件待簽' }, inboxCount) : null), link('簽核申請單', '#/biz', bizCount ? h('span', { class: 'badge', 'aria-label': bizCount + ' 件待簽' }, bizCount) : null));
    if (me.canSvcView) nav.append(link('仁寶', '#/svc'));
    if (me.canPayView) nav.append(link('時薪制', '#/pay'), link('拆帳制', '#/split'), link('月薪資料', '#/salary'));
    if ((me.modules || []).includes('pay') && ((await api('/api/payslips/mine')).data || []).length) nav.append(link('我的薪資單', '#/payslips'));
    if (me.canListEmployees) nav.append(h('a', { href: '/admin.html' }, '員工管理'));
    if (me.canSeeReceipts) nav.append(link('待補收據', '#/receipts'));
    if (me.canSeeAudit) nav.append(link('稽核紀錄', '#/audit'));
    nav.append(h('a', { href: '#', onclick: async e => { e.preventDefault(); await post('/auth/logout'); location.href = '/'; } }, '登出'));
  }

  /* ---------- 首頁：打卡、餘額、待辦 ---------- */
  async function home() {
    const box = msgBox();
    const punchList = h('tbody');
    const loadPunches = async () => {
      const { data } = await api('/api/punches'); punchList.textContent = '';
      (data || []).slice(0, 6).forEach(p => punchList.append(h('tr', {}, h('td', {}, p.kind === 'in' ? '上班' : '下班'), h('td', {}, fmt(p.at)), h('td', {}, p.offline_queued ? '離線補傳' : ''))));
      if (!(data || []).length) punchList.append(h('tr', {}, h('td', { colspan: 3, class: 'muted' }, '還沒有打卡紀錄')));
    };
    const punch = async kind => {
      const { ok, data } = await post('/api/punch', { kind, clientAt: new Date().toISOString() });
      if (ok) { say(box, (kind === 'in' ? '上班' : '下班') + '打卡成功：' + fmt(data.at), 'ok'); await loadPunches(); } else say(box, errText(data), 'bad');
      box.classList.remove('hidden');
    };
    const balBody = h('tbody');
    api('/api/leave/balance').then(({ data }) => (data || []).filter(b => ['annual', 'sick', 'personal', 'family', 'menstrual', 'comp'].includes(b.code)).forEach(b =>
      balBody.append(h('tr', {}, h('td', {}, b.name), h('td', { class: 'num' }, b.left == null ? '不設上限' : hm(b.leftMin)), h('td', { class: 'num' }, hm(b.usedMin || 0)), h('td', { class: 'num' }, hm(b.pendingMin || 0))))));
    const mine = (await api('/api/requests')).data || [];
    const open = mine.filter(r => ['delegate', 'pending', 'countersign'].includes(r.status)).length;
    view.append(h('div', { class: 'grid2' },
      h('section', { class: 'card' }, h('h2', {}, '打卡'),
        h('div', { class: 'btnrow' }, h('button', { id: 'btnIn', onclick: () => punch('in') }, '上班打卡'), h('button', { id: 'btnOut', class: 'ghost', onclick: () => punch('out') }, '下班打卡')),
        box, h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '種類'), h('th', {}, '時間'), h('th', {}, ''))), punchList)),
        h('p', { class: 'muted' }, '打卡位置只有有權限的後台人員看得到，這個畫面不會顯示。')),
      h('section', { class: 'card' }, h('h2', {}, '待辦'),
        h('p', {}, '我的申請處理中：', h('b', {}, open), ' 件'),
        me.canListEmployees || inboxCount ? h('p', {}, '待我簽核：', h('b', {}, inboxCount), ' 件 ', h('a', { href: '#/inbox' }, '前往')) : null,
        h('h2', {}, '假別餘額'), h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '假別'), h('th', {}, '剩餘'), h('th', {}, '已用'), h('th', {}, '待簽'))), balBody)))));
    await loadPunches();
  }

  /* ---------- 申請：請假、加班、補打卡 ---------- */
  const field = (label, input, id) => h('div', {}, h('label', { for: id }, label), input);
  async function apply(kind) {
    const tabs = h('div', { class: 'tabs', role: 'tablist' }, ...[['leave', '請假'], ['overtime', '加班'], ['punchfix', '補打卡']].map(([k, t]) => h('a', { href: '#/apply/' + k, 'aria-current': kind === k })));
    [...tabs.children].forEach((a, i) => { a.textContent = ['請假', '加班', '補打卡'][i]; });
    const box = msgBox(), form = h('form', { class: 'card', id: 'applyForm' });
    const done = (ok, data, okText) => { say(box, ok ? okText : errText(data), ok ? 'ok' : 'bad'); box.classList.remove('hidden'); if (ok) { form.reset(); drawNav(); } };
    if (kind === 'leave') {
      const bal = (await api('/api/leave/balance')).data || [];
      const sel = h('select', { id: 'lType', required: true }, ...bal.map(b => h('option', { value: b.code }, b.name + (b.leftMin != null ? `（剩 ${hm(b.leftMin)}）` : ''))));
      const [dels, lset] = [(await api('/api/leave/delegates')).data || [], (await api('/api/leave/settings')).data || { delegateRequired: true }];
      const delSel = h('select', { id: 'lDelegate', required: !!lset.delegateRequired }, h('option', { value: '' }, lset.delegateRequired ? '請選一位同事' : '不指定（選填）'), ...dels.map(p => h('option', { value: p.id }, `${p.name}（${p.id}）`)));
      const needsReceipt = () => (bal.find(b => b.code === sel.value) || {}).receiptRequired;
      const receiptNote = h('div', { id: 'receiptNote', class: 'msg warn hidden', role: 'note' }, '這個假別需要附診所收據（PDF 或照片）。可以先送出申請，送出後會帶你到上傳頁；當天還拿不到收據的話，之後再補也可以。');
      const showNote = () => receiptNote.classList.toggle('hidden', !needsReceipt()); sel.addEventListener('change', showNote); setTimeout(showNote, 0);
      const d1 = h('input', { id: 'lFrom', type: 'date', required: true, value: today() }), t1 = h('input', { id: 'lFromT', type: 'time', value: '08:00', required: true });
      const d2 = h('input', { id: 'lTo', type: 'date', required: true, value: today() }), t2 = h('input', { id: 'lToT', type: 'time', value: '17:00', required: true });
      const hrsIn = h('input', { id: 'lHours', type: 'number', min: '0', step: '1', value: '8', required: true }), minIn = h('input', { id: 'lMinutes', type: 'number', min: '0', max: '59', step: '1', value: '0', required: true });
      const reason = h('textarea', { id: 'lReason', maxlength: '500' });
      const quick = (t, a, b, n) => h('button', { type: 'button', class: 'ghost', onclick: () => { t1.value = a; t2.value = b; hrsIn.value = n; minIn.value = 0; } }, t);
      form.append(h('h2', {}, '請假申請'), h('div', { class: 'row' }, field('假別', sel, 'lType'), field('開始日期', d1, 'lFrom'), field('開始時間', t1, 'lFromT'), field('結束日期', d2, 'lTo'), field('結束時間', t2, 'lToT'), field('請假時間：小時', hrsIn, 'lHours'), field('分鐘', minIn, 'lMinutes')),
        h('div', { class: 'btnrow' }, quick('全天 8 小時', '08:00', '17:00', 8), quick('上午 4 小時', '08:00', '12:00', 4), quick('下午 4 小時', '13:00', '17:00', 4)),
        field(lset.delegateRequired ? '職務代理人（必填，先請他確認，再送主管）' : '職務代理人（選填）', delSel, 'lDelegate'), receiptNote, field('事由', reason, 'lReason'), box, h('button', { type: 'submit' }, '送出申請'));
      form.addEventListener('submit', async e => { e.preventDefault(); const { ok, data } = await post('/api/leave', { leaveType: sel.value, start: `${d1.value}T${t1.value}:00+08:00`, end: `${d2.value}T${t2.value}:00+08:00`, minutes: (+hrsIn.value || 0) * 60 + (+minIn.value || 0), reason: reason.value, delegateId: delSel.value || undefined }); if (ok && data.receipt && data.receipt.required) { location.hash = '#/request/' + data.id + '?new=1'; return; } done(ok, data, '已送出：' + (data && data.no) + (ok && data.status === 'delegate' ? '，等職務代理人確認' : '，等待主管簽核')); });
    } else if (kind === 'overtime') {
      const d = h('input', { id: 'oDate', type: 'date', required: true, value: today() }), s = h('input', { id: 'oFrom', type: 'time', value: '17:00', required: true }), e2 = h('input', { id: 'oTo', type: 'time', value: '19:00', required: true });
      const hrsIn = h('input', { id: 'oHours', type: 'number', min: '0', max: '12', step: '1', value: '2', required: true }), minIn = h('input', { id: 'oMinutes', type: 'number', min: '0', max: '59', step: '1', value: '0', required: true });
      const comp = h('select', { id: 'oComp' }, h('option', { value: 'pay' }, '換加班費'), h('option', { value: 'comp' }, '換補休'));
      const reason = h('textarea', { id: 'oReason', maxlength: '500' });
      const calc = () => { const [a, b] = s.value.split(':').map(Number), [c, dd] = e2.value.split(':').map(Number); const m = (c * 60 + dd) - (a * 60 + b); if (m > 0) { const t = Math.min(720, m); hrsIn.value = Math.floor(t / 60); minIn.value = t % 60; } };   // 起訖時間算到分鐘
      s.addEventListener('change', calc); e2.addEventListener('change', calc);
      form.append(h('h2', {}, '加班申請'), h('div', { class: 'row' }, field('加班日期', d, 'oDate'), field('開始時間', s, 'oFrom'), field('結束時間', e2, 'oTo'), field('加班時間：小時', hrsIn, 'oHours'), field('分鐘', minIn, 'oMinutes'), field('補償方式', comp, 'oComp')), field('事由', reason, 'oReason'), box, h('button', { type: 'submit' }, '送出申請'));
      form.addEventListener('submit', async ev => { ev.preventDefault(); const { ok, data } = await post('/api/overtime', { workDate: d.value, startTime: s.value, endTime: e2.value, minutes: (+hrsIn.value || 0) * 60 + (+minIn.value || 0), comp: comp.value, reason: reason.value }); done(ok, data, '已送出：' + (data && data.no)); });
    } else {
      const d = h('input', { id: 'fDate', type: 'date', required: true, value: today() }), t = h('input', { id: 'fTime', type: 'time', required: true, value: '08:30' });
      const k = h('select', { id: 'fKind' }, h('option', { value: 'in' }, '上班'), h('option', { value: 'out' }, '下班'));
      const reason = h('textarea', { id: 'fReason', maxlength: '500' });
      form.append(h('h2', {}, '補打卡申請'), h('div', { class: 'row' }, field('日期', d, 'fDate'), field('時間', t, 'fTime'), field('種類', k, 'fKind')), field('事由', reason, 'fReason'), box, h('button', { type: 'submit' }, '送出申請'));
      form.addEventListener('submit', async ev => { ev.preventDefault(); const { ok, data } = await post('/api/punch-fix', { fixDate: d.value, fixTime: t.value, kind: k.value, reason: reason.value }); done(ok, data, '已送出：' + (data && data.no)); });
    }
    view.append(tabs, form);
  }

  /* ---------- 單據清單與詳情 ---------- */
  const summary = r => r.kind === 'leave' ? `${r.leave_type_name || r.leave_type}　${fmt(r.start_at)} ～ ${fmt(r.end_at)}（${hm(r.minutes)}）` : r.kind === 'overtime' ? `${String(r.work_date).slice(0, 10)} ${String(r.start_time).slice(0, 5)}–${String(r.end_time).slice(0, 5)}（${hm(r.minutes)}，${r.comp === 'comp' ? '換補休' : '換加班費'}）` : `${String(r.fix_date).slice(0, 10)} ${String(r.fix_time).slice(0, 5)} ${r.punch_kind === 'in' ? '上班' : '下班'}`;
  const table = (rows, withEmp) => {
    const tb = h('tbody');
    rows.forEach(r => tb.append(h('tr', { class: 'click', tabindex: '0', onclick: () => { location.hash = '#/request/' + r.id; }, onkeydown: e => { if (e.key === 'Enter') location.hash = '#/request/' + r.id; } },
      h('td', {}, r.no), h('td', {}, KIND[r.kind]), withEmp ? h('td', {}, r.empName) : null, h('td', {}, summary(r)), h('td', {}, chip(r.status)))));
    if (!rows.length) tb.append(h('tr', {}, h('td', { colspan: 5, class: 'muted' }, '沒有資料')));
    return h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '單號'), h('th', {}, '類型'), withEmp ? h('th', {}, '申請人') : null, h('th', {}, '內容'), h('th', {}, '狀態'))), tb));
  };
  async function mine() { view.append(h('section', { class: 'card' }, h('h2', {}, '我的申請'), table((await api('/api/requests')).data || [], false))); }
  async function inbox() { view.append(h('section', { class: 'card' }, h('h2', {}, '待我簽核'), table((await api('/api/requests/inbox')).data || [], true))); }

  /* 病假的診所收據（12/9 會議）：可以先送出、事後補送；只收 PDF 或照片。核准後還能補送，但不能刪。 */
  async function receiptPanel(d, justFiled) {
    const r = d.receipt; if (!r) return null;
    const list = (await api(`/api/requests/${d.id}/attachments`)).data || [], isMine = d.empId === me.id;
    const open = ['delegate', 'pending', 'countersign'].includes(d.status), canUpload = isMine && (open || d.status === 'approved'), canDelete = isMine && open, box = msgBox();
    const reload = () => route();
    const file = h('input', { id: 'receiptFile', type: 'file', accept: '.pdf,.jpg,.jpeg,.png,.heic,.heif,.webp,application/pdf,image/*', 'aria-label': '選擇診所收據（PDF 或照片）' });
    const upload = async () => {
      const f = file.files[0]; if (!f) return;
      const res = await fetch(`/api/requests/${d.id}/attachments`, { method: 'POST', headers: { 'X-Filename': encodeURIComponent(f.name), 'Content-Type': f.type || 'application/octet-stream' }, body: f });
      const data = await res.json().catch(() => ({}));
      if (res.ok) { reload(); return; }
      say(box, errText(data), 'bad'); box.classList.remove('hidden'); file.value = '';
    };
    const rows = list.map(a => h('li', {}, h('a', { href: `/api/requests/${d.id}/attachments/${a.id}`, download: '' }, a.filename), `（${Math.max(1, Math.round(a.size / 1024))} KB，${fmt(a.uploadedAt)}）`,
      canDelete ? h('button', { type: 'button', class: 'ghost', 'data-del': a.id, onclick: async () => { const x = await api(`/api/requests/${d.id}/attachments/${a.id}`, { method: 'DELETE' }); if (x.ok) reload(); else { say(box, errText(x.data), 'bad'); box.classList.remove('hidden'); } } }, '刪除') : null));
    return h('section', { class: 'card', id: 'receiptBox' }, h('h2', {}, '診所收據'),
      r.status === 'pending' ? h('div', { id: 'receiptBanner', class: 'msg warn' }, (justFiled ? '申請已送出。' : '') + '病假需要附診所收據（PDF 或照片），目前還沒有。' + (isMine ? '就醫當天拿不到的話，之後補送也可以。' : '') + (r.pendingDays ? `已經等了 ${r.pendingDays} 天。` : ''))
        : h('div', { id: 'receiptBanner', class: 'msg ok' }, `已附 ${r.count} 個檔案。`),
      rows.length ? h('ul', { id: 'receiptList' }, rows) : null,
      canUpload ? h('div', { class: 'btnrow' }, file, h('button', { type: 'button', id: 'receiptUpload', onclick: upload }, r.status === 'pending' ? '上傳收據' : '再補一個檔案')) : null,
      !canUpload && isMine ? h('p', { class: 'muted' }, '這張單已經結束，不能再補送。') : null, box);
  }
  async function detail(id, justFiled) {
    const { ok, data: d } = await api('/api/requests/' + id);
    if (!ok) { view.append(h('div', { class: 'msg bad' }, errText(d))); return; }
    const box = msgBox(), comment = h('textarea', { id: 'comment', maxlength: '500', placeholder: '意見（駁回必填）' });
    const act = async (path, needReason) => { if (needReason && !comment.value.trim()) { say(box, ERR.reject_needs_reason, 'bad'); box.classList.remove('hidden'); return; } const r = await post(`/api/requests/${id}/${path}`, { comment: comment.value }); if (r.ok) { await drawNav(); route(); } else { say(box, errText(r.data), 'bad'); box.classList.remove('hidden'); } };
    const open = ['delegate', 'pending', 'countersign'].includes(d.status), isMine = d.empId === me.id;
    const hist = h('tbody', {}, ...d.history.map(x => h('tr', {}, h('td', {}, fmt(x.at)), h('td', {}, x.actor_name), h('td', {}, { applicant: '申請人', delegate: '職務代理人', manager: '直屬主管', hr: '人資' }[x.step]), h('td', {}, { submit: '送出', approve: '核准', reject: '駁回', withdraw: '抽單', cancel: '銷假' }[x.action]), h('td', {}, x.comment || ''))));
    view.append(h('section', { class: 'card' }, h('h2', {}, `${d.no}　${KIND[d.kind]}`, ' ', chip(d.status)),
      h('dl', { class: 'kv' }, h('dt', {}, '申請人'), h('dd', {}, `${d.empName}（${d.empId}）`), h('dt', {}, '內容'), h('dd', {}, summary(d)), h('dt', {}, '事由'), h('dd', {}, d.reason || '—'), h('dt', {}, '送出時間'), h('dd', {}, fmt(d.filedAt)), ...(d.kind === 'leave' && d.delegateId ? [h('dt', {}, '職務代理人'), h('dd', { id: 'delegateName' }, `${d.delegateName}（${d.delegateId}）`)] : [])),
      h('h2', {}, '簽核歷程'), h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '時間'), h('th', {}, '人'), h('th', {}, '關卡'), h('th', {}, '動作'), h('th', {}, '意見'))), hist)),
      (d.canAct || (isMine && (open || d.status === 'approved')) || (!isMine && d.status === 'approved')) ? h('div', {}, comment, box,
        h('div', { class: 'btnrow' },
          d.canAct ? h('button', { id: 'btnApprove', onclick: () => act('approve') }, d.status === 'delegate' ? '同意代理（送主管簽核）' : d.status === 'pending' ? '核准（送人資複核）' : '核准') : null,
          d.canAct ? h('button', { id: 'btnReject', class: 'bad', onclick: () => act('reject', true) }, d.status === 'delegate' ? '婉拒代理（要寫理由）' : '駁回') : null,
          isMine && open ? h('button', { id: 'btnWithdraw', class: 'ghost', onclick: () => act('withdraw') }, '抽單') : null,
          d.status === 'approved' ? h('button', { id: 'btnCancel', class: 'ghost', onclick: () => act('cancel') }, '銷假／取消') : null)) : null));
    const sw = await delegatePanel(d); if (sw) view.append(sw);
    const rp = await receiptPanel(d, justFiled); if (rp) view.append(rp);
  }

  /* 等代理人確認時，申請人可以改選另一位（代理人沒回應、或選錯人） */
  async function delegatePanel(d) {
    if (d.kind !== 'leave' || d.status !== 'delegate') return null;
    const waiting = h('div', { id: 'delegateBanner', class: 'msg info' }, d.empId === me.id ? `正在等 ${d.delegateName} 確認代理。他沒有回應的話，可以改選另一位，或抽單。` : `等 ${d.delegateName} 確認代理後，才會送到直屬主管。`);
    if (d.empId !== me.id) return h('section', { class: 'card' }, h('h2', {}, '職務代理人'), waiting);
    const box = msgBox(), sel = h('select', { id: 'newDelegate', 'aria-label': '改選職務代理人' }, h('option', { value: '' }, '選一位同事'), ...((await api('/api/leave/delegates')).data || []).filter(p => p.id !== d.delegateId).map(p => h('option', { value: p.id }, `${p.name}（${p.id}）`)));
    return h('section', { class: 'card', id: 'delegateBox' }, h('h2', {}, '職務代理人'), waiting, h('div', { class: 'btnrow' }, sel, h('button', { type: 'button', id: 'btnChangeDelegate', onclick: async () => {
      if (!sel.value) { say(box, '請先選一位同事。', 'bad'); box.classList.remove('hidden'); return; }
      const r = await api(`/api/requests/${d.id}/delegate`, { method: 'PATCH', headers: J, body: JSON.stringify({ delegateId: sel.value }) });
      if (r.ok) route(); else { say(box, errText(r.data), 'bad'); box.classList.remove('hidden'); } } }, '改選')), box);
  }

  /* 待補收據清單（人資與管理階層）：病假還沒附收據的單，等最久的排前面。補送期限與逾期怎麼處理還沒決定，所以這裡只列出來、不判斷逾期 */
  async function receipts() {
    const { ok, data } = await api('/api/requests/receipts-pending'), tb = h('tbody');
    if (!ok) { view.append(h('div', { class: 'msg bad' }, errText(data))); return; }
    data.slice().sort((x, y) => y.receipt.pendingDays - x.receipt.pendingDays || x.id - y.id).forEach(r => tb.append(h('tr', { class: 'click', tabindex: '0', 'data-req': r.id, onclick: () => { location.hash = '#/request/' + r.id; }, onkeydown: e => { if (e.key === 'Enter') location.hash = '#/request/' + r.id; } },
      h('td', {}, r.no), h('td', {}, r.empName), h('td', {}, `${r.leave_type_name || ''}　${fmt(r.start_at)} ～ ${fmt(r.end_at)}`), h('td', {}, chip(r.status)), h('td', { class: 'num' }, r.receipt.pendingDays + ' 天'))));
    if (!data.length) tb.append(h('tr', {}, h('td', { colspan: 5, class: 'muted' }, '目前沒有待補的收據')));
    view.append(h('section', { class: 'card', id: 'receiptsPending' }, h('h2', {}, `待補收據（${data.length}）`), h('p', { class: 'muted' }, '病假需要附診所收據，可以事後補送。補送期限與逾期怎麼處理還沒決定，這裡只列出來。'),
      h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '單號'), h('th', {}, '申請人'), h('th', {}, '內容'), h('th', {}, '狀態'), h('th', {}, '已等'))), tb))));
  }

  async function audit() {
    const { ok, data } = await api('/api/audit'), tb = h('tbody');
    if (ok) data.forEach(x => tb.append(h('tr', {}, h('td', {}, fmt(x.at)), h('td', {}, x.actor_id || ''), h('td', {}, x.action), h('td', {}, x.target || ''), h('td', {}, x.detail ? JSON.stringify(x.detail) : ''))));
    view.append(h('section', { class: 'card' }, h('h2', {}, '稽核紀錄（最近 200 筆）'), ok ? h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '時間'), h('th', {}, '操作人'), h('th', {}, '動作'), h('th', {}, '對象'), h('th', {}, '內容'))), tb)) : h('div', { class: 'msg bad' }, errText(data))));
  }

  async function payslips() {
    const { data } = await api('/api/payslips/mine'), tb = h('tbody');
    (data || []).forEach(x => tb.append(h('tr', {}, h('td', {}, x.month + (x.kind === 'split' ? '（拆帳制）' : '（時薪制）')), h('td', { class: 'num' }, 'NT$' + Number(x.net).toLocaleString('en-US')), h('td', {}, h('a', { href: `/payslip.html?kind=${x.kind}&month=${x.month}&mine=1`, target: '_blank', rel: 'noopener' }, '查看／列印')))));
    view.append(h('section', { class: 'card' }, h('h2', {}, '我的薪資單'), (data || []).length ? h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '月份'), h('th', {}, '實發'), h('th', {}, ''))), tb)) : h('p', { class: 'muted' }, '目前沒有已發布的薪資單。'), h('p', { class: 'muted' }, '只有人資發布後的月份才會出現，而且只看得到你自己的。')));
  }

  /* ---------- 路由 ---------- */
  let routing = false, again = false;                       // 連續切換頁面時，一次只畫一個，避免兩頁內容疊在一起
  async function route() {
    if (routing) { again = true; return; }
    routing = true;
    do { again = false; await routeOnce(); } while (again);
    routing = false;
  }
  async function routeOnce() {
    const hash = location.hash || '#/home', [, name, arg] = hash.split('/');
    view.textContent = ''; await drawNav(name === 'apply' ? '#/apply/leave' : name === 'svc' ? '#/svc' : name === 'pay' ? '#/pay' : name === 'split' ? '#/split' : name === 'salary' ? '#/salary' : name === 'biz' ? '#/biz' : '#/' + name);
    if (name === 'apply') await apply(arg || 'leave'); else if (name === 'mine') await mine(); else if (name === 'inbox') await inbox();
    else if (name === 'request') await detail(parseInt(arg, 10), /[?&]new=1/.test(arg || '')); else if (name === 'receipts') await receipts(); else if (name === 'audit') await audit();
    else if (name === 'svc') await ZXViews.svc({ view, h, api, post, fmt, hrs, say, msgBox, me, errText }, arg);
    else if (name === 'payslips') await payslips();
    else if (name === 'salary') await ZXViews.salary({ view, h, api, post, fmt, hrs, say, msgBox, me, errText }, arg);
    else if (name === 'split') await ZXViews.split({ view, h, api, post, fmt, hrs, say, msgBox, me, errText }, arg);
    else if (name === 'pay') await ZXViews.pay({ view, h, api, post, fmt, hrs, say, msgBox, me, errText }, arg);
    else if (name === 'biz') await ZXViews.biz({ view, h, api, post, fmt, hrs, say, msgBox, me, errText }, arg); else await home();
  }
  window.addEventListener('hashchange', route);
  route();
})();
