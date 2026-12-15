# Smart-Parking-Lot-System

Low-level design and Node.js backend for a multi-floor smart parking lot. It handles vehicle entry and exit, parking spot allocation and fee calculation.

- **Runtime:** Node.js 20+ (ES modules)
- **Framework:** Express 5, the only runtime dependency
- **Persistence model:** PostgreSQL schema in [db/schema.sql](db/schema.sql)
- **Default storage:** an in-memory repository, which can be swapped for a PostgreSQL repository with the same interface
- **Tests:** built-in `node:test` runner, with no extra test libraries

---

## 1. Objective

Design the low-level architecture for a backend system that:

* manages vehicle entry and exit
* allocates parking spaces automatically
* calculates parking fees

---

## 2. Problem Statement

An urban parking lot has multiple floors and many parking spots. The system must:

1. assign a spot automatically, based on the vehicle's size and on what is available
2. track how long each vehicle stays
3. calculate the fee when the vehicle exits

---

## 3. Functional Requirements: How They Are Met

| # | Requirement | Implementation |
|---|-------------|----------------|
| 1 | **Parking Spot Allocation.** Assign a spot automatically, based on vehicle size. | `POST /api/v1/parking/check-in` calls `ParkingLotService.checkIn()`, which delegates to `BestFitAllocationStrategy`. It picks the smallest compatible size, then the nearest floor and spot. |
| 2 | **Check-In and Check-Out.** Record entry and exit times. | Check-in issues a ticket with `entryTime`. `POST /api/v1/parking/check-out` (by `ticketId` or `licensePlate`) stamps `exitTime` and returns a receipt. |
| 3 | **Parking Fee Calculation.** Fee depends on duration and vehicle type. | `DurationBasedFeeCalculator` applies a `RateCard`: an hourly rate and a daily cap per vehicle type, plus a grace period. |
| 4 | **Real-Time Availability Update.** Availability changes as vehicles enter and leave. | `AvailabilityTracker` (an `EventEmitter`) keeps counters per floor and size. `GET /api/v1/availability` returns a snapshot. `GET /api/v1/availability/stream` pushes every change as it happens, using Server-Sent Events. |

---

## 4. Architecture

```
  Entry Gate / ANPR       Exit Gate / Pay Station        Display Boards / Mobile App
         │                         │                          ▲  (SSE stream)
         ▼                         ▼                          │
 ┌──────────────────────────── Express API ────────────────────┴───────────┐
 │  routes  ─►  controllers  ─►  errorHandler (business error → HTTP code)  │
 └──────────────────────────────────┬───────────────────────────────────────┘
                                    ▼
                    ┌───────── ParkingLotService ─────────┐
                    │ checkIn · checkOut · getTicket      │
                    └──┬──────────┬───────────┬─────────┬─┘
                       ▼          ▼           ▼         ▼
        BestFitAllocation   FeeCalculator  Ticket     AvailabilityTracker
        Strategy            (RateCard)     Repository (EventEmitter, counters)
        (min-heaps)                        (in-memory / PostgreSQL)
```

### Project structure

```
├── db/
│   └── schema.sql                      relational data model + reference transactions
├── postman/
│   ├── Smart-Parking-Lot-System.postman_collection.json
│   └── Smart-Parking-Lot-Local.postman_environment.json
├── scripts/
│   └── demo.js                         console walkthrough (npm run demo)
├── src/
│   ├── server.js                       process entry point (npm start)
│   ├── app.js                          Express app factory
│   ├── config/index.js                 port, floor plan, tariff
│   ├── routes/index.js                 URL → controller mapping
│   ├── controllers/
│   │   ├── parkingController.js        check-in / check-out / tickets
│   │   └── availabilityController.js   snapshot + SSE stream
│   ├── middleware/errorHandler.js      consistent JSON errors
│   ├── services/
│   │   ├── ParkingLotService.js        business facade
│   │   └── parkingLotLayout.js         builds spots from a floor plan
│   ├── allocation/
│   │   ├── BestFitAllocationStrategy.js
│   │   └── MinHeap.js
│   ├── fee/
│   │   ├── DurationBasedFeeCalculator.js
│   │   └── RateCard.js
│   ├── availability/AvailabilityTracker.js
│   ├── repositories/InMemoryTicketRepository.js
│   ├── models/                         enums, Vehicle, ParkingSpot, ParkingTicket
│   ├── errors/index.js                 ParkingError hierarchy
│   └── utils/clock.js                  injectable time source
└── tests/                              32 tests: unit, API, concurrency
```

### Design patterns used

| Pattern | Where | Why |
|---------|-------|-----|
| Strategy | `BestFitAllocationStrategy`, `DurationBasedFeeCalculator` | Allocation and pricing policies can change without touching the service |
| Repository | `InMemoryTicketRepository` | Storage can move to PostgreSQL without changing business logic |
| Observer | `AvailabilityTracker` (EventEmitter) | Boards and apps subscribe to spot changes |
| Facade | `ParkingLotService` | One entry point for gates and the API |
| Dependency Injection | service constructor, `clock` | Tests can swap in a simulated clock or a slow repository |

---

## 5. Design Aspects

### 5.1 Data Model

The full DDL is in [db/schema.sql](db/schema.sql).

```
parking_lot 1──* parking_floor 1──* parking_spot
                                         │1
                                         │
vehicle 1──────────────* parking_ticket *┘
                              │1      *│
                              │        └── rate_card (tariff in force at entry)
                              └──0..1 payment
```

| Table | Purpose | Key columns |
|-------|---------|-------------|
| `parking_lot` | A physical site | `id`, `name`, `address` |
| `parking_floor` | Floors of a lot | `lot_id`, `floor_number` (unique per lot) |
| `parking_spot` | Individual spots | `floor_id`, `spot_number`, `size` (SMALL/MEDIUM/LARGE), `status` (AVAILABLE/OCCUPIED/OUT_OF_SERVICE), `version` |
| `vehicle` | Known vehicles | `license_plate` (unique), `type` (MOTORCYCLE/CAR/BUS) |
| `rate_card` | Versioned tariff | `vehicle_type`, `hourly_rate`, `daily_cap`, `grace_minutes`, `effective_from/to` |
| `parking_ticket` | One parking transaction | `vehicle_id`, `spot_id`, `entry_time`, `exit_time`, `fee_amount`, `status` |
| `payment` | Settlement of a ticket | `ticket_id` (unique), `amount`, `method` |

Integrity rules enforced by the database:

* **Partial unique index** `uq_active_ticket_per_vehicle`: a vehicle can have only one `ACTIVE` ticket.
* **Partial unique index** `uq_active_ticket_per_spot`: a spot can belong to only one `ACTIVE` ticket.
* **CHECK constraints**: `exit_time >= entry_time`. A `CLOSED` ticket must have both an exit time and a fee.
* **Partial index** `idx_spot_free_by_size`: the allocation query reads only free spots, already in floor and number order.
* The `v_floor_availability` view gives free and total counts per floor and size.

### 5.2 Spot Allocation Algorithm

**Vehicle-to-spot compatibility**

| Vehicle | Best fit | Fallback (upsizing) |
|---------|----------|---------------------|
| MOTORCYCLE | SMALL | MEDIUM, then LARGE |
| CAR | MEDIUM | LARGE |
| BUS | LARGE | none |

**Data structure:** one **min-heap** of free spots per spot size. Spots are ordered by `(floor, spotNumber)`, so the heap top is always the spot nearest the entrance.

**Algorithm**

```
allocate(vehicle):
    for size in compatibleSpotSizes(vehicle.type):    # smallest first = best fit
        while (spot = freeSpots[size].pop()) exists:  # nearest free spot, O(log n)
            if spot.tryOccupy(vehicle.licensePlate):  # check-and-set
                return spot
    return null                                       # → 409 PARKING_FULL

release(spot, vehicle):
    spot.release(vehicle.licensePlate)                # only the holder can release
    freeSpots[spot.size].push(spot)                   # O(log n)
```

**Why this design**

* **Best fit first** keeps large spots free for buses, and medium spots for cars.
* **Nearest first** reduces driving time inside the lot.
* **Complexity:** allocate and release are O(log n). The number of sizes is a constant (3).
* Upsizing can be switched off with the `ALLOW_UPSIZING=false` environment variable.
* The strategy is a separate class with two methods, `allocate` and `release`. Other policies can replace it, for example EV-charging spots, reserved or VIP spots, or spots closest to the lift.

With PostgreSQL the same algorithm becomes `SELECT ... ORDER BY floor_number, spot_number LIMIT 1 FOR UPDATE SKIP LOCKED`. The reference transaction is in `schema.sql`.

### 5.3 Fee Calculation Logic

| Vehicle | Hourly rate (INR) | Daily cap per 24 h (INR) |
|---------|-------------------|--------------------------|
| MOTORCYCLE | 20 | 200 |
| CAR | 50 | 500 |
| BUS | 100 | 1000 |

Grace period: **10 minutes** (free).

```
duration = exitTime - entryTime
if duration <= gracePeriod:            fee = 0
billableHours  = ceil(duration in hours)        # every started hour is charged, minimum 1
fullDays       = floor(billableHours / 24)
remainingHours = billableHours % 24
fee = fullDays * dailyCap + min(remainingHours * hourlyRate, dailyCap)
```

| Vehicle | Stay | Fee | Reason |
|---------|------|-----|--------|
| CAR | 10 min | 0.00 | within the grace period |
| CAR | 61 min | 100.00 | 2 started hours × 50 |
| MOTORCYCLE / CAR / BUS | 3 h | 60 / 150 / 300 | different rate per type |
| CAR | 15 h | 500.00 | 750 is capped at 500 |
| CAR | 26 h | 600.00 | 1 day (500) + 2 h (100) |
| BUS | 72 h | 3000.00 | 3 × 1000 |

* **No floating-point money.** All amounts are integer minor units (paise). They are formatted as `"150.00"` only in the API response.
* Time comes from an injectable `clock`, so the tests can move time forward by days without waiting.
* With a database, each ticket stores the `rate_card_id` that was in force at entry. A tariff change therefore never re-prices a car that is already parked.

### 5.4 Concurrency Handling

**Node.js model.** Node.js runs JavaScript on a single thread. Many requests are in flight at once, but they interleave only at `await` points. Races therefore happen between awaits, for example while waiting for the database. The design makes each critical state change a **synchronous check-and-set**. A synchronous step cannot be interrupted, and the async steps around it compensate if a later step fails.

| Race condition | Guard in this service | Guard in the database (multiple instances) |
|----------------|-----------------------|--------------------------------------------|
| Two gates receive the same free spot | `heap.pop()` and `spot.tryOccupy()` run synchronously, so the claim is atomic | `SELECT ... FOR UPDATE SKIP LOCKED`, plus `uq_active_ticket_per_spot` |
| The same vehicle checks in at two gates | `repository.saveIfVehicleNotParked()` is an atomic check-and-set. The loser **releases its spot** and gets 409. | `uq_active_ticket_per_vehicle` (unique violation, then rollback) |
| The same ticket is checked out at two exits | `ticket.close()` succeeds only once. The second exit gets 409 `TICKET_ALREADY_CLOSED`: no double billing and no double release. | `UPDATE ... WHERE status = 'ACTIVE'`. The second update affects 0 rows. |
| Saving fails after a spot was claimed | `try/catch` around the save releases the spot | The transaction rolls back |
| A display or listener crashes | Each listener runs in its own `try/catch`, so check-in and check-out continue | Publish after commit (outbox pattern) |

**Scaling out.** Running several Node processes (`cluster`, PM2 or Kubernetes replicas) needs shared state. Use a PostgreSQL repository and the transactions in `db/schema.sql`. Then the database constraints are the final authority, and `SKIP LOCKED` lets each instance take a different free spot without blocking the others. Availability events can be fanned out to all instances through Redis Pub/Sub or PostgreSQL `LISTEN/NOTIFY`.

**Verified by tests.** [tests/concurrency.test.js](tests/concurrency.test.js) uses a repository with a **random 0–3 ms delay on every call**. This imitates database latency, so requests really interleave at the `await` points.

* 500 simultaneous check-ins for 50 spots: exactly 50 succeed, and no spot is assigned twice.
* The same plate at 20 gates at once: exactly 1 ticket is issued, and no spot leaks.
* The same ticket at 20 exits at once: exactly 1 receipt is issued, and the spot is freed once.
* 40 gates run mixed check-in/check-out cycles: at the end every spot is free and every counter is back to capacity.
* Over HTTP: 100 concurrent `POST /check-in` requests never assign the same spot twice.

---

## 6. REST API

Base URL: `http://localhost:3000`

| Method | Path | Body | Success | Description |
|--------|------|------|---------|-------------|
| GET | `/health` | – | 200 | Liveness probe |
| POST | `/api/v1/parking/check-in` | `{ "licensePlate": "MH12AB1234", "vehicleType": "CAR" }` | 201 | Allocates a spot and issues a ticket |
| POST | `/api/v1/parking/check-out` | `{ "ticketId": "TKT-000001" }` or `{ "licensePlate": "MH12AB1234" }` | 200 | Closes the ticket and returns a receipt with the fee |
| GET | `/api/v1/parking/tickets` | – | 200 | Lists the vehicles currently parked |
| GET | `/api/v1/parking/tickets/:ticketId` | – | 200 | Ticket details plus the fee if the vehicle left now |
| GET | `/api/v1/availability` | – | 200 | Free and total spots per floor and size |
| GET | `/api/v1/availability/stream` | – | 200 | Server-Sent Events: a `snapshot` event, then an `availability` event per change |

**Error format:** `{ "error": { "code": "...", "message": "..." } }`

| HTTP | Code | When |
|------|------|------|
| 400 | `VALIDATION_ERROR` | Unknown vehicle type, or a bad or missing licence plate |
| 400 | `INVALID_JSON` | The request body cannot be parsed |
| 404 | `TICKET_NOT_FOUND` | Unknown ticket ID, or no active ticket for the plate |
| 409 | `PARKING_FULL` | No compatible free spot |
| 409 | `VEHICLE_ALREADY_PARKED` | The plate already has an active ticket |
| 409 | `TICKET_ALREADY_CLOSED` | The ticket has already been checked out |

**Example**

```bash
curl -X POST localhost:3000/api/v1/parking/check-in \
     -H "Content-Type: application/json" \
     -d '{"licensePlate":"MH12AB1234","vehicleType":"CAR"}'
```
```json
{
  "ticketId": "TKT-000001",
  "licensePlate": "MH12AB1234",
  "vehicleType": "CAR",
  "spot": { "id": "F0-M-011", "floor": 0, "number": 11, "size": "MEDIUM" },
  "entryTime": "2026-12-15T06:17:19.891Z",
  "status": "ACTIVE"
}
```

```bash
curl -X POST localhost:3000/api/v1/parking/check-out \
     -H "Content-Type: application/json" \
     -d '{"ticketId":"TKT-000001"}'
```
```json
{
  "ticketId": "TKT-000001",
  "...": "...",
  "status": "CLOSED",
  "exitTime": "2026-12-15T08:37:19.891Z",
  "durationMinutes": 140,
  "fee": { "amount": "150.00", "currency": "INR" }
}
```

### Postman collection

The [postman/](postman/) folder contains a ready-to-use collection and a local environment.

1. Start the API with `npm start`.
2. In Postman, choose **Import** and select both files in `postman/`.
3. Select the **Smart-Parking-Lot-Local** environment (`baseUrl = http://localhost:3000`).
4. Run folders 1–5 with the **Collection Runner**, or send requests one by one.

| Folder | Contents |
|--------|----------|
| 1. Health & Availability | Health check, availability snapshot |
| 2. Check-In | Car, motorcycle and bus check-in. Checks that each gets its best-fit size and that availability drops by one. |
| 3. Tickets | Ticket with estimated fee, list of active tickets |
| 4. Check-Out | By ticket ID, by licence plate, then a check that availability is restored |
| 5. Error Scenarios | 400 / 404 / 409 cases: duplicate check-in, double check-out, invalid input, malformed JSON, unknown ticket or route |
| 6. Real-Time Stream (manual) | The SSE stream. It keeps the connection open, so send it manually and leave it out of the Runner. |

Each request includes test assertions. Pre-request scripts generate random licence plates, and check-in responses store ticket IDs in collection variables. The collection can therefore be run repeatedly against the same server.

---

## 7. Check-In / Check-Out Flow

```
CHECK-IN                                         CHECK-OUT
────────                                         ─────────
POST /check-in {plate, type}                     POST /check-out {ticketId | plate}
  │                                                │
  ├─ validate input ──bad──► 400                   ├─ find ticket ──none──► 404
  ├─ already parked? ──yes──► 409                  │
  │                                                ├─ exitTime = now
  ├─ allocate best-fit nearest spot (atomic)       ├─ fee = calculate(type, entry, exit)
  │     └─ none free ──► 409 PARKING_FULL          ├─ ticket.close() ──already──► 409
  │                                                │
  ├─ create ticket (entryTime = now)               ├─ remove from active index
  ├─ save if plate not active (atomic)             ├─ release spot to free pool
  │     └─ lost race ──► release spot, 409         ├─ availability +1 → SSE event
  │                                                │
  ├─ availability −1 → SSE event                   └─► 200 receipt (duration, fee)
  └─► 201 ticket
```

---

## 8. How to Run

```bash
npm install

npm start          # API on http://localhost:3000   (PORT=4000 npm start to change)
npm run dev        # restarts automatically on file changes
npm run demo       # console walkthrough with a simulated clock
npm test           # 32 tests: allocation, fees, service, concurrency, HTTP API
```

Environment variables:

| Variable | Default | Meaning |
|----------|---------|---------|
| `PORT` | `3000` | HTTP port |
| `ALLOW_UPSIZING` | `true` | Allow smaller vehicles into larger spots when the best fit is full |

The default floor plan (3 floors, 155 spots) and the tariff are in [src/config/index.js](src/config/index.js).

---

## 9. Assumptions and Possible Extensions

**Assumptions**

* A vehicle occupies exactly one spot. A bus uses one LARGE spot, not several adjacent spots.
* The licence plate identifies a vehicle. Plates are normalised: spaces are removed and letters converted to upper case.
* Payment is settled at the exit. The receipt carries the amount due.

**Extensions**

* `PostgresTicketRepository` (using `pg`), implementing the same methods as `InMemoryTicketRepository`.
* EV-charging, handicapped and reserved spots: extra spot attributes, plus a custom allocation strategy.
* Advance reservations: a `RESERVED` spot status with a hold expiry.
* Dynamic or peak-hour pricing: an alternative fee calculator.
* Authentication for gate devices (API keys or JWT), rate limiting, and OpenAPI documentation.
