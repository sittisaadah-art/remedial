import type { User } from 'firebase/auth';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  ExternalLink,
  Lock,
  LogIn,
  LogOut,
  ShieldAlert,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ExamConfig, GradeLevel } from '../types/exam';

interface StudentPortalProps {
  configs: Record<GradeLevel, ExamConfig> | null;
  questionCounts: Record<GradeLevel, number>;
  firebaseUser: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  authSuggestNewTab: boolean;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onStartExam: (payload: {
    studentName: string;
    nis: string;
    className: string;
    grade: GradeLevel;
  }) => Promise<void>;
  loading: boolean;
  error: string | null;
}

const ROMBEL_BY_GRADE: Record<GradeLevel, string[]> = {
  VII: [
    'VII Akademik',
    'VII Cambridge',
    'VII Cambridge (3)',
    'VII Tahfidz',
    'VII Tahfidz Middle East',
  ],
  VIII: [
    'VIII Akademik',
    'VIII Cambridge',
    'VIII Tahfidz Middle East',
  ],
};

export function StudentPortal({
  configs,
  questionCounts,
  firebaseUser,
  authReady,
  signingIn,
  authError,
  authSuggestNewTab,
  onGoogleSignIn,
  onGoogleSignOut,
  onStartExam,
  loading,
  error,
}: StudentPortalProps) {
  const [studentName, setStudentName] = useState('');
  const [nis, setNis] = useState('');
  const [grade, setGrade] = useState<GradeLevel>('VII');
  const [className, setClassName] = useState('VII Akademik');
  const [pledgeAccepted, setPledgeAccepted] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (firebaseUser?.displayName && !studentName) {
      setStudentName(firebaseUser.displayName);
    }
  }, [firebaseUser, studentName]);

  const activeConfig = configs?.[grade];
  const totalQ = questionCounts[grade] ?? 40;
  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  const handleGradeChange = (nextGrade: GradeLevel) => {
    setGrade(nextGrade);
    setClassName(ROMBEL_BY_GRADE[nextGrade][0]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!firebaseUser) {
      setLocalError('Silakan masuk dengan akun Google Anda terlebih dahulu.');
      return;
    }
    if (studentName.trim().length < 2) {
      setLocalError('Silakan masukkan nama lengkap Anda terlebih dahulu.');
      return;
    }
    if (!pledgeAccepted) {
      setLocalError('Silakan centang persetujuan tata tertib ujian terlebih dahulu.');
      return;
    }
    await onStartExam({
      studentName: studentName.trim(),
      nis: nis.trim() || '-',
      className,
      grade,
    });
  };

  const displayError = localError || error;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
        {/* Left column: Official Exam Brief & Integrity Rules */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
              <span>NPSN 70061534</span>
              <span aria-hidden="true">·</span>
              <span>Semester Ganjil 2026/2027</span>
            </div>

            <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl [text-wrap:balance]">
              Penilaian Sumatif Akhir Semester (PSAS) Informatika
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-[15px]">
              SMP Ar Rohmah Bogor IIBS menyelenggarakan evaluasi berbasis komputer secara real-time.
              Pastikan perangkat dalam kondisi stabil dan tidak membuka tab atau aplikasi lain selama ujian berlangsung.
            </p>

            {/* Exam specs strip */}
            <div className="mt-6 grid grid-cols-3 gap-4 border-y border-slate-200 py-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                  <BookOpen className="h-3.5 w-3.5 text-[#0B5584]" />
                  <span>Jumlah Soal</span>
                </div>
                <div className="mt-1 font-display text-xl font-bold tabular-nums text-slate-900">
                  {totalQ} Butir
                </div>
                <div className="text-xs text-slate-500">Bagian A, B, C, D</div>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                  <Clock className="h-3.5 w-3.5 text-[#0B5584]" />
                  <span>Alokasi Waktu</span>
                </div>
                <div className="mt-1 font-display text-xl font-bold tabular-nums text-slate-900">
                  {activeConfig?.durationMinutes ?? 60} Menit
                </div>
                <div className="text-xs text-slate-500">Penilaian otomatis</div>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#0B5584]" />
                  <span>Batas Kelulusan</span>
                </div>
                <div className="mt-1 font-display text-xl font-bold tabular-nums text-slate-900">
                  KKM {activeConfig?.kkm ?? 78}
                </div>
                <div className="text-xs text-slate-500">Skala 0 – 100</div>
              </div>
            </div>

            {/* Integrity Rules */}
            <div className="mt-6">
              <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900">
                <ShieldAlert className="h-4 w-4 text-amber-600" />
                <span>Tata Tertib & Pengawasan Integritas Ujian</span>
              </h2>
              <ul className="mt-3 space-y-2.5 text-sm text-slate-600">
                <li className="flex items-start gap-2.5">
                  <span className="mt-1 font-mono text-xs font-semibold text-[#0B5584]">01.</span>
                  <span>
                    Ujian berjalan wajib dalam mode <strong className="font-semibold text-slate-800">Layar Penuh (Full-Screen)</strong> hingga seluruh soal selesai dikerjakan.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1 font-mono text-xs font-semibold text-[#0B5584]">02.</span>
                  <span>
                    Sistem <strong className="font-semibold text-slate-800">Anti-Copy & Penguncian Tab</strong> aktif: penyalinan teks, klik kanan, pintasan keyboard, dan perpindahan tab/jendela diawasi secara langsung.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1 font-mono text-xs font-semibold text-red-600">03.</span>
                  <span>
                    Toleransi maksimal adalah <strong className="font-semibold text-red-700">3 kali pelanggaran</strong>. Pada pelanggaran ke-3, sistem akan menghentikan dan mengumpulkan ujian secara otomatis.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1 font-mono text-xs font-semibold text-[#0B5584]">04.</span>
                  <span>
                    Setelah selesai, status kelulusan, rincian nilai, pembahasan lengkap, serta dokumen <strong className="font-semibold text-slate-800">Laporan Hasil PDF</strong> tersedia secara mandiri.
                  </span>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500">
            Jl. Veteran III Jl. Tapos Lbc No. 18, Cileungsi, Kec. Ciawi, Kab. Bogor · www.arrohmahbogor.sch.id
          </div>
        </section>

        {/* Right column: Student Identity & Launch Form */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-5">
          <form onSubmit={handleSubmit} className="flex h-full flex-col justify-between space-y-5">
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Identitas Peserta Ujian
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Masuk dengan akun Google dan pilih jenjang kelas sesuai paket soal PSAS Anda.
                </p>
              </div>

              {/* Google Auth Verification Box */}
              {!authReady ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500">
                  Memeriksa status autentikasi akun...
                </div>
              ) : firebaseUser ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-emerald-800">Akun Google Terverifikasi</div>
                    <div className="truncate text-emerald-700">{firebaseUser.email}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onGoogleSignOut()}
                    className="flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50 shrink-0"
                  >
                    <LogOut className="h-3 w-3" />
                    <span>Ganti</span>
                  </button>
                </div>
              ) : (
                <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-3.5">
                  <div className="text-xs font-semibold text-slate-800">
                    Autentikasi Peserta Ujian
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                    Masuk menggunakan akun Google untuk menyimpan progres jawaban dan hasil ujian secara real-time.
                  </p>
                  <button
                    type="button"
                    onClick={() => void onGoogleSignIn()}
                    disabled={signingIn}
                    className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50"
                  >
                    <LogIn className="h-3.5 w-3.5 text-[#0B5584]" />
                    <span>{signingIn ? 'Menghubungkan ke Google...' : 'Masuk dengan Google'}</span>
                  </button>

                  {authError && (
                    <div
                      role="alert"
                      className="mt-2.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] leading-relaxed font-medium text-red-700"
                    >
                      {authError}
                    </div>
                  )}

                  {(authSuggestNewTab || isInIframe) && authError && (
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0B5584] px-3 py-2 text-[11px] font-semibold text-white transition-colors hover:bg-[#09446a]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Buka Halaman Ujian di Tab Baru untuk Login</span>
                    </a>
                  )}
                </div>
              )}

              {/* Segmented Grade Selector */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Jenjang Kelas
                </label>
                <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1">
                  {(['VII', 'VIII'] as GradeLevel[]).map((g) => {
                    const isOpen = configs ? configs[g].isOpen : true;
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => handleGradeChange(g)}
                        className={`flex items-center justify-center gap-2 rounded-md px-3 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                          grade === g
                            ? 'bg-white text-[#0B5584] shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <span>Kelas {g}</span>
                        {!isOpen && (
                          <span className="text-[11px] font-medium text-red-600">(Tutup)</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="rombel-select" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Rombongan Belajar
                  </label>
                  <select
                    id="rombel-select"
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#0B5584] focus:outline-none focus:ring-2 focus:ring-[#0B5584]/20"
                  >
                    {ROMBEL_BY_GRADE[grade].map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="student-nis" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    NIS / Nomor Peserta
                  </label>
                  <input
                    id="student-nis"
                    type="text"
                    maxLength={40}
                    value={nis}
                    onChange={(e) => setNis(e.target.value)}
                    placeholder="Contoh: 20260701"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-[#0B5584] focus:outline-none focus:ring-2 focus:ring-[#0B5584]/20"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="student-name" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Nama Lengkap Siswa <span className="text-red-600">*</span>
                </label>
                <input
                  id="student-name"
                  type="text"
                  required
                  maxLength={120}
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Masukkan nama lengkap sesuai absensi"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B5584] focus:outline-none focus:ring-2 focus:ring-[#0B5584]/20"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-700">
                <input
                  type="checkbox"
                  checked={pledgeAccepted}
                  onChange={(e) => setPledgeAccepted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0B5584] focus:ring-[#0B5584]"
                />
                <span>
                  Saya bersedia mengerjakan ujian secara jujur dalam mode layar penuh dan memahami bahwa 3 kali pelanggaran akan menghentikan ujian secara otomatis.
                </span>
              </label>

              {displayError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                >
                  {displayError}
                </div>
              )}
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading || !firebaseUser || (activeConfig ? !activeConfig.isOpen : false)}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B5584] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#09446a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5584] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                <span>
                  {loading
                    ? 'Mempersiapkan Ujian...'
                    : !firebaseUser
                    ? 'Masuk dengan Google Dahulu'
                    : activeConfig && !activeConfig.isOpen
                    ? `Ujian Kelas ${grade} Sedang Ditutup`
                    : `Mulai Ujian Kelas ${grade} (Layar Penuh)`}
                </span>
                {!loading && firebaseUser && <ArrowRight className="h-4 w-4" />}
              </button>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
