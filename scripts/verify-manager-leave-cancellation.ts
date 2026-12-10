/**
 * HMK HRM Mobile — Executable QA Suite: MODULE C2 — Leave Cancellation Approval (R1.2)
 * Scope: LVC-01 through LVC-12 + LEAVE_CANCEL_REVERSE Daily Bucket Recomputation
 *        + Zero Reversal on Remaining Capped Day (1 -> 1) + Past-Date CHT Block vs HR/Admin
 *        + Strict NO Auto-Restore of ShiftAssignment / Replacement Employee + React SSR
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
  LocalDemoLeaveApprovalAdapter,
  MANDATORY_NO_AUTO_RESTORE_COPY_VI,
} from "../src/services/leaveApprovalAdapter";
import { LeaveCancelDetailScreen } from "../src/screens/manager/LeaveCancelDetailScreen";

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
const hr = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-hr-admin")!;
const outScope = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-out-of-scope")!;

function renderLeaveCancelDetail(cancelRequestId: string): string {
  return renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: [`/manager/approvals/leave-cancellations/${cancelRequestId}`] },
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
              path: "/manager/approvals/leave-cancellations/:cancelRequestId",
              element: React.createElement(LeaveCancelDetailScreen),
            })
          )
        )
      )
    )
  );
}

console.log("=== R1.2 MODULE C2: LEAVE CANCELLATION EXECUTABLE QA SUITE (LVC-01..LVC-12) ===");

test("LVC-QA-01", "LVC-01 & LVC-02: Leave Cancellation Approvals post exact LEAVE_CANCEL_REVERSE from AnnualDailyBucket and NEVER auto-restore removed ShiftAssignment", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoLeaveApprovalAdapter(store);

  for (const cancelId of ["LVC-REQ-001", "LVC-REQ-002"] as const) {
    const det = adapter.getLeaveCancelDetail(cancelId, cht);
    assert(det.ok, `${cancelId} must load`);
    const empId = det.data.cancelRequest.employeeId;
    const usedBefore = store.state.leaveBalances.find((b) => b.employeeId === empId)!.approvedUsedThousandths;
    const expectedRefund = det.data.projectedActualReversalThousandths;
    assert(expectedRefund > 0, `${cancelId} must project positive reversal`);
    const targetLeaveId = det.data.targetLeave.requestId;
    const removedAsgId = det.data.targetLeave.assignmentId;

    const prev = adapter.previewLeaveCancelDecision({ cancelRequestId: cancelId, decision: "APPROVE" }, cht);
    assert(prev.ok && prev.data.actualReversalThousandths === expectedRefund, `${cancelId} reversal preview mismatch`);
    assert(prev.data.noAutoRestoreMandatoryVi === MANDATORY_NO_AUTO_RESTORE_COPY_VI, `${cancelId} must carry mandatory no-auto-restore copy`);

    const com = adapter.commitLeaveCancelDecision(
      {
        cancelRequestId: cancelId,
        decision: "APPROVE",
        expectedVersion: prev.data.expectedVersion,
        expectedTargetLeaveVersion: prev.data.expectedTargetLeaveVersion,
        expectedBucketSignature: prev.data.expectedBucketSignature,
        previewToken: prev.data.previewToken,
      },
      cht
    );
    assert(com.ok && com.data.cancelRequest.status === "APPROVED", `${cancelId} must become APPROVED`);
    assert(
      store.state.leaveRequests.find((l) => l.requestId === targetLeaveId)!.status === "CANCELLED",
      `${cancelId} target leave must transition to CANCELLED`
    );
    assert(
      store.state.leaveBalances.find((b) => b.employeeId === empId)!.approvedUsedThousandths === usedBefore - expectedRefund,
      `${cancelId} approvedUsedThousandths must decrease by ${expectedRefund}`
    );
    if (removedAsgId) {
      const asg = store.state.assignments.find((a) => a.assignmentId === removedAsgId);
      if (asg) {
        assert(asg.status !== "ACTIVE", `${cancelId} MUST NOT auto-restore previously removed ShiftAssignment`);
      }
    }
  }
});

test("LVC-QA-03", "LVC-03: Zero Reversal on Capped 2-Shift Day (1.0 -> 1.0 = 0.0 refund) when remaining approved 1.0d shift still fills AnnualDailyBucket", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoLeaveApprovalAdapter(store);

  const det = adapter.getLeaveCancelDetail("LVC-REQ-003", cht);
  assert(det.ok && det.data.isZeroReversalDueToRemainingSource, "LVC-03 must detect remaining 1.0d source in daily bucket");
  const empId = det.data.cancelRequest.employeeId;
  const usedBefore = store.state.leaveBalances.find((b) => b.employeeId === empId)!.approvedUsedThousandths;

  const prev = adapter.previewLeaveCancelDecision({ cancelRequestId: "LVC-REQ-003", decision: "APPROVE" }, cht);
  assert(prev.ok && prev.data.actualReversalThousandths === 0, "LVC-03 must preview 0.0 day reversal (1.0 - 1.0 = 0.0)");

  const com = adapter.commitLeaveCancelDecision(
    {
      cancelRequestId: "LVC-REQ-003",
      decision: "APPROVE",
      expectedVersion: prev.data.expectedVersion,
      expectedTargetLeaveVersion: prev.data.expectedTargetLeaveVersion,
      expectedBucketSignature: prev.data.expectedBucketSignature,
      previewToken: prev.data.previewToken,
    },
    cht
  );
  assert(com.ok && com.data.cancelRequest.status === "APPROVED", "LVC-03 must approve cleanly");
  assert(com.data.targetLeave.status === "CANCELLED", "LVC-03 target leave must become CANCELLED");
  assert(store.state.leaveBalances.find((b) => b.employeeId === empId)!.approvedUsedThousandths === usedBefore, "LVC-03 must post 0.0 balance reversal");
});

test("LVC-QA-04", "LVC-04, LVC-05, LVC-06, LVC-07: Reject keeps Leave APPROVED; Unpaid Leave Cancellation refunds 0.0 annual days (LVC-05); Historical APPROVED/REJECTED stay read-only", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoLeaveApprovalAdapter(store);

  const prev04 = adapter.previewLeaveCancelDecision({ cancelRequestId: "LVC-REQ-004", decision: "REJECT" }, cht);
  assert(prev04.ok, "LVC-04 reject preview must succeed");

  const empty04 = adapter.commitLeaveCancelDecision(
    {
      cancelRequestId: "LVC-REQ-004",
      decision: "REJECT",
      expectedVersion: prev04.data.expectedVersion,
      expectedTargetLeaveVersion: prev04.data.expectedTargetLeaveVersion,
      expectedBucketSignature: prev04.data.expectedBucketSignature,
      previewToken: prev04.data.previewToken,
      managerNote: "",
    },
    cht
  );
  assert(empty04.ok === false && empty04.httpStatus === 422, "Leave Cancel Reject without reason must fail 422");

  const ok04 = adapter.commitLeaveCancelDecision(
    {
      cancelRequestId: "LVC-REQ-004",
      decision: "REJECT",
      expectedVersion: prev04.data.expectedVersion,
      expectedTargetLeaveVersion: prev04.data.expectedTargetLeaveVersion,
      expectedBucketSignature: prev04.data.expectedBucketSignature,
      previewToken: prev04.data.previewToken,
      managerNote: "Đã bố trí nhân sự thay thế cố định trên ca này",
    },
    cht
  );
  assert(ok04.ok && ok04.data.cancelRequest.status === "REJECTED" && ok04.data.targetLeave.status === "APPROVED", "LVC-04 reject must keep target leave APPROVED");

  // LVC-05 Unpaid Leave cancellation -> 0.0 annual refund
  const det05 = adapter.getLeaveCancelDetail("LVC-REQ-005", cht);
  assert(det05.ok && det05.data.targetLeave.leaveType === "UNPAID", "LVC-05 must target UNPAID leave");
  const used05Before = store.state.leaveBalances.find((b) => b.employeeId === det05.data.cancelRequest.employeeId)!.approvedUsedThousandths;
  const prev05 = adapter.previewLeaveCancelDecision({ cancelRequestId: "LVC-REQ-005", decision: "APPROVE" }, cht);
  assert(prev05.ok && prev05.data.actualReversalThousandths === 0, "LVC-05 Unpaid cancellation must preview 0 annual refund");
  const com05 = adapter.commitLeaveCancelDecision(
    {
      cancelRequestId: "LVC-REQ-005",
      decision: "APPROVE",
      expectedVersion: prev05.data.expectedVersion,
      expectedTargetLeaveVersion: prev05.data.expectedTargetLeaveVersion,
      expectedBucketSignature: prev05.data.expectedBucketSignature,
      previewToken: prev05.data.previewToken,
    },
    cht
  );
  assert(
    com05.ok &&
      store.state.leaveBalances.find((b) => b.employeeId === det05.data.cancelRequest.employeeId)!.approvedUsedThousandths === used05Before,
    "LVC-05 must never credit Annual Leave balance"
  );

  for (const id of ["LVC-REQ-006", "LVC-REQ-007"]) {
    const d = adapter.getLeaveCancelDetail(id, cht);
    assert(d.ok && !d.data.canManagerAct, `${id} must be terminal read-only`);
  }
});

test("LVC-QA-08", "LVC-08..LVC-12: Locked Payroll Period (LVC-08), Past-Date CHT Block vs HR/Admin (LVC-09/10), Stale 409 Double-Refund Guard (LVC-11), and Replacement Employee Protected on Shift (LVC-12)", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoLeaveApprovalAdapter(store);

  // LVC-08: Locked Payroll Period blocks even HR/Admin
  const p08Hr = adapter.previewLeaveCancelDecision({ cancelRequestId: "LVC-REQ-008", decision: "APPROVE" }, hr);
  assert(p08Hr.ok === false && p08Hr.code === "PAYROLL_PERIOD_LOCKED", "LVC-08 locked payroll period must block even HR/Admin");

  // LVC-09: Past leave date blocks CHT & Supervisor with 403 PAST_LEAVE_CANCEL_REQUIRES_HR_ADMIN
  const p09Cht = adapter.previewLeaveCancelDecision({ cancelRequestId: "LVC-REQ-009", decision: "APPROVE" }, cht);
  const p09Sup = adapter.previewLeaveCancelDecision({ cancelRequestId: "LVC-REQ-009", decision: "APPROVE" }, sup);
  assert(
    p09Cht.ok === false &&
      p09Cht.code === "PAST_LEAVE_CANCEL_REQUIRES_HR_ADMIN" &&
      p09Sup.ok === false &&
      p09Sup.code === "PAST_LEAVE_CANCEL_REQUIRES_HR_ADMIN",
    "LVC-09 past leave date must block CHT and Supervisor"
  );

  // LVC-10: HR/Admin CAN process past leave cancellation while Payroll Period is OPEN
  const p10Cht = adapter.previewLeaveCancelDecision({ cancelRequestId: "LVC-REQ-010", decision: "APPROVE" }, cht);
  assert(p10Cht.ok === false && p10Cht.httpStatus === 403, "LVC-10 must block CHT");
  const p10Hr = adapter.previewLeaveCancelDecision({ cancelRequestId: "LVC-REQ-010", decision: "APPROVE" }, hr);
  assert(p10Hr.ok, "LVC-10 must allow HR/Admin while period is OPEN");
  if (p10Hr.ok) {
    const c10Hr = adapter.commitLeaveCancelDecision(
      {
        cancelRequestId: "LVC-REQ-010",
        decision: "APPROVE",
        expectedVersion: p10Hr.data.expectedVersion,
        expectedTargetLeaveVersion: p10Hr.data.expectedTargetLeaveVersion,
        expectedBucketSignature: p10Hr.data.expectedBucketSignature,
        previewToken: p10Hr.data.previewToken,
      },
      hr
    );
    assert(c10Hr.ok && c10Hr.data.cancelRequest.status === "APPROVED", "HR/Admin commit on LVC-10 must succeed");
  }

  // LVC-11: Stale version 409 prevents double refund
  const p11 = adapter.previewLeaveCancelDecision({ cancelRequestId: "LVC-REQ-011", decision: "APPROVE" }, cht);
  assert(p11.ok, "LVC-11 preview must succeed");
  store.qcBumpEntityVersionForStaleConflict("LVC-REQ-011");
  if (p11.ok) {
    const c11 = adapter.commitLeaveCancelDecision(
      {
        cancelRequestId: "LVC-REQ-011",
        decision: "APPROVE",
        expectedVersion: p11.data.expectedVersion,
        expectedTargetLeaveVersion: p11.data.expectedTargetLeaveVersion,
        expectedBucketSignature: p11.data.expectedBucketSignature,
        previewToken: p11.data.previewToken,
      },
      cht
    );
    assert(c11.ok === false && c11.httpStatus === 409, "LVC-11 stale commit must fail 409");
  }

  // Out-of-Scope returns 403
  const out12 = adapter.getLeaveCancelDetail("LVC-REQ-012", outScope);
  assert(out12.ok === false && out12.httpStatus === 403, "Out-of-scope Manager must get 403 on Leave Cancel detail");

  // LVC-12: Replacement Employee already assigned to shift — approving Leave Cancel refunds leave WITHOUT displacing replacement or auto-restoring requester
  const det12 = adapter.getLeaveCancelDetail("LVC-REQ-012", cht);
  assert(
    det12.ok &&
      det12.data.currentShiftHolderAssignment?.status === "ACTIVE" &&
      det12.data.currentShiftHolderEmployee !== null,
    "LVC-12 must have an active replacement employee holding the shift"
  );
  const replacementAsgId = det12.data.currentShiftHolderAssignment!.assignmentId;
  const replacementEmpId = det12.data.currentShiftHolderEmployee!.employeeId;

  const p12 = adapter.previewLeaveCancelDecision({ cancelRequestId: "LVC-REQ-012", decision: "APPROVE" }, cht);
  assert(p12.ok, "LVC-12 preview must succeed");
  if (p12.ok) {
    const c12 = adapter.commitLeaveCancelDecision(
      {
        cancelRequestId: "LVC-REQ-012",
        decision: "APPROVE",
        expectedVersion: p12.data.expectedVersion,
        expectedTargetLeaveVersion: p12.data.expectedTargetLeaveVersion,
        expectedBucketSignature: p12.data.expectedBucketSignature,
        previewToken: p12.data.previewToken,
      },
      cht
    );
    assert(c12.ok && c12.data.cancelRequest.status === "APPROVED", "LVC-12 approval must succeed");
  }
  const replacementAfter = store.state.assignments.find((a) => a.assignmentId === replacementAsgId)!;
  assert(
    replacementAfter.status === "ACTIVE" && replacementAfter.employeeId === replacementEmpId,
    "LVC-12 replacement employee's ShiftAssignment MUST remain ACTIVE and untouched"
  );
  const requesterActiveOnShift = store.state.assignments.filter(
    (a) =>
      a.shiftInstanceId === det12.data.shift.shiftInstanceId &&
      a.employeeId === det12.data.cancelRequest.employeeId &&
      a.status === "ACTIVE"
  );
  assert(requesterActiveOnShift.length === 0, "LVC-12 MUST NOT auto-restore requester onto shift");
});

test("LVC-QA-13", "React SSR & Domain Purity: LeaveCancelDetailScreen renders mandatory No-Auto-Restore banner and zero scenarioCode branching", () => {
  const html01 = renderLeaveCancelDetail("LVC-REQ-001");
  const html12 = renderLeaveCancelDetail("LVC-REQ-012");

  assert(html01.includes(MANDATORY_NO_AUTO_RESTORE_COPY_VI), "LVC-01 Detail SSR must render mandatory No-Auto-Restore copy");
  assert(html12.includes(MANDATORY_NO_AUTO_RESTORE_COPY_VI), "LVC-12 Detail SSR must render mandatory No-Auto-Restore copy");

  const src = fs.readFileSync(path.resolve("src/screens/manager/LeaveCancelDetailScreen.tsx"), "utf8");
  assert(!/scenarioCode\s*===/.test(src), "Forbidden scenarioCode === branching detected in LeaveCancelDetailScreen.tsx");
});

console.log(`\nLeave Cancellation QA Summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
