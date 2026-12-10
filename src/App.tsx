import React, { useState, useEffect, useCallback } from 'react';
import {
  ApplicationShell,
  type AppRoute,
} from './components/ApplicationShell';
import { ConfirmDialog } from './components/ui/DesignSystem';
import { DashboardPage } from './pages/DashboardPage';
import { AnalyzeAudioPage } from './pages/AnalyzeAudioPage';
import { LiveMonitorPage } from './pages/LiveMonitorPage';
import { HistoryPage } from './pages/HistoryPage';
import { EvaluationPage } from './pages/EvaluationPage';
import { SettingsPage } from './pages/SettingsPage';
import { AboutResearchPage } from './pages/AboutResearchPage';
import { AuthPage, type AuthMode } from './pages/AuthPage';
import {
  PublicWebsitePage,
  DocumentationView,
  type PublicRoute,
} from './pages/PublicWebsitePage';
import {
  auth,
  onAuthStateChanged,
  signOut,
  updateProfile,
  ensureUserProfileDocument,
  subscribeToUserAnalyses,
  saveAnalysisToFirestore,
  deleteAnalysisFromFirestore,
  deleteAllUserAnalysesFromFirestore,
  type User,
} from './lib/firebase';
import { authenticatedFetch } from './lib/apiClient';
import type {
  AnalysisRecord,
  DetectorModelStatus,
  EvaluationSummaryReport,
} from './types/forensics';

type FullRoute =
  | AppRoute
  | PublicRoute
  | '/login'
  | '/register'
  | '/reset-password'
  | '/forgot-password';

const PUBLIC_ONLY_ROUTES: PublicRoute[] = [
  '/welcome',
  '/product',
  '/research',
  '/methodology',
  '/evaluation-overview',
  '/privacy',
  '/documentation',
];

const WORKSPACE_ROUTES: AppRoute[] = [
  '/',
  '/analyze',
  '/live',
  '/history',
  '/evaluation',
  '/methodology',
  '/documentation',
  '/settings',
];

const PROTECTED_WORKSPACE_ROUTES: AppRoute[] = [
  '/analyze',
  '/live',
  '/history',
  '/evaluation',
  '/settings',
];

const ALL_VALID_ROUTES: FullRoute[] = [
  ...WORKSPACE_ROUTES,
  ...PUBLIC_ONLY_ROUTES,
  '/login',
  '/register',
  '/reset-password',
  '/forgot-password',
];

function normalizeRoutePath(pathname: string): FullRoute {
  if (pathname === '/account') return '/settings';
  if (pathname === '/about') return '/methodology';
  if ((ALL_VALID_ROUTES as string[]).includes(pathname)) {
    return pathname as FullRoute;
  }
  return '/';
}

function resolveInitialRoute(): FullRoute {
  return normalizeRoutePath(window.location.pathname);
}

export function App() {
  const [route, setRoute] = useState<FullRoute>(resolveInitialRoute);
  const [intendedDestination, setIntendedDestination] = useState<AppRoute | null>(
    () => {
      const initial = resolveInitialRoute();
      return (PROTECTED_WORKSPACE_ROUTES as string[]).includes(initial)
        ? (initial as AppRoute)
        : null;
    }
  );
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authInitialized, setAuthInitialized] = useState(false);

  const [modelStatus, setModelStatus] = useState<DetectorModelStatus | null>(
    null
  );
  const [analyses, setAnalyses] = useState<AnalysisRecord[]>([]);
  const [counts, setCounts] = useState<{
    total: number;
    likely_synthetic: number;
    likely_genuine: number;
    inconclusive: number;
  }>({
    total: 0,
    likely_synthetic: 0,
    likely_genuine: 0,
    inconclusive: 0,
  });
  const [meanLatencyMs, setMeanLatencyMs] = useState<number | null>(null);
  const [focusedAnalysis, setFocusedAnalysis] =
    useState<AnalysisRecord | null>(null);
  const [evaluationReport, setEvaluationReport] =
    useState<EvaluationSummaryReport | null>(null);

  const [pendingDeleteRecord, setPendingDeleteRecord] =
    useState<AnalysisRecord | null>(null);
  const [confirmClearAllOpen, setConfirmClearAllOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 3200);
    return () => clearTimeout(t);
  }, [toastMessage]);

  const navigate = useCallback((next: FullRoute | string, replace = false) => {
    const canonical = normalizeRoutePath(next);
    if ((PROTECTED_WORKSPACE_ROUTES as string[]).includes(canonical)) {
      setIntendedDestination(canonical as AppRoute);
    }
    setRoute(canonical);
    if (window.location.pathname !== canonical) {
      if (replace) {
        window.history.replaceState({}, '', canonical);
      } else {
        window.history.pushState({}, '', canonical);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(resolveInitialRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Recompute counts & latency whenever analyses list changes
  useEffect(() => {
    const nextCounts = {
      total: analyses.length,
      likely_synthetic: 0,
      likely_genuine: 0,
      inconclusive: 0,
    };
    let latencySum = 0;
    let latencyCount = 0;
    for (const rec of analyses) {
      if (rec.classification === 'likely_synthetic') {
        nextCounts.likely_synthetic += 1;
      } else if (rec.classification === 'likely_genuine') {
        nextCounts.likely_genuine += 1;
      } else {
        nextCounts.inconclusive += 1;
      }
      if (
        typeof rec.processing_time_ms === 'number' &&
        rec.processing_time_ms > 0
      ) {
        latencySum += rec.processing_time_ms;
        latencyCount += 1;
      }
    }
    setCounts(nextCounts);
    setMeanLatencyMs(
      latencyCount > 0 ? Number((latencySum / latencyCount).toFixed(2)) : null
    );
  }, [analyses]);

  // Subscribe to Authentication state
  useEffect(() => {
    if (!auth) {
      setAuthInitialized(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthInitialized(true);
      if (user) {
        void ensureUserProfileDocument(user).catch(() => {});
      } else {
        setAnalyses([]);
        setFocusedAnalysis(null);
      }
    });
    return () => unsub();
  }, []);

  // Route guard for unauthenticated protected workspace routes and auth routes
  useEffect(() => {
    if (!authInitialized) return;
    const isAuthRoute =
      route === '/login' ||
      route === '/register' ||
      route === '/reset-password' ||
      route === '/forgot-password';
    const isPublicRoute =
      route === '/' || (PUBLIC_ONLY_ROUTES as string[]).includes(route);

    if (!authUser && !isAuthRoute && !isPublicRoute) {
      navigate('/login', true);
    } else if (authUser && isAuthRoute) {
      const target = intendedDestination || '/';
      setIntendedDestination(null);
      navigate(target, true);
    }
  }, [authInitialized, authUser, route, intendedDestination, navigate]);

  const fetchSystemStatus = useCallback(async () => {
    try {
      const statusRes = await fetch('/api/detector/status');
      if (statusRes.ok) {
        const statusData = (await statusRes.json()) as DetectorModelStatus;
        setModelStatus(statusData);
      }
    } catch {
      setModelStatus((prev) =>
        prev ? { ...prev, ready: false, service_reachable: false } : null
      );
    }
  }, []);

  const fetchBackendHistory = useCallback(async () => {
    if (!authUser) return;
    try {
      const res = await authenticatedFetch('/api/analyses');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.analyses) && data.analyses.length > 0) {
          setAnalyses((prev) => {
            const byId = new Map<string, AnalysisRecord>();
            for (const r of prev) byId.set(r.analysis_id, r);
            for (const r of data.analyses as AnalysisRecord[]) {
              if (!byId.has(r.analysis_id)) byId.set(r.analysis_id, r);
            }
            return Array.from(byId.values()).sort((a, b) =>
              b.created_at.localeCompare(a.created_at)
            );
          });
        }
      }
    } catch {
      // Non-fatal
    }
  }, [authUser]);

  // Subscribe to user-scoped Firestore history when authenticated
  useEffect(() => {
    if (!authUser) return;
    const unsub = subscribeToUserAnalyses(
      authUser,
      (firestoreRecords) => {
        setAnalyses(firestoreRecords);
      },
      () => {
        void fetchBackendHistory();
      }
    );
    void fetchBackendHistory();
    return () => unsub();
  }, [authUser, fetchBackendHistory]);

  useEffect(() => {
    void fetchSystemStatus();
    const interval = setInterval(() => {
      void fetchSystemStatus();
    }, 15000);
    return () => clearInterval(interval);
  }, [fetchSystemStatus]);

  const handleAnalysisCompleted = useCallback(
    (record: AnalysisRecord) => {
      setAnalyses((prev) => [
        record,
        ...prev.filter((r) => r.analysis_id !== record.analysis_id),
      ]);
      setFocusedAnalysis(record);
      if (authUser) {
        void saveAnalysisToFirestore(authUser, record).catch(() => {});
      }
    },
    [authUser]
  );

  const handleRecordUpdated = useCallback(
    (updated: AnalysisRecord) => {
      setAnalyses((prev) =>
        prev.map((r) => (r.analysis_id === updated.analysis_id ? updated : r))
      );
      setFocusedAnalysis((prev) =>
        prev?.analysis_id === updated.analysis_id ? updated : prev
      );
      if (authUser) {
        void saveAnalysisToFirestore(authUser, updated).catch(() => {});
      }
    },
    [authUser]
  );

  const executeDeleteAnalysis = async (analysisId: string) => {
    try {
      await authenticatedFetch(
        `/api/analyses/${encodeURIComponent(analysisId)}`,
        {
          method: 'DELETE',
        }
      );
    } catch {
      // Continue with Firestore deletion
    }
    if (authUser) {
      try {
        await deleteAnalysisFromFirestore(authUser, analysisId);
      } catch {
        // Ignore if already absent
      }
    }
    setAnalyses((prev) => prev.filter((r) => r.analysis_id !== analysisId));
    if (focusedAnalysis?.analysis_id === analysisId) {
      setFocusedAnalysis(null);
    }
    showToast(`Deleted analysis ${analysisId}`);
  };

  const executeClearAllHistory = async () => {
    try {
      await authenticatedFetch('/api/analyses', { method: 'DELETE' });
    } catch {
      // Continue with Firestore batch purge
    }
    if (authUser) {
      try {
        await deleteAllUserAnalysesFromFirestore(authUser);
      } catch {
        // Ignore
      }
    }
    setAnalyses([]);
    setFocusedAnalysis(null);
    showToast('Cleared all user analysis history');
  };

  const handleSignOut = async () => {
    if (!auth) return;
    try {
      await signOut(auth);
      setAnalyses([]);
      setFocusedAnalysis(null);
      navigate('/welcome', true);
    } catch {
      showToast('Failed to sign out.');
    }
  };

  const handleUpdateDisplayName = async (nextDisplayName: string) => {
    if (!authUser) return;
    await updateProfile(authUser, { displayName: nextDisplayName });
    try {
      await ensureUserProfileDocument(authUser, nextDisplayName);
    } catch {
      // Non-fatal
    }
    setAuthUser({ ...authUser, displayName: nextDisplayName } as User);
    showToast('Updated researcher profile');
  };

  // Loading state while auth session initializes
  if (!authInitialized) {
    return (
      <div
        className="min-h-screen bg-[#090E19] text-[#F1F5F9] flex items-center justify-center p-6"
        data-testid="auth-loading-screen"
      >
        <div className="bg-[#111B2B] border border-[#26354A] rounded-[12px] px-6 py-5 text-xs font-mono text-[#A3B2C7] flex items-center gap-3">
          <div className="w-3 h-3 rounded-full bg-[#60A5FA] animate-pulse" />
          <span>Initializing Voice Authenticity Lab...</span>
        </div>
      </div>
    );
  }

  // Dedicated Authentication Pages (/login, /register, /reset-password, /forgot-password)
  if (
    route === '/login' ||
    route === '/register' ||
    route === '/reset-password' ||
    route === '/forgot-password'
  ) {
    const authMode: AuthMode =
      route === '/register'
        ? 'register'
        : route === '/reset-password' || route === '/forgot-password'
        ? 'reset'
        : 'login';

    return (
      <AuthPage
        mode={authMode}
        onChangeMode={(nextMode) => {
          if (nextMode === 'register') navigate('/register');
          else if (nextMode === 'reset') navigate('/forgot-password');
          else navigate('/login');
        }}
        onAuthenticated={() => {
          const target = intendedDestination || '/';
          setIntendedDestination(null);
          navigate(target, true);
        }}
        onNavigatePublic={(pubRoute) => navigate(pubRoute as FullRoute)}
      />
    );
  }

  // Public Website Experience for unauthenticated visitors OR explicit public routes (/welcome, /product, /research, /evaluation-overview, /privacy)
  const shouldRenderPublicSite =
    !authUser ||
    route === '/welcome' ||
    route === '/product' ||
    route === '/research' ||
    route === '/evaluation-overview' ||
    route === '/privacy';

  if (shouldRenderPublicSite) {
    const publicRoute: PublicRoute = (
      PUBLIC_ONLY_ROUTES as string[]
    ).includes(route)
      ? (route as PublicRoute)
      : '/welcome';

    return (
      <PublicWebsitePage
        route={publicRoute}
        modelStatus={modelStatus}
        isAuthenticated={Boolean(authUser)}
        onNavigate={(next) => navigate(next as FullRoute)}
      />
    );
  }

  const currentUserSummary = {
    uid: authUser.uid,
    email: authUser.email,
    displayName: authUser.displayName,
  };

  const activeShellRoute: AppRoute = WORKSPACE_ROUTES.includes(
    route as AppRoute
  )
    ? (route as AppRoute)
    : '/';

  return (
    <ApplicationShell
      currentRoute={activeShellRoute}
      onNavigate={(next) => navigate(next as FullRoute)}
      modelStatus={modelStatus}
      historyCount={counts.total}
      currentUser={currentUserSummary}
      onSignOut={() => void handleSignOut()}
    >
      {activeShellRoute === '/' && (
        <DashboardPage
          modelStatus={modelStatus}
          analyses={analyses}
          counts={counts}
          meanLatencyMs={meanLatencyMs}
          onNavigate={(r) => navigate(r as FullRoute)}
          onSelectAnalysis={(rec) => {
            setFocusedAnalysis(rec);
            navigate('/analyze');
          }}
          onRequestDelete={(rec) => setPendingDeleteRecord(rec)}
          onRefreshStatus={() => void fetchSystemStatus()}
          onNotify={showToast}
        />
      )}

      {activeShellRoute === '/analyze' && (
        <AnalyzeAudioPage
          modelStatus={modelStatus}
          focusedRecord={focusedAnalysis}
          onAnalysisCompleted={handleAnalysisCompleted}
          onDeleteAnalysis={(id) => {
            const target = analyses.find((a) => a.analysis_id === id);
            if (target) {
              setPendingDeleteRecord(target);
            } else {
              void executeDeleteAnalysis(id);
            }
          }}
          onRecordUpdated={handleRecordUpdated}
          onNotify={showToast}
        />
      )}

      {activeShellRoute === '/live' && (
        <LiveMonitorPage
          modelStatus={modelStatus}
          onAnalysisCompleted={handleAnalysisCompleted}
          onSelectAnalysis={(rec) => {
            setFocusedAnalysis(rec);
            navigate('/analyze');
          }}
          onNotify={showToast}
        />
      )}

      {activeShellRoute === '/history' && (
        <HistoryPage
          analyses={analyses}
          onRequestDeleteAnalysis={(rec) => setPendingDeleteRecord(rec)}
          onRequestClearHistory={() => setConfirmClearAllOpen(true)}
          onRecordUpdated={handleRecordUpdated}
          onNavigateAnalyze={() => navigate('/analyze')}
          onNotify={showToast}
        />
      )}

      {activeShellRoute === '/evaluation' && (
        <EvaluationPage
          modelStatus={modelStatus}
          evaluationReport={evaluationReport}
          onEvaluationCompleted={(rep) => setEvaluationReport(rep)}
          onNotify={showToast}
        />
      )}

      {activeShellRoute === '/settings' && (
        <SettingsPage
          modelStatus={modelStatus}
          historyCount={counts.total}
          currentUser={currentUserSummary}
          onRefreshStatus={() => void fetchSystemStatus()}
          onRequestClearHistory={() => setConfirmClearAllOpen(true)}
          onUpdateDisplayName={handleUpdateDisplayName}
          onSignOut={() => void handleSignOut()}
        />
      )}

      {activeShellRoute === '/methodology' && (
        <AboutResearchPage modelStatus={modelStatus} />
      )}

      {activeShellRoute === '/documentation' && (
        <DocumentationView
          modelStatus={modelStatus}
          onNavigate={(next) => navigate(next as FullRoute)}
        />
      )}

      {/* Single Analysis Deletion Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(pendingDeleteRecord)}
        title="Delete Forensic Analysis Record"
        description={
          pendingDeleteRecord
            ? `Are you sure you want to permanently remove "${pendingDeleteRecord.filename}" (${pendingDeleteRecord.analysis_id}) from your account history?`
            : ''
        }
        confirmLabel="Delete Record"
        onConfirm={() => {
          if (pendingDeleteRecord) {
            void executeDeleteAnalysis(pendingDeleteRecord.analysis_id);
            setPendingDeleteRecord(null);
          }
        }}
        onCancel={() => setPendingDeleteRecord(null)}
      />

      {/* Clear All History Confirmation Dialog */}
      <ConfirmDialog
        open={confirmClearAllOpen}
        title="Purge All Account Analysis History"
        description={`Are you sure you want to permanently delete all ${counts.total} stored analysis record(s) from your account? This action cannot be undone.`}
        confirmLabel="Purge All Records"
        onConfirm={() => {
          void executeClearAllHistory();
          setConfirmClearAllOpen(false);
        }}
        onCancel={() => setConfirmClearAllOpen(false)}
      />

      {/* Non-Intrusive Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          data-testid="toast-notification"
          className="fixed bottom-5 right-5 z-50 bg-[#152236] border border-[#60A5FA]/50 text-[#F1F5F9] px-4 py-2.5 rounded-[12px] shadow-2xl text-xs font-medium"
        >
          {toastMessage}
        </div>
      )}
    </ApplicationShell>
  );
}
export default App;
