import { createHmac, timingSafeEqual } from "crypto";

/**
 * رابط «بالأوزان فقط» (للسواق) — رمز موقّع منفصل عن رمز المشاركة العادي،
 * فلا يمكن الوصول منه لنسخة الأسعار بمجرد تعديل الرابط.
 * الشكل: w-<معرف الفاتورة>-<توقيع HMAC>
 */
const بادئة_الأوزان = "w-";

function سر_التوقيع(): string {
  const سر = process.env.NEXTAUTH_SECRET;
  if (!سر) throw new Error("NEXTAUTH_SECRET غير مضبوط");
  return سر;
}

function توقيع(معرف: number): string {
  return createHmac("sha256", سر_التوقيع())
    .update(`invoice-weights:${معرف}`)
    .digest("base64url")
    .slice(0, 24);
}

export function رمز_مشاركة_الأوزان(معرف_الفاتورة: number): string {
  return `${بادئة_الأوزان}${معرف_الفاتورة}-${توقيع(معرف_الفاتورة)}`;
}

/** يرجع معرف الفاتورة لو الرمز رمز أوزان صحيح، وإلا null */
export function تحقق_رمز_الأوزان(رمز: string): number | null {
  const مطابقة = /^w-(\d+)-([A-Za-z0-9_-]{24})$/.exec(رمز);
  if (!مطابقة) return null;
  const معرف = Number(مطابقة[1]);
  if (!Number.isSafeInteger(معرف)) return null;
  const متوقع = Buffer.from(توقيع(معرف));
  const فعلي = Buffer.from(مطابقة[2]);
  if (متوقع.length !== فعلي.length || !timingSafeEqual(متوقع, فعلي)) return null;
  return معرف;
}

export function هو_رمز_أوزان(رمز: string): boolean {
  return رمز.startsWith(بادئة_الأوزان);
}
