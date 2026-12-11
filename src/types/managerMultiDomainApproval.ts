/**
 * HMK HRM Mobile — Manager Multi-Domain Approval Suite Models (R1.2)
 * Business Authority: Core FRS v1.4.4.2, HH-783 R2.0, DOC-RULE-35, DOC-RULE-42, HH-728 v1.1
 *
 * Architectural Guard:
 * Strictly separated, discriminated domain models for:
 * - MODULE A: Shift Swap Approval (SHIFT_SWAP)
 * - MODULE B: Shift Registration Cancellation Approval (SHIFT_REGISTRATION_CANCELLATION)
 * - MODULE C1: Leave Request Approval (LEAVE_REQUEST — HH-783 R2.0 + Legacy Historical/Emergency)
 * - MODULE C2: Leave Cancellation Request Approval (LEAVE_CANCEL_REQUEST — FR-LV-11)
 * - PART F/G: Multi-Domain QC Controller & Cross-Domain Integration (XDOM-01..XDOM-08)
 *
 * No universal nullable attendance-shaped request object is used.
 */

import type { PayrollPeriodStatus } from "@/types/managerTicketApproval";

export type MultiDomainAdapterResult<T> =
  | {
      ok: true;
      data: T;
      httpStatus?: 400 | 403 | 404 | 409 | 422;
      code?: string;
      message?: string;
    }
  | {
      ok: false;
      httpStatus: 400 | 403 | 404 | 409 | 422;
      code: string;
      message: string;
    };

// ============================================================================
// 1. SHARED OPERATIONAL SCHEDULE, EMPLOYEE & SKILL ENTITIES
// ============================================================================

export type SkillTagId =
  | "CASHIER"
  | "BARISTA"
  | "SALES_ADVISOR"
  | "WAREHOUSE";

export interface SkillTagDefinition {
  id: SkillTagId;
  code: SkillTagId;
  labelVi: string;
}

export type EmployeeLifecycleStatus = "ACTIVE" | "INACTIVE";
export type EmploymentContractStage = "OFFICIAL" | "PROBATION";

export interface OperationalEmployeeProfile {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  roleTitle: string;
  status: EmployeeLifecycleStatus;
  employmentStage: EmploymentContractStage;
  primaryBranchId: string;
  primaryBranchName: string;
  clusterId: string;
  regionId: string;
  activeWorkingBranchIds: string[];
  activeWorkingBranchNames: string[];
  activeSkillTags: SkillTagId[];
}

export type ShiftInstancePublishState = "PENDING_APPROVAL" | "PUBLISHED";

export interface ShiftSkillQuotaBucket {
  skillTagId: SkillTagId;
  skillLabelVi: string;
  totalQuota: number;
  /** Held by OFFICIAL pending/approved registrations; PROBATION does NOT consume availableSlots */
  officialHeldCount: number;
  probationPendingCount: number;
  availableSlots: number;
  effectiveMinStaffing: number;
  assignedActiveCount: number;
}

export interface OperationalShiftInstance {
  shiftInstanceId: string;
  globalShiftId: string;
  shiftCode: string;
  shiftName: string;
  branchId: string;
  branchName: string;
  clusterId: string;
  regionId: string;
  /** Business Work Date anchored to Shift Start Date (dd/MM/yyyy & YYYY-MM-DD) */
  businessWorkDate: string;
  businessWorkDateIso: string;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  isCrossDay: boolean;
  startDateTimeIso: string;
  endDateTimeIso: string;
  durationMinutes: number;
  publishState: ShiftInstancePublishState;
  payrollPeriodId: string;
  payrollPeriodLabel: string;
  payrollPeriodStatus: PayrollPeriodStatus;
  skillQuotas: Record<SkillTagId, ShiftSkillQuotaBucket>;
}

export type ShiftRegistrationOrigin = "MANUAL_REGISTRATION" | "RECURRING_SHIFT";
export type ShiftRegistrationState = "PENDING" | "APPROVED" | "REJECTED";

export interface OperationalShiftRegistration {
  registrationId: string;
  shiftInstanceId: string;
  employeeId: string;
  requestedSkillTagId: SkillTagId;
  requestedSkillLabelVi: string;
  status: ShiftRegistrationState;
  origin: ShiftRegistrationOrigin;
  recurringSeriesId?: string | null;
  /** True only for OFFICIAL employee registration that consumed a skill slot */
  consumedOfficialQuotaSlot: boolean;
  registeredAtDisplay: string;
  linkedAssignmentId?: string | null;
}

export type ShiftAssignmentState =
  | "ACTIVE"
  | "TRANSFERRED_BY_SWAP"
  | "REMOVED_BY_LEAVE"
  | "CANCELLED";

export interface OperationalShiftAssignment {
  assignmentId: string;
  shiftInstanceId: string;
  employeeId: string;
  assignedSkillTagId: SkillTagId;
  assignedSkillLabelVi: string;
  status: ShiftAssignmentState;
  assignedAtDisplay: string;
  sourceNote?: string;
  /** Structured sequential assignment lineage pointer (previous assignment on the same shift) */
  previousAssignmentId?: string | null;
  /** Structured prior approved swap request ID that produced this assignment */
  originSwapRequestId?: string | null;
}

export interface DomainAuditEvent {
  eventId: string;
  atDisplay: string; // dd/MM/yyyy HH:mm
  actorName: string;
  actorRole: string;
  actionLabelVi: string;
  detailVi: string;
  tone: "NEUTRAL" | "SUCCESS" | "WARNING" | "DANGER";
}

// ============================================================================
// 2. MODULE A — ĐỔI CA (SHIFT_SWAP)
// ============================================================================

export type ShiftSwapMode = "ONE_WAY_TRANSFER" | "TWO_WAY_EXCHANGE";

export type ShiftSwapRequestStatus =
  | "WAITING_PEER"
  | "WAITING_MANAGER"
  | "APPROVED"
  | "REJECTED"
  | "CANCELLED"
  | "EXPIRED"
  | "INVALIDATED_BY_LEAVE";

export type ShiftSwapEligibilityState =
  | "ELIGIBLE"
  | "INELIGIBLE"
  | "CONTRACT_UNVERIFIED";

export interface ShiftSwapValidationCheck {
  code: string;
  labelVi: string;
  passed: boolean;
  detailVi: string;
  blocking: boolean;
}

export interface ShiftSwapRequest {
  domain: "SHIFT_SWAP";
  requestId: string;
  requestCode: string;
  scenarioCode?: string;
  swapMode: ShiftSwapMode;
  status: ShiftSwapRequestStatus;
  version: number;
  shiftInstanceId: string;
  sourceAssignmentId: string;
  branchId: string;
  branchName: string;
  requesterEmployeeId: string;
  recipientEmployeeId: string;
  transferredSkillTagId: SkillTagId;
  transferredSkillLabelVi: string;
  peerAccepted: boolean;
  peerAcceptedAtDisplay: string | null;
  timeFenceSatisfied: boolean;
  timeFenceDeadlineDisplay: string;
  /** Existing prototype Time Fence lead time in minutes (default 240 = 4 hours before shift start) */
  timeFenceLeadMinutes?: number;
  /** Controlled scenario-level simulated business clock (ISO 8601 +07:00), e.g., SW-12 post-cutoff */
  simulatedBusinessClockIso?: string | null;
  /** CR-12SEP-01: Peer Swap bypasses Labor Budget warning without bypassing Branch/Skill/Overlap/Leave */
  laborBudgetExceededAtBranch: boolean;
  employeeReason: string;
  submittedAtDisplay: string;
  managerDecisionNote: string | null;
  decidedByName: string | null;
  decidedByRole: string | null;
  decidedAtDisplay: string | null;
  /** Simulated business clock timestamp used at decision commit (ISO 8601) */
  decidedBusinessClockIso?: string | null;
  /** Actual real-world execution timestamp recorded separately from simulated business clock */
  decidedActualExecutedAtDisplay?: string | null;
  /** Prototype notification delivery transparency (SIMULATED / NOT_VERIFIED, never claimed as live push) */
  notificationDeliveryRecord?: {
    status: "SIMULATED" | "NOT_VERIFIED";
    recipientIds: string[];
    summaryVi: string;
  } | null;
  /** Optional real counterpart shift/assignment IDs when a full two-way swap contract is present (never fabricated) */
  counterpartShiftInstanceId?: string | null;
  counterpartAssignmentId?: string | null;
  autoCloseReasonVi: string | null;
  auditTrail: DomainAuditEvent[];
}

export interface ShiftSwapScheduleConflictContext {
  shiftName: string;
  businessWorkDate: string;
  timeRange: string;
  branchName: string;
  assignmentId: string;
}

export interface ShiftSwapLeaveConflictContext {
  requestId: string;
  requestCode: string | null;
  status: "PENDING" | "APPROVED";
  statusLabelVi: string;
  canOpenDetail: boolean;
  detailRoute: string | null;
}

export interface ShiftSwapAssignmentLineage {
  assignmentId: string;
  assignmentLineageChain: string[];
  previousSwapRequestId: string | null;
  previousSwapRequestCode: string | null;
  previousSwapRequestStatus: ShiftSwapRequestStatus | null;
  previousAssignmentOwner: OperationalEmployeeProfile | null;
  currentAssignmentOwner: OperationalEmployeeProfile | null;
  ownerBeforeDecision: OperationalEmployeeProfile;
  ownerAfterDecision: OperationalEmployeeProfile | null;
}

export interface ShiftSwapDetailView {
  request: ShiftSwapRequest;
  shift: OperationalShiftInstance;
  sourceAssignment: OperationalShiftAssignment;
  /** Populated ONLY if real counterpart shift & assignment records exist (null when CONTRACT_PENDING) */
  counterpartShift?: OperationalShiftInstance | null;
  counterpartAssignment?: OperationalShiftAssignment | null;
  actualShiftOwner?: OperationalEmployeeProfile | null;
  /** Structured assignment lineage derived strictly from real prior swap/assignment records */
  assignmentLineage?: ShiftSwapAssignmentLineage | null;
  requester: OperationalEmployeeProfile;
  recipient: OperationalEmployeeProfile;
  eligibilityState: ShiftSwapEligibilityState;
  eligibilitySummaryVi: string;
  validationChecks: ShiftSwapValidationCheck[];
  /** Scoped schedule conflict metadata derived strictly from real overlapping assignment record */
  scheduleConflictContext?: ShiftSwapScheduleConflictContext | null;
  /** Scoped leave conflict metadata derived strictly from real overlapping leave request */
  leaveConflictContext?: ShiftSwapLeaveConflictContext | null;
  canManagerAct: boolean;
  actionBlockReasonVi: string | null;
  /** Controlled Business Clock & live Time Fence evaluation snapshot */
  businessClockIso: string;
  businessClockDisplayVi: string;
  isSimulatedBusinessClock: boolean;
  timeFenceCutoffIso: string;
  timeFenceCutoffDisplayVi: string;
  timeFencePolicyLabelVi: string;
}

export interface ShiftSwapDecisionPreview {
  requestId: string;
  decision: "APPROVE" | "REJECT";
  expectedVersion: number;
  expectedSourceAssignmentId: string;
  expectedRecipientEmployeeId: string;
  previewToken: string;
  shiftSummaryVi: string;
  transferSummaryVi: string;
  skillPreservedLabelVi: string;
  warningsVi: string[];
  irreversibleNoticeVi: string;
}

export interface CommitShiftSwapDecisionInput {
  requestId: string;
  decision: "APPROVE" | "REJECT";
  expectedVersion: number;
  expectedSourceAssignmentId: string;
  expectedRecipientEmployeeId: string;
  previewToken: string;
  managerNote?: string;
}

// ============================================================================
// 3. MODULE B — HỦY ĐĂNG KÝ CA (SHIFT_REGISTRATION_CANCELLATION)
// ============================================================================

export type SrcRequestStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "WITHDRAWN"
  | "AUTO_REJECTED";

export interface SrcValidationCheck {
  code: string;
  labelVi: string;
  passed: boolean;
  detailVi: string;
}

export interface ShiftRegistrationCancellationRequest {
  domain: "SHIFT_REGISTRATION_CANCELLATION";
  requestId: string;
  requestCode: string;
  scenarioCode?: string;
  status: SrcRequestStatus;
  version: number;
  registrationId: string;
  shiftInstanceId: string;
  branchId: string;
  branchName: string;
  employeeId: string;
  requestedSkillTagId: SkillTagId;
  requestedSkillLabelVi: string;
  employeeReason: string;
  submittedAtDisplay: string;
  cutoffSatisfied: boolean;
  cutoffDeadlineDisplay: string;
  managerDecisionNote: string | null;
  decidedByName: string | null;
  decidedByRole: string | null;
  decidedAtDisplay: string | null;
  withdrawnAtDisplay: string | null;
  withdrawnByEmployeeId?: string | null;
  autoRejectedAtDisplay: string | null;
  autoRejectedReasonVi: string | null;
  previousWithdrawnRequestId?: string | null;
  postCommitNotificationStatus?: "SENT" | "FAILED_LOGGED";
  auditTrail: DomainAuditEvent[];
}

export interface SrcDetailView {
  request: ShiftRegistrationCancellationRequest;
  shift: OperationalShiftInstance;
  registration: OperationalShiftRegistration;
  employee: OperationalEmployeeProfile;
  skillBucket: ShiftSkillQuotaBucket;
  validationChecks: SrcValidationCheck[];
  slotImpactSummaryVi: string;
  canManagerAct: boolean;
  actionBlockReasonVi: string | null;
}

export interface SrcDecisionPreview {
  requestId: string;
  decision: "APPROVE" | "REJECT";
  expectedVersion: number;
  expectedRegistrationId: string;
  expectedShiftInstanceId: string;
  previewToken: string;
  mandatoryDistinctionNoticeVi: string;
  registrationAfterStateVi: string;
  slotAfterSummaryVi: string;
  shiftAfterStateVi: string;
}

export interface CommitSrcDecisionInput {
  requestId: string;
  decision: "APPROVE" | "REJECT";
  expectedVersion: number;
  expectedRegistrationId: string;
  expectedShiftInstanceId: string;
  previewToken: string;
  managerNote?: string;
}

// ============================================================================
// 4. MODULE C1 — DUYỆT ĐƠN NGHỈ PHÉP (LEAVE_REQUEST — HH-783 R2.0)
// ============================================================================

export type CanonicalLeaveType = "ANNUAL_LEAVE" | "UNPAID";

export type LeaveRequestStatus =
  | "DRAFT"
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "CANCELLED"
  | "AUTO_REJECTED";

export type LeaveReservationStatus =
  | "NONE"
  | "ACTIVE"
  | "CONVERTED"
  | "RELEASED";

export type LeaveRoundingRule =
  | "EXACT_RATIO"
  | "HALF_DAY_NEAREST"
  | "MINIMUM_BLOCK_CEIL";

export interface LeavePolicyVersionShiftRule {
  policyVersionId: string;
  policyVersionLabel: string;
  globalShiftId: string;
  /** Strictly configured per LeavePolicyVersion × globalShiftId; null simulates missing config (LV-08) */
  standardLeaveMinutes: number | null;
  minimumLeaveBlockThousandths: number; // e.g. 500 = 0.5 day, 0 = exact
  roundingRule: LeaveRoundingRule;
  allowNegativeBalance: boolean;
}

/**
 * Fixed-point day representation: 1000 units = 1.000 day (0.5 day = 500, 1.0 day = 1000).
 * Eliminates IEEE-754 floating-point drift across sum/cap/reversal operations.
 */
export interface LeaveCalculationSnapshot {
  policyVersionId: string;
  policyVersionLabel: string;
  globalShiftId: string;
  leaveMinutes: number;
  standardLeaveMinutes: number;
  rawLeaveDaysThousandths: number;
  shiftConvertedDaysThousandths: number;
  roundingRuleApplied: LeaveRoundingRule;
  capturedAtDisplay: string;
}

export interface AnnualDailyBucketSourceEntry {
  sourceId: string;
  sourceKind: "LEAVE_REQUEST" | "MISSING_BOTH_ANNUAL_LEAVE";
  sourceCode: string;
  shiftInstanceId: string | null;
  shiftLabelVi: string;
  status: "PENDING" | "APPROVED";
  shiftConvertedDaysThousandths: number;
}

export interface AnnualDailyBucketSummary {
  employeeId: string;
  businessWorkDate: string;
  businessWorkDateIso: string;
  sources: AnnualDailyBucketSourceEntry[];
  sumApprovedRawThousandths: number;
  sumApprovedAndPendingRawThousandths: number;
  /** MIN(1000, sumApprovedRawThousandths) */
  approvedDebitThousandths: number;
  /** MIN(1000, sumApprovedAndPendingRawThousandths) */
  dailyOccupiedThousandths: number;
  /** dailyOccupiedThousandths - approvedDebitThousandths */
  pendingReservationThousandths: number;
}

export interface EmployeeAnnualLeaveBalanceAccount {
  employeeId: string;
  entitlementYear: number;
  totalEntitlementThousandths: number;
  approvedUsedThousandths: number;
  pendingReservedThousandths: number;
  availableThousandths: number;
  allowNegativeBalance: boolean;
  unpaidApprovedMinutes: number;
  unpaidApprovedShiftCount: number;
  unpaidApprovedWorkDates: string[];
}

export interface LeaveLedgerTransaction {
  ledgerEntryId: string;
  employeeId: string;
  businessWorkDateIso: string;
  requestId: string;
  transactionType:
    | "RESERVATION_HOLD"
    | "RESERVATION_CONVERT_DEBIT"
    | "RESERVATION_RELEASE"
    | "LEAVE_CANCEL_REVERSE";
  deltaDaysThousandths: number;
  noteVi: string;
  createdAtDisplay: string;
}

export interface LegacyHistoricalLeaveLineItem {
  workDateDisplay: string;
  shiftLabelVi: string;
  leaveMinutes: number;
  historicalDaysLabelVi: string;
}

export interface LeaveApprovalRequest {
  domain: "LEAVE_REQUEST";
  requestId: string;
  requestCode: string;
  scenarioCode?: string;
  leaveType: CanonicalLeaveType;
  /** Optional explicit LeavePolicyVersion binding (e.g. LP-R2-2026-V2 vs LP-R2-2026-V1) */
  policyVersionId?: string;
  /** Legacy Web display label preserved on historical Emergency/Missing-Both records without creating actionable 3rd canonical type */
  legacyDisplayTypeLabelVi?: string | null;
  isLegacyHistoricalMultiShift: boolean;
  legacyHistoricalLineItems?: LegacyHistoricalLeaveLineItem[];
  /** WA-06 / LV-23: Legacy Emergency / Missing Both linked reference to canonical Attendance Ticket */
  linkedAttendanceTicketId?: string | null;
  linkedAttendanceScenarioCode?: string | null;
  status: LeaveRequestStatus;
  reservationStatus: LeaveReservationStatus;
  reservedDaysThousandths: number;
  committedAdditionalDebitThousandths: number | null;
  version: number;
  employeeId: string;
  branchId: string;
  branchName: string;
  shiftInstanceId: string;
  assignmentId: string | null;
  businessWorkDate: string;
  businessWorkDateIso: string;
  leaveMinutes: number;
  calculationSnapshot: LeaveCalculationSnapshot | null;
  employeeReason: string;
  attachmentsCount: number;
  submittedAtDisplay: string;
  managerDecisionNote: string | null;
  decidedByName: string | null;
  decidedByRole: string | null;
  decidedAtDisplay: string | null;
  linkedCancelRequestId?: string | null;
  auditTrail: DomainAuditEvent[];
}

export interface LeaveValidationCheck {
  code: string;
  labelVi: string;
  passed: boolean;
  detailVi: string;
  blocking: boolean;
}

export interface LeaveRequestDetailView {
  request: LeaveApprovalRequest;
  employee: OperationalEmployeeProfile;
  shift: OperationalShiftInstance;
  assignment: OperationalShiftAssignment | null;
  policyRule: LeavePolicyVersionShiftRule | null;
  computedConversion:
    | {
        ok: true;
        snapshot: LeaveCalculationSnapshot;
      }
    | {
        ok: false;
        errorCode: string;
        errorMessageVi: string;
      };
  dailyBucketBefore: AnnualDailyBucketSummary;
  projectedAdditionalAnnualDebitThousandths: number;
  projectedNewApprovedDebitThousandths: number;
  isZeroAdditionalDebitDueToDailyCap: boolean;
  balanceAccount: EmployeeAnnualLeaveBalanceAccount;
  affectedPendingSwaps: ShiftSwapRequest[];
  unrelatedSameDayPendingSwapsCount: number;
  willBreachEffectiveMinStaffing: boolean;
  validationChecks: LeaveValidationCheck[];
  canManagerAct: boolean;
  actionBlockReasonVi: string | null;
}

export interface LeaveDecisionPreview {
  requestId: string;
  decision: "APPROVE" | "REJECT";
  expectedVersion: number;
  expectedBucketSignature: string;
  previewToken: string;
  leaveTypeLabelVi: string;
  shiftConvertedDaysLabelVi: string;
  dailyBucketBeforeAfterVi: string;
  additionalAnnualDebitThousandths: number;
  additionalAnnualDebitLabelVi: string;
  isZeroAdditionalDebitNoticeVi: string | null;
  rosterCleanupSummaryVi: string;
  affectedPendingSwapCodes: string[];
  warningsVi: string[];
}

export interface CommitLeaveDecisionInput {
  requestId: string;
  decision: "APPROVE" | "REJECT";
  expectedVersion: number;
  expectedBucketSignature: string;
  previewToken: string;
  managerNote?: string;
}

// ============================================================================
// 5. MODULE C2 — DUYỆT ĐƠN HỦY NGHỈ PHÉP (LEAVE_CANCEL_REQUEST — FR-LV-11)
// ============================================================================

export type LeaveCancelRequestStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "AUTO_REJECTED";

export interface LeaveCancelApprovalRequest {
  domain: "LEAVE_CANCEL_REQUEST";
  cancelRequestId: string;
  cancelRequestCode: string;
  scenarioCode?: string;
  targetLeaveRequestId: string;
  targetLeaveRequestCode: string;
  status: LeaveCancelRequestStatus;
  version: number;
  employeeId: string;
  branchId: string;
  branchName: string;
  shiftInstanceId: string;
  businessWorkDate: string;
  businessWorkDateIso: string;
  isPastLeaveDate: boolean;
  cancelReason: string;
  submittedAtDisplay: string;
  actualReversedDaysThousandths: number | null;
  managerDecisionNote: string | null;
  decidedByName: string | null;
  decidedByRole: string | null;
  decidedAtDisplay: string | null;
  autoRejectedReasonVi: string | null;
  auditTrail: DomainAuditEvent[];
}

export interface LeaveCancelDetailView {
  cancelRequest: LeaveCancelApprovalRequest;
  targetLeave: LeaveApprovalRequest;
  employee: OperationalEmployeeProfile;
  shift: OperationalShiftInstance;
  currentShiftHolderAssignment: OperationalShiftAssignment | null;
  currentShiftHolderEmployee: OperationalEmployeeProfile | null;
  dailyBucketBefore: AnnualDailyBucketSummary;
  projectedRemainingApprovedDebitThousandths: number;
  projectedActualReversalThousandths: number;
  isZeroReversalDueToRemainingSource: boolean;
  balanceAccount: EmployeeAnnualLeaveBalanceAccount;
  validationChecks: LeaveValidationCheck[];
  noAutoRestoreNoticeVi: string;
  canManagerAct: boolean;
  actionBlockReasonVi: string | null;
}

export interface LeaveCancelDecisionPreview {
  cancelRequestId: string;
  decision: "APPROVE" | "REJECT";
  expectedVersion: number;
  expectedTargetLeaveVersion: number;
  expectedBucketSignature: string;
  previewToken: string;
  targetLeaveCode: string;
  previousApprovedDebitLabelVi: string;
  newApprovedDebitLabelVi: string;
  actualReversalThousandths: number;
  actualReversalLabelVi: string;
  noAutoRestoreMandatoryVi: string;
  warningsVi: string[];
}

export interface CommitLeaveCancelDecisionInput {
  cancelRequestId: string;
  decision: "APPROVE" | "REJECT";
  expectedVersion: number;
  expectedTargetLeaveVersion: number;
  expectedBucketSignature: string;
  previewToken: string;
  managerNote?: string;
}

// ============================================================================
// 6. PART F, PART G & R1.2.3 — DEDICATED DOMAIN QC CONTROLLERS & FRS AUTHORITY
// ============================================================================

export type QcDomainKey =
  | "ATTENDANCE"
  | "SHIFT_SWAP"
  | "SHIFT_REGISTRATION_CANCELLATION"
  | "LEAVE_REQUEST"
  | "LEAVE_CANCEL_REQUEST"
  | "CROSS_DOMAIN";

/** Dimension 2: Scenario Implementation Status (§12.2) */
export type QcExecutionStatus =
  | "EXECUTABLE_HAPPY_PATH"
  | "EXECUTABLE_GUARD_OR_REJECT_PATH"
  | "EXECUTABLE_READ_ONLY_HISTORICAL"
  | "CONTRACT_PENDING"
  | "BUSINESS_AUTHORITY_PENDING"
  | "NOT_IMPLEMENTED";

/** Dimension 3: Test Execution Result (§12.3 & QC-04 §43 + R1.2.3.1 FIX-04) */
export type QcResultClassification =
  | "NOT_RUN"
  | "EXECUTABLE_FULL_PATH_PASS"
  | "EXPECTED_GUARD_PASS"
  | "HISTORICAL_READ_ONLY_PASS"
  | "CONTRACT_PENDING_GUARD_PASS"
  | "CONTRACT_PENDING_NOT_EXECUTED"
  | "BUSINESS_AUTHORITY_PENDING"
  | "READ_ONLY_VERIFICATION"
  | "FAIL"
  | "BLOCKED"
  | "INVALID_SCENARIO_ID";

/** Dimension 4: Evidence Class (§12.4) */
export type QcEvidenceClass =
  | "SOURCE_INSPECTION"
  | "PURE_ENGINE_UNIT"
  | "ADAPTER_INTEGRATION"
  | "REACT_SSR"
  | "MOUNTED_COMPONENT"
  | "BROWSER_E2E"
  | "MANUAL_UI_REVIEW"
  | "CONTRACT_PENDING_GUARD";

/** Dimension 5: Human BA Review Status (§12.5 — never auto-promoted by automated tests) */
export type HumanBaReviewStatus =
  | "NOT_REVIEWED"
  | "IN_REVIEW"
  | "NEEDS_REMEDIATION"
  | "ACCEPTED_IN_PRIOR_BASELINE"
  | "ACCEPTED_BY_HUMAN_BA";

export type FrsAuthorityProvenance =
  | "FRS_DERIVED_AUTHORITY"
  | "HUMAN_BA_DECISION"
  | "EXISTING_IMPLEMENTATION_CONTRACT"
  | "DEMO_ADAPTER_CONTRACT"
  | "SOURCE_CLAUSE_PENDING"
  | "BUSINESS_AUTHORITY_PENDING";

export interface QcFrsAuthorityReference {
  packId: "FAP-00" | "FAP-01" | "FAP-02" | "FAP-03" | "FAP-04" | "ATTENDANCE-FRS";
  clauseRef: string;
  ruleSummaryVi: string;
  provenance: FrsAuthorityProvenance;
}

export type QcScenarioCategoryKey =
  // SW categories
  | "SW_APPROVE_REJECT"
  | "SW_RECIPIENT_ELIGIBILITY_GUARD"
  | "SW_TIME_FENCE_BUDGET_SCOPE"
  | "SW_CONCURRENCY_CONTRACT"
  // SRC categories
  | "SRC_APPROVE_REJECT_QUOTA"
  | "SRC_TERMINAL_WITHDRAW_AUTO_CLOSE"
  | "SRC_PROBATION_RECURRING_RESUBMIT"
  | "SRC_RACE_CONCURRENCY_SCOPE"
  // LV categories
  | "LV_CONVERSION_POLICY_SNAPSHOT"
  | "LV_DAILY_BUCKET_CAP_ORDER"
  | "LV_UNPAID_BALANCE_CONFLICT"
  | "LV_ROSTER_SWAP_CLEANUP"
  | "LV_HISTORICAL_GOVERNANCE_SCOPE"
  // LVC categories
  | "LVC_APPROVE_REJECT_REVERSAL"
  | "LVC_DAILY_CAP_BUCKET_RECOMPUTE"
  | "LVC_PAST_LOCKED_LIFECYCLE_GUARD"
  | "LVC_NO_AUTO_RESTORE_SCOPE"
  // XDOM categories
  | "XDOM_LEAVE_VS_SWAP"
  | "XDOM_SRC_VS_ROSTER"
  | "XDOM_MISSING_BOTH_BUCKET"
  | "XDOM_RBAC_EFFECTIVE_SCOPE"
  // Attendance categories
  | "ATT_BASELINE_ACCEPTED";

/** 14-point Scenario Review Pack (§55) + R1.3.0 Traceability & Screenshot Checklist */
export interface QcScenarioReviewGuidePack {
  scenarioId: string;
  titleVi: string;
  domainLabelVi: string;
  categoryLabelVi: string;
  frsTraceabilitySummaryVi: string;
  requiredPersonaVi: string;
  effectiveDataScopeVi: string;
  seededPreconditionsVi: string[];
  recommendedReviewStepsVi: string[];
  expectedOperationalUiBehaviorVi: string[];
  expectedStateTransitionVi?: string;
  expectedBusinessImpactVi?: string;
  expectedGuardOrErrorCodeVi: string;
  expectedStateChangesVi: string[];
  expectedNonMutationsVi: string[];
  screenshotChecklistVi?: string[];
  verificationScopeBoundaryVi?: string;
  knownOpenIssuesOrContractNotesVi: string | null;
}

export interface QcScenarioDependencyPlan {
  scenarioId: string;
  dependencyGroupId: string;
  primaryEntityId: string;
  affectedEntitiesSummaryVi: string[];
  coupledScenarioIds: string[];
  preservesBaReviewRecords: true;
  attendanceScopeDisclosureVi?: string;
}

export interface QcScenarioManifest {
  scenarioId: string;
  domain: QcDomainKey;
  isBaselineR12Scenario: boolean;
  categoryKey: QcScenarioCategoryKey;
  categoryLabelVi: string;
  titleVi: string;
  businessObjectiveVi: string;
  frsAuthorities: string[];
  frsAuthorityRefs: QcFrsAuthorityReference[];
  requiredPersonaId: string;
  requiredPersonaLabelVi: string;
  targetRoute: string;
  dedicatedControllerRoute: string;
  primaryEntityId: string;
  businessRequestStatusCode: string;
  businessRequestStatusLabelVi: string;
  qcExecutionStatus: QcExecutionStatus;
  humanBaReviewStatus: HumanBaReviewStatus;
  preconditionsVi: string[];
  expectedOutcomeVi: string[];
  expectedGuardsVi: string[];
  linkedCrossDomainScenarioIds: string[];
  reviewGuide: QcScenarioReviewGuidePack;
  dependencyPlan: QcScenarioDependencyPlan;
  dependencyGroupId?: string;
  pendingContractNoteVi?: string;
}

export interface QcBeforeAfterDiffRow {
  entityCategoryVi: string;
  fieldLabelVi: string;
  beforeValueVi: string;
  afterValueVi: string;
  changed: boolean;
}

export interface QcDeepAssertionResult {
  assertionId: string;
  category:
    | "HTTP_STATUS"
    | "REASON_CODE"
    | "USER_MESSAGE_VI"
    | "STATE_TRANSITION"
    | "MUTATION_GUARD"
    | "SCOPE_ISOLATION"
    | "CONTRACT_BOUNDARY";
  labelVi: string;
  expectedVi: string;
  actualVi: string;
  passed: boolean;
}

export interface QcVerificationLayerStatus {
  businessRuleVerification: {
    status: "PASSED" | "FAILED" | "NOT_RUN";
    detailVi: string;
  };
  stateMutationVerification: {
    status: "PASSED" | "FAILED" | "NOT_APPLICABLE" | "NOT_RUN";
    detailVi: string;
  };
  uiInteractionVerification: {
    status: "NOT_RUN_IN_ADAPTER_MODE" | "JSDOM_MOUNTED_ONLY" | "BROWSER_E2E_NOT_RUN";
    detailVi: string;
  };
  screenshotEvidence: {
    status: "MANUAL_BA_REQUIRED";
    detailVi: string;
  };
  humanBaAcceptance: {
    status: "MANUAL_ONLY_NEVER_AUTO_ACCEPTED";
    detailVi: string;
  };
}

export interface QcScenarioBranchDiffSnapshot {
  branchId: string;
  branchLabelVi: string;
  diffRows: QcBeforeAfterDiffRow[];
}

export interface QcScenarioRunVerificationResult {
  scenarioId: string;
  passed: boolean;
  resultClassification: QcResultClassification;
  executionClass: "ADAPTER_INTEGRATION" | "CONTRACT_PENDING_GUARD";
  evidenceClass: QcEvidenceClass;
  executedAtDisplay: string;
  executedBuildId: string;
  storeRevisionAtRun: number;
  summaryVi: string;
  contractPendingNoticeVi: string | null;
  assertionsChecked: number;
  deepAssertions: QcDeepAssertionResult[];
  diffRows: QcBeforeAfterDiffRow[];
  /** Controlled simulated business clock used during verification (separate from executedAtDisplay) */
  simulatedBusinessClockVi?: string;
  /** Layered verification status separating Business Rule, State Mutation, UI Interaction, Screenshot, and BA Acceptance */
  verificationLayers?: QcVerificationLayerStatus;
  /** Isolated branch Before/After snapshots (e.g., Approve vs Reject vs Time Fence) */
  branchDiffSnapshots?: QcScenarioBranchDiffSnapshot[];
}

export interface QcHumanBaReviewRecord {
  scenarioId: string;
  status: HumanBaReviewStatus;
  baReviewNote: string;
  relatedFindingIds: string[];
  updatedAtDisplay: string;
  reviewedBuildId: string;
}

export interface QcActiveNavigationSession {
  active: boolean;
  originDomain: QcDomainKey;
  originScenarioId: string;
  returnControllerRoute: string;
  orderedDomainScenarioIds: string[];
  launchedAtDisplay: string;
}

export type QcDomainTechnicalInspectorModel =
  | {
      kind: "SHIFT_SWAP";
      requestCode: string;
      statusCode: ShiftSwapRequestStatus;
      swapMode: ShiftSwapMode;
      shiftSummaryVi: string;
      publishState: ShiftInstancePublishState;
      payrollPeriodStatus: PayrollPeriodStatus;
      sourceAssignmentOwnerVi: string;
      sourceAssignmentStatus: ShiftAssignmentState;
      requesterSummaryVi: string;
      recipientSummaryVi: string;
      transferredSkillVi: string;
      peerAcceptedVi: string;
      timeFenceVi: string;
      simulatedBusinessClockVi?: string;
      actualExecutionTimestampVi?: string;
      notificationStatusVi?: string;
      laborBudgetBypassVi: string;
      eligibilityChecks: Array<{ code: string; labelVi: string; passed: boolean; detailVi: string }>;
    }
  | {
      kind: "SHIFT_REGISTRATION_CANCELLATION";
      requestCode: string;
      statusCode: SrcRequestStatus;
      terminalOriginClassificationVi: string;
      registrationId: string;
      registrationState: ShiftRegistrationState;
      registrationOrigin: ShiftRegistrationOrigin;
      recurringSeriesVi: string;
      shiftPublishState: ShiftInstancePublishState;
      employeeStage: EmploymentContractStage;
      consumedOfficialQuotaSlot: boolean;
      skillBucketSummaryVi: string;
      cutoffSummaryVi: string;
      withdrawnMetadataVi: string;
      notificationIsolationVi: string;
    }
  | {
      kind: "LEAVE_REQUEST";
      requestCode: string;
      leaveType: CanonicalLeaveType;
      statusCode: LeaveRequestStatus;
      reservationStatus: LeaveReservationStatus;
      policyVersionVi: string;
      conversionFormulaVi: string;
      dailyBucketSummaryVi: string;
      bucketContributorsVi: string[];
      additionalAnnualDebitVi: string;
      balanceSummaryVi: string;
      ledgerEntriesCount: number;
      rosterAssignmentStateVi: string;
      affectedPendingSwapsVi: string;
      minStaffingAdvisoryVi: string;
    }
  | {
      kind: "LEAVE_CANCEL_REQUEST";
      cancelRequestCode: string;
      statusCode: LeaveCancelRequestStatus;
      targetLeaveCode: string;
      targetLeaveType: CanonicalLeaveType;
      targetLeaveStatus: LeaveRequestStatus;
      isPastLeaveDate: boolean;
      payrollPeriodStatus: PayrollPeriodStatus;
      dailyBucketRecomputeVi: string;
      actualReversedDaysVi: string;
      balanceSummaryVi: string;
      currentShiftHolderVi: string;
      noAutoRestoreStatusVi: string;
    }
  | {
      kind: "CROSS_DOMAIN";
      scenarioId: string;
      primaryEntityId: string;
      coupledSummaryRows: Array<{ labelVi: string; valueVi: string }>;
    }
  | {
      kind: "ATTENDANCE";
      scenarioId: string;
      ticketId: string;
      baselineStatusVi: string;
      routeVi: string;
    };

export interface LegacyVsCurrentDiscrepancyRecord {
  discrepancyId: string;
  legacyScreenshotRef: string;
  legacyObservationVi: string;
  currentNormativeAuthority: string;
  r12ResolutionStatus:
    | "NORMATIVE_R2_IMPLEMENTED"
    | "LEGACY_HISTORICAL_READ_ONLY"
    | "CONTRACT_PENDING"
    | "BUSINESS_AUTHORITY_PENDING";
  mobileBehaviorSummaryVi: string;
}

export interface OpenAuthorityRegisterItem {
  issueId: string;
  domain: QcDomainKey | "SUITE_WIDE";
  category:
    | "BUSINESS_AUTHORITY_PENDING"
    | "CONTRACT_PENDING"
    | "FRS_SOURCE_UNAVAILABLE"
    | "FRS_PLAIN_TEXT_PARTIAL_AUTHORITY";
  titleVi: string;
  detailVi: string;
  safeFallbackInR12Vi: string;
}
