ALTER TABLE restaurants
  ADD COLUMN verification_status text NOT NULL DEFAULT 'PENDING'
    CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED')),
  ADD COLUMN cuisine text NOT NULL DEFAULT 'Multi-Cuisine',
  ADD COLUMN address text,
  ADD COLUMN fssai_license text,
  ADD COLUMN verified_at timestamptz,
  ADD COLUMN rejection_reason text;

CREATE INDEX restaurants_verification_idx ON restaurants (verification_status, created_at DESC);
