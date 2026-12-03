import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

function parseFriendlyErrorMessage(raw: unknown): string {
  const rawStr = typeof raw === 'string' ? raw : raw instanceof Error ? raw.message : String(raw ?? '');
  try {
    const parsed = JSON.parse(rawStr) as { error?: unknown; operationType?: string; path?: string };
    if (typeof parsed.error === 'string') {
      if (parsed.error.includes('Quota exceeded')) {
        return 'Batas kuota harian Firebase Firestore telah tercapai. Kuota akan direset keesokan harinya.';
      }
      if (parsed.error.includes('Missing or insufficient permissions')) {
        return `Akses ditolak oleh aturan keamanan database (${parsed.operationType ?? 'read'} pada ${parsed.path ?? 'dokumen'}). Pastikan Anda masuk menggunakan akun Google yang sesuai.`;
      }
      return parsed.error;
    }
    if (parsed.error && typeof parsed.error === 'object' && 'message' in parsed.error) {
      return String((parsed.error as { message?: unknown }).message ?? rawStr);
    }
  } catch {
    // Not structured JSON error
  }
  return rawStr || 'Terjadi kesalahan pada aplikasi.';
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: parseFriendlyErrorMessage(error.message),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled application error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 text-slate-900">
          <div className="w-full max-w-md rounded-xl border border-red-200 bg-white p-6 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-base font-bold text-slate-900">
                  Terjadi Kendala Koneksi atau Akses
                </h1>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {this.state.errorMessage}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B5584] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#09446a]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Muat Ulang Halaman</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
