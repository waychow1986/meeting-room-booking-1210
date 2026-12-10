// 数据库行 → 接口里的 Booking 对象。
import { fmtMin, hasStarted } from './time.js';

export const BOOKING_COLUMNS = `b.id, b.room_id, r.name AS room_name, b.booking_date, b.start_min, b.end_min,
  b.topic, b.booker, b.status, b.device_hash, b.created_at`;

export function toBooking(row, request) {
  const mine = row.device_hash === request.deviceHash;
  const started = hasStarted(row.booking_date, row.start_min, request.now.office);
  return {
    id: row.id,
    roomId: row.room_id,
    roomName: row.room_name,
    date: row.booking_date,
    start: fmtMin(row.start_min),
    end: fmtMin(row.end_min),
    topic: row.topic,
    booker: row.booker,
    status: row.status,
    mine,
    started,
    cancellable: mine && !started && row.status === 'active',
    createdAt: new Date(row.created_at).toISOString(),
  };
}
