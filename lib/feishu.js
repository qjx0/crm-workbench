// 飞书 OpenAPI 客户端：应用凭证换 token、OAuth 登录、Bitable 实时读写
const APP_ID = process.env.FEISHU_APP_ID;
const APP_SECRET = process.env.FEISHU_APP_SECRET;
const BASE = "https://open.feishu.cn";

if (!APP_ID || !APP_SECRET) {
  console.warn("[feishu] 警告：FEISHU_APP_ID / FEISHU_APP_SECRET 未配置，接口将无法调用飞书。");
}

let _tenant = { val: "", exp: 0 };
export async function tenantToken() {
  if (_tenant.val && Date.now() < _tenant.exp) return _tenant.val;
  const r = await fetch(`${BASE}/open-apis/auth/v3/tenant_access_token/internal`, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ app_id: APP_ID, app_secret: APP_SECRET }),
  });
  const j = await r.json();
  if (j.code !== 0) throw new Error("获取 tenant_access_token 失败: " + JSON.stringify(j));
  _tenant = { val: j.tenant_access_token, exp: Date.now() + (j.expire - 120) * 1000 };
  return _tenant.val;
}

// OAuth v2：用授权码换 user_access_token
export async function exchangeCode(code, redirectUri) {
  const r = await fetch(`${BASE}/open-apis/authen/v2/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      grant_type: "authorization_code",
      code,
      client_id: APP_ID,
      client_secret: APP_SECRET,
      redirect_uri: redirectUri,
    }),
  });
  const j = await r.json();
  if (!j.access_token) throw new Error("OAuth 换取 token 失败: " + JSON.stringify(j));
  return j;
}

export async function userInfo(userAccessToken) {
  const r = await fetch(`${BASE}/open-apis/authen/v1/user_info`, {
    headers: { Authorization: `Bearer ${userAccessToken}` },
  });
  const j = await r.json();
  if (j.code !== 0) throw new Error("获取用户信息失败: " + JSON.stringify(j));
  return j.data; // { open_id, name, avatar_url, ... }
}

export function authorizeUrl(state, redirectUri) {
  const q = new URLSearchParams({
    client_id: APP_ID,
    redirect_uri: redirectUri,
    state,
    scope: "contact:user.base:readonly",
  });
  return `${BASE}/open-apis/authen/v1/authorize?${q}`;
}

// ---- Bitable ----
const APP_TOKEN = () => process.env.FEISHU_BASE_TOKEN;

async function bt(method, path, body) {
  const tok = await tenantToken();
  const r = await fetch(BASE + path, {
    method,
    headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json; charset=utf-8" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json();
  if (j.code !== 0) throw new Error(`Bitable ${method} ${path} -> ${JSON.stringify(j)}`);
  return j.data;
}

export async function listRecords(tableId) {
  const out = [];
  let page = "";
  do {
    const q = new URLSearchParams({ page_size: "500" });
    if (page) q.set("page_token", page);
    const d = await bt("GET", `/open-apis/bitable/v1/apps/${APP_TOKEN()}/tables/${tableId}/records?${q}`);
    (d.items || []).forEach((it) => out.push({ id: it.record_id, fields: it.fields || {} }));
    page = d.has_more ? d.page_token : "";
  } while (page);
  return out;
}

export function createRecord(tableId, fields) {
  return bt("POST", `/open-apis/bitable/v1/apps/${APP_TOKEN()}/tables/${tableId}/records`, { fields });
}
export function updateRecord(tableId, recordId, fields) {
  return bt("PUT", `/open-apis/bitable/v1/apps/${APP_TOKEN()}/tables/${tableId}/records/${recordId}`, { fields });
}
export function deleteRecord(tableId, recordId) {
  return bt("DELETE", `/open-apis/bitable/v1/apps/${APP_TOKEN()}/tables/${tableId}/records/${recordId}`);
}
