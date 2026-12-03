import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Maximize2,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildResultPayloadForStudentSession,
  finalizeExamSessionInFirestore,
  recordExamViolationInFirestore,
  subscribeStudentSessionDoc,
  updateExamProgressInFirestore,
} from '../services/firestoreExam';
import type {
  ExamConfig,
  ExamResultPayload,
  ExamSession,
  StudentAnswerValue,
  StudentQuestion,
  ViolationLog,
} from '../types/exam';
import { ExamDiagram, QuestionCodeView, QuestionTableView } from './ExamVisual';
import { SchoolLogo } from './SchoolLogo';

interface ExamArenaProps {
  initialSession: ExamSession;
  config: ExamConfig;
  questions: StudentQuestion[];
  onFinished: (result: ExamResultPayload) => void;
}

const SECTION_LABELS: Record<string, string> = {
  A: 'Bagian A · Pilihan Ganda',
  B: 'Bagian B · Pilihan Ganda Kompleks (Pilih 2 Jawaban)',
  C: 'Bagian C · Benar / Salah',
  D: 'Bagian D · Isian Singkat',
};

function formatDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function countAnswered(
  questions: StudentQuestion[],
  ansMap: Record<string, StudentAnswerValue>
): number {
  return questions.filter((q) => {
    const a = ansMap[q.id];
    if (Array.isArray(a)) return a.length > 0;
    return typeof a === 'string' && a.trim() !== '';
  }).length;
}

export function ExamArena({
  initialSession,
  config,
  questions,
  onFinished,
}: ExamArenaProps) {
  const [session, setSession] = useState<ExamSession>(initialSession);
  const [answers, setAnswers] = useState<Record<string, StudentAnswerValue>>(
    initialSession.answers ?? {}
  );
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [currentIdx, setCurrentIdx] = useState<number>(
    initialSession.currentQuestionIndex ?? 0
  );
  const [timeLeft, setTimeLeft] = useState<number>(initialSession.timeRemainingSec);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );
  const [fullscreenBlocked, setFullscreenBlocked] = useState<boolean>(false);
  const [warningModal, setWarningModal] = useState<ViolationLog | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [antiCopyNotice, setAntiCopyNotice] = useState<string | null>(null);

  const hasEnteredFullscreenRef = useRef<boolean>(
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );
  const lastViolationAtRef = useRef<number>(0);
  const warningOpenRef = useRef<boolean>(false);
  const finishedRef = useRef<boolean>(false);
  const timeLeftRef = useRef<number>(timeLeft);
  const answersRef = useRef<Record<string, StudentAnswerValue>>(answers);
  const currentIdxRef = useRef<number>(currentIdx);
  const sessionRef = useRef<ExamSession>(session);
  const debounceTimerRef = useRef<number | null>(null);

  timeLeftRef.current = timeLeft;
  answersRef.current = answers;
  currentIdxRef.current = currentIdx;
  sessionRef.current = session;

  const currentQuestion = questions[currentIdx];

  const answeredCount = useMemo(
    () => countAnswered(questions, answers),
    [questions, answers]
  );

  const requestFullscreenSafe = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        hasEnteredFullscreenRef.current = true;
        setIsFullscreen(true);
        setFullscreenBlocked(false);
      }
    } catch {
      setFullscreenBlocked(true);
    }
  }, []);

  const exitFullscreenSafe = useCallback(async () => {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore exit error
    }
  }, []);

  const flushProgressToFirestore = useCallback(
    async (
      nextAnswers: Record<string, StudentAnswerValue>,
      nextIdx: number
    ) => {
      if (finishedRef.current) return;
      await updateExamProgressInFirestore(sessionRef.current.id, {
        answers: nextAnswers,
        currentQuestionIndex: nextIdx,
        answeredCount: countAnswered(questions, nextAnswers),
        timeRemainingSec: timeLeftRef.current,
      });
    },
    [questions]
  );

  const submitExamNow = useCallback(async () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setSubmitting(true);
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    try {
      const payload = await finalizeExamSessionInFirestore({
        session: sessionRef.current,
        questions,
        answers: answersRef.current,
        timeRemainingSec: timeLeftRef.current,
        terminatedByViolation: false,
      });
      await exitFullscreenSafe();
      onFinished(payload);
    } catch (err) {
      finishedRef.current = false;
      setSubmitting(false);
      throw err;
    }
  }, [exitFullscreenSafe, onFinished, questions]);

  const recordViolation = useCallback(
    async (type: ViolationLog['type'], message: string) => {
      if (finishedRef.current || warningOpenRef.current) return;
      const now = Date.now();
      if (now - lastViolationAtRef.current < 1600) return;
      lastViolationAtRef.current = now;

      const data = await recordExamViolationInFirestore({
        session: sessionRef.current,
        questions,
        answers: answersRef.current,
        config,
        type,
        message,
        timeRemainingSec: timeLeftRef.current,
      });

      if (data.session) {
        setSession(data.session);
      }

      if (data.terminated && data.result) {
        finishedRef.current = true;
        await exitFullscreenSafe();
        onFinished(data.result);
        return;
      }

      if (data.violation) {
        warningOpenRef.current = true;
        setWarningModal(data.violation);
      }
    },
    [config, exitFullscreenSafe, onFinished, questions]
  );

  // Real-time Firestore listener for teacher remote force-submit
  useEffect(() => {
    const unsub = subscribeStudentSessionDoc(initialSession.id, (remoteSession) => {
      if (
        !finishedRef.current &&
        (remoteSession.status === 'submitted' ||
          remoteSession.status === 'terminated_violation')
      ) {
        finishedRef.current = true;
        void buildResultPayloadForStudentSession(remoteSession, questions)
          .then(async (payload) => {
            await exitFullscreenSafe();
            onFinished(payload);
          })
          .catch(() => {
            finishedRef.current = false;
          });
      }
    });

    return () => unsub();
  }, [exitFullscreenSafe, initialSession.id, onFinished, questions]);

  // Countdown timer
  useEffect(() => {
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void submitExamNow();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [submitExamNow]);

  // Periodic heartbeat every 15s to sync remaining time to Firestore
  useEffect(() => {
    const heartbeat = window.setInterval(() => {
      if (finishedRef.current) return;
      void flushProgressToFirestore(answersRef.current, currentIdxRef.current);
    }, 15000);

    return () => window.clearInterval(heartbeat);
  }, [flushProgressToFirestore]);

  // Anti-copy, Tab Lock, Window Blur, and Fullscreen Monitoring
  useEffect(() => {
    const showToast = (msg: string) => {
      setAntiCopyNotice(msg);
      window.setTimeout(() => setAntiCopyNotice(null), 2600);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        void recordViolation('tab_switch', 'Berpindah tab atau meminimalkan jendela browser');
      }
    };

    const handleBlur = () => {
      void recordViolation('window_blur', 'Keluar dari fokus jendela ujian (berpindah aplikasi/jendela)');
    };

    const handleFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (active) {
        hasEnteredFullscreenRef.current = true;
      } else if (hasEnteredFullscreenRef.current && !finishedRef.current) {
        void recordViolation('fullscreen_exit', 'Keluar dari mode Layar Penuh (Full-Screen)');
      }
    };

    const handleCopyCutPaste = (e: ClipboardEvent) => {
      e.preventDefault();
      showToast('Sistem Anti-Copy aktif: menyalin/menempel teks dilarang.');
      void recordViolation('copy_attempt', 'Mencoba menyalin atau menempel konten soal');
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      showToast('Klik kanan dinonaktifkan selama ujian berlangsung.');
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const isCtrlOrMeta = e.ctrlKey || e.metaKey;

      const blockedCtrlKeys = ['c', 'v', 'x', 'a', 'u', 's', 'p'];
      const isDevTools =
        e.key === 'F12' ||
        (isCtrlOrMeta && e.shiftKey && ['i', 'j', 'c'].includes(key));
      const isPrintScreen = e.key === 'PrintScreen';

      if ((isCtrlOrMeta && blockedCtrlKeys.includes(key)) || isDevTools || isPrintScreen) {
        if (
          isCtrlOrMeta &&
          key === 'a' &&
          (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
        ) {
          return;
        }
        e.preventDefault();
        showToast('Pintasan keyboard tersebut dibatasi selama ujian.');
        void recordViolation('shortcut_attempt', `Menekan pintasan terlarang (${e.key.toUpperCase()})`);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('copy', handleCopyCutPaste);
    document.addEventListener('cut', handleCopyCutPaste);
    document.addEventListener('paste', handleCopyCutPaste);
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('copy', handleCopyCutPaste);
      document.removeEventListener('cut', handleCopyCutPaste);
      document.removeEventListener('paste', handleCopyCutPaste);
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [recordViolation]);

  const persistAnswer = useCallback(
    (
      questionId: string,
      nextAnswer: StudentAnswerValue,
      debounceMs = 0,
      nextIndex = currentIdxRef.current
    ) => {
      const nextAnswers = { ...answersRef.current, [questionId]: nextAnswer };
      answersRef.current = nextAnswers;
      setAnswers(nextAnswers);

      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      if (debounceMs > 0) {
        debounceTimerRef.current = window.setTimeout(() => {
          void flushProgressToFirestore(answersRef.current, currentIdxRef.current);
        }, debounceMs);
      } else {
        void flushProgressToFirestore(nextAnswers, nextIndex);
      }
    },
    [flushProgressToFirestore]
  );

  const goToQuestion = useCallback(
    (nextIndex: number) => {
      if (nextIndex < 0 || nextIndex >= questions.length) return;
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      currentIdxRef.current = nextIndex;
      setCurrentIdx(nextIndex);
      void flushProgressToFirestore(answersRef.current, nextIndex);
    },
    [flushProgressToFirestore, questions.length]
  );

  const toggleMultiOption = (questionId: string, optKey: 'A' | 'B' | 'C' | 'D') => {
    const existing = Array.isArray(answers[questionId])
      ? ([...answers[questionId]] as string[])
      : [];
    let updated: string[];
    if (existing.includes(optKey)) {
      updated = existing.filter((k) => k !== optKey);
    } else if (existing.length >= 2) {
      updated = [existing[1], optKey];
    } else {
      updated = [...existing, optKey];
    }
    persistAnswer(questionId, updated, 0);
  };

  const handleCloseWarningAndReturnFullscreen = async () => {
    warningOpenRef.current = false;
    setWarningModal(null);
    await requestFullscreenSafe();
  };

  const violationsRemaining = Math.max(0, (config.maxViolations || 3) - session.violationCount);
  const lowTime = timeLeft <= 300;

  return (
    <div className="exam-locked min-h-screen bg-slate-100 text-slate-900">
      {/* Top Bar with Uploaded Logo on Top-Left */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
          {/* Left: Uploaded Logo + Student Context */}
          <div className="flex items-center gap-4 min-w-0">
            <SchoolLogo className="h-9 w-auto shrink-0" />
            <div className="hidden border-l border-slate-200 pl-4 md:block min-w-0">
              <div className="truncate text-sm font-semibold text-slate-900">
                {session.studentName}
              </div>
              <div className="text-xs text-slate-500">
                Kelas {session.className} · PSAS Informatika {session.grade}
              </div>
            </div>
          </div>

          {/* Center: Timer & Violation Indicator */}
          <div className="flex items-center gap-4 shrink-0">
            <div
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-sm font-semibold tabular-nums ${
                lowTime
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-slate-200 bg-slate-50 text-slate-800'
              }`}
            >
              <Clock className="h-4 w-4" />
              <span>{formatDuration(timeLeft)}</span>
            </div>

            <div
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold tabular-nums ${
                session.violationCount === 0
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                Pelanggaran: {session.violationCount} / {config.maxViolations || 3}
              </span>
            </div>
          </div>

          {/* Right: Finish Exam Button */}
          <button
            type="button"
            onClick={() => setConfirmSubmitOpen(true)}
            disabled={submitting}
            className="flex items-center gap-2 rounded-lg bg-[#0B5584] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#09446a] whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Kumpulkan Ujian</span>
          </button>
        </div>
      </header>

      {/* Anti-Copy Transient Toast */}
      {antiCopyNotice && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900 shadow-md">
          {antiCopyNotice}
        </div>
      )}

      {/* Main Two-Zone Workspace */}
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
        {/* Left/Main Zone: Active Question */}
        <section className="lg:col-span-8">
          {currentQuestion && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="text-xs font-semibold text-[#0B5584]">
                    {SECTION_LABELS[currentQuestion.section]}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    Soal {currentIdx + 1} dari {questions.length} · Topik: {currentQuestion.topic} · Bobot {currentQuestion.points} poin
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setFlagged((prev) => ({
                      ...prev,
                      [currentQuestion.id]: !prev[currentQuestion.id],
                    }))
                  }
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    flagged[currentQuestion.id]
                      ? 'border-amber-300 bg-amber-50 text-amber-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>{flagged[currentQuestion.id] ? 'Ditandai Ragu' : 'Tandai Ragu'}</span>
                </button>
              </div>

              {/* Question Prompt & Rich Media */}
              <div className="mt-5 space-y-3 text-[15px] leading-relaxed text-slate-800">
                <p className="font-medium text-slate-900">
                  <span className="mr-2 font-mono font-semibold text-[#0B5584]">
                    {currentIdx + 1}.
                  </span>
                  {currentQuestion.prompt}
                </p>

                {currentQuestion.diagramId && (
                  <ExamDiagram
                    diagramId={currentQuestion.diagramId}
                    caption={currentQuestion.diagramCaption}
                  />
                )}

                {currentQuestion.table && (
                  <QuestionTableView table={currentQuestion.table} />
                )}

                {currentQuestion.extraNote && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
                    {currentQuestion.extraNote}
                  </div>
                )}

                {currentQuestion.codeBlock && (
                  <QuestionCodeView codeBlock={currentQuestion.codeBlock} />
                )}

                {currentQuestion.subPrompt && (
                  <p className="font-medium text-slate-900">{currentQuestion.subPrompt}</p>
                )}
              </div>

              {/* Answer Controls */}
              <div className="mt-6">
                {currentQuestion.type === 'single_choice' && currentQuestion.options && (
                  <div className="space-y-2.5">
                    {currentQuestion.options.map((opt) => {
                      const selected = answers[currentQuestion.id] === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => persistAnswer(currentQuestion.id, opt.key, 0)}
                          className={`flex w-full items-start gap-3.5 rounded-lg border px-4 py-3 text-left text-sm transition-colors ${
                            selected
                              ? 'border-[#0B5584] bg-sky-50/70 text-slate-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-xs font-bold ${
                              selected
                                ? 'bg-[#0B5584] text-white'
                                : 'border border-slate-300 bg-slate-50 text-slate-700'
                            }`}
                          >
                            {opt.key}
                          </span>
                          <span className="leading-relaxed">{opt.text}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {currentQuestion.type === 'multi_choice' && currentQuestion.options && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Pilih tepat 2 jawaban yang benar.</span>
                      <span className="font-mono font-semibold tabular-nums text-[#0B5584]">
                        Dipilih:{' '}
                        {Array.isArray(answers[currentQuestion.id])
                          ? answers[currentQuestion.id].length
                          : 0}{' '}
                        / 2
                      </span>
                    </div>
                    {currentQuestion.options.map((opt) => {
                      const selectedArr = Array.isArray(answers[currentQuestion.id])
                        ? (answers[currentQuestion.id] as string[])
                        : [];
                      const selected = selectedArr.includes(opt.key);
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => toggleMultiOption(currentQuestion.id, opt.key)}
                          className={`flex w-full items-start gap-3.5 rounded-lg border px-4 py-3 text-left text-sm transition-colors ${
                            selected
                              ? 'border-[#0B5584] bg-sky-50/70 text-slate-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs font-bold ${
                              selected
                                ? 'border-[#0B5584] bg-[#0B5584] text-white'
                                : 'border-slate-300 bg-white text-transparent'
                            }`}
                          >
                            ✓
                          </span>
                          <span className="font-mono text-xs font-bold text-slate-500 mt-0.5">
                            {opt.key}.
                          </span>
                          <span className="leading-relaxed">{opt.text}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {currentQuestion.type === 'true_false' && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    {(currentQuestion.trueFalseLabels ?? ['Benar', 'Salah']).map((label) => {
                      const selected = answers[currentQuestion.id] === label;
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={() => persistAnswer(currentQuestion.id, label, 0)}
                          className={`flex items-center justify-center gap-2 rounded-lg border px-4 py-3.5 text-sm font-semibold transition-colors ${
                            selected
                              ? 'border-[#0B5584] bg-sky-50 text-[#0B5584]'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <CheckCircle2
                            className={`h-4 w-4 ${selected ? 'text-[#0B5584]' : 'text-slate-300'}`}
                          />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {currentQuestion.type === 'short_answer' && (
                  <div>
                    <label
                      htmlFor={`short-${currentQuestion.id}`}
                      className="mb-2 block text-xs font-semibold text-slate-600"
                    >
                      Jawaban Singkat (satu kata, angka, atau formula)
                    </label>
                    <input
                      id={`short-${currentQuestion.id}`}
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      value={
                        typeof answers[currentQuestion.id] === 'string'
                          ? (answers[currentQuestion.id] as string)
                          : ''
                      }
                      onChange={(e) => persistAnswer(currentQuestion.id, e.target.value, 350)}
                      placeholder="Ketik jawaban Anda di sini..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-[#0B5584] focus:outline-none focus:ring-2 focus:ring-[#0B5584]/20"
                    />
                  </div>
                )}
              </div>

              {/* Prev / Next Navigation */}
              <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-5">
                <button
                  type="button"
                  onClick={() => goToQuestion(currentIdx - 1)}
                  disabled={currentIdx === 0}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Sebelumnya</span>
                </button>

                {currentIdx < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => goToQuestion(currentIdx + 1)}
                    className="flex items-center gap-1.5 rounded-lg bg-[#0B5584] px-4 py-2 text-sm font-semibold text-white hover:bg-[#09446a]"
                  >
                    <span>Selanjutnya</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmSubmitOpen(true)}
                    className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    <Send className="h-4 w-4" />
                    <span>Selesai & Kumpulkan</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Right Zone: Question Navigator & Summary */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-display text-sm font-bold text-slate-900">Navigasi Soal</h2>
              <span className="font-mono text-xs font-semibold tabular-nums text-slate-600">
                {answeredCount} / {questions.length} Terjawab
              </span>
            </div>

            <div className="mt-4 grid grid-cols-8 gap-1.5 sm:grid-cols-10 lg:grid-cols-5">
              {questions.map((q, idx) => {
                const ans = answers[q.id];
                const isAnswered = Array.isArray(ans)
                  ? ans.length > 0
                  : typeof ans === 'string' && ans.trim() !== '';
                const isCurrent = idx === currentIdx;
                const isFlagged = Boolean(flagged[q.id]);

                let cls = 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50';
                if (isCurrent) {
                  cls = 'border-[#0B5584] bg-[#0B5584] text-white';
                } else if (isFlagged) {
                  cls = 'border-amber-400 bg-amber-50 text-amber-900';
                } else if (isAnswered) {
                  cls = 'border-emerald-300 bg-emerald-50 text-emerald-800';
                }

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => goToQuestion(idx)}
                    className={`flex h-9 items-center justify-center rounded-md border font-mono text-xs font-semibold tabular-nums transition-colors ${cls}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-600">
              <div className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded border border-emerald-300 bg-emerald-50" />
                <span>Sudah dijawab</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded border border-amber-400 bg-amber-50" />
                <span>Ditandai ragu</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-[#0B5584]" />
                <span>Soal aktif</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded border border-slate-200 bg-white" />
                <span>Belum dijawab</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs text-slate-600">
            <div className="font-semibold text-slate-800">Status Pengawasan Integritas</div>
            <p className="mt-1 leading-relaxed">
              Tetap di layar penuh dan jangan membuka tab lain. Terhitung{' '}
              <strong className="text-red-700">3x pelanggaran</strong>, sistem otomatis mengakhiri ujian Anda.
            </p>
            {!isFullscreen && !fullscreenBlocked && (
              <button
                type="button"
                onClick={requestFullscreenSafe}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-semibold text-slate-800 hover:bg-slate-100"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>Masuk Layar Penuh</span>
              </button>
            )}
          </div>
        </aside>
      </div>

      {/* Mandatory Fullscreen Gate Overlay */}
      {!isFullscreen && !fullscreenBlocked && !hasEnteredFullscreenRef.current && !warningModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/90 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-sky-50 text-[#0B5584]">
              <Maximize2 className="h-6 w-6" />
            </div>
            <h2 className="mt-4 font-display text-lg font-bold text-slate-900">
              Mode Layar Penuh Wajib Aktif
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Klik tombol di bawah untuk mengaktifkan layar penuh dan mulai mengerjakan soal PSAS Informatika Kelas {session.grade}.
            </p>
            <button
              type="button"
              onClick={requestFullscreenSafe}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B5584] px-4 py-3 text-sm font-semibold text-white hover:bg-[#09446a]"
            >
              <Maximize2 className="h-4 w-4" />
              <span>Aktifkan Layar Penuh & Mulai</span>
            </button>
          </div>
        </div>
      )}

      {/* Integrity Violation Warning Modal (Violations 1 and 2) */}
      {warningModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-red-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-red-700">
                  Peringatan Pelanggaran ({warningModal.count} / {config.maxViolations || 3})
                </h2>
                <p className="mt-1 text-sm text-slate-700">{warningModal.message}</p>
              </div>
            </div>

            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs leading-relaxed text-red-800">
              Sisa toleransi pelanggaran Anda tinggal{' '}
              <strong className="font-bold">{violationsRemaining} kali</strong>. Jika mencapai{' '}
              {config.maxViolations || 3} kali pelanggaran, ujian akan{' '}
              <strong>dihentikan secara otomatis</strong>.
            </div>

            <button
              type="button"
              onClick={handleCloseWarningAndReturnFullscreen}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B5584] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#09446a]"
            >
              <Maximize2 className="h-4 w-4" />
              <span>Kembali ke Layar Penuh & Lanjutkan</span>
            </button>
          </div>
        </div>
      )}

      {/* Confirm Submit Modal */}
      {confirmSubmitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Konfirmasi Pengumpulan Ujian
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Anda telah menjawab{' '}
              <strong className="font-semibold text-slate-900 tabular-nums">
                {answeredCount} dari {questions.length} soal
              </strong>
              . Setelah dikumpulkan, jawaban tidak dapat diubah lagi dan nilai beserta pembahasan akan langsung ditampilkan.
            </p>
            {answeredCount < questions.length && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                Masih terdapat {questions.length - answeredCount} soal yang belum diisi.
              </div>
            )}
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(false)}
                disabled={submitting}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Periksa Kembali
              </button>
              <button
                type="button"
                onClick={() => void submitExamNow()}
                disabled={submitting}
                className="rounded-lg bg-[#0B5584] px-4 py-2 text-sm font-semibold text-white hover:bg-[#09446a] disabled:opacity-50"
              >
                {submitting ? 'Memproses Nilai...' : 'Ya, Kumpulkan Sekarang'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
