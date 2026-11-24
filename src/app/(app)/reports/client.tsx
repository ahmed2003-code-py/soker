"use client";
import * as React from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Printer, FileSpreadsheet, Search, ExternalLink } from "lucide-react";
import { الزر } from "@/components/ui/button";
import { العنوان } from "@/components/ui/label";
import { قائمة_اختيار, type خيار } from "@/components/combobox";
import { نص_مبلغ } from "@/components/money-text";
import { نص_تاريخ } from "@/components/date-text";
import { حالة_فارغة } from "@/components/empty-state";
import { شارة_حالة } from "@/components/status-badge";
import { العملة } from "@/lib/money";
import { تنسيق_تاريخ } from "@/lib/date";
import { تصدير_إكسل, type عمود_تصدير } from "@/lib/export";
import { قائمة_التقارير, type نوع_تقرير } from "@/lib/reports";
import { استخدام_اللغة } from "@/components/providers/i18n-provider";
import { منتقي_تاريخ } from "@/components/date-picker";
import type { ملخص_تصنيف } from "@/lib/invoice-weight";

type قيم_الفلاتر = {
  من: string;
  إلى: string;
  طرف: string;
  حساب: string;
};

type الخصائص = {
  النوع: نوع_تقرير | "";
  القيم: قيم_الفلاتر;
  العملاء: { id: number; name: string }[];
  الموردون: { id: number; name: string }[];
  حسابات_الخزنة: { id: number; التسمية: string }[];
  البيانات: unknown;
};

// أي تقارير تحتاج طرفاً؟
function يحتاج_طرف(ن: نوع_تقرير | ""): "CUSTOMER" | "SUPPLIER" | null {
  if (ن === "كشف_عميل") return "CUSTOMER";
  if (ن === "كشف_مورد") return "SUPPLIER";
  return null;
}
function يحتاج_حساب(ن: نوع_تقرير | ""): boolean {
  return ن === "خزنة_إيرادات" || ن === "خزنة_مصروفات";
}
function يحتاج_تاريخ(ن: نوع_تقرير | ""): boolean {
  return ن !== "أرصدة_الخزنة" && ن !== "شيكات_متأخرة";
}
function يقبل_فلتر_عميل(ن: نوع_تقرير | ""): boolean {
  return ن === "فواتير_يومية" || ن === "فواتير_شهرية";
}

export function شاشة_التقارير(props: الخصائص) {
  const { النوع, القيم, العملاء, الموردون, حسابات_الخزنة, البيانات } = props;
  const router = useRouter();
  const { t, لغة } = استخدام_اللغة();
  const [نوع, تعيين_نوع] = React.useState<نوع_تقرير | "">(النوع);
  const [من, تعيين_من] = React.useState(القيم.من);
  const [إلى, تعيين_إلى] = React.useState(القيم.إلى);
  const [طرف, تعيين_طرف] = React.useState(القيم.طرف);
  const [حساب, تعيين_حساب] = React.useState(القيم.حساب);

  // إعادة الضبط عند تغيير النوع
  React.useEffect(() => {
    تعيين_نوع(النوع);
    تعيين_من(القيم.من);
    تعيين_إلى(القيم.إلى);
    تعيين_طرف(القيم.طرف);
    تعيين_حساب(القيم.حساب);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [النوع, القيم.من, القيم.إلى, القيم.طرف, القيم.حساب]);

  function غيّر_نوع(ن: نوع_تقرير | "") {
    تعيين_نوع(ن);
    // أعد التعيين بنوع جديد بدون فلاتر
    const p = new URLSearchParams();
    if (ن) p.set("نوع", ن);
    router.push(`/reports?${p.toString()}`);
  }

  function طبّق() {
    const p = new URLSearchParams();
    if (نوع) p.set("نوع", نوع);
    if (من) p.set("من", من);
    if (إلى) p.set("إلى", إلى);
    if (طرف) p.set("طرف", طرف);
    if (حساب) p.set("حساب", حساب);
    router.push(`/reports?${p.toString()}`);
  }

  function امسح() {
    تعيين_من("");
    تعيين_إلى("");
    تعيين_طرف("");
    تعيين_حساب("");
    const p = new URLSearchParams();
    if (نوع) p.set("نوع", نوع);
    router.push(`/reports?${p.toString()}`);
  }

  // تطبيق فترة جاهزة مباشرةً (يحفظ الطرف/الحساب المختار)
  const يوم = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  function طبّق_فترة(بداية: Date, نهاية: Date) {
    const م = يوم(بداية), ن = يوم(نهاية);
    تعيين_من(م); تعيين_إلى(ن);
    const p = new URLSearchParams();
    if (نوع) p.set("نوع", نوع);
    p.set("من", م); p.set("إلى", ن);
    if (طرف) p.set("طرف", طرف);
    if (حساب) p.set("حساب", حساب);
    router.push(`/reports?${p.toString()}`);
  }
  const الفترات = (() => {
    const n = new Date();
    const y = n.getFullYear(), m = n.getMonth();
    return [
      { م: لغة === "ar" ? "هذا الشهر" : "This month", ب: new Date(y, m, 1), هـ: new Date(y, m + 1, 0) },
      { م: لغة === "ar" ? "الشهر الماضي" : "Last month", ب: new Date(y, m - 1, 1), هـ: new Date(y, m, 0) },
      { م: لغة === "ar" ? "آخر 3 شهور" : "Last 3 months", ب: new Date(y, m - 2, 1), هـ: new Date(y, m + 1, 0) },
      { م: لغة === "ar" ? "هذه السنة" : "This year", ب: new Date(y, 0, 1), هـ: new Date(y, 11, 31) },
      { م: لغة === "ar" ? "السنة الماضية" : "Last year", ب: new Date(y - 1, 0, 1), هـ: new Date(y - 1, 11, 31) },
    ];
  })();

  const مجموعات = React.useMemo(() => {
    const م = new Map<string, typeof قائمة_التقارير>();
    for (const ت of قائمة_التقارير) {
      const ل = م.get(ت.المجموعة) ?? ([] as typeof قائمة_التقارير);
      ل.push(ت);
      م.set(ت.المجموعة, ل);
    }
    return [...م.entries()];
  }, []);

  const يحتاج_ط = يحتاج_طرف(نوع);
  const أطراف_فلتر: { id: number; name: string }[] = يحتاج_ط === "SUPPLIER" ? الموردون : العملاء;
  const يقبل_عميل = يقبل_فلتر_عميل(نوع);
  const فلاتر_ناقصة = يحتاج_ط ? !طرف : false;
  const فلاتر_نشطة = !!(من || إلى || طرف || حساب);

  return (
    <div className="space-y-5">
      {/* اختيار التقرير */}
      <div className="card-soft p-4 no-print">
        <العنوان>{t("rep.choose")}</العنوان>
        <div className="mt-3 space-y-4">
          {مجموعات.map(([م, ت]) => (
            <div key={م}>
              <p className="mb-2 text-xs font-semibold text-muted-foreground">{م}</p>
              <div className="flex flex-wrap gap-2">
                {ت.map((x) => {
                  const مختار = نوع === x.القيمة;
                  return (
                    <button
                      key={x.القيمة}
                      onClick={() => غيّر_نوع(x.القيمة)}
                      className={`rounded-xl border px-3 py-1.5 text-sm transition ${
                        مختار
                          ? "border-primary bg-primary text-primary-foreground shadow-soft"
                          : "border-border bg-card hover:bg-appgray"
                      }`}
                    >
                      {x.التسمية}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* الفلاتر */}
      {نوع && (
        <div className="card-soft no-print grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
          {يحتاج_ط && (
            <div className="space-y-1.5 lg:col-span-2">
              <العنوان مطلوب>{يحتاج_ط === "SUPPLIER" ? t("rep.supplier") : t("rep.customer")}</العنوان>
              <قائمة_اختيار
                الخيارات={أطراف_فلتر.map((p) => ({ القيمة: String(p.id), التسمية: p.name }))}
                القيمة={طرف}
                عند_التغيير={تعيين_طرف}
                نص_بديل={t("rep.pick")}
              />
            </div>
          )}
          {يحتاج_حساب(نوع) && (
            <div className="space-y-1.5">
              <العنوان>{t("rep.account")}</العنوان>
              <قائمة_اختيار
                الخيارات={[
                  { القيمة: "", التسمية: t("rep.all_accounts") },
                  ...حسابات_الخزنة.map((h) => ({ القيمة: String(h.id), التسمية: h.التسمية })),
                ]}
                القيمة={حساب}
                عند_التغيير={تعيين_حساب}
                قابل_للبحث={false}
              />
            </div>
          )}
          {يقبل_عميل && (
            <div className="space-y-1.5 lg:col-span-2">
              <العنوان>{t("rep.customer_opt")}</العنوان>
              <قائمة_اختيار
                الخيارات={[
                  { القيمة: "", التسمية: t("rep.all_customers") },
                  ...العملاء.map((p) => ({ القيمة: String(p.id), التسمية: p.name })),
                ]}
                القيمة={طرف}
                عند_التغيير={تعيين_طرف}
              />
            </div>
          )}
          {يحتاج_تاريخ(نوع) && (
            <>
              <div className="space-y-1.5">
                <العنوان>{t("rep.from")}</العنوان>
                <منتقي_تاريخ القيمة={من} عند_التغيير={تعيين_من} />
              </div>
              <div className="space-y-1.5">
                <العنوان>{t("rep.to")}</العنوان>
                <منتقي_تاريخ القيمة={إلى} عند_التغيير={تعيين_إلى} />
              </div>
            </>
          )}
          <div className="flex items-end gap-2">
            <الزر onClick={طبّق} disabled={فلاتر_ناقصة}>
              <Search className="size-4" /> {t("rep.show")}
            </الزر>
            {فلاتر_نشطة && (
              <الزر variant="outline" onClick={امسح}>
                {t("rep.clear")}
              </الزر>
            )}
          </div>

          {يحتاج_تاريخ(نوع) && (
            <div className="col-span-full flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <span className="text-xs font-medium text-muted-foreground">
                {لغة === "ar" ? "فترات سريعة:" : "Quick periods:"}
              </span>
              {الفترات.map((f) => (
                <button
                  key={f.م}
                  type="button"
                  onClick={() => طبّق_فترة(f.ب, f.هـ)}
                  className="rounded-full border border-border bg-card px-3 py-1 text-xs transition hover:border-primary-blue/40 hover:bg-appgray active:scale-95"
                >
                  {f.م}
                </button>
              ))}
              <span className="mx-1 h-4 w-px bg-border" />
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {لغة === "ar" ? "شهر:" : "Month:"}
                <input
                  type="month"
                  dir="ltr"
                  className="rounded-lg border border-input bg-card px-2 py-1 text-xs"
                  onChange={(e) => {
                    const v = e.target.value;
                    if (!v) return;
                    const [yy, mm] = v.split("-").map(Number);
                    طبّق_فترة(new Date(yy, mm - 1, 1), new Date(yy, mm, 0));
                  }}
                />
              </label>
            </div>
          )}
        </div>
      )}

      {!نوع && <حالة_فارغة العنوان={t("rep.empty_choose")} />}

      {/* النتيجة — نستخدم النوع القادم من السيرفر (المطابق للبيانات) لتفادي
          عدم التطابق أثناء التنقّل بين أنواع التقارير */}
      {النوع && البيانات != null && (
        <نتيجة_التقرير النوع={النوع} البيانات={البيانات} الفلاتر={{ من, إلى }} />
      )}
      {النوع && البيانات == null && يحتاج_طرف(النوع) && !طرف && (
        <حالة_فارغة
          العنوان={t("rep.filter_required")}
          الوصف={يحتاج_طرف(النوع) === "SUPPLIER" ? t("rep.pick_supplier_to_view") : t("rep.pick_customer_to_view")}
        />
      )}
    </div>
  );
}

// ============================================================
// أزرار التصدير (طباعة/PDF + Excel)
// ============================================================
function أزرار_التصدير({
  العنوان,
  عند_التصدير,
}: {
  العنوان: string;
  عند_التصدير: () => void;
}) {
  const { t } = استخدام_اللغة();
  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-2">
      <p className="text-base font-semibold text-foreground">{العنوان}</p>
      <div className="flex gap-2">
        <الزر variant="outline" onClick={() => window.print()}>
          <Printer className="size-4" /> {t("inv.print")}
        </الزر>
        <الزر variant="success" onClick={عند_التصدير}>
          <FileSpreadsheet className="size-4" /> {t("rep.export_excel")}
        </الزر>
      </div>
    </div>
  );
}

// ============================================================
// عرض النتيجة بحسب النوع
// ============================================================
function نتيجة_التقرير({
  النوع,
  البيانات,
  الفلاتر,
}: {
  النوع: نوع_تقرير;
  البيانات: unknown;
  الفلاتر: { من: string; إلى: string };
}) {
  const { t } = استخدام_اللغة();
  const فترة =
    الفلاتر.من && الفلاتر.إلى
      ? t("rep.period.range", { from: تنسيق_تاريخ(الفلاتر.من), to: تنسيق_تاريخ(الفلاتر.إلى) })
      : الفلاتر.من
        ? t("rep.period.from", { from: تنسيق_تاريخ(الفلاتر.من) })
        : الفلاتر.إلى
          ? t("rep.period.to", { to: تنسيق_تاريخ(الفلاتر.إلى) })
          : t("rep.period.all");

  if (النوع === "كشف_عميل" || النوع === "كشف_مورد") {
    return <كشف_حساب البيانات={البيانات as KashfData} فترة={فترة} />;
  }
  if (النوع === "خزنة_إيرادات" || النوع === "خزنة_مصروفات") {
    return (
      <خزنة_حركات
        البيانات={البيانات as TxnListData}
        فترة={فترة}
        إيراد={النوع === "خزنة_إيرادات"}
      />
    );
  }
  if (النوع === "أرصدة_الخزنة") {
    return <أرصدة_الخزنة البيانات={البيانات as BalancesData} />;
  }
  if (النوع === "فواتير_يومية") {
    return <فواتير_يومية البيانات={البيانات as InvoicesDaily} فترة={فترة} />;
  }
  if (النوع === "فواتير_شهرية") {
    return <فواتير_شهرية البيانات={البيانات as MonthlyData} فترة={فترة} />;
  }
  if (النوع === "فواتير_حسب_العميل") {
    return <فواتير_حسب_العميل البيانات={البيانات as PerCustomer} فترة={فترة} />;
  }
  if (النوع === "شيكات_مستحقة") {
    return <شيكات_مستحقة البيانات={البيانات as ChequesList} فترة={فترة} />;
  }
  if (النوع === "شيكات_متأخرة") {
    return <شيكات_مستحقة البيانات={البيانات as ChequesList} فترة="المتأخرة" متأخرة />;
  }
  if (النوع === "شيكات_شهرية") {
    return <شيكات_شهرية البيانات={البيانات as MonthlyData} فترة={فترة} />;
  }
  return null;
}

// ============================================================
// أنواع البيانات
// ============================================================
const نص_مبلغ_خام = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const نص_كمية = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });

type KashfData = {
  الطرف: { id: number; الاسم: string; النوع: "CUSTOMER" | "SUPPLIER"; الهاتف: string };
  رصيد_افتتاحي: number;
  الصفوف: {
    التاريخ: string;
    رقم_المستند: string;
    البيان: string;
    التصنيف: string;
    الوزن: number | null;
    مدين: number;
    دائن: number;
    الرصيد: number;
    معرف_الفاتورة: number | null;
    رابط_مشاركة_الفاتورة: string | null;
    ملخص_الفاتورة: ملخص_تصنيف[] | null;
  }[];
  مجموع_مدين: number;
  مجموع_دائن: number;
  مجموع_الوزن: number;
  الرصيد_الختامي: number;
  إجمالي_الفواتير: number;
  إجمالي_المدفوعات: number;
};

type TxnListData = {
  الصفوف: {
    التاريخ: string;
    الحساب: string;
    البيان: string;
    الطرف: string;
    طريقة_الدفع: string;
    المبلغ: number;
  }[];
  الإجمالي: number;
};

type BalancesData = {
  الصفوف: {
    الحساب: string;
    الرصيد: number;
    الحد_الأدنى: number;
    تحت_الحد: boolean;
  }[];
  الإجمالي: number;
};

type InvoicesDaily = {
  الصفوف: {
    التاريخ: string;
    الرقم: number;
    العميل: string;
    إجمالي_الكمية: number;
    إجمالي_الوزن: number;
    الإجمالي: number;
  }[];
  الإجمالي_العام: number;
};

type MonthlyData = {
  الصفوف: { الشهر: string; عدد: number; الإجمالي: number }[];
  الإجمالي_العام?: number;
  الإجمالي?: number;
};

type PerCustomer = {
  الصفوف: { العميل: string; عدد: number; الإجمالي: number }[];
  الإجمالي_العام: number;
};

type ChequesList = {
  الصفوف: {
    تاريخ_الاستحقاق: string;
    اسم_المدين: string;
    المستفيد: string;
    اسم_البنك: string;
    رقم_الشيك: string;
    المبلغ: number;
    متأخر?: boolean;
  }[];
  الإجمالي: number;
};

// ============================================================
// 1) كشف حساب طرف
// ============================================================
function كشف_حساب({ البيانات, فترة }: { البيانات: KashfData | null; فترة: string }) {
  if (!البيانات || !البيانات.الطرف) return <حالة_فارغة العنوان="لم يُعثر على الطرف" />;
  const ك = البيانات;
  const نوع_طرف = ك.الطرف.النوع === "CUSTOMER" ? "عميل" : "مورد";
  const تسمية_رصيد = ك.الطرف.النوع === "CUSTOMER" ? "المديونية الحالية" : "المستحق للمورد";
  // عمود التصنيف غالباً فاضي في كل الصفوف — نخفيه وقتها عشان نوفّر مساحة (خصوصاً في الطباعة)
  const بتصنيف = ك.الصفوف.some((r) => r.التصنيف);
  const أعمدة_وصفية = بتصنيف ? 4 : 3;
  const رقمي = "whitespace-nowrap px-3 py-2 text-end";
  const فيه_ملخصات = ك.الصفوف.some((r) => r.ملخص_الفاتورة?.length);
  const [بملخص, تعيين_بملخص] = React.useState(true);
  const نص_سعر = (م: ملخص_تصنيف) =>
    م.أقل_سعر == null ? "—"
      : م.أعلى_سعر == null || Math.abs(م.أعلى_سعر - م.أقل_سعر) < 0.005 ? نص_مبلغ_خام(م.أقل_سعر)
      : `${نص_مبلغ_خام(م.أقل_سعر)}–${نص_مبلغ_خام(م.أعلى_سعر)}`;

  const أعمدة: عمود_تصدير[] = [
    { المفتاح: "التاريخ", العنوان: "التاريخ" },
    {
      المفتاح: "رقم_المستند",
      العنوان: "رقم المستند",
      رابط: (صف) => {
        const نسبي = صف.رابط_مشاركة_الفاتورة as string | null | undefined;
        return نسبي ? `${window.location.origin}${نسبي}` : undefined;
      },
    },
    { المفتاح: "البيان", العنوان: "البيان" },
    ...(بتصنيف ? [{ المفتاح: "التصنيف", العنوان: "التصنيف" }] : []),
    { المفتاح: "الوزن", العنوان: "الوزن (كجم)", مبلغ: true },
    { المفتاح: "مدين", العنوان: "مدين", مبلغ: true },
    { المفتاح: "دائن", العنوان: "دائن", مبلغ: true },
    { المفتاح: "الرصيد", العنوان: "الرصيد", مبلغ: true },
  ];

  function تصدير() {
    تصدير_إكسل({
      اسم_الملف: `كشف_حساب_${ك.الطرف.الاسم}`,
      العنوان_العلوي: `كشف حساب ${نوع_طرف}: ${ك.الطرف.الاسم} — ${فترة}`,
      الأعمدة: أعمدة,
      الصفوف: [
        ...(ك.رصيد_افتتاحي
          ? [{ التاريخ: "", رقم_المستند: "", البيان: "رصيد افتتاحي", التصنيف: "", مدين: 0, دائن: 0, الرصيد: ك.رصيد_افتتاحي }]
          : []),
        ...ك.الصفوف.flatMap((r) => [
          { ...r, التاريخ: تنسيق_تاريخ(r.التاريخ) },
          // ملخص الفاتورة كصفوف فرعية نصّية (بلا قيم في أعمدة الأرقام عشان ما تتجمعش مرتين)
          ...(بملخص && r.ملخص_الفاتورة
            ? r.ملخص_الفاتورة.map((م) => ({
                التاريخ: "",
                رقم_المستند: "",
                البيان: `   ↳ ${م.تصنيف}: ${نص_كمية(م.الكمية)} شكارة — ${نص_مبلغ_خام(م.الوزن)} كجم × ${نص_سعر(م)} = ${نص_مبلغ_خام(م.المبلغ)}`,
                التصنيف: "",
              }))
            : []),
        ]),
      ],
      صف_الإجمالي: {
        التاريخ: "",
        رقم_المستند: "",
        البيان: "الإجمالي",
        التصنيف: "",
        الوزن: ك.مجموع_الوزن,
        مدين: ك.مجموع_مدين,
        دائن: ك.مجموع_دائن,
        الرصيد: ك.الرصيد_الختامي,
      },
    });
  }
  const نص_وزن = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div className="space-y-3">
      <أزرار_التصدير العنوان={`كشف حساب ${نوع_طرف}: ${ك.الطرف.الاسم}`} عند_التصدير={تصدير} />
      {فيه_ملخصات && (
        <label className="no-print flex w-fit cursor-pointer select-none items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            checked={بملخص}
            onChange={(e) => تعيين_بملخص(e.target.checked)}
            className="size-4 cursor-pointer rounded accent-primary"
          />
          إظهار ملخص كل فاتورة (التصنيف / الشكارة / الوزن / السعر / المبلغ)
        </label>
      )}

      <div className="card-soft p-5 print:border-none print:p-2 print:shadow-none">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div>
            <h2 className="text-lg font-bold">{`كشف حساب ${نوع_طرف}`}</h2>
            <p className="text-sm text-muted-foreground">{ك.الطرف.الاسم}{ك.الطرف.الهاتف ? ` — ${ك.الطرف.الهاتف}` : ""}</p>
          </div>
          <p className="text-sm text-muted-foreground">{فترة}</p>
        </div>

        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4 print:gap-2">
          <مؤشر_صغير العنوان={ك.الطرف.النوع === "CUSTOMER" ? "إجمالي الفواتير" : "إجمالي المشتريات"} قيمة={ك.إجمالي_الفواتير} />
          <مؤشر_صغير العنوان={ك.الطرف.النوع === "CUSTOMER" ? "إجمالي المدفوعات" : "إجمالي مدفوعاتنا"} قيمة={ك.إجمالي_المدفوعات} />
          <مؤشر_صغير العنوان={تسمية_رصيد} قيمة={ك.الرصيد_الختامي} لون_موجب />
          <div className="rounded-xl border border-border bg-appgray/40 p-3">
            <p className="text-xs text-muted-foreground">إجمالي الوزن</p>
            <div className="mt-1 text-lg font-bold text-foreground">
              <span className="ltr-nums">{نص_وزن(ك.مجموع_الوزن)}</span> <span className="text-xs font-normal text-muted-foreground">كجم</span>
            </div>
          </div>
        </div>

        <style>{`
          .kashf-sub td { background: #F8FAFC; }
          .kashf-sub td:first-child { box-shadow: inset -3px 0 0 #1F386433; }
          .kashf-sub-last td { border-bottom: 1px solid #E5E7EB; padding-bottom: 6px; }
          .kashf-inv td { background: #FFFFFF; }
          @media print {
            .kashf-sub td, .kashf-inv td { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .kashf-inv { break-after: avoid; page-break-after: avoid; }
            .kashf-sub { break-inside: avoid; page-break-inside: avoid; }
          }
        `}</style>
        <جدول_بسيط
          بلا_تظليل={بملخص && فيه_ملخصات}
          الأعمدة={[
            { العنوان: "التاريخ" },
            { العنوان: "رقم المستند" },
            { العنوان: "البيان" },
            ...(بتصنيف ? [{ العنوان: "التصنيف" }] : []),
            { العنوان: "الوزن (كجم)", رقم: true },
            { العنوان: "مدين", رقم: true },
            { العنوان: "دائن", رقم: true },
            { العنوان: "الرصيد", رقم: true },
          ]}
        >
          {ك.رصيد_افتتاحي !== 0 && (
            <tr className="bg-appgray/60">
              <td className="px-3 py-2" colSpan={أعمدة_وصفية + 3}>رصيد افتتاحي</td>
              <td className={رقمي}><نص_مبلغ القيمة={ك.رصيد_افتتاحي} مع_العملة={false} /></td>
            </tr>
          )}
          {ك.الصفوف.map((r, i) => (
            <React.Fragment key={i}>
            <tr className={`border-t border-border ${بملخص && r.ملخص_الفاتورة?.length ? "kashf-inv font-medium text-foreground" : ""}`}>
              <td className="whitespace-nowrap px-3 py-2"><نص_تاريخ القيمة={r.التاريخ} /></td>
              <td className="whitespace-nowrap px-3 py-2 ltr-nums">
                {r.معرف_الفاتورة ? (
                  <Link
                    href={`/invoices/${r.معرف_الفاتورة}`}
                    className="flex items-center gap-1 ltr-nums text-primary-blue underline underline-offset-2"
                  >
                    {r.رقم_المستند || "—"}
                    <ExternalLink className="size-3 opacity-60" />
                  </Link>
                ) : (
                  r.رقم_المستند || "—"
                )}
              </td>
              <td className="px-3 py-2">{r.البيان}</td>
              {بتصنيف && <td className="px-3 py-2">{r.التصنيف || "—"}</td>}
              <td className={`${رقمي} ltr-nums`}>{r.الوزن != null ? نص_وزن(r.الوزن) : "—"}</td>
              <td className={رقمي}>
                {r.مدين ? <نص_مبلغ القيمة={r.مدين} مع_العملة={false} /> : "—"}
              </td>
              <td className={رقمي}>
                {r.دائن ? <نص_مبلغ القيمة={r.دائن} مع_العملة={false} /> : "—"}
              </td>
              <td className={رقمي}><نص_مبلغ القيمة={r.الرصيد} مع_العملة={false} /></td>
            </tr>
            {/* ملخص الفاتورة: صف لكل تصنيف — أرقامه تحت نفس أعمدة الفاتورة (الوزن تحت الوزن، المبلغ تحت مدين/دائن) */}
            {بملخص && r.ملخص_الفاتورة && r.ملخص_الفاتورة.length > 0 &&
              r.ملخص_الفاتورة.map((م, j, الكل) => {
                const في_الدائن = !r.مدين && !!r.دائن;
                const أخير = j === الكل.length - 1;
                return (
                  <tr
                    key={`${i}-${م.تصنيف}`}
                    className={`kashf-sub text-[12px] text-muted-foreground print:text-[9.5px] ${أخير ? "kashf-sub-last" : ""}`}
                  >
                    <td colSpan={2} className="px-3 py-1 print:py-0.5" />
                    <td className="px-3 py-1 print:py-0.5" colSpan={بتصنيف ? 2 : 1}>
                      <span className="inline-flex items-center gap-2 whitespace-nowrap">
                        <span className="text-foreground/40">↳</span>
                        <span className="rounded border border-border bg-white px-1.5 py-px text-[11px] font-semibold text-foreground print:text-[9px]">
                          {م.تصنيف}
                        </span>
                        <span className="ltr-nums">{نص_كمية(Math.abs(م.الكمية))} شكارة</span>
                        <span className="text-foreground/30">•</span>
                        <span className="ltr-nums">{نص_سعر(م)} ج/كجم</span>
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-1 text-end ltr-nums print:py-0.5">{نص_مبلغ_خام(م.الوزن)}</td>
                    <td className="whitespace-nowrap px-3 py-1 text-end ltr-nums print:py-0.5">{!في_الدائن ? نص_مبلغ_خام(Math.abs(م.المبلغ)) : ""}</td>
                    <td className="whitespace-nowrap px-3 py-1 text-end ltr-nums print:py-0.5">{في_الدائن ? نص_مبلغ_خام(Math.abs(م.المبلغ)) : ""}</td>
                    <td className="px-3 py-1 print:py-0.5" />
                  </tr>
                );
              })}
            </React.Fragment>
          ))}
          <tr className="border-t-2 border-border bg-appgray/60 font-semibold">
            <td className="px-3 py-2" colSpan={أعمدة_وصفية}>الإجمالي</td>
            <td className={`${رقمي} ltr-nums`}>{نص_وزن(ك.مجموع_الوزن)}</td>
            <td className={رقمي}><نص_مبلغ القيمة={ك.مجموع_مدين} مع_العملة={false} /></td>
            <td className={رقمي}><نص_مبلغ القيمة={ك.مجموع_دائن} مع_العملة={false} /></td>
            <td className={رقمي}><نص_مبلغ القيمة={ك.الرصيد_الختامي} مع_العملة={false} /></td>
          </tr>
        </جدول_بسيط>

        <p className="mt-3 text-xs text-muted-foreground">العملة: {العملة}</p>
      </div>
    </div>
  );
}

// ============================================================
// 2) خزنة — حركات (إيراد/مصروف)
// ============================================================
function خزنة_حركات({
  البيانات,
  فترة,
  إيراد,
}: {
  البيانات: TxnListData;
  فترة: string;
  إيراد: boolean;
}) {
  const اسم = إيراد ? "إيرادات الخزنة" : "مصروفات الخزنة";
  const أعمدة: عمود_تصدير[] = [
    { المفتاح: "التاريخ", العنوان: "التاريخ" },
    { المفتاح: "الحساب", العنوان: "الحساب" },
    { المفتاح: "البيان", العنوان: "البيان" },
    { المفتاح: "الطرف", العنوان: "الطرف" },
    { المفتاح: "طريقة_الدفع", العنوان: "طريقة الدفع" },
    { المفتاح: "المبلغ", العنوان: "المبلغ", مبلغ: true },
  ];

  function تصدير() {
    تصدير_إكسل({
      اسم_الملف: اسم,
      العنوان_العلوي: `${اسم} — ${فترة}`,
      الأعمدة: أعمدة,
      الصفوف: البيانات.الصفوف.map((r) => ({ ...r, التاريخ: تنسيق_تاريخ(r.التاريخ) })),
      صف_الإجمالي: { التاريخ: "", الحساب: "", البيان: "الإجمالي", الطرف: "", طريقة_الدفع: "", المبلغ: البيانات.الإجمالي },
    });
  }

  return (
    <div className="space-y-3">
      <أزرار_التصدير العنوان={اسم} عند_التصدير={تصدير} />
      <div className="card-soft p-5 print:border-none print:p-2 print:shadow-none">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
          <h2 className="text-lg font-bold">{اسم}</h2>
          <p className="text-sm text-muted-foreground">{فترة}</p>
        </div>
        <جدول_بسيط
          الأعمدة={[
            { العنوان: "التاريخ" },
            { العنوان: "الحساب" },
            { العنوان: "البيان" },
            { العنوان: "الطرف" },
            { العنوان: "طريقة الدفع" },
            { العنوان: "المبلغ", رقم: true },
          ]}
        >
          {البيانات.الصفوف.map((r, i) => (
            <tr key={i} className="border-t border-border">
              <td className="px-3 py-2"><نص_تاريخ القيمة={r.التاريخ} /></td>
              <td className="px-3 py-2">{r.الحساب}</td>
              <td className="px-3 py-2">{r.البيان}</td>
              <td className="px-3 py-2">{r.الطرف || "—"}</td>
              <td className="px-3 py-2">{r.طريقة_الدفع || "—"}</td>
              <td className="px-3 py-2 text-end">
                <نص_مبلغ القيمة={r.المبلغ} النوع={إيراد ? "إيراد" : "مصروف"} مع_العملة={false} />
              </td>
            </tr>
          ))}
          <tr className="border-t-2 border-border bg-appgray/60 font-semibold">
            <td className="px-3 py-2" colSpan={5}>الإجمالي</td>
            <td className="px-3 py-2 text-end"><نص_مبلغ القيمة={البيانات.الإجمالي} مع_العملة={false} /></td>
          </tr>
        </جدول_بسيط>
        {البيانات.الصفوف.length === 0 && <p className="mt-3 text-center text-sm text-muted-foreground">لا توجد حركات في النطاق المحدد.</p>}
      </div>
    </div>
  );
}

// ============================================================
// 3) أرصدة الخزنة
// ============================================================
function أرصدة_الخزنة({ البيانات }: { البيانات: BalancesData }) {
  const أعمدة: عمود_تصدير[] = [
    { المفتاح: "الحساب", العنوان: "الحساب" },
    { المفتاح: "الرصيد", العنوان: "الرصيد", مبلغ: true },
    { المفتاح: "الحد_الأدنى", العنوان: "الحد الأدنى", مبلغ: true },
    { المفتاح: "الحالة", العنوان: "الحالة" },
  ];
  function تصدير() {
    تصدير_إكسل({
      اسم_الملف: "أرصدة_الخزنة",
      العنوان_العلوي: "أرصدة الخزنة",
      الأعمدة: أعمدة,
      الصفوف: البيانات.الصفوف.map((r) => ({
        الحساب: r.الحساب,
        الرصيد: r.الرصيد,
        الحد_الأدنى: r.الحد_الأدنى,
        الحالة: r.تحت_الحد ? "تحت الحد" : "سليم",
      })),
      صف_الإجمالي: { الحساب: "الإجمالي", الرصيد: البيانات.الإجمالي, الحد_الأدنى: "", الحالة: "" },
    });
  }
  return (
    <div className="space-y-3">
      <أزرار_التصدير العنوان="أرصدة الخزنة" عند_التصدير={تصدير} />
      <div className="card-soft p-5 print:border-none print:p-2 print:shadow-none">
        <جدول_بسيط
          الأعمدة={[
            { العنوان: "الحساب" },
            { العنوان: "الرصيد", رقم: true },
            { العنوان: "الحد الأدنى", رقم: true },
            { العنوان: "الحالة" },
          ]}
        >
          {البيانات.الصفوف.map((r, i) => (
            <tr key={i} className="border-t border-border">
              <td className="px-3 py-2">{r.الحساب}</td>
              <td className="px-3 py-2 text-end"><نص_مبلغ القيمة={r.الرصيد} مع_العملة={false} /></td>
              <td className="px-3 py-2 text-end"><نص_مبلغ القيمة={r.الحد_الأدنى} مع_العملة={false} /></td>
              <td className="px-3 py-2">
                <شارة_حالة الحالة={r.تحت_الحد ? "متأخر" : "نشط"} متغيّر={r.تحت_الحد ? "danger" : "success"} />
              </td>
            </tr>
          ))}
          <tr className="border-t-2 border-border bg-appgray/60 font-semibold">
            <td className="px-3 py-2">الإجمالي</td>
            <td className="px-3 py-2 text-end"><نص_مبلغ القيمة={البيانات.الإجمالي} مع_العملة={false} /></td>
            <td className="px-3 py-2 text-end">—</td>
            <td className="px-3 py-2">—</td>
          </tr>
        </جدول_بسيط>
      </div>
    </div>
  );
}

// ============================================================
// 4) الفواتير اليومية
// ============================================================
function فواتير_يومية({ البيانات, فترة }: { البيانات: InvoicesDaily; فترة: string }) {
  const أعمدة: عمود_تصدير[] = [
    { المفتاح: "التاريخ", العنوان: "التاريخ" },
    { المفتاح: "الرقم", العنوان: "رقم الفاتورة" },
    { المفتاح: "العميل", العنوان: "العميل" },
    { المفتاح: "إجمالي_الكمية", العنوان: "الكمية", مبلغ: true },
    { المفتاح: "إجمالي_الوزن", العنوان: "الوزن (كجم)", مبلغ: true },
    { المفتاح: "الإجمالي", العنوان: "الإجمالي", مبلغ: true },
  ];
  function تصدير() {
    تصدير_إكسل({
      اسم_الملف: "الفواتير_اليومية",
      العنوان_العلوي: `الفواتير اليومية — ${فترة}`,
      الأعمدة: أعمدة,
      الصفوف: البيانات.الصفوف.map((r) => ({ ...r, التاريخ: تنسيق_تاريخ(r.التاريخ) })),
      صف_الإجمالي: {
        التاريخ: "",
        الرقم: "",
        العميل: "الإجمالي",
        إجمالي_الكمية: "",
        إجمالي_الوزن: "",
        الإجمالي: البيانات.الإجمالي_العام,
      },
    });
  }
  return (
    <div className="space-y-3">
      <أزرار_التصدير العنوان="الفواتير اليومية" عند_التصدير={تصدير} />
      <div className="card-soft p-5 print:border-none print:p-2 print:shadow-none">
        <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
          <h2 className="text-lg font-bold">الفواتير اليومية</h2>
          <p className="text-sm text-muted-foreground">{فترة}</p>
        </div>
        <جدول_بسيط
          الأعمدة={[
            { العنوان: "التاريخ" },
            { العنوان: "رقم الفاتورة" },
            { العنوان: "العميل" },
            { العنوان: "الكمية", رقم: true },
            { العنوان: "الوزن (كجم)", رقم: true },
            { العنوان: "الإجمالي", رقم: true },
          ]}
        >
          {البيانات.الصفوف.map((r, i) => (
            <tr key={i} className="border-t border-border">
              <td className="px-3 py-2"><نص_تاريخ القيمة={r.التاريخ} /></td>
              <td className="px-3 py-2 ltr-nums">#{String(r.الرقم).padStart(4, "0")}</td>
              <td className="px-3 py-2">{r.العميل}</td>
              <td className="px-3 py-2 text-end ltr-nums tabular-nums">{r.إجمالي_الكمية}</td>
              <td className="px-3 py-2 text-end ltr-nums tabular-nums">{r.إجمالي_الوزن}</td>
              <td className="px-3 py-2 text-end"><نص_مبلغ القيمة={r.الإجمالي} مع_العملة={false} /></td>
            </tr>
          ))}
          <tr className="border-t-2 border-border bg-appgray/60 font-semibold">
            <td className="px-3 py-2" colSpan={5}>الإجمالي العام</td>
            <td className="px-3 py-2 text-end"><نص_مبلغ القيمة={البيانات.الإجمالي_العام} مع_العملة={false} /></td>
          </tr>
        </جدول_بسيط>
      </div>
    </div>
  );
}

// ============================================================
// 5) الفواتير الشهرية / 8) الشيكات الشهرية
// ============================================================
function فواتير_شهرية({ البيانات, فترة }: { البيانات: MonthlyData; فترة: string }) {
  return <تقرير_شهري العنوان="الفواتير الشهرية" البيانات={البيانات} فترة={فترة} />;
}
function شيكات_شهرية({ البيانات, فترة }: { البيانات: MonthlyData; فترة: string }) {
  return <تقرير_شهري العنوان="الشيكات حسب الشهر" البيانات={البيانات} فترة={فترة} />;
}

function تقرير_شهري({
  العنوان: عنوان,
  البيانات,
  فترة,
}: {
  العنوان: string;
  البيانات: MonthlyData;
  فترة: string;
}) {
  const الإجمالي = البيانات.الإجمالي_العام ?? البيانات.الإجمالي ?? 0;
  const أعمدة: عمود_تصدير[] = [
    { المفتاح: "الشهر", العنوان: "الشهر" },
    { المفتاح: "عدد", العنوان: "العدد" },
    { المفتاح: "الإجمالي", العنوان: "الإجمالي", مبلغ: true },
  ];
  function تصدير() {
    تصدير_إكسل({
      اسم_الملف: عنوان.replace(/ /g, "_"),
      العنوان_العلوي: `${عنوان} — ${فترة}`,
      الأعمدة: أعمدة,
      الصفوف: البيانات.الصفوف,
      صف_الإجمالي: { الشهر: "الإجمالي العام", عدد: "", الإجمالي: الإجمالي },
    });
  }
  return (
    <div className="space-y-3">
      <أزرار_التصدير العنوان={عنوان} عند_التصدير={تصدير} />
      <div className="card-soft p-5 print:border-none print:p-2 print:shadow-none">
        <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
          <h2 className="text-lg font-bold">{عنوان}</h2>
          <p className="text-sm text-muted-foreground">{فترة}</p>
        </div>
        <جدول_بسيط
          الأعمدة={[
            { العنوان: "الشهر" },
            { العنوان: "العدد", رقم: true },
            { العنوان: "الإجمالي", رقم: true },
          ]}
        >
          {البيانات.الصفوف.map((r, i) => (
            <tr key={i} className="border-t border-border">
              <td className="px-3 py-2">{r.الشهر}</td>
              <td className="px-3 py-2 text-end ltr-nums">{r.عدد}</td>
              <td className="px-3 py-2 text-end"><نص_مبلغ القيمة={r.الإجمالي} مع_العملة={false} /></td>
            </tr>
          ))}
          <tr className="border-t-2 border-border bg-appgray/60 font-semibold">
            <td className="px-3 py-2" colSpan={2}>الإجمالي العام</td>
            <td className="px-3 py-2 text-end"><نص_مبلغ القيمة={الإجمالي} مع_العملة={false} /></td>
          </tr>
        </جدول_بسيط>
      </div>
    </div>
  );
}

// ============================================================
// 6) الفواتير حسب العميل
// ============================================================
function فواتير_حسب_العميل({ البيانات, فترة }: { البيانات: PerCustomer; فترة: string }) {
  const أعمدة: عمود_تصدير[] = [
    { المفتاح: "العميل", العنوان: "العميل" },
    { المفتاح: "عدد", العنوان: "عدد الفواتير" },
    { المفتاح: "الإجمالي", العنوان: "الإجمالي", مبلغ: true },
  ];
  function تصدير() {
    تصدير_إكسل({
      اسم_الملف: "الفواتير_حسب_العميل",
      العنوان_العلوي: `الفواتير حسب العميل — ${فترة}`,
      الأعمدة: أعمدة,
      الصفوف: البيانات.الصفوف,
      صف_الإجمالي: { العميل: "الإجمالي العام", عدد: "", الإجمالي: البيانات.الإجمالي_العام },
    });
  }
  return (
    <div className="space-y-3">
      <أزرار_التصدير العنوان="الفواتير حسب العميل" عند_التصدير={تصدير} />
      <div className="card-soft p-5 print:border-none print:p-2 print:shadow-none">
        <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
          <h2 className="text-lg font-bold">الفواتير حسب العميل</h2>
          <p className="text-sm text-muted-foreground">{فترة}</p>
        </div>
        <جدول_بسيط
          الأعمدة={[
            { العنوان: "العميل" },
            { العنوان: "عدد الفواتير", رقم: true },
            { العنوان: "الإجمالي", رقم: true },
          ]}
        >
          {البيانات.الصفوف.map((r, i) => (
            <tr key={i} className="border-t border-border">
              <td className="px-3 py-2">{r.العميل}</td>
              <td className="px-3 py-2 text-end ltr-nums">{r.عدد}</td>
              <td className="px-3 py-2 text-end"><نص_مبلغ القيمة={r.الإجمالي} مع_العملة={false} /></td>
            </tr>
          ))}
          <tr className="border-t-2 border-border bg-appgray/60 font-semibold">
            <td className="px-3 py-2" colSpan={2}>الإجمالي العام</td>
            <td className="px-3 py-2 text-end"><نص_مبلغ القيمة={البيانات.الإجمالي_العام} مع_العملة={false} /></td>
          </tr>
        </جدول_بسيط>
      </div>
    </div>
  );
}

// ============================================================
// 7) الشيكات المستحقة/المتأخرة
// ============================================================
function شيكات_مستحقة({
  البيانات,
  فترة,
  متأخرة,
}: {
  البيانات: ChequesList;
  فترة: string;
  متأخرة?: boolean;
}) {
  const اسم = متأخرة ? "الشيكات المتأخرة" : "الشيكات المستحقة";
  const أعمدة: عمود_تصدير[] = [
    { المفتاح: "تاريخ_الاستحقاق", العنوان: "تاريخ الاستحقاق" },
    { المفتاح: "اسم_المدين", العنوان: "اسم المدين" },
    { المفتاح: "المستفيد", العنوان: "المستفيد" },
    { المفتاح: "اسم_البنك", العنوان: "اسم البنك" },
    { المفتاح: "رقم_الشيك", العنوان: "رقم الشيك" },
    { المفتاح: "المبلغ", العنوان: "المبلغ", مبلغ: true },
  ];
  function تصدير() {
    تصدير_إكسل({
      اسم_الملف: اسم.replace(/ /g, "_"),
      العنوان_العلوي: `${اسم} — ${فترة}`,
      الأعمدة: أعمدة,
      الصفوف: البيانات.الصفوف.map((r) => ({ ...r, تاريخ_الاستحقاق: تنسيق_تاريخ(r.تاريخ_الاستحقاق) })),
      صف_الإجمالي: {
        تاريخ_الاستحقاق: "",
        اسم_المدين: "",
        المستفيد: "",
        اسم_البنك: "",
        رقم_الشيك: "الإجمالي",
        المبلغ: البيانات.الإجمالي,
      },
    });
  }
  return (
    <div className="space-y-3">
      <أزرار_التصدير العنوان={اسم} عند_التصدير={تصدير} />
      <div className="card-soft p-5 print:border-none print:p-2 print:shadow-none">
        <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
          <h2 className="text-lg font-bold">{اسم}</h2>
          <p className="text-sm text-muted-foreground">{فترة}</p>
        </div>
        <جدول_بسيط
          الأعمدة={[
            { العنوان: "تاريخ الاستحقاق" },
            { العنوان: "اسم المدين" },
            { العنوان: "المستفيد" },
            { العنوان: "اسم البنك" },
            { العنوان: "رقم الشيك" },
            { العنوان: "المبلغ", رقم: true },
          ]}
        >
          {البيانات.الصفوف.map((r, i) => (
            <tr key={i} className={`border-t border-border ${r.متأخر ? "bg-danger-soft/30" : ""}`}>
              <td className="px-3 py-2">
                <نص_تاريخ القيمة={r.تاريخ_الاستحقاق} />
                {r.متأخر && <span className="ms-1"><شارة_حالة الحالة="متأخر" /></span>}
              </td>
              <td className="px-3 py-2">{r.اسم_المدين}</td>
              <td className="px-3 py-2">{r.المستفيد || "—"}</td>
              <td className="px-3 py-2">{r.اسم_البنك || "—"}</td>
              <td className="px-3 py-2 ltr-nums">{r.رقم_الشيك || "—"}</td>
              <td className="px-3 py-2 text-end"><نص_مبلغ القيمة={r.المبلغ} مع_العملة={false} /></td>
            </tr>
          ))}
          <tr className="border-t-2 border-border bg-appgray/60 font-semibold">
            <td className="px-3 py-2" colSpan={5}>الإجمالي</td>
            <td className="px-3 py-2 text-end"><نص_مبلغ القيمة={البيانات.الإجمالي} مع_العملة={false} /></td>
          </tr>
        </جدول_بسيط>
        {البيانات.الصفوف.length === 0 && (
          <p className="mt-3 text-center text-sm text-muted-foreground">لا توجد شيكات مطابقة.</p>
        )}
      </div>
    </div>
  );
}

// ============================================================
// مكوّنات صغيرة
// ============================================================
function مؤشر_صغير({
  العنوان: ع,
  قيمة,
  لون_موجب,
}: {
  العنوان: string;
  قيمة: number;
  لون_موجب?: boolean;
}) {
  return (
    <div className="rounded-xl border border-border bg-appgray/40 p-3">
      <p className="text-xs text-muted-foreground">{ع}</p>
      <div className={`mt-1 text-lg font-bold ${لون_موجب && قيمة > 0 ? "text-danger" : "text-foreground"}`}>
        <نص_مبلغ القيمة={قيمة} />
      </div>
    </div>
  );
}

function جدول_بسيط({
  الأعمدة: أعمدة,
  children,
  بلا_تظليل = false,
}: {
  بلا_تظليل?: boolean;
  الأعمدة: { العنوان: string; رقم?: boolean }[];
  children: React.ReactNode;
}) {
  const { لغة } = استخدام_اللغة();
  // الصفوف ممرّرة كعناصر؛ آخر عنصر دائماً صف الإجمالي. نعرض نافذة فقط لتفادي
  // ترهّل/تعطّل المتصفح مع آلاف الصفوف، مع إبقاء صف الإجمالي ظاهراً دائماً.
  const الكل = React.Children.toArray(children);
  const الإجمالي_صف = الكل.length ? الكل[الكل.length - 1] : null;
  const صفوف = الكل.slice(0, -1);
  const [حد, تعيين_حد] = React.useState(150);
  // الطباعة لازم تطلع كل الصفوف — مش أول 150 بس
  React.useEffect(() => {
    const عند_الطباعة = () => flushSync(() => تعيين_حد(Infinity));
    window.addEventListener("beforeprint", عند_الطباعة);
    return () => window.removeEventListener("beforeprint", عند_الطباعة);
  }, []);
  const مقصوص = صفوف.length > حد;
  const مرئية = مقصوص ? صفوف.slice(0, حد) : صفوف;

  return (
    <div className="overflow-hidden rounded-xl border border-border print:overflow-visible">
      <div className="max-h-[70vh] overflow-auto print:max-h-none print:overflow-visible">
        <table className="w-full text-sm print:text-[10.5px] print:[&_td]:px-1.5 print:[&_td]:py-1 print:[&_th]:px-1.5 print:[&_th]:py-1.5">
          <thead className="sticky top-0 z-10 bg-appgray text-muted-foreground shadow-sm print:static">
            <tr>
              {أعمدة.map((ع, i) => (
                <th key={i} className={`whitespace-nowrap px-3 py-2.5 text-start font-semibold ${ع.رقم ? "text-end" : ""}`}>
                  {ع.العنوان}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className={بلا_تظليل ? "" : "[&>tr:nth-child(even)]:bg-appgray/30"}>
            {مرئية}
            {الإجمالي_صف}
          </tbody>
        </table>
      </div>
      {مقصوص && (
        <div className="flex items-center justify-between gap-3 border-t border-border bg-appgray/40 px-3 py-2 text-xs text-muted-foreground no-print">
          <span className="ltr-nums">
            {لغة === "ar"
              ? `عرض ${مرئية.length} من ${صفوف.length} — للكل استخدم تصدير Excel`
              : `Showing ${مرئية.length} of ${صفوف.length} — use Excel export for all`}
          </span>
          <div className="flex gap-1">
            <الزر size="sm" variant="outline" onClick={() => تعيين_حد((h) => h + 300)}>
              {لغة === "ar" ? "عرض المزيد" : "Show more"}
            </الزر>
            <الزر size="sm" variant="ghost" onClick={() => تعيين_حد(صفوف.length)}>
              {لغة === "ar" ? "عرض الكل" : "Show all"}
            </الزر>
          </div>
        </div>
      )}
    </div>
  );
}
