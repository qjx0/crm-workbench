// 数据层：把多维表格字段归一化，做角色解析、聚合与写回。表格是唯一数据源。
import * as fs from "./feishu.js";

const T = {
  team: () => process.env.TABLE_TEAM,
  customer: () => process.env.TABLE_CUSTOMER,
  followup: () => process.env.TABLE_FOLLOWUP,
  collection: () => process.env.TABLE_COLLECTION,
};

// ---- 归一化助手（兼容 Bitable OpenAPI 多种返回形态）----
const asText = (v) => {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map((x) => (typeof x === "string" ? x : x.text || x.name || "")).join("");
  if (typeof v === "object") return v.text || v.name || "";
  return String(v);
};
const asNum = (v) => (typeof v === "number" ? v : Number(v) || 0);
const asSel = (v) => (Array.isArray(v) ? asText(v[0]) : asText(v)); // 单选
const asMulti = (v) => (Array.isArray(v) ? v.map(asText) : v ? [asText(v)] : []); // 多选
const linkIds = (v) => (Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : x.record_id || x.id)).filter(Boolean) : []);
const personIds = (v) => (Array.isArray(v) ? v.map((x) => x.id || x.open_id).filter(Boolean) : []);
const asDate = (v) => {
  if (v == null) return "";
  if (typeof v === "number") return new Date(v).toISOString().slice(0, 10); // epoch ms
  return String(v).slice(0, 10); // ISO "2026-11-20T09:00:00.000+08:00"
};

// ---- 读取 + 归一化 ----
export async function getTeam() {
  const rows = await fs.listRecords(T.team());
  return rows.map((r) => ({
    id: r.id,
    memberOpenIds: personIds(r.fields["姓名"]),
    region: asText(r.fields["负责渠道或区域"]),
    skills: asMulti(r.fields["擅长领域"]),
    capacity: asNum(r.fields["客户容量上限"]),
    ongoing: asNum(r.fields["在手客户数"]),
    target: asNum(r.fields["月度目标"]),
    role: roleCode(r.fields["角色"]),
  }));
}
export async function getCustomers() {
  const rows = await fs.listRecords(T.customer());
  return rows.map((r) => ({
    id: r.id,
    name: asText(r.fields["客户名称"]),
    type: asSel(r.fields["客户类型"]),
    level: asSel(r.fields["客户分级"]),
    stage: asSel(r.fields["销售阶段"]),
    decision: asText(r.fields["决策人"]),
    contact: asText(r.fields["联系方式"]),
    est: asNum(r.fields["预计金额"]),
    done: asNum(r.fields["已成交金额"]),
    pay: asSel(r.fields["回款状态"]),
    channel: asSel(r.fields["来源渠道"]),
    last: asDate(r.fields["最近跟进日期"]),
    next: asDate(r.fields["下次跟进日期"]),
    ownerIds: linkIds(r.fields["负责人"]),
  }));
}
export async function getFollowups() {
  const rows = await fs.listRecords(T.followup());
  return rows.map((r) => ({
    id: r.id,
    date: asDate(r.fields["跟进日期"]),
    customerId: linkIds(r.fields["关联客户"])[0] || "",
    ownerIds: linkIds(r.fields["负责人"]),
    action: asSel(r.fields["跟进动作"]),
    note: asText(r.fields["纪要"]),
    next: asText(r.fields["下一步计划"]),
    urgency: asSel(r.fields["紧急程度"]),
  }));
}
export async function getCollections() {
  const rows = await fs.listRecords(T.collection());
  return rows.map((r) => ({
    id: r.id,
    no: asText(r.fields["催收单号"]),
    customerId: linkIds(r.fields["关联客户"])[0] || "",
    ownerIds: linkIds(r.fields["责任人"])[0] ? linkIds(r.fields["责任人"]) : linkIds(r.fields["责任人"]),
    receivable: asNum(r.fields["应收金额"]),
    received: asNum(r.fields["已收金额"]),
    unpaid: asNum(r.fields["未收金额"]),
    term: asNum(r.fields["账期"]),
    overdueDays: asNum(r.fields["逾期天数"]),
    invoice: asSel(r.fields["发票状态"]),
    status: asSel(r.fields["催收状态"]),
  }));
}

function roleCode(v) {
  const s = asSel(v);
  if (s === "主账号") return "owner";
  if (s === "管理员") return "admin";
  if (s === "普通") return "sales";
  return "sales";
}
function roleLabel(code) {
  return { owner: "主账号", admin: "管理员", sales: "普通" }[code] || "普通";
}

// open_id -> {teamRecordId, role, region}
export async function buildTeamIndex() {
  const team = await getTeam();
  const idx = {};
  for (const t of team) for (const oid of t.memberOpenIds) idx[oid] = { teamRecordId: t.id, role: t.role, region: t.region };
  return { idx, team };
}

// 解析登录者身份与角色（服务端权威）
export async function resolveIdentity(openId) {
  const { idx, team } = await buildTeamIndex();
  const ownerOid = process.env.OWNER_OPEN_ID;
  if (ownerOid && openId === ownerOid) {
    const t = team.find((x) => x.role === "owner") || team[0];
    return { role: "owner", teamRecordId: t ? t.id : null };
  }
  const hit = idx[openId];
  if (hit) return { role: hit.role, teamRecordId: hit.teamRecordId };
  return { role: null, teamRecordId: null }; // 无角色 -> 拒绝访问业务数据
}

// ---- 聚合：经营总览（超管/管理员）----
export function overview(customers, collections, team, today) {
  const monthDeal = customers.filter((c) => ["赢单", "已成交"].includes(c.stage)).reduce((s, c) => s + c.done, 0);
  const overdueReceivable = collections.filter((c) => c.overdueDays > 0 || c.status !== "已结清").reduce((s, c) => s + (c.unpaid || Math.max(0, c.receivable - c.received)), 0);
  const pending = customers.filter((c) => c.next && c.next <= today).length;
  const stages = {};
  ["线索", "报价", "谈判", "赢单", "已成交", "输单"].forEach((k) => (stages[k] = 0));
  customers.forEach((c) => { if (stages[c.stage] != null) stages[c.stage]++; });
  const rank = team.map((t) => {
    const deal = customers.filter((c) => c.ownerIds.includes(t.id)).reduce((s, c) => s + c.done, 0);
    return { name: t.region || t.id, deal };
  }).sort((a, b) => b.deal - a.deal);
  return { monthDeal, overdueReceivable, pending, stages, rank };
}

// ---- 权限过滤 ----
export function scopeCustomers(customers, user) {
  if (user.role === "owner" || user.role === "admin") return customers;
  return customers.filter((c) => user.teamRecordId && c.ownerIds.includes(user.teamRecordId));
}
export function scopeFollowups(followups, user) {
  if (user.role === "owner" || user.role === "admin") return followups;
  return followups.filter((f) => user.teamRecordId && f.ownerIds.includes(user.teamRecordId));
}
export function scopeCollections(collections, user) {
  if (user.role === "owner" || user.role === "admin") return collections;
  return collections.filter((c) => user.teamRecordId && c.ownerIds.includes(user.teamRecordId));
}

// ---- 写回 ----
export async function addFollowup({ customerId, ownerRecordId, date, action, note, next, urgency }) {
  const fields = {
    "跟进日期": date || new Date().toISOString().slice(0, 10),
    "关联客户": [customerId],
    "跟进动作": action || "电话",
    "纪要": note || "",
    "下一步计划": next || "",
    "紧急程度": urgency || "中",
  };
  if (ownerRecordId) fields["负责人"] = [ownerRecordId];
  return fs.createRecord(T.followup(), fields);
}
export async function updateCustomer(id, patch) {
  const map = { name: "客户名称", level: "客户分级", stage: "销售阶段", pay: "回款状态", next: "下次跟进日期", last: "最近跟进日期", done: "已成交金额", est: "预计金额", decision: "决策人", contact: "联系方式" };
  const fields = {};
  for (const [k, v] of Object.entries(patch)) if (map[k] && v !== undefined) fields[map[k]] = v;
  return fs.updateRecord(T.customer(), id, fields);
}
export async function updateCollection(id, patch) {
  const map = { status: "催收状态", invoice: "发票状态", received: "已收金额", receivable: "应收金额", overdueDays: "逾期天数" };
  const fields = {};
  for (const [k, v] of Object.entries(patch)) if (map[k] && v !== undefined) fields[map[k]] = v;
  return fs.updateRecord(T.collection(), id, fields);
}
export async function setMemberRole(teamRecordId, role) {
  return fs.updateRecord(T.team(), teamRecordId, { "角色": roleLabel(role) });
}
export async function addMember({ openId, region, role }) {
  const fields = { "负责渠道或区域": region || "", "角色": roleLabel(role || "sales") };
  if (openId) fields["姓名"] = [{ id: openId }];
  return fs.createRecord(T.team(), fields);
}
