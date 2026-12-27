ALTER TABLE orders DROP CONSTRAINT orders_payment_status_check;
ALTER TABLE orders
  ADD CONSTRAINT orders_payment_status_check
    CHECK (payment_status IN ('UNPAID', 'PAID', 'REFUND_PENDING', 'REFUNDED')),
  ADD COLUMN refunded_at timestamptz;
