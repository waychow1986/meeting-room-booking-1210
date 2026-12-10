-- 幂等建表脚本：启动时执行。以后改表结构时在这里追加幂等语句。
CREATE TABLE IF NOT EXISTS rooms (
  id          BIGSERIAL PRIMARY KEY,
  name        TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 20 AND name = btrim(name)),
  capacity    INTEGER     NOT NULL CHECK (capacity BETWEEN 1 AND 999),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS rooms_name_live_uq ON rooms (name) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS bookings (
  id            BIGSERIAL PRIMARY KEY,
  room_id       BIGINT      NOT NULL REFERENCES rooms(id),
  booking_date  DATE        NOT NULL,
  start_min     SMALLINT    NOT NULL CHECK (start_min BETWEEN 480 AND 1170 AND start_min % 30 = 0),
  end_min       SMALLINT    NOT NULL CHECK (end_min BETWEEN 510 AND 1200 AND end_min % 30 = 0),
  topic         TEXT        NOT NULL CHECK (char_length(topic) BETWEEN 1 AND 50),
  booker        TEXT        NOT NULL CHECK (char_length(booker) BETWEEN 1 AND 20),
  device_hash   CHAR(64)    NOT NULL,
  status        TEXT        NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelled_at  TIMESTAMPTZ NULL,
  CHECK (end_min > start_min)
);
CREATE INDEX IF NOT EXISTS bookings_room_day_active ON bookings (room_id, booking_date) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS bookings_device_recent ON bookings (device_hash, created_at DESC);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash  CHAR(64)    PRIMARY KEY,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
