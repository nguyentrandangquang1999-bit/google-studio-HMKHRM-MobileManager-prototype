/**
 * HMK HRM Mobile — Manager Attendance Ticket Approval Domain Models
 * CR: HH-732 (Phase 01 — Attendance Ticket Approval)
 * Functional Baseline: HMK FRS v1.4.1.1 (HH-764, HH-728, Human BA Decision 28/11/2026)
 *
 * Strictly additive domain types for Manager Approval Workspace.
 * Reuses provenance-safe RawAttendanceFacts, EvidenceAttachment, SubmissionMode,
 * ExceptionCategory, and TravelIncidentCategory from @/types/attendanceEvidence.
 */

import type {
  EvidenceAttachment,
  ExceptionCategory,
  ManagerDecisionCode,
  PayableProvenance,
  PayableResolutionState,
  RawAttendanceFacts,
  SubmissionMode,
  TravelComponentDecision,
  TravelIncidentCategory,
  TravelSegmentDirection,
} from "@/types/attendanceEvidence";

export type {
  EvidenceAttachment,
  ExceptionCategory,
  ManagerDecisionCode,
  PayableProvenance,
  PayableResolutionState,
  RawAttendanceFacts,
  SubmissionMode,
  TravelComponentDecision,
  TravelIncidentCategory,
  TravelSegmentDirection,
};

/** Canonical backend-aligned Ticket Status enum (mapped separately to UI labels) */
export type ManagerTicketStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "CANCELLED";

/** Four Web Production / FRS Request Groups */
export type TicketRequestGroup =
  | "ABNORMAL"
  | "MISSING_PUNCH"
  | "ADHOC"
  | "TRAVEL";

/** Explicit Violation / Business Type matrix (Section 8: Types A..I) */
export type ManagerViolationType =
  | "LATE_IN"
  | "EARLY_OUT"
  | "LATE_IN_EARLY_OUT"
  | "LATE_OUT_OT"
  | "MISSING_CHECK_IN"
  | "MISSING_CHECK_OUT"
  | "MISSING_CHECK_OUT_SYSTEM_CLOSED"
  | "MISSING_BOTH"
  | "SECURITY_GPS"
  | "SECURITY_WIFI"
  | "SECURITY_DEVICE"
  | "ADHOC_SHIFT"
  | "ADHOC_STANDARD_OVERLAP"
  | "TRAVEL_TIME";

export type PayrollPeriodStatus = "OPEN" | "LOCKED";

export type ManagerRoleCode =
  | "EMPLOYEE_ONLY"
  | "CHT"
  | "SUPERVISOR"
  | "OM"
  | "HR_ADMIN"
  | "READ_ONLY_MANAGER";

export type DataScopeLevel = "NONE" | "BRANCH" | "CLUSTER" | "REGION";

export interface PermissionContext {
  roleCode: ManagerRoleCode;
  roleLabel: string;
  canAccessManagerWorkspace: boolean;
  canViewTickets: boolean;
  canApproveTickets: boolean;
  canRejectDeviationOnly: boolean;
  canRejectFullTicket: boolean;
  canSetupPostAuditAdhoc: boolean;
  canControlledCorrection: boolean;
  /** R1.2 Module A — Shift Swap domain permissions (never inferred from canApproveTickets) */
  canViewShiftSwaps?: boolean;
  canApproveShiftSwaps?: boolean;
  /** R1.2 Module B — Shift Registration Cancellation domain permissions */
  canViewShiftRegistrationCancellations?: boolean;
  canApproveShiftRegistrationCancellations?: boolean;
  /** R1.2 Module C1 & C2 — Leave & Leave Cancellation domain permissions (HH-783 R2.0) */
  canViewLeaveRequests?: boolean;
  /** R1.2.1 independent Leave Cancellation view permission (defaults to canViewLeaveRequests when undefined) */
  canViewLeaveCancelRequests?: boolean;
  /** LEAVE_REQUEST_APPROVE */
  canApproveLeaveRequests?: boolean;
  /** LEAVE_CANCEL_REQUEST_APPROVE */
  canApproveLeaveCancelRequests?: boolean;
  /** MISSING_BOTH_ANNUAL_LEAVE_APPROVE */
  canApproveMissingBothAnnualLeave?: boolean;
  /** HR / Admin authorization for past-date Leave Cancellation (FR-LV-11 / LVC-09..10) */
  canProcessPastLeaveCancellationAsHr?: boolean;
}

export interface DataScopeContext {
  scopeLevel: DataScopeLevel;
  scopeSummaryLabel: string;
  allowedBranchIds: string[];
  allowedBranchNames: string[];
  clusterIds?: string[];
  regionIds?: string[];
}

export interface ManagerDemoPersona {
  id: string;
  employeeId: string;
  displayName: string;
  title: string;
  avatarInitials: string;
  description: string;
  permission: PermissionContext;
  dataScope: DataScopeContext;
  isDemoSimulated: true;
}

export interface EmployeeTicketSubject {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  roleTitle: string;
  branchId: string;
  branchName: string;
  clusterId: string;
  regionId: string;
  phone?: string;
}

export type AttendanceShiftLifecycleState =
  | "ACTIVE_SHIFT"
  | "POST_SHIFT_ACTIONABLE"
  | "RECOVERED_AUTO_CANCELLED"
  | "UNVERIFIED";

export type EvidenceGateStatus =
  | "ATTACHMENT_PRESENT"
  | "EVIDENCE_VALIDATION_PENDING"
  | "EVIDENCE_ELIGIBLE"
  | "EVIDENCE_REJECTED_OR_INVALID"
  | "NOT_APPLICABLE";

export interface AttendanceRecordContext {
  /** Null for tickets not bound to exactly one shift Attendance Record (e.g. Travel-only) */
  attendanceRecordId: string | null;
  shiftId: string | null;
  shiftCode: string;
  shiftName: string;
  shiftGroup: string;
  standardShiftName: string;
  workDate: string; // dd/MM/yyyy
  workDateIso: string; // YYYY-MM-DD
  scheduledStart: string; // HH:mm
  scheduledEnd: string; // HH:mm
  /** Optional full timezone-aware shift start/end ISO timestamps (for cross-midnight evaluation) */
  scheduledStartIso?: string | null;
  scheduledEndIso?: string | null;
  scheduledDurationMinutes: number;
  payrollPeriodId: string;
  payrollPeriodLabel: string;
  payrollPeriodStatus: PayrollPeriodStatus;
  /** Current payable minutes before decision (null when pending/unresolved) */
  currentPayableMinutes: number | null;
  currentPayableLabel: string;
  /** Authoritative payable resolution state & provenance (reusing attendanceEvidence contract) */
  payableResolutionState?: PayableResolutionState;
  payableProvenance?: PayableProvenance;
  /** True ONLY when authoritative backend resolution confirms the payable calculation */
  payableIsAuthoritative?: boolean;
  /** Authoritative shift lifecycle state (never inferred solely from device clock) */
  shiftLifecycleState?: AttendanceShiftLifecycleState;
  /** Full timezone-aware ISO timestamp of valid Raw Actual In (when recorded) */
  rawActualInIso?: string | null;
  /** Full timezone-aware ISO timestamp of valid Raw Actual Out (when recorded) */
  rawActualOutIso?: string | null;
  approvedInTime?: string | null;
  approvedInIso?: string | null;
  approvedOutTime?: string | null;
  approvedOutIso?: string | null;
  /** Explicit separation between Reminder Threshold (FRS 5.9) and Auto-Checkout Threshold (R1.1.1.8 F01) */
  autoCheckoutPolicyContext?: AutoCheckoutPolicyContext | null;
}

/**
 * BD-SC21-01 (Human BA Accepted — 08/12/2026):
 * Immutable Attendance Snapshot captured at Ticket creation time.
 * Strictly separated from Current Attendance Record (rawAttendanceFacts).
 */
export interface TicketCreationAttendanceSnapshot {
  capturedAt: string; // ISO
  capturedAtDisplay: string; // dd/MM/yyyy HH:mm
  actualInAtCreation: string | null;
  actualOutAtCreation: string | null;
  inStatusAtCreation: "RECORDED" | "MISSING";
  outStatusAtCreation: "RECORDED" | "MISSING";
  provenance: "AUTHORITATIVE_SNAPSHOT" | "DEMO_FIXTURE_SNAPSHOT";
}

export type RelatedTicketLinkStatus =
  | "LINKED"
  | "NO_VIOLATION"
  | "REFERENCE_UNAVAILABLE";

export interface RelatedLateInTicketReference {
  ticketId: string;
  ticketCode: string;
  violationType: "LATE_IN";
  lateMinutes?: number | null;
  employeeId: string;
  attendanceRecordId: string;
  shiftId: string;
  checkInEventId: string;
  cancellationEventId: string;
  createdAt?: string | null;
  createdAtDisplay?: string | null;
  linkProvenance: "AUTHORITATIVE_BACKEND_LINK" | "DEMO_FIXTURE_LINK";
}

export interface AutoCancellationContext {
  cancelledAt: string; // ISO
  cancelledAtDisplay: string; // dd/MM/yyyy HH:mm
  actorName: string;
  actorRole: "SYSTEM";
  technicalReasonCode: "NEW_PUNCH_COMMITTED" | string;
  businessReason: string;
  subsequentCheckInTime: string; // HH:mm
  subsequentCheckInDateDisplay: string; // dd/MM/yyyy
  subsequentCheckInIso: string;
  checkInEventId: string;
  cancellationEventId: string;
  relatedLateInStatus: RelatedTicketLinkStatus;
  relatedLateInTicket?: RelatedLateInTicketReference | null;
  relatedLateInUnavailableNote?: string | null;
  runtimeEngineStatus: "BACKEND_VERIFIED" | "CONTRACT_PENDING";
}

export interface RelatedLateInTicketAccess {
  canViewRelatedTicket: boolean;
  relatedTicketId: string;
  relatedTicketCode: string;
  relatedTicketStatus: ManagerTicketStatus | null;
  identityVerified: boolean;
  blockedReason?: string | null;
}

export type TicketSubmissionMode = SubmissionMode | "NO_SUBMISSION";

export interface AutoCheckoutPolicyContext {
  /** FRS 5.9 Reminder threshold in minutes (separate from Auto_Checkout_Threshold) */
  reminderThresholdMinutes: number | null;
  /** Effective branch Auto-Checkout threshold in minutes (null when unverified / CONTRACT_PENDING) */
  effectiveAutoCheckoutThresholdMinutes: number | null;
  /** Historical UC-SYS-03 baseline reference (provenance reference only, never silently applied) */
  historicalDefaultAutoCheckoutMinutes?: number | null;
  /** Offset implied by current demo fixture systemClosedAt vs scheduledEnd */
  demoFixtureClosedOffsetMinutes?: number | null;
  policyProvenance:
    | "AUTHORITATIVE_BRANCH_POLICY"
    | "DEMO_POLICY_ASSUMPTION"
    | "UNVERIFIED_UNAVAILABLE";
  note?: string;
}

export interface DeviationBreakdown {
  lateMinutes?: number | null;
  earlyOutMinutes?: number | null;
  /** Threshold policy metadata for Unified Time Window evaluation (SC-22 F01; null when unavailable) */
  lateInThresholdMinutes?: number | null;
  earlyOutThresholdMinutes?: number | null;
  thresholdPolicyProvenance?:
    | "AUTHORITATIVE_BRANCH_POLICY"
    | "DEMO_POLICY_ASSUMPTION"
    | "UNVERIFIED_UNAVAILABLE";
  thresholdPolicyNote?: string | null;
  /** Raw Late Out duration across calendar dates (ActualCheckOut - ScheduledEnd) */
  lateOutMinutes?: number | null;
  /** Effective Late_Out_Threshold excluded from OT (null when unavailable/unverified) */
  lateOutThresholdMinutes?: number | null;
  /** Authoritative Eligible OT = MAX(0, lateOutMinutes - lateOutThresholdMinutes), or null when threshold unavailable */
  eligibleOtMinutes?: number | null;
  /** Backward-compatible eligible OT minutes field */
  otMinutes?: number | null;
  /** Final recorded OT minutes after Manager decision (null while pending) */
  recordedOtMinutes?: number | null;
  otPolicySource?:
    | "AUTHORITATIVE_BRANCH_POLICY"
    | "FRS_DEFAULT_DEMO_ASSUMPTION"
    | "UNVERIFIED_UNAVAILABLE";
  otPolicyEffectiveDate?: string | null;
  scheduledEndIso?: string | null;
  rawActualInIso?: string | null;
  rawActualOutIso?: string | null;
  otEligible?: boolean;
  otDecisionRequired?: boolean;
  otApproved?: boolean | null;
  penaltyInfo?: string | null;
  /** No-Show threshold is strictly system context on Missing Check-In, NEVER a standalone ticket */
  noShowThresholdContext?: {
    thresholdMinutes: number;
    triggeredAt: string;
    note: string;
  } | null;
}

export type SecurityApprovedTimeSource =
  | "MANAGER_SELECTED_DEMO_ADAPTER"
  | "EXISTING_VALID_RAW_ACTUAL"
  | "AUTHORITATIVE_BACKEND_RESOLUTION"
  | "UNVERIFIED_UNAVAILABLE";

export type SecurityActionResolutionStatus =
  | "UNRESOLVED"
  | "SATISFIED_BY_APPROVED_TIME"
  | "SATISFIED_BY_EXISTING_RAW_PUNCH"
  | "REJECTED_NO_PUNCH_CREATED"
  | "REJECTED_EXISTING_PUNCH_PRESERVED"
  | "NON_PAYABLE_SHIFT_REJECTED";

export interface SecurityTicketContext {
  violationType: "GPS" | "WIFI" | "DEVICE";
  attendanceAction: "CHECK_IN" | "CHECK_OUT";
  violationLabel: string;
  violationDetails: string;
  gpsDistanceMeters?: number;
  /** Fixture-scoped allowed radius in meters (never promoted to a global production default) */
  allowedRadiusMeters?: number | null;
  expectedBssid?: string;
  detectedBssid?: string;
  deviceModel?: string;
  deviceBindingState?: string;
  /** Historical security check incident state — remains auditable and is NEVER rewritten as globally PASSED on approval */
  securityCheckState?: "FAILED" | "VALID_LATER_UNRELATED";
  /** Security Ticket approval NEVER globally bypasses GPS, Wi-Fi/MAC, Device Binding, or Time Window guards */
  globalSecurityBypassGranted?: false;
  /** Provenance of Approved Time used for security action resolution */
  approvedTimeSource?: SecurityApprovedTimeSource | null;
  /** Authoritative post-decision action resolution status */
  attendanceActionResolutionStatus?: SecurityActionResolutionStatus;
  attendanceActionResolutionLabel?: string | null;
  /** Next action derived from committed Attendance/Security state */
  nextActionGuidance?: string | null;
  securityResolutionStatus: "PENDING_REVIEW" | "VALIDATED" | "REJECTED";
  securityResolutionLabel: string;
}

export type AuthoritativeAssignmentStatus =
  | "OPEN_FOR_REGISTRATION"
  | "PENDING_APPROVAL"
  | "PUBLISHED";

export type AdhocPolicyPresetId =
  | "DEMO_DEFAULT"
  | "DEMO_STRICT"
  | "UNVERIFIED_UNAVAILABLE";

export type AdhocUnsubmittedAuthorityMode =
  | "ALLOW_DEMO_VIOLATION_ADJUDICATION"
  | "UNAVAILABLE_BLOCKED";

export type AdhocCrossMidnightAccounting =
  | "ALLOCATE_TO_START_DATE"
  | "ALLOCATE_TO_NEXT_DATE"
  | "SPLIT_BY_CALENDAR_DATE";

export type AdhocSubmissionSituation =
  | "NO_SUBMISSION"
  | "REASON_ONLY"
  | "EVIDENCE_EXCEPTION";

export interface AdhocPolicyConfig {
  presetId: AdhocPolicyPresetId;
  label: string;
  policyVersion: string;
  policyProvenance:
    | "AUTHORITATIVE_BRANCH_POLICY"
    | "DEMO_POLICY_ASSUMPTION"
    | "UNVERIFIED_UNAVAILABLE";
  unsubmittedItemAuthority: AdhocUnsubmittedAuthorityMode;
  earlyInThresholdMinutes: number | null;
  lateInThresholdMinutes: number | null;
  earlyOutThresholdMinutes: number | null;
  lateOutThresholdMinutes: number | null;
  note?: string;
}

export interface AdhocSkillOption {
  skillId: string;
  skillCode: string;
  skillLabel: string;
  isActive: boolean;
  scopeNote?: string;
}

export interface AdhocStandardBaseline {
  standardCheckInIso: string;
  standardCheckOutIso: string;
  standardCheckInDisplay: string;
  standardCheckOutDisplay: string;
  standardDurationMinutes: number;
  standardTimeStatus: "UNSET" | "CONFIRMED";
  crossesMidnight: boolean;
  crossMidnightAccounting: AdhocCrossMidnightAccounting | null;
  crossMidnightContractProvenance?: "UNVERIFIED_EXTERNAL_CONTRACT" | null;
  assignedSkillTagId?: string | null;
  assignedSkillTagLabel?: string | null;
  confirmedAt?: string | null;
  confirmedBy?: string | null;
}

export interface AdhocAuthenticSubmissionSnapshot {
  sourceSubmissionId: string;
  direction: "IN" | "OUT";
  itemType: ManagerTicketItem["itemType"];
  submissionState: "NOT_SUBMITTED" | "SUBMITTED";
  submissionMode: SubmissionMode | null;
  exceptionCategory?: ExceptionCategory | null;
  employeeReason?: string | null;
  submittedAt?: string | null;
  attachments: EvidenceAttachment[];
  evidenceAvailability: "AVAILABLE" | "UNAVAILABLE" | "INVALID" | "NONE";
  isEvidenceRegularizationEligible: boolean;
  evidenceGateStatus?: EvidenceGateStatus;
  evidenceSnapshotRef?: string | null;
  claimedAdjustmentMinutes?: number | null;
  /** Explicit demo-local claim authority for non-OT Evidence PayableAdjustment (SC14-R3-F02) */
  adjustmentAuthorityStatus?:
    | "AUTHORIZED_DEMO_CLAIM"
    | "UNVERIFIED_UNAVAILABLE"
    | "INVALID_CLAIM"
    | "NONE";
  authorizedAdjustmentMinutes?: number | null;
  claimedAdjustmentSummary?: string | null;
  eligibleContextHint?: string | null;
  boundStandardWindowKey?: string | null;
  /** Optional explicit owning ticketId to prevent cross-ticket evidence reuse */
  targetTicketId?: string | null;
  isImmutableSnapshot: true;
}

export interface AdhocMiniDirectionOutcome {
  direction: "IN" | "OUT";
  classification:
    | "EXACT"
    | "EARLY_IN"
    | "LATE_IN"
    | "EARLY_OUT"
    | "LATE_OUT"
    | "MISSING_PUNCH"
    | "STANDARD_OVERLAP_CLOSED";
  thresholdStatus: "EXACT" | "WITHIN" | "BEYOND" | "MISSING" | "UNVERIFIED";
  deviationMinutes: number;
  thresholdMinutes: number | null;
  rawActualIso: string | null;
  rawActualDisplay: string;
  standardIso: string;
  standardDisplay: string;
  /** BD-01: Official Time = Valid Raw Actual (never rewritten by Standard fallback) */
  officialIso: string | null;
  officialDisplay: string;
  /** BD-01: Payable Calculation Boundary candidate (Standard fallback ONLY for payable boundaries) */
  payableBoundaryCandidateIso: string | null;
  payableBoundaryCandidateDisplay: string;
  fallbackApplied: boolean;
  fallbackTarget: "STANDARD_IN" | "STANDARD_OUT" | "NONE";
  generatedItemId: string | null;
  eligibleOtMinutes?: number | null;
}

export interface AdhocPostHocEvaluation {
  evaluationId: string;
  evaluationVersion: number;
  evaluatedAt: string;
  policyPresetId: AdhocPolicyPresetId;
  policyVersion: string;
  policyProvenance:
    | "AUTHORITATIVE_BRANCH_POLICY"
    | "DEMO_POLICY_ASSUMPTION"
    | "UNVERIFIED_UNAVAILABLE";
  unsubmittedItemAuthority: AdhocUnsubmittedAuthorityMode;
  dependencyFingerprint: string;
  inOutcome: AdhocMiniDirectionOutcome;
  outOutcome: AdhocMiniDirectionOutcome;
  /** BD-01 Official Time (Valid Raw Actual preserved; null only if direction missing until authorized regularization) */
  officialInIso: string | null;
  officialOutIso: string | null;
  officialInDisplay: string;
  officialOutDisplay: string;
  /** Resolved Approved Out when Missing Out item is regularized in Step 2 (Raw Actual remains null) */
  resolvedApprovedOutIso?: string | null;
  resolvedApprovedOutDisplay?: string | null;
  /** BD-01 Payable Calculation Boundaries (Candidate interval only — NEVER verified Final Payable!) */
  payableStartCandidateIso: string | null;
  payableEndCandidateIso: string | null;
  payableStartCandidateDisplay: string;
  payableEndCandidateDisplay: string;
  candidatePayableIntervalMinutes: number | null;
  eligibleOtMinutes: number | null;
  recordedOtMinutes: number | null;
  /** Staged vs committed vs effective non-OT Evidence PayableAdjustment minutes (SC14-R3-F02, F05 & SC14-REJ-F01) */
  stagedEvidenceAdjustmentMinutes?: number | null;
  committedEvidenceAdjustmentMinutes?: number | null;
  effectiveEvidenceAdjustmentMinutes?: number | null;
  effectiveRecordedOtMinutes?: number | null;
  /** Preserved historical staged values when suppressed by whole-ticket rejection (SC14-R3-F05 & SC14-REJ-F02) */
  historicalStagedOtMinutes?: number | null;
  historicalStagedEvidenceAdjustmentMinutes?: number | null;
  exceptionCount: number;
  hasZeroExceptions: boolean;
  summaryText: string;
}

export interface AdhocInvalidatedEvaluationSnapshot {
  evaluationId: string;
  evaluationVersion: number;
  invalidatedAt: string;
  invalidatedBy: string;
  reason: string;
  previousStandardInDisplay: string;
  previousStandardOutDisplay: string;
  discardedDecisions: Array<{
    itemId: string;
    decisionId: string;
    title: string;
    previousDecision: string;
    approvedOutDisplay?: string | null;
    reconciliationReason?: string | null;
  }>;
}

export interface AdhocTicketContext {
  adhocSubtype:
    | "CHECK_IN_RECORD"
    | "ADDITIONAL_REGISTRATION"
    | "AUTO_CLOSED"
    | "STANDARD_OVERLAP";
  adhocSubtypeLabel: string;
  originalAdhocReason: string;
  requiresSetupAndPostAudit: boolean;
  postAuditCompleted?: boolean;
  postAuditOutcomeLabel?: string | null;
  standardBaseline?: AdhocStandardBaseline | null;
  postHocEvaluation?: AdhocPostHocEvaluation | null;
  authenticItemSubmissions?: Record<string, AdhocAuthenticSubmissionSnapshot> | null;
  invalidatedEvaluations?: AdhocInvalidatedEvaluationSnapshot[];
  referenceStandardShift?: {
    shiftId: string;
    shiftCode: string;
    shiftName: string;
    scheduledStart: string;
    scheduledEnd: string;
    assignmentStatus: AuthoritativeAssignmentStatus;
  } | null;
  /** Embedded Missing Out item inside parent Ad-hoc ticket (Type H1 — NO duplicate ticket) */
  embeddedMissingOut?: {
    embeddedItemId: string;
    systemClosedAt: string;
    closeReasonCode: "STANDARD_SHIFT_OVERLAP";
    actualOutTime: string | null;
    resolutionState: "PENDING" | "REGULARIZED" | "REJECTED";
    note: string;
  } | null;
}

export interface TravelTicketContext {
  /** Explicitly marks FRS-derived mobile design (not Web screenshot-verified) */
  frsDerivedDesign: true;
  segmentId: string;
  segmentDirection: TravelSegmentDirection;
  sourceBranchId: string;
  sourceBranchName: string;
  destinationBranchId: string;
  destinationBranchName: string;
  sourceShiftCode: string;
  sourceShiftName: string;
  destinationShiftCode: string;
  destinationShiftName: string;
  actualCheckOutAtA: string | null;
  actualCheckInAtB: string | null;
  /** Never substituted for actual punch */
  systemClosedAtA?: string | null;
  boundaryMissingBlocked: boolean;
  boundaryBlockedReason?: string | null;
  /** Derived absence strictly from valid raw actual A out -> B in */
  derivedActualAbsenceMinutes: number | null;
  claimedNormalTravelMinutes: number;
  claimedIncidentExceptionMinutes: number;
  unclaimedMinutes: number;
  totalRequestedMinutes: number;
  incidentCategory?: TravelIncidentCategory | null;
  incidentReason?: string | null;
  /** Cost Center ALWAYS equals Destination Branch */
  costCenterBranchId: string;
  costCenterBranchName: string;
  normalComponentDecision: TravelComponentDecision;
  incidentComponentDecision: TravelComponentDecision | "NOT_APPLICABLE";
  approvedNormalTravelMinutes: number;
  approvedIncidentMinutes: number;
  totalApprovedTravelMinutes: number;
}

export interface ExceptionClaimContext {
  submissionMode: TicketSubmissionMode;
  exceptionCategory?: ExceptionCategory | null;
  employeeReason: string;
  hasEmployeeReason: boolean;
  systemReason?: string | null;
  claimedAdjustmentSummary?: string | null;
  expectedPayableImpactSummary?: string | null;
  attachments: EvidenceAttachment[];
  evidenceAvailability: "AVAILABLE" | "UNAVAILABLE" | "INVALID" | "NONE";
  evidenceUnavailableReason?: string | null;
  /** Whether submitted evidence meets backend regularization criteria (e.g. Missing In / Missing Both) */
  isEvidenceRegularizationEligible: boolean;
  /** Conceptual Evidence Gate classification distinguishing attachment presence from approval eligibility */
  evidenceGateStatus?: EvidenceGateStatus;
  /** Explicit employee-claimed Check-In / Check-Out time ONLY if recorded in source (never inferred from outage prose) */
  employeeClaimedActualInTime?: string | null;
  employeeClaimedActualOutTime?: string | null;
  regularizationIneligibleReason?: string | null;
  relatedTicketCodes?: string[];
  snapshotSubmittedAt?: string | null;
  isImmutableSnapshot: boolean;
}

export type AdhocItemDecisionType =
  | "PENDING"
  | "APPROVE_EXPLANATION"
  | "REJECT_EXPLANATION"
  | "APPROVE_VIOLATION_ONLY"
  | "REJECT_VIOLATION_ONLY"
  | "OT_APPROVED"
  | "OT_REJECTED"
  | "REGULARIZE_MISSING_OUT"
  | "REJECT_MISSING_OUT";

/**
 * BD-SC15-03 (Human BA Accepted — Option C):
 * Manager reconciliation payload when proposed Approved Out exceeds System Closure
 * or overlaps the adjacent Standard Shift schedule in SC-15 Embedded Missing Out.
 */
export interface AdhocApprovedOutReconciliationInput {
  reconciliationReason: string;
  evidenceReviewedConfirmed: boolean;
  reviewedApprovedOutIso?: string | null;
  reviewedSystemClosedAt?: string | null;
  reviewedShiftBCode?: string | null;
}

export interface AdhocApprovedOutReconciliationRecord {
  required: boolean;
  exceedsSystemClosedAt: boolean;
  overlapsStandardShiftSchedule: boolean;
  closureOverrunMinutes: number | null;
  scheduleOverlapMinutes: number | null;
  reviewedApprovedOutIso: string;
  reviewedApprovedOutDisplay: string;
  systemClosedAtDisplay: string | null;
  referenceShiftCode: string | null;
  referenceShiftName: string | null;
  referenceShiftWindowDisplay: string | null;
  reconciliationReason: string;
  evidenceReviewedConfirmed: boolean;
  evidenceSnapshotRef: string | null;
  evidenceFileNames: string[];
  actorName: string;
  actorRole: string;
  confirmedAt: string;
  evaluationVersion: number;
  lifecycleState: "STAGED" | "FINALIZED" | "SUPERSEDED" | "REJECTED_BY_PARENT";
}

export interface AdhocItemDecisionState {
  decisionId: string;
  decisionType: AdhocItemDecisionType;
  isViolationOnlyAdjudication?: boolean;
  otApproved?: boolean | null;
  recordedOtMinutes?: number | null;
  /** Staged/effective non-OT Evidence adjustment minutes (never duplicates OT minutes) */
  payableAdjustmentMinutes?: number | null;
  stagedEvidenceAdjustmentMinutes?: number | null;
  contributionType?:
    | "NONE"
    | "EVIDENCE_ADJUSTMENT"
    | "OT_ALL_OR_NONE"
    | "MISSING_OUT_REGULARIZATION";
  adjustmentProvenance?:
    | "DEMO_AUTHORIZED_CLAIM"
    | "UNAVAILABLE_AUTHORITY"
    | "NOT_APPLICABLE";
  suppressedByDecisionCode?: ManagerDecisionCode | null;
  /** Effective adjustment/OT contribution after parent disposition (0 / null when parent rejected) */
  effectivePayableAdjustmentMinutes?: number | null;
  effectiveRecordedOtMinutes?: number | null;
  effectiveApprovedOutDisplay?: string | null;
  suppressedReason?: string | null;
  decisionRevision?: number;
  approvedOutIso?: string | null;
  approvedOutDisplay?: string | null;
  /** BD-SC15-03 authoritative reconciliation record when Approved Out required reconciliation */
  reconciliation?: AdhocApprovedOutReconciliationRecord | null;
  decidedBy?: string | null;
  decidedAt?: string | null;
  note?: string | null;
}

export interface ManagerTicketItem {
  itemId: string;
  itemType:
    | "EARLY_IN"
    | "LATE_IN"
    | "EARLY_OUT"
    | "LATE_OUT_OT"
    | "MISSING_IN"
    | "MISSING_OUT"
    | "MISSING_BOTH"
    | "SECURITY_CHECK"
    | "ADHOC_SHIFT"
    | "EMBEDDED_MISSING_OUT"
    | "NORMAL_TRAVEL"
    | "TRAVEL_INCIDENT_EXCEPTION";
  title: string;
  summary: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  payableImpactLabel?: string;
  /** Optional item-level deviation minutes (e.g. SC-03: 14m Late In, 25m Early Out) */
  deviationMinutes?: number | null;
  /** Optional item-level submission mode when a ticket mixes EVIDENCE_EXCEPTION & REASON_ONLY */
  submissionMode?: TicketSubmissionMode;
  /** Optional explicit localIds of attachments linked strictly to this TicketItem */
  attachmentIds?: string[];
  /** Optional item-level claim summary */
  claimedAdjustmentSummary?: string | null;
  /** Provenance of item-to-evidence association (demo fixture mapping vs unverified) */
  evidenceAssociationProvenance?: "DEMO_FIXTURE_MAPPED" | "UNVERIFIED";
  /** Ad-hoc Step 2 evaluation & per-item submission metadata (BD-02, V2-F03) */
  direction?: "IN" | "OUT" | null;
  exceptionCategory?: ExceptionCategory | null;
  reason?: string | null;
  submissionState?: "NOT_SUBMITTED" | "SUBMITTED";
  submissionSituation?: AdhocSubmissionSituation | null;
  sourceSubmissionId?: string | null;
  evaluationVersion?: number | null;
  submittedSnapshot?: AdhocAuthenticSubmissionSnapshot | null;
  evidenceSnapshotRef?: string | null;
  claimedAdjustmentMinutes?: number | null;
  decisionId?: string | null;
  itemDecision?: AdhocItemDecisionState | null;
  eligibleOtMinutes?: number | null;
  lateOutThresholdMinutes?: number | null;
}

export interface CommittedRejectFullRelatedDecision {
  ticketId: string;
  ticketCode: string;
  ticketStatus: ManagerTicketStatus;
  relationship: string;
  effectiveContributionNote: string;
  crossRecordApplicationStatus:
    | "VERIFIED_LOCAL_STATE_PRESERVED_PAYABLE_CONTRACT_PENDING"
    | "EXPECTED_METADATA_ONLY_CONTRACT_PENDING";
}

export interface CommittedRejectFullImpact {
  attendanceRecordId: string | null;
  shiftName: string;
  scheduledWindow: string;
  workDate: string;
  branchName: string;
  rawActualIn: string;
  rawActualOut: string;
  rawActualDurationMinutes: number | null;
  rawActualDurationLabel: string | null;
  resultingShiftPayableLabel: string;
  relatedDecisions: CommittedRejectFullRelatedDecision[];
  independentTravelSegments: string[];
  managerReason: string;
  runtimeEngineStatus: "BACKEND_VERIFIED" | "CONTRACT_PENDING";
}

export interface ManagerDecisionRecord {
  decisionCode: ManagerDecisionCode | "SETUP_AND_POST_AUDIT";
  decisionLabel: string;
  decisionReason?: string | null;
  decidedBy: string;
  decidedByRole: string;
  decidedAt: string;
  otApproved?: boolean | null;
  recordedOtMinutes?: number | null;
  /** Effective terminal OT contribution (0 when REJECT_FULL_TICKET / REJECT_DEVIATION_ONLY) */
  effectiveRecordedOtMinutes?: number | null;
  /** Committed & effective non-OT Evidence PayableAdjustment minutes (SC14-R3-F02 & F05) */
  committedEvidenceAdjustmentMinutes?: number | null;
  effectiveEvidenceAdjustmentMinutes?: number | null;
  /** Historical staged values preserved when whole-ticket rejection suppresses adjustments */
  historicalStagedOtMinutes?: number | null;
  historicalStagedEvidenceAdjustmentMinutes?: number | null;
  travelNormalDecision?: TravelComponentDecision;
  travelIncidentDecision?: TravelComponentDecision | "NOT_APPLICABLE";
  approvedNormalTravelMinutes?: number;
  approvedIncidentMinutes?: number;
  approvedInTime?: string | null;
  approvedInIso?: string | null;
  approvedOutTime?: string | null;
  approvedOutIso?: string | null;
  securityActionResolutionStatus?: SecurityActionResolutionStatus;
  approvedTimeSource?: SecurityApprovedTimeSource | null;
  effectiveTimeDisplay?: string | null;
  nextActionGuidance?: string | null;
  shiftPayableOverrideZero?: boolean;
  /** Committed outcome snapshot populated strictly on REJECT_FULL_TICKET commit (SC-22 F03) */
  committedRejectFullImpact?: CommittedRejectFullImpact | null;
  isDemoSimulated: true;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: string;
  actionType:
    | "CREATED"
    | "SYSTEM_AUTO_CLOSED"
    | "EMPLOYEE_SUBMITTED"
    | "APPROVED"
    | "REJECTED_DEVIATION_ONLY"
    | "REJECTED_FULL_TICKET"
    | "SETUP_AND_POST_AUDIT"
    | "ADHOC_STEP1_SETUP"
    | "ADHOC_STEP1_RECOMPUTED"
    | "ADHOC_ITEM_DECIDED"
    | "CANCELLED"
    | "CONTROLLED_CORRECTION";
  previousStatus?: ManagerTicketStatus | null;
  newStatus: ManagerTicketStatus;
  previousDecision?: string | null;
  newDecision?: string | null;
  reason?: string | null;
  beforeSnapshot?: string | null;
  afterSnapshot?: string | null;
  /** Separated traceable identities (V2-F03) */
  evaluationVersion?: number;
  itemId?: string;
  decisionId?: string;
  sourceSubmissionId?: string;
  evidenceSnapshotRef?: string;
  isViolationOnlyAdjudication?: boolean;
  /** BD-SC15-03 structured reconciliation audit metadata */
  reconciliationSummary?: AdhocApprovedOutReconciliationRecord | null;
  /** Technical command provenance (e.g. APPROVE vs REJECT_DEVIATION_ONLY) separated from business outcome (R1.1.1.11.5 §7) */
  technicalCommandCode?: ManagerDecisionCode | "SETUP_AND_POST_AUDIT" | null;
  /** Technical reason code preserved for QA/Technical details (never leaked into business-facing audit prose) */
  technicalReasonCode?: string | null;
  /** Structured Travel component decision outcome for accurate business-facing Audit rendering (R1.1.1.11.5 §7) */
  travelOutcomeSummary?: {
    normalDecision: TravelComponentDecision;
    incidentDecision: TravelComponentDecision | "NOT_APPLICABLE";
    claimedNormalMinutes: number;
    claimedIncidentMinutes: number;
    approvedNormalMinutes: number;
    approvedIncidentMinutes: number;
    totalApprovedMinutes: number;
    totalRequestedMinutes: number;
    costCenterBranchName: string;
    allRejected: boolean;
  } | null;
}

export interface ManagerAttendanceTicket {
  id: string;
  ticketCode: string;
  /** Explicit SC-01..SC-30 traceability tag for Demo/BA review */
  scenarioCode: string;
  scenarioTitle: string;
  status: ManagerTicketStatus;
  requestGroup: TicketRequestGroup;
  violationType: ManagerViolationType;
  violationLabel: string;
  createdAt: string; // ISO
  createdAtDisplay: string; // dd/MM/yyyy HH:mm
  employee: EmployeeTicketSubject;
  attendance: AttendanceRecordContext;
  /** Immutable raw actual facts (Current Attendance Record) — NEVER mutated by Manager decisions */
  rawAttendanceFacts: RawAttendanceFacts;
  /** Optional immutable attendance snapshot at Ticket creation (BD-SC21-01) */
  creationAttendanceSnapshot?: TicketCreationAttendanceSnapshot | null;
  /** Optional structured System Auto-Cancellation & Related Late-in Ticket context (BD-SC21-01) */
  autoCancellationContext?: AutoCancellationContext | null;
  exceptionClaim: ExceptionClaimContext;
  deviation?: DeviationBreakdown | null;
  security?: SecurityTicketContext | null;
  adhoc?: AdhocTicketContext | null;
  travel?: TravelTicketContext | null;
  items: ManagerTicketItem[];
  currentDecision?: ManagerDecisionRecord | null;
  decisionHistory: AuditEntry[];
  /** Optimistic concurrency version */
  version: number;
  /** Demo flag for SC-26 Stale Ticket Conflict simulation */
  simulateStaleConflictOnNextCommit?: boolean;
  /** Policy flag controlling whether this terminal ticket allows Controlled Correction */
  correctionPolicyEligible: boolean;
  correctionIneligibleReason?: string | null;
  /** Optional policy flag gating REJECT_FULL_TICKET eligibility (false = unauthorized ordinary deviation) */
  rejectFullPolicyEligible?: boolean;
  rejectFullPolicyProvenance?:
    | "AUTHORITATIVE_POLICY_ELIGIBLE"
    | "AUTHORITATIVE_POLICY_INELIGIBLE"
    | "DEMO_DEFAULT_ELIGIBLE_PENDING_POLICY_MATRIX"
    | "TRAVEL_ONLY_INELIGIBLE";
  rejectFullIneligibleReason?: string | null;
  /** Related tickets / travel segments affected if REJECT_FULL_TICKET is chosen */
  rejectFullImpactMeta?: {
    relatedTicketsAffected: string[];
    relatedTicketDetails?: RelatedTicketImpactSummary[];
    approvedAdjustmentsSuppressed: string[];
    independentTravelSegments: string[];
  };
  /** Non-UI QA metadata recording unverified branch/policy assumptions */
  qaPolicyMetadata?: {
    scenarioPolicyStatus:
      | "SCENARIO_POLICY_UNVERIFIED"
      | "SC03_THRESHOLD_POLICY_UNVERIFIED"
      | "SC04_OT_AND_AUTO_CHECKOUT_POLICY_UNVERIFIED"
      | "SC05_MISSING_IN_REGULARIZATION_DEMO_ADAPTER"
      | "SC06_MISSING_OUT_REGULARIZATION_DEMO_ADAPTER"
      | "SC07_AUTO_CHECKOUT_POLICY_AND_CHRONOLOGY_UNVERIFIED"
      | "SC08_ANNUAL_LEAVE_ELIGIBILITY_UNVERIFIED"
      | "SC09_MISSING_BOTH_REGULARIZATION_DEMO_ADAPTER"
      | "SC10_SECURITY_APPROVED_TIME_SOURCE_UNVERIFIED"
      | "SECURITY_APPROVED_TIME_SOURCE_UNVERIFIED"
      | "SC22_THRESHOLD_AND_PAYABLE_ENGINE_UNVERIFIED";
    policyFlags?: string[];
    reason: string;
    conditionalBehaviorNote: string;
  } | null;
  /** Optional non-fabricated Annual Leave eligibility metadata for HH-783 / SC-08 traceability */
  annualLeaveEligibility?: {
    annualLeaveEligible: boolean | null;
    provenance: "AUTHORITATIVE_CONTRACT" | "UNVERIFIED_UNAVAILABLE";
    linkedLeaveRequestId?: string | null;
    note?: string;
  } | null;
  isDemoSimulated: true;
}

export interface RelatedTicketImpactSummary {
  ticketId: string;
  ticketCode: string;
  status: ManagerTicketStatus;
  relationship: string;
  expectedImpact: string;
}

export interface ManagerTicketEligibility {
  canView: boolean;
  canApprove: boolean;
  approveDisabledReason?: string | null;
  canRejectDeviationOnly: boolean;
  rejectDeviationDisabledReason?: string | null;
  canRejectFullTicket: boolean;
  rejectFullDisabledReason?: string | null;
  canSetupAndPostAudit: boolean;
  setupPostAuditDisabledReason?: string | null;
  canControlledCorrection: boolean;
  correctionDisabledReason?: string | null;
  rejectFullPolicyProvenance?:
    | "AUTHORITATIVE_POLICY_ELIGIBLE"
    | "AUTHORITATIVE_POLICY_INELIGIBLE"
    | "DEMO_DEFAULT_ELIGIBLE_PENDING_POLICY_MATRIX"
    | "TRAVEL_ONLY_INELIGIBLE";
  canControlledCorrectionToApprove?: boolean;
  controlledCorrectionApproveBlockedReason?: string | null;
  canControlledCorrectionToRejectDeviation?: boolean;
  controlledCorrectionRejectDeviationBlockedReason?: string | null;
  canControlledCorrectionToRejectFull?: boolean;
  controlledCorrectionRejectFullBlockedReason?: string | null;
  isTerminal: boolean;
  isPeriodLocked: boolean;
  isOutOfScope: boolean;
  isSelfTicket: boolean;
  requiresOtSelection: boolean;
  requiresTravelComponentSelection: boolean;
  /** Missing Check-In / Check-Out / Missing Both Regularization & Active Shift lifecycle flags (R1.1.1.6 / R1.1.1.7 / R1.1.1.10) */
  requiresMissingInRegularization?: boolean;
  requiresMissingOutRegularization?: boolean;
  requiresMissingBothRegularization?: boolean;
  isActiveShiftBlocked?: boolean;
  activeShiftBlockedReason?: string | null;
  evidenceGateStatus?: EvidenceGateStatus;
  canRegularizeMissingIn?: boolean;
  missingInRegularizationBlockedReason?: string | null;
  canRegularizeMissingOut?: boolean;
  missingOutRegularizationBlockedReason?: string | null;
  canRegularizeMissingBoth?: boolean;
  missingBothRegularizationBlockedReason?: string | null;
  /** Security Ticket Approved Time & Action Resolution flags (R1.1.1.11 F01) */
  requiresSecurityApprovedTime?: boolean;
  securityApprovedTimeDirection?: "CHECK_IN" | "CHECK_OUT" | null;
  canRegularizeSecurityAction?: boolean;
  securityRegularizationBlockedReason?: string | null;
  securityActionAlreadySatisfiedByRawPunch?: boolean;
  /** Ad-hoc 2-Step Post-Hoc Evaluation flags (R1.1.1.11.3, R1.1.1.11.3.1) */
  isAdhocPostAuditWorkflow?: boolean;
  adhocStep1Ready?: boolean;
  adhocStep2Ready?: boolean;
  adhocStep2ZeroExceptions?: boolean;
  adhocMissingContextBlocked?: boolean;
  adhocMissingContextBlockedReason?: string | null;
  adhocLifecycleBlocked?: boolean;
  adhocLifecycleBlockedReason?: string | null;
  adhocPolicyUnverifiedBlocked?: boolean;
  adhocPolicyBlockedReason?: string | null;
  adhocUnsubmittedItemBlocked?: boolean;
  adhocUnsubmittedItemBlockedReason?: string | null;
  adhocUnresolvedItemIds?: string[];
  adhocRequiresStep1FirstReason?: string | null;
  /** RBAC & Data Scope evaluated access for SC-21 Related Late-in Ticket (BD-SC21-01) */
  relatedLateInTicketAccess?: RelatedLateInTicketAccess | null;
}

export type PayableCalculationProvenance =
  | "BACKEND_VERIFIED"
  | "DEMO_COMPONENT_RULE"
  | "UNAVAILABLE_CONTRACT_PENDING";

export interface ApprovalItemImpact {
  itemId: string;
  itemIndex: number;
  title: string;
  deviationMinutes?: number | null;
  submissionMode: TicketSubmissionMode;
  modeDisplayLabel: string;
  evidenceFileNames: string[];
  evidenceAssociationProvenance: "DEMO_FIXTURE_MAPPED" | "UNVERIFIED" | "NOT_APPLICABLE";
  requestedAdjustmentDisplay: string;
  eligibleAdjustmentDisplay: string;
  expectedAdjustmentMinutes: number | null;
  outcomeNotice: string;
}

export interface ApprovalImpactBreakdown {
  /** 1. Current calculated payable (preserved untouched from fixture/backend) */
  currentPayableMinutes: number | null;
  currentPayableDisplay: string;
  /** Optional same-day Raw Actual elapsed duration for clear distinction */
  rawActualElapsedDisplay: string | null;
  /** 2. Exception claim summary derived strictly from ticket data */
  claimedExceptionLabel: string;
  /** 3. Expected payable adjustment minutes — null whenever no authoritative adjustment exists */
  expectedAdjustmentMinutes: number | null;
  expectedAdjustmentDisplay: string;
  /** 4. Projected payable after approval — null whenever backend calculation is unavailable */
  projectedPayableMinutes: number | null;
  projectedPayableDisplay: string;
  /** 5. Raw Actual read-only preservation notice */
  rawActualPreservationNotice: string;
  /** Concise customer-facing consequence explanation for REASON_ONLY approvals (R1.1.1.3 F02) */
  reasonOnlyImpactNotice?: string | null;
  /** Per-item approval breakdown for mixed multi-item tickets (R1.1.1.4 F02) */
  itemImpacts?: ApprovalItemImpact[];
  /** Explicit Ticket-Level vs Item-Level decision scope note when multi-item */
  decisionScopeNote?: string | null;
  /** Explicit provenance separating demo preview from backend-verified payroll results */
  calculationProvenance: PayableCalculationProvenance;
  /** Concise operational Vietnamese note explaining preview provenance */
  provenanceNote: string;
  /** Missing backend contract marker when preview calculation cannot be confirmed */
  missingContractCode?: string | null;
}

export interface DecisionImpactPreview {
  ticketId: string;
  /** Explicit distinction between the ticket being processed vs separate related tickets */
  currentTicketId: string;
  ticketCode: string;
  decisionCode: ManagerDecisionCode | "SETUP_AND_POST_AUDIT";
  employeeName: string;
  employeeCode: string;
  relatedShiftLabel: string;
  attendanceRecordId: string | null;
  rawActualIn: string;
  rawActualOut: string;
  currentPayableLabel: string;
  resultingPayableSummary: string;
  finalShiftPayableZero: boolean;
  /** Separate related ticket IDs sharing the target Attendance Record (never includes currentTicketId) */
  relatedTicketIds: string[];
  relatedTicketDetails?: RelatedTicketImpactSummary[];
  relatedTicketsAffected: string[];
  approvedAdjustmentsSuppressed: string[];
  /** Staged Step 2 adjustments/OT awaiting Final Approval that will not be committed upon Reject Full (Option E2.2 §13.2) */
  stagedAdjustmentsNotCommitted?: string[];
  independentTravelSegments: string[];
  /** Concise list of affected TicketItems for Ticket-Level multi-item Reject Deviation clarity (R1.1.1.4 F03) */
  affectedItemLabels?: string[];
  warningMessage?: string | null;
  requiresMandatoryReason: boolean;
  /** Populated when previewing a Controlled Correction replacement decision on a terminal ticket (R1.1.1.12 FINAL-F02C) */
  controlledCorrectionContext?: {
    isControlledCorrection: true;
    previousStatus: ManagerTicketStatus;
    previousDecisionCode: ManagerDecisionCode | "SETUP_AND_POST_AUDIT" | null;
    previousDecisionLabel: string;
  } | null;
  approvalImpact?: ApprovalImpactBreakdown | null;
  travelPreview?: {
    normalDecision: TravelComponentDecision;
    incidentDecision: TravelComponentDecision | "NOT_APPLICABLE";
    claimedNormalMinutes: number;
    claimedIncidentMinutes: number;
    totalRequestedMinutes: number;
    unclaimedMinutes: number;
    approvedNormalMinutes: number;
    approvedIncidentMinutes: number;
    totalApprovedMinutes: number;
    costCenterBranchName: string;
    segmentDirection: "A_TO_B" | "B_TO_A";
    sourceBranchName: string;
    destinationBranchName: string;
    sourceShiftName: string;
    destinationShiftName: string;
    actualCheckOutAtA: string | null;
    actualCheckInAtB: string | null;
    derivedActualAbsenceMinutes: number | null;
    expectedTerminalStatus: "APPROVED" | "REJECTED";
    allComponentsRejected: boolean;
    previewDecisionSignature: string;
  } | null;
  otPreview?: {
    otMinutes: number | null;
    lateOutMinutes: number | null;
    lateOutThresholdMinutes: number | null;
    eligibleOtMinutes: number | null;
    expectedRecordedOtMinutes: number | null;
    otApproved: boolean;
    scheduledEndDisplay: string;
    rawActualOutDisplay: string;
    otPolicySource:
      | "AUTHORITATIVE_BRANCH_POLICY"
      | "FRS_DEFAULT_DEMO_ASSUMPTION"
      | "UNVERIFIED_UNAVAILABLE";
    evidenceFileNames: string[];
  } | null;
  /** Separated Reject Full breakdown for Late Out / OT tickets (R1.1.1.5 F04) */
  otRejectFullBreakdown?: {
    regularShiftPayableDisplay: string;
    pendingEligibleOtDisplay: string;
    approvedRecordedOtDisplay: string;
    finalShiftPayableDisplay: string;
  } | null;
  /** Missing Check-In Regularization preview (R1.1.1.6 F01 & F02) */
  missingInPreview?: {
    missingDirection: "CHECK_IN";
    rawActualInDisplay: string;
    rawActualOutDisplay: string;
    scheduledStartDisplay: string;
    proposedApprovedInDisplay: string;
    proposedApprovedInIso: string;
    submissionModeLabel: string;
    evidenceGateStatus: EvidenceGateStatus;
    evidenceGateLabel: string;
    evidenceFileNames: string[];
    expectedAttendanceResolution: string;
    currentPayableStatusDisplay: string;
    expectedPayableStatusDisplay: string;
  } | null;
  /** Missing Check-Out Regularization preview (R1.1.1.7 F01, F02, F04) */
  missingOutPreview?: {
    missingDirection: "CHECK_OUT";
    rawActualInDisplay: string;
    rawActualOutDisplay: string;
    scheduledEndDisplay: string;
    systemClosedAtDisplay?: string | null;
    proposedApprovedOutDisplay: string;
    proposedApprovedOutIso: string;
    submissionModeLabel: string;
    evidenceGateStatus: EvidenceGateStatus;
    evidenceGateLabel: string;
    evidenceFileNames: string[];
    expectedAttendanceResolution: string;
    currentPayableStatusDisplay: string;
    expectedPayableStatusDisplay: string;
  } | null;
  /** Missing Both dual-direction Regularization preview (R1.1.1.10 F04) */
  missingBothPreview?: {
    missingDirection: "BOTH";
    rawActualInDisplay: string;
    rawActualOutDisplay: string;
    scheduledStartDisplay: string;
    scheduledEndDisplay: string;
    proposedApprovedInDisplay: string;
    proposedApprovedInIso: string;
    proposedApprovedOutDisplay: string;
    proposedApprovedOutIso: string;
    submissionModeLabel: string;
    evidenceGateStatus: EvidenceGateStatus;
    evidenceGateLabel: string;
    evidenceFileNames: string[];
    evidenceSnapshotAt?: string | null;
    expectedAttendanceResolution: string;
    currentPayableStatusDisplay: string;
    expectedPayableStatusDisplay: string;
  } | null;
  /** Separated Reject Full breakdown for Missing Check-In tickets (R1.1.1.6 F04) */
  missingInRejectFullBreakdown?: {
    currentPayableDisplay: string;
    finalPayableDisplay: string;
    rawActualInDisplay: string;
    rawActualOutDisplay: string;
  } | null;
  /** Separated Reject Full breakdown for Missing Check-Out tickets (R1.1.1.7 F06) */
  missingOutRejectFullBreakdown?: {
    currentPayableDisplay: string;
    finalPayableDisplay: string;
    rawActualInDisplay: string;
    rawActualOutDisplay: string;
  } | null;
  /** Separated Reject Full breakdown for Missing Both tickets distinguishing 0-unregularized vs NON_PAYABLE (R1.1.1.9 F03) */
  missingBothRejectFullBreakdown?: {
    currentPayableDisplay: string;
    currentReasonDisplay: string;
    finalPayableDisplay: string;
    rawActualInDisplay: string;
    rawActualOutDisplay: string;
  } | null;
  /** Security Ticket Approve Confirmation contextual preview (R1.1.1.11 F01 & F04) */
  securityApprovePreview?: {
    violationType: "GPS" | "WIFI" | "DEVICE";
    violationTypeLabel: string;
    attendanceAction: "CHECK_IN" | "CHECK_OUT";
    attendanceActionLabel: string;
    gpsDistanceMeters?: number | null;
    allowedRadiusMeters?: number | null;
    expectedBssid?: string | null;
    detectedBssid?: string | null;
    violationDetails: string;
    rawActualInDisplay: string;
    rawActualOutDisplay: string;
    hasExistingValidRawPunchForAction: boolean;
    proposedApprovedTimeDisplay: string | null;
    proposedApprovedTimeIso: string | null;
    approvedTimeProvenanceLabel: string;
    evidenceGateStatus: EvidenceGateStatus;
    evidenceGateLabel: string;
    evidenceFileNames: string[];
    expectedActionResolution: string;
    expectedNextAction: string;
    expectedPayableStatusDisplay: string;
    securityGuardPreservationNote: string;
  } | null;
  /** Security Ticket Reject Deviation contextual impact summary (R1.1.1.11 F02) */
  securityRejectDeviationPreview?: {
    violationType: "GPS" | "WIFI" | "DEVICE";
    violationTypeLabel: string;
    attendanceAction: "CHECK_IN" | "CHECK_OUT";
    attendanceActionLabel: string;
    gpsDistanceMeters?: number | null;
    allowedRadiusMeters?: number | null;
    expectedBssid?: string | null;
    detectedBssid?: string | null;
    approvedTimeOutcome: string;
    rawActualOutcome: string;
    securityChecksOutcome: string;
    nextActionGuidance: string;
  } | null;
  /** Separated Reject Full breakdown for Security Tickets distinguishing unresolved attendance vs NON_PAYABLE (R1.1.1.11 F03) */
  securityRejectFullBreakdown?: {
    beforeAttendanceStateDisplay: string;
    beforePayableStatusDisplay: string;
    afterPayableDispositionDisplay: string;
    rawActualPreservationDisplay: string;
    securityIncidentPreservationDisplay: string;
  } | null;
  /** Ad-hoc Final Approval Preview (R1.1.1.11.3 / R1.1.1.11.3.1 — UI-03 separated quantities) */
  adhocFinalPreview?: {
    rawDurationDisplay: string;
    rawActualInDisplay?: string | null;
    rawActualOutDisplay?: string | null;
    systemClosedAtDisplay?: string | null;
    standardInDisplay: string;
    standardOutDisplay: string;
    standardDurationDisplay: string;
    officialInDisplay: string;
    officialOutDisplay: string;
    officialDurationMinutes?: number | null;
    officialDurationDisplay?: string | null;
    payableStartCandidateDisplay: string;
    payableEndCandidateDisplay: string;
    payableCandidateWindowDisplay: string;
    candidateIntervalDisplay: string;
    candidateDurationDisplay: string;
    evidenceAdjustmentMinutes: number;
    evidenceAdjustmentDisplay: string;
    recordedOtDisplay: string;
    finalPayableDisplay: string;
    assignedSkillLabel: string;
    crossMidnightAccountingLabel: string | null;
    policyPresetLabel: string;
    policyProvenance:
      | "AUTHORITATIVE_BRANCH_POLICY"
      | "DEMO_POLICY_ASSUMPTION"
      | "UNVERIFIED_UNAVAILABLE";
    eligibleOtMinutes: number | null;
    recordedOtMinutes: number | null;
    zeroExceptions: boolean;
    itemOutcomes: Array<{
      itemId: string;
      title: string;
      submissionSituation: AdhocSubmissionSituation;
      decisionLabel: string;
      payableAdjustmentDisplay: string;
    }>;
    approvedOutReconciliation?: AdhocApprovedOutReconciliationRecord | null;
    finalPayableProvenanceNote: string;
  } | null;
}

export type ManagerTicketSortOrder = "PENDING_NEWEST" | "NEWEST" | "OLDEST";

export interface ManagerTicketFilterState {
  searchQuery: string;
  branchIds: string[];
  payrollPeriodIds: string[];
  ticketCode: string;
  employeeQuery: string;
  requestGroups: TicketRequestGroup[];
  statuses: ManagerTicketStatus[];
  violationTypes: ManagerViolationType[];
  reasonExists: "ALL" | "HAS_REASON" | "NO_REASON";
  createdDateFrom: string; // YYYY-MM-DD or ""
  createdDateTo: string; // YYYY-MM-DD or ""
  sortOrder: ManagerTicketSortOrder;
}

export const DEFAULT_MANAGER_FILTERS: ManagerTicketFilterState = {
  searchQuery: "",
  branchIds: [],
  payrollPeriodIds: [],
  ticketCode: "",
  employeeQuery: "",
  requestGroups: [],
  statuses: [],
  violationTypes: [],
  reasonExists: "ALL",
  createdDateFrom: "",
  createdDateTo: "",
  sortOrder: "PENDING_NEWEST",
};

export interface TicketListSummaryMetrics {
  totalScoped: number;
  byStatus: Record<ManagerTicketStatus, number>;
  byGroup: Record<TicketRequestGroup, number>;
}

export interface CommitManagerDecisionRequest {
  ticketId: string;
  expectedVersion: number;
  decisionCode: ManagerDecisionCode | "SETUP_AND_POST_AUDIT";
  decisionReason?: string;
  otApproved?: boolean;
  /** Manager-authorized Approved Check-In date-time ISO for Missing Check-In regularization (R1.1.1.6) */
  approvedInDateTimeIso?: string;
  /** Manager-authorized Approved Check-Out date-time ISO for Missing Check-Out regularization (R1.1.1.7) */
  approvedOutDateTimeIso?: string;
  travelNormalDecision?: "APPROVED_CLAIMED" | "REJECTED_ZERO";
  travelIncidentDecision?: "APPROVED_CLAIMED" | "REJECTED_ZERO" | "NOT_APPLICABLE";
  /** Travel Preview-to-Commit snapshot binding (R1.1.1.11.5 F04) */
  expectedTravelNormalDecision?: "APPROVED_CLAIMED" | "REJECTED_ZERO";
  expectedTravelIncidentDecision?: "APPROVED_CLAIMED" | "REJECTED_ZERO" | "NOT_APPLICABLE";
  previewDecisionSignature?: string;
  isControlledCorrection?: boolean;
  idempotencyKey?: string;
  /** Optional explicit effective evaluation ISO timestamp for deterministic shift-lifecycle checks */
  evaluationTimeIso?: string | null;
  /** Optional explicit applicability signals for active-shift normal attendance guidance */
  securityRequirementsSatisfied?: boolean | null;
  effectiveTimeWindowPermitsAction?: boolean | null;
  policyAllowsNormalAction?: boolean | null;
  /** Ad-hoc Step 2 fingerprint concurrency verification (V2-F02) */
  expectedEvaluationId?: string;
  expectedEvaluationVersion?: number;
  expectedDependencyFingerprint?: string;
  /** Explicit Reject Full Impact Preview confirmation & target Attendance Record binding (SC-22) */
  impactPreviewConfirmed?: boolean;
  expectedAttendanceRecordId?: string | null;
}

export interface ManagerAdapterError {
  ok: false;
  httpStatus: 400 | 403 | 404 | 409 | 422 | 423;
  errorCode:
    | "FORBIDDEN_EMPLOYEE_ONLY"
    | "OUT_OF_DATA_SCOPE"
    | "UNAUTHORIZED_ACTION"
    | "SELF_APPROVAL_PROHIBITED"
    | "TICKET_NOT_FOUND"
    | "STALE_TICKET_CONFLICT"
    | "STALE_ADHOC_EVALUATION"
    | "PAYROLL_PERIOD_LOCKED"
    | "VALIDATION_ERROR"
    | "TERMINAL_TICKET"
    | "ACTIVE_SHIFT_MISSING_CHECKIN_NOT_APPROVABLE"
    | "ACTIVE_SHIFT_MISSING_CHECKOUT_NOT_APPROVABLE"
    | "ADHOC_POLICY_UNVERIFIED"
    | "ADHOC_LIFECYCLE_ACTIVE"
    | "INVALID_APPROVED_RANGE";
  message: string;
  latestTicket?: ManagerAttendanceTicket;
  isDemoSimulated: true;
}

export interface ManagerAdapterSuccess<T> {
  ok: true;
  httpStatus: 200;
  data: T;
  isDemoSimulated: true;
}

export type ManagerAdapterResponse<T> =
  | ManagerAdapterSuccess<T>
  | ManagerAdapterError;

export const TICKET_STATUS_META: Record<
  ManagerTicketStatus,
  { label: string; shortLabel: string; textClass: string; bgClass: string; borderClass: string }
> = {
  PENDING: {
    label: "Chờ duyệt",
    shortLabel: "Chờ duyệt",
    textClass: "text-amber-700",
    bgClass: "bg-amber-50",
    borderClass: "border-amber-200",
  },
  APPROVED: {
    label: "Đã duyệt",
    shortLabel: "Đã duyệt",
    textClass: "text-emerald-700",
    bgClass: "bg-emerald-50",
    borderClass: "border-emerald-200",
  },
  REJECTED: {
    label: "Đã từ chối",
    shortLabel: "Từ chối",
    textClass: "text-red-700",
    bgClass: "bg-red-50",
    borderClass: "border-red-200",
  },
  CANCELLED: {
    label: "Đã hủy",
    shortLabel: "Đã hủy",
    textClass: "text-slate-600",
    bgClass: "bg-slate-100",
    borderClass: "border-slate-200",
  },
};

export const REQUEST_GROUP_META: Record<
  TicketRequestGroup,
  { label: string; shortLabel: string; accentText: string; accentBg: string }
> = {
  ABNORMAL: {
    label: "Bất thường",
    shortLabel: "Bất thường",
    accentText: "text-red-700",
    accentBg: "bg-red-50",
  },
  MISSING_PUNCH: {
    label: "Thiếu chấm vào/ra",
    shortLabel: "Thiếu vào/ra",
    accentText: "text-amber-700",
    accentBg: "bg-amber-50",
  },
  ADHOC: {
    label: "Ca đột xuất",
    shortLabel: "Ca đột xuất",
    accentText: "text-purple-700",
    accentBg: "bg-purple-50",
  },
  TRAVEL: {
    label: "Thời gian di chuyển",
    shortLabel: "Di chuyển",
    accentText: "text-[#446E8A]",
    accentBg: "bg-[#F0F6FA]",
  },
};

export const VIOLATION_TYPE_LABELS: Record<ManagerViolationType, string> = {
  LATE_IN: "Đi trễ (Late In)",
  EARLY_OUT: "Về sớm (Early Out)",
  LATE_IN_EARLY_OUT: "Đi trễ & Về sớm",
  LATE_OUT_OT: "Ra trễ / Tăng ca (OT)",
  MISSING_CHECK_IN: "Thiếu chấm vào",
  MISSING_CHECK_OUT: "Thiếu chấm ra",
  MISSING_CHECK_OUT_SYSTEM_CLOSED: "Thiếu chấm ra - Hệ thống tự đóng",
  MISSING_BOTH: "Thiếu cả vào & ra",
  SECURITY_GPS: "Bảo mật — GPS",
  SECURITY_WIFI: "Bảo mật — Wi-Fi/MAC",
  SECURITY_DEVICE: "Bảo mật — Thiết bị",
  ADHOC_SHIFT: "Ca đột xuất / Bổ sung",
  ADHOC_STANDARD_OVERLAP: "Ca đột xuất chạm giờ ca chuẩn",
  TRAVEL_TIME: "Thời gian di chuyển",
};
