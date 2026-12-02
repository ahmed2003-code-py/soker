/**
 * اختبار ذاتي: رابط مشاركة «بالأوزان فقط» لا يكشف أي سعر أو مبلغ، ولا يمكن تزويره.
 * يتطلب تشغيل السيرفر (npm run dev) على NEXTAUTH_URL.
 *   npx tsx --env-file=.env scripts/selftest-weights-share.ts
 */
// المتغيرات من .env عبر: node --env-file=.env
import { PrismaClient } from "@prisma/client";
import { رمز_مشاركة_الأوزان, تحقق_رمز_الأوزان } from "../src/lib/share-token";

const prisma = new PrismaClient();
const أساس = process.env.NEXTAUTH_URL ?? "http://localhost:3000";
let فشل = 0;
function تأكد(شرط: boolean, وصف: string) {
  console.log(`${شرط ? "✓" : "✗"} ${وصف}`);
  if (!شرط) فشل++;
}

async function main() {
  // فاتورة عرض مؤقتة (زائر، بلا قيود) بأرقام مميّزة — للتأكد إن الأرقام المالية مش موجودة في الصفحة
  const مستخدم = await prisma.user.findFirstOrThrow();
  const ف = await prisma.invoice.create({
    data: {
      guestName: "اختبار الأوزان",
      date: new Date(),
      totalQty: 5,
      totalWeight: 123.45,
      totalAmount: 98765.43,
      shareToken: crypto.randomUUID(),
      createdById: مستخدم.id,
      lines: {
        create: [{ color: "أحمر", category: "14×1", qty: 5, weight: 123.45, price: 800.04, lineTotal: 98765.43, createdById: مستخدم.id }],
      },
    },
    include: { lines: true },
  });
  try {
  const رمز = رمز_مشاركة_الأوزان(ف.id);
  console.log(`فاتورة #${ف.id} — رمز الأوزان ${رمز}`);

  تأكد(تحقق_رمز_الأوزان(رمز) === ف.id, "التحقق من الرمز الصحيح");
  تأكد(تحقق_رمز_الأوزان(`w-${ف.id + 1}-${رمز.split("-").slice(2).join("-")}`) === null, "رفض رمز بمعرف مختلف (تزوير)");
  تأكد(تحقق_رمز_الأوزان(`w-${ف.id}-AAAAAAAAAAAAAAAAAAAAAAAA`) === null, "رفض توقيع خاطئ");

  const مبلغ = (n: unknown) => Number(n).toLocaleString("en-US", { minimumFractionDigits: 2 });

  const ر_أوزان = await fetch(`${أساس}/share/${رمز}?balance=1`);
  const html = await ر_أوزان.text();
  تأكد(ر_أوزان.status === 200, "صفحة الأوزان تفتح بدون تسجيل دخول");
  تأكد(html.includes("(بالأوزان)"), "العنوان يوضح أنها بالأوزان");
  تأكد(!html.includes(مبلغ(ف.totalAmount)), `الإجمالي ${مبلغ(ف.totalAmount)} غير موجود`);
  const سعر = ف.lines.find((l) => Number(l.price) > 0)!;
  تأكد(!html.includes(مبلغ(سعر.price)), `سعر البند ${مبلغ(سعر.price)} غير موجود`);
  تأكد(!html.includes(مبلغ(سعر.lineTotal)), `مجموع البند ${مبلغ(سعر.lineTotal)} غير موجود`);
  تأكد(!html.includes("السعر/كجم") && !html.includes("فقط وقدره") && !html.includes("رصيد العميل"), "لا عمود سعر ولا تفقيط ولا رصيد (حتى مع ?balance=1)");
  تأكد(html.includes(Number(ف.totalWeight).toFixed(2)), "إجمالي الوزن ظاهر");

  const ر_عادي = await fetch(`${أساس}/share/${ف.shareToken}`);
  const html_عادي = await ر_عادي.text();
  تأكد(ر_عادي.status === 200 && html_عادي.includes("فقط وقدره"), "الرابط العادي ما زال يعرض الأسعار");

  const ر_مزور = await fetch(`${أساس}/share/w-${ف.id}-AAAAAAAAAAAAAAAAAAAAAAAA`);
  تأكد(ر_مزور.status === 404, "رابط أوزان مزوّر ← 404");
  } finally {
    await prisma.invoice.delete({ where: { id: ف.id } });
  }

  console.log(فشل ? `\n✗ ${فشل} فشل` : "\n✓ كل الاختبارات نجحت");
  process.exitCode = فشل ? 1 : 0;
}

main().finally(() => prisma.$disconnect());
