import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Car,
  Check,
  CheckCircle2,
  MapPin,
  Navigation,
  Phone,
  Play,
  Power,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  AppNotification,
  DRIVER_STATUS_LABELS,
  DriverProfile,
  formatTimestampAr,
  Region,
  Ride,
  RIDE_STATUS_LABELS,
  RideRequestBoardItem,
  UserProfile,
} from '../types/domain';
import { driverRepository } from '../repositories/driverRepository';
import { rideRepository } from '../repositories/rideRepository';
import { PalestineMap } from './PalestineMap';
import { NotificationsPanel } from './NotificationsPanel';

interface DriverWorkspaceProps {
  userProfile: UserProfile;
  initialDriverProfile: DriverProfile;
  regions: Region[];
  notifications: AppNotification[];
}

export const DriverWorkspace: React.FC<DriverWorkspaceProps> = ({
  userProfile,
  initialDriverProfile,
  regions,
  notifications,
}) => {
  const [driver, setDriver] = useState<DriverProfile>(initialDriverProfile);
  const [pendingBoard, setPendingBoard] = useState<RideRequestBoardItem[]>([]);
  const [assignedRides, setAssignedRides] = useState<Ride[]>([]);
  const [skippedIds, setSkippedIds] = useState<string[]>([]);
  const [passengerPhone, setPassengerPhone] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [availabilityBusy, setAvailabilityBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // Real GPS Sharing state
  const [gpsTracking, setGpsTracking] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);

  // Subscribe to real-time driver profile updates (e.g. Admin approval!)
  useEffect(() => {
    const unsub = driverRepository.subscribeToDriverProfile(userProfile.uid, (d) => {
      if (d) setDriver(d);
    });
    return () => unsub();
  }, [userProfile.uid]);

  // Subscribe to assigned rides
  useEffect(() => {
    const unsub = rideRepository.subscribeToDriverRides(userProfile.uid, (list) => {
      setAssignedRides(list);
    });
    return () => unsub();
  }, [userProfile.uid]);

  // Subscribe to open pending ride requests only when driver is approved
  useEffect(() => {
    if (driver.approvalStatus !== 'approved') {
      setPendingBoard([]);
      return;
    }
    const unsub = rideRepository.subscribeToPendingBoard((items) => {
      setPendingBoard(items);
    });
    return () => unsub();
  }, [driver.approvalStatus]);

  const activeRide = useMemo(
    () => assignedRides.find((r) => ['accepted', 'in_progress'].includes(r.status)) || null,
    [assignedRides]
  );

  // Fetch isolated passenger phone when driver has an active accepted/in_progress ride
  useEffect(() => {
    if (!activeRide) {
      setPassengerPhone(null);
      return;
    }
    let cancelled = false;
    rideRepository
      .getRideContact(activeRide.id)
      .then((res) => {
        if (!cancelled) setPassengerPhone(res.contact.passengerPhone);
      })
      .catch(() => {
        if (!cancelled) setPassengerPhone(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeRide?.id]);

  // Live GPS Watch cleanup on unmount or when stopped
  useEffect(() => {
    if (!gpsTracking) {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    if (!('geolocation' in navigator)) {
      setGpsError('المتصفح لا يدعم مشاركة الموقع الجغرافي (GPS).');
      setGpsTracking(false);
      return;
    }

    setGpsError(null);
    let lastSentAt = 0;

    watchIdRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const now = Date.now();
        if (now - lastSentAt < 6000) return;
        lastSentAt = now;
        try {
          await driverRepository.updateLiveLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            activeRideId: activeRide?.id,
          });
        } catch (err: any) {
          setGpsError(err?.message || 'تعذر إرسال إحداثيات الموقع.');
        }
      },
      (err) => {
        setGpsTracking(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError('تم رفض إذن مشاركة الموقع. فعّل إذن الموقع من إعدادات المتصفح.');
        } else {
          setGpsError('تعذر الحصول على إشارة GPS حالية.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
    );

    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [gpsTracking, activeRide?.id]);

  const suitableRequests = useMemo(() => {
    return pendingBoard.filter(
      (req) =>
        req.passengerId !== userProfile.uid &&
        req.seatsRequested <= driver.availableSeats &&
        !skippedIds.includes(req.rideId)
    );
  }, [pendingBoard, driver.availableSeats, skippedIds, userProfile.uid]);

  const handleToggleAvailability = async () => {
    setActionError(null);
    setActionMsg(null);
    setAvailabilityBusy(true);
    try {
      const res = await driverRepository.updateAvailability({
        isAvailable: !driver.isAvailable,
      });
      setDriver(res.driver);
      setActionMsg(res.driver.isAvailable ? 'حالتك الآن: متاح لاستقبال الطلبات' : 'حالتك الآن: غير متاح');
    } catch (err: any) {
      setActionError(err?.message || 'تعذر تحديث حالة التوفر.');
    } finally {
      setAvailabilityBusy(false);
    }
  };

  const handleAccept = async (rideId: string) => {
    setActionError(null);
    setActionMsg(null);
    setBusyId(rideId);
    try {
      const res = await rideRepository.acceptRide(rideId);
      setActionMsg(res.message);
      if (res.passengerPhone) setPassengerPhone(res.passengerPhone);
    } catch (err: any) {
      setActionError(err?.message || 'تعذر قبول الطلب.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (rideId: string) => {
    setActionError(null);
    setActionMsg(null);
    setBusyId(rideId);
    try {
      const res = await rideRepository.rejectRide(rideId, 'اعتذر السائق عن تنفيذ الطلب');
      setActionMsg(res.message);
    } catch (err: any) {
      setActionError(err?.message || 'تعذر رفض الطلب.');
    } finally {
      setBusyId(null);
    }
  };

  const handleStartRide = async (rideId: string) => {
    setActionError(null);
    setBusyId(rideId);
    try {
      const res = await rideRepository.startRide(rideId);
      setActionMsg(res.message);
    } catch (err: any) {
      setActionError(err?.message || 'تعذر بدء الرحلة.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCompleteRide = async (rideId: string) => {
    setActionError(null);
    setBusyId(rideId);
    try {
      const res = await rideRepository.completeRide(rideId);
      setActionMsg(res.message);
      setGpsTracking(false);
    } catch (err: any) {
      setActionError(err?.message || 'تعذر إنهاء الرحلة.');
    } finally {
      setBusyId(null);
    }
  };

  const govName = regions.find((r) => r.id === driver.governorateId)?.nameAr || 'غير محددة';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Driver Top Status Strip — Executive Navy & Gold */}
      <div className="bg-[#0B1D3A] text-white border border-[#1E3D6F] rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-[#E5BE5C]">بوابة السائق المعتمد</div>
          <h1 className="text-2xl font-bold text-white">{driver.fullName}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1">
              <Car className="w-3.5 h-3.5 text-[#D9B14E]" />
              {driver.vehicleType}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">لوحة {driver.plateNumber}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              المقاعد المتاحة: {driver.availableSeats} / {driver.maxSeats}
            </span>
            <span aria-hidden="true">·</span>
            <span>المحافظة: {govName}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
              driver.approvalStatus === 'approved'
                ? 'bg-emerald-950/50 text-emerald-200 border-emerald-500/40'
                : driver.approvalStatus === 'pending'
                ? 'bg-[#FBF6E8] text-[#734F09] border-[#E5CF93]'
                : 'bg-red-950/60 text-red-200 border-red-400/40'
            }`}
          >
            {DRIVER_STATUS_LABELS[driver.approvalStatus]}
          </span>

          <button
            type="button"
            disabled={driver.approvalStatus !== 'approved' || availabilityBusy}
            onClick={handleToggleAvailability}
            className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold rounded-xl transition-colors disabled:opacity-50 ${
              driver.isAvailable
                ? 'bg-[#D9B14E] text-[#0B1D3A] hover:bg-[#E5BE5C]'
                : 'bg-white/10 text-white border border-white/20 hover:bg-white/20'
            }`}
          >
            <Power className="w-4 h-4" />
            {availabilityBusy
              ? 'جاري التحديث...'
              : driver.isAvailable
              ? 'متاح حاليًا (اضغط للإيقاف)'
              : 'غير متاح (تفعيل التوفر)'}
          </button>
        </div>
      </div>

      {/* Approval Gate Notice */}
      {driver.approvalStatus !== 'approved' && (
        <div className="flex items-start gap-3 p-4 bg-[#FBF6E8] border border-[#E5CF93] rounded-2xl text-[#734F09]">
          <ShieldAlert className="w-5 h-5 shrink-0 text-[#9A6F10] mt-0.5" />
          <div className="space-y-0.5 text-sm">
            <div className="font-bold">
              {driver.approvalStatus === 'pending'
                ? 'حسابك بانتظار موافقة الإدارة'
                : 'تم إيقاف حساب السائق من الإدارة'}
            </div>
            <p className="text-xs leading-relaxed">
              تظهر الطلبات فور اعتماد الحساب من لوحة الإدارة.
            </p>
          </div>
        </div>
      )}

      {actionError && (
        <div className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl">
          {actionError}
        </div>
      )}
      {actionMsg && (
        <div className="p-3.5 text-sm text-[#0B1D3A] bg-[#EFF3FA] border border-[#C5D2EA] rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#9A6F10]" />
          <span>{actionMsg}</span>
        </div>
      )}

      {/* Active Assigned Ride Panel */}
      {activeRide && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <div className="text-xs font-semibold text-[#9A6F10]">الرحلة الجارية المكلف بها</div>
              <h2 className="text-lg font-bold text-[#0B1D3A]">
                {activeRide.originName} ← {activeRide.destinationName}
              </h2>
            </div>
            <span className="px-3 py-1.5 text-xs font-semibold bg-[#EFF3FA] text-[#0B1D3A] border border-[#C5D2EA] rounded-lg">
              {RIDE_STATUS_LABELS[activeRide.status]}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-4">
              <div className="p-4 bg-[#F6F8FC] border border-slate-200 rounded-xl space-y-2 text-sm">
                <div className="text-[#0B1D3A]">
                  الراكب: <strong>{activeRide.passengerName}</strong>
                </div>
                {passengerPhone && (
                  <div className="flex items-center gap-2 text-[#0B1D3A] font-mono-num">
                    <Phone className="w-3.5 h-3.5 text-[#9A6F10]" />
                    <span dir="ltr">{passengerPhone}</span>
                  </div>
                )}
                <div className="flex items-center gap-3 text-xs text-slate-600 font-mono-num">
                  <span>المقاعد: {activeRide.seatsRequested}</span>
                  <span>·</span>
                  <span>التعرفة التقديرية: {activeRide.estimatedFare || '—'} ₪</span>
                </div>
                {activeRide.notes && (
                  <p className="text-xs text-slate-600 pt-1 border-t border-slate-200/70">
                    ملاحظة: {activeRide.notes}
                  </p>
                )}
              </div>

              {/* GPS Live Tracking Toggle */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setGpsTracking((v) => !v)}
                  className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold rounded-xl border transition-colors ${
                    gpsTracking
                      ? 'bg-[#0B1D3A] text-[#E5BE5C] border-[#C59627]/50'
                      : 'bg-white text-[#0B1D3A] border-slate-300 hover:bg-[#EFF3FA]'
                  }`}
                >
                  <Navigation className="w-4 h-4" />
                  {gpsTracking ? 'إيقاف مشاركة الموقع المباشر' : 'مشاركة موقعي المباشر للراكب (GPS)'}
                </button>
                {gpsError && (
                  <p className="text-xs text-red-700 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{gpsError}</span>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-3">
                {activeRide.status === 'accepted' && (
                  <>
                    <button
                      type="button"
                      disabled={busyId === activeRide.id}
                      onClick={() => handleStartRide(activeRide.id)}
                      className="flex-1 flex items-center justify-center gap-2 px-4 py-3 min-h-[48px] bg-[#0B1D3A] text-white text-sm font-semibold rounded-xl hover:bg-[#132C54] transition-colors disabled:opacity-60"
                    >
                      <Play className="w-4 h-4 text-[#E5BE5C]" />
                      بدء الرحلة
                    </button>
                    <button
                      type="button"
                      disabled={busyId === activeRide.id}
                      onClick={() => handleReject(activeRide.id)}
                      className="px-4 py-3 min-h-[48px] bg-white border border-red-300 text-red-700 text-sm font-medium rounded-xl hover:bg-red-50"
                    >
                      اعتذار
                    </button>
                  </>
                )}

                {activeRide.status === 'in_progress' && (
                  <button
                    type="button"
                    disabled={busyId === activeRide.id}
                    onClick={() => handleCompleteRide(activeRide.id)}
                    className="w-full flex items-center justify-center gap-2 px-4 py-3 min-h-[48px] bg-emerald-800 text-white text-sm font-semibold rounded-xl hover:bg-emerald-900 transition-colors disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    إنهاء الرحلة وحفظها
                  </button>
                )}
              </div>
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
                heightClass="h-[300px]"
              />
            </div>
          </div>
        </section>
      )}

      {/* Open Ride Requests Feed + Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-lg font-bold text-[#0B1D3A]">الطلبات المتاحة</h2>
              <p className="text-xs text-slate-500">
                المقاعد المتاحة: {driver.availableSeats}
              </p>
            </div>
            <span className="text-xs font-mono-num font-semibold text-[#0B1D3A] bg-[#EFF3FA] px-2.5 py-1 rounded-md">
              {suitableRequests.length} طلب
            </span>
          </div>

          {driver.approvalStatus !== 'approved' ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              تظهر الطلبات فور اعتماد حسابك.
            </p>
          ) : !driver.isAvailable ? (
            <p className="text-sm text-slate-600 py-6 text-center">
              فعّل «متاح حاليًا» لاستقبال الطلبات.
            </p>
          ) : suitableRequests.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              لا توجد طلبات متاحة حاليًا.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {suitableRequests.map((req) => (
                <div key={req.rideId} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#0B1D3A]">
                      <MapPin className="w-4 h-4 text-[#9A6F10] shrink-0" />
                      <span>
                        {req.originName} ← {req.destinationName}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono-num">
                      <span>{req.seatsRequested} مقعد مطلوب</span>
                      {req.distanceKm && (
                        <>
                          <span>·</span>
                          <span>{req.distanceKm} كم</span>
                        </>
                      )}
                      {req.estimatedFare && (
                        <>
                          <span>·</span>
                          <span className="text-[#8A6208] font-semibold">{req.estimatedFare} ₪</span>
                        </>
                      )}
                      {req.scheduledTime && (
                        <>
                          <span>·</span>
                          <span>الموعد: {req.scheduledTime}</span>
                        </>
                      )}
                    </div>
                    {req.notes && <p className="text-xs text-slate-600">ملاحظة: {req.notes}</p>}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === req.rideId}
                      onClick={() => handleAccept(req.rideId)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] bg-[#0B1D3A] text-white text-xs font-semibold rounded-lg hover:bg-[#132C54] transition-colors disabled:opacity-60"
                    >
                      <Check className="w-3.5 h-3.5 text-[#E5BE5C]" />
                      قبول الطلب
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.rideId}
                      onClick={() => handleReject(req.rideId)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] bg-white border border-red-300 text-red-700 text-xs font-medium rounded-lg hover:bg-red-50 disabled:opacity-60"
                    >
                      <X className="w-3.5 h-3.5" />
                      رفض
                    </button>
                    <button
                      type="button"
                      onClick={() => setSkippedIds((prev) => [...prev, req.rideId])}
                      className="px-3 py-2 min-h-[44px] text-xs text-slate-500 hover:text-[#0B1D3A]"
                    >
                      تخطي
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Driver History */}
          <div className="pt-6 border-t border-slate-200 space-y-3">
            <h3 className="text-base font-bold text-[#0B1D3A]">سجل رحلات السائق</h3>
            {assignedRides.length === 0 ? (
              <p className="text-xs text-slate-500">لا توجد رحلات منفذة في السجل بعد.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {assignedRides.slice(0, 15).map((r) => (
                  <div key={r.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold text-[#0B1D3A]">
                        {r.originName} ← {r.destinationName}
                      </span>
                      <span className="text-slate-500 mr-2 font-mono-num">
                        ({r.seatsRequested} مقعد · {formatTimestampAr(r.createdAt)})
                      </span>
                    </div>
                    <span className="font-semibold text-[#0B1D3A]">{RIDE_STATUS_LABELS[r.status]}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <div className="lg:col-span-4">
          <NotificationsPanel notifications={notifications} />
        </div>
      </div>
    </div>
  );
};
