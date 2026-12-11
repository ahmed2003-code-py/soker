/**
 * اختبار من الطرف للطرف على الإجراءات الحقيقية (server actions) — الجلسة و next/cache بدائل اختبار:
 *  - تصفير الحساب: عميل/مورد بالاتجاهين، الرفض لو الرصيد اتغيّر، والحذف يرجّع الرصيد.
 *  - الفاتورة المباشرة الجزئية: المورد بالكامل والعميل بنصيبه، المتبقّي على بنود المورد،
 *    والمخزن (مفعّل/مقفول)، والتعديل (عكس ثم إعادة تطبيق) والحذف.
 *   npx tsx --env-file=.env --require ./scripts/selftest-stubs/preload.cjs scripts/selftest-write-off-partial-direct.ts
 * ⚠ بيكتب في القاعدة المحلية ويمسح بياناته في الآخر — ماتشغّلوش على الإنتاج.
 */
import { PrismaClient } from "@prisma/client";
import { صفّر_الحساب, حذف_حركة } from "../src/app/(app)/_parties/actions";
import { إنشاء_فاتورة_مباشرة, تعديل_فاتورة_مباشرة } from "../src/app/(app)/invoices/direct-actions";
import { حذف_فاتورة } from "../src/app/(app)/invoices/actions";
import { أضف_قيد } from "../src/lib/ledger";

const prisma = new PrismaClient();
const N = (v: unknown) => Number(v);
let فشل_عدد = 0;
function تحقق(ش: boolean, ر: string) { if (!ش) { فشل_عدد++; console.log("✗ " + ر); } else console.log("✓ " + ر); }
const رصيد = async (id: number) => N((await prisma.party.findUniqueOrThrow({ where: { id } })).balance);
let العميل = 0, المورد = 0, العميل2 = 0;

async function تصفير() {
  console.log("── تصفير الحساب ──");
  تحقق(await رصيد(العميل) === 120.5, "رصيد العميل قبل = 120.50");
  let r = await صفّر_الحساب({ معرف_الطرف: العميل, الرصيد_المتوقع: "100" });
  تحقق(!r.نجاح && /اتغيّر/.test(r.رسالة), "رصيد متوقع مختلف ⇒ مرفوض");
  r = await صفّر_الحساب({ معرف_الطرف: العميل, الرصيد_المتوقع: "120.5", ملاحظة: "باقي فكة" });
  تحقق(r.نجاح, "التصفير نجح");
  تحقق(await رصيد(العميل) === 0, "رصيد العميل بعد = 0");
  const قيد = await prisma.ledgerEntry.findFirstOrThrow({ where: { partyId: العميل, writeOff: true } });
  تحقق(N(قيد.credit) === 120.5 && N(قيد.debit) === 0 && قيد.treasuryTxnId == null, "قيد تسوية دائن 120.50 بلا خزنة");
  تحقق(N(قيد.balanceAfter) === 0, "الرصيد بعد الحركة = 0");
  const سجل = await prisma.activityLog.findFirst({ where: { entityId: قيد.id }, orderBy: { id: "desc" } });
  تحقق(!!سجل, "اتسجّل في سجل النشاط");
  r = await صفّر_الحساب({ معرف_الطرف: العميل, الرصيد_المتوقع: "0" });
  تحقق(!r.نجاح, "تصفير حساب صفر ⇒ مرفوض");
  r = await حذف_حركة(قيد.id);
  تحقق(r.نجاح && await رصيد(العميل) === 120.5, "حذف قيد التصفير يرجّع الرصيد 120.50");

  // مورد مستحق له ⇒ التصفير مدين ؛ ومورد علينا له (سالب) ⇒ دائن
  const ahmed = await prisma.user.findUniqueOrThrow({ where: { username: "ahmed" } });
  const م = await prisma.party.create({ data: { name: "مورد تصفير اختبار", type: "SUPPLIER", openingBalance: 0, balance: 0, createdById: ahmed.id } });
  await prisma.$transaction((tx) => أضف_قيد(tx, { معرف_الطرف: م.id, التاريخ: new Date(), البيان: "شراء", دائن: "75", أنشأ: ahmed.id }));
  r = await صفّر_الحساب({ معرف_الطرف: م.id, الرصيد_المتوقع: "75" });
  const قم = await prisma.ledgerEntry.findFirstOrThrow({ where: { partyId: م.id, writeOff: true } });
  تحقق(r.نجاح && N(قم.debit) === 75 && await رصيد(م.id) === 0, "مورد مستحق له 75 ⇒ قيد مدين 75 والرصيد 0");
  await prisma.$transaction((tx) => أضف_قيد(tx, { معرف_الطرف: م.id, التاريخ: new Date(), البيان: "دفعة زيادة", مدين: "30", أنشأ: ahmed.id }));
  r = await صفّر_الحساب({ معرف_الطرف: م.id, الرصيد_المتوقع: "-30" });
  const قم2 = await prisma.ledgerEntry.findFirstOrThrow({ where: { partyId: م.id, writeOff: true }, orderBy: { id: "desc" } });
  تحقق(r.نجاح && N(قم2.credit) === 30 && await رصيد(م.id) === 0, "مورد علينا له −30 ⇒ قيد دائن 30 والرصيد 0");
  await prisma.ledgerEntry.deleteMany({ where: { partyId: م.id } });
  await prisma.party.delete({ where: { id: م.id } });
}

const بند = (o: Record<string, unknown>) => ({ نوع_البند: "SALE", الشركة: "النصر", ملاحظات: null, ...o });
const أساس = (جزئية: boolean, بنود: unknown[]) => ({
  معرف_المورد: المورد, معرف_العميل: العميل2, مرجع_خارجي: "SP-1", التاريخ: new Date().toISOString().slice(0, 10),
  ملاحظات: null, جزئية, البنود: بنود, مصروفات_المورد: [], مصروفات_العميل: [],
});
const بنود_جزئية = [
  بند({ اللون: "أحمر", التصنيف: "14×1", الكمية: "10", الوزن: "250", السعر: "90", سعر_المورد: "80", كمية_العميل: "6", وزن_العميل: "150" }),
  بند({ اللون: "أزرق", التصنيف: "28×2", الكمية: "5", الوزن: "100", السعر: null, سعر_المورد: "72", كمية_العميل: "0", وزن_العميل: "0" }),
  بند({ اللون: "أخضر", التصنيف: "برج", الكمية: "4", الوزن: "80", السعر: "85", سعر_المورد: "75" }),
];

async function مجموعة_العميل2() {
  const ف_ع = await prisma.invoice.findFirst({ where: { customerId: العميل2 }, include: { lines: { orderBy: { id: "asc" } } } });
  const ف_م = ف_ع?.directInvoiceId
    ? await prisma.invoice.findFirst({ where: { directInvoiceId: ف_ع.directInvoiceId, invoiceType: "PURCHASE" }, include: { lines: { orderBy: { id: "asc" } } } })
    : null;
  return { ف_ع, ف_م };
}

async function جزئية(مخزن: boolean) {
  console.log(`── فاتورة مباشرة جزئية (المخزن ${مخزن ? "مفعّل" : "مقفول"}) ──`);
  let r = await إنشاء_فاتورة_مباشرة(أساس(true, [بند({ اللون: "أحمر", التصنيف: "14×1", الكمية: "10", الوزن: "250", السعر: "90", سعر_المورد: "80", كمية_العميل: "11", وزن_العميل: "150" })]));
  تحقق(!r.نجاح && /أكبر من البند/.test(r.رسالة), "نصيب أكبر من البند ⇒ مرفوض");
  r = await إنشاء_فاتورة_مباشرة(أساس(true, [بند({ اللون: "أحمر", التصنيف: "14×1", الكمية: "10", الوزن: "250", السعر: "90", سعر_المورد: "80", كمية_العميل: "6" })]));
  تحقق(!r.نجاح && /الاتنين/.test(r.رسالة), "كمية بدون وزن ⇒ مرفوض");
  r = await إنشاء_فاتورة_مباشرة(أساس(true, [بند({ اللون: "أحمر", التصنيف: "14×1", الكمية: "10", الوزن: "250", السعر: "90", سعر_المورد: "80", كمية_العميل: "0", وزن_العميل: "0" })]));
  تحقق(!r.نجاح && /مفيش أي جزء/.test(r.رسالة), "مفيش حاجة للعميل ⇒ مرفوض");

  r = await إنشاء_فاتورة_مباشرة(أساس(true, بنود_جزئية));
  تحقق(r.نجاح, "إنشاء الجزئية نجح " + (r.نجاح ? "" : r.رسالة));
  let { ف_ع, ف_م } = await مجموعة_العميل2();
  تحقق(!!ف_ع && !!ف_م, "الفاتورتان موجودتان ومربوطتان");
  تحقق(!ف_ع!.unpriced && !ف_م!.unpriced, "مسعّرة (البند اللي فضل كله عندنا مش محتاج سعر بيع)");
  تحقق(N(ف_م!.totalAmount) === 33200 && N(ف_م!.totalQty) === 19 && N(ف_م!.totalWeight) === 430, "فاتورة المورد بالبضاعة كلها: 33,200 — 19 / 430 كجم");
  تحقق(N(ف_ع!.totalAmount) === 20300 && N(ف_ع!.totalQty) === 10 && N(ف_ع!.totalWeight) === 230, "فاتورة العميل بنصيبه: 20,300 — 10 / 230 كجم");
  تحقق(ف_ع!.lines.length === 2 && ف_ع!.lines.every((l) => l.color !== "أزرق"), "بنود العميل: الأحمر (جزء) والأخضر (كامل) — الأزرق مش عنده");
  تحقق(ف_م!.lines.map((l) => `${N(l.keptQty)}/${N(l.keptWeight)}`).join(",") === "4/100,5/100,0/0", "المتبقّي عندنا على بنود المورد: 4/100 ، 5/100 ، 0");
  تحقق(await رصيد(المورد) === 33200, "رصيد المورد = 33,200");
  تحقق(await رصيد(العميل2) === 20300, "رصيد العميل = 20,300");

  if (مخزن) {
    const حركات = await prisma.stockMovement.findMany({ where: { invoiceId: ف_م!.id, deletedAt: null }, orderBy: { id: "asc" } });
    تحقق(حركات.length === 2 && حركات.every((h) => h.kind === "PURCHASE_IN"), "المخزن: وارد للمتبقّي بس (بندين)");
    تحقق(حركات.map((h) => `${N(h.qty)}/${N(h.weight)}`).join(",") === "4/100,5/100", "كميات الوارد = المتبقّي 4/100 و 5/100");
    تحقق((await prisma.invoice.findUniqueOrThrow({ where: { id: ف_م!.id } })).stockPosted, "فاتورة المورد stockPosted");
  } else {
    تحقق((await prisma.stockMovement.count({ where: { invoiceId: ف_م!.id } })) === 0, "المخزن مقفول ⇒ مفيش حركات مخزن");
  }

  // تعديل: تبقى كاملة (كله للعميل)
  const كاملة = بنود_جزئية.map((b) => ({ ...b, السعر: (b as { السعر: string | null }).السعر ?? "80", كمية_العميل: null, وزن_العميل: null }));
  r = await تعديل_فاتورة_مباشرة(ف_ع!.id, أساس(false, كاملة));
  تحقق(r.نجاح, "تعديل لكاملة نجح " + (r.نجاح ? "" : r.رسالة));
  ({ ف_ع, ف_م } = await مجموعة_العميل2());
  تحقق(N(ف_ع!.totalAmount) === 37300 && ف_ع!.lines.length === 3, "بعد التعديل: العميل 37,300 بكل البنود");
  تحقق(ف_م!.lines.every((l) => N(l.keptQty) === 0 && N(l.keptWeight) === 0), "مفيش متبقّي");
  تحقق(await رصيد(العميل2) === 37300 && await رصيد(المورد) === 33200, "الأرصدة اتعدّلت (عكس ثم إعادة تطبيق)");
  if (مخزن) تحقق((await prisma.stockMovement.count({ where: { invoiceId: ف_م!.id, deletedAt: null } })) === 0, "المخزن: الوارد اتعكس");

  // رجوع للجزئية ثم الحذف
  r = await تعديل_فاتورة_مباشرة(ف_ع!.id, أساس(true, بنود_جزئية));
  تحقق(r.نجاح && await رصيد(العميل2) === 20300, "رجوع للجزئية: العميل 20,300");
  r = await حذف_فاتورة(ف_ع!.id);
  تحقق(r.نجاح, "حذف الفاتورة المباشرة " + (r.نجاح ? "" : r.رسالة));
  تحقق(await رصيد(العميل2) === 0 && await رصيد(المورد) === 0, "بعد الحذف: الحسابين صفر");
  تحقق((await prisma.invoice.count({ where: { customerId: { in: [المورد, العميل2] } } })) === 0, "الفاتورتين اتمسحوا");
  if (مخزن) {
    const باقية = await prisma.stockMovement.count({ where: { invoice: { customerId: المورد }, deletedAt: null } });
    تحقق(باقية === 0, "مفيش حركات مخزن باقية");
  }
}

async function main() {
  const ahmed = await prisma.user.findUniqueOrThrow({ where: { username: "ahmed" } });
  const جديد = (name: string, type: "CUSTOMER" | "SUPPLIER") =>
    prisma.party.create({ data: { name, type, openingBalance: 0, balance: 0, createdById: ahmed.id } });
  العميل = (await جديد("عميل تصفير اختبار", "CUSTOMER")).id;
  المورد = (await جديد("مورد جزئي اختبار", "SUPPLIER")).id;
  العميل2 = (await جديد("عميل جزئي اختبار", "CUSTOMER")).id;
  await prisma.$transaction(async (tx) => {
    await أضف_قيد(tx, { معرف_الطرف: العميل, التاريخ: new Date(), البيان: "فاتورة قديمة اختبار", مدين: "1120.50", أنشأ: ahmed.id });
    await أضف_قيد(tx, { معرف_الطرف: العميل, التاريخ: new Date(), البيان: "دفعة اختبار", دائن: "1000", أنشأ: ahmed.id });
  });
  try {
    await الاختبارات();
  } finally {
    // تنظيف: لطات/حركات المورد التجريبي ثم القيود والأطراف
    await prisma.stockMovement.deleteMany({ where: { lot: { supplierId: المورد } } });
    await prisma.lot.deleteMany({ where: { supplierId: المورد } });
    await prisma.ledgerEntry.deleteMany({ where: { partyId: { in: [العميل, المورد, العميل2] } } });
    await prisma.party.deleteMany({ where: { id: { in: [العميل, المورد, العميل2] } } });
  }
}

async function الاختبارات() {
  await تصفير();
  const مفتاح = "المخزن_مفعّل";
  const أصلي = await prisma.setting.findUnique({ where: { key: مفتاح } });
  try {
    await جزئية(false);
    await prisma.setting.upsert({ where: { key: مفتاح }, update: { value: "true" }, create: { key: مفتاح, value: "true" } });
    await جزئية(true);
  } finally {
    if (أصلي) await prisma.setting.update({ where: { key: مفتاح }, data: { value: أصلي.value } });
    else await prisma.setting.delete({ where: { key: مفتاح } }).catch(() => {});
  }
  console.log(فشل_عدد ? `\n${فشل_عدد} فحص فشل` : "\nكل الفحوص نجحت");
  process.exitCode = فشل_عدد ? 1 : 0;
}
main().finally(() => prisma.$disconnect());
