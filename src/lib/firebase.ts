import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAnalytics, isSupported as isAnalyticsSupported, type Analytics } from 'firebase/analytics';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  signOut,
  deleteUser,
  onAuthStateChanged,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setLogLevel,
  disableNetwork,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import type { AnalysisRecord } from '../types/forensics';

interface FirebaseClientConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  measurementId?: string;
  firestoreDatabaseId?: string;
}

const localConfigModules = import.meta.glob<FirebaseClientConfig>('../../firebase-applet-config.json', {
  eager: true,
  import: 'default',
});
const fileConfig: FirebaseClientConfig = Object.values(localConfigModules)[0] ?? {};

const firebaseConfig: FirebaseClientConfig & { firestoreDatabaseId: string } = {
  apiKey: (import.meta.env.VITE_FIREBASE_API_KEY || fileConfig.apiKey || '').trim(),
  authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || fileConfig.authDomain || '').trim(),
  projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID || fileConfig.projectId || '').trim(),
  storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || fileConfig.storageBucket || '').trim(),
  messagingSenderId: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || fileConfig.messagingSenderId || '').trim(),
  appId: (import.meta.env.VITE_FIREBASE_APP_ID || fileConfig.appId || '').trim(),
  measurementId: (import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || fileConfig.measurementId || '').trim(),
  firestoreDatabaseId: (
    import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID ||
    fileConfig.firestoreDatabaseId ||
    '(default)'
  ).trim(),
};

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

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;
let firestoreDb: Firestore | null = null;
let firebaseInitError: string | null = null;
let firestoreOfflineMode = false;

try {
  if (!firebaseConfig || !firebaseConfig.apiKey || !firebaseConfig.projectId) {
    throw new Error(
      'Firebase configuration is incomplete. Set VITE_FIREBASE_* in .env or provide a local firebase-applet-config.json.'
    );
  }
  // Silence @firebase/firestore internal console.error logs when GCP Token Service API
  // (securetoken.googleapis.com) is disabled or unreachable in the preview environment.
  setLogLevel('silent');
  firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  firestoreDb = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
  firebaseAuth = getAuth(firebaseApp);
} catch (err) {
  firebaseInitError = err instanceof Error ? err.message : String(err);
}

export const app = firebaseApp;
export const db = firestoreDb as Firestore;
export const auth = firebaseAuth as Auth;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let firebaseAnalytics: Analytics | null = null;
if (typeof window !== 'undefined' && firebaseConfig?.measurementId) {
  isAnalyticsSupported()
    .then((supported) => {
      if (supported && firebaseApp) {
        firebaseAnalytics = getAnalytics(firebaseApp);
      }
    })
    .catch(() => {});
}
export const analytics = firebaseAnalytics;

export function isFirebaseConfigured(): boolean {
  return Boolean(firebaseApp && firebaseAuth && firestoreDb && !firebaseInitError);
}

export function getFirebaseInitError(): string | null {
  return firebaseInitError;
}

export function getFirebaseProjectMetadata() {
  return {
    configured: isFirebaseConfigured(),
    projectId: firebaseConfig?.projectId || '',
    authDomain: firebaseConfig?.authDomain || '',
    firestoreDatabaseId: firebaseConfig?.firestoreDatabaseId || '(default)',
    initError: firebaseInitError,
  };
}

function isOfflineOrTokenServiceError(error: unknown): boolean {
  const code =
    typeof (error as { code?: string })?.code === 'string'
      ? (error as { code: string }).code.toLowerCase()
      : '';
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    code.includes('token-service-api') ||
    code.includes('network-request-failed') ||
    msg.includes('the client is offline') ||
    msg.includes('client is offline') ||
    msg.includes('token-service-api-has-not-been-used') ||
    msg.includes('securetoken.googleapis.com') ||
    msg.includes('fetching auth token failed') ||
    msg.includes('could not reach cloud firestore backend')
  );
}

function isPermissionDeniedError(error: unknown): boolean {
  const code =
    typeof (error as { code?: string })?.code === 'string'
      ? (error as { code: string }).code.toLowerCase()
      : '';
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    code === 'permission-denied' ||
    code.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('permission_denied')
  );
}

function activateOfflineFallbackMode(): void {
  if (firestoreOfflineMode) return;
  firestoreOfflineMode = true;
  if (firestoreDb) {
    void disableNetwork(firestoreDb).catch(() => {});
  }
}

const LOCAL_ANALYSES_KEY_PREFIX = 'val_user_analyses_v1_';
const localAnalysesListeners = new Map<string, Set<(records: AnalysisRecord[]) => void>>();

function readLocalUserAnalyses(uid: string): AnalysisRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(`${LOCAL_ANALYSES_KEY_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AnalysisRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalUserAnalyses(uid: string, records: AnalysisRecord[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const bounded = records.slice(0, 100);
    window.localStorage.setItem(
      `${LOCAL_ANALYSES_KEY_PREFIX}${uid}`,
      JSON.stringify(bounded)
    );
    const listeners = localAnalysesListeners.get(uid);
    if (listeners) {
      for (const cb of listeners) {
        cb(bounded);
      }
    }
  } catch {
    // Ignore storage quota errors
  }
}

// Validate connection to Firestore on boot without emitting console.error on offline state
async function testConnection() {
  if (!firestoreDb || firestoreOfflineMode) return;
  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
  } catch (error) {
    if (isOfflineOrTokenServiceError(error)) {
      activateOfflineFallbackMode();
    }
  }
}
if (typeof window !== 'undefined') {
  void testConnection();
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = firebaseAuth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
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

/**
 * Translate Firebase Authentication error codes into clear, actionable messages.
 */
export function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof (err as { code?: string })?.code === 'string'
      ? (err as { code: string }).code
      : '';
  const rawMessage = err instanceof Error ? err.message : String(err);

  if (
    code.includes('token-service-api-has-not-been-used') ||
    rawMessage.includes('token-service-api-has-not-been-used')
  ) {
    return 'Google Cloud Token Service API (securetoken.googleapis.com) is currently disabled in the Firebase project. Using local session authentication fallback.';
  }

  switch (code) {
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/weak-password':
      return 'Password is too weak. Choose a password with at least 8 characters.';
    case 'auth/email-already-in-use':
      return 'An account with this email address already exists. Sign in or reset your password.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Check your credentials and try again.';
    case 'auth/user-disabled':
      return 'This user account has been disabled by an administrator.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in popup was closed before completing authentication.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by the browser. Allow popups for this site and try again.';
    case 'auth/unauthorized-domain':
      return `This domain is not authorized for OAuth operations in Firebase Project "${firebaseConfig.projectId}". Add the current preview domain in Firebase Console -> Authentication -> Settings -> Authorized domains.`;
    case 'auth/operation-not-allowed':
      return `This sign-in provider is not enabled in Firebase Project "${firebaseConfig.projectId}". Enable Email/Password or Google Sign-In in Firebase Console -> Authentication -> Sign-in method.`;
    case 'auth/network-request-failed':
      return 'Network error while contacting Firebase Authentication. Check your internet connection.';
    case 'auth/too-many-requests':
      return 'Too many failed authentication attempts. Wait a moment before trying again or reset your password.';
    case 'auth/requires-recent-login':
      return 'This security-sensitive operation requires recent authentication. Sign out and sign back in first.';
    default:
      return rawMessage || 'Authentication failed. Please try again.';
  }
}

function sanitizeId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = (raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 128);
  return cleaned || `${fallbackPrefix}-${Date.now().toString(36)}`;
}

function truncateStr(val: string | undefined | null, maxLen: number, fallback = ''): string {
  const str = (val ?? fallback).trim() || fallback;
  return str.slice(0, maxLen);
}

/**
 * Create or update the user's profile document at /users/{uid} adhering strictly to firebase-blueprint.json
 * and firestore.rules constraints.
 */
export async function ensureUserProfileDocument(
  user: User,
  displayNameOverride?: string
): Promise<void> {
  if (!firestoreDb || firestoreOfflineMode) return;
  // Note: firestore.rules enforces request.auth.token.email_verified == true for writes
  if (!user.emailVerified) return;

  const uid = sanitizeId(user.uid, 'usr');
  const userDocPath = `users/${uid}`;
  const userRef = doc(firestoreDb, 'users', uid);

  const displayName = truncateStr(
    displayNameOverride || user.displayName || user.email?.split('@')[0] || 'Researcher',
    120,
    'Researcher'
  );
  const email = truncateStr(user.email, 254, 'verified@user.local');
  const photoURL = truncateStr(user.photoURL || '', 1024, '');
  const providerIds = (user.providerData || [])
    .map((p) => truncateStr(p.providerId, 64, 'firebase'))
    .slice(0, 5);

  try {
    const existingSnap = await getDoc(userRef);
    if (!existingSnap.exists()) {
      await setDoc(userRef, {
        uid,
        displayName,
        email,
        photoURL,
        providerIds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        photoURL,
        providerIds,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isOfflineOrTokenServiceError(err)) {
      activateOfflineFallbackMode();
      return;
    }
    if (isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.WRITE, userDocPath);
    }
  }
}

/**
 * Persist a completed non-audio analysis record under /users/{uid}/analyses/{analysisId}.
 * Raw audio is never stored in Firestore.
 */
export async function saveAnalysisToFirestore(
  user: User,
  record: AnalysisRecord
): Promise<void> {
  const uid = sanitizeId(user.uid, 'usr');
  // Always keep user-scoped local fallback synchronized
  const existingLocal = readLocalUserAnalyses(uid);
  const updatedLocal = [
    record,
    ...existingLocal.filter((r) => r.analysis_id !== record.analysis_id),
  ];
  writeLocalUserAnalyses(uid, updatedLocal);

  if (!firestoreDb || firestoreOfflineMode || !user.emailVerified) return;

  const analysisId = sanitizeId(record.analysis_id, 'val');
  const path = `users/${uid}/analyses/${analysisId}`;

  // Ensure parent /users/{uid} exists to satisfy the relational Master Gate in firestore.rules
  await ensureUserProfileDocument(user);
  if (firestoreOfflineMode) return;

  const sanitizedWarnings = (record.warnings || [])
    .slice(0, 20)
    .map((w) => truncateStr(String(w), 500, 'Warning'));

  const baseFields: Record<string, unknown> = {
    analysisId,
    ownerUid: uid,
    completedAt: record.completed_at
      ? truncateStr(record.completed_at, 64, '')
      : null,
    status: ['processing', 'completed', 'failed', 'inconclusive'].includes(
      record.status
    )
      ? record.status
      : 'completed',
    classification: ['likely_synthetic', 'likely_genuine', 'inconclusive'].includes(
      record.classification
    )
      ? record.classification
      : 'inconclusive',
    score:
      typeof record.score === 'number' && Number.isFinite(record.score)
        ? Math.max(0, Math.min(1, record.score))
        : null,
    genuineScore:
      typeof record.genuine_score === 'number' && Number.isFinite(record.genuine_score)
        ? Math.max(0, Math.min(1, record.genuine_score))
        : null,
    scoreSemantics: truncateStr(
      record.score_semantics,
      500,
      'Uncalibrated softmax posterior score for class 1 (fake).'
    ),
    provider: truncateStr(record.provider, 64, 'self_hosted'),
    providerJobId: record.provider_job_id
      ? truncateStr(record.provider_job_id, 128, '')
      : null,
    rawProviderLabel: record.raw_provider_label
      ? truncateStr(record.raw_provider_label, 64, '')
      : null,
    errorCode: record.error_code
      ? truncateStr(record.error_code, 64, '')
      : null,
    modelName: truncateStr(
      record.model_name,
      160,
      'Vansh180/deepfake-audio-wav2vec2'
    ),
    modelVersion: truncateStr(record.model_version, 64, 'e1197e2063de'),
    audioDurationSeconds: Math.max(
      0,
      Math.min(3600, Number(record.audio_duration_seconds) || 0)
    ),
    processingTimeMs: Math.max(
      0,
      Math.min(600000, Number(record.processing_time_ms) || 0)
    ),
    originalFileName: truncateStr(record.filename, 255, 'audio_sample.wav'),
    source: ['upload', 'live_recording', 'evaluation'].includes(record.source)
      ? record.source
      : 'upload',
    warnings: sanitizedWarnings,
    retentionStatus: 'raw_audio_deleted_metadata_only',
  };

  try {
    const docRef = doc(firestoreDb, 'users', uid, 'analyses', analysisId);
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      await setDoc(docRef, {
        ...baseFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, baseFields);
    }
  } catch (err) {
    if (isOfflineOrTokenServiceError(err)) {
      activateOfflineFallbackMode();
      return;
    }
    if (isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }
}

export async function deleteAnalysisFromFirestore(
  user: User,
  analysisIdRaw: string
): Promise<void> {
  const uid = sanitizeId(user.uid, 'usr');
  const existingLocal = readLocalUserAnalyses(uid);
  writeLocalUserAnalyses(
    uid,
    existingLocal.filter((r) => r.analysis_id !== analysisIdRaw)
  );

  if (!firestoreDb || firestoreOfflineMode || !user.emailVerified) return;
  const analysisId = sanitizeId(analysisIdRaw, 'val');
  const path = `users/${uid}/analyses/${analysisId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'users', uid, 'analyses', analysisId));
  } catch (err) {
    if (isOfflineOrTokenServiceError(err)) {
      activateOfflineFallbackMode();
      return;
    }
    if (isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }
}

export async function deleteAllUserAnalysesFromFirestore(user: User): Promise<void> {
  const uid = sanitizeId(user.uid, 'usr');
  writeLocalUserAnalyses(uid, []);

  if (!firestoreDb || firestoreOfflineMode || !user.emailVerified) return;
  const colPath = `users/${uid}/analyses`;
  try {
    const q = query(
      collection(firestoreDb, 'users', uid, 'analyses'),
      where('ownerUid', '==', uid)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      await deleteDoc(d.ref);
    }
  } catch (err) {
    if (isOfflineOrTokenServiceError(err)) {
      activateOfflineFallbackMode();
      return;
    }
    if (isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.DELETE, colPath);
    }
  }
}

export function subscribeToUserAnalyses(
  user: User,
  onRecords: (records: AnalysisRecord[]) => void,
  onError?: (err: Error) => void,
  maxRecords = 100
): Unsubscribe {
  const uid = sanitizeId(user.uid, 'usr');

  let listenerSet = localAnalysesListeners.get(uid);
  if (!listenerSet) {
    listenerSet = new Set();
    localAnalysesListeners.set(uid, listenerSet);
  }
  listenerSet.add(onRecords);

  const localInitial = readLocalUserAnalyses(uid);
  if (localInitial.length > 0) {
    onRecords(localInitial);
  }

  if (!firestoreDb || firestoreOfflineMode || !user.emailVerified) {
    if (localInitial.length === 0) {
      onRecords([]);
    }
    return () => {
      listenerSet?.delete(onRecords);
    };
  }

  const colPath = `users/${uid}/analyses`;
  const q = query(
    collection(firestoreDb, 'users', uid, 'analyses'),
    where('ownerUid', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(Math.max(1, Math.min(500, maxRecords)))
  );

  const fsUnsub = onSnapshot(
    q,
    (snapshot) => {
      const list: AnalysisRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const createdAtIso =
          d.createdAt && typeof d.createdAt.toDate === 'function'
            ? d.createdAt.toDate().toISOString()
            : new Date().toISOString();
        const scoreVal = typeof d.score === 'number' ? d.score : null;
        const genVal =
          typeof d.genuineScore === 'number'
            ? d.genuineScore
            : scoreVal !== null
            ? Number((1 - scoreVal).toFixed(4))
            : null;
        return {
          analysis_id: String(d.analysisId || docSnap.id),
          owner_uid: String(d.ownerUid || uid),
          request_id: `fs-${docSnap.id}`,
          created_at: createdAtIso,
          completed_at:
            typeof d.completedAt === 'string' ? d.completedAt : null,
          filename: String(d.originalFileName || 'audio_sample.wav'),
          file_size_bytes: 0,
          mime_type: 'audio/wav',
          source: (d.source as AnalysisRecord['source']) || 'upload',
          provider: typeof d.provider === 'string' ? d.provider : 'self_hosted',
          provider_job_id:
            typeof d.providerJobId === 'string' ? d.providerJobId : null,
          raw_provider_label:
            typeof d.rawProviderLabel === 'string' ? d.rawProviderLabel : null,
          error_code: typeof d.errorCode === 'string' ? d.errorCode : null,
          status: (d.status as AnalysisRecord['status']) || 'completed',
          classification:
            (d.classification as AnalysisRecord['classification']) || 'inconclusive',
          score: scoreVal,
          raw_score: scoreVal,
          genuine_score: genVal,
          raw_logits: null,
          score_semantics: String(d.scoreSemantics || ''),
          threshold_synthetic: 0.6,
          threshold_genuine: 0.4,
          model_name: String(d.modelName || 'Vansh180/deepfake-audio-wav2vec2'),
          model_version: String(d.modelVersion || 'e1197e2063de'),
          audio_duration_seconds: Number(d.audioDurationSeconds || 0),
          sample_rate_hz: 16000,
          processing_time_ms: Number(d.processingTimeMs || 0),
          segments: [],
          acoustic_features: null,
          warnings: Array.isArray(d.warnings) ? (d.warnings as string[]) : [],
          error: null,
          narrative_explanation: null,
        };
      });
      if (list.length > 0) {
        writeLocalUserAnalyses(uid, list);
      }
      onRecords(list.length > 0 ? list : readLocalUserAnalyses(uid));
    },
    (err) => {
      if (isOfflineOrTokenServiceError(err)) {
        activateOfflineFallbackMode();
        onRecords(readLocalUserAnalyses(uid));
        if (onError && err instanceof Error) {
          onError(err);
        }
        return;
      }
      if (isPermissionDeniedError(err)) {
        try {
          handleFirestoreError(err, OperationType.LIST, colPath);
        } catch (wrapped) {
          if (onError && wrapped instanceof Error) {
            onError(wrapped);
          }
        }
      } else if (onError && err instanceof Error) {
        onError(err);
      }
    }
  );

  return () => {
    listenerSet?.delete(onRecords);
    fsUnsub();
  };
}

export {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  signOut,
  deleteUser,
  onAuthStateChanged,
  type User,
};
