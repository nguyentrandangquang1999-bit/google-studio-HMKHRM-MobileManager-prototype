import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import { multiDomainApprovalStore } from "@/services/multiDomainApprovalStore";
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
  buildCanonical104ScenarioManifests,
  executeIsolatedQcScenarioVerification,
} from "@/services/multiDomainQcControllerService";
import type {
  QcBeforeAfterDiffRow,
  QcDomainKey,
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
  lastVerificationResults: Record<string, QcScenarioRunVerificationResult>;
  runScenarioVerification: (
    scenarioId: string
  ) => QcScenarioRunVerificationResult;
  runDomainVerificationBatch: (domain: QcDomainKey | "ALL") => {
    total: number;
    passed: number;
    failed: number;
  };
  resetScenarioState: (scenarioId: string) => void;
  resetDomainState: (domain: Exclude<QcDomainKey, "ATTENDANCE">) => void;
  resetAllNewMultiDomainState: () => void;
  getEntityBeforeAfterDiff: (
    entityOrScenarioId: string
  ) => QcBeforeAfterDiffRow[];
  multiDomainToast: {
    message: string;
    tone: "SUCCESS" | "ERROR" | "INFO";
  } | null;
  showMultiDomainToast: (
    message: string,
    tone?: "SUCCESS" | "ERROR" | "INFO"
  ) => void;
  clearMultiDomainToast: () => void;
}

const MultiDomainApprovalContext =
  createContext<MultiDomainApprovalContextValue | null>(null);

export const MultiDomainApprovalProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const { activePersona, resetDemoScenarioData } = useManagerApproval();
  const [revision, setRevision] = useState(0);
  const [activeQcScenarioId, setActiveQcScenarioId] = useState<string | null>(
    null
  );
  const [lastVerificationResults, setLastVerificationResults] = useState<
    Record<string, QcScenarioRunVerificationResult>
  >({});
  const [multiDomainToast, setMultiDomainToast] = useState<{
    message: string;
    tone: "SUCCESS" | "ERROR" | "INFO";
  } | null>(null);

  // Isolated domain filter state & active workspace sub-tab memory (R1.2.1 §6, §31, UX-17, UX-20)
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
    (message: string, tone: "SUCCESS" | "ERROR" | "INFO" = "INFO") => {
      setMultiDomainToast({ message, tone });
    },
    []
  );

  const clearMultiDomainToast = useCallback(() => {
    setMultiDomainToast(null);
  }, []);

  /**
   * Scoped pending badge counters strictly invariant to local list filter state (§7).
   */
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
    return buildCanonical104ScenarioManifests(multiDomainApprovalStore);
  }, [revision]);

  const runScenarioVerification = useCallback((scenarioId: string) => {
    const res = executeIsolatedQcScenarioVerification(scenarioId);
    setLastVerificationResults((prev) => ({ ...prev, [scenarioId]: res }));
    return res;
  }, []);

  const runDomainVerificationBatch = useCallback(
    (domain: QcDomainKey | "ALL") => {
      const targetList = manifests.filter(
        (m) => domain === "ALL" || m.domain === domain
      );
      const nextMap: Record<string, QcScenarioRunVerificationResult> = {};
      let passed = 0;
      let failed = 0;
      for (const m of targetList) {
        const r = executeIsolatedQcScenarioVerification(m.scenarioId);
        nextMap[m.scenarioId] = r;
        if (r.passed) passed += 1;
        else failed += 1;
      }
      setLastVerificationResults((prev) => ({ ...prev, ...nextMap }));
      return { total: targetList.length, passed, failed };
    },
    [manifests]
  );

  const resetScenarioState = useCallback(
    (scenarioId: string) => {
      if (scenarioId.startsWith("SC-")) {
        resetDemoScenarioData();
      } else {
        multiDomainApprovalStore.resetScenario(scenarioId);
      }
      bumpRevision();
      showMultiDomainToast(
        `Đã khôi phục dữ liệu gốc của kịch bản ${scenarioId}.`,
        "INFO"
      );
    },
    [bumpRevision, resetDemoScenarioData, showMultiDomainToast]
  );

  const resetDomainState = useCallback(
    (domain: Exclude<QcDomainKey, "ATTENDANCE">) => {
      multiDomainApprovalStore.resetDomain(domain);
      bumpRevision();
      showMultiDomainToast(
        "Đã khôi phục dữ liệu miền kiểm thử đã chọn (bảo toàn 100% dữ liệu Chấm công SC-01..SC-30).",
        "INFO"
      );
    },
    [bumpRevision, showMultiDomainToast]
  );

  const resetAllNewMultiDomainState = useCallback(() => {
    multiDomainApprovalStore.resetAllMultiDomainData();
    bumpRevision();
    showMultiDomainToast(
      "Đã đặt lại toàn bộ dữ liệu Đổi ca / Hủy ĐK ca / Nghỉ phép (không ảnh hưởng SC-01..SC-30).",
      "INFO"
    );
  }, [bumpRevision, showMultiDomainToast]);

  const getEntityBeforeAfterDiff = useCallback(
    (entityOrScenarioId: string) => {
      void revision;
      return multiDomainApprovalStore.getBeforeAfterDiffRows(
        entityOrScenarioId
      );
    },
    [revision]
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
        lastVerificationResults,
        runScenarioVerification,
        runDomainVerificationBatch,
        resetScenarioState,
        resetDomainState,
        resetAllNewMultiDomainState,
        getEntityBeforeAfterDiff,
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
