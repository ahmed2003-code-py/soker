"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, CheckCircle2, Hourglass, Zap } from "lucide-react";
import { الزر } from "@/components/ui/button";
import { العنوان } from "@/components/ui/label";
import { الحوار, محتوى_الحوار, رأس_الحوار, عنوان_الحوار, تذييل_الحوار } from "@/components/ui/dialog";
import { منتقي_تاريخ } from "@/components/date-picker";
import { useإشعار } from "@/components/ui/toast";
import { تنسيق_مبلغ } from "@/lib/money";
import { تنسيق_تاريخ } from "@/lib/date";
import type { وضع_الاحتساب } from "@/lib/schemas/pending";
import type { دفعة_معلّقة } from "@/lib/pending-payments";
import { غيّر_احتساب_دفعة } from "@/app/(app)/_parties/actions";
import { يوم_القاهرة_بعد } from "@/components/payment-reminders/reminder-ui";

/** yyyy-MM-dd → dd/mm/yyyy */
function عرض_يوم(ي: string): string {
  const [س, ش, د] = ي.split("-");
  return `${د}/${ش}/${س}`;
}

/** نص حالة الدفعة المعلّقة: «تُحتسب يوم …» أو «بانتظار التأكيد» */
export function نص_التعليق(موعد: string | null): string {
  return موعد ? `تُحتسب تلقائياً يوم ${عرض_يوم(موعد)}` : "معلّقة — بانتظار التأكيد";
}

/** شارة صغيرة تُلحق ببيان القيد المعلّق في كشف الحساب */
export function شارة_معلّقة({ موعد }: { موعد: string | null }) {
  return (
    <span className="mt-1 flex w-fit items-center gap-1 whitespace-nowrap rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
      <Hourglass className="size-3" />
      {نص_التعليق(موعد)}
    </span>
  );
}

type نوع_طرف = "CUSTOMER" | "SUPPLIER";
const اسم_الجهة = (ن: نوع_طرف) => (ن === "CUSTOMER" ? "العميل" : "المورد");

/** شرح أثر التعليق: الخزنة/الشيك يتسجّلوا فوراً، والحساب يستنى */
function شرح_التعليق(ن: نوع_طرف, شيكات: boolean): string {
  if (شيكات) {
    return ن === "CUSTOMER"
      ? "الشيكات متسجّلة إنها اتسلّمت، لكن مش هتنزل من حساب العميل («معلّقة»)"
      : "الشيكات متسجّلة إنها راحت للمورد، لكن مش هتتحسب على حسابه («معلّقة»)";
  }
  return ن === "CUSTOMER"
    ? "الفلوس هتدخل الخزنة دلوقتي، وهتظهر في حساب العميل «معلّقة» من غير ما تنزّل مديونيته"
    : "الفلوس هتتخصم من الخزنة دلوقتي، وهتظهر في حساب المورد «معلّقة» من غير ما تأثر على رصيده";
}

/**
 * اختيار «متى تُحتسب الدفعة على حساب الطرف» — الآن / معلّقة لحد التأكيد / في يوم محدد.
 * الخزنة (أو حالة الشيك) بتتسجّل فوراً في كل الحالات — التعليق على حساب الطرف بس.
 */
export function اختيار_الاحتساب({
  الوضع,
  عند_تغيير_الوضع,
  التاريخ,
  عند_تغيير_التاريخ,
  بدون_الآن = false,
  نوع_الطرف = "SUPPLIER",
  شيكات = false,
}: {
  الوضع: وضع_الاحتساب;
  عند_تغيير_الوضع: (و: وضع_الاحتساب) => void;
  التاريخ: string;
  عند_تغيير_التاريخ: (ت: string) => void;
  بدون_الآن?: boolean;
  نوع_الطرف?: نوع_طرف;
  شيكات?: boolean;
}) {
  const خيارات: { قيمة: وضع_الاحتساب; تسمية: string; أيقونة: React.ReactNode }[] = [
    ...(بدون_الآن ? [] : [{ قيمة: "الآن" as const, تسمية: "تُحتسب الآن", أيقونة: <Zap className="size-4" /> }]),
    { قيمة: "معلّق", تسمية: "معلّقة لحد التأكيد", أيقونة: <Hourglass className="size-4" /> },
    { قيمة: "في_تاريخ", تسمية: "في يوم محدد", أيقونة: <CalendarClock className="size-4" /> },
  ];
  return (
    <div className="space-y-2">
      <div role="radiogroup" className="grid gap-2 sm:grid-cols-3">
        {خيارات.map((خ) => {
          const مختار = الوضع === خ.قيمة;
          return (
            <button
              key={خ.قيمة}
              type="button"
              role="radio"
              aria-checked={مختار}
              onClick={() => {
                عند_تغيير_الوضع(خ.قيمة);
                if (خ.قيمة === "في_تاريخ" && !التاريخ) عند_تغيير_التاريخ(يوم_القاهرة_بعد(1));
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-sm font-medium transition-colors ${
                مختار
                  ? خ.قيمة === "الآن"
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-amber-400 bg-amber-50 text-amber-900 dark:bg-amber-900/20 dark:text-amber-200"
                  : "border-border bg-card text-muted-foreground hover:bg-appgray"
              }`}
            >
              {خ.أيقونة}
              {خ.تسمية}
            </button>
          );
        })}
      </div>
      {الوضع === "في_تاريخ" && (
        <div className="space-y-1.5">
          <العنوان مطلوب>يوم الاحتساب على الحساب</العنوان>
          <منتقي_تاريخ القيمة={التاريخ} عند_التغيير={عند_تغيير_التاريخ} />
        </div>
      )}
      {الوضع !== "الآن" && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
          {شرح_التعليق(نوع_الطرف, شيكات)}
          {الوضع === "في_تاريخ" ? " — وهتتحسب لوحدها في اليوم اللي اخترته." : " — لحد ما تدوس «احتساب»."}
        </p>
      )}
    </div>
  );
}

/**
 * حوار تغيير احتساب دفعة قائمة:
 * معلّقة ← «احتسب الآن» (بيوم تختاره) / تغيير الموعد / إلغاء الموعد (معلّقة لحد التأكيد).
 * محتسبة ← تعليقها (معلّقة / في يوم محدد).
 */
export function حوار_احتساب_دفعة({
  معرف_القيد,
  معرفات_القيود,
  معلّقة,
  موعد_حالي,
  المبلغ,
  اسم_الطرف,
  نوع_الطرف = "SUPPLIER",
  شيكات = false,
  عند_الإغلاق,
}: {
  معرف_القيد: number;
  /** مجموعة قيود (شيكات معاملة واحدة) — تتعلّق/تتحسب سوا */
  معرفات_القيود?: number[];
  معلّقة: boolean;
  موعد_حالي: string | null;
  المبلغ: number;
  اسم_الطرف?: string;
  نوع_الطرف?: نوع_طرف;
  شيكات?: boolean;
  عند_الإغلاق: () => void;
}) {
  const router = useRouter();
  const إشعار = useإشعار();
  const [الوضع, تعيين_الوضع] = React.useState<وضع_الاحتساب>(معلّقة ? "الآن" : "معلّق");
  const [تاريخ, تعيين_تاريخ] = React.useState(موعد_حالي ?? "");
  const [يوم_التأكيد, تعيين_يوم_التأكيد] = React.useState(يوم_القاهرة_بعد(0));
  const [جارٍ, تعيين_جارٍ] = React.useState(false);

  async function حفظ() {
    تعيين_جارٍ(true);
    const r = await غيّر_احتساب_دفعة({
      معرف_القيد,
      ...(معرفات_القيود && معرفات_القيود.length > 1 ? { معرفات_القيود } : {}),
      الاحتساب: الوضع,
      تاريخ_الاحتساب: الوضع === "في_تاريخ" ? تاريخ : null,
      يوم_التأكيد: الوضع === "الآن" ? يوم_التأكيد : null,
    });
    تعيين_جارٍ(false);
    if (!r.نجاح) return إشعار.خطأ(r.رسالة);
    إشعار.نجاح(r.رسالة!);
    عند_الإغلاق();
    router.refresh();
  }

  return (
    <الحوار open onOpenChange={(o) => !o && عند_الإغلاق()}>
      <محتوى_الحوار>
        <رأس_الحوار>
          <عنوان_الحوار className="flex items-center gap-2">
            <Hourglass className="size-5 text-amber-600" />
            {شيكات && (معرفات_القيود?.length ?? 0) > 1
              ? معلّقة ? `احتساب ${معرفات_القيود!.length} شيكات معلّقة` : `تعليق احتساب ${معرفات_القيود!.length} شيكات`
              : معلّقة ? "احتساب دفعة معلّقة" : "تعليق احتساب الدفعة"}
          </عنوان_الحوار>
        </رأس_الحوار>
        <div className="space-y-3">
          <div className="rounded-lg bg-appgray p-3 text-sm">
            <p>
              <span className="text-muted-foreground">المبلغ: </span>
              <span className="ltr-nums font-bold">{تنسيق_مبلغ(المبلغ)}</span>
              {اسم_الطرف && <span className="text-muted-foreground"> — {اسم_الطرف}</span>}
            </p>
            {معلّقة && <p className="mt-1 text-[12px] text-amber-800">{نص_التعليق(موعد_حالي)}</p>}
          </div>
          <اختيار_الاحتساب
            الوضع={الوضع}
            عند_تغيير_الوضع={تعيين_الوضع}
            التاريخ={تاريخ}
            عند_تغيير_التاريخ={تعيين_تاريخ}
            بدون_الآن={!معلّقة}
            نوع_الطرف={نوع_الطرف}
            شيكات={شيكات}
          />
          {الوضع === "الآن" && (
            <div className="space-y-1.5">
              <العنوان مطلوب>تتحسب على الحساب بتاريخ</العنوان>
              <منتقي_تاريخ القيمة={يوم_التأكيد} عند_التغيير={تعيين_يوم_التأكيد} />
              <p className="text-[12px] text-muted-foreground">
                المبلغ هيتخصم من {نوع_الطرف === "CUSTOMER" ? "مديونية العميل" : "رصيد المورد"} بالتاريخ ده.
              </p>
            </div>
          )}
        </div>
        <تذييل_الحوار>
          <الزر variant={الوضع === "الآن" ? "success" : "default"} onClick={حفظ} disabled={جارٍ || (الوضع === "في_تاريخ" && !تاريخ)}>
            {الوضع === "الآن" && <CheckCircle2 className="size-4" />}
            {جارٍ ? "جارٍ الحفظ…" : الوضع === "الآن" ? "احتسب على الحساب" : "حفظ"}
          </الزر>
          <الزر variant="outline" onClick={عند_الإغلاق}>إلغاء</الزر>
        </تذييل_الحوار>
      </محتوى_الحوار>
    </الحوار>
  );
}

/**
 * قائمة الدفعات المعلّقة (لم تُحتسب على حساب الطرف بعد) — مع زر «احتسب» لكل دفعة.
 * مع_اسم_الطرف: لوحة التحكم (كل الموردين) — بدونه: صفحة طرف واحد.
 */
export function قائمة_الدفعات_المعلّقة({
  الدفعات,
  مع_اسم_الطرف = false,
}: {
  الدفعات: دفعة_معلّقة[];
  مع_اسم_الطرف?: boolean;
}) {
  const [محددة, تعيين_محددة] = React.useState<دفعة_معلّقة | null>(null);
  if (الدفعات.length === 0) return null;
  const الإجمالي = الدفعات.reduce((س, د) => س + د.المبلغ, 0);

  return (
    <section className="mb-6 rounded-xl border border-amber-300 bg-amber-50/70 p-4 dark:bg-amber-900/10">
      <h3 className="mb-3 flex flex-wrap items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
        <Hourglass className="size-5" />
        دفعات معلّقة — اتسجّلت ولسه ما اتحسبتش على {مع_اسم_الطرف ? "حسابات العملاء/الموردين" : "الحساب"} ({الدفعات.length})
        <span className="ms-auto ltr-nums text-sm">{تنسيق_مبلغ(الإجمالي)}</span>
      </h3>
      <ul className="space-y-2">
        {الدفعات.map((د) => (
          <li
            key={د.id}
            className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-card p-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 text-sm">
              <p className="font-semibold">
                <span className="ltr-nums">{تنسيق_مبلغ(د.المبلغ)}</span>
                {مع_اسم_الطرف && (
                  <>
                    {" — "}
                    <Link
                      href={`/${د.نوع_الطرف === "CUSTOMER" ? "customers" : "suppliers"}/${د.معرف_الطرف}`}
                      className="text-primary-blue hover:underline"
                    >
                      {د.اسم_الطرف}
                    </Link>
                  </>
                )}
              </p>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                اتسجّلت يوم {تنسيق_تاريخ(د.تاريخ_الصرف)} — {د.البيان} — بواسطة {د.أنشئ_بواسطة}
              </p>
              <p className="mt-0.5 text-[12px] font-medium text-amber-800 dark:text-amber-300">{نص_التعليق(د.موعد_الاحتساب)}</p>
            </div>
            <الزر size="sm" variant="success" onClick={() => تعيين_محددة(د)} className="shrink-0">
              <CheckCircle2 className="size-4" /> احتساب / تغيير الموعد
            </الزر>
          </li>
        ))}
      </ul>
      {محددة && (
        <حوار_احتساب_دفعة
          معرف_القيد={محددة.id}
          معلّقة
          موعد_حالي={محددة.موعد_الاحتساب}
          المبلغ={محددة.المبلغ}
          اسم_الطرف={محددة.اسم_الطرف}
          نوع_الطرف={محددة.نوع_الطرف}
          عند_الإغلاق={() => تعيين_محددة(null)}
        />
      )}
    </section>
  );
}
