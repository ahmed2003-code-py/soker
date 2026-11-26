import type { Prisma, PrismaClient, ReminderStatus } from "@prisma/client";
import { prisma as عميل_افتراضي } from "@/lib/prisma";
import { اليوم } from "@/lib/date";

/** موقع الموعد بالنسبة لليوم الحالي (بتوقيت القاهرة) */
export type توقيت_الموعد = "متأخر" | "اليوم" | "غدا" | "لاحقا";

export type موعد_تحصيل = {
  id: number;
  معرف_العميل: number;
  اسم_العميل: string;
  المبلغ: number | null; // null = موعد بلا مبلغ محدد
  تاريخ_الاستحقاق: string; // yyyy-MM-dd
  ملاحظات: string | null;
  الحالة: ReminderStatus;
  التوقيت: توقيت_الموعد;
  أيام_التأخير: number; // > 0 فقط عند «متأخر»
  أنشئ_بواسطة: string;
  تاريخ_الإنشاء: string; // ISO
  عدّل_بواسطة: string | null;
  تاريخ_التعديل: string | null; // ISO
  استلم_بواسطة: string | null;
  تاريخ_الاستلام: string | null; // ISO
};

const يوم_مللي = 86_400_000;

/** فرق الأيام بين تاريخ الموعد (منتصف ليل UTC) واليوم الحالي بالقاهرة */
export function فرق_الأيام(تاريخ_الاستحقاق: Date, اليوم_الحالي: Date = اليوم()): number {
  return Math.round((تاريخ_الاستحقاق.getTime() - اليوم_الحالي.getTime()) / يوم_مللي);
}

export function توقيت_من_الفرق(فرق: number): توقيت_الموعد {
  if (فرق < 0) return "متأخر";
  if (فرق === 0) return "اليوم";
  if (فرق === 1) return "غدا";
  return "لاحقا";
}

const الحقول = {
  id: true,
  partyId: true,
  amount: true,
  dueDate: true,
  notes: true,
  status: true,
  receivedAt: true,
  createdAt: true,
  updatedAt: true,
  updatedById: true,
  party: { select: { name: true } },
  createdBy: { select: { name: true } },
  updatedBy: { select: { name: true } },
  receivedBy: { select: { name: true } },
} satisfies Prisma.PaymentReminderSelect;

type صف_خام = Prisma.PaymentReminderGetPayload<{ select: typeof الحقول }>;

function حوّل(ص: صف_خام, اليوم_الحالي: Date): موعد_تحصيل {
  const فرق = فرق_الأيام(ص.dueDate, اليوم_الحالي);
  return {
    id: ص.id,
    معرف_العميل: ص.partyId,
    اسم_العميل: ص.party.name,
    المبلغ: ص.amount != null ? Number(ص.amount) : null,
    تاريخ_الاستحقاق: ص.dueDate.toISOString().slice(0, 10),
    ملاحظات: ص.notes,
    الحالة: ص.status,
    التوقيت: توقيت_من_الفرق(فرق),
    أيام_التأخير: فرق < 0 ? -فرق : 0,
    أنشئ_بواسطة: ص.createdBy.name,
    تاريخ_الإنشاء: ص.createdAt.toISOString(),
    عدّل_بواسطة: ص.updatedById ? (ص.updatedBy?.name ?? null) : null,
    تاريخ_التعديل: ص.updatedById ? ص.updatedAt.toISOString() : null,
    استلم_بواسطة: ص.receivedBy?.name ?? null,
    تاريخ_الاستلام: ص.receivedAt?.toISOString() ?? null,
  };
}

/**
 * المواعيد التي تحتاج تنبيهاً الآن: كل المنتظرة التي موعدها غداً أو اليوم أو فات
 * (المتأخرة تبقى ظاهرة إلى أن يؤكّد المستخدم الاستلام). الأقدم أولاً.
 */
export async function اجلب_المواعيد_المستحقة(p: PrismaClient = عميل_افتراضي): Promise<موعد_تحصيل[]> {
  const اليوم_الحالي = اليوم();
  const غدا = new Date(اليوم_الحالي.getTime() + يوم_مللي);
  const صفوف = await p.paymentReminder.findMany({
    where: { status: "PENDING", dueDate: { lte: غدا } },
    orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    select: الحقول,
  });
  return صفوف.map((ص) => حوّل(ص, اليوم_الحالي));
}

/** قائمة المواعيد (لصفحة المواعيد أو صفحة العميل) */
export async function اجلب_المواعيد(
  { معرف_العميل, الحالة, الحد }: { معرف_العميل?: number; الحالة?: ReminderStatus; الحد?: number } = {},
  p: PrismaClient = عميل_افتراضي
): Promise<موعد_تحصيل[]> {
  const اليوم_الحالي = اليوم();
  const صفوف = await p.paymentReminder.findMany({
    where: {
      ...(معرف_العميل ? { partyId: معرف_العميل } : {}),
      ...(الحالة ? { status: الحالة } : {}),
    },
    // المنتظرة: الأقرب موعداً أولاً — المستلَمة: الأحدث استلاماً أولاً
    orderBy: الحالة === "RECEIVED" ? [{ receivedAt: "desc" }, { id: "desc" }] : [{ dueDate: "asc" }, { id: "asc" }],
    take: الحد,
    select: الحقول,
  });
  return صفوف.map((ص) => حوّل(ص, اليوم_الحالي));
}
