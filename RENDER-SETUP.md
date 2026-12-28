# 部署到 Render（免费，约 15 分钟，不用买服务器/域名）

思路：代码放 GitHub → Render 连接仓库 → 填几个环境变量 → 部署，得到一个 `https://xxx.onrender.com` 地址。

---

## 第 1 步：把代码传到 GitHub
1. 注册/登录 **github.com** → 右上「+」→ **New repository** → 起名 `crm-workbench` → **Create**。
2. 在新仓库页点 **「uploading an existing file」**。
3. 把 `crm-workbench` 文件夹里这些**拖进去上传**（⚠️ 不要传 `node_modules` 和 `.env`）：
   `server.js`、`package.json`、`package-lock.json`、`render.yaml`、`Dockerfile`、`Procfile`、`.env.example`、`README.md`、`DEPLOY.md`，以及 `lib/`、`public/` 两个文件夹。
4. 底部 **Commit changes**。

> 直接拖 `crm-workbench-deploy.zip` 解压后的全部文件即可（该 zip 已排除 node_modules）。

## 第 2 步：Render 连接仓库
1. 登录 **render.com**（可用 GitHub 账号一键登录）→ **New +** → **Web Service**。
2. 选中你刚建的 `crm-workbench` 仓库 → **Create Web Service**。
3. 自动识别 Node。设置：
   - **Build Command**：`npm install`
   - **Start Command**：`node server.js`
   - **Instance Type**：选 **Free**。

## 第 3 步：填环境变量（Advanced → Environment Variables）
先点一次 **Create Web Service** 生成服务，拿到形如 `https://crm-workbench-xxxx.onrender.com` 的地址，**再**去 Advanced 里加：

| 变量 | 值 |
|---|---|
| `FEISHU_APP_ID` | 你的飞书自建应用 App ID |
| `FEISHU_APP_SECRET` | 飞书 App Secret |
| `APP_BASE_URL` | `https://crm-workbench-xxxx.onrender.com`（就是上一步的地址） |
| `SESSION_SECRET` | 随便一段长随机字符串 |
| `OWNER_OPEN_ID` | 你的飞书 open_id（`ou_...`） |
| `FEISHU_BASE_TOKEN` | `JMoCboCeLaEn9nsvO73cMcMOn2e` |
| `TABLE_TEAM` | `tbl6UJJBTjwuYnzD` |
| `TABLE_CUSTOMER` | `tblfLImJFrShkqkx` |
| `TABLE_FOLLOWUP` | `tblIjywSMsoPNdzN` |
| `TABLE_COLLECTION` | `tblZDjdkeJoX721z` |

保存后 Render 会自动重新部署。

## 第 4 步：飞书侧两处必做
1. **重定向 URL**：飞书开放平台该应用 → 安全设置 → 重定向 URL 填 `APP_BASE_URL + /callback`（例：`https://crm-workbench-xxxx.onrender.com/callback`），与上面完全一致。
2. **表格协作者**：打开多维表格【雷神科技CRM】→ 分享/协作者 → 把这个应用加进来，给「可编辑」。

## 第 5 步：访问与验证
- 浏览器/手机打开 `https://crm-workbench-xxxx.onrender.com` → 点「飞书登录」→ 授权 → 进入工作台。
- 验证①权限隔离：用「普通」角色成员登录，只应看到自己名下数据、无总览/成员入口。
- 验证②手机端：手机打开同一地址，卡片自适应、可录入跟进。

---

## 关于免费层的两个提醒
- **休眠**：15 分钟无人访问会休眠，下次打开约等 1 分钟唤醒。想 7×24 常开，把 Instance Type 换成 **Starter（$7/月）** 即可，其它不变。
- **数据不丢**：业务数据都在飞书多维表格里，Render 实例重启/休眠都不影响；应用本身是无状态的。

## 拿不到 open_id？
本机已连飞书时执行 `lark-cli auth status`，输出里的 `ou_...` 就是你的 open_id，填到 `OWNER_OPEN_ID`。

## 迁移到雷神正式租户
在正式租户重复飞书应用配置，改 Render 里 `FEISHU_BASE_TOKEN` 和四张 `TABLE_*`、`OWNER_OPEN_ID`，重新部署即可，代码不用动。
