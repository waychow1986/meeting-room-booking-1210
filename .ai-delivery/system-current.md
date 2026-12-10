# 系统现状

本文件只记录仓库代码中已有的事实，每条注明出处（仓库相对路径与行号或段落）。依据：交付 DLV-20261210-D45D01FF0510 第 1 版发布前的交付分支代码（提交 0027312）。设计、评审与测试以本文件为现状依据；与代码不一致时以代码为准。

更新记录：

- 交付 DLV-20261210-3DF318D0D5D1 V1（Feature 目录 `.ai-delivery/features/001-v1/`）新建本系统，本文件首次建立。
- 交付 DLV-20261210-D45D01FF0510 V1（Feature 目录 `.ai-delivery/features/002-v1/`）：首页顶部新增“我今天的预订”，`GET /api/schedule` 增加字段 `myToday`。本次改动涉及 3.2、3.3、第 4 节端到端配置、6.3、第 8 节“时间”“本设备”“跨站请求”、第 10 节。

## 1. 系统概览

- 系统是“会议室预订”内部网站：查看各会议室每天的空闲与预订、预订、取消本设备的预订，管理员凭口令维护会议室。（出处：`package.json` 的 `description`；`README.md`“会议室预订网站”）
- 只有一个服务 `web`：同一个 Node.js 进程既提供网页静态文件（`public/`），也提供 JSON 接口 `/api/*` 与健康检查 `/healthz`；数据保存在 PostgreSQL（依赖 `db`）。（出处：`docs/deployment.json` `services[0]`；`src/app.js:64-83`）
- 没有登录与账号。“本设备”靠服务端下发的设备 Cookie 认定；管理员靠管理员口令换取会话 Cookie 认定。（出处：`src/device.js`；`src/routes/admin.js:17-58`）
- 没有外部系统集成（除数据库外不调用任何外部服务）。（出处：`package.json` `dependencies` 只有 Fastify、其插件与 `pg`；`src/` 中没有其他出站调用）

## 2. 技术栈与版本

| 项 | 版本或取值 | 出处 |
|---|---|---|
| 运行时 | Node.js，`engines.node` 为 `>=22`；运行镜像 `node:24-bookworm-slim` | `package.json` `engines`；`Dockerfile:1` |
| 模块格式 | ES Module（`"type": "module"`） | `package.json` |
| Web 框架 | `fastify` `^5.12.8` | `package.json` `dependencies` |
| Cookie | `@fastify/cookie` `^11.1.5` | 同上 |
| 静态文件 | `@fastify/static` `^11.0.0`（`setHeaders` 收到的是 Fastify reply，用 `reply.header(...)`） | 同上；`src/app.js:74-79` |
| 数据库驱动 | `pg` `^8.23.1`，连接池 `max: 10`、连接超时 5 秒、空闲 30 秒 | 同上；`src/db.js:16-20` |
| 数据库 | PostgreSQL，要求 13 或更高；平台容器镜像 `postgres:16-bookworm` | `docs/dependencies.json` `dependencies[0].purpose`、`container.image` |
| 日志 | Fastify 自带 pino，JSON 一行一条 | `src/logger.js` |
| 前端 | 无构建步骤的原生 HTML/CSS/JS（浏览器 ES Module），无前端框架 | `public/*.html`（`<script type="module">`）；`scripts/check-syntax.mjs` 注释“没有打包步骤” |
| 静态检查 | `eslint` `^10.16.0`、`@eslint/js` `^10.0.1`、`globals` `^17.15.0` | `package.json` `devDependencies`；`eslint.config.js` |
| 单元与集成测试 | Node 内置 `node:test` | `package.json` `scripts.test:unit`、`test:integration` |
| 端到端测试 | `@playwright/test` `1.65.1`（固定版本），只用 Chromium | `package.json`；`playwright.config.js` |

## 3. 模块与目录

### 3.1 服务端 `src/`

| 文件 | 职责 | 出处 |
|---|---|---|
| `src/server.js` | 启动入口：读配置 → 建连接池 → 建应用 → 执行建表 → 监听 `0.0.0.0:PORT`；SIGTERM/SIGINT 时关闭应用与连接池后退出；建表失败时退出码 1 | `src/server.js:6-32` |
| `src/app.js` | Fastify 应用工厂 `createApp({ config, pool, clock, logStream })`：安全响应头、每个 `/api/*` 请求的“现在”与设备摘要、写请求的 Content-Type 检查、统一错误处理、404、`/healthz`、静态文件、注册三组路由 | `src/app.js:18-86` |
| `src/config.js` | 只从环境变量读配置；缺少数据库必需变量时抛 `ConfigError` | `src/config.js:7-28` |
| `src/db.js` | 连接池（可指定 `search_path` schema）、`migrate()`（在 `pg_advisory_lock(4815162342)` 下执行 `schema.sql`）、`tx()` 事务封装；DATE 按字符串返回、BIGINT 按数字返回 | `src/db.js:6-57` |
| `src/schema.sql` | 幂等建表脚本，启动时执行 | `src/schema.sql:1` |
| `src/time.js` | 时间纯函数：办公室时区的“现在”、`HH:MM`↔分钟、格边界、日期校验、“已过去的格”“已开始”、测试时钟时刻解析 | `src/time.js` |
| `src/validate.js` | 预订与会议室的输入校验，返回逐字段错误码与中文说明 | `src/validate.js` |
| `src/clock.js` | 每个请求的“现在”（含测试时钟，见第 9 节） | `src/clock.js` |
| `src/device.js` | 设备 Cookie `mr_device` 的下发与摘要；Cookie 名常量 `mr_device`、`mr_admin`；`isHttps()` 按 `X-Forwarded-Proto` 判断 | `src/device.js` |
| `src/security.js` | `sha256`、`randomHex`、常量时间比较 `safeEqual` | `src/security.js` |
| `src/lockout.js` | 管理员口令连续输错的暂停计数（进程内存） | `src/lockout.js` |
| `src/logger.js` | pino 配置：文字级别、请求/响应/错误的脱敏序列化 | `src/logger.js` |
| `src/errors.js` | `ApiError` 与统一错误响应 `sendError` | `src/errors.js` |
| `src/bookingView.js` | 数据库行 → 接口中的 `Booking` 对象（计算 `mine`、`started`、`cancellable`） | `src/bookingView.js` |
| `src/routes/schedule.js` | `GET /api/schedule`、`GET /api/rooms` | `src/routes/schedule.js` |
| `src/routes/bookings.js` | `POST /api/bookings`、`POST /api/bookings/:id/cancel` | `src/routes/bookings.js` |
| `src/routes/admin.js` | 管理员会话与会议室增改删 | `src/routes/admin.js` |

### 3.2 前端 `public/`

| 地址 | 文件 | 内容 | 出处 |
|---|---|---|---|
| `/`、`/index.html` | `public/index.html`、`public/js/index.js` | 日程首页：顶部“我今天的预订”（见 3.2.1）、日期切换、桌面网格与手机视图、预订详情与取消；地址参数 `date`、`room` | `public/index.html:19`；`public/js/index.js:17,120-153,156-199,236,263` |
| `/book.html` | `public/book.html`、`public/js/book.js` | 预订页；地址参数 `room`、`date`、`start`（也接受 `s`） | `public/js/book.js:78-82,168,211-220` |
| `/admin-login.html` | `public/admin-login.html`、`public/js/admin-login.js` | 管理员口令页；已是管理员时跳到 `/admin.html` | `public/js/admin-login.js:22-57` |
| `/admin.html` | `public/admin.html`、`public/js/admin.js` | 会议室管理（列表、新增、修改、删除、退出管理）；不是管理员时跳到 `/admin-login.html` | `public/js/admin.js:7,26,79,118,148` |
| 其他不存在的页面 | `public/404.html` | 简单 404 页，链接回日程 | `public/404.html`；`src/app.js:59-62` |
| — | `public/js/myToday.js` | 纯函数 `myTodayHtml({ today, date, items, expanded })` 生成“我今天的预订”这块的 HTML（不访问 `document`，可在 Node 中单元测试）；常量 `MT_FOLD = 4` | `public/js/myToday.js:1-34` |
| — | `public/js/common.js` | 公共函数：`api()`（fetch 封装）、转义 `esc`、日期标签、Toast、弹窗 `openDialog`/`closeDialog`；常量 `STEP=30`、`DAY_START=480`、`DAY_END=1200` | `public/js/common.js` |
| — | `public/styles.css` | 全部样式；手机布局断点 `@media (max-width: 640px)`；“我今天的预订”样式（`.my-today`、`.mt-*`）与跳转闪框（`.jump-hl`）在文件末尾 | `public/styles.css:182,214-249` |

#### 3.2.1 首页“我今天的预订”

- 位置：`<main>` 内、日期栏之上的容器 `#myToday`。（出处：`public/index.html:19`）
- 数据：每次首页取数（`load()`：打开或刷新、`?date=` 页面、点“重试”、取消成功或失败后的重新加载）都用同一次 `GET /api/schedule` 响应中的 `myToday` 渲染这块；响应没有 `myToday` 或不是数组时按空处理。取数开始时先清空这块，取数失败（显示“日程没有加载出来”）时不显示；只采用最后一次发出的取数结果（`loadSeq`）。页面开着不刷新时不自动更新。（出处：`public/js/index.js:120-153,233-250`）
- 显示：没有条目时这块输出为空（无标题、无空白框）；有条目时为 `<section class="my-today" aria-labelledby="mtTitle">`，标题“我今天的预订”，标题行“今天的日期标签 · N 条还没结束”，正在看别的日期时追加“· 你正在看 X，点一条回到今天的日程”。每条是一个按钮（`data-jump-id`），显示时间段“开始–结束”、会议室名称、主题，已开始的带“进行中”标记；读屏名称为“会议室 时间段 主题[ 进行中]，在日程表中查看”；用户内容经 `esc` 转义。（出处：`public/js/myToday.js:7-34`）
- 折叠：超过 4 条（`MT_FOLD`）时第 5 条起隐藏，显示“展开其余 N 条”/“收起”按钮（`aria-expanded`），点后焦点留在该按钮；每次重新取数后恢复为折叠。（出处：`public/js/myToday.js:5,26-33`；`public/js/index.js:149,187-195`）
- 点一条（`jumpTo`）：正在看别的日期时先 `history.pushState` 到 `/?date=今天` 并重新取数（浏览器后退触发 `popstate` 时整页重新加载，回到原日期）；在今天的 `bookings` 中找不到该预订时只显示今天、不定位。手机（`matchMedia('(max-width: 640px)')`）切换会议室页签到该预订的会议室（地址改为 `/?date=…&room=…`），定位到该时段格；桌面定位到网格中的预订卡片。目标用 `scrollIntoView({ block: 'center', inline: 'center' })` 滚入可视区域（用户设置“减少动态效果”时不平滑滚动），获得焦点，并加约 2 秒的闪框 `.jump-hl`；不打开详情。（出处：`public/js/index.js:18-19,156-185,199`；`public/styles.css:235-239`）
- 样式：桌面条目按 `minmax(300px, 1fr)` 自动排列，手机单列、主题完整换行、条目最小高 52px。（出处：`public/styles.css:214-249`）

### 3.3 测试与脚本

| 路径 | 内容 | 出处 |
|---|---|---|
| `test/unit/` | `time.test.js`、`validate.test.js`、`myToday.test.js`（`public/js/myToday.js` 的纯函数） | 目录内容；`test/unit/myToday.test.js` |
| `test/integration/` | `schedule`、`bookings`、`admin`、`persistence`、`logging`、`my-today` 六组，对真实 PostgreSQL；`helpers.js` 每次建独立 schema `it_<随机>`、结束时删除，用 `app.inject()` 调接口 | `test/integration/helpers.js:1-63` |
| `e2e/` | `schedule`、`booking`、`concurrency`、`cancel`、`admin`、`security`、`mobile`、`my-today`（桌面）、`my-today.mobile`（手机）九组 Playwright 用例；`helpers.js` 公共函数，`layout.js` 手机布局检查 | 目录内容；`e2e/helpers.js` |
| `scripts/check-syntax.mjs` | 构建检查：对 `src`、`public/js`、`test`、`e2e`、`scripts` 下全部 `.js/.mjs` 执行 `node --check`，并确认 `src/schema.sql`、四个页面、`styles.css`、`Dockerfile` 存在 | `scripts/check-syntax.mjs:6-7` |
| `scripts/probes/db-probe.sh` | 依赖 `db` 的探测脚本：用 Python 按 PostgreSQL 线协议登录并执行 SELECT，结果写入 `$AIDH_PROBE_RESULT`，不输出机密 | `scripts/probes/db-probe.sh:1-8` |

## 4. 命令

| 用途 | 命令 | 说明 | 出处 |
|---|---|---|---|
| 安装依赖 | `npm ci` | 部署声明的 `developerSetupCommands` | `.ai-delivery/features/001-v1/runtime/deployment.json` |
| 静态检查 | `npm run lint` | `eslint .`（忽略 `node_modules`、`test-results`、`playwright-report`、`.ai-delivery`） | `package.json` `scripts.lint`；`eslint.config.js:5` |
| 构建检查 | `npm run build` | `node scripts/check-syntax.mjs`，没有打包步骤 | `package.json` `scripts.build` |
| 单元测试 | `npm run test:unit` | `node --test "test/unit/**/*.test.js"` | `package.json` |
| 集成测试 | `npm run test:integration` | `node --test --test-concurrency=1 "test/integration/**/*.test.js"`；需要 `AIDH_DEP_DB_*`，缺少时报错说明缺哪个变量 | `package.json`；`test/integration/helpers.js:10-11`；`src/config.js:8-11` |
| 启动服务 | `npm start` | `node src/server.js`，默认监听 8080 | `package.json` `scripts.start`；`src/config.js:24` |
| 端到端测试 | `npm run test:e2e` | `playwright test`；部署声明的 `functionalTests` 为 `npm ci && npm run test:e2e` | `package.json`；`.ai-delivery/features/001-v1/runtime/deployment.json` |

端到端测试配置（`playwright.config.js`）：

- 地址取 `AIDH_SERVICE_WEB_URL`，没有时用 `http://localhost:8080`。（出处：`playwright.config.js:4`）
- 两个项目：`desktop`（1280×800，排除文件名匹配 `/mobile\.spec\.js/` 的文件）与 `mobile`（375×667、`isMobile`、`hasTouch`，只跑文件名匹配 `/mobile\.spec\.js/` 的文件，即 `mobile.spec.js` 与 `my-today.mobile.spec.js`）；`fullyParallel`、4 个 worker、不重试；`locale: zh-CN`、`timezoneId: Asia/Shanghai`。（出处：`playwright.config.js:6-39`）
- 输出目录：有 `TMPDIR` 时为 `$TMPDIR/pw-results`，否则 `test-results`。（出处：`playwright.config.js:14`）
- 端到端用例需要 `AIDH_SECRET_ADMIN_PASSWORD` 与 `AIDH_SECRET_TEST_CLOCK_TOKEN`；每个用例自建名为 `e2e-<8 位十六进制>` 的会议室并自行清理。（出处：`e2e/helpers.js:5-14,50`；`README.md`“本地开发与测试”）

## 5. 依赖、配置与部署

### 5.1 环境变量

服务只从环境变量读取配置，仓库中不保存连接信息或口令。（出处：`src/config.js:1`；`README.md`“运行需要的环境变量”）

| 变量 | 说明 | 默认 | 出处 |
|---|---|---|---|
| `AIDH_DEP_DB_ADDRESS` | 数据库地址 `主机:端口`（支持 `[IPv6]:端口`）；不带端口时用 5432 | 必填 | `src/config.js:8-15` |
| `AIDH_DEP_DB_DATABASE`、`AIDH_DEP_DB_USER`、`AIDH_DEP_DB_PASSWORD` | 数据库名、用户、口令 | 必填（缺少时启动失败，只报变量名） | `src/config.js:5-11`；`src/server.js:34-38` |
| `AIDH_DEP_DB_SSL_MODE` | `disable`（不加密）、`require`（加密不校验证书）、`verify-full`（加密并校验证书）；其他取值启动失败 | `disable` | `src/config.js:16-19`；`src/db.js:12-14` |
| `AIDH_SECRET_ADMIN_PASSWORD` | 管理员口令；没有设定时任何人都不能进入会议室管理（`POST /api/admin/session` 返回 503），启动时记一条 warn 日志 | 无 | `src/config.js:22`；`src/routes/admin.js:39`；`src/server.js:18` |
| `AIDH_SECRET_TEST_CLOCK_TOKEN` | 测试时钟令牌，只在 dev、test 环境提供（见第 9 节） | 无（不提供即关闭测试时钟） | `src/config.js:23`；`docs/dependencies.json` `secrets[1]` |
| `PORT` | 监听端口 | `8080` | `src/config.js:24` |
| `OFFICE_TIME_ZONE` | 办公室时区，用于“今天”“现在”与已过去判定 | `Asia/Shanghai` | `src/config.js:25` |
| `LOG_LEVEL` | 日志级别 | `info` | `src/config.js:26` |

### 5.2 依赖声明（`docs/dependencies.json`）

- 依赖 `db`：`kind: postgresql`，推荐以容器运行（`postgres:16-bookworm`，端口 5432，用户与库名 `meeting`，口令为平台生成的 `DB_PASSWORD`，持久存储 `/var/lib/postgresql/data` 2 Gi，以 999:999 运行，`SSL_MODE` 为 `disable`）；dev、test 环境都用真实实例；探测脚本 `scripts/probes/db-probe.sh`。接入字段 `ADDRESS`、`DATABASE`、`USER`、`PASSWORD`（机密）、`SSL_MODE`。（出处：`docs/dependencies.json` `dependencies[0]`）
- 应用机密：`ADMIN_PASSWORD`（dev、test，必需）、`TEST_CLOCK_TOKEN`（dev、test，必需；声明写明生产环境不得提供）。（出处：`docs/dependencies.json` `secrets`）

### 5.3 部署声明（`docs/deployment.json`）与镜像

- 服务 `web`：按仓库根目录 `Dockerfile` 构建，端口 8080，健康检查 `/healthz`，对外暴露；`testIdentities` 为空。（出处：`docs/deployment.json` `services[0]`、`testIdentities`）
- 错误日志规则 `web-error-log`：结构化日志字段 `level` 为 `error` 或 `fatal` 时视为高严重度错误，消息字段 `msg`。（出处：`docs/deployment.json` `operations.errorLogRules`）
- 镜像：`node:24-bookworm-slim`，`NODE_ENV=production`，`npm ci --omit=dev`，只复制 `src/` 与 `public/`，以 UID 10001 运行，`EXPOSE 8080`，`CMD ["node", "src/server.js"]`。（出处：`Dockerfile`）
- 镜像构建上下文排除 `node_modules`、`.git`、`.ai-delivery`、`test`、`e2e`、`docs`、`scripts`、`*.md` 等。（出处：`.dockerignore`）
- 启动时自动执行建表（可重复执行）；数据库连接或建表失败时记 fatal 日志并以退出码 1 退出。（出处：`src/server.js:10-17`）
- 只按单副本设计：管理员口令错误计数保存在进程内存中，多副本之间不共享，重启后清零。（出处：`src/lockout.js:1`）
- 不信任代理头取客户端地址（`trustProxy: false`）；只用 `X-Forwarded-Proto: https` 决定 Cookie 是否加 `Secure`。（出处：`src/app.js:22`；`src/device.js:8`）

## 6. 接口

### 6.1 通用行为（`src/app.js`）

- 所有响应带 `Content-Security-Policy: default-src 'self'; img-src 'self' data:; frame-ancestors 'none'`、`X-Content-Type-Options: nosniff`、`Referrer-Policy: same-origin`、`X-Frame-Options: DENY`。（出处：`src/app.js:15,33-36`）
- `/api/*` 响应带 `Cache-Control: no-store`；静态文件带 `Cache-Control: no-cache`。（出处：`src/app.js:38,78`）
- 每个 `/api/*` 请求：请求没有合法 `mr_device` Cookie（32 位小写十六进制）时下发一个新的（`Path=/; HttpOnly; SameSite=Strict; Max-Age=315360000`，即 10 年；`X-Forwarded-Proto: https` 时加 `Secure`）；服务端只使用它的 SHA-256 摘要。（出处：`src/app.js:40`；`src/device.js:6-19`）
- 写请求（POST、PUT、DELETE、PATCH）的 `Content-Type` 必须是 `application/json`，否则 `415 UNSUPPORTED_MEDIA_TYPE`；请求体上限 16 KB，超过时 `413 PAYLOAD_TOO_LARGE`；请求体不是合法 JSON 等其他 4xx 一律 `400 BAD_REQUEST`；未预期错误 `500 INTERNAL`“服务暂时出错，请稍后再试”。（出处：`src/app.js:21,41-57`）
- 错误响应格式：`{ "error": { "code", "message", ...附加字段 } }`，`message` 为中文说明。（出处：`src/errors.js:13-14`）
- 未知 `/api/*` 路径：`404 NOT_FOUND`；其他未知路径返回 `public/404.html`。（出处：`src/app.js:59-62`）
- 时间对象 `now`：`{ date: "YYYY-MM-DD", time: "HH:MM", minute: 当天第几分钟 }`，按办公室时区计算。（出处：`src/time.js:20-24`）

### 6.2 对象

- `Booking`：`id`、`roomId`、`roomName`（会议室当前名称）、`date`、`start`、`end`（`HH:MM`）、`topic`、`booker`、`status`（`active`/`cancelled`）、`mine`（是否本设备订的）、`started`（开始时间不晚于“现在”）、`cancellable`（`mine && !started && status === 'active'`）、`createdAt`（真实服务器时间 ISO 8601，不受测试时钟影响）。（出处：`src/bookingView.js:7-25`；`src/schema.sql:22` 的 `created_at DEFAULT now()`）
- `Room`：`{ id, name, capacity }`；管理接口另带 `futureBookings`。（出处：`src/routes/schedule.js:7`；`src/routes/admin.js:10,81`）

### 6.3 接口一览

| 方法与路径 | 请求 | 成功响应 | 错误 | 出处 |
|---|---|---|---|---|
| `GET /healthz` | — | `200 {"status":"ok"}`（`SELECT 1` 成功） | `503 {"status":"unavailable"}` | `src/app.js:64-72` |
| `GET /api/schedule?date=` | `date` 省略或为空时为今天 | `200 { date, today, isPast, now, rooms: Room[], bookings: Booking[], myToday: Booking[] }`；`rooms` 为未删除的会议室按 `id` 升序；`bookings` 为所请求日期未删除会议室上的有效预订，按会议室、开始时间排序；`myToday` 为本设备（设备 Cookie 摘要）在今天（与 `date` 无关）、未删除会议室上、有效且结束时间晚于“现在”（`end_min > now.minute`，进行中的也算）的预订，按开始时间、再按会议室 `id` 排序，没有时为 `[]`（请求未带合法设备 Cookie 时必为 `[]`） | `400 INVALID_DATE` | `src/routes/schedule.js:10-37` |
| `GET /api/rooms` | — | `200 { now, serverTime, rooms: Room[], lastBookerName }`；`serverTime` 为真实服务器时间；`lastBookerName` 为本设备最近一条预订（含后来取消的）的预订人名字，没有为 `null` | — | `src/routes/schedule.js:32-43` |
| `POST /api/bookings` | `{ roomId: number, date, start, end, topic, booker }` | `201 { booking: Booking }` | 见 6.4 | `src/routes/bookings.js:11-38` |
| `POST /api/bookings/:id/cancel` | `{}` | `200 { booking: Booking }`（`status: "cancelled"`） | 见 6.5 | `src/routes/bookings.js:40-56` |
| `GET /api/admin/session` | — | `200 { admin, configured, locked, retryAfterSeconds }`；`locked`、`retryAfterSeconds` 针对本设备 | — | `src/routes/admin.js:28-36` |
| `POST /api/admin/session` | `{ password }` | `204`，下发 `mr_admin=<64 位十六进制>`（`Path=/; HttpOnly; SameSite=Strict`，无过期时间即浏览器会话 Cookie，HTTPS 时加 `Secure`）；服务端表 `admin_sessions` 只存其摘要 | `503 ADMIN_NOT_CONFIGURED`；`401 WRONG_PASSWORD`（带 `remainingAttempts`）；`429 LOCKED`（带 `retryAfterSeconds`；暂停中即使口令正确也返回；第 5 次输错的那次请求即返回 429） | `src/routes/admin.js:38-58` |
| `DELETE /api/admin/session` | `{}` | `204`，删除服务端会话并清除 Cookie | — | `src/routes/admin.js:60-67` |
| `GET /api/admin/rooms` | — | `200 { now, rooms: (Room & { futureBookings })[] }` | `401 NOT_ADMIN` | `src/routes/admin.js:75-82` |
| `POST /api/admin/rooms` | `{ name, capacity }`（`capacity` 为整数或纯数字字符串） | `201 { room: Room }` | `400 VALIDATION_FAILED`（`fields.name`: `REQUIRED`/`TOO_LONG`；`fields.capacity`: `INVALID_CAPACITY`）；`409 ROOM_NAME_TAKEN`（带 `fields.name: "DUPLICATE"`）；`401 NOT_ADMIN` | `src/routes/admin.js:84-95`；`src/validate.js:65-81` |
| `PUT /api/admin/rooms/:id` | 同上 | `200 { room: Room }` | 同上，另有 `404 ROOM_NOT_FOUND` | `src/routes/admin.js:97-113` |
| `DELETE /api/admin/rooms/:id` | `{}` | `204`（软删除） | `409 ROOM_HAS_FUTURE_BOOKINGS`（带 `futureBookings`）；`404 ROOM_NOT_FOUND`；`401 NOT_ADMIN` | `src/routes/admin.js:115-129` |

- 全部 `/api/admin/rooms*` 在 `onRequest` 钩子先检查管理员会话（Cookie 令牌摘要在 `admin_sessions` 中存在），不是管理员时 `401 NOT_ADMIN`，不读请求体、不改数据。（出处：`src/routes/admin.js:17-22,69-73`）
- “未来预订”：有效、且开始时间晚于“现在”（进行中的不算）。（出处：`src/routes/admin.js:14-15`）

### 6.4 `POST /api/bookings` 的判定顺序

1. 字段校验，全部字段一起报告，`400 VALIDATION_FAILED`，`fields`：`roomId`: `INVALID`（不是正的安全整数）；`date`: `INVALID_DATE`（不是合法日期或不在 2000-01-01～9999-12-31）；`start`/`end`: `INVALID_TIME`（不是 08:00～20:00 之间的整点或半点，`start` 最晚 19:30，`end` 最早 08:30）；`end`: `END_NOT_AFTER_START`；`topic`/`booker`: `REQUIRED`（缺少或去掉前后空白后为空）、`INVALID`（不是字符串）、`TOO_LONG`（超过 50 / 20 个字，按 Unicode 码点计）。主题与预订人去掉前后空白后保存。（出处：`src/validate.js:4-57`；`src/time.js:38-52`）
2. 开始的那一格已经结束（日期早于今天，或今天且 `start_min + 30 <= 现在分钟`）：`400 SLOT_PAST`。正在进行的那一格可以订。（出处：`src/routes/bookings.js:15-17`；`src/time.js:60-64`）
3. 事务内 `SELECT … FROM rooms … FOR UPDATE` 锁住会议室行；不存在或已删除：`404 ROOM_NOT_FOUND`。（出处：`src/routes/bookings.js:18-20`）
4. 同一会议室同一天存在 `status='active'` 且 `start_min < 新 end AND end_min > 新 start` 的预订：`409 BOOKING_CONFLICT`，`conflicts` 为全部重叠预订（`Booking`，按开始时间排序）。（出处：`src/routes/bookings.js:21-28`）
5. 插入并返回 `201`。同一会议室的预订与删除会议室都经同一把行锁串行化。（出处：`src/routes/bookings.js:1,29-37`；`src/routes/admin.js:119-126`）

### 6.5 取消的判定顺序

`404 BOOKING_NOT_FOUND`（id 不合法或不存在）→ `403 NOT_OWN_DEVICE`（设备摘要不符）→ `409 ALREADY_CANCELLED` → `409 BOOKING_STARTED`（开始时间不晚于“现在”）→ `UPDATE … WHERE id=$1 AND status='active'`，受影响 0 行时返回 `409 ALREADY_CANCELLED`。取消只改状态、记录 `cancelled_at`，不删除记录。（出处：`src/routes/bookings.js:40-56`）

## 7. 数据模型（`src/schema.sql`）

建表脚本幂等（`CREATE … IF NOT EXISTS`），服务启动时在 advisory lock 下执行；以后改表结构在此文件追加幂等语句。没有单独的迁移工具。（出处：`src/schema.sql:1`；`src/db.js:26-41`）

| 表 | 字段与约束 | 出处 |
|---|---|---|
| `rooms` | `id BIGSERIAL PK`；`name TEXT`（1～20 字且无前后空白）；`capacity INTEGER`（1～999）；`created_at`、`updated_at`；`deleted_at`（软删除标记）。部分唯一索引 `rooms_name_live_uq (name) WHERE deleted_at IS NULL`：未删除的会议室不能重名，删除后可再用同名 | `src/schema.sql:2-10` |
| `bookings` | `id BIGSERIAL PK`；`room_id → rooms(id)`；`booking_date DATE`；`start_min SMALLINT`（480～1170，30 的倍数）；`end_min SMALLINT`（510～1200，30 的倍数）；`CHECK (end_min > start_min)`；`topic`（1～50 字）；`booker`（1～20 字）；`device_hash CHAR(64)`（设备 Cookie 的 SHA-256）；`status`（`active`/`cancelled`，默认 `active`）；`created_at`；`cancelled_at`。索引 `bookings_room_day_active (room_id, booking_date) WHERE status='active'`、`bookings_device_recent (device_hash, created_at DESC)` | `src/schema.sql:12-27` |
| `admin_sessions` | `token_hash CHAR(64) PK`（管理员会话令牌的 SHA-256）；`created_at`。没有过期清理；退出管理时删除对应行 | `src/schema.sql:29-32`；`src/routes/admin.js:60-67` |

- 时间段按“日期 + 当天分钟”保存，每格 30 分钟，每天 08:00～20:00。（出处：`src/time.js:2-4`；`src/schema.sql:16-17`）
- 记录不物理删除：会议室软删除（`deleted_at`），预订取消只改 `status`。已删除会议室的过去预订仍在表中，但不在日程中显示。（出处：`src/routes/admin.js:125`；`src/routes/bookings.js:51-52`；`src/routes/schedule.js:19`）
- 有未来预订的会议室不能删除（同一事务内锁行后计数）。（出处：`src/routes/admin.js:119-126`）
- 不同会议室同一时段互不影响；同一会议室不存在时间重叠的有效预订，由应用层行锁保证，数据库没有排他约束。（出处：`src/routes/bookings.js:18-28`；`src/schema.sql` 中没有 `EXCLUDE` 约束）

## 8. 约定

- **时间**：服务端是“现在”“今天”的唯一来源，按 `OFFICE_TIME_ZONE`（默认 `Asia/Shanghai`）计算；接口都返回 `now`，前端据此判断今天与已过去。（出处：`src/time.js:20-24`；`src/routes/schedule.js:11,30,32`）
- **“已开始”**：开始时间不晚于“现在”即算已开始（等于也算）。“已过去的格”：该格结束时间不晚于“现在”。（出处：`src/time.js:60-70`）
- **字数**：按 Unicode 码点计（JS `[...s].length`、PostgreSQL `char_length`），先去掉前后空白。（出处：`src/validate.js:9,13-20`；`src/schema.sql:4,18-19`）
- **本设备**：“我订的”、能否取消、首页“我今天的预订”、口令错误计数都按设备 Cookie 摘要判断；换设备或清除 Cookie 后不再是同一设备。（出处：`src/bookingView.js:8`；`src/routes/bookings.js:48`；`src/routes/schedule.js:24,26`；`src/routes/admin.js:40`）
- **管理员口令**：常量时间比较；连续输错 5 次起本设备暂停 5 分钟（期间一律 429），暂停结束后次数清零，输对清零；计数表最多 10000 项。（出处：`src/security.js:8-11`；`src/lockout.js:1-35`；`src/routes/admin.js:38-52`）
- **日志**：JSON 一行一条，`level` 为文字；请求只记方法与不含查询串的路径，响应只记状态码，错误只记类型与 `code`（如 SQLSTATE），不记请求体、请求头和错误消息；业务日志只记 id（`roomId`、`bookingId`），不记主题、预订人、口令。（出处：`src/logger.js:1-14`；`src/routes/bookings.js:36,54`；`src/routes/admin.js:48,56,89,107,127`）
- **启动失败输出**：配置错误只输出缺少的变量名，其他错误只输出类型。（出处：`src/server.js:34-38`）
- **错误文案**：接口错误 `message` 为面向用户的中文说明，不含内部细节。（出处：`src/routes/*.js` 中的 `ApiError`；`src/app.js:49-57`）
- **前端安全**：用户内容以转义或文字方式插入页面；页面不写内联脚本（脚本都是 `/js/*.js` 模块），与 CSP `default-src 'self'` 一致。（出处：`public/js/common.js:8` `esc`；`public/*.html`）
- **跨站请求**：两个 Cookie 都是 `SameSite=Strict`，写请求只接受 JSON（取消、删除、退出也带 `{}` 体）。（出处：`src/device.js:15`；`src/routes/admin.js:55`；`src/app.js:41-46`；`public/js/index.js:236`、`public/js/admin.js:118,148`）
- **代码风格**：ESLint 推荐规则，服务端与测试按 Node 全局变量、`public/js` 按浏览器全局变量检查。（出处：`eslint.config.js`）

## 9. 只供测试的入口与开关

- **测试时钟**：只有服务端提供了 `AIDH_SECRET_TEST_CLOCK_TOKEN`，且请求头 `X-Test-Clock-Token` 与之相符（常量时间比较）时，才把请求头 `X-Test-Now`（带时区的 ISO 8601 时刻，如 `2101-03-15T14:10:00+08:00`）作为该请求的“现在”；影响已过去、已开始、未来预订与口令暂停计时，不影响 `createdAt`、`serverTime`。令牌不对、时刻格式不对或服务端没有配置令牌时请求头被忽略。只读请求头，没有专用端点；生产环境不提供令牌即关闭。（出处：`src/clock.js:1-16`；`src/time.js:72-78`；`src/routes/admin.js:29,41`；`docs/dependencies.json` `secrets[1]`）
- **应用工厂注入**：`createApp` 可注入 `clock`（默认 `() => new Date()`）与 `logStream`；`createPool` 可指定 `schema`（设置 `search_path`，名称须匹配 `^[a-z_][a-z0-9_]{0,62}$`）。集成测试用它们隔离数据与收集日志，生产入口 `src/server.js` 不使用。（出处：`src/app.js:18`；`src/db.js:9-19`；`test/integration/helpers.js:35-63`）
- **测试身份**：没有测试账号，`testIdentities` 为空；端到端用例使用应用机密 `AIDH_SECRET_ADMIN_PASSWORD` 与 `AIDH_SECRET_TEST_CLOCK_TOKEN`。（出处：`docs/deployment.json`；`e2e/helpers.js:5-6`）

## 10. 冒烟集

冒烟集清单 `.ai-delivery/smoke/index.json`（平台维护）中有 1 个用例：`SMK-001`“预订主路径：选格预订、缺项、撞车、成功后首页显示”，命令 `npm ci && npm run test:e2e -- e2e/booking.spec.js`，来源交付 DLV-20261210-3DF318D0D5D1。本次交付没有新增或修改冒烟用例。（出处：`.ai-delivery/smoke/index.json`；`.ai-delivery/features/002-v1/reports/implementation.md`“冒烟用例更新：无”）

## 11. 与其他文档不一致或需留意之处（照实记录，未改动）

- `docs/dependencies.json` 中 `db` 的推荐理由写着“项目还没有系统现状”，是编写时的情况；本文件建立后该句已过时。（出处：`docs/dependencies.json` `dependencies[0].recommendation.reason`）
- 管理员会话表 `admin_sessions` 没有过期时间与清理；Cookie 是浏览器会话 Cookie，但服务端会话行在未点“退出管理”时一直有效。（出处：`src/schema.sql:29-32`；`src/routes/admin.js:17-22,55`）
- 口令暂停计数在进程内存中，服务重启后清零，多副本之间不共享。（出处：`src/lockout.js:1`）
