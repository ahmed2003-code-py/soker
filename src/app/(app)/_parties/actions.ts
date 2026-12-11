"use server";
import { revalidatePath } from "next/cache";
import { PartyType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { اطلب_المستخدم } from "@/lib/session";
import { تحقق_الصلاحية } from "@/lib/authz";
import { تسجيل_عملية } from "@/lib/activity";
import { أضف_قيد, أعد_حساب_سلسلة_الطرف } from "@/lib/ledger";
import { سجّل_عملية_مرتبطة } from "@/app/(app)/_integration/actions";
import { اعكس_عملية_مرتبطة, حذف_دفع_مباشر, أنشئ_دفعة_موزعة, حذف_دفعة_موزعة, اتجاه_الطرف, type اتجاه } from "@/lib/integration";
import { اعكس_قيود_الفاتورة } from "@/lib/invoice";
import { نجح, فشل, type نتيجة } from "@/lib/result";
import { تحليل_تاريخ, مفتاح_اليوم, اليوم } from "@/lib/date";
import { مسار_قائمة_الطرف, مسار_صفحة_الطرف } from "@/lib/paths";
import { تسمية_حساب_الخزنة } from "@/lib/enums";
import { مخطط_دفعة_موزعة } from "@/lib/schemas/treasury";
import { مخطط_تغيير_الاحتساب } from "@/lib/schemas/pending";
import { حلّل_الاحتساب, اقرأ_تعليق, طبّق_تعليق, علّق_قيد, احتسب_قيد_معلّق, يقبل_التعليق, رسالة_دفعة_معلّقة } from "@/lib/pending-payments";
import { د } from "@/lib/decimal";
import {
  مخطط_طرف,
  مخطط_دفعة,
  مخطط_حركة_يدوية,
  مخطط_تصفير_الحساب,
} from "@/lib/schemas/party";


/** تعيين الرصيد الابتدائي للطرف وإعادة حساب السلسلة */
export async function تعديل_الرصيد_الابتدائي(معرف_الطرف: number, رصيد_جديد: string): Promise<نتيجة> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "كتابة");
  const طرف = await prisma.party.findUnique({ where: { id: معرف_الطرف } });
  if (!طرف) return فشل("الطرف غير موجود");

  const قيمة = isNaN(Number(رصيد_جديد)) ? "0" : String(Number(رصيد_جديد));

  await prisma.$transaction(async (tx) => {
    await tx.party.update({
      where: { id: معرف_الطرف },
      data: { openingBalance: قيمة, updatedById: فاعل.id },
    });
    await أعد_حساب_سلسلة_الطرف(tx, معرف_الطرف);
    await تسجيل_عملية(tx, {
      المستخدم: فاعل.id,
      العملية: "UPDATE",
      نوع_الكيان: "الطرف",
      معرف_الكيان: معرف_الطرف,
      التفاصيل: {
        تغيير: "الرصيد_الابتدائي",
        قبل: String(طرف.openingBalance),
        بعد: قيمة,
      },
    });
  });

  revalidatePath(مسار_صفحة_الطرف(طرف.type, معرف_الطرف));
  return نجح(undefined, "تم تحديث الرصيد الابتدائي وإعادة حساب الرصيد");
}

export async function إنشاء_طرف(مدخلات: unknown): Promise<نتيجة<{ id: number }>> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "كتابة");
  const t = مخطط_طرف.safeParse(مدخلات);
  if (!t.success) return فشل(t.error.errors[0].message);
  const ب = t.data;

  const طرف = await prisma.$transaction(async (tx) => {
    const أرقام = (ب.أرقام_الهواتف ?? []).filter((h) => h.رقم.trim());
    const p = await tx.party.create({
      data: {
        name: ب.الاسم,
        phone: أرقام[0]?.رقم || ب.الهاتف || null,
        phones: أرقام as object[],
        address: ب.العنوان || null,
        type: ب.النوع,
        creditLimit: ب.حد_الائتمان ?? null,
        openingBalance: ب.رصيد_ابتدائي ?? "0",
        balance: ب.رصيد_ابتدائي ?? "0",
        notes: ب.ملاحظات || null,
        createdById: فاعل.id,
      },
    });
    await تسجيل_عملية(tx, {
      المستخدم: فاعل.id,
      العملية: "CREATE",
      نوع_الكيان: "الطرف",
      معرف_الكيان: p.id,
      التفاصيل: { الاسم: ب.الاسم, النوع: ب.النوع },
    });
    return p;
  });

  revalidatePath(مسار_قائمة_الطرف(ب.النوع));
  return نجح({ id: طرف.id }, "تمت إضافة الطرف");
}

export async function تعديل_طرف(id: number, مدخلات: unknown): Promise<نتيجة> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "كتابة");
  const t = مخطط_طرف.safeParse(مدخلات);
  if (!t.success) return فشل(t.error.errors[0].message);
  const ب = t.data;
  const حالي = await prisma.party.findUnique({ where: { id } });
  if (!حالي) return فشل("الطرف غير موجود");

  const رصيد_ابتدائي_تغيّر = ب.رصيد_ابتدائي !== undefined &&
    Number(ب.رصيد_ابتدائي) !== Number(حالي.openingBalance);

  await prisma.$transaction(async (tx) => {
    const أرقام = (ب.أرقام_الهواتف ?? []).filter((h) => h.رقم.trim());
    await tx.party.update({
      where: { id },
      data: {
        name: ب.الاسم,
        phone: أرقام[0]?.رقم || ب.الهاتف || null,
        phones: أرقام as object[],
        address: ب.العنوان || null,
        type: ب.النوع,
        creditLimit: ب.حد_الائتمان ?? null,
        openingBalance: ب.رصيد_ابتدائي ?? حالي.openingBalance,
        notes: ب.ملاحظات || null,
        updatedById: فاعل.id,
      },
    });
    // لو تغيّر الرصيد الابتدائي → أعد حساب سلسلة الحركات كاملاً
    if (رصيد_ابتدائي_تغيّر) {
      await أعد_حساب_سلسلة_الطرف(tx, id);
    }
    await تسجيل_عملية(tx, {
      المستخدم: فاعل.id,
      العملية: "UPDATE",
      نوع_الكيان: "الطرف",
      معرف_الكيان: id,
      التفاصيل: { قبل: { الاسم: حالي.name }, بعد: { الاسم: ب.الاسم } },
    });
  });
  revalidatePath(مسار_قائمة_الطرف(ب.النوع));
  revalidatePath(مسار_صفحة_الطرف(ب.النوع, id));
  return نجح(undefined, "تم حفظ التعديلات");
}

/**
 * تحويل حساب مؤقت إلى عميل دائم — يحافظ على كل الفواتير والحركات والرصيد.
 * التحويل = رفع علم isTemporary وإلغاء الأرشفة على نفس السجل، فتبقى كل الروابط كما هي.
 */
export async function حوّل_مؤقت_لدائم(
  id: number,
  مدخلات: unknown
): Promise<نتيجة> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "كتابة");
  const حالي = await prisma.party.findUnique({ where: { id } });
  if (!حالي) return فشل("الطرف غير موجود");
  if (!حالي.isTemporary) return فشل("هذا العميل دائم بالفعل");
  const t = مخطط_طرف.safeParse(مدخلات);
  if (!t.success) return فشل(t.error.errors[0].message);
  const ب = t.data;
  if (ب.النوع !== "CUSTOMER") return فشل("الحساب المؤقت يُحوَّل إلى عميل فقط");

  await prisma.$transaction(async (tx) => {
    const أرقام = (ب.أرقام_الهواتف ?? []).filter((h) => h.رقم.trim());
    await tx.party.update({
      where: { id },
      data: {
        name: ب.الاسم,
        phone: أرقام[0]?.رقم || ب.الهاتف || null,
        phones: أرقام as object[],
        address: ب.العنوان || null,
        creditLimit: ب.حد_الائتمان ?? null,
        notes: ب.ملاحظات || null,
        isTemporary: false,
        archivedAt: null,
        updatedById: فاعل.id,
      },
    });
    await تسجيل_عملية(tx, {
      المستخدم: فاعل.id,
      العملية: "UPDATE",
      نوع_الكيان: "الطرف",
      معرف_الكيان: id,
      التفاصيل: { تحويل: "مؤقت→دائم", الاسم: ب.الاسم },
    });
  });

  revalidatePath(مسار_قائمة_الطرف("CUSTOMER"));
  revalidatePath(مسار_صفحة_الطرف("CUSTOMER", id));
  return نجح(undefined, "تم تحويل الحساب المؤقت إلى عميل دائم");
}

export async function حذف_طرف(id: number): Promise<نتيجة> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "حذف");
  const طرف = await prisma.party.findUnique({
    where: { id },
    include: { _count: { select: { ledgerEntries: true, invoices: true } } },
  });
  if (!طرف) return فشل("الطرف غير موجود");
  if (طرف._count.ledgerEntries > 0 || طرف._count.invoices > 0) {
    return فشل("لا يمكن حذف طرف له حركات أو فواتير. يمكنك تعطيله بدلاً من ذلك.");
  }
  await prisma.$transaction(async (tx) => {
    await tx.party.delete({ where: { id } });
    await تسجيل_عملية(tx, {
      المستخدم: فاعل.id,
      العملية: "DELETE",
      نوع_الكيان: "الطرف",
      معرف_الكيان: id,
      التفاصيل: { الاسم: طرف.name },
    });
  });
  revalidatePath(مسار_قائمة_الطرف(طرف.type));
  return نجح(undefined, "تم حذف الطرف");
}

/**
 * تسجيل دفعة — يفوّض الآن إلى الخدمة الموحّدة (المرحلة 9):
 * يربط الجانبين ذرّياً (خزنة + دفتر أستاذ الطرف) دون تكرار المنطق.
 * عميل → تحصيل (إيراد + دائن). مورد → صرف (مصروف + مدين).
 */
export async function سجل_دفعة(
  مدخلات: unknown
): Promise<نتيجة<{ معرف_حركة_الخزنة: number }>> {
  const r = await سجّل_عملية_مرتبطة(مدخلات);
  if (r.نجاح) {
    const ب = مخطط_دفعة.safeParse(مدخلات);
    if (ب.success) {
      const طرف = await prisma.party.findUnique({ where: { id: ب.data.معرف_الطرف } });
      if (طرف) revalidatePath(مسار_صفحة_الطرف(طرف.type, طرف.id));
    }
  }
  return r;
}

/**
 * تسجيل دفعة موزّعة — إجمالي واحد موزّع على عدة وسائل/حسابات في عملية واحدة:
 * قيد واحد على الطرف بالإجمالي + حركة خزنة مستقلة لكل بند. الكل مربوط بـ SplitPayment.
 */
export async function سجل_دفعة_موزعة(مدخلات: unknown): Promise<نتيجة> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "كتابة");
  const t = مخطط_دفعة_موزعة.safeParse(مدخلات);
  if (!t.success) return فشل(t.error.errors[0].message);
  const ب = t.data;
  const طرف = ب.معرف_الطرف
    ? await prisma.party.findUnique({ where: { id: ب.معرف_الطرف } })
    : null;
  if (ب.معرف_الطرف && !طرف) return فشل("الطرف غير موجود");
  const اسم_خارجي = ب.اسم_الطرف_الخارجي?.trim() || null;
  const تاريخ = تحليل_تاريخ(ب.التاريخ) ?? new Date();
  // الاتجاه: من النوع الصريح إن وُجد، وإلا يُشتق من نوع الطرف المسجّل
  const الاتجاه: اتجاه = ب.النوع
    ? (ب.النوع === "INCOME" ? "تحصيل" : "صرف")
    : اتجاه_الطرف(طرف!.type);
  const اسم_للعرض = طرف?.name ?? اسم_خارجي ?? "طرف خارجي";
  const احتساب = حلّل_الاحتساب(ب);
  if (احتساب.خطأ) return فشل(احتساب.خطأ);
  if (احتساب.تعليق && (!طرف || !يقبل_التعليق(طرف.type, الاتجاه))) {
    return فشل("تعليق الاحتساب متاح للتحصيل من عميل أو الصرف لمورد مسجّل بس");
  }

  // اشتقاق طريقة الدفع لكل بند من نوع حساب الخزنة (للعرض في بيان الحركة)
  const حسابات = await prisma.treasuryAccount.findMany({ select: { id: true, type: true } });
  const نوع_الحساب = new Map(حسابات.map((h) => [h.id, h.type]));

  try {
    await prisma.$transaction(async (tx) => {
      const r = await أنشئ_دفعة_موزعة(tx, {
        الاتجاه,
        معرف_الطرف: طرف?.id ?? null,
        اسم_الطرف_الخارجي: طرف ? null : اسم_خارجي,
        اسم_الطرف: اسم_للعرض,
        الإجمالي: ب.الإجمالي!,
        التاريخ: تاريخ,
        البيان: ب.البيان ?? null,
        رقم_الفاتورة: ب.رقم_الفاتورة ?? null,
        بنود: ب.بنود.map((x) => {
          const نوع = نوع_الحساب.get(x.معرف_الحساب);
          return {
            معرف_الحساب: x.معرف_الحساب,
            معرف_حساب_فرعي: x.معرف_حساب_فرعي ?? null,
            طريقة_الدفع: نوع ? تسمية_حساب_الخزنة[نوع] : null,
            المبلغ: x.المبلغ!,
          };
        }),
        أنشأ: فاعل.id,
      });
      await طبّق_تعليق(tx, r.معرف_القيد, احتساب.تعليق);
      await تسجيل_عملية(tx, {
        المستخدم: فاعل.id,
        العملية: "CREATE",
        نوع_الكيان: "حركة_الحساب",
        معرف_الكيان: r.معرف_القيد ?? r.معرف_المجموعة,
        التفاصيل: {
          دفعة_موزعة: true, الإجمالي: String(ب.الإجمالي), عدد_البنود: ب.بنود.length, ...(طرف ? {} : { طرف_خارجي: اسم_خارجي }),
          ...(احتساب.تعليق ? { معلّقة: true, موعد_الاحتساب: احتساب.تعليق.حتى?.toISOString().slice(0, 10) ?? "حتى التأكيد" } : {}),
        },
      });
    }, { timeout: 30000 });
  } catch (e) {
    return فشل(e instanceof Error ? e.message : "خطأ أثناء تسجيل الدفعة الموزّعة");
  }

  revalidatePath("/treasury");
  if (طرف) revalidatePath(مسار_صفحة_الطرف(طرف.type, طرف.id));
  return نجح(undefined, احتساب.تعليق && طرف ? رسالة_دفعة_معلّقة(طرف.type) : "تم تسجيل المعاملة الموزّعة وتحديث الأرصدة");
}

/** جلب بيانات دفعة موزّعة لملء نموذج التعديل. */
export async function اجلب_دفعة_موزعة(معرف_المجموعة: number): Promise<
  نتيجة<{
    الإجمالي: number;
    التاريخ: string;
    البيان: string | null;
    بنود: { معرف_الحساب: number; معرف_حساب_فرعي: number | null; المبلغ: number }[];
  }>
> {
  await اطلب_المستخدم();
  const [قيد, حركات] = await Promise.all([
    prisma.ledgerEntry.findFirst({
      where: { splitPaymentId: معرف_المجموعة, deletedAt: null },
      select: { date: true, description: true, debit: true, credit: true, pendingDebit: true, pendingCredit: true },
    }),
    prisma.treasuryTxn.findMany({
      where: { splitPaymentId: معرف_المجموعة, deletedAt: null },
      select: { accountId: true, subAccountId: true, amount: true },
      orderBy: { id: "asc" },
    }),
  ]);
  if (!قيد || !حركات.length) return فشل("الدفعة الموزّعة غير موجودة");
  // الدفعة المعلّقة مبلغها محفوظ في pending* (debit/credit = 0 أثناء التعليق)
  const الإجمالي = Number(قيد.debit) + Number(قيد.credit) + Number(قيد.pendingDebit ?? 0) + Number(قيد.pendingCredit ?? 0);
  return نجح({
    الإجمالي,
    التاريخ: مفتاح_اليوم(قيد.date),
    البيان: قيد.description,
    بنود: حركات.map((ح) => ({
      معرف_الحساب: ح.accountId,
      معرف_حساب_فرعي: ح.subAccountId,
      المبلغ: Number(ح.amount),
    })),
  });
}

/** تعديل دفعة موزّعة — عكس المجموعة كاملة ثم إعادة إنشائها بالبيانات الجديدة. */
export async function تعديل_دفعة_موزعة(معرف_المجموعة: number, مدخلات: unknown): Promise<نتيجة> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "كتابة");
  const t = مخطط_دفعة_موزعة.safeParse(مدخلات);
  if (!t.success) return فشل(t.error.errors[0].message);
  const ب = t.data;
  // نستخرج الطرف والاتجاه من القيد الأصلي للمجموعة (لا يتغيّران عند التعديل)
  const قيد_قديم = await prisma.ledgerEntry.findFirst({
    where: { splitPaymentId: معرف_المجموعة, deletedAt: null },
    select: { partyId: true, credit: true, debit: true, pendingCredit: true },
  });
  if (!قيد_قديم) return فشل("لا يمكن تعديل معاملة بلا طرف مسجّل من هنا");
  const طرف = await prisma.party.findUnique({ where: { id: قيد_قديم.partyId } });
  if (!طرف) return فشل("الطرف غير موجود");
  const الاتجاه: اتجاه = Number(قيد_قديم.credit) + Number(قيد_قديم.pendingCredit ?? 0) > 0 ? "تحصيل" : "صرف";
  const تاريخ = تحليل_تاريخ(ب.التاريخ) ?? new Date();
  const حسابات = await prisma.treasuryAccount.findMany({ select: { id: true, type: true } });
  const نوع_الحساب = new Map(حسابات.map((h) => [h.id, h.type]));

  try {
    await prisma.$transaction(async (tx) => {
      // الدفعة المعلّقة تبقى معلّقة بعد التعديل (لا تُحتسب ضمنياً)
      const تعليق_سابق = await اقرأ_تعليق(tx, { splitPaymentId: معرف_المجموعة });
      await حذف_دفعة_موزعة(tx, معرف_المجموعة);
      const r = await أنشئ_دفعة_موزعة(tx, {
        الاتجاه,
        معرف_الطرف: طرف.id,
        اسم_الطرف: طرف.name,
        الإجمالي: ب.الإجمالي!,
        التاريخ: تاريخ,
        البيان: ب.البيان ?? null,
        رقم_الفاتورة: ب.رقم_الفاتورة ?? null,
        بنود: ب.بنود.map((x) => {
          const نوع = نوع_الحساب.get(x.معرف_الحساب);
          return {
            معرف_الحساب: x.معرف_الحساب,
            معرف_حساب_فرعي: x.معرف_حساب_فرعي ?? null,
            طريقة_الدفع: نوع ? تسمية_حساب_الخزنة[نوع] : null,
            المبلغ: x.المبلغ!,
          };
        }),
        أنشأ: فاعل.id,
      });
      await طبّق_تعليق(tx, r.معرف_القيد, يقبل_التعليق(طرف.type, الاتجاه) ? تعليق_سابق : null);
      await تسجيل_عملية(tx, {
        المستخدم: فاعل.id,
        العملية: "UPDATE",
        نوع_الكيان: "حركة_الحساب",
        معرف_الكيان: r.معرف_القيد ?? معرف_المجموعة,
        التفاصيل: { دفعة_موزعة: true, عكس_وإعادة_تطبيق: true, الإجمالي: String(ب.الإجمالي) },
      });
    }, { timeout: 30000 });
  } catch (e) {
    return فشل(e instanceof Error ? e.message : "خطأ أثناء تعديل الدفعة الموزّعة");
  }

  revalidatePath("/treasury");
  revalidatePath(مسار_صفحة_الطرف(طرف.type, طرف.id));
  return نجح(undefined, "تم تعديل الدفعة الموزّعة وتحديث الأرصدة");
}

/** حركة يدوية (رصيد افتتاحي / تسوية) — مدين أو دائن مباشرة */
export async function أضف_حركة_يدوية(مدخلات: unknown): Promise<نتيجة> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "كتابة");
  const t = مخطط_حركة_يدوية.safeParse(مدخلات);
  if (!t.success) return فشل(t.error.errors[0].message);
  const ب = t.data;
  const طرف = await prisma.party.findUnique({ where: { id: ب.معرف_الطرف } });
  if (!طرف) return فشل("الطرف غير موجود");
  if (Number(ب.مدين) === 0 && Number(ب.دائن) === 0)
    return فشل("أدخل قيمة في مدين أو دائن");
  const تاريخ = تحليل_تاريخ(ب.التاريخ) ?? new Date();

  await prisma.$transaction(async (tx) => {
    const قيد = await أضف_قيد(tx, {
      معرف_الطرف: طرف.id,
      التاريخ: تاريخ,
      البيان: ب.البيان,
      مدين: ب.مدين!,
      دائن: ب.دائن!,
      أنشأ: فاعل.id,
    });
    await تسجيل_عملية(tx, {
      المستخدم: فاعل.id,
      العملية: "CREATE",
      نوع_الكيان: "حركة_الحساب",
      معرف_الكيان: قيد.id,
      التفاصيل: { يدوية: true, مدين: ب.مدين, دائن: ب.دائن, البيان: ب.البيان },
    });
  });
  revalidatePath(مسار_صفحة_الطرف(طرف.type, طرف.id));
  return نجح(undefined, "تمت إضافة الحركة");
}

/**
 * تصفير الحساب: الشغل مع الطرف خلص وفاضل مبلغ صغير (مثلاً 120 جنيه) مش هيتحصّل/يتدفع.
 * بنسجّل قيد تسوية بنفس قيمة الرصيد في الاتجاه العكسي فيبقى الرصيد صفر بالظبط:
 *  - عميل مديون (رصيد موجب)   → دائن  (خصم مسموح به)      | عميل ليه فلوس (سالب) → مدين
 *  - مورد مستحق له (موجب)      → مدين  (خصم من المورد)      | مورد علينا له (سالب)  → دائن
 * بلا أي حركة خزنة. الفواتير الجديدة بتبدأ من صفر لأن «الرصيد السابق» محسوب من السلسلة.
 * القيد يظهر في الكشف «تصفير الحساب» وحذفه يرجّع الرصيد زي ما كان.
 */
export async function صفّر_الحساب(مدخلات: unknown): Promise<نتيجة<{ المبلغ: string }>> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "كتابة");
  const t = مخطط_تصفير_الحساب.safeParse(مدخلات);
  if (!t.success) return فشل(t.error.errors[0].message);
  const ب = t.data;

  type نتيجة_داخلية = { خطأ: string } | { المبلغ: string; النوع: PartyType };
  const ن: نتيجة_داخلية = await prisma.$transaction(async (tx) => {
    // قفل صف الطرف: أي عملية موازية على نفس الحساب تستنى لحد ما التصفير يخلص
    await tx.$queryRaw`SELECT id FROM parties WHERE id = ${ب.معرف_الطرف} FOR UPDATE`;
    const طرف = await tx.party.findUnique({
      where: { id: ب.معرف_الطرف },
      select: { id: true, name: true, type: true, balance: true },
    });
    if (!طرف) return { خطأ: "الطرف غير موجود" };
    const رصيد = د(طرف.balance);
    if (رصيد.isZero()) return { خطأ: "الحساب متصفّر بالفعل" };
    if (!رصيد.equals(د(ب.الرصيد_المتوقع!))) {
      return { خطأ: "رصيد الحساب اتغيّر — حدّث الصفحة وراجع المبلغ قبل التصفير" };
    }

    const المبلغ = رصيد.abs();
    const عميل = طرف.type === PartyType.CUSTOMER;
    // العميل: الرصيد = مدين − دائن ⇒ الموجب يتصفّر بدائن. المورد: الرصيد = دائن − مدين ⇒ الموجب يتصفّر بمدين.
    const في_المدين = عميل ? رصيد.lessThan(0) : رصيد.greaterThan(0);
    const قيد = await أضف_قيد(tx, {
      معرف_الطرف: طرف.id,
      التاريخ: اليوم(),
      البيان: `تصفير الحساب — تسوية رصيد متبقٍّ${ب.ملاحظة ? ` (${ب.ملاحظة})` : ""}`,
      مدين: في_المدين ? المبلغ : 0,
      دائن: في_المدين ? 0 : المبلغ,
      تصفير: true,
      أنشأ: فاعل.id,
    });
    // ضمان: الرصيد النهائي لازم يبقى صفر (لو فيه قيود بتاريخ لاحق السلسلة بتتحسب كاملة)
    const نهائي = await أعد_حساب_سلسلة_الطرف(tx, طرف.id);
    if (!د(نهائي).isZero()) throw new Error("تعذّر تصفير الحساب — الرصيد النهائي لم يصبح صفراً");

    await تسجيل_عملية(tx, {
      المستخدم: فاعل.id,
      العملية: "CREATE",
      نوع_الكيان: "حركة_الحساب",
      معرف_الكيان: قيد.id,
      التفاصيل: {
        تصفير_الحساب: true,
        الطرف: طرف.name,
        الرصيد_قبل: رصيد.toString(),
        المبلغ: المبلغ.toString(),
        الاتجاه: في_المدين ? "مدين" : "دائن",
        ...(ب.ملاحظة ? { ملاحظة: ب.ملاحظة } : {}),
      },
    });
    return { المبلغ: المبلغ.toString(), النوع: طرف.type };
  });

  if ("خطأ" in ن) return فشل(ن.خطأ);
  revalidatePath(مسار_صفحة_الطرف(ن.النوع, ب.معرف_الطرف));
  revalidatePath(مسار_قائمة_الطرف(ن.النوع));
  revalidatePath("/");
  return نجح({ المبلغ: ن.المبلغ }, "تم تصفير الحساب — الرصيد الآن صفر");
}

/** تعديل حركة حساب يدوية (لا تكون مرتبطة بفاتورة أو خزنة) */
export async function تعديل_حركة(
  id: number,
  مدخلات: unknown
): Promise<نتيجة> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "كتابة");
  const t = مخطط_حركة_يدوية.safeParse(مدخلات);
  if (!t.success) return فشل(t.error.errors[0].message);
  const ب = t.data;
  const قيد = await prisma.ledgerEntry.findUnique({
    where: { id },
    include: { party: true },
  });
  if (!قيد) return فشل("الحركة غير موجودة");
  if (قيد.invoiceId)
    return فشل("هذه الحركة مرتبطة بفاتورة — عدّل الفاتورة بدلاً من ذلك");
  if (قيد.treasuryTxnId)
    return فشل("هذه الحركة مرتبطة بالخزنة — عدّلها من الخزنة");
  const تاريخ = تحليل_تاريخ(ب.التاريخ) ?? new Date();

  await prisma.$transaction(async (tx) => {
    await tx.ledgerEntry.update({
      where: { id },
      data: {
        date: تاريخ,
        description: ب.البيان,
        debit: ب.مدين ?? "0",
        credit: ب.دائن ?? "0",
        updatedById: فاعل.id,
      },
    });
    await أعد_حساب_سلسلة_الطرف(tx, قيد.partyId);
    await تسجيل_عملية(tx, {
      المستخدم: فاعل.id,
      العملية: "UPDATE",
      نوع_الكيان: "حركة_الحساب",
      معرف_الكيان: id,
      التفاصيل: {
        قبل: { مدين: قيد.debit, دائن: قيد.credit, البيان: قيد.description },
        بعد: { مدين: ب.مدين, دائن: ب.دائن, البيان: ب.البيان },
      },
    });
  });
  revalidatePath(مسار_صفحة_الطرف(قيد.party.type, قيد.partyId));
  return نجح(undefined, "تم تعديل الحركة وإعادة حساب الرصيد");
}

/** حذف مجموعة حركات مختلطة (يدوية + مرتبطة بخزنة + مرتبطة بفاتورة) */
export async function حذف_حركات_مختلطة(ids: number[]): Promise<نتيجة> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "حذف");
  if (!ids.length) return فشل("لم تُحدد أي حركات");

  const قيود = await prisma.ledgerEntry.findMany({
    where: { id: { in: ids } },
    include: { party: { select: { type: true } } },
  });
  if (قيود.length === 0) return فشل("لم يُعثر على الحركات");

  const نوع_الطرف = قيود[0].party.type;
  const معرفات_الأطراف = [...new Set(قيود.map((ق) => ق.partyId))];

  // تجميع حسب النوع
  const معرفات_الفواتير = [...new Set(
    قيود.filter((ق) => ق.invoiceId).map((ق) => ق.invoiceId!)
  )];
  const معرفات_الخزنة = [...new Set(
    قيود.filter((ق) => ق.treasuryTxnId && !ق.invoiceId).map((ق) => ق.treasuryTxnId!)
  )];
  const معرفات_دفع_مباشر = [...new Set(
    قيود.filter((ق) => ق.directPaymentId && !ق.invoiceId && !ق.treasuryTxnId)
      .map((ق) => ق.directPaymentId!)
  )];
  const معرفات_دفعة_موزعة = [...new Set(
    قيود.filter((ق) => ق.splitPaymentId && !ق.invoiceId && !ق.treasuryTxnId && !ق.directPaymentId)
      .map((ق) => ق.splitPaymentId!)
  )];
  const يدوية_ids = قيود
    .filter((ق) => !ق.invoiceId && !ق.treasuryTxnId && !ق.directPaymentId && !ق.splitPaymentId)
    .map((ق) => ق.id);

  await prisma.$transaction(async (tx) => {
    // فواتير → عكس قيودها ثم حذف الفاتورة (البنود تُحذف cascade)
    for (const invoiceId of معرفات_الفواتير) {
      const فاتورة = await tx.invoice.findUnique({ where: { id: invoiceId } });
      if (!فاتورة) continue;
      await اعكس_قيود_الفاتورة(tx, invoiceId, فاتورة.customerId);
      await tx.invoice.delete({ where: { id: invoiceId } });
    }

    // خزنة → عكس كامل (يحذف القيد + حركة الخزنة + يعيد الحساب)
    for (const خزنة_id of معرفات_الخزنة) {
      await اعكس_عملية_مرتبطة(tx, خزنة_id);
    }

    // دفع مباشر → حذف ثلاثي (قيد عميل + قيد مورد + خزنة)
    for (const dpId of معرفات_دفع_مباشر) {
      await حذف_دفع_مباشر(tx, dpId);
    }

    // دفعة موزّعة → عكس المجموعة (قيد + كل حركات الخزنة)
    for (const spId of معرفات_دفعة_موزعة) {
      await حذف_دفعة_موزعة(tx, spId);
    }

    // يدوية → حذف مباشر + إعادة حساب
    if (يدوية_ids.length > 0) {
      await tx.ledgerEntry.deleteMany({ where: { id: { in: يدوية_ids } } });
      for (const معرف of معرفات_الأطراف) {
        await أعد_حساب_سلسلة_الطرف(tx, معرف);
      }
    }

    await تسجيل_عملية(tx, {
      المستخدم: فاعل.id,
      العملية: "DELETE",
      نوع_الكيان: "حركة_الحساب",
      معرف_الكيان: ids[0],
      التفاصيل: { عدد_المحذوفة: ids.length, المعرفات: ids },
    });
  }, { timeout: 30000, maxWait: 10000 });

  for (const معرف of معرفات_الأطراف) {
    revalidatePath(مسار_صفحة_الطرف(نوع_الطرف, معرف));
  }
  if (معرفات_الفواتير.length > 0) revalidatePath("/invoices");
  return نجح(undefined, `تم حذف ${ids.length} حركة وإعادة حساب الأرصدة`);
}

/** حذف حركة مرتبطة بخزنة — يعكس حركة الخزنة وقيد الأستاذ معاً */
export async function حذف_حركة_مرتبطة_بخزنة(id: number): Promise<نتيجة> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "حذف");
  const قيد = await prisma.ledgerEntry.findUnique({
    where: { id },
    include: { party: true },
  });
  if (!قيد) return فشل("الحركة غير موجودة");
  if (!قيد.treasuryTxnId) return فشل("هذه الحركة ليست مرتبطة بالخزنة");

  const معرف_خزنة = قيد.treasuryTxnId;
  await prisma.$transaction(async (tx) => {
    await اعكس_عملية_مرتبطة(tx, معرف_خزنة);
    await تسجيل_عملية(tx, {
      المستخدم: فاعل.id,
      العملية: "DELETE",
      نوع_الكيان: "حركة_الحساب",
      معرف_الكيان: id,
      التفاصيل: { مرتبط_بخزنة: معرف_خزنة, مدين: قيد.debit, دائن: قيد.credit, البيان: قيد.description },
    });
  });
  revalidatePath(مسار_صفحة_الطرف(قيد.party.type, قيد.partyId));
  return نجح(undefined, "تم حذف الحركة وعكسها من الخزنة");
}

/** حذف حركة حساب (يدوية/دفعة/دفع مباشر) مع إعادة حساب سلسلة الطرف */
export async function حذف_حركة(id: number): Promise<نتيجة> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "حذف");
  const قيد = await prisma.ledgerEntry.findUnique({
    where: { id },
    include: { party: true },
  });
  if (!قيد) return فشل("الحركة غير موجودة");
  if (قيد.invoiceId)
    return فشل("هذه الحركة مرتبطة بفاتورة — عدّل/احذف الفاتورة بدلاً من ذلك");
  if (قيد.treasuryTxnId)
    return فشل("هذه الحركة مرتبطة بحركة خزنة — تُدار من التكامل (المرحلة 9)");

  // ─── دفعة موزّعة: نعكس المجموعة كاملة (قيد + كل حركات الخزنة) ────────────
  if (قيد.splitPaymentId) {
    const معرف_المجموعة = قيد.splitPaymentId;
    await prisma.$transaction(async (tx) => {
      await حذف_دفعة_موزعة(tx, معرف_المجموعة);
      await تسجيل_عملية(tx, {
        المستخدم: فاعل.id,
        العملية: "DELETE",
        نوع_الكيان: "حركة_الحساب",
        معرف_الكيان: معرف_المجموعة,
        التفاصيل: { دفعة_موزعة: true, البيان: قيد.description },
      });
    }, { timeout: 30000 });
    revalidatePath("/treasury");
    revalidatePath(مسار_صفحة_الطرف(قيد.party.type, قيد.partyId));
    return نجح(undefined, "تم حذف الدفعة الموزّعة وعكس كل حركاتها");
  }

  // ─── دفع مباشر: نعكس العملية الثلاثية كاملة ─────────────────────────────
  if (قيد.directPaymentId) {
    const معرف_الدفع = قيد.directPaymentId;
    const قيود_كل = await prisma.ledgerEntry.findMany({
      where: { directPaymentId: معرف_الدفع, deletedAt: null },
      include: { party: { select: { type: true, id: true } } },
    });
    await prisma.$transaction(async (tx) => {
      await حذف_دفع_مباشر(tx, معرف_الدفع);
      await تسجيل_عملية(tx, {
        المستخدم: فاعل.id,
        العملية: "DELETE",
        نوع_الكيان: "دفع_مباشر",
        معرف_الكيان: معرف_الدفع,
        التفاصيل: { مدين: قيد.debit, دائن: قيد.credit, البيان: قيد.description, من_حساب: true },
      });
    }, { timeout: 30000 });
    revalidatePath("/treasury");
    for (const ق of قيود_كل) revalidatePath(مسار_صفحة_الطرف(ق.party.type, ق.partyId));
    return نجح(undefined, "تم حذف الدفع المباشر وعكسه من جميع الأطراف والخزنة");
  }

  await prisma.$transaction(async (tx) => {
    await tx.ledgerEntry.delete({ where: { id } });
    await أعد_حساب_سلسلة_الطرف(tx, قيد.partyId);
    await تسجيل_عملية(tx, {
      المستخدم: فاعل.id,
      العملية: "DELETE",
      نوع_الكيان: "حركة_الحساب",
      معرف_الكيان: id,
      التفاصيل: { مدين: قيد.debit, دائن: قيد.credit, البيان: قيد.description },
    });
  });
  revalidatePath(مسار_صفحة_الطرف(قيد.party.type, قيد.partyId));
  return نجح(undefined, "تم حذف الحركة وإعادة حساب الرصيد");
}

/**
 * تغيير احتساب دفعة على حساب الطرف (عميل أو مورد — نفس المنطق للجهتين):
 *  - «الآن»: تُحتسب الدفعة المعلّقة على الحساب (بتاريخ يوم التأكيد — افتراضياً اليوم).
 *  - «معلّق»: تُعلَّق حتى التأكيد اليدوي (حتى لو كانت محتسبة — تُسحب من الرصيد).
 *  - «في_تاريخ»: تُعلَّق وتُحتسب تلقائياً في اليوم المحدد.
 * الخزنة/حالة الشيك لا تتأثر في كل الحالات — التعليق على حساب الطرف بس.
 * المسموح: «الدفعة» اللي بتقلّل رصيد الطرف (تحصيل من عميل / صرف لمورد) وتكون:
 *   مرتبطة بالخزنة (عادية/موزّعة) بلا فاتورة، أو قيد شيك (استلام من عميل / تظهير أو تسليم لمورد).
 * معرفات_القيود: مجموعة شيكات المعاملة الواحدة تتعلّق/تتحسب سوا.
 */
export async function غيّر_احتساب_دفعة(مدخلات: unknown): Promise<نتيجة> {
  const فاعل = await اطلب_المستخدم();
  تحقق_الصلاحية(فاعل.role, "كتابة");
  const t = مخطط_تغيير_الاحتساب.safeParse(مدخلات);
  if (!t.success) return فشل(t.error.errors[0].message);
  const ب = t.data;

  const معرفات = [...new Set([ب.معرف_القيد, ...(ب.معرفات_القيود ?? [])])];
  const قيود = await prisma.ledgerEntry.findMany({
    where: { id: { in: معرفات } },
    include: { party: { select: { id: true, type: true, name: true } } },
    orderBy: { id: "asc" },
  });
  if (قيود.length !== معرفات.length || قيود.some((ق) => ق.deletedAt)) return فشل("الحركة غير موجودة");
  const طرف = قيود[0].party;
  if (قيود.some((ق) => ق.partyId !== طرف.id)) return فشل("الحركات لازم تكون على نفس الحساب");

  // قيود الشيكات (استلام من عميل / تظهير لمورد / تسليم شيك صادر لمورد)
  const شيكات = await prisma.cheque.findMany({
    where: { OR: [{ partyLedgerEntryId: { in: معرفات } }, { endorseLedgerEntryId: { in: معرفات } }] },
    select: { partyLedgerEntryId: true, endorseLedgerEntryId: true },
  });
  const قيود_شيكات = new Set(شيكات.flatMap((c) => [c.partyLedgerEntryId, c.endorseLedgerEntryId]).filter((x): x is number => x != null));

  for (const ق of قيود) {
    if (ق.invoiceId) return فشل("دفعة الفاتورة تُدار من الفاتورة نفسها");
    if (ق.writeOff) return فشل("قيد تصفير الحساب مش دفعة");
    if (!ق.treasuryTxnId && !ق.splitPaymentId && !قيود_شيكات.has(ق.id)) {
      return فشل("الاحتساب المؤجّل متاح لدفعات الخزنة والشيكات بس");
    }
    const مدين = د(ق.debit).plus(ق.pendingDebit ?? 0);
    const دائن = د(ق.credit).plus(ق.pendingCredit ?? 0);
    const الاتجاه = دائن.greaterThan(0) && مدين.isZero() ? "تحصيل" : مدين.greaterThan(0) && دائن.isZero() ? "صرف" : null;
    if (!الاتجاه || !يقبل_التعليق(طرف.type, الاتجاه)) {
      return فشل(طرف.type === "CUSTOMER"
        ? "الاحتساب المؤجّل متاح للتحصيل من العميل بس"
        : "الاحتساب المؤجّل متاح للصرف للمورد بس");
    }
  }
  const المبلغ = (ق: (typeof قيود)[number]) =>
    د(ق.debit).plus(ق.credit).plus(ق.pendingDebit ?? 0).plus(ق.pendingCredit ?? 0);
  const إجمالي = قيود.reduce((س, ق) => س.plus(المبلغ(ق)), د(0));
  const جهة = طرف.type === "CUSTOMER" ? "العميل" : "المورد";

  let رسالة: string;
  if (ب.الاحتساب === "الآن") {
    const معلّقة = قيود.filter((ق) => ق.pending);
    if (معلّقة.length === 0) return فشل("الدفعة محتسبة بالفعل على الحساب");
    const يوم = تحليل_تاريخ(ب.يوم_التأكيد) ?? اليوم();
    if (يوم.getTime() > اليوم().getTime()) return فشل("يوم الاحتساب لا يمكن أن يكون في المستقبل — استخدم «في يوم محدد»");
    const عدد = await prisma.$transaction(async (tx) => {
      let ن = 0;
      for (const ق of معلّقة) {
        const ok = await احتسب_قيد_معلّق(tx, ق.id, { يوم_الاحتساب: يوم, بواسطة: فاعل.id });
        if (!ok) continue;
        ن++;
        await تسجيل_عملية(tx, {
          المستخدم: فاعل.id,
          العملية: "UPDATE",
          نوع_الكيان: "حركة_الحساب",
          معرف_الكيان: ق.id,
          التفاصيل: {
            احتساب_دفعة_معلّقة: true, الطرف: طرف.name, المبلغ: المبلغ(ق).toString(),
            يوم_الاحتساب: يوم.toISOString().slice(0, 10),
            ...(قيود.length > 1 ? { ضمن_مجموعة: معرفات } : {}),
          },
        });
      }
      return ن;
    }, { timeout: 30000 });
    if (!عدد) return فشل("الدفعة اتحسبت بالفعل");
    رسالة = `تم احتساب ${قيود.length > 1 ? `${عدد} شيك` : "الدفعة"} على حساب ${جهة}`;
  } else {
    const احتساب = حلّل_الاحتساب(ب);
    if (احتساب.خطأ) return فشل(احتساب.خطأ);
    const حتى = احتساب.تعليق!.حتى;
    await prisma.$transaction(async (tx) => {
      for (const ق of قيود) {
        await علّق_قيد(tx, ق.id, حتى);
        await tx.ledgerEntry.update({ where: { id: ق.id }, data: { updatedById: فاعل.id } });
        await تسجيل_عملية(tx, {
          المستخدم: فاعل.id,
          العملية: "UPDATE",
          نوع_الكيان: "حركة_الحساب",
          معرف_الكيان: ق.id,
          التفاصيل: {
            تعليق_دفعة: true, الطرف: طرف.name, المبلغ: المبلغ(ق).toString(),
            كانت_محتسبة: !ق.pending,
            موعد_الاحتساب: حتى ? حتى.toISOString().slice(0, 10) : "حتى التأكيد",
            ...(قيود.length > 1 ? { ضمن_مجموعة: معرفات, إجمالي_المجموعة: إجمالي.toString() } : {}),
          },
        });
      }
    }, { timeout: 30000 });
    const موضوع = قيود.length > 1 ? `الـ ${قيود.length} شيكات معلّقة` : "الدفعة معلّقة";
    رسالة = حتى ? `${موضوع} وهتتحسب تلقائياً في اليوم المحدد` : `${موضوع} لحد ما تأكدها`;
  }

  revalidatePath(مسار_صفحة_الطرف(طرف.type, طرف.id));
  revalidatePath("/dashboard");
  return نجح(undefined, رسالة);
}
