// Fastify 应用工厂：注入配置、连接池、时钟与日志流，便于集成测试。
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { loggerOptions } from './logger.js';
import { resolveNow } from './clock.js';
import { ensureDevice } from './device.js';
import { ApiError, sendError } from './errors.js';
import scheduleRoutes from './routes/schedule.js';
import bookingRoutes from './routes/bookings.js';
import adminRoutes from './routes/admin.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));
const CSP = "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'";
const WRITE_METHODS = new Set(['POST', 'PUT', 'DELETE', 'PATCH']);

export async function createApp({ config, pool, clock = () => new Date(), logStream } = {}) {
  const app = Fastify({
    logger: loggerOptions({ level: config.logLevel, stream: logStream }),
    bodyLimit: 16 * 1024,
    trustProxy: false,
  });

  app.decorate('db', pool);
  app.decorate('config', config);
  app.decorateRequest('now', null);
  app.decorateRequest('deviceHash', null);

  await app.register(fastifyCookie);

  app.addHook('onRequest', async (request, reply) => {
    reply.header('Content-Security-Policy', CSP);
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'same-origin');
    reply.header('X-Frame-Options', 'DENY');
    if (!request.url.startsWith('/api/')) return;
    reply.header('Cache-Control', 'no-store');
    request.now = resolveNow({ clock, timeZone: config.timeZone, testClockToken: config.testClockToken }, request.headers);
    request.deviceHash = ensureDevice(request, reply);
    if (WRITE_METHODS.has(request.method)) {
      const ct = String(request.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (ct !== 'application/json') {
        return sendError(reply, 415, 'UNSUPPORTED_MEDIA_TYPE', '请求格式不对，请刷新页面后重试');
      }
    }
  });

  app.setErrorHandler((err, request, reply) => {
    if (err instanceof ApiError) return sendError(reply, err.status, err.code, err.publicMessage, err.extra);
    const status = err.statusCode;
    if (status === 413) return sendError(reply, 413, 'PAYLOAD_TOO_LARGE', '提交的内容太长');
    if (status === 415) return sendError(reply, 415, 'UNSUPPORTED_MEDIA_TYPE', '请求格式不对，请刷新页面后重试');
    if (status && status >= 400 && status < 500) return sendError(reply, 400, 'BAD_REQUEST', '请求内容不对，请刷新页面后重试');
    request.log.error({ err }, 'request failed');
    return sendError(reply, 500, 'INTERNAL', '服务暂时出错，请稍后再试');
  });

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api/')) return sendError(reply, 404, 'NOT_FOUND', '没有这个接口');
    return reply.code(404).type('text/html; charset=utf-8').sendFile('404.html');
  });

  app.get('/healthz', async (request, reply) => {
    try {
      await pool.query('SELECT 1');
      return { status: 'ok' };
    } catch (err) {
      request.log.error({ err }, 'database unavailable');
      return reply.code(503).send({ status: 'unavailable' });
    }
  });

  await app.register(fastifyStatic, {
    root: PUBLIC_DIR,
    index: ['index.html'],
    cacheControl: false,
    setHeaders: (reply) => reply.header('Cache-Control', 'no-cache'),
  });

  await app.register(scheduleRoutes);
  await app.register(bookingRoutes);
  await app.register(adminRoutes);

  return app;
}
