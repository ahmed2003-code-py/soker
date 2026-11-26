"use client";
import * as React from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { ترويسة_الصفحة } from "@/components/page-header";
import { الزر } from "@/components/ui/button";
import { جدول_بيانات, type عمود } from "@/components/data-table";
import type { خيار } from "@/components/combobox";
import { نص_مبلغ } from "@/components/money-text";
import { نص_تاريخ } from "@/components/date-text";
import type { موعد_تحصيل } from "@/lib/payment-reminders";
import { أزرار_الموعد, حوار_موعد_تحصيل, تاريخ_الموعد } from "@/components/payment-reminders/reminder-ui";
import { شارة_توقيت } from "@/components/payment-reminders/party-reminders";

type تبويب = "منتظرة" | "مستلمة";

export function صفحة_المواعيد({
  العملاء,
  المنتظرة,
  المستلمة,
}: {
  العملاء: خيار[];
  المنتظرة: موعد_تحصيل[];
  المستلمة: موعد_تحصيل[];
}) {
  const [إضافة, تعيين_إضافة] = React.useState(false);
  const [تبويب, تعيين_تبويب] = React.useState<تبويب>("منتظرة");
  const منتظرة = تبويب === "منتظرة";

  const الأعمدة: عمود<موعد_تحصيل>[] = [
    {
      المفتاح: "العميل",
      العنوان: "العميل",
      قيمة: (م) => م.اسم_العميل,
      قابل_للفرز: true,
      خلية: (م) => (
        <Link href={`/customers/${م.معرف_العميل}`} className="font-medium text-primary-blue hover:underline">
          {م.اسم_العميل}
        </Link>
      ),
    },
    {
      المفتاح: "المبلغ",
      العنوان: "المبلغ",
      قيمة: (م) => م.المبلغ ?? 0,
      قابل_للفرز: true,
      محاذاة: "end",
      خلية: (م) => (م.المبلغ == null ? <span className="text-muted-foreground">—</span> : <نص_مبلغ القيمة={م.المبلغ} />),
    },
    {
      المفتاح: "التاريخ",
      العنوان: "تاريخ الموعد",
      قيمة: (م) => م.تاريخ_الاستحقاق,
      قابل_للفرز: true,
      خلية: (م) => <span className="ltr-nums">{تاريخ_الموعد(م.تاريخ_الاستحقاق)}</span>,
    },
    {
      المفتاح: "الحالة",
      العنوان: "الحالة",
      قيمة: (م) => م.التوقيت,
      خلية: (م) => <شارة_توقيت م={م} />,
    },
    {
      المفتاح: "ملاحظات",
      العنوان: "ملاحظات",
      قيمة: (م) => م.ملاحظات ?? "",
      مخفي_موبايل: true,
      خلية: (م) => <span className="text-muted-foreground">{م.ملاحظات || "—"}</span>,
    },
    منتظرة
      ? {
          المفتاح: "بواسطة",
          العنوان: "بواسطة",
          قيمة: (م) => م.أنشئ_بواسطة,
          مخفي_موبايل: true,
          خلية: (م) => <span className="text-xs text-muted-foreground">{م.أنشئ_بواسطة}</span>,
        }
      : {
          المفتاح: "الاستلام",
          العنوان: "تأكيد الاستلام",
          قيمة: (م) => م.تاريخ_الاستلام ?? "",
          قابل_للفرز: true,
          خلية: (م) => (
            <span className="text-xs text-muted-foreground">
              {م.استلم_بواسطة ?? "—"} — <نص_تاريخ القيمة={م.تاريخ_الاستلام} مع_الوقت />
            </span>
          ),
        },
  ];

  return (
    <div>
      <ترويسة_الصفحة
        العنوان="مواعيد التحصيل"
        الوصف="مواعيد استلام دفعات من العملاء — تنبيه قبلها بيوم، وتنبيه أحمر يوم الموعد لحد تأكيد الاستلام"
        إجراء={
          <الزر onClick={() => تعيين_إضافة(true)}>
            <Plus className="size-4" /> إضافة موعد تحصيل
          </الزر>
        }
      />

      <div className="mb-4 flex w-fit items-center gap-1.5 rounded-lg border border-border bg-card p-1 text-sm">
        {([
          ["منتظرة", `المنتظرة (${المنتظرة.length})`],
          ["مستلمة", `تم استلامها (${المستلمة.length})`],
        ] as const).map(([قيمة, تسمية]) => (
          <button
            key={قيمة}
            type="button"
            onClick={() => تعيين_تبويب(قيمة)}
            className={`rounded-md px-3 py-1.5 transition ${
              تبويب === قيمة ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-appgray"
            }`}
          >
            {تسمية}
          </button>
        ))}
      </div>

      <جدول_بيانات
        key={تبويب}
        الأعمدة={الأعمدة}
        البيانات={منتظرة ? المنتظرة : المستلمة}
        مفتاح_الصف={(م) => م.id}
        نص_البحث="ابحث باسم العميل أو الملاحظات…"
        رسالة_فراغ={منتظرة ? "لا توجد مواعيد تحصيل منتظرة" : "لا توجد مواعيد مستلَمة بعد"}
        إجراءات_الصف={(م) => <أزرار_الموعد الموعد={م} النمط="قائمة" رابط_العميل={false} العملاء={العملاء} />}
      />

      {إضافة && <حوار_موعد_تحصيل العملاء={العملاء} عند_الإغلاق={() => تعيين_إضافة(false)} />}
    </div>
  );
}
