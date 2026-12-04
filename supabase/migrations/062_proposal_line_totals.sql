-- 062: saved proposal lines must total what the wizard showed.
--
-- Two bugs made the saved proposal (office detail page, customer link, PDF,
-- proposals list, convert-to-job) disagree with the wizard:
--   1. unit_price was numeric(10,2), so a per-sq-ft rate like $0.008 was
--      stored as $0.01 (a 25% overcharge on the line).
--   2. The generated `total` ignored the recurring-frequency discount and the
--      property labor multiplier (complexity / slopes / dogs / obstacles), both
--      of which the wizard applies.
--
-- This widens unit_price, stores the labor multiplier the wizard used on each
-- line, and rebuilds `total` with the same math as lib/proposal-pricing.ts
-- lineTotal(). Safe to run more than once.
--
-- Existing rows: totals of lines with a frequency discount drop to the
-- discounted price the office quoted. Unit prices that were already rounded
-- to cents cannot be recovered here; re-save those proposals if the exact
-- rate matters.

alter table estimate_line_items drop column if exists total;

alter table estimate_line_items alter column unit_price type numeric(12,4);

alter table estimate_line_items
  add column if not exists labor_multiplier numeric(6,4) not null default 1;

alter table estimate_line_items
  add column total numeric(12,2) generated always as (
    round(
      quantity * unit_price * labor_multiplier
        * (1 + coalesce(markup_pct, 0) / 100)
        * (1 - coalesce(discount_pct, 0) / 100)
        * (1 - (case when billing_mode = 'per_month' then 0 else coalesce(frequency_discount_pct, 0) end) / 100),
      2
    )
  ) stored;
