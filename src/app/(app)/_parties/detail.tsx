import Link from "next/link";
import { notFound } from "next/navigation";
import { Printer } from "lucide-react";
import { PartyType, Prisma } from "@prisma/client";
import { تنسيق_رقم, تنسيق_مبلغ } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { ترويسة_الصفحة } from "@/components/page-header";
import { الزر } from "@/components/ui/button";
import { بطاقة_مؤشر } from "@/components/kpi-card";
import { نص_مبلغ } from "@/components/money-text";
import { الشارة } from "@/components/ui/badge";
import { سطر_المساءلة } from "@/components/accountability-line";
import { سجل_التغييرات } from "@/components/record-history";
import { زر_تحويل_مؤقت } from "./convert-temp";
import { تسمية_حساب_الخزنة } from "@/lib/enums";
import { مترجم_الخادم } from "@/lib/i18n/server";
import { اجلب_أوزان_القيود } from "@/lib/invoice-weight";
import { حركات_الطرف } from "./detail-client";
import { اجلب_خريطة_حسابات_فرعية } from "@/app/(app)/treasury/sub-account-actions";
import { TreasuryAccountType } from "@prisma/client";
import { اجلب_المواعيد } from "@/lib/payment-reminders";
import { مواعيد_العميل } from "@/components/payment-reminders/party-reminders";
import { احتسب_الدفعات_المستحقة, اجلب_الدفعات_المعلّقة } from "@/lib/pending-payments";
import { قائمة_الدفعات_المعلّقة } from "@/components/pending-payments/pending-ui";
import { زر_تصفير_الحساب } from "./write-off";

/** نقدي أولاً */
const ترتيب_الأنواع: Record<TreasuryAccountType, number> = {
  CASH: 0, VODAFONE: 1, INSTAPAY: 2, BANK: 3,
};

export async function تفاصيل_الطرف({
  المعرف,
  النوع,
}: {
  المعرف: number;
  النوع: PartyType;
}) {
  // دفعات معلّقة حلّ موعدها تُحتسب قبل قراءة الرصيد
  await احتسب_الدفعات_المستحقة();
  const طرف = await prisma.party.findUnique({
    where: { id: المعرف },
    include: {
      createdBy: { select: { name: true } },
      updatedBy: { select: { name: true } },
      ledgerEntries: {
        where: { deletedAt: null },
        orderBy: [{ date: "desc" }, { id: "desc" }],
        select: {
          id: true,
          date: true,
          docNumber: true,
          description: true,
          category: true,
          qty: true,
          price: true,
          debit: true,
          credit: true,
          balanceAfter: true,
          invoiceId: true,
          treasuryTxnId: true,
          treasuryTxn: { select: { accountId: true } },
          directPaymentId: true,
          splitPaymentId: true,
          writeOff: true,
          pending: true,
          pendingDebit: true,
          pendingCredit: true,
          postOn: true,
        },
      },
    },
  });
  if (!طرف || طرف.type !== النوع) notFound();
  const { t } = مترجم_الخادم();

  const [حسابات_خام, حسابات_فرعية] = await Promise.all([
    prisma.treasuryAccount.findMany({ orderBy: { id: "asc" } }),
    اجلب_خريطة_حسابات_فرعية(),
  ]);
  const حسابات = [...حسابات_خام].sort(
    (a, b) => ترتيب_الأنواع[a.type] - ترتيب_الأنواع[b.type]
  );

  const عميل = النوع === PartyType.CUSTOMER;
  // فواتير غير مسعّرة لهذا العميل (بلا أثر مالي بعد — بانتظار التسعير)
  const فواتير_غير_مسعّرة = عميل
    ? await prisma.invoice.findMany({
        where: { customerId: المعرف, unpriced: true },
        orderBy: { date: "desc" },
        select: { id: true, number: true, date: true, totalWeight: true, totalQty: true },
      })
    : [];
  // مجموع الكمية والوزن للفواتير غير المسعّرة (Decimal — بلا أخطاء الفاصلة العائمة)
  const إجمالي_كمية_غير_مسعّرة = فواتير_غير_مسعّرة.reduce((س, ف) => س.add(ف.totalQty), new Prisma.Decimal(0));
  const إجمالي_وزن_غير_مسعّرة = فواتير_غير_مسعّرة.reduce((س, ف) => س.add(ف.totalWeight), new Prisma.Decimal(0));
  const [مواعيد_منتظرة, مواعيد_مستلمة] = عميل
    ? await Promise.all([
        اجلب_المواعيد({ معرف_العميل: المعرف, الحالة: "PENDING" }),
        اجلب_المواعيد({ معرف_العميل: المعرف, الحالة: "RECEIVED", الحد: 10 }),
      ])
    : [[], []];
  const دفعات_معلّقة = عميل ? [] : await اجلب_الدفعات_المعلّقة({ معرف_الطرف: المعرف });
  // قيود «تصفير الحساب» مش فواتير ولا مدفوعات — بتتعرض لوحدها تحت المدفوعات
  const قيود_فعلية = طرف.ledgerEntries.filter((ح) => !ح.writeOff);
  const Σمدين = قيود_فعلية.reduce((س, ح) => س + Number(ح.debit), 0);
  const Σدائن = قيود_فعلية.reduce((س, ح) => س + Number(ح.credit), 0);
  const إجمالي_التعاملات = عميل ? Σمدين : Σدائن; // فواتير/مشتريات
  const إجمالي_المدفوعات = عميل ? Σدائن : Σمدين;
  // صافي التسويات بنفس اتجاه المدفوعات (موجب = خفّض الرصيد)
  const صافي_التصفير = طرف.ledgerEntries
    .filter((ح) => ح.writeOff)
    .reduce((س, ح) => س + (عميل ? Number(ح.credit) - Number(ح.debit) : Number(ح.debit) - Number(ح.credit)), 0);
  const الرصيد = Number(طرف.balance);

  // خريطة الشيكات المرتبطة بقيود هذا الطرف (تظهير على المورد / استلام على العميل) — لتجميع صفوفها وعرض تفاصيلها
  const معرفات_القيود = طرف.ledgerEntries.map((ح) => ح.id);
  const شيكات_مرتبطة = معرفات_القيود.length
    ? await prisma.cheque.findMany({
        where: { OR: [{ endorseLedgerEntryId: { in: معرفات_القيود } }, { partyLedgerEntryId: { in: معرفات_القيود } }] },
        select: {
          id: true, amount: true, chequeNumber: true, dueDate: true, drawerName: true,
          transferredFrom: true, bankName: true, isOpening: true, status: true, direction: true,
          endorseBatchId: true, receiptBatchId: true, issueBatchId: true, endorseLedgerEntryId: true, partyLedgerEntryId: true,
        },
      })
    : [];
  const خريطة_شيك_للقيد = new Map<number, any>();
  for (const c of شيكات_مرتبطة) {
    const أساس = {
      id: c.id,
      المبلغ: Number(c.amount),
      رقم_الشيك: c.chequeNumber,
      تاريخ_الاستحقاق: c.dueDate.toISOString(),
      اسم_المدين: c.drawerName,
      محول_من: c.transferredFrom,
      اسم_البنك: c.bankName,
      افتتاحي: c.isOpening,
      الحالة: c.status,
    };
    // جهة التظهير (المورد): معرّف معاملة التظهير يُميّز الشيكات المُظهَّرة سوياً
    if (c.endorseLedgerEntryId != null) خريطة_شيك_للقيد.set(c.endorseLedgerEntryId, { ...أساس, معرف_معاملة: c.endorseBatchId ?? null });
    // جهة الاستلام (العميل) أو التسليم (المورد): معرّف المعاملة يُميّز شيكات نفس الدفعة
    if (c.partyLedgerEntryId != null && !خريطة_شيك_للقيد.has(c.partyLedgerEntryId)) {
      const معرف_معاملة = c.direction === "INCOMING" ? c.receiptBatchId : c.issueBatchId;
      خريطة_شيك_للقيد.set(c.partyLedgerEntryId, { ...أساس, معرف_معاملة: معرف_معاملة ?? null });
    }
  }

  const أوزان_القيود = await اجلب_أوزان_القيود(طرف.ledgerEntries, النوع);

  const حركات = طرف.ledgerEntries.map((ح) => ({
    id: ح.id,
    التاريخ: ح.date.toISOString(),
    رقم_المستند: ح.docNumber,
    البيان: ح.description,
    التصنيف: ح.category,
    الكمية: ح.qty != null ? Number(ح.qty) : null,
    السعر: ح.price != null ? Number(ح.price) : null,
    مدين: Number(ح.debit),
    دائن: Number(ح.credit),
    الرصيد_بعد_الحركة: Number(ح.balanceAfter),
    معرف_الفاتورة: ح.invoiceId,
    وزن_الفاتورة: أوزان_القيود.get(ح.id) ?? null,
    معرف_خزنة: ح.treasuryTxnId,
    معرف_حساب_خزنة: ح.treasuryTxn?.accountId ?? null,
    معرف_دفع_مباشر: ح.directPaymentId,
    معرف_دفعة_موزعة: ح.splitPaymentId,
    شيك_مرتبط: خريطة_شيك_للقيد.get(ح.id) ?? null,
    مرتبط: ح.invoiceId != null || ح.treasuryTxnId != null || ح.directPaymentId != null || ح.splitPaymentId != null,
    // دفعة معلّقة: خرجت من الخزنة لكن لا تُحتسب على الحساب بعد (مدين/دائن = 0)
    تصفير: ح.writeOff,
    معلّق: ح.pending
      ? { المبلغ: Number(ح.pendingDebit ?? 0) + Number(ح.pendingCredit ?? 0), حتى: ح.postOn ? ح.postOn.toISOString().slice(0, 10) : null }
      : null,
  }));

  return (
    <div>
      <ترويسة_الصفحة
        العنوان={طرف.name}
        الوصف={عميل ? t("party.d.statement_customer") : t("party.d.statement_supplier")}
        إجراء={
          <>
            <الزر variant="outline" asChild>
              <Link href={`/reports?${new URLSearchParams({ نوع: عميل ? "كشف_عميل" : "كشف_مورد", طرف: String(طرف.id) }).toString()}`}>
                <Printer className="size-4" /> طباعة كشف حساب
              </Link>
            </الزر>
            <سجل_التغييرات النوع="الطرف" المعرف={طرف.id} />
          </>
        }
      />

      <div className="mb-4 card-soft p-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span className="text-muted-foreground">{t("party.col.phone")}:</span>
            {(() => {
              const أرقام = طرف.phones as { رقم: string; تسمية: string | null }[];
              if (Array.isArray(أرقام) && أرقام.length > 0) {
                return أرقام.map((ه, i) => (
                  <span key={i} className="ltr-nums">
                    {ه.رقم}
                    {ه.تسمية && <span className="text-muted-foreground mr-1 text-xs">({ه.تسمية})</span>}
                  </span>
                ));
              }
              return <span className="ltr-nums">{طرف.phone || "—"}</span>;
            })()}
          </span>
          <span>{t("party.f.address")}: {طرف.address || "—"}</span>
          {طرف.creditLimit != null && (
            <span>
              {t("party.f.credit_limit")}: <نص_مبلغ القيمة={طرف.creditLimit} />
            </span>
          )}
          <الشارة variant="navy">{عميل ? t("party.badge_customer") : t("party.badge_supplier")}</الشارة>
          {طرف.isTemporary && <الشارة variant="warning">حساب مؤقت</الشارة>}
        </div>
        {طرف.isTemporary && عميل && (
          <div className="mt-3">
            <زر_تحويل_مؤقت
              المعرف={طرف.id}
              الاسم_الحالي={طرف.name}
              الهاتف_الحالي={طرف.phone}
              العنوان_الحالي={طرف.address}
              ملاحظات_حالية={طرف.notes}
            />
          </div>
        )}
        {طرف.notes && <p className="mt-2 text-sm text-muted-foreground">{طرف.notes}</p>}
        <div className="mt-3 border-t border-border pt-3">
          <سطر_المساءلة
            أنشأ={طرف.createdBy?.name}
            تاريخ_الإنشاء={طرف.createdAt}
            عدّل={طرف.updatedBy?.name}
            تاريخ_التعديل={طرف.updatedById ? طرف.updatedAt : null}
          />
        </div>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <بطاقة_مؤشر
          العنوان={عميل ? t("party.d.total_invoices") : t("party.d.total_purchases")}
          القيمة={<نص_مبلغ القيمة={إجمالي_التعاملات} />}
          لون="navy"
        />
        <بطاقة_مؤشر
          العنوان={t("party.d.total_payments")}
          القيمة={<نص_مبلغ القيمة={إجمالي_المدفوعات} />}
          لون="success"
          وصف={صافي_التصفير !== 0 ? `+ تسويات تصفير الحساب: ${تنسيق_مبلغ(صافي_التصفير)}` : undefined}
        />
        <بطاقة_مؤشر
          العنوان={عميل ? t("party.d.balance_debt") : t("party.d.balance_payable")}
          القيمة={<نص_مبلغ القيمة={Math.abs(الرصيد)} />}
          لون={الرصيد > 0 ? "danger" : "success"}
          وصف={
            الرصيد > 0
              ? عميل
                ? t("party.d.owes_us")
                : t("party.bal.payable")
              : الرصيد < 0
                ? t("party.bal.advance")
                : t("party.d.fully_settled")
          }
        />
      </div>

      {عميل && (
        <مواعيد_العميل
          العميل={{ id: طرف.id, الاسم: طرف.name }}
          المنتظرة={مواعيد_منتظرة}
          المستلمة={مواعيد_مستلمة}
        />
      )}

      {فواتير_غير_مسعّرة.length > 0 && (
        <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4">
          <h2 className="mb-3 text-base font-semibold text-amber-900">
            فواتير غير مسعّرة (بانتظار التسعير) — {فواتير_غير_مسعّرة.length}
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-amber-800/80">
                <tr className="text-start">
                  <th className="px-2 py-1.5 text-start font-medium">رقم الفاتورة</th>
                  <th className="px-2 py-1.5 text-start font-medium">التاريخ</th>
                  <th className="px-2 py-1.5 text-end font-medium">الكمية</th>
                  <th className="px-2 py-1.5 text-end font-medium">الوزن (كجم)</th>
                  <th className="px-2 py-1.5 text-end font-medium">إجراء</th>
                </tr>
              </thead>
              <tbody>
                {فواتير_غير_مسعّرة.map((ف) => (
                  <tr key={ف.id} className="border-t border-amber-200">
                    <td className="px-2 py-1.5 ltr-nums">
                      <Link href={`/invoices/${ف.id}`} className="font-medium text-primary-blue hover:underline">
                        {ف.number ? String(ف.number).padStart(7, "0") : "—"}
                      </Link>
                    </td>
                    <td className="px-2 py-1.5 ltr-nums">
                      {new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" }).format(ف.date)}
                    </td>
                    <td className="px-2 py-1.5 text-end ltr-nums">{تنسيق_رقم(ف.totalQty)}</td>
                    <td className="px-2 py-1.5 text-end ltr-nums">{تنسيق_رقم(ف.totalWeight)}</td>
                    <td className="px-2 py-1.5 text-end">
                      <Link href={`/invoices/${ف.id}/edit`} className="rounded-md bg-amber-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-700">
                        سعّر الآن
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-amber-400 bg-amber-100/70 font-semibold text-amber-950">
                  <td className="px-2 py-2" colSpan={2}>الإجمالي ({فواتير_غير_مسعّرة.length} فاتورة)</td>
                  <td className="px-2 py-2 text-end ltr-nums">{تنسيق_رقم(إجمالي_كمية_غير_مسعّرة)}</td>
                  <td className="px-2 py-2 text-end ltr-nums">{تنسيق_رقم(إجمالي_وزن_غير_مسعّرة)} كجم</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="mt-2 text-[12px] text-amber-800">هذه الفواتير محفوظة على حساب العميل بلا أثر مالي حتى تُسعَّر.</p>
        </div>
      )}

      <قائمة_الدفعات_المعلّقة الدفعات={دفعات_معلّقة} />

      <h2 className="mb-3 text-lg font-semibold">{t("party.d.ledger")}</h2>
      <حركات_الطرف
        الطرف={{ id: طرف.id, النوع: طرف.type }}
        الحركات={حركات}
        رصيد_ابتدائي={Number(طرف.openingBalance)}
        حسابات_الخزنة={حسابات.map((h) => ({
          id: h.id,
          النوع: h.type,
          التسمية: تسمية_حساب_الخزنة[h.type],
        }))}
        حسابات_فرعية={حسابات_فرعية}
        أزرار_إضافية={
          <زر_تصفير_الحساب
            الطرف={{ id: طرف.id, الاسم: طرف.name, النوع: طرف.type }}
            الرصيد={طرف.balance.toString()}
            فواتير_غير_مسعّرة={فواتير_غير_مسعّرة.length}
            دفعات_معلّقة={دفعات_معلّقة.length}
          />
        }
      />
    </div>
  );
}
