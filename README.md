# Taxi Plus Palestine — منصة إدارة وحجز رحلات السرفيس في فلسطين

تطبيق ويب متكامل (**Full-Stack Web Application**) متجاوب يعمل على الهواتف الذكية (Android وiPhone عبر المتصفح) وسطح المكتب بواجهة عربية (**RTL**) لإدارة وحجز رحلات التكسي المشترك (السرفيس) بين المحافظات والقرى والمجمعات الفلسطينية.

---

## 1. البنية التقنية والمعمارية
- **الواجهة الأمامية (Frontend)**: React 19 + TypeScript + Tailwind CSS v4 + نمط المستودعات (**Repository Pattern**) لفصل الواجهات (`src/components`) عن طبقة البيانات والخدمات (`src/repositories`, `src/lib`).
- **الخادم وواجهة برمجة التطبيقات (REST API)**: Express (`server.ts`) + تحقق `zod` + توثيق **OpenAPI 3.0.3 / Swagger UI** على المسار `/api/docs`.
- **المصادقة وقاعدة البيانات**: Firebase Authentication + Cloud Firestore مع قواعد أمان صارمة (`firestore.rules`) ومخطط بيانات موثق (`firebase-blueprint.json`).
- **الخرائط والمسارات**: OpenStreetMap عبر **Leaflet**، البحث الجغرافي والعكسي عبر **Nominatim**، وحساب المسار الفعلي والمسافة والزمن عبر **OSRM**.

---

## 2. مخطط قاعدة البيانات (Firestore Schema)
- `users/{uid}`: بيانات الحساب الخاصة (`uid`, `email`, `fullName`, `phone`, `role` بين `passenger | driver`). محمية للمالك والإدارة فقط.
- `drivers/{driverId}`: بيانات مركبة السائق (`vehicleType`, `plateNumber`, `maxSeats`, `availableSeats`, `approvalStatus: pending|approved|suspended`, `isAvailable`, `currentLat`, `currentLng`). يبدأ السائق بحالة `pending` ولا يتفعل تلقائيًا.
- `admins/{uid}`: سجل مسؤولي النظام المعتمدين.
- `regions/{regionId}`: المحافظات والمدن والقرى ومجمعات السرفيس الفلسطينية (بيانات مرجعية جغرافية، بدون أي بيانات مستخدمين وهمية).
- `rides/{rideId}`: سجل الرحلة وحالاتها (`pending`, `accepted`, `rejected`, `in_progress`, `completed`, `cancelled`)، وبيانات السائق بعد القبول.
- `rides/{rideId}/contact/info`: وثيقة معزولة لهاتف الراكب لا يقرؤها إلا الراكب أو السائق المقبول أو الإدارة.
- `ride_requests/{rideId}`: لوحة الطلبات المعلقة الخالية من البيانات الشخصية الحساسة.
- `notifications/{notificationId}`: إشعارات فورية للراكب والسائق.

---

## 3. آلية حساب الإدارة الأول والأمان
- **لا توجد أي كلمة مرور ثابتة أو سر مكشوف في الكود**.
- يتم التحقق من صلاحية الإدارة عبر **Firebase ID Token** الموثق (`email_verified == true`) ومقارنته مع بريد الإدارة المصرح به (`ADMIN_BOOTSTRAP_EMAIL` أو البريد المربوط في `firestore.rules`) أو وجود وثيقة في `admins/{uid}`.
- لا يمكن لأي مستخدم عادي رفع صلاحيته إلى `admin` لا من الواجهة ولا من API ولا عبر Firestore مباشرة.
- **حماية القبول المزدوج**: عند قبول السائق للرحلة عبر `POST /api/v1/rides/:id/accept`، يُنفّذ التعديل عبر Firestore `:commit` ذري مع شرط التزامن المتفائل (`currentDocument: { updateTime }`)؛ مما يمنع قبول الرحلة مرتين من سائقين مختلفين ويرد `409 Conflict` للسائق الثاني.

---

## 4. توثيق REST API
بعد تشغيل الخادم، افتح الرابط التالي في المتصفح:
- واجهة **Swagger UI** التفاعلية: `/api/docs`
- ملف المواصفة **OpenAPI JSON**: `/api/openapi.json`
- فحص جاهزية الخادم: `/api/health`

---

## 5. التثبيت والتشغيل المحلي (Windows / Linux)
1. تثبيت الاعتماديات:
   ```bash
   npm install
   ```
   (أو تشغيل `INSTALL.bat` على نظام ويندوز).
2. تشغيل التطبيق والخادم في وضع التطوير على المنفذ `3000`:
   ```bash
   npm run dev
   ```
   (أو تشغيل `START_PROJECT.bat` على نظام ويندوز).
3. بناء نسخة الإنتاج:
   ```bash
   npm run build
   npm start
   ```

---

## 6. ما يحتاجه المستخدم فقط (إن أردت تخصيصًا إضافيًا)
- لتسجيل الدخول الفوري: **الدخول عبر Google مفعّل وجاهز مباشرة**.
- (اختياري) إذا أردت أيضًا تفعيل الدخول بالبريد وكلمة المرور العادية: افتح Firebase Console → Authentication → Sign-in method → فعّل **Email/Password**.
- عند فتح **لوحة الإدارة** لأول مرة بحساب الإدارة (`malakbatha200@gmail.com`)، يمكنك الضغط على زر **«حفظ المناطق المرجعية في Firestore»** لمزامنة المحافظات والمحطات في قاعدة البيانات.
