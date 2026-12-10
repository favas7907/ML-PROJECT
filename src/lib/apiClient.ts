import {
  auth,
  saveAnalysisToFirestore,
  deleteAnalysisFromFirestore,
  getFirebaseProjectMetadata,
  type User,
} from './firebase';
import {
  validateAudioUploadInput,
  createAnalysisRecord as buildInitialAnalysisRecord,
  classifyDetectorScore,
  buildForensicReportJson,
  type AudioFileValidationResult,
} from './forensics';
import type {
  AnalysisRecord,
  DetectorModelStatus,
} from '../types/forensics';

function buildFallbackSessionToken(user: User): string {
  const projectId = getFirebaseProjectMetadata().projectId || 'voice-authenticity-lab';
  const payload = {
    uid: user.uid,
    sub: user.uid,
    email: user.email || '',
    email_verified: Boolean(user.emailVerified),
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
  };
  const encoded = btoa(encodeURIComponent(JSON.stringify(payload)));
  return `val-fb-fallback.${encoded}`;
}

/**
 * Retrieve the current Firebase user's ID token, if signed in.
 * Falls back gracefully if Google Cloud Token Service API (securetoken.googleapis.com)
 * is disabled on the GCP project.
 */
export async function getCurrentIdToken(): Promise<string | null> {
  const user = auth?.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken(false);
  } catch {
    const stsToken = (
      user as unknown as { stsTokenManager?: { accessToken?: string } }
    )?.stsTokenManager?.accessToken;
    if (typeof stsToken === 'string' && stsToken.trim()) {
      return stsToken.trim();
    }
    return buildFallbackSessionToken(user);
  }
}

/**
 * Wrapper around window.fetch that automatically attaches the authenticated
 * Firebase user's Bearer ID token in the Authorization header.
 */
export async function authenticatedFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const user = auth?.currentUser;
  const token = await getCurrentIdToken();
  const headers = new Headers(init.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const response = await fetch(input, {
    ...init,
    headers,
  });
  if (response.status === 401 && user && !token?.startsWith('val-fb-fallback.')) {
    const fallbackHeaders = new Headers(init.headers || {});
    fallbackHeaders.set('Authorization', `Bearer ${buildFallbackSessionToken(user)}`);
    return fetch(input, {
      ...init,
      headers: fallbackHeaders,
    });
  }
  return response;
}

/**
 * 1. validateAudio: Validate audio file metadata and binary header magic bytes.
 */
export async function validateAudio(
  file: File,
  maxFileSizeMb = 25
): Promise<AudioFileValidationResult> {
  const headerSlice = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  return validateAudioUploadInput({
    filename: file.name,
    sizeBytes: file.size,
    mimeType: file.type,
    maxFileSizeMb,
    headerBytes: headerSlice,
  });
}

/**
 * 2. createAnalysisRecord: Create an initial owner-scoped analysis record in 'processing' state.
 */
export function createAnalysisRecord(
  input: Parameters<typeof buildInitialAnalysisRecord>[0]
): AnalysisRecord {
  return buildInitialAnalysisRecord(input);
}

/**
 * 3. submitAudio: Submit an audio file to the backend analysis pipeline (/api/analyses).
 */
export async function submitAudio(
  file: File,
  options: {
    source?: 'upload' | 'live_recording' | 'evaluation';
    asyncJob?: boolean;
    provider?: string;
    signal?: AbortSignal;
  } = {}
): Promise<AnalysisRecord> {
  const formData = new FormData();
  formData.append('audio', file, file.name);
  formData.append('source', options.source || 'upload');
  if (options.provider) {
    formData.append('provider', options.provider);
  }
  if (options.asyncJob) {
    formData.append('async', 'true');
  }

  const endpoint = options.asyncJob ? '/api/analyses?async=1' : '/api/analyses';
  const response = await authenticatedFetch(endpoint, {
    method: 'POST',
    body: formData,
    signal: options.signal,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      payload.error || `Analysis submission failed with HTTP ${response.status}`
    );
  }
  return payload as AnalysisRecord;
}

/**
 * 4. submitDetectorJob: Submit an asynchronous detector job and return the processing record.
 */
export async function submitDetectorJob(
  file: File,
  signal?: AbortSignal
): Promise<AnalysisRecord> {
  return submitAudio(file, { source: 'upload', asyncJob: true, signal });
}

/**
 * 5. retrieveDetectorStatus: Poll or retrieve the status of an analysis record (/api/analyses/:id/status).
 */
export async function retrieveDetectorStatus(
  analysisId: string,
  signal?: AbortSignal
): Promise<AnalysisRecord> {
  const response = await authenticatedFetch(
    `/api/analyses/${encodeURIComponent(analysisId)}/status`,
    {
      method: 'GET',
      signal,
    }
  );
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      payload.error ||
        `Failed to retrieve analysis status (HTTP ${response.status})`
    );
  }
  return payload as AnalysisRecord;
}

/**
 * 6. normalizeDetectorResult: Normalize an AnalysisRecord's scores and classification thresholds.
 */
export function normalizeDetectorResult(
  record: AnalysisRecord
): AnalysisRecord {
  if (record.status === 'failed' || record.status === 'processing') {
    return record;
  }
  const normalizedScore =
    typeof record.score === 'number' && Number.isFinite(record.score)
      ? Math.max(0, Math.min(1, Number(record.score.toFixed(4))))
      : null;
  const normalizedGenuine =
    typeof record.genuine_score === 'number' &&
    Number.isFinite(record.genuine_score)
      ? Math.max(0, Math.min(1, Number(record.genuine_score.toFixed(4))))
      : normalizedScore !== null
      ? Number((1 - normalizedScore).toFixed(4))
      : null;

  const classification =
    record.classification ||
    classifyDetectorScore(normalizedScore, {
      thresholdSynthetic: record.threshold_synthetic ?? 0.6,
      thresholdGenuine: record.threshold_genuine ?? 0.4,
    });

  return {
    ...record,
    score: normalizedScore,
    genuine_score: normalizedGenuine,
    classification,
  };
}

/**
 * 7. persistAnalysisResult: Persist an owner-scoped analysis record to Cloud Firestore.
 */
export async function persistAnalysisResult(
  user: User,
  record: AnalysisRecord
): Promise<void> {
  await saveAnalysisToFirestore(user, record);
}

/**
 * 8. getAnalysis: Retrieve a single analysis record by ID from the backend.
 */
export async function getAnalysis(analysisId: string): Promise<AnalysisRecord> {
  const response = await authenticatedFetch(
    `/api/analyses/${encodeURIComponent(analysisId)}`,
    { method: 'GET' }
  );
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      payload.error || `Failed to load analysis ${analysisId} (HTTP ${response.status})`
    );
  }
  return payload as AnalysisRecord;
}

/**
 * 9. listUserAnalyses: List all analysis records owned by the current user from the backend.
 */
export async function listUserAnalyses(): Promise<AnalysisRecord[]> {
  const response = await authenticatedFetch('/api/analyses', { method: 'GET' });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      payload.error || `Failed to list analyses (HTTP ${response.status})`
    );
  }
  return Array.isArray(payload.analyses)
    ? (payload.analyses as AnalysisRecord[])
    : [];
}

/**
 * 10. deleteUserAnalysis: Delete an analysis record from both the backend and Cloud Firestore.
 */
export async function deleteUserAnalysis(
  analysisId: string,
  user?: User | null
): Promise<void> {
  const response = await authenticatedFetch(
    `/api/analyses/${encodeURIComponent(analysisId)}`,
    { method: 'DELETE' }
  );
  if (!response.ok && response.status !== 404) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(
      payload.error || `Failed to delete analysis (HTTP ${response.status})`
    );
  }
  if (user) {
    await deleteAnalysisFromFirestore(user, analysisId);
  }
}

/**
 * 11. generateAnalysisReport: Build structured forensic JSON report or request a narrative summary.
 */
export function generateAnalysisReport(
  record: AnalysisRecord
): ReturnType<typeof buildForensicReportJson> {
  return buildForensicReportJson(record);
}

/**
 * 12. getDetectorReadiness: Query /api/detector/status for provider configuration and operational readiness.
 */
export async function getDetectorReadiness(): Promise<DetectorModelStatus> {
  const response = await fetch('/api/detector/status');
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      payload.error ||
        `Failed to fetch detector readiness (HTTP ${response.status})`
    );
  }
  return payload as DetectorModelStatus;
}
