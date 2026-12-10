// 预订与取消。撞车判断在事务内锁住会议室行，同一会议室的预订与删除串行化。
import { validateBooking } from '../validate.js';
import { isSlotPast } from '../time.js';
import { ApiError } from '../errors.js';
import { tx } from '../db.js';
import { BOOKING_COLUMNS, toBooking } from '../bookingView.js';

const parseId = (s) => (/^[1-9]\d{0,15}$/.test(s) ? Number(s) : null);

export default async function bookingRoutes(app) {
  app.post('/api/bookings', async (request, reply) => {
    const v = validateBooking(request.body);
    if (!v.ok) throw new ApiError(400, 'VALIDATION_FAILED', v.message, { fields: v.fields });
    const b = v.value;
    if (isSlotPast(b.date, b.startMin, request.now.office)) {
      throw new ApiError(400, 'SLOT_PAST', '这个时段已经过去，不能预订');
    }
    const row = await tx(app.db, async (c) => {
      const room = await c.query('SELECT id FROM rooms WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [b.roomId]);
      if (!room.rowCount) throw new ApiError(404, 'ROOM_NOT_FOUND', '这间会议室已不存在，不能预订');
      const hit = await c.query(
        `SELECT ${BOOKING_COLUMNS} FROM bookings b JOIN rooms r ON r.id = b.room_id
         WHERE b.room_id = $1 AND b.booking_date = $2 AND b.status = 'active'
           AND b.start_min < $4 AND b.end_min > $3
         ORDER BY b.start_min`, [b.roomId, b.date, b.startMin, b.endMin]);
      if (hit.rowCount) {
        throw new ApiError(409, 'BOOKING_CONFLICT', '和已有的预订撞了', { conflicts: hit.rows.map((r) => toBooking(r, request)) });
      }
      const ins = await c.query(
        `INSERT INTO bookings (room_id, booking_date, start_min, end_min, topic, booker, device_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [b.roomId, b.date, b.startMin, b.endMin, b.topic, b.booker, request.deviceHash]);
      const out = await c.query(`SELECT ${BOOKING_COLUMNS} FROM bookings b JOIN rooms r ON r.id = b.room_id WHERE b.id = $1`, [ins.rows[0].id]);
      return out.rows[0];
    });
    request.log.info({ bookingId: row.id }, 'booking created');
    return reply.code(201).send({ booking: toBooking(row, request) });
  });

  app.post('/api/bookings/:id/cancel', async (request) => {
    const id = parseId(request.params.id);
    const notFound = new ApiError(404, 'BOOKING_NOT_FOUND', '没有找到这条预订');
    if (!id) throw notFound;
    const found = await app.db.query(`SELECT ${BOOKING_COLUMNS} FROM bookings b JOIN rooms r ON r.id = b.room_id WHERE b.id = $1`, [id]);
    const row = found.rows[0];
    if (!row) throw notFound;
    const view = toBooking(row, request);
    if (!view.mine) throw new ApiError(403, 'NOT_OWN_DEVICE', '这条预订不是在本设备上订的，不能在这里取消');
    if (row.status === 'cancelled') throw new ApiError(409, 'ALREADY_CANCELLED', '这条预订已经取消');
    if (view.started) throw new ApiError(409, 'BOOKING_STARTED', '这条预订已经开始，不能取消');
    const upd = await app.db.query(
      "UPDATE bookings SET status = 'cancelled', cancelled_at = now() WHERE id = $1 AND status = 'active'", [id]);
    if (!upd.rowCount) throw new ApiError(409, 'ALREADY_CANCELLED', '这条预订已经取消');
    request.log.info({ bookingId: id }, 'booking cancelled');
    return { booking: toBooking({ ...row, status: 'cancelled' }, request) };
  });
}
