import {
  AlertOctagon,
  CheckCircle2,
  Download,
  Home,
  Printer,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ExamResultPayload, ExamSection, StudentAnswerValue } from '../types/exam';
import { downloadStudentResultPdf } from '../utils/pdfReport';
import { ExamDiagram, QuestionCodeView, QuestionTableView } from './ExamVisual';
import { SchoolLogo } from './SchoolLogo';

interface ExamResultProps {
  result: ExamResultPayload;
  onReturnHome: () => void;
}

function formatAnswer(ans: StudentAnswerValue | null): string {
  if (ans === null || ans === undefined) return 'Tidak dijawab';
  if (Array.isArray(ans)) return ans.length > 0 ? ans.join(', ') : 'Tidak dijawab';
  return ans.trim() !== '' ? ans : 'Tidak dijawab';
}

export function ExamResult({ result, onReturnHome }: ExamResultProps) {
  const { session, breakdown, items } = result;
  const [filterMode, setFilterMode] = useState<'all' | 'incorrect' | 'correct'>('all');
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const filteredItems = useMemo(() => {
    if (filterMode === 'correct') return items.filter((i) => i.isCorrect);
    if (filterMode === 'incorrect') return items.filter((i) => !i.isCorrect);
    return items;
  }, [filterMode, items]);

  const totalCorrect = useMemo(
    () => items.filter((i) => i.isCorrect).length,
    [items]
  );

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      await downloadStudentResultPdf(result);
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      {/* Termination Banner if stopped by 3 violations */}
      {session.status === 'terminated_violation' && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-red-900"
        >
          <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div className="text-sm">
            <div className="font-display font-bold">
              Ujian Dihentikan Otomatis (3x Pelanggaran Integritas)
            </div>
            <p className="mt-1 text-xs leading-relaxed text-red-800">
              {session.terminationReason ||
                'Sistem mendeteksi 3 kali pelanggaran aturan layar penuh / penguncian tab sehingga ujian langsung diakhiri dan dinilai berdasarkan jawaban yang telah masuk.'}
            </p>
          </div>
        </div>
      )}

      {/* Official Result Certificate Card with School Logo */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-5 border-b border-slate-200 pb-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <SchoolLogo className="h-14 w-auto shrink-0" />
            <div className="border-l border-slate-200 pl-4">
              <div className="text-xs font-medium text-slate-500">
                Yayasan Pendidikan Islam Ar Rohmah Malang · NPSN 70061534
              </div>
              <h1 className="mt-0.5 font-display text-lg font-bold text-slate-900 sm:text-xl">
                Hasil Penilaian Sumatif Akhir Semester (PSAS)
              </h1>
              <div className="text-xs text-slate-600">
                Mata Pelajaran Informatika · Kelas {session.grade} · Semester Ganjil 2026/2027
              </div>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={downloadingPdf}
              className="flex items-center gap-2 rounded-lg bg-[#0B5584] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#09446a] disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              <span>{downloadingPdf ? 'Menyiapkan PDF...' : 'Unduh Hasil PDF'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Printer className="h-4 w-4" />
              <span>Cetak</span>
            </button>
            <button
              type="button"
              onClick={onReturnHome}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap"
            >
              <Home className="h-4 w-4" />
              <span>Beranda</span>
            </button>
          </div>
        </div>

        {/* Student Details & Final Grade */}
        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-12">
          <div className="grid grid-cols-2 gap-4 text-sm md:col-span-7">
            <div>
              <div className="text-xs text-slate-500">Nama Lengkap</div>
              <div className="mt-0.5 font-semibold text-slate-900">{session.studentName}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">NIS / Nomor Peserta</div>
              <div className="mt-0.5 font-mono font-medium tabular-nums text-slate-900">
                {session.nis}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Kelas / Jenjang</div>
              <div className="mt-0.5 font-semibold text-slate-900">
                {session.className} (Kelas {session.grade})
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Waktu Selesai</div>
              <div className="mt-0.5 font-mono text-xs font-medium tabular-nums text-slate-700">
                {session.submittedAt
                  ? new Date(session.submittedAt).toLocaleString('id-ID')
                  : '-'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Ketuntasan Jawaban</div>
              <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                {totalCorrect} benar dari {items.length} soal
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Catatan Integritas</div>
              <div
                className={`mt-0.5 flex items-center gap-1.5 text-xs font-semibold tabular-nums ${
                  session.violationCount === 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>{session.violationCount} / 3 Pelanggaran</span>
              </div>
            </div>
          </div>

          <div
            className={`flex flex-col items-center justify-center rounded-xl border p-6 text-center md:col-span-5 ${
              session.passed
                ? 'border-emerald-200 bg-emerald-50/70'
                : 'border-red-200 bg-red-50/70'
            }`}
          >
            <div className="text-xs font-semibold text-slate-600">
              Nilai Akhir (KKM {session.kkm})
            </div>
            <div
              className={`mt-1 font-display text-5xl font-extrabold tabular-nums ${
                session.passed ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {session.score}
            </div>
            <div
              className={`mt-3 flex items-center gap-1.5 text-sm font-bold ${
                session.passed ? 'text-emerald-800' : 'text-red-800'
              }`}
            >
              {session.passed ? (
                <>
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  <span>STATUS: LULUS</span>
                </>
              ) : (
                <>
                  <XCircle className="h-5 w-5 text-red-600" />
                  <span>STATUS: TIDAK LULUS</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Breakdown Table per Section */}
        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-slate-200 pt-5 sm:grid-cols-4">
          {(['A', 'B', 'C', 'D'] as ExamSection[]).map((sec) => {
            const b = breakdown[sec];
            const secNames: Record<ExamSection, string> = {
              A: 'Bagian A · PG',
              B: 'Bagian B · PGK',
              C: 'Bagian C · B/S',
              D: 'Bagian D · Isian',
            };
            return (
              <div key={sec} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                <div className="text-xs font-semibold text-slate-600">{secNames[sec]}</div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-slate-900">
                  {b.earned} / {b.max} pt
                </div>
                <div className="text-[11px] tabular-nums text-slate-500">
                  {b.correct} dari {b.total} benar
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Pembahasan Section */}
      <section className="mt-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Pembahasan Soal & Kunci Jawaban
            </h2>
            <p className="text-xs text-slate-500">
              Evaluasi mandiri setiap butir soal beserta penjelasan penyelesaiannya.
            </p>
          </div>

          <div className="no-print flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 self-start">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                filterMode === 'all'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('incorrect')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                filterMode === 'incorrect'
                  ? 'bg-white text-red-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Perlu Perbaikan ({items.length - totalCorrect})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('correct')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                filterMode === 'correct'
                  ? 'bg-white text-emerald-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Benar ({totalCorrect})
            </button>
          </div>
        </div>

        <div className="mt-4 space-y-4">
          {filteredItems.map((item) => (
            <article
              key={item.questionId}
              className="print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="text-xs font-medium text-slate-500">
                  <span className="font-mono font-bold text-[#0B5584]">No. {item.number}</span>
                  <span className="mx-1.5">·</span>
                  <span>Bagian {item.section}</span>
                  <span className="mx-1.5">·</span>
                  <span>{item.topic}</span>
                </div>

                <div
                  className={`flex items-center gap-1.5 text-xs font-bold tabular-nums ${
                    item.isCorrect
                      ? 'text-emerald-700'
                      : item.isPartial
                      ? 'text-amber-700'
                      : 'text-red-700'
                  }`}
                >
                  {item.isCorrect ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : (
                    <XCircle className="h-4 w-4" />
                  )}
                  <span>
                    {item.isCorrect ? 'Benar' : item.isPartial ? 'Sebagian Benar' : 'Kurang Tepat'} (
                    {item.earnedPoints}/{item.maxPoints} poin)
                  </span>
                </div>
              </div>

              <div className="mt-3 space-y-2 text-sm text-slate-800">
                <p className="font-medium text-slate-900">{item.prompt}</p>
                {item.diagramId && (
                  <ExamDiagram diagramId={item.diagramId} caption={item.diagramCaption} />
                )}
                {item.table && <QuestionTableView table={item.table} />}
                {item.extraNote && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    {item.extraNote}
                  </div>
                )}
                {item.codeBlock && <QuestionCodeView codeBlock={item.codeBlock} />}
                {item.subPrompt && <p className="font-medium text-slate-900">{item.subPrompt}</p>}
              </div>

              {item.options && (
                <div className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {item.options.map((opt) => {
                    const correctArr = Array.isArray(item.correctAnswer)
                      ? item.correctAnswer
                      : [item.correctAnswer];
                    const studentArr = Array.isArray(item.studentAnswer)
                      ? item.studentAnswer
                      : item.studentAnswer
                      ? [item.studentAnswer]
                      : [];
                    const isKey = correctArr.includes(opt.key);
                    const isPicked = studentArr.includes(opt.key);

                    return (
                      <div
                        key={opt.key}
                        className={`rounded-lg border px-3 py-2 text-xs ${
                          isKey
                            ? 'border-emerald-300 bg-emerald-50 font-medium text-emerald-900'
                            : isPicked
                            ? 'border-red-300 bg-red-50 text-red-900'
                            : 'border-slate-200 bg-slate-50/50 text-slate-600'
                        }`}
                      >
                        <span className="font-mono font-bold mr-1.5">{opt.key}.</span>
                        <span>{opt.text}</span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="mt-4 grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs sm:grid-cols-2">
                <div>
                  <span className="text-slate-500">Jawaban Anda: </span>
                  <span
                    className={`font-mono font-bold ${
                      item.isCorrect ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatAnswer(item.studentAnswer)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Kunci Jawaban: </span>
                  <span className="font-mono font-bold text-emerald-700">
                    {formatAnswer(item.correctAnswer)}
                  </span>
                </div>
                <div className="sm:col-span-2 border-t border-slate-200 pt-2 text-slate-700 leading-relaxed">
                  <strong className="font-semibold text-slate-900">Pembahasan: </strong>
                  {item.explanation}
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
