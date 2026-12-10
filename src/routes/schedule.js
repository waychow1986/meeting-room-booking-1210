// 查看：某天的日程、会议室列表（含本设备上次的预订人名字）。
import { isValidDate } from '../time.js';
import { ApiError } from '../errors.js';
import { BOOKING_COLUMNS, toBooking } from '../bookingView.js';

const ROOMS_SQL = 'SELECT id, name, capacity FROM rooms WHERE deleted_at IS NULL ORDER BY id';
const toRoom = (r) => ({ id: r.id, name: r.name, capacity: r.capacity });

export default async function scheduleRoutes(app) {
  app.get('/api/schedule', async (request) => {
    const now = request.now.office;
    const q = request.query.date;
    const date = q === undefined || q === '' ? now.date : q;
    if (!isValidDate(date)) throw new ApiError(400, 'INVALID_DATE', '日期不对，请重新选择');
    const [rooms, bookings, myToday] = await Promise.all([
      app.db.query(ROOMS_SQL),
      app.db.query(
        `SELECT ${BOOKING_COLUMNS} FROM bookings b JOIN rooms r ON r.id = b.room_id
         WHERE b.booking_date = $1 AND b.status = 'active' AND r.deleted_at IS NULL
         ORDER BY b.room_id, b.start_min`, [date]),
      // 首页“我今天的预订”：本设备、今天（与查看的日期无关）、有效、结束时间晚于现在、会议室未删除。
      app.db.query(
        `SELECT ${BOOKING_COLUMNS} FROM bookings b JOIN rooms r ON r.id = b.room_id
         WHERE b.device_hash = $1 AND b.booking_date = $2 AND b.status = 'active'
           AND b.end_min > $3 AND r.deleted_at IS NULL
         ORDER BY b.start_min, b.room_id`, [request.deviceHash, now.date, now.minute]),
    ]);
    return {
      date,
      today: now.date,
      isPast: date < now.date,
      now,
      rooms: rooms.rows.map(toRoom),
      bookings: bookings.rows.map((row) => toBooking(row, request)),
      myToday: myToday.rows.map((row) => toBooking(row, request)),
    };
  });

  app.get('/api/rooms', async (request) => {
    const [rooms, last] = await Promise.all([
      app.db.query(ROOMS_SQL),
      app.db.query('SELECT booker FROM bookings WHERE device_hash = $1 ORDER BY created_at DESC, id DESC LIMIT 1', [request.deviceHash]),
    ]);
    return {
      now: request.now.office,
      serverTime: request.now.real.toISOString(),
      rooms: rooms.rows.map(toRoom),
      lastBookerName: last.rows[0]?.booker ?? null,
    };
  });
}
