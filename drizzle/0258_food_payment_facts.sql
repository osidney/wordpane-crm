-- The kitchen may start preparing an order on CONFIRMED. Only a settled
-- payment belongs in received totals. Historical orders have no exact data.
ALTER TABLE food_order
  ADD COLUMN asaas_status text,
  ADD COLUMN asaas_due_date date,
  ADD COLUMN asaas_credit_date date;
