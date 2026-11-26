"use client";
import * as React from "react";
import { CalendarClock, Plus } from "lucide-react";
import { الزر } from "@/components/ui/button";
import { الشارة } from "@/components/ui/badge";
import type { موعد_تحصيل } from "@/lib/payment-reminders";
import { أزرار_الموعد, حوار_موعد_تحصيل, تاريخ_الموعد, مبلغ_نصي } from "./reminder-ui";

export function شارة_توقيت({ م }: { م: موعد_تحصيل }) {
  if (م.الحالة === "RECEIVED") return <الشارة variant="success">تم الاستلام</الشارة>;
  if (م.التوقيت === "متأخر") return <الشارة variant="danger">متأخر {م.أيام_التأخير} يوم</الشارة>;
  if (م.التوقيت === "اليوم") return <الشارة variant="danger">النهارده</الشارة>;
  if (م.التوقيت === "غدا") return <الشارة variant="warning">بكرة</الشارة>;
  return <الشارة variant="navy">منتظر</الشارة>;
}

/** قسم «مواعيد التحصيل» في صفحة العميل */
export function مواعيد_العميل({
  العميل,
  المنتظرة,
  المستلمة,
}: {
  العميل: { id: number; الاسم: string };
  المنتظرة: موعد_تحصيل[];
  المستلمة: موعد_تحصيل[];
}) {
  const [إضافة, تعيين_إضافة] = React.useState(false);
  const [عرض_المستلمة, تعيين_عرض_المستلمة] = React.useState(false);

  return (
    <div className="mb-6 card-soft p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <CalendarClock className="size-5 text-primary" /> مواعيد التحصيل
          {المنتظرة.length > 0 && <الشارة variant="navy">{المنتظرة.length}</الشارة>}
        </h2>
        <الزر size="sm" variant="outline" onClick={() => تعيين_إضافة(true)}>
          <Plus className="size-4" /> إضافة موعد تحصيل
        </الزر>
      </div>

      {المنتظرة.length === 0 ? (
        <p className="text-sm text-muted-foreground">لا توجد مواعيد تحصيل منتظرة لهذا العميل.</p>
      ) : (
        <ul className="divide-y divide-border">
          {المنتظرة.map((م) => (
            <صف_موعد key={م.id} م={م} />
          ))}
        </ul>
      )}

      {المستلمة.length > 0 && (
        <div className="mt-3 border-t border-border pt-2">
          <button
            type="button"
            className="text-xs text-primary-blue hover:underline"
            onClick={() => تعيين_عرض_المستلمة((v) => !v)}
          >
            {عرض_المستلمة ? "إخفاء" : "عرض"} آخر المواعيد المستلَمة ({المستلمة.length})
          </button>
          {عرض_المستلمة && (
            <ul className="mt-1 divide-y divide-border opacity-80">
              {المستلمة.map((م) => (
                <صف_موعد key={م.id} م={م} />
              ))}
            </ul>
          )}
        </div>
      )}

      {إضافة && <حوار_موعد_تحصيل عميل_ثابت={العميل} عند_الإغلاق={() => تعيين_إضافة(false)} />}
    </div>
  );
}

function صف_موعد({ م }: { م: موعد_تحصيل }) {
  return (
    <li className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className={م.المبلغ == null ? "text-muted-foreground" : "font-semibold ltr-nums"}>{مبلغ_نصي(م.المبلغ)}</span>
          <span className="text-muted-foreground">يوم</span>
          <span className="ltr-nums">{تاريخ_الموعد(م.تاريخ_الاستحقاق)}</span>
          <شارة_توقيت م={م} />
        </div>
        {م.ملاحظات && <p className="mt-0.5 text-xs text-muted-foreground">{م.ملاحظات}</p>}
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          بواسطة: {م.أنشئ_بواسطة}
          {م.استلم_بواسطة && ` — أكّد الاستلام: ${م.استلم_بواسطة}`}
        </p>
      </div>
      <أزرار_الموعد الموعد={م} النمط="قائمة" رابط_العميل={false} />
    </li>
  );
}
