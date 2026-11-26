"use client";
import { AlertOctagon, BellRing } from "lucide-react";
import type { موعد_تحصيل } from "@/lib/payment-reminders";
import { أزرار_الموعد, جملة_الموعد } from "./reminder-ui";

function عنصر({ م, لون }: { م: موعد_تحصيل; لون: "danger" | "warning" }) {
  return (
    <li
      className={`flex flex-col gap-2 rounded-lg border bg-card p-3 sm:flex-row sm:items-center sm:justify-between ${
        لون === "danger" ? "border-danger/30" : "border-warning/30"
      }`}
    >
      <div className="min-w-0">
        <p className={`font-semibold ${لون === "danger" ? "text-danger" : "text-foreground"}`}>{جملة_الموعد(م)}</p>
        {م.ملاحظات && <p className="mt-0.5 text-xs text-muted-foreground">{م.ملاحظات}</p>}
      </div>
      <أزرار_الموعد الموعد={م} النمط="مستحق" />
    </li>
  );
}

/**
 * تنبيهات مواعيد التحصيل في الرئيسية:
 * أحمر = موعدها النهارده أو فات (يفضل ظاهر لحد «تم الاستلام») — كهرماني = موعدها بكرة.
 */
export function تنبيهات_التحصيل({ المواعيد }: { المواعيد: موعد_تحصيل[] }) {
  const مستحقة = المواعيد.filter((م) => م.التوقيت === "اليوم" || م.التوقيت === "متأخر");
  const غدا = المواعيد.filter((م) => م.التوقيت === "غدا");
  if (مستحقة.length === 0 && غدا.length === 0) return null;

  return (
    <div className="space-y-3">
      {مستحقة.length > 0 && (
        <section className="rounded-xl border-2 border-danger/40 bg-danger-soft/60 p-4" role="alert">
          <h3 className="mb-3 flex items-center gap-2 font-bold text-danger">
            <AlertOctagon className="size-5" />
            دفعات كان المفروض تتحصّل ({مستحقة.length})
          </h3>
          <ul className="space-y-2">
            {مستحقة.map((م) => (
              <عنصر key={م.id} م={م} لون="danger" />
            ))}
          </ul>
        </section>
      )}
      {غدا.length > 0 && (
        <section className="rounded-xl border border-warning/40 bg-warning-soft/40 p-4">
          <h3 className="mb-3 flex items-center gap-2 font-semibold text-warning">
            <BellRing className="size-5" />
            تنبيه: دفعات بكرة ({غدا.length})
          </h3>
          <ul className="space-y-2">
            {غدا.map((م) => (
              <عنصر key={م.id} م={م} لون="warning" />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
