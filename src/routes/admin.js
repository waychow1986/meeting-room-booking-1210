// 管理员会话与会议室维护。
import { ADMIN_COOKIE, isHttps } from '../device.js';
import { sha256, randomHex, safeEqual } from '../security.js';
import { createLockout, MAX_FAILURES } from '../lockout.js';
import { validateRoom } from '../validate.js';
import { ApiError } from '../errors.js';
import { tx } from '../db.js';

const parseId = (s) => (/^[1-9]\d{0,15}$/.test(s) ? Number(s) : null);
const toRoom = (r) => ({ id: r.id, name: r.name, capacity: r.capacity });
const NAME_TAKEN = new ApiError(409, 'ROOM_NAME_TAKEN', '已经有同名的会议室了，请换个名称', { fields: { name: 'DUPLICATE' } });
const ROOM_NOT_FOUND = () => new ApiError(404, 'ROOM_NOT_FOUND', '这间会议室已不存在');

// “未来预订”：有效、且开始时间晚于现在（进行中的不算）。
const FUTURE_SQL = `b.status = 'active' AND (b.booking_date > $1::date OR (b.booking_date = $1::date AND b.start_min > $2))`;

async function isAdmin(app, request) {
  const token = request.cookies?.[ADMIN_COOKIE];
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return false;
  const r = await app.db.query('SELECT 1 FROM admin_sessions WHERE token_hash = $1', [sha256(token)]);
  return r.rowCount > 0;
}

export default async function adminRoutes(app) {
  const lockout = createLockout();
  const { config } = app;

  app.get('/api/admin/session', async (request) => {
    const st = lockout.status(request.deviceHash, request.now.instant.getTime());
    return {
      admin: await isAdmin(app, request),
      configured: Boolean(config.adminPassword),
      locked: st.locked,
      retryAfterSeconds: st.retryAfterSeconds,
    };
  });

  app.post('/api/admin/session', async (request, reply) => {
    if (!config.adminPassword) throw new ApiError(503, 'ADMIN_NOT_CONFIGURED', '管理员口令还没有设定，请联系网站运维');
    const key = request.deviceHash;
    const nowMs = request.now.instant.getTime();
    const st = lockout.status(key, nowMs);
    const lockedMsg = `连续输错 ${MAX_FAILURES} 次，请 5 分钟后再试`;
    if (st.locked) throw new ApiError(429, 'LOCKED', lockedMsg, { retryAfterSeconds: st.retryAfterSeconds });
    const pw = request.body?.password;
    if (typeof pw !== 'string' || !safeEqual(pw, config.adminPassword)) {
      const after = lockout.fail(key, nowMs);
      request.log.info('admin password rejected');
      if (after.locked) throw new ApiError(429, 'LOCKED', lockedMsg, { retryAfterSeconds: after.retryAfterSeconds });
      throw new ApiError(401, 'WRONG_PASSWORD', '口令不对，请重新输入', { remainingAttempts: MAX_FAILURES - after.failures });
    }
    lockout.reset(key);
    const token = randomHex(32);
    await app.db.query('INSERT INTO admin_sessions (token_hash) VALUES ($1)', [sha256(token)]);
    reply.setCookie(ADMIN_COOKIE, token, { path: '/', httpOnly: true, sameSite: 'strict', secure: isHttps(request) });
    request.log.info('admin session started');
    return reply.code(204).send();
  });

  app.delete('/api/admin/session', async (request, reply) => {
    const token = request.cookies?.[ADMIN_COOKIE];
    if (typeof token === 'string' && token) {
      await app.db.query('DELETE FROM admin_sessions WHERE token_hash = $1', [sha256(token)]);
    }
    reply.clearCookie(ADMIN_COOKIE, { path: '/', httpOnly: true, sameSite: 'strict', secure: isHttps(request) });
    return reply.code(204).send();
  });

  // 会议室维护：先检查管理员会话，不是管理员时不读请求体、不改数据。
  app.register(async (scope) => {
    scope.addHook('onRequest', async (request) => {
      if (!(await isAdmin(app, request))) throw new ApiError(401, 'NOT_ADMIN', '需要先输入管理员口令');
    });

    scope.get('/api/admin/rooms', async (request) => {
      const now = request.now.office;
      const r = await app.db.query(
        `SELECT r.id, r.name, r.capacity,
           (SELECT count(*) FROM bookings b WHERE b.room_id = r.id AND ${FUTURE_SQL})::int AS future
         FROM rooms r WHERE r.deleted_at IS NULL ORDER BY r.id`, [now.date, now.minute]);
      return { now, rooms: r.rows.map((x) => ({ ...toRoom(x), futureBookings: x.future })) };
    });

    scope.post('/api/admin/rooms', async (request, reply) => {
      const v = validateRoom(request.body);
      if (!v.ok) throw new ApiError(400, 'VALIDATION_FAILED', v.message, { fields: v.fields });
      try {
        const r = await app.db.query('INSERT INTO rooms (name, capacity) VALUES ($1, $2) RETURNING id, name, capacity', [v.value.name, v.value.capacity]);
        request.log.info({ roomId: r.rows[0].id }, 'room created');
        return reply.code(201).send({ room: toRoom(r.rows[0]) });
      } catch (e) {
        if (e.code === '23505') throw NAME_TAKEN;
        throw e;
      }
    });

    scope.put('/api/admin/rooms/:id', async (request) => {
      const id = parseId(request.params.id);
      if (!id) throw ROOM_NOT_FOUND();
      const v = validateRoom(request.body);
      if (!v.ok) throw new ApiError(400, 'VALIDATION_FAILED', v.message, { fields: v.fields });
      try {
        const r = await app.db.query(
          'UPDATE rooms SET name = $2, capacity = $3, updated_at = now() WHERE id = $1 AND deleted_at IS NULL RETURNING id, name, capacity',
          [id, v.value.name, v.value.capacity]);
        if (!r.rowCount) throw ROOM_NOT_FOUND();
        request.log.info({ roomId: id }, 'room updated');
        return { room: toRoom(r.rows[0]) };
      } catch (e) {
        if (e.code === '23505') throw NAME_TAKEN;
        throw e;
      }
    });

    scope.delete('/api/admin/rooms/:id', async (request, reply) => {
      const id = parseId(request.params.id);
      if (!id) throw ROOM_NOT_FOUND();
      const now = request.now.office;
      await tx(app.db, async (c) => {
        const room = await c.query('SELECT id FROM rooms WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id]);
        if (!room.rowCount) throw ROOM_NOT_FOUND();
        const f = await c.query(`SELECT count(*)::int AS n FROM bookings b WHERE b.room_id = $3 AND ${FUTURE_SQL}`, [now.date, now.minute, id]);
        const n = f.rows[0].n;
        if (n > 0) throw new ApiError(409, 'ROOM_HAS_FUTURE_BOOKINGS', `还有 ${n} 条未来预订，不能删除`, { futureBookings: n });
        await c.query('UPDATE rooms SET deleted_at = now() WHERE id = $1', [id]);
      });
      request.log.info({ roomId: id }, 'room deleted');
      return reply.code(204).send();
    });
  });
}
