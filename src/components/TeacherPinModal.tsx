import type { User } from 'firebase/auth';
import { ExternalLink, KeyRound, LogIn, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PRIMARY_ADMIN_EMAIL } from '../firebase';
import { checkIsAdmin } from '../services/firestoreExam';

interface TeacherPinModalProps {
  open: boolean;
  firebaseUser: User | null;
  authError: string | null;
  authSuggestNewTab: boolean;
  onGoogleSignIn: () => Promise<User | null>;
  onClose: () => void;
  onAuthenticated: (token: string) => void;
}

function parseFirestoreCheckError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed.error) {
      if (parsed.error.includes('the client is offline')) {
        return 'Koneksi ke database Firebase sedang offline. Periksa jaringan internet Anda lalu coba kembali.';
      }
      if (parsed.error.includes('Missing or insufficient permissions')) {
        return 'Izin akses Firestore ditolak untuk akun ini. Pastikan email Google Anda sudah terverifikasi.';
      }
      return `Gagal memeriksa hak akses pengawas di Firebase: ${parsed.error}`;
    }
  } catch {
    // Plain error message
  }
  return `Gagal memeriksa hak akses pengawas di Firebase: ${raw}`;
}

export function TeacherPinModal({
  open,
  firebaseUser,
  authError,
  authSuggestNewTab,
  onGoogleSignIn,
  onClose,
  onAuthenticated,
}: TeacherPinModalProps) {
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestNewTab, setSuggestNewTab] = useState(false);
  const [suggestReload, setSuggestReload] = useState(false);

  useEffect(() => {
    if (open) {
      setError(null);
      setSuggestNewTab(false);
      setSuggestReload(false);
    }
  }, [open]);

  if (!open) return null;

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  const handleGoogleSwitch = async () => {
    setError(null);
    setSuggestNewTab(false);
    setSuggestReload(false);
    setSigningIn(true);
    try {
      await onGoogleSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuggestNewTab(false);
    setSuggestReload(false);
    setLoading(true);

    try {
      // 1. Pastikan pengguna sudah masuk dengan akun Google
      let activeUser = firebaseUser;
      if (!activeUser) {
        activeUser = await onGoogleSignIn();
      }
      if (!activeUser) {
        return;
      }

      // 2. Verifikasi hak akses admin/pengawas di Firebase
      let isAdmin = false;
      try {
        isAdmin = await checkIsAdmin(activeUser.uid, activeUser.email);
      } catch (adminErr) {
        console.error('Admin verification error:', adminErr);
        setError(parseFirestoreCheckError(adminErr));
        return;
      }

      if (!isAdmin) {
        setError(
          `Akun Google (${activeUser.email ?? 'tidak diketahui'}) belum terdaftar sebagai pengawas di Firebase. Gunakan akun ${PRIMARY_ADMIN_EMAIL} atau minta admin utama menambahkan UID (${activeUser.uid}).`
        );
        return;
      }

      // 3. Verifikasi PIN Guru di server
      let res: Response;
      try {
        res = await fetch('/api/teacher/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          credentials: 'same-origin',
          body: JSON.stringify({ pin }),
        });
      } catch (fetchErr) {
        console.error('Teacher PIN fetch error:', fetchErr);
        if (isInIframe) {
          setSuggestNewTab(true);
          setError(
            'Permintaan verifikasi PIN terblokir di dalam frame pratinjau. Buka halaman ujian di tab baru lalu coba masuk Dashboard Guru kembali.'
          );
        } else {
          setSuggestReload(true);
          const detail = fetchErr instanceof Error ? fetchErr.message : 'Koneksi terputus';
          setError(
            `Tidak dapat menghubungi server verifikasi PIN (${detail}). Muat ulang halaman lalu coba kembali.`
          );
        }
        return;
      }

      const contentType = res.headers.get('content-type') || '';
      const rawText = await res.text();
      let data: { token?: string; error?: string } = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText) as { token?: string; error?: string };
        } catch {
          data = {};
        }
      }

      if (!contentType.includes('application/json') || res.redirected) {
        console.error('Unexpected non-JSON response from /api/teacher/login:', res.status, contentType);
        if (isInIframe) {
          setSuggestNewTab(true);
          setError(
            `Sesi pratinjau mengalihkan permintaan verifikasi (HTTP ${res.status}). Silakan buka halaman di tab baru untuk masuk Dashboard Guru.`
          );
        } else {
          setSuggestReload(true);
          setError(
            `Server verifikasi PIN mengembalikan respons tidak terduga (HTTP ${res.status}). Muat ulang halaman untuk menyegarkan sesi lalu coba lagi.`
          );
        }
        return;
      }

      if (!res.ok || !data.token) {
        setError(data.error || 'PIN Guru salah. Silakan coba lagi.');
        return;
      }

      setPin('');
      onAuthenticated(data.token);
    } finally {
      setLoading(false);
    }
  };

  const displayError = error || authError;
  const showNewTabButton = suggestNewTab || authSuggestNewTab;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-[#0B5584]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Akses Dashboard Guru
              </h2>
              <p className="text-xs text-slate-500">Pemantauan langsung & manajemen soal</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-slate-700">Akun Google Pengawas</div>
                <div className="truncate text-slate-500">
                  {firebaseUser ? firebaseUser.email : 'Belum masuk'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleGoogleSwitch()}
                disabled={signingIn}
                className="flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 shrink-0 disabled:opacity-50"
              >
                <LogIn className="h-3 w-3 text-[#0B5584]" />
                <span>{signingIn ? 'Menghubungkan...' : firebaseUser ? 'Ganti Akun' : 'Masuk Google'}</span>
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="teacher-pin-input" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Masukkan PIN Guru
            </label>
            <input
              id="teacher-pin-input"
              type="password"
              autoFocus
              required
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Masukkan PIN akses"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-[#0B5584] focus:outline-none focus:ring-2 focus:ring-[#0B5584]/20"
            />
          </div>

          {displayError && (
            <div className="space-y-2">
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700 leading-relaxed"
              >
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{displayError}</span>
              </div>
              {showNewTabButton && (
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0B5584] px-3 py-2 text-xs font-semibold text-white hover:bg-[#09446a]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Buka di Tab Baru untuk Login</span>
                </a>
              )}
              {suggestReload && (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Muat Ulang Halaman</span>
                </button>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading || !pin}
              className="rounded-lg bg-[#0B5584] px-4 py-2 text-xs font-semibold text-white hover:bg-[#09446a] disabled:opacity-50"
            >
              {loading ? 'Memverifikasi...' : 'Masuk Dashboard'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
