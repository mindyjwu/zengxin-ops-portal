/* 簽核申請單（報價單、出差申請、零佣金申請）：依組織圖 V3 逐層往上簽。畫面全部來自 /api/biz；沒有行內腳本與樣式（內容安全政策）。
   欄位、金額門檻、辦理期限都是暫定（需求端還沒提供），畫面上有明講。 */
window.ZXViews = window.ZXViews || {};
window.ZXViews.biz = async (ctx, arg) => {
  const { view, h, api, post, say, msgBox, me } = ctx;
  const BIZ_STATUS = { pending: ['簽核中', 'warn'], approved: ['已核准', 'ok'], rejected: ['已駁回', 'bad'], withdrawn: ['已抽單', ''], closed: ['已結案', ''] };
  const ERR = {
    field_required: '還有必填欄位沒填。', bad_amount: '金額要是 0 以上的整數（元）。', bad_date: '日期格式不對。', too_long: '內容太長。', trip_ends_before_it_starts: '返回日不能早於出發日。', unknown_kind: '不認識這種表單。',
    no_approver: '目前沒有人可以簽這張單（可能是你還沒設定職稱或直屬主管，或路徑上的職位都空缺）。請聯絡人資。', forbidden: '你沒有這個權限。', not_found: '找不到這張單。', not_open: '這張單已經不在簽核中。',
    not_your_turn: '還沒輪到你簽核。', cannot_approve_own_request: '不能簽自己的單。', reject_needs_reason: '駁回一定要寫理由。', only_approved_can_be_closed: '核准後才能結案。', bad_due_days: '辦理期限要在 1 到 60 天之間。', bad_rules: '金額規則不合理：第一列從 0 起算、金額要由小到大、層數是「全部」或 1 到 5。'
  };
  const fieldName = {};   // 欄位代號 → 中文名稱（從設定取得）
  const err = d => { const base = ERR[d && d.error] || '失敗，請再試一次。'; return d && d.field && fieldName[d.field] ? `${base}（${fieldName[d.field]}）` : base; };
  const money = n => 'NT$ ' + Number(n || 0).toLocaleString('en-US');
  const statusChips = r => h('span', {}, h('span', { class: 'chip ' + BIZ_STATUS[r.status][1] }, r.status === 'pending' ? `第 ${r.steps.filter(s => s.approverId && s.idx <= r.cur).length} / ${r.steps.filter(s => s.approverId).length} 層簽核中` : BIZ_STATUS[r.status][0]), r.late ? h('span', { class: 'chip bad' }, `逾期 ${r.lateDays} 天`) : null);
  const stepList = (steps, cur, status) => h('ol', { class: 'bizsteps' }, steps.map((s, i) => {
    if (!s.approverId) return h('li', { class: 'vac' }, h('span', { class: 'mk' }, '–'), `${s.role}：空缺（略過）`);
    const isCur = status === 'pending' && s.idx === cur, mk = s.state === 'ok' ? '✓' : s.state === 'no' ? '✗' : isCur ? '⏳' : '○';
    const level = steps.slice(0, i + 1).filter(x => x.approverId).length;
    return h('li', { class: isCur ? 'cur' : '', title: s.note || '' }, h('span', { class: 'mk' }, mk), `第 ${level} 層　${s.role}`, h('span', { class: 'who' }, ` · ${s.approverName || s.approverId}${s.actedOn ? ' · ' + s.actedOn : ''}`));
  }));
  const note = h('div', { class: 'msg warn' }, '提醒：表單欄位、金額門檻（預設每一層都要簽）、辦理期限都是暫定，等需求端確認後會調整。');
  const cfg = (await api('/api/biz/config')).data;
  if (!cfg) { view.append(h('div', { class: 'msg bad' }, '讀不到設定。')); return; }
  for (const k of Object.values(cfg.kinds)) for (const f of k.fields) fieldName[f.k] = f.zh;

  const rowsTable = (rows, withWho) => {
    const tb = h('tbody');
    rows.forEach(r => tb.append(h('tr', { class: 'click', tabindex: '0', 'data-biz': r.id, onclick: () => { location.hash = '#/biz/' + r.id; }, onkeydown: e => { if (e.key === 'Enter') location.hash = '#/biz/' + r.id; } },
      h('td', {}, r.no), h('td', {}, r.kindName), withWho ? h('td', {}, r.empName) : null, h('td', {}, Object.values(r.fields).filter(Boolean).join('　')), h('td', { class: 'num' }, money(r.amount)), h('td', {}, statusChips(r)), h('td', {}, r.status === 'pending' ? r.dueOn : '—'))));
    if (!rows.length) tb.append(h('tr', {}, h('td', { colspan: 7, class: 'muted' }, '沒有資料')));
    return h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '單號'), h('th', {}, '表單'), withWho ? h('th', {}, '申請人') : null, h('th', {}, '內容'), h('th', {}, '金額'), h('th', {}, '狀態'), h('th', {}, '辦理期限'))), tb));
  };

  /* ---------- 總覽 ---------- */
  async function overview() {
    const [inbox, mine] = [(await api('/api/biz/requests/inbox')).data || [], (await api('/api/biz/requests')).data || []];
    view.append(note,
      h('section', { class: 'card' }, h('h2', {}, '新增申請單'), h('div', { class: 'btnrow' }, ...Object.entries(cfg.kinds).map(([k, v]) => h('button', { id: 'new-' + k, onclick: () => { location.hash = '#/biz/new-' + k; } }, v.zh)))),
      h('section', { class: 'card', id: 'bizInbox' }, h('h2', {}, `待我簽核（${inbox.length}）`), rowsTable(inbox, true)),
      h('section', { class: 'card', id: 'bizMine' }, h('h2', {}, '我的申請單'), rowsTable(mine, false)),
      h('section', { class: 'card' }, h('h2', {}, '簽核層級（組織圖 V3，115 年 10 月版）'), ...cfg.chains.map(c => h('div', {}, h('div', { class: 'muted' }, c.zh), h('div', { class: 'blkchain' }, c.chain.join(' → '))))),
      settingsCard());
  }

  /* ---------- 設定（金額規則與辦理期限）：能管權限的人才能改 ---------- */
  function settingsCard() {
    const edit = cfg.canEditSettings, rules = cfg.rules.map(r => ({ ...r })), box = msgBox();
    const due = h('input', { id: 'bizDue', type: 'number', min: '1', max: '60', step: '1', value: String(cfg.dueDays), disabled: !edit, 'aria-label': '辦理期限（天）' });
    const tb = h('tbody'), draw = () => {
      tb.textContent = '';
      rules.forEach((r, i) => tb.append(h('tr', {},
        h('td', {}, i === 0 ? '0' : h('input', { type: 'number', min: '1', step: '1', value: String(r.min), disabled: !edit, 'aria-label': '起算金額', onchange: e => { r.min = Math.floor(+e.target.value); } })),
        h('td', {}, h('select', { disabled: !edit, 'aria-label': '簽到第幾層', onchange: e => { r.levels = e.target.value === 'all' ? 'all' : +e.target.value; } }, ...['all', 1, 2, 3, 4, 5].map(v => h('option', { value: String(v), selected: String(r.levels) === String(v) }, v === 'all' ? '全部層級' : `前 ${v} 層`)))),
        h('td', {}, edit && i ? h('button', { class: 'ghost', onclick: () => { rules.splice(i, 1); draw(); } }, '刪除') : null))));
    };
    draw();
    return h('section', { class: 'card', id: 'bizSettings' }, h('h2', {}, '金額與辦理期限（暫定）'), h('p', { class: 'muted' }, '金額會影響要簽到第幾層。門檻需求端還沒提供，預設每一層都要簽。只有能管理權限的人可以修改。'),
      h('label', {}, '辦理期限（天，從送出日算起） ', due),
      h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '金額（元）起算'), h('th', {}, '簽到'), h('th', {}, ''))), tb)), box,
      edit ? h('div', { class: 'btnrow' }, h('button', { class: 'ghost', onclick: () => { rules.push({ min: (rules[rules.length - 1].min || 0) + 10000, levels: 'all' }); draw(); } }, '新增一列'),
        h('button', { id: 'bizSave', onclick: async () => { const r = await post2('PUT', '/api/biz/settings', { dueDays: +due.value, rules }); say(box, r.ok ? '已儲存。' : err(r.data), r.ok ? 'ok' : 'bad'); box.classList.remove('hidden'); } }, '儲存')) : h('p', { class: 'muted' }, '你只能查看。'));
  }
  const post2 = (method, url, body) => api(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  /* ---------- 新增 ---------- */
  async function newForm(kind) {
    const def = cfg.kinds[kind]; if (!def) { view.append(h('div', { class: 'msg bad' }, ERR.unknown_kind)); return; }
    const box = msgBox(), inputs = {}, preview = h('div', { id: 'bizPreview' });
    const row = f => { const el = f.long ? h('textarea', { id: 'f-' + f.k, maxlength: '1000' }) : h('input', { id: 'f-' + f.k, type: f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text', min: f.type === 'number' ? '0' : false, step: f.type === 'number' ? '1' : false, maxlength: f.type ? false : '200' }); inputs[f.k] = el;
      return h('div', {}, h('label', { for: 'f-' + f.k }, f.zh + (f.req ? '（必填）' : '')), el); };
    const showPath = async () => {
      const a = inputs.amount ? inputs.amount.value.trim() : '0', { ok, data } = await api('/api/biz/path?amount=' + encodeURIComponent(a || '0'));
      preview.textContent = '';
      if (!ok) { preview.append(h('p', { class: 'muted' }, '填好金額後會顯示簽核路徑。')); return; }
      if (data.top) { preview.append(h('div', { class: 'msg ok' }, '你在組織圖的最上層，送出後直接核准，不需要簽核。')); return; }
      preview.append(h('p', { class: 'muted' }, `簽核路徑（${data.levels === 'all' ? '全部層級' : '前 ' + data.levels + ' 層'}${data.fallback ? '；你的職稱不在組織圖上，依直屬主管往上' : ''}）：`),
        stepList(data.steps.map((s, i) => ({ idx: i, role: s.role, approverId: s.approverId, approverName: s.approverName, state: 'wait' })), -1, 'pending'));
      if (!data.hasApprover) preview.append(h('div', { class: 'msg bad' }, ERR.no_approver));
    };
    const form = h('div', { class: 'form' }, ...def.fields.map(row));
    if (inputs.amount) inputs.amount.addEventListener('input', showPath);
    view.append(note, h('section', { class: 'card' }, h('h2', {}, `新增${def.zh}`), form, preview, box,
      h('div', { class: 'btnrow' }, h('button', { id: 'btnSubmit', onclick: async e => {
        const btn = e.target; btn.disabled = true;
        const fields = {}; for (const [k, el] of Object.entries(inputs)) fields[k] = el.value;
        const { ok, data } = await post('/api/biz/requests', { kind, fields });
        if (ok) { location.hash = '#/biz/' + data.id; return; }
        btn.disabled = false; say(box, err(data), 'bad'); box.classList.remove('hidden');
      } }, '送出'), h('button', { class: 'ghost', onclick: () => { location.hash = '#/biz'; } }, '取消'))));
    await showPath();
  }

  /* ---------- 詳情與動作 ---------- */
  async function detail(id) {
    const { ok, data: d } = await api('/api/biz/requests/' + id);
    if (!ok) { view.append(h('div', { class: 'msg bad' }, err(d))); return; }
    const box = msgBox(), comment = h('textarea', { id: 'bizComment', maxlength: '500', placeholder: '意見（駁回必填）' });
    const act = async (path, needReason) => {
      if (needReason && !comment.value.trim()) { say(box, ERR.reject_needs_reason, 'bad'); box.classList.remove('hidden'); return; }
      const r = await post(`/api/biz/requests/${id}/${path}`, { comment: comment.value });
      if (r.ok) { location.hash = '#/biz'; return; }
      say(box, err(r.data), 'bad'); box.classList.remove('hidden');
    };
    const kv = (k, v) => [h('dt', {}, k), h('dd', {}, v)], def = cfg.kinds[d.kind];
    const log = h('tbody', {}, ...d.log.map(x => h('tr', {}, h('td', {}, ctx.fmt(x.at)), h('td', {}, x.actor_name), h('td', {}, { submit: '送出', approve: '核准', reject: '駁回', withdraw: '抽單', close: '結案' }[x.action]), h('td', {}, x.comment || ''))));
    view.append(note, h('section', { class: 'card' }, h('h2', {}, `${d.no}　${d.kindName}　`, statusChips(d)),
      h('dl', { class: 'kv' }, ...kv('申請人', `${d.empName}（${d.empId}）`), ...kv('金額', money(d.amount)), ...def.fields.filter(f => f.type !== 'number' && d.fields[f.k]).flatMap(f => kv(f.zh, d.fields[f.k])), ...kv('送出日', d.filedOn), ...kv('辦理期限', d.status === 'pending' ? d.dueOn : '—'), ...(d.closedOn ? kv('結案日', d.closedOn) : [])),
      h('h2', {}, '簽核路徑' + (d.fallback ? '（依直屬主管）' : '')), stepList(d.steps, d.cur, d.status),
      h('h2', {}, '簽核歷程'), h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '時間'), h('th', {}, '人'), h('th', {}, '動作'), h('th', {}, '意見'))), log)),
      (d.canAct || d.canWithdraw || d.canClose) ? h('div', {}, comment, box, h('div', { class: 'btnrow' },
        d.canAct ? h('button', { id: 'btnApprove', onclick: () => act('approve') }, '核准') : null, d.canAct ? h('button', { id: 'btnReject', class: 'bad', onclick: () => act('reject', true) }, '駁回') : null,
        d.canWithdraw ? h('button', { id: 'btnWithdraw', class: 'ghost', onclick: () => act('withdraw') }, '抽單') : null, d.canClose ? h('button', { id: 'btnClose', onclick: () => act('close') }, '結案') : null)) : null,
      h('p', {}, h('a', { href: '#/biz' }, '← 回簽核申請單'))));
  }

  if (!arg) await overview(); else if (arg.startsWith('new-')) await newForm(arg.slice(4)); else await detail(arg);
};
