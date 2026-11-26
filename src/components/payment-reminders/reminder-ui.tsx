"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, CheckCircle2, Pencil, Trash2, Undo2, UserRound } from "lucide-react";
import { الزر } from "@/components/ui/button";
import { الحقل, منطقة_نص } from "@/components/ui/input";
import { العنوان } from "@/components/ui/label";
import {
  الحوار,
  محتوى_الحوار,
  رأس_الحوار,
  عنوان_الحوار,
  تذييل_الحوار,
} from "@/components/ui/dialog";
import { قائمة_اختيار, type خيار } from "@/components/combobox";
import { منتقي_تاريخ } from "@/components/date-picker";
import { حوار_تأكيد } from "@/components/confirm-dialog";
import { useإشعار } from "@/components/ui/toast";
import { تنسيق_مبلغ } from "@/lib/money";
import { تنسيق_تاريخ } from "@/lib/date";
import type { موعد_تحصيل } from "@/lib/payment-reminders";
import {
  أضف_موعد_تحصيل,
  عدّل_موعد_تحصيل,
  أجّل_موعد_تحصيل,
  أكّد_استلام_موعد,
  أرجع_موعد_للانتظار,
  احذف_موعد_تحصيل,
} from "@/app/(app)/payment-reminders/actions";

/** تاريخ اليوم بتوقيت القاهرة + n يوم بصيغة yyyy-MM-dd */
export function يوم_القاهرة_بعد(أيام: number): string {
  const اليوم = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
  const [س, ش, ي] = اليوم.split("-").map(Number);
  return new Date(Date.UTC(س, ش - 1, ي + أيام)).toISOString().slice(0, 10);
}

/** عرض تاريخ الموعد (yyyy-MM-dd) كـ dd/mm/yyyy */
export function تاريخ_الموعد(ت: string): string {
  return تنسيق_تاريخ(`${ت}T12:00:00Z`);
}

export const مبلغ_نصي = (v: number | null) => (v == null ? "بدون مبلغ محدد" : `${تنسيق_مبلغ(v)} ج.م`);

/** «50,000.00 ج.م» أو «دفعة» لو الموعد بلا مبلغ — للجمل */
const مبلغ_الجملة = (v: number | null) => (v == null ? "دفعة" : مبلغ_نصي(v));

/** جملة التنبيه بلغة بسيطة حسب توقيت الموعد */
export function جملة_الموعد(م: موعد_تحصيل): string {
  switch (م.التوقيت) {
    case "غدا":
      return `بكرة المفروض تستلم ${مبلغ_الجملة(م.المبلغ)} من «${م.اسم_العميل}»`;
    case "اليوم":
      return `النهارده المفروض «${م.اسم_العميل}» يدفع ${مبلغ_الجملة(م.المبلغ)} — استلمت الدفعة؟`;
    case "متأخر":
      return `من ${م.أيام_التأخير === 1 ? "يوم" : م.أيام_التأخير === 2 ? "يومين" : `${م.أيام_التأخير} أيام`} (${تاريخ_الموعد(م.تاريخ_الاستحقاق)}) كان المفروض «${م.اسم_العميل}» يدفع ${مبلغ_الجملة(م.المبلغ)} — استلمت الدفعة؟`;
    default:
      return `موعد تحصيل ${مبلغ_الجملة(م.المبلغ)} من «${م.اسم_العميل}» يوم ${تاريخ_الموعد(م.تاريخ_الاستحقاق)}`;
  }
}

// ─── حوار إضافة/تعديل موعد ──────────────────────────────────────────────
export function حوار_موعد_تحصيل({
  العملاء,
  عميل_ثابت,
  الموعد,
  عند_الإغلاق,
}: {
  /** قائمة العملاء للاختيار (صفحة المواعيد) — تُتجاهل عند تمرير عميل_ثابت */
  العملاء?: خيار[];
  /** من صفحة العميل: العميل محدّد مسبقاً */
  عميل_ثابت?: { id: number; الاسم: string };
  /** للتعديل */
  الموعد?: موعد_تحصيل | null;
  عند_الإغلاق: () => void;
}) {
  const router = useRouter();
  const إشعار = useإشعار();
  const [عميل, تعيين_عميل] = React.useState<string>(
    الموعد ? String(الموعد.معرف_العميل) : عميل_ثابت ? String(عميل_ثابت.id) : ""
  );
  const [مبلغ, تعيين_مبلغ] = React.useState(الموعد?.المبلغ != null ? String(الموعد.المبلغ) : "");
  const [تاريخ, تعيين_تاريخ] = React.useState(الموعد?.تاريخ_الاستحقاق ?? يوم_القاهرة_بعد(1));
  const [ملاحظات, تعيين_ملاحظات] = React.useState(الموعد?.ملاحظات ?? "");
  const [جارٍ, تعيين_جارٍ] = React.useState(false);

  async function حفظ() {
    if (!عميل) return إشعار.خطأ("اختر العميل");
    if (!تاريخ) return إشعار.خطأ("اختر تاريخ الموعد");
    تعيين_جارٍ(true);
    const بيانات = {
      معرف_العميل: Number(عميل),
      المبلغ: مبلغ.trim() || null,
      تاريخ_الاستحقاق: تاريخ,
      ملاحظات: ملاحظات.trim() || null,
    };
    const r = الموعد ? await عدّل_موعد_تحصيل(الموعد.id, بيانات) : await أضف_موعد_تحصيل(بيانات);
    تعيين_جارٍ(false);
    if (!r.نجاح) return إشعار.خطأ(r.رسالة);
    إشعار.نجاح(r.رسالة ?? "تم الحفظ");
    عند_الإغلاق();
    router.refresh();
  }

  const اسم_ثابت = عميل_ثابت?.الاسم ?? (الموعد && !العملاء ? الموعد.اسم_العميل : null);

  return (
    <الحوار open onOpenChange={(o) => !o && عند_الإغلاق()}>
      <محتوى_الحوار className="max-w-md">
        <رأس_الحوار>
          <عنوان_الحوار className="flex items-center gap-2">
            <CalendarClock className="size-5 text-primary" />
            {الموعد ? "تعديل موعد التحصيل" : "إضافة موعد تحصيل"}
          </عنوان_الحوار>
        </رأس_الحوار>
        <p className="rounded-lg bg-appgray px-3 py-2 text-[12px] text-muted-foreground">
          هيوصلك تنبيه قبل الموعد بيوم، ويوم الموعد يظهر تنبيه أحمر في الرئيسية لحد ما تأكّد إنك استلمت الدفعة.
        </p>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void حفظ();
          }}
        >
          <div className="space-y-1.5">
            <العنوان مطلوب>العميل</العنوان>
            {اسم_ثابت ? (
              <div className="flex h-10 items-center gap-2 rounded-lg border border-border bg-appgray px-3 text-sm">
                <UserRound className="size-4 text-muted-foreground" /> {اسم_ثابت}
              </div>
            ) : (
              <قائمة_اختيار
                الخيارات={العملاء ?? []}
                القيمة={عميل}
                عند_التغيير={تعيين_عميل}
                نص_بديل="اختر العميل…"
                نص_البحث="ابحث باسم العميل…"
                autoFocus={!الموعد}
              />
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <العنوان>المبلغ <span className="font-normal text-muted-foreground">(اختياري)</span></العنوان>
              <الحقل
                autoFocus={!!اسم_ثابت}
                selectOnFocus
                inputMode="decimal"
                className="ltr-nums"
                value={مبلغ}
                onChange={(e) => تعيين_مبلغ(e.target.value)}
                placeholder="لو مش معروف سيبه فاضي"
              />
            </div>
            <div className="space-y-1.5">
              <العنوان مطلوب>تاريخ الموعد</العنوان>
              <منتقي_تاريخ القيمة={تاريخ} عند_التغيير={تعيين_تاريخ} />
            </div>
          </div>
          <div className="space-y-1.5">
            <العنوان>ملاحظات <span className="font-normal text-muted-foreground">(اختياري)</span></العنوان>
            <منطقة_نص value={ملاحظات} onChange={(e) => تعيين_ملاحظات(e.target.value)} placeholder="مثلاً: باقي فاتورة 5651 — كاش" />
          </div>
          <تذييل_الحوار>
            <الزر type="submit" variant="success" disabled={جارٍ}>
              {جارٍ ? "جارٍ الحفظ…" : "حفظ"}
            </الزر>
            <الزر type="button" variant="outline" onClick={عند_الإغلاق}>إلغاء</الزر>
          </تذييل_الحوار>
        </form>
      </محتوى_الحوار>
    </الحوار>
  );
}

// ─── حوار التأجيل ─────────────────────────────────────────────────────────
function حوار_تأجيل({ الموعد, عند_الإغلاق }: { الموعد: موعد_تحصيل; عند_الإغلاق: () => void }) {
  const router = useRouter();
  const إشعار = useإشعار();
  const [تاريخ, تعيين_تاريخ] = React.useState(يوم_القاهرة_بعد(1));
  const [جارٍ, تعيين_جارٍ] = React.useState(false);

  async function حفظ() {
    تعيين_جارٍ(true);
    const r = await أجّل_موعد_تحصيل(الموعد.id, { تاريخ_الاستحقاق: تاريخ });
    تعيين_جارٍ(false);
    if (!r.نجاح) return إشعار.خطأ(r.رسالة);
    إشعار.نجاح(r.رسالة ?? "تم التأجيل");
    عند_الإغلاق();
    router.refresh();
  }

  return (
    <الحوار open onOpenChange={(o) => !o && عند_الإغلاق()}>
      <محتوى_الحوار className="max-w-sm">
        <رأس_الحوار>
          <عنوان_الحوار className="flex items-center gap-2">
            <CalendarClock className="size-5 text-warning" /> تأجيل موعد الدفعة
          </عنوان_الحوار>
        </رأس_الحوار>
        <p className="text-sm text-muted-foreground">
          «{الموعد.اسم_العميل}» — {مبلغ_نصي(الموعد.المبلغ)} (كان يوم {تاريخ_الموعد(الموعد.تاريخ_الاستحقاق)})
        </p>
        <div className="space-y-1.5">
          <العنوان مطلوب>الموعد الجديد</العنوان>
          <منتقي_تاريخ القيمة={تاريخ} عند_التغيير={تعيين_تاريخ} />
        </div>
        <تذييل_الحوار>
          <الزر variant="blue" onClick={حفظ} disabled={جارٍ}>
            {جارٍ ? "جارٍ الحفظ…" : "تأجيل"}
          </الزر>
          <الزر variant="outline" onClick={عند_الإغلاق}>إلغاء</الزر>
        </تذييل_الحوار>
      </محتوى_الحوار>
    </الحوار>
  );
}

// ─── أزرار الموعد ─────────────────────────────────────────────────────────
/**
 * «مستحق»: تم الاستلام + تأجيل + حساب العميل (الرئيسية/الجرس).
 * «قائمة»: تم الاستلام + تعديل + حذف (للمنتظر) أو إرجاع + حذف (للمستلَم).
 */
export function أزرار_الموعد({
  الموعد,
  النمط,
  رابط_العميل = true,
  العملاء,
}: {
  الموعد: موعد_تحصيل;
  النمط: "مستحق" | "قائمة";
  رابط_العميل?: boolean;
  العملاء?: خيار[];
}) {
  const router = useRouter();
  const إشعار = useإشعار();
  const [حوار, تعيين_حوار] = React.useState<null | "استلام" | "تأجيل" | "تعديل" | "حذف">(null);
  const [جارٍ, تعيين_جارٍ] = React.useState(false);
  const منتظر = الموعد.الحالة === "PENDING";

  async function نفّذ(عملية: () => Promise<{ نجاح: boolean; رسالة?: string }>) {
    تعيين_جارٍ(true);
    const r = await عملية();
    تعيين_جارٍ(false);
    if (!r.نجاح) return إشعار.خطأ(r.رسالة ?? "حدث خطأ");
    إشعار.نجاح(r.رسالة ?? "تم");
    تعيين_حوار(null);
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {منتظر ? (
        <الزر size="sm" variant="success" onClick={() => تعيين_حوار("استلام")} disabled={جارٍ}>
          <CheckCircle2 className="size-4" /> تم الاستلام
        </الزر>
      ) : (
        <الزر size="sm" variant="outline" onClick={() => نفّذ(() => أرجع_موعد_للانتظار(الموعد.id))} disabled={جارٍ}>
          <Undo2 className="size-4" /> إرجاع للانتظار
        </الزر>
      )}
      {منتظر && النمط === "مستحق" && (
        <الزر size="sm" variant="outline" onClick={() => تعيين_حوار("تأجيل")}>
          <CalendarClock className="size-4" /> تأجيل
        </الزر>
      )}
      {منتظر && النمط === "قائمة" && (
        <الزر size="sm" variant="ghost" title="تعديل" onClick={() => تعيين_حوار("تعديل")}>
          <Pencil className="size-4" />
        </الزر>
      )}
      {رابط_العميل && (
        <الزر size="sm" variant="ghost" asChild>
          <Link href={`/customers/${الموعد.معرف_العميل}`}>
            <UserRound className="size-4" /> حساب العميل
          </Link>
        </الزر>
      )}
      {النمط === "قائمة" && (
        <الزر size="sm" variant="ghost" title="حذف" className="text-danger hover:text-danger" onClick={() => تعيين_حوار("حذف")}>
          <Trash2 className="size-4" />
        </الزر>
      )}

      <حوار_تأكيد
        مفتوح={حوار === "استلام"}
        عند_التغيير={(o) => !o && تعيين_حوار(null)}
        خطر={false}
        العنوان="تأكيد استلام الدفعة"
        الوصف={`استلمت ${مبلغ_الجملة(الموعد.المبلغ)} من «${الموعد.اسم_العميل}»؟ التنبيه هيختفي بعد التأكيد.`}
        تفاصيل={
          <p className="rounded-lg border border-warning/30 bg-warning-soft/40 px-3 py-2 text-[12px]">
            التأكيد بيقفل التنبيه بس — لو لسه ما سجّلتش الدفعة في حساب العميل/الخزنة، سجّلها من{" "}
            <Link href={`/customers/${الموعد.معرف_العميل}`} className="font-medium text-primary-blue underline">
              صفحة العميل
            </Link>
            .
          </p>
        }
        نص_التأكيد="أيوه، استلمتها"
        عند_التأكيد={() => نفّذ(() => أكّد_استلام_موعد(الموعد.id))}
      />
      <حوار_تأكيد
        مفتوح={حوار === "حذف"}
        عند_التغيير={(o) => !o && تعيين_حوار(null)}
        العنوان="حذف موعد التحصيل"
        الوصف={`حذف موعد «${الموعد.اسم_العميل}» (${مبلغ_نصي(الموعد.المبلغ)} — ${تاريخ_الموعد(الموعد.تاريخ_الاستحقاق)})؟`}
        نص_التأكيد="حذف"
        عند_التأكيد={() => نفّذ(() => احذف_موعد_تحصيل(الموعد.id))}
      />
      {حوار === "تأجيل" && <حوار_تأجيل الموعد={الموعد} عند_الإغلاق={() => تعيين_حوار(null)} />}
      {حوار === "تعديل" && (
        <حوار_موعد_تحصيل
          الموعد={الموعد}
          العملاء={العملاء}
          عند_الإغلاق={() => تعيين_حوار(null)}
        />
      )}
    </div>
  );
}
