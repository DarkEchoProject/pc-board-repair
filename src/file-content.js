// Extraction never changes the catalog record, download key, URL or compatibility checks.
const compact = s => String(s || "").trim().replace(/\s+/g," ");
const cleanRev = s => compact(s).replace(/^(?:REV(?:ISION)?|VER(?:SION)?)\.?[\s:_-]*/i,"");
const identity = s => compact(s).toUpperCase();
const revPattern = /(?<![A-Z0-9])(?:REV(?:ISION)?|VER(?:SION)?)\.?[ _:-]*([0-9]{1,2}\.[0-9]{1,2}[A-Z]?|[A-Z][0-9]{0,2})(?![A-Z0-9]|[._-]\d)/gi;
const boardPatterns = [
  /(?<![A-Z0-9])LA-(?:[A-Z]\d{3}|\d{4})P(?![A-Z0-9])/gi,
  /(?<![A-Z0-9])DA[0O][A-Z0-9]{3}MB[0-9A-Z]{2}\d(?![A-Z0-9])/gi,
  /(?<![A-Z0-9])60(?:NB|MB|NR|AT)[A-Z0-9]{4}-MB[A-Z0-9]{4}(?![A-Z0-9])/gi,
  /(?<![A-Z0-9])(?:60|70|80)-MX[A-Z0-9]{4}-[AB]\d{2}(?![A-Z0-9])/gi,
];
const tokens = text => boardPatterns.flatMap(re => [...text.matchAll(re)].map(m=>identity(m[0])));
const revs = text => [...text.matchAll(revPattern)].map(m=>identity(m[1]));
function resolve(stored, fromFile, fromModel, ambiguous=false) {
  const values = new Set([...fromFile,...fromModel]);
  const conflict = values.size>1 || (stored && values.size && !values.has(identity(stored)));
  if (stored) return {value:stored,source:"catalog",conflict:Boolean(conflict)};
  if (ambiguous || conflict || !fromFile.length) return {value:"",source:"",conflict:Boolean(conflict)};
  return {value:fromFile[0],source:"filename",conflict:false};
}

export function extractFacts(board) {
  const file = compact(board.file).replace(/\.(?:brd|fz|tvw|zip|rar|7z|cad|bvr|bdv|asc|pcb)$/i,"").replace(/[-_][a-f0-9]{64}$/i,"");
  const model = compact(board.model);
  const ambiguous = [file,model].some(t=> /(?:revision|version|rev|ver)[ ._:-]*[a-z0-9.]+(?:\s+|[-_+/, &]+)(?:[a-z]\d?|\d+(?:\.\d+)?)(?![a-z0-9])/i.test(t) || /(?:rev(?:ision)?|ver(?:sion)?)\.?[ _:-]*[a-z0-9.]+\s*(?:&|\/|,|\+|\bor\b|\band\b|\bto\b|[-_])\s*(?:\d+\.|[A-Z](?![A-Z0-9]))/i.test(t) ||
    /(?:BIOS|UEFI|firmware)[ _-]*(?:rev|ver)/i.test(t));
  return {
    number: resolve(compact(board.board),tokens(file),tokens(model), /[\\/]/.test(file)),
    revision: resolve(cleanRev(board.revision),revs(file),revs(model),ambiguous || /[\\/]/.test(file)),
  };
}

const esc = value => String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const routes = {
  brd:["/diagnostics/power-sequence-diagnosis","تتبّع تسلسل التغذية"],
  fz:["/component-testing/mosfet-testing","فحص الموسفت بالأفوميتر"],
  tvw:["/diagnostics/vrm-cpu-ram","تشخيص دوائر تغذية المعالج والذاكرة"],
  archive:["/diagnostics/no-power","تشخيص اللوحة التي لا تعمل"],
  missing:["/diagnostics/","دليل التشخيص حسب العَرَض"],
  variants:["/diagnostics/no-display","تشخيص غياب الصورة"],
  bios:["/diagnostics/bios-chip-diagnosis","تشخيص شريحة BIOS"],
  resistance:["/diagnostics/resistance-to-ground","قراءة المقاومة إلى الأرضي"],
};

export function boardName(display,ref,facts) {
  const maker = /^other$/i.test(display.brand) ? "" : display.brand;
  let model = compact(ref.variantTitle || display.model || facts.number.value);
  if (!maker) model=model.replace(/^Other\s+/i,"");
  model=model.replace(/\bBoard\s?View\b/gi," ").trim();
  if (maker && !identity(model).startsWith(identity(maker)+" ") && identity(model)!==identity(maker)) model=identity(model).startsWith(identity(maker)+"-") ? model : maker+" "+model;
  const number = facts.number.value, rev = facts.revision.value;
  if (number && !identity(model).includes(identity(number))) model+=" · "+number;
  if (rev && !identity(model).replace(/\s/g,"").includes("REV"+identity(rev).replace(/\s/g,"")) &&
      !revs(model).includes(identity(rev))) model+=" · Rev "+rev;
  return compact(model).replace(/\s+[·-]$/,"") || "لوحة غير محددة";
}

const viewers = {
  BRD:"جرّب OpenBoardView لملفات TestLink وLandrex. إذا تعذّر العرض، تحقّق من نوع BRD الأصلي، فالامتداد مشترك بين صيغ مختلفة.",
  FZ:"اختر FlexBV إذا كان الملف من نوع AsusFZ. تأكّد بعد الفتح من اتجاه اللوحة ومواضع الموصلات.",
  TVW:"افتح ملف Teboview ببرنامج FlexBV. ابحث عن مرجع قطعة ظاهر على اللوحة وتحقّق من وجه التركيب.",
  CAD:"استخدم FlexBV إذا تأكدت أن تنسيق الملف هو GenCAD. امتداد CAD وحده لا يحدد البرنامج.",
  BVR:"يدعم FlexBV صيغة Boardview Raw. تحقّق من موضع أحد الموصلات قبل اعتماد الخريطة."
};

export function boardGuide(board,display,ref={},priority) {
  const fields=ref.fileFacts || extractFacts(board);
  const code=fields.number.value, rev=fields.revision.value;
  const name=boardName(display,ref,fields)+(ref.sizeLabel ? " · "+ref.sizeLabel : "");
  const ext=compact(board.file).split(".").at(-1).toUpperCase();
  const archive=["RAR","ZIP","7Z"].includes(ext);
  const missing=!code && !rev && /^Other$/i.test(display.brand);
  const alternate=rev && ref.related?.find(r=>r.revision && identity(cleanRev(r.revision))!==identity(rev) &&
    identity(r.title)===identity(display.brand+" "+display.model) && /^\/boardview\/item\/[a-z0-9]+\/[a-z0-9-]+$/.test(r.path));
  const other=alternate && cleanRev(alternate.revision);
  const conflict=fields.number.conflict || fields.revision.conflict;
  const opening=archive ? `فكّ ضغط أرشيف ${ext} أولاً. اختر العارض بحسب امتداد الملف المستخرج، فامتداد الأرشيف لا يحدّد صيغة الخريطة الداخلية.` :
    viewers[ext] || `تحقّق من تنسيق ملف ${ext} ومصدره قبل اختيار العارض. تغيير اللاحقة لا يحوّل محتوى الملف.`;
  const how=archive ? `ماذا أفتح بعد تنزيل أرشيف ${name}؟` : `كيف أفتح ملف ${ext} الخاص بـ ${name}؟`;
  const net="حدّد قطعة من خلال مرجعها، ثم اختر الطرف المطلوب لعرض النقاط التي تشاركه الشبكة إن توفرت. لا يحدّد اتصال النقاط وحده مسار النحاس بين طبقات اللوحة.";
  const ohm="الخريطة تحدد نقطة القياس ولا تعطي مقاومة مرجعية. افصل مصادر الطاقة وتحقّق من زوال الجهد قبل قياس المقاومة إلى الأرضي. قد تؤثر المسارات المتوازية في القراءة.";
  const advice=conflict ? "تختلف بعض بيانات الاسم عن السجل. تحقّق من الكتابة المطبوعة على اللوحة قبل اعتماد الملف." :
    code && rev ? `طابق رمز اللوحة ${code} والمراجعة ${rev} مع الطباعة على اللوحة.` :
    code ? `ابحث عن ${code} على اللوحة. المراجعة غير موثّقة هنا، فراجع مواضع القطع قبل القياس.` :
    rev ? `تحقّق من المراجعة ${rev} ورقم اللوحة الفعلي قبل الاعتماد على مواضع المكوّنات.` :
    "قارن رقم اللوحة والمراجعة المطبوعة عليها ببيانات الملف قبل اعتماد مواقع القطع.";
  let intro, questions, link;
  if (alternate) {
    link="variants";
    intro=`يخص هذا السجل ${name}. يضم الفهرس أيضاً مراجعة ${other} للموديل نفسه. ابحث عن علامة الإصدار على اللوحة قبل مقارنة أماكن الموصلات وأرقام القطع.`;
    questions=[[`هل أختار Rev ${rev} أم Rev ${other}؟`,`اختر النسخة التي تطابق المراجعة المطبوعة. اشتراك النسختين في اسم الموديل لا يثبت تطابق نقاط القياس. ${advice}`],[how,opening],["كيف أقارن شبكة واحدة بين النسختين؟",net+" قارن مرجع القطعة ورقم الطرف في كل نسخة على حدة."]];
  } else if (missing) {
    link="missing";
    intro=`حُفظ الملف باسم ${name}. لا يثبت هذا الاسم وحده الشركة المصنّعة أو رقم اللوحة أو مراجعتها. ابدأ بمقارنة موصلات اللوحة واتجاهها مع الرسم بعد فتحه.`;
    questions=[[`هل تكفي تسمية ${name} لتأكيد المطابقة؟`,"لا. دوّن الكتابة المطبوعة على اللوحة، ثم قارن موضع موصلين متباعدين ومراجع القطع المجاورة قبل الاعتماد على الرسم."],[how,opening],["هل أستطيع اعتماد قراءة من لوحة مجهولة الإصدار؟",ohm]];
  } else if (archive) {
    link="archive";
    intro=`تنزيل ${name} يأتي في أرشيف ${ext}. ${advice} إذا وجدت عدة ملفات بعد فك الضغط، قارن أسماءها وبياناتها قبل اختيار الرسم.`;
    questions=[[how,opening],[`كيف أتحقق من خريطة ${code || name} بعد فك الضغط؟`,"قارن موضع موصل الطاقة وأرقام القطع بجواره مع اللوحة. إذا اختلفت المراجعة، توقّف عن اعتماد مواضع الفحص حتى تتأكد من النسخة."],["كيف أتتبّع طرف الموصل على الرسم؟",net]];
  } else if (ext==="FZ") {
    link="fz";
    intro=`يتيح ملف FZ الخاص بـ ${name} مراجعة مواقع مكوّنات اللوحة. ${advice} عند فحص دائرة تغذية، ابدأ بمرجع الموسفت المطبوع وحدّد أطرافه من بيانات القطعة.`;
    questions=[[how,opening],["كيف أتتبّع توصيلات الموسفت؟",net],["هل انخفاض المقاومة عند أحد الأطراف يثبت تلفه؟","لا، قد تكون القراءة ناتجة عن حمل متصل بالشبكة. "+ohm]];
  } else if (ext==="TVW") {
    link="tvw";
    intro=`ملف ${name} بصيغة TVW. ${advice} عند تتبّع تغذية الذاكرة، قارن طرفي الملف الحثّي على الرسم ولا تفترض أنهما يحملان اسم الشبكة نفسه.`;
    questions=[[how,opening],["كيف أعرف أي طرف من الملف الحثّي يتصل بالمكثفات؟","حدّد كل طرف في العارض على حدة، ثم قارن النقاط المظللة بأطراف المكثفات عند توفر بيانات الشبكة."],["هل يمكن استخراج مقاومة خط الذاكرة من TVW؟",ohm]];
  } else {
    link=ext==="BRD"?"brd":"resistance";
    intro=`ملف ${ext} للوحة ${name}. ${advice} لتتبّع التغذية، ابدأ بموصل معروف على اللوحة وطابق رقم الطرف مع مرجعه في العارض.`;
    questions=[[how,opening],[`كيف أتتبّع الشبكة على ${code || name}؟`,net],["هل تظهر قيمة المقاومة إلى الأرضي في الخريطة؟",ohm]];
  }
  const heading=priority?.title || `ملف BoardView للوحة ${name}`;
  const title=priority?.title ? "تحميل "+priority.title : `تحميل BoardView ${name} | ${ext}`;
  return {fields,heading,title,description:priority?.description || intro.split(/(?<=\.)\s+/).slice(0,2).join(" "),intro:archive ? intro : intro+" "+opening,questions,link,
    alternate:alternate && {path:alternate.path,text:"مراجعة Rev "+other},
    hint:conflict ? advice : Object.values(fields).some(x=>x.source==="filename") ? "المعلومات المعلّمة بعبارة «من الاسم» مستخرجة من اسم الملف وتحتاج إلى مطابقة مع اللوحة." : ""};
}

export function faqHtml(guide) {
  const schema={"@context":"https://schema.org","@type":"FAQPage",mainEntity:guide.questions.map(([name,text])=>({
    "@type":"Question",name,acceptedAnswer:{"@type":"Answer",text}
  }))};
  const rows=guide.questions.map(([q,a])=>`<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("");
  const links=[routes[guide.link]];
  if (guide.link!=="bios" && guide.link!=="resistance") links.push(routes.resistance);
  if (guide.alternate) links.unshift([guide.alternate.path,guide.alternate.text]);
  return `<section class="file-guide" lang="ar" dir="rtl" id="file-faq"><h2>أسئلة عن ${guide.link==="bios"?"ملف BIOS":"استخدام الخريطة"}</h2>${rows}<div class="file-guides">${links.map(([href,text])=>'<a href="'+esc(href)+'">'+esc(text)+'</a>').join("")}</div></section><script type="application/ld+json">${JSON.stringify(schema).replace(/</g,"\\u003c")}</script>`;
}

export function enrichBiosGuide(html,name,intel=false) {
  html=html.replace(/<!-- guide:start -->[\s\S]*?<!-- guide:end -->/g,"");
  const marker=body=>"<!-- guide:start -->"+body+"<!-- guide:end -->";
  const downloads=[...html.matchAll(/class="biosDownload" href="([^"]+)"/g)].map(m=>m[1]);
  const zip=intel || (downloads.length && downloads.every(url=>/\.zip$/i.test(url)));
  const model=name.split(" — ")[0];
  const heading="تحميل BIOS "+name;
  const intro=intel ? "يحتوي أرشيف TC0048P.zip على ملف TC0048P.BIO. تحقّق من موديل Intel DH55PJ ومعرّف BIOS الحالي وراجع تعليمات التحديث الخاصة باللوحة." :
    downloads.length>1 ? `تضم هذه الصفحة ${downloads.length} تنزيلات لجهاز ${model}. قارن بيانات كل أرشيف برقم اللوحة ومراجعتها قبل اختيار النسخة. لا تعتمد على اسم الجهاز وحده.` :
    `قبل استخدام ملف ${name}، قارن الرموز الواردة في اسم التنزيل بما هو مطبوع على لوحتك. اختلاف أحد الرموز يستدعي التحقق من توافق النسخة.`;
  const questions=[
    [zip ? `هل أبرمج شريحة ${model} بأرشيف ZIP مباشرة؟` : `كيف أتعرف إلى نوع ملف BIOS لجهاز ${model}؟`,
      (zip?"لا. فكّ الضغط وافحص الملفات الداخلية. ":"")+"راجع تعليمات المصنّع لتمييز حزمة التحديث عن صورة الشريحة الكاملة. لا يكفي تغيير الامتداد إلى BIN."],
    [downloads.length>1 ? "كيف أختار بين التنزيلات المتاحة؟" : `هل يثبت اسم ${model} توافق الملف؟`,
      "طابق رقم اللوحة والمراجعة ونوع الشريحة وسعتها. تطابق حجم الملف وحده لا يثبت التوافق."],
    ["ما الذي يجب حفظه قبل الكتابة؟","احتفظ بنسخة احتياطية من محتوى الشريحة الأصلية وتحقّق من ثبات القراءة. قد تحتوي النسخة على بيانات تخص جهازك."]
  ];
  return html.replace(/<title>.*?<\/title>/,()=>`<title>${esc(heading)} | PCBRLab</title>`)
    .replace("</head>",()=>marker('<link rel="stylesheet" href="/file-guide.css">')+"</head>")
    .replace(/<h1([^>]*)>.*?<\/h1>/,(_,attrs)=>`<h1${attrs}>تحميل BIOS لـ<bdi>${esc(name)}</bdi></h1>`+marker(`<p lang="ar" dir="rtl">${esc(intro)}</p>`))
    .replace(/<!-- related:start -->|<\/main>/,m=>marker(faqHtml({link:"bios",questions}))+m);
}
