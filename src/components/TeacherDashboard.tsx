import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  LogOut,
  Plus,
  Radio,
  RotateCcw,
  Search,
  ShieldPlus,
  StopCircle,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CLASS_VII_QUESTIONS, CLASS_VIII_QUESTIONS, DEFAULT_EXAM_CONFIGS } from '../data/questions';
import { auth, PRIMARY_ADMIN_EMAIL } from '../firebase';
import {
  addAdminUserInFirestore,
  deleteQuestionInFirestore,
  deleteSessionInFirestore,
  ensureFirestoreSeeded,
  forceSubmitSessionInFirestore,
  removeAdminUserInFirestore,
  resetGradeQuestionsInFirestore,
  saveQuestionInFirestore,
  subscribeTeacherDashboardData,
  updateExamConfigInFirestore,
  type AdminUserRecord,
} from '../services/firestoreExam';
import type {
  ExamConfig,
  ExamQuestion,
  ExamResultPayload,
  ExamSection,
  ExamSession,
  GradeLevel,
  QuestionType,
} from '../types/exam';
import { evaluateExamSession } from '../utils/grading';
import { ExamResult } from './ExamResult';

interface TeacherDashboardProps {
  onLogout: () => void;
}

type DashboardTab = 'live' | 'questions' | 'summary';

function formatTimeSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function TeacherDashboard({ onLogout }: TeacherDashboardProps) {
  const [activeTab, setActiveTab] = useState<DashboardTab>('live');
  const [loading, setLoading] = useState(true);
  const [firestoreConnected, setFirestoreConnected] = useState(false);
  const [configs, setConfigs] = useState<Record<GradeLevel, ExamConfig>>(DEFAULT_EXAM_CONFIGS);
  const [questions, setQuestions] = useState<Record<GradeLevel, ExamQuestion[]>>({
    VII: CLASS_VII_QUESTIONS,
    VIII: CLASS_VIII_QUESTIONS,
  });
  const [rawSessions, setRawSessions] = useState<ExamSession[]>([]);
  const [admins, setAdmins] = useState<AdminUserRecord[]>([]);
  const [liveAlert, setLiveAlert] = useState<string | null>(null);

  // Live Monitor Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [gradeFilter, setGradeFilter] = useState<'ALL' | GradeLevel>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ExamSession['status']>('ALL');
  const [inspectingResult, setInspectingResult] = useState<ExamResultPayload | null>(null);
  const [inspectingViolations, setInspectingViolations] = useState<ExamSession | null>(null);

  // Admin Management Modal
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [adminFeedback, setAdminFeedback] = useState<string | null>(null);

  // Question Management State
  const [manageGrade, setManageGrade] = useState<GradeLevel>('VII');
  const [sectionFilter, setSectionFilter] = useState<'ALL' | ExamSection>('ALL');
  const [questionSearch, setQuestionSearch] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configFeedback, setConfigFeedback] = useState<string | null>(null);
  const [editingQuestion, setEditingQuestion] = useState<Partial<ExamQuestion> | null>(null);
  const [isNewQuestion, setIsNewQuestion] = useState(false);

  const prevViolationsMapRef = useRef<Map<string, number>>(new Map());
  const firstSessionLoadRef = useRef<boolean>(true);

  useEffect(() => {
    let unsub: (() => void) | undefined;
    let active = true;

    void ensureFirestoreSeeded()
      .then(() => {
        if (!active) return;
        unsub = subscribeTeacherDashboardData({
          onConfigs: (nextConfigs) => {
            setConfigs(nextConfigs);
          },
          onQuestions: (nextQuestions) => {
            setQuestions(nextQuestions);
          },
          onSessions: (nextSessions) => {
            setFirestoreConnected(true);
            setLoading(false);

            // Detect real-time violation increases across snapshots
            if (!firstSessionLoadRef.current) {
              for (const s of nextSessions) {
                const prevCount = prevViolationsMapRef.current.get(s.id) ?? 0;
                if (s.violationCount > prevCount && s.violations.length > 0) {
                  const latestViolation = s.violations[s.violations.length - 1];
                  setLiveAlert(
                    `${s.studentName} (${s.className}): Pelanggaran ${latestViolation.count}/3 — ${latestViolation.message}`
                  );
                  window.setTimeout(() => setLiveAlert(null), 5000);
                }
              }
            }
            firstSessionLoadRef.current = false;

            const nextMap = new Map<string, number>();
            for (const s of nextSessions) {
              nextMap.set(s.id, s.violationCount);
            }
            prevViolationsMapRef.current = nextMap;
            setRawSessions(nextSessions);
          },
          onAdmins: (nextAdmins) => {
            setAdmins(nextAdmins);
          },
        });
      })
      .catch(() => {
        setLoading(false);
      });

    return () => {
      active = false;
      if (unsub) unsub();
    };
  }, []);

  // Real-time score calculation for live in-progress sessions
  const sessions = useMemo(() => {
    return rawSessions.map((s) => {
      if (s.status !== 'in_progress') return s;
      const gradeQs = questions[s.grade];
      if (!gradeQs || gradeQs.length === 0) return s;
      const evalRes = evaluateExamSession(s, gradeQs);
      return {
        ...s,
        score: evalRes.score,
        passed: evalRes.passed,
        answeredCount: evalRes.answeredCount,
      };
    });
  }, [rawSessions, questions]);

  const filteredSessions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return sessions.filter((s) => {
      if (gradeFilter !== 'ALL' && s.grade !== gradeFilter) return false;
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (
        q &&
        !s.studentName.toLowerCase().includes(q) &&
        !s.nis.toLowerCase().includes(q) &&
        !s.className.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [sessions, gradeFilter, statusFilter, searchTerm]);

  const stats = useMemo(() => {
    const total = sessions.length;
    const active = sessions.filter((s) => s.status === 'in_progress').length;
    const finished = sessions.filter((s) => s.status !== 'in_progress').length;
    const terminated = sessions.filter((s) => s.status === 'terminated_violation').length;
    const withViolations = sessions.filter((s) => s.violationCount > 0).length;
    const avgScore =
      total > 0
        ? Math.round((sessions.reduce((acc, s) => acc + s.score, 0) / total) * 10) / 10
        : 0;
    const passedCount = sessions.filter((s) => s.passed).length;
    return { total, active, finished, terminated, withViolations, avgScore, passedCount };
  }, [sessions]);

  const handleForceSubmit = async (session: ExamSession) => {
    await forceSubmitSessionInFirestore(session, questions[session.grade] ?? []);
  };

  const handleDeleteSession = async (sessionId: string) => {
    await deleteSessionInFirestore(sessionId);
  };

  const handleInspectStudent = (session: ExamSession) => {
    const gradeQs = questions[session.grade] ?? [];
    const evalRes = evaluateExamSession(session, gradeQs);
    setInspectingResult({
      session: {
        ...session,
        score: evalRes.score,
        maxScore: evalRes.maxScore,
        passed: evalRes.passed,
        answeredCount: evalRes.answeredCount,
      },
      breakdown: evalRes.breakdown,
      items: evalRes.items,
    });
  };

  const handleSaveConfig = async (grade: GradeLevel, patch: Partial<ExamConfig>) => {
    setSavingConfig(true);
    setConfigFeedback(null);
    try {
      await updateExamConfigInFirestore(grade, configs[grade], patch);
      setConfigFeedback(`Pengaturan ujian Kelas ${grade} tersimpan ke Firebase.`);
      window.setTimeout(() => setConfigFeedback(null), 3000);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleResetBank = async (grade: GradeLevel) => {
    await resetGradeQuestionsInFirestore(grade, questions[grade] ?? []);
    setConfigFeedback(`Bank soal Kelas ${grade} dikembalikan ke naskah PDF resmi.`);
    window.setTimeout(() => setConfigFeedback(null), 3000);
  };

  const handleDeleteQuestion = async (grade: GradeLevel, questionId: string) => {
    await deleteQuestionInFirestore(grade, questions[grade] ?? [], questionId);
  };

  const handleSaveQuestionModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingQuestion) return;
    await saveQuestionInFirestore(
      manageGrade,
      questions[manageGrade] ?? [],
      editingQuestion,
      isNewQuestion
    );
    setEditingQuestion(null);
    setIsNewQuestion(false);
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminFeedback(null);
    try {
      await addAdminUserInFirestore(newAdminUid, newAdminEmail);
      setNewAdminUid('');
      setNewAdminEmail('');
      setAdminFeedback('Pengawas berhasil ditambahkan.');
    } catch (err) {
      setAdminFeedback(err instanceof Error ? err.message : 'Gagal menambahkan pengawas.');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'ID Sesi',
      'Nama Siswa',
      'NIS',
      'Kelas',
      'Jenjang',
      'Status',
      'Soal Terjawab',
      'Total Soal',
      'Nilai Akhir',
      'Status Kelulusan',
      'Pelanggaran',
      'Waktu Mulai',
      'Waktu Selesai',
    ];
    const rows = sessions.map((s) => [
      s.id,
      `"${s.studentName.replace(/"/g, '""')}"`,
      s.nis,
      s.className,
      s.grade,
      s.status,
      String(s.answeredCount),
      String(s.totalQuestions),
      String(s.score),
      s.passed ? 'LULUS' : 'TIDAK LULUS',
      `${s.violationCount}/3`,
      s.startedAt,
      s.submittedAt ?? '-',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Rekap-PSAS-ArRohmah-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeConfig = configs[manageGrade];
  const filteredQuestions = useMemo(() => {
    const list = questions[manageGrade] ?? [];
    const q = questionSearch.trim().toLowerCase();
    return list.filter((item) => {
      if (sectionFilter !== 'ALL' && item.section !== sectionFilter) return false;
      if (
        q &&
        !item.prompt.toLowerCase().includes(q) &&
        !item.topic.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [questions, manageGrade, sectionFilter, questionSearch]);

  if (inspectingResult) {
    return (
      <div>
        <div className="no-print border-b border-slate-200 bg-white px-6 py-3">
          <button
            type="button"
            onClick={() => setInspectingResult(null)}
            className="text-xs font-semibold text-[#0B5584] hover:underline"
          >
            ← Kembali ke Dashboard Pemantauan Guru
          </button>
        </div>
        <ExamResult
          result={inspectingResult}
          onReturnHome={() => setInspectingResult(null)}
        />
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {/* Live Violation Notification Toast */}
      {liveAlert && (
        <div
          role="alert"
          className="fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 p-4 text-xs font-semibold text-red-900 shadow-lg"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
          <span>{liveAlert}</span>
        </div>
      )}

      {/* Header Row & Segmented Tabs */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <span className="flex items-center gap-1.5 font-semibold text-emerald-700">
              <Radio className="h-3.5 w-3.5" />
              <span>
                {firestoreConnected
                  ? 'Sinkronisasi Real-Time Firebase Aktif'
                  : 'Menghubungkan ke Firestore...'}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span>SMP Ar Rohmah Bogor IIBS</span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-900">
            Dashboard Pengawas & Manajemen Soal
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('live')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'live'
                  ? 'bg-white text-[#0B5584] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Pemantauan Live</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('questions')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'questions'
                  ? 'bg-white text-[#0B5584] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Manajemen Soal</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('summary')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'summary'
                  ? 'bg-white text-[#0B5584] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span>Rekap Nilai</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setAdminModalOpen(true)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <ShieldPlus className="h-3.5 w-3.5 text-[#0B5584]" />
            <span>Pengawas</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Total Peserta Terdaftar</div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-900">
            {stats.total}
          </div>
          <div className="mt-0.5 text-xs tabular-nums text-slate-500">
            {stats.active} sedang mengerjakan · {stats.finished} selesai
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Rata-rata Nilai Real-Time</div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-[#0B5584]">
            {stats.avgScore}
          </div>
          <div className="mt-0.5 text-xs tabular-nums text-slate-500">
            {stats.passedCount} siswa memenuhi KKM
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Catatan Pelanggaran</div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-amber-700">
            {stats.withViolations}
          </div>
          <div className="mt-0.5 text-xs tabular-nums text-slate-500">
            {stats.terminated} dihentikan otomatis (3/3)
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Bank Soal Aktif</div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-900">
            {questions.VII.length + questions.VIII.length} Butir
          </div>
          <div className="mt-0.5 text-xs tabular-nums text-slate-500">
            Kelas VII ({questions.VII.length}) · Kelas VIII ({questions.VIII.length})
          </div>
        </div>
      </section>

      {/* TAB 1: LIVE MONITORING */}
      {activeTab === 'live' && (
        <section className="mt-6 rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center">
            <div className="relative flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari nama siswa, NIS, atau kelas..."
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-[#0B5584] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={gradeFilter}
                onChange={(e) => setGradeFilter(e.target.value as 'ALL' | GradeLevel)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
              >
                <option value="ALL">Semua Jenjang</option>
                <option value="VII">Kelas VII</option>
                <option value="VIII">Kelas VIII</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'ALL' | ExamSession['status'])
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
              >
                <option value="ALL">Semua Status</option>
                <option value="in_progress">Sedang Mengerjakan</option>
                <option value="submitted">Selesai</option>
                <option value="terminated_violation">Dihentikan (3x Pelanggaran)</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Menghubungkan data pemantauan Firebase...
            </div>
          ) : filteredSessions.length === 0 ? (
            <div className="p-12 text-center">
              <div className="font-display text-sm font-semibold text-slate-800">
                Belum ada sesi siswa yang tampil
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Siswa yang memulai ujian dari halaman utama akan muncul di sini secara langsung beserta progres soal, nilai real-time, dan pelanggaran.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-4 py-3 font-semibold">Siswa</th>
                    <th className="px-4 py-3 font-semibold">Kelas</th>
                    <th className="px-4 py-3 font-semibold">Progres Pengerjaan</th>
                    <th className="px-4 py-3 font-semibold text-right">Nilai Live</th>
                    <th className="px-4 py-3 font-semibold text-center">Pelanggaran</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSessions.map((s) => {
                    const pct =
                      s.totalQuestions > 0
                        ? Math.round((s.answeredCount / s.totalQuestions) * 100)
                        : 0;
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{s.studentName}</div>
                          <div className="font-mono text-[11px] tabular-nums text-slate-500">
                            NIS: {s.nis} · Sisa {formatTimeSec(s.timeRemainingSec)}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-700">
                          {s.className} ({s.grade})
                        </td>
                        <td className="px-4 py-3 min-w-[180px]">
                          <div className="flex items-center justify-between text-[11px] tabular-nums text-slate-600">
                            <span>
                              {s.answeredCount} / {s.totalQuestions} terjawab
                            </span>
                            <span>Soal #{s.currentQuestionIndex + 1}</span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                            <div
                              className="h-full bg-[#0B5584] transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="font-mono text-sm font-bold tabular-nums text-slate-900">
                            {s.score}
                          </div>
                          <div
                            className={`text-[11px] font-semibold ${
                              s.passed ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            {s.passed ? 'LULUS' : `< KKM ${s.kkm}`}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => setInspectingViolations(s)}
                            className={`font-mono text-xs font-bold tabular-nums hover:underline ${
                              s.violationCount === 0
                                ? 'text-emerald-700'
                                : s.violationCount >= 3
                                ? 'text-red-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {s.violationCount} / 3
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          {s.status === 'in_progress' && (
                            <span className="font-semibold text-[#0B5584]">
                              Sedang Mengerjakan
                            </span>
                          )}
                          {(s.status === 'submitted' || s.status === 'finalizing') && (
                            <span className="font-semibold text-emerald-700">Selesai</span>
                          )}
                          {(s.status === 'terminated_violation' ||
                            s.status === 'terminated_finalizing') && (
                            <span className="font-semibold text-red-700">
                              Dihentikan (3x)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleInspectStudent(s)}
                              title="Lihat detail jawaban & pembahasan"
                              className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            {s.status === 'in_progress' && (
                              <button
                                type="button"
                                onClick={() => void handleForceSubmit(s)}
                                title="Akhiri ujian siswa sekarang"
                                className="rounded-md border border-amber-200 bg-amber-50 p-1.5 text-amber-700 hover:bg-amber-100"
                              >
                                <StopCircle className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDeleteSession(s.id)}
                              title="Hapus sesi"
                              className="rounded-md border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 2: MANAJEMEN SOAL OTOMATIS */}
      {activeTab === 'questions' && activeConfig && (
        <section className="mt-6 space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-1.5 rounded-lg bg-slate-100 p-1 self-start">
                {(['VII', 'VIII'] as GradeLevel[]).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setManageGrade(g)}
                    className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors ${
                      manageGrade === g
                        ? 'bg-white text-[#0B5584] shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Paket Soal Kelas {g} ({questions[g].length} Soal)
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleResetBank(manageGrade)}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset ke PDF Resmi</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsNewQuestion(true);
                    setEditingQuestion({
                      grade: manageGrade,
                      section: 'A',
                      type: 'single_choice',
                      prompt: '',
                      options: [
                        { key: 'A', text: '' },
                        { key: 'B', text: '' },
                        { key: 'C', text: '' },
                        { key: 'D', text: '' },
                      ],
                      correctAnswer: 'A',
                      points: 2,
                      topic: 'Informatika',
                      explanation: '',
                    });
                  }}
                  className="flex items-center gap-1.5 rounded-lg bg-[#0B5584] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#09446a]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambah Soal</span>
                </button>
              </div>
            </div>

            {/* Automated Exam Rules Controls */}
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 p-3 text-xs">
                <span className="font-semibold text-slate-700">Status Ujian Dibuka</span>
                <input
                  type="checkbox"
                  checked={activeConfig.isOpen}
                  disabled={savingConfig}
                  onChange={(e) =>
                    void handleSaveConfig(manageGrade, { isOpen: e.target.checked })
                  }
                  className="h-4 w-4 rounded text-[#0B5584]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 p-3 text-xs">
                <span className="font-semibold text-slate-700">Acak Urutan Soal</span>
                <input
                  type="checkbox"
                  checked={activeConfig.shuffleQuestions}
                  disabled={savingConfig}
                  onChange={(e) =>
                    void handleSaveConfig(manageGrade, { shuffleQuestions: e.target.checked })
                  }
                  className="h-4 w-4 rounded text-[#0B5584]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 p-3 text-xs">
                <span className="font-semibold text-slate-700">Acak Pilihan A–D</span>
                <input
                  type="checkbox"
                  checked={activeConfig.shuffleOptions}
                  disabled={savingConfig}
                  onChange={(e) =>
                    void handleSaveConfig(manageGrade, { shuffleOptions: e.target.checked })
                  }
                  className="h-4 w-4 rounded text-[#0B5584]"
                />
              </label>

              <div className="rounded-lg border border-slate-200 p-3 text-xs">
                <label className="block font-semibold text-slate-700">Durasi (Menit)</label>
                <input
                  type="number"
                  min={5}
                  max={240}
                  value={activeConfig.durationMinutes}
                  onChange={(e) =>
                    void handleSaveConfig(manageGrade, {
                      durationMinutes: Number(e.target.value) || 60,
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1 font-mono text-xs tabular-nums"
                />
              </div>

              <div className="rounded-lg border border-slate-200 p-3 text-xs">
                <label className="block font-semibold text-slate-700">KKM Kelulusan</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={activeConfig.kkm}
                  onChange={(e) =>
                    void handleSaveConfig(manageGrade, {
                      kkm: Number(e.target.value) || 78,
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1 font-mono text-xs tabular-nums"
                />
              </div>
            </div>

            {configFeedback && (
              <div className="mt-3 flex items-center gap-2 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                <span>{configFeedback}</span>
              </div>
            )}
          </div>

          {/* Question List Table */}
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center">
              <div className="relative flex-1 max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={questionSearch}
                  onChange={(e) => setQuestionSearch(e.target.value)}
                  placeholder="Cari teks soal atau topik..."
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs"
                />
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                {(['ALL', 'A', 'B', 'C', 'D'] as const).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setSectionFilter(sec)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                      sectionFilter === sec
                        ? 'bg-white text-[#0B5584] shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {sec === 'ALL' ? 'Semua' : `Bag. ${sec}`}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {filteredQuestions.map((q) => (
                <div
                  key={q.id}
                  className="flex flex-col justify-between gap-3 p-4 hover:bg-slate-50/70 sm:flex-row sm:items-start"
                >
                  <div className="space-y-1 text-xs">
                    <div className="font-medium text-slate-500">
                      <span className="font-mono font-bold text-[#0B5584]">#{q.number}</span>
                      <span className="mx-1.5">·</span>
                      <span>Bagian {q.section}</span>
                      <span className="mx-1.5">·</span>
                      <span>{q.topic}</span>
                      <span className="mx-1.5">·</span>
                      <span className="font-mono tabular-nums">{q.points} pt</span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 line-clamp-2">
                      {q.prompt} {q.subPrompt}
                    </p>
                    <div className="text-slate-600">
                      <span>Kunci: </span>
                      <span className="font-mono font-bold text-emerald-700">
                        {Array.isArray(q.correctAnswer)
                          ? q.correctAnswer.join(', ')
                          : q.correctAnswer}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setIsNewQuestion(false);
                        setEditingQuestion(JSON.parse(JSON.stringify(q)));
                      }}
                      className="flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Ubah</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteQuestion(manageGrade, q.id)}
                      className="flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* TAB 3: SUMMARY & CSV EXPORT */}
      {activeTab === 'summary' && (
        <section className="mt-6 space-y-6">
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-6">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Ekspor Rekapitulasi Nilai PSAS
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Unduh seluruh hasil ujian, status kelulusan, dan log pelanggaran ke dalam berkas CSV.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={sessions.length === 0}
              className="flex items-center gap-2 rounded-lg bg-[#0B5584] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#09446a] disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>Unduh Rekap CSV ({sessions.length} Data)</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {(['VII', 'VIII'] as GradeLevel[]).map((g) => {
              const list = sessions.filter((s) => s.grade === g);
              const avg =
                list.length > 0
                  ? Math.round((list.reduce((a, b) => a + b.score, 0) / list.length) * 10) / 10
                  : 0;
              const max = list.length > 0 ? Math.max(...list.map((s) => s.score)) : 0;
              const min = list.length > 0 ? Math.min(...list.map((s) => s.score)) : 0;
              const passed = list.filter((s) => s.passed).length;

              return (
                <div key={g} className="rounded-xl border border-slate-200 bg-white p-6">
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Statistik Kelas {g}
                  </h3>
                  <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <div className="text-xs text-slate-500">Total Peserta</div>
                      <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-slate-900">
                        {list.length}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Rata-rata Nilai</div>
                      <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-[#0B5584]">
                        {avg}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Nilai Tertinggi / Terendah</div>
                      <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900">
                        {max} / {min}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Kelulusan</div>
                      <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-emerald-700">
                        {passed} / {list.length} ({list.length > 0 ? Math.round((passed / list.length) * 100) : 0}%)
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Admin Registry Modal */}
      {adminModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Kelola Pengawas / Admin Firebase
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Admin utama: {PRIMARY_ADMIN_EMAIL}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdminModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600">
              UID Anda saat ini: <span className="font-mono font-semibold text-slate-900">{auth.currentUser?.uid ?? '-'}</span>
            </div>

            <form onSubmit={handleAddAdmin} className="mt-4 space-y-2.5 text-xs">
              <input
                type="text"
                required
                value={newAdminUid}
                onChange={(e) => setNewAdminUid(e.target.value)}
                placeholder="Firebase UID guru pengawas"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
              />
              <input
                type="email"
                required
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="Email Google guru pengawas"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
              {adminFeedback && (
                <div className="text-xs font-medium text-[#0B5584]">{adminFeedback}</div>
              )}
              <button
                type="submit"
                className="w-full rounded-lg bg-[#0B5584] px-4 py-2 font-semibold text-white hover:bg-[#09446a]"
              >
                Tambah Pengawas
              </button>
            </form>

            <div className="mt-4 max-h-40 space-y-1.5 overflow-y-auto border-t border-slate-200 pt-3 text-xs">
              {admins.length === 0 ? (
                <div className="text-slate-500">Belum ada pengawas tambahan.</div>
              ) : (
                admins.map((a) => (
                  <div
                    key={a.uid}
                    className="flex items-center justify-between rounded border border-slate-200 px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-slate-800">{a.email}</div>
                      <div className="truncate font-mono text-[10px] text-slate-500">{a.uid}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void removeAdminUserInFirestore(a.uid)}
                      className="rounded p-1 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Violation Detail Modal */}
      {inspectingViolations && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Log Pelanggaran · {inspectingViolations.studentName}
                </h3>
                <p className="text-xs text-slate-500">
                  Kelas {inspectingViolations.className} · Total {inspectingViolations.violationCount} / 3
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingViolations(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-2.5 max-h-72 overflow-y-auto">
              {inspectingViolations.violations.length === 0 ? (
                <p className="text-xs text-slate-500">Tidak ada catatan pelanggaran.</p>
              ) : (
                inspectingViolations.violations.map((v) => (
                  <div
                    key={v.count}
                    className="rounded-lg border border-red-200 bg-red-50/70 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between font-semibold text-red-800">
                      <span>Pelanggaran #{v.count}</span>
                      <span className="font-mono tabular-nums">
                        {new Date(v.timestamp).toLocaleTimeString('id-ID')}
                      </span>
                    </div>
                    <p className="mt-1 text-red-900">{v.message}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Question Modal */}
      {editingQuestion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-display text-base font-bold text-slate-900">
                {isNewQuestion ? `Tambah Soal Kelas ${manageGrade}` : `Ubah Soal #${editingQuestion.number}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveQuestionModal} className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Bagian</label>
                  <select
                    value={editingQuestion.section ?? 'A'}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        section: e.target.value as ExamSection,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  >
                    <option value="A">Bagian A</option>
                    <option value="B">Bagian B</option>
                    <option value="C">Bagian C</option>
                    <option value="D">Bagian D</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Tipe Soal</label>
                  <select
                    value={editingQuestion.type ?? 'single_choice'}
                    onChange={(e) => {
                      const nextType = e.target.value as QuestionType;
                      setEditingQuestion({
                        ...editingQuestion,
                        type: nextType,
                        correctAnswer:
                          nextType === 'multi_choice'
                            ? ['A', 'B']
                            : nextType === 'true_false'
                            ? 'Benar'
                            : nextType === 'short_answer'
                            ? ''
                            : 'A',
                      });
                    }}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  >
                    <option value="single_choice">Pilihan Ganda</option>
                    <option value="multi_choice">PG Kompleks (2 Jawaban)</option>
                    <option value="true_false">Benar / Salah</option>
                    <option value="short_answer">Isian Singkat</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Bobot Poin</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={editingQuestion.points ?? 2}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        points: Number(e.target.value) || 2,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">Topik Materi</label>
                <input
                  type="text"
                  required
                  value={editingQuestion.topic ?? ''}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, topic: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">Pertanyaan Utama</label>
                <textarea
                  rows={3}
                  required
                  value={editingQuestion.prompt ?? ''}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, prompt: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>

              {(editingQuestion.type === 'single_choice' ||
                editingQuestion.type === 'multi_choice') && (
                <div className="space-y-2">
                  <label className="block font-semibold text-slate-700">Pilihan Jawaban</label>
                  {(['A', 'B', 'C', 'D'] as const).map((k, idx) => {
                    const opts = editingQuestion.options ?? [
                      { key: 'A', text: '' },
                      { key: 'B', text: '' },
                      { key: 'C', text: '' },
                      { key: 'D', text: '' },
                    ];
                    return (
                      <div key={k} className="flex items-center gap-2">
                        <span className="w-5 font-mono font-bold text-slate-600">{k}.</span>
                        <input
                          type="text"
                          value={opts[idx]?.text ?? ''}
                          onChange={(e) => {
                            const nextOpts = [...opts];
                            nextOpts[idx] = { key: k, text: e.target.value };
                            setEditingQuestion({ ...editingQuestion, options: nextOpts });
                          }}
                          className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Kunci Jawaban{' '}
                  {editingQuestion.type === 'multi_choice' ? '(pisahkan dengan koma, misal A,C)' : ''}
                </label>
                <input
                  type="text"
                  required
                  value={
                    Array.isArray(editingQuestion.correctAnswer)
                      ? editingQuestion.correctAnswer.join(',')
                      : editingQuestion.correctAnswer ?? ''
                  }
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (editingQuestion.type === 'multi_choice') {
                      setEditingQuestion({
                        ...editingQuestion,
                        correctAnswer: raw
                          .split(',')
                          .map((s) => s.trim().toUpperCase())
                          .filter(Boolean),
                      });
                    } else {
                      setEditingQuestion({ ...editingQuestion, correctAnswer: raw });
                    }
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Pembahasan Soal
                </label>
                <textarea
                  rows={3}
                  required
                  value={editingQuestion.explanation ?? ''}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, explanation: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingQuestion(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#0B5584] px-4 py-2 font-semibold text-white hover:bg-[#09446a]"
                >
                  Simpan Soal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
