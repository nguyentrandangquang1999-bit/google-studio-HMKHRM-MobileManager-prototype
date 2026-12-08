import React, { createContext, useContext, useState, useMemo, useCallback, ReactNode } from "react";
import {
  INITIAL_QA_LAUNCHER_NAVIGATION_STATE,
  type QaLauncherNavigationState,
} from "@/config/managerQaLauncherMeta";
import { MANAGER_DEMO_PERSONAS } from "@/data/managerDemoTickets";
import {
  managerTicketApprovalAdapter,
  type ListManagerTicketsResult,
  type SetAdhocItemDecisionRequest,
  type SubmitAdhocStep1SetupRequest,
} from "@/services/managerTicketApprovalAdapter";
import {
  DEFAULT_MANAGER_FILTERS,
  type AdhocPolicyConfig,
  type AdhocPolicyPresetId,
  type AdhocUnsubmittedAuthorityMode,
  type AuditEntry,
  type CommitManagerDecisionRequest,
  type DecisionImpactPreview,
  type ManagerAdapterResponse,
  type ManagerAttendanceTicket,
  type ManagerDecisionCode,
  type ManagerDemoPersona,
  type ManagerTicketEligibility,
  type ManagerTicketFilterState,
} from "@/types/managerTicketApproval";

interface ManagerApprovalContextType {
  personas: ManagerDemoPersona[];
  activePersona: ManagerDemoPersona;
  setActivePersonaById: (personaId: string) => void;
  hasManagerAccess: boolean;

  // Preserved List Filter & Pagination state across List <-> Detail navigation
  filters: ManagerTicketFilterState;
  setFilters: React.Dispatch<React.SetStateAction<ManagerTicketFilterState>>;
  resetFilters: () => void;
  activeFilterCount: number;
  page: number;
  setPage: React.Dispatch<React.SetStateAction<number>>;

  // Preserved QA Scenario Launcher hierarchy state across Manager Home <-> Ticket Detail navigation
  qaLauncherState: QaLauncherNavigationState;
  setQaLauncherState: React.Dispatch<React.SetStateAction<QaLauncherNavigationState>>;

  // Reactive List & Summary derived strictly from single source of truth
  listResult: ManagerAdapterResponse<ListManagerTicketsResult>;
  pendingCountInScope: number;
  revision: number;
  refreshTickets: () => void;
  resetDemoScenarioData: () => void;

  // Adapter operations exposed cleanly
  getTicketDetail: (ticketId: string) => ManagerAdapterResponse<{
    ticket: ManagerAttendanceTicket;
    eligibility: ManagerTicketEligibility;
  }>;
  previewDecision: (req: {
    ticketId: string;
    decisionCode: ManagerDecisionCode | "SETUP_AND_POST_AUDIT";
    otApproved?: boolean;
    approvedInDateTimeIso?: string;
    approvedOutDateTimeIso?: string;
    travelNormalDecision?: "APPROVED_CLAIMED" | "REJECTED_ZERO";
    travelIncidentDecision?: "APPROVED_CLAIMED" | "REJECTED_ZERO" | "NOT_APPLICABLE";
    isControlledCorrection?: boolean;
  }) => ManagerAdapterResponse<DecisionImpactPreview>;
  commitDecision: (req: CommitManagerDecisionRequest) => ManagerAdapterResponse<{
    ticket: ManagerAttendanceTicket;
    eligibility: ManagerTicketEligibility;
  }>;
  getAllDemoTicketsForScenarioLauncher: () => ManagerAttendanceTicket[];
  adhocPolicyConfig: AdhocPolicyConfig;
  configuredUnsubmittedAuthority: AdhocUnsubmittedAuthorityMode;
  setAdhocQaPolicyConfig: (params: {
    presetId?: AdhocPolicyPresetId;
    unsubmittedItemAuthority?: AdhocUnsubmittedAuthorityMode;
  }) => AdhocPolicyConfig;
  adhocDemoVariants: ManagerAttendanceTicket[];
  sc15DemoVariants: ManagerAttendanceTicket[];
  submitAdhocStep1Setup: (req: SubmitAdhocStep1SetupRequest) => ManagerAdapterResponse<{
    ticket: ManagerAttendanceTicket;
    eligibility: ManagerTicketEligibility;
    auditEntry: AuditEntry;
  }>;
  setAdhocItemDecision: (req: SetAdhocItemDecisionRequest) => ManagerAdapterResponse<{
    ticket: ManagerAttendanceTicket;
    eligibility: ManagerTicketEligibility;
    auditEntry: AuditEntry;
  }>;
}

const ManagerApprovalContext = createContext<ManagerApprovalContextType | undefined>(undefined);

export function countActiveManagerFilters(filters: ManagerTicketFilterState): number {
  let count = 0;
  if (filters.branchIds.length > 0) count += 1;
  if (filters.payrollPeriodIds.length > 0) count += 1;
  if (filters.ticketCode.trim()) count += 1;
  if (filters.employeeQuery.trim()) count += 1;
  if (filters.requestGroups.length > 0) count += 1;
  if (filters.statuses.length > 0) count += 1;
  if (filters.violationTypes.length > 0) count += 1;
  if (filters.reasonExists !== "ALL") count += 1;
  if (filters.createdDateFrom || filters.createdDateTo) count += 1;
  return count;
}

export function ManagerApprovalProvider({
  children,
  initialQaLauncherState,
}: {
  children: ReactNode;
  initialQaLauncherState?: Partial<QaLauncherNavigationState>;
}) {
  // Default demo persona: Authorized CHT so BA reviewer sees the isolated "App Quản lý" entry,
  // and can switch to Employee-Only (emp-only) to verify RBAC hiding & route blocking.
  const [activePersonaId, setActivePersonaId] = useState<string>("mgr-cht-nt");
  const [filters, setFilters] = useState<ManagerTicketFilterState>(DEFAULT_MANAGER_FILTERS);
  const [page, setPage] = useState<number>(1);
  const [qaLauncherState, setQaLauncherState] = useState<QaLauncherNavigationState>(() => ({
    ...INITIAL_QA_LAUNCHER_NAVIGATION_STATE,
    ...initialQaLauncherState,
  }));
  const [revision, setRevision] = useState<number>(0);

  const activePersona = useMemo(() => {
    return (
      MANAGER_DEMO_PERSONAS.find((p) => p.id === activePersonaId) || MANAGER_DEMO_PERSONAS[0]
    );
  }, [activePersonaId]);

  const hasManagerAccess =
    activePersona.permission.canAccessManagerWorkspace &&
    activePersona.permission.canViewTickets;

  const setActivePersonaById = useCallback((personaId: string) => {
    setActivePersonaId(personaId);
    // Reset branch filter when changing persona scope to prevent stale out-of-scope branch filters
    setFilters((prev) => ({ ...prev, branchIds: [] }));
    setPage(1);
    setRevision((r) => r + 1);
  }, []);

  const resetFilters = useCallback(() => {
    setFilters(DEFAULT_MANAGER_FILTERS);
    setPage(1);
  }, []);

  const refreshTickets = useCallback(() => {
    setRevision((r) => r + 1);
  }, []);

  const resetDemoScenarioData = useCallback(() => {
    managerTicketApprovalAdapter.resetDemoData();
    setFilters(DEFAULT_MANAGER_FILTERS);
    setPage(1);
    setRevision((r) => r + 1);
  }, []);

  const listResult = useMemo(() => {
    // revision triggers deterministic recomputation whenever adapter state mutates
    void revision;
    return managerTicketApprovalAdapter.listManagerTickets(
      { filters, page, pageSize: 10 },
      activePersona
    );
  }, [filters, page, activePersona, revision]);

  const pendingCountInScope = useMemo(() => {
    if (!listResult.ok) return 0;
    return listResult.data.summary.byStatus.PENDING;
  }, [listResult]);

  const activeFilterCount = useMemo(() => countActiveManagerFilters(filters), [filters]);

  const getTicketDetail = useCallback(
    (ticketId: string) => {
      void revision;
      return managerTicketApprovalAdapter.getManagerTicketDetail(ticketId, activePersona);
    },
    [activePersona, revision]
  );

  const previewDecision = useCallback(
    (req: {
      ticketId: string;
      decisionCode: ManagerDecisionCode | "SETUP_AND_POST_AUDIT";
      otApproved?: boolean;
      approvedInDateTimeIso?: string;
      approvedOutDateTimeIso?: string;
      travelNormalDecision?: "APPROVED_CLAIMED" | "REJECTED_ZERO";
      travelIncidentDecision?: "APPROVED_CLAIMED" | "REJECTED_ZERO" | "NOT_APPLICABLE";
      isControlledCorrection?: boolean;
    }) => {
      return managerTicketApprovalAdapter.previewManagerTicketDecision(req, activePersona);
    },
    [activePersona]
  );

  const commitDecision = useCallback(
    (req: CommitManagerDecisionRequest) => {
      const res = managerTicketApprovalAdapter.commitManagerTicketDecision(req, activePersona);
      // Always bump revision (even on 409 Stale Conflict where latestTicket was updated)
      setRevision((r) => r + 1);
      return res;
    },
    [activePersona]
  );

  const getAllDemoTicketsForScenarioLauncher = useCallback(() => {
    void revision;
    return managerTicketApprovalAdapter.getAllRawTicketsForDemoLauncher();
  }, [revision]);

  const adhocPolicyConfig = useMemo(() => {
    void revision;
    return managerTicketApprovalAdapter.getAdhocQaPolicyConfig();
  }, [revision]);

  const configuredUnsubmittedAuthority = useMemo(() => {
    void revision;
    return managerTicketApprovalAdapter.getConfiguredUnsubmittedItemAuthority();
  }, [revision]);

  const setAdhocQaPolicyConfig = useCallback(
    (params: {
      presetId?: AdhocPolicyPresetId;
      unsubmittedItemAuthority?: AdhocUnsubmittedAuthorityMode;
    }) => {
      const updated = managerTicketApprovalAdapter.setAdhocQaPolicyConfig(params);
      setRevision((r) => r + 1);
      return updated;
    },
    []
  );

  const adhocDemoVariants = useMemo(() => {
    void revision;
    return managerTicketApprovalAdapter.getSc14DemoVariants();
  }, [revision]);

  const sc15DemoVariants = useMemo(() => {
    void revision;
    return managerTicketApprovalAdapter.getSc15DemoVariants();
  }, [revision]);

  const submitAdhocStep1Setup = useCallback(
    (req: SubmitAdhocStep1SetupRequest) => {
      const res = managerTicketApprovalAdapter.submitAdhocStep1Setup(req, activePersona);
      setRevision((r) => r + 1);
      return res;
    },
    [activePersona]
  );

  const setAdhocItemDecision = useCallback(
    (req: SetAdhocItemDecisionRequest) => {
      const res = managerTicketApprovalAdapter.setAdhocItemDecision(req, activePersona);
      setRevision((r) => r + 1);
      return res;
    },
    [activePersona]
  );

  return (
    <ManagerApprovalContext.Provider
      value={{
        personas: MANAGER_DEMO_PERSONAS,
        activePersona,
        setActivePersonaById,
        hasManagerAccess,
        filters,
        setFilters,
        resetFilters,
        activeFilterCount,
        page,
        setPage,
        qaLauncherState,
        setQaLauncherState,
        listResult,
        pendingCountInScope,
        revision,
        refreshTickets,
        resetDemoScenarioData,
        getTicketDetail,
        previewDecision,
        commitDecision,
        getAllDemoTicketsForScenarioLauncher,
        adhocPolicyConfig,
        configuredUnsubmittedAuthority,
        setAdhocQaPolicyConfig,
        adhocDemoVariants,
        sc15DemoVariants,
        submitAdhocStep1Setup,
        setAdhocItemDecision,
      }}
    >
      {children}
    </ManagerApprovalContext.Provider>
  );
}

export function useManagerApproval() {
  const ctx = useContext(ManagerApprovalContext);
  if (!ctx) {
    throw new Error("useManagerApproval must be used within ManagerApprovalProvider");
  }
  return ctx;
}
