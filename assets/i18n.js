/* ============================================================
   Wanees · الترجمة (عربي / English)
   ------------------------------------------------------------
   جدول واحد لكل نصوص الواجهة. المفاتيح هي النص العربي نفسه،
   فالترجمة بتمسك النص في أي مكان بيظهر فيه — ستاتيك أو متولّد.

   القاعدة المهمة: **الأصل العربي هو المرجع**. أول ما بنشوف نص
   عربي بنحفظه على العُقدة نفسها (WeakMap)، والتبديل بيرجّع من
   الأصل ده الأول وبعدين يطبّق لغة الهدف — فالرجوع من إنجليزي
   لعربي بيرجّع العربي بالظبط، مش بيسيب خليط.
   المحتوى اللي مش بتاع الواجهة (رسايل الشات، أسماء، عناوين
   محادثات) عليه data-no-i18n ومش بيترجم خالص.
   الاسم «Wanees» وأرقام الموبايل مش مترجمين.
   ============================================================ */
(function () {
  "use strict";

  var KEY = "wanees_lang";
  var lang = "ar";
  var busy = false;
  var store = (typeof WeakMap === "function") ? new WeakMap() : null;

  var DICT = {
 "الغرف الشغالة دلوقتي": "Rooms live now",
 "جارٍ التحميل…": "Loading…",
 "افتح الغرفة العامة": "Open the public room",
 "ادخل الغرفة العامة": "Join the public room",
 "أو بكود غرفة": "Or with a room code",
 "غرفة بدون اسم": "Room",
 "مفيش غرفة شغالة دلوقتي. افتح الغرفة العامة وخلي حد يدخل معاك — أول واحد يفتحها بيبان للباقي.": "No room is live right now. Open the public room so someone can join you — the first room opened shows up for everyone.",
 "تعذّر تحميل الغرف. اكتب كود الغرفة أو أنشئ غرفة جديدة.": "Could not load rooms. Type a room code or create a new room.",
 "تفاعل": "React",
 "قل شيئًا…": "Say something…",
 "هدية لـ ": "Gift to ",
 "الغرفة": "the room",
 "دوس على المقعد الأول لو عايز تهدي حد معيّن. الهدية بتظهر لكل اللي في الغرفة.": "Tap a seat first to pick who gets it. The gift shows for everyone in the room.",
 "الجواهر مش كفاية. جواهر اليوم بتتجدد كل يوم.": "Not enough jewels. Daily jewels refresh every day.",
 "ونيس بينطق من صاحب الغرفة.": "Only the room owner can make Wanees speak.",
 "مش قادر أتكلم دلوقتي — جرّب تاني بعد شوية.": "I can't speak right now — try again shortly.",
 "تحديث قائمة الغرف": "Refresh the room list",
 "تفاعل سريع": "Quick reaction",
 "رسالة في الغرفة": "Message in the room",
 "إرسال": "Send",
 "جواهرك": "Your jewels",
 "هدية لـ": "Gift to",
 "إغلاق": "Close",
 "غريب": "Stranger",
 "يبقى معك": "Always here",
 "محادثة مؤقتة — لا يُحفظ شيء": "Temporary chat — nothing is saved",
 "أغلقها": "Close",
 "محادثتك كضيف غير محفوظة. اربط حسابك بجوجل ليُحفظ ما يأتي بعد الربط.": "Your guest chat is not saved. Link your Google account to save what comes next.",
 "اربط حسابي": "Link my account",
 "لاحقًا": "Later",
 "إنهاء": "End",
 "غريب آخر": "Next",
 "لا يوجد أحد الآن": "Nobody right now",
 "حاول مرة أخرى": "Try again",
 "دعوة صديق": "Invite a friend",
 "لديك كود؟": "Have a code?",
 "كودي": "My code",
 "كودك الشخصي": "Your personal code",
 "أي شخص يدخل هذا الكود سيتصل بك فورًا إذا كان التطبيق مفتوحًا. الكود دائم ولا ينتهي.": "Anyone who enters this code reaches you instantly while the app is open. The code is permanent.",
 "أرسل الكود": "Send code",
 "انسخ الكود": "Copy code",
 "نحتاج تاريخ ميلادك مرة واحدة على حسابك. «غريب» لمن هم في السادسة عشرة أو أكبر، وباقي التطبيق للجميع.": "We need your date of birth once, on your account. «Stranger» is for people 16 and over; the rest of the app is for everyone.",
 "مطلوب": "Required",
 "تاريخ الميلاد": "Date of birth",
 "«غريب» لمن هم في السادسة عشرة أو أكبر. اكتب تاريخ ميلادك مرة واحدة، ولن نسألك عنه في كل مرة.": "«Stranger» is for people 16 and over. Enter your date of birth once; we will not ask again.",
 "«غريب» لمن هم في السادسة عشرة أو أكبر": "«Stranger» is for people 16 and over",
 "لا يمكنك فتح هذا القسم الآن. بقية التطبيق تعمل كما هي: المحادثة مع ونيس، والمذاكرة، وكل ما عدا «غريب».": "You cannot open this section now. The rest of the app works as usual: chat with Wanees, study, and everything except «Stranger».",
 "اكتب تاريخ ميلاد صحيح.": "Enter a valid date of birth.",
 "تاريخ الميلاد لا يكون في المستقبل.": "A date of birth cannot be in the future.",
 "تأكد من سنة الميلاد.": "Check the year of birth.",
 "تأكد من تاريخ الميلاد.": "Check the date of birth.",
 "العودة للرئيسية": "Back to home",
 "تاريخي صحيح وأحتاج مراجعة": "My date is correct and I need a review",
 "متابعة": "Continue",
 "لحظة...": "One moment...",
 "رجوع": "Back",
 "أرسل هذا الكود لصديقك": "Send this code to your friend",
 "يدخله من «لديك كود؟» أو يفتح الرابط المرافق للدعوة، وستتصلان فورًا.": "They enter it under \"Have a code?\" or open the invite link, and you connect right away.",
 "أرسل الدعوة": "Send invite",
 "اربط حسابك أولًا": "Link your account first",
 "المحادثة مع ونيس تعمل عادة بدون ربط. «غريب» وحده يحتاج حسابًا مرتبطًا لنضمن أن من تتحدث معه أشخاص حقيقيون.": "Chatting with Wanees works without linking. Only Strangers needs a linked account so we know you're talking to real people.",
 "اربط بحساب جوجل": "Link with Google",
 "الكود غير صالح": "That code doesn't work",
 "قد يكون خاطئًا أو منتهي الصلاحية. تحقق منه مرة أخرى، أو ابحث عن شخص آخر عاديًا.": "It may be wrong or expired. Check it again, or just look for someone else.",
 "حاول كودًا آخر": "Try another code",
 "ابحث عن غريب": "Find a stranger",
 "لقد استخدمت هذا الكود من قبل": "You already used this code",
 "كل شخص يستطيع استخدام كود صديقه مرة واحدة فقط. يمكنك البحث عن شخص آخر عاديًا.": "Each code works once. You can still look for someone else.",
 "الحساب موقوف": "Account suspended",
 "مخالفة قواعد «غريب».": "Breaking the Strangers rules.",
 "حسنًا": "OK",
 "صديقك غير موجود الآن. هل نضعه في قائمة الانتظار؟": "Your friend isn't here now. Wait in the queue?",
 "انتظر": "Wait",
 "ستيكرات": "Stickers",
 "جارٍ التسجيل…": "Recording…",
 "إلغاء": "Cancel",
 "إرسال": "Send",
 "المحادثات": "Chats",
 "محادثة جديدة": "New chat",
 "دردشة مؤقتة": "Temporary chat",
 "لا توجد محادثات محفوظة بعد.": "No saved chats yet.",
 "بمجرد أن تتكلم ستظهر المحادثة هنا.": "Your first chat will show up here.",
 "كودي ورابط الدعوة": "My code and invite link",
 "غيّر الاسم": "Rename",
 "امسح المحادثة": "Delete chat",
 "قفل": "Close",
 "اكتب الكود الذي أرسله لك صديقك.": "Enter the code your friend sent you.",
 "لنبدأ": "Go",
 "اسم المحادثة": "Chat name",
 "احفظ": "Save",
 "أبلغ عن الشخص الذي تتحدث معه": "Report this person",
 "يصل البلاغ إلينا وحدنا، والطرف الآخر لا يعلم شيئًا.": "Reports come to us privately, and the other person is never told.",
 "ابتزاز": "Blackmail",
 "سب وقذف": "Abuse or insults",
 "تهديد أو إرهاب": "Threats or terrorism",
 "محتوى إباحي": "Sexual content",
 "تحرش أو طلب صور": "Harassment or asking for photos",
 "سبام أو إعلانات": "Spam or ads",
 "غير ذلك": "Something else",
 "شارك آخر ٢٠ رسالة من المحادثة": "Share the last 20 messages",
 "يُرسل هذا كلام الطرف الآخر من جهازك إلى فريق المراجعة. إن لم تحدد، فسيُرسل البلاغ دون أي رسائل.": "This sends the other person's messages from your device to our review team. If unchecked, the report is sent with no messages.",
 "أرسل البلاغ": "Send report",
 "تمسح المحادثة؟": "Delete this chat?",
 "الكلام الذي فيها سيُحذف نهائيًا ولن يعود.": "Its messages will be gone for good.",
 "لا": "No",
 "امسح": "Delete",
 "الإعدادات": "Settings",
 "اربط حسابك": "Link your account",
 "الرسائل": "Messages",
 "حسابك": "Your account",
 "تسجيل الخروج": "Log out",
 "امسح حسابي": "Delete my account",
 "اسم التطبيق": "App name",
 "سمّني كما تحب — الاسم يظهر أعلى الشاشة دائمًا.": "Call me whatever you like — the name shows at the top of the screen.",
 "الاسم": "Name",
 "احفظ الاسم": "Save name",
 "بياناتك": "Your details",
 "الاسم والسن والبلد — ونيس يتحدث بلهجة بلدك.": "Name, age and country — Wanees speaks your country's dialect.",
 "عدّل بياناتك": "Edit your details",
 "أخبرنا برأيك": "Tell us what you think",
 "أي شيء يعجبك أو يضايقك — كلمة واحدة تكفي.": "Anything you like or dislike — one word is enough.",
 "أرسل": "Send",
 "شكرًا 🤍 وصلتنا.": "Thank you 🤍 We got it.",
 "الصوت": "Voice",
 "يقرأ ردوده بصوت": "Speak replies out loud",
 "صوت من؟": "Whose voice",
 "رجل": "Man",
 "امرأة": "Woman",
 "اختبر الصوت": "Try the voice",
 "الشكل": "Look",
 "وضع الشاشة": "Screen mode",
 "وضع داكن": "Dark mode",
 "وضع فاتح": "Light mode",
 "ونيس VIP": "Wanees VIP",
 "عن التطبيق": "About",
 "للاقتراحات والشكاوي": "Suggestions and complaints",
 "واتساب": "WhatsApp",
 "يسجّل... تحدّث عاديًا": "Recording… just talk",
 "مكالمة جارية": "Call in progress",
 "مكتوم": "Muted",
 "يستمع إليك...": "Listening…",
 "الميكروفون مفتوح دائمًا — تحدّث عاديًا": "The mic stays open — just talk",
 "مكالمة مع": "Call with",
 "مكالمة صوتية بالتناوب: يستمع إليك، ثم يجيب بالصوت، ثم يستمع إليك مرة أخرى.": "A turn-based voice call: he listens, answers aloud, then listens again.",
 "اللغة": "Language",
 "عربي": "Arabic",
 "أهلًا بك": "Welcome",
 "ادخل بحساب جوجل وابدأ على الفور.": "Sign in with Google and start right away.",
 "ادخل بحسابك وابدأ على الفور.": "Sign in to your account and start right away.",
 "الدخول بجوجل": "Sign in with Google",
 "تسجيل الدخول برقم الموبايل": "Sign in with your mobile number",
 "سجّل الدخول للمتابعة.": "Sign in to continue.",
 "انتهت الجلسة. سجّل الدخول مرة أخرى للمتابعة من حيث توقفت.": "Your session expired. Sign in again to continue where you left off.",
 "تسجيل الدخول عبر جوجل": "Sign in with Google",
 "تسجيل الدخول برقم الهاتف": "Sign in with your phone number",
 "رمز الدعوة": "Invite code",
 "هل لديك رمز من صديق؟ أدخله لتحصل على سبعة أيام مجانية. هذا الرمز متاح للحسابات المرتبطة بجوجل.": "Have an invite code from a friend? Enter it for seven free days. This code is for Google-linked accounts.",
 "المتابعة كضيف": "Continue as a guest",
 "أدخل رقم هاتفك لإرسال رمز التحقق عبر واتساب.": "Enter your phone number to receive a verification code on WhatsApp.",
 "رقم الهاتف": "Phone number",
 "يمكنك كتابته بصيغة ٠١٠ أو +٢٠.": "You can enter it in the 010 or +20 format.",
 "أرسل رمز التحقق عبر واتساب": "Send a verification code on WhatsApp",
 "إرسال كود": "Send code",
 "أرسلنا الرمز عبر واتساب. أدخله للمتابعة.": "We sent the code on WhatsApp. Enter it to continue.",
 "أدخل الرمز المرسل إليك عبر واتساب.": "Enter the code sent to you on WhatsApp.",
 "رمز التحقق": "Verification code",
 "تأكيد الرمز": "Verify code",
 "إعادة إرسال الرمز": "Resend code",
 "إعادة إرسال الرمز بعد": "Resend code in",
 "تغيير الرقم": "Change number",
 "جارٍ إرسال الرمز…": "Sending code…",
 "جارٍ التحقق…": "Verifying…",
 "أدخل رقم هاتف مصريًا صحيحًا.": "Enter a valid Egyptian phone number.",
 "الرمز غير صحيح، المحاولات المتبقية:": "Incorrect code. Attempts left:",
 "الرمز غير صحيح. حاول مرة أخرى.": "Incorrect code. Try again.",
 "انتهت صلاحية الرمز. أرسل رمزًا جديدًا.": "The code expired. Request a new code.",
 "طلبات كثيرة. حاول مرة أخرى بعد قليل.": "Too many requests. Try again shortly.",
 "هذا الرقم مرتبط بحساب آخر.": "This number is linked to another account.",
 "تعذر التحقق من الرمز. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.": "We couldn't verify the code. Check your internet connection and try again.",
 "تعذر التحقق من الرمز الآن. حاول مرة أخرى بعد قليل.": "We couldn't verify the code right now. Try again shortly.",
 "تعذر إرسال الرمز الآن. حاول مرة أخرى بعد قليل.": "We couldn't send the code right now. Try again shortly.",
 "أدخل الرمز المكوّن من ٦ أرقام.": "Enter the 6-digit code.",
 "أدخل رقم هاتفك المصري، دون اختيار الدولة.": "Enter your Egyptian number. No country selector needed.",
 "اكتب رمز التحقق الذي وصلك على واتساب.": "Enter the verification code you received on WhatsApp.",
 "اكتب الكود المكوّن من ٦ أرقام.": "Enter the 6-digit code.",
 "محاولة.": "attempt.",
 "محاولات.": "attempts.",
 "رقم الموبايل": "Mobile number",
 "ينفع تكتبه بـ010 أو +20.": "Enter it as 010… or +20…",
 "01012345678 أو +201012345678": "01012345678 or +201012345678",
 "ابعتلي كود على واتساب": "Send me a WhatsApp code",
 "أرسلنا رمزًا على واتساب. اكتبه هنا.": "We sent a code on WhatsApp. Enter it here.",
 "كود التحقق": "Verification code",
 "تأكيد الكود": "Verify code",
 "إعادة إرسال الكود": "Resend code",
 "إعادة الإرسال بعد": "Resend in",
 "ثانية": "seconds",
 "تغيير الرقم": "Change number",
 "جاري إرسال الكود…": "Sending code…",
 "جاري التأكد…": "Checking…",
 "اكتب رقم موبايل مصري صحيح، زي 01012345678 أو +201012345678.": "Enter a valid Egyptian mobile number, such as 01012345678 or +201012345678.",
 "الكود غلط. باقي لك": "That code is wrong. Attempts left:",
 "الكود انتهى. اطلب رمزًا جديدًا وحاول مرة أخرى.": "That code expired. Request a new one and try again.",
 "تم تسجيل الدخول.": "You're signed in.",
 "تعذر التحقق من حساب جوجل. حاول تسجيل الدخول مرة أخرى.": "We couldn't verify your Google account. Try signing in again.",
 "التطبيق غير متاح الآن. حاول مرة أخرى بعد قليل.": "The app is unavailable right now. Try again shortly.",
 "الخادم مشغول الآن. حاول مرة أخرى بعد لحظات.": "The server is busy right now. Try again in a moment.",
 "الاتصال بالإنترنت غير متاح. تحقّق منه وحاول مرة أخرى.": "No internet connection. Check it and try again.",
 "لم يكتمل تسجيل الدخول. حاول مرة أخرى.": "Sign-in didn't complete. Try again.",
 "ألغيت تسجيل الدخول. يمكنك المحاولة مرة أخرى.": "You canceled sign-in. You can try again.",
 "تعذر إكمال تسجيل الدخول عبر جوجل. أضف رابط التطبيق إلى عناوين إعادة التوجيه المسموح بها في إعدادات جوجل، أو تواصل مع مالك التطبيق.": "Google sign-in could not finish. Add the app URL to Google's allowed redirect URLs, or contact the app owner.",
 "إعدادات تسجيل الدخول عبر جوجل غير مكتملة. تواصل مع مالك التطبيق.": "Google sign-in is not fully configured. Contact the app owner.",
 "طلب تسجيل الدخول غير صحيح. حاول مرة أخرى بعد قليل.": "The sign-in request is invalid. Try again shortly.",
 "أو حاول كضيف": "Or try as a guest",
 "للتواصل:": "Contact:",
 "حسابك محظور": "Your account is suspended",
 "مدة الحظر": "Ban length",
 "المتبقي": "Remaining",
 "تقديم طعن": "Submit an appeal",
 "للتواصل مع الدعم:": "Support:",
 "تعليم الكل كمقروء": "Mark all as read",
 "جارٍ جلب الرسائل…": "Loading messages…",
 "لا توجد رسائل.": "No messages.",
 "قبل أن نبدأ": "Before we start",
 "عرّفني بنفسك سريعًا، ثم نبدأ على الفور.": "Quick intro, then we start.",
 "السن": "Age",
 "البلد": "Country",
 "مصر": "Egypt",
 "ذكر أم أنثى؟": "Male or female?",
 "ذكر": "Male",
 "أنثى": "Female",
 "لنبدأ": "Let's start",
 "تخطي": "Skip",
 "اسمك": "Your name",
 "مثال: ٢٤": "e.g. 24",
 "ابحث عن البلد...": "Search a country…",
 "اختر بلدك": "Choose your country",
 "إغلاق": "Close",
 "اختيار الدولة": "Choose country",
 "ابحث عن الدولة": "Search for a country",
 "قائمة الدول": "Country list",
 "أدخل رقم هاتف صحيح.": "Enter a valid phone number.",
 "اكتب رقمك المحلي بدون مفتاح الدولة.": "Type your local number without the country code.",
 "بلا أي حد للرسائل — تحدّث مع ونيس براحتك طوال اليوم.": "No message limit — talk to Wanees as much as you like.",
 "بدون VIP لديك ٣٠ رسالة في اليوم على الشات.": "Without VIP you get 30 messages a day.",
 "اشتراكك سارٍ": "Your plan is active",
 "إذا انتهى الاشتراك، ستجد الباقات هنا مرة أخرى.": "When it ends, the plans show up here again.",
 "شهر": "Month",
 "١٠٠ جنيه": "EGP 100",
 "٣ شهور": "3 months",
 "٢٥٠ جنيه": "EGP 250",
 "وفّر ٥٠ جنيه": "Save EGP 50",
 "كيف تشترك": "How to subscribe",
 "حوّل المبلغ على": "Transfer the amount to",
 "فودافون كاش": "Vodafone Cash",
 "على الرقم": "to the number",
 "التقط صورة أو لقطة شاشة للتحويل.": "Take a screenshot of the transfer.",
 "أرسلها لنا على واتساب على نفس الرقم.": "Send it to us on WhatsApp at the same number.",
 "أرسل التحويل على واتساب": "Send the transfer on WhatsApp",
 "سيتم التفعيل يدويًا في أقرب وقت بعد مراجعة التحويل.": "We activate it manually as soon as we check the transfer.",
 "ذكاء اصطناعي كامل يفهمك ويرد عليك بالصوت — صور، بحث، ومكالمات.": "A complete AI that understands you and answers by voice — images, search, and calls.",
 "المطوّر": "Developer",
 "سجل التحديثات": "Changelog",
 "التطبيق غير متاح الآن. راسلنا وسنعيده إليك في أقرب وقت.": "The app is unavailable right now. Message us and we'll bring it back.",
 "كلمنا على واتساب": "Message us on WhatsApp",
 "عن Wanees": "About Wanees",
 "مكالمة": "Call",
 "صورة": "Image",
 "اكتب ما يشغل بالك...": "Say anything…",
 "ستيكر": "Sticker",
 "رسالة صوتية": "Voice message",
 "شارك ونيس": "Share Wanees",
 "إضافة": "More",
 "اكتب...": "Type…",
 "تسجيل صوتي": "Voice note",
 "تفاصيل (اختياري)": "Details (optional)",
 "تقييم": "Rating",
 "نجمة ١": "Star 1",
 "نجمة ٢": "Star 2",
 "نجمة ٣": "Star 3",
 "نجمة ٤": "Star 4",
 "نجمة ٥": "Star 5",
 "اكتب هنا...": "Type here…",
 "كتم الميكروفون": "Mute mic",
 "تصغير المكالمة": "Minimize call",
 "إنهاء المكالمة": "End call",
 "كتم": "Mute",
 "اكتب بدل الكلام": "Type instead",
 "اكتب بدلًا من الكلام...": "Type instead of talking…",
 "اكتب تفاصيل طعنك هنا.": "Write your appeal details here.",
 "انتهت رسائل اليوم": "You're out of messages today",
 "انتهت رسائل اليوم.": "You're out of messages today.",
 "اشترك في VIP": "Subscribe to VIP",
 "غدًا": "Tomorrow",
 "الحظر دائم": "Permanent ban",
 "دائم": "Permanent",
 "من غير سبب مكتوب": "No reason recorded",
 "نتيجة الطعن": "Appeal result",
 "طعنك وصل وهنراجعه.": "Your appeal arrived and we'll review it.",
 "اتحظر": "Banned",
 "اتفك الحظر.": "Ban lifted.",
 "اترفض الطعن.": "Appeal rejected.",
 "اتقفل البلاغ.": "Report closed.",
 "اتقفل البلاغ": "Report closed",
 "لا توجد بلاغات.": "No reports.",
 "لا توجد طعون.": "No appeals.",
 "لا توجد حسابات بهذا الفلتر.": "No accounts match this filter.",
 "حدّث": "Refresh",
 "الحسابات": "Accounts",
 "البلاغات": "Reports",
 "الطعون": "Appeals",
 "جارٍ الإرسال…": "Sending…",
 "بيوصل…": "Arriving…"
};

  /* إضافات: نصوص ظهرت بعد أول جولة */
  var EXTRA2 = {
    "وفّر ١٠٠ جنيه": "Save EGP 100",
    "وفّر ٣٥٠ جنيه": "Save EGP 350",
    "وفّر ٥٠ جنيه": "Save EGP 50",
    "٦ شهور": "6 months",
    "٤٥٠ جنيه": "EGP 450",
    "٧٥ جنيه": "EGP 75",
    "وفّر ١٥٠ جنيه": "Save EGP 150",
    "٨٥٠ جنيه": "EGP 850",
    "الأفضل قيمة": "Best value",
    "في الشهر": "per month",
    "٨٣ جنيه": "EGP 83",
    "٧١ جنيه": "EGP 71",
    "أرغب في الاشتراك في ونيس VIP.": "I'd like to subscribe to Wanees VIP.",
    "الباقة": "Plan",
    "الإيميل": "Email",
    "الحساب: ضيف (هبعت صورة التحويل)": "Account: guest (I'll send the transfer screenshot)",
    "مرفق صورة التحويل على فودافون كاش.": "Transfer screenshot via Vodafone Cash attached.",
    "السعر قريبًا": "Price coming soon",
    "سنة": "Year",
    "أنت بالفعل مشترك في VIP": "You're already a VIP member",
    "المدة المتبقية": "Time left",
    "الصور والتسجيلات الصوتية داخل «غريب».": "Photos and voice notes in Strangers.",
    "شارة VIP حسب مدة الاشتراك.": "A VIP badge that matches your plan.",
    "اشتراكك ينتهي في": "Your plan ends on",
    "تحب تجدده؟": "Want to renew?",
    "جدّد الاشتراك": "Renew",
    "اشترك": "Subscribe",
    "اشتراكك سارٍ": "Your plan is active",
    "لا أستطيع جلب المحادثة الآن.": "Couldn't load the conversation right now.",
    "بلغت الرسائل حدها الآن، لذلك لا أستطيع جلب المحادثة. حاول مرة أخرى بعد قليل.": "You've hit today's message limit, so I can't load the conversation. Try again in a while.",
    "الخادم مشغول الآن، لذلك لا أستطيع جلب المحادثة. حاول مرة أخرى بعد لحظات.": "The server is busy, so I can't load the conversation. Try again in a moment.",
    "الإنترنت متوقف لديك، لذلك لا أستطيع جلب المحادثة. أعد تشغيله وحاول مرة أخرى.": "You're offline, so I can't load the conversation. Reconnect and try again.",
    "نأسف على الإزعاج، وقد تم رفع الحظر عن حسابك.": "Sorry for the trouble — your ban has been lifted.",
    "لغة التطبيق": "App language",
    "أبلغ عن الشخص الذي تتحدث معه": "Report this person",
    "بياناتك": "Your details",
  };
  for (var _k2 in EXTRA2) { if (Object.prototype.hasOwnProperty.call(EXTRA2, _k2) && !Object.prototype.hasOwnProperty.call(DICT, _k2)) DICT[_k2] = EXTRA2[_k2]; }
  /* الذاكرة */
  var MEMO = {
    "ذاكرتي": "My memory",
    "ما يتذكره ونيس عنك.": "What Wanees remembers about you.",
    "يتذكرك ونيس بين المحادثات — اسمك، وما تحبه، وما أخبرته عنه. في VIP.": "Wanees remembers you between chats — your name, what you like, what you told him. In VIP.",
    "عرض الباقات": "See plans",
    "دع ونيس يتذكر": "Let Wanees remember",
    "احذف كل شيء": "Erase everything",
    "عنك": "About you",
    "بتفضّلها": "You prefer",
    "محادثاتك": "Your chats",
    "لا توجد معلومات بعد. كل ما تحكيه عن نفسك سأحفظه هنا.": "Nothing yet. Whenever you tell me about yourself, I'll keep it here.",
    "الذاكرة مقفولة. افتحها وأنا هبدأ أفتكر.": "Memory is off. Turn it on and I'll start remembering.",
    "حسنًا، سأبدأ التذكر": "Okay, I'll start remembering",
    "قفلت الذاكرة": "Memory is off",
    "اتشالت من الذاكرة": "Removed from memory",
    "اتمسحت ذاكرتك": "Your memory is erased",
    "تمسح ذاكرتك؟": "Erase your memory?",
    "كل ما يتذكره ونيس عنك سيُحذف نهائيًا ولن يعود.": "Everything Wanees remembers about you will be gone for good."
  };
  for (var _k3 in MEMO) { if (Object.prototype.hasOwnProperty.call(MEMO, _k3) && !Object.prototype.hasOwnProperty.call(DICT, _k3)) DICT[_k3] = MEMO[_k3]; }

  /* اللهجات */
  var DIAL = {
    "لهجة ونيس": "Wanees's dialect",
    "اختر اللهجة التي تحب أن يتحدث بها ونيس معك.": "Pick the dialect you want Wanees to talk in.",
    "مصري": "Egyptian",
    "خليجي": "Gulf",
    "شامي": "Levantine",
    "مغربي": "Moroccan",
    "المصري متاح للكل. الباقي في VIP.": "Egyptian is free for everyone. The rest is in VIP.",
    "اللهجات الأخرى في VIP — المصرية مجانية للجميع.": "Other dialects are in VIP — Egyptian is free for everyone.",
    "أعد الاشتراك": "Restore subscription",
    "محادثة": "Chat",
    "محادثة — الصور والرسائل الصوتية في VIP": "Chat — photos and voice notes are VIP only.",
    "اللهجة بتغيّر كلامه وصوته في المكالمة كمان.": "The dialect changes his words and his voice in calls too.",
    "اللهجة تغيّر كلامه في المكالمة أيضًا — الصوت واحد، والكلام هو الذي يتغيّر.": "The dialect changes his words in calls — the voice stays the same, only the words change.",
    "تمام، هتكلم مصري": "Okay, I'll speak Egyptian",
    "تمام، هتكلم خليجي": "Okay, I'll speak Gulf",
    "تمام، هتكلم شامي": "Okay, I'll speak Levantine",
    "تمام، هتكلم مغربي": "Okay, I'll speak Moroccan"
  };
  for (var _k4 in DIAL) { if (Object.prototype.hasOwnProperty.call(DIAL, _k4) && !Object.prototype.hasOwnProperty.call(DICT, _k4)) DICT[_k4] = DIAL[_k4]; }

  /* الرنة */
  var RING = {
    "الرنة": "Ring",
    "عندما يحين موعد تذكيرك، يرن عليك ونيس بنغمة تختارها. الرنة في VIP، والإشعار العادي للجميع.": "When a reminder is due, Wanees rings you with a tone you pick. Ringing is in VIP; a plain notification is for everyone.",
    "الرنة في VIP.": "Ringing is in VIP.",
    "جرس كلاسيكي": "Classic bell",
    "ماريمبا": "Marimba",
    "هادئة": "Calm",
    "رقمية": "Digital",
    "نغمتك": "Your tone",
    "استمع": "Try",
    "اختر نغمة من هاتفك": "Pick a tone from your phone",
    "أقصى حجم ٢ ميجا.": "Max size 2 MB.",
    "الإشعارات": "Notifications",
    "فعّل الإشعارات": "Turn on notifications",
    "الإشعارات مقفولة من إعدادات الموبايل": "Notifications are off in your phone settings",
    "الإشعارات شغالة.": "Notifications are on.",
    "لازم تفتحها من إعدادات الموبايل.": "You need to turn them on from your phone settings.",
    "هذا المتصفح لا يدعم الإشعارات.": "This browser doesn't support notifications.",
    "إذا أغلقتها، لن يصلك التذكير والتطبيق مغلق.": "If you turn them off, reminders won't reach you while the app is closed.",
    "رد": "Answer",
    "شكرًا": "Thanks",
    "ونيس يرن عليك": "Wanees is ringing you",
    "الملف كبير. الحد الأقصى ٢ ميجابايت.": "That file is too big. 2 MB max.",
    "هذا ليس ملف صوت.": "That's not an audio file.",
    "بقت نغمتك": "That's your tone now"
  };
  for (var _k5 in RING) { if (Object.prototype.hasOwnProperty.call(RING, _k5) && !Object.prototype.hasOwnProperty.call(DICT, _k5)) DICT[_k5] = RING[_k5]; }

  /* شاشة الحظر */
  var BAN = {
    "ممنوع من «غريب»": "Blocked from Stranger",
    "الحظر حتى": "Blocked until",
    "ونيس يعمل عادة — الحظر على «غريب» فقط.": "Wanees works as usual — the block is on Stranger only.",
    "رجوع": "Back",
    "فيه حظر على حسابك في «غريب».": "Your account is blocked from Stranger."
  };
  for (var _k6 in BAN) { if (Object.prototype.hasOwnProperty.call(BAN, _k6) && !Object.prototype.hasOwnProperty.call(DICT, _k6)) DICT[_k6] = BAN[_k6]; }


  var EXTRA = {
    "الاتصال قطع. حاول مرة أخرى.": "Connection lost. Try again.",
    "جارٍ الإرسال…": "Sending…",
    "بيكتب...": "Typing…",
    "محتاج تسجّل دخول الأول.": "Sign in first.",
    "حدثت مشكلة في الاتصال. حاول مرة أخرى بعد قليل 🙏": "Connection problem. Try again in a moment 🙏",
    "الخادم مشغول الآن. حاول مرة أخرى بعد لحظات 🙏": "The server is busy. Try again in a moment 🙏",
    "الإنترنت متوقف لديك. أعد تشغيله وحاول مرة أخرى 🙏": "You're offline. Reconnect and try again 🙏",
    "انتهى وقت الجلسة. سجّل الدخول مرة أخرى.": "Your session expired. Sign in again.",
    "لا أستطيع جلب الرسائل الآن.": "Couldn't load your messages.",
    "انتهت الجلسة. سجّل الدخول مرة أخرى.": "Your session expired. Sign in again.",
    "اتعلّم الكل كمقروء.": "All marked as read.",
    "لا أستطيع تعليم الكل الآن.": "Couldn't mark them just now.",
    "جارٍ جلب الرسائل…": "Loading messages…",
    "جارٍ الإرسال…": "Sending…",
    "يُرجى كتابة تفاصيل الطعن أولاً.": "Please write your appeal first.",
    "تعذّر إرسال الطعن. يُرجى المحاولة بعد قليل.": "Couldn't send the appeal. Please try again shortly.",
    "لقد استنفدت عدد الطعون المتاحة.": "You've used all your available appeals.",
    "لقد استلمنا طعنك، وسنراجعه في أقرب وقت.": "We've received your appeal and will review it soon.",
    "نتيجة الطعن": "Appeal result",
    "تقديم طعن بعد": "Submit an appeal after",
    "قدّمت": "You've submitted",
    "من": "of",
    "طعون": "appeals",
    "الحظر دائم": "Permanent ban",
    "ينتهي الحظر:": "Ban ends:",
    "حسابك مربوط": "Account linked",
    "بياناتك ومحادثاتك معاك على أي جهاز.": "Your data and chats follow you on any device.",
    "ونيس": "Wanees",
    "ونيس VIP": "Wanees VIP",
    "يبقى معك": "Always here",
    "اكتب ما يشغل بالك...": "Say anything…",
    "الشرق": "East"
  };
  for (var _k in EXTRA) { if (Object.prototype.hasOwnProperty.call(EXTRA, _k) && !Object.prototype.hasOwnProperty.call(DICT, _k)) DICT[_k] = EXTRA[_k]; }
  var LANG18 = {
    "مواعيدي": "My appointments",
    "المواعيد التي يتذكرها ونيس ويذكّرك بها.": "Appointments Wanees remembers and reminds you about.",
    "لا توجد مواعيد بعد.": "No appointments yet.",
    "لتصلك التنبيهات والتذكيرات والتطبيق مغلق على الآيفون، أضف ونيس إلى الشاشة الرئيسية.": "To get alerts and reminders while the app is closed on iPhone, add Wanees to your Home Screen.",
    "إلغاء": "Cancel",
    "موعد": "Appointment",
    "موعدك الآن": "Your appointment now",
    "تعذر الإلغاء الآن. حاول مرة أخرى.": "Couldn't cancel now. Try again.",
    "تم إلغاء الموعد.": "Appointment canceled.",
    "لغتك مجانية دائمًا. اللغات واللهجات الأخرى في VIP.": "Your language is always free. Other languages and dialects are VIP.",
    "يعرض «غريب» بلدك الحقيقي للأشخاص الذين تتحدث معهم. لن يُعرض موقعك الدقيق.": "Stranger shows your real country to the people you talk to. Your exact location is never shown.",
    "لغة ونيس": "Wanees's language",
    "اختر اللغة أو اللهجة التي تحب أن يتحدث بها ونيس معك.": "Pick the language or dialect you want Wanees to speak with you.",
    "الاسم والسن والبلد — ونيس يتحدث بلغة بلدك.": "Name, age and country — Wanees speaks your country's language.",
    "لهجة ونيس": "Wanees's dialect",
    "اختر اللهجة التي تحب أن يتحدث بها ونيس معك.": "Pick the dialect you want Wanees to speak with you.",
    "لغتي:": "My language:",
    "اللغة تغيّر كلامه في المكالمة أيضًا — الصوت واحد، والكلام هو الذي يتغيّر.": "The language changes his words on the call too — the voice is one, the words are what change.",
    "لغتك مجانية دائمًا:": "Your language is always free:",
    "اللغات واللهجات الأخرى في VIP.": "Other languages and dialects are VIP.",
    "حسنًا، سأتحدث بـ": "Okay, I'll speak ",
    "المصرية": "Egyptian Arabic",
    "الخليجية": "Gulf Arabic",
    "الشامية": "Levantine Arabic",
    "المغربية": "Moroccan Arabic",
    "العراقية": "Iraqi Arabic",
    "الإنجليزية": "English",
    "التركية": "Turkish",
    "الفارسية": "Persian",
    "الأردية": "Urdu",
    "الهندية": "Hindi",
    "البنغالية": "Bengali",
    "الإندونيسية": "Indonesian",
    "الماليزية": "Malay",
    "الفلبينية": "Filipino",
    "الأمهرية": "Amharic",
    "الصومالية": "Somali",
    "الألمانية": "German",
    "تفعيل الإشعارات": "Turn on notifications",
    "الإشعارات مفعّلة على هذا الجهاز.": "Notifications are on for this device.",
    "الإشعارات مقفولة من إعدادات المتصفح. افتح إعدادات الموقع واسمح بالإشعارات.": "Notifications are blocked in your browser. Open the site settings and allow notifications.",
    "متصفحك لا يدعم الإشعارات.": "Your browser doesn't support notifications.",
    "سبب الفشل: ": "Failure reason: ",
    "تحديث ٣٠ ديسمبر": "December 30 update",
    "تم التحديث:": "Updated:",
    "ونيس بيتعرّف بشكل صحيح في «عن التطبيق»: ذكاء اصطناعي كامل، لا مساعد بمجال واحد.": "Wanees is described properly in About: a complete AI, not a single-purpose assistant.",
    "الإشعارات والتذكيرات: تنبهك في موعدك حتى والتطبيق مغلق.": "Notifications and reminders: you get alerted on time, even with the app closed.",
    "بدون VIP لديك": "Without VIP you get",
    "رسالة في اليوم على الشات.": "messages a day.",
    "بدون VIP لديك حد للرسائل في اليوم على الشات.": "Without VIP there is a daily message limit.",
    "الإصدار ١.٠": "Version 1.0",
    "تم إصدار التطبيق:": "Released:",
    "بدأ التطوير:": "Development started:",
    "تم النشر:": "Published:",
    "٣٠ ديسمبر ٢٠٢٦": "30 December 2026",
    "٢٧ ديسمبر ٢٠٢٦": "27 December 2026",
    "محادثة ذكية باللهجة المصرية، ترد عليك في أي وقت.": "A smart chat in Egyptian Arabic, answering you any time.",
    "مكالمات صوتية مع ونيس.": "Voice calls with Wanees.",
    "ستيكرات بشخصيتين.": "Stickers with two characters.",
    "قسم «غريب»: محادثة مع شخص لا تعرفه.": "The \u00abStranger\u00bb section: a chat with someone you don't know.",
    "«كودي ورابط الدعوة»: تصل إلى صديقك بكود واحد.": "\u00abMy code and invite link\u00bb: reach your friend with one code."
  };
  for (var _kl in LANG18) { if (Object.prototype.hasOwnProperty.call(LANG18, _kl) && !Object.prototype.hasOwnProperty.call(DICT, _kl)) DICT[_kl] = LANG18[_kl]; }

  var DIAL18 = {
    "عراقي": "Iraqi",
    "مصري": "Egyptian",
    "خليجي": "Gulf",
    "شامي": "Levantine",
    "مغربي": "Moroccan",
    "لهجة بلدك مجانية دائمًا — اللهجات الأخرى في VIP.": "Your country's dialect is always free — other dialects are VIP.",
    "اللهجة تغيّر كلامه في المكالمة أيضًا — الصوت واحد، والكلام هو الذي يتغيّر.": "The dialect changes his words on the call too — the voice is one, the words are what change.",
    "تمام، سأتحدث بالمصرية": "Okay, I'll speak Egyptian.",
    "تمام، سأتحدث بالخليجية": "Okay, I'll speak Gulf.",
    "تمام، سأتحدث بالشامية": "Okay, I'll speak Levantine.",
    "تمام، سأتحدث بالمغربية": "Okay, I'll speak Moroccan.",
    "تمام، سأتحدث بالعراقية": "Okay, I'll speak Iraqi.",
    "لهجة بلدك مجانية دائمًا": "Your country's dialect is always free"
  };
  for (var _kd in DIAL18) { if (Object.prototype.hasOwnProperty.call(DIAL18, _kd) && !Object.prototype.hasOwnProperty.call(DICT, _kd)) DICT[_kd] = DIAL18[_kd]; }

  var VIP18 = {
    "شغال": "Active",
    "اشتراكك شغال لحد": "Your subscription is active until",
    "اشتراكك شغال.": "Your subscription is active."
  };
  for (var _kv in VIP18) { if (Object.prototype.hasOwnProperty.call(VIP18, _kv) && !Object.prototype.hasOwnProperty.call(DICT, _kv)) DICT[_kv] = VIP18[_kv]; }

  /* ================= كود الدعوة ================= */
  var INV18 = {
    "كود الدعوة": "Invite code",
    "(اختياري)": "(optional)",
    "لديك كود من صديق؟ أدخله واحصل على سبعة أيام هدية. الكود للحسابات المرتبطة بجوجل.": "Have a friend's code? Enter it and get seven days as a gift. Codes are for Google-linked accounts.",
    "كل صديق ينضم بكودك = سبعة أيام لك.": "Every friend who joins with your code = seven days for you.",
    "شارك": "Share",
    "🎉 تهانينا! لديك سبع أيام.": "🎉 Congratulations! You have seven days.",
    "لقد حصل هذا الجهاز على الهدية المجانية من قبل. الهدية متاحة مرة واحدة لكل جهاز.": "This device has already received the free gift. The gift is available once per device.",
    "هذا الكود مستخدم من قبل. يمكنك المتابعة، وأهلاً بك.": "This code has already been used. You can continue, and welcome.",
    "هذا كودك الخاص. يجب أن يكون كود الدعوة من صديق.": "This is your own code. An invite code must come from a friend.",
    "هذا الكود غير صحيح. يمكنك المتابعة، وأهلاً بك.": "This code is not valid. You can continue, and welcome.",
    "دعوت": "You invited",
    "من الأصدقاء.": "friends.",
    "جرّب ونيس — مساعد ذكي يتحدث العربية. استخدم كودي": "Try Wanees — a smart assistant that speaks Arabic. Use my code",
    "واحصل على سبعة أيام هدية.": "and get seven days as a gift.",
    "تم رفع الحظر عن حسابك.": "The ban on your account has been lifted.",
    "يوجد حظر على حسابك في «غريب».": "There is a ban on your account in Strangers."
  };
  for (var _ki in INV18) { if (Object.prototype.hasOwnProperty.call(INV18, _ki) && !Object.prototype.hasOwnProperty.call(DICT, _ki)) DICT[_ki] = INV18[_ki]; }

  /* ================= شاشة الحظر والطعن ================= */
  var BAN18 = {
    "ممنوع من «غريب»": "Banned from Strangers",
    "ونيس يعمل عادة — الحظر على «غريب» فقط.": "Wanees works as usual — the ban is on Strangers only.",
    "الحظر حتى": "Banned until",
    "المتبقي": "Remaining",
    "تقديم طعن": "Submit an appeal",
    "تقديم طعن بعد": "Appeal again in",
    "رجوع": "Back",
    "اكتب تفاصيل طعنك هنا.": "Write your appeal details here.",
    "إرسال": "Send",
    "إلغاء": "Cancel",
    "للتواصل مع الدعم:": "Contact support:",
    "لقد تم حظر حسابك لمخالفة قواعد الاستخدام.": "Your account has been banned for violating the terms of use.",
    "لقد تم حظر حسابك بسبب مخالفات:": "Your account has been banned for:",
    "فيه حظر على حسابك في «غريب».": "There is a ban on your account in Strangers.",
    "يُرجى كتابة تفاصيل الطعن أولاً.": "Please write your appeal details first.",
    "جارٍ الإرسال…": "Sending…",
    "لقد قدّمت طعنًا مؤخرًا. يمكنك التقديم مجددًا لاحقًا.": "You submitted an appeal recently. You can try again later.",
    "لقد قدّمت طعنًا مؤخرًا. يمكنك التقديم مجددًا بعد": "You submitted an appeal recently. You can apply again in",
    "نأسف على الإزعاج، وقد تم رفع الحظر عن حسابك.": "Sorry for the inconvenience — the ban on your account has been lifted.",
    "تعذّر إرسال الطعن. يُرجى المحاولة بعد قليل.": "Could not send the appeal. Please try again shortly.",
    "السبب:": "Reason:",
    "مخالفة قواعد «غريب».": "Violating the Strangers rules.",
    "الوقف لحد": "Suspended until",
    "لقد استنفدت عدد الطعون المتاحة.": "You have used all available appeals.",
    "نتيجة الطعن": "Appeal result",
    "نأسف لإبلاغك أنه لا يمكننا رفع الحظر حالياً بسبب المخالفات المرتكبة.": "We are sorry to tell you that we cannot lift the ban right now because of the violations committed.",
    "يمكنك تقديم طعن جديد بعد": "You can submit a new appeal in",
    "لقد استلمنا طعنك، وسنراجعه في أقرب وقت.": "We have received your appeal and will review it soon.",
    "قدّمت": "You submitted",
    "من": "of",
    "طعون": "appeals"
  };
  for (var _kb in BAN18) { if (Object.prototype.hasOwnProperty.call(BAN18, _kb) && !Object.prototype.hasOwnProperty.call(DICT, _kb)) DICT[_kb] = BAN18[_kb]; }


  /* ================= الميكانيكا ================= */

  /* نماذج فيها متغيّر (%s) — بتشتغل في الاتجاهين */
  var PATTERNS = [
    { ar: "حسابك مربوط بـ %s. بياناتك ومحادثاتك معك على أي جهاز.",
      en: "Linked to %s. Your data and chats follow you on any device." },
    { ar: "حسابك مربوط بـ %s", en: "Linked to %s." }
  ];
  function esc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function tplRe(tpl) { return new RegExp("^" + esc(tpl).replace(/%s/g, "(.+?)") + "$"); }
  for (var _p = 0; _p < PATTERNS.length; _p++) {
    PATTERNS[_p].reAr = tplRe(PATTERNS[_p].ar);
    PATTERNS[_p].reEn = tplRe(PATTERNS[_p].en);
  }

  /* جدول عكسي إنجليزي → عربي. أسماء التطبيق مستثناة (بتفضل لاتيني). */
  var BRAND = { "Wanees": 1, "Wanees VIP": 1, "About Wanees": 1 };
  var REV = {};
  (function () {
    for (var k in DICT) {
      if (!Object.prototype.hasOwnProperty.call(DICT, k)) continue;
      var v = DICT[k];
      if (!v || BRAND[v] || Object.prototype.hasOwnProperty.call(REV, v)) continue;
      REV[v] = k;
    }
  })();

  var ATTRS = ["placeholder", "aria-label", "title"];
  var AR = /[\u0600-\u06FF]/;

  function norm(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
  function fill(tpl, m) {
    var out = tpl;
    for (var j = 1; j < m.length; j++) out = out.replace("%s", m[j]);
    return out;
  }

  /* عربي → إنجليزي. null لو مفيش ترجمة. */
  function toEn(s) {
    var k = norm(s);
    if (!k) return null;
    if (Object.prototype.hasOwnProperty.call(DICT, k)) return DICT[k];
    for (var i = 0; i < PATTERNS.length; i++) {
      var m = k.match(PATTERNS[i].reAr);
      if (m) return fill(PATTERNS[i].en, m);
    }
    return null;
  }

  /* إنجليزي → عربي. null لو مفيش ترجمة أو كان اسم التطبيق. */
  function toAr(s) {
    var k = norm(s);
    if (!k || BRAND[k]) return null;
    if (Object.prototype.hasOwnProperty.call(REV, k)) return REV[k];
    for (var i = 0; i < PATTERNS.length; i++) {
      var m = k.match(PATTERNS[i].reEn);
      if (m) return fill(PATTERNS[i].ar, m);
    }
    return null;
  }

  /* النص باللغة الحالية — للكود اللي بيبني نصوص بنفسه */
  function t(s) {
    if (lang !== "en") return s;
    return toEn(s) || s;
  }

  function skip(node) {
    var el = node.parentElement;
    if (!el) return true;
    if (el.closest && el.closest("[data-no-i18n]")) return true;
    var tag = el.tagName;
    return tag === "SCRIPT" || tag === "STYLE" || tag === "TEXTAREA";
  }

  function rec(tn) {
    if (!store) return null;
    var r = store.get(tn);
    if (!r) { r = { ar: null, en: null }; store.set(tn, r); }
    return r;
  }

  function trNode(tn) {
    if (!tn || tn.nodeType !== 3 || skip(tn)) return;
    var cur = tn.nodeValue;
    if (!cur) return;
    var hasAr = AR.test(cur);
    var r = store ? store.get(tn) : null;

    if (lang === "en") {
      if (!hasAr) {
        /* إنجليزي أصلاً: بنحفظ الأصل العربي لو نقدر نعرفه */
        if (!r) {
          var back = toAr(cur);
          if (back != null) store.set(tn, { ar: back, en: cur });
        }
        return;
      }
      if (r && r.en && norm(cur) === norm(r.en)) return;
      var en = toEn(cur);
      if (en == null) { if (!r) rec(tn).ar = cur; else r.ar = cur; return; }
      r = r || rec(tn);
      r.ar = cur;
      r.en = cur.replace(norm(cur), en);
      tn.nodeValue = r.en;
      return;
    }

    /* عربي: الأصل بيفضل هو المرجع */
    if (hasAr) {
      if (!r) rec(tn).ar = cur;
      else if (norm(r.ar) !== norm(cur)) r.ar = cur;
      return;
    }
    /* نص إنجليزي واحنا في العربي: بنرجّع الأصل */
    var ar = (r && r.ar) ? r.ar : toAr(cur);
    if (ar != null && ar !== cur) tn.nodeValue = ar;
  }

  function trAttrs(root) {
    var els = root.querySelectorAll ? root.querySelectorAll("[placeholder],[aria-label],[title]") : [];
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.closest && el.closest("[data-no-i18n]")) continue;
      for (var a = 0; a < ATTRS.length; a++) {
        var name = ATTRS[a];
        if (!el.hasAttribute(name)) continue;
        var key = "data-ar-" + name;
        var orig = el.getAttribute(key);
        var val = el.getAttribute(name) || "";
        var hasAr = AR.test(val);
        if (lang === "en") {
          if (orig == null) {
            if (hasAr) orig = val;
            else { orig = toAr(val); if (orig == null) continue; }
            el.setAttribute(key, orig);
          }
          var en = toEn(orig);
          if (en != null && el.getAttribute(name) !== en) el.setAttribute(name, en);
        } else if (orig != null) {
          if (el.getAttribute(name) !== orig) el.setAttribute(name, orig);
        } else if (!hasAr) {
          var ar2 = toAr(val);
          if (ar2 != null) el.setAttribute(name, ar2);
        }
      }
    }
  }

  function walk(root) {
    if (!root || !store) return;
    if (root.nodeType === 3) { trNode(root); return; }
    if (!root.querySelectorAll) return;
    var it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var n, list = [];
    while ((n = it.nextNode())) list.push(n);
    for (var i = 0; i < list.length; i++) trNode(list[i]);
    trAttrs(root);
  }

  function applyDir() {
    var html = document.documentElement;
    html.setAttribute("lang", lang);
    html.setAttribute("dir", lang === "ar" ? "rtl" : "ltr");
    try { document.body.classList.toggle("lang-en", lang === "en"); } catch (e) {}
    /* اسم التطبيق في التاب والمانيفست بيقلب مع اللغة */
    try { document.title = lang === "en" ? "Wanees" : "ونيس"; } catch (e) {}
    try {
      var link = document.querySelector('link[rel="manifest"]');
      if (link) link.setAttribute("href", lang === "en" ? "manifest.en.webmanifest" : "manifest.webmanifest");
    } catch (e) {}
  }

  function setLang(l) {
    lang = (l === "en") ? "en" : "ar";
    try { localStorage.setItem(KEY, lang); } catch (e) {}
    applyDir();
    if (busy) return;
    busy = true;
    try { walk(document.body); } catch (e) {}
    busy = false;
    try { document.dispatchEvent(new CustomEvent("wanees:lang", { detail: { lang: lang } })); } catch (e) {}
  }

  function getLang() { return lang; }

  function boot() {
    var saved = "ar";
    try { saved = localStorage.getItem(KEY) || "ar"; } catch (e) {}
    lang = saved === "en" ? "en" : "ar";
    applyDir();
    if (lang === "en") { busy = true; try { walk(document.body); } catch (e) {} busy = false; }
    /* أي نص جديد بيتحط في الصفحة بيتظبط لوحده — في اللغتين */
    try {
      var obs = new MutationObserver(function (muts) {
        if (busy) return;
        busy = true;
        try {
          for (var i = 0; i < muts.length; i++) {
            var m = muts[i];
            if (m.type === "characterData") trNode(m.target);
            else for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]);
          }
        } catch (e) {}
        busy = false;
      });
      obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    } catch (e) {}
  }

  window.WaneesI18n = {
    setLang: setLang, getLang: getLang, t: t,
    toEn: toEn, toAr: toAr, walk: walk
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
