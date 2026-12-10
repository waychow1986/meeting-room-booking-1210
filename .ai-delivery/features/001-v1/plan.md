# 会议室预订 · 第一版 编码计划

依据：意图第 2 版（已确认）、`spec.md`（FR-001～FR-031、AC1～AC24、LF-001～LF-016、假设 A-1～A-13）、已批准原型 `prototype/`（第 1 轮，提交 f5f9319）。项目还没有 `.ai-delivery/system-current.md`，仓库中只有交付文档与 `README.md`，没有已有代码、持续集成或部署脚本，本计划全部为新增。

## 1. 总体做法

| 决定 | 做法 | 指回 | 理由 |
|---|---|---|---|
| 服务形态 | 一个服务 `web`：Node.js（运行镜像 Node 24 LTS，开发环境 Node 22+ 均可）+ Fastify 5，同一进程提供网页静态文件和 JSON 接口 `/api/*` | 意图“一个新建的内部网站，包括网页界面和服务端” | 一个进程、一个镜像，最简单；没有服务间调用 |
| 前端 | 无构建步骤的原生 HTML/CSS/JS，四个页面对应原型四页；样式从原型 `styles.css` 移植（去掉原型说明条） | 原型、LF-001～LF-016 | 原型就是原生页面，直接沿用结构与样式，观感最贴近已批准画面 |
| 持久化 | PostgreSQL（依赖 `db`，平台以容器运行，带持久存储） | FR-029、AC11、AC6 | 服务容器没有持久卷，重启不丢必须放在外部存储；PostgreSQL 的行锁与事务直接满足并发防撞车 |
| 防撞车 | 预订在一个事务内：`SELECT … FROM rooms WHERE id=$1 AND deleted_at IS NULL FOR UPDATE` 锁住会议室行 → 查重叠的有效预订 → 无重叠才插入。删除会议室走同一把行锁 | FR-012、FR-013、AC5、AC6、A-4、FR-026 | 同一会议室的预订、删除串行化，不需要扩展插件；冲突时能直接查出全部重叠预订返回给用户 |
| “本设备” | 服务端首次响应时下发设备 Cookie `mr_device`（128 位随机值，HttpOnly、SameSite=Strict、10 年有效）；预订记录只保存它的 SHA-256 摘要 `device_hash`；“我订的”、能否取消、口令错误次数都按这个摘要判断 | Q1、FR-004、FR-016、FR-017、AC8、A-5、A-6 | 服务端判断，绕过页面直接请求同样生效；随机值不可猜；清除浏览器数据即失去（与 Q1 一致）。用服务端写的 Cookie 而不是 localStorage：Safari 会在 7 天未访问后清掉脚本写入的存储，服务端 Cookie 不受此限 |
| 上次的预订人名字 | 不另存：取本设备最近一条预订成功（含后来取消的）的预订人名字，随 `GET /api/rooms` 返回 | FR-015、AC16、A-13 | 失败的提交不产生记录，自然满足 A-13；不增加存储 |
| 管理员 | 口令为应用机密 `ADMIN_PASSWORD`（经平台注入 `AIDH_SECRET_ADMIN_PASSWORD`），比对用常量时间比较；通过后下发会话 Cookie `mr_admin`（无 Expires/Max-Age，即浏览器关闭失效；HttpOnly、SameSite=Strict），服务端表 `admin_sessions` 只存令牌摘要；“退出管理”删除该行 | Q2、FR-019、FR-020、FR-022、FR-027、AC10、AC22、A-9 | 会话存在数据库里，服务重启后已登录的管理员不受影响（规格没有允许重启失效） |
| 口令连续输错 | 进程内存按 `device_hash` 记错误次数与暂停截止时间；第 5 次错误起暂停 5 分钟，暂停期间无论口令对错一律 429；暂停结束后次数清零；输对清零 | FR-021、AC23、A-6、A-8 | A-8 明确不要求重启后保留，内存最简单；只运行一个副本 |
| 时间 | 服务端是“现在、今天”的唯一来源：按 `Asia/Shanghai` 计算（`OFFICE_TIME_ZONE` 环境变量可覆盖，部署声明不设置即为默认值）；每个接口响应带 `now`，前端只用服务端给的 `now` 判断今天、已过去、“现在”标线 | A-2、意图假设第 5 条、FR-003 | 意图非目标里提到的日历系统（飞书、钉钉）与需求语言表明办公室在中国，全国同一时区；前端不信任设备时钟，避免手机时间不准导致误判 |
| 预订存储形式 | `date`（日期）+ `start_min`、`end_min`（当天第几分钟，480～1200，30 的倍数） | Q3、不变量二、AC14 | 格固定为 30 分钟，用整数分钟判断重叠最直接，数据库 CHECK 约束兜底 |
| 删除 | 会议室软删除（`deleted_at`）；预订取消只改状态 | FR-018、FR-026、FR-029、FR-030、AC20 | 过去的记录必须保留 |
| 字数 | 按 Unicode 码点计数（JS `[...s].length`，PostgreSQL `char_length`），先去掉前后空白 | A-10、AC17、AC19 | 前后端与数据库口径一致 |
| 日志 | Fastify 自带 pino，JSON 一行一条，`level` 输出为文字（`info`/`warn`/`error`/`fatal`）；自定义错误序列化只记录错误类型与 SQLSTATE，不记录 `message`/`detail`（PostgreSQL 的 `detail` 会带出字段取值）；不记录请求体与请求头 | AC24、FR-022、宪章“安全与隐私” | 会议主题、预订人、口令都只出现在请求体里，不进日志 |
| 页面安全 | 用户内容一律以文字插入（`textContent` 或统一转义函数）；响应头 `Content-Security-Policy: default-src 'self'; img-src 'self' data:; frame-ancestors 'none'`、`X-Content-Type-Options: nosniff`、`Referrer-Policy: same-origin`；页面不写内联脚本 | 规格“安全、隐私与可访问性行为·信任边界” | 用户填的内容不会被当作页面内容或代码执行 |
| 跨站请求 | 两个 Cookie 都是 SameSite=Strict；写操作只接受 `Content-Type: application/json`（取消与删除也带 JSON 体 `{}`），否则 415 | FR-017、FR-027 | 防止其他网站借用户浏览器发起取消或维护请求 |
| 测试时钟（造数入口） | 只有在服务端提供了应用机密 `TEST_CLOCK_TOKEN`（只在 dev、test 环境提供）时，请求头 `X-Test-Clock-Token` 与之相符的请求按请求头 `X-Test-Now`（带时区的 ISO 8601 时刻）作为“现在”；否则请求头被完全忽略 | AC13、AC18、AC23、A-12、FR-003 | 见第 6 节“为可测性增加的能力” |

不做：登录、修改预订、周期性预订、自动刷新、管理员取消别人的预订、批量预订限制（规格范围外边界）。

## 2. 改哪些文件与顺序

全部为新增文件。按下面的顺序实现，每步先写会失败的测试再实现（tdd 技能），每完成一组验收标准在本地 `git commit` 一次。

| 顺序 | 文件 | 内容 | 指回 |
|---|---|---|---|
| 1 | `package.json`、`package-lock.json`、`.gitignore`、`.dockerignore`、`eslint.config.js`、`scripts/check-syntax.mjs` | 依赖：`fastify@5`、`@fastify/static`、`@fastify/cookie`、`pg`；开发依赖：`eslint`、`@eslint/js`、`globals`、`@playwright/test@1.65.1`（与 Pod 预装浏览器版本一致，不下载浏览器）。脚本见 7.2 | 开发者命令 |
| 2 | `src/time.js`、`test/unit/time.test.js` | 纯函数：办公室时区下的 `now`（日期 + 当天分钟）、`HH:MM`↔分钟、格边界校验（08:00～20:00、30 分钟倍数）、日期格式与范围校验、“已过去的格”“已开始”“未来预订”判定 | FR-003、FR-011.3/4、FR-016、A-1、A-12、AC4、AC13、AC14、AC18 |
| 3 | `src/validate.js`、`test/unit/validate.test.js` | 预订输入（主题 1～50、预订人 1～20、去前后空白、码点计数）与会议室输入（名称 1～20、能坐几个人 1～999 的整数，接受数字或纯数字字符串）校验，返回逐字段错误码 | FR-011.1/2、FR-024、不变量三、AC3、AC17、AC19、A-10 |
| 4 | `src/config.js`、`src/db.js`、`src/schema.sql` | 从 `AIDH_DEP_DB_*` 读连接信息（`SSL_MODE`：`disable` 不加密，`require` 加密不校验证书，`verify-full` 加密并校验）；启动时在 `pg_advisory_lock` 下执行幂等的建表脚本；可指定 schema（集成测试每次用独立 schema） | FR-029、AC11 |
| 5 | `src/clock.js`、`src/device.js`、`src/logger.js` | 每请求的 `now`（含测试时钟）；设备 Cookie 下发与摘要；pino 配置（文字级别、只保留错误类型与 SQLSTATE 的序列化） | 第 1 节对应行 |
| 6 | `src/app.js`、`src/server.js` | Fastify 工厂（注入配置、数据库、时钟、日志流，便于集成测试）；安全响应头；统一错误响应；`/healthz`；静态文件；启动与优雅退出（SIGTERM 关闭连接池） | 第 3 节、部署声明 |
| 7 | `src/routes/schedule.js`、`test/integration/schedule.test.js` | `GET /api/schedule`、`GET /api/rooms` | FR-001～FR-009、FR-015、FR-028、AC1、AC2、AC16 |
| 8 | `src/routes/bookings.js`、`test/integration/bookings.test.js` | `POST /api/bookings`、`POST /api/bookings/:id/cancel`；并发测试（同一会议室同一时段 20 个并发请求恰好 1 个成功） | FR-010～FR-018、AC3～AC8、AC13～AC18 |
| 9 | `src/routes/admin.js`、`test/integration/admin.test.js` | 管理员会话、口令暂停、会议室增改删 | FR-019～FR-028、AC9、AC10、AC19～AC23 |
| 10 | `test/integration/persistence.test.js`、`test/integration/logging.test.js` | 关闭应用实例再在同一 schema 上新建实例，核对会议室、预订、已取消状态、撞车判断、本设备取消（AC11）；收集全部日志行，断言不含测试用的口令、主题、预订人（AC24） | AC11、AC24、FR-029 |
| 11 | `public/styles.css`、`public/js/common.js` | 样式移植自原型；公共函数：`api()`（统一错误处理、网络失败提示与重试）、转义、日期标签（“12月10日 周四”）、Toast、弹窗（`role="dialog"`、焦点管理、Esc 关闭） | LF-001～LF-016、规格“其他界面细节” |
| 12 | `public/index.html`、`public/js/index.js` | 首页：日期栏、过去日期说明、图例、桌面网格（跨格预订合并为一块）、手机“横向选会议室 + 时段列表”、详情弹窗、取消确认、空状态、加载失败、页脚“会议室管理” | FR-001～FR-009、FR-016、FR-017、FR-028、FR-031、LF-001～LF-007、LF-012、LF-016 |
| 13 | `public/book.html`、`public/js/book.js` | 预订页：带入会议室/日期/开始时间；结束时间只列开始之后的格边界；字数计数；“共 X 小时、N 格”；缺项汇总；撞车列表（含“刚刚被订下”）；成功页 | FR-010～FR-015、LF-008～LF-011 |
| 14 | `public/admin-login.html`、`public/js/admin-login.js`、`public/admin.html`、`public/js/admin.js` | 口令页（暂停时禁用输入与按钮并显示倒计时说明）；管理页（列表、新增/修改弹窗、删除两种弹窗、退出管理、看日程；未登录跳转口令页） | FR-019～FR-028、LF-012～LF-015 |
| 15 | `playwright.config.js`、`e2e/helpers.js`、`e2e/*.spec.js` | 端到端用例（第 7 节） | AC1～AC24 |
| 16 | `Dockerfile` | `node:24-bookworm-slim`；`npm ci --omit=dev`；复制 `src/`、`public/`；`USER 10001`；`EXPOSE 8080`；`CMD ["node","src/server.js"]` | 部署声明 |
| 17 | `README.md` | 追加本地运行与测试方法（不写任何连接信息或口令取值） | 开发者命令 |

实现时的文件拆分调整（非实质，实现报告已写明）：第 5、6 步另拆出 `src/security.js`（摘要、随机值、常量时间比较）、`src/errors.js`（统一错误响应）、`src/bookingView.js`（预订行 → `Booking` 对象）、`src/lockout.js`（口令暂停计数）；另加 `public/404.html`、`test/integration/helpers.js`、`e2e/layout.js`（手机布局检查）。

## 3. 接口契约

接口契约写在本节（项目还没有系统现状）；实现时以本节为准，实现报告列出与本节的任何差异。所有接口在同一来源下，JSON 编码为 UTF-8；时间一律是办公室本地时间（`Asia/Shanghai`）的字符串。

### 3.1 通用约定

- 日期 `YYYY-MM-DD`，范围 `2000-01-01`～`9999-12-31`；时间 `HH:MM`。
- 每个 `/api/*` 响应在请求没有有效 `mr_device` Cookie 时下发一个（`Set-Cookie: mr_device=<随机 32 位十六进制>; Path=/; HttpOnly; SameSite=Strict; Max-Age=315360000`，经 HTTPS 访问（`X-Forwarded-Proto: https`）时加 `Secure`）。
- 写操作（POST/PUT/DELETE）要求 `Content-Type: application/json`，否则 `415 UNSUPPORTED_MEDIA_TYPE`；请求体上限 16 KB。
- `now` 对象：`{ "date": "2026-12-10", "time": "14:10", "minute": 850 }`。
- 错误响应统一为：

```json
{ "error": { "code": "BOOKING_CONFLICT", "message": "给人看的中文说明", "fields": { "topic": "REQUIRED" }, "conflicts": [], "futureBookings": 2, "retryAfterSeconds": 120 } }
```

  `code`、`message` 必有，其余按错误码出现。`message` 不含内部细节；500 一律为 `INTERNAL`“服务暂时出错，请稍后再试”。

- 预订对象 `Booking`：

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | number | |
| `roomId` | number | |
| `roomName` | string | 会议室当前名称 |
| `date` | string | |
| `start`、`end` | string | `HH:MM` |
| `topic` | string | 会议主题 |
| `booker` | string | 预订人名字 |
| `status` | string | `active` 或 `cancelled` |
| `mine` | boolean | 是否本设备订的（观察点，FR-004） |
| `started` | boolean | 开始时间不晚于 `now`（A-1） |
| `cancellable` | boolean | `mine && !started && status=="active"`（观察点，FR-016） |
| `createdAt` | string | 真实服务器时间（ISO 8601，不受测试时钟影响），用于“刚刚被订下”的提示 |

- 会议室对象 `Room`：`{ "id": 1, "name": "大会议室", "capacity": 20 }`；管理接口额外带 `futureBookings`（number，未来预订条数，A-12）。

### 3.2 接口一览

| 方法与路径 | 请求 | 成功响应 | 错误码 | 指回 |
|---|---|---|---|---|
| `GET /healthz` | — | `200 {"status":"ok"}`（`SELECT 1` 成功） | `503 {"status":"unavailable"}` | 部署声明 |
| `GET /api/schedule?date=` | `date` 可省略，省略为今天 | `200 { date, today, isPast, now, rooms: Room[], bookings: Booking[] }`；`today`=今天日期；`isPast`=`date<today`；`rooms` 为现有会议室，按 `id` 升序（新增先后）；`bookings` 为这些会议室当天的有效预订，按会议室、开始时间排序 | `400 INVALID_DATE` | FR-001～FR-009、FR-028 |
| `GET /api/rooms` | — | `200 { now, serverTime, rooms: Room[], lastBookerName }`；`serverTime` 为真实服务器时间（ISO 8601）；`lastBookerName` 为本设备最近一条预订成功的预订人名字，没有为 `null` | — | FR-010、FR-015、AC16 |
| `POST /api/bookings` | `{ roomId: number, date, start, end, topic, booker }` | `201 { booking: Booking }`（`mine: true`） | 见 3.3 | FR-010～FR-014 |
| `POST /api/bookings/:id/cancel` | `{}` | `200 { booking: Booking }`（`status: "cancelled"`） | `404 BOOKING_NOT_FOUND`；`403 NOT_OWN_DEVICE`；`409 BOOKING_STARTED`；`409 ALREADY_CANCELLED` | FR-016～FR-018、AC7、AC8、AC18 |
| `GET /api/admin/session` | — | `200 { admin: boolean, configured: boolean, locked: boolean, retryAfterSeconds: number }`；`locked` 与 `retryAfterSeconds` 针对本设备（观察点，FR-021） | — | FR-020、FR-021、A-9 |
| `POST /api/admin/session` | `{ password: string }` | `204`，下发 `mr_admin=<随机 64 位十六进制>; Path=/; HttpOnly; SameSite=Strict`（无 Max-Age，经 HTTPS 时加 `Secure`） | `401 WRONG_PASSWORD`（带 `remainingAttempts`）；`429 LOCKED`（带 `retryAfterSeconds`，暂停中即使口令正确也返回）；`503 ADMIN_NOT_CONFIGURED` | FR-019、FR-021、AC23、A-9 |
| `DELETE /api/admin/session` | `{}` | `204`，删除服务端会话并清除 Cookie | — | FR-020、AC22 |
| `GET /api/admin/rooms` | — | `200 { now, rooms: (Room & {futureBookings})[] }` | `401 NOT_ADMIN` | FR-023 |
| `POST /api/admin/rooms` | `{ name: string, capacity: number\|string }` | `201 { room: Room }` | `400 VALIDATION_FAILED`（`fields.name`: `REQUIRED`/`TOO_LONG`；`fields.capacity`: `INVALID_CAPACITY`）；`409 ROOM_NAME_TAKEN`；`401 NOT_ADMIN` | FR-024、FR-025、AC9、AC19 |
| `PUT /api/admin/rooms/:id` | 同上 | `200 { room: Room }` | 同上，另有 `404 ROOM_NOT_FOUND` | FR-024、FR-025 |
| `DELETE /api/admin/rooms/:id` | `{}` | `204` | `409 ROOM_HAS_FUTURE_BOOKINGS`（带 `futureBookings`）；`404 ROOM_NOT_FOUND`；`401 NOT_ADMIN` | FR-026、AC20 |

所有 `/api/admin/rooms*` 先检查管理员会话，不是管理员时返回 `401 NOT_ADMIN`，不读取请求体、不改任何数据（FR-027、AC10）。

### 3.3 `POST /api/bookings` 的判定顺序与错误码

1. 请求体字段缺失或类型不对：`400 VALIDATION_FAILED`。
2. 字段校验，全部字段一起报告：`400 VALIDATION_FAILED`，`fields` 取值：
   - `topic` / `booker`：`REQUIRED`（空或只有空白）、`TOO_LONG`（超过 50 / 20 个字）；
   - `date`：`INVALID_DATE`；
   - `start` / `end`：`INVALID_TIME`（不是 08:00～20:00 之间的整点或半点；`start` 不能是 20:00，`end` 不能是 08:00）；
   - `end`：`END_NOT_AFTER_START`（结束早于或等于开始）。
   `message` 写明缺少或出错的项，例如“还缺少：会议主题、预订人”。
3. 开始的那一格已过去（`date < today`，或 `date == today` 且 `start_min + 30 <= now.minute`）：`400 SLOT_PAST`“这个时段已经过去，不能预订”（FR-011.4、AC13）。
4. 事务内锁会议室行：会议室不存在或已删除：`404 ROOM_NOT_FOUND`“这间会议室已不存在，不能预订”（FR-011.5、A-4）。
5. 同一会议室同一天、`status='active'` 且 `start_min < 新 end_min AND end_min > 新 start_min` 的预订存在：`409 BOOKING_CONFLICT`，`conflicts` 为全部重叠预订（`Booking` 对象，按开始时间排序），`message`“和已有的预订撞了”（FR-012、FR-013、AC5、AC15）。
6. 插入，提交事务，返回 201。

### 3.4 取消的判定顺序

`404 BOOKING_NOT_FOUND` → `403 NOT_OWN_DEVICE`（设备摘要不符，`message`“这条预订不是在本设备上订的，不能在这里取消”）→ `409 ALREADY_CANCELLED`（“这条预订已经取消”）→ `409 BOOKING_STARTED`（“这条预订已经开始，不能取消”）→ 以 `UPDATE … SET status='cancelled', cancelled_at=now() WHERE id=$1 AND status='active'` 更新（受影响行为 0 时按 `ALREADY_CANCELLED` 返回，处理并发重复取消）。

### 3.5 页面地址（前端路由）

| 地址 | 页面 | 参数 |
|---|---|---|
| `/` 或 `/index.html` | 首页日程 | `date`（可选）、`room`（手机视图选中的会议室，可选） |
| `/book.html` | 预订 | `room`、`date`、`start`（均可选；没带时默认第一间会议室、今天、今天第一个未过去的格） |
| `/admin-login.html` | 管理员口令 | — |
| `/admin.html` | 会议室管理 | 不是管理员时跳转 `/admin-login.html`（FR-027） |

## 4. 数据模型

`src/schema.sql`（幂等，启动时执行）：

```sql
CREATE TABLE IF NOT EXISTS rooms (
  id          BIGSERIAL PRIMARY KEY,
  name        TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 20 AND name = btrim(name)),
  capacity    INTEGER     NOT NULL CHECK (capacity BETWEEN 1 AND 999),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS rooms_name_live_uq ON rooms (name) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS bookings (
  id            BIGSERIAL PRIMARY KEY,
  room_id       BIGINT      NOT NULL REFERENCES rooms(id),
  booking_date  DATE        NOT NULL,
  start_min     SMALLINT    NOT NULL CHECK (start_min BETWEEN 480 AND 1170 AND start_min % 30 = 0),
  end_min       SMALLINT    NOT NULL CHECK (end_min BETWEEN 510 AND 1200 AND end_min % 30 = 0),
  topic         TEXT        NOT NULL CHECK (char_length(topic) BETWEEN 1 AND 50),
  booker        TEXT        NOT NULL CHECK (char_length(booker) BETWEEN 1 AND 20),
  device_hash   CHAR(64)    NOT NULL,
  status        TEXT        NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelled_at  TIMESTAMPTZ NULL,
  CHECK (end_min > start_min)
);
CREATE INDEX IF NOT EXISTS bookings_room_day_active ON bookings (room_id, booking_date) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS bookings_device_recent ON bookings (device_hash, created_at DESC);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash  CHAR(64)    PRIMARY KEY,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

- 会议室名称保存去掉前后空白后的值；重名判断即唯一索引（只对现有会议室，A-7）；并发新增同名时由唯一索引报 `23505`，转为 `409 ROOM_NAME_TAKEN`。
- `device_hash`、`token_hash` 都是 SHA-256 十六进制摘要，原值不落库。
- 预订的“现在”比较（已过去、已开始、未来预订）在应用层用请求的 `now` 计算，SQL 中以参数传入，不用数据库的 `now()`，使测试时钟对所有判定一致生效。
- 本次不做数据迁移（新库）；以后改表结构时在 `schema.sql` 追加幂等语句。

## 5. 页面行为要点

页面结构与文案以原型第 1 轮为准（去掉黄色说明条与“待定”标记）；下面只写原型没有表达、实现时必须做到的部分。

- **首页**：先请求 `GET /api/schedule?date=`，用响应里的 `today`、`now` 决定“今天”标记、过去日期说明、已过去的格与“现在”标线；不用设备时钟。“前一天/今天/后一天”与日期选择都改写地址栏 `?date=` 后重新加载数据（FR-009）。宽度 ≤ 640px 时显示手机视图（原型 `styles.css` 的断点），否则显示桌面网格；两种视图用 CSS 切换，同一时刻只有一种可见。会议室很多时桌面网格横向滚动、表头和时间列固定（原型 `many` 状态）。
- **详情与取消**：详情弹窗按 `cancellable`、`mine`、`started` 显示“取消这条预订”或原因（FR-005、FR-017）；确认后调用取消接口，成功后 Toast“已取消，该时段恢复为空着”并重新加载当天数据；收到 `ALREADY_CANCELLED`/`BOOKING_STARTED`/`NOT_OWN_DEVICE` 时在弹窗中显示 `message` 并重新加载。
- **预订页**：先 `GET /api/rooms`，预订人一栏填 `lastBookerName` 并显示“已填入本设备上次用的名字，可以改”（FR-015）；会议室下拉只有现有会议室；开始时间列出 08:00～19:30，结束时间只列出晚于开始的 08:30～20:00 格边界（页面上不会选出结束不晚于开始的组合，服务端仍校验，AC4 以直接请求证明）。提交按钮在请求进行中禁用，防止重复提交。`409 BOOKING_CONFLICT` 时在表单上方 `role="alert"` 列出每条冲突；冲突的 `createdAt` 晚于本页加载时取到的 `serverTime` 时标题写“刚刚被 X 订下了这个时段”（LF-010）。网络或 500 错误时显示“没有预订成功，请重试”，已填内容保留。
- **口令页**：加载时请求 `GET /api/admin/session`：已是管理员直接进入管理页；`locked` 为真时输入框与“进入管理”禁用并显示“连续输错 5 次，请 5 分钟后再试”，到 `retryAfterSeconds` 后自动恢复可用；`configured` 为假时显示“管理员口令还没有设定，请联系网站运维”（A-9）。
- **管理页**：加载时 `GET /api/admin/rooms`，`401` 时跳转口令页；保存与删除收到 `401` 同样跳转（例如在另一个标签页退出了管理）。
- **手机（FR-031、AC12）**：在 375×667 下无整页横向滚动；正文字号不小于 14px，辅助文字不小于 12px（原型里 11px 的“我订的”标记在手机下调为 12px）；按钮与输入框可点区域高不小于 40px、宽不小于 40px（原型 `.btn.sm` 的 34px 在手机下调为 40px）；弹窗宽度不超过视口并可纵向滚动；会议室选择条横向滑动。

### 5.1 关键控件的无障碍角色与可见名称（可测性约定）

| 位置 | 角色 | 可访问名称 |
|---|---|---|
| 首页日期标题 | `heading`（h1） | “12月10日 周四”，看今天时后接“今天” |
| 日期切换 | `link` | “前一天”“今天”“后一天” |
| 日期选择 | `textbox`（`input type=date`） | “选择日期” |
| 过去日期说明 | `status` | “这是过去的日期，只能查看，不能预订。” |
| 桌面网格 | `table` | “{日期标题} 各会议室日程”；列头 `columnheader` 为“{名称} 能坐 N 人” |
| 空着的格（桌面与手机） | `button` | “预订 {会议室名称} {HH:MM}” |
| 已过去的格 | 无交互，文字“已过去” | — |
| 被订的块（桌面与手机） | `button` | “{主题}，{预订人}，{HH:MM}–{HH:MM}”，本设备订的后接“，我订的” |
| 手机会议室选择 | `tablist` / `tab` | “{名称} {N}人”，选中项 `aria-selected=true` |
| 详情弹窗 | `dialog` | 主题；内有 `button`“取消这条预订”或原因文字、`button`“关闭” |
| 取消确认 | `dialog` | “确定取消这条预订？”；`button`“不取消”“确定取消” |
| 预订表单 | `combobox` | “会议室”“开始时间”“结束时间” |
| | `textbox` | “日期”“会议主题”“预订人” |
| | `button` | “确认预订”；链接“取消”回首页 |
| 缺项与撞车提示 | `alert` | 以“还缺少：”或“和已有的预订撞了”/“刚刚被 X 订下了这个时段”开头 |
| 预订成功 | `heading` “预订成功”；`link`“回到日程”“再订一间” | |
| 页脚 | `link` | “会议室管理” |
| 口令页 | `textbox`（`type=password`） | “管理员口令”；`button`“进入管理”；错误/暂停提示为 `alert` |
| 管理页 | `button` | “新增会议室”“退出管理”；`link`“看日程”；每行 `button`“修改 {名称}”“删除 {名称}” |
| 会议室弹窗 | `dialog` “新增会议室”/“修改会议室” | `textbox`“名称”“能坐几个人”；`button`“保存”“取消”；字段错误用 `aria-describedby` 关联 |
| 删除弹窗 | `dialog` “不能删除「{名称}」”（`button`“知道了”）或“删除「{名称}」？”（`button`“不删除”“确定删除”） | |
| Toast | `status` | 操作结果文字 |

另外每个被订的块带 `data-booking-id`，每个空格带 `data-room-id` 与 `data-start`，供端到端用例精确定位（不改变外观）。

## 6. 可测性约定

- **接口契约位置**：本计划第 3、4 节；实现后由第 12 步写入系统现状。
- **观察点**：`GET /api/schedule` 的 `bookings[].mine`、`started`、`cancellable`、`now`、`isPast`（本设备认定与可否取消，FR-004、FR-016）；`GET /api/admin/session` 的 `admin`、`locked`、`retryAfterSeconds`、`configured`（管理员状态与口令暂停，FR-020、FR-021）；`GET /api/admin/rooms` 的 `futureBookings`（FR-026）。这些都是产品本身需要的接口，不另加端点。
- **造数与清理**：一律用公开接口。每个端到端用例用管理员口令新建自己专用的会议室（名称 `e2e-` + 8 位随机十六进制，不超过 20 字），只在这间会议室上预订；结束时取消自己未开始的预订并删除这间会议室（过去和已开始的预订不阻止删除，A-12）。用例之间不共享数据，可并行、可重复执行。预订记录本身不能删除（FR-030），测试环境中会留下已删除会议室的历史记录，这是预期结果。
- **测试时钟（只在 dev、test 开放的造数入口）**：服务端提供了 `AIDH_SECRET_TEST_CLOCK_TOKEN` 时，请求头 `X-Test-Clock-Token: <令牌>` + `X-Test-Now: 2101-03-15T14:10:00+08:00` 使该请求的“现在”为指定时刻（影响已过去、已开始、未来预订、口令暂停的计时）。端到端用例用 Playwright 的 `extraHTTPHeaders` 给整个浏览器上下文加这两个头，页面的所有请求都带上；每个用例选一个互不相同的远期日期，避免与真实时间和其他用例交错。令牌不对或服务端没有配置时请求头被忽略，`now` 为真实时间（用例先断言 `now` 等于指定时刻，防止误判）。
  - **为可测性增加的能力及理由**：AC13（今天 14:10 正在进行的那一格可订）、AC18（已开始的预订不能取消）要求处于特定时刻，AC23 要求等满 5 分钟；端到端用例在一天中任意时刻（包括 20:00 以后）执行，不控制时间就无法稳定验证。只读取请求头、不新增端点；生产环境不提供令牌即完全关闭。令牌比较用常量时间比较，令牌与请求头取值不写日志。
- **测试身份**：端到端与核验需要的值都是依赖声明中的应用机密，平台已按 test 值注入核验与测试环境的检查：管理员口令 `AIDH_SECRET_ADMIN_PASSWORD`、测试时钟令牌 `AIDH_SECRET_TEST_CLOCK_TOKEN`。没有另外的测试账号，部署声明 `testIdentities` 为空数组。
- **访问地址**：端到端用例从 `AIDH_SERVICE_WEB_URL` 取地址；本地开发时没有此变量则用 `http://localhost:8080`。
- **“不同设备”**：每个 Playwright 浏览器上下文有独立的 Cookie，即一台独立的“设备”；“清除浏览器数据”用 `context.clearCookies()` 模拟；“关闭浏览器”用关闭并新建上下文、只带回持久 Cookie（`mr_device`）模拟。
- **端到端用例怎么运行**：`npm ci && npm run test:e2e`（`playwright test`，两个项目：`desktop`（1280×800）与 `mobile`（375×667、`isMobile`、`hasTouch`，用 `tap()` 操作）），只用 Chromium，使用 Pod 预装的浏览器（`PLAYWRIGHT_BROWSERS_PATH`），不下载。

## 7. 怎么证明做对

### 7.1 测试分层

- **单元测试**（`test/unit/`，`node:test`）：`time.js`、`validate.js` 的全部边界：格边界（07:30、08:00、09:15、19:30、20:00、20:30）、14:10 时 13:30/14:00 两格的已过去判定、已开始判定（开始时间等于现在算已开始）、未来预订判定（进行中的不算）、跨时区换算（服务器 UTC、办公室 +08:00 的日期翻转）、字数 50/51、20/21、含表情与汉字的码点计数、只含空白、人数 0/1/999/1000/1.5/-1/"abc"/"12"/空。
- **集成测试**（`test/integration/`，对 dev 环境的 PostgreSQL 真实实例；每次运行建独立 schema `it_<随机>`，结束时删除）：用 `app.inject()` 调用全部接口，时钟由测试注入。覆盖第 3 节每个错误码；20 个并发预订同一会议室同一时段恰好 1 个 201、其余 409 且 `conflicts` 指向成功者，最后数据库中该会议室无重叠的有效预订（AC6）；并发删除会议室与预订（不会出现已删除会议室上的未来预订）；关闭实例后在同一 schema 新建实例验证持久化（AC11）；收集全部日志行断言不含口令、主题、预订人原文（AC24）。
- **端到端用例**（`e2e/`，对测试环境的 `AIDH_SERVICE_WEB_URL`，真实服务与真实数据库）：

| 用例文件 | 验收标准 | 要点 |
|---|---|---|
| `e2e/schedule.spec.js` | AC1、AC2、AC21、FR-003、FR-028 | 首页无需操作即显示今天（标题含“今天”）、自建会议室的名称与“能坐 N 人”、空格与被订块（主题、预订人、起止）；前一天/后一天/选日期后数据与该日一致；过去日期说明；会议室按新增先后排列、修改后位置不变；只有页脚有“会议室管理”，首页没有新增/修改/删除控件 |
| `e2e/booking.spec.js` | AC3、AC4、AC5、AC13、AC14、AC15、AC16、AC17 | 点空格进入预订、提交成功、刷新后显示；缺主题/缺预订人/只填空格的提示；已过去的格无“预订”按钮，直接请求 `SLOT_PAST`、`END_NOT_AFTER_START`、`INVALID_TIME`（09:15、20:30、07:30）均不产生预订（通过 `GET /api/schedule` 核对）；14:10 订 14:00–14:30 成功、13:30–14:00 失败；08:00–20:00 整天成功；撞一条/两条时列出全部；不同会议室同时段都成功；同设备带出上次名字、另一上下文为空；50/51、20/21 字 |
| `e2e/concurrency.spec.js` | AC6 | 两个浏览器上下文填好同一会议室同一时段后同时点“确认预订”：恰好一个成功，另一个页面显示“刚刚被 X 订下了这个时段”且含成功者名字与主题；另用 10 个并发接口请求复核只有一条成功 |
| `e2e/cancel.spec.js` | AC7、AC8、AC18、FR-018 | 本设备取消后格恢复空着、另一设备能订到；另一上下文（及清除 Cookie 后）点开无取消按钮、显示原因，直接请求 403 且预订仍在；14:10 时 14:00 开始的我订的预订不能取消（页面与接口）；重复取消返回已取消 |
| `e2e/admin.spec.js` | AC9、AC10、AC19、AC20、AC22、AC23 | 口令错误提示；新增/修改/删除后首页刷新即按新信息显示；名称空、21 字、重名，人数 0/1000/1.5/-1/非数字不能保存且已填内容保留，1、999、20 字可以；有未来预订不能删并显示条数，取消后可删，删除后首页、管理页不显示、直接请求预订返回 `ROOM_NOT_FOUND`、可以再新增同名会议室（过去的预订记录仍保存由集成测试查库证明）；未登录直接请求增改删 401 且数据不变；同一上下文再次进入不需口令；退出管理后、或新建只带 `mr_device` 的上下文（模拟关闭浏览器）后需要口令且旧会话直接请求 401；连续输错 5 次后禁用、带正确口令直接请求 429，测试时钟推后 5 分钟后输对可进入 |
| `e2e/mobile.spec.js` | AC12 | 只在 `mobile` 项目运行，用 `tap()`：查看（选会议室、切换日期、点开预订）、预订（含缺项与撞车提示）、取消、口令与会议室新增/修改/删除；每个页面与弹窗断言无整页横向滚动（`scrollWidth <= 375`）、关键控件在视口内且不被遮挡（`elementFromPoint` 命中自身）、正文字号 ≥ 14px、其余文字 ≥ 12px、按钮与输入框 ≥ 40×40px |
| `e2e/security.spec.js` | AC24（页面部分）、信任边界 | 主题与预订人填 `<img src=x onerror=…>` 一类文字时原样显示为文字、不执行；所有错误响应的 `message` 不含 SQL、堆栈或英文异常信息；响应带 CSP 等安全头 |

AC11（重启后不丢）与 AC24 的“日志中不出现”无法从公开入口在测试环境触发重启或读取日志，由集成测试证明；核验时可按测试缺口处理，或由核验在测试环境观察服务日志。

### 7.2 开发者命令（写在 `runtime/deployment.json`）

| 类别 | 命令 | 全量运行一次的大致用时 |
|---|---|---|
| 准备 | `npm ci` | 约 30 秒 |
| `staticAnalysis` | `npm run lint`（ESLint，推荐规则 + 浏览器/Node 全局变量） | 约 5 秒 |
| `build` | `npm run build`（`node scripts/check-syntax.mjs`：对 `src`、`public/js`、`test`、`e2e`、`scripts` 下全部 `.js/.mjs` 执行 `node --check`，并确认 `src/schema.sql` 与四个页面存在；无打包步骤，镜像由平台按 `Dockerfile` 构建） | 约 3 秒 |
| `developerTests` | `npm run test:unit`（`node --test "test/unit/**/*.test.js"`） | 约 5 秒 |
| `integrationTests` | `npm run test:integration`（`node --test --test-concurrency=1 "test/integration/**/*.test.js"`；需要 `AIDH_DEP_DB_*`，缺少时直接失败并说明缺哪个变量） | 约 1 分钟 |
| `functionalTests` | `npm ci && npm run test:e2e`（`playwright test`，在全新检出上自己安装依赖） | 约 6～8 分钟（含 `npm ci`） |

本地自测端到端：用 dev 依赖与 dev 机密启动 `node src/server.js`（监听 `PORT`，默认 8080），另开终端运行 `npm run test:e2e`。

部署声明不写 `fullEndToEndCommands`：本交付的端到端用例就是项目的全部用例，已在 `functionalTests` 中执行，重复写会在同一测试环境上跑两遍；以后的交付需要回归时再加。

## 8. 依赖与部署声明

- **`docs/dependencies.json`**（已写出）：
  - 依赖 `db`（PostgreSQL，推荐 `container`：`postgres:16-bookworm`，以镜像自带的 `postgres` 用户 UID/GID 999 运行，持久存储 2 GiB 挂在 `/var/lib/postgresql/data`，数据目录设在子目录 `pgdata`；口令由平台生成 `DB_PASSWORD`）。接入字段 `ADDRESS`（目标，主机名:端口）、`DATABASE`、`USER`、`PASSWORD`（机密）、`SSL_MODE`；dev 与 test 都用真实实例。应用只读 `AIDH_DEP_DB_*`，认证方式只有 `credential`。
  - 探测脚本 `scripts/probes/db-probe.sh`：只用 `bash` 与 `python3` 标准库实现 PostgreSQL 线协议（SCRAM-SHA-256 / MD5 / 明文，`SSL_MODE` 为 `require`/`verify-full` 时先协商 TLS），登录后执行 `SELECT`；连不上写 `reachable:false`，登录被拒写 `authenticated:false`；没有声明约束，`results` 为空；说明只写到标准错误，不含机密。已在本会话用临时的本地 PostgreSQL 验证过：口令正确、口令错误、端口不通、服务器不支持 TLS 四种情况结果符合预期（临时实例与脚本已删除）。
  - 应用机密：`ADMIN_PASSWORD`（dev、test；管理员口令）、`TEST_CLOCK_TOKEN`（dev、test；测试时钟令牌，生产不得提供）。
- **`docs/deployment.json`**（已写出）：一个服务 `web`，构建上下文 `.`、构建文件 `Dockerfile`，端口 8080，健康检查 `/healthz`，对外；`testIdentities` 为空（理由见第 6 节）；错误日志识别规则 `web-error-log`：JSON 日志行字段 `level` 取值为 `error` 或 `fatal` 即报告（消息取 `msg`）。应用只在以下情况写 `error`/`fatal`：未预期的服务端异常（500）、数据库连不上（健康检查失败与请求失败）、启动失败、未捕获异常；口令错误、撞车、校验失败等业务结果写 `info`，不触发规则。
- **`.ai-delivery/features/001-v1/runtime/deployment.json`**（已写出）：开发者命令，见 7.2。
- **服务读取的环境变量**：`AIDH_DEP_DB_ADDRESS`、`AIDH_DEP_DB_DATABASE`、`AIDH_DEP_DB_USER`、`AIDH_DEP_DB_PASSWORD`、`AIDH_DEP_DB_SSL_MODE`、`AIDH_SECRET_ADMIN_PASSWORD`、`AIDH_SECRET_TEST_CLOCK_TOKEN`（可无）、`PORT`（默认 8080）、`OFFICE_TIME_ZONE`（默认 `Asia/Shanghai`）、`LOG_LEVEL`（默认 `info`）。启动日志只写“已连接数据库”“监听端口”，不写任何取值。

## 9. 风险

| 风险 | 证据 | 处理 |
|---|---|---|
| 口令暂停按设备计算（A-6），清掉 Cookie 就成了“新设备”，可以绕过 5 次限制反复猜口令 | 规格 FR-021、A-6 只要求按设备；没有登录就没有更可靠的设备标识 | 按规格实现；在机密说明中要求运维设定 16 位以上的随机口令，网站只在公司内网提供。若要再加全局限制（会让真管理员也被暂停，改变产品行为），需技术负责人另行决定 |
| 管理员会话没有服务端时限，“关闭浏览器前一直有效”（FR-020）；开启“恢复上次会话”的浏览器会保留会话 Cookie | FR-020、R8 | 按规格实现，不加时限；“退出管理”立即在服务端作废 |
| 办公室时区按 `Asia/Shanghai` 推定 | 意图假设第 5 条只说“办公室所在地”；需求为中文，非目标提到飞书、钉钉日历 | 作为编码自定事项写入实现报告；若办公室不在 UTC+8 时区，设置 `OFFICE_TIME_ZONE` 即可，不改代码 |
| 测试时钟令牌若被配置到生产，持有者可以伪造“现在” | 第 6 节 | 机密只声明 dev、test 环境；令牌不对时完全忽略；发布时不提供该机密 |
| 依赖容器以 UID 999 运行、数据目录在挂载点子目录的做法未在平台上实测（待验证假设） | 官方 `postgres` Debian 镜像的 `postgres` 用户为 999:999，支持以该用户直接启动；挂载点属主不是该用户，所以 `PGDATA` 设在子目录 | 第 6 步准备依赖时由平台探测验证；失败时的后备：改为客户提供的 PostgreSQL（接入字段不变，代码不改） |
| 重启不丢（AC11）与日志不含客户内容（AC24）无法从公开入口在测试环境触发或观察 | 平台不给端到端用例重启服务或读日志的入口 | 由集成测试对真实 PostgreSQL 证明；核验可标为测试缺口 |
| 只运行一个副本的前提：口令错误计数在进程内存中 | 部署声明没有副本数；A-8 允许重启丢失 | 多副本时错误计数按副本分别计算，会放宽暂停效果；撞车判断用数据库行锁，不受副本数影响 |
| Pod 的 Node 是 26，镜像用 Node 24 LTS | 本会话 `node -v` 为 v26.13.1 | 只用两版本都支持的稳定 API（`node:test`、`fetch`、`crypto`）；`package.json` 声明 `engines.node >=22` |

规格本身：未发现与意图矛盾、缺少必须规则或做不到的地方。

## 10. 实现中自定、需写进实现报告的事项

时区默认值；设备 Cookie 有效期 10 年；可查看与预订的日期范围 2000-01-01～9999-12-31；口令暂停结束后错误次数清零；口令页暂停结束自动恢复可用；未设定管理员口令时口令页的说明文字；预订页不带参数时的默认会议室、日期与开始时间；“刚刚被 X 订下”的判断方式（冲突预订创建于本页加载之后）；网络与服务出错的提示文字、Toast 文案；手机下“我订的”标记与小按钮尺寸的放大。

## 11. 拆分建议

不拆分。全部为新增，没有已有系统需要兼容；服务端约 10 个接口、前端 4 个页面，按第 2 节顺序可一次完成。

## 12. 需要决定的事项

无。上文的技术做法均不改变已确认的产品行为；需要技术负责人在批准时留意的是第 9 节前两条（按规格实现的已知限制）与“测试时钟”这一为可测性增加的能力（第 6 节）。
