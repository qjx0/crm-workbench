let ME = null;
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const money = (n) => "¥" + (Number(n) || 0).toLocaleString("zh-CN");
const lv = (l) => `<span class="badge lv-${esc(l)}">${esc(l)}</span>`;
const pay = (p) => `<span class="badge pay-${esc(p)}">${esc(p)}</span>`;

async function api(p, opt = {}) {
  const r = await fetch(p, { headers: { "Content-Type": "application/json" }, ...opt });
  if (r.status === 401) { renderLogin(); throw new Error("unauthorized"); }
  if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error(e.error || r.statusText); }
  return r.json();
}

function renderLogin() {
  $("#app").innerHTML = `<div class="login-wrap">
    <div class="logo">雷神科技 CRM</div>
    <p class="muted" style="margin:14px 0 22px">使用飞书身份登录，按角色进入工作台</p>
    <a class="btn" href="/login" style="display:inline-block">飞书登录</a>
  </div>`;
}

function tabs() {
  const t = [];
  if (ME.role === "sales") t.push(["mine", "我的工作台"]);
  if (ME.can.overview) t.push(["overview", "经营总览"]);
  t.push(["customers", "客户管理"], ["followups", "跟进中心"], ["collections", "回款催收"]);
  if (ME.can.team) t.push(["team", "成员管理"]);
  return t;
}

function renderShell() {
  const roleLabel = { owner: "主账号", admin: "管理员", sales: "普通" }[ME.role];
  const cur = (location.hash.replace(/^#\/?/, "").split("/")[0]) || defaultTab();
  $("#app").innerHTML = `
    <div class="top">
      <span class="logo">雷神科技 CRM</span><span class="sp"></span>
      <span class="who">${esc(ME.name)} <span class="role">${roleLabel}</span></span>
      <a href="/logout">退出</a>
    </div>
    <nav class="tabs">${tabs().map(([k, n]) => `<button data-t="${k}" class="${k === cur ? "on" : ""}">${n}</button>`).join("")}</nav>
    <main id="view"></main>`;
  document.querySelectorAll("nav.tabs button").forEach((b) => (b.onclick = () => (location.hash = "#/" + b.dataset.t)));
}
function defaultTab() { return ME.role === "sales" ? "mine" : "overview"; }

// ---------- 页面 ----------
async function pOverview() {
  const d = await api("/api/overview");
  const maxStage = Math.max(1, ...Object.values(d.stages));
  $("#view").innerHTML = `
    <div class="grid">
      <div class="kpi"><div class="t">本月成交金额</div><div class="v">${money(d.monthDeal)}</div></div>
      <div class="kpi"><div class="t">逾期应收总额</div><div class="v" style="color:var(--danger)">${money(d.overdueReceivable)}</div></div>
      <div class="kpi"><div class="t">待跟进数量</div><div class="v">${d.pending}</div></div>
      <div class="kpi"><div class="t">客户总数</div><div class="v">${Object.values(d.stages).reduce((a, b) => a + b, 0)}</div></div>
    </div>
    <div class="card"><h3>各阶段客户分布</h3>${Object.entries(d.stages).map(([k, v]) => `<div class="row" style="margin:6px 0"><span style="width:60px">${k}</span><div class="bar" style="flex:1"><i style="width:${(v / maxStage) * 100}%"></i></div><span class="tag">${v}</span></div>`).join("")}</div>
    <div class="card"><h3>团队业绩排名</h3><div class="tbl-wrap"><table><tr><th>负责人</th><th class="right">成交金额</th></tr>${d.rank.map((r) => `<tr><td>${esc(r.name)}</td><td class="right">${money(r.deal)}</td></tr>`).join("")}</table></div></div>`;
}

async function pCustomers() {
  $("#view").innerHTML = `<div class="card"><div class="filters">
    <select id="f-level"><option value="">全部分级</option>${["S","A","B","C"].map((x)=>`<option>${x}</option>`).join("")}</select>
    <select id="f-stage"><option value="">全部阶段</option>${["线索","报价","谈判","赢单","已成交","输单"].map((x)=>`<option>${x}</option>`).join("")}</select>
    <select id="f-pay"><option value="">全部回款</option>${["未回款","部分回款","已结清","逾期"].map((x)=>`<option>${x}</option>`).join("")}</select>
    <input id="f-q" placeholder="搜索客户名" />
    <button class="btn sm" id="f-go">筛选</button></div>
    <div id="clist" class="tbl-wrap"></div></div>`;
  const load = async () => {
    const q = new URLSearchParams({ level: $("#f-level").value, stage: $("#f-stage").value, pay: $("#f-pay").value, q: $("#f-q").value });
    const list = await api("/api/customers?" + q);
    $("#clist").innerHTML = `<table><tr><th>客户</th><th>分级</th><th>阶段</th><th>回款</th><th class="right">已成交</th><th>下次跟进</th></tr>
      ${list.map((c) => `<tr style="cursor:pointer" onclick="location.hash='#/customer/${c.id}'"><td>${esc(c.name)}</td><td>${lv(c.level)}</td><td>${esc(c.stage)}</td><td>${pay(c.pay)}</td><td class="right">${money(c.done)}</td><td>${esc(c.next)}</td></tr>`).join("") || `<tr><td colspan=6 class="muted">无数据</td></tr>`}</table>`;
  };
  $("#f-go").onclick = load; load();
}

async function pDetail(id) {
  const d = await api("/api/customers/" + id);
  const c = d.customer;
  $("#view").innerHTML = `<div class="card"><div class="row"><h3 style="margin:0">${esc(c.name)}</h3>${lv(c.level)}<span class="muted">${esc(c.type)} · ${esc(c.stage)} · ${esc(c.channel)}</span><span class="sp"></span><button class="btn ghost sm" onclick="location.hash='#/customers'">← 返回</button></div>
    <div class="row" style="margin-top:10px"><span class="tag">决策人 ${esc(c.decision)}</span><span class="tag">${esc(c.contact)}</span><span class="tag">预计 ${money(c.est)}</span><span class="tag">已成交 ${money(c.done)}</span>${pay(c.pay)}</div></div>
    <div class="card"><h3>跟进时间线</h3><ul class="timeline">${d.followups.map((f) => `<li><b>${esc(f.date)} · ${esc(f.action)} · ${esc(f.urgency)}</b><div>${esc(f.note)}</div><div class="tag">下一步：${esc(f.next)}</div></li>`).join("") || '<li class="muted">暂无跟进</li>'}</ul></div>
    <div class="card"><h3>新增跟进（写回表格）</h3><div class="row">
      <select id="n-action">${["电话","拜访","微信","邮件","方案","打样"].map((x)=>`<option>${x}</option>`).join("")}</select>
      <select id="n-urg">${["高","中","低"].map((x)=>`<option>${x}</option>`).join("")}</select>
      <input id="n-note" placeholder="纪要" style="flex:2;min-width:160px" />
      <input id="n-next" placeholder="下一步计划" style="flex:2;min-width:160px" />
      <button class="btn sm" id="n-save">提交</button></div></div>
    <div class="card"><h3>催收情况</h3><div class="tbl-wrap"><table><tr><th>单号</th><th class="right">应收</th><th class="right">已收</th><th class="right">未收</th><th>逾期天</th><th>状态</th></tr>${d.collections.map((x)=>`<tr class="${x.overdueDays>=90?'od-90':x.overdueDays>=60?'od-60':x.overdueDays>=30?'od-30':''}"><td>${esc(x.no)}</td><td class="right">${money(x.receivable)}</td><td class="right">${money(x.received)}</td><td class="right">${money(x.unpaid)}</td><td>${x.overdueDays}</td><td>${esc(x.status)}</td></tr>`).join("") || '<tr><td colspan=6 class="muted">无催收</td></tr>'}</table></div></div>`;
  $("#n-save").onclick = async () => {
    try { await api("/api/customers/" + id + "/followup", { method: "POST", body: JSON.stringify({ action: $("#n-action").value, urgency: $("#n-urg").value, note: $("#n-note").value, next: $("#n-next").value }) }); alert("已写回跟进表"); pDetail(id); } catch (e) { alert("失败：" + e.message); }
  };
}

async function pFollowups() {
  const list = await api("/api/followups");
  $("#view").innerHTML = `<div class="card"><h3>跟进中心（按时间倒序）</h3><div class="tbl-wrap"><table><tr><th>日期</th><th>动作</th><th>纪要</th><th>下一步</th><th>紧急</th></tr>
    ${list.map((f) => `<tr><td>${esc(f.date)}</td><td>${esc(f.action)}</td><td>${esc(f.note)}</td><td class="muted">${esc(f.next)}</td><td>${esc(f.urgency)}</td></tr>`).join("") || '<tr><td colspan=5 class="muted">无数据</td></tr>'}</table></div></div>`;
}

async function pCollections() {
  const list = await api("/api/collections");
  $("#view").innerHTML = `<div class="card"><h3>回款催收（逾期 30/60/90 高亮）</h3><div class="tbl-wrap"><table><tr><th>单号</th><th class="right">应收</th><th class="right">已收</th><th class="right">未收</th><th>逾期天</th><th>发票</th><th>催收状态</th></tr>
    ${list.map((x) => `<tr class="${x.overdueDays>=90?'od-90':x.overdueDays>=60?'od-60':x.overdueDays>=30?'od-30':''}"><td>${esc(x.no)}</td><td class="right">${money(x.receivable)}</td><td class="right">${money(x.received)}</td><td class="right"><b>${money(x.unpaid)}</b></td><td>${x.overdueDays}</td><td>${esc(x.invoice)}</td><td>${esc(x.status)}</td></tr>`).join("") || '<tr><td colspan=7 class="muted">无数据</td></tr>'}</table></div></div>`;
}

async function pMine() {
  const d = await api("/api/me/dashboard");
  $("#view").innerHTML = `<div class="grid">
    <div class="kpi"><div class="t">我负责的客户</div><div class="v">${d.myCustomers}</div></div>
    <div class="kpi"><div class="t">今日待跟进</div><div class="v" style="color:var(--warn)">${d.todayTodo.length}</div></div>
    <div class="kpi"><div class="t">我的逾期项</div><div class="v" style="color:var(--danger)">${d.overdue.length}</div></div>
    <div class="kpi"><div class="t">逾期应收</div><div class="v">${money(d.overdue.reduce((s, x) => s + x.unpaid, 0))}</div></div></div>
    <div class="card"><h3>今日待跟进</h3><div class="tbl-wrap"><table><tr><th>客户</th><th>分级</th><th>阶段</th><th>下次跟进</th></tr>${d.todayTodo.map((c)=>`<tr onclick="location.hash='#/customer/${c.id}'" style="cursor:pointer"><td>${esc(c.name)}</td><td>${lv(c.level)}</td><td>${esc(c.stage)}</td><td>${esc(c.next)}</td></tr>`).join("") || '<tr><td colspan=4 class="muted">今日无待跟进</td></tr>'}</table></div></div>`;
}

async function pTeam() {
  const list = await api("/api/team");
  const canRole = ME.can.changeRole;
  $("#view").innerHTML = `<div class="card"><h3>成员管理</h3><div class="tbl-wrap"><table><tr><th>成员/区域</th><th>擅长</th><th class="right">在手/容量</th><th class="right">月度目标</th><th>角色</th></tr>
    ${list.map((t) => `<tr><td>${esc(t.region)}</td><td class="muted">${t.skills.map(esc).join("/")}</td><td class="right">${t.ongoing}/${t.capacity}</td><td class="right">${money(t.target)}</td>
      <td>${canRole ? `<select data-id="${t.id}" class="role-sel">${["owner","admin","sales"].map((r)=>`<option value="${r}" ${r===t.role?"selected":""}>${{owner:"主账号",admin:"管理员",sales:"普通"}[r]}</option>`).join("")}</select>` : ({owner:"主账号",admin:"管理员",sales:"普通"}[t.role])}</td></tr>`).join("")}</table></div></div>
    <div class="card"><h3>新增成员${ME.role==="admin"?"（仅普通）":""}</h3><div class="row">
      <input id="m-openid" placeholder="成员 open_id (ou_...)" style="flex:2;min-width:180px" />
      <input id="m-region" placeholder="区域/姓名" style="flex:1;min-width:120px" />
      ${canRole ? `<select id="m-role"><option value="sales">普通</option><option value="admin">管理员</option><option value="owner">主账号</option></select>` : `<input type="hidden" id="m-role" value="sales" />`}
      <button class="btn sm" id="m-add">添加</button></div>
      <p class="tag">提示：把成员的飞书 open_id 填入「姓名」成员字段后，其登录即可自动识别角色；负责人/责任人关联也会显示真名。</p></div>`;
  document.querySelectorAll(".role-sel").forEach((s) => (s.onchange = async () => { try { await api("/api/team/" + s.dataset.id, { method: "PATCH", body: JSON.stringify({ role: s.value }) }); alert("角色已更新"); } catch (e) { alert(e.message); } }));
  $("#m-add").onclick = async () => { try { await api("/api/team", { method: "POST", body: JSON.stringify({ openId: $("#m-openid").value, region: $("#m-region").value, role: $("#m-role").value }) }); alert("已添加"); pTeam(); } catch (e) { alert(e.message); } };
}

// ---------- 路由 ----------
async function route() {
  const seg = location.hash.replace(/^#\/?/, "").split("/");
  const page = seg[0] || defaultTab();
  if (!tabs().some(([k]) => k === page) && page !== "customer") { location.hash = "#/" + defaultTab(); return; }
  renderShell();
  try {
    if (page === "overview") await pOverview();
    else if (page === "customers") await pCustomers();
    else if (page === "customer") await pDetail(seg[1]);
    else if (page === "followups") await pFollowups();
    else if (page === "collections") await pCollections();
    else if (page === "mine") await pMine();
    else if (page === "team") await pTeam();
  } catch (e) { if (e.message !== "unauthorized") $("#view").innerHTML = `<div class="card"><span style="color:var(--danger)">加载失败：${esc(e.message)}</span></div>`; }
}

async function boot() {
  ME = await (await fetch("/api/me")).json();
  if (!ME.logged_in) return renderLogin();
  window.addEventListener("hashchange", route);
  route();
}
boot();
