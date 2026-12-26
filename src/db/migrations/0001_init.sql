-- Users are the identity for every actor. Rider and restaurant rows share the user's id.
CREATE TABLE users (
  id            uuid PRIMARY KEY,
  role          text NOT NULL CHECK (role IN ('customer', 'restaurant', 'rider', 'admin')),
  email         text UNIQUE CHECK (email = lower(email)),
  password_hash text,
  name          text NOT NULL,
  home_lat      double precision CHECK (home_lat BETWEEN -90 AND 90),
  home_lng      double precision CHECK (home_lng BETWEEN -180 AND 180),
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK ((email IS NULL) = (password_hash IS NULL)),
  CHECK ((home_lat IS NULL) = (home_lng IS NULL))
);

CREATE TABLE restaurants (
  id           uuid PRIMARY KEY REFERENCES users (id),
  name         text NOT NULL,
  lat          double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng          double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  prep_minutes integer NOT NULL CHECK (prep_minutes BETWEEN 0 AND 240),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE menu_items (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants (id),
  name          text NOT NULL,
  price         integer NOT NULL CHECK (price > 0),
  UNIQUE (restaurant_id, name)
);

-- load = assigned, unfinished orders + pending offers. The CHECK is the capacity guarantee.
CREATE TABLE riders (
  id         uuid PRIMARY KEY REFERENCES users (id),
  capacity   integer NOT NULL CHECK (capacity BETWEEN 1 AND 20),
  load       integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT riders_load_within_capacity CHECK (load BETWEEN 0 AND capacity)
);

CREATE TABLE orders (
  id                uuid PRIMARY KEY,
  customer_id       uuid NOT NULL REFERENCES users (id),
  restaurant_id     uuid NOT NULL REFERENCES restaurants (id),
  rider_id          uuid REFERENCES riders (id),
  status            text NOT NULL DEFAULT 'PLACED'
    CHECK (status IN ('PLACED', 'ACCEPTED', 'READY', 'PICKED_UP', 'DELIVERED', 'CANCELLED')),
  payment_status    text NOT NULL DEFAULT 'UNPAID'
    CHECK (payment_status IN ('UNPAID', 'PAID', 'REFUND_PENDING')),
  total             integer NOT NULL CHECK (total >= 0),
  currency          text NOT NULL,
  items             jsonb NOT NULL,
  restaurant_name   text NOT NULL,
  pickup_lat        double precision NOT NULL CHECK (pickup_lat BETWEEN -90 AND 90),
  pickup_lng        double precision NOT NULL CHECK (pickup_lng BETWEEN -180 AND 180),
  drop_lat          double precision NOT NULL CHECK (drop_lat BETWEEN -90 AND 90),
  drop_lng          double precision NOT NULL CHECK (drop_lng BETWEEN -180 AND 180),
  drop_address      text,
  prep_minutes      integer NOT NULL,
  idempotency_key   text NOT NULL,
  request_hash      text NOT NULL,
  creation_response jsonb NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  paid_at           timestamptz,
  accepted_at       timestamptz,
  ready_at          timestamptz,
  assigned_at       timestamptz,
  picked_up_at      timestamptz,
  delivered_at      timestamptz,
  cancelled_at      timestamptz,
  CONSTRAINT orders_idempotency UNIQUE (customer_id, idempotency_key),
  CONSTRAINT orders_rider_needed CHECK (status NOT IN ('PICKED_UP', 'DELIVERED') OR rider_id IS NOT NULL),
  CONSTRAINT orders_rider_only_after_ready CHECK (rider_id IS NULL OR status NOT IN ('PLACED', 'ACCEPTED')),
  CONSTRAINT orders_accepted_needs_payment CHECK (status IN ('PLACED', 'CANCELLED') OR payment_status = 'PAID')
);
CREATE INDEX orders_waiting_idx ON orders (ready_at) WHERE status = 'READY' AND rider_id IS NULL;
CREATE INDEX orders_rider_active_idx ON orders (rider_id) WHERE status IN ('READY', 'PICKED_UP');
CREATE INDEX orders_customer_idx ON orders (customer_id, created_at DESC);
CREATE INDEX orders_restaurant_idx ON orders (restaurant_id, created_at DESC);
CREATE INDEX orders_created_idx ON orders (created_at DESC);

CREATE TABLE order_events (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id    uuid NOT NULL REFERENCES orders (id),
  type        text NOT NULL,
  from_status text,
  to_status   text,
  actor_role  text NOT NULL,
  actor_id    uuid,
  data        jsonb NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_events_order_idx ON order_events (order_id, id);

CREATE TABLE offers (
  id          uuid PRIMARY KEY,
  order_id    uuid NOT NULL REFERENCES orders (id),
  rider_id    uuid NOT NULL REFERENCES riders (id),
  status      text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CANCELLED')),
  round       integer NOT NULL,
  distance_m  integer NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  resolved_at timestamptz,
  CHECK ((status = 'PENDING') = (resolved_at IS NULL))
);
-- The two guarantees behind "no order goes to two riders".
CREATE UNIQUE INDEX offers_one_pending_per_order ON offers (order_id) WHERE status = 'PENDING';
CREATE UNIQUE INDEX offers_one_accepted_per_order ON offers (order_id) WHERE status = 'ACCEPTED';
CREATE INDEX offers_rider_pending_idx ON offers (rider_id) WHERE status = 'PENDING';
CREATE INDEX offers_pending_expiry_idx ON offers (expires_at) WHERE status = 'PENDING';
CREATE INDEX offers_order_round_idx ON offers (order_id, round);

-- Search progress for an order that is looking for a rider. The row goes away on accept or cancel.
-- Losing one is harmless: the sweeper starts the search again from round 1.
CREATE TABLE dispatch_state (
  order_id        uuid PRIMARY KEY REFERENCES orders (id),
  round           integer NOT NULL DEFAULT 1,
  misses          integer NOT NULL DEFAULT 0,
  outcome         text NOT NULL CHECK (outcome IN ('OFFERED', 'NO_RIDER', 'ROUND_EXHAUSTED', 'CONTENTION')),
  next_attempt_at timestamptz,
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- The primary key is the provider's event id, which is what makes a replay a no-op.
-- order_id has no foreign key: it is external input, checked when the event is applied.
CREATE TABLE payment_events (
  id          text PRIMARY KEY,
  type        text NOT NULL,
  order_id    uuid,
  amount      integer,
  payload     jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_events_order_idx ON payment_events (order_id);
