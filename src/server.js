// 启动入口：读环境变量 → 连接数据库并建表 → 监听端口；SIGTERM 时优雅退出。
import { loadConfig } from './config.js';
import { createPool, migrate } from './db.js';
import { createApp } from './app.js';

async function main() {
  const config = loadConfig(process.env, { requireDb: true });
  const pool = createPool(config.db);
  const app = await createApp({ config, pool });
  try {
    await migrate(pool);
    app.log.info('database connected');
  } catch (err) {
    app.log.fatal({ err }, 'database setup failed');
    await pool.end().catch(() => {});
    process.exit(1);
  }
  if (!config.adminPassword) app.log.warn('admin password is not configured; room management is disabled');
  await app.listen({ port: config.port, host: '0.0.0.0' });
  app.log.info({ port: config.port }, 'listening');

  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    try { await app.close(); } finally { await pool.end().catch(() => {}); process.exit(0); }
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  process.on('uncaughtException', (err) => { app.log.fatal({ err }, 'uncaught exception'); process.exit(1); });
  process.on('unhandledRejection', (err) => { app.log.error({ err }, 'unhandled rejection'); });
}

main().catch((err) => {
  // 配置错误的消息只含环境变量名，不含取值，可以写出；其他错误只写类型。
  const msg = err?.name === 'ConfigError' ? `startup failed: ${err.message}` : 'startup failed';
  process.stdout.write(JSON.stringify({ level: 'fatal', time: Date.now(), msg, err: { type: err?.name } }) + '\n');
  process.exit(1);
});
