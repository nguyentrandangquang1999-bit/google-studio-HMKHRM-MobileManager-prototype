/**
 * HMK HRM Mobile — Executable QA Suite: PART F & PART G — Cross-Domain & Multi-Domain QC Controller (R1.2)
 * Scope: XDOM-01 through XDOM-08 + 104-Scenario Manifest Completeness + Automated Execution of All 104 Scenarios
 *        + Domain Reset Isolation (Preserving SC-01..SC-30) + Permission Domain Isolation + React SSR
 */

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { MANAGER_DEMO_PERSONAS } from "../src/data/managerDemoTickets";
import { getActiveManagerModules } from "../src/config/managerModules";
import { ManagerApprovalProvider } from "../src/context/ManagerApprovalContext";
import { MultiDomainApprovalProvider } from "../src/context/MultiDomainApprovalContext";
import { managerTicketApprovalAdapter } from "../src/services/managerTicketApprovalAdapter";
import { MultiDomainOperationalStore } from "../src/services/multiDomainApprovalStore";
import { LocalDemoShiftSwapApprovalAdapter } from "../src/services/shiftSwapApprovalAdapter";
import { LocalDemoSrcApprovalAdapter } from "../src/services/shiftRegistrationCancellationAdapter";
import { LocalDemoLeaveApprovalAdapter } from "../src/services/leaveApprovalAdapter";
import {
  buildCanonicalScenarioManifests,
  executeIsolatedQcScenarioVerification,
} from "../src/services/multiDomainQcControllerService";
import ManagerWorkspaceHub from "../src/screens/manager/ManagerWorkspaceHub";
import { ManagerQcControllerScreen } from "../src/screens/manager/ManagerQcControllerScreen";
import { QcGovernanceScreen } from "../src/screens/manager/qc/QcGovernanceScreen";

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
const tkOnly = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-ticket-only")!;
const empOnly = MANAGER_DEMO_PERSONAS.find((p) => p.id === "emp-only")!;

console.log("=== R1.2.3 CROSS-DOMAIN & DEDICATED QC CONTROLLER SUITE (XDOM-01..09 & 116 SCENARIOS) ===");

test("XDOM-QA-01", "116-Scenario Manifest Completeness: 30 SC + 17 SW + 18 SRC + 28 LV + 14 LVC + 9 XDOM = 116 canonical scenarios (104 baseline + 12 new FRS) with honest BA review status", () => {
  const store = new MultiDomainOperationalStore();
  const manifests = buildCanonicalScenarioManifests(store);

  assert(manifests.length === 116, `Expected 116 canonical scenarios, got ${manifests.length}`);
  assert(
    manifests.filter((m) => m.isBaselineR12Scenario).length === 104 &&
      manifests.filter((m) => !m.isBaselineR12Scenario).length === 12,
    "Expected 104 preserved baseline R1.2 scenarios and 12 new R1.2.3 FRS scenarios"
  );

  const countByDomain = (domain: string) => manifests.filter((m) => m.domain === domain).length;
  assert(countByDomain("ATTENDANCE") === 30, "ATTENDANCE must have 30 scenarios");
  assert(countByDomain("SHIFT_SWAP") === 17, "SHIFT_SWAP must have 17 scenarios");
  assert(countByDomain("SHIFT_REGISTRATION_CANCELLATION") === 18, "SRC must have 18 scenarios");
  assert(countByDomain("LEAVE_REQUEST") === 28, "LEAVE_REQUEST must have 28 scenarios");
  assert(countByDomain("LEAVE_CANCEL_REQUEST") === 14, "LEAVE_CANCEL_REQUEST must have 14 scenarios");
  assert(countByDomain("CROSS_DOMAIN") === 9, "CROSS_DOMAIN must have 9 scenarios");

  const nonAtt = manifests.filter((m) => m.domain !== "ATTENDANCE");
  assert(nonAtt.length === 86, "Expected 86 non-Attendance scenarios");
  for (const m of nonAtt) {
    assert(
      m.humanBaReviewStatus === "NOT_REVIEWED",
      `${m.scenarioId} must carry humanBaReviewStatus=NOT_REVIEWED, got ${m.humanBaReviewStatus}`
    );
  }
});

test("XDOM-QA-02", "XDOM-01..XDOM-09 Cross-Domain Chains: Leave->Swap Invalidation, Swap->Leave Ownership Block, Leave->Replacement->Cancel Non-Resuscitation, SRC->Publish/Approve/Reject Auto-Close, Missing-Both+R2 Cap, & 4-Domain Permission Isolation", () => {
  for (let i = 1; i <= 9; i++) {
    const code = `XDOM-0${i}`;
    const res = executeIsolatedQcScenarioVerification(code);
    assert(res.passed, `${code} failed verification: ${res.summaryVi}`);
    assert(res.assertionsChecked >= 2, `${code} must check at least 2 domain assertions`);
  }

  // Deep multi-step verification of XDOM-04: Leave Approve invalidates Swap -> Replacement assigned -> Leave Cancel Approve does NOT revive Swap or displace Replacement
  const store = new MultiDomainOperationalStore();
  const lvAdapter = new LocalDemoLeaveApprovalAdapter(store);
  const swAdapter = new LocalDemoShiftSwapApprovalAdapter(store);

  const pLv = lvAdapter.previewLeaveDecision({ requestId: "LV-XDOM-04", decision: "APPROVE" }, cht);
  assert(pLv.ok, "XDOM-04 leave preview must succeed");
  if (pLv.ok) {
    const cLv = lvAdapter.commitLeaveDecision(
      {
        requestId: "LV-XDOM-04",
        decision: "APPROVE",
        expectedVersion: pLv.data.expectedVersion,
        expectedBucketSignature: pLv.data.expectedBucketSignature,
        previewToken: pLv.data.previewToken,
      },
      cht
    );
    assert(cLv.ok, "XDOM-04 leave commit must succeed");
  }
  assert(
    store.state.shiftSwaps.find((s) => s.requestId === "SW-XDOM-04-OLD")!.status === "INVALIDATED_BY_LEAVE",
    "XDOM-04 step 1 must invalidate pending swap SW-XDOM-04-OLD"
  );

  store.qcAssignReplacementOnShift("SH-XDOM-04", "EMP-REPL-01", "CASHIER");
  const subCancel = lvAdapter.submitLeaveCancelForApprovedLeave({
    targetLeaveRequestId: "LV-XDOM-04",
    cancelRequestId: "LVC-XDOM-04-DEEP",
    cancelRequestCode: "LVC-2026-XD04-DEEP",
    cancelReason: "Xin hủy nghỉ phép sau khi đã có người thay thế",
  });
  assert(subCancel.ok, "XDOM-04 submit leave cancel must succeed");

  const pLvc = lvAdapter.previewLeaveCancelDecision({ cancelRequestId: "LVC-XDOM-04-DEEP", decision: "APPROVE" }, cht);
  assert(pLvc.ok, "XDOM-04 leave cancel preview must succeed");
  if (pLvc.ok) {
    const cLvc = lvAdapter.commitLeaveCancelDecision(
      {
        cancelRequestId: "LVC-XDOM-04-DEEP",
        decision: "APPROVE",
        expectedVersion: pLvc.data.expectedVersion,
        expectedTargetLeaveVersion: pLvc.data.expectedTargetLeaveVersion,
        expectedBucketSignature: pLvc.data.expectedBucketSignature,
        previewToken: pLvc.data.previewToken,
      },
      cht
    );
    assert(cLvc.ok && cLvc.data.cancelRequest.status === "APPROVED", "XDOM-04 leave cancel commit must succeed");
  }

  assert(
    store.state.shiftSwaps.find((s) => s.requestId === "SW-XDOM-04-OLD")!.status === "INVALIDATED_BY_LEAVE",
    "XDOM-04 approving Leave Cancellation MUST NOT revive invalidated Shift Swap"
  );
  assert(
    store.state.assignments.find((a) => a.assignmentId === "ASG-XDOM-04-OLD")!.status === "REMOVED_BY_LEAVE",
    "XDOM-04 approving Leave Cancellation MUST NOT auto-restore old ShiftAssignment"
  );
  const reviveAttempt = swAdapter.previewShiftSwapDecision({ requestId: "SW-XDOM-04-OLD", decision: "APPROVE" }, cht);
  assert(reviveAttempt.ok === false && reviveAttempt.httpStatus === 409, "XDOM-04 invalidated swap must remain closed");
});

test("XDOM-QA-03", "XDOM-08 Functional Domain Permission Isolation: Attendance-only Manager sees ONLY Attendance Ticket module and gets 403 across Shift Swap, SRC, Leave, and Leave Cancellation", () => {
  const tkModules = getActiveManagerModules(tkOnly.permission);
  assert(
    tkModules.length === 1 && tkModules[0].id === "attendance_ticket_approval",
    "Attendance-only Manager must see ONLY attendance_ticket_approval in App Quản lý"
  );

  const empModules = getActiveManagerModules(empOnly.permission);
  assert(empModules.length === 0, "Employee-only persona must see 0 Manager modules");

  const chtModules = getActiveManagerModules(cht.permission);
  assert(chtModules.length === 4, "Authorized CHT must see all 4 operational modules");

  const store = new MultiDomainOperationalStore();
  const swRes = new LocalDemoShiftSwapApprovalAdapter(store).listShiftSwaps(tkOnly);
  const srcRes = new LocalDemoSrcApprovalAdapter(store).listSrcRequests(tkOnly);
  const lvRes = new LocalDemoLeaveApprovalAdapter(store).listLeaveRequests(tkOnly);
  const lvcRes = new LocalDemoLeaveApprovalAdapter(store).listLeaveCancelRequests(tkOnly);

  assert(swRes.ok === false && swRes.httpStatus === 403, "Ticket-only Manager must get 403 on Shift Swap");
  assert(srcRes.ok === false && srcRes.httpStatus === 403, "Ticket-only Manager must get 403 on SRC");
  assert(lvRes.ok === false && lvRes.httpStatus === 403, "Ticket-only Manager must get 403 on Leave Request");
  assert(lvcRes.ok === false && lvcRes.httpStatus === 403, "Ticket-only Manager must get 403 on Leave Cancel");
});

test("XDOM-QA-04", "Full 116-Scenario Automated Verification Batch: All 116 canonical scenarios execute cleanly with 0 failures and SW-15 classified as CONTRACT_PENDING_GUARD_PASS", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const store = new MultiDomainOperationalStore();
  const manifests = buildCanonicalScenarioManifests(store);

  const failures: string[] = [];
  for (const m of manifests) {
    const r = executeIsolatedQcScenarioVerification(m.scenarioId);
    if (!r.passed) {
      failures.push(`${m.scenarioId}: ${r.summaryVi}`);
    }
    if (m.scenarioId === "SW-15") {
      assert(
        r.resultClassification === "CONTRACT_PENDING_GUARD_PASS",
        `SW-15 must classify strictly as CONTRACT_PENDING_GUARD_PASS, got ${r.resultClassification}`
      );
    }
  }
  assert(failures.length === 0, `116-scenario batch had failures:\n${failures.join("\n")}`);
});

test("XDOM-QA-05", "Domain Reset & Scenario Reset Isolation: Resetting Shift Swap / SRC / Leave / Cross-Domain NEVER resets Attendance SC-01..SC-30 state, and Before/After Diff reflects mutations accurately", () => {
  managerTicketApprovalAdapter.resetDemoData();
  const sc01Commit = managerTicketApprovalAdapter.commitManagerTicketDecision(
    { ticketId: "TK-MGR-001", expectedVersion: 1, decisionCode: "APPROVE" },
    cht
  );
  assert(sc01Commit.ok && sc01Commit.data.ticket.status === "APPROVED", "SC-01 approve setup failed");

  const store = new MultiDomainOperationalStore();
  const swAdapter = new LocalDemoShiftSwapApprovalAdapter(store);

  const detBefore = swAdapter.getShiftSwapDetail("SW-REQ-001", cht);
  assert(detBefore.ok, "SW-REQ-001 detail must load");
  const prev = swAdapter.previewShiftSwapDecision({ requestId: "SW-REQ-001", decision: "APPROVE" }, cht);
  assert(prev.ok, "SW-REQ-001 preview must succeed");
  if (prev.ok) {
    swAdapter.commitShiftSwapDecision(
      {
        requestId: "SW-REQ-001",
        decision: "APPROVE",
        expectedVersion: prev.data.expectedVersion,
        expectedSourceAssignmentId: prev.data.expectedSourceAssignmentId,
        expectedRecipientEmployeeId: prev.data.expectedRecipientEmployeeId,
        previewToken: prev.data.previewToken,
      },
      cht
    );
  }

  const diffAfterCommit = store.getBeforeAfterDiffRows("SW-REQ-001");
  assert(diffAfterCommit.some((r) => r.changed), "Before/After diff must detect changed fields after SW-01 commit");

  store.resetDomain("SHIFT_SWAP");
  assert(
    store.state.shiftSwaps.find((s) => s.requestId === "SW-REQ-001")!.status === "WAITING_MANAGER",
    "resetDomain('SHIFT_SWAP') must restore SW-REQ-001 to WAITING_MANAGER"
  );
  store.resetAllMultiDomainData();

  const sc01AfterReset = managerTicketApprovalAdapter.getManagerTicketDetail("TK-MGR-001", cht);
  assert(
    sc01AfterReset.ok && sc01AfterReset.data.ticket.status === "APPROVED",
    "Resetting Multi-Domain stores MUST NOT reset or wipe Attendance SC-01..SC-30 state"
  );

  managerTicketApprovalAdapter.resetDemoData();
});

test("XDOM-QA-06", "React SSR: ManagerWorkspaceHub & ManagerQcControllerScreen render all 4 operational groups and 104-scenario QC Controller cleanly", () => {
  const hubHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ["/manager"] },
      React.createElement(
        ManagerApprovalProvider,
        null,
        React.createElement(
          MultiDomainApprovalProvider,
          null,
          React.createElement(ManagerWorkspaceHub)
        )
      )
    )
  );
  assert(
    hubHtml.includes("Phê duyệt chấm công") &&
      hubHtml.includes("Phê duyệt lịch làm việc") &&
      hubHtml.includes("Phê duyệt nghỉ phép") &&
      hubHtml.includes("Đổi ca") &&
      hubHtml.includes("Hủy đăng ký ca") &&
      hubHtml.includes("Duyệt nghỉ phép"),
    "ManagerWorkspaceHub SSR must render all 3 domain groups and 4 operational modules for CHT"
  );

  const qcHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ["/manager/qc"] },
      React.createElement(
        ManagerApprovalProvider,
        null,
        React.createElement(
          MultiDomainApprovalProvider,
          null,
          React.createElement(ManagerQcControllerScreen)
        )
      )
    )
  );
  const govHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ["/manager/qc/governance"] },
      React.createElement(
        ManagerApprovalProvider,
        null,
        React.createElement(
          MultiDomainApprovalProvider,
          null,
          React.createElement(QcGovernanceScreen)
        )
      )
    )
  );
  assert(
    qcHtml.includes("Trung tâm Kiểm thử Nghiệp vụ") &&
      qcHtml.includes("116 kịch bản") &&
      qcHtml.includes("QC Duyệt Đổi ca") &&
      govHtml.includes("INDEPENDENT_BA_ACCEPTANCE = NOT_GRANTED"),
    "QC Hub & Governance SSR must render dynamic 116-scenario summary, dedicated domain cards, and honest NOT_GRANTED status"
  );
});

console.log(`\nCross-Domain & QC Controller QA Summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
