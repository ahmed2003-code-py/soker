import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { د } from "@/lib/decimal";
import { أعد_حساب_سلسلة_الطرف } from "@/lib/ledger";
import { تسجيل_عملية } from "@/lib/activity";
import { ألصق_الوقت_الحالي, اليوم, تحليل_تاريخ } from "@/lib/date";

/**
 * الدفعات المعلّقة على حساب الطرف (مثال: صرف لمورد خرج من الخزنة الآن، لكن لا يُحتسب على حسابه
 * إلا بعد تأكيد المالك أو في يوم محدد).
 *
 * التمثيل: القيد موجود في دفتر الطرف لكن debit/credit = 0 أثناء التعليق، والمبلغ محفوظ في
 * pendingDebit/pendingCredit. فكل منطق الأرصدة والمجاميع والتقارير القائم يتجاهله تلقائياً بلا تعديل.
 * عند الاحتساب: يُنقل المبلغ إلى debit/credit، ويصبح تاريخ القيد = يوم الاحتساب، ويُعاد حساب السلسلة.
 * الخزنة لا تتأثر بالتعليق إطلاقاً (الحركة مسجّلة فوراً).
 */

type عميل_معاملة = Prisma.TransactionClient;

import type { وضع_الاحتساب } from "@/lib/schemas/pending";
export type { وضع_الاحتساب };

/** حالة تعليق قيد — null = قيد عادي محتسب */
export type تعليق = { حتى: Date | null } | null;

/**
 * التعليق متاح لـ«الدفعة» فقط، يعني الحركة اللي بتقلّل رصيد الطرف:
 *  - عميل: تحصيل منه (دائن) — الفلوس دخلت الخزنة/الشيك اتسلّم، والحساب يستنى التأكيد.
 *  - مورد: صرف له (مدين) — الفلوس خرجت/الشيك اتظهّر أو اتسلّم، والحساب يستنى التأكيد.
 * نفس القاعدة للجهتين (مرآة) — الحركة العكسية (رد فلوس/ارتداد) ماتتعلّقش.
 */
export function يقبل_التعليق(نوع_الطرف: "CUSTOMER" | "SUPPLIER", الاتجاه: "تحصيل" | "صرف"): boolean {
  return الاتجاه === (نوع_الطرف === "CUSTOMER" ? "تحصيل" : "صرف");
}

/** رسالة نجاح تسجيل دفعة معلّقة حسب نوع الطرف */
export function رسالة_دفعة_معلّقة(نوع_الطرف: "CUSTOMER" | "SUPPLIER"): string {
  return نوع_الطرف === "CUSTOMER"
    ? "تم التحصيل في الخزنة — الدفعة معلّقة على حساب العميل لحد الاحتساب"
    : "تم الصرف من الخزنة — الدفعة معلّقة على حساب المورد لحد الاحتساب";
}

/**
 * حوّل اختيار المستخدم إلى حالة تعليق (أو خطأ عربي).
 * «في_تاريخ» يجب أن يكون بعد اليوم — لليوم نفسه يكفي «الآن».
 */
export function حلّل_الاحتساب(ب: { الاحتساب?: وضع_الاحتساب; تاريخ_الاحتساب?: string | null }):
  { تعليق: تعليق; خطأ?: undefined } | { تعليق?: undefined; خطأ: string } {
  const وضع = ب.الاحتساب ?? "الآن";
  if (وضع === "الآن") return { تعليق: null };
  if (وضع === "معلّق") return { تعليق: { حتى: null } };
  const تاريخ = تحليل_تاريخ(ب.تاريخ_الاحتساب);
  if (!تاريخ) return { خطأ: "اختر يوم احتساب الدفعة على الحساب" };
  if (تاريخ.getTime() <= اليوم().getTime()) return { خطأ: "يوم الاحتساب لازم يكون بعد النهارده — للاحتساب الآن اختر «تُحتسب الآن»" };
  return { تعليق: { حتى: تاريخ } };
}

/** حالة تعليق قيد قائم (لحفظها عند عكس العملية وإعادة تطبيقها في التعديل) */
export async function اقرأ_تعليق(tx: عميل_معاملة, where: Prisma.LedgerEntryWhereInput): Promise<تعليق> {
  const قيد = await tx.ledgerEntry.findFirst({
    where: { ...where, deletedAt: null },
    select: { pending: true, postOn: true },
  });
  return قيد?.pending ? { حتى: قيد.postOn } : null;
}

/**
 * علّق قيداً محتسباً: ينقل المبلغ من debit/credit إلى pending* ويعيد حساب سلسلة الطرف.
 * يُستدعى مباشرة بعد إنشاء القيد بالطريقة المعتادة (داخل نفس المعاملة).
 */
export async function علّق_قيد(tx: عميل_معاملة, معرف_القيد: number, حتى: Date | null) {
  const قيد = await tx.ledgerEntry.findUniqueOrThrow({
    where: { id: معرف_القيد },
    select: { partyId: true, debit: true, credit: true, pending: true },
  });
  if (قيد.pending) {
    await tx.ledgerEntry.update({ where: { id: معرف_القيد }, data: { postOn: حتى } });
    return;
  }
  await tx.ledgerEntry.update({
    where: { id: معرف_القيد },
    data: {
      pending: true,
      pendingDebit: قيد.debit,
      pendingCredit: قيد.credit,
      debit: 0,
      credit: 0,
      postOn: حتى,
      confirmedAt: null,
      confirmedById: null,
    },
  });
  await أعد_حساب_سلسلة_الطرف(tx, قيد.partyId);
}

/** طبّق حالة تعليق (إن وُجدت) على قيد أُنشئ للتو */
export async function طبّق_تعليق(tx: عميل_معاملة, معرف_القيد: number | null | undefined, ت: تعليق | undefined) {
  if (ت && معرف_القيد) await علّق_قيد(tx, معرف_القيد, ت.حتى);
}

/**
 * احتسب قيداً معلّقاً على الطرف: المبلغ يدخل الرصيد بتاريخ يوم الاحتساب.
 * آمن ضد التكرار (طلبان متزامنان): التحويل مشروط بـ pending = true، فالثاني لا يجد شيئاً.
 * يُرجع true لو تم الاحتساب فعلاً.
 */
export async function احتسب_قيد_معلّق(
  tx: عميل_معاملة,
  معرف_القيد: number,
  ب: { يوم_الاحتساب: Date; بواسطة: number }
): Promise<boolean> {
  const قيد = await tx.ledgerEntry.findUnique({
    where: { id: معرف_القيد },
    select: { partyId: true, pending: true, pendingDebit: true, pendingCredit: true, deletedAt: true },
  });
  if (!قيد || !قيد.pending || قيد.deletedAt) return false;
  const تم = await tx.ledgerEntry.updateMany({
    where: { id: معرف_القيد, pending: true },
    data: {
      pending: false,
      debit: د(قيد.pendingDebit ?? 0),
      credit: د(قيد.pendingCredit ?? 0),
      pendingDebit: null,
      pendingCredit: null,
      postOn: null,
      date: ألصق_الوقت_الحالي(ب.يوم_الاحتساب),
      confirmedAt: new Date(),
      confirmedById: ب.بواسطة,
      updatedById: ب.بواسطة,
    },
  });
  if (تم.count === 0) return false;
  await أعد_حساب_سلسلة_الطرف(tx, قيد.partyId);
  return true;
}

/**
 * احتسب كل الدفعات المعلّقة التي حلّ موعدها (postOn ≤ اليوم بتوقيت القاهرة).
 * تُستدعى عند فتح الصفحات (التخطيط، صفحة الطرف، اللوحة، كشف الحساب) — استعلام واحد مفهرس
 * يرجع فوراً لو لا شيء مستحق. كل قيد في معاملة مستقلة + سطر في سجل العمليات.
 * تاريخ القيد بعد الاحتساب = يوم الموعد نفسه (حتى لو لم يفتح أحد البرنامج يومها).
 */
export async function احتسب_الدفعات_المستحقة(): Promise<number> {
  const مستحقة = await prisma.ledgerEntry.findMany({
    where: { pending: true, deletedAt: null, postOn: { lte: اليوم() } },
    select: { id: true, postOn: true, createdById: true, pendingDebit: true, pendingCredit: true, party: { select: { name: true } } },
    take: 200,
  });
  let عدد = 0;
  for (const ق of مستحقة) {
    try {
      await prisma.$transaction(async (tx) => {
        // الفاعل = من سجّل الدفعة وحدّد موعدها (الاحتساب تنفيذ تلقائي لقراره) — موسوم بـ «تلقائي»
        const تم = await احتسب_قيد_معلّق(tx, ق.id, { يوم_الاحتساب: ق.postOn!, بواسطة: ق.createdById });
        if (!تم) return;
        عدد++;
        await تسجيل_عملية(tx, {
          المستخدم: ق.createdById,
          العملية: "UPDATE",
          نوع_الكيان: "حركة_الحساب",
          معرف_الكيان: ق.id,
          التفاصيل: {
            احتساب_دفعة_معلّقة: true,
            تلقائي: true,
            في_موعد: ق.postOn!.toISOString().slice(0, 10),
            الطرف: ق.party.name,
            المبلغ: د(ق.pendingDebit ?? 0).plus(ق.pendingCredit ?? 0).toString(),
          },
        });
      }, { timeout: 20000 });
    } catch (e) {
      console.error("تعذّر احتساب دفعة معلّقة مستحقة", ق.id, e);
    }
  }
  return عدد;
}

/** دفعة معلّقة للعرض (لوحة التحكم / صفحة الطرف) */
export type دفعة_معلّقة = {
  id: number; // معرف القيد
  معرف_الطرف: number;
  اسم_الطرف: string;
  نوع_الطرف: "CUSTOMER" | "SUPPLIER";
  المبلغ: number;
  تاريخ_الصرف: string; // ISO — يوم خروج الفلوس من الخزنة
  موعد_الاحتساب: string | null; // yyyy-MM-dd — null = حتى التأكيد اليدوي
  البيان: string;
  أنشئ_بواسطة: string;
};

export async function اجلب_الدفعات_المعلّقة(ف: { معرف_الطرف?: number } = {}): Promise<دفعة_معلّقة[]> {
  const صفوف = await prisma.ledgerEntry.findMany({
    where: { pending: true, deletedAt: null, ...(ف.معرف_الطرف ? { partyId: ف.معرف_الطرف } : {}) },
    orderBy: [{ postOn: { sort: "asc", nulls: "first" } }, { date: "asc" }, { id: "asc" }],
    select: {
      id: true, partyId: true, date: true, description: true, postOn: true,
      pendingDebit: true, pendingCredit: true,
      party: { select: { name: true, type: true } },
      createdBy: { select: { name: true } },
    },
  });
  return صفوف.map((ص) => ({
    id: ص.id,
    معرف_الطرف: ص.partyId,
    اسم_الطرف: ص.party.name,
    نوع_الطرف: ص.party.type,
    المبلغ: Number(ص.pendingDebit ?? 0) + Number(ص.pendingCredit ?? 0),
    تاريخ_الصرف: ص.date.toISOString(),
    موعد_الاحتساب: ص.postOn ? ص.postOn.toISOString().slice(0, 10) : null,
    البيان: ص.description,
    أنشئ_بواسطة: ص.createdBy.name,
  }));
}
