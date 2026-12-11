import { z } from "zod";
import { تحليل_مبلغ } from "@/lib/money";
import { حقول_الاحتساب } from "./pending";

const مبلغ_اختياري = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((v) => (v === null || v === undefined || v === "" ? null : تحليل_مبلغ(v)))
  .refine((v) => v === null || v !== null, { message: "قيمة غير صالحة" });

const هاتف_واحد = z.object({
  رقم: z.string().trim().min(1),
  تسمية: z.string().trim().optional().nullable(),
});

export type هاتف_طرف = z.infer<typeof هاتف_واحد>;

export const مخطط_طرف = z.object({
  الاسم: z.string().trim().min(2, "الاسم مطلوب"),
  الهاتف: z.string().trim().optional().nullable(),
  أرقام_الهواتف: z.array(هاتف_واحد).optional().default([]),
  العنوان: z.string().trim().optional().nullable(),
  النوع: z.enum(["CUSTOMER", "SUPPLIER"]),
  حد_الائتمان: مبلغ_اختياري,
  رصيد_ابتدائي: z
    .union([z.string(), z.number(), z.null()])
    .optional()
    .transform((v) => (v === null || v === undefined || v === "" ? "0" : تحليل_مبلغ(v) ?? "0")),
  ملاحظات: z.string().trim().optional().nullable(),
});

export type مدخلات_طرف = z.infer<typeof مخطط_طرف>;

export const مخطط_دفعة = z
  .object({
    معرف_الطرف: z.number().int().positive(),
    التاريخ: z.string().min(1, "التاريخ مطلوب"),
    مبلغ_له: مبلغ_اختياري,
    مبلغ_عليه: مبلغ_اختياري,
    معرف_حساب_الخزنة: z.number().int().positive("اختر حساب الخزنة"),
    معرف_حساب_فرعي: z.number().int().positive().optional().nullable(),
    البيان: z.string().trim().optional().nullable(),
    رقم_الفاتورة: z.string().trim().optional().nullable(),
    ...حقول_الاحتساب,
  })
  .refine(
    (d) => Number(d.مبلغ_له ?? 0) > 0 || Number(d.مبلغ_عليه ?? 0) > 0,
    { message: "أدخل مبلغاً في خانة له أو عليه" }
  );

export const مخطط_حركة_يدوية = z.object({
  معرف_الطرف: z.number().int().positive(),
  التاريخ: z.string().min(1, "التاريخ مطلوب"),
  البيان: z.string().trim().min(1, "البيان مطلوب"),
  مدين: z
    .union([z.string(), z.number(), z.literal("")])
    .transform((v) => (v === "" ? "0" : تحليل_مبلغ(v)))
    .refine((v) => v !== null, { message: "قيمة مدين غير صالحة" }),
  دائن: z
    .union([z.string(), z.number(), z.literal("")])
    .transform((v) => (v === "" ? "0" : تحليل_مبلغ(v)))
    .refine((v) => v !== null, { message: "قيمة دائن غير صالحة" }),
});

/**
 * تصفير الحساب: قيد تسوية يشيل الرصيد المتبقّي (عادةً مبلغ صغير) فيبقى الحساب صفر.
 * الرصيد_المتوقع = الرصيد اللي المستخدم شافه في الحوار — لو اتغيّر قبل الحفظ نرفض (عشان مايتصفّرش مبلغ تاني).
 */
export const مخطط_تصفير_الحساب = z.object({
  معرف_الطرف: z.number().int().positive(),
  الرصيد_المتوقع: z
    .union([z.string(), z.number()])
    .transform((v) => تحليل_مبلغ(v))
    .refine((v) => v !== null, { message: "رصيد غير صالح" }),
  ملاحظة: z.string().trim().max(200, "الملاحظة طويلة جداً").optional().nullable(),
});
