-- =====================================================================
-- Smart Parking Lot System - relational schema (PostgreSQL 14+)
-- =====================================================================

CREATE TYPE vehicle_type  AS ENUM ('MOTORCYCLE', 'CAR', 'BUS');
CREATE TYPE spot_size     AS ENUM ('SMALL', 'MEDIUM', 'LARGE');
CREATE TYPE spot_status   AS ENUM ('AVAILABLE', 'OCCUPIED', 'OUT_OF_SERVICE');
CREATE TYPE ticket_status AS ENUM ('ACTIVE', 'CLOSED');

-- ---------------------------------------------------------------------
-- Physical layout
-- ---------------------------------------------------------------------
CREATE TABLE parking_lot (
    id          BIGSERIAL    PRIMARY KEY,
    name        VARCHAR(100) NOT NULL,
    address     VARCHAR(255),
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE parking_floor (
    id            BIGSERIAL PRIMARY KEY,
    lot_id        BIGINT    NOT NULL REFERENCES parking_lot(id),
    floor_number  INT       NOT NULL,
    UNIQUE (lot_id, floor_number)
);

CREATE TABLE parking_spot (
    id           BIGSERIAL   PRIMARY KEY,
    floor_id     BIGINT      NOT NULL REFERENCES parking_floor(id),
    spot_code    VARCHAR(20) NOT NULL,            -- e.g. F0-M-003
    spot_number  INT         NOT NULL,
    size         spot_size   NOT NULL,
    status       spot_status NOT NULL DEFAULT 'AVAILABLE',
    version      BIGINT      NOT NULL DEFAULT 0,  -- optimistic locking
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (floor_id, spot_number),
    UNIQUE (spot_code)
);

-- Allocation query scans free spots of one size in (floor, number) order.
CREATE INDEX idx_spot_free_by_size
    ON parking_spot (size, floor_id, spot_number)
    WHERE status = 'AVAILABLE';

-- ---------------------------------------------------------------------
-- Vehicles
-- ---------------------------------------------------------------------
CREATE TABLE vehicle (
    id             BIGSERIAL    PRIMARY KEY,
    license_plate  VARCHAR(20)  NOT NULL UNIQUE,  -- stored upper-case, trimmed
    type           vehicle_type NOT NULL,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Tariff
-- ---------------------------------------------------------------------
CREATE TABLE rate_card (
    id              BIGSERIAL     PRIMARY KEY,
    vehicle_type    vehicle_type  NOT NULL,
    hourly_rate     NUMERIC(10,2) NOT NULL CHECK (hourly_rate >= 0),
    daily_cap       NUMERIC(10,2) NOT NULL CHECK (daily_cap >= 0),
    grace_minutes   INT           NOT NULL DEFAULT 10,
    effective_from  TIMESTAMPTZ   NOT NULL,
    effective_to    TIMESTAMPTZ,
    UNIQUE (vehicle_type, effective_from)
);

-- ---------------------------------------------------------------------
-- Parking transactions
-- ---------------------------------------------------------------------
CREATE TABLE parking_ticket (
    id            BIGSERIAL     PRIMARY KEY,
    ticket_code   VARCHAR(20)   NOT NULL UNIQUE,
    vehicle_id    BIGINT        NOT NULL REFERENCES vehicle(id),
    spot_id       BIGINT        NOT NULL REFERENCES parking_spot(id),
    rate_card_id  BIGINT        NOT NULL REFERENCES rate_card(id), -- tariff in force at entry
    entry_time    TIMESTAMPTZ   NOT NULL,
    exit_time     TIMESTAMPTZ,
    fee_amount    NUMERIC(10,2),
    status        ticket_status NOT NULL DEFAULT 'ACTIVE',
    CHECK (exit_time IS NULL OR exit_time >= entry_time),
    CHECK ((status = 'ACTIVE' AND exit_time IS NULL     AND fee_amount IS NULL)
        OR (status = 'CLOSED' AND exit_time IS NOT NULL AND fee_amount IS NOT NULL))
);

-- Concurrency guards enforced by the database itself:
--   a vehicle can hold at most one active ticket,
--   a spot can be referenced by at most one active ticket.
CREATE UNIQUE INDEX uq_active_ticket_per_vehicle ON parking_ticket (vehicle_id) WHERE status = 'ACTIVE';
CREATE UNIQUE INDEX uq_active_ticket_per_spot    ON parking_ticket (spot_id)    WHERE status = 'ACTIVE';
CREATE INDEX idx_ticket_entry_time ON parking_ticket (entry_time);

CREATE TABLE payment (
    id          BIGSERIAL     PRIMARY KEY,
    ticket_id   BIGINT        NOT NULL UNIQUE REFERENCES parking_ticket(id),
    amount      NUMERIC(10,2) NOT NULL,
    method      VARCHAR(20)   NOT NULL,           -- CASH, CARD, UPI, ...
    paid_at     TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Real-time availability view (feeds display boards / APIs)
-- ---------------------------------------------------------------------
CREATE VIEW v_floor_availability AS
SELECT f.lot_id,
       f.floor_number,
       s.size,
       COUNT(*) FILTER (WHERE s.status = 'AVAILABLE') AS free_spots,
       COUNT(*)                                       AS total_spots
FROM parking_spot s
JOIN parking_floor f ON f.id = s.floor_id
GROUP BY f.lot_id, f.floor_number, s.size;


-- =====================================================================
-- Reference transactions
-- =====================================================================

-- CHECK-IN (one transaction). Best fit: :size iterates the compatible
-- sizes smallest-first until a row is returned.
--
-- BEGIN;
--   SELECT s.id
--     FROM parking_spot s
--     JOIN parking_floor f ON f.id = s.floor_id
--    WHERE s.status = 'AVAILABLE' AND s.size = :size AND f.lot_id = :lot_id
--    ORDER BY f.floor_number, s.spot_number
--    LIMIT 1
--    FOR UPDATE OF s SKIP LOCKED;          -- concurrent gates skip each other's rows
--
--   UPDATE parking_spot
--      SET status = 'OCCUPIED', version = version + 1, updated_at = now()
--    WHERE id = :spot_id;
--
--   INSERT INTO parking_ticket (ticket_code, vehicle_id, spot_id, rate_card_id, entry_time)
--   VALUES (:code, :vehicle_id, :spot_id, :rate_card_id, now());
--   -- unique violation on uq_active_ticket_per_vehicle => ROLLBACK, vehicle already inside
-- COMMIT;

-- CHECK-OUT (one transaction).
--
-- BEGIN;
--   UPDATE parking_ticket
--      SET status = 'CLOSED', exit_time = now(), fee_amount = :fee
--    WHERE id = :ticket_id AND status = 'ACTIVE'
--   RETURNING spot_id;                     -- 0 rows => already checked out
--
--   UPDATE parking_spot
--      SET status = 'AVAILABLE', version = version + 1, updated_at = now()
--    WHERE id = :spot_id;
-- COMMIT;
