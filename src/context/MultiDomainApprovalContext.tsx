import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { APP_BUILD_ID } from "@/buildInfo";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import {
  formatNowVietnamDisplay,
  multiDomainApprovalStore,
  type QcSimulatedCommitError,
} from "@/services/multiDomainApprovalStore";
import {
  DEFAULT_SHIFT_SWAP_FILTER,
  shiftSwapApprovalAdapter,
  type ShiftSwapListFilter,
} from "@/services/shiftSwapApprovalAdapter";
import {
  DEFAULT_SRC_FILTER,
  shiftRegistrationCancellationAdapter,
  type SrcListFilter,
} from "@/services/shiftRegistrationCancellationAdapter";
import {
  DEFAULT_LEAVE_CANCEL_FILTER,
  DEFAULT_LEAVE_FILTER,
  leaveApprovalAdapter,
  type LeaveCancelListFilter,
  type LeaveListFilter,
} from "@/services/leaveApprovalAdapter";
import {
  buildCanonicalScenarioManifests,
  computeQcDomainRollupMetrics,
  DEDICATED_QC_CONTROLLER_ROUTES,
  executeIsolatedQcScenarioVerification,
  type QcDomainRollupMetrics,
} from "@/services/multiDomainQcControllerService";
import {
  isVerificationEvidenceStale,
  loadPersistedBaReviewRecords,
  loadPersistedLastQcSession,
  loadPersistedVerificationEvidence,
  savePersistedBaReviewRecord,
  savePersistedLastQcSession,
  savePersistedVerificationEvidence,
  type QcPersistedLastSession,
} from "@/services/qcReviewPersistenceService";
import type {
  HumanBaReviewStatus,
  QcActiveNavigationSession,
  QcBeforeAfterDiffRow,
  QcDomainKey,
  QcDomainTechnicalInspectorModel,
  QcHumanBaReviewRecord,
  QcScenarioDependencyPlan,
  QcScenarioManifest,
  QcScenarioRunVerificationResult,
} from "@/types/managerMultiDomainApproval";

export type ScheduleWorkspaceSubModule = "SHIFT_SWAP" | "SRC";
export type LeaveWorkspaceSubModule = "LEAVE" | "LEAVE_CANCEL";

export interface ScopedMultiDomainBadgeCounters {
  shiftSwapWaitingManager: number;
  shiftSwapWaitingPeer: number;
  shiftSwapTotal: number;
  srcPending: number;
  srcTotal: number;
  leavePending: number;
  leaveTotal: number;
  leaveCancelPending: number;
  leaveCancelTotal: number;
}

export interface BatchVerificationSummary {
  total: number;
  passed: number;
  fullPathPassed: number;
  expectedGuardPassed: number;
  historicalReadOnlyPassed: number;
  contractPendingGuardPassed: number;
  failed: number;
}

interface MultiDomainApprovalContextValue {
  revision: number;
  bumpRevision: () => void;
  scopedCounters: ScopedMultiDomainBadgeCounters;
  /** Strictly isolated, persistent per-domain applied filters across list <-> detail navigation */
  shiftSwapFilter: ShiftSwapListFilter;
  setShiftSwapFilter: React.Dispatch<React.SetStateAction<ShiftSwapListFilter>>;
  resetShiftSwapFilter: () => void;
  srcFilter: SrcListFilter;
  setSrcFilter: React.Dispatch<React.SetStateAction<SrcListFilter>>;
  resetSrcFilter: () => void;
  leaveFilter: LeaveListFilter;
  setLeaveFilter: React.Dispatch<React.SetStateAction<LeaveListFilter>>;
  resetLeaveFilter: () => void;
  leaveCancelFilter: LeaveCancelListFilter;
  setLeaveCancelFilter: React.Dispatch<
    React.SetStateAction<LeaveCancelListFilter>
  >;
  resetLeaveCancelFilter: () => void;
  lastScheduleSubModule: ScheduleWorkspaceSubModule;
  setLastScheduleSubModule: (sub: ScheduleWorkspaceSubModule) => void;
  lastLeaveSubModule: LeaveWorkspaceSubModule;
  setLastLeaveSubModule: (sub: LeaveWorkspaceSubModule) => void;
  manifests: QcScenarioManifest[];
  activeQcScenarioId: string | null;
  setActiveQcScenarioId: (scenarioId: string | null) => void;
  activeQcSession: QcActiveNavigationSession | null;
  prepareScenarioLaunch: (
    scenarioId: string,
    originControllerRoute?: string
  ) => { targetRoute: string; manifest: QcScenarioManifest } | null;
  exitQcOperationalSession: () => void;
  getAdjacentQcScenario: (direction: "PREV" | "NEXT") => QcScenarioManifest | null;
  isOperationalDecisionDirty: boolean;
  setOperationalDecisionDirty: (dirty: boolean) => void;
  baReviewRecords: Record<string, QcHumanBaReviewRecord>;
  updateHumanBaReviewRecord: (
    scenarioId: string,
    input: {
      status: HumanBaReviewStatus;
      baReviewNote: string;
      relatedFindingIds: string[];
    }
  ) => void;
  lastReviewedSession: QcPersistedLastSession | null;
  recordLastReviewedSession: (
    domain: QcDomainKey,
    scenarioId: string,
    controllerRoute?: string
  ) => void;
  lastVerificationResults: Record<string, QcScenarioRunVerificationResult>;
  isScenarioEvidenceStale: (scenarioId: string) => boolean;
  getDomainRollupMetrics: (domain?: QcDomainKey | "ALL") => QcDomainRollupMetrics;
  runScenarioVerification: (
    scenarioId: string
  ) => QcScenarioRunVerificationResult;
  runDomainVerificationBatch: (
    domain: QcDomainKey | "ALL"
  ) => BatchVerificationSummary;
  resetScenarioState: (scenarioId: string) => void;
  resetDomainState: (domain: Exclude<QcDomainKey, "ATTENDANCE">) => void;
  resetAllNewMultiDomainState: () => void;
  getScenarioResetPlan: (scenarioId: string) => QcScenarioDependencyPlan;
  getDomainTechnicalInspector: (
    scenarioId: string,
    primaryEntityId: string
  ) => QcDomainTechnicalInspectorModel;
  getEntityBeforeAfterDiff: (
    entityOrScenarioId: string
  ) => QcBeforeAfterDiffRow[];
  armEntityCommitConflict: (
    targetEntityId: string,
    error?: QcSimulatedCommitError
  ) => void;
  getArmedCommitConflicts: () => Array<{
    entityId: string;
    error: QcSimulatedCommitError;
  }>;
  clearArmedCommitConflicts: () => void;
  simulateSrcExternalEvent: (
    action:
      | "PUBLISH_SHIFT"
      | "APPROVE_ROSTER"
      | "REJECT_ROSTER"
      | "EMPLOYEE_WITHDRAW",
    targetRequestId: string
  ) => void;
  multiDomainToast: {
    message: string;
    tone: "SUCCESS" | "ERROR" | "INFO";
    contextEntityId?: string | null;
  } | null;
  showMultiDomainToast: (
    message: string,
    tone?: "SUCCESS" | "ERROR" | "INFO",
    contextEntityId?: string | null
  ) => void;
  clearMultiDomainToast: () => void;
}

const MultiDomainApprovalContext =
  createContext<MultiDomainApprovalContextValue | null>(null);

export const MultiDomainApprovalProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const {
    activePersona,
    setActivePersonaById,
    resetDemoScenarioData,
    revision: attRevision,
  } = useManagerApproval();
  const [revision, setRevision] = useState(0);
  const [activeQcScenarioId, setActiveQcScenarioId] = useState<string | null>(
    null
  );
  const [activeQcSession, setActiveQcSession] =
    useState<QcActiveNavigationSession | null>(null);
  const [isOperationalDecisionDirty, setOperationalDecisionDirty] =
    useState(false);

  const [baReviewRecords, setBaReviewRecords] = useState<
    Record<string, QcHumanBaReviewRecord>
  >(() => loadPersistedBaReviewRecords());
  const [lastReviewedSession, setLastReviewedSession] =
    useState<QcPersistedLastSession | null>(() => loadPersistedLastQcSession());
  const [lastVerificationResults, setLastVerificationResults] = useState<
    Record<string, QcScenarioRunVerificationResult>
  >(() => loadPersistedVerificationEvidence());

  const [multiDomainToast, setMultiDomainToast] = useState<{
    message: string;
    tone: "SUCCESS" | "ERROR" | "INFO";
    contextEntityId?: string | null;
  } | null>(null);

  const [shiftSwapFilter, setShiftSwapFilter] = useState<ShiftSwapListFilter>(
    DEFAULT_SHIFT_SWAP_FILTER
  );
  const [srcFilter, setSrcFilter] =
    useState<SrcListFilter>(DEFAULT_SRC_FILTER);
  const [leaveFilter, setLeaveFilter] =
    useState<LeaveListFilter>(DEFAULT_LEAVE_FILTER);
  const [leaveCancelFilter, setLeaveCancelFilter] =
    useState<LeaveCancelListFilter>(DEFAULT_LEAVE_CANCEL_FILTER);
  const [lastScheduleSubModule, setLastScheduleSubModule] =
    useState<ScheduleWorkspaceSubModule>("SHIFT_SWAP");
  const [lastLeaveSubModule, setLastLeaveSubModule] =
    useState<LeaveWorkspaceSubModule>("LEAVE");

  const activeScopeSignature = `${activePersona.id}:${activePersona.dataScope.allowedBranchIds.join(",")}`;
  const prevScopeSignatureRef = useRef(activeScopeSignature);
  useEffect(() => {
    if (prevScopeSignatureRef.current !== activeScopeSignature) {
      prevScopeSignatureRef.current = activeScopeSignature;
      setShiftSwapFilter(DEFAULT_SHIFT_SWAP_FILTER);
      setSrcFilter(DEFAULT_SRC_FILTER);
      setLeaveFilter(DEFAULT_LEAVE_FILTER);
      setLeaveCancelFilter(DEFAULT_LEAVE_CANCEL_FILTER);
      setMultiDomainToast(null);
    }
  }, [activeScopeSignature]);

  const resetShiftSwapFilter = useCallback(() => {
    setShiftSwapFilter(DEFAULT_SHIFT_SWAP_FILTER);
  }, []);

  const resetSrcFilter = useCallback(() => {
    setSrcFilter(DEFAULT_SRC_FILTER);
  }, []);

  const resetLeaveFilter = useCallback(() => {
    setLeaveFilter(DEFAULT_LEAVE_FILTER);
  }, []);

  const resetLeaveCancelFilter = useCallback(() => {
    setLeaveCancelFilter(DEFAULT_LEAVE_CANCEL_FILTER);
  }, []);

  const bumpRevision = useCallback(() => {
    setRevision((r) => r + 1);
  }, []);

  const showMultiDomainToast = useCallback(
    (
      message: string,
      tone: "SUCCESS" | "ERROR" | "INFO" = "INFO",
      contextEntityId: string | null = null
    ) => {
      setMultiDomainToast({ message, tone, contextEntityId });
    },
    []
  );

  const clearMultiDomainToast = useCallback(() => {
    setMultiDomainToast(null);
  }, []);

  const scopedCounters = useMemo<ScopedMultiDomainBadgeCounters>(() => {
    void revision;
    const swRes = shiftSwapApprovalAdapter.listShiftSwaps(activePersona);
    const srcRes =
      shiftRegistrationCancellationAdapter.listSrcRequests(activePersona);
    const lvRes = leaveApprovalAdapter.listLeaveRequests(activePersona);
    const lvcRes = leaveApprovalAdapter.listLeaveCancelRequests(activePersona);

    return {
      shiftSwapWaitingManager: swRes.ok ? swRes.data.counts.waitingManager : 0,
      shiftSwapWaitingPeer: swRes.ok ? swRes.data.counts.waitingPeer : 0,
      shiftSwapTotal: swRes.ok ? swRes.data.counts.totalScoped : 0,
      srcPending: srcRes.ok ? srcRes.data.counts.pending : 0,
      srcTotal: srcRes.ok ? srcRes.data.counts.totalScoped : 0,
      leavePending: lvRes.ok ? lvRes.data.counts.pending : 0,
      leaveTotal: lvRes.ok ? lvRes.data.counts.totalScoped : 0,
      leaveCancelPending: lvcRes.ok ? lvcRes.data.counts.pending : 0,
      leaveCancelTotal: lvcRes.ok ? lvcRes.data.counts.totalScoped : 0,
    };
  }, [activePersona, revision]);

  const manifests = useMemo(() => {
    void revision;
    void attRevision;
    return buildCanonicalScenarioManifests(multiDomainApprovalStore);
  }, [attRevision, revision]);

  const recordLastReviewedSession = useCallback(
    (
      domain: QcDomainKey,
      scenarioId: string,
      controllerRoute?: string
    ) => {
      const saved = savePersistedLastQcSession({
        lastDomain: domain,
        lastScenarioId: scenarioId,
        lastControllerRoute:
          controllerRoute ?? DEDICATED_QC_CONTROLLER_ROUTES[domain],
      });
      setLastReviewedSession(saved);
    },
    []
  );

  const prepareScenarioLaunch = useCallback(
    (scenarioId: string, originControllerRoute?: string) => {
      const m = manifests.find((x) => x.scenarioId === scenarioId);
      if (!m) return null;
      if (activePersona.id !== m.requiredPersonaId) {
        setActivePersonaById(m.requiredPersonaId);
      }
      const returnRoute = originControllerRoute ?? m.dedicatedControllerRoute;
      const orderedIds = manifests
        .filter((x) => x.domain === m.domain)
        .map((x) => x.scenarioId);

      setActiveQcScenarioId(m.scenarioId);
      setActiveQcSession({
        active: true,
        originDomain: m.domain,
        originScenarioId: m.scenarioId,
        returnControllerRoute: returnRoute,
        orderedDomainScenarioIds: orderedIds,
        launchedAtDisplay: formatNowVietnamDisplay(),
      });
      setOperationalDecisionDirty(false);
      // SW-F04: Never carry transient toast across QC scenario switches
      setMultiDomainToast(null);
      recordLastReviewedSession(m.domain, m.scenarioId, returnRoute);
      return { targetRoute: m.targetRoute, manifest: m };
    },
    [
      activePersona.id,
      manifests,
      recordLastReviewedSession,
      setActivePersonaById,
    ]
  );

  const exitQcOperationalSession = useCallback(() => {
    setActiveQcScenarioId(null);
    setActiveQcSession(null);
    setOperationalDecisionDirty(false);
    setMultiDomainToast(null);
  }, []);

  const getAdjacentQcScenario = useCallback(
    (direction: "PREV" | "NEXT"): QcScenarioManifest | null => {
      const currentId =
        activeQcSession?.originScenarioId ?? activeQcScenarioId;
      if (!currentId) return null;
      const currentManifest = manifests.find((m) => m.scenarioId === currentId);
      if (!currentManifest) return null;
      const domainList = manifests.filter(
        (m) => m.domain === currentManifest.domain
      );
      const idx = domainList.findIndex((m) => m.scenarioId === currentId);
      if (idx < 0) return null;
      const nextIdx = direction === "PREV" ? idx - 1 : idx + 1;
      if (nextIdx < 0 || nextIdx >= domainList.length) return null;
      return domainList[nextIdx];
    },
    [activeQcScenarioId, activeQcSession, manifests]
  );

  const updateHumanBaReviewRecord = useCallback(
    (
      scenarioId: string,
      input: {
        status: HumanBaReviewStatus;
        baReviewNote: string;
        relatedFindingIds: string[];
      }
    ) => {
      const nextMap = savePersistedBaReviewRecord(scenarioId, input);
      setBaReviewRecords(nextMap);
      const m = manifests.find((x) => x.scenarioId === scenarioId);
      if (m) {
        recordLastReviewedSession(
          m.domain,
          m.scenarioId,
          m.dedicatedControllerRoute
        );
      }
    },
    [manifests, recordLastReviewedSession]
  );

  const effectiveStoreRevision = revision + attRevision;

  const isScenarioEvidenceStale = useCallback(
    (scenarioId: string) => {
      const res = lastVerificationResults[scenarioId];
      return isVerificationEvidenceStale(
        res,
        APP_BUILD_ID,
        effectiveStoreRevision
      );
    },
    [effectiveStoreRevision, lastVerificationResults]
  );

  const getDomainRollupMetrics = useCallback(
    (domain: QcDomainKey | "ALL" = "ALL") => {
      const subset =
        domain === "ALL"
          ? manifests
          : manifests.filter((m) => m.domain === domain);
      return computeQcDomainRollupMetrics(
        subset,
        baReviewRecords,
        lastVerificationResults,
        APP_BUILD_ID,
        effectiveStoreRevision
      );
    },
    [
      baReviewRecords,
      effectiveStoreRevision,
      lastVerificationResults,
      manifests,
    ]
  );

  // Automated verification NEVER modifies Human BA Review Status (§12.5)
  const runScenarioVerification = useCallback(
    (scenarioId: string) => {
      const res = executeIsolatedQcScenarioVerification(
        scenarioId,
        effectiveStoreRevision
      );
      setLastVerificationResults((prev) => {
        const next = { ...prev, [scenarioId]: res };
        savePersistedVerificationEvidence(next);
        return next;
      });
      return res;
    },
    [effectiveStoreRevision]
  );

  const runDomainVerificationBatch = useCallback(
    (domain: QcDomainKey | "ALL"): BatchVerificationSummary => {
      const targetList = manifests.filter(
        (m) => domain === "ALL" || m.domain === domain
      );
      const nextMap: Record<string, QcScenarioRunVerificationResult> = {};
      let passed = 0;
      let fullPathPassed = 0;
      let expectedGuardPassed = 0;
      let historicalReadOnlyPassed = 0;
      let contractPendingGuardPassed = 0;
      let failed = 0;

      for (const m of targetList) {
        const r = executeIsolatedQcScenarioVerification(
          m.scenarioId,
          effectiveStoreRevision
        );
        nextMap[m.scenarioId] = r;
        if (r.passed) {
          passed += 1;
          if (r.resultClassification === "CONTRACT_PENDING_GUARD_PASS") {
            contractPendingGuardPassed += 1;
          } else if (r.resultClassification === "EXPECTED_GUARD_PASS") {
            expectedGuardPassed += 1;
          } else if (r.resultClassification === "HISTORICAL_READ_ONLY_PASS") {
            historicalReadOnlyPassed += 1;
          } else {
            fullPathPassed += 1;
          }
        } else {
          failed += 1;
        }
      }

      setLastVerificationResults((prev) => {
        const merged = { ...prev, ...nextMap };
        savePersistedVerificationEvidence(merged);
        return merged;
      });

      return {
        total: targetList.length,
        passed,
        fullPathPassed,
        expectedGuardPassed,
        historicalReadOnlyPassed,
        contractPendingGuardPassed,
        failed,
      };
    },
    [effectiveStoreRevision, manifests]
  );

  // Resets NEVER clear baReviewRecords! SW-F04: Clear transient toast on scenario/domain reset.
  const resetScenarioState = useCallback(
    (scenarioId: string) => {
      if (scenarioId.startsWith("SC-")) {
        resetDemoScenarioData();
      } else {
        multiDomainApprovalStore.resetScenario(scenarioId);
      }
      setMultiDomainToast(null);
      bumpRevision();
    },
    [bumpRevision, resetDemoScenarioData]
  );

  const resetDomainState = useCallback(
    (domain: Exclude<QcDomainKey, "ATTENDANCE">) => {
      multiDomainApprovalStore.resetDomain(domain);
      setMultiDomainToast(null);
      bumpRevision();
    },
    [bumpRevision]
  );

  const resetAllNewMultiDomainState = useCallback(() => {
    multiDomainApprovalStore.resetAllMultiDomainData();
    setMultiDomainToast(null);
    bumpRevision();
  }, [bumpRevision]);

  const getScenarioResetPlan = useCallback(
    (scenarioId: string) => {
      void revision;
      return multiDomainApprovalStore.getScenarioResetDependencyPlan(scenarioId);
    },
    [revision]
  );

  const getDomainTechnicalInspector = useCallback(
    (scenarioId: string, primaryEntityId: string) => {
      void revision;
      return multiDomainApprovalStore.buildDomainTechnicalInspectorModel(
        scenarioId,
        primaryEntityId
      );
    },
    [revision]
  );

  const getEntityBeforeAfterDiff = useCallback(
    (entityOrScenarioId: string) => {
      void revision;
      return multiDomainApprovalStore.getBeforeAfterDiffRows(
        entityOrScenarioId
      );
    },
    [revision]
  );

  const armEntityCommitConflict = useCallback(
    (targetEntityId: string, error?: QcSimulatedCommitError) => {
      multiDomainApprovalStore.qcArmCommitFailureForEntity(
        targetEntityId,
        error?.httpStatus ?? 409,
        error?.code ?? "SIMULATED_CONCURRENT_COMMIT_CONFLICT",
        error?.message ??
          `Xung đột đồng thời mô phỏng trên ${targetEntityId}: dữ liệu vừa thay đổi bởi phiên khác, vui lòng tải lại.`
      );
      bumpRevision();
      showMultiDomainToast(
        `Đã cài mô phỏng xung đột 409 cô lập riêng cho bản ghi ${targetEntityId} (không ảnh hưởng các yêu cầu khác).`,
        "INFO"
      );
    },
    [bumpRevision, showMultiDomainToast]
  );

  const getArmedCommitConflicts = useCallback(() => {
    void revision;
    return multiDomainApprovalStore.qcGetArmedEntities();
  }, [revision]);

  const clearArmedCommitConflicts = useCallback(() => {
    multiDomainApprovalStore.qcClearArmedCommitFailures();
    bumpRevision();
    showMultiDomainToast("Đã gỡ toàn bộ mô phỏng xung đột đang cài.", "INFO");
  }, [bumpRevision, showMultiDomainToast]);

  const simulateSrcExternalEvent = useCallback(
    (
      action:
        | "PUBLISH_SHIFT"
        | "APPROVE_ROSTER"
        | "REJECT_ROSTER"
        | "EMPLOYEE_WITHDRAW",
      targetRequestId: string
    ) => {
      const src = multiDomainApprovalStore.state.srcRequests.find(
        (r) => r.requestId === targetRequestId
      );
      if (!src) return;
      if (action === "PUBLISH_SHIFT") {
        const count =
          shiftRegistrationCancellationAdapter.systemPublishShiftAndAutoCloseSrc(
            src.shiftInstanceId
          );
        bumpRevision();
        showMultiDomainToast(
          `Đã mô phỏng Phát hành ca ${src.shiftInstanceId} (tự động đóng ${count} yêu cầu SRC đang chờ).`,
          "INFO"
        );
        return;
      }
      if (action === "APPROVE_ROSTER") {
        const res =
          shiftRegistrationCancellationAdapter.systemApproveRegistrationIntoAssignmentAndAutoCloseSrc(
            src.registrationId
          );
        bumpRevision();
        showMultiDomainToast(
          res.ok
            ? `Đã chuyển đăng ký ${src.registrationId} thành Phân công ${res.data.assignmentId} và đóng ${res.data.closedSrcIds.length} SRC.`
            : res.message,
          res.ok ? "SUCCESS" : "ERROR"
        );
        return;
      }
      if (action === "REJECT_ROSTER") {
        const res =
          shiftRegistrationCancellationAdapter.systemRejectRegistrationAndAutoCloseSrc(
            src.registrationId
          );
        bumpRevision();
        showMultiDomainToast(
          res.ok
            ? `Đã từ chối đăng ký ${src.registrationId} trên bảng xếp lịch (đóng ${res.data.closedSrcIds.length} SRC, không hoàn kép slot).`
            : res.message,
          res.ok ? "INFO" : "ERROR"
        );
        return;
      }
      const wd =
        shiftRegistrationCancellationAdapter.employeeWithdrawPendingSrc(
          src.requestId,
          src.employeeId
        );
      bumpRevision();
      showMultiDomainToast(
        wd.ok
          ? `Đã mô phỏng Nhân viên thu hồi yêu cầu ${src.requestCode} (WITHDRAWN).`
          : wd.message,
        wd.ok ? "INFO" : "ERROR"
      );
    },
    [bumpRevision, showMultiDomainToast]
  );

  return (
    <MultiDomainApprovalContext.Provider
      value={{
        revision,
        bumpRevision,
        scopedCounters,
        shiftSwapFilter,
        setShiftSwapFilter,
        resetShiftSwapFilter,
        srcFilter,
        setSrcFilter,
        resetSrcFilter,
        leaveFilter,
        setLeaveFilter,
        resetLeaveFilter,
        leaveCancelFilter,
        setLeaveCancelFilter,
        resetLeaveCancelFilter,
        lastScheduleSubModule,
        setLastScheduleSubModule,
        lastLeaveSubModule,
        setLastLeaveSubModule,
        manifests,
        activeQcScenarioId,
        setActiveQcScenarioId,
        activeQcSession,
        prepareScenarioLaunch,
        exitQcOperationalSession,
        getAdjacentQcScenario,
        isOperationalDecisionDirty,
        setOperationalDecisionDirty,
        baReviewRecords,
        updateHumanBaReviewRecord,
        lastReviewedSession,
        recordLastReviewedSession,
        lastVerificationResults,
        isScenarioEvidenceStale,
        getDomainRollupMetrics,
        runScenarioVerification,
        runDomainVerificationBatch,
        resetScenarioState,
        resetDomainState,
        resetAllNewMultiDomainState,
        getScenarioResetPlan,
        getDomainTechnicalInspector,
        getEntityBeforeAfterDiff,
        armEntityCommitConflict,
        getArmedCommitConflicts,
        clearArmedCommitConflicts,
        simulateSrcExternalEvent,
        multiDomainToast,
        showMultiDomainToast,
        clearMultiDomainToast,
      }}
    >
      {children}
    </MultiDomainApprovalContext.Provider>
  );
};

export function useMultiDomainApprovalOptional(): MultiDomainApprovalContextValue | null {
  return useContext(MultiDomainApprovalContext);
}

export function useMultiDomainApproval(): MultiDomainApprovalContextValue {
  const ctx = useContext(MultiDomainApprovalContext);
  if (!ctx) {
    throw new Error(
      "useMultiDomainApproval must be used inside MultiDomainApprovalProvider"
    );
  }
  return ctx;
}
