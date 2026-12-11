# مسرد المصطلحات (Glossary) — Soker ERP

> القاعدة: **مفهوم → معرّف Prisma (إنجليزي) → اسم قاعدة البيانات (إنجليزي) → المعرّف العربي في الكود**
>
> ⚠️ **ملاحظة فنية مهمة:** لغة مخطط Prisma (PSL) تقبل معرّفات ASCII فقط، فلا يمكن أن تكون أسماء النماذج/الحقول/الـ enum بالعربية.
> لذلك: نماذج وحقول Prisma بالإنجليزية + `@map`/`@@map` لأسماء قاعدة بيانات إنجليزية (snake_case)،
> وكل ما تبقّى عربي: المتغيرات، الدوال، الأنواع/نماذج العرض (view-models)، مفاتيح Zod للنماذج، تسميات العرض، والـ JSON على السلك (Arabic-keyed) عبر دوال تحويل (mappers).

## النماذج (Models)

| المفهوم | نموذج Prisma | جدول DB | نوع/نموذج عرض عربي |
|---|---|---|---|
| المستخدم | `User` | `users` | `مستخدم` |
| الطرف (عميل/مورد) | `Party` | `parties` | `طرف` |
| الفاتورة | `Invoice` | `invoices` | `فاتورة` |
| بند الفاتورة | `InvoiceLine` | `invoice_lines` | `بند_فاتورة` |
| المصروف الإضافي على الفاتورة | `InvoiceExpense` | `invoice_expenses` | `مصروف_إضافي` |
| حركة الحساب (دفتر الأستاذ) | `LedgerEntry` | `ledger_entries` | `حركة_حساب` |
| حساب الخزنة | `TreasuryAccount` | `treasury_accounts` | `حساب_خزنة` |
| حركة الخزنة | `TreasuryTxn` | `treasury_txns` | `حركة_خزنة` |
| الشيك | `Cheque` | `cheques` | `شيك` |
| سجل العمليات | `ActivityLog` | `activity_log` | `عملية_مسجلة` |
| الإعدادات | `Setting` | `settings` | `إعداد` |

## الحقول الشائعة (المساءلة / الطوابع)

| المفهوم | حقل Prisma | عمود DB | عربي |
|---|---|---|---|
| أنشئ بواسطة | `createdById` / `createdBy` | `created_by_id` | `أنشئ_بواسطة` |
| عُدّل بواسطة | `updatedById` / `updatedBy` | `updated_by_id` | `عُدّل_بواسطة` |
| تاريخ الإنشاء | `createdAt` | `created_at` | `تاريخ_الإنشاء` |
| تاريخ التعديل | `updatedAt` | `updated_at` | `تاريخ_التعديل` |

## الحقول حسب النموذج

### Party (الطرف)
| Prisma | DB | عربي |
|---|---|---|
| `name` | `name` | `الاسم` |
| `phone` | `phone` | `الهاتف` |
| `address` | `address` | `العنوان` |
| `type` | `type` | `النوع` (عميل/مورد) |
| `creditLimit` | `credit_limit` | `حد_الائتمان` |
| `balance` | `balance` | `الرصيد` |
| `notes` | `notes` | `ملاحظات` |
| `active` | `active` | `نشط` |

### Invoice / InvoiceLine (الفاتورة وبنودها)
| Prisma | DB | عربي |
|---|---|---|
| `number` | `number` | `الرقم` |
| `customerId` | `customer_id` | `العميل` |
| `date` | `date` | `التاريخ` |
| `totalQty` | `total_qty` | `إجمالي_الكمية` |
| `totalWeight` | `total_weight` | `إجمالي_الوزن` |
| `totalAmount` | `total_amount` | `الإجمالي_النهائي` (= `الإجمالي_المالي` صافي البنود + `إجمالي_المصروفات`) |
| `expensesTotal` | `expenses_total` | `إجمالي_المصروفات` |
| `paymentTracked` | `payment_tracked` | `متابَعة_التحصيل` (فواتير الزائر الجديدة فقط) |
| `settledAt` / `settledById` | `settled_at` / `settled_by_id` | `أُنهيت` / `أنهاها` (تحصيل وإنهاء) |
| `writeOffAmount` | `write_off_amount` | `المسامح` (لا يدخل الخزنة) |
| `color` | `color` | `اللون` |
| `qty` | `qty` | `الكمية` |
| `weight` | `weight` | `الوزن` |
| `category` | `category` | `التصنيف` |
| `price` | `price` | `السعر` |

### LedgerEntry (حركة الحساب)
| Prisma | DB | عربي |
|---|---|---|
| `partyId` | `party_id` | `الطرف` |
| `date` | `date` | `التاريخ` |
| `docNumber` | `doc_number` | `رقم_المستند` |
| `description` | `description` | `البيان` |
| `category` | `category` | `التصنيف` |
| `qty` | `qty` | `الكمية` |
| `price` | `price` | `السعر` |
| `debit` | `debit` | `مدين` |
| `credit` | `credit` | `دائن` |
| `balanceAfter` | `balance_after` | `الرصيد_بعد_الحركة` |
| `invoiceId` | `invoice_id` | `الفاتورة` |
| `treasuryTxnId` | `treasury_txn_id` | `حركة_الخزنة` |
| `pending` | `pending` | `معلّق` — دفعة خرجت من الخزنة ولم تُحتسب على الطرف بعد |
| `pendingDebit` / `pendingCredit` | `pending_debit` / `pending_credit` | مبلغ الدفعة المعلّقة (مدين/دائن = 0 أثناء التعليق) |
| `postOn` | `post_on` | `موعد_الاحتساب` — null = حتى التأكيد اليدوي |
| `confirmedAt` / `confirmedById` | `confirmed_at` / `confirmed_by_id` | `تاريخ_الاحتساب` / `احتسب_بواسطة` |

> **وضع_الاحتساب** (`الآن` / `معلّق` / `في_تاريخ`): متى تُحتسب الدفعة على حساب الطرف (صرف للمورد أو تحصيل من العميل). الخزنة تتخصم فوراً دائماً؛
> المعلّقة لا تدخل الرصيد ولا المجاميع، وعند الاحتساب يصبح تاريخ القيد = يوم الاحتساب. الدالة `احتسب_الدفعات_المستحقة`
> تحتسب ما حلّ موعده عند فتح الصفحات. التعديل (عكس ثم إعادة تطبيق) يحفظ حالة التعليق.
>
> **يقبل_التعليق(نوع_الطرف، الاتجاه)**: التعليق للـ«دفعة» بس — تحصيل من عميل (دائن) أو صرف لمورد (مدين)، بخزنة
> (عادية/موزّعة) أو بشيك (استلام من عميل، تظهير لمورد، شيك صادر لمورد). ارتداد/إلغاء الشيك المعلّق يشيل قيده بلا أثر.
> **معرفات_القيود** (`مخطط_تغيير_الاحتساب`) / **معرفات_المجموعة** (صف الشيكات المجمّع): قيود تتعلّق/تتحسب سوا.

### TreasuryAccount / TreasuryTxn (الخزنة)
| Prisma | DB | عربي |
|---|---|---|
| `type` (enum) | `type` | `النوع` (إنستا_باي/نقدي/بنك/فودافون_كاش) |
| `balance` | `balance` | `الرصيد` |
| `minThreshold` | `min_threshold` | `الحد_الأدنى` |
| `kind` (enum إيراد/مصروف) | `kind` | `النوع` |
| `amount` | `amount` | `المبلغ` |
| `accountId` | `account_id` | `الحساب` |
| `method` | `method` | `طريقة_الدفع` |

### Cheque (الشيك)
| Prisma | DB | عربي |
|---|---|---|
| `drawerName` | `drawer_name` | `اسم_المدين` |
| `amount` | `amount` | `المبلغ` |
| `beneficiary` | `beneficiary` | `المستفيد` |
| `transferredFrom` | `transferred_from` | `محول_من` |
| `bankName` | `bank_name` | `اسم_البنك` |
| `dueDate` | `due_date` | `تاريخ_الاستحقاق` |
| `chequeNumber` | `cheque_number` | `رقم_الشيك` |
| `status` (enum) | `status` | `الحالة` (منتظر/محصّل/مرتجع) |
| `imageData` | `image_data` | `صورة_الشيك` |
| `ocrText` | `ocr_text` | `نص_OCR` |

### InvoiceExpense (المصروف الإضافي)
| Prisma | DB | عربي |
|---|---|---|
| `invoiceId` | `invoice_id` | `الفاتورة` |
| `description` | `description` | `البيان` |
| `amount` | `amount` | `المبلغ` (> 0، قيد CHECK) |

### مفاهيم مشتقة (لا تُخزَّن)
| المفهوم | عربي | التعريف |
|---|---|---|
| فاتورة زائر | `فاتورة_زائر` | بيع بلا حساب (`customerId = null`، `SALE`، غير مباشرة) |
| المحصّل على الفاتورة | `المحصّل_على_الفاتورة` | Σ إيراد − Σ مصروف من حركات الخزنة الحيّة المربوطة بـ `invoiceId` |
| حالة الدفع | `حالة_دفع` | للزائر فقط: `مدفوعة` / `جزئية` / `معلّقة` (المتبقي = الإجمالي − المحصّل) |
| تحصيل فاتورة معلّقة | `حصّل_فاتورة_معلقة` | تحصيل المتبقي بالكامل لاحقاً (وسيلة أو موزّع حتى 4) بقفل صف الفاتورة |
| تصفير الحساب | `صفّر_الحساب` / `تصفير` (`writeOff`) | قيد تسوية بنفس قيمة الرصيد في الاتجاه العكسي فيبقى الرصيد صفر — بلا خزنة، وحذفه يرجّع الرصيد |
| فاتورة مباشرة جزئية | `جزئية` | فاتورة المورد بالبضاعة كلها، وفاتورة العميل بنصيبه (`كمية_العميل` / `وزن_العميل`) |
| المتبقّي عندنا | `المتبقّي` (`keptQty` / `keptWeight`) | على بنود فاتورة المورد = البند − نصيب العميل؛ يدخل المخزن كوارد لو المخزن مفعّل |

## القيم الثابتة (Enums) — مفتاح ASCII ↔ تسمية عربية

| Enum | قيمة Prisma | تسمية عربية |
|---|---|---|
| Role | `ADMIN` / `ACCOUNTANT` / `READONLY` | مدير / محاسب / قراءة_فقط |
| PartyType | `CUSTOMER` / `SUPPLIER` | عميل / مورد |
| TreasuryAccountType | `INSTAPAY` / `CASH` / `BANK` / `VODAFONE` | إنستا باي / نقدي / بنك / فودافون كاش |
| TxnKind | `INCOME` / `EXPENSE` | إيراد / مصروف |
| ChequeStatus | `PENDING` / `COLLECTED` / `BOUNCED` | منتظر / محصّل / مرتجع |
| ActivityAction | `CREATE` / `UPDATE` / `DELETE` | إضافة / تعديل / حذف |

> تُخزَّن مفاتيح ASCII في القاعدة وتُعرض التسميات العربية في الواجهة عبر خرائط في `src/lib/enums.ts`.
