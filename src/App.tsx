import { ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ExamArena } from './components/ExamArena';
import { ExamResult } from './components/ExamResult';
import { SchoolLogo } from './components/SchoolLogo';
import { StudentPortal } from './components/StudentPortal';
import { TeacherDashboard } from './components/TeacherDashboard';
import { TeacherPinModal } from './components/TeacherPinModal';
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
  const [configs, setConfigs] = useState<Record<GradeLevel, ExamConfig> | null>(null);
  const [questionCounts, setQuestionCounts] = useState<Record<GradeLevel, number>>({
    VII: 40,
    VIII: 40,
  });

  const [startingExam, setStartingExam] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const [activeSession, setActiveSession] = useState<ExamSession | null>(null);
  const [activeConfig, setActiveConfig] = useState<ExamConfig | null>(null);
  const [activeQuestions, setActiveQuestions] = useState<StudentQuestion[]>([]);
  const [examResult, setExamResult] = useState<ExamResultPayload | null>(null);

  // Teacher auth state kept strictly in memory
  const [teacherModalOpen, setTeacherModalOpen] = useState(false);
  const [teacherToken, setTeacherToken] = useState<string | null>(null);

  const fetchConfigs = useCallback(async () => {
    try {
      const res = await fetch('/api/exam/configs');
      if (res.ok) {
        const data = (await res.json()) as {
          configs: Record<GradeLevel, ExamConfig>;
          questionCounts: Record<GradeLevel, number>;
        };
        setConfigs(data.configs);
        setQuestionCounts(data.questionCounts);
      }
    } catch {
      // Ignore transient error
    }
  }, []);

  useEffect(() => {
    void fetchConfigs();
  }, [fetchConfigs]);

  // Resume active student session if browser refreshed mid-exam
  useEffect(() => {
    const savedId = window.sessionStorage.getItem(ACTIVE_SESSION_KEY);
    if (!savedId) return;

    void fetch(`/api/exam/session/${savedId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            session: ExamSession;
            config: ExamConfig;
            questions?: StudentQuestion[];
            result?: ExamResultPayload;
          } | null
        ) => {
          if (!data) {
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
        }
      )
      .catch(() => undefined);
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
      const res = await fetch('/api/exam/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        error?: string;
        session?: ExamSession;
        config?: ExamConfig;
        questions?: StudentQuestion[];
      };

      if (!res.ok || !data.session || !data.config || !data.questions) {
        setStartError(data.error || 'Tidak dapat memulai sesi ujian.');
        return;
      }

      window.sessionStorage.setItem(ACTIVE_SESSION_KEY, data.session.id);
      setActiveSession(data.session);
      setActiveConfig(data.config);
      setActiveQuestions(data.questions);
      setView('exam');
    } catch {
      setStartError('Gagal terhubung ke server ujian. Silakan coba kembali.');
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
    void fetchConfigs();
  };

  const handleTeacherLogout = () => {
    if (teacherToken) {
      void fetch('/api/teacher/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherToken}` },
      }).catch(() => undefined);
    }
    setTeacherToken(null);
    setView('portal');
    void fetchConfigs();
  };

  // During active exam, ExamArena renders its own dedicated locked header with top-left logo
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
          onStartExam={handleStartExam}
          loading={startingExam}
          error={startError}
        />
      )}

      {view === 'result' && examResult && (
        <ExamResult result={examResult} onReturnHome={handleReturnHome} />
      )}

      {view === 'teacher' && teacherToken && (
        <TeacherDashboard token={teacherToken} onLogout={handleTeacherLogout} />
      )}

      <TeacherPinModal
        open={teacherModalOpen}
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
