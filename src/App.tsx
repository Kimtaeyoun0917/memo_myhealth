import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { ChevronDown, LogOut, Sparkles } from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  createHealthRecord,
  deleteHealthRecord,
  ensureUserProfile,
  seedSampleRecords,
  subscribeHealthRecords,
  updateHealthRecord,
  updateUserGoals,
} from './services/healthService';
import type { HealthRecord, HealthRecordDraft, UserProfile } from './types/health';
import { computeMonthlySummaries } from './utils/healthStats';
import { ErrorBoundary } from './components/ErrorBoundary';
import { WelcomeView } from './components/WelcomeView';
import { VoiceRecorderHub } from './components/VoiceRecorderHub';
import { MonthlyWeightBpChart } from './components/MonthlyWeightBpChart';
import { DashboardCharts } from './components/DashboardCharts';
import { MonthlyTrendsView } from './components/MonthlyTrendsView';
import { RecordHistoryView } from './components/RecordHistoryView';
import { ExportBar } from './components/ExportBar';

type NavTab = 'record' | 'dashboard' | 'monthly' | 'history';

const NAV_ITEMS: { id: NavTab; label: string }[] = [
  { id: 'record', label: '오늘 기록' },
  { id: 'dashboard', label: '대시보드' },
  { id: 'monthly', label: '월별 추이' },
  { id: 'history', label: '기록 내역' },
];

function HealthAppContent() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [records, setRecords] = useState<HealthRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [firestoreError, setFirestoreError] = useState<Error | null>(null);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('record');
  const [toast, setToast] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [goalWeightInput, setGoalWeightInput] = useState('');
  const [savingGoal, setSavingGoal] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setRecords([]);
        setLoadingRecords(false);
      }
    });
    return () => {
      unsub();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (ev: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const uid = user?.uid ?? null;

  useEffect(() => {
    if (!authReady || !user || !uid) return;
    let active = true;
    let unsubscribeRecords: (() => void) | null = null;
    setLoadingRecords(true);

    void (async () => {
      try {
        const userProfile = await ensureUserProfile(user);
        if (!active) return;
        setProfile(userProfile);
        setGoalWeightInput(
          userProfile.targetWeightKg !== null ? String(userProfile.targetWeightKg) : '',
        );

        unsubscribeRecords = subscribeHealthRecords(
          uid,
          (items) => {
            if (!active) return;
            setRecords(items);
            setLoadingRecords(false);
          },
          (err) => {
            if (!active) return;
            setLoadingRecords(false);
            setFirestoreError(err);
          },
        );
      } catch (err) {
        if (!active) return;
        setLoadingRecords(false);
        setFirestoreError(err instanceof Error ? err : new Error(String(err)));
      }
    })();

    return () => {
      active = false;
      unsubscribeRecords?.();
    };
  }, [authReady, user, uid]);

  if (firestoreError) {
    throw firestoreError;
  }

  const monthlySummaries = useMemo(() => computeMonthlySummaries(records), [records]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('로그인 창이 닫혔습니다. 다시 시도해 주세요.');
      } else {
        setAuthError('Google 로그인 중 문제가 발생했습니다. 팝업 차단을 해제한 뒤 다시 시도해 주세요.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setMenuOpen(false);
    await signOut(auth);
  };

  const handleSaveRecord = async (draft: HealthRecordDraft) => {
    if (!uid) return;
    setSaving(true);
    try {
      await createHealthRecord(uid, draft);
      showToast('건강 기록이 클라우드에 저장되었습니다.');
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateRecord = async (recordId: string, draft: HealthRecordDraft) => {
    if (!uid) return;
    try {
      await updateHealthRecord(uid, recordId, draft);
      showToast('건강 기록이 수정되었습니다.');
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleDeleteRecord = async (recordId: string) => {
    if (!uid) return;
    try {
      await deleteHealthRecord(uid, recordId);
      showToast('건강 기록이 삭제되었습니다.');
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleSeedSamples = async () => {
    if (!uid || seeding) return;
    setSeeding(true);
    try {
      await seedSampleRecords(uid);
      setProfile((prev) => (prev ? { ...prev, sampleSeeded: true } : prev));
      showToast('5개월치 샘플 기록 8건이 추가되었습니다.');
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSeeding(false);
    }
  };

  const handleSaveTargetWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !profile) return;
    setSavingGoal(true);
    try {
      const parsed = goalWeightInput.trim() ? Number(goalWeightInput) : null;
      const validWeight = parsed !== null && Number.isFinite(parsed) && parsed >= 20 && parsed <= 300 ? parsed : null;
      await updateUserGoals(uid, profile.displayName, validWeight, profile.targetSleepHours);
      setProfile((prev) => (prev ? { ...prev, targetWeightKg: validWeight } : prev));
      setMenuOpen(false);
      showToast('목표 체중이 저장되었습니다.');
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSavingGoal(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF8F6] flex items-center justify-center">
        <p className="text-sm text-[#6D645E]">온기록을 불러오고 있어요...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <WelcomeView onSignIn={handleSignIn} signingIn={signingIn} authError={authError} />
    );
  }

  const displayName = profile?.displayName || user.displayName || '사용자';

  return (
    <div className="min-h-screen bg-[#FAF8F6] flex flex-col">
      {/* 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[#EAE4DD] bg-[#FAF8F6]/95 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('record')}
            className="font-display text-lg font-bold tracking-tight text-[#2B2522] cursor-pointer whitespace-nowrap shrink-0"
          >
            온기록
          </button>

          {/* Zone 2: 4 Clean Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-7" aria-label="주요 메뉴">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active ? 'text-[#2B2522]' : 'text-[#6D645E] hover:text-[#2B2522]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 right-0 bottom-0 h-0.5 bg-[#DF6E60] rounded-full"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Account Trigger */}
          <div className="relative shrink-0" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-[#2B2522] bg-white border border-[#EAE4DD] hover:border-[#D9CFC5] rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span className="max-w-[110px] truncate">{displayName}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#968B83]" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-2 w-64 bg-white border border-[#EAE4DD] rounded-2xl shadow-lg shadow-[#2B2522]/5 p-4 z-40">
                <p className="text-xs text-[#968B83] mb-0.5">클라우드 동기화 계정</p>
                <p className="text-sm font-semibold text-[#2B2522] truncate mb-4">{displayName}</p>

                <form onSubmit={handleSaveTargetWeight} className="pb-4 mb-3 border-b border-[#F0EAE3]">
                  <label className="block text-xs text-[#6D645E] mb-1.5">
                    목표 체중 설정 (kg, 차트 기준선)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.1"
                      min={20}
                      max={300}
                      placeholder="예: 63.0"
                      value={goalWeightInput}
                      onChange={(e) => setGoalWeightInput(e.target.value)}
                      className="flex-1 min-w-0 font-mono text-xs bg-[#FAF8F6] border border-[#EAE4DD] rounded-lg px-2.5 py-1.5"
                    />
                    <button
                      type="submit"
                      disabled={savingGoal}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-[#2B2522] hover:bg-[#3F3733] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                    >
                      저장
                    </button>
                  </div>
                </form>

                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#6D645E] hover:text-[#B84339] hover:bg-[#FCEFF0] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  로그아웃
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
        {/* Compact Mobile Navigation Tabs (non-sticky to preserve mobile viewport) */}
        <nav
          className="md:hidden flex items-center gap-1 p-1 bg-[#F4EFEA] rounded-xl overflow-x-auto"
          aria-label="모바일 메뉴"
        >
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex-1 px-3 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === item.id
                  ? 'bg-white text-[#2B2522] shadow-xs'
                  : 'text-[#6D645E]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {loadingRecords ? (
          <div className="space-y-6">
            <div className="h-72 bg-white border border-[#EAE4DD] rounded-2xl animate-pulse" />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="h-64 bg-white border border-[#EAE4DD] rounded-2xl animate-pulse" />
              <div className="h-64 bg-white border border-[#EAE4DD] rounded-2xl animate-pulse" />
            </div>
          </div>
        ) : (
          <>
            {activeTab === 'record' && (
              <div className="space-y-8">
                <VoiceRecorderHub onSaveRecord={handleSaveRecord} saving={saving} />

                {records.length === 0 && profile && !profile.sampleSeeded && (
                  <div className="bg-[#FBF5EA] border border-[#EFE2C6] rounded-2xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[#2B2522]">
                        월별 차트와 엑셀 내보내기를 바로 체험해 보시겠어요?
                      </p>
                      <p className="text-xs text-[#6D645E] mt-0.5">
                        5개월치 예시 건강 기록 8건을 불러와 Chart.js 라인 차트와 내보내기 기능을 바로 확인하고, 원할 때 언제든 삭제할 수 있습니다.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSeedSamples()}
                      disabled={seeding}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#D4A259] hover:bg-[#C08E45] disabled:opacity-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {seeding ? '불러오는 중...' : '샘플 데이터 8건 불러오기'}
                    </button>
                  </div>
                )}

                {records.length > 0 && (
                  <>
                    <MonthlyWeightBpChart
                      monthlySummaries={monthlySummaries}
                      targetWeightKg={profile?.targetWeightKg}
                    />
                    <ExportBar
                      records={records}
                      monthlySummaries={monthlySummaries}
                      onExportComplete={showToast}
                    />
                  </>
                )}
              </div>
            )}

            {activeTab === 'dashboard' && (
              <div className="space-y-8">
                <ExportBar
                  records={records}
                  monthlySummaries={monthlySummaries}
                  onExportComplete={showToast}
                />
                <DashboardCharts
                  records={records}
                  onJumpToRecord={() => setActiveTab('record')}
                />
              </div>
            )}

            {activeTab === 'monthly' && (
              <MonthlyTrendsView
                records={records}
                monthlySummaries={monthlySummaries}
                targetWeightKg={profile?.targetWeightKg}
                onStartRecording={() => setActiveTab('record')}
                onExportComplete={showToast}
              />
            )}

            {activeTab === 'history' && (
              <RecordHistoryView
                records={records}
                monthlySummaries={monthlySummaries}
                onUpdateRecord={handleUpdateRecord}
                onDeleteRecord={handleDeleteRecord}
                onExportComplete={showToast}
              />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-[#EAE4DD] py-6 mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2 text-xs text-[#968B83]">
          <span>온기록 · 개인 건강 자가 기록 도구 (의료 진단을 대체하지 않습니다)</span>
          <span className="tabular-nums">총 저장 기록 {records.length}건</span>
        </div>
      </footer>

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 bg-[#2B2522] text-[#FAF8F6] text-sm px-4 py-3 rounded-xl shadow-lg max-w-sm"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <HealthAppContent />
    </ErrorBoundary>
  );
}
