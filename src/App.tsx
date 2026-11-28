import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { BookOpen, LogOut, WifiOff } from 'lucide-react';
import { auth } from './lib/firebase';
import { authRepository } from './repositories/authRepository';
import { regionRepository } from './repositories/regionRepository';
import { notificationRepository } from './repositories/notificationRepository';
import { AppNotification, DriverProfile, Region, UserProfile } from './types/domain';
import { AuthGate } from './components/AuthGate';
import { PassengerWorkspace } from './components/PassengerWorkspace';
import { DriverWorkspace } from './components/DriverWorkspace';
import { AdminWorkspace } from './components/AdminWorkspace';

type WorkspaceMode = 'primary' | 'admin';

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [driverProfile, setDriverProfile] = useState<DriverProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [regions, setRegions] = useState<Region[]>([]);
  const [regionsSeededInDb, setRegionsSeededInDb] = useState(true);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('primary');
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  // Monitor browser network connectivity
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const loadRegions = useCallback(async () => {
    try {
      const res = await regionRepository.listRegions({ limit: 100 });
      setRegions(res.items);
      setRegionsSeededInDb(res.seededInFirestore);
    } catch {
      // Handled gracefully
    }
  }, []);

  useEffect(() => {
    void loadRegions();
  }, [loadRegions]);

  const loadUserContext = useCallback(async (user: User | null) => {
    if (!user || !user.emailVerified) {
      setUserProfile(null);
      setDriverProfile(null);
      setIsAdmin(false);
      return;
    }

    setProfileLoading(true);
    setProfileError(null);
    try {
      const me = await authRepository.fetchMe();
      setUserProfile(me.userProfile);
      setDriverProfile(me.driverProfile);
      setIsAdmin(me.isAdmin);
      if (me.isAdmin && !me.userProfile) {
        setWorkspaceMode('admin');
      }
    } catch (err: any) {
      setProfileError(err?.message || 'تعذر تحميل بيانات الحساب من الخادم.');
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      void loadUserContext(user);
    });
    return () => unsub();
  }, [loadUserContext]);

  // Attach real-time notifications listener only when authenticated & verified
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || !userProfile) {
      setNotifications([]);
      return;
    }
    const unsub = notificationRepository.subscribeToNotifications(firebaseUser.uid, (items) => {
      setNotifications(items);
    });
    return () => unsub();
  }, [firebaseUser, userProfile]);

  const handleLogout = async () => {
    await authRepository.logout();
    setUserProfile(null);
    setDriverProfile(null);
    setIsAdmin(false);
    setWorkspaceMode('primary');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8FC] text-[#0F1F3D]">
      {/* 3-Zone Top Bar Contract — Executive Navy & Gold */}
      <header className="sticky top-0 z-30 bg-[#0B1D3A]/98 backdrop-blur border-b border-[#C59627]/35 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <a
            href="/"
            className="font-display text-lg font-bold tracking-tight text-white hover:text-[#E5BE5C] transition-colors whitespace-nowrap shrink-0"
          >
            تاكسي بلس <span className="text-[#D9B14E]">فلسطين</span>
          </a>

          {/* Zone 2: Clean single-line navigation links */}
          <nav className="flex items-center gap-6 text-sm font-medium text-slate-300 overflow-x-auto">
            {firebaseUser && userProfile && (
              <button
                type="button"
                onClick={() => setWorkspaceMode('primary')}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                  workspaceMode === 'primary'
                    ? 'text-[#E5BE5C] font-semibold underline decoration-[#C59627] decoration-2 underline-offset-8'
                    : 'hover:text-white'
                }`}
              >
                {userProfile.role === 'driver' ? 'بوابة السائق' : 'بوابة الراكب'}
              </button>
            )}

            {firebaseUser && isAdmin && (
              <button
                type="button"
                onClick={() => setWorkspaceMode('admin')}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                  workspaceMode === 'admin'
                    ? 'text-[#E5BE5C] font-semibold underline decoration-[#C59627] decoration-2 underline-offset-8'
                    : 'hover:text-white'
                }`}
              >
                لوحة الإدارة
              </button>
            )}

            <a
              href="/api/docs"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 py-1 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#D9B14E]" />
              توثيق API
            </a>
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center gap-3 shrink-0">
            {firebaseUser ? (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[#0B1D3A] bg-[#D9B14E] hover:bg-[#E5BE5C] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                تسجيل الخروج
              </button>
            ) : (
              <span className="text-xs font-medium text-[#E5BE5C] whitespace-nowrap shrink-0">
                منصة السرفيس الرسمية
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Network Connectivity Banner */}
      {!isOnline && (
        <div className="bg-[#FBF6E8] border-b border-[#E5CF93] px-4 py-2 text-xs text-[#734F09] flex items-center justify-center gap-2">
          <WifiOff className="w-4 h-4 text-[#9A6F10]" />
          <span>انقطع الاتصال بالإنترنت. لن يتمكن التطبيق من إرسال طلبات جديدة حتى عودة الاتصال.</span>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {!authReady || profileLoading ? (
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-14 space-y-4">
            <div className="h-8 w-64 bg-slate-200/80 rounded-lg animate-pulse" />
            <div className="h-48 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          </div>
        ) : profileError ? (
          <div className="max-w-lg mx-auto mt-12 p-6 bg-white border border-red-200 rounded-2xl space-y-3 shadow-sm">
            <h2 className="text-lg font-bold text-red-900">تعذر الاتصال ببيانات الحساب</h2>
            <p className="text-sm text-red-700">{profileError}</p>
            <button
              type="button"
              onClick={() => void loadUserContext(firebaseUser)}
              className="px-4 py-2.5 min-h-[40px] bg-[#0B1D3A] hover:bg-[#132C54] text-white text-xs font-semibold rounded-lg transition-colors"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : !firebaseUser || !firebaseUser.emailVerified || (!userProfile && !(isAdmin && workspaceMode === 'admin')) ? (
          <AuthGate
            firebaseUser={firebaseUser}
            regions={regions}
            onProfileCompleted={() => loadUserContext(auth.currentUser)}
          />
        ) : workspaceMode === 'admin' && isAdmin ? (
          <AdminWorkspace
            regions={regions}
            regionsSeededInDb={regionsSeededInDb}
            onRegionsUpdated={loadRegions}
          />
        ) : userProfile?.role === 'driver' && driverProfile ? (
          <DriverWorkspace
            userProfile={userProfile}
            initialDriverProfile={driverProfile}
            regions={regions}
            notifications={notifications}
          />
        ) : userProfile ? (
          <PassengerWorkspace
            userProfile={userProfile}
            regions={regions}
            notifications={notifications}
          />
        ) : null}
      </main>

      <footer className="border-t border-slate-200/90 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <span className="font-medium text-[#0B1D3A]">
            تاكسي بلس فلسطين · نظام السرفيس المعتمد
          </span>
          <div className="flex items-center gap-5">
            <a href="/Taxi_Plus_Palestine.zip" download className="hover:text-[#0B1D3A] font-medium transition-colors">
              تنزيل المشروع (ZIP)
            </a>
            <a href="/api/openapi.json" target="_blank" rel="noreferrer" className="hover:text-[#0B1D3A] font-medium transition-colors">
              OpenAPI 3.0 JSON
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
