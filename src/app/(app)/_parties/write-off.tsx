"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Eraser, AlertTriangle } from "lucide-react";
import { الزر } from "@/components/ui/button";
import { الحقل } from "@/components/ui/input";
import { العنوان } from "@/components/ui/label";
import { الحوار, محتوى_الحوار, رأس_الحوار, عنوان_الحوار, تذييل_الحوار } from "@/components/ui/dialog";
import { نص_مبلغ } from "@/components/money-text";
import { useإشعار } from "@/components/ui/toast";
import { صفّر_الحساب } from "./actions";

/** فوق المبلغ ده بنطلب تأكيد إضافي (التصفير معمول للبواقي الصغيرة) */
const حد_المبلغ_الكبير = 1000;

/**
 * زر «تصفير الحساب»: يشيل الرصيد المتبقّي (مثلاً 120 جنيه) بقيد تسوية بلا خزنة،
 * فيبقى الحساب صفر والفواتير الجديدة تبدأ من غير البواقي القديمة.
 */
export function زر_تصفير_الحساب({
  الطرف,
  الرصيد,
  فواتير_غير_مسعّرة = 0,
  دفعات_معلّقة = 0,
}: {
  الطرف: { id: number; الاسم: string; النوع: "CUSTOMER" | "SUPPLIER" };
  /** الرصيد الحالي بالدقة الكاملة (نص) — يُرسَل للخادم للتأكد إنه ماتغيّرش */
  الرصيد: string;
  فواتير_غير_مسعّرة?: number;
  دفعات_معلّقة?: number;
}) {
  const router = useRouter();
  const إشعار = useإشعار();
  const [مفتوح, تعيين_مفتوح] = React.useState(false);
  const [ملاحظة, تعيين_ملاحظة] = React.useState("");
  const [تأكيد_كبير, تعيين_تأكيد_كبير] = React.useState(false);
  const [جارٍ, تعيين_جارٍ] = React.useState(false);

  const رصيد = Number(الرصيد);
  if (!Number.isFinite(رصيد) || رصيد === 0) return null;
  const المبلغ = Math.abs(رصيد);
  const عميل = الطرف.النوع === "CUSTOMER";
  const كبير = المبلغ > حد_المبلغ_الكبير;

  // وصف الرصيد الحالي واتجاه قيد التسوية (نفس منطق الخادم)
  const وصف_الرصيد = عميل
    ? رصيد > 0 ? "مديونية على العميل" : "للعميل عندنا (دفعة مقدمة)"
    : رصيد > 0 ? "مستحق للمورد" : "للمورد علينا (دفعة مقدمة لنا)";
  const في_المدين = عميل ? رصيد < 0 : رصيد > 0;

  async function نفّذ() {
    if (كبير && !تأكيد_كبير) return إشعار.خطأ("أكّد إن المبلغ صحيح الأول");
    تعيين_جارٍ(true);
    const r = await صفّر_الحساب({ معرف_الطرف: الطرف.id, الرصيد_المتوقع: الرصيد, ملاحظة: ملاحظة.trim() || null });
    تعيين_جارٍ(false);
    if (!r.نجاح) return إشعار.خطأ(r.رسالة);
    إشعار.نجاح(r.رسالة!);
    تعيين_مفتوح(false);
    router.refresh();
  }

  return (
    <>
      <الزر
        variant="outline"
        size="sm"
        onClick={() => {
          تعيين_ملاحظة("");
          تعيين_تأكيد_كبير(false);
          تعيين_مفتوح(true);
        }}
        title="شيل الرصيد المتبقّي (مبلغ صغير) ونهّي الحساب على صفر"
      >
        <Eraser className="size-4" />
        تصفير الحساب
      </الزر>

      {مفتوح && (
        <الحوار open onOpenChange={(o) => !o && !جارٍ && تعيين_مفتوح(false)}>
          <محتوى_الحوار className="max-w-md">
            <رأس_الحوار>
              <عنوان_الحوار>تصفير حساب {الطرف.الاسم}</عنوان_الحوار>
            </رأس_الحوار>

            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between rounded-xl border border-border bg-appgray p-3">
                <span className="text-muted-foreground">{وصف_الرصيد}</span>
                <span className="text-lg font-semibold">
                  <نص_مبلغ القيمة={المبلغ} النوع={رصيد > 0 ? "مصروف" : "محايد"} />
                </span>
              </div>

              <p className="leading-6 text-muted-foreground">
                هيتسجّل قيد <span className="font-medium text-foreground">«تصفير الحساب»</span> بمبلغ{" "}
                <نص_مبلغ القيمة={المبلغ} /> في خانة{" "}
                <span className="font-medium text-foreground">{في_المدين ? "المدين" : "الدائن"}</span>{" "}
                فيبقى الرصيد <span className="font-semibold text-foreground">صفر</span>، والفواتير الجديدة
                تبدأ من غير المبلغ ده. <span className="font-medium text-foreground">الخزنة مش هتتأثر.</span>
                {" "}لو اتعمل بالغلط امسح القيد من كشف الحساب والرصيد يرجع زي ما كان.
              </p>

              {فواتير_غير_مسعّرة > 0 && (
                <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[13px] text-amber-900">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  عند العميل {فواتير_غير_مسعّرة} فاتورة غير مسعّرة — لما تتسعّر قيمتها هتتضاف على الحساب بعد التصفير.
                </p>
              )}
              {دفعات_معلّقة > 0 && (
                <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[13px] text-amber-900">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  فيه {دفعات_معلّقة} دفعة معلّقة لسه ماتحسبتش — لما تتأكد هتأثر على الحساب بعد التصفير.
                </p>
              )}

              <div className="space-y-1.5">
                <العنوان>ملاحظة (اختياري)</العنوان>
                <الحقل
                  value={ملاحظة}
                  onChange={(e) => تعيين_ملاحظة(e.target.value)}
                  placeholder="مثلاً: باقي فكّة — الشغل خلص"
                  maxLength={200}
                />
              </div>

              {كبير && (
                <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-danger/40 bg-danger/5 p-2.5 text-[13px] text-danger">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 accent-current"
                    checked={تأكيد_كبير}
                    onChange={(e) => تعيين_تأكيد_كبير(e.target.checked)}
                  />
                  المبلغ أكبر من {حد_المبلغ_الكبير.toLocaleString("en-US")} جنيه — متأكد إنك عايز تشيله من الحساب؟
                </label>
              )}
            </div>

            <تذييل_الحوار>
              <الزر variant="outline" onClick={() => تعيين_مفتوح(false)} disabled={جارٍ}>
                إلغاء
              </الزر>
              <الزر variant="danger" onClick={نفّذ} disabled={جارٍ || (كبير && !تأكيد_كبير)}>
                <Eraser className="size-4" />
                {جارٍ ? "جارٍ التصفير…" : "صفّر الحساب"}
              </الزر>
            </تذييل_الحوار>
          </محتوى_الحوار>
        </الحوار>
      )}
    </>
  );
}
