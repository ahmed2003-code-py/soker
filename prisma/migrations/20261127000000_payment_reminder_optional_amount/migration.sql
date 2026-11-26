-- مبلغ موعد التحصيل اختياري (موعد بلا مبلغ محدد).
-- قيد «المبلغ موجب» يظل سارياً على القيم الموجودة؛ NULL يمرّ منه تلقائياً.
ALTER TABLE "payment_reminders" ALTER COLUMN "amount" DROP NOT NULL;
