import { prisma } from "@/lib/prisma";
import { اجلب_المواعيد } from "@/lib/payment-reminders";
import { صفحة_المواعيد } from "./client";

export const metadata = { title: "مواعيد التحصيل — سُكر" };
export const dynamic = "force-dynamic";

export default async function صفحة_مواعيد_التحصيل() {
  const [العملاء, المنتظرة, المستلمة] = await Promise.all([
    prisma.party.findMany({
      where: { type: "CUSTOMER", archivedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    اجلب_المواعيد({ الحالة: "PENDING" }),
    اجلب_المواعيد({ الحالة: "RECEIVED", الحد: 300 }),
  ]);

  return (
    <صفحة_المواعيد
      العملاء={العملاء.map((ع) => ({ القيمة: String(ع.id), التسمية: ع.name }))}
      المنتظرة={المنتظرة}
      المستلمة={المستلمة}
    />
  );
}
