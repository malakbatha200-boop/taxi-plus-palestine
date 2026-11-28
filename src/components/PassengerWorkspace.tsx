import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  Car,
  CheckCircle2,
  MapPin,
  Navigation,
  Phone,
  Search,
  Send,
  Users,
  XCircle,
} from 'lucide-react';
import {
  AppNotification,
  formatTimestampAr,
  GeoPointSelection,
  Region,
  Ride,
  RIDE_STATUS_LABELS,
  RideStatus,
  UserProfile,
} from '../types/domain';
import { regionRepository } from '../repositories/regionRepository';
import { rideRepository } from '../repositories/rideRepository';
import { PalestineMap } from './PalestineMap';
import { NotificationsPanel } from './NotificationsPanel';

interface PassengerWorkspaceProps {
  userProfile: UserProfile;
  regions: Region[];
  notifications: AppNotification[];
}

const HISTORY_PAGE_SIZE = 6;

function statusTone(status: RideStatus): string {
  switch (status) {
    case 'pending':
      return 'text-[#734F09] bg-[#FBF6E8] border-[#E5CF93]';
    case 'accepted':
      return 'text-[#0B1D3A] bg-[#EFF3FA] border-[#C5D2EA]';
    case 'in_progress':
      return 'text-sky-900 bg-sky-50 border-sky-200';
    case 'completed':
      return 'text-emerald-900 bg-emerald-50 border-emerald-200';
    case 'cancelled':
    case 'rejected':
      return 'text-red-900 bg-red-50 border-red-200';
  }
}

export const PassengerWorkspace: React.FC<PassengerWorkspaceProps> = ({
  userProfile,
  regions,
  notifications,
}) => {
  const [rides, setRides] = useState<Ride[]>([]);
  const [ridesLoading, setRidesLoading] = useState(true);
  const [historyPage, setHistoryPage] = useState(1);

  // Booking form state — strictly NO pre-filled defaults
  const [governorateId, setGovernorateId] = useState('');
  const [origin, setOrigin] = useState<GeoPointSelection | null>(null);
  const [destination, setDestination] = useState<GeoPointSelection | null>(null);
  const [seatsRequested, setSeatsRequested] = useState('');
  const [scheduledTime, setScheduledTime] = useState('');
  const [notes, setNotes] = useState('');

  // Map & Search helper state
  const [selectionMode, setSelectionMode] = useState<'origin' | 'destination' | null>('origin');
  const [searchTarget, setSearchTarget] = useState<'origin' | 'destination'>('origin');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ name: string; lat: number; lng: number; type: string }[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Route calculation state
  const [routeCoords, setRouteCoords] = useState<[number, number][]>([]);
  const [routeInfo, setRouteInfo] = useState<{
    available: boolean;
    distanceKm: number;
    durationMin: number | null;
    estimatedFare: number;
    message?: string;
  } | null>(null);

  // Submission feedback
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const governorates = useMemo(
    () => regions.filter((r) => r.type === 'governorate' && r.isActive),
    [regions]
  );

  // Real-time Firestore subscription with automatic cleanup
  useEffect(() => {
    setRidesLoading(true);
    const unsub = rideRepository.subscribeToPassengerRides(userProfile.uid, (list) => {
      setRides(list);
      setRidesLoading(false);
    });
    return () => unsub();
  }, [userProfile.uid]);

  const activeRide = useMemo(
    () => rides.find((r) => ['pending', 'accepted', 'in_progress'].includes(r.status)) || null,
    [rides]
  );

  // Calculate OSRM route when both origin and destination are selected
  useEffect(() => {
    const seats = Number(seatsRequested) || 1;
    if (!origin || !destination) {
      setRouteCoords([]);
      setRouteInfo(null);
      return;
    }

    let cancelled = false;
    regionRepository
      .calculateRoute(origin.lat, origin.lng, destination.lat, destination.lng, seats)
      .then((res) => {
        if (cancelled) return;
        setRouteCoords(res.coordinates || []);
        setRouteInfo({
          available: res.available,
          distanceKm: res.distanceKm,
          durationMin: res.durationMin,
          estimatedFare: res.estimatedFare,
          message: res.message,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setRouteCoords([]);
        setRouteInfo(null);
      });

    return () => {
      cancelled = true;
    };
  }, [origin, destination, seatsRequested]);

  const handlePlaceSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim().length < 2) {
      setSearchError('أدخل كلمتين على الأقل للبحث عن الموقع.');
      return;
    }
    setSearchError(null);
    setSearchLoading(true);
    try {
      const res = await regionRepository.searchPlaces(searchQuery.trim());
      setSearchResults(res.items);
      if (res.items.length === 0) {
        setSearchError('لم يتم العثور على نتائج مطابقة في فلسطين.');
      }
    } catch (err: any) {
      setSearchError(err?.message || 'تعذر البحث عن الموقع.');
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSelectRegionDropdown = (mode: 'origin' | 'destination', regionId: string) => {
    const reg = regions.find((r) => r.id === regionId);
    if (!reg) return;
    const sel: GeoPointSelection = {
      name: `${reg.nameAr} (${reg.governorateAr})`,
      lat: reg.lat,
      lng: reg.lng,
      governorateId: reg.id,
    };
    if (mode === 'origin') {
      setOrigin(sel);
      if (!governorateId) {
        const matchedGov = governorates.find((g) => g.nameAr === reg.governorateAr);
        if (matchedGov) setGovernorateId(matchedGov.id);
      }
      setSelectionMode('destination');
    } else {
      setDestination(sel);
      setSelectionMode(null);
    }
  };

  const handleSubmitRide = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);

    if (!governorateId) {
      setSubmitError('يرجى اختيار المحافظة الأساسية للرحلة.');
      return;
    }
    if (!origin) {
      setSubmitError('يرجى تحديد نقطة الانطلاق من الخريطة أو البحث أو القائمة.');
      return;
    }
    if (!destination) {
      setSubmitError('يرجى تحديد الوجهة المطلوبة.');
      return;
    }
    const seatsNum = Number(seatsRequested);
    if (!Number.isInteger(seatsNum) || seatsNum < 1 || seatsNum > 7) {
      setSubmitError('يرجى تحديد عدد المقاعد المطلوبة (من 1 إلى 7 مقاعد).');
      return;
    }

    setSubmitting(true);
    try {
      await rideRepository.createRide({
        governorateId,
        originName: origin.name,
        originLat: origin.lat,
        originLng: origin.lng,
        destinationName: destination.name,
        destLat: destination.lat,
        destLng: destination.lng,
        seatsRequested: seatsNum,
        scheduledTime: scheduledTime.trim() || null,
        notes: notes.trim() || null,
        distanceKm: routeInfo?.distanceKm ?? null,
        estimatedFare: routeInfo?.estimatedFare ?? null,
      });

      setSubmitSuccess('تم إرسال طلب الرحلة بنجاح. سيصلك إشعار فور قبول أحد السائقين.');
      setOrigin(null);
      setDestination(null);
      setSeatsRequested('');
      setScheduledTime('');
      setNotes('');
      setGovernorateId('');
      setSelectionMode('origin');
    } catch (err: any) {
      setSubmitError(err?.message || 'تعذر إرسال طلب الرحلة.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelRide = async (rideId: string) => {
    setActionBusyId(rideId);
    setSubmitError(null);
    try {
      await rideRepository.cancelRide(rideId, 'تم الإلغاء من قبل الراكب');
    } catch (err: any) {
      setSubmitError(err?.message || 'تعذر إلغاء الرحلة.');
    } finally {
      setActionBusyId(null);
    }
  };

  const historyTotalPages = Math.max(1, Math.ceil(rides.length / HISTORY_PAGE_SIZE));
  const paginatedRides = rides.slice(
    (historyPage - 1) * HISTORY_PAGE_SIZE,
    historyPage * HISTORY_PAGE_SIZE
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header Summary — Executive Navy Strip */}
      <div className="bg-[#0B1D3A] text-white rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 border border-[#1E3D6F] shadow-sm">
        <div>
          <div className="text-xs font-semibold text-[#E5BE5C]">بوابة الراكب</div>
          <h1 className="text-2xl font-bold text-white mt-0.5">{userProfile.fullName}</h1>
          <div className="text-xs text-slate-300 mt-1 font-mono-num" dir="ltr">
            {userProfile.phone}
          </div>
        </div>
        <div className="px-4 py-2.5 rounded-xl bg-white/[0.06] border border-white/12 text-xs text-slate-200 font-mono-num">
          إجمالي رحلاتك: <strong className="text-[#E5BE5C] text-base mr-1">{rides.length}</strong>
        </div>
      </div>

      {/* Active Ride Tracker Card */}
      {activeRide && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[#9A6F10]">الرحلة الحالية النشطة</div>
              <h2 className="text-lg font-bold text-[#0B1D3A]">
                {activeRide.originName} ← {activeRide.destinationName}
              </h2>
            </div>

            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border rounded-lg ${statusTone(
                activeRide.status
              )}`}
            >
              <span>{RIDE_STATUS_LABELS[activeRide.status]}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="p-3 bg-[#F6F8FC] rounded-xl border border-slate-200/90">
                  <div className="text-xs text-slate-500">المقاعد المطلوبة</div>
                  <div className="font-bold text-[#0B1D3A] font-mono-num mt-0.5">
                    {activeRide.seatsRequested} مقعد
                  </div>
                </div>
                <div className="p-3 bg-[#F6F8FC] rounded-xl border border-slate-200/90">
                  <div className="text-xs text-slate-500">التعرفة التقديرية</div>
                  <div className="font-bold text-[#0B1D3A] font-mono-num mt-0.5">
                    {activeRide.estimatedFare ? `${activeRide.estimatedFare} ₪` : '—'}
                  </div>
                </div>
              </div>

              {activeRide.driverId ? (
                <div className="p-4 bg-[#EFF3FA] border border-[#C5D2EA] rounded-xl space-y-2.5">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#0B1D3A]">
                    <Car className="w-4 h-4 text-[#9A6F10]" />
                    <span>بيانات السائق والمركبة</span>
                  </div>
                  <div className="text-sm text-[#0F1F3D] space-y-1">
                    <div>
                      السائق: <strong>{activeRide.driverName}</strong>
                    </div>
                    <div className="flex items-center gap-2">
                      <span>المركبة: {activeRide.vehicleType}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">لوحة {activeRide.plateNumber}</span>
                    </div>
                    {activeRide.driverPhone && (
                      <div className="flex items-center gap-1.5 text-[#0B1D3A] font-mono-num pt-1">
                        <Phone className="w-3.5 h-3.5 text-[#9A6F10]" />
                        <span dir="ltr">{activeRide.driverPhone}</span>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-[#C5D2EA]/70 text-xs text-[#0B1D3A]">
                    {activeRide.driverLat != null && activeRide.driverLng != null ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Navigation className="w-3.5 h-3.5 text-[#9A6F10]" />
                        موقع السائق المباشر متصل ({formatTimestampAr(activeRide.driverLocationUpdatedAt)})
                      </span>
                    ) : (
                      <span>لم يقم السائق بمشاركة موقعه المباشر بعد.</span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-[#FBF6E8] border border-[#E5CF93] rounded-xl text-sm text-[#734F09]">
                  بانتظار قبول أحد السائقين.
                </div>
              )}

              {['pending', 'accepted'].includes(activeRide.status) && (
                <button
                  type="button"
                  disabled={actionBusyId === activeRide.id}
                  onClick={() => handleCancelRide(activeRide.id)}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-white border border-red-300 text-red-700 text-sm font-medium rounded-xl hover:bg-red-50 transition-colors disabled:opacity-60"
                >
                  <XCircle className="w-4 h-4" />
                  {actionBusyId === activeRide.id ? 'جاري الإلغاء...' : 'إلغاء طلب الرحلة'}
                </button>
              )}
            </div>

            <div className="lg:col-span-7">
              <PalestineMap
                origin={{
                  name: activeRide.originName,
                  lat: activeRide.originLat,
                  lng: activeRide.originLng,
                }}
                destination={{
                  name: activeRide.destinationName,
                  lat: activeRide.destLat,
                  lng: activeRide.destLng,
                }}
                driverPosition={
                  activeRide.driverLat != null && activeRide.driverLng != null
                    ? {
                        lat: activeRide.driverLat,
                        lng: activeRide.driverLng,
                        updatedAtLabel: formatTimestampAr(activeRide.driverLocationUpdatedAt),
                      }
                    : null
                }
                heightClass="h-[300px] lg:h-[340px]"
              />
            </div>
          </div>
        </section>
      )}

      {/* Booking Form + Interactive Map Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-lg font-bold text-[#0B1D3A]">طلب رحلة جديدة</h2>
          </div>

          <form onSubmit={handleSubmitRide} className="space-y-4">
            <div>
              <label htmlFor="ride-gov" className="block text-sm font-medium text-[#0B1D3A] mb-1">
                المحافظة / المنطقة *
              </label>
              <select
                id="ride-gov"
                value={governorateId}
                onChange={(e) => setGovernorateId(e.target.value)}
                required
                className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm text-[#0F1F3D] focus:outline-none focus:ring-2 focus:ring-[#C59627]"
              >
                <option value="">اختر المحافظة...</option>
                {governorates.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nameAr}
                  </option>
                ))}
              </select>
            </div>

            {/* Origin Selection */}
            <div className="space-y-2 p-3.5 bg-[#F6F8FC] rounded-xl border border-slate-200/90">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#0B1D3A]">نقطة الانطلاق *</span>
                <button
                  type="button"
                  onClick={() => setSelectionMode('origin')}
                  className={`text-xs font-semibold px-2.5 py-1 rounded-md transition-colors ${
                    selectionMode === 'origin'
                      ? 'bg-[#0B1D3A] text-white'
                      : 'text-[#0B1D3A] hover:bg-[#EFF3FA]'
                  }`}
                >
                  تحديد من الخريطة
                </button>
              </div>
              <select
                aria-label="اختيار نقطة الانطلاق من المناطق"
                value=""
                onChange={(e) => handleSelectRegionDropdown('origin', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-white border border-slate-300 rounded-lg text-xs text-[#0F1F3D]"
              >
                <option value="">اختر من المحطات والمدن الفلسطينية...</option>
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nameAr} — {r.governorateAr}
                  </option>
                ))}
              </select>
              <div className="text-xs text-slate-700 flex items-center gap-1.5 min-h-[20px]">
                <MapPin className="w-3.5 h-3.5 text-[#0B1D3A] shrink-0" />
                <span className="truncate">{origin ? origin.name : 'لم يتم تحديد نقطة الانطلاق بعد'}</span>
              </div>
            </div>

            {/* Destination Selection */}
            <div className="space-y-2 p-3.5 bg-[#F6F8FC] rounded-xl border border-slate-200/90">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#0B1D3A]">الوجهة *</span>
                <button
                  type="button"
                  onClick={() => setSelectionMode('destination')}
                  className={`text-xs font-semibold px-2.5 py-1 rounded-md transition-colors ${
                    selectionMode === 'destination'
                      ? 'bg-[#C59627] text-[#0B1D3A]'
                      : 'text-[#8A6208] hover:bg-[#FBF6E8]'
                  }`}
                >
                  تحديد من الخريطة
                </button>
              </div>
              <select
                aria-label="اختيار الوجهة من المناطق"
                value=""
                onChange={(e) => handleSelectRegionDropdown('destination', e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] bg-white border border-slate-300 rounded-lg text-xs text-[#0F1F3D]"
              >
                <option value="">اختر من المحطات والمدن الفلسطينية...</option>
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nameAr} — {r.governorateAr}
                  </option>
                ))}
              </select>
              <div className="text-xs text-slate-700 flex items-center gap-1.5 min-h-[20px]">
                <MapPin className="w-3.5 h-3.5 text-[#9A6F10] shrink-0" />
                <span className="truncate">{destination ? destination.name : 'لم يتم تحديد الوجهة بعد'}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="ride-seats" className="block text-sm font-medium text-[#0B1D3A] mb-1">
                  عدد المقاعد (1–7) *
                </label>
                <select
                  id="ride-seats"
                  value={seatsRequested}
                  onChange={(e) => setSeatsRequested(e.target.value)}
                  required
                  className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm text-[#0F1F3D] focus:outline-none focus:ring-2 focus:ring-[#C59627]"
                >
                  <option value="">اختر المقاعد...</option>
                  {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                    <option key={n} value={String(n)}>
                      {n} {n === 1 ? 'مقعد' : n === 2 ? 'مقعدان' : 'مقاعد'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="ride-time" className="block text-sm font-medium text-[#0B1D3A] mb-1">
                  موعد الرحلة (اختياري)
                </label>
                <input
                  id="ride-time"
                  type="datetime-local"
                  value={scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm text-[#0F1F3D] focus:outline-none focus:ring-2 focus:ring-[#C59627]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="ride-notes" className="block text-sm font-medium text-[#0B1D3A] mb-1">
                ملاحظات للسائق (اختياري)
              </label>
              <textarea
                id="ride-notes"
                rows={2}
                maxLength={400}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مثال: بجانب مدخل الجامعة أو يوجد حقيبة سفر"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-[#0F1F3D] focus:outline-none focus:ring-2 focus:ring-[#C59627]"
              />
            </div>

            {routeInfo && (
              <div className="p-3.5 bg-[#EFF3FA] border border-[#D4DEEF] rounded-xl text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[#0B1D3A]">
                  <span className="font-mono-num">المسافة: {routeInfo.distanceKm} كم</span>
                  {routeInfo.durationMin && (
                    <span className="font-mono-num">المدة التقديرية: {routeInfo.durationMin} دقيقة</span>
                  )}
                  <span className="font-mono-num text-[#8A6208]">
                    التعرفة التقديرية: {routeInfo.estimatedFare} ₪
                  </span>
                </div>
                {!routeInfo.available && routeInfo.message && (
                  <p className="text-[#8A6208]">{routeInfo.message}</p>
                )}
              </div>
            )}

            {submitError && (
              <div className="flex items-start gap-2 p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            {submitSuccess && (
              <div className="flex items-start gap-2 p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{submitSuccess}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 min-h-[48px] bg-[#0B1D3A] text-white text-sm font-semibold rounded-xl hover:bg-[#132C54] border border-[#C59627]/40 transition-colors disabled:opacity-60"
            >
              <Send className="w-4 h-4 text-[#E5BE5C]" />
              {submitting ? 'جاري إرسال الطلب...' : 'إرسال طلب الرحلة'}
            </button>
          </form>
        </section>

        {/* Map + Nominatim Address Search */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
          <form onSubmit={handlePlaceSearch} className="flex flex-wrap items-center gap-2">
            <select
              aria-label="تطبيق البحث على"
              value={searchTarget}
              onChange={(e) => setSearchTarget(e.target.value as 'origin' | 'destination')}
              className="px-3 py-2.5 min-h-[44px] bg-[#F6F8FC] border border-slate-300 rounded-lg text-xs font-semibold text-[#0B1D3A]"
            >
              <option value="origin">تعيين كنقطة انطلاق</option>
              <option value="destination">تعيين كوجهة</option>
            </select>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث عن شارع أو بلدة أو جامعة في فلسطين..."
              className="flex-1 min-w-[180px] px-3.5 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm text-[#0F1F3D] focus:outline-none focus:ring-2 focus:ring-[#C59627]"
            />
            <button
              type="submit"
              disabled={searchLoading}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] bg-[#0B1D3A] text-white text-xs font-semibold rounded-lg hover:bg-[#132C54] transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5 text-[#E5BE5C]" />
              {searchLoading ? 'جاري البحث...' : 'بحث جغرافي'}
            </button>
          </form>

          {searchError && (
            <div className="p-2.5 text-xs text-[#734F09] bg-[#FBF6E8] border border-[#E5CF93] rounded-lg">
              {searchError}
            </div>
          )}

          {searchResults.length > 0 && (
            <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-44 overflow-y-auto">
              {searchResults.map((item, idx) => (
                <li key={`${item.lat}-${item.lng}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => {
                      const point: GeoPointSelection = { name: item.name, lat: item.lat, lng: item.lng };
                      if (searchTarget === 'origin') {
                        setOrigin(point);
                        setSelectionMode('destination');
                      } else {
                        setDestination(point);
                        setSelectionMode(null);
                      }
                      setSearchResults([]);
                    }}
                    className="w-full text-right px-3 py-2.5 text-xs text-[#0F1F3D] hover:bg-[#EFF3FA] transition-colors flex items-center justify-between gap-2"
                  >
                    <span className="truncate">{item.name}</span>
                    <span className="text-[11px] font-semibold text-[#8A6208] shrink-0">اختيار</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <PalestineMap
            origin={origin}
            destination={destination}
            routeCoordinates={routeCoords}
            selectionMode={selectionMode}
            onSelectPoint={(mode, pt) => {
              if (mode === 'origin') {
                setOrigin(pt);
                setSelectionMode('destination');
              } else {
                setDestination(pt);
                setSelectionMode(null);
              }
            }}
          />
        </section>
      </div>

      {/* History & Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-lg font-bold text-[#0B1D3A]">سجل رحلاتي</h2>
            <span className="text-xs text-slate-500 font-mono-num">
              صفحة {historyPage} من {historyTotalPages}
            </span>
          </div>

          {ridesLoading ? (
            <div className="space-y-3 py-4">
              <div className="h-12 bg-[#EFF3FA] rounded-lg animate-pulse" />
              <div className="h-12 bg-[#EFF3FA] rounded-lg animate-pulse" />
            </div>
          ) : rides.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              لا توجد رحلات بعد.
            </p>
          ) : (
            <>
              <div className="divide-y divide-slate-100">
                {paginatedRides.map((r) => (
                  <div key={r.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-semibold text-[#0B1D3A]">
                        {r.originName} ← {r.destinationName}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 font-mono-num">
                          <Users className="w-3.5 h-3.5 text-[#9A6F10]" />
                          {r.seatsRequested} مقعد
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono-num">
                          <CalendarClock className="w-3.5 h-3.5 text-[#9A6F10]" />
                          {formatTimestampAr(r.createdAt)}
                        </span>
                        {r.driverName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>السائق: {r.driverName}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <span
                      className={`px-2.5 py-1 text-xs font-semibold border rounded-lg ${statusTone(r.status)}`}
                    >
                      {RIDE_STATUS_LABELS[r.status]}
                    </span>
                  </div>
                ))}
              </div>

              {historyTotalPages > 1 && (
                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={historyPage <= 1}
                    onClick={() => setHistoryPage((p) => p - 1)}
                    className="px-3.5 py-1.5 text-xs font-semibold text-[#0B1D3A] border border-slate-300 hover:bg-[#EFF3FA] rounded-lg disabled:opacity-40 transition-colors"
                  >
                    السابق
                  </button>
                  <button
                    type="button"
                    disabled={historyPage >= historyTotalPages}
                    onClick={() => setHistoryPage((p) => p + 1)}
                    className="px-3.5 py-1.5 text-xs font-semibold text-[#0B1D3A] border border-slate-300 hover:bg-[#EFF3FA] rounded-lg disabled:opacity-40 transition-colors"
                  >
                    التالي
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        <div className="lg:col-span-4">
          <NotificationsPanel notifications={notifications} />
        </div>
      </div>
    </div>
  );
};
