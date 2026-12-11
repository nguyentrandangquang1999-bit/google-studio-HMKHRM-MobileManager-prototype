/**
 * HMK HRM Mobile — Human BA Review & Execution Evidence Persistence Service (R1.2.3)
 *
 * Strictly separates Human BA Review state (statuses, notes, related finding IDs,
 * and last-reviewed navigation session) from operational demo fixture state so
 * resetting scenarios/domains NEVER clears BA review progress, and build/store
 * changes accurately flag stale automated verification evidence.
 */

import { APP_BUILD_ID } from "@/buildInfo";
import { formatNowVietnamDisplay } from "@/services/multiDomainApprovalStore";
import type {
  HumanBaReviewStatus,
  QcDomainKey,
  QcHumanBaReviewRecord,
  QcScenarioRunVerificationResult,
} from "@/types/managerMultiDomainApproval";

export const QC_BA_REVIEWS_STORAGE_KEY = "hmk_r123_qc_ba_reviews_v1";
export const QC_LAST_SESSION_STORAGE_KEY = "hmk_r123_qc_last_session_v1";
export const QC_EXEC_EVIDENCE_STORAGE_KEY = "hmk_r123_qc_exec_evidence_v1";

export interface QcPersistedLastSession {
  lastDomain: QcDomainKey;
  lastScenarioId: string;
  lastControllerRoute: string;
  updatedAtDisplay: string;
}

const memoryFallback: Record<string, string> = {};

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw =
      typeof window !== "undefined" && window.localStorage
        ? window.localStorage.getItem(key)
        : memoryFallback[key] ?? null;
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  try {
    const raw = JSON.stringify(value);
    memoryFallback[key] = raw;
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(key, raw);
    }
  } catch {
    // Ignore storage quota errors in sandbox
  }
}

export function loadPersistedBaReviewRecords(): Record<string, QcHumanBaReviewRecord> {
  return safeReadJson<Record<string, QcHumanBaReviewRecord>>(
    QC_BA_REVIEWS_STORAGE_KEY,
    {}
  );
}

export function savePersistedBaReviewRecord(
  scenarioId: string,
  input: {
    status: HumanBaReviewStatus;
    baReviewNote: string;
    relatedFindingIds: string[];
  }
): Record<string, QcHumanBaReviewRecord> {
  const current = loadPersistedBaReviewRecords();
  const nextRecord: QcHumanBaReviewRecord = {
    scenarioId,
    status: input.status,
    baReviewNote: input.baReviewNote,
    relatedFindingIds: input.relatedFindingIds
      .map((f) => f.trim())
      .filter(Boolean),
    updatedAtDisplay: formatNowVietnamDisplay(),
    reviewedBuildId: APP_BUILD_ID,
  };
  const next = { ...current, [scenarioId]: nextRecord };
  safeWriteJson(QC_BA_REVIEWS_STORAGE_KEY, next);
  return next;
}

export function loadPersistedLastQcSession(): QcPersistedLastSession | null {
  return safeReadJson<QcPersistedLastSession | null>(
    QC_LAST_SESSION_STORAGE_KEY,
    null
  );
}

export function savePersistedLastQcSession(
  session: Omit<QcPersistedLastSession, "updatedAtDisplay">
): QcPersistedLastSession {
  const next: QcPersistedLastSession = {
    ...session,
    updatedAtDisplay: formatNowVietnamDisplay(),
  };
  safeWriteJson(QC_LAST_SESSION_STORAGE_KEY, next);
  return next;
}

export function loadPersistedVerificationEvidence(): Record<
  string,
  QcScenarioRunVerificationResult
> {
  return safeReadJson<Record<string, QcScenarioRunVerificationResult>>(
    QC_EXEC_EVIDENCE_STORAGE_KEY,
    {}
  );
}

export function savePersistedVerificationEvidence(
  nextMap: Record<string, QcScenarioRunVerificationResult>
): void {
  safeWriteJson(QC_EXEC_EVIDENCE_STORAGE_KEY, nextMap);
}

export function isVerificationEvidenceStale(
  result: QcScenarioRunVerificationResult | undefined,
  currentBuildId: string,
  currentRevision: number
): boolean {
  if (!result) return false;
  return (
    result.executedBuildId !== currentBuildId ||
    result.storeRevisionAtRun !== currentRevision
  );
}

export function clearAllPersistedQcReviewStorage(): void {
  delete memoryFallback[QC_BA_REVIEWS_STORAGE_KEY];
  delete memoryFallback[QC_LAST_SESSION_STORAGE_KEY];
  delete memoryFallback[QC_EXEC_EVIDENCE_STORAGE_KEY];
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(QC_BA_REVIEWS_STORAGE_KEY);
      window.localStorage.removeItem(QC_LAST_SESSION_STORAGE_KEY);
      window.localStorage.removeItem(QC_EXEC_EVIDENCE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors in headless test harnesses
  }
}

