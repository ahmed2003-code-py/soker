-- تصفير الحساب: علامة قيد التسوية
ALTER TABLE "ledger_entries" ADD COLUMN "write_off" BOOLEAN NOT NULL DEFAULT false;

-- الفاتورة المباشرة الجزئية: الجزء المتبقّي عندنا على بند فاتورة المورد
ALTER TABLE "invoice_lines" ADD COLUMN "kept_qty" DECIMAL(18,4) NOT NULL DEFAULT 0,
ADD COLUMN "kept_weight" DECIMAL(18,4) NOT NULL DEFAULT 0;
