import { z } from "zod";
import { تحليل_مبلغ } from "@/lib/money";

/** مبلغ موجب إجباري — يقبل "50,000" أو "50000.5" أو أرقاماً عربية */
const مبلغ_موجب = z.union([z.string(), z.number()]).transform((v, ctx) => {
  const م = تحليل_مبلغ(v);
  if (م === null || !(Number(م) > 0)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "المبلغ لازم يكون أكبر من صفر" });
    return z.NEVER;
  }
  return م;
});

const تاريخ_يوم = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "اختر تاريخ الموعد");

/** موعد تحصيل دفعة من عميل (تذكير — بلا أثر محاسبي) */
export const مخطط_موعد_تحصيل = z.object({
  معرف_العميل: z.number({ invalid_type_error: "اختر العميل", required_error: "اختر العميل" }).int().positive("اختر العميل"),
  المبلغ: مبلغ_موجب,
  تاريخ_الاستحقاق: تاريخ_يوم,
  ملاحظات: z.string().trim().max(500, "الملاحظات طويلة جداً").optional().nullable(),
});

export type مدخلات_موعد_تحصيل = z.input<typeof مخطط_موعد_تحصيل>;

export const مخطط_تأجيل_موعد = z.object({
  تاريخ_الاستحقاق: تاريخ_يوم,
});
