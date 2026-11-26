"use client";
import * as React from "react";
import Link from "next/link";
import { Bell, BellRing, CalendarClock } from "lucide-react";
import { الزر } from "@/components/ui/button";
import {
  قائمة_منسدلة,
  مشغل_منسدلة,
  محتوى_منسدلة,
  عنصر_منسدلة,
  فاصل_منسدلة,
} from "@/components/ui/dropdown-menu";
import type { موعد_تحصيل } from "@/lib/payment-reminders";
import { اجلب_تنبيهات_التحصيل } from "@/app/(app)/payment-reminders/actions";
import { جملة_الموعد, يوم_القاهرة_بعد } from "@/components/payment-reminders/reminder-ui";

const فترة_التحديث = 5 * 60_000;

type إذن_الإشعارات = NotificationPermission | "غير_مدعوم";

function إذن_حالي(): إذن_الإشعارات {
  try {
    return typeof window !== "undefined" && "Notification" in window ? Notification.permission : "غير_مدعوم";
  } catch {
    return "غير_مدعوم";
  }
}

/**
 * جرس تنبيهات مواعيد التحصيل في الشريط العلوي.
 * العدد = المواعيد المنتظرة اللي موعدها بكرة أو النهارده أو فات.
 * يتحدّث كل 5 دقائق وعند الرجوع للتاب، ويطلق إشعار جهاز (لو مسموح) مرة واحدة لكل موعد في اليوم.
 */
export function جرس_التنبيهات({ أولية }: { أولية: موعد_تحصيل[] }) {
  const [المواعيد, تعيين_المواعيد] = React.useState(أولية);
  const [إذن, تعيين_إذن] = React.useState<إذن_الإشعارات>("غير_مدعوم");

  React.useEffect(() => تعيين_المواعيد(أولية), [أولية]);

  React.useEffect(() => {
    تعيين_إذن(إذن_حالي());
    const حدّث = () => {
      اجلب_تنبيهات_التحصيل().then(تعيين_المواعيد).catch(() => {});
    };
    const مؤقت = window.setInterval(حدّث, فترة_التحديث);
    const عند_الظهور = () => {
      if (document.visibilityState === "visible") حدّث();
    };
    document.addEventListener("visibilitychange", عند_الظهور);
    return () => {
      window.clearInterval(مؤقت);
      document.removeEventListener("visibilitychange", عند_الظهور);
    };
  }, []);

  // إشعارات الجهاز — مرة لكل موعد/حالة/يوم (المفتاح في localStorage يمنع التكرار بين التابات)
  React.useEffect(() => {
    if (إذن !== "granted") return;
    const اليوم = يوم_القاهرة_بعد(0);
    for (const م of المواعيد) {
      const مفتاح = `soker:reminder-notified:${م.id}:${م.التوقيت}:${اليوم}`;
      try {
        if (localStorage.getItem(مفتاح)) continue;
        localStorage.setItem(مفتاح, "1");
        new Notification(م.التوقيت === "غدا" ? "تنبيه: دفعة بكرة" : "دفعة مستحقة", {
          body: جملة_الموعد(م),
          tag: `soker-reminder-${م.id}`,
          lang: "ar",
          dir: "rtl",
        });
      } catch {
        // بعض المتصفحات (موبايل) لا تدعم new Notification خارج Service Worker — الجرس يكفي
      }
    }
  }, [المواعيد, إذن]);

  async function فعّل_الإشعارات() {
    try {
      تعيين_إذن(await Notification.requestPermission());
    } catch {
      /* غير مدعوم */
    }
  }

  const عاجل = المواعيد.some((م) => م.التوقيت === "اليوم" || م.التوقيت === "متأخر");
  const العدد = المواعيد.length;

  return (
    <قائمة_منسدلة>
      <مشغل_منسدلة asChild>
        <الزر variant="ghost" size="icon" className="relative" title="تنبيهات التحصيل">
          {العدد > 0 ? <BellRing className={`size-5 ${عاجل ? "text-danger" : "text-warning"}`} /> : <Bell className="size-5" />}
          {العدد > 0 && (
            <span
              className={`absolute -top-0.5 -end-0.5 flex min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold leading-[18px] text-white ${
                عاجل ? "bg-danger" : "bg-warning"
              }`}
            >
              {العدد > 99 ? "99+" : العدد}
            </span>
          )}
        </الزر>
      </مشغل_منسدلة>
      <محتوى_منسدلة className="w-80 max-w-[calc(100vw-2rem)]">
        <div className="px-3 py-2 text-sm font-semibold">تنبيهات التحصيل</div>
        <فاصل_منسدلة />
        {العدد === 0 ? (
          <p className="px-3 py-3 text-sm text-muted-foreground">لا توجد دفعات مستحقة النهارده أو بكرة.</p>
        ) : (
          <div className="max-h-80 overflow-y-auto">
            {المواعيد.map((م) => (
              <عنصر_منسدلة key={م.id} asChild>
                <Link href="/dashboard" className="flex items-start gap-2 whitespace-normal">
                  <span
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${
                      م.التوقيت === "غدا" ? "bg-warning" : "bg-danger"
                    }`}
                  />
                  <span className="text-[13px] leading-snug">{جملة_الموعد(م)}</span>
                </Link>
              </عنصر_منسدلة>
            ))}
          </div>
        )}
        <فاصل_منسدلة />
        <عنصر_منسدلة asChild>
          <Link href="/payment-reminders">
            <CalendarClock className="size-4" /> كل مواعيد التحصيل
          </Link>
        </عنصر_منسدلة>
        {إذن === "default" && (
          <عنصر_منسدلة
            onSelect={(e) => {
              e.preventDefault();
              void فعّل_الإشعارات();
            }}
          >
            <BellRing className="size-4" /> تفعيل إشعارات الجهاز
          </عنصر_منسدلة>
        )}
        {إذن === "denied" && (
          <p className="px-3 py-2 text-[11px] text-muted-foreground">إشعارات الجهاز مقفولة من إعدادات المتصفح.</p>
        )}
      </محتوى_منسدلة>
    </قائمة_منسدلة>
  );
}
