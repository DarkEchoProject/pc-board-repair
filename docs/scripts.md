# دليل السكربتات

## خريطة المشروع

| المكوّن | الوظيفة والاعتماديات |
|---|---|
| `public/` | صفحات HTML وCSS وسكربتات المتصفح. تستخدم واجهات BoardView وBIOS والسوق وغرفة الصيانة والإدارة أصول الموقع ومسارات API الحالية. يحوي `public/board-catalog.js` منطق الكتالوج المشترك الذي يعيد Worker تصديره من `src/board-catalog.js`. |
| `public/data/` و`public/downloads/` | الكتالوجات وملخص الرئيسية وأصول التنزيل المحلية. تُراجع تغييراتها منفصلة عن صيانة البنية. ملفات الأرشيف الخارجية لها إجراءات صيانة مستقلة. |
| `src/header-entry.js → seo-entry.js → entry.js → app.js → index.js` | طبقات Worker بالترتيب من نقطة الدخول في Wrangler. تتولى التحويلات وإضافات الرأس، ثم SEO، ثم الترويسات وعرض BoardView والتنزيل المحمي، ثم الجلسات وOAuth والإدارة وتوجيه السوق، ثم التوجيه الأساسي والغرفة والعدادات. يرتبط `market.js` بالسوق و`site-stats.js` بالعدادات و`backup.js` بالتصدير. |
| `scripts/` | أدوات Node لبناء Sitemap وفهرس الشركات وملخص الرئيسية. يستخدم المولدان `build-io.mjs` للتحقق والكتابة عند اختلاف المحتوى، ويستورد Worker فهرس الشركات من `.wrangler/pcbr-company-index.js` المولّد. ينفذ `site-seo.ps1` الفحص المشترك، وتدقق أداة Python الكتالوجات محليًا. |
| سكربتات الجذر | نقاط الدخول الحالية لـPowerShell وCMD، وتشمل الفحص والبناء والنشر وأدوات معالجة الأرشيفات. غلاف CMD قد يستدعي خطوة كتابة أو نشر بعد السكربت الأول. |
| `tests/` و`docs/` | اختبارات Node وPython، وأدلة السوق والإدارة والتشغيل والاستعادة. تحفظ نسخ الملفات وتقارير الصيانة خارج Git في مجلد النسخ المعتمد. |

## الفحص والنشر
- `SEO-CHECK.ps1`: يفحص Sitemap ودليل BoardView بالقراءة فقط. استخدم `-Rebuild` فقط عندما تقصد تحديث المخرجات.
- `BUILD-SITEMAP.ps1`: غلاف PowerShell لبناء Sitemap وملخص الصفحة الرئيسية.
- `PREDEPLOY-CHECK.ps1`: يفحص الملفات والكتالوجات وصياغة JavaScript والاختبارات بالقراءة فقط افتراضيًا. خيار `-Rebuild` يستدعي مولّد Sitemap صراحةً.
- `DEPLOY-SITE.cmd`: مسار يدوي معتمد يسبق النشر فيه فحص Wrangler dry-run وتأكيد `DEPLOY`. بعد النجاح يتحقق السكربت من حمولة IndexNow محليًا عبر `-DryRun`.
- `SUBMIT-INDEXNOW.ps1`: يتحقق محليًا افتراضيًا. يتطلب الإرسال الفعلي اعتمادًا مستقلًا.
- بعد الدمج المعتمد، راقب Workers Builds وتحقق من ربط النشر بالالتزام. يُستخدم المسار اليدوي فقط إذا اعتُمد بدلًا من النشر التلقائي.

## بيئة البناء

- شغّل اختبارات المشروع باستخدام Node.js 24 وWindows PowerShell. يعتمد اختبار استعادة الجلسات على SQLite المضمّن في Node.js. تستخدم أداة تدقيق الكتالوج المنفصلة Python 3.12 و7-Zip عند تشغيلها.
- يشغّل Cloudflare أمرَي توليد فهارس الشركات وSitemap بالتتابع وفق إعداد build في wrangler.toml. يستخدم DEPLOY-SITE.cmd الإصدار المثبّت Wrangler 4.163.0 في النشر اليدوي.
- يحتاج المولّدان إلى الكتالوجات الثلاثة غير الفارغة في public/data، ويتوقفان عند فقدها أو تعذر قراءتها. يحسبان جذر المستودع من موقع السكربت، وتحافظ فحوص PowerShell على مجلد الطرفية بعد انتهائها.

من جذر المستودع شغّل الأوامر التالية. من مجلد آخر، مرّر المسار المطلق للسكربت أو لمجلد `tests`.

```powershell
& .\SEO-CHECK.ps1
& .\PREDEPLOY-CHECK.ps1
python -B -m unittest discover -s tests -p test_catalog_integrity.py
```

لتوليد المخرجات في نسخة عمل معزولة، شغّل `node scripts/build-company-index.mjs` ثم `node scripts/build-sitemap.mjs`، وراجع الفرق قبل اعتماد أي مخرج. يتطلب تحديث المخرجات المتتبعة قصدًا صريحًا، ويمكن تشغيل `BUILD-SITEMAP.ps1` لإعادة توليد Sitemap والملخص.

## الاستيراد والرفع والاسترجاع — أدوات صيانة مشروطة
هذه أدوات تشغيل يدوي محفوظة، لا تشارك في تحميل الموقع أثناء التصفح. لا تُشغّل كجزء من الاختبارات.
- `ADD-BOARD.cmd` / `add-board.ps1`: إضافة BoardView يدويًا.
- `IMPORT-CLEANED-BOARDS.cmd` / `import-cleaned-boards.ps1`: استيراد V2، ثم إعادة تصنيف الشركات. يمكن أن يدفع الاستيراد إلى main.
- `import-cleaned-boards-v3.ps1`: استرجاع استيراد V2 المتوقف؛ ليس اسمًا بديلًا لنفس السكربت.
- `UPLOAD-CLEANED-250MB-FIXED.cmd` يستدعي `PREPARE-CLEANED-RELEASE.ps1` لتحضير دفعة؛ لا يعادل `UPLOAD-CLEANED-250MB.cmd` الذي يستدعي أداة الرفع.
- `AUDIT-CLEANED-BOARDS.*` و`FIX-BOARDVIEW-VERIFICATION.*`: تدقيق/إصلاح بيانات التحقق.
- `RECOVER-BOARDVIEW-UPLOADS.*` و`UPLOAD-FINAL-BOARDVIEW.*`: استرجاع ورفع دفعات.
- `PUBLISH-RELEASE-BOARDS.*` و`PUBLISH-RECOVERY-BOARDS.*` و`PUBLISH-FINAL-BOARDVIEW.*`: تحديث الفهرس؛ أغلفة CMD تستدعي النشر بعده.
- `REBUILD-BOARD-INDEX.ps1` و`RECLASSIFY-BOARD-BRANDS.ps1` وأغلفة RUN: كتابة/إعادة تصنيف بيانات BoardView.
- `DOWNLOAD-OPENBOARDVIEW.cmd`: أداة تنزيل برنامج القراءة.

## BIOS
`DOWNLOAD-BIOS-TELEGRAM.cmd` و`DOWNLOAD-BIOS-TELEGRAM.py` محفوظان دون تعديل. أدوات التنظيف والرفع المحلية وملفات الحالة الموجودة خارج Git ليست جزءًا من هذا التدقيق؛ لا نحذفها ولا نوقفها.

## تحديث المكتبة والنسخ الاحتياطية

1. ابدأ بتدقيق محلي للملفات المتاحة. طابق الموديل واللوحة والإصدار والمسار والمصدر، وافحص سلامة الأرشيف وبصمته. أسماء الملفات المتشابهة تحتاج دليلًا إضافيًا.
2. اعزل التغيير المقترح في BoardView أو BIOS، واحصر أثره على عدد السجلات والمعرفات والترتيب وروابط التنزيل وSitemap والمخرجات المشتقة. اعرض الفرق على المدير قبل تحديث البيانات المنشورة أو تشغيل أدوات الاستيراد أو الرفع.
3. انسخ الملفات المتغيرة خارج المستودع مع حفظ مسارها النسبي، وطابق SHA-256 قبل التعديل. احفظ التقرير ومرجع الالتزام مع النسخ. لاستعادة التخزين أو التراجع مع الحفاظ على إبطال الجلسات، اتبع [دليل الاستعادة](maintenance/PHASE-3-RECOVERY.md). تنفيذ الاستعادة أو تغيير الموارد يتطلب اعتمادًا منفصلًا.

## المخاطر الأمنية المفتوحة

- `AUD-09` · ما زالت بعض الصفحات تعتمد على `unsafe-inline`. يسبق الفرض التدريجي اختبار Report-Only في معاينة مستقلة.
- `AUD-15` · جرد الأدوات الخارجية التي تستخدم `Bearer` أو `X-Admin-Token` غير مكتمل. تقييد الدعم يحتاج إثبات التوافق واعتمادًا منفصلًا.
- أذونات رموز Cloudflare وموارد المعاينة السابقة تحتاج تحققًا مستقلًا. أعادت واجهات جرد الرموز `403` في المرحلة السابعة.
- تحقق OAuth المستضاف الناجح مؤجل لغياب الاعتمادات الاصطناعية المعزولة. اجتازت الاستجابات الاصطناعية الاختبار المحلي وتحقق تنقيح السجلات من طلب معاينة وطلب إنتاج اصطناعي.

## قرار التنظيف
لم تُحذف أدوات الاسترجاع أو الاستيراد لأن عدم وجود استدعاء آلي لا يثبت عدم الاستخدام اليدوي. لا تُنقل أو تُحذف من جهاز العمل حتى تأكيد المالك. لا تتضمن هذه المراجعة تنفيذ أدوات تكتب بيانات أو تنشر الموقع.

## BoardView detail index and HTTPS

- The existing company-index build generates 256 derived BoardView detail shards in `public/data/board-details` from the two catalog sources. Rebuild them with `node scripts/build-company-index.mjs` before a local Worker preview. The catalog sources remain authoritative; do not edit the generated shards manually.
- Verify canonical HTTPS redirects, protected routes, catalog counts, and CPU/error metrics after each release. Automatic Cloudflare deployment is the normal release path; verify its commit and active version before considering a manual deployment.

## Content rights / حقوق المحتوى

The [rights workflow](content-rights.md) uses the existing offline intake and review tools. Predeploy checks the explicitly declared publication plan. Add new content to that plan before release; an empty plan does not discover unlisted files. Keep private evidence outside Git. This check does not publish content or establish legal ownership.
