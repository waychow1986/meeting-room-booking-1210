# 会议室预订 · 第一版 独立核验测试报告（第 9 步，第 1 轮，全量）

- 被测环境：`AIDH_SERVICE_WEB_URL`（服务 `web`，候选提交 `116f9696b741`）。
- 方式：Playwright 驱动 Chromium（临时脚本在仓库外 `/tmp/vt`，用完即弃），桌面 1440×900、手机竖屏 390×844 与 375×667（`isMobile`、`hasTouch`，用 `tap()` 操作）；每个浏览器上下文视为一台独立“设备”。
- 造数：只用公开接口；时刻依赖的条目使用编码计划第 6 节约定的测试时钟（请求头 `X-Test-Clock-Token`/`X-Test-Now`，令牌取自 `AIDH_SECRET_TEST_CLOCK_TOKEN`，不写入证据）；会议室名称以 `vt` 开头，日期多选 2301 年以后的远期日期，避免与真实时间交错。
- 依据：意图第 2 版（AC1～AC12）、`spec.md`（AC13～AC24、LF-001～LF-016、FR、A-1～A-13）、已批准原型第 1 轮、`plan.md` 第 3、5、6 节接口契约与可测性约定。原型截图对照：在 Pod 内以 `file://` 打开 `prototype/*.html`。
- 证据目录：`evidence/screens/`（截图）、`evidence/api/`（接口返回）、`evidence/steps/`（操作步骤与记录）。凭据在保存前一律替换为 `***`。

## 要判定的条目

验收标准：AC1～AC12（意图）、AC13～AC24（规格补充）；观感检查点：LF-001～LF-016。共 40 条。本轮 `recheck.round=1`、无 `items`、`verificationScope=full`，全部亲手验。

风险分级：高——AC3～AC8、AC10、AC11、AC13～AC18、AC22～AC24（预订规则、撞车与并发、取消权限、管理员权限、数据保存、机密与客户内容）；中——AC1、AC2、AC9、AC12、AC19～AC21；低——LF 观感检查点（逐个看截图，不抽查）。

## 逐条结论

### AC1 打开首页显示今天日期与全部会议室，各格空着/被订了，被订显示主题与预订人 —— 达标（met）
- 预期：不做任何操作即显示今天（含星期、“今天”标记）；列出全部现有会议室的名称与“能坐 N 人”；每格可区分空着/被订了；被订的格显示主题、预订人、起止时间。
- 操作：管理员经接口建 3 间会议室（vt大会议室 20 人、vt小会议室A 6 人、vt洽谈室 4 人），另一设备预订若干条；测试时钟设为 2301-03-15 14:10（周五），打开 `/`。另在不带测试时钟的上下文打开 `/`，按真实时间显示 12月10日 周四 今天。
- 看到：标题“3月15日 周五 今天”；三列表头名称与人数正确；产品周会/张伟 09:00–10:30、季度复盘/王芳 14:00–15:00、规划评审/李娜 我订的 16:00–17:30 都在对应格；空格悬停出现“＋ 预订 15:00”，已过去的格打斜纹；接口 `rooms`、`bookings` 与画面一致。手机 390 宽同样显示（会议室选择 + 时段列表，空着/已过去/被订各行有文字）。
- 证据：`evidence/screens/d1440-home-today.png`、`evidence/screens/m390-home-today.png`、`evidence/screens/d1440-home-real-today.png`、`evidence/screens/d1440-lf003-hover-empty.png`、`evidence/api/setup-s1.json`、`evidence/api/d-schedule-today.json`、`evidence/api/schedule-real-today.json`

### AC2 切换前一天、后一天、任意日期后显示该日期的情况 —— 达标（met）
- 预期：各切换方式显示所选日期，与该日已有预订一致；过去日期与很远的未来日期都能看。
- 操作：在 2301-03-15 依次点“后一天”“前一天”×2、“今天”，日期选择填 2301-03-16、2020-01-06、9999-12-31。
- 看到：地址与标题分别为 3月16日 周六（显示次日面试/刘洋 10:00–11:00，与接口一致）、3月14日 周四（显示前日晨会/赵磊 08:00–09:00 及“这是过去的日期，只能查看，不能预订。”）、3月15日 周五 今天、1月6日 周一、12月31日 周五；星期均正确。
- 证据：`evidence/steps/ac2-date-switch.json`、`evidence/screens/d1440-ac2-next-day.png`、`evidence/screens/d1440-ac2-prev-day-past.png`、`evidence/screens/d1440-ac2-picker.png`、`evidence/screens/d1440-ac2-far-future.png`、`evidence/api/schedule-2301-03-14.json`、`evidence/api/schedule-2301-03-16.json`

### AC3 选空格填主题与预订人提交成功，刷新后显示；缺项不能提交并提示缺哪项 —— 达标（met）
- 预期：点空格进入预订页且会议室/日期/开始已带好；空提交、只填空格提示“还缺少：会议主题、预订人”，只缺一项时只提示该项，均不产生预订；填好提交成功，刷新首页该格为被订了并显示主题和预订人。
- 操作：时钟 14:10，点“预订 vt洽谈室 15:00” → 预订页（room=28、date=2301-03-15、start=15:00）；空提交；主题/预订人只填空格提交；只填主题提交；之后填“周会/张三”、结束选 16:00 提交；回首页刷新。
- 看到：三次失败提示分别为“还缺少：会议主题、预订人。填好后再提交。”（两次）、“还缺少：预订人。填好后再提交。”，对应输入框标红并写原因；接口查询当时 vt洽谈室当天无预订；成功页列出 vt洽谈室 3月15日 周五 15:00–16:00「周会」· 张三；刷新首页 15:00–16:00 显示“周会 张三 我订的”。
- 证据：`evidence/steps/ac3-ac16-ac17-book-ui.json`、`evidence/screens/d1440-book-prefilled.png`、`evidence/screens/d1440-book-missing-both.png`、`evidence/screens/d1440-book-missing-booker.png`、`evidence/screens/d1440-book-success.png`、`evidence/screens/d1440-home-after-book.png`、`evidence/api/ac3-schedule-after-book.json`

### AC4 结束不晚于开始、已过去的时段不能预订，提示原因，不产生预订 —— 达标（met）
- 预期：结束早于或等于开始、开始那一格已过去（含过去日期）时被拒绝并说明原因，不产生预订。
- 操作：页面上结束时间下拉只列出晚于开始的格（15:00 开始时为 15:30～20:00），页面无法选出非法组合，因此按计划第 5 节用直接请求验证：15:00–15:00、17:00–16:30；页面上提交 13:30 开始（时钟 14:10）与经地址进入 2301-03-14 的预订页提交；直接请求过去日期与 13:30。
- 看到：直接请求均 400，`END_NOT_AFTER_START`“结束时间必须晚于开始时间。”；页面提示“3月15日 周五 13:30 这个时段已经过去，不能预订。请选现在之后的时段。”与“3月14日 周四 10:00 这个时段已经过去……”，停留在预订页；直接请求 `SLOT_PAST`；之后 vt洽谈室当天预订列表中没有这些时段。
- 证据：`evidence/api/ac4-ac13-ac14-ac17-direct.json`、`evidence/steps/ac5-ac13-ac15-ui.json`、`evidence/steps/ac3-ac16-ac17-book-ui.json`（endOptions）、`evidence/screens/d1440-ac13-past-slot.png`、`evidence/screens/d1440-ac4-past-date.png`

### AC5 与已有预订重叠时不成功并显示冲突者；不同会议室同时段互不影响 —— 达标（met）
- 预期：vt洽谈室已有张三「周会」15:00–16:00；另一设备订 15:30–16:30 失败，页面列出“张三 订的「周会」，vt洽谈室 3月15日 周五 15:00–16:00”；首尾相接 16:00–16:30 成功；vt大会议室 15:00–16:00 成功。
- 看到：与预期完全一致，失败提示带“看这间会议室的空闲时段”入口（`/?date=2301-03-15&room=28`）；两次成功都进入“预订成功”页；之后 vt洽谈室列表为 14:00–14:30、15:00–16:00、16:00–16:30，没有撞车测试那条。
- 证据：`evidence/steps/ac5-ac13-ac15-ui.json`、`evidence/screens/d1440-ac5-conflict.png`、`evidence/api/ac4-ac13-ac14-ac17-direct.json`

### AC6 两人几乎同时提交同一时段只成功一个，另一个看到与成功者的冲突 —— 达标（met）
- 预期：两台设备同时提交 vt大会议室 2301-04-02 10:00–11:00，恰好一条成功，另一台看到“刚刚被 X 订下了这个时段”及成功者的名字、主题、时间；任何时候同一会议室无重叠的有效预订。
- 操作：两个独立浏览器上下文填好表单后同时点“确认预订”；另用 10 台“设备”同时直接请求 13:00 前后互相重叠的 10 个区间；同一设备对“确认预订”双击。
- 看到：甲“预订成功”，乙停在预订页，提示“刚刚被 陈一 订下了这个时段，没有预订成功。陈一 订的「并发甲」，vt大会议室 4月2日 周二 10:00–11:00”；10 个并发请求 1 个 201、9 个 409，`conflicts` 均指向成功者 13:00–14:00；双击只产生一条“连点”；该会议室当天有效预订 10:00–11:00、13:00–14:00、17:00–17:30，两两不重叠。
- 证据：`evidence/steps/ac6-concurrency.json`、`evidence/screens/d1440-ac6-device-A.png`、`evidence/screens/d1440-ac6-device-B.png`

### AC7 取消自己订的预订后恢复空着，别人可重新预订 —— 达标（met）
- 预期：本设备订的、未开始的预订点开有“取消这条预订”，二次确认（选“不取消”不变）后变为已取消，首页该格恢复空着，另一设备可再订。
- 操作：时钟 2301-04-06 09:10，设备 G 订 vt小会议室A 10:00–11:00「可取消会议」；首页点开 → 取消这条预订 → 不取消 → 再次取消 → 确定取消；刷新；另一设备 H 订同一时段。
- 看到：详情显示会议室、时间、预订人“孙七 本设备订的”与红色“取消这条预订”；确认弹窗写明会议室、日期、起止时间、主题和“取消后不能撤回”；选“不取消”后接口状态仍为 active；确定后 Toast“已取消，该时段恢复为空着”，该块消失、格为空（悬停显示“＋ 预订”）；再次取消返回 409 `ALREADY_CANCELLED`；H 重订 201，接口中该时段为 H 的“重订”。
- 证据：`evidence/steps/ac7-ac8-cancel.json`、`evidence/screens/d1440-ac7-before.png`、`evidence/screens/d1440-lf006-detail-mine.png`、`evidence/screens/d1440-lf007-confirm.png`、`evidence/screens/d1440-ac7-after-keep.png`、`evidence/screens/d1440-ac7-after-cancel.png`、`evidence/screens/d1440-ac7-after-cancel-reload.png`

### AC8 不是本设备订的预订没有取消操作，直接请求也不成功 —— 达标（met）
- 预期：另一设备，或清除浏览器数据后的原设备，点开没有取消按钮并显示“不是在本设备上订的”；直接请求取消失败，预订不变。
- 看到：H 点开 G 的「下午会议」只有“关闭”和“这条预订不是在本设备上订的，不能在这里取消。需要用这个时段请直接联系 孙七。”；直接请求 403 `NOT_OWN_DEVICE`；G 清除 Cookie 后同样显示该原因、直接请求 403；之后该预订仍为 active。
- 证据：`evidence/steps/ac7-ac8-cancel.json`、`evidence/screens/d1440-ac8-other-device-detail.png`、`evidence/screens/d1440-ac8-cleared-cookies-detail.png`

### AC13 14:10 时可订 14:00 开始的格，13:30–14:00 不成功 —— 达标（met）
- 预期：时钟 2301-03-15 14:10，订 vt洽谈室 14:00–14:30 成功；13:30–14:00 失败并提示已过去。
- 看到：14:00–14:30「进行中格」进入“预订成功”页；13:30 提示“3月15日 周五 13:30 这个时段已经过去，不能预订。请选现在之后的时段。”，直接请求 400 `SLOT_PAST`；首页 14:00–14:30 一行在手机列表显示“空着 · 正在进行的这一格”且可订，13:30 及以前为“已过去”。
- 证据：`evidence/steps/ac5-ac13-ac15-ui.json`、`evidence/screens/d1440-ac13-current-slot-ok.png`、`evidence/screens/d1440-ac13-past-slot.png`、`evidence/api/ac4-ac13-ac14-ac17-direct.json`、`evidence/screens/m390-home-today.png`

### AC14 全天 08:00–20:00 可订；不在格边界的时间直接提交也不成功 —— 达标（met）
- 预期：全天空着时 08:00–20:00 成功；09:15、20:30、07:30（以及开始 20:00）被拒。
- 看到：页面开始时间只列 08:00～19:30、结束只列晚于开始至 20:00 的半点；直接请求 08:00–20:00 返回 201，之后同日 12:00–12:30 撞车 409；09:15、结束 20:30、开始 07:30、开始 20:00 均 400 `INVALID_TIME`“开始和结束时间只能选 08:00–20:00 之间的整点或半点。”；当日该会议室只有那一条全天预订。
- 证据：`evidence/api/ac4-ac13-ac14-ac17-direct.json`、`evidence/steps/ac3-ac16-ac17-book-ui.json`

### AC15 与两条预订重叠时同时列出两条 —— 达标（met）
- 预期：vt小会议室A 2301-03-19 已有 15:00–15:30（王五「例会一」）、16:00–16:30（赵六「例会二」），订 14:30–16:30 失败并列出两条。
- 看到：提示“和已有的预订撞了，没有预订成功。”下逐条列出“王五 订的「例会一」，vt小会议室A 3月19日 周二 15:00–15:30”“赵六 订的「例会二」，vt小会议室A 3月19日 周二 16:00–16:30”，开始/结束框标红。
- 证据：`evidence/steps/ac5-ac13-ac15-ui.json`、`evidence/screens/d1440-ac15-multi-conflict.png`

### AC16 同设备再次预订时预订人自动填上次名字；另一设备为空 —— 达标（met）
- 看到：以“张三”订成功后同设备打开预订页，预订人为“张三”（2/20），下方“已填入本设备上次用的名字，可以改。”；另一新设备打开预订页预订人为空。另：设备 E 先有失败的撞车提交，随后成功订“李四”，之后预订人带出“李四”。
- 证据：`evidence/steps/ac3-ac16-ac17-book-ui.json`、`evidence/screens/d1440-ac16-same-device.png`、`evidence/screens/d1440-ac16-other-device.png`、`evidence/screens/d1440-ac15-multi-conflict.png`

### AC17 主题 51 字或预订人 21 字不能提交；50/20 可以 —— 达标（met）
- 看到：页面填 51 字/21 字提交，计数变红“51/50”“21/20”，字段下写“会议主题最多 50 个字”“预订人名字最多 20 个字”，接口查询当天该会议室没有新预订；直接请求 51 字、21 字均 400 `TOO_LONG`；50 字主题 + 20 字预订人订 2301-03-18 09:00 成功。
- 证据：`evidence/steps/ac3-ac16-ac17-book-ui.json`、`evidence/screens/d1440-book-toolong.png`、`evidence/screens/d1440-ac17-50-20-success.png`、`evidence/api/ac4-ac13-ac14-ac17-direct.json`

### AC18 本设备订的、已开始（含正在进行）的预订没有取消操作，直接请求也不成功 —— 达标（met）
- 预期：时钟 2301-04-07 09:10，本设备的 09:00–09:30 已开始；时钟 11:00 时 11:00 开始的预订已开始（开始时间不晚于现在），10:59 时仍可取消。
- 看到：09:10 点开“进行中”只显示“这条预订已经开始，不能取消。”和“关闭”，直接请求 409 `BOOKING_STARTED`；10:59 时接口 `cancellable=true`，11:00 时 `started=true, cancellable=false`，点开显示已经开始、直接请求 409；对照组 13:00 的同设备预订在 11:00 取消成功（200）。最后 09:00、11:00 两条仍为 active。
- 证据：`evidence/steps/ac18-started.json`、`evidence/screens/d1440-ac18-started-mine.png`、`evidence/screens/d1440-ac18-start-equals-now.png`

### AC9 管理员新增、修改、删除会议室，首页按新信息显示；名称空或人数不是正整数不能保存 —— 达标（met）
- 预期：输对口令进入管理页；新增后列表与首页出现在最后；修改名称/人数后首页刷新即显示新信息、位置不变、原有预订照常显示；名称空“请填写名称”、人数非 1–999 整数“能坐几个人要填 1–999 的整数”，已填内容保留；删除见 AC20。
- 看到：新增“vt二…（20 字）/1 人”“vt九九九/999 人”Toast“已新增「…」，首页已显示”；修改 vt洽谈室 → “vt洽谈室改/8 人”，Toast“已保存，首页已按新信息显示”，首页第 3 列表头变为“vt洽谈室改 能坐 8 人”，其 14:00、15:00、16:00 三条预订仍在且 `roomName` 为新名；名称只填空格 + 人数 0 时两项下方分别写原因，弹窗保留“   ”与“0”；修改时改成重名或人数 0 也被拒。删除没有未来预订的 vt九九九 后首页与管理页都不再显示它。
- 证据：`evidence/steps/ac9-ac10-ac19-admin.json`、`evidence/screens/d1440-lf013-admin-list.png`、`evidence/screens/d1440-lf014-errors.png`、`evidence/screens/d1440-ac9-after-add.png`、`evidence/screens/d1440-ac9-edit-errors.png`、`evidence/screens/d1440-ac9-after-edit.png`、`evidence/screens/d1440-ac9-home-after-edit.png`、`evidence/api/ac9-schedule-after-edit.json`、`evidence/screens/d1440-ac20-home-after-delete.png`

### AC10 非管理员看不到也用不了增改删；直接请求也不成功 —— 达标（met）
- 预期：首页没有增改删操作；直接打开管理页转到口令页；未登录直接请求增改删返回失败，会议室不变。
- 看到：首页按钮/链接中与管理相关的只有页脚“会议室管理”；点击进入口令页，说明“新增、修改、删除会议室需要管理员口令。普通同事不需要进入这里……”；直接打开 `/admin.html` 被转到 `/admin-login.html`；GET/POST/PUT/DELETE `/api/admin/rooms*` 及伪造 `mr_admin` Cookie 的 POST 均 401 `NOT_ADMIN`，前后 `rooms` 完全相同；输错口令提示“口令不对，请重新输入。”且停留在口令页。
- 证据：`evidence/steps/ac9-ac10-ac19-admin.json`、`evidence/api/ac10-nonadmin-direct.json`、`evidence/screens/d1440-lf012-login.png`、`evidence/screens/d1440-lf012-wrong-password.png`

### AC19 重名、名称 21 字、人数 0/1000/1.5/-1/非数字不能保存；1、999、20 字可以 —— 达标（met）
- 看到：页面上“vt洽谈室”与“ vt洽谈室 ”（带前后空格）都提示“已经有叫「vt洽谈室」的会议室了，换个名称”；21 字“名称最多 20 个字”；人数 1000、1.5、-1、abc、空均提示“能坐几个人要填 1–999 的整数”，内容保留；20 字名称 + 人数 1、人数 999 保存成功。直接请求：空名 `REQUIRED`、21 字 `TOO_LONG`、重名 409 `ROOM_NAME_TAKEN`、0/1000/1.5/-1/"abc"/null 均 `INVALID_CAPACITY`。删除 vt九九九 后再建同名成功（A-7）。
- 证据：`evidence/steps/ac9-ac10-ac19-admin.json`、`evidence/api/ac19-admin-validation-direct.json`、`evidence/screens/d1440-ac19-duplicate.png`、`evidence/screens/d1440-ac19-capacity-invalid.png`、`evidence/steps/ac20-ac22-delete-session.json`

### AC20 有未来预订的会议室不能删除并显示条数；没有的确认后删除，不再显示、不能再订，过去记录仍保存 —— 达标（met）
- 预期：vt大会议室按真实时间有 6 条未来预订（3月15日 09:00、15:00、16:00，4月2日 10:00、13:00、17:00，均在 2301 年），删除时显示 6 条。
- 看到：弹窗“不能删除「vt大会议室」”“这间会议室还有 6 条未来预订，不能删除。等这些预订结束或被取消后再删除。”只有“知道了”；直接请求 409 `ROOM_HAS_FUTURE_BOOKINGS`、`futureBookings: 6`。vt九九九 只有 2301-05-01 10:00–11:00 一条预订，管理员时钟 2301-05-01 12:00 时显示“没有未来预订”，删除弹窗说明影响，“不删除”后仍在，“确定删除”后 Toast“已删除「vt九九九」”，管理页、首页均不再出现；直接预订该会议室 404 `ROOM_NOT_FOUND`“这间会议室已不存在，不能预订”。过去记录仍保存：按编号请求这条预订（预订它的设备）返回完整记录（会议室“vt九九九”、主题、预订人），说明记录未被删除。
- 注：为看到该记录，测试用了预订设备当时的时钟（09:00）调用取消接口，返回 200 并把这条记录置为已取消；这是测试时钟两端取值不同造成的人为组合，真实时间单调前进时不会出现，不计为缺陷。
- 证据：`evidence/steps/ac20-ac22-delete-session.json`、`evidence/screens/d1440-lf015-cannot-delete.png`、`evidence/screens/d1440-lf015-confirm-delete.png`、`evidence/screens/d1440-ac20-after-delete.png`、`evidence/screens/d1440-ac20-home-after-delete.png`、`evidence/api/ac20-schedule-after-delete.json`

### AC21 首页会议室按新增先后排列，修改后位置不变；页脚有“会议室管理”，其他位置无增改删 —— 达标（met）
- 看到：首页列顺序 vt大会议室(26)、vt小会议室A(27)、vt洽谈室改(28)、vt二…(31)、vt九九九(32)，与新增先后一致；vt洽谈室修改后仍在第 3 列；首页唯一相关入口为页脚“会议室管理”（不在主操作区）。
- 证据：`evidence/steps/ac9-ac10-ac19-admin.json`、`evidence/screens/d1440-ac9-home-after-edit.png`、`evidence/api/ac9-schedule-after-edit.json`、`evidence/screens/d1440-home-today.png`

### AC22 同一浏览器再次进入不需口令；退出或关闭浏览器后需重新输入，旧状态直接请求不成功 —— 达标（met）
- 看到：带登录后状态的上下文打开 `/admin.html` 直接进入，打开口令页也被直接带到管理页；`mr_admin` 为会话 Cookie（`expires=-1`，HttpOnly、Secure、SameSite=Strict），`mr_device` 为持久 Cookie；点“退出管理”回到首页，再开 `/admin.html` 转到口令页；拿退出前的 `mr_admin` 值直接新增会议室 401 `NOT_ADMIN`；登录后新建只带持久 Cookie 的上下文（模拟关闭浏览器再打开）进管理页被转到口令页，`/api/admin/session` 为 `admin:false`。
- 证据：`evidence/steps/ac20-ac22-delete-session.json`、`evidence/steps/ac9-ac10-ac19-admin.json`（Cookie 属性）、`evidence/screens/d1440-ac22-after-logout.png`、`evidence/screens/d1440-ac22-reopen-browser.png`

### AC23 连续输错 5 次后 5 分钟内该设备不能再试，输对也不行；5 分钟后可以 —— 达标（met）
- 预期：时钟 2301-06-01 10:00 连续输错 5 次；之后输入框和按钮不可用并显示“连续输错 5 次，请 5 分钟后再试”；直接提交正确口令被拒；10:04:59 仍被拒；10:05:00 输对可进入；其他设备不受影响。
- 看到：第 1、2 次“口令不对，请重新输入。”，第 3、4 次另加“再输错 2/1 次将暂停 5 分钟。”；第 5 次后提示“连续输错 5 次，请 5 分钟后再试。”，输入框与“进入管理”禁用，刷新后仍禁用；直接提交正确口令 429 `LOCKED`；10:04:59 `locked:true, retryAfterSeconds:1`，提交正确口令 429；暂停期间另一设备输对 204；10:05:00 `locked:false`，页面输对进入 `/admin.html`。
- 证据：`evidence/steps/ac23-lockout.json`、`evidence/screens/d1440-ac23-attempt4.png`、`evidence/screens/d1440-ac23-locked.png`、`evidence/screens/d1440-ac23-after-5min.png`

### AC11 重启网站服务后会议室与预订完全一致，已取消仍为已取消，撞车判断仍生效 —— 无法验证（unverifiable，测试缺口 test-gap）
- 预期：重启前后首页会议室与预订一致；已取消（如 2301-04-06 10:00 的「可取消会议」）仍不显示；对重启前预订的撞车仍被拒；本设备重启前订的未开始预订仍可取消。
- 原因：测试环境只开放网页与 `/api/*`，没有触发服务重启的公开入口；核验会话不执行集群命令，也看不到 Pod 重启记录。编码计划第 7.1 节与第 9 节写明 AC11 由集成测试 `test/integration/persistence.test.js`（关闭实例后在同一 schema 新建实例）证明，核验可按测试缺口处理，交产品负责人确认。
- 已观察到的相关事实（不能替代重启）：本会话约 20 分钟内先后建立的会议室、预订与已取消状态在后续所有请求中保持一致；设备 Cookie 有效期 10 年（`Max-Age`），管理员会话存服务端。
- 证据：`evidence/steps/ac11-no-restart-entry.md`、`evidence/steps/ac7-ac8-cancel.json`、`evidence/steps/ac20-ac22-delete-session.json`

### AC12 375×667 手机屏幕上 AC1～AC3、AC5、AC7、AC9 只用触摸完成，可读、不重叠、不截断、可点中 —— 达标（met）
- 预期：在 375×667（`isMobile`、`hasTouch`）上用 `tap()` 完成：看日程、切换会议室和日期、点开别人的预订、点空格进入预订、缺项提示、撞车提示、预订成功、回到日程、点开我订的并取消、进入口令页、输口令、管理页新增（含错误）、修改、删除（不能删 / 确认删）、退出管理；各屏无整页横向滚动、内容不出视口、文字不小于 12px。
- 看到：全部操作只用 tap 完成（输入框用键盘填值）；每屏 `scrollWidth` = 视口宽度（375/390），没有未被滚动容器包住的元素伸出视口，可见文字没有小于 12px 的；交互控件中只有左上角品牌链接“订 会议室预订”高 26px，其余按钮与输入框高宽均 ≥ 32px（截图中“预订”“修改”“删除”“关闭”等约 40px 以上）；会议室选择条可横向滑动，第三间被截在右边缘属于滑动条的正常露出。390×844 重复一遍结果相同。手机管理页在 375 宽时“退出管理”换到第二行，仍完整可点（见观察）。
- 证据：`evidence/steps/ac12-mobile-375.json`、`evidence/steps/ac12-mobile-390.json`、`evidence/screens/m375-home.png`、`evidence/screens/m375-home-tab-roomA.png`、`evidence/screens/m375-detail-other.png`、`evidence/screens/m375-book.png`、`evidence/screens/m375-book-missing.png`、`evidence/screens/m375-book-conflict.png`、`evidence/screens/m375-book-success.png`、`evidence/screens/m375-home-after-book.png`、`evidence/screens/m375-detail-mine.png`、`evidence/screens/m375-cancel-confirm.png`、`evidence/screens/m375-after-cancel.png`、`evidence/screens/m375-login.png`、`evidence/screens/m375-admin.png`、`evidence/screens/m375-add-errors.png`、`evidence/screens/m375-after-add.png`、`evidence/screens/m375-edit.png`、`evidence/screens/m375-cannot-delete.png`、`evidence/screens/m375-confirm-delete.png`、`evidence/screens/m375-after-delete.png`、`evidence/screens/m390-book.png`、`evidence/screens/m390-login.png`、`evidence/screens/m390-book-success.png`、`evidence/screens/m390-admin.png`

### AC24 日志中不出现口令、主题、预订人；出错提示不暴露内部细节 —— 无法验证（unverifiable，测试缺口 test-gap）
- 可在公开入口验证的部分（达标）：非法 JSON、错误 Content-Type、超长请求体（413）、各种错类型字段、超大 roomId、非法日期、不存在的预订与接口、不存在的页面，返回的都是中文说明与错误码，没有堆栈、SQL、文件路径等内部细节；页面、页面脚本与接口返回中都没有管理员口令和测试时钟令牌；含 `<img onerror>` 与 `<b>` 的主题/预订人在首页按原文显示为文字，没有执行或插入元素；接口返回的预订字段只有编号、会议室、日期、起止、主题、预订人、状态、`mine/started/cancellable`、`createdAt`，没有设备标识或摘要。
- 无法验证的部分：服务日志。核验会话看不到测试环境的服务日志（平台给的部署日志路径不在本 Pod 中），编码计划第 7.1 节写明由集成测试 `logging.test.js` 证明，按测试缺口交产品负责人确认。
- 证据：`evidence/api/ac24-error-and-leak-probes.json`、`evidence/screens/d1440-ac24-html-as-text.png`、`evidence/steps/ac11-no-restart-entry.md`

## 观感检查点（对照已批准原型第 1 轮；原型截图在 Pod 内以 `file://` 打开对照，不入证据）

| 编号 | 考什么 | 结论 | 看到的现象 | 证据 |
|---|---|---|---|---|
| LF-001 | 电脑首页日程表：行为 08:00–20:00 半小时格，列为会议室，表头名称 +“能坐 N 人” | 达标 | 与原型网格一致，表头“vt大会议室 能坐 20 人”等，时间列 08:00～19:30 | `evidence/screens/d1440-home-today.png` |
| LF-002 | 被订格显示主题、预订人、起止；跨格预订为一整块 | 达标 | 「产品周会」张伟 09:00–10:30 占三格为一块；「规划评审」16:00–17:30 一块 | `evidence/screens/d1440-home-today.png`、`evidence/screens/d1440-home-after-book.png` |
| LF-003 | 四种格外观可区分并有图例；“我订的”标记；空格有“预订”入口 | 达标 | 空白/蓝/绿/斜纹四种外观，图例同原型；本设备订的绿底加“我订的”；空格悬停“＋ 预订 15:00”（与原型一致，原型空格同样无常显文字） | `evidence/screens/d1440-home-today.png`、`evidence/screens/d1440-lf003-hover-empty.png` |
| LF-004 | 日期标题（月日星期）、看今天带“今天”、“现在”标线 | 达标 | “3月15日 周五 今天”；14:10 处红线并标“现在”；真实时间 11:00 附近红线 | `evidence/screens/d1440-home-today.png`、`evidence/screens/d1440-home-real-today.png` |
| LF-005 | 前一天/今天/后一天/日期选择；过去日期显示说明 | 达标 | 四个控件同原型；过去日期显示“这是过去的日期，只能查看，不能预订。” | `evidence/screens/d1440-ac2-prev-day-past.png` |
| LF-006 | 详情弹窗列主题、会议室、时间、预订人；可取消时有按钮，否则同位置写原因 | 达标 | 三种情况（我订的可取消 / 别人订的 / 我订的已开始）均如原型 | `evidence/screens/d1440-lf006-detail-mine.png`、`evidence/screens/d1440-ac8-other-device-detail.png`、`evidence/screens/d1440-ac18-started-mine.png` |
| LF-007 | 取消确认写明会议室、日期、起止、主题，说明不能撤回，有“不取消”“确定取消” | 达标 | 同原型 | `evidence/screens/d1440-lf007-confirm.png` |
| LF-008 | 预订页字段顺序、字数计数、共几小时几格、确认/取消按钮、本设备说明 | 达标 | 会议室→日期→开始/结束→“共 0.5 小时（1 格）”→主题 0/50→预订人 0/20→确认预订/取消→本设备说明，同原型；输入框去掉 `maxlength`（实现报告已申报的与原型不同之处） | `evidence/screens/d1440-book-prefilled.png`、`evidence/screens/d1440-book-filled.png` |
| LF-009 | 缺项时表单上方“还缺少：……”，对应输入项标红并写原因 | 达标 | “还缺少：会议主题、预订人。填好后再提交。”，两框标红并写“请填写会议主题”“请填写预订人名字” | `evidence/screens/d1440-book-missing-both.png`、`evidence/screens/d1440-book-missing-booker.png` |
| LF-010 | 撞车逐条“某某 订的「主题」，会议室 日期 起止”，有“看这间会议室的空闲时段”；被抢先写明谁刚刚订下 | 达标 | 一条、两条撞车与“刚刚被 陈一 订下了这个时段”均如原型 | `evidence/screens/d1440-ac5-conflict.png`、`evidence/screens/d1440-ac15-multi-conflict.png`、`evidence/screens/d1440-ac6-device-B.png` |
| LF-011 | 成功页列会议室、日期、起止、主题、预订人，说明只能本设备取消，有“回到日程”“再订一间” | 达标 | 同原型 | `evidence/screens/d1440-book-success.png` |
| LF-012 | 页脚“会议室管理”入口；口令页说明、输入框、“进入管理”；输错在输入框处提示；暂停时禁用并说明 | 达标 | 入口在页脚；口令页说明与原型一致；输错提示在输入框上方并标红输入框；暂停时输入框与按钮变灰不可用 | `evidence/screens/d1440-home-today.png`、`evidence/screens/d1440-lf012-login.png`、`evidence/screens/d1440-lf012-wrong-password.png`、`evidence/screens/d1440-ac23-locked.png` |
| LF-013 | 管理页“管理员”标记、“看日程”“退出管理”、“新增会议室”，每行名称、人数、未来预订条数、修改/删除 | 达标 | 同原型 | `evidence/screens/d1440-lf013-admin-list.png`、`evidence/screens/d1440-ac9-after-edit.png` |
| LF-014 | 新增/修改在弹窗中，名称旁“最多 20 字”，人数旁“填 1–999 的整数”，错误在对应输入项下 | 达标 | 同原型 | `evidence/screens/d1440-lf014-add-dialog.png`、`evidence/screens/d1440-lf014-errors.png`、`evidence/screens/d1440-ac19-duplicate.png`、`evidence/screens/m375-edit.png` |
| LF-015 | 不能删除弹窗标题“不能删除「名称」”+条数+只有“知道了”；可删时说明影响 +“不删除”“确定删除” | 达标 | 同原型 | `evidence/screens/d1440-lf015-cannot-delete.png`、`evidence/screens/d1440-lf015-confirm-delete.png` |
| LF-016 | 375×667 首页顶部横向会议室选择 + 当天时段列表（时间段、状态、空着有“预订”、被订显示主题和预订人）；其他页面与弹窗不重叠、不截断、无整页横向滚动 | 达标 | 同原型手机列表；各页与弹窗检查结果见 AC12 | `evidence/screens/m375-home.png`、`evidence/screens/m375-home-after-book.png`、`evidence/screens/m390-home.png`、`evidence/steps/ac12-mobile-375.json` |

## 未申报的自定事项

无。核验中看到的、意图与规格未写的行为（预订页手机列表“空着 · 正在进行的这一格”文案、口令剩余次数提示、`roomId` 等字段类型错误的提示文字等）均在实现报告“实现中自定的事项”或规格允许编码自定的辅助显示范围内，不影响结果。

## 观察（不判达标与否）

1. 手机 375 宽管理页顶栏“退出管理”换到第二行（390 宽时与原型一样同一行）；内容完整、可点，无出处要求同一行。见 `evidence/screens/m375-admin.png`、`evidence/screens/m390-admin.png`。
2. 预订页一次失败后，修改内容但尚未再次提交时，上方仍保留上次的“请按提示修改后再提交。”。见 `evidence/screens/d1440-book-filled.png`。
3. 请求体不是合法 JSON 时接口返回 `400 VALIDATION_FAILED`“请求内容不对。”，实现报告“与计划的差异”写的是 `400 BAD_REQUEST`；不影响用户，属于接口文档与实现的小差异。见 `evidence/api/ac24-error-and-leak-probes.json`。
4. 桌面网格中只占一格的预订，主题和预订人过长时以省略号截断，点开详情可看全文（原型同样处理）。见 `evidence/screens/d1440-ac24-html-as-text.png`。
5. 预订页开始时间下拉在“今天”仍列出已过去的格（如 08:00～13:30），选了提交才提示已过去；规格只要求提交时拒绝并写明原因，已满足。

## 冒烟的挑选与确认

- 项目还没有冒烟集（`.ai-delivery/smoke/` 不存在），实现报告“冒烟用例更新：无”，无需确认更新或去掉。
- 本次端到端用例只有一条命令 `npm ci && npm run test:e2e`（全部 22 例，实现报告记约 9 秒）。按实现报告的用例对照表挑主路径 `e2e/booking.spec.js`（选格预订、缺项、撞车、成功后显示，覆盖 AC3、AC4、AC5、AC13～AC17）作为冒烟候选，命令 `npm ci && npm run test:e2e -- e2e/booking.spec.js`。

## 汇总

| 结论 | 条目 |
|---|---|
| 达标（38） | AC1～AC10、AC12～AC23；LF-001～LF-016 |
| 无法验证 · 测试缺口（2） | AC11（无重启服务的公开入口）、AC24（看不到服务日志；可见部分达标） |
| 不达标 | 无 |

测试数据：会议室 vt大会议室、vt小会议室A、vt洽谈室改、vt二…、vt九九九（第二次新建）留在测试环境中，预订全部在 2301 年的日期上；管理员会话均已退出。

## 进度

- 已验：全部 40 条（AC1～AC24、LF-001～LF-016）。
- 剩余：无。
- 下一步：提交结果信封。
