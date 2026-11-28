import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  AdminStats,
  DRIVER_STATUS_LABELS,
  DriverApprovalStatus,
  DriverProfile,
  formatTimestampAr,
  Region,
  REGION_TYPE_LABELS,
  RegionType,
  Ride,
  RIDE_STATUS_LABELS,
  RideStatus,
  UserProfile,
} from '../types/domain';
import { adminRepository } from '../repositories/adminRepository';
import { regionRepository } from '../repositories/regionRepository';
import { rideRepository } from '../repositories/rideRepository';

interface AdminWorkspaceProps {
  regions: Region[];
  regionsSeededInDb: boolean;
  onRegionsUpdated: () => Promise<void>;
}

export const AdminWorkspace: React.FC<AdminWorkspaceProps> = ({
  regions,
  regionsSeededInDb,
  onRegionsUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'drivers' | 'passengers' | 'rides' | 'regions'>('overview');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // Drivers management state
  const [drivers, setDrivers] = useState<DriverProfile[]>([]);
  const [driverFilter, setDriverFilter] = useState<DriverApprovalStatus | ''>('');
  const [driverSearch, setDriverSearch] = useState('');
  const [driverPage, setDriverPage] = useState(1);
  const [driverTotal, setDriverTotal] = useState(0);

  // Passengers state
  const [passengers, setPassengers] = useState<UserProfile[]>([]);
  const [passengerSearch, setPassengerSearch] = useState('');
  const [passengerPage, setPassengerPage] = useState(1);
  const [passengerTotal, setPassengerTotal] = useState(0);

  // Rides explorer state
  const [rides, setRides] = useState<Ride[]>([]);
  const [rideStatusFilter, setRideStatusFilter] = useState<RideStatus | ''>('');
  const [rideGovFilter, setRideGovFilter] = useState('');
  const [rideDateFrom, setRideDateFrom] = useState('');
  const [rideDateTo, setRideDateTo] = useState('');
  const [rideSearch, setRideSearch] = useState('');
  const [ridePage, setRidePage] = useState(1);
  const [rideTotal, setRideTotal] = useState(0);

  // Add region form (empty by default)
  const [regNameAr, setRegNameAr] = useState('');
  const [regNameEn, setRegNameEn] = useState('');
  const [regGovAr, setRegGovAr] = useState('');
  const [regType, setRegType] = useState<RegionType | ''>('');
  const [regLat, setRegLat] = useState('');
  const [regLng, setRegLng] = useState('');
  const [seedingRegions, setSeedingRegions] = useState(false);

  const loadStats = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const s = await adminRepository.getStats();
      setStats(s);
    } catch (err: any) {
      setErrorMsg(err?.message || 'تعذر تحميل الإحصائيات.');
    } finally {
      setLoading(false);
    }
  };

  const loadDrivers = async () => {
    try {
      const res = await adminRepository.listDrivers({
        approvalStatus: driverFilter,
        search: driverSearch,
        page: driverPage,
        limit: 15,
      });
      setDrivers(res.items);
      setDriverTotal(res.total);
    } catch (err: any) {
      setErrorMsg(err?.message || 'تعذر تحميل قائمة السائقين.');
    }
  };

  const loadPassengers = async () => {
    try {
      const res = await adminRepository.listPassengers({
        search: passengerSearch,
        page: passengerPage,
        limit: 15,
      });
      setPassengers(res.items);
      setPassengerTotal(res.total);
    } catch (err: any) {
      setErrorMsg(err?.message || 'تعذر تحميل قائمة الركاب.');
    }
  };

  const loadRides = async () => {
    try {
      const res = await rideRepository.listRides({
        roleView: 'admin',
        status: rideStatusFilter,
        governorateId: rideGovFilter,
        dateFrom: rideDateFrom,
        dateTo: rideDateTo,
        search: rideSearch,
        page: ridePage,
        limit: 15,
      });
      setRides(res.items);
      setRideTotal(res.total);
    } catch (err: any) {
      setErrorMsg(err?.message || 'تعذر تحميل الرحلات.');
    }
  };

  useEffect(() => {
    void loadStats();
  }, []);

  useEffect(() => {
    if (activeTab === 'drivers') void loadDrivers();
    if (activeTab === 'passengers') void loadPassengers();
    if (activeTab === 'rides') void loadRides();
  }, [activeTab, driverFilter, driverPage, passengerPage, rideStatusFilter, rideGovFilter, ridePage]);

  const handleDriverApproval = async (driverId: string, nextStatus: DriverApprovalStatus) => {
    setErrorMsg(null);
    setActionMsg(null);
    try {
      await adminRepository.setDriverApproval(driverId, nextStatus);
      setActionMsg(
        nextStatus === 'approved' ? 'تم تفعيل حساب السائق بنجاح.' : 'تم تحديث حالة حساب السائق.'
      );
      await Promise.all([loadDrivers(), loadStats()]);
    } catch (err: any) {
      setErrorMsg(err?.message || 'تعذر تحديث حالة السائق.');
    }
  };

  const handleSeedRegions = async () => {
    setSeedingRegions(true);
    setErrorMsg(null);
    setActionMsg(null);
    try {
      const res = await regionRepository.seedReferenceRegions();
      setActionMsg(res.message);
      await Promise.all([onRegionsUpdated(), loadStats()]);
    } catch (err: any) {
      setErrorMsg(err?.message || 'تعذر مزامنة المناطق في Firestore.');
    } finally {
      setSeedingRegions(false);
    }
  };

  const handleAddRegion = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setActionMsg(null);
    if (!regType || !regNameAr.trim() || !regNameEn.trim() || !regGovAr.trim()) {
      setErrorMsg('يرجى تعبئة جميع حقول المنطقة المطلوبة.');
      return;
    }
    const lat = Number(regLat);
    const lng = Number(regLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setErrorMsg('يرجى إدخال إحداثيات جغرافية رقمية صالحة.');
      return;
    }
    try {
      await regionRepository.createRegion({
        nameAr: regNameAr.trim(),
        nameEn: regNameEn.trim(),
        governorateAr: regGovAr.trim(),
        type: regType,
        lat,
        lng,
        isActive: true,
      });
      setActionMsg('تمت إضافة المنطقة إلى قاعدة البيانات.');
      setRegNameAr('');
      setRegNameEn('');
      setRegGovAr('');
      setRegType('');
      setRegLat('');
      setRegLng('');
      await Promise.all([onRegionsUpdated(), loadStats()]);
    } catch (err: any) {
      setErrorMsg(err?.message || 'تعذر إضافة المنطقة.');
    }
  };

  const handleToggleRegionActive = async (region: Region) => {
    setErrorMsg(null);
    try {
      await regionRepository.updateRegion(region.id, { isActive: !region.isActive });
      await onRegionsUpdated();
    } catch (err: any) {
      setErrorMsg(err?.message || 'تعذر تحديث حالة المنطقة.');
    }
  };

  const governorates = regions.filter((r) => r.type === 'governorate');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="bg-[#0B1D3A] text-white rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 border border-[#1E3D6F] shadow-sm">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#E5BE5C] font-semibold">
            <ShieldCheck className="w-4 h-4" />
            <span>لوحة الإدارة المعتمدة</span>
          </div>
          <h1 className="text-2xl font-bold text-white mt-1">لوحة تحكم الإدارة</h1>
        </div>

        <button
          type="button"
          onClick={() => {
            void loadStats();
            if (activeTab === 'drivers') void loadDrivers();
            if (activeTab === 'passengers') void loadPassengers();
            if (activeTab === 'rides') void loadRides();
          }}
          className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] bg-[#D9B14E] text-[#0B1D3A] text-xs font-semibold rounded-lg hover:bg-[#E5BE5C] transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          تحديث البيانات
        </button>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EFF3FA] border border-[#DCE3F0] rounded-xl w-fit">
        {(
          [
            ['overview', 'الإحصائيات العامة'],
            ['drivers', 'السائقون والمركبات'],
            ['passengers', 'الركاب'],
            ['rides', 'الرحلات والطلبات'],
            ['regions', 'المحافظات والمناطق'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`px-3.5 py-2 min-h-[40px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              activeTab === id
                ? 'bg-[#0B1D3A] text-white shadow-sm'
                : 'text-slate-600 hover:text-[#0B1D3A]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {!regionsSeededInDb && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-[#FBF6E8] border border-[#E5CF93] rounded-xl text-xs text-[#734F09]">
          <span>المناطق تعمل محليًا حاليًا. اضغط لحفظها في Firestore.</span>
          <button
            type="button"
            disabled={seedingRegions}
            onClick={handleSeedRegions}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B1D3A] text-white font-semibold rounded-lg hover:bg-[#132C54] disabled:opacity-60"
          >
            <Database className="w-3.5 h-3.5 text-[#E5BE5C]" />
            {seedingRegions ? 'جاري المزامنة...' : 'حفظ المناطق في Firestore'}
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl">{errorMsg}</div>
      )}
      {actionMsg && (
        <div className="p-3.5 text-sm text-[#0B1D3A] bg-[#EFF3FA] border border-[#C5D2EA] rounded-xl">
          {actionMsg}
        </div>
      )}

      {/* Overview Stats */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {loading ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-28 bg-slate-200/70 rounded-2xl animate-pulse" />
              ))}
            </div>
          ) : stats ? (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                  <div className="text-xs font-medium text-slate-500">إجمالي الركاب</div>
                  <div className="text-3xl font-bold text-[#0B1D3A] font-mono-num mt-2">
                    {stats.totalPassengers}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                  <div className="text-xs font-medium text-slate-500">السائقون (معتمد / معلق)</div>
                  <div className="text-3xl font-bold text-[#0B1D3A] font-mono-num mt-2">
                    {stats.approvedDrivers} / {stats.pendingDrivers}
                  </div>
                  <div className="text-xs font-semibold text-[#8A6208] mt-1 font-mono-num">
                    متاح الآن: {stats.availableDrivers}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                  <div className="text-xs font-medium text-slate-500">إجمالي الرحلات</div>
                  <div className="text-3xl font-bold text-[#0B1D3A] font-mono-num mt-2">
                    {stats.totalRides}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                  <div className="text-xs font-medium text-slate-500">المناطق المحفوظة</div>
                  <div className="text-3xl font-bold text-[#0B1D3A] font-mono-num mt-2">
                    {stats.totalRegionsInDb}
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-sm">
                <h2 className="text-base font-bold text-[#0B1D3A]">توزيع الرحلات حسب الحالة</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {(Object.keys(stats.ridesByStatus) as RideStatus[]).map((st) => (
                    <div key={st} className="p-3 bg-[#F6F8FC] border border-slate-200 rounded-xl">
                      <div className="text-xs text-slate-500">{RIDE_STATUS_LABELS[st]}</div>
                      <div className="text-xl font-bold text-[#0B1D3A] font-mono-num mt-1">
                        {stats.ridesByStatus[st]}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* Drivers Management */}
      {activeTab === 'drivers' && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={driverFilter}
                onChange={(e) => {
                  setDriverFilter(e.target.value as DriverApprovalStatus | '');
                  setDriverPage(1);
                }}
                className="px-3 py-2 min-h-[40px] bg-white border border-slate-300 rounded-lg text-xs"
              >
                <option value="">كل الحالات</option>
                <option value="pending">بانتظار الموافقة</option>
                <option value="approved">مفعّل</option>
                <option value="suspended">موقوف</option>
              </select>
              <input
                type="text"
                value={driverSearch}
                onChange={(e) => setDriverSearch(e.target.value)}
                placeholder="بحث بالاسم أو اللوحة..."
                className="px-3 py-2 min-h-[40px] bg-white border border-slate-300 rounded-lg text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  setDriverPage(1);
                  void loadDrivers();
                }}
                className="px-3.5 py-2 min-h-[40px] bg-[#0B1D3A] hover:bg-[#132C54] text-white text-xs font-semibold rounded-lg transition-colors"
              >
                بحث
              </button>
            </div>
            <span className="text-xs text-slate-500 font-mono-num">الإجمالي: {driverTotal}</span>
          </div>

          {drivers.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">لا يوجد سائقون مسجلون حاليًا.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3">السائق</th>
                    <th className="py-2.5 px-3">الهاتف</th>
                    <th className="py-2.5 px-3">المركبة واللوحة</th>
                    <th className="py-2.5 px-3">المقاعد</th>
                    <th className="py-2.5 px-3">الحالة</th>
                    <th className="py-2.5 px-3">الإجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {drivers.map((d) => (
                    <tr key={d.driverId} className="hover:bg-[#F6F8FC] transition-colors">
                      <td className="py-3 px-3">
                        <div className="font-semibold text-[#0B1D3A]">{d.fullName}</div>
                        <div className="text-slate-500 font-mono-num">{d.email}</div>
                      </td>
                      <td className="py-3 px-3 font-mono-num" dir="ltr">
                        {d.phone || '—'}
                      </td>
                      <td className="py-3 px-3">
                        <div>{d.vehicleType}</div>
                        <div className="text-slate-500 font-mono-num">{d.plateNumber}</div>
                      </td>
                      <td className="py-3 px-3 font-mono-num">
                        {d.availableSeats} / {d.maxSeats}
                      </td>
                      <td className="py-3 px-3 font-semibold text-[#0B1D3A]">{DRIVER_STATUS_LABELS[d.approvalStatus]}</td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          {d.approvalStatus !== 'approved' && (
                            <button
                              type="button"
                              onClick={() => handleDriverApproval(d.driverId, 'approved')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#0B1D3A] text-white font-medium rounded-md hover:bg-[#132C54] transition-colors"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#E5BE5C]" />
                              تفعيل
                            </button>
                          )}
                          {d.approvalStatus !== 'suspended' && (
                            <button
                              type="button"
                              onClick={() => handleDriverApproval(d.driverId, 'suspended')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-red-300 text-red-700 rounded-md hover:bg-red-50 transition-colors"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              إيقاف
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Passengers Directory */}
      {activeTab === 'passengers' && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={passengerSearch}
                onChange={(e) => setPassengerSearch(e.target.value)}
                placeholder="بحث بالاسم أو الهاتف أو البريد..."
                className="px-3 py-2 min-h-[40px] bg-white border border-slate-300 rounded-lg text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  setPassengerPage(1);
                  void loadPassengers();
                }}
                className="px-3.5 py-2 min-h-[40px] bg-[#0B1D3A] hover:bg-[#132C54] text-white text-xs font-semibold rounded-lg transition-colors"
              >
                بحث
              </button>
            </div>
            <span className="text-xs text-slate-500 font-mono-num">
              <Users className="w-3.5 h-3.5 inline ml-1" />
              إجمالي الركاب: {passengerTotal}
            </span>
          </div>

          {passengers.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">لا يوجد ركاب مسجلون بعد.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3">الاسم الكامل</th>
                    <th className="py-2.5 px-3">الهاتف</th>
                    <th className="py-2.5 px-3">البريد الإلكتروني</th>
                    <th className="py-2.5 px-3">تاريخ التسجيل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {passengers.map((p) => (
                    <tr key={p.uid} className="hover:bg-slate-50">
                      <td className="py-3 px-3 font-semibold text-slate-900">{p.fullName}</td>
                      <td className="py-3 px-3 font-mono-num" dir="ltr">
                        {p.phone}
                      </td>
                      <td className="py-3 px-3 font-mono-num">{p.email}</td>
                      <td className="py-3 px-3 font-mono-num">{formatTimestampAr(p.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Rides Explorer */}
      {activeTab === 'rides' && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <input
              type="text"
              value={rideSearch}
              onChange={(e) => setRideSearch(e.target.value)}
              placeholder="بحث بالمسار أو الراكب أو السائق..."
              className="px-3 py-2 min-h-[40px] bg-white border border-slate-300 rounded-lg text-xs lg:col-span-2"
            />
            <select
              value={rideStatusFilter}
              onChange={(e) => {
                setRideStatusFilter(e.target.value as RideStatus | '');
                setRidePage(1);
              }}
              className="px-3 py-2 min-h-[40px] bg-white border border-slate-300 rounded-lg text-xs"
            >
              <option value="">كل الحالات</option>
              {(Object.keys(RIDE_STATUS_LABELS) as RideStatus[]).map((st) => (
                <option key={st} value={st}>
                  {RIDE_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
            <select
              value={rideGovFilter}
              onChange={(e) => {
                setRideGovFilter(e.target.value);
                setRidePage(1);
              }}
              className="px-3 py-2 min-h-[40px] bg-white border border-slate-300 rounded-lg text-xs"
            >
              <option value="">كل المحافظات</option>
              {governorates.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nameAr}
                </option>
              ))}
            </select>
            <input
              type="date"
              aria-label="من تاريخ"
              value={rideDateFrom}
              onChange={(e) => setRideDateFrom(e.target.value)}
              className="px-3 py-2 min-h-[40px] bg-white border border-slate-300 rounded-lg text-xs"
            />
            <button
              type="button"
              onClick={() => {
                setRidePage(1);
                void loadRides();
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] bg-[#0B1D3A] hover:bg-[#132C54] text-white text-xs font-semibold rounded-lg transition-colors"
            >
              <Search className="w-3.5 h-3.5 text-[#E5BE5C]" />
              تصفية
            </button>
          </div>

          <div className="text-xs text-slate-500 font-mono-num">عدد النتائج: {rideTotal}</div>

          {rides.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">لا توجد رحلات مطابقة لمعايير التصفية.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3">المسار</th>
                    <th className="py-2.5 px-3">الراكب</th>
                    <th className="py-2.5 px-3">السائق</th>
                    <th className="py-2.5 px-3">المقاعد / التعرفة</th>
                    <th className="py-2.5 px-3">الحالة</th>
                    <th className="py-2.5 px-3">التاريخ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rides.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F6F8FC] transition-colors">
                      <td className="py-3 px-3 font-medium text-[#0B1D3A]">
                        {r.originName} ← {r.destinationName}
                      </td>
                      <td className="py-3 px-3">{r.passengerName}</td>
                      <td className="py-3 px-3">{r.driverName || 'لم يُعيّن بعد'}</td>
                      <td className="py-3 px-3 font-mono-num">
                        {r.seatsRequested} مقعد · {r.estimatedFare || '—'} ₪
                      </td>
                      <td className="py-3 px-3 font-semibold text-[#0B1D3A]">{RIDE_STATUS_LABELS[r.status]}</td>
                      <td className="py-3 px-3 font-mono-num">{formatTimestampAr(r.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Regions Management */}
      {activeTab === 'regions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0B1D3A]">إضافة منطقة / محطة جديدة</h2>
              <button
                type="button"
                disabled={seedingRegions}
                onClick={handleSeedRegions}
                className="text-xs font-semibold text-[#8A6208] hover:underline"
              >
                {seedingRegions ? 'جاري المزامنة...' : 'مزامنة الكتالوج'}
              </button>
            </div>

            <form onSubmit={handleAddRegion} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#0B1D3A] mb-1">الاسم بالعربية *</label>
                <input
                  type="text"
                  value={regNameAr}
                  onChange={(e) => setRegNameAr(e.target.value)}
                  placeholder="مثال: بلدة عصيرة الشمالية"
                  required
                  className="w-full px-3 py-2 min-h-[40px] border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B1D3A] mb-1">الاسم بالإنجليزية *</label>
                <input
                  type="text"
                  dir="ltr"
                  value={regNameEn}
                  onChange={(e) => setRegNameEn(e.target.value)}
                  placeholder="Asira ash-Shamaliya"
                  required
                  className="w-full px-3 py-2 min-h-[40px] border border-slate-300 rounded-lg text-xs text-right"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-[#0B1D3A] mb-1">المحافظة *</label>
                  <input
                    type="text"
                    value={regGovAr}
                    onChange={(e) => setRegGovAr(e.target.value)}
                    placeholder="نابلس"
                    required
                    className="w-full px-3 py-2 min-h-[40px] border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1D3A] mb-1">النوع *</label>
                  <select
                    value={regType}
                    onChange={(e) => setRegType(e.target.value as RegionType | '')}
                    required
                    className="w-full px-3 py-2 min-h-[40px] border border-slate-300 rounded-lg text-xs"
                  >
                    <option value="">اختر...</option>
                    {(Object.keys(REGION_TYPE_LABELS) as RegionType[]).map((t) => (
                      <option key={t} value={t}>
                        {REGION_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-[#0B1D3A] mb-1">خط العرض (Lat) *</label>
                  <input
                    type="number"
                    step="any"
                    dir="ltr"
                    value={regLat}
                    onChange={(e) => setRegLat(e.target.value)}
                    placeholder="32.2500"
                    required
                    className="w-full px-3 py-2 min-h-[40px] border border-slate-300 rounded-lg text-xs font-mono-num text-right"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B1D3A] mb-1">خط الطول (Lng) *</label>
                  <input
                    type="number"
                    step="any"
                    dir="ltr"
                    value={regLng}
                    onChange={(e) => setRegLng(e.target.value)}
                    placeholder="35.2600"
                    required
                    className="w-full px-3 py-2 min-h-[40px] border border-slate-300 rounded-lg text-xs font-mono-num text-right"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] bg-[#0B1D3A] text-white text-xs font-semibold rounded-lg hover:bg-[#132C54] transition-colors"
              >
                <Plus className="w-4 h-4 text-[#E5BE5C]" />
                إضافة المنطقة
              </button>
            </form>
          </section>

          <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-[#0B1D3A]">قائمة المحافظات والقرى والمحطات</h2>
              <span className="text-xs font-mono-num text-slate-500">{regions.length} منطقة</span>
            </div>

            <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
              {regions.map((reg) => (
                <div key={reg.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <MapPin className="w-3.5 h-3.5 text-[#9A6F10] shrink-0" />
                    <div>
                      <span className="font-semibold text-[#0B1D3A]">{reg.nameAr}</span>
                      <span className="text-slate-500 mr-2">
                        {REGION_TYPE_LABELS[reg.type]} · {reg.governorateAr}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono-num text-slate-400 hidden sm:inline">
                      {reg.lat.toFixed(3)}, {reg.lng.toFixed(3)}
                    </span>
                    {regionsSeededInDb && (
                      <button
                        type="button"
                        onClick={() => handleToggleRegionActive(reg)}
                        className={`px-2.5 py-1 rounded border font-medium ${
                          reg.isActive
                            ? 'text-[#0B1D3A] border-[#C5D2EA] bg-[#EFF3FA]'
                            : 'text-slate-600 border-slate-200 bg-slate-50'
                        }`}
                      >
                        {reg.isActive ? 'مفعّلة' : 'معطّلة'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
