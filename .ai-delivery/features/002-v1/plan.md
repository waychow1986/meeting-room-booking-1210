# 编码计划：首页“我今天的预订”

依据：意图 v2（已确认，Q1 已答）、`spec.md`（FR-001～FR-019、AC1～AC12、LF-001～LF-010、A-1～A-5）、已批准原型 `prototype/`（第 1 轮，提交 0fc93a1）、`.ai-delivery/system-current.md`（以下简称“现状”）与仓库代码。现状中已有的技术栈、约定、命令、测试入口与部署方式全部沿用，本计划只写本次改什么。

## 1. 总体做法（最简单的满足方式）

- **服务端只做一件事**：在现有 `GET /api/schedule` 的响应里增加一个字段 `myToday`（本设备、今天、有效、还没结束、会议室未删除的预订，已排好序）。不新增接口、不改表结构、不改其他接口。
  - 理由：① “今天”“现在”“本设备”都只能由服务端判断（现状第 8 节“时间”“本设备”；设备 Cookie 是 HttpOnly，前端读不到）；② 首页每次取数都调用这个接口（FR-017 的全部触发点：打开/刷新、`?date=` 切换、重试、取消后重新加载都走 `load()`），把数据放在同一个响应里，这块与日程表天然是同一次取数、同一个“现在”，满足“与同一次取数的今天日程一一对应”的不变量和 FR-010/AC11（日程没取到 → 这块也没有）；③ 看别的日期时（FR-008）这块仍要今天的数据，只靠当天 `bookings` 推不出来，必须由服务端另查。
  - 与新开接口相比：少一次请求，也不会出现“日程成功、这块失败”的半成功（A-1 因此自然满足，前端仍对缺字段做兜底，见 3.3）。
- **前端**：首页 `index.html` 在日期栏之上加一个容器；新增纯函数模块 `public/js/myToday.js` 生成这块的 HTML（便于单元测试）；`public/js/index.js` 负责在每次取数后渲染这块、处理“展开/收起”和“点一条跳到表里”。样式追加到 `public/styles.css`，取自原型第 1 轮末尾的“本次新增”部分（去掉原型说明条与“待定”标记）。
- 不改：预订页、会议室管理页、其他接口、`src/schema.sql`、`Dockerfile`、`docs/deployment.json`、`docs/dependencies.json`、`playwright.config.js`、已有测试文件、CI 与部署脚本。

## 2. 接口契约（字段级）

契约位置：本节；实现后由第 12 步写入现状 6.3 节。

### 2.1 `GET /api/schedule?date=`（扩展，向后兼容）

请求不变：`date` 省略或为空时为今天；不合法时 `400 INVALID_DATE`（不变）。设备认定不变：按请求的 `mr_device` Cookie 摘要；没有合法 Cookie 时照旧下发新 Cookie，此时 `myToday` 必为 `[]`。

成功响应 `200`：原有字段 `date`、`today`、`isPast`、`now`、`rooms`、`bookings` 的取值与排序完全不变，**新增**：

| 字段 | 类型 | 含义 |
|---|---|---|
| `myToday` | `Booking[]` | 同时满足以下全部条件的预订（FR-001）：`device_hash` = 本请求的设备摘要；`booking_date` = `today`（办公室时区的今天，**与请求的 `date` 无关**，FR-008）；`status = 'active'`；`end_min > now.minute`（结束时间晚于“现在”，等于算已结束）；所在会议室 `deleted_at IS NULL`。排序：`start_min` 升序，相同时 `room_id` 升序（= 日程表中会议室的顺序，`rooms` 按 `id` 升序；FR-004）。不设条数上限（FR-006）。没有时为 `[]`。 |

`myToday` 每项是现有 `Booking` 对象（现状 6.2，由 `toBooking` 生成，字段不增不减）。这块用到的字段：

| 字段 | 用途 |
|---|---|
| `id` | 跳转时在日程表中找到对应的格（桌面 `.bk-card[data-booking-id]`，手机 `.slot[data-booking-id]`） |
| `roomId` | 手机跳转时切换到的会议室；同一会议室排序 |
| `roomName` | 会议室**当前**名称（SQL 联 `rooms.name`，FR-002） |
| `start`、`end` | `HH:MM`，显示为 `开始–结束` |
| `topic` | 主题，按文字显示 |
| `started` | 开始时间不晚于“现在”。因 `myToday` 中的预订结束时间都晚于“现在”，`started === true` 即“进行中”（FR-003、AC8；开始时间等于“现在”也算） |

其余字段（`booker`、`mine`（恒为 `true`）、`cancellable`、`status`、`date`、`createdAt`）照常返回，这块不使用。不返回 `device_hash`（与现有 `Booking` 一致）。

SQL（与现有 `bookings` 查询并行执行，放进同一个 `Promise.all`）：

```sql
SELECT ${BOOKING_COLUMNS} FROM bookings b JOIN rooms r ON r.id = b.room_id
WHERE b.device_hash = $1 AND b.booking_date = $2 AND b.status = 'active'
  AND b.end_min > $3 AND r.deleted_at IS NULL
ORDER BY b.start_min, b.room_id
-- $1 = request.deviceHash, $2 = request.now.office.date, $3 = request.now.office.minute
```

- “现在”来自 `request.now.office`（含测试时钟，现状第 9 节），与同一响应的 `now`、`today` 一致。
- 索引：沿用 `bookings_device_recent (device_hash, created_at DESC)` 按设备过滤，单设备单日条目最多几十条，不新增索引。
- 错误码：无新增。数据库出错时照旧 `500 INTERNAL`（整个响应失败，前端显示现有“重试”，FR-010）。
- 日志：不新增日志；请求日志仍只记方法与不含查询串的路径（现状第 8 节“日志”），不记主题、预订人、设备 Cookie。

### 2.2 数据模型

不变。不新增表、字段、索引；`src/schema.sql` 不改。

### 2.3 前端与服务端之间的其他约定

- 首页地址参数沿用 `date`、`room`（现状 3.2），不新增参数。
- “点一条”在看别的日期时，地址改为 `/?date=<today>`（手机另加 `&room=<roomId>`），见 3.4。

## 3. 前端设计

### 3.1 页面结构（`public/index.html`）

在 `<main class="wrap">` 内、`.datebar` 之前加一个空容器 `<div id="myToday"></div>`（FR-007、LF-001）。没有可列条目、正在加载、加载失败时容器为空（`innerHTML = ''`），页面上没有标题、空框或任何占位（FR-009、FR-010、AC3、AC11、LF-008、LF-009）。

有条目时容器内容（由 `myToday.js` 生成，结构取自原型第 1 轮）：

```html
<section class="my-today" aria-labelledby="mtTitle">
  <div class="mt-head">
    <h2 id="mtTitle">我今天的预订</h2>
    <span class="mt-sub">12月10日 周四 · 3 条还没结束[ · 你正在看 12月11日 周五，点一条回到今天的日程]</span>
  </div>
  <ul class="mt-list">
    <li [hidden]>
      <button type="button" class="mt-item" data-jump-id="{id}"
              aria-label="{roomName} {start}–{end} {topic}[ 进行中]，在日程表中查看"
              title="{topic}">
        <span class="mt-main">
          <span class="mt-line"><span class="mt-time">{start}–{end}</span><span class="mt-room">{roomName}</span>[<span class="live-tag">进行中</span>]</span>
          <span class="mt-topic">{topic}</span>
        </span>
        <span class="mt-go" aria-hidden="true">在表中查看 ›</span><span class="mt-chev" aria-hidden="true">›</span>
      </button>
    </li>
    …
  </ul>
  [<div class="mt-more"><button type="button" class="btn sm" data-mt-toggle aria-expanded="false">展开其余 N 条</button></div>]
</section>
```

- 标题旁文字（FR-005、FR-008、LF-002、LF-007）：`dateLabel(today) + ' · ' + 总条数 + ' 条还没结束'`；`date !== today` 时再接 `' · 你正在看 ' + dateLabel(date) + '，点一条回到今天的日程'`。`dateLabel` 用 `common.js` 现有函数（与日期栏同一写法）。
- 每条（FR-002、FR-003、LF-003、LF-004）：所有用户内容（`roomName`、`topic`）经 `esc()` 转义后插入（现状第 8 节“前端安全”）。原型里 `<button>` 内用了 `<div>`，这里改为 `<span>` + CSS `display:block`（按钮内只允许短语内容），观感不变。
- 折叠（FR-006、AC10、LF-005、A-3）：总数 > 4 时第 5 条起的 `<li>` 带 `hidden`，下方按钮“展开其余 N 条”（N = 总数 − 4，`aria-expanded="false"`）；展开后全部显示、按钮为“收起”（`aria-expanded="true"`）。≤ 4 条时没有按钮。展开状态只存在内存变量里，每次 `load()` 成功后重置为折叠。
- 无障碍：区域角色 `region`，可见名称“我今天的预订”（`<section aria-labelledby>`）；每条是原生 `<button>`，可用键盘聚焦、Enter/空格点按；读屏名称见上（与日程表格子的名称“主题，预订人，时间，我订的”不同，不会与现有用例中的定位冲突）。

### 3.2 新模块 `public/js/myToday.js`（纯函数，可在 Node 中单元测试）

```js
export const MT_FOLD = 4;
/** 返回这块的 HTML；items 为空或不是数组时返回 ''。 */
export function myTodayHtml({ today, date, items, expanded }) { … }
```

只依赖 `common.js` 的 `esc`、`dateLabel`（二者不访问 `document`，Node 中可直接导入）。

### 3.3 `public/js/index.js` 的改动

1. **取数与渲染**
   - `const reqDate` 改为可变的 `let viewDate`（初值同现在：地址参数 `date`，不合法视为空）；`load()` 用它取数，其余判定不变（不合法日期 400 时 `location.replace('/')` 不变）。
   - `load()` 开始时清空 `#myToday`（加载中不显示旧内容）；成功后 `expanded = false`，调用 `renderMyToday()`：`$('myToday').innerHTML = myTodayHtml({ today: data.today, date: data.date, items: Array.isArray(data.myToday) ? data.myToday : [], expanded })`。缺字段或不是数组按空处理，即不显示（A-1）。
   - `showError()` 同时清空 `#myToday`（FR-010、AC11）。
   - 加一个递增的请求序号，`load()` 只采用最后一次发出的请求的结果，避免连续点击时旧响应覆盖新响应。
   - 现有触发点全部经过 `load()`，因此打开/刷新、`?date=` 切换（整页跳转）、重试、取消成功与取消失败后的重新加载都会重新列出（FR-017、FR-018、AC6）。不加定时刷新（意图 nonGoals 第 4 条）。
2. **展开/收起**：在 `#myToday` 上委托点击；`[data-mt-toggle]` → 切换 `expanded` 并 `renderMyToday()`，之后把焦点放回该按钮。
3. **点一条 `[data-jump-id]` → `jumpTo(id)`**（FR-011～FR-016）：
   1. 若 `data.date !== data.today`（正在看别的日期，FR-012）：`history.pushState(null, '', '/?date=' + data.today)`，`viewDate = data.today`，`await load()`（与点“今天”后显示的日程相同，并按 FR-017 重新列出这块）。新增 `popstate` 监听：`location.reload()`，使浏览器“后退”回到原来日期的首页（pushState 后的地址与内容保持一致）。
   2. 在 `data.bookings` 里找 `id`；找不到（别处已取消、会议室已删除等）就到此为止：显示今天、不滚动、不闪框、不提示（A-2）。
   3. 判断当前布局：`matchMedia('(max-width: 640px)').matches`（与 `styles.css` 现有断点一致）。
      - **桌面**：目标为 `.desktop-view .bk-card[data-booking-id="id"]`（跨多格的预订只有一个按钮，位于合并后的那一格，FR-013）。
      - **手机**：`curRoom = b.roomId`；`history.replaceState(null, '', '/?date=' + data.date + '&room=' + curRoom)`；`render()`——与用户点页签的处理完全相同（FR-016）；页签 `[data-pick-room="roomId"]` `scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'auto' })`；目标为 `.mobile-view .slot[data-booking-id="id"]`（FR-014）。
   4. 目标 `scrollIntoView({ block: 'center', inline: 'center', behavior })`：一次调用同时滚动表格的横向滚动容器 `.grid-scroll` 与整页的纵向滚动（AC4 要求的横向、纵向两种情况）。`behavior` 为 `smooth`，用户设置了“减少动态效果”（`prefers-reduced-motion: reduce`）时为 `auto`。
   5. 目标 `focus({ preventScroll: true })`（键盘用户随后按 Enter 即可打开详情；不自动打开详情，FR-011、AC9）。
   6. 闪框（FR-015、AC9、LF-006）：给目标加类 `jump-hl`（先移除并强制重排，以便连续点击时重新播放），2.1 秒后移除；CSS 动画 2 秒淡去。
   - 页面开着期间该条已结束（未刷新）：仍按上面流程跳到它的格（该格按现有规则显示为已结束样式），符合规格 US-002 第 5 条。

### 3.4 样式（`public/styles.css` 末尾追加）

复制原型 `prototype/styles.css` 中“本次新增：我今天的预订”“跳转后高亮目标格”两段及其 `@media (max-width: 640px)` 部分，选择器沿用（`.my-today`、`.mt-*`、`.live-tag`、`.jump-hl`），不带原型说明条与 `.tbd`。在原型基础上只做以下调整，均为满足规格或已有的手机布局检查：

| 调整 | 理由 |
|---|---|
| 手机上 `.mt-topic` 不再限制两行：`white-space: normal; overflow-wrap: anywhere;`，去掉 `-webkit-line-clamp` | 规格 A-4（主题最长 50 字，完整显示，不截断，AC5） |
| `.live-tag` 字号 11px → 12px | 现有手机布局检查 `e2e/layout.js` 要求文字不小于 12px（AC5“不被截断、能看清”沿用首期口径）；观感差别可忽略 |
| `.mt-line`、`.mt-topic` 设 `display: block` | 3.1 中把 `<div>` 换成 `<span>` |
| 手机上“展开其余 N 条/收起”按钮占满一行、最小高度 44px，条目最小高度 52px（原型已有） | LF-005；布局检查要求可点控件不小于 40×40 |
| 桌面条目卡片最小宽度 240px → 300px（实现中补充） | 实现后截图发现 240px 时“进行中”标记被挤到单独一行，第一行不再是“时间段 会议室 进行中”（LF-003）；300px 时 1280/1366 宽每行 3 张，第一行完整 |

现有样式一律不改（LF-010）。

## 4. 改哪些文件，按什么顺序

按测试先行（先写会失败的测试，再实现）分四步，每步结束时 `npm run lint`、`npm run build` 与该步的测试通过。

| 顺序 | 文件 | 改动 | 对应 |
|---|---|---|---|
| 1 | `test/integration/my-today.test.js`（新） | 先写 5.2 的集成用例（此时失败） | FR-001、FR-004、FR-008、FR-017、AC1、AC2、AC3 |
| 2 | `src/routes/schedule.js` | 按 2.1 增加 `myToday` 查询与字段 | 同上 |
| 3 | `test/unit/myToday.test.js`（新） | 先写 5.1 的单元用例（此时失败） | FR-002、FR-003、FR-005、FR-006、FR-008、FR-009 |
| 4 | `public/js/myToday.js`（新） | 3.2 的纯函数 | 同上 |
| 5 | `public/index.html` | 日期栏之前加 `<div id="myToday"></div>` | FR-007 |
| 6 | `public/styles.css` | 末尾追加 3.4 的样式 | LF-001～LF-006 |
| 7 | `e2e/my-today.spec.js`、`e2e/my-today.mobile.spec.js`（新） | 先写 5.3 的端到端用例 | AC1～AC12 |
| 8 | `public/js/index.js` | 3.3 的改动 | FR-010～FR-018 |
| 9 | `.ai-delivery/features/002-v1/reports/implementation.md` | 实现报告（含规格第 79 行要求列出的自定辅助显示与操作） | — |

`.ai-delivery/features/002-v1/runtime/deployment.json`（开发者命令）由本计划写出，见第 6 节。

不改的文件：`src/` 其余文件、`public/` 其余页面与脚本、`src/schema.sql`、`Dockerfile`、`.dockerignore`、`docs/deployment.json`、`docs/dependencies.json`、`scripts/`、`playwright.config.js`、`eslint.config.js`、全部已有测试文件（`test/**`、`e2e/**` 现有文件一律不改，AC7 以它们原样通过为证据）。`scripts/check-syntax.mjs` 自动遍历 `public/js` 下的全部 `.js`，新模块无需登记。

## 5. 怎么证明做对

### 5.1 单元测试 `test/unit/myToday.test.js`（`developerTests`）

对 `myTodayHtml()`：
- `items` 为 `[]`、`undefined`、非数组 → 返回 `''`（FR-009、A-1）。
- 2 条：含 `<section … aria-labelledby="mtTitle">`、标题“我今天的预订”、`3月15日 周四 · 2 条还没结束`；两条按给定顺序出现，含 `HH:MM–HH:MM`、会议室名、主题；`data-jump-id` 正确；没有“展开”按钮（FR-002、FR-005、AC1）。
- `started: true` 的条目带 `live-tag` “进行中”，读屏名称含“进行中”；`false` 的不带（FR-003、AC8）。
- `date !== today` → 含“你正在看 X，点一条回到今天的日程”；`date === today` → 不含（FR-008、AC12）。
- 5 条、`expanded: false` → 第 5 条的 `<li>` 带 `hidden`，按钮文字“展开其余 1 条”、`aria-expanded="false"`，总数仍写“5 条还没结束”；`expanded: true` → 无 `hidden`，按钮“收起”、`aria-expanded="true"`；正好 4 条 → 无按钮（FR-006、AC10）。
- 主题、会议室名含 `<img src=x onerror=…>`、引号、`&` → 输出中只有转义后的文字（安全要求）。

### 5.2 集成测试 `test/integration/my-today.test.js`（`integrationTests`，真实 PostgreSQL）

沿用 `test/integration/helpers.js` 的 `setup`/`device`/`makeRoom`/`bookingBody`/`ctx.setNow`（每个文件独立 schema）。时钟从当天早上开始，先订后把“现在”往后拨：
- **列出与排序**（AC1、FR-004）：设备 me 在会议室 A、B 订今天 3 条，其中两条开始时间相同、分属 B（id 大）与 A → `myToday` 按开始时间、再按会议室 id 排；字段 `roomName`、`start`、`end`、`topic` 与所订一致。
- **不列出的**（AC2、FR-001）：另一设备同名预订人订的今天的预订；me 的明天的预订；me 已取消的今天的预订；me 的今天、结束时间**等于**“现在”的预订 → 都不在 `myToday` 中。
- **进行中**（AC2、AC8）：开始时间**等于**“现在”的、以及已开始未结束的 → 在列，`started: true`；未开始的 `started: false`。
- **会议室已删除**（意图假设第 4 条）：会议室只有进行中的预订时管理员可删除（现状 6.3 “未来预订”不含进行中）→ 删除后该条不在 `myToday`。
- **改名**（FR-002）：管理员改会议室名后 `roomName` 为新名。
- **与查看日期无关**（FR-008）：`?date=明天`、`?date=昨天` 时 `myToday` 与不带参数时相同，`date` 字段为所请求日期。
- **没有**（AC3）：新设备（没有 Cookie）→ `myToday: []`。
- **原有字段不变**（AC7）：同一响应的 `bookings`、`rooms` 与改动前的断言一致（已有 `schedule.test.js` 原样通过即为证据）。
- **日志**（安全要求）：上述请求期间收集的日志中不出现主题、预订人与设备 Cookie 值。

### 5.3 端到端用例（`functionalTests`，对测试环境）

新增两个文件；沿用 `e2e/helpers.js`（`newDevice`、`createRoom`、`apiBook`、`dateLabel`、`clockHeaders`）与 `e2e/layout.js`（`checkLayout`），不改它们。每个用例用远期测试时钟日期（2107 年起，与已有用例的日期不同）、自建会议室并在 `finally` 中清理；每个浏览器上下文是一台独立设备，这块按设备隔离，用例之间互不影响，可并行、可重复执行。

`e2e/my-today.spec.js`（`desktop` 项目，1280×800）：

| 用例 | 步骤与断言 | 覆盖 |
|---|---|---|
| 列出、标记与不列出的 | 时钟 T0（如 09:00）在本设备订：09:00–09:30、09:30–10:00、11:00–12:00、14:00–15:00、一条明天的、一条随后取消的；另一设备（`apiClient`）以同名预订人订今天一条。用 `context.setExtraHTTPHeaders(clockHeaders(T1=09:30))` 把“现在”拨到 09:30，打开 `/`：区域 `getByRole('region', { name: '我今天的预订' })` 可见，且在日期栏之上（比较 `boundingBox().y`）；列出正好 3 条（09:30–10:00 带“进行中”、11:00–12:00、14:00–15:00，按开始时间），每条显示会议室名、时间段、主题；标题行“{今天} · 3 条还没结束”；09:00–09:30（结束=现在）、取消的、明天的、另一设备的都不在 | AC1、AC2、AC8、AC12（标题行）、LF-002、LF-003 |
| 没有就不显示 | 新设备打开 `/`：区域数为 0，页面上没有“我今天的预订”文字；只有已结束/已取消/其他日期预订的设备同样为 0 | AC3、LF-008 |
| 跳转：纵向 + 横向 | 自建 9 间会议室（保证日程表有 > 8 列、`.grid.many` 出现横向滚动），本设备在最后建的那间（最右列）订今天 19:00–20:00；打开 `/`，先断言目标格不在视口内、`.grid-scroll` 的 `scrollWidth > clientWidth`；点这条 → 目标格 `toBeInViewport()`，目标格读屏名称是这条预订；没有打开对话框；目标格带 `jump-hl` 类，约 2 秒后不再带 | AC4、AC9、FR-013、FR-015、LF-006 |
| 看别的日期时点一条 | 打开 `/?date=明天`：区域可见，内容为今天的预订，标题行含“你正在看 {明天}，点一条回到今天的日程”，日期栏仍是明天；点一条 → 一级标题变为“{今天} 今天”、地址 `date=今天`、目标格在视口内并闪框；浏览器后退回到明天的首页 | AC12、FR-008、FR-012 |
| 折叠 | 本设备订今天 5 条 → 只显示 4 条，有“展开其余 1 条”；点后显示 5 条，按钮变“收起”；再点回到 4 条 | AC10、LF-005 |
| 取消后同步 | 本设备订今天 2 条；在日程表点其中一条 → 详情 → 取消这条预订 → 确定取消 → 这块只剩 1 条、标题行“1 条还没结束”；再取消剩下那条 → 区域消失 | AC6、FR-018 |
| 加载失败 | 用 Playwright `page.route('**/api/schedule**', r => r.fulfill({ status: 500 }))` 让首页取数失败（只在测试浏览器内拦截，不加产品端点）：只有“日程没有加载出来”与“重试”，区域数为 0；`unroute` 后点“重试” → 区域出现 | AC11、FR-010、LF-009 |
| 用户内容按文字显示 | 主题为 `<img src=x onerror=alert(1)>` 的今天预订：条目中照字面显示，页面没有 `img[src="x"]`，没有弹框 | 安全要求 |

`e2e/my-today.mobile.spec.js`（文件名匹配现有 `mobile` 项目的 `testMatch: /mobile\.spec\.js/`，桌面项目自动忽略，`playwright.config.js` 不改；375×667、触摸）：

| 用例 | 步骤与断言 | 覆盖 |
|---|---|---|
| 手机跳转 | 自建 3 间会议室，本设备在第 3 间订今天 19:00–20:00，另在第 1 间订一条；打开 `/?room={第 1 间}`；`checkLayout(page, '首页：我今天的预订')`（无整页横向滚动、可点控件 ≥ 40×40、文字 ≥ 12px、不被遮挡、不截断）；`tap()` 19:00 那条 → 第 3 间的页签 `aria-selected="true"` 且在视口内，地址含 `room={第 3 间}`，该时段 `toBeInViewport()` 并带 `jump-hl`；没有对话框 | AC5、AC9、FR-014、FR-016 |
| 手机：很多、很长 | 本设备订今天 5 条，其中一条主题 50 字 → 4 条 + “展开其余 1 条”；`checkLayout`；展开后再 `checkLayout`；50 字主题完整可见（不截断） | AC5、AC10、A-4、LF-004、LF-005 |
| 手机：看明天时点一条 | `/?date=明天` 点一条 → 日程为今天、页签切到该会议室、该时段在视口内 | AC5、AC12 |

AC7（现有行为不变）：`functionalTests` 运行项目全部端到端用例（首期 7 个文件原样）+ 新增两个文件；`developerTests`、`integrationTests` 同样运行全部已有用例。

### 5.4 可测性约定（沿用现状第 9 节，不新增专用端点）

- 接口契约位置：本计划第 2 节（第 12 步写入现状 6.3）。
- 关键控件的角色与可见名称：区域 `region`“我今天的预订”；条目 `button`，名称“{会议室} {开始}–{结束} {主题}[ 进行中]，在日程表中查看”；折叠按钮 `button`“展开其余 N 条”/“收起”（`aria-expanded`）；跳转目标沿用现有：桌面格 `button`“{主题}，{预订人}，{开始}–{结束}，我订的”，手机时段 `button`（`role="button"` 的 `.slot`）同名，页签 `tab`“{会议室} {N}人”（`aria-selected`）。
- 公开观察点（产品有意改变的状态）：① 接口 `GET /api/schedule` 的 `myToday` 数组（取值见 2.1）；② 页面上区域是否存在、标题行文字；③ 跳转目标是否带类 `jump-hl`（加上 → 约 2.1 秒后移除）；④ 地址栏 `date`、`room` 参数；⑤ 页签 `aria-selected`；⑥ 折叠按钮 `aria-expanded`。
- 造数与清理：用应用公开接口——管理员接口建/删会议室（`createRoom`/`cleanup`），`POST /api/bookings` 预订，`POST /api/bookings/:id/cancel` 取消。需要特定“现在”（进行中、刚好结束）时用现有测试时钟请求头（只在 dev、test 环境配置令牌，现状第 9 节）；不新增造数入口。
- 测试身份：沿用现状——没有测试账号，`docs/deployment.json` 的 `testIdentities` 保持为空；端到端用例使用依赖声明中的应用机密 `ADMIN_PASSWORD`、`TEST_CLOCK_TOKEN`（平台按 `test` 值注入为 `AIDH_SECRET_*`）。本次不新增任何测试身份。
- 端到端怎么运行：`npm ci && npm run test:e2e`（`playwright test`，地址取 `AIDH_SERVICE_WEB_URL`，本地默认 `http://localhost:8080`）。本地自测：`npm start`（需 `AIDH_DEP_DB_*`、`AIDH_SECRET_ADMIN_PASSWORD`、`AIDH_SECRET_TEST_CLOCK_TOKEN`）后另开终端运行同一命令。

## 6. 开发者命令（`.ai-delivery/features/002-v1/runtime/deployment.json`）

与首期相同的命令（现状第 4 节），新增用例由现有命令的通配自动纳入：

| 类别 | 命令 | 全量运行一次的大致用时 |
|---|---|---|
| `developerSetupCommands` | `npm ci` | 约 30 秒 |
| `staticAnalysis` | `npm run lint` | 约 2 秒 |
| `build` | `npm run build` | 约 2 秒 |
| `developerTests`（单元） | `npm run test:unit` | 约 5 秒 |
| `integrationTests`（集成，dev 实例真实 PostgreSQL） | `npm run test:integration` | 约 1 分钟 |
| `functionalTests`（端到端，对测试环境） | `npm ci && npm run test:e2e` | 约 6～8 分钟（含 `npm ci`；用例本身约 1 分钟） |

`docs/deployment.json` 不写 `fullEndToEndCommands`（沿用首期决定）：`functionalTests` 已运行项目全部端到端用例，再写会在同一测试环境重复运行一遍。

## 7. 依赖与部署声明

- **依赖声明 `docs/dependencies.json`：不改。** 本次没有新的外部依赖；仍只依赖 `db`（PostgreSQL，探测脚本 `scripts/probes/db-probe.sh` 不变），应用机密 `ADMIN_PASSWORD`、`TEST_CLOCK_TOKEN` 不变。`db` 的推荐理由中“项目还没有系统现状”一句已过时（现状 11 节已记录），不属本次范围，不改。
- **部署声明 `docs/deployment.json`：不改。** 仍是单服务 `web`（`Dockerfile`、端口 8080、`/healthz`、对外）；`testIdentities` 仍为空（理由见 5.4）；`operations.errorLogRules` 的 `web-error-log`（`level` 为 `error`/`fatal`）照旧覆盖本次代码——本次不新增日志写法：新查询出错时走现有统一错误处理，记 `level: "error"`、`msg: "request failed"`，已被该规则识别。
- 镜像：`Dockerfile` 只复制 `src/` 与 `public/`，新文件 `public/js/myToday.js` 自动包含；不改。
- 不改表结构，部署时无需迁移；新旧版本的接口向后兼容（只增字段），回滚即回到旧镜像。

## 8. 风险

| 风险 | 影响 | 对策 |
|---|---|---|
| 新增条目与日程格的读屏名称相近，使已有端到端用例的定位出现“匹配到多个元素” | AC7 回归失败 | 条目名称以“{会议室} {时间}”开头、以“在日程表中查看”结尾，与格子名称“{主题}，{预订人}，{时间}，我订的”不同；已检查现有用例中按名称找按钮的地方都是 `exact: true` 或不会与条目重名的正则（如 `cancel.spec.js` 的 `/^规划评审，/`）。实现后全量运行已有用例确认 |
| 平滑滚动尚未结束时断言“在视口内”导致用例不稳定 | 端到端偶发失败 | 断言用会自动重试的 `toBeInViewport()`；手机页签用即时滚动（`behavior: 'auto'`），只有目标格平滑滚动，避免两段平滑滚动互相打断 |
| 测试环境中会议室数量不定，横向滚动场景不一定出现 | AC4 横向部分没被真正验证 | 用例自建 9 间会议室使 `.grid.many`（最小宽 1500px）生效，并先断言 `.grid-scroll` 确实可横向滚动、目标格初始不在视口内 |
| 手机布局检查（`e2e/layout.js`）对新块的要求（≥ 12px 文字、≥ 40px 控件、不截断） | AC5 失败 | 3.4 的样式调整；手机用例对有条目、展开后两种状态都调用 `checkLayout` |
| 看别的日期时点一条用 `pushState` 原地切到今天 | 浏览器“后退”时地址与内容不一致 | `popstate` 时 `location.reload()`；端到端用例覆盖后退 |
| `GET /api/schedule` 每次多一条按设备的查询 | 响应稍慢 | 有设备索引、数据量很小；无质量目标约束（规格“性能”无要求） |

规格检查：未发现与意图矛盾、缺少必须规则或做不到的地方。唯一与原型不同之处（手机主题完整显示而非两行）是规格 A-4 的明确规定，按规格做。

## 9. 自行决定的技术事项（不改变已确认的产品行为）

1. 扩展 `GET /api/schedule` 而不新开接口（理由见第 1 节）。
2. 看别的日期时点一条：在页面内取今天的数据并 `pushState('/?date=今天')`，而不是整页跳转后再定位——不需要新增地址参数，也不需要页面加载后读取“待定位的预订”；与点“今天”后的日程相同（FR-012），后退可回到原日期。
3. 桌面/手机按 `matchMedia('(max-width: 640px)')` 判断，与现有样式断点同一来源；桌面跳转不改 `curRoom` 与地址，手机跳转与点页签的处理完全相同（FR-016）。
4. 跳转后把焦点移到目标格（不滚动地聚焦），便于键盘用户接着按 Enter 打开详情；不自动打开详情（FR-011）。
5. 用户设置“减少动态效果”时不做平滑滚动；闪框动画保留（2 秒，规格要求的反馈）。
6. `.live-tag` 字号 12px（原型 11px），满足已有手机布局检查的最小字号。
7. 新增端到端用例放在新文件中，不修改已有测试文件；手机用例用 `*.mobile.spec.js` 命名以落入现有 `mobile` 项目。

## 10. 拆分建议

不需要拆分：改动集中在一个接口字段和首页一个区域，一次交付可以完成。

## 11. 需要决定的事项

无。意图 Q1 与原型待定规则 R1～R5 已由人回答并写入规格；本计划没有改变产品行为、体验要求或范围的问题。
