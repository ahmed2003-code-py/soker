-- دفعات معلّقة على حساب الطرف: تخرج من الخزنة فوراً لكن لا تُحتسب على الطرف حتى التأكيد
-- (يدوياً، أو تلقائياً في موعد post_on). أثناء التعليق debit/credit = 0 والمبلغ في pending_*.
ALTER TABLE "ledger_entries"
  ADD COLUMN "pending" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "pending_debit" DECIMAL(18,4),
  ADD COLUMN "pending_credit" DECIMAL(18,4),
  ADD COLUMN "post_on" DATE,
  ADD COLUMN "confirmed_at" TIMESTAMP(3),
  ADD COLUMN "confirmed_by_id" INTEGER;

CREATE INDEX "ledger_entries_pending_post_on_idx" ON "ledger_entries"("pending", "post_on");

ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_confirmed_by_id_fkey"
  FOREIGN KEY ("confirmed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
