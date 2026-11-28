import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { Car, CheckCircle2, LogIn, Mail, ShieldCheck, UserCheck } from 'lucide-react';
import { authRepository } from '../repositories/authRepository';
import { FIELD_LIMITS, Region, UserRole } from '../types/domain';

interface AuthGateProps {
  firebaseUser: User | null;
  regions: Region[];
  onProfileCompleted: () => Promise<void>;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  firebaseUser,
  regions,
  onProfileCompleted,
}) => {
  const [authTab, setAuthTab] = useState<'google' | 'email'>('google');
  const [emailMode, setEmailMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);

  // Onboarding Profile State (ALL fields strictly empty by default)
  const [selectedRole, setSelectedRole] = useState<UserRole | ''>('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [maxSeats, setMaxSeats] = useState('');
  const [governorateId, setGovernorateId] = useState('');
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const governorates = regions.filter((r) => r.type === 'governorate');

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await authRepository.signInWithGoogle();
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user') {
        setAuthError('تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.');
      } else {
        setAuthError(err?.message || 'تعذر تسجيل الدخول عبر Google.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!email.trim() || password.length < 6) {
      setAuthError('أدخل بريدًا إلكترونيًا صالحًا وكلمة مرور لا تقل عن 6 أحرف.');
      return;
    }
    setAuthLoading(true);
    try {
      if (emailMode === 'signup') {
        await authRepository.signUpWithEmail(email, password);
        setVerificationSent(true);
      } else {
        await authRepository.signInWithEmail(email, password);
      }
    } catch (err: any) {
      if (err?.code === 'auth/operation-not-allowed') {
        setAuthError(
          'تسجيل الدخول بالبريد وكلمة المرور غير مفعّل حاليًا في وحدة تحكم Firebase. يمكنك استخدام الدخول الفوري عبر Google أو تفعيل Email/Password من Firebase Console.'
        );
      } else if (err?.code === 'auth/invalid-credential' || err?.code === 'auth/wrong-password') {
        setAuthError('البريد الإلكتروني أو كلمة المرور غير صحيحة.');
      } else if (err?.code === 'auth/email-already-in-use') {
        setAuthError('هذا البريد الإلكتروني مسجل مسبقًا. جرّب تسجيل الدخول.');
      } else {
        setAuthError(err?.message || 'تعذر إتمام المصادقة.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCompleteProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);

    if (!selectedRole) {
      setProfileError('يرجى اختيار نوع الحساب (راكب أو سائق) للمتابعة.');
      return;
    }

    const trimmedName = fullName.trim();
    if (trimmedName.length < FIELD_LIMITS.FULL_NAME_MIN || trimmedName.length > FIELD_LIMITS.FULL_NAME_MAX) {
      setProfileError('يرجى إدخال الاسم الكامل الحقيقي (من حرفين إلى 100 حرف).');
      return;
    }

    const trimmedPhone = phone.trim();
    if (!FIELD_LIMITS.PHONE_REGEX.test(trimmedPhone)) {
      setProfileError('يرجى إدخال رقم هاتف فلسطيني صالح (مثال: 0599123456).');
      return;
    }

    if (selectedRole === 'driver') {
      if (vehicleType.trim().length < FIELD_LIMITS.VEHICLE_MIN) {
        setProfileError('يرجى إدخال نوع وموديل المركبة.');
        return;
      }
      if (plateNumber.trim().length < FIELD_LIMITS.PLATE_MIN) {
        setProfileError('يرجى إدخال رقم لوحة المركبة.');
        return;
      }
      const seatsNum = Number(maxSeats);
      if (!Number.isInteger(seatsNum) || seatsNum < 1 || seatsNum > 7) {
        setProfileError('يرجى تحديد عدد المقاعد المتاحة في المركبة (من 1 إلى 7 مقاعد).');
        return;
      }
    }

    setProfileLoading(true);
    try {
      await authRepository.registerProfile({
        role: selectedRole,
        fullName: trimmedName,
        phone: trimmedPhone,
        ...(selectedRole === 'driver'
          ? {
              vehicleType: vehicleType.trim(),
              plateNumber: plateNumber.trim(),
              maxSeats: Number(maxSeats),
              governorateId: governorateId || '',
            }
          : {}),
      });
      await onProfileCompleted();
    } catch (err: any) {
      setProfileError(err?.message || 'تعذر حفظ بيانات الحساب.');
    } finally {
      setProfileLoading(false);
    }
  };

  // Step 2: Signed in via Email/Password but email not verified yet
  if (firebaseUser && !firebaseUser.emailVerified) {
    return (
      <div className="max-w-lg mx-auto mt-10 bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 space-y-4 shadow-sm">
        <div className="flex items-center gap-3 text-[#8A6208]">
          <Mail className="w-6 h-6 shrink-0" />
          <h2 className="text-xl font-bold text-[#0B1D3A]">يرجى تأكيد بريدك الإلكتروني</h2>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          تم إرسال رابط التفعيل إلى <span className="font-mono-num font-semibold text-[#0B1D3A]">{firebaseUser.email}</span>.
          افتح الرابط لتأكيد حسابك ثم اضغط على زر التحديث أدناه.
        </p>
        {verificationSent && (
          <p className="text-xs text-[#0B1D3A] bg-[#EFF3FA] border border-[#D4DEEF] rounded-lg p-2.5">
            تم إرسال رسالة التحقق بنجاح.
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2.5 min-h-[44px] bg-[#0B1D3A] text-white text-sm font-semibold rounded-lg hover:bg-[#132C54] transition-colors"
          >
            لقد فعّلت بريدي، متابعة
          </button>
          <button
            type="button"
            onClick={async () => {
              await authRepository.resendVerificationEmail();
              setVerificationSent(true);
            }}
            className="px-4 py-2.5 min-h-[44px] bg-white border border-slate-300 text-[#0B1D3A] text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors"
          >
            إعادة إرسال الرابط
          </button>
          <button
            type="button"
            onClick={() => authRepository.logout()}
            className="px-4 py-2.5 min-h-[44px] text-slate-600 text-sm hover:text-[#0B1D3A]"
          >
            تسجيل الخروج
          </button>
        </div>
      </div>
    );
  }

  // Step 3: Authenticated user completing empty profile registration
  if (firebaseUser) {
    return (
      <div className="max-w-2xl mx-auto my-8 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm">
        <div className="space-y-1 border-b border-slate-100 pb-4">
          <h2 className="text-2xl font-bold text-[#0B1D3A]">إكمال إنشاء الحساب</h2>
          <p className="text-sm text-slate-600">
            أكمل بياناتك للمتابعة ({firebaseUser.email})
          </p>
        </div>

        <form onSubmit={handleCompleteProfile} className="space-y-5">
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-[#0B1D3A]">اختر نوع الحساب *</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setSelectedRole('passenger')}
                className={`flex items-start gap-3 p-4 rounded-xl border text-right transition-colors min-h-[44px] ${
                  selectedRole === 'passenger'
                    ? 'border-[#0B1D3A] bg-[#EFF3FA] text-[#0B1D3A]'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                }`}
              >
                <UserCheck className="w-5 h-5 mt-0.5 shrink-0 text-[#0B1D3A]" />
                <div>
                  <div className="font-semibold text-sm">حساب راكب</div>
                  <div className="text-xs text-slate-500 mt-0.5">حجز رحلات سرفيس ومتابعة السائق</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedRole('driver')}
                className={`flex items-start gap-3 p-4 rounded-xl border text-right transition-colors min-h-[44px] ${
                  selectedRole === 'driver'
                    ? 'border-[#C59627] bg-[#FBF6E8] text-[#0B1D3A]'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                }`}
              >
                <Car className="w-5 h-5 mt-0.5 shrink-0 text-[#9A6F10]" />
                <div>
                  <div className="font-semibold text-sm">حساب سائق سرفيس</div>
                  <div className="text-xs text-slate-500 mt-0.5">يتطلب اعتماد الإدارة قبل استقبال الطلبات</div>
                </div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="reg-fullname" className="block text-sm font-medium text-[#0B1D3A] mb-1.5">
                الاسم الكامل *
              </label>
              <input
                id="reg-fullname"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="أدخل اسمك الكامل"
                maxLength={100}
                required
                className="w-full px-3.5 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm text-[#0F1F3D] focus:outline-none focus:ring-2 focus:ring-[#C59627] focus:border-[#0B1D3A]"
              />
            </div>

            <div>
              <label htmlFor="reg-phone" className="block text-sm font-medium text-[#0B1D3A] mb-1.5">
                رقم الهاتف *
              </label>
              <input
                id="reg-phone"
                type="tel"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0599XXXXXX"
                maxLength={24}
                required
                className="w-full px-3.5 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm text-right font-mono-num text-[#0F1F3D] focus:outline-none focus:ring-2 focus:ring-[#C59627] focus:border-[#0B1D3A]"
              />
            </div>
          </div>

          {selectedRole === 'driver' && (
            <div className="pt-4 border-t border-slate-100 space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0B1D3A]">
                <ShieldCheck className="w-4 h-4 text-[#9A6F10]" />
                <span>بيانات مركبة السرفيس (يُنشأ الحساب بحالة قيد المراجعة)</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="reg-vehicle" className="block text-sm font-medium text-[#0B1D3A] mb-1.5">
                    نوع وموديل المركبة *
                  </label>
                  <input
                    id="reg-vehicle"
                    type="text"
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value)}
                    placeholder="مثال: مرسيدس سبرنتر أو فورد ترانزيت"
                    maxLength={80}
                    required
                    className="w-full px-3.5 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm text-[#0F1F3D] focus:outline-none focus:ring-2 focus:ring-[#C59627] focus:border-[#0B1D3A]"
                  />
                </div>

                <div>
                  <label htmlFor="reg-plate" className="block text-sm font-medium text-[#0B1D3A] mb-1.5">
                    رقم لوحة المركبة *
                  </label>
                  <input
                    id="reg-plate"
                    type="text"
                    dir="ltr"
                    value={plateNumber}
                    onChange={(e) => setPlateNumber(e.target.value)}
                    placeholder="مثال: 6-1234-90"
                    maxLength={30}
                    required
                    className="w-full px-3.5 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm text-right font-mono-num text-[#0F1F3D] focus:outline-none focus:ring-2 focus:ring-[#C59627] focus:border-[#0B1D3A]"
                  />
                </div>

                <div>
                  <label htmlFor="reg-seats" className="block text-sm font-medium text-[#0B1D3A] mb-1.5">
                    عدد المقاعد المتاحة للركاب (1–7) *
                  </label>
                  <select
                    id="reg-seats"
                    value={maxSeats}
                    onChange={(e) => setMaxSeats(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm text-[#0F1F3D] focus:outline-none focus:ring-2 focus:ring-[#C59627] focus:border-[#0B1D3A]"
                  >
                    <option value="">اختر عدد المقاعد...</option>
                    {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                      <option key={n} value={String(n)}>
                        {n} {n === 1 ? 'مقعد' : n === 2 ? 'مقعدان' : 'مقاعد'}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="reg-gov" className="block text-sm font-medium text-[#0B1D3A] mb-1.5">
                    المحافظة الأساسية للعمل
                  </label>
                  <select
                    id="reg-gov"
                    value={governorateId}
                    onChange={(e) => setGovernorateId(e.target.value)}
                    className="w-full px-3.5 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm text-[#0F1F3D] focus:outline-none focus:ring-2 focus:ring-[#C59627] focus:border-[#0B1D3A]"
                  >
                    <option value="">اختر المحافظة (اختياري)...</option>
                    {governorates.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.nameAr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {profileError && (
            <div className="p-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {profileError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => authRepository.logout()}
              className="px-4 py-2.5 min-h-[44px] text-sm text-slate-600 hover:text-[#0B1D3A]"
            >
              تبديل الحساب
            </button>
            <button
              type="submit"
              disabled={profileLoading}
              className="px-6 py-2.5 min-h-[44px] bg-[#0B1D3A] text-white text-sm font-semibold rounded-lg hover:bg-[#132C54] transition-colors disabled:opacity-60"
            >
              {profileLoading ? 'جاري الحفظ...' : 'حفظ البيانات والمتابعة'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // Step 1: Unauthenticated Welcome + Real Firebase Auth Sign-In
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 lg:py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Executive Navy Official Presentation Panel */}
        <div className="lg:col-span-7 navy-official-panel text-white rounded-2xl p-6 sm:p-10 flex flex-col justify-between space-y-8 border border-[#1E3D6F] shadow-sm">
          <div className="space-y-4">
            <div className="text-xs font-semibold text-[#E5BE5C] tracking-wide">
              النقل المشترك الذكي · فلسطين
            </div>
            <h1 className="text-3xl sm:text-5xl font-bold text-white leading-tight max-w-2xl">
              حجز وإدارة رحلات السرفيس في فلسطين
            </h1>
            <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-xl">
              ربط مباشر بين الركاب والسائقين المعتمدين مع تتبع فوري عبر الخريطة.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-white/12">
            <div className="p-4 rounded-xl bg-white/[0.05] border border-white/12 space-y-1">
              <div className="text-sm font-bold text-[#E5BE5C]">للركاب</div>
              <div className="text-xs text-slate-200 leading-relaxed">
                حجز من 1 إلى 7 مقاعد وتتبع مباشر.
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white/[0.05] border border-white/12 space-y-1">
              <div className="text-sm font-bold text-[#E5BE5C]">للسائقين</div>
              <div className="text-xs text-slate-200 leading-relaxed">
                اعتماد إداري واستلام الطلبات بسهولة.
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white/[0.05] border border-white/12 space-y-1">
              <div className="text-sm font-bold text-[#E5BE5C]">للإدارة</div>
              <div className="text-xs text-slate-200 leading-relaxed">
                تفعيل السائقين وإدارة المناطق والرحلات.
              </div>
            </div>
          </div>
        </div>

        {/* Crisp Alabaster & Navy Auth Form Card */}
        <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 flex flex-col justify-center space-y-5 shadow-sm">
          <div className="space-y-1 border-b border-slate-100 pb-4">
            <h2 className="text-xl font-bold text-[#0B1D3A]">تسجيل الدخول أو إنشاء حساب</h2>
            <p className="text-xs text-slate-500">مصادقة آمنة عبر Firebase</p>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-[#EFF3FA] rounded-xl border border-[#DCE3F0]">
            <button
              type="button"
              onClick={() => {
                setAuthTab('google');
                setAuthError(null);
              }}
              className={`py-2.5 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                authTab === 'google'
                  ? 'bg-[#0B1D3A] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#0B1D3A]'
              }`}
            >
              الدخول عبر Google
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab('email');
                setAuthError(null);
              }}
              className={`py-2.5 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                authTab === 'email'
                  ? 'bg-[#0B1D3A] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#0B1D3A]'
              }`}
            >
              البريد وكلمة المرور
            </button>
          </div>

          {authTab === 'google' ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={authLoading}
                className="w-full flex items-center justify-center gap-2.5 px-4 py-3 min-h-[48px] bg-[#0B1D3A] text-white text-sm font-semibold rounded-xl hover:bg-[#132C54] border border-[#C59627]/40 transition-colors disabled:opacity-60"
              >
                <LogIn className="w-4 h-4 text-[#E5BE5C]" />
                {authLoading ? 'جاري الاتصال...' : 'المتابعة باستخدام حساب Google'}
              </button>
              <div className="flex items-center gap-2 text-xs text-slate-600 bg-[#FBF6E8] border border-[#E5CF93] rounded-lg px-3 py-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#9A6F10] shrink-0" />
                <span>دخول فوري ومباشر بحساب Google.</span>
              </div>
            </div>
          ) : (
            <form onSubmit={handleEmailAuth} className="space-y-3.5">
              <div className="flex items-center gap-4 text-xs font-medium border-b border-slate-100 pb-2.5">
                <button
                  type="button"
                  onClick={() => setEmailMode('login')}
                  className={
                    emailMode === 'login'
                      ? 'text-[#0B1D3A] font-bold underline decoration-[#C59627] decoration-2 underline-offset-8'
                      : 'text-slate-500 hover:text-[#0B1D3A]'
                  }
                >
                  لدي حساب مسبق
                </button>
                <button
                  type="button"
                  onClick={() => setEmailMode('signup')}
                  className={
                    emailMode === 'signup'
                      ? 'text-[#0B1D3A] font-bold underline decoration-[#C59627] decoration-2 underline-offset-8'
                      : 'text-slate-500 hover:text-[#0B1D3A]'
                  }
                >
                  إنشاء حساب جديد
                </button>
              </div>

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-[#0B1D3A] mb-1">
                  البريد الإلكتروني
                </label>
                <input
                  id="auth-email"
                  type="email"
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  required
                  className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm text-right text-[#0F1F3D] focus:outline-none focus:ring-2 focus:ring-[#C59627] focus:border-[#0B1D3A]"
                />
              </div>

              <div>
                <label htmlFor="auth-pass" className="block text-xs font-medium text-[#0B1D3A] mb-1">
                  كلمة المرور
                </label>
                <input
                  id="auth-pass"
                  type="password"
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  minLength={6}
                  required
                  className="w-full px-3 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-lg text-sm text-right text-[#0F1F3D] focus:outline-none focus:ring-2 focus:ring-[#C59627] focus:border-[#0B1D3A]"
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full px-4 py-2.5 min-h-[44px] bg-[#0B1D3A] text-white text-sm font-semibold rounded-xl hover:bg-[#132C54] transition-colors disabled:opacity-60"
              >
                {authLoading
                  ? 'جاري التنفيذ...'
                  : emailMode === 'signup'
                  ? 'إنشاء الحساب'
                  : 'تسجيل الدخول'}
              </button>
            </form>
          )}

          {authError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg leading-relaxed">
              {authError}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
