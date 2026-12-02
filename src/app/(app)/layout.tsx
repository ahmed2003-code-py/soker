import { redirect } from "next/navigation";
import { المستخدم_الحالي } from "@/lib/session";
import { هيكل_التطبيق } from "@/components/shell/app-shell";
import { انتقال_الصفحة } from "@/components/motion/page-transition";
import { المخزن_مفعّل } from "@/lib/flags";
import { اجلب_المواعيد_المستحقة } from "@/lib/payment-reminders";
import { احتسب_الدفعات_المستحقة } from "@/lib/pending-payments";

export default async function تخطيط_التطبيق({
  children,
}: {
  children: React.ReactNode;
}) {
  const م = await المستخدم_الحالي();
  if (!م) redirect("/login");
  if (م.mustChangePassword) redirect("/change-password");
  // احتساب دفعات الموردين المعلّقة التي حلّ موعدها (استعلام مفهرس — فوري لو لا شيء مستحق)
  await احتسب_الدفعات_المستحقة();
  const [مخزن, تنبيهات_التحصيل] = await Promise.all([المخزن_مفعّل(), اجلب_المواعيد_المستحقة()]);

  return (
    <هيكل_التطبيق المستخدم={{ name: م.name, role: م.role }} مخزن_مفعّل={مخزن} تنبيهات_التحصيل={تنبيهات_التحصيل}>
      <انتقال_الصفحة>{children}</انتقال_الصفحة>
    </هيكل_التطبيق>
  );
}
