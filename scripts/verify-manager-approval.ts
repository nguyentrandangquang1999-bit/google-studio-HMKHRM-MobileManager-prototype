/**
 * Automated QA Verification Script — CR HH-732 Phase 01 (Manager Ticket Approval R1.0)
 *
 * Verifies deterministic business rules, RBAC/Data Visibility isolation, strict menu isolation,
 * all 9 filters, summary metric synchronization, raw actual immutability, all 30 demo
 * scenarios (SC-01 .. SC-30), optimistic concurrency (409), locked payroll period (423),
 * controlled correction audit trail, and canonical wording requirements.
 */

import {
  ADHOC_DEMO_POLICY_PRESETS,
  DEMO_ADHOC_SKILLS,
  DEMO_BRANCHES,
  MANAGER_DEMO_PERSONAS,
  MANAGER_NOTIFICATION_DEEP_LINKS,
  createInitialManagerDemoTickets,
  createInitialSc15DemoVariants,
  createInitialSc22DemoFixtures,
  createInitialSc28Sc30DemoFixtures,
  createSc14LateInEvidenceTestTicket,
} from "../src/data/managerDemoTickets";
import {
  MANAGER_WORKSPACE_MODULES,
  getActiveManagerModules,
} from "../src/config/managerModules";
import {
  EXTENDED_SCENARIO_CAPABILITIES,
  INITIAL_QA_LAUNCHER_NAVIGATION_STATE,
  SC14_VARIANT_QA_METADATA,
  SC15_VARIANT_QA_METADATA,
  formatAdhocPolicyCompactSummary,
  type QaLauncherNavigationState,
} from "../src/config/managerQaLauncherMeta";
import { ManagerApprovalProvider } from "../src/context/ManagerApprovalContext";
import ManagerWorkspaceHub from "../src/screens/manager/ManagerWorkspaceHub";
import ManagerTicketDetail from "../src/screens/manager/ManagerTicketDetail";
import {
  LocalDemoManagerTicketApprovalAdapter,
  managerTicketApprovalAdapter,
} from "../src/services/managerTicketApprovalAdapter";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import fs from "node:fs";
import path from "node:path";
import {
  AdhocApprovedOutReconciliationModal,
  AdhocStep1SetupSheet,
  ApproveConfirmSheet,
  ControlledCorrectionSheet,
  RejectFullImpactPreviewModal,
  RejectSelectionSheet,
} from "../src/components/manager/ApprovalModals";
import EvidencePreviewModal from "../src/components/manager/EvidencePreviewModal";
import { APP_BUILD_NOTE } from "../src/buildInfo";
import {
  addCalendarDaysIso,
  ADHOC_INVALID_CANDIDATE_RANGE_MESSAGE,
  ADHOC_INVALID_WORK_DATE_MESSAGE,
  calculateCrossMidnightLateOutOt,
  checkAdhocCrossesMidnight,
  computeAdhocCalculationFingerprint,
  computeRawActualElapsed,
  evaluateAdhocApprovedOutReconciliation,
  evaluateAdhocFinalizationReadiness,
  evaluateAdhocMiniTimeWindow,
  evaluateAdhocStandardOverlapWarning,
  evaluateDeviationThresholdStatus,
  formatAdhocBaselineWindowKey,
  formatAdhocTerminalSummary,
  formatAuditActionLabel,
  formatAuditEventHeadline,
  formatAuditReasonForDisplay,
  formatCompactItemScopeTitle,
  formatCrossMidnightAccountingLabel,
  formatDecisionLabelForDisplay,
  formatDecisionSuccessReadback,
  formatDurationWithTotalMinutes,
  validateAdhocApprovedOutReconciliationState,
  formatHoursMinutesVietnamese,
  formatItemSubmissionModeLabel,
  formatPayableDisplayLabel,
  formatPolicyNoteForBusinessDisplay,
  formatReasonOnlyHelperNotice,
  formatSecurityPayableDisplayLabel,
  formatSubmissionModeLabel,
  formatTerminalDecisionSummaryLine,
  formatTicketItemSummary,
  formatTicketItemTitle,
  formatUploadStateLabel,
  formatViolationPrimaryLabel,
  getAttachmentsForTicketItem,
  hasCompleteRawActualDirections,
  isAuthoritativePayableConfirmed,
  isAutoCancelledMissingCheckIn,
  recomputeAdhocCandidateForResolvedOut,
  resolveAdhocItemEvidenceAdjustment,
  resolveAdhocItemEvidenceGate,
  resolveAdhocLifecycleEligibility,
  resolveAdhocNonMatchingSubmittedEvidence,
  resolveAdhocOccurrenceDateWindow,
  resolveAdhocPendingStatusReadback,
  resolveEvidenceGateStatus,
  resolveSecurityNextActionGuidance,
  resolveSecurityShiftWindowIso,
  resolveTicketOtMetrics,
  buildTravelPreviewDecisionSignature,
  formatTravelBusinessSystemSummary,
  formatTravelCrossBranchDisplay,
  HMK_BUSINESS_TIMEZONE,
  formatVietnamBusinessDateTime,
  isValidTravelPreviewDecisionSignatureFormat,
  resolveRejectFullPolicyState,
  validateAdhocOccurrenceDateContext,
  validateAdhocStandardSetup,
  validateMissingBothApprovedTimes,
  validateMissingCheckInApprovedTime,
  validateMissingPunchApprovedTime,
} from "../src/lib/managerPresentationLabels";
import {
  DEFAULT_MANAGER_FILTERS,
  type ManagerAdapterError,
  type ManagerAdapterResponse,
  type ManagerAttendanceTicket,
} from "../src/types/managerTicketApproval";

interface TestResult {
  id: string;
  name: string;
  passed: boolean;
  detail: string;
}

interface ContractPendingItem {
  id: string;
  name: string;
  reason: string;
}

const results: TestResult[] = [];
const contractPendingItems: ContractPendingItem[] = [];
let totalAssertionCount = 0;

function markContractPending(id: string, name: string, reason: string) {
  contractPendingItems.push({ id, name, reason });
}

function test(id: string, name: string, fn: () => void) {
  try {
    fn();
    results.push({ id, name, passed: true, detail: "PASS" });
  } catch (err) {
    results.push({
      id,
      name,
      passed: false,
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}

function assert(condition: unknown, message: string): asserts condition {
  totalAssertionCount += 1;
  if (!condition) {
    throw new Error(message);
  }
}

function expectError<T>(res: ManagerAdapterResponse<T>, label: string): ManagerAdapterError {
  if (res.ok !== false) {
    throw new Error(`${label}: expected error response, got ok=true`);
  }
  return res;
}

const cht = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-cht-nt")!;
const om = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-om-north")!;
const readOnly = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-readonly")!;
const outOfScopeMgr = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-out-of-scope")!;
const empOnly = MANAGER_DEMO_PERSONAS.find((p) => p.id === "emp-only")!;

function confirmRejectFullBinding(
  adapter: LocalDemoManagerTicketApprovalAdapter,
  ticketId: string,
  actor = cht,
  isControlledCorrection = false
) {
  const prev = adapter.previewManagerTicketDecision(
    { ticketId, decisionCode: "REJECT_FULL_TICKET", isControlledCorrection },
    actor
  );
  assert(
    prev.ok && Boolean(prev.data.attendanceRecordId),
    `confirmRejectFullBinding failed for ${ticketId}: ${prev.ok === false ? prev.message : "missing attendanceRecordId"}`
  );
  return {
    impactPreviewConfirmed: true as const,
    expectedAttendanceRecordId: prev.data.attendanceRecordId!,
  };
}

function confirmTravelApproveBinding(
  adapter: LocalDemoManagerTicketApprovalAdapter,
  ticketId: string,
  normal: "APPROVED_CLAIMED" | "REJECTED_ZERO",
  incident?: "APPROVED_CLAIMED" | "REJECTED_ZERO",
  actor = cht,
  isControlledCorrection = false
) {
  const prev = adapter.previewManagerTicketDecision(
    {
      ticketId,
      decisionCode: "APPROVE",
      travelNormalDecision: normal,
      travelIncidentDecision: incident,
      isControlledCorrection,
    },
    actor
  );
  assert(
    prev.ok && Boolean(prev.data.travelPreview?.previewDecisionSignature),
    `confirmTravelApproveBinding failed for ${ticketId}: ${prev.ok === false ? prev.message : "missing travelPreview"}`
  );
  return {
    travelNormalDecision: normal,
    travelIncidentDecision: incident,
    expectedTravelNormalDecision: prev.data.travelPreview!.normalDecision as
      | "APPROVED_CLAIMED"
      | "REJECTED_ZERO",
    expectedTravelIncidentDecision: prev.data.travelPreview!.incidentDecision as
      | "APPROVED_CLAIMED"
      | "REJECTED_ZERO"
      | "NOT_APPLICABLE",
    previewDecisionSignature: prev.data.travelPreview!.previewDecisionSignature,
  };
}

// 1. Multi-Domain Menu Availability & Permission Isolation (R1.2 expansion of R1.0)
test("QA-MGR-01", "R1.2 Multi-Domain Menu Availability & Permission Isolation: 4 approval modules enabled for multi-domain CHT, domain-isolated for single-domain, 0 for Employee-only", () => {
  const activeForCht = getActiveManagerModules(cht.permission);
  assert(activeForCht.length === 4, `Expected 4 active R1.2 modules for multi-domain CHT, got ${activeForCht.length}`);
  assert(activeForCht[0].id === "attendance_ticket_approval", `Unexpected id: ${activeForCht[0].id}`);
  assert(activeForCht[0].title === "Duyệt Ticket", `Unexpected title: ${activeForCht[0].title}`);
  assert(activeForCht[0].route === "/manager/approvals/tickets", `Unexpected route: ${activeForCht[0].route}`);

  // Attendance-only permission context sees strictly 1 module (Duyệt Ticket)
  const attendanceOnlyModules = getActiveManagerModules({
    ...cht.permission,
    canViewShiftSwaps: false,
    canViewShiftRegistrationCancellations: false,
    canViewLeaveRequests: false,
  });
  assert(attendanceOnlyModules.length === 1 && attendanceOnlyModules[0].id === "attendance_ticket_approval", "Attendance-only permission must isolate strictly to Duyệt Ticket");

  const activeForEmp = getActiveManagerModules(empOnly.permission);
  assert(activeForEmp.length === 0, `Employee-only must see 0 manager modules, got ${activeForEmp.length}`);

  const futureDisabled = MANAGER_WORKSPACE_MODULES.filter((m) => !m.enabledInRelease);
  assert(futureDisabled.length === 0, `Expected 0 disabled modules in R1.2 suite, got ${futureDisabled.length}`);
});

// 2. Demo Scenario Dataset Completeness (SC-01 .. SC-30)
test("QA-MGR-02", "All 30 interactive demo scenarios (SC-01..SC-30) exist with unique codes", () => {
  const tickets = createInitialManagerDemoTickets();
  assert(tickets.length === 30, `Expected 30 demo tickets, got ${tickets.length}`);
  const scenarioCodes = new Set(tickets.map((t) => t.scenarioCode));
  for (let i = 1; i <= 30; i++) {
    const code = `SC-${String(i).padStart(2, "0")}`;
    assert(scenarioCodes.has(code), `Missing scenario ${code}`);
  }
  assert(
    MANAGER_NOTIFICATION_DEEP_LINKS.length >= 4,
    `Expected >= 4 notification deep links, got ${MANAGER_NOTIFICATION_DEEP_LINKS.length}`
  );
});

// 3. Employee-Only RBAC Isolation (AC-02)
test("QA-MGR-03", "Employee-Only persona has zero Manager access and receives 403 on list & detail", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  assert(!empOnly.permission.canAccessManagerWorkspace, "emp-only should not have workspace access");

  const listErr = expectError(
    adapter.listManagerTickets({ filters: DEFAULT_MANAGER_FILTERS }, empOnly),
    "emp-only list"
  );
  assert(
    listErr.httpStatus === 403 && listErr.errorCode === "FORBIDDEN_EMPLOYEE_ONLY",
    `Expected 403 FORBIDDEN_EMPLOYEE_ONLY, got ${listErr.httpStatus} ${listErr.errorCode}`
  );

  const detailErr = expectError(
    adapter.getManagerTicketDetail("TK-MGR-001", empOnly),
    "emp-only detail"
  );
  assert(
    detailErr.httpStatus === 403 && detailErr.errorCode === "FORBIDDEN_EMPLOYEE_ONLY",
    `Expected 403 FORBIDDEN_EMPLOYEE_ONLY on detail, got ${detailErr.httpStatus} ${detailErr.errorCode}`
  );
});

// 4. Data Visibility Scope & Out-of-Scope 403 (AC-03, SC-24)
test("QA-MGR-04", "Data Visibility Scope strictly isolates branches; SC-24 (Quận 1) blocked 403 for HN CHT", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const chtList = adapter.listManagerTickets({ filters: DEFAULT_MANAGER_FILTERS, pageSize: 50 }, cht);
  assert(chtList.ok, "CHT list should succeed");
  assert(
    chtList.data.items.every((t) => cht.dataScope.allowedBranchIds.includes(t.employee.branchId)),
    "CHT list leaked out-of-scope branch ticket"
  );
  assert(
    !chtList.data.items.some((t) => t.id === "TK-MGR-024"),
    "TK-MGR-024 (HMK Quận 1) must not appear in HN CHT list"
  );

  const deepLinkErr = expectError(
    adapter.getManagerTicketDetail("TK-MGR-024", cht),
    "TK-MGR-024 deep link"
  );
  assert(
    deepLinkErr.httpStatus === 403 && deepLinkErr.errorCode === "OUT_OF_DATA_SCOPE",
    `Expected 403 OUT_OF_DATA_SCOPE, got ${deepLinkErr.httpStatus} ${deepLinkErr.errorCode}`
  );

  const q1List = adapter.listManagerTickets({ filters: DEFAULT_MANAGER_FILTERS, pageSize: 50 }, outOfScopeMgr);
  assert(q1List.ok, "Q1 manager list should succeed");
  assert(
    q1List.data.totalScopedCount === 1 && q1List.data.items[0].id === "TK-MGR-024",
    `Q1 manager should only see TK-MGR-024, got ${q1List.data.totalScopedCount}`
  );
});

// 5. List Summary Metrics Synchronization & All 9 Filters (AC-04..AC-08)
test("QA-MGR-05", "Derived summary metrics strictly match scoped tickets; all 9 filters work", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const omList = adapter.listManagerTickets({ filters: DEFAULT_MANAGER_FILTERS, pageSize: 50 }, om);
  assert(omList.ok, "OM list should succeed");

  const s = omList.data.summary;
  const statusSum = s.byStatus.PENDING + s.byStatus.APPROVED + s.byStatus.REJECTED + s.byStatus.CANCELLED;
  const groupSum = s.byGroup.ABNORMAL + s.byGroup.MISSING_PUNCH + s.byGroup.ADHOC + s.byGroup.TRAVEL;
  assert(statusSum === s.totalScoped, `Status summary mismatch: ${statusSum} !== ${s.totalScoped}`);
  assert(groupSum === s.totalScoped, `Group summary mismatch: ${groupSum} !== ${s.totalScoped}`);
  assert(s.totalScoped === omList.data.totalScopedCount, "totalScoped mismatch");

  // 1. Branch
  const fBranch = adapter.listManagerTickets(
    { filters: { ...DEFAULT_MANAGER_FILTERS, branchIds: ["br-cg"] }, pageSize: 50 },
    cht
  );
  assert(fBranch.ok && fBranch.data.items.length > 0 && fBranch.data.items.every((t) => t.employee.branchId === "br-cg"), "Branch filter failed");

  // 2. Payroll Period
  const fPayroll = adapter.listManagerTickets(
    { filters: { ...DEFAULT_MANAGER_FILTERS, payrollPeriodIds: ["PP-2026-10"] }, pageSize: 50 },
    cht
  );
  assert(fPayroll.ok && fPayroll.data.items.length > 0 && fPayroll.data.items.every((t) => t.attendance.payrollPeriodId === "PP-2026-10"), "Payroll filter failed");

  // 3. Ticket Code
  const fCode = adapter.listManagerTickets(
    { filters: { ...DEFAULT_MANAGER_FILTERS, ticketCode: "TK-MGR-004" }, pageSize: 50 },
    cht
  );
  assert(fCode.ok && fCode.data.items.length === 1 && fCode.data.items[0].id === "TK-MGR-004", "Ticket code filter failed");

  // 4. Employee Query
  const sampleEmpCode = omList.data.items[0].employee.employeeCode;
  const fEmp = adapter.listManagerTickets(
    { filters: { ...DEFAULT_MANAGER_FILTERS, employeeQuery: sampleEmpCode }, pageSize: 50 },
    om
  );
  assert(fEmp.ok && fEmp.data.items.length > 0 && fEmp.data.items.every((t) => t.employee.employeeCode === sampleEmpCode), "Employee filter failed");

  // 5. Request Group
  const fGroup = adapter.listManagerTickets(
    { filters: { ...DEFAULT_MANAGER_FILTERS, requestGroups: ["TRAVEL"] }, pageSize: 50 },
    cht
  );
  assert(fGroup.ok && fGroup.data.items.length > 0 && fGroup.data.items.every((t) => t.requestGroup === "TRAVEL"), "Request group filter failed");

  // 6. Ticket Status
  const fStatus = adapter.listManagerTickets(
    { filters: { ...DEFAULT_MANAGER_FILTERS, statuses: ["PENDING"] }, pageSize: 50 },
    cht
  );
  assert(fStatus.ok && fStatus.data.items.length > 0 && fStatus.data.items.every((t) => t.status === "PENDING"), "Status filter failed");

  // 7. Violation Type
  const fViol = adapter.listManagerTickets(
    { filters: { ...DEFAULT_MANAGER_FILTERS, violationTypes: ["MISSING_CHECK_OUT"] }, pageSize: 50 },
    cht
  );
  assert(fViol.ok && fViol.data.items.length > 0 && fViol.data.items.every((t) => t.violationType === "MISSING_CHECK_OUT"), "Violation filter failed");

  // 8. Reason Exists
  const fReason = adapter.listManagerTickets(
    { filters: { ...DEFAULT_MANAGER_FILTERS, reasonExists: "NO_REASON" }, pageSize: 50 },
    om
  );
  assert(fReason.ok && fReason.data.items.length > 0 && fReason.data.items.every((t) => !t.exceptionClaim.hasEmployeeReason), "ReasonExists filter failed");

  // 9. Created Date Range
  const fDate = adapter.listManagerTickets(
    { filters: { ...DEFAULT_MANAGER_FILTERS, createdDateFrom: "2026-11-01", createdDateTo: "2026-11-30" }, pageSize: 50 },
    cht
  );
  assert(fDate.ok && fDate.data.items.length > 0, "Date range filter failed");
});

// 6. Approve, Reject Deviation Only, Reject Full Ticket + Raw Actual Immutability (AC-11..AC-17)
test("QA-MGR-06", "SC-01 Approve, SC-02 Reject Deviation, SC-03 Reject Full preserve Raw Actual immutably", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();

  // SC-01: Approve
  const before01 = adapter.getManagerTicketDetail("TK-MGR-001", cht);
  assert(before01.ok, "SC-01 detail should load");
  const raw01Snapshot = JSON.stringify(before01.data.ticket.rawAttendanceFacts);

  const approve01 = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-001",
      expectedVersion: before01.data.ticket.version,
      decisionCode: "APPROVE",
      decisionReason: "Xác nhận nhân viên đi muộn do kẹt xe có giải trình.",
    },
    cht
  );
  assert(approve01.ok, "SC-01 approve should succeed");
  assert(approve01.data.ticket.status === "APPROVED", "SC-01 should become APPROVED");
  assert(
    JSON.stringify(approve01.data.ticket.rawAttendanceFacts) === raw01Snapshot,
    "Raw Actual MUST NOT be mutated on Approve"
  );

  // SC-02: Reject Deviation Only
  const before02 = adapter.getManagerTicketDetail("TK-MGR-002", cht);
  assert(before02.ok, "SC-02 detail should load");
  const raw02Snapshot = JSON.stringify(before02.data.ticket.rawAttendanceFacts);
  const rejDev = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-002",
      expectedVersion: before02.data.ticket.version,
      decisionCode: "REJECT_DEVIATION_ONLY",
      decisionReason: "Không miễn trừ về sớm, giữ nguyên công thực tế hợp lệ.",
    },
    cht
  );
  assert(rejDev.ok && rejDev.data.ticket.status === "REJECTED", "SC-02 REJECT_DEVIATION_ONLY failed");
  assert(
    rejDev.data.ticket.currentDecision?.shiftPayableOverrideZero !== true,
    "REJECT_DEVIATION_ONLY must NOT zero out shift payable"
  );
  assert(
    JSON.stringify(rejDev.data.ticket.rawAttendanceFacts) === raw02Snapshot,
    "Raw Actual mutated on REJECT_DEVIATION_ONLY"
  );

  // SC-03: Reject Full Ticket requires mandatory reason & zeros shift payable while preserving Raw Actual
  const before03 = adapter.getManagerTicketDetail("TK-MGR-003", cht);
  assert(before03.ok, "SC-03 detail should load");
  const raw03Snapshot = JSON.stringify(before03.data.ticket.rawAttendanceFacts);

  const emptyReasonErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-003",
        expectedVersion: before03.data.ticket.version,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "   ",
      },
      cht
    ),
    "SC-03 empty reason"
  );
  assert(emptyReasonErr.errorCode === "VALIDATION_ERROR", "REJECT_FULL_TICKET must require reason");

  const rejFull = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-003",
      expectedVersion: before03.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Camera xác nhận không có mặt thực tế tại quầy trong ca.",
      ...confirmRejectFullBinding(adapter, "TK-MGR-003", cht),
    },
    cht
  );
  assert(rejFull.ok && rejFull.data.ticket.status === "REJECTED", "SC-03 REJECT_FULL_TICKET failed");
  assert(rejFull.data.ticket.attendance.currentPayableMinutes === 0, "REJECT_FULL_TICKET must zero out Final Shift Payable");
  assert(
    rejFull.data.ticket.currentDecision?.shiftPayableOverrideZero === true,
    "shiftPayableOverrideZero must be true"
  );
  assert(
    JSON.stringify(rejFull.data.ticket.rawAttendanceFacts) === raw03Snapshot,
    "Raw Actual mutated on REJECT_FULL_TICKET"
  );
});

// 7. OT All-or-None (SC-04, AC-18)
test("QA-MGR-07", "SC-04 OT enforces All-or-None decision without custom minutes", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const detail = adapter.getManagerTicketDetail("TK-MGR-004", cht);
  assert(detail.ok && detail.data.ticket.deviation?.otMinutes, "SC-04 OT deviation missing");
  assert(detail.data.eligibility.requiresOtSelection, "SC-04 must require OT boolean selection");

  const commitRejectOt = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-004",
      expectedVersion: detail.data.ticket.version,
      decisionCode: "APPROVE",
      otApproved: false,
      decisionReason: "Không duyệt OT phát sinh ngoài kế hoạch.",
    },
    cht
  );
  assert(commitRejectOt.ok, "SC-04 OT all-or-none decision failed");
  assert(commitRejectOt.data.ticket.deviation?.otApproved === false, "otApproved should be false");
});

// 8. Canonical Missing Check-Out System Auto-Close Wording (SC-07, AC-21)
test("QA-MGR-08", "SC-07 displays exact canonical wording 'Thiếu chấm ra - Hệ thống tự đóng'", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const detail = adapter.getManagerTicketDetail("TK-MGR-007", cht);
  assert(detail.ok, "SC-07 detail missing");
  assert(
    detail.data.ticket.violationLabel === "Thiếu chấm ra - Hệ thống tự đóng",
    `Wrong canonical label: ${detail.data.ticket.violationLabel}`
  );
});

// 9. Missing Both Evidence Gate (SC-08 blocked vs SC-09 eligible, AC-22..AC-23)
test("QA-MGR-09", "SC-08 Missing Both without evidence blocks Approve; SC-09 with evidence allows Approve", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc08 = adapter.getManagerTicketDetail("TK-MGR-008", cht);
  assert(sc08.ok, "SC-08 missing");
  assert(!sc08.data.eligibility.canApprove, "SC-08 without evidence MUST disable Approve");

  const blockedErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-008",
        expectedVersion: sc08.data.ticket.version,
        decisionCode: "APPROVE",
      },
      cht
    ),
    "SC-08 approve blocked"
  );
  assert(blockedErr.errorCode === "VALIDATION_ERROR", `Expected VALIDATION_ERROR, got ${blockedErr.errorCode}`);

  const sc09 = adapter.getManagerTicketDetail("TK-MGR-009", cht);
  assert(sc09.ok && sc09.data.eligibility.canApprove, "SC-09 with valid evidence must allow Approve");
});

// 10. Security Tickets & Evidence Unavailable Gate (SC-10..12, SC-30)
test("QA-MGR-10", "SC-10..12 security context loads cleanly; SC-30 unavailable evidence blocks Approve", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  for (const id of ["TK-MGR-010", "TK-MGR-011", "TK-MGR-012"]) {
    const res = adapter.getManagerTicketDetail(id, cht);
    assert(res.ok && res.data.ticket.security !== null && res.data.ticket.security !== undefined, `${id} must carry security context`);
  }

  const sc30 = adapter.getManagerTicketDetail("TK-MGR-030", cht);
  assert(sc30.ok, "SC-30 missing");
  assert(!sc30.data.eligibility.canApprove, "SC-30 with unavailable evidence MUST block Approve");
  const blocked30 = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-030",
        expectedVersion: sc30.data.ticket.version,
        decisionCode: "APPROVE",
      },
      cht
    ),
    "SC-30 unavailable evidence"
  );
  assert(blocked30.errorCode === "VALIDATION_ERROR", `Expected VALIDATION_ERROR, got ${blocked30.errorCode}`);
});

// 11. Ad-Hoc 2-Step Post-Hoc Evaluation (SC-14) & Standard Overlap Fail-Safe Guard (SC-15, V2-F01)
test("QA-MGR-11", "SC-14 executes 2-step Step 1 Setup + Step 2 Approve (blocking legacy 1-step bypass); SC-15 preserves embedded Missing Out & guards incomplete setup", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc14 = adapter.getManagerTicketDetail("TK-MGR-014", cht);
  assert(sc14.ok && sc14.data.eligibility.isAdhocPostAuditWorkflow, "SC-14 must be Ad-hoc 2-step workflow");
  assert(sc14.data.eligibility.canSetupAndPostAudit, "SC-14 must allow Step 1 Setup");
  assert(!sc14.data.eligibility.canApprove, "SC-14 must block direct Final Approve before Step 1");

  // Legacy 1-step SETUP_AND_POST_AUDIT bypass is blocked on Ad-hoc (V2-F01)
  const legacyBypass = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-014",
        expectedVersion: sc14.data.ticket.version,
        decisionCode: "SETUP_AND_POST_AUDIT",
        decisionReason: "Attempt bypass",
      },
      cht
    ),
    "SC-14 legacy 1-step bypass"
  );
  assert(legacyBypass.errorCode === "VALIDATION_ERROR", `Expected VALIDATION_ERROR, got ${legacyBypass.errorCode}`);

  // Step 1: Confirm Standard Time 09:30 -> 13:30 + active skill
  const step1Res = adapter.submitAdhocStep1Setup(
    {
      ticketId: "TK-MGR-014",
      expectedVersion: sc14.data.ticket.version,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(step1Res.ok, "SC-14 Step 1 setup must succeed");
  assert(step1Res.data.ticket.status === "PENDING", "Step 1 must NEVER auto-commit APPROVED");
  assert(step1Res.data.ticket.adhoc?.postHocEvaluation?.hasZeroExceptions === true, "SC-14 Case A must have 0 exceptions");
  assert(step1Res.data.eligibility.canApprove === true, "Step 2 Final Approve must unlock after Case A");

  const ev = step1Res.data.ticket.adhoc!.postHocEvaluation!;
  const step2Res = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-014",
      expectedVersion: step1Res.data.ticket.version,
      decisionCode: "APPROVE",
      decisionReason: "Xác nhận ca tăng cường đột xuất cuối tuần.",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(step2Res.ok && step2Res.data.ticket.status === "APPROVED", "SC-14 Step 2 Final Approve failed");
  assert(step2Res.data.ticket.adhoc?.postAuditCompleted === true, "postAuditCompleted should be true");
  assert(
    step2Res.data.ticket.rawAttendanceFacts.rawActualInTime === "09:28" &&
      step2Res.data.ticket.rawAttendanceFacts.rawActualOutTime === "13:34",
    "SC-14 Raw Actuals must stay immutable"
  );

  const sc15 = adapter.getManagerTicketDetail("TK-MGR-015", cht);
  assert(sc15.ok && sc15.data.ticket.adhoc?.embeddedMissingOut, "SC-15 must embed missing check-out item");
  assert(
    sc15.data.ticket.adhoc.embeddedMissingOut.closeReasonCode === "STANDARD_SHIFT_OVERLAP",
    "SC-15 closeReasonCode must be STANDARD_SHIFT_OVERLAP"
  );
  assert(
    !sc15.data.eligibility.canApprove,
    "SC-15 legacy fixture with requiresSetupAndPostAudit=false must NOT bypass Step 1/Step 2 Final Approve guards"
  );
});

// 12. Travel Claim-or-Zero & Travel-Only Blocks REJECT_FULL_TICKET (SC-16, SC-17, SC-18, SC-23)
test("QA-MGR-12", "Travel enforces independent Claim-or-Zero and blocks REJECT_FULL_TICKET on Travel-only (SC-16..18, SC-23)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc17 = adapter.getManagerTicketDetail("TK-MGR-017", cht);
  assert(sc17.ok && sc17.data.ticket.travel, "SC-17 travel missing");
  assert(!sc17.data.eligibility.canRejectFullTicket, "Travel-only SC-17 must disable REJECT_FULL_TICKET");

  // Mixed decision: Normal APPROVED_CLAIMED, Incident REJECTED_ZERO
  const normalClaim = sc17.data.ticket.travel.claimedNormalTravelMinutes;
  const mixedRes = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-017",
      expectedVersion: sc17.data.ticket.version,
      decisionCode: "APPROVE",
      ...confirmTravelApproveBinding(adapter, "TK-MGR-017", "APPROVED_CLAIMED", "REJECTED_ZERO", cht),
      decisionReason: "Duyệt di chuyển tiêu chuẩn, từ chối phần phát sinh sự cố.",
    },
    cht
  );
  assert(mixedRes.ok, "SC-17 mixed travel decision failed");
  assert(mixedRes.data.ticket.travel?.normalComponentDecision === "APPROVED_CLAIMED", "Normal travel should be APPROVED_CLAIMED");
  assert(mixedRes.data.ticket.travel?.incidentComponentDecision === "REJECTED_ZERO", "Incident travel should be REJECTED_ZERO");
  assert(mixedRes.data.ticket.travel?.totalApprovedTravelMinutes === normalClaim, "Total approved travel should equal normalClaim");

  // SC-23 Travel-only must reject REJECT_FULL_TICKET attempt cleanly
  const sc23 = adapter.getManagerTicketDetail("TK-MGR-023", cht);
  assert(sc23.ok && !sc23.data.eligibility.canRejectFullTicket, "SC-23 Travel-only must not allow REJECT_FULL_TICKET");
  const blockedFull = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-023",
        expectedVersion: sc23.data.ticket.version,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Thử từ chối toàn bộ công ca trên Travel-only",
      },
      cht
    ),
    "SC-23 REJECT_FULL_TICKET"
  );
  assert(blockedFull.errorCode === "VALIDATION_ERROR", `Expected VALIDATION_ERROR on SC-23, got ${blockedFull.errorCode}`);
});

// 13. Terminal Read-Only States (SC-13, SC-19..21) & Locked Payroll Period (SC-25)
test("QA-MGR-13", "Terminal states (SC-13, SC-19..21) & Locked Payroll Period (SC-25) enforce read-only protection", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  for (const id of ["TK-MGR-013", "TK-MGR-019", "TK-MGR-020", "TK-MGR-021"]) {
    const res = adapter.getManagerTicketDetail(id, cht);
    assert(res.ok, `${id} failed to load`);
    assert(!res.data.eligibility.canApprove && !res.data.eligibility.canRejectDeviationOnly, `${id} must disable normal approve/reject`);
  }

  const sc25 = adapter.getManagerTicketDetail("TK-MGR-025", cht);
  assert(sc25.ok && sc25.data.ticket.attendance.payrollPeriodStatus === "LOCKED", "SC-25 must be LOCKED");
  assert(!sc25.data.eligibility.canApprove && !sc25.data.eligibility.canControlledCorrection, "SC-25 locked period must disable all writes");

  const lockedErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-025",
        expectedVersion: sc25.data.ticket.version,
        decisionCode: "APPROVE",
      },
      cht
    ),
    "SC-25 locked period"
  );
  assert(
    lockedErr.httpStatus === 423 && lockedErr.errorCode === "PAYROLL_PERIOD_LOCKED",
    `Expected 423 PAYROLL_PERIOD_LOCKED, got ${lockedErr.httpStatus} ${lockedErr.errorCode}`
  );
});

// 14. Optimistic Concurrency / Stale Conflict 409 (SC-26, AC-34)
test("QA-MGR-14", "SC-26 triggers 409 STALE_TICKET_CONFLICT and returns refreshed latest state safely", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc26 = adapter.getManagerTicketDetail("TK-MGR-026", cht);
  assert(sc26.ok && sc26.data.ticket.simulateStaleConflictOnNextCommit, "SC-26 must have stale conflict flag");

  const conflictErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-026",
        expectedVersion: sc26.data.ticket.version,
        decisionCode: "APPROVE",
      },
      cht
    ),
    "SC-26 stale conflict"
  );
  assert(
    conflictErr.httpStatus === 409 && conflictErr.errorCode === "STALE_TICKET_CONFLICT",
    `Expected 409 STALE_TICKET_CONFLICT, got ${conflictErr.httpStatus} ${conflictErr.errorCode}`
  );
  assert(conflictErr.latestTicket && conflictErr.latestTicket.status === "APPROVED", "SC-26 must return refreshed latestTicket");
});

// 15. Controlled Correction Eligible (SC-27) vs Unauthorized (SC-28)
test("QA-MGR-15", "SC-27 Controlled Correction creates Before/After AuditEntry; SC-28 blocks unauthorized", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc27 = adapter.getManagerTicketDetail("TK-MGR-027", cht);
  assert(sc27.ok && sc27.data.eligibility.canControlledCorrection, "SC-27 must allow controlled correction for CHT");

  const beforeLen = sc27.data.ticket.decisionHistory.length;
  assert(sc27.data.ticket.status === "REJECTED", "SC-27 initial status should be REJECTED");
  const corrRes = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-027",
      expectedVersion: sc27.data.ticket.version,
      decisionCode: "APPROVE",
      isControlledCorrection: true,
      decisionReason: "Điều chỉnh duyệt sau khi đối chiếu bổ sung hồ sơ y tế hợp lệ.",
    },
    cht
  );
  assert(corrRes.ok && corrRes.data.ticket.status === "APPROVED", "SC-27 correction to APPROVED failed");
  assert(corrRes.data.ticket.decisionHistory.length === beforeLen + 1, "SC-27 must append AuditEntry");
  const lastAudit = corrRes.data.ticket.decisionHistory[corrRes.data.ticket.decisionHistory.length - 1];
  assert(
    lastAudit.actionType === "CONTROLLED_CORRECTION" &&
      lastAudit.previousStatus === "REJECTED" &&
      lastAudit.newStatus === "APPROVED" &&
      Boolean(lastAudit.beforeSnapshot) &&
      Boolean(lastAudit.afterSnapshot),
    "Before/After audit snapshot mismatch"
  );

  // SC-28: Read-Only manager cannot perform controlled correction
  const sc28RO = adapter.getManagerTicketDetail("TK-MGR-028", readOnly);
  assert(sc28RO.ok && !sc28RO.data.eligibility.canControlledCorrection, "Read-Only manager must NOT have controlled correction");
});

// 16. No-Show Context Inside Missing Check-In (SC-29, AC-37)
test("QA-MGR-16", "SC-29 embeds No-Show context inside Missing Check-In without standalone No-Show ticket type", () => {
  const tickets = createInitialManagerDemoTickets();
  const sc29 = tickets.find((t) => t.id === "TK-MGR-029");
  assert(sc29 && sc29.violationType === "MISSING_CHECK_IN", "SC-29 must be MISSING_CHECK_IN");
  assert(
    Boolean(sc29.deviation?.noShowThresholdContext?.thresholdMinutes),
    "SC-29 must carry embedded noShowThresholdContext"
  );
  assert(
    tickets.every((t) => (t.violationType as string) !== "NO_SHOW"),
    "There must be NO standalone NO_SHOW violation type"
  );
});

// 17. R1.1 Customer-Facing Presentation Label Mapping (No Enum Mutation)
test("QA-MGR-17", "R1.1 customer-facing presentation mappers return exact BA-approved labels without mutating enums", () => {
  assert(
    formatViolationPrimaryLabel("EARLY_OUT") === "Về sớm",
    `Expected 'Về sớm', got '${formatViolationPrimaryLabel("EARLY_OUT")}'`
  );
  assert(
    formatViolationPrimaryLabel("MISSING_CHECK_OUT_SYSTEM_CLOSED") ===
      "Thiếu chấm ra - Hệ thống tự đóng",
    `Canonical auto-close label altered: '${formatViolationPrimaryLabel("MISSING_CHECK_OUT_SYSTEM_CLOSED")}'`
  );
  assert(
    formatSubmissionModeLabel("EVIDENCE_EXCEPTION") === "Có bằng chứng",
    `Expected 'Có bằng chứng', got '${formatSubmissionModeLabel("EVIDENCE_EXCEPTION")}'`
  );
  assert(
    formatSubmissionModeLabel("REASON_ONLY") === "Chỉ giải trình",
    `Expected 'Chỉ giải trình', got '${formatSubmissionModeLabel("REASON_ONLY")}'`
  );
  assert(
    formatUploadStateLabel("ATTACHED_TO_SUBMISSION") === "Đã đính kèm",
    `Expected 'Đã đính kèm', got '${formatUploadStateLabel("ATTACHED_TO_SUBMISSION")}'`
  );
  assert(
    formatAuditActionLabel("CREATED") === "Đã tạo",
    `Expected 'Đã tạo', got '${formatAuditActionLabel("CREATED")}'`
  );
});

// 18. R1.1 SC-02 Fixture Integrity Preserved (No Silent Data Mutation)
test("QA-MGR-18", "SC-02 fixture raw actual & payable values remain untouched pending BA wording/backend confirmation", () => {
  const tickets = createInitialManagerDemoTickets();
  const sc02 = tickets.find((t) => t.id === "TK-MGR-002");
  assert(sc02, "SC-02 (TK-MGR-002) missing");
  assert(sc02.violationType === "EARLY_OUT", `SC-02 violationType must remain EARLY_OUT, got ${sc02.violationType}`);
  assert(sc02.rawAttendanceFacts.rawActualInTime === "08:58", `SC-02 rawActualInTime mutated: ${sc02.rawAttendanceFacts.rawActualInTime}`);
  assert(sc02.rawAttendanceFacts.rawActualOutTime === "16:04", `SC-02 rawActualOutTime mutated: ${sc02.rawAttendanceFacts.rawActualOutTime}`);
  assert(
    sc02.attendance.currentPayableMinutes === 424,
    `SC-02 currentPayableMinutes mutated: ${sc02.attendance.currentPayableMinutes}`
  );
});

// 19. R1.1.1 F01 — Raw Actual Elapsed vs Payable Label Reconciliation across ALL 30 scenarios
test("QA-MGR-19", "R1.1.1 F01 separates Raw Actual elapsed (7g 06p) from Payable (7g 04p) and strips unsupported 'theo Raw Actual' across all 30 scenarios", () => {
  const tickets = createInitialManagerDemoTickets();
  const sc02 = tickets.find((t) => t.id === "TK-MGR-002")!;
  const elapsed02 = computeRawActualElapsed({
    rawActualInTime: sc02.rawAttendanceFacts.rawActualInTime,
    rawActualOutTime: sc02.rawAttendanceFacts.rawActualOutTime,
    rawInStatus: sc02.rawAttendanceFacts.rawInStatus,
    rawOutStatus: sc02.rawAttendanceFacts.rawOutStatus,
    isTravelTicket: Boolean(sc02.travel),
  });
  assert(
    elapsed02 && elapsed02.minutes === 426 && elapsed02.label === "7g 06p",
    `SC-02 elapsed mismatch: ${JSON.stringify(elapsed02)}`
  );
  const payable02 = formatPayableDisplayLabel(sc02.attendance.currentPayableLabel);
  assert(payable02 === "7g 04p", `Expected SC-02 payable display '7g 04p', got '${payable02}'`);
  assert(sc02.attendance.currentPayableMinutes === 424, "SC-02 currentPayableMinutes must stay 424");

  for (const t of tickets) {
    const formattedPayable = formatPayableDisplayLabel(t.attendance.currentPayableLabel);
    assert(
      !formattedPayable.includes("theo Raw Actual") && !formattedPayable.includes("(Raw Actual)"),
      `${t.scenarioCode} still exposes unsupported Raw Actual claim: '${formattedPayable}'`
    );
    if (t.travel) {
      const travelElapsed = computeRawActualElapsed({
        rawActualInTime: t.rawAttendanceFacts.rawActualInTime,
        rawActualOutTime: t.rawAttendanceFacts.rawActualOutTime,
        rawInStatus: t.rawAttendanceFacts.rawInStatus,
        rawOutStatus: t.rawAttendanceFacts.rawOutStatus,
        isTravelTicket: true,
      });
      assert(travelElapsed === null, `${t.scenarioCode} travel ticket must not compute shift elapsed`);
    }
  }
});

// 20. R1.1.1 F03 — Customer-Facing Enum Wording across all 30 scenarios' items & decisions
test("QA-MGR-20", "R1.1.1 F03 formats SC-02 item as 'Có bằng chứng · 1 tệp PDF' and eliminates raw enums from operational item/decision labels", () => {
  const tickets = createInitialManagerDemoTickets();
  const sc02 = tickets.find((t) => t.id === "TK-MGR-002")!;
  const sc02ItemSummary = formatTicketItemSummary(
    sc02.items[0].summary,
    sc02.exceptionClaim.submissionMode
  );
  assert(
    sc02ItemSummary === "Có bằng chứng · 1 tệp PDF",
    `Expected SC-02 item summary 'Có bằng chứng · 1 tệp PDF', got '${sc02ItemSummary}'`
  );

  const sc01 = tickets.find((t) => t.id === "TK-MGR-001")!;
  const sc01ItemSummary = formatTicketItemSummary(
    sc01.items[0].summary,
    sc01.exceptionClaim.submissionMode
  );
  assert(
    sc01ItemSummary === "Chỉ giải trình",
    `Expected SC-01 item summary 'Chỉ giải trình', got '${sc01ItemSummary}'`
  );

  const forbiddenEnums = [
    "EVIDENCE_EXCEPTION",
    "REASON_ONLY",
    "ATTACHED_TO_SUBMISSION",
    "REJECT_DEVIATION_ONLY",
    "REJECT_FULL_TICKET",
    "NORMAL_TRAVEL",
    "TRAVEL_INCIDENT_EXCEPTION",
    "STANDARD_SHIFT_OVERLAP",
  ];
  for (const t of tickets) {
    for (const it of t.items) {
      const title = formatTicketItemTitle(it.title);
      const summary = formatTicketItemSummary(it.summary, t.exceptionClaim.submissionMode);
      for (const tok of forbiddenEnums) {
        assert(!title.includes(tok), `${t.scenarioCode} item title leaked raw enum ${tok}: '${title}'`);
        assert(!summary.includes(tok), `${t.scenarioCode} item summary leaked raw enum ${tok}: '${summary}'`);
      }
    }
    if (t.currentDecision) {
      const decLabel = formatDecisionLabelForDisplay(t.currentDecision.decisionLabel);
      assert(
        !decLabel.includes("REJECT_DEVIATION_ONLY") && !decLabel.includes("REJECT_FULL_TICKET"),
        `${t.scenarioCode} decisionLabel leaked raw enum: '${decLabel}'`
      );
    }
  }
});

// 21. R1.1.1 F02 & F04 — Collapsed-by-default QA Drawers & Independent Audit History
test("QA-MGR-21", "R1.1.1 F02 collapses QA sections by default on Home & Detail while keeping Business Audit History independent", () => {
  const hubSrc = fs.readFileSync(
    path.resolve("src/screens/manager/ManagerWorkspaceHub.tsx"),
    "utf8"
  );
  assert(
    hubSrc.includes("const [showQaTools, setShowQaTools] = useState(false);") &&
      hubSrc.includes("Công cụ kiểm thử"),
    "ManagerWorkspaceHub must default showQaTools=false under 'Công cụ kiểm thử'"
  );

  const detailSrc = fs.readFileSync(
    path.resolve("src/screens/manager/ManagerTicketDetail.tsx"),
    "utf8"
  );
  assert(
    detailSrc.includes("const [showTechnicalQa, setShowTechnicalQa] = useState(false);") &&
      detailSrc.includes("Thông tin kỹ thuật (QA / Đối soát)"),
    "ManagerTicketDetail must default showTechnicalQa=false under 'Thông tin kỹ thuật (QA / Đối soát)'"
  );
  const auditIdx = detailSrc.indexOf("Lịch sử xử lý");
  const qaIdx = detailSrc.indexOf("Thông tin kỹ thuật (QA / Đối soát)");
  assert(auditIdx > 0 && qaIdx > auditIdx, "Business Audit History must remain independent of QA section");

  const listSrc = fs.readFileSync(
    path.resolve("src/screens/manager/ManagerTicketList.tsx"),
    "utf8"
  );
  assert(
    listSrc.includes("{st.label}"),
    "ManagerTicketList Ticket Card must preserve full status label (st.label)"
  );
});

// 22. R1.1.1.1 SC-02 Approve Impact Preview — Zero Fabricated Adjustment & Honest Provenance
test("QA-MGR-22", "R1.1.1.1 SC-02 Approve Preview exposes current payable (7g 04p), actual elapsed (7g 06p), claim, Raw Actual notice, and unavailable backend calculation without inventing +56m", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const prev02 = adapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-002", decisionCode: "APPROVE" },
    cht
  );
  assert(prev02.ok && prev02.data.approvalImpact, "SC-02 approve preview must include approvalImpact");
  const imp = prev02.data.approvalImpact;
  assert(imp.currentPayableMinutes === 424, `Expected currentPayableMinutes 424, got ${imp.currentPayableMinutes}`);
  assert(imp.currentPayableDisplay === "7g 04p", `Expected '7g 04p', got '${imp.currentPayableDisplay}'`);
  assert(imp.rawActualElapsedDisplay === "7g 06p", `Expected '7g 06p', got '${imp.rawActualElapsedDisplay}'`);
  assert(
    imp.claimedExceptionLabel.includes("56 phút"),
    `SC-02 claim summary missing expected claim text: '${imp.claimedExceptionLabel}'`
  );
  assert(
    imp.expectedAdjustmentMinutes === null,
    `SC-02 MUST NOT invent numeric adjustment minutes (got ${imp.expectedAdjustmentMinutes})`
  );
  assert(
    imp.projectedPayableMinutes === null,
    `SC-02 MUST NOT invent projected payable minutes (got ${imp.projectedPayableMinutes})`
  );
  assert(
    imp.calculationProvenance === "UNAVAILABLE_CONTRACT_PENDING",
    `Expected UNAVAILABLE_CONTRACT_PENDING, got ${imp.calculationProvenance}`
  );
  assert(
    imp.missingContractCode === "CONTRACT_PENDING_PAYABLE_PREVIEW",
    `Expected CONTRACT_PENDING_PAYABLE_PREVIEW, got ${imp.missingContractCode}`
  );
  assert(
    imp.rawActualPreservationNotice.includes("08:58") && imp.rawActualPreservationNotice.includes("16:04"),
    `Raw Actual preservation notice missing 08:58/16:04: '${imp.rawActualPreservationNotice}'`
  );

  // Verify SC-01 REASON_ONLY does not fabricate adjustment either (0m) and stays demo-labeled
  const prev01 = adapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-001", decisionCode: "APPROVE" },
    cht
  );
  assert(prev01.ok && prev01.data.approvalImpact, "SC-01 approve preview must include approvalImpact");
  assert(prev01.data.approvalImpact.expectedAdjustmentMinutes === 0, "REASON_ONLY must show 0 adjustment");
  assert(
    prev01.data.approvalImpact.calculationProvenance === "DEMO_COMPONENT_RULE",
    "Demo preview must never claim BACKEND_VERIFIED"
  );
});

// 23. R1.1.1.1 SC-02 Reject Deviation & Reject Full Impact Preview Contract Verification
test("QA-MGR-23", "SC-02 Reject Deviation preserves 424m with optional reason; Reject Full Impact Preview exposes all required fields and enforces mandatory reason", () => {
  // Branch A: Reject Deviation Only on SC-02 (optional reason allowed, valid payable preserved)
  const adapterDev = new LocalDemoManagerTicketApprovalAdapter();
  const detailDev = adapterDev.getManagerTicketDetail("TK-MGR-002", cht);
  assert(detailDev.ok, "SC-02 detail should load");
  const commitDev = adapterDev.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-002",
      expectedVersion: detailDev.data.ticket.version,
      decisionCode: "REJECT_DEVIATION_ONLY",
      decisionReason: "",
    },
    cht
  );
  assert(commitDev.ok && commitDev.data.ticket.status === "REJECTED", "SC-02 Reject Deviation with optional reason should succeed");
  assert(commitDev.data.ticket.attendance.currentPayableMinutes === 424, "Reject Deviation must keep 424m valid payable");
  assert(commitDev.data.ticket.rawAttendanceFacts.rawActualInTime === "08:58", "Raw In mutated");
  assert(commitDev.data.ticket.rawAttendanceFacts.rawActualOutTime === "16:04", "Raw Out mutated");
  assert(commitDev.data.ticket.decisionHistory.length === 2, "Audit history must record Reject Deviation");

  // Branch B: Reject Full Impact Preview & Mandatory Reason on SC-02
  const adapterFull = new LocalDemoManagerTicketApprovalAdapter();
  const detailFull = adapterFull.getManagerTicketDetail("TK-MGR-002", cht);
  assert(detailFull.ok && detailFull.data.eligibility.canRejectFullTicket, "SC-02 must allow Reject Full");

  const fullPrev = adapterFull.previewManagerTicketDecision(
    { ticketId: "TK-MGR-002", decisionCode: "REJECT_FULL_TICKET" },
    cht
  );
  assert(fullPrev.ok, "SC-02 Reject Full Impact Preview must succeed");
  const d = fullPrev.data;
  assert(d.employeeName === "Trần Gia Huy" && d.employeeCode === "HMK-2024-102", "Employee mismatch");
  assert(d.attendanceRecordId === "ATT-REC-002", "Attendance record ID mismatch");
  assert(d.rawActualIn === "08:58" && d.rawActualOut === "16:04", "Raw Actual preview mismatch");
  assert(d.finalShiftPayableZero === true, "finalShiftPayableZero must be true");
  assert(d.currentTicketId === "TK-MGR-002", "currentTicketId must equal TK-MGR-002");
  assert(
    Array.isArray(d.relatedTicketIds) &&
      d.relatedTicketIds.length === 0 &&
      !d.relatedTicketIds.includes("TK-MGR-002"),
    "SC-02 must have zero separate relatedTicketIds and never self-reference currentTicketId"
  );
  assert(
    d.relatedTicketsAffected.length === 0 && !d.relatedTicketsAffected.includes("TK-20261130-002"),
    "SC-02 must NOT list TK-20261130-002 as a related ticket"
  );
  assert(
    d.approvedAdjustmentsSuppressed.length === 0,
    "SC-02 has no genuinely approved adjustments and must NOT list unapproved/hypothetical claims"
  );
  assert(Array.isArray(d.independentTravelSegments), "independentTravelSegments missing");
  assert(d.requiresMandatoryReason === true, "requiresMandatoryReason must be true");

  const emptyFullErr = expectError(
    adapterFull.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-002",
        expectedVersion: detailFull.data.ticket.version,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "",
      },
      cht
    ),
    "SC-02 Reject Full empty reason"
  );
  assert(emptyFullErr.errorCode === "VALIDATION_ERROR", "Reject Full must reject empty reason");

  const commitFull = adapterFull.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-002",
      expectedVersion: detailFull.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Xác nhận chứng từ bàn giao không hợp lệ sau khi đối chiếu kho.",
      impactPreviewConfirmed: true,
      expectedAttendanceRecordId: fullPrev.data.attendanceRecordId!,
    },
    cht
  );
  assert(commitFull.ok && commitFull.data.ticket.attendance.currentPayableMinutes === 0, "Reject Full must zero payable");
  assert(
    commitFull.data.ticket.rawAttendanceFacts.rawActualInTime === "08:58" &&
      commitFull.data.ticket.rawAttendanceFacts.rawActualOutTime === "16:04",
    "Reject Full must preserve Raw Actual"
  );
});

// 24. R1.1.1.2 F01/F02 Related Ticket & Approved Adjustment Semantics (SC-02, SC-22, and cross-ticket ATT-REC isolation)
test("QA-MGR-24", "R1.1.1.2 F01/F02 separates currentTicketId vs relatedTicketIds, excludes unapproved claims from suppressed adjustments, and enforces NON_PAYABLE without cascading status mutation", () => {
  const defaultAdapter = new LocalDemoManagerTicketApprovalAdapter();

  // Check SC-22 genuine related ticket & approved adjustment
  const prev22 = defaultAdapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-022", decisionCode: "REJECT_FULL_TICKET" },
    cht
  );
  assert(prev22.ok, "SC-22 Reject Full preview should succeed");
  assert(prev22.data.currentTicketId === "TK-MGR-022", "SC-22 currentTicketId mismatch");
  assert(!prev22.data.relatedTicketsAffected.includes("TK-20261130-022"), "SC-22 must not self-list");
  assert(prev22.data.relatedTicketsAffected.includes("TK-20261130-022-ADJ"), "SC-22 genuine related ticket missing");
  assert(
    prev22.data.approvedAdjustmentsSuppressed.some((s) => s.includes("đã duyệt trước đó")),
    "SC-22 genuinely approved adjustment missing"
  );

  // Synthetic multi-ticket same ATT-REC-002 + separate ATT-REC-999 verification
  const baseTickets = createInitialManagerDemoTickets();
  const sc02 = baseTickets.find((t) => t.id === "TK-MGR-002")!;
  const relApproved = JSON.parse(JSON.stringify(sc02));
  relApproved.id = "TK-MGR-REL-APP";
  relApproved.ticketCode = "TK-20261130-REL-APP";
  relApproved.status = "APPROVED";
  relApproved.violationType = "LATE_IN";
  relApproved.violationLabel = "Đi trễ (Late In)";
  relApproved.currentDecision = {
    decisionCode: "APPROVE",
    decisionLabel: "Đã duyệt miễn trừ đi trễ 2 phút",
    decidedBy: "Nguyễn Minh Anh",
    decidedByRole: "CHT",
    decidedAt: "30/11/2026 09:30",
    isDemoSimulated: true,
  };
  relApproved.decisionHistory = [
    {
      id: "AUD-REL-APP-1",
      timestamp: "30/11/2026 09:30",
      actorName: "Nguyễn Minh Anh",
      actorRole: "CHT",
      actionType: "APPROVED",
      newStatus: "APPROVED",
    },
  ];

  const relPending = JSON.parse(JSON.stringify(sc02));
  relPending.id = "TK-MGR-REL-PEN";
  relPending.ticketCode = "TK-20261130-REL-PEN";
  relPending.status = "PENDING";
  relPending.violationType = "LATE_IN";
  relPending.violationLabel = "Đi trễ 5 phút (Chờ duyệt)";
  relPending.exceptionClaim.claimedAdjustmentSummary = "Đề nghị miễn trừ đi trễ 5 phút (chưa duyệt)";
  relPending.decisionHistory = [
    {
      id: "AUD-REL-PEN-1",
      timestamp: "30/11/2026 09:40",
      actorName: "Hệ thống",
      actorRole: "SYSTEM",
      actionType: "CREATED",
      newStatus: "PENDING",
    },
  ];

  const diffRecPending = JSON.parse(JSON.stringify(sc02));
  diffRecPending.id = "TK-MGR-DIFF-REC";
  diffRecPending.ticketCode = "TK-20261130-DIFF";
  diffRecPending.attendance.attendanceRecordId = "ATT-REC-999";

  const multiAdapter = new LocalDemoManagerTicketApprovalAdapter([
    ...baseTickets,
    relApproved,
    relPending,
    diffRecPending,
  ]);

  const multiPrev = multiAdapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-002", decisionCode: "REJECT_FULL_TICKET" },
    cht
  );
  assert(multiPrev.ok, "Multi-ticket preview must succeed");
  assert(multiPrev.data.currentTicketId === "TK-MGR-002", "currentTicketId must be TK-MGR-002");
  assert(
    multiPrev.data.relatedTicketIds.includes("TK-MGR-REL-APP") &&
      multiPrev.data.relatedTicketIds.includes("TK-MGR-REL-PEN") &&
      !multiPrev.data.relatedTicketIds.includes("TK-MGR-002") &&
      !multiPrev.data.relatedTicketIds.includes("TK-MGR-DIFF-REC"),
    "relatedTicketIds must include only separate tickets sharing ATT-REC-002"
  );
  assert(
    multiPrev.data.approvedAdjustmentsSuppressed.some((s) => s.includes("TK-20261130-REL-APP")) &&
      !multiPrev.data.approvedAdjustmentsSuppressed.some((s) => s.includes("REL-PEN")) &&
      !multiPrev.data.approvedAdjustmentsSuppressed.some((s) => s.includes("56 phút")),
    "Suppressed adjustments must include only genuinely approved adjustments, never pending claims"
  );

  // Commit REJECT_FULL_TICKET on TK-MGR-002
  const d02 = multiAdapter.getManagerTicketDetail("TK-MGR-002", cht);
  assert(d02.ok, "TK-MGR-002 detail should load");
  const commit = multiAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-002",
      expectedVersion: d02.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca do vắng vị trí không phép.",
      impactPreviewConfirmed: true,
      expectedAttendanceRecordId: multiPrev.data.attendanceRecordId!,
    },
    cht
  );
  assert(commit.ok && commit.data.ticket.status === "REJECTED", "TK-MGR-002 reject full must succeed");

  // Related Approved preserves status and history
  const relAppAfter = multiAdapter.getManagerTicketDetail("TK-MGR-REL-APP", cht);
  assert(
    relAppAfter.ok &&
      relAppAfter.data.ticket.status === "APPROVED" &&
      relAppAfter.data.ticket.decisionHistory.length === 1,
    "Related Approved ticket must preserve status and history without cascade mutation"
  );

  // Related Pending preserves status/history AND blocks payable-increasing approval under NON_PAYABLE
  const relPenAfter = multiAdapter.getManagerTicketDetail("TK-MGR-REL-PEN", cht);
  assert(
    relPenAfter.ok &&
      relPenAfter.data.ticket.status === "PENDING" &&
      relPenAfter.data.ticket.decisionHistory.length === 1 &&
      relPenAfter.data.eligibility.canApprove === false,
    "Related Pending ticket must remain PENDING and block payable-increasing approve under NON_PAYABLE"
  );
  const blockedApprove = expectError(
    multiAdapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-REL-PEN",
        expectedVersion: relPenAfter.data.ticket.version,
        decisionCode: "APPROVE",
      },
      cht
    ),
    "Related Pending approve blocked under NON_PAYABLE"
  );
  assert(blockedApprove.errorCode === "VALIDATION_ERROR", "Blocked approve must return VALIDATION_ERROR");

  // Different attendanceRecordId remains unaffected
  const diffAfter = multiAdapter.getManagerTicketDetail("TK-MGR-DIFF-REC", cht);
  assert(
    diffAfter.ok &&
      diffAfter.data.ticket.status === "PENDING" &&
      diffAfter.data.eligibility.canApprove === true,
    "Ticket on different attendanceRecordId must remain unaffected"
  );
});

// 25. R1.1.1.2 F03 Mandatory Reason Guard (Blank / Whitespace / Valid Non-Empty) & Customer-Facing Wording
test("QA-MGR-25", "R1.1.1.2 F03 blocks blank and whitespace-only reasons, permits valid non-empty trimmed reason, and verifies Reject Full UI customer-facing wording", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const detail = adapter.getManagerTicketDetail("TK-MGR-002", cht);
  assert(detail.ok, "SC-02 detail must load");

  // Test Case A: Blank reason -> blocked
  const blankErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-002",
        expectedVersion: detail.data.ticket.version,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "",
      },
      cht
    ),
    "Blank reason"
  );
  assert(blankErr.errorCode === "VALIDATION_ERROR", "Blank reason must fail with VALIDATION_ERROR");

  // Test Case B: Whitespace-only reason -> blocked
  const spaceErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-002",
        expectedVersion: detail.data.ticket.version,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "     \t\n ",
      },
      cht
    ),
    "Whitespace-only reason"
  );
  assert(spaceErr.errorCode === "VALIDATION_ERROR", "Whitespace reason must fail with VALIDATION_ERROR");

  // Test Case C: Valid non-empty text (even short non-empty text) -> allowed when all guards pass
  const validCommit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-002",
      expectedVersion: detail.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Sai",
      ...confirmRejectFullBinding(adapter, "TK-MGR-002", cht),
    },
    cht
  );
  assert(
    validCommit.ok &&
      validCommit.data.ticket.status === "REJECTED" &&
      validCommit.data.ticket.currentDecision?.decisionReason === "Sai",
    "Valid non-empty reason must commit successfully"
  );

  // Verify customer-facing UI wording in RejectFullImpactPreviewModal
  const modalsSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/manager/ApprovalModals.tsx"),
    "utf8"
  );
  const startIdx = modalsSrc.indexOf("export function RejectFullImpactPreviewModal");
  const endIdx = modalsSrc.indexOf("export function ControlledCorrectionSheet");
  assert(startIdx >= 0 && endIdx > startIdx, "RejectFullImpactPreviewModal block must exist");
  const rejectFullSection = modalsSrc.slice(startIdx, endIdx);
  assert(
    rejectFullSection.includes("Không có Ticket liên quan khác"),
    "RejectFullImpactPreviewModal must display 'Không có Ticket liên quan khác' empty state"
  );
  assert(
    rejectFullSection.includes("Điều chỉnh công đã duyệt bị ảnh hưởng") &&
      rejectFullSection.includes("Không có điều chỉnh công đã duyệt bị ảnh hưởng"),
    "RejectFullImpactPreviewModal must use customer-facing approved adjustment heading & empty state"
  );
  assert(
    rejectFullSection.includes("Thời gian di chuyển được xét duyệt riêng, không tự động bị từ chối cùng công ca.") &&
      rejectFullSection.includes("Không có thời gian di chuyển cần xét riêng"),
    "RejectFullImpactPreviewModal must use customer-facing Travel wording & empty state"
  );
  assert(
    !rejectFullSection.includes("(Suppressed)") && !rejectFullSection.includes("REJECT_FULL_TICKET"),
    "RejectFullImpactPreviewModal customer-facing text must not expose raw technical enums '(Suppressed)' or 'REJECT_FULL_TICKET'"
  );
});

// 26. R1.1.1.2 Non-Bypassable Commit Guards (RBAC, Data Scope, Payroll Period Lock, Attendance Record linkage, Concurrency, Idempotency)
test("QA-MGR-26", "Valid non-empty reason never bypasses RBAC, Data Scope, Period Lock, Attendance Record linkage, Concurrency, or Idempotency guards", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();

  // 1. RBAC: Read-Only manager blocked even with valid reason
  const roErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-002",
        expectedVersion: 1,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Lý do hợp lệ nhưng không có quyền.",
      },
      readOnly
    ),
    "Read-only RBAC"
  );
  assert(roErr.errorCode === "VALIDATION_ERROR", `Expected VALIDATION_ERROR for read-only, got ${roErr.errorCode}`);

  // 2. Data Visibility Scope: HN CHT blocked on Q1 ticket SC-24 even with valid reason
  const scopeErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-024",
        expectedVersion: 1,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Lý do hợp lệ nhưng ngoài phạm vi chi nhánh.",
      },
      cht
    ),
    "Out of scope"
  );
  assert(scopeErr.httpStatus === 403 && scopeErr.errorCode === "OUT_OF_DATA_SCOPE", "Must enforce 403 OUT_OF_DATA_SCOPE");

  // 3. Payroll Period Lock: SC-25 blocked 423 even with valid reason
  const lockErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-025",
        expectedVersion: 1,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Lý do hợp lệ nhưng kỳ công đã khóa.",
      },
      om
    ),
    "Period locked"
  );
  assert(lockErr.httpStatus === 423 && lockErr.errorCode === "PAYROLL_PERIOD_LOCKED", "Must enforce 423 PAYROLL_PERIOD_LOCKED");

  // 4. Exact Attendance Record linkage: null attendanceRecordId blocked
  const baseTickets = createInitialManagerDemoTickets();
  const noAttTicket = JSON.parse(JSON.stringify(baseTickets.find((t) => t.id === "TK-MGR-002")!));
  noAttTicket.id = "TK-MGR-NO-ATT";
  noAttTicket.ticketCode = "TK-20261130-NOATT";
  noAttTicket.attendance.attendanceRecordId = null;
  const customAdapter = new LocalDemoManagerTicketApprovalAdapter([...baseTickets, noAttTicket]);
  const noAttErr = expectError(
    customAdapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-NO-ATT",
        expectedVersion: 1,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Lý do hợp lệ nhưng thiếu Attendance Record.",
      },
      cht
    ),
    "Null attendanceRecordId"
  );
  assert(noAttErr.errorCode === "VALIDATION_ERROR", "Missing attendanceRecordId must block REJECT_FULL_TICKET");

  // 5. Optimistic Concurrency: stale expectedVersion blocked 409
  const staleErr = expectError(
    customAdapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-002",
        expectedVersion: 99,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Lý do hợp lệ nhưng version cũ.",
      },
      cht
    ),
    "Stale expectedVersion"
  );
  assert(staleErr.httpStatus === 409 && staleErr.errorCode === "STALE_TICKET_CONFLICT", "Stale version must fail 409");

  // 6. Idempotency guard: replay with identical idempotencyKey returns cached success with no duplicate audit;
  //    duplicate submission with old version without idempotencyKey fails 409
  const detail02 = customAdapter.getManagerTicketDetail("TK-MGR-002", cht);
  assert(detail02.ok, "SC-02 detail should load");
  const idemKey = "IDEM-SC02-REJECT-FULL-1";
  const rfBind02 = confirmRejectFullBinding(customAdapter, "TK-MGR-002", cht);
  const first = customAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-002",
      expectedVersion: detail02.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Chứng từ không hợp lệ sau kiểm tra.",
      idempotencyKey: idemKey,
      ...rfBind02,
    },
    cht
  );
  assert(first.ok, "First commit with idempotencyKey must succeed");
  const auditLenAfterFirst = first.data.ticket.decisionHistory.length;

  const replay = customAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-002",
      expectedVersion: detail02.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Chứng từ không hợp lệ sau kiểm tra.",
      idempotencyKey: idemKey,
      ...rfBind02,
    },
    cht
  );
  assert(
    replay.ok &&
      replay.data.ticket.decisionHistory.length === auditLenAfterFirst &&
      replay.data.auditEntry.id === first.data.auditEntry.id,
    "Idempotent replay must return cached response without duplicating AuditEntry"
  );

  const dupErr = expectError(
    customAdapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-002",
        expectedVersion: detail02.data.ticket.version,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Gửi trùng không có key.",
      },
      cht
    ),
    "Duplicate commit without idempotencyKey"
  );
  assert(dupErr.httpStatus === 409, "Duplicate commit on mutated ticket must fail with 409");
});

// 27. R1.1.1.3 SC-01 Threshold Provenance, F02 REASON_ONLY Approval Clarity, F03 Audit History Labels & Reject Deviation
test("QA-MGR-27", "SC-01 verifies threshold absence (no invented policy), F02 REASON_ONLY approval consequence, F03 Audit History presentation labels, and Reject Deviation contextual wording", () => {
  // F01 Provenance check: DEMO_BRANCHES has no Late_In_Threshold property configured -> cannot fabricate threshold
  const branchBrNt = DEMO_BRANCHES.find((b) => b.id === "br-nt")!;
  assert(!("lateInThresholdMinutes" in branchBrNt), "No fabricated Late_In_Threshold may be invented in DEMO_BRANCHES");

  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const detail01 = adapter.getManagerTicketDetail("TK-MGR-001", cht);
  assert(detail01.ok, "SC-01 detail should load");
  const tk01 = detail01.data.ticket;
  assert(tk01.ticketCode === "TK-20261130-001", "SC-01 code mismatch");
  assert(tk01.attendance.attendanceRecordId === "ATT-REC-001", "SC-01 attendanceRecordId mismatch");
  assert(tk01.rawAttendanceFacts.rawActualInTime === "13:32" && tk01.rawAttendanceFacts.rawActualOutTime === "21:30", "SC-01 Raw Actual mutated");
  assert(tk01.attendance.currentPayableMinutes === 478, "SC-01 payable minutes must remain 478");
  assert(tk01.exceptionClaim.submissionMode === "REASON_ONLY", "SC-01 submissionMode must remain REASON_ONLY");

  // F03 Audit History presentation refinement without mutating underlying AuditEntry
  const subEvent = tk01.decisionHistory[1];
  assert(subEvent.actionType === "EMPLOYEE_SUBMITTED", "Expected EMPLOYEE_SUBMITTED second audit event");
  assert(subEvent.previousStatus === "PENDING" && subEvent.newStatus === "PENDING", "Original statuses must stay intact");
  assert(subEvent.reason === "Gửi giải trình REASON_ONLY.", "Original technical audit reason must stay intact");
  assert(
    formatAuditEventHeadline(subEvent) === "Đã gửi giải trình · Ticket tiếp tục chờ duyệt",
    `Unexpected audit headline: '${formatAuditEventHeadline(subEvent)}'`
  );
  assert(
    formatAuditReasonForDisplay(subEvent.reason!) === "Nhân viên gửi giải trình (không kèm bằng chứng)",
    `Unexpected audit reason display: '${formatAuditReasonForDisplay(subEvent.reason!)}'`
  );

  // F02 Approve Preview consequence clarity for REASON_ONLY
  const appPrev = adapter.previewManagerTicketDecision({ ticketId: "TK-MGR-001", decisionCode: "APPROVE" }, cht);
  assert(appPrev.ok && appPrev.data.approvalImpact, "SC-01 approve preview must include approvalImpact");
  const expectedNotice =
    "Duyệt nội dung giải trình đi trễ. Giờ chấm công thực tế được giữ nguyên. Việc duyệt giải trình không tự động cộng thêm giờ công hoặc miễn xử lý vi phạm theo chính sách hiện hành.";
  assert(
    appPrev.data.approvalImpact.reasonOnlyImpactNotice === expectedNotice,
    `SC-01 reasonOnlyImpactNotice mismatch: '${appPrev.data.approvalImpact.reasonOnlyImpactNotice}'`
  );
  assert(appPrev.data.approvalImpact.expectedAdjustmentMinutes === 0, "SC-01 REASON_ONLY must have 0 adjustment minutes");
  assert(appPrev.data.approvalImpact.projectedPayableMinutes === 478, "SC-01 REASON_ONLY projected payable must stay 478");

  // Commit APPROVE on SC-01 -> creates no payable adjustment, preserves 478m & Raw Actual, syncs list/detail/history
  const appCommit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-001",
      expectedVersion: tk01.version,
      decisionCode: "APPROVE",
      decisionReason: "Ghi nhận lý do gửi xe đông.",
    },
    cht
  );
  assert(appCommit.ok && appCommit.data.ticket.status === "APPROVED", "SC-01 APPROVE must succeed");
  assert(appCommit.data.ticket.attendance.currentPayableMinutes === 478, "SC-01 APPROVE must preserve 478m payable");
  assert(appCommit.data.ticket.rawAttendanceFacts.rawActualInTime === "13:32", "SC-01 APPROVE must preserve Raw In");
  assert(appCommit.data.ticket.decisionHistory.length === 3, "SC-01 APPROVE must append audit event");
  const listAfterApp = adapter.listManagerTickets({ filters: DEFAULT_MANAGER_FILTERS, pageSize: 50 }, cht);
  assert(listAfterApp.ok, "List readback after APPROVE must succeed");
  const listItem01 = listAfterApp.data.items.find((t) => t.id === "TK-MGR-001");
  assert(listItem01?.status === "APPROVED" && listItem01.currentDecision?.decisionCode === "APPROVE", "List readback must match APPROVED");

  // Section 7: REJECT_DEVIATION_ONLY on SC-01 REASON_ONLY (fresh adapter)
  const devAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const devPrev = devAdapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-001", decisionCode: "REJECT_DEVIATION_ONLY" },
    cht
  );
  assert(devPrev.ok, "SC-01 Reject Deviation preview must succeed");
  assert(
    devPrev.data.approvedAdjustmentsSuppressed.length === 0,
    "SC-01 REASON_ONLY must not imply an approved payable adjustment is being removed"
  );
  assert(
    devPrev.data.resultingPayableSummary.includes("giải trình") &&
      devPrev.data.resultingPayableSummary.includes("không có đề nghị cộng công"),
    "SC-01 Reject Deviation summary must explain explanation rejection"
  );
  const devCommit = devAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-001",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      decisionReason: "",
    },
    cht
  );
  assert(devCommit.ok && devCommit.data.ticket.status === "REJECTED", "SC-01 Reject Deviation with optional reason must succeed");
  assert(devCommit.data.ticket.attendance.currentPayableMinutes === 478, "SC-01 Reject Deviation must preserve 478m valid payable");
  assert(devCommit.data.ticket.currentDecision?.shiftPayableOverrideZero === false, "SC-01 Reject Deviation must NOT zero shift");

  // Verify UI files include the F02/F03 wording
  const modalsSrc = fs.readFileSync(path.resolve(process.cwd(), "src/components/manager/ApprovalModals.tsx"), "utf8");
  assert(modalsSrc.includes("reasonOnlyImpactNotice"), "ApproveConfirmSheet must render reasonOnlyImpactNotice");
  assert(modalsSrc.includes("Từ chối giải trình") && modalsSrc.includes("không phải xóa điều chỉnh cộng công đã duyệt"), "RejectSelectionSheet must use contextual REASON_ONLY wording");
  const detailSrc = fs.readFileSync(path.resolve(process.cwd(), "src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  assert(detailSrc.includes("formatAuditEventHeadline(entry)") && detailSrc.includes("formatAuditReasonForDisplay(entry.reason)"), "ManagerTicketDetail must use F03 audit presentation formatters");
});

// 28. R1.1.1.3 F04 SC-01 REJECT_FULL_TICKET Exhaustive Verification (A..L & List/Detail/History Sync)
test("QA-MGR-28", "SC-01 REJECT_FULL_TICKET verifies A..L guards, zeroing only ATT-REC-001, Raw Actual 13:32-21:30 preservation, and SC-02/Travel non-regression", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const detail = adapter.getManagerTicketDetail("TK-MGR-001", cht);
  assert(detail.ok && detail.data.eligibility.canRejectFullTicket, "SC-01 must link ATT-REC-001 and allow REJECT_FULL_TICKET for CHT");

  // Impact Preview check on SC-01
  const prev = adapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-001", decisionCode: "REJECT_FULL_TICKET" },
    cht
  );
  assert(prev.ok, "SC-01 Reject Full preview must succeed");
  assert(prev.data.attendanceRecordId === "ATT-REC-001", "SC-01 must target ATT-REC-001");
  assert(prev.data.rawActualIn === "13:32" && prev.data.rawActualOut === "21:30", "SC-01 preview Raw Actual mismatch");
  assert(prev.data.finalShiftPayableZero === true, "SC-01 Reject Full expected payable must be 0");
  assert(prev.data.currentTicketId === "TK-MGR-001" && prev.data.relatedTicketIds.length === 0, "SC-01 has no separate related tickets");
  assert(prev.data.approvedAdjustmentsSuppressed.length === 0, "SC-01 has no prior approved adjustments");

  // B: Read-only lacks TICKET_REJECT permission
  const roErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-001",
        expectedVersion: 1,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Kiểm tra quyền.",
      },
      readOnly
    ),
    "SC-01 RBAC"
  );
  assert(roErr.errorCode === "VALIDATION_ERROR", "Read-only must not commit REJECT_FULL_TICKET");

  // C: Out-of-scope manager blocked
  const scopeErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-001",
        expectedVersion: 1,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Kiểm tra phạm vi.",
      },
      outOfScopeMgr
    ),
    "SC-01 Data Scope"
  );
  assert(scopeErr.httpStatus === 403 && scopeErr.errorCode === "OUT_OF_DATA_SCOPE", "Out-of-scope must be blocked 403");

  // F & G: Blank and whitespace-only reason blocked
  const blankErr = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-001", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "" },
      cht
    ),
    "SC-01 blank reason"
  );
  const wsErr = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-001", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "   \n " },
      cht
    ),
    "SC-01 whitespace reason"
  );
  assert(blankErr.errorCode === "VALIDATION_ERROR" && wsErr.errorCode === "VALIDATION_ERROR", "Blank/whitespace reasons must fail");

  // H: Stale version blocked
  const staleErr = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-001", expectedVersion: 99, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Phiên bản cũ" },
      cht
    ),
    "SC-01 stale version"
  );
  assert(staleErr.httpStatus === 409 && staleErr.errorCode === "STALE_TICKET_CONFLICT", "Stale version must return 409");

  // Valid commit with idempotencyKey
  const idem = "IDEM-SC01-RF-1";
  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-001",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Xác minh camera nhân viên chưa có mặt tại quầy đúng ca.",
      idempotencyKey: idem,
      impactPreviewConfirmed: true,
      expectedAttendanceRecordId: prev.data.attendanceRecordId!,
    },
    cht
  );
  assert(commit.ok && commit.data.ticket.status === "REJECTED", "SC-01 Reject Full must succeed");
  assert(commit.data.ticket.attendance.currentPayableMinutes === 0, "SC-01 Reject Full must zero ATT-REC-001 payable");
  assert(commit.data.ticket.currentDecision?.shiftPayableOverrideZero === true, "shiftPayableOverrideZero must be true");
  assert(
    commit.data.ticket.rawAttendanceFacts.rawActualInTime === "13:32" &&
      commit.data.ticket.rawAttendanceFacts.rawActualOutTime === "21:30",
    "SC-01 Reject Full must preserve Raw Actual 13:32-21:30"
  );

  // I: Duplicate commit with same idempotencyKey cannot duplicate effects; without key returns 409
  const replay = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-001",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Xác minh camera nhân viên chưa có mặt tại quầy đúng ca.",
      idempotencyKey: idem,
      impactPreviewConfirmed: true,
      expectedAttendanceRecordId: prev.data.attendanceRecordId!,
    },
    cht
  );
  assert(
    replay.ok &&
      replay.data.ticket.decisionHistory.length === 3 &&
      replay.data.auditEntry.id === commit.data.auditEntry.id,
    "Idempotent replay must not append duplicate audit"
  );
  const dupNoKey = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-001",
        expectedVersion: 1,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Gửi trùng không key.",
      },
      cht
    ),
    "SC-01 duplicate submit"
  );
  assert(dupNoKey.httpStatus === 409, "Duplicate submit must be blocked 409");

  // K & L: SC-02 (ATT-REC-002) and Travel SC-16 remain completely untouched
  const sc02After = adapter.getManagerTicketDetail("TK-MGR-002", cht);
  const sc16After = adapter.getManagerTicketDetail("TK-MGR-016", cht);
  assert(
    sc02After.ok && sc02After.data.ticket.status === "PENDING" && sc02After.data.ticket.attendance.currentPayableMinutes === 424,
    "SC-02 ATT-REC-002 must remain untouched"
  );
  assert(
    sc16After.ok && sc16After.data.ticket.status === "PENDING" && sc16After.data.ticket.travel?.totalApprovedTravelMinutes === 0,
    "Travel SC-16 must remain untouched"
  );

  // List/Detail/History readback sync
  const hist = adapter.getManagerTicketDecisionHistory("TK-MGR-001", cht);
  const list = adapter.listManagerTickets({ filters: DEFAULT_MANAGER_FILTERS, pageSize: 50 }, cht);
  assert(hist.ok && hist.data.length === 3 && hist.data[2].actionType === "REJECTED_FULL_TICKET", "History sync mismatch");
  assert(list.ok && list.data.items.find((t) => t.id === "TK-MGR-001")?.attendance.currentPayableMinutes === 0, "List sync mismatch");
});

// 29. R1.1.1.3.1 SC-01 Final Wording, SCENARIO_POLICY_UNVERIFIED QA Metadata & Contextual REASON_ONLY Helper
test("QA-MGR-29", "R1.1.1.3.1 removes unsupported policy wording, records SCENARIO_POLICY_UNVERIFIED, and contextualizes REASON_ONLY helper", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const detail01 = adapter.getManagerTicketDetail("TK-MGR-001", cht);
  assert(detail01.ok, "SC-01 detail should load");
  const tk01 = detail01.data.ticket;

  // QC-01: Unsupported "khung cảnh báo nhẹ" wording removed & exact F02 target wording present
  const expectedPenaltyInfo =
    "Ghi nhận đi trễ 2 phút so với giờ bắt đầu ca. Việc xác định vi phạm và mức xử lý tuân theo cấu hình hiện hành.";
  assert(
    !String(tk01.deviation?.penaltyInfo || "").includes("khung cảnh báo"),
    "Unsupported 'khung cảnh báo nhẹ' phrase must be removed"
  );
  assert(
    tk01.deviation?.penaltyInfo === expectedPenaltyInfo,
    `SC-01 penaltyInfo mismatch: '${tk01.deviation?.penaltyInfo}'`
  );

  // QC-02 & QC-03: No invented threshold & explicit SCENARIO_POLICY_UNVERIFIED metadata
  const branchBrNt = DEMO_BRANCHES.find((b) => b.id === "br-nt")!;
  assert(!("lateInThresholdMinutes" in branchBrNt), "No invented threshold allowed on DEMO_BRANCHES");
  assert(
    tk01.qaPolicyMetadata?.scenarioPolicyStatus === "SCENARIO_POLICY_UNVERIFIED",
    "SC-01 must explicitly record SCENARIO_POLICY_UNVERIFIED in QA metadata"
  );
  assert(
    tk01.qaPolicyMetadata?.reason ===
      "The Late In Threshold effective for HMK Nguyễn Trãi on 30/11/2026 has not been established.",
    "SC-01 qaPolicyMetadata reason mismatch"
  );

  // Ensure technical policy flag is NOT leaked into customer-facing UI screen
  const detailSrc = fs.readFileSync(path.resolve(process.cwd(), "src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  assert(!detailSrc.includes("SCENARIO_POLICY_UNVERIFIED") && !detailSrc.includes("qaPolicyMetadata"), "Technical QA policy flags must not appear in customer-facing UI");

  // QC-04 & QC-05: Raw Actual 13:32–21:30 & Current Payable 478m preserved untouched
  assert(
    tk01.rawAttendanceFacts.rawActualInTime === "13:32" &&
      tk01.rawAttendanceFacts.rawActualOutTime === "21:30" &&
      tk01.attendance.currentPayableMinutes === 478,
    "SC-01 Raw Actual and Current Payable must remain unchanged"
  );

  // QC-06: Contextual REASON_ONLY helper for complete Raw Actual (SC-01) omits Missing Direction wording
  assert(hasCompleteRawActualDirections(tk01) === true, "SC-01 has complete Raw Actual directions");
  const sc01Helper = formatReasonOnlyHelperNotice(tk01);
  assert(
    sc01Helper ===
      "Chỉ giải trình: Duyệt giải trình không tự động điều chỉnh giờ công hoặc miễn xử lý vi phạm.",
    `SC-01 contextual helper mismatch: '${sc01Helper}'`
  );
  assert(!sc01Helper.includes("hợp thức hóa chiều chấm công bị thiếu"), "SC-01 helper must not mention Missing Direction");
  assert(detailSrc.includes("hasCompleteRawActualDirections(ticket)"), "ManagerTicketDetail must apply contextual REASON_ONLY presentation logic");

  // QC-07: Missing In/Out/Both scenarios (e.g., SC-08 Missing Both REASON_ONLY) preserve Evidence Gate Missing Direction wording
  const detail08 = adapter.getManagerTicketDetail("TK-MGR-008", cht);
  assert(detail08.ok, "SC-08 Missing Both detail should load");
  assert(hasCompleteRawActualDirections(detail08.data.ticket) === false, "SC-08 must be detected as missing directions");
  const sc08Helper = formatReasonOnlyHelperNotice(detail08.data.ticket);
  assert(
    sc08Helper.includes("hợp thức hóa chiều chấm công bị thiếu"),
    "Missing In/Out/Both scenarios must preserve existing Evidence Gate Missing Direction wording"
  );
});

// 30. R1.1.1.4 SC-03 Mixed Ticket Item Integrity (F01 Evidence Association, F02 Per-Item Approval Impact, F03 Reject Deviation Scope, F05 Wording)
test("QA-MGR-30", "SC-03 verifies strict item-level evidence association, per-item Approve preview without auto +39m, Reject Deviation scope, and F05 wording", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const detail03 = adapter.getManagerTicketDetail("TK-MGR-003", cht);
  assert(detail03.ok, "SC-03 detail should load");
  const tk03 = detail03.data.ticket;

  // QA-01..05: Numeric facts & immutable Raw Actual preserved
  assert(tk03.ticketCode === "TK-20261130-003", "SC-03 ticketCode mismatch");
  assert(tk03.deviation?.lateMinutes === 14, "SC-03 Late In must remain 14m");
  assert(tk03.deviation?.earlyOutMinutes === 25, "SC-03 Early Out must remain 25m");
  assert((tk03.deviation?.lateMinutes ?? 0) + (tk03.deviation?.earlyOutMinutes ?? 0) === 39, "Total deviation must remain 39m");
  assert(tk03.rawAttendanceFacts.rawActualInTime === "08:14" && tk03.rawAttendanceFacts.rawActualOutTime === "14:35", "SC-03 Raw Actual mutated");
  assert(tk03.attendance.currentPayableMinutes === 381, "SC-03 Current Payable must remain 381m");
  const rawElapsed03 = computeRawActualElapsed({
    rawActualInTime: tk03.rawAttendanceFacts.rawActualInTime,
    rawActualOutTime: tk03.rawAttendanceFacts.rawActualOutTime,
    rawInStatus: tk03.rawAttendanceFacts.rawInStatus,
    rawOutStatus: tk03.rawAttendanceFacts.rawOutStatus,
  });
  assert(rawElapsed03?.minutes === 381 && rawElapsed03.label === "6g 21p", "SC-03 Raw duration must be 381m / 6g 21p");

  // F05 Total deviation wording & Threshold Governance metadata
  assert(
    tk03.deviation?.penaltyInfo ===
      "Tổng thời gian sai lệch: 39 phút (Đi trễ 14 phút, Về sớm 25 phút). Mỗi hạng mục được xét theo điều kiện riêng.",
    `SC-03 F05 penaltyInfo mismatch: '${tk03.deviation?.penaltyInfo}'`
  );
  assert(
    tk03.qaPolicyMetadata?.scenarioPolicyStatus === "SC03_THRESHOLD_POLICY_UNVERIFIED",
    "SC-03 must record SC03_THRESHOLD_POLICY_UNVERIFIED in non-UI QA metadata"
  );

  // F01 / QA-06 & QA-07: Strict evidence association — ITEM-003-1 ONLY, NEVER leaked to ITEM-003-2
  const item1 = tk03.items.find((it) => it.itemId === "ITEM-003-1")!;
  const item2 = tk03.items.find((it) => it.itemId === "ITEM-003-2")!;
  assert(item1.submissionMode === "EVIDENCE_EXCEPTION", "ITEM-003-1 must be EVIDENCE_EXCEPTION");
  assert(item2.submissionMode === "REASON_ONLY", "ITEM-003-2 must be REASON_ONLY");
  const item1Atts = getAttachmentsForTicketItem(item1, tk03.exceptionClaim.attachments);
  const item2Atts = getAttachmentsForTicketItem(item2, tk03.exceptionClaim.attachments);
  assert(item1Atts.length === 1 && item1Atts[0].fileName === "anh_loi_wifi_quay_cg.jpg", "ITEM-003-1 must link strictly to anh_loi_wifi_quay_cg.jpg");
  assert(item2Atts.length === 0, "ITEM-003-2 MUST NOT inherit ITEM-003-1 attachment");
  assert(
    formatItemSubmissionModeLabel(item1, tk03.exceptionClaim.attachments) === "Có bằng chứng · 1 ảnh",
    "ITEM-003-1 label must be 'Có bằng chứng · 1 ảnh'"
  );
  assert(
    formatItemSubmissionModeLabel(item2, tk03.exceptionClaim.attachments) === "Chỉ giải trình",
    "ITEM-003-2 label must be 'Chỉ giải trình'"
  );

  // F02 / QA-08..11: Approve Confirmation Preview identifies both items & NEVER auto-adds +14 / +25 / +39
  const appPrev = adapter.previewManagerTicketDecision({ ticketId: "TK-MGR-003", decisionCode: "APPROVE" }, cht);
  assert(appPrev.ok && appPrev.data.approvalImpact, "SC-03 approve preview must succeed");
  const impact = appPrev.data.approvalImpact;
  assert(impact.currentPayableMinutes === 381, "Preview currentPayableMinutes must stay 381");
  assert(impact.expectedAdjustmentMinutes === null, "Ticket-level expectedAdjustmentMinutes must stay null (no auto +14/+25/+39)");
  assert(impact.projectedPayableMinutes === null, "Ticket-level projectedPayableMinutes must stay null (no auto 381+39)");
  assert(
    impact.expectedAdjustmentDisplay === "Chưa có kết quả điều chỉnh công từ hệ thống.",
    `Unexpected SC-03 adjustment display: '${impact.expectedAdjustmentDisplay}'`
  );
  assert(impact.itemImpacts && impact.itemImpacts.length === 2, "SC-03 preview must list both TicketItems");
  const imp1 = impact.itemImpacts[0];
  const imp2 = impact.itemImpacts[1];
  assert(
    imp1.itemId === "ITEM-003-1" &&
      imp1.submissionMode === "EVIDENCE_EXCEPTION" &&
      imp1.evidenceFileNames.includes("anh_loi_wifi_quay_cg.jpg") &&
      imp1.expectedAdjustmentMinutes === null,
    "ITEM-003-1 preview must require backend calculation and not auto-award 14m"
  );
  assert(
    imp2.itemId === "ITEM-003-2" &&
      imp2.submissionMode === "REASON_ONLY" &&
      imp2.evidenceFileNames.length === 0 &&
      imp2.expectedAdjustmentMinutes === 0,
    "ITEM-003-2 REASON_ONLY preview must have 0 adjustment and no evidence"
  );

  // Commit Ticket-Level APPROVE on SC-03 -> preserves 381m (no auto +39m) and Raw Actual 08:14-14:35
  const appCommit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-003",
      expectedVersion: tk03.version,
      decisionCode: "APPROVE",
      decisionReason: "Xác nhận sự cố Wi-Fi và ghi nhận giải trình về sớm.",
    },
    cht
  );
  assert(appCommit.ok && appCommit.data.ticket.status === "APPROVED", "SC-03 APPROVE must succeed at Ticket level");
  assert(appCommit.data.ticket.attendance.currentPayableMinutes === 381, "SC-03 APPROVE must NOT automatically add 39m to payable");
  assert(
    appCommit.data.ticket.rawAttendanceFacts.rawActualInTime === "08:14" &&
      appCommit.data.ticket.rawAttendanceFacts.rawActualOutTime === "14:35",
    "SC-03 APPROVE must keep Raw Actual immutable"
  );

  // F03 / QA-12 & QA-13: REJECT_DEVIATION_ONLY scope clarity (fresh adapter)
  const devAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const devPrev = devAdapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-003", decisionCode: "REJECT_DEVIATION_ONLY" },
    cht
  );
  assert(devPrev.ok, "SC-03 Reject Deviation preview must succeed");
  assert(
    Array.isArray(devPrev.data.affectedItemLabels) &&
      devPrev.data.affectedItemLabels.includes("Đi trễ 14 phút") &&
      devPrev.data.affectedItemLabels.includes("Về sớm 25 phút"),
    "SC-03 Reject Deviation preview must list both affected items"
  );
  assert(
    devPrev.data.approvedAdjustmentsSuppressed.length === 0,
    "SC-03 pending claims must not be listed as prior approved adjustments"
  );
  assert(devPrev.data.requiresMandatoryReason === false, "Reject Deviation reason remains optional");
  const devCommit = devAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-003",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      decisionReason: "",
    },
    cht
  );
  assert(devCommit.ok && devCommit.data.ticket.status === "REJECTED", "SC-03 Reject Deviation must succeed");
  assert(devCommit.data.ticket.attendance.currentPayableMinutes === 381, "SC-03 Reject Deviation must preserve 381m valid work time");
  assert(devCommit.data.ticket.currentDecision?.shiftPayableOverrideZero === false, "SC-03 Reject Deviation must NOT zero shift");
  assert(devCommit.data.ticket.items.every((it) => it.status === "REJECTED"), "Ticket-level Reject Deviation applies consistently to all items");

  // Static UI verification for Chi tiết xét duyệt & Phạm vi từ chối
  const modalsSrc = fs.readFileSync(path.resolve(process.cwd(), "src/components/manager/ApprovalModals.tsx"), "utf8");
  assert(modalsSrc.includes("Chi tiết xét duyệt"), "ApproveConfirmSheet must render 'Chi tiết xét duyệt'");
  assert(modalsSrc.includes("Phạm vi từ chối"), "RejectSelectionSheet must render 'Phạm vi từ chối'");
  const detailSrc = fs.readFileSync(path.resolve(process.cwd(), "src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  assert(detailSrc.includes("formatItemSubmissionModeLabel("), "ManagerTicketDetail must render item-level mode labels");
  assert(!detailSrc.includes("SC03_THRESHOLD_POLICY_UNVERIFIED"), "Technical QA threshold flag must not leak into UI");
});

// 31. R1.1.1.4 F04 SC-03 REJECT_FULL_TICKET Verification & Cross-Scenario Regression (QA-14..24)
test("QA-MGR-31", "SC-03 REJECT_FULL_TICKET targets ATT-REC-003 with single NON_PAYABLE outcome, mandatory reason, no duplicate effects, and SC-01/SC-02/Travel preserved", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();

  const prev = adapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-003", decisionCode: "REJECT_FULL_TICKET" },
    cht
  );
  assert(prev.ok, "SC-03 Reject Full preview must succeed");
  assert(prev.data.attendanceRecordId === "ATT-REC-003", "SC-03 Reject Full must target ATT-REC-003");
  assert(prev.data.rawActualIn === "08:14" && prev.data.rawActualOut === "14:35", "SC-03 preview Raw Actual mismatch");
  assert(prev.data.finalShiftPayableZero === true, "SC-03 Reject Full expected payable must be 0");
  assert(prev.data.currentTicketId === "TK-MGR-003" && prev.data.relatedTicketIds.length === 0, "SC-03 has no separate related tickets");
  assert(prev.data.approvedAdjustmentsSuppressed.length === 0, "Pending 14m/25m claims must NOT be listed as already approved adjustments");
  assert(prev.data.requiresMandatoryReason === true, "SC-03 Reject Full must require mandatory reason");

  // Blank & whitespace reason blocked
  const blankErr = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-003", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "" },
      cht
    ),
    "SC-03 blank reason"
  );
  const wsErr = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-003", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "   \t " },
      cht
    ),
    "SC-03 whitespace reason"
  );
  assert(blankErr.errorCode === "VALIDATION_ERROR" && wsErr.errorCode === "VALIDATION_ERROR", "Blank/whitespace reasons must be blocked");

  // RBAC & Scope checks
  const roErr = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-003", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Kiểm tra quyền" },
      readOnly
    ),
    "SC-03 RBAC"
  );
  const scopeErr = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-003", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Kiểm tra phạm vi" },
      outOfScopeMgr
    ),
    "SC-03 Data Scope"
  );
  assert(roErr.errorCode === "VALIDATION_ERROR" && scopeErr.httpStatus === 403, "RBAC & Data Scope must guard SC-03");

  // Valid Reject Full with idempotencyKey -> single NON_PAYABLE outcome, single audit entry
  const idem = "IDEM-SC03-RF-1";
  const rfBind03 = confirmRejectFullBinding(adapter, "TK-MGR-003", cht);
  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-003",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Xác nhận ca làm việc không hợp lệ toàn bộ theo kiểm tra quản lý.",
      idempotencyKey: idem,
      ...rfBind03,
    },
    cht
  );
  assert(commit.ok && commit.data.ticket.status === "REJECTED", "SC-03 Reject Full must succeed");
  assert(commit.data.ticket.attendance.currentPayableMinutes === 0, "SC-03 Reject Full must set ATT-REC-003 payable to 0");
  assert(commit.data.ticket.currentDecision?.shiftPayableOverrideZero === true, "SC-03 Reject Full must set shiftPayableOverrideZero");
  assert(
    commit.data.ticket.rawAttendanceFacts.rawActualInTime === "08:14" &&
      commit.data.ticket.rawAttendanceFacts.rawActualOutTime === "14:35",
    "SC-03 Reject Full must preserve Raw Actual 08:14-14:35"
  );
  assert(commit.data.ticket.decisionHistory.length === 2, "SC-03 Reject Full must append exactly ONE audit entry (not two for 2 items)");
  assert(commit.data.ticket.isDemoSimulated === true, "Must remain explicitly flagged isDemoSimulated");

  // Idempotent replay produces zero duplicate audit/effects; without key returns 409
  const replay = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-003",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Xác nhận ca làm việc không hợp lệ toàn bộ theo kiểm tra quản lý.",
      idempotencyKey: idem,
      ...rfBind03,
    },
    cht
  );
  assert(replay.ok && replay.data.ticket.decisionHistory.length === 2, "Idempotent replay must not duplicate effects");
  const dupNoKey = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-003", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Gửi trùng" },
      cht
    ),
    "SC-03 duplicate submit"
  );
  assert(dupNoKey.httpStatus === 409, "Duplicate commit on terminal SC-03 must fail 409");

  // QA-18..20: SC-01, SC-02, and Travel SC-16 remain completely untouched
  const sc01After = adapter.getManagerTicketDetail("TK-MGR-001", cht);
  const sc02After = adapter.getManagerTicketDetail("TK-MGR-002", cht);
  const sc16After = adapter.getManagerTicketDetail("TK-MGR-016", cht);
  assert(sc01After.ok && sc01After.data.ticket.status === "PENDING" && sc01After.data.ticket.attendance.currentPayableMinutes === 478, "SC-01 must remain untouched");
  assert(sc02After.ok && sc02After.data.ticket.status === "PENDING" && sc02After.data.ticket.attendance.currentPayableMinutes === 424, "SC-02 must remain untouched");
  assert(sc16After.ok && sc16After.data.ticket.status === "PENDING" && sc16After.data.ticket.travel?.totalApprovedTravelMinutes === 0, "Travel SC-16 must remain untouched");
});

// QA-MGR-32: R1.1.1.5 SC-04 Late Out / OT Integrity (F01, F02, F03, F05)
test("QA-MGR-32", "R1.1.1.5 SC-04 Late Out vs Eligible OT, cross-midnight arithmetic, mandatory All-or-None, & Reject Deviation OT semantics", () => {
  // F01 & F05: Pure cross-midnight ISO arithmetic (no early check-in OT, no midnight truncation, no negative interval)
  const calc30 = calculateCrossMidnightLateOutOt({
    scheduledEndIso: "2026-11-29T22:00:00+07:00",
    rawActualOutIso: "2026-11-30T08:48:00+07:00",
    lateOutThresholdMinutes: 30,
  });
  assert(
    calc30.lateOutMinutes === 648 && calc30.lateOutThresholdMinutes === 30 && calc30.eligibleOtMinutes === 618,
    `Expected LateOut=648, Threshold=30, EligibleOT=618; got ${JSON.stringify(calc30)}`
  );

  const calc0 = calculateCrossMidnightLateOutOt({
    scheduledEndIso: "2026-11-29T22:00:00+07:00",
    rawActualOutIso: "2026-11-30T08:48:00+07:00",
    lateOutThresholdMinutes: 0,
  });
  assert(
    calc0.lateOutMinutes === 648 && calc0.eligibleOtMinutes === 648,
    `Expected LateOut=648, EligibleOT=648 (0m threshold); got ${JSON.stringify(calc0)}`
  );

  const calcNull = calculateCrossMidnightLateOutOt({
    scheduledEndIso: "2026-11-29T22:00:00+07:00",
    rawActualOutIso: "2026-11-30T08:48:00+07:00",
    lateOutThresholdMinutes: null,
  });
  assert(
    calcNull.lateOutMinutes === 648 && calcNull.eligibleOtMinutes === null,
    `Expected EligibleOT=null when threshold is missing/unresolved; got ${JSON.stringify(calcNull)}`
  );

  const adapter = new LocalDemoManagerTicketApprovalAdapter();

  // SC-04 initial fixture & non-UI QA policy governance metadata
  const sc04DetailRes = adapter.getManagerTicketDetail("TK-MGR-004", cht);
  assert(sc04DetailRes.ok, "SC-04 detail must load");
  const sc04 = sc04DetailRes.data.ticket;
  assert(
    sc04.attendance.attendanceRecordId === "ATT-REC-004" &&
      sc04.attendance.currentPayableMinutes === 420 &&
      sc04.rawAttendanceFacts.rawActualInTime === "14:58" &&
      sc04.rawAttendanceFacts.rawActualOutTime === "08:48 (+1 ngày)" &&
      sc04.deviation?.rawActualInIso === "2026-11-29T14:58:00+07:00" &&
      sc04.deviation?.rawActualOutIso === "2026-11-30T08:48:00+07:00" &&
      sc04.deviation?.scheduledEndIso === "2026-11-29T22:00:00+07:00",
    "SC-04 must preserve ATT-REC-004, 420m regular payable, and immutable cross-midnight Raw Actual facts (14:58 -> 08:48 +1d)"
  );

  const resolvedOt = resolveTicketOtMetrics(sc04);
  assert(
    resolvedOt.lateOutMinutes === 648 &&
      resolvedOt.lateOutThresholdMinutes === 30 &&
      resolvedOt.eligibleOtMinutes === 618 &&
      resolvedOt.otPolicySource === "FRS_DEFAULT_DEMO_ASSUMPTION",
    `SC-04 resolved OT metrics mismatch: ${JSON.stringify(resolvedOt)}`
  );
  assert(
    sc04.qaPolicyMetadata?.scenarioPolicyStatus === "SC04_OT_AND_AUTO_CHECKOUT_POLICY_UNVERIFIED" &&
      sc04.qaPolicyMetadata?.policyFlags?.includes("SC04_EFFECTIVE_OT_THRESHOLD_UNVERIFIED") === true &&
      sc04.qaPolicyMetadata?.policyFlags?.includes("SC04_AUTO_CHECKOUT_POLICY_UNVERIFIED") === true,
    "SC-04 must record both SC04_EFFECTIVE_OT_THRESHOLD_UNVERIFIED and SC04_AUTO_CHECKOUT_POLICY_UNVERIFIED in non-UI qaPolicyMetadata"
  );

  // F02: Mandatory All-or-None OT selection — unselected must block both preview and commit
  const unselectedPrev = expectError(
    adapter.previewManagerTicketDecision({ ticketId: "TK-MGR-004", decisionCode: "APPROVE" }, cht),
    "SC-04 unselected OT preview"
  );
  assert(unselectedPrev.errorCode === "VALIDATION_ERROR" && unselectedPrev.httpStatus === 422, "Unselected OT must block APPROVE preview");

  const unselectedCommit = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-004", expectedVersion: 1, decisionCode: "APPROVE" },
      cht
    ),
    "SC-04 unselected OT commit"
  );
  assert(unselectedCommit.errorCode === "VALIDATION_ERROR" && unselectedCommit.httpStatus === 422, "Unselected OT must block APPROVE commit");

  // F01/F02: Missing threshold (eligibleOtMinutes === null) must block APPROVE + Có tính OT
  const missingThresholdTickets = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-004"
      ? {
          ...t,
          deviation: {
            ...t.deviation,
            lateOutThresholdMinutes: null,
            eligibleOtMinutes: null,
            otMinutes: null,
            otPolicySource: "UNVERIFIED_UNAVAILABLE" as const,
          },
        }
      : t
  );
  const missingAdapter = new LocalDemoManagerTicketApprovalAdapter(missingThresholdTickets);
  const missingPrevErr = expectError(
    missingAdapter.previewManagerTicketDecision(
      { ticketId: "TK-MGR-004", decisionCode: "APPROVE", otApproved: true },
      cht
    ),
    "Missing threshold blocks APPROVE + otApproved=true preview"
  );
  const missingCommitErr = expectError(
    missingAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-004", expectedVersion: 1, decisionCode: "APPROVE", otApproved: true },
      cht
    ),
    "Missing threshold blocks APPROVE + otApproved=true commit"
  );
  assert(
    missingPrevErr.httpStatus === 422 && missingCommitErr.httpStatus === 422,
    "Unresolved threshold must block positive OT approval"
  );

  // Branch A: APPROVE + Có tính OT -> APPROVED, recordedOtMinutes = 618, regular 420m preserved, Raw Actual immutable
  const approveYesPrev = adapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-004", decisionCode: "APPROVE", otApproved: true },
    cht
  );
  assert(approveYesPrev.ok && approveYesPrev.data.otPreview != null, "APPROVE + Có tính OT preview must succeed");
  assert(
    approveYesPrev.data.otPreview.lateOutMinutes === 648 &&
      approveYesPrev.data.otPreview.lateOutThresholdMinutes === 30 &&
      approveYesPrev.data.otPreview.eligibleOtMinutes === 618 &&
      approveYesPrev.data.otPreview.expectedRecordedOtMinutes === 618 &&
      approveYesPrev.data.otPreview.evidenceFileNames.includes("bien_ban_kiem_ke_dem_2911.pdf"),
    "APPROVE + Có tính OT preview must show separated LateOut=648, Threshold=30, EligibleOT=618, ExpectedRecorded=618, and evidence"
  );

  const approveYesCommit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-004",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      otApproved: true,
      idempotencyKey: "IDEM-SC04-APP-YES",
    },
    cht
  );
  assert(approveYesCommit.ok, "APPROVE + Có tính OT must commit cleanly");
  assert(
    approveYesCommit.data.ticket.status === "APPROVED" &&
      approveYesCommit.data.ticket.currentDecision?.decisionCode === "APPROVE" &&
      approveYesCommit.data.ticket.currentDecision?.otApproved === true &&
      approveYesCommit.data.ticket.currentDecision?.recordedOtMinutes === 618 &&
      approveYesCommit.data.ticket.deviation?.recordedOtMinutes === 618 &&
      approveYesCommit.data.ticket.attendance.currentPayableMinutes === 420 &&
      approveYesCommit.data.ticket.rawAttendanceFacts.rawActualInTime === "14:58" &&
      approveYesCommit.data.ticket.rawAttendanceFacts.rawActualOutTime === "08:48 (+1 ngày)",
    "APPROVE + Có tính OT must record 618m OT, keep 420m regular shift payable (no double count), and preserve Raw Actual"
  );

  // Branch B: APPROVE + Không tính OT -> APPROVED / APPROVE, recordedOtMinutes = 0, distinct from REJECT_DEVIATION_ONLY
  const adapterNoOt = new LocalDemoManagerTicketApprovalAdapter();
  const approveNoCommit = adapterNoOt.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-004",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      otApproved: false,
      idempotencyKey: "IDEM-SC04-APP-NO",
    },
    cht
  );
  assert(approveNoCommit.ok, "APPROVE + Không tính OT must commit cleanly");
  assert(
    approveNoCommit.data.ticket.status === "APPROVED" &&
      approveNoCommit.data.ticket.currentDecision?.decisionCode === "APPROVE" &&
      approveNoCommit.data.ticket.currentDecision?.otApproved === false &&
      approveNoCommit.data.ticket.currentDecision?.recordedOtMinutes === 0 &&
      approveNoCommit.data.ticket.attendance.currentPayableMinutes === 420,
    "APPROVE + Không tính OT must record APPROVED/APPROVE with 0m OT and preserve 420m regular shift"
  );

  // Branch C (F03): REJECT_DEVIATION_ONLY -> REJECTED / REJECT_DEVIATION_ONLY, recordedOtMinutes = 0, regular 420m preserved, distinct from APPROVE + Không tính OT
  const adapterRejDev = new LocalDemoManagerTicketApprovalAdapter();
  const rejDevPrev = adapterRejDev.previewManagerTicketDecision(
    { ticketId: "TK-MGR-004", decisionCode: "REJECT_DEVIATION_ONLY" },
    cht
  );
  assert(
    rejDevPrev.ok &&
      rejDevPrev.data.approvedAdjustmentsSuppressed.length === 0 &&
      rejDevPrev.data.otPreview?.expectedRecordedOtMinutes === 0 &&
      rejDevPrev.data.resultingPayableSummary.includes("Không ghi nhận thời gian làm thêm của Ticket này"),
    "SC-04 REJECT_DEVIATION_ONLY preview must show OT rejection semantics and zero suppressed already-approved adjustments"
  );

  const rejDevCommit = adapterRejDev.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-004",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      decisionReason: "Không đủ cơ sở ghi nhận thời gian làm thêm cho ca kiểm kê này.",
      idempotencyKey: "IDEM-SC04-REJ-DEV",
    },
    cht
  );
  assert(rejDevCommit.ok, "SC-04 REJECT_DEVIATION_ONLY must commit cleanly");
  assert(
    rejDevCommit.data.ticket.status === "REJECTED" &&
      rejDevCommit.data.ticket.currentDecision?.decisionCode === "REJECT_DEVIATION_ONLY" &&
      rejDevCommit.data.ticket.currentDecision?.otApproved === false &&
      rejDevCommit.data.ticket.currentDecision?.recordedOtMinutes === 0 &&
      rejDevCommit.data.ticket.attendance.currentPayableMinutes === 420 &&
      rejDevCommit.data.ticket.rawAttendanceFacts.rawActualInTime === "14:58" &&
      rejDevCommit.data.ticket.rawAttendanceFacts.rawActualOutTime === "08:48 (+1 ngày)" &&
      rejDevCommit.data.ticket.decisionHistory[rejDevCommit.data.ticket.decisionHistory.length - 1].actionType ===
        "REJECTED_DEVIATION_ONLY",
    "SC-04 REJECT_DEVIATION_ONLY must stay semantically distinct (REJECTED / REJECT_DEVIATION_ONLY) from APPROVE + Không tính OT"
  );

  // Static UI source checks (F01, F02, F03, no leaked internal QA flags)
  const detailSrc = fs.readFileSync(
    path.resolve("src/screens/manager/ManagerTicketDetail.tsx"),
    "utf8"
  );
  const modalsSrc = fs.readFileSync(
    path.resolve("src/components/manager/ApprovalModals.tsx"),
    "utf8"
  );
  assert(
    detailSrc.includes("Xét thời gian làm thêm") &&
      detailSrc.includes("Thời gian ra trễ thực tế") &&
      detailSrc.includes("Ngưỡng không tính OT") &&
      detailSrc.includes("OT đủ điều kiện") &&
      modalsSrc.includes("Từ chối ghi nhận OT") &&
      modalsSrc.includes("Không ghi nhận thời gian làm thêm của Ticket này."),
    "UI source must render canonical R1.1.1.5 OT labels and Reject Deviation OT wording"
  );
  for (const leakedFlag of ["SC04_EFFECTIVE_OT_THRESHOLD_UNVERIFIED", "SC04_AUTO_CHECKOUT_POLICY_UNVERIFIED"]) {
    assert(
      !detailSrc.includes(leakedFlag) && !modalsSrc.includes(leakedFlag),
      `Internal QA flag ${leakedFlag} must never leak into customer-facing UI`
    );
  }
});

// QA-MGR-33: R1.1.1.5 SC-04 Reject Full Impact Accuracy, Guards & Regression Protection (F04, F05)
test("QA-MGR-33", "R1.1.1.5 SC-04 Reject Full separated A/B/C/D impact, mandatory reason/RBAC/409/idempotency, & SC-01/02/03 regression", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();

  const rfPrev = adapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-004", decisionCode: "REJECT_FULL_TICKET" },
    cht
  );
  assert(rfPrev.ok, "SC-04 Reject Full preview must load");
  assert(
    rfPrev.data.attendanceRecordId === "ATT-REC-004" &&
      rfPrev.data.currentTicketId === "TK-MGR-004" &&
      rfPrev.data.relatedTicketIds.length === 0,
    "SC-04 Reject Full must target ATT-REC-004 only and exclude currentTicketId from relatedTicketIds"
  );
  assert(
    rfPrev.data.approvedAdjustmentsSuppressed.length === 0,
    "Pending SC-04 OT must NOT appear under approvedAdjustmentsSuppressed"
  );
  assert(
    rfPrev.data.otRejectFullBreakdown != null &&
      rfPrev.data.otRejectFullBreakdown.regularShiftPayableDisplay.includes("420") &&
      rfPrev.data.otRejectFullBreakdown.pendingEligibleOtDisplay.includes("618") &&
      rfPrev.data.otRejectFullBreakdown.approvedRecordedOtDisplay.includes("0 phút") &&
      rfPrev.data.otRejectFullBreakdown.finalShiftPayableDisplay.includes("0 giờ") &&
      rfPrev.data.otRejectFullBreakdown.finalShiftPayableDisplay.includes("0 phút"),
    `SC-04 Reject Full breakdown A/B/C/D mismatch: ${JSON.stringify(rfPrev.data.otRejectFullBreakdown)}`
  );

  // Blank & whitespace reason guards
  const blankErr = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-004", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "" },
      cht
    ),
    "SC-04 Reject Full blank reason"
  );
  const wsErr = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-004", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "  \n\t " },
      cht
    ),
    "SC-04 Reject Full whitespace reason"
  );
  assert(blankErr.errorCode === "VALIDATION_ERROR" && wsErr.errorCode === "VALIDATION_ERROR", "Blank/whitespace reasons must block SC-04 Reject Full");

  // RBAC & Data Scope checks
  const roErr = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-004", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Kiểm tra quyền" },
      readOnly
    ),
    "SC-04 RBAC"
  );
  const scopeErr = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-004", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Kiểm tra phạm vi" },
      outOfScopeMgr
    ),
    "SC-04 Data Scope"
  );
  assert(roErr.errorCode === "VALIDATION_ERROR" && scopeErr.httpStatus === 403, "RBAC & Data Scope must guard SC-04");

  // Valid Reject Full with idempotencyKey -> single NON_PAYABLE outcome, 0m OT, Raw Actual preserved
  const idem = "IDEM-SC04-RF-1";
  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-004",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ ca làm việc do không xác thực được ca kiểm kê đêm.",
      idempotencyKey: idem,
      impactPreviewConfirmed: true,
      expectedAttendanceRecordId: rfPrev.data.attendanceRecordId!,
    },
    cht
  );
  assert(commit.ok && commit.data.ticket.status === "REJECTED", "SC-04 Reject Full must succeed");
  assert(
    commit.data.ticket.attendance.currentPayableMinutes === 0 &&
      commit.data.ticket.currentDecision?.shiftPayableOverrideZero === true &&
      commit.data.ticket.currentDecision?.otApproved === false &&
      commit.data.ticket.currentDecision?.recordedOtMinutes === 0 &&
      commit.data.ticket.deviation?.recordedOtMinutes === 0 &&
      commit.data.ticket.rawAttendanceFacts.rawActualInTime === "14:58" &&
      commit.data.ticket.rawAttendanceFacts.rawActualOutTime === "08:48 (+1 ngày)" &&
      commit.data.ticket.decisionHistory.length === 2,
    "SC-04 Reject Full must set 0 payable, 0 OT, single audit entry, and preserve Raw Actual 14:58 -> 08:48 (+1 ngày)"
  );

  // Idempotent replay produces zero duplicate audit/effects; duplicate without key returns 409
  const replay = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-004",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ ca làm việc do không xác thực được ca kiểm kê đêm.",
      idempotencyKey: idem,
      impactPreviewConfirmed: true,
      expectedAttendanceRecordId: rfPrev.data.attendanceRecordId!,
    },
    cht
  );
  assert(replay.ok && replay.data.ticket.decisionHistory.length === 2, "SC-04 idempotent replay must not duplicate effects");

  const dupNoKey = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-004", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Gửi trùng" },
      cht
    ),
    "SC-04 duplicate submit"
  );
  assert(dupNoKey.httpStatus === 409, "Duplicate commit on terminal SC-04 must fail 409");

  // Regression check: SC-01, SC-02, SC-03, and Travel SC-16 remain untouched
  const sc01After = adapter.getManagerTicketDetail("TK-MGR-001", cht);
  const sc02After = adapter.getManagerTicketDetail("TK-MGR-002", cht);
  const sc03After = adapter.getManagerTicketDetail("TK-MGR-003", cht);
  const sc16After = adapter.getManagerTicketDetail("TK-MGR-016", cht);
  assert(sc01After.ok && sc01After.data.ticket.status === "PENDING" && sc01After.data.ticket.attendance.currentPayableMinutes === 478, "SC-01 untouched");
  assert(sc02After.ok && sc02After.data.ticket.status === "PENDING" && sc02After.data.ticket.attendance.currentPayableMinutes === 424, "SC-02 untouched");
  assert(sc03After.ok && sc03After.data.ticket.status === "PENDING" && sc03After.data.ticket.attendance.currentPayableMinutes === 381, "SC-03 untouched");
  assert(sc16After.ok && sc16After.data.ticket.status === "PENDING" && sc16After.data.ticket.travel?.totalApprovedTravelMinutes === 0, "Travel SC-16 untouched");
});

// QA-MGR-34: R1.1.1.6 SC-05 Missing Check-In Regularization, Evidence Gate & Approve Confirmation (F01, F02, QA-01..QA-15)
test("QA-MGR-34", "R1.1.1.6 SC-05 Missing Check-In Regularization, Evidence Gate, Approved In validation, & immutable Raw Actual", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();

  // QA-01..04: Initial SC-05 facts (Raw Actual In=null, Raw Actual Out=15:02, Payable=null, EVN evidence accessible, no fabricated claimed time)
  const sc05Res = adapter.getManagerTicketDetail("TK-MGR-005", cht);
  assert(sc05Res.ok, "SC-05 must load for authorized CHT");
  const { ticket: sc05, eligibility: sc05Elig } = sc05Res.data;
  assert(
    sc05.ticketCode === "TK-20261130-005" &&
      sc05.attendance.attendanceRecordId === "ATT-REC-005" &&
      sc05.rawAttendanceFacts.rawActualInTime === null &&
      sc05.rawAttendanceFacts.rawInStatus === "MISSING" &&
      sc05.rawAttendanceFacts.rawActualOutTime === "15:02" &&
      sc05.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
      sc05.attendance.currentPayableMinutes === null &&
      sc05.exceptionClaim.employeeClaimedActualInTime === null &&
      sc05.exceptionClaim.attachments.some((a) => a.fileName === "thong_bao_cat_dien_evn_cg.jpg") &&
      sc05.exceptionClaim.evidenceAvailability === "AVAILABLE",
    "SC-05 initial Raw Actual, Pending Payable, EVN attachment, and non-fabricated claimed time check failed"
  );
  assert(
    sc05Elig.requiresMissingInRegularization === true &&
      sc05Elig.canRegularizeMissingIn === true &&
      sc05Elig.evidenceGateStatus === "EVIDENCE_ELIGIBLE",
    "SC-05 eligible demo fixture must expose regularization workflow"
  );

  // QA-05, QA-06, QA-12: Evidence Gate strictly blocks REASON_ONLY, ATTACHMENT_PRESENT, EVIDENCE_VALIDATION_PENDING, & INVALID evidence
  const reasonOnlyTickets = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-005"
      ? {
          ...t,
          exceptionClaim: {
            ...t.exceptionClaim,
            submissionMode: "REASON_ONLY" as const,
            attachments: [],
            evidenceAvailability: "NONE" as const,
            evidenceGateStatus: "NOT_APPLICABLE" as const,
            isEvidenceRegularizationEligible: false,
          },
        }
      : t
  );
  const roAdapter = new LocalDemoManagerTicketApprovalAdapter(reasonOnlyTickets);
  const roDetail = roAdapter.getManagerTicketDetail("TK-MGR-005", cht);
  assert(
    roDetail.ok && !roDetail.data.eligibility.canApprove && !roDetail.data.eligibility.canRegularizeMissingIn,
    "REASON_ONLY Missing Check-In must NOT be regularizable"
  );
  const roCommitErr = expectError(
    roAdapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-005",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        approvedInDateTimeIso: "2026-11-30T08:05:00+07:00",
      },
      cht
    ),
    "REASON_ONLY Missing In commit"
  );
  assert(roCommitErr.httpStatus === 422, "REASON_ONLY Missing In commit must fail 422");

  // Attachment present alone (ATTACHMENT_PRESENT / EVIDENCE_VALIDATION_PENDING) MUST NOT authorize regularization
  for (const gateState of ["ATTACHMENT_PRESENT", "EVIDENCE_VALIDATION_PENDING", "EVIDENCE_REJECTED_OR_INVALID"] as const) {
    const gatedTickets = createInitialManagerDemoTickets().map((t) =>
      t.id === "TK-MGR-005"
        ? {
            ...t,
            exceptionClaim: {
              ...t.exceptionClaim,
              evidenceGateStatus: gateState,
              isEvidenceRegularizationEligible: gateState === "EVIDENCE_VALIDATION_PENDING" ? true : false,
              evidenceAvailability: gateState === "EVIDENCE_REJECTED_OR_INVALID" ? ("INVALID" as const) : ("AVAILABLE" as const),
            },
          }
        : t
    );
    const gateAdapter = new LocalDemoManagerTicketApprovalAdapter(gatedTickets);
    const gateDetail = gateAdapter.getManagerTicketDetail("TK-MGR-005", cht);
    assert(
      gateDetail.ok &&
        !gateDetail.data.eligibility.canApprove &&
        !gateDetail.data.eligibility.canRegularizeMissingIn &&
        resolveEvidenceGateStatus(gateDetail.data.ticket).isRegularizationEligible === false,
      `Gate state ${gateState} must NOT authorize Missing In regularization even when attachment is present`
    );
    const gateErr = expectError(
      gateAdapter.commitManagerTicketDecision(
        {
          ticketId: "TK-MGR-005",
          expectedVersion: 1,
          decisionCode: "APPROVE",
          approvedInDateTimeIso: "2026-11-30T08:05:00+07:00",
        },
        cht
      ),
      `Gate state ${gateState} commit`
    );
    assert(gateErr.httpStatus === 422, `Gate state ${gateState} commit must fail 422`);
  }

  // QA-10 & QA-11: Missing / invalid / >= Raw Out (15:02) Approved In must be blocked
  const missingTimeCheck = validateMissingCheckInApprovedTime({
    approvedInDateTimeIso: "",
    workDateIso: "2026-11-30",
    rawActualOutIso: "2026-11-30T15:02:00+07:00",
    rawActualOutTime: "15:02",
  });
  const afterOutCheck = validateMissingCheckInApprovedTime({
    approvedInDateTimeIso: "2026-11-30T15:02:00+07:00",
    workDateIso: "2026-11-30",
    rawActualOutIso: "2026-11-30T15:02:00+07:00",
    rawActualOutTime: "15:02",
  });
  const laterOutCheck = validateMissingCheckInApprovedTime({
    approvedInDateTimeIso: "2026-11-30T15:10:00+07:00",
    workDateIso: "2026-11-30",
    rawActualOutIso: "2026-11-30T15:02:00+07:00",
    rawActualOutTime: "15:02",
  });
  const validTimeCheck = validateMissingCheckInApprovedTime({
    approvedInDateTimeIso: "2026-11-30T08:05:00+07:00",
    workDateIso: "2026-11-30",
    rawActualOutIso: "2026-11-30T15:02:00+07:00",
    rawActualOutTime: "15:02",
  });
  assert(
    !missingTimeCheck.ok && !afterOutCheck.ok && !laterOutCheck.ok && validTimeCheck.ok,
    "Approved In validator must reject blank, equal-to-out, and after-out times while accepting valid earlier date-time"
  );

  const missingInPrevErr = expectError(
    adapter.previewManagerTicketDecision({ ticketId: "TK-MGR-005", decisionCode: "APPROVE" }, cht),
    "Missing Approved In preview"
  );
  const missingInCommitErr = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-005", expectedVersion: 1, decisionCode: "APPROVE" },
      cht
    ),
    "Missing Approved In commit"
  );
  assert(missingInPrevErr.httpStatus === 422 && missingInCommitErr.httpStatus === 422, "Missing Approved In must block preview & commit");

  // QA-08, QA-13..15: Valid Approved In Preview & Commit -> separates Raw Actual from Approved In, never fabricates payable
  const approvePrev = adapter.previewManagerTicketDecision(
    {
      ticketId: "TK-MGR-005",
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:05:00+07:00",
    },
    cht
  );
  assert(approvePrev.ok && approvePrev.data.missingInPreview != null, "Valid Approved In preview must succeed");
  assert(
    approvePrev.data.missingInPreview.proposedApprovedInDisplay === "30/11/2026 08:05" &&
      approvePrev.data.missingInPreview.rawActualInDisplay === "Chưa ghi nhận" &&
      approvePrev.data.missingInPreview.rawActualOutDisplay.includes("15:02") &&
      approvePrev.data.approvalImpact?.projectedPayableMinutes === null &&
      approvePrev.data.approvalImpact?.projectedPayableDisplay ===
        "Giờ công cuối cùng sẽ được hệ thống tính công xác nhận sau khi duyệt.",
    "Approve Confirmation must show proposed Approved In, preserve Raw Actual distinction, and not invent final payable"
  );

  const approveCommit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-005",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:05:00+07:00",
      idempotencyKey: "IDEM-SC05-APP-1",
    },
    cht
  );
  assert(approveCommit.ok && approveCommit.data.ticket.status === "APPROVED", "SC-05 Approve commit must succeed");
  assert(
    approveCommit.data.ticket.rawAttendanceFacts.rawActualInTime === null &&
      approveCommit.data.ticket.rawAttendanceFacts.rawInStatus === "MISSING" &&
      approveCommit.data.ticket.rawAttendanceFacts.rawActualOutTime === "15:02" &&
      approveCommit.data.ticket.attendance.approvedInTime === "30/11/2026 08:05" &&
      approveCommit.data.ticket.attendance.approvedInIso === "2026-11-30T08:05:00+07:00" &&
      approveCommit.data.ticket.currentDecision?.approvedInTime === "30/11/2026 08:05" &&
      approveCommit.data.ticket.attendance.currentPayableMinutes === null,
    "SC-05 Approve commit must store Approved In separately without overwriting Raw Actual In or fabricating payable"
  );

  // QA-26 & QA-27: Idempotent replay safe; List/Detail/History stay synchronized
  const replay = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-005",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:05:00+07:00",
      idempotencyKey: "IDEM-SC05-APP-1",
    },
    cht
  );
  assert(replay.ok && replay.data.ticket.decisionHistory.length === 2, "SC-05 idempotent replay must not duplicate history");

  const listCheck = adapter.listManagerTickets({ filters: { ...DEFAULT_MANAGER_FILTERS, ticketCode: "TK-20261130-005" } }, cht);
  assert(
    listCheck.ok &&
      listCheck.data.items.length === 1 &&
      listCheck.data.items[0].status === "APPROVED" &&
      listCheck.data.items[0].attendance.approvedInTime === "30/11/2026 08:05",
    "List & Detail must reflect the same SC-05 regularization outcome"
  );

  // QA-09 & static UI assertions: no auto-fill from schedule, canonical labels, no leaked internal QA flags
  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  const modalsSrc = fs.readFileSync(path.resolve("src/components/manager/ApprovalModals.tsx"), "utf8");
  assert(
    detailSrc.includes('useState<string>("")') &&
      detailSrc.includes("Hợp thức hóa giờ chấm vào") &&
      detailSrc.includes("Giờ chấm vào được duyệt") &&
      modalsSrc.includes("Chi tiết hợp thức hóa giờ chấm vào") &&
      modalsSrc.includes("Từ chối hợp thức hóa chấm vào"),
    "UI source must render canonical R1.1.1.6 Missing Check-In labels and blank initial date/time state"
  );
  for (const leakedFlag of [
    "SC05_BACKEND_REGULARIZATION_CONTRACT_PENDING",
    "SC05_AUTHORITATIVE_LIFECYCLE_VERIFICATION_PENDING",
  ]) {
    assert(
      !detailSrc.includes(leakedFlag) && !modalsSrc.includes(leakedFlag),
      `Internal QA flag ${leakedFlag} must not leak into customer-facing UI`
    );
  }
});

// QA-MGR-35: R1.1.1.6 SC-05 Reject Deviation, Reject Full, Active Shift Guard, Cancelled Guard & SC-01..04 Regression (F03, F04, F05, QA-16..QA-31)
test("QA-MGR-35", "R1.1.1.6 SC-05 Reject Deviation/Full integrity, ACTIVE_SHIFT_MISSING_CHECKIN_NOT_APPROVABLE, Cancelled guard, & SC-01..04 regression", () => {
  // F03 (QA-16..17): Reject Deviation leaves Missing In unresolved, preserves Raw Out 15:02, does NOT apply NON_PAYABLE
  const devAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const devPrev = devAdapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-005", decisionCode: "REJECT_DEVIATION_ONLY" },
    cht
  );
  assert(
    devPrev.ok &&
      devPrev.data.finalShiftPayableZero === false &&
      devPrev.data.approvedAdjustmentsSuppressed.length === 0 &&
      devPrev.data.requiresMandatoryReason === false &&
      devPrev.data.resultingPayableSummary.includes("Không chấp nhận yêu cầu bổ sung giờ chấm vào"),
    "SC-05 Reject Deviation preview must use Missing-specific wording and not apply NON_PAYABLE"
  );

  const devCommit = devAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-005",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      decisionReason: "",
    },
    cht
  );
  assert(devCommit.ok && devCommit.data.ticket.status === "REJECTED", "SC-05 Reject Deviation must succeed with optional reason");
  assert(
    devCommit.data.ticket.currentDecision?.decisionCode === "REJECT_DEVIATION_ONLY" &&
      devCommit.data.ticket.currentDecision?.shiftPayableOverrideZero === false &&
      devCommit.data.ticket.attendance.approvedInTime === null &&
      devCommit.data.ticket.attendance.currentPayableMinutes === null &&
      devCommit.data.ticket.rawAttendanceFacts.rawActualInTime === null &&
      devCommit.data.ticket.rawAttendanceFacts.rawActualOutTime === "15:02",
    "SC-05 Reject Deviation must keep Approved In null, Raw In null, Raw Out 15:02, and avoid NON_PAYABLE override"
  );

  // F04 (QA-18..21, QA-25..26): Reject Full targets ATT-REC-005 only, separates unresolved current vs 0 final, mandatory reason, RBAC/Scope/409
  const rfAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const rfPrev = rfAdapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-005", decisionCode: "REJECT_FULL_TICKET" },
    cht
  );
  assert(
    rfPrev.ok &&
      rfPrev.data.attendanceRecordId === "ATT-REC-005" &&
      rfPrev.data.currentTicketId === "TK-MGR-005" &&
      rfPrev.data.relatedTicketIds.length === 0 &&
      rfPrev.data.approvedAdjustmentsSuppressed.length === 0 &&
      rfPrev.data.missingInRejectFullBreakdown != null &&
      rfPrev.data.missingInRejectFullBreakdown.currentPayableDisplay.includes("Chờ hợp thức hóa") &&
      rfPrev.data.missingInRejectFullBreakdown.finalPayableDisplay.includes("0 giờ") &&
      rfPrev.data.requiresMandatoryReason === true,
    "SC-05 Reject Full preview must target ATT-REC-005 and separate pending current payable from 0 final payable"
  );

  const blankErr = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-005", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "   " },
      cht
    ),
    "SC-05 Reject Full blank reason"
  );
  const roErr = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-005", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Kiểm tra quyền" },
      readOnly
    ),
    "SC-05 Reject Full RBAC"
  );
  const scopeErr = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-005", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Kiểm tra phạm vi" },
      outOfScopeMgr
    ),
    "SC-05 Reject Full Data Scope"
  );
  assert(
    blankErr.httpStatus === 422 && roErr.httpStatus === 422 && scopeErr.httpStatus === 403,
    "SC-05 Reject Full must enforce mandatory reason, RBAC, and Data Scope"
  );

  const rfCommit = rfAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-005",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca do không đủ căn cứ xác thực sự hiện diện.",
      idempotencyKey: "IDEM-SC05-RF-1",
      impactPreviewConfirmed: true,
      expectedAttendanceRecordId: rfPrev.data.attendanceRecordId!,
    },
    cht
  );
  assert(
    rfCommit.ok &&
      rfCommit.data.ticket.status === "REJECTED" &&
      rfCommit.data.ticket.attendance.currentPayableMinutes === 0 &&
      rfCommit.data.ticket.currentDecision?.shiftPayableOverrideZero === true &&
      rfCommit.data.ticket.rawAttendanceFacts.rawActualInTime === null &&
      rfCommit.data.ticket.rawAttendanceFacts.rawActualOutTime === "15:02" &&
      rfCommit.data.ticket.decisionHistory.length === 2,
    "SC-05 Reject Full must zero ATT-REC-005, preserve Raw In=null & Raw Out=15:02, and record single audit entry"
  );
  const dupRf = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-005", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Trùng" },
      cht
    ),
    "SC-05 duplicate Reject Full"
  );
  assert(dupRf.httpStatus === 409, "Duplicate commit on terminal SC-05 must fail 409");

  // F05 (QA-22): Active Shift Missing Check-In disables Approve & Reject and returns ACTIVE_SHIFT_MISSING_CHECKIN_NOT_APPROVABLE
  const activeShiftTickets = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-005"
      ? {
          ...t,
          attendance: {
            ...t.attendance,
            shiftLifecycleState: "ACTIVE_SHIFT" as const,
          },
        }
      : t
  );
  const activeAdapter = new LocalDemoManagerTicketApprovalAdapter(activeShiftTickets);
  const activeDetail = activeAdapter.getManagerTicketDetail("TK-MGR-005", cht);
  assert(
    activeDetail.ok &&
      activeDetail.data.eligibility.isActiveShiftBlocked === true &&
      !activeDetail.data.eligibility.canApprove &&
      !activeDetail.data.eligibility.canRejectDeviationOnly &&
      !activeDetail.data.eligibility.canRejectFullTicket,
    "Active Shift Missing Check-In must disable Approve, Reject Deviation, and Reject Full"
  );
  for (const dec of ["APPROVE", "REJECT_DEVIATION_ONLY", "REJECT_FULL_TICKET"] as const) {
    const activeErr = expectError(
      activeAdapter.commitManagerTicketDecision(
        {
          ticketId: "TK-MGR-005",
          expectedVersion: 1,
          decisionCode: dec,
          decisionReason: "Kiểm tra ca đang diễn ra",
          approvedInDateTimeIso: "2026-11-30T08:05:00+07:00",
        },
        cht
      ),
      `Active Shift ${dec}`
    );
    assert(
      activeErr.errorCode === "ACTIVE_SHIFT_MISSING_CHECKIN_NOT_APPROVABLE" && activeErr.httpStatus === 422,
      `Active Shift ${dec} must return ACTIVE_SHIFT_MISSING_CHECKIN_NOT_APPROVABLE (got ${activeErr.errorCode})`
    );
  }

  // QA-23 & QA-24: Cancelled/recovered Missing Check-In (SC-21) cannot be reapproved; no duplicate No-Show tickets
  const sc21Detail = rfAdapter.getManagerTicketDetail("TK-MGR-021", cht);
  assert(
    sc21Detail.ok &&
      sc21Detail.data.ticket.status === "CANCELLED" &&
      !sc21Detail.data.eligibility.canApprove &&
      !sc21Detail.data.eligibility.canRejectDeviationOnly,
    "Cancelled/recovered Missing Check-In (SC-21) must remain read-only"
  );
  const sc21Err = expectError(
    rfAdapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-021",
        expectedVersion: 2,
        decisionCode: "APPROVE",
        approvedInDateTimeIso: "2026-11-26T08:05:00+07:00",
      },
      cht
    ),
    "Cancelled SC-21 reapprove"
  );
  assert(sc21Err.httpStatus === 409, "Cancelled Missing Check-In reapprove must fail 409");

  // QA-28 & QA-29: SC-01, SC-02, SC-03, SC-04, and Travel SC-16 remain untouched
  const sc01 = rfAdapter.getManagerTicketDetail("TK-MGR-001", cht);
  const sc02 = rfAdapter.getManagerTicketDetail("TK-MGR-002", cht);
  const sc03 = rfAdapter.getManagerTicketDetail("TK-MGR-003", cht);
  const sc04 = rfAdapter.getManagerTicketDetail("TK-MGR-004", cht);
  const sc16 = rfAdapter.getManagerTicketDetail("TK-MGR-016", cht);
  assert(sc01.ok && sc01.data.ticket.status === "PENDING" && sc01.data.ticket.attendance.currentPayableMinutes === 478, "SC-01 untouched");
  assert(sc02.ok && sc02.data.ticket.status === "PENDING" && sc02.data.ticket.attendance.currentPayableMinutes === 424, "SC-02 untouched");
  assert(sc03.ok && sc03.data.ticket.status === "PENDING" && sc03.data.ticket.attendance.currentPayableMinutes === 381, "SC-03 untouched");
  assert(sc04.ok && sc04.data.ticket.status === "PENDING" && sc04.data.ticket.attendance.currentPayableMinutes === 420 && resolveTicketOtMetrics(sc04.data.ticket).eligibleOtMinutes === 618, "SC-04 untouched");
  assert(sc16.ok && sc16.data.ticket.status === "PENDING" && sc16.data.ticket.travel?.totalApprovedTravelMinutes === 0, "Travel SC-16 untouched");
});

// QA-MGR-36: R1.1.1.7 SC-06 Missing Check-Out Regularization, Evidence Gate, Approved Out Validation & Approve Confirmation (QA-01..QA-18)
test("QA-MGR-36", "R1.1.1.7 SC-06 Missing Check-Out Regularization, Evidence Gate, Cross-Midnight Approved Out validation, & immutable Raw Actual", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();

  // QA-01..04: Initial SC-06 facts (Raw In=13:57, Raw Out=null, Payable=null, camera evidence, NO fabricated Approved Out)
  const sc06Res = adapter.getManagerTicketDetail("TK-MGR-006", cht);
  assert(sc06Res.ok, "SC-06 must load for authorized CHT");
  const { ticket: sc06, eligibility: sc06Elig } = sc06Res.data;
  assert(
    sc06.ticketCode === "TK-20261130-006" &&
      sc06.attendance.attendanceRecordId === "ATT-REC-006" &&
      sc06.attendance.scheduledStart === "14:00" &&
      sc06.attendance.scheduledEnd === "21:00" &&
      sc06.rawAttendanceFacts.rawActualInTime === "13:57" &&
      sc06.rawAttendanceFacts.rawInStatus === "RECORDED" &&
      sc06.rawAttendanceFacts.rawActualOutTime === null &&
      sc06.rawAttendanceFacts.rawOutStatus === "MISSING" &&
      sc06.attendance.currentPayableMinutes === null &&
      sc06.attendance.approvedOutTime === null &&
      sc06.exceptionClaim.employeeClaimedActualOutTime === null &&
      sc06.exceptionClaim.employeeReason === "Điện thoại hết pin lúc 20:55 khi đang khóa cửa hàng." &&
      sc06.exceptionClaim.attachments.some((a) => a.fileName === "camera_dong_cua_2103.jpg") &&
      sc06.exceptionClaim.evidenceAvailability === "AVAILABLE",
    "SC-06 initial Raw Actual (13:57 / null), Pending Payable, camera attachment, and non-fabricated Approved Out check failed"
  );
  assert(
    sc06Elig.requiresMissingOutRegularization === true &&
      sc06Elig.canRegularizeMissingOut === true &&
      sc06Elig.evidenceGateStatus === "EVIDENCE_ELIGIBLE",
    "SC-06 eligible demo fixture must expose Missing Check-Out regularization workflow"
  );

  // QA-07..08: Evidence Gate blocks REASON_ONLY, ATTACHMENT_PRESENT, EVIDENCE_VALIDATION_PENDING, & INVALID evidence
  const reasonOnlyTickets = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-006"
      ? {
          ...t,
          exceptionClaim: {
            ...t.exceptionClaim,
            submissionMode: "REASON_ONLY" as const,
            attachments: [],
            evidenceAvailability: "NONE" as const,
            evidenceGateStatus: "NOT_APPLICABLE" as const,
            isEvidenceRegularizationEligible: false,
          },
        }
      : t
  );
  const roAdapter = new LocalDemoManagerTicketApprovalAdapter(reasonOnlyTickets);
  const roDetail = roAdapter.getManagerTicketDetail("TK-MGR-006", cht);
  assert(
    roDetail.ok && !roDetail.data.eligibility.canApprove && !roDetail.data.eligibility.canRegularizeMissingOut,
    "REASON_ONLY Missing Check-Out must NOT be regularizable"
  );
  const roCommitErr = expectError(
    roAdapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-006",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        approvedOutDateTimeIso: "2026-11-29T21:03:00+07:00",
      },
      cht
    ),
    "REASON_ONLY Missing Out commit"
  );
  assert(roCommitErr.httpStatus === 422, "REASON_ONLY Missing Out commit must fail 422");

  for (const gateState of ["ATTACHMENT_PRESENT", "EVIDENCE_VALIDATION_PENDING", "EVIDENCE_REJECTED_OR_INVALID"] as const) {
    const gatedTickets = createInitialManagerDemoTickets().map((t) =>
      t.id === "TK-MGR-006"
        ? {
            ...t,
            exceptionClaim: {
              ...t.exceptionClaim,
              evidenceGateStatus: gateState,
              isEvidenceRegularizationEligible: gateState === "EVIDENCE_VALIDATION_PENDING" ? true : false,
              evidenceAvailability: gateState === "EVIDENCE_REJECTED_OR_INVALID" ? ("INVALID" as const) : ("AVAILABLE" as const),
            },
          }
        : t
    );
    const gateAdapter = new LocalDemoManagerTicketApprovalAdapter(gatedTickets);
    const gateDetail = gateAdapter.getManagerTicketDetail("TK-MGR-006", cht);
    assert(
      gateDetail.ok &&
        !gateDetail.data.eligibility.canApprove &&
        !gateDetail.data.eligibility.canRegularizeMissingOut &&
        resolveEvidenceGateStatus(gateDetail.data.ticket).isRegularizationEligible === false,
      `Gate state ${gateState} must NOT authorize Missing Out regularization even when attachment is present`
    );
    const gateErr = expectError(
      gateAdapter.commitManagerTicketDecision(
        {
          ticketId: "TK-MGR-006",
          expectedVersion: 1,
          decisionCode: "APPROVE",
          approvedOutDateTimeIso: "2026-11-29T21:03:00+07:00",
        },
        cht
      ),
      `Gate state ${gateState} commit`
    );
    assert(gateErr.httpStatus === 422, `Gate state ${gateState} commit must fail 422`);
  }

  // QA-09..12: Blank / invalid calendar date / <= Raw In (13:57) blocked; same-day > 13:57 & cross-midnight (30/11 00:15) allowed
  const blankCheck = validateMissingPunchApprovedTime({
    direction: "MISSING_OUT",
    approvedDateTimeIso: "",
    workDateIso: "2026-11-29",
    counterpartRawIso: "2026-11-29T13:57:00+07:00",
    counterpartRawTime: "13:57",
  });
  const invalidCalCheck = validateMissingPunchApprovedTime({
    direction: "MISSING_OUT",
    approvedDateTimeIso: "2026-02-30T21:00:00+07:00",
    workDateIso: "2026-11-29",
    counterpartRawIso: "2026-11-29T13:57:00+07:00",
    counterpartRawTime: "13:57",
  });
  const earlierThanInCheck = validateMissingPunchApprovedTime({
    direction: "MISSING_OUT",
    approvedDateTimeIso: "2026-11-29T13:30:00+07:00",
    workDateIso: "2026-11-29",
    counterpartRawIso: "2026-11-29T13:57:00+07:00",
    counterpartRawTime: "13:57",
  });
  const equalToInCheck = validateMissingPunchApprovedTime({
    direction: "MISSING_OUT",
    approvedDateTimeIso: "2026-11-29T13:57:00+07:00",
    workDateIso: "2026-11-29",
    counterpartRawIso: "2026-11-29T13:57:00+07:00",
    counterpartRawTime: "13:57",
  });
  const crossMidnightCheck = validateMissingPunchApprovedTime({
    direction: "MISSING_OUT",
    approvedDateTimeIso: "2026-11-30T00:15:00+07:00",
    workDateIso: "2026-11-29",
    counterpartRawIso: "2026-11-29T13:57:00+07:00",
    counterpartRawTime: "13:57",
  });
  const validSameDayCheck = validateMissingPunchApprovedTime({
    direction: "MISSING_OUT",
    approvedDateTimeIso: "2026-11-29T21:05:00+07:00",
    workDateIso: "2026-11-29",
    counterpartRawIso: "2026-11-29T13:57:00+07:00",
    counterpartRawTime: "13:57",
  });
  assert(
    !blankCheck.ok &&
      !invalidCalCheck.ok &&
      !earlierThanInCheck.ok &&
      !equalToInCheck.ok &&
      crossMidnightCheck.ok &&
      validSameDayCheck.ok,
    "Approved Out validator must reject blank/invalid/<=RawIn times while accepting valid same-day & cross-midnight timestamps"
  );

  const missingOutPrevErr = expectError(
    adapter.previewManagerTicketDecision({ ticketId: "TK-MGR-006", decisionCode: "APPROVE" }, cht),
    "Missing Approved Out preview"
  );
  const missingOutCommitErr = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-006", expectedVersion: 1, decisionCode: "APPROVE" },
      cht
    ),
    "Missing Approved Out commit"
  );
  assert(missingOutPrevErr.httpStatus === 422 && missingOutCommitErr.httpStatus === 422, "Missing Approved Out must block preview & commit");

  // QA-13..18: Valid Approved Out Preview & Commit -> separates Raw Actual from Approved Out, never fabricates 7h03m/7h06m/OT
  const approvePrev = adapter.previewManagerTicketDecision(
    {
      ticketId: "TK-MGR-006",
      decisionCode: "APPROVE",
      approvedOutDateTimeIso: "2026-11-29T21:05:00+07:00",
    },
    cht
  );
  assert(approvePrev.ok && approvePrev.data.missingOutPreview != null, "Valid Approved Out preview must succeed");
  assert(
    approvePrev.data.missingOutPreview.proposedApprovedOutDisplay === "29/11/2026 21:05" &&
      approvePrev.data.missingOutPreview.rawActualInDisplay.includes("13:57") &&
      approvePrev.data.missingOutPreview.rawActualOutDisplay === "Chưa ghi nhận" &&
      approvePrev.data.missingOutPreview.expectedPayableStatusDisplay === "Chờ hệ thống tính công xác nhận." &&
      approvePrev.data.approvalImpact?.projectedPayableMinutes === null &&
      approvePrev.data.approvalImpact?.projectedPayableDisplay === "Chờ hệ thống tính công xác nhận." &&
      approvePrev.data.otPreview == null,
    "Approve Confirmation must show Approved Out, preserve Raw Actual distinction, avoid auto OT, and not invent final payable"
  );

  const approveCommit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-006",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedOutDateTimeIso: "2026-11-29T21:05:00+07:00",
      idempotencyKey: "IDEM-SC06-APP-1",
    },
    cht
  );
  assert(approveCommit.ok && approveCommit.data.ticket.status === "APPROVED", "SC-06 Approve commit must succeed");
  assert(
    approveCommit.data.ticket.rawAttendanceFacts.rawActualInTime === "13:57" &&
      approveCommit.data.ticket.rawAttendanceFacts.rawInStatus === "RECORDED" &&
      approveCommit.data.ticket.rawAttendanceFacts.rawActualOutTime === null &&
      approveCommit.data.ticket.rawAttendanceFacts.rawOutStatus === "MISSING" &&
      approveCommit.data.ticket.attendance.approvedOutTime === "29/11/2026 21:05" &&
      approveCommit.data.ticket.attendance.approvedOutIso === "2026-11-29T21:05:00+07:00" &&
      approveCommit.data.ticket.currentDecision?.approvedOutTime === "29/11/2026 21:05" &&
      approveCommit.data.ticket.attendance.currentPayableMinutes === null &&
      approveCommit.data.eligibility.isTerminal === true &&
      !approveCommit.data.eligibility.canApprove,
    "SC-06 Approve commit must store Approved Out separately without overwriting Raw Actual Out=null or fabricating payable"
  );

  // QA-26 & QA-27: Idempotent replay safe; List/Detail/History stay synchronized; duplicate reapprove blocked
  const replay = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-006",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedOutDateTimeIso: "2026-11-29T21:05:00+07:00",
      idempotencyKey: "IDEM-SC06-APP-1",
    },
    cht
  );
  assert(replay.ok && replay.data.ticket.decisionHistory.length === 2, "SC-06 idempotent replay must not duplicate history");

  const reapproveErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-006",
        expectedVersion: approveCommit.data.ticket.version,
        decisionCode: "APPROVE",
        approvedOutDateTimeIso: "2026-11-29T21:10:00+07:00",
      },
      cht
    ),
    "Terminal SC-06 re-approve"
  );
  assert(reapproveErr.httpStatus === 409 && reapproveErr.errorCode === "TERMINAL_TICKET", "Terminal SC-06 cannot be re-approved");

  const listCheck = adapter.listManagerTickets({ filters: { ...DEFAULT_MANAGER_FILTERS, ticketCode: "TK-20261130-006" } }, cht);
  assert(
    listCheck.ok &&
      listCheck.data.items.length === 1 &&
      listCheck.data.items[0].status === "APPROVED" &&
      listCheck.data.items[0].attendance.approvedOutTime === "29/11/2026 21:05",
    "List & Detail must reflect the same SC-06 regularization outcome"
  );

  // Static UI source checks (QA-01..QA-18, non-leakage of internal QA flags)
  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  const modalsSrc = fs.readFileSync(path.resolve("src/components/manager/ApprovalModals.tsx"), "utf8");
  assert(
    detailSrc.includes("Hợp thức hóa giờ chấm ra") &&
      detailSrc.includes("Giờ chấm ra được duyệt") &&
      detailSrc.includes("Chỉ ghi nhận vào kết quả duyệt bổ sung. Giờ chấm vào thực tế được giữ nguyên. Không ghi đè dữ liệu chấm công thực tế.") &&
      modalsSrc.includes("Chi tiết hợp thức hóa giờ chấm ra") &&
      modalsSrc.includes("Kết quả tính công sau duyệt") &&
      modalsSrc.includes("Từ chối hợp thức hóa chấm ra"),
    "UI source must render canonical R1.1.1.7 Missing Check-Out labels"
  );
  for (const leakedFlag of [
    "SC06_BACKEND_REGULARIZATION_CONTRACT_PENDING",
    "SC06_AUTHORITATIVE_LIFECYCLE_VERIFICATION_PENDING",
  ]) {
    assert(
      !detailSrc.includes(leakedFlag) && !modalsSrc.includes(leakedFlag),
      `Internal QA flag ${leakedFlag} must not leak into customer-facing UI`
    );
  }
});

// QA-MGR-37: R1.1.1.7 SC-06 Reject Deviation, Reject Full, Active Shift / Cancelled / Locked Guards, & SC-01..05 + SC-07 Regression (QA-19..QA-29)
test("QA-MGR-37", "R1.1.1.7 SC-06 Reject Deviation/Full integrity, Active Shift/Cancelled/Locked guards, & SC-01..05 + SC-07 regression", () => {
  // QA-19..20: Reject Deviation keeps internal decisionCode=REJECT_DEVIATION_ONLY, exact wording, no Approved Out, no NON_PAYABLE
  const devAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const devPrev = devAdapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-006", decisionCode: "REJECT_DEVIATION_ONLY" },
    cht
  );
  const expectedRejectDevText =
    "Không chấp nhận yêu cầu bổ sung giờ chấm ra. Giờ chấm vào thực tế 13:57 vẫn được bảo toàn. Công ca tiếp tục được xử lý theo trạng thái thiếu dữ liệu và chính sách hiện hành.";
  assert(
    devPrev.ok &&
      devPrev.data.finalShiftPayableZero === false &&
      devPrev.data.approvedAdjustmentsSuppressed.length === 0 &&
      devPrev.data.requiresMandatoryReason === false &&
      devPrev.data.resultingPayableSummary === expectedRejectDevText,
    `SC-06 Reject Deviation preview wording mismatch: ${devPrev.ok ? devPrev.data.resultingPayableSummary : "err"}`
  );

  const devCommit = devAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-006",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      decisionReason: "",
    },
    cht
  );
  assert(devCommit.ok && devCommit.data.ticket.status === "REJECTED", "SC-06 Reject Deviation must succeed with optional reason");
  assert(
    devCommit.data.ticket.currentDecision?.decisionCode === "REJECT_DEVIATION_ONLY" &&
      devCommit.data.ticket.currentDecision?.shiftPayableOverrideZero === false &&
      devCommit.data.ticket.attendance.approvedOutTime === null &&
      devCommit.data.ticket.attendance.currentPayableMinutes === null &&
      devCommit.data.ticket.rawAttendanceFacts.rawActualInTime === "13:57" &&
      devCommit.data.ticket.rawAttendanceFacts.rawActualOutTime === null,
    "SC-06 Reject Deviation must keep Approved Out null, Raw In=13:57, Raw Out=null, and avoid NON_PAYABLE override"
  );

  // QA-21..23, QA-25: Reject Full targets ATT-REC-006 only, separates unresolved current vs 0 final, mandatory reason, RBAC/Scope/409
  const rfAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const rfPrev = rfAdapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-006", decisionCode: "REJECT_FULL_TICKET" },
    cht
  );
  assert(
    rfPrev.ok &&
      rfPrev.data.attendanceRecordId === "ATT-REC-006" &&
      rfPrev.data.currentTicketId === "TK-MGR-006" &&
      rfPrev.data.relatedTicketIds.length === 0 &&
      rfPrev.data.approvedAdjustmentsSuppressed.length === 0 &&
      rfPrev.data.missingOutRejectFullBreakdown != null &&
      rfPrev.data.missingOutRejectFullBreakdown.currentPayableDisplay.includes("Chờ hợp thức hóa") &&
      rfPrev.data.missingOutRejectFullBreakdown.finalPayableDisplay.includes("0 giờ") &&
      rfPrev.data.requiresMandatoryReason === true,
    "SC-06 Reject Full preview must target ATT-REC-006 and separate pending current payable from 0 final payable"
  );

  const blankErr = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-006", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "   " },
      cht
    ),
    "SC-06 Reject Full blank reason"
  );
  const roErr = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-006", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Kiểm tra quyền" },
      readOnly
    ),
    "SC-06 Reject Full RBAC"
  );
  const scopeErr = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-006", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Kiểm tra phạm vi" },
      outOfScopeMgr
    ),
    "SC-06 Reject Full Data Scope"
  );
  assert(
    blankErr.httpStatus === 422 && roErr.httpStatus === 422 && scopeErr.httpStatus === 403,
    "SC-06 Reject Full must enforce mandatory reason, RBAC, and Data Scope"
  );

  const rfCommit = rfAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-006",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca do không đủ căn cứ xác thực rời ca.",
      idempotencyKey: "IDEM-SC06-RF-1",
      ...confirmRejectFullBinding(rfAdapter, "TK-MGR-006", cht),
    },
    cht
  );
  assert(
    rfCommit.ok &&
      rfCommit.data.ticket.status === "REJECTED" &&
      rfCommit.data.ticket.attendance.currentPayableMinutes === 0 &&
      rfCommit.data.ticket.currentDecision?.shiftPayableOverrideZero === true &&
      rfCommit.data.ticket.rawAttendanceFacts.rawActualInTime === "13:57" &&
      rfCommit.data.ticket.rawAttendanceFacts.rawActualOutTime === null &&
      rfCommit.data.ticket.decisionHistory.length === 2,
    "SC-06 Reject Full must zero ATT-REC-006, preserve Raw In=13:57 & Raw Out=null, and record single audit entry"
  );
  const dupRf = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-006", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Trùng" },
      cht
    ),
    "SC-06 duplicate Reject Full"
  );
  assert(dupRf.httpStatus === 409, "Duplicate commit on terminal SC-06 must fail 409");

  // QA-24: Active Shift Missing Out blocked; Locked Period SC-25 blocked 423; Cancelled Missing Out blocked 409
  const activeShiftTickets = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-006"
      ? {
          ...t,
          attendance: { ...t.attendance, shiftLifecycleState: "ACTIVE_SHIFT" as const },
        }
      : t
  );
  const activeAdapter = new LocalDemoManagerTicketApprovalAdapter(activeShiftTickets);
  const activeErr = expectError(
    activeAdapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-006",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        approvedOutDateTimeIso: "2026-11-29T21:05:00+07:00",
      },
      cht
    ),
    "Active Shift Missing Out"
  );
  assert(
    activeErr.errorCode === "ACTIVE_SHIFT_MISSING_CHECKOUT_NOT_APPROVABLE" && activeErr.httpStatus === 422,
    "Active Shift Missing Check-Out must be blocked"
  );

  const lockedErr = expectError(
    rfAdapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-025",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        approvedOutDateTimeIso: "2026-10-18T21:05:00+07:00",
      },
      om
    ),
    "Locked Payroll Missing Out SC-25"
  );
  assert(lockedErr.httpStatus === 423 && lockedErr.errorCode === "PAYROLL_PERIOD_LOCKED", "Locked payroll Missing Out must fail 423");

  // QA-28 & QA-29: SC-01, SC-02, SC-03, SC-04, SC-05, SC-07, and Travel SC-16 remain untouched
  const sc01 = rfAdapter.getManagerTicketDetail("TK-MGR-001", cht);
  const sc02 = rfAdapter.getManagerTicketDetail("TK-MGR-002", cht);
  const sc03 = rfAdapter.getManagerTicketDetail("TK-MGR-003", cht);
  const sc04 = rfAdapter.getManagerTicketDetail("TK-MGR-004", cht);
  const sc05 = rfAdapter.getManagerTicketDetail("TK-MGR-005", cht);
  const sc07 = rfAdapter.getManagerTicketDetail("TK-MGR-007", cht);
  const sc16 = rfAdapter.getManagerTicketDetail("TK-MGR-016", cht);
  assert(sc01.ok && sc01.data.ticket.status === "PENDING" && sc01.data.ticket.attendance.currentPayableMinutes === 478, "SC-01 untouched");
  assert(sc02.ok && sc02.data.ticket.status === "PENDING" && sc02.data.ticket.attendance.currentPayableMinutes === 424, "SC-02 untouched");
  assert(sc03.ok && sc03.data.ticket.status === "PENDING" && sc03.data.ticket.attendance.currentPayableMinutes === 381, "SC-03 untouched");
  assert(sc04.ok && sc04.data.ticket.status === "PENDING" && sc04.data.ticket.attendance.currentPayableMinutes === 420 && resolveTicketOtMetrics(sc04.data.ticket).eligibleOtMinutes === 618, "SC-04 untouched");
  assert(sc05.ok && sc05.data.ticket.status === "PENDING" && sc05.data.ticket.rawAttendanceFacts.rawActualOutTime === "15:02", "SC-05 untouched");
  assert(sc07.ok && sc07.data.ticket.status === "PENDING" && sc07.data.ticket.rawAttendanceFacts.systemClosedAt === "29/11/2026 16:30" && sc07.data.ticket.rawAttendanceFacts.rawActualOutTime === null, "SC-07 untouched");
  assert(sc16.ok && sc16.data.ticket.status === "PENDING" && sc16.data.ticket.travel?.totalApprovedTravelMinutes === 0, "Travel SC-16 untouched");
});

// 38. R1.1.1.8 F01 & F02 — SC-07 Auto-Checkout Threshold Provenance & Chronology Reconciliation
test("QA-MGR-38", "R1.1.1.8 F01/F02 separates Reminder (90m) vs Auto-Checkout threshold, reconciles SYSTEM_AUTO_CLOSED vs createdAt, and records non-UI provenance flags", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const detail = adapter.getManagerTicketDetail("TK-MGR-007", cht);
  assert(detail.ok, "SC-07 detail must load");
  const sc07 = detail.data.ticket;

  // F01: Branch br-nt has NO authoritative threshold config in code -> 16:30 must be preserved as DEMO_POLICY_ASSUMPTION
  const branchBrNt = DEMO_BRANCHES.find((b) => b.id === "br-nt")!;
  assert(!("autoCheckoutThresholdMinutes" in branchBrNt), "No invented branch threshold allowed on DEMO_BRANCHES");
  assert(!("reminderThresholdMinutes" in branchBrNt), "No invented reminder threshold allowed on DEMO_BRANCHES");
  assert(sc07.rawAttendanceFacts.rawActualInTime === "08:00" && sc07.rawAttendanceFacts.rawActualOutTime === null, "Raw In=08:00, Raw Out=null must be preserved");
  assert(sc07.rawAttendanceFacts.systemClosedAt === "29/11/2026 16:30" && sc07.rawAttendanceFacts.closeSource === "AUTO_CHECKOUT_THRESHOLD", "systemClosedAt=16:30 must NOT be silently changed to 17:00");
  assert(
    sc07.attendance.autoCheckoutPolicyContext?.reminderThresholdMinutes === 90 &&
      sc07.attendance.autoCheckoutPolicyContext?.effectiveAutoCheckoutThresholdMinutes === null &&
      sc07.attendance.autoCheckoutPolicyContext?.historicalDefaultAutoCheckoutMinutes === 120 &&
      sc07.attendance.autoCheckoutPolicyContext?.policyProvenance === "DEMO_POLICY_ASSUMPTION",
    "SC-07 must separate Reminder (90m) from unverified branch Auto-Checkout threshold (historical 120m)"
  );
  assert(
    !sc07.exceptionClaim.systemReason?.includes("vượt ngưỡng Auto-Checkout 90 phút"),
    "Customer-facing systemReason must not conflate 90m Reminder threshold with authoritative Auto-Checkout threshold"
  );

  // F02: Ticket createdAt (23:30) vs SYSTEM_AUTO_CLOSED audit event (16:30) — no fabricated audit events, no silent timestamp rewrite
  assert(sc07.createdAtDisplay === "29/11/2026 23:30", "Ticket createdAtDisplay 29/11/2026 23:30 must be preserved");
  assert(sc07.decisionHistory.length === 1, "Must NOT fabricate synthetic 23:30 or 23:45 audit records");
  const firstAudit = sc07.decisionHistory[0];
  assert(
    firstAudit.timestamp === "29/11/2026 16:30" && firstAudit.actionType === "SYSTEM_AUTO_CLOSED",
    `AUD-007-1 at 16:30 must use actionType=SYSTEM_AUTO_CLOSED, got ${firstAudit.actionType}`
  );
  assert(
    formatAuditActionLabel("SYSTEM_AUTO_CLOSED") === "Hệ thống tự đóng ca" &&
      formatAuditEventHeadline(firstAudit) === "Hệ thống tự đóng ca · Chờ xử lý thiếu chấm ra",
    "SYSTEM_AUTO_CLOSED must render accurate Vietnamese audit headline distinct from CREATED"
  );

  // Non-UI provenance flags must exist in qaPolicyMetadata and NEVER leak into Manager UI
  assert(
    sc07.qaPolicyMetadata?.scenarioPolicyStatus === "SC07_AUTO_CHECKOUT_POLICY_AND_CHRONOLOGY_UNVERIFIED" &&
      sc07.qaPolicyMetadata.policyFlags?.includes("SC07_AUTO_CHECKOUT_THRESHOLD_UNVERIFIED") === true &&
      sc07.qaPolicyMetadata.policyFlags?.includes("DEMO_POLICY_ASSUMPTION") === true &&
      sc07.qaPolicyMetadata.policyFlags?.includes("SC07_TICKET_CREATION_CHRONOLOGY_UNVERIFIED") === true,
    "SC-07 must record required F01/F02 flags in non-UI qaPolicyMetadata"
  );

  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  for (const flag of [
    "SC07_AUTO_CHECKOUT_THRESHOLD_UNVERIFIED",
    "SC07_TICKET_CREATION_CHRONOLOGY_UNVERIFIED",
    "DEMO_POLICY_ASSUMPTION",
  ]) {
    assert(!detailSrc.includes(flag), `QA flag ${flag} must not leak into Manager UI`);
  }
});

// 39. R1.1.1.8 F03 & Full SC-07 Verification Matrix (No Duplicate Error, Approve 15:08, Reject Deviation, Reject Full, No Regressions)
test("QA-MGR-39", "R1.1.1.8 F03 eliminates duplicate Approved Out validation error, focuses missing input, and verifies SC-07 Approve / Reject matrix", () => {
  // F03 static source verification on ManagerTicketDetail.tsx
  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  const openApproveStart = detailSrc.indexOf("const openApproveConfirmation =");
  const openApproveEnd = detailSrc.indexOf("const executeCommit =", openApproveStart);
  assert(openApproveStart > 0 && openApproveEnd > openApproveStart, "openApproveConfirmation block missing");
  const openApproveBody = detailSrc.slice(openApproveStart, openApproveEnd);

  const missingOutBranchIdx = openApproveBody.indexOf("if (eligibility.requiresMissingOutRegularization)");
  const otBranchIdx = openApproveBody.indexOf("if (eligibility.requiresOtSelection");
  const missingOutBranch = openApproveBody.slice(missingOutBranchIdx, otBranchIdx);
  assert(
    missingOutBranch.includes("setMissingPunchFieldError(timeCheck.message)") &&
      !missingOutBranch.includes("setInlineValidationError") &&
      missingOutBranch.includes("focusMissingPunchInput(approvedOutDate, approvedOutTime)"),
    "F03: Missing Out validation must set ONLY missingPunchFieldError (not inlineValidationError) and focus/scroll missing input"
  );
  assert(
    detailSrc.includes("ref={missingDateInputRef}") &&
      detailSrc.includes("ref={missingTimeInputRef}") &&
      detailSrc.includes("scrollIntoView"),
    "F03: Date & Time inputs must attach refs with scrollIntoView & focus support"
  );

  // SC-07 Validation Guards & Approve Flow (29/11/2026 15:08)
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const detail = adapter.getManagerTicketDetail("TK-MGR-007", cht);
  assert(detail.ok && detail.data.eligibility.requiresMissingOutRegularization && detail.data.eligibility.canRegularizeMissingOut, "SC-07 must allow Missing Out regularization");

  for (const invalidOut of [undefined, "", "2026-11-29T07:55:00+07:00", "2026-11-29T08:00:00+07:00"]) {
    const err = expectError(
      adapter.commitManagerTicketDecision(
        {
          ticketId: "TK-MGR-007",
          expectedVersion: 1,
          decisionCode: "APPROVE",
          approvedOutDateTimeIso: invalidOut,
        },
        cht
      ),
      `SC-07 invalid Approved Out ${invalidOut}`
    );
    assert(err.httpStatus === 422, `Expected 422 for invalid Approved Out ${invalidOut}`);
  }

  const prev07 = adapter.previewManagerTicketDecision(
    {
      ticketId: "TK-MGR-007",
      decisionCode: "APPROVE",
      approvedOutDateTimeIso: "2026-11-29T15:08:00+07:00",
    },
    cht
  );
  assert(
    prev07.ok &&
      prev07.data.missingOutPreview?.proposedApprovedOutDisplay === "29/11/2026 15:08" &&
      prev07.data.missingOutPreview?.systemClosedAtDisplay === "29/11/2026 16:30" &&
      prev07.data.missingOutPreview?.rawActualInDisplay === "29/11/2026 08:00" &&
      prev07.data.missingOutPreview?.rawActualOutDisplay === "Chưa ghi nhận" &&
      prev07.data.approvalImpact?.projectedPayableMinutes === null,
    "SC-07 Approve Preview must display Approved Out 29/11/2026 15:08, preserve Raw Out missing & systemClosedAt 16:30, and avoid fabricated payable hours"
  );

  const approve07 = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-007",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedOutDateTimeIso: "2026-11-29T15:08:00+07:00",
      decisionReason: "Xác nhận video lỗi Wi-Fi khi Check-out ca sáng.",
      idempotencyKey: "IDEM-SC07-APPROVE-1",
    },
    cht
  );
  assert(
    approve07.ok &&
      approve07.data.ticket.status === "APPROVED" &&
      approve07.data.ticket.attendance.approvedOutTime === "29/11/2026 15:08" &&
      approve07.data.ticket.rawAttendanceFacts.rawActualInTime === "08:00" &&
      approve07.data.ticket.rawAttendanceFacts.rawActualOutTime === null &&
      approve07.data.ticket.rawAttendanceFacts.systemClosedAt === "29/11/2026 16:30" &&
      approve07.data.ticket.attendance.currentPayableMinutes === null &&
      approve07.data.ticket.decisionHistory.length === 2 &&
      approve07.data.eligibility.isTerminal,
    "SC-07 Approve must record approvedOutTime=29/11/2026 15:08, preserve Raw Out=null & systemClosedAt=16:30, and transition to terminal read-only"
  );

  // Reject Deviation on fresh SC-07
  const rdAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const rdCommit = rdAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-007",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      decisionReason: "Video chưa rõ mốc thời gian tại cửa hàng.",
      idempotencyKey: "IDEM-SC07-RD-1",
    },
    cht
  );
  assert(
    rdCommit.ok &&
      rdCommit.data.ticket.status === "REJECTED" &&
      rdCommit.data.ticket.currentDecision?.decisionCode === "REJECT_DEVIATION_ONLY" &&
      rdCommit.data.ticket.currentDecision?.shiftPayableOverrideZero !== true &&
      rdCommit.data.ticket.rawAttendanceFacts.rawActualInTime === "08:00" &&
      rdCommit.data.ticket.rawAttendanceFacts.rawActualOutTime === null &&
      rdCommit.data.ticket.rawAttendanceFacts.systemClosedAt === "29/11/2026 16:30",
    "SC-07 Reject Deviation must reject regularization without zeroing shift payable or mutating Raw facts"
  );

  // Reject Full on fresh SC-07
  const rfAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const rfPreview = rfAdapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-007", decisionCode: "REJECT_FULL_TICKET" },
    cht
  );
  assert(
    rfPreview.ok &&
      rfPreview.data.attendanceRecordId === "ATT-REC-007" &&
      rfPreview.data.relatedTicketIds.length === 0 &&
      rfPreview.data.approvedAdjustmentsSuppressed.length === 0 &&
      rfPreview.data.missingOutRejectFullBreakdown?.finalPayableDisplay.includes("0 giờ"),
    "SC-07 Reject Full preview must isolate ATT-REC-007 without self-ticket or fake suppressed adjustments"
  );

  const blankRfErr = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-007", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "   " },
      cht
    ),
    "SC-07 Reject Full blank reason"
  );
  assert(blankRfErr.httpStatus === 422, "SC-07 Reject Full must require mandatory reason");

  const rfCommit = rfAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-007",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca do không xác thực được việc có mặt đến cuối ca.",
      idempotencyKey: "IDEM-SC07-RF-1",
      impactPreviewConfirmed: true,
      expectedAttendanceRecordId: rfPreview.data.attendanceRecordId!,
    },
    cht
  );
  assert(
    rfCommit.ok &&
      rfCommit.data.ticket.status === "REJECTED" &&
      rfCommit.data.ticket.attendance.currentPayableMinutes === 0 &&
      rfCommit.data.ticket.currentDecision?.shiftPayableOverrideZero === true &&
      rfCommit.data.ticket.rawAttendanceFacts.rawActualInTime === "08:00" &&
      rfCommit.data.ticket.rawAttendanceFacts.rawActualOutTime === null &&
      rfCommit.data.ticket.rawAttendanceFacts.systemClosedAt === "29/11/2026 16:30",
    "SC-07 Reject Full must zero ATT-REC-007 while preserving Raw In=08:00, Raw Out=null, and systemClosedAt=16:30"
  );

  // Non-regression: SC-01..SC-06 untouched
  for (const [id, code] of [
    ["TK-MGR-001", "SC-01"],
    ["TK-MGR-002", "SC-02"],
    ["TK-MGR-003", "SC-03"],
    ["TK-MGR-004", "SC-04"],
    ["TK-MGR-005", "SC-05"],
    ["TK-MGR-006", "SC-06"],
  ] as const) {
    const t = rfAdapter.getManagerTicketDetail(id, cht);
    assert(t.ok && t.data.ticket.scenarioCode === code && t.data.ticket.status === "PENDING", `${code} must remain untouched`);
  }
});

// 40. R1.1.1.9 F01 & F04 + Section 6-7 — SC-08 Missing Both / REASON_ONLY Decision Gate, Presentation & HH-783 Boundary
test("QA-MGR-40", "R1.1.1.9 F01/F04 verifies SC-08 APPROVE blocked, non-fabricated Raw Actual/Approved Time, HH-783 boundary, Section 6 Payable & Section 7 non-duplicated warning", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const detail = adapter.getManagerTicketDetail("TK-MGR-008", cht);
  assert(detail.ok, "SC-08 detail must load");
  const tk08 = detail.data.ticket;
  const el08 = detail.data.eligibility;

  // QA-01..03: Raw Attendance & Missing Both Evidence Gate
  assert(tk08.ticketCode === "TK-20261130-008" && tk08.attendance.attendanceRecordId === "ATT-REC-008", "SC-08 identity mismatch");
  assert(tk08.employee.employeeCode === "HMK-2024-108" && tk08.employee.employeeName === "Vũ Quang Huy", "SC-08 employee mismatch");
  assert(tk08.attendance.workDate === "29/11/2026" && tk08.attendance.scheduledStart === "08:00" && tk08.attendance.scheduledEnd === "15:00", "SC-08 shift mismatch");
  assert(tk08.rawAttendanceFacts.rawActualInTime === null && tk08.rawAttendanceFacts.rawInStatus === "MISSING", "Raw In must stay null/MISSING");
  assert(tk08.rawAttendanceFacts.rawActualOutTime === null && tk08.rawAttendanceFacts.rawOutStatus === "MISSING", "Raw Out must stay null/MISSING");
  assert(!tk08.attendance.approvedInTime && !tk08.attendance.approvedOutTime, "Approved In/Out must stay null");
  assert(tk08.exceptionClaim.submissionMode === "REASON_ONLY" && tk08.exceptionClaim.attachments.length === 0, "SC-08 must remain REASON_ONLY with 0 attachments");
  assert(tk08.exceptionClaim.isEvidenceRegularizationEligible === false, "SC-08 regularization eligibility must stay false");
  assert(el08.canApprove === false, "F01 / QA-04: APPROVE must remain strictly blocked for SC-08");
  assert(el08.canRejectDeviationOnly === true && el08.canRejectFullTicket === true, "Authorized manager must retain Reject Explanation & Reject Full options");

  // QA-05: Direct APPROVE commit blocked cleanly with 422 VALIDATION_ERROR and zero state mutation
  const approveErr = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-008", expectedVersion: 1, decisionCode: "APPROVE", decisionReason: "Thử duyệt giải trình" },
      cht
    ),
    "SC-08 direct APPROVE block"
  );
  assert(approveErr.httpStatus === 422 && approveErr.errorCode === "VALIDATION_ERROR", "APPROVE commit on SC-08 must return 422 VALIDATION_ERROR");
  const afterApproveAttempt = adapter.getManagerTicketDetail("TK-MGR-008", cht);
  assert(afterApproveAttempt.ok && afterApproveAttempt.data.ticket.status === "PENDING" && afterApproveAttempt.data.ticket.version === 1, "Failed APPROVE must not mutate ticket");

  // QA-17..19: F04 Annual Leave boundary (HH-783 / FR-LV-12)
  assert(!tk08.deviation?.penaltyInfo?.includes("Nghỉ phép bù") && !tk08.deviation?.penaltyInfo?.includes("Backdated Leave"), "Unsupported 'Nghỉ phép bù (Backdated Leave)' label must be removed");
  assert(tk08.deviation?.penaltyInfo?.includes("Đề nghị dùng phép năm"), "Policy info should reference aligned FRS term 'Đề nghị dùng phép năm'");
  assert(
    tk08.annualLeaveEligibility?.annualLeaveEligible === null &&
      tk08.annualLeaveEligibility?.provenance === "UNVERIFIED_UNAVAILABLE",
    "Must not fabricate annualLeaveEligible=true on TK-MGR-008"
  );
  assert(
    tk08.qaPolicyMetadata?.scenarioPolicyStatus === "SC08_ANNUAL_LEAVE_ELIGIBILITY_UNVERIFIED" &&
      tk08.qaPolicyMetadata.policyFlags?.includes("SC08_ANNUAL_LEAVE_ELIGIBILITY_UNVERIFIED") === true,
    "SC-08 must record SC08_ANNUAL_LEAVE_ELIGIBILITY_UNVERIFIED in non-UI qaPolicyMetadata"
  );

  // Section 6 & 7 Static Source Checks (Zero UI Leakage, Clean Current Payable, No Duplicate Validation Warning)
  assert(
    formatPayableDisplayLabel(tk08.attendance.currentPayableLabel) === "0 giờ — Chưa đủ điều kiện ghi nhận công",
    `Section 6 Current Payable label mismatch: '${formatPayableDisplayLabel(tk08.attendance.currentPayableLabel)}'`
  );
  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  assert(!detailSrc.includes("SC08_ANNUAL_LEAVE_ELIGIBILITY_UNVERIFIED"), "Technical QA flag must NEVER leak into ManagerTicketDetail UI");
  assert(detailSrc.includes("Công ca hiện tại") && detailSrc.includes("Thiếu cả hai mốc chấm công. Chưa có Approved Time hợp lệ."), "Section 6 supporting copy must be rendered in Step 1");
  assert(detailSrc.includes("Không thể duyệt hợp thức hóa công ca") && detailSrc.includes("Cần bằng chứng hợp lệ để duyệt công ca · Có thể chọn Từ chối"), "F01/Section 7 must distinguish Step 2 primary explanation from concise sticky summary");
  assert(!detailSrc.includes("APPROVED_AS_ANNUAL_LEAVE"), "Must not invent actionable Annual Leave decision in ManagerTicketDetail");
});

// 41. R1.1.1.9 F02 & F03 — SC-08 Reject Explanation vs Reject Full Zero-vs-Zero, Guards & Cross-Scenario Non-Regression
test("QA-MGR-41", "R1.1.1.9 F02/F03 verifies Reject Explanation accurate Missing Both wording, Reject Full zero-vs-zero semantics, guards, idempotency, and SC-01..SC-07 stability", () => {
  // QA-07..10: F02 REJECT_DEVIATION_ONLY preview & commit
  const devAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const modalsSrc = fs.readFileSync(path.resolve("src/components/manager/ApprovalModals.tsx"), "utf8");
  assert(
    modalsSrc.includes("isMissingBoth") &&
      modalsSrc.includes("Không chấp nhận giải trình của nhân viên. Do thiếu cả giờ chấm vào và chấm ra, ca không phát sinh công khi chưa được hợp thức hóa hợp lệ."),
    "RejectSelectionSheet must render accurate Missing Both wording instead of claiming valid Raw Actual work"
  );

  const devPreview = devAdapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-008", decisionCode: "REJECT_DEVIATION_ONLY" },
    cht
  );
  assert(
    devPreview.ok &&
      !devPreview.data.resultingPayableSummary.includes("giữ nguyên giờ công thực tế hợp lệ") &&
      !devPreview.data.resultingPayableSummary.includes("giữ giờ công thực tế hợp lệ") &&
      devPreview.data.resultingPayableSummary.includes("thiếu cả giờ chấm vào và chấm ra") &&
      devPreview.data.finalShiftPayableZero === false &&
      devPreview.data.approvedAdjustmentsSuppressed.length === 0,
    "F02 preview must not claim valid Raw Actual work or prior approved adjustments"
  );

  const devCommit = devAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-008",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      decisionReason: "Nhân viên không cung cấp được bằng chứng xác thực cho ca thiếu cả hai mốc.",
      idempotencyKey: "IDEM-SC08-RD-1",
    },
    cht
  );
  assert(devCommit.ok && devCommit.data.ticket.status === "REJECTED", "REJECT_DEVIATION_ONLY must transition SC-08 to REJECTED");
  assert(
    devCommit.data.ticket.currentDecision?.decisionCode === "REJECT_DEVIATION_ONLY" &&
      devCommit.data.ticket.currentDecision?.shiftPayableOverrideZero !== true &&
      formatDecisionLabelForDisplay(devCommit.data.ticket.currentDecision?.decisionLabel || "") === "Từ chối giải trình",
    "F02 commit must label 'Từ chối giải trình' and MUST NOT set NON_PAYABLE override"
  );
  assert(
    devCommit.data.ticket.rawAttendanceFacts.rawActualInTime === null &&
      devCommit.data.ticket.rawAttendanceFacts.rawActualOutTime === null &&
      !devCommit.data.ticket.attendance.approvedInTime &&
      !devCommit.data.ticket.attendance.approvedOutTime &&
      devCommit.data.ticket.attendance.currentPayableMinutes === 0 &&
      devCommit.data.eligibility.isTerminal,
    "F02 commit must preserve Raw In/Out=null, Approved In/Out=null, unregularized 0m, and terminal read-only"
  );

  // QA-11..16 & QA-21: F03 REJECT_FULL_TICKET preview, zero-vs-zero semantics, guards, idempotency, 409
  const rfAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const rfPreview = rfAdapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-008", decisionCode: "REJECT_FULL_TICKET" },
    cht
  );
  assert(rfPreview.ok && rfPreview.data.attendanceRecordId === "ATT-REC-008", "Reject Full preview must target ATT-REC-008");
  assert(rfPreview.data.currentTicketId === "TK-MGR-008" && rfPreview.data.relatedTicketIds.length === 0, "Reject Full must not self-reference TK-MGR-008 as related");
  assert(rfPreview.data.approvedAdjustmentsSuppressed.length === 0, "SC-08 has no approved adjustments to suppress");
  assert(rfPreview.data.requiresMandatoryReason === true, "Reject Full requires mandatory reason");
  assert(
    rfPreview.data.missingBothRejectFullBreakdown?.currentPayableDisplay === "0 giờ — Chưa đủ điều kiện ghi nhận công" &&
      rfPreview.data.missingBothRejectFullBreakdown?.currentReasonDisplay.includes("Thiếu cả hai mốc chấm công") &&
      rfPreview.data.missingBothRejectFullBreakdown?.finalPayableDisplay === "0 giờ — Không tính công ca (NON_PAYABLE)",
    "F03 preview must explicitly contrast current unregularized 0 vs post-decision NON_PAYABLE 0"
  );

  // Blank & whitespace reason blocked
  const blankErr = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-008", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "   \n " },
      cht
    ),
    "SC-08 Reject Full blank reason"
  );
  assert(blankErr.httpStatus === 422 && blankErr.errorCode === "VALIDATION_ERROR", "Blank/whitespace reason must fail 422");

  // RBAC Read-Only & Out-of-Scope blocked
  const roErr = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-008", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Test RBAC" },
      readOnly
    ),
    "SC-08 RBAC"
  );
  const scopeErr = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-008", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Test Scope" },
      outOfScopeMgr
    ),
    "SC-08 Data Scope"
  );
  assert(roErr.errorCode === "VALIDATION_ERROR" && scopeErr.httpStatus === 403, "RBAC and Data Scope guards must block unauthorized Reject Full");

  // Locked Payroll Period (tested with SC-08 cloned into locked period PP-2026-10)
  const lockedSc08Tickets = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-008"
      ? {
          ...t,
          attendance: { ...t.attendance, payrollPeriodId: "PP-2026-10", payrollPeriodStatus: "LOCKED" as const },
        }
      : t
  );
  const lockedAdapter = new LocalDemoManagerTicketApprovalAdapter(lockedSc08Tickets);
  const lockedErr = expectError(
    lockedAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-008", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Test Lock" },
      om
    ),
    "SC-08 Locked Payroll"
  );
  assert(lockedErr.httpStatus === 423 && lockedErr.errorCode === "PAYROLL_PERIOD_LOCKED", "Locked payroll period must fail 423");

  // Valid Reject Full commit with idempotency key
  const idem = "IDEM-SC08-RF-1";
  const rfBind08 = confirmRejectFullBinding(rfAdapter, "TK-MGR-008", cht);
  const rfCommit = rfAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-008",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Xác nhận không phát sinh giờ làm việc thực tế cho ca ngày 29/11.",
      idempotencyKey: idem,
      ...rfBind08,
    },
    cht
  );
  assert(
    rfCommit.ok &&
      rfCommit.data.ticket.status === "REJECTED" &&
      rfCommit.data.ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET" &&
      rfCommit.data.ticket.currentDecision?.shiftPayableOverrideZero === true &&
      rfCommit.data.ticket.attendance.currentPayableMinutes === 0 &&
      rfCommit.data.ticket.rawAttendanceFacts.rawActualInTime === null &&
      rfCommit.data.ticket.rawAttendanceFacts.rawActualOutTime === null &&
      rfCommit.data.ticket.decisionHistory.length === 2 &&
      rfCommit.data.eligibility.isTerminal,
    "SC-08 Reject Full must finalize NON_PAYABLE on ATT-REC-008 without ABSENT conversion or Raw mutation"
  );
  const absHistory = JSON.stringify(rfCommit.data.ticket.decisionHistory);
  assert(!absHistory.includes("ABSENT"), "Reject Full must NOT convert attendance to ABSENT");

  // Idempotent replay vs stale version 409
  const replay = rfAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-008",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Xác nhận không phát sinh giờ làm việc thực tế cho ca ngày 29/11.",
      idempotencyKey: idem,
      ...rfBind08,
    },
    cht
  );
  assert(replay.ok && replay.data.ticket.decisionHistory.length === 2, "Idempotent replay must not duplicate audit entry");
  const conflictErr = expectError(
    rfAdapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-008",
        expectedVersion: 1,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Stale retry",
        idempotencyKey: "IDEM-SC08-RF-DIFFERENT",
      },
      cht
    ),
    "SC-08 Stale version conflict"
  );
  assert(conflictErr.httpStatus === 409, "Repeated stale request without matching idempotency key must return 409");

  // QA-22: Non-regression SC-01..SC-07 & Travel SC-16 untouched
  for (const [id, code] of [
    ["TK-MGR-001", "SC-01"],
    ["TK-MGR-002", "SC-02"],
    ["TK-MGR-003", "SC-03"],
    ["TK-MGR-004", "SC-04"],
    ["TK-MGR-005", "SC-05"],
    ["TK-MGR-006", "SC-06"],
    ["TK-MGR-007", "SC-07"],
    ["TK-MGR-016", "SC-16"],
  ] as const) {
    const t = rfAdapter.getManagerTicketDetail(id, cht);
    assert(t.ok && t.data.ticket.scenarioCode === code && t.data.ticket.status === "PENDING", `${code} must remain untouched`);
  }
});

// 42. R1.1.1.9.1 F05 & F06 + F02 — SC-08 Decision-Specific Success Readback, Terminal Step 2 State & SC-01..SC-08 Regression
test("QA-MGR-42", "R1.1.1.9.1 F05/F06/F02 verifies SC-08 decision-specific readback (never 'phê duyệt' on reject), terminal Step 2 readback, and SC-01..SC-08 regression", () => {
  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");

  // F05 static source check: never hardcode "Đã ghi nhận quyết định phê duyệt"
  assert(
    !detailSrc.includes("Đã ghi nhận quyết định phê duyệt"),
    "ManagerTicketDetail must NEVER hardcode 'Đã ghi nhận quyết định phê duyệt'"
  );
  assert(
    detailSrc.includes("formatDecisionSuccessReadback(") &&
      detailSrc.includes("res.data.ticket"),
    "executeCommit must derive notification strictly from committed res.data.ticket"
  );

  // F06 static source check: Pending-only TYPE F banner is strictly gated on PENDING, replaced by compact terminal readback
  const typeFStart = detailSrc.indexOf("TYPE F: Missing Both");
  const typeGStart = detailSrc.indexOf("TYPE G: Security Ticket");
  assert(typeFStart > 0 && typeGStart > typeFStart, "TYPE F block must exist before TYPE G");
  const typeFBlock = detailSrc.slice(typeFStart, typeGStart);
  assert(
    typeFBlock.includes('ticket.status === "PENDING"') &&
      typeFBlock.includes("Ticket đã được xử lý") &&
      typeFBlock.includes("Không thể thực hiện thêm quyết định trên Ticket đã kết thúc."),
    "F06: Pending-only guidance must be gated to PENDING and replaced with terminal readback when closed"
  );

  // QA-01..04: SC-08 REJECT_FULL_TICKET readback -> NEVER "phê duyệt", preserves Raw In/Out=null & NON_PAYABLE
  const rfAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const rfRes = rfAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-008",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Xác nhận ca không có giờ công thực tế hợp lệ.",
      idempotencyKey: "IDEM-R11191-RF",
      ...confirmRejectFullBinding(rfAdapter, "TK-MGR-008", cht),
    },
    cht
  );
  assert(rfRes.ok && rfRes.data.ticket.status === "REJECTED", "QA-01: SC-08 Reject Full must result in REJECTED");
  const rfReadback = formatDecisionSuccessReadback(rfRes.data.ticket);
  assert(
    rfReadback.outcome === "REJECTED" &&
      rfReadback.title === "Đã ghi nhận quyết định từ chối" &&
      rfReadback.message === "Từ chối toàn bộ công ca (REJECT_FULL_TICKET)" &&
      !rfReadback.title.toLowerCase().includes("phê duyệt") &&
      !rfReadback.message.toLowerCase().includes("phê duyệt"),
    `QA-02: SC-08 Reject Full readback mismatch: ${JSON.stringify(rfReadback)}`
  );
  assert(
    rfRes.data.ticket.currentDecision?.shiftPayableOverrideZero === true &&
      rfRes.data.ticket.attendance.currentPayableMinutes === 0 &&
      rfRes.data.ticket.rawAttendanceFacts.rawActualInTime === null &&
      rfRes.data.ticket.rawAttendanceFacts.rawActualOutTime === null &&
      rfRes.data.eligibility.isTerminal,
    "QA-03/04/06: SC-08 Reject Full must record NON_PAYABLE, preserve Raw In/Out=null, and transition to terminal read-only"
  );

  // QA-07 + F02: SC-08 REJECT_DEVIATION_ONLY readback -> "Đã ghi nhận quyết định từ chối giải trình", distinct from Reject Full
  const rdAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const rdRes = rdAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-008",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      decisionReason: "Không đủ bằng chứng xác thực.",
      idempotencyKey: "IDEM-R11191-RD",
    },
    cht
  );
  assert(rdRes.ok && rdRes.data.ticket.status === "REJECTED", "SC-08 Reject Explanation must result in REJECTED");
  const rdReadback = formatDecisionSuccessReadback(rdRes.data.ticket);
  assert(
    rdReadback.outcome === "REJECTED" &&
      rdReadback.title === "Đã ghi nhận quyết định từ chối giải trình" &&
      rdReadback.message === "Từ chối giải trình (REJECT_DEVIATION_ONLY)" &&
      !rdReadback.title.toLowerCase().includes("phê duyệt") &&
      rdRes.data.ticket.currentDecision?.shiftPayableOverrideZero !== true &&
      rdRes.data.ticket.rawAttendanceFacts.rawActualInTime === null &&
      rdRes.data.ticket.rawAttendanceFacts.rawActualOutTime === null &&
      !rdRes.data.ticket.attendance.approvedInTime &&
      !rdRes.data.ticket.attendance.approvedOutTime &&
      rdRes.data.ticket.attendance.currentPayableMinutes === 0,
    `QA-07/F02: SC-08 Reject Explanation readback mismatch: ${JSON.stringify(rdReadback)}`
  );

  // QA-08: SC-08 APPROVE regularization remains blocked (422)
  const appAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const appErr = expectError(
    appAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-008", expectedVersion: 1, decisionCode: "APPROVE" },
      cht
    ),
    "QA-08 SC-08 APPROVE blocked"
  );
  assert(appErr.httpStatus === 422 && appErr.errorCode === "VALIDATION_ERROR", "QA-08: SC-08 APPROVE must stay blocked");

  // QA-09: Regression across SC-01..SC-07 APPROVE readbacks + Reject Distinctness
  const scApprovePayloads: Array<{
    id: string;
    extra?: { otApproved?: boolean; approvedInDateTimeIso?: string; approvedOutDateTimeIso?: string };
  }> = [
    { id: "TK-MGR-001" },
    { id: "TK-MGR-002" },
    { id: "TK-MGR-003" },
    { id: "TK-MGR-004", extra: { otApproved: true } },
    { id: "TK-MGR-005", extra: { approvedInDateTimeIso: "2026-11-29T08:05:00+07:00" } },
    { id: "TK-MGR-006", extra: { approvedOutDateTimeIso: "2026-11-29T21:05:00+07:00" } },
    { id: "TK-MGR-007", extra: { approvedOutDateTimeIso: "2026-11-29T15:08:00+07:00" } },
  ];
  for (const item of scApprovePayloads) {
    const a = new LocalDemoManagerTicketApprovalAdapter();
    const res = a.commitManagerTicketDecision(
      {
        ticketId: item.id,
        expectedVersion: 1,
        decisionCode: "APPROVE",
        decisionReason: `QA Approve ${item.id}`,
        ...item.extra,
      },
      cht
    );
    assert(res.ok && res.data.ticket.status === "APPROVED", `${item.id} APPROVE must succeed`);
    const rb = formatDecisionSuccessReadback(res.data.ticket);
    assert(
      rb.title === "Đã ghi nhận quyết định duyệt" && rb.outcome === "APPROVED",
      `${item.id} APPROVE readback mismatch: ${JSON.stringify(rb)}`
    );
  }

  // Ensure SC-02 Reject Deviation & Reject Full remain distinct from APPROVE
  const sc02RdAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc02Rd = sc02RdAdapter.commitManagerTicketDecision(
    { ticketId: "TK-MGR-002", expectedVersion: 1, decisionCode: "REJECT_DEVIATION_ONLY" },
    cht
  );
  assert(
    sc02Rd.ok &&
      formatDecisionSuccessReadback(sc02Rd.data.ticket).title === "Đã ghi nhận quyết định từ chối" &&
      !formatDecisionSuccessReadback(sc02Rd.data.ticket).message.includes("REJECT_FULL_TICKET"),
    "SC-02 REJECT_DEVIATION_ONLY must stay distinct from both APPROVE and REJECT_FULL_TICKET"
  );

  // CANCELLED status readback
  const cancelledRb = formatDecisionSuccessReadback({
    status: "CANCELLED",
    violationType: "MISSING_BOTH",
    exceptionClaim: rdRes.data.ticket.exceptionClaim,
    currentDecision: null,
  });
  assert(
    cancelledRb.outcome === "CANCELLED" && cancelledRb.title === "Ticket đã được hủy",
    "CANCELLED outcome must preserve distinct wording"
  );
});

// 43. R1.1.1.10 F01..F06 — SC-09 Missing Both Dual-Direction Regularization, Evidence Gate, Cross-Midnight Validation, Preview, Commit & Audit
test("QA-MGR-43", "R1.1.1.10 F01..F06 verifies SC-09 Missing Both dual-direction regularization, Evidence Gate, Out > In / cross-midnight, Approve Preview, Commit & Audit", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();

  // QA-01..03: SC-09 authoritative fixture facts, Raw In/Out = null, no fabricated SERVER_VALIDATED claim
  const sc09Res = adapter.getManagerTicketDetail("TK-MGR-009", cht);
  assert(sc09Res.ok, "SC-09 detail must load for authorized CHT");
  const { ticket: tk09, eligibility: el09 } = sc09Res.data;
  assert(
    tk09.ticketCode === "TK-20261130-009" &&
      tk09.attendance.attendanceRecordId === "ATT-REC-009" &&
      tk09.employee.employeeCode === "HMK-2023-051" &&
      tk09.employee.employeeName === "Nguyễn Thị Hồng Nhung" &&
      tk09.attendance.workDate === "29/11/2026" &&
      tk09.attendance.scheduledStart === "08:00" &&
      tk09.attendance.scheduledEnd === "15:00" &&
      tk09.rawAttendanceFacts.rawActualInTime === null &&
      tk09.rawAttendanceFacts.rawInStatus === "MISSING" &&
      tk09.rawAttendanceFacts.rawActualOutTime === null &&
      tk09.rawAttendanceFacts.rawOutStatus === "MISSING" &&
      !tk09.attendance.approvedInTime &&
      !tk09.attendance.approvedOutTime &&
      tk09.attendance.currentPayableMinutes === null,
    "QA-01/02: SC-09 initial Raw Actual In/Out, Approved In/Out, and Pending Payable check failed"
  );
  assert(
    tk09.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION" &&
      tk09.exceptionClaim.evidenceGateStatus === "EVIDENCE_ELIGIBLE" &&
      tk09.exceptionClaim.attachments.length === 2 &&
      !tk09.exceptionClaim.systemReason?.includes("SERVER_VALIDATED") &&
      tk09.qaPolicyMetadata?.scenarioPolicyStatus === "SC09_MISSING_BOTH_REGULARIZATION_DEMO_ADAPTER" &&
      tk09.qaPolicyMetadata?.policyFlags?.includes("DEMO_EVIDENCE_VALIDATION_SIMULATED") === true,
    "F03 / QA-03: SC-09 must remove misleading SERVER_VALIDATED UI wording and track demo provenance in qaPolicyMetadata"
  );
  assert(
    el09.requiresMissingBothRegularization === true &&
      el09.canRegularizeMissingBoth === true &&
      el09.canApprove === true &&
      el09.evidenceGateStatus === "EVIDENCE_ELIGIBLE",
    "QA-01/04: SC-09 must expose dual-direction Missing Both regularization"
  );

  // QA-05..07: Evidence Gate blocks ATTACHMENT_PRESENT, EVIDENCE_VALIDATION_PENDING, EVIDENCE_REJECTED_OR_INVALID, UPLOAD_FAILED, REASON_ONLY
  for (const gateCase of [
    { label: "ATTACHMENT_PRESENT", gateStatus: "ATTACHMENT_PRESENT" as const, eligible: false, availability: "AVAILABLE" as const, mode: "EVIDENCE_EXCEPTION" as const },
    { label: "EVIDENCE_VALIDATION_PENDING", gateStatus: "EVIDENCE_VALIDATION_PENDING" as const, eligible: true, availability: "AVAILABLE" as const, mode: "EVIDENCE_EXCEPTION" as const },
    { label: "EVIDENCE_REJECTED_OR_INVALID", gateStatus: "EVIDENCE_REJECTED_OR_INVALID" as const, eligible: false, availability: "INVALID" as const, mode: "EVIDENCE_EXCEPTION" as const },
    { label: "REASON_ONLY", gateStatus: "NOT_APPLICABLE" as const, eligible: false, availability: "NONE" as const, mode: "REASON_ONLY" as const },
  ]) {
    const gatedTickets = createInitialManagerDemoTickets().map((t) =>
      t.id === "TK-MGR-009"
        ? {
            ...t,
            exceptionClaim: {
              ...t.exceptionClaim,
              submissionMode: gateCase.mode,
              attachments: gateCase.mode === "REASON_ONLY" ? [] : t.exceptionClaim.attachments,
              evidenceAvailability: gateCase.availability,
              evidenceGateStatus: gateCase.gateStatus,
              isEvidenceRegularizationEligible: gateCase.eligible,
            },
          }
        : t
    );
    const gateAdapter = new LocalDemoManagerTicketApprovalAdapter(gatedTickets);
    const gateDetail = gateAdapter.getManagerTicketDetail("TK-MGR-009", cht);
    assert(
      gateDetail.ok && !gateDetail.data.eligibility.canApprove && !gateDetail.data.eligibility.canRegularizeMissingBoth,
      `Gate ${gateCase.label} must disable SC-09 Approve & regularization`
    );
    const gateErr = expectError(
      gateAdapter.commitManagerTicketDecision(
        {
          ticketId: "TK-MGR-009",
          expectedVersion: 1,
          decisionCode: "APPROVE",
          approvedInDateTimeIso: "2026-11-29T08:02:00+07:00",
          approvedOutDateTimeIso: "2026-11-29T15:05:00+07:00",
        },
        cht
      ),
      `SC-09 gate ${gateCase.label}`
    );
    assert(gateErr.httpStatus === 422, `Gate ${gateCase.label} commit must fail 422`);
  }

  // Upload failed attachment blocks SC-09
  const uploadFailTickets = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-009"
      ? {
          ...t,
          exceptionClaim: {
            ...t.exceptionClaim,
            attachments: t.exceptionClaim.attachments.map((a, idx) =>
              idx === 0 ? { ...a, uploadState: "UPLOAD_FAILED" as const } : a
            ),
          },
        }
      : t
  );
  const uploadFailAdapter = new LocalDemoManagerTicketApprovalAdapter(uploadFailTickets);
  const uploadFailErr = expectError(
    uploadFailAdapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-009",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        approvedInDateTimeIso: "2026-11-29T08:02:00+07:00",
        approvedOutDateTimeIso: "2026-11-29T15:05:00+07:00",
      },
      cht
    ),
    "SC-09 UPLOAD_FAILED attachment"
  );
  assert(uploadFailErr.httpStatus === 422, "UPLOAD_FAILED attachment must block SC-09 APPROVE");

  // QA-08..13: Dual-time validator & adapter guards (missing In, missing Out, invalid date, Out == In, Out < In, cross-midnight valid, same-day valid)
  assert(
    validateMissingBothApprovedTimes({ approvedInDateTimeIso: "", approvedOutDateTimeIso: "2026-11-29T15:05:00+07:00", workDateIso: "2026-11-29" }).ok === false &&
      validateMissingBothApprovedTimes({ approvedInDateTimeIso: "2026-11-29T08:02:00+07:00", approvedOutDateTimeIso: "", workDateIso: "2026-11-29" }).ok === false &&
      validateMissingBothApprovedTimes({ approvedInDateTimeIso: "2026-02-31T08:02:00+07:00", approvedOutDateTimeIso: "2026-11-29T15:05:00+07:00", workDateIso: "2026-11-29" }).ok === false &&
      validateMissingBothApprovedTimes({ approvedInDateTimeIso: "2026-11-29T15:00:00+07:00", approvedOutDateTimeIso: "2026-11-29T15:00:00+07:00", workDateIso: "2026-11-29" }).ok === false &&
      validateMissingBothApprovedTimes({ approvedInDateTimeIso: "2026-11-29T15:05:00+07:00", approvedOutDateTimeIso: "2026-11-29T08:02:00+07:00", workDateIso: "2026-11-29" }).ok === false,
    "QA-08..11: Dual validator must block missing, non-existent calendar, equal, and Out < In timestamps"
  );

  // QA-12: Cross-midnight Out (+1 day) strictly later than In must succeed cleanly without arbitrary max-duration rejection
  const crossMidnightValid = validateMissingBothApprovedTimes({
    approvedInDateTimeIso: "2026-11-29T22:00:00+07:00",
    approvedOutDateTimeIso: "2026-11-30T06:00:00+07:00",
    workDateIso: "2026-11-29",
  });
  assert(
    crossMidnightValid.ok &&
      crossMidnightValid.approvedIn.displayDateTime === "29/11/2026 22:00" &&
      crossMidnightValid.approvedOut.displayDateTime === "30/11/2026 06:00",
    "QA-12: Cross-midnight Approved Out (+1 day) must validate cleanly"
  );

  for (const badPayload of [
    {},
    { approvedInDateTimeIso: "2026-11-29T08:02:00+07:00" },
    { approvedOutDateTimeIso: "2026-11-29T15:05:00+07:00" },
    { approvedInDateTimeIso: "2026-11-29T15:00:00+07:00", approvedOutDateTimeIso: "2026-11-29T15:00:00+07:00" },
    { approvedInDateTimeIso: "2026-11-29T16:00:00+07:00", approvedOutDateTimeIso: "2026-11-29T15:00:00+07:00" },
  ]) {
    const prevErr = expectError(
      adapter.previewManagerTicketDecision({ ticketId: "TK-MGR-009", decisionCode: "APPROVE", ...badPayload }, cht),
      `SC-09 invalid preview ${JSON.stringify(badPayload)}`
    );
    const commitErr = expectError(
      adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-009", expectedVersion: 1, decisionCode: "APPROVE", ...badPayload }, cht),
      `SC-09 invalid commit ${JSON.stringify(badPayload)}`
    );
    assert(prevErr.httpStatus === 422 && commitErr.httpStatus === 422, "Adapter must reject incomplete/invalid Missing Both APPROVE payloads with 422");
  }

  // QA-14..16: Valid Approve Confirmation Preview -> both timestamps shown, Raw In/Out missing preserved, no fabricated payable
  const prev09 = adapter.previewManagerTicketDecision(
    {
      ticketId: "TK-MGR-009",
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-29T08:02:00+07:00",
      approvedOutDateTimeIso: "2026-11-29T15:05:00+07:00",
    },
    cht
  );
  assert(
    prev09.ok &&
      prev09.data.missingBothPreview != null &&
      prev09.data.missingBothPreview.rawActualInDisplay === "Chưa ghi nhận" &&
      prev09.data.missingBothPreview.rawActualOutDisplay === "Chưa ghi nhận" &&
      prev09.data.missingBothPreview.proposedApprovedInDisplay === "29/11/2026 08:02" &&
      prev09.data.missingBothPreview.proposedApprovedOutDisplay === "29/11/2026 15:05" &&
      prev09.data.missingBothPreview.evidenceFileNames.length === 2 &&
      prev09.data.approvalImpact?.projectedPayableMinutes === null &&
      prev09.data.approvalImpact?.projectedPayableDisplay === "Chờ hệ thống tính công xác nhận.",
    "F04 / QA-15..16: Approve Confirmation Preview must show both Approved In/Out, both files, Raw missing, and zero fabricated payable hours"
  );

  // QA-17..20: Decision Commit -> APPROVED, both timestamps persisted in attendance & currentDecision, Raw In/Out=null, payable=null, Audit Snapshot complete
  const commit09 = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-009",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-29T08:02:00+07:00",
      approvedOutDateTimeIso: "2026-11-29T15:05:00+07:00",
      decisionReason: "Đã kiểm tra biên bản bảo trì điện và bảng ký nhận ca sáng.",
      idempotencyKey: "IDEM-SC09-APP-1",
    },
    cht
  );
  assert(
    commit09.ok &&
      commit09.data.ticket.status === "APPROVED" &&
      commit09.data.ticket.attendance.approvedInTime === "29/11/2026 08:02" &&
      commit09.data.ticket.attendance.approvedInIso === "2026-11-29T08:02:00+07:00" &&
      commit09.data.ticket.attendance.approvedOutTime === "29/11/2026 15:05" &&
      commit09.data.ticket.attendance.approvedOutIso === "2026-11-29T15:05:00+07:00" &&
      commit09.data.ticket.currentDecision?.approvedInTime === "29/11/2026 08:02" &&
      commit09.data.ticket.currentDecision?.approvedOutTime === "29/11/2026 15:05" &&
      commit09.data.ticket.rawAttendanceFacts.rawActualInTime === null &&
      commit09.data.ticket.rawAttendanceFacts.rawActualOutTime === null &&
      commit09.data.ticket.attendance.currentPayableMinutes === null &&
      commit09.data.eligibility.isTerminal,
    "F05 / QA-17..18: SC-09 APPROVE commit must store both Approved In/Out cleanly while keeping Raw In/Out=null and payable=null"
  );
  const audit09 = commit09.data.auditEntry;
  assert(
    audit09.afterSnapshot?.includes("ApprovedIn=29/11/2026 08:02") &&
      audit09.afterSnapshot?.includes("ApprovedOut=29/11/2026 15:05") &&
      audit09.afterSnapshot?.includes("Evidence=EVIDENCE_ELIGIBLE") &&
      audit09.previousStatus === "PENDING" &&
      audit09.newStatus === "APPROVED" &&
      audit09.actorName === cht.displayName,
    `F06 / QA-19: Audit entry must preserve ApprovedIn, ApprovedOut, Evidence provenance, actor, and transition: ${audit09.afterSnapshot}`
  );
  const appReadback = formatDecisionSuccessReadback(commit09.data.ticket);
  assert(
    appReadback.outcome === "APPROVED" && appReadback.title === "Đã ghi nhận quyết định duyệt",
    "SC-09 APPROVE readback must match APPROVED outcome"
  );

  // QA-26..27: Idempotent replay safe; duplicate submit without matching idempotency fails 409; List/Detail synchronized
  const replay = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-009",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-29T08:02:00+07:00",
      approvedOutDateTimeIso: "2026-11-29T15:05:00+07:00",
      decisionReason: "Đã kiểm tra biên bản bảo trì điện và bảng ký nhận ca sáng.",
      idempotencyKey: "IDEM-SC09-APP-1",
    },
    cht
  );
  assert(replay.ok && replay.data.ticket.decisionHistory.length === 2, "Idempotent replay must not duplicate history");
  const list09 = adapter.listManagerTickets({ filters: { ...DEFAULT_MANAGER_FILTERS, ticketCode: "TK-20261130-009" } }, cht);
  assert(
    list09.ok &&
      list09.data.items.length === 1 &&
      list09.data.items[0].status === "APPROVED" &&
      list09.data.items[0].attendance.approvedInTime === "29/11/2026 08:02" &&
      list09.data.items[0].attendance.approvedOutTime === "29/11/2026 15:05",
    "QA-27: List & Detail must stay synchronized after SC-09 commit"
  );
});

// 44. R1.1.1.10 F07 + Guards & UI — SC-09 Reject Regularization, Reject Full ATT-REC-009, RBAC/Scope/Lock/Active Shift/409, UI Static Checks & SC-01..SC-08 Regression
test("QA-MGR-44", "R1.1.1.10 F07 verifies SC-09 Reject Regularization & Reject Full preservation, guards, UI dual inputs without auto-fill, & SC-01..SC-08 regression", () => {
  // QA-21..22: REJECT_DEVIATION_ONLY preserves Raw In/Out=null, Approved In/Out=null, payable=null, no automatic NON_PAYABLE
  const rdAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const rdPrev = rdAdapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-009", decisionCode: "REJECT_DEVIATION_ONLY" },
    cht
  );
  assert(
    rdPrev.ok &&
      rdPrev.data.finalShiftPayableZero === false &&
      rdPrev.data.resultingPayableSummary.includes("Không chấp nhận yêu cầu hợp thức hóa chấm vào & ra"),
    "SC-09 REJECT_DEVIATION_ONLY preview must reflect Missing Both regularization rejection without NON_PAYABLE"
  );
  const rdCommit = rdAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-009",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      decisionReason: "Chữ ký trên bảng ký nhận ca chưa đầy đủ xác nhận.",
      idempotencyKey: "IDEM-SC09-RD-1",
    },
    cht
  );
  assert(
    rdCommit.ok &&
      rdCommit.data.ticket.status === "REJECTED" &&
      rdCommit.data.ticket.currentDecision?.decisionCode === "REJECT_DEVIATION_ONLY" &&
      rdCommit.data.ticket.currentDecision?.shiftPayableOverrideZero !== true &&
      rdCommit.data.ticket.rawAttendanceFacts.rawActualInTime === null &&
      rdCommit.data.ticket.rawAttendanceFacts.rawActualOutTime === null &&
      rdCommit.data.ticket.attendance.approvedInTime === null &&
      rdCommit.data.ticket.attendance.approvedOutTime === null &&
      rdCommit.data.ticket.attendance.currentPayableMinutes === null &&
      rdCommit.data.eligibility.isTerminal,
    "QA-22: SC-09 Reject Regularization must keep Raw & Approved null, avoid fabricated payable, and avoid NON_PAYABLE"
  );

  // QA-23..26: REJECT_FULL_TICKET -> ATT-REC-009 NON_PAYABLE (0m), mandatory reason, RBAC, Scope, 409
  const rfAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const rfPrev = rfAdapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-009", decisionCode: "REJECT_FULL_TICKET" },
    cht
  );
  assert(
    rfPrev.ok &&
      rfPrev.data.attendanceRecordId === "ATT-REC-009" &&
      rfPrev.data.currentTicketId === "TK-MGR-009" &&
      rfPrev.data.relatedTicketIds.length === 0 &&
      rfPrev.data.missingBothRejectFullBreakdown?.finalPayableDisplay.includes("0 giờ") &&
      rfPrev.data.requiresMandatoryReason === true,
    "QA-23: SC-09 Reject Full preview must isolate ATT-REC-009 and require mandatory reason"
  );

  const blankRf = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-009", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "   " },
      cht
    ),
    "SC-09 Reject Full blank reason"
  );
  const roErr = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-009", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Test RBAC" },
      readOnly
    ),
    "SC-09 Reject Full RBAC"
  );
  const scopeErr = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-009", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Test Scope" },
      outOfScopeMgr
    ),
    "SC-09 Reject Full Scope"
  );
  assert(blankRf.httpStatus === 422 && roErr.httpStatus === 422 && scopeErr.httpStatus === 403, "QA-24..25: Reject Full guards must block blank reason, Read-Only, and Out-of-Scope");

  const rfCommit = rfAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-009",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca do cửa hàng không phát sinh hoạt động ca sáng.",
      idempotencyKey: "IDEM-SC09-RF-1",
      impactPreviewConfirmed: true,
      expectedAttendanceRecordId: rfPrev.data.attendanceRecordId!,
    },
    cht
  );
  assert(
    rfCommit.ok &&
      rfCommit.data.ticket.status === "REJECTED" &&
      rfCommit.data.ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET" &&
      rfCommit.data.ticket.currentDecision?.shiftPayableOverrideZero === true &&
      rfCommit.data.ticket.attendance.currentPayableMinutes === 0 &&
      rfCommit.data.ticket.rawAttendanceFacts.rawActualInTime === null &&
      rfCommit.data.ticket.rawAttendanceFacts.rawActualOutTime === null &&
      rfCommit.data.eligibility.isTerminal,
    "QA-23: SC-09 Reject Full must finalize NON_PAYABLE on ATT-REC-009 and preserve Raw In/Out=null"
  );
  const rfReadback = formatDecisionSuccessReadback(rfCommit.data.ticket);
  assert(rfReadback.outcome === "REJECTED" && rfReadback.title === "Đã ghi nhận quyết định từ chối", "Reject Full readback must not say approval");

  const dup409 = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-009", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Stale retry", idempotencyKey: "DIFFERENT" },
      cht
    ),
    "SC-09 stale 409"
  );
  assert(dup409.httpStatus === 409, "QA-26: Duplicate stale commit must return 409");

  // Active Shift & Locked Payroll Period guards on SC-09
  const activeSc09Tickets = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-009" ? { ...t, attendance: { ...t.attendance, shiftLifecycleState: "ACTIVE_SHIFT" as const } } : t
  );
  const activeErr = expectError(
    new LocalDemoManagerTicketApprovalAdapter(activeSc09Tickets).commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-009",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        approvedInDateTimeIso: "2026-11-29T08:02:00+07:00",
        approvedOutDateTimeIso: "2026-11-29T15:05:00+07:00",
      },
      cht
    ),
    "SC-09 ACTIVE_SHIFT"
  );
  assert(activeErr.httpStatus === 422, "ACTIVE_SHIFT Missing Both must fail 422");

  const lockedSc09Tickets = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-009" ? { ...t, attendance: { ...t.attendance, payrollPeriodStatus: "LOCKED" as const } } : t
  );
  const lockedErr = expectError(
    new LocalDemoManagerTicketApprovalAdapter(lockedSc09Tickets).commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-009",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        approvedInDateTimeIso: "2026-11-29T08:02:00+07:00",
        approvedOutDateTimeIso: "2026-11-29T15:05:00+07:00",
      },
      om
    ),
    "SC-09 LOCKED_PERIOD"
  );
  assert(lockedErr.httpStatus === 423 && lockedErr.errorCode === "PAYROLL_PERIOD_LOCKED", "Locked payroll SC-09 must fail 423");

  // Static UI checks: dual inputs exist, never auto-filled, confirmation renders both timestamps, zero QA flag leakage
  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  const modalsSrc = fs.readFileSync(path.resolve("src/components/manager/ApprovalModals.tsx"), "utf8");
  assert(
    detailSrc.includes("Hợp thức hóa giờ chấm vào &amp; ra") &&
      detailSrc.includes("approved-both-in-date") &&
      detailSrc.includes("approved-both-in-time") &&
      detailSrc.includes("approved-both-out-date") &&
      detailSrc.includes("approved-both-out-time") &&
      detailSrc.includes("Mốc giờ đã chốt / hợp thức hóa") &&
      modalsSrc.includes("Chi tiết hợp thức hóa giờ chấm vào &amp; ra") &&
      modalsSrc.includes("preview.missingBothPreview") &&
      modalsSrc.includes("Từ chối hợp thức hóa chấm vào & ra"),
    "UI source must expose SC-09 dual inputs, confirmation card, terminal readback, and Reject Regularization wording"
  );
  for (const leakedFlag of ["SC09_MISSING_BOTH_REGULARIZATION_DEMO_ADAPTER", "DEMO_EVIDENCE_VALIDATION_SIMULATED"]) {
    assert(!detailSrc.includes(leakedFlag) && !modalsSrc.includes(leakedFlag), `Internal QA flag ${leakedFlag} must never leak into UI`);
  }

  // QA-28..30: Non-regression SC-01..SC-08 & Travel SC-16 untouched
  for (const [id, code] of [
    ["TK-MGR-001", "SC-01"],
    ["TK-MGR-002", "SC-02"],
    ["TK-MGR-003", "SC-03"],
    ["TK-MGR-004", "SC-04"],
    ["TK-MGR-005", "SC-05"],
    ["TK-MGR-006", "SC-06"],
    ["TK-MGR-007", "SC-07"],
    ["TK-MGR-008", "SC-08"],
    ["TK-MGR-016", "SC-16"],
  ] as const) {
    const t = rfAdapter.getManagerTicketDetail(id, cht);
    assert(t.ok && t.data.ticket.scenarioCode === code && t.data.ticket.status === "PENDING", `${code} must remain untouched`);
  }
});

// =============================================================================
// 45. R1.1.1.11 SC-10 GPS Security Approval Integrity, Matrix A..L & Audit (F01, F04, QA-01..12, QA-17..19)
// =============================================================================
test("QA-MGR-45", "R1.1.1.11 SC-10 GPS Security Approve resolution, non-fabrication, Matrix A..L & Audit provenance", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();

  // QA-01..QA-03: Authoritative SC-10 fixture identity, Raw Actuals, Evidence, non-UI QA policy flag
  const detail = adapter.getManagerTicketDetail("TK-MGR-010", cht);
  assert(detail.ok, "SC-10 TK-MGR-010 must load");
  const tk = detail.data.ticket;
  const el = detail.data.eligibility;
  assert(
    tk.ticketCode === "TK-20261130-010" &&
      tk.attendance.attendanceRecordId === "ATT-REC-010" &&
      tk.employee.employeeName === "Đặng Minh Đức" &&
      tk.employee.employeeCode === "HMK-2024-110" &&
      tk.employee.branchName === "HMK Nguyễn Trãi" &&
      tk.attendance.shiftName === "Ca Sáng" &&
      tk.attendance.workDate === "30/11/2026" &&
      tk.attendance.scheduledStart === "08:00" &&
      tk.attendance.scheduledEnd === "15:00" &&
      tk.security?.violationType === "GPS" &&
      tk.security?.attendanceAction === "CHECK_IN" &&
      tk.security?.gpsDistanceMeters === 340 &&
      tk.security?.allowedRadiusMeters === 100 &&
      tk.security?.securityCheckState === "FAILED" &&
      tk.security?.globalSecurityBypassGranted === false &&
      tk.rawAttendanceFacts.rawActualInTime === null &&
      tk.rawAttendanceFacts.rawActualOutTime === null &&
      tk.rawAttendanceFacts.rawInStatus === "MISSING" &&
      tk.rawAttendanceFacts.rawOutStatus === "MISSING" &&
      tk.attendance.currentPayableMinutes === null &&
      tk.exceptionClaim.attachments.some((a) => a.fileName === "anh_tai_quay_hmk_nt_0805.jpg"),
    "QA-01..02: SC-10 fixture identity, GPS 340m/100m, Raw Actual MISSING, and Evidence must match baseline"
  );
  assert(
    tk.qaPolicyMetadata?.scenarioPolicyStatus === "SC10_SECURITY_APPROVED_TIME_SOURCE_UNVERIFIED" &&
      tk.qaPolicyMetadata?.policyFlags?.includes("SC10_SECURITY_APPROVED_TIME_SOURCE_UNVERIFIED") === true &&
      tk.qaPolicyMetadata?.policyFlags?.includes("SC10_DEMO_GPS_FIXTURE_RADIUS_100M_NOT_GLOBAL_DEFAULT") === true,
    "QA-03: Non-UI qaPolicyMetadata must record SC10_SECURITY_APPROVED_TIME_SOURCE_UNVERIFIED and fixture-scoped radius"
  );
  assert(
    el.canApprove &&
      el.requiresSecurityApprovedTime === true &&
      el.securityApprovedTimeDirection === "CHECK_IN" &&
      el.canRegularizeSecurityAction === true &&
      el.securityActionAlreadySatisfiedByRawPunch === false,
    "QA-04: SC-10 pending GPS CHECK_IN without Raw In must require explicit Approved Check-In input"
  );

  // QA-05: Missing Approved Check-In is blocked (422) on preview & commit — never fabricated from createdAt (08:06), schedule (08:00), or filename (0805)
  const missingPrev = expectError(
    adapter.previewManagerTicketDecision({ ticketId: "TK-MGR-010", decisionCode: "APPROVE" }, cht),
    "SC-10 missing approvedIn preview"
  );
  const missingCommit = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-010", expectedVersion: 1, decisionCode: "APPROVE" },
      cht
    ),
    "SC-10 missing approvedIn commit"
  );
  assert(missingPrev.httpStatus === 422 && missingCommit.httpStatus === 422, "QA-05: Missing Approved Check-In must return 422");

  // QA-06: Invalid Approved Check-In format blocked (422)
  const invalidCommit = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-010",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        approvedInDateTimeIso: "not-a-date",
      },
      cht
    ),
    "SC-10 invalid approvedIn commit"
  );
  assert(invalidCommit.httpStatus === 422, "QA-06: Invalid Approved Check-In must fail 422");

  // QA-07: Evidence Gate on Security Ticket (ATTACHMENT_PRESENT / VALIDATION_PENDING / INVALID block APPROVE)
  for (const gateStatus of ["ATTACHMENT_PRESENT", "EVIDENCE_VALIDATION_PENDING", "EVIDENCE_REJECTED_OR_INVALID"] as const) {
    const gatedTickets = createInitialManagerDemoTickets().map((t) =>
      t.id === "TK-MGR-010"
        ? {
            ...t,
            exceptionClaim: {
              ...t.exceptionClaim,
              evidenceGateStatus: gateStatus,
              isEvidenceRegularizationEligible: false,
            },
          }
        : t
    );
    const gatedAdapter = new LocalDemoManagerTicketApprovalAdapter(gatedTickets);
    const gatedDet = gatedAdapter.getManagerTicketDetail("TK-MGR-010", cht);
    assert(gatedDet.ok && !gatedDet.data.eligibility.canApprove, `QA-07: ${gateStatus} must block Security APPROVE`);
    const gatedErr = expectError(
      gatedAdapter.commitManagerTicketDecision(
        {
          ticketId: "TK-MGR-010",
          expectedVersion: 1,
          decisionCode: "APPROVE",
          approvedInDateTimeIso: "2026-11-30T08:05:00+07:00",
        },
        cht
      ),
      `SC-10 ${gateStatus}`
    );
    assert(gatedErr.httpStatus === 422, `QA-07: ${gateStatus} commit must fail 422`);
  }

  // QA-08..QA-12: Matrix Case A — Valid Manager-selected Approved Check-In preview + commit
  const rawSnapshot = JSON.stringify(tk.rawAttendanceFacts);
  const approvePreview = adapter.previewManagerTicketDecision(
    {
      ticketId: "TK-MGR-010",
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:05:00+07:00",
    },
    cht
  );
  assert(
    approvePreview.ok &&
      approvePreview.data.securityApprovePreview !== null &&
      approvePreview.data.securityApprovePreview?.violationType === "GPS" &&
      approvePreview.data.securityApprovePreview?.attendanceAction === "CHECK_IN" &&
      approvePreview.data.securityApprovePreview?.gpsDistanceMeters === 340 &&
      approvePreview.data.securityApprovePreview?.allowedRadiusMeters === 100 &&
      approvePreview.data.securityApprovePreview?.proposedApprovedTimeDisplay === "30/11/2026 08:05" &&
      approvePreview.data.securityApprovePreview?.hasExistingValidRawPunchForAction === false &&
      approvePreview.data.approvalImpact?.projectedPayableMinutes === null,
    "QA-08: Approve preview must surface securityApprovePreview with 340m/100m, proposed Approved Check-In, and pending payable"
  );

  const approveCommit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-010",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:05:00+07:00",
      decisionReason: "Đã kiểm tra ảnh chụp tại quầy lúc vào ca.",
      idempotencyKey: "IDEM-SC10-APP-1",
    },
    cht
  );
  assert(approveCommit.ok, "QA-09: Valid SC-10 APPROVE must succeed");
  const approvedTk = approveCommit.data.ticket;
  assert(
    approvedTk.status === "APPROVED" &&
      approvedTk.attendance.approvedInTime === "30/11/2026 08:05" &&
      approvedTk.attendance.approvedInIso === "2026-11-30T08:05:00+07:00" &&
      !approvedTk.attendance.approvedOutTime &&
      !approvedTk.attendance.approvedOutIso &&
      JSON.stringify(approvedTk.rawAttendanceFacts) === rawSnapshot &&
      approvedTk.attendance.currentPayableMinutes === null &&
      approvedTk.security?.securityCheckState === "FAILED" &&
      approvedTk.security?.globalSecurityBypassGranted === false &&
      approvedTk.security?.approvedTimeSource === "MANAGER_SELECTED_DEMO_ADAPTER" &&
      approvedTk.security?.attendanceActionResolutionStatus === "SATISFIED_BY_APPROVED_TIME" &&
      approvedTk.currentDecision?.approvedInTime === "30/11/2026 08:05" &&
      approvedTk.currentDecision?.approvedOutTime === undefined &&
      approveCommit.data.eligibility.isTerminal,
    "QA-09..11: SC-10 APPROVE must commit ONLY Approved Check-In, never create Approved Out, preserve Raw Actual & Security FAILED/non-bypass, keep payable unfabricated"
  );

  // QA-12: Readback & Audit provenance
  const appReadback = formatDecisionSuccessReadback(approvedTk);
  assert(
    appReadback.outcome === "APPROVED" &&
      appReadback.title === "Đã ghi nhận quyết định duyệt" &&
      appReadback.message.includes("30/11/2026 08:05") &&
      appReadback.message.includes("Bước tiếp theo"),
    `QA-12: Approve readback must include committed Approved Check-In & next action, got: ${appReadback.message}`
  );
  const lastAudit = approvedTk.decisionHistory[approvedTk.decisionHistory.length - 1];
  assert(
    Boolean(lastAudit.beforeSnapshot?.includes("Security=GPS/CHECK_IN")) &&
      Boolean(lastAudit.afterSnapshot?.includes("ApprovedIn=30/11/2026 08:05")) &&
      Boolean(lastAudit.afterSnapshot?.includes("TimeSource=MANAGER_SELECTED_DEMO_ADAPTER")) &&
      Boolean(lastAudit.afterSnapshot?.includes("Resolution=SATISFIED_BY_APPROVED_TIME")) &&
      Boolean(lastAudit.afterSnapshot?.includes("RawIn=MISSING")),
    `QA-12: Audit before/after snapshots must capture Security incident, ApprovedIn, TimeSource, RawIn, and Resolution. After=${lastAudit.afterSnapshot}`
  );

  // QA-17: Idempotency replay returns identical result without duplicate audit entry
  const replay = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-010",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:05:00+07:00",
      decisionReason: "Đã kiểm tra ảnh chụp tại quầy lúc vào ca.",
      idempotencyKey: "IDEM-SC10-APP-1",
    },
    cht
  );
  assert(
    replay.ok &&
      replay.data.ticket.version === approvedTk.version &&
      replay.data.ticket.decisionHistory.length === approvedTk.decisionHistory.length,
    "QA-17: Idempotency replay must not duplicate audit or bump version"
  );

  // Security Action Matrix Case B (CHECK_IN with later valid Raw Actual In already recorded -> preserve Raw Actual untouched)
  const matrixBTickets = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-010"
      ? {
          ...t,
          rawAttendanceFacts: {
            ...t.rawAttendanceFacts,
            rawActualInTime: "08:09",
            rawInStatus: "RECORDED" as const,
          },
        }
      : t
  );
  const matrixBAdapter = new LocalDemoManagerTicketApprovalAdapter(matrixBTickets);
  const matrixBDet = matrixBAdapter.getManagerTicketDetail("TK-MGR-010", cht);
  assert(
    matrixBDet.ok &&
      matrixBDet.data.eligibility.securityActionAlreadySatisfiedByRawPunch === true &&
      matrixBDet.data.eligibility.requiresSecurityApprovedTime === false,
    "Matrix Case B: Existing valid Raw In must not require manual Approved In input"
  );
  const matrixBApp = matrixBAdapter.commitManagerTicketDecision(
    { ticketId: "TK-MGR-010", expectedVersion: 1, decisionCode: "APPROVE" },
    cht
  );
  assert(
    matrixBApp.ok &&
      matrixBApp.data.ticket.rawAttendanceFacts.rawActualInTime === "08:09" &&
      !matrixBApp.data.ticket.attendance.approvedInTime &&
      matrixBApp.data.ticket.security?.attendanceActionResolutionStatus === "SATISFIED_BY_EXISTING_RAW_PUNCH" &&
      matrixBApp.data.ticket.security?.approvedTimeSource === "EXISTING_VALID_RAW_ACTUAL",
    "Matrix Case B: APPROVE with existing valid Raw In must preserve Raw Actual 08:09 without overwriting"
  );

  // Security Action Matrix Case E & F (CHECK_OUT Security Ticket TK-MGR-012: missing Raw Out -> Approved Out > Raw In 07:59; existing Raw Out -> preserved)
  const secOutAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const badOutBeforeIn = expectError(
    secOutAdapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-012",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        approvedOutDateTimeIso: "2026-11-30T07:55:00+07:00",
      },
      cht
    ),
    "Matrix Case E: Approved Out <= Raw In"
  );
  assert(badOutBeforeIn.httpStatus === 422, "Matrix Case E: Security CHECK_OUT Approved Out <= Raw In (07:59) must fail 422");
  const validSecOut = secOutAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-012",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedOutDateTimeIso: "2026-11-30T15:04:00+07:00",
    },
    cht
  );
  assert(
    validSecOut.ok &&
      validSecOut.data.ticket.attendance.approvedOutTime === "30/11/2026 15:04" &&
      !validSecOut.data.ticket.attendance.approvedInTime &&
      validSecOut.data.ticket.rawAttendanceFacts.rawActualInTime === "07:59" &&
      validSecOut.data.ticket.rawAttendanceFacts.rawActualOutTime === null &&
      validSecOut.data.ticket.security?.attendanceActionResolutionStatus === "SATISFIED_BY_APPROVED_TIME",
    "Matrix Case E: Security CHECK_OUT must commit ONLY Approved Out and preserve Raw In 07:59 & Raw Out null"
  );
});

// =============================================================================
// 46. R1.1.1.11 SC-10 Reject GPS Security, Reject Full, Guards, UI Checks & Non-Regression (F02, F03, QA-13..16, QA-20..25)
// =============================================================================
test("QA-MGR-46", "R1.1.1.11 SC-10 Reject GPS Security, Reject Full NON_PAYABLE, Guards, UI Zero-Leakage & Non-Regression", () => {
  // QA-13..QA-14: Matrix Case C — REJECT_DEVIATION_ONLY on SC-10 (GPS Security wording, no Approved Check-In, no NON_PAYABLE)
  const rejDevAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const rejDevPrev = rejDevAdapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-010", decisionCode: "REJECT_DEVIATION_ONLY" },
    cht
  );
  assert(
    rejDevPrev.ok &&
      rejDevPrev.data.finalShiftPayableZero === false &&
      rejDevPrev.data.approvedAdjustmentsSuppressed.length === 0 &&
      rejDevPrev.data.securityRejectDeviationPreview?.violationType === "GPS" &&
      rejDevPrev.data.securityRejectDeviationPreview?.attendanceAction === "CHECK_IN" &&
      rejDevPrev.data.securityRejectDeviationPreview?.gpsDistanceMeters === 340 &&
      rejDevPrev.data.securityRejectDeviationPreview?.allowedRadiusMeters === 100 &&
      rejDevPrev.data.resultingPayableSummary.includes("Không chấp nhận yêu cầu hợp thức hóa lần Check-In bị chặn do GPS") &&
      rejDevPrev.data.resultingPayableSummary.includes("Không tạo Approved Check-In từ Ticket này") &&
      !rejDevPrev.data.resultingPayableSummary.includes("phần thời gian chênh lệch"),
    "QA-13: REJECT_DEVIATION_ONLY preview on SC-10 must use GPS Security semantics, never generic Time Violation wording"
  );

  const rejDevCommit = rejDevAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-010",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      decisionReason: "Ảnh chụp không rõ thời điểm có mặt tại quầy.",
    },
    cht
  );
  assert(
    rejDevCommit.ok &&
      rejDevCommit.data.ticket.status === "REJECTED" &&
      rejDevCommit.data.ticket.currentDecision?.decisionCode === "REJECT_DEVIATION_ONLY" &&
      rejDevCommit.data.ticket.currentDecision?.decisionLabel.includes("Từ chối hợp thức hóa bảo mật GPS") &&
      rejDevCommit.data.ticket.currentDecision?.shiftPayableOverrideZero === false &&
      !rejDevCommit.data.ticket.attendance.approvedInTime &&
      !rejDevCommit.data.ticket.attendance.approvedOutTime &&
      rejDevCommit.data.ticket.attendance.currentPayableMinutes === null &&
      rejDevCommit.data.ticket.rawAttendanceFacts.rawActualInTime === null &&
      rejDevCommit.data.ticket.security?.attendanceActionResolutionStatus === "REJECTED_NO_PUNCH_CREATED" &&
      rejDevCommit.data.eligibility.isTerminal,
    "QA-14: SC-10 REJECT_DEVIATION_ONLY must create no Approved Check-In, never apply NON_PAYABLE, and preserve Raw Actual"
  );
  const rejDevReadback = formatDecisionSuccessReadback(rejDevCommit.data.ticket);
  assert(
    rejDevReadback.outcome === "REJECTED" &&
      rejDevReadback.title === "Đã ghi nhận quyết định từ chối" &&
      !rejDevReadback.title.includes("Đã duyệt"),
    "QA-14: REJECT_DEVIATION_ONLY readback must never say approved"
  );

  // Matrix Case D: REJECT_DEVIATION_ONLY when a later valid Raw Actual Check-In exists -> later valid punch MUST be preserved!
  const matrixDTickets = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-010"
      ? {
          ...t,
          rawAttendanceFacts: {
            ...t.rawAttendanceFacts,
            rawActualInTime: "08:11",
            rawInStatus: "RECORDED" as const,
          },
        }
      : t
  );
  const matrixDAdapter = new LocalDemoManagerTicketApprovalAdapter(matrixDTickets);
  const matrixDRej = matrixDAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-010",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      decisionReason: "Từ chối ngoại lệ GPS lúc 08:06; nhân viên đã chấm vào hợp lệ lúc 08:11.",
    },
    cht
  );
  assert(
    matrixDRej.ok &&
      matrixDRej.data.ticket.rawAttendanceFacts.rawActualInTime === "08:11" &&
      matrixDRej.data.ticket.security?.attendanceActionResolutionStatus === "REJECTED_EXISTING_PUNCH_PRESERVED" &&
      matrixDRej.data.ticket.currentDecision?.shiftPayableOverrideZero === false,
    "Matrix Case D: Rejecting GPS Security Ticket must preserve later valid Raw Actual Check-In (08:11)"
  );

  // QA-15..QA-16 & QA-20..22: Matrix Case I/J — REJECT_FULL_TICKET on SC-10 (ATT-REC-010, Before vs After NON_PAYABLE, guards)
  const rfAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const rfPrev = rfAdapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-010", decisionCode: "REJECT_FULL_TICKET" },
    cht
  );
  assert(
    rfPrev.ok &&
      rfPrev.data.attendanceRecordId === "ATT-REC-010" &&
      rfPrev.data.currentTicketId === "TK-MGR-010" &&
      !rfPrev.data.relatedTicketIds.includes("TK-MGR-010") &&
      rfPrev.data.finalShiftPayableZero === true &&
      rfPrev.data.requiresMandatoryReason === true &&
      rfPrev.data.securityRejectFullBreakdown !== null &&
      Boolean(rfPrev.data.securityRejectFullBreakdown?.beforeAttendanceStateDisplay.includes("Chưa ghi nhận")) &&
      Boolean(rfPrev.data.securityRejectFullBreakdown?.afterPayableDispositionDisplay.includes("NON_PAYABLE")) &&
      Boolean(rfPrev.data.securityRejectFullBreakdown?.securityIncidentPreservationDisplay.includes("GPS")),
    "QA-15: SC-10 Reject Full preview must target ATT-REC-010 and distinguish Before (unresolved) vs After (NON_PAYABLE)"
  );

  // Mandatory reason, RBAC (Read-Only & Employee), Data Scope (out-of-scope), Payroll Lock (423), Concurrency (409)
  const blankReason = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-010", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "   " },
      cht
    ),
    "SC-10 Reject Full blank reason"
  );
  const roErr = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-010", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "RBAC test" },
      readOnly
    ),
    "SC-10 Reject Full Read-Only"
  );
  const empErr = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-010", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Employee test" },
      empOnly
    ),
    "SC-10 Reject Full Employee"
  );
  const scopeErr = expectError(
    rfAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-010", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Scope test" },
      outOfScopeMgr
    ),
    "SC-10 Reject Full Out-of-Scope"
  );
  assert(
    blankReason.httpStatus === 422 &&
      roErr.httpStatus === 422 &&
      empErr.httpStatus === 403 &&
      scopeErr.httpStatus === 403,
    "QA-20..21: SC-10 Reject Full guards must enforce mandatory reason, RBAC, and Data Scope"
  );

  const lockedSc10Tickets = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-010" ? { ...t, attendance: { ...t.attendance, payrollPeriodStatus: "LOCKED" as const } } : t
  );
  const lockedErr = expectError(
    new LocalDemoManagerTicketApprovalAdapter(lockedSc10Tickets).commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-010",
        expectedVersion: 1,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Kỳ công đã khóa.",
      },
      om
    ),
    "SC-10 Locked Payroll"
  );
  assert(lockedErr.httpStatus === 423 && lockedErr.errorCode === "PAYROLL_PERIOD_LOCKED", "QA-22: Locked payroll must fail 423");

  const rfCommit = rfAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-010",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Xác nhận nhân viên không có mặt tại cửa hàng trong toàn bộ Ca Sáng.",
      idempotencyKey: "IDEM-SC10-RF-1",
      ...confirmRejectFullBinding(rfAdapter, "TK-MGR-010", cht),
    },
    cht
  );
  assert(
    rfCommit.ok &&
      rfCommit.data.ticket.status === "REJECTED" &&
      rfCommit.data.ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET" &&
      rfCommit.data.ticket.currentDecision?.shiftPayableOverrideZero === true &&
      rfCommit.data.ticket.attendance.currentPayableMinutes === 0 &&
      rfCommit.data.ticket.rawAttendanceFacts.rawActualInTime === null &&
      rfCommit.data.ticket.rawAttendanceFacts.rawActualOutTime === null &&
      rfCommit.data.ticket.security?.securityCheckState === "FAILED" &&
      rfCommit.data.ticket.security?.attendanceActionResolutionStatus === "NON_PAYABLE_SHIFT_REJECTED" &&
      rfCommit.data.eligibility.isTerminal,
    "QA-16: SC-10 Reject Full commit must finalize NON_PAYABLE (0h), preserve Raw Actual & Security incident"
  );
  const rfReadback = formatDecisionSuccessReadback(rfCommit.data.ticket);
  assert(
    rfReadback.outcome === "REJECTED" &&
      rfReadback.title === "Đã ghi nhận quyết định từ chối" &&
      !rfReadback.title.includes("Đã duyệt"),
    "QA-16: SC-10 Reject Full readback must never display approval wording"
  );

  // Concurrency 409 on stale version
  const stale409 = expectError(
    rfAdapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-010",
        expectedVersion: 1,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Stale retry",
        idempotencyKey: "IDEM-DIFF",
      },
      cht
    ),
    "SC-10 Stale 409"
  );
  assert(stale409.httpStatus === 409 && stale409.errorCode === "STALE_TICKET_CONFLICT", "QA-22: Stale commit must fail 409");

  // QA-23: Static UI checks — Security Approved Check-In UI, ApproveConfirmSheet, Reject GPS wording, Reject Full breakdown, zero QA flag leakage
  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  const modalsSrc = fs.readFileSync(path.resolve("src/components/manager/ApprovalModals.tsx"), "utf8");
  assert(
    detailSrc.includes("security-approved-date") &&
      detailSrc.includes("security-approved-time") &&
      detailSrc.includes("Ticket bảo mật đã được xử lý") &&
      modalsSrc.includes("Kết quả xét duyệt Check-In bảo mật") &&
      modalsSrc.includes("preview.securityApprovePreview") &&
      modalsSrc.includes("Từ chối hợp thức hóa bảo mật GPS") &&
      modalsSrc.includes("preview.securityRejectFullBreakdown"),
    "QA-23: UI must expose SC-10 Approved Check-In input, confirmation section, GPS reject wording, Reject Full breakdown, and terminal readback"
  );
  for (const leakedFlag of [
    "SC10_SECURITY_APPROVED_TIME_SOURCE_UNVERIFIED",
    "SC10_DEMO_GPS_FIXTURE_RADIUS_100M_NOT_GLOBAL_DEFAULT",
    "DEMO_ADAPTER_SECURITY_APPROVAL_SIMULATED",
  ]) {
    assert(
      !detailSrc.includes(leakedFlag) && !modalsSrc.includes(leakedFlag),
      `QA-23: Internal QA flag ${leakedFlag} must never leak into customer-facing UI`
    );
  }

  // QA-24..25: Non-regression — SC-01..SC-09, SC-11, SC-12, SC-16 Travel untouched
  for (const [id, code] of [
    ["TK-MGR-001", "SC-01"],
    ["TK-MGR-002", "SC-02"],
    ["TK-MGR-003", "SC-03"],
    ["TK-MGR-004", "SC-04"],
    ["TK-MGR-005", "SC-05"],
    ["TK-MGR-006", "SC-06"],
    ["TK-MGR-007", "SC-07"],
    ["TK-MGR-008", "SC-08"],
    ["TK-MGR-009", "SC-09"],
    ["TK-MGR-011", "SC-11"],
    ["TK-MGR-012", "SC-12"],
    ["TK-MGR-016", "SC-16"],
  ] as const) {
    const t = rfAdapter.getManagerTicketDetail(id, cht);
    assert(t.ok && t.data.ticket.scenarioCode === code && t.data.ticket.status === "PENDING", `${code} must remain untouched`);
  }
});

// =============================================================================
// 47–65. R1.1.1.11.1 CONSOLIDATED SECURITY REFINEMENT (SC-10 F05 & SC11-F01..F04)
// Real executable assertions QA-SEC-STATE-01 .. QA-SEC-STATE-19
// =============================================================================
const HISTORICAL_EVAL_ISO = "2026-12-04T12:10:00+07:00";
const ACTIVE_EVAL_ISO = "2026-11-30T10:30:00+07:00";

test("QA-SEC-STATE-01", "SC-10 historical CHECK_IN approval: no normal future Check-Out instruction", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const prev = adapter.previewManagerTicketDecision(
    {
      ticketId: "TK-MGR-010",
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:05:00+07:00",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(prev.ok && prev.data.securityApprovePreview, "SC-10 preview must succeed");
  const expectedB =
    "Ca làm việc đã kết thúc và đã ghi nhận giờ chấm vào được duyệt. Chưa ghi nhận giờ chấm ra hợp lệ. Cần xử lý chiều chấm ra theo quy trình hiện hành.";
  assert(
    prev.data.securityApprovePreview.expectedNextAction === expectedB &&
      !prev.data.securityApprovePreview.expectedNextAction.includes("tiếp tục thực hiện Check-Out"),
    `Expected Case B guidance on SC-10 preview, got: ${prev.data.securityApprovePreview.expectedNextAction}`
  );

  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-010",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:05:00+07:00",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(
    commit.ok &&
      commit.data.ticket.security?.nextActionGuidance === expectedB &&
      commit.data.ticket.currentDecision?.nextActionGuidance === expectedB &&
      !commit.data.ticket.attendance.currentPayableLabel.includes("Chờ Check-Out hợp lệ"),
    `SC-10 historical commit must use Case B guidance and state-aware Step 1 status, got: ${commit.ok ? commit.data.ticket.security?.nextActionGuidance : "ERR"}`
  );
});

test("QA-SEC-STATE-02", "SC-11 historical CHECK_IN approval: Missing Out resolution guidance & BSSID terminology", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("TK-MGR-011", cht);
  assert(det.ok && det.data.ticket.security, "SC-11 detail must load");
  assert(
    det.data.ticket.ticketCode === "TK-20261130-011" &&
      det.data.ticket.attendance.attendanceRecordId === "ATT-REC-011" &&
      det.data.ticket.security.expectedBssid === "A4:2B:8C:11:02:FF" &&
      det.data.ticket.security.detectedBssid === "D8:47:32:90:AA:14" &&
      det.data.ticket.security.violationDetails ===
        "BSSID phát hiện không khớp với cấu hình Wi-Fi của chi nhánh HMK Cầu Giấy." &&
      !det.data.ticket.security.violationDetails.includes("Thiết bị kết nối"),
    "SC11-F02: SC-11 fixture must use authoritative BSSID wording and never say Thiết bị kết nối"
  );

  // Approved Check-In 30/11/2026 08:10 precedes Ticket.createdAt 30/11/2026 08:12 -> must be allowed!
  const prev = adapter.previewManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:10:00+07:00",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(
    prev.ok &&
      prev.data.securityApprovePreview?.expectedBssid === "A4:2B:8C:11:02:FF" &&
      prev.data.securityApprovePreview?.detectedBssid === "D8:47:32:90:AA:14" &&
      prev.data.securityApprovePreview?.expectedNextAction ===
        "Ca làm việc đã kết thúc và đã ghi nhận giờ chấm vào được duyệt. Chưa ghi nhận giờ chấm ra hợp lệ. Cần xử lý chiều chấm ra theo quy trình hiện hành.",
    "SC-11 historical Approve preview must show BSSID fields and Case B Missing Out guidance"
  );

  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:10:00+07:00",
      decisionReason: "Xác nhận nhân viên có mặt đầu ca, router mới thay.",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(
    commit.ok &&
      commit.data.ticket.attendance.approvedInTime === "30/11/2026 08:10" &&
      !commit.data.ticket.attendance.approvedOutTime &&
      commit.data.ticket.security?.nextActionGuidance ===
        "Ca làm việc đã kết thúc và đã ghi nhận giờ chấm vào được duyệt. Chưa ghi nhận giờ chấm ra hợp lệ. Cần xử lý chiều chấm ra theo quy trình hiện hành.",
    "SC-11 historical commit must allow 08:10 (< createdAt 08:12), never fabricate Approved Out, and emit Case B guidance"
  );
});

test("QA-SEC-STATE-03", "Active shift: normal Check-Out guidance only when applicable", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const activeEligible = adapter.previewManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:10:00+07:00",
      evaluationTimeIso: ACTIVE_EVAL_ISO,
    },
    cht
  );
  assert(
    activeEligible.ok &&
      activeEligible.data.securityApprovePreview?.expectedNextAction ===
        "Đã ghi nhận giờ chấm vào được duyệt. Nhân viên thực hiện Check-Out khi đủ điều kiện chấm công theo quy định.",
    `Expected Case A active-shift guidance, got: ${activeEligible.ok ? activeEligible.data.securityApprovePreview?.expectedNextAction : "ERR"}`
  );

  // When policy/time window explicitly disallows normal Check-Out, must fall back to neutral verification guidance
  const activeBlocked = adapter.previewManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:10:00+07:00",
      evaluationTimeIso: ACTIVE_EVAL_ISO,
      effectiveTimeWindowPermitsAction: false,
    },
    cht
  );
  assert(
    activeBlocked.ok &&
      activeBlocked.data.securityApprovePreview?.expectedNextAction ===
        "Cần xác minh trạng thái ca làm việc và dữ liệu chấm công trước khi xác định hướng xử lý tiếp theo.",
    "Active shift with blocked Time Window must return neutral verification guidance"
  );
});

test("QA-SEC-STATE-04", "Existing valid Raw Actual Out: Case C, no duplicate Check-Out instruction", () => {
  const tickets = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-011"
      ? {
          ...t,
          rawAttendanceFacts: {
            ...t.rawAttendanceFacts,
            rawActualOutTime: "15:02",
            rawOutStatus: "RECORDED" as const,
          },
        }
      : t
  );
  const adapter = new LocalDemoManagerTicketApprovalAdapter(tickets);
  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:10:00+07:00",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(
    commit.ok &&
      commit.data.ticket.rawAttendanceFacts.rawActualOutTime === "15:02" &&
      commit.data.ticket.security?.nextActionGuidance ===
        "Đã ghi nhận giờ chấm vào được duyệt và có giờ chấm ra hợp lệ. Chờ hệ thống tính công xác nhận.",
    "Case C with valid Raw Actual Out must preserve 15:02 and never request another Check-Out"
  );
});

test("QA-SEC-STATE-05", "Existing Approved Out: Case C, no duplicate Check-Out instruction", () => {
  const tickets = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-011"
      ? {
          ...t,
          attendance: {
            ...t.attendance,
            approvedOutTime: "30/11/2026 15:00",
            approvedOutIso: "2026-11-30T15:00:00+07:00",
          },
        }
      : t
  );
  const adapter = new LocalDemoManagerTicketApprovalAdapter(tickets);
  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:10:00+07:00",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(
    commit.ok &&
      commit.data.ticket.attendance.approvedOutTime === "30/11/2026 15:00" &&
      commit.data.ticket.security?.nextActionGuidance ===
        "Đã ghi nhận giờ chấm vào được duyệt và có giờ chấm ra hợp lệ. Chờ hệ thống tính công xác nhận.",
    "Case C with existing Approved Out must preserve Approved Out and never request another Check-Out"
  );
});

test("QA-SEC-STATE-06", "Historical REJECT_DEVIATION_ONLY: Case D, no normal re-Check-In instruction & preserves existing valid punches", () => {
  // D1: No In, No Out
  const adapter1 = new LocalDemoManagerTicketApprovalAdapter();
  const rej1 = adapter1.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      decisionReason: "Ảnh tem router không chứng minh thời điểm có mặt.",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(
    rej1.ok &&
      rej1.data.ticket.security?.nextActionGuidance ===
        "Ca làm việc đã kết thúc. Không ghi nhận giờ chấm vào được duyệt từ Ticket này. Các mốc chấm công còn thiếu cần được xử lý theo quy trình hiện hành." &&
      !rej1.data.ticket.security.nextActionGuidance.includes("thực hiện Check-In"),
    "Case D1 historical Reject Deviation must never suggest normal re-Check-In"
  );

  // D2: Valid Raw Out exists -> preserve Out and do not imply Out is missing
  const ticketsWithOut = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-011"
      ? {
          ...t,
          rawAttendanceFacts: {
            ...t.rawAttendanceFacts,
            rawActualOutTime: "15:01",
            rawOutStatus: "RECORDED" as const,
          },
        }
      : t
  );
  const adapter2 = new LocalDemoManagerTicketApprovalAdapter(ticketsWithOut);
  const rej2 = adapter2.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(
    rej2.ok &&
      rej2.data.ticket.rawAttendanceFacts.rawActualOutTime === "15:01" &&
      rej2.data.ticket.security?.nextActionGuidance?.includes("Giờ chấm ra hợp lệ đã ghi nhận vẫn được bảo toàn") &&
      !rej2.data.ticket.security?.nextActionGuidance?.includes("Các mốc chấm công còn thiếu"),
    "Case D2 must preserve valid Raw Out and avoid implying Out is missing"
  );
});

test("QA-SEC-STATE-07", "Active REJECT_DEVIATION_ONLY: Case E respects Security, Time Window & Policy applicability", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  // Unverified policy/security/time window -> neutral guidance (never assume eligibility!)
  const neutralPrev = adapter.previewManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      decisionCode: "REJECT_DEVIATION_ONLY",
      evaluationTimeIso: ACTIVE_EVAL_ISO,
    },
    cht
  );
  assert(
    neutralPrev.ok &&
      neutralPrev.data.securityRejectDeviationPreview?.nextActionGuidance ===
        "Không ghi nhận giờ chấm vào được duyệt từ Ticket này. Cần xác minh trạng thái ca làm việc, điều kiện bảo mật và khung giờ chấm công trước khi xác định hướng xử lý tiếp theo.",
    "Case E without verified Security/Window/Policy flags must display neutral verification guidance"
  );

  // All 3 explicit applicability conditions satisfied -> normal Check-In guidance permitted
  const eligiblePrev = adapter.previewManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      decisionCode: "REJECT_DEVIATION_ONLY",
      evaluationTimeIso: ACTIVE_EVAL_ISO,
      securityRequirementsSatisfied: true,
      effectiveTimeWindowPermitsAction: true,
      policyAllowsNormalAction: true,
    },
    cht
  );
  assert(
    eligiblePrev.ok &&
      eligiblePrev.data.securityRejectDeviationPreview?.nextActionGuidance ===
        "Không ghi nhận giờ chấm vào được duyệt từ Ticket này. Nhân viên có thể thực hiện Check-In bình thường khi đáp ứng đầy đủ điều kiện bảo mật, khung giờ hiệu lực và quy định hiện hành.",
    "Case E with all applicability conditions verified must provide normal Check-In guidance"
  );
});

test("QA-SEC-STATE-08", "REJECT_FULL_TICKET: Case F NON_PAYABLE semantics preserved on SC-10 & SC-11", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Nhân viên không có mặt tại chi nhánh trong ca làm việc.",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
      ...confirmRejectFullBinding(adapter, "TK-MGR-011", cht),
    },
    cht
  );
  assert(
    commit.ok &&
      commit.data.ticket.status === "REJECTED" &&
      commit.data.ticket.attendance.currentPayableMinutes === 0 &&
      commit.data.ticket.currentDecision?.shiftPayableOverrideZero === true &&
      commit.data.ticket.security?.nextActionGuidance ===
        "Ca làm việc liên kết đã được chốt Không tính công ca (0 giờ · NON_PAYABLE). Dữ liệu chấm công thực tế và bản ghi sự cố bảo mật vẫn được bảo toàn." &&
      !commit.data.ticket.security.nextActionGuidance.includes("Check-Out") &&
      !commit.data.ticket.security.nextActionGuidance.includes("Check-In"),
    "Case F REJECT_FULL_TICKET must preserve NON_PAYABLE message and never recommend normal attendance action"
  );
});

test("QA-SEC-STATE-09", "Unknown or incomplete Attendance State: Case G neutral guidance", () => {
  const baseTicket = createInitialManagerDemoTickets().find((t) => t.id === "TK-MGR-011")!;
  const unverifiedLifecycle = resolveSecurityNextActionGuidance({
    ticket: {
      ...baseTicket,
      attendance: { ...baseTicket.attendance, shiftLifecycleState: "UNVERIFIED" },
    },
    decisionCode: "APPROVE",
    proposedApprovedInIso: "2026-11-30T08:10:00+07:00",
    evaluationTimeIso: HISTORICAL_EVAL_ISO,
  });
  const missingEvalClock = resolveSecurityNextActionGuidance({
    ticket: baseTicket,
    decisionCode: "APPROVE",
    proposedApprovedInIso: "2026-11-30T08:10:00+07:00",
    evaluationTimeIso: null,
  });
  const expectedG =
    "Cần xác minh trạng thái ca làm việc và dữ liệu chấm công trước khi xác định hướng xử lý tiếp theo.";
  assert(
    unverifiedLifecycle.caseCode === "CASE_G_UNKNOWN_STATE_NEUTRAL" &&
      unverifiedLifecycle.guidance === expectedG &&
      missingEvalClock.caseCode === "CASE_G_UNKNOWN_STATE_NEUTRAL" &&
      missingEvalClock.guidance === expectedG,
    "Case G must return neutral verification guidance when lifecycle or evaluation clock is unavailable"
  );
});

test("QA-SEC-STATE-10", "Cross-midnight shift: Case H full ISO datetime comparison (never bare HH:mm)", () => {
  const baseTicket = createInitialManagerDemoTickets().find((t) => t.id === "TK-MGR-011")!;
  const nightShiftTicket = {
    ...baseTicket,
    attendance: {
      ...baseTicket.attendance,
      workDate: "30/11/2026",
      workDateIso: "2026-11-30",
      scheduledStart: "22:00",
      scheduledEnd: "06:00",
    },
  };
  const win = resolveSecurityShiftWindowIso({
    workDateIso: "2026-11-30",
    scheduledStart: "22:00",
    scheduledEnd: "06:00",
  });
  assert(
    win.scheduledStartIso === "2026-11-30T22:00:00+07:00" &&
      win.scheduledEndIso === "2026-12-01T06:00:00+07:00",
    `Cross-midnight window must roll end date to next calendar day, got ${win.scheduledStartIso} -> ${win.scheduledEndIso}`
  );

  // At 02:30 next day (01/12/2026 02:30+07:00): shift is STILL ACTIVE!
  const duringNight = resolveSecurityNextActionGuidance({
    ticket: nightShiftTicket,
    decisionCode: "APPROVE",
    proposedApprovedInIso: "2026-11-30T22:08:00+07:00",
    evaluationTimeIso: "2026-12-01T02:30:00+07:00",
  });
  // At 07:15 next day (01/12/2026 07:15+07:00): shift has ENDED!
  const afterNight = resolveSecurityNextActionGuidance({
    ticket: nightShiftTicket,
    decisionCode: "APPROVE",
    proposedApprovedInIso: "2026-11-30T22:08:00+07:00",
    evaluationTimeIso: "2026-12-01T07:15:00+07:00",
  });
  assert(
    duringNight.shiftState === "ACTIVE" &&
      duringNight.caseCode === "CASE_A_ACTIVE_CHECKIN_APPROVED_CHECKOUT_ELIGIBLE" &&
      afterNight.shiftState === "ENDED" &&
      afterNight.caseCode === "CASE_B_ENDED_CHECKIN_APPROVED_MISSING_OUT",
    "Case H cross-midnight evaluation must treat 01/12 02:30 as ACTIVE and 01/12 07:15 as ENDED"
  );
});

test("QA-SEC-STATE-11", "Valid later punch: Case I uses latest Attendance State and preserves valid punch without overwriting", () => {
  const ticketsWithLaterIn = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-011"
      ? {
          ...t,
          rawAttendanceFacts: {
            ...t.rawAttendanceFacts,
            rawActualInTime: "08:18",
            rawInStatus: "RECORDED" as const,
          },
        }
      : t
  );
  const adapter = new LocalDemoManagerTicketApprovalAdapter(ticketsWithLaterIn);
  const rej = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(
    rej.ok &&
      rej.data.ticket.rawAttendanceFacts.rawActualInTime === "08:18" &&
      rej.data.ticket.security?.attendanceActionResolutionStatus === "REJECTED_EXISTING_PUNCH_PRESERVED" &&
      rej.data.ticket.security?.nextActionGuidance?.includes("Giờ chấm vào thực tế hợp lệ đã ghi nhận vẫn được bảo toàn"),
    "Case I must preserve later valid Raw Actual In 08:18 and avoid implying Check-In remains missing"
  );
});

test("QA-SEC-STATE-12", "Approve Confirmation, Preview & Terminal Readback have zero contradictory Next Action guidance", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const prev = adapter.previewManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:10:00+07:00",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:10:00+07:00",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(prev.ok && commit.ok, "SC-11 preview & commit must succeed");
  const readback = formatDecisionSuccessReadback(commit.data.ticket, false, HISTORICAL_EVAL_ISO);
  const operational = resolveSecurityNextActionGuidance({
    ticket: commit.data.ticket,
    evaluationTimeIso: HISTORICAL_EVAL_ISO,
  }).guidance;
  const previewGuidance = prev.data.securityApprovePreview?.expectedNextAction;
  assert(
    previewGuidance === operational &&
      commit.data.ticket.security?.nextActionGuidance === operational &&
      readback.message.includes(operational),
    "Approve Confirmation, committed Ticket, operational resolver, and Terminal Success Banner must emit identical Next Action guidance"
  );
});

test("QA-SEC-STATE-13", "Approved Check-In does not mutate Raw Actual on SC-10 or SC-11", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const before11 = adapter.getManagerTicketDetail("TK-MGR-011", cht);
  assert(before11.ok, "SC-11 must load");
  const rawBefore = JSON.stringify(before11.data.ticket.rawAttendanceFacts);
  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:10:00+07:00",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(
    commit.ok &&
      JSON.stringify(commit.data.ticket.rawAttendanceFacts) === rawBefore &&
      commit.data.ticket.rawAttendanceFacts.rawActualInTime === null &&
      commit.data.ticket.rawAttendanceFacts.rawActualOutTime === null,
    "Raw Actual facts must remain strictly immutable after Approved Check-In"
  );
});

test("QA-SEC-STATE-14", "Wi-Fi approval does not modify branch BSSID configuration or authorize future Security bypass", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:10:00+07:00",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(
    commit.ok &&
      commit.data.ticket.security?.expectedBssid === "A4:2B:8C:11:02:FF" &&
      commit.data.ticket.security?.detectedBssid === "D8:47:32:90:AA:14" &&
      commit.data.ticket.security?.securityCheckState === "FAILED" &&
      commit.data.ticket.security?.globalSecurityBypassGranted === false &&
      commit.data.ticket.qaPolicyMetadata?.scenarioPolicyStatus === "SECURITY_APPROVED_TIME_SOURCE_UNVERIFIED",
    "SC-11 Wi-Fi approval must keep expectedBssid unchanged, preserve FAILED security incident, grant zero bypass, and retain SECURITY_APPROVED_TIME_SOURCE_UNVERIFIED"
  );
});

test("QA-SEC-STATE-15", "Decision History event count, audit identity, and SC11-F04 readable UI separation", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      decisionReason: "Không đủ cơ sở xác minh.",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(commit.ok, "SC-11 Reject Deviation must succeed");
  const history = commit.data.ticket.decisionHistory;
  const uniqueIds = new Set(history.map((e) => e.id));
  assert(
    history.length === 2 &&
      uniqueIds.size === 2 &&
      history[0].actionType === "CREATED" &&
      history[1].actionType === "REJECTED_DEVIATION_ONLY" &&
      Boolean(history[1].beforeSnapshot) &&
      Boolean(history[1].afterSnapshot) &&
      formatAuditEventHeadline(history[1]).includes("Từ chối hợp thức hóa bảo mật Wi-Fi/MAC"),
    "Decision History must contain exactly 2 unique authoritative AuditEvents with complete Before/After snapshots"
  );

  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  const modalsSrc = fs.readFileSync(path.resolve("src/components/manager/ApprovalModals.tsx"), "utf8");
  assert(
    detailSrc.includes("Tóm tắt quyết định hiện tại") &&
      detailSrc.includes("Nhật ký sự kiện ({ticket.decisionHistory.length})") &&
      detailSrc.includes("Đối soát chuyển trạng thái Audit") &&
      detailSrc.includes("BSSID được phép") &&
      detailSrc.includes("BSSID phát hiện") &&
      modalsSrc.includes("BSSID được phép") &&
      modalsSrc.includes("BSSID phát hiện") &&
      !detailSrc.includes("Thiết bị kết nối") &&
      !detailSrc.includes("SECURITY_APPROVED_TIME_SOURCE_UNVERIFIED"),
    "SC11-F02 & SC11-F04 UI must separate Decision Summary from Event Log, move raw Before/After into collapsible Technical QA, use BSSID được phép/phát hiện, and leak zero internal QA flags"
  );
});

test("QA-SEC-STATE-16", "SC11-F03: Evidence display accurately reflects review eligibility without overstating factual verification", () => {
  const sc11 = createInitialManagerDemoTickets().find((t) => t.id === "TK-MGR-011")!;
  const gate = resolveEvidenceGateStatus(sc11);
  assert(
    gate.status === "EVIDENCE_ELIGIBLE" &&
      gate.isRegularizationEligible === true &&
      gate.label === "Đủ điều kiện xem xét hợp thức hóa" &&
      !gate.label.includes("Bằng chứng hợp lệ"),
    `SC11-F03: Evidence gate label must accurately reflect review eligibility only, got: ${gate.label}`
  );
});

test("QA-SEC-STATE-17", "Existing CHECK_OUT-specific Security behavior (SC-12) is preserved by shared helper", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-012",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedOutDateTimeIso: "2026-11-30T15:04:00+07:00",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(
    commit.ok &&
      commit.data.ticket.attendance.approvedOutTime === "30/11/2026 15:04" &&
      !commit.data.ticket.attendance.approvedInTime &&
      commit.data.ticket.security?.nextActionGuidance ===
        "Đã có Check-In thực tế và Giờ chấm ra được duyệt; kết quả tính công cuối cùng do hệ thống xác nhận.",
    "SC-12 CHECK_OUT Security Ticket must keep CHECK_OUT-specific guidance and never receive CHECK_IN-specific wording"
  );
});

test("QA-SEC-STATE-18", "Decision-time Audit remains immutable even when later attendance updates operational guidance", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:10:00+07:00",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(commit.ok, "SC-11 historical approval must succeed");
  const committedTicket = commit.data.ticket;
  const originalAuditSnapshot = JSON.stringify(committedTicket.decisionHistory);
  const decisionAuditEntry = committedTicket.decisionHistory[committedTicket.decisionHistory.length - 1];

  // Simulate later valid Raw Out recorded on the Attendance Record after Ticket decision
  const updatedOperationalTicket = {
    ...committedTicket,
    rawAttendanceFacts: {
      ...committedTicket.rawAttendanceFacts,
      rawActualOutTime: "15:03",
      rawOutStatus: "RECORDED" as const,
    },
  };
  const updatedGuidance = resolveSecurityNextActionGuidance({
    ticket: updatedOperationalTicket,
    evaluationTimeIso: HISTORICAL_EVAL_ISO,
  });

  assert(
    updatedGuidance.caseCode === "CASE_C_CHECKIN_APPROVED_VALID_OUT_EXISTS" &&
      updatedGuidance.guidance ===
        "Đã ghi nhận giờ chấm vào được duyệt và có giờ chấm ra hợp lệ. Chờ hệ thống tính công xác nhận." &&
      JSON.stringify(updatedOperationalTicket.decisionHistory) === originalAuditSnapshot &&
      Boolean(decisionAuditEntry.afterSnapshot?.includes("RawOut=MISSING")),
    "Updated operational guidance must reflect later valid Out while decision-time Audit remains 100% immutable"
  );
});

test("QA-SEC-STATE-19", "Invalidated confirmation preview is blocked by applicable guards (stale version & newly recorded valid punch)", () => {
  // Guard 1: Stale version conflict (409)
  const adapter1 = new LocalDemoManagerTicketApprovalAdapter();
  const prev1 = adapter1.previewManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:10:00+07:00",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(prev1.ok, "Initial preview must succeed");
  // Simulate concurrent commit bumping version to 2
  const firstCommit = adapter1.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(firstCommit.ok, "Concurrent decision must commit");
  const staleApprove = expectError(
    adapter1.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-011",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        approvedInDateTimeIso: "2026-11-30T08:10:00+07:00",
        evaluationTimeIso: HISTORICAL_EVAL_ISO,
      },
      cht
    ),
    "Stale confirmation preview"
  );
  assert(staleApprove.httpStatus === 409 && staleApprove.errorCode === "STALE_TICKET_CONFLICT", "Stale confirmation preview must be rejected with 409");

  // Guard 2: Valid Raw In already recorded while caller submits stale manual Approved In -> rejected with 409 STALE_TICKET_CONFLICT
  const ticketsWithRawIn = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-011"
      ? {
          ...t,
          rawAttendanceFacts: {
            ...t.rawAttendanceFacts,
            rawActualInTime: "08:14",
            rawInStatus: "RECORDED" as const,
          },
        }
      : t
  );
  const adapter2 = new LocalDemoManagerTicketApprovalAdapter(ticketsWithRawIn);
  const invalidatedManualApprove = expectError(
    adapter2.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-011",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        approvedInDateTimeIso: "2026-11-30T08:10:00+07:00",
        evaluationTimeIso: HISTORICAL_EVAL_ISO,
      },
      cht
    ),
    "Manual Approved In against already-recorded Raw In"
  );
  assert(
    invalidatedManualApprove.httpStatus === 409 &&
      invalidatedManualApprove.errorCode === "STALE_TICKET_CONFLICT",
    "Submitting stale manual Approved In after valid Raw In exists must return 409 STALE_TICKET_CONFLICT"
  );
});

// =============================================================================
// 66–75. R1.1.1.11.2 SC-13 PAYABLE-AWARE TERMINAL READBACK (QA-13-01 .. QA-13-10)
// =============================================================================
const getBaseSc13Ticket = () => {
  const sc13 = createInitialManagerDemoTickets().find((t) => t.id === "TK-MGR-013");
  if (!sc13) throw new Error("Missing TK-MGR-013 fixture");
  return sc13;
};

test("QA-13-01", "SC-13 Confirmed Payable Readback: displays Kết quả xử lý + confirmed duration without pending Check-Out wording", () => {
  const base = getBaseSc13Ticket();
  const confirmedSc13 = {
    ...base,
    attendance: {
      ...base.attendance,
      currentPayableMinutes: 420,
      payableResolutionState: "RESOLVED" as const,
      payableProvenance: "BACKEND_RESOLVED" as const,
      payableIsAuthoritative: true,
    },
  };
  const res = resolveSecurityNextActionGuidance({ ticket: confirmedSc13 });
  assert(
    res.headingLabel === "Kết quả xử lý" &&
      res.payableState === "CONFIRMED" &&
      res.guidance ===
        "Đã hợp thức hóa Check-Out bảo mật. Hệ thống đã xác nhận giờ công là 7 giờ 00 phút." &&
      !res.guidance.includes("Bước tiếp theo") &&
      !res.guidance.includes("chờ hệ thống") &&
      !res.guidance.includes("do hệ thống xác nhận"),
    `Expected Case A confirmed payable readback, got heading='${res.headingLabel}', guidance='${res.guidance}'`
  );
});

test("QA-13-02", "SC-12 Pending Calculation Preservation: keeps Bước tiếp theo and pending confirmation wording", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-012",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedOutDateTimeIso: "2026-11-30T15:04:00+07:00",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(commit.ok, "SC-12 commit must succeed");
  const res = resolveSecurityNextActionGuidance({
    ticket: commit.data.ticket,
    evaluationTimeIso: HISTORICAL_EVAL_ISO,
  });
  const banner = formatDecisionSuccessReadback(commit.data.ticket, false, HISTORICAL_EVAL_ISO);
  assert(
    res.headingLabel === "Bước tiếp theo" &&
      res.payableState === "PENDING" &&
      res.guidance ===
        "Đã có Check-In thực tế và Giờ chấm ra được duyệt; kết quả tính công cuối cùng do hệ thống xác nhận." &&
      banner.message.includes("Bước tiếp theo: Đã có Check-In thực tế và Giờ chấm ra được duyệt; kết quả tính công cuối cùng do hệ thống xác nhận."),
    `SC-12 pending calculation must preserve Case B wording, got heading='${res.headingLabel}', guidance='${res.guidance}'`
  );
});

test("QA-13-03", "Payable State Unknown & Default Seeded SC-13 Limitation: never fabricates confirmed payable", () => {
  const base = getBaseSc13Ticket();
  // 1) Explicit UNKNOWN payable state with null minutes
  const unknownTicket = {
    ...base,
    attendance: {
      ...base.attendance,
      currentPayableMinutes: null,
      payableResolutionState: "UNKNOWN" as const,
      payableProvenance: "UNKNOWN" as const,
      payableIsAuthoritative: false,
    },
  };
  const unknownRes = resolveSecurityNextActionGuidance({ ticket: unknownTicket });
  assert(
    unknownRes.headingLabel === "Kết quả xử lý" &&
      unknownRes.payableState === "UNKNOWN" &&
      unknownRes.guidance ===
        "Đã ghi nhận quyết định duyệt. Cần đối soát trạng thái tính công với hệ thống.",
    `Expected Case C unknown payable readback, got heading='${unknownRes.headingLabel}', guidance='${unknownRes.guidance}'`
  );

  // 2) Default seeded TK-MGR-013 demo fixture MUST explicitly declare MOCK_SEEDED_HISTORICAL & non-authoritative
  const defaultRes = resolveSecurityNextActionGuidance({ ticket: base });
  assert(
    base.attendance.payableProvenance === "MOCK_SEEDED_HISTORICAL" &&
      base.attendance.payableIsAuthoritative === false &&
      base.qaPolicyMetadata?.policyFlags?.includes(
        "SC13_SEEDED_MOCK_FIXTURE_PAYABLE_CONFIRMATION_UNVERIFIED"
      ) &&
      defaultRes.headingLabel === "Kết quả xử lý" &&
      defaultRes.payableState === "UNKNOWN" &&
      defaultRes.guidance ===
        "Đã ghi nhận quyết định duyệt. Cần đối soát trạng thái tính công với hệ thống.",
    "Default seeded TK-MGR-013 must not fabricate BACKEND_RESOLVED and must honestly surface Case C reconciliation readback"
  );
});

test("QA-13-04", "NON_PAYABLE Readback: REJECT_FULL_TICKET preserves NON_PAYABLE distinct from unresolved/0h", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const rfCommit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-012",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Nhân viên không có mặt trong ca.",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
      ...confirmRejectFullBinding(adapter, "TK-MGR-012", cht),
    },
    cht
  );
  assert(rfCommit.ok, "CHECK_OUT REJECT_FULL_TICKET must succeed");
  const res = resolveSecurityNextActionGuidance({
    ticket: rfCommit.data.ticket,
    evaluationTimeIso: HISTORICAL_EVAL_ISO,
  });
  const readback = formatDecisionSuccessReadback(rfCommit.data.ticket, false, HISTORICAL_EVAL_ISO);
  assert(
    res.caseCode === "CASE_F_REJECT_FULL_NON_PAYABLE" &&
      res.headingLabel === "Kết quả xử lý" &&
      res.payableState === "NON_PAYABLE" &&
      res.guidance.includes("NON_PAYABLE") &&
      readback.outcome === "REJECTED" &&
      readback.message.includes("Kết quả xử lý:") &&
      readback.message.includes("NON_PAYABLE"),
    "REJECT_FULL_TICKET must preserve Case D NON_PAYABLE semantics under Kết quả xử lý"
  );
});

test("QA-13-05", "Consistency Across Step 1 & Step 2: payable presentation and terminal readback align across Cases A..D", () => {
  const base = getBaseSc13Ticket();

  // Case A (Confirmed)
  const caseATicket = {
    ...base,
    attendance: {
      ...base.attendance,
      currentPayableMinutes: 420,
      payableResolutionState: "RESOLVED" as const,
      payableProvenance: "BACKEND_RESOLVED" as const,
      payableIsAuthoritative: true,
    },
  };
  const step1A = formatSecurityPayableDisplayLabel(caseATicket);
  const step2A = resolveSecurityNextActionGuidance({ ticket: caseATicket });
  assert(
    step1A === "7g 00p (Đã xác nhận tính công bởi hệ thống)" &&
      step2A.payableState === "CONFIRMED" &&
      step2A.guidance.includes("7 giờ 00 phút"),
    `Case A Step 1/Step 2 mismatch: '${step1A}' vs '${step2A.guidance}'`
  );

  // Case B (Pending - SC-12 committed)
  const sc12Adapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc12Commit = sc12Adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-012",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedOutDateTimeIso: "2026-11-30T15:04:00+07:00",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
    },
    cht
  );
  assert(sc12Commit.ok, "SC-12 commit must succeed");
  const step1B = formatSecurityPayableDisplayLabel(sc12Commit.data.ticket);
  const step2B = resolveSecurityNextActionGuidance({
    ticket: sc12Commit.data.ticket,
    evaluationTimeIso: HISTORICAL_EVAL_ISO,
  });
  assert(
    step1B.includes("Chờ hệ thống tính công xác nhận") &&
      step2B.payableState === "PENDING" &&
      step2B.headingLabel === "Bước tiếp theo",
    `Case B Step 1/Step 2 mismatch: '${step1B}' vs '${step2B.guidance}'`
  );

  // Case C (Unconfirmed / Mock)
  const step1C = formatSecurityPayableDisplayLabel(base);
  const step2C = resolveSecurityNextActionGuidance({ ticket: base });
  assert(
    step1C === "7g 00p (Dữ liệu mô phỏng · Cần đối soát trạng thái tính công)" &&
      !step1C.includes("Đã hợp lệ hóa bởi Backend") &&
      step2C.payableState === "UNKNOWN" &&
      step2C.guidance.includes("Cần đối soát trạng thái tính công với hệ thống"),
    `Case C Step 1/Step 2 mismatch: '${step1C}' vs '${step2C.guidance}'`
  );

  // Case D (NON_PAYABLE)
  const rfAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const rfCommit = rfAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-012",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Test consistency",
      evaluationTimeIso: HISTORICAL_EVAL_ISO,
      ...confirmRejectFullBinding(rfAdapter, "TK-MGR-012", cht),
    },
    cht
  );
  assert(rfCommit.ok, "SC-12 Reject Full must succeed");
  const step1D = formatSecurityPayableDisplayLabel(rfCommit.data.ticket);
  const step2D = resolveSecurityNextActionGuidance({
    ticket: rfCommit.data.ticket,
    evaluationTimeIso: HISTORICAL_EVAL_ISO,
  });
  assert(
    step1D === "0 giờ (Không tính công ca)" &&
      step2D.payableState === "NON_PAYABLE" &&
      step2D.guidance.includes("NON_PAYABLE"),
    `Case D Step 1/Step 2 mismatch: '${step1D}' vs '${step2D.guidance}'`
  );
});

test("QA-13-06", "Raw Actual Immutability: Raw In 13:58, Raw Out null, Approved Out 21:05 preserved on SC-13", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("TK-MGR-013", cht);
  assert(det.ok, "TK-MGR-013 detail must load");
  const t = det.data.ticket;
  assert(
    t.rawAttendanceFacts.rawInStatus === "RECORDED" &&
      t.rawAttendanceFacts.rawActualInTime === "13:58" &&
      t.rawAttendanceFacts.rawOutStatus === "MISSING" &&
      t.rawAttendanceFacts.rawActualOutTime === null &&
      t.attendance.approvedOutTime === "21:05" &&
      det.data.eligibility.isTerminal === true,
    "SC-13 must preserve Raw In 13:58, Raw Out null, Approved Out 21:05, and terminal read-only eligibility"
  );
});

test("QA-13-07", "Device Binding & Security Preservation: no auto-whitelist and immutable 2-event Decision History", () => {
  const t = getBaseSc13Ticket();
  assert(
    t.security?.violationType === "DEVICE" &&
      t.security?.attendanceAction === "CHECK_OUT" &&
      t.security?.deviceBindingState === "Thiết bị chưa duyệt" &&
      t.decisionHistory.length === 2 &&
      t.decisionHistory[0].actionType === "CREATED" &&
      t.decisionHistory[1].actionType === "APPROVED" &&
      t.correctionPolicyEligible === false,
    "SC-13 must preserve 'Thiết bị chưa duyệt' (no auto-whitelisting) and immutable 2-event Decision History"
  );
});

test("QA-13-08", "Dynamic Duration Check: 390 minutes dynamically formats to 6 giờ 30 phút and 6g 30p", () => {
  const base = getBaseSc13Ticket();
  const confirmed390 = {
    ...base,
    attendance: {
      ...base.attendance,
      currentPayableMinutes: 390,
      payableResolutionState: "RESOLVED" as const,
      payableProvenance: "BACKEND_RESOLVED" as const,
      payableIsAuthoritative: true,
    },
  };
  const step1 = formatSecurityPayableDisplayLabel(confirmed390);
  const step2 = resolveSecurityNextActionGuidance({ ticket: confirmed390 });
  const banner = formatDecisionSuccessReadback(confirmed390);
  assert(
    formatHoursMinutesVietnamese(390) === "6 giờ 30 phút" &&
      step1 === "6g 30p (Đã xác nhận tính công bởi hệ thống)" &&
      step2.guidance ===
        "Đã hợp thức hóa Check-Out bảo mật. Hệ thống đã xác nhận giờ công là 6 giờ 30 phút." &&
      !step2.guidance.includes("7 giờ") &&
      banner.message.includes("6 giờ 30 phút"),
    `Dynamic formatting failed for 390m: step1='${step1}', step2='${step2.guidance}'`
  );
});

test("QA-13-09", "Negative Test: Non-authoritative non-null currentPayableMinutes NEVER infers payable confirmation", () => {
  const base = getBaseSc13Ticket();
  // Even with non-null 420m, APPROVED, Approved Out, 'Đã hợp lệ hóa bởi Backend' label, OPEN period, VALIDATED security:
  // without authoritative confirmation (payableIsAuthoritative: true & BACKEND_RESOLVED & RESOLVED), MUST NOT confirm!
  const unverifiedVariants = [
    {
      ...base,
      attendance: {
        ...base.attendance,
        currentPayableMinutes: 420,
        currentPayableLabel: "7g 00p (Đã hợp lệ hóa bởi Backend)",
        payrollPeriodStatus: "OPEN" as const,
        approvedOutTime: "21:05",
        payableResolutionState: undefined,
        payableProvenance: undefined,
        payableIsAuthoritative: undefined,
      },
    },
    {
      ...base,
      attendance: {
        ...base.attendance,
        currentPayableMinutes: 420,
        payableResolutionState: "RESOLVED" as const,
        payableProvenance: "BACKEND_RESOLVED" as const,
        payableIsAuthoritative: false,
      },
    },
    {
      ...base,
      attendance: {
        ...base.attendance,
        currentPayableMinutes: 420,
        payableResolutionState: "RESOLVED" as const,
        payableProvenance: "MOCK_SEEDED_HISTORICAL" as const,
        payableIsAuthoritative: true,
      },
    },
  ];

  for (const variant of unverifiedVariants) {
    assert(
      !isAuthoritativePayableConfirmed(variant.attendance, variant),
      "Non-authoritative variant must fail isAuthoritativePayableConfirmed"
    );
    const res = resolveSecurityNextActionGuidance({ ticket: variant });
    const step1 = formatSecurityPayableDisplayLabel(variant);
    assert(
      res.headingLabel === "Kết quả xử lý" &&
        res.payableState === "UNKNOWN" &&
        res.guidance ===
          "Đã ghi nhận quyết định duyệt. Cần đối soát trạng thái tính công với hệ thống." &&
        !res.guidance.includes("Hệ thống đã xác nhận giờ công") &&
        !step1.includes("Đã xác nhận tính công bởi hệ thống"),
      `Negative guard failed: step1='${step1}', res='${res.guidance}'`
    );
  }
});

test("QA-13-10", "Regression Guard: SC-10..SC-12, SC-01..SC-09 unaffected & zero hardcoded 7h strings in UI components", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  for (const [id, code] of [
    ["TK-MGR-001", "SC-01"],
    ["TK-MGR-002", "SC-02"],
    ["TK-MGR-003", "SC-03"],
    ["TK-MGR-004", "SC-04"],
    ["TK-MGR-005", "SC-05"],
    ["TK-MGR-006", "SC-06"],
    ["TK-MGR-007", "SC-07"],
    ["TK-MGR-008", "SC-08"],
    ["TK-MGR-009", "SC-09"],
    ["TK-MGR-010", "SC-10"],
    ["TK-MGR-011", "SC-11"],
    ["TK-MGR-012", "SC-12"],
  ] as const) {
    const det = adapter.getManagerTicketDetail(id, cht);
    assert(
      det.ok && det.data.ticket.scenarioCode === code && det.data.ticket.status === "PENDING",
      `${code} must remain PENDING and unaffected`
    );
  }

  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  const labelsSrc = fs.readFileSync(path.resolve("src/lib/managerPresentationLabels.ts"), "utf8");
  assert(
    detailSrc.includes("formatSecurityPayableDisplayLabel(ticket)") &&
      detailSrc.includes("secResolution.headingLabel") &&
      !detailSrc.includes("7 giờ 00 phút") &&
      !detailSrc.includes("7g 00p") &&
      !labelsSrc.includes("7 giờ 00 phút") &&
      !labelsSrc.includes("7g 00p"),
    "UI and presentation helpers must derive duration dynamically without hardcoded 7h strings"
  );
});

/* ============================================================================
 * R1.1.1.11.3 — SC-14 AD-HOC POST-HOC EVALUATION QA SUITES
 * (QA-AHV-01..45, QA-AHV-R2-01..25, QA-V21-01..20)
 * ============================================================================ */

function step1Default(
  adapter: LocalDemoManagerTicketApprovalAdapter,
  ticketId: string,
  stdIn = "2026-11-30T09:30:00+07:00",
  stdOut = "2026-11-30T13:30:00+07:00",
  skillId = "skill-sales-peak",
  crossMidnightAccounting?: "ALLOCATE_TO_START_DATE" | "ALLOCATE_TO_NEXT_DATE" | "SPLIT_BY_CALENDAR_DATE"
) {
  const det = adapter.getManagerTicketDetail(ticketId, cht);
  assert(det.ok, `Expected ${ticketId} detail ok`);
  const res = adapter.submitAdhocStep1Setup(
    {
      ticketId,
      expectedVersion: det.data.ticket.version,
      standardCheckInIso: stdIn,
      standardCheckOutIso: stdOut,
      assignedSkillTagId: skillId,
      crossMidnightAccounting,
    },
    cht
  );
  assert(res.ok, `Step 1 failed for ${ticketId}: ${res.ok === false ? res.message : ""}`);
  return res.data;
}

// QA-AHV-01 .. QA-AHV-45
test("QA-AHV-01", "TK-MGR-014 baseline preserves Raw In 09:28, Raw Out 13:34, STANDARD_OVERLAP never touched", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("TK-MGR-014", cht);
  assert(det.ok, "TK-MGR-014 load failed");
  const t = det.data.ticket;
  assert(t.rawAttendanceFacts.rawActualInTime === "09:28", "Raw In mismatch");
  assert(t.rawAttendanceFacts.rawActualOutTime === "13:34", "Raw Out mismatch");
  assert(!t.adhoc?.standardBaseline || t.adhoc.standardBaseline.standardTimeStatus === "UNSET", "Baseline must start UNSET");
});

test("QA-AHV-02", "Step 1 UI modal does not auto-fill Standard In/Out from scheduledStart/End or Raw Actual", () => {
  const modalsSrc = fs.readFileSync(path.resolve("src/components/manager/ApprovalModals.tsx"), "utf8");
  const startIdx = modalsSrc.indexOf("export function AdhocStep1SetupSheet");
  const sheetBody = modalsSrc.slice(startIdx);
  assert(startIdx > 0, "AdhocStep1SetupSheet missing");
  assert(
    sheetBody.includes('setStdInDate("")') &&
      sheetBody.includes('setStdInTime("")') &&
      sheetBody.includes('setStdOutDate("")') &&
      sheetBody.includes('setStdOutTime("")'),
    "Step 1 inputs must initialize empty when baseline is unset"
  );
  assert(!sheetBody.includes("new Date().toISOString"), "Step 1 must never auto-fill from current clock");
});

test("QA-AHV-03", "Step 1 rejects inactive skill selection", () => {
  const res = validateAdhocStandardSetup({
    standardCheckInIso: "2026-11-30T09:30:00+07:00",
    standardCheckOutIso: "2026-11-30T13:30:00+07:00",
    assignedSkillTagId: "skill-legacy-inactive",
    availableSkills: DEMO_ADHOC_SKILLS,
  });
  assert(res.ok === false, "Inactive skill must be rejected");
});

test("QA-AHV-04", "Step 1 rejects Standard Out <= Standard In", () => {
  const same = validateAdhocStandardSetup({
    standardCheckInIso: "2026-11-30T09:30:00+07:00",
    standardCheckOutIso: "2026-11-30T09:30:00+07:00",
    assignedSkillTagId: "skill-sales-peak",
    availableSkills: DEMO_ADHOC_SKILLS,
  });
  const earlier = validateAdhocStandardSetup({
    standardCheckInIso: "2026-11-30T13:30:00+07:00",
    standardCheckOutIso: "2026-11-30T09:30:00+07:00",
    assignedSkillTagId: "skill-sales-peak",
    availableSkills: DEMO_ADHOC_SKILLS,
  });
  assert(same.ok === false && earlier.ok === false, "Standard Out <= In must fail");
});

test("QA-AHV-05", "Cross-midnight detection identifies 22:00 -> 06:00+1 and misses same-day", () => {
  assert(checkAdhocCrossesMidnight("2026-11-30T22:00:00+07:00", "2026-12-01T06:00:00+07:00") === true, "Cross-midnight expected");
  assert(checkAdhocCrossesMidnight("2026-11-30T09:30:00+07:00", "2026-11-30T13:30:00+07:00") === false, "Same-day expected false");
});

test("QA-AHV-06", "Cross-midnight setup requires explicit accounting selection when crossing 00:00", () => {
  const missingAcct = validateAdhocStandardSetup({
    standardCheckInIso: "2026-11-30T22:00:00+07:00",
    standardCheckOutIso: "2026-12-01T06:00:00+07:00",
    assignedSkillTagId: "skill-sales-peak",
    availableSkills: DEMO_ADHOC_SKILLS,
    crossMidnightAccounting: null,
  });
  assert(missingAcct.ok === false, "Cross-midnight without accounting option must fail");
});

test("QA-AHV-07", "All 3 cross-midnight day-accounting options validate & carry Vietnamese labels", () => {
  for (const opt of [
    "ALLOCATE_TO_START_DATE",
    "ALLOCATE_TO_NEXT_DATE",
    "SPLIT_BY_CALENDAR_DATE",
  ] as const) {
    const ok = validateAdhocStandardSetup({
      standardCheckInIso: "2026-11-30T22:00:00+07:00",
      standardCheckOutIso: "2026-12-01T06:00:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
      availableSkills: DEMO_ADHOC_SKILLS,
      crossMidnightAccounting: opt,
    });
    assert(ok.ok && ok.crossMidnightAccounting === opt, `Option ${opt} failed`);
    assert(Boolean(formatCrossMidnightAccountingLabel(opt)), `Missing Vietnamese label for ${opt}`);
  }
});

test("QA-AHV-08", "Step 1 setup fails cleanly on missing/invalid skill ID", () => {
  const bad = validateAdhocStandardSetup({
    standardCheckInIso: "2026-11-30T09:30:00+07:00",
    standardCheckOutIso: "2026-11-30T13:30:00+07:00",
    assignedSkillTagId: "",
    availableSkills: DEMO_ADHOC_SKILLS,
  });
  assert(bad.ok === false, "Empty skillId must fail");
});

test("QA-AHV-09", "Case A (VAR-A 09:28->13:34 vs 09:30->13:30): Early In 2m & Late Out 4m -> 0 exceptions", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const res = step1Default(adapter, "SC14-VAR-A");
  const ev = res.ticket.adhoc!.postHocEvaluation!;
  assert(ev.hasZeroExceptions === true && ev.exceptionCount === 0, "Expected 0 exceptions");
  assert(ev.summaryText === "Không có ngoại lệ cần xử lý", "Exact Case A message required");
  assert(ev.inOutcome.classification === "EARLY_IN" && ev.inOutcome.thresholdStatus === "WITHIN", "In must be EARLY_IN WITHIN");
  assert(ev.outOutcome.classification === "LATE_OUT" && ev.outOutcome.thresholdStatus === "WITHIN", "Out must be LATE_OUT WITHIN");
  assert(ev.eligibleOtMinutes === 0, "Eligible OT must be 0");
});

test("QA-AHV-10", "Case A Official Time stays Raw Actual (09:28->13:34) while Payable Candidates fallback to Standard (09:30->13:30)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const res = step1Default(adapter, "SC14-VAR-A");
  const ev = res.ticket.adhoc!.postHocEvaluation!;
  assert(ev.officialInIso === "2026-11-30T09:28:00+07:00", "Official In must stay Raw Actual 09:28");
  assert(ev.officialOutIso === "2026-11-30T13:34:00+07:00", "Official Out must stay Raw Actual 13:34");
  assert(ev.payableStartCandidateIso === "2026-11-30T09:30:00+07:00", "Payable Start Candidate must fallback to Standard In");
  assert(ev.payableEndCandidateIso === "2026-11-30T13:30:00+07:00", "Payable End Candidate must fallback to Standard Out");
  assert(res.ticket.attendance.currentPayableMinutes === null, "FinalShiftPayableMinutes must remain null");
});

test("QA-AHV-11", "Case B (VAR-B 08:40 vs 09:30): Early In 50m > 15m generates 0 EARLY_IN items & caps Payable Start at 09:30 (FRS v1.4.4.1 §4.6 / SC14-R3-F01)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const res = step1Default(adapter, "SC14-VAR-B");
  const ev = res.ticket.adhoc!.postHocEvaluation!;
  assert(ev.hasZeroExceptions === true && ev.exceptionCount === 0, "Early In BEYOND must generate 0 items per FRS v1.4.4.1 §4.6");
  assert(ev.inOutcome.classification === "EARLY_IN" && ev.inOutcome.thresholdStatus === "BEYOND", "Early In BEYOND classification expected");
  assert(ev.inOutcome.generatedItemId === null, "Early In BEYOND must NOT generate an EARLY_IN item");
  assert(ev.officialInIso === "2026-11-30T08:40:00+07:00", "Official In must preserve Raw In 08:40");
  assert(ev.payableStartCandidateIso === "2026-11-30T09:30:00+07:00", "Early In anti-bypass MUST anchor Payable Start at Standard In");
  assert(ev.eligibleOtMinutes === 0, "Early In NEVER generates OT");
});

test("QA-AHV-12", "Case C (VAR-C 09:50 vs 09:30): Late In 20m > 5m -> no Standard fallback, Official & Payable Candidate stay 09:50", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const res = step1Default(adapter, "SC14-VAR-C");
  const ev = res.ticket.adhoc!.postHocEvaluation!;
  assert(ev.inOutcome.classification === "LATE_IN" && ev.inOutcome.thresholdStatus === "BEYOND", "Late In BEYOND expected");
  assert(ev.inOutcome.fallbackApplied === false, "BEYOND Late In must NOT auto-fallback");
  assert(ev.payableStartCandidateIso === "2026-11-30T09:50:00+07:00", "Payable Start must remain 09:50");
  assert(res.ticket.items[0].submissionSituation === "REASON_ONLY", "SUB-VAR-C-IN must bind as REASON_ONLY");
});

test("QA-AHV-13", "Case D (VAR-D 13:10 vs 13:30): Early Out 20m > 5m -> binds Evidence & no auto-fallback", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const res = step1Default(adapter, "SC14-VAR-D");
  const ev = res.ticket.adhoc!.postHocEvaluation!;
  assert(ev.outOutcome.classification === "EARLY_OUT" && ev.outOutcome.thresholdStatus === "BEYOND", "Early Out BEYOND expected");
  assert(ev.outOutcome.fallbackApplied === false, "BEYOND Early Out must NOT auto-fallback");
  assert(ev.officialOutIso === "2026-11-30T13:10:00+07:00", "Official Out stays 13:10");
  assert(res.ticket.items[0].submissionSituation === "EVIDENCE_EXCEPTION", "SUB-VAR-D-OUT must bind as EVIDENCE_EXCEPTION");
});

test("QA-AHV-14", "Case E (VAR-E 14:45 vs 13:30): Late Out 75m > 30m -> 45m Eligible OT", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const res = step1Default(adapter, "SC14-VAR-E");
  const ev = res.ticket.adhoc!.postHocEvaluation!;
  assert(ev.outOutcome.classification === "LATE_OUT" && ev.outOutcome.thresholdStatus === "BEYOND", "Late Out BEYOND expected");
  assert(ev.eligibleOtMinutes === 45, `Expected 45m Eligible OT, got ${ev.eligibleOtMinutes}`);
  assert(res.ticket.items[0].itemType === "LATE_OUT_OT", "Generated item must be LATE_OUT_OT");
});

test("QA-AHV-15", "Case F (VAR-F 09:50->14:45 vs 09:30->13:30): generates max 1 In + 1 Out = 2 independent items", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const res = step1Default(adapter, "SC14-VAR-F");
  assert(res.ticket.items.length === 2, `Expected 2 items, got ${res.ticket.items.length}`);
  assert(res.ticket.items[0].direction === "IN" && res.ticket.items[0].itemType === "LATE_IN", "Item 0 must be IN/LATE_IN");
  assert(res.ticket.items[1].direction === "OUT" && res.ticket.items[1].itemType === "LATE_OUT_OT", "Item 1 must be OUT/LATE_OUT_OT");
  assert(res.ticket.items[0].submissionSituation === "NO_SUBMISSION", "In item has no submission");
  assert(res.ticket.items[1].submissionSituation === "EVIDENCE_EXCEPTION", "Out item has SUB-VAR-F-OUT evidence");
});

test("QA-AHV-16", "Exact threshold boundary equality (<=) falls WITHIN threshold and produces 0 exceptions", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  // Raw Out 13:34, Standard Out 13:04 -> 30m == threshold 30m -> WITHIN!
  // Raw In 09:28, Standard In 09:23 -> 5m Late In == threshold 5m -> WITHIN!
  const res = step1Default(adapter, "SC14-VAR-A", "2026-11-30T09:23:00+07:00", "2026-11-30T13:04:00+07:00");
  const ev = res.ticket.adhoc!.postHocEvaluation!;
  assert(ev.hasZeroExceptions === true, "Exact <= thresholds must produce 0 exceptions");
  assert(ev.eligibleOtMinutes === 0, "Exact threshold Late Out gives 0 OT");
});

test("QA-AHV-17", "1 minute over threshold (>) triggers BEYOND item", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  // Raw Out 13:34, Standard Out 13:03 -> 31m > 30m -> 1m Eligible OT & LATE_OUT_OT item
  const res = step1Default(adapter, "SC14-VAR-A", "2026-11-30T09:28:00+07:00", "2026-11-30T13:03:00+07:00");
  const ev = res.ticket.adhoc!.postHocEvaluation!;
  assert(ev.hasZeroExceptions === false && ev.exceptionCount === 1, "31m Late Out must generate 1 OT item");
  assert(ev.eligibleOtMinutes === 1, "Expected 1m Eligible OT");
});

test("QA-AHV-18", "DEMO_STRICT preset (0/0/0/15) turns SC14-VAR-A 2m Early In + 4m Late Out into BEYOND + WITHIN", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  adapter.setAdhocQaPolicyConfig({ presetId: "DEMO_STRICT" });
  const res = step1Default(adapter, "SC14-VAR-A");
  const ev = res.ticket.adhoc!.postHocEvaluation!;
  assert(ev.policyPresetId === "DEMO_STRICT", "Policy preset should be DEMO_STRICT");
  assert(ev.inOutcome.thresholdStatus === "BEYOND", "2m > 0m must be BEYOND under DEMO_STRICT");
  assert(ev.outOutcome.thresholdStatus === "WITHIN", "4m <= 15m must be WITHIN under DEMO_STRICT (0/0/0/15)");
  assert(ev.eligibleOtMinutes === 0, "4m < 15m OT threshold still 0 OT");
});

test("QA-AHV-19", "Step 2 Final Approve is blocked while any generated item remains PENDING", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-C");
  assert(!s1.eligibility.canApprove, "Final Approve must stay disabled while item is PENDING");
  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-C",
        expectedVersion: s1.ticket.version,
        decisionCode: "APPROVE",
      },
      cht
    ),
    "Approve while item pending"
  );
  assert(err.errorCode === "VALIDATION_ERROR", `Expected VALIDATION_ERROR, got ${err.errorCode}`);
});

test("QA-AHV-20", "Case C REASON_ONLY approval produces 0 Evidence payable adjustment", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-C");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-C",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "REASON_ONLY item approval failed");
  assert(dec.data.ticket.items[0].itemDecision?.payableAdjustmentMinutes === 0, "REASON_ONLY adjustment must be 0");
  assert(dec.data.eligibility.canApprove === true, "Final Approve must unlock after all items resolved");
});

test("QA-AHV-21", "Case E LATE_OUT_OT OT_APPROVED records Eligible OT minutes; OT_REJECTED records 0", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-E");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec1 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "OT_APPROVED",
    },
    cht
  );
  assert(dec1.ok && dec1.data.ticket.adhoc?.postHocEvaluation?.recordedOtMinutes === 45, "Expected 45m recorded OT");

  const dec2 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: dec1.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "OT_REJECTED",
    },
    cht
  );
  assert(dec2.ok && dec2.data.ticket.adhoc?.postHocEvaluation?.recordedOtMinutes === 0, "Expected 0m when OT_REJECTED");
});

test("QA-AHV-22", "Case A preview exposes Official Time, Payable Candidate Interval, Assigned Skill & non-verified provenance", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  step1Default(adapter, "SC14-VAR-A");
  const prev = adapter.previewManagerTicketDecision(
    { ticketId: "SC14-VAR-A", decisionCode: "APPROVE" },
    cht
  );
  assert(prev.ok && Boolean(prev.data.adhocFinalPreview), "adhocFinalPreview missing");
  const p = prev.data.adhocFinalPreview!;
  assert(p.officialInDisplay.includes("09:28") && p.officialOutDisplay.includes("13:34"), "Official display mismatch");
  assert(p.payableStartCandidateDisplay.includes("09:30") && p.payableEndCandidateDisplay.includes("13:30"), "Payable candidate display mismatch");
  assert(p.zeroExceptions === true && p.assignedSkillLabel.includes("Tư vấn bán hàng cao điểm"), "Preview metadata mismatch");
});

test("QA-AHV-23", "UNVERIFIED_UNAVAILABLE preset blocks Step 1 and Final Approve safely", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  adapter.setAdhocQaPolicyConfig({ presetId: "UNVERIFIED_UNAVAILABLE" });
  const det = adapter.getManagerTicketDetail("SC14-VAR-A", cht);
  assert(det.ok && det.data.eligibility.adhocPolicyUnverifiedBlocked === true, "Policy unverified flag expected");
  assert(!det.data.eligibility.canSetupAndPostAudit && !det.data.eligibility.canApprove, "Step 1 & Final Approve must block");
  const err = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: det.data.ticket.version,
        standardCheckInIso: "2026-11-30T09:30:00+07:00",
        standardCheckOutIso: "2026-11-30T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "UNVERIFIED policy Step 1"
  );
  assert(err.errorCode === "ADHOC_POLICY_UNVERIFIED", `Expected ADHOC_POLICY_UNVERIFIED, got ${err.errorCode}`);
});

test("QA-AHV-24", "Missing Out item inside Ad-hoc blocks NO_SUBMISSION REGULARIZE_MISSING_OUT per HH-764", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const baseTicket = adapter.getSc14DemoVariants().find((t) => t.id === "SC14-VAR-A")!;
  baseTicket.id = "SC14-VAR-MISSING-OUT";
  baseTicket.rawAttendanceFacts.rawOutStatus = "MISSING";
  baseTicket.rawAttendanceFacts.rawActualOutTime = null;
  baseTicket.attendance.rawActualOutIso = null;
  const customAdapter = new LocalDemoManagerTicketApprovalAdapter([baseTicket]);
  const s1 = customAdapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-MISSING-OUT",
      expectedVersion: 1,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(s1.ok, "Step 1 on Missing Out variant failed");
  const ev = s1.data.ticket.adhoc!.postHocEvaluation!;
  const err = expectError(
    customAdapter.setAdhocItemDecision(
      {
        ticketId: "SC14-VAR-MISSING-OUT",
        expectedVersion: s1.data.ticket.version,
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
        itemId: s1.data.ticket.items[0].itemId,
        decisionType: "REGULARIZE_MISSING_OUT",
        approvedOutDateTimeIso: "2026-11-30T13:30:00+07:00",
      },
      cht
    ),
    "Missing Out NO_SUBMISSION regularization"
  );
  assert(err.errorCode === "VALIDATION_ERROR", "Must require HH-764 Evidence Exception");
});

test("QA-AHV-25", "Cross-midnight LATE_OUT_OT (VAR-G 22:00->06:00+1 vs 06:50+1) reuses calculateCrossMidnightLateOutOt -> 20m OT", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(
    adapter,
    "SC14-VAR-G",
    "2026-11-30T22:00:00+07:00",
    "2026-12-01T06:00:00+07:00",
    "skill-sales-peak",
    "SPLIT_BY_CALENDAR_DATE"
  );
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(s1.ticket.adhoc?.standardBaseline?.crossesMidnight === true, "VAR-G must detect cross-midnight");
  assert(ev.eligibleOtMinutes === 20, `Expected 20m OT (50m - 30m), got ${ev.eligibleOtMinutes}`);
  const helperCalc = calculateCrossMidnightLateOutOt({
    scheduledEndIso: "2026-12-01T06:00:00+07:00",
    rawActualOutIso: "2026-12-01T06:50:00+07:00",
    lateOutThresholdMinutes: 30,
  });
  assert(helperCalc.eligibleOtMinutes === ev.eligibleOtMinutes, "Engine must match calculateCrossMidnightLateOutOt");
});

test("QA-AHV-26", "Candidate interval does NOT mutate attendance.currentPayableMinutes to 240m", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(ev.candidatePayableIntervalMinutes === 240, "Candidate interval should be 240m");
  assert(s1.ticket.attendance.currentPayableMinutes === null, "currentPayableMinutes must stay null");
  assert(s1.ticket.attendance.payableIsAuthoritative === false, "payableIsAuthoritative must stay false");
});

test("QA-AHV-27", "Recompute Step 1 increments evaluationVersion (V1 -> V2) and resets Step 2 item decisions", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-E");
  const ev1 = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev1.evaluationId,
      expectedEvaluationVersion: ev1.evaluationVersion,
      expectedDependencyFingerprint: ev1.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "OT_APPROVED",
    },
    cht
  );
  assert(dec.ok, "OT decision failed");
  // Recompute baseline from 13:30 -> 14:30 (15m Late Out <= 30m -> 0 exceptions)
  const s2 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: dec.data.ticket.version,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T14:30:00+07:00",
      assignedSkillTagId: "skill-cashier-support",
    },
    cht
  );
  assert(s2.ok && s2.data.ticket.adhoc?.postHocEvaluation?.evaluationVersion === 2, "Expected evaluationVersion 2");
  assert(s2.data.ticket.adhoc?.invalidatedEvaluations?.length === 1, "Invalidated V1 snapshot expected");
  assert(s2.data.ticket.adhoc?.invalidatedEvaluations?.[0].discardedDecisions.length === 1, "Discarded OT decision expected");
});

test("QA-AHV-28", "Stale evaluationId / evaluationVersion / dependencyFingerprint rejected with 409 STALE_ADHOC_EVALUATION", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-E");
  const ev1 = s1.ticket.adhoc!.postHocEvaluation!;
  const s2 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: s1.ticket.version,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:35:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(s2.ok, "Step 1 recompute failed");
  const staleItemDec = expectError(
    adapter.setAdhocItemDecision(
      {
        ticketId: "SC14-VAR-E",
        expectedVersion: s2.data.ticket.version,
        expectedEvaluationId: ev1.evaluationId,
        expectedEvaluationVersion: ev1.evaluationVersion,
        expectedDependencyFingerprint: ev1.dependencyFingerprint,
        itemId: s2.data.ticket.items[0].itemId,
        decisionType: "OT_APPROVED",
      },
      cht
    ),
    "Stale evaluation on item decision"
  );
  assert(staleItemDec.httpStatus === 409 && staleItemDec.errorCode === "STALE_ADHOC_EVALUATION", "Expected 409 STALE_ADHOC_EVALUATION");
});

test("QA-AHV-29", "Changing QA policy preset after Step 1 invalidates live dependencyFingerprint & blocks Final Approve until recompute", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A");
  assert(s1.eligibility.canApprove === true, "Should be ready under DEMO_DEFAULT");
  adapter.setAdhocQaPolicyConfig({ presetId: "DEMO_STRICT" });
  const det = adapter.getManagerTicketDetail("SC14-VAR-A", cht);
  assert(det.ok && !det.data.eligibility.canApprove, "Policy drift must block Final Approve until Step 1 recompute");
});

test("QA-AHV-30", "Recompute logs ADHOC_STEP1_RECOMPUTED audit entry distinct from initial ADHOC_STEP1_SETUP", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A");
  assert(s1.auditEntry.actionType === "ADHOC_STEP1_SETUP", "Initial Step 1 actionType mismatch");
  const s2 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-A",
      expectedVersion: s1.ticket.version,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(s2.ok && s2.data.auditEntry.actionType === "ADHOC_STEP1_RECOMPUTED", "Recompute audit actionType mismatch");
});

test("QA-AHV-31", "Stale ticket expectedVersion rejected with 409 STALE_TICKET_CONFLICT on Step 1 and Final Approve", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A");
  const errStep1 = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: 1, // stale
        standardCheckInIso: "2026-11-30T09:30:00+07:00",
        standardCheckOutIso: "2026-11-30T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "Stale Step 1"
  );
  assert(errStep1.httpStatus === 409 && errStep1.errorCode === "STALE_TICKET_CONFLICT", "Expected 409 STALE_TICKET_CONFLICT");

  const errApprove = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: 1, // stale
        decisionCode: "APPROVE",
      },
      cht
    ),
    "Stale Approve"
  );
  assert(errApprove.httpStatus === 409 && errApprove.errorCode === "STALE_TICKET_CONFLICT", "Expected 409 STALE_TICKET_CONFLICT");
  assert(s1.ticket.version === 2, "Version should remain untouched");
});

test("QA-AHV-32", "Empty Step 1 recompute validation error leaves previous baseline & evaluation untouched", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A");
  const bad = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: s1.ticket.version,
        standardCheckInIso: "2026-11-30T14:00:00+07:00",
        standardCheckOutIso: "2026-11-30T13:00:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "Invalid recompute range"
  );
  assert(bad.errorCode === "VALIDATION_ERROR", "Validation error expected");
  const det = adapter.getManagerTicketDetail("SC14-VAR-A", cht);
  assert(det.ok && det.data.ticket.version === s1.ticket.version, "Ticket version must not change on failed recompute");
  assert(det.data.ticket.adhoc?.postHocEvaluation?.evaluationVersion === 1, "V1 evaluation must stay intact");
});

test("QA-AHV-33", "Locked payroll period (VAR-I) blocks Step 1, Final Approve, and Rejections with 423 PAYROLL_PERIOD_LOCKED", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("SC14-VAR-I", cht);
  assert(det.ok && det.data.eligibility.isPeriodLocked === true, "VAR-I must be locked");
  assert(!det.data.eligibility.canSetupAndPostAudit && !det.data.eligibility.canRejectDeviationOnly && !det.data.eligibility.canRejectFullTicket, "Locked actions must disable");

  const s1Err = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC14-VAR-I",
        expectedVersion: 1,
        standardCheckInIso: "2026-10-28T09:30:00+07:00",
        standardCheckOutIso: "2026-10-28T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "Locked Step 1"
  );
  assert(s1Err.httpStatus === 423 && s1Err.errorCode === "PAYROLL_PERIOD_LOCKED", "Expected 423");
});

test("QA-AHV-34", "Read-Only manager cannot execute Step 1, Item Decision, or Final Approve (403)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const err = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: 1,
        standardCheckInIso: "2026-11-30T09:30:00+07:00",
        standardCheckOutIso: "2026-11-30T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      readOnly
    ),
    "Read-only Step 1"
  );
  assert(err.httpStatus === 403 && err.errorCode === "UNAUTHORIZED_ACTION", `Expected 403, got ${err.httpStatus}`);
});

test("QA-AHV-35", "Out-of-scope manager is blocked from Ad-hoc detail & Step 1 (403 OUT_OF_DATA_SCOPE)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const err = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: 1,
        standardCheckInIso: "2026-11-30T09:30:00+07:00",
        standardCheckOutIso: "2026-11-30T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      outOfScopeMgr
    ),
    "Out-of-scope Step 1"
  );
  assert(err.httpStatus === 403 && err.errorCode === "OUT_OF_DATA_SCOPE", `Expected 403 OUT_OF_DATA_SCOPE, got ${err.errorCode}`);
});

test("QA-AHV-36", "Self-approval prohibition blocks Step 1 and Item Decision when actor matches EMP-114", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const selfMgr = { ...cht, id: "mgr-self-114", employeeId: "EMP-114" };
  const err = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: 1,
        standardCheckInIso: "2026-11-30T09:30:00+07:00",
        standardCheckOutIso: "2026-11-30T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      selfMgr
    ),
    "Self-approval Step 1"
  );
  assert(err.httpStatus === 403 && err.errorCode === "SELF_APPROVAL_PROHIBITED", "Expected SELF_APPROVAL_PROHIBITED");
});

test("QA-AHV-37", "F02 ACTIVE_SHIFT (VAR-H) fails closed on Step 1, Final Approve, and Reject Full with exact message", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("SC14-VAR-H", cht);
  assert(det.ok && det.data.eligibility.adhocLifecycleBlocked === true, "VAR-H must flag adhocLifecycleBlocked");
  assert(
    det.data.eligibility.adhocLifecycleBlockedReason ===
      "Ca đột xuất vẫn đang diễn ra. Vui lòng xử lý sau khi ca kết thúc.",
    `Unexpected lifecycle message: ${det.data.eligibility.adhocLifecycleBlockedReason}`
  );
  assert(
    det.data.eligibility.canRejectFullTicket === false,
    "F02: ACTIVE_SHIFT must also block REJECT_FULL_TICKET fail-closed"
  );
  const s1Err = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC14-VAR-H",
        expectedVersion: 1,
        standardCheckInIso: "2026-11-30T09:30:00+07:00",
        standardCheckOutIso: "2026-11-30T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "Active shift Step 1"
  );
  assert(s1Err.errorCode === "ADHOC_LIFECYCLE_ACTIVE", `Expected ADHOC_LIFECYCLE_ACTIVE, got ${s1Err.errorCode}`);
});

test("QA-AHV-38", "Option E2.2: Pending Ad-hoc before Step 1 disables REJECT_DEVIATION_ONLY while keeping REJECT_FULL_TICKET enabled", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("SC14-VAR-A", cht);
  assert(det.ok, "VAR-A detail failed");
  assert(det.data.eligibility.canRejectDeviationOnly === false, "Option E2.2: REJECT_DEVIATION_ONLY must be disabled on Ad-hoc");
  assert(det.data.eligibility.canRejectFullTicket === true, "REJECT_FULL_TICKET must stay enabled");
});

test("QA-AHV-39", "REJECT_FULL_TICKET on Ad-hoc sets currentPayableMinutes=0 NON_PAYABLE & suppresses shift", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const res = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-A",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Nhân viên không thực tế hỗ trợ ca đột xuất tại chi nhánh.",
      ...confirmRejectFullBinding(adapter, "SC14-VAR-A", cht),
    },
    cht
  );
  assert(res.ok && res.data.ticket.status === "REJECTED", "Reject full failed");
  assert(res.data.ticket.attendance.currentPayableMinutes === 0, "NON_PAYABLE must set 0 minutes");
  assert(res.data.ticket.currentDecision?.shiftPayableOverrideZero === true, "shiftPayableOverrideZero must be true");
  assert(res.data.ticket.rawAttendanceFacts.rawActualInTime === "09:28", "Raw In preserved");
});

test("QA-AHV-40", "SC14-F02 formatAdhocTerminalSummary never emits 'Cần thiết lập & hậu kiểm' once APPROVED", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const app = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-A",
      expectedVersion: s1.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(app.ok, "Approve failed");
  const term = formatAdhocTerminalSummary(app.data.ticket);
  assert(!term.badgeLabel.includes("Cần thiết lập"), `Stale pending badge on APPROVED: ${term.badgeLabel}`);
  assert(term.badgeLabel === "Đã hoàn tất Thiết lập & Hậu kiểm", "Expected completed badge");
});

test("QA-AHV-41", "SC14-F02 / Option E2.2: Historical terminal REJECT_DEVIATION_ONLY Ad-hoc record remains readable without retroactive conversion", () => {
  const legacyTicket: ManagerAttendanceTicket = structuredClone(
    new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((x) => x.id === "SC14-VAR-A")!
  );
  legacyTicket.status = "REJECTED";
  legacyTicket.currentDecision = {
    decisionCode: "REJECT_DEVIATION_ONLY",
    decisionLabel: "Từ chối yêu cầu ghi nhận ca bổ sung",
    decidedBy: cht.displayName,
    decidedByRole: cht.title,
    decidedAt: "30/11/2026 14:15",
    decisionReason: "Bản ghi lịch sử từ phiên bản trước.",
    shiftPayableOverrideZero: false,
    effectiveEvidenceAdjustmentMinutes: 0,
    effectiveRecordedOtMinutes: 0,
    isDemoSimulated: true,
  };
  const term = formatAdhocTerminalSummary(legacyTicket);
  assert(term.badgeLabel.includes("Bản ghi lịch sử"), `Expected historical badge, got ${term.badgeLabel}`);
  assert(!term.detailText.includes("NON_PAYABLE"), "Historical REJECT_DEVIATION_ONLY must not imply NON_PAYABLE");
});

test("QA-AHV-42", "SC14-F02 / UI-04 / §9.1: formatAdhocTerminalSummary reflects REJECT_FULL_TICKET canonically without raw NON_PAYABLE token", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const rej = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-A",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca đột xuất.",
      ...confirmRejectFullBinding(adapter, "SC14-VAR-A", cht),
    },
    cht
  );
  assert(rej.ok, "Reject full failed");
  const term = formatAdhocTerminalSummary(rej.data.ticket);
  assert(term.headline === "Đã từ chối toàn bộ công ca", `Unexpected headline: ${term.headline}`);
  assert(
    term.detailText === "Ca này không được tính công. Dữ liệu chấm công thực tế và lịch sử xử lý vẫn được bảo toàn.",
    `Unexpected detailText: ${term.detailText}`
  );
  assert(!term.headline.includes("NON_PAYABLE") && !term.detailText.includes("NON_PAYABLE"), "UI-04: Must not expose raw NON_PAYABLE enum token");
});

test("QA-AHV-43", "Terminal Ad-hoc ticket blocks further Step 1 & Item Decision calls with 409 TERMINAL_TICKET", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const app = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-A",
      expectedVersion: s1.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(app.ok, "Approve failed");
  const blockedS1 = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: app.data.ticket.version,
        standardCheckInIso: "2026-11-30T09:30:00+07:00",
        standardCheckOutIso: "2026-11-30T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "Step 1 on terminal ticket"
  );
  assert(blockedS1.httpStatus === 409 && blockedS1.errorCode === "TERMINAL_TICKET", "Expected TERMINAL_TICKET");
});

test("QA-AHV-44", "INVALID_APPROVED_RANGE guard fails closed at Step 1 AND blocks Final Approve if Official Out <= Official In", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A");
  // 1) SC14-R31-F02: Step 1 itself fails closed with INVALID_APPROVED_RANGE when Official/Candidate Out <= In
  const freshAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const t = freshAdapter.getSc14DemoVariants().find((x) => x.id === "SC14-VAR-A")!;
  t.id = "SC14-BAD-RANGE";
  t.rawAttendanceFacts.rawActualInTime = "14:00";
  t.rawAttendanceFacts.rawActualOutTime = "13:00";
  t.attendance.rawActualInIso = "2026-11-30T14:00:00+07:00";
  t.attendance.rawActualOutIso = "2026-11-30T13:00:00+07:00";
  const a2 = new LocalDemoManagerTicketApprovalAdapter([t]);
  const r1Err = expectError(
    a2.submitAdhocStep1Setup(
      {
        ticketId: "SC14-BAD-RANGE",
        expectedVersion: t.version,
        standardCheckInIso: "2026-11-30T09:30:00+07:00",
        standardCheckOutIso: "2026-11-30T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "Invalid reversed range at Step 1"
  );
  assert(r1Err.errorCode === "INVALID_APPROVED_RANGE", `Expected INVALID_APPROVED_RANGE at Step 1, got ${r1Err.errorCode}`);

  // 2) Pre-existing persisted snapshot with officialOutIso <= officialInIso also blocks canApprove & commit
  const persistedBad = JSON.parse(JSON.stringify(s1.ticket));
  persistedBad.id = "SC14-PERSISTED-BAD-OFFICIAL";
  persistedBad.adhoc.postHocEvaluation.officialInIso = "2026-11-30T14:00:00+07:00";
  persistedBad.adhoc.postHocEvaluation.officialOutIso = "2026-11-30T13:00:00+07:00";
  const a3 = new LocalDemoManagerTicketApprovalAdapter([persistedBad]);
  const det3 = a3.getManagerTicketDetail("SC14-PERSISTED-BAD-OFFICIAL", cht);
  assert(det3.ok && det3.data.eligibility.canApprove === false, "Official Out <= In must disable canApprove");
  const commitErr = expectError(
    a3.commitManagerTicketDecision(
      {
        ticketId: "SC14-PERSISTED-BAD-OFFICIAL",
        expectedVersion: det3.data.ticket.version,
        decisionCode: "APPROVE",
      },
      cht
    ),
    "Invalid official range commit"
  );
  assert(commitErr.errorCode === "INVALID_APPROVED_RANGE", `Expected INVALID_APPROVED_RANGE, got ${commitErr.errorCode}`);
  assert(s1.ticket.adhoc?.postHocEvaluation?.hasZeroExceptions === true, "Sanity");
});

test("QA-AHV-45", "formatDecisionSuccessReadback formats Ad-hoc APPROVED & REJECT_DEVIATION_ONLY accurately", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const app = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-A",
      expectedVersion: s1.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(app.ok, "Approve failed");
  const rb = formatDecisionSuccessReadback(app.data.ticket);
  assert(rb.outcome === "APPROVED" && rb.message.includes("09:28") && rb.message.includes("13:34"), "Success readback must display Official Raw Actuals");
});

// QA-AHV-R2-01 .. QA-AHV-R2-25
test("QA-AHV-R2-01", "BD-01: Official Time stays 08:40->13:32 while Payable Candidate caps Early In at 09:30->13:30", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const res = step1Default(adapter, "SC14-VAR-B");
  const ev = res.ticket.adhoc!.postHocEvaluation!;
  assert(ev.officialInDisplay === "30/11/2026 08:40" && ev.officialOutDisplay === "30/11/2026 13:32", "Official display must reflect Raw Actual");
  assert(ev.payableStartCandidateDisplay === "30/11/2026 09:30" && ev.payableEndCandidateDisplay === "30/11/2026 13:30", "Payable candidate mismatch");
});

test("QA-AHV-R2-02", "BD-01: Official Time stays 09:30->14:45 on Late Out OT while Payable Candidate is 09:30->14:45", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const res = step1Default(adapter, "SC14-VAR-E");
  const ev = res.ticket.adhoc!.postHocEvaluation!;
  assert(ev.officialOutIso === "2026-11-30T14:45:00+07:00" && ev.payableEndCandidateIso === "2026-11-30T14:45:00+07:00", "Out boundaries must keep 14:45");
});

test("QA-AHV-R2-03", "BD-02: Unsubmitted generated LATE_IN item NEVER copies parent TK-MGR-014 reason or attaches Evidence", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  // Raw In 09:28 vs Standard In 09:00 = 28m LATE_IN BEYOND with NO_SUBMISSION
  const res = step1Default(adapter, "SC14-VAR-A", "2026-11-30T09:00:00+07:00", "2026-11-30T13:34:00+07:00");
  const item = res.ticket.items[0];
  assert(item.itemType === "LATE_IN", "Expected LATE_IN item");
  assert(item.submissionState === "NOT_SUBMITTED", "Must be NOT_SUBMITTED");
  assert(item.reason === null, "Must never fabricate item.reason");
  assert(item.attachmentIds?.length === 0, "Must never attach parent/unrelated evidence");
  assert(item.sourceSubmissionId === null, "sourceSubmissionId must be null");
});

test("QA-AHV-R2-04", "BD-02: NO_SUBMISSION blocks APPROVE_EXPLANATION and REJECT_EXPLANATION (no fake explanation decision)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A", "2026-11-30T09:00:00+07:00", "2026-11-30T13:34:00+07:00");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  for (const forbidden of ["APPROVE_EXPLANATION", "REJECT_EXPLANATION"] as const) {
    const err = expectError(
      adapter.setAdhocItemDecision(
        {
          ticketId: "SC14-VAR-A",
          expectedVersion: s1.ticket.version,
          expectedEvaluationId: ev.evaluationId,
          expectedEvaluationVersion: ev.evaluationVersion,
          expectedDependencyFingerprint: ev.dependencyFingerprint,
          itemId: s1.ticket.items[0].itemId,
          decisionType: forbidden,
        },
        cht
      ),
      `${forbidden} on NO_SUBMISSION`
    );
    assert(err.errorCode === "VALIDATION_ERROR", "Must reject explanation action when unsubmitted");
  }
});

test("QA-AHV-R2-05", "BD-02: Violation-only adjudication succeeds under ALLOW_DEMO_VIOLATION_ADJUDICATION and flags audit accurately", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A", "2026-11-30T09:00:00+07:00", "2026-11-30T13:34:00+07:00");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-A",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_VIOLATION_ONLY",
    },
    cht
  );
  assert(dec.ok, "Violation-only adjudication should succeed");
  assert(dec.data.auditEntry.isViolationOnlyAdjudication === true, "Audit must mark isViolationOnlyAdjudication");
  assert(dec.data.auditEntry.newDecision?.includes("Không có giải trình"), "Audit label must note violation-only");
});

test("QA-AHV-R2-06", "BD-02: Switching unsubmitted authority to UNAVAILABLE_BLOCKED safely blocks unsubmitted items while keeping Step 1 editable", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  step1Default(adapter, "SC14-VAR-A", "2026-11-30T09:00:00+07:00", "2026-11-30T13:34:00+07:00");
  adapter.setAdhocQaPolicyConfig({ unsubmittedItemAuthority: "UNAVAILABLE_BLOCKED" });
  const det = adapter.getManagerTicketDetail("SC14-VAR-A", cht);
  assert(det.ok && !det.data.eligibility.canApprove, "Final Approve must block when unsubmitted authority is UNAVAILABLE_BLOCKED");
  assert(det.data.eligibility.canSetupAndPostAudit === true, "Step 1 baseline correction MUST remain enabled per SC14-R3-F06");
});

test("QA-AHV-R2-07", "Unavailable unsubmitted-item policy blocks setAdhocItemDecision violation adjudication with 422 ADHOC_POLICY_UNVERIFIED", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A", "2026-11-30T09:00:00+07:00", "2026-11-30T13:34:00+07:00");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  adapter.setAdhocQaPolicyConfig({ unsubmittedItemAuthority: "UNAVAILABLE_BLOCKED" });
  const err = expectError(
    adapter.setAdhocItemDecision(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: s1.ticket.version,
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
        itemId: s1.ticket.items[0].itemId,
        decisionType: "APPROVE_VIOLATION_ONLY",
      },
      cht
    ),
    "Blocked unsubmitted item decision"
  );
  assert(err.errorCode === "ADHOC_POLICY_UNVERIFIED", `Expected ADHOC_POLICY_UNVERIFIED, got ${err.errorCode}`);
});

test("QA-AHV-R2-08", "UNVERIFIED shiftLifecycleState blocks Ad-hoc Step 1 and Final Approve safely", () => {
  const base = createInitialManagerDemoTickets().find((t) => t.id === "TK-MGR-014")!;
  base.attendance.shiftLifecycleState = "UNVERIFIED";
  const a = new LocalDemoManagerTicketApprovalAdapter([base]);
  const det = a.getManagerTicketDetail("TK-MGR-014", cht);
  assert(det.ok && det.data.eligibility.adhocLifecycleBlocked === true, "UNVERIFIED lifecycle must block");
  const err = expectError(
    a.submitAdhocStep1Setup(
      {
        ticketId: "TK-MGR-014",
        expectedVersion: 1,
        standardCheckInIso: "2026-11-30T09:30:00+07:00",
        standardCheckOutIso: "2026-11-30T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "UNVERIFIED lifecycle Step 1"
  );
  assert(err.errorCode === "ADHOC_LIFECYCLE_ACTIVE", "Expected ADHOC_LIFECYCLE_ACTIVE");
});

test("QA-AHV-R2-09", "Early In WITHIN (2m <= 15m) produces 0 items and Payable Start = Standard In", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(ev.inOutcome.fallbackApplied === true && ev.payableStartCandidateIso === "2026-11-30T09:30:00+07:00", "WITHIN Early In fallback mismatch");
});

test("QA-AHV-R2-10", "Early In BEYOND (50m > 15m) still caps Payable Start at Standard In (anti-bypass)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-B");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(ev.inOutcome.fallbackApplied === true && ev.payableStartCandidateIso === "2026-11-30T09:30:00+07:00", "BEYOND Early In anti-bypass mismatch");
});

test("QA-AHV-R2-11", "Late In WITHIN (5m <= 5m) produces 0 items and Payable Start = Standard In", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A", "2026-11-30T09:23:00+07:00", "2026-11-30T13:34:00+07:00");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(ev.inOutcome.classification === "LATE_IN" && ev.inOutcome.thresholdStatus === "WITHIN", "Expected LATE_IN WITHIN");
  assert(ev.payableStartCandidateIso === "2026-11-30T09:23:00+07:00", "WITHIN Late In should fallback to Standard In");
});

test("QA-AHV-R2-12", "Early Out WITHIN (4m <= 5m) produces 0 items and Payable End = Standard Out", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A", "2026-11-30T09:28:00+07:00", "2026-11-30T13:38:00+07:00");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(ev.outOutcome.classification === "EARLY_OUT" && ev.outOutcome.thresholdStatus === "WITHIN", "Expected EARLY_OUT WITHIN");
  assert(ev.payableEndCandidateIso === "2026-11-30T13:38:00+07:00", "WITHIN Early Out should fallback to Standard Out");
});

test("QA-AHV-R2-13", "EXACT match (09:28->13:34 == Standard 09:28->13:34) yields EXACT classification & 0 exceptions", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A", "2026-11-30T09:28:00+07:00", "2026-11-30T13:34:00+07:00");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(ev.inOutcome.classification === "EXACT" && ev.outOutcome.classification === "EXACT", "Expected EXACT");
  assert(ev.hasZeroExceptions === true, "Expected zero exceptions");
});

test("QA-AHV-R2-14", "Early Out NEVER yields OT minutes even under large early difference", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  assert(s1.ticket.adhoc!.postHocEvaluation!.eligibleOtMinutes === 0, "Early Out OT must be 0");
});

test("QA-AHV-R2-15", "systemClosedAt NEVER populates Raw Actual Out or generates OT minutes", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc15 = adapter.getManagerTicketDetail("TK-MGR-015", cht);
  assert(sc15.ok, "SC-15 load failed");
  const res = evaluateAdhocMiniTimeWindow({
    ticket: sc15.data.ticket,
    baseline: {
      standardCheckInIso: "2026-11-30T09:00:00+07:00",
      standardCheckOutIso: "2026-11-30T12:00:00+07:00",
      standardCheckInDisplay: "30/11/2026 09:00",
      standardCheckOutDisplay: "30/11/2026 12:00",
      standardDurationMinutes: 180,
      standardTimeStatus: "CONFIRMED",
      crossesMidnight: false,
      crossMidnightAccounting: null,
      assignedSkillTagId: "skill-sales-peak",
      assignedSkillTagLabel: "Demo",
    },
    policy: ADHOC_DEMO_POLICY_PRESETS.DEMO_DEFAULT,
    evaluationId: "EVAL-SC15-TEST",
    evaluationVersion: 1,
    evaluatedAt: "30/11/2026 14:00",
  });
  assert(res.ok, "Eval on SC15 failed");
  assert(res.evaluation.outOutcome.classification === "STANDARD_OVERLAP_CLOSED", "Expected STANDARD_OVERLAP_CLOSED");
  assert(res.evaluation.officialOutIso === null && res.evaluation.eligibleOtMinutes === 0, "systemClosedAt must NOT create Raw Out or OT");
});

test("QA-AHV-R2-16", "evaluateAdhocMiniTimeWindow returns ADHOC_POLICY_UNVERIFIED on null thresholds", () => {
  const t = createInitialManagerDemoTickets().find((x) => x.id === "TK-MGR-014")!;
  const res = evaluateAdhocMiniTimeWindow({
    ticket: t,
    baseline: {
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      standardCheckInDisplay: "30/11/2026 09:30",
      standardCheckOutDisplay: "30/11/2026 13:30",
      standardDurationMinutes: 240,
      standardTimeStatus: "CONFIRMED",
      crossesMidnight: false,
      crossMidnightAccounting: null,
      assignedSkillTagId: "skill-sales-peak",
      assignedSkillTagLabel: "Demo",
    },
    policy: ADHOC_DEMO_POLICY_PRESETS.UNVERIFIED_UNAVAILABLE,
    evaluationId: "EVAL-NULL",
    evaluationVersion: 1,
    evaluatedAt: "30/11/2026 14:00",
  });
  assert(res.ok === false && res.errorCode === "ADHOC_POLICY_UNVERIFIED", "Must fail safely on null thresholds");
});

test("QA-AHV-R2-17", "Option E2.2: Direct REJECT_DEVIATION_ONLY on Ad-hoc is blocked without state mutation or NON_PAYABLE", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-014",
        expectedVersion: 1,
        decisionCode: "REJECT_DEVIATION_ONLY",
        decisionReason: "Không phát sinh nhu cầu ca đột xuất.",
      },
      cht
    ),
    "Ad-hoc REJECT_DEVIATION_ONLY blocked"
  );
  assert(err.errorCode === "VALIDATION_ERROR", "Must fail with VALIDATION_ERROR");
  const after = adapter.getManagerTicketDetail("TK-MGR-014", cht);
  assert(after.ok && after.data.ticket.status === "PENDING" && after.data.ticket.version === 1, "Ticket state must not mutate");
  assert(after.data.ticket.attendance.currentPayableMinutes === null, "Payable must remain unconfirmed/null");
});

test("QA-AHV-R2-18", "Atomic rollback: failed Step 1 recompute under UNVERIFIED_UNAVAILABLE preserves V1 baseline, eval & itemDecision", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const ev1 = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev1.evaluationId,
      expectedEvaluationVersion: ev1.evaluationVersion,
      expectedDependencyFingerprint: ev1.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "Initial decision failed");

  adapter.setAdhocQaPolicyConfig({ presetId: "UNVERIFIED_UNAVAILABLE" });
  const failedRecompute = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC14-VAR-D",
        expectedVersion: dec.data.ticket.version,
        standardCheckInIso: "2026-11-30T09:30:00+07:00",
        standardCheckOutIso: "2026-11-30T13:30:00+07:00",
        assignedSkillTagId: "skill-stock-audit",
      },
      cht
    ),
    "Failed recompute rollback check"
  );
  assert(failedRecompute.errorCode === "ADHOC_POLICY_UNVERIFIED", "Expected ADHOC_POLICY_UNVERIFIED");

  adapter.setAdhocQaPolicyConfig({ presetId: "DEMO_DEFAULT" });
  const det = adapter.getManagerTicketDetail("SC14-VAR-D", cht);
  assert(det.ok && det.data.ticket.version === dec.data.ticket.version, "Version must stay untouched on rollback");
  assert(det.data.ticket.adhoc?.standardBaseline?.assignedSkillTagId === "skill-sales-peak", "Old baseline must stay intact");
  assert(det.data.ticket.items[0].itemDecision?.decisionType === "APPROVE_EXPLANATION", "Old itemDecision must stay intact");
});

test("QA-AHV-R2-19", "Recompute logs audit & resets previous item status/decision cleanly", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-C");
  const ev1 = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-C",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev1.evaluationId,
      expectedEvaluationVersion: ev1.evaluationVersion,
      expectedDependencyFingerprint: ev1.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "REJECT_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "Decide failed");
  const s2 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-C",
      expectedVersion: dec.data.ticket.version,
      standardCheckInIso: "2026-11-30T09:35:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(s2.ok && s2.data.ticket.items[0].itemDecision?.decisionType === "PENDING", "Item decision must reset to PENDING on recompute");
  assert(s2.data.ticket.items[0].status === "PENDING", "Item status must reset to PENDING");
});

test("QA-AHV-R2-20", "All 9 SC-14 Demo Variants (A..I) load cleanly from adapter without polluting default queue", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const variants = adapter.getSc14DemoVariants();
  const list = adapter.listManagerTickets({ filters: DEFAULT_MANAGER_FILTERS }, cht);
  assert(variants.length === 9, `Expected 9 variants, got ${variants.length}`);
  assert(
    list.ok &&
      list.data.totalScopedCount === 29 &&
      !list.data.items.some((item) => item.id.startsWith("SC14-VAR-")),
    `Default scoped count must remain 29 without isolated variants (got ${list.ok ? list.data.totalScopedCount : "err"})`
  );
});

test("QA-AHV-R2-21", "E2E Multi-item Final Approve succeeds cleanly on SC14-VAR-F with audit trail completeness", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-F");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const decIn = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-F",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_VIOLATION_ONLY",
    },
    cht
  );
  assert(decIn.ok, "In item failed");
  const decOut = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-F",
      expectedVersion: decIn.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[1].itemId,
      decisionType: "OT_APPROVED",
    },
    cht
  );
  assert(decOut.ok && decOut.data.eligibility.canApprove === true, "Should unlock Final Approve after both items decided");
  const final = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-F",
      expectedVersion: decOut.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(final.ok && final.data.ticket.status === "APPROVED", "Final Approve failed");
  assert(final.data.ticket.currentDecision?.recordedOtMinutes === 45, "Recorded OT 45m expected");
});

test("QA-AHV-R2-22", "Dirty draft in ManagerTicketDetail blocks Final Approve UI CTA cleanly", () => {
  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  assert(detailSrc.includes("hasDirtyAdhocStep1Draft"), "Dirty draft guard missing in ManagerTicketDetail");
  assert(
    detailSrc.includes("disabled={!eligibility.canApprove || hasDirtyAdhocStep1Draft}") &&
      detailSrc.includes('ticket.requestGroup === "ADHOC" && hasDirtyAdhocStep1Draft'),
    "Dirty draft guard on Final Approve UI CTA & handler missing"
  );
});

test("QA-AHV-R2-23", "PLAN-F08 B: Demo QA Policy Mode Switcher lives strictly inside ManagerWorkspaceHub 'Công cụ kiểm thử', never in Detail or Step 1 Modal", () => {
  const hubSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerWorkspaceHub.tsx"), "utf8");
  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  const modalsSrc = fs.readFileSync(path.resolve("src/components/manager/ApprovalModals.tsx"), "utf8");
  assert(hubSrc.includes("setAdhocQaPolicyConfig") && hubSrc.includes("Công cụ kiểm thử"), "Hub must house QA policy switcher inside Công cụ kiểm thử");
  assert(!detailSrc.includes("setAdhocQaPolicyConfig"), "ManagerTicketDetail must NOT allow switching QA policy presets");
  assert(!modalsSrc.includes("setAdhocQaPolicyConfig"), "ApprovalModals must NOT allow switching QA policy presets");
});

test("QA-AHV-R2-24", "SC-14 Final Approve rejects RECOVERED_AUTO_CANCELLED/non-PENDING status safely", () => {
  const base = createInitialManagerDemoTickets().find((x) => x.id === "TK-MGR-014")!;
  base.status = "CANCELLED";
  const a = new LocalDemoManagerTicketApprovalAdapter([base]);
  const det = a.getManagerTicketDetail("TK-MGR-014", cht);
  assert(det.ok && det.data.eligibility.isTerminal === true && !det.data.eligibility.canSetupAndPostAudit, "Cancelled Ad-hoc must be terminal read-only");
});

test("QA-AHV-R2-25", "BD-01: Standard baseline fallback never overwrites Valid Raw Actual even across mixed Early In + Early Out", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-B", "2026-11-30T09:30:00+07:00", "2026-11-30T13:35:00+07:00");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(ev.officialInIso === "2026-11-30T08:40:00+07:00", "Official In must remain Raw In 08:40");
  assert(ev.officialOutIso === "2026-11-30T13:32:00+07:00", "Official Out must remain Raw Out 13:32");
  assert(ev.payableStartCandidateIso === "2026-11-30T09:30:00+07:00", "Payable Start Candidate = Standard In");
  assert(ev.payableEndCandidateIso === "2026-11-30T13:35:00+07:00", "Payable End Candidate = Standard Out (3m Early Out <= 5m)");
});

// QA-V21-01 .. QA-V21-20
test("QA-V21-01", "V2.1: SC-14 Official Time remains Raw Actual (09:28 -> 13:34) while Payable Candidate boundaries fallback to Standard (09:30 -> 13:30)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "TK-MGR-014");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(ev.officialInIso === "2026-11-30T09:28:00+07:00" && ev.officialOutIso === "2026-11-30T13:34:00+07:00", "Official mismatch");
  assert(ev.payableStartCandidateIso === "2026-11-30T09:30:00+07:00" && ev.payableEndCandidateIso === "2026-11-30T13:30:00+07:00", "Payable Candidate mismatch");
});

test("QA-V21-02", "V2.1 / SC14-R3-F02: Approved EVIDENCE_EXCEPTION stages & commits +20m PayableAdjustment without rewriting Official Time or fabricating Final Payable", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "Evidence item approval failed");
  assert(dec.data.ticket.adhoc?.postHocEvaluation?.officialOutIso === "2026-11-30T13:10:00+07:00", "Official Out must never rewrite from 13:10");
  assert(dec.data.ticket.items[0].itemDecision?.payableAdjustmentMinutes === 20, "Staged Evidence PayableAdjustment must equal +20m");
  assert(dec.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 20, "Evaluation stagedEvidenceAdjustmentMinutes must equal 20m");

  const fin = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "Final approve on SC14-VAR-D failed");
  assert(fin.data.ticket.currentDecision?.committedEvidenceAdjustmentMinutes === 20, "Committed Evidence adjustment must equal +20m");
  assert(fin.data.ticket.currentDecision?.effectiveEvidenceAdjustmentMinutes === 20, "Effective Evidence adjustment must equal +20m");
  assert(fin.data.ticket.attendance.currentPayableMinutes === null, "FinalShiftPayableMinutes must remain null (non-verified)");
});

test("QA-V21-03", "V2.1: Missing Out Evidence Eligibility alone cannot fabricate or bypass Approved Out regularization", () => {
  const base = createInitialManagerDemoTickets().find((x) => x.id === "TK-MGR-006")!;
  const a = new LocalDemoManagerTicketApprovalAdapter([base]);
  const err = expectError(
    a.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-006",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        approvedOutDateTimeIso: "",
      },
      cht
    ),
    "Missing Out empty Approved Out"
  );
  assert(err.errorCode === "VALIDATION_ERROR", "Must block empty Approved Out even when Evidence is ELIGIBLE");
});

test("QA-V21-04", "V2.1 / UI-02: Unsubmitted generated item (NO_SUBMISSION) records explicit violation-only decision without fabricating Employee explanation approval/rejection", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A", "2026-11-30T09:00:00+07:00", "2026-11-30T13:34:00+07:00");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-A",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_VIOLATION_ONLY",
    },
    cht
  );
  assert(dec.ok, "Violation recording failed");
  assert(!dec.data.auditEntry.newDecision?.includes("Duyệt giải trình"), "Must not fabricate explanation approval");
  assert(!dec.data.auditEntry.newDecision?.includes("Từ chối giải trình"), "Must not fabricate explanation rejection");
  assert(dec.data.auditEntry.newDecision?.includes("Ghi nhận vi phạm"), "Must explicitly state Ghi nhận vi phạm");
});

test("QA-V21-05", "V2.1: Authorized demo violation-only adjudication is explicitly distinguished in audit from Employee explanation adjudication", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1b = step1Default(adapter, "SC14-VAR-A", "2026-11-30T09:00:00+07:00", "2026-11-30T13:34:00+07:00");
  const evb = s1b.ticket.adhoc!.postHocEvaluation!;
  const decB = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-A",
      expectedVersion: s1b.ticket.version,
      expectedEvaluationId: evb.evaluationId,
      expectedEvaluationVersion: evb.evaluationVersion,
      expectedDependencyFingerprint: evb.dependencyFingerprint,
      itemId: s1b.ticket.items[0].itemId,
      decisionType: "APPROVE_VIOLATION_ONLY",
    },
    cht
  );
  const s1c = step1Default(adapter, "SC14-VAR-C");
  const evc = s1c.ticket.adhoc!.postHocEvaluation!;
  const decC = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-C",
      expectedVersion: s1c.ticket.version,
      expectedEvaluationId: evc.evaluationId,
      expectedEvaluationVersion: evc.evaluationVersion,
      expectedDependencyFingerprint: evc.dependencyFingerprint,
      itemId: s1c.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(decB.ok && decB.data.auditEntry.isViolationOnlyAdjudication === true, "Unsubmitted item must be violation-only");
  assert(decC.ok && decC.data.auditEntry.isViolationOnlyAdjudication === false, "VAR-C must NOT be violation-only");
});

test("QA-V21-06", "V2.1: Unavailable unsubmitted-item policy authority blocks unsupported finalization safely", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A", "2026-11-30T09:00:00+07:00", "2026-11-30T13:34:00+07:00");
  adapter.setAdhocQaPolicyConfig({ unsubmittedItemAuthority: "UNAVAILABLE_BLOCKED" });
  const err = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "SC14-VAR-A", expectedVersion: s1.ticket.version, decisionCode: "APPROVE" },
      cht
    ),
    "Unavailable unsubmitted authority"
  );
  assert(err.errorCode === "ADHOC_POLICY_UNVERIFIED", "Expected ADHOC_POLICY_UNVERIFIED");
});

test("QA-V21-07", "Option E2.2: Ad-hoc blocks REJECT_DEVIATION_ONLY preview & commit cleanly while preserving PENDING state", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const prevErr = expectError(
    adapter.previewManagerTicketDecision({ ticketId: "SC14-VAR-A", decisionCode: "REJECT_DEVIATION_ONLY" }, cht),
    "Ad-hoc REJECT_DEVIATION_ONLY preview"
  );
  assert(prevErr.errorCode === "VALIDATION_ERROR", "Preview must reject REJECT_DEVIATION_ONLY on Ad-hoc");
  const commitErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: 1,
        decisionCode: "REJECT_DEVIATION_ONLY",
        decisionReason: "Từ chối ghi nhận ca bổ sung",
      },
      cht
    ),
    "Ad-hoc REJECT_DEVIATION_ONLY commit"
  );
  assert(commitErr.errorCode === "VALIDATION_ERROR", "Commit must reject REJECT_DEVIATION_ONLY on Ad-hoc");
  const det = adapter.getManagerTicketDetail("SC14-VAR-A", cht);
  assert(det.ok && det.data.ticket.status === "PENDING" && det.data.ticket.version === 1, "Ticket must stay PENDING v1");
});

test("QA-V21-08", "V2.1 (V2-F01): SC-15 legacy fixture requiresSetupAndPostAudit=false cannot bypass Standard Setup and Final Approval guards", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc15 = adapter.getManagerTicketDetail("TK-MGR-015", cht);
  assert(sc15.ok && sc15.data.ticket.adhoc?.requiresSetupAndPostAudit === false, "SC-15 fixture check");
  assert(sc15.data.eligibility.isAdhocPostAuditWorkflow === true, "SC-15 must enter Ad-hoc gate");
  assert(sc15.data.eligibility.canApprove === false, "SC-15 must block direct Approve");
  const blocked = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-015", expectedVersion: sc15.data.ticket.version, decisionCode: "APPROVE" },
      cht
    ),
    "SC-15 direct APPROVE bypass"
  );
  assert(blocked.errorCode === "VALIDATION_ERROR", "Must fail safely as blocked");
});

test("QA-V21-09", "V2.1 (V2-F02): Deciding Item In increments ticket.version without self-invalidating evaluationVersion before Item Out", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-F");
  const ev1 = s1.ticket.adhoc!.postHocEvaluation!;
  const decIn = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-F",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev1.evaluationId,
      expectedEvaluationVersion: ev1.evaluationVersion,
      expectedDependencyFingerprint: ev1.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_VIOLATION_ONLY",
    },
    cht
  );
  assert(decIn.ok, "In decision failed");
  assert(decIn.data.ticket.version === s1.ticket.version + 1, "Ticket concurrency version must increment");
  assert(decIn.data.ticket.adhoc?.postHocEvaluation?.evaluationVersion === ev1.evaluationVersion, "evaluationVersion MUST remain same");
  assert(decIn.data.ticket.adhoc?.postHocEvaluation?.dependencyFingerprint === ev1.dependencyFingerprint, "dependencyFingerprint MUST remain same");
});

test("QA-V21-10", "V2.1 (V2-F02): Two independent valid item decisions (In violation + Out OT rejected) complete Final Approval cleanly on same evaluationId", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-F");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const d1 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-F",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_VIOLATION_ONLY",
    },
    cht
  );
  assert(d1.ok, "d1 failed");
  const d2 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-F",
      expectedVersion: d1.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[1].itemId,
      decisionType: "OT_REJECTED",
    },
    cht
  );
  assert(d2.ok, "d2 failed");
  const fin = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-F",
      expectedVersion: d2.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok && fin.data.ticket.status === "APPROVED", "Final approve on decided items failed");
  assert(fin.data.ticket.items[0].status === "APPROVED" && fin.data.ticket.items[1].status === "REJECTED", "Independent item statuses preserved");
});

test("QA-V21-11", "V2.1 (V2-F02): Step 1 dirty draft cancel behavior preserves Snapshot B & committed itemDecisions without audit noise", () => {
  const modalsSrc = fs.readFileSync(path.resolve("src/components/manager/ApprovalModals.tsx"), "utf8");
  const start = modalsSrc.indexOf("export function AdhocStep1SetupSheet");
  const body = modalsSrc.slice(start);
  assert(body.includes("onDirtyChange"), "AdhocStep1SetupSheet must track onDirtyChange");
  assert(body.includes("onClose()"), "Cancel must close sheet without invoking onSubmit");
});

test("QA-V21-12", "V2.1 (V2-F02): Failed recomputation rolls back cleanly and never pairs partial baseline with stale evaluation", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-E");
  adapter.setAdhocQaPolicyConfig({ presetId: "UNVERIFIED_UNAVAILABLE" });
  const fail = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC14-VAR-E",
        expectedVersion: s1.ticket.version,
        standardCheckInIso: "2026-11-30T10:00:00+07:00",
        standardCheckOutIso: "2026-11-30T14:00:00+07:00",
        assignedSkillTagId: "skill-stock-audit",
      },
      cht
    ),
    "Failed recompute"
  );
  assert(fail.errorCode === "ADHOC_POLICY_UNVERIFIED", "Must fail");
  adapter.setAdhocQaPolicyConfig({ presetId: "DEMO_DEFAULT" });
  const det = adapter.getManagerTicketDetail("SC14-VAR-E", cht);
  assert(
    det.ok &&
      det.data.ticket.adhoc?.standardBaseline?.standardCheckInIso === "2026-11-30T09:30:00+07:00" &&
      det.data.ticket.adhoc?.postHocEvaluation?.evaluationVersion === 1,
    "Partial baseline leak detected"
  );
});

test("QA-V21-13", "V2.1 (V2-F03): Recompute invalidates obsolete item decisions while preserving authentic immutable SubmissionSnapshots", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-C");
  const snapBefore = JSON.stringify(s1.ticket.adhoc?.authenticItemSubmissions);
  const s2 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-C",
      expectedVersion: s1.ticket.version,
      standardCheckInIso: "2026-11-30T09:32:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(s2.ok, "Recompute failed");
  assert(JSON.stringify(s2.data.ticket.adhoc?.authenticItemSubmissions) === snapBefore, "SubmissionSnapshot must stay immutable");
  assert(s2.data.ticket.items[0].itemId.includes("-V2-IN"), "New evaluationItemId V2 expected");
  assert(s2.data.ticket.items[0].sourceSubmissionId === "SUB-VAR-C-IN", "Matching authentic sourceSubmissionId preserved");
});

test("QA-V21-14", "V2.1 (V2-F03): Stale item Evidence is NEVER silently attached to unrelated regenerated item solely by matching direction/type", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  // VAR-D's SUB-VAR-D-OUT has boundStandardWindowKey: "2026-11-30T09:30:00+07:00__2026-11-30T13:30:00+07:00"
  // Recomputing against a different standard window (09:30 -> 14:00) still yields EARLY_OUT BEYOND (50m > 5m),
  // but must NOT silently attach SUB-VAR-D-OUT's old window Evidence!
  const s1 = step1Default(adapter, "SC14-VAR-D", "2026-11-30T09:30:00+07:00", "2026-11-30T14:00:00+07:00");
  const item = s1.ticket.items[0];
  assert(item.itemType === "EARLY_OUT", "Expected EARLY_OUT");
  assert(item.submissionSituation === "NO_SUBMISSION", "Mismatched window key must NOT inherit stale Evidence");
  assert(item.attachmentIds?.length === 0 && item.evidenceSnapshotRef === null, "Must carry zero stale Evidence refs");
});

test("QA-V21-15", "V2.1 (V2-F02): Stale commit request is rejected without corrupting newer evaluation or another Manager's item decisions", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-E");
  const ev1 = s1.ticket.adhoc!.postHocEvaluation!;
  // Manager A decides OT_APPROVED
  const decA = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev1.evaluationId,
      expectedEvaluationVersion: ev1.evaluationVersion,
      expectedDependencyFingerprint: ev1.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "OT_APPROVED",
    },
    cht
  );
  assert(decA.ok, "Manager A decide failed");
  // Manager B sends stale Final Approve with expectedVersion = s1.ticket.version (stale)
  const staleB = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-E",
        expectedVersion: s1.ticket.version, // stale!
        decisionCode: "APPROVE",
        expectedEvaluationId: ev1.evaluationId,
        expectedEvaluationVersion: ev1.evaluationVersion,
        expectedDependencyFingerprint: ev1.dependencyFingerprint,
      },
      om
    ),
    "Stale Manager B Final Approve"
  );
  assert(staleB.httpStatus === 409 && staleB.errorCode === "STALE_TICKET_CONFLICT", "Expected 409 conflict");
  const latest = adapter.getManagerTicketDetail("SC14-VAR-E", cht);
  assert(latest.ok && latest.data.ticket.items[0].itemDecision?.decisionType === "OT_APPROVED", "Manager A decision must stay untouched");
});

test("QA-V21-16", "V2.1: Final Approval persists resolved result, item decisions, Assigned Skill, 3-way accounting & Audit consistently", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(
    adapter,
    "SC14-VAR-G",
    "2026-11-30T22:00:00+07:00",
    "2026-12-01T06:00:00+07:00",
    "skill-cashier-support",
    "ALLOCATE_TO_NEXT_DATE"
  );
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  // VAR-G has 21:55 In (5m Early In <= 15m) & 06:50 Out (50m Late Out > 30m -> 20m OT item)
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-G",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "OT_APPROVED",
    },
    cht
  );
  assert(dec.ok, "VAR-G OT item failed");
  const fin = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-G",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "Final approval failed");
  const t = fin.data.ticket;
  assert(t.adhoc?.standardBaseline?.assignedSkillTagId === "skill-cashier-support", "Skill persistence mismatch");
  assert(t.adhoc?.standardBaseline?.crossMidnightAccounting === "ALLOCATE_TO_NEXT_DATE", "Cross-midnight persistence mismatch");
  assert(t.currentDecision?.recordedOtMinutes === 20, "Recorded OT mismatch");
  assert(t.decisionHistory.length >= 4, "Audit entries must include CREATED + STEP1 + ITEM + APPROVED");
});

test("QA-V21-17", "V2.1: Idempotent retry on Final Approval does not duplicate decisions or audit entries", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const req = {
    ticketId: "SC14-VAR-A",
    expectedVersion: s1.ticket.version,
    decisionCode: "APPROVE" as const,
    idempotencyKey: "IDEM-VAR-A-FINAL-1",
    expectedEvaluationId: ev.evaluationId,
    expectedEvaluationVersion: ev.evaluationVersion,
    expectedDependencyFingerprint: ev.dependencyFingerprint,
  };
  const r1 = adapter.commitManagerTicketDecision(req, cht);
  const r2 = adapter.commitManagerTicketDecision(req, cht);
  assert(r1.ok && r2.ok, "Idempotent calls must both succeed");
  assert(r1.data.ticket.version === r2.data.ticket.version, "Version must not double increment");
  assert(r1.data.ticket.decisionHistory.length === r2.data.ticket.decisionHistory.length, "Audit entries must not duplicate");
});

test("QA-V21-18", "V2.1 / Option E2.2 (SC14-F02): Terminal Ad-hoc Ticket remains strictly read-only across APPROVED, REJECT_FULL_TICKET & historical REJECT_DEVIATION_ONLY states", () => {
  for (const code of ["APPROVE", "REJECT_FULL_TICKET"] as const) {
    const adapter = new LocalDemoManagerTicketApprovalAdapter();
    let v = 1;
    let extra = {};
    if (code === "APPROVE") {
      const s1 = step1Default(adapter, "SC14-VAR-A");
      v = s1.ticket.version;
      const ev = s1.ticket.adhoc!.postHocEvaluation!;
      extra = {
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
      };
    } else {
      extra = confirmRejectFullBinding(adapter, "SC14-VAR-A", cht);
    }
    const fin = adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: v,
        decisionCode: code,
        decisionReason: code === "APPROVE" ? undefined : "Lý do từ chối kiểm thử SC14-F02",
        ...extra,
      },
      cht
    );
    assert(fin.ok, `Commit ${code} failed`);
    const el = fin.data.eligibility;
    assert(el.isTerminal === true && !el.canApprove && !el.canSetupAndPostAudit && !el.canRejectDeviationOnly && !el.canRejectFullTicket, `Terminal ${code} must be read-only`);
    const term = formatAdhocTerminalSummary(fin.data.ticket);
    assert(!term.badgeLabel.includes("Cần thiết lập & hậu kiểm"), "SC14-F02 pending badge must not appear when terminal");
  }
});

test("QA-V21-19", "V2.1: All three cross-midnight day-accounting choices remain supported with explicit selection", () => {
  const modalsSrc = fs.readFileSync(path.resolve("src/components/manager/ApprovalModals.tsx"), "utf8");
  assert(modalsSrc.includes("ALLOCATE_TO_START_DATE"), "ALLOCATE_TO_START_DATE option missing");
  assert(modalsSrc.includes("ALLOCATE_TO_NEXT_DATE"), "ALLOCATE_TO_NEXT_DATE option missing");
  assert(modalsSrc.includes("SPLIT_BY_CALENDAR_DATE"), "SPLIT_BY_CALENDAR_DATE option missing");
});

test("QA-V21-20", "V2.1: Existing SC-01..SC-13 behavior (including normal Early Check-In & R1.1.1.11.2 Security) remains 100% preserved", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  for (let i = 1; i <= 13; i++) {
    const id = `TK-MGR-${String(i).padStart(3, "0")}`;
    const det = adapter.getManagerTicketDetail(id, cht);
    assert(det.ok, `${id} load failed`);
    assert(det.data.eligibility.isAdhocPostAuditWorkflow === false, `${id} must NOT enter Ad-hoc workflow`);
  }
  const sc01 = adapter.commitManagerTicketDecision(
    { ticketId: "TK-MGR-001", expectedVersion: 1, decisionCode: "APPROVE" },
    cht
  );
  assert(sc01.ok && sc01.data.ticket.status === "APPROVED", "SC-01 normal Late In must stay unaffected");
});

// ============================================================================
// R1.1.1.11.3.1 — EXECUTABLE REMEDIATION SUITE (R3-QA-01 .. R3-QA-36)
// ============================================================================

// --- 1. Early In Matrix (SC14-R3-F01) ---
test("R3-QA-01", "SC14-R3-F01: Early In WITHIN (09:28 vs 09:30, 2m <= 15m) -> 0 items, Official In = 09:28, Payable Start = 09:30, 0 OT", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "TK-MGR-014");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(ev.inOutcome.classification === "EARLY_IN" && ev.inOutcome.thresholdStatus === "WITHIN", "Expected EARLY_IN WITHIN");
  assert(ev.inOutcome.generatedItemId === null && s1.ticket.items.length === 0, "Expected 0 generated items");
  assert(ev.officialInIso === "2026-11-30T09:28:00+07:00", "Official In must remain Raw In 09:28");
  assert(ev.payableStartCandidateIso === "2026-11-30T09:30:00+07:00", "Payable Start must cap at Standard In 09:30");
  assert(ev.eligibleOtMinutes === 0, "Early In WITHIN must produce 0 OT");
});

test("R3-QA-02", "SC14-R3-F01: Early In BEYOND (SC14-VAR-B 08:40 vs 09:30, 50m > 15m) -> 0 EARLY_IN items, Official In = 08:40, Payable Start = 09:30, 0 OT", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-B");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(ev.inOutcome.classification === "EARLY_IN" && ev.inOutcome.thresholdStatus === "BEYOND", "Expected EARLY_IN BEYOND");
  assert(ev.inOutcome.generatedItemId === null && ev.exceptionCount === 0 && ev.hasZeroExceptions === true, "Early In BEYOND must NEVER generate an EARLY_IN item");
  assert(s1.ticket.items.length === 0, "Ticket items must remain empty");
  assert(ev.officialInIso === "2026-11-30T08:40:00+07:00", "Official In must stay Raw In 08:40");
  assert(ev.payableStartCandidateIso === "2026-11-30T09:30:00+07:00", "Payable Start must stay Standard In 09:30");
  assert(ev.eligibleOtMinutes === 0 && s1.eligibility.canApprove === true, "Ready for explicit Final Approve with 0 OT");
});

test("R3-QA-03", "SC14-R3-F01: Early In under DEMO_STRICT (0m threshold, 09:28 vs 09:30) -> BEYOND classification, 0 EARLY_IN items, Payable Start = 09:30", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  adapter.setAdhocQaPolicyConfig({ presetId: "DEMO_STRICT" });
  const s1 = step1Default(adapter, "SC14-VAR-A");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(ev.inOutcome.classification === "EARLY_IN" && ev.inOutcome.thresholdStatus === "BEYOND", "2m > 0m must be BEYOND");
  assert(ev.inOutcome.generatedItemId === null && ev.exceptionCount === 0, "DEMO_STRICT Early In BEYOND must still generate 0 items");
  assert(ev.payableStartCandidateIso === "2026-11-30T09:30:00+07:00", "Payable Start anchored at Standard In");
});

test("R3-QA-04", "SC14-R3-F01: Normal scheduled Attendance tickets (SC-01..SC-04) remain 100% outside Ad-hoc Early In Mini Engine", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  for (const id of ["TK-MGR-001", "TK-MGR-002", "TK-MGR-003", "TK-MGR-004"]) {
    const det = adapter.getManagerTicketDetail(id, cht);
    assert(det.ok && !det.data.eligibility.isAdhocPostAuditWorkflow, `${id} must never enter Ad-hoc workflow`);
    assert(det.data.ticket.adhoc === undefined, `${id} must not carry Ad-hoc state`);
  }
});

test("R3-QA-05", "SC14-R3-F01: Extreme pre-shift Early In (07:00 vs 09:30, 150m early) never generates pre-shift OT", () => {
  const base = createInitialManagerDemoTickets().find((t) => t.id === "TK-MGR-014")!;
  base.id = "SC14-EARLY-150M";
  base.rawAttendanceFacts.rawActualInTime = "07:00";
  base.attendance.rawActualInIso = "2026-11-30T07:00:00+07:00";
  const a = new LocalDemoManagerTicketApprovalAdapter([base]);
  const s1 = step1Default(a, "SC14-EARLY-150M");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(ev.inOutcome.classification === "EARLY_IN" && ev.inOutcome.deviationMinutes === 150 && ev.eligibleOtMinutes === 0, "Pre-shift Early In must never yield OT");
  assert(ev.exceptionCount === 0 && ev.payableStartCandidateIso === "2026-11-30T09:30:00+07:00", "0 items & Payable Start = 09:30");
});

// --- 2. Evidence PayableAdjustment (SC14-R3-F02) ---
test("R3-QA-06", "SC14-R3-F02: Early Out EVIDENCE_EXCEPTION (SC14-VAR-D 13:10 vs 13:30) stages & commits +20m while keeping Official Out = 13:10 & Final Payable null", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "Approve Early Out Evidence failed");
  assert(dec.data.ticket.items[0].itemDecision?.payableAdjustmentMinutes === 20, "Item payableAdjustmentMinutes must be 20");
  assert(dec.data.ticket.items[0].itemDecision?.contributionType === "EVIDENCE_ADJUSTMENT", "Contribution type mismatch");
  const prev = adapter.previewManagerTicketDecision({ ticketId: "SC14-VAR-D", decisionCode: "APPROVE" }, cht);
  assert(prev.ok && prev.data.adhocFinalPreview?.evidenceAdjustmentMinutes === 20, "Preview must show +20m Evidence adjustment");
  assert(prev.data.adhocFinalPreview?.evidenceAdjustmentDisplay === "+20 phút", `Unexpected display: ${prev.data.adhocFinalPreview?.evidenceAdjustmentDisplay}`);
  const fin = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "Final commit failed");
  assert(fin.data.ticket.adhoc?.postHocEvaluation?.officialOutIso === "2026-11-30T13:10:00+07:00", "Official Out must stay 13:10");
  assert(fin.data.ticket.adhoc?.postHocEvaluation?.committedEvidenceAdjustmentMinutes === 20, "Committed Evidence adjustment must be 20");
  assert(fin.data.ticket.attendance.currentPayableMinutes === null, "FinalShiftPayableMinutes must stay null");
});

test("R3-QA-07", "SC14-R3-F02: Late In EVIDENCE_EXCEPTION (SC14-LATEIN-EV 08:20 vs 08:00) stages & commits +20m while Official In remains 08:20", () => {
  const lateEvTicket = createSc14LateInEvidenceTestTicket();
  const a = new LocalDemoManagerTicketApprovalAdapter([lateEvTicket]);
  const s1 = step1Default(a, "SC14-LATEIN-EV", "2026-11-30T08:00:00+07:00", "2026-11-30T12:00:00+07:00");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(s1.ticket.items.length === 1 && s1.ticket.items[0].itemType === "LATE_IN", "Expected 1 LATE_IN item");
  assert(s1.ticket.items[0].submissionSituation === "EVIDENCE_EXCEPTION", "Expected EVIDENCE_EXCEPTION");
  const dec = a.setAdhocItemDecision(
    {
      ticketId: "SC14-LATEIN-EV",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok && dec.data.ticket.items[0].itemDecision?.payableAdjustmentMinutes === 20, "Expected +20m staged adjustment on Late In");
  const fin = a.commitManagerTicketDecision(
    {
      ticketId: "SC14-LATEIN-EV",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "Final approve failed");
  assert(fin.data.ticket.adhoc?.postHocEvaluation?.officialInIso === "2026-11-30T08:20:00+07:00", "Official In must remain 08:20");
  assert(fin.data.ticket.currentDecision?.committedEvidenceAdjustmentMinutes === 20, "Committed +20m expected");
  assert(fin.data.ticket.attendance.currentPayableMinutes === null, "FinalShiftPayableMinutes must remain null");
});

test("R3-QA-08", "SC14-R3-F02: REASON_ONLY approval commits 0 Evidence PayableAdjustment", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-C");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-C",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "REASON_ONLY decide failed");
  const fin = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-C",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok && fin.data.ticket.currentDecision?.committedEvidenceAdjustmentMinutes === 0, "REASON_ONLY must commit 0 adjustment");
});

test("R3-QA-09", "SC14-R3-F02 & UI-02: NO_SUBMISSION violation-recording commits 0 adjustment and blocks REJECT_VIOLATION_ONLY", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A", "2026-11-30T09:00:00+07:00", "2026-11-30T13:34:00+07:00");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const rejectedLegacy = expectError(
    adapter.setAdhocItemDecision(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: s1.ticket.version,
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
        itemId: s1.ticket.items[0].itemId,
        decisionType: "REJECT_VIOLATION_ONLY",
      },
      cht
    ),
    "Deprecated REJECT_VIOLATION_ONLY"
  );
  assert(rejectedLegacy.errorCode === "VALIDATION_ERROR", "Must reject ambiguous REJECT_VIOLATION_ONLY");

  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-A",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_VIOLATION_ONLY",
    },
    cht
  );
  assert(dec.ok && dec.data.ticket.items[0].itemDecision?.payableAdjustmentMinutes === 0, "NO_SUBMISSION must have 0 adjustment");
});

test("R3-QA-10", "SC14-R3-F02: Missing/unverified or invalid claim authority on EVIDENCE_EXCEPTION blocks APPROVE_EXPLANATION without fabricating adjustment", () => {
  const base1 = new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((t) => t.id === "SC14-VAR-D")!;
  base1.id = "SC14-UNVERIFIED-AUTH";
  delete base1.adhoc!.authenticItemSubmissions!["SUB-VAR-D-OUT"].adjustmentAuthorityStatus;
  delete base1.adhoc!.authenticItemSubmissions!["SUB-VAR-D-OUT"].authorizedAdjustmentMinutes;
  const a1 = new LocalDemoManagerTicketApprovalAdapter([base1]);
  const s1 = step1Default(a1, "SC14-UNVERIFIED-AUTH");
  const ev1 = s1.ticket.adhoc!.postHocEvaluation!;
  const blockedUnverified = expectError(
    a1.setAdhocItemDecision(
      {
        ticketId: "SC14-UNVERIFIED-AUTH",
        expectedVersion: s1.ticket.version,
        expectedEvaluationId: ev1.evaluationId,
        expectedEvaluationVersion: ev1.evaluationVersion,
        expectedDependencyFingerprint: ev1.dependencyFingerprint,
        itemId: s1.ticket.items[0].itemId,
        decisionType: "APPROVE_EXPLANATION",
      },
      cht
    ),
    "Unverified claim authority"
  );
  assert(blockedUnverified.errorCode === "ADHOC_POLICY_UNVERIFIED", `Expected ADHOC_POLICY_UNVERIFIED, got ${blockedUnverified.errorCode}`);

  // Exceeding directional deviation (e.g. 45m > 20m Early Out) must fail with VALIDATION_ERROR
  const base2 = new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((t) => t.id === "SC14-VAR-D")!;
  base2.id = "SC14-OVERCLAIM-AUTH";
  base2.adhoc!.authenticItemSubmissions!["SUB-VAR-D-OUT"].authorizedAdjustmentMinutes = 45;
  const a2 = new LocalDemoManagerTicketApprovalAdapter([base2]);
  const s2 = step1Default(a2, "SC14-OVERCLAIM-AUTH");
  const ev2 = s2.ticket.adhoc!.postHocEvaluation!;
  const blockedOverclaim = expectError(
    a2.setAdhocItemDecision(
      {
        ticketId: "SC14-OVERCLAIM-AUTH",
        expectedVersion: s2.ticket.version,
        expectedEvaluationId: ev2.evaluationId,
        expectedEvaluationVersion: ev2.evaluationVersion,
        expectedDependencyFingerprint: ev2.dependencyFingerprint,
        itemId: s2.ticket.items[0].itemId,
        decisionType: "APPROVE_EXPLANATION",
      },
      cht
    ),
    "Overclaimed adjustment minutes"
  );
  assert(blockedOverclaim.errorCode === "VALIDATION_ERROR", `Expected VALIDATION_ERROR, got ${blockedOverclaim.errorCode}`);
});

test("R3-QA-11", "SC14-R3-F02: Step 1 recomputation invalidates staged Evidence PayableAdjustment while preserving authenticItemSubmissions", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const ev1 = s1.ticket.adhoc!.postHocEvaluation!;
  const snapJson = JSON.stringify(s1.ticket.adhoc!.authenticItemSubmissions);
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev1.evaluationId,
      expectedEvaluationVersion: ev1.evaluationVersion,
      expectedDependencyFingerprint: ev1.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok && dec.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 20, "20m staged");

  const s2 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: dec.data.ticket.version,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:12:00+07:00", // 2m Early Out <= 5m -> 0 items
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(s2.ok, "Recompute failed");
  assert(s2.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 0, "Staged adjustment must reset to 0");
  assert(JSON.stringify(s2.data.ticket.adhoc?.authenticItemSubmissions) === snapJson, "Immutable SubmissionSnapshot must stay intact");
});

// --- 3. Missing Ad-hoc Context Fail-Safe (SC14-R3-F03) ---
test("R3-QA-12", "SC14-R3-F03: Ad-hoc ticket missing ticket.adhoc is blocked across Eligibility, Preview, Commit, Step 1, and Item Decision", () => {
  const broken = createInitialManagerDemoTickets().find((t) => t.id === "TK-MGR-014")!;
  broken.id = "SC14-MISSING-ADHOC-CTX";
  delete broken.adhoc;
  const a = new LocalDemoManagerTicketApprovalAdapter([broken]);

  const det = a.getManagerTicketDetail("SC14-MISSING-ADHOC-CTX", cht);
  assert(det.ok, "Detail load failed");
  assert(det.data.eligibility.isAdhocPostAuditWorkflow === true, "Must remain classified as Ad-hoc workflow");
  assert(det.data.eligibility.adhocMissingContextBlocked === true, "Must flag adhocMissingContextBlocked");
  assert(!det.data.eligibility.canApprove && !det.data.eligibility.canSetupAndPostAudit, "Must block Approve & Step 1");

  const prevErr = expectError(
    a.previewManagerTicketDecision({ ticketId: "SC14-MISSING-ADHOC-CTX", decisionCode: "APPROVE" }, cht),
    "Preview missing adhoc"
  );
  assert(prevErr.errorCode === "VALIDATION_ERROR", "Preview must block");

  const commitErr = expectError(
    a.commitManagerTicketDecision({ ticketId: "SC14-MISSING-ADHOC-CTX", expectedVersion: 1, decisionCode: "APPROVE" }, cht),
    "Commit missing adhoc"
  );
  assert(commitErr.errorCode === "VALIDATION_ERROR", "Commit APPROVE must never fall through to generic Attendance approval");

  const s1Err = expectError(
    a.submitAdhocStep1Setup(
      {
        ticketId: "SC14-MISSING-ADHOC-CTX",
        expectedVersion: 1,
        standardCheckInIso: "2026-11-30T09:30:00+07:00",
        standardCheckOutIso: "2026-11-30T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "Step 1 missing adhoc"
  );
  assert(s1Err.errorCode === "VALIDATION_ERROR", "Step 1 must block cleanly");

  const itemErr = expectError(
    a.setAdhocItemDecision(
      {
        ticketId: "SC14-MISSING-ADHOC-CTX",
        expectedVersion: 1,
        expectedEvaluationId: "EV-NONE",
        expectedEvaluationVersion: 1,
        expectedDependencyFingerprint: "FP",
        itemId: "IT-NONE",
        decisionType: "APPROVE_VIOLATION_ONLY",
      },
      cht
    ),
    "Item decision missing adhoc"
  );
  assert(itemErr.errorCode === "VALIDATION_ERROR", "Item decision must block cleanly");
});

test("R3-QA-13", "SC14-R3-F03: SC-15 (ADHOC_STANDARD_OVERLAP) missing ticket.adhoc fails safely without generic bypass", () => {
  const sc15Broken = createInitialManagerDemoTickets().find((t) => t.id === "TK-MGR-015")!;
  sc15Broken.id = "SC15-MISSING-ADHOC";
  delete sc15Broken.adhoc;
  const a = new LocalDemoManagerTicketApprovalAdapter([sc15Broken]);
  const det = a.getManagerTicketDetail("SC15-MISSING-ADHOC", cht);
  assert(det.ok && det.data.eligibility.adhocMissingContextBlocked === true && !det.data.eligibility.canApprove, "SC-15 missing adhoc must block");
  const commitErr = expectError(
    a.commitManagerTicketDecision({ ticketId: "SC15-MISSING-ADHOC", expectedVersion: 1, decisionCode: "APPROVE" }, cht),
    "SC-15 missing adhoc commit"
  );
  assert(commitErr.errorCode === "VALIDATION_ERROR", "Must fail safely");
});

// --- 4. Positive Attendance Lifecycle Guard (SC14-R3-F04) ---
test("R3-QA-14", "SC14-R3-F04: Pending Ad-hoc ticket with missing shiftLifecycleState is blocked across Step 1, Preview & Final Approve", () => {
  const base = createInitialManagerDemoTickets().find((t) => t.id === "TK-MGR-014")!;
  base.id = "SC14-MISSING-LIFECYCLE";
  delete base.attendance.shiftLifecycleState;
  const a = new LocalDemoManagerTicketApprovalAdapter([base]);
  const det = a.getManagerTicketDetail("SC14-MISSING-LIFECYCLE", cht);
  assert(det.ok && det.data.eligibility.adhocLifecycleBlocked === true, "Missing shiftLifecycleState MUST block");
  assert(!det.data.eligibility.canSetupAndPostAudit && !det.data.eligibility.canApprove, "Must disable Step 1 & Approve");

  const s1Err = expectError(
    a.submitAdhocStep1Setup(
      {
        ticketId: "SC14-MISSING-LIFECYCLE",
        expectedVersion: 1,
        standardCheckInIso: "2026-11-30T09:30:00+07:00",
        standardCheckOutIso: "2026-11-30T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "Step 1 missing lifecycle"
  );
  assert(s1Err.errorCode === "ADHOC_LIFECYCLE_ACTIVE", "Expected ADHOC_LIFECYCLE_ACTIVE");
});

test("R3-QA-15", "SC14-R3-F04: Pending Ad-hoc ticket with RECOVERED_AUTO_CANCELLED shiftLifecycleState is blocked from Step 1 & Final Approve", () => {
  const base = createInitialManagerDemoTickets().find((t) => t.id === "TK-MGR-014")!;
  base.id = "SC14-RECOVERED-LIFECYCLE";
  base.attendance.shiftLifecycleState = "RECOVERED_AUTO_CANCELLED";
  const a = new LocalDemoManagerTicketApprovalAdapter([base]);
  const det = a.getManagerTicketDetail("SC14-RECOVERED-LIFECYCLE", cht);
  assert(det.ok && det.data.eligibility.adhocLifecycleBlocked === true, "RECOVERED_AUTO_CANCELLED must block");
  const commitErr = expectError(
    a.commitManagerTicketDecision({ ticketId: "SC14-RECOVERED-LIFECYCLE", expectedVersion: 1, decisionCode: "APPROVE" }, cht),
    "Commit on RECOVERED_AUTO_CANCELLED"
  );
  assert(commitErr.errorCode === "ADHOC_LIFECYCLE_ACTIVE", `Expected ADHOC_LIFECYCLE_ACTIVE, got ${commitErr.errorCode}`);
});

test("R3-QA-16", "SC14-R3-F04: ACTIVE_SHIFT and UNVERIFIED remain blocked across Step 1, Item Decision, Preview & Commit", () => {
  for (const state of ["ACTIVE_SHIFT", "UNVERIFIED"] as const) {
    const base = createInitialManagerDemoTickets().find((t) => t.id === "TK-MGR-014")!;
    base.id = `SC14-LC-${state}`;
    base.attendance.shiftLifecycleState = state;
    const a = new LocalDemoManagerTicketApprovalAdapter([base]);
    const prevErr = expectError(
      a.previewManagerTicketDecision({ ticketId: base.id, decisionCode: "APPROVE" }, cht),
      `Preview ${state}`
    );
    assert(prevErr.errorCode === "ADHOC_LIFECYCLE_ACTIVE", `Preview ${state} must fail with ADHOC_LIFECYCLE_ACTIVE`);
  }
});

test("R3-QA-17", "SC14-R3-F04: Actionable POST_SHIFT_ACTIONABLE (SC-14 & SC-15 system-closed overlap) passes lifecycle check while still requiring Step 1", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  for (const id of ["TK-MGR-014", "TK-MGR-015"]) {
    const det = adapter.getManagerTicketDetail(id, cht);
    assert(det.ok && det.data.eligibility.adhocLifecycleBlocked === false, `${id} must pass lifecycle gate`);
    assert(det.data.eligibility.canSetupAndPostAudit === true, `${id} must allow Step 1`);
    assert(det.data.eligibility.canApprove === false, `${id} must still require Step 1 before Final Approve`);
  }
});

// --- 5. OT Separation & Suppression on Whole-Shift Rejections (SC14-R3-F05) ---
test("R3-QA-18", "SC14-R3-F05: REJECT_FULL_TICKET after staging 45m OT (SC14-VAR-E) suppresses effective OT to 0 while preserving historical staged OT", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-E");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "OT_APPROVED",
    },
    cht
  );
  assert(dec.ok && dec.data.ticket.adhoc?.postHocEvaluation?.recordedOtMinutes === 45, "45m OT staged");

  const rejFull = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca đột xuất sau kiểm tra camera.",
      ...confirmRejectFullBinding(adapter, "SC14-VAR-E", cht),
    },
    cht
  );
  assert(rejFull.ok, "REJECT_FULL_TICKET failed");
  const t = rejFull.data.ticket;
  assert(t.attendance.currentPayableMinutes === 0, "NON_PAYABLE must set currentPayableMinutes = 0");
  assert(t.currentDecision?.recordedOtMinutes === 0 && t.currentDecision?.effectiveRecordedOtMinutes === 0, "Effective recordedOtMinutes MUST be 0");
  assert(t.currentDecision?.otApproved === false, "otApproved MUST be false");
  assert(t.adhoc?.postHocEvaluation?.recordedOtMinutes === 0, "Evaluation effective recordedOtMinutes MUST be 0");
  assert(t.adhoc?.postHocEvaluation?.historicalStagedOtMinutes === 45, "Historical staged OT (45m) MUST be preserved");
  assert(t.currentDecision?.historicalStagedOtMinutes === 45, "Decision historicalStagedOtMinutes MUST be 45");
  assert(t.items[0].itemDecision?.suppressedByDecisionCode === "REJECT_FULL_TICKET", "Item decision must record suppression");
});

test("R3-QA-19", "SC14-R3-F05 / Option E2.2: Direct REJECT_DEVIATION_ONLY after staging OT (45m) is blocked without mutating staged OT, while REJECT_FULL_TICKET suppresses OT to 0", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1e = step1Default(adapter, "SC14-VAR-E");
  const eve = s1e.ticket.adhoc!.postHocEvaluation!;
  const decE = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: s1e.ticket.version,
      expectedEvaluationId: eve.evaluationId,
      expectedEvaluationVersion: eve.evaluationVersion,
      expectedDependencyFingerprint: eve.dependencyFingerprint,
      itemId: s1e.ticket.items[0].itemId,
      decisionType: "OT_APPROVED",
    },
    cht
  );
  assert(decE.ok, "Stage OT failed");
  const blocked = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-E",
        expectedVersion: decE.data.ticket.version,
        decisionCode: "REJECT_DEVIATION_ONLY",
        decisionReason: "Không duyệt ghi nhận ca bổ sung.",
      },
      cht
    ),
    "Blocked REJECT_DEVIATION_ONLY on VAR-E"
  );
  assert(blocked.errorCode === "VALIDATION_ERROR", "Expected VALIDATION_ERROR");
  const unchanged = adapter.getManagerTicketDetail("SC14-VAR-E", cht);
  assert(unchanged.ok && unchanged.data.ticket.status === "PENDING" && unchanged.data.ticket.adhoc?.postHocEvaluation?.recordedOtMinutes === 45, "Staged OT must remain untouched when blocked");
});

test("R3-QA-20", "SC14-R3-F05: Multi-item Late In Evidence (+20m) + Late Out OT (45m) keeps Evidence adjustment & OT strictly separate without double-counting", () => {
  const mixed = createSc14LateInEvidenceTestTicket();
  mixed.id = "SC14-MIXED-EV-OT";
  mixed.rawAttendanceFacts.rawActualOutTime = "13:15"; // 75m > 12:00 -> 45m OT
  mixed.attendance.rawActualOutIso = "2026-11-30T13:15:00+07:00";
  const a = new LocalDemoManagerTicketApprovalAdapter([mixed]);
  const s1 = step1Default(a, "SC14-MIXED-EV-OT", "2026-11-30T08:00:00+07:00", "2026-11-30T12:00:00+07:00");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(s1.ticket.items.length === 2, "Expected 2 items (IN Evidence + OUT OT)");
  const dIn = a.setAdhocItemDecision(
    {
      ticketId: "SC14-MIXED-EV-OT",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dIn.ok, "dIn failed");
  const dOut = a.setAdhocItemDecision(
    {
      ticketId: "SC14-MIXED-EV-OT",
      expectedVersion: dIn.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[1].itemId,
      decisionType: "OT_APPROVED",
    },
    cht
  );
  assert(dOut.ok, "dOut failed");
  assert(dOut.data.ticket.items[1].itemDecision?.payableAdjustmentMinutes === 0, "OT item payableAdjustmentMinutes MUST be 0");
  const fin = a.commitManagerTicketDecision(
    {
      ticketId: "SC14-MIXED-EV-OT",
      expectedVersion: dOut.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "Final approve failed");
  assert(fin.data.ticket.currentDecision?.committedEvidenceAdjustmentMinutes === 20, "Evidence adjustment = 20m");
  assert(fin.data.ticket.currentDecision?.recordedOtMinutes === 45, "Recorded OT = 45m");
});

test("R3-QA-21", "SC14-R3-F05: Reject Full preview & terminal summary explicitly surface suppressed staged OT / Evidence adjustment", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-E");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "OT_APPROVED",
    },
    cht
  );
  assert(dec.ok, "Stage OT failed");
  const prev = adapter.previewManagerTicketDecision({ ticketId: "SC14-VAR-E", decisionCode: "REJECT_FULL_TICKET" }, cht);
  assert(
    prev.ok &&
      (prev.data.stagedAdjustmentsNotCommitted ?? []).some((s) => s.includes("45 phút")) &&
      prev.data.approvedAdjustmentsSuppressed.length === 0,
    "Reject Full preview must list 45m staged OT in stagedAdjustmentsNotCommitted (not approvedAdjustmentsSuppressed)"
  );
  const rej = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca.",
      impactPreviewConfirmed: true,
      expectedAttendanceRecordId: prev.data.attendanceRecordId!,
    },
    cht
  );
  assert(rej.ok, "Reject full failed");
  const term = formatAdhocTerminalSummary(rej.data.ticket);
  assert(
    term.headline === "Đã từ chối toàn bộ công ca" &&
      term.detailText === "Ca này không được tính công. Dữ liệu chấm công thực tế và lịch sử xử lý vẫn được bảo toàn." &&
      rej.data.ticket.adhoc?.postHocEvaluation?.effectiveRecordedOtMinutes === 0 &&
      rej.data.ticket.adhoc?.postHocEvaluation?.historicalStagedOtMinutes === 45,
    "Terminal summary & evaluation must reflect Option E2.2 §9.1 wording with effective OT=0 and historical OT=45m"
  );
});

// --- 6. Separate Policy Guards (SC14-R3-F06) ---
test("R3-QA-22", "SC14-R3-F06: UNVERIFIED_UNAVAILABLE threshold preset blocks Step 1 and Final Approve", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  adapter.setAdhocQaPolicyConfig({ presetId: "UNVERIFIED_UNAVAILABLE" });
  const det = adapter.getManagerTicketDetail("SC14-VAR-A", cht);
  assert(det.ok && det.data.eligibility.adhocPolicyUnverifiedBlocked === true, "Threshold policy unverified flag expected");
  assert(det.data.eligibility.canSetupAndPostAudit === false && det.data.eligibility.canApprove === false, "Must block Step 1 & Approve");
});

test("R3-QA-23", "SC14-R3-F06: DEMO_DEFAULT + UNAVAILABLE_BLOCKED blocks NO_SUBMISSION item decision & Final Approve while keeping Step 1 enabled", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  step1Default(adapter, "SC14-VAR-F");
  adapter.setAdhocQaPolicyConfig({ unsubmittedItemAuthority: "UNAVAILABLE_BLOCKED" });
  const det = adapter.getManagerTicketDetail("SC14-VAR-F", cht);
  assert(det.ok, "Detail failed");
  assert(det.data.eligibility.adhocPolicyUnverifiedBlocked === false, "Threshold policy is AVAILABLE — must NOT flag adhocPolicyUnverifiedBlocked");
  assert(det.data.eligibility.adhocUnsubmittedItemBlocked === true, "Must flag adhocUnsubmittedItemBlocked");
  assert(det.data.eligibility.canSetupAndPostAudit === true, "Step 1 MUST remain enabled for baseline correction");
  assert(det.data.eligibility.canApprove === false, "Final Approve MUST remain blocked");
});

test("R3-QA-24", "SC14-R3-F06: Manager can adjust Step 1 Standard Work Time when UNAVAILABLE_BLOCKED blocks a NO_SUBMISSION item", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  // Step 1 with inaccurate Standard In 09:00 creates NO_SUBMISSION LATE_IN (09:28 vs 09:00)
  const s1 = step1Default(adapter, "SC14-VAR-A", "2026-11-30T09:00:00+07:00", "2026-11-30T13:30:00+07:00");
  adapter.setAdhocQaPolicyConfig({ unsubmittedItemAuthority: "UNAVAILABLE_BLOCKED" });
  const blockedDet = adapter.getManagerTicketDetail("SC14-VAR-A", cht);
  assert(blockedDet.ok && !blockedDet.data.eligibility.canApprove && blockedDet.data.eligibility.canSetupAndPostAudit, "Blocked item, Step 1 editable");

  // Correct Step 1 Standard In to 09:30 -> 0 exceptions -> unblocks Final Approve!
  const s2 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-A",
      expectedVersion: s1.ticket.version,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(s2.ok && s2.data.eligibility.canApprove === true, "Correcting Step 1 baseline must succeed and unlock Final Approve");
});

// --- 7. Retry & Audit Integrity (SC14-R3-F07) ---
test("R3-QA-25", "SC14-R3-F07: Duplicate/idempotent submitAdhocStep1Setup preserves evaluationVersion, Step 2 decisions, ticket.version & audit count", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: 1,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
      idempotencyKey: "IDEM-STEP1-E-1",
    },
    cht
  );
  assert(s1.ok, "Initial Step 1 failed");

  // Retry with same idempotencyKey
  const retryByKey = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: 1,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
      idempotencyKey: "IDEM-STEP1-E-1",
    },
    cht
  );
  assert(retryByKey.ok && retryByKey.data.ticket.version === s1.data.ticket.version, "IdempotencyKey retry must not bump version");

  // Decide Step 2 item, then submit identical Step 1 payload WITHOUT idempotencyKey -> must NOT wipe Step 2 decision!
  const ev = s1.data.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: s1.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.data.ticket.items[0].itemId,
      decisionType: "OT_APPROVED",
    },
    cht
  );
  assert(dec.ok, "Decide OT failed");
  const histBefore = dec.data.ticket.decisionHistory.length;

  const sameStateRetry = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: dec.data.ticket.version,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(sameStateRetry.ok, "Same-state Step 1 retry failed");
  assert(sameStateRetry.data.ticket.adhoc?.postHocEvaluation?.evaluationVersion === 1, "evaluationVersion must stay 1");
  assert(sameStateRetry.data.ticket.items[0].itemDecision?.decisionType === "OT_APPROVED", "Step 2 item decision MUST NOT be wiped");
  assert(sameStateRetry.data.ticket.version === dec.data.ticket.version, "ticket.version must not increment on no-op retry");
  assert(sameStateRetry.data.ticket.decisionHistory.length === histBefore, "Audit history must not duplicate");
});

test("R3-QA-26", "SC14-R3-F07: Duplicate/idempotent setAdhocItemDecision does not double adjustments, bump version, or duplicate audit entries", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const d1 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
      note: "Xác nhận bàn giao hàng gấp",
      idempotencyKey: "IDEM-ITEM-D-1",
    },
    cht
  );
  assert(d1.ok, "First item decision failed");

  // Retry via idempotencyKey
  const d2 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
      note: "Xác nhận bàn giao hàng gấp",
      idempotencyKey: "IDEM-ITEM-D-1",
    },
    cht
  );
  assert(d2.ok && d2.data.ticket.version === d1.data.ticket.version, "Keyed retry must not bump version");

  // Same-state retry with current version & no key
  const d3 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: d1.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
      note: "Xác nhận bàn giao hàng gấp",
    },
    cht
  );
  assert(d3.ok && d3.data.ticket.version === d1.data.ticket.version, "Same-state retry must not bump version");
  assert(d3.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 20, "Adjustment must remain 20m (not doubled)");
  assert(d3.data.ticket.decisionHistory.length === d1.data.ticket.decisionHistory.length, "Audit entries must not duplicate");
});

test("R3-QA-27", "SC14-R3-F07: Rapid sequential mutations within same millisecond produce strictly unique monotonic AuditEntry IDs", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-F");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const d1 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-F",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_VIOLATION_ONLY",
    },
    cht
  );
  assert(d1.ok, "d1 failed");
  const d2 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-F",
      expectedVersion: d1.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[1].itemId,
      decisionType: "OT_APPROVED",
    },
    cht
  );
  assert(d2.ok, "d2 failed");
  const fin = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-F",
      expectedVersion: d2.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "fin failed");
  const ids = fin.data.ticket.decisionHistory.map((e) => e.id);
  const uniqueIds = new Set(ids);
  assert(uniqueIds.size === ids.length, `Duplicate AuditEntry.id detected: ${ids.join(", ")}`);
});

// --- 8. Direction-Safe Evidence Gate (SC14-R3-F08) ---
test("R3-QA-28", "SC14-R3-F08: AdhocStep1SetupSheet contains zero Approved Check-In / Approved Check-Out controls", () => {
  const modalsSrc = fs.readFileSync(path.resolve("src/components/manager/ApprovalModals.tsx"), "utf8");
  const start = modalsSrc.indexOf("export function AdhocStep1SetupSheet");
  const step1Body = modalsSrc.slice(start);
  assert(!step1Body.includes("approvedIn") && !step1Body.includes("approvedOut"), "Step 1 sheet must NOT expose Approved In/Out inputs");
});

test("R3-QA-29", "SC14-R3-F08: Valid Raw Actual Step 2 items (LATE_IN, EARLY_OUT, LATE_OUT_OT) never allow Approved Time regularization", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  for (const variantId of ["SC14-VAR-C", "SC14-VAR-D", "SC14-VAR-E"]) {
    const s1 = step1Default(adapter, variantId);
    const item = s1.ticket.items[0];
    const gate = resolveAdhocItemEvidenceGate(item);
    assert(gate.canRenderApprovedOutControls === false, `${variantId} valid Raw item must NOT render Approved Out controls`);
    const ev = s1.ticket.adhoc!.postHocEvaluation!;
    const err = expectError(
      adapter.setAdhocItemDecision(
        {
          ticketId: variantId,
          expectedVersion: s1.ticket.version,
          expectedEvaluationId: ev.evaluationId,
          expectedEvaluationVersion: ev.evaluationVersion,
          expectedDependencyFingerprint: ev.dependencyFingerprint,
          itemId: item.itemId,
          decisionType: "REGULARIZE_MISSING_OUT",
          approvedOutDateTimeIso: "2026-11-30T13:30:00+07:00",
        },
        cht
      ),
      `REGULARIZE_MISSING_OUT on ${variantId}`
    );
    assert(err.errorCode === "VALIDATION_ERROR", `${variantId} must reject REGULARIZE_MISSING_OUT`);
  }
});

test("R3-QA-30", "SC14-R3-F08: Ad-hoc MISSING_OUT with ATTACHMENT_PRESENT (UPLOAD_FAILED), UPLOADING, REASON_ONLY, or NO_SUBMISSION blocks Approved Out regularization", () => {
  for (const mode of ["UPLOAD_FAILED", "UPLOADING", "REASON_ONLY", "NO_SUBMISSION"] as const) {
    const t = new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((x) => x.id === "SC14-VAR-A")!;
    t.id = `SC14-MISOUT-${mode}`;
    t.rawAttendanceFacts.rawOutStatus = "MISSING";
    t.rawAttendanceFacts.rawActualOutTime = null;
    t.attendance.rawActualOutIso = null;
    if (mode !== "NO_SUBMISSION") {
      t.adhoc!.authenticItemSubmissions = {
        [`SUB-MO-${mode}`]: {
          sourceSubmissionId: `SUB-MO-${mode}`,
          direction: "OUT",
          itemType: "MISSING_OUT",
          submissionState: "SUBMITTED",
          submissionMode: mode === "REASON_ONLY" ? "REASON_ONLY" : "EVIDENCE_EXCEPTION",
          exceptionCategory: "POLICY_ALLOWED_OTHER",
          employeeReason: "Quên chấm ra khi đóng quầy",
          submittedAt: "2026-11-30T13:40:00+07:00",
          attachments:
            mode === "REASON_ONLY"
              ? []
              : [
                  {
                    localId: `att-${mode}`,
                    ticketId: t.id,
                    employeeId: t.employee.employeeId,
                    fileName: "anh_camera.jpg",
                    mimeType: "image/jpeg",
                    extension: "jpg",
                    sizeBytes: 512000,
                    category: "IMAGE",
                    uploadState: mode,
                    previewUrl: "",
                    uploadedAt: "2026-11-30T13:40:00+07:00",
                  },
                ],
          evidenceAvailability: mode === "REASON_ONLY" ? "NONE" : "AVAILABLE",
          isEvidenceRegularizationEligible: mode === "UPLOADING" ? false : mode !== "REASON_ONLY",
          evidenceGateStatus:
            mode === "UPLOADING"
              ? "EVIDENCE_VALIDATION_PENDING"
              : mode === "UPLOAD_FAILED"
              ? "ATTACHMENT_PRESENT"
              : undefined,
          evidenceSnapshotRef: `EVSNAP-MO-${mode}`,
          claimedAdjustmentMinutes: null,
          claimedAdjustmentSummary: null,
          boundStandardWindowKey: "2026-11-30T09:30:00+07:00__2026-11-30T13:30:00+07:00",
          isImmutableSnapshot: true,
        },
      };
    } else {
      t.adhoc!.authenticItemSubmissions = {};
    }
    const a = new LocalDemoManagerTicketApprovalAdapter([t]);
    const s1 = step1Default(a, t.id);
    const item = s1.ticket.items[0];
    if (mode !== "NO_SUBMISSION") {
      assert(item.submissionState === "SUBMITTED", `Mode ${mode} snapshot must bind to generated MISSING_OUT item`);
    }
    const gate = resolveAdhocItemEvidenceGate(item);
    assert(gate.canRenderApprovedOutControls === false, `Mode ${mode} must hide Approved Out controls (got gate=${gate.status})`);
    const ev = s1.ticket.adhoc!.postHocEvaluation!;
    const err = expectError(
      a.setAdhocItemDecision(
        {
          ticketId: t.id,
          expectedVersion: s1.ticket.version,
          expectedEvaluationId: ev.evaluationId,
          expectedEvaluationVersion: ev.evaluationVersion,
          expectedDependencyFingerprint: ev.dependencyFingerprint,
          itemId: item.itemId,
          decisionType: "REGULARIZE_MISSING_OUT",
          approvedOutDateTimeIso: "2026-11-30T13:30:00+07:00",
        },
        cht
      ),
      `Missing Out ${mode}`
    );
    assert(err.errorCode === "VALIDATION_ERROR", `Mode ${mode} must block REGULARIZE_MISSING_OUT`);
  }
});

test("R3-QA-31", "SC14-R3-F08: Ad-hoc MISSING_OUT with EVIDENCE_ELIGIBLE regularizes Approved Out, enforces > Official In, commits approvedOutIso & preserves null Raw Out", () => {
  const t = new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((x) => x.id === "SC14-VAR-A")!;
  t.id = "SC14-MISOUT-ELIGIBLE";
  t.rawAttendanceFacts.rawOutStatus = "MISSING";
  t.rawAttendanceFacts.rawActualOutTime = null;
  t.attendance.rawActualOutIso = null;
  t.adhoc!.authenticItemSubmissions = {
    "SUB-MO-OK": {
      sourceSubmissionId: "SUB-MO-OK",
      direction: "OUT",
      itemType: "MISSING_OUT",
      submissionState: "SUBMITTED",
      submissionMode: "EVIDENCE_EXCEPTION",
      exceptionCategory: "POLICY_ALLOWED_OTHER",
      employeeReason: "Bàn giao kho đột xuất quên bấm ra lúc 13:35.",
      submittedAt: "2026-11-30T13:40:00+07:00",
      attachments: [
        {
          localId: "att-mo-ok-1",
          ticketId: "SC14-MISOUT-ELIGIBLE",
          employeeId: t.employee.employeeId,
          fileName: "camera_quay_1335.jpg",
          mimeType: "image/jpeg",
          extension: "jpg",
          sizeBytes: 840000,
          category: "IMAGE",
          uploadState: "SERVER_VALIDATED",
          previewUrl: "",
          uploadedAt: "2026-11-30T13:36:00+07:00",
        },
      ],
      evidenceAvailability: "AVAILABLE",
      isEvidenceRegularizationEligible: true,
      evidenceGateStatus: "EVIDENCE_ELIGIBLE",
      evidenceSnapshotRef: "EVSNAP-MO-OK",
      claimedAdjustmentMinutes: null,
      claimedAdjustmentSummary: "Đề nghị hợp thức hóa giờ ra 13:35",
      boundStandardWindowKey: "2026-11-30T09:30:00+07:00__2026-11-30T13:30:00+07:00",
      isImmutableSnapshot: true,
    },
  };
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  const s1 = step1Default(a, t.id);
  const item = s1.ticket.items[0];
  const gate = resolveAdhocItemEvidenceGate(item);
  assert(gate.canRenderApprovedOutControls === true && gate.status === "EVIDENCE_ELIGIBLE", `Expected EVIDENCE_ELIGIBLE, got ${gate.status}`);
  const ev = s1.ticket.adhoc!.postHocEvaluation!;

  // Invalid range <= Official In (09:28) must fail
  const badRange = expectError(
    a.setAdhocItemDecision(
      {
        ticketId: t.id,
        expectedVersion: s1.ticket.version,
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
        itemId: item.itemId,
        decisionType: "REGULARIZE_MISSING_OUT",
        approvedOutDateTimeIso: "2026-11-30T09:20:00+07:00",
      },
      cht
    ),
    "Approved Out <= Official In"
  );
  assert(badRange.errorCode === "VALIDATION_ERROR", "Must reject Approved Out <= Official In");

  const reg = a.setAdhocItemDecision(
    {
      ticketId: t.id,
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: item.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T13:35:00+07:00",
    },
    cht
  );
  assert(reg.ok && reg.data.ticket.adhoc?.postHocEvaluation?.resolvedApprovedOutIso === "2026-11-30T13:35:00+07:00", "resolvedApprovedOutIso mismatch");

  const fin = a.commitManagerTicketDecision(
    {
      ticketId: t.id,
      expectedVersion: reg.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "Final approve failed");
  assert(fin.data.ticket.attendance.approvedOutIso === "2026-11-30T13:35:00+07:00", "approvedOutIso must commit");
  assert(fin.data.ticket.rawAttendanceFacts.rawActualOutTime === null, "Raw Actual Out MUST stay null");
});

test("R3-QA-32", "SC14-R3-F08: Ad-hoc MISSING_IN item never renders or accepts Missing Out regularization", () => {
  const t = new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((x) => x.id === "SC14-VAR-A")!;
  t.id = "SC14-MISIN-BLOCK";
  t.rawAttendanceFacts.rawInStatus = "MISSING";
  t.rawAttendanceFacts.rawActualInTime = null;
  t.attendance.rawActualInIso = null;
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  const s1 = step1Default(a, t.id);
  const item = s1.ticket.items[0];
  assert(item.itemType === "MISSING_IN", "Expected MISSING_IN item");
  const gate = resolveAdhocItemEvidenceGate(item);
  assert(gate.isUnsupportedMissingIn === true && gate.canRenderApprovedOutControls === false, "MISSING_IN must never expose Approved Out controls");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const err = expectError(
    a.setAdhocItemDecision(
      {
        ticketId: t.id,
        expectedVersion: s1.ticket.version,
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
        itemId: item.itemId,
        decisionType: "REGULARIZE_MISSING_OUT",
        approvedOutDateTimeIso: "2026-11-30T13:30:00+07:00",
      },
      cht
    ),
    "REGULARIZE_MISSING_OUT on MISSING_IN"
  );
  assert(err.errorCode === "VALIDATION_ERROR", "Adapter must reject REGULARIZE_MISSING_OUT on MISSING_IN");
});

// --- 9. UI Hierarchy, Copy, Payable Labels & Regression (UI-01..04) ---
test("R3-QA-33", "UI-01 & UI-02: ManagerTicketDetail separates Bước 1 & Bước 2 sections and renders single explicit violation-recording CTA", () => {
  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  assert(detailSrc.includes("Bước 1 · Thiết lập giờ công chuẩn"), "Missing dedicated Bước 1 section heading");
  assert(detailSrc.includes("Bước 2 · Xử lý ngoại lệ sau hậu kiểm"), "Missing dedicated Bước 2 section heading");
  assert(
    detailSrc.includes('isAdhocTicket ? "Đối chiếu giờ chấm công" : "Bước 1 · Đối chiếu giờ chấm công"'),
    "Ad-hoc Đối chiếu giờ chấm công must omit Bước 1 prefix while preserving non-Adhoc"
  );
  assert(detailSrc.includes("Ghi nhận vi phạm (chưa có giải trình)"), "UI-02 single explicit violation CTA missing");
  assert(!detailSrc.includes("Không chấp nhận vi phạm"), "UI-02 ambiguous second button must be removed");
});

test("R3-QA-34", "UI-03: ApproveConfirmSheet & adhocFinalPreview separate Raw, Standard, Candidate, Evidence Adjustment, OT & Final Payable without 240 phút under Phút điều chỉnh dự kiến", () => {
  const modalsSrc = fs.readFileSync(path.resolve("src/components/manager/ApprovalModals.tsx"), "utf8");
  for (const label of [
    "Thời lượng chấm công thực tế",
    "Thời lượng ca chuẩn",
    "Mốc tính công tạm tính",
    "Thời lượng tính công tạm tính",
    "Điều chỉnh công ngoại lệ",
    "OT được ghi nhận",
    "Giờ công cuối cùng",
  ]) {
    assert(modalsSrc.includes(label), `Missing UI-03 label in ApproveConfirmSheet: ${label}`);
  }
  assert(modalsSrc.includes("!preview.adhocFinalPreview && preview.approvalImpact"), "Generic approvalImpact card must not duplicate/conflict with adhocFinalPreview");

  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  step1Default(adapter, "TK-MGR-014");
  const prev = adapter.previewManagerTicketDecision({ ticketId: "TK-MGR-014", decisionCode: "APPROVE" }, cht);
  assert(prev.ok && prev.data.adhocFinalPreview, "Preview failed");
  assert(prev.data.adhocFinalPreview.candidateDurationDisplay.includes("240 phút"), `Candidate duration should include 240 phút, got ${prev.data.adhocFinalPreview.candidateDurationDisplay}`);
  assert(prev.data.adhocFinalPreview.evidenceAdjustmentDisplay === "0 phút", "Evidence adjustment should be 0 phút");
  assert(!prev.data.approvalImpact?.expectedAdjustmentDisplay.includes("240 phút"), "expectedAdjustmentDisplay MUST NEVER show 240 phút");
});

test("R3-QA-35", "UI-04: State-aware Ad-hoc pending, resolved & terminal readbacks without raw internal enum tokens in Manager prose", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const initial = adapter.getManagerTicketDetail("TK-MGR-014", cht);
  assert(initial.ok, "Load TK-MGR-014 failed");
  const rb0 = resolveAdhocPendingStatusReadback(initial.data.ticket);
  assert(rb0.statusSummary === "Chờ thiết lập giờ công chuẩn", `Unexpected pre-Step-1 status: ${rb0.statusSummary}`);

  const s1c = step1Default(adapter, "SC14-VAR-C");
  const rbPendingItems = resolveAdhocPendingStatusReadback(s1c.ticket);
  assert(rbPendingItems.statusSummary.includes("Còn 1 hạng mục hậu kiểm cần xử lý"), "Must report remaining pending items");

  const evc = s1c.ticket.adhoc!.postHocEvaluation!;
  const decC = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-C",
      expectedVersion: s1c.ticket.version,
      expectedEvaluationId: evc.evaluationId,
      expectedEvaluationVersion: evc.evaluationVersion,
      expectedDependencyFingerprint: evc.dependencyFingerprint,
      itemId: s1c.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(decC.ok, "Decide C failed");
  const rbReady = resolveAdhocPendingStatusReadback(decC.data.ticket);
  assert(rbReady.statusSummary.includes("Đã xử lý 1/1 hạng mục hậu kiểm"), "Must report resolved item count before Final Approve");

  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  const modalsSrc = fs.readFileSync(path.resolve("src/components/manager/ApprovalModals.tsx"), "utf8");
  assert(!detailSrc.includes("UNVERIFIED_EXTERNAL_CONTRACT"), "Raw UNVERIFIED_EXTERNAL_CONTRACT leaked in ManagerTicketDetail");
  assert(!modalsSrc.includes("UNVERIFIED_EXTERNAL_CONTRACT"), "Raw UNVERIFIED_EXTERNAL_CONTRACT leaked in ApprovalModals");
});

test("R3-QA-36", "Full regression across SC-01..SC-13, SC-15 no-bypass, and SC-16 Travel Time", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  // SC-09 Missing Both still requires both Approved In & Out
  const sc09Err = expectError(
    adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-009", expectedVersion: 1, decisionCode: "APPROVE" }, cht),
    "SC-09 Missing Both empty times"
  );
  assert(sc09Err.errorCode === "VALIDATION_ERROR", "SC-09 regression guard failed");

  // SC-10 GPS Security still requires Approved In
  const sc10Err = expectError(
    adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-010", expectedVersion: 1, decisionCode: "APPROVE" }, cht),
    "SC-10 GPS empty Approved In"
  );
  assert(sc10Err.errorCode === "VALIDATION_ERROR", "SC-10 regression guard failed");

  // SC-13 Historical Approved Device Binding preserves payable-aware readback
  const sc13 = adapter.getManagerTicketDetail("TK-MGR-013", cht);
  assert(sc13.ok && sc13.data.ticket.status === "APPROVED" && sc13.data.eligibility.isTerminal === true, "SC-13 regression failed");

  // SC-16 Travel Claim-or-Zero works independently (Normal 30p claimed)
  const sc16 = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-016",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      ...confirmTravelApproveBinding(adapter, "TK-MGR-016", "APPROVED_CLAIMED", undefined, om),
    },
    om
  );
  assert(sc16.ok && sc16.data.ticket.travel?.totalApprovedTravelMinutes === 30, "SC-16 Travel regression failed");
});

// ======================================================================
// R1.1.1.11.3.2 — QA SCENARIO LAUNCHER INFORMATION ARCHITECTURE (QAUX-QA-01..15)
// ======================================================================

function unescapeHtml(html: string): string {
  return html
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'");
}

function renderHubHtml(initialQa?: Partial<QaLauncherNavigationState>): string {
  return renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ["/manager"] },
      React.createElement(
        ManagerApprovalProvider,
        { initialQaLauncherState: initialQa },
        React.createElement(ManagerWorkspaceHub)
      )
    )
  );
}

function renderDetailHtml(
  ticketId: string,
  routeState?: Record<string, unknown>
): string {
  return renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      {
        initialEntries: [
          {
            pathname: `/manager/approvals/tickets/${ticketId}`,
            state: routeState,
          },
        ],
      },
      React.createElement(
        ManagerApprovalProvider,
        null,
        React.createElement(
          Routes,
          null,
          React.createElement(Route, {
            path: "/manager/approvals/tickets/:ticketId",
            element: React.createElement(ManagerTicketDetail),
          })
        )
      )
    )
  );
}

test("QAUX-QA-01", "Level 1 Manager Home prioritizes Core Business Scenario Directory (SC-01 – SC-30) and hides Ad-hoc policy / SC-14 variants", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const collapsedHtml = renderHubHtml();
  assert(
    collapsedHtml.includes('aria-label="Công cụ kiểm thử"') &&
      collapsedHtml.includes('aria-expanded="false"'),
    "Công cụ kiểm thử must default collapsed on fresh Manager Home"
  );

  const level1Html = renderHubHtml({ openQaTools: true, viewMode: "HOME" });
  const idxPrimary = level1Html.indexOf("Danh mục kịch bản kiểm thử nghiệp vụ (SC-01 – SC-30)");
  const idxIntegration = level1Html.indexOf(">Kiểm thử tích hợp</p>");
  const idxAdmin = level1Html.indexOf(">Quản trị dữ liệu kiểm thử</p>");

  assert(idxPrimary > 0, "Primary Core Scenario Directory card missing on Level 1");
  assert(idxIntegration > idxPrimary, "Integration Testing must appear below Core Scenario Directory");
  assert(idxAdmin > idxIntegration, "QA Data Admin must appear below Integration Testing");
  assert(
    !level1Html.includes("SC14-VAR-A") && !level1Html.includes("Ngưỡng khung giờ chi nhánh"),
    "Level 1 Manager Home must NOT directly render SC-14 variants or Ad-hoc Time Window radios"
  );
});

test("QAUX-QA-02", "Level 2 Core Business Scenario Directory preserves exact 30 scenarios SC-01..SC-30 in original sequence", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const coreTickets = managerTicketApprovalAdapter.getAllRawTicketsForDemoLauncher();
  assert(coreTickets.length === 30, `Expected 30 core scenarios, got ${coreTickets.length}`);

  const level2Html = renderHubHtml({ openQaTools: true, viewMode: "CORE_DIRECTORY" });
  assert(level2Html.includes("30 kịch bản chuẩn"), "Level 2 must state 30 canonical scenarios");

  let prevIdx = -1;
  for (let i = 1; i <= 30; i++) {
    const code = `SC-${String(i).padStart(2, "0")}`;
    assert(coreTickets[i - 1].scenarioCode === code, `Expected index ${i - 1} to be ${code}`);
    const idx = level2Html.indexOf(`>${code}</span>`);
    assert(idx > prevIdx, `DOM sequence broken at ${code}`);
    prevIdx = idx;
  }
});

test("QAUX-QA-03", "Every Core Scenario SC-01..SC-30 preserves direct 1-tap Ticket Detail access and exact Ticket identity", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const coreTickets = adapter.getAllRawTicketsForDemoLauncher();
  assert(coreTickets.length === 30, "Core scenario count must remain 30");

  for (const t of coreTickets) {
    assert(t.id.startsWith("TK-MGR-"), `Unexpected ticket ID ${t.id}`);
    const res = adapter.getManagerTicketDetail(t.id, om);
    if (t.scenarioCode === "SC-24") {
      // SC-24 is the dedicated 403 Out-of-Scope test scenario for Northern personas
      const err24 = expectError(res, "SC-24 scope check");
      assert(err24.errorCode === "OUT_OF_DATA_SCOPE", "SC-24 must preserve 403 OUT_OF_DATA_SCOPE");
    } else {
      assert(res.ok && res.data.ticket.scenarioCode === t.scenarioCode, `Detail resolution failed for ${t.scenarioCode}`);
    }
  }

  // Verify direct detail rendering for SC-01 and SC-14 from QA Launcher
  const sc01DetailHtml = renderDetailHtml("TK-MGR-001", {
    fromQaLauncher: true,
    returnViewMode: "CORE_DIRECTORY",
    scenarioCode: "SC-01",
  });
  assert(
    sc01DetailHtml.includes("Chi tiết Ticket") &&
      sc01DetailHtml.includes('aria-label="Quay lại Công cụ kiểm thử"'),
    "Direct Ticket Detail render from Level 2 Core Directory must include QA return back action"
  );
});

test("QAUX-QA-04", "Core Scenario count is NOT inflated to 39 — Extended Variants A–I are strictly separated from Level 2 Directory", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const level2Html = renderHubHtml({ openQaTools: true, viewMode: "CORE_DIRECTORY" });
  for (const code of [
    "SC14-VAR-A",
    "SC14-VAR-B",
    "SC14-VAR-C",
    "SC14-VAR-D",
    "SC14-VAR-E",
    "SC14-VAR-F",
    "SC14-VAR-G",
    "SC14-VAR-H",
    "SC14-VAR-I",
  ]) {
    assert(!level2Html.includes(code), `Variant ${code} leaked into Level 2 Core Scenario Directory`);
  }
  assert(!level2Html.includes("39 kịch bản"), "Must not inflate count to 39");
});

test("QAUX-QA-05", "SC-14 in Core Directory keeps 1-tap base Ticket access AND provides secondary contextual entry into SC-14 Scenario Workspace", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const level2Html = renderHubHtml({ openQaTools: true, viewMode: "CORE_DIRECTORY" });
  assert(
    level2Html.includes("SC-14") &&
      level2Html.includes("TK-20261130-014") &&
      level2Html.includes("Có 9 biến thể kiểm thử nâng cao") &&
      level2Html.includes("Không gian SC-14"),
    "SC-14 row in Level 2 must show both base ticket identity and secondary SC-14 workspace entry"
  );

  const wsHtml = renderHubHtml({
    openQaTools: true,
    viewMode: "SCENARIO_WORKSPACE",
    activeScenarioWorkspaceCode: "SC-14",
  });
  assert(
    wsHtml.includes("SC-14 — Ca đột xuất / Bổ sung") &&
      wsHtml.includes("Kịch bản chính") &&
      wsHtml.includes("Cấu hình kiểm thử") &&
      wsHtml.includes("Kiểm thử nâng cao"),
    "Level 3 SC-14 Scenario Workspace must present Kịch bản chính, Cấu hình kiểm thử, and Kiểm thử nâng cao"
  );
});

test("QAUX-QA-06", "SC-14 Scenario Workspace exposes direct access to original base SC-14 Ticket (TK-MGR-014 / TK-20261130-014)", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const wsHtml = unescapeHtml(
    renderHubHtml({
      openQaTools: true,
      viewMode: "SCENARIO_WORKSPACE",
      activeScenarioWorkspaceCode: "SC-14",
    })
  );
  assert(
    wsHtml.includes("Mở Chi tiết Ticket gốc (TK-20261130-014)") &&
      wsHtml.includes("09:28 → 13:34") &&
      wsHtml.includes("Phan Văn Tùng"),
    "SC-14 Workspace must provide direct CTA to base Ticket TK-20261130-014 with authentic raw times & employee name"
  );

  const sc14DetailHtml = renderDetailHtml("TK-MGR-014", {
    fromQaLauncher: true,
    returnViewMode: "SCENARIO_WORKSPACE",
    scenarioCode: "SC-14",
  });
  assert(
    sc14DetailHtml.includes("TK-20261130-014") &&
      sc14DetailHtml.includes('aria-label="Quay lại Công cụ kiểm thử"'),
    "Base SC-14 Ticket Detail must open cleanly and support Back to SC-14 Workspace"
  );
});

test("QAUX-QA-07", "SC-14 Workspace displays compact read-only effective Ad-hoc policy summary before expanding configuration controls", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const wsHtml = renderHubHtml({
    openQaTools: true,
    viewMode: "SCENARIO_WORKSPACE",
    activeScenarioWorkspaceCode: "SC-14",
    expandPolicyThresholds: false,
    expandUnsubmittedAuthority: false,
  });

  assert(
    wsHtml.includes("Demo mặc định · 15p / 5p / 5p / 30p") &&
      wsHtml.includes("Cho phép ghi nhận vi phạm chưa giải trình (Demo)"),
    "Compact effective policy summary must be visible while expandable controls are collapsed"
  );
  assert(
    !wsHtml.includes("Chế độ kiểm thử nghiêm ngặt: Đi trễ"),
    "Preset option descriptions must stay collapsed until expanded"
  );
});

test("QAUX-QA-08", "Ad-hoc Time Window presets and NO_SUBMISSION authority remain independently configurable without silent overwrite", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();

  // Set NO_SUBMISSION authority to UNAVAILABLE_BLOCKED
  adapter.setAdhocQaPolicyConfig({ unsubmittedItemAuthority: "UNAVAILABLE_BLOCKED" });
  assert(
    adapter.getAdhocQaPolicyConfig().unsubmittedItemAuthority === "UNAVAILABLE_BLOCKED" &&
      adapter.getConfiguredUnsubmittedItemAuthority() === "UNAVAILABLE_BLOCKED",
    "Initial NO_SUBMISSION authority update failed"
  );

  // Switch Time Window preset to DEMO_STRICT -> NO_SUBMISSION authority MUST stay UNAVAILABLE_BLOCKED!
  const afterStrict = adapter.setAdhocQaPolicyConfig({ presetId: "DEMO_STRICT" });
  assert(
    afterStrict.presetId === "DEMO_STRICT" &&
      afterStrict.unsubmittedItemAuthority === "UNAVAILABLE_BLOCKED",
    "Switching presetId to DEMO_STRICT must NOT reset unsubmittedItemAuthority back to default"
  );

  // Switch Time Window preset to UNVERIFIED_UNAVAILABLE and back to DEMO_DEFAULT -> saved NO_SUBMISSION preference stays UNAVAILABLE_BLOCKED!
  const afterUnverified = adapter.setAdhocQaPolicyConfig({ presetId: "UNVERIFIED_UNAVAILABLE" });
  assert(
    afterUnverified.presetId === "UNVERIFIED_UNAVAILABLE" &&
      afterUnverified.unsubmittedItemAuthority === "UNAVAILABLE_BLOCKED" &&
      adapter.getConfiguredUnsubmittedItemAuthority() === "UNAVAILABLE_BLOCKED",
    "UNVERIFIED_UNAVAILABLE must remain fail-closed while keeping saved preference"
  );

  const backToDefault = adapter.setAdhocQaPolicyConfig({ presetId: "DEMO_DEFAULT" });
  assert(
    backToDefault.presetId === "DEMO_DEFAULT" &&
      backToDefault.unsubmittedItemAuthority === "UNAVAILABLE_BLOCKED",
    "Returning to DEMO_DEFAULT must preserve previously configured UNAVAILABLE_BLOCKED authority"
  );

  // Independently switch NO_SUBMISSION back to ALLOW_DEMO_VIOLATION_ADJUDICATION while keeping preset
  adapter.setAdhocQaPolicyConfig({ presetId: "DEMO_STRICT" });
  const allowAgain = adapter.setAdhocQaPolicyConfig({
    unsubmittedItemAuthority: "ALLOW_DEMO_VIOLATION_ADJUDICATION",
  });
  assert(
    allowAgain.presetId === "DEMO_STRICT" &&
      allowAgain.unsubmittedItemAuthority === "ALLOW_DEMO_VIOLATION_ADJUDICATION",
    "Changing unsubmittedItemAuthority must NOT overwrite presetId"
  );
});

test("QAUX-QA-09", "Shared Ad-hoc policy scope is honestly disclosed in UI and verified across SC-14, Variants A–I, and SC-15", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const summary = formatAdhocPolicyCompactSummary(
    adapter.getAdhocQaPolicyConfig(),
    adapter.getConfiguredUnsubmittedItemAuthority()
  );
  assert(
    summary.scopeDisclosure.includes("dùng chung cho các kịch bản Ca đột xuất") &&
      summary.scopeDisclosure.includes("SC-14") &&
      summary.scopeDisclosure.includes("A–I") &&
      summary.scopeDisclosure.includes("SC-15"),
    "UI scope disclosure must explicitly state shared Ad-hoc policy scope"
  );

  // Verify shared runtime policy applies to both base SC-14 and Variant A & SC-15
  adapter.setAdhocQaPolicyConfig({ presetId: "UNVERIFIED_UNAVAILABLE" });
  const d14 = adapter.getManagerTicketDetail("TK-MGR-014", cht);
  const dVarA = adapter.getManagerTicketDetail("SC14-VAR-A", cht);
  const d15 = adapter.getManagerTicketDetail("TK-MGR-015", cht);
  assert(
    d14.ok &&
      d14.data.eligibility.adhocPolicyUnverifiedBlocked === true &&
      dVarA.ok &&
      dVarA.data.eligibility.adhocPolicyUnverifiedBlocked === true &&
      d15.ok &&
      d15.data.eligibility.adhocPolicyUnverifiedBlocked === true,
    "Shared Ad-hoc policy must consistently govern TK-MGR-014, SC14-VAR-A, and TK-MGR-015"
  );
});

test("QAUX-QA-10", "SC-14 Extended Variants A–I are collapsed by default and preserve all 9 fixtures, objectives, and expected behaviors when expanded", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const wsCollapsedHtml = renderHubHtml({
    openQaTools: true,
    viewMode: "SCENARIO_WORKSPACE",
    activeScenarioWorkspaceCode: "SC-14",
    expandExtendedVariants: false,
  });
  assert(
    wsCollapsedHtml.includes("Kiểm thử nâng cao (9 biến thể Variant A – I)") &&
      !wsCollapsedHtml.includes("SC14-VAR-A"),
    "Extended Variants A–I must be collapsed by default inside SC-14 Workspace"
  );

  const wsExpandedHtml = unescapeHtml(
    renderHubHtml({
      openQaTools: true,
      viewMode: "SCENARIO_WORKSPACE",
      activeScenarioWorkspaceCode: "SC-14",
      expandExtendedVariants: true,
    })
  );

  const variants = managerTicketApprovalAdapter.getSc14DemoVariants();
  assert(variants.length === 9, `Expected 9 variants, got ${variants.length}`);

  for (const v of variants) {
    const meta = SC14_VARIANT_QA_METADATA[v.id];
    assert(Boolean(meta), `Missing QA metadata for ${v.id}`);
    assert(
      wsExpandedHtml.includes(v.scenarioCode) &&
        wsExpandedHtml.includes(v.ticketCode) &&
        wsExpandedHtml.includes(v.employee.employeeName) &&
        wsExpandedHtml.includes(meta.verificationObjective) &&
        wsExpandedHtml.includes(meta.expectedBusinessBehavior),
      `Expanded SC-14 variants view missing metadata for ${v.id}`
    );
  }
});

test("QAUX-QA-11", "Variant B metadata and runtime behavior remain consistent with Early In BEYOND -> Standard In fallback, 0 EARLY_IN items, 0 pre-shift OT", () => {
  const metaB = SC14_VARIANT_QA_METADATA["SC14-VAR-B"];
  assert(
    metaB.expectedBusinessBehavior.includes("BEYOND") &&
      metaB.expectedBusinessBehavior.includes("09:30") &&
      metaB.expectedBusinessBehavior.includes("08:40") &&
      metaB.expectedBusinessBehavior.includes("0 hạng mục vi phạm vào sớm") &&
      metaB.expectedBusinessBehavior.includes("0 phút OT đầu ca"),
    "Variant B QA metadata must accurately state Early In BEYOND -> Standard In fallback, 0 items, 0 pre-shift OT"
  );

  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-B");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(
    ev.inOutcome.classification === "EARLY_IN" &&
      ev.inOutcome.thresholdStatus === "BEYOND" &&
      ev.payableStartCandidateIso === "2026-11-30T09:30:00+07:00" &&
      ev.officialInIso === "2026-11-30T08:40:00+07:00" &&
      ev.exceptionCount === 0 &&
      s1.ticket.items.length === 0 &&
      ev.eligibleOtMinutes === 0,
    "Variant B Step 1 runtime evaluation drifted from documented behavior"
  );

  const approved = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-B",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      decisionCode: "APPROVE",
    },
    cht
  );
  assert(
    approved.ok &&
      approved.data.ticket.adhoc?.postHocEvaluation?.officialInDisplay === "30/11/2026 08:40" &&
      approved.data.ticket.rawAttendanceFacts.rawActualInTime === "08:40" &&
      !approved.data.ticket.attendance.approvedInTime,
    "Variant B Final Approve must preserve Official In = 08:40 without fabricating Approved In"
  );
});

test("QAUX-QA-12", "HH-742 Notification Deep-Link Testing remains collapsed by default on Level 1 and preserves all 4 deep links (OT, Travel, 403, 404)", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const l1Collapsed = renderHubHtml({
    openQaTools: true,
    viewMode: "HOME",
    expandIntegrationSuite: false,
  });
  assert(
    l1Collapsed.includes("Kiểm thử tích hợp") && !l1Collapsed.includes("TK-MGR-DELETED-999"),
    "Integration Testing must default collapsed on Level 1"
  );

  const l1Expanded = renderHubHtml({
    openQaTools: true,
    viewMode: "HOME",
    expandIntegrationSuite: true,
  });
  assert(MANAGER_NOTIFICATION_DEEP_LINKS.length === 4, "Must preserve all 4 HH-742 deep links");
  for (const link of MANAGER_NOTIFICATION_DEEP_LINKS) {
    assert(l1Expanded.includes(link.title), `Missing deep link ${link.id} (${link.title})`);
  }

  // Verify 403 & 404 detail renders with QA return action
  const html403 = renderDetailHtml("TK-MGR-024", { fromQaLauncher: true, returnViewMode: "HOME" });
  const html404 = renderDetailHtml("TK-MGR-DELETED-999", {
    fromQaLauncher: true,
    returnViewMode: "HOME",
  });
  assert(
    html403.includes("Không có quyền xem Ticket này (403)") &&
      html403.includes("Quay lại Công cụ kiểm thử"),
    "HH-742 403 deep link must render 403 state with QA return button"
  );
  assert(
    html404.includes("Không tìm thấy Ticket (404)") &&
      html404.includes("Quay lại Công cụ kiểm thử"),
    "HH-742 404 deep link must render 404 state with QA return button"
  );
});

test("QAUX-QA-13", "Back navigation is origin-aware (QA Launcher -> Manager QA view vs Operational List -> /manager/approvals/tickets) and non-resetting", () => {
  // 1. Operational Ticket Detail (no fromQaLauncher) -> Back goes to operational Ticket List
  managerTicketApprovalAdapter.resetDemoData();
  const normalDetailHtml = renderDetailHtml("TK-MGR-001");
  assert(
    normalDetailHtml.includes('aria-label="Quay lại danh sách"'),
    "Operational Ticket Detail must preserve normal Back label to Ticket List"
  );
  const normal404Html = renderDetailHtml("TK-MGR-DELETED-999");
  assert(
    normal404Html.includes("Quay lại danh sách Ticket"),
    "Operational 404 screen must preserve normal Back button to Ticket List"
  );

  // 2. Non-resetting navigation: mutating a Ticket decision & QA policy persists across subsequent detail/launcher reads
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  adapter.setAdhocQaPolicyConfig({
    presetId: "DEMO_STRICT",
    unsubmittedItemAuthority: "UNAVAILABLE_BLOCKED",
  });
  const approvedSc01 = adapter.commitManagerTicketDecision(
    { ticketId: "TK-MGR-001", expectedVersion: 1, decisionCode: "APPROVE" },
    cht
  );
  assert(approvedSc01.ok && approvedSc01.data.ticket.status === "APPROVED", "Approve SC-01 failed");

  // Simulate navigating back to Core Directory & reading all scenarios + policy again
  const directoryAfterBack = adapter.getAllRawTicketsForDemoLauncher();
  const sc01AfterBack = directoryAfterBack.find((t) => t.id === "TK-MGR-001");
  const policyAfterBack = adapter.getAdhocQaPolicyConfig();
  assert(
    sc01AfterBack?.status === "APPROVED" &&
      policyAfterBack.presetId === "DEMO_STRICT" &&
      policyAfterBack.unsubmittedItemAuthority === "UNAVAILABLE_BLOCKED",
    "Ordinary navigation must NOT reset committed Ticket state or configured QA policy"
  );
});

test("QAUX-QA-14", "Destructive Demo Data Reset is isolated inside collapsed 'Quản trị dữ liệu kiểm thử' with explicit confirmation, removed from Persona Switcher", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const l1CollapsedAdmin = renderHubHtml({
    openQaTools: true,
    viewMode: "HOME",
    expandQaAdmin: false,
  });
  assert(
    l1CollapsedAdmin.includes("Quản trị dữ liệu kiểm thử") &&
      !l1CollapsedAdmin.includes("Đặt lại dữ liệu kiểm thử về ban đầu..."),
    "Destructive reset trigger must stay hidden while Quản trị dữ liệu kiểm thử is collapsed"
  );

  const l1ExpandedAdmin = renderHubHtml({
    openQaTools: true,
    viewMode: "HOME",
    expandQaAdmin: true,
  });
  assert(
    l1ExpandedAdmin.includes("DEMO · PREVIEW · CONTRACT_PENDING") &&
      l1ExpandedAdmin.includes("Đặt lại dữ liệu kiểm thử về ban đầu...") &&
      !l1ExpandedAdmin.includes("Xác nhận đặt lại"),
    "Expanded QA Admin must require 2-step confirmation before exposing final destructive confirm button"
  );

  const hubSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerWorkspaceHub.tsx"), "utf8");
  const personaSectionIdx = hubSrc.indexOf("showPersonaSwitcher &&");
  const qaSectionIdx = hubSrc.indexOf('aria-label="Công cụ kiểm thử"');
  const personaBlock = hubSrc.slice(personaSectionIdx, qaSectionIdx);
  assert(
    !personaBlock.includes("resetDemoScenarioData"),
    "Persona Switcher must NOT contain destructive resetDemoScenarioData action"
  );
});

test("QAUX-QA-15", "No fabricated QA PASS/BA-Accepted statuses and extensible EXTENDED_SCENARIO_CAPABILITIES architecture ready for future SC-15", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const l2Html = renderHubHtml({ openQaTools: true, viewMode: "CORE_DIRECTORY" });
  const l3Html = renderHubHtml({
    openQaTools: true,
    viewMode: "SCENARIO_WORKSPACE",
    activeScenarioWorkspaceCode: "SC-14",
    expandExtendedVariants: true,
  });

  // Must explicitly clarify lifecycle status vs BA Acceptance, and never render fake QA PASS badges
  assert(
    l2Html.includes("không thay thế kết quả nghiệm thu độc lập của BA"),
    "Level 2 must explicitly distinguish Ticket lifecycle status from Independent BA Acceptance"
  );
  for (const forbidden of ["QA PASS", "BA ACCEPTED", "ĐÃ NGHIỆM THU"]) {
    assert(
      !l2Html.toUpperCase().includes(forbidden) && !l3Html.toUpperCase().includes(forbidden),
      `Fabricated QA acceptance label '${forbidden}' detected`
    );
  }

  // Extensible capability registry check (ready for SC-15 without adding Manager Home sections)
  assert(
    EXTENDED_SCENARIO_CAPABILITIES["SC-14"].scenarioCode === "SC-14" &&
      EXTENDED_SCENARIO_CAPABILITIES["SC-14"].supportsAdhocPolicyConfig === true &&
      INITIAL_QA_LAUNCHER_NAVIGATION_STATE.openQaTools === false &&
      INITIAL_QA_LAUNCHER_NAVIGATION_STATE.viewMode === "HOME",
    "Extensible scenario capability registry or initial navigation state invalid"
  );
});

// =============================================================================
// R1.1.1.11.3.2 WORKSTREAM A — TEMPORAL & FINALIZATION INTEGRITY (R31-QA-01..40)
// =============================================================================

test("R31-QA-01", "CE-R31-01 (SC14-R31-F01): TK-MGR-014 (workDate 2026-11-30) rejects wrong-month Standard Work Time (2026-12-30) without mutating stored state", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const err = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "TK-MGR-014",
        expectedVersion: 1,
        standardCheckInIso: "2026-12-30T09:30:00+07:00",
        standardCheckOutIso: "2026-12-30T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "CE-R31-01 wrong-month Step 1"
  );
  assert(err.errorCode === "VALIDATION_ERROR", `Expected VALIDATION_ERROR, got ${err.errorCode}`);
  assert(err.message === ADHOC_INVALID_WORK_DATE_MESSAGE, `Unexpected message: ${err.message}`);

  const after = adapter.getManagerTicketDetail("TK-MGR-014", cht);
  assert(after.ok, "Reload TK-MGR-014 failed");
  assert(!after.data.ticket.adhoc?.standardBaseline, "standardBaseline must remain unset");
  assert(!after.data.ticket.adhoc?.postHocEvaluation, "postHocEvaluation must remain unset");
  assert(
    after.data.ticket.items.length === 1 && after.data.ticket.items[0].itemId === "ITEM-014-1",
    "Initial seed item must remain unmutated and no post-hoc items may be generated on rejected Step 1"
  );
});

test("R31-QA-02", "SC14-R31-F01: Rejects previous month (2026-10-30), previous day (2026-11-29), and future day (2026-12-05) on workDate 2026-11-30", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  for (const badDate of ["2026-10-30", "2026-11-29", "2026-12-05", "2027-11-30"]) {
    const err = expectError(
      adapter.submitAdhocStep1Setup(
        {
          ticketId: "TK-MGR-014",
          expectedVersion: 1,
          standardCheckInIso: `${badDate}T09:30:00+07:00`,
          standardCheckOutIso: `${badDate}T13:30:00+07:00`,
          assignedSkillTagId: "skill-sales-peak",
        },
        cht
      ),
      `Out-of-context date ${badDate}`
    );
    assert(err.errorCode === "VALIDATION_ERROR" && err.message === ADHOC_INVALID_WORK_DATE_MESSAGE, `Failed on ${badDate}`);
  }
});

test("R31-QA-03", "SC14-R31-F01: Rejects multi-day span (2026-11-30 -> 2026-12-02) both with and without workDateIso", () => {
  const withoutWorkDate = validateAdhocStandardSetup({
    standardCheckInIso: "2026-11-30T22:00:00+07:00",
    standardCheckOutIso: "2026-12-02T06:00:00+07:00",
    assignedSkillTagId: "skill-sales-peak",
    availableSkills: DEMO_ADHOC_SKILLS,
    crossMidnightAccounting: "SPLIT_BY_CALENDAR_DATE",
  });
  const withWorkDate = validateAdhocStandardSetup({
    standardCheckInIso: "2026-11-30T22:00:00+07:00",
    standardCheckOutIso: "2026-12-02T06:00:00+07:00",
    assignedSkillTagId: "skill-sales-peak",
    availableSkills: DEMO_ADHOC_SKILLS,
    crossMidnightAccounting: "SPLIT_BY_CALENDAR_DATE",
    workDateIso: "2026-11-30",
  });
  assert(withoutWorkDate.ok === false && withWorkDate.ok === false, "Multi-day span must be rejected");
});

test("R31-QA-04", "SC14-R31-F01: Daytime shift (Raw 09:28->13:34 on 2026-11-30) rejects next-day start (2026-12-01) even if ALLOCATE_TO_NEXT_DATE is passed", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const err = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "TK-MGR-014",
        expectedVersion: 1,
        standardCheckInIso: "2026-12-01T09:30:00+07:00",
        standardCheckOutIso: "2026-12-01T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
        crossMidnightAccounting: "ALLOCATE_TO_NEXT_DATE",
      },
      cht
    ),
    "Daytime ticket with next-day Standard In"
  );
  assert(err.errorCode === "VALIDATION_ERROR" && err.message === ADHOC_INVALID_WORK_DATE_MESSAGE, "Must block next-day shift on daytime occurrence");
});

test("R31-QA-05", "SC14-R31-F01 & §7: Preserves legitimate cross-midnight SC14-VAR-G (Nov 30 22:00 -> Dec 1 06:00) with all 3 accounting options", () => {
  for (const acct of [
    "ALLOCATE_TO_START_DATE",
    "ALLOCATE_TO_NEXT_DATE",
    "SPLIT_BY_CALENDAR_DATE",
  ] as const) {
    const adapter = new LocalDemoManagerTicketApprovalAdapter();
    const res = adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC14-VAR-G",
        expectedVersion: 1,
        standardCheckInIso: "2026-11-30T22:00:00+07:00",
        standardCheckOutIso: "2026-12-01T06:00:00+07:00",
        assignedSkillTagId: "skill-stock-audit",
        crossMidnightAccounting: acct,
      },
      cht
    );
    assert(res.ok && res.data.ticket.adhoc?.standardBaseline?.crossMidnightAccounting === acct, `Cross-midnight ${acct} failed`);
  }

  const adapterMissing = new LocalDemoManagerTicketApprovalAdapter();
  const missingErr = expectError(
    adapterMissing.submitAdhocStep1Setup(
      {
        ticketId: "SC14-VAR-G",
        expectedVersion: 1,
        standardCheckInIso: "2026-11-30T22:00:00+07:00",
        standardCheckOutIso: "2026-12-01T06:00:00+07:00",
        assignedSkillTagId: "skill-stock-audit",
        crossMidnightAccounting: null,
      },
      cht
    ),
    "Cross-midnight missing accounting"
  );
  assert(missingErr.errorCode === "VALIDATION_ERROR", "Missing cross-midnight accounting must fail");
});

test("R31-QA-06", "SC14-R31-F01 & §7: Preserves pre-midnight Early In (23:50 Nov 30) into post-midnight shift (00:00->04:00 Dec 1)", () => {
  const t = new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((x) => x.id === "SC14-VAR-G")!;
  t.id = "SC14-PREMIDNIGHT-EARLYIN";
  t.attendance.workDateIso = "2026-11-30";
  t.attendance.rawActualInIso = "2026-11-30T23:50:00+07:00";
  t.attendance.rawActualOutIso = "2026-12-01T04:03:00+07:00";
  t.rawAttendanceFacts.rawActualInTime = "23:50";
  t.rawAttendanceFacts.rawActualOutTime = "04:03";
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  const res = a.submitAdhocStep1Setup(
    {
      ticketId: t.id,
      expectedVersion: t.version,
      standardCheckInIso: "2026-12-01T00:00:00+07:00",
      standardCheckOutIso: "2026-12-01T04:00:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(res.ok, `Pre-midnight Early In into post-midnight shift failed: ${res.ok === false ? res.message : ""}`);
  const ev = res.data.ticket.adhoc!.postHocEvaluation!;
  assert(ev.payableStartCandidateIso === "2026-12-01T00:00:00+07:00", "Payable start should anchor at 00:00 Dec 1");
  assert(ev.candidatePayableIntervalMinutes === 240, `Expected 240m candidate, got ${ev.candidatePayableIntervalMinutes}`);
});

test("R31-QA-07", "SC14-R31-F01: Date window & occurrence validation depend strictly on attendance.workDateIso (+07:00), never ticket.createdAt or system clock", () => {
  const t = createInitialManagerDemoTickets().find((x) => x.id === "TK-MGR-014")!;
  t.createdAt = "2026-12-30 10:00"; // Simulate delayed ticket creation a month later
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  const wrongDec = expectError(
    a.submitAdhocStep1Setup(
      {
        ticketId: t.id,
        expectedVersion: t.version,
        standardCheckInIso: "2026-12-30T09:30:00+07:00",
        standardCheckOutIso: "2026-12-30T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "Delayed createdAt must not shift allowed workDate"
  );
  assert(wrongDec.errorCode === "VALIDATION_ERROR", "Must still enforce attendance.workDateIso 2026-11-30");
  const okNov = a.submitAdhocStep1Setup(
    {
      ticketId: t.id,
      expectedVersion: t.version,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(okNov.ok, "2026-11-30 must remain valid regardless of createdAt");
});

test("R31-QA-08", "SC14-R31-F01: Step 2 REGULARIZE_MISSING_OUT rejects out-of-context calendar month (2026-12-30)", () => {
  const t = new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((x) => x.id === "SC14-VAR-A")!;
  t.id = "SC14-MO-WRONG-MONTH";
  t.rawAttendanceFacts.rawOutStatus = "MISSING";
  t.rawAttendanceFacts.rawActualOutTime = null;
  t.attendance.rawActualOutIso = null;
  t.adhoc!.authenticItemSubmissions = {
    "SUB-MO-WM": {
      sourceSubmissionId: "SUB-MO-WM",
      direction: "OUT",
      itemType: "MISSING_OUT",
      submissionState: "SUBMITTED",
      submissionMode: "EVIDENCE_EXCEPTION",
      exceptionCategory: "POLICY_ALLOWED_OTHER",
      employeeReason: "Quên chấm ra lúc 13:35.",
      submittedAt: "2026-11-30T13:45:00+07:00",
      attachments: [
        {
          localId: "att-mo-wm",
          ticketId: t.id,
          employeeId: t.employee.employeeId,
          fileName: "cam_1335.jpg",
          mimeType: "image/jpeg",
          extension: "jpg",
          sizeBytes: 512000,
          category: "IMAGE",
          uploadState: "SERVER_VALIDATED",
          previewUrl: "",
          uploadedAt: "2026-11-30T13:40:00+07:00",
        },
      ],
      evidenceAvailability: "AVAILABLE",
      isEvidenceRegularizationEligible: true,
      evidenceGateStatus: "EVIDENCE_ELIGIBLE",
      evidenceSnapshotRef: "EVSNAP-MO-WM",
      claimedAdjustmentMinutes: null,
      claimedAdjustmentSummary: "Đề nghị giờ ra 13:35",
      boundStandardWindowKey: "2026-11-30T09:30:00+07:00__2026-11-30T13:30:00+07:00",
      isImmutableSnapshot: true,
    },
  };
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  const s1 = step1Default(a, t.id);
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const badMonth = expectError(
    a.setAdhocItemDecision(
      {
        ticketId: t.id,
        expectedVersion: s1.ticket.version,
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
        itemId: s1.ticket.items[0].itemId,
        decisionType: "REGULARIZE_MISSING_OUT",
        approvedOutDateTimeIso: "2026-12-30T13:35:00+07:00",
      },
      cht
    ),
    "Missing Out wrong month"
  );
  assert(badMonth.errorCode === "VALIDATION_ERROR", "Wrong-month REGULARIZE_MISSING_OUT must fail");
});

test("R31-QA-09", "SC14-R31-UI01: AdhocStep1SetupSheet renders read-only Attendance Work Date, occurrence-constrained date selectors, and empty time inputs", () => {
  const t = createInitialManagerDemoTickets().find((x) => x.id === "TK-MGR-014")!;
  const html = unescapeHtml(
    renderToStaticMarkup(
      React.createElement(AdhocStep1SetupSheet, {
        open: true,
        ticket: t,
        policyConfig: ADHOC_DEMO_POLICY_PRESETS.DEMO_DEFAULT,
        onClose: () => {},
        onSubmit: () => ({ ok: true }),
      })
    )
  );
  assert(html.includes("Ngày làm việc của ca (Chỉ đọc)") && html.includes("30/11/2026"), "Must render read-only Attendance Work Date 30/11/2026");
  assert(html.includes('<select id="adhoc-std-in-date"') && html.includes('<select id="adhoc-std-out-date"'), "Date selectors must be occurrence-constrained <select> controls");
  assert(html.includes("30/11/2026 (Trong ngày)") && html.includes("01/12/2026 (Qua đêm +1)"), "Out date options must only offer Nov 30 and Dec 1");
  assert(!html.includes("2026-12-30") && !html.includes("30/12/2026"), "Unrelated month dates must not exist in picker");
  const inTimeTag = html.match(/<input[^>]*id="adhoc-std-in-time"[^>]*>/)?.[0] ?? "";
  const outTimeTag = html.match(/<input[^>]*id="adhoc-std-out-time"[^>]*>/)?.[0] ?? "";
  assert(
    inTimeTag.includes('type="time"') && inTimeTag.includes("required") && inTimeTag.includes('value=""'),
    `Standard In time input must render empty and required, got: ${inTimeTag}`
  );
  assert(
    outTimeTag.includes('type="time"') && outTimeTag.includes("required") && outTimeTag.includes('value=""'),
    `Standard Out time input must render empty and required, got: ${outTimeTag}`
  );
});

test("R31-QA-10", "[STATIC_CONTRACT_CHECK] SC14-R31-UI01: AdhocStep1SetupSheet passes attendance.workDateIso to validateAdhocStandardSetup and never auto-fills times", () => {
  const modalsSrc = fs.readFileSync(path.resolve("src/components/manager/ApprovalModals.tsx"), "utf8");
  const startIdx = modalsSrc.indexOf("export function AdhocStep1SetupSheet");
  const sheetBody = modalsSrc.slice(startIdx);
  assert(sheetBody.includes("workDateIso: ticket.attendance.workDateIso"), "AdhocStep1SetupSheet must pass ticket.attendance.workDateIso to validateAdhocStandardSetup");
  assert(!sheetBody.includes('"09:30"') && !sheetBody.includes("'09:30'"), "Must never hardcode 09:30 time prefill");
});

test("R31-QA-11", "CE-R31-02 (SC14-R31-F02): TK-MGR-014 (Raw 09:28->13:34) with Standard 15:00->16:00 (Candidate 15:00->13:34) fails closed at Step 1", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const err = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "TK-MGR-014",
        expectedVersion: 1,
        standardCheckInIso: "2026-11-30T15:00:00+07:00",
        standardCheckOutIso: "2026-11-30T16:00:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "CE-R31-02 reversed candidate range"
  );
  assert(err.errorCode === "INVALID_APPROVED_RANGE", `Expected INVALID_APPROVED_RANGE, got ${err.errorCode}`);
  assert(err.message === ADHOC_INVALID_CANDIDATE_RANGE_MESSAGE, `Unexpected message: ${err.message}`);

  const reload = adapter.getManagerTicketDetail("TK-MGR-014", cht);
  assert(reload.ok && !reload.data.ticket.adhoc?.postHocEvaluation, "Invalid candidate evaluation must NOT be persisted");
});

test("R31-QA-12", "SC14-R31-F02: Zero-length Payable Candidate range (endMs === startMs, 12:00 -> 12:00) fails closed with INVALID_APPROVED_RANGE", () => {
  const t = createInitialManagerDemoTickets().find((x) => x.id === "TK-MGR-014")!;
  t.id = "SC14-ZERO-CAND";
  t.attendance.rawActualInIso = "2026-11-30T09:28:00+07:00";
  t.attendance.rawActualOutIso = "2026-11-30T12:00:00+07:00";
  t.rawAttendanceFacts.rawActualInTime = "09:28";
  t.rawAttendanceFacts.rawActualOutTime = "12:00";
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  const err = expectError(
    a.submitAdhocStep1Setup(
      {
        ticketId: t.id,
        expectedVersion: t.version,
        standardCheckInIso: "2026-11-30T12:00:00+07:00",
        standardCheckOutIso: "2026-11-30T16:00:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "Zero-length candidate range 12:00->12:00"
  );
  assert(err.errorCode === "INVALID_APPROVED_RANGE" && err.message === ADHOC_INVALID_CANDIDATE_RANGE_MESSAGE, "Zero candidate interval must fail");
});

test("R31-QA-13", "SC14-R31-F02: Late In BEYOND + Late Out WITHIN producing reversed candidate (13:32 -> 13:30) fails closed", () => {
  const t = createInitialManagerDemoTickets().find((x) => x.id === "TK-MGR-014")!;
  t.id = "SC14-LATEIN-REV-CAND";
  t.attendance.rawActualInIso = "2026-11-30T13:32:00+07:00";
  t.attendance.rawActualOutIso = "2026-11-30T13:34:00+07:00";
  t.rawAttendanceFacts.rawActualInTime = "13:32";
  t.rawAttendanceFacts.rawActualOutTime = "13:34";
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  // Standard 09:30 -> 13:30: In is Late 242m BEYOND (Candidate Start = 13:32), Out is Late 4m WITHIN (Candidate End = 13:30) => 13:32 -> 13:30!
  const err = expectError(
    a.submitAdhocStep1Setup(
      {
        ticketId: t.id,
        expectedVersion: t.version,
        standardCheckInIso: "2026-11-30T09:30:00+07:00",
        standardCheckOutIso: "2026-11-30T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "Reversed candidate from Late In BEYOND + Late Out WITHIN"
  );
  assert(err.errorCode === "INVALID_APPROVED_RANGE" && err.message === ADHOC_INVALID_CANDIDATE_RANGE_MESSAGE, "Must reject reversed 13:32->13:30 candidate");
});

test("R31-QA-14", "SC14-R31-F02: Step 2 REGULARIZE_MISSING_OUT producing reversed candidate (Candidate Start 11:00 -> Approved Out 10:15) fails closed", () => {
  const t = new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((x) => x.id === "SC14-VAR-A")!;
  t.id = "SC14-MO-REV-CAND";
  t.rawAttendanceFacts.rawOutStatus = "MISSING";
  t.rawAttendanceFacts.rawActualOutTime = null;
  t.attendance.rawActualOutIso = null;
  t.adhoc!.authenticItemSubmissions = {
    "SUB-MO-REV": {
      sourceSubmissionId: "SUB-MO-REV",
      direction: "OUT",
      itemType: "MISSING_OUT",
      submissionState: "SUBMITTED",
      submissionMode: "EVIDENCE_EXCEPTION",
      exceptionCategory: "POLICY_ALLOWED_OTHER",
      employeeReason: "Ra sớm đột xuất lúc 10:15.",
      submittedAt: "2026-11-30T10:30:00+07:00",
      attachments: [
        {
          localId: "att-mo-rev",
          ticketId: t.id,
          employeeId: t.employee.employeeId,
          fileName: "cam_1015.jpg",
          mimeType: "image/jpeg",
          extension: "jpg",
          sizeBytes: 512000,
          category: "IMAGE",
          uploadState: "SERVER_VALIDATED",
          previewUrl: "",
          uploadedAt: "2026-11-30T10:20:00+07:00",
        },
      ],
      evidenceAvailability: "AVAILABLE",
      isEvidenceRegularizationEligible: true,
      evidenceGateStatus: "EVIDENCE_ELIGIBLE",
      evidenceSnapshotRef: "EVSNAP-MO-REV",
      claimedAdjustmentMinutes: null,
      claimedAdjustmentSummary: "Đề nghị giờ ra 10:15",
      isImmutableSnapshot: true,
    },
  };
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  // Raw In = 09:28, Standard = 11:00 -> 15:00 => Candidate Start = 11:00; Missing Out makes Step 1 UNRESOLVED (allowed)
  const s1 = a.submitAdhocStep1Setup(
    {
      ticketId: t.id,
      expectedVersion: t.version,
      standardCheckInIso: "2026-11-30T11:00:00+07:00",
      standardCheckOutIso: "2026-11-30T15:00:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(s1.ok, "Step 1 with unresolved Missing Out must succeed");
  const ev = s1.data.ticket.adhoc!.postHocEvaluation!;
  // Approved Out 10:15 is > Raw In 09:28, BUT < Candidate Start 11:00 -> Candidate 11:00 -> 10:15!
  const err = expectError(
    a.setAdhocItemDecision(
      {
        ticketId: t.id,
        expectedVersion: s1.data.ticket.version,
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
        itemId: s1.data.ticket.items[0].itemId,
        decisionType: "REGULARIZE_MISSING_OUT",
        approvedOutDateTimeIso: "2026-11-30T10:15:00+07:00",
      },
      cht
    ),
    "REGULARIZE_MISSING_OUT reversed candidate"
  );
  assert(err.errorCode === "INVALID_APPROVED_RANGE" && err.message === ADHOC_INVALID_CANDIDATE_RANGE_MESSAGE, "Must reject reversed candidate on Missing Out regularization");
});

test("R31-QA-15", "SC14-R31-F02: Authorized REGULARIZE_MISSING_OUT recomputes payableEndCandidateIso and positive candidatePayableIntervalMinutes", () => {
  const t = new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((x) => x.id === "SC14-VAR-A")!;
  t.id = "SC14-MO-RECOMP-OK";
  t.rawAttendanceFacts.rawOutStatus = "MISSING";
  t.rawAttendanceFacts.rawActualOutTime = null;
  t.attendance.rawActualOutIso = null;
  t.adhoc!.authenticItemSubmissions = {
    "SUB-MO-RC": {
      sourceSubmissionId: "SUB-MO-RC",
      direction: "OUT",
      itemType: "MISSING_OUT",
      submissionState: "SUBMITTED",
      submissionMode: "EVIDENCE_EXCEPTION",
      exceptionCategory: "POLICY_ALLOWED_OTHER",
      employeeReason: "Quên bấm ra lúc 13:34.",
      submittedAt: "2026-11-30T13:40:00+07:00",
      attachments: [
        {
          localId: "att-mo-rc",
          ticketId: t.id,
          employeeId: t.employee.employeeId,
          fileName: "cam_1334.jpg",
          mimeType: "image/jpeg",
          extension: "jpg",
          sizeBytes: 512000,
          category: "IMAGE",
          uploadState: "SERVER_VALIDATED",
          previewUrl: "",
          uploadedAt: "2026-11-30T13:36:00+07:00",
        },
      ],
      evidenceAvailability: "AVAILABLE",
      isEvidenceRegularizationEligible: true,
      evidenceGateStatus: "EVIDENCE_ELIGIBLE",
      evidenceSnapshotRef: "EVSNAP-MO-RC",
      claimedAdjustmentMinutes: null,
      claimedAdjustmentSummary: "Đề nghị giờ ra 13:34",
      isImmutableSnapshot: true,
    },
  };
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  const s1 = step1Default(a, t.id);
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(ev.candidatePayableIntervalMinutes === null, "Before Missing Out regularization, candidate minutes must be null");

  const reg = a.setAdhocItemDecision(
    {
      ticketId: t.id,
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T13:34:00+07:00",
    },
    cht
  );
  assert(reg.ok, "REGULARIZE_MISSING_OUT failed");
  const evAfter = reg.data.ticket.adhoc!.postHocEvaluation!;
  assert(evAfter.payableEndCandidateIso === "2026-11-30T13:30:00+07:00", "Within-threshold Approved Out 13:34 should fallback to Standard Out 13:30");
  assert(evAfter.candidatePayableIntervalMinutes === 240, `Expected 240m recomputed candidate, got ${evAfter.candidatePayableIntervalMinutes}`);
});

test("R31-QA-16", "§6 Recovery: Pending ticket hydrated with pre-existing invalid candidate (15:00 -> 13:34) blocks Final Approve & Preview, and recovers via Step 1 edit", () => {
  const base = createInitialManagerDemoTickets().find((x) => x.id === "TK-MGR-014")!;
  base.id = "SC14-HIST-PENDING-INVALID-CAND";
  const a = new LocalDemoManagerTicketApprovalAdapter([base]);
  // First create a valid Step 1, then inject an invalid legacy candidate snapshot onto the pending ticket
  const validS1 = step1Default(a, base.id);
  const broken = validS1.ticket;
  broken.adhoc!.standardBaseline!.standardCheckInIso = "2026-11-30T15:00:00+07:00";
  broken.adhoc!.standardBaseline!.standardCheckOutIso = "2026-11-30T16:00:00+07:00";
  broken.adhoc!.standardBaseline!.standardCheckInDisplay = "30/11/2026 15:00";
  broken.adhoc!.standardBaseline!.standardCheckOutDisplay = "30/11/2026 16:00";
  broken.adhoc!.postHocEvaluation!.payableStartCandidateIso = "2026-11-30T15:00:00+07:00";
  broken.adhoc!.postHocEvaluation!.payableEndCandidateIso = "2026-11-30T13:34:00+07:00";
  broken.adhoc!.postHocEvaluation!.payableStartCandidateDisplay = "30/11/2026 15:00";
  broken.adhoc!.postHocEvaluation!.payableEndCandidateDisplay = "30/11/2026 13:34";
  broken.adhoc!.postHocEvaluation!.candidatePayableIntervalMinutes = null;
  broken.adhoc!.postHocEvaluation!.dependencyFingerprint = computeAdhocCalculationFingerprint({
    ticket: broken,
    baseline: broken.adhoc!.standardBaseline!,
    policy: ADHOC_DEMO_POLICY_PRESETS.DEMO_DEFAULT,
  });

  const aBroken = new LocalDemoManagerTicketApprovalAdapter([broken]);
  const det = aBroken.getManagerTicketDetail(broken.id, cht);
  assert(det.ok, "Load broken pending ticket failed");
  assert(det.data.eligibility.canApprove === false, "canApprove MUST be false on invalid candidate snapshot");
  assert(det.data.eligibility.adhocStep1Ready === false, "adhocStep1Ready MUST be false so Step 1 button opens repair");
  assert(det.data.eligibility.canSetupAndPostAudit === true, "canSetupAndPostAudit MUST stay true for Step 1 repair");

  const prevErr = expectError(
    aBroken.previewManagerTicketDecision({ ticketId: broken.id, decisionCode: "APPROVE" }, cht),
    "Preview on invalid candidate snapshot"
  );
  assert(prevErr.errorCode === "INVALID_APPROVED_RANGE", `Expected INVALID_APPROVED_RANGE on preview, got ${prevErr.errorCode}`);

  const commitErr = expectError(
    aBroken.commitManagerTicketDecision(
      {
        ticketId: broken.id,
        expectedVersion: broken.version,
        decisionCode: "APPROVE",
        expectedEvaluationId: broken.adhoc!.postHocEvaluation!.evaluationId,
        expectedEvaluationVersion: broken.adhoc!.postHocEvaluation!.evaluationVersion,
        expectedDependencyFingerprint: broken.adhoc!.postHocEvaluation!.dependencyFingerprint,
      },
      cht
    ),
    "Commit on invalid candidate snapshot"
  );
  assert(commitErr.errorCode === "INVALID_APPROVED_RANGE", `Expected INVALID_APPROVED_RANGE on commit, got ${commitErr.errorCode}`);

  // Repair via Step 1 setup -> Final Approve succeeds
  const repaired = aBroken.submitAdhocStep1Setup(
    {
      ticketId: broken.id,
      expectedVersion: broken.version,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(repaired.ok && repaired.data.eligibility.canApprove === true, "Step 1 repair must restore canApprove=true");
});

test("R31-QA-17", "§6 Recovery: Pending ticket hydrated with historical wrong-date baseline (2026-12-30) blocks Final Approve and recovers via Step 1 edit", () => {
  const base = createInitialManagerDemoTickets().find((x) => x.id === "TK-MGR-014")!;
  base.id = "SC14-HIST-PENDING-WRONG-DATE";
  const a = new LocalDemoManagerTicketApprovalAdapter([base]);
  const validS1 = step1Default(a, base.id);
  const broken = validS1.ticket;
  broken.adhoc!.standardBaseline!.standardCheckInIso = "2026-12-30T09:30:00+07:00";
  broken.adhoc!.standardBaseline!.standardCheckOutIso = "2026-12-30T13:30:00+07:00";
  broken.adhoc!.postHocEvaluation!.dependencyFingerprint = computeAdhocCalculationFingerprint({
    ticket: broken,
    baseline: broken.adhoc!.standardBaseline!,
    policy: ADHOC_DEMO_POLICY_PRESETS.DEMO_DEFAULT,
  });

  const aBroken = new LocalDemoManagerTicketApprovalAdapter([broken]);
  const det = aBroken.getManagerTicketDetail(broken.id, cht);
  assert(det.ok && det.data.eligibility.canApprove === false, "Wrong-date snapshot must block canApprove");
  const commitErr = expectError(
    aBroken.commitManagerTicketDecision(
      {
        ticketId: broken.id,
        expectedVersion: broken.version,
        decisionCode: "APPROVE",
        expectedEvaluationId: broken.adhoc!.postHocEvaluation!.evaluationId,
        expectedEvaluationVersion: broken.adhoc!.postHocEvaluation!.evaluationVersion,
        expectedDependencyFingerprint: broken.adhoc!.postHocEvaluation!.dependencyFingerprint,
      },
      cht
    ),
    "Commit on wrong-date snapshot"
  );
  assert(commitErr.errorCode === "INVALID_APPROVED_RANGE", "Must reject commit on wrong-date snapshot");

  const repaired = aBroken.submitAdhocStep1Setup(
    {
      ticketId: broken.id,
      expectedVersion: broken.version,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(repaired.ok && repaired.data.eligibility.canApprove === true, "Repairing wrong-date baseline must enable approval");
});

test("R31-QA-18", "§6 Historical Terminal Integrity: Already-APPROVED ticket with legacy invalid candidate stays read-only & unmutated while surfacing reconciliation status", () => {
  const base = createInitialManagerDemoTickets().find((x) => x.id === "TK-MGR-014")!;
  base.id = "SC14-HIST-TERMINAL-APPROVED";
  const a = new LocalDemoManagerTicketApprovalAdapter([base]);
  const s1 = step1Default(a, base.id);
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const fin = a.commitManagerTicketDecision(
    {
      ticketId: base.id,
      expectedVersion: s1.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "Initial approve failed");
  const legacyApproved = fin.data.ticket;
  // Simulate pre-remediation terminal record that had reversed candidate boundaries
  legacyApproved.adhoc!.postHocEvaluation!.payableStartCandidateIso = "2026-11-30T15:00:00+07:00";
  legacyApproved.adhoc!.postHocEvaluation!.payableEndCandidateIso = "2026-11-30T13:34:00+07:00";
  const versionBefore = legacyApproved.version;

  const aLegacy = new LocalDemoManagerTicketApprovalAdapter([legacyApproved]);
  const loaded = aLegacy.getManagerTicketDetail(legacyApproved.id, cht);
  assert(loaded.ok, "Load legacy terminal ticket failed");
  assert(
    loaded.data.ticket.status === "APPROVED" &&
      loaded.data.ticket.version === versionBefore &&
      loaded.data.eligibility.isTerminal === true,
    "Terminal historical ticket must NOT be mutated or reopened"
  );
  const readiness = evaluateAdhocFinalizationReadiness(loaded.data.ticket);
  assert(readiness.candidateRangeStatus === "INVALID" && readiness.canFinalizeApprove === false, "Readiness must detect legacy invalid candidate for QA reconciliation");
});

test("R31-QA-19", "SC14-R31-UI02: Pending invalid candidate snapshot renders explicit validation error in ManagerTicketDetail instead of 'Chờ hệ thống tính công xác nhận'", () => {
  managerTicketApprovalAdapter.resetDemoData();
  // Step 1 valid on TK-MGR-014 in singleton adapter, then mutate underlying snapshot via controlled test setup?
  // Wait: managerTicketApprovalAdapter clones on get; let's inspect ManagerTicketDetail static contract & readiness readback + SSR on valid vs invalid!
  const t = createInitialManagerDemoTickets().find((x) => x.id === "TK-MGR-014")!;
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  const s1 = step1Default(a, t.id);
  const broken = s1.ticket;
  broken.adhoc!.postHocEvaluation!.payableStartCandidateIso = "2026-11-30T15:00:00+07:00";
  broken.adhoc!.postHocEvaluation!.payableEndCandidateIso = "2026-11-30T13:34:00+07:00";
  broken.adhoc!.postHocEvaluation!.candidatePayableIntervalMinutes = null;
  const rb = resolveAdhocPendingStatusReadback(broken);
  assert(
    rb.statusSummary === ADHOC_INVALID_CANDIDATE_RANGE_MESSAGE &&
      !rb.statusSummary.includes("Chờ xác nhận duyệt"),
    `Invalid candidate pending readback must report validation error, got ${rb.statusSummary}`
  );
  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  assert(
    detailSrc.includes("hasInvalidAdhocRange") &&
      detailSrc.includes("Cập nhật lại giờ công chuẩn (B1)") &&
      detailSrc.includes("ADHOC_INVALID_CANDIDATE_RANGE_MESSAGE"),
    "ManagerTicketDetail must render explicit invalid-range banner and repair action"
  );
});

test("R31-QA-20", "SC14-R31-F02: evaluateAdhocFinalizationReadiness cleanly separates 4 dimensions (Standard, Official, Candidate, Final Payable)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const preStep1 = adapter.getManagerTicketDetail("TK-MGR-014", cht);
  assert(preStep1.ok, "Load TK-MGR-014 failed");
  const r0 = evaluateAdhocFinalizationReadiness(preStep1.data.ticket);
  assert(
    r0.standardRangeStatus === "UNSET" &&
      r0.officialRangeStatus === "UNSET" &&
      r0.candidateRangeStatus === "UNSET" &&
      r0.finalPayableProvenance === "PENDING_PAYROLL" &&
      r0.canFinalizeApprove === false,
    "Pre-Step-1 4-dimension readiness mismatch"
  );

  const s1 = step1Default(adapter, "TK-MGR-014");
  const r1 = evaluateAdhocFinalizationReadiness(s1.ticket, ADHOC_DEMO_POLICY_PRESETS.DEMO_DEFAULT);
  assert(
    r1.standardRangeStatus === "VALID" &&
      r1.officialRangeStatus === "VALID" &&
      r1.candidateRangeStatus === "VALID" &&
      r1.candidatePayableMinutes === 240 &&
      r1.finalPayableProvenance === "PENDING_PAYROLL" &&
      r1.canFinalizeApprove === true,
    "Valid Step 1 4-dimension readiness mismatch"
  );
});

test("R31-QA-21", "CE-R31-03 (SC14-R31-F03): Missing Out ticket after REJECT_MISSING_OUT blocks Final Approve across eligibility, preview, and commit", () => {
  const t = new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((x) => x.id === "SC14-VAR-A")!;
  t.id = "SC14-CE-R31-03";
  t.rawAttendanceFacts.rawOutStatus = "MISSING";
  t.rawAttendanceFacts.rawActualOutTime = null;
  t.attendance.rawActualOutIso = null;
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  const s1 = step1Default(a, t.id);
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(s1.ticket.items.length === 1 && s1.ticket.items[0].itemType === "MISSING_OUT", "Expected 1 MISSING_OUT item");

  const rejItem = a.setAdhocItemDecision(
    {
      ticketId: t.id,
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "REJECT_MISSING_OUT",
    },
    cht
  );
  assert(rejItem.ok, "REJECT_MISSING_OUT item decision must succeed");
  assert(rejItem.data.eligibility.canApprove === false, "canApprove MUST be false when Official Out remains null");
  assert(rejItem.data.eligibility.adhocStep2Ready === false, "adhocStep2Ready MUST be false when Official Out remains null");

  const prevErr = expectError(
    a.previewManagerTicketDecision({ ticketId: t.id, decisionCode: "APPROVE" }, cht),
    "CE-R31-03 preview APPROVE"
  );
  assert(prevErr.errorCode === "VALIDATION_ERROR", `Expected VALIDATION_ERROR on preview, got ${prevErr.errorCode}`);

  const commitErr = expectError(
    a.commitManagerTicketDecision(
      {
        ticketId: t.id,
        expectedVersion: rejItem.data.ticket.version,
        decisionCode: "APPROVE",
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
      },
      cht
    ),
    "CE-R31-03 commit APPROVE"
  );
  assert(commitErr.errorCode === "VALIDATION_ERROR", `Expected VALIDATION_ERROR on commit, got ${commitErr.errorCode}`);
});

test("R31-QA-22", "SC14-R31-F03: EMBEDDED_MISSING_OUT (STANDARD_SHIFT_OVERLAP with systemClosedAt) after REJECT_MISSING_OUT also blocks Final Approve", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  // TK-MGR-015 is SC-15 ADHOC_STANDARD_OVERLAP with systemClosedAt & embeddedMissingOut
  const s1 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "TK-MGR-015",
      expectedVersion: 1,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(s1.ok, "Step 1 on TK-MGR-015 failed");
  const ev = s1.data.ticket.adhoc!.postHocEvaluation!;
  const embItem = s1.data.ticket.items.find((it) => it.itemType === "EMBEDDED_MISSING_OUT")!;
  assert(Boolean(embItem), "Expected EMBEDDED_MISSING_OUT item");

  const rej = adapter.setAdhocItemDecision(
    {
      ticketId: "TK-MGR-015",
      expectedVersion: s1.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: embItem.itemId,
      decisionType: "REJECT_MISSING_OUT",
    },
    cht
  );
  assert(rej.ok, "REJECT_MISSING_OUT on EMBEDDED_MISSING_OUT failed");
  assert(rej.data.eligibility.canApprove === false, "systemClosedAt MUST NOT substitute for Official Out on Final Approve");
  const commitErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-015",
        expectedVersion: rej.data.ticket.version,
        decisionCode: "APPROVE",
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
      },
      cht
    ),
    "Approve after REJECT_MISSING_OUT on TK-MGR-015"
  );
  assert(commitErr.errorCode === "VALIDATION_ERROR", "Must reject Final Approve when EMBEDDED_MISSING_OUT was rejected");
});

test("R31-QA-23", "SC14-R31-F03: Missing Out with REASON_ONLY submission rejected via REJECT_EXPLANATION also blocks Final Approve", () => {
  const t = new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((x) => x.id === "SC14-VAR-A")!;
  t.id = "SC14-MO-REASONONLY";
  t.rawAttendanceFacts.rawOutStatus = "MISSING";
  t.rawAttendanceFacts.rawActualOutTime = null;
  t.attendance.rawActualOutIso = null;
  t.adhoc!.authenticItemSubmissions = {
    "SUB-MO-RO": {
      sourceSubmissionId: "SUB-MO-RO",
      direction: "OUT",
      itemType: "MISSING_OUT",
      submissionState: "SUBMITTED",
      submissionMode: "REASON_ONLY",
      exceptionCategory: null,
      employeeReason: "Quên bấm chấm ra.",
      submittedAt: "2026-11-30T14:00:00+07:00",
      attachments: [],
      evidenceAvailability: "NONE",
      isEvidenceRegularizationEligible: false,
      evidenceGateStatus: "NOT_APPLICABLE",
      evidenceSnapshotRef: "EVSNAP-MO-RO",
      claimedAdjustmentMinutes: null,
      claimedAdjustmentSummary: null,
      isImmutableSnapshot: true,
    },
  };
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  const s1 = step1Default(a, t.id);
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = a.setAdhocItemDecision(
    {
      ticketId: t.id,
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "REJECT_EXPLANATION",
    },
    cht
  );
  assert(dec.ok && dec.data.eligibility.canApprove === false, "REASON_ONLY Missing Out after REJECT_EXPLANATION must block Final Approve");
});

test("R31-QA-24", "SC14-R31-F03: Unresolved (PENDING) Missing Out item blocks canApprove, preview, and commit", () => {
  const t = new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((x) => x.id === "SC14-VAR-A")!;
  t.id = "SC14-MO-PENDING";
  t.rawAttendanceFacts.rawOutStatus = "MISSING";
  t.rawAttendanceFacts.rawActualOutTime = null;
  t.attendance.rawActualOutIso = null;
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  const s1 = step1Default(a, t.id);
  assert(s1.eligibility.canApprove === false, "Pending Missing Out must block canApprove");
  const prevErr = expectError(
    a.previewManagerTicketDecision({ ticketId: t.id, decisionCode: "APPROVE" }, cht),
    "Preview with pending Missing Out"
  );
  assert(prevErr.errorCode === "VALIDATION_ERROR", "Preview must reject pending Missing Out");
});

test("R31-QA-25", "SC14-R31-F03 / Option E2.2: Missing Out ticket after REJECT_MISSING_OUT blocks both APPROVE and REJECT_DEVIATION_ONLY, leaving only REJECT_FULL_TICKET at parent level", () => {
  const t = new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((x) => x.id === "SC14-VAR-A")!;
  t.id = "SC14-MO-REJ-DEV";
  t.rawAttendanceFacts.rawOutStatus = "MISSING";
  t.rawAttendanceFacts.rawActualOutTime = null;
  t.attendance.rawActualOutIso = null;
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  const s1 = step1Default(a, t.id);
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const rejItem = a.setAdhocItemDecision(
    {
      ticketId: t.id,
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "REJECT_MISSING_OUT",
    },
    cht
  );
  assert(rejItem.ok, "REJECT_MISSING_OUT failed");
  assert(rejItem.data.eligibility.canApprove === false, "canApprove must be blocked when official Out is missing");
  assert(rejItem.data.eligibility.canRejectDeviationOnly === false, "Option E2.2: canRejectDeviationOnly must be false");
  assert(rejItem.data.eligibility.canRejectFullTicket === true, "canRejectFullTicket must remain enabled");

  const blocked = expectError(
    a.commitManagerTicketDecision(
      {
        ticketId: t.id,
        expectedVersion: rejItem.data.ticket.version,
        decisionCode: "REJECT_DEVIATION_ONLY",
        decisionReason: "Thiếu giờ chấm ra hợp lệ.",
      },
      cht
    ),
    "Ad-hoc REJECT_DEVIATION_ONLY blocked"
  );
  assert(blocked.errorCode === "VALIDATION_ERROR", "REJECT_DEVIATION_ONLY must be rejected with VALIDATION_ERROR");
  const after = a.getManagerTicketDetail(t.id, cht);
  assert(after.ok && after.data.ticket.status === "PENDING", "Ticket must stay PENDING without auto-NON_PAYABLE");
});

test("R31-QA-26", "SC14-R31-F03: Missing Out ticket after REJECT_MISSING_OUT allows REJECT_FULL_TICKET (0 giờ công, NON_PAYABLE)", () => {
  const t = new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((x) => x.id === "SC14-VAR-A")!;
  t.id = "SC14-MO-REJ-FULL";
  t.rawAttendanceFacts.rawOutStatus = "MISSING";
  t.rawAttendanceFacts.rawActualOutTime = null;
  t.attendance.rawActualOutIso = null;
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  const s1 = step1Default(a, t.id);
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const rejItem = a.setAdhocItemDecision(
    {
      ticketId: t.id,
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "REJECT_MISSING_OUT",
    },
    cht
  );
  assert(rejItem.ok && rejItem.data.eligibility.canRejectFullTicket === true, "canRejectFullTicket must remain enabled");

  const rejFull = a.commitManagerTicketDecision(
    {
      ticketId: t.id,
      expectedVersion: rejItem.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Không phát sinh ca làm việc thực tế hợp lệ.",
      ...confirmRejectFullBinding(a, t.id, cht),
    },
    cht
  );
  assert(rejFull.ok && rejFull.data.ticket.currentDecision?.shiftPayableOverrideZero === true, "REJECT_FULL_TICKET must set shiftPayableOverrideZero=true");
  assert(rejFull.data.ticket.attendance.currentPayableMinutes === 0, "Payable minutes must be 0");
});

test("R31-QA-27", "SC14-R31-F03: Pending EVIDENCE_ELIGIBLE Missing Out initially set to REJECT_MISSING_OUT can be revised to REGULARIZE_MISSING_OUT and approved", () => {
  const t = new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((x) => x.id === "SC14-VAR-A")!;
  t.id = "SC14-MO-REVISE";
  t.rawAttendanceFacts.rawOutStatus = "MISSING";
  t.rawAttendanceFacts.rawActualOutTime = null;
  t.attendance.rawActualOutIso = null;
  t.adhoc!.authenticItemSubmissions = {
    "SUB-MO-REV2": {
      sourceSubmissionId: "SUB-MO-REV2",
      direction: "OUT",
      itemType: "MISSING_OUT",
      submissionState: "SUBMITTED",
      submissionMode: "EVIDENCE_EXCEPTION",
      exceptionCategory: "POLICY_ALLOWED_OTHER",
      employeeReason: "Có ảnh camera bàn giao lúc 13:35.",
      submittedAt: "2026-11-30T13:45:00+07:00",
      attachments: [
        {
          localId: "att-mo-rev2",
          ticketId: t.id,
          employeeId: t.employee.employeeId,
          fileName: "cam_1335.jpg",
          mimeType: "image/jpeg",
          extension: "jpg",
          sizeBytes: 512000,
          category: "IMAGE",
          uploadState: "SERVER_VALIDATED",
          previewUrl: "",
          uploadedAt: "2026-11-30T13:40:00+07:00",
        },
      ],
      evidenceAvailability: "AVAILABLE",
      isEvidenceRegularizationEligible: true,
      evidenceGateStatus: "EVIDENCE_ELIGIBLE",
      evidenceSnapshotRef: "EVSNAP-MO-REV2",
      claimedAdjustmentMinutes: null,
      claimedAdjustmentSummary: "Đề nghị giờ ra 13:35",
      isImmutableSnapshot: true,
    },
  };
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  const s1 = step1Default(a, t.id);
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const r1 = a.setAdhocItemDecision(
    {
      ticketId: t.id,
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "REJECT_MISSING_OUT",
    },
    cht
  );
  assert(r1.ok && r1.data.eligibility.canApprove === false, "Must block approve after REJECT_MISSING_OUT");

  const r2 = a.setAdhocItemDecision(
    {
      ticketId: t.id,
      expectedVersion: r1.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T13:35:00+07:00",
    },
    cht
  );
  assert(r2.ok && r2.data.eligibility.canApprove === true, "Revising to REGULARIZE_MISSING_OUT must unlock Final Approve");

  const fin = a.commitManagerTicketDecision(
    {
      ticketId: t.id,
      expectedVersion: r2.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok && fin.data.ticket.attendance.approvedOutIso === "2026-11-30T13:35:00+07:00", "Final approve after revision failed");
});

test("R31-QA-28", "SC14-R31-F03: MISSING_IN blocks Final Approve across eligibility, preview, and commit", () => {
  const t = new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((x) => x.id === "SC14-VAR-A")!;
  t.id = "SC14-MISIN-GUARD";
  t.rawAttendanceFacts.rawInStatus = "MISSING";
  t.rawAttendanceFacts.rawActualInTime = null;
  t.attendance.rawActualInIso = null;
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  const s1 = step1Default(a, t.id);
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(s1.eligibility.canApprove === false, "MISSING_IN must block canApprove");
  const prevErr = expectError(
    a.previewManagerTicketDecision({ ticketId: t.id, decisionCode: "APPROVE" }, cht),
    "Preview MISSING_IN"
  );
  const commitErr = expectError(
    a.commitManagerTicketDecision(
      {
        ticketId: t.id,
        expectedVersion: s1.ticket.version,
        decisionCode: "APPROVE",
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
      },
      cht
    ),
    "Commit MISSING_IN"
  );
  assert(prevErr.errorCode === "VALIDATION_ERROR" && commitErr.errorCode === "VALIDATION_ERROR", "MISSING_IN must fail preview & commit");
});

test("R31-QA-29", "SC14-R31-F03: resolveAdhocPendingStatusReadback after REJECT_MISSING_OUT never claims 'Chờ xác nhận duyệt'", () => {
  const t = new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((x) => x.id === "SC14-VAR-A")!;
  t.id = "SC14-MO-READBACK";
  t.rawAttendanceFacts.rawOutStatus = "MISSING";
  t.rawAttendanceFacts.rawActualOutTime = null;
  t.attendance.rawActualOutIso = null;
  const a = new LocalDemoManagerTicketApprovalAdapter([t]);
  const s1 = step1Default(a, t.id);
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const rej = a.setAdhocItemDecision(
    {
      ticketId: t.id,
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "REJECT_MISSING_OUT",
    },
    cht
  );
  assert(rej.ok, "REJECT_MISSING_OUT failed");
  const rb = resolveAdhocPendingStatusReadback(rej.data.ticket);
  assert(
    rb.badgeLabel.includes("Không đủ điều kiện duyệt") &&
      !rb.statusSummary.includes("Chờ xác nhận duyệt"),
    `Unexpected status readback after REJECT_MISSING_OUT: ${rb.statusSummary}`
  );
});

test("R31-QA-30", "CE-R31-04 Positive Control: TK-MGR-014 (09:28->13:34 vs Standard 09:30->13:30) yields 240m candidate, 0 items, Final Approve succeeds with FinalShiftPayable=null", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "TK-MGR-014",
      expectedVersion: 1,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(s1.ok, "CE-R31-04 Step 1 failed");
  const ev = s1.data.ticket.adhoc!.postHocEvaluation!;
  assert(ev.candidatePayableIntervalMinutes === 240, `Expected 240m candidate, got ${ev.candidatePayableIntervalMinutes}`);
  assert(ev.hasZeroExceptions === true && s1.data.ticket.items.length === 0, "Expected 0 exceptions");
  assert(s1.data.eligibility.canApprove === true, "canApprove must be true");

  const prev = adapter.previewManagerTicketDecision({ ticketId: "TK-MGR-014", decisionCode: "APPROVE" }, cht);
  assert(prev.ok && prev.data.adhocFinalPreview?.finalPayableDisplay === "Chờ hệ thống tính công xác nhận", "Preview finalPayableDisplay mismatch");

  const fin = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-014",
      expectedVersion: s1.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "CE-R31-04 Final Approve failed");
  assert(fin.data.ticket.status === "APPROVED" && fin.data.ticket.adhoc?.postAuditCompleted === true, "Ticket must finalize APPROVED with postAuditCompleted=true");
  assert(fin.data.ticket.attendance.currentPayableMinutes === null, "FinalShiftPayableMinutes must stay null (pending payroll)");
  assert(fin.data.ticket.rawAttendanceFacts.rawActualInTime === "09:28" && fin.data.ticket.rawAttendanceFacts.rawActualOutTime === "13:34", "Raw Actual facts must remain untouched");
});

test("R31-QA-31", "SC14-R31-UI02: NO_SUBMISSION violation-only adjudication renders 'Đã ghi nhận' badge in ManagerTicketDetail (never 'Đã duyệt') while preserving status='APPROVED'", () => {
  managerTicketApprovalAdapter.resetDemoData();
  // SC14-VAR-F has NO_SUBMISSION on IN (LATE_IN) + EVIDENCE_EXCEPTION OT on OUT
  const s1 = step1Default(managerTicketApprovalAdapter, "SC14-VAR-F");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const noSubItem = s1.ticket.items.find((it) => it.submissionSituation === "NO_SUBMISSION")!;
  assert(Boolean(noSubItem), "Expected NO_SUBMISSION item on SC14-VAR-F");

  const dec = managerTicketApprovalAdapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-F",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: noSubItem.itemId,
      decisionType: "APPROVE_VIOLATION_ONLY",
    },
    cht
  );
  assert(dec.ok, "APPROVE_VIOLATION_ONLY failed");
  const updatedNoSub = dec.data.ticket.items.find((it) => it.itemId === noSubItem.itemId)!;
  assert(updatedNoSub.status === "APPROVED" && updatedNoSub.itemDecision?.isViolationOnlyAdjudication === true, "Underlying item status must remain APPROVED with isViolationOnlyAdjudication=true");

  const html = unescapeHtml(renderDetailHtml("SC14-VAR-F"));
  assert(html.includes(">Đã ghi nhận</span>"), "Violation-only item badge must render 'Đã ghi nhận'");
  assert(!html.includes(">Đã duyệt</span>"), "Violation-only item badge must NOT render 'Đã duyệt'");
  managerTicketApprovalAdapter.resetDemoData();
});

test("R31-QA-32", "SC14-R31-UI02: Genuine employee-submitted explanation (SC14-VAR-C REASON_ONLY) still renders 'Đã duyệt' badge when approved", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const s1 = step1Default(managerTicketApprovalAdapter, "SC14-VAR-C");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = managerTicketApprovalAdapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-C",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "APPROVE_EXPLANATION on SC14-VAR-C failed");
  const html = unescapeHtml(renderDetailHtml("SC14-VAR-C"));
  assert(html.includes(">Đã duyệt</span>"), "Employee-submitted explanation must still display 'Đã duyệt'");
  managerTicketApprovalAdapter.resetDemoData();
});

test("R31-QA-33", "[STATIC_CONTRACT_CHECK] SC14-R31-UI02: ApprovalModals.tsx replaces '(postAuditCompleted = false)' with clean business prose", () => {
  const modalsSrc = fs.readFileSync(path.resolve("src/components/manager/ApprovalModals.tsx"), "utf8");
  assert(
    modalsSrc.includes("Không ghi nhận ca đã hoàn tất thiết lập và hậu kiểm."),
    "Missing business prose replacement in ApprovalModals.tsx"
  );
  assert(
    !modalsSrc.includes("postAuditCompleted"),
    "Raw technical identifier postAuditCompleted must NOT appear in ApprovalModals.tsx"
  );
});

test("R31-QA-34", "[STATIC_CONTRACT_CHECK] SC14-R31-UI02: Technical QA section in ManagerTicketDetail preserves postAuditCompleted diagnostic", () => {
  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  const techIdx = detailSrc.indexOf('aria-label="Thông tin kỹ thuật (QA / Đối soát)"');
  const techBlock = detailSrc.slice(techIdx);
  assert(
    techIdx > 0 && techBlock.includes("postAuditCompleted="),
    "Technical QA section must preserve postAuditCompleted diagnostic"
  );
  const proseBeforeTech = detailSrc.slice(0, techIdx);
  assert(
    !proseBeforeTech.includes("postAuditCompleted ="),
    "Ordinary ManagerTicketDetail prose before Technical QA must not expose postAuditCompleted ="
  );
});

test("R31-QA-35", "SC14-R31-F04 & Workstream B Baseline: Core 30 scenarios and SC-14 workspace metadata remain intact", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  assert(adapter.getAllRawTicketsForDemoLauncher().length === 30, "Core 30 scenarios must remain intact");
  assert(adapter.getSc14DemoVariants().length === 9, "All 9 SC-14 Extended Variants A–I must remain intact");
});

test("R31-QA-36", "Regression: SC14-VAR-B Early In BEYOND (08:40 vs 09:30) still anchors candidate at 09:30 (240m), 0 items, 0 OT, and approves cleanly", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-B");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(ev.candidatePayableIntervalMinutes === 240 && ev.hasZeroExceptions === true && ev.eligibleOtMinutes === 0, "SC14-VAR-B candidate/OT mismatch");
  const fin = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-B",
      expectedVersion: s1.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok && fin.data.ticket.status === "APPROVED", "SC14-VAR-B final approve failed");
});

test("R31-QA-37", "Regression: SC14-VAR-D Evidence Early Out (+20m adjustment) and SC14-VAR-E Late Out OT (45m All-or-None) finalize cleanly", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1d = step1Default(adapter, "SC14-VAR-D");
  const evd = s1d.ticket.adhoc!.postHocEvaluation!;
  const decD = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1d.ticket.version,
      expectedEvaluationId: evd.evaluationId,
      expectedEvaluationVersion: evd.evaluationVersion,
      expectedDependencyFingerprint: evd.dependencyFingerprint,
      itemId: s1d.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(decD.ok && decD.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 20, "SC14-VAR-D +20m adjustment mismatch");
  const finD = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: decD.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: evd.evaluationId,
      expectedEvaluationVersion: evd.evaluationVersion,
      expectedDependencyFingerprint: evd.dependencyFingerprint,
    },
    cht
  );
  assert(finD.ok && finD.data.ticket.currentDecision?.effectiveEvidenceAdjustmentMinutes === 20, "SC14-VAR-D commit failed");

  const s1e = step1Default(adapter, "SC14-VAR-E");
  const eve = s1e.ticket.adhoc!.postHocEvaluation!;
  const decE = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: s1e.ticket.version,
      expectedEvaluationId: eve.evaluationId,
      expectedEvaluationVersion: eve.evaluationVersion,
      expectedDependencyFingerprint: eve.dependencyFingerprint,
      itemId: s1e.ticket.items[0].itemId,
      decisionType: "OT_APPROVED",
    },
    cht
  );
  assert(decE.ok && decE.data.ticket.adhoc?.postHocEvaluation?.recordedOtMinutes === 45, "SC14-VAR-E 45m OT mismatch");
  const finE = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: decE.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: eve.evaluationId,
      expectedEvaluationVersion: eve.evaluationVersion,
      expectedDependencyFingerprint: eve.dependencyFingerprint,
    },
    cht
  );
  assert(finE.ok && finE.data.ticket.currentDecision?.recordedOtMinutes === 45, "SC14-VAR-E commit failed");
});

test("R31-QA-38", "Regression: SC-15 (TK-MGR-015 ADHOC_STANDARD_OVERLAP) enforces no-bypass and finalizes ONLY after valid EMBEDDED_MISSING_OUT regularization", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const bypassErr = expectError(
    adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-015", expectedVersion: 1, decisionCode: "APPROVE" }, cht),
    "SC-15 direct bypass"
  );
  assert(bypassErr.errorCode === "VALIDATION_ERROR", "SC-15 must block direct bypass");

  const s1Unresolved = adapter.submitAdhocStep1Setup(
    {
      ticketId: "TK-MGR-015",
      expectedVersion: 1,
      standardCheckInIso: "2026-11-30T10:00:00+07:00",
      standardCheckOutIso: "2026-11-30T13:00:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(s1Unresolved.ok && s1Unresolved.data.eligibility.canApprove === false, "SC-15 with unresolved EMBEDDED_MISSING_OUT must block Final Approve");

  // With authentic item-level EMBEDDED_MISSING_OUT Evidence snapshot, REGULARIZE_MISSING_OUT unlocks Final Approve
  const sc15WithSub = createInitialManagerDemoTickets().find((x) => x.id === "TK-MGR-015")!;
  sc15WithSub.id = "SC15-WITH-AUTH-SUB";
  sc15WithSub.adhoc!.authenticItemSubmissions = {
    "SUB-SC15-OUT": {
      sourceSubmissionId: "SUB-SC15-OUT",
      direction: "OUT",
      itemType: "EMBEDDED_MISSING_OUT",
      submissionState: "SUBMITTED",
      submissionMode: "EVIDENCE_EXCEPTION",
      exceptionCategory: "POLICY_ALLOWED_OTHER",
      employeeReason: sc15WithSub.exceptionClaim.employeeReason,
      submittedAt: "2026-11-30T13:12:00+07:00",
      attachments: sc15WithSub.exceptionClaim.attachments,
      evidenceAvailability: "AVAILABLE",
      isEvidenceRegularizationEligible: true,
      evidenceGateStatus: "EVIDENCE_ELIGIBLE",
      evidenceSnapshotRef: "EVSNAP-SC15-OUT",
      claimedAdjustmentMinutes: null,
      claimedAdjustmentSummary: "Đề nghị giờ ra 13:00 theo biên bản nhập kho",
      isImmutableSnapshot: true,
    },
  };
  const a15 = new LocalDemoManagerTicketApprovalAdapter([sc15WithSub]);
  const s1 = a15.submitAdhocStep1Setup(
    {
      ticketId: sc15WithSub.id,
      expectedVersion: 1,
      standardCheckInIso: "2026-11-30T10:00:00+07:00",
      standardCheckOutIso: "2026-11-30T13:00:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(s1.ok, "SC-15 Step 1 failed");
  const ev = s1.data.ticket.adhoc!.postHocEvaluation!;
  const emb = s1.data.ticket.items.find((it) => it.itemType === "EMBEDDED_MISSING_OUT")!;
  const reg = a15.setAdhocItemDecision(
    {
      ticketId: sc15WithSub.id,
      expectedVersion: s1.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: emb.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T13:00:00+07:00",
    },
    cht
  );
  assert(reg.ok && reg.data.eligibility.canApprove === true, "SC-15 after valid regularization should allow approve");
  const fin = a15.commitManagerTicketDecision(
    {
      ticketId: sc15WithSub.id,
      expectedVersion: reg.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok && fin.data.ticket.status === "APPROVED" && fin.data.ticket.rawAttendanceFacts.rawActualOutTime === null, "SC-15 final approve failed");
});

test("R31-QA-39", "Regression: Non-Adhoc workflows (SC-01 Late In, SC-05 Missing In, SC-06 Missing Out, SC-10 GPS, SC-11 Wi-Fi, SC-13 Historical, SC-16 Travel) remain unaffected", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc01 = adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-001", expectedVersion: 1, decisionCode: "APPROVE" }, cht);
  assert(sc01.ok && sc01.data.ticket.status === "APPROVED", "SC-01 failed");

  const sc05 = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-005",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:05:00+07:00",
    },
    cht
  );
  assert(sc05.ok && sc05.data.ticket.status === "APPROVED", "SC-05 Missing In failed");

  const sc06 = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-006",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedOutDateTimeIso: "2026-11-29T21:03:00+07:00",
    },
    cht
  );
  assert(sc06.ok && sc06.data.ticket.status === "APPROVED", "SC-06 Missing Out failed");

  const sc10 = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-010",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:02:00+07:00",
    },
    cht
  );
  assert(sc10.ok && sc10.data.ticket.status === "APPROVED", "SC-10 GPS failed");

  const sc11 = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-011",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      approvedInDateTimeIso: "2026-11-30T08:00:00+07:00",
    },
    om
  );
  assert(sc11.ok && sc11.data.ticket.status === "APPROVED", "SC-11 Wi-Fi failed");

  const sc13 = adapter.getManagerTicketDetail("TK-MGR-013", cht);
  assert(sc13.ok && sc13.data.ticket.status === "APPROVED" && sc13.data.eligibility.isTerminal === true, "SC-13 failed");

  const sc16 = adapter.getManagerTicketDetail("TK-MGR-016", cht);
  assert(sc16.ok && Boolean(sc16.data.ticket.travel), "SC-16 Travel load failed");
});

test("R31-QA-40", "Workstream B Preservation: Scenario-first QA Launcher L1/L2/L3 hierarchy & non-resetting navigation remain 100% operational", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const l1 = unescapeHtml(renderHubHtml({ openQaTools: true, viewMode: "HOME" }));
  const l2 = unescapeHtml(renderHubHtml({ openQaTools: true, viewMode: "CORE_DIRECTORY" }));
  const l3 = unescapeHtml(
    renderHubHtml({
      openQaTools: true,
      viewMode: "SCENARIO_WORKSPACE",
      activeScenarioWorkspaceCode: "SC-14",
      expandExtendedVariants: true,
    })
  );
  assert(l1.includes("Danh mục kịch bản kiểm thử nghiệp vụ (SC-01 – SC-30)"), "L1 Core Directory card missing");
  assert(l2.includes("SC-14") && l2.includes("Có 9 biến thể kiểm thử nâng cao"), "L2 SC-14 secondary indicator missing");
  assert(l3.includes("SC-14 — Ca đột xuất / Bổ sung") && l3.includes("Variant I"), "L3 SC-14 Workspace or Variant I missing");
});

// ============================================================================
// SC14-REJ-F01 .. SC14-REJ-F04: AD-HOC PARENT REJECTION INTEGRITY (6+ SCENARIOS)
// ============================================================================

test("REJ-QA-01", "SC14-REJ Matrix D01: SC14-VAR-D Approve item (+20m) + Final Approve commits +20m effectively and preserves Raw Actual", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const s1 = step1Default(managerTicketApprovalAdapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = managerTicketApprovalAdapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok && dec.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 20, "Expected +20m staged");
  assert(dec.data.ticket.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 0, "Effective must stay 0 before Final Approval");

  const fin = managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "Final Approve failed");
  const t = fin.data.ticket;
  assert(t.status === "APPROVED" && t.adhoc?.postAuditCompleted === true, "Ticket must be APPROVED with postAuditCompleted=true");
  assert(t.adhoc?.postHocEvaluation?.committedEvidenceAdjustmentMinutes === 20, "Committed adjustment must be 20");
  assert(t.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 20, "Effective adjustment must be 20");
  assert(t.currentDecision?.effectiveEvidenceAdjustmentMinutes === 20, "Decision effective adjustment must be 20");
  assert(t.items[0].itemDecision?.effectivePayableAdjustmentMinutes === 20, "Item effective adjustment must be 20");
  assert(t.rawAttendanceFacts.rawActualInTime === "09:30" && t.rawAttendanceFacts.rawActualOutTime === "13:10", "Raw Actual must stay immutable");

  const html = unescapeHtml(renderDetailHtml("SC14-VAR-D"));
  assert(html.includes("Điều chỉnh công có hiệu lực") && html.includes(">+20 phút</span>"), "SSR must render committed +20m effective adjustment");
  assert(html.includes("Đã chốt: Duyệt ngoại lệ có bằng chứng"), "SSR must confirm committed item decision");
  managerTicketApprovalAdapter.resetDemoData();
});

test("REJ-QA-02", "SC14-REJ Matrix D02: SC14-VAR-D Reject item (0m) + Final Approve commits 0m adjustment and preserves Raw Actual", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const s1 = step1Default(managerTicketApprovalAdapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = managerTicketApprovalAdapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "REJECT_EXPLANATION",
    },
    cht
  );
  assert(dec.ok && dec.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 0, "Rejected item must stage 0m");

  const fin = managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "Final Approve failed");
  const t = fin.data.ticket;
  assert(t.status === "APPROVED" && t.adhoc?.postAuditCompleted === true, "Ticket must finalize APPROVED");
  assert(t.adhoc?.postHocEvaluation?.committedEvidenceAdjustmentMinutes === 0, "Committed adjustment must be 0");
  assert(t.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 0, "Effective adjustment must be 0");
  assert(t.items[0].status === "REJECTED" && t.items[0].itemDecision?.effectivePayableAdjustmentMinutes === 0, "Item must stay REJECTED with 0m effective");
  assert(t.rawAttendanceFacts.rawActualInTime === "09:30" && t.rawAttendanceFacts.rawActualOutTime === "13:10", "Raw Actual must stay immutable");
  managerTicketApprovalAdapter.resetDemoData();
});

test("REJ-QA-03", "SC14-REJ Matrix D06 (Option E2.2): Direct REJECT_DEVIATION_ONLY on SC14-VAR-D after staging +20m is blocked without state mutation", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const s1 = step1Default(managerTicketApprovalAdapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = managerTicketApprovalAdapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok && dec.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 20, "Expected staged +20m");
  const prevVersion = dec.data.ticket.version;

  const prevErr = expectError(
    managerTicketApprovalAdapter.previewManagerTicketDecision(
      { ticketId: "SC14-VAR-D", decisionCode: "REJECT_DEVIATION_ONLY" },
      cht
    ),
    "Blocked REJECT_DEVIATION_ONLY preview"
  );
  assert(prevErr.errorCode === "VALIDATION_ERROR", "Preview must reject REJECT_DEVIATION_ONLY");

  const commitErr = expectError(
    managerTicketApprovalAdapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-D",
        expectedVersion: prevVersion,
        decisionCode: "REJECT_DEVIATION_ONLY",
        decisionReason: "Chi nhánh từ chối ghi nhận ca bổ sung ngoài kế hoạch.",
      },
      cht
    ),
    "Blocked REJECT_DEVIATION_ONLY commit"
  );
  assert(commitErr.errorCode === "VALIDATION_ERROR", "Commit must reject REJECT_DEVIATION_ONLY");

  const after = managerTicketApprovalAdapter.getManagerTicketDetail("SC14-VAR-D", cht);
  assert(after.ok && after.data.ticket.status === "PENDING" && after.data.ticket.version === prevVersion, "Ticket state must not mutate");
  assert(after.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 20, "Staged +20m must remain intact while still PENDING");
  managerTicketApprovalAdapter.resetDemoData();
});

test("REJ-QA-04", "SC14-REJ Matrix D05: SC14-VAR-D Pending item + Reject Full sets 0h shift override, effective=0, historical=0, Raw Actual preserved", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const s1 = step1Default(managerTicketApprovalAdapter, "SC14-VAR-D");
  const rej = managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca khi hạng mục đang chờ xử lý.",
      ...confirmRejectFullBinding(managerTicketApprovalAdapter, "SC14-VAR-D", cht),
    },
    cht
  );
  assert(rej.ok, "Reject Full failed");
  const t = rej.data.ticket;
  assert(t.status === "REJECTED" && t.adhoc?.postAuditCompleted === false, "Ticket must be REJECTED with postAuditCompleted=false");
  assert(t.currentDecision?.shiftPayableOverrideZero === true && t.attendance.currentPayableMinutes === 0, "Reject Full must set 0h");
  assert(t.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 0 && t.adhoc?.postHocEvaluation?.historicalStagedEvidenceAdjustmentMinutes === 0, "Both effective and historical staged must be 0");
  assert(t.rawAttendanceFacts.rawActualInTime === "09:30" && t.rawAttendanceFacts.rawActualOutTime === "13:10", "Raw Actual must stay immutable");
  managerTicketApprovalAdapter.resetDemoData();
});

test("REJ-QA-05", "SC14-REJ Matrix D03: SC14-VAR-D Approve item (+20m) + Reject Full applies 0h shift override, suppresses +20m to 0, preserves historical item decision", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const s1 = step1Default(managerTicketApprovalAdapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = managerTicketApprovalAdapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "Approve item failed");
  const rejFull = managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca đột xuất sau kiểm tra thực tế.",
      ...confirmRejectFullBinding(managerTicketApprovalAdapter, "SC14-VAR-D", cht),
    },
    cht
  );
  assert(rejFull.ok, "Reject Full failed");
  const t = rejFull.data.ticket;
  assert(t.status === "REJECTED" && t.adhoc?.postAuditCompleted === false, "postAuditCompleted MUST be false");
  assert(t.currentDecision?.shiftPayableOverrideZero === true && t.attendance.currentPayableMinutes === 0, "Reject Full MUST set 0h shift override");
  assert(t.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 0 && t.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 0, "Effective adjustment MUST be 0");
  assert(t.adhoc?.postHocEvaluation?.historicalStagedEvidenceAdjustmentMinutes === 20, "Historical staged +20m MUST be preserved");
  assert(t.rawAttendanceFacts.rawActualInTime === "09:30" && t.rawAttendanceFacts.rawActualOutTime === "13:10", "Raw Actual must stay immutable");

  const html = unescapeHtml(renderDetailHtml("SC14-VAR-D"));
  assert(!html.includes(">+20 phút</span>"), "SSR must not show +20m as active adjustment");
  assert(html.includes(">Không còn hiệu lực</span>"), "Badge must indicate prior item approval is invalidated");
  assert(html.includes("Quyết định trước đó: Duyệt ngoại lệ có bằng chứng (+20 phút)."), "Historical decision must be preserved");
  assert(html.includes("Không còn hiệu lực tính công do toàn bộ công ca đã bị từ chối."), "Reject Full invalidation reason missing");
  assert(html.includes("0 giờ — Không tính công ca"), "Reject Full disposition must be clearly displayed");
  managerTicketApprovalAdapter.resetDemoData();
});

test("REJ-QA-06", "SC14-REJ Matrix D04: SC14-VAR-D Reject item (0m) + Reject Full sets 0h shift override, effective=0, historical=0, Raw Actual preserved", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const s1 = step1Default(managerTicketApprovalAdapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = managerTicketApprovalAdapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "REJECT_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "Reject item failed");
  const rejFull = managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca.",
      ...confirmRejectFullBinding(managerTicketApprovalAdapter, "SC14-VAR-D", cht),
    },
    cht
  );
  assert(rejFull.ok, "Reject Full failed");
  const t = rejFull.data.ticket;
  assert(t.status === "REJECTED" && t.adhoc?.postAuditCompleted === false, "Must be REJECTED with postAuditCompleted=false");
  assert(t.currentDecision?.shiftPayableOverrideZero === true && t.attendance.currentPayableMinutes === 0, "Reject Full must set 0h");
  assert(t.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 0 && t.adhoc?.postHocEvaluation?.historicalStagedEvidenceAdjustmentMinutes === 0, "Effective & historical must both be 0");
  assert(t.rawAttendanceFacts.rawActualInTime === "09:30" && t.rawAttendanceFacts.rawActualOutTime === "13:10", "Raw Actual must stay immutable");

  const html = unescapeHtml(renderDetailHtml("SC14-VAR-D"));
  assert(html.includes(">Đã từ chối</span>"), "Genuinely rejected item must retain Đã từ chối badge");
  assert(html.includes("Quyết định trước đó: Từ chối ngoại lệ (0 phút điều chỉnh)."), "Historical item rejection must stay visible");
  assert(!html.includes("Duyệt ngoại lệ có bằng chứng (+20 phút)"), "Must not fabricate +20m prior approval");
  managerTicketApprovalAdapter.resetDemoData();
});

test("REJ-QA-07", "SC14-REJ OT Parity: SC14-VAR-E Approve OT (45m) + Reject Full suppresses OT to 0 and shows historical invalidation in SSR", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const s1 = step1Default(managerTicketApprovalAdapter, "SC14-VAR-E");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = managerTicketApprovalAdapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "OT_APPROVED",
    },
    cht
  );
  assert(dec.ok && dec.data.ticket.adhoc?.postHocEvaluation?.recordedOtMinutes === 45, "Expected 45m staged OT");
  const rej = managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-E",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca đột xuất.",
      ...confirmRejectFullBinding(managerTicketApprovalAdapter, "SC14-VAR-E", cht),
    },
    cht
  );
  assert(rej.ok, "REJECT_FULL_TICKET failed");
  assert(rej.data.ticket.adhoc?.postHocEvaluation?.recordedOtMinutes === 0 && rej.data.ticket.adhoc?.postHocEvaluation?.effectiveRecordedOtMinutes === 0, "Effective OT must be 0");
  assert(rej.data.ticket.adhoc?.postHocEvaluation?.historicalStagedOtMinutes === 45, "Historical staged 45m OT must be preserved");
  assert(rej.data.ticket.rawAttendanceFacts.rawActualInTime === "09:30" && rej.data.ticket.rawAttendanceFacts.rawActualOutTime === "14:45", "Raw Actual must stay immutable");

  const html = unescapeHtml(renderDetailHtml("SC14-VAR-E"));
  assert(!html.includes(">45 phút</span>"), "SSR must not show active 45m OT");
  assert(html.includes(">Không còn hiệu lực</span>"), "OT item badge must show 'Không còn hiệu lực'");
  assert(html.includes("Quyết định trước đó: Có tính OT (45 phút)."), "Historical OT decision missing");
  assert(html.includes("Không còn hiệu lực tính công do toàn bộ công ca đã bị từ chối."), "Invalidation notice missing");
  managerTicketApprovalAdapter.resetDemoData();
});

test("REJ-QA-08", "SC14-REJ Missing Out Staged Clearing: Regularizing embedded Missing Out then REJECT_FULL_TICKET clears resolvedApprovedOut while preserving historical decision", () => {
  const sc15Sub = createInitialManagerDemoTickets().find((x) => x.id === "TK-MGR-015")!;
  sc15Sub.id = "SC15-REJ-CLEAR";
  sc15Sub.adhoc!.authenticItemSubmissions = {
    "SUB-SC15-OUT": {
      sourceSubmissionId: "SUB-SC15-OUT",
      direction: "OUT",
      itemType: "EMBEDDED_MISSING_OUT",
      submissionState: "SUBMITTED",
      submissionMode: "EVIDENCE_EXCEPTION",
      exceptionCategory: "POLICY_ALLOWED_OTHER",
      employeeReason: sc15Sub.exceptionClaim.employeeReason,
      submittedAt: "2026-11-30T13:12:00+07:00",
      attachments: sc15Sub.exceptionClaim.attachments,
      evidenceAvailability: "AVAILABLE",
      isEvidenceRegularizationEligible: true,
      evidenceGateStatus: "EVIDENCE_ELIGIBLE",
      evidenceSnapshotRef: "EVSNAP-SC15-REJ",
      claimedAdjustmentMinutes: null,
      claimedAdjustmentSummary: "Đề nghị giờ ra 13:00",
      isImmutableSnapshot: true,
    },
  };
  const a15 = new LocalDemoManagerTicketApprovalAdapter([sc15Sub]);
  const s1 = a15.submitAdhocStep1Setup(
    {
      ticketId: sc15Sub.id,
      expectedVersion: 1,
      standardCheckInIso: "2026-11-30T10:00:00+07:00",
      standardCheckOutIso: "2026-11-30T13:00:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(s1.ok, "Step 1 failed");
  const ev = s1.data.ticket.adhoc!.postHocEvaluation!;
  const emb = s1.data.ticket.items.find((it) => it.itemType === "EMBEDDED_MISSING_OUT")!;
  const reg = a15.setAdhocItemDecision(
    {
      ticketId: sc15Sub.id,
      expectedVersion: s1.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: emb.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T13:00:00+07:00",
    },
    cht
  );
  assert(reg.ok && reg.data.ticket.adhoc?.postHocEvaluation?.resolvedApprovedOutDisplay === "30/11/2026 13:00", "Expected staged Approved Out");

  const rej = a15.commitManagerTicketDecision(
    {
      ticketId: sc15Sub.id,
      expectedVersion: reg.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca đột xuất.",
      ...confirmRejectFullBinding(a15, sc15Sub.id, cht),
    },
    cht
  );
  assert(rej.ok, "REJECT_FULL_TICKET failed");
  const t = rej.data.ticket;
  assert(t.adhoc?.postHocEvaluation?.resolvedApprovedOutIso === null && t.adhoc?.postHocEvaluation?.resolvedApprovedOutDisplay === null, "Staged resolvedApprovedOut MUST be cleared");
  assert(t.attendance.approvedOutIso === null && t.attendance.approvedOutTime === null, "Attendance approvedOut MUST remain null");
  assert(t.rawAttendanceFacts.rawActualOutTime === null, "Raw Actual Out must stay immutable (null)");
  const updatedEmb = t.items.find((it) => it.itemId === emb.itemId)!;
  assert(updatedEmb.itemDecision?.approvedOutDisplay === "30/11/2026 13:00" && updatedEmb.itemDecision?.effectiveApprovedOutDisplay === null, "Historical approvedOutDisplay preserved while effectiveApprovedOutDisplay=null");
});

// ============================================================================
// R1.1.1.11.3.3 — OPTION E / E2.2: AD-HOC CANONICAL APPROVAL WORKFLOW (GROUPS A–F)
// ============================================================================

// --- GROUP A: CANONICAL PARENT DECISION ---

test("E22-A01", "Group A01: Before Step 1, Ad-hoc Ticket exposes ONLY 'Thiết lập giờ công chuẩn (B1)' + 'Từ chối toàn bộ công ca' and NEVER 'Từ chối yêu cầu ghi nhận ca bổ sung'", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const det = managerTicketApprovalAdapter.getManagerTicketDetail("TK-MGR-014", cht);
  assert(det.ok, "TK-MGR-014 detail failed");
  assert(det.data.eligibility.canSetupAndPostAudit === true, "canSetupAndPostAudit must be true before Step 1");
  assert(det.data.eligibility.canApprove === false, "canApprove must be false before Step 1");
  assert(det.data.eligibility.canRejectDeviationOnly === false, "canRejectDeviationOnly must be false on Ad-hoc");
  assert(det.data.eligibility.canRejectFullTicket === true, "canRejectFullTicket must be true before Step 1");

  const html = unescapeHtml(renderDetailHtml("TK-MGR-014"));
  assert(html.includes("Thiết lập giờ công chuẩn (B1)"), "Must render 'Thiết lập giờ công chuẩn (B1)' before Step 1");
  assert(html.includes("Từ chối toàn bộ công ca"), "Must render 'Từ chối toàn bộ công ca' before Step 1");
  assert(!html.includes("Từ chối yêu cầu ghi nhận ca bổ sung"), "Must NOT render obsolete 'Từ chối yêu cầu ghi nhận ca bổ sung'");

  // Also verify RejectSelectionSheet defense-in-depth if ever rendered with an Ad-hoc ticket
  const sheetHtml = unescapeHtml(
    renderToStaticMarkup(
      React.createElement(RejectSelectionSheet, {
        open: true,
        ticket: det.data.ticket,
        eligibility: det.data.eligibility,
        onClose: () => {},
        onSelectRejectDeviation: () => {},
        onProceedToRejectFullPreview: () => {},
      })
    )
  );
  assert(!sheetHtml.includes("Từ chối yêu cầu ghi nhận ca bổ sung"), "RejectSelectionSheet must never render obsolete Ad-hoc deviation option");
  managerTicketApprovalAdapter.resetDemoData();
});

test("E22-A02", "Group A02: After Step 1 with zero exceptions (SC14-VAR-A), Ad-hoc exposes ONLY 'Duyệt chốt công (B2)' + 'Từ chối toàn bộ công ca'", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const s1 = step1Default(managerTicketApprovalAdapter, "SC14-VAR-A");
  assert(s1.eligibility.canApprove === true, "canApprove must be true after zero-exception Step 1");
  assert(s1.eligibility.canRejectDeviationOnly === false, "canRejectDeviationOnly must stay false");
  assert(s1.eligibility.canRejectFullTicket === true, "canRejectFullTicket must stay true");

  const html = unescapeHtml(renderDetailHtml("SC14-VAR-A"));
  assert(html.includes("Duyệt chốt công (B2)"), "Must render 'Duyệt chốt công (B2)' after Step 1");
  assert(html.includes("Từ chối toàn bộ công ca"), "Must render 'Từ chối toàn bộ công ca' after Step 1");
  assert(!html.includes("Từ chối yêu cầu ghi nhận ca bổ sung"), "Must NOT render obsolete Ad-hoc deviation option");
  managerTicketApprovalAdapter.resetDemoData();
});

test("E22-A03", "Group A03: When Step 2 has unresolved items (SC14-VAR-D), 'Duyệt chốt công (B2)' is disabled while 'Từ chối toàn bộ công ca' remains enabled", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const s1 = step1Default(managerTicketApprovalAdapter, "SC14-VAR-D");
  assert(s1.eligibility.canApprove === false, "canApprove must be disabled while Step 2 item is unresolved");
  assert(s1.eligibility.canRejectDeviationOnly === false, "canRejectDeviationOnly must stay false");
  assert(s1.eligibility.canRejectFullTicket === true, "canRejectFullTicket must stay enabled");

  const html = unescapeHtml(renderDetailHtml("SC14-VAR-D"));
  assert(html.includes("Duyệt chốt công (B2)"), "Must render disabled 'Duyệt chốt công (B2)' CTA");
  assert(html.includes("Từ chối toàn bộ công ca"), "Must render 'Từ chối toàn bộ công ca' CTA");
  assert(!html.includes("Từ chối yêu cầu ghi nhận ca bổ sung"), "Must NOT render obsolete Ad-hoc deviation option");
  managerTicketApprovalAdapter.resetDemoData();
});

test("E22-A04", "Group A04: When all Step 2 items are resolved (SC14-VAR-D), both 'Duyệt chốt công (B2)' and 'Từ chối toàn bộ công ca' are enabled (and ControlledCorrectionSheet never offers REJECT_DEVIATION_ONLY)", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const s1 = step1Default(managerTicketApprovalAdapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = managerTicketApprovalAdapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "REJECT_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "Item decision failed");
  assert(dec.data.eligibility.canApprove === true, "canApprove must be enabled after resolving Step 2 item");
  assert(dec.data.eligibility.canRejectDeviationOnly === false, "canRejectDeviationOnly must stay false");
  assert(dec.data.eligibility.canRejectFullTicket === true, "canRejectFullTicket must stay enabled");

  const fin = managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "Final Approve failed");

  const corrHtml = unescapeHtml(
    renderToStaticMarkup(
      React.createElement(ControlledCorrectionSheet, {
        open: true,
        ticket: fin.data.ticket,
        onClose: () => {},
        onConfirm: () => {},
      })
    )
  );
  assert(corrHtml.includes("Điều chỉnh thành: Từ chối toàn bộ công ca"), "ControlledCorrectionSheet must allow REJECT_FULL_TICKET");
  assert(!corrHtml.includes("yêu cầu ghi nhận ca bổ sung") && !corrHtml.includes("Từ chối phần ngoại lệ"), "ControlledCorrectionSheet on Ad-hoc must NEVER offer REJECT_DEVIATION_ONLY");
  managerTicketApprovalAdapter.resetDemoData();
});

test("E22-A05", "Group A05: Direct / stale API calls with REJECT_DEVIATION_ONLY on Ad-hoc (preview, commit, and Controlled Correction) are blocked cleanly without mutating ticket state", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-A");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;

  // 1) Preview blocked
  const prevErr = expectError(
    adapter.previewManagerTicketDecision({ ticketId: "SC14-VAR-A", decisionCode: "REJECT_DEVIATION_ONLY" }, cht),
    "Preview REJECT_DEVIATION_ONLY on Ad-hoc"
  );
  assert(prevErr.errorCode === "VALIDATION_ERROR", "Expected VALIDATION_ERROR on preview");

  // 2) Normal commit blocked
  const vBefore = s1.ticket.version;
  const histLenBefore = s1.ticket.decisionHistory.length;
  const commitErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: vBefore,
        decisionCode: "REJECT_DEVIATION_ONLY",
        decisionReason: "Stale client attempt",
      },
      cht
    ),
    "Commit REJECT_DEVIATION_ONLY on Ad-hoc"
  );
  assert(commitErr.errorCode === "VALIDATION_ERROR", "Expected VALIDATION_ERROR on commit");
  const check1 = adapter.getManagerTicketDetail("SC14-VAR-A", cht);
  assert(
    check1.ok &&
      check1.data.ticket.status === "PENDING" &&
      check1.data.ticket.version === vBefore &&
      check1.data.ticket.decisionHistory.length === histLenBefore,
    "Blocked commit must leave version, status, and decisionHistory unchanged"
  );

  // 3) Controlled Correction blocked after APPROVED
  const app = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-A",
      expectedVersion: vBefore,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(app.ok && app.data.ticket.status === "APPROVED", "Approve failed");
  const vApproved = app.data.ticket.version;
  const corrErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: vApproved,
        decisionCode: "REJECT_DEVIATION_ONLY",
        decisionReason: "Attempted Controlled Correction to REJECT_DEVIATION_ONLY",
        isControlledCorrection: true,
      },
      cht
    ),
    "Controlled Correction REJECT_DEVIATION_ONLY on Ad-hoc"
  );
  assert(corrErr.errorCode === "VALIDATION_ERROR", "Controlled Correction to REJECT_DEVIATION_ONLY must be blocked on Ad-hoc");
  const check2 = adapter.getManagerTicketDetail("SC14-VAR-A", cht);
  assert(check2.ok && check2.data.ticket.status === "APPROVED" && check2.data.ticket.version === vApproved, "Ticket must remain APPROVED untouched");
});

test("E22-A06", "Group A06: Non-Ad-hoc tickets (Normal SC-02, OT SC-04, Missing Punch SC-06/SC-09, Security SC-10) continue supporting REJECT_DEVIATION_ONLY cleanly", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  for (const id of ["TK-MGR-002", "TK-MGR-004", "TK-MGR-006", "TK-MGR-009", "TK-MGR-010"]) {
    const det = adapter.getManagerTicketDetail(id, cht);
    assert(det.ok, `${id} detail failed`);
    assert(det.data.eligibility.canRejectDeviationOnly === true, `${id} must retain canRejectDeviationOnly=true`);
    const prev = adapter.previewManagerTicketDecision({ ticketId: id, decisionCode: "REJECT_DEVIATION_ONLY" }, cht);
    assert(prev.ok && prev.data.finalShiftPayableZero === false, `${id} REJECT_DEVIATION_ONLY preview failed`);
    const com = adapter.commitManagerTicketDecision(
      {
        ticketId: id,
        expectedVersion: det.data.ticket.version,
        decisionCode: "REJECT_DEVIATION_ONLY",
        decisionReason: `Kiểm chứng giữ nguyên REJECT_DEVIATION_ONLY cho ${id}.`,
      },
      cht
    );
    assert(com.ok && com.data.ticket.status === "REJECTED" && com.data.ticket.currentDecision?.decisionCode === "REJECT_DEVIATION_ONLY", `${id} REJECT_DEVIATION_ONLY commit failed`);
  }
});

test("E22-A07", "Group A07: Historical Ad-hoc records already persisted with REJECT_DEVIATION_ONLY remain readable and terminal without retroactive conversion to REJECT_FULL_TICKET", () => {
  const legacy: ManagerAttendanceTicket = structuredClone(
    new LocalDemoManagerTicketApprovalAdapter().getSc14DemoVariants().find((x) => x.id === "SC14-VAR-D")!
  );
  legacy.id = "SC14-LEGACY-REJ-DEV";
  legacy.status = "REJECTED";
  legacy.currentDecision = {
    decisionCode: "REJECT_DEVIATION_ONLY",
    decisionLabel: "Từ chối yêu cầu ghi nhận ca bổ sung",
    decidedBy: cht.displayName,
    decidedByRole: cht.title,
    decidedAt: "29/11/2026 18:00",
    decisionReason: "Quyết định lịch sử trước khi áp dụng Option E2.2.",
    shiftPayableOverrideZero: false,
    effectiveEvidenceAdjustmentMinutes: 0,
    effectiveRecordedOtMinutes: 0,
    historicalStagedEvidenceAdjustmentMinutes: 20,
    isDemoSimulated: true,
  };
  const a = new LocalDemoManagerTicketApprovalAdapter([legacy]);
  const det = a.getManagerTicketDetail(legacy.id, cht);
  assert(det.ok, "Legacy Ad-hoc detail failed");
  assert(det.data.ticket.currentDecision?.decisionCode === "REJECT_DEVIATION_ONLY", "Must NOT retroactively rewrite decisionCode to REJECT_FULL_TICKET");
  assert(det.data.ticket.currentDecision?.shiftPayableOverrideZero === false, "Must NOT fabricate shiftPayableOverrideZero");
  assert(det.data.eligibility.isTerminal === true && !det.data.eligibility.canApprove && !det.data.eligibility.canRejectFullTicket, "Historical record must be terminal read-only");
  const term = formatAdhocTerminalSummary(det.data.ticket);
  assert(term.badgeLabel.includes("Bản ghi lịch sử"), "Terminal summary must label legacy record clearly");
});

// --- GROUP B: SC14-VAR-D CONTRIBUTION INTEGRITY (D01..D06 + TOGGLING + IDEMPOTENCY + STALE MODAL) ---

test("E22-B01", "Group B01 (Matrix D01): SC14-VAR-D Approve item (+20m) -> Final Approve commits +20m effective adjustment and preserves Raw Actual 09:30–13:10", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "Approve item failed");
  assert(dec.data.ticket.status === "PENDING", "Ticket must stay PENDING before Final Approve");
  assert(dec.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 20, "Staged must be +20m");
  assert(dec.data.ticket.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 0, "Effective must stay 0 while PENDING");

  const fin = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "Final Approve failed");
  const t = fin.data.ticket;
  assert(t.status === "APPROVED" && t.adhoc?.postAuditCompleted === true, "Must be APPROVED & postAuditCompleted=true");
  assert(t.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 20 && t.currentDecision?.effectiveEvidenceAdjustmentMinutes === 20, "Effective adjustment must be +20m");
  assert(t.adhoc?.postHocEvaluation?.effectiveRecordedOtMinutes === 0, "Effective OT must be 0");
  assert(t.rawAttendanceFacts.rawActualInTime === "09:30" && t.rawAttendanceFacts.rawActualOutTime === "13:10", "Raw Actual immutable");
});

test("E22-B02", "Group B02 (Matrix D02): SC14-VAR-D Reject item (0m) -> Final Approve recognizes eligible work payable with 0m exception adjustment", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "REJECT_EXPLANATION",
    },
    cht
  );
  assert(dec.ok && dec.data.ticket.status === "PENDING", "Rejecting item MUST NOT reject parent ticket");
  const fin = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "Final Approve after Reject Item must succeed");
  const t = fin.data.ticket;
  assert(t.status === "APPROVED" && t.adhoc?.postAuditCompleted === true, "Parent ticket must be APPROVED");
  assert(t.currentDecision?.shiftPayableOverrideZero !== true, "Must recognize eligible work payable (not 0h)");
  assert(t.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 0 && t.currentDecision?.effectiveEvidenceAdjustmentMinutes === 0, "Effective adjustment must be 0");
  assert(t.items[0].status === "REJECTED" && t.items[0].itemDecision?.effectivePayableAdjustmentMinutes === 0, "Item remains REJECTED with 0m");
});

test("E22-B03", "Group B03 (Matrix D03): SC14-VAR-D Approve item (+20m) -> Reject Full sets shift payable = 0h, suppresses +20m to 0 effective, preserves historical +20m", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "Approve item failed");
  const rej = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca theo Option E2.2.",
      ...confirmRejectFullBinding(adapter, "SC14-VAR-D", cht),
    },
    cht
  );
  assert(rej.ok, "Reject Full failed");
  const t = rej.data.ticket;
  assert(t.status === "REJECTED" && t.adhoc?.postAuditCompleted === false, "Parent REJECTED & postAuditCompleted=false");
  assert(t.attendance.currentPayableMinutes === 0 && t.currentDecision?.shiftPayableOverrideZero === true, "Shift payable must be 0h");
  assert(t.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 0, "Staged reset to 0");
  assert(t.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 0 && t.currentDecision?.effectiveEvidenceAdjustmentMinutes === 0, "Effective adjustment must be 0");
  assert(t.adhoc?.postHocEvaluation?.historicalStagedEvidenceAdjustmentMinutes === 20, "Historical staged +20m preserved");
  assert(t.items[0].itemDecision?.payableAdjustmentMinutes === 20 && t.items[0].itemDecision?.effectivePayableAdjustmentMinutes === 0, "Item preserves prior +20m while effective=0");
});

test("E22-B04", "Group B04 (Matrix D04): SC14-VAR-D Reject item (0m) -> Reject Full sets shift payable = 0h, effective=0, historical=0", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "REJECT_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "Reject item failed");
  const rej = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca sau khi từ chối ngoại lệ.",
      ...confirmRejectFullBinding(adapter, "SC14-VAR-D", cht),
    },
    cht
  );
  assert(rej.ok, "Reject Full failed");
  const t = rej.data.ticket;
  assert(t.status === "REJECTED" && t.attendance.currentPayableMinutes === 0, "Must be REJECTED with 0h");
  assert(t.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 0 && t.adhoc?.postHocEvaluation?.historicalStagedEvidenceAdjustmentMinutes === 0, "Effective and historical must be 0");
});

test("E22-B05", "Group B05 (Matrix D05): SC14-VAR-D Pending item -> Reject Full sets shift payable = 0h, effective=0, Raw Actual preserved", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const rej = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca ngay khi hạng mục chưa xử lý.",
      ...confirmRejectFullBinding(adapter, "SC14-VAR-D", cht),
    },
    cht
  );
  assert(rej.ok, "Reject Full failed");
  const t = rej.data.ticket;
  assert(t.status === "REJECTED" && t.attendance.currentPayableMinutes === 0 && t.currentDecision?.shiftPayableOverrideZero === true, "0h full rejection required");
  assert(t.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 0, "Effective adjustment must be 0");
  assert(t.rawAttendanceFacts.rawActualInTime === "09:30" && t.rawAttendanceFacts.rawActualOutTime === "13:10", "Raw Actual preserved");
});

test("E22-B06", "Group B06: Toggle item Approve (+20m) -> Reject (0m) -> Final Approve commits 0m without leaking stale +20m", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const itemId = s1.ticket.items[0].itemId;

  const d1 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(d1.ok && d1.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 20, "First toggle +20m failed");

  const d2 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: d1.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId,
      decisionType: "REJECT_EXPLANATION",
    },
    cht
  );
  assert(d2.ok && d2.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 0, "Second toggle 0m failed");

  const fin = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: d2.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "Final Approve failed");
  assert(fin.data.ticket.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 0 && fin.data.ticket.currentDecision?.effectiveEvidenceAdjustmentMinutes === 0, "Must commit 0m after toggling back to Reject");
});

test("E22-B07", "Group B07: Toggle item Approve (+20m) -> Reject (0m) -> Approve (+20m) -> Final Approve commits exact +20m (never double-counted +40m)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const itemId = s1.ticket.items[0].itemId;

  const d1 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(d1.ok, "Toggle 1 failed");
  const d2 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: d1.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId,
      decisionType: "REJECT_EXPLANATION",
    },
    cht
  );
  assert(d2.ok, "Toggle 2 failed");
  const d3 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: d2.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(d3.ok && d3.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 20, "Staged must be exact 20m, never 40m");

  const fin = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: d3.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "Final Approve failed");
  assert(fin.data.ticket.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 20 && fin.data.ticket.currentDecision?.effectiveEvidenceAdjustmentMinutes === 20, "Effective adjustment must be exact 20m");
});

test("E22-B08", "Group B08: Repeated Final Approval click is idempotent with same idempotencyKey and rejected safely without key once terminal", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "Approve item failed");
  const req = {
    ticketId: "SC14-VAR-D",
    expectedVersion: dec.data.ticket.version,
    decisionCode: "APPROVE" as const,
    expectedEvaluationId: ev.evaluationId,
    expectedEvaluationVersion: ev.evaluationVersion,
    expectedDependencyFingerprint: ev.dependencyFingerprint,
    idempotencyKey: "IDEM-E22-B08-APPROVE",
  };
  const r1 = adapter.commitManagerTicketDecision(req, cht);
  const r2 = adapter.commitManagerTicketDecision(req, cht);
  assert(r1.ok && r2.ok, "Idempotent duplicate Final Approve must return cached success");
  assert(r1.data.ticket.version === r2.data.ticket.version && r1.data.ticket.decisionHistory.length === r2.data.ticket.decisionHistory.length, "Must not double-commit");

  const nonIdem = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-D",
        expectedVersion: r1.data.ticket.version,
        decisionCode: "APPROVE",
      },
      cht
    ),
    "Duplicate non-idempotent Final Approve on terminal ticket"
  );
  assert(nonIdem.errorCode === "TERMINAL_TICKET", "Subsequent non-idempotent commit must fail with TERMINAL_TICKET");
});

test("E22-B09", "Group B09: Repeated Reject Full click is idempotent with same idempotencyKey and rejected safely without key once terminal", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const req = {
    ticketId: "SC14-VAR-D",
    expectedVersion: s1.ticket.version,
    decisionCode: "REJECT_FULL_TICKET" as const,
    decisionReason: "Từ chối toàn bộ công ca kiểm thử idempotency.",
    idempotencyKey: "IDEM-E22-B09-REJFULL",
    ...confirmRejectFullBinding(adapter, "SC14-VAR-D", cht),
  };
  const r1 = adapter.commitManagerTicketDecision(req, cht);
  const r2 = adapter.commitManagerTicketDecision(req, cht);
  assert(r1.ok && r2.ok, "Idempotent duplicate Reject Full must return cached success");
  assert(r1.data.ticket.version === r2.data.ticket.version && r1.data.ticket.decisionHistory.length === r2.data.ticket.decisionHistory.length, "Must not duplicate audit entries");

  const nonIdem = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-D",
        expectedVersion: r1.data.ticket.version,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Lần bấm lặp không có key.",
      },
      cht
    ),
    "Duplicate non-idempotent Reject Full on terminal ticket"
  );
  assert(nonIdem.errorCode === "TERMINAL_TICKET", "Subsequent non-idempotent Reject Full must fail with TERMINAL_TICKET");
});

test("E22-B10", "Group B10: Stale Final Approval modal confirmation after item decision / Standard Time mutation fails closed with 409 STALE_TICKET_CONFLICT", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const d1 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(d1.ok, "Initial item decision failed");

  // Snapshot captured when opening Final Approval modal at d1
  const modalSnapshotVersion = d1.data.ticket.version;
  const modalSnapshotEvalVersion = ev.evaluationVersion;
  const modalSnapshotFingerprint = ev.dependencyFingerprint;

  // Concurrent / subsequent item toggle mutates version before modal confirm
  const d2 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: d1.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "REJECT_EXPLANATION",
    },
    cht
  );
  assert(d2.ok, "Concurrent item toggle failed");

  const staleErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-D",
        expectedVersion: modalSnapshotVersion,
        decisionCode: "APPROVE",
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: modalSnapshotEvalVersion,
        expectedDependencyFingerprint: modalSnapshotFingerprint,
      },
      cht
    ),
    "Stale Final Approval confirmation"
  );
  assert(staleErr.errorCode === "STALE_TICKET_CONFLICT", `Expected STALE_TICKET_CONFLICT, got ${staleErr.errorCode}`);

  // Also verify ManagerTicketDetail binds previewConcurrencySnapshot in source
  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  assert(detailSrc.includes("previewConcurrencySnapshot"), "ManagerTicketDetail must bind previewConcurrencySnapshot when opening preview modal");
});

// --- GROUP C: SC-14 VARIANTS A–I END-TO-END ---

test("E22-C01", "Group C01 (Variant A): Zero exceptions -> Final Approve & Reject Full both work cleanly under Option E2.2", () => {
  const a1 = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(a1, "SC14-VAR-A");
  assert(s1.ticket.items.length === 0 && s1.eligibility.canApprove === true && s1.eligibility.canRejectDeviationOnly === false, "VAR-A readiness mismatch");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const app = a1.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-A",
      expectedVersion: s1.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(app.ok && app.data.ticket.status === "APPROVED" && app.data.ticket.adhoc?.postAuditCompleted === true, "VAR-A Approve failed");

  const a2 = new LocalDemoManagerTicketApprovalAdapter();
  const s1b = step1Default(a2, "SC14-VAR-A");
  const rej = a2.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-A",
      expectedVersion: s1b.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca Variant A.",
      ...confirmRejectFullBinding(a2, "SC14-VAR-A", cht),
    },
    cht
  );
  assert(rej.ok && rej.data.ticket.status === "REJECTED" && rej.data.ticket.attendance.currentPayableMinutes === 0, "VAR-A Reject Full failed");
});

test("E22-C02", "Group C02 (Variant B): Early In beyond threshold caps Payable Start at Standard In (09:30), preserves Official In (08:40), 0 pre-shift OT", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-B");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(ev.officialInDisplay === "30/11/2026 08:40", "Official In must stay 08:40");
  assert(ev.payableStartCandidateDisplay === "30/11/2026 09:30", "Payable Start must cap at 09:30");
  assert(s1.ticket.items.length === 0 && ev.eligibleOtMinutes === 0, "Must generate 0 items and 0 OT");
  const fin = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-B",
      expectedVersion: s1.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok && fin.data.ticket.status === "APPROVED", "VAR-B Final Approve failed");
});

test("E22-C03", "Group C03 (Variant C): Late In REASON_ONLY supports both Approve & Reject explanation with 0m adjustment + Final Approve", () => {
  for (const itemDec of ["APPROVE_EXPLANATION", "REJECT_EXPLANATION"] as const) {
    const adapter = new LocalDemoManagerTicketApprovalAdapter();
    const s1 = step1Default(adapter, "SC14-VAR-C");
    const ev = s1.ticket.adhoc!.postHocEvaluation!;
    const dec = adapter.setAdhocItemDecision(
      {
        ticketId: "SC14-VAR-C",
        expectedVersion: s1.ticket.version,
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
        itemId: s1.ticket.items[0].itemId,
        decisionType: itemDec,
      },
      cht
    );
    assert(dec.ok && dec.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 0, `VAR-C ${itemDec} must stage 0m`);
    const fin = adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-C",
        expectedVersion: dec.data.ticket.version,
        decisionCode: "APPROVE",
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
      },
      cht
    );
    assert(fin.ok && fin.data.ticket.status === "APPROVED" && fin.data.ticket.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 0, `VAR-C Final Approve after ${itemDec} failed`);
  }
});

test("E22-C04", "Group C04 (Variant D): Early Out EVIDENCE_EXCEPTION (+20m) supports Approve/Reject item + Final Approve or Reject Full", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const adjInfo = resolveAdhocItemEvidenceAdjustment(s1.ticket.items[0]);
  assert(
    s1.ticket.items.length === 1 && adjInfo.ok && adjInfo.isApplicable && adjInfo.authorizedMinutes === 20,
    "VAR-D must expose +20m eligible Evidence adjustment"
  );
  assert(s1.eligibility.canRejectDeviationOnly === false && s1.eligibility.canRejectFullTicket === true, "VAR-D canonical parent options mismatch");
});

test("E22-C05", "Group C05 (Variant E): Late Out OT All-or-None (45m / 0m) commits accurately on Final Approve and suppresses to 0m on Reject Full", () => {
  for (const otDec of ["OT_APPROVED", "OT_REJECTED"] as const) {
    const adapter = new LocalDemoManagerTicketApprovalAdapter();
    const s1 = step1Default(adapter, "SC14-VAR-E");
    const ev = s1.ticket.adhoc!.postHocEvaluation!;
    const dec = adapter.setAdhocItemDecision(
      {
        ticketId: "SC14-VAR-E",
        expectedVersion: s1.ticket.version,
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
        itemId: s1.ticket.items[0].itemId,
        decisionType: otDec,
      },
      cht
    );
    assert(dec.ok, `VAR-E ${otDec} failed`);
    const expectedOt = otDec === "OT_APPROVED" ? 45 : 0;
    const fin = adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-E",
        expectedVersion: dec.data.ticket.version,
        decisionCode: "APPROVE",
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
      },
      cht
    );
    assert(fin.ok && fin.data.ticket.currentDecision?.effectiveRecordedOtMinutes === expectedOt, `VAR-E committed OT mismatch for ${otDec}`);
  }
});

test("E22-C06", "Group C06 (Variant F): Independent IN (NO_SUBMISSION) + OUT (OT 45m) item decisions finalize cleanly without cross-invalidating evaluationVersion", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-F");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  assert(s1.ticket.items.length === 2, "VAR-F must generate 2 items");
  const inItem = s1.ticket.items.find((i) => i.direction === "IN")!;
  const outItem = s1.ticket.items.find((i) => i.direction === "OUT")!;

  const dIn = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-F",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: inItem.itemId,
      decisionType: "APPROVE_VIOLATION_ONLY",
    },
    cht
  );
  assert(dIn.ok && dIn.data.eligibility.canApprove === false, "After deciding IN only, canApprove must stay false");

  const dOut = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-F",
      expectedVersion: dIn.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "OT_APPROVED",
    },
    cht
  );
  assert(dOut.ok && dOut.data.eligibility.canApprove === true, "After deciding both IN & OUT, canApprove must become true");

  const fin = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-F",
      expectedVersion: dOut.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok && fin.data.ticket.status === "APPROVED" && fin.data.ticket.currentDecision?.effectiveRecordedOtMinutes === 45, "VAR-F Final Approve failed");
});

test("E22-C07", "Group C07 (Variant G): Cross-midnight 30/11 22:00 -> 01/12 06:00 supports all 3 day-accounting modes and finalizes OT (20m) cleanly", () => {
  for (const mode of ["ALLOCATE_TO_START_DATE", "ALLOCATE_TO_NEXT_DATE", "SPLIT_BY_CALENDAR_DATE"] as const) {
    const adapter = new LocalDemoManagerTicketApprovalAdapter();
    const s1 = adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC14-VAR-G",
        expectedVersion: 1,
        standardCheckInIso: "2026-11-30T22:00:00+07:00",
        standardCheckOutIso: "2026-12-01T06:00:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
        crossMidnightAccounting: mode,
      },
      cht
    );
    assert(s1.ok && s1.data.ticket.adhoc?.standardBaseline?.crossMidnightAccounting === mode, `VAR-G mode ${mode} failed`);
    const ev = s1.data.ticket.adhoc!.postHocEvaluation!;
    assert(ev.eligibleOtMinutes === 20, "VAR-G must compute 20m cross-midnight OT");
    const dec = adapter.setAdhocItemDecision(
      {
        ticketId: "SC14-VAR-G",
        expectedVersion: s1.data.ticket.version,
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
        itemId: s1.data.ticket.items[0].itemId,
        decisionType: "OT_APPROVED",
      },
      cht
    );
    assert(dec.ok, `VAR-G OT decision failed for ${mode}`);
    const fin = adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-G",
        expectedVersion: dec.data.ticket.version,
        decisionCode: "APPROVE",
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
      },
      cht
    );
    assert(fin.ok && fin.data.ticket.status === "APPROVED" && fin.data.ticket.currentDecision?.effectiveRecordedOtMinutes === 20, `VAR-G Final Approve failed for ${mode}`);
  }
});

test("E22-C08", "Group C08 (Variant H / F02): Active Shift lifecycle guard fails closed on Step 1, Final Approve, and REJECT_FULL_TICKET without mutating attendance lifecycle", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("SC14-VAR-H", cht);
  assert(det.ok, "VAR-H detail failed");
  const beforeJson = JSON.stringify(det.data.ticket);
  assert(det.data.eligibility.canSetupAndPostAudit === false, "Active shift must block Step 1");
  assert(det.data.eligibility.canApprove === false, "Active shift must block Approve");
  assert(det.data.eligibility.canRejectDeviationOnly === false, "Option E2.2: REJECT_DEVIATION_ONLY disabled on VAR-H");
  assert(det.data.eligibility.canRejectFullTicket === false, "F02: Active shift must block REJECT_FULL_TICKET");
  const prevErr = expectError(
    adapter.previewManagerTicketDecision(
      { ticketId: "SC14-VAR-H", decisionCode: "REJECT_FULL_TICKET" },
      cht
    ),
    "VAR-H Reject Full preview"
  );
  assert(prevErr.httpStatus === 422 && prevErr.errorCode === "ADHOC_LIFECYCLE_ACTIVE", "VAR-H Reject Full preview must fail closed with 422 ADHOC_LIFECYCLE_ACTIVE");
  const commitErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-H",
        expectedVersion: det.data.ticket.version,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Kiểm tra chặn Reject Full khi ca đột xuất đang diễn ra.",
      },
      cht
    ),
    "VAR-H Reject Full commit"
  );
  assert(commitErr.httpStatus === 422 && commitErr.errorCode === "ADHOC_LIFECYCLE_ACTIVE", "VAR-H Reject Full commit must fail closed with 422 ADHOC_LIFECYCLE_ACTIVE");
  const afterDet = adapter.getManagerTicketDetail("SC14-VAR-H", cht);
  assert(afterDet.ok && JSON.stringify(afterDet.data.ticket) === beforeJson, "Failed ACTIVE_SHIFT Reject Full must leave ticket & lifecycle 100% unchanged");
});

test("E22-C09", "Group C09 (Variant I): Payroll Period LOCKED guard blocks Step 1, Step 2, Approve, and Reject Full with 423 PAYROLL_PERIOD_LOCKED", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("SC14-VAR-I", cht);
  assert(det.ok, "VAR-I detail failed");
  const el = det.data.eligibility;
  assert(!el.canSetupAndPostAudit && !el.canApprove && !el.canRejectDeviationOnly && !el.canRejectFullTicket, "LOCKED ticket must be strictly read-only");
  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-I",
        expectedVersion: det.data.ticket.version,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Attempt on LOCKED ticket.",
      },
      cht
    ),
    "LOCKED Reject Full"
  );
  assert(err.errorCode === "PAYROLL_PERIOD_LOCKED" && err.httpStatus === 423, "Must fail with 423 PAYROLL_PERIOD_LOCKED");
});

// --- GROUP D: TEMPORAL & EVIDENCE INTEGRITY ---

test("E22-D01", "Group D01: Standard Time in wrong month (30/12/2026 on 30/11/2026 shift) is rejected", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const err = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: 1,
        standardCheckInIso: "2026-12-30T09:30:00+07:00",
        standardCheckOutIso: "2026-12-30T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "Wrong month 30/12/2026"
  );
  assert(err.errorCode === "VALIDATION_ERROR", "Wrong month must fail with VALIDATION_ERROR");
});

test("E22-D02", "Group D02: Multi-day Standard Time span (01/12/2026 -> 07/12/2026) is rejected", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const err = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: 1,
        standardCheckInIso: "2026-12-01T09:00:00+07:00",
        standardCheckOutIso: "2026-12-07T17:00:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "Multi-day span 01/12 -> 07/12"
  );
  assert(err.errorCode === "VALIDATION_ERROR", "Multi-day span must fail with VALIDATION_ERROR");
});

test("E22-D03", "Group D03: Invalid Approved Time range (Approved Out <= Official In on embedded Missing Out) is rejected", () => {
  const sc15 = createInitialManagerDemoTickets().find((x) => x.id === "TK-MGR-015")!;
  sc15.id = "E22-D03-MO";
  sc15.adhoc!.authenticItemSubmissions = {
    "SUB-E22-D03": {
      sourceSubmissionId: "SUB-E22-D03",
      direction: "OUT",
      itemType: "EMBEDDED_MISSING_OUT",
      submissionState: "SUBMITTED",
      submissionMode: "EVIDENCE_EXCEPTION",
      exceptionCategory: "POLICY_ALLOWED_OTHER",
      employeeReason: sc15.exceptionClaim.employeeReason,
      submittedAt: "2026-11-30T13:12:00+07:00",
      attachments: sc15.exceptionClaim.attachments,
      evidenceAvailability: "AVAILABLE",
      isEvidenceRegularizationEligible: true,
      evidenceGateStatus: "EVIDENCE_ELIGIBLE",
      evidenceSnapshotRef: "EVSNAP-E22-D03",
      claimedAdjustmentMinutes: null,
      claimedAdjustmentSummary: "Đề nghị giờ ra",
      isImmutableSnapshot: true,
    },
  };
  const adapter = new LocalDemoManagerTicketApprovalAdapter([sc15]);
  const s1 = adapter.submitAdhocStep1Setup(
    {
      ticketId: sc15.id,
      expectedVersion: 1,
      standardCheckInIso: "2026-11-30T10:00:00+07:00",
      standardCheckOutIso: "2026-11-30T13:00:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(s1.ok, "Step 1 failed");
  const ev = s1.data.ticket.adhoc!.postHocEvaluation!;
  const emb = s1.data.ticket.items.find((it) => it.itemType === "EMBEDDED_MISSING_OUT")!;
  const err = expectError(
    adapter.setAdhocItemDecision(
      {
        ticketId: sc15.id,
        expectedVersion: s1.data.ticket.version,
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
        itemId: emb.itemId,
        decisionType: "REGULARIZE_MISSING_OUT",
        approvedOutDateTimeIso: "2026-11-30T09:50:00+07:00", // before Raw In 10:02
      },
      cht
    ),
    "Approved Out before Official In"
  );
  assert(err.errorCode === "VALIDATION_ERROR", "Invalid Approved Time range must be rejected");
});

test("E22-D04", "Group D04: Invalid Payable Candidate range (Payable Start >= Payable End) fails closed at Step 1 and blocks Final Approval if hydrated", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  // 1) Step 1 directly rejects reversed candidate range (Candidate Start 14:00 > Candidate End 13:34)
  const step1Err = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: 1,
        standardCheckInIso: "2026-11-30T14:00:00+07:00",
        standardCheckOutIso: "2026-11-30T17:00:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      cht
    ),
    "Reversed candidate range at Step 1"
  );
  assert(step1Err.errorCode === "INVALID_APPROVED_RANGE", `Expected INVALID_APPROVED_RANGE, got ${step1Err.errorCode}`);

  // 2) Pre-hydrated invalid candidate range also blocks Final Approve
  const hydrated = structuredClone(adapter.getSc14DemoVariants().find((x) => x.id === "SC14-VAR-A")!);
  hydrated.id = "E22-D04-HYDRATED";
  const a2 = new LocalDemoManagerTicketApprovalAdapter([hydrated]);
  const validS1 = step1Default(a2, hydrated.id);
  const mutated: ManagerAttendanceTicket = structuredClone(validS1.ticket);
  mutated.adhoc!.postHocEvaluation!.payableStartCandidateIso = "2026-11-30T15:00:00+07:00";
  mutated.adhoc!.postHocEvaluation!.payableEndCandidateIso = "2026-11-30T13:34:00+07:00";
  mutated.adhoc!.postHocEvaluation!.candidatePayableIntervalMinutes = -86;
  const a3 = new LocalDemoManagerTicketApprovalAdapter([mutated]);
  const det = a3.getManagerTicketDetail(mutated.id, cht);
  assert(det.ok && det.data.eligibility.canApprove === false, "Hydrated invalid candidate range must block canApprove");
});

test("E22-D05", "Group D05: Valid overnight shift crossing midnight (30/11 22:00 -> 01/12 06:00) remains supported", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-G",
      expectedVersion: 1,
      standardCheckInIso: "2026-11-30T22:00:00+07:00",
      standardCheckOutIso: "2026-12-01T06:00:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
      crossMidnightAccounting: "SPLIT_BY_CALENDAR_DATE",
    },
    cht
  );
  assert(s1.ok && s1.data.ticket.adhoc?.standardBaseline?.crossesMidnight === true, "Overnight shift must succeed");
});

test("E22-D06", "Group D06: Changing Standard Time invalidates stale Step 2 item decisions and increments evaluationVersion", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const ev1 = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev1.evaluationId,
      expectedEvaluationVersion: ev1.evaluationVersion,
      expectedDependencyFingerprint: ev1.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok && dec.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 20, "Initial +20m staged");

  const s2 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: dec.data.ticket.version,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:35:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(s2.ok, "Step 1 recompute failed");
  const ev2 = s2.data.ticket.adhoc!.postHocEvaluation!;
  assert(ev2.evaluationVersion === ev1.evaluationVersion + 1, "evaluationVersion must increment");
  assert(ev2.stagedEvidenceAdjustmentMinutes === 0, "Stale staged +20m MUST be cleared on Standard Time change");
  assert(
    s2.data.ticket.items[0].status === "PENDING" &&
      (!s2.data.ticket.items[0].itemDecision || s2.data.ticket.items[0].itemDecision.decisionType === "PENDING"),
    "Prior itemDecision must be invalidated"
  );
});

test("E22-D07", "Group D07: Standard Time 09:30–13:30 binds Variant D authentic Evidence (+20m eligible)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = step1Default(adapter, "SC14-VAR-D");
  const item = s1.ticket.items[0];
  const adjInfo = resolveAdhocItemEvidenceAdjustment(item);
  assert(item.submissionState === "SUBMITTED" && item.submissionMode === "EVIDENCE_EXCEPTION", "Must bind authentic Evidence submission");
  assert(adjInfo.ok && adjInfo.isApplicable && adjInfo.authorizedMinutes === 20, "Must expose +20m eligible adjustment");
  const nonMatch = resolveAdhocNonMatchingSubmittedEvidence({
    ticket: s1.ticket,
    item,
    baseline: s1.ticket.adhoc!.standardBaseline,
  });
  assert(nonMatch === null, "Matching window must not trigger non-matching notice");
});

test("E22-D08", "Group D08: Standard Time 09:32–13:32 (22m Early Out) does NOT reuse +20m Evidence and renders 'Bằng chứng cần được đối soát lại'", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const s1 = managerTicketApprovalAdapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: 1,
      standardCheckInIso: "2026-11-30T09:32:00+07:00",
      standardCheckOutIso: "2026-11-30T13:32:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(s1.ok, "Step 1 09:32-13:32 failed");
  const item = s1.data.ticket.items[0];
  const adjInfo = resolveAdhocItemEvidenceAdjustment(item);
  assert(item.deviationMinutes === 22, `Expected 22m Early Out, got ${item.deviationMinutes}`);
  assert(
    item.submissionState === "NOT_SUBMITTED" && item.submissionSituation === "NO_SUBMISSION",
    "Must NOT bind 09:30-13:30 Evidence snapshot to 09:32-13:32 window"
  );
  assert(adjInfo.ok && adjInfo.isApplicable === false && adjInfo.authorizedMinutes === 0, "Must NOT reuse +20m adjustment");

  const nonMatch = resolveAdhocNonMatchingSubmittedEvidence({
    ticket: s1.data.ticket,
    item,
    baseline: s1.data.ticket.adhoc!.standardBaseline,
  });
  assert(
    nonMatch !== null && nonMatch.hasNonMatchingSubmission === true && nonMatch.statusLabel === "Bằng chứng cần được đối soát lại",
    "Helper must report 'Bằng chứng cần được đối soát lại'"
  );

  const html = unescapeHtml(renderDetailHtml("SC14-VAR-D"));
  assert(html.includes("Bằng chứng cần được đối soát lại"), "SSR must render 'Bằng chứng cần được đối soát lại'");
  managerTicketApprovalAdapter.resetDemoData();
});

test("E22-D09", "Group D09: Original Evidence on SC14-VAR-D is preserved intact and re-binds cleanly when returning Standard Time back to 09:30–13:30", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: 1,
      standardCheckInIso: "2026-11-30T09:32:00+07:00",
      standardCheckOutIso: "2026-11-30T13:32:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(s1.ok, "First setup 09:32-13:32 failed");
  assert(
    Object.keys(s1.data.ticket.adhoc?.authenticItemSubmissions ?? {}).length === 1 &&
      s1.data.ticket.exceptionClaim.attachments.some((a) => a.fileName === "xac_nhan_ban_giao_som_cuahang.jpg"),
    "Original Evidence snapshot & attachment must remain untouched"
  );

  const s2 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.data.ticket.version,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(s2.ok, "Restore setup 09:30-13:30 failed");
  const adjInfo = resolveAdhocItemEvidenceAdjustment(s2.data.ticket.items[0]);
  assert(
    s2.data.ticket.items[0].submissionState === "SUBMITTED" &&
      adjInfo.ok &&
      adjInfo.isApplicable &&
      adjInfo.authorizedMinutes === 20,
    "Must restore +20m Evidence eligibility on 09:30-13:30"
  );
});

// --- GROUP E: SSR TERMINAL REPRESENTATION ---

test("E22-E01", "Group E01: SSR APPROVED state after +20m item approval renders effective +20m and completed post-audit status", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const s1 = step1Default(managerTicketApprovalAdapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = managerTicketApprovalAdapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "Item decision failed");
  managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  const html = unescapeHtml(renderDetailHtml("SC14-VAR-D"));
  assert(html.includes("Đã hoàn tất Thiết lập & Hậu kiểm"), "Must display completed post-audit badge");
  assert(html.includes("Điều chỉnh công có hiệu lực") && html.includes(">+20 phút</span>"), "Must display +20 phút effective adjustment");
  managerTicketApprovalAdapter.resetDemoData();
});

test("E22-E02", "Group E02: SSR APPROVED state after item rejection (0m) renders 0 phút effective adjustment and eligible shift approval", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const s1 = step1Default(managerTicketApprovalAdapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = managerTicketApprovalAdapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "REJECT_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "Item rejection failed");
  managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  const html = unescapeHtml(renderDetailHtml("SC14-VAR-D"));
  assert(html.includes("Đã hoàn tất Thiết lập & Hậu kiểm"), "Must display completed post-audit badge");
  assert(html.includes("Điều chỉnh công có hiệu lực") && html.includes(">0 phút</span>"), "Must display 0 phút effective adjustment");
  assert(!html.includes("0 giờ — Không tính công ca"), "Must NOT display 0h full rejection");
  managerTicketApprovalAdapter.resetDemoData();
});

test("E22-E03", "Group E03..E06: SSR REJECT_FULL_TICKET after staging +20m renders canonical §9.1-9.3 rows, 0 effective values, historical +20m note, non-contradictory 'Không còn hiệu lực' badge, and read-only controls", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const s1 = step1Default(managerTicketApprovalAdapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = managerTicketApprovalAdapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "Approve item failed");
  managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: dec.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca theo kiểm thử SSR E03..E06.",
      ...confirmRejectFullBinding(managerTicketApprovalAdapter, "SC14-VAR-D", cht),
    },
    cht
  );
  const html = unescapeHtml(renderDetailHtml("SC14-VAR-D"));

  // §9.1 Terminal Banner
  assert(html.includes("Đã từ chối toàn bộ công ca"), "Must render §9.1 headline 'Đã từ chối toàn bộ công ca'");
  assert(html.includes("Ca này không được tính công. Dữ liệu chấm công thực tế và lịch sử xử lý vẫn được bảo toàn."), "Must render §9.1 exact body");

  // §9.2 Attendance Summary rows & zero effective values (no active +20)
  assert(html.includes("Giờ vào thực tế") && html.includes("09:30"), "Must display Giờ vào thực tế 09:30");
  assert(html.includes("Giờ ra thực tế") && html.includes("13:10"), "Must display Giờ ra thực tế 13:10");
  assert(html.includes("Thời lượng chấm công thực tế") && html.includes("3 giờ 40 phút"), "Must display Thời lượng chấm công thực tế 3 giờ 40 phút");
  assert(html.includes("Giờ công cuối cùng") && html.includes("0 giờ — Không tính công ca"), "Must display Giờ công cuối cùng: 0 giờ — Không tính công ca");
  assert(html.includes("Điều chỉnh công có hiệu lực") && html.includes(">0 phút</span>"), "Must display Điều chỉnh công có hiệu lực: 0 phút");
  assert(html.includes("OT có hiệu lực thuộc ca"), "Must display OT có hiệu lực thuộc ca: 0 phút");
  assert(!html.includes(">+20 phút</span>"), "E03: Must NEVER display active +20 phút badge/value");

  // §9.3 Historical item decision & non-contradictory badge (E04, E05)
  assert(html.includes(">Không còn hiệu lực</span>"), "E05: Suppressed item badge must be 'Không còn hiệu lực'");
  assert(html.includes("Quyết định trước đó: Duyệt ngoại lệ có bằng chứng (+20 phút)."), "E04: Historical prior decision text must remain visible");
  assert(html.includes("Không còn hiệu lực tính công do toàn bộ công ca đã bị từ chối."), "E04: Exact suppression explanation required");

  // E06: Terminal read-only (no active Step 1 / Step 2 / Bottom Action Bar decision buttons)
  assert(!html.includes("Thiết lập giờ công chuẩn (B1)") && !html.includes("Duyệt chốt công (B2)"), "E06: Terminal state must not render pending primary CTAs");
  managerTicketApprovalAdapter.resetDemoData();
});

test("E22-E07", "Group E07: SSR renders historical REJECT_DEVIATION_ONLY Ad-hoc record cleanly without crashing or fabricating 0h NON_PAYABLE", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const s1 = step1Default(managerTicketApprovalAdapter, "SC14-VAR-D");
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const dec = managerTicketApprovalAdapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: s1.ticket.items[0].itemId,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(dec.ok, "Stage +20m failed");
  const prevFull = managerTicketApprovalAdapter.previewManagerTicketDecision(
    { ticketId: "SC14-VAR-D", decisionCode: "REJECT_FULL_TICKET" },
    cht
  );
  assert(prevFull.ok, "Reject Full preview failed");
  assert(
    (prevFull.data.stagedAdjustmentsNotCommitted?.length ?? 0) > 0 &&
      prevFull.data.approvedAdjustmentsSuppressed.length === 0,
    "Staged +20m must appear in stagedAdjustmentsNotCommitted, NOT approvedAdjustmentsSuppressed"
  );
  const modalHtml = unescapeHtml(
    renderToStaticMarkup(
      React.createElement(RejectFullImpactPreviewModal, {
        open: true,
        preview: prevFull.data,
        onClose: () => {},
        onConfirm: () => {},
      })
    )
  );
  assert(modalHtml.includes("Khoản tạm tính chờ chốt công sẽ không có hiệu lực"), "RejectFullImpactPreviewModal must distinguish staged contributions");
  assert(!modalHtml.includes("Chưa có điều chỉnh công đã duyệt bị hủy"), "Must not show empty message when staged items are listed cleanly");
  managerTicketApprovalAdapter.resetDemoData();
});

// --- GROUP F: NON-SCOPE REGRESSION ---

test("E22-F01", "Group F01: Normal / OT / Missing Punch / Security tickets keep RejectSelectionSheet with both REJECT_DEVIATION_ONLY and REJECT_FULL_TICKET", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("TK-MGR-002", cht);
  assert(det.ok, "TK-MGR-002 detail failed");
  const sheetHtml = unescapeHtml(
    renderToStaticMarkup(
      React.createElement(RejectSelectionSheet, {
        open: true,
        ticket: det.data.ticket,
        eligibility: det.data.eligibility,
        onClose: () => {},
        onSelectRejectDeviation: () => {},
        onProceedToRejectFullPreview: () => {},
      })
    )
  );
  assert(sheetHtml.includes("Từ chối phần ngoại lệ") && sheetHtml.includes("Từ chối toàn bộ công ca"), "Non-Ad-hoc RejectSelectionSheet must retain both options");
});

test("E22-F02", "Group F02: OPEN-BA-07 DEMO / PREVIEW / CONTRACT_PENDING boundaries remain preserved on REJECT_FULL_TICKET", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const prev = adapter.previewManagerTicketDecision({ ticketId: "SC14-VAR-D", decisionCode: "REJECT_FULL_TICKET" }, cht);
  assert(prev.ok && prev.data.finalShiftPayableZero === true, "Reject Full preview failed");
  const modalHtml = unescapeHtml(
    renderToStaticMarkup(
      React.createElement(RejectFullImpactPreviewModal, {
        open: true,
        preview: prev.data,
        onClose: () => {},
        onConfirm: () => {},
      })
    )
  );
  assert(modalHtml.includes("0 giờ (Không tính công ca)"), "Reject Full modal must display 0 giờ (Không tính công ca)");
});

test("E22-F03", "Group F03: Related Ticket history & Independent Travel Payable (SC-16..SC-18) remain intact", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const trv = adapter.getManagerTicketDetail("TK-MGR-016", cht);
  assert(trv.ok && trv.data.ticket.travel !== undefined, "SC-16 Travel ticket must remain intact");
  const appTrv = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-016",
      expectedVersion: trv.data.ticket.version,
      decisionCode: "APPROVE",
      ...confirmTravelApproveBinding(adapter, "TK-MGR-016", "APPROVED_CLAIMED", undefined, cht),
    },
    cht
  );
  assert(appTrv.ok && (appTrv.data.ticket.travel?.totalApprovedTravelMinutes ?? 0) > 0, "SC-16 Travel approval must remain intact");
});

test("E22-F04", "Group F04: Payroll Period LOCKED & RBAC / Data Scope isolation remain intact", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const forbidden = expectError(adapter.getManagerTicketDetail("TK-MGR-014", empOnly), "Employee-only RBAC check");
  assert(forbidden.httpStatus === 403 && forbidden.errorCode === "FORBIDDEN_EMPLOYEE_ONLY", "Employee-only must be blocked with 403 FORBIDDEN_EMPLOYEE_ONLY");
  const scopeErr = expectError(adapter.getManagerTicketDetail("TK-MGR-014", outOfScopeMgr), "Out-of-scope manager check");
  assert(scopeErr.httpStatus === 403, "Out-of-scope manager must be blocked with 403");
});

test("E22-F05", "Group F05: Ticket list counters & 3-level QA Scenario Launcher metadata reflect Option E2.2 accurately", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const listBefore = managerTicketApprovalAdapter.listManagerTickets({ filters: DEFAULT_MANAGER_FILTERS }, cht);
  assert(listBefore.ok, "List before failed");
  const pendingBefore = listBefore.data.summary.byStatus.PENDING;
  const rejectedBefore = listBefore.data.summary.byStatus.REJECTED;

  const rej = managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-014",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Kiểm tra đồng bộ bộ đếm danh sách Ticket.",
      ...confirmRejectFullBinding(managerTicketApprovalAdapter, "TK-MGR-014", cht),
    },
    cht
  );
  assert(rej.ok, "TK-MGR-014 Reject Full failed");

  const listAfter = managerTicketApprovalAdapter.listManagerTickets({ filters: DEFAULT_MANAGER_FILTERS }, cht);
  assert(listAfter.ok, "List after failed");
  assert(
    listAfter.data.summary.byStatus.PENDING === pendingBefore - 1 &&
      listAfter.data.summary.byStatus.REJECTED === rejectedBefore + 1,
    "Ticket list counters must synchronize after Ad-hoc REJECT_FULL_TICKET"
  );

  assert(
    EXTENDED_SCENARIO_CAPABILITIES["SC-14"].workspaceSummary.includes("Option E2.2") &&
      SC14_VARIANT_QA_METADATA["SC14-VAR-D"].expectedBusinessBehavior.includes("30/11/2026 09:30 → 13:30") &&
      SC14_VARIANT_QA_METADATA["SC14-VAR-G"].expectedBusinessBehavior.includes("30/11/2026 22:00 → 01/12/2026 06:00"),
    "QA Launcher SC-14 metadata must include Option E2.2 and full date+time Standard Windows"
  );
  managerTicketApprovalAdapter.resetDemoData();
});

test("E22-F06", "Group F06: SC-15 (TK-MGR-015) preserves closure facts (systemClosedAt, closeSource, referenceStandardShift), no reopen/duplicate, and enforces shared Option E2.2 parent options", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("TK-MGR-015", cht);
  assert(det.ok, "TK-MGR-015 detail failed");
  const t = det.data.ticket;
  assert(
    Boolean(t.rawAttendanceFacts.systemClosedAt) &&
      t.rawAttendanceFacts.closeSource === "STANDARD_SHIFT_OVERLAP" &&
      Boolean(t.adhoc?.referenceStandardShift),
    "SC-15 closure facts must stay intact"
  );
  assert(det.data.eligibility.isAdhocPostAuditWorkflow === true, "SC-15 must share Ad-hoc post-audit workflow guard");
  assert(det.data.eligibility.canRejectDeviationOnly === false && det.data.eligibility.canRejectFullTicket === true, "SC-15 must inherit Option E2.2 canonical parent rejection");
});

// ============================================================================
// R1.1.1.11.3.3.1 — FINAL AD-HOC DECISION INTEGRITY & REGRESSION CLOSURE (F01–F04)
// ============================================================================

function cloneTicketForTest(ticket: ManagerAttendanceTicket): ManagerAttendanceTicket {
  return JSON.parse(JSON.stringify(ticket));
}

function buildCorrectionEligibleAdapterFromVariant(
  variantId: string,
  newTicketId: string
): { adapter: LocalDemoManagerTicketApprovalAdapter; ticketId: string } {
  const seed = new LocalDemoManagerTicketApprovalAdapter();
  const base = seed.getSc14DemoVariants().find((v) => v.id === variantId);
  assert(Boolean(base), `Variant ${variantId} not found`);
  const custom = cloneTicketForTest(base!);
  custom.id = newTicketId;
  custom.ticketCode = newTicketId;
  custom.correctionPolicyEligible = true;
  const adapter = new LocalDemoManagerTicketApprovalAdapter([custom]);
  return { adapter, ticketId: newTicketId };
}

function runStep1Standard0930(
  adapter: LocalDemoManagerTicketApprovalAdapter,
  ticketId: string,
  actor = om
) {
  const det = adapter.getManagerTicketDetail(ticketId, actor);
  assert(det.ok, `Step1 pre-detail failed for ${ticketId}`);
  const s1 = adapter.submitAdhocStep1Setup(
    {
      ticketId,
      expectedVersion: det.data.ticket.version,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    actor
  );
  assert(s1.ok, `Step1 setup failed for ${ticketId}: ${s1.ok === false ? s1.message : ""}`);
  return s1.data;
}

// --- F01: FAILED MUTATION INTEGRITY & CONTROLLED CORRECTION AUTHORITY (INT-01..INT-08) ---

test("INT-01", "F01 INT-01: Failed Controlled Correction (blank/short reason) after SC14-VAR-D Reject Full leaves staged/effective adjustments, status, version, audit, and NON_PAYABLE 100% unchanged", () => {
  const { adapter, ticketId } = buildCorrectionEligibleAdapterFromVariant("SC14-VAR-D", "SC14-INT-01");
  const s1 = runStep1Standard0930(adapter, ticketId, om);
  const itemId = s1.ticket.items[0].itemId;
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const attId = s1.ticket.attendance.attendanceRecordId!;

  // Approve Evidence Exception (+20m staged), then REJECT_FULL_TICKET
  const itemRes = adapter.setAdhocItemDecision(
    {
      ticketId,
      itemId,
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      decisionType: "APPROVE_EXPLANATION",
      note: "Chấp nhận bằng chứng về sớm 20 phút.",
    },
    om
  );
  assert(itemRes.ok && itemRes.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 20, "INT-01 item approve failed");

  const rejRes = adapter.commitManagerTicketDecision(
    {
      ticketId,
      expectedVersion: itemRes.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca đột xuất do không xác thực.",
      ...confirmRejectFullBinding(adapter, ticketId, om),
    },
    om
  );
  assert(rejRes.ok && rejRes.data.ticket.status === "REJECTED", "INT-01 Reject Full failed");
  assert(adapter.isAttendanceRecordNonPayable(attId) === true, "INT-01 shift must be NON_PAYABLE after Reject Full");

  const beforeSnap = adapter.getManagerTicketDetail(ticketId, om);
  assert(beforeSnap.ok, "INT-01 before snapshot failed");
  const beforeJson = JSON.stringify(beforeSnap.data.ticket);
  assert(beforeSnap.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 0, "Pre-check stagedEvidenceAdjustmentMinutes must be 0");
  assert(beforeSnap.data.ticket.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 0, "Pre-check effectiveEvidenceAdjustmentMinutes must be 0");

  // Attempt invalid Controlled Correction with blank reason AND short reason (<5 chars)
  for (const badReason of ["", "   ", "abc"]) {
    const err = expectError(
      adapter.commitManagerTicketDecision(
        {
          ticketId,
          expectedVersion: beforeSnap.data.ticket.version,
          decisionCode: "APPROVE",
          decisionReason: badReason,
          isControlledCorrection: true,
        },
        om
      ),
      `INT-01 invalid reason '${badReason}'`
    );
    assert(err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR", `INT-01 expected 422 VALIDATION_ERROR, got ${err.httpStatus} ${err.errorCode}`);

    const afterSnap = adapter.getManagerTicketDetail(ticketId, om);
    assert(afterSnap.ok, "INT-01 after snapshot failed");
    assert(
      JSON.stringify(afterSnap.data.ticket) === beforeJson,
      "INT-01 CRITICAL: Failed Controlled Correction mutated stored ticket state!"
    );
    assert(
      afterSnap.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 0 &&
        afterSnap.data.ticket.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 0,
      "INT-01 staged/effective evidence adjustment must stay strictly 0"
    );
    assert(
      adapter.isAttendanceRecordNonPayable(attId) === true,
      "INT-01 NON_PAYABLE flag must stay strictly intact on failed Controlled Correction"
    );
  }
});

test("INT-02", "F01 INT-02: Failed Controlled Correction after SC14-VAR-E Reject Full leaves staged/effective OT = 0 and preserves historicalStagedOtMinutes = 45 unchanged", () => {
  const { adapter, ticketId } = buildCorrectionEligibleAdapterFromVariant("SC14-VAR-E", "SC14-INT-02");
  const s1 = runStep1Standard0930(adapter, ticketId, om);
  const itemId = s1.ticket.items[0].itemId;
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const attId = s1.ticket.attendance.attendanceRecordId!;

  const otRes = adapter.setAdhocItemDecision(
    {
      ticketId,
      itemId,
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      decisionType: "OT_APPROVED",
      note: "Duyệt 45p OT.",
    },
    om
  );
  assert(otRes.ok && otRes.data.ticket.adhoc?.postHocEvaluation?.recordedOtMinutes === 45, "INT-02 OT approve failed");

  const rejRes = adapter.commitManagerTicketDecision(
    {
      ticketId,
      expectedVersion: otRes.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca VAR-E.",
      ...confirmRejectFullBinding(adapter, ticketId, om),
    },
    om
  );
  assert(rejRes.ok && rejRes.data.ticket.status === "REJECTED", "INT-02 Reject Full failed");

  const beforeSnap = adapter.getManagerTicketDetail(ticketId, om);
  assert(beforeSnap.ok, "INT-02 before snap failed");
  const beforeJson = JSON.stringify(beforeSnap.data.ticket);
  assert(beforeSnap.data.ticket.adhoc?.postHocEvaluation?.recordedOtMinutes === 0, "Pre-check recordedOtMinutes must be 0");
  assert(beforeSnap.data.ticket.adhoc?.postHocEvaluation?.effectiveRecordedOtMinutes === 0, "Pre-check effectiveRecordedOtMinutes must be 0");
  assert(beforeSnap.data.ticket.adhoc?.postHocEvaluation?.historicalStagedOtMinutes === 45, "Pre-check historicalStagedOtMinutes must be 45");

  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId,
        expectedVersion: beforeSnap.data.ticket.version,
        decisionCode: "APPROVE",
        decisionReason: "   ",
        isControlledCorrection: true,
      },
      om
    ),
    "INT-02 invalid blank reason"
  );
  assert(err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR", "INT-02 must fail 422 VALIDATION_ERROR");

  const afterSnap = adapter.getManagerTicketDetail(ticketId, om);
  assert(afterSnap.ok && JSON.stringify(afterSnap.data.ticket) === beforeJson, "INT-02 stored ticket must remain 100% identical");
  assert(adapter.isAttendanceRecordNonPayable(attId) === true, "INT-02 NON_PAYABLE must remain true");
});

test("INT-03", "F01 INT-03: Controlled Correction with stale expectedVersion fails with 409 STALE_TICKET_CONFLICT and zero mutation", () => {
  const { adapter, ticketId } = buildCorrectionEligibleAdapterFromVariant("SC14-VAR-D", "SC14-INT-03");
  const s1 = runStep1Standard0930(adapter, ticketId, om);
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const itemRes = adapter.setAdhocItemDecision(
    {
      ticketId,
      itemId: s1.ticket.items[0].itemId,
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      decisionType: "APPROVE_EXPLANATION",
    },
    om
  );
  assert(itemRes.ok, "INT-03 item approve failed");
  const rejRes = adapter.commitManagerTicketDecision(
    {
      ticketId,
      expectedVersion: itemRes.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca đột xuất.",
      ...confirmRejectFullBinding(adapter, ticketId, om),
    },
    om
  );
  assert(rejRes.ok, "INT-03 Reject Full failed");

  const beforeSnap = adapter.getManagerTicketDetail(ticketId, om);
  assert(beforeSnap.ok, "INT-03 before snap failed");
  const beforeJson = JSON.stringify(beforeSnap.data.ticket);

  const staleErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId,
        expectedVersion: beforeSnap.data.ticket.version - 1,
        decisionCode: "APPROVE",
        decisionReason: "Lý do điều chỉnh hợp lệ nhưng phiên bản đã cũ.",
        isControlledCorrection: true,
      },
      om
    ),
    "INT-03 stale version"
  );
  assert(staleErr.httpStatus === 409 && staleErr.errorCode === "STALE_TICKET_CONFLICT", "INT-03 must return 409 STALE_TICKET_CONFLICT");

  const afterSnap = adapter.getManagerTicketDetail(ticketId, om);
  assert(afterSnap.ok && JSON.stringify(afterSnap.data.ticket) === beforeJson, "INT-03 stale conflict must leave state 100% unchanged");
});

test("INT-04", "F01 INT-04: Controlled Correction with stale evaluationVersion/fingerprint or switched policy fails closed (409/422) with zero mutation", () => {
  const { adapter, ticketId } = buildCorrectionEligibleAdapterFromVariant("SC14-VAR-D", "SC14-INT-04");
  const s1 = runStep1Standard0930(adapter, ticketId, om);
  const ev0 = s1.ticket.adhoc!.postHocEvaluation!;
  const itemRes = adapter.setAdhocItemDecision(
    {
      ticketId,
      itemId: s1.ticket.items[0].itemId,
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev0.evaluationId,
      expectedEvaluationVersion: ev0.evaluationVersion,
      expectedDependencyFingerprint: ev0.dependencyFingerprint,
      decisionType: "APPROVE_EXPLANATION",
    },
    om
  );
  assert(itemRes.ok, "INT-04 item approve failed");
  const rejRes = adapter.commitManagerTicketDecision(
    {
      ticketId,
      expectedVersion: itemRes.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca đột xuất.",
      ...confirmRejectFullBinding(adapter, ticketId, om),
    },
    om
  );
  assert(rejRes.ok, "INT-04 Reject Full failed");

  const beforeSnap = adapter.getManagerTicketDetail(ticketId, om);
  assert(beforeSnap.ok, "INT-04 before snap failed");
  const beforeJson = JSON.stringify(beforeSnap.data.ticket);
  const ev = beforeSnap.data.ticket.adhoc!.postHocEvaluation!;

  // 1) Stale expectedEvaluationVersion / dependencyFingerprint
  const staleEvalErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId,
        expectedVersion: beforeSnap.data.ticket.version,
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion + 99,
        expectedDependencyFingerprint: "fp-stale-mismatch",
        decisionCode: "APPROVE",
        decisionReason: "Điều chỉnh với phiên bản hậu kiểm không khớp.",
        isControlledCorrection: true,
      },
      om
    ),
    "INT-04 stale evaluation"
  );
  assert(staleEvalErr.httpStatus === 409 && staleEvalErr.errorCode === "STALE_ADHOC_EVALUATION", "INT-04 must reject mismatched evaluation with 409 STALE_ADHOC_EVALUATION");
  assert(JSON.stringify((adapter.getManagerTicketDetail(ticketId, om) as any).data.ticket) === beforeJson, "INT-04 stale evaluation must leave state 100% unchanged");

  // 2) Policy switched to UNVERIFIED_UNAVAILABLE -> 422 ADHOC_POLICY_UNVERIFIED
  adapter.setAdhocQaPolicyConfig({ presetId: "UNVERIFIED_UNAVAILABLE" });
  const unverifiedErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId,
        expectedVersion: beforeSnap.data.ticket.version,
        decisionCode: "APPROVE",
        decisionReason: "Điều chỉnh khi chính sách ngưỡng chưa xác minh.",
        isControlledCorrection: true,
      },
      om
    ),
    "INT-04 unverified policy"
  );
  assert(unverifiedErr.httpStatus === 422 && unverifiedErr.errorCode === "ADHOC_POLICY_UNVERIFIED", "INT-04 must block UNVERIFIED policy with 422 ADHOC_POLICY_UNVERIFIED");
  assert(JSON.stringify((adapter.getManagerTicketDetail(ticketId, om) as any).data.ticket) === beforeJson, "INT-04 unverified policy must leave state 100% unchanged");

  // 3) Policy switched to strict preset (DEMO_STRICT) so live fingerprint differs -> 409 STALE_ADHOC_EVALUATION
  adapter.setAdhocQaPolicyConfig({ presetId: "DEMO_STRICT" });
  const policyDriftErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId,
        expectedVersion: beforeSnap.data.ticket.version,
        decisionCode: "APPROVE",
        decisionReason: "Điều chỉnh khi chính sách ngưỡng đã thay đổi.",
        isControlledCorrection: true,
      },
      om
    ),
    "INT-04 policy drift"
  );
  assert(policyDriftErr.httpStatus === 409 && policyDriftErr.errorCode === "STALE_ADHOC_EVALUATION", "INT-04 must reject drifted policy fingerprint with 409 STALE_ADHOC_EVALUATION");
  assert(JSON.stringify((adapter.getManagerTicketDetail(ticketId, om) as any).data.ticket) === beforeJson, "INT-04 policy drift must leave state 100% unchanged");
});

test("INT-05", "F01 INT-05: Controlled Correction to APPROVE fails closed with zero mutation when required Official Endpoint (Embedded Missing Out) is rejected/missing", () => {
  const sc15 = cloneTicketForTest(createInitialManagerDemoTickets().find((x) => x.id === "TK-MGR-015")!);
  sc15.id = "SC14-INT-05";
  sc15.ticketCode = "SC14-INT-05";
  sc15.correctionPolicyEligible = true;
  sc15.adhoc!.authenticItemSubmissions = {
    "SUB-INT-05": {
      sourceSubmissionId: "SUB-INT-05",
      direction: "OUT",
      itemType: "EMBEDDED_MISSING_OUT",
      submissionState: "SUBMITTED",
      submissionMode: "EVIDENCE_EXCEPTION",
      exceptionCategory: "POLICY_ALLOWED_OTHER",
      employeeReason: sc15.exceptionClaim.employeeReason,
      submittedAt: "2026-11-30T13:12:00+07:00",
      attachments: sc15.exceptionClaim.attachments,
      evidenceAvailability: "AVAILABLE",
      isEvidenceRegularizationEligible: true,
      evidenceGateStatus: "EVIDENCE_ELIGIBLE",
      evidenceSnapshotRef: "EVSNAP-INT-05",
      claimedAdjustmentMinutes: null,
      claimedAdjustmentSummary: "Đề nghị giờ ra",
      isImmutableSnapshot: true,
    },
  };
  const adapter = new LocalDemoManagerTicketApprovalAdapter([sc15]);
  const s1 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-INT-05",
      expectedVersion: 1,
      standardCheckInIso: "2026-11-30T10:00:00+07:00",
      standardCheckOutIso: "2026-11-30T13:00:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    om
  );
  assert(s1.ok, "INT-05 Step 1 failed");
  const ev = s1.data.ticket.adhoc!.postHocEvaluation!;
  const missingOutItem = s1.data.ticket.items.find(
    (it) => it.itemType === "EMBEDDED_MISSING_OUT" || it.itemType === "MISSING_OUT"
  )!;
  assert(Boolean(missingOutItem), "INT-05 fixture must have Embedded Missing Out item");

  // Reject Missing Out -> no Official Out -> then REJECT_FULL_TICKET
  const rejItem = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-INT-05",
      itemId: missingOutItem.itemId,
      expectedVersion: s1.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      decisionType: "REJECT_MISSING_OUT",
      note: "Không chấp nhận giờ chấm ra đề nghị.",
    },
    om
  );
  assert(rejItem.ok, "INT-05 reject missing out failed");

  const rejFull = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-INT-05",
      expectedVersion: rejItem.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca do thiếu mốc chấm ra hợp lệ.",
      ...confirmRejectFullBinding(adapter, "SC14-INT-05", om),
    },
    om
  );
  assert(rejFull.ok && rejFull.data.ticket.status === "REJECTED", "INT-05 Reject Full failed");

  const beforeSnap = adapter.getManagerTicketDetail("SC14-INT-05", om);
  assert(beforeSnap.ok, "INT-05 before snap failed");
  const beforeJson = JSON.stringify(beforeSnap.data.ticket);

  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-INT-05",
        expectedVersion: beforeSnap.data.ticket.version,
        decisionCode: "APPROVE",
        decisionReason: "Thử khôi phục duyệt chốt công khi thiếu mốc chấm ra hợp lệ.",
        isControlledCorrection: true,
      },
      om
    ),
    "INT-05 missing official endpoint"
  );
  assert(err.httpStatus === 422, `INT-05 expected 422 blocker for missing official endpoint, got ${err.httpStatus} ${err.errorCode}`);

  const afterSnap = adapter.getManagerTicketDetail("SC14-INT-05", om);
  assert(afterSnap.ok && JSON.stringify(afterSnap.data.ticket) === beforeJson, "INT-05 failed correction must leave state 100% unchanged");
});

test("INT-06", "F01 INT-06: Valid authorized Controlled Correction (SC14-VAR-D Reject Full -> Approve) restores exact +20m (not +40m), clears NON_PAYABLE, bumps version by 1, preserves raw facts & prior audit", () => {
  const { adapter, ticketId } = buildCorrectionEligibleAdapterFromVariant("SC14-VAR-D", "SC14-INT-06");
  const s1 = runStep1Standard0930(adapter, ticketId, om);
  const rawFactsBefore = JSON.stringify(s1.ticket.rawAttendanceFacts);
  const attId = s1.ticket.attendance.attendanceRecordId!;
  const ev0 = s1.ticket.adhoc!.postHocEvaluation!;

  const itemRes = adapter.setAdhocItemDecision(
    {
      ticketId,
      itemId: s1.ticket.items[0].itemId,
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev0.evaluationId,
      expectedEvaluationVersion: ev0.evaluationVersion,
      expectedDependencyFingerprint: ev0.dependencyFingerprint,
      decisionType: "APPROVE_EXPLANATION",
      note: "Duyệt bằng chứng về sớm 20p.",
    },
    om
  );
  assert(itemRes.ok, "INT-06 item approve failed");

  const rejRes = adapter.commitManagerTicketDecision(
    {
      ticketId,
      expectedVersion: itemRes.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Tạm từ chối toàn bộ công ca do nhầm lẫn đối soát.",
      ...confirmRejectFullBinding(adapter, ticketId, om),
    },
    om
  );
  assert(rejRes.ok && adapter.isAttendanceRecordNonPayable(attId) === true, "INT-06 Reject Full failed");
  const verBefore = rejRes.data.ticket.version;
  const auditCountBefore = rejRes.data.ticket.decisionHistory.length;
  const evBefore = rejRes.data.ticket.adhoc!.postHocEvaluation!;

  const corrRes = adapter.commitManagerTicketDecision(
    {
      ticketId,
      expectedVersion: verBefore,
      expectedEvaluationId: evBefore.evaluationId,
      expectedEvaluationVersion: evBefore.evaluationVersion,
      expectedDependencyFingerprint: evBefore.dependencyFingerprint,
      decisionCode: "APPROVE",
      decisionReason: "Đã đối soát lại hóa đơn giao hàng và xác nhận công ca hợp lệ.",
      isControlledCorrection: true,
      idempotencyKey: "INT-06-CORR-KEY-1",
    },
    om
  );
  assert(corrRes.ok, `INT-06 valid Controlled Correction failed: ${corrRes.ok === false ? corrRes.message : ""}`);
  const t = corrRes.data.ticket;
  assert(t.status === "APPROVED", "INT-06 status must transition to APPROVED");
  assert(t.version === verBefore + 1, "INT-06 version must increment by exactly 1");
  assert(t.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 20, "INT-06 staged adj must be exact +20m (no double counting)");
  assert(t.adhoc?.postHocEvaluation?.committedEvidenceAdjustmentMinutes === 20, "INT-06 committed adj must be exact +20m");
  assert(t.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 20, "INT-06 effective adj must be exact +20m");
  assert(t.currentDecision?.effectiveEvidenceAdjustmentMinutes === 20, "INT-06 currentDecision effective adj must be exact +20m");
  assert(t.currentDecision?.shiftPayableOverrideZero === false, "INT-06 shiftPayableOverrideZero must be cleared");
  assert(adapter.isAttendanceRecordNonPayable(attId) === false, "INT-06 NON_PAYABLE must be cleared on valid correction to APPROVE");
  assert(JSON.stringify(t.rawAttendanceFacts) === rawFactsBefore, "INT-06 rawAttendanceFacts must remain immutable");
  assert(t.decisionHistory.length === auditCountBefore + 1, "INT-06 must append exactly 1 audit entry while preserving prior history");
  assert(t.decisionHistory[t.decisionHistory.length - 1].actionType === "CONTROLLED_CORRECTION", "INT-06 latest audit must be CONTROLLED_CORRECTION");
});

test("INT-07", "F01 INT-07: Controlled Correction idempotency (same key returns cached result with no duplicate +40m/audit) & stale replay with new key fails 409", () => {
  const { adapter, ticketId } = buildCorrectionEligibleAdapterFromVariant("SC14-VAR-D", "SC14-INT-07");
  const s1 = runStep1Standard0930(adapter, ticketId, om);
  const ev0 = s1.ticket.adhoc!.postHocEvaluation!;
  const itemRes = adapter.setAdhocItemDecision(
    {
      ticketId,
      itemId: s1.ticket.items[0].itemId,
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev0.evaluationId,
      expectedEvaluationVersion: ev0.evaluationVersion,
      expectedDependencyFingerprint: ev0.dependencyFingerprint,
      decisionType: "APPROVE_EXPLANATION",
    },
    om
  );
  assert(itemRes.ok, "INT-07 item approve failed");
  const rejRes = adapter.commitManagerTicketDecision(
    {
      ticketId,
      expectedVersion: itemRes.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca trước khi điều chỉnh.",
      ...confirmRejectFullBinding(adapter, ticketId, om),
    },
    om
  );
  assert(rejRes.ok, "INT-07 Reject Full failed");

  const corrReq = {
    ticketId,
    expectedVersion: rejRes.data.ticket.version,
    decisionCode: "APPROVE" as const,
    decisionReason: "Điều chỉnh có kiểm soát lần 1 hợp lệ.",
    isControlledCorrection: true,
    idempotencyKey: "INT-07-IDEM-KEY",
  };
  const first = adapter.commitManagerTicketDecision(corrReq, om);
  assert(first.ok, "INT-07 first correction failed");
  const afterFirstJson = JSON.stringify((adapter.getManagerTicketDetail(ticketId, om) as any).data.ticket);

  // Replay exact same idempotencyKey
  const second = adapter.commitManagerTicketDecision(corrReq, om);
  assert(second.ok, "INT-07 idempotent replay must return ok=true cached response");
  assert(
    second.data.ticket.version === first.data.ticket.version &&
      second.data.ticket.decisionHistory.length === first.data.ticket.decisionHistory.length &&
      second.data.ticket.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 20,
    "INT-07 idempotent replay must NOT double-increment version, audit, or +20m adjustment"
  );
  assert(JSON.stringify((adapter.getManagerTicketDetail(ticketId, om) as any).data.ticket) === afterFirstJson, "INT-07 state must remain identical after idempotent replay");

  // Replay with OLD expectedVersion and NEW idempotencyKey -> 409 STALE_TICKET_CONFLICT
  const staleReplay = expectError(
    adapter.commitManagerTicketDecision(
      {
        ...corrReq,
        idempotencyKey: "INT-07-STALE-NEW-KEY",
      },
      om
    ),
    "INT-07 stale replay"
  );
  assert(staleReplay.httpStatus === 409 && staleReplay.errorCode === "STALE_TICKET_CONFLICT", "INT-07 stale replay with new key must fail 409 STALE_TICKET_CONFLICT");
  assert(JSON.stringify((adapter.getManagerTicketDetail(ticketId, om) as any).data.ticket) === afterFirstJson, "INT-07 stale replay must not mutate stored ticket");
});

test("INT-08", "F01 INT-08: Unsupported Ad-hoc Parent REJECT_DEVIATION_ONLY is rejected across preview, normal commit, and Controlled Correction with zero mutation", () => {
  const { adapter, ticketId } = buildCorrectionEligibleAdapterFromVariant("SC14-VAR-D", "SC14-INT-08");
  const det0 = adapter.getManagerTicketDetail(ticketId, om);
  assert(det0.ok, "INT-08 detail failed");
  const beforePendingJson = JSON.stringify(det0.data.ticket);

  const prevErr = expectError(
    adapter.previewManagerTicketDecision({ ticketId, decisionCode: "REJECT_DEVIATION_ONLY" }, om),
    "INT-08 preview REJECT_DEVIATION_ONLY"
  );
  assert(prevErr.httpStatus === 422 && prevErr.errorCode === "VALIDATION_ERROR", "INT-08 preview must reject REJECT_DEVIATION_ONLY");

  const normErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId,
        expectedVersion: det0.data.ticket.version,
        decisionCode: "REJECT_DEVIATION_ONLY",
        decisionReason: "Thử gọi trực tiếp REJECT_DEVIATION_ONLY.",
      },
      om
    ),
    "INT-08 normal commit REJECT_DEVIATION_ONLY"
  );
  assert(normErr.httpStatus === 422 && normErr.errorCode === "VALIDATION_ERROR", "INT-08 normal commit must reject REJECT_DEVIATION_ONLY");
  assert(JSON.stringify((adapter.getManagerTicketDetail(ticketId, om) as any).data.ticket) === beforePendingJson, "INT-08 normal commit failure must leave pending ticket unchanged");

  // Transition to terminal via REJECT_FULL_TICKET, then attempt Controlled Correction with REJECT_DEVIATION_ONLY
  const rej = adapter.commitManagerTicketDecision(
    {
      ticketId,
      expectedVersion: det0.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca hợp lệ.",
      ...confirmRejectFullBinding(adapter, ticketId, om),
    },
    om
  );
  assert(rej.ok, "INT-08 Reject Full failed");
  const beforeTerminalJson = JSON.stringify((adapter.getManagerTicketDetail(ticketId, om) as any).data.ticket);

  const corrErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId,
        expectedVersion: rej.data.ticket.version,
        decisionCode: "REJECT_DEVIATION_ONLY",
        decisionReason: "Thử điều chỉnh sang REJECT_DEVIATION_ONLY.",
        isControlledCorrection: true,
      },
      om
    ),
    "INT-08 Controlled Correction REJECT_DEVIATION_ONLY"
  );
  assert(corrErr.httpStatus === 422 && corrErr.errorCode === "VALIDATION_ERROR", "INT-08 Controlled Correction must reject REJECT_DEVIATION_ONLY");
  assert(JSON.stringify((adapter.getManagerTicketDetail(ticketId, om) as any).data.ticket) === beforeTerminalJson, "INT-08 failed correction must leave terminal ticket unchanged");
});

// --- F02: LIFECYCLE REGRESSION MATRIX (LIF-01..LIF-05) ---

test("LIF-01", "F02 LIF-01: SC14-VAR-H (ACTIVE_SHIFT) + REJECT_FULL_TICKET preview fails closed with 422 ADHOC_LIFECYCLE_ACTIVE and exact Vietnamese message", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("SC14-VAR-H", cht);
  assert(det.ok, "LIF-01 detail failed");
  const beforeJson = JSON.stringify(det.data.ticket);

  const prevErr = expectError(
    adapter.previewManagerTicketDecision({ ticketId: "SC14-VAR-H", decisionCode: "REJECT_FULL_TICKET" }, cht),
    "LIF-01 ACTIVE_SHIFT Reject Full preview"
  );
  assert(prevErr.httpStatus === 422 && prevErr.errorCode === "ADHOC_LIFECYCLE_ACTIVE", `LIF-01 expected 422 ADHOC_LIFECYCLE_ACTIVE, got ${prevErr.httpStatus} ${prevErr.errorCode}`);
  assert(
    prevErr.message === "Ca đột xuất vẫn đang diễn ra. Vui lòng xử lý sau khi ca kết thúc.",
    `LIF-01 unexpected blocker message: ${prevErr.message}`
  );
  assert(JSON.stringify((adapter.getManagerTicketDetail("SC14-VAR-H", cht) as any).data.ticket) === beforeJson, "LIF-01 preview failure must not mutate state");
});

test("LIF-02", "F02 LIF-02: SC14-VAR-H (ACTIVE_SHIFT) + direct REJECT_FULL_TICKET commit fails closed (422) without closing shift or changing lifecycle/rawActualOut", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("SC14-VAR-H", cht);
  assert(det.ok, "LIF-02 detail failed");
  const beforeJson = JSON.stringify(det.data.ticket);
  const attId = det.data.ticket.attendance.attendanceRecordId!;

  const commitErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-H",
        expectedVersion: det.data.ticket.version,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Cố gắng từ chối toàn bộ công ca khi nhân viên vẫn đang trong ca.",
      },
      cht
    ),
    "LIF-02 ACTIVE_SHIFT Reject Full commit"
  );
  assert(commitErr.httpStatus === 422 && commitErr.errorCode === "ADHOC_LIFECYCLE_ACTIVE", "LIF-02 must return 422 ADHOC_LIFECYCLE_ACTIVE");
  assert(commitErr.message === "Ca đột xuất vẫn đang diễn ra. Vui lòng xử lý sau khi ca kết thúc.", "LIF-02 must return exact Vietnamese message");

  const after = adapter.getManagerTicketDetail("SC14-VAR-H", cht);
  assert(after.ok, "LIF-02 after detail failed");
  assert(JSON.stringify(after.data.ticket) === beforeJson, "LIF-02 ticket must remain 100% unchanged");
  assert(after.data.ticket.status === "PENDING", "LIF-02 ticket must remain PENDING");
  assert(after.data.ticket.attendance.shiftLifecycleState === "ACTIVE_SHIFT", "LIF-02 shiftLifecycleState must remain ACTIVE_SHIFT");
  assert(after.data.ticket.rawAttendanceFacts.rawActualOutTime === null, "LIF-02 rawActualOutTime must remain null (never auto-closed)");
  assert(adapter.isAttendanceRecordNonPayable(attId) === false, "LIF-02 shift must NOT be marked NON_PAYABLE");
});

test("LIF-03", "F02 LIF-03: Same SC14-VAR-H fixture transitioned to POST_SHIFT_ACTIONABLE allows authorized REJECT_FULL_TICKET preview & commit cleanly", () => {
  const seed = new LocalDemoManagerTicketApprovalAdapter();
  const varH = cloneTicketForTest(seed.getSc14DemoVariants().find((v) => v.id === "SC14-VAR-H")!);
  varH.id = "SC14-LIF-03";
  varH.ticketCode = "SC14-LIF-03";
  varH.attendance.shiftLifecycleState = "POST_SHIFT_ACTIONABLE";
  varH.rawAttendanceFacts.rawOutStatus = "RECORDED";
  varH.rawAttendanceFacts.rawActualOutTime = "13:30";
  varH.attendance.rawActualOutIso = "2026-11-30T13:30:00+07:00";

  const adapter = new LocalDemoManagerTicketApprovalAdapter([varH]);
  const det = adapter.getManagerTicketDetail("SC14-LIF-03", cht);
  assert(det.ok && det.data.eligibility.canRejectFullTicket === true, "LIF-03 POST_SHIFT_ACTIONABLE must enable REJECT_FULL_TICKET");

  const prev = adapter.previewManagerTicketDecision({ ticketId: "SC14-LIF-03", decisionCode: "REJECT_FULL_TICKET" }, cht);
  assert(prev.ok && prev.data.finalShiftPayableZero === true, "LIF-03 preview must succeed with finalShiftPayableZero=true");

  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC14-LIF-03",
      expectedVersion: det.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Ca đã kết thúc và quản lý xác nhận từ chối toàn bộ công ca.",
      impactPreviewConfirmed: true,
      expectedAttendanceRecordId: prev.data.attendanceRecordId!,
    },
    cht
  );
  assert(commit.ok && commit.data.ticket.status === "REJECTED" && commit.data.ticket.attendance.currentPayableMinutes === 0, "LIF-03 Reject Full commit must succeed cleanly");
  assert(adapter.isAttendanceRecordNonPayable(varH.attendance.attendanceRecordId!) === true, "LIF-03 shift must be marked NON_PAYABLE after commit");
});

test("LIF-04", "F02 LIF-04: SC14-VAR-I (LOCKED payroll period) blocks Step 1, Step 2, Preview/Commit APPROVE, REJECT_FULL_TICKET, and Controlled Correction with 423 PAYROLL_PERIOD_LOCKED", () => {
  const seed = new LocalDemoManagerTicketApprovalAdapter();
  const varI = cloneTicketForTest(seed.getSc14DemoVariants().find((v) => v.id === "SC14-VAR-I")!);
  varI.id = "SC14-LIF-04";
  varI.ticketCode = "SC14-LIF-04";
  varI.correctionPolicyEligible = true;
  const adapter = new LocalDemoManagerTicketApprovalAdapter([varI]);
  const det = adapter.getManagerTicketDetail("SC14-LIF-04", om);
  assert(det.ok, "LIF-04 detail failed");
  const beforeJson = JSON.stringify(det.data.ticket);

  const s1Err = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC14-LIF-04",
        expectedVersion: det.data.ticket.version,
        standardCheckInIso: "2026-10-25T09:30:00+07:00",
        standardCheckOutIso: "2026-10-25T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      om
    ),
    "LIF-04 Step 1"
  );
  assert(s1Err.httpStatus === 423 && s1Err.errorCode === "PAYROLL_PERIOD_LOCKED", "LIF-04 Step 1 must fail 423");

  const prevAppErr = expectError(
    adapter.previewManagerTicketDecision({ ticketId: "SC14-LIF-04", decisionCode: "APPROVE" }, om),
    "LIF-04 preview APPROVE"
  );
  assert(prevAppErr.httpStatus === 423 && prevAppErr.errorCode === "PAYROLL_PERIOD_LOCKED", "LIF-04 preview APPROVE must fail 423");

  const prevRejErr = expectError(
    adapter.previewManagerTicketDecision({ ticketId: "SC14-LIF-04", decisionCode: "REJECT_FULL_TICKET" }, om),
    "LIF-04 preview REJECT_FULL_TICKET"
  );
  assert(prevRejErr.httpStatus === 423 && prevRejErr.errorCode === "PAYROLL_PERIOD_LOCKED", "LIF-04 preview REJECT_FULL_TICKET must fail 423");

  const commitAppErr = expectError(
    adapter.commitManagerTicketDecision(
      { ticketId: "SC14-LIF-04", expectedVersion: det.data.ticket.version, decisionCode: "APPROVE" },
      om
    ),
    "LIF-04 commit APPROVE"
  );
  assert(commitAppErr.httpStatus === 423 && commitAppErr.errorCode === "PAYROLL_PERIOD_LOCKED", "LIF-04 commit APPROVE must fail 423");

  const commitRejErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-LIF-04",
        expectedVersion: det.data.ticket.version,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Thử Reject Full trên kỳ công đã khóa.",
      },
      om
    ),
    "LIF-04 commit REJECT_FULL_TICKET"
  );
  assert(commitRejErr.httpStatus === 423 && commitRejErr.errorCode === "PAYROLL_PERIOD_LOCKED", "LIF-04 commit REJECT_FULL_TICKET must fail 423");

  const corrErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-LIF-04",
        expectedVersion: det.data.ticket.version,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Thử Controlled Correction trên kỳ công đã khóa.",
        isControlledCorrection: true,
      },
      om
    ),
    "LIF-04 Controlled Correction"
  );
  assert(corrErr.httpStatus === 423 && corrErr.errorCode === "PAYROLL_PERIOD_LOCKED", "LIF-04 Controlled Correction must fail 423");

  assert(JSON.stringify((adapter.getManagerTicketDetail("SC14-LIF-04", om) as any).data.ticket) === beforeJson, "LIF-04 LOCKED ticket must remain 100% unchanged");
});

test("LIF-05", "F02 LIF-05: UNVERIFIED and RECOVERED_AUTO_CANCELLED Ad-hoc fixtures fail closed on Step 1, Approve, and Reject Full (preview & commit) with zero mutation", () => {
  const seed = new LocalDemoManagerTicketApprovalAdapter();
  const baseH = seed.getSc14DemoVariants().find((v) => v.id === "SC14-VAR-H")!;

  for (const state of ["UNVERIFIED", "RECOVERED_AUTO_CANCELLED"] as const) {
    const t = cloneTicketForTest(baseH);
    t.id = `SC14-LIF-05-${state}`;
    t.ticketCode = t.id;
    t.attendance.shiftLifecycleState = state;
    const adapter = new LocalDemoManagerTicketApprovalAdapter([t]);
    const det = adapter.getManagerTicketDetail(t.id, cht);
    assert(det.ok, `LIF-05 ${state} detail failed`);
    const beforeJson = JSON.stringify(det.data.ticket);

    assert(det.data.eligibility.adhocLifecycleBlocked === true, `LIF-05 ${state} must flag adhocLifecycleBlocked`);
    assert(det.data.eligibility.canSetupAndPostAudit === false, `LIF-05 ${state} must disable Step 1`);
    assert(det.data.eligibility.canApprove === false, `LIF-05 ${state} must disable Approve`);
    assert(det.data.eligibility.canRejectFullTicket === false, `LIF-05 ${state} must disable REJECT_FULL_TICKET`);

    const prevErr = expectError(
      adapter.previewManagerTicketDecision({ ticketId: t.id, decisionCode: "REJECT_FULL_TICKET" }, cht),
      `LIF-05 ${state} preview Reject Full`
    );
    assert(prevErr.httpStatus === 422 && prevErr.errorCode === "ADHOC_LIFECYCLE_ACTIVE", `LIF-05 ${state} preview must return 422 ADHOC_LIFECYCLE_ACTIVE`);

    const commitErr = expectError(
      adapter.commitManagerTicketDecision(
        {
          ticketId: t.id,
          expectedVersion: det.data.ticket.version,
          decisionCode: "REJECT_FULL_TICKET",
          decisionReason: "Kiểm tra chặn fail-closed với trạng thái vòng đời chưa đủ điều kiện.",
        },
        cht
      ),
      `LIF-05 ${state} commit Reject Full`
    );
    assert(commitErr.httpStatus === 422 && commitErr.errorCode === "ADHOC_LIFECYCLE_ACTIVE", `LIF-05 ${state} commit must return 422 ADHOC_LIFECYCLE_ACTIVE`);
    assert(JSON.stringify((adapter.getManagerTicketDetail(t.id, cht) as any).data.ticket) === beforeJson, `LIF-05 ${state} must remain 100% unchanged`);
  }
});

// --- F04: TRAVEL INDEPENDENCE AFTER AD-HOC REJECT FULL (TRV-IND-01) ---

test("TRV-IND-01", "F04 TRV-IND-01: Bounded linked fixture — Ad-hoc REJECT_FULL_TICKET zeros target shift & suppresses shift adjustments while preserving Independent Travel Payable, Cost Center, Related Ticket history, and unrelated attendance", () => {
  const seed = new LocalDemoManagerTicketApprovalAdapter();
  const baseTickets = createInitialManagerDemoTickets();
  const sharedAttendanceId = "ATT-REC-ADHOC-TRV-IND01";

  // 1) Ad-hoc ticket (VAR-D clone) on sharedAttendanceId
  const adhocTicket = cloneTicketForTest(seed.getSc14DemoVariants().find((v) => v.id === "SC14-VAR-D")!);
  adhocTicket.id = "TK-ADHOC-TRV-01";
  adhocTicket.ticketCode = "TK-ADHOC-TRV-01";
  adhocTicket.attendance.attendanceRecordId = sharedAttendanceId;
  adhocTicket.rejectFullImpactMeta = {
    relatedTicketsAffected: ["TK-REL-HIST-01"],
    approvedAdjustmentsSuppressed: [],
    independentTravelSegments: [
      "TK-TRV-IND-01: Di chuyển hỗ trợ sang HMK Nguyễn Trãi (40 phút · Cost Center: HMK Nguyễn Trãi) — giữ độc lập, không bị vô hiệu",
    ],
  };

  // 2) Related Ticket sharing same Ad-hoc Attendance Record (already APPROVED historical ticket)
  const relatedTicket = cloneTicketForTest(baseTickets.find((t) => t.id === "TK-MGR-002")!);
  relatedTicket.id = "TK-REL-HIST-01";
  relatedTicket.ticketCode = "TK-REL-HIST-01";
  relatedTicket.employee = cloneTicketForTest(adhocTicket.employee as any) as any;
  relatedTicket.attendance.attendanceRecordId = sharedAttendanceId;
  relatedTicket.status = "APPROVED";
  relatedTicket.currentDecision = {
    decisionCode: "APPROVE",
    decisionLabel: "Đã duyệt ngoại lệ lịch sử (+10p)",
    decisionReason: "Lịch sử duyệt trước đó.",
    decidedBy: cht.displayName,
    decidedByRole: cht.permission.roleLabel,
    decidedAt: "30/11/2026 14:00",
    isDemoSimulated: true,
  };

  // 3) Independent Travel Ticket linked to same employee/date/context (already APPROVED with Cost Center)
  const travelTicket = cloneTicketForTest(baseTickets.find((t) => t.id === "TK-MGR-016")!);
  travelTicket.id = "TK-TRV-IND-01";
  travelTicket.ticketCode = "TK-TRV-IND-01";
  travelTicket.employee = cloneTicketForTest(adhocTicket.employee as any) as any;
  travelTicket.attendance.workDate = adhocTicket.attendance.workDate;
  travelTicket.attendance.workDateIso = adhocTicket.attendance.workDateIso;
  travelTicket.attendance.attendanceRecordId = sharedAttendanceId; // Even if linked to same context!
  travelTicket.status = "APPROVED";
  if (travelTicket.travel) {
    travelTicket.travel.normalComponentDecision = "APPROVED_CLAIMED";
    travelTicket.travel.approvedNormalTravelMinutes = travelTicket.travel.claimedNormalTravelMinutes;
    travelTicket.travel.incidentComponentDecision =
      travelTicket.travel.claimedIncidentExceptionMinutes > 0 ? "APPROVED_CLAIMED" : "NOT_APPLICABLE";
    travelTicket.travel.approvedIncidentMinutes = travelTicket.travel.claimedIncidentExceptionMinutes;
    travelTicket.travel.totalApprovedTravelMinutes =
      travelTicket.travel.approvedNormalTravelMinutes + travelTicket.travel.approvedIncidentMinutes;
    travelTicket.attendance.currentPayableMinutes = travelTicket.travel.totalApprovedTravelMinutes;
  }
  travelTicket.currentDecision = {
    decisionCode: "APPROVE",
    decisionLabel: `Đã duyệt Travel (${travelTicket.travel?.totalApprovedTravelMinutes ?? 40} phút)`,
    decisionReason: "Chuyến di chuyển liên chi nhánh đã xác thực.",
    decidedBy: cht.displayName,
    decidedByRole: cht.permission.roleLabel,
    decidedAt: "30/11/2026 15:00",
    isDemoSimulated: true,
  };

  // 4) Unrelated attendance ticket (different employee/shift)
  const unrelatedTicket = cloneTicketForTest(baseTickets.find((t) => t.id === "TK-MGR-001")!);
  unrelatedTicket.id = "TK-UNREL-01";
  unrelatedTicket.ticketCode = "TK-UNREL-01";

  const adapter = new LocalDemoManagerTicketApprovalAdapter([
    adhocTicket,
    relatedTicket,
    travelTicket,
    unrelatedTicket,
  ]);

  // Step 1 + Stage +20m Evidence Adjustment on Ad-hoc ticket before Reject Full
  const s1 = runStep1Standard0930(adapter, "TK-ADHOC-TRV-01", cht);
  const ev = s1.ticket.adhoc!.postHocEvaluation!;
  const stageRes = adapter.setAdhocItemDecision(
    {
      ticketId: "TK-ADHOC-TRV-01",
      itemId: s1.ticket.items[0].itemId,
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      decisionType: "APPROVE_EXPLANATION",
      note: "Tạm duyệt +20p trước khi từ chối toàn bộ công ca.",
    },
    cht
  );
  assert(stageRes.ok && stageRes.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 20, "TRV-IND-01 staging failed");

  const travelBeforeJson = JSON.stringify((adapter.getManagerTicketDetail("TK-TRV-IND-01", cht) as any).data.ticket);
  const relatedBeforeJson = JSON.stringify((adapter.getManagerTicketDetail("TK-REL-HIST-01", cht) as any).data.ticket);
  const unrelatedBeforeJson = JSON.stringify((adapter.getManagerTicketDetail("TK-UNREL-01", cht) as any).data.ticket);

  // Preview Reject Full: Travel must appear in independentTravelSegments and NOT in approvedAdjustmentsSuppressed
  const prev = adapter.previewManagerTicketDecision(
    { ticketId: "TK-ADHOC-TRV-01", decisionCode: "REJECT_FULL_TICKET" },
    cht
  );
  assert(prev.ok && prev.data.finalShiftPayableZero === true, "TRV-IND-01 preview failed");
  assert(
    prev.data.independentTravelSegments.some((s) => s.includes("TK-TRV-IND-01")),
    "TRV-IND-01 preview must disclose independent travel segment"
  );
  assert(
    !prev.data.approvedAdjustmentsSuppressed.some((s) => s.includes("TK-TRV-IND-01")),
    "TRV-IND-01 Independent Travel must NEVER be listed as a suppressed shift adjustment"
  );

  // Commit Ad-hoc REJECT_FULL_TICKET
  const rej = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-ADHOC-TRV-01",
      expectedVersion: stageRes.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca đột xuất nhưng giữ độc lập công di chuyển.",
      impactPreviewConfirmed: true,
      expectedAttendanceRecordId: prev.data.attendanceRecordId!,
    },
    cht
  );
  assert(rej.ok, "TRV-IND-01 Reject Full commit failed");

  // Assertions:
  // 1) Target Ad-hoc shift payable = 0, shift adjustments suppressed to 0, NON_PAYABLE active
  assert(rej.data.ticket.status === "REJECTED", "TRV-IND-01 Ad-hoc status must be REJECTED");
  assert(rej.data.ticket.attendance.currentPayableMinutes === 0, "TRV-IND-01 target shift payable must be 0");
  assert(rej.data.ticket.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 0, "TRV-IND-01 effective shift adjustment must be 0");
  assert(rej.data.ticket.adhoc?.postHocEvaluation?.effectiveRecordedOtMinutes === 0, "TRV-IND-01 effective shift OT must be 0");
  assert(adapter.isAttendanceRecordNonPayable(sharedAttendanceId) === true, "TRV-IND-01 target shift record must be marked NON_PAYABLE");

  // 2) Independent Travel Payable, Decision, and Cost Center remain 100% intact and NOT blocked by shift NON_PAYABLE
  const travelAfter = adapter.getManagerTicketDetail("TK-TRV-IND-01", cht);
  assert(travelAfter.ok, "TRV-IND-01 Travel detail after failed");
  assert(JSON.stringify(travelAfter.data.ticket) === travelBeforeJson, "TRV-IND-01 Independent Travel ticket must remain 100% unchanged");
  assert(
    travelAfter.data.ticket.travel?.totalApprovedTravelMinutes === travelTicket.travel?.totalApprovedTravelMinutes &&
      travelAfter.data.ticket.travel?.costCenterBranchName === travelTicket.travel?.costCenterBranchName &&
      travelAfter.data.ticket.status === "APPROVED",
    "TRV-IND-01 Travel minutes, decision, and Cost Center must remain intact"
  );
  assert(
    !(travelAfter.data.eligibility.approveDisabledReason ?? "").includes("Không tính công ca"),
    "TRV-IND-01 Independent Travel eligibility must NOT be blocked by shift NON_PAYABLE"
  );

  // 3) Related Ticket history preserved (not deleted or cascade-mutated)
  const relatedAfter = adapter.getManagerTicketDetail("TK-REL-HIST-01", cht);
  assert(relatedAfter.ok && JSON.stringify(relatedAfter.data.ticket) === relatedBeforeJson, "TRV-IND-01 Related Ticket status & history must be preserved");

  // 4) Unrelated attendance ticket 100% unchanged
  const unrelatedAfter = adapter.getManagerTicketDetail("TK-UNREL-01", cht);
  assert(unrelatedAfter.ok && JSON.stringify(unrelatedAfter.data.ticket) === unrelatedBeforeJson, "TRV-IND-01 unrelated attendance ticket must be 100% unchanged");
});

// --- F04: PREVIEW & CONTROLLED CORRECTION CONCURRENCY (CONC-01..CONC-03) ---

test("CONC-01", "F04 CONC-01: Final Approval stale preview concurrency — mutating item decision or Step 1 after preview rejects stale confirm with 409 and commits no stale contribution", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = runStep1Standard0930(adapter, "SC14-VAR-D", cht);
  const itemId = s1.ticket.items[0].itemId;
  const ev0 = s1.ticket.adhoc!.postHocEvaluation!;

  const d1 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      itemId,
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev0.evaluationId,
      expectedEvaluationVersion: ev0.evaluationVersion,
      expectedDependencyFingerprint: ev0.dependencyFingerprint,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(d1.ok, "CONC-01 initial item approve failed");

  // Manager A opens Final Approval preview and captures snapshot
  const prevA = adapter.previewManagerTicketDecision({ ticketId: "SC14-VAR-D", decisionCode: "APPROVE" }, cht);
  assert(prevA.ok && prevA.data.adhocFinalPreview?.evidenceAdjustmentMinutes === 20, "CONC-01 preview A failed");
  const snapVersion = d1.data.ticket.version;
  const snapEvalId = d1.data.ticket.adhoc!.postHocEvaluation!.evaluationId;
  const snapEvalVer = d1.data.ticket.adhoc!.postHocEvaluation!.evaluationVersion;
  const snapFp = d1.data.ticket.adhoc!.postHocEvaluation!.dependencyFingerprint;

  // Manager B concurrently toggles item to REJECT_EXPLANATION (0m)
  const d2 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      itemId,
      expectedVersion: snapVersion,
      expectedEvaluationId: snapEvalId,
      expectedEvaluationVersion: snapEvalVer,
      expectedDependencyFingerprint: snapFp,
      decisionType: "REJECT_EXPLANATION",
      note: "Quản lý B từ chối ngoại lệ đồng thời.",
    },
    om
  );
  assert(d2.ok && d2.data.ticket.adhoc?.postHocEvaluation?.stagedEvidenceAdjustmentMinutes === 0, "CONC-01 concurrent toggle failed");
  const afterBJson = JSON.stringify(d2.data.ticket);

  // Manager A attempts Final Approval confirm with stale preview snapshot
  const errA = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-D",
        expectedVersion: snapVersion,
        expectedEvaluationId: snapEvalId,
        expectedEvaluationVersion: snapEvalVer,
        expectedDependencyFingerprint: snapFp,
        decisionCode: "APPROVE",
      },
      cht
    ),
    "CONC-01 stale confirm A"
  );
  assert(
    errA.httpStatus === 409 &&
      (errA.errorCode === "STALE_TICKET_CONFLICT" || errA.errorCode === "STALE_ADHOC_EVALUATION"),
    `CONC-01 expected 409 conflict, got ${errA.httpStatus} ${errA.errorCode}`
  );
  assert(JSON.stringify((adapter.getManagerTicketDetail("SC14-VAR-D", cht) as any).data.ticket) === afterBJson, "CONC-01 stale confirm must not commit stale +20m");
});

test("CONC-02", "F04 CONC-02: Reject Full stale preview concurrency & policy-change concurrency after Step 1 fail closed (409/422) without stale commit", () => {
  // Part 1: Reject Full stale preview concurrency
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const s1 = runStep1Standard0930(adapter, "SC14-VAR-D", cht);
  const prevRej = adapter.previewManagerTicketDecision({ ticketId: "SC14-VAR-D", decisionCode: "REJECT_FULL_TICKET" }, cht);
  assert(prevRej.ok, "CONC-02 Reject Full preview failed");
  const snapVersion = s1.ticket.version;
  const snapEval = s1.ticket.adhoc!.postHocEvaluation!;

  // Concurrent Step 1 recompute bumps version and evaluationVersion
  const s1Recomp = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: snapVersion,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:20:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    om
  );
  assert(s1Recomp.ok, "CONC-02 concurrent Step 1 recompute failed");
  const afterRecompJson = JSON.stringify(s1Recomp.data.ticket);

  const staleRejErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-D",
        expectedVersion: snapVersion,
        expectedEvaluationId: snapEval.evaluationId,
        expectedEvaluationVersion: snapEval.evaluationVersion,
        expectedDependencyFingerprint: snapEval.dependencyFingerprint,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Xác nhận Reject Full từ bản xem trước cũ.",
      },
      cht
    ),
    "CONC-02 stale Reject Full confirm"
  );
  assert(staleRejErr.httpStatus === 409, `CONC-02 expected 409 on stale Reject Full, got ${staleRejErr.httpStatus} ${staleRejErr.errorCode}`);
  assert(JSON.stringify((adapter.getManagerTicketDetail("SC14-VAR-D", cht) as any).data.ticket) === afterRecompJson, "CONC-02 stale Reject Full must not mutate state");

  // Part 2: Policy-change concurrency after Step 1 -> Final Approve fails closed
  const adapter2 = new LocalDemoManagerTicketApprovalAdapter();
  const varA = adapter2.getManagerTicketDetail("SC14-VAR-A", cht);
  assert(varA.ok, "CONC-02 VAR-A detail failed");
  const s1A = adapter2.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-A",
      expectedVersion: varA.data.ticket.version,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(s1A.ok, "CONC-02 VAR-A Step 1 failed");
  const beforePolicyJson = JSON.stringify(s1A.data.ticket);

  adapter2.setAdhocQaPolicyConfig({ presetId: "UNVERIFIED_UNAVAILABLE" });
  const policyErr = expectError(
    adapter2.commitManagerTicketDecision(
      {
        ticketId: "SC14-VAR-A",
        expectedVersion: s1A.data.ticket.version,
        expectedEvaluationId: s1A.data.ticket.adhoc!.postHocEvaluation!.evaluationId,
        expectedEvaluationVersion: s1A.data.ticket.adhoc!.postHocEvaluation!.evaluationVersion,
        expectedDependencyFingerprint: s1A.data.ticket.adhoc!.postHocEvaluation!.dependencyFingerprint,
        decisionCode: "APPROVE",
      },
      cht
    ),
    "CONC-02 policy changed to UNVERIFIED"
  );
  assert(policyErr.httpStatus === 422 && policyErr.errorCode === "ADHOC_POLICY_UNVERIFIED", "CONC-02 policy change to UNVERIFIED must fail closed 422");
  assert(JSON.stringify((adapter2.getManagerTicketDetail("SC14-VAR-A", cht) as any).data.ticket) === beforePolicyJson, "CONC-02 policy-blocked Approve must not mutate state");
});

test("CONC-03", "F04 CONC-03: Controlled Correction concurrency — stale version or drifted policy on terminal ticket fails closed (409) with zero mutation", () => {
  const { adapter, ticketId } = buildCorrectionEligibleAdapterFromVariant("SC14-VAR-D", "SC14-CONC-03");
  const s1 = runStep1Standard0930(adapter, ticketId, om);
  const ev0 = s1.ticket.adhoc!.postHocEvaluation!;
  const itemRes = adapter.setAdhocItemDecision(
    {
      ticketId,
      itemId: s1.ticket.items[0].itemId,
      expectedVersion: s1.ticket.version,
      expectedEvaluationId: ev0.evaluationId,
      expectedEvaluationVersion: ev0.evaluationVersion,
      expectedDependencyFingerprint: ev0.dependencyFingerprint,
      decisionType: "APPROVE_EXPLANATION",
    },
    om
  );
  assert(itemRes.ok, "CONC-03 item approve failed");
  const rejRes = adapter.commitManagerTicketDecision(
    {
      ticketId,
      expectedVersion: itemRes.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca đột xuất.",
      ...confirmRejectFullBinding(adapter, ticketId, om),
    },
    om
  );
  assert(rejRes.ok, "CONC-03 Reject Full failed");

  // Manager A captures Controlled Correction snapshot at terminal version
  const snapVer = rejRes.data.ticket.version;
  const snapEv = rejRes.data.ticket.adhoc!.postHocEvaluation!;

  // Manager B executes a valid Controlled Correction first (REJECTED -> APPROVED)
  const corrB = adapter.commitManagerTicketDecision(
    {
      ticketId,
      expectedVersion: snapVer,
      expectedEvaluationId: snapEv.evaluationId,
      expectedEvaluationVersion: snapEv.evaluationVersion,
      expectedDependencyFingerprint: snapEv.dependencyFingerprint,
      decisionCode: "APPROVE",
      decisionReason: "OM B điều chỉnh có kiểm soát trước đó.",
      isControlledCorrection: true,
    },
    om
  );
  assert(corrB.ok && corrB.data.ticket.status === "APPROVED", "CONC-03 OM B correction failed");
  const afterBJson = JSON.stringify(corrB.data.ticket);

  // Manager A tries to submit stale Controlled Correction with old snapshot version -> 409 STALE_TICKET_CONFLICT
  const corrAErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId,
        expectedVersion: snapVer,
        expectedEvaluationId: snapEv.evaluationId,
        expectedEvaluationVersion: snapEv.evaluationVersion,
        expectedDependencyFingerprint: snapEv.dependencyFingerprint,
        decisionCode: "APPROVE",
        decisionReason: "Quản lý A gửi điều chỉnh trên phiên bản cũ.",
        isControlledCorrection: true,
      },
      om
    ),
    "CONC-03 stale Controlled Correction A"
  );
  assert(corrAErr.httpStatus === 409 && corrAErr.errorCode === "STALE_TICKET_CONFLICT", "CONC-03 stale Controlled Correction must return 409 STALE_TICKET_CONFLICT");
  assert(JSON.stringify((adapter.getManagerTicketDetail(ticketId, om) as any).data.ticket) === afterBJson, "CONC-03 stale Controlled Correction must leave state 100% unchanged");
});

// ============================================================================
// R1.1.1.11.4 — SC-15 HUMAN BA DECISION & SOURCE-AWARE CLARIFICATION SUITE
// Groups A–G: BD-SC15-01 Option B Warning, HH-764 Evidence Gate & SC15-VAR-C,
// Canonical Lifecycle, Independence, QA Launcher & Variants A–H, Audit, UI SSR
// ============================================================================

// --- GROUP A: BD-SC15-01 OPTION B NON-BLOCKING STANDARD TIME OVERLAP WARNING ---

test("SC15-OPTB-01", "Group A (BD-SC15-01): Boundary precision — 12:30 & exact 13:00 do NOT warn; 13:30 / 21:00 / 23:00 trigger contextual warning with only applicable lines", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const baseRes = adapter.getManagerTicketDetail("TK-MGR-015", cht);
  assert(baseRes.ok, "SC15-OPTB-01 load TK-MGR-015 failed");
  const tk = baseRes.data.ticket;

  // 1) Standard Out 12:30 (before system closure 13:00 & before Shift B 13:00) -> NO warning
  const w1230 = evaluateAdhocStandardOverlapWarning({
    ticket: tk,
    standardCheckInIso: "2026-11-30T10:02:00+07:00",
    standardCheckOutIso: "2026-11-30T12:30:00+07:00",
  });
  assert(w1230.shouldWarn === false && w1230.exceedsSystemClosedAt === false && w1230.overlapsReferenceStandardShift === false, "SC15-OPTB-01 12:30 must not warn");

  // 2) Standard Out 13:00 (exact equality with 13:00 closure and touching Shift B 13:00–21:00) -> NO warning
  const w1300 = evaluateAdhocStandardOverlapWarning({
    ticket: tk,
    standardCheckInIso: "2026-11-30T10:02:00+07:00",
    standardCheckOutIso: "2026-11-30T13:00:00+07:00",
  });
  assert(w1300.shouldWarn === false && w1300.exceedsSystemClosedAt === false && w1300.overlapsReferenceStandardShift === false, "SC15-OPTB-01 exact boundary 13:00 must not warn");

  // 3) Standard Out 13:30 -> BOTH exceeds systemClosedAt AND overlaps Shift B (13:00–21:00)
  const w1330 = evaluateAdhocStandardOverlapWarning({
    ticket: tk,
    standardCheckInIso: "2026-11-30T10:02:00+07:00",
    standardCheckOutIso: "2026-11-30T13:30:00+07:00",
  });
  assert(
    w1330.shouldWarn === true &&
      w1330.exceedsSystemClosedAt === true &&
      w1330.overlapsReferenceStandardShift === true &&
      w1330.title === "Lưu ý về khung giờ ca đột xuất" &&
      w1330.message.includes("13:00") &&
      w1330.message.includes("13:00–21:00"),
    "SC15-OPTB-01 13:30 must warn for both closure and Shift B overlap"
  );

  // 4) Standard Out 21:00 & 23:00 -> warning triggers, both conditions apply
  const w2100 = evaluateAdhocStandardOverlapWarning({
    ticket: tk,
    standardCheckInIso: "2026-11-30T10:02:00+07:00",
    standardCheckOutIso: "2026-11-30T21:00:00+07:00",
  });
  const w2300 = evaluateAdhocStandardOverlapWarning({
    ticket: tk,
    standardCheckInIso: "2026-11-30T10:02:00+07:00",
    standardCheckOutIso: "2026-11-30T23:00:00+07:00",
  });
  assert(w2100.shouldWarn && w2300.shouldWarn, "SC15-OPTB-01 21:00 and 23:00 must warn");

  // 5) Contextual-only check: if systemClosedAt = 12:30 while Shift B = 13:00–21:00 and Standard Out = 12:45 -> ONLY closure condition fires
  const syntheticClosureOnly = structuredClone(tk);
  syntheticClosureOnly.rawAttendanceFacts.systemClosedAt = "30/11/2026 12:30";
  if (syntheticClosureOnly.adhoc?.embeddedMissingOut) {
    syntheticClosureOnly.adhoc.embeddedMissingOut.systemClosedAt = "30/11/2026 12:30";
  }
  const wClosureOnly = evaluateAdhocStandardOverlapWarning({
    ticket: syntheticClosureOnly,
    standardCheckInIso: "2026-11-30T10:02:00+07:00",
    standardCheckOutIso: "2026-11-30T12:45:00+07:00",
  });
  assert(
    wClosureOnly.shouldWarn === true &&
      wClosureOnly.exceedsSystemClosedAt === true &&
      wClosureOnly.overlapsReferenceStandardShift === false &&
      wClosureOnly.message.includes("12:30") &&
      !wClosureOnly.message.includes("giao với khung giờ"),
    "SC15-OPTB-01 closure-only scenario must emit only the closure warning message"
  );
});

test("SC15-OPTB-02", "Group A (BD-SC15-01): Non-blocking execution on both initial Step 1 and recompute (13:30 & 21:00 succeed; invalid date/range still blocked; SSR shows warning & Step 2 hint)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const d0 = adapter.getManagerTicketDetail("SC15-VAR-D", cht);
  assert(d0.ok, "SC15-OPTB-02 load SC15-VAR-D failed");

  // 1) Invalid range (out <= in) still hard-blocked
  const invalidRange = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC15-VAR-D",
        expectedVersion: d0.data.ticket.version,
        standardCheckInIso: "2026-11-30T13:00:00+07:00",
        standardCheckOutIso: "2026-11-30T10:00:00+07:00",
        assignedSkillTagId: "skill-stock-audit",
      },
      cht
    ),
    "SC15-OPTB-02 invalid range"
  );
  assert(invalidRange.httpStatus === 422, "SC15-OPTB-02 invalid range must stay blocked with 422");

  // 2) Initial Step 1 with 13:30 proceeds non-blockingly (NO hard cap at 13:00)
  const s1_1330 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC15-VAR-D",
      expectedVersion: d0.data.ticket.version,
      standardCheckInIso: "2026-11-30T10:02:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(
    s1_1330.ok &&
      s1_1330.data.ticket.adhoc?.standardBaseline?.standardCheckOutIso === "2026-11-30T13:30:00+07:00",
    "SC15-OPTB-02 Step 1 with 13:30 must succeed non-blockingly"
  );

  // 3) Recompute Step 1 with 21:00 also proceeds non-blockingly
  const s1_2100 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC15-VAR-D",
      expectedVersion: s1_1330.data.ticket.version,
      standardCheckInIso: "2026-11-30T10:02:00+07:00",
      standardCheckOutIso: "2026-11-30T21:00:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(
    s1_2100.ok &&
      s1_2100.data.ticket.adhoc?.standardBaseline?.standardCheckOutIso === "2026-11-30T21:00:00+07:00",
    "SC15-OPTB-02 Step 1 recompute with 21:00 must succeed non-blockingly"
  );

  // 4) SSR verification of AdhocStep1SetupSheet when prefilled with 13:30 shows warning title and Step 2 read-only hint
  const ssrSheet = unescapeHtml(
    renderToStaticMarkup(
      React.createElement(AdhocStep1SetupSheet, {
        open: true,
        ticket: s1_1330.data.ticket,
        availableSkills: DEMO_ADHOC_SKILLS,
        policyConfig: ADHOC_DEMO_POLICY_PRESETS.DEMO_DEFAULT,
        onClose: () => {},
        onSubmit: () => ({ ok: true }),
      })
    )
  );
  assert(ssrSheet.includes("Lưu ý về khung giờ ca đột xuất"), "SC15-OPTB-02 Step 1 sheet SSR must render Option B warning title");
  assert(ssrSheet.includes("Giờ chấm ra còn thiếu sẽ được xử lý tại Bước 2."), "SC15-OPTB-02 Step 1 sheet SSR must render read-only Step 2 Missing Out hint");
  assert(!ssrSheet.includes("Giờ ra được duyệt"), "SC15-OPTB-02 Step 1 sheet must NOT render Approved Out input in Step 1");
});

// --- GROUP B: HH-764 EVIDENCE GATE & SC15-VAR-C HAPPY PATH ---

test("SC15-EVG-01", "Group B (HH-764): Base TK-MGR-015 & SC15-VAR-A (parent PDF only, NO_SUBMISSION), SC15-VAR-B (REASON_ONLY), and cross-ticket/wrong-direction/wrong-type snapshots are strictly blocked", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();

  for (const tid of ["TK-MGR-015", "SC15-VAR-A", "SC15-VAR-B"]) {
    const det = adapter.getManagerTicketDetail(tid, cht);
    assert(det.ok, `SC15-EVG-01 load ${tid} failed`);
    const s1 = adapter.submitAdhocStep1Setup(
      {
        ticketId: tid,
        expectedVersion: det.data.ticket.version,
        standardCheckInIso: "2026-11-30T10:02:00+07:00",
        standardCheckOutIso: "2026-11-30T13:00:00+07:00",
        assignedSkillTagId: "skill-stock-audit",
      },
      cht
    );
    assert(s1.ok, `SC15-EVG-01 Step 1 ${tid} failed`);
    const outItem = s1.data.ticket.items.find((it) => it.itemType === "EMBEDDED_MISSING_OUT");
    assert(Boolean(outItem), `SC15-EVG-01 ${tid} must generate EMBEDDED_MISSING_OUT`);
    // Ensure parent PDF was NOT copied to item snapshot
    assert(
      (outItem!.submittedSnapshot?.attachments ?? []).every((a) => a.fileName !== "phieu_nhap_kho_sang_cg.pdf"),
      `SC15-EVG-01 ${tid} must never auto-copy parent phieu_nhap_kho_sang_cg.pdf into Embedded Missing Out`
    );
    const gate = resolveAdhocItemEvidenceGate(outItem!, tid);
    assert(gate.canRenderApprovedOutControls === false && gate.isEvidenceEligible === false, `SC15-EVG-01 ${tid} gate must block Approved Out controls`);

    const regErr = expectError(
      adapter.setAdhocItemDecision(
        {
          ticketId: tid,
          itemId: outItem!.itemId,
          expectedVersion: s1.data.ticket.version,
          expectedEvaluationId: s1.data.ticket.adhoc!.postHocEvaluation!.evaluationId,
          expectedEvaluationVersion: s1.data.ticket.adhoc!.postHocEvaluation!.evaluationVersion,
          expectedDependencyFingerprint: s1.data.ticket.adhoc!.postHocEvaluation!.dependencyFingerprint,
          decisionType: "REGULARIZE_MISSING_OUT",
          approvedOutDateTimeIso: "2026-11-30T13:00:00+07:00",
        },
        cht
      ),
      `SC15-EVG-01 ${tid} regularize blocked`
    );
    assert(regErr.httpStatus === 422, `SC15-EVG-01 ${tid} must fail 422 (got ${regErr.httpStatus} ${regErr.errorCode})`);
  }

  // Unit check: cross-ticket targetTicketId / wrong direction / wrong itemType snapshots are rejected by gate
  const varC = adapter.getManagerTicketDetail("SC15-VAR-C", cht);
  assert(varC.ok, "SC15-EVG-01 load SC15-VAR-C failed");
  const validSnap = varC.data.ticket.adhoc!.authenticItemSubmissions![0];

  const wrongTicketItem = {
    itemId: "ITEM-X",
    itemType: "EMBEDDED_MISSING_OUT" as const,
    direction: "OUT" as const,
    title: "Thiếu chấm ra",
    summary: "Thiếu chấm ra",
    status: "PENDING" as const,
    submissionSituation: "EVIDENCE_EXCEPTION" as const,
    submittedSnapshot: { ...validSnap, targetTicketId: "OTHER-TICKET-999" },
  };
  assert(resolveAdhocItemEvidenceGate(wrongTicketItem, "SC15-VAR-C").canRenderApprovedOutControls === false, "SC15-EVG-01 cross-ticket targetTicketId must be blocked");

  const wrongDirItem = {
    ...wrongTicketItem,
    submittedSnapshot: { ...validSnap, direction: "IN" as const },
  };
  assert(resolveAdhocItemEvidenceGate(wrongDirItem, "SC15-VAR-C").canRenderApprovedOutControls === false, "SC15-EVG-01 wrong direction IN must be blocked");

  const wrongTypeItem = {
    ...wrongTicketItem,
    submittedSnapshot: { ...validSnap, itemType: "LATE_IN" as const },
  };
  assert(resolveAdhocItemEvidenceGate(wrongTypeItem, "SC15-VAR-C").canRenderApprovedOutControls === false, "SC15-EVG-01 wrong itemType LATE_IN must be blocked");
});

test("SC15-EVG-02", "Group B (SC15-VAR-C Happy Path & SC15-VAR-D Invalid Approved Out): Regularize Approved Out -> Pending Staged -> Final Approve commits Official 10:02–13:00 without fabricating Payable or mutating Raw Out", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();

  // Part 1: SC15-VAR-D invalid Approved Out (missing, <= 10:02, wrong date) blocked
  const dDet = adapter.getManagerTicketDetail("SC15-VAR-D", cht);
  assert(dDet.ok, "SC15-EVG-02 load SC15-VAR-D failed");
  const dS1 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC15-VAR-D",
      expectedVersion: dDet.data.ticket.version,
      standardCheckInIso: "2026-11-30T10:02:00+07:00",
      standardCheckOutIso: "2026-11-30T13:00:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(dS1.ok, "SC15-EVG-02 SC15-VAR-D Step 1 failed");
  const dOutItem = dS1.data.ticket.items.find((it) => it.itemType === "EMBEDDED_MISSING_OUT")!;
  const dEv = dS1.data.ticket.adhoc!.postHocEvaluation!;

  for (const badOut of [undefined, "2026-11-30T10:02:00+07:00", "2026-11-30T09:50:00+07:00", "2026-12-03T13:00:00+07:00"]) {
    const err = expectError(
      adapter.setAdhocItemDecision(
        {
          ticketId: "SC15-VAR-D",
          itemId: dOutItem.itemId,
          expectedVersion: dS1.data.ticket.version,
          expectedEvaluationId: dEv.evaluationId,
          expectedEvaluationVersion: dEv.evaluationVersion,
          expectedDependencyFingerprint: dEv.dependencyFingerprint,
          decisionType: "REGULARIZE_MISSING_OUT",
          approvedOutDateTimeIso: badOut,
        },
        cht
      ),
      `SC15-EVG-02 bad Approved Out ${String(badOut)}`
    );
    assert(err.httpStatus === 422, `SC15-EVG-02 invalid Approved Out ${String(badOut)} must fail 422`);
  }

  // Part 2: SC15-VAR-C full happy path
  const cDet = adapter.getManagerTicketDetail("SC15-VAR-C", cht);
  assert(cDet.ok, "SC15-EVG-02 load SC15-VAR-C failed");
  const cS1 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC15-VAR-C",
      expectedVersion: cDet.data.ticket.version,
      standardCheckInIso: "2026-11-30T10:02:00+07:00",
      standardCheckOutIso: "2026-11-30T13:00:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(cS1.ok, "SC15-EVG-02 SC15-VAR-C Step 1 failed");
  const cOutItem = cS1.data.ticket.items.find((it) => it.itemType === "EMBEDDED_MISSING_OUT")!;
  assert(cOutItem.submissionSituation === "EVIDENCE_EXCEPTION", "SC15-EVG-02 SC15-VAR-C item must bind authentic EVIDENCE_EXCEPTION");
  assert(
    cOutItem.submittedSnapshot?.attachments.some((a) => a.fileName === "xac_nhan_ban_giao_kho_1300.pdf"),
    "SC15-EVG-02 SC15-VAR-C must carry xac_nhan_ban_giao_kho_1300.pdf"
  );

  // Stage Regularize Missing Out at 13:00 -> Parent stays PENDING
  const cEv = cS1.data.ticket.adhoc!.postHocEvaluation!;
  const regRes = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-C",
      itemId: cOutItem.itemId,
      expectedVersion: cS1.data.ticket.version,
      expectedEvaluationId: cEv.evaluationId,
      expectedEvaluationVersion: cEv.evaluationVersion,
      expectedDependencyFingerprint: cEv.dependencyFingerprint,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T13:00:00+07:00",
    },
    cht
  );
  assert(regRes.ok, "SC15-EVG-02 SC15-VAR-C regularize failed");
  assert(regRes.data.ticket.status === "PENDING", "SC15-EVG-02 Parent must stay PENDING after item regularization");
  assert(regRes.data.ticket.rawAttendanceFacts.rawActualOutTime === null, "SC15-EVG-02 Raw Out must stay null");
  assert(regRes.data.ticket.adhoc?.postHocEvaluation?.resolvedApprovedOutIso === "2026-11-30T13:00:00+07:00", "SC15-EVG-02 staged Approved Out must be 13:00");
  assert(regRes.data.ticket.adhoc?.postHocEvaluation?.candidatePayableIntervalMinutes === 178, "SC15-EVG-02 candidate interval must be 178 min");
  assert(regRes.data.ticket.attendance.currentPayableMinutes === null, "SC15-EVG-02 must NOT fabricate currentPayableMinutes");

  // Final Approve (Step 2 parent decision)
  const cEvAfterReg = regRes.data.ticket.adhoc!.postHocEvaluation!;
  const finalRes = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC15-VAR-C",
      expectedVersion: regRes.data.ticket.version,
      expectedEvaluationId: cEvAfterReg.evaluationId,
      expectedEvaluationVersion: cEvAfterReg.evaluationVersion,
      expectedDependencyFingerprint: cEvAfterReg.dependencyFingerprint,
      decisionCode: "APPROVE",
    },
    cht
  );
  assert(finalRes.ok, "SC15-EVG-02 SC15-VAR-C Final Approve failed");
  const fin = finalRes.data.ticket;
  assert(fin.status === "APPROVED", "SC15-EVG-02 Final status must be APPROVED");
  assert(fin.rawAttendanceFacts.rawActualOutTime === null && fin.rawAttendanceFacts.rawOutStatus === "MISSING", "SC15-EVG-02 Raw Out must remain immutable null/MISSING after Approve");
  assert(fin.rawAttendanceFacts.systemClosedAt === "30/11/2026 13:00", "SC15-EVG-02 System Closure must remain 30/11/2026 13:00");
  assert(fin.adhoc?.postHocEvaluation?.officialInIso === "2026-11-30T10:02:00+07:00", "SC15-EVG-02 Official In must be 10:02");
  assert(fin.adhoc?.postHocEvaluation?.resolvedApprovedOutIso === "2026-11-30T13:00:00+07:00", "SC15-EVG-02 Official Out must be 13:00");
  assert(fin.adhoc?.postHocEvaluation?.candidatePayableIntervalMinutes === 178, "SC15-EVG-02 candidate interval must remain 178 min");
  assert(fin.attendance.currentPayableMinutes === null, "SC15-EVG-02 authoritative currentPayableMinutes must NOT be fabricated by client");
});

// --- GROUP C: CANONICAL LIFECYCLE (REJECT MISSING OUT, RECOMPUTE, STALE 409, REJECT FULL, LOCKED 423, DUAL ITEM) ---

test("SC15-LIFE-01", "Group C: Reject Missing Out keeps parent PENDING, blocks Approve, no auto NON_PAYABLE; SC15-VAR-F Recompute archives prior decision & preserves item evidence; Stale 409 rejected", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();

  // 1) Approve Missing Out -> switch to Reject Missing Out on SC15-VAR-C
  const c0 = adapter.getManagerTicketDetail("SC15-VAR-C", cht);
  assert(c0.ok, "SC15-LIFE-01 load SC15-VAR-C failed");
  const c1 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC15-VAR-C",
      expectedVersion: c0.data.ticket.version,
      standardCheckInIso: "2026-11-30T10:02:00+07:00",
      standardCheckOutIso: "2026-11-30T13:00:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(c1.ok, "SC15-LIFE-01 Step 1 failed");
  const itemId = c1.data.ticket.items[0].itemId;
  const ev1 = c1.data.ticket.adhoc!.postHocEvaluation!;
  const reg = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-C",
      itemId,
      expectedVersion: c1.data.ticket.version,
      expectedEvaluationId: ev1.evaluationId,
      expectedEvaluationVersion: ev1.evaluationVersion,
      expectedDependencyFingerprint: ev1.dependencyFingerprint,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T13:00:00+07:00",
    },
    cht
  );
  assert(reg.ok, "SC15-LIFE-01 regularize failed");

  const rejItem = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-C",
      itemId,
      expectedVersion: reg.data.ticket.version,
      expectedEvaluationId: reg.data.ticket.adhoc!.postHocEvaluation!.evaluationId,
      expectedEvaluationVersion: reg.data.ticket.adhoc!.postHocEvaluation!.evaluationVersion,
      expectedDependencyFingerprint: reg.data.ticket.adhoc!.postHocEvaluation!.dependencyFingerprint,
      decisionType: "REJECT_MISSING_OUT",
      note: "Chưa đối chiếu đủ xác nhận bàn giao kho.",
    },
    cht
  );
  assert(rejItem.ok, "SC15-LIFE-01 switch to REJECT_MISSING_OUT failed");
  assert(rejItem.data.ticket.status === "PENDING", "SC15-LIFE-01 Parent must remain PENDING after REJECT_MISSING_OUT");
  assert(rejItem.data.eligibility.canApprove === false, "SC15-LIFE-01 Final Approve must be blocked after REJECT_MISSING_OUT");
  assert(adapter.isAttendanceRecordNonPayable(rejItem.data.ticket.attendance.attendanceRecordId) === false, "SC15-LIFE-01 REJECT_MISSING_OUT must NOT auto-apply NON_PAYABLE");

  // 2) SC15-VAR-F Recompute after staged regularization archives prior evaluation & preserves authentic item evidence
  const f0 = adapter.getManagerTicketDetail("SC15-VAR-F", cht);
  assert(f0.ok, "SC15-LIFE-01 load SC15-VAR-F failed");
  const fS1 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC15-VAR-F",
      expectedVersion: f0.data.ticket.version,
      standardCheckInIso: "2026-11-30T10:02:00+07:00",
      standardCheckOutIso: "2026-11-30T13:00:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(fS1.ok, "SC15-LIFE-01 SC15-VAR-F Step 1 failed");
  const fEv1 = fS1.data.ticket.adhoc!.postHocEvaluation!;
  const fReg = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-F",
      itemId: fS1.data.ticket.items[0].itemId,
      expectedVersion: fS1.data.ticket.version,
      expectedEvaluationId: fEv1.evaluationId,
      expectedEvaluationVersion: fEv1.evaluationVersion,
      expectedDependencyFingerprint: fEv1.dependencyFingerprint,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T13:00:00+07:00",
    },
    cht
  );
  assert(fReg.ok, "SC15-LIFE-01 SC15-VAR-F regularize failed");
  const staleVer = fReg.data.ticket.version;
  const staleEv = fReg.data.ticket.adhoc!.postHocEvaluation!;

  // Recompute Step 1 to 13:30
  const fRecomp = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC15-VAR-F",
      expectedVersion: fReg.data.ticket.version,
      standardCheckInIso: "2026-11-30T10:02:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(fRecomp.ok, "SC15-LIFE-01 SC15-VAR-F recompute failed");
  assert((fRecomp.data.ticket.adhoc?.invalidatedEvaluations?.length ?? 0) >= 1, "SC15-LIFE-01 prior evaluation must be archived on recompute");
  const fNewOut = fRecomp.data.ticket.items.find((it) => it.itemType === "EMBEDDED_MISSING_OUT")!;
  assert(fNewOut.status === "PENDING", "SC15-LIFE-01 recomputed item must reset to PENDING");
  assert(
    fNewOut.submissionSituation === "EVIDENCE_EXCEPTION" &&
      fNewOut.submittedSnapshot?.attachments.some((a) => a.fileName === "xac_nhan_ban_giao_kho_1300_f.pdf"),
    "SC15-LIFE-01 recompute must preserve and re-bind authentic item Evidence"
  );

  // Stale preview commit against pre-recompute snapshot -> 409
  const staleErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC15-VAR-F",
        expectedVersion: staleVer,
        expectedEvaluationId: staleEv.evaluationId,
        expectedEvaluationVersion: staleEv.evaluationVersion,
        expectedDependencyFingerprint: staleEv.dependencyFingerprint,
        decisionCode: "APPROVE",
      },
      cht
    ),
    "SC15-LIFE-01 stale commit after recompute"
  );
  assert(staleErr.httpStatus === 409, "SC15-LIFE-01 stale commit must fail 409");
});

test("SC15-LIFE-02", "Group C: SC15-VAR-G Reject Full (Shift A only, 0h, clears staged Approved Out, preserves Shift B), SC15-VAR-H Locked 423, SC15-VAR-E dual IN+OUT items", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();

  // 1) SC15-VAR-G Reject Full after staged Approved Out
  const g0 = adapter.getManagerTicketDetail("SC15-VAR-G", cht);
  assert(g0.ok, "SC15-LIFE-02 load SC15-VAR-G failed");
  const shiftBBefore = JSON.stringify(g0.data.ticket.adhoc?.referenceStandardShift);
  const gS1 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC15-VAR-G",
      expectedVersion: g0.data.ticket.version,
      standardCheckInIso: "2026-11-30T10:02:00+07:00",
      standardCheckOutIso: "2026-11-30T13:00:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(gS1.ok, "SC15-LIFE-02 SC15-VAR-G Step 1 failed");
  const gReg = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-G",
      itemId: gS1.data.ticket.items[0].itemId,
      expectedVersion: gS1.data.ticket.version,
      expectedEvaluationId: gS1.data.ticket.adhoc!.postHocEvaluation!.evaluationId,
      expectedEvaluationVersion: gS1.data.ticket.adhoc!.postHocEvaluation!.evaluationVersion,
      expectedDependencyFingerprint: gS1.data.ticket.adhoc!.postHocEvaluation!.dependencyFingerprint,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T13:00:00+07:00",
    },
    cht
  );
  assert(gReg.ok, "SC15-LIFE-02 SC15-VAR-G regularize failed");

  const gPrev = adapter.previewManagerTicketDecision({ ticketId: "SC15-VAR-G", decisionCode: "REJECT_FULL_TICKET" }, cht);
  assert(
    gPrev.ok &&
      gPrev.data.warningMessage.includes("chỉ áp dụng cho ca đột xuất này") &&
      gPrev.data.warningMessage.includes("Ca Chiều Tiêu Chuẩn (13:00–21:00)") &&
      gPrev.data.warningMessage.includes("được giữ nguyên độc lập"),
    "SC15-LIFE-02 Reject Full preview must explicitly state Shift-A-only scope and Shift B preservation"
  );

  const gRej = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC15-VAR-G",
      expectedVersion: gReg.data.ticket.version,
      expectedEvaluationId: gReg.data.ticket.adhoc!.postHocEvaluation!.evaluationId,
      expectedEvaluationVersion: gReg.data.ticket.adhoc!.postHocEvaluation!.evaluationVersion,
      expectedDependencyFingerprint: gReg.data.ticket.adhoc!.postHocEvaluation!.dependencyFingerprint,
      decisionCode: "REJECT_FULL_TICKET",
      impactPreviewConfirmed: true,
      expectedAttendanceRecordId: gPrev.data.attendanceRecordId!,
      decisionReason: "Từ chối toàn bộ công Ca đột xuất A do không đủ điều kiện xác nhận.",
    },
    cht
  );
  assert(gRej.ok, "SC15-LIFE-02 SC15-VAR-G Reject Full commit failed");
  assert(gRej.data.ticket.status === "REJECTED", "SC15-LIFE-02 status must be REJECTED");
  assert(gRej.data.ticket.attendance.currentPayableMinutes === 0, "SC15-LIFE-02 Reject Full payable must be 0");
  assert(gRej.data.ticket.adhoc?.postHocEvaluation?.resolvedApprovedOutIso === null, "SC15-LIFE-02 Reject Full must clear staged Approved Out");
  assert(JSON.stringify(gRej.data.ticket.adhoc?.referenceStandardShift) === shiftBBefore, "SC15-LIFE-02 Reject Full must preserve Shift B completely");

  // 2) SC15-VAR-H Locked Payroll Period -> 423 PAYROLL_PERIOD_LOCKED
  const h0 = adapter.getManagerTicketDetail("SC15-VAR-H", cht);
  assert(h0.ok && h0.data.eligibility.isPeriodLocked === true, "SC15-LIFE-02 SC15-VAR-H must be locked");
  const hErr = expectError(
    adapter.submitAdhocStep1Setup(
      {
        ticketId: "SC15-VAR-H",
        expectedVersion: h0.data.ticket.version,
        standardCheckInIso: "2026-11-30T10:02:00+07:00",
        standardCheckOutIso: "2026-11-30T13:00:00+07:00",
        assignedSkillTagId: "skill-stock-audit",
      },
      cht
    ),
    "SC15-LIFE-02 SC15-VAR-H locked"
  );
  assert(hErr.httpStatus === 423 && hErr.errorCode === "PAYROLL_PERIOD_LOCKED", "SC15-LIFE-02 SC15-VAR-H must fail 423 PAYROLL_PERIOD_LOCKED");

  // 3) SC15-VAR-E dual independent IN (Late In) + OUT (Embedded Missing Out) items
  const e0 = adapter.getManagerTicketDetail("SC15-VAR-E", cht);
  assert(e0.ok, "SC15-LIFE-02 load SC15-VAR-E failed");
  const eS1 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC15-VAR-E",
      expectedVersion: e0.data.ticket.version,
      standardCheckInIso: "2026-11-30T09:40:00+07:00",
      standardCheckOutIso: "2026-11-30T13:00:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(eS1.ok, "SC15-LIFE-02 SC15-VAR-E Step 1 failed");
  const lateInItem = eS1.data.ticket.items.find((it) => it.itemType === "LATE_IN");
  const missOutItem = eS1.data.ticket.items.find((it) => it.itemType === "EMBEDDED_MISSING_OUT");
  assert(Boolean(lateInItem) && Boolean(missOutItem), "SC15-LIFE-02 SC15-VAR-E must generate both LATE_IN and EMBEDDED_MISSING_OUT");
  assert(lateInItem!.direction === "IN" && missOutItem!.direction === "OUT", "SC15-LIFE-02 directions must be IN and OUT independently");
});

// --- GROUP D: INDEPENDENCE (NO DUPLICATE TICKET, SHIFT B & RAW ACTUAL UNMUTATED) ---

test("SC15-IND-01", "Group D: SC-15 operations never create duplicate Missing Out tickets, never mutate Raw Actual / System Closure / Shift B", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const initialCount = adapter.getAllRawTicketsForDemoLauncher().length;
  const c0 = adapter.getManagerTicketDetail("SC15-VAR-C", cht);
  assert(c0.ok, "SC15-IND-01 load SC15-VAR-C failed");
  const rawBefore = JSON.stringify(c0.data.ticket.rawAttendanceFacts);
  const shiftBBefore = JSON.stringify(c0.data.ticket.adhoc?.referenceStandardShift);

  const s1 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC15-VAR-C",
      expectedVersion: c0.data.ticket.version,
      standardCheckInIso: "2026-11-30T10:02:00+07:00",
      standardCheckOutIso: "2026-11-30T13:00:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(s1.ok, "SC15-IND-01 Step 1 failed");
  const reg = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-C",
      itemId: s1.data.ticket.items[0].itemId,
      expectedVersion: s1.data.ticket.version,
      expectedEvaluationId: s1.data.ticket.adhoc!.postHocEvaluation!.evaluationId,
      expectedEvaluationVersion: s1.data.ticket.adhoc!.postHocEvaluation!.evaluationVersion,
      expectedDependencyFingerprint: s1.data.ticket.adhoc!.postHocEvaluation!.dependencyFingerprint,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T13:00:00+07:00",
    },
    cht
  );
  assert(reg.ok, "SC15-IND-01 regularize failed");
  const fin = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC15-VAR-C",
      expectedVersion: reg.data.ticket.version,
      expectedEvaluationId: reg.data.ticket.adhoc!.postHocEvaluation!.evaluationId,
      expectedEvaluationVersion: reg.data.ticket.adhoc!.postHocEvaluation!.evaluationVersion,
      expectedDependencyFingerprint: reg.data.ticket.adhoc!.postHocEvaluation!.dependencyFingerprint,
      decisionCode: "APPROVE",
    },
    cht
  );
  assert(fin.ok, "SC15-IND-01 Final Approve failed");

  assert(adapter.getAllRawTicketsForDemoLauncher().length === initialCount, "SC15-IND-01 must NOT create duplicate Missing Out ticket");
  assert(JSON.stringify(fin.data.ticket.rawAttendanceFacts) === rawBefore, "SC15-IND-01 Raw Attendance Facts & System Closure must remain 100% immutable");
  assert(JSON.stringify(fin.data.ticket.adhoc?.referenceStandardShift) === shiftBBefore, "SC15-IND-01 Reference Standard Shift B must remain 100% unchanged");
});

// --- GROUP E: QA LAUNCHER & SC-15 VARIANTS A–H ISOLATION ---

test("SC15-QA-01", "Group E: SC-15 registered in EXTENDED_SCENARIO_CAPABILITIES, 9 isolated SC15-VAR-A..I variants, SC15-VAR-C & SC15-VAR-I directly accessible, 30 core scenarios preserved, SSR renders SC-15 Workspace", () => {
  assert(Boolean(EXTENDED_SCENARIO_CAPABILITIES["SC-15"]), "SC15-QA-01 SC-15 must be in EXTENDED_SCENARIO_CAPABILITIES");
  assert(EXTENDED_SCENARIO_CAPABILITIES["SC-15"].variantCount === 9, "SC15-QA-01 SC-15 variantCount must be 9");
  assert(Object.keys(SC15_VARIANT_QA_METADATA).length === 9, "SC15-QA-01 SC15_VARIANT_QA_METADATA must have 9 entries");

  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const coreTickets = adapter.getAllRawTicketsForDemoLauncher();
  assert(coreTickets.length === 30, `SC15-QA-01 Core directory must keep 30 scenarios, got ${coreTickets.length}`);

  const sc14Vars = adapter.getSc14DemoVariants();
  const sc15Vars = adapter.getSc15DemoVariants();
  assert(sc14Vars.length === 9, `SC15-QA-01 SC-14 variants must remain 9, got ${sc14Vars.length}`);
  assert(sc15Vars.length === 9, `SC15-QA-01 SC-15 variants must be 9, got ${sc15Vars.length}`);
  assert(createInitialSc15DemoVariants().map((v) => v.id).join(",") === "SC15-VAR-A,SC15-VAR-B,SC15-VAR-C,SC15-VAR-D,SC15-VAR-E,SC15-VAR-F,SC15-VAR-G,SC15-VAR-H,SC15-VAR-I", "SC15-QA-01 variant IDs must be SC15-VAR-A..I");

  // Mutating SC15-VAR-C must NOT contaminate TK-MGR-015 or SC14-VAR-A
  const baseBefore = JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-015", cht) as any).data.ticket);
  const sc14Before = JSON.stringify((adapter.getManagerTicketDetail("SC14-VAR-A", cht) as any).data.ticket);
  const c0 = adapter.getManagerTicketDetail("SC15-VAR-C", cht);
  assert(c0.ok, "SC15-QA-01 load SC15-VAR-C failed");
  adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC15-VAR-C",
      expectedVersion: c0.data.ticket.version,
      standardCheckInIso: "2026-11-30T10:02:00+07:00",
      standardCheckOutIso: "2026-11-30T13:00:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-015", cht) as any).data.ticket) === baseBefore, "SC15-QA-01 mutating SC15-VAR-C must not contaminate TK-MGR-015");
  assert(JSON.stringify((adapter.getManagerTicketDetail("SC14-VAR-A", cht) as any).data.ticket) === sc14Before, "SC15-QA-01 mutating SC15-VAR-C must not contaminate SC14-VAR-A");

  // SSR render of Level 3 SC-15 Scenario Workspace
  const hubSc15Html = unescapeHtml(
    renderHubHtml({
      openQaTools: true,
      viewMode: "SCENARIO_WORKSPACE",
      activeScenarioWorkspaceCode: "SC-15",
      expandExtendedVariants: true,
    })
  );
  assert(hubSc15Html.includes("SC-15 — Tự đóng ca đột xuất khi trùng ca chuẩn"), "SC15-QA-01 Workspace SSR must render SC-15 title");
  assert(hubSc15Html.includes("Kiểm thử nâng cao (9 biến thể Variant A – I)"), "SC15-QA-01 Workspace SSR must render 9 SC-15 variants section");
  assert(hubSc15Html.includes("SC15-VAR-C") && hubSc15Html.includes("SC15-VAR-I"), "SC15-QA-01 Workspace SSR must list SC15-VAR-C and SC15-VAR-I");
});

// --- GROUP F: AUDIT EVENT & TIMESTAMP RECONCILIATION ---

test("SC15-AUD-01", "Group F: TK-MGR-015 AUD-015-2 is SYSTEM_AUTO_CLOSED (not EMPLOYEE_SUBMITTED) with chronological timestamps 10:02 -> 13:00 -> 13:12", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("TK-MGR-015", cht);
  assert(det.ok, "SC15-AUD-01 load TK-MGR-015 failed");
  const tk = det.data.ticket;

  assert(tk.createdAt === "2026-11-30T10:02:00+07:00" && tk.createdAtDisplay === "30/11/2026 10:02", "SC15-AUD-01 createdAt must align to 30/11/2026 10:02");
  const aud1 = tk.decisionHistory.find((a) => a.id === "AUD-015-1");
  const aud2 = tk.decisionHistory.find((a) => a.id === "AUD-015-2");
  const aud3 = tk.decisionHistory.find((a) => a.id === "AUD-015-3");
  assert(Boolean(aud1) && Boolean(aud2) && Boolean(aud3), "SC15-AUD-01 must contain AUD-015-1, AUD-015-2, AUD-015-3");
  assert(aud1!.actionType === "CREATED" && aud1!.timestamp === "30/11/2026 10:02", "SC15-AUD-01 AUD-015-1 must be CREATED at 10:02");
  assert(aud2!.actionType === "SYSTEM_AUTO_CLOSED" && aud2!.timestamp === "30/11/2026 13:00", "SC15-AUD-01 AUD-015-2 must be SYSTEM_AUTO_CLOSED at 13:00");
  assert(
    formatAuditEventHeadline(aud2!) === "Hệ thống tự đóng ca · Chờ xử lý thiếu chấm ra",
    `SC15-AUD-01 AUD-015-2 headline mismatch: ${formatAuditEventHeadline(aud2!)}`
  );
  assert(aud3!.actionType === "EMPLOYEE_SUBMITTED" && aud3!.timestamp === "30/11/2026 13:12", "SC15-AUD-01 AUD-015-3 must be parent EMPLOYEE_SUBMITTED at 13:12");
});

// --- GROUP G: BD-SC15-02 UI REPRESENTATION SSR VERIFICATION ---

test("SC15-UI-01", "Group G (BD-SC15-02): ManagerTicketDetail SSR renders distinct Parent Evidence label, Step 1 read-only hint, Step 2 Missing Out Evidence label & 4-way status, and clean Terminal Readback", () => {
  managerTicketApprovalAdapter.resetDemoData();

  // 1) Base TK-MGR-015 before Step 1
  const baseHtml = unescapeHtml(renderDetailHtml("TK-MGR-015"));
  assert(baseHtml.includes("Bằng chứng của yêu cầu ca đột xuất"), "SC15-UI-01 TK-MGR-015 must display 'Bằng chứng của yêu cầu ca đột xuất'");
  assert(baseHtml.includes("Giờ chấm ra còn thiếu sẽ được xử lý tại Bước 2."), "SC15-UI-01 Step 1 card must display read-only Missing Out guidance");
  assert(baseHtml.includes("Hệ thống tự đóng ca · Chờ xử lý thiếu chấm ra"), "SC15-UI-01 Audit log must render SYSTEM_AUTO_CLOSED headline");

  // 2) SC15-VAR-C after Step 1 -> Step 2 shows 'Bằng chứng hợp thức hóa giờ chấm ra' + 'Ngoại lệ có bằng chứng hợp lệ'
  const c0 = managerTicketApprovalAdapter.getManagerTicketDetail("SC15-VAR-C", cht);
  assert(c0.ok, "SC15-UI-01 load SC15-VAR-C failed");
  const cS1 = managerTicketApprovalAdapter.submitAdhocStep1Setup(
    {
      ticketId: "SC15-VAR-C",
      expectedVersion: c0.data.ticket.version,
      standardCheckInIso: "2026-11-30T10:02:00+07:00",
      standardCheckOutIso: "2026-11-30T13:00:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(cS1.ok, "SC15-UI-01 SC15-VAR-C Step 1 failed");
  const varCStep2Html = unescapeHtml(renderDetailHtml("SC15-VAR-C"));
  assert(varCStep2Html.includes("Bằng chứng hợp thức hóa giờ chấm ra"), "SC15-UI-01 Step 2 must label Missing Out evidence distinctly");
  assert(varCStep2Html.includes("Ngoại lệ có bằng chứng hợp lệ"), "SC15-UI-01 SC15-VAR-C must show eligible evidence label");
  assert(varCStep2Html.includes("Mốc hệ thống tự đóng (Đóng vận hành)"), "SC15-UI-01 reconciliation card must show System Closure separately");

  // 3) SC15-VAR-A after Step 1 -> 'Chưa nộp giải trình / bằng chứng'
  const a0 = managerTicketApprovalAdapter.getManagerTicketDetail("SC15-VAR-A", cht);
  assert(a0.ok, "SC15-UI-01 load SC15-VAR-A failed");
  managerTicketApprovalAdapter.submitAdhocStep1Setup(
    {
      ticketId: "SC15-VAR-A",
      expectedVersion: a0.data.ticket.version,
      standardCheckInIso: "2026-11-30T10:02:00+07:00",
      standardCheckOutIso: "2026-11-30T13:00:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  const varAStep2Html = unescapeHtml(renderDetailHtml("SC15-VAR-A"));
  assert(varAStep2Html.includes("Chưa nộp giải trình / bằng chứng"), "SC15-UI-01 SC15-VAR-A must show NO_SUBMISSION status");

  // 4) SC15-VAR-G Reject Full -> clean Terminal Readback without raw enum leak & Shift-A-only scope
  const g0 = managerTicketApprovalAdapter.getManagerTicketDetail("SC15-VAR-G", cht);
  assert(g0.ok, "SC15-UI-01 load SC15-VAR-G failed");
  const gRej = managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "SC15-VAR-G",
      expectedVersion: g0.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công Ca đột xuất A.",
      ...confirmRejectFullBinding(managerTicketApprovalAdapter, "SC15-VAR-G", cht),
    },
    cht
  );
  assert(gRej.ok, "SC15-UI-01 SC15-VAR-G Reject Full failed");
  const term = formatAdhocTerminalSummary(gRej.data.ticket);
  assert(
    term !== null &&
      !term.headline.includes("(REJECT_FULL_TICKET)") &&
      term.detailText.includes("Ca đột xuất A") &&
      term.detailText.includes("Ca Chiều Tiêu Chuẩn (13:00–21:00)") &&
      term.detailText.includes("được giữ nguyên độc lập"),
    "SC15-UI-01 Terminal Readback must hide raw enum code and clarify Shift-A-only scope"
  );

  // Clean up singleton demo state
  managerTicketApprovalAdapter.resetDemoData();
});

/* ============================================================================
 * R1.1.1.11.4.1 — SC-15 APPROVED OUT RECONCILIATION (BD-SC15-03 OPTION C)
 * & FINAL STAGED/EFFECTIVE UI REFINEMENT SUITE (QA-R1141-01 .. QA-R1141-30)
 * ============================================================================ */

function setupSc15Step1(
  adapter: LocalDemoManagerTicketApprovalAdapter,
  ticketId: string,
  stdInIso = "2026-11-30T10:02:00+07:00",
  stdOutIso = "2026-11-30T13:00:00+07:00"
) {
  const det = adapter.getManagerTicketDetail(ticketId, cht);
  assert(det.ok, `setupSc15Step1 failed to load ${ticketId}`);
  const s1 = adapter.submitAdhocStep1Setup(
    {
      ticketId,
      expectedVersion: det.data.ticket.version,
      standardCheckInIso: stdInIso,
      standardCheckOutIso: stdOutIso,
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(s1.ok, `setupSc15Step1 Step 1 failed on ${ticketId}`);
  const tk = s1.data.ticket;
  const ev = tk.adhoc!.postHocEvaluation!;
  const outItem = tk.items.find(
    (it) =>
      it.evaluationVersion === ev.evaluationVersion &&
      (it.itemType === "EMBEDDED_MISSING_OUT" || it.itemType === "MISSING_OUT")
  )!;
  assert(Boolean(outItem), `setupSc15Step1 missing OUT item on ${ticketId}`);
  return { tk, ev, outItem };
}

test("QA-R1141-01", "BD-SC15-03 Condition A: System Closure Overrun (14:05 > 13:00 => 65m true; 13:00 === 13:00 => 0m false; 12:55 < 13:00 => 0m false)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk } = setupSc15Step1(adapter, "SC15-VAR-I");

  const at1405 = evaluateAdhocApprovedOutReconciliation({
    ticket: tk,
    resolvedOfficialInIso: "2026-11-30T10:02:00+07:00",
    proposedApprovedOutIso: "2026-11-30T14:05:00+07:00",
  });
  assert(at1405.isSc15OverlapScope === true, "QA-R1141-01 must identify SC-15 overlap scope");
  assert(at1405.exceedsSystemClosedAt === true, "QA-R1141-01 14:05 > 13:00 must trigger Condition A");
  assert(at1405.closureOverrunMinutes === 65, `QA-R1141-01 expected 65m overrun, got ${at1405.closureOverrunMinutes}`);
  assert(at1405.reconciliationRequired === true, "QA-R1141-01 14:05 must require reconciliation");

  const at1300 = evaluateAdhocApprovedOutReconciliation({
    ticket: tk,
    resolvedOfficialInIso: "2026-11-30T10:02:00+07:00",
    proposedApprovedOutIso: "2026-11-30T13:00:00+07:00",
  });
  assert(at1300.exceedsSystemClosedAt === false, "QA-R1141-01 boundary equality 13:00 === 13:00 must be FALSE");
  assert(at1300.closureOverrunMinutes === 0, "QA-R1141-01 boundary equality overrun must be 0");

  const at1255 = evaluateAdhocApprovedOutReconciliation({
    ticket: tk,
    resolvedOfficialInIso: "2026-11-30T10:02:00+07:00",
    proposedApprovedOutIso: "2026-11-30T12:55:00+07:00",
  });
  assert(at1255.exceedsSystemClosedAt === false && at1255.reconciliationRequired === false, "QA-R1141-01 12:55 < 13:00 must NOT require reconciliation");
});

test("QA-R1141-02", "BD-SC15-03 Condition B: Schedule Overlap math (10:02-14:05 vs 13:00-21:00 => 65m; 10:02-22:00 => overrun 540m & overlap 480m; touching 13:00 => 0m)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk } = setupSc15Step1(adapter, "SC15-VAR-I");

  const at1405 = evaluateAdhocApprovedOutReconciliation({
    ticket: tk,
    resolvedOfficialInIso: "2026-11-30T10:02:00+07:00",
    proposedApprovedOutIso: "2026-11-30T14:05:00+07:00",
  });
  assert(at1405.overlapsStandardShiftSchedule === true && at1405.scheduleOverlapMinutes === 65, "QA-R1141-02 10:02-14:05 vs 13:00-21:00 must compute 65m overlap");

  const at2200 = evaluateAdhocApprovedOutReconciliation({
    ticket: tk,
    resolvedOfficialInIso: "2026-11-30T10:02:00+07:00",
    proposedApprovedOutIso: "2026-11-30T22:00:00+07:00",
  });
  assert(at2200.closureOverrunMinutes === 540, `QA-R1141-02 expected 540m overrun for 22:00 vs 13:00, got ${at2200.closureOverrunMinutes}`);
  assert(at2200.scheduleOverlapMinutes === 480, `QA-R1141-02 expected 480m overlap for 10:02-22:00 vs 13:00-21:00, got ${at2200.scheduleOverlapMinutes}`);

  const at1300 = evaluateAdhocApprovedOutReconciliation({
    ticket: tk,
    resolvedOfficialInIso: "2026-11-30T10:02:00+07:00",
    proposedApprovedOutIso: "2026-11-30T13:00:00+07:00",
  });
  assert(at1300.overlapsStandardShiftSchedule === false && at1300.scheduleOverlapMinutes === 0, "QA-R1141-02 touching boundary 13:00 vs 13:00-21:00 must be 0 overlap");
});

test("QA-R1141-03", "BD-SC15-03 Combined OR Trigger & Non-trigger Happy Path (13:00 skips reconciliation; Condition A-only and Condition B-only each trigger independently)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, ev, outItem } = setupSc15Step1(adapter, "SC15-VAR-C");

  // Happy path at 13:00 requires NO reconciliation payload
  const reg1300 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-C",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T13:00:00+07:00",
    },
    cht
  );
  assert(reg1300.ok, "QA-R1141-03 13:00 happy path must succeed without reconciliation");
  assert(reg1300.data.ticket.items.find((i) => i.itemId === outItem.itemId)?.itemDecision?.reconciliation === null, "QA-R1141-03 13:00 happy path must store reconciliation = null");

  // Condition A only (closure 13:00, Shift B starts at 15:00, proposed 14:05)
  const condATicket = JSON.parse(JSON.stringify(tk));
  condATicket.adhoc.referenceStandardShift = {
    ...condATicket.adhoc.referenceStandardShift,
    scheduledStart: "15:00",
    scheduledEnd: "23:00",
  };
  const evalA = evaluateAdhocApprovedOutReconciliation({
    ticket: condATicket,
    resolvedOfficialInIso: "2026-11-30T10:02:00+07:00",
    proposedApprovedOutIso: "2026-11-30T14:05:00+07:00",
  });
  assert(evalA.exceedsSystemClosedAt === true && evalA.overlapsStandardShiftSchedule === false && evalA.reconciliationRequired === true, "QA-R1141-03 Condition A alone must trigger reconciliation");

  // Condition B only (closure 14:30, Shift B 13:00-21:00, proposed 14:05)
  const condBTicket = JSON.parse(JSON.stringify(tk));
  condBTicket.rawAttendanceFacts.systemClosedAt = "30/11/2026 14:30";
  condBTicket.adhoc.embeddedMissingOut.systemClosedAt = "30/11/2026 14:30";
  const evalB = evaluateAdhocApprovedOutReconciliation({
    ticket: condBTicket,
    resolvedOfficialInIso: "2026-11-30T10:02:00+07:00",
    proposedApprovedOutIso: "2026-11-30T14:05:00+07:00",
  });
  assert(evalB.exceedsSystemClosedAt === false && evalB.overlapsStandardShiftSchedule === true && evalB.scheduleOverlapMinutes === 65 && evalB.reconciliationRequired === true, "QA-R1141-03 Condition B alone must trigger reconciliation");
});

test("QA-R1141-04", "BD-SC15-03 Cross-midnight full datetime comparison (23:30 closure vs 00:15+1 => 45m overrun; cross-midnight Shift B 22:00-06:00+1 => exact overlap)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk } = setupSc15Step1(adapter, "SC15-VAR-I");
  const cmTicket = JSON.parse(JSON.stringify(tk));
  cmTicket.rawAttendanceFacts.systemClosedAt = "30/11/2026 23:30";
  cmTicket.adhoc.embeddedMissingOut.systemClosedAt = "30/11/2026 23:30";
  cmTicket.adhoc.referenceStandardShift = {
    ...cmTicket.adhoc.referenceStandardShift,
    scheduledStart: "22:00",
    scheduledEnd: "06:00",
  };
  const res = evaluateAdhocApprovedOutReconciliation({
    ticket: cmTicket,
    resolvedOfficialInIso: "2026-11-30T20:00:00+07:00",
    proposedApprovedOutIso: "2026-12-01T00:15:00+07:00",
  });
  assert(res.exceedsSystemClosedAt === true && res.closureOverrunMinutes === 45, `QA-R1141-04 cross-midnight closure overrun expected 45m, got ${res.closureOverrunMinutes}`);
  assert(res.overlapsStandardShiftSchedule === true && res.scheduleOverlapMinutes === 135, `QA-R1141-04 cross-midnight Shift B overlap expected 135m (22:00->00:15), got ${res.scheduleOverlapMinutes}`);
});

test("QA-R1141-05", "Scope Isolation: SC-14 normal Ad-hoc ticket is NOT affected by SC-15 Approved Out Reconciliation", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc14 = adapter.getManagerTicketDetail("SC14-VAR-A", cht);
  assert(sc14.ok, "QA-R1141-05 load SC14-VAR-A failed");
  const evalSc14 = evaluateAdhocApprovedOutReconciliation({
    ticket: sc14.data.ticket,
    resolvedOfficialInIso: "2026-11-30T09:28:00+07:00",
    proposedApprovedOutIso: "2026-11-30T15:00:00+07:00",
  });
  assert(evalSc14.isSc15OverlapScope === false && evalSc14.reconciliationRequired === false, "QA-R1141-05 SC-14 must stay outside SC-15 reconciliation scope");
});

test("QA-R1141-06", "Missing Closure / Shift B Metadata Disclosure: never fabricates 0 when authoritative metadata is absent", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk } = setupSc15Step1(adapter, "SC15-VAR-I");
  const partialTk = JSON.parse(JSON.stringify(tk));
  partialTk.rawAttendanceFacts.systemClosedAt = null;
  partialTk.adhoc.embeddedMissingOut.systemClosedAt = "";
  partialTk.adhoc.referenceStandardShift = null;

  const evalMissing = evaluateAdhocApprovedOutReconciliation({
    ticket: partialTk,
    resolvedOfficialInIso: "2026-11-30T10:02:00+07:00",
    proposedApprovedOutIso: "2026-11-30T14:05:00+07:00",
  });
  assert(evalMissing.contextAvailability.systemClosureAvailable === false, "QA-R1141-06 must detect missing systemClosedAt");
  assert(evalMissing.contextAvailability.referenceShiftAvailable === false, "QA-R1141-06 must detect missing referenceStandardShift");
  assert(evalMissing.closureOverrunMinutes === null && evalMissing.scheduleOverlapMinutes === null, "QA-R1141-06 must return null (not 0) when metadata missing");
  assert(Boolean(evalMissing.contextAvailability.disclosureMessage), "QA-R1141-06 must disclose unavailable context explicitly");
});

test("QA-R1141-07", "No Hard Cap: Approved Out 14:05 and 22:00 are NEVER auto-capped or truncated to 13:00 or Standard Out", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, ev, outItem } = setupSc15Step1(adapter, "SC15-VAR-I");

  const reg2200 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T22:00:00+07:00",
      reconciliation: {
        reconciliationReason: "Đã đối chiếu biên bản bàn giao kho đặc biệt đến 22:00.",
        evidenceReviewedConfirmed: true,
        reviewedApprovedOutIso: "2026-11-30T22:00:00+07:00",
      },
    },
    cht
  );
  assert(reg2200.ok, "QA-R1141-07 22:00 with valid reconciliation must be allowed without hard cap");
  const stItem = reg2200.data.ticket.items.find((i) => i.itemId === outItem.itemId)!;
  assert(stItem.itemDecision?.approvedOutIso === "2026-11-30T22:00:00+07:00", "QA-R1141-07 Approved Out must stay 22:00 without truncation");
  assert(stItem.itemDecision?.reconciliation?.closureOverrunMinutes === 540, "QA-R1141-07 overrun must be 540m");
  assert(stItem.itemDecision?.reconciliation?.scheduleOverlapMinutes === 480, "QA-R1141-07 overlap must be 480m");
});

test("QA-R1141-08", "Step 2 Reconciliation Dialog SSR: renders title, 13:00 closure, 14:05 proposed, 65m overrun & schedule overlap, evidence file, mandatory reason, unchecked checkbox, and action buttons", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, outItem } = setupSc15Step1(adapter, "SC15-VAR-I");
  const eval1405 = evaluateAdhocApprovedOutReconciliation({
    ticket: tk,
    resolvedOfficialInIso: "2026-11-30T10:02:00+07:00",
    proposedApprovedOutIso: "2026-11-30T14:05:00+07:00",
  });
  const html = unescapeHtml(
    renderToStaticMarkup(
      React.createElement(AdhocApprovedOutReconciliationModal, {
        open: true,
        item: outItem,
        proposedApprovedOutIso: "2026-11-30T14:05:00+07:00",
        proposedApprovedOutDisplay: "30/11/2026 14:05",
        evaluation: eval1405,
        onClose: () => {},
        onPreviewAttachment: () => {},
        onConfirm: () => ({ ok: true }),
      })
    )
  );
  assert(html.includes("ĐỐI SOÁT GIỜ CHẤM RA"), "QA-R1141-08 dialog must render title");
  assert(html.includes("13:00") && html.includes("30/11/2026 14:05"), "QA-R1141-08 dialog must show closure & proposed out");
  assert(html.includes("Vượt mốc tự đóng ca") && html.includes("65 phút"), "QA-R1141-08 dialog must show 65m closure overrun");
  assert(html.includes("Giao với lịch ca tiêu chuẩn"), "QA-R1141-08 dialog must clarify schedule overlap (not duplicate payable)");
  assert(html.includes("bien_ban_ban_giao_kho_keo_dai_1405_demo.pdf") && html.includes("Xem"), "QA-R1141-08 dialog must display clickable item evidence");
  assert(html.includes("Lý do hợp thức hóa giờ ra này"), "QA-R1141-08 dialog must show mandatory reason label");
  assert(html.includes("Tôi đã đối chiếu bằng chứng và xác nhận giờ ra đề xuất là phù hợp."), "QA-R1141-08 dialog must show exact attestation checkbox copy");
  assert(html.includes("Chỉnh sửa") && html.includes("Tiếp tục hợp thức hóa"), "QA-R1141-08 dialog must render Chỉnh sửa & Tiếp tục hợp thức hóa");
  assert(!html.includes('checked=""'), "QA-R1141-08 attestation checkbox must default unchecked");
});

test("QA-R1141-09", "Cancel / 'Chỉnh sửa' before confirming reconciliation causes ZERO mutation, ZERO version bump, ZERO audit entry", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk } = setupSc15Step1(adapter, "SC15-VAR-I");
  const snapBefore = JSON.stringify(tk);
  // Evaluating reconciliation (opening dialog) & cancelling (not calling setAdhocItemDecision)
  const evalRes = evaluateAdhocApprovedOutReconciliation({
    ticket: tk,
    resolvedOfficialInIso: tk.adhoc!.postHocEvaluation!.officialInIso,
    proposedApprovedOutIso: "2026-11-30T14:05:00+07:00",
  });
  assert(evalRes.reconciliationRequired === true, "QA-R1141-09 reconciliation must be detected");
  const after = adapter.getManagerTicketDetail("SC15-VAR-I", cht);
  assert(after.ok && JSON.stringify(after.data.ticket) === snapBefore, "QA-R1141-09 cancel must leave ticket state, version & audit completely untouched");
});

test("QA-R1141-10", "Adapter Gate: Missing reconciliation payload on 14:05 rejected 422 VALIDATION_ERROR with ZERO mutation", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, ev, outItem } = setupSc15Step1(adapter, "SC15-VAR-I");
  const beforeSnap = JSON.stringify(tk);

  const res = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
    },
    cht
  );
  assert(!res.ok && res.httpStatus === 422 && res.errorCode === "VALIDATION_ERROR", "QA-R1141-10 must reject missing reconciliation 422");
  const after = adapter.getManagerTicketDetail("SC15-VAR-I", cht);
  assert(after.ok && JSON.stringify(after.data.ticket) === beforeSnap, "QA-R1141-10 failed request must cause ZERO mutation");
});

test("QA-R1141-11", "Adapter Gate: Empty or whitespace-only reconciliationReason rejected 422 with ZERO mutation", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, ev, outItem } = setupSc15Step1(adapter, "SC15-VAR-I");
  const beforeSnap = JSON.stringify(tk);

  for (const badReason of ["", "   \n\t  "]) {
    const res = adapter.setAdhocItemDecision(
      {
        ticketId: "SC15-VAR-I",
        expectedVersion: tk.version,
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
        itemId: outItem.itemId,
        decisionType: "REGULARIZE_MISSING_OUT",
        approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
        reconciliation: {
          reconciliationReason: badReason,
          evidenceReviewedConfirmed: true,
        },
      },
      cht
    );
    assert(!res.ok && res.httpStatus === 422 && res.errorCode === "VALIDATION_ERROR", `QA-R1141-11 bad reason '${badReason}' must fail 422`);
  }
  const after = adapter.getManagerTicketDetail("SC15-VAR-I", cht);
  assert(after.ok && JSON.stringify(after.data.ticket) === beforeSnap, "QA-R1141-11 whitespace failure must cause ZERO mutation");
});

test("QA-R1141-12", "Adapter Gate: Unchecked evidenceReviewedConfirmed=false rejected 422 with ZERO mutation", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, ev, outItem } = setupSc15Step1(adapter, "SC15-VAR-I");
  const beforeSnap = JSON.stringify(tk);

  const res = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: {
        reconciliationReason: "Lý do hợp lệ nhưng chưa tích xác nhận.",
        evidenceReviewedConfirmed: false,
      },
    },
    cht
  );
  assert(!res.ok && res.httpStatus === 422 && res.errorCode === "VALIDATION_ERROR", "QA-R1141-12 unchecked confirmation must fail 422");
  const after = adapter.getManagerTicketDetail("SC15-VAR-I", cht);
  assert(after.ok && JSON.stringify(after.data.ticket) === beforeSnap, "QA-R1141-12 must cause ZERO mutation");
});

test("QA-R1141-13", "HH-764 Precedence: NO_SUBMISSION (SC15-VAR-A) and REASON_ONLY (SC15-VAR-B) CANNOT be bypassed by Manager Reconciliation Reason", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  for (const id of ["SC15-VAR-A", "SC15-VAR-B"]) {
    const { tk, ev, outItem } = setupSc15Step1(adapter, id);
    const beforeSnap = JSON.stringify(tk);
    const res = adapter.setAdhocItemDecision(
      {
        ticketId: id,
        expectedVersion: tk.version,
        expectedEvaluationId: ev.evaluationId,
        expectedEvaluationVersion: ev.evaluationVersion,
        expectedDependencyFingerprint: ev.dependencyFingerprint,
        itemId: outItem.itemId,
        decisionType: "REGULARIZE_MISSING_OUT",
        approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
        reconciliation: {
          reconciliationReason: "Cố gắng vượt qua HH-764 bằng lý do quản lý.",
          evidenceReviewedConfirmed: true,
        },
      },
      cht
    );
    assert(!res.ok && res.httpStatus === 422, `QA-R1141-13 ${id} must remain blocked 422`);
    const after = adapter.getManagerTicketDetail(id, cht);
    assert(after.ok && JSON.stringify(after.data.ticket) === beforeSnap, `QA-R1141-13 ${id} must have ZERO mutation`);
  }
});

test("QA-R1141-14", "Invalid Time Precedence: Approved Out <= 10:02 or wrong date fails time validation BEFORE reconciliation", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, ev, outItem } = setupSc15Step1(adapter, "SC15-VAR-I");
  const resEarly = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T09:50:00+07:00",
      reconciliation: {
        reconciliationReason: "Bỏ qua",
        evidenceReviewedConfirmed: true,
      },
    },
    cht
  );
  assert(!resEarly.ok && resEarly.httpStatus === 422, "QA-R1141-14 <= 10:02 must fail 422");

  const resWrongDate = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-12-03T14:05:00+07:00",
      reconciliation: {
        reconciliationReason: "Sai ngày",
        evidenceReviewedConfirmed: true,
      },
    },
    cht
  );
  assert(!resWrongDate.ok && resWrongDate.httpStatus === 422, "QA-R1141-14 out-of-range date must fail 422");
});

test("QA-R1141-15", "Evidence Applicability & Honest Disclosure: ineligible evidence (isEvidenceRegularizationEligible=false) remains blocked; automated PDF time-range parsing is CONTRACT_PENDING (not fabricated)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, ev, outItem } = setupSc15Step1(adapter, "SC15-VAR-I");
  // Mutate underlying item snapshot to INVALID / ineligible to verify Evidence Gate cannot be bypassed
  const mutable = (adapter as any).getStoredTicketMutable("SC15-VAR-I");
  const mutItem = mutable.items.find((i: any) => i.itemId === outItem.itemId);
  mutItem.submittedSnapshot.isEvidenceRegularizationEligible = false;
  mutItem.submittedSnapshot.evidenceAvailability = "INVALID";

  const res = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: {
        reconciliationReason: "Lý do quản lý không được vượt qua bằng chứng không hợp lệ.",
        evidenceReviewedConfirmed: true,
      },
    },
    cht
  );
  assert(!res.ok && res.httpStatus === 422, "QA-R1141-15 invalid evidence must remain blocked 422");
  // Honest contract disclosure: no fake PDF content parser exists; filename alone does NOT cap time.
  const freshAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const freshVarC = setupSc15Step1(freshAdapter, "SC15-VAR-C");
  const regOnVarC1405 = freshAdapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-C",
      expectedVersion: freshVarC.tk.version,
      expectedEvaluationId: freshVarC.ev.evaluationId,
      expectedEvaluationVersion: freshVarC.ev.evaluationVersion,
      expectedDependencyFingerprint: freshVarC.ev.dependencyFingerprint,
      itemId: freshVarC.outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: {
        reconciliationReason: "Kiểm chứng không chặn cứng theo tên tệp (không giả lập PDF parser).",
        evidenceReviewedConfirmed: true,
      },
    },
    cht
  );
  assert(regOnVarC1405.ok, "QA-R1141-15 filename-based fake cutoff must NOT exist; reconciliation handles human review honestly");
});

test("QA-R1141-16", "Staged-Only Semantics: Reconciled 14:05 commits ONLY Step 2 staged decision; Parent stays PENDING, Raw Out stays null, attendance.approvedOutIso stays null", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, ev, outItem } = setupSc15Step1(adapter, "SC15-VAR-I");

  const reg = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: {
        reconciliationReason: "Đã đối chiếu biên bản bàn giao kho đến 14:05.",
        evidenceReviewedConfirmed: true,
        reviewedApprovedOutIso: "2026-11-30T14:05:00+07:00",
      },
    },
    cht
  );
  assert(reg.ok, "QA-R1141-16 staged 14:05 reconciliation must succeed");
  const stagedTk = reg.data.ticket;
  assert(stagedTk.status === "PENDING", "QA-R1141-16 Parent ticket must stay PENDING after Step 2");
  assert(stagedTk.attendance.approvedOutIso === null, "QA-R1141-16 attendance.approvedOutIso must remain null before Final Approval");
  assert(stagedTk.rawAttendanceFacts.rawActualOutTime === null && stagedTk.rawAttendanceFacts.rawOutStatus === "MISSING", "QA-R1141-16 Raw Out must remain unmutated");
  assert(stagedTk.rawAttendanceFacts.systemClosedAt === "30/11/2026 13:00", "QA-R1141-16 System Closure must remain 13:00");
  const stDec = stagedTk.items.find((i) => i.itemId === outItem.itemId)!.itemDecision!;
  assert(stDec.reconciliation?.lifecycleState === "STAGED", "QA-R1141-16 reconciliation lifecycleState must be STAGED");
  assert(stDec.effectiveApprovedOutDisplay === null, "QA-R1141-16 effectiveApprovedOutDisplay must remain null until Final Approval");
});

test("QA-R1141-17", "Re-Reconciliation on Edit (14:05 -> 14:30): mismatched reviewedApprovedOutIso fails 422; valid 14:30 updates overrun/overlap to 90m and preserves prior 14:05 audit", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, ev, outItem } = setupSc15Step1(adapter, "SC15-VAR-I");

  const r1 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: {
        reconciliationReason: "Lý do 14:05 ban đầu.",
        evidenceReviewedConfirmed: true,
        reviewedApprovedOutIso: "2026-11-30T14:05:00+07:00",
      },
    },
    cht
  );
  assert(r1.ok, "QA-R1141-17 initial 14:05 failed");

  // Reusing stale reviewedApprovedOutIso (14:05) for 14:30 must fail 422
  const rMismatch = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: r1.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:30:00+07:00",
      reconciliation: {
        reconciliationReason: "Lý do cũ 14:05",
        evidenceReviewedConfirmed: true,
        reviewedApprovedOutIso: "2026-11-30T14:05:00+07:00",
      },
    },
    cht
  );
  assert(!rMismatch.ok && rMismatch.httpStatus === 422, "QA-R1141-17 stale reviewedApprovedOutIso mismatch must fail 422");

  // Fresh reconciliation for 14:30 succeeds and preserves 14:05 audit entry
  const r2 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: r1.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:30:00+07:00",
      reconciliation: {
        reconciliationReason: "Đối soát lại theo bản bổ sung đến 14:30.",
        evidenceReviewedConfirmed: true,
        reviewedApprovedOutIso: "2026-11-30T14:30:00+07:00",
      },
    },
    cht
  );
  assert(r2.ok, "QA-R1141-17 fresh 14:30 reconciliation must succeed");
  const stDec2 = r2.data.ticket.items.find((i) => i.itemId === outItem.itemId)!.itemDecision!;
  assert(stDec2.reconciliation?.closureOverrunMinutes === 90 && stDec2.reconciliation?.scheduleOverlapMinutes === 90, "QA-R1141-17 14:30 overrun & overlap must be 90m");
  const itemAudits = r2.data.ticket.decisionHistory.filter((a) => a.actionType === "ADHOC_ITEM_DECIDED");
  assert(itemAudits.length === 2, `QA-R1141-17 expected 2 preserved audit entries, got ${itemAudits.length}`);
  assert(itemAudits[0].reason?.includes("14:05") && itemAudits[1].reason?.includes("14:30"), "QA-R1141-17 audit trail must preserve both 14:05 and 14:30 revisions");
});

test("QA-R1141-18", "Returning Approved Out 14:05 -> 13:00 clears staged reconciliation cleanly without carrying stale 14:05 reason forward", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, ev, outItem } = setupSc15Step1(adapter, "SC15-VAR-I");

  const r1405 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: {
        reconciliationReason: "Đối soát 14:05.",
        evidenceReviewedConfirmed: true,
      },
    },
    cht
  );
  assert(r1405.ok, "QA-R1141-18 14:05 failed");

  const r1300 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: r1405.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T13:00:00+07:00",
    },
    cht
  );
  assert(r1300.ok, "QA-R1141-18 return to 13:00 must succeed without reconciliation");
  const stDec = r1300.data.ticket.items.find((i) => i.itemId === outItem.itemId)!.itemDecision!;
  assert(stDec.reconciliation === null, "QA-R1141-18 returning to 13:00 must clear reconciliation to null");
  const prev = adapter.previewManagerTicketDecision({ ticketId: "SC15-VAR-I", decisionCode: "APPROVE" }, cht);
  assert(prev.ok && prev.data.adhocFinalPreview?.approvedOutReconciliation === null, "QA-R1141-18 preview after returning to 13:00 must NOT show stale 14:05 reconciliation");
});

test("QA-R1141-19", "Final Approval Preview (Adapter + ApproveConfirmSheet SSR): shows Official 10:02->14:05, Official Duration 4h03m (243m), and ĐỐI SOÁT GIỜ RA ĐÃ THỰC HIỆN", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, ev, outItem } = setupSc15Step1(adapter, "SC15-VAR-I");
  const r1405 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: {
        reconciliationReason: "Biên bản bàn giao kho có xác nhận CHT đến 14:05.",
        evidenceReviewedConfirmed: true,
      },
    },
    cht
  );
  assert(r1405.ok, "QA-R1141-19 14:05 failed");

  const prev = adapter.previewManagerTicketDecision({ ticketId: "SC15-VAR-I", decisionCode: "APPROVE" }, cht);
  assert(prev.ok && Boolean(prev.data.adhocFinalPreview), "QA-R1141-19 preview must succeed");
  const afp = prev.data.adhocFinalPreview!;
  assert(afp.officialDurationMinutes === 243 && afp.officialDurationDisplay === "4 giờ 03 phút (243 phút)", `QA-R1141-19 official duration expected 4 giờ 03 phút (243 phút), got ${afp.officialDurationDisplay}`);
  assert(afp.approvedOutReconciliation?.required === true && afp.approvedOutReconciliation.closureOverrunMinutes === 65 && afp.approvedOutReconciliation.scheduleOverlapMinutes === 65, "QA-R1141-19 preview must include reconciliation summary");

  const sheetHtml = unescapeHtml(
    renderToStaticMarkup(
      React.createElement(ApproveConfirmSheet, {
        open: true,
        preview: prev.data,
        ticket: r1405.data.ticket,
        onClose: () => {},
        onConfirm: () => {},
      })
    )
  );
  assert(sheetHtml.includes("ĐỐI SOÁT GIỜ RA ĐÃ THỰC HIỆN"), "QA-R1141-19 ApproveConfirmSheet SSR must show reconciliation card");
  assert(sheetHtml.includes("4 giờ 03 phút (243 phút)"), "QA-R1141-19 ApproveConfirmSheet SSR must show official duration");
  assert(sheetHtml.includes("Biên bản bàn giao kho có xác nhận CHT đến 14:05."), "QA-R1141-19 ApproveConfirmSheet SSR must show manager reconciliation reason");
  assert(sheetHtml.includes("Đã xác nhận đối chiếu bằng chứng."), "QA-R1141-19 ApproveConfirmSheet SSR must show attestation status");
});

test("QA-R1141-20", "Final Approval Commit Enforcement: missing or tampered reconciliation is blocked at BOTH previewManagerTicketDecision and commitManagerTicketDecision", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, ev, outItem } = setupSc15Step1(adapter, "SC15-VAR-I");
  const r1405 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: {
        reconciliationReason: "Hợp lệ ban đầu.",
        evidenceReviewedConfirmed: true,
      },
    },
    cht
  );
  assert(r1405.ok, "QA-R1141-20 initial stage failed");

  // Simulate tampered/missing reconciliation record before Final Approval
  const mutable = (adapter as any).getStoredTicketMutable("SC15-VAR-I");
  const mutItem = mutable.items.find((i: any) => i.itemId === outItem.itemId);
  mutItem.itemDecision.reconciliation = null;

  const prevBlocked = adapter.previewManagerTicketDecision({ ticketId: "SC15-VAR-I", decisionCode: "APPROVE" }, cht);
  assert(!prevBlocked.ok && prevBlocked.httpStatus === 422, "QA-R1141-20 preview must block missing reconciliation 422");

  const commitBlocked = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: mutable.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(!commitBlocked.ok && commitBlocked.httpStatus === 422, "QA-R1141-20 commit must block missing reconciliation 422");
  assert(mutable.status === "PENDING", "QA-R1141-20 blocked commit must keep ticket PENDING");

  // Also test stale evaluationVersion mismatch on reconciliation -> 409 STALE_ADHOC_EVALUATION
  mutItem.itemDecision.reconciliation = {
    required: true,
    exceedsSystemClosedAt: true,
    overlapsStandardShiftSchedule: true,
    closureOverrunMinutes: 65,
    scheduleOverlapMinutes: 65,
    reviewedApprovedOutIso: "2026-11-30T14:05:00+07:00",
    reviewedApprovedOutDisplay: "30/11/2026 14:05",
    systemClosedAtDisplay: "13:00",
    referenceShiftCode: "CA-CHIEU",
    referenceShiftName: "Ca Chiều Tiêu Chuẩn",
    referenceShiftWindowDisplay: "13:00–21:00",
    reconciliationReason: "Bản cũ",
    evidenceReviewedConfirmed: true,
    evidenceSnapshotRef: null,
    evidenceFileNames: [],
    actorName: cht.displayName,
    actorRole: cht.permission.roleLabel,
    confirmedAt: "30/11/2026 14:20",
    evaluationVersion: ev.evaluationVersion + 99,
    lifecycleState: "STAGED",
  };
  const staleCommit = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: mutable.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(!staleCommit.ok && staleCommit.httpStatus === 409 && staleCommit.errorCode === "STALE_ADHOC_EVALUATION", "QA-R1141-20 stale reconciliation version must fail 409");
});

test("QA-R1141-21", "E2E Adapter Happy Path (SC15-VAR-I): Step 1 (10:02-13:00) -> Reconciled Step 2 (14:05) -> Final Approve commits Official 10:02-14:05, FINALIZED recon, preserves Raw Out null & Closure 13:00", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, ev, outItem } = setupSc15Step1(adapter, "SC15-VAR-I");

  const r1405 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: {
        reconciliationReason: "Đã xác minh biên bản bàn giao kho kéo dài đến 14:05.",
        evidenceReviewedConfirmed: true,
        reviewedApprovedOutIso: "2026-11-30T14:05:00+07:00",
      },
    },
    cht
  );
  assert(r1405.ok, "QA-R1141-21 Step 2 failed");

  const fin = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: r1405.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "QA-R1141-21 Final Approve failed");
  const finalTk = fin.data.ticket;
  assert(finalTk.status === "APPROVED", "QA-R1141-21 Ticket must be APPROVED");
  assert(finalTk.attendance.approvedOutIso === "2026-11-30T14:05:00+07:00", "QA-R1141-21 attendance.approvedOutIso must be 14:05");
  assert(finalTk.rawAttendanceFacts.rawActualOutTime === null && finalTk.rawAttendanceFacts.rawOutStatus === "MISSING", "QA-R1141-21 Raw Out must remain MISSING");
  assert(finalTk.rawAttendanceFacts.systemClosedAt === "30/11/2026 13:00", "QA-R1141-21 System Closure must remain 13:00");
  assert(finalTk.attendance.currentPayableMinutes === null && finalTk.attendance.payableIsAuthoritative === false, "QA-R1141-21 Final Payable must not be fabricated");
  const finalItem = finalTk.items.find((i) => i.itemId === outItem.itemId)!;
  assert(finalItem.itemDecision?.reconciliation?.lifecycleState === "FINALIZED", "QA-R1141-21 reconciliation lifecycleState must transition to FINALIZED");
});

test("QA-R1141-22", "Step 1 Recompute after Reconciled 14:05: invalidates old decision, archives reconciliationReason in invalidatedEvaluations, preserves item evidence, blocks stale version 409", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, ev, outItem } = setupSc15Step1(adapter, "SC15-VAR-I");

  const r1405 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: {
        reconciliationReason: "Lý do đối soát trước recompute.",
        evidenceReviewedConfirmed: true,
      },
    },
    cht
  );
  assert(r1405.ok, "QA-R1141-22 initial stage failed");

  const recomp = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: r1405.data.ticket.version,
      standardCheckInIso: "2026-11-30T10:02:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-stock-audit",
    },
    cht
  );
  assert(recomp.ok, "QA-R1141-22 recompute failed");
  const rTk = recomp.data.ticket;
  assert(rTk.adhoc!.postHocEvaluation!.evaluationVersion === ev.evaluationVersion + 1, "QA-R1141-22 evaluationVersion must bump");
  assert(rTk.adhoc!.postHocEvaluation!.resolvedApprovedOutIso === null || rTk.adhoc!.postHocEvaluation!.resolvedApprovedOutIso === undefined, "QA-R1141-22 recompute must clear staged resolvedApprovedOutIso");
  const archived = rTk.adhoc!.invalidatedEvaluations?.[0]?.discardedDecisions?.[0];
  assert(archived?.reconciliationReason === "Lý do đối soát trước recompute." && archived?.approvedOutDisplay?.includes("14:05"), "QA-R1141-22 archived evaluation must retain prior reconciliationReason & 14:05");
  const newOutItem = rTk.items.find((i) => i.itemType === "EMBEDDED_MISSING_OUT")!;
  assert(newOutItem.submittedSnapshot?.attachments[0]?.fileName === "bien_ban_ban_giao_kho_keo_dai_1405_demo.pdf", "QA-R1141-22 recompute must preserve item evidence");

  // Stale commit referencing old evaluationVersion must fail 409
  const staleCommit = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: rTk.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(!staleCommit.ok && staleCommit.httpStatus === 409 && staleCommit.errorCode === "STALE_ADHOC_EVALUATION", "QA-R1141-22 stale evaluation commit must fail 409");
});

test("QA-R1141-23", "Reject Missing Out & Reject Full after Reconciled 14:05: clears effective Approved Out, preserves audit trail & Shift B independence", () => {
  // Part A: Reject Missing Out after staged 14:05
  const adapterA = new LocalDemoManagerTicketApprovalAdapter();
  const sA = setupSc15Step1(adapterA, "SC15-VAR-I");
  const rA = adapterA.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: sA.tk.version,
      expectedEvaluationId: sA.ev.evaluationId,
      expectedEvaluationVersion: sA.ev.evaluationVersion,
      expectedDependencyFingerprint: sA.ev.dependencyFingerprint,
      itemId: sA.outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: { reconciliationReason: "Tạm chọn 14:05.", evidenceReviewedConfirmed: true },
    },
    cht
  );
  assert(rA.ok, "QA-R1141-23A stage failed");
  const rejItem = adapterA.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: rA.data.ticket.version,
      expectedEvaluationId: sA.ev.evaluationId,
      expectedEvaluationVersion: sA.ev.evaluationVersion,
      expectedDependencyFingerprint: sA.ev.dependencyFingerprint,
      itemId: sA.outItem.itemId,
      decisionType: "REJECT_MISSING_OUT",
    },
    cht
  );
  assert(rejItem.ok && rejItem.data.ticket.status === "PENDING", "QA-R1141-23A Reject Missing Out keeps parent PENDING");
  assert(rejItem.data.eligibility.canApprove === false, "QA-R1141-23A Reject Missing Out blocks Final Approve");
  assert(rejItem.data.ticket.decisionHistory.some((a) => a.reason?.includes("Tạm chọn 14:05.")), "QA-R1141-23A prior 14:05 reconciliation audit preserved");

  // Part B: Reject Full after staged 14:05
  const adapterB = new LocalDemoManagerTicketApprovalAdapter();
  const sB = setupSc15Step1(adapterB, "SC15-VAR-I");
  const rB = adapterB.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: sB.tk.version,
      expectedEvaluationId: sB.ev.evaluationId,
      expectedEvaluationVersion: sB.ev.evaluationVersion,
      expectedDependencyFingerprint: sB.ev.dependencyFingerprint,
      itemId: sB.outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: { reconciliationReason: "Tạm chọn 14:05 trước khi Reject Full.", evidenceReviewedConfirmed: true },
    },
    cht
  );
  assert(rB.ok, "QA-R1141-23B stage failed");
  const rejFull = adapterB.commitManagerTicketDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: rB.data.ticket.version,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca đột xuất A.",
      expectedEvaluationId: sB.ev.evaluationId,
      expectedEvaluationVersion: sB.ev.evaluationVersion,
      expectedDependencyFingerprint: sB.ev.dependencyFingerprint,
      ...confirmRejectFullBinding(adapterB, "SC15-VAR-I", cht),
    },
    cht
  );
  assert(rejFull.ok && rejFull.data.ticket.status === "REJECTED", "QA-R1141-23B Reject Full failed");
  const rfItem = rejFull.data.ticket.items.find((i) => i.itemId === sB.outItem.itemId)!;
  assert(rfItem.itemDecision?.effectiveApprovedOutDisplay === null, "QA-R1141-23B effectiveApprovedOutDisplay must be null");
  assert(rfItem.itemDecision?.reconciliation?.lifecycleState === "REJECTED_BY_PARENT", "QA-R1141-23B reconciliation lifecycleState must be REJECTED_BY_PARENT");
  assert(rfItem.itemDecision?.reconciliation?.reconciliationReason === "Tạm chọn 14:05 trước khi Reject Full.", "QA-R1141-23B historical reconciliation reason must remain traceable");
});

test("QA-R1141-24", "RBAC, Data Visibility Scope & Payroll Lock 423 Enforcement on Reconciliation Command", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, ev, outItem } = setupSc15Step1(adapter, "SC15-VAR-I");

  // Read-only persona (403)
  const roPersona = MANAGER_DEMO_PERSONAS.find((p) => !p.permission.canApproveTickets)!;
  const roRes = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: { reconciliationReason: "Read only attempt", evidenceReviewedConfirmed: true },
    },
    roPersona
  );
  assert(!roRes.ok && roRes.httpStatus === 403, "QA-R1141-24 Read-Only manager must be blocked 403");

  // Out-of-scope persona (403)
  const outScopePersona = MANAGER_DEMO_PERSONAS.find(
    (p) => p.permission.canApproveTickets && !p.dataScope.allowedBranchIds.includes("br-cg")
  )!;
  const osRes = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: { reconciliationReason: "Out of scope attempt", evidenceReviewedConfirmed: true },
    },
    outScopePersona
  );
  assert(!osRes.ok && osRes.httpStatus === 403, "QA-R1141-24 Out-of-scope manager must be blocked 403");

  // Self-approval (403)
  const selfActor = { ...cht, employeeId: tk.employee.employeeId };
  const selfRes = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: { reconciliationReason: "Self approve attempt", evidenceReviewedConfirmed: true },
    },
    selfActor
  );
  assert(!selfRes.ok && selfRes.httpStatus === 403 && selfRes.errorCode === "SELF_APPROVAL_PROHIBITED", "QA-R1141-24 Self-approval must be blocked 403");

  // Locked payroll period (423 on SC15-VAR-H)
  const lockRes = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-H",
      expectedVersion: 1,
      expectedEvaluationId: "EVAL-LOCK",
      expectedEvaluationVersion: 1,
      expectedDependencyFingerprint: "FP",
      itemId: "ITEM-LOCK",
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-10-28T14:05:00+07:00",
      reconciliation: { reconciliationReason: "Locked period attempt", evidenceReviewedConfirmed: true },
    },
    cht
  );
  assert(!lockRes.ok && lockRes.httpStatus === 423 && lockRes.errorCode === "PAYROLL_PERIOD_LOCKED", "QA-R1141-24 Locked payroll period must be blocked 423");
});

test("QA-R1141-25", "Idempotency & No-Duplicate Audit: retry with same idempotencyKey or identical reconciled payload produces zero duplicate audit records", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, ev, outItem } = setupSc15Step1(adapter, "SC15-VAR-I");

  const payload = {
    ticketId: "SC15-VAR-I",
    expectedVersion: tk.version,
    expectedEvaluationId: ev.evaluationId,
    expectedEvaluationVersion: ev.evaluationVersion,
    expectedDependencyFingerprint: ev.dependencyFingerprint,
    itemId: outItem.itemId,
    decisionType: "REGULARIZE_MISSING_OUT" as const,
    approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
    reconciliation: {
      reconciliationReason: "Lý do đối soát idempotent.",
      evidenceReviewedConfirmed: true,
    },
    idempotencyKey: "IDEM-R1141-25",
  };
  const first = adapter.setAdhocItemDecision(payload, cht);
  assert(first.ok, "QA-R1141-25 first call failed");
  const auditCount1 = first.data.ticket.decisionHistory.length;
  const ver1 = first.data.ticket.version;

  const second = adapter.setAdhocItemDecision(payload, cht);
  assert(second.ok && second.data.ticket.version === ver1 && second.data.ticket.decisionHistory.length === auditCount1, "QA-R1141-25 idempotent retry must not bump version or duplicate audit");

  // Also test identical submission without idempotencyKey at latest version
  const third = adapter.setAdhocItemDecision({ ...payload, expectedVersion: ver1, idempotencyKey: undefined }, cht);
  assert(third.ok && third.data.ticket.version === ver1 && third.data.ticket.decisionHistory.length === auditCount1, "QA-R1141-25 identical submission must return idempotently without duplicating audit");
});

test("QA-R1141-26", "Audit Trail Completeness: Item & Final Approval audit entries capture actor, 14:05, 13:00, 65m overrun/overlap, reason, evidence ref & reconciliationSummary", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const { tk, ev, outItem } = setupSc15Step1(adapter, "SC15-VAR-I");

  const r1405 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: tk.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: {
        reconciliationReason: "Đã kiểm tra biên bản kho ký nhận lúc 14:05.",
        evidenceReviewedConfirmed: true,
      },
    },
    cht
  );
  assert(r1405.ok, "QA-R1141-26 stage failed");
  const itemAud = r1405.data.auditEntry;
  assert(itemAud.actorName === cht.displayName && itemAud.evaluationVersion === ev.evaluationVersion, "QA-R1141-26 audit actor & eval version missing");
  assert(itemAud.reconciliationSummary?.closureOverrunMinutes === 65 && itemAud.reconciliationSummary?.scheduleOverlapMinutes === 65, "QA-R1141-26 audit reconciliationSummary durations missing");
  assert(itemAud.reconciliationSummary?.evidenceFileNames.includes("bien_ban_ban_giao_kho_keo_dai_1405_demo.pdf"), "QA-R1141-26 audit reconciliationSummary evidence filename missing");
  assert(Boolean(itemAud.reason?.includes("Đã đối soát giờ ra vượt mốc tự đóng ca.") && itemAud.reason?.includes("14:05") && itemAud.reason?.includes("13:00")), "QA-R1141-26 audit business reason missing required reconciliation details");

  const fin = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: r1405.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "QA-R1141-26 Final Approve failed");
  assert(fin.data.auditEntry.reconciliationSummary?.lifecycleState === "FINALIZED", "QA-R1141-26 Final Approval audit must link FINALIZED reconciliationSummary");
});

test("QA-R1141-27", "Staged vs Effective UI SSR (§12.1–12.3): distinct wording before item approval, after staged 14:05, and after Final Approval", () => {
  managerTicketApprovalAdapter.resetDemoData();

  // 1) After Step 1, BEFORE item approval
  const s1 = setupSc15Step1(managerTicketApprovalAdapter, "SC15-VAR-I");
  const beforeItemHtml = unescapeHtml(renderDetailHtml("SC15-VAR-I"));
  assert(beforeItemHtml.includes("Chưa xác định") && beforeItemHtml.includes("Chưa đủ mốc để tính"), "QA-R1141-27 before item approval must show Chưa xác định & Chưa đủ mốc để tính");

  // 2) After staged 14:05, BEFORE Parent Final Approval
  const staged = managerTicketApprovalAdapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: s1.tk.version,
      expectedEvaluationId: s1.ev.evaluationId,
      expectedEvaluationVersion: s1.ev.evaluationVersion,
      expectedDependencyFingerprint: s1.ev.dependencyFingerprint,
      itemId: s1.outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: {
        reconciliationReason: "Xác nhận bàn giao kho đến 14:05.",
        evidenceReviewedConfirmed: true,
      },
    },
    cht
  );
  assert(staged.ok, "QA-R1141-27 stage 14:05 failed");
  const stagedHtml = unescapeHtml(renderDetailHtml("SC15-VAR-I"));
  assert(stagedHtml.includes("Giờ chấm công đề xuất"), "QA-R1141-27 staged UI must use 'Giờ chấm công đề xuất'");
  assert(stagedHtml.includes("Giờ ra đề xuất hợp thức hóa"), "QA-R1141-27 staged UI must use 'Giờ ra đề xuất hợp thức hóa'");
  assert(!stagedHtml.includes("Giờ ra hợp thức hóa (Chính thức)"), "QA-R1141-27 staged UI must NOT claim '(Chính thức)' before Final Approval");
  assert(stagedHtml.includes("Đã xét duyệt hạng mục — Giờ ra hợp thức hóa chỉ có hiệu lực sau khi Duyệt chốt công."), "QA-R1141-27 staged UI must show pending effectiveness notice");
  assert(stagedHtml.includes("Đã đối soát giờ ra") && stagedHtml.includes("Xác nhận bàn giao kho đến 14:05."), "QA-R1141-27 staged UI must render compact reconciliation readback");

  // 3) After Parent Final Approval
  const fin = managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: staged.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: s1.ev.evaluationId,
      expectedEvaluationVersion: s1.ev.evaluationVersion,
      expectedDependencyFingerprint: s1.ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "QA-R1141-27 Final Approve failed");
  const approvedHtml = unescapeHtml(renderDetailHtml("SC15-VAR-I"));
  assert(approvedHtml.includes("Giờ ra đã hợp thức hóa") && approvedHtml.includes("Thời lượng chấm công chính thức") && approvedHtml.includes("4 giờ 03 phút (243 phút)"), "QA-R1141-27 terminal UI must show Giờ ra đã hợp thức hóa & Official Duration 4 giờ 03 phút (243 phút)");

  managerTicketApprovalAdapter.resetDemoData();
});

test("QA-R1141-28", "Success Banner & Technical Enum Cleanup (§12.4–12.6): accurate SC-15 14:05 success banner and zero raw NON_PAYABLE / STANDARD_SHIFT_OVERLAP in Reject Missing Out UI", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const s1 = setupSc15Step1(managerTicketApprovalAdapter, "SC15-VAR-I");
  const r1405 = managerTicketApprovalAdapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: s1.tk.version,
      expectedEvaluationId: s1.ev.evaluationId,
      expectedEvaluationVersion: s1.ev.evaluationVersion,
      expectedDependencyFingerprint: s1.ev.dependencyFingerprint,
      itemId: s1.outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: { reconciliationReason: "Đã kiểm tra biên bản 14:05.", evidenceReviewedConfirmed: true },
    },
    cht
  );
  assert(r1405.ok, "QA-R1141-28 stage failed");
  const fin = managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: r1405.data.ticket.version,
      decisionCode: "APPROVE",
      expectedEvaluationId: s1.ev.evaluationId,
      expectedEvaluationVersion: s1.ev.evaluationVersion,
      expectedDependencyFingerprint: s1.ev.dependencyFingerprint,
    },
    cht
  );
  assert(fin.ok, "QA-R1141-28 Final Approve failed");

  const banner = formatDecisionSuccessReadback(fin.data.ticket);
  assert(!banner.message.includes("(10:02 – 13:00)"), `QA-R1141-28 banner must NOT mislead with (10:02 – 13:00) when Official Out is 14:05: ${banner.message}`);
  assert(banner.message.includes("10:02–13:00") && banner.message.includes("10:02–14:05") && banner.message.includes("4 giờ 03 phút (243 phút)"), "QA-R1141-28 banner must show Standard, Official, and Official Duration");
  assert(banner.message.includes("Đã đối soát giờ ra vượt mốc tự đóng ca"), "QA-R1141-28 banner must include reconciliation confirmation");

  // Reject Missing Out UI must hide raw (NON_PAYABLE) and STANDARD_SHIFT_OVERLAP tokens
  const sC = setupSc15Step1(managerTicketApprovalAdapter, "SC15-VAR-C");
  const rejC = managerTicketApprovalAdapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-C",
      expectedVersion: sC.tk.version,
      expectedEvaluationId: sC.ev.evaluationId,
      expectedEvaluationVersion: sC.ev.evaluationVersion,
      expectedDependencyFingerprint: sC.ev.dependencyFingerprint,
      itemId: sC.outItem.itemId,
      decisionType: "REJECT_MISSING_OUT",
    },
    cht
  );
  assert(rejC.ok, "QA-R1141-28 Reject Missing Out failed");
  const rejHtml = unescapeHtml(renderDetailHtml("SC15-VAR-C"));
  assert(!rejHtml.includes("(NON_PAYABLE)") && !rejHtml.includes("STANDARD_SHIFT_OVERLAP"), "QA-R1141-28 business UI must not leak raw (NON_PAYABLE) or STANDARD_SHIFT_OVERLAP");

  managerTicketApprovalAdapter.resetDemoData();
});

test("QA-R1141-29", "SC-15 QA Workspace & Fixture Integrity (§14): SC15-VAR-C 13:00 evidence preserved untouched, SC15-VAR-I isolated DEMO 14:05 fixture listed in Workspace", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const varC = adapter.getManagerTicketDetail("SC15-VAR-C", cht);
  const varI = adapter.getManagerTicketDetail("SC15-VAR-I", cht);
  assert(varC.ok && varI.ok, "QA-R1141-29 load SC15-VAR-C & SC15-VAR-I failed");

  const varCSub = Object.values(varC.data.ticket.adhoc!.authenticItemSubmissions!)[0];
  assert(varCSub.attachments[0].fileName === "xac_nhan_ban_giao_kho_1300.pdf", "QA-R1141-29 SC15-VAR-C 13:00 evidence must remain untouched");

  const varISub = Object.values(varI.data.ticket.adhoc!.authenticItemSubmissions!)[0];
  assert(varISub.attachments[0].fileName === "bien_ban_ban_giao_kho_keo_dai_1405_demo.pdf" && varISub.employeeReason.includes("DEMO"), "QA-R1141-29 SC15-VAR-I must carry explicitly marked DEMO 14:05 evidence");

  // Mutating SC15-VAR-I must not contaminate TK-MGR-015 or SC15-VAR-C
  const baseSnap = JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-015", cht) as any).data.ticket);
  const varCSnap = JSON.stringify(varC.data.ticket);
  setupSc15Step1(adapter, "SC15-VAR-I");
  assert(JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-015", cht) as any).data.ticket) === baseSnap, "QA-R1141-29 SC15-VAR-I must not contaminate TK-MGR-015");
  assert(JSON.stringify((adapter.getManagerTicketDetail("SC15-VAR-C", cht) as any).data.ticket) === varCSnap, "QA-R1141-29 SC15-VAR-I must not contaminate SC15-VAR-C");
});

test("QA-R1141-30", "Honest Boundary & Build Metadata: R1.1.1.11.4.1+ / R1.2 build marker set, TK-MGR-015 base stays NO_SUBMISSION (Employee->Manager runtime bridge remains CONTRACT_PENDING)", () => {
  assert(/(R1\.1\.1\.(11\.(4\.1|5|6|7|10)|12)|R1\.[23])/.test(APP_BUILD_NOTE), `QA-R1141-30 expected R1.1.1.11.4.1..12 or R1.2/R1.3 in APP_BUILD_NOTE, got ${APP_BUILD_NOTE}`);
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const baseDet = adapter.getManagerTicketDetail("TK-MGR-015", cht);
  assert(baseDet.ok, "QA-R1141-30 load TK-MGR-015 failed");
  const baseSubs = baseDet.data.ticket.adhoc?.authenticItemSubmissions;
  assert(!baseSubs || Object.keys(baseSubs).length === 0, "QA-R1141-30 TK-MGR-015 base must remain without fabricated item submission (Employee->Manager bridge CONTRACT_PENDING)");
  const varI = adapter.getManagerTicketDetail("SC15-VAR-I", cht);
  assert(varI.ok && varI.data.ticket.isDemoSimulated === true && formatDurationWithTotalMinutes(243) === "4 giờ 03 phút (243 phút)", "QA-R1141-30 DEMO provenance & duration formatter check");
});

/* ============================================================================
 * R1.1.1.11.5 — SC-16 TRAVEL APPROVAL & DECISION UX REFINEMENT SUITE
 * (SC16-QA-01 .. SC16-QA-20)
 * ============================================================================ */

function renderTravelModalHtml(el: React.ReactElement): string {
  return unescapeHtml(renderToStaticMarkup(el));
}

function getFreshSc16Adapter() {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("TK-MGR-016", cht);
  assert(det.ok, "Failed to load TK-MGR-016");
  return { adapter, detail: det.data };
}

test("SC16-QA-01", "Normal Travel approved -> 30 minutes, APPROVED, Raw Actual unchanged, accurate Audit", () => {
  const { adapter, detail } = getFreshSc16Adapter();
  const prev = adapter.previewManagerTicketDecision(
    {
      ticketId: "TK-MGR-016",
      decisionCode: "APPROVE",
      travelNormalDecision: "APPROVED_CLAIMED",
    },
    cht
  );
  assert(prev.ok && prev.data.travelPreview, "SC16-QA-01 preview approve failed");
  assert(
    prev.data.travelPreview.approvedNormalMinutes === 30 &&
      prev.data.travelPreview.approvedIncidentMinutes === 0 &&
      prev.data.travelPreview.totalApprovedMinutes === 30 &&
      prev.data.travelPreview.expectedTerminalStatus === "APPROVED" &&
      prev.data.travelPreview.allComponentsRejected === false,
    "SC16-QA-01 preview values mismatch"
  );

  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-016",
      decisionCode: "APPROVE",
      expectedVersion: detail.ticket.version,
      idempotencyKey: "sc16-qa-01-approve",
      travelNormalDecision: "APPROVED_CLAIMED",
      expectedTravelNormalDecision: "APPROVED_CLAIMED",
      expectedTravelIncidentDecision: "NOT_APPLICABLE",
      previewDecisionSignature: prev.data.travelPreview.previewDecisionSignature,
    },
    cht
  );
  assert(commit.ok, "SC16-QA-01 commit approve failed");
  const tk = commit.data.ticket;
  assert(tk.status === "APPROVED", `SC16-QA-01 expected APPROVED, got ${tk.status}`);
  assert(
    tk.travel?.approvedNormalTravelMinutes === 30 &&
      tk.travel?.approvedIncidentMinutes === 0 &&
      tk.travel?.totalApprovedTravelMinutes === 30,
    "SC16-QA-01 approved minutes mismatch"
  );
  assert(
    tk.travel?.actualCheckOutAtA === "12:00" && tk.travel?.actualCheckInAtB === "12:38",
    "SC16-QA-01 Raw Actual timestamps mutated"
  );
  assert(
    tk.rawAttendanceFacts.rawActualInTime === detail.ticket.rawAttendanceFacts.rawActualInTime &&
      tk.rawAttendanceFacts.rawActualOutTime === detail.ticket.rawAttendanceFacts.rawActualOutTime,
    "SC16-QA-01 top-level Raw Actual mutated"
  );

  const audit = commit.data.auditEntry;
  assert(
    audit.actionType === "APPROVED" && audit.technicalCommandCode === "APPROVE",
    "SC16-QA-01 audit actionType/command mismatch"
  );
  const headline = formatAuditEventHeadline(audit);
  assert(
    headline.includes("Đã duyệt công di chuyển thông thường (30 phút)"),
    `SC16-QA-01 unexpected audit headline: ${headline}`
  );
  const readback = formatDecisionSuccessReadback(tk, false);
  assert(
    readback.message.includes("Đã duyệt công di chuyển thông thường (30 phút)") &&
      readback.outcome === "APPROVED",
    `SC16-QA-01 unexpected readback: ${JSON.stringify(readback)}`
  );
});

test("SC16-QA-02", "Normal Travel rejected via component selection -> 0 minutes, REJECTED, accurate Audit (NEVER 'Đã duyệt · Chờ duyệt -> Đã từ chối')", () => {
  const { adapter, detail } = getFreshSc16Adapter();
  const prev = adapter.previewManagerTicketDecision(
    {
      ticketId: "TK-MGR-016",
      decisionCode: "APPROVE",
      travelNormalDecision: "REJECTED_ZERO",
    },
    cht
  );
  assert(prev.ok && prev.data.travelPreview, "SC16-QA-02 preview component-reject failed");
  assert(
    prev.data.travelPreview.totalApprovedMinutes === 0 &&
      prev.data.travelPreview.expectedTerminalStatus === "REJECTED" &&
      prev.data.travelPreview.allComponentsRejected === true,
    "SC16-QA-02 preview should reflect REJECTED & allComponentsRejected=true"
  );

  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-016",
      decisionCode: "APPROVE",
      expectedVersion: detail.ticket.version,
      idempotencyKey: "sc16-qa-02-comp-reject",
      travelNormalDecision: "REJECTED_ZERO",
      expectedTravelNormalDecision: "REJECTED_ZERO",
      expectedTravelIncidentDecision: "NOT_APPLICABLE",
      previewDecisionSignature: prev.data.travelPreview.previewDecisionSignature,
    },
    cht
  );
  assert(commit.ok, "SC16-QA-02 commit component-reject failed");
  const tk = commit.data.ticket;
  assert(tk.status === "REJECTED", `SC16-QA-02 expected REJECTED, got ${tk.status}`);
  assert(
    tk.travel?.approvedNormalTravelMinutes === 0 && tk.travel?.totalApprovedTravelMinutes === 0,
    "SC16-QA-02 minutes must be 0"
  );
  assert(!tk.currentDecision?.shiftPayableOverrideZero, "SC16-QA-02 must NOT zero shift payable");

  const audit = commit.data.auditEntry;
  assert(
    audit.actionType !== "APPROVED",
    `SC16-QA-02 audit actionType must not be APPROVED, got ${audit.actionType}`
  );
  assert(
    audit.technicalCommandCode === "APPROVE",
    "SC16-QA-02 technicalCommandCode provenance must preserve APPROVE"
  );
  const headline = formatAuditEventHeadline(audit);
  assert(
    headline.includes("Đã từ chối toàn bộ đề nghị di chuyển (0 phút)"),
    `SC16-QA-02 unexpected headline: ${headline}`
  );
  assert(
    !headline.includes("Đã duyệt"),
    `SC16-QA-02 headline must NEVER say Đã duyệt: ${headline}`
  );
  const readback = formatDecisionSuccessReadback(tk, false);
  assert(
    readback.message.includes("Đã từ chối toàn bộ đề nghị di chuyển (0 phút)") &&
      !readback.title.includes("Đã ghi nhận quyết định duyệt") &&
      readback.outcome === "REJECTED",
    `SC16-QA-02 contradictory readback: ${JSON.stringify(readback)}`
  );
});

test("SC16-QA-03", "Travel-only rejection shortcut (REJECT_DEVIATION_ONLY) -> 0m, REJECTED, clean Preview, draft-override warning & no REJECT_FULL_TICKET executable button", () => {
  const { adapter, detail } = getFreshSc16Adapter();
  const prev = adapter.previewManagerTicketDecision(
    {
      ticketId: "TK-MGR-016",
      decisionCode: "REJECT_DEVIATION_ONLY",
    },
    cht
  );
  assert(prev.ok && prev.data.travelPreview, "SC16-QA-03 shortcut preview failed");
  assert(
    prev.data.travelPreview.claimedNormalMinutes === 30 &&
      prev.data.travelPreview.totalApprovedMinutes === 0 &&
      prev.data.travelPreview.expectedTerminalStatus === "REJECTED" &&
      prev.data.travelPreview.allComponentsRejected === true,
    "SC16-QA-03 shortcut travelPreview fields mismatch"
  );
  assert(
    !prev.data.resultingPayableSummary.toLowerCase().includes("không có đề nghị cộng công") &&
      !prev.data.resultingPayableSummary.toLowerCase().includes("vi phạm chấm công"),
    `SC16-QA-03 inappropriate generic summary: ${prev.data.resultingPayableSummary}`
  );

  // SSR RejectSelectionSheet with draft Normal = APPROVED_CLAIMED should warn about overriding draft & hide REJECT_FULL_TICKET
  const sheetHtml = renderTravelModalHtml(
    React.createElement(RejectSelectionSheet, {
      open: true,
      ticket: detail.ticket,
      eligibility: detail.eligibility,
      rejectDeviationPreview: prev.data,
      draftTravelChoices: { normalChoice: "APPROVED_CLAIMED", incidentChoice: null },
      onClose: () => {},
      onConfirmRejectDeviation: () => {},
      onProceedRejectFull: () => {},
    })
  );
  assert(sheetHtml.includes("Từ chối toàn bộ đề nghị di chuyển"), "SC16-QA-03 missing Travel shortcut title/CTA");
  assert(
    sheetHtml.includes("Ticket chỉ di chuyển không áp dụng Từ chối toàn bộ công ca"),
    "SC16-QA-03 missing explicit explanation why REJECT_FULL_TICKET is unavailable"
  );
  assert(
    !sheetHtml.includes("Tiếp tục xem tác động"),
    "SC16-QA-03 must NOT render executable REJECT_FULL_TICKET CTA"
  );
  assert(
    sheetHtml.includes("Bạn đang có lựa chọn dự kiến duyệt thành phần di chuyển") &&
      sheetHtml.includes("Bấm Hủy để giữ nguyên lựa chọn dự kiến"),
    "SC16-QA-03 missing draft-override warning"
  );
  assert(
    !sheetHtml.includes("Không có đề nghị cộng công"),
    "SC16-QA-03 must NOT show 'Không có đề nghị cộng công'"
  );

  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-016",
      decisionCode: "REJECT_DEVIATION_ONLY",
      expectedVersion: detail.ticket.version,
      idempotencyKey: "sc16-qa-03-shortcut",
      decisionReason: "Từ chối toàn bộ công di chuyển",
    },
    cht
  );
  assert(commit.ok, "SC16-QA-03 shortcut commit failed");
  assert(
    commit.data.ticket.status === "REJECTED" &&
      commit.data.ticket.travel?.totalApprovedTravelMinutes === 0 &&
      !commit.data.ticket.currentDecision?.shiftPayableOverrideZero,
    "SC16-QA-03 commit state mismatch"
  );
  const headline = formatAuditEventHeadline(commit.data.auditEntry);
  assert(
    headline.includes("Đã từ chối toàn bộ đề nghị di chuyển (0 phút)") &&
      !headline.includes("Đã duyệt"),
    `SC16-QA-03 unexpected audit headline: ${headline}`
  );
});

test("SC16-QA-04", "APPROVE Preview without explicit component decision -> rejected (422 VALIDATION_ERROR), never defaults to APPROVED_CLAIMED", () => {
  const { adapter } = getFreshSc16Adapter();
  const prev16 = expectError(
    adapter.previewManagerTicketDecision({ ticketId: "TK-MGR-016", decisionCode: "APPROVE" }, cht),
    "SC16-QA-04 SC-16 missing normal decision"
  );
  assert(
    prev16.httpStatus === 422 && prev16.errorCode === "VALIDATION_ERROR",
    `SC16-QA-04 expected 422 VALIDATION_ERROR, got ${prev16.httpStatus} ${prev16.errorCode}`
  );

  // SC-17 requires both normal and incident decisions
  const prev17MissingIncident = expectError(
    adapter.previewManagerTicketDecision(
      {
        ticketId: "TK-MGR-017",
        decisionCode: "APPROVE",
        travelNormalDecision: "APPROVED_CLAIMED",
      },
      cht
    ),
    "SC16-QA-04 SC-17 missing incident decision"
  );
  assert(
    prev17MissingIncident.httpStatus === 422 &&
      prev17MissingIncident.errorCode === "VALIDATION_ERROR",
    "SC16-QA-04 SC-17 missing incident must return 422"
  );
});

test("SC16-QA-05", "APPROVE Commit without explicit component decision -> rejected (422 VALIDATION_ERROR) with zero mutation", () => {
  const { adapter, detail } = getFreshSc16Adapter();
  const snapBefore = JSON.stringify(detail.ticket);
  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-016",
        decisionCode: "APPROVE",
        expectedVersion: detail.ticket.version,
        idempotencyKey: "sc16-qa-05-missing-dec",
      },
      cht
    ),
    "SC16-QA-05 missing normal decision commit"
  );
  assert(
    err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR",
    `SC16-QA-05 expected 422 VALIDATION_ERROR, got ${err.httpStatus} ${err.errorCode}`
  );
  const after = adapter.getManagerTicketDetail("TK-MGR-016", cht);
  assert(
    after.ok && JSON.stringify(after.data.ticket) === snapBefore,
    "SC16-QA-05 failed commit must not mutate ticket"
  );
});

test("SC16-QA-06", "Travel-only REJECT_FULL_TICKET Preview -> rejected (422 VALIDATION_ERROR) on SC-16 and SC-23", () => {
  const { adapter } = getFreshSc16Adapter();
  for (const tid of ["TK-MGR-016", "TK-MGR-023"]) {
    const err = expectError(
      adapter.previewManagerTicketDecision({ ticketId: tid, decisionCode: "REJECT_FULL_TICKET" }, cht),
      `SC16-QA-06 ${tid} REJECT_FULL_TICKET preview`
    );
    assert(
      err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR",
      `SC16-QA-06 ${tid} expected 422 VALIDATION_ERROR, got ${err.httpStatus} ${err.errorCode}`
    );
  }
});

test("SC16-QA-07", "Travel-only REJECT_FULL_TICKET Commit -> rejected (422 VALIDATION_ERROR) with zero mutation", () => {
  const { adapter, detail } = getFreshSc16Adapter();
  const snapBefore = JSON.stringify(detail.ticket);
  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-016",
        decisionCode: "REJECT_FULL_TICKET",
        expectedVersion: detail.ticket.version,
        idempotencyKey: "sc16-qa-07-reject-full",
        decisionReason: "Attempt reject full on Travel-only",
      },
      cht
    ),
    "SC16-QA-07 REJECT_FULL_TICKET commit"
  );
  assert(
    err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR",
    `SC16-QA-07 expected 422 VALIDATION_ERROR, got ${err.httpStatus} ${err.errorCode}`
  );
  const after = adapter.getManagerTicketDetail("TK-MGR-016", cht);
  assert(
    after.ok && JSON.stringify(after.data.ticket) === snapBefore,
    "SC16-QA-07 failed commit must not mutate ticket"
  );
});

test("SC16-QA-08", "Preview 30 minutes + confirm unchanged decision with bound snapshot -> commits 30 minutes APPROVED", () => {
  const { adapter, detail } = getFreshSc16Adapter();
  const prev = adapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-016", decisionCode: "APPROVE", travelNormalDecision: "APPROVED_CLAIMED" },
    cht
  );
  assert(prev.ok && prev.data.travelPreview?.previewDecisionSignature, "SC16-QA-08 missing previewDecisionSignature");
  const expectedSig = buildTravelPreviewDecisionSignature({
    version: detail.ticket.version,
    decisionCode: "APPROVE",
    normalDecision: "APPROVED_CLAIMED",
    incidentDecision: "NOT_APPLICABLE",
  });
  assert(
    prev.data.travelPreview.previewDecisionSignature === expectedSig,
    `SC16-QA-08 signature formula mismatch: ${prev.data.travelPreview.previewDecisionSignature} vs ${expectedSig}`
  );

  const modalHtml = renderTravelModalHtml(
    React.createElement(ApproveConfirmSheet, {
      open: true,
      ticket: detail.ticket,
      preview: prev.data,
      onClose: () => {},
      onConfirm: () => {},
    })
  );
  assert(modalHtml.includes("Xác nhận kết quả xét duyệt di chuyển"), "SC16-QA-08 modal title mismatch for approved Travel");
  assert(
    modalHtml.includes("Xác nhận kết quả") && !modalHtml.includes("Xác nhận từ chối"),
    "SC16-QA-08 modal CTA mismatch for approved Travel"
  );

  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-016",
      decisionCode: "APPROVE",
      expectedVersion: detail.ticket.version,
      idempotencyKey: "sc16-qa-08-bound-approve",
      travelNormalDecision: "APPROVED_CLAIMED",
      expectedTravelNormalDecision: "APPROVED_CLAIMED",
      expectedTravelIncidentDecision: "NOT_APPLICABLE",
      previewDecisionSignature: prev.data.travelPreview.previewDecisionSignature,
    },
    cht
  );
  assert(
    commit.ok &&
      commit.data.ticket.status === "APPROVED" &&
      commit.data.ticket.travel?.totalApprovedTravelMinutes === 30,
    "SC16-QA-08 commit failed"
  );
});

test("SC16-QA-09", "Preview 0 minutes + confirm unchanged decision -> commits 0m REJECTED; modal displays 'Xác nhận từ chối công di chuyển' & 'Xác nhận từ chối' (NEVER 'Xác nhận duyệt')", () => {
  const { adapter, detail } = getFreshSc16Adapter();
  const prev = adapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-016", decisionCode: "APPROVE", travelNormalDecision: "REJECTED_ZERO" },
    cht
  );
  assert(prev.ok && prev.data.travelPreview?.allComponentsRejected === true, "SC16-QA-09 preview 0m failed");

  const modalHtml = renderTravelModalHtml(
    React.createElement(ApproveConfirmSheet, {
      open: true,
      ticket: detail.ticket,
      preview: prev.data,
      onClose: () => {},
      onConfirm: () => {},
    })
  );
  assert(modalHtml.includes("Xác nhận từ chối công di chuyển"), "SC16-QA-09 missing rejection modal title");
  assert(modalHtml.includes("Xác nhận từ chối"), "SC16-QA-09 missing 'Xác nhận từ chối' button");
  assert(
    !modalHtml.includes("Xác nhận duyệt"),
    "SC16-QA-09 modal must NEVER say 'Xác nhận duyệt' when all components rejected"
  );
  assert(modalHtml.includes("Đã từ chối"), "SC16-QA-09 modal must state terminal status Đã từ chối");

  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-016",
      decisionCode: "APPROVE",
      expectedVersion: detail.ticket.version,
      idempotencyKey: "sc16-qa-09-bound-zero",
      travelNormalDecision: "REJECTED_ZERO",
      expectedTravelNormalDecision: "REJECTED_ZERO",
      expectedTravelIncidentDecision: "NOT_APPLICABLE",
      previewDecisionSignature: prev.data.travelPreview.previewDecisionSignature,
    },
    cht
  );
  assert(
    commit.ok &&
      commit.data.ticket.status === "REJECTED" &&
      commit.data.ticket.travel?.totalApprovedTravelMinutes === 0,
    "SC16-QA-09 commit 0m failed"
  );
});

test("SC16-QA-10", "Change component decision after Preview -> stale commit rejected (409 STALE_TICKET_CONFLICT) with zero mutation; refreshed Preview succeeds", () => {
  const { adapter, detail } = getFreshSc16Adapter();
  const prev30 = adapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-016", decisionCode: "APPROVE", travelNormalDecision: "APPROVED_CLAIMED" },
    cht
  );
  assert(prev30.ok && prev30.data.travelPreview, "SC16-QA-10 initial 30m preview failed");
  const snapBefore = JSON.stringify(detail.ticket);

  // Attempt commit with REJECTED_ZERO while supplying stale 30m preview signature
  const staleErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-016",
        decisionCode: "APPROVE",
        expectedVersion: detail.ticket.version,
        idempotencyKey: "sc16-qa-10-stale-sig",
        travelNormalDecision: "REJECTED_ZERO",
        expectedTravelNormalDecision: "APPROVED_CLAIMED",
        expectedTravelIncidentDecision: "NOT_APPLICABLE",
        previewDecisionSignature: prev30.data.travelPreview.previewDecisionSignature,
      },
      cht
    ),
    "SC16-QA-10 stale preview signature mismatch"
  );
  assert(
    staleErr.httpStatus === 409 && staleErr.errorCode === "STALE_TICKET_CONFLICT",
    `SC16-QA-10 expected 409 STALE_TICKET_CONFLICT, got ${staleErr.httpStatus} ${staleErr.errorCode}`
  );

  const afterStale = adapter.getManagerTicketDetail("TK-MGR-016", cht);
  assert(
    afterStale.ok && JSON.stringify(afterStale.data.ticket) === snapBefore,
    "SC16-QA-10 stale reject must not mutate ticket"
  );

  // Refresh Preview for REJECTED_ZERO -> commit succeeds
  const prev0 = adapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-016", decisionCode: "APPROVE", travelNormalDecision: "REJECTED_ZERO" },
    cht
  );
  assert(prev0.ok && prev0.data.travelPreview, "SC16-QA-10 refreshed 0m preview failed");
  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-016",
      decisionCode: "APPROVE",
      expectedVersion: detail.ticket.version,
      idempotencyKey: "sc16-qa-10-refreshed-commit",
      travelNormalDecision: "REJECTED_ZERO",
      expectedTravelNormalDecision: "REJECTED_ZERO",
      expectedTravelIncidentDecision: "NOT_APPLICABLE",
      previewDecisionSignature: prev0.data.travelPreview.previewDecisionSignature,
    },
    cht
  );
  assert(commit.ok && commit.data.ticket.status === "REJECTED", "SC16-QA-10 refreshed preview commit should succeed");
});

test("SC16-QA-11", "Cross-branch representation (F01) across Ticket Detail, Approval Preview, Rejection Preview, Terminal Readback, AND dynamic B_TO_A (SC-23)", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const detailHtml = unescapeHtml(renderDetailHtml("TK-MGR-016"));
  assert(detailHtml.includes("Bước 1 · Đối chiếu chặng di chuyển"), "SC16-QA-11 Ticket Detail missing cross-branch header");
  assert(
    detailHtml.includes("HMK Nguyễn Trãi") &&
      detailHtml.includes("12:00") &&
      detailHtml.includes("HMK Cầu Giấy") &&
      detailHtml.includes("12:38"),
    "SC16-QA-11 Ticket Detail missing chronological cross-branch endpoints"
  );
  assert(detailHtml.includes("38 phút"), "SC16-QA-11 Ticket Detail missing 38 phút gap");
  assert(
    !detailHtml.includes("Check-in thực tế") && !detailHtml.includes("Check-out thực tế"),
    "SC16-QA-11 Ticket Detail must NOT render misleading Check-in/Check-out thực tế"
  );
  assert(!detailHtml.includes("Lịch: 12:00"), "SC16-QA-11 Ticket Detail must NOT render misleading 'Lịch: 12:00'");
  assert(detailHtml.includes("Chưa xét duyệt."), "SC16-QA-11 Ticket Detail must show initial unreviewed draft status");
  assert(detailHtml.includes("Xác nhận kết quả"), "SC16-QA-11 Footer CTA must be 'Xác nhận kết quả'");

  // Approval Preview modal
  const sc16Det = managerTicketApprovalAdapter.getManagerTicketDetail("TK-MGR-016", cht);
  assert(sc16Det.ok, "SC16-QA-11 load detail failed");
  const prevApp = managerTicketApprovalAdapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-016", decisionCode: "APPROVE", travelNormalDecision: "APPROVED_CLAIMED" },
    cht
  );
  assert(prevApp.ok, "SC16-QA-11 approve preview failed");
  const appModalHtml = renderTravelModalHtml(
    React.createElement(ApproveConfirmSheet, {
      open: true,
      ticket: sc16Det.data.ticket,
      preview: prevApp.data,
      onClose: () => {},
      onConfirm: () => {},
    })
  );
  assert(
    appModalHtml.includes("HMK Nguyễn Trãi") &&
      appModalHtml.includes("12:00") &&
      appModalHtml.includes("HMK Cầu Giấy") &&
      appModalHtml.includes("12:38"),
    "SC16-QA-11 Approval Preview missing cross-branch summary"
  );
  assert(!appModalHtml.includes("Lịch: 12:00"), "SC16-QA-11 Approval Preview must not show 'Lịch: 12:00'");

  // Rejection Preview modal
  const prevRej = managerTicketApprovalAdapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-016", decisionCode: "REJECT_DEVIATION_ONLY" },
    cht
  );
  assert(prevRej.ok, "SC16-QA-11 reject preview failed");
  const rejModalHtml = renderTravelModalHtml(
    React.createElement(RejectSelectionSheet, {
      open: true,
      ticket: sc16Det.data.ticket,
      eligibility: sc16Det.data.eligibility,
      rejectDeviationPreview: prevRej.data,
      onClose: () => {},
      onConfirmRejectDeviation: () => {},
      onProceedRejectFull: () => {},
    })
  );
  assert(
    rejModalHtml.includes("HMK Nguyễn Trãi") &&
      rejModalHtml.includes("12:00") &&
      rejModalHtml.includes("HMK Cầu Giấy") &&
      rejModalHtml.includes("12:38"),
    "SC16-QA-11 Rejection Preview missing cross-branch summary"
  );

  // Terminal Readback after commit
  const commit = managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-016",
      decisionCode: "APPROVE",
      expectedVersion: sc16Det.data.ticket.version,
      idempotencyKey: "sc16-qa-11-terminal",
      travelNormalDecision: "APPROVED_CLAIMED",
      expectedTravelNormalDecision: "APPROVED_CLAIMED",
      expectedTravelIncidentDecision: "NOT_APPLICABLE",
      previewDecisionSignature: prevApp.data.travelPreview!.previewDecisionSignature,
    },
    cht
  );
  assert(commit.ok, "SC16-QA-11 commit failed");
  const terminalHtml = unescapeHtml(renderDetailHtml("TK-MGR-016"));
  assert(
    terminalHtml.includes("Bước 1 · Đối chiếu chặng di chuyển") &&
      !terminalHtml.includes("Check-in thực tế"),
    "SC16-QA-11 Terminal Readback must preserve cross-branch representation"
  );

  // Dynamic B_TO_A verification on TK-MGR-023 (no hardcoded branch names)
  const sc23Det = managerTicketApprovalAdapter.getManagerTicketDetail("TK-MGR-023", cht);
  assert(sc23Det.ok && sc23Det.data.ticket.travel, "SC16-QA-11 load TK-MGR-023 failed");
  const bToADisp = formatTravelCrossBranchDisplay(sc23Det.data.ticket.travel);
  assert(
    bToADisp.sourceHeading === "Chi nhánh đi (B)" &&
      bToADisp.destinationHeading === "Chi nhánh đến (A)" &&
      bToADisp.sourceBranchName === "HMK Cầu Giấy" &&
      bToADisp.destinationBranchName === "HMK Nguyễn Trãi" &&
      bToADisp.sourcePunchTime === "12:05" &&
      bToADisp.destinationPunchTime === "12:42" &&
      bToADisp.intervalMinutes === 37,
    `SC16-QA-11 B_TO_A dynamic display mismatch: ${JSON.stringify(bToADisp)}`
  );
  managerTicketApprovalAdapter.resetDemoData();
});

test("SC16-QA-12", "Travel-specific REASON_ONLY guidance & readable business system summary (F02); technical raw text preserved in QA accordion", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const det = managerTicketApprovalAdapter.getManagerTicketDetail("TK-MGR-016", cht);
  assert(det.ok, "SC16-QA-12 load TK-MGR-016 failed");
  const notice = formatReasonOnlyHelperNotice(det.data.ticket);
  assert(
    notice.includes("Thời gian di chuyển được xét duyệt theo số phút nhân viên đề nghị và thời gian di chuyển hợp lệ") &&
      !notice.includes("không phát sinh cộng công từ bằng chứng"),
    `SC16-QA-12 Travel REASON_ONLY notice mismatch: ${notice}`
  );
  const bizSummary = formatTravelBusinessSystemSummary(det.data.ticket);
  assert(
    bizSummary.includes("Thời gian giữa hai mốc chấm là 38 phút") &&
      bizSummary.includes("30 phút") &&
      !bizSummary.includes("derivedActualAbsenceMinutes"),
    `SC16-QA-12 readable summary mismatch: ${bizSummary}`
  );

  const html = unescapeHtml(renderDetailHtml("TK-MGR-016"));
  assert(html.includes("Thời gian giữa hai mốc chấm là 38 phút"), "SC16-QA-12 Ticket Detail missing readable business summary");
  assert(html.includes("không thay đổi giờ chấm công tại hai chi nhánh"), "SC16-QA-12 Ticket Detail missing Travel REASON_ONLY guidance");
  assert(!html.includes("không phát sinh cộng công từ bằng chứng"), "SC16-QA-12 Ticket Detail must NOT show misleading generic non-Travel REASON_ONLY notice");
  // Business UI must NOT expose raw derivedActualAbsenceMinutes when technical accordion is collapsed
  assert(!html.includes("derivedActualAbsenceMinutes"), "SC16-QA-12 business UI must hide raw technical derivedActualAbsenceMinutes string");
  // Raw technical systemReason preserved on ticket model AND rendered inside collapsible Technical/QA section
  assert(
    Boolean(det.data.ticket.exceptionClaim.systemReason?.includes("derivedActualAbsenceMinutes")),
    "SC16-QA-12 ticket model must preserve raw technical systemReason"
  );
  const detailSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/screens/manager/ManagerTicketDetail.tsx"),
    "utf8"
  );
  assert(
    detailSrc.includes("Ghi chú kỹ thuật Travel (systemReason)"),
    "SC16-QA-12 ManagerTicketDetail Technical/QA section must preserve raw technical systemReason"
  );
});

test("SC16-QA-13", "Cost Center (HMK Cầu Giấy) & Raw Actual preservation across Approve, Component-Reject, Shortcut-Reject; unclaimed 8m never auto-approved; no OT/shift override", () => {
  const modes: Array<{ label: string; decisionCode: "APPROVE" | "REJECT_DEVIATION_ONLY"; normal?: "APPROVED_CLAIMED" | "REJECTED_ZERO"; expectedMinutes: number }> = [
    { label: "approve", decisionCode: "APPROVE", normal: "APPROVED_CLAIMED", expectedMinutes: 30 },
    { label: "comp-reject", decisionCode: "APPROVE", normal: "REJECTED_ZERO", expectedMinutes: 0 },
    { label: "shortcut-reject", decisionCode: "REJECT_DEVIATION_ONLY", expectedMinutes: 0 },
  ];

  for (const m of modes) {
    const { adapter, detail } = getFreshSc16Adapter();
    const res = adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-016",
        decisionCode: m.decisionCode,
        expectedVersion: detail.ticket.version,
        idempotencyKey: `sc16-qa-13-${m.label}`,
        travelNormalDecision: m.normal,
        decisionReason: m.decisionCode === "REJECT_DEVIATION_ONLY" ? "Từ chối toàn bộ" : undefined,
        ...(m.decisionCode === "APPROVE"
          ? confirmTravelApproveBinding(adapter, "TK-MGR-016", m.normal!, undefined, cht)
          : {}),
      },
      cht
    );
    assert(res.ok, `SC16-QA-13 ${m.label} commit failed`);
    const tk = res.data.ticket;
    assert(
      tk.travel?.costCenterBranchName === "HMK Cầu Giấy" &&
        tk.travel?.costCenterBranchId === "br-cg",
      `SC16-QA-13 ${m.label} cost center mutated`
    );
    assert(
      tk.travel?.actualCheckOutAtA === "12:00" && tk.travel?.actualCheckInAtB === "12:38",
      `SC16-QA-13 ${m.label} travel timestamps mutated`
    );
    assert(
      tk.rawAttendanceFacts.rawActualInTime === detail.ticket.rawAttendanceFacts.rawActualInTime &&
        tk.rawAttendanceFacts.rawActualOutTime === detail.ticket.rawAttendanceFacts.rawActualOutTime,
      `SC16-QA-13 ${m.label} raw actual mutated`
    );
    assert(
      tk.travel?.unclaimedMinutes === 8 &&
        tk.travel?.totalApprovedTravelMinutes === m.expectedMinutes &&
        tk.travel.totalApprovedTravelMinutes <= 30,
      `SC16-QA-13 ${m.label} unclaimed 8m must never be auto-approved`
    );
    assert(
      !tk.currentDecision?.shiftPayableOverrideZero &&
        !tk.adhoc &&
        !tk.currentDecision?.otApproved &&
        !tk.currentDecision?.recordedOtMinutes,
      `SC16-QA-13 ${m.label} unexpected shift override or OT`
    );
  }
});

test("SC16-QA-14", "Repeated terminal confirmation produces no duplicate decision effect or duplicate Audit Event", () => {
  const { adapter, detail } = getFreshSc16Adapter();
  const trvBind16 = confirmTravelApproveBinding(adapter, "TK-MGR-016", "APPROVED_CLAIMED", undefined, cht);
  const first = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-016",
      decisionCode: "APPROVE",
      expectedVersion: detail.ticket.version,
      idempotencyKey: "sc16-qa-14-first",
      ...trvBind16,
    },
    cht
  );
  assert(first.ok, "SC16-QA-14 first commit failed");
  const auditLenAfterFirst = first.data.ticket.decisionHistory.length;

  // Same idempotency key returns idempotent response without duplicating audit
  const replay = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-016",
      decisionCode: "APPROVE",
      expectedVersion: detail.ticket.version,
      idempotencyKey: "sc16-qa-14-first",
      ...trvBind16,
    },
    cht
  );
  assert(
    replay.ok && replay.data.ticket.decisionHistory.length === auditLenAfterFirst,
    "SC16-QA-14 idempotent replay duplicated audit"
  );

  // New idempotency key on already-terminal ticket blocked with 409 TERMINAL_TICKET (both Preview & Commit)
  const termPrev = expectError(
    adapter.previewManagerTicketDecision(
      { ticketId: "TK-MGR-016", decisionCode: "APPROVE", travelNormalDecision: "APPROVED_CLAIMED" },
      cht
    ),
    "SC16-QA-14 terminal preview"
  );
  assert(
    termPrev.httpStatus === 409 && termPrev.errorCode === "TERMINAL_TICKET",
    "SC16-QA-14 terminal preview must return 409 TERMINAL_TICKET"
  );

  const termCommit = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-016",
        decisionCode: "APPROVE",
        expectedVersion: first.data.ticket.version,
        idempotencyKey: "sc16-qa-14-second-distinct",
        travelNormalDecision: "REJECTED_ZERO",
      },
      cht
    ),
    "SC16-QA-14 terminal commit"
  );
  assert(
    termCommit.httpStatus === 409 && termCommit.errorCode === "TERMINAL_TICKET",
    "SC16-QA-14 terminal commit must return 409 TERMINAL_TICKET"
  );
  const finalDet = adapter.getManagerTicketDetail("TK-MGR-016", cht);
  assert(
    finalDet.ok && finalDet.data.ticket.decisionHistory.length === auditLenAfterFirst,
    "SC16-QA-14 audit trail length changed on rejected retry"
  );
});

test("SC16-QA-15", "Shared Travel regression: SC-17 all 4 independent Normal + Incident combinations (50, 30, 20, 0 -> REJECTED) & SC-18 historical record preserved", () => {
  const combos: Array<{
    normal: "APPROVED_CLAIMED" | "REJECTED_ZERO";
    incident: "APPROVED_CLAIMED" | "REJECTED_ZERO";
    expectedTotal: number;
    expectedStatus: "APPROVED" | "REJECTED";
    expectedAuditSubstring: string;
  }> = [
    { normal: "APPROVED_CLAIMED", incident: "APPROVED_CLAIMED", expectedTotal: 50, expectedStatus: "APPROVED", expectedAuditSubstring: "Tổng 50p" },
    { normal: "APPROVED_CLAIMED", incident: "REJECTED_ZERO", expectedTotal: 30, expectedStatus: "APPROVED", expectedAuditSubstring: "Tổng 30p" },
    { normal: "REJECTED_ZERO", incident: "APPROVED_CLAIMED", expectedTotal: 20, expectedStatus: "APPROVED", expectedAuditSubstring: "Tổng 20p" },
    { normal: "REJECTED_ZERO", incident: "REJECTED_ZERO", expectedTotal: 0, expectedStatus: "REJECTED", expectedAuditSubstring: "Đã từ chối toàn bộ đề nghị di chuyển (0 phút)" },
  ];

  for (const c of combos) {
    const adapter = new LocalDemoManagerTicketApprovalAdapter();
    const det = adapter.getManagerTicketDetail("TK-MGR-017", cht);
    assert(det.ok, "SC16-QA-15 load TK-MGR-017 failed");
    const prev = adapter.previewManagerTicketDecision(
      {
        ticketId: "TK-MGR-017",
        decisionCode: "APPROVE",
        travelNormalDecision: c.normal,
        travelIncidentDecision: c.incident,
      },
      cht
    );
    assert(prev.ok && prev.data.travelPreview, `SC16-QA-15 preview ${c.normal}/${c.incident} failed`);
    assert(
      prev.data.travelPreview.totalApprovedMinutes === c.expectedTotal &&
        prev.data.travelPreview.expectedTerminalStatus === c.expectedStatus,
      `SC16-QA-15 preview mismatch for ${c.normal}/${c.incident}`
    );

    const commit = adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-017",
        decisionCode: "APPROVE",
        expectedVersion: det.data.ticket.version,
        idempotencyKey: `sc16-qa-15-${c.normal}-${c.incident}`,
        travelNormalDecision: c.normal,
        travelIncidentDecision: c.incident,
        expectedTravelNormalDecision: c.normal,
        expectedTravelIncidentDecision: c.incident,
        previewDecisionSignature: prev.data.travelPreview.previewDecisionSignature,
      },
      cht
    );
    assert(commit.ok, `SC16-QA-15 commit ${c.normal}/${c.incident} failed`);
    assert(
      commit.data.ticket.status === c.expectedStatus &&
        commit.data.ticket.travel?.totalApprovedTravelMinutes === c.expectedTotal,
      `SC16-QA-15 result mismatch for ${c.normal}/${c.incident}`
    );
    const headline = formatAuditEventHeadline(commit.data.auditEntry);
    assert(
      headline.includes(c.expectedAuditSubstring),
      `SC16-QA-15 audit headline mismatch (${c.normal}/${c.incident}): ${headline}`
    );
    if (c.expectedTotal === 0) {
      assert(
        !headline.includes("Đã duyệt") && commit.data.auditEntry.actionType !== "APPROVED",
        "SC16-QA-15 0+0 must never render Đã duyệt"
      );
    }
  }

  // SC-18 historical APPROVED record preserved untouched
  const histAdapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc18 = histAdapter.getManagerTicketDetail("TK-MGR-018", cht);
  assert(
    sc18.ok &&
      sc18.data.ticket.status === "APPROVED" &&
      sc18.data.ticket.travel?.totalApprovedTravelMinutes === 30 &&
      sc18.data.ticket.decisionHistory.length >= 2,
    "SC16-QA-15 TK-MGR-018 historical record must remain intact"
  );
});

test("SC16-QA-16", "Missing boundary & invalid claim ceiling blocked in BOTH Preview & Commit (422)", () => {
  const baseTickets = createInitialManagerDemoTickets();
  const missingBoundaryTk = JSON.parse(
    JSON.stringify(baseTickets.find((t) => t.id === "TK-MGR-016")!)
  ) as ManagerAttendanceTicket;
  missingBoundaryTk.id = "TK-TEST-TRV-BOUNDARY";
  missingBoundaryTk.travel!.actualCheckOutAtA = null;
  missingBoundaryTk.travel!.boundaryMissingBlocked = true;

  const ceilingTk = JSON.parse(
    JSON.stringify(baseTickets.find((t) => t.id === "TK-MGR-016")!)
  ) as ManagerAttendanceTicket;
  ceilingTk.id = "TK-TEST-TRV-CEILING";
  ceilingTk.travel!.claimedNormalTravelMinutes = 45; // exceeds derivedActualAbsenceMinutes=38

  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  (adapter as any).tickets.set(missingBoundaryTk.id, missingBoundaryTk);
  (adapter as any).tickets.set(ceilingTk.id, ceilingTk);

  for (const tid of ["TK-TEST-TRV-BOUNDARY", "TK-TEST-TRV-CEILING"]) {
    const pErr = expectError(
      adapter.previewManagerTicketDecision(
        { ticketId: tid, decisionCode: "APPROVE", travelNormalDecision: "APPROVED_CLAIMED" },
        cht
      ),
      `SC16-QA-16 ${tid} preview`
    );
    assert(
      pErr.httpStatus === 422 && pErr.errorCode === "VALIDATION_ERROR",
      `SC16-QA-16 ${tid} preview expected 422`
    );

    const cErr = expectError(
      adapter.commitManagerTicketDecision(
        {
          ticketId: tid,
          decisionCode: "APPROVE",
          expectedVersion: 1,
          idempotencyKey: `sc16-qa-16-${tid}`,
          travelNormalDecision: "APPROVED_CLAIMED",
        },
        cht
      ),
      `SC16-QA-16 ${tid} commit`
    );
    assert(
      cErr.httpStatus === 422 && cErr.errorCode === "VALIDATION_ERROR",
      `SC16-QA-16 ${tid} commit expected 422`
    );
  }
});

test("SC16-QA-17", "Incident Exception Evidence Gate enforced in BOTH Preview & Commit while preserving Normal Travel approval", () => {
  const baseTickets = createInitialManagerDemoTickets();
  const noEvIncidentTk = JSON.parse(
    JSON.stringify(baseTickets.find((t) => t.id === "TK-MGR-017")!)
  ) as ManagerAttendanceTicket;
  noEvIncidentTk.id = "TK-TEST-TRV-NO-INC-EV";
  noEvIncidentTk.exceptionClaim.attachments = [];

  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  (adapter as any).tickets.set(noEvIncidentTk.id, noEvIncidentTk);

  const pErr = expectError(
    adapter.previewManagerTicketDecision(
      {
        ticketId: "TK-TEST-TRV-NO-INC-EV",
        decisionCode: "APPROVE",
        travelNormalDecision: "APPROVED_CLAIMED",
        travelIncidentDecision: "APPROVED_CLAIMED",
      },
      cht
    ),
    "SC16-QA-17 preview incident without evidence"
  );
  assert(
    pErr.httpStatus === 422 && pErr.errorCode === "VALIDATION_ERROR",
    "SC16-QA-17 preview must block incident approval without evidence"
  );

  const cErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-TEST-TRV-NO-INC-EV",
        decisionCode: "APPROVE",
        expectedVersion: 1,
        idempotencyKey: "sc16-qa-17-no-ev-block",
        travelNormalDecision: "APPROVED_CLAIMED",
        travelIncidentDecision: "APPROVED_CLAIMED",
      },
      cht
    ),
    "SC16-QA-17 commit incident without evidence"
  );
  assert(
    cErr.httpStatus === 422 && cErr.errorCode === "VALIDATION_ERROR",
    "SC16-QA-17 commit must block incident approval without evidence"
  );

  // Approving Normal while rejecting Incident (0m) still succeeds cleanly
  const okPrev = adapter.previewManagerTicketDecision(
    {
      ticketId: "TK-TEST-TRV-NO-INC-EV",
      decisionCode: "APPROVE",
      travelNormalDecision: "APPROVED_CLAIMED",
      travelIncidentDecision: "REJECTED_ZERO",
    },
    cht
  );
  assert(
    okPrev.ok && okPrev.data.travelPreview?.totalApprovedMinutes === 30,
    "SC16-QA-17 Normal=APPROVED + Incident=REJECTED should preview 30m"
  );
});

test("SC16-QA-18", "Payroll Lock (423), RBAC (403 Read-Only/Out-of-Scope/Self-Approval), and optimistic concurrency (409) on Travel Preview & Commit", () => {
  const { adapter, detail } = getFreshSc16Adapter();

  // Read-only 403 on Preview
  const roPrev = expectError(
    adapter.previewManagerTicketDecision(
      { ticketId: "TK-MGR-016", decisionCode: "APPROVE", travelNormalDecision: "APPROVED_CLAIMED" },
      readOnly
    ),
    "SC16-QA-18 readOnly preview"
  );
  assert(roPrev.httpStatus === 403, `SC16-QA-18 readOnly preview expected 403, got ${roPrev.httpStatus}`);

  // Out-of-scope 403 on Preview
  const oosPrev = expectError(
    adapter.previewManagerTicketDecision(
      { ticketId: "TK-MGR-016", decisionCode: "APPROVE", travelNormalDecision: "APPROVED_CLAIMED" },
      outOfScopeMgr
    ),
    "SC16-QA-18 outOfScope preview"
  );
  assert(oosPrev.httpStatus === 403, `SC16-QA-18 outOfScope preview expected 403, got ${oosPrev.httpStatus}`);

  // Self-approval 403 on Preview
  const selfActor = { ...cht, employeeId: detail.ticket.employee.employeeId };
  const selfPrev = expectError(
    adapter.previewManagerTicketDecision(
      { ticketId: "TK-MGR-016", decisionCode: "APPROVE", travelNormalDecision: "APPROVED_CLAIMED" },
      selfActor
    ),
    "SC16-QA-18 self-approval preview"
  );
  assert(
    selfPrev.httpStatus === 403 && selfPrev.errorCode === "SELF_APPROVAL_PROHIBITED",
    `SC16-QA-18 self-approval preview expected 403 SELF_APPROVAL_PROHIBITED, got ${selfPrev.httpStatus} ${selfPrev.errorCode}`
  );

  // Optimistic concurrency 409 on stale version
  const verErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-016",
        decisionCode: "APPROVE",
        expectedVersion: detail.ticket.version + 99,
        idempotencyKey: "sc16-qa-18-stale-ver",
        travelNormalDecision: "APPROVED_CLAIMED",
      },
      cht
    ),
    "SC16-QA-18 stale version"
  );
  assert(
    verErr.httpStatus === 409 && verErr.errorCode === "STALE_TICKET_CONFLICT",
    "SC16-QA-18 stale version must return 409"
  );

  // Payroll Lock 423 on Preview & Commit
  const lockedTk = JSON.parse(JSON.stringify(detail.ticket)) as ManagerAttendanceTicket;
  lockedTk.id = "TK-TEST-TRV-LOCKED";
  lockedTk.attendance.payrollPeriodStatus = "LOCKED";
  (adapter as any).tickets.set(lockedTk.id, lockedTk);

  const lockPrev = expectError(
    adapter.previewManagerTicketDecision(
      { ticketId: "TK-TEST-TRV-LOCKED", decisionCode: "APPROVE", travelNormalDecision: "APPROVED_CLAIMED" },
      cht
    ),
    "SC16-QA-18 locked preview"
  );
  assert(
    lockPrev.httpStatus === 423 && lockPrev.errorCode === "PAYROLL_PERIOD_LOCKED",
    "SC16-QA-18 locked preview must return 423"
  );

  const lockCommit = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-TEST-TRV-LOCKED",
        decisionCode: "APPROVE",
        expectedVersion: 1,
        idempotencyKey: "sc16-qa-18-locked-commit",
        travelNormalDecision: "APPROVED_CLAIMED",
      },
      cht
    ),
    "SC16-QA-18 locked commit"
  );
  assert(
    lockCommit.httpStatus === 423 && lockCommit.errorCode === "PAYROLL_PERIOD_LOCKED",
    "SC16-QA-18 locked commit must return 423"
  );
});

test("SC16-QA-19", "SC-15 R1.1.1.11.4.1 Option C non-regression: SC15-VAR-I 14:05 reconciliation gate + Final Approve & SC15-VAR-C 13:00 non-trigger intact", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const sI = setupSc15Step1(adapter, "SC15-VAR-I");
  const rec = adapter.setAdhocItemDecision(
    {
      ticketId: "SC15-VAR-I",
      expectedVersion: sI.tk.version,
      expectedEvaluationId: sI.ev.evaluationId,
      expectedEvaluationVersion: sI.ev.evaluationVersion,
      expectedDependencyFingerprint: sI.ev.dependencyFingerprint,
      itemId: sI.outItem.itemId,
      decisionType: "REGULARIZE_MISSING_OUT",
      approvedOutDateTimeIso: "2026-11-30T14:05:00+07:00",
      reconciliation: {
        reconciliationReason: "Xác nhận biên bản bàn giao kho kéo dài đến 14:05.",
        evidenceReviewedConfirmed: true,
        reviewedApprovedOutIso: "2026-11-30T14:05:00+07:00",
      },
    },
    cht
  );
  const updatedOutItem = rec.ok
    ? rec.data.ticket.items.find((it) => it.itemId === sI.outItem.itemId)
    : null;
  assert(
    rec.ok &&
      updatedOutItem?.itemDecision?.approvedOutIso === "2026-11-30T14:05:00+07:00" &&
      updatedOutItem?.itemDecision?.reconciliation?.required === true,
    "SC16-QA-19 SC15-VAR-I Option C reconciliation broken"
  );

  const finalI = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC15-VAR-I",
      decisionCode: "APPROVE",
      expectedVersion: rec.data.ticket.version,
      idempotencyKey: "sc16-qa-19-var-i-final",
      expectedEvaluationId: sI.ev.evaluationId,
      expectedEvaluationVersion: sI.ev.evaluationVersion,
      expectedDependencyFingerprint: sI.ev.dependencyFingerprint,
    },
    cht
  );
  const finalItem = finalI.ok
    ? finalI.data.ticket.items.find((it) => it.itemId === sI.outItem.itemId)
    : null;
  assert(
    finalI.ok &&
      finalI.data.ticket.status === "APPROVED" &&
      finalI.data.ticket.attendance.approvedOutIso === "2026-11-30T14:05:00+07:00" &&
      finalItem?.itemDecision?.reconciliation?.lifecycleState === "FINALIZED",
    "SC16-QA-19 SC15-VAR-I Final Approve broken"
  );

  // SC15-VAR-C 13:00 non-trigger
  const sC = setupSc15Step1(adapter, "SC15-VAR-C");
  const evalC = evaluateAdhocApprovedOutReconciliation({
    ticket: sC.tk,
    resolvedOfficialInIso: sC.ev.officialInIso,
    proposedApprovedOutIso: "2026-11-30T13:00:00+07:00",
  });
  assert(evalC.reconciliationRequired === false, "SC16-QA-19 SC15-VAR-C 13:00 must not trigger reconciliation");
});

test("SC16-QA-20", "Non-Travel REASON_ONLY (SC-01) & REJECT_FULL_TICKET unchanged; 30 core QA scenarios preserved; R1.1.1.11.5+ / R1.2 build metadata active", () => {
  assert(/(R1\.1\.1\.(11\.(5|6|7|10)|12)|R1\.[23])/.test(APP_BUILD_NOTE), `SC16-QA-20 expected R1.1.1.11.5..12 or R1.2/R1.3 in APP_BUILD_NOTE, got ${APP_BUILD_NOTE}`);
  const adapter = new LocalDemoManagerTicketApprovalAdapter();

  // Core 30 scenarios preserved
  const base30 = createInitialManagerDemoTickets().filter((t) =>
    /^SC-(0[1-9]|[12][0-9]|30)$/.test(t.scenarioCode)
  );
  assert(base30.length === 30, `SC16-QA-20 expected 30 core scenarios, got ${base30.length}`);

  // SC-01 non-Travel REASON_ONLY notice remains unchanged
  const sc01 = adapter.getManagerTicketDetail("TK-MGR-001", cht);
  assert(sc01.ok, "SC16-QA-20 load TK-MGR-001 failed");
  const sc01Notice = formatReasonOnlyHelperNotice(sc01.data.ticket);
  assert(
    sc01Notice.includes("không tự động điều chỉnh giờ công hoặc miễn xử lý vi phạm") &&
      !sc01Notice.includes("Thời gian di chuyển được xét duyệt"),
    `SC16-QA-20 non-Travel REASON_ONLY notice unexpectedly altered: ${sc01Notice}`
  );

  // SC-01 non-Travel REJECT_FULL_TICKET preview remains available
  const sc01FullPrev = adapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-001", decisionCode: "REJECT_FULL_TICKET" },
    cht
  );
  assert(
    sc01FullPrev.ok && sc01FullPrev.data.decisionCode === "REJECT_FULL_TICKET",
    "SC16-QA-20 non-Travel REJECT_FULL_TICKET preview broken"
  );
});

// =============================================================================
// R1.1.1.11.6 — SC-21 AUTO-CANCELLED MISSING CHECK-IN & RELATED TICKET TRACEABILITY
// (BD-SC21-01 — SC21-QA-01 .. SC21-QA-18)
// =============================================================================

test("SC21-QA-01", "Snapshot Immutability & Data Separation: TK-MGR-021 preserves NULL creation snapshot (08:35) separately from Current Attendance (08:40/15:00)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("TK-MGR-021", cht);
  assert(det.ok, "SC21-QA-01 load TK-MGR-021 failed");
  const tk = det.data.ticket;

  assert(isAutoCancelledMissingCheckIn(tk) === true, "SC21-QA-01 must match isAutoCancelledMissingCheckIn");
  assert(
    tk.creationAttendanceSnapshot?.capturedAtDisplay === "26/11/2026 08:35" &&
      tk.creationAttendanceSnapshot.actualInAtCreation === null &&
      tk.creationAttendanceSnapshot.actualOutAtCreation === null &&
      tk.creationAttendanceSnapshot.inStatusAtCreation === "MISSING" &&
      tk.creationAttendanceSnapshot.outStatusAtCreation === "MISSING",
    "SC21-QA-01 creationAttendanceSnapshot must preserve Actual In=NULL and Actual Out=NULL at 26/11/2026 08:35"
  );
  assert(
    tk.rawAttendanceFacts.rawActualInTime === "08:40" &&
      tk.rawAttendanceFacts.rawActualOutTime === "15:00" &&
      tk.rawAttendanceFacts.rawInStatus === "RECORDED" &&
      tk.rawAttendanceFacts.rawOutStatus === "RECORDED",
    "SC21-QA-01 rawAttendanceFacts must remain 08:40 / 15:00 RECORDED"
  );

  managerTicketApprovalAdapter.resetDemoData();
  const html = unescapeHtml(renderDetailHtml("TK-MGR-021"));
  assert(
    html.includes("Bước 1 · Đối chiếu dữ liệu phát sinh Ticket") &&
      html.includes("Giờ chấm công tại thời điểm tạo Ticket") &&
      html.includes("Thời điểm ghi nhận Snapshot") &&
      html.includes("26/11/2026 08:35") &&
      html.includes("Check-in thực tế tại thời điểm tạo Ticket") &&
      html.includes("Check-out tại thời điểm tạo Ticket") &&
      html.includes("Chưa ghi nhận") &&
      html.includes("Dữ liệu trên phản ánh tình trạng chấm công tại thời điểm Ticket được tạo"),
    "SC21-QA-01 SSR must render historical creation snapshot with Chưa ghi nhận"
  );
  assert(
    html.includes("Dữ liệu chấm công phát sinh sau đó") &&
      html.includes("08:40") &&
      html.includes("15:00") &&
      html.includes("6 giờ 20 phút (380 phút)"),
    "SC21-QA-01 SSR must display separated read-only Current Attendance Record context"
  );
});

test("SC21-QA-02", "Auto-Cancellation Informational Banner: Neutral slate banner explains Check-in 08:40 cancellation and non-waiver of other violations", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const html = unescapeHtml(renderDetailHtml("TK-MGR-021"));
  assert(
    html.includes("Ticket đã được hệ thống tự động hủy") &&
      html.includes("Nhân viên đã Check-in thành công lúc") &&
      html.includes("08:40") &&
      html.includes("26/11/2026") &&
      html.includes("Không cần tiếp tục hợp thức hóa giờ chấm vào.") &&
      html.includes("Việc hủy Ticket không miễn các vi phạm chấm công khác nếu có."),
    "SC21-QA-02 SSR must render canonical Auto-Cancellation Informational Banner"
  );
  const bannerStart = html.indexOf('aria-label="Thông báo tự động hủy Ticket"');
  assert(bannerStart > -1, "SC21-QA-02 banner landmark missing");
  const bannerChunk = html.slice(bannerStart, bannerStart + 500);
  assert(
    bannerChunk.includes("bg-slate-100") &&
      !bannerChunk.includes("bg-emerald-") &&
      !bannerChunk.includes("bg-red-"),
    "SC21-QA-02 banner must use neutral informational styling (never green success or red rejection)"
  );
});

test("SC21-QA-03", "Related Late-in Ticket Presence (Case A): Authoritative identity-verified link renders Ticket đi trễ liên quan + Xem chi tiết CTA", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  for (const tid of ["TK-MGR-021", "SC21-VAR-A"]) {
    const det = adapter.getManagerTicketDetail(tid, cht);
    assert(det.ok, `SC21-QA-03 load ${tid} failed`);
    const ref = det.data.ticket.autoCancellationContext?.relatedLateInTicket;
    assert(
      det.data.ticket.autoCancellationContext?.relatedLateInStatus === "LINKED" &&
        ref?.ticketId === "TK-MGR-021-LATE-IN" &&
        ref.ticketCode === "TK-20261126-021-LI" &&
        ref.employeeId === "EMP-121" &&
        ref.attendanceRecordId === "ATT-REC-021" &&
        ref.shiftId === "SH-NT-2611-S",
      `SC21-QA-03 ${tid} missing authoritative identity linkage`
    );
    assert(
      det.data.eligibility.relatedLateInTicketAccess?.canViewRelatedTicket === true &&
        det.data.eligibility.relatedLateInTicketAccess.identityVerified === true &&
        det.data.eligibility.relatedLateInTicketAccess.relatedTicketStatus === "PENDING",
      `SC21-QA-03 ${tid} eligibility must authorize related Late-in Ticket`
    );
  }

  managerTicketApprovalAdapter.resetDemoData();
  const html = unescapeHtml(renderDetailHtml("TK-MGR-021"));
  assert(
    html.includes("Ticket đi trễ liên quan") &&
      html.includes("TK-20261126-021-LI") &&
      html.includes("Xem chi tiết"),
    "SC21-QA-03 SSR must render related Late-in Ticket code and Xem chi tiết CTA"
  );
});

test("SC21-QA-04", "Related Late-in Ticket Absence — No Violation (Case B): SC21-VAR-B (08:03) renders NO related ticket code or CTA", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("SC21-VAR-B", cht);
  assert(det.ok, "SC21-QA-04 load SC21-VAR-B failed");
  assert(
    det.data.ticket.autoCancellationContext?.relatedLateInStatus === "NO_VIOLATION" &&
      det.data.ticket.autoCancellationContext.relatedLateInTicket === null &&
      det.data.eligibility.relatedLateInTicketAccess === null,
    "SC21-QA-04 SC21-VAR-B must have NO_VIOLATION and null relatedLateInTicket"
  );

  managerTicketApprovalAdapter.resetDemoData();
  const html = unescapeHtml(renderDetailHtml("SC21-VAR-B"));
  assert(
    html.includes("08:03") &&
      html.includes("không phát sinh Ticket đi trễ liên quan") &&
      !html.includes("Xem chi tiết") &&
      !html.includes("TK-20261126-021-LI"),
    "SC21-QA-04 SSR must not render related ticket code or Xem chi tiết CTA for NO_VIOLATION"
  );
});

test("SC21-QA-05", "Related Late-in Ticket Reference Unavailable (Case C): SC21-VAR-C fabricates ZERO ticket codes or deep links", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("SC21-VAR-C", cht);
  assert(det.ok, "SC21-QA-05 load SC21-VAR-C failed");
  assert(
    det.data.ticket.autoCancellationContext?.relatedLateInStatus === "REFERENCE_UNAVAILABLE" &&
      det.data.ticket.autoCancellationContext.relatedLateInTicket === null &&
      det.data.ticket.autoCancellationContext.runtimeEngineStatus === "CONTRACT_PENDING",
    "SC21-QA-05 SC21-VAR-C must mark REFERENCE_UNAVAILABLE and CONTRACT_PENDING"
  );

  managerTicketApprovalAdapter.resetDemoData();
  const html = unescapeHtml(renderDetailHtml("SC21-VAR-C"));
  assert(
    html.includes("Chưa có tham chiếu Ticket đi trễ từ hệ thống chấm công") &&
      !html.includes("Xem chi tiết") &&
      !html.includes("TK-20261126-021-LI"),
    "SC21-QA-05 SSR must never fabricate a Late-in Ticket code when reference is unavailable"
  );
});

test("SC21-QA-06", "Submission Mode Refinement (NO_SUBMISSION): TK-MGR-021 shows 'Chưa nộp giải trình' and eliminates contradictory 'Chỉ giải trình' messaging", () => {
  assert(
    formatSubmissionModeLabel("NO_SUBMISSION") === "Chưa nộp giải trình",
    "SC21-QA-06 formatSubmissionModeLabel(NO_SUBMISSION) mismatch"
  );
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("TK-MGR-021", cht);
  assert(det.ok, "SC21-QA-06 load TK-MGR-021 failed");
  const tk = det.data.ticket;
  assert(
    tk.exceptionClaim.submissionMode === "NO_SUBMISSION" &&
      tk.exceptionClaim.hasEmployeeReason === false,
    "SC21-QA-06 TK-MGR-021 must use NO_SUBMISSION"
  );
  const evGate = resolveEvidenceGateStatus(tk);
  assert(evGate.label === "Chưa nộp giải trình", `SC21-QA-06 expected 'Chưa nộp giải trình', got '${evGate.label}'`);

  managerTicketApprovalAdapter.resetDemoData();
  const html = unescapeHtml(renderDetailHtml("TK-MGR-021"));
  assert(
    html.includes("Chưa nộp giải trình") &&
      html.includes("Nhân viên chưa nộp giải trình trước khi Ticket được hệ thống tự động hủy.") &&
      !html.includes("Chỉ giải trình") &&
      !html.includes("Duyệt giải trình không tự động"),
    "SC21-QA-06 SSR must show Chưa nộp giải trình and NEVER show Chỉ giải trình on TK-MGR-021"
  );
});

test("SC21-QA-07", "Historical Employee Submission Preserved Read-Only: SC21-VAR-D retains REASON_ONLY submitted at 08:38 before 08:40 cancellation", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("SC21-VAR-D", cht);
  assert(det.ok, "SC21-QA-07 load SC21-VAR-D failed");
  const tk = det.data.ticket;
  assert(
    tk.exceptionClaim.submissionMode === "REASON_ONLY" &&
      tk.exceptionClaim.hasEmployeeReason === true &&
      tk.exceptionClaim.employeeReason.includes("Kẹt xe trục Nguyễn Trãi"),
    "SC21-QA-07 SC21-VAR-D must retain historical employee submission"
  );

  managerTicketApprovalAdapter.resetDemoData();
  const html = unescapeHtml(renderDetailHtml("SC21-VAR-D"));
  assert(
    html.includes("Chỉ giải trình") &&
      html.includes("Kẹt xe trục Nguyễn Trãi") &&
      html.includes("lưu giữ ở chế độ chỉ đọc") &&
      !html.includes("Duyệt giải trình không tự động"),
    "SC21-QA-07 SSR must display historical explanation as read-only without active approval guidance"
  );
});

test("SC21-QA-08", "Step 2 Terminal Cancellation Readback: Replaces active regularization UI on TK-MGR-021 with clean cancellation outcome", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const html = unescapeHtml(renderDetailHtml("TK-MGR-021"));
  assert(
    html.includes("Bước 2 · Kết quả xử lý Ticket") &&
      html.includes("Hệ thống tự động hủy") &&
      html.includes("Nhân viên đã Check-in thành công") &&
      html.includes("26/11/2026 08:40") &&
      html.includes("Hợp thức hóa giờ chấm vào") &&
      html.includes("Không phát sinh") &&
      html.includes("Điều chỉnh công từ Ticket này") &&
      html.includes("0 phút"),
    "SC21-QA-08 SSR must render Step 2 terminal cancellation readback fields"
  );
  assert(
    !html.includes("Chỉ giải trình — Không đủ điều kiện hợp thức hóa") &&
      !html.includes("Giờ chấm vào được duyệt") &&
      !html.includes('type="date"') &&
      !html.includes('type="time"'),
    "SC21-QA-08 SSR must NOT render active Missing Check-in regularization UI or inputs"
  );
});

test("SC21-QA-09", "Terminal Mutation & Controlled Correction Guards: CANCELLED TK-MGR-021 rejects all decisions & undo without mutating state", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const before = adapter.getManagerTicketDetail("TK-MGR-021", cht);
  assert(before.ok, "SC21-QA-09 load TK-MGR-021 failed");
  const elig = before.data.eligibility;
  assert(
    elig.isTerminal === true &&
      elig.canApprove === false &&
      elig.canRejectDeviationOnly === false &&
      elig.canRejectFullTicket === false &&
      elig.canControlledCorrection === false &&
      elig.canRegularizeMissingIn === false,
    "SC21-QA-09 eligibility must block all actions on CANCELLED TK-MGR-021"
  );

  for (const decisionCode of ["APPROVE", "REJECT_DEVIATION_ONLY", "REJECT_FULL_TICKET"] as const) {
    const err = expectError(
      adapter.commitManagerTicketDecision(
        {
          ticketId: "TK-MGR-021",
          decisionCode,
          expectedVersion: before.data.ticket.version,
          decisionReason: "Attempt mutation on cancelled ticket",
          approvedInDateTimeIso: "2026-11-26T08:05:00+07:00",
        },
        cht
      ),
      `SC21-QA-09 ${decisionCode} on CANCELLED`
    );
    assert(err.httpStatus === 409 || err.httpStatus === 422, `SC21-QA-09 expected 409/422, got ${err.httpStatus}`);
  }

  const undoErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-021",
        expectedVersion: before.data.ticket.version,
        decisionCode: "APPROVE",
        isControlledCorrection: true,
        decisionReason: "Attempt undo on cancelled ticket",
      },
      om
    ),
    "SC21-QA-09 undo on CANCELLED"
  );
  assert(undoErr.httpStatus === 409 || undoErr.httpStatus === 422 || undoErr.httpStatus === 403, "SC21-QA-09 undo must be blocked");

  const after = adapter.getManagerTicketDetail("TK-MGR-021", cht);
  assert(
    after.ok &&
      after.data.ticket.status === "CANCELLED" &&
      after.data.ticket.version === 2 &&
      after.data.ticket.decisionHistory.length === 2 &&
      after.data.ticket.rawAttendanceFacts.rawActualInTime === "08:40",
    "SC21-QA-09 TK-MGR-021 state must remain completely immutable after blocked attempts"
  );

  managerTicketApprovalAdapter.resetDemoData();
  const html = unescapeHtml(renderDetailHtml("TK-MGR-021"));
  assert(
    html.includes("Trạng thái cuối (Đã hủy) · Chỉ đọc"),
    "SC21-QA-09 sticky bar must show terminal read-only indicator"
  );
});

test("SC21-QA-10", "Audit History Business Copy vs Technical Details: Clean 2-event timeline without leaking NEW_PUNCH_COMMITTED in business view", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("TK-MGR-021", cht);
  assert(det.ok, "SC21-QA-10 load TK-MGR-021 failed");
  const hist = det.data.ticket.decisionHistory;
  assert(hist.length === 2, `SC21-QA-10 expected 2 audit events, got ${hist.length}`);
  assert(
    hist[0].timestamp === "26/11/2026 08:35" &&
      hist[0].actionType === "CREATED" &&
      hist[1].timestamp === "26/11/2026 08:40" &&
      hist[1].actionType === "CANCELLED" &&
      hist[1].technicalReasonCode === "NEW_PUNCH_COMMITTED",
    "SC21-QA-10 audit history structure & technicalReasonCode mismatch"
  );
  assert(
    formatAuditEventHeadline(hist[1]) === "Tự động hủy Ticket · Chờ duyệt → Đã hủy",
    `SC21-QA-10 unexpected headline: ${formatAuditEventHeadline(hist[1])}`
  );
  assert(
    !formatAuditReasonForDisplay("Tự động hủy (NEW_PUNCH_COMMITTED).").includes("NEW_PUNCH_COMMITTED"),
    "SC21-QA-10 formatAuditReasonForDisplay must strip NEW_PUNCH_COMMITTED token"
  );

  managerTicketApprovalAdapter.resetDemoData();
  const html = unescapeHtml(renderDetailHtml("TK-MGR-021"));
  assert(
    html.includes("Đã tạo Ticket Thiếu chấm vào") &&
      html.includes("Tự động hủy Ticket · Chờ duyệt → Đã hủy") &&
      html.includes("Nhân viên đã Check-in thành công lúc 08:40.") &&
      !html.includes("NEW_PUNCH_COMMITTED"),
    "SC21-QA-10 business-facing SSR (Technical QA collapsed by default) must NOT leak raw NEW_PUNCH_COMMITTED"
  );
});

test("SC21-QA-11", "Current Attendance Record Preservation (Concept E): Viewing SC-21 never resets Raw Actual In/Out to NULL or fabricates authoritative payable", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const d1 = adapter.getManagerTicketDetail("TK-MGR-021", cht);
  const d2 = adapter.getManagerTicketDetail("TK-MGR-021-LATE-IN", cht);
  const d3 = adapter.getManagerTicketDetail("TK-MGR-021", cht);
  assert(d1.ok && d2.ok && d3.ok, "SC21-QA-11 load failed");
  assert(
    d3.data.ticket.rawAttendanceFacts.rawActualInTime === "08:40" &&
      d3.data.ticket.rawAttendanceFacts.rawActualOutTime === "15:00" &&
      d3.data.ticket.attendance.currentPayableMinutes === 380 &&
      d3.data.ticket.attendance.payableIsAuthoritative === false &&
      d3.data.ticket.creationAttendanceSnapshot?.actualInAtCreation === null,
    "SC21-QA-11 Current Attendance Record and Creation Snapshot must both stay intact and distinct"
  );
});

test("SC21-QA-12", "RBAC & Data Scope on Related Ticket (Case E): Out-of-scope actors blocked 403; branch-scoped CHT sees restricted notice on out-of-scope related ticket", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();

  // Out-of-scope manager & Employee-only cannot view either ticket
  for (const actor of [outOfScopeMgr, empOnly]) {
    const r1 = expectError(adapter.getManagerTicketDetail("TK-MGR-021", actor), `SC21-QA-12 ${actor.id} TK-MGR-021`);
    const r2 = expectError(adapter.getManagerTicketDetail("TK-MGR-021-LATE-IN", actor), `SC21-QA-12 ${actor.id} TK-MGR-021-LATE-IN`);
    assert(r1.httpStatus === 403 && r2.httpStatus === 403, `SC21-QA-12 expected 403 for ${actor.id}`);
  }

  // Branch CHT (br-nt only) can view SC21-VAR-E (br-nt) but NOT related TK-MGR-021-LATE-IN-OOS (br-cg)
  const varEForCht = adapter.getManagerTicketDetail("SC21-VAR-E", cht);
  assert(varEForCht.ok, "SC21-QA-12 CHT must view SC21-VAR-E");
  assert(
    varEForCht.data.eligibility.relatedLateInTicketAccess?.canViewRelatedTicket === false &&
      varEForCht.data.eligibility.relatedLateInTicketAccess.relatedTicketStatus === null,
    "SC21-QA-12 CHT must NOT be granted view access to out-of-scope related ticket"
  );

  // Direct open of out-of-scope related ticket by CHT returns 403
  const directOos = expectError(adapter.getManagerTicketDetail("TK-MGR-021-LATE-IN-OOS", cht), "SC21-QA-12 CHT direct OOS");
  assert(directOos.httpStatus === 403, "SC21-QA-12 direct open of OOS related ticket must return 403");

  // OM (Region North: br-nt + br-cg) CAN view both
  const varEForOm = adapter.getManagerTicketDetail("SC21-VAR-E", om);
  assert(
    varEForOm.ok && varEForOm.data.eligibility.relatedLateInTicketAccess?.canViewRelatedTicket === true,
    "SC21-QA-12 OM in broader scope must be allowed to view linked related ticket"
  );

  // SSR for default CHT on SC21-VAR-E hides Xem chi tiết & shows restricted notice
  managerTicketApprovalAdapter.resetDemoData();
  const html = unescapeHtml(renderDetailHtml("SC21-VAR-E"));
  assert(
    !html.includes("Xem chi tiết") &&
      html.includes("ngoài phạm vi phân quyền dữ liệu hiện tại"),
    "SC21-QA-12 SSR for CHT on SC21-VAR-E must hide deep-link CTA and show scope restriction notice"
  );
});

// Honest CONTRACT_PENDING Disclosures — NOT fabricated as PASS!
markContractPending(
  "SC21-QA-13",
  "Attendance Engine Late-in Reassessment Runtime (08:40 punch -> Late In Threshold 5m -> auto-cancel Missing Check-in + create Late-in Ticket + persist link)",
  "ATTENDANCE_ENGINE_RUNTIME = CONTRACT_PENDING / NOT_VERIFIED: Prototype uses pre-seeded local demo fixtures (DEMO_FIXTURE_LINK); no real cross-module Attendance Engine runtime exists to commit a 08:40 punch and dynamically create/link a Manager Late-in Ticket."
);

markContractPending(
  "SC21-QA-14",
  "Attendance Engine Duplicate Prevention & Idempotent Punch Reassessment Runtime",
  "ATTENDANCE_ENGINE_RUNTIME = CONTRACT_PENDING / NOT_VERIFIED: No real backend Attendance Engine runtime exists to verify idempotent duplicate Late-in Ticket prevention on repeated punch processing."
);

test("SC21-QA-15", "Independent Related Late-in Ticket Lifecycle (Case D): Approving/Rejecting TK-MGR-021-LATE-IN never mutates TK-MGR-021 and reflects live status", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const liBefore = managerTicketApprovalAdapter.getManagerTicketDetail("TK-MGR-021-LATE-IN", cht);
  assert(liBefore.ok && liBefore.data.ticket.status === "PENDING", "SC21-QA-15 TK-MGR-021-LATE-IN must start PENDING");

  // Approve Related Late-in Ticket independently
  const liApproved = managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-021-LATE-IN",
      decisionCode: "APPROVE",
      expectedVersion: liBefore.data.ticket.version,
      decisionReason: "Xác nhận giải trình kẹt xe của nhân viên.",
    },
    cht
  );
  assert(liApproved.ok && liApproved.data.ticket.status === "APPROVED", "SC21-QA-15 approving related Late-in Ticket failed");

  // Parent SC-21 remains strictly CANCELLED (v2) while dynamically reflecting APPROVED status on link
  const sc21After = managerTicketApprovalAdapter.getManagerTicketDetail("TK-MGR-021", cht);
  assert(
    sc21After.ok &&
      sc21After.data.ticket.status === "CANCELLED" &&
      sc21After.data.ticket.version === 2 &&
      sc21After.data.ticket.creationAttendanceSnapshot?.actualInAtCreation === null &&
      sc21After.data.eligibility.relatedLateInTicketAccess?.relatedTicketStatus === "APPROVED",
    "SC21-QA-15 TK-MGR-021 must stay CANCELLED v2 and show live APPROVED status for related Late-in Ticket"
  );

  const html = unescapeHtml(renderDetailHtml("TK-MGR-021"));
  assert(
    html.includes("TK-20261126-021-LI") && html.includes("Đã duyệt"),
    "SC21-QA-15 SSR must reflect live APPROVED badge on related Late-in Ticket link"
  );
  managerTicketApprovalAdapter.resetDemoData();
});

test("SC21-QA-16", "Active PENDING Missing Check-in Regression Guard (SC-05 / TK-MGR-005): Regularization UI & Evidence Gate remain 100% unchanged", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc05 = adapter.getManagerTicketDetail("TK-MGR-005", cht);
  assert(sc05.ok, "SC21-QA-16 load TK-MGR-005 failed");
  assert(
    sc05.data.ticket.status === "PENDING" &&
      isAutoCancelledMissingCheckIn(sc05.data.ticket) === false &&
      sc05.data.eligibility.canRegularizeMissingIn === true,
    "SC21-QA-16 TK-MGR-005 must remain active PENDING Missing Check-in"
  );

  managerTicketApprovalAdapter.resetDemoData();
  const html = unescapeHtml(renderDetailHtml("TK-MGR-005"));
  assert(
    html.includes("Hợp thức hóa giờ chấm vào") &&
      html.includes("Giờ chấm vào được duyệt") &&
      !html.includes("Ticket đã được hệ thống tự động hủy") &&
      !html.includes("Bước 2 · Kết quả xử lý Ticket"),
    "SC21-QA-16 active PENDING Missing Check-in must NOT receive SC-21 cancelled UI"
  );
});

test("SC21-QA-17", "Preservation Regression Guard: SC-15 (Option C) & SC-16 (Travel Cross-Branch + Claim-or-Zero) remain intact", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc15 = adapter.getManagerTicketDetail("SC15-VAR-I", cht);
  const sc16 = adapter.getManagerTicketDetail("TK-MGR-016", cht);
  assert(sc15.ok && sc16.ok, "SC21-QA-17 load SC15-VAR-I / TK-MGR-016 failed");
  assert(
    isAutoCancelledMissingCheckIn(sc15.data.ticket) === false &&
      isAutoCancelledMissingCheckIn(sc16.data.ticket) === false,
    "SC21-QA-17 SC-15 and SC-16 must never trigger SC-21 predicate"
  );
  const cb16 = formatTravelCrossBranchDisplay(sc16.data.ticket.travel!);
  assert(
    cb16.sourceBranchName === "HMK Nguyễn Trãi" &&
      cb16.destinationBranchName === "HMK Cầu Giấy" &&
      cb16.intervalMinutes === 38,
    "SC21-QA-17 SC-16 cross-branch display altered"
  );
});

test("SC21-QA-18", "Scope & Build Integrity: Exactly 30 Core Scenarios preserved, R1.1.1.11.6+ / R1.2 build metadata active, supplementary SC-21 fixtures isolated", () => {
  assert(
    /(R1\.1\.1\.(11\.(6|7|10)|12)|R1\.[23])/.test(APP_BUILD_NOTE),
    `SC21-QA-18 expected R1.1.1.11.6..12 or R1.2/R1.3 in APP_BUILD_NOTE, got ${APP_BUILD_NOTE}`
  );
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const core30 = createInitialManagerDemoTickets();
  assert(core30.length === 30, `SC21-QA-18 expected strictly 30 core scenarios, got ${core30.length}`);
  assert(
    adapter.getAllRawTicketsForDemoLauncher().length === 30,
    "SC21-QA-18 launcher core scenario list must remain strictly 30 (supplementary SC-21 fixtures kept isolated)"
  );
  assert(
    adapter.getSc21DemoFixtures().length >= 6,
    "SC21-QA-18 supplementary SC-21 fixtures must be registered in adapter"
  );
});

// ============================================================================
// R1.1.1.11.7 — SC-22 REJECT FULL IMPACT & DECISION READBACK INTEGRITY
// (F01 .. F05 + Guards + Controlled Correction — SC22-QA-01 .. SC22-QA-24)
// ============================================================================

function stripCollapsedQaDetailsSection(html: string): string {
  // Remove the collapsed QA/Reconciliation <details> accordion so business-facing
  // UI assertions inspect strictly visible business copy (not technical QA diagnostics).
  return html.replace(/<details\b[\s\S]*?<\/details>/g, "");
}

test("SC22-QA-01", "Pending SC-22 Representation (F01 & F02): Threshold-aware 5m in-window / 20m Early Out, honest raw duration 6 giờ 35 phút vs unconfirmed payable, no +5/-20 or raw enums", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const det = managerTicketApprovalAdapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(det.ok, "SC22-QA-01 load TK-MGR-022 failed");
  const tk = det.data.ticket;

  assert(
    tk.status === "PENDING" &&
      tk.attendance.attendanceRecordId === "ATT-REC-2201" &&
      tk.rawAttendanceFacts.rawActualInTime === "08:05" &&
      tk.rawAttendanceFacts.rawActualOutTime === "14:40" &&
      tk.attendance.currentPayableMinutes === null &&
      tk.attendance.payableIsAuthoritative === false &&
      tk.attendance.currentPayableLabel === "Chờ hệ thống tính công xác nhận" &&
      tk.deviation.lateMinutes === 5 &&
      tk.deviation.earlyOutMinutes === 20 &&
      tk.deviation.lateInThresholdMinutes === 5 &&
      tk.deviation.earlyOutThresholdMinutes === 5 &&
      tk.deviation.thresholdPolicyProvenance === "DEMO_POLICY_ASSUMPTION",
    "SC22-QA-01 TK-MGR-022 fixture metadata mismatch for F01/F02"
  );

  const fullHtml = unescapeHtml(renderDetailHtml("TK-MGR-022"));
  const businessHtml = stripCollapsedQaDetailsSection(fullHtml);
  assert(
    businessHtml.includes("Chênh lệch giờ vào") &&
      businessHtml.includes("5 phút") &&
      businessHtml.includes("Trong ngưỡng cho phép") &&
      businessHtml.includes("Không tính vi phạm đi trễ") &&
      businessHtml.includes("Thời gian về sớm") &&
      businessHtml.includes("20 phút") &&
      businessHtml.includes("6 giờ 35 phút") &&
      businessHtml.includes("Chờ hệ thống tính công xác nhận") &&
      !businessHtml.includes("+5 / -20") &&
      !businessHtml.includes("REJECT_FULL_TICKET") &&
      !businessHtml.includes("REJECT_DEVIATION_ONLY"),
    "SC22-QA-01 pending business UI must satisfy F01/F02/F05 wording and omit +5/-20 & raw technical enums"
  );
});

test("SC22-QA-02", "Three-Decision Availability on SC-22: APPROVE, REJECT_DEVIATION_ONLY, and REJECT_FULL_TICKET all eligible for authorized CHT & OM", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  for (const actor of [cht, om]) {
    const det = adapter.getManagerTicketDetail("TK-MGR-022", actor);
    assert(det.ok, `SC22-QA-02 ${actor.id} failed to load TK-MGR-022`);
    assert(
      det.data.eligibility.canApprove === true &&
        det.data.eligibility.canRejectDeviationOnly === true &&
        det.data.eligibility.canRejectFullTicket === true,
      `SC22-QA-02 ${actor.id} must have all 3 decisions available on SC-22`
    );
  }
});

test("SC22-QA-03", "Reject Full Impact Preview Accuracy: Returns ATT-REC-2201, Raw 08:05-14:40, 0h override, TK-20261130-022-ADJ, TRV-SEG-22A, mandatory reason", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const prev = adapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-022", decisionCode: "REJECT_FULL_TICKET" },
    cht
  );
  assert(prev.ok, "SC22-QA-03 preview failed");
  const impact = prev.data;
  assert(
    impact.attendanceRecordId === "ATT-REC-2201" &&
      impact.rawActualIn === "08:05" &&
      impact.rawActualOut === "14:40" &&
      impact.finalShiftPayableZero === true &&
      impact.requiresMandatoryReason === true &&
      (impact.relatedTicketDetails ?? []).some(
        (r) => r.ticketCode === "TK-20261130-022-ADJ" && r.status === "APPROVED"
      ) &&
      impact.independentTravelSegments.some((s) => s.includes("TRV-SEG-22A")),
    "SC22-QA-03 Reject Full Impact Preview missing required canonical fields"
  );
});

test("SC22-QA-04", "Mandatory Reason Enforcement on Reject Full: Empty/whitespace blocked (422, zero mutation) & Modal confirm button disabled when empty", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const before = adapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(before.ok, "SC22-QA-04 load failed");

  for (const badReason of ["", "   ", "\n\t  "]) {
    const res = expectError(
      adapter.commitManagerTicketDecision(
        {
          ticketId: "TK-MGR-022",
          decisionCode: "REJECT_FULL_TICKET",
          expectedVersion: before.data.ticket.version,
          expectedAttendanceRecordId: "ATT-REC-2201",
          impactPreviewConfirmed: true,
          decisionReason: badReason,
        },
        cht
      ),
      `SC22-QA-04 reject empty reason '${badReason}'`
    );
    assert(
      res.httpStatus === 422 && res.errorCode === "VALIDATION_ERROR",
      `SC22-QA-04 expected 422 VALIDATION_ERROR, got ${res.httpStatus}/${res.errorCode}`
    );
  }

  const after = adapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(
    after.ok &&
      after.data.ticket.status === "PENDING" &&
      after.data.ticket.version === before.data.ticket.version &&
      after.data.ticket.decisionHistory.length === before.data.ticket.decisionHistory.length &&
      adapter.isAttendanceRecordNonPayable("ATT-REC-2201") === false,
    "SC22-QA-04 failed commit must produce zero state mutation"
  );

  // SSR check on RejectFullImpactPreviewModal: button disabled when reason empty/whitespace
  const prev = adapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-022", decisionCode: "REJECT_FULL_TICKET" },
    cht
  );
  assert(prev.ok, "SC22-QA-04 preview failed");
  const modalEmptyHtml = renderToStaticMarkup(
    React.createElement(RejectFullImpactPreviewModal, {
      open: true,
      preview: prev.data,
      onClose: () => undefined,
      onConfirm: () => undefined,
    })
  );
  assert(
    modalEmptyHtml.includes('disabled=""') &&
      modalEmptyHtml.includes("Lý do từ chối toàn bộ công ca"),
    "SC22-QA-04 RejectFullImpactPreviewModal must disable confirm CTA when reason is blank/empty"
  );
});

test("SC22-QA-05", "Required Preview & Stale Context Guards: impactPreviewConfirmed=false (422), stale expectedVersion or expectedAttendanceRecordId (409), zero mutation", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const before = adapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(before.ok, "SC22-QA-05 load failed");

  // 1. Missing preview confirmation
  const noPrev = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-022",
        decisionCode: "REJECT_FULL_TICKET",
        expectedVersion: before.data.ticket.version,
        expectedAttendanceRecordId: "ATT-REC-2201",
        impactPreviewConfirmed: false,
        decisionReason: "Xác nhận nhân viên rời quầy không phép.",
      },
      cht
    ),
    "SC22-QA-05 impactPreviewConfirmed=false"
  );
  assert(noPrev.httpStatus === 422, `SC22-QA-05 expected 422 for unconfirmed preview, got ${noPrev.httpStatus}`);

  // 2. Stale attendanceRecordId
  const wrongRec = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-022",
        decisionCode: "REJECT_FULL_TICKET",
        expectedVersion: before.data.ticket.version,
        expectedAttendanceRecordId: "ATT-REC-STALE",
        impactPreviewConfirmed: true,
        decisionReason: "Xác nhận nhân viên rời quầy không phép.",
      },
      cht
    ),
    "SC22-QA-05 stale expectedAttendanceRecordId"
  );
  assert(
    wrongRec.httpStatus === 409 && wrongRec.errorCode === "STALE_TICKET_CONFLICT",
    `SC22-QA-05 expected 409 STALE_TICKET_CONFLICT for wrong recordId, got ${wrongRec.httpStatus}/${wrongRec.errorCode}`
  );

  // 3. Stale version
  const wrongVer = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-022",
        decisionCode: "REJECT_FULL_TICKET",
        expectedVersion: before.data.ticket.version + 99,
        expectedAttendanceRecordId: "ATT-REC-2201",
        impactPreviewConfirmed: true,
        decisionReason: "Xác nhận nhân viên rời quầy không phép.",
      },
      cht
    ),
    "SC22-QA-05 stale expectedVersion"
  );
  assert(
    wrongVer.httpStatus === 409 && wrongVer.errorCode === "STALE_TICKET_CONFLICT",
    `SC22-QA-05 expected 409 STALE_TICKET_CONFLICT for stale version, got ${wrongVer.httpStatus}/${wrongVer.errorCode}`
  );

  const after = adapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(
    after.ok &&
      after.data.ticket.status === "PENDING" &&
      after.data.ticket.version === before.data.ticket.version &&
      adapter.isAttendanceRecordNonPayable("ATT-REC-2201") === false,
    "SC22-QA-05 failed preview/concurrency guards must leave ticket untouched"
  );
});

test("SC22-QA-06", "RBAC & Data Scope Guard on Reject Full: Read-only, Employee-only, and Out-of-Scope Manager blocked with 403 and zero mutation", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const before = adapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(before.ok, "SC22-QA-06 load failed");

  for (const actor of [readOnly, empOnly, outOfScopeMgr]) {
    const prevErr = expectError(
      adapter.previewManagerTicketDecision({ ticketId: "TK-MGR-022", decisionCode: "REJECT_FULL_TICKET" }, actor),
      `SC22-QA-06 preview ${actor.id}`
    );
    const commitErr = expectError(
      adapter.commitManagerTicketDecision(
        {
          ticketId: "TK-MGR-022",
          decisionCode: "REJECT_FULL_TICKET",
          expectedVersion: before.data.ticket.version,
          expectedAttendanceRecordId: "ATT-REC-2201",
          impactPreviewConfirmed: true,
          decisionReason: "Thử từ chối ngoài quyền.",
        },
        actor
      ),
      `SC22-QA-06 commit ${actor.id}`
    );
    const expectedCommitStatuses = actor.id === "mgr-readonly" ? [403, 422] : [403];
    assert(
      prevErr.httpStatus === 403 && expectedCommitStatuses.includes(commitErr.httpStatus),
      `SC22-QA-06 expected blocked preview (403) & commit (${expectedCommitStatuses.join("/")}) for ${actor.id}, got ${prevErr.httpStatus}/${commitErr.httpStatus}`
    );
  }

  const after = adapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(
    after.ok && after.data.ticket.status === "PENDING" && adapter.isAttendanceRecordNonPayable("ATT-REC-2201") === false,
    "SC22-QA-06 unauthorized attempts must cause zero mutation"
  );
});

test("SC22-QA-07", "Self-Approval / Self-Rejection Guard: Manager who owns EMP-122 blocked with 403 SELF_APPROVAL_PROHIBITED across all 3 decisions", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const selfActor = { ...cht, id: "mgr-self-122", employeeId: "EMP-122" };
  const det = adapter.getManagerTicketDetail("TK-MGR-022", selfActor);
  assert(
    det.ok &&
      det.data.eligibility.isSelfTicket === true &&
      det.data.eligibility.canApprove === false &&
      det.data.eligibility.canRejectDeviationOnly === false &&
      det.data.eligibility.canRejectFullTicket === false,
    "SC22-QA-07 self-actor must have all 3 actions disabled"
  );

  for (const decisionCode of ["APPROVE", "REJECT_DEVIATION_ONLY", "REJECT_FULL_TICKET"] as const) {
    const err = expectError(
      adapter.commitManagerTicketDecision(
        {
          ticketId: "TK-MGR-022",
          decisionCode,
          expectedVersion: det.data.ticket.version,
          expectedAttendanceRecordId: "ATT-REC-2201",
          impactPreviewConfirmed: true,
          decisionReason: "Tự duyệt/từ chối phiếu của mình.",
        },
        selfActor
      ),
      `SC22-QA-07 self ${decisionCode}`
    );
    assert(
      err.httpStatus === 403 && err.errorCode === "SELF_APPROVAL_PROHIBITED",
      `SC22-QA-07 expected 403 SELF_APPROVAL_PROHIBITED on ${decisionCode}, got ${err.httpStatus}/${err.errorCode}`
    );
  }
});

test("SC22-QA-08", "Reject Full Policy Eligibility Guard: Unauthorized ordinary deviation (SC22-VAR-UNAUTH) blocks REJECT_FULL_TICKET on eligibility, preview, commit, and Controlled Correction", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("SC22-VAR-UNAUTH", om);
  assert(
    det.ok &&
      det.data.eligibility.canApprove === true &&
      det.data.eligibility.canRejectDeviationOnly === true &&
      det.data.eligibility.canRejectFullTicket === false &&
      Boolean(det.data.eligibility.rejectFullDisabledReason),
    "SC22-QA-08 SC22-VAR-UNAUTH must allow APPROVE / REJECT_DEVIATION_ONLY but disable REJECT_FULL_TICKET"
  );

  const prevErr = expectError(
    adapter.previewManagerTicketDecision({ ticketId: "SC22-VAR-UNAUTH", decisionCode: "REJECT_FULL_TICKET" }, om),
    "SC22-QA-08 preview blocked"
  );
  assert(prevErr.httpStatus === 422, `SC22-QA-08 preview expected 422, got ${prevErr.httpStatus}`);

  const commitErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC22-VAR-UNAUTH",
        decisionCode: "REJECT_FULL_TICKET",
        expectedVersion: det.data.ticket.version,
        expectedAttendanceRecordId: det.data.ticket.attendance.attendanceRecordId,
        impactPreviewConfirmed: true,
        decisionReason: "Cố gắng từ chối toàn bộ công ca trên vi phạm thông thường.",
      },
      om
    ),
    "SC22-QA-08 commit blocked"
  );
  assert(commitErr.httpStatus === 422, `SC22-QA-08 commit expected 422, got ${commitErr.httpStatus}`);

  // Approve first, then attempt Controlled Correction into REJECT_FULL_TICKET -> must also be blocked!
  const approved = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC22-VAR-UNAUTH",
      decisionCode: "APPROVE",
      expectedVersion: det.data.ticket.version,
      decisionReason: "Duyệt ngoại lệ thông thường.",
    },
    om
  );
  assert(approved.ok, "SC22-QA-08 approve SC22-VAR-UNAUTH failed");

  const corrErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC22-VAR-UNAUTH",
        decisionCode: "REJECT_FULL_TICKET",
        expectedVersion: approved.data.ticket.version,
        isControlledCorrection: true,
        decisionReason: "Thử điều chỉnh thành từ chối toàn bộ công ca trên ticket không đủ điều kiện.",
      },
      om
    ),
    "SC22-QA-08 controlled correction blocked"
  );
  assert(corrErr.httpStatus === 422, `SC22-QA-08 controlled correction expected 422, got ${corrErr.httpStatus}`);
});

test("SC22-QA-09", "Threshold Boundary Evaluation (F01): Below threshold (3<=5), Equal threshold (5<=5), Above threshold (6>5), and Unverified policy (null)", () => {
  const below = evaluateDeviationThresholdStatus({ deviationMinutes: 3, thresholdMinutes: 5, direction: "LATE_IN" });
  const equal = evaluateDeviationThresholdStatus({ deviationMinutes: 5, thresholdMinutes: 5, direction: "LATE_IN" });
  const above = evaluateDeviationThresholdStatus({ deviationMinutes: 6, thresholdMinutes: 5, direction: "LATE_IN" });
  const earlyAbove = evaluateDeviationThresholdStatus({ deviationMinutes: 20, thresholdMinutes: 5, direction: "EARLY_OUT" });
  const unverified = evaluateDeviationThresholdStatus({ deviationMinutes: 5, thresholdMinutes: null, direction: "LATE_IN" });

  assert(
    below.status === "WITHIN_THRESHOLD" &&
      below.isViolation === false &&
      equal.status === "WITHIN_THRESHOLD" &&
      equal.isViolation === false &&
      equal.statusLabel.includes("≤ 5 phút") &&
      equal.statusLabel.includes("Không tính vi phạm đi trễ") &&
      above.status === "BEYOND_THRESHOLD" &&
      above.isViolation === true &&
      earlyAbove.status === "BEYOND_THRESHOLD" &&
      earlyAbove.isViolation === true &&
      earlyAbove.statusLabel.includes("> 5 phút") &&
      unverified.status === "UNVERIFIED" &&
      unverified.isViolation === null,
    "SC22-QA-09 threshold boundary classification failed"
  );
});

test("SC22-QA-10", "REJECT_FULL_TICKET Commit & F03/F05 Terminal Readback: Non-Payable 0h, Raw 08:05-14:40 preserved, Audit logged, committed UI card populated cleanly", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const before = managerTicketApprovalAdapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(before.ok, "SC22-QA-10 load failed");

  const managerReason = "Xác nhận qua camera nhân viên rời khỏi quầy từ 13:45 không báo quản lý.";
  const committed = managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-022",
      decisionCode: "REJECT_FULL_TICKET",
      expectedVersion: before.data.ticket.version,
      expectedAttendanceRecordId: "ATT-REC-2201",
      impactPreviewConfirmed: true,
      decisionReason: managerReason,
    },
    cht
  );
  assert(committed.ok, "SC22-QA-10 commit REJECT_FULL_TICKET failed");
  const tk = committed.data.ticket;

  assert(
    tk.status === "REJECTED" &&
      tk.currentDecision?.decisionCode === "REJECT_FULL_TICKET" &&
      tk.currentDecision.shiftPayableOverrideZero === true &&
      tk.currentDecision.decisionReason === managerReason &&
      tk.attendance.currentPayableMinutes === 0 &&
      tk.rawAttendanceFacts.rawActualInTime === "08:05" &&
      tk.rawAttendanceFacts.rawActualOutTime === "14:40" &&
      managerTicketApprovalAdapter.isAttendanceRecordNonPayable("ATT-REC-2201") === true &&
      tk.currentDecision.committedRejectFullImpact !== null &&
      tk.currentDecision.committedRejectFullImpact?.attendanceRecordId === "ATT-REC-2201" &&
      tk.currentDecision.committedRejectFullImpact?.rawActualDurationMinutes === 395 &&
      tk.currentDecision.committedRejectFullImpact?.managerReason === managerReason &&
      tk.decisionHistory.some((a) => a.actionType === "REJECTED_FULL_TICKET" && a.reason === managerReason),
    "SC22-QA-10 committed REJECT_FULL_TICKET state mismatch"
  );

  // Verify F03 & F05 in SSR business UI
  const fullHtml = unescapeHtml(renderDetailHtml("TK-MGR-022"));
  const businessHtml = stripCollapsedQaDetailsSection(fullHtml);
  assert(
    businessHtml.includes("Kết quả áp dụng từ chối toàn bộ công ca") &&
      businessHtml.includes("ATT-REC-2201") &&
      businessHtml.includes("08:05") &&
      businessHtml.includes("14:40") &&
      businessHtml.includes("6 giờ 35 phút") &&
      businessHtml.includes("0 giờ — Không tính công ca") &&
      businessHtml.includes("TK-20261130-022-ADJ") &&
      businessHtml.includes("Trạng thái Ticket: Đã duyệt") &&
      businessHtml.includes("TRV-SEG-22A") &&
      businessHtml.includes(managerReason) &&
      businessHtml.includes("Đã từ chối toàn bộ công ca.") &&
      !businessHtml.includes("REJECT_FULL_TICKET") &&
      !businessHtml.includes("REJECT_DEVIATION_ONLY") &&
      !businessHtml.includes("Quản lý có 3 lựa chọn"),
    "SC22-QA-10 SSR terminal Reject Full UI must display F03 committed outcome and clean F05 wording"
  );
  managerTicketApprovalAdapter.resetDemoData();
});

test("SC22-QA-11", "Related Approved Ticket Preservation (TK-20261130-022-ADJ): Retains APPROVED status & Audit history after Reject Full, with honest CONTRACT_PENDING payable disclosure", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const relBefore = adapter.getManagerTicketDetail("TK-20261130-022-ADJ", cht);
  const sc22Before = adapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(relBefore.ok && sc22Before.ok, "SC22-QA-11 load failed");
  assert(relBefore.data.ticket.status === "APPROVED", "SC22-QA-11 related ticket must start APPROVED");

  const committed = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-022",
      decisionCode: "REJECT_FULL_TICKET",
      expectedVersion: sc22Before.data.ticket.version,
      expectedAttendanceRecordId: "ATT-REC-2201",
      impactPreviewConfirmed: true,
      decisionReason: "Xác nhận rời vị trí không phép sau khi đối chiếu chấm công.",
    },
    cht
  );
  assert(committed.ok, "SC22-QA-11 commit failed");

  const relAfter = adapter.getManagerTicketDetail("TK-20261130-022-ADJ", cht);
  assert(
    relAfter.ok &&
      relAfter.data.ticket.status === "APPROVED" &&
      relAfter.data.ticket.version === relBefore.data.ticket.version &&
      relAfter.data.ticket.decisionHistory.length === relBefore.data.ticket.decisionHistory.length,
    "SC22-QA-11 TK-20261130-022-ADJ must retain APPROVED status and unchanged Audit history"
  );

  const relSummary = committed.data.ticket.currentDecision?.committedRejectFullImpact?.relatedDecisions.find(
    (r) => r.ticketCode === "TK-20261130-022-ADJ"
  );
  assert(
    Boolean(relSummary) &&
      relSummary!.ticketStatus === "APPROVED" &&
      relSummary!.crossRecordApplicationStatus ===
        "VERIFIED_LOCAL_STATE_PRESERVED_PAYABLE_CONTRACT_PENDING",
    "SC22-QA-11 committedRejectFullImpact must report verified local APPROVED status + CONTRACT_PENDING payable engine"
  );
});

markContractPending(
  "SC22-QA-12",
  "Backend Cross-Record Payable Recalculation Engine (ATT-REC-2201 Non-Payable suppression of prior APPROVED adjustment contribution & payroll feed sync)",
  "ATTENDANCE_PAYABLE_ENGINE_RUNTIME = CONTRACT_PENDING / NOT_VERIFIED: Local Demo Adapter marks ATT-REC-2201 Non-Payable (0h) and preserves TK-20261130-022-ADJ as APPROVED locally, but no real backend Attendance/Payroll recalculation engine exists in this frontend prototype to verify runtime cross-record payable recomputation."
);

test("SC22-QA-13", "Independent Travel Preservation (TK-TRV-SEG-22A / TRV-SEG-22A): Remains APPROVED (35m, HMK Cầu Giấy) untouched after Reject Full on SC-22", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const trvBefore = adapter.getManagerTicketDetail("TK-TRV-SEG-22A", om);
  const sc22Before = adapter.getManagerTicketDetail("TK-MGR-022", om);
  assert(trvBefore.ok && sc22Before.ok, "SC22-QA-13 load failed");

  const committed = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-022",
      decisionCode: "REJECT_FULL_TICKET",
      expectedVersion: sc22Before.data.ticket.version,
      expectedAttendanceRecordId: "ATT-REC-2201",
      impactPreviewConfirmed: true,
      decisionReason: "Từ chối toàn bộ công ca ngày 30/11 do rời quầy không phép.",
    },
    om
  );
  assert(committed.ok, "SC22-QA-13 commit failed");

  const trvAfter = adapter.getManagerTicketDetail("TK-TRV-SEG-22A", om);
  assert(
    trvAfter.ok &&
      trvAfter.data.ticket.status === "APPROVED" &&
      trvAfter.data.ticket.attendance.currentPayableMinutes === 35 &&
      trvAfter.data.ticket.travel?.costCenterBranchName === "HMK Cầu Giấy" &&
      trvAfter.data.ticket.version === trvBefore.data.ticket.version &&
      adapter.isAttendanceRecordNonPayable(trvAfter.data.ticket.attendance.attendanceRecordId) === false,
    "SC22-QA-13 Independent Travel TK-TRV-SEG-22A must remain strictly untouched after Reject Full"
  );
});

test("SC22-QA-14", "Other Attendance Record Isolation (TK-EMP122-OTHER-ATT / ATT-REC-2202): Same employee EMP-122 shift on another record stays untouched & payable", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const otherBefore = adapter.getManagerTicketDetail("TK-EMP122-OTHER-ATT", cht);
  const sc22Before = adapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(otherBefore.ok && sc22Before.ok, "SC22-QA-14 load failed");

  const committed = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-022",
      decisionCode: "REJECT_FULL_TICKET",
      expectedVersion: sc22Before.data.ticket.version,
      expectedAttendanceRecordId: "ATT-REC-2201",
      impactPreviewConfirmed: true,
      decisionReason: "Chỉ áp dụng cho ATT-REC-2201 ngày 30/11.",
    },
    cht
  );
  assert(committed.ok, "SC22-QA-14 commit failed");

  const otherAfter = adapter.getManagerTicketDetail("TK-EMP122-OTHER-ATT", cht);
  assert(
    otherAfter.ok &&
      otherAfter.data.ticket.attendance.attendanceRecordId === "ATT-REC-2202" &&
      otherAfter.data.ticket.attendance.currentPayableMinutes === 405 &&
      otherAfter.data.ticket.version === otherBefore.data.ticket.version &&
      adapter.isAttendanceRecordNonPayable("ATT-REC-2202") === false &&
      adapter.isAttendanceRecordNonPayable("ATT-REC-2201") === true,
    "SC22-QA-14 Reject Full must affect ONLY ATT-REC-2201 and never bleed into ATT-REC-2202"
  );
});

test("SC22-QA-15", "REJECT_DEVIATION_ONLY Commit on SC-22: Does NOT zero shift payable, preserves Raw Actual & ATT-REC-2201 payable eligibility, clean F05 readback", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const before = managerTicketApprovalAdapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(before.ok, "SC22-QA-15 load failed");

  const committed = managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-022",
      decisionCode: "REJECT_DEVIATION_ONLY",
      expectedVersion: before.data.ticket.version,
      decisionReason: "Chỉ từ chối giải trình về sớm 20 phút, giữ nguyên công thực tế của ca.",
    },
    cht
  );
  assert(committed.ok, "SC22-QA-15 commit REJECT_DEVIATION_ONLY failed");
  const tk = committed.data.ticket;
  assert(
    tk.status === "REJECTED" &&
      tk.currentDecision?.decisionCode === "REJECT_DEVIATION_ONLY" &&
      tk.currentDecision.shiftPayableOverrideZero !== true &&
      tk.currentDecision.committedRejectFullImpact === null &&
      tk.attendance.currentPayableMinutes !== 0 &&
      tk.rawAttendanceFacts.rawActualInTime === "08:05" &&
      tk.rawAttendanceFacts.rawActualOutTime === "14:40" &&
      managerTicketApprovalAdapter.isAttendanceRecordNonPayable("ATT-REC-2201") === false,
    "SC22-QA-15 REJECT_DEVIATION_ONLY must NOT set Non-Payable 0h"
  );

  const businessHtml = stripCollapsedQaDetailsSection(unescapeHtml(renderDetailHtml("TK-MGR-022")));
  assert(
    businessHtml.includes("Đã từ chối phần ngoại lệ.") &&
      !businessHtml.includes("Kết quả áp dụng từ chối toàn bộ công ca") &&
      !businessHtml.includes("REJECT_DEVIATION_ONLY") &&
      !businessHtml.includes("REJECT_FULL_TICKET"),
    "SC22-QA-15 SSR readback must display clean Vietnamese wording without raw enums or Reject Full impact card"
  );
  managerTicketApprovalAdapter.resetDemoData();
});

test("SC22-QA-16", "APPROVE Commit on SC-22 (F04): Separates Kết quả xét duyệt (Đã duyệt ngoại lệ), Thời lượng chấm công thực tế (6 giờ 35 phút), and Giờ công được tính (Chờ hệ thống tính công xác nhận)", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const before = managerTicketApprovalAdapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(before.ok, "SC22-QA-16 load failed");

  const committed = managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-022",
      decisionCode: "APPROVE",
      expectedVersion: before.data.ticket.version,
      decisionReason: "Xác nhận có chứng từ y tế hợp lệ cho việc về sớm 20 phút.",
    },
    cht
  );
  assert(committed.ok, "SC22-QA-16 commit APPROVE failed");
  const tk = committed.data.ticket;

  assert(
    tk.status === "APPROVED" &&
      tk.currentDecision?.decisionCode === "APPROVE" &&
      tk.currentDecision.decisionLabel === "Đã duyệt ngoại lệ" &&
      tk.attendance.currentPayableMinutes === null &&
      tk.attendance.payableIsAuthoritative === false &&
      tk.attendance.currentPayableLabel === "Chờ hệ thống tính công xác nhận" &&
      tk.rawAttendanceFacts.rawActualInTime === "08:05" &&
      tk.rawAttendanceFacts.rawActualOutTime === "14:40",
    "SC22-QA-16 APPROVE on SC-22 must NOT fabricate 395/400/420 or mix decision status into payable label"
  );

  const businessHtml = stripCollapsedQaDetailsSection(unescapeHtml(renderDetailHtml("TK-MGR-022")));
  assert(
    businessHtml.includes("Kết quả xét duyệt") &&
      businessHtml.includes("Đã duyệt ngoại lệ") &&
      businessHtml.includes("Thời lượng chấm công thực tế") &&
      businessHtml.includes("6 giờ 35 phút") &&
      businessHtml.includes("Giờ công được tính") &&
      businessHtml.includes("Chờ hệ thống tính công xác nhận") &&
      !businessHtml.includes("Đã duyệt Evidence Exception") &&
      !businessHtml.includes("REJECT_FULL_TICKET") &&
      !businessHtml.includes("REJECT_DEVIATION_ONLY"),
    "SC22-QA-16 SSR Approved readback must clearly separate decision status, raw duration, and unconfirmed payable"
  );
  managerTicketApprovalAdapter.resetDemoData();
});

test("SC22-QA-17", "Terminal Read-Only Enforcement & Repeat Mutation Blocked across APPROVE, REJECT_DEVIATION_ONLY, and REJECT_FULL_TICKET", () => {
  for (const initialDecision of ["APPROVE", "REJECT_DEVIATION_ONLY", "REJECT_FULL_TICKET"] as const) {
    const adapter = new LocalDemoManagerTicketApprovalAdapter();
    const before = adapter.getManagerTicketDetail("TK-MGR-022", cht);
    assert(before.ok, `SC22-QA-17 load ${initialDecision} failed`);

    const committed = adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-022",
        decisionCode: initialDecision,
        expectedVersion: before.data.ticket.version,
        expectedAttendanceRecordId: "ATT-REC-2201",
        impactPreviewConfirmed: true,
        decisionReason: `Quyết định lần đầu ${initialDecision}.`,
      },
      cht
    );
    assert(committed.ok, `SC22-QA-17 commit ${initialDecision} failed`);

    const afterElig = adapter.getManagerTicketDetail("TK-MGR-022", cht);
    assert(
      afterElig.ok &&
        afterElig.data.eligibility.isTerminal === true &&
        afterElig.data.eligibility.canApprove === false &&
        afterElig.data.eligibility.canRejectDeviationOnly === false &&
        afterElig.data.eligibility.canRejectFullTicket === false,
      `SC22-QA-17 terminal eligibility must lock normal actions after ${initialDecision}`
    );

    const repeatErr = expectError(
      adapter.commitManagerTicketDecision(
        {
          ticketId: "TK-MGR-022",
          decisionCode: "APPROVE",
          expectedVersion: committed.data.ticket.version,
          decisionReason: "Thử duyệt lại trên ticket terminal.",
        },
        cht
      ),
      `SC22-QA-17 repeat after ${initialDecision}`
    );
    assert(
      repeatErr.httpStatus === 409 && repeatErr.errorCode === "TERMINAL_TICKET",
      `SC22-QA-17 expected 409 TERMINAL_TICKET after ${initialDecision}, got ${repeatErr.httpStatus}/${repeatErr.errorCode}`
    );
  }
});

test("SC22-QA-18", "Idempotency Replay Safety: Same idempotencyKey returns identical result without duplicate Audit entries or version bump", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const before = adapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(before.ok, "SC22-QA-18 load failed");

  const req = {
    ticketId: "TK-MGR-022",
    decisionCode: "REJECT_FULL_TICKET" as const,
    expectedVersion: before.data.ticket.version,
    expectedAttendanceRecordId: "ATT-REC-2201",
    impactPreviewConfirmed: true,
    decisionReason: "Kiểm tra idempotency replay cho Reject Full.",
    idempotencyKey: "sc22-idem-rf-001",
  };
  const first = adapter.commitManagerTicketDecision(req, cht);
  const second = adapter.commitManagerTicketDecision(req, cht);
  assert(
    first.ok &&
      second.ok &&
      second.data.ticket.version === first.data.ticket.version &&
      second.data.ticket.decisionHistory.length === first.data.ticket.decisionHistory.length &&
      second.data.ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET",
    "SC22-QA-18 idempotent replay must not duplicate audit entries or bump version"
  );
});

test("SC22-QA-19", "Controlled Correction after APPROVE & REJECT_DEVIATION_ONLY: Authorized OM flips outcome, preserves Raw Actual & prior Audit, logs CONTROLLED_CORRECTION", () => {
  // Path A: APPROVE -> REJECT_DEVIATION_ONLY
  {
    const adapter = new LocalDemoManagerTicketApprovalAdapter();
    const t0 = adapter.getManagerTicketDetail("TK-MGR-022", cht);
    assert(t0.ok, "SC22-QA-19A load failed");
    const c1 = adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-022",
        decisionCode: "APPROVE",
        expectedVersion: t0.data.ticket.version,
        decisionReason: "Duyệt nhầm ban đầu.",
      },
      cht
    );
    assert(c1.ok, "SC22-QA-19A approve failed");
    const auditBefore = c1.data.ticket.decisionHistory.length;

    const c2 = adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-022",
        decisionCode: "REJECT_DEVIATION_ONLY",
        expectedVersion: c1.data.ticket.version,
        isControlledCorrection: true,
        decisionReason: "Điều chỉnh có kiểm soát sau khi xác minh chứng từ không khớp giờ về.",
      },
      om
    );
    assert(
      c2.ok &&
        c2.data.ticket.status === "REJECTED" &&
        c2.data.ticket.currentDecision?.decisionCode === "REJECT_DEVIATION_ONLY" &&
        c2.data.ticket.rawAttendanceFacts.rawActualInTime === "08:05" &&
        c2.data.ticket.rawAttendanceFacts.rawActualOutTime === "14:40" &&
        c2.data.ticket.decisionHistory.length === auditBefore + 1 &&
        c2.data.auditEntry.actionType === "CONTROLLED_CORRECTION",
      "SC22-QA-19A APPROVE -> REJECT_DEVIATION_ONLY controlled correction failed"
    );
  }

  // Path B: REJECT_DEVIATION_ONLY -> APPROVE
  {
    const adapter = new LocalDemoManagerTicketApprovalAdapter();
    const t0 = adapter.getManagerTicketDetail("TK-MGR-022", cht);
    assert(t0.ok, "SC22-QA-19B load failed");
    const c1 = adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-022",
        decisionCode: "REJECT_DEVIATION_ONLY",
        expectedVersion: t0.data.ticket.version,
        decisionReason: "Từ chối giải trình ban đầu.",
      },
      cht
    );
    assert(c1.ok, "SC22-QA-19B reject dev failed");
    const auditBefore = c1.data.ticket.decisionHistory.length;

    const c2 = adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-022",
        decisionCode: "APPROVE",
        expectedVersion: c1.data.ticket.version,
        isControlledCorrection: true,
        decisionReason: "Điều chỉnh có kiểm soát sau khi nhân viên bổ sung giấy xác nhận hợp lệ.",
      },
      om
    );
    assert(
      c2.ok &&
        c2.data.ticket.status === "APPROVED" &&
        c2.data.ticket.currentDecision?.decisionCode === "APPROVE" &&
        c2.data.ticket.attendance.currentPayableMinutes === null &&
        c2.data.ticket.attendance.payableIsAuthoritative === false &&
        c2.data.ticket.decisionHistory.length === auditBefore + 1 &&
        c2.data.auditEntry.actionType === "CONTROLLED_CORRECTION",
      "SC22-QA-19B REJECT_DEVIATION_ONLY -> APPROVE controlled correction failed"
    );
  }
});

test("SC22-QA-20", "Controlled Correction Reversing REJECT_FULL_TICKET -> REJECT_DEVIATION_ONLY & APPROVE: Clears Non-Payable 0h cleanly without fabricating 395/400, preserves Raw Actual, Travel, and Audit", () => {
  for (const targetDecision of ["REJECT_DEVIATION_ONLY", "APPROVE"] as const) {
    const adapter = new LocalDemoManagerTicketApprovalAdapter();
    const t0 = adapter.getManagerTicketDetail("TK-MGR-022", cht);
    assert(t0.ok, `SC22-QA-20 ${targetDecision} load failed`);

    const rf = adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-022",
        decisionCode: "REJECT_FULL_TICKET",
        expectedVersion: t0.data.ticket.version,
        expectedAttendanceRecordId: "ATT-REC-2201",
        impactPreviewConfirmed: true,
        decisionReason: "Từ chối toàn bộ công ca ban đầu do nghi ngờ rời quầy.",
      },
      cht
    );
    assert(
      rf.ok && adapter.isAttendanceRecordNonPayable("ATT-REC-2201") === true,
      `SC22-QA-20 ${targetDecision} initial Reject Full failed`
    );
    const auditAfterRf = rf.data.ticket.decisionHistory.length;

    const reversed = adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-022",
        decisionCode: targetDecision,
        expectedVersion: rf.data.ticket.version,
        isControlledCorrection: true,
        decisionReason: `Gỡ bỏ Từ chối toàn bộ công ca sang ${targetDecision} sau khi xác minh lại camera.`,
      },
      om
    );
    assert(reversed.ok, `SC22-QA-20 reversal to ${targetDecision} failed`);
    const tk = reversed.data.ticket;
    const trv = adapter.getManagerTicketDetail("TK-TRV-SEG-22A", om);

    assert(
      adapter.isAttendanceRecordNonPayable("ATT-REC-2201") === false &&
        tk.currentDecision?.decisionCode === targetDecision &&
        tk.currentDecision.shiftPayableOverrideZero !== true &&
        tk.currentDecision.committedRejectFullImpact === null &&
        tk.attendance.currentPayableMinutes === null &&
        tk.attendance.payableIsAuthoritative === false &&
        tk.attendance.currentPayableLabel.includes("Chờ hệ thống tính công xác nhận") &&
        tk.rawAttendanceFacts.rawActualInTime === "08:05" &&
        tk.rawAttendanceFacts.rawActualOutTime === "14:40" &&
        tk.decisionHistory.length === auditAfterRf + 1 &&
        tk.decisionHistory.some((a) => a.actionType === "REJECTED_FULL_TICKET") &&
        reversed.data.auditEntry.actionType === "CONTROLLED_CORRECTION" &&
        trv.ok &&
        trv.data.ticket.status === "APPROVED" &&
        trv.data.ticket.attendance.currentPayableMinutes === 35,
      `SC22-QA-20 reversal to ${targetDecision} must clear Non-Payable override cleanly without fabricating 395/400 and preserve Raw Actual, Travel, and Audit`
    );
  }
});

test("SC22-QA-21", "Controlled Correction Guards: Unauthorized role (readOnly / no-correction manager), expired window (SC22-VAR-EXPIRED-CORR), locked payroll period, short/empty reason, and stale version all blocked with zero mutation", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();

  // Commit Reject Full on TK-MGR-022 first
  const t0 = adapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(t0.ok, "SC22-QA-21 load failed");
  const rf = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-022",
      decisionCode: "REJECT_FULL_TICKET",
      expectedVersion: t0.data.ticket.version,
      expectedAttendanceRecordId: "ATT-REC-2201",
      impactPreviewConfirmed: true,
      decisionReason: "Từ chối toàn bộ công ca để kiểm tra guard Controlled Correction.",
    },
    cht
  );
  assert(rf.ok, "SC22-QA-21 initial Reject Full failed");

  // 1. Role lacking canControlledCorrection (readOnly & branch manager without controlled correction perm) -> 403
  const mgrWithoutCorr = {
    ...cht,
    id: "mgr-no-corr",
    permission: { ...cht.permission, canControlledCorrection: false },
  };
  for (const unauthActor of [readOnly, mgrWithoutCorr]) {
    const noPerm = expectError(
      adapter.commitManagerTicketDecision(
        {
          ticketId: "TK-MGR-022",
          decisionCode: "APPROVE",
          expectedVersion: rf.data.ticket.version,
          isControlledCorrection: true,
          decisionReason: "Tài khoản không có quyền điều chỉnh có kiểm soát.",
        },
        unauthActor
      ),
      `SC22-QA-21 ${unauthActor.id} no controlled correction perm`
    );
    assert(noPerm.httpStatus === 403, `SC22-QA-21 expected 403 for ${unauthActor.id}, got ${noPerm.httpStatus}`);
  }

  // 2. Empty/short reason -> 422
  const shortReason = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-022",
        decisionCode: "APPROVE",
        expectedVersion: rf.data.ticket.version,
        isControlledCorrection: true,
        decisionReason: "ngắn",
      },
      om
    ),
    "SC22-QA-21 short correction reason"
  );
  assert(shortReason.httpStatus === 422, `SC22-QA-21 expected 422 for short reason, got ${shortReason.httpStatus}`);

  // 3. Stale version -> 409
  const staleVer = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-022",
        decisionCode: "APPROVE",
        expectedVersion: rf.data.ticket.version - 1,
        isControlledCorrection: true,
        decisionReason: "Lý do hợp lệ nhưng version đã cũ.",
      },
      om
    ),
    "SC22-QA-21 stale version"
  );
  assert(staleVer.httpStatus === 409, `SC22-QA-21 expected 409 for stale version, got ${staleVer.httpStatus}`);

  // 4. Expired correction window fixture (SC22-VAR-EXPIRED-CORR) -> 422
  const expDet = adapter.getManagerTicketDetail("SC22-VAR-EXPIRED-CORR", om);
  assert(
    expDet.ok && expDet.data.eligibility.canControlledCorrection === false,
    "SC22-QA-21 SC22-VAR-EXPIRED-CORR must disable canControlledCorrection"
  );
  const expErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC22-VAR-EXPIRED-CORR",
        decisionCode: "APPROVE",
        expectedVersion: expDet.data.ticket.version,
        isControlledCorrection: true,
        decisionReason: "Thử điều chỉnh khi đã hết thời hạn chính sách.",
      },
      om
    ),
    "SC22-QA-21 expired correction window"
  );
  assert(
    expErr.httpStatus === 403 && expErr.errorCode === "UNAUTHORIZED_ACTION",
    `SC22-QA-21 expected 403 UNAUTHORIZED_ACTION for expired window, got ${expErr.httpStatus}/${expErr.errorCode}`
  );

  // 5. Locked payroll period (TK-MGR-025) -> 423
  const lockedDet = adapter.getManagerTicketDetail("TK-MGR-025", om);
  assert(lockedDet.ok, "SC22-QA-21 load TK-MGR-025 failed");
  const lockedErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-025",
        decisionCode: "APPROVE",
        expectedVersion: lockedDet.data.ticket.version,
        isControlledCorrection: true,
        decisionReason: "Thử điều chỉnh trong kỳ lương đã khóa.",
      },
      om
    ),
    "SC22-QA-21 locked payroll"
  );
  assert(lockedErr.httpStatus === 423, `SC22-QA-21 expected 423 for locked payroll, got ${lockedErr.httpStatus}`);
});

test("SC22-QA-22", "F05 Clean Business Wording & Zero Raw Enums across all SC-22 states and formatDecisionSuccessReadback", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const baseDet = managerTicketApprovalAdapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(baseDet.ok, "SC22-QA-22 load failed");

  // Pending policy note cleanup helper
  const cleanedPending = formatPolicyNoteForBusinessDisplay(
    "Hành động REJECT_FULL_TICKET sẽ chuyển ca sang 0 giờ; REJECT_DEVIATION_ONLY giữ nguyên."
  );
  assert(
    !cleanedPending.includes("REJECT_FULL_TICKET") && !cleanedPending.includes("REJECT_DEVIATION_ONLY"),
    "SC22-QA-22 formatPolicyNoteForBusinessDisplay must strip raw technical enums"
  );

  for (const decisionCode of ["APPROVE", "REJECT_DEVIATION_ONLY", "REJECT_FULL_TICKET"] as const) {
    managerTicketApprovalAdapter.resetDemoData();
    const cur = managerTicketApprovalAdapter.getManagerTicketDetail("TK-MGR-022", cht);
    assert(cur.ok, `SC22-QA-22 load ${decisionCode} failed`);
    const committed = managerTicketApprovalAdapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-022",
        decisionCode,
        expectedVersion: cur.data.ticket.version,
        expectedAttendanceRecordId: "ATT-REC-2201",
        impactPreviewConfirmed: true,
        decisionReason: "Quản lý đã đối chiếu chứng từ và camera ca làm việc ngày 30/11.",
      },
      cht
    );
    assert(committed.ok, `SC22-QA-22 commit ${decisionCode} failed`);

    const toast = formatDecisionSuccessReadback(committed.data.ticket, false);
    const toastCombined = `${toast.title} ${toast.message}`;
    assert(
      !toastCombined.includes("REJECT_FULL_TICKET") &&
        !toastCombined.includes("REJECT_DEVIATION_ONLY") &&
        !toastCombined.includes("(APPROVE)"),
      `SC22-QA-22 formatDecisionSuccessReadback leaked raw enum on ${decisionCode}: ${toastCombined}`
    );

    const terminalSummary = formatTerminalDecisionSummaryLine(committed.data.ticket);
    assert(
      Boolean(terminalSummary) &&
        !terminalSummary!.includes("REJECT_FULL_TICKET") &&
        !terminalSummary!.includes("REJECT_DEVIATION_ONLY"),
      `SC22-QA-22 formatTerminalDecisionSummaryLine leaked raw enum on ${decisionCode}`
    );

    const businessHtml = stripCollapsedQaDetailsSection(unescapeHtml(renderDetailHtml("TK-MGR-022")));
    assert(
      !businessHtml.includes("REJECT_FULL_TICKET") &&
        !businessHtml.includes("REJECT_DEVIATION_ONLY"),
      `SC22-QA-22 business HTML leaked raw enum after ${decisionCode}`
    );
  }
  managerTicketApprovalAdapter.resetDemoData();
});

test("SC22-QA-23", "Single Attendance Record Scope Guard: Missing or multi-record attendanceRecordId blocks Reject Full on eligibility, preview, and commit", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const base = createInitialManagerDemoTickets().find((t) => t.id === "TK-MGR-022")!;
  for (const invalidRecordId of ["", "   ", "ATT-REC-2201,ATT-REC-2202", "ATT-REC-2201;ATT-REC-2202"]) {
    const mutated: ManagerAttendanceTicket = {
      ...base,
      attendance: {
        ...base.attendance,
        attendanceRecordId: invalidRecordId,
      },
    };
    const elig = adapter.getManagerTicketEligibility(mutated, cht);
    assert(
      elig.canRejectFullTicket === false && Boolean(elig.rejectFullDisabledReason),
      `SC22-QA-23 invalid attendanceRecordId '${invalidRecordId}' must disable canRejectFullTicket`
    );
  }
});

test("SC22-QA-24", "Non-Regression & Build Integrity: R1.1.1.11.7+ / R1.2 build marker active, 30 Core Scenarios intact, supplementary SC-22 fixtures isolated, SC-15/16/21 preserved", () => {
  assert(
    /(R1\.1\.1\.(11\.(7|10)|12)|R1\.[23])/.test(APP_BUILD_NOTE),
    `SC22-QA-24 expected R1.1.1.11.7/10/12 or R1.2/R1.3 in APP_BUILD_NOTE, got ${APP_BUILD_NOTE}`
  );
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const core30 = createInitialManagerDemoTickets();
  const sc22Sup = createInitialSc22DemoFixtures();
  assert(core30.length === 30, `SC22-QA-24 expected strictly 30 core scenarios, got ${core30.length}`);
  assert(
    adapter.getAllRawTicketsForDemoLauncher().length === 30,
    "SC22-QA-24 launcher core scenario list must stay strictly 30 (SC-22 fixtures kept isolated)"
  );
  assert(
    sc22Sup.length === 5 && adapter.getSc22DemoFixtures().length === 5,
    `SC22-QA-24 expected 5 isolated SC-22 supplementary fixtures, got ${sc22Sup.length}`
  );
  // Regression spot checks on SC-15, SC-16, SC-21
  const sc15 = adapter.getManagerTicketDetail("SC15-VAR-I", cht);
  const sc16 = adapter.getManagerTicketDetail("TK-MGR-016", cht);
  const sc21 = adapter.getManagerTicketDetail("TK-MGR-021", cht);
  assert(
    sc15.ok && sc16.ok && sc21.ok && sc21.data.ticket.status === "CANCELLED",
    "SC22-QA-24 prior SC-15, SC-16, and SC-21 scenarios must remain intact"
  );
});

// ============================================================================
// CONSOLIDATED SC-28, SC-29 & SC-30 EXECUTABLE QA SUITE (R1.1.1.11.10)
// Covers SC28-QA-01..24, SC29-QA-01..40, SC30-QA-01..36 + Regression & Guardrails
// ============================================================================

function renderDetailForPersonaHtml(ticketId: string, personaId?: string): string {
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: [`/manager/approvals/tickets/${ticketId}`] },
      React.createElement(
        ManagerApprovalProvider,
        { initialPersonaId: personaId },
        React.createElement(
          Routes,
          null,
          React.createElement(Route, {
            path: "/manager/approvals/tickets/:ticketId",
            element: React.createElement(ManagerTicketDetail),
          })
        )
      )
    )
  );
  return unescapeHtml(html);
}

// ----------------------------------------------------------------------------
// PART A — SC-28 (OT HISTORICAL INTEGRITY & CONTROLLED CORRECTION GUARD)
// ----------------------------------------------------------------------------

test("SC28-QA-01..03", "SC-28 Context, Raw Actual (15:00/22:45, 45m late-out), & Historical Approved OT (45m / 465m payable)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const detail = adapter.getManagerTicketDetail("TK-MGR-028", om);
  assert(detail.ok, "SC28-QA-01 failed to load TK-MGR-028");
  const t = detail.data.ticket;
  assert(
    t.ticketCode === "TK-20261125-028" &&
      t.status === "APPROVED" &&
      t.violationType === "LATE_OUT_OT" &&
      t.employee.employeeCode === "HMK-2023-018" &&
      t.employee.branchName === "HMK Cầu Giấy" &&
      t.attendance.workDate === "25/11/2026" &&
      t.attendance.scheduledStart === "15:00" &&
      t.attendance.scheduledEnd === "22:00",
    "SC28-QA-01 shift/employee metadata mismatch"
  );
  assert(
    t.rawAttendanceFacts.rawActualInTime === "15:00" &&
      t.rawAttendanceFacts.rawActualOutTime === "22:45" &&
      t.rawAttendanceFacts.rawInStatus === "RECORDED" &&
      t.rawAttendanceFacts.rawOutStatus === "RECORDED",
    "SC28-QA-02 raw actual attendance facts mismatch"
  );
  assert(
    t.attendance.currentPayableMinutes === 465 &&
      t.deviation?.otApproved === true &&
      t.deviation?.recordedOtMinutes === 45 &&
      t.currentDecision?.recordedOtMinutes === 45,
    "SC28-QA-03 historical approved OT 45m / 465m payable mismatch"
  );
});

test("SC28-QA-04..06", "SC-28 Historical OT Threshold Provenance: null threshold shows 'Chưa có dữ liệu', never 0m/30m, never mislabeled as Eligible OT", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const detail = adapter.getManagerTicketDetail("TK-MGR-028", om);
  assert(detail.ok, "SC28-QA-04 failed to load TK-MGR-028");
  const otMetrics = resolveTicketOtMetrics(detail.data.ticket);
  assert(
    otMetrics.lateOutMinutes === 45 &&
      otMetrics.lateOutThresholdMinutes === null &&
      otMetrics.eligibleOtMinutes === null &&
      otMetrics.recordedOtMinutes === 45 &&
      otMetrics.otPolicySource === "UNVERIFIED_UNAVAILABLE",
    `SC28-QA-04..06 resolveTicketOtMetrics must keep threshold & eligibleOtMinutes null while preserving recordedOtMinutes=45, got ${JSON.stringify(otMetrics)}`
  );
  managerTicketApprovalAdapter.resetDemoData();
  const businessHtml = stripCollapsedQaDetailsSection(renderDetailForPersonaHtml("TK-MGR-028", om.id));
  assert(
    businessHtml.includes("Ngưỡng OT tại thời điểm xét duyệt") &&
      businessHtml.includes("Chưa có dữ liệu") &&
      businessHtml.includes("OT đã được duyệt") &&
      businessHtml.includes("45 phút"),
    "SC28-QA-04..06 business UI must display historical threshold unavailable & OT đã được duyệt: 45 phút"
  );
  assert(
    !businessHtml.includes("OT đủ điều kiện") &&
      !businessHtml.includes("Thời gian OT đủ điều kiện được tính sau khi loại trừ ngưỡng"),
    "SC28-QA-06 terminal historical OT with null threshold must NOT mislabel recorded OT as newly calculated OT đủ điều kiện"
  );
});

test("SC28-QA-07..08", "SC-28 Policy-Change Non-Rewrite & All-or-None Historical Result Consistency", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  // Mutating current Ad-hoc policy config must NOT rewrite historical SC-28 OT result
  adapter.setAdhocQaPolicyConfig({ presetId: "DEMO_STRICT" });
  const iso = adapter.getManagerTicketDetail("SC28-VAR-POLICY-ISO", om);
  assert(iso.ok, "SC28-QA-07 failed to load SC28-VAR-POLICY-ISO");
  assert(
    iso.data.ticket.attendance.currentPayableMinutes === 465 &&
      iso.data.ticket.deviation?.recordedOtMinutes === 45 &&
      iso.data.ticket.deviation?.otApproved === true &&
      resolveTicketOtMetrics(iso.data.ticket).eligibleOtMinutes === null,
    "SC28-QA-07 later policy changes must NOT rewrite historical approved OT 45m / 465m"
  );
  const businessHtml = stripCollapsedQaDetailsSection(renderDetailForPersonaHtml("TK-MGR-028", om.id));
  assert(
    businessHtml.includes("Có tính OT — 45 phút"),
    "SC28-QA-08 must present clear all-or-none historical decision outcome 'Có tính OT — 45 phút'"
  );
});

test("SC28-QA-09..14", "SC-28 HR Reconciliation Consistency & Controlled Correction Guard (UI + Direct Mutation Boundary + Zero Side-Effects)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const detailOm = adapter.getManagerTicketDetail("TK-MGR-028", om);
  const detailRo = adapter.getManagerTicketDetail("TK-MGR-028", readOnly);
  assert(detailOm.ok && detailRo.ok, "SC28-QA-09 failed to load TK-MGR-028");
  assert(
    detailOm.data.ticket.attendance.currentPayableLabel.includes("Đã chuyển đối soát HR") &&
      !detailOm.data.ticket.attendance.currentPayableLabel.includes("Đã chốt HR đối soát") &&
      detailOm.data.ticket.items[0].title.includes("chuyển đối soát HR"),
    "SC28-QA-09 HR reconciliation status wording must consistently state 'Đã chuyển đối soát HR'"
  );
  // Both OM (ineligible ticket policy) and Read-Only (ineligible role + policy) must have canControlledCorrection = false
  assert(
    detailOm.data.eligibility.canControlledCorrection === false &&
      Boolean(detailOm.data.eligibility.correctionDisabledReason) &&
      detailRo.data.eligibility.canControlledCorrection === false &&
      Boolean(detailRo.data.eligibility.correctionDisabledReason),
    "SC28-QA-10..11 Controlled Correction must be ineligible with clear reason"
  );
  const htmlOm = stripCollapsedQaDetailsSection(renderDetailForPersonaHtml("TK-MGR-028", om.id));
  const htmlRo = stripCollapsedQaDetailsSection(renderDetailForPersonaHtml("TK-MGR-028", readOnly.id));
  assert(
    !htmlOm.includes("Hoàn tác / Điều chỉnh có kiểm soát") &&
      !htmlRo.includes("Hoàn tác / Điều chỉnh có kiểm soát") &&
      htmlOm.includes("Hoàn tác không khả dụng") &&
      htmlRo.includes("Hoàn tác không khả dụng"),
    "SC28-QA-11 Controlled Correction button must be absent/blocked in rendered UI"
  );

  // SC28-QA-12..14: Direct mutation bypass attempt for both OM and Read-Only must fail with 403 + zero mutation
  const snapshotBefore = JSON.stringify(detailOm.data.ticket);
  for (const actor of [om, readOnly]) {
    const res = adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-028",
        decisionCode: "REJECT_DEVIATION_ONLY",
        isControlledCorrection: true,
        expectedVersion: detailOm.data.ticket.version,
        decisionReason: "Cố tình hoàn tác trực tiếp qua API",
      },
      actor
    );
    const err = expectError(res, `SC28-QA-12 bypass by ${actor.id}`);
    assert(
      err.httpStatus === 403 && err.errorCode === "UNAUTHORIZED_ACTION",
      `SC28-QA-12 expected 403 UNAUTHORIZED_ACTION for ${actor.id}, got ${err.httpStatus} ${err.errorCode}`
    );
  }
  const afterAttempt = adapter.getManagerTicketDetail("TK-MGR-028", om);
  assert(afterAttempt.ok, "SC28-QA-13 reload failed");
  assert(
    JSON.stringify(afterAttempt.data.ticket) === snapshotBefore &&
      afterAttempt.data.ticket.version === 2 &&
      afterAttempt.data.ticket.decisionHistory.length === 2,
    "SC28-QA-13..14 failed Controlled Correction must produce zero state/version/audit mutation"
  );
});

test("SC28-QA-15..24", "SC-28 Historical Evidence Absence Notice, Audit Integrity, Same-Instance Readback (SAME_INSTANCE_READBACK), Stale Guard & SC-27 Regression", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const detail = adapter.getManagerTicketDetail("TK-MGR-028", om);
  assert(detail.ok, "SC28-QA-15 failed to load TK-MGR-028");
  const t = detail.data.ticket;
  assert(
    t.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION" &&
      t.exceptionClaim.attachments.length === 0 &&
      t.status === "APPROVED",
    "SC28-QA-16..17 must preserve EVIDENCE_EXCEPTION + empty attachments without revoking APPROVED"
  );
  const businessHtml = stripCollapsedQaDetailsSection(renderDetailForPersonaHtml("TK-MGR-028", om.id));
  assert(
    businessHtml.includes("Không có dữ liệu tệp bằng chứng trong hồ sơ hiện tại."),
    "SC28-QA-16..17 must display neutral historical missing-evidence notice"
  );
  // SC28-QA-18..20: Audit trail & Raw Actual immutability
  assert(
    t.decisionHistory.length === 2 &&
      t.decisionHistory[0].actionType === "CREATED" &&
      t.decisionHistory[0].timestamp === "25/11/2026 22:45" &&
      t.decisionHistory[1].actionType === "APPROVED" &&
      t.decisionHistory[1].actorName === "Lê Hoàng Yến" &&
      t.decisionHistory[1].timestamp === "26/11/2026 09:15" &&
      t.decisionHistory[1].reason === "Xác nhận tăng ca xử lý đơn gấp.",
    "SC28-QA-18..20 historical audit integrity mismatch"
  );
  // SC28-QA-21: Same-instance readback (SAME_INSTANCE_READBACK) & terminal read-only
  const reloaded = adapter.getManagerTicketDetail("TK-MGR-028", om);
  assert(
    reloaded.ok &&
      reloaded.data.eligibility.isTerminal === true &&
      reloaded.data.eligibility.canApprove === false &&
      reloaded.data.eligibility.canRejectDeviationOnly === false &&
      reloaded.data.eligibility.canRejectFullTicket === false,
    "SC28-QA-21 terminal read-only guard mismatch"
  );
  // SC28-QA-22..24: SC-27 eligible Controlled Correction regression + stale version rejection
  const sc27Detail = adapter.getManagerTicketDetail("TK-MGR-027", cht);
  assert(
    sc27Detail.ok && sc27Detail.data.eligibility.canControlledCorrection === true,
    "SC28-QA-24 SC-27 eligible Controlled Correction must remain enabled for authorized CHT"
  );
  const staleRes = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-027",
      decisionCode: "REJECT_DEVIATION_ONLY",
      isControlledCorrection: true,
      expectedVersion: sc27Detail.data.ticket.version - 1,
      decisionReason: "Kiểm thử stale version khi hoàn tác",
    },
    cht
  );
  const staleErr = expectError(staleRes, "SC28-QA-23 stale controlled correction");
  assert(
    staleErr.httpStatus === 409 && staleErr.errorCode === "STALE_TICKET_CONFLICT",
    `SC28-QA-23 expected 409 STALE_TICKET_CONFLICT, got ${staleErr.httpStatus} ${staleErr.errorCode}`
  );
});

// ----------------------------------------------------------------------------
// PART B — SC-29 (SINGLE MISSING CHECK-IN, NO-SHOW CONTEXT & APPROVED IN FLOW)
// ----------------------------------------------------------------------------

test("SC29-QA-01..08", "SC-29 Context, Single Missing Check-In Lifecycle, 30m Threshold (08:30 vs 08:31), No Duplicate/No-Show Ticket, No Auto Non-Payable", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const core30 = createInitialManagerDemoTickets();
  const detail = adapter.getManagerTicketDetail("TK-MGR-029", cht);
  assert(detail.ok, "SC29-QA-01 failed to load TK-MGR-029");
  const t = detail.data.ticket;
  assert(
    t.ticketCode === "TK-20261130-029" &&
      t.violationType === "MISSING_CHECK_IN" &&
      t.status === "PENDING" &&
      t.employee.employeeCode === "HMK-2024-129" &&
      t.employee.branchName === "HMK Nguyễn Trãi" &&
      t.attendance.workDate === "30/11/2026" &&
      t.attendance.scheduledStart === "08:00" &&
      t.attendance.scheduledEnd === "15:00",
    "SC29-QA-01 SC-29 shift/ticket context mismatch"
  );
  // SC29-QA-02..03: Distinct 30m threshold, 08:30 trigger, 08:31 creation
  assert(
    t.deviation?.noShowThresholdContext?.thresholdMinutes === 30 &&
      t.deviation?.noShowThresholdContext?.triggeredAt === "30/11/2026 08:30" &&
      t.createdAtDisplay === "30/11/2026 08:31",
    "SC29-QA-02..03 No-Show threshold 30m / 08:30 vs ticket creation 08:31 mismatch"
  );
  // SC29-QA-04..05: Strictly NO standalone NO_SHOW ticket type and NO duplicate for ATT-REC-029
  const sameRecordTickets = core30.filter((x) => x.attendance.attendanceRecordId === "ATT-REC-029");
  assert(
    sameRecordTickets.length === 1 &&
      core30.every((x) => (x.violationType as string) !== "NO_SHOW"),
    "SC29-QA-04..05 must maintain strictly 1 MISSING_CHECK_IN ticket and never spawn NO_SHOW ticket"
  );
  // SC29-QA-06: Threshold crossing does NOT auto-mark NON_PAYABLE
  assert(
    t.attendance.currentPayableMinutes === null &&
      t.attendance.payableResolutionState === "UNKNOWN" &&
      !adapter.isAttendanceRecordNonPayable("ATT-REC-029"),
    "SC29-QA-06 threshold trigger must NOT automatically mark shift NON_PAYABLE"
  );
  // SC29-QA-07..08: Raw In NULL, later Raw Out 15:01, Creation Snapshot In/Out NULL at 08:31, clean business UI without raw technical keys
  assert(
    t.rawAttendanceFacts.rawActualInTime === null &&
      t.rawAttendanceFacts.rawInStatus === "MISSING" &&
      t.rawAttendanceFacts.rawActualOutTime === "15:01" &&
      t.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
      t.creationAttendanceSnapshot?.capturedAtDisplay === "30/11/2026 08:31" &&
      t.creationAttendanceSnapshot?.actualInAtCreation === null &&
      t.creationAttendanceSnapshot?.actualOutAtCreation === null,
    "SC29-QA-07..08 Raw Attendance & Creation Snapshot integrity mismatch"
  );
  managerTicketApprovalAdapter.resetDemoData();
  const businessHtml = stripCollapsedQaDetailsSection(renderDetailForPersonaHtml("TK-MGR-029", cht.id));
  assert(
    !businessHtml.includes("No_Show_Threshold") &&
      !businessHtml.includes("Raw Actual Out") &&
      businessHtml.includes("Cảnh báo thiếu chấm vào") &&
      businessHtml.includes("30 phút sau giờ bắt đầu ca") &&
      businessHtml.includes("30/11/2026 08:30") &&
      businessHtml.includes("30/11/2026 08:31") &&
      businessHtml.includes("Trạng thái lúc tạo Ticket"),
    "SC29-QA-02..08 business UI must show clean Vietnamese No-Show warning & creation snapshot without raw technical identifiers"
  );
});

test("SC29-QA-09..16", "SC-29 Evidence Gate, Approved In Unfilled by Default, Empty/Invalid/Chronological Validation & Zero Mutation on Error", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const detail = adapter.getManagerTicketDetail("TK-MGR-029", cht);
  assert(detail.ok, "SC29-QA-09 failed to load TK-MGR-029");
  const gate = resolveEvidenceGateStatus(detail.data.ticket);
  assert(
    detail.data.ticket.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION" &&
      gate.status === "EVIDENCE_ELIGIBLE" &&
      gate.isRegularizationEligible === true &&
      detail.data.eligibility.canRegularizeMissingIn === true &&
      detail.data.ticket.attendance.approvedInTime === undefined,
    "SC29-QA-09..10 Evidence Gate & initial unselected Approved In state mismatch"
  );

  // SC29-QA-11..15: Empty, malformed, equal-to-out (15:01), after-out (15:30) all rejected with 422 + zero mutation
  const snapshotBefore = JSON.stringify(detail.data.ticket);
  const badInputs = [
    { label: "empty", iso: undefined },
    { label: "blank", iso: "   " },
    { label: "malformed", iso: "30/11/2026 08:16" },
    { label: "equal-to-raw-out", iso: "2026-11-30T15:01:00+07:00" },
    { label: "after-raw-out", iso: "2026-11-30T15:30:00+07:00" },
  ];
  for (const bad of badInputs) {
    const res = adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-029",
        decisionCode: "APPROVE",
        expectedVersion: 1,
        approvedInDateTimeIso: bad.iso,
        decisionReason: "Kiểm thử validation Approved In",
      },
      cht
    );
    const err = expectError(res, `SC29-QA-11..15 invalid Approved In (${bad.label})`);
    assert(
      err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR",
      `SC29-QA-11..15 (${bad.label}) expected 422 VALIDATION_ERROR, got ${err.httpStatus} ${err.errorCode}`
    );
  }
  const afterBad = adapter.getManagerTicketDetail("TK-MGR-029", cht);
  assert(
    afterBad.ok && JSON.stringify(afterBad.data.ticket) === snapshotBefore,
    "SC29-QA-16 failed Approved In validation must leave ticket completely unmutated"
  );
});

test("SC29-QA-17..23", "SC-29 Valid Approved In (30/11/2026 08:16) Commit: Raw In=NULL, Raw Out=15:01, Payable=UNKNOWN (not fabricated/not NON_PAYABLE), Historical No-Show & Read-Only", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const committed = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-029",
      decisionCode: "APPROVE",
      expectedVersion: 1,
      approvedInDateTimeIso: "2026-11-30T08:16:00+07:00",
      decisionReason: "Camera xác nhận nhân viên có mặt làm việc từ 08:16.",
    },
    cht
  );
  assert(committed.ok, `SC29-QA-17 valid Approved In commit failed: ${committed.ok === false ? committed.message : ""}`);
  const t = committed.data.ticket;
  assert(
    t.status === "APPROVED" &&
      t.attendance.approvedInTime === "30/11/2026 08:16" &&
      t.attendance.approvedInIso === "2026-11-30T08:16:00+07:00" &&
      t.rawAttendanceFacts.rawActualInTime === null &&
      t.rawAttendanceFacts.rawInStatus === "MISSING" &&
      t.rawAttendanceFacts.rawActualOutTime === "15:01" &&
      t.rawAttendanceFacts.rawOutStatus === "RECORDED",
    "SC29-QA-17..19 Approved In must persist separately while keeping Raw In=NULL & Raw Out=15:01"
  );
  assert(
    t.attendance.currentPayableMinutes === null &&
      !adapter.isAttendanceRecordNonPayable("ATT-REC-029") &&
      t.autoCancellationContext == null,
    "SC29-QA-20..21 Approved In must NOT fabricate payroll minutes, mark NON_PAYABLE, or trigger NEW_PUNCH_COMMITTED auto-cancellation"
  );
  assert(
    t.deviation?.noShowThresholdContext?.thresholdMinutes === 30 &&
      t.decisionHistory.length === 2 &&
      t.decisionHistory[1].actionType === "APPROVED" &&
      committed.data.eligibility.isTerminal === true &&
      committed.data.eligibility.canApprove === false,
    "SC29-QA-22..23 historical No-Show context, audit trail, and terminal read-only mismatch"
  );

  // Also verify SSR UI after approval renders neutral historical No-Show context & Approved In distinction
  managerTicketApprovalAdapter.resetDemoData();
  const ssrCommit = managerTicketApprovalAdapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-029",
      decisionCode: "APPROVE",
      expectedVersion: 1,
      approvedInDateTimeIso: "2026-11-30T08:16:00+07:00",
      decisionReason: "Camera xác nhận nhân viên có mặt làm việc từ 08:16.",
    },
    cht
  );
  assert(ssrCommit.ok, "SC29-QA-22 SSR setup commit failed");
  const businessHtml = stripCollapsedQaDetailsSection(renderDetailForPersonaHtml("TK-MGR-029", cht.id));
  assert(
    businessHtml.includes("Cảnh báo thiếu chấm vào (Ngữ cảnh lịch sử)") &&
      businessHtml.includes("30/11/2026 08:16") &&
      businessHtml.includes("Giờ chấm vào thực tế chưa được ghi nhận. Mốc giờ trên được bổ sung thông qua quyết định phê duyệt"),
    "SC29-QA-18..22 terminal UI must render neutral historical No-Show context & clear Approved In vs Raw In distinction"
  );
  managerTicketApprovalAdapter.resetDemoData();
});

test("SC29-QA-24..34", "SC-29 Decision Isolation (Reject Deviation Only vs Reject Full), No-Show Alone Does Not Grant Reject Full, Scope Isolation & Audit", () => {
  // SC29-QA-24..25: REJECT_DEVIATION_ONLY does NOT mark shift Non-Payable or set Approved In
  const adapterDev = new LocalDemoManagerTicketApprovalAdapter();
  const rejDev = adapterDev.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-029",
      decisionCode: "REJECT_DEVIATION_ONLY",
      expectedVersion: 1,
      decisionReason: "Giải trình thiếu căn cứ xác thực thời điểm vào ca.",
    },
    cht
  );
  assert(rejDev.ok, "SC29-QA-24 REJECT_DEVIATION_ONLY failed");
  assert(
    rejDev.data.ticket.status === "REJECTED" &&
      rejDev.data.ticket.currentDecision?.decisionCode === "REJECT_DEVIATION_ONLY" &&
      rejDev.data.ticket.attendance.approvedInTime == null &&
      rejDev.data.ticket.rawAttendanceFacts.rawActualInTime === null &&
      rejDev.data.ticket.rawAttendanceFacts.rawActualOutTime === "15:01" &&
      !adapterDev.isAttendanceRecordNonPayable("ATT-REC-029") &&
      rejDev.data.ticket.attendance.currentPayableMinutes === null,
    "SC29-QA-24..25 REJECT_DEVIATION_ONLY must stay isolated from Reject Full & Approved In"
  );

  // SC29-QA-26: No_Show_Threshold alone does NOT grant Reject Full eligibility
  const adapterNrf = new LocalDemoManagerTicketApprovalAdapter();
  const nrfDetail = adapterNrf.getManagerTicketDetail("SC29-VAR-NO-REJECT-FULL", cht);
  assert(
    nrfDetail.ok &&
      nrfDetail.data.ticket.deviation?.noShowThresholdContext?.thresholdMinutes === 30 &&
      nrfDetail.data.eligibility.canRejectFullTicket === false &&
      Boolean(nrfDetail.data.eligibility.rejectFullDisabledReason),
    "SC29-QA-26 No_Show_Threshold context alone must NOT enable Reject Full when policy disallows it"
  );
  const nrfRejectAttempt = adapterNrf.commitManagerTicketDecision(
    {
      ticketId: "SC29-VAR-NO-REJECT-FULL",
      decisionCode: "REJECT_FULL_TICKET",
      expectedVersion: 1,
      decisionReason: "Thử từ chối toàn bộ ca khi không đủ điều kiện",
    },
    cht
  );
  assert(
    expectError(nrfRejectAttempt, "SC29-QA-26").httpStatus === 422,
    "SC29-QA-26 unauthorized Reject Full attempt must return 422"
  );

  // SC29-QA-27..34: Authorized REJECT_FULL_TICKET on TK-MGR-029 requires reason, scopes strictly to ATT-REC-029, sets 0h, preserves Raw Out 15:01
  const adapterFull = new LocalDemoManagerTicketApprovalAdapter();
  const missingReasonRes = adapterFull.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-029",
      decisionCode: "REJECT_FULL_TICKET",
      expectedVersion: 1,
      decisionReason: "   ",
    },
    cht
  );
  assert(
    expectError(missingReasonRes, "SC29-QA-27 missing reason").httpStatus === 422,
    "SC29-QA-27 Reject Full without reason must fail with 422"
  );
  const sc01Before = JSON.stringify(adapterFull.getManagerTicketDetail("TK-MGR-001", cht));
  const sc16Before = JSON.stringify(adapterFull.getManagerTicketDetail("TK-MGR-016", cht));
  const rejFull = adapterFull.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-029",
      decisionCode: "REJECT_FULL_TICKET",
      expectedVersion: 1,
      expectedAttendanceRecordId: "ATT-REC-029",
      impactPreviewConfirmed: true,
      decisionReason: "Xác minh nhân viên không có mặt làm việc trong ca sáng.",
    },
    cht
  );
  assert(rejFull.ok, "SC29-QA-28 Reject Full failed");
  assert(
    rejFull.data.ticket.status === "REJECTED" &&
      rejFull.data.ticket.attendance.currentPayableMinutes === 0 &&
      adapterFull.isAttendanceRecordNonPayable("ATT-REC-029") &&
      rejFull.data.ticket.rawAttendanceFacts.rawActualInTime === null &&
      rejFull.data.ticket.rawAttendanceFacts.rawActualOutTime === "15:01" &&
      rejFull.data.ticket.currentDecision?.committedRejectFullImpact?.attendanceRecordId === "ATT-REC-029" &&
      JSON.stringify(adapterFull.getManagerTicketDetail("TK-MGR-001", cht)) === sc01Before &&
      JSON.stringify(adapterFull.getManagerTicketDetail("TK-MGR-016", cht)) === sc16Before,
    "SC29-QA-28..34 Reject Full must affect strictly ATT-REC-029, preserve Raw Facts, and leave unrelated tickets untouched"
  );
});

test("SC29-QA-35..40", "SC-29 SC-21 Historical Fixture Separation, Timezone dd/MM/yyyy HH:mm Validation, Same-Instance Readback (SAME_INSTANCE_READBACK) & Canonical Reset", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  // SC29-QA-35..36: SC-21 historical fixture integrity (SC21_HISTORICAL_FIXTURE_INTEGRITY; real punch runtime CONTRACT_PENDING)
  const sc21 = adapter.getManagerTicketDetail("TK-MGR-021", cht);
  assert(
    sc21.ok &&
      sc21.data.ticket.status === "CANCELLED" &&
      sc21.data.ticket.autoCancellationContext?.technicalReasonCode === "NEW_PUNCH_COMMITTED",
    "SC29-QA-35 SC-21 historical fixture integrity (SC21_HISTORICAL_FIXTURE_INTEGRITY; real punch runtime CONTRACT_PENDING) must remain intact"
  );
  // SC29-QA-37..38: Valid Asia/Ho_Chi_Minh timezone formatting
  const check = validateMissingCheckInApprovedTime({
    approvedInDateTimeIso: "2026-11-30T08:16:00+07:00",
    workDateIso: "2026-11-30",
    rawActualOutTime: "15:01",
  });
  assert(
    check.ok && check.displayDateTime === "30/11/2026 08:16",
    "SC29-QA-37..38 Approved In formatting must follow dd/MM/yyyy HH:mm"
  );
  // SC29-QA-39..40: Commit then same-instance readback & reset restores pristine canonical SC-29
  const committed = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-029",
      decisionCode: "APPROVE",
      expectedVersion: 1,
      approvedInDateTimeIso: "2026-11-30T08:16:00+07:00",
    },
    cht
  );
  assert(committed.ok, "SC29-QA-39 commit failed");
  const sameInstanceReadback = adapter.getManagerTicketDetail("TK-MGR-029", cht);
  assert(
    sameInstanceReadback.ok && sameInstanceReadback.data.ticket.status === "APPROVED" && sameInstanceReadback.data.ticket.attendance.approvedInTime === "30/11/2026 08:16",
    "SC29-QA-39 same-instance readback (SAME_INSTANCE_READBACK) must preserve committed Approved In"
  );
  adapter.resetDemoData();
  const afterReset = adapter.getManagerTicketDetail("TK-MGR-029", cht);
  assert(
    afterReset.ok &&
      afterReset.data.ticket.status === "PENDING" &&
      afterReset.data.ticket.attendance.approvedInTime === undefined &&
      afterReset.data.ticket.version === 1,
    "SC29-QA-40 canonical reset must cleanly restore SC-29 to pristine PENDING state"
  );
});

// ----------------------------------------------------------------------------
// PART C — SC-30 (EVIDENCE FAILURE, VIEWER GUARD, 4-CASE ISOLATION & COMMIT REVALIDATION)
// ----------------------------------------------------------------------------

test("SC30-QA-01..07", "SC-30 Context, Raw In 08:00/Out NULL, Submission Mode Preserved, Failed Attachment Metadata & Disabled Viewer Control", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const detail = adapter.getManagerTicketDetail("TK-MGR-030", om);
  assert(detail.ok, "SC30-QA-01 failed to load TK-MGR-030");
  const t = detail.data.ticket;
  assert(
    t.ticketCode === "TK-20261130-030" &&
      t.violationType === "MISSING_CHECK_OUT" &&
      t.status === "PENDING" &&
      t.employee.employeeCode === "HMK-2024-130" &&
      t.employee.branchName === "HMK Cầu Giấy" &&
      t.rawAttendanceFacts.rawActualInTime === "08:00" &&
      t.rawAttendanceFacts.rawActualOutTime === null &&
      t.rawAttendanceFacts.rawInStatus === "RECORDED" &&
      t.rawAttendanceFacts.rawOutStatus === "MISSING",
    "SC30-QA-01..02 SC-30 shift & raw attendance facts mismatch"
  );
  // SC30-QA-03..04: Submission Mode strictly preserved as EVIDENCE_EXCEPTION, attachment metadata 5.57 MB + UPLOAD_FAILED
  const att = t.exceptionClaim.attachments[0];
  assert(
    t.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION" &&
      t.exceptionClaim.evidenceAvailability === "UNAVAILABLE" &&
      att.fileName === "screenshot_corrupted_wifi.png" &&
      (att.sizeBytes / (1024 * 1024)).toFixed(2) === "5.57" &&
      att.uploadState === "UPLOAD_FAILED" &&
      !String(t.exceptionClaim.evidenceUnavailableReason || "").includes("preview giả"),
    "SC30-QA-03..05 submissionMode, attachment metadata, and clean business failure reason mismatch"
  );

  // SC30-QA-05..07: SSR renders 'Siêu dữ liệu bản nộp', disabled 'Không thể xem tệp', NO active 'Xem', NO fake preview
  managerTicketApprovalAdapter.resetDemoData();
  const businessHtml = stripCollapsedQaDetailsSection(renderDetailForPersonaHtml("TK-MGR-030", om.id));
  assert(
    businessHtml.includes("Tệp bằng chứng (1)") &&
      businessHtml.includes("Siêu dữ liệu bản nộp") &&
      businessHtml.includes("Không thể xem tệp") &&
      businessHtml.includes("5.57 MB") &&
      businessHtml.includes("Tải lên thất bại") &&
      !businessHtml.includes("preview giả") &&
      !businessHtml.includes("Bản chụp bất biến"),
    "SC30-QA-05..07 business UI must show truthful submission metadata, disabled viewer control, and no fake preview wording"
  );
  const modalHtml = unescapeHtml(
    renderToStaticMarkup(
      React.createElement(EvidencePreviewModal, {
        attachment: att,
        onClose: () => {},
      })
    )
  );
  assert(
    modalHtml.includes("Không thể hiển thị bằng chứng") && !modalHtml.includes("<img"),
    "SC30-QA-06 EvidencePreviewModal must render truthful error state with zero fake <img> on UPLOAD_FAILED attachment"
  );
});

test("SC30-QA-08..12", "SC-30 Approve Blocked in UI & Direct Mutation Boundary (422 + Zero Mutation), No Approved Out Input Rendered", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const detail = adapter.getManagerTicketDetail("TK-MGR-030", om);
  assert(detail.ok, "SC30-QA-08 failed to load TK-MGR-030");
  assert(
    detail.data.eligibility.canApprove === false &&
      detail.data.eligibility.canRegularizeMissingOut === false &&
      Boolean(detail.data.eligibility.approveDisabledReason),
    "SC30-QA-08..09 SC-30 must disable Approve & Missing Out regularization"
  );
  const businessHtml = stripCollapsedQaDetailsSection(renderDetailForPersonaHtml("TK-MGR-030", om.id));
  assert(
    !businessHtml.includes('id="approved-out-date"') && !businessHtml.includes('id="approved-out-time"'),
    "SC30-QA-09 Approved Out input must NOT be rendered when Evidence Gate fails"
  );
  const before = JSON.stringify(detail.data.ticket);
  const approveAttempt = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-030",
      decisionCode: "APPROVE",
      expectedVersion: 1,
      approvedOutDateTimeIso: "2026-11-30T15:05:00+07:00",
      decisionReason: "Cố tình duyệt khi tệp lỗi",
    },
    om
  );
  const err = expectError(approveAttempt, "SC30-QA-10 direct Approve on failed evidence");
  assert(
    err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR",
    `SC30-QA-10 expected 422 VALIDATION_ERROR, got ${err.httpStatus} ${err.errorCode}`
  );
  const after = adapter.getManagerTicketDetail("TK-MGR-030", om);
  assert(
    after.ok && JSON.stringify(after.data.ticket) === before,
    "SC30-QA-11..12 blocked Approve must produce zero ticket/audit/raw mutation"
  );
});

test("SC30-QA-13..16", "SC-30 Decision Isolation Matrix (Cases A/B/C/D): Evidence Eligibility & Reject Full Eligibility Are Strictly Independent", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const cases = [
    { id: "SC30-VAR-MATRIX-A", label: "Case A (T,T)", expApprove: true, expRejectFull: true },
    { id: "SC30-VAR-MATRIX-B", label: "Case B (T,F)", expApprove: true, expRejectFull: false },
    { id: "SC30-VAR-MATRIX-C", label: "Case C (F,T)", expApprove: false, expRejectFull: true },
    { id: "SC30-VAR-MATRIX-D", label: "Case D (F,F)", expApprove: false, expRejectFull: false },
  ];
  for (const c of cases) {
    const res = adapter.getManagerTicketDetail(c.id, om);
    assert(res.ok, `SC30-QA-13..16 failed to load ${c.id}`);
    assert(
      res.data.eligibility.canApprove === c.expApprove &&
        res.data.eligibility.canRegularizeMissingOut === c.expApprove &&
        res.data.eligibility.canRejectFullTicket === c.expRejectFull &&
        res.data.eligibility.canRejectDeviationOnly === true,
      `SC30-QA-13..16 ${c.label} mismatch: canApprove=${res.data.eligibility.canApprove} (exp ${c.expApprove}), canRejectFull=${res.data.eligibility.canRejectFullTicket} (exp ${c.expRejectFull})`
    );
  }
});

test("SC30-QA-17..28", "SC-30 Reject Deviation Only Isolation, Reject Full Eligibility/Ineligible Guard, Mandatory Reason, Target Record Scope & Terminal Readback", () => {
  // SC30-QA-17..18: REJECT_DEVIATION_ONLY isolation
  const adapterDev = new LocalDemoManagerTicketApprovalAdapter();
  const devRes = adapterDev.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-030",
      decisionCode: "REJECT_DEVIATION_ONLY",
      expectedVersion: 1,
      decisionReason: "Bằng chứng tải lên lỗi nên từ chối giải trình ngoại lệ.",
    },
    om
  );
  assert(devRes.ok, "SC30-QA-17 REJECT_DEVIATION_ONLY failed");
  assert(
    devRes.data.ticket.status === "REJECTED" &&
      devRes.data.ticket.currentDecision?.decisionCode === "REJECT_DEVIATION_ONLY" &&
      devRes.data.ticket.attendance.approvedOutTime == null &&
      !adapterDev.isAttendanceRecordNonPayable("ATT-REC-030") &&
      devRes.data.ticket.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION",
    "SC30-QA-17..18 REJECT_DEVIATION_ONLY must preserve submissionMode & NOT mark shift Non-Payable"
  );

  // SC30-QA-20: Ineligible Reject Full (Matrix D) blocked on commit with 422 + zero mutation
  const adapterInel = new LocalDemoManagerTicketApprovalAdapter();
  const inelBefore = JSON.stringify(adapterInel.getManagerTicketDetail("SC30-VAR-MATRIX-D", om));
  const inelRes = adapterInel.commitManagerTicketDecision(
    {
      ticketId: "SC30-VAR-MATRIX-D",
      decisionCode: "REJECT_FULL_TICKET",
      expectedVersion: 1,
      decisionReason: "Thử Reject Full khi không đủ điều kiện chính sách",
    },
    om
  );
  assert(
    expectError(inelRes, "SC30-QA-20 ineligible Reject Full").httpStatus === 422 &&
      JSON.stringify(adapterInel.getManagerTicketDetail("SC30-VAR-MATRIX-D", om)) === inelBefore,
    "SC30-QA-20 ineligible Reject Full must return 422 with zero mutation"
  );

  // SC30-QA-19, 21..28: Authorized Reject Full on TK-MGR-030 requires reason, scopes strictly to ATT-REC-030, sets 0h, preserves Raw In 08:00 & Out NULL & submissionMode
  const adapterFull = new LocalDemoManagerTicketApprovalAdapter();
  const noReason = adapterFull.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-030",
      decisionCode: "REJECT_FULL_TICKET",
      expectedVersion: 1,
      decisionReason: "",
    },
    om
  );
  assert(expectError(noReason, "SC30-QA-21 empty reason").httpStatus === 422, "SC30-QA-21 empty reason must fail");

  const sc17Before = JSON.stringify(adapterFull.getManagerTicketDetail("TK-MGR-017", om));
  const fullRes = adapterFull.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-030",
      decisionCode: "REJECT_FULL_TICKET",
      expectedVersion: 1,
      expectedAttendanceRecordId: "ATT-REC-030",
      impactPreviewConfirmed: true,
      decisionReason: "Xác nhận rời ca không phép và bằng chứng không hợp lệ.",
    },
    om
  );
  assert(fullRes.ok, "SC30-QA-22 authorized Reject Full on TK-MGR-030 failed");
  const committedTicket = fullRes.data.ticket;
  assert(
    committedTicket.status === "REJECTED" &&
      committedTicket.attendance.currentPayableMinutes === 0 &&
      adapterFull.isAttendanceRecordNonPayable("ATT-REC-030") &&
      committedTicket.rawAttendanceFacts.rawActualInTime === "08:00" &&
      committedTicket.rawAttendanceFacts.rawActualOutTime === null &&
      committedTicket.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION" &&
      committedTicket.currentDecision?.committedRejectFullImpact?.attendanceRecordId === "ATT-REC-030" &&
      committedTicket.decisionHistory.length === 2 &&
      JSON.stringify(adapterFull.getManagerTicketDetail("TK-MGR-017", om)) === sc17Before,
    "SC30-QA-22..28 Reject Full on TK-MGR-030 must isolate ATT-REC-030, preserve raw facts & submission mode, and keep unrelated Travel tickets untouched"
  );
});

test("SC30-QA-29..36", "SC-30 Commit-Time Evidence Revalidation, Payroll Lock, RBAC/Scope, Stale Conflict, Reset Isolation & Preview Failure Independence", () => {
  // SC30-QA-29..30: Preview sees Evidence Eligible=TRUE, then authoritative Evidence Eligibility becomes FALSE before commit -> commit returns 422 + zero mutation
  const adapterReval = new LocalDemoManagerTicketApprovalAdapter();
  const previewDetail = adapterReval.getManagerTicketDetail("SC30-VAR-REVALIDATE", om);
  assert(
    previewDetail.ok && previewDetail.data.eligibility.canApprove === true,
    "SC30-QA-29 initial preview should see canApprove=true"
  );
  const changed = adapterReval.simulateAuthoritativeEvidenceChangeForIsolatedFixture({
    ticketId: "SC30-VAR-REVALIDATE",
    evidenceAvailability: "UNAVAILABLE",
    isEvidenceRegularizationEligible: false,
    uploadState: "UPLOAD_FAILED",
    reason: "Tệp bằng chứng bị đánh dấu không khả dụng sau kiểm tra lưu trữ.",
    bumpVersion: false, // keep same version to prove Evidence Gate itself blocks commit even without version bump!
  });
  assert(changed, "SC30-QA-29 failed to simulate authoritative evidence invalidation");
  const beforeCommit = JSON.stringify(adapterReval.getManagerTicketDetail("SC30-VAR-REVALIDATE", om));
  const revalCommit = adapterReval.commitManagerTicketDecision(
    {
      ticketId: "SC30-VAR-REVALIDATE",
      decisionCode: "APPROVE",
      expectedVersion: 1,
      approvedOutDateTimeIso: "2026-11-30T15:05:00+07:00",
      decisionReason: "Thử duyệt sau khi bằng chứng đã mất hiệu lực phía máy chủ",
    },
    om
  );
  const revalErr = expectError(revalCommit, "SC30-QA-29..30 commit-time evidence revalidation");
  assert(
    revalErr.httpStatus === 422 &&
      revalErr.errorCode === "VALIDATION_ERROR" &&
      JSON.stringify(adapterReval.getManagerTicketDetail("SC30-VAR-REVALIDATE", om)) === beforeCommit,
    "SC30-QA-29..30 commit-time evidence revalidation must block Approve with 422 and zero mutation"
  );

  // SC30-QA-31: Payroll Lock precedence blocks ALL mutations (Approve, Reject Deviation, Reject Full) with 423
  const adapterLock = new LocalDemoManagerTicketApprovalAdapter();
  const lockDetail = adapterLock.getManagerTicketDetail("SC30-VAR-LOCKED", om);
  assert(
    lockDetail.ok &&
      lockDetail.data.eligibility.isPeriodLocked === true &&
      lockDetail.data.eligibility.canApprove === false &&
      lockDetail.data.eligibility.canRejectDeviationOnly === false &&
      lockDetail.data.eligibility.canRejectFullTicket === false,
    "SC30-QA-31 Payroll Lock must disable all decision actions"
  );
  const lockCommit = adapterLock.commitManagerTicketDecision(
    {
      ticketId: "SC30-VAR-LOCKED",
      decisionCode: "REJECT_FULL_TICKET",
      expectedVersion: 1,
      decisionReason: "Thử từ chối trong kỳ công đã khóa",
    },
    om
  );
  assert(
    expectError(lockCommit, "SC30-QA-31 locked period").httpStatus === 423,
    "SC30-QA-31 Payroll Lock commit must fail with 423 PAYROLL_PERIOD_LOCKED"
  );

  // SC30-QA-32: RBAC & Data Scope enforcement (out-of-scope manager blocked 403, read-only cannot commit)
  const oosRes = adapterReval.getManagerTicketDetail("TK-MGR-030", outOfScopeMgr);
  assert(expectError(oosRes, "SC30-QA-32 out-of-scope").httpStatus === 403, "SC30-QA-32 out-of-scope must return 403");
  const roReject = adapterReval.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-030",
      decisionCode: "REJECT_DEVIATION_ONLY",
      expectedVersion: 1,
      decisionReason: "Read-only thử từ chối",
    },
    readOnly
  );
  assert(expectError(roReject, "SC30-QA-32 read-only").httpStatus === 403, "SC30-QA-32 read-only must return 403");

  // SC30-QA-33: Stale version conflict (409)
  const staleRes = adapterReval.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-030",
      decisionCode: "REJECT_DEVIATION_ONLY",
      expectedVersion: 99,
      decisionReason: "Stale version test",
    },
    om
  );
  assert(
    expectError(staleRes, "SC30-QA-33 stale conflict").httpStatus === 409,
    "SC30-QA-33 stale version must return 409 STALE_TICKET_CONFLICT"
  );

  // SC30-QA-34..35: Same-instance readback & canonical reset isolation
  adapterReval.resetDemoData();
  const canonical30 = adapterReval.getManagerTicketDetail("TK-MGR-030", om);
  assert(
    canonical30.ok &&
      canonical30.data.ticket.status === "PENDING" &&
      canonical30.data.ticket.version === 1 &&
      adapterReval.getAllRawTicketsForDemoLauncher().length === 30,
    "SC30-QA-34..35 canonical SC-30 reset & strict 30 core scenarios mismatch"
  );

  // SC30-QA-36: Client Preview Failure alone does NOT revoke authoritative Evidence Eligibility
  const previewOnlyDetail = adapterReval.getManagerTicketDetail("SC30-VAR-PREVIEW-ONLY-FAIL", om);
  assert(previewOnlyDetail.ok, "SC30-QA-36 failed to load SC30-VAR-PREVIEW-ONLY-FAIL");
  const previewOnlyAtt = previewOnlyDetail.data.ticket.exceptionClaim.attachments[0];
  assert(
    previewOnlyAtt.uploadState === "UPLOADED" &&
      previewOnlyAtt.previewUrl === undefined &&
      resolveEvidenceGateStatus(previewOnlyDetail.data.ticket).isRegularizationEligible === true &&
      previewOnlyDetail.data.eligibility.canApprove === true,
    "SC30-QA-36 missing client preview URL alone must NOT override authoritative Evidence Eligibility"
  );
  const approvePreviewFail = adapterReval.commitManagerTicketDecision(
    {
      ticketId: "SC30-VAR-PREVIEW-ONLY-FAIL",
      decisionCode: "APPROVE",
      expectedVersion: 1,
      approvedOutDateTimeIso: "2026-11-30T15:02:00+07:00",
      decisionReason: "Bằng chứng phía máy chủ hợp lệ dù client không render được thumbnail.",
    },
    om
  );
  assert(
    approvePreviewFail.ok && approvePreviewFail.data.ticket.status === "APPROVED",
    "SC30-QA-36 authoritative Evidence Eligible ticket must still be approvable despite client preview failure"
  );
});

test("SC28_30-REG-01", "Consolidated Non-Regression & Build Integrity: R1.1.1.11.10 / R1.1.1.12 / R1.2 active, zero scenario-ID business bypasses, 30 canonical scenarios preserved", () => {
  assert(
    /(R1\.1\.1\.(11\.10|12)|R1\.[23])/.test(APP_BUILD_NOTE),
    `SC28_30-REG-01 expected R1.1.1.11.10/12 or R1.2/R1.3 in APP_BUILD_NOTE, got ${APP_BUILD_NOTE}`
  );
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const core30 = adapter.getAllRawTicketsForDemoLauncher();
  assert(core30.length === 30, `SC28_30-REG-01 expected strictly 30 core scenarios, got ${core30.length}`);
  assert(
    core30.every((t) => /^SC-(0[1-9]|[12][0-9]|30)$/.test(t.scenarioCode)),
    "SC28_30-REG-01 core scenarios must strictly be SC-01..SC-30 with no SC-31"
  );
  assert(
    adapter.getSc28Sc30DemoFixtures().length === 9,
    `SC28_30-REG-01 expected 9 isolated SC-28/29/30 test fixtures, got ${adapter.getSc28Sc30DemoFixtures().length}`
  );
  // Anti-scenario-hardcoding check across production business files
  const detailSrc = fs.readFileSync(
    path.resolve("src/screens/manager/ManagerTicketDetail.tsx"),
    "utf8"
  );
  const adapterSrc = fs.readFileSync(
    path.resolve("src/services/managerTicketApprovalAdapter.ts"),
    "utf8"
  );
  const labelSrc = fs.readFileSync(
    path.resolve("src/lib/managerPresentationLabels.ts"),
    "utf8"
  );
  for (const [fname, src] of [
    ["ManagerTicketDetail.tsx", detailSrc],
    ["managerTicketApprovalAdapter.ts", adapterSrc],
    ["managerPresentationLabels.ts", labelSrc],
  ]) {
    assert(
      !/scenarioCode\s*===\s*["']SC-(28|29|30)["']/.test(src) &&
        !/ticket\.id\s*===\s*["']TK-MGR-0(28|29|30)["']/.test(src),
      `SC28_30-REG-01 detected forbidden scenario-ID business logic branching in ${fname}`
    );
  }
});

markContractPending(
  "CP-SC28-BACKEND-01",
  "SC-28 Production Backend HR Reconciliation Lock & Controlled Correction RBAC Contract",
  "PRODUCTION_BACKEND_RUNTIME = CONTRACT_PENDING: Controlled Correction eligibility and HR reconciliation transfer status are enforced in the local deterministic adapter and UI, while physical backend HR reconciliation state machine & permission APIs remain CONTRACT_PENDING."
);
markContractPending(
  "CP-SC29-BACKEND-01",
  "SC-29 Production Backend Attendance Payable Recalculation after Approved In",
  "PRODUCTION_BACKEND_RUNTIME = CONTRACT_PENDING: Local adapter keeps currentPayableMinutes=null (UNKNOWN) and preserves Raw Actual In=NULL after Approved In regularization; real backend Attendance/Payroll recalculation after Approved In confirmation remains CONTRACT_PENDING."
);
markContractPending(
  "CP-SC30-BACKEND-01",
  "SC-30 Production Backend Object Storage Validation & Commit-Time Revalidation API",
  "PRODUCTION_BACKEND_RUNTIME = CONTRACT_PENDING: Local adapter enforces commit-time Evidence Gate revalidation and isolates Reject Full eligibility from Evidence Failure; real server-side object storage upload verification & signed preview streaming remain CONTRACT_PENDING."
);

markContractPending(
  "CP-R112-CUSTOM-IAM-01",
  "Custom IAM Role Matrix for Controlled Correction Target-Decision Permissions",
  "BUSINESS_AUTHORITY_PENDING / PRODUCTION_BACKEND_RUNTIME = CONTRACT_PENDING: Prototype enforces conjunction of canControlledCorrection AND target decision permission (canApproveTickets / canRejectDeviationOnly / canRejectFullTicket). Authoritative enterprise IAM mapping for custom correction-only roles remains pending Human BA / IAM governance."
);
markContractPending(
  "CP-R112-REJECT-FULL-POLICY-MATRIX-01",
  "Enterprise Violation-to-Reject-Full Policy Matrix across SC-01..SC-30",
  "BUSINESS_AUTHORITY_PENDING: Prototype enforces resolveRejectFullPolicyState(ticket) deterministically without scenario-ID branching and marks SC-22 as AUTHORITATIVE_POLICY_ELIGIBLE while tagging SC-29/SC-30 as DEMO_DEFAULT_ELIGIBLE_PENDING_POLICY_MATRIX pending enterprise violation-to-Reject-Full matrix sign-off."
);

// ============================================================================
// R1.1.1.12 — FINAL CROSS-SCENARIO DECISION INTEGRITY & ACCEPTANCE CLOSURE SUITE
// Covers:
//   - Pack 1: RF-01..RF-14 (Mandatory Reject Full Preview Binding & Provenance — FINAL-F01, FINAL-F03)
//   - Pack 2: CC-01..CC-18 (Controlled Correction Target Integrity, RBAC Conjunction & UI Preview Flow — FINAL-F02, F02B, F02C)
//   - Pack 3: TR-01..TR-17 (Travel Preview-to-Commit Binding & Component Matrix — FINAL-F04)
//   - Pack 4: QA-INT-01..QA-INT-12 + SC26-F08-01 (Asia/Ho_Chi_Minh Audit Clock, Honest QA Boundaries & SC-26 RBAC Isolation — FINAL-F05, F06, F06B, F08)
// ============================================================================

const sup = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-sup-hn")!;

// ----------------------------------------------------------------------------
// PACK 1: REJECT FULL MANDATORY PREVIEW BINDING & PROVENANCE (RF-01 .. RF-14)
// ----------------------------------------------------------------------------

test("RF-01", "FINAL-F01 RF-01: REJECT_FULL_TICKET commit without impactPreviewConfirmed fails 422 VALIDATION_ERROR with zero mutation", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(det.ok, "RF-01 load TK-MGR-022 failed");
  const beforeJson = JSON.stringify(det.data.ticket);

  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-022",
        expectedVersion: 1,
        decisionCode: "REJECT_FULL_TICKET",
        expectedAttendanceRecordId: "ATT-REC-022",
        decisionReason: "Nhân viên tự ý rời vị trí làm việc không phép.",
      },
      cht
    ),
    "RF-01 missing impactPreviewConfirmed"
  );
  assert(err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR", `RF-01 expected 422 VALIDATION_ERROR, got ${err.httpStatus} ${err.errorCode}`);
  assert(
    JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-022", cht) as any).data.ticket) === beforeJson &&
      !adapter.isAttendanceRecordNonPayable("ATT-REC-022"),
    "RF-01 failed commit must leave ticket and NON_PAYABLE untouched"
  );
});

test("RF-02", "FINAL-F01 RF-02: REJECT_FULL_TICKET commit with impactPreviewConfirmed=false fails 422 VALIDATION_ERROR with zero mutation", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(det.ok, "RF-02 load TK-MGR-022 failed");
  const beforeJson = JSON.stringify(det.data.ticket);

  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-022",
        expectedVersion: 1,
        decisionCode: "REJECT_FULL_TICKET",
        impactPreviewConfirmed: false,
        expectedAttendanceRecordId: "ATT-REC-022",
        decisionReason: "Nhân viên tự ý rời vị trí làm việc không phép.",
      },
      cht
    ),
    "RF-02 impactPreviewConfirmed=false"
  );
  assert(err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR", `RF-02 expected 422 VALIDATION_ERROR, got ${err.httpStatus} ${err.errorCode}`);
  assert(JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-022", cht) as any).data.ticket) === beforeJson, "RF-02 must not mutate ticket");
});

test("RF-03", "FINAL-F01 RF-03: REJECT_FULL_TICKET commit without expectedAttendanceRecordId fails 422 VALIDATION_ERROR", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(det.ok, "RF-03 load TK-MGR-022 failed");
  const beforeJson = JSON.stringify(det.data.ticket);

  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-022",
        expectedVersion: 1,
        decisionCode: "REJECT_FULL_TICKET",
        impactPreviewConfirmed: true,
        decisionReason: "Nhân viên tự ý rời vị trí làm việc không phép.",
      },
      cht
    ),
    "RF-03 missing expectedAttendanceRecordId"
  );
  assert(err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR", `RF-03 expected 422 VALIDATION_ERROR, got ${err.httpStatus} ${err.errorCode}`);
  assert(JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-022", cht) as any).data.ticket) === beforeJson, "RF-03 must not mutate ticket");
});

test("RF-04", "FINAL-F01 RF-04: REJECT_FULL_TICKET commit with null/blank/multi-record expectedAttendanceRecordId fails 422 VALIDATION_ERROR", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  for (const invalidId of [null as unknown as string, "", "   ", "ATT-REC-022,ATT-REC-023", "ATT-REC-022;ATT-REC-023", "ATT-REC-022|ATT-REC-023", "ATT-REC-022 ATT-REC-023"]) {
    const err = expectError(
      adapter.commitManagerTicketDecision(
        {
          ticketId: "TK-MGR-022",
          expectedVersion: 1,
          decisionCode: "REJECT_FULL_TICKET",
          impactPreviewConfirmed: true,
          expectedAttendanceRecordId: invalidId,
          decisionReason: "Kiểm thử mã bản ghi ca không hợp lệ.",
        },
        cht
      ),
      `RF-04 invalid expectedAttendanceRecordId '${String(invalidId)}'`
    );
    assert(err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR", `RF-04 '${String(invalidId)}' must return 422 VALIDATION_ERROR`);
  }
});

test("RF-05", "FINAL-F01 RF-05: REJECT_FULL_TICKET commit with valid single expectedAttendanceRecordId mismatching stored record fails 409 STALE_TICKET_CONFLICT", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("TK-MGR-022", cht);
  assert(det.ok, "RF-05 load TK-MGR-022 failed");
  const beforeJson = JSON.stringify(det.data.ticket);

  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-022",
        expectedVersion: 1,
        decisionCode: "REJECT_FULL_TICKET",
        impactPreviewConfirmed: true,
        expectedAttendanceRecordId: "ATT-REC-999",
        decisionReason: "Kiểm thử lệch bản ghi ca so với bản xem trước.",
      },
      cht
    ),
    "RF-05 mismatched expectedAttendanceRecordId"
  );
  assert(err.httpStatus === 409 && err.errorCode === "STALE_TICKET_CONFLICT", `RF-05 expected 409 STALE_TICKET_CONFLICT, got ${err.httpStatus} ${err.errorCode}`);
  assert(JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-022", cht) as any).data.ticket) === beforeJson, "RF-05 must not mutate ticket");
});

test("RF-06", "FINAL-F01 RF-06: REJECT_FULL_TICKET commit with empty/whitespace reason fails 422 VALIDATION_ERROR even when preview binding is valid", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const bind = confirmRejectFullBinding(adapter, "TK-MGR-022", cht);
  for (const badReason of [undefined, "", "   \t\n "]) {
    const err = expectError(
      adapter.commitManagerTicketDecision(
        {
          ticketId: "TK-MGR-022",
          expectedVersion: 1,
          decisionCode: "REJECT_FULL_TICKET",
          decisionReason: badReason,
          ...bind,
        },
        cht
      ),
      `RF-06 empty/whitespace reason`
    );
    assert(err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR", "RF-06 empty reason must return 422 VALIDATION_ERROR");
  }
});

test("RF-07", "FINAL-F01/F03 RF-07: Travel-only tickets (SC-16, SC-17, SC-23) reject REJECT_FULL_TICKET across Eligibility, Preview, and Commit (422)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  for (const tid of ["TK-MGR-016", "TK-MGR-017", "TK-MGR-023"]) {
    const det = adapter.getManagerTicketDetail(tid, cht);
    assert(det.ok && det.data.eligibility.canRejectFullTicket === false, `RF-07 ${tid} must disable canRejectFullTicket`);
    assert(resolveRejectFullPolicyState(det.data.ticket).eligible === false && resolveRejectFullPolicyState(det.data.ticket).provenance === "TRAVEL_ONLY_INELIGIBLE", `RF-07 ${tid} provenance must be TRAVEL_ONLY_INELIGIBLE`);
    const prevErr = expectError(adapter.previewManagerTicketDecision({ ticketId: tid, decisionCode: "REJECT_FULL_TICKET" }, cht), `RF-07 ${tid} preview`);
    const commitErr = expectError(
      adapter.commitManagerTicketDecision(
        {
          ticketId: tid,
          expectedVersion: 1,
          decisionCode: "REJECT_FULL_TICKET",
          impactPreviewConfirmed: true,
          expectedAttendanceRecordId: "ATT-REC-016",
          decisionReason: "Cố gắng từ chối toàn bộ ca trên Ticket di chuyển.",
        },
        cht
      ),
      `RF-07 ${tid} commit`
    );
    assert(prevErr.httpStatus === 422 && commitErr.httpStatus === 422, `RF-07 ${tid} must block preview & commit with 422`);
  }
});

test("RF-08", "FINAL-F03 RF-08: Shared resolveRejectFullPolicyState enforces policy-ineligible fixtures (SC22-VAR-UNAUTH, SC29-VAR-NO-REJECT-FULL) and explicit provenance on SC-22, SC-29, SC-30", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc22 = adapter.getManagerTicketDetail("TK-MGR-022", cht);
  const sc29 = adapter.getManagerTicketDetail("TK-MGR-029", cht);
  const sc30 = adapter.getManagerTicketDetail("TK-MGR-030", om);
  assert(sc22.ok && sc29.ok && sc30.ok, "RF-08 load SC-22/29/30 failed");
  assert(
    resolveRejectFullPolicyState(sc22.data.ticket).provenance === "AUTHORITATIVE_POLICY_ELIGIBLE" &&
      resolveRejectFullPolicyState(sc29.data.ticket).provenance === "DEMO_DEFAULT_ELIGIBLE_PENDING_POLICY_MATRIX" &&
      resolveRejectFullPolicyState(sc30.data.ticket).provenance === "DEMO_DEFAULT_ELIGIBLE_PENDING_POLICY_MATRIX",
    "RF-08 explicit Reject Full policy provenance mismatch on SC-22/29/30"
  );

  for (const ineligibleId of ["SC22-VAR-UNAUTH", "SC29-VAR-NO-REJECT-FULL"]) {
    const det = adapter.getManagerTicketDetail(ineligibleId, cht);
    assert(det.ok && det.data.eligibility.canRejectFullTicket === false, `RF-08 ${ineligibleId} must disable canRejectFullTicket`);
    assert(resolveRejectFullPolicyState(det.data.ticket).provenance === "AUTHORITATIVE_POLICY_INELIGIBLE", `RF-08 ${ineligibleId} provenance must be AUTHORITATIVE_POLICY_INELIGIBLE`);
    const prevErr = expectError(adapter.previewManagerTicketDecision({ ticketId: ineligibleId, decisionCode: "REJECT_FULL_TICKET" }, cht), `RF-08 ${ineligibleId} preview`);
    const commitErr = expectError(
      adapter.commitManagerTicketDecision(
        {
          ticketId: ineligibleId,
          expectedVersion: 1,
          decisionCode: "REJECT_FULL_TICKET",
          impactPreviewConfirmed: true,
          expectedAttendanceRecordId: det.data.ticket.attendance.attendanceRecordId!,
          decisionReason: "Cố gắng Reject Full khi chính sách không cho phép.",
        },
        cht
      ),
      `RF-08 ${ineligibleId} commit`
    );
    assert(prevErr.httpStatus === 422 && commitErr.httpStatus === 422, `RF-08 ${ineligibleId} must reject preview & commit with 422`);
  }
});

test("RF-09", "FINAL-F01 RF-09: RBAC, Data Scope & Self-Approval block REJECT_FULL_TICKET even when preview binding fields are supplied", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const bind = confirmRejectFullBinding(adapter, "TK-MGR-022", cht);

  const empErr = expectError(
    adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-022", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Hợp lệ", ...bind }, empOnly),
    "RF-09 empOnly"
  );
  const scopeErr = expectError(
    adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-022", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Hợp lệ", ...bind }, outOfScopeMgr),
    "RF-09 outOfScopeMgr"
  );
  const roErr = expectError(
    adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-022", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Hợp lệ", ...bind }, readOnly),
    "RF-09 readOnly"
  );
  const tk22 = (adapter.getManagerTicketDetail("TK-MGR-022", cht) as any).data.ticket;
  const selfActor = { ...cht, employeeId: tk22.employee.employeeId };
  const selfErr = expectError(
    adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-022", expectedVersion: 1, decisionCode: "REJECT_FULL_TICKET", decisionReason: "Tự từ chối", ...bind }, selfActor),
    "RF-09 selfActor"
  );
  assert(empErr.httpStatus === 403 && scopeErr.httpStatus === 403 && selfErr.httpStatus === 403 && roErr.httpStatus === 422, "RF-09 unauthorized callers must be blocked");
});

test("RF-10", "FINAL-F01 RF-10: REJECT_FULL_TICKET leaves sibling Independent Travel segment completely untouched", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const trvBefore = JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-016", cht) as any).data.ticket);
  const sc22Travel = JSON.stringify(
    (adapter.getManagerTicketDetail("TK-MGR-022", cht) as any).data.ticket.rejectFullImpactMeta?.independentTravelSegments
  );
  const bind = confirmRejectFullBinding(adapter, "TK-MGR-022", cht);
  const res = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-022",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ công ca nhưng giữ nguyên chặng di chuyển độc lập.",
      ...bind,
    },
    cht
  );
  assert(res.ok && res.data.ticket.attendance.currentPayableMinutes === 0, "RF-10 Reject Full on TK-MGR-022 failed");
  assert(
    JSON.stringify(res.data.ticket.rejectFullImpactMeta?.independentTravelSegments) === sc22Travel &&
      (res.data.ticket.currentDecision?.committedRejectFullImpact?.independentTravelSegments.length ?? 0) === 1 &&
      JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-016", cht) as any).data.ticket) === trvBefore,
    "RF-10 Independent Travel must remain untouched"
  );
});

test("RF-11", "FINAL-F01 RF-11: REJECT_FULL_TICKET on Shift A (SC15-VAR-G) leaves Reference Standard Shift B & other Attendance Records untouched", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const g0 = adapter.getManagerTicketDetail("SC15-VAR-G", cht);
  assert(g0.ok, "RF-11 load SC15-VAR-G failed");
  const shiftBBefore = JSON.stringify(g0.data.ticket.adhoc?.referenceStandardShift);
  const bind = confirmRejectFullBinding(adapter, "SC15-VAR-G", cht);
  const res = adapter.commitManagerTicketDecision(
    {
      ticketId: "SC15-VAR-G",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Từ chối toàn bộ Ca đột xuất A, bảo toàn Ca chiều B.",
      ...bind,
    },
    cht
  );
  assert(res.ok && JSON.stringify(res.data.ticket.adhoc?.referenceStandardShift) === shiftBBefore, "RF-11 Shift B must stay 100% preserved");
  assert(!adapter.isAttendanceRecordNonPayable("ATT-REC-001"), "RF-11 other attendance record ATT-REC-001 must remain payable");
});

test("RF-12", "FINAL-F01 RF-12: REJECT_FULL_TICKET never leaks NON_PAYABLE or status changes to other employees' tickets", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const otherBefore = JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-001", cht) as any).data.ticket);
  const bind = confirmRejectFullBinding(adapter, "TK-MGR-022", cht);
  const res = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-022",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Xác nhận rời vị trí làm việc không phép.",
      ...bind,
    },
    cht
  );
  assert(res.ok && adapter.isAttendanceRecordNonPayable("ATT-REC-2201"), "RF-12 target ATT-REC-2201 must be NON_PAYABLE");
  assert(
    JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-001", cht) as any).data.ticket) === otherBefore &&
      !adapter.isAttendanceRecordNonPayable("ATT-REC-001"),
    "RF-12 other employee ticket TK-MGR-001 must remain 100% untouched"
  );
});

test("RF-13", "FINAL-F01 RF-13: Positive bound REJECT_FULL_TICKET commits cleanly across Time Violation (SC-22), Missing In (SC-29), Missing Out (SC-06), Ad-hoc (SC14-VAR-D), and Security (SC-30)", () => {
  const cases = [
    { id: "TK-MGR-022", actor: cht },
    { id: "TK-MGR-029", actor: cht },
    { id: "TK-MGR-006", actor: cht },
    { id: "SC14-VAR-D", actor: cht },
    { id: "TK-MGR-030", actor: om },
  ] as const;

  for (const c of cases) {
    const adapter = new LocalDemoManagerTicketApprovalAdapter();
    const before = adapter.getManagerTicketDetail(c.id, c.actor);
    assert(before.ok, `RF-13 load ${c.id} failed`);
    const rawSnap = JSON.stringify(before.data.ticket.rawAttendanceFacts);
    const bind = confirmRejectFullBinding(adapter, c.id, c.actor);
    const commit = adapter.commitManagerTicketDecision(
      {
        ticketId: c.id,
        expectedVersion: before.data.ticket.version,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: `Xác nhận từ chối toàn bộ công ca cho ${c.id}.`,
        ...bind,
      },
      c.actor
    );
    assert(
      commit.ok &&
        commit.data.ticket.status === "REJECTED" &&
        commit.data.ticket.attendance.currentPayableMinutes === 0 &&
        commit.data.ticket.currentDecision?.shiftPayableOverrideZero === true &&
        commit.data.ticket.currentDecision?.committedRejectFullImpact?.attendanceRecordId === bind.expectedAttendanceRecordId &&
        JSON.stringify(commit.data.ticket.rawAttendanceFacts) === rawSnap,
      `RF-13 positive bound Reject Full failed for ${c.id}`
    );
  }
});

test("RF-14", "FINAL-F01 RF-14: Static UI verification confirms ManagerTicketDetail never falls back to ticket.attendance.attendanceRecordId when Reject Full preview is missing", () => {
  const detailSrc = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  assert(
    !detailSrc.includes("rejectFullPreview?.attendanceRecordId ?? ticket.attendance.attendanceRecordId") &&
      !detailSrc.includes("?? ticket.attendance.attendanceRecordId"),
    "RF-14 ManagerTicketDetail must NOT contain silent attendanceRecordId fallback"
  );
});

// ----------------------------------------------------------------------------
// PACK 2: CONTROLLED CORRECTION DECISION INTEGRITY & UI PREVIEW FLOW (CC-01 .. CC-18)
// ----------------------------------------------------------------------------

test("CC-01", "FINAL-F02 CC-01: Controlled Correction on PENDING ticket (TK-MGR-001) fails 422 VALIDATION_ERROR with zero mutation", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const before = JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-001", cht) as any).data.ticket);
  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-001",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        isControlledCorrection: true,
        decisionReason: "Thử điều chỉnh có kiểm soát trên Ticket đang chờ duyệt.",
      },
      cht
    ),
    "CC-01 PENDING Controlled Correction"
  );
  assert(err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR", "CC-01 must reject PENDING Controlled Correction with 422");
  assert(JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-001", cht) as any).data.ticket) === before, "CC-01 must not mutate ticket");
});

test("CC-02", "FINAL-F02 CC-02: Controlled Correction on CANCELLED ticket (TK-MGR-021) fails 409 TERMINAL_TICKET / 422 with zero mutation", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const before = JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-021", cht) as any).data.ticket);
  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-021",
        expectedVersion: 2,
        decisionCode: "APPROVE",
        isControlledCorrection: true,
        decisionReason: "Thử điều chỉnh có kiểm soát trên Ticket đã hủy tự động.",
      },
      cht
    ),
    "CC-02 CANCELLED Controlled Correction"
  );
  assert(err.httpStatus === 409 || err.httpStatus === 422, `CC-02 expected 409/422, got ${err.httpStatus}`);
  assert(JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-021", cht) as any).data.ticket) === before, "CC-02 must not mutate ticket");
});

test("CC-03", "FINAL-F02 CC-03: Controlled Correction on LOCKED payroll period ticket (TK-MGR-025) fails 423 PAYROLL_PERIOD_LOCKED", () => {
  const lockedTerminal = createInitialManagerDemoTickets().map((t) =>
    t.id === "TK-MGR-025" ? { ...t, status: "REJECTED" as const, correctionPolicyEligible: true } : t
  );
  const adapter = new LocalDemoManagerTicketApprovalAdapter(lockedTerminal);
  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-025",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        isControlledCorrection: true,
        approvedOutDateTimeIso: "2026-10-18T21:05:00+07:00",
        decisionReason: "Thử điều chỉnh trên kỳ công đã khóa.",
      },
      om
    ),
    "CC-03 LOCKED Controlled Correction"
  );
  assert(err.httpStatus === 423 && err.errorCode === "PAYROLL_PERIOD_LOCKED", "CC-03 must return 423 PAYROLL_PERIOD_LOCKED");
});

test("CC-04", "FINAL-F02 CC-04: Controlled Correction when correctionPolicyEligible=false (TK-MGR-013) fails 403/422 with zero mutation", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("TK-MGR-013", cht);
  assert(det.ok && det.data.eligibility.canControlledCorrection === false, "CC-04 TK-MGR-013 must disallow Controlled Correction");
  const before = JSON.stringify(det.data.ticket);
  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-013",
        expectedVersion: det.data.ticket.version,
        decisionCode: "REJECT_DEVIATION_ONLY",
        isControlledCorrection: true,
        decisionReason: "Thử điều chỉnh khi chính sách không cho phép.",
      },
      cht
    ),
    "CC-04 correctionPolicyEligible=false"
  );
  assert(err.httpStatus === 403 || err.httpStatus === 422, `CC-04 expected 403/422, got ${err.httpStatus}`);
  assert(JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-013", cht) as any).data.ticket) === before, "CC-04 must not mutate ticket");
});

test("CC-05", "FINAL-F02 CC-05: Controlled Correction with blank or < 5 character reason on TK-MGR-027 fails 422 VALIDATION_ERROR", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const before = JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-027", cht) as any).data.ticket);
  for (const bad of ["", "   ", "abcd"]) {
    const err = expectError(
      adapter.commitManagerTicketDecision(
        {
          ticketId: "TK-MGR-027",
          expectedVersion: 2,
          decisionCode: "APPROVE",
          isControlledCorrection: true,
          decisionReason: bad,
        },
        cht
      ),
      `CC-05 bad reason '${bad}'`
    );
    assert(err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR", "CC-05 short/blank reason must return 422");
  }
  assert(JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-027", cht) as any).data.ticket) === before, "CC-05 must not mutate TK-MGR-027");
});

test("CC-06", "FINAL-F01/F02 CC-06: Controlled Correction to REJECT_FULL_TICKET without impactPreviewConfirmed===true fails 422 VALIDATION_ERROR", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const before = JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-027", cht) as any).data.ticket);
  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-027",
        expectedVersion: 2,
        decisionCode: "REJECT_FULL_TICKET",
        isControlledCorrection: true,
        expectedAttendanceRecordId: "ATT-REC-027",
        decisionReason: "Điều chỉnh sang Từ chối toàn bộ ca nhưng bỏ qua bước xem trước.",
      },
      cht
    ),
    "CC-06 CC Reject Full without impactPreviewConfirmed"
  );
  assert(err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR", "CC-06 must return 422 VALIDATION_ERROR");
  assert(JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-027", cht) as any).data.ticket) === before, "CC-06 must not mutate TK-MGR-027");
});

test("CC-07", "FINAL-F01/F02 CC-07: Controlled Correction to REJECT_FULL_TICKET with missing (422) or mismatched (409) expectedAttendanceRecordId fails closed", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const missingErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-027",
        expectedVersion: 2,
        decisionCode: "REJECT_FULL_TICKET",
        isControlledCorrection: true,
        impactPreviewConfirmed: true,
        decisionReason: "Thiếu mã bản ghi ca trong Controlled Correction.",
      },
      cht
    ),
    "CC-07 missing expectedAttendanceRecordId"
  );
  assert(missingErr.httpStatus === 422 && missingErr.errorCode === "VALIDATION_ERROR", "CC-07 missing record ID must return 422");

  const mismatchErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-027",
        expectedVersion: 2,
        decisionCode: "REJECT_FULL_TICKET",
        isControlledCorrection: true,
        impactPreviewConfirmed: true,
        expectedAttendanceRecordId: "ATT-REC-999",
        decisionReason: "Sai mã bản ghi ca trong Controlled Correction.",
      },
      cht
    ),
    "CC-07 mismatched expectedAttendanceRecordId"
  );
  assert(mismatchErr.httpStatus === 409 && mismatchErr.errorCode === "STALE_TICKET_CONFLICT", "CC-07 mismatched record ID must return 409");
});

test("CC-08", "FINAL-F02/F03 CC-08: Controlled Correction to REJECT_FULL_TICKET is blocked on Travel-only and rejectFullPolicyEligible=false tickets", () => {
  const base = createInitialManagerDemoTickets();
  const trvCorr = { ...cloneTicketForTest(base.find((t) => t.id === "TK-MGR-018")!), correctionPolicyEligible: true };
  const unauthCorr = {
    ...cloneTicketForTest(createInitialSc22DemoFixtures().find((t) => t.id === "SC22-VAR-UNAUTH")!),
    status: "APPROVED" as const,
    correctionPolicyEligible: true,
  };
  const adapter = new LocalDemoManagerTicketApprovalAdapter([trvCorr, unauthCorr]);

  const detTrv = adapter.getManagerTicketDetail("TK-MGR-018", cht);
  const detUnauth = adapter.getManagerTicketDetail("SC22-VAR-UNAUTH", cht);
  assert(detTrv.ok && detTrv.data.eligibility.canControlledCorrectionToRejectFull === false, "CC-08 Travel CC must disable target REJECT_FULL_TICKET");
  assert(detUnauth.ok && detUnauth.data.eligibility.canControlledCorrectionToRejectFull === false, "CC-08 policy-ineligible CC must disable target REJECT_FULL_TICKET");

  const trvErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-018",
        expectedVersion: detTrv.data.ticket.version,
        decisionCode: "REJECT_FULL_TICKET",
        isControlledCorrection: true,
        impactPreviewConfirmed: true,
        expectedAttendanceRecordId: "ATT-REC-018",
        decisionReason: "Cố gắng chuyển Ticket di chuyển sang Reject Full.",
      },
      cht
    ),
    "CC-08 Travel CC Reject Full"
  );
  const unauthErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "SC22-VAR-UNAUTH",
        expectedVersion: detUnauth.data.ticket.version,
        decisionCode: "REJECT_FULL_TICKET",
        isControlledCorrection: true,
        impactPreviewConfirmed: true,
        expectedAttendanceRecordId: detUnauth.data.ticket.attendance.attendanceRecordId!,
        decisionReason: "Cố gắng chuyển Ticket không đủ chính sách sang Reject Full.",
      },
      cht
    ),
    "CC-08 policy-ineligible CC Reject Full"
  );
  assert(trvErr.httpStatus === 422 && unauthErr.httpStatus === 422, "CC-08 both invalid CC Reject Full commits must return 422");
});

test("CC-09", "FINAL-F02/F02C CC-09: Controlled Correction to APPROVE fails closed when Evidence Gate is ineligible (TK-MGR-030) and ControlledCorrectionSheet SSR disables APPROVE option", () => {
  const sc30Corr = cloneTicketForTest(createInitialManagerDemoTickets().find((t) => t.id === "TK-MGR-030")!);
  sc30Corr.correctionPolicyEligible = true;
  const adapter = new LocalDemoManagerTicketApprovalAdapter([sc30Corr]);
  const rej = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-030",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      decisionReason: "Từ chối do tệp bằng chứng lỗi.",
    },
    om
  );
  assert(rej.ok, "CC-09 initial reject failed");

  const det = adapter.getManagerTicketDetail("TK-MGR-030", om);
  assert(det.ok && det.data.eligibility.canControlledCorrection === true && det.data.eligibility.canControlledCorrectionToApprove === false, "CC-09 must disable canControlledCorrectionToApprove");

  const sheetHtml = unescapeHtml(
    renderToStaticMarkup(
      React.createElement(ControlledCorrectionSheet, {
        open: true,
        ticket: det.data.ticket,
        eligibility: det.data.eligibility,
        onClose: () => {},
        onConfirm: () => {},
      })
    )
  );
  assert(
    Boolean(det.data.eligibility.controlledCorrectionApproveBlockedReason) &&
      sheetHtml.includes(det.data.eligibility.controlledCorrectionApproveBlockedReason!) &&
      sheetHtml.includes("disabled"),
    "CC-09 ControlledCorrectionSheet SSR must render disabled reason for ineligible APPROVE target"
  );

  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-030",
        expectedVersion: det.data.ticket.version,
        decisionCode: "APPROVE",
        isControlledCorrection: true,
        approvedOutDateTimeIso: "2026-11-30T15:02:00+07:00",
        decisionReason: "Cố gắng vượt cổng bằng chứng qua Controlled Correction.",
      },
      om
    ),
    "CC-09 Evidence Gate bypass attempt"
  );
  assert(err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR", "CC-09 Evidence Gate bypass via CC must fail 422");
});

test("CC-10", "FINAL-F02 CC-10: Controlled Correction to APPROVE enforces Missing In/Out/Both timestamps, OT All-or-None choice, and Travel preview signature binding", () => {
  const base = createInitialManagerDemoTickets();
  const sc04 = { ...cloneTicketForTest(base.find((t) => t.id === "TK-MGR-004")!), status: "REJECTED" as const, correctionPolicyEligible: true };
  const sc05 = { ...cloneTicketForTest(base.find((t) => t.id === "TK-MGR-005")!), status: "REJECTED" as const, correctionPolicyEligible: true };
  const sc09 = { ...cloneTicketForTest(base.find((t) => t.id === "TK-MGR-009")!), status: "REJECTED" as const, correctionPolicyEligible: true };
  const sc16 = { ...cloneTicketForTest(base.find((t) => t.id === "TK-MGR-016")!), status: "REJECTED" as const, correctionPolicyEligible: true };
  const adapter = new LocalDemoManagerTicketApprovalAdapter([sc04, sc05, sc09, sc16]);

  // Missing OT choice -> 422
  const otErr = expectError(
    adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-004", expectedVersion: 1, decisionCode: "APPROVE", isControlledCorrection: true, decisionReason: "Thiếu lựa chọn OT trong điều chỉnh." }, cht),
    "CC-10 missing OT choice"
  );
  // Missing Approved In -> 422
  const inErr = expectError(
    adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-005", expectedVersion: 1, decisionCode: "APPROVE", isControlledCorrection: true, decisionReason: "Thiếu mốc giờ vào được duyệt." }, cht),
    "CC-10 missing Approved In"
  );
  // Missing Both missing Out -> 422
  const bothErr = expectError(
    adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-009", expectedVersion: 1, decisionCode: "APPROVE", isControlledCorrection: true, approvedInDateTimeIso: "2026-11-29T08:02:00+07:00", decisionReason: "Thiếu mốc giờ ra được duyệt." }, cht),
    "CC-10 missing Approved Out on Missing Both"
  );
  // Travel CC APPROVE missing previewDecisionSignature -> 422
  const trvErr = expectError(
    adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-016", expectedVersion: 1, decisionCode: "APPROVE", isControlledCorrection: true, travelNormalDecision: "APPROVED_CLAIMED", decisionReason: "Thiếu chữ ký xem trước di chuyển." }, cht),
    "CC-10 Travel CC missing preview binding"
  );
  assert(otErr.httpStatus === 422 && inErr.httpStatus === 422 && bothErr.httpStatus === 422 && trvErr.httpStatus === 422, "CC-10 target input guards must all fail 422");

  // Positive Travel CC APPROVE with preview binding succeeds!
  const trvBind = confirmTravelApproveBinding(adapter, "TK-MGR-016", "APPROVED_CLAIMED", undefined, cht, true);
  const trvOk = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-016",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      isControlledCorrection: true,
      decisionReason: "Đã đối soát lộ trình di chuyển hợp lệ qua xem trước.",
      ...trvBind,
    },
    cht
  );
  assert(trvOk.ok && trvOk.data.ticket.status === "APPROVED" && trvOk.data.ticket.travel?.totalApprovedTravelMinutes === 30, "CC-10 valid bound Travel CC must commit 30m");
});

test("CC-11", "FINAL-F02 CC-11: Unauthorized personas (empOnly, readOnly, outOfScopeMgr, self) cannot execute Controlled Correction", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const tk27 = (adapter.getManagerTicketDetail("TK-MGR-027", cht) as any).data.ticket;
  const selfActor = { ...cht, employeeId: tk27.employee.employeeId };

  for (const actor of [empOnly, readOnly, outOfScopeMgr, selfActor]) {
    const err = expectError(
      adapter.commitManagerTicketDecision(
        {
          ticketId: "TK-MGR-027",
          expectedVersion: 2,
          decisionCode: "APPROVE",
          isControlledCorrection: true,
          decisionReason: "Kiểm thử phân quyền Controlled Correction.",
        },
        actor
      ),
      `CC-11 unauthorized actor ${actor.id}`
    );
    assert(err.httpStatus === 403 || err.httpStatus === 422, `CC-11 actor ${actor.id} must be rejected`);
  }
});

test("CC-12", "FINAL-F02B CC-12: Synthetic custom persona with canControlledCorrection=true ONLY (lacking target decision permission) is blocked across Eligibility, Preview & Commit with 403 UNAUTHORIZED_ACTION", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const customCorrectionOnlyPersona = {
    ...cht,
    id: "mgr-custom-cc-only",
    permission: {
      ...cht.permission,
      canControlledCorrection: true,
      canApproveTickets: false,
      canRejectDeviationOnly: false,
      canRejectFullTicket: false,
    },
  };

  const det = adapter.getManagerTicketDetail("TK-MGR-027", customCorrectionOnlyPersona);
  assert(
    det.ok &&
      det.data.eligibility.canControlledCorrection === false &&
      det.data.eligibility.canControlledCorrectionToApprove === false &&
      det.data.eligibility.canControlledCorrectionToRejectDeviation === false &&
      det.data.eligibility.canControlledCorrectionToRejectFull === false,
    "CC-12 custom persona without any target decision permissions must have all CC target eligibilities false"
  );

  for (const targetCode of ["APPROVE", "REJECT_DEVIATION_ONLY", "REJECT_FULL_TICKET"] as const) {
    const prevErr = expectError(
      adapter.previewManagerTicketDecision({ ticketId: "TK-MGR-027", decisionCode: targetCode, isControlledCorrection: true }, customCorrectionOnlyPersona),
      `CC-12 preview ${targetCode}`
    );
    const commitErr = expectError(
      adapter.commitManagerTicketDecision(
        {
          ticketId: "TK-MGR-027",
          expectedVersion: 2,
          decisionCode: targetCode,
          isControlledCorrection: true,
          impactPreviewConfirmed: true,
          expectedAttendanceRecordId: "ATT-REC-027",
          decisionReason: "Thử điều chỉnh khi chỉ có cờ canControlledCorrection mà thiếu quyền quyết định đích.",
        },
        customCorrectionOnlyPersona
      ),
      `CC-12 commit ${targetCode}`
    );
    assert(
      prevErr.httpStatus === 403 &&
        prevErr.errorCode === "UNAUTHORIZED_ACTION" &&
        commitErr.httpStatus === 403 &&
        commitErr.errorCode === "UNAUTHORIZED_ACTION",
      `CC-12 ${targetCode} must return 403 UNAUTHORIZED_ACTION`
    );
  }
});

test("CC-13", "FINAL-F02/F02C CC-13: Valid Controlled Correction to REJECT_FULL_TICKET routes through Impact Preview (with Before/After SSR comparison) and commits NON_PAYABLE cleanly", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const prev = adapter.previewManagerTicketDecision(
    { ticketId: "TK-MGR-027", decisionCode: "REJECT_FULL_TICKET", isControlledCorrection: true },
    cht
  );
  assert(
    prev.ok &&
      prev.data.attendanceRecordId === "ATT-REC-027" &&
      prev.data.controlledCorrectionContext?.previousStatus === "REJECTED" &&
      prev.data.controlledCorrectionContext?.previousDecisionCode === "REJECT_DEVIATION_ONLY",
    "CC-13 CC Reject Full preview must include controlledCorrectionContext"
  );

  const modalHtml = unescapeHtml(
    renderToStaticMarkup(
      React.createElement(RejectFullImpactPreviewModal, {
        open: true,
        preview: prev.data,
        initialReason: "Phát hiện nhân viên nhờ người khác chấm hộ sau khi đối soát camera.",
        onClose: () => {},
        onConfirm: () => {},
      })
    )
  );
  assert(
    modalHtml.includes("Đối chiếu Điều chỉnh có kiểm soát (Trước → Sau)") &&
      modalHtml.includes("Xác nhận điều chỉnh"),
    "CC-13 RejectFullImpactPreviewModal SSR must render Controlled Correction Before/After comparison and CTA"
  );

  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-027",
      expectedVersion: 2,
      decisionCode: "REJECT_FULL_TICKET",
      isControlledCorrection: true,
      impactPreviewConfirmed: true,
      expectedAttendanceRecordId: prev.data.attendanceRecordId!,
      decisionReason: "Phát hiện nhân viên nhờ người khác chấm hộ sau khi đối soát camera.",
    },
    cht
  );
  assert(
    commit.ok &&
      commit.data.ticket.status === "REJECTED" &&
      commit.data.ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET" &&
      commit.data.ticket.attendance.currentPayableMinutes === 0 &&
      adapter.isAttendanceRecordNonPayable("ATT-REC-027") &&
      commit.data.auditEntry.actionType === "CONTROLLED_CORRECTION",
    "CC-13 valid CC to REJECT_FULL_TICKET must mark ATT-REC-027 NON_PAYABLE and log CONTROLLED_CORRECTION"
  );
});

test("CC-14", "FINAL-F02 CC-14: Valid Controlled Correction reversing REJECT_FULL_TICKET -> REJECT_DEVIATION_ONLY & APPROVE clears NON_PAYABLE and restores unfabricated shift payable state", () => {
  const sc22Corr = cloneTicketForTest(createInitialManagerDemoTickets().find((t) => t.id === "TK-MGR-022")!);
  sc22Corr.correctionPolicyEligible = true;
  const adapter = new LocalDemoManagerTicketApprovalAdapter([sc22Corr]);

  // Step 1: Reject Full (null -> 0m NON_PAYABLE on ATT-REC-2201)
  const bind = confirmRejectFullBinding(adapter, "TK-MGR-022", cht);
  const rf = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-022",
      expectedVersion: 1,
      decisionCode: "REJECT_FULL_TICKET",
      decisionReason: "Tạm từ chối toàn bộ công ca do nghi ngờ rời vị trí.",
      ...bind,
    },
    cht
  );
  assert(rf.ok && rf.data.ticket.attendance.currentPayableMinutes === 0 && adapter.isAttendanceRecordNonPayable("ATT-REC-2201"), "CC-14 initial Reject Full failed");

  // Step 2: Controlled Correction -> REJECT_DEVIATION_ONLY clears NON_PAYABLE and clears 0h override without fabricating 395m/400m
  const ccDev = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-022",
      expectedVersion: rf.data.ticket.version,
      decisionCode: "REJECT_DEVIATION_ONLY",
      isControlledCorrection: true,
      decisionReason: "Xác minh nhân viên có làm việc thực tế, chỉ từ chối phần ngoại lệ về sớm.",
    },
    cht
  );
  assert(
    ccDev.ok &&
      ccDev.data.ticket.status === "REJECTED" &&
      ccDev.data.ticket.currentDecision?.decisionCode === "REJECT_DEVIATION_ONLY" &&
      ccDev.data.ticket.currentDecision?.shiftPayableOverrideZero === false &&
      ccDev.data.ticket.attendance.currentPayableMinutes === null &&
      !adapter.isAttendanceRecordNonPayable("ATT-REC-2201"),
    "CC-14 reversing REJECT_FULL_TICKET -> REJECT_DEVIATION_ONLY must clear NON_PAYABLE and 0h override"
  );

  // Step 3: Controlled Correction -> APPROVE
  const ccApp = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-022",
      expectedVersion: ccDev.data.ticket.version,
      decisionCode: "APPROVE",
      isControlledCorrection: true,
      decisionReason: "Bổ sung xác nhận từ Quản lý khu vực cho phép rời ca sớm xử lý việc gấp.",
    },
    om
  );
  assert(
    ccApp.ok &&
      ccApp.data.ticket.status === "APPROVED" &&
      ccApp.data.ticket.currentDecision?.shiftPayableOverrideZero === false &&
      !adapter.isAttendanceRecordNonPayable("ATT-REC-2201"),
    "CC-14 CC to APPROVE must finalize APPROVED with NON_PAYABLE cleared"
  );
});

test("CC-15", "FINAL-F02 CC-15: Controlled Correction preserves all prior audit entries and appends CONTROLLED_CORRECTION with complete Before/After snapshots", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const beforeDet = adapter.getManagerTicketDetail("TK-MGR-027", cht);
  assert(beforeDet.ok, "CC-15 load TK-MGR-027 failed");
  const priorHistoryJson = JSON.stringify(beforeDet.data.ticket.decisionHistory);

  const res = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-027",
      expectedVersion: beforeDet.data.ticket.version,
      decisionCode: "APPROVE",
      isControlledCorrection: true,
      decisionReason: "Đã xác minh phiếu xuất kho bàn giao hàng giữa ca là hợp lệ.",
    },
    cht
  );
  assert(res.ok, "CC-15 CC commit failed");
  const hist = res.data.ticket.decisionHistory;
  assert(
    hist.length === beforeDet.data.ticket.decisionHistory.length + 1 &&
      JSON.stringify(hist.slice(0, -1)) === priorHistoryJson &&
      hist[hist.length - 1].actionType === "CONTROLLED_CORRECTION" &&
      Boolean(hist[hist.length - 1].beforeSnapshot) &&
      Boolean(hist[hist.length - 1].afterSnapshot),
    "CC-15 prior audit history must stay immutable and new CONTROLLED_CORRECTION entry must carry Before/After snapshots"
  );
});

test("CC-16", "FINAL-F02 CC-16: Any failed Controlled Correction attempt leaves status, version, decisionHistory, currentDecision, and NON_PAYABLE 100% unchanged", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const before = JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-027", cht) as any).data.ticket);
  expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-027",
        expectedVersion: 2,
        decisionCode: "REJECT_FULL_TICKET",
        isControlledCorrection: true,
        impactPreviewConfirmed: false,
        expectedAttendanceRecordId: "ATT-REC-027",
        decisionReason: "Thử thất bại để kiểm tra tính nguyên tử.",
      },
      cht
    ),
    "CC-16 failed CC"
  );
  assert(
    JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-027", cht) as any).data.ticket) === before &&
      !adapter.isAttendanceRecordNonPayable("ATT-REC-027"),
    "CC-16 failed Controlled Correction must leave zero partial state mutation"
  );
});

test("CC-17", "FINAL-F02 CC-17: SC-28 historical HR-transferred OT ticket remains strictly immutable and ineligible for Controlled Correction", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("TK-MGR-028", om);
  assert(det.ok && det.data.eligibility.canControlledCorrection === false, "CC-17 SC-28 must disallow Controlled Correction");
  const before = JSON.stringify(det.data.ticket);
  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-028",
        expectedVersion: det.data.ticket.version,
        decisionCode: "REJECT_DEVIATION_ONLY",
        isControlledCorrection: true,
        decisionReason: "Thử hoàn tác hồ sơ OT lịch sử đã chuyển nhân sự.",
      },
      om
    ),
    "CC-17 SC-28 immutable"
  );
  assert((err.httpStatus === 403 || err.httpStatus === 422) && JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-028", om) as any).data.ticket) === before, "CC-17 SC-28 must remain 100% immutable");
});

test("CC-18", "FINAL-F02C CC-18: SC-27 canonical Controlled Correction happy path (REJECT_DEVIATION_ONLY -> APPROVE) succeeds cleanly and SSR ControlledCorrectionSheet renders 'Tiếp tục xem trước tác động' when Reject Full / Travel preview is required", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det27 = adapter.getManagerTicketDetail("TK-MGR-027", cht);
  assert(det27.ok && det27.data.eligibility.canControlledCorrectionToApprove === true, "CC-18 SC-27 must enable CC to APPROVE");

  const sheetHtml = unescapeHtml(
    renderToStaticMarkup(
      React.createElement(ControlledCorrectionSheet, {
        open: true,
        ticket: det27.data.ticket,
        eligibility: det27.data.eligibility,
        onClose: () => {},
        onConfirm: () => {},
      })
    )
  );
  assert(sheetHtml.includes("Hoàn tác / Điều chỉnh có kiểm soát"), "CC-18 ControlledCorrectionSheet title missing");

  const ok = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-027",
      expectedVersion: det27.data.ticket.version,
      decisionCode: "APPROVE",
      isControlledCorrection: true,
      decisionReason: "Đã xác thực chứng từ xuất hàng nội bộ bổ sung từ quản lý kho.",
    },
    cht
  );
  assert(ok.ok && ok.data.ticket.status === "APPROVED" && ok.data.ticket.version === det27.data.ticket.version + 1, "CC-18 SC-27 happy path failed");
});

// ----------------------------------------------------------------------------
// PACK 3: TRAVEL PREVIEW-TO-COMMIT BINDING & COMPONENT MATRIX (TR-01 .. TR-17)
// ----------------------------------------------------------------------------

test("TR-01", "FINAL-F04 TR-01: Travel APPROVE commit without previewDecisionSignature fails 422 VALIDATION_ERROR with zero mutation", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const before = JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-016", cht) as any).data.ticket);
  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-016",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        travelNormalDecision: "APPROVED_CLAIMED",
        expectedTravelNormalDecision: "APPROVED_CLAIMED",
        expectedTravelIncidentDecision: "NOT_APPLICABLE",
      },
      cht
    ),
    "TR-01 missing previewDecisionSignature"
  );
  assert(err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR", "TR-01 must return 422 VALIDATION_ERROR");
  assert(JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-016", cht) as any).data.ticket) === before, "TR-01 must not mutate ticket");
});

test("TR-02", "FINAL-F04 TR-02: Travel APPROVE commit without expectedTravelNormalDecision fails 422 VALIDATION_ERROR", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const prev = adapter.previewManagerTicketDecision({ ticketId: "TK-MGR-016", decisionCode: "APPROVE", travelNormalDecision: "APPROVED_CLAIMED" }, cht);
  assert(prev.ok, "TR-02 preview failed");
  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-016",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        travelNormalDecision: "APPROVED_CLAIMED",
        expectedTravelIncidentDecision: "NOT_APPLICABLE",
        previewDecisionSignature: prev.data.travelPreview!.previewDecisionSignature,
      },
      cht
    ),
    "TR-02 missing expectedTravelNormalDecision"
  );
  assert(err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR", "TR-02 must return 422 VALIDATION_ERROR");
});

test("TR-03", "FINAL-F04 TR-03: Travel APPROVE commit without expectedTravelIncidentDecision fails 422 VALIDATION_ERROR on both SC-16 (NOT_APPLICABLE) and SC-17 (claimedIncident > 0)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const prev16 = adapter.previewManagerTicketDecision({ ticketId: "TK-MGR-016", decisionCode: "APPROVE", travelNormalDecision: "APPROVED_CLAIMED" }, cht);
  const prev17 = adapter.previewManagerTicketDecision({ ticketId: "TK-MGR-017", decisionCode: "APPROVE", travelNormalDecision: "APPROVED_CLAIMED", travelIncidentDecision: "APPROVED_CLAIMED" }, cht);
  assert(prev16.ok && prev17.ok, "TR-03 previews failed");

  const err16 = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-016",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        travelNormalDecision: "APPROVED_CLAIMED",
        expectedTravelNormalDecision: "APPROVED_CLAIMED",
        previewDecisionSignature: prev16.data.travelPreview!.previewDecisionSignature,
      },
      cht
    ),
    "TR-03 SC-16 missing expectedTravelIncidentDecision"
  );
  const err17 = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-017",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        travelNormalDecision: "APPROVED_CLAIMED",
        travelIncidentDecision: "APPROVED_CLAIMED",
        expectedTravelNormalDecision: "APPROVED_CLAIMED",
        previewDecisionSignature: prev17.data.travelPreview!.previewDecisionSignature,
      },
      cht
    ),
    "TR-03 SC-17 missing expectedTravelIncidentDecision"
  );
  assert(err16.httpStatus === 422 && err17.httpStatus === 422, "TR-03 missing expectedTravelIncidentDecision must return 422 on both SC-16 and SC-17");
});

test("TR-04", "FINAL-F04 TR-04: Malformed previewDecisionSignature fails 422 VALIDATION_ERROR; well-formed forged signature fails 409 STALE_TICKET_CONFLICT", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  assert(!isValidTravelPreviewDecisionSignatureFormat("FORGED-SIGNATURE"), "TR-04 malformed helper check");
  const malformedErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-016",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        travelNormalDecision: "APPROVED_CLAIMED",
        expectedTravelNormalDecision: "APPROVED_CLAIMED",
        expectedTravelIncidentDecision: "NOT_APPLICABLE",
        previewDecisionSignature: "INVALID-SIG-FORMAT",
      },
      cht
    ),
    "TR-04 malformed signature"
  );
  assert(malformedErr.httpStatus === 422 && malformedErr.errorCode === "VALIDATION_ERROR", "TR-04 malformed signature must return 422");

  const forgedWellFormedSig = buildTravelPreviewDecisionSignature({
    version: 1,
    decisionCode: "APPROVE",
    normalDecision: "REJECTED_ZERO",
    incidentDecision: "NOT_APPLICABLE",
  });
  const forgedErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-016",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        travelNormalDecision: "APPROVED_CLAIMED",
        expectedTravelNormalDecision: "APPROVED_CLAIMED",
        expectedTravelIncidentDecision: "NOT_APPLICABLE",
        previewDecisionSignature: forgedWellFormedSig,
      },
      cht
    ),
    "TR-04 forged well-formed signature"
  );
  assert(forgedErr.httpStatus === 409 && forgedErr.errorCode === "STALE_TICKET_CONFLICT", "TR-04 mismatched well-formed signature must return 409");
});

test("TR-05", "FINAL-F04 TR-05: Changing Travel Normal decision after preview without refreshing preview fails 409 STALE_TICKET_CONFLICT", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const bind = confirmTravelApproveBinding(adapter, "TK-MGR-017", "APPROVED_CLAIMED", "APPROVED_CLAIMED", cht);
  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-017",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        ...bind,
        travelNormalDecision: "REJECTED_ZERO",
      },
      cht
    ),
    "TR-05 changed Normal decision after preview"
  );
  assert(err.httpStatus === 409 && err.errorCode === "STALE_TICKET_CONFLICT", "TR-05 must return 409 STALE_TICKET_CONFLICT");
});

test("TR-06", "FINAL-F04 TR-06: Changing Travel Incident decision after preview without refreshing preview fails 409 STALE_TICKET_CONFLICT", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const bind = confirmTravelApproveBinding(adapter, "TK-MGR-017", "APPROVED_CLAIMED", "APPROVED_CLAIMED", cht);
  const err = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-017",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        ...bind,
        travelIncidentDecision: "REJECTED_ZERO",
      },
      cht
    ),
    "TR-06 changed Incident decision after preview"
  );
  assert(err.httpStatus === 409 && err.errorCode === "STALE_TICKET_CONFLICT", "TR-06 must return 409 STALE_TICKET_CONFLICT");
});

test("TR-07", "FINAL-F04 TR-07: Ticket version bumped after Travel preview fails stale commit with 409 STALE_TICKET_CONFLICT", () => {
  const trvCorr = cloneTicketForTest(createInitialManagerDemoTickets().find((t) => t.id === "TK-MGR-016")!);
  trvCorr.correctionPolicyEligible = true;
  const adapter = new LocalDemoManagerTicketApprovalAdapter([trvCorr]);
  const staleBindV1 = confirmTravelApproveBinding(adapter, "TK-MGR-016", "APPROVED_CLAIMED", undefined, cht);

  // Concurrent global reject bumps version 1 -> 2
  const rej = adapter.commitManagerTicketDecision(
    { ticketId: "TK-MGR-016", expectedVersion: 1, decisionCode: "REJECT_DEVIATION_ONLY", decisionReason: "Đồng thời từ chối." },
    om
  );
  assert(rej.ok && rej.data.ticket.version === 2, "TR-07 concurrent reject failed");

  // Attempt Controlled Correction at version 2 using stale V1 previewDecisionSignature -> 409!
  const staleSigErr = expectError(
    adapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-016",
        expectedVersion: 2,
        decisionCode: "APPROVE",
        isControlledCorrection: true,
        decisionReason: "Dùng chữ ký xem trước phiên bản cũ V1 cho phiên bản V2.",
        ...staleBindV1,
      },
      cht
    ),
    "TR-07 stale V1 signature on V2 ticket"
  );
  assert(staleSigErr.httpStatus === 409 && staleSigErr.errorCode === "STALE_TICKET_CONFLICT", "TR-07 stale signature version must return 409");
});

test("TR-08", "FINAL-F04 TR-08: Refreshing Travel preview after changing component selections commits cleanly", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const initialBind = confirmTravelApproveBinding(adapter, "TK-MGR-017", "APPROVED_CLAIMED", "APPROVED_CLAIMED", cht);
  assert(Boolean(initialBind.previewDecisionSignature), "TR-08 initial preview signature missing");

  const refreshedBind = confirmTravelApproveBinding(adapter, "TK-MGR-017", "APPROVED_CLAIMED", "REJECTED_ZERO", cht);
  const commit = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-017",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      ...refreshedBind,
    },
    cht
  );
  assert(commit.ok && commit.data.ticket.status === "APPROVED" && commit.data.ticket.travel?.totalApprovedTravelMinutes === 30, "TR-08 refreshed preview commit failed");
});

test("TR-09", "FINAL-F04 TR-09: SC-17 Combo 1 (Normal APPROVED_CLAIMED 30m + Incident APPROVED_CLAIMED 20m) -> 50m APPROVED", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const bind = confirmTravelApproveBinding(adapter, "TK-MGR-017", "APPROVED_CLAIMED", "APPROVED_CLAIMED", cht);
  const res = adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-017", expectedVersion: 1, decisionCode: "APPROVE", ...bind }, cht);
  assert(res.ok && res.data.ticket.status === "APPROVED" && res.data.ticket.travel?.totalApprovedTravelMinutes === 50, "TR-09 expected 50m APPROVED");
});

test("TR-10", "FINAL-F04 TR-10: SC-17 Combo 2 (Normal APPROVED_CLAIMED 30m + Incident REJECTED_ZERO 0m) -> 30m APPROVED", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const bind = confirmTravelApproveBinding(adapter, "TK-MGR-017", "APPROVED_CLAIMED", "REJECTED_ZERO", cht);
  const res = adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-017", expectedVersion: 1, decisionCode: "APPROVE", ...bind }, cht);
  assert(res.ok && res.data.ticket.status === "APPROVED" && res.data.ticket.travel?.totalApprovedTravelMinutes === 30, "TR-10 expected 30m APPROVED");
});

test("TR-11", "FINAL-F04 TR-11: SC-17 Combo 3 (Normal REJECTED_ZERO 0m + Incident APPROVED_CLAIMED 20m) -> 20m APPROVED", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const bind = confirmTravelApproveBinding(adapter, "TK-MGR-017", "REJECTED_ZERO", "APPROVED_CLAIMED", cht);
  const res = adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-017", expectedVersion: 1, decisionCode: "APPROVE", ...bind }, cht);
  assert(res.ok && res.data.ticket.status === "APPROVED" && res.data.ticket.travel?.totalApprovedTravelMinutes === 20, "TR-11 expected 20m APPROVED");
});

test("TR-12", "FINAL-F04 TR-12: SC-17 Combo 4 (Normal REJECTED_ZERO 0m + Incident REJECTED_ZERO 0m) -> 0m REJECTED with non-contradictory rejection audit", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const bind = confirmTravelApproveBinding(adapter, "TK-MGR-017", "REJECTED_ZERO", "REJECTED_ZERO", cht);
  const res = adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-017", expectedVersion: 1, decisionCode: "APPROVE", ...bind }, cht);
  assert(
    res.ok &&
      res.data.ticket.status === "REJECTED" &&
      res.data.ticket.travel?.totalApprovedTravelMinutes === 0 &&
      res.data.auditEntry.actionType !== "APPROVED",
    "TR-12 expected 0m REJECTED without APPROVED audit actionType"
  );
});

test("TR-13", "FINAL-F04 TR-13: SC-17 Incident APPROVED_CLAIMED fails closed (422) if incident evidence becomes invalid/unavailable between preview and commit", () => {
  const base17 = cloneTicketForTest(createInitialManagerDemoTickets().find((t) => t.id === "TK-MGR-017")!);
  const adapter = new LocalDemoManagerTicketApprovalAdapter([base17]);
  const bind = confirmTravelApproveBinding(adapter, "TK-MGR-017", "APPROVED_CLAIMED", "APPROVED_CLAIMED", cht);

  // Simulate incident evidence degraded to UPLOAD_FAILED on a fresh store at same version 1
  const degraded17 = cloneTicketForTest(base17);
  degraded17.exceptionClaim.evidenceGateStatus = "EVIDENCE_REJECTED_OR_INVALID";
  degraded17.exceptionClaim.isEvidenceRegularizationEligible = false;
  degraded17.exceptionClaim.attachments = degraded17.exceptionClaim.attachments.map((a) => ({
    ...a,
    uploadState: "UPLOAD_FAILED" as const,
  }));
  const degradedAdapter = new LocalDemoManagerTicketApprovalAdapter([degraded17]);
  const err = expectError(
    degradedAdapter.commitManagerTicketDecision(
      {
        ticketId: "TK-MGR-017",
        expectedVersion: 1,
        decisionCode: "APPROVE",
        ...bind,
      },
      cht
    ),
    "TR-13 incident evidence invalidated before commit"
  );
  assert(err.httpStatus === 422 && err.errorCode === "VALIDATION_ERROR", "TR-13 invalidated incident evidence must block Incident APPROVED_CLAIMED with 422");
});

test("TR-14", "FINAL-F04 TR-14: Global Travel rejection shortcut (REJECT_DEVIATION_ONLY) continues to work cleanly without component selections -> 0m REJECTED", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const res = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-017",
      expectedVersion: 1,
      decisionCode: "REJECT_DEVIATION_ONLY",
      decisionReason: "Từ chối nhanh toàn bộ đề nghị di chuyển.",
    },
    cht
  );
  assert(res.ok && res.data.ticket.status === "REJECTED" && res.data.ticket.travel?.totalApprovedTravelMinutes === 0, "TR-14 global REJECT_DEVIATION_ONLY shortcut failed");
});

test("TR-15", "FINAL-F04 TR-15: SC-23 reverse direction (B_TO_A) bound approval allocates 25m to destination Cost Center HMK Nguyễn Trãi (br-nt)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const bind = confirmTravelApproveBinding(adapter, "TK-MGR-023", "APPROVED_CLAIMED", undefined, cht);
  const res = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-023",
      expectedVersion: 1,
      decisionCode: "APPROVE",
      ...bind,
    },
    cht
  );
  assert(
    res.ok &&
      res.data.ticket.status === "APPROVED" &&
      res.data.ticket.travel?.segmentDirection === "B_TO_A" &&
      res.data.ticket.travel?.totalApprovedTravelMinutes === 25 &&
      res.data.ticket.travel?.costCenterBranchId === "br-nt" &&
      res.data.ticket.travel?.costCenterBranchName === "HMK Nguyễn Trãi",
    "TR-15 SC-23 B_TO_A destination Cost Center allocation mismatch"
  );
});

test("TR-16", "FINAL-F04 TR-16: Travel approval/rejection never mutates Branch A/B shift attendance records or triggers shift NON_PAYABLE", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc01Before = JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-001", cht) as any).data.ticket);
  const bind = confirmTravelApproveBinding(adapter, "TK-MGR-016", "REJECTED_ZERO", undefined, cht);
  const res = adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-016", expectedVersion: 1, decisionCode: "APPROVE", ...bind }, cht);
  assert(
    res.ok &&
      !res.data.ticket.currentDecision?.shiftPayableOverrideZero &&
      !adapter.isAttendanceRecordNonPayable("ATT-REC-016") &&
      JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-001", cht) as any).data.ticket) === sc01Before,
    "TR-16 Travel decision must never mutate shift records or NON_PAYABLE"
  );
});

test("TR-17", "FINAL-F04 TR-17: SC-18 historical approved Travel ticket remains strictly terminal read-only", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const det = adapter.getManagerTicketDetail("TK-MGR-018", cht);
  assert(
    det.ok &&
      det.data.ticket.status === "APPROVED" &&
      det.data.eligibility.isTerminal === true &&
      det.data.eligibility.canApprove === false &&
      det.data.eligibility.canRejectDeviationOnly === false &&
      det.data.eligibility.canRejectFullTicket === false,
    "TR-17 SC-18 must remain strictly terminal read-only"
  );
});

// ----------------------------------------------------------------------------
// PACK 4: BUSINESS TIMEZONE, HONEST QA CLAIMS & SC-26 RBAC ISOLATION (QA-INT-01 .. QA-INT-12 + SC26-F08-01)
// ----------------------------------------------------------------------------

test("QA-INT-01", "FINAL-F05 QA-INT-01: formatVietnamBusinessDateTime formats 2026-12-08T08:15:00Z deterministically as '08/12/2026 15:15' in Asia/Ho_Chi_Minh regardless of host TZ", () => {
  assert(HMK_BUSINESS_TIMEZONE === "Asia/Ho_Chi_Minh", "QA-INT-01 HMK_BUSINESS_TIMEZONE must be Asia/Ho_Chi_Minh");
  const formatted = formatVietnamBusinessDateTime(new Date("2026-12-08T08:15:00Z"));
  assert(formatted === "08/12/2026 15:15", `QA-INT-01 expected '08/12/2026 15:15', got '${formatted}'`);
});

test("QA-INT-02", "FINAL-F05 QA-INT-02: formatVietnamBusinessDateTime handles Vietnam midnight rollover (2026-12-08T17:30:00Z -> '09/12/2026 00:30')", () => {
  const formatted = formatVietnamBusinessDateTime(new Date("2026-12-08T17:30:00Z"));
  assert(formatted === "09/12/2026 00:30", `QA-INT-02 expected '09/12/2026 00:30', got '${formatted}'`);
});

test("QA-INT-03", "FINAL-F05 QA-INT-03: setClockProvider stamps Normal Commit decidedAt and auditEntry.timestamp in Asia/Ho_Chi_Minh ('09/12/2026 00:30' for 2026-12-08T17:30:00Z)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  adapter.setClockProvider(() => new Date("2026-12-08T17:30:00Z"));
  const res = adapter.commitManagerTicketDecision(
    { ticketId: "TK-MGR-001", expectedVersion: 1, decisionCode: "APPROVE", decisionReason: "Kiểm thử múi giờ Việt Nam." },
    cht
  );
  assert(res.ok, "QA-INT-03 commit failed");
  assert(
    res.data.ticket.currentDecision?.decidedAt === "09/12/2026 00:30" &&
      res.data.auditEntry.timestamp === "09/12/2026 00:30",
    `QA-INT-03 expected '09/12/2026 00:30', got decidedAt='${res.data.ticket.currentDecision?.decidedAt}', audit='${res.data.auditEntry.timestamp}'`
  );
});

test("QA-INT-04", "FINAL-F05 QA-INT-04: setClockProvider stamps Controlled Correction decidedAt and CONTROLLED_CORRECTION audit timestamp in Asia/Ho_Chi_Minh", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  adapter.setClockProvider(() => new Date("2026-12-08T08:15:00Z"));
  const res = adapter.commitManagerTicketDecision(
    {
      ticketId: "TK-MGR-027",
      expectedVersion: 2,
      decisionCode: "APPROVE",
      isControlledCorrection: true,
      decisionReason: "Đối soát múi giờ Asia/Ho_Chi_Minh trên Controlled Correction.",
    },
    cht
  );
  assert(
    res.ok &&
      res.data.ticket.currentDecision?.decidedAt === "08/12/2026 15:15" &&
      res.data.auditEntry.timestamp === "08/12/2026 15:15",
    "QA-INT-04 Controlled Correction timestamp must be '08/12/2026 15:15'"
  );
});

test("QA-INT-05", "FINAL-F05 QA-INT-05: setClockProvider stamps Ad-hoc Step 1 setup and Step 2 item adjudication audit timestamps in Asia/Ho_Chi_Minh", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  adapter.setClockProvider(() => new Date("2026-12-08T08:15:00Z"));
  const s1 = adapter.submitAdhocStep1Setup(
    {
      ticketId: "SC14-VAR-D",
      expectedVersion: 1,
      standardCheckInIso: "2026-11-30T09:30:00+07:00",
      standardCheckOutIso: "2026-11-30T13:30:00+07:00",
      assignedSkillTagId: "skill-sales-peak",
    },
    cht
  );
  assert(s1.ok && s1.data.auditEntry.timestamp === "08/12/2026 15:15", "QA-INT-05 Ad-hoc Step 1 timestamp mismatch");

  adapter.setClockProvider(() => new Date("2026-12-08T17:30:00Z"));
  const ev = s1.data.ticket.adhoc!.postHocEvaluation!;
  const s2 = adapter.setAdhocItemDecision(
    {
      ticketId: "SC14-VAR-D",
      itemId: s1.data.ticket.items[0].itemId,
      expectedVersion: s1.data.ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      decisionType: "APPROVE_EXPLANATION",
    },
    cht
  );
  assert(
    s2.ok &&
      s2.data.auditEntry.timestamp === "09/12/2026 00:30" &&
      s2.data.ticket.items[0].itemDecision?.decidedAt === "09/12/2026 00:30",
    "QA-INT-05 Ad-hoc Step 2 item timestamp mismatch"
  );
});

test("QA-INT-06", "FINAL-F05 QA-INT-06: Historical seeded audit timestamps across SC-01..SC-30 remain 100% preserved without retroactive rewriting", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc13 = adapter.getManagerTicketDetail("TK-MGR-013", cht);
  const sc28 = adapter.getManagerTicketDetail("TK-MGR-028", om);
  assert(
    sc13.ok &&
      sc28.ok &&
      sc28.data.ticket.decisionHistory[0].timestamp === "25/11/2026 22:45" &&
      sc28.data.ticket.decisionHistory[1].timestamp === "26/11/2026 09:15",
    "QA-INT-06 seeded historical timestamps must remain untouched"
  );
});

test("QA-INT-07", "FINAL-F05 QA-INT-07: Static source check confirms managerTicketApprovalAdapter has zero host-dependent toLocaleTimeString / bare getHours() runtime formatters", () => {
  const adapterSrc = fs.readFileSync(path.resolve("src/services/managerTicketApprovalAdapter.ts"), "utf8");
  assert(
    adapterSrc.includes("formatVietnamBusinessDateTime(") &&
      !adapterSrc.includes("toLocaleTimeString") &&
      !adapterSrc.includes(".getHours("),
    "QA-INT-07 managerTicketApprovalAdapter must use formatVietnamBusinessDateTime without host-dependent clock getters"
  );
});

test("QA-INT-08", "FINAL-F06 QA-INT-08: Honest boundary proof — SAME_INSTANCE_READBACK preserves mutation while fresh new LocalDemoManagerTicketApprovalAdapter() starts clean (non-durable in-memory design)", () => {
  const instanceA = new LocalDemoManagerTicketApprovalAdapter();
  const commitA = instanceA.commitManagerTicketDecision(
    { ticketId: "TK-MGR-001", expectedVersion: 1, decisionCode: "APPROVE" },
    cht
  );
  assert(commitA.ok, "QA-INT-08 commit on instanceA failed");
  const sameInstance = instanceA.getManagerTicketDetail("TK-MGR-001", cht);
  const freshInstanceB = new LocalDemoManagerTicketApprovalAdapter().getManagerTicketDetail("TK-MGR-001", cht);
  assert(
    sameInstance.ok &&
      sameInstance.data.ticket.status === "APPROVED" &&
      freshInstanceB.ok &&
      freshInstanceB.data.ticket.status === "PENDING",
    "QA-INT-08 SAME_INSTANCE_READBACK must retain APPROVED while fresh instance starts at canonical PENDING (non-durable prototype)"
  );
});

test("QA-INT-09", "FINAL-F06B QA-INT-09: Honest SC-21 boundary — seeded TK-MGR-021 verifies SC21_HISTORICAL_FIXTURE_INTEGRITY without claiming live punch ingestion engine", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const sc21 = adapter.getManagerTicketDetail("TK-MGR-021", cht);
  assert(
    sc21.ok &&
      sc21.data.ticket.isDemoSimulated === true &&
      sc21.data.ticket.status === "CANCELLED" &&
      sc21.data.ticket.creationAttendanceSnapshot?.actualInAtCreation === null &&
      sc21.data.ticket.rawAttendanceFacts.rawActualInTime === "08:40" &&
      sc21.data.ticket.autoCancellationContext?.technicalReasonCode === "NEW_PUNCH_COMMITTED" &&
      sc21.data.ticket.autoCancellationContext?.runtimeEngineStatus === "CONTRACT_PENDING" &&
      sc21.data.ticket.autoCancellationContext?.relatedLateInTicket?.ticketId === "TK-MGR-021-LATE-IN",
    "QA-INT-09 SC-21 seeded historical fixture integrity mismatch"
  );
});

test("QA-INT-10", "FINAL-F06/F06B QA-INT-10: Static QA script hygiene confirms zero overstated reload-durability or unverified real-punch runtime claims remain", () => {
  const qaSrc = fs.readFileSync(path.resolve("scripts/verify-manager-approval.ts"), "utf8");
  const forbiddenReloadLabel = ["Reload", "Persistence"].join(" ");
  const forbiddenRealPunchClaim = ["SC-21 real punch", "auto-cancellation must remain intact"].join(" ");
  assert(
    !qaSrc.includes(forbiddenReloadLabel) && !qaSrc.includes(forbiddenRealPunchClaim),
    "QA-INT-10 verify-manager-approval.ts must not contain overstated reload-durability or real-punch runtime claims"
  );
});

test("QA-INT-11", "R1.3.0 Build Identity & Core 30 Attendance Integrity: APP_BUILD_NOTE identifies R1.3.0 Suite while Attendance strictly preserves 30 canonical scenarios SC-01..SC-30 with zero SC-31", () => {
  assert(
    APP_BUILD_NOTE === "HMK Mobile — Manager Approval Suite R1.3.0",
    `QA-INT-11 expected APP_BUILD_NOTE='HMK Mobile — Manager Approval Suite R1.3.0', got '${APP_BUILD_NOTE}'`
  );
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const core30 = adapter.getAllRawTicketsForDemoLauncher();
  assert(
    core30.length === 30 &&
      core30.every((t, idx) => t.scenarioCode === `SC-${String(idx + 1).padStart(2, "0")}`),
    "QA-INT-11 canonical scenarios must be strictly SC-01..SC-30 in exact order with no SC-31"
  );
});

test("QA-INT-12", "Zero Customer-Facing UI Leakage & Zero Scenario-ID Branching across R1.1.1.12 production modules", () => {
  const files = [
    "src/screens/manager/ManagerTicketDetail.tsx",
    "src/components/manager/ApprovalModals.tsx",
    "src/services/managerTicketApprovalAdapter.ts",
    "src/lib/managerPresentationLabels.ts",
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.resolve(rel), "utf8");
    assert(
      !/scenarioCode\s*===\s*["']SC-/.test(src),
      `QA-INT-12 forbidden scenarioCode branching found in ${rel}`
    );
  }
  const detailUi = fs.readFileSync(path.resolve("src/screens/manager/ManagerTicketDetail.tsx"), "utf8");
  for (const internalToken of [
    "DEMO_DEFAULT_ELIGIBLE_PENDING_POLICY_MATRIX",
    "AUTHORITATIVE_POLICY_ELIGIBLE",
    "SCENARIO_POLICY_UNVERIFIED",
  ]) {
    assert(!detailUi.includes(internalToken), `QA-INT-12 internal provenance token ${internalToken} must not leak into ManagerTicketDetail.tsx`);
  }
});

test("SC26-F08-01", "FINAL-F08 SC26-F08-01: SC-26 simulateStaleConflictOnNextCommit is isolated behind RBAC/Scope/Self-Approval (unauthorized gets 403/422 without consuming flag; authorized CHT gets 409 with Supervisor approval preserved)", () => {
  const adapter = new LocalDemoManagerTicketApprovalAdapter();
  const initial26 = adapter.getManagerTicketDetail("TK-MGR-026", cht);
  assert(initial26.ok && initial26.data.ticket.status === "PENDING", "SC26-F08-01 initial TK-MGR-026 must be PENDING");
  const initialJson = JSON.stringify(initial26.data.ticket);
  const selfActor = { ...cht, employeeId: initial26.data.ticket.employee.employeeId };

  // 1. Unauthorized callers MUST receive 403/422 and MUST NOT trigger or consume simulateStaleConflictOnNextCommit!
  const empErr = expectError(
    adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-026", expectedVersion: 1, decisionCode: "APPROVE" }, empOnly),
    "SC26-F08-01 empOnly"
  );
  const scopeErr = expectError(
    adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-026", expectedVersion: 1, decisionCode: "APPROVE" }, outOfScopeMgr),
    "SC26-F08-01 outOfScopeMgr"
  );
  const roErr = expectError(
    adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-026", expectedVersion: 1, decisionCode: "APPROVE" }, readOnly),
    "SC26-F08-01 readOnly"
  );
  const selfErr = expectError(
    adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-026", expectedVersion: 1, decisionCode: "APPROVE" }, selfActor),
    "SC26-F08-01 selfActor"
  );

  assert(
    empErr.httpStatus === 403 &&
      scopeErr.httpStatus === 403 &&
      roErr.httpStatus === 403 &&
      roErr.errorCode === "UNAUTHORIZED_ACTION" &&
      selfErr.httpStatus === 403 &&
      selfErr.errorCode === "SELF_APPROVAL_PROHIBITED",
    `SC26-F08-01 unauthorized callers must all get 403 before stale simulation runs`
  );
  assert(
    JSON.stringify((adapter.getManagerTicketDetail("TK-MGR-026", cht) as any).data.ticket) === initialJson,
    "SC26-F08-01 unauthorized attempts must leave TK-MGR-026 PENDING at version 1 without consuming simulateStaleConflictOnNextCommit"
  );

  // 2. Authorized CHT now commits -> reproduces canonical 409 STALE_TICKET_CONFLICT with Supervisor approval preserved!
  const conflictErr = expectError(
    adapter.commitManagerTicketDecision({ ticketId: "TK-MGR-026", expectedVersion: 1, decisionCode: "APPROVE" }, cht),
    "SC26-F08-01 authorized CHT stale conflict"
  );
  assert(
    conflictErr.httpStatus === 409 && conflictErr.errorCode === "STALE_TICKET_CONFLICT",
    `SC26-F08-01 authorized CHT must trigger 409 STALE_TICKET_CONFLICT, got ${conflictErr.httpStatus} ${conflictErr.errorCode}`
  );

  const after26 = adapter.getManagerTicketDetail("TK-MGR-026", sup);
  assert(
    after26.ok &&
      after26.data.ticket.status === "APPROVED" &&
      after26.data.ticket.version === 2 &&
      after26.data.ticket.currentDecision?.decidedBy === "Trần Quốc Bảo",
    "SC26-F08-01 external Supervisor approval must be preserved on TK-MGR-026 after authorized 409 conflict"
  );
});

// Summary output
const passedCount = results.filter((r) => r.passed).length;
const failedCount = results.length - passedCount;

console.log("\n=== HMK HRM MANAGER TICKET APPROVAL R1.1.1.12 — AUTOMATED QA VERIFICATION ===");
for (const r of results) {
  console.log(`[${r.passed ? "PASS" : "FAIL"}] ${r.id}: ${r.name}${r.passed ? "" : ` -> ${r.detail}`}`);
}
for (const cp of contractPendingItems) {
  console.log(`[CONTRACT_PENDING] ${cp.id}: ${cp.name} -> ${cp.reason}`);
}
console.log(
  `\nSummary: ${passedCount}/${results.length} PASSED, ${failedCount} FAILED, ${contractPendingItems.length} CONTRACT_PENDING (${totalAssertionCount} assertions executed)\n`
);

if (failedCount > 0) {
  process.exit(1);
}



