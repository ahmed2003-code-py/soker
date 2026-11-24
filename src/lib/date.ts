import { parse, isValid, startOfMonth, endOfMonth } from "date-fns";

const TZ = "Africa/Cairo";

const منسّق_القاهرة = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

/**
 * استخرج مكوّنات التاريخ والوقت بتوقيت القاهرة الفعلي.
 * مصر رجعت للتوقيت الصيفي من 2023: UTC+3 صيفاً و UTC+2 شتاءً — فلا نثبّت الإزاحة أبداً،
 * بل نعتمد على قاعدة المناطق الزمنية (Intl) لكل لحظة.
 */
function أجزاء_قاهرة(د: Date) {
  const parts = منسّق_القاهرة.formatToParts(د);
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return {
    year: parseInt(g("year")),
    month: parseInt(g("month")) - 1,
    day: parseInt(g("day")),
    hour: parseInt(g("hour")) % 24,
    minute: parseInt(g("minute")),
    second: parseInt(g("second")),
  };
}

/** إزاحة القاهرة عن UTC (بالمللي ثانية) عند لحظة معيّنة */
function إزاحة_القاهرة(لحظة: number): number {
  const ج = أجزاء_قاهرة(new Date(لحظة));
  const كأنها_UTC = Date.UTC(ج.year, ج.month, ج.day, ج.hour, ج.minute, ج.second);
  return كأنها_UTC - (لحظة - (((لحظة % 1000) + 1000) % 1000));
}

/** حوّل وقتاً «على ساعة القاهرة» (سنة/شهر 0-11/يوم/ساعة/دقيقة…) إلى لحظة Date صحيحة */
export function من_توقيت_القاهرة(
  سنة: number, شهر: number, يوم: number, ساعة = 0, دقيقة = 0, ثانية = 0, مللي = 0
): Date {
  const تقدير = Date.UTC(سنة, شهر, يوم, ساعة, دقيقة, ثانية, مللي);
  const إ1 = إزاحة_القاهرة(تقدير - 2 * 3600_000);
  let ن = تقدير - إ1;
  const إ2 = إزاحة_القاهرة(ن);
  if (إ2 !== إ1) ن = تقدير - إ2;
  return new Date(ن);
}

/**
 * التواريخ المختارة من التقويم ("yyyy-MM-dd") تصل للسيرفر كمنتصف ليل UTC لنفس اليوم.
 * نُلصق بها ساعة القاهرة الحالية مع الإبقاء على اليوم الذي اختاره المستخدم، فتُخزَّن لحظة حقيقية
 * (نفس منطق الخزنة) ويظهر اليوم والوقت صحيحَين حتى للحركات المسجّلة بعد منتصف الليل.
 * أي تاريخ يحمل وقتاً فعلياً يُرجَع كما هو.
 */
export function ألصق_الوقت_الحالي(التاريخ: Date): Date {
  if (التاريخ.getUTCHours() !== 0 || التاريخ.getUTCMinutes() !== 0 || التاريخ.getUTCSeconds() !== 0 || التاريخ.getUTCMilliseconds() !== 0) {
    return التاريخ;
  }
  const الآن = new Date();
  const ج = أجزاء_قاهرة(الآن);
  return من_توقيت_القاهرة(
    التاريخ.getUTCFullYear(), التاريخ.getUTCMonth(), التاريخ.getUTCDate(),
    ج.hour, ج.minute, ج.second, الآن.getMilliseconds()
  );
}

/** اليوم بتوقيت القاهرة بصيغة yyyy-MM-dd */
export function مفتاح_اليوم(التاريخ: Date | string = new Date()): string {
  const د = typeof التاريخ === "string" ? new Date(التاريخ) : التاريخ;
  const { year, month, day } = أجزاء_قاهرة(د);
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** عرض التاريخ بنمط dd/mm/yyyy بتوقيت القاهرة */
export function تنسيق_تاريخ(التاريخ: Date | string | null | undefined): string {
  if (!التاريخ) return "";
  const د = typeof التاريخ === "string" ? new Date(التاريخ) : التاريخ;
  if (!isValid(د)) return "";
  const { day, month, year } = أجزاء_قاهرة(د);
  return `${String(day).padStart(2, "0")}/${String(month + 1).padStart(2, "0")}/${year}`;
}

/** عرض التاريخ والوقت dd/mm/yyyy HH:mm بتوقيت القاهرة */
export function تنسيق_تاريخ_ووقت(التاريخ: Date | string | null | undefined): string {
  if (!التاريخ) return "";
  const د = typeof التاريخ === "string" ? new Date(التاريخ) : التاريخ;
  if (!isValid(د)) return "";
  const { day, month, year, hour, minute } = أجزاء_قاهرة(د);
  return `${String(day).padStart(2, "0")}/${String(month + 1).padStart(2, "0")}/${year} ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** الوقت فقط HH:mm بتوقيت القاهرة (لتعبئة input[type=time] أو العرض الصغير تحت التاريخ) */
export function وقت_فقط(التاريخ: Date | string | null | undefined): string {
  if (!التاريخ) return "";
  const د = typeof التاريخ === "string" ? new Date(التاريخ) : التاريخ;
  if (!isValid(د)) return "";
  const { hour, minute } = أجزاء_قاهرة(د);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** دمج تاريخ "yyyy-MM-dd" ووقت "HH:mm" (على ساعة القاهرة — تراعي التوقيت الصيفي/الشتوي) في Date صحيح */
export function دمج_تاريخ_ووقت(تاريخ: string, وقت: string): Date | null {
  const ت = /^(\d{4})-(\d{2})-(\d{2})$/.exec(تاريخ ?? "");
  if (!ت) return null;
  const و = /^(\d{2}):(\d{2})$/.exec(وقت ?? "");
  const د = من_توقيت_القاهرة(+ت[1], +ت[2] - 1, +ت[3], و ? +و[1] : 0, و ? +و[2] : 0);
  return isValid(د) ? د : null;
}

/** اسم الشهر بالعربية + السنة بتوقيت القاهرة */
const أشهر_عربية = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];
export function اسم_الشهر(التاريخ: Date | string): string {
  const د = typeof التاريخ === "string" ? new Date(التاريخ) : التاريخ;
  if (!isValid(د)) return "";
  const { month, year } = أجزاء_قاهرة(د);
  return `${أشهر_عربية[month]} ${year}`;
}

/** مفتاح شهر للتجميع: yyyy-MM بتوقيت القاهرة */
export function مفتاح_الشهر(التاريخ: Date | string): string {
  const د = typeof التاريخ === "string" ? new Date(التاريخ) : التاريخ;
  const { year, month } = أجزاء_قاهرة(د);
  return `${year}-${String(month + 1).padStart(2, "0")}`;
}

/**
 * قبول dd/mm/yyyy أو yyyy-MM-dd وإرجاع Date أو null.
 * التاريخ بلا وقت يُرجَع كمنتصف ليل UTC لنفس اليوم (مستقل عن منطقة السيرفر) — والوقت يُلصق لاحقاً
 * عند الحاجة عبر ألصق_الوقت_الحالي. النص الكامل بوقت وإزاحة (ISO) يُحلَّل كما هو.
 */
export function تحليل_تاريخ(الإدخال: string | null | undefined): Date | null {
  if (!الإدخال) return null;
  const نص = الإدخال.trim();
  for (const نمط of ["yyyy-MM-dd", "dd/MM/yyyy", "d/M/yyyy", "yyyy/MM/dd"]) {
    const د = parse(نص, نمط, new Date());
    if (isValid(د)) return new Date(Date.UTC(د.getFullYear(), د.getMonth(), د.getDate()));
  }
  const احتياطي = new Date(نص);
  return isValid(احتياطي) ? احتياطي : null;
}

/** اليوم الحالي (بتوقيت القاهرة) كمنتصف ليل UTC لنفس اليوم — نفس تمثيل تواريخ التقويم المخزّنة */
export function اليوم(): Date {
  const { year, month, day } = أجزاء_قاهرة(new Date());
  return new Date(Date.UTC(year, month, day));
}

export { startOfMonth as بداية_الشهر, endOfMonth as نهاية_الشهر };
