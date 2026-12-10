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
  | { ok: true; data: T }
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
  /** CR-12SEP-01: Peer Swap bypasses Labor Budget warning without bypassing Branch/Skill/Overlap/Leave */
  laborBudgetExceededAtBranch: boolean;
  employeeReason: string;
  submittedAtDisplay: string;
  managerDecisionNote: string | null;
  decidedByName: string | null;
  decidedByRole: string | null;
  decidedAtDisplay: string | null;
  autoCloseReasonVi: string | null;
  auditTrail: DomainAuditEvent[];
}

export interface ShiftSwapDetailView {
  request: ShiftSwapRequest;
  shift: OperationalShiftInstance;
  sourceAssignment: OperationalShiftAssignment;
  requester: OperationalEmployeeProfile;
  recipient: OperationalEmployeeProfile;
  eligibilityState: ShiftSwapEligibilityState;
  eligibilitySummaryVi: string;
  validationChecks: ShiftSwapValidationCheck[];
  canManagerAct: boolean;
  actionBlockReasonVi: string | null;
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
  autoRejectedAtDisplay: string | null;
  autoRejectedReasonVi: string | null;
  previousWithdrawnRequestId?: string | null;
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
// 6. PART F & PART G — MULTI-DOMAIN QC CONTROLLER & CROSS-DOMAIN MODELS
// ============================================================================

export type QcDomainKey =
  | "ATTENDANCE"
  | "SHIFT_SWAP"
  | "SHIFT_REGISTRATION_CANCELLATION"
  | "LEAVE_REQUEST"
  | "LEAVE_CANCEL_REQUEST"
  | "CROSS_DOMAIN";

export type QcExecutionStatus =
  | "EXECUTABLE_HAPPY_PATH"
  | "EXECUTABLE_GUARD_OR_REJECT_PATH"
  | "EXECUTABLE_READ_ONLY_HISTORICAL"
  | "CONTRACT_PENDING"
  | "BUSINESS_AUTHORITY_PENDING"
  | "NOT_IMPLEMENTED";

export type HumanBaReviewStatus =
  | "NOT_REVIEWED"
  | "IN_REVIEW"
  | "NEEDS_REMEDIATION"
  | "ACCEPTED_IN_PRIOR_BASELINE";

export interface QcScenarioManifest {
  scenarioId: string;
  domain: QcDomainKey;
  titleVi: string;
  businessObjectiveVi: string;
  frsAuthorities: string[];
  requiredPersonaId: string;
  requiredPersonaLabelVi: string;
  targetRoute: string;
  primaryEntityId: string;
  businessRequestStatusLabelVi: string;
  qcExecutionStatus: QcExecutionStatus;
  humanBaReviewStatus: HumanBaReviewStatus;
  preconditionsVi: string[];
  expectedOutcomeVi: string[];
  expectedGuardsVi: string[];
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

export interface QcScenarioRunVerificationResult {
  scenarioId: string;
  passed: boolean;
  executionClass: "ADAPTER_INTEGRATION" | "CONTRACT_PENDING_GUARD";
  executedAtDisplay: string;
  summaryVi: string;
  assertionsChecked: number;
  diffRows: QcBeforeAfterDiffRow[];
}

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
  category: "BUSINESS_AUTHORITY_PENDING" | "CONTRACT_PENDING" | "FRS_SOURCE_UNAVAILABLE";
  titleVi: string;
  detailVi: string;
  safeFallbackInR12Vi: string;
}
