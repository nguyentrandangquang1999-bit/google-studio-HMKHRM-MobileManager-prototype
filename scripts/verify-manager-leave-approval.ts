/**
 * HMK HRM Mobile — Executable QA Suite: MODULE C1 — Leave Request Approval R2.0 (R1.2)
 * Scope: LV-01 through LV-24 + HH-783 R2.0 Fixed-Point Conversion + AnnualDailyBucket Cap
 *        + Zero 480-Min Fallback + 13h Shift + Zero-Additional-Debit Roster/Swap Cleanup
 *        + Swap Blast-Radius Isolation + Legacy Multi-Shift & Emergency Read-Only + React SSR
 */

import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { MANAGER_DEMO_PERSONAS } from "../src/data/managerDemoTickets";
import { ManagerApprovalProvider } from "../src/context/ManagerApprovalContext";
import { MultiDomainApprovalProvider } from "../src/context/MultiDomainApprovalContext";
import { MultiDomainOperationalStore } from "../src/services/multiDomainApprovalStore";
import {
  computeR2ShiftLeaveConversion,
  LocalDemoLeaveApprovalAdapter,
  MANDATORY_UNPAID_NOTICE_VI,
} from "../src/services/leaveApprovalAdapter";
import { LeaveApprovalListScreen } from "../src/screens/manager/LeaveApprovalListScreen";
import { LeaveRequestDetailScreen } from "../src/screens/manager/LeaveRequestDetailScreen";

let passed = 0;
let failed = 0;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(msg);
  }
}

function test(id: string, title: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`  [PASS] ${id}: ${title}`);
  } catch (err) {
    failed += 1;
    console.error(`  [FAIL] ${id}: ${title}`);
    console.error(`         ${err instanceof Error ? err.message : String(err)}`);
  }
}

const cht = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-cht-nt")!;
const sup = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-sup-hn")!;
const outScope = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-out-of-scope")!;
const tkOnly = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-ticket-only")!;

function renderLeaveList(): string {
  return renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ["/manager/approvals/leaves"] },
      React.createElement(
        ManagerApprovalProvider,
        null,
        React.createElement(
          MultiDomainApprovalProvider,
          null,
          React.createElement(LeaveApprovalListScreen)
        )
      )
    )
  );
}

function renderLeaveDetail(requestId: string): string {
  return renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: [`/manager/approvals/leaves/${requestId}`] },
      React.createElement(
        ManagerApprovalProvider,
        null,
        React.createElement(
          MultiDomainApprovalProvider,
          null,
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path: "/manager/approvals/leaves/:requestId",
              element: React.createElement(LeaveRequestDetailScreen),
            })
          )
        )
      )
    )
  );
}

console.log("=== R1.2 MODULE C1: LEAVE REQUEST R2.0 EXECUTABLE QA SUITE (LV-01..LV-24) ===");

test("LV-QA-01", "R2.0 Unit Conversion: Per-shift conversion, fixed-point 1000-unit arithmetic, 13h shift (780/780=1.0), and ZERO silent 480-minute fallback", () => {
  const c8 = computeR2ShiftLeaveConversion({
    leaveMinutes: 480,
    globalShiftId: "GS-8H-STD",
    policyRule: {
      policyVersionId: "LPV-2026-R2",
      policyVersionLabel: "R2.0",
      globalShiftId: "GS-8H-STD",
      standardLeaveMinutes: 480,
      minimumLeaveBlockThousandths: 500,
      roundingRule: "HALF_DAY_NEAREST",
      allowNegativeBalance: false,
    },
  });
  assert(c8.ok && c8.snapshot.shiftConvertedDaysThousandths === 1000, "480/480 must convert to 1000 thousandths (1.0 day)");

  const c4 = computeR2ShiftLeaveConversion({
    leaveMinutes: 240,
    globalShiftId: "GS-4H-HALF",
    policyRule: {
      policyVersionId: "LPV-2026-R2",
      policyVersionLabel: "R2.0",
      globalShiftId: "GS-4H-HALF",
      standardLeaveMinutes: 480,
      minimumLeaveBlockThousandths: 500,
      roundingRule: "HALF_DAY_NEAREST",
      allowNegativeBalance: false,
    },
  });
  assert(c4.ok && c4.snapshot.shiftConvertedDaysThousandths === 500, "240/480 must convert to 500 thousandths (0.5 day)");

  // 13h shift (LV-09): 780 / 780 = 1000 (1.0 day, NEVER 780/480 = 1.625!)
  const c13 = computeR2ShiftLeaveConversion({
    leaveMinutes: 780,
    globalShiftId: "GS-13H-FULL",
    policyRule: {
      policyVersionId: "LPV-2026-R2",
      policyVersionLabel: "R2.0",
      globalShiftId: "GS-13H-FULL",
      standardLeaveMinutes: 780,
      minimumLeaveBlockThousandths: 500,
      roundingRule: "HALF_DAY_NEAREST",
      allowNegativeBalance: false,
    },
  });
  assert(c13.ok && c13.snapshot.shiftConvertedDaysThousandths === 1000, "780/780 13h shift must convert to 1.0 day (1000), never 1.625");

  // Missing standardLeaveMinutes (LV-08): MUST fail closed with MISSING_SHIFT_CONVERSION_CONFIG
  const missingCfg = computeR2ShiftLeaveConversion({
    leaveMinutes: 360,
    globalShiftId: "GS-UNCONFIGURED",
    policyRule: null,
  });
  assert(
    missingCfg.ok === false && missingCfg.errorCode === "MISSING_SHIFT_CONVERSION_CONFIG",
    "Missing shift policy config must fail closed without silent 480-minute fallback"
  );
});

test("LV-QA-02", "LV-01 & LV-04: Single 8h (1.0d) & 4h (0.5d) Annual Leave Approvals release reservation, post LEAVE_APPROVE_DEBIT, and remove ShiftAssignment", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoLeaveApprovalAdapter(store);

  for (const [reqId, expectedDebit] of [
    ["LV-REQ-001", 1000],
    ["LV-REQ-004", 500],
  ] as const) {
    const detBefore = adapter.getLeaveRequestDetail(reqId, cht);
    assert(detBefore.ok, `${reqId} detail must load`);
    const empId = detBefore.data.request.employeeId;
    const balBefore = store.state.leaveBalances.find((b) => b.employeeId === empId)!;
    const usedBefore = balBefore.approvedUsedThousandths;
    const reservedBefore = balBefore.pendingReservedThousandths;
    const reqReservedBefore = detBefore.data.request.reservedDaysThousandths;
    const asgId = detBefore.data.request.assignmentId!;

    const prev = adapter.previewLeaveDecision({ requestId: reqId, decision: "APPROVE" }, cht);
    assert(prev.ok && prev.data.additionalAnnualDebitThousandths === expectedDebit, `${reqId} preview debit mismatch`);

    const com = adapter.commitLeaveDecision(
      {
        requestId: reqId,
        decision: "APPROVE",
        expectedVersion: prev.data.expectedVersion,
        expectedBucketSignature: prev.data.expectedBucketSignature,
        previewToken: prev.data.previewToken,
      },
      cht
    );
    assert(com.ok && com.data.request.status === "APPROVED", `${reqId} must transition to APPROVED`);

    const balAfter = store.state.leaveBalances.find((b) => b.employeeId === empId)!;
    assert(balAfter.approvedUsedThousandths === usedBefore + expectedDebit, `${reqId} approvedUsedThousandths must increment by ${expectedDebit}`);
    assert(
      balAfter.pendingReservedThousandths === reservedBefore - reqReservedBefore,
      `${reqId} pendingReservedThousandths must release reservation`
    );
    assert(
      store.state.assignments.find((a) => a.assignmentId === asgId)!.status === "REMOVED_BY_LEAVE",
      `${reqId} assignment must become REMOVED_BY_LEAVE`
    );
  }
});

test("LV-QA-03", "LV-05: Unpaid Leave Approval displays mandatory notice, posts 0.0 annual debit, and removes ShiftAssignment", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoLeaveApprovalAdapter(store);

  const det = adapter.getLeaveRequestDetail("LV-REQ-005", cht);
  assert(det.ok && det.data.request.leaveType === "UNPAID", "LV-05 must be UNPAID");
  assert(
    det.data.validationChecks.some((c) => c.detailVi.includes(MANDATORY_UNPAID_NOTICE_VI)),
    "LV-05 must include mandatory unpaid notice"
  );

  const empId = det.data.request.employeeId;
  const usedBefore = store.state.leaveBalances.find((b) => b.employeeId === empId)!.approvedUsedThousandths;
  const prev = adapter.previewLeaveDecision({ requestId: "LV-REQ-005", decision: "APPROVE" }, cht);
  assert(prev.ok && prev.data.additionalAnnualDebitThousandths === 0, "UNPAID leave must have 0 annual debit");

  const com = adapter.commitLeaveDecision(
    {
      requestId: "LV-REQ-005",
      decision: "APPROVE",
      expectedVersion: prev.data.expectedVersion,
      expectedBucketSignature: prev.data.expectedBucketSignature,
      previewToken: prev.data.previewToken,
    },
    cht
  );
  assert(com.ok && com.data.request.status === "APPROVED", "LV-05 must transition to APPROVED");
  assert(
    store.state.leaveBalances.find((b) => b.employeeId === empId)!.approvedUsedThousandths === usedBefore,
    "UNPAID leave must NEVER debit Annual Leave balance"
  );
  assert(
    store.state.assignments.find((a) => a.assignmentId === det.data.request.assignmentId)!.status === "REMOVED_BY_LEAVE",
    "UNPAID leave must still remove roster assignment"
  );
});

test("LV-QA-04", "LV-03, LV-06, LV-16, LV-17: Leave Reject requires reason, releases reservation, and preserves roster; Historical APPROVED records stay read-only", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoLeaveApprovalAdapter(store);

  const det03 = adapter.getLeaveRequestDetail("LV-REQ-003", cht);
  assert(det03.ok, "LV-03 must load");
  const empId = det03.data.request.employeeId;
  const reservedBefore = store.state.leaveBalances.find((b) => b.employeeId === empId)!.pendingReservedThousandths;
  const req03ReservedBefore = det03.data.request.reservedDaysThousandths;
  const asgId = det03.data.request.assignmentId!;

  const prev = adapter.previewLeaveDecision({ requestId: "LV-REQ-003", decision: "REJECT" }, cht);
  assert(prev.ok, "LV-03 reject preview must succeed");

  const noReason = adapter.commitLeaveDecision(
    {
      requestId: "LV-REQ-003",
      decision: "REJECT",
      expectedVersion: prev.data.expectedVersion,
      expectedBucketSignature: prev.data.expectedBucketSignature,
      previewToken: prev.data.previewToken,
      managerNote: "",
    },
    cht
  );
  assert(noReason.ok === false && noReason.httpStatus === 422, "Leave Reject without reason must fail 422");

  const okReject = adapter.commitLeaveDecision(
    {
      requestId: "LV-REQ-003",
      decision: "REJECT",
      expectedVersion: prev.data.expectedVersion,
      expectedBucketSignature: prev.data.expectedBucketSignature,
      previewToken: prev.data.previewToken,
      managerNote: "Cần trực quầy giờ mở cửa",
    },
    cht
  );
  assert(okReject.ok && okReject.data.request.status === "REJECTED", "LV-03 must transition to REJECTED");
  assert(
    store.state.leaveBalances.find((b) => b.employeeId === empId)!.pendingReservedThousandths ===
      reservedBefore - req03ReservedBefore,
    "Reject must release reserved annual balance"
  );
  assert(store.state.assignments.find((a) => a.assignmentId === asgId)!.status === "ACTIVE", "Reject must keep ShiftAssignment ACTIVE");

  for (const histId of ["LV-REQ-016", "LV-REQ-017"]) {
    const d = adapter.getLeaveRequestDetail(histId, cht);
    assert(d.ok && !d.data.canManagerAct, `${histId} must be read-only`);
  }
});

test("LV-QA-07", "LV-07, LV-08, LV-09: Insufficient balance blocked when allowNegativeBalance=false (LV-07) & allowed when flipped true; Missing config blocked (LV-08); 13h shift = 1.0d (LV-09)", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoLeaveApprovalAdapter(store);

  const p07Blocked = adapter.previewLeaveDecision({ requestId: "LV-REQ-007", decision: "APPROVE" }, cht);
  assert(p07Blocked.ok === false && p07Blocked.code === "ANNUAL_LEAVE_BALANCE", "LV-07 must block when balance insufficient and allowNegativeBalance=false");

  const d07 = adapter.getLeaveRequestDetail("LV-REQ-007", cht);
  assert(d07.ok, "LV-07 detail must load");
  if (d07.ok) {
    store.state.leaveBalances.find((b) => b.employeeId === d07.data.request.employeeId)!.allowNegativeBalance = true;
    const p07Allowed = adapter.previewLeaveDecision({ requestId: "LV-REQ-007", decision: "APPROVE" }, cht);
    assert(p07Allowed.ok, "LV-07 must allow approval when allowNegativeBalance=true");
  }

  const p08 = adapter.previewLeaveDecision({ requestId: "LV-REQ-008", decision: "APPROVE" }, cht);
  assert(p08.ok === false && p08.code === "MISSING_SHIFT_CONVERSION_CONFIG", "LV-08 must fail closed with MISSING_SHIFT_CONVERSION_CONFIG");

  const p09 = adapter.previewLeaveDecision({ requestId: "LV-REQ-009", decision: "APPROVE" }, cht);
  assert(p09.ok && p09.data.additionalAnnualDebitThousandths === 1000, "LV-09 13h shift must debit 1.0 day (1000)");
});

test("LV-QA-10", "LV-10, LV-11, LV-12, LV-13, LV-24: AnnualDailyBucket 1.0/workDate Cap, Zero-Additional-Debit Roster/Swap Cleanup (LV-11), Mixed Annual+Unpaid (LV-12), Cross-Midnight WorkDate Anchor (LV-13), & Missing-Both Contributor Cap (LV-24)", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoLeaveApprovalAdapter(store);

  // LV-10: Two 0.5d shifts on same workDate -> total bucket reaches 1.0d (second adds +0.5d)
  const p10 = adapter.previewLeaveDecision({ requestId: "LV-REQ-010", decision: "APPROVE" }, cht);
  assert(p10.ok && p10.data.additionalAnnualDebitThousandths === 500, "LV-10 second 0.5d shift must add 500 to reach 1000");

  // LV-11: WorkDate already has 1.0d approved -> second shift adds 0.0d debit BUT STILL removes roster & invalidates SW-LINK-LV11!
  const det11 = adapter.getLeaveRequestDetail("LV-REQ-011", cht);
  assert(det11.ok && det11.data.isZeroAdditionalDebitDueToDailyCap, "LV-11 must flag zero additional debit due to daily cap");
  const emp11 = det11.data.request.employeeId;
  const used11Before = store.state.leaveBalances.find((b) => b.employeeId === emp11)!.approvedUsedThousandths;
  const asg11Id = det11.data.request.assignmentId!;

  const p11 = adapter.previewLeaveDecision({ requestId: "LV-REQ-011", decision: "APPROVE" }, cht);
  assert(p11.ok && p11.data.additionalAnnualDebitThousandths === 0, "LV-11 must preview 0 additional annual debit");
  assert(Boolean(p11.data.isZeroAdditionalDebitNoticeVi), "LV-11 preview must explain zero-debit + roster cleanup");

  const c11 = adapter.commitLeaveDecision(
    {
      requestId: "LV-REQ-011",
      decision: "APPROVE",
      expectedVersion: p11.data.expectedVersion,
      expectedBucketSignature: p11.data.expectedBucketSignature,
      previewToken: p11.data.previewToken,
    },
    cht
  );
  assert(c11.ok && c11.data.request.status === "APPROVED", "LV-11 must approve cleanly");
  assert(
    store.state.leaveBalances.find((b) => b.employeeId === emp11)!.approvedUsedThousandths === used11Before,
    "LV-11 must post 0 additional annual debit"
  );
  assert(
    store.state.assignments.find((a) => a.assignmentId === asg11Id)!.status === "REMOVED_BY_LEAVE",
    "LV-11 MUST STILL remove ShiftAssignment despite 0 debit"
  );
  assert(
    store.state.shiftSwaps.find((s) => s.requestId === "SW-LINK-LV11")!.status === "INVALIDATED_BY_LEAVE",
    "LV-11 MUST STILL invalidate pending swap SW-LINK-LV11 on that shift"
  );

  // LV-12: Mixed Annual + Unpaid on same workDate -> Unpaid does not consume Annual bucket
  const p12 = adapter.previewLeaveDecision({ requestId: "LV-REQ-012", decision: "APPROVE" }, cht);
  assert(p12.ok && p12.data.additionalAnnualDebitThousandths === 0, "LV-12 Unpaid shift must debit 0 annual days");

  // LV-13: Cross-midnight shift anchors to shift start businessWorkDate
  const d13 = adapter.getLeaveRequestDetail("LV-REQ-013", cht);
  assert(
    d13.ok && d13.data.shift.isCrossDay && d13.data.request.businessWorkDate === d13.data.shift.businessWorkDate,
    "LV-13 must anchor to shift start businessWorkDate"
  );

  // LV-24: Existing Missing-Both Annual Leave contributor (0.5d) + 8h R2.0 shift (1.0d) -> capped at +0.5d additional debit
  const p24 = adapter.previewLeaveDecision({ requestId: "LV-REQ-024", decision: "APPROVE" }, cht);
  assert(p24.ok && p24.data.additionalAnnualDebitThousandths === 500, "LV-24 must cap additional debit at 500 because Missing-Both already consumed 500 on that workDate");
});

test("LV-QA-14", "LV-02, LV-14..LV-23: Effective Min Warning (LV-02), Duplicate Shift (LV-14), Overlapping Shift (LV-15), Legacy Multi-Shift Read-Only (LV-16), Locked Period (LV-18), Self/Scope RBAC (LV-19/20), Stale 409 (LV-21), Swap Blast-Radius Isolation (LV-22), & Legacy Emergency Link to SC-09 (LV-23)", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoLeaveApprovalAdapter(store);

  // LV-02 Effective Min warning is advisory, does NOT block approval
  const d02 = adapter.getLeaveRequestDetail("LV-REQ-002", cht);
  assert(d02.ok && d02.data.canManagerAct, "LV-02 must remain approvable");

  // LV-14 Duplicate Employee × ShiftInstance blocked
  const p14 = adapter.previewLeaveDecision({ requestId: "LV-REQ-014", decision: "APPROVE" }, cht);
  assert(p14.ok === false && p14.code === "NO_DUPLICATE_EMPLOYEE_SHIFT", "LV-14 duplicate leave on same shift must fail 422");

  // LV-15 Overlapping shift leave blocked
  const p15 = adapter.previewLeaveDecision({ requestId: "LV-REQ-015", decision: "APPROVE" }, cht);
  assert(p15.ok === false && p15.code === "NO_OVERLAPPING_SHIFT_LEAVE", "LV-15 overlapping shift leave must fail 422");

  // LV-16 Legacy multi-shift read-only
  const d16 = adapter.getLeaveRequestDetail("LV-REQ-016", cht);
  assert(d16.ok && d16.data.request.isLegacyHistoricalMultiShift && !d16.data.canManagerAct, "LV-16 legacy multi-shift must be read-only");

  // LV-18 Locked Payroll Period blocks both Approve and Reject
  const p18A = adapter.previewLeaveDecision({ requestId: "LV-REQ-018", decision: "APPROVE" }, cht);
  const p18R = adapter.previewLeaveDecision({ requestId: "LV-REQ-018", decision: "REJECT" }, cht);
  assert(p18A.ok === false && p18R.ok === false && p18A.code === "PAYROLL_PERIOD_LOCKED", "LV-18 locked payroll period must block approve & reject");

  // LV-19 Self-approval blocked for CHT, allowed for Supervisor
  const p19Self = adapter.previewLeaveDecision({ requestId: "LV-REQ-019", decision: "APPROVE" }, cht);
  const p19Sup = adapter.previewLeaveDecision({ requestId: "LV-REQ-019", decision: "APPROVE" }, sup);
  assert(p19Self.ok === false && p19Self.httpStatus === 422 && p19Sup.ok, "LV-19 self-approval must block CHT and allow Supervisor");

  // LV-20 Out-of-scope CHT & Ticket-Only Manager blocked; Supervisor HN allowed
  const out20Cht = adapter.getLeaveRequestDetail("LV-REQ-020", cht);
  const out20Q1 = adapter.getLeaveRequestDetail("LV-REQ-020", outScope);
  const tk20 = adapter.listLeaveRequests(tkOnly);
  const sup20 = adapter.previewLeaveDecision({ requestId: "LV-REQ-020", decision: "APPROVE" }, sup);
  assert(
    out20Cht.ok === false &&
      out20Cht.httpStatus === 403 &&
      out20Q1.ok === false &&
      tk20.ok === false &&
      tk20.httpStatus === 403 &&
      sup20.ok,
    "LV-20 scope & domain permission checks failed"
  );

  // LV-21 Stale version 409 conflict
  const p21 = adapter.previewLeaveDecision({ requestId: "LV-REQ-021", decision: "APPROVE" }, cht);
  assert(p21.ok, "LV-21 preview must succeed");
  store.qcBumpEntityVersionForStaleConflict("LV-REQ-021");
  if (p21.ok) {
    const c21 = adapter.commitLeaveDecision(
      {
        requestId: "LV-REQ-021",
        decision: "APPROVE",
        expectedVersion: p21.data.expectedVersion,
        expectedBucketSignature: p21.data.expectedBucketSignature,
        previewToken: p21.data.previewToken,
      },
      cht
    );
    assert(c21.ok === false && c21.httpStatus === 409, "LV-21 stale commit must fail 409");
  }

  // LV-22 Swap Blast-Radius Isolation: approving leave on SH-LV-22A invalidates SW-LINK-LV22-HIT ONLY, preserving SW-LINK-LV22-SAFE
  const p22 = adapter.previewLeaveDecision({ requestId: "LV-REQ-022", decision: "APPROVE" }, cht);
  assert(p22.ok, "LV-22 preview must succeed");
  if (p22.ok) {
    const c22 = adapter.commitLeaveDecision(
      {
        requestId: "LV-REQ-022",
        decision: "APPROVE",
        expectedVersion: p22.data.expectedVersion,
        expectedBucketSignature: p22.data.expectedBucketSignature,
        previewToken: p22.data.previewToken,
      },
      cht
    );
    assert(c22.ok, "LV-22 commit must succeed");
  }
  const swAffected = store.state.shiftSwaps.find((s) => s.requestId === "SW-LINK-LV22-HIT")!;
  const swUnaffected = store.state.shiftSwaps.find((s) => s.requestId === "SW-LINK-LV22-SAFE")!;
  assert(swAffected.status === "INVALIDATED_BY_LEAVE", "LV-22 swap on affected shift must be invalidated");
  assert(swUnaffected.status === "WAITING_MANAGER", "LV-22 swap on unaffected shift MUST remain WAITING_MANAGER");

  // LV-23 Legacy Emergency / Missing-Both links read-only to SC-09
  const d23 = adapter.getLeaveRequestDetail("LV-REQ-023", cht);
  assert(
    d23.ok &&
      d23.data.request.linkedAttendanceScenarioCode === "SC-09" &&
      !d23.data.canManagerAct,
    "LV-23 must link read-only to Attendance SC-09 without duplicating Missing-Both workflow"
  );
});

test("LV-QA-25", "React SSR & Domain Purity: LeaveApprovalListScreen and LeaveRequestDetailScreen render R2.0 conversion, Unpaid notice, and Legacy read-only banners with zero scenarioCode branching", () => {
  const listHtml = renderLeaveList();
  const det01Html = renderLeaveDetail("LV-REQ-001");
  const det05Html = renderLeaveDetail("LV-REQ-005");
  const det16Html = renderLeaveDetail("LV-REQ-016");
  const det23Html = renderLeaveDetail("LV-REQ-023");

  assert(listHtml.includes("Đơn nghỉ phép") && listHtml.includes("Đơn hủy"), "Leave list SSR must render tabs for Leave & Leave Cancellation");
  assert(det01Html.includes("480") && det01Html.includes("1.0 ngày"), "LV-01 Detail SSR must render R2.0 minute-to-day conversion");
  assert(det05Html.includes(MANDATORY_UNPAID_NOTICE_VI), "LV-05 Detail SSR must render mandatory Unpaid notice");
  assert(det16Html.includes("chỉ đọc") || det16Html.includes("lịch sử"), "LV-16 Detail SSR must render legacy read-only notice");
  assert(det23Html.includes("SC-09"), "LV-23 Detail SSR must render link to Attendance SC-09");

  for (const rel of [
    "src/services/leaveApprovalAdapter.ts",
    "src/screens/manager/LeaveApprovalListScreen.tsx",
    "src/screens/manager/LeaveRequestDetailScreen.tsx",
  ]) {
    const src = fs.readFileSync(path.resolve(rel), "utf8");
    assert(!/scenarioCode\s*===/.test(src), `Forbidden scenarioCode === branching detected in ${rel}`);
  }
});

console.log(`\nLeave Request R2.0 QA Summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
