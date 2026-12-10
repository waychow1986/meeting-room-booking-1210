// 配置只从注入的环境变量读取；不提供默认的连接信息或口令。
export class ConfigError extends Error {
  constructor(message) { super(message); this.name = 'ConfigError'; }
}
const DB_FIELDS = ['ADDRESS', 'DATABASE', 'USER', 'PASSWORD'];

export function loadConfig(env = process.env, { requireDb = true } = {}) {
  const missing = DB_FIELDS.map((f) => `AIDH_DEP_DB_${f}`).filter((k) => !env[k]);
  if (requireDb && missing.length) {
    throw new ConfigError(`缺少数据库接入环境变量：${missing.join('、')}`);
  }
  const address = env.AIDH_DEP_DB_ADDRESS ?? '';
  const i = address.lastIndexOf(':');
  const host = (i > 0 ? address.slice(0, i) : address).replace(/^\[|\]$/g, '');
  const port = i > 0 ? Number(address.slice(i + 1)) : 5432;
  const sslMode = (env.AIDH_DEP_DB_SSL_MODE || 'disable').trim().toLowerCase();
  if (!['disable', 'require', 'verify-full'].includes(sslMode)) {
    throw new ConfigError('AIDH_DEP_DB_SSL_MODE 只能是 disable、require 或 verify-full');
  }
  return {
    db: { host, port, database: env.AIDH_DEP_DB_DATABASE, user: env.AIDH_DEP_DB_USER, password: env.AIDH_DEP_DB_PASSWORD, sslMode },
    adminPassword: env.AIDH_SECRET_ADMIN_PASSWORD || null,
    testClockToken: env.AIDH_SECRET_TEST_CLOCK_TOKEN || null,
    port: Number(env.PORT) || 8080,
    timeZone: env.OFFICE_TIME_ZONE || 'Asia/Shanghai',
    logLevel: env.LOG_LEVEL || 'info',
  };
}
