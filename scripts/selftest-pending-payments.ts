/**
 * اختبار: دفعات الموردين المعلّقة — الخزنة تتخصم فوراً، وحساب المورد لا يتأثر حتى الاحتساب
 * (يدوياً أو تلقائياً في يوم محدد). التعديل يحفظ التعليق، والحذف يعكس الخزنة فقط، والاحتساب لا يتكرر.
 *   npx tsx --env-file=.env scripts/selftest-pending-payments.ts
 */
import { PrismaClient } from "@prisma/client";
import { أنشئ_عملية_مرتبطة, اعكس_عملية_مرتبطة, أنشئ_دفعة_موزعة, حذف_دفعة_موزعة } from "../src/lib/integration";
import { أضف_قيد } from "../src/lib/ledger";
import {
  حلّل_الاحتساب, اقرأ_تعليق, طبّق_تعليق, علّق_قيد, احتسب_قيد_معلّق, احتسب_الدفعات_المستحقة, اجلب_الدفعات_المعلّقة,
} from "../src/lib/pending-payments";
import { تقرير_كشف_حساب } from "../src/lib/reports";
import { اليوم, مفتاح_اليوم } from "../src/lib/date";

const prisma = new PrismaClient();
const N = (v: unknown) => Number(v);
function تحقق(ش: boolean, ر: string) { if (!ش) throw new Error("فشل: " + ر); console.log("✓ " + ر); }
const رصيد_حساب = async (id: number) => N((await prisma.treasuryAccount.findUniqueOrThrow({ where: { id } })).balance);
const رصيد_طرف = async (id: number) => N((await prisma.party.findUniqueOrThrow({ where: { id } })).balance);
const يوم_بعد = (أيام: number) => new Date(اليوم().getTime() + أيام * 86_400_000);

async function صرف(مورد: number, حساب: number, مستخدم: number, مبلغ: number, تعليق: { حتى: Date | null } | null) {
  return prisma.$transaction(async (tx) => {
    const r = await أنشئ_عملية_مرتبطة(tx, {
      الاتجاه: "صرف", معرف_الطرف: مورد, اسم_الطرف: "سارة اختبار", المبلغ: مبلغ,
      التاريخ: اليوم(), معرف_الحساب: حساب, أنشأ: مستخدم,
    });
    await طبّق_تعليق(tx, r.معرف_القيد, تعليق);
    return r;
  });
}

async function main() {
  const ahmed = await prisma.user.findUniqueOrThrow({ where: { username: "ahmed" } });
  const cash = await prisma.treasuryAccount.findUniqueOrThrow({ where: { type: "CASH" } });
  const خزنة0 = await رصيد_حساب(cash.id);
  const مورد = await prisma.party.create({ data: { name: "سارة اختبار معلّق", type: "SUPPLIER", createdById: ahmed.id } });

  try {
    // ── التحقق من اختيار الاحتساب ──
    تحقق(حلّل_الاحتساب({ الاحتساب: "الآن" }).تعليق === null, "«الآن» = بلا تعليق");
    تحقق(حلّل_الاحتساب({ الاحتساب: "معلّق" }).تعليق?.حتى === null, "«معلّق» = حتى التأكيد");
    تحقق(!!حلّل_الاحتساب({ الاحتساب: "في_تاريخ", تاريخ_الاحتساب: اليوم().toISOString().slice(0, 10) }).خطأ, "«في يوم» = النهارده مرفوض");
    تحقق(!!حلّل_الاحتساب({ الاحتساب: "في_تاريخ", تاريخ_الاحتساب: null }).خطأ, "«في يوم» بلا تاريخ مرفوض");
    تحقق(حلّل_الاحتساب({ الاحتساب: "في_تاريخ", تاريخ_الاحتساب: يوم_بعد(3).toISOString().slice(0, 10) }).تعليق?.حتى?.getTime() === يوم_بعد(3).getTime(), "«في يوم» بعد 3 أيام مقبول");

    // ── مشتريات 200,000 على المورد (مستحق له) ──
    await prisma.$transaction((tx) => أضف_قيد(tx, { معرف_الطرف: مورد.id, التاريخ: يوم_بعد(-5), البيان: "مشتريات", دائن: 200000, أنشأ: ahmed.id }));
    تحقق(await رصيد_طرف(مورد.id) === 200000, "المستحق للمورد 200,000");

    // ── صرف 100,000 معلّق ──
    const أ = await صرف(مورد.id, cash.id, ahmed.id, 100000, { حتى: null });
    تحقق(await رصيد_حساب(cash.id) === خزنة0 - 100000, "الخزنة اتخصم منها 100,000 فوراً");
    تحقق(await رصيد_طرف(مورد.id) === 200000, "رصيد المورد ما اتأثرش (لسه 200,000)");
    const قيد_أ = await prisma.ledgerEntry.findUniqueOrThrow({ where: { id: أ.معرف_القيد } });
    تحقق(قيد_أ.pending && N(قيد_أ.debit) === 0 && N(قيد_أ.pendingDebit) === 100000, "القيد معلّق: مدين 0 والمبلغ محفوظ 100,000");
    const قائمة = await اجلب_الدفعات_المعلّقة({ معرف_الطرف: مورد.id });
    تحقق(قائمة.length === 1 && قائمة[0].المبلغ === 100000 && قائمة[0].موعد_الاحتساب === null, "تظهر في قائمة الدفعات المعلّقة");

    const كشف = (await تقرير_كشف_حساب(مورد.id))!;
    const صف = كشف.الصفوف.find((r) => r.البيان.includes("معلّقة"));
    تحقق(!!صف && صف.مدين === 0 && صف.دائن === 0, "كشف الحساب: الصف ظاهر بدون أثر على المدين/الدائن");
    تحقق(كشف.الرصيد_الختامي === 200000 && كشف.إجمالي_المدفوعات === 0, "كشف الحساب: الرصيد 200,000 والمدفوعات 0");

    // ── تعديل المبلغ لـ 120,000 (عكس وإعادة تطبيق) — يفضل معلّق ──
    const أ2 = await prisma.$transaction(async (tx) => {
      const تعليق_سابق = await اقرأ_تعليق(tx, { treasuryTxnId: أ.معرف_حركة_الخزنة });
      await اعكس_عملية_مرتبطة(tx, أ.معرف_حركة_الخزنة);
      const r = await أنشئ_عملية_مرتبطة(tx, {
        الاتجاه: "صرف", معرف_الطرف: مورد.id, اسم_الطرف: "سارة اختبار", المبلغ: 120000,
        التاريخ: اليوم(), معرف_الحساب: cash.id, أنشأ: ahmed.id,
      });
      await طبّق_تعليق(tx, r.معرف_القيد, تعليق_سابق);
      return r;
    });
    تحقق(await رصيد_حساب(cash.id) === خزنة0 - 120000, "بعد التعديل: الخزنة −120,000");
    تحقق(await رصيد_طرف(مورد.id) === 200000, "بعد التعديل: الدفعة لسه معلّقة والرصيد 200,000");

    // ── احتساب يدوي ──
    const تم = await prisma.$transaction((tx) => احتسب_قيد_معلّق(tx, أ2.معرف_القيد, { يوم_الاحتساب: اليوم(), بواسطة: ahmed.id }));
    تحقق(تم, "الاحتساب اتنفّذ");
    تحقق(await رصيد_طرف(مورد.id) === 80000, "بعد الاحتساب: المستحق 200,000 − 120,000 = 80,000");
    const مكرر = await prisma.$transaction((tx) => احتسب_قيد_معلّق(tx, أ2.معرف_القيد, { يوم_الاحتساب: اليوم(), بواسطة: ahmed.id }));
    تحقق(!مكرر && await رصيد_طرف(مورد.id) === 80000, "الاحتساب مرة تانية ما بيعملش حاجة");
    const بعد = await prisma.ledgerEntry.findUniqueOrThrow({ where: { id: أ2.معرف_القيد } });
    تحقق(!بعد.pending && N(بعد.debit) === 120000 && بعد.confirmedById === ahmed.id, "القيد بقى عادي: مدين 120,000 + مين أكّد");
    تحقق(await رصيد_حساب(cash.id) === خزنة0 - 120000, "الاحتساب ما لمسش الخزنة");

    // ── صرف 50,000 يُحتسب بعد يومين ──
    const ب = await صرف(مورد.id, cash.id, ahmed.id, 50000, { حتى: يوم_بعد(2) });
    تحقق(await احتسب_الدفعات_المستحقة() === 0 && await رصيد_طرف(مورد.id) === 80000, "قبل الموعد: ما اتحسبتش");
    // محاكاة مرور الوقت: الموعد بقى امبارح (ماحدش فتح البرنامج يومها)
    await prisma.ledgerEntry.update({ where: { id: ب.معرف_القيد }, data: { postOn: يوم_بعد(-1) } });
    const [ع1, ع2] = await Promise.all([احتسب_الدفعات_المستحقة(), احتسب_الدفعات_المستحقة()]);
    تحقق(ع1 + ع2 === 1, "طلبان متزامنان: اتحسبت مرة واحدة بس");
    تحقق(await رصيد_طرف(مورد.id) === 30000, "بعد الموعد: المستحق 80,000 − 50,000 = 30,000");
    const قيد_ب = await prisma.ledgerEntry.findUniqueOrThrow({ where: { id: ب.معرف_القيد } });
    تحقق(مفتاح_اليوم(قيد_ب.date) === يوم_بعد(-1).toISOString().slice(0, 10), "تاريخ القيد (بتوقيت القاهرة) = يوم الموعد نفسه");
    const سجل = await prisma.activityLog.findFirst({ where: { entityType: "حركة_الحساب", entityId: ب.معرف_القيد }, orderBy: { id: "desc" } });
    تحقق(!!سجل && (سجل.details as { تلقائي?: boolean }).تلقائي === true, "سجل العمليات فيه الاحتساب التلقائي");

    // ── تعليق دفعة كانت محتسبة (اتسجّلت «الآن» بالغلط) ──
    const ج = await صرف(مورد.id, cash.id, ahmed.id, 10000, null);
    تحقق(await رصيد_طرف(مورد.id) === 20000, "صرف عادي 10,000: المستحق 20,000");
    await prisma.$transaction((tx) => علّق_قيد(tx, ج.معرف_القيد, null));
    تحقق(await رصيد_طرف(مورد.id) === 30000, "بعد تعليقها: المستحق رجع 30,000");

    // ── حذف دفعة معلّقة: الخزنة ترجع والرصيد ما يتغيرش ──
    const خزنة_قبل = await رصيد_حساب(cash.id);
    await prisma.$transaction((tx) => اعكس_عملية_مرتبطة(tx, ج.معرف_حركة_الخزنة));
    تحقق(await رصيد_حساب(cash.id) === خزنة_قبل + 10000, "حذف المعلّقة: الخزنة رجعلها 10,000");
    تحقق(await رصيد_طرف(مورد.id) === 30000, "حذف المعلّقة: رصيد المورد زي ما هو");

    // ── دفعة موزّعة معلّقة ──
    const م = await prisma.$transaction(async (tx) => {
      const r = await أنشئ_دفعة_موزعة(tx, {
        الاتجاه: "صرف", معرف_الطرف: مورد.id, اسم_الطرف: "سارة اختبار", الإجمالي: 7000, التاريخ: اليوم(),
        بنود: [{ معرف_الحساب: cash.id, المبلغ: 3000 }, { معرف_الحساب: cash.id, المبلغ: 4000 }], أنشأ: ahmed.id,
      });
      await طبّق_تعليق(tx, r.معرف_القيد, { حتى: null });
      return r;
    });
    تحقق(await رصيد_طرف(مورد.id) === 30000, "موزّعة معلّقة: الرصيد ما اتأثرش");
    تحقق(!!(await prisma.$transaction((tx) => اقرأ_تعليق(tx, { splitPaymentId: م.معرف_المجموعة }))), "موزّعة: حالة التعليق مقروءة للتعديل");
    await prisma.$transaction((tx) => حذف_دفعة_موزعة(tx, م.معرف_المجموعة));
    تحقق(await رصيد_طرف(مورد.id) === 30000, "حذف الموزّعة المعلّقة: الرصيد زي ما هو");

    // ── الخزنة النهائية = مجموع الصرف الفعلي (120,000 + 50,000) ──
    تحقق(await رصيد_حساب(cash.id) === خزنة0 - 170000, "الخزنة النهائية −170,000 (المحذوف رجع)");
  } finally {
    await prisma.activityLog.deleteMany({ where: { entityType: "حركة_الحساب", entityId: { in: (await prisma.ledgerEntry.findMany({ where: { partyId: مورد.id }, select: { id: true } })).map((q) => q.id) } } });
    await prisma.ledgerEntry.deleteMany({ where: { partyId: مورد.id } });
    const حركات = await prisma.treasuryTxn.findMany({ where: { partyId: مورد.id }, select: { splitPaymentId: true } });
    await prisma.treasuryTxn.deleteMany({ where: { partyId: مورد.id } });
    const مجموعات = حركات.map((h) => h.splitPaymentId).filter((x): x is number => x != null);
    if (مجموعات.length) await prisma.splitPayment.deleteMany({ where: { id: { in: مجموعات } } });
    await prisma.party.delete({ where: { id: مورد.id } });
    // إعادة حساب الخزنة بعد حذف حركات الاختبار
    const { أعد_حساب_حساب_الخزنة } = await import("../src/lib/treasury");
    await prisma.$transaction((tx) => أعد_حساب_حساب_الخزنة(tx, cash.id));
    console.log("✓ تم التنظيف");
  }
}
main().then(() => { console.log("\n✅ نجح اختبار الدفعات المعلّقة"); process.exit(0); })
  .catch((e) => { console.error("\n❌ فشل:", e.message); process.exit(1); })
  .finally(() => prisma.$disconnect());
