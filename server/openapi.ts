export function buildOpenApiSpec(serverUrl: string) {
  return {
    openapi: '3.0.3',
    info: {
      title: 'Taxi Plus Palestine REST API',
      version: '1.0.0',
      description:
        'واجهة برمجة التطبيقات الرسمية لنظام Taxi Plus Palestine لحجز وإدارة رحلات التكسي المشترك (السرفيس) في فلسطين. جميع مسارات التعديل محمية بتحقق Firebase ID Token على الخادم مع عمليات ذرية (Atomic Transactions) لمنع تضارب قبول الرحلات.',
    },
    servers: [
      {
        url: serverUrl || '/',
        description: 'الخادم الرئيسي',
      },
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'Firebase JWT',
          description: 'رمز Firebase Auth ID Token المُرسل في ترويسة Authorization: Bearer <token>',
        },
      },
      schemas: {
        RideStatus: {
          type: 'string',
          enum: ['pending', 'accepted', 'rejected', 'in_progress', 'completed', 'cancelled'],
        },
        CreateRideInput: {
          type: 'object',
          required: [
            'governorateId',
            'originName',
            'originLat',
            'originLng',
            'destinationName',
            'destLat',
            'destLng',
            'seatsRequested',
          ],
          properties: {
            governorateId: { type: 'string', example: 'gov-ramallah' },
            originName: { type: 'string', example: 'مجمع سرفيس رام الله المركزي' },
            originLat: { type: 'number', example: 31.9029 },
            originLng: { type: 'number', example: 35.2062 },
            destinationName: { type: 'string', example: 'مجمع سرفيس نابلس التجاري' },
            destLat: { type: 'number', example: 32.2223 },
            destLng: { type: 'number', example: 35.261 },
            seatsRequested: { type: 'integer', minimum: 1, maximum: 7, example: 2 },
            scheduledTime: { type: 'string', nullable: true, example: '2026-11-22T14:30' },
            notes: { type: 'string', nullable: true, maxLength: 400 },
            distanceKm: { type: 'number', nullable: true },
            estimatedFare: { type: 'number', nullable: true },
          },
        },
        RegisterProfileInput: {
          type: 'object',
          required: ['role', 'fullName', 'phone'],
          properties: {
            role: { type: 'string', enum: ['passenger', 'driver'] },
            fullName: { type: 'string', minLength: 2, maxLength: 100 },
            phone: { type: 'string', minLength: 7, maxLength: 24 },
            vehicleType: { type: 'string', description: 'مطلوب عند التسجيل كسائق' },
            plateNumber: { type: 'string', description: 'مطلوب عند التسجيل كسائق' },
            maxSeats: { type: 'integer', minimum: 1, maximum: 7 },
            governorateId: { type: 'string' },
          },
        },
      },
    },
    paths: {
      '/api/health': {
        get: {
          summary: 'فحص جاهزية الخادم',
          tags: ['System'],
          responses: { '200': { description: 'الخادم يعمل بصورة طبيعية' } },
        },
      },
      '/api/v1/auth/me': {
        get: {
          summary: 'جلب ملف المستخدم الحالي وصلاحياته',
          tags: ['Auth'],
          security: [{ BearerAuth: [] }],
          responses: {
            '200': { description: 'بيانات الحساب والمركبة وصلاحية الإدارة' },
            '401': { description: 'غير مصرح' },
          },
        },
      },
      '/api/v1/auth/register-profile': {
        post: {
          summary: 'إكمال تسجيل حساب راكب أو سائق (يرفض صلاحية Admin)',
          tags: ['Auth'],
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { $ref: '#/components/schemas/RegisterProfileInput' } } },
          },
          responses: {
            '201': { description: 'تم إنشاء الملف الشخصي بنجاح' },
            '400': { description: 'بيانات غير مكتملة أو غير صالحة' },
          },
        },
      },
      '/api/v1/regions': {
        get: {
          summary: 'استعراض المحافظات والبلدات والمحطات الفلسطينية',
          tags: ['Regions'],
          parameters: [
            { name: 'search', in: 'query', schema: { type: 'string' } },
            { name: 'type', in: 'query', schema: { type: 'string' } },
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 50 } },
          ],
          responses: { '200': { description: 'قائمة المناطق المرجعية' } },
        },
        post: {
          summary: 'إضافة منطقة فلسطينية جديدة (للإدارة فقط)',
          tags: ['Admin', 'Regions'],
          security: [{ BearerAuth: [] }],
          responses: { '201': { description: 'تمت إضافة المنطقة' }, '403': { description: 'ممنوع لغير الإدارة' } },
        },
      },
      '/api/v1/regions/seed': {
        post: {
          summary: 'مزامنة بيانات المحافظات والمحطات الفلسطينية المرجعية إلى Firestore (للإدارة فقط)',
          tags: ['Admin', 'Regions'],
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'تمت المزامنة' }, '403': { description: 'ممنوع لغير الإدارة' } },
        },
      },
      '/api/v1/rides': {
        get: {
          summary: 'قائمة الرحلات مع التصفية والتقسيم (Pagination)',
          tags: ['Rides'],
          security: [{ BearerAuth: [] }],
          parameters: [
            { name: 'status', in: 'query', schema: { $ref: '#/components/schemas/RideStatus' } },
            { name: 'governorateId', in: 'query', schema: { type: 'string' } },
            { name: 'dateFrom', in: 'query', schema: { type: 'string' } },
            { name: 'dateTo', in: 'query', schema: { type: 'string' } },
            { name: 'search', in: 'query', schema: { type: 'string' } },
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 15 } },
          ],
          responses: { '200': { description: 'نتائج الرحلات المصفاة' } },
        },
        post: {
          summary: 'إنشاء طلب رحلة جديد من قبل الراكب (1-7 مقاعد)',
          tags: ['Rides'],
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateRideInput' } } },
          },
          responses: {
            '201': { description: 'تم إنشاء طلب الرحلة وحفظه في Firestore ذريًا' },
            '400': { description: 'خطأ في التحقق من المدخلات' },
          },
        },
      },
      '/api/v1/rides/pending': {
        get: {
          summary: 'الطلبات المعلقة المناسبة للسائق المفعّل',
          tags: ['Driver'],
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'قائمة الطلبات المناسبة' }, '403': { description: 'الحساب غير مفعّل' } },
        },
      },
      '/api/v1/rides/{id}/accept': {
        post: {
          summary: 'قبول الرحلة ذريًا (يمنع قبول نفس الرحلة من سائقين مختلفين)',
          tags: ['Driver', 'Rides'],
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            '200': { description: 'تم قبول الرحلة بنجاح' },
            '409': { description: 'تضارب: تم قبول الرحلة مسبقًا من سائق آخر' },
          },
        },
      },
      '/api/v1/rides/{id}/reject': {
        post: {
          summary: 'رفض طلب رحلة',
          tags: ['Driver', 'Rides'],
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'تم رفض الطلب' } },
        },
      },
      '/api/v1/rides/{id}/start': {
        post: {
          summary: 'بدء تنفيذ الرحلة (accepted -> in_progress)',
          tags: ['Driver', 'Rides'],
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'بدأت الرحلة' } },
        },
      },
      '/api/v1/rides/{id}/complete': {
        post: {
          summary: 'إنهاء الرحلة (in_progress -> completed)',
          tags: ['Driver', 'Rides'],
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'اكتملت الرحلة وحُفظت في السجل' } },
        },
      },
      '/api/v1/rides/{id}/cancel': {
        post: {
          summary: 'إلغاء الرحلة من قبل الراكب قبل انطلاقها',
          tags: ['Rides'],
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'تم إلغاء الرحلة' } },
        },
      },
      '/api/v1/driver/availability': {
        patch: {
          summary: 'تغيير حالة توفر السائق (متاح / غير متاح)',
          tags: ['Driver'],
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'تم تحديث التوفر' } },
        },
      },
      '/api/v1/driver/location': {
        patch: {
          summary: 'تحديث الموقع الجغرافي المباشر للسائق والرحلة النشطة',
          tags: ['Driver'],
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'تم تحديث الإحداثيات' } },
        },
      },
      '/api/v1/admin/stats': {
        get: {
          summary: 'إحصائيات حقيقية من قاعدة البيانات للوحة الإدارة',
          tags: ['Admin'],
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'إحصائيات المستخدمين والسائقين والرحلات' } },
        },
      },
      '/api/v1/admin/drivers': {
        get: {
          summary: 'استعراض السائقين والمركبات مع التصفية',
          tags: ['Admin'],
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'قائمة السائقين' } },
        },
      },
      '/api/v1/admin/drivers/{driverId}/approval': {
        patch: {
          summary: 'اعتماد أو إيقاف حساب سائق (للإدارة فقط)',
          tags: ['Admin'],
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'driverId', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'تم تحديث حالة السائق' } },
        },
      },
      '/api/v1/admin/passengers': {
        get: {
          summary: 'استعراض حسابات الركاب (للإدارة فقط)',
          tags: ['Admin'],
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'قائمة الركاب' } },
        },
      },
      '/api/v1/geocode/search': {
        get: {
          summary: 'البحث عن المواقع والعناوين في فلسطين عبر OpenStreetMap Nominatim',
          tags: ['Maps'],
          parameters: [{ name: 'q', in: 'query', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'نتائج البحث الجغرافي' } },
        },
      },
      '/api/v1/geocode/reverse': {
        get: {
          summary: 'تحويل الإحداثيات إلى عنوان نصي عربي عبر Nominatim',
          tags: ['Maps'],
          parameters: [
            { name: 'lat', in: 'query', required: true, schema: { type: 'number' } },
            { name: 'lng', in: 'query', required: true, schema: { type: 'number' } },
          ],
          responses: { '200': { description: 'العنوان المستخرج' } },
        },
      },
      '/api/v1/route': {
        get: {
          summary: 'حساب مسار القيادة الفعلي والمسافة والزمن عبر OSRM',
          tags: ['Maps'],
          parameters: [
            { name: 'fromLat', in: 'query', required: true, schema: { type: 'number' } },
            { name: 'fromLng', in: 'query', required: true, schema: { type: 'number' } },
            { name: 'toLat', in: 'query', required: true, schema: { type: 'number' } },
            { name: 'toLng', in: 'query', required: true, schema: { type: 'number' } },
          ],
          responses: { '200': { description: 'إحداثيات المسار والمسافة والتعرفة التقديرية' } },
        },
      },
    },
  };
}
