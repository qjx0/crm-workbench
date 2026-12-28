// 会话与角色鉴权（服务端强制，前端隐藏按钮只是辅助）
import crypto from "node:crypto";

const SESSION_TTL = 8 * 3600 * 1000; // 8h
const sessions = new Map(); // sid -> { open_id, name, role, teamRecordId, ts }

export function createSession(user) {
  const sid = crypto.randomBytes(24).toString("hex");
  sessions.set(sid, { ...user, ts: Date.now() });
  return sid;
}
export function getSession(req) {
  const sid = req.cookies && req.cookies.sid;
  if (!sid) return null;
  const s = sessions.get(sid);
  if (!s) return null;
  if (Date.now() - s.ts > SESSION_TTL) { sessions.delete(sid); return null; }
  s.ts = Date.now(); // 滑动续期
  return s;
}
export function destroySession(req) {
  const sid = req.cookies && req.cookies.sid;
  if (sid) sessions.delete(sid);
}

// 角色等级：owner(主账号) > admin(管理员) > sales(普通)
const RANK = { owner: 3, admin: 2, sales: 1 };

export function requireLogin(req, res, next) {
  const s = getSession(req);
  if (!s) return res.status(401).json({ error: "unauthorized" });
  req.user = s;
  next();
}
export function requireRole(...roles) {
  return (req, res, next) => {
    const s = req.user || getSession(req);
    if (!s) return res.status(401).json({ error: "unauthorized" });
    req.user = s;
    if (!roles.includes(s.role)) return res.status(403).json({ error: "forbidden", need: roles });
    next();
  };
}
export function atLeast(user, role) {
  return (RANK[user.role] || 0) >= (RANK[role] || 0);
}
