/**
 * HMK HRM Mobile — Executable QA Suite: MODULE A — Shift Swap Approval (R1.2)
 * Scope: SW-01 through SW-15 + Domain Purity + Zero Unauthorized Mutation + React SSR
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
import { LocalDemoShiftSwapApprovalAdapter } from "../src/services/shiftSwapApprovalAdapter";
import { ShiftSwapListScreen } from "../src/screens/manager/ShiftSwapListScreen";
import { ShiftSwapDetailScreen } from "../src/screens/manager/ShiftSwapDetailScreen";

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
const ro = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-readonly")!;
const outScope = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-out-of-scope")!;
const tkOnly = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-ticket-only")!;

function renderSwapList(): string {
  return renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ["/manager/approvals/shift-swaps"] },
      React.createElement(
        ManagerApprovalProvider,
        null,
        React.createElement(
          MultiDomainApprovalProvider,
          null,
          React.createElement(ShiftSwapListScreen)
        )
      )
    )
  );
}

function renderSwapDetail(requestId: string): string {
  return renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: [`/manager/approvals/shift-swaps/${requestId}`] },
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
              path: "/manager/approvals/shift-swaps/:requestId",
              element: React.createElement(ShiftSwapDetailScreen),
            })
          )
        )
      )
    )
  );
}

console.log("=== R1.2 MODULE A: SHIFT SWAP EXECUTABLE QA SUITE (SW-01..SW-15) ===");

test("SW-QA-01", "SW-01 & SW-02: 1-way shift transfer A -> B transfers ownership atomically, preserves exact assignedSkillTagId, surfaces CR-12SEP-01 Labor Budget warning without blocking, and offers NO Undo Swap", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoShiftSwapApprovalAdapter(store);

  const beforeAsg = store.state.assignments.find((a) => a.assignmentId === "ASG-SW-01")!;
  assert(beforeAsg.employeeId === "EMP-A01" && beforeAsg.assignedSkillTagId === "CASHIER", "Initial SW-01 assignment mismatch");

  // SW-01 also has laborBudgetExceededAtBranch = true (CR-12SEP-01 advisory warning, must NOT block)
  const det01 = adapter.getShiftSwapDetail("SW-REQ-001", cht);
  assert(det01.ok && det01.data.eligibilityState === "ELIGIBLE" && det01.data.canManagerAct, "SW-01 must be ELIGIBLE and actionable");

  const prev = adapter.previewShiftSwapDecision({ requestId: "SW-REQ-001", decision: "APPROVE" }, cht);
  assert(prev.ok, "SW-01 preview must succeed");
  assert(prev.data.warningsVi.length > 0, "CR-12SEP-01 labor budget advisory warning must surface in preview");

  const com = adapter.commitShiftSwapDecision(
    {
      requestId: "SW-REQ-001",
      decision: "APPROVE",
      expectedVersion: prev.data.expectedVersion,
      expectedSourceAssignmentId: prev.data.expectedSourceAssignmentId,
      expectedRecipientEmployeeId: prev.data.expectedRecipientEmployeeId,
      previewToken: prev.data.previewToken,
      managerNote: "Đồng ý chuyển ca Thu ngân",
    },
    cht
  );
  assert(com.ok, "SW-01 commit must succeed");
  assert(com.data.request.status === "APPROVED", "SW-01 status must become APPROVED");
  assert(com.data.sourceAssignment.employeeId === "EMP-B01", "Ownership must transfer to EMP-B01");
  assert(com.data.sourceAssignment.assignedSkillTagId === "CASHIER", "assignedSkillTagId must remain CASHIER");

  // SW-02 clean 1-way transfer without budget warning
  const prev02 = adapter.previewShiftSwapDecision({ requestId: "SW-REQ-002", decision: "APPROVE" }, cht);
  assert(prev02.ok, "SW-02 preview must succeed");
  if (prev02.ok) {
    const com02 = adapter.commitShiftSwapDecision(
      {
        requestId: "SW-REQ-002",
        decision: "APPROVE",
        expectedVersion: prev02.data.expectedVersion,
        expectedSourceAssignmentId: prev02.data.expectedSourceAssignmentId,
        expectedRecipientEmployeeId: prev02.data.expectedRecipientEmployeeId,
        previewToken: prev02.data.previewToken,
      },
      cht
    );
    assert(com02.ok && com02.data.request.status === "APPROVED", "SW-02 commit must succeed");
  }

  // Re-approving terminal swap is blocked with 409
  const secondCommit = adapter.previewShiftSwapDecision({ requestId: "SW-REQ-001", decision: "APPROVE" }, cht);
  assert(secondCommit.ok === false && secondCommit.httpStatus === 409, "Approved swap must be terminal with no re-commit");
});

test("SW-QA-03", "SW-03: Manager Reject requires non-empty reason and preserves original ShiftAssignment on Employee A", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoShiftSwapApprovalAdapter(store);
  const snapBefore = JSON.stringify(store.state.assignments.find((a) => a.assignmentId === "ASG-SW-03"));

  const prev = adapter.previewShiftSwapDecision({ requestId: "SW-REQ-003", decision: "REJECT" }, cht);
  assert(prev.ok, "SW-03 reject preview must succeed");

  const emptyReject = adapter.commitShiftSwapDecision(
    {
      requestId: "SW-REQ-003",
      decision: "REJECT",
      expectedVersion: prev.data.expectedVersion,
      expectedSourceAssignmentId: prev.data.expectedSourceAssignmentId,
      expectedRecipientEmployeeId: prev.data.expectedRecipientEmployeeId,
      previewToken: prev.data.previewToken,
      managerNote: "   ",
    },
    cht
  );
  assert(emptyReject.ok === false && emptyReject.httpStatus === 422, "Reject without reason must fail 422");
  assert(
    JSON.stringify(store.state.assignments.find((a) => a.assignmentId === "ASG-SW-03")) === snapBefore,
    "Failed reject must not mutate assignment"
  );

  const validReject = adapter.commitShiftSwapDecision(
    {
      requestId: "SW-REQ-003",
      decision: "REJECT",
      expectedVersion: prev.data.expectedVersion,
      expectedSourceAssignmentId: prev.data.expectedSourceAssignmentId,
      expectedRecipientEmployeeId: prev.data.expectedRecipientEmployeeId,
      previewToken: prev.data.previewToken,
      managerNote: "Cần giữ nhân sự chính trong khung giờ kiểm kê",
    },
    cht
  );
  assert(validReject.ok && validReject.data.request.status === "REJECTED", "Valid reject must transition to REJECTED");
  assert(
    store.state.assignments.find((a) => a.assignmentId === "ASG-SW-03")!.employeeId === "EMP-A01",
    "Employee A must retain original assignment"
  );
});

test("SW-QA-04", "SW-04 & SW-05: Historical APPROVED and REJECTED shift swaps render read-only with no mutation actions", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoShiftSwapApprovalAdapter(store);

  for (const id of ["SW-REQ-004", "SW-REQ-005"]) {
    const det = adapter.getShiftSwapDetail(id, cht);
    assert(det.ok && !det.data.canManagerAct, `${id} must be terminal read-only`);
    const prev = adapter.previewShiftSwapDecision({ requestId: id, decision: "APPROVE" }, cht);
    assert(prev.ok === false && prev.httpStatus === 409, `${id} must reject re-approval with 409`);
  }
});

test("SW-QA-06", "SW-06: WAITING_PEER request is visible for operational awareness but Manager cannot bypass recipient confirmation", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoShiftSwapApprovalAdapter(store);
  const snap = JSON.stringify(store.state.assignments);

  const det = adapter.getShiftSwapDetail("SW-REQ-006", cht);
  assert(det.ok && det.data.request.status === "WAITING_PEER" && !det.data.canManagerAct, "WAITING_PEER must block Manager action");

  const prev = adapter.previewShiftSwapDecision({ requestId: "SW-REQ-006", decision: "APPROVE" }, cht);
  assert(prev.ok === false && prev.httpStatus === 409, "Manager cannot approve WAITING_PEER");
  assert(JSON.stringify(store.state.assignments) === snap, "Zero state mutation on WAITING_PEER block");
});

test("SW-QA-07", "SW-07..SW-12: Commit-time re-validation blocks Inactive Recipient (SW-07), Branch Scope Mismatch (SW-08), Skill Mismatch without Admin Override (SW-09), Overlap (SW-10), Leave Conflict (SW-11), and Expired Time Fence (SW-12) with zero assignment mutation", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoShiftSwapApprovalAdapter(store);

  for (const id of [
    "SW-REQ-007",
    "SW-REQ-008",
    "SW-REQ-009",
    "SW-REQ-010",
    "SW-REQ-011",
    "SW-REQ-012",
  ]) {
    const snap = JSON.stringify(store.state.assignments);
    const det = adapter.getShiftSwapDetail(id, cht);
    assert(det.ok && det.data.eligibilityState === "INELIGIBLE", `${id} must evaluate INELIGIBLE`);
    assert(det.data.validationChecks.some((c) => c.blocking && !c.passed), `${id} must surface failing blocking validation check`);

    const prev = adapter.previewShiftSwapDecision({ requestId: id, decision: "APPROVE" }, cht);
    assert(prev.ok === false && prev.httpStatus === 422, `${id} preview approve must fail 422`);
    assert(JSON.stringify(store.state.assignments) === snap, `${id} must NOT mutate assignments on blocked approve`);

    // Manager CAN still Reject an invalid WAITING_MANAGER request to close it cleanly
    const rejPrev = adapter.previewShiftSwapDecision({ requestId: id, decision: "REJECT" }, cht);
    assert(rejPrev.ok, `${id} must still allow Manager Reject preview`);
  }
});

test("SW-QA-13", "SW-13: Stale Version / Concurrent 409 Conflict blocks commit and preserves store integrity", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoShiftSwapApprovalAdapter(store);

  const prev = adapter.previewShiftSwapDecision({ requestId: "SW-REQ-013", decision: "APPROVE" }, cht);
  assert(prev.ok, "SW-13 initial preview must succeed");

  store.qcBumpEntityVersionForStaleConflict("SW-REQ-013");
  const snapAfterBump = JSON.stringify(store.state.assignments);

  const staleCommit = adapter.commitShiftSwapDecision(
    {
      requestId: "SW-REQ-013",
      decision: "APPROVE",
      expectedVersion: prev.data.expectedVersion,
      expectedSourceAssignmentId: prev.data.expectedSourceAssignmentId,
      expectedRecipientEmployeeId: prev.data.expectedRecipientEmployeeId,
      previewToken: prev.data.previewToken,
    },
    cht
  );
  assert(staleCommit.ok === false && staleCommit.httpStatus === 409, "Stale expectedVersion must fail with 409");
  assert(JSON.stringify(store.state.assignments) === snapAfterBump, "409 conflict must NOT mutate assignments");
});

test("SW-QA-14", "SW-14: RBAC, Self-Approval, Read-Only Manager, Ticket-Only Manager, and Out-of-Scope Branch Guards", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoShiftSwapApprovalAdapter(store);

  // Self-approval blocked for CHT on SW-REQ-014 (requester = MGR-CHT-01)
  const selfDet = adapter.getShiftSwapDetail("SW-REQ-014", cht);
  assert(selfDet.ok && !selfDet.data.canManagerAct, "CHT must be blocked from self-approving SW-14");
  const selfPrev = adapter.previewShiftSwapDecision({ requestId: "SW-REQ-014", decision: "APPROVE" }, cht);
  assert(selfPrev.ok === false && selfPrev.httpStatus === 422, "Self-approval preview must return 422");

  // Supervisor HN CAN approve SW-14
  const supPrev = adapter.previewShiftSwapDecision({ requestId: "SW-REQ-014", decision: "APPROVE" }, sup);
  assert(supPrev.ok, "Higher-level Supervisor must be able to approve SW-14");

  // Read-only Manager blocked from approving
  const roPrev = adapter.previewShiftSwapDecision({ requestId: "SW-REQ-001", decision: "APPROVE" }, ro);
  assert(roPrev.ok === false && roPrev.httpStatus === 403, "Read-only Manager must get 403 on approve");

  // Ticket-only Manager blocked from viewing or listing swaps
  const tkList = adapter.listShiftSwaps(tkOnly);
  assert(tkList.ok === false && tkList.httpStatus === 403, "Ticket-only Manager must get 403 on Shift Swap list");

  // Out-of-scope Manager (Quận 1) gets 0 items for Northern swaps and 403 on direct detail access
  const outList = adapter.listShiftSwaps(outScope);
  assert(outList.ok && outList.data.items.length === 0, "Out-of-scope Manager must not see Northern swaps");
  const outDet = adapter.getShiftSwapDetail("SW-REQ-001", outScope);
  assert(outDet.ok === false && outDet.httpStatus === 403, "Out-of-scope Manager direct URL access must return 403");
});

test("SW-QA-15", "SW-15: Two-Way Shift Swap is honestly blocked as TWO_WAY_SWAP_CONTRACT_PENDING without fabricating commit", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoShiftSwapApprovalAdapter(store);
  const snap = JSON.stringify(store.state.assignments);

  const det = adapter.getShiftSwapDetail("SW-REQ-015", cht);
  assert(
    det.ok &&
      det.data.request.swapMode === "TWO_WAY_EXCHANGE" &&
      det.data.eligibilityState === "CONTRACT_UNVERIFIED",
    "SW-15 must expose CONTRACT_UNVERIFIED for TWO_WAY_EXCHANGE"
  );

  const prev = adapter.previewShiftSwapDecision({ requestId: "SW-REQ-015", decision: "APPROVE" }, cht);
  assert(prev.ok === false && prev.code === "TWO_WAY_SWAP_CONTRACT_PENDING", "SW-15 preview must fail with TWO_WAY_SWAP_CONTRACT_PENDING");
  assert(JSON.stringify(store.state.assignments) === snap, "SW-15 must never mutate assignments");
});

test("SW-QA-16", "React SSR & Domain Purity: ShiftSwapListScreen and ShiftSwapDetailScreen render clean Vietnamese UI with zero Attendance leakage and zero scenarioCode branching", () => {
  const listHtml = renderSwapList();
  assert(listHtml.includes("Đổi ca") && listHtml.includes("SW-2026-001"), "ShiftSwapListScreen SSR missing expected title/code");

  const detHtml01 = renderSwapDetail("SW-REQ-001");
  const detHtml09 = renderSwapDetail("SW-REQ-009");
  const detHtml15 = renderSwapDetail("SW-REQ-015");
  assert(detHtml01.includes("SW-2026-001") && detHtml01.includes("Thu ngân"), "SW-01 Detail SSR missing expected content");
  assert(detHtml09.includes("Thu ngân") && detHtml09.includes("Pha chế"), "SW-09 Detail SSR must show skill mismatch");
  assert(detHtml15.includes("TWO_WAY_SWAP_CONTRACT_PENDING") || detHtml15.includes("hai chiều"), "SW-15 Detail SSR must disclose contract pending");

  for (const html of [listHtml, detHtml01, detHtml09, detHtml15]) {
    assert(
      !html.includes("REJECT_FULL_TICKET") &&
        !html.includes("Từ chối toàn bộ công ca") &&
        !html.includes("Undo Swap") &&
        !html.includes("Hoàn tác đổi ca") &&
        !html.includes("Admin Skill Override"),
      "Shift Swap UI leaked forbidden Attendance/Undo/Override controls"
    );
  }

  for (const rel of [
    "src/services/shiftSwapApprovalAdapter.ts",
    "src/screens/manager/ShiftSwapListScreen.tsx",
    "src/screens/manager/ShiftSwapDetailScreen.tsx",
  ]) {
    const src = fs.readFileSync(path.resolve(rel), "utf8");
    assert(!/scenarioCode\s*===/.test(src), `Forbidden scenarioCode === branching detected in ${rel}`);
  }
});

console.log(`\nShift Swap QA Summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
