"use client";
import * as React from "react";

/**
 * صندوق «حالة الدفع» يظهر دائماً على الشاشة (لأجل زر التحصيل)، لكن طباعته اختيارية حسب المستخدم.
 * الاختيار ينعكس في رابط الصفحة (?payment=1) زي مبدّل الرصيد.
 */
export function مبدّل_طباعة_حالة_الدفع({ children }: { children: React.ReactNode }) {
  const [مطبوع, تعيين_مطبوع] = React.useState(false);

  React.useEffect(() => {
    if (new URL(window.location.href).searchParams.get("payment") === "1") تعيين_مطبوع(true);
  }, []);

  function عند_التبديل(قيمة: boolean) {
    تعيين_مطبوع(قيمة);
    const url = new URL(window.location.href);
    if (قيمة) url.searchParams.set("payment", "1");
    else url.searchParams.delete("payment");
    window.history.replaceState(null, "", url.toString());
  }

  return (
    <>
      <div className={مطبوع ? "" : "print:hidden"}>{children}</div>
      <div className="no-print mt-2 flex items-center gap-2 text-sm text-muted-foreground">
        <input
          type="checkbox"
          id="toggle-payment-print"
          checked={مطبوع}
          onChange={(e) => عند_التبديل(e.target.checked)}
          className="size-4 cursor-pointer rounded accent-primary"
        />
        <label htmlFor="toggle-payment-print" className="cursor-pointer select-none">
          إظهار حالة الدفع في الطباعة
        </label>
      </div>
    </>
  );
}
