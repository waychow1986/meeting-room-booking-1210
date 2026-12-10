# 测试报告：首页“我今天的预订”（第 9 步独立核验，第 1 轮）

- 测试环境：`AIDH_SERVICE_WEB_URL`（https://cand-d45d01ff0510.eastus2.cloudapp.azure.com，镜像对应候选提交 5c386639）。
- 方式：在 Agent Pod 中用 Playwright 驱动 Chromium，以用户身份在浏览器中操作；每个浏览器上下文是一台独立“设备”。测试数据经公开接口准备（管理员口令建/删会议室、`POST /api/bookings` 预订）；“现在”用系统现状第 9 节的测试时钟请求头（`X-Test-Clock-Token` + `X-Test-Now`）设定，日期取远期（2111 年），会议室名以 `vt` 开头，测完删除。临时脚本放在仓库外（`/tmp/vt`），用完即弃。
- 范围：recheck 第 1 轮、`items` 为空 → 全部条目：意图 AC1～AC7、规格 AC8～AC12、观感检查点 LF-001～LF-010。
- 原型对照：已批准原型第 1 轮各状态截图见 `evidence/prototype/`（桌面 1440、手机 390）。

## 判定条目与预期

| 编号 | 考什么 | 风险 |
|---|---|---|
| AC1 | 两条今天未结束的预订：顶部、日程表之上出现“我今天的预订”，正好两条，会议室/时间段/主题一致 | 高（核心流程） |
| AC2 | 不列：别的设备（同名）、结束=现在、其他日期、已取消；列：已开始未结束（含开始=现在） | 高（数据可见性） |
| AC3 | 没有可列时不显示这块（从未订过、只有已结束/已取消/其他日期） | 中 |
| AC4 | 1280×800 点一条：日程今天、目标格（需横向/纵向滚动）进入可视区，格内是这条 | 高（核心流程） |
| AC5 | 375×667 点一条：页签切到该会议室、时段可见；整块不重叠不截断、可触摸点中 | 高（核心流程） |
| AC6 | 首页取消列出的一条后这块不再列它；唯一一条取消后这块消失 | 高 |
| AC7 | 日程表、日期切换、预订、取消、详情弹窗行为不变 | 中 |
| AC8 | 进行中的带红色“进行中”，未开始的不带 | 中 |
| AC9 | 点一条不打开详情；目标格绿色外框约 2 秒后恢复 | 中 |
| AC10 | ≥5 条先显示 4 条 + “展开其余 N 条”，点后全部；≤4 条无按钮；桌面手机相同 | 中 |
| AC11 | 日程加载失败时不显示这块，只有“日程没有加载出来”“重试” | 中 |
| AC12 | 位于日期栏之上；标题旁“今天日期 · N 条还没结束”；看别的日期时仍显示今天内容并提示，点一条切回今天并定位 | 高（核心流程） |
| LF-001～LF-010 | 规格“观感检查点”逐条，对照原型 | 低～中 |

## 逐条结论

### AC1 两条今天还没结束的预订显示在顶部 — 达标（met）
- 预期：设备 one 在 2111-04-07（测试时钟 10:00）订 vtA甲 13:00–14:00“项目周会”、vtB乙 15:30–16:30“客户电话会”；打开 `/`：日期栏之上出现“我今天的预订”，正好 2 条，按开始时间排：`13:00–14:00 vtA甲… 项目周会`、`15:30–16:30 vtB乙… 客户电话会`；标题旁“4月7日 周二 · 2 条还没结束”。
- 实际：1280×800、1440×900、390×844 三种宽度都与预期一致；块的 y=71 < 日期栏 y=203（桌面）/265（手机）。接口 `myToday` 恰为这两条。
- 证据：`evidence/AC1/home-two-1280.png`、`evidence/AC1/home-two-1440.png`、`evidence/AC1/home-two-390.png`；步骤与页面数据 `evidence/AC2/run-log.json`（`steps[1..3]`、`apiOne`）。

### AC2 哪些列、哪些不列 — 达标（met）
- 准备（2111-04-07，设备 me，预订人“同名人”）：昨天 15:00–16:00；今天 vtA 09:00–09:30（结束=现在）、vtA 09:30–10:00（开始=现在）、vtB 09:00–11:00（进行中）、vtA 11:00–11:30、vtB 11:00–12:00（主题含 `<img …> & "引号"`）、vtA 15:00–16:00（随后取消）、vtC 09:00–10:30（随后管理员删除 vtC）；明天 vtA 10:00–11:00。另一设备 other 以同名“同名人”订今天 vtB 17:00–18:00。09:30 时管理员删除 vtC（204）、把 vtA 改名为“vtA改名…”。
- 预期（现在 = 09:30）：列 4 条，顺序 `09:00–11:00 vtB（进行中）`、`09:30–10:00 vtA改名（进行中）`、`11:00–11:30 vtA改名`、`11:00–12:00 vtB`（同为 11:00 时按会议室在日程表中的顺序 A 先于 B）；不列结束=现在、已取消、明天、昨天、已删会议室上的、别的设备的。
- 实际：页面与接口完全一致（`myToday` id 顺序 143,142,144,145）；`?date=明天` 时 `myToday` 不变；设备 other 的页面与接口只列它自己的“别的设备同名”一条，看不到 me 的条目；接口条目不含设备摘要字段。主题中的 `<img>` 按文字显示，页面中没有 `img[src=x]`，没有弹框。
- 证据：`evidence/AC2/home-me-1440.png`、`evidence/AC2/home-me-1280.png`、`evidence/AC2/home-me-390.png`、`evidence/AC2/block-me-1440.png`、`evidence/AC2/home-other-1440.png`、`evidence/AC2/run-log.json`（`bookings`、`apiMe`、`apiOther`、`apiMeTomorrowParam`、`delRoomC`、`renameA`）。

### AC8 “进行中”标记 — 达标（met）
- 预期：开始≤现在<结束的两条（09:00–11:00、09:30–10:00）带红底白字“进行中”，11:00 开始的两条不带。
- 实际：一致；`.live-tag` 计算样式 背景 rgb(220,38,38)、文字白色、12px（桌面、手机相同）。
- 证据：`evidence/AC2/block-me-1440.png`、`evidence/AC2/home-me-390.png`、`evidence/AC2/run-log.json`（`steps[*].info.liveTagStyle`、`items[*].live`）。

### AC3 没有可列的就不显示 — 达标（met）
- 预期：三台设备（从未订过；只有已结束/已取消/明天的；只有别的设备同名订的）打开 `/`，页面没有“我今天的预订”标题、没有空框，`#myToday` 为空，接口 `myToday: []`。
- 实际：1440 与 390 两种宽度三种情况都是：页面文字中没有“我今天的预订”，容器为空 `<div id="myToday"></div>`，页面顶部直接是日期栏；接口 `myToday` 均为 `[]`。
- 证据：`evidence/AC3/never-booked-1440.png`、`evidence/AC3/never-booked-390.png`、`evidence/AC3/ended-cancelled-otherdate-1440.png`、`evidence/AC3/ended-cancelled-otherdate-390.png`、`evidence/AC3/only-other-device-1440.png`、`evidence/AC3/only-other-device-390.png`、`evidence/AC3/run-log.json`。

### AC11 日程加载失败时不显示这块 — 达标（met）
- 做法：设备订今天 18:00–19:00 一条（应会显示这块）；在测试浏览器内让 `/api/schedule` 返回 500（只拦截本浏览器的请求，模拟加载失败），打开首页；再取消拦截并点“重试”。
- 预期：失败时只有“日程没有加载出来”“重试”，没有这块；重试成功后这块出现、1 条。
- 实际：一致（1440、390）。重试后显示“5月12日 周二 · 1 条还没结束”“18:00–19:00 vtN… 重试后出现”。
- 证据：`evidence/AC11/load-failed-1440.png`、`evidence/AC11/load-failed-390.png`、`evidence/AC11/after-retry-390.png`、`evidence/AC11/run-log.json`。

### AC4 桌面点一条定位到格子（含横向、纵向滚动） — 达标（met）
- 准备：2111-06-09，日程表共约 20 间会议室（表格 `.grid-scroll` 可横向滚动：scrollWidth 1502 > clientWidth 1166）。新建 3 间（排在最右），本设备订最右一间 19:00–20:00“最右列晚上会”、第一间新建会议室 08:30–09:30“早上会”。1280×800 打开 `/`。
- 预期：点“最右列晚上会”后日程仍为今天，表格横向滚动、页面纵向滚动，目标格进入可视区，格内为该预订；再点“早上会”同样定位。
- 实际：点击前目标格在 (1473,1293)，不在视口、不在表格可见区；点击后 800ms 目标格 (1137,596)–(1220,673)，在窗口与表格可见区内，表格 scrollLeft=336，读屏名称“最右列晚上会，跳转者，19:00–20:00，我订的”，h1 仍为“6月9日 周二 今天”。再点“早上会”同样进入可视区。之后点表中那一格打开现有详情弹窗（会议室、时间、预订人“本设备订的”、“取消这条预订”）。
- 证据：`evidence/AC4/before-click-1280.png`、`evidence/AC4/after-click-800ms-1280.png`、`evidence/AC4/after-click-2500ms-1280.png`、`evidence/AC4/after-click-near-1280.png`、`evidence/AC4/table-cell-detail-1280.png`、`evidence/AC4/run-log.json`。
- 另见“观察”第 1 条（页面在会议室很多时整页可横向滚动，跳转会带动整页横向滚动；该横向溢出在没有这块的页面上同样存在）。

### AC9 点一条不开详情、绿色外框约 2 秒 — 达标（met）
- 预期：点击后不弹出详情；目标格出现绿色外框，约 2 秒后恢复。
- 实际：桌面点击后 250ms/800ms 目标格带 `jump-hl`，外框 box-shadow `rgb(22,163,74) 0 0 0 3px`，2.5s 时已移除、box-shadow 为 none；手机时段条目 inset 绿框，2.6s 时消失；全程没有详情弹窗（截图中无弹窗，`dialog` 事件 0 次）。
- 证据：`evidence/AC4/after-click-800ms-1280.png`、`evidence/AC4/after-click-2500ms-1280.png`、`evidence/AC5/m375-after-tap-800ms.png`、`evidence/AC5/m375-after-tap-2600ms.png`、`evidence/AC4/run-log.json`、`evidence/AC5/run-log.json`。

### AC12 位置、标题行、看别的日期时 — 达标（met）
- 预期：块在日期栏之上；标题旁“今天日期 · N 条还没结束”；打开 `/?date=明天` 或过去某天时仍显示今天的条目，标题旁加“你正在看 X，点一条回到今天的日程”，日期栏仍为所看日期；点一条后日程切到今天并按 AC4/AC5 定位。
- 实际（桌面 1280）：`/?date=2111-06-10` 标题行“6月9日 周二 · 2 条还没结束 · 你正在看 6月10日 周三，点一条回到今天的日程”，日期栏 h1“6月10日 周三”；点“最右列晚上会”后 h1“6月9日 周二 今天”、地址 `?date=2111-06-09`、目标格在可视区并闪框，提示句消失；浏览器后退回到 `?date=2111-06-10`。过去日期 `2111-06-01` 相同。手机 375：`/?date=2111-07-15&room=第1间` 显示提示（换行完整），点“第二间下午会”后 h1 为今天、页签切到第 2 间、时段在视口内并闪框。所有页面中块的 y 都小于日期栏。
- 证据：`evidence/AC12/view-tomorrow-1280.png`、`evidence/AC12/view-tomorrow-after-click-1280.png`、`evidence/AC12/view-tomorrow-after-back-1280.png`、`evidence/AC12/view-past-1280.png`、`evidence/AC12/view-past-after-click-1280.png`、`evidence/AC12/view-past-after-back-1280.png`、`evidence/AC12/m375-view-tomorrow.png`、`evidence/AC12/m375-view-tomorrow-after-tap.png`、`evidence/AC4/run-log.json`、`evidence/AC5/run-log.json`。

### AC5 手机点一条：切页签、定位时段；布局可用 — 达标（met）
- 准备：2111-07-14，375×667、触摸（isMobile）。本设备订 5 条：第1间 10:00、第2间 12:00（主题 50 字）、第2间 14:00、第1间 16:00、第3间 19:00（第3间页签在页签条最右，初始 left=2898，不可见）。打开 `/?room=第1间`。
- 预期：点条目后页签切到该会议室并滚到可见，时段进入视口；整块不重叠、不截断、每条可触摸点中。
- 实际：无整页横向滚动（scrollWidth 375 = 视口）；条目宽 322、高 60（50 字主题那条 99，三行完整显示、未截断）；条目两两不重叠；每条中心点 `elementFromPoint` 命中该条目；“展开其余 1 条”宽 322（占满）、高 44。展开后 tap“最后一间晚上会”：第3间页签 `aria-selected=true`，页签条 scrollLeft 2671，页签横向完全可见；地址 `?date=2111-07-14&room=108`；19:00–20:00 时段 (13,415)–(362,477) 在视口内，带绿框。再 tap 50 字那条：页签切到第2间、时段在视口内。390×844 复看同样无横向滚动、不截断。
- 证据：`evidence/AC5/m375-folded.png`、`evidence/AC5/m375-expanded.png`、`evidence/AC5/m375-after-tap-800ms.png`、`evidence/AC5/m375-after-tap-long.png`、`evidence/AC5/m375-tabs-before.png`、`evidence/AC5/m375-tabs-after-tap.png`、`evidence/AC5/m375-tabs-after-tap-scrolled-up.png`、`evidence/AC5/m390-folded.png`、`evidence/AC5/run-log.json`、`evidence/AC5/tab-visibility.json`。

### AC10 超过 4 条折叠 — 达标（met）
- 预期：5 条时显示前 4 条 +“展开其余 1 条”；7 条时“展开其余 3 条”；点后全部、按钮“收起”，再点回 4 条；≤4 条无按钮；标题行 N 为全部条数；刷新后回到折叠（A-3）。
- 实际：手机 5 条：显示 10:00/12:00/14:00/16:00 四条，标题“5 条还没结束”，按钮“展开其余 1 条”（aria-expanded=false）；展开后 5 条、按钮“收起”；刷新后回到 4 条。桌面 1440 7 条：显示前 4 条（按开始时间），“展开其余 3 条”→ 7 条 + “收起”→ 4 条。AC2 场景 4 条时无按钮（`more: null`）。
- 证据：`evidence/AC10/d1440-7-folded.png`、`evidence/AC10/d1440-7-expanded.png`、`evidence/AC10/d1440-7-collapsed-again.png`、`evidence/AC5/m375-folded.png`、`evidence/AC5/m375-expanded.png`、`evidence/AC5/run-log.json`（`desktop7`、刷新后一步）、`evidence/AC2/run-log.json`。

### AC6 首页取消后同步 — 达标（met）
- 预期：在表中取消块中列出的一条后，块不再列它、条数减 1；取消唯一一条后块消失；数据确实已取消。
- 实际（1440 与 390 各一台设备，各 2 条）：从块中点条目跳到表格 → 点表中那一格 → 详情“取消这条预订” → “确定取消”。第一次后块变“1 条还没结束”、只剩另一条；第二次后页面没有“我今天的预订”，`#myToday` 为空。每次取消后接口 `bookings` 不再含该条、`myToday` 相应减少（最后为 `[]`）。
- 证据：`evidence/AC6/d1440-0-before.png`、`evidence/AC6/d1440-1-detail.png`、`evidence/AC6/d1440-1-confirm.png`、`evidence/AC6/d1440-1-after-cancel.png`、`evidence/AC6/d1440-2-after-cancel.png`、`evidence/AC6/m390-0-before.png`、`evidence/AC6/m390-1-after-cancel.png`、`evidence/AC6/m390-2-after-cancel.png`、`evidence/AC6/run-log.json`。

### AC7 现有首页行为不变 — 达标（met）
- 依据：平台在第 8 步已对测试环境执行全量端到端（含首期 `schedule`、`booking`、`concurrency`、`cancel`、`admin`、`security`、`mobile`）与冒烟集并通过（`runtime/independent-test.md`）；本轮另在界面上亲手抽查主路径。
- 亲手抽查：后一天 → `?date=2111-08-12`“8月12日 周三”；前一天两次 → “8月10日 周一”；今天 → “8月11日 周二 今天”；日期选择 2111-08-20 → “8月20日 周四”；预订页（从首页地址进入）填主题、预订人确认 → “预订成功”，回首页这块列出“14:00–15:00 … 页面预订的会”；另一设备订同一时段 → “和已有的预订撞了，没有预订成功”并列出冲突；详情弹窗与取消确认弹窗的文字与流程见 AC6 截图，与原型（复制自现有首页）一致。
- 证据：`evidence/AC7/next-day-1440.png`、`evidence/AC7/prev-day-1440.png`、`evidence/AC7/book-page-1440.png`、`evidence/AC7/after-book-submit-1440.png`、`evidence/AC7/conflict-1440.png`、`evidence/AC7/run-log.json`、`evidence/AC6/run-log.json`（`ac7`）、`evidence/AC6/d1440-1-detail.png`、`evidence/AC6/d1440-1-confirm.png`。

### 观感检查点（对照原型第 1 轮，见 `evidence/prototype/`）

原型与实现的已知差异均已在规格或实现报告“实现中自定的事项”中写明理由：桌面条目卡片最小宽 300px（原型 240px，1440 宽每行 3 张而非 4 张，“进行中”与时间段、会议室在同一行）；“进行中”字号 12px；手机主题完整换行（规格 A-4）。这些不判不达标。

- **LF-001 顶部独立卡片、左侧绿色竖边 — 达标（met）**：桌面与手机都在页面最顶部、日期栏之上；`section.my-today` 左边框 `4px solid rgb(22,163,74)`。证据：`evidence/AC2/home-me-1440.png`、`evidence/AC2/home-me-390.png`、`evidence/LF/desktop-styles.json`、`evidence/prototype/normal-d1440.png`、`evidence/prototype/normal-m390.png`。
- **LF-002 标题行 — 达标（met）**：左侧粗体（700、16px）“我今天的预订”，同行右侧灰色 13px “4月7日 周二 · 4 条还没结束”；手机看明天时副标题换到下一行，不重叠。证据：`evidence/AC2/block-me-1440.png`、`evidence/AC12/m375-view-tomorrow.png`、`evidence/LF/desktop-styles.json`。
- **LF-003 条目卡片 — 达标（met）**：每条为可点卡片，底色 rgb(220,252,231)，与表中“本设备订的”格底色相同；第一行粗体时间段 + 会议室 + 红底白字“进行中”（进行中时），第二行主题。证据：`evidence/AC2/block-me-1440.png`、`evidence/LF/desktop-styles.json`。
- **LF-004 桌面并排/手机整行 — 达标（met）**：桌面每行 3 张，右侧绿色“在表中查看 ›”（rgb(22,163,74)）；50 字主题一行、以“…”结尾（text-overflow: ellipsis），悬停 title 为全文。手机每条整行，右侧只有“›”，50 字主题换 3 行完整显示，条目高 60/99px。证据：`evidence/LF/d1440-long-topic-hover.png`、`evidence/LF/desktop-styles.json`、`evidence/AC5/m375-folded.png`、`evidence/AC5/run-log.json`。
- **LF-005 展开/收起按钮 — 达标（met）**：条目下方“展开其余 N 条”，展开后“收起”；手机按钮宽 322 = 列表宽（占满一行）。证据：`evidence/AC10/d1440-7-folded.png`、`evidence/AC10/d1440-7-expanded.png`、`evidence/AC5/m375-folded.png`、`evidence/AC5/m375-expanded.png`、`evidence/prototype/many-d1440.png`。
- **LF-006 目标格绿色外框后淡去、不弹详情 — 达标（met）**：见 AC9。证据：`evidence/AC4/after-click-800ms-1280.png`、`evidence/AC4/after-click-2500ms-1280.png`、`evidence/AC5/m375-after-tap-800ms.png`、`evidence/AC5/m375-after-tap-2600ms.png`。
- **LF-007 看别的日期时的提示 — 达标（met）**：灰色文字后接“· 你正在看 6月10日 周三，点一条回到今天的日程”，日期栏仍为 6月10日；与原型“在看明天”一致。证据：`evidence/AC12/view-tomorrow-1280.png`、`evidence/prototype/other-d1440.png`。
- **LF-008 没有时顶部直接是日期栏 — 达标（met）**：证据：`evidence/AC3/ended-cancelled-otherdate-1440.png`、`evidence/AC3/never-booked-390.png`、`evidence/prototype/none-d1440.png`。
- **LF-009 加载失败只有现有“⚠️ 日程没有加载出来 · 重试” — 达标（met）**：证据：`evidence/AC11/load-failed-1440.png`、`evidence/AC11/load-failed-390.png`、`evidence/prototype/error-d1440.png`。
- **LF-010 首页其余部分不变 — 达标（met）**：顶栏、日期栏、图例、日程表、详情与取消确认弹窗、页脚的画面与文字与原型（复制自现有首页）一致，见 AC7。证据：`evidence/AC6/d1440-1-detail.png`、`evidence/AC6/d1440-1-confirm.png`、`evidence/AC7/next-day-1440.png`、`evidence/prototype/normal-d1440.png`。

## 未申报的自定事项

无。看到的不在意图/规格里的行为（点一条后焦点移到目标格；看别的日期时点一条用 pushState、浏览器后退回原日期；“展开/收起”后焦点留在按钮上；桌面卡片 300px、“进行中”12px）均已在实现报告“实现中自定的事项”中列出。

## 观察（不判不达标）

1. **会议室很多时整页出现横向滚动，跳转会带动整页横向滚动。** 测试环境当时共有约 20 间会议室（含其他测试遗留的 5 间）。日程中有“已过去”的格子时，桌面 1280/1440 宽整页 `scrollWidth` 大于视口（1446 > 1280、1572 > 1440），超出部分来自表格内“已过去”格子中的读屏文字元素，这块不显示时也一样（`evidence/obs/page-hscroll-no-block-1280.txt`、`evidence/obs/page-hscroll-no-block-1280.png`），属于现有日程表的行为，不是本次新增。本次的“点一条跳到表里”会把这一横向溢出也滚动出来：1440 宽点一条后 `scrollX=132`，日期标题、时间列左侧移出视口约 132px（`evidence/obs/jump-page-hscroll-1440.png`、`evidence/AC6/d1440-1-confirm.png`，`evidence/AC7/run-log.json` 的 `afterJump`）。目标格本身完整可见，AC4 判定不受影响。常见的 6 间左右会议室时表格不需横向滚动，不出现此现象。建议技术负责人关注现有日程表的这一横向溢出。
2. 打开 `/?date=2111-02-30`（格式正确但不存在的日期）时页面显示今天的日程，地址栏仍保留该参数（`evidence/AC7/run-log.json` `invalidDate`）。规格写“沿用现有行为（回到不带参数的首页）”，无法在本环境对比改动前的版本；首期端到端用例已由平台执行通过，此处只记为观察。

## 冒烟的挑选与确认

- 候选：本次端到端用例中桌面主路径文件 `e2e/my-today.spec.js`（列出/不列、没有就不显示、点一条横纵向定位、看别的日期时切回今天、折叠、取消后同步、加载失败、用户内容按文字显示），实现报告记录本机 11 个用例约 4.6 秒，单独运行用时短。命令：`npm ci && npm run test:e2e -- e2e/my-today.spec.js`。
- 更新：实现报告“冒烟用例更新：无”，本次没有有意改变已有功能，现有 SMK-001 不变。
- 去掉：无。

## 汇总

| 编号 | 结论 |
|---|---|
| AC1 | 达标 |
| AC2 | 达标 |
| AC3 | 达标 |
| AC4 | 达标 |
| AC5 | 达标 |
| AC6 | 达标 |
| AC7 | 达标 |
| AC8 | 达标 |
| AC9 | 达标 |
| AC10 | 达标 |
| AC11 | 达标 |
| AC12 | 达标 |
| LF-001～LF-010 | 全部达标 |

不达标 0 条，无法验证 0 条；未申报的自定事项 0 项；观察 2 条。复现步骤见 `evidence/steps.md`；测试数据已清理（`evidence/cleanup.json`，测试前已存在的 5 间会议室未动）。


## 进度

- 已验：AC1～AC12、LF-001～LF-010（全部条目）
- 剩余：无
- 下一步：提交结果信封
