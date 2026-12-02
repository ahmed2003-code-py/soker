"use client";
import * as React from "react";
import { Scale } from "lucide-react";

/**
 * «بالأوزان فقط» — يخفي كل الأسعار والمبالغ من الفاتورة (على الشاشة وفي الطباعة)
 * ويُبقي الأصناف والعدد والوزن، لتسليم الفاتورة للسواق مثلاً.
 * الاختيار ينعكس في رابط الصفحة (?weights=1) فيقرأه شريط الإجراءات عند الإرسال/نسخ الرابط.
 */
export function مبدّل_الأوزان_فقط({ children }: { children: React.ReactNode }) {
  const [مفعّل, تعيين_مفعّل] = React.useState(false);

  React.useEffect(() => {
    if (new URL(window.location.href).searchParams.get("weights") === "1") تعيين_مفعّل(true);
  }, []);

  function عند_التبديل(قيمة: boolean) {
    تعيين_مفعّل(قيمة);
    const url = new URL(window.location.href);
    if (قيمة) url.searchParams.set("weights", "1");
    else url.searchParams.delete("weights");
    window.history.replaceState(null, "", url.toString());
  }

  return (
    <div className={مفعّل ? "weights-only" : ""}>
      <div
        className={`no-print mx-auto mb-3 flex max-w-3xl items-center gap-2 rounded-xl border px-4 py-2.5 text-sm transition-colors ${
          مفعّل ? "border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-900/20 dark:text-amber-200" : "border-border text-muted-foreground"
        }`}
      >
        <input
          type="checkbox"
          id="toggle-weights-only"
          checked={مفعّل}
          onChange={(e) => عند_التبديل(e.target.checked)}
          className="size-4 cursor-pointer rounded accent-primary"
        />
        <label htmlFor="toggle-weights-only" className="flex cursor-pointer select-none items-center gap-1.5">
          <Scale className="size-4" />
          <span className="font-medium">بالأوزان فقط (بدون أسعار)</span>
          <span className="text-[12px] opacity-80">— للطباعة أو الإرسال للسواق</span>
        </label>
      </div>
      {children}
    </div>
  );
}
