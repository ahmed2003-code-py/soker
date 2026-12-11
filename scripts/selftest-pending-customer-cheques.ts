/**
 * اختبار من الطرف للطرف على الإجراءات الحقيقية: الدفعات المعلّقة للعميل وللشيكات.
 *  - تحصيل من عميل «معلّق»: الخزنة تزيد فوراً ومديونية العميل ما تتغيّرش لحد الاحتساب؛ التعديل يحفظ التعليق.
 *  - شيك وارد من عميل معلّق: يفضل معلّق بعد تعديله وبعد إيداعه في البنك، ثم يتحسب.
 *  - شيكات مُظهَّرة لمورد (مجموعة): تتعلّق سوا، وارتداد شيك منها يشيل قيده بلا أثر، والباقي يتحسب.
 *  - شيك صادر لمورد معلّق: يفضل معلّق بعد صرفه من البنك.
 *   npx tsx --env-file=.env --require ./scripts/selftest-stubs/preload.cjs scripts/selftest-pending-customer-cheques.ts
 * ⚠ بيكتب في القاعدة المحلية ويمسح بياناته في الآخر — ماتشغّلوش على الإنتاج.
 */
import { PrismaClient } from "@prisma/client";
import { سجّل_عملية_مرتبطة, عدّل_عملية_مرتبطة, احذف_عملية_مرتبطة } from "../src/app/(app)/_integration/actions";
import { غيّر_احتساب_دفعة } from "../src/app/(app)/_parties/actions";
import { تعديل_شيك, تغيير_حالة_شيك, ظهّر_شيكات_لمورد } from "../src/app/(app)/cheques/actions";
import { زامن_آثار_الشيك } from "../src/lib/cheques-accounting";
import { أضف_قيد } from "../src/lib/ledger";
import { اجلب_الدفعات_المعلّقة } from "../src/lib/pending-payments";
import { أعد_حساب_حساب_الخزنة } from "../src/lib/treasury";

const prisma = new PrismaClient();
const N = (v: unknown) => Number(v);
let فشل_عدد = 0;
function تحقق(ش: boolean, ر: string) { if (!ش) { فشل_عدد++; console.log("✗ " + ر); } else console.log("✓ " + ر); }
const رصيد = async (id: number) => N((await prisma.party.findUniqueOrThrow({ where: { id } })).balance);
const رصيد_حساب = async (id: number) => N((await prisma.treasuryAccount.findUniqueOrThrow({ where: { id } })).balance);
const قيد = (id: number) => prisma.ledgerEntry.findUniqueOrThrow({ where: { id } });
const شيك = (id: number) => prisma.cheque.findUniqueOrThrow({ where: { id } });
const اليوم_نص = () => new Date().toISOString().slice(0, 10);

let العميل = 0, المورد = 0, cash = 0, bank = 0;
const شيكات_الاختبار: number[] = [];

async function شيك_وارد(مبلغ: number, رقم: string) {
  const ahmed = await prisma.user.findUniqueOrThrow({ where: { username: "ahmed" } });
  const c = await prisma.cheque.create({ data: { drawerName: "اختبار", amount: مبلغ, chequeNumber: رقم, direction: "INCOMING", accountingVersion: 2, dueDate: new Date("2026-12-30"), status: "REGISTERED", partyId: العميل, createdById: ahmed.id } });
  await prisma.$transaction(async (tx) => { const x = await tx.cheque.findUniqueOrThrow({ where: { id: c.id } }); await زامن_آثار_الشيك(tx, x, "REGISTERED", {}, ahmed.id); });
  شيكات_الاختبار.push(c.id);
  return c.id;
}

async function تحصيل_العميل() {
  console.log("── تحصيل من عميل معلّق ──");
  تحقق(await رصيد(العميل) === 100000, "مديونية العميل 100,000");
  const خزنة0 = await رصيد_حساب(cash);
  const r = await سجّل_عملية_مرتبطة({ معرف_الطرف: العميل, التاريخ: اليوم_نص(), مبلغ_له: "30000", معرف_حساب_الخزنة: cash, الاحتساب: "معلّق" });
  تحقق(r.نجاح && /العميل/.test(r.رسالة), "التحصيل المعلّق اتسجّل برسالة العميل");
  تحقق(await رصيد_حساب(cash) === خزنة0 + 30000, "الخزنة زادت 30,000 فوراً");
  تحقق(await رصيد(العميل) === 100000, "مديونية العميل ما اتغيّرتش");
  const معرف_حركة = r.بيانات!.معرف_حركة_الخزنة;
  const ق = await prisma.ledgerEntry.findFirstOrThrow({ where: { treasuryTxnId: معرف_حركة, deletedAt: null } });
  تحقق(ق.pending && N(ق.credit) === 0 && N(ق.pendingCredit) === 30000, "القيد معلّق: دائن 0 والمبلغ محفوظ 30,000");
  const قائمة = await اجلب_الدفعات_المعلّقة({ معرف_الطرف: العميل });
  تحقق(قائمة.length === 1 && قائمة[0].المبلغ === 30000, "تظهر في قائمة دفعات العميل المعلّقة");

  // صرف «عليه» للعميل (رد فلوس) معلّق ⇒ مرفوض ؛ وتحصيل من مورد معلّق ⇒ مرفوض
  let x = await سجّل_عملية_مرتبطة({ معرف_الطرف: العميل, التاريخ: اليوم_نص(), مبلغ_عليه: "100", معرف_حساب_الخزنة: cash, الاحتساب: "معلّق" });
  تحقق(!x.نجاح, "رد فلوس للعميل معلّق ⇒ مرفوض");
  x = await سجّل_عملية_مرتبطة({ معرف_الطرف: المورد, التاريخ: اليوم_نص(), مبلغ_له: "100", معرف_حساب_الخزنة: cash, الاحتساب: "معلّق" });
  تحقق(!x.نجاح, "تحصيل من مورد معلّق ⇒ مرفوض");

  // تعديل المبلغ ⇒ يفضل معلّق
  const ع = await عدّل_عملية_مرتبطة(معرف_حركة, { معرف_الطرف: العميل, التاريخ: اليوم_نص(), مبلغ_له: "35000", معرف_حساب_الخزنة: cash });
  تحقق(ع.نجاح, "تعديل التحصيل نجح");
  const ق2 = await prisma.ledgerEntry.findFirstOrThrow({ where: { partyId: العميل, treasuryTxnId: { not: null }, deletedAt: null }, orderBy: { id: "desc" } });
  تحقق(ق2.pending && N(ق2.pendingCredit) === 35000 && await رصيد(العميل) === 100000, "بعد التعديل: لسه معلّق بـ 35,000 والمديونية 100,000");
  تحقق(await رصيد_حساب(cash) === خزنة0 + 35000, "بعد التعديل: الخزنة +35,000");

  // احتساب
  let g = await غيّر_احتساب_دفعة({ معرف_القيد: ق2.id, الاحتساب: "الآن" });
  تحقق(g.نجاح && await رصيد(العميل) === 65000, "بعد الاحتساب: المديونية 65,000");
  g = await غيّر_احتساب_دفعة({ معرف_القيد: ق2.id, الاحتساب: "الآن" });
  تحقق(!g.نجاح && await رصيد(العميل) === 65000, "الاحتساب مرتين ⇒ مرفوض والرصيد زي ما هو");
  // تعليق دفعة محتسبة ثم حذفها
  g = await غيّر_احتساب_دفعة({ معرف_القيد: ق2.id, الاحتساب: "معلّق" });
  تحقق(g.نجاح && await رصيد(العميل) === 100000, "تعليقها تاني: المديونية رجعت 100,000");
  const ح = await احذف_عملية_مرتبطة(ق2.treasuryTxnId!);
  تحقق(ح.نجاح && await رصيد(العميل) === 100000 && await رصيد_حساب(cash) === خزنة0, "حذف المعلّقة: الخزنة رجعت والمديونية زي ما هي");

  // دفعة فاتورة / حركة يدوية ⇒ ماينفعش تتعلّق
  const ahmed = await prisma.user.findUniqueOrThrow({ where: { username: "ahmed" } });
  const يدوي = await prisma.$transaction((tx) => أضف_قيد(tx, { معرف_الطرف: العميل, التاريخ: new Date(), البيان: "يدوي", دائن: "10", أنشأ: ahmed.id }));
  g = await غيّر_احتساب_دفعة({ معرف_القيد: يدوي.id, الاحتساب: "معلّق" });
  تحقق(!g.نجاح, "حركة يدوية بلا خزنة/شيك ⇒ ماتتعلّقش");
  await prisma.$transaction(async (tx) => { const { احذف_قيد_ناعم } = await import("../src/lib/ledger"); await احذف_قيد_ناعم(tx, يدوي.id); });
}

async function شيك_عميل() {
  console.log("── شيك وارد من عميل معلّق ──");
  const أ = await شيك_وارد(20000, "T-A");
  تحقق(await رصيد(العميل) === 80000, "استلام شيك 20,000 ⇒ المديونية 80,000");
  let g = await غيّر_احتساب_دفعة({ معرف_القيد: (await شيك(أ)).partyLedgerEntryId!, الاحتساب: "معلّق" });
  تحقق(g.نجاح && await رصيد(العميل) === 100000, "تعليق الشيك ⇒ المديونية رجعت 100,000");

  // تعديل المبلغ وهو «مسجّل» ⇒ يفضل معلّق بالمبلغ الجديد
  const ت = await تعديل_شيك(أ, { المبلغ: "22000", تاريخ_الاستحقاق: "2026-12-30", رقم_الشيك: "T-A", الاتجاه: "INCOMING", الحالة: "REGISTERED", معرف_الطرف: العميل, اسم_المدين: "اختبار" });
  تحقق(ت.نجاح, "تعديل الشيك نجح");
  let c = await شيك(أ);
  let ق = await قيد(c.partyLedgerEntryId!);
  تحقق(ق.pending && N(ق.pendingCredit) === 22000 && await رصيد(العميل) === 100000, "بعد التعديل: لسه معلّق بـ 22,000");

  // إيداع في البنك ⇒ البنك يزيد والقيد نفسه يفضل معلّق
  const بنك0 = await رصيد_حساب(bank);
  const د = await تغيير_حالة_شيك(أ, "DEPOSITED", { معرف_حساب_التحصيل: bank });
  تحقق(د.نجاح, "إيداع الشيك نجح");
  c = await شيك(أ);
  تحقق(c.partyLedgerEntryId === ق.id, "الإيداع ما أعادش إنشاء قيد العميل");
  ق = await قيد(ق.id);
  تحقق(ق.pending && !ق.deletedAt && await رصيد(العميل) === 100000, "بعد الإيداع: لسه معلّق والمديونية 100,000");
  تحقق(await رصيد_حساب(bank) === بنك0 + 22000, "البنك زاد 22,000");

  g = await غيّر_احتساب_دفعة({ معرف_القيد: ق.id, الاحتساب: "الآن" });
  تحقق(g.نجاح && await رصيد(العميل) === 78000, "احتساب الشيك ⇒ المديونية 78,000");

  // ارتداد شيك معلّق ⇒ قيده يتشال بلا أثر
  g = await غيّر_احتساب_دفعة({ معرف_القيد: ق.id, الاحتساب: "معلّق" });
  تحقق(await رصيد(العميل) === 100000, "تعليقه تاني ⇒ 100,000");
  const ر = await تغيير_حالة_شيك(أ, "BOUNCED");
  تحقق(ر.نجاح && await رصيد(العميل) === 100000, "ارتداد الشيك المعلّق ⇒ المديونية زي ما هي (100,000)");
  تحقق(!!(await قيد(ق.id)).deletedAt && await رصيد_حساب(bank) === بنك0, "قيد الاستلام اتشال والبنك رجع");
}

async function مجموعة_مظهّرة() {
  console.log("── شيكات مُظهَّرة لمورد (مجموعة) ──");
  const [ب, ج, ه] = [await شيك_وارد(10000, "T-B"), await شيك_وارد(15000, "T-C"), await شيك_وارد(5000, "T-D")];
  تحقق(await رصيد(العميل) === 70000, "3 شيكات (30,000) ⇒ مديونية العميل 70,000");
  const ظ = await ظهّر_شيكات_لمورد(المورد, [ب, ج, ه]);
  تحقق(ظ.نجاح && await رصيد(المورد) === 170000, "تظهير 30,000 للمورد ⇒ المستحق 170,000");
  const قيود = await Promise.all([ب, ج, ه].map(async (id) => (await شيك(id)).endorseLedgerEntryId!));

  let g = await غيّر_احتساب_دفعة({ معرف_القيد: قيود[0], معرفات_القيود: قيود, الاحتساب: "معلّق" });
  تحقق(g.نجاح && /3 شيكات/.test(g.رسالة), "تعليق المجموعة كلها سوا");
  تحقق(await رصيد(المورد) === 200000 && await رصيد(العميل) === 70000, "المورد رجع 200,000 والعميل ما اتأثرش");
  const معلّقة = await prisma.ledgerEntry.count({ where: { id: { in: قيود }, pending: true } });
  تحقق(معلّقة === 3, "التلات قيود معلّقة");

  // مجموعة فيها قيد لطرف تاني ⇒ مرفوض
  const قيد_عميل = (await شيك(ب)).partyLedgerEntryId!;
  g = await غيّر_احتساب_دفعة({ معرف_القيد: قيود[0], معرفات_القيود: [...قيود, قيد_عميل], الاحتساب: "الآن" });
  تحقق(!g.نجاح, "قيود على حسابين مختلفين ⇒ مرفوض");

  // ارتداد شيك منها وهو معلّق ⇒ قيده يتشال ورصيد المورد ما يتأثرش، والعميل يرجع عليه
  const ر = await تغيير_حالة_شيك(ه, "BOUNCED");
  تحقق(ر.نجاح, "ارتداد شيك من المجموعة نجح");
  تحقق(!!(await قيد(قيود[2])).deletedAt && await رصيد(المورد) === 200000, "قيد التظهير المعلّق اتشال بلا أثر (المورد 200,000)");
  تحقق(await رصيد(العميل) === 75000, "مديونية العميل رجعت +5,000 = 75,000");

  // احتساب الباقي
  g = await غيّر_احتساب_دفعة({ معرف_القيد: قيود[0], معرفات_القيود: قيود.slice(0, 2), الاحتساب: "الآن" });
  تحقق(g.نجاح && await رصيد(المورد) === 175000, "احتساب الشيكين الباقيين ⇒ المورد 175,000");
  const بعد = await prisma.ledgerEntry.findMany({ where: { id: { in: قيود.slice(0, 2) } } });
  تحقق(بعد.every((q) => !q.pending && N(q.debit) > 0 && q.confirmedById != null), "القيدين بقوا عاديين ومين أكّد متسجّل");
  const سجل = await prisma.activityLog.count({ where: { entityType: "حركة_الحساب", entityId: { in: قيود.slice(0, 2) } } });
  تحقق(سجل >= 4, "سجل النشاط فيه التعليق والاحتساب لكل شيك");
}

async function شيك_صادر() {
  console.log("── شيك صادر لمورد معلّق ──");
  const ahmed = await prisma.user.findUniqueOrThrow({ where: { username: "ahmed" } });
  const c = await prisma.cheque.create({ data: { drawerName: "إحنا", amount: 40000, chequeNumber: "T-OUT", direction: "OUTGOING", dueDate: new Date("2026-12-30"), status: "PENDING", partyId: المورد, createdById: ahmed.id } });
  شيكات_الاختبار.push(c.id);
  await prisma.$transaction(async (tx) => { const x = await tx.cheque.findUniqueOrThrow({ where: { id: c.id } }); await زامن_آثار_الشيك(tx, x, "PENDING", {}, ahmed.id); });
  تحقق(await رصيد(المورد) === 135000, "تسليم شيك صادر 40,000 ⇒ المورد 135,000");
  const معرف_ق = (await شيك(c.id)).partyLedgerEntryId!;
  let g = await غيّر_احتساب_دفعة({ معرف_القيد: معرف_ق, الاحتساب: "معلّق" });
  تحقق(g.نجاح && await رصيد(المورد) === 175000, "تعليقه ⇒ المورد 175,000");
  const ص = await تغيير_حالة_شيك(c.id, "COLLECTED", { معرف_حساب_التحصيل: bank });
  تحقق(ص.نجاح, "صرف الشيك من البنك نجح");
  const بعد = await شيك(c.id);
  تحقق(بعد.partyLedgerEntryId === معرف_ق && (await قيد(معرف_ق)).pending && await رصيد(المورد) === 175000, "بعد الصرف: نفس القيد ولسه معلّق");
  g = await غيّر_احتساب_دفعة({ معرف_القيد: معرف_ق, الاحتساب: "الآن" });
  تحقق(g.نجاح && await رصيد(المورد) === 135000, "احتسابه ⇒ المورد 135,000");
}

async function main() {
  const ahmed = await prisma.user.findUniqueOrThrow({ where: { username: "ahmed" } });
  cash = (await prisma.treasuryAccount.findUniqueOrThrow({ where: { type: "CASH" } })).id;
  bank = (await prisma.treasuryAccount.findUniqueOrThrow({ where: { type: "BANK" } })).id;
  const جديد = (name: string, type: "CUSTOMER" | "SUPPLIER") =>
    prisma.party.create({ data: { name, type, openingBalance: 0, balance: 0, createdById: ahmed.id } });
  العميل = (await جديد("عميل معلّق اختبار", "CUSTOMER")).id;
  المورد = (await جديد("مورد شيكات معلّقة اختبار", "SUPPLIER")).id;
  await prisma.$transaction(async (tx) => {
    await أضف_قيد(tx, { معرف_الطرف: العميل, التاريخ: new Date(Date.now() - 86_400_000 * 3), البيان: "فاتورة اختبار", مدين: "100000", أنشأ: ahmed.id });
    await أضف_قيد(tx, { معرف_الطرف: المورد, التاريخ: new Date(Date.now() - 86_400_000 * 3), البيان: "مشتريات اختبار", دائن: "200000", أنشأ: ahmed.id });
  });
  try {
    await تحصيل_العميل();
    await شيك_عميل();
    await مجموعة_مظهّرة();
    await شيك_صادر();
  } finally {
    const قيود = (await prisma.ledgerEntry.findMany({ where: { partyId: { in: [العميل, المورد] } }, select: { id: true } })).map((q) => q.id);
    const حركات = (await prisma.treasuryTxn.findMany({ where: { OR: [{ partyId: { in: [العميل, المورد] } }, { chequeId: { in: شيكات_الاختبار } }] }, select: { id: true } })).map((h) => h.id);
    await prisma.cheque.updateMany({ where: { id: { in: شيكات_الاختبار } }, data: { partyLedgerEntryId: null, endorseLedgerEntryId: null, collectedTxnId: null } });
    await prisma.cheque.deleteMany({ where: { id: { in: شيكات_الاختبار } } });
    await prisma.activityLog.deleteMany({ where: { OR: [{ entityType: "حركة_الحساب", entityId: { in: قيود } }, { entityType: "حركة_الخزنة", entityId: { in: حركات } }, { entityType: "الشيك", entityId: { in: شيكات_الاختبار } }] } });
    await prisma.ledgerEntry.deleteMany({ where: { id: { in: قيود } } });
    await prisma.treasuryTxn.deleteMany({ where: { id: { in: حركات } } });
    await prisma.party.deleteMany({ where: { id: { in: [العميل, المورد] } } });
    await prisma.$transaction(async (tx) => { await أعد_حساب_حساب_الخزنة(tx, cash); await أعد_حساب_حساب_الخزنة(tx, bank); });
    console.log("✓ تم التنظيف");
  }
  console.log(فشل_عدد ? `\n${فشل_عدد} فحص فشل` : "\nكل الفحوص نجحت");
  process.exitCode = فشل_عدد ? 1 : 0;
}
main().finally(() => prisma.$disconnect());
