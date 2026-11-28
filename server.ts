import express, { Request, Response, NextFunction } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { z } from 'zod';
import swaggerUi from 'swagger-ui-express';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';
import {
  firebaseConfig,
  getFirestoreDoc,
  runFirestoreQuery,
  commitFirestoreWrites,
  FirestoreRestError,
} from './server/firestoreRest.ts';
import { PALESTINE_REFERENCE_REGIONS } from './server/palestineRegions.ts';
import { buildOpenApiSpec } from './server/openapi.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const ADMIN_BOOTSTRAP_EMAIL = (process.env.ADMIN_BOOTSTRAP_EMAIL || 'malakbatha200@gmail.com').toLowerCase();

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

interface AuthenticatedRequest extends Request {
  user?: {
    uid: string;
    email: string;
    emailVerified: boolean;
    idToken: string;
    isAdmin: boolean;
  };
}

function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

function isValidSafeId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

// ---------------------------------------------------------
// Middleware: Verify Firebase ID Token (Zero IAM required)
// ---------------------------------------------------------
async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'مطلوب تسجيل الدخول لإتمام هذه العملية.' });
    return;
  }

  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    res.status(401).json({ error: 'رمز المصادقة فارغ.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = (decoded.email || '').toLowerCase();
    const emailVerified = Boolean(decoded.email_verified);

    if (!emailVerified) {
      res.status(403).json({ error: 'يرجى توثيق البريد الإلكتروني أولاً قبل المتابعة.' });
      return;
    }

    let isAdmin = email === ADMIN_BOOTSTRAP_EMAIL;
    if (!isAdmin) {
      try {
        const adminDoc = await getFirestoreDoc(`admins/${decoded.uid}`, idToken);
        if (adminDoc) isAdmin = true;
      } catch {
        // Not an admin
      }
    }

    req.user = {
      uid: decoded.uid,
      email,
      emailVerified,
      idToken,
      isAdmin,
    };
    next();
  } catch (err: any) {
    res.status(401).json({
      error: 'انتهت صلاحية الجلسة أو رمز المصادقة غير صالح.',
      details: err?.message,
    });
  }
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user?.isAdmin) {
    res.status(403).json({ error: 'هذه العملية متاحة لحساب الإدارة المصرح به فقط.' });
    return;
  }
  next();
}

function handleApiError(res: Response, err: unknown) {
  if (err instanceof FirestoreRestError) {
    if (err.code === 'ABORTED' || err.code === 'FAILED_PRECONDITION' || err.status === 409) {
      res.status(409).json({ error: 'تم تعديل حالة السجل مسبقًا من عملية أخرى (تضارب متزامن).', code: err.code });
      return;
    }
    if (err.status === 403 || err.code === 'PERMISSION_DENIED') {
      res.status(403).json({ error: 'تم رفض العملية بواسطة قواعد أمان قاعدة البيانات.', code: err.code });
      return;
    }
    res.status(err.status >= 400 ? err.status : 500).json({ error: err.message, code: err.code });
    return;
  }
  const msg = err instanceof Error ? err.message : 'حدث خطأ غير متوقع في الخادم.';
  res.status(500).json({ error: msg });
}

// ---------------------------------------------------------
// Geocoding & Routing In-Memory Cache (Respects Nominatim / OSRM Limits)
// ---------------------------------------------------------
const geoCache = new Map<string, { expiresAt: number; data: unknown }>();
const GEO_TTL_MS = 5 * 60 * 1000;

function getCachedGeo<T>(key: string): T | null {
  const entry = geoCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    geoCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCachedGeo(key: string, data: unknown) {
  if (geoCache.size > 200) {
    const oldest = geoCache.keys().next().value;
    if (oldest) geoCache.delete(oldest);
  }
  geoCache.set(key, { expiresAt: Date.now() + GEO_TTL_MS, data });
}

function calculateHaversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function estimateSharedTaxiFare(distanceKm: number, seats: number): number {
  const basePerSeat = Math.max(5, Math.round(4 + distanceKm * 0.65));
  return basePerSeat * Math.max(1, Math.min(7, seats));
}

// ---------------------------------------------------------
// Validation Schemas
// ---------------------------------------------------------
const RegisterProfileSchema = z.object({
  role: z.enum(['passenger', 'driver']),
  fullName: z.string().trim().min(2, 'الاسم الكامل مطلوب (حرفان على الأقل)').max(100),
  phone: z
    .string()
    .trim()
    .regex(/^[+0-9\-\s]{7,24}$/, 'رقم الهاتف غير صالح (أدخل 7 إلى 24 رقمًا)'),
  vehicleType: z.string().trim().min(2).max(80).optional(),
  plateNumber: z.string().trim().min(2).max(30).optional(),
  maxSeats: z.number().int().min(1).max(7).optional(),
  governorateId: z.string().trim().max(128).optional(),
});

const CreateRideSchema = z.object({
  governorateId: z.string().trim().min(1, 'يرجى اختيار المحافظة أو المنطقة').max(128),
  originName: z.string().trim().min(2, 'يرجى تحديد نقطة الانطلاق').max(200),
  originLat: z.number().min(29).max(34),
  originLng: z.number().min(33.5).max(36.5),
  destinationName: z.string().trim().min(2, 'يرجى تحديد الوجهة').max(200),
  destLat: z.number().min(29).max(34),
  destLng: z.number().min(33.5).max(36.5),
  seatsRequested: z.number().int().min(1, 'الحد الأدنى مقعد واحد').max(7, 'الحد الأقصى 7 مقاعد'),
  scheduledTime: z.string().trim().max(64).nullable().optional(),
  notes: z.string().trim().max(400).nullable().optional(),
  distanceKm: z.number().min(0).max(500).nullable().optional(),
  estimatedFare: z.number().min(0).max(5000).nullable().optional(),
});

const CreateRegionSchema = z.object({
  id: z.string().trim().min(2).max(128).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  nameAr: z.string().trim().min(2).max(100),
  nameEn: z.string().trim().min(2).max(100),
  governorateAr: z.string().trim().min(2).max(80),
  type: z.enum(['governorate', 'city', 'town', 'village', 'station']),
  lat: z.number().min(29).max(34),
  lng: z.number().min(33.5).max(36.5),
  isActive: z.boolean().default(true),
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  // OpenAPI & Swagger Documentation
  app.get('/api/openapi.json', (req, res) => {
    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.headers['x-forwarded-host'] || req.get('host') || `localhost:${PORT}`;
    res.json(buildOpenApiSpec(`${protocol}://${host}`));
  });

  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(undefined, {
      swaggerOptions: { url: '/api/openapi.json' },
      customSiteTitle: 'توثيق واجهة برمجة تطبيقات Taxi Plus Palestine',
    })
  );

  // Health Check
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'Taxi Plus Palestine API',
      projectId: firebaseConfig.projectId,
      timestamp: new Date().toISOString(),
    });
  });

  // Download full project ZIP
  app.get('/Taxi_Plus_Palestine.zip', (_req, res) => {
    const zipPath = path.resolve(process.cwd(), 'public', 'Taxi_Plus_Palestine.zip');
    if (!fs.existsSync(zipPath)) {
      res.status(404).json({ error: 'ملف الأرشيف غير متوفر.' });
      return;
    }
    res.download(zipPath, 'Taxi_Plus_Palestine.zip');
  });

  // ---------------------------------------------------------
  // Auth & Profile Endpoints
  // ---------------------------------------------------------
  app.get('/api/v1/auth/me', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { uid, email, isAdmin, idToken } = req.user!;
      const userProfile = await getFirestoreDoc(`users/${uid}`, idToken);
      const driverProfile = await getFirestoreDoc(`drivers/${uid}`, idToken);

      res.json({
        uid,
        email,
        isAdmin,
        userProfile,
        driverProfile,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/v1/auth/register-profile', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = RegisterProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'بيانات التسجيل غير مكتملة أو غير صالحة.',
        });
        return;
      }

      const data = parsed.data;
      const { uid, email, idToken } = req.user!;

      if (data.role === 'driver') {
        if (!data.vehicleType || !data.plateNumber || !data.maxSeats) {
          res.status(400).json({
            error: 'بيانات المركبة مطلوبة لحساب السائق (نوع المركبة، رقم اللوحة، عدد المقاعد من 1 إلى 7).',
          });
          return;
        }
      }

      const existingUser = await getFirestoreDoc(`users/${uid}`, idToken);
      if (existingUser) {
        res.status(409).json({ error: 'الملف الشخصي مسجل بالفعل لهذا الحساب.' });
        return;
      }

      const writes: Parameters<typeof commitFirestoreWrites>[0] = [
        {
          collectionPath: `users/${uid}`,
          fields: {
            uid,
            email,
            fullName: data.fullName,
            phone: data.phone,
            role: data.role,
          },
          serverTimestamps: ['createdAt', 'updatedAt'],
          precondition: { exists: false },
        },
      ];

      if (data.role === 'driver') {
        const seats = data.maxSeats!;
        writes.push({
          collectionPath: `drivers/${uid}`,
          fields: {
            driverId: uid,
            fullName: data.fullName,
            vehicleType: data.vehicleType!,
            plateNumber: data.plateNumber!,
            maxSeats: seats,
            availableSeats: seats,
            approvalStatus: 'pending',
            isAvailable: false,
            governorateId: data.governorateId || '',
            currentLat: null,
            currentLng: null,
            locationUpdatedAt: null,
          },
          serverTimestamps: ['createdAt', 'updatedAt'],
          precondition: { exists: false },
        });
      }

      await commitFirestoreWrites(writes, idToken);
      const userProfile = await getFirestoreDoc(`users/${uid}`, idToken);
      const driverProfile = data.role === 'driver' ? await getFirestoreDoc(`drivers/${uid}`, idToken) : null;

      res.status(201).json({
        message:
          data.role === 'driver'
            ? 'تم تسجيل حساب السائق بنجاح، وهو بانتظار موافقة وتفعيل الإدارة.'
            : 'تم إنشاء حساب الراكب بنجاح.',
        userProfile,
        driverProfile,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // ---------------------------------------------------------
  // Regions Reference Endpoints
  // ---------------------------------------------------------
  app.get('/api/v1/regions', async (req, res) => {
    try {
      const search = String(req.query.search || '').trim().toLowerCase();
      const typeFilter = String(req.query.type || '').trim();
      const includeInactive = req.query.includeInactive === 'true';
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(100, Math.max(1, Number(req.query.limit || 60)));

      let firestoreRegions: any[] = [];
      let seededInFirestore = true;
      try {
        firestoreRegions = await runFirestoreQuery({
          collectionId: 'regions',
          limit: 200,
        });
      } catch {
        firestoreRegions = [];
      }

      if (firestoreRegions.length === 0) {
        seededInFirestore = false;
        firestoreRegions = PALESTINE_REFERENCE_REGIONS.map((r) => ({ ...r }));
      }

      let filtered = firestoreRegions.filter((r) => (includeInactive ? true : r.isActive !== false));
      if (typeFilter) {
        filtered = filtered.filter((r) => r.type === typeFilter);
      }
      if (search) {
        filtered = filtered.filter(
          (r) =>
            String(r.nameAr || '').toLowerCase().includes(search) ||
            String(r.nameEn || '').toLowerCase().includes(search) ||
            String(r.governorateAr || '').toLowerCase().includes(search)
        );
      }

      filtered.sort((a, b) => String(a.nameAr).localeCompare(String(b.nameAr), 'ar'));
      const total = filtered.length;
      const start = (page - 1) * limit;
      const items = filtered.slice(start, start + limit);

      res.json({
        items,
        total,
        page,
        limit,
        seededInFirestore,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/v1/regions/seed', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const idToken = req.user!.idToken;
      const existing = await runFirestoreQuery({ collectionId: 'regions', limit: 200 }, idToken);
      const existingIds = new Set(existing.map((r: any) => r.id));

      const toCreate = PALESTINE_REFERENCE_REGIONS.filter((r) => !existingIds.has(r.id));
      if (toCreate.length === 0) {
        res.json({ message: 'جميع المناطق المرجعية الفلسطينية موجودة مسبقًا في قاعدة البيانات.', inserted: 0 });
        return;
      }

      // Commit in batches of 20
      for (let i = 0; i < toCreate.length; i += 20) {
        const chunk = toCreate.slice(i, i + 20);
        await commitFirestoreWrites(
          chunk.map((r) => ({
            collectionPath: `regions/${r.id}`,
            fields: { ...r },
            serverTimestamps: ['createdAt', 'updatedAt'],
            precondition: { exists: false },
          })),
          idToken
        );
      }

      res.json({
        message: `تمت مزامنة ${toCreate.length} منطقة ومحافظة فلسطينية مرجعية في Firestore.`,
        inserted: toCreate.length,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/v1/regions', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = CreateRegionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات المنطقة غير صالحة.' });
        return;
      }
      const data = parsed.data;
      const regionId = data.id || generateId('reg');
      await commitFirestoreWrites(
        [
          {
            collectionPath: `regions/${regionId}`,
            fields: {
              id: regionId,
              nameAr: data.nameAr,
              nameEn: data.nameEn,
              governorateAr: data.governorateAr,
              type: data.type,
              lat: data.lat,
              lng: data.lng,
              isActive: data.isActive,
            },
            serverTimestamps: ['createdAt', 'updatedAt'],
            precondition: { exists: false },
          },
        ],
        req.user!.idToken
      );

      const created = await getFirestoreDoc(`regions/${regionId}`, req.user!.idToken);
      res.status(201).json({ region: created });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.patch('/api/v1/regions/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const regionId = String(req.params.id || '');
      if (!isValidSafeId(regionId)) {
        res.status(400).json({ error: 'معرف المنطقة غير صالح.' });
        return;
      }

      const existing = await getFirestoreDoc<any>(`regions/${regionId}`, req.user!.idToken);
      if (!existing) {
        res.status(404).json({ error: 'المنطقة غير موجودة.' });
        return;
      }

      const PatchSchema = z.object({
        nameAr: z.string().trim().min(2).max(100).optional(),
        nameEn: z.string().trim().min(2).max(100).optional(),
        governorateAr: z.string().trim().min(2).max(80).optional(),
        type: z.enum(['governorate', 'city', 'town', 'village', 'station']).optional(),
        lat: z.number().min(29).max(34).optional(),
        lng: z.number().min(33.5).max(36.5).optional(),
        isActive: z.boolean().optional(),
      });
      const parsed = PatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'بيانات التحديث غير صالحة.' });
        return;
      }

      const merged = {
        id: existing.id,
        nameAr: parsed.data.nameAr ?? existing.nameAr,
        nameEn: parsed.data.nameEn ?? existing.nameEn,
        governorateAr: parsed.data.governorateAr ?? existing.governorateAr,
        type: parsed.data.type ?? existing.type,
        lat: parsed.data.lat ?? existing.lat,
        lng: parsed.data.lng ?? existing.lng,
        isActive: parsed.data.isActive ?? existing.isActive,
      };

      await commitFirestoreWrites(
        [
          {
            collectionPath: `regions/${regionId}`,
            fields: merged,
            updateMask: ['nameAr', 'nameEn', 'governorateAr', 'type', 'lat', 'lng', 'isActive'],
            serverTimestamps: ['updatedAt'],
            precondition: { exists: true },
          },
        ],
        req.user!.idToken
      );

      const updated = await getFirestoreDoc(`regions/${regionId}`, req.user!.idToken);
      res.json({ region: updated });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // ---------------------------------------------------------
  // Rides Endpoints (With Atomic Preconditions)
  // ---------------------------------------------------------
  app.post('/api/v1/rides', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = CreateRideSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الرحلة غير مكتملة.' });
        return;
      }

      const { uid, idToken } = req.user!;
      const userProfile = await getFirestoreDoc<any>(`users/${uid}`, idToken);
      if (!userProfile) {
        res.status(400).json({ error: 'يرجى إكمال بيانات حسابك الشخصي أولاً قبل طلب رحلة.' });
        return;
      }

      const input = parsed.data;
      if (
        Math.abs(input.originLat - input.destLat) < 0.0002 &&
        Math.abs(input.originLng - input.destLng) < 0.0002
      ) {
        res.status(400).json({ error: 'يجب أن تختلف الوجهة عن نقطة الانطلاق.' });
        return;
      }

      const distanceKm =
        typeof input.distanceKm === 'number'
          ? Number(input.distanceKm.toFixed(2))
          : Number(calculateHaversineKm(input.originLat, input.originLng, input.destLat, input.destLng).toFixed(2));
      const estimatedFare =
        typeof input.estimatedFare === 'number'
          ? Number(input.estimatedFare.toFixed(2))
          : estimateSharedTaxiFare(distanceKm, input.seatsRequested);

      const rideId = generateId('ride');
      const notifId = generateId('notif');

      await commitFirestoreWrites(
        [
          {
            collectionPath: `rides/${rideId}`,
            fields: {
              id: rideId,
              passengerId: uid,
              passengerName: userProfile.fullName,
              driverId: null,
              driverName: null,
              driverPhone: null,
              vehicleType: null,
              plateNumber: null,
              governorateId: input.governorateId,
              originName: input.originName,
              originLat: input.originLat,
              originLng: input.originLng,
              destinationName: input.destinationName,
              destLat: input.destLat,
              destLng: input.destLng,
              seatsRequested: input.seatsRequested,
              scheduledTime: input.scheduledTime || null,
              notes: input.notes || null,
              distanceKm,
              estimatedFare,
              status: 'pending',
              driverLat: null,
              driverLng: null,
              driverLocationUpdatedAt: null,
              rejectedByDriverIds: [],
              cancellationReason: null,
            },
            serverTimestamps: ['createdAt', 'updatedAt'],
            precondition: { exists: false },
          },
          {
            collectionPath: `rides/${rideId}/contact/info`,
            fields: {
              passengerId: uid,
              passengerPhone: userProfile.phone,
            },
            serverTimestamps: ['createdAt', 'updatedAt'],
            precondition: { exists: false },
          },
          {
            collectionPath: `ride_requests/${rideId}`,
            fields: {
              rideId,
              passengerId: uid,
              governorateId: input.governorateId,
              originName: input.originName,
              originLat: input.originLat,
              originLng: input.originLng,
              destinationName: input.destinationName,
              destLat: input.destLat,
              destLng: input.destLng,
              seatsRequested: input.seatsRequested,
              distanceKm,
              estimatedFare,
              scheduledTime: input.scheduledTime || null,
              notes: input.notes || null,
              status: 'pending',
            },
            serverTimestamps: ['createdAt', 'updatedAt'],
            precondition: { exists: false },
          },
          {
            collectionPath: `notifications/${notifId}`,
            fields: {
              id: notifId,
              recipientId: uid,
              rideId,
              title: 'تم استلام طلب الرحلة',
              body: `طلبك من ${input.originName} إلى ${input.destinationName} (${input.seatsRequested} مقعد) بانتظار قبول أحد السائقين.`,
              type: 'ride_created',
              isRead: false,
            },
            serverTimestamps: ['createdAt', 'updatedAt'],
            precondition: { exists: false },
          },
        ],
        idToken
      );

      const createdRide = await getFirestoreDoc(`rides/${rideId}`, idToken);
      res.status(201).json({ ride: createdRide });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.get('/api/v1/rides', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { uid, isAdmin, idToken } = req.user!;
      const roleView = String(req.query.roleView || (isAdmin ? 'admin' : 'passenger'));
      const statusFilter = String(req.query.status || '').trim();
      const governorateFilter = String(req.query.governorateId || '').trim();
      const dateFrom = String(req.query.dateFrom || '').trim();
      const dateTo = String(req.query.dateTo || '').trim();
      const search = String(req.query.search || '').trim().toLowerCase();
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(50, Math.max(1, Number(req.query.limit || 15)));

      let rides: any[] = [];
      if (isAdmin && roleView === 'admin') {
        rides = await runFirestoreQuery(
          {
            collectionId: 'rides',
            orderBy: [{ field: 'createdAt', direction: 'DESCENDING' }],
            limit: 200,
          },
          idToken
        );
      } else if (roleView === 'driver') {
        rides = await runFirestoreQuery(
          {
            collectionId: 'rides',
            where: [{ field: 'driverId', op: 'EQUAL', value: uid }],
            limit: 100,
          },
          idToken
        );
      } else {
        rides = await runFirestoreQuery(
          {
            collectionId: 'rides',
            where: [{ field: 'passengerId', op: 'EQUAL', value: uid }],
            limit: 100,
          },
          idToken
        );
      }

      rides.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

      let filtered = rides;
      if (statusFilter) {
        filtered = filtered.filter((r) => r.status === statusFilter);
      }
      if (governorateFilter) {
        filtered = filtered.filter((r) => r.governorateId === governorateFilter);
      }
      if (dateFrom) {
        filtered = filtered.filter((r) => String(r.createdAt || '').slice(0, 10) >= dateFrom);
      }
      if (dateTo) {
        filtered = filtered.filter((r) => String(r.createdAt || '').slice(0, 10) <= dateTo);
      }
      if (search) {
        filtered = filtered.filter(
          (r) =>
            String(r.originName || '').toLowerCase().includes(search) ||
            String(r.destinationName || '').toLowerCase().includes(search) ||
            String(r.passengerName || '').toLowerCase().includes(search) ||
            String(r.driverName || '').toLowerCase().includes(search) ||
            String(r.id || '').toLowerCase().includes(search)
        );
      }

      const total = filtered.length;
      const start = (page - 1) * limit;
      const items = filtered.slice(start, start + limit);

      res.json({ items, total, page, limit });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.get('/api/v1/rides/pending', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { uid, idToken } = req.user!;
      const driver = await getFirestoreDoc<any>(`drivers/${uid}`, idToken);
      if (!driver || driver.approvalStatus !== 'approved') {
        res.status(403).json({ error: 'حساب السائق غير مفعّل بعد من قبل الإدارة.' });
        return;
      }

      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(50, Math.max(1, Number(req.query.limit || 15)));

      const openRequests = await runFirestoreQuery<any>(
        {
          collectionId: 'ride_requests',
          where: [{ field: 'status', op: 'EQUAL', value: 'pending' }],
          limit: 80,
        },
        idToken
      );

      // Filter by seat capacity & optional governorate preference
      const suitable = openRequests
        .filter((r) => r.seatsRequested <= driver.availableSeats)
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

      const total = suitable.length;
      const start = (page - 1) * limit;
      const items = suitable.slice(start, start + limit);

      res.json({ items, total, page, limit });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Atomic Ride Acceptance (Prevents Double Acceptance!)
  app.post('/api/v1/rides/:id/accept', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const rideId = String(req.params.id || '');
      if (!isValidSafeId(rideId)) {
        res.status(400).json({ error: 'معرف الرحلة غير صالح.' });
        return;
      }

      const { uid, idToken } = req.user!;
      const [driverUser, driver, ride, rideReq] = await Promise.all([
        getFirestoreDoc<any>(`users/${uid}`, idToken),
        getFirestoreDoc<any>(`drivers/${uid}`, idToken),
        getFirestoreDoc<any>(`rides/${rideId}`, idToken),
        getFirestoreDoc<any>(`ride_requests/${rideId}`, idToken),
      ]);

      if (!driver || !driverUser) {
        res.status(403).json({ error: 'هذا الحساب غير مسجل كسائق.' });
        return;
      }
      if (driver.approvalStatus !== 'approved') {
        res.status(403).json({ error: 'حساب السائق لم يتم تفعيله من الإدارة بعد.' });
        return;
      }
      if (!driver.isAvailable) {
        res.status(400).json({ error: 'يجب تفعيل حالة التوفر إلى "متاح" قبل قبول الطلبات.' });
        return;
      }
      if (!ride) {
        res.status(404).json({ error: 'طلب الرحلة غير موجود.' });
        return;
      }
      if (ride.status !== 'pending' || ride.driverId) {
        res.status(409).json({ error: 'عذرًا، تم قبول هذه الرحلة أو إغلاقها بالفعل.' });
        return;
      }
      if (driver.availableSeats < ride.seatsRequested) {
        res.status(400).json({
          error: `عدد المقاعد المتاحة في مركبتك (${driver.availableSeats}) أقل من المقاعد المطلوبة (${ride.seatsRequested}).`,
        });
        return;
      }

      const notifId = generateId('notif');
      const remainingSeats = Math.max(0, driver.availableSeats - ride.seatsRequested);

      const writes: Parameters<typeof commitFirestoreWrites>[0] = [
        {
          collectionPath: `rides/${rideId}`,
          fields: {
            status: 'accepted',
            driverId: uid,
            driverName: driver.fullName,
            driverPhone: driverUser.phone,
            vehicleType: driver.vehicleType,
            plateNumber: driver.plateNumber,
          },
          updateMask: ['status', 'driverId', 'driverName', 'driverPhone', 'vehicleType', 'plateNumber'],
          serverTimestamps: ['updatedAt'],
          // Optimistic concurrency lock via exact updateTime!
          precondition: ride._updateTime ? { updateTime: ride._updateTime } : { exists: true },
        },
        {
          collectionPath: `drivers/${uid}`,
          fields: {
            availableSeats: remainingSeats,
          },
          updateMask: ['availableSeats'],
          serverTimestamps: ['updatedAt'],
          precondition: driver._updateTime ? { updateTime: driver._updateTime } : { exists: true },
        },
        {
          collectionPath: `notifications/${notifId}`,
          fields: {
            id: notifId,
            recipientId: ride.passengerId,
            rideId,
            title: 'تم قبول طلب رحلتك',
            body: `قبل السائق ${driver.fullName} (${driver.vehicleType} - لوحة ${driver.plateNumber}) رحلتك من ${ride.originName} إلى ${ride.destinationName}.`,
            type: 'ride_accepted',
            isRead: false,
          },
          serverTimestamps: ['createdAt', 'updatedAt'],
          precondition: { exists: false },
        },
      ];

      if (rideReq) {
        writes.push({
          collectionPath: `ride_requests/${rideId}`,
          fields: { status: 'closed' },
          updateMask: ['status'],
          serverTimestamps: ['updatedAt'],
          precondition: rideReq._updateTime ? { updateTime: rideReq._updateTime } : { exists: true },
        });
      }

      await commitFirestoreWrites(writes, idToken);
      const updatedRide = await getFirestoreDoc(`rides/${rideId}`, idToken);
      let passengerContact = null;
      try {
        passengerContact = await getFirestoreDoc(`rides/${rideId}/contact/info`, idToken);
      } catch {
        passengerContact = null;
      }

      res.json({
        message: 'تم قبول الرحلة وحجز المقاعد بنجاح.',
        ride: updatedRide,
        passengerPhone: (passengerContact as any)?.passengerPhone || null,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/v1/rides/:id/reject', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const rideId = String(req.params.id || '');
      if (!isValidSafeId(rideId)) {
        res.status(400).json({ error: 'معرف الرحلة غير صالح.' });
        return;
      }

      const reason = String(req.body?.reason || '').trim().slice(0, 240) || 'اعتذر السائق عن تنفيذ الطلب';
      const { uid, idToken } = req.user!;
      const [driver, ride, rideReq] = await Promise.all([
        getFirestoreDoc<any>(`drivers/${uid}`, idToken),
        getFirestoreDoc<any>(`rides/${rideId}`, idToken),
        getFirestoreDoc<any>(`ride_requests/${rideId}`, idToken),
      ]);

      if (!driver || driver.approvalStatus !== 'approved') {
        res.status(403).json({ error: 'حساب السائق غير مفعّل.' });
        return;
      }
      if (!ride) {
        res.status(404).json({ error: 'الرحلة غير موجودة.' });
        return;
      }
      if (ride.status !== 'pending' && !(ride.status === 'accepted' && ride.driverId === uid)) {
        res.status(400).json({ error: 'لا يمكن رفض هذه الرحلة في حالتها الحالية.' });
        return;
      }

      const prevRejected: string[] = Array.isArray(ride.rejectedByDriverIds) ? ride.rejectedByDriverIds : [];
      const nextRejected = prevRejected.includes(uid) ? prevRejected : [...prevRejected, uid].slice(0, 20);
      const notifId = generateId('notif');

      const writes: Parameters<typeof commitFirestoreWrites>[0] = [
        {
          collectionPath: `rides/${rideId}`,
          fields: {
            status: 'rejected',
            rejectedByDriverIds: nextRejected,
            cancellationReason: reason,
          },
          updateMask: ['status', 'rejectedByDriverIds', 'cancellationReason'],
          serverTimestamps: ['updatedAt'],
          precondition: ride._updateTime ? { updateTime: ride._updateTime } : { exists: true },
        },
        {
          collectionPath: `notifications/${notifId}`,
          fields: {
            id: notifId,
            recipientId: ride.passengerId,
            rideId,
            title: 'تم رفض طلب الرحلة',
            body: `تعذر قبول طلبك من ${ride.originName} إلى ${ride.destinationName}: ${reason}`,
            type: 'ride_rejected',
            isRead: false,
          },
          serverTimestamps: ['createdAt', 'updatedAt'],
          precondition: { exists: false },
        },
      ];

      if (ride.status === 'accepted' && ride.driverId === uid) {
        const restoredSeats = Math.min(driver.maxSeats, driver.availableSeats + ride.seatsRequested);
        writes.push({
          collectionPath: `drivers/${uid}`,
          fields: { availableSeats: restoredSeats },
          updateMask: ['availableSeats'],
          serverTimestamps: ['updatedAt'],
          precondition: { exists: true },
        });
      }

      if (rideReq && rideReq.status !== 'closed') {
        writes.push({
          collectionPath: `ride_requests/${rideId}`,
          fields: { status: 'closed' },
          updateMask: ['status'],
          serverTimestamps: ['updatedAt'],
          precondition: { exists: true },
        });
      }

      await commitFirestoreWrites(writes, idToken);
      const updated = await getFirestoreDoc(`rides/${rideId}`, idToken);
      res.json({ message: 'تم رفض طلب الرحلة.', ride: updated });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/v1/rides/:id/start', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const rideId = String(req.params.id || '');
      if (!isValidSafeId(rideId)) {
        res.status(400).json({ error: 'معرف الرحلة غير صالح.' });
        return;
      }

      const { uid, idToken } = req.user!;
      const ride = await getFirestoreDoc<any>(`rides/${rideId}`, idToken);
      if (!ride) {
        res.status(404).json({ error: 'الرحلة غير موجودة.' });
        return;
      }
      if (ride.driverId !== uid) {
        res.status(403).json({ error: 'السائق المعيّن فقط يمكنه بدء هذه الرحلة.' });
        return;
      }
      if (ride.status !== 'accepted') {
        res.status(400).json({ error: 'لا يمكن بدء الرحلة إلا بعد قبولها.' });
        return;
      }

      const notifId = generateId('notif');
      await commitFirestoreWrites(
        [
          {
            collectionPath: `rides/${rideId}`,
            fields: { status: 'in_progress' },
            updateMask: ['status'],
            serverTimestamps: ['updatedAt'],
            precondition: ride._updateTime ? { updateTime: ride._updateTime } : { exists: true },
          },
          {
            collectionPath: `notifications/${notifId}`,
            fields: {
              id: notifId,
              recipientId: ride.passengerId,
              rideId,
              title: 'انطلقت رحلتك الآن',
              body: `بدأ السائق ${ride.driverName} رحلتك إلى ${ride.destinationName}.`,
              type: 'ride_started',
              isRead: false,
            },
            serverTimestamps: ['createdAt', 'updatedAt'],
            precondition: { exists: false },
          },
        ],
        idToken
      );

      const updated = await getFirestoreDoc(`rides/${rideId}`, idToken);
      res.json({ message: 'تم بدء الرحلة بنجاح.', ride: updated });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/v1/rides/:id/complete', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const rideId = String(req.params.id || '');
      if (!isValidSafeId(rideId)) {
        res.status(400).json({ error: 'معرف الرحلة غير صالح.' });
        return;
      }

      const { uid, idToken } = req.user!;
      const [ride, driver] = await Promise.all([
        getFirestoreDoc<any>(`rides/${rideId}`, idToken),
        getFirestoreDoc<any>(`drivers/${uid}`, idToken),
      ]);

      if (!ride) {
        res.status(404).json({ error: 'الرحلة غير موجودة.' });
        return;
      }
      if (ride.driverId !== uid) {
        res.status(403).json({ error: 'السائق المعيّن فقط يمكنه إنهاء هذه الرحلة.' });
        return;
      }
      if (ride.status !== 'in_progress') {
        res.status(400).json({ error: 'لا يمكن إنهاء الرحلة إلا وهي في حالة التنفيذ.' });
        return;
      }

      const notifId = generateId('notif');
      const writes: Parameters<typeof commitFirestoreWrites>[0] = [
        {
          collectionPath: `rides/${rideId}`,
          fields: { status: 'completed' },
          updateMask: ['status'],
          serverTimestamps: ['updatedAt'],
          precondition: ride._updateTime ? { updateTime: ride._updateTime } : { exists: true },
        },
        {
          collectionPath: `notifications/${notifId}`,
          fields: {
            id: notifId,
            recipientId: ride.passengerId,
            rideId,
            title: 'اكتملت رحلتك بنجاح',
            body: `وصلت رحلتك إلى ${ride.destinationName} وتم حفظها في سجل الرحلات.`,
            type: 'ride_completed',
            isRead: false,
          },
          serverTimestamps: ['createdAt', 'updatedAt'],
          precondition: { exists: false },
        },
      ];

      if (driver) {
        const restoredSeats = Math.min(driver.maxSeats, driver.availableSeats + ride.seatsRequested);
        writes.push({
          collectionPath: `drivers/${uid}`,
          fields: { availableSeats: restoredSeats },
          updateMask: ['availableSeats'],
          serverTimestamps: ['updatedAt'],
          precondition: { exists: true },
        });
      }

      await commitFirestoreWrites(writes, idToken);
      const updated = await getFirestoreDoc(`rides/${rideId}`, idToken);
      res.json({ message: 'تم إنهاء الرحلة وحفظها في السجل.', ride: updated });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/v1/rides/:id/cancel', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const rideId = String(req.params.id || '');
      if (!isValidSafeId(rideId)) {
        res.status(400).json({ error: 'معرف الرحلة غير صالح.' });
        return;
      }

      const reason = String(req.body?.reason || '').trim().slice(0, 240) || 'تم الإلغاء بناءً على طلب الراكب';
      const { uid, isAdmin, idToken } = req.user!;
      const [ride, rideReq] = await Promise.all([
        getFirestoreDoc<any>(`rides/${rideId}`, idToken),
        getFirestoreDoc<any>(`ride_requests/${rideId}`, idToken),
      ]);

      if (!ride) {
        res.status(404).json({ error: 'الرحلة غير موجودة.' });
        return;
      }
      if (ride.passengerId !== uid && !isAdmin) {
        res.status(403).json({ error: 'لا تملك صلاحية إلغاء هذه الرحلة.' });
        return;
      }
      if (!['pending', 'accepted'].includes(ride.status)) {
        res.status(400).json({ error: 'لا يمكن إلغاء الرحلة بعد انطلاقها أو اكتمالها.' });
        return;
      }

      const writes: Parameters<typeof commitFirestoreWrites>[0] = [
        {
          collectionPath: `rides/${rideId}`,
          fields: {
            status: 'cancelled',
            cancellationReason: reason,
          },
          updateMask: ['status', 'cancellationReason'],
          serverTimestamps: ['updatedAt'],
          precondition: ride._updateTime ? { updateTime: ride._updateTime } : { exists: true },
        },
      ];

      if (rideReq && rideReq.status !== 'closed') {
        writes.push({
          collectionPath: `ride_requests/${rideId}`,
          fields: { status: 'closed' },
          updateMask: ['status'],
          serverTimestamps: ['updatedAt'],
          precondition: { exists: true },
        });
      }

      if (ride.driverId) {
        const notifId = generateId('notif');
        writes.push({
          collectionPath: `notifications/${notifId}`,
          fields: {
            id: notifId,
            recipientId: ride.driverId,
            rideId,
            title: 'تم إلغاء الرحلة من الراكب',
            body: `قام الراكب ${ride.passengerName} بإلغاء الرحلة (${ride.originName} → ${ride.destinationName}).`,
            type: 'ride_cancelled',
            isRead: false,
          },
          serverTimestamps: ['createdAt', 'updatedAt'],
          precondition: { exists: false },
        });
      }

      await commitFirestoreWrites(writes, idToken);
      const updated = await getFirestoreDoc(`rides/${rideId}`, idToken);
      res.json({ message: 'تم إلغاء الرحلة بنجاح.', ride: updated });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.get('/api/v1/rides/:id/contact', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const rideId = String(req.params.id || '');
      if (!isValidSafeId(rideId)) {
        res.status(400).json({ error: 'معرف الرحلة غير صالح.' });
        return;
      }
      const contact = await getFirestoreDoc(`rides/${rideId}/contact/info`, req.user!.idToken);
      if (!contact) {
        res.status(404).json({ error: 'بيانات التواصل غير متوفرة.' });
        return;
      }
      res.json({ contact });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // ---------------------------------------------------------
  // Driver Operational Endpoints
  // ---------------------------------------------------------
  app.patch('/api/v1/driver/availability', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({
        isAvailable: z.boolean(),
        governorateId: z.string().trim().max(128).optional(),
        availableSeats: z.number().int().min(0).max(7).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'بيانات التوفر غير صالحة.' });
        return;
      }

      const { uid, idToken } = req.user!;
      const driver = await getFirestoreDoc<any>(`drivers/${uid}`, idToken);
      if (!driver) {
        res.status(404).json({ error: 'ملف السائق غير موجود.' });
        return;
      }
      if (driver.approvalStatus !== 'approved') {
        res.status(403).json({ error: 'لا يمكن تغيير حالة التوفر قبل موافقة الإدارة على حساب السائق.' });
        return;
      }

      const nextSeats =
        typeof parsed.data.availableSeats === 'number'
          ? Math.min(driver.maxSeats, Math.max(0, parsed.data.availableSeats))
          : driver.availableSeats;

      await commitFirestoreWrites(
        [
          {
            collectionPath: `drivers/${uid}`,
            fields: {
              isAvailable: parsed.data.isAvailable,
              governorateId: parsed.data.governorateId ?? driver.governorateId ?? '',
              availableSeats: nextSeats,
            },
            updateMask: ['isAvailable', 'governorateId', 'availableSeats'],
            serverTimestamps: ['updatedAt'],
            precondition: { exists: true },
          },
        ],
        idToken
      );

      const updated = await getFirestoreDoc(`drivers/${uid}`, idToken);
      res.json({ driver: updated });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.patch('/api/v1/driver/location', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({
        lat: z.number().min(29).max(34),
        lng: z.number().min(33.5).max(36.5),
        activeRideId: z.string().trim().max(128).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'الإحداثيات الجغرافية خارج النطاق الصالح.' });
        return;
      }

      const { uid, idToken } = req.user!;
      const writes: Parameters<typeof commitFirestoreWrites>[0] = [
        {
          collectionPath: `drivers/${uid}`,
          fields: {
            currentLat: parsed.data.lat,
            currentLng: parsed.data.lng,
          },
          updateMask: ['currentLat', 'currentLng'],
          serverTimestamps: ['locationUpdatedAt', 'updatedAt'],
          precondition: { exists: true },
        },
      ];

      if (parsed.data.activeRideId && isValidSafeId(parsed.data.activeRideId)) {
        const ride = await getFirestoreDoc<any>(`rides/${parsed.data.activeRideId}`, idToken);
        if (ride && ride.driverId === uid && ['accepted', 'in_progress'].includes(ride.status)) {
          writes.push({
            collectionPath: `rides/${parsed.data.activeRideId}`,
            fields: {
              driverLat: parsed.data.lat,
              driverLng: parsed.data.lng,
            },
            updateMask: ['driverLat', 'driverLng'],
            serverTimestamps: ['driverLocationUpdatedAt', 'updatedAt'],
            precondition: { exists: true },
          });
        }
      }

      await commitFirestoreWrites(writes, idToken);
      res.json({ ok: true, lat: parsed.data.lat, lng: parsed.data.lng, updatedAt: new Date().toISOString() });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // ---------------------------------------------------------
  // Admin Endpoints
  // ---------------------------------------------------------
  app.get('/api/v1/admin/stats', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const idToken = req.user!.idToken;
      const [users, drivers, rides, regions] = await Promise.all([
        runFirestoreQuery<any>({ collectionId: 'users', limit: 300 }, idToken),
        runFirestoreQuery<any>({ collectionId: 'drivers', limit: 300 }, idToken),
        runFirestoreQuery<any>({ collectionId: 'rides', limit: 300 }, idToken),
        runFirestoreQuery<any>({ collectionId: 'regions', limit: 300 }, idToken),
      ]);

      const ridesByStatus = {
        pending: 0,
        accepted: 0,
        rejected: 0,
        in_progress: 0,
        completed: 0,
        cancelled: 0,
      };
      for (const r of rides) {
        if (r.status in ridesByStatus) {
          ridesByStatus[r.status as keyof typeof ridesByStatus] += 1;
        }
      }

      res.json({
        totalUsers: users.length,
        totalPassengers: users.filter((u) => u.role === 'passenger').length,
        totalDrivers: drivers.length,
        pendingDrivers: drivers.filter((d) => d.approvalStatus === 'pending').length,
        approvedDrivers: drivers.filter((d) => d.approvalStatus === 'approved').length,
        availableDrivers: drivers.filter((d) => d.approvalStatus === 'approved' && d.isAvailable).length,
        totalRides: rides.length,
        ridesByStatus,
        totalRegionsInDb: regions.length,
      });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.get('/api/v1/admin/drivers', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const statusFilter = String(req.query.approvalStatus || '').trim();
      const search = String(req.query.search || '').trim().toLowerCase();
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));

      const [drivers, users] = await Promise.all([
        runFirestoreQuery<any>({ collectionId: 'drivers', limit: 200 }, req.user!.idToken),
        runFirestoreQuery<any>({ collectionId: 'users', limit: 200 }, req.user!.idToken),
      ]);

      const userById = new Map(users.map((u) => [u.uid, u]));
      let items = drivers.map((d) => ({
        ...d,
        phone: userById.get(d.driverId)?.phone || '',
        email: userById.get(d.driverId)?.email || '',
      }));

      if (statusFilter) {
        items = items.filter((d) => d.approvalStatus === statusFilter);
      }
      if (search) {
        items = items.filter(
          (d) =>
            String(d.fullName || '').toLowerCase().includes(search) ||
            String(d.plateNumber || '').toLowerCase().includes(search) ||
            String(d.vehicleType || '').toLowerCase().includes(search)
        );
      }

      items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      const total = items.length;
      const start = (page - 1) * limit;
      res.json({ items: items.slice(start, start + limit), total, page, limit });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.get('/api/v1/admin/passengers', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const search = String(req.query.search || '').trim().toLowerCase();
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));

      const users = await runFirestoreQuery<any>({ collectionId: 'users', limit: 200 }, req.user!.idToken);
      let items = users.filter((u) => u.role === 'passenger');
      if (search) {
        items = items.filter(
          (u) =>
            String(u.fullName || '').toLowerCase().includes(search) ||
            String(u.phone || '').toLowerCase().includes(search) ||
            String(u.email || '').toLowerCase().includes(search)
        );
      }
      items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      const total = items.length;
      const start = (page - 1) * limit;
      res.json({ items: items.slice(start, start + limit), total, page, limit });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.patch('/api/v1/admin/drivers/:driverId/approval', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const driverId = String(req.params.driverId || '');
      if (!isValidSafeId(driverId)) {
        res.status(400).json({ error: 'معرف السائق غير صالح.' });
        return;
      }

      const schema = z.object({
        approvalStatus: z.enum(['pending', 'approved', 'suspended']),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'حالة الاعتماد غير صالحة.' });
        return;
      }

      const idToken = req.user!.idToken;
      const driver = await getFirestoreDoc<any>(`drivers/${driverId}`, idToken);
      if (!driver) {
        res.status(404).json({ error: 'السائق غير موجود.' });
        return;
      }

      const nextStatus = parsed.data.approvalStatus;
      const notifId = generateId('notif');

      await commitFirestoreWrites(
        [
          {
            collectionPath: `drivers/${driverId}`,
            fields: {
              approvalStatus: nextStatus,
              isAvailable: nextStatus === 'approved' ? driver.isAvailable : false,
            },
            updateMask: ['approvalStatus', 'isAvailable'],
            serverTimestamps: ['updatedAt'],
            precondition: { exists: true },
          },
          {
            collectionPath: `notifications/${notifId}`,
            fields: {
              id: notifId,
              recipientId: driverId,
              rideId: null,
              title: nextStatus === 'approved' ? 'تم تفعيل حساب السائق' : 'تحديث حالة حساب السائق',
              body:
                nextStatus === 'approved'
                  ? 'تمت الموافقة على حسابك ومركبتك من قبل الإدارة. يمكنك الآن تفعيل التوفر واستقبال الطلبات.'
                  : 'تم إيقاف أو تعليق تفعيل حساب السائق من قبل الإدارة.',
              type: nextStatus === 'approved' ? 'driver_approved' : 'driver_suspended',
              isRead: false,
            },
            serverTimestamps: ['createdAt', 'updatedAt'],
            precondition: { exists: false },
          },
        ],
        idToken
      );

      const updated = await getFirestoreDoc(`drivers/${driverId}`, idToken);
      res.json({ driver: updated });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // ---------------------------------------------------------
  // OpenStreetMap Nominatim Geocoding & OSRM Routing Endpoints
  // ---------------------------------------------------------
  app.get('/api/v1/geocode/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      res.status(400).json({ error: 'يرجى إدخال كلمتين على الأقل للبحث.' });
      return;
    }

    const cacheKey = `search:${q.toLowerCase()}`;
    const cached = getCachedGeo<any[]>(cacheKey);
    if (cached) {
      res.json({ items: cached, cached: true });
      return;
    }

    try {
      const url = new URL('https://nominatim.openstreetmap.org/search');
      url.searchParams.set('q', q);
      url.searchParams.set('format', 'jsonv2');
      url.searchParams.set('addressdetails', '1');
      url.searchParams.set('limit', '8');
      url.searchParams.set('countrycodes', 'ps,il');
      url.searchParams.set('viewbox', '34.15,32.60,35.60,31.20');
      url.searchParams.set('accept-language', 'ar');

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const response = await fetch(url.toString(), {
        headers: { 'User-Agent': 'TaxiPlusPalestine/1.0 (graduation-project)' },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!response.ok) {
        res.status(502).json({ error: 'خدمة البحث الجغرافي غير متاحة حاليًا.' });
        return;
      }

      const raw = (await response.json()) as any[];
      const items = raw.map((item) => ({
        name: item.display_name,
        lat: Number(item.lat),
        lng: Number(item.lon),
        type: item.type || 'place',
      }));
      setCachedGeo(cacheKey, items);
      res.json({ items, cached: false });
    } catch {
      res.status(503).json({
        error: 'تعذر الاتصال بخدمة البحث الجغرافي OpenStreetMap Nominatim. يمكنك الاختيار من قائمة المناطق أو النقر على الخريطة.',
      });
    }
  });

  app.get('/api/v1/geocode/reverse', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 29 || lat > 34 || lng < 33.5 || lng > 36.5) {
      res.status(400).json({ error: 'إحداثيات غير صالحة داخل النطاق الجغرافي.' });
      return;
    }

    const cacheKey = `rev:${lat.toFixed(4)},${lng.toFixed(4)}`;
    const cached = getCachedGeo<any>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const url = new URL('https://nominatim.openstreetmap.org/reverse');
      url.searchParams.set('lat', String(lat));
      url.searchParams.set('lon', String(lng));
      url.searchParams.set('format', 'jsonv2');
      url.searchParams.set('accept-language', 'ar');

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      const response = await fetch(url.toString(), {
        headers: { 'User-Agent': 'TaxiPlusPalestine/1.0 (graduation-project)' },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!response.ok) {
        res.json({ name: `موقع محدد (${lat.toFixed(4)}, ${lng.toFixed(4)})`, lat, lng, approximate: true });
        return;
      }
      const data = (await response.json()) as any;
      const result = {
        name: data.display_name || `موقع (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        lat,
        lng,
        approximate: false,
      };
      setCachedGeo(cacheKey, result);
      res.json(result);
    } catch {
      res.json({ name: `موقع محدد (${lat.toFixed(4)}, ${lng.toFixed(4)})`, lat, lng, approximate: true });
    }
  });

  app.get('/api/v1/route', async (req, res) => {
    const fromLat = Number(req.query.fromLat);
    const fromLng = Number(req.query.fromLng);
    const toLat = Number(req.query.toLat);
    const toLng = Number(req.query.toLng);
    const seats = Math.max(1, Math.min(7, Number(req.query.seats || 1)));

    if (![fromLat, fromLng, toLat, toLng].every((n) => Number.isFinite(n))) {
      res.status(400).json({ error: 'إحداثيات المسار غير مكتملة.' });
      return;
    }

    const cacheKey = `route:${fromLat.toFixed(4)},${fromLng.toFixed(4)}->${toLat.toFixed(4)},${toLng.toFixed(4)}`;
    const cached = getCachedGeo<any>(cacheKey);
    if (cached) {
      res.json({
        ...cached,
        estimatedFare: estimateSharedTaxiFare(cached.distanceKm, seats),
        cached: true,
      });
      return;
    }

    try {
      const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const response = await fetch(osrmUrl, {
        headers: { 'User-Agent': 'TaxiPlusPalestine/1.0' },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!response.ok) {
        throw new Error('OSRM unavailable');
      }

      const data = (await response.json()) as any;
      const route = data?.routes?.[0];
      if (!route) {
        throw new Error('No route found');
      }

      const distanceKm = Number((route.distance / 1000).toFixed(2));
      const durationMin = Math.max(1, Math.round(route.duration / 60));
      // GeoJSON uses [lng, lat]; Leaflet expects [lat, lng]
      const coordinates: [number, number][] = (route.geometry?.coordinates || []).map(
        ([lng, lat]: [number, number]) => [lat, lng]
      );

      const payload = {
        available: true,
        distanceKm,
        durationMin,
        coordinates,
      };
      setCachedGeo(cacheKey, payload);

      res.json({
        ...payload,
        estimatedFare: estimateSharedTaxiFare(distanceKm, seats),
        cached: false,
      });
    } catch {
      const straightKm = Number(calculateHaversineKm(fromLat, fromLng, toLat, toLng).toFixed(2));
      res.json({
        available: false,
        message: 'خدمة حساب المسار الفعلي غير متاحة حاليًا؛ تم تقدير المسافة التقريبية فقط دون رسم مسار شارع.',
        distanceKm: straightKm,
        durationMin: null,
        coordinates: [],
        estimatedFare: estimateSharedTaxiFare(straightKm, seats),
      });
    }
  });

  // ---------------------------------------------------------
  // Vite Middleware (Dev) or Static Dist (Production)
  // ---------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Taxi Plus Palestine server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
