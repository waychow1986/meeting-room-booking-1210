# meeting-room-booking-1210
AIDelivery Hub project: 公司内部预订会议室的小网站，看空闲时段、预订和取消

## 会议室预订网站

公司内部查看会议室空闲、预订与取消的小网站。一个 Node.js（Fastify）服务同时提供网页与 `/api/*` 接口，数据保存在 PostgreSQL。

### 运行需要的环境变量

只从注入的环境变量读取，仓库中不保存任何连接信息或口令：

| 变量 | 说明 |
|---|---|
| `AIDH_DEP_DB_ADDRESS`、`AIDH_DEP_DB_DATABASE`、`AIDH_DEP_DB_USER`、`AIDH_DEP_DB_PASSWORD`、`AIDH_DEP_DB_SSL_MODE` | 数据库接入（`SSL_MODE`：`disable`、`require`、`verify-full`） |
| `AIDH_SECRET_ADMIN_PASSWORD` | 管理员口令；不设定时任何人都不能进入会议室管理 |
| `AIDH_SECRET_TEST_CLOCK_TOKEN` | 只在开发与测试环境提供的测试时钟令牌；生产环境不要提供 |
| `PORT` | 监听端口，默认 8080 |
| `OFFICE_TIME_ZONE` | 办公室时区，默认 `Asia/Shanghai` |
| `LOG_LEVEL` | 日志级别，默认 `info` |

服务启动时自动建表（`src/schema.sql`，可重复执行）。

### 本地开发与测试

```bash
npm ci
npm run lint              # 静态检查
npm run build             # 语法与必需文件检查（没有打包步骤）
npm run test:unit         # 单元测试
npm run test:integration  # 集成测试：对真实 PostgreSQL，每次建独立 schema，结束时删除
npm start                 # 启动服务（http://localhost:8080）
npm run test:e2e          # 端到端用例：另开终端运行；地址取 AIDH_SERVICE_WEB_URL，默认 http://localhost:8080
```

端到端用例自己新建会议室、自己清理，可以并行、重复执行；需要 `AIDH_SECRET_ADMIN_PASSWORD` 与 `AIDH_SECRET_TEST_CLOCK_TOKEN`。
