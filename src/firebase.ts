import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function formatFirebaseAuthError(error: unknown): {
  code: string;
  message: string;
  suggestNewTab: boolean;
} {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error);

  if (code === 'auth/web-storage-unsupported' || rawMessage.includes('web-storage-unsupported')) {
    return {
      code: code || 'auth/web-storage-unsupported',
      message:
        'Browser memblokir cookie/penyimpanan pihak ketiga di dalam frame pratinjau (auth/web-storage-unsupported). Buka halaman ujian di tab baru atau izinkan cookie pihak ketiga lalu coba masuk kembali.',
      suggestNewTab: true,
    };
  }
  if (code === 'auth/popup-blocked' || rawMessage.includes('popup-blocked')) {
    return {
      code: code || 'auth/popup-blocked',
      message:
        'Jendela popup login diblokir oleh browser (auth/popup-blocked). Izinkan popup untuk situs ini atau buka halaman di tab baru.',
      suggestNewTab: true,
    };
  }
  if (code === 'auth/popup-closed-by-user' || rawMessage.includes('popup-closed-by-user')) {
    return {
      code: code || 'auth/popup-closed-by-user',
      message:
        'Dialog login Google tertutup sebelum proses selesai (auth/popup-closed-by-user). Jika tertutup otomatis di dalam pratinjau/iframe, klik "Buka di Tab Baru" di bawah lalu login kembali.',
      suggestNewTab: true,
    };
  }
  if (code === 'auth/cancelled-popup-request' || rawMessage.includes('cancelled-popup-request')) {
    return {
      code: code || 'auth/cancelled-popup-request',
      message:
        'Permintaan login sebelumnya dibatalkan. Silakan klik tombol Masuk dengan Google sekali saja.',
      suggestNewTab: false,
    };
  }
  if (code === 'auth/unauthorized-domain' || rawMessage.includes('unauthorized-domain')) {
    return {
      code: code || 'auth/unauthorized-domain',
      message: `Domain saat ini (${window.location.hostname}) belum terdaftar di Authorized Domains Firebase (${code}).`,
      suggestNewTab: false,
    };
  }
  if (code === 'auth/network-request-failed' || rawMessage.includes('network-request-failed')) {
    return {
      code: code || 'auth/network-request-failed',
      message: 'Koneksi jaringan ke layanan autentikasi Google gagal. Periksa internet Anda.',
      suggestNewTab: false,
    };
  }

  return {
    code: code || 'auth/unknown',
    message: `Gagal masuk dengan akun Google (${code || rawMessage}). Silakan coba lagi atau buka di tab baru.`,
    suggestNewTab: true,
  };
}

export async function signInWithGoogle(): Promise<User> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    console.error('Firebase Google Sign-In Error:', error);
    throw error;
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export const PRIMARY_ADMIN_EMAIL = 'sitti.saadah@arrohmahbogor.sch.id';
