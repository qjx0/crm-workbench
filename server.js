import express from "express";
import cookieParser from "cookie-parser";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as feishu from "./lib/feishu.js";
import * as crm from "./lib/crm.js";
import { createSession, getSession, destroySession, requireLogin, requireRole } from "./lib/auth.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 8081;
const BASE_URL = (process.env.APP_BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, "");
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date()); // YYYY-MM-DD
const states = new Map(); // state -> ts

// ---------- 登录 / 回调 / 登出 ----------
app.get("/login", (req, res) => {
  const state = crypto.randomBytes(12).toString("hex");
  states.set(state, Date.now());
  const url = feishu.authorizeUrl(state, `${BASE_URL}/callback`);
  res.redirect(url);
});

app.get("/callback", async (req, res) => {
  try {
    const { code, state } = req.query;
    if (!code) return res.status(400).send("缺少 code");
    if (!state || !states.has(state)) return res.status(400).send("state 校验失败");
    states.delete(state);
    const tok = await feishu.exchangeCode(code, `${BASE_URL}/callback`);
    const info = await feishu.userInfo(tok.access_token);
    const ident = await crm.resolveIdentity(info.open_id);
    if (!ident.role) return res.status(403).send("该飞书账号未在团队表配置角色，无访问权限。请联系超管在“成员管理”添加并分配角色。");
    const sid = createSession({ open_id: info.open_id, name: info.name, role: ident.role, teamRecordId: ident.teamRecordId });
    res.cookie("sid", sid, { httpOnly: true, sameSite: "lax", maxAge: 8 * 3600 * 1000, secure: BASE_URL.startsWith("https") });
    res.redirect("/");
  } catch (e) {
    console.error(e);
    res.status(500).send("登录失败：" + e.message);
  }
});

app.get("/logout", (req, res) => { destroySession(req); res.clearCookie("sid"); res.redirect("/"); });

// ---------- 身份 ----------
app.get("/api/me", (req, res) => {
  const s = getSession(req);
  if (!s) return res.json({ logged_in: false });
  const can = {
    overview: s.role === "owner" || s.role === "admin",
    team: s.role === "owner" || s.role === "admin",
    memberManage: s.role === "owner" || s.role === "admin",
    changeRole: s.role === "owner",
    scope: s.role === "owner" || s.role === "admin" ? "all" : "self",
  };
  res.json({ logged_in: true, name: s.name, role: s.role, teamRecordId: s.teamRecordId, can });
});

// ---------- 经营总览（超管/管理员）----------
app.get("/api/overview", requireLogin, requireRole("owner", "admin"), async (req, res) => {
  try {
    const [customers, collections, team] = await Promise.all([crm.getCustomers(), crm.getCollections(), crm.getTeam()]);
    res.json(crm.overview(customers, collections, team, today()));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ---------- 客户管理 ----------
app.get("/api/customers", requireLogin, async (req, res) => {
  try {
    let list = crm.scopeCustomers(await crm.getCustomers(), req.user);
    const { level, stage, pay, q } = req.query;
    if (level) list = list.filter((c) => c.level === level);
    if (stage) list = list.filter((c) => c.stage === stage);
    if (pay) list = list.filter((c) => c.pay === pay);
    if (q) list = list.filter((c) => c.name.includes(q));
    res.json(list);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get("/api/customers/:id", requireLogin, async (req, res) => {
  try {
    const customers = crm.scopeCustomers(await crm.getCustomers(), req.user);
    const c = customers.find((x) => x.id === req.params.id);
    if (!c) return res.status(404).json({ error: "not found 或无权访问" });
    const followups = (await crm.getFollowups()).filter((f) => f.customerId === c.id).sort((a, b) => (a.date < b.date ? 1 : -1));
    const collections = (await crm.getCollections()).filter((x) => x.customerId === c.id);
    res.json({ customer: c, followups, collections });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post("/api/customers/:id/followup", requireLogin, async (req, res) => {
  try {
    const customers = crm.scopeCustomers(await crm.getCustomers(), req.user);
    const c = customers.find((x) => x.id === req.params.id);
    if (!c) return res.status(403).json({ error: "无权对该客户操作" });
    const r = await crm.addFollowup({ customerId: c.id, ownerRecordId: req.user.teamRecordId || c.ownerIds[0], ...req.body });
    res.json({ ok: true, record: r });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.patch("/api/customers/:id", requireLogin, async (req, res) => {
  try {
    const customers = crm.scopeCustomers(await crm.getCustomers(), req.user);
    const c = customers.find((x) => x.id === req.params.id);
    if (!c) return res.status(403).json({ error: "无权修改" });
    res.json(await crm.updateCustomer(c.id, req.body));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ---------- 跟进中心 ----------
app.get("/api/followups", requireLogin, async (req, res) => {
  try {
    let list = crm.scopeFollowups(await crm.getFollowups(), req.user);
    list.sort((a, b) => (a.date < b.date ? 1 : -1));
    if (req.query.owner) list = list.filter((f) => f.ownerIds.includes(req.query.owner));
    res.json(list.slice(0, 300));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ---------- 回款催收 ----------
app.get("/api/collections", requireLogin, async (req, res) => {
  try {
    const list = crm.scopeCollections(await crm.getCollections(), req.user).sort((a, b) => b.overdueDays - a.overdueDays);
    res.json(list);
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.patch("/api/collections/:id", requireLogin, async (req, res) => {
  try {
    const list = crm.scopeCollections(await crm.getCollections(), req.user);
    const c = list.find((x) => x.id === req.params.id);
    if (!c) return res.status(403).json({ error: "无权修改" });
    res.json(await crm.updateCollection(c.id, req.body));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ---------- 我的工作台（普通首页）----------
app.get("/api/me/dashboard", requireLogin, async (req, res) => {
  try {
    const [customers, collections] = await Promise.all([crm.getCustomers(), crm.getCollections()]);
    const mine = crm.scopeCustomers(customers, req.user);
    const t = today();
    res.json({
      myCustomers: mine.length,
      todayTodo: mine.filter((c) => c.next && c.next <= t),
      overdue: crm.scopeCollections(collections, req.user).filter((c) => c.overdueDays > 0),
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ---------- 成员管理 ----------
app.get("/api/team", requireLogin, requireRole("owner", "admin"), async (req, res) => {
  try { res.json(await crm.getTeam()); } catch (e) { res.status(500).json({ error: e.message }); }
});
app.post("/api/team", requireLogin, requireRole("owner", "admin"), async (req, res) => {
  try {
    let role = req.body.role || "sales";
    if (req.user.role === "admin" && role !== "sales") return res.status(403).json({ error: "管理员只能新增普通成员" });
    res.json(await crm.addMember({ openId: req.body.openId, region: req.body.region, role }));
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.patch("/api/team/:id", requireLogin, requireRole("owner"), async (req, res) => {
  try { res.json(await crm.setMemberRole(req.params.id, req.body.role)); } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get("/health", (req, res) => res.json({ ok: true, base: process.env.FEISHU_BASE_TOKEN, time: new Date().toISOString() }));

app.listen(PORT, "0.0.0.0", () => console.log(`CRM Workbench on ${BASE_URL} (port ${PORT})`));
