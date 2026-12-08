/**
 * HMK HRM Mobile — Manager Attendance Ticket Approval Adapter Layer
 * CR: HH-732 Phase 01 — Attendance Ticket Approval
 *
 * GOVERNANCE:
 * - Physical backend Manager Approval REST APIs are CONTRACT_PENDING.
 * - This deterministic local adapter simulates authoritative backend validation,
 *   RBAC, Data Visibility Scope, Optimistic Concurrency, and Audit logging for
 *   DEMO / PREVIEW evaluation. Every response explicitly flags isDemoSimulated: true.
 * - NEVER mutates rawAttendanceFacts on any Manager decision.
 * - NEVER claims production persistence.
 */

import {
  ADHOC_DEMO_POLICY_PRESETS,
  createInitialManagerDemoTickets,
  createInitialSc14DemoVariants,
  createInitialSc15DemoVariants,
  createInitialSc21DemoFixtures,
  createInitialSc22DemoFixtures,
  createInitialSc28Sc30DemoFixtures,
  DEMO_ADHOC_SKILLS,
  DEMO_BRANCHES,
  DEMO_PAYROLL_PERIODS,
} from "@/data/managerDemoTickets";
import {
  addCalendarDaysIso,
  buildTravelPreviewDecisionSignature,
  computeAdhocCalculationFingerprint,
  computeRawActualElapsed,
  evaluateAdhocApprovedOutReconciliation,
  evaluateAdhocFinalizationReadiness,
  evaluateAdhocMiniTimeWindow,
  formatAttendanceActionLabel,
  formatCompactItemScopeTitle,
  formatCrossMidnightAccountingLabel,
  formatDurationVietnamese,
  formatDurationWithTotalMinutes,
  formatHoursMinutesVietnamese,
  formatItemSubmissionModeLabel,
  formatPayableDisplayLabel,
  formatSecurityViolationTypeLabel,
  formatVietnamBusinessDateTime,
  getAttachmentsForTicketItem,
  hasValidAdhocContext,
  isAdhocTicketClassification,
  isValidTravelPreviewDecisionSignatureFormat,
  recomputeAdhocCandidateForResolvedOut,
  resolveAdhocItemEvidenceAdjustment,
  resolveAdhocItemEvidenceGate,
  resolveAdhocLifecycleEligibility,
  resolveAdhocPendingStatusReadback,
  resolveAdhocRawPunchIso,
  resolveEvidenceGateStatus,
  resolveIsoLocalCalendarDate,
  resolveRejectFullPolicyState,
  resolveSecurityNextActionGuidance,
  resolveTicketOtMetrics,
  validateAdhocApprovedOutReconciliationState,
  validateAdhocStandardSetup,
  validateMissingBothApprovedTimes,
  validateMissingCheckInApprovedTime,
  validateMissingPunchApprovedTime,
  validateSecurityApprovedTime,
} from "@/lib/managerPresentationLabels";
import type {
  AdhocApprovedOutReconciliationInput,
  AdhocApprovedOutReconciliationRecord,
  AdhocCrossMidnightAccounting,
  AdhocItemDecisionState,
  AdhocItemDecisionType,
  AdhocPolicyConfig,
  AdhocPolicyPresetId,
  AdhocStandardBaseline,
  AdhocSubmissionSituation,
  AdhocUnsubmittedAuthorityMode,
  ApprovalImpactBreakdown,
  ApprovalItemImpact,
  AuditEntry,
  CommitManagerDecisionRequest,
  CommittedRejectFullImpact,
  CommittedRejectFullRelatedDecision,
  DecisionImpactPreview,
  ManagerAdapterResponse,
  ManagerAdapterSuccess,
  ManagerAttendanceTicket,
  ManagerDecisionCode,
  ManagerDemoPersona,
  ManagerTicketEligibility,
  ManagerTicketFilterState,
  ManagerTicketItem,
  ManagerTicketStatus,
  RelatedTicketImpactSummary,
  TicketListSummaryMetrics,
  TicketRequestGroup,
} from "@/types/managerTicketApproval";

export interface SubmitAdhocStep1SetupRequest {
  ticketId: string;
  expectedVersion: number;
  standardCheckInIso: string;
  standardCheckOutIso: string;
  assignedSkillTagId: string;
  crossMidnightAccounting?: AdhocCrossMidnightAccounting | null;
  idempotencyKey?: string;
}

export interface SetAdhocItemDecisionRequest {
  ticketId: string;
  expectedVersion: number;
  expectedEvaluationId: string;
  expectedEvaluationVersion: number;
  expectedDependencyFingerprint: string;
  itemId: string;
  decisionType: Exclude<AdhocItemDecisionType, "PENDING">;
  approvedOutDateTimeIso?: string;
  /** BD-SC15-03 mandatory reconciliation payload when proposed Approved Out exceeds closure or overlaps Shift B */
  reconciliation?: AdhocApprovedOutReconciliationInput | null;
  note?: string;
  idempotencyKey?: string;
}

export interface ListManagerTicketsRequest {
  filters: ManagerTicketFilterState;
  page?: number;
  pageSize?: number;
}

export interface ListManagerTicketsResult {
  items: ManagerAttendanceTicket[];
  totalFilteredCount: number;
  totalScopedCount: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  summary: TicketListSummaryMetrics;
  availableBranches: { id: string; name: string }[];
  availablePayrollPeriods: { id: string; label: string; status: "OPEN" | "LOCKED" }[];
}

export interface IManagerTicketApprovalAdapter {
  readonly isDemoMode: boolean;
  readonly contractStatus: "CONTRACT_PENDING" | "CONNECTED";

  listManagerTickets(
    req: ListManagerTicketsRequest,
    actor: ManagerDemoPersona
  ): ManagerAdapterResponse<ListManagerTicketsResult>;

  getManagerTicketDetail(
    ticketId: string,
    actor: ManagerDemoPersona
  ): ManagerAdapterResponse<{
    ticket: ManagerAttendanceTicket;
    eligibility: ManagerTicketEligibility;
  }>;

  getManagerTicketEligibility(
    ticket: ManagerAttendanceTicket,
    actor: ManagerDemoPersona
  ): ManagerTicketEligibility;

  previewManagerTicketDecision(
    req: {
      ticketId: string;
      decisionCode: ManagerDecisionCode | "SETUP_AND_POST_AUDIT";
      otApproved?: boolean;
      approvedInDateTimeIso?: string;
      approvedOutDateTimeIso?: string;
      travelNormalDecision?: "APPROVED_CLAIMED" | "REJECTED_ZERO";
      travelIncidentDecision?: "APPROVED_CLAIMED" | "REJECTED_ZERO" | "NOT_APPLICABLE";
      evaluationTimeIso?: string | null;
      securityRequirementsSatisfied?: boolean | null;
      effectiveTimeWindowPermitsAction?: boolean | null;
      policyAllowsNormalAction?: boolean | null;
    },
    actor: ManagerDemoPersona
  ): ManagerAdapterResponse<DecisionImpactPreview>;

  commitManagerTicketDecision(
    req: CommitManagerDecisionRequest,
    actor: ManagerDemoPersona
  ): ManagerAdapterResponse<{
    ticket: ManagerAttendanceTicket;
    eligibility: ManagerTicketEligibility;
    auditEntry: AuditEntry;
  }>;

  getManagerTicketDecisionHistory(
    ticketId: string,
    actor: ManagerDemoPersona
  ): ManagerAdapterResponse<AuditEntry[]>;

  getAdhocQaPolicyConfig(): AdhocPolicyConfig;

  setAdhocQaPolicyConfig(params: {
    presetId?: AdhocPolicyPresetId;
    unsubmittedItemAuthority?: AdhocUnsubmittedAuthorityMode;
  }): AdhocPolicyConfig;

  getSc14DemoVariants(): ManagerAttendanceTicket[];
  getSc15DemoVariants(): ManagerAttendanceTicket[];

  submitAdhocStep1Setup(
    req: SubmitAdhocStep1SetupRequest,
    actor: ManagerDemoPersona
  ): ManagerAdapterResponse<{
    ticket: ManagerAttendanceTicket;
    eligibility: ManagerTicketEligibility;
    auditEntry: AuditEntry;
  }>;

  setAdhocItemDecision(
    req: SetAdhocItemDecisionRequest,
    actor: ManagerDemoPersona
  ): ManagerAdapterResponse<{
    ticket: ManagerAttendanceTicket;
    eligibility: ManagerTicketEligibility;
    auditEntry: AuditEntry;
  }>;
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function formatNowDisplay(date: Date = new Date()): string {
  return formatVietnamBusinessDateTime(date);
}

function isBranchInScope(branchId: string, actor: ManagerDemoPersona): boolean {
  if (!actor.permission.canAccessManagerWorkspace || !actor.permission.canViewTickets) {
    return false;
  }
  return actor.dataScope.allowedBranchIds.includes(branchId);
}

function isSingleValidAttendanceRecordId(attendanceRecordId: string | null | undefined): boolean {
  if (typeof attendanceRecordId !== "string") return false;
  const trimmed = attendanceRecordId.trim();
  if (!trimmed) return false;
  return !/[\s,;|/]/.test(trimmed);
}

function validateRejectFullPreviewAndTargetBinding(
  req: Pick<CommitManagerDecisionRequest, "impactPreviewConfirmed" | "expectedAttendanceRecordId">,
  stored: ManagerAttendanceTicket
):
  | { ok: true }
  | {
      ok: false;
      httpStatus: 409 | 422;
      errorCode: "VALIDATION_ERROR" | "STALE_TICKET_CONFLICT";
      message: string;
      latestTicket?: ManagerAttendanceTicket;
    } {
  if (req.impactPreviewConfirmed !== true) {
    return {
      ok: false,
      httpStatus: 422,
      errorCode: "VALIDATION_ERROR",
      message:
        "Vui lòng xem và xác nhận bản xem trước tác động trước khi Từ chối toàn bộ công ca.",
    };
  }
  if (
    typeof req.expectedAttendanceRecordId !== "string" ||
    !isSingleValidAttendanceRecordId(req.expectedAttendanceRecordId)
  ) {
    return {
      ok: false,
      httpStatus: 422,
      errorCode: "VALIDATION_ERROR",
      message:
        "Thiếu hoặc không hợp lệ định danh duy nhất bản ghi chấm công đích từ bản xem trước tác động.",
    };
  }
  if (req.expectedAttendanceRecordId.trim() !== stored.attendance.attendanceRecordId) {
    return {
      ok: false,
      httpStatus: 409,
      errorCode: "STALE_TICKET_CONFLICT",
      message:
        "Bản ghi chấm công liên kết không khớp hoặc đã thay đổi so với bản xem trước tác động. Vui lòng tải lại và xem lại tác động trước khi xác nhận.",
      latestTicket: deepClone(stored),
    };
  }
  return { ok: true };
}

function hasValidRawPunchForSecurityAction(ticket: ManagerAttendanceTicket): boolean {
  if (!ticket.security) return false;
  if (ticket.security.attendanceAction === "CHECK_OUT") {
    return (
      ticket.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
      Boolean(ticket.rawAttendanceFacts.rawActualOutTime)
    );
  }
  return (
    ticket.rawAttendanceFacts.rawInStatus === "RECORDED" &&
    Boolean(ticket.rawAttendanceFacts.rawActualInTime)
  );
}

function getSecurityViolationShortName(type: "GPS" | "WIFI" | "DEVICE"): string {
  if (type === "GPS") return "GPS";
  if (type === "WIFI") return "Wi-Fi/MAC";
  return "thiết bị";
}

function getSecurityRejectDeviationLabel(type: "GPS" | "WIFI" | "DEVICE"): string {
  if (type === "GPS") return "Từ chối hợp thức hóa bảo mật GPS";
  if (type === "WIFI") return "Từ chối hợp thức hóa bảo mật Wi-Fi/MAC";
  return "Từ chối hợp thức hóa bảo mật thiết bị";
}

function formatDecisionSnapshot(ticket: ManagerAttendanceTicket): string {
  const rawInText =
    ticket.rawAttendanceFacts.rawInStatus === "RECORDED" &&
    ticket.rawAttendanceFacts.rawActualInTime
      ? ticket.rawAttendanceFacts.rawActualInTime
      : "MISSING";
  const rawOutText =
    ticket.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
    ticket.rawAttendanceFacts.rawActualOutTime
      ? ticket.rawAttendanceFacts.rawActualOutTime
      : "MISSING";

  if (!ticket.currentDecision) {
    if (ticket.security) {
      return `Status=${ticket.status} (Security=${ticket.security.violationType}/${ticket.security.attendanceAction}, RawIn=${rawInText}, RawOut=${rawOutText}, Resolution=${ticket.security.attendanceActionResolutionStatus ?? "UNRESOLVED"})`;
    }
    return `Status=${ticket.status} (Chưa quyết định)`;
  }
  const d = ticket.currentDecision;
  const extras: string[] = [];
  if (ticket.security) {
    extras.push(`Security=${ticket.security.violationType}/${ticket.security.attendanceAction}`);
    extras.push(`RawIn=${rawInText}`);
    extras.push(`RawOut=${rawOutText}`);
  }
  if (typeof d.otApproved === "boolean") {
    extras.push(d.otApproved ? "OT=Có tính" : "OT=Không tính");
  }
  if (d.approvedInTime) {
    extras.push(`ApprovedIn=${d.approvedInTime}`);
  }
  if (d.approvedOutTime) {
    extras.push(`ApprovedOut=${d.approvedOutTime}`);
  }
  if (ticket.security) {
    if (d.approvedTimeSource) {
      extras.push(`TimeSource=${d.approvedTimeSource}`);
    }
    if (d.securityActionResolutionStatus) {
      extras.push(`Resolution=${d.securityActionResolutionStatus}`);
    }
    if (
      d.decisionCode === "APPROVE" &&
      ticket.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION"
    ) {
      extras.push(`Evidence=${resolveEvidenceGateStatus(ticket).status}`);
    }
  }
  if (
    d.decisionCode === "APPROVE" &&
    (ticket.violationType === "MISSING_CHECK_IN" ||
      ticket.violationType === "MISSING_CHECK_OUT" ||
      ticket.violationType === "MISSING_CHECK_OUT_SYSTEM_CLOSED" ||
      ticket.violationType === "MISSING_BOTH")
  ) {
    extras.push(`Evidence=${resolveEvidenceGateStatus(ticket).status}`);
  }
  if (d.travelNormalDecision) {
    extras.push(`Normal=${d.approvedNormalTravelMinutes ?? 0}p`);
  }
  if (d.travelIncidentDecision && d.travelIncidentDecision !== "NOT_APPLICABLE") {
    extras.push(`Incident=${d.approvedIncidentMinutes ?? 0}p`);
  }
  if (isAdhocTicketClassification(ticket)) {
    extras.push(`PostAuditCompleted=${Boolean(ticket.adhoc?.postAuditCompleted)}`);
    if (typeof d.effectiveEvidenceAdjustmentMinutes === "number") {
      extras.push(`EffectiveEvidenceAdj=${d.effectiveEvidenceAdjustmentMinutes}p`);
    }
    if (typeof d.effectiveRecordedOtMinutes === "number") {
      extras.push(`EffectiveOT=${d.effectiveRecordedOtMinutes}p`);
    }
    if ((d.historicalStagedEvidenceAdjustmentMinutes ?? 0) > 0) {
      extras.push(`HistoricalStagedAdj=${d.historicalStagedEvidenceAdjustmentMinutes}p`);
    }
    if ((d.historicalStagedOtMinutes ?? 0) > 0) {
      extras.push(`HistoricalStagedOT=${d.historicalStagedOtMinutes}p`);
    }
  }
  if (d.shiftPayableOverrideZero) {
    extras.push("ShiftPayable=0");
  }
  return `Status=${ticket.status} · Decision=${d.decisionCode}${extras.length ? ` (${extras.join(", ")})` : ""}`;
}

export class LocalDemoManagerTicketApprovalAdapter implements IManagerTicketApprovalAdapter {
  readonly isDemoMode = true;
  readonly contractStatus = "CONTRACT_PENDING" as const;

  private tickets: Map<string, ManagerAttendanceTicket> = new Map();
  private adhocVariants: Map<string, ManagerAttendanceTicket> = new Map();
  private sc21Fixtures: Map<string, ManagerAttendanceTicket> = new Map();
  private sc22Fixtures: Map<string, ManagerAttendanceTicket> = new Map();
  private sc28Sc30Fixtures: Map<string, ManagerAttendanceTicket> = new Map();
  private adhocPolicyPresetId: AdhocPolicyPresetId = "DEMO_DEFAULT";
  private adhocUnsubmittedAuthorityOverride: AdhocUnsubmittedAuthorityMode | null = null;
  private nonPayableShiftRecordIds: Set<string> = new Set();
  private nextAuditSequence = 1;
  private idempotencyCache: Map<
    string,
    ManagerAdapterSuccess<{
      ticket: ManagerAttendanceTicket;
      eligibility: ManagerTicketEligibility;
      auditEntry: AuditEntry;
    }>
  > = new Map();
  private step1IdempotencyCache: Map<
    string,
    ManagerAdapterSuccess<{
      ticket: ManagerAttendanceTicket;
      eligibility: ManagerTicketEligibility;
      auditEntry: AuditEntry;
    }>
  > = new Map();
  private itemDecisionIdempotencyCache: Map<
    string,
    ManagerAdapterSuccess<{
      ticket: ManagerAttendanceTicket;
      eligibility: ManagerTicketEligibility;
      auditEntry: AuditEntry;
    }>
  > = new Map();

  constructor(initialTickets?: ManagerAttendanceTicket[]) {
    this.resetDemoData(initialTickets);
  }

  public resetDemoData(initialTickets?: ManagerAttendanceTicket[]): void {
    this.tickets.clear();
    this.adhocVariants.clear();
    this.sc21Fixtures.clear();
    this.sc22Fixtures.clear();
    this.sc28Sc30Fixtures.clear();
    this.nonPayableShiftRecordIds.clear();
    this.idempotencyCache.clear();
    this.step1IdempotencyCache.clear();
    this.itemDecisionIdempotencyCache.clear();
    this.nextAuditSequence = 1;
    this.adhocPolicyPresetId = "DEMO_DEFAULT";
    this.adhocUnsubmittedAuthorityOverride = null;
    const source = initialTickets ?? createInitialManagerDemoTickets();
    for (const ticket of source) {
      this.tickets.set(ticket.id, deepClone(ticket));
    }
    for (const variant of createInitialSc14DemoVariants()) {
      this.adhocVariants.set(variant.id, deepClone(variant));
    }
    for (const variant of createInitialSc15DemoVariants()) {
      this.adhocVariants.set(variant.id, deepClone(variant));
    }
    for (const fixture of createInitialSc21DemoFixtures()) {
      this.sc21Fixtures.set(fixture.id, deepClone(fixture));
    }
    for (const fixture of createInitialSc22DemoFixtures()) {
      this.sc22Fixtures.set(fixture.id, deepClone(fixture));
    }
    for (const fixture of createInitialSc28Sc30DemoFixtures()) {
      this.sc28Sc30Fixtures.set(fixture.id, deepClone(fixture));
    }
  }

  public getAdhocQaPolicyConfig(): AdhocPolicyConfig {
    const base = deepClone(ADHOC_DEMO_POLICY_PRESETS[this.adhocPolicyPresetId]);
    if (this.adhocPolicyPresetId === "UNVERIFIED_UNAVAILABLE") {
      base.unsubmittedItemAuthority = "UNAVAILABLE_BLOCKED";
    } else if (this.adhocUnsubmittedAuthorityOverride) {
      base.unsubmittedItemAuthority = this.adhocUnsubmittedAuthorityOverride;
    }
    return base;
  }

  public getConfiguredUnsubmittedItemAuthority(): AdhocUnsubmittedAuthorityMode {
    return this.adhocUnsubmittedAuthorityOverride ?? "ALLOW_DEMO_VIOLATION_ADJUDICATION";
  }

  public setAdhocQaPolicyConfig(params: {
    presetId?: AdhocPolicyPresetId;
    unsubmittedItemAuthority?: AdhocUnsubmittedAuthorityMode;
  }): AdhocPolicyConfig {
    if (params.presetId && ADHOC_DEMO_POLICY_PRESETS[params.presetId]) {
      this.adhocPolicyPresetId = params.presetId;
    }
    if (params.unsubmittedItemAuthority) {
      this.adhocUnsubmittedAuthorityOverride = params.unsubmittedItemAuthority;
    }
    return this.getAdhocQaPolicyConfig();
  }

  public getSc14DemoVariants(): ManagerAttendanceTicket[] {
    return Array.from(this.adhocVariants.values())
      .filter((t) => t.id.startsWith("SC14-"))
      .map((t) => deepClone(t));
  }

  public getSc15DemoVariants(): ManagerAttendanceTicket[] {
    return Array.from(this.adhocVariants.values())
      .filter((t) => t.id.startsWith("SC15-"))
      .map((t) => deepClone(t));
  }

  public getSc21DemoFixtures(): ManagerAttendanceTicket[] {
    return Array.from(this.sc21Fixtures.values()).map((t) => deepClone(t));
  }

  public getSc22DemoFixtures(): ManagerAttendanceTicket[] {
    return Array.from(this.sc22Fixtures.values()).map((t) => deepClone(t));
  }

  public getSc28Sc30DemoFixtures(): ManagerAttendanceTicket[] {
    return Array.from(this.sc28Sc30Fixtures.values()).map((t) => deepClone(t));
  }

  private nowProvider: (() => Date) | null = null;

  /**
   * Optional deterministic clock hook for timezone/rollover QA verification (FINAL-F05).
   * Defaults to real system instant formatted in `Asia/Ho_Chi_Minh`.
   */
  public setClockProvider(provider: (() => Date) | null): void {
    this.nowProvider = provider;
  }

  private formatCurrentBusinessNow(): string {
    return formatNowDisplay(this.nowProvider ? this.nowProvider() : new Date());
  }

  private hasExternalActiveRejectFullOnRecord(
    attendanceRecordId: string | null | undefined,
    excludeTicketId: string
  ): boolean {
    if (!attendanceRecordId) return false;
    const allPools = [
      ...Array.from(this.tickets.values()),
      ...Array.from(this.adhocVariants.values()),
      ...Array.from(this.sc21Fixtures.values()),
      ...Array.from(this.sc22Fixtures.values()),
      ...Array.from(this.sc28Sc30Fixtures.values()),
    ];
    return allPools.some(
      (other) =>
        other.id !== excludeTicketId &&
        !other.travel &&
        other.attendance.attendanceRecordId === attendanceRecordId &&
        (other.currentDecision?.decisionCode === "REJECT_FULL_TICKET" ||
          other.currentDecision?.shiftPayableOverrideZero === true)
    );
  }

  /**
   * Isolated QA helper to simulate an authoritative backend Evidence Eligibility state transition
   * between preview and commit (SC30-QA-29 / SC30-QA-30). Operates ONLY on isolated SC-28/29/30
   * test fixtures (never mutates canonical SC-01..SC-30 fixtures).
   */
  public simulateAuthoritativeEvidenceChangeForIsolatedFixture(params: {
    ticketId: string;
    evidenceAvailability: "AVAILABLE" | "UNAVAILABLE" | "INVALID" | "NONE";
    isEvidenceRegularizationEligible: boolean;
    uploadState?: "UPLOADED" | "UPLOAD_FAILED";
    reason?: string;
    bumpVersion?: boolean;
  }): boolean {
    const stored = this.sc28Sc30Fixtures.get(params.ticketId);
    if (!stored) return false;
    stored.exceptionClaim.evidenceAvailability = params.evidenceAvailability;
    stored.exceptionClaim.isEvidenceRegularizationEligible =
      params.isEvidenceRegularizationEligible;
    if (params.reason) {
      stored.exceptionClaim.evidenceUnavailableReason = params.reason;
      stored.exceptionClaim.regularizationIneligibleReason = params.reason;
    }
    if (params.uploadState && stored.exceptionClaim.attachments.length > 0) {
      stored.exceptionClaim.attachments = stored.exceptionClaim.attachments.map((att) => ({
        ...att,
        uploadState: params.uploadState!,
      }));
    }
    if (params.bumpVersion) {
      stored.version += 1;
    }
    this.sc28Sc30Fixtures.set(stored.id, stored);
    return true;
  }

  private getStoredTicketMutable(ticketId: string): ManagerAttendanceTicket | undefined {
    return (
      this.tickets.get(ticketId) ??
      this.adhocVariants.get(ticketId) ??
      this.sc21Fixtures.get(ticketId) ??
      this.sc22Fixtures.get(ticketId) ??
      this.sc28Sc30Fixtures.get(ticketId)
    );
  }

  private commitStoredTicket(ticket: ManagerAttendanceTicket): void {
    if (this.tickets.has(ticket.id)) {
      this.tickets.set(ticket.id, ticket);
    } else if (this.adhocVariants.has(ticket.id)) {
      this.adhocVariants.set(ticket.id, ticket);
    } else if (this.sc21Fixtures.has(ticket.id)) {
      this.sc21Fixtures.set(ticket.id, ticket);
    } else if (this.sc22Fixtures.has(ticket.id)) {
      this.sc22Fixtures.set(ticket.id, ticket);
    } else if (this.sc28Sc30Fixtures.has(ticket.id)) {
      this.sc28Sc30Fixtures.set(ticket.id, ticket);
    }
  }

  public isAttendanceRecordNonPayable(attendanceRecordId: string): boolean {
    return this.nonPayableShiftRecordIds.has(attendanceRecordId);
  }

  public getAllRawTicketsForDemoLauncher(): ManagerAttendanceTicket[] {
    return Array.from(this.tickets.values()).map((t) => deepClone(t));
  }

  private getScopedTickets(actor: ManagerDemoPersona): ManagerAttendanceTicket[] {
    if (!actor.permission.canAccessManagerWorkspace || !actor.permission.canViewTickets) {
      return [];
    }
    return Array.from(this.tickets.values()).filter((t) =>
      isBranchInScope(t.employee.branchId, actor)
    );
  }

  public getManagerTicketEligibility(
    ticket: ManagerAttendanceTicket,
    actor: ManagerDemoPersona
  ): ManagerTicketEligibility {
    const isOutOfScope = !isBranchInScope(ticket.employee.branchId, actor);
    const isTerminal = ticket.status !== "PENDING";
    const isPeriodLocked = ticket.attendance.payrollPeriodStatus === "LOCKED";
    const isSelfTicket = ticket.employee.employeeId === actor.employeeId;
    const isTravelOnly = ticket.requestGroup === "TRAVEL" || Boolean(ticket.travel);
    const requiresOtSelection =
      ticket.violationType === "LATE_OUT_OT" &&
      Boolean(ticket.deviation?.otEligible) &&
      ticket.status === "PENDING";
    const requiresTravelComponentSelection = Boolean(ticket.travel) && ticket.status === "PENDING";
    const isMissingCheckIn = ticket.violationType === "MISSING_CHECK_IN";
    const isMissingCheckOut =
      ticket.violationType === "MISSING_CHECK_OUT" ||
      ticket.violationType === "MISSING_CHECK_OUT_SYSTEM_CLOSED";
    const isMissingBoth = ticket.violationType === "MISSING_BOTH";
    const isSecurityTicket = Boolean(ticket.security);
    const securityActionAlreadySatisfiedByRawPunch =
      isSecurityTicket && hasValidRawPunchForSecurityAction(ticket);
    const securityApprovedTimeDirection = ticket.security?.attendanceAction ?? null;
    const requiresSecurityApprovedTime =
      isSecurityTicket &&
      ticket.status === "PENDING" &&
      !securityActionAlreadySatisfiedByRawPunch;
    const requiresMissingInRegularization = isMissingCheckIn && ticket.status === "PENDING";
    const requiresMissingOutRegularization = isMissingCheckOut && ticket.status === "PENDING";
    const requiresMissingBothRegularization =
      isMissingBoth &&
      ticket.status === "PENDING" &&
      ticket.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION";
    const evidenceGate = resolveEvidenceGateStatus(ticket);
    const isActiveShiftBlocked =
      (isMissingCheckIn || isMissingCheckOut || isMissingBoth) &&
      ticket.status === "PENDING" &&
      ticket.attendance.shiftLifecycleState === "ACTIVE_SHIFT";
    const activeShiftBlockedReason = isActiveShiftBlocked
      ? isMissingBoth
        ? "Ca làm việc đang diễn ra (chưa kết ca). Không thể duyệt hoặc từ chối Ticket Thiếu cả vào & ra khi ca chưa kết thúc."
        : isMissingCheckOut
        ? "Ca làm việc đang diễn ra (chưa kết ca). Không thể duyệt hoặc từ chối Ticket Thiếu chấm ra khi ca chưa kết thúc."
        : "Ca làm việc đang diễn ra (chưa kết ca). Không thể duyệt hoặc từ chối Ticket Thiếu chấm vào khi ca chưa kết thúc."
      : null;

    // Ad-hoc 2-Step Post-Hoc Evaluation classification (SC14-R3-F03 & SC14-R3-F04: NEVER bypass on missing context or missing/invalid lifecycle)
    const isAdhocPostAuditWorkflow = isAdhocTicketClassification(ticket);
    const adhocContextValid = !isAdhocPostAuditWorkflow || hasValidAdhocContext(ticket);
    const adhocMissingContextBlocked = isAdhocPostAuditWorkflow && !adhocContextValid;
    const adhocMissingContextBlockedReason = adhocMissingContextBlocked
      ? "Thiếu ngữ cảnh nghiệp vụ Ca đột xuất (dữ liệu adhoc không đầy đủ hoặc không hợp lệ). Hệ thống chặn thiết lập và phê duyệt để tránh bỏ qua quy trình hậu kiểm."
      : null;

    const activeAdhocPolicy = this.getAdhocQaPolicyConfig();
    const adhocLifecycleCheck =
      isAdhocPostAuditWorkflow && ticket.status === "PENDING"
        ? resolveAdhocLifecycleEligibility(ticket)
        : { isActionable: true, reason: null };
    const adhocLifecycleBlocked = !adhocLifecycleCheck.isActionable;
    const adhocLifecycleBlockedReason = adhocLifecycleCheck.reason;

    if (!actor.permission.canAccessManagerWorkspace || !actor.permission.canViewTickets || isOutOfScope) {
      return {
        canView: false,
        canApprove: false,
        approveDisabledReason: "Ngoài phạm vi phân quyền dữ liệu.",
        canRejectDeviationOnly: false,
        rejectDeviationDisabledReason: "Ngoài phạm vi phân quyền dữ liệu.",
        canRejectFullTicket: false,
        rejectFullDisabledReason: "Ngoài phạm vi phân quyền dữ liệu.",
        canSetupAndPostAudit: false,
        setupPostAuditDisabledReason: "Ngoài phạm vi phân quyền dữ liệu.",
        canControlledCorrection: false,
        correctionDisabledReason: "Ngoài phạm vi phân quyền dữ liệu.",
        isTerminal,
        isPeriodLocked,
        isOutOfScope: true,
        isSelfTicket,
        requiresOtSelection,
        requiresTravelComponentSelection,
        requiresMissingInRegularization,
        requiresMissingOutRegularization,
        requiresMissingBothRegularization,
        isActiveShiftBlocked,
        activeShiftBlockedReason,
        evidenceGateStatus: evidenceGate.status,
        canRegularizeMissingIn: false,
        missingInRegularizationBlockedReason: "Ngoài phạm vi phân quyền dữ liệu.",
        canRegularizeMissingOut: false,
        missingOutRegularizationBlockedReason: "Ngoài phạm vi phân quyền dữ liệu.",
        canRegularizeMissingBoth: false,
        missingBothRegularizationBlockedReason: "Ngoài phạm vi phân quyền dữ liệu.",
        requiresSecurityApprovedTime,
        securityApprovedTimeDirection,
        canRegularizeSecurityAction: false,
        securityRegularizationBlockedReason: "Ngoài phạm vi phân quyền dữ liệu.",
        securityActionAlreadySatisfiedByRawPunch,
        isAdhocPostAuditWorkflow,
        adhocStep1Ready: false,
        adhocStep2Ready: false,
        adhocStep2ZeroExceptions: false,
        adhocMissingContextBlocked,
        adhocMissingContextBlockedReason,
        adhocLifecycleBlocked,
        adhocLifecycleBlockedReason,
        adhocPolicyUnverifiedBlocked: false,
        adhocPolicyBlockedReason: null,
        adhocUnsubmittedItemBlocked: false,
        adhocUnsubmittedItemBlockedReason: null,
        adhocUnresolvedItemIds: [],
        adhocRequiresStep1FirstReason: null,
      };
    }

    // Common blockers for actionable decisions
    let commonBlocker: string | null = null;
    if (isTerminal) {
      commonBlocker = "Ticket đã ở trạng thái kết thúc (chỉ đọc), không thể phê duyệt lại.";
    } else if (isActiveShiftBlocked) {
      commonBlocker = activeShiftBlockedReason;
    } else if (isPeriodLocked) {
      commonBlocker = `Kỳ công (${ticket.attendance.payrollPeriodLabel}) đã khóa. Không cho phép duyệt hoặc thay đổi quyết định.`;
    } else if (isSelfTicket) {
      commonBlocker = "Không cho phép tự phê duyệt Ticket của chính mình theo quy định FRS.";
    }

    const isShiftNonPayable =
      !isTravelOnly &&
      Boolean(ticket.attendance.attendanceRecordId) &&
      this.nonPayableShiftRecordIds.has(ticket.attendance.attendanceRecordId!) &&
      ticket.status === "PENDING";

    // 1. Approve eligibility
    let canApprove = !commonBlocker && !isShiftNonPayable && actor.permission.canApproveTickets;
    let approveDisabledReason: string | null =
      commonBlocker ||
      (isShiftNonPayable
        ? "Ca làm việc liên kết đã ở trạng thái Không tính công sau khi từ chối toàn bộ công ca; không thể duyệt cộng công ngoại lệ."
        : null) ||
      (!actor.permission.canApproveTickets
        ? "Tài khoản quản lý hiện tại chỉ có quyền xem (Read-Only)."
        : null);

    let canRegularizeMissingIn = false;
    let missingInRegularizationBlockedReason: string | null = null;
    let canRegularizeMissingOut = false;
    let missingOutRegularizationBlockedReason: string | null = null;
    let canRegularizeMissingBoth = false;
    let missingBothRegularizationBlockedReason: string | null = null;
    let canRegularizeSecurityAction = false;
    let securityRegularizationBlockedReason: string | null = null;

    if (canApprove) {
      // Missing Check-In Evidence Gate & Raw Out precondition (R1.1.1.6 F01 & F02)
      if (isMissingCheckIn) {
        if (!evidenceGate.isRegularizationEligible) {
          canApprove = false;
          approveDisabledReason =
            evidenceGate.reason ||
            "Thiếu bằng chứng ngoại lệ hợp lệ để duyệt hợp thức hóa giờ chấm vào.";
          missingInRegularizationBlockedReason = approveDisabledReason;
        } else if (
          ticket.rawAttendanceFacts.rawOutStatus !== "RECORDED" ||
          !ticket.rawAttendanceFacts.rawActualOutTime
        ) {
          canApprove = false;
          approveDisabledReason =
            "Chưa có giờ chấm ra thực tế hợp lệ để đối chiếu hợp thức hóa chiều chấm vào.";
          missingInRegularizationBlockedReason = approveDisabledReason;
        } else {
          canRegularizeMissingIn = true;
        }
      }

      // Missing Check-Out Evidence Gate & Raw In precondition (R1.1.1.7 F01, F02 & F03)
      if (isMissingCheckOut) {
        if (!evidenceGate.isRegularizationEligible) {
          canApprove = false;
          approveDisabledReason =
            evidenceGate.reason ||
            "Thiếu bằng chứng ngoại lệ hợp lệ để duyệt hợp thức hóa giờ chấm ra.";
          missingOutRegularizationBlockedReason = approveDisabledReason;
        } else if (
          ticket.rawAttendanceFacts.rawInStatus !== "RECORDED" ||
          !ticket.rawAttendanceFacts.rawActualInTime
        ) {
          canApprove = false;
          approveDisabledReason =
            "Chưa có giờ chấm vào thực tế hợp lệ để đối chiếu hợp thức hóa chiều chấm ra.";
          missingOutRegularizationBlockedReason = approveDisabledReason;
        } else {
          canRegularizeMissingOut = true;
        }
      }

      // Missing Both Evidence Gate & dual-direction precondition (R1.1.1.10 F01 & F03)
      if (isMissingBoth) {
        if (
          ticket.exceptionClaim.submissionMode !== "EVIDENCE_EXCEPTION" ||
          !evidenceGate.isRegularizationEligible
        ) {
          canApprove = false;
          approveDisabledReason =
            evidenceGate.reason ||
            ticket.exceptionClaim.regularizationIneligibleReason ||
            "Missing Both không thể duyệt hợp thức hóa khi chưa có bằng chứng Ngoại lệ có bằng chứng hợp lệ.";
          missingBothRegularizationBlockedReason = approveDisabledReason;
        } else {
          canRegularizeMissingBoth = true;
        }
      }

      // Security Ticket Evidence Gate & targeted action regularization precondition (R1.1.1.11 F01)
      if (isSecurityTicket && ticket.security) {
        if (
          ticket.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION" &&
          !evidenceGate.isRegularizationEligible
        ) {
          canApprove = false;
          approveDisabledReason =
            evidenceGate.reason ||
            ticket.exceptionClaim.regularizationIneligibleReason ||
            "Bằng chứng chưa đủ điều kiện hợp thức hóa lần chấm công bị chặn bảo mật.";
          securityRegularizationBlockedReason = approveDisabledReason;
        } else {
          canRegularizeSecurityAction = true;
        }
      }

      // Evidence unavailable / invalid blocks EVIDENCE_EXCEPTION regularization approval
      if (
        canApprove &&
        ticket.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION" &&
        (ticket.exceptionClaim.evidenceAvailability === "UNAVAILABLE" ||
          ticket.exceptionClaim.evidenceAvailability === "INVALID")
      ) {
        canApprove = false;
        approveDisabledReason =
          ticket.exceptionClaim.regularizationIneligibleReason ||
          "Bằng chứng đính kèm không khả dụng hoặc không hợp lệ. Không thể duyệt ngoại lệ.";
      }

      // Travel missing boundary or invalid claim validation
      if (canApprove && ticket.travel) {
        const tr = ticket.travel;
        if (tr.boundaryMissingBlocked || tr.derivedActualAbsenceMinutes === null) {
          canApprove = false;
          approveDisabledReason =
            tr.boundaryBlockedReason ||
            "Thiếu mốc chấm công thực tế (Out tại A / In tại B). Chưa đủ điều kiện chốt thời gian di chuyển.";
        } else if (
          tr.claimedNormalTravelMinutes < 0 ||
          tr.claimedIncidentExceptionMinutes < 0 ||
          tr.claimedNormalTravelMinutes + tr.claimedIncidentExceptionMinutes >
            tr.derivedActualAbsenceMinutes
        ) {
          canApprove = false;
          approveDisabledReason =
            "Tổng phút đề nghị vượt quá thời gian vắng mặt thực tế hợp lệ (derivedActualAbsenceMinutes).";
        }
      }

      // Ad-hoc 2-Step Post-Hoc Evaluation preconditions (SC14-R3-F03, F04, F06, F08)
      if (isAdhocPostAuditWorkflow) {
        const adhocThresholdPolicyUnavailable =
          activeAdhocPolicy.presetId === "UNVERIFIED_UNAVAILABLE" ||
          activeAdhocPolicy.policyProvenance === "UNVERIFIED_UNAVAILABLE" ||
          activeAdhocPolicy.earlyInThresholdMinutes === null ||
          activeAdhocPolicy.lateInThresholdMinutes === null ||
          activeAdhocPolicy.earlyOutThresholdMinutes === null ||
          activeAdhocPolicy.lateOutThresholdMinutes === null;

        if (adhocMissingContextBlocked || !hasValidAdhocContext(ticket)) {
          canApprove = false;
          approveDisabledReason = adhocMissingContextBlockedReason;
        } else if (adhocLifecycleBlocked) {
          canApprove = false;
          approveDisabledReason = adhocLifecycleBlockedReason;
        } else if (adhocThresholdPolicyUnavailable) {
          canApprove = false;
          approveDisabledReason = `Chưa có cấu hình ngưỡng thời gian hiệu lực cho chi nhánh ${ticket.employee.branchName}. Không thể hậu kiểm hoặc chốt công khi chưa có chính sách hợp lệ.`;
        } else {
          const baseline = ticket.adhoc.standardBaseline ?? null;
          const ev = ticket.adhoc.postHocEvaluation ?? null;
          if (!baseline || baseline.standardTimeStatus !== "CONFIRMED" || !ev) {
            canApprove = false;
            approveDisabledReason =
              "Vui lòng hoàn tất Thiết lập Giờ làm việc chuẩn (Bước 1) trước khi Duyệt chốt công.";
          } else {
            const liveFingerprint = computeAdhocCalculationFingerprint({
              ticket,
              baseline,
              policy: activeAdhocPolicy,
            });
            const readiness = evaluateAdhocFinalizationReadiness(ticket, activeAdhocPolicy);
            if (ev.dependencyFingerprint !== liveFingerprint) {
              canApprove = false;
              approveDisabledReason =
                "Dữ liệu hoặc cấu hình chính sách đã thay đổi. Vui lòng cập nhật lại Bước 1 để hậu kiểm phiên bản mới nhất.";
            } else if (
              readiness.standardRangeStatus !== "VALID" ||
              readiness.candidateRangeStatus === "INVALID"
            ) {
              canApprove = false;
              approveDisabledReason =
                readiness.blockerMessage ||
                "Khoảng thời gian tính công không hợp lệ. Vui lòng kiểm tra lại giờ công chuẩn.";
            } else if (!ev.officialInIso) {
              canApprove = false;
              approveDisabledReason =
                "Chưa có giờ chấm vào thực tế hợp lệ; hạng mục Thiếu chấm vào trong Ca đột xuất không thuộc phạm vi hợp thức hóa Thiếu chấm ra.";
            } else if (!ev.hasZeroExceptions) {
              const evalItems = ticket.items.filter(
                (it) => it.evaluationVersion === ev.evaluationVersion
              );
              const hasUnsubmittedBlocked = evalItems.some(
                (it) =>
                  (it.submissionSituation ?? "NO_SUBMISSION") === "NO_SUBMISSION" &&
                  activeAdhocPolicy.unsubmittedItemAuthority === "UNAVAILABLE_BLOCKED"
              );
              if (hasUnsubmittedBlocked) {
                canApprove = false;
                approveDisabledReason =
                  "Hạng mục chưa có giải trình/bằng chứng từ nhân viên và cấu hình hiện tại không cho phép xử lý trực tiếp.";
              } else {
                const pendingItems = evalItems.filter(
                  (it) => !it.itemDecision || it.itemDecision.decisionType === "PENDING"
                );
                if (pendingItems.length > 0) {
                  canApprove = false;
                  approveDisabledReason = `Còn ${pendingItems.length} hạng mục hậu kiểm chưa được xử lý ở Bước 2.`;
                } else if (!readiness.canFinalizeApprove) {
                  canApprove = false;
                  approveDisabledReason =
                    readiness.blockerMessage ||
                    "Chưa đủ mốc thời gian chính thức hợp lệ để Duyệt chốt công.";
                }
              }
            } else if (!readiness.canFinalizeApprove) {
              canApprove = false;
              approveDisabledReason =
                readiness.blockerMessage ||
                "Khoảng thời gian tính công không hợp lệ. Vui lòng kiểm tra lại giờ công chuẩn.";
            }
          }
        }
      }
    }

    // Ad-hoc Step 1 & Step 2 derived readiness flags (SC14-R3-F06 & SC14-R31-F01..03)
    let adhocStep1Ready = false;
    let adhocStep2Ready = false;
    let adhocStep2ZeroExceptions = false;
    let adhocPolicyUnverifiedBlocked = false;
    let adhocPolicyBlockedReason: string | null = null;
    let adhocUnsubmittedItemBlocked = false;
    let adhocUnsubmittedItemBlockedReason: string | null = null;
    let adhocUnresolvedItemIds: string[] = [];
    let adhocRequiresStep1FirstReason: string | null = null;

    if (isAdhocPostAuditWorkflow) {
      if (
        activeAdhocPolicy.presetId === "UNVERIFIED_UNAVAILABLE" ||
        activeAdhocPolicy.policyProvenance === "UNVERIFIED_UNAVAILABLE" ||
        activeAdhocPolicy.earlyInThresholdMinutes === null ||
        activeAdhocPolicy.lateInThresholdMinutes === null ||
        activeAdhocPolicy.earlyOutThresholdMinutes === null ||
        activeAdhocPolicy.lateOutThresholdMinutes === null
      ) {
        adhocPolicyUnverifiedBlocked = true;
        adhocPolicyBlockedReason = `Chưa có cấu hình ngưỡng thời gian hiệu lực cho chi nhánh ${ticket.employee.branchName}. Không thể hậu kiểm hoặc chốt công.`;
      }

      if (adhocMissingContextBlocked || !hasValidAdhocContext(ticket)) {
        adhocRequiresStep1FirstReason = adhocMissingContextBlockedReason;
      } else {
        const baseline = ticket.adhoc.standardBaseline ?? null;
        const ev = ticket.adhoc.postHocEvaluation ?? null;
        if (!baseline || baseline.standardTimeStatus !== "CONFIRMED" || !ev) {
          adhocRequiresStep1FirstReason =
            "Vui lòng hoàn tất Thiết lập Giờ làm việc chuẩn (Bước 1) trước khi thực hiện Bước 2.";
        } else {
          const liveFingerprint = computeAdhocCalculationFingerprint({
            ticket,
            baseline,
            policy: activeAdhocPolicy,
          });
          const readiness = evaluateAdhocFinalizationReadiness(ticket, activeAdhocPolicy);
          const fresh = ev.dependencyFingerprint === liveFingerprint;
          const step1Valid =
            fresh &&
            readiness.standardRangeStatus === "VALID" &&
            readiness.candidateRangeStatus !== "INVALID";
          adhocStep1Ready = step1Valid;
          if (!fresh) {
            adhocRequiresStep1FirstReason =
              "Dữ liệu đầu vào hoặc chính sách hậu kiểm đã thay đổi. Vui lòng cập nhật lại Bước 1.";
          } else if (!step1Valid) {
            adhocRequiresStep1FirstReason =
              readiness.blockerMessage ||
              "Khoảng thời gian tính công không hợp lệ. Vui lòng kiểm tra lại giờ công chuẩn.";
          }
          if (ev.hasZeroExceptions) {
            adhocStep2ZeroExceptions = true;
            adhocStep2Ready =
              step1Valid &&
              !adhocLifecycleBlocked &&
              !adhocPolicyUnverifiedBlocked &&
              readiness.canFinalizeApprove;
          } else {
            const evalItems = ticket.items.filter(
              (it) => it.evaluationVersion === ev.evaluationVersion
            );
            adhocUnresolvedItemIds = evalItems
              .filter((it) => !it.itemDecision || it.itemDecision.decisionType === "PENDING")
              .map((it) => it.itemId);
            const hasBlockedUnsub = evalItems.some(
              (it) =>
                (it.submissionSituation ?? "NO_SUBMISSION") === "NO_SUBMISSION" &&
                activeAdhocPolicy.unsubmittedItemAuthority === "UNAVAILABLE_BLOCKED"
            );
            if (hasBlockedUnsub) {
              adhocUnsubmittedItemBlocked = true;
              adhocUnsubmittedItemBlockedReason =
                "Chế độ hiện tại chặn xử lý hạng mục chưa có giải trình/bằng chứng từ nhân viên. Bạn vẫn có thể điều chỉnh lại Giờ làm việc chuẩn ở Bước 1 nếu thiết lập sai.";
            }
            adhocStep2Ready =
              step1Valid &&
              !adhocLifecycleBlocked &&
              !adhocPolicyUnverifiedBlocked &&
              !adhocUnsubmittedItemBlocked &&
              adhocUnresolvedItemIds.length === 0 &&
              readiness.canFinalizeApprove;
          }
        }
      }
    }

    // 2. Setup & Post-Audit Step 1 action (SC14-R3-F06: NOT blocked by adhocUnsubmittedItemBlocked so Manager can correct Step 1 Baseline!)
    const needsSetupPostAudit = isAdhocPostAuditWorkflow;
    const canSetupAndPostAudit =
      needsSetupPostAudit &&
      !commonBlocker &&
      !isShiftNonPayable &&
      !adhocMissingContextBlocked &&
      !adhocLifecycleBlocked &&
      !adhocPolicyUnverifiedBlocked &&
      actor.permission.canSetupPostAuditAdhoc;
    const setupPostAuditDisabledReason = needsSetupPostAudit
      ? commonBlocker ||
        adhocMissingContextBlockedReason ||
        adhocLifecycleBlockedReason ||
        adhocPolicyBlockedReason ||
        (isShiftNonPayable
          ? "Ca làm việc liên kết đã ở trạng thái Không tính công; không thể thiết lập hoặc cộng công ngoại lệ."
          : null) ||
        (!actor.permission.canSetupPostAuditAdhoc
          ? "Tài khoản hiện tại không có quyền Thiết lập & Hậu kiểm ca đột xuất."
          : null)
      : null;

    // 3. Reject Deviation Only eligibility (Option E2.2: Ad-hoc parent tickets only support APPROVE & REJECT_FULL_TICKET)
    const canRejectDeviationOnly =
      !commonBlocker && !isAdhocPostAuditWorkflow && actor.permission.canRejectDeviationOnly;
    const rejectDeviationDisabledReason =
      commonBlocker ||
      (isAdhocPostAuditWorkflow
        ? "Phiếu Ca đột xuất áp dụng quy trình phê duyệt chuẩn: xử lý từ chối ngoại lệ ở từng hạng mục Bước 2 hoặc chọn Từ chối toàn bộ công ca."
        : null) ||
      (!actor.permission.canRejectDeviationOnly
        ? "Tài khoản quản lý hiện tại chỉ có quyền xem (Read-Only)."
        : null);

    // 4. Reject Full Ticket eligibility (Section 10.4, SC-22 Guard & FINAL-F03 Provenance)
    const rejectFullPolicy = resolveRejectFullPolicyState(ticket);
    let canRejectFullTicket = !commonBlocker && actor.permission.canRejectFullTicket;
    let rejectFullDisabledReason: string | null =
      commonBlocker ||
      (!actor.permission.canRejectFullTicket
        ? "Tài khoản không có quyền thực hiện Từ chối toàn bộ công ca."
        : null);

    if (canRejectFullTicket) {
      if (isTravelOnly) {
        canRejectFullTicket = false;
        rejectFullDisabledReason =
          "Không áp dụng Từ chối toàn bộ công ca cho Ticket chỉ chứa thời gian di chuyển.";
      } else if (!isSingleValidAttendanceRecordId(ticket.attendance.attendanceRecordId)) {
        canRejectFullTicket = false;
        rejectFullDisabledReason =
          "Ticket không gắn với duy nhất 1 bản ghi chấm công nên không đủ điều kiện Từ chối toàn bộ công ca.";
      } else if (!rejectFullPolicy.isPolicyEligible) {
        canRejectFullTicket = false;
        rejectFullDisabledReason = rejectFullPolicy.ineligibleReason;
      } else if (isAdhocPostAuditWorkflow && adhocLifecycleBlocked) {
        // F02 conservative fail-closed prototype guard (FR-AHO-06 / VAL-AHV-20)
        canRejectFullTicket = false;
        rejectFullDisabledReason =
          adhocLifecycleBlockedReason ||
          "Ca đột xuất vẫn đang diễn ra. Vui lòng xử lý sau khi ca kết thúc.";
      }
    }

    // 5. Controlled Correction / Hoàn tác eligibility & Target Replacement Decision eligibility (Section 11.1, FINAL-F02 / F02B / F02C)
    let canControlledCorrection = false;
    let correctionDisabledReason: string | null = null;
    let canControlledCorrectionToApprove = false;
    let controlledCorrectionApproveBlockedReason: string | null = null;
    let canControlledCorrectionToRejectDeviation = false;
    let controlledCorrectionRejectDeviationBlockedReason: string | null = null;
    let canControlledCorrectionToRejectFull = false;
    let controlledCorrectionRejectFullBlockedReason: string | null = null;

    if (ticket.status === "APPROVED" || ticket.status === "REJECTED") {
      const terminalAdhocLifecycle = isAdhocPostAuditWorkflow
        ? resolveAdhocLifecycleEligibility(ticket)
        : { isActionable: true, reason: null };
      const terminalActiveShiftBlocked =
        (isMissingCheckIn || isMissingCheckOut || isMissingBoth) &&
        ticket.attendance.shiftLifecycleState === "ACTIVE_SHIFT";

      if (isPeriodLocked) {
        correctionDisabledReason = "Kỳ công đã khóa, không thể Hoàn tác / Điều chỉnh có kiểm soát.";
      } else if (!actor.permission.canControlledCorrection) {
        correctionDisabledReason =
          "Vai trò hiện tại không có quyền thực hiện Hoàn tác / Điều chỉnh có kiểm soát.";
      } else if (!ticket.correctionPolicyEligible) {
        correctionDisabledReason =
          ticket.correctionIneligibleReason ||
          "Ticket này không nằm trong diện đủ điều kiện Hoàn tác theo chính sách.";
      } else if (isSelfTicket) {
        correctionDisabledReason = "Không thể tự điều chỉnh Ticket của chính mình.";
      } else if (isAdhocPostAuditWorkflow && !terminalAdhocLifecycle.isActionable) {
        correctionDisabledReason =
          terminalAdhocLifecycle.reason ||
          "Ca đột xuất vẫn đang diễn ra. Vui lòng xử lý sau khi ca kết thúc.";
      } else if (terminalActiveShiftBlocked) {
        correctionDisabledReason =
          "Ca làm việc đang diễn ra (chưa kết ca), không thể điều chỉnh quyết định trên Ticket thiếu chấm công.";
      } else {
        canControlledCorrection = true;

        // Target A: Replacement decision APPROVE
        if (!actor.permission.canApproveTickets) {
          controlledCorrectionApproveBlockedReason =
            "Tài khoản không có quyền thực hiện quyết định Duyệt (canApproveTickets).";
        } else if (
          !isTravelOnly &&
          this.hasExternalActiveRejectFullOnRecord(ticket.attendance.attendanceRecordId, ticket.id)
        ) {
          controlledCorrectionApproveBlockedReason =
            "Ca làm việc liên kết đang bị khóa Không tính công bởi một Ticket khác đã Từ chối toàn bộ công ca.";
        } else if (isMissingCheckIn && !evidenceGate.isRegularizationEligible) {
          controlledCorrectionApproveBlockedReason =
            evidenceGate.reason ||
            "Thiếu bằng chứng ngoại lệ hợp lệ để duyệt hợp thức hóa giờ chấm vào.";
        } else if (
          isMissingCheckIn &&
          (ticket.rawAttendanceFacts.rawOutStatus !== "RECORDED" ||
            !ticket.rawAttendanceFacts.rawActualOutTime)
        ) {
          controlledCorrectionApproveBlockedReason =
            "Chưa có giờ chấm ra thực tế hợp lệ để đối chiếu hợp thức hóa chiều chấm vào.";
        } else if (isMissingCheckOut && !evidenceGate.isRegularizationEligible) {
          controlledCorrectionApproveBlockedReason =
            evidenceGate.reason ||
            "Thiếu bằng chứng ngoại lệ hợp lệ để duyệt hợp thức hóa giờ chấm ra.";
        } else if (
          isMissingCheckOut &&
          (ticket.rawAttendanceFacts.rawInStatus !== "RECORDED" ||
            !ticket.rawAttendanceFacts.rawActualInTime)
        ) {
          controlledCorrectionApproveBlockedReason =
            "Chưa có giờ chấm vào thực tế hợp lệ để đối chiếu hợp thức hóa chiều chấm ra.";
        } else if (
          isMissingBoth &&
          (ticket.exceptionClaim.submissionMode !== "EVIDENCE_EXCEPTION" ||
            !evidenceGate.isRegularizationEligible)
        ) {
          controlledCorrectionApproveBlockedReason =
            evidenceGate.reason ||
            "Missing Both không thể duyệt hợp thức hóa khi chưa có bằng chứng hợp lệ.";
        } else if (
          !isTravelOnly &&
          !isAdhocPostAuditWorkflow &&
          ticket.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION" &&
          !evidenceGate.isRegularizationEligible
        ) {
          controlledCorrectionApproveBlockedReason =
            evidenceGate.reason ||
            ticket.exceptionClaim.regularizationIneligibleReason ||
            "Bằng chứng đính kèm không hợp lệ hoặc không khả dụng. Không thể điều chỉnh sang Đã duyệt.";
        } else if (
          ticket.travel &&
          (ticket.travel.boundaryMissingBlocked ||
            ticket.travel.derivedActualAbsenceMinutes === null ||
            ticket.travel.claimedNormalTravelMinutes < 0 ||
            ticket.travel.claimedIncidentExceptionMinutes < 0 ||
            ticket.travel.claimedNormalTravelMinutes +
              ticket.travel.claimedIncidentExceptionMinutes >
              ticket.travel.derivedActualAbsenceMinutes)
        ) {
          controlledCorrectionApproveBlockedReason =
            ticket.travel.boundaryBlockedReason ||
            "Dữ liệu mốc chấm hoặc phút đề nghị di chuyển không hợp lệ để điều chỉnh sang Đã duyệt.";
        } else if (isAdhocPostAuditWorkflow && !adhocStep2Ready) {
          controlledCorrectionApproveBlockedReason =
            adhocPolicyBlockedReason ||
            adhocUnsubmittedItemBlockedReason ||
            adhocRequiresStep1FirstReason ||
            "Phiếu Ca đột xuất chưa hoàn tất đầy đủ điều kiện Bước 1 / Bước 2 để điều chỉnh sang Duyệt chốt công.";
        } else {
          canControlledCorrectionToApprove = true;
        }

        // Target B: Replacement decision REJECT_DEVIATION_ONLY
        if (!actor.permission.canRejectDeviationOnly) {
          controlledCorrectionRejectDeviationBlockedReason =
            "Tài khoản không có quyền thực hiện Từ chối phần ngoại lệ (canRejectDeviationOnly).";
        } else if (isAdhocPostAuditWorkflow) {
          controlledCorrectionRejectDeviationBlockedReason =
            "Phiếu Ca đột xuất không hỗ trợ quyết định Từ chối phần ngoại lệ ở cấp phiếu cha.";
        } else {
          canControlledCorrectionToRejectDeviation = true;
        }

        // Target C: Replacement decision REJECT_FULL_TICKET
        if (!actor.permission.canRejectFullTicket) {
          controlledCorrectionRejectFullBlockedReason =
            "Tài khoản không có quyền thực hiện Từ chối toàn bộ công ca (canRejectFullTicket).";
        } else if (isTravelOnly) {
          controlledCorrectionRejectFullBlockedReason =
            "Không áp dụng Từ chối toàn bộ công ca cho Ticket chỉ chứa thời gian di chuyển.";
        } else if (!isSingleValidAttendanceRecordId(ticket.attendance.attendanceRecordId)) {
          controlledCorrectionRejectFullBlockedReason =
            "Ticket không gắn với duy nhất 1 bản ghi chấm công nên không đủ điều kiện Từ chối toàn bộ công ca.";
        } else if (!rejectFullPolicy.isPolicyEligible) {
          controlledCorrectionRejectFullBlockedReason = rejectFullPolicy.ineligibleReason;
        } else {
          canControlledCorrectionToRejectFull = true;
        }

        const hasAnyTargetDecisionPermission =
          actor.permission.canApproveTickets ||
          actor.permission.canRejectDeviationOnly ||
          actor.permission.canRejectFullTicket;
        if (!hasAnyTargetDecisionPermission) {
          canControlledCorrection = false;
          correctionDisabledReason =
            "Vai trò hiện tại không có quyền thực hiện bất kỳ quyết định thay thế mục tiêu nào (Duyệt / Từ chối ngoại lệ / Từ chối toàn bộ).";
        }
      }
    }

    // 6. SC-21 (BD-SC21-01): Evaluate authoritative identity & RBAC/Data Scope for Related Late-in Ticket
    let relatedLateInTicketAccess: ManagerTicketEligibility["relatedLateInTicketAccess"] = null;
    const relatedRef =
      ticket.autoCancellationContext?.relatedLateInStatus === "LINKED"
        ? ticket.autoCancellationContext.relatedLateInTicket ?? null
        : null;
    if (relatedRef) {
      const targetTicket = this.getStoredTicketMutable(relatedRef.ticketId);
      const identityVerified = Boolean(
        targetTicket &&
          targetTicket.employee.employeeId === relatedRef.employeeId &&
          targetTicket.attendance.attendanceRecordId === relatedRef.attendanceRecordId &&
          targetTicket.attendance.shiftId === relatedRef.shiftId
      );
      if (!targetTicket || !identityVerified) {
        relatedLateInTicketAccess = {
          canViewRelatedTicket: false,
          relatedTicketId: relatedRef.ticketId,
          relatedTicketCode: relatedRef.ticketCode,
          relatedTicketStatus: null,
          identityVerified: false,
          blockedReason:
            "Không tìm thấy hoặc không khớp định danh bản ghi của Ticket đi trễ liên quan.",
        };
      } else {
        const targetInScope =
          actor.permission.canAccessManagerWorkspace &&
          actor.permission.canViewTickets &&
          isBranchInScope(targetTicket.employee.branchId, actor);
        relatedLateInTicketAccess = {
          canViewRelatedTicket: targetInScope,
          relatedTicketId: targetTicket.id,
          relatedTicketCode: targetTicket.ticketCode,
          relatedTicketStatus: targetInScope ? targetTicket.status : null,
          identityVerified: true,
          blockedReason: targetInScope
            ? null
            : "Ticket liên quan nằm ngoài phạm vi phân quyền dữ liệu hiện tại.",
        };
      }
    }

    return {
      canView: true,
      canApprove,
      approveDisabledReason,
      canRejectDeviationOnly,
      rejectDeviationDisabledReason,
      canRejectFullTicket,
      rejectFullDisabledReason,
      canSetupAndPostAudit,
      setupPostAuditDisabledReason,
      canControlledCorrection,
      correctionDisabledReason,
      rejectFullPolicyProvenance: rejectFullPolicy.provenance,
      canControlledCorrectionToApprove,
      controlledCorrectionApproveBlockedReason,
      canControlledCorrectionToRejectDeviation,
      controlledCorrectionRejectDeviationBlockedReason,
      canControlledCorrectionToRejectFull,
      controlledCorrectionRejectFullBlockedReason,
      isTerminal,
      isPeriodLocked,
      isOutOfScope: false,
      isSelfTicket,
      requiresOtSelection,
      requiresTravelComponentSelection,
      requiresMissingInRegularization,
      requiresMissingOutRegularization,
      requiresMissingBothRegularization,
      isActiveShiftBlocked,
      activeShiftBlockedReason,
      evidenceGateStatus: evidenceGate.status,
      canRegularizeMissingIn,
      missingInRegularizationBlockedReason:
        missingInRegularizationBlockedReason ??
        (isMissingCheckIn && !canRegularizeMissingIn ? approveDisabledReason : null),
      canRegularizeMissingOut,
      missingOutRegularizationBlockedReason:
        missingOutRegularizationBlockedReason ??
        (isMissingCheckOut && !canRegularizeMissingOut ? approveDisabledReason : null),
      canRegularizeMissingBoth,
      missingBothRegularizationBlockedReason:
        missingBothRegularizationBlockedReason ??
        (isMissingBoth && !canRegularizeMissingBoth ? approveDisabledReason : null),
      requiresSecurityApprovedTime,
      securityApprovedTimeDirection,
      canRegularizeSecurityAction,
      securityRegularizationBlockedReason:
        securityRegularizationBlockedReason ??
        (isSecurityTicket && !canRegularizeSecurityAction ? approveDisabledReason : null),
      securityActionAlreadySatisfiedByRawPunch,
      isAdhocPostAuditWorkflow,
      adhocStep1Ready,
      adhocStep2Ready,
      adhocStep2ZeroExceptions,
      adhocMissingContextBlocked,
      adhocMissingContextBlockedReason,
      adhocLifecycleBlocked,
      adhocLifecycleBlockedReason,
      adhocPolicyUnverifiedBlocked,
      adhocPolicyBlockedReason,
      adhocUnsubmittedItemBlocked,
      adhocUnsubmittedItemBlockedReason,
      adhocUnresolvedItemIds,
      adhocRequiresStep1FirstReason,
      relatedLateInTicketAccess,
    };
  }

  public listManagerTickets(
    req: ListManagerTicketsRequest,
    actor: ManagerDemoPersona
  ): ManagerAdapterResponse<ListManagerTicketsResult> {
    if (!actor.permission.canAccessManagerWorkspace || !actor.permission.canViewTickets) {
      return {
        ok: false,
        httpStatus: 403,
        errorCode: "FORBIDDEN_EMPLOYEE_ONLY",
        message: "Tài khoản hiện tại không có quyền truy cập App Quản lý — Duyệt Ticket.",
        isDemoSimulated: true,
      };
    }

    const scoped = this.getScopedTickets(actor);

    // Derive summary strictly from active scoped dataset (never hardcoded static counts!)
    const byStatus: Record<ManagerTicketStatus, number> = {
      PENDING: 0,
      APPROVED: 0,
      REJECTED: 0,
      CANCELLED: 0,
    };
    const byGroup: Record<TicketRequestGroup, number> = {
      ABNORMAL: 0,
      MISSING_PUNCH: 0,
      ADHOC: 0,
      TRAVEL: 0,
    };
    for (const t of scoped) {
      byStatus[t.status] += 1;
      byGroup[t.requestGroup] += 1;
    }

    const f = req.filters;
    const q = f.searchQuery.trim().toLowerCase();
    const ticketCodeQ = f.ticketCode.trim().toLowerCase();
    const empQ = f.employeeQuery.trim().toLowerCase();

    const filtered = scoped.filter((t) => {
      if (f.branchIds.length > 0 && !f.branchIds.includes(t.employee.branchId)) {
        return false;
      }
      if (f.payrollPeriodIds.length > 0 && !f.payrollPeriodIds.includes(t.attendance.payrollPeriodId)) {
        return false;
      }
      if (ticketCodeQ && !t.ticketCode.toLowerCase().includes(ticketCodeQ) && !t.id.toLowerCase().includes(ticketCodeQ)) {
        return false;
      }
      if (
        empQ &&
        !t.employee.employeeName.toLowerCase().includes(empQ) &&
        !t.employee.employeeCode.toLowerCase().includes(empQ)
      ) {
        return false;
      }
      if (q) {
        const hay = [
          t.ticketCode,
          t.id,
          t.scenarioCode,
          t.employee.employeeName,
          t.employee.employeeCode,
          t.employee.branchName,
          t.violationLabel,
          t.attendance.shiftName,
          t.attendance.shiftCode,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (f.requestGroups.length > 0 && !f.requestGroups.includes(t.requestGroup)) {
        return false;
      }
      if (f.statuses.length > 0 && !f.statuses.includes(t.status)) {
        return false;
      }
      if (f.violationTypes.length > 0 && !f.violationTypes.includes(t.violationType)) {
        return false;
      }
      if (f.reasonExists === "HAS_REASON" && !t.exceptionClaim.hasEmployeeReason) {
        return false;
      }
      if (f.reasonExists === "NO_REASON" && t.exceptionClaim.hasEmployeeReason) {
        return false;
      }
      const createdIsoDate = t.createdAt.slice(0, 10);
      if (f.createdDateFrom && createdIsoDate < f.createdDateFrom) {
        return false;
      }
      if (f.createdDateTo && createdIsoDate > f.createdDateTo) {
        return false;
      }
      return true;
    });

    // Sorting (Default: Pending first, newest first within status group)
    const sorted = [...filtered].sort((a, b) => {
      const timeA = Date.parse(a.createdAt);
      const timeB = Date.parse(b.createdAt);
      if (f.sortOrder === "PENDING_NEWEST") {
        const rankA = a.status === "PENDING" ? 0 : 1;
        const rankB = b.status === "PENDING" ? 0 : 1;
        if (rankA !== rankB) return rankA - rankB;
        return timeB - timeA;
      }
      if (f.sortOrder === "OLDEST") {
        return timeA - timeB;
      }
      return timeB - timeA;
    });

    const page = Math.max(1, req.page ?? 1);
    const pageSize = Math.max(1, req.pageSize ?? 10);
    const slice = sorted.slice(0, page * pageSize).map((t) => deepClone(t));

    const availableBranches = DEMO_BRANCHES.filter((b) =>
      actor.dataScope.allowedBranchIds.includes(b.id)
    ).map((b) => ({ id: b.id, name: b.name }));

    return {
      ok: true,
      httpStatus: 200,
      data: {
        items: slice,
        totalFilteredCount: sorted.length,
        totalScopedCount: scoped.length,
        page,
        pageSize,
        hasMore: slice.length < sorted.length,
        summary: {
          totalScoped: scoped.length,
          byStatus,
          byGroup,
        },
        availableBranches,
        availablePayrollPeriods: DEMO_PAYROLL_PERIODS.map((p) => ({ ...p })),
      },
      isDemoSimulated: true,
    };
  }

  public getManagerTicketDetail(
    ticketId: string,
    actor: ManagerDemoPersona
  ): ManagerAdapterResponse<{
    ticket: ManagerAttendanceTicket;
    eligibility: ManagerTicketEligibility;
  }> {
    if (!actor.permission.canAccessManagerWorkspace || !actor.permission.canViewTickets) {
      return {
        ok: false,
        httpStatus: 403,
        errorCode: "FORBIDDEN_EMPLOYEE_ONLY",
        message: "Tài khoản Nhân viên không có quyền truy cập chi tiết duyệt Ticket của Quản lý.",
        isDemoSimulated: true,
      };
    }

    const ticket = this.getStoredTicketMutable(ticketId);
    if (!ticket) {
      return {
        ok: false,
        httpStatus: 404,
        errorCode: "TICKET_NOT_FOUND",
        message: `Không tìm thấy Ticket "${ticketId}". Ticket có thể đã bị xóa hoặc đường dẫn không hợp lệ.`,
        isDemoSimulated: true,
      };
    }

    if (!isBranchInScope(ticket.employee.branchId, actor)) {
      return {
        ok: false,
        httpStatus: 403,
        errorCode: "OUT_OF_DATA_SCOPE",
        message: `Ticket thuộc chi nhánh ${ticket.employee.branchName}, nằm ngoài phạm vi phân quyền dữ liệu hiện tại (${actor.dataScope.scopeSummaryLabel}).`,
        isDemoSimulated: true,
      };
    }

    const cloned = deepClone(ticket);
    return {
      ok: true,
      httpStatus: 200,
      data: {
        ticket: cloned,
        eligibility: this.getManagerTicketEligibility(cloned, actor),
      },
      isDemoSimulated: true,
    };
  }

  public previewManagerTicketDecision(
    req: {
      ticketId: string;
      decisionCode: ManagerDecisionCode | "SETUP_AND_POST_AUDIT";
      otApproved?: boolean;
      approvedInDateTimeIso?: string;
      approvedOutDateTimeIso?: string;
      travelNormalDecision?: "APPROVED_CLAIMED" | "REJECTED_ZERO";
      travelIncidentDecision?: "APPROVED_CLAIMED" | "REJECTED_ZERO" | "NOT_APPLICABLE";
      evaluationTimeIso?: string | null;
      securityRequirementsSatisfied?: boolean | null;
      effectiveTimeWindowPermitsAction?: boolean | null;
      policyAllowsNormalAction?: boolean | null;
      isControlledCorrection?: boolean;
    },
    actor: ManagerDemoPersona
  ): ManagerAdapterResponse<DecisionImpactPreview> {
    const detail = this.getManagerTicketDetail(req.ticketId, actor);
    if (detail.ok === false) {
      return {
        ok: false,
        httpStatus: detail.httpStatus,
        errorCode: detail.errorCode,
        message: detail.message,
        latestTicket: detail.latestTicket,
        isDemoSimulated: true,
      };
    }
    const { ticket, eligibility } = detail.data;

    if (ticket.attendance.payrollPeriodStatus === "LOCKED") {
      return {
        ok: false,
        httpStatus: 423,
        errorCode: "PAYROLL_PERIOD_LOCKED",
        message: `Kỳ công (${ticket.attendance.payrollPeriodLabel}) đang ở trạng thái ĐÃ KHÓA. Không thể thao tác hoặc xem trước thay đổi quyết định.`,
        isDemoSimulated: true,
      };
    }

    if (req.isControlledCorrection) {
      const previewActorHasTargetPerm =
        req.decisionCode === "APPROVE"
          ? actor.permission.canApproveTickets
          : req.decisionCode === "REJECT_DEVIATION_ONLY"
          ? actor.permission.canRejectDeviationOnly
          : req.decisionCode === "REJECT_FULL_TICKET"
          ? actor.permission.canRejectFullTicket
          : actor.permission.canSetupPostAuditAdhoc;
      if (!actor.permission.canControlledCorrection || !previewActorHasTargetPerm) {
        return {
          ok: false,
          httpStatus: 403,
          errorCode: "UNAUTHORIZED_ACTION",
          message:
            eligibility.correctionDisabledReason ||
            "Tài khoản không đủ quyền thực hiện Điều chỉnh có kiểm soát sang quyết định mục tiêu này.",
          isDemoSimulated: true,
        };
      }
      if (ticket.employee.employeeId === actor.employeeId) {
        return {
          ok: false,
          httpStatus: 403,
          errorCode: "SELF_APPROVAL_PROHIBITED",
          message: "Không thể tự điều chỉnh Ticket của chính mình.",
          isDemoSimulated: true,
        };
      }
      if (ticket.status === "PENDING") {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            "Ticket đang ở trạng thái Chờ duyệt (PENDING); không áp dụng Hoàn tác / Điều chỉnh có kiểm soát.",
          isDemoSimulated: true,
        };
      }
      if (ticket.status === "CANCELLED") {
        return {
          ok: false,
          httpStatus: 409,
          errorCode: "TERMINAL_TICKET",
          message:
            "Ticket đã ở trạng thái Đã hủy (CANCELLED) chỉ đọc; không áp dụng Hoàn tác / Điều chỉnh có kiểm soát.",
          latestTicket: deepClone(ticket),
          isDemoSimulated: true,
        };
      }
      if (!eligibility.canControlledCorrection) {
        return {
          ok: false,
          httpStatus: 403,
          errorCode: "UNAUTHORIZED_ACTION",
          message:
            eligibility.correctionDisabledReason ||
            "Không đủ quyền hoặc điều kiện để xem trước Điều chỉnh có kiểm soát.",
          isDemoSimulated: true,
        };
      }
    }

    const controlledCorrectionContext: DecisionImpactPreview["controlledCorrectionContext"] =
      req.isControlledCorrection
        ? {
            isControlledCorrection: true,
            previousStatus: ticket.status,
            previousDecisionCode: ticket.currentDecision?.decisionCode ?? null,
            previousDecisionLabel:
              ticket.currentDecision?.decisionLabel || ticket.status,
          }
        : null;

    // R1.1.1.11.5 F04 & R1.1.1.12 FINAL-F02 / F04: Unified Travel Preview guards — consistent with Commit
    if (ticket.requestGroup === "TRAVEL" || Boolean(ticket.travel)) {
      if (!req.isControlledCorrection && ticket.status !== "PENDING") {
        return {
          ok: false,
          httpStatus: 409,
          errorCode: "TERMINAL_TICKET",
          message: "Ticket di chuyển đã ở trạng thái kết thúc, không thể xem trước quyết định mới.",
          latestTicket: deepClone(ticket),
          isDemoSimulated: true,
        };
      }
      if (ticket.employee.employeeId === actor.employeeId) {
        return {
          ok: false,
          httpStatus: 403,
          errorCode: "SELF_APPROVAL_PROHIBITED",
          message: "Không cho phép tự phê duyệt Ticket của chính mình theo quy định FRS.",
          isDemoSimulated: true,
        };
      }
      if (req.decisionCode === "REJECT_FULL_TICKET") {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            eligibility.rejectFullDisabledReason ||
            "Ticket chỉ di chuyển (Travel-only) không áp dụng Từ chối toàn bộ công ca. Vui lòng chọn quyết định từng thành phần hoặc Từ chối toàn bộ đề nghị di chuyển.",
          isDemoSimulated: true,
        };
      }
      if (req.decisionCode === "REJECT_DEVIATION_ONLY") {
        if (!eligibility.canRejectDeviationOnly) {
          return {
            ok: false,
            httpStatus: 403,
            errorCode: "UNAUTHORIZED_ACTION",
            message:
              eligibility.rejectDeviationDisabledReason ||
              "Không có quyền từ chối đề nghị di chuyển.",
            isDemoSimulated: true,
          };
        }
      }
      if (req.decisionCode === "APPROVE") {
        if (!actor.permission.canApproveTickets) {
          return {
            ok: false,
            httpStatus: 403,
            errorCode: "UNAUTHORIZED_ACTION",
            message: "Tài khoản quản lý hiện tại chỉ có quyền xem (Read-Only).",
            isDemoSimulated: true,
          };
        }
        const tr = ticket.travel;
        if (tr) {
          if (
            tr.boundaryMissingBlocked ||
            tr.derivedActualAbsenceMinutes === null ||
            !tr.actualCheckOutAtA ||
            !tr.actualCheckInAtB
          ) {
            return {
              ok: false,
              httpStatus: 422,
              errorCode: "VALIDATION_ERROR",
              message:
                tr.boundaryBlockedReason ||
                "Thiếu mốc chấm công thực tế tại chi nhánh đi hoặc chi nhánh đến. Chưa đủ điều kiện chốt thời gian di chuyển.",
              isDemoSimulated: true,
            };
          }
          if (
            tr.claimedNormalTravelMinutes < 0 ||
            tr.claimedIncidentExceptionMinutes < 0 ||
            tr.claimedNormalTravelMinutes + tr.claimedIncidentExceptionMinutes >
              tr.derivedActualAbsenceMinutes
          ) {
            return {
              ok: false,
              httpStatus: 422,
              errorCode: "VALIDATION_ERROR",
              message:
                "Tổng phút đề nghị vượt quá thời gian di chuyển thực tế hợp lệ giữa hai mốc chấm.",
              isDemoSimulated: true,
            };
          }
          if (
            req.travelNormalDecision !== "APPROVED_CLAIMED" &&
            req.travelNormalDecision !== "REJECTED_ZERO"
          ) {
            return {
              ok: false,
              httpStatus: 422,
              errorCode: "VALIDATION_ERROR",
              message:
                "Vui lòng chọn quyết định cho thành phần Di chuyển thông thường (Duyệt theo đề nghị hoặc Từ chối 0p) trước khi xem trước.",
              isDemoSimulated: true,
            };
          }
          if (
            tr.claimedIncidentExceptionMinutes > 0 &&
            req.travelIncidentDecision !== "APPROVED_CLAIMED" &&
            req.travelIncidentDecision !== "REJECTED_ZERO"
          ) {
            return {
              ok: false,
              httpStatus: 422,
              errorCode: "VALIDATION_ERROR",
              message:
                "Vui lòng chọn quyết định độc lập cho thành phần Ngoại lệ sự cố di chuyển (Duyệt theo đề nghị hoặc Từ chối 0p) trước khi xem trước.",
              isDemoSimulated: true,
            };
          }
          if (
            tr.claimedIncidentExceptionMinutes > 0 &&
            req.travelIncidentDecision === "APPROVED_CLAIMED"
          ) {
            const evGate = resolveEvidenceGateStatus(ticket);
            if (
              ticket.exceptionClaim.submissionMode !== "EVIDENCE_EXCEPTION" ||
              !evGate.isRegularizationEligible
            ) {
              return {
                ok: false,
                httpStatus: 422,
                errorCode: "VALIDATION_ERROR",
                message:
                  evGate.reason ||
                  "Thành phần Ngoại lệ sự cố di chuyển yêu cầu bằng chứng hợp lệ trước khi duyệt.",
                isDemoSimulated: true,
              };
            }
          }
        }
        if (
          req.isControlledCorrection
            ? !eligibility.canControlledCorrectionToApprove
            : !eligibility.canApprove
        ) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              (req.isControlledCorrection
                ? eligibility.controlledCorrectionApproveBlockedReason
                : eligibility.approveDisabledReason) ||
              "Ticket di chuyển không đủ điều kiện xét duyệt.",
            isDemoSimulated: true,
          };
        }
      }
    }

    const isMissingOutTicket =
      ticket.violationType === "MISSING_CHECK_OUT" ||
      ticket.violationType === "MISSING_CHECK_OUT_SYSTEM_CLOSED";

    if (
      (ticket.violationType === "MISSING_CHECK_IN" || isMissingOutTicket) &&
      ticket.status === "PENDING" &&
      ticket.attendance.shiftLifecycleState === "ACTIVE_SHIFT"
    ) {
      return {
        ok: false,
        httpStatus: 422,
        errorCode: isMissingOutTicket
          ? "ACTIVE_SHIFT_MISSING_CHECKOUT_NOT_APPROVABLE"
          : "ACTIVE_SHIFT_MISSING_CHECKIN_NOT_APPROVABLE",
        message: isMissingOutTicket
          ? "Ca làm việc đang diễn ra (chưa kết ca). Không thể duyệt hoặc từ chối Ticket Thiếu chấm ra khi ca chưa kết thúc."
          : "Ca làm việc đang diễn ra (chưa kết ca). Không thể duyệt hoặc từ chối Ticket Thiếu chấm vào khi ca chưa kết thúc.",
        isDemoSimulated: true,
      };
    }

    const rawIn =
      ticket.rawAttendanceFacts.rawInStatus === "RECORDED" &&
      ticket.rawAttendanceFacts.rawActualInTime
        ? ticket.rawAttendanceFacts.rawActualInTime
        : "Chưa ghi nhận (Thiếu chấm vào)";
    const rawOut =
      ticket.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
      ticket.rawAttendanceFacts.rawActualOutTime
        ? ticket.rawAttendanceFacts.rawActualOutTime
        : ticket.rawAttendanceFacts.systemClosedAt
        ? `Chưa ghi nhận (Hệ thống tự đóng lúc ${ticket.rawAttendanceFacts.systemClosedAt})`
        : "Chưa ghi nhận (Thiếu chấm ra)";

    const shiftLabel = `${ticket.attendance.shiftName} (${ticket.attendance.scheduledStart} - ${ticket.attendance.scheduledEnd} · ${ticket.attendance.workDate})`;

    if (req.decisionCode === "REJECT_FULL_TICKET") {
      if (ticket.employee.employeeId === actor.employeeId) {
        return {
          ok: false,
          httpStatus: 403,
          errorCode: "SELF_APPROVAL_PROHIBITED",
          message: "Không cho phép tự phê duyệt hoặc từ chối Ticket của chính mình theo quy định FRS.",
          isDemoSimulated: true,
        };
      }
      if (!actor.permission.canRejectFullTicket) {
        return {
          ok: false,
          httpStatus: 403,
          errorCode: "UNAUTHORIZED_ACTION",
          message: "Tài khoản quản lý hiện tại không có quyền xem trước hoặc thực hiện Từ chối toàn bộ công ca.",
          isDemoSimulated: true,
        };
      }
      // SC-22 policy & single Attendance Record scope guard on Preview
      if (!isSingleValidAttendanceRecordId(ticket.attendance.attendanceRecordId)) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            "Ticket không gắn với duy nhất 1 bản ghi chấm công nên không đủ điều kiện Từ chối toàn bộ công ca.",
          isDemoSimulated: true,
        };
      }
      const previewRfPolicy = resolveRejectFullPolicyState(ticket);
      if (!previewRfPolicy.isPolicyEligible) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            previewRfPolicy.ineligibleReason ||
            "Vi phạm đi trễ / về sớm thông thường không thuộc diện được phép Từ chối toàn bộ công ca.",
          isDemoSimulated: true,
        };
      }
      // F02 conservative fail-closed lifecycle guard (FR-AHO-06 / VAL-AHV-20)
      if (isAdhocTicketClassification(ticket)) {
        const lc = resolveAdhocLifecycleEligibility(ticket);
        if (!lc.isActionable) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "ADHOC_LIFECYCLE_ACTIVE",
            message:
              lc.reason ||
              "Ca đột xuất vẫn đang diễn ra. Vui lòng xử lý sau khi ca kết thúc.",
            isDemoSimulated: true,
          };
        }
      }
      // F01: Distinguish currentTicketId vs separate relatedTicketIds sharing attendanceRecordId.
      // Never include the currently processed ticket itself as a related ticket.
      const relatedByCode = new Map<string, RelatedTicketImpactSummary>();
      const candidatePool = [
        ...Array.from(this.tickets.values()),
        ...Array.from(this.sc22Fixtures.values()),
        ...Array.from(this.sc28Sc30Fixtures.values()),
      ];

      if (ticket.attendance.attendanceRecordId) {
        for (const other of candidatePool) {
          if (other.id === ticket.id || other.ticketCode === ticket.ticketCode) continue;
          if (other.travel) continue;
          if (other.attendance.attendanceRecordId !== ticket.attendance.attendanceRecordId) continue;

          const metaOverride = ticket.rejectFullImpactMeta?.relatedTicketDetails?.find(
            (m) => m.ticketCode === other.ticketCode || m.ticketId === other.id
          );

          let expectedImpact =
            metaOverride?.expectedImpact ||
            "Giữ nguyên Ticket và lịch sử xử lý (không thay đổi trạng thái dây chuyền).";
          if (!metaOverride && other.status === "APPROVED") {
            expectedImpact =
              "Giữ nguyên trạng thái Đã duyệt & lịch sử xử lý; quyền lợi tính công không còn hiệu lực khi ca chuyển sang Không tính công.";
          } else if (!metaOverride && other.status === "PENDING") {
            expectedImpact =
              "Giữ nguyên Ticket ở trạng thái Chờ duyệt & lịch sử; chặn các thao tác duyệt cộng công trên ca đã từ chối toàn bộ công.";
          }

          relatedByCode.set(other.ticketCode, {
            ticketId: other.id,
            ticketCode: other.ticketCode,
            status: other.status,
            relationship:
              metaOverride?.relationship ||
              `Cùng bản ghi chấm công ${ticket.attendance.attendanceRecordId} (${other.violationLabel})`,
            expectedImpact,
          });
        }
      }

      for (const metaRel of ticket.rejectFullImpactMeta?.relatedTicketDetails ?? []) {
        if (metaRel.ticketId === ticket.id || metaRel.ticketCode === ticket.ticketCode) continue;
        if (!relatedByCode.has(metaRel.ticketCode)) {
          relatedByCode.set(metaRel.ticketCode, metaRel);
        }
      }

      for (const metaCode of ticket.rejectFullImpactMeta?.relatedTicketsAffected ?? []) {
        if (metaCode === ticket.ticketCode || metaCode === ticket.id) continue;
        if (!relatedByCode.has(metaCode)) {
          relatedByCode.set(metaCode, {
            ticketId: metaCode,
            ticketCode: metaCode,
            status: "APPROVED",
            relationship: `Liên kết bản ghi chấm công ${ticket.attendance.attendanceRecordId ?? ""}`.trim(),
            expectedImpact:
              "Giữ nguyên trạng thái & lịch sử xử lý; quyền lợi tính công liên kết trên ca này sẽ không còn hiệu lực.",
          });
        }
      }

      const relatedTicketDetails = Array.from(relatedByCode.values());
      const relatedTicketIds = relatedTicketDetails.map((r) => r.ticketId);
      const relatedTicketsAffected = relatedTicketDetails.map((r) => r.ticketCode);

      // F02: Only genuinely approved adjustments may appear under suppressed adjustments.
      // Never place unapproved/pending employee claims or generic fallbacks here.
      const approvedAdjustmentSet = new Set<string>(
        ticket.rejectFullImpactMeta?.approvedAdjustmentsSuppressed ?? []
      );
      if (ticket.attendance.attendanceRecordId) {
        for (const other of candidatePool) {
          if (other.id === ticket.id || other.ticketCode === ticket.ticketCode) continue;
          if (other.travel) continue;
          if (
            other.attendance.attendanceRecordId === ticket.attendance.attendanceRecordId &&
            other.status === "APPROVED"
          ) {
            const alreadyRepresented = Array.from(approvedAdjustmentSet).some((entry) =>
              entry.includes(other.ticketCode)
            );
            if (!alreadyRepresented) {
              approvedAdjustmentSet.add(
                `${other.ticketCode}: ${other.currentDecision?.decisionLabel || other.violationLabel} (đã duyệt trước đó trên ${ticket.attendance.attendanceRecordId})`
              );
            }
          }
        }
      }
      const stagedAdjustmentSet = new Set<string>();
      let otRejectFullBreakdown: DecisionImpactPreview["otRejectFullBreakdown"] = null;
      if (ticket.violationType === "LATE_OUT_OT") {
        const otMetrics = resolveTicketOtMetrics(ticket);
        const regularLabel =
          ticket.attendance.currentPayableMinutes !== null
            ? `${formatDurationVietnamese(ticket.attendance.currentPayableMinutes)} (${ticket.attendance.currentPayableMinutes} phút công ca chuẩn)`
            : formatPayableDisplayLabel(ticket.attendance.currentPayableLabel);
        const hasApprovedOt =
          ticket.status === "APPROVED" &&
          ticket.deviation?.otApproved === true &&
          typeof otMetrics.recordedOtMinutes === "number" &&
          otMetrics.recordedOtMinutes > 0;
        const pendingOtText =
          ticket.status === "PENDING"
            ? otMetrics.eligibleOtMinutes !== null
              ? `${otMetrics.eligibleOtMinutes} phút OT đủ điều kiện (chờ duyệt · chưa tính vào công hiện tại)`
              : "Chưa xác định (chờ duyệt · chưa tính vào công hiện tại)"
            : "0 phút (Không còn OT chờ duyệt)";
        const approvedOtText = hasApprovedOt
          ? `${otMetrics.recordedOtMinutes} phút (bị vô hiệu khi áp dụng Không tính công ca)`
          : "0 phút (Chưa có OT đã duyệt)";

        if (hasApprovedOt) {
          approvedAdjustmentSet.add(
            `${ticket.ticketCode}: OT đã duyệt trước đó (${otMetrics.recordedOtMinutes} phút) trên ${ticket.attendance.attendanceRecordId ?? ""}`.trim()
          );
        }

        otRejectFullBreakdown = {
          regularShiftPayableDisplay: regularLabel,
          pendingEligibleOtDisplay: pendingOtText,
          approvedRecordedOtDisplay: approvedOtText,
          finalShiftPayableDisplay: "0 giờ (Không tính công ca · OT ghi nhận = 0 phút)",
        };
      } else if (isAdhocTicketClassification(ticket) && ticket.adhoc?.postHocEvaluation) {
        const ev = ticket.adhoc.postHocEvaluation;
        const isAlreadyApproved = ticket.status === "APPROVED";
        const committedOt =
          ticket.currentDecision?.effectiveRecordedOtMinutes ??
          ticket.currentDecision?.recordedOtMinutes ??
          ev.effectiveRecordedOtMinutes ??
          0;
        const committedAdj =
          ticket.currentDecision?.effectiveEvidenceAdjustmentMinutes ??
          ticket.currentDecision?.committedEvidenceAdjustmentMinutes ??
          ev.committedEvidenceAdjustmentMinutes ??
          0;
        const stagedOt = isAlreadyApproved ? 0 : ev.recordedOtMinutes ?? 0;
        const stagedAdj = isAlreadyApproved ? 0 : ev.stagedEvidenceAdjustmentMinutes ?? 0;
        const stagedOut = isAlreadyApproved ? null : ev.resolvedApprovedOutDisplay ?? null;

        if (isAlreadyApproved) {
          if (committedAdj > 0) {
            approvedAdjustmentSet.add(
              `${ticket.ticketCode}: Điều chỉnh ngoại lệ đã duyệt trước đó (+${committedAdj} phút) sẽ bị vô hiệu về 0 phút`
            );
          }
          if (committedOt > 0) {
            approvedAdjustmentSet.add(
              `${ticket.ticketCode}: OT đã duyệt trước đó (${committedOt} phút) sẽ bị vô hiệu về 0 phút`
            );
          }
          if (ticket.attendance.approvedOutTime) {
            approvedAdjustmentSet.add(
              `${ticket.ticketCode}: Giờ chấm ra đã hợp thức hóa (${ticket.attendance.approvedOutTime}) sẽ bị vô hiệu`
            );
          }
        } else {
          if (stagedAdj > 0) {
            stagedAdjustmentSet.add(
              `${ticket.ticketCode}: Điều chỉnh ngoại lệ đang chọn tạm tính (+${stagedAdj} phút · chờ duyệt chốt công) sẽ không có hiệu lực (về 0 phút)`
            );
          }
          if (stagedOt > 0) {
            stagedAdjustmentSet.add(
              `${ticket.ticketCode}: OT hậu kiểm đang chọn tạm tính (${stagedOt} phút · chờ duyệt chốt công) sẽ không có hiệu lực (về 0 phút)`
            );
          }
          if (stagedOut) {
            stagedAdjustmentSet.add(
              `${ticket.ticketCode}: Giờ ra hợp thức hóa đang chọn tạm tính (${stagedOut} · chờ duyệt chốt công) sẽ không được cam kết`
            );
          }
        }

        if (stagedOt > 0 || committedOt > 0 || (ev.eligibleOtMinutes ?? 0) > 0) {
          otRejectFullBreakdown = {
            regularShiftPayableDisplay:
              ev.candidatePayableIntervalMinutes !== null
                ? `${formatDurationVietnamese(ev.candidatePayableIntervalMinutes)} (${ev.candidatePayableIntervalMinutes} phút tạm tính)`
                : "Chưa xác định giờ công",
            pendingEligibleOtDisplay: `${ev.eligibleOtMinutes ?? 0} phút OT đủ điều kiện`,
            approvedRecordedOtDisplay: isAlreadyApproved
              ? committedOt > 0
                ? `${committedOt} phút OT đã duyệt trước đó (bị vô hiệu về 0 phút)`
                : "0 phút"
              : stagedOt > 0
              ? `${stagedOt} phút OT đang chọn tạm tính ở Bước 2 (sẽ không được cam kết · về 0 phút)`
              : "0 phút (Chưa chọn cộng OT)",
            finalShiftPayableDisplay: "0 giờ (Không tính công ca · OT có hiệu lực thuộc ca = 0 phút)",
          };
        }
      }
      let missingInRejectFullBreakdown: DecisionImpactPreview["missingInRejectFullBreakdown"] =
        null;
      let missingOutRejectFullBreakdown: DecisionImpactPreview["missingOutRejectFullBreakdown"] =
        null;
      let missingBothRejectFullBreakdown: DecisionImpactPreview["missingBothRejectFullBreakdown"] =
        null;
      let securityRejectFullBreakdown: DecisionImpactPreview["securityRejectFullBreakdown"] =
        null;
      const isMissingBothTicket = ticket.violationType === "MISSING_BOTH";
      const isSecurityTicket = Boolean(ticket.security);
      if (ticket.violationType === "MISSING_CHECK_IN") {
        missingInRejectFullBreakdown = {
          currentPayableDisplay:
            ticket.attendance.currentPayableMinutes === null
              ? "Chờ hợp thức hóa · Chưa xác định số giờ công (không phải 0 giờ đã tính)"
              : formatPayableDisplayLabel(ticket.attendance.currentPayableLabel),
          finalPayableDisplay: "0 giờ (Không tính công ca · NON_PAYABLE)",
          rawActualInDisplay:
            ticket.rawAttendanceFacts.rawInStatus === "RECORDED" &&
            ticket.rawAttendanceFacts.rawActualInTime
              ? ticket.rawAttendanceFacts.rawActualInTime
              : "Chưa ghi nhận",
          rawActualOutDisplay:
            ticket.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
            ticket.rawAttendanceFacts.rawActualOutTime
              ? ticket.rawAttendanceFacts.rawActualOutTime
              : "Chưa ghi nhận",
        };
      } else if (isMissingOutTicket) {
        missingOutRejectFullBreakdown = {
          currentPayableDisplay:
            ticket.attendance.currentPayableMinutes === null
              ? "Chờ hợp thức hóa · Chưa xác định số giờ công (không phải 0 giờ đã tính)"
              : formatPayableDisplayLabel(ticket.attendance.currentPayableLabel),
          finalPayableDisplay: "0 giờ (Không tính công ca · NON_PAYABLE)",
          rawActualInDisplay:
            ticket.rawAttendanceFacts.rawInStatus === "RECORDED" &&
            ticket.rawAttendanceFacts.rawActualInTime
              ? ticket.rawAttendanceFacts.rawActualInTime
              : "Chưa ghi nhận",
          rawActualOutDisplay:
            ticket.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
            ticket.rawAttendanceFacts.rawActualOutTime
              ? ticket.rawAttendanceFacts.rawActualOutTime
              : "Chưa ghi nhận",
        };
      } else if (isMissingBothTicket) {
        const isPendingUnregularized = ticket.attendance.currentPayableMinutes === null;
        missingBothRejectFullBreakdown = {
          currentPayableDisplay: isPendingUnregularized
            ? formatPayableDisplayLabel(ticket.attendance.currentPayableLabel)
            : "0 giờ — Chưa đủ điều kiện ghi nhận công",
          currentReasonDisplay: isPendingUnregularized
            ? "Thiếu cả hai mốc chấm công và chưa có giờ chấm vào & ra được duyệt"
            : "Thiếu cả hai mốc chấm công và chưa có giờ được duyệt",
          finalPayableDisplay: "0 giờ — Không tính công ca (NON_PAYABLE)",
          rawActualInDisplay:
            ticket.rawAttendanceFacts.rawInStatus === "RECORDED" &&
            ticket.rawAttendanceFacts.rawActualInTime
              ? ticket.rawAttendanceFacts.rawActualInTime
              : "Chưa ghi nhận",
          rawActualOutDisplay:
            ticket.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
            ticket.rawAttendanceFacts.rawActualOutTime
              ? ticket.rawAttendanceFacts.rawActualOutTime
              : "Chưa ghi nhận",
        };
      } else if (isSecurityTicket && ticket.security) {
        const sec = ticket.security;
        const shortViol = getSecurityViolationShortName(sec.violationType);
        const actionLabel = formatAttendanceActionLabel(sec.attendanceAction);
        const hasValidRaw = hasValidRawPunchForSecurityAction(ticket);
        const rawInShort =
          ticket.rawAttendanceFacts.rawInStatus === "RECORDED" &&
          ticket.rawAttendanceFacts.rawActualInTime
            ? ticket.rawAttendanceFacts.rawActualInTime
            : "Chưa ghi nhận";
        const rawOutShort =
          ticket.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
          ticket.rawAttendanceFacts.rawActualOutTime
            ? ticket.rawAttendanceFacts.rawActualOutTime
            : "Chưa ghi nhận";
        const isCheckOut = sec.attendanceAction === "CHECK_OUT";
        securityRejectFullBreakdown = {
          beforeAttendanceStateDisplay: hasValidRaw
            ? `Đã có giờ ${isCheckOut ? "chấm ra" : "chấm vào"} thực tế hợp lệ · Ticket bảo mật ${shortViol} đang chờ xử lý`
            : `Chấm công chưa hoàn tất · Chưa ghi nhận ${isCheckOut ? "Check-out" : "Check-in"} thực tế hợp lệ (bị chặn bảo mật ${shortViol}) và chưa có giờ ${isCheckOut ? "chấm ra" : "chấm vào"} được duyệt`,
          beforePayableStatusDisplay:
            ticket.attendance.currentPayableMinutes === null
              ? "Chưa xác định giờ công (Chờ xử lý bảo mật — chưa chốt Không tính công ca)"
              : formatPayableDisplayLabel(ticket.attendance.currentPayableLabel),
          afterPayableDispositionDisplay: "0 giờ — Không tính công ca (NON_PAYABLE)",
          rawActualPreservationDisplay: `Check-in thực tế: ${rawInShort} · Check-out thực tế: ${rawOutShort} (bảo toàn chỉ đọc)`,
          securityIncidentPreservationDisplay: `Bản ghi sự cố bảo mật ${formatSecurityViolationTypeLabel(sec.violationType)} (${actionLabel}) và lịch sử Ticket được bảo toàn.`,
        };
      }

      const approvedAdjustmentsSuppressed = Array.from(approvedAdjustmentSet);
      const stagedAdjustmentsNotCommitted = Array.from(stagedAdjustmentSet);

      return {
        ok: true,
        httpStatus: 200,
        data: {
          ticketId: ticket.id,
          currentTicketId: ticket.id,
          ticketCode: ticket.ticketCode,
          decisionCode: "REJECT_FULL_TICKET",
          employeeName: ticket.employee.employeeName,
          employeeCode: ticket.employee.employeeCode,
          relatedShiftLabel: shiftLabel,
          attendanceRecordId: ticket.attendance.attendanceRecordId,
          rawActualIn: rawIn,
          rawActualOut: rawOut,
          currentPayableLabel: ticket.attendance.currentPayableLabel,
          resultingPayableSummary:
            ticket.violationType === "LATE_OUT_OT"
              ? "Final Shift Payable = 0 giờ (Không tính công ca · Đóng góp OT = 0 phút)"
              : isAdhocTicketClassification(ticket)
              ? ticket.adhoc?.adhocSubtype === "STANDARD_OVERLAP" &&
                ticket.adhoc.referenceStandardShift
                ? `Chỉ áp dụng cho ca đột xuất này (0 giờ — Không tính công ca · Điều chỉnh công & OT hiệu lực = 0 phút). ${ticket.adhoc.referenceStandardShift.shiftName} (${ticket.adhoc.referenceStandardShift.scheduledStart}–${ticket.adhoc.referenceStandardShift.scheduledEnd}) được giữ nguyên độc lập.`
                : "Giờ công cuối cùng = 0 giờ — Không tính công ca (Điều chỉnh công có hiệu lực = 0 phút · OT có hiệu lực thuộc ca = 0 phút)"
              : ticket.violationType === "MISSING_CHECK_IN"
              ? "Final Shift Payable = 0 giờ (Không tính công ca · NON_PAYABLE · Giờ chấm ra thực tế vẫn được giữ nguyên)"
              : isMissingOutTicket
              ? "Final Shift Payable = 0 giờ (Không tính công ca · NON_PAYABLE · Giờ chấm vào thực tế vẫn được giữ nguyên)"
              : isMissingBothTicket
              ? "Final Shift Payable = 0 giờ (Từ chối toàn bộ công ca · NON_PAYABLE — Chốt không tính công ca; phân biệt với trạng thái hiện tại chưa đủ điều kiện ghi nhận công)"
              : isSecurityTicket
              ? "Final Shift Payable = 0 giờ (Không tính công ca · NON_PAYABLE — Chốt không tính công ca cho bản ghi chấm công liên quan; dữ liệu chấm công thực tế và bản ghi sự cố bảo mật vẫn được bảo toàn)"
              : "Final Shift Payable = 0 giờ (Không tính công ca này)",
          finalShiftPayableZero: true,
          relatedTicketIds,
          relatedTicketDetails,
          relatedTicketsAffected,
          approvedAdjustmentsSuppressed,
          stagedAdjustmentsNotCommitted,
          independentTravelSegments:
            ticket.rejectFullImpactMeta?.independentTravelSegments || [],
          otRejectFullBreakdown,
          missingInRejectFullBreakdown,
          missingOutRejectFullBreakdown,
          missingBothRejectFullBreakdown,
          securityRejectFullBreakdown,
          warningMessage: isMissingBothTicket
            ? "Ca này hiện có 0 giờ do thiếu cả hai mốc chấm công và chưa được hợp thức hóa. Nếu chọn Từ chối toàn bộ công ca, hệ thống sẽ chốt ca này là Không tính công ca (0 giờ) và bảo toàn dữ liệu thực tế cùng lịch sử Ticket."
            : isSecurityTicket && ticket.security
            ? `Ca này hiện ở trạng thái chờ xử lý bảo mật ${getSecurityViolationShortName(ticket.security.violationType)} (chưa ghi nhận ${ticket.security.attendanceAction === "CHECK_OUT" ? "Check-Out" : "Check-In"} hợp lệ, chưa chốt công). Nếu chọn Từ chối toàn bộ công ca, hệ thống sẽ chốt toàn bộ bản ghi chấm công ${ticket.attendance.attendanceRecordId ?? ""} là Không tính công ca (0 giờ · NON_PAYABLE). Dữ liệu chấm công thực tế, bản ghi sự cố bảo mật và lịch sử Ticket vẫn được bảo toàn.`
            : isAdhocTicketClassification(ticket) &&
              ticket.adhoc?.adhocSubtype === "STANDARD_OVERLAP" &&
              ticket.adhoc.referenceStandardShift
            ? `Quyết định này chỉ áp dụng cho ca đột xuất này (giờ công cuối cùng = 0 giờ, không cam kết giờ ra hợp thức hóa, điều chỉnh ngoại lệ hay OT từ phiếu này). ${ticket.adhoc.referenceStandardShift.shiftName} (${ticket.adhoc.referenceStandardShift.scheduledStart}–${ticket.adhoc.referenceStandardShift.scheduledEnd}) được giữ nguyên độc lập, không bị hủy/hoàn tác và ca đột xuất đã đóng vận hành không bị mở lại.`
            : isAdhocTicketClassification(ticket) &&
              (stagedAdjustmentsNotCommitted.length > 0 || approvedAdjustmentsSuppressed.length > 0)
            ? "Từ chối toàn bộ công ca sẽ đưa giờ công cuối cùng của ca về 0 giờ và không cam kết bất kỳ khoản điều chỉnh ngoại lệ hoặc OT nào từ phiếu này. Dữ liệu chấm công thực tế và lịch sử xử lý vẫn được bảo toàn."
            : "Từ chối toàn bộ công ca sẽ khiến giờ công được tính của ca này bằng 0. Dữ liệu chấm công thực tế vẫn được bảo toàn.",
          requiresMandatoryReason: true,
          controlledCorrectionContext,
        },
        isDemoSimulated: true,
      };
    }

    if (req.decisionCode === "REJECT_DEVIATION_ONLY") {
      if (isAdhocTicketClassification(ticket)) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            "Phiếu Ca đột xuất không hỗ trợ Từ chối yêu cầu ghi nhận ca bổ sung (REJECT_DEVIATION_ONLY). Vui lòng xử lý từ chối ngoại lệ ở từng hạng mục Bước 2 hoặc chọn Từ chối toàn bộ công ca.",
          isDemoSimulated: true,
        };
      }
      const isReasonOnly = ticket.exceptionClaim.submissionMode === "REASON_ONLY";
      const isLateOutOt = ticket.violationType === "LATE_OUT_OT";
      const isMissingCheckIn = ticket.violationType === "MISSING_CHECK_IN";
      const isMissingBothTicket = ticket.violationType === "MISSING_BOTH";
      const isSecurityTicket = Boolean(ticket.security);
      const isMultiItemDeviation = ticket.items.length > 1 && !ticket.travel;
      const affectedItemLabels = isMultiItemDeviation
        ? ticket.items.map((it) => formatCompactItemScopeTitle(it.title))
        : undefined;
      const otMetrics = isLateOutOt ? resolveTicketOtMetrics(ticket) : null;
      const rawInShort =
        ticket.rawAttendanceFacts.rawInStatus === "RECORDED" &&
        ticket.rawAttendanceFacts.rawActualInTime
          ? ticket.rawAttendanceFacts.rawActualInTime
          : "Chưa ghi nhận";
      const rawOutShort =
        ticket.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
        ticket.rawAttendanceFacts.rawActualOutTime
          ? ticket.rawAttendanceFacts.rawActualOutTime
          : "Chưa ghi nhận";

      let securityRejectDeviationPreview: DecisionImpactPreview["securityRejectDeviationPreview"] =
        null;
      let securityRejectDeviationSummary: string | null = null;
      if (isSecurityTicket && ticket.security) {
        const sec = ticket.security;
        const shortViol = getSecurityViolationShortName(sec.violationType);
        const isCheckOut = sec.attendanceAction === "CHECK_OUT";
        const actionEn = isCheckOut ? "Check-Out" : "Check-In";
        const hasValidRaw = hasValidRawPunchForSecurityAction(ticket);
        const existingRaw = isCheckOut
          ? ticket.rawAttendanceFacts.rawActualOutTime
          : ticket.rawAttendanceFacts.rawActualInTime;
        const rejectDevNextAction = resolveSecurityNextActionGuidance({
          ticket,
          decisionCode: "REJECT_DEVIATION_ONLY",
          evaluationTimeIso: req.evaluationTimeIso,
          securityRequirementsSatisfied: req.securityRequirementsSatisfied,
          effectiveTimeWindowPermitsAction: req.effectiveTimeWindowPermitsAction,
          policyAllowsNormalAction: req.policyAllowsNormalAction,
        });
        securityRejectDeviationSummary = `Không chấp nhận yêu cầu hợp thức hóa lần ${actionEn} bị chặn do ${shortViol}. Không tạo Approved ${actionEn} từ Ticket này. Dữ liệu chấm công hợp lệ đã được ghi nhận trước hoặc sau sự kiện, nếu có, vẫn được bảo toàn.`;
        securityRejectDeviationPreview = {
          violationType: sec.violationType,
          violationTypeLabel: formatSecurityViolationTypeLabel(sec.violationType),
          attendanceAction: sec.attendanceAction,
          attendanceActionLabel: formatAttendanceActionLabel(sec.attendanceAction),
          gpsDistanceMeters: sec.gpsDistanceMeters ?? null,
          allowedRadiusMeters: sec.allowedRadiusMeters ?? null,
          expectedBssid: sec.expectedBssid ?? null,
          detectedBssid: sec.detectedBssid ?? null,
          approvedTimeOutcome: `Không tạo Approved ${actionEn} từ Ticket này.`,
          rawActualOutcome: hasValidRaw && existingRaw
            ? `Giờ ${isCheckOut ? "chấm ra" : "chấm vào"} thực tế hợp lệ (${existingRaw}) đã ghi nhận vẫn được bảo toàn nguyên vẹn.`
            : `Dữ liệu chấm công thực tế hiện tại (${rawInShort} / ${rawOutShort}) không thay đổi; dữ liệu chấm công hợp lệ ghi nhận trước hoặc sau sự kiện, nếu có, vẫn được bảo toàn.`,
          securityChecksOutcome: `Kiểm tra bảo mật ${shortViol}, Wi-Fi/MAC, Thiết bị và khung giờ chấm công vẫn tiếp tục áp dụng bình thường. Không tự động áp dụng Không tính công ca (NON_PAYABLE).`,
          nextActionGuidance: rejectDevNextAction.guidance,
        };
      }

      const adhocEvPreview = isAdhocTicketClassification(ticket)
        ? ticket.adhoc?.postHocEvaluation
        : null;
      const adhocStagedAdj = adhocEvPreview?.stagedEvidenceAdjustmentMinutes ?? 0;
      const adhocStagedOt = adhocEvPreview?.recordedOtMinutes ?? 0;
      const adhocStagedOut = adhocEvPreview?.resolvedApprovedOutDisplay ?? null;
      const adhocSuppressedNotes: string[] = [];
      if (adhocStagedAdj > 0) {
        adhocSuppressedNotes.push(
          `điều chỉnh công ngoại lệ tạm tính (+${adhocStagedAdj} phút) sẽ không còn hiệu lực (0 phút)`
        );
      }
      if (adhocStagedOt > 0) {
        adhocSuppressedNotes.push(
          `OT tạm tính (${adhocStagedOt} phút) sẽ không còn hiệu lực (0 phút)`
        );
      }
      if (adhocStagedOut) {
        adhocSuppressedNotes.push(
          `giờ ra hợp thức hóa tạm tính (${adhocStagedOut}) sẽ không được cam kết`
        );
      }
      const adhocRejectDevSummary = `Yêu cầu ghi nhận ca bổ sung đã bị từ chối. Không cam kết OT hoặc điều chỉnh công ngoại lệ từ phiếu này${
        adhocSuppressedNotes.length > 0 ? ` (${adhocSuppressedNotes.join("; ")})` : ""
      }; dữ liệu chấm công thực tế được bảo toàn và không tự động áp dụng Không tính công ca.`;

      const travelRejectPreview: DecisionImpactPreview["travelPreview"] = ticket.travel
        ? {
            normalDecision: "REJECTED_ZERO",
            incidentDecision:
              ticket.travel.claimedIncidentExceptionMinutes > 0
                ? "REJECTED_ZERO"
                : "NOT_APPLICABLE",
            claimedNormalMinutes: ticket.travel.claimedNormalTravelMinutes,
            claimedIncidentMinutes: ticket.travel.claimedIncidentExceptionMinutes,
            totalRequestedMinutes: ticket.travel.totalRequestedMinutes,
            unclaimedMinutes: ticket.travel.unclaimedMinutes,
            approvedNormalMinutes: 0,
            approvedIncidentMinutes: 0,
            totalApprovedMinutes: 0,
            costCenterBranchName: ticket.travel.costCenterBranchName,
            segmentDirection: ticket.travel.segmentDirection,
            sourceBranchName: ticket.travel.sourceBranchName,
            destinationBranchName: ticket.travel.destinationBranchName,
            sourceShiftName: ticket.travel.sourceShiftName,
            destinationShiftName: ticket.travel.destinationShiftName,
            actualCheckOutAtA: ticket.travel.actualCheckOutAtA,
            actualCheckInAtB: ticket.travel.actualCheckInAtB,
            derivedActualAbsenceMinutes: ticket.travel.derivedActualAbsenceMinutes,
            expectedTerminalStatus: "REJECTED",
            allComponentsRejected: true,
            previewDecisionSignature: buildTravelPreviewDecisionSignature({
              version: ticket.version,
              decisionCode: "REJECT_DEVIATION_ONLY",
              normalDecision: "REJECTED_ZERO",
              incidentDecision:
                ticket.travel.claimedIncidentExceptionMinutes > 0
                  ? "REJECTED_ZERO"
                  : "NOT_APPLICABLE",
            }),
          }
        : null;

      return {
        ok: true,
        httpStatus: 200,
        data: {
          ticketId: ticket.id,
          currentTicketId: ticket.id,
          ticketCode: ticket.ticketCode,
          decisionCode: "REJECT_DEVIATION_ONLY",
          employeeName: ticket.employee.employeeName,
          employeeCode: ticket.employee.employeeCode,
          relatedShiftLabel: shiftLabel,
          attendanceRecordId: ticket.attendance.attendanceRecordId,
          rawActualIn: rawIn,
          rawActualOut: rawOut,
          currentPayableLabel: ticket.attendance.currentPayableLabel,
          resultingPayableSummary: ticket.travel
            ? `Từ chối toàn bộ đề nghị di chuyển (Đề nghị: ${ticket.travel.totalRequestedMinutes} phút → Được ghi nhận: 0 phút). Ticket sau xác nhận: Đã từ chối. Giờ chấm công thực tế và công ca tại ${ticket.travel.sourceBranchName} và ${ticket.travel.destinationBranchName} vẫn được bảo toàn.`
            : isAdhocTicketClassification(ticket)
            ? adhocRejectDevSummary
            : securityRejectDeviationSummary
            ? securityRejectDeviationSummary
            : isMissingCheckIn
            ? `Không chấp nhận yêu cầu bổ sung giờ chấm vào. Giờ chấm ra thực tế ${rawOutShort} vẫn được giữ nguyên. Công ca tiếp tục được xử lý theo trạng thái thiếu dữ liệu và chính sách hiện hành.`
            : isMissingOutTicket
            ? `Không chấp nhận yêu cầu bổ sung giờ chấm ra. Giờ chấm vào thực tế ${rawInShort} vẫn được bảo toàn. Công ca tiếp tục được xử lý theo trạng thái thiếu dữ liệu và chính sách hiện hành.`
            : isMissingBothTicket
            ? ticket.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION"
              ? "Không chấp nhận yêu cầu hợp thức hóa chấm vào & ra. Thiếu cả hai mốc chấm công và chưa có giờ vào/ra được duyệt; không tự động áp dụng Không tính công ca (NON_PAYABLE). Dữ liệu chấm công thực tế và lịch sử Ticket vẫn được bảo toàn."
              : "Không chấp nhận giải trình của nhân viên. Do thiếu cả giờ chấm vào và chấm ra, ca không phát sinh công khi chưa được hợp thức hóa hợp lệ. Dữ liệu chấm công và lịch sử Ticket vẫn được bảo toàn."
            : isLateOutOt
            ? "Không ghi nhận thời gian làm thêm của Ticket này. Giờ chấm công thực tế và phần công ca hợp lệ vẫn được bảo toàn."
            : isReasonOnly
            ? "Từ chối nội dung giải trình của nhân viên; giữ nguyên giờ công thực tế hợp lệ và áp dụng chính sách xử lý vi phạm hiện hành nếu có (không xóa điều chỉnh cộng công vì không có đề nghị cộng công)."
            : isMultiItemDeviation
            ? "Không chấp nhận phần ngoại lệ được đề nghị cho các hạng mục thuộc Ticket này. Giờ chấm công thực tế hợp lệ vẫn được giữ nguyên."
            : "Từ chối phần ngoại lệ / sai lệch đề nghị; giữ nguyên giờ công thực tế hợp lệ (Raw Actual) và áp dụng chính sách phạt hiện hành nếu có.",
          finalShiftPayableZero: false,
          relatedTicketIds: [],
          relatedTicketDetails: [],
          relatedTicketsAffected: [],
          approvedAdjustmentsSuppressed:
            Boolean(ticket.travel) ||
            isReasonOnly ||
            isMultiItemDeviation ||
            isLateOutOt ||
            isMissingCheckIn ||
            isMissingOutTicket ||
            isMissingBothTicket ||
            isSecurityTicket ||
            isAdhocTicketClassification(ticket)
              ? []
              : ["Không duyệt điều chỉnh ngoại lệ của Ticket này"],
          independentTravelSegments: [],
          affectedItemLabels,
          travelPreview: travelRejectPreview,
          otPreview:
            isLateOutOt && otMetrics
              ? {
                  otMinutes: otMetrics.eligibleOtMinutes,
                  lateOutMinutes: otMetrics.lateOutMinutes,
                  lateOutThresholdMinutes: otMetrics.lateOutThresholdMinutes,
                  eligibleOtMinutes: otMetrics.eligibleOtMinutes,
                  expectedRecordedOtMinutes: 0,
                  otApproved: false,
                  scheduledEndDisplay: otMetrics.scheduledEndDisplay,
                  rawActualOutDisplay: otMetrics.rawActualOutDisplay,
                  otPolicySource: otMetrics.otPolicySource,
                  evidenceFileNames: ticket.exceptionClaim.attachments.map((a) => a.fileName),
                }
              : null,
          securityRejectDeviationPreview,
          warningMessage: null,
          requiresMandatoryReason: Boolean(req.isControlledCorrection),
          controlledCorrectionContext,
        },
        isDemoSimulated: true,
      };
    }

    if (req.decisionCode === "SETUP_AND_POST_AUDIT" && isAdhocTicketClassification(ticket)) {
      return {
        ok: false,
        httpStatus: 422,
        errorCode: "VALIDATION_ERROR",
        message:
          "Ca đột xuất sử dụng quy trình 2 bước (Bước 1: Thiết lập giờ công chuẩn → Bước 2: Xử lý ngoại lệ & Duyệt chốt công). Không hỗ trợ duyệt tắt một bước.",
        isDemoSimulated: true,
      };
    }

    // APPROVE or SETUP_AND_POST_AUDIT
    const reasonOnlyImpactNotice =
      ticket.exceptionClaim.submissionMode === "REASON_ONLY"
        ? ticket.violationType === "LATE_IN"
          ? "Duyệt nội dung giải trình đi trễ. Giờ chấm công thực tế được giữ nguyên. Việc duyệt giải trình không tự động cộng thêm giờ công hoặc miễn xử lý vi phạm theo chính sách hiện hành."
          : "Duyệt nội dung giải trình. Giờ chấm công thực tế được giữ nguyên. Việc duyệt giải trình không tự động cộng thêm giờ công hoặc miễn xử lý vi phạm theo chính sách hiện hành."
        : null;

    let travelPreview: DecisionImpactPreview["travelPreview"] = null;
    let resultingPayableSummary =
      ticket.exceptionClaim.submissionMode === "REASON_ONLY"
        ? reasonOnlyImpactNotice!
        : "Phê duyệt ngoại lệ theo bằng chứng hợp lệ. Giờ chấm công thực tế được giữ nguyên; giờ công cuối cùng do hệ thống tính công tổng hợp.";

    const currentPayableDisplay = formatPayableDisplayLabel(
      ticket.attendance.currentPayableLabel
    );
    const rawActualElapsed = computeRawActualElapsed({
      rawActualInTime: ticket.rawAttendanceFacts.rawActualInTime,
      rawActualOutTime: ticket.rawAttendanceFacts.rawActualOutTime,
      rawInStatus: ticket.rawAttendanceFacts.rawInStatus,
      rawOutStatus: ticket.rawAttendanceFacts.rawOutStatus,
      isTravelTicket: Boolean(ticket.travel),
    });

    const hasBothRawPunches =
      ticket.rawAttendanceFacts.rawInStatus === "RECORDED" &&
      Boolean(ticket.rawAttendanceFacts.rawActualInTime) &&
      ticket.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
      Boolean(ticket.rawAttendanceFacts.rawActualOutTime);

    const rawActualPreservationNotice = hasBothRawPunches
      ? `Giờ chấm công thực tế (${ticket.rawAttendanceFacts.rawActualInTime} – ${ticket.rawAttendanceFacts.rawActualOutTime}) luôn được giữ nguyên, không bị ghi đè khi duyệt.`
      : "Dữ liệu chấm công thực tế luôn được giữ nguyên chỉ đọc, không bị ghi đè khi duyệt.";

    const cleanClaimSummary = ticket.exceptionClaim.claimedAdjustmentSummary
      ? ticket.exceptionClaim.claimedAdjustmentSummary
          .replace(/\s*\(REASON_ONLY\)/g, "")
          .replace(/\s*\(Evidence Exception[^)]*\)/gi, "")
          .replace(/\s*\(không ghi đè Raw Actual\)/gi, "")
          .replace(/Raw Actual Out/gi, "giờ ra thực tế")
          .replace(/Raw Actual/gi, "giờ chấm công thực tế")
          .replace(/systemClosedAt/gi, "mốc tự đóng")
          .trim()
      : null;

    const hasExplicitMultiItemModes =
      !ticket.travel &&
      ticket.items.length > 1 &&
      ticket.items.some((it) => Boolean(it.submissionMode));

    const itemImpacts: ApprovalItemImpact[] | undefined = hasExplicitMultiItemModes
      ? ticket.items.map((it, idx) => {
          const mode = it.submissionMode ?? ticket.exceptionClaim.submissionMode;
          const linkedAttachments = getAttachmentsForTicketItem(
            it,
            ticket.exceptionClaim.attachments
          );
          const modeLabel =
            formatItemSubmissionModeLabel(
              { ...it, submissionMode: mode },
              ticket.exceptionClaim.attachments
            ) || (mode === "REASON_ONLY" ? "Chỉ giải trình" : "Có bằng chứng");

          if (mode === "REASON_ONLY") {
            return {
              itemId: it.itemId,
              itemIndex: idx + 1,
              title: formatCompactItemScopeTitle(it.title),
              deviationMinutes: it.deviationMinutes ?? null,
              submissionMode: "REASON_ONLY",
              modeDisplayLabel: modeLabel,
              evidenceFileNames: [],
              evidenceAssociationProvenance: "NOT_APPLICABLE",
              requestedAdjustmentDisplay: "Không đề nghị cộng công ngoại lệ",
              eligibleAdjustmentDisplay: "0 phút (Không tự động cộng công)",
              expectedAdjustmentMinutes: 0,
              outcomeNotice:
                "Duyệt ghi nhận giải trình. Không tự động điều chỉnh giờ công; giữ nguyên giờ chấm công thực tế và vẫn áp dụng chính sách vi phạm hiện hành (nếu có).",
            };
          }

          return {
            itemId: it.itemId,
            itemIndex: idx + 1,
            title: formatCompactItemScopeTitle(it.title),
            deviationMinutes: it.deviationMinutes ?? null,
            submissionMode: "EVIDENCE_EXCEPTION",
            modeDisplayLabel: modeLabel,
            evidenceFileNames: linkedAttachments.map((a) => a.fileName),
            evidenceAssociationProvenance:
              linkedAttachments.length > 0
                ? it.evidenceAssociationProvenance ?? "DEMO_FIXTURE_MAPPED"
                : "UNVERIFIED",
            requestedAdjustmentDisplay:
              it.claimedAdjustmentSummary ||
              (it.deviationMinutes
                ? `Đề nghị xét ngoại lệ ${it.deviationMinutes} phút`
                : "Đề nghị xét ngoại lệ kèm bằng chứng"),
            eligibleAdjustmentDisplay: "Chưa có kết quả điều chỉnh công từ hệ thống.",
            expectedAdjustmentMinutes: null,
            outcomeNotice:
              "Yêu cầu bằng chứng và đề nghị hợp lệ theo kết quả tính công từ hệ thống; không tự động cộng toàn bộ thời gian sai lệch.",
          };
        })
      : undefined;

    let approvalImpact: ApprovalImpactBreakdown =
      ticket.exceptionClaim.submissionMode === "REASON_ONLY"
        ? {
            currentPayableMinutes: ticket.attendance.currentPayableMinutes,
            currentPayableDisplay,
            rawActualElapsedDisplay: rawActualElapsed?.label ?? null,
            claimedExceptionLabel:
              cleanClaimSummary || "Chỉ gửi giải trình (không đề nghị cộng công ngoại lệ).",
            expectedAdjustmentMinutes: 0,
            expectedAdjustmentDisplay: "0 phút (Chỉ giải trình, không cộng công ngoại lệ)",
            projectedPayableMinutes: ticket.attendance.currentPayableMinutes,
            projectedPayableDisplay:
              ticket.attendance.currentPayableMinutes !== null
                ? `${currentPayableDisplay} (Không đổi)`
                : "Giữ nguyên theo trạng thái hiện tại",
            rawActualPreservationNotice,
            reasonOnlyImpactNotice,
            calculationProvenance: "DEMO_COMPONENT_RULE",
            provenanceNote:
              "Bản xem trước mô phỏng · Kết quả bảng công cuối cùng do hệ thống tính công xác nhận.",
            missingContractCode: null,
          }
        : itemImpacts
        ? {
            currentPayableMinutes: ticket.attendance.currentPayableMinutes,
            currentPayableDisplay,
            rawActualElapsedDisplay: rawActualElapsed?.label ?? null,
            claimedExceptionLabel:
              cleanClaimSummary ||
              "Ticket kết hợp nhiều hạng mục với hình thức xét duyệt riêng.",
            expectedAdjustmentMinutes: null,
            expectedAdjustmentDisplay: "Chưa có kết quả điều chỉnh công từ hệ thống.",
            projectedPayableMinutes: null,
            projectedPayableDisplay: "Chưa có kết quả điều chỉnh công từ hệ thống.",
            rawActualPreservationNotice,
            itemImpacts,
            decisionScopeNote:
              "Quyết định duyệt áp dụng ở cấp Ticket cho toàn bộ hạng mục trong Ticket này; mỗi hạng mục vẫn tuân theo bằng chứng và quy tắc tính công riêng.",
            calculationProvenance: "UNAVAILABLE_CONTRACT_PENDING",
            provenanceNote:
              "Chế độ mô phỏng · Chưa có kết quả điều chỉnh công từ hệ thống tính công, nên chưa cộng phút ngoại lệ hay xác định giờ công cuối cùng sau duyệt.",
            missingContractCode: "CONTRACT_PENDING_PAYABLE_PREVIEW",
          }
        : {
            currentPayableMinutes: ticket.attendance.currentPayableMinutes,
            currentPayableDisplay,
            rawActualElapsedDisplay: rawActualElapsed?.label ?? null,
            claimedExceptionLabel:
              cleanClaimSummary || "Đề nghị xét ngoại lệ chấm công kèm bằng chứng đính kèm.",
            expectedAdjustmentMinutes: null,
            expectedAdjustmentDisplay: "Chưa có dữ liệu từ hệ thống tính công",
            projectedPayableMinutes: null,
            projectedPayableDisplay: "Chưa xác định (chờ hệ thống tính công tổng hợp)",
            rawActualPreservationNotice,
            calculationProvenance: "UNAVAILABLE_CONTRACT_PENDING",
            provenanceNote:
              "Chế độ mô phỏng · Chưa kết nối API tính công dự kiến từ hệ thống, nên chưa xác định số phút điều chỉnh và giờ công cuối cùng sau duyệt.",
            missingContractCode: "CONTRACT_PENDING_PAYABLE_PREVIEW",
          };

    if (req.decisionCode === "SETUP_AND_POST_AUDIT") {
      resultingPayableSummary =
        "Xác nhận Thiết lập ca đột xuất & Qua bước hậu kiểm. Giờ chấm công thực tế vẫn giữ nguyên chỉ đọc.";
      approvalImpact = {
        currentPayableMinutes: ticket.attendance.currentPayableMinutes,
        currentPayableDisplay,
        rawActualElapsedDisplay: rawActualElapsed?.label ?? null,
        claimedExceptionLabel:
          ticket.adhoc?.adhocSubtypeLabel || "Thiết lập ca đột xuất & qua bước hậu kiểm",
        expectedAdjustmentMinutes: null,
        expectedAdjustmentDisplay: "Chưa có dữ liệu từ hệ thống tính công",
        projectedPayableMinutes: null,
        projectedPayableDisplay: "Chờ hệ thống tính công cập nhật sau hậu kiểm",
        rawActualPreservationNotice,
        calculationProvenance: "UNAVAILABLE_CONTRACT_PENDING",
        provenanceNote:
          "Chế độ mô phỏng · Kết quả công cuối cùng do hệ thống tính công xác nhận sau bước hậu kiểm.",
        missingContractCode: "CONTRACT_PENDING_PAYABLE_PREVIEW",
      };
    }

    let securityApprovePreview: DecisionImpactPreview["securityApprovePreview"] = null;
    if (req.decisionCode === "APPROVE" && ticket.security) {
      const sec = ticket.security;
      const evidenceGate = resolveEvidenceGateStatus(ticket);
      if (
        ticket.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION" &&
        !evidenceGate.isRegularizationEligible
      ) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            evidenceGate.reason ||
            "Bằng chứng chưa đủ điều kiện hợp thức hóa lần chấm công bị chặn bảo mật.",
          isDemoSimulated: true,
        };
      }

      const isCheckOut = sec.attendanceAction === "CHECK_OUT";
      const shortViol = getSecurityViolationShortName(sec.violationType);
      const hasValidRaw = hasValidRawPunchForSecurityAction(ticket);
      const rawInShort =
        ticket.rawAttendanceFacts.rawInStatus === "RECORDED" &&
        ticket.rawAttendanceFacts.rawActualInTime
          ? ticket.rawAttendanceFacts.rawActualInTime
          : "Chưa ghi nhận";
      const rawOutShort =
        ticket.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
        ticket.rawAttendanceFacts.rawActualOutTime
          ? ticket.rawAttendanceFacts.rawActualOutTime
          : "Chưa ghi nhận";

      if (!hasValidRaw) {
        const timeCheck = validateSecurityApprovedTime({
          attendanceAction: sec.attendanceAction,
          approvedDateTimeIso: isCheckOut
            ? req.approvedOutDateTimeIso
            : req.approvedInDateTimeIso,
          workDateIso: ticket.attendance.workDateIso,
          counterpartRawIso: isCheckOut
            ? ticket.attendance.rawActualInIso
            : ticket.attendance.rawActualOutIso,
          counterpartRawTime: isCheckOut
            ? ticket.rawAttendanceFacts.rawActualInTime
            : ticket.rawAttendanceFacts.rawActualOutTime,
        });
        if (timeCheck.ok === false) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message: timeCheck.message,
            isDemoSimulated: true,
          };
        }

        const approveNextAction = resolveSecurityNextActionGuidance({
          ticket,
          decisionCode: "APPROVE",
          evaluationTimeIso: req.evaluationTimeIso,
          proposedApprovedInIso: isCheckOut ? null : timeCheck.normalizedIso,
          proposedApprovedOutIso: isCheckOut ? timeCheck.normalizedIso : null,
          securityRequirementsSatisfied: req.securityRequirementsSatisfied,
          effectiveTimeWindowPermitsAction: req.effectiveTimeWindowPermitsAction,
          policyAllowsNormalAction: req.policyAllowsNormalAction,
        });
        const expectedNextAction = approveNextAction.guidance;

        const expectedActionResolution = isCheckOut
          ? `Ghi nhận Giờ chấm ra được duyệt (${timeCheck.displayDateTime}) cho hành động Check-Out bị chặn bảo mật ${shortViol}; không tạo Giờ chấm vào được duyệt và không ghi đè Check-out thực tế (Chưa ghi nhận).`
          : `Ghi nhận Giờ chấm vào được duyệt (${timeCheck.displayDateTime}) cho hành động Check-In bị chặn bảo mật ${shortViol}; không tạo Giờ chấm ra được duyệt và không ghi đè Check-in thực tế (Chưa ghi nhận).`;

        securityApprovePreview = {
          violationType: sec.violationType,
          violationTypeLabel: formatSecurityViolationTypeLabel(sec.violationType),
          attendanceAction: sec.attendanceAction,
          attendanceActionLabel: formatAttendanceActionLabel(sec.attendanceAction),
          gpsDistanceMeters: sec.gpsDistanceMeters ?? null,
          allowedRadiusMeters: sec.allowedRadiusMeters ?? null,
          expectedBssid: sec.expectedBssid ?? null,
          detectedBssid: sec.detectedBssid ?? null,
          violationDetails: sec.violationDetails,
          rawActualInDisplay: rawInShort,
          rawActualOutDisplay: rawOutShort,
          hasExistingValidRawPunchForAction: false,
          proposedApprovedTimeDisplay: timeCheck.displayDateTime,
          proposedApprovedTimeIso: timeCheck.normalizedIso,
          approvedTimeProvenanceLabel:
            "Quản lý chọn khi duyệt (Chế độ mô phỏng · nguồn thời gian hệ thống thật đang chờ xác minh)",
          evidenceGateStatus: evidenceGate.status,
          evidenceGateLabel: evidenceGate.label,
          evidenceFileNames: ticket.exceptionClaim.attachments.map((a) => a.fileName),
          expectedActionResolution,
          expectedNextAction,
          expectedPayableStatusDisplay:
            "Chờ hệ thống tính công xác nhận (chưa tự cộng giờ công).",
          securityGuardPreservationNote:
            "Chỉ hợp thức hóa riêng hành động chấm công của Ticket này; không mở khóa hay bỏ qua kiểm tra GPS, Wi-Fi/MAC, Thiết bị hoặc khung giờ cho các lần chấm công khác.",
        };

        resultingPayableSummary = isCheckOut
          ? `Hợp thức hóa Check-Out bảo mật ${shortViol} với Giờ chấm ra được duyệt: ${timeCheck.displayDateTime}. Dữ liệu chấm công thực tế được giữ nguyên chỉ đọc.`
          : `Hợp thức hóa Check-In bảo mật ${shortViol} với Giờ chấm vào được duyệt: ${timeCheck.displayDateTime}. Không tạo Giờ chấm ra được duyệt; dữ liệu chấm công thực tế được giữ nguyên chỉ đọc.`;

        approvalImpact = {
          currentPayableMinutes: ticket.attendance.currentPayableMinutes,
          currentPayableDisplay,
          rawActualElapsedDisplay: null,
          claimedExceptionLabel: sec.violationLabel,
          expectedAdjustmentMinutes: null,
          expectedAdjustmentDisplay: timeCheck.displayDateTime,
          projectedPayableMinutes: null,
          projectedPayableDisplay: "Chờ hệ thống tính công xác nhận.",
          rawActualPreservationNotice:
            "Dữ liệu chấm công thực tế luôn giữ nguyên chỉ đọc và không bị ghi đè; không tự động bỏ qua kiểm tra bảo mật về sau.",
          calculationProvenance: "UNAVAILABLE_CONTRACT_PENDING",
          provenanceNote:
            "Chế độ mô phỏng (Demo Adapter) · Chưa kết nối API đối soát bảo mật và tính công dự kiến từ hệ thống thật.",
          missingContractCode: "CONTRACT_PENDING_SECURITY_PAYABLE_PREVIEW",
        };
      } else {
        const existingRaw = isCheckOut ? rawOutShort : rawInShort;
        const approveNextAction = resolveSecurityNextActionGuidance({
          ticket,
          decisionCode: "APPROVE",
          evaluationTimeIso: req.evaluationTimeIso,
          securityRequirementsSatisfied: req.securityRequirementsSatisfied,
          effectiveTimeWindowPermitsAction: req.effectiveTimeWindowPermitsAction,
          policyAllowsNormalAction: req.policyAllowsNormalAction,
        });
        const expectedNextAction = approveNextAction.guidance;

        securityApprovePreview = {
          violationType: sec.violationType,
          violationTypeLabel: formatSecurityViolationTypeLabel(sec.violationType),
          attendanceAction: sec.attendanceAction,
          attendanceActionLabel: formatAttendanceActionLabel(sec.attendanceAction),
          gpsDistanceMeters: sec.gpsDistanceMeters ?? null,
          allowedRadiusMeters: sec.allowedRadiusMeters ?? null,
          expectedBssid: sec.expectedBssid ?? null,
          detectedBssid: sec.detectedBssid ?? null,
          violationDetails: sec.violationDetails,
          rawActualInDisplay: rawInShort,
          rawActualOutDisplay: rawOutShort,
          hasExistingValidRawPunchForAction: true,
          proposedApprovedTimeDisplay: null,
          proposedApprovedTimeIso: null,
          approvedTimeProvenanceLabel: `Giữ nguyên giờ ${isCheckOut ? "chấm ra" : "chấm vào"} thực tế hợp lệ (${existingRaw})`,
          evidenceGateStatus: evidenceGate.status,
          evidenceGateLabel: evidenceGate.label,
          evidenceFileNames: ticket.exceptionClaim.attachments.map((a) => a.fileName),
          expectedActionResolution: `Xác nhận Ticket bảo mật ${shortViol}. Đã có giờ ${isCheckOut ? "chấm ra" : "chấm vào"} thực tế hợp lệ (${existingRaw}) nên không tạo bản ghi đè Raw Actual.`,
          expectedNextAction,
          expectedPayableStatusDisplay:
            "Chờ hệ thống tính công xác nhận trên dữ liệu chấm công thực tế hợp lệ.",
          securityGuardPreservationNote:
            "Giữ nguyên giờ chấm công thực tế đã ghi nhận; không mở khóa hay bỏ qua kiểm tra bảo mật cho các lần chấm công khác.",
        };

        resultingPayableSummary = `Xác nhận Ticket bảo mật ${shortViol}; giữ nguyên giờ ${isCheckOut ? "chấm ra" : "chấm vào"} thực tế hợp lệ (${existingRaw}) đã ghi nhận.`;
        approvalImpact = {
          currentPayableMinutes: ticket.attendance.currentPayableMinutes,
          currentPayableDisplay,
          rawActualElapsedDisplay: rawActualElapsed?.label ?? null,
          claimedExceptionLabel: sec.violationLabel,
          expectedAdjustmentMinutes: null,
          expectedAdjustmentDisplay: `Giữ nguyên giờ thực tế (${existingRaw})`,
          projectedPayableMinutes: null,
          projectedPayableDisplay: "Chờ hệ thống tính công xác nhận.",
          rawActualPreservationNotice: `Giờ ${isCheckOut ? "chấm ra" : "chấm vào"} thực tế hợp lệ (${existingRaw}) luôn được bảo toàn chỉ đọc, không bị ghi đè.`,
          calculationProvenance: "UNAVAILABLE_CONTRACT_PENDING",
          provenanceNote:
            "Chế độ mô phỏng (Demo Adapter) · Kết quả công cuối cùng do hệ thống tính công xác nhận.",
          missingContractCode: "CONTRACT_PENDING_SECURITY_PAYABLE_PREVIEW",
        };
      }
    }

    let otPreview: DecisionImpactPreview["otPreview"] = null;
    if (ticket.violationType === "LATE_OUT_OT" && ticket.deviation) {
      if (typeof req.otApproved !== "boolean") {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message: "Vui lòng chọn rõ Có tính OT hoặc Không tính OT trước khi xem xác nhận duyệt.",
          isDemoSimulated: true,
        };
      }
      const otMetrics = resolveTicketOtMetrics(ticket);
      const otApproved = req.otApproved;

      if (otApproved && otMetrics.eligibleOtMinutes === null) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            "Chưa xác định thời gian OT đủ điều kiện do thiếu cấu hình ngưỡng chính sách hiệu lực. Không thể duyệt ghi nhận số phút OT.",
          isDemoSimulated: true,
        };
      }

      const expectedRecordedOtMinutes = otApproved ? otMetrics.eligibleOtMinutes : 0;

      otPreview = {
        otMinutes: otMetrics.eligibleOtMinutes,
        lateOutMinutes: otMetrics.lateOutMinutes,
        lateOutThresholdMinutes: otMetrics.lateOutThresholdMinutes,
        eligibleOtMinutes: otMetrics.eligibleOtMinutes,
        expectedRecordedOtMinutes,
        otApproved,
        scheduledEndDisplay: otMetrics.scheduledEndDisplay,
        rawActualOutDisplay: otMetrics.rawActualOutDisplay,
        otPolicySource: otMetrics.otPolicySource,
        evidenceFileNames: ticket.exceptionClaim.attachments.map((a) => a.fileName),
      };

      resultingPayableSummary = otApproved
        ? `Duyệt ghi nhận ${expectedRecordedOtMinutes} phút OT đủ điều kiện (All-or-None). Giữ nguyên giờ chấm ra thực tế.`
        : "Duyệt Ticket với lựa chọn Không tính OT (0 phút OT ghi nhận). Giữ nguyên giờ chấm ra thực tế và công ca chuẩn.";

      approvalImpact = {
        currentPayableMinutes: ticket.attendance.currentPayableMinutes,
        currentPayableDisplay,
        rawActualElapsedDisplay: null,
        claimedExceptionLabel:
          otMetrics.eligibleOtMinutes !== null
            ? `OT đủ điều kiện chờ xét: ${otMetrics.eligibleOtMinutes} phút (từ ${otMetrics.lateOutMinutes ?? otMetrics.eligibleOtMinutes} phút ra trễ)`
            : "OT đủ điều kiện: Chưa xác định",
        expectedAdjustmentMinutes: expectedRecordedOtMinutes,
        expectedAdjustmentDisplay: otApproved
          ? `${expectedRecordedOtMinutes} phút OT ghi nhận (không cộng trùng điều chỉnh ngoại lệ)`
          : "0 phút OT ghi nhận (Không tính OT)",
        projectedPayableMinutes: null,
        projectedPayableDisplay:
          "Giờ công cuối cùng sẽ được hệ thống tính công xác nhận sau khi duyệt.",
        rawActualPreservationNotice,
        calculationProvenance:
          otMetrics.otPolicySource === "AUTHORITATIVE_BRANCH_POLICY"
            ? "BACKEND_VERIFIED"
            : "UNAVAILABLE_CONTRACT_PENDING",
        provenanceNote:
          otMetrics.otPolicySource === "FRS_DEFAULT_DEMO_ASSUMPTION"
            ? "Chế độ mô phỏng · Ngưỡng 30 phút dùng giả định mặc định FRS cho demo (chưa đối soát cấu hình chi nhánh thật). Giờ công cuối cùng do hệ thống tính công xác nhận."
            : "Chế độ mô phỏng · Giờ công cuối cùng sẽ được hệ thống tính công xác nhận sau khi duyệt.",
        missingContractCode:
          otMetrics.otPolicySource === "AUTHORITATIVE_BRANCH_POLICY"
            ? null
            : "CONTRACT_PENDING_EFFECTIVE_OT_POLICY",
      };
    }

    if (ticket.travel) {
      const tr = ticket.travel;
      // Explicit component decisions already strictly validated above (zero silent APPROVED_CLAIMED default)
      const normalDecision = req.travelNormalDecision!;
      const hasIncident = tr.claimedIncidentExceptionMinutes > 0;
      const incidentDecision: "APPROVED_CLAIMED" | "REJECTED_ZERO" | "NOT_APPLICABLE" = hasIncident
        ? (req.travelIncidentDecision as "APPROVED_CLAIMED" | "REJECTED_ZERO")
        : "NOT_APPLICABLE";
      const approvedNormal = normalDecision === "APPROVED_CLAIMED" ? tr.claimedNormalTravelMinutes : 0;
      const approvedIncident =
        incidentDecision === "APPROVED_CLAIMED" ? tr.claimedIncidentExceptionMinutes : 0;
      const totalApproved = approvedNormal + approvedIncident;
      const allComponentsRejected =
        normalDecision === "REJECTED_ZERO" &&
        (incidentDecision === "REJECTED_ZERO" || incidentDecision === "NOT_APPLICABLE");
      const expectedTerminalStatus: "APPROVED" | "REJECTED" = allComponentsRejected
        ? "REJECTED"
        : "APPROVED";
      const previewDecisionSignature = buildTravelPreviewDecisionSignature({
        version: ticket.version,
        decisionCode: "APPROVE",
        normalDecision,
        incidentDecision,
      });

      travelPreview = {
        normalDecision,
        incidentDecision,
        claimedNormalMinutes: tr.claimedNormalTravelMinutes,
        claimedIncidentMinutes: tr.claimedIncidentExceptionMinutes,
        totalRequestedMinutes: tr.totalRequestedMinutes,
        unclaimedMinutes: tr.unclaimedMinutes,
        approvedNormalMinutes: approvedNormal,
        approvedIncidentMinutes: approvedIncident,
        totalApprovedMinutes: totalApproved,
        costCenterBranchName: tr.costCenterBranchName,
        segmentDirection: tr.segmentDirection,
        sourceBranchName: tr.sourceBranchName,
        destinationBranchName: tr.destinationBranchName,
        sourceShiftName: tr.sourceShiftName,
        destinationShiftName: tr.destinationShiftName,
        actualCheckOutAtA: tr.actualCheckOutAtA,
        actualCheckInAtB: tr.actualCheckInAtB,
        derivedActualAbsenceMinutes: tr.derivedActualAbsenceMinutes,
        expectedTerminalStatus,
        allComponentsRejected,
        previewDecisionSignature,
      };
      resultingPayableSummary = allComponentsRejected
        ? `Từ chối toàn bộ đề nghị di chuyển (Đề nghị: ${tr.totalRequestedMinutes} phút → Ghi nhận: 0 phút). Ticket sau xác nhận: Đã từ chối · Chi nhánh chịu chi phí: ${tr.costCenterBranchName}.`
        : hasIncident
        ? `Di chuyển thông thường: ${approvedNormal}p + Ngoại lệ sự cố: ${approvedIncident}p = Tổng ${totalApproved}p · Chi nhánh chịu chi phí: ${tr.costCenterBranchName}.`
        : `Di chuyển thông thường: ${approvedNormal} phút · Chi nhánh chịu chi phí: ${tr.costCenterBranchName}.`;
      approvalImpact = {
        currentPayableMinutes: ticket.attendance.currentPayableMinutes,
        currentPayableDisplay,
        rawActualElapsedDisplay: null,
        claimedExceptionLabel: `Đề nghị công di chuyển (${tr.totalRequestedMinutes} phút · ${tr.sourceBranchName} → ${tr.destinationBranchName})`,
        expectedAdjustmentMinutes: totalApproved,
        expectedAdjustmentDisplay: `${totalApproved} phút công di chuyển`,
        projectedPayableMinutes: totalApproved,
        projectedPayableDisplay: allComponentsRejected
          ? `0 phút di chuyển · Ticket sau xác nhận: Đã từ chối`
          : `${totalApproved} phút di chuyển (Chi nhánh chịu chi phí: ${tr.costCenterBranchName})`,
        rawActualPreservationNotice:
          "Mốc giờ chấm ra tại chi nhánh đi và chấm vào tại chi nhánh đến luôn được giữ nguyên; không làm thay đổi công ca của hai chi nhánh.",
        calculationProvenance: "DEMO_COMPONENT_RULE",
        provenanceNote:
          "Bản xem trước mô phỏng theo quy tắc xét duyệt độc lập từng thành phần · Kết quả công cuối cùng do hệ thống tính công xác nhận.",
        missingContractCode: null,
      };
    }

    let missingInPreview: DecisionImpactPreview["missingInPreview"] = null;
    if (req.decisionCode === "APPROVE" && ticket.violationType === "MISSING_CHECK_IN") {
      const evidenceGate = resolveEvidenceGateStatus(ticket);
      if (!evidenceGate.isRegularizationEligible) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            evidenceGate.reason ||
            "Bằng chứng chưa đủ điều kiện hợp thức hóa giờ chấm vào.",
          isDemoSimulated: true,
        };
      }

      const timeValidation = validateMissingCheckInApprovedTime({
        approvedInDateTimeIso: req.approvedInDateTimeIso,
        workDateIso: ticket.attendance.workDateIso,
        rawActualOutIso: ticket.attendance.rawActualOutIso,
        rawActualOutTime: ticket.rawAttendanceFacts.rawActualOutTime,
      });

      if (timeValidation.ok === false) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message: timeValidation.message,
          isDemoSimulated: true,
        };
      }

      const rawOutShort = ticket.rawAttendanceFacts.rawActualOutTime || "Chưa ghi nhận";
      missingInPreview = {
        missingDirection: "CHECK_IN",
        rawActualInDisplay: "Chưa ghi nhận",
        rawActualOutDisplay: `${ticket.attendance.workDate} ${rawOutShort}`,
        scheduledStartDisplay: `${ticket.attendance.workDate} ${ticket.attendance.scheduledStart}`,
        proposedApprovedInDisplay: timeValidation.displayDateTime,
        proposedApprovedInIso: timeValidation.normalizedIso,
        submissionModeLabel: "Ngoại lệ có bằng chứng",
        evidenceGateStatus: evidenceGate.status,
        evidenceGateLabel: evidenceGate.label,
        evidenceFileNames: ticket.exceptionClaim.attachments.map((a) => a.fileName),
        expectedAttendanceResolution: `Ghi nhận Giờ chấm vào được duyệt (${timeValidation.displayDateTime}) vào kết quả duyệt bổ sung; không ghi đè Check-in thực tế (vẫn là Chưa ghi nhận).`,
        currentPayableStatusDisplay: currentPayableDisplay,
        expectedPayableStatusDisplay:
          "Giờ công cuối cùng sẽ được hệ thống tính công xác nhận sau khi duyệt.",
      };

      resultingPayableSummary = `Hợp thức hóa giờ chấm vào được duyệt: ${timeValidation.displayDateTime}. Check-in thực tế vẫn giữ nguyên (Chưa ghi nhận); Check-out thực tế (${rawOutShort}) được bảo toàn chỉ đọc.`;

      approvalImpact = {
        currentPayableMinutes: null,
        currentPayableDisplay,
        rawActualElapsedDisplay: null,
        claimedExceptionLabel: "Hợp thức hóa giờ chấm vào (Check-In)",
        expectedAdjustmentMinutes: null,
        expectedAdjustmentDisplay: `Giờ chấm vào được duyệt: ${timeValidation.displayDateTime} (không ghi đè Raw Actual)`,
        projectedPayableMinutes: null,
        projectedPayableDisplay:
          "Giờ công cuối cùng sẽ được hệ thống tính công xác nhận sau khi duyệt.",
        rawActualPreservationNotice: `Check-in thực tế vẫn giữ nguyên Chưa ghi nhận; Check-out thực tế (${rawOutShort}) luôn được bảo toàn chỉ đọc.`,
        calculationProvenance: "UNAVAILABLE_CONTRACT_PENDING",
        provenanceNote:
          "Chế độ mô phỏng (Demo Adapter) · Chưa kết nối API tính công dự kiến từ hệ thống, nên không tự tính giờ công cuối cùng.",
        missingContractCode: "CONTRACT_PENDING_MISSING_IN_PAYABLE_PREVIEW",
      };
    }

    let missingOutPreview: DecisionImpactPreview["missingOutPreview"] = null;
    if (req.decisionCode === "APPROVE" && isMissingOutTicket) {
      const evidenceGate = resolveEvidenceGateStatus(ticket);
      if (!evidenceGate.isRegularizationEligible) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            evidenceGate.reason ||
            "Bằng chứng chưa đủ điều kiện hợp thức hóa giờ chấm ra.",
          isDemoSimulated: true,
        };
      }

      const timeValidation = validateMissingPunchApprovedTime({
        direction: "MISSING_OUT",
        approvedDateTimeIso: req.approvedOutDateTimeIso,
        workDateIso: ticket.attendance.workDateIso,
        counterpartRawIso: ticket.attendance.rawActualInIso,
        counterpartRawTime: ticket.rawAttendanceFacts.rawActualInTime,
      });

      if (timeValidation.ok === false) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message: timeValidation.message,
          isDemoSimulated: true,
        };
      }

      const rawInShort = ticket.rawAttendanceFacts.rawActualInTime || "Chưa ghi nhận";
      missingOutPreview = {
        missingDirection: "CHECK_OUT",
        rawActualInDisplay: `${ticket.attendance.workDate} ${rawInShort}`,
        rawActualOutDisplay: "Chưa ghi nhận",
        scheduledEndDisplay: `${ticket.attendance.workDate} ${ticket.attendance.scheduledEnd}`,
        systemClosedAtDisplay: ticket.rawAttendanceFacts.systemClosedAt ?? null,
        proposedApprovedOutDisplay: timeValidation.displayDateTime,
        proposedApprovedOutIso: timeValidation.normalizedIso,
        submissionModeLabel: "Ngoại lệ có bằng chứng",
        evidenceGateStatus: evidenceGate.status,
        evidenceGateLabel: evidenceGate.label,
        evidenceFileNames: ticket.exceptionClaim.attachments.map((a) => a.fileName),
        expectedAttendanceResolution: `Ghi nhận Giờ chấm ra được duyệt (${timeValidation.displayDateTime}) vào kết quả duyệt bổ sung. Giờ chấm vào thực tế (${rawInShort}) được giữ nguyên và không ghi đè dữ liệu chấm công thực tế.`,
        currentPayableStatusDisplay: currentPayableDisplay,
        expectedPayableStatusDisplay: "Chờ hệ thống tính công xác nhận.",
      };

      resultingPayableSummary = `Hợp thức hóa giờ chấm ra được duyệt: ${timeValidation.displayDateTime}. Giờ chấm vào thực tế (${rawInShort}) được giữ nguyên; Check-out thực tế vẫn giữ nguyên (Chưa ghi nhận).`;

      approvalImpact = {
        currentPayableMinutes: null,
        currentPayableDisplay,
        rawActualElapsedDisplay: null,
        claimedExceptionLabel: "Hợp thức hóa giờ chấm ra (Check-Out)",
        expectedAdjustmentMinutes: null,
        expectedAdjustmentDisplay: timeValidation.displayDateTime,
        projectedPayableMinutes: null,
        projectedPayableDisplay: "Chờ hệ thống tính công xác nhận.",
        rawActualPreservationNotice: `Giờ chấm vào thực tế (${rawInShort}) được giữ nguyên; Check-out thực tế vẫn là Chưa ghi nhận và không bị ghi đè.`,
        calculationProvenance: "UNAVAILABLE_CONTRACT_PENDING",
        provenanceNote:
          "Chế độ mô phỏng (Demo Adapter) · Chưa kết nối API tính công dự kiến từ hệ thống, nên không tự tính thời lượng làm việc hay công cuối cùng.",
        missingContractCode: "CONTRACT_PENDING_MISSING_OUT_PAYABLE_PREVIEW",
      };
    }

    let missingBothPreview: DecisionImpactPreview["missingBothPreview"] = null;
    if (req.decisionCode === "APPROVE" && ticket.violationType === "MISSING_BOTH") {
      const evidenceGate = resolveEvidenceGateStatus(ticket);
      if (
        ticket.exceptionClaim.submissionMode !== "EVIDENCE_EXCEPTION" ||
        !evidenceGate.isRegularizationEligible
      ) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            evidenceGate.reason ||
            "Bằng chứng chưa đủ điều kiện hợp thức hóa giờ chấm vào & ra.",
          isDemoSimulated: true,
        };
      }

      const bothValidation = validateMissingBothApprovedTimes({
        approvedInDateTimeIso: req.approvedInDateTimeIso,
        approvedOutDateTimeIso: req.approvedOutDateTimeIso,
        workDateIso: ticket.attendance.workDateIso,
      });

      if (bothValidation.ok === false) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message: bothValidation.message,
          isDemoSimulated: true,
        };
      }

      missingBothPreview = {
        missingDirection: "BOTH",
        rawActualInDisplay: "Chưa ghi nhận",
        rawActualOutDisplay: "Chưa ghi nhận",
        scheduledStartDisplay: `${ticket.attendance.workDate} ${ticket.attendance.scheduledStart}`,
        scheduledEndDisplay: `${ticket.attendance.workDate} ${ticket.attendance.scheduledEnd}`,
        proposedApprovedInDisplay: bothValidation.approvedIn.displayDateTime,
        proposedApprovedInIso: bothValidation.approvedIn.normalizedIso,
        proposedApprovedOutDisplay: bothValidation.approvedOut.displayDateTime,
        proposedApprovedOutIso: bothValidation.approvedOut.normalizedIso,
        submissionModeLabel: "Ngoại lệ có bằng chứng",
        evidenceGateStatus: evidenceGate.status,
        evidenceGateLabel: evidenceGate.label,
        evidenceFileNames: ticket.exceptionClaim.attachments.map((a) => a.fileName),
        evidenceSnapshotAt: ticket.exceptionClaim.snapshotSubmittedAt ?? null,
        expectedAttendanceResolution: `Ghi nhận Giờ chấm vào được duyệt (${bothValidation.approvedIn.displayDateTime}) và Giờ chấm ra được duyệt (${bothValidation.approvedOut.displayDateTime}) vào kết quả duyệt bổ sung; Check-in và Check-out thực tế vẫn giữ nguyên Chưa ghi nhận.`,
        currentPayableStatusDisplay: currentPayableDisplay,
        expectedPayableStatusDisplay: "Chờ hệ thống tính công xác nhận.",
      };

      resultingPayableSummary = `Hợp thức hóa giờ chấm vào (${bothValidation.approvedIn.displayDateTime}) & giờ chấm ra (${bothValidation.approvedOut.displayDateTime}). Dữ liệu chấm công thực tế vẫn giữ nguyên (Chưa ghi nhận).`;

      approvalImpact = {
        currentPayableMinutes: null,
        currentPayableDisplay,
        rawActualElapsedDisplay: null,
        claimedExceptionLabel: "Hợp thức hóa giờ chấm vào & ra (Check-In + Check-Out)",
        expectedAdjustmentMinutes: null,
        expectedAdjustmentDisplay: `${bothValidation.approvedIn.displayDateTime} → ${bothValidation.approvedOut.displayDateTime}`,
        projectedPayableMinutes: null,
        projectedPayableDisplay: "Chờ hệ thống tính công xác nhận.",
        rawActualPreservationNotice:
          "Check-in thực tế và Check-out thực tế vẫn giữ nguyên Chưa ghi nhận và không bị ghi đè.",
        calculationProvenance: "UNAVAILABLE_CONTRACT_PENDING",
        provenanceNote:
          "Chế độ mô phỏng (Demo Adapter) · Chưa kết nối API tính công dự kiến từ hệ thống, nên không tự tính thời lượng làm việc hay công cuối cùng.",
        missingContractCode: "CONTRACT_PENDING_MISSING_BOTH_PAYABLE_PREVIEW",
      };
    }

    let adhocFinalPreview: DecisionImpactPreview["adhocFinalPreview"] = null;
    if (req.decisionCode === "APPROVE" && isAdhocTicketClassification(ticket)) {
      const { eligibility } = detail.data;
      if (!hasValidAdhocContext(ticket) || eligibility.adhocMissingContextBlocked) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            eligibility.adhocMissingContextBlockedReason ||
            "Thiếu ngữ cảnh nghiệp vụ Ca đột xuất. Không thể phê duyệt hoặc bỏ qua thiết lập giờ chuẩn.",
          isDemoSimulated: true,
        };
      }
      const activePolicy = this.getAdhocQaPolicyConfig();
      const readiness = evaluateAdhocFinalizationReadiness(ticket, activePolicy);
      if (!eligibility.canApprove || !readiness.canFinalizeApprove) {
        const isLifecycle = Boolean(eligibility.adhocLifecycleBlocked);
        const isPolicy = Boolean(
          eligibility.adhocPolicyUnverifiedBlocked || eligibility.adhocUnsubmittedItemBlocked
        );
        const isInvalidRange = readiness.blockerErrorCode === "INVALID_APPROVED_RANGE";
        return {
          ok: false,
          httpStatus: 422,
          errorCode: isLifecycle
            ? "ADHOC_LIFECYCLE_ACTIVE"
            : isPolicy
            ? "ADHOC_POLICY_UNVERIFIED"
            : isInvalidRange
            ? "INVALID_APPROVED_RANGE"
            : "VALIDATION_ERROR",
          message:
            eligibility.approveDisabledReason ||
            readiness.blockerMessage ||
            "Chưa đủ điều kiện Duyệt chốt công ca đột xuất.",
          isDemoSimulated: true,
        };
      }
      const baseline = ticket.adhoc.standardBaseline!;
      const ev = ticket.adhoc.postHocEvaluation!;
      const crossLabel = baseline.crossesMidnight
        ? formatCrossMidnightAccountingLabel(baseline.crossMidnightAccounting)
        : null;
      const effectiveOfficialOutDisplay =
        ev.resolvedApprovedOutDisplay || ev.officialOutDisplay || "Chưa ghi nhận";
      const stagedEvidenceAdj = ev.stagedEvidenceAdjustmentMinutes ?? 0;
      const recordedOtMins = ev.recordedOtMinutes ?? 0;

      const itemOutcomes = ticket.items.map((it) => {
        const sit: AdhocSubmissionSituation = it.submissionSituation ?? "NO_SUBMISSION";
        const decType = it.itemDecision?.decisionType ?? "PENDING";
        const itemAdj = it.itemDecision?.stagedEvidenceAdjustmentMinutes ?? 0;
        let decLabel = "Chờ xử lý";
        let adjLabel = "0 phút";
        if (decType === "APPROVE_EXPLANATION") {
          if (sit === "EVIDENCE_EXCEPTION" && itemAdj > 0) {
            decLabel = "Duyệt ngoại lệ có bằng chứng";
            adjLabel = `+${itemAdj} phút điều chỉnh công ngoại lệ`;
          } else {
            decLabel = "Duyệt giải trình";
            adjLabel = "0 phút";
          }
        } else if (decType === "REJECT_EXPLANATION") {
          decLabel = sit === "EVIDENCE_EXCEPTION" ? "Từ chối ngoại lệ có bằng chứng" : "Từ chối giải trình";
          adjLabel = "0 phút";
        } else if (decType === "APPROVE_VIOLATION_ONLY") {
          decLabel = "Ghi nhận vi phạm (chưa có giải trình)";
          adjLabel = "0 phút";
        } else if (decType === "REJECT_VIOLATION_ONLY") {
          decLabel = "Ghi nhận vi phạm (chưa có giải trình)";
          adjLabel = "0 phút";
        } else if (decType === "OT_APPROVED") {
          const otMin = it.itemDecision?.recordedOtMinutes ?? it.eligibleOtMinutes ?? 0;
          decLabel = `Có tính OT (${otMin} phút)`;
          adjLabel = `${otMin} phút OT được ghi nhận`;
        } else if (decType === "OT_REJECTED") {
          decLabel = "Không tính OT (0 phút)";
          adjLabel = "0 phút OT";
        } else if (decType === "REGULARIZE_MISSING_OUT") {
          const reconRec = it.itemDecision?.reconciliation ?? null;
          decLabel = reconRec?.required
            ? `Hợp thức hóa giờ ra (${it.itemDecision?.approvedOutDisplay ?? ""}) · Đã đối soát vượt mốc tự đóng ca`
            : `Hợp thức hóa giờ ra (${it.itemDecision?.approvedOutDisplay ?? ""})`;
          adjLabel = "Chờ hệ thống tính công xác nhận";
        } else if (decType === "REJECT_MISSING_OUT") {
          decLabel = "Từ chối hợp thức hóa giờ ra";
          adjLabel = "Chưa có giờ ra được duyệt";
        }
        return {
          itemId: it.itemId,
          title: it.title,
          submissionSituation: sit,
          decisionLabel: decLabel,
          payableAdjustmentDisplay: adjLabel,
        };
      });

      const rawDurationDisplay = rawActualElapsed?.label
        ? `${rawActualElapsed.label} (${rawActualElapsed.minutes} phút)`
        : "Chưa đủ mốc chấm công thực tế";
      const standardDurationDisplay = `${formatDurationVietnamese(baseline.standardDurationMinutes)} (${baseline.standardDurationMinutes} phút)`;
      const payableCandidateWindowDisplay = `${ev.payableStartCandidateDisplay} → ${ev.payableEndCandidateDisplay}`;
      const candidateDurationDisplay =
        ev.candidatePayableIntervalMinutes !== null
          ? `${formatDurationVietnamese(ev.candidatePayableIntervalMinutes)} (${ev.candidatePayableIntervalMinutes} phút)`
          : "Chưa xác định (thiếu mốc công hợp lệ)";
      const evidenceAdjustmentDisplay =
        stagedEvidenceAdj > 0 ? `+${stagedEvidenceAdj} phút` : "0 phút";
      const recordedOtDisplay = `${recordedOtMins} phút`;
      const finalPayableDisplay = "Chờ hệ thống tính công xác nhận";

      const officialInMs = ev.officialInIso ? Date.parse(ev.officialInIso) : NaN;
      const officialOutIsoForDuration = ev.resolvedApprovedOutIso || ev.officialOutIso || null;
      const officialOutMs = officialOutIsoForDuration ? Date.parse(officialOutIsoForDuration) : NaN;
      const officialDurationMinutes =
        !Number.isNaN(officialInMs) && !Number.isNaN(officialOutMs) && officialOutMs > officialInMs
          ? Math.round((officialOutMs - officialInMs) / 60_000)
          : null;
      const officialDurationDisplay =
        officialDurationMinutes !== null
          ? formatDurationWithTotalMinutes(officialDurationMinutes)
          : null;

      const missingOutPreviewItem = ticket.items.find(
        (it) =>
          it.evaluationVersion === ev.evaluationVersion &&
          it.direction === "OUT" &&
          (it.itemType === "EMBEDDED_MISSING_OUT" || it.itemType === "MISSING_OUT") &&
          it.itemDecision?.decisionType === "REGULARIZE_MISSING_OUT"
      );
      const previewReconciliation =
        missingOutPreviewItem?.itemDecision?.reconciliation?.required
          ? deepClone(missingOutPreviewItem.itemDecision.reconciliation)
          : null;

      adhocFinalPreview = {
        rawDurationDisplay,
        rawActualInDisplay: rawIn,
        rawActualOutDisplay: rawOut,
        systemClosedAtDisplay: ticket.rawAttendanceFacts.systemClosedAt ?? null,
        standardInDisplay: baseline.standardCheckInDisplay,
        standardOutDisplay: baseline.standardCheckOutDisplay,
        standardDurationDisplay,
        officialInDisplay: ev.officialInDisplay,
        officialOutDisplay: effectiveOfficialOutDisplay,
        officialDurationMinutes,
        officialDurationDisplay,
        payableStartCandidateDisplay: ev.payableStartCandidateDisplay,
        payableEndCandidateDisplay: ev.payableEndCandidateDisplay,
        payableCandidateWindowDisplay,
        candidateIntervalDisplay: candidateDurationDisplay,
        candidateDurationDisplay,
        evidenceAdjustmentMinutes: stagedEvidenceAdj,
        evidenceAdjustmentDisplay,
        recordedOtDisplay,
        finalPayableDisplay,
        assignedSkillLabel: baseline.assignedSkillTagLabel || "Chưa gán",
        crossMidnightAccountingLabel: crossLabel,
        policyPresetLabel: activePolicy.label,
        policyProvenance: activePolicy.policyProvenance,
        eligibleOtMinutes: ev.eligibleOtMinutes,
        recordedOtMinutes: ev.recordedOtMinutes,
        zeroExceptions: ev.hasZeroExceptions,
        itemOutcomes,
        approvedOutReconciliation: previewReconciliation,
        finalPayableProvenanceNote:
          "Giờ làm việc chuẩn, dữ liệu chấm công hợp lệ và kết quả hậu kiểm sẽ được khóa khi xác nhận. Tổng giờ công cuối cùng do hệ thống tính công xác nhận.",
      };

      resultingPayableSummary = ev.hasZeroExceptions
        ? `Chốt Thiết lập giờ công chuẩn (${baseline.standardCheckInDisplay} → ${baseline.standardCheckOutDisplay}) · Không có ngoại lệ cần xử lý. Dữ liệu chấm công thực tế giữ nguyên (${ev.officialInDisplay} → ${effectiveOfficialOutDisplay}).`
        : `Chốt Thiết lập giờ công chuẩn & kết quả Hậu kiểm (${ticket.items.length} hạng mục). Dữ liệu chấm công hợp lệ (${ev.officialInDisplay} → ${effectiveOfficialOutDisplay}); giờ công cuối cùng chờ hệ thống tính công xác nhận.`;

      // UI-03: NEVER display candidatePayableIntervalMinutes (e.g. 240p) as "Phút điều chỉnh dự kiến"!
      approvalImpact = {
        currentPayableMinutes: null,
        currentPayableDisplay,
        rawActualElapsedDisplay: rawActualElapsed?.label ?? null,
        claimedExceptionLabel: `${baseline.assignedSkillTagLabel || "Ca đột xuất"} · Giờ chuẩn ${baseline.standardCheckInDisplay} – ${baseline.standardCheckOutDisplay}`,
        expectedAdjustmentMinutes: stagedEvidenceAdj,
        expectedAdjustmentDisplay: evidenceAdjustmentDisplay,
        projectedPayableMinutes: null,
        projectedPayableDisplay: finalPayableDisplay,
        rawActualPreservationNotice,
        calculationProvenance: "UNAVAILABLE_CONTRACT_PENDING",
        provenanceNote: adhocFinalPreview.finalPayableProvenanceNote,
        missingContractCode: "CONTRACT_PENDING_ADHOC_FINAL_PAYABLE",
      };
    }

    return {
      ok: true,
      httpStatus: 200,
      data: {
        ticketId: ticket.id,
        currentTicketId: ticket.id,
        ticketCode: ticket.ticketCode,
        decisionCode: req.decisionCode,
        employeeName: ticket.employee.employeeName,
        employeeCode: ticket.employee.employeeCode,
        relatedShiftLabel: shiftLabel,
        attendanceRecordId: ticket.attendance.attendanceRecordId,
        rawActualIn: rawIn,
        rawActualOut: rawOut,
        currentPayableLabel: ticket.attendance.currentPayableLabel,
        resultingPayableSummary,
        finalShiftPayableZero: false,
        relatedTicketIds: [],
        relatedTicketDetails: [],
        relatedTicketsAffected: [],
        approvedAdjustmentsSuppressed: [],
        independentTravelSegments: [],
        warningMessage: null,
        requiresMandatoryReason: Boolean(req.isControlledCorrection),
        controlledCorrectionContext,
        approvalImpact,
        travelPreview,
        otPreview,
        missingInPreview,
        missingOutPreview,
        missingBothPreview,
        securityApprovePreview,
        adhocFinalPreview,
      },
      isDemoSimulated: true,
    };
  }

  public commitManagerTicketDecision(
    req: CommitManagerDecisionRequest,
    actor: ManagerDemoPersona
  ): ManagerAdapterResponse<{
    ticket: ManagerAttendanceTicket;
    eligibility: ManagerTicketEligibility;
    auditEntry: AuditEntry;
  }> {
    // 1. Validate RBAC + Existence + Data Scope
    const existingDetail = this.getManagerTicketDetail(req.ticketId, actor);
    if (existingDetail.ok === false) {
      return {
        ok: false,
        httpStatus: existingDetail.httpStatus,
        errorCode: existingDetail.errorCode,
        message: existingDetail.message,
        latestTicket: existingDetail.latestTicket,
        isDemoSimulated: true,
      };
    }

    const stored = this.getStoredTicketMutable(req.ticketId)!;

    const idempotencyScopeKey = req.idempotencyKey
      ? `${actor.id}::${req.ticketId}::${req.decisionCode}::${req.isControlledCorrection ? "CORR" : "NORM"}::${req.idempotencyKey}`
      : null;
    if (idempotencyScopeKey && this.idempotencyCache.has(idempotencyScopeKey)) {
      return deepClone(this.idempotencyCache.get(idempotencyScopeKey)!);
    }

    // 2. Self-approval check
    if (stored.employee.employeeId === actor.employeeId) {
      return {
        ok: false,
        httpStatus: 403,
        errorCode: "SELF_APPROVAL_PROHIBITED",
        message: "Không cho phép tự phê duyệt Ticket của chính mình.",
        isDemoSimulated: true,
      };
    }

    // 3. Period lock check
    if (stored.attendance.payrollPeriodStatus === "LOCKED") {
      return {
        ok: false,
        httpStatus: 423,
        errorCode: "PAYROLL_PERIOD_LOCKED",
        message: `Kỳ công (${stored.attendance.payrollPeriodLabel}) đang ở trạng thái ĐÃ KHÓA. Không thể thay đổi quyết định.`,
        isDemoSimulated: true,
      };
    }

    // 4. Optimistic Concurrency / Stale Conflict check (SC-26 — FINAL-F08: strictly gated behind caller action permission!)
    const actorHasRoleActionPermission =
      req.decisionCode === "APPROVE"
        ? actor.permission.canApproveTickets
        : req.decisionCode === "REJECT_DEVIATION_ONLY"
        ? actor.permission.canRejectDeviationOnly
        : req.decisionCode === "REJECT_FULL_TICKET"
        ? actor.permission.canRejectFullTicket
        : actor.permission.canSetupPostAuditAdhoc;

    if (stored.simulateStaleConflictOnNextCommit && !req.isControlledCorrection) {
      if (!actorHasRoleActionPermission) {
        return {
          ok: false,
          httpStatus: 403,
          errorCode: "UNAUTHORIZED_ACTION",
          message: "Tài khoản quản lý hiện tại không có quyền thực hiện quyết định này.",
          isDemoSimulated: true,
        };
      }
      const nowStr = this.formatCurrentBusinessNow();
      stored.simulateStaleConflictOnNextCommit = false;
      stored.version += 1;
      stored.status = "APPROVED";
      stored.currentDecision = {
        decisionCode: "APPROVE",
        decisionLabel: "Đã duyệt (APPROVE — cập nhật đồng thời từ Web Admin)",
        decisionReason: "Supervisor Trần Quốc Bảo đã duyệt Ticket này trên Web Admin trước đó vài giây.",
        decidedBy: "Trần Quốc Bảo",
        decidedByRole: "Supervisor Cụm Hà Nội",
        decidedAt: nowStr,
        isDemoSimulated: true,
      };
      stored.items = stored.items.map((it) => ({ ...it, status: "APPROVED" }));
      stored.decisionHistory.push({
        id: `AUD-CONFLICT-${Date.now()}`,
        timestamp: nowStr,
        actorName: "Trần Quốc Bảo",
        actorRole: "Supervisor Cụm Hà Nội (Web Admin)",
        actionType: "APPROVED",
        previousStatus: "PENDING",
        newStatus: "APPROVED",
        newDecision: "APPROVE",
        reason: "Đã duyệt đồng thời trên Web Admin (mô phỏng xung đột phiên bản SC-26).",
      });

      return {
        ok: false,
        httpStatus: 409,
        errorCode: "STALE_TICKET_CONFLICT",
        message:
          "Trạng thái Ticket đã thay đổi bởi quản lý khác (Supervisor Trần Quốc Bảo đã duyệt trên Web Admin). Thao tác đã bị hủy và dữ liệu vừa được làm mới.",
        latestTicket: deepClone(stored),
        isDemoSimulated: true,
      };
    }

    if (req.expectedVersion !== stored.version) {
      return {
        ok: false,
        httpStatus: 409,
        errorCode: "STALE_TICKET_CONFLICT",
        message: "Dữ liệu Ticket đã cũ (phiên bản không khớp). Vui lòng kiểm tra trạng thái mới nhất.",
        latestTicket: deepClone(stored),
        isDemoSimulated: true,
      };
    }

    const eligibility = this.getManagerTicketEligibility(stored, actor);
    const trimmedReason = (req.decisionReason || "").trim();

    if (isAdhocTicketClassification(stored) && req.decisionCode === "REJECT_DEVIATION_ONLY") {
      return {
        ok: false,
        httpStatus: 422,
        errorCode: "VALIDATION_ERROR",
        message:
          "Phiếu Ca đột xuất không hỗ trợ Từ chối yêu cầu ghi nhận ca bổ sung (REJECT_DEVIATION_ONLY). Chỉ hỗ trợ Duyệt chốt công (APPROVE) hoặc Từ chối toàn bộ công ca (REJECT_FULL_TICKET).",
        isDemoSimulated: true,
      };
    }

    // Isolated restoration payload computed ONLY after full validation passes (F01: zero mutation on failed requests!)
    let adhocCorrectionRestore: {
      stagedEvidenceAdjustmentMinutes: number;
      recordedOtMinutes: number;
      resolvedApprovedOutIso: string | null;
      resolvedApprovedOutDisplay: string | null;
      payableEndCandidateIso: string | null;
      payableEndCandidateDisplay: string | null;
      candidatePayableIntervalMinutes: number | null;
    } | null = null;

    // 5. Controlled Correction branch vs Normal action branch
    if (req.isControlledCorrection) {
      if (!actor.permission.canControlledCorrection || !actorHasRoleActionPermission) {
        return {
          ok: false,
          httpStatus: 403,
          errorCode: "UNAUTHORIZED_ACTION",
          message:
            !actor.permission.canControlledCorrection
              ? "Vai trò hiện tại không có quyền thực hiện Hoàn tác / Điều chỉnh có kiểm soát."
              : req.decisionCode === "APPROVE"
              ? "Tài khoản không có quyền thực hiện quyết định Duyệt (canApproveTickets)."
              : req.decisionCode === "REJECT_DEVIATION_ONLY"
              ? "Tài khoản không có quyền thực hiện Từ chối phần ngoại lệ (canRejectDeviationOnly)."
              : req.decisionCode === "REJECT_FULL_TICKET"
              ? "Tài khoản không có quyền thực hiện Từ chối toàn bộ công ca (canRejectFullTicket)."
              : "Tài khoản không có quyền thực hiện thao tác mục tiêu này.",
          isDemoSimulated: true,
        };
      }
      if (stored.status === "PENDING") {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            "Ticket đang ở trạng thái Chờ duyệt (PENDING); không áp dụng Hoàn tác / Điều chỉnh có kiểm soát.",
          isDemoSimulated: true,
        };
      }
      if (stored.status === "CANCELLED") {
        return {
          ok: false,
          httpStatus: 409,
          errorCode: "TERMINAL_TICKET",
          message:
            "Ticket đã ở trạng thái Đã hủy (CANCELLED) chỉ đọc; không áp dụng Hoàn tác / Điều chỉnh có kiểm soát.",
          latestTicket: deepClone(stored),
          isDemoSimulated: true,
        };
      }
      if (!eligibility.canControlledCorrection) {
        return {
          ok: false,
          httpStatus: 403,
          errorCode: "UNAUTHORIZED_ACTION",
          message:
            eligibility.correctionDisabledReason ||
            "Không đủ quyền hoặc điều kiện để thực hiện Hoàn tác / Điều chỉnh có kiểm soát.",
          isDemoSimulated: true,
        };
      }
      if (!trimmedReason || trimmedReason.length < 5) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message: "Bắt buộc nhập lý do điều chỉnh có kiểm soát (tối thiểu 5 ký tự) để lưu Audit.",
          isDemoSimulated: true,
        };
      }
      if (isAdhocTicketClassification(stored) && req.decisionCode === "SETUP_AND_POST_AUDIT") {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            "Phiếu Ca đột xuất không hỗ trợ điều chỉnh sang SETUP_AND_POST_AUDIT. Chỉ hỗ trợ Duyệt chốt công (APPROVE) hoặc Từ chối toàn bộ công ca (REJECT_FULL_TICKET).",
          isDemoSimulated: true,
        };
      }

      // FINAL-F02B: Enforce target replacement decision role permission consistently across all decisions
      if (!actorHasRoleActionPermission) {
        return {
          ok: false,
          httpStatus: 403,
          errorCode: "UNAUTHORIZED_ACTION",
          message:
            req.decisionCode === "APPROVE"
              ? "Tài khoản không có quyền thực hiện quyết định Duyệt (canApproveTickets)."
              : req.decisionCode === "REJECT_DEVIATION_ONLY"
              ? "Tài khoản không có quyền thực hiện Từ chối phần ngoại lệ (canRejectDeviationOnly)."
              : req.decisionCode === "REJECT_FULL_TICKET"
              ? "Tài khoản không có quyền thực hiện Từ chối toàn bộ công ca (canRejectFullTicket)."
              : "Tài khoản không có quyền thực hiện thao tác mục tiêu này.",
          isDemoSimulated: true,
        };
      }

      const isCorrMissingOut =
        stored.violationType === "MISSING_CHECK_OUT" ||
        stored.violationType === "MISSING_CHECK_OUT_SYSTEM_CLOSED";
      const isCorrMissingBoth = stored.violationType === "MISSING_BOTH";
      if (
        (stored.violationType === "MISSING_CHECK_IN" || isCorrMissingOut || isCorrMissingBoth) &&
        stored.attendance.shiftLifecycleState === "ACTIVE_SHIFT"
      ) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: isCorrMissingOut
            ? "ACTIVE_SHIFT_MISSING_CHECKOUT_NOT_APPROVABLE"
            : "ACTIVE_SHIFT_MISSING_CHECKIN_NOT_APPROVABLE",
          message:
            "Ca làm việc đang diễn ra (chưa kết ca). Không thể điều chỉnh quyết định trên Ticket thiếu chấm công khi ca chưa kết thúc.",
          isDemoSimulated: true,
        };
      }

      if (
        req.decisionCode === "APPROVE" &&
        !stored.travel &&
        this.hasExternalActiveRejectFullOnRecord(stored.attendance.attendanceRecordId, stored.id)
      ) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            "Ca làm việc liên kết đang bị khóa Không tính công bởi một Ticket khác đã Từ chối toàn bộ công ca; không thể điều chỉnh sang Đã duyệt.",
          isDemoSimulated: true,
        };
      }

      if (req.decisionCode === "REJECT_FULL_TICKET") {
        const corrRfPolicy = resolveRejectFullPolicyState(stored);
        if (
          stored.requestGroup === "TRAVEL" ||
          Boolean(stored.travel) ||
          !isSingleValidAttendanceRecordId(stored.attendance.attendanceRecordId) ||
          !corrRfPolicy.isPolicyEligible
        ) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              corrRfPolicy.ineligibleReason ||
              "Ticket không đủ điều kiện áp dụng Từ chối toàn bộ công ca.",
            isDemoSimulated: true,
          };
        }
        if (isAdhocTicketClassification(stored)) {
          const lc = resolveAdhocLifecycleEligibility(stored);
          if (!lc.isActionable) {
            return {
              ok: false,
              httpStatus: 422,
              errorCode: "ADHOC_LIFECYCLE_ACTIVE",
              message:
                lc.reason ||
                "Ca đột xuất vẫn đang diễn ra. Vui lòng xử lý sau khi ca kết thúc.",
              isDemoSimulated: true,
            };
          }
          const evCheck = stored.adhoc?.postHocEvaluation;
          if (
            evCheck &&
            ((req.expectedEvaluationId && req.expectedEvaluationId !== evCheck.evaluationId) ||
              (typeof req.expectedEvaluationVersion === "number" &&
                req.expectedEvaluationVersion !== evCheck.evaluationVersion) ||
              (req.expectedDependencyFingerprint &&
                req.expectedDependencyFingerprint !== evCheck.dependencyFingerprint))
          ) {
            return {
              ok: false,
              httpStatus: 409,
              errorCode: "STALE_ADHOC_EVALUATION",
              message:
                "Phiên bản hậu kiểm ca đột xuất đã thay đổi so với bản xem trước. Vui lòng tải lại trước khi xác nhận điều chỉnh.",
              latestTicket: deepClone(stored),
              isDemoSimulated: true,
            };
          }
        }
        // FINAL-F01 & FINAL-F02: Mandatory Reject Full preview confirmation & exact target Attendance Record binding on Controlled Correction!
        const rfBinding = validateRejectFullPreviewAndTargetBinding(req, stored);
        if (rfBinding.ok === false) {
          return {
            ok: false,
            httpStatus: rfBinding.httpStatus,
            errorCode: rfBinding.errorCode,
            message: rfBinding.message,
            latestTicket: rfBinding.latestTicket,
            isDemoSimulated: true,
          };
        }
      }
      if (isAdhocTicketClassification(stored) && req.decisionCode === "APPROVE") {
        if (!hasValidAdhocContext(stored)) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              "Thiếu ngữ cảnh nghiệp vụ Ca đột xuất (adhoc context). Không thể điều chỉnh sang Duyệt chốt công.",
            isDemoSimulated: true,
          };
        }
        const lc = resolveAdhocLifecycleEligibility(stored);
        if (!lc.isActionable) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "ADHOC_LIFECYCLE_ACTIVE",
            message:
              lc.reason ||
              "Ca đột xuất chưa đủ điều kiện vòng đời kết thúc để điều chỉnh sang Duyệt chốt công.",
            isDemoSimulated: true,
          };
        }
        const activePolicy = this.getAdhocQaPolicyConfig();
        if (
          activePolicy.presetId === "UNVERIFIED_UNAVAILABLE" ||
          activePolicy.policyProvenance === "UNVERIFIED_UNAVAILABLE" ||
          activePolicy.earlyInThresholdMinutes === null ||
          activePolicy.lateInThresholdMinutes === null ||
          activePolicy.earlyOutThresholdMinutes === null ||
          activePolicy.lateOutThresholdMinutes === null
        ) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "ADHOC_POLICY_UNVERIFIED",
            message: `Chưa có cấu hình ngưỡng thời gian hiệu lực cho chi nhánh ${stored.employee.branchName}. Không thể điều chỉnh sang Duyệt chốt công.`,
            isDemoSimulated: true,
          };
        }
        const baseline = stored.adhoc.standardBaseline;
        const ev = stored.adhoc.postHocEvaluation;
        if (!baseline || !ev || baseline.standardTimeStatus !== "CONFIRMED") {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              "Không thể điều chỉnh sang Duyệt chốt công khi phiếu Ca đột xuất chưa hoàn tất Thiết lập giờ công chuẩn (Bước 1).",
            isDemoSimulated: true,
          };
        }
        const liveFingerprint = computeAdhocCalculationFingerprint({
          ticket: stored,
          baseline,
          policy: activePolicy,
        });
        if (
          ev.dependencyFingerprint !== liveFingerprint ||
          (req.expectedEvaluationId && req.expectedEvaluationId !== ev.evaluationId) ||
          (typeof req.expectedEvaluationVersion === "number" &&
            req.expectedEvaluationVersion !== ev.evaluationVersion) ||
          (req.expectedDependencyFingerprint &&
            req.expectedDependencyFingerprint !== ev.dependencyFingerprint)
        ) {
          return {
            ok: false,
            httpStatus: 409,
            errorCode: "STALE_ADHOC_EVALUATION",
            message:
              "Phiên bản hậu kiểm hoặc cấu hình chính sách của ca đột xuất đã thay đổi. Không thể khôi phục quyết định duyệt từ phiên bản cũ.",
            latestTicket: deepClone(stored),
            isDemoSimulated: true,
          };
        }
        const evalItems = stored.items.filter(
          (it) => it.evaluationVersion === ev.evaluationVersion
        );
        const hasUnsubmittedBlocked = evalItems.some(
          (it) =>
            (it.submissionSituation ?? "NO_SUBMISSION") === "NO_SUBMISSION" &&
            activePolicy.unsubmittedItemAuthority === "UNAVAILABLE_BLOCKED"
        );
        if (hasUnsubmittedBlocked) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "ADHOC_POLICY_UNVERIFIED",
            message:
              "Chính sách hiện tại không cho phép chốt công khi còn hạng mục chưa có giải trình/bằng chứng từ nhân viên.",
            isDemoSimulated: true,
          };
        }
        const hasUnresolved = evalItems.some(
          (it) => !it.itemDecision || it.itemDecision.decisionType === "PENDING"
        );
        if (hasUnresolved) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              "Không thể điều chỉnh sang Duyệt chốt công khi vẫn còn hạng mục hậu kiểm Bước 2 chưa có quyết định.",
            isDemoSimulated: true,
          };
        }

        // Revalidate current Evidence / OT / Missing-Out authority on isolated read-only items (F01 §2.4)
        let restoredAdj = 0;
        let restoredOt = 0;
        let restoredOutIso: string | null = null;
        let restoredOutDisplay: string | null = null;

        for (const it of evalItems) {
          const dt = it.itemDecision?.decisionType;
          const sit = it.submissionSituation ?? "NO_SUBMISSION";
          if (dt === "APPROVE_EXPLANATION" && sit === "EVIDENCE_EXCEPTION") {
            const adjCheck = resolveAdhocItemEvidenceAdjustment(it);
            if (adjCheck.ok === false) {
              return {
                ok: false,
                httpStatus: 422,
                errorCode: adjCheck.errorCode,
                message: adjCheck.message,
                isDemoSimulated: true,
              };
            }
            if (adjCheck.isApplicable) {
              restoredAdj += adjCheck.authorizedMinutes;
            }
          } else if (dt === "REGULARIZE_MISSING_OUT") {
            const gate = resolveAdhocItemEvidenceGate(it, stored.id);
            if (!gate.canRenderApprovedOutControls || !it.itemDecision?.approvedOutIso) {
              return {
                ok: false,
                httpStatus: 422,
                errorCode: "VALIDATION_ERROR",
                message:
                  gate.reason ||
                  "Bằng chứng hợp thức hóa giờ chấm ra không còn hợp lệ để điều chỉnh sang Duyệt chốt công.",
                isDemoSimulated: true,
              };
            }
            const reconCheck = validateAdhocApprovedOutReconciliationState({
              ticket: stored,
              item: it,
              evaluationVersion: ev.evaluationVersion,
            });
            if (reconCheck.ok === false) {
              return {
                ok: false,
                httpStatus: reconCheck.errorCode === "STALE_ADHOC_EVALUATION" ? 409 : 422,
                errorCode: reconCheck.errorCode,
                message: reconCheck.message,
                latestTicket:
                  reconCheck.errorCode === "STALE_ADHOC_EVALUATION"
                    ? deepClone(stored)
                    : undefined,
                isDemoSimulated: true,
              };
            }
            restoredOutIso = it.itemDecision.approvedOutIso;
            restoredOutDisplay = it.itemDecision.approvedOutDisplay ?? null;
          } else if (dt === "OT_APPROVED" && it.itemType === "LATE_OUT_OT") {
            restoredOt = it.eligibleOtMinutes ?? ev.eligibleOtMinutes ?? 0;
          }
        }

        // Validate candidate readiness on isolated deep clone (NEVER mutate stored!)
        const probeCandidate = deepClone(stored);
        const probeEv = probeCandidate.adhoc!.postHocEvaluation!;
        let restoredPayableEndIso = probeEv.payableEndCandidateIso;
        let restoredPayableEndDisplay = probeEv.payableEndCandidateDisplay;
        let restoredCandidateMinutes = probeEv.candidatePayableIntervalMinutes;

        if (restoredOutIso) {
          probeEv.resolvedApprovedOutIso = restoredOutIso;
          probeEv.resolvedApprovedOutDisplay = restoredOutDisplay;
          const recomp = recomputeAdhocCandidateForResolvedOut({
            payableStartCandidateIso: probeEv.payableStartCandidateIso,
            approvedOutIso: restoredOutIso,
            baseline,
            policy: activePolicy,
          });
          if (recomp.ok === false) {
            return {
              ok: false,
              httpStatus: 422,
              errorCode: recomp.errorCode,
              message: recomp.message,
              isDemoSimulated: true,
            };
          }
          restoredPayableEndIso = recomp.payableEndCandidateIso;
          restoredPayableEndDisplay = recomp.payableEndCandidateDisplay;
          restoredCandidateMinutes = recomp.candidatePayableIntervalMinutes;
          probeEv.payableEndCandidateIso = restoredPayableEndIso;
          probeEv.payableEndCandidateDisplay = restoredPayableEndDisplay;
          probeEv.candidatePayableIntervalMinutes = restoredCandidateMinutes;
        }

        const readiness = evaluateAdhocFinalizationReadiness(probeCandidate, activePolicy);
        if (!readiness.canFinalizeApprove) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: readiness.blockerErrorCode || "VALIDATION_ERROR",
            message:
              readiness.blockerMessage ||
              "Chưa đủ mốc giờ chính thức hoặc khoảng tính công hợp lệ để điều chỉnh sang Duyệt chốt công.",
            isDemoSimulated: true,
          };
        }

        adhocCorrectionRestore = {
          stagedEvidenceAdjustmentMinutes: restoredAdj,
          recordedOtMinutes: restoredOt,
          resolvedApprovedOutIso: restoredOutIso,
          resolvedApprovedOutDisplay: restoredOutDisplay,
          payableEndCandidateIso: restoredPayableEndIso,
          payableEndCandidateDisplay: restoredPayableEndDisplay,
          candidatePayableIntervalMinutes: restoredCandidateMinutes,
        };
      }
    } else {
      if (stored.status !== "PENDING") {
        return {
          ok: false,
          httpStatus: 409,
          errorCode: "TERMINAL_TICKET",
          message: "Ticket đã ở trạng thái kết thúc, không thể duyệt lại.",
          latestTicket: deepClone(stored),
          isDemoSimulated: true,
        };
      }

      if (isAdhocTicketClassification(stored) && req.decisionCode === "REJECT_DEVIATION_ONLY") {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            "Phiếu Ca đột xuất không hỗ trợ Từ chối yêu cầu ghi nhận ca bổ sung (REJECT_DEVIATION_ONLY). Vui lòng xử lý từ chối ngoại lệ ở từng hạng mục Bước 2 hoặc chọn Từ chối toàn bộ công ca.",
          isDemoSimulated: true,
        };
      }

      const isStoredMissingOut =
        stored.violationType === "MISSING_CHECK_OUT" ||
        stored.violationType === "MISSING_CHECK_OUT_SYSTEM_CLOSED";
      const isStoredMissingBoth = stored.violationType === "MISSING_BOTH";

      if (
        (stored.violationType === "MISSING_CHECK_IN" || isStoredMissingOut || isStoredMissingBoth) &&
        stored.attendance.shiftLifecycleState === "ACTIVE_SHIFT"
      ) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: isStoredMissingOut
            ? "ACTIVE_SHIFT_MISSING_CHECKOUT_NOT_APPROVABLE"
            : "ACTIVE_SHIFT_MISSING_CHECKIN_NOT_APPROVABLE",
          message: isStoredMissingBoth
            ? "Ca làm việc đang diễn ra (chưa kết ca). Không thể duyệt hoặc từ chối Ticket Thiếu cả vào & ra khi ca chưa kết thúc."
            : isStoredMissingOut
            ? "Ca làm việc đang diễn ra (chưa kết ca). Không thể duyệt hoặc từ chối Ticket Thiếu chấm ra khi ca chưa kết thúc."
            : "Ca làm việc đang diễn ra (chưa kết ca). Không thể duyệt hoặc từ chối Ticket Thiếu chấm vào khi ca chưa kết thúc.",
          isDemoSimulated: true,
        };
      }

      if (isAdhocTicketClassification(stored) && req.decisionCode === "APPROVE") {
        if (!hasValidAdhocContext(stored) || eligibility.adhocMissingContextBlocked) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              eligibility.adhocMissingContextBlockedReason ||
              "Thiếu ngữ cảnh nghiệp vụ Ca đột xuất (adhoc context). Không thể phê duyệt hoặc bỏ qua quy trình hậu kiểm.",
            isDemoSimulated: true,
          };
        }
        if (eligibility.adhocLifecycleBlocked) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "ADHOC_LIFECYCLE_ACTIVE",
            message:
              eligibility.adhocLifecycleBlockedReason ||
              "Ca đột xuất chưa đủ điều kiện vòng đời kết thúc để chốt công.",
            isDemoSimulated: true,
          };
        }
        if (eligibility.adhocPolicyUnverifiedBlocked || eligibility.adhocUnsubmittedItemBlocked) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "ADHOC_POLICY_UNVERIFIED",
            message:
              eligibility.adhocPolicyBlockedReason ||
              eligibility.adhocUnsubmittedItemBlockedReason ||
              "Chưa có cấu hình ngưỡng thời gian hoặc thẩm quyền xử lý hiệu lực cho chi nhánh.",
            isDemoSimulated: true,
          };
        }
        const ev = stored.adhoc.postHocEvaluation;
        const baseline = stored.adhoc.standardBaseline;
        if (!baseline || !ev || baseline.standardTimeStatus !== "CONFIRMED") {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              eligibility.approveDisabledReason ||
              "Vui lòng hoàn tất Thiết lập Giờ làm việc chuẩn (Bước 1) trước khi Duyệt chốt công.",
            isDemoSimulated: true,
          };
        }
        const activePolicy = this.getAdhocQaPolicyConfig();
        const liveFingerprint = computeAdhocCalculationFingerprint({
          ticket: stored,
          baseline,
          policy: activePolicy,
        });
        if (
          ev.dependencyFingerprint !== liveFingerprint ||
          (req.expectedEvaluationId && req.expectedEvaluationId !== ev.evaluationId) ||
          (typeof req.expectedEvaluationVersion === "number" &&
            req.expectedEvaluationVersion !== ev.evaluationVersion) ||
          (req.expectedDependencyFingerprint &&
            req.expectedDependencyFingerprint !== ev.dependencyFingerprint)
        ) {
          return {
            ok: false,
            httpStatus: 409,
            errorCode: "STALE_ADHOC_EVALUATION",
            message:
              "Phiên bản hậu kiểm ca đột xuất đã thay đổi hoặc hết hiệu lực. Vui lòng cập nhật lại từ dữ liệu mới nhất.",
            latestTicket: deepClone(stored),
            isDemoSimulated: true,
          };
        }
        const evalMissingOutItem = stored.items.find(
          (it) =>
            it.evaluationVersion === ev.evaluationVersion &&
            it.direction === "OUT" &&
            (it.itemType === "EMBEDDED_MISSING_OUT" || it.itemType === "MISSING_OUT") &&
            it.itemDecision?.decisionType === "REGULARIZE_MISSING_OUT"
        );
        if (evalMissingOutItem) {
          const reconCheck = validateAdhocApprovedOutReconciliationState({
            ticket: stored,
            item: evalMissingOutItem,
            evaluationVersion: ev.evaluationVersion,
          });
          if (reconCheck.ok === false) {
            return {
              ok: false,
              httpStatus: reconCheck.errorCode === "STALE_ADHOC_EVALUATION" ? 409 : 422,
              errorCode: reconCheck.errorCode,
              message: reconCheck.message,
              latestTicket:
                reconCheck.errorCode === "STALE_ADHOC_EVALUATION"
                  ? deepClone(stored)
                  : undefined,
              isDemoSimulated: true,
            };
          }
        }
        const readiness = evaluateAdhocFinalizationReadiness(stored, activePolicy);
        if (req.decisionCode === "APPROVE" && !readiness.canFinalizeApprove) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: readiness.blockerErrorCode || "VALIDATION_ERROR",
            message:
              eligibility.approveDisabledReason ||
              readiness.blockerMessage ||
              "Chưa đủ điều kiện Duyệt chốt công ca đột xuất.",
            isDemoSimulated: true,
          };
        }
      }

      if (req.decisionCode === "APPROVE" && !eligibility.canApprove) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message: eligibility.approveDisabledReason || "Ticket không đủ điều kiện phê duyệt.",
          isDemoSimulated: true,
        };
      }
      if (req.decisionCode === "SETUP_AND_POST_AUDIT") {
        if (isAdhocTicketClassification(stored)) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              "Ca đột xuất sử dụng quy trình 2 bước (Bước 1: Thiết lập giờ chuẩn & Hậu kiểm → Bước 2: Duyệt chốt công). Không cho phép bỏ qua sang APPROVED.",
            isDemoSimulated: true,
          };
        }
        if (!eligibility.canSetupAndPostAudit) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              eligibility.setupPostAuditDisabledReason ||
              "Không thể thực hiện Thiết lập & Qua bước hậu kiểm.",
            isDemoSimulated: true,
          };
        }
      }
      if (req.decisionCode === "REJECT_DEVIATION_ONLY" && !eligibility.canRejectDeviationOnly) {
        return {
          ok: false,
          httpStatus: 403,
          errorCode: "UNAUTHORIZED_ACTION",
          message:
            eligibility.rejectDeviationDisabledReason ||
            "Không có quyền từ chối phần ngoại lệ.",
          isDemoSimulated: true,
        };
      }
      if (req.decisionCode === "REJECT_FULL_TICKET") {
        if (isAdhocTicketClassification(stored) && eligibility.adhocLifecycleBlocked) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "ADHOC_LIFECYCLE_ACTIVE",
            message:
              eligibility.adhocLifecycleBlockedReason ||
              "Ca đột xuất vẫn đang diễn ra. Vui lòng xử lý sau khi ca kết thúc.",
            isDemoSimulated: true,
          };
        }
        if (isAdhocTicketClassification(stored)) {
          const evCheck = stored.adhoc?.postHocEvaluation;
          if (
            evCheck &&
            ((req.expectedEvaluationId && req.expectedEvaluationId !== evCheck.evaluationId) ||
              (typeof req.expectedEvaluationVersion === "number" &&
                req.expectedEvaluationVersion !== evCheck.evaluationVersion) ||
              (req.expectedDependencyFingerprint &&
                req.expectedDependencyFingerprint !== evCheck.dependencyFingerprint))
          ) {
            return {
              ok: false,
              httpStatus: 409,
              errorCode: "STALE_ADHOC_EVALUATION",
              message:
                "Phiên bản hậu kiểm ca đột xuất đã thay đổi so với bản xem trước. Vui lòng tải lại trước khi xác nhận từ chối.",
              latestTicket: deepClone(stored),
              isDemoSimulated: true,
            };
          }
        }
        if (!eligibility.canRejectFullTicket) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              eligibility.rejectFullDisabledReason ||
              "Ticket không đủ điều kiện Từ chối toàn bộ công ca.",
            isDemoSimulated: true,
          };
        }
        // FINAL-F01: Mandatory Reject Full preview confirmation & exact target Attendance Record binding!
        const rfBinding = validateRejectFullPreviewAndTargetBinding(req, stored);
        if (rfBinding.ok === false) {
          return {
            ok: false,
            httpStatus: rfBinding.httpStatus,
            errorCode: rfBinding.errorCode,
            message: rfBinding.message,
            latestTicket: rfBinding.latestTicket,
            isDemoSimulated: true,
          };
        }
        if (!trimmedReason) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message: "Bắt buộc nhập lý do từ chối toàn bộ công ca trước khi xác nhận.",
            isDemoSimulated: true,
          };
        }
      }
    }

    // 6. Specific business rule validations on APPROVE (shared across Normal & Controlled Correction — FINAL-F02)
    const isStoredMissingOut =
      stored.violationType === "MISSING_CHECK_OUT" ||
      stored.violationType === "MISSING_CHECK_OUT_SYSTEM_CLOSED";

    let validatedMissingIn:
      | {
          ok: true;
          normalizedIso: string;
          displayDateTime: string;
          displayTimeOnly: string;
        }
      | null = null;

    let validatedMissingOut:
      | {
          ok: true;
          normalizedIso: string;
          displayDateTime: string;
          displayTimeOnly: string;
        }
      | null = null;

    let validatedSecurityTime:
      | {
          ok: true;
          normalizedIso: string;
          displayDateTime: string;
          displayTimeOnly: string;
        }
      | null = null;

    if (req.decisionCode === "APPROVE") {
      // General Evidence Gate validation for non-Travel, non-Adhoc EVIDENCE_EXCEPTION tickets (FINAL-F02 / CC-08)
      if (
        !stored.travel &&
        !isAdhocTicketClassification(stored) &&
        stored.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION"
      ) {
        const generalEvGate = resolveEvidenceGateStatus(stored);
        if (!generalEvGate.isRegularizationEligible) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              generalEvGate.reason ||
              stored.exceptionClaim.regularizationIneligibleReason ||
              "Bằng chứng đính kèm không hợp lệ hoặc không khả dụng. Không thể phê duyệt ngoại lệ.",
            isDemoSimulated: true,
          };
        }
      }

      // Missing Check-In Regularization & Evidence Gate validation (R1.1.1.6 F01 & F02)
      if (stored.violationType === "MISSING_CHECK_IN") {
        const evidenceGate = resolveEvidenceGateStatus(stored);
        if (!evidenceGate.isRegularizationEligible) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              evidenceGate.reason ||
              "Bằng chứng chưa đủ điều kiện hợp thức hóa giờ chấm vào.",
            isDemoSimulated: true,
          };
        }
        const timeCheck = validateMissingCheckInApprovedTime({
          approvedInDateTimeIso: req.approvedInDateTimeIso,
          workDateIso: stored.attendance.workDateIso,
          rawActualOutIso: stored.attendance.rawActualOutIso,
          rawActualOutTime: stored.rawAttendanceFacts.rawActualOutTime,
        });
        if (timeCheck.ok === false) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message: timeCheck.message,
            isDemoSimulated: true,
          };
        }
        validatedMissingIn = timeCheck;
      }

      // Missing Check-Out Regularization & Evidence Gate validation (R1.1.1.7 F01, F02 & F03)
      if (isStoredMissingOut) {
        const evidenceGate = resolveEvidenceGateStatus(stored);
        if (!evidenceGate.isRegularizationEligible) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              evidenceGate.reason ||
              "Bằng chứng chưa đủ điều kiện hợp thức hóa giờ chấm ra.",
            isDemoSimulated: true,
          };
        }
        const timeCheck = validateMissingPunchApprovedTime({
          direction: "MISSING_OUT",
          approvedDateTimeIso: req.approvedOutDateTimeIso,
          workDateIso: stored.attendance.workDateIso,
          counterpartRawIso: stored.attendance.rawActualInIso,
          counterpartRawTime: stored.rawAttendanceFacts.rawActualInTime,
        });
        if (timeCheck.ok === false) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message: timeCheck.message,
            isDemoSimulated: true,
          };
        }
        validatedMissingOut = timeCheck;
      }

      // Missing Both Dual-Direction Regularization & Evidence Gate validation (R1.1.1.10 F02 & F03)
      if (stored.violationType === "MISSING_BOTH") {
        const evidenceGate = resolveEvidenceGateStatus(stored);
        if (
          stored.exceptionClaim.submissionMode !== "EVIDENCE_EXCEPTION" ||
          !evidenceGate.isRegularizationEligible
        ) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              evidenceGate.reason ||
              "Bằng chứng chưa đủ điều kiện hợp thức hóa giờ chấm vào & ra.",
            isDemoSimulated: true,
          };
        }
        const bothCheck = validateMissingBothApprovedTimes({
          approvedInDateTimeIso: req.approvedInDateTimeIso,
          approvedOutDateTimeIso: req.approvedOutDateTimeIso,
          workDateIso: stored.attendance.workDateIso,
        });
        if (bothCheck.ok === false) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message: bothCheck.message,
            isDemoSimulated: true,
          };
        }
        validatedMissingIn = { ok: true, ...bothCheck.approvedIn };
        validatedMissingOut = { ok: true, ...bothCheck.approvedOut };
      }

      // Security Ticket Approval Resolution & Evidence Gate validation (R1.1.1.11 F01)
      if (stored.security) {
        const evidenceGate = resolveEvidenceGateStatus(stored);
        if (
          stored.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION" &&
          !evidenceGate.isRegularizationEligible
        ) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              evidenceGate.reason ||
              "Bằng chứng chưa đủ điều kiện hợp thức hóa lần chấm công bị chặn bảo mật.",
            isDemoSimulated: true,
          };
        }
        const hasValidRaw = hasValidRawPunchForSecurityAction(stored);
        const isSecOut = stored.security.attendanceAction === "CHECK_OUT";
        const submittedManualTimeIso = isSecOut
          ? req.approvedOutDateTimeIso
          : req.approvedInDateTimeIso;
        if (hasValidRaw && Boolean(submittedManualTimeIso && submittedManualTimeIso.trim())) {
          return {
            ok: false,
            httpStatus: 409,
            errorCode: "STALE_TICKET_CONFLICT",
            message:
              "Dữ liệu chấm công thực tế đã cập nhật (đã có giờ chấm công hợp lệ cho hành động này). Vui lòng tải lại và xem lại xác nhận trước khi duyệt.",
            latestTicket: deepClone(stored),
            isDemoSimulated: true,
          };
        }
        if (!hasValidRaw) {
          const timeCheck = validateSecurityApprovedTime({
            attendanceAction: stored.security.attendanceAction,
            approvedDateTimeIso: submittedManualTimeIso,
            workDateIso: stored.attendance.workDateIso,
            counterpartRawIso: isSecOut
              ? stored.attendance.rawActualInIso
              : stored.attendance.rawActualOutIso,
            counterpartRawTime: isSecOut
              ? stored.rawAttendanceFacts.rawActualInTime
              : stored.rawAttendanceFacts.rawActualOutTime,
          });
          if (timeCheck.ok === false) {
            return {
              ok: false,
              httpStatus: 422,
              errorCode: "VALIDATION_ERROR",
              message: timeCheck.message,
              isDemoSimulated: true,
            };
          }
          validatedSecurityTime = timeCheck;
        }
      }

      // OT All-or-None validation (mandatory boolean selection + unresolved Eligible OT guard)
      if (stored.violationType === "LATE_OUT_OT" && stored.deviation?.otEligible) {
        if (typeof req.otApproved !== "boolean") {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message: "Vui lòng chọn rõ Có tính OT hoặc Không tính OT trước khi xác nhận duyệt.",
            isDemoSimulated: true,
          };
        }
        const otMetrics = resolveTicketOtMetrics(stored);
        if (req.otApproved === true && otMetrics.eligibleOtMinutes === null) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              "Chưa xác định thời gian OT đủ điều kiện do thiếu cấu hình ngưỡng chính sách hiệu lực. Không thể duyệt ghi nhận OT.",
            isDemoSimulated: true,
          };
        }
      }

      // Travel Claim-or-Zero independent component, boundary, ceiling, Incident Evidence & Preview snapshot validation (R1.1.1.11.5 F04)
      if (stored.travel) {
        const tr = stored.travel;
        if (
          tr.boundaryMissingBlocked ||
          tr.derivedActualAbsenceMinutes === null ||
          !tr.actualCheckOutAtA ||
          !tr.actualCheckInAtB
        ) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              tr.boundaryBlockedReason ||
              "Thiếu mốc chấm công thực tế tại chi nhánh đi hoặc chi nhánh đến. Chưa đủ điều kiện chốt thời gian di chuyển.",
            isDemoSimulated: true,
          };
        }
        if (
          tr.claimedNormalTravelMinutes < 0 ||
          tr.claimedIncidentExceptionMinutes < 0 ||
          tr.claimedNormalTravelMinutes + tr.claimedIncidentExceptionMinutes >
            tr.derivedActualAbsenceMinutes
        ) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              "Tổng phút đề nghị vượt quá thời gian di chuyển thực tế hợp lệ giữa hai mốc chấm.",
            isDemoSimulated: true,
          };
        }
        if (
          req.travelNormalDecision !== "APPROVED_CLAIMED" &&
          req.travelNormalDecision !== "REJECTED_ZERO"
        ) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              "Vui lòng chọn quyết định cho thành phần Di chuyển thông thường (Duyệt theo đề nghị hoặc Từ chối 0p).",
            isDemoSimulated: true,
          };
        }
        if (
          tr.claimedIncidentExceptionMinutes > 0 &&
          req.travelIncidentDecision !== "APPROVED_CLAIMED" &&
          req.travelIncidentDecision !== "REJECTED_ZERO"
        ) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              "Vui lòng chọn quyết định độc lập cho thành phần Ngoại lệ sự cố di chuyển (Duyệt theo đề nghị hoặc Từ chối 0p).",
            isDemoSimulated: true,
          };
        }
        if (
          tr.claimedIncidentExceptionMinutes > 0 &&
          req.travelIncidentDecision === "APPROVED_CLAIMED"
        ) {
          const evGate = resolveEvidenceGateStatus(stored);
          if (
            stored.exceptionClaim.submissionMode !== "EVIDENCE_EXCEPTION" ||
            !evGate.isRegularizationEligible
          ) {
            return {
              ok: false,
              httpStatus: 422,
              errorCode: "VALIDATION_ERROR",
              message:
                evGate.reason ||
                "Thành phần Ngoại lệ sự cố di chuyển yêu cầu bằng chứng hợp lệ trước khi duyệt.",
              isDemoSimulated: true,
            };
          }
        }
        const resolvedIncDecision: "APPROVED_CLAIMED" | "REJECTED_ZERO" | "NOT_APPLICABLE" =
          tr.claimedIncidentExceptionMinutes > 0
            ? (req.travelIncidentDecision as "APPROVED_CLAIMED" | "REJECTED_ZERO")
            : "NOT_APPLICABLE";
        const expectedSig = buildTravelPreviewDecisionSignature({
          version: stored.version,
          decisionCode: "APPROVE",
          normalDecision: req.travelNormalDecision,
          incidentDecision: resolvedIncDecision,
        });
        // FINAL-F04: Mandatory Travel Preview-to-Commit binding — never skipped when fields are omitted!
        if (
          req.expectedTravelNormalDecision !== "APPROVED_CLAIMED" &&
          req.expectedTravelNormalDecision !== "REJECTED_ZERO"
        ) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              "Thiếu xác nhận bản xem trước cho quyết định Di chuyển thông thường (expectedTravelNormalDecision). Vui lòng mở bản xem trước trước khi xác nhận.",
            isDemoSimulated: true,
          };
        }
        if (
          req.expectedTravelIncidentDecision !== "APPROVED_CLAIMED" &&
          req.expectedTravelIncidentDecision !== "REJECTED_ZERO" &&
          req.expectedTravelIncidentDecision !== "NOT_APPLICABLE"
        ) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              "Thiếu xác nhận bản xem trước cho quyết định Ngoại lệ sự cố di chuyển (expectedTravelIncidentDecision). Vui lòng mở bản xem trước trước khi xác nhận.",
            isDemoSimulated: true,
          };
        }
        if (!isValidTravelPreviewDecisionSignatureFormat(req.previewDecisionSignature)) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message:
              "Thiếu hoặc không hợp lệ chữ ký xác nhận bản xem trước di chuyển (previewDecisionSignature). Vui lòng mở bản xem trước trước khi xác nhận.",
            isDemoSimulated: true,
          };
        }
        if (
          req.expectedTravelNormalDecision !== req.travelNormalDecision ||
          req.expectedTravelIncidentDecision !== resolvedIncDecision ||
          req.previewDecisionSignature !== expectedSig
        ) {
          return {
            ok: false,
            httpStatus: 409,
            errorCode: "STALE_TICKET_CONFLICT",
            message:
              "Quyết định thành phần di chuyển hoặc phiên bản Ticket đã thay đổi so với bản xem trước. Vui lòng xem lại bản xem trước mới trước khi xác nhận.",
            latestTicket: deepClone(stored),
            isDemoSimulated: true,
          };
        }
      }
    }

    // 7. Apply authoritative state transition on isolated candidate draft (F01: NEVER mutate stored prior to commit; NEVER mutate rawAttendanceFacts!)
    const working = deepClone(stored);
    const nowStr = this.formatCurrentBusinessNow();
    const previousStatus = working.status;
    const previousDecision = working.currentDecision?.decisionLabel || null;
    const previousDecisionCode = working.currentDecision?.decisionCode ?? null;
    const beforeSnapshot = formatDecisionSnapshot(working);

    let newStatus: ManagerTicketStatus = "APPROVED";
    let decisionLabel = "Đã duyệt (APPROVE)";
    let actionType: AuditEntry["actionType"] = "APPROVED";
    let shouldAddNonPayableRecordId: string | null = null;
    let shouldDeleteNonPayableRecordId: string | null = null;

    if (
      req.isControlledCorrection &&
      previousDecisionCode === "REJECT_FULL_TICKET" &&
      req.decisionCode !== "REJECT_FULL_TICKET" &&
      working.attendance.attendanceRecordId
    ) {
      shouldDeleteNonPayableRecordId = working.attendance.attendanceRecordId;
      // Clear stale 0h Non-Payable override cleanly without hardcoding 395m/400m (SC-22 Controlled Correction)
      if (!working.travel) {
        working.attendance.currentPayableMinutes = null;
        working.attendance.payableResolutionState = "PENDING_REGULARIZATION";
        working.attendance.payableProvenance = "PENDING_REGULARIZATION";
        working.attendance.payableIsAuthoritative = false;
        working.attendance.currentPayableLabel =
          "Đã gỡ bỏ Từ chối toàn bộ công ca (Chờ hệ thống tính công xác nhận)";
      }
    }

    if (adhocCorrectionRestore && working.adhoc?.postHocEvaluation) {
      const evRestore = working.adhoc.postHocEvaluation;
      evRestore.stagedEvidenceAdjustmentMinutes =
        adhocCorrectionRestore.stagedEvidenceAdjustmentMinutes;
      evRestore.recordedOtMinutes = adhocCorrectionRestore.recordedOtMinutes;
      evRestore.resolvedApprovedOutIso = adhocCorrectionRestore.resolvedApprovedOutIso;
      evRestore.resolvedApprovedOutDisplay = adhocCorrectionRestore.resolvedApprovedOutDisplay;
      evRestore.payableEndCandidateIso = adhocCorrectionRestore.payableEndCandidateIso;
      evRestore.payableEndCandidateDisplay = adhocCorrectionRestore.payableEndCandidateDisplay;
      evRestore.candidatePayableIntervalMinutes =
        adhocCorrectionRestore.candidatePayableIntervalMinutes;
    }

    let committedRejectFullImpact: CommittedRejectFullImpact | null = null;

    if (req.decisionCode === "REJECT_DEVIATION_ONLY") {
      newStatus = "REJECTED";
      const isWorkingMissingBoth = working.violationType === "MISSING_BOTH";
      const isWorkingReasonOnly = working.exceptionClaim.submissionMode === "REASON_ONLY";
      decisionLabel = working.travel
        ? "Đã từ chối toàn bộ đề nghị di chuyển (0 phút)"
        : working.adhoc
        ? "Từ chối yêu cầu ghi nhận ca bổ sung"
        : working.security
        ? `${getSecurityRejectDeviationLabel(working.security.violationType)}`
        : working.violationType === "MISSING_CHECK_IN"
        ? "Từ chối hợp thức hóa chấm vào"
        : isStoredMissingOut
        ? "Từ chối hợp thức hóa chấm ra"
        : isWorkingMissingBoth && !isWorkingReasonOnly
        ? "Từ chối hợp thức hóa chấm vào & ra (REJECT_DEVIATION_ONLY)"
        : isWorkingMissingBoth
        ? "Từ chối giải trình (REJECT_DEVIATION_ONLY)"
        : isWorkingReasonOnly
        ? "Từ chối giải trình"
        : working.violationType === "LATE_OUT_OT"
        ? "Từ chối ghi nhận OT"
        : "Từ chối phần ngoại lệ";
      actionType = "REJECTED_DEVIATION_ONLY";
      if (working.violationType === "MISSING_CHECK_IN") {
        // Leave Missing In unresolved, preserve Raw Actual Out, never apply NON_PAYABLE override
        working.attendance.approvedInTime = null;
        working.attendance.approvedInIso = null;
        working.attendance.currentPayableLabel =
          "Chưa hợp thức hóa (Thiếu chấm vào · Xử lý theo chính sách hiện hành)";
      }
      if (isStoredMissingOut) {
        // Leave Missing Out unresolved, preserve Raw Actual In, never apply NON_PAYABLE override
        working.attendance.approvedOutTime = null;
        working.attendance.approvedOutIso = null;
        working.attendance.currentPayableLabel =
          "Chưa hợp thức hóa (Thiếu chấm ra · Xử lý theo chính sách hiện hành)";
      }
      if (isWorkingMissingBoth) {
        // Both Raw In and Raw Out are missing; keep Approved In/Out null and preserve unfabricated payable
        working.attendance.approvedInTime = null;
        working.attendance.approvedInIso = null;
        working.attendance.approvedOutTime = null;
        working.attendance.approvedOutIso = null;
        if (working.attendance.currentPayableMinutes === 0) {
          working.attendance.currentPayableMinutes = 0;
          working.attendance.currentPayableLabel =
            "0 giờ — Đã từ chối giải trình (chưa đủ điều kiện ghi nhận công)";
        } else {
          working.attendance.currentPayableMinutes = null;
          working.attendance.currentPayableLabel =
            "Chưa hợp thức hóa (Thiếu cả vào & ra · Không tự động tính công)";
        }
      }
      if (working.violationType === "LATE_OUT_OT" && working.deviation) {
        working.deviation.otApproved = false;
        working.deviation.recordedOtMinutes = 0;
        const baseRegular =
          working.attendance.currentPayableMinutes !== null
            ? formatDurationVietnamese(working.attendance.currentPayableMinutes)
            : formatPayableDisplayLabel(working.attendance.currentPayableLabel);
        working.attendance.currentPayableLabel = `${baseRegular} công ca chuẩn · Từ chối ghi nhận OT (0 phút)`;
      }
      if (working.security) {
        const isSecOut = working.security.attendanceAction === "CHECK_OUT";
        const hasValidRaw = hasValidRawPunchForSecurityAction(working);
        const existingRaw = isSecOut
          ? working.rawAttendanceFacts.rawActualOutTime
          : working.rawAttendanceFacts.rawActualInTime;
        // Never create Approved Time from a rejected Security Ticket; never mutate Raw Actual or apply NON_PAYABLE
        if (isSecOut) {
          working.attendance.approvedOutTime = null;
          working.attendance.approvedOutIso = null;
        } else {
          working.attendance.approvedInTime = null;
          working.attendance.approvedInIso = null;
        }
        working.security.securityCheckState = "FAILED";
        working.security.globalSecurityBypassGranted = false;
        working.security.approvedTimeSource = null;
        working.security.securityResolutionStatus = "REJECTED";
        working.security.securityResolutionLabel = getSecurityRejectDeviationLabel(
          working.security.violationType
        );
        working.security.attendanceActionResolutionStatus = hasValidRaw
          ? "REJECTED_EXISTING_PUNCH_PRESERVED"
          : "REJECTED_NO_PUNCH_CREATED";
        working.security.attendanceActionResolutionLabel = hasValidRaw && existingRaw
          ? `Không tạo giờ duyệt bổ sung · Bảo toàn ${isSecOut ? "Check-Out" : "Check-In"} thực tế (${existingRaw})`
          : `Không tạo ${isSecOut ? "Approved Check-Out" : "Approved Check-In"} từ Ticket này`;
        const rejectDevResolution = resolveSecurityNextActionGuidance({
          ticket: working,
          decisionCode: "REJECT_DEVIATION_ONLY",
          evaluationTimeIso: req.evaluationTimeIso,
          securityRequirementsSatisfied: req.securityRequirementsSatisfied,
          effectiveTimeWindowPermitsAction: req.effectiveTimeWindowPermitsAction,
          policyAllowsNormalAction: req.policyAllowsNormalAction,
        });
        working.security.nextActionGuidance = rejectDevResolution.guidance;
        working.attendance.currentPayableLabel = hasValidRaw && existingRaw
          ? `Đã từ chối hợp thức hóa bảo mật · Bảo toàn giờ thực tế (${existingRaw})`
          : `Đã từ chối hợp thức hóa bảo mật · Không tạo ${isSecOut ? "Approved Check-Out" : "Approved Check-In"} (không tự động áp dụng NON_PAYABLE)`;
      }
      if (working.adhoc) {
        working.adhoc.postAuditCompleted = false;
        working.adhoc.postAuditOutcomeLabel =
          "Đã từ chối yêu cầu ghi nhận ca bổ sung (chưa hoàn tất Thiết lập & Hậu kiểm)";
        if (working.adhoc.postHocEvaluation) {
          const ev = working.adhoc.postHocEvaluation;
          ev.historicalStagedOtMinutes = ev.recordedOtMinutes ?? 0;
          ev.historicalStagedEvidenceAdjustmentMinutes = ev.stagedEvidenceAdjustmentMinutes ?? 0;
          ev.recordedOtMinutes = 0;
          ev.stagedEvidenceAdjustmentMinutes = 0;
          ev.committedEvidenceAdjustmentMinutes = 0;
          ev.effectiveEvidenceAdjustmentMinutes = 0;
          ev.effectiveRecordedOtMinutes = 0;
          ev.resolvedApprovedOutIso = null;
          ev.resolvedApprovedOutDisplay = null;
          if (
            ev.outOutcome.classification === "MISSING_PUNCH" ||
            ev.outOutcome.classification === "STANDARD_OVERLAP_CLOSED"
          ) {
            ev.payableEndCandidateIso = ev.outOutcome.payableBoundaryCandidateIso;
            ev.payableEndCandidateDisplay = ev.outOutcome.payableBoundaryCandidateDisplay;
            ev.candidatePayableIntervalMinutes = null;
          }
        }
        if (working.adhoc.embeddedMissingOut) {
          working.adhoc.embeddedMissingOut.resolutionState = "REJECTED";
        }
        working.attendance.approvedOutIso = null;
        working.attendance.approvedOutTime = null;
        working.attendance.currentPayableMinutes = null;
        working.attendance.payableResolutionState = "UNKNOWN";
        working.attendance.payableProvenance = "UNKNOWN";
        working.attendance.payableIsAuthoritative = false;
        working.attendance.currentPayableLabel =
          "Đã từ chối yêu cầu ca bổ sung · Hiệu lực OT & điều chỉnh = 0 phút · Giữ nguyên dữ liệu thực tế";
      }
      if (working.travel) {
        working.travel.normalComponentDecision = "REJECTED_ZERO";
        working.travel.approvedNormalTravelMinutes = 0;
        if (working.travel.claimedIncidentExceptionMinutes > 0) {
          working.travel.incidentComponentDecision = "REJECTED_ZERO";
          working.travel.approvedIncidentMinutes = 0;
        }
        working.travel.totalApprovedTravelMinutes = 0;
        working.attendance.currentPayableMinutes = 0;
        working.attendance.currentPayableLabel =
          "0 phút di chuyển (Đã từ chối toàn bộ đề nghị di chuyển)";
      }
      working.items = working.items.map((it) => ({
        ...it,
        status: "REJECTED",
        itemDecision: it.itemDecision
          ? {
              ...it.itemDecision,
              suppressedByDecisionCode: "REJECT_DEVIATION_ONLY",
              effectivePayableAdjustmentMinutes: 0,
              effectiveRecordedOtMinutes: 0,
              effectiveApprovedOutDisplay: null,
              suppressedReason:
                "Không còn hiệu lực do yêu cầu ghi nhận ca bổ sung đã bị từ chối.",
            }
          : it.itemDecision,
      }));
    } else if (req.decisionCode === "REJECT_FULL_TICKET") {
      newStatus = "REJECTED";
      decisionLabel =
        working.violationType === "MISSING_BOTH"
          ? "Từ chối toàn bộ công ca (REJECT_FULL_TICKET)"
          : "Từ chối toàn bộ công ca";
      actionType = "REJECTED_FULL_TICKET";
      if (working.attendance.attendanceRecordId && !working.travel) {
        shouldAddNonPayableRecordId = working.attendance.attendanceRecordId;
      }
      if (working.violationType === "MISSING_CHECK_IN") {
        working.attendance.approvedInTime = null;
        working.attendance.approvedInIso = null;
      }
      if (isStoredMissingOut) {
        working.attendance.approvedOutTime = null;
        working.attendance.approvedOutIso = null;
      }
      if (working.violationType === "MISSING_BOTH") {
        working.attendance.approvedInTime = null;
        working.attendance.approvedInIso = null;
        working.attendance.approvedOutTime = null;
        working.attendance.approvedOutIso = null;
      }
      if (working.violationType === "LATE_OUT_OT" && working.deviation) {
        working.deviation.otApproved = false;
        working.deviation.recordedOtMinutes = 0;
      }
      working.attendance.currentPayableMinutes = 0;
      working.attendance.currentPayableLabel = "0 giờ — Không tính công ca";

      // SC-22 F03: Build committed Reject Full outcome snapshot strictly from committed adapter state
      const rawElapsed = computeRawActualElapsed({
        rawActualInTime: working.rawAttendanceFacts.rawActualInTime,
        rawActualOutTime: working.rawAttendanceFacts.rawActualOutTime,
        rawInStatus: working.rawAttendanceFacts.rawInStatus,
        rawOutStatus: working.rawAttendanceFacts.rawOutStatus,
        isTravelTicket: Boolean(working.travel),
      });
      const committedRelatedMap = new Map<string, CommittedRejectFullRelatedDecision>();
      const allPool = [
        ...Array.from(this.tickets.values()),
        ...Array.from(this.sc22Fixtures.values()),
        ...Array.from(this.sc28Sc30Fixtures.values()),
      ];
      if (working.attendance.attendanceRecordId) {
        for (const other of allPool) {
          if (other.id === working.id || other.ticketCode === working.ticketCode) continue;
          if (other.travel) continue;
          if (other.attendance.attendanceRecordId !== working.attendance.attendanceRecordId) continue;
          const metaRel = working.rejectFullImpactMeta?.relatedTicketDetails?.find(
            (r) => r.ticketCode === other.ticketCode || r.ticketId === other.id
          );
          committedRelatedMap.set(other.ticketCode, {
            ticketId: other.id,
            ticketCode: other.ticketCode,
            ticketStatus: other.status,
            relationship:
              metaRel?.relationship ||
              `Cùng bản ghi chấm công ${working.attendance.attendanceRecordId} (${other.violationLabel})`,
            effectiveContributionNote:
              other.status === "APPROVED"
                ? "Trạng thái Ticket giữ nguyên Đã duyệt · Quyền lợi tính công không còn hiệu lực trên ca bị từ chối toàn bộ (chờ hệ thống tính công đồng bộ)."
                : "Trạng thái Ticket và lịch sử xử lý giữ nguyên · Không cộng công từ Ticket này trên ca bị từ chối toàn bộ.",
            crossRecordApplicationStatus:
              "VERIFIED_LOCAL_STATE_PRESERVED_PAYABLE_CONTRACT_PENDING",
          });
        }
      }
      for (const metaRel of working.rejectFullImpactMeta?.relatedTicketDetails ?? []) {
        if (metaRel.ticketId === working.id || metaRel.ticketCode === working.ticketCode) continue;
        if (!committedRelatedMap.has(metaRel.ticketCode)) {
          committedRelatedMap.set(metaRel.ticketCode, {
            ticketId: metaRel.ticketId,
            ticketCode: metaRel.ticketCode,
            ticketStatus: metaRel.status,
            relationship: metaRel.relationship,
            effectiveContributionNote:
              "Trạng thái Ticket giữ nguyên Đã duyệt · Quyền lợi tính công dự kiến không còn hiệu lực (áp dụng chéo bản ghi chờ hệ thống tính công xác nhận).",
            crossRecordApplicationStatus: "EXPECTED_METADATA_ONLY_CONTRACT_PENDING",
          });
        }
      }
      committedRejectFullImpact = {
        attendanceRecordId: working.attendance.attendanceRecordId,
        shiftName: working.attendance.shiftName,
        scheduledWindow: `${working.attendance.scheduledStart} – ${working.attendance.scheduledEnd}`,
        workDate: working.attendance.workDate,
        branchName: working.employee.branchName,
        rawActualIn:
          working.rawAttendanceFacts.rawInStatus === "RECORDED" &&
          working.rawAttendanceFacts.rawActualInTime
            ? working.rawAttendanceFacts.rawActualInTime
            : "Chưa ghi nhận",
        rawActualOut:
          working.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
          working.rawAttendanceFacts.rawActualOutTime
            ? working.rawAttendanceFacts.rawActualOutTime
            : "Chưa ghi nhận",
        rawActualDurationMinutes: rawElapsed ? rawElapsed.minutes : null,
        rawActualDurationLabel: rawElapsed
          ? formatHoursMinutesVietnamese(rawElapsed.minutes)
          : null,
        resultingShiftPayableLabel: "0 giờ — Không tính công ca",
        relatedDecisions: Array.from(committedRelatedMap.values()),
        independentTravelSegments: [
          ...(working.rejectFullImpactMeta?.independentTravelSegments ?? []),
        ],
        managerReason: trimmedReason,
        runtimeEngineStatus: "CONTRACT_PENDING",
      };
      if (working.security) {
        const isSecOut = working.security.attendanceAction === "CHECK_OUT";
        if (isSecOut) {
          working.attendance.approvedOutTime = null;
          working.attendance.approvedOutIso = null;
        } else {
          working.attendance.approvedInTime = null;
          working.attendance.approvedInIso = null;
        }
        working.security.securityCheckState = "FAILED";
        working.security.globalSecurityBypassGranted = false;
        working.security.approvedTimeSource = null;
        working.security.securityResolutionStatus = "REJECTED";
        working.security.securityResolutionLabel = "Từ chối toàn bộ công ca";
        working.security.attendanceActionResolutionStatus = "NON_PAYABLE_SHIFT_REJECTED";
        working.security.attendanceActionResolutionLabel =
          "Không tính công ca (NON_PAYABLE · 0 giờ)";
        working.security.nextActionGuidance = resolveSecurityNextActionGuidance({
          ticket: working,
          decisionCode: "REJECT_FULL_TICKET",
          evaluationTimeIso: req.evaluationTimeIso,
          isNonPayable: true,
        }).guidance;
        working.attendance.currentPayableLabel =
          "0 giờ (Không tính công ca · NON_PAYABLE · Raw Actual & sự cố bảo mật được bảo toàn)";
      }
      if (working.adhoc) {
        working.adhoc.postAuditCompleted = false;
        working.adhoc.postAuditOutcomeLabel =
          "Từ chối toàn bộ công ca đột xuất (0 giờ công hiệu lực)";
        if (working.adhoc.postHocEvaluation) {
          const ev = working.adhoc.postHocEvaluation;
          const priorOt = Math.max(
            ev.recordedOtMinutes ?? 0,
            ev.effectiveRecordedOtMinutes ?? 0,
            working.currentDecision?.effectiveRecordedOtMinutes ?? 0,
            working.currentDecision?.recordedOtMinutes ?? 0
          );
          const priorAdj = Math.max(
            ev.stagedEvidenceAdjustmentMinutes ?? 0,
            ev.committedEvidenceAdjustmentMinutes ?? 0,
            ev.effectiveEvidenceAdjustmentMinutes ?? 0,
            working.currentDecision?.effectiveEvidenceAdjustmentMinutes ?? 0,
            working.currentDecision?.committedEvidenceAdjustmentMinutes ?? 0
          );
          ev.historicalStagedOtMinutes = priorOt;
          ev.historicalStagedEvidenceAdjustmentMinutes = priorAdj;
          ev.recordedOtMinutes = 0;
          ev.stagedEvidenceAdjustmentMinutes = 0;
          ev.committedEvidenceAdjustmentMinutes = 0;
          ev.effectiveEvidenceAdjustmentMinutes = 0;
          ev.effectiveRecordedOtMinutes = 0;
          ev.resolvedApprovedOutIso = null;
          ev.resolvedApprovedOutDisplay = null;
          if (
            ev.outOutcome.classification === "MISSING_PUNCH" ||
            ev.outOutcome.classification === "STANDARD_OVERLAP_CLOSED"
          ) {
            ev.payableEndCandidateIso = ev.outOutcome.payableBoundaryCandidateIso;
            ev.payableEndCandidateDisplay = ev.outOutcome.payableBoundaryCandidateDisplay;
            ev.candidatePayableIntervalMinutes = null;
          }
        }
        if (working.adhoc.embeddedMissingOut) {
          working.adhoc.embeddedMissingOut.resolutionState = "REJECTED";
        }
        working.attendance.approvedOutIso = null;
        working.attendance.approvedOutTime = null;
        working.attendance.currentPayableLabel =
          "0 giờ (Từ chối toàn bộ công ca · OT & điều chỉnh ngoại lệ hiệu lực = 0 phút)";
      }
      working.items = working.items.map((it) => ({
        ...it,
        status: "REJECTED",
        itemDecision: it.itemDecision
          ? {
              ...it.itemDecision,
              suppressedByDecisionCode: "REJECT_FULL_TICKET",
              effectivePayableAdjustmentMinutes: 0,
              effectiveRecordedOtMinutes: 0,
              effectiveApprovedOutDisplay: null,
              suppressedReason:
                "Không còn hiệu lực do toàn bộ công ca đã bị từ chối.",
              reconciliation: it.itemDecision.reconciliation
                ? {
                    ...it.itemDecision.reconciliation,
                    lifecycleState: "REJECTED_BY_PARENT",
                  }
                : it.itemDecision.reconciliation,
            }
          : it.itemDecision,
      }));
    } else if (req.decisionCode === "SETUP_AND_POST_AUDIT") {
      newStatus = "APPROVED";
      decisionLabel = "Đã thiết lập & Qua bước hậu kiểm";
      actionType = "SETUP_AND_POST_AUDIT";
      if (working.adhoc) {
        working.adhoc.postAuditCompleted = true;
      }
      working.attendance.currentPayableLabel = "Đã thiết lập ca bổ sung & qua hậu kiểm";
      working.items = working.items.map((it) => ({ ...it, status: "APPROVED" }));
    } else {
      // APPROVE
      newStatus = "APPROVED";
      actionType = "APPROVED";

      if (working.violationType === "MISSING_CHECK_IN" && validatedMissingIn) {
        // Record Approved Attendance Resolution ONLY; NEVER mutate rawAttendanceFacts or fabricate payable!
        working.attendance.approvedInTime = validatedMissingIn.displayDateTime;
        working.attendance.approvedInIso = validatedMissingIn.normalizedIso;
        working.attendance.currentPayableMinutes = null;
        working.attendance.currentPayableLabel =
          "Đã duyệt hợp thức hóa chấm vào (Chờ hệ thống tính công xác nhận)";
        decisionLabel = `Đã duyệt hợp thức hóa chấm vào (${validatedMissingIn.displayDateTime})`;
        working.items = working.items.map((it) => ({ ...it, status: "APPROVED" }));
      } else if (isStoredMissingOut && validatedMissingOut) {
        // Record Approved Out Resolution ONLY; NEVER mutate rawAttendanceFacts or fabricate payable/OT!
        working.attendance.approvedOutTime = validatedMissingOut.displayDateTime;
        working.attendance.approvedOutIso = validatedMissingOut.normalizedIso;
        working.attendance.currentPayableMinutes = null;
        working.attendance.currentPayableLabel =
          "Đã duyệt hợp thức hóa chấm ra (Chờ hệ thống tính công xác nhận)";
        decisionLabel = `Đã duyệt hợp thức hóa chấm ra (${validatedMissingOut.displayDateTime})`;
        working.items = working.items.map((it) => ({ ...it, status: "APPROVED" }));
      } else if (
        working.violationType === "MISSING_BOTH" &&
        validatedMissingIn &&
        validatedMissingOut
      ) {
        // Record Approved In & Out Resolution ONLY; NEVER mutate rawAttendanceFacts or fabricate payable!
        working.attendance.approvedInTime = validatedMissingIn.displayDateTime;
        working.attendance.approvedInIso = validatedMissingIn.normalizedIso;
        working.attendance.approvedOutTime = validatedMissingOut.displayDateTime;
        working.attendance.approvedOutIso = validatedMissingOut.normalizedIso;
        working.attendance.currentPayableMinutes = null;
        working.attendance.currentPayableLabel =
          "Đã duyệt hợp thức hóa chấm vào & ra (Chờ hệ thống tính công xác nhận)";
        decisionLabel = `Đã duyệt hợp thức hóa chấm vào & ra (${validatedMissingIn.displayDateTime} → ${validatedMissingOut.displayDateTime})`;
        working.items = working.items.map((it) => ({ ...it, status: "APPROVED" }));
      } else if (working.security) {
        // Security Ticket Approval Resolution (R1.1.1.11 F01 & F04):
        // - Resolves ONLY the targeted attendanceAction (CHECK_IN or CHECK_OUT)
        // - NEVER creates opposite direction time
        // - NEVER mutates rawAttendanceFacts
        // - NEVER marks historical security failure as globally PASSED or bypasses future checks
        const sec = working.security;
        const isSecOut = sec.attendanceAction === "CHECK_OUT";
        const shortViol = getSecurityViolationShortName(sec.violationType);
        const hasValidRaw = hasValidRawPunchForSecurityAction(working);
        const existingRaw = isSecOut
          ? working.rawAttendanceFacts.rawActualOutTime
          : working.rawAttendanceFacts.rawActualInTime;

        sec.securityCheckState = "FAILED";
        sec.globalSecurityBypassGranted = false;
        sec.securityResolutionStatus = "VALIDATED";
        working.attendance.payableResolutionState = "PENDING_REGULARIZATION";
        working.attendance.payableProvenance = "PENDING_REGULARIZATION";
        working.attendance.payableIsAuthoritative = false;

        if (hasValidRaw && existingRaw) {
          sec.approvedTimeSource = "EXISTING_VALID_RAW_ACTUAL";
          sec.attendanceActionResolutionStatus = "SATISFIED_BY_EXISTING_RAW_PUNCH";
          sec.attendanceActionResolutionLabel = `Đã có ${isSecOut ? "Check-Out" : "Check-In"} thực tế hợp lệ (${existingRaw}) · Không ghi đè`;
          sec.securityResolutionLabel = "Đã xác nhận bảo mật (Giữ Raw Actual)";
          const resolvedApproveRaw = resolveSecurityNextActionGuidance({
            ticket: working,
            decisionCode: "APPROVE",
            evaluationTimeIso: req.evaluationTimeIso,
            securityRequirementsSatisfied: req.securityRequirementsSatisfied,
            effectiveTimeWindowPermitsAction: req.effectiveTimeWindowPermitsAction,
            policyAllowsNormalAction: req.policyAllowsNormalAction,
          });
          sec.nextActionGuidance = resolvedApproveRaw.guidance;
          decisionLabel = `Đã duyệt bảo mật ${shortViol} (Giữ nguyên ${isSecOut ? "Check-Out" : "Check-In"} thực tế ${existingRaw})`;
          working.attendance.currentPayableLabel =
            "Đã xác nhận Ticket bảo mật (Giữ nguyên Raw Actual · Chờ hệ thống tính công xác nhận)";
        } else if (validatedSecurityTime) {
          if (isSecOut) {
            working.attendance.approvedOutTime = validatedSecurityTime.displayDateTime;
            working.attendance.approvedOutIso = validatedSecurityTime.normalizedIso;
          } else {
            working.attendance.approvedInTime = validatedSecurityTime.displayDateTime;
            working.attendance.approvedInIso = validatedSecurityTime.normalizedIso;
          }
          sec.approvedTimeSource = "MANAGER_SELECTED_DEMO_ADAPTER";
          sec.attendanceActionResolutionStatus = "SATISFIED_BY_APPROVED_TIME";
          sec.attendanceActionResolutionLabel = isSecOut
            ? `Đã ghi nhận Giờ chấm ra được duyệt (${validatedSecurityTime.displayDateTime})`
            : `Đã ghi nhận Giờ chấm vào được duyệt (${validatedSecurityTime.displayDateTime})`;
          sec.securityResolutionLabel = isSecOut
            ? "Đã hợp thức hóa Check-Out bảo mật"
            : "Đã hợp thức hóa Check-In bảo mật";
          const resolvedApprove = resolveSecurityNextActionGuidance({
            ticket: working,
            decisionCode: "APPROVE",
            evaluationTimeIso: req.evaluationTimeIso,
            securityRequirementsSatisfied: req.securityRequirementsSatisfied,
            effectiveTimeWindowPermitsAction: req.effectiveTimeWindowPermitsAction,
            policyAllowsNormalAction: req.policyAllowsNormalAction,
          });
          sec.nextActionGuidance = resolvedApprove.guidance;
          decisionLabel = isSecOut
            ? `Đã duyệt bảo mật ${shortViol} · Giờ chấm ra được duyệt (${validatedSecurityTime.displayDateTime})`
            : `Đã duyệt bảo mật ${shortViol} · Giờ chấm vào được duyệt (${validatedSecurityTime.displayDateTime})`;
          const hasEffectiveOutNow =
            (working.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
              Boolean(working.rawAttendanceFacts.rawActualOutTime)) ||
            Boolean(working.attendance.approvedOutTime || working.attendance.approvedOutIso);
          working.attendance.currentPayableLabel = isSecOut
            ? "Đã duyệt Check-Out bảo mật (Chờ hệ thống tính công xác nhận)"
            : hasEffectiveOutNow
            ? "Đã duyệt Check-In bảo mật (Đã có giờ chấm ra hợp lệ · Chờ hệ thống tính công xác nhận)"
            : resolvedApprove.shiftState === "ENDED"
            ? "Đã duyệt Check-In bảo mật (Ca đã kết thúc · Chưa ghi nhận giờ chấm ra hợp lệ)"
            : resolvedApprove.shiftState === "ACTIVE"
            ? "Đã duyệt Check-In bảo mật (Chờ Check-Out hợp lệ & hệ thống tính công xác nhận)"
            : "Đã duyệt Check-In bảo mật (Cần xác minh trạng thái ca & dữ liệu chấm công)";
        }
        working.items = working.items.map((it) => ({ ...it, status: "APPROVED" }));
      } else if (working.violationType === "LATE_OUT_OT" && working.deviation) {
        const otMetrics = resolveTicketOtMetrics(working);
        const otApproved = Boolean(req.otApproved);
        const recordedMinutes = otApproved ? (otMetrics.eligibleOtMinutes ?? 0) : 0;
        working.deviation.otApproved = otApproved;
        working.deviation.recordedOtMinutes = recordedMinutes;
        const baseRegular =
          working.attendance.currentPayableMinutes !== null
            ? formatDurationVietnamese(working.attendance.currentPayableMinutes)
            : formatPayableDisplayLabel(working.attendance.currentPayableLabel);
        decisionLabel = otApproved
          ? `Đã duyệt (Có tính OT: ${recordedMinutes} phút)`
          : "Đã duyệt (Không tính OT: 0 phút)";
        working.attendance.currentPayableLabel = otApproved
          ? `${baseRegular} công ca chuẩn · Đã duyệt ghi nhận ${recordedMinutes}p OT`
          : `${baseRegular} công ca chuẩn · Đã duyệt (Không tính OT: 0 phút)`;
        working.items = working.items.map((it) => ({ ...it, status: "APPROVED" }));
      } else if (working.travel) {
        const tr = working.travel;
        // Explicit decisions already strictly validated (no silent default to APPROVED_CLAIMED)
        const nDec = req.travelNormalDecision!;
        const hasInc = tr.claimedIncidentExceptionMinutes > 0;
        const iDec: "APPROVED_CLAIMED" | "REJECTED_ZERO" | "NOT_APPLICABLE" = hasInc
          ? (req.travelIncidentDecision as "APPROVED_CLAIMED" | "REJECTED_ZERO")
          : "NOT_APPLICABLE";

        tr.normalComponentDecision = nDec;
        tr.incidentComponentDecision = iDec;
        tr.approvedNormalTravelMinutes =
          nDec === "APPROVED_CLAIMED" ? tr.claimedNormalTravelMinutes : 0;
        tr.approvedIncidentMinutes =
          iDec === "APPROVED_CLAIMED" ? tr.claimedIncidentExceptionMinutes : 0;
        tr.totalApprovedTravelMinutes =
          tr.approvedNormalTravelMinutes + tr.approvedIncidentMinutes;

        // Do NOT invent PARTIALLY_APPROVED status; keep standard APPROVED/REJECTED
        // R1.1.1.11.5 §7: When all applicable components are rejected, set business actionType to REJECTED_DEVIATION_ONLY
        // while preserving technicalCommandCode = "APPROVE" and structured travelOutcomeSummary in AuditEntry.
        if (
          nDec === "REJECTED_ZERO" &&
          (iDec === "REJECTED_ZERO" || iDec === "NOT_APPLICABLE")
        ) {
          newStatus = "REJECTED";
          actionType = "REJECTED_DEVIATION_ONLY";
          decisionLabel = "Đã từ chối toàn bộ đề nghị di chuyển (0 phút)";
        } else {
          newStatus = "APPROVED";
          actionType = "APPROVED";
          decisionLabel = hasInc
            ? `Đã chốt công di chuyển (Thường: ${tr.approvedNormalTravelMinutes}p · Sự cố: ${tr.approvedIncidentMinutes}p — Tổng ${tr.totalApprovedTravelMinutes}p)`
            : `Đã duyệt công di chuyển thông thường (${tr.approvedNormalTravelMinutes} phút)`;
        }

        working.attendance.currentPayableMinutes = tr.totalApprovedTravelMinutes;
        working.attendance.currentPayableLabel =
          newStatus === "REJECTED"
            ? "0 phút di chuyển (Đã từ chối toàn bộ đề nghị di chuyển)"
            : `${tr.totalApprovedTravelMinutes} phút di chuyển (Chi nhánh chịu chi phí: ${tr.costCenterBranchName})`;
        working.items = working.items.map((it) => {
          if (it.itemType === "NORMAL_TRAVEL") {
            return {
              ...it,
              status: nDec === "APPROVED_CLAIMED" ? "APPROVED" : "REJECTED",
            };
          }
          if (it.itemType === "TRAVEL_INCIDENT_EXCEPTION") {
            return {
              ...it,
              status: iDec === "APPROVED_CLAIMED" ? "APPROVED" : "REJECTED",
            };
          }
          return { ...it, status: newStatus === "APPROVED" ? "APPROVED" : "REJECTED" };
        });
      } else if (isAdhocTicketClassification(working) && hasValidAdhocContext(working)) {
        const baseline = working.adhoc.standardBaseline!;
        const ev = working.adhoc.postHocEvaluation!;
        working.adhoc.postAuditCompleted = true;
        working.adhoc.postAuditOutcomeLabel = ev.summaryText;

        const regularizedOutItem = working.items.find(
          (it) =>
            it.direction === "OUT" &&
            (it.itemType === "EMBEDDED_MISSING_OUT" || it.itemType === "MISSING_OUT") &&
            it.itemDecision?.decisionType === "REGULARIZE_MISSING_OUT"
        );
        if (regularizedOutItem?.itemDecision?.approvedOutIso) {
          working.attendance.approvedOutIso = regularizedOutItem.itemDecision.approvedOutIso;
          working.attendance.approvedOutTime = regularizedOutItem.itemDecision.approvedOutDisplay;
          ev.resolvedApprovedOutIso = regularizedOutItem.itemDecision.approvedOutIso;
          ev.resolvedApprovedOutDisplay = regularizedOutItem.itemDecision.approvedOutDisplay;
          if (working.adhoc.embeddedMissingOut) {
            working.adhoc.embeddedMissingOut.resolutionState = "REGULARIZED";
          }
        } else {
          working.attendance.approvedOutIso = null;
          working.attendance.approvedOutTime = null;
          ev.resolvedApprovedOutIso = null;
          ev.resolvedApprovedOutDisplay = null;
          if (working.adhoc.embeddedMissingOut) {
            working.adhoc.embeddedMissingOut.resolutionState = "REJECTED";
          }
        }

        const committedEvidenceAdj = ev.stagedEvidenceAdjustmentMinutes ?? 0;
        ev.committedEvidenceAdjustmentMinutes = committedEvidenceAdj;
        ev.effectiveEvidenceAdjustmentMinutes = committedEvidenceAdj;
        ev.effectiveRecordedOtMinutes = ev.recordedOtMinutes ?? 0;

        // Preserve honest demo payable state (never fabricate Final Shift Payable minutes)
        working.attendance.currentPayableMinutes = null;
        working.attendance.payableResolutionState = "PENDING_REGULARIZATION";
        working.attendance.payableProvenance = "PENDING_REGULARIZATION";
        working.attendance.payableIsAuthoritative = false;
        const summaryExtras: string[] = [];
        if (committedEvidenceAdj > 0) {
          summaryExtras.push(`Điều chỉnh ngoại lệ +${committedEvidenceAdj}p`);
        }
        if (typeof ev.recordedOtMinutes === "number" && ev.recordedOtMinutes > 0) {
          summaryExtras.push(`OT ghi nhận ${ev.recordedOtMinutes}p`);
        }
        working.attendance.currentPayableLabel =
          summaryExtras.length > 0
            ? `Đã hoàn tất Thiết lập & Hậu kiểm · ${summaryExtras.join(" · ")} (Chờ hệ thống tính công xác nhận)`
            : "Đã hoàn tất Thiết lập & Hậu kiểm ca đột xuất (Chờ hệ thống tính công xác nhận)";

        decisionLabel = regularizedOutItem?.itemDecision?.approvedOutIso
          ? "Đã hoàn tất duyệt chốt công ca đột xuất"
          : `Đã duyệt chốt công ca đột xuất (${baseline.standardCheckInDisplay.slice(-5)} – ${baseline.standardCheckOutDisplay.slice(-5)})`;
        working.items = working.items.map((it) => {
          const dt = it.itemDecision?.decisionType;
          const isItemRejected =
            dt === "REJECT_EXPLANATION" ||
            dt === "REJECT_VIOLATION_ONLY" ||
            dt === "OT_REJECTED" ||
            dt === "REJECT_MISSING_OUT";
          return {
            ...it,
            status: isItemRejected ? "REJECTED" : "APPROVED",
            itemDecision: it.itemDecision
              ? {
                  ...it.itemDecision,
                  suppressedByDecisionCode: null,
                  suppressedReason: null,
                  effectivePayableAdjustmentMinutes: isItemRejected
                    ? 0
                    : it.itemDecision.payableAdjustmentMinutes ?? 0,
                  effectiveRecordedOtMinutes: isItemRejected
                    ? 0
                    : it.itemDecision.recordedOtMinutes ?? 0,
                  effectiveApprovedOutDisplay: isItemRejected
                    ? null
                    : it.itemDecision.approvedOutDisplay ?? null,
                  reconciliation: it.itemDecision.reconciliation
                    ? {
                        ...it.itemDecision.reconciliation,
                        lifecycleState: isItemRejected ? "SUPERSEDED" : "FINALIZED",
                      }
                    : it.itemDecision.reconciliation,
                }
              : it.itemDecision,
          };
        });
      } else {
        if (working.adhoc?.embeddedMissingOut) {
          working.adhoc.embeddedMissingOut.resolutionState = "REGULARIZED";
        }
        const hasMixedModes =
          working.items.some((it) => it.submissionMode === "EVIDENCE_EXCEPTION") &&
          working.items.some((it) => it.submissionMode === "REASON_ONLY");

        if (hasMixedModes) {
          const baseDisplay =
            working.attendance.currentPayableMinutes !== null
              ? formatDurationVietnamese(working.attendance.currentPayableMinutes)
              : formatPayableDisplayLabel(working.attendance.currentPayableLabel);
          decisionLabel = "Đã duyệt ngoại lệ";
          working.attendance.currentPayableLabel = `${baseDisplay} · Đã duyệt Ticket (chờ hệ thống đối soát hạng mục có bằng chứng)`;
        } else if (working.exceptionClaim.submissionMode === "REASON_ONLY") {
          decisionLabel = "Đã duyệt giải trình";
          working.attendance.currentPayableLabel = `${working.attendance.currentPayableLabel} · Đã duyệt giải trình REASON_ONLY`;
        } else {
          // SC-22 F04: Strictly separate decision status ("Đã duyệt ngoại lệ") from payable value ("Chờ hệ thống tính công xác nhận")
          decisionLabel = "Đã duyệt ngoại lệ";
          working.attendance.currentPayableMinutes = null;
          working.attendance.payableResolutionState = "PENDING_REGULARIZATION";
          working.attendance.payableProvenance = "PENDING_REGULARIZATION";
          working.attendance.payableIsAuthoritative = false;
          working.attendance.currentPayableLabel = "Chờ hệ thống tính công xác nhận";
        }
        working.items = working.items.map((it) => ({ ...it, status: "APPROVED" }));
      }
    }

    const isSecurityCheckIn = working.security?.attendanceAction === "CHECK_IN";
    const isSecurityCheckOut = working.security?.attendanceAction === "CHECK_OUT";
    const secEffectiveTimeDisplay = working.security
      ? isSecurityCheckOut
        ? working.attendance.approvedOutTime ||
          (working.rawAttendanceFacts.rawOutStatus === "RECORDED"
            ? working.rawAttendanceFacts.rawActualOutTime
            : null)
        : working.attendance.approvedInTime ||
          (working.rawAttendanceFacts.rawInStatus === "RECORDED"
            ? working.rawAttendanceFacts.rawActualInTime
            : null)
      : undefined;

    const isAdhocWorking = isAdhocTicketClassification(working);
    const adhocEv = working.adhoc?.postHocEvaluation;

    working.status = newStatus;
    working.version += 1;
    working.currentDecision = {
      decisionCode: req.decisionCode,
      decisionLabel,
      decisionReason: trimmedReason || null,
      decidedBy: actor.displayName,
      decidedByRole: actor.permission.roleLabel,
      decidedAt: nowStr,
      otApproved:
        working.violationType === "LATE_OUT_OT"
          ? req.decisionCode === "REJECT_FULL_TICKET" || req.decisionCode === "REJECT_DEVIATION_ONLY"
            ? false
            : working.deviation?.otApproved ?? req.otApproved ?? null
          : isAdhocWorking && adhocEv
          ? req.decisionCode === "REJECT_FULL_TICKET" || req.decisionCode === "REJECT_DEVIATION_ONLY"
            ? false
            : typeof adhocEv.recordedOtMinutes === "number"
            ? adhocEv.recordedOtMinutes > 0
            : undefined
          : undefined,
      recordedOtMinutes:
        working.violationType === "LATE_OUT_OT"
          ? req.decisionCode === "REJECT_FULL_TICKET" || req.decisionCode === "REJECT_DEVIATION_ONLY"
            ? 0
            : working.deviation?.recordedOtMinutes ?? null
          : isAdhocWorking && adhocEv
          ? req.decisionCode === "REJECT_FULL_TICKET" || req.decisionCode === "REJECT_DEVIATION_ONLY"
            ? 0
            : adhocEv.recordedOtMinutes ?? null
          : undefined,
      effectiveRecordedOtMinutes:
        isAdhocWorking && adhocEv
          ? req.decisionCode === "APPROVE"
            ? adhocEv.recordedOtMinutes ?? 0
            : 0
          : undefined,
      committedEvidenceAdjustmentMinutes:
        isAdhocWorking && adhocEv
          ? req.decisionCode === "APPROVE"
            ? adhocEv.committedEvidenceAdjustmentMinutes ?? 0
            : 0
          : undefined,
      effectiveEvidenceAdjustmentMinutes:
        isAdhocWorking && adhocEv
          ? req.decisionCode === "APPROVE"
            ? adhocEv.committedEvidenceAdjustmentMinutes ?? 0
            : 0
          : undefined,
      historicalStagedOtMinutes:
        isAdhocWorking && adhocEv ? adhocEv.historicalStagedOtMinutes ?? undefined : undefined,
      historicalStagedEvidenceAdjustmentMinutes:
        isAdhocWorking && adhocEv
          ? adhocEv.historicalStagedEvidenceAdjustmentMinutes ?? undefined
          : undefined,
      approvedInTime:
        working.violationType === "MISSING_CHECK_IN" ||
        working.violationType === "MISSING_BOTH" ||
        isSecurityCheckIn
          ? working.attendance.approvedInTime ?? null
          : undefined,
      approvedInIso:
        working.violationType === "MISSING_CHECK_IN" ||
        working.violationType === "MISSING_BOTH" ||
        isSecurityCheckIn
          ? working.attendance.approvedInIso ?? null
          : undefined,
      approvedOutTime:
        isStoredMissingOut ||
        working.violationType === "MISSING_BOTH" ||
        isSecurityCheckOut ||
        (isAdhocWorking && Boolean(working.attendance.approvedOutTime))
          ? working.attendance.approvedOutTime ?? null
          : undefined,
      approvedOutIso:
        isStoredMissingOut ||
        working.violationType === "MISSING_BOTH" ||
        isSecurityCheckOut ||
        (isAdhocWorking && Boolean(working.attendance.approvedOutIso))
          ? working.attendance.approvedOutIso ?? null
          : undefined,
      travelNormalDecision: working.travel?.normalComponentDecision,
      travelIncidentDecision: working.travel?.incidentComponentDecision,
      approvedNormalTravelMinutes: working.travel?.approvedNormalTravelMinutes,
      approvedIncidentMinutes: working.travel?.approvedIncidentMinutes,
      securityActionResolutionStatus: working.security?.attendanceActionResolutionStatus,
      approvedTimeSource: working.security?.approvedTimeSource,
      effectiveTimeDisplay: secEffectiveTimeDisplay,
      nextActionGuidance: working.security?.nextActionGuidance,
      shiftPayableOverrideZero: req.decisionCode === "REJECT_FULL_TICKET",
      committedRejectFullImpact:
        req.decisionCode === "REJECT_FULL_TICKET" ? committedRejectFullImpact : null,
      isDemoSimulated: true,
    };

    const afterSnapshot = formatDecisionSnapshot(working);
    const finalizedReconSummary =
      isAdhocWorking && req.decisionCode === "APPROVE"
        ? working.items.find(
            (it) =>
              it.itemDecision?.decisionType === "REGULARIZE_MISSING_OUT" &&
              it.itemDecision?.reconciliation?.required
          )?.itemDecision?.reconciliation ?? null
        : null;
    const travelAuditOutcome: AuditEntry["travelOutcomeSummary"] = working.travel
      ? {
          normalDecision: working.travel.normalComponentDecision,
          incidentDecision: working.travel.incidentComponentDecision,
          claimedNormalMinutes: working.travel.claimedNormalTravelMinutes,
          claimedIncidentMinutes: working.travel.claimedIncidentExceptionMinutes,
          approvedNormalMinutes: working.travel.approvedNormalTravelMinutes,
          approvedIncidentMinutes: working.travel.approvedIncidentMinutes,
          totalApprovedMinutes: working.travel.totalApprovedTravelMinutes,
          totalRequestedMinutes: working.travel.totalRequestedMinutes,
          costCenterBranchName: working.travel.costCenterBranchName,
          allRejected: newStatus === "REJECTED" && working.travel.totalApprovedTravelMinutes === 0,
        }
      : null;
    const auditEntry: AuditEntry = {
      id: `AUD-${working.id}-${Date.now()}-S${this.nextAuditSequence++}`,
      timestamp: nowStr,
      actorName: actor.displayName,
      actorRole: actor.permission.roleLabel,
      actionType: req.isControlledCorrection ? "CONTROLLED_CORRECTION" : actionType,
      technicalCommandCode: req.decisionCode,
      previousStatus,
      newStatus,
      previousDecision,
      newDecision: decisionLabel,
      reason:
        trimmedReason ||
        (finalizedReconSummary
          ? `Đã hoàn tất duyệt chốt công với giờ ra đã đối soát (${finalizedReconSummary.reviewedApprovedOutDisplay}) · Lý do đối soát: ${finalizedReconSummary.reconciliationReason}`
          : null),
      reconciliationSummary: finalizedReconSummary ? deepClone(finalizedReconSummary) : undefined,
      travelOutcomeSummary: travelAuditOutcome ?? undefined,
      beforeSnapshot,
      afterSnapshot,
      evaluationVersion: working.adhoc?.postHocEvaluation?.evaluationVersion,
    };
    working.decisionHistory.push(auditEntry);

    // Atomic commit ONLY after full validation & draft construction succeed (F01)
    if (shouldDeleteNonPayableRecordId) {
      this.nonPayableShiftRecordIds.delete(shouldDeleteNonPayableRecordId);
    }
    if (shouldAddNonPayableRecordId) {
      this.nonPayableShiftRecordIds.add(shouldAddNonPayableRecordId);
    }
    this.commitStoredTicket(working);

    const cloned = deepClone(working);
    const successRes: ManagerAdapterSuccess<{
      ticket: ManagerAttendanceTicket;
      eligibility: ManagerTicketEligibility;
      auditEntry: AuditEntry;
    }> = {
      ok: true,
      httpStatus: 200,
      data: {
        ticket: cloned,
        eligibility: this.getManagerTicketEligibility(cloned, actor),
        auditEntry,
      },
      isDemoSimulated: true,
    };
    if (idempotencyScopeKey) {
      this.idempotencyCache.set(idempotencyScopeKey, deepClone(successRes));
    }
    return successRes;
  }

  public submitAdhocStep1Setup(
    req: SubmitAdhocStep1SetupRequest,
    actor: ManagerDemoPersona
  ): ManagerAdapterResponse<{
    ticket: ManagerAttendanceTicket;
    eligibility: ManagerTicketEligibility;
    auditEntry: AuditEntry;
  }> {
    const existingDetail = this.getManagerTicketDetail(req.ticketId, actor);
    if (existingDetail.ok === false) {
      return {
        ok: false,
        httpStatus: existingDetail.httpStatus,
        errorCode: existingDetail.errorCode,
        message: existingDetail.message,
        latestTicket: existingDetail.latestTicket,
        isDemoSimulated: true,
      };
    }

    const stored = this.getStoredTicketMutable(req.ticketId)!;
    if (!isAdhocTicketClassification(stored)) {
      return {
        ok: false,
        httpStatus: 422,
        errorCode: "VALIDATION_ERROR",
        message: "Thao tác Thiết lập Giờ làm việc chuẩn chỉ áp dụng cho Ticket Ca đột xuất (Ad-hoc).",
        isDemoSimulated: true,
      };
    }
    if (!hasValidAdhocContext(stored)) {
      return {
        ok: false,
        httpStatus: 422,
        errorCode: "VALIDATION_ERROR",
        message:
          "Thiếu ngữ cảnh nghiệp vụ Ca đột xuất (adhoc context không đầy đủ). Không thể thiết lập giờ làm việc chuẩn.",
        isDemoSimulated: true,
      };
    }

    const step1IdemKey = req.idempotencyKey
      ? `${actor.id}::${req.ticketId}::STEP1::${req.idempotencyKey}`
      : null;
    if (step1IdemKey && this.step1IdempotencyCache.has(step1IdemKey)) {
      return deepClone(this.step1IdempotencyCache.get(step1IdemKey)!);
    }

    if (stored.employee.employeeId === actor.employeeId) {
      return {
        ok: false,
        httpStatus: 403,
        errorCode: "SELF_APPROVAL_PROHIBITED",
        message: "Không cho phép tự thiết lập hoặc tự phê duyệt Ticket của chính mình.",
        isDemoSimulated: true,
      };
    }
    if (!actor.permission.canSetupPostAuditAdhoc) {
      return {
        ok: false,
        httpStatus: 403,
        errorCode: "UNAUTHORIZED_ACTION",
        message: "Tài khoản hiện tại không có quyền Thiết lập & Hậu kiểm ca đột xuất.",
        isDemoSimulated: true,
      };
    }
    if (stored.attendance.payrollPeriodStatus === "LOCKED") {
      return {
        ok: false,
        httpStatus: 423,
        errorCode: "PAYROLL_PERIOD_LOCKED",
        message: `Kỳ công (${stored.attendance.payrollPeriodLabel}) đang ở trạng thái ĐÃ KHÓA.`,
        isDemoSimulated: true,
      };
    }
    if (stored.status !== "PENDING") {
      return {
        ok: false,
        httpStatus: 409,
        errorCode: "TERMINAL_TICKET",
        message: "Ticket đã ở trạng thái kết thúc, không thể thay đổi thiết lập Bước 1.",
        latestTicket: deepClone(stored),
        isDemoSimulated: true,
      };
    }
    if (
      stored.attendance.attendanceRecordId &&
      this.nonPayableShiftRecordIds.has(stored.attendance.attendanceRecordId)
    ) {
      return {
        ok: false,
        httpStatus: 422,
        errorCode: "VALIDATION_ERROR",
        message: "Ca làm việc liên kết đã ở trạng thái Không tính công; không thể thiết lập giờ chuẩn.",
        isDemoSimulated: true,
      };
    }

    const lifecycleCheck = resolveAdhocLifecycleEligibility(stored);
    if (!lifecycleCheck.isActionable) {
      return {
        ok: false,
        httpStatus: 422,
        errorCode: "ADHOC_LIFECYCLE_ACTIVE",
        message:
          lifecycleCheck.reason ||
          "Ca đột xuất chưa đủ điều kiện vòng đời kết thúc hợp lệ để thiết lập giờ chuẩn.",
        isDemoSimulated: true,
      };
    }

    // V2-F02 & SC14-R31-F01: Validate occurrence work-date context & evaluate entirely on candidate snapshot BEFORE mutating stored!
    const rawInIsoForSetup = resolveAdhocRawPunchIso({
      explicitIso: stored.attendance.rawActualInIso,
      hhmmTime: stored.rawAttendanceFacts.rawActualInTime,
      status: stored.rawAttendanceFacts.rawInStatus,
      workDateIso: stored.attendance.workDateIso,
    });
    const rawOutIsoForSetup = resolveAdhocRawPunchIso({
      explicitIso: stored.attendance.rawActualOutIso,
      hhmmTime: stored.rawAttendanceFacts.rawActualOutTime,
      status: stored.rawAttendanceFacts.rawOutStatus,
      workDateIso: stored.attendance.workDateIso,
    });
    const setupCheck = validateAdhocStandardSetup({
      standardCheckInIso: req.standardCheckInIso,
      standardCheckOutIso: req.standardCheckOutIso,
      assignedSkillTagId: req.assignedSkillTagId,
      availableSkills: DEMO_ADHOC_SKILLS,
      crossMidnightAccounting: req.crossMidnightAccounting,
      workDateIso: stored.attendance.workDateIso,
      rawActualInIso: rawInIsoForSetup,
      rawActualOutIso: rawOutIsoForSetup,
    });
    if (setupCheck.ok === false) {
      return {
        ok: false,
        httpStatus: 422,
        errorCode: "VALIDATION_ERROR",
        message: setupCheck.message,
        isDemoSimulated: true,
      };
    }

    const nowStr = this.formatCurrentBusinessNow();
    const candidateBaseline: AdhocStandardBaseline = {
      standardCheckInIso: setupCheck.standardCheckInIso,
      standardCheckOutIso: setupCheck.standardCheckOutIso,
      standardCheckInDisplay: setupCheck.standardCheckInDisplay,
      standardCheckOutDisplay: setupCheck.standardCheckOutDisplay,
      standardDurationMinutes: setupCheck.standardDurationMinutes,
      standardTimeStatus: "CONFIRMED",
      crossesMidnight: setupCheck.crossesMidnight,
      crossMidnightAccounting: setupCheck.crossMidnightAccounting,
      crossMidnightContractProvenance: setupCheck.crossesMidnight
        ? "UNVERIFIED_EXTERNAL_CONTRACT"
        : null,
      assignedSkillTagId: setupCheck.assignedSkillTagId,
      assignedSkillTagLabel: setupCheck.assignedSkillTagLabel,
      confirmedAt: nowStr,
      confirmedBy: actor.displayName,
    };

    const activePolicy = this.getAdhocQaPolicyConfig();
    const previousEval = stored.adhoc.postHocEvaluation ?? null;
    const previousBase = stored.adhoc.standardBaseline ?? null;

    // SC14-R3-F07 & SC14-R31-F02: Deterministic retry / duplicate-submission protection!
    // Never short-circuit if the stored evaluation has an invalid work-date or invalid candidate range.
    const existingReadiness = evaluateAdhocFinalizationReadiness(stored, activePolicy);
    if (
      previousEval &&
      previousBase &&
      previousBase.standardTimeStatus === "CONFIRMED" &&
      existingReadiness.standardRangeStatus === "VALID" &&
      existingReadiness.candidateRangeStatus !== "INVALID" &&
      req.expectedVersion === stored.version &&
      !(
        activePolicy.presetId === "UNVERIFIED_UNAVAILABLE" ||
        activePolicy.policyProvenance === "UNVERIFIED_UNAVAILABLE" ||
        activePolicy.earlyInThresholdMinutes === null ||
        activePolicy.lateInThresholdMinutes === null ||
        activePolicy.earlyOutThresholdMinutes === null ||
        activePolicy.lateOutThresholdMinutes === null
      )
    ) {
      const candidateFingerprint = computeAdhocCalculationFingerprint({
        ticket: stored,
        baseline: candidateBaseline,
        policy: activePolicy,
      });
      if (
        previousEval.dependencyFingerprint === candidateFingerprint &&
        previousBase.standardCheckInIso === candidateBaseline.standardCheckInIso &&
        previousBase.standardCheckOutIso === candidateBaseline.standardCheckOutIso &&
        previousBase.assignedSkillTagId === candidateBaseline.assignedSkillTagId &&
        previousBase.crossMidnightAccounting === candidateBaseline.crossMidnightAccounting
      ) {
        const existingAudit =
          [...stored.decisionHistory]
            .reverse()
            .find(
              (a) =>
                (a.actionType === "ADHOC_STEP1_SETUP" ||
                  a.actionType === "ADHOC_STEP1_RECOMPUTED") &&
                a.evaluationVersion === previousEval.evaluationVersion
            ) ?? stored.decisionHistory[stored.decisionHistory.length - 1];
        const clonedSame = deepClone(stored);
        const sameRes: ManagerAdapterSuccess<{
          ticket: ManagerAttendanceTicket;
          eligibility: ManagerTicketEligibility;
          auditEntry: AuditEntry;
        }> = {
          ok: true,
          httpStatus: 200,
          data: {
            ticket: clonedSame,
            eligibility: this.getManagerTicketEligibility(clonedSame, actor),
            auditEntry: deepClone(existingAudit),
          },
          isDemoSimulated: true,
        };
        if (step1IdemKey) {
          this.step1IdempotencyCache.set(step1IdemKey, deepClone(sameRes));
        }
        return sameRes;
      }
    }

    if (req.expectedVersion !== stored.version) {
      return {
        ok: false,
        httpStatus: 409,
        errorCode: "STALE_TICKET_CONFLICT",
        message: "Dữ liệu Ticket đã thay đổi bởi phiên làm việc khác. Vui lòng tải lại.",
        latestTicket: deepClone(stored),
        isDemoSimulated: true,
      };
    }

    const isRecompute = Boolean(previousEval);
    const nextEvalVersion = (previousEval?.evaluationVersion ?? 0) + 1;
    const nextEvalId = `EVAL-${stored.id}-V${nextEvalVersion}`;

    const evalResult = evaluateAdhocMiniTimeWindow({
      ticket: stored,
      baseline: candidateBaseline,
      policy: activePolicy,
      evaluationId: nextEvalId,
      evaluationVersion: nextEvalVersion,
      evaluatedAt: nowStr,
    });

    if (evalResult.ok === false) {
      // Atomic rollback guarantee: committed stored baseline, evaluation, items & decisions remain untouched!
      return {
        ok: false,
        httpStatus: 422,
        errorCode: evalResult.errorCode,
        message: evalResult.message,
        isDemoSimulated: true,
      };
    }

    // Commit validated candidate atomically
    const beforeSnapshot = previousEval
      ? `V${previousEval.evaluationVersion} (${stored.adhoc.standardBaseline?.standardCheckInDisplay ?? "UNSET"} → ${stored.adhoc.standardBaseline?.standardCheckOutDisplay ?? "UNSET"})`
      : "Bước 1 chưa thiết lập";

    if (previousEval) {
      const discardedDecisions = stored.items
        .filter((it) => it.itemDecision && it.itemDecision.decisionType !== "PENDING")
        .map((it) => ({
          itemId: it.itemId,
          decisionId: it.itemDecision!.decisionId,
          title: it.title,
          previousDecision: it.itemDecision!.decisionType,
          approvedOutDisplay: it.itemDecision!.approvedOutDisplay ?? null,
          reconciliationReason: it.itemDecision!.reconciliation?.reconciliationReason ?? null,
        }));
      stored.adhoc.invalidatedEvaluations = stored.adhoc.invalidatedEvaluations ?? [];
      stored.adhoc.invalidatedEvaluations.push({
        evaluationId: previousEval.evaluationId,
        evaluationVersion: previousEval.evaluationVersion,
        invalidatedAt: nowStr,
        invalidatedBy: actor.displayName,
        reason: "Cập nhật lại Giờ làm việc chuẩn & chạy lại hậu kiểm",
        previousStandardInDisplay:
          stored.adhoc.standardBaseline?.standardCheckInDisplay ?? "Chưa xác định",
        previousStandardOutDisplay:
          stored.adhoc.standardBaseline?.standardCheckOutDisplay ?? "Chưa xác định",
        discardedDecisions,
      });
    }

    stored.adhoc.standardBaseline = candidateBaseline;
    stored.adhoc.postHocEvaluation = evalResult.evaluation;
    stored.adhoc.postAuditCompleted = false;
    stored.adhoc.postAuditOutcomeLabel = evalResult.evaluation.summaryText;
    stored.items = evalResult.generatedItems;
    stored.attendance.approvedOutIso = null;
    stored.attendance.approvedOutTime = null;
    stored.attendance.scheduledDurationMinutes = candidateBaseline.standardDurationMinutes;
    stored.attendance.currentPayableLabel = resolveAdhocPendingStatusReadback(stored).payableStatusLabel;
    stored.version += 1;

    const afterSnapshot = `V${nextEvalVersion} (${candidateBaseline.standardCheckInDisplay} → ${candidateBaseline.standardCheckOutDisplay} · ${candidateBaseline.assignedSkillTagLabel})`;
    const auditEntry: AuditEntry = {
      id: `AUD-${stored.id}-STEP1-${Date.now()}-${nextEvalVersion}-S${this.nextAuditSequence++}`,
      timestamp: nowStr,
      actorName: actor.displayName,
      actorRole: actor.permission.roleLabel,
      actionType: isRecompute ? "ADHOC_STEP1_RECOMPUTED" : "ADHOC_STEP1_SETUP",
      previousStatus: stored.status,
      newStatus: stored.status,
      newDecision: isRecompute
        ? `Cập nhật giờ chuẩn & hậu kiểm lại (Lần ${nextEvalVersion})`
        : `Xác nhận giờ chuẩn ${candidateBaseline.standardCheckInDisplay.slice(-5)} → ${candidateBaseline.standardCheckOutDisplay.slice(-5)}`,
      reason: evalResult.evaluation.summaryText,
      beforeSnapshot,
      afterSnapshot,
      evaluationVersion: nextEvalVersion,
    };
    stored.decisionHistory.push(auditEntry);

    const cloned = deepClone(stored);
    const successRes: ManagerAdapterSuccess<{
      ticket: ManagerAttendanceTicket;
      eligibility: ManagerTicketEligibility;
      auditEntry: AuditEntry;
    }> = {
      ok: true,
      httpStatus: 200,
      data: {
        ticket: cloned,
        eligibility: this.getManagerTicketEligibility(cloned, actor),
        auditEntry,
      },
      isDemoSimulated: true,
    };
    if (step1IdemKey) {
      this.step1IdempotencyCache.set(step1IdemKey, deepClone(successRes));
    }
    return successRes;
  }

  public setAdhocItemDecision(
    req: SetAdhocItemDecisionRequest,
    actor: ManagerDemoPersona
  ): ManagerAdapterResponse<{
    ticket: ManagerAttendanceTicket;
    eligibility: ManagerTicketEligibility;
    auditEntry: AuditEntry;
  }> {
    const existingDetail = this.getManagerTicketDetail(req.ticketId, actor);
    if (existingDetail.ok === false) {
      return {
        ok: false,
        httpStatus: existingDetail.httpStatus,
        errorCode: existingDetail.errorCode,
        message: existingDetail.message,
        latestTicket: existingDetail.latestTicket,
        isDemoSimulated: true,
      };
    }

    const stored = this.getStoredTicketMutable(req.ticketId)!;
    if (!isAdhocTicketClassification(stored)) {
      return {
        ok: false,
        httpStatus: 422,
        errorCode: "VALIDATION_ERROR",
        message: "Thao tác hậu kiểm hạng mục chỉ áp dụng cho Ticket Ca đột xuất (Ad-hoc).",
        isDemoSimulated: true,
      };
    }
    if (!hasValidAdhocContext(stored)) {
      return {
        ok: false,
        httpStatus: 422,
        errorCode: "VALIDATION_ERROR",
        message:
          "Thiếu ngữ cảnh nghiệp vụ Ca đột xuất (adhoc context không đầy đủ). Không thể ghi nhận quyết định hạng mục.",
        isDemoSimulated: true,
      };
    }

    const itemIdemKey = req.idempotencyKey
      ? `${actor.id}::${req.ticketId}::ITEM::${req.itemId}::${req.idempotencyKey}`
      : null;
    if (itemIdemKey && this.itemDecisionIdempotencyCache.has(itemIdemKey)) {
      return deepClone(this.itemDecisionIdempotencyCache.get(itemIdemKey)!);
    }

    if (stored.employee.employeeId === actor.employeeId) {
      return {
        ok: false,
        httpStatus: 403,
        errorCode: "SELF_APPROVAL_PROHIBITED",
        message: "Không cho phép tự phê duyệt hạng mục trên Ticket của chính mình.",
        isDemoSimulated: true,
      };
    }
    if (!actor.permission.canApproveTickets) {
      return {
        ok: false,
        httpStatus: 403,
        errorCode: "UNAUTHORIZED_ACTION",
        message: "Tài khoản quản lý hiện tại chỉ có quyền xem (Read-Only).",
        isDemoSimulated: true,
      };
    }
    if (stored.attendance.payrollPeriodStatus === "LOCKED") {
      return {
        ok: false,
        httpStatus: 423,
        errorCode: "PAYROLL_PERIOD_LOCKED",
        message: `Kỳ công (${stored.attendance.payrollPeriodLabel}) đang ở trạng thái ĐÃ KHÓA.`,
        isDemoSimulated: true,
      };
    }
    if (stored.status !== "PENDING") {
      return {
        ok: false,
        httpStatus: 409,
        errorCode: "TERMINAL_TICKET",
        message: "Ticket đã ở trạng thái kết thúc.",
        latestTicket: deepClone(stored),
        isDemoSimulated: true,
      };
    }

    const lifecycleCheck = resolveAdhocLifecycleEligibility(stored);
    if (!lifecycleCheck.isActionable) {
      return {
        ok: false,
        httpStatus: 422,
        errorCode: "ADHOC_LIFECYCLE_ACTIVE",
        message:
          lifecycleCheck.reason ||
          "Ca đột xuất chưa đủ điều kiện vòng đời kết thúc hợp lệ để xử lý hậu kiểm.",
        isDemoSimulated: true,
      };
    }

    const baseline = stored.adhoc.standardBaseline ?? null;
    const ev = stored.adhoc.postHocEvaluation ?? null;
    if (!baseline || !ev || baseline.standardTimeStatus !== "CONFIRMED") {
      return {
        ok: false,
        httpStatus: 422,
        errorCode: "VALIDATION_ERROR",
        message: "Vui lòng hoàn tất Thiết lập Giờ làm việc chuẩn (Bước 1) trước.",
        isDemoSimulated: true,
      };
    }

    const activePolicy = this.getAdhocQaPolicyConfig();
    if (
      activePolicy.presetId === "UNVERIFIED_UNAVAILABLE" ||
      activePolicy.policyProvenance === "UNVERIFIED_UNAVAILABLE" ||
      activePolicy.earlyInThresholdMinutes === null ||
      activePolicy.lateInThresholdMinutes === null ||
      activePolicy.earlyOutThresholdMinutes === null ||
      activePolicy.lateOutThresholdMinutes === null
    ) {
      return {
        ok: false,
        httpStatus: 422,
        errorCode: "ADHOC_POLICY_UNVERIFIED",
        message: `Chưa có cấu hình ngưỡng thời gian hiệu lực cho chi nhánh ${stored.employee.branchName}.`,
        isDemoSimulated: true,
      };
    }

    if (
      req.expectedEvaluationId !== ev.evaluationId ||
      req.expectedEvaluationVersion !== ev.evaluationVersion ||
      req.expectedDependencyFingerprint !== ev.dependencyFingerprint
    ) {
      return {
        ok: false,
        httpStatus: 409,
        errorCode: "STALE_ADHOC_EVALUATION",
        message:
          "Kết quả hậu kiểm Bước 1 đã thay đổi hoặc hết hiệu lực. Vui lòng hậu kiểm lại trước khi quyết định hạng mục.",
        latestTicket: deepClone(stored),
        isDemoSimulated: true,
      };
    }

    const itemIdx = stored.items.findIndex((it) => it.itemId === req.itemId);
    if (itemIdx < 0) {
      return {
        ok: false,
        httpStatus: 422,
        errorCode: "VALIDATION_ERROR",
        message: `Không tìm thấy hạng mục hậu kiểm "${req.itemId}" thuộc phiên bản hiện tại.`,
        isDemoSimulated: true,
      };
    }
    const targetItem: ManagerTicketItem = stored.items[itemIdx];
    const situation: AdhocSubmissionSituation =
      targetItem.submissionSituation ?? "NO_SUBMISSION";

    if (
      situation === "NO_SUBMISSION" &&
      activePolicy.unsubmittedItemAuthority !== "ALLOW_DEMO_VIOLATION_ADJUDICATION" &&
      req.decisionType !== "APPROVE_EXPLANATION" &&
      req.decisionType !== "REJECT_EXPLANATION" &&
      req.decisionType !== "REGULARIZE_MISSING_OUT"
    ) {
      return {
        ok: false,
        httpStatus: 422,
        errorCode: "ADHOC_POLICY_UNVERIFIED",
        message:
          "Chính sách hiện tại chưa ủy quyền xử lý vi phạm khi nhân viên chưa nộp giải trình/bằng chứng.",
        isDemoSimulated: true,
      };
    }

    const liveFingerprint = computeAdhocCalculationFingerprint({
      ticket: stored,
      baseline,
      policy: activePolicy,
    });
    if (ev.dependencyFingerprint !== liveFingerprint) {
      return {
        ok: false,
        httpStatus: 409,
        errorCode: "STALE_ADHOC_EVALUATION",
        message:
          "Kết quả hậu kiểm Bước 1 đã thay đổi hoặc hết hiệu lực. Vui lòng hậu kiểm lại trước khi quyết định hạng mục.",
        latestTicket: deepClone(stored),
        isDemoSimulated: true,
      };
    }

    const itemEvidenceGate = resolveAdhocItemEvidenceGate(targetItem, stored.id);
    const isMissingInItem = itemEvidenceGate.isUnsupportedMissingIn;
    const isMissingOutItem = itemEvidenceGate.isMissingOutDirection;
    const isMissingItem = isMissingInItem || isMissingOutItem;
    const isOtItem = targetItem.itemType === "LATE_OUT_OT";
    const trimmedNote = req.note?.trim() || null;

    // SC14-R3-F08: Missing In inside Ad-hoc NEVER accepts Missing Out regularization!
    if (isMissingInItem && req.decisionType === "REGULARIZE_MISSING_OUT") {
      return {
        ok: false,
        httpStatus: 422,
        errorCode: "VALIDATION_ERROR",
        message:
          itemEvidenceGate.reason ||
          "Hạng mục Thiếu chấm vào (chiều Vào) nằm ngoài phạm vi hợp thức hóa Thiếu chấm ra (Missing Out).",
        isDemoSimulated: true,
      };
    }

    let isViolationOnly = false;
    let otApproved: boolean | null | undefined = undefined;
    let recordedOtMinutes: number | null | undefined = undefined;
    let payableAdjustmentMinutes: number | null = 0;
    let stagedEvidenceAdjustmentMinutes: number | null = 0;
    let contributionType: AdhocItemDecisionState["contributionType"] = "NONE";
    let adjustmentProvenance: AdhocItemDecisionState["adjustmentProvenance"] = "NOT_APPLICABLE";
    let approvedOutIso: string | null | undefined = undefined;
    let approvedOutDisplay: string | null | undefined = undefined;
    let reconciliationRecord: AdhocApprovedOutReconciliationRecord | null = null;
    let reconciliationAuditDetail: string | null = null;
    let newItemStatus: ManagerTicketItem["status"] = "APPROVED";
    let auditDecisionLabel = "";

    // Enforce BD-02 Authentic Submission Semantics + UI-02 + SC14-R3-F02 + SC14-R3-F05 + SC14-R3-F08
    if (situation === "NO_SUBMISSION") {
      if (
        req.decisionType === "APPROVE_EXPLANATION" ||
        req.decisionType === "REJECT_EXPLANATION"
      ) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            "Hạng mục chưa có giải trình hay bằng chứng từ nhân viên; không thể chọn Duyệt hoặc Từ chối giải trình.",
          isDemoSimulated: true,
        };
      }
      if (isMissingItem && req.decisionType === "REGULARIZE_MISSING_OUT") {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            "Chiều chấm công còn thiếu bắt buộc phải có bằng chứng ngoại lệ hợp lệ theo HH-764.",
          isDemoSimulated: true,
        };
      }
      if (activePolicy.unsubmittedItemAuthority !== "ALLOW_DEMO_VIOLATION_ADJUDICATION") {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "ADHOC_POLICY_UNVERIFIED",
          message:
            "Chính sách hiện tại chưa ủy quyền xử lý vi phạm khi nhân viên chưa nộp giải trình/bằng chứng.",
          isDemoSimulated: true,
        };
      }

      isViolationOnly = true;
      if (isOtItem) {
        contributionType = "OT_ALL_OR_NONE";
        if (
          req.decisionType === "OT_APPROVED" ||
          req.decisionType === "APPROVE_VIOLATION_ONLY"
        ) {
          otApproved = true;
          recordedOtMinutes = targetItem.eligibleOtMinutes ?? ev.eligibleOtMinutes ?? 0;
          // SC14-R3-F05: Never duplicate OT minutes into Evidence payableAdjustmentMinutes!
          payableAdjustmentMinutes = 0;
          stagedEvidenceAdjustmentMinutes = 0;
          newItemStatus = "APPROVED";
          auditDecisionLabel = `Có tính OT (${recordedOtMinutes}p · Không có giải trình)`;
        } else if (
          req.decisionType === "OT_REJECTED" ||
          req.decisionType === "REJECT_VIOLATION_ONLY"
        ) {
          otApproved = false;
          recordedOtMinutes = 0;
          payableAdjustmentMinutes = 0;
          stagedEvidenceAdjustmentMinutes = 0;
          newItemStatus = "REJECTED";
          auditDecisionLabel = "Không tính OT (0p · Không có giải trình)";
        } else {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message: "Hạng mục Ra trễ/OT yêu cầu chọn Có tính OT hoặc Không tính OT.",
            isDemoSimulated: true,
          };
        }
      } else if (isMissingOutItem && req.decisionType === "REJECT_MISSING_OUT") {
        payableAdjustmentMinutes = 0;
        stagedEvidenceAdjustmentMinutes = 0;
        newItemStatus = "REJECTED";
        auditDecisionLabel = "Từ chối hợp thức hóa chiều chấm ra (Không có giải trình)";
      } else if (!isMissingInItem && req.decisionType === "APPROVE_VIOLATION_ONLY") {
        // UI-02: Single explicit violation-recording action (0 adjustment, no fabricated explanation decision)
        payableAdjustmentMinutes = 0;
        stagedEvidenceAdjustmentMinutes = 0;
        newItemStatus = "APPROVED";
        auditDecisionLabel = "Ghi nhận vi phạm (Không có giải trình · 0 phút cộng công)";
      } else {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message: isMissingInItem
            ? "Hạng mục Thiếu chấm vào chưa có cơ chế xử lý trực tiếp ở Bước 2 Ca đột xuất."
            : "Hạng mục sai lệch chưa có giải trình chỉ hỗ trợ thao tác 'Ghi nhận vi phạm (chưa có giải trình)' với điều chỉnh công = 0 phút.",
          isDemoSimulated: true,
        };
      }
    } else if (situation === "REASON_ONLY") {
      if (req.decisionType === "REGULARIZE_MISSING_OUT") {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            "Hình thức Chỉ giải trình không đủ điều kiện hợp thức hóa chiều chấm công bị thiếu.",
          isDemoSimulated: true,
        };
      }
      if (isOtItem) {
        contributionType = "OT_ALL_OR_NONE";
        if (req.decisionType === "OT_APPROVED" || req.decisionType === "APPROVE_EXPLANATION") {
          otApproved = true;
          recordedOtMinutes = targetItem.eligibleOtMinutes ?? ev.eligibleOtMinutes ?? 0;
          payableAdjustmentMinutes = 0;
          stagedEvidenceAdjustmentMinutes = 0;
          newItemStatus = "APPROVED";
          auditDecisionLabel = `Duyệt giải trình & Có tính OT (${recordedOtMinutes}p)`;
        } else if (req.decisionType === "OT_REJECTED" || req.decisionType === "REJECT_EXPLANATION") {
          otApproved = false;
          recordedOtMinutes = 0;
          payableAdjustmentMinutes = 0;
          stagedEvidenceAdjustmentMinutes = 0;
          newItemStatus = "REJECTED";
          auditDecisionLabel = "Không tính OT / Từ chối giải trình OT (0p)";
        } else {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message: "Vui lòng chọn Có tính OT hoặc Không tính OT.",
            isDemoSimulated: true,
          };
        }
      } else if (req.decisionType === "APPROVE_EXPLANATION") {
        payableAdjustmentMinutes = 0;
        stagedEvidenceAdjustmentMinutes = 0;
        newItemStatus = "APPROVED";
        auditDecisionLabel = "Duyệt giải trình (0p cộng công ngoại lệ)";
      } else if (
        req.decisionType === "REJECT_EXPLANATION" ||
        (isMissingOutItem && req.decisionType === "REJECT_MISSING_OUT")
      ) {
        payableAdjustmentMinutes = 0;
        stagedEvidenceAdjustmentMinutes = 0;
        newItemStatus = "REJECTED";
        auditDecisionLabel = "Từ chối giải trình";
      } else {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message: "Quyết định không khớp với hạng mục Chỉ giải trình (REASON_ONLY).",
          isDemoSimulated: true,
        };
      }
    } else {
      // EVIDENCE_EXCEPTION
      if (isMissingInItem) {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message:
            itemEvidenceGate.reason ||
            "Hạng mục Thiếu chấm vào không thuộc phạm vi hợp thức hóa Thiếu chấm ra ở Bước 2 Ca đột xuất.",
          isDemoSimulated: true,
        };
      } else if (isMissingOutItem) {
        if (req.decisionType === "REGULARIZE_MISSING_OUT") {
          if (!itemEvidenceGate.canRenderApprovedOutControls) {
            return {
              ok: false,
              httpStatus: 422,
              errorCode: "VALIDATION_ERROR",
              message:
                itemEvidenceGate.reason ||
                "Bằng chứng hạng mục chưa đủ điều kiện hợp thức hóa chiều chấm ra.",
              isDemoSimulated: true,
            };
          }
          const outCheck = validateMissingPunchApprovedTime({
            direction: "MISSING_OUT",
            approvedDateTimeIso: req.approvedOutDateTimeIso,
            workDateIso: stored.attendance.workDateIso,
            counterpartRawIso: stored.attendance.rawActualInIso,
            counterpartRawTime: stored.rawAttendanceFacts.rawActualInTime,
          });
          if (outCheck.ok === false) {
            return {
              ok: false,
              httpStatus: 422,
              errorCode: "VALIDATION_ERROR",
              message: outCheck.message,
              isDemoSimulated: true,
            };
          }
          // SC14-R31-F01 & F02: Validate occurrence date context & candidate interval on regularized Missing Out BEFORE mutating!
          const nextWorkDateIso = addCalendarDaysIso(stored.attendance.workDateIso, 1);
          const outLocalDate = resolveIsoLocalCalendarDate(outCheck.normalizedIso);
          if (
            outLocalDate !== stored.attendance.workDateIso &&
            outLocalDate !== nextWorkDateIso
          ) {
            return {
              ok: false,
              httpStatus: 422,
              errorCode: "VALIDATION_ERROR",
              message:
                "Giờ chấm ra được duyệt phải thuộc ngày làm việc của ca đột xuất hoặc ngày kế tiếp qua nửa đêm hợp lệ.",
              isDemoSimulated: true,
            };
          }
          const candCheck = recomputeAdhocCandidateForResolvedOut({
            payableStartCandidateIso: ev.payableStartCandidateIso,
            approvedOutIso: outCheck.normalizedIso,
            baseline,
            policy: activePolicy,
          });
          if (candCheck.ok === false) {
            return {
              ok: false,
              httpStatus: 422,
              errorCode: candCheck.errorCode,
              message: candCheck.message,
              isDemoSimulated: true,
            };
          }
          // BD-SC15-03 (Human BA Accepted — Option C): Authoritative Approved Out Reconciliation Gate
          // Enforced AFTER Evidence Gate & Time-Range validation so invalid evidence/time always fail first.
          // NEVER auto-caps or truncates; fail-closed with zero mutation if required reconciliation is missing/invalid.
          const reconEval = evaluateAdhocApprovedOutReconciliation({
            ticket: stored,
            resolvedOfficialInIso: ev.officialInIso,
            proposedApprovedOutIso: outCheck.normalizedIso,
          });
          if (reconEval.reconciliationRequired) {
            const reconInput = req.reconciliation ?? null;
            if (!reconInput || reconInput.evidenceReviewedConfirmed !== true) {
              return {
                ok: false,
                httpStatus: 422,
                errorCode: "VALIDATION_ERROR",
                message:
                  "Giờ chấm ra đề xuất vượt mốc hệ thống tự đóng ca hoặc giao với lịch ca tiêu chuẩn. Vui lòng xác nhận đã đối chiếu bằng chứng và nhập lý do đối soát bắt buộc.",
                isDemoSimulated: true,
              };
            }
            const trimmedReconReason = (reconInput.reconciliationReason || "").trim();
            if (!trimmedReconReason) {
              return {
                ok: false,
                httpStatus: 422,
                errorCode: "VALIDATION_ERROR",
                message:
                  "Bắt buộc nhập lý do đối soát hợp lệ khi giờ chấm ra đề xuất vượt mốc hệ thống tự đóng ca hoặc giao với lịch ca tiêu chuẩn.",
                isDemoSimulated: true,
              };
            }
            if (
              reconInput.reviewedApprovedOutIso &&
              reconInput.reviewedApprovedOutIso !== outCheck.normalizedIso
            ) {
              return {
                ok: false,
                httpStatus: 422,
                errorCode: "VALIDATION_ERROR",
                message:
                  "Giờ chấm ra đã thay đổi so với giá trị được xác nhận đối soát. Vui lòng đối soát lại giờ chấm ra mới.",
                isDemoSimulated: true,
              };
            }
            if (
              reconInput.reviewedSystemClosedAt &&
              reconEval.systemClosedAtDisplay &&
              reconInput.reviewedSystemClosedAt !== reconEval.systemClosedAtDisplay
            ) {
              return {
                ok: false,
                httpStatus: 409,
                errorCode: "STALE_ADHOC_EVALUATION",
                message:
                  "Mốc hệ thống tự đóng ca đã thay đổi so với phiên bản đang đối soát. Vui lòng tải lại và đối soát lại.",
                latestTicket: deepClone(stored),
                isDemoSimulated: true,
              };
            }
            if (
              reconInput.reviewedShiftBCode &&
              reconEval.referenceShiftCode &&
              reconInput.reviewedShiftBCode !== reconEval.referenceShiftCode
            ) {
              return {
                ok: false,
                httpStatus: 409,
                errorCode: "STALE_ADHOC_EVALUATION",
                message:
                  "Thông tin ca tiêu chuẩn liền kề đã thay đổi so với phiên bản đang đối soát. Vui lòng tải lại và đối soát lại.",
                latestTicket: deepClone(stored),
                isDemoSimulated: true,
              };
            }

            const reconConfirmedAt = this.formatCurrentBusinessNow();
            reconciliationRecord = {
              required: true,
              exceedsSystemClosedAt: reconEval.exceedsSystemClosedAt,
              overlapsStandardShiftSchedule: reconEval.overlapsStandardShiftSchedule,
              closureOverrunMinutes: reconEval.closureOverrunMinutes,
              scheduleOverlapMinutes: reconEval.scheduleOverlapMinutes,
              reviewedApprovedOutIso: outCheck.normalizedIso,
              reviewedApprovedOutDisplay: outCheck.displayDateTime,
              systemClosedAtDisplay: reconEval.systemClosedAtDisplay,
              referenceShiftCode: reconEval.referenceShiftCode,
              referenceShiftName: reconEval.referenceShiftName,
              referenceShiftWindowDisplay: reconEval.referenceShiftWindowDisplay,
              reconciliationReason: trimmedReconReason,
              evidenceReviewedConfirmed: true,
              evidenceSnapshotRef: targetItem.evidenceSnapshotRef ?? null,
              evidenceFileNames: (targetItem.submittedSnapshot?.attachments ?? []).map(
                (att) => att.fileName
              ),
              actorName: actor.displayName,
              actorRole: actor.permission.roleLabel,
              confirmedAt: reconConfirmedAt,
              evaluationVersion: ev.evaluationVersion,
              lifecycleState: "STAGED",
            };

            const reconParts: string[] = [
              reconEval.exceedsSystemClosedAt
                ? "Đã đối soát giờ ra vượt mốc tự đóng ca."
                : "Đã đối soát giờ ra giao với lịch ca tiêu chuẩn.",
              `Giờ ra đề xuất: ${outCheck.displayDateTime}.`,
            ];
            if (reconEval.systemClosedAtDisplay) {
              reconParts.push(`Mốc hệ thống tự đóng: ${reconEval.systemClosedAtDisplay}.`);
            }
            if (reconEval.exceedsSystemClosedAt && reconEval.closureOverrunMinutes !== null) {
              reconParts.push(`Vượt mốc tự đóng ca: ${reconEval.closureOverrunMinutes} phút.`);
            }
            if (
              reconEval.overlapsStandardShiftSchedule &&
              reconEval.scheduleOverlapMinutes !== null
            ) {
              const shiftRefText = reconEval.referenceShiftName
                ? ` (${reconEval.referenceShiftName}${
                    reconEval.referenceShiftWindowDisplay
                      ? ` ${reconEval.referenceShiftWindowDisplay}`
                      : ""
                  })`
                : "";
              reconParts.push(
                `Giao với lịch ca tiêu chuẩn${shiftRefText}: ${reconEval.scheduleOverlapMinutes} phút.`
              );
            }
            reconParts.push(`Lý do: ${trimmedReconReason}`);
            reconciliationAuditDetail = reconParts.join(" ");
          } else {
            reconciliationRecord = null;
          }

          approvedOutIso = outCheck.normalizedIso;
          approvedOutDisplay = outCheck.displayDateTime;
          payableAdjustmentMinutes = 0;
          stagedEvidenceAdjustmentMinutes = 0;
          contributionType = "MISSING_OUT_REGULARIZATION";
          newItemStatus = "APPROVED";
          auditDecisionLabel = reconciliationRecord
            ? `Hợp thức hóa giờ chấm ra (${outCheck.displayDateTime}) · Đã đối soát vượt mốc tự đóng ca`
            : `Hợp thức hóa giờ chấm ra (${outCheck.displayDateTime})`;
        } else if (req.decisionType === "REJECT_MISSING_OUT" || req.decisionType === "REJECT_EXPLANATION") {
          approvedOutIso = null;
          approvedOutDisplay = null;
          reconciliationRecord = null;
          payableAdjustmentMinutes = 0;
          stagedEvidenceAdjustmentMinutes = 0;
          contributionType = "NONE";
          newItemStatus = "REJECTED";
          auditDecisionLabel = "Từ chối hợp thức hóa chiều chấm ra";
        } else {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message: "Vui lòng nhập Giờ chấm ra được duyệt hoặc Từ chối hợp thức hóa.",
            isDemoSimulated: true,
          };
        }
      } else if (isOtItem) {
        contributionType = "OT_ALL_OR_NONE";
        if (req.decisionType === "OT_APPROVED" || req.decisionType === "APPROVE_EXPLANATION") {
          if (!itemEvidenceGate.isEvidenceEligible) {
            return {
              ok: false,
              httpStatus: 422,
              errorCode: "VALIDATION_ERROR",
              message: itemEvidenceGate.reason || "Bằng chứng chưa đủ điều kiện ghi nhận OT.",
              isDemoSimulated: true,
            };
          }
          otApproved = true;
          recordedOtMinutes = targetItem.eligibleOtMinutes ?? ev.eligibleOtMinutes ?? 0;
          // SC14-R3-F05: Keep OT separate from Evidence PayableAdjustment!
          payableAdjustmentMinutes = 0;
          stagedEvidenceAdjustmentMinutes = 0;
          newItemStatus = "APPROVED";
          auditDecisionLabel = `Có tính OT (${recordedOtMinutes}p)`;
        } else if (req.decisionType === "OT_REJECTED" || req.decisionType === "REJECT_EXPLANATION") {
          otApproved = false;
          recordedOtMinutes = 0;
          payableAdjustmentMinutes = 0;
          stagedEvidenceAdjustmentMinutes = 0;
          newItemStatus = "REJECTED";
          auditDecisionLabel = "Không tính OT (0p)";
        } else {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: "VALIDATION_ERROR",
            message: "Hạng mục Ra trễ/OT yêu cầu chọn Có tính OT hoặc Không tính OT.",
            isDemoSimulated: true,
          };
        }
      } else if (req.decisionType === "APPROVE_EXPLANATION") {
        // SC14-R3-F02: Resolve demo-local authorized Evidence PayableAdjustment without mutating Official Time!
        const adjResolution = resolveAdhocItemEvidenceAdjustment(targetItem);
        if (adjResolution.ok === false) {
          return {
            ok: false,
            httpStatus: 422,
            errorCode: adjResolution.errorCode,
            message: adjResolution.message,
            isDemoSimulated: true,
          };
        }
        payableAdjustmentMinutes = adjResolution.authorizedMinutes;
        stagedEvidenceAdjustmentMinutes = adjResolution.authorizedMinutes;
        contributionType = "EVIDENCE_ADJUSTMENT";
        adjustmentProvenance = adjResolution.provenance;
        newItemStatus = "APPROVED";
        auditDecisionLabel = `Duyệt ngoại lệ có bằng chứng (+${adjResolution.authorizedMinutes}p điều chỉnh công ngoại lệ)`;
      } else if (req.decisionType === "REJECT_EXPLANATION") {
        payableAdjustmentMinutes = 0;
        stagedEvidenceAdjustmentMinutes = 0;
        contributionType = "NONE";
        adjustmentProvenance = "NOT_APPLICABLE";
        newItemStatus = "REJECTED";
        auditDecisionLabel = "Từ chối ngoại lệ có bằng chứng (0p điều chỉnh)";
      } else {
        return {
          ok: false,
          httpStatus: 422,
          errorCode: "VALIDATION_ERROR",
          message: "Quyết định không hợp lệ cho hạng mục có bằng chứng.",
          isDemoSimulated: true,
        };
      }
    }

    // SC14-R3-F07: Deterministic retry / duplicate item-decision protection!
    // If this item ALREADY holds the exact same decision in the current evaluationVersion
    // (allowing pre-decision expectedVersion or current stored.version), return idempotently
    // WITHOUT bumping ticket.version, duplicating adjustments, or appending duplicate audit!
    const existingItemDec = targetItem.itemDecision;
    if (
      existingItemDec &&
      existingItemDec.decisionType === req.decisionType &&
      (existingItemDec.approvedOutIso ?? null) === (approvedOutIso ?? null) &&
      (existingItemDec.note ?? null) === trimmedNote &&
      Boolean(existingItemDec.reconciliation?.required) ===
        Boolean(reconciliationRecord?.required) &&
      (existingItemDec.reconciliation?.reconciliationReason ?? null) ===
        (reconciliationRecord?.reconciliationReason ?? null) &&
      req.expectedVersion === stored.version
    ) {
      const existingAudit =
        [...stored.decisionHistory]
          .reverse()
          .find(
            (a) =>
              a.actionType === "ADHOC_ITEM_DECIDED" &&
              a.evaluationVersion === ev.evaluationVersion &&
              a.itemId === targetItem.itemId
          ) ?? stored.decisionHistory[stored.decisionHistory.length - 1];
      const clonedSame = deepClone(stored);
      const sameRes: ManagerAdapterSuccess<{
        ticket: ManagerAttendanceTicket;
        eligibility: ManagerTicketEligibility;
        auditEntry: AuditEntry;
      }> = {
        ok: true,
        httpStatus: 200,
        data: {
          ticket: clonedSame,
          eligibility: this.getManagerTicketEligibility(clonedSame, actor),
          auditEntry: deepClone(existingAudit),
        },
        isDemoSimulated: true,
      };
      if (itemIdemKey) {
        this.itemDecisionIdempotencyCache.set(itemIdemKey, deepClone(sameRes));
      }
      return sameRes;
    }

    if (req.expectedVersion !== stored.version) {
      return {
        ok: false,
        httpStatus: 409,
        errorCode: "STALE_TICKET_CONFLICT",
        message: "Dữ liệu Ticket đã cũ (phiên bản không khớp). Vui lòng tải lại.",
        latestTicket: deepClone(stored),
        isDemoSimulated: true,
      };
    }

    // V2-F02: Update ONLY item decision & ticket concurrency version — NEVER bump evaluationVersion or alter dependencyFingerprint!
    const nowStr = this.formatCurrentBusinessNow();
    const decisionId =
      targetItem.itemDecision?.decisionId ?? targetItem.decisionId ?? `DEC-${targetItem.itemId}`;
    const nextRevision = (targetItem.itemDecision?.decisionRevision ?? 0) + 1;
    const updatedItem: ManagerTicketItem = {
      ...targetItem,
      status: newItemStatus,
      decisionId,
      itemDecision: {
        decisionId,
        decisionType: req.decisionType,
        isViolationOnlyAdjudication: isViolationOnly,
        otApproved,
        recordedOtMinutes,
        payableAdjustmentMinutes,
        stagedEvidenceAdjustmentMinutes,
        contributionType,
        adjustmentProvenance,
        suppressedByDecisionCode: null,
        effectivePayableAdjustmentMinutes: 0,
        effectiveRecordedOtMinutes: 0,
        effectiveApprovedOutDisplay: null,
        suppressedReason: null,
        decisionRevision: nextRevision,
        approvedOutIso,
        approvedOutDisplay,
        reconciliation: reconciliationRecord,
        decidedBy: actor.displayName,
        decidedAt: nowStr,
        note: trimmedNote,
      },
    };
    stored.items = stored.items.map((it, i) => (i === itemIdx ? updatedItem : it));

    // Recompute aggregate staged OT, staged Evidence adjustment, and resolved Missing Out preview on current evaluation
    const currentEvalItems = stored.items.filter(
      (it) => it.evaluationVersion === ev.evaluationVersion
    );
    if (isOtItem) {
      ev.recordedOtMinutes = recordedOtMinutes ?? 0;
    }
    ev.stagedEvidenceAdjustmentMinutes = currentEvalItems.reduce((sum, it) => {
      const adj =
        it.itemDecision?.contributionType === "EVIDENCE_ADJUSTMENT"
          ? it.itemDecision.stagedEvidenceAdjustmentMinutes ?? 0
          : 0;
      return sum + adj;
    }, 0);
    ev.effectiveEvidenceAdjustmentMinutes = 0;
    ev.effectiveRecordedOtMinutes = 0;

    if (isMissingOutItem) {
      if (req.decisionType === "REGULARIZE_MISSING_OUT" && approvedOutIso && approvedOutDisplay) {
        ev.resolvedApprovedOutIso = approvedOutIso;
        ev.resolvedApprovedOutDisplay = approvedOutDisplay;
        const candRecomp = recomputeAdhocCandidateForResolvedOut({
          payableStartCandidateIso: ev.payableStartCandidateIso,
          approvedOutIso,
          baseline,
          policy: activePolicy,
        });
        if (candRecomp.ok) {
          ev.payableEndCandidateIso = candRecomp.payableEndCandidateIso;
          ev.payableEndCandidateDisplay = candRecomp.payableEndCandidateDisplay;
          ev.candidatePayableIntervalMinutes = candRecomp.candidatePayableIntervalMinutes;
        }
      } else {
        ev.resolvedApprovedOutIso = null;
        ev.resolvedApprovedOutDisplay = null;
        ev.payableEndCandidateIso = null;
        ev.payableEndCandidateDisplay =
          req.decisionType === "REJECT_MISSING_OUT" || req.decisionType === "REJECT_EXPLANATION"
            ? "Chưa xác định (Đã từ chối hợp thức hóa giờ ra)"
            : "Chưa xác định (Thiếu chấm ra)";
        ev.candidatePayableIntervalMinutes = null;
      }
    }

    stored.attendance.currentPayableLabel = resolveAdhocPendingStatusReadback(stored).payableStatusLabel;
    stored.version += 1;

    const auditEntry: AuditEntry = {
      id: `AUD-${stored.id}-ITEM-${Date.now()}-R${nextRevision}-S${this.nextAuditSequence++}`,
      timestamp: nowStr,
      actorName: actor.displayName,
      actorRole: actor.permission.roleLabel,
      actionType: "ADHOC_ITEM_DECIDED",
      previousStatus: stored.status,
      newStatus: stored.status,
      newDecision: `${targetItem.title}: ${auditDecisionLabel}`,
      reason: reconciliationAuditDetail
        ? trimmedNote
          ? `${reconciliationAuditDetail} · Ghi chú: ${trimmedNote}`
          : reconciliationAuditDetail
        : trimmedNote || auditDecisionLabel,
      evaluationVersion: ev.evaluationVersion,
      itemId: targetItem.itemId,
      decisionId,
      sourceSubmissionId: targetItem.sourceSubmissionId ?? undefined,
      evidenceSnapshotRef: targetItem.evidenceSnapshotRef ?? undefined,
      isViolationOnlyAdjudication: isViolationOnly,
      reconciliationSummary: reconciliationRecord ? deepClone(reconciliationRecord) : undefined,
    };
    stored.decisionHistory.push(auditEntry);

    const cloned = deepClone(stored);
    const successRes: ManagerAdapterSuccess<{
      ticket: ManagerAttendanceTicket;
      eligibility: ManagerTicketEligibility;
      auditEntry: AuditEntry;
    }> = {
      ok: true,
      httpStatus: 200,
      data: {
        ticket: cloned,
        eligibility: this.getManagerTicketEligibility(cloned, actor),
        auditEntry,
      },
      isDemoSimulated: true,
    };
    if (itemIdemKey) {
      this.itemDecisionIdempotencyCache.set(itemIdemKey, deepClone(successRes));
    }
    return successRes;
  }

  public getManagerTicketDecisionHistory(
    ticketId: string,
    actor: ManagerDemoPersona
  ): ManagerAdapterResponse<AuditEntry[]> {
    const detail = this.getManagerTicketDetail(ticketId, actor);
    if (detail.ok === false) {
      return {
        ok: false,
        httpStatus: detail.httpStatus,
        errorCode: detail.errorCode,
        message: detail.message,
        latestTicket: detail.latestTicket,
        isDemoSimulated: true,
      };
    }
    return {
      ok: true,
      httpStatus: 200,
      data: deepClone(detail.data.ticket.decisionHistory),
      isDemoSimulated: true,
    };
  }
}

export const managerTicketApprovalAdapter = new LocalDemoManagerTicketApprovalAdapter();
