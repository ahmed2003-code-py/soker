"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { اطلب_المستخدم } from "@/lib/session";
import { تحقق_الصلاحية } from "@/lib/authz";
import { تسجيل_عملية } from "@/lib/activity";
import { نجح, فشل, type نتيجة } from "@/lib/result";
import { تحليل_تاريخ } from "@/lib/date";
import { مخطط_موعد_تحصيل, مخطط_تأجيل_موعد } from "@/lib/schemas/payment-reminder";
import { اجلب_المواعيد_المستحقة, type موعد_تحصيل } from "@/lib/payment-reminders";

/** التنبيهات تظهر في الهيكل (الجرس) والرئيسية وصفحة العميل ⇒ نحدّث كل الصفحات */
function حدّث_الواجهة() {
  revalidatePath("/", "layout");
}

async function تحقق_من_العميل(معرف: number) {
  const طرف = await prisma.party.findUnique({ where: { id: معرف }, select: { id: true, type: true, name: true } });
  if (!طرف || طرف.type !== "CUSTOMER") return null;
  return طرف;
}

/** المواعيد المستحقة الآن (غداً/اليوم/متأخرة) — يستدعيها جرس التنبيهات دورياً */
export async function اجلب_تنبيهات_التحصيل(): Promise<موعد_تحصيل[]> {
  await اطلب_المستخدم();
  return اجلب_المواعيد_المستحقة();
}

export async function أضف_موعد_تحصيل(مدخلات: unknown): Promise<نتيجة<{ id: number }>> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "كتابة");
  const ت = مخطط_موعد_تحصيل.safeParse(مدخلات);
  if (!ت.success) return فشل(ت.error.errors[0].message);
  const ب = ت.data;
  const عميل = await تحقق_من_العميل(ب.معرف_العميل);
  if (!عميل) return فشل("العميل غير موجود");
  const تاريخ = تحليل_تاريخ(ب.تاريخ_الاستحقاق);
  if (!تاريخ) return فشل("تاريخ غير صالح");

  const موعد = await prisma.$transaction(async (tx) => {
    const م = await tx.paymentReminder.create({
      data: {
        partyId: عميل.id,
        amount: ب.المبلغ,
        dueDate: تاريخ,
        notes: ب.ملاحظات || null,
        createdById: فاعل.id,
      },
    });
    await تسجيل_عملية(tx, {
      المستخدم: فاعل.id,
      العملية: "CREATE",
      نوع_الكيان: "موعد_تحصيل",
      معرف_الكيان: م.id,
      التفاصيل: { العميل: عميل.name, المبلغ: ب.المبلغ, تاريخ_الاستحقاق: ب.تاريخ_الاستحقاق, ملاحظات: ب.ملاحظات ?? null },
    });
    return م;
  });

  حدّث_الواجهة();
  return نجح({ id: موعد.id }, "تم حفظ موعد التحصيل");
}

export async function عدّل_موعد_تحصيل(id: number, مدخلات: unknown): Promise<نتيجة> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "كتابة");
  const ت = مخطط_موعد_تحصيل.safeParse(مدخلات);
  if (!ت.success) return فشل(ت.error.errors[0].message);
  const ب = ت.data;
  const قديم = await prisma.paymentReminder.findUnique({ where: { id }, include: { party: { select: { name: true } } } });
  if (!قديم) return فشل("الموعد غير موجود");
  const عميل = await تحقق_من_العميل(ب.معرف_العميل);
  if (!عميل) return فشل("العميل غير موجود");
  const تاريخ = تحليل_تاريخ(ب.تاريخ_الاستحقاق);
  if (!تاريخ) return فشل("تاريخ غير صالح");

  await prisma.$transaction(async (tx) => {
    await tx.paymentReminder.update({
      where: { id },
      data: { partyId: عميل.id, amount: ب.المبلغ, dueDate: تاريخ, notes: ب.ملاحظات || null, updatedById: فاعل.id },
    });
    await تسجيل_عملية(tx, {
      المستخدم: فاعل.id,
      العملية: "UPDATE",
      نوع_الكيان: "موعد_تحصيل",
      معرف_الكيان: id,
      التفاصيل: {
        قبل: { العميل: قديم.party.name, المبلغ: قديم.amount != null ? String(قديم.amount) : null, تاريخ_الاستحقاق: قديم.dueDate.toISOString().slice(0, 10), ملاحظات: قديم.notes },
        بعد: { العميل: عميل.name, المبلغ: ب.المبلغ, تاريخ_الاستحقاق: ب.تاريخ_الاستحقاق, ملاحظات: ب.ملاحظات ?? null },
      },
    });
  });

  حدّث_الواجهة();
  return نجح(undefined, "تم تعديل الموعد");
}

/** تأجيل موعد لم يُستلم بعد إلى تاريخ جديد */
export async function أجّل_موعد_تحصيل(id: number, مدخلات: unknown): Promise<نتيجة> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "كتابة");
  const ت = مخطط_تأجيل_موعد.safeParse(مدخلات);
  if (!ت.success) return فشل(ت.error.errors[0].message);
  const تاريخ = تحليل_تاريخ(ت.data.تاريخ_الاستحقاق);
  if (!تاريخ) return فشل("تاريخ غير صالح");
  const قديم = await prisma.paymentReminder.findUnique({ where: { id } });
  if (!قديم) return فشل("الموعد غير موجود");
  if (قديم.status !== "PENDING") return فشل("الموعد ده اتأكد استلامه بالفعل");

  await prisma.$transaction(async (tx) => {
    await tx.paymentReminder.update({ where: { id }, data: { dueDate: تاريخ, updatedById: فاعل.id } });
    await تسجيل_عملية(tx, {
      المستخدم: فاعل.id,
      العملية: "UPDATE",
      نوع_الكيان: "موعد_تحصيل",
      معرف_الكيان: id,
      التفاصيل: { تغيير: "تأجيل", قبل: قديم.dueDate.toISOString().slice(0, 10), بعد: ت.data.تاريخ_الاستحقاق },
    });
  });

  حدّث_الواجهة();
  return نجح(undefined, "تم تأجيل الموعد");
}

/** تأكيد استلام الدفعة — يُخفي التنبيه نهائياً (الموعد يبقى في السجل) */
export async function أكّد_استلام_موعد(id: number): Promise<نتيجة> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "كتابة");
  const قديم = await prisma.paymentReminder.findUnique({ where: { id }, include: { party: { select: { name: true } } } });
  if (!قديم) return فشل("الموعد غير موجود");
  if (قديم.status === "RECEIVED") return نجح(undefined, "الدفعة متأكد استلامها بالفعل");

  await prisma.$transaction(async (tx) => {
    await tx.paymentReminder.update({
      where: { id },
      data: { status: "RECEIVED", receivedAt: new Date(), receivedById: فاعل.id, updatedById: فاعل.id },
    });
    await تسجيل_عملية(tx, {
      المستخدم: فاعل.id,
      العملية: "UPDATE",
      نوع_الكيان: "موعد_تحصيل",
      معرف_الكيان: id,
      التفاصيل: { تغيير: "تأكيد_الاستلام", العميل: قديم.party.name, المبلغ: قديم.amount != null ? String(قديم.amount) : null },
    });
  });

  حدّث_الواجهة();
  return نجح(undefined, "تم تأكيد استلام الدفعة");
}

/** إرجاع موعد «تم الاستلام» إلى الانتظار (لو اتداس بالغلط) */
export async function أرجع_موعد_للانتظار(id: number): Promise<نتيجة> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "كتابة");
  const قديم = await prisma.paymentReminder.findUnique({ where: { id } });
  if (!قديم) return فشل("الموعد غير موجود");
  if (قديم.status === "PENDING") return نجح(undefined, "الموعد منتظر بالفعل");

  await prisma.$transaction(async (tx) => {
    await tx.paymentReminder.update({
      where: { id },
      data: { status: "PENDING", receivedAt: null, receivedById: null, updatedById: فاعل.id },
    });
    await تسجيل_عملية(tx, {
      المستخدم: فاعل.id,
      العملية: "UPDATE",
      نوع_الكيان: "موعد_تحصيل",
      معرف_الكيان: id,
      التفاصيل: { تغيير: "إلغاء_تأكيد_الاستلام" },
    });
  });

  حدّث_الواجهة();
  return نجح(undefined, "رجع الموعد لقائمة الانتظار");
}

export async function احذف_موعد_تحصيل(id: number): Promise<نتيجة> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "حذف");
  const قديم = await prisma.paymentReminder.findUnique({ where: { id }, include: { party: { select: { name: true } } } });
  if (!قديم) return فشل("الموعد غير موجود");

  await prisma.$transaction(async (tx) => {
    await tx.paymentReminder.delete({ where: { id } });
    await تسجيل_عملية(tx, {
      المستخدم: فاعل.id,
      العملية: "DELETE",
      نوع_الكيان: "موعد_تحصيل",
      معرف_الكيان: id,
      التفاصيل: {
        العميل: قديم.party.name,
        المبلغ: قديم.amount != null ? String(قديم.amount) : null,
        تاريخ_الاستحقاق: قديم.dueDate.toISOString().slice(0, 10),
        الحالة: قديم.status,
      },
    });
  });

  حدّث_الواجهة();
  return نجح(undefined, "تم حذف الموعد");
}
