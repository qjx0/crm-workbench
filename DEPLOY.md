# 部署指引（不需要自有服务器）

目标：把这个 Node 应用放到一个「能出网 + 能给 HTTPS 地址」的地方跑起来，
把那个 HTTPS 地址用作飞书 OAuth 回调（`APP_BASE_URL`）。

## 可选托管（任选其一，都能给 HTTPS 子域名，无需买域名）
- **Render / Railway / Fly.io**：注册账号 → 新建 Web 服务 → 连接代码仓库或上传本目录 → 配置环境变量 → 部署。多数有免费额度或低价实例。
- **腾讯云 / 阿里云 轻量服务器（VPS）**：装 Node 22 或用 Docker，`npm start` 或 `docker run`，前面用 Nginx/Caddy 配 HTTPS。
- **公司内网服务器**：若有，直接部署，用内网/办公网可访问的 HTTPS 地址。

## 用 Docker（通用）
```bash
cd crm-workbench
docker build -t thor-crm .
docker run -p 8081:8081 --env-file .env thor-crm
```

## 必须配置的环境变量
```
FEISHU_APP_ID=        # 飞书自建应用
FEISHU_APP_SECRET=    # 飞书自建应用
APP_BASE_URL=         # 部署后的 HTTPS 地址，如 https://xxx.onrender.com
SESSION_SECRET=       # 随机长字符串
OWNER_OPEN_ID=        # 你的飞书 open_id（首登即主账号）
FEISHU_BASE_TOKEN=JMoCboCeLaEn9nsvO73cMcMOn2e
TABLE_TEAM=tbl6UJJBTjwuYnzD
TABLE_CUSTOMER=tblfLImJFrShkqkx
TABLE_FOLLOWUP=tblIjywSMsoPNdzN
TABLE_COLLECTION=tblZDjdkeJoX721z
```

## 部署后必做（否则登录/读写会失败）
1. 飞书开放平台该应用的「安全设置 → 重定向 URL」填 `APP_BASE_URL + /callback`（完全一致）。
2. 把该应用**加为多维表格【雷神科技CRM】的协作者（可编辑）**。
3. 应用**发布/上线**，可用范围包含要登录的成员。

## 怎么拿自己的 open_id
本机已连飞书时：`lark-cli auth status` 输出里有 `ou_...`；或登录飞书网页版后从接口取。

## 拿不到托管环境怎么办
退一步：飞书多维表格自带「高级权限」，可按成员/角色做行级可见与编辑隔离，手机飞书 App 直接能用——但不是独立工作台 UI。需要的话我帮你配。
