import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { نص_مبلغ } from "@/components/money-text";
import { نص_تاريخ } from "@/components/date-text";
import { سطر_المساءلة } from "@/components/accountability-line";
import { تفقيط } from "@/lib/tafqit";
import { مترجم_الخادم } from "@/lib/i18n/server";
import { شريط_إجراءات_الفاتورة } from "./actions-bar";
import { مبدّل_رصيد_الفاتورة } from "./balance-toggle";
import { مبدّل_طباعة_حالة_الدفع } from "./payment-print-toggle";
import { مبدّل_الأوزان_فقط } from "./weights-only-toggle";
import { رمز_مشاركة_الأوزان } from "@/lib/share-token";
import { تنسيق_رقم } from "@/lib/money";
import { زر_تحصيل_فاتورة } from "./collect-dialog";
import { د, طرح } from "@/lib/decimal";
import { متابَعة_التحصيل, حالة_دفع_الزائر } from "@/lib/invoice";
import { تسمية_حساب_الخزنة } from "@/lib/enums";
import { اجلب_خريطة_حسابات_فرعية } from "@/app/(app)/treasury/sub-account-actions";

export const metadata = { title: "عرض فاتورة — سُكر" };

export default async function صفحة_عرض_فاتورة({
  params,
}: {
  params: { id: string };
}) {
  const id = Number(params.id);
  const { t } = مترجم_الخادم();
  const [فاتورة, إعدادات] = await Promise.all([
    prisma.invoice.findUnique({
      where: { id },
      include: {
        customer: true,
        lines: { orderBy: [{ category: "asc" }, { id: "asc" }] },
        expenses: { orderBy: { id: "asc" } },
        createdBy: { select: { name: true } },
        updatedBy: { select: { name: true } },
        settledBy: { select: { name: true } },
        treasuryTxns: {
          where: { deletedAt: null },
          select: { amount: true, kind: true },
        },
        ledgerEntries: {
          where: { treasuryTxnId: null },
          select: { debit: true, credit: true, balanceAfter: true },
          orderBy: { id: "asc" },
        },
      },
    }),
    prisma.setting.findMany({
      where: { key: { in: ["اسم_الشركة", "شعار_الشركة"] } },
    }),
  ]);
  if (!فاتورة) notFound();

  const اسم_الشركة =
    إعدادات.find((s) => s.key === "اسم_الشركة")?.value || "مؤسسة سكر";
  const لها_شعار = !!(إعدادات.find((s) => s.key === "شعار_الشركة")?.value);
  const رقم = فاتورة.number
    ? String(فاتورة.number).padStart(7, "0")
    : (فاتورة.externalRef ?? "—");
  const نوع_الفاتورة = (فاتورة.invoiceType ?? "SALE") as "SALE" | "PURCHASE" | "SUPPLIER_RETURN";
  const هو_مورد = نوع_الفاتورة === "PURCHASE" || نوع_الفاتورة === "SUPPLIER_RETURN";

  // فاتورة مباشرة (مورد ← عميل): نجلب الجهة المقابلة لعرض رابط بينهما
  const مقابلة = فاتورة.directInvoiceId
    ? await prisma.invoice.findFirst({
        where: { directInvoiceId: فاتورة.directInvoiceId, id: { not: فاتورة.id } },
        select: {
          id: true,
          number: true,
          invoiceType: true,
          customer: { select: { name: true } },
        },
      })
    : null;
  // المباشرة الجزئية: المتبقّي عندنا محفوظ على بنود فاتورة المورد
  const متبقّي_المباشرة = فاتورة.directInvoiceId
    ? (
        await prisma.invoiceLine.aggregate({
          where: { invoice: { directInvoiceId: فاتورة.directInvoiceId, invoiceType: "PURCHASE" } },
          _sum: { keptQty: true, keptWeight: true },
        })
      )._sum
    : null;
  const فيه_متبقّي =
    !!متبقّي_المباشرة && (Number(متبقّي_المباشرة.keptQty ?? 0) > 0 || Number(متبقّي_المباشرة.keptWeight ?? 0) > 0);
  const عميل_زائر = !فاتورة.customerId;

  // حالة دفع فاتورة الزائر (مشتقة من حركات الخزنة) — للعرض وزر التحصيل
  // الفواتير الجديدة فقط — القديمة محصّلة خارج النظام فلا حالة لها
  const زائر_قابل_للتحصيل = متابَعة_التحصيل(فاتورة);
  const مُنهاة = !!فاتورة.settledAt;
  const المحصّل = فاتورة.treasuryTxns.reduce(
    (س, ح) => (ح.kind === "EXPENSE" ? س.minus(ح.amount) : ح.kind === "INCOME" ? س.plus(ح.amount) : س),
    د(0)
  );
  const المتبقي = طرح(فاتورة.totalAmount, المحصّل);
  const حالة_الدفع = زائر_قابل_للتحصيل ? حالة_دفع_الزائر(فاتورة.totalAmount, المحصّل, مُنهاة) : null;
  const يحتاج_تحصيل = !!حالة_الدفع && حالة_الدفع !== "مدفوعة";
  const [حسابات_الخزنة, حسابات_فرعية] = يحتاج_تحصيل
    ? await Promise.all([prisma.treasuryAccount.findMany({ orderBy: { id: "asc" } }), اجلب_خريطة_حسابات_فرعية()])
    : [[], null];
  const صفوف_المصروفات = فاتورة.expenses.map((م) => (
    <tr key={`e-${م.id}`} className="price-only border-b border-foreground/10 print:border-black/10">
      <td colSpan={4} className="px-2 py-1.5">
        <span className="ml-1.5 inline-block rounded border border-foreground/25 px-1 text-[10px] font-semibold text-foreground/70 print:border-black/40 print:text-black">
          مصروف إضافي
        </span>
        {م.description}
      </td>
      <td className="px-2 py-1.5 text-end ltr-nums">
        {Number(م.amount).toLocaleString("en-US", { minimumFractionDigits: 2 })}
      </td>
    </tr>
  ));
  const اسم_الطرف = فاتورة.customer?.name ?? فاتورة.guestName ?? "عميل نقدي";

  // إجماليات المبيعات والمرتجعات من البنود
  const إجمالي_مبيعات_الفاتورة = فاتورة.lines
    .filter((l) => l.lineType !== "RETURN")
    .reduce((s, l) => s + Number(l.lineTotal), 0);
  const إجمالي_مرتجعات_الفاتورة = فاتورة.lines
    .filter((l) => l.lineType === "RETURN")
    .reduce((s, l) => s + Number(l.lineTotal), 0);
  const لها_مرتجعات = !هو_مورد && إجمالي_مرتجعات_الفاتورة > 0;

  const إجمالي_مبيعات_كمية = فاتورة.lines
    .filter((l) => l.lineType !== "RETURN")
    .reduce((s, l) => s + Number(l.qty), 0);
  const إجمالي_مرتجعات_كمية = فاتورة.lines
    .filter((l) => l.lineType === "RETURN")
    .reduce((s, l) => s + Number(l.qty), 0);
  const صافي_الكمية = إجمالي_مبيعات_كمية - إجمالي_مرتجعات_كمية;

  const إجمالي_مبيعات_وزن = فاتورة.lines
    .filter((l) => l.lineType !== "RETURN")
    .reduce((s, l) => s + Number(l.weight), 0);
  const إجمالي_مرتجعات_وزن = فاتورة.lines
    .filter((l) => l.lineType === "RETURN")
    .reduce((s, l) => s + Number(l.weight), 0);
  const صافي_الوزن = إجمالي_مبيعات_وزن - إجمالي_مرتجعات_وزن;

  // مجموعات الجدول الرئيسي (كل البنود، مع بنود للعرض)
  type مجموعة_جدول = {
    التصنيف: string;
    إجمالي_الكمية: number;
    إجمالي_الوزن: number;
    إجمالي_المبلغ: number;
    بنود: typeof فاتورة.lines;
    أسعار: Set<number>;
  };
  const خريطة_جدول = new Map<string, مجموعة_جدول>();
  for (const بند of فاتورة.lines) {
    const م = خريطة_جدول.get(بند.category) ?? {
      التصنيف: بند.category, إجمالي_الكمية: 0, إجمالي_الوزن: 0,
      إجمالي_المبلغ: 0, بنود: [], أسعار: new Set<number>(),
    };
    const إشارة = بند.lineType === "RETURN" ? -1 : 1;
    م.بنود.push(بند);
    م.إجمالي_الكمية += Number(بند.qty) * إشارة;
    م.إجمالي_الوزن  += Number(بند.weight) * إشارة;
    م.إجمالي_المبلغ += Number(بند.lineTotal) * إشارة;
    if (Number(بند.price) > 0) م.أسعار.add(Number(بند.price));
    خريطة_جدول.set(بند.category, م);
  }
  const مجموعات = [...خريطة_جدول.values()];

  // مجموعات الملخص — مبيعات ومرتجعات منفصلَين
  type مجموعة_ملخص = { التصنيف: string; إجمالي_الكمية: number; إجمالي_الوزن: number; إجمالي_المبلغ: number; أسعار: Set<number> };
  type بند_فاتورة = (typeof فاتورة)["lines"][number];
  function اجمع_ملخص(بنود: بند_فاتورة[]): مجموعة_ملخص[] {
    const خريطة = new Map<string, مجموعة_ملخص>();
    for (const بند of بنود) {
      const م = خريطة.get(بند.category) ?? { التصنيف: بند.category, إجمالي_الكمية: 0, إجمالي_الوزن: 0, إجمالي_المبلغ: 0, أسعار: new Set<number>() };
      م.إجمالي_الكمية += Number(بند.qty);
      م.إجمالي_الوزن  += Number(بند.weight);
      م.إجمالي_المبلغ += Number(بند.lineTotal);
      if (Number(بند.price) > 0) م.أسعار.add(Number(بند.price));
      خريطة.set(بند.category, م);
    }
    return [...خريطة.values()];
  }
  const مجموعات_مبيعات  = اجمع_ملخص(فاتورة.lines.filter(l => l.lineType !== "RETURN"));
  const مجموعات_مرتجعات = اجمع_ملخص(فاتورة.lines.filter(l => l.lineType === "RETURN"));

  return (
    <div>
      <شريط_إجراءات_الفاتورة
        المعرف={فاتورة.id}
        الرقم={فاتورة.number}
        مرجع_خارجي={فاتورة.externalRef}
        هاتف_العميل={فاتورة.phone || فاتورة.customer?.phone}
        اسم_العميل={اسم_الطرف}
        اسم_الشركة={اسم_الشركة}
        الإجمالي={Number(فاتورة.totalAmount)}
        التاريخ={فاتورة.date.toLocaleDateString("ar-EG", { day: "2-digit", month: "2-digit", year: "numeric" })}
        رمز_المشاركة={فاتورة.shareToken}
        رمز_مشاركة_الأوزان={رمز_مشاركة_الأوزان(فاتورة.id)}
      />

      {/* شريط الفاتورة المباشرة — رابط الجهة المقابلة */}
      {مقابلة && (
        <div className="mx-auto mb-4 flex max-w-3xl flex-wrap items-center justify-between gap-2 rounded-xl border border-primary-blue/30 bg-primary-blue/5 px-4 py-2.5 text-[13px] text-primary-blue print:hidden">
          <span>
            <span className="font-semibold">فاتورة مباشرة (مورد ← عميل)</span> —{" "}
            {هو_مورد ? "الجهة المقابلة: فاتورة العميل" : "الجهة المقابلة: فاتورة المورد"}{" "}
            <span className="font-medium">{مقابلة.customer?.name ?? "—"}</span>
            {فيه_متبقّي && (
              <span className="mt-0.5 block text-amber-800">
                جزئية — {هو_مورد ? "جزء من البضاعة راح للعميل و" : "العميل خد جزء من فاتورة المورد، و"}الباقي عندنا:{" "}
                <span className="ltr-nums font-medium">
                  {تنسيق_رقم(متبقّي_المباشرة!.keptQty)} / {تنسيق_رقم(متبقّي_المباشرة!.keptWeight)} كجم
                </span>
              </span>
            )}
          </span>
          <Link
            href={`/invoices/${مقابلة.id}`}
            className="rounded-lg border border-primary-blue/40 px-3 py-1 font-medium transition-colors hover:bg-primary-blue/10"
          >
            فتح فاتورة {هو_مورد ? "العميل" : "المورد"}
          </Link>
        </div>
      )}

      {/* هامش الصفحة صفر عشان المتصفح ميطبعش التاريخ/العنوان/اللينك/رقم الصفحة،
          والهامش الفعلي بييجي من فواصل الجدول (بتتكرر في كل صفحة) + padding جانبي */}
      <style>{`@media print { @page { size: A4; margin: 0 } }`}</style>

      <مبدّل_الأوزان_فقط>

      <table className="w-full border-collapse">
        <thead className="hidden print:table-header-group">
          <tr><td className="h-[12mm] p-0" /></tr>
        </thead>
        <tfoot className="hidden print:table-footer-group">
          <tr><td className="h-[12mm] p-0" /></tr>
        </tfoot>
        <tbody>
          <tr>
            <td className="p-0 align-top">
      {/* ورقة الفاتورة (قابلة للطباعة) */}
      <div className="mx-auto max-w-3xl card-soft p-8 text-foreground print:max-w-none print:border-0 print:px-[12mm] print:py-0 print:text-black print:shadow-none">

        {/* الرأس */}
        <div className="flex items-start justify-between gap-4 border-b-2 border-foreground/80 pb-4 print:border-black">
          <div className="flex items-center gap-3">
            {لها_شعار ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src="/api/logo"
                alt={t("inv.v.logo_alt")}
                className="h-14 w-14 object-contain"
              />
            ) : null}
            <div>
              <h1 className="text-2xl font-bold">{اسم_الشركة}</h1>
              <p className="text-sm font-medium">
                {نوع_الفاتورة === "PURCHASE" ? "مورد (شراء)" :
                 نوع_الفاتورة === "SUPPLIER_RETURN" ? "مورد (بيع)" :
                 لها_مرتجعات ? "فاتورة بيع ومرتجع" :
                 t("inv.v.sales_invoice")}
                {فاتورة.directInvoiceId && (
                  <span className="mr-2 rounded border border-primary-blue/40 bg-primary-blue/10 px-1.5 py-0.5 text-[11px] font-medium text-primary-blue print:border-black print:text-black">
                    مباشرة
                  </span>
                )}
                {فاتورة.unpriced && (
                  <span className="price-only mr-2 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 border border-amber-300">غير مسعّرة</span>
                )}
              </p>
            </div>
          </div>
          <div className="text-end text-sm leading-7">
            <p>
              <span className="font-semibold">{t("inv.col.number")}: </span>
              <span className="ltr-nums text-lg font-bold">{رقم}</span>
            </p>
            {هو_مورد && فاتورة.externalRef && (
              <p>
                <span className="font-semibold">رقم فاتورة المورد: </span>
                <span className="ltr-nums font-bold">{فاتورة.externalRef}</span>
              </p>
            )}
            <p>
              <span className="font-semibold">{t("common.date")}: </span>
              <نص_تاريخ القيمة={فاتورة.date} />
            </p>
          </div>
        </div>

        {/* العميل / المورد */}
        <div className="my-4 flex flex-wrap gap-x-10 gap-y-1 text-[15px]">
          <span>
            <span className="font-semibold">{هو_مورد ? "المورد" : t("inv.col.customer")}: </span>
            {اسم_الطرف}
            {عميل_زائر && (
              <span className="mr-2 text-xs text-muted-foreground border border-border rounded px-1.5 py-0.5">نقدي</span>
            )}
          </span>
          <span>
            <span className="font-semibold">{t("party.col.phone")}: </span>
            <span className="ltr-nums">
              {فاتورة.phone || فاتورة.customer?.phone || "—"}
            </span>
          </span>
        </div>

        {/* جدول البنود — مجمّع حسب التصنيف */}
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-y-2 border-foreground/70 print:border-black">
              <th className="px-2 py-2.5 text-start font-bold">
                {t("inv.v.color_desc")}
              </th>
              <th className="px-2 py-2.5 text-end font-bold w-14">
                {t("inv.v.count")}
              </th>
              <th className="px-2 py-2.5 text-end font-bold w-20">
                {t("inv.v.weight")}
              </th>
              <th className="price-only px-2 py-2.5 text-end font-bold w-20">
                {t("inv.f.price_kg")}
              </th>
              <th className="price-only px-2 py-2.5 text-end font-bold w-28">
                {t("inv.f.subtotal")}
              </th>
            </tr>
          </thead>
          <tbody>
            {/* المبيعات أولاً ثم المرتجعات، مرتّبة حسب التصنيف داخل كل مجموعة */}
            {[...فاتورة.lines]
              .sort((a, b) => {
                if (a.lineType !== b.lineType)
                  return a.lineType === "RETURN" ? 1 : -1;
                return a.category.localeCompare(b.category) || a.id - b.id;
              })
              .map((بند) => (
                  <tr
                    key={بند.id}
                    className={`border-b border-foreground/10 print:border-black/15 ${
                      بند.lineType === "RETURN"
                        ? "bg-amber-50/60 dark:bg-amber-900/10 print:bg-amber-50/30"
                        : ""
                    }`}
                  >
                    <td className="px-2 py-1.5">
                      {بند.lineType === "RETURN" && (
                        <span className="inline-block text-[10px] text-amber-700 font-bold border border-amber-300 rounded px-1 ml-1.5 print:border-amber-400">
                          مرتجع
                        </span>
                      )}
                      <span className="font-medium">{بند.color}</span>
                      {بند.company && (
                        <span className="text-muted-foreground mr-1.5 text-[12px]">
                          — {بند.company}
                        </span>
                      )}
                      {/* التصنيف جنب اللون للتوضيح */}
                      <span className="mr-1.5 inline-block rounded border border-foreground/25 px-1 text-[10px] font-semibold text-foreground/70 print:border-black/40 print:text-black">
                        {بند.category}
                      </span>
                    </td>
                    <td className={`px-2 py-1.5 text-end ltr-nums ${بند.lineType === "RETURN" ? "text-amber-700" : ""}`}>
                      {Number(بند.qty)}
                    </td>
                    <td className={`px-2 py-1.5 text-end ltr-nums ${بند.lineType === "RETURN" ? "text-amber-700" : ""}`}>
                      {Number(بند.weight).toFixed(2)}
                    </td>
                    <td className="price-only px-2 py-1.5 text-end ltr-nums text-muted-foreground text-[12px]">
                      {Number(بند.price) > 0
                        ? Number(بند.price).toLocaleString("en-US", {
                            minimumFractionDigits: 2,
                          })
                        : "—"}
                    </td>
                    <td className={`price-only px-2 py-1.5 text-end ltr-nums ${بند.lineType === "RETURN" ? "text-amber-700 font-medium" : ""}`}>
                      {Number(بند.price) > 0
                        ? `${بند.lineType === "RETURN" ? "(" : ""}${Number(بند.lineTotal).toLocaleString("en-US", { minimumFractionDigits: 2 })}${بند.lineType === "RETURN" ? ")" : ""}`
                        : "—"}
                    </td>
                  </tr>
              ))}
          </tbody>
        </table>

        {/* جدول الملخص الموحّد */}
        {مجموعات.length > 0 && (
          <div className="mt-6">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="border-y-2 border-foreground/70 bg-foreground/5 print:border-black">
                  <th className="px-2 py-2 text-start font-bold">التصنيف / البيان</th>
                  <th className="px-2 py-2 text-end font-bold w-20">الشكارة</th>
                  <th className="px-2 py-2 text-end font-bold w-24">الوزن (كجم)</th>
                  <th className="price-only px-2 py-2 text-end font-bold w-24">السعر/كجم</th>
                  <th className="price-only px-2 py-2 text-end font-bold w-28">المبلغ</th>
                </tr>
              </thead>
              <tbody>
                {لها_مرتجعات ? (
                  <>
                    {/* ══ قسم المبيعات ══ */}
                    <tr className="bg-green-100/50 dark:bg-green-900/20 print:bg-green-50">
                      <td colSpan={5} className="px-2 py-1.5 text-[12px] font-bold text-green-800 dark:text-green-300">
                        المبيعات
                      </td>
                    </tr>
                    {مجموعات_مبيعات.map((م) => {
                      const أسعار = [...م.أسعار];
                      const سعر = أسعار.length === 1 ? أسعار[0].toLocaleString("en-US", { minimumFractionDigits: 2 })
                        : أسعار.length > 1 ? `${Math.min(...أسعار).toFixed(0)}–${Math.max(...أسعار).toFixed(0)}` : "—";
                      return (
                        <tr key={`s-${م.التصنيف}`} className="border-b border-foreground/10 print:border-black/10">
                          <td className="px-2 py-1.5 font-medium">{م.التصنيف}</td>
                          <td className="px-2 py-1.5 text-end ltr-nums">{م.إجمالي_الكمية}</td>
                          <td className="px-2 py-1.5 text-end ltr-nums">{م.إجمالي_الوزن.toFixed(2)}</td>
                          <td className="price-only px-2 py-1.5 text-end ltr-nums text-muted-foreground text-[12px]">{سعر}</td>
                          <td className="price-only px-2 py-1.5 text-end ltr-nums">{م.إجمالي_المبلغ.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
                        </tr>
                      );
                    })}
                    <tr className="border-y border-green-300/50 bg-green-50/70 dark:bg-green-900/15 font-semibold text-green-800 dark:text-green-300 print:border-green-200">
                      <td className="px-2 py-1.5">إجمالي المبيعات</td>
                      <td className="px-2 py-1.5 text-end ltr-nums">{إجمالي_مبيعات_كمية}</td>
                      <td className="px-2 py-1.5 text-end ltr-nums">{إجمالي_مبيعات_وزن.toFixed(2)}</td>
                      <td className="price-only" />
                      <td className="price-only px-2 py-1.5 text-end ltr-nums">{إجمالي_مبيعات_الفاتورة.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
                    </tr>

                    {/* ══ قسم المرتجعات ══ */}
                    <tr className="bg-amber-100/50 dark:bg-amber-900/20 print:bg-amber-50">
                      <td colSpan={5} className="px-2 py-1.5 text-[12px] font-bold text-amber-800 dark:text-amber-300">
                        المرتجعات
                      </td>
                    </tr>
                    {مجموعات_مرتجعات.map((م) => {
                      const أسعار = [...م.أسعار];
                      const سعر = أسعار.length === 1 ? أسعار[0].toLocaleString("en-US", { minimumFractionDigits: 2 })
                        : أسعار.length > 1 ? `${Math.min(...أسعار).toFixed(0)}–${Math.max(...أسعار).toFixed(0)}` : "—";
                      return (
                        <tr key={`r-${م.التصنيف}`} className="border-b border-foreground/10 text-amber-700 dark:text-amber-400 print:border-black/10">
                          <td className="px-2 py-1.5 font-medium">{م.التصنيف}</td>
                          <td className="px-2 py-1.5 text-end ltr-nums">({م.إجمالي_الكمية})</td>
                          <td className="px-2 py-1.5 text-end ltr-nums">({م.إجمالي_الوزن.toFixed(2)})</td>
                          <td className="price-only px-2 py-1.5 text-end ltr-nums text-muted-foreground text-[12px]">{سعر}</td>
                          <td className="price-only px-2 py-1.5 text-end ltr-nums">({م.إجمالي_المبلغ.toLocaleString("en-US", { minimumFractionDigits: 2 })})</td>
                        </tr>
                      );
                    })}
                    <tr className="border-y border-amber-300/50 bg-amber-50/70 dark:bg-amber-900/15 font-semibold text-amber-700 dark:text-amber-400 print:border-amber-200">
                      <td className="px-2 py-1.5">إجمالي المرتجعات</td>
                      <td className="px-2 py-1.5 text-end ltr-nums">({إجمالي_مرتجعات_كمية})</td>
                      <td className="px-2 py-1.5 text-end ltr-nums">({إجمالي_مرتجعات_وزن.toFixed(2)})</td>
                      <td className="price-only" />
                      <td className="price-only px-2 py-1.5 text-end ltr-nums">({إجمالي_مرتجعات_الفاتورة.toLocaleString("en-US", { minimumFractionDigits: 2 })})</td>
                    </tr>

                    {/* ══ الملخص النهائي ══ */}
                    <tr className="price-only border-t-2 border-foreground/40 bg-foreground/5 print:border-black/40">
                      <td colSpan={5} className="px-2 py-1.5 text-[12px] font-bold text-foreground/60">
                        الملخص
                      </td>
                    </tr>
                    <tr className="price-only border-b border-foreground/10">
                      <td colSpan={4} className="px-2 py-1 text-sm text-muted-foreground">صافي الوزن</td>
                      <td className="px-2 py-1 text-end ltr-nums font-semibold">{صافي_الوزن.toFixed(2)} كجم</td>
                    </tr>
                    <tr className="price-only border-b border-foreground/10">
                      <td colSpan={4} className="px-2 py-1 text-sm text-muted-foreground">إجمالي المبيعات</td>
                      <td className="px-2 py-1 text-end ltr-nums font-semibold text-green-700 dark:text-green-400">
                        {إجمالي_مبيعات_الفاتورة.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                    <tr className="price-only border-b border-foreground/10">
                      <td colSpan={4} className="px-2 py-1 text-sm text-muted-foreground">إجمالي المرتجعات</td>
                      <td className="px-2 py-1 text-end ltr-nums font-semibold text-amber-700 dark:text-amber-400">
                        ({إجمالي_مرتجعات_الفاتورة.toLocaleString("en-US", { minimumFractionDigits: 2 })})
                      </td>
                    </tr>
                    {صفوف_المصروفات}
                    <tr className="price-only border-t-2 border-foreground/80 print:border-black">
                      <td colSpan={4} className="px-2 py-2.5 text-base font-bold">صافي الفاتورة</td>
                      <td className="px-2 py-2.5 text-end ltr-nums text-base font-bold">
                        <نص_مبلغ القيمة={فاتورة.totalAmount} />
                      </td>
                    </tr>
                  </>
                ) : (
                  <>
                    {/* فاتورة بدون مرتجعات — تصنيفات بسيطة */}
                    {مجموعات.map((م) => {
                      const أسعار_م = [...م.أسعار];
                      const سعر_نص_م = أسعار_م.length === 1 ? أسعار_م[0].toLocaleString("en-US", { minimumFractionDigits: 2 })
                        : أسعار_م.length > 1 ? `${Math.min(...أسعار_م).toFixed(0)}–${Math.max(...أسعار_م).toFixed(0)}` : "—";
                      return (
                        <tr key={م.التصنيف} className="border-b border-foreground/10 print:border-black/10">
                          <td className="px-2 py-1.5 font-medium">{م.التصنيف}</td>
                          <td className="px-2 py-1.5 text-end ltr-nums">{م.إجمالي_الكمية}</td>
                          <td className="px-2 py-1.5 text-end ltr-nums">{م.إجمالي_الوزن.toFixed(2)}</td>
                          <td className="price-only px-2 py-1.5 text-end ltr-nums text-muted-foreground text-[12px]">{سعر_نص_م}</td>
                          <td className="price-only px-2 py-1.5 text-end ltr-nums">{م.إجمالي_المبلغ.toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
                        </tr>
                      );
                    })}
                    {صفوف_المصروفات.length > 0 && (
                      <>
                        <tr className="price-only border-t border-foreground/40 print:border-black/40">
                          <td colSpan={4} className="px-2 py-1.5 text-sm text-muted-foreground">إجمالي البنود</td>
                          <td className="px-2 py-1.5 text-end ltr-nums">
                            {طرح(فاتورة.totalAmount, فاتورة.expensesTotal).toNumber().toLocaleString("en-US", { minimumFractionDigits: 2 })}
                          </td>
                        </tr>
                        {صفوف_المصروفات}
                      </>
                    )}
                    <tr className="price-only border-t-2 border-foreground/80 print:border-black">
                      <td colSpan={4} className="px-2 py-2.5 text-base font-bold">{t("inv.col.total")}</td>
                      <td className="px-2 py-2.5 text-end ltr-nums text-base font-bold">
                        <نص_مبلغ القيمة={فاتورة.totalAmount} />
                      </td>
                    </tr>
                  </>
                )}
                {/* سطر الإجمالي في وضع «بالأوزان فقط» — عدد ووزن بلا مبالغ */}
                <tr className="weights-row border-t-2 border-foreground/80 print:border-black">
                  <td className="px-2 py-2.5 text-base font-bold">{لها_مرتجعات ? "الصافي" : t("inv.col.total")}</td>
                  <td className="px-2 py-2.5 text-end ltr-nums text-base font-bold">{صافي_الكمية}</td>
                  <td className="px-2 py-2.5 text-end ltr-nums text-base font-bold">{صافي_الوزن.toFixed(2)}</td>
                </tr>
              </tbody>
            </table>

            {/* التفقيط */}
            <p className="price-only mt-2 text-[13px] text-muted-foreground">
              <span className="font-semibold text-foreground">{t("inv.v.in_words")} </span>
              {تفقيط(Math.abs(Number(فاتورة.totalAmount)))}
            </p>
          </div>
        )}

        {/* حالة دفع فاتورة الزائر + تحصيل المتبقي — تظهر على الشاشة دائماً، وطباعتها اختيارية */}
        {حالة_الدفع && (
          <div className="price-only">
          <مبدّل_طباعة_حالة_الدفع>
          <div
            className={`mt-5 rounded-xl border p-3 text-sm space-y-1.5 ${
              يحتاج_تحصيل ? "border-amber-300 bg-amber-50/60 dark:bg-amber-900/10" : "border-border"
            } print:border-black/30 print:bg-transparent`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                حالة الدفع:{" "}
                <span className={يحتاج_تحصيل ? "text-amber-700" : "text-success"}>
                  {مُنهاة
                    ? (فاتورة.writeOffAmount.greaterThan(0) ? "منتهية (تحصيل وإنهاء)" : "مدفوعة")
                    : حالة_الدفع === "مدفوعة" ? "مدفوعة" : حالة_الدفع === "جزئية" ? "مدفوعة جزئياً — معلّقة" : "معلّقة (غير محصّلة)"}
                </span>
              </span>
              {يحتاج_تحصيل && حسابات_فرعية && (
                <div className="no-print">
                  <زر_تحصيل_فاتورة
                    المعرف={فاتورة.id}
                    المتبقي={المتبقي.toString()}
                    المحصّل_سابقاً={المحصّل.toString()}
                    حسابات_الخزنة={حسابات_الخزنة.map((h) => ({ id: h.id, النوع: h.type, التسمية: تسمية_حساب_الخزنة[h.type] }))}
                    حسابات_فرعية={حسابات_فرعية}
                  />
                </div>
              )}
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>المحصّل</span>
              <نص_مبلغ القيمة={المحصّل} النوع="إيراد" />
            </div>
            {مُنهاة && فاتورة.writeOffAmount.greaterThan(0) ? (
              <>
                <div className="flex justify-between text-amber-700">
                  <span>مسامحة (لم تدخل الخزنة)</span>
                  <نص_مبلغ القيمة={فاتورة.writeOffAmount} />
                </div>
                <p className="text-[12px] text-muted-foreground no-print">
                  أُنهيت بواسطة {فاتورة.settledBy?.name ?? "—"} — <نص_تاريخ القيمة={فاتورة.settledAt!} />
                </p>
              </>
            ) : المتبقي.lessThan(0) ? (
              <div className="flex justify-between font-semibold text-primary-blue">
                <span>زيادة محصّلة (دخلت الخزنة)</span>
                <نص_مبلغ القيمة={المتبقي.negated()} />
              </div>
            ) : (
              <div className="flex justify-between font-semibold">
                <span>المتبقي</span>
                <نص_مبلغ القيمة={المتبقي.greaterThan(0) && !مُنهاة ? المتبقي : 0} النوع={يحتاج_تحصيل ? "مصروف" : "محايد"} />
              </div>
            )}
          </div>
          </مبدّل_طباعة_حالة_الدفع>
          </div>
        )}

        <div className="price-only">
        {/* مبدّل الرصيد — للعملاء المسجّلين */}
        {!هو_مورد && !عميل_زائر && فاتورة.customer && (() => {
          const إجمالي_الدفعات = فاتورة.treasuryTxns.reduce((s, t) => s + Number(t.amount), 0);
          // استخدم أول قيد دفتر أستاذ للفاتورة (مرتّب بالمعرف تصاعديًا)
          // رصيد_سابق = balanceAfter − مدين + دائن (عميل: المدين يزيد الرصيد)
          const أول_قيد = فاتورة.ledgerEntries[0];
          const الرصيد_السابق = أول_قيد
            ? Number(أول_قيد.balanceAfter) - Number(أول_قيد.debit) + Number(أول_قيد.credit)
            : 0;
          return (
            <مبدّل_رصيد_الفاتورة
              الرصيد_السابق={الرصيد_السابق}
              قيمة_الفاتورة={Number(فاتورة.totalAmount)}
              إجمالي_الدفعات={إجمالي_الدفعات}
              اسم_الطرف={فاتورة.customer.name}
              نوع_الطرف="عميل"
              اتجاه_الفاتورة="زيادة"
            />
          );
        })()}

        {/* مبدّل الرصيد — للموردين */}
        {هو_مورد && فاتورة.customer && (() => {
          const إجمالي_الدفعات = فاتورة.treasuryTxns.reduce((s, t) => s + Number(t.amount), 0);
          // استخدم أول قيد دفتر أستاذ للفاتورة
          // مورد: رصيد_سابق = balanceAfter + مدين − دائن (الدائن يزيد رصيد المورد)
          const أول_قيد = فاتورة.ledgerEntries[0];
          const الرصيد_السابق = أول_قيد
            ? Number(أول_قيد.balanceAfter) + Number(أول_قيد.debit) - Number(أول_قيد.credit)
            : 0;
          return (
            <مبدّل_رصيد_الفاتورة
              الرصيد_السابق={الرصيد_السابق}
              قيمة_الفاتورة={Number(فاتورة.totalAmount)}
              إجمالي_الدفعات={إجمالي_الدفعات}
              اسم_الطرف={فاتورة.customer.name}
              نوع_الطرف="مورد"
              اتجاه_الفاتورة={نوع_الفاتورة === "PURCHASE" ? "زيادة" : "نقصان"}
            />
          );
        })()}
        </div>

        {/* الملاحظات — آخر ما يظهر في الفاتورة */}
        {فاتورة.notes && (
          <p className="mt-5 border-t border-foreground/15 pt-3 text-sm print:border-black/20">
            <span className="font-semibold">{t("inv.v.notes_label")} </span>
            {فاتورة.notes}
          </p>
        )}

        <div className="mt-6 border-t border-border pt-3 no-print">
          <سطر_المساءلة
            أنشأ={فاتورة.createdBy?.name}
            تاريخ_الإنشاء={فاتورة.createdAt}
            عدّل={فاتورة.updatedBy?.name}
            تاريخ_التعديل={فاتورة.updatedById ? فاتورة.updatedAt : null}
          />
        </div>
      </div>
            </td>
          </tr>
        </tbody>
      </table>
      </مبدّل_الأوزان_فقط>
    </div>
  );
}
