import { onAuthStateChanged, type User } from 'firebase/auth';
import { ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ExamArena } from './components/ExamArena';
import { ExamResult } from './components/ExamResult';
import { SchoolLogo } from './components/SchoolLogo';
import { StudentPortal } from './components/StudentPortal';
import { TeacherDashboard } from './components/TeacherDashboard';
import { TeacherPinModal } from './components/TeacherPinModal';
import { CLASS_VII_QUESTIONS, CLASS_VIII_QUESTIONS, DEFAULT_EXAM_CONFIGS } from './data/questions';
import { auth, formatFirebaseAuthError, signInWithGoogle, signOutUser } from './firebase';
import {
  resumeSessionFromFirestore,
  startExamSessionInFirestore,
  subscribePublicConfigsAndCounts,
} from './services/firestoreExam';
import type {
  ExamConfig,
  ExamResultPayload,
  ExamSession,
  GradeLevel,
  StudentQuestion,
} from './types/exam';

type AppView = 'portal' | 'exam' | 'result' | 'teacher';

const ACTIVE_SESSION_KEY = 'psas_active_session_id';

export default function App() {
  const [view, setView] = useState<AppView>('portal');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const [configs, setConfigs] = useState<Record<GradeLevel, ExamConfig>>(DEFAULT_EXAM_CONFIGS);
  const [questionCounts, setQuestionCounts] = useState<Record<GradeLevel, number>>({
    VII: CLASS_VII_QUESTIONS.length,
    VIII: CLASS_VIII_QUESTIONS.length,
  });

  const [startingExam, setStartingExam] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuggestNewTab, setAuthSuggestNewTab] = useState(false);

  const [activeSession, setActiveSession] = useState<ExamSession | null>(null);
  const [activeConfig, setActiveConfig] = useState<ExamConfig | null>(null);
  const [activeQuestions, setActiveQuestions] = useState<StudentQuestion[]>([]);
  const [examResult, setExamResult] = useState<ExamResultPayload | null>(null);

  // Teacher PIN auth state kept strictly in memory
  const [teacherModalOpen, setTeacherModalOpen] = useState(false);
  const [teacherToken, setTeacherToken] = useState<string | null>(null);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        setAuthError(null);
        setAuthSuggestNewTab(false);
      }
    });
    return () => unsubAuth();
  }, []);

  // Subscribe to Firestore exam configs & public question counts only when authenticated
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setConfigs(DEFAULT_EXAM_CONFIGS);
      setQuestionCounts({
        VII: CLASS_VII_QUESTIONS.length,
        VIII: CLASS_VIII_QUESTIONS.length,
      });
      return;
    }

    const unsub = subscribePublicConfigsAndCounts(({ configs: nextConfigs, questionCounts: nextCounts }) => {
      setConfigs(nextConfigs);
      setQuestionCounts(nextCounts);
    });

    return () => unsub();
  }, [authReady, firebaseUser]);

  // Resume active student session from Firestore if browser refreshed mid-exam
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const savedId = window.sessionStorage.getItem(ACTIVE_SESSION_KEY);
    if (!savedId) return;

    void resumeSessionFromFirestore(savedId)
      .then((data) => {
        if (!data) {
          window.sessionStorage.removeItem(ACTIVE_SESSION_KEY);
          return;
        }
        if (data.session.studentUid && data.session.studentUid !== firebaseUser.uid) {
          window.sessionStorage.removeItem(ACTIVE_SESSION_KEY);
          return;
        }
        if (data.session.status === 'in_progress' && data.questions) {
          setActiveSession(data.session);
          setActiveConfig(data.config);
          setActiveQuestions(data.questions);
          setView('exam');
        } else if (data.result) {
          setExamResult(data.result);
          setView('result');
        }
      })
      .catch(() => {
        window.sessionStorage.removeItem(ACTIVE_SESSION_KEY);
      });
  }, [authReady, firebaseUser]);

  const handleGoogleSignIn = useCallback(async (): Promise<User | null> => {
    setStartError(null);
    setAuthError(null);
    setAuthSuggestNewTab(false);
    setSigningIn(true);
    try {
      const user = await signInWithGoogle();
      return user;
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      setAuthError(formatted.message);
      setAuthSuggestNewTab(formatted.suggestNewTab);
      return null;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const handleGoogleSignOut = useCallback(async () => {
    window.sessionStorage.removeItem(ACTIVE_SESSION_KEY);
    setAuthError(null);
    setAuthSuggestNewTab(false);
    await signOutUser();
  }, []);

  const handleStartExam = async (payload: {
    studentName: string;
    nis: string;
    className: string;
    grade: GradeLevel;
  }) => {
    setStartError(null);
    setStartingExam(true);

    // Trigger fullscreen directly within user click gesture
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        void document.documentElement.requestFullscreen().catch(() => undefined);
      }
    } catch {
      // Handled inside ExamArena gate if rejected
    }

    try {
      const data = await startExamSessionInFirestore(payload);
      window.sessionStorage.setItem(ACTIVE_SESSION_KEY, data.session.id);
      setActiveSession(data.session);
      setActiveConfig(data.config);
      setActiveQuestions(data.questions);
      setView('exam');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal terhubung ke database Firebase. Silakan coba kembali.';
      setStartError(msg);
    } finally {
      setStartingExam(false);
    }
  };

  const handleExamFinished = (result: ExamResultPayload) => {
    setExamResult(result);
    setActiveSession(null);
    setView('result');
  };

  const handleReturnHome = () => {
    window.sessionStorage.removeItem(ACTIVE_SESSION_KEY);
    setExamResult(null);
    setActiveSession(null);
    setView('portal');
  };

  const handleTeacherLogout = () => {
    if (teacherToken && teacherToken !== 'firestore-admin-verified') {
      void fetch('/api/teacher/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherToken}` },
      }).catch(() => undefined);
    }
    setTeacherToken(null);
    setView('portal');
  };

  if (view === 'exam' && activeSession && activeConfig) {
    return (
      <ExamArena
        initialSession={activeSession}
        config={activeConfig}
        questions={activeQuestions}
        onFinished={handleExamFinished}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navigation Bar (Top-Left Logo Contract) */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={view === 'teacher' ? undefined : handleReturnHome}
            className="flex items-center gap-3 text-left shrink-0 focus-visible:outline-none"
          >
            <SchoolLogo className="h-10 w-auto" />
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <span className="whitespace-nowrap shrink-0 text-slate-800 font-semibold">
              PSAS Informatika 2026/2027
            </span>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <span className="whitespace-nowrap shrink-0">Kelas VII &amp; VIII</span>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {view === 'teacher' ? (
              <button
                type="button"
                onClick={() => setView('portal')}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                Portal Ujian Siswa
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (teacherToken) {
                    setView('teacher');
                  } else {
                    setTeacherModalOpen(true);
                  }
                }}
                className="flex items-center gap-2 rounded-lg bg-[#0B5584] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#09446a] whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Dashboard Guru</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {view === 'portal' && (
        <StudentPortal
          configs={configs}
          questionCounts={questionCounts}
          firebaseUser={firebaseUser}
          authReady={authReady}
          signingIn={signingIn}
          authError={authError}
          authSuggestNewTab={authSuggestNewTab}
          onGoogleSignIn={async () => {
            await handleGoogleSignIn();
          }}
          onGoogleSignOut={handleGoogleSignOut}
          onStartExam={handleStartExam}
          loading={startingExam}
          error={startError}
        />
      )}

      {view === 'result' && examResult && (
        <ExamResult result={examResult} onReturnHome={handleReturnHome} />
      )}

      {view === 'teacher' && teacherToken && (
        <TeacherDashboard onLogout={handleTeacherLogout} />
      )}

      <TeacherPinModal
        open={teacherModalOpen}
        firebaseUser={firebaseUser}
        authError={authError}
        authSuggestNewTab={authSuggestNewTab}
        onGoogleSignIn={handleGoogleSignIn}
        onClose={() => setTeacherModalOpen(false)}
        onAuthenticated={(token) => {
          setTeacherToken(token);
          setTeacherModalOpen(false);
          setView('teacher');
        }}
      />
    </div>
  );
}
