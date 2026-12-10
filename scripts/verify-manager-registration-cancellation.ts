/**
 * HMK HRM Mobile — Executable QA Suite: MODULE B — Shift Registration Cancellation (R1.2)
 * Scope: SRC-01 through SRC-15 + Official vs Probation Slot Accounting + Skill Bucket Isolation
 *        + 4 Distinct Terminal States + Mandatory Distinction Copy + React SSR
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
  LocalDemoSrcApprovalAdapter,
  MANDATORY_SRC_DISTINCTION_COPY_VI,
} from "../src/services/shiftRegistrationCancellationAdapter";
import { ShiftCancellationListScreen } from "../src/screens/manager/ShiftCancellationListScreen";
import { ShiftCancellationDetailScreen } from "../src/screens/manager/ShiftCancellationDetailScreen";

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

function renderSrcList(): string {
  return renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ["/manager/approvals/shift-cancellations"] },
      React.createElement(
        ManagerApprovalProvider,
        null,
        React.createElement(
          MultiDomainApprovalProvider,
          null,
          React.createElement(ShiftCancellationListScreen)
        )
      )
    )
  );
}

function renderSrcDetail(requestId: string): string {
  return renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: [`/manager/approvals/shift-cancellations/${requestId}`] },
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
              path: "/manager/approvals/shift-cancellations/:requestId",
              element: React.createElement(ShiftCancellationDetailScreen),
            })
          )
        )
      )
    )
  );
}

console.log("=== R1.2 MODULE B: SHIFT REGISTRATION CANCELLATION QA SUITE (SRC-01..SRC-15) ===");

test("SRC-QA-01", "SRC-01 & SRC-02: Official Employee SRC Approval releases +1 availableSlots for exact skill bucket while ShiftInstance stays PENDING_APPROVAL", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoSrcApprovalAdapter(store);

  const shiftBefore = store.state.shifts.find((s) => s.shiftInstanceId === "SH-SRC-01")!;
  const bucketBefore = { ...shiftBefore.skillQuotas.CASHIER };
  assert(shiftBefore.publishState === "PENDING_APPROVAL", "SH-SRC-01 must start PENDING_APPROVAL");

  const prev = adapter.previewSrcDecision({ requestId: "SRC-REQ-001", decision: "APPROVE" }, cht);
  assert(prev.ok, "SRC-01 preview must succeed");
  assert(prev.data.mandatoryDistinctionNoticeVi === MANDATORY_SRC_DISTINCTION_COPY_VI, "Preview must carry mandatory distinction copy");

  const com = adapter.commitSrcDecision(
    {
      requestId: "SRC-REQ-001",
      decision: "APPROVE",
      expectedVersion: prev.data.expectedVersion,
      expectedRegistrationId: prev.data.expectedRegistrationId,
      expectedShiftInstanceId: prev.data.expectedShiftInstanceId,
      previewToken: prev.data.previewToken,
    },
    cht
  );
  assert(com.ok && com.data.request.status === "APPROVED", "SRC-01 must transition to APPROVED");
  assert(com.data.registration.status === "REJECTED", "Underlying ShiftRegistration must transition to REJECTED");
  assert(com.data.shift.publishState === "PENDING_APPROVAL", "ShiftInstance MUST NOT be cancelled when cancelling employee registration");
  assert(com.data.skillBucket.availableSlots === bucketBefore.availableSlots + 1, "Official slot release must increment availableSlots by +1");
  assert(com.data.skillBucket.officialHeldCount === bucketBefore.officialHeldCount - 1, "officialHeldCount must decrement by 1");
});

test("SRC-QA-02", "SRC-09: Probation Employee SRC Approval does NOT increment official availableSlots (delta = 0)", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoSrcApprovalAdapter(store);

  const shiftBefore = store.state.shifts.find((s) => s.shiftInstanceId === "SH-SRC-09")!;
  const bucketBefore = { ...shiftBefore.skillQuotas.CASHIER };

  const prev = adapter.previewSrcDecision({ requestId: "SRC-REQ-009", decision: "APPROVE" }, cht);
  assert(prev.ok, "SRC-09 preview must succeed");

  const com = adapter.commitSrcDecision(
    {
      requestId: "SRC-REQ-009",
      decision: "APPROVE",
      expectedVersion: prev.data.expectedVersion,
      expectedRegistrationId: prev.data.expectedRegistrationId,
      expectedShiftInstanceId: prev.data.expectedShiftInstanceId,
      previewToken: prev.data.previewToken,
    },
    cht
  );
  assert(com.ok && com.data.request.status === "APPROVED", "SRC-09 must transition to APPROVED");
  assert(com.data.registration.status === "REJECTED", "Probation registration must transition to REJECTED");
  assert(com.data.skillBucket.availableSlots === bucketBefore.availableSlots, "Probation cancellation must NOT increment official availableSlots");
  assert(com.data.skillBucket.probationPendingCount === bucketBefore.probationPendingCount - 1, "probationPendingCount must decrement by 1");
});

test("SRC-QA-03", "SRC-03: Manager Reject requires reason and keeps ShiftRegistration PENDING with slot held", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoSrcApprovalAdapter(store);
  const shiftBefore = JSON.stringify(store.state.shifts.find((s) => s.shiftInstanceId === "SH-SRC-03"));

  const prev = adapter.previewSrcDecision({ requestId: "SRC-REQ-003", decision: "REJECT" }, cht);
  assert(prev.ok, "SRC-03 reject preview must succeed");

  const missingReason = adapter.commitSrcDecision(
    {
      requestId: "SRC-REQ-003",
      decision: "REJECT",
      expectedVersion: prev.data.expectedVersion,
      expectedRegistrationId: prev.data.expectedRegistrationId,
      expectedShiftInstanceId: prev.data.expectedShiftInstanceId,
      previewToken: prev.data.previewToken,
      managerNote: "",
    },
    cht
  );
  assert(missingReason.ok === false && missingReason.httpStatus === 422, "SRC Reject without reason must fail 422");

  const validReject = adapter.commitSrcDecision(
    {
      requestId: "SRC-REQ-003",
      decision: "REJECT",
      expectedVersion: prev.data.expectedVersion,
      expectedRegistrationId: prev.data.expectedRegistrationId,
      expectedShiftInstanceId: prev.data.expectedShiftInstanceId,
      previewToken: prev.data.previewToken,
      managerNote: "Cửa hàng đang thiếu Thu ngân sáng thứ Bảy",
    },
    cht
  );
  assert(validReject.ok && validReject.data.request.status === "REJECTED", "SRC-03 must transition to REJECTED");
  if (validReject.ok) {
    assert(validReject.data.registration.status === "PENDING", "Rejected SRC must keep underlying ShiftRegistration PENDING");
  }
  assert(JSON.stringify(store.state.shifts.find((s) => s.shiftInstanceId === "SH-SRC-03")) === shiftBefore, "Rejected SRC must keep held slot unchanged");
});

test("SRC-QA-04", "SRC-04..SRC-08 & SRC-15: 4 Distinct Terminal States (APPROVED, REJECTED, WITHDRAWN, AUTO_REJECTED) and Duplicate / Resubmission New ID Lifecycle", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoSrcApprovalAdapter(store);

  const expectedStates: Array<[string, string]> = [
    ["SRC-REQ-004", "APPROVED"],
    ["SRC-REQ-005", "REJECTED"],
    ["SRC-REQ-006", "WITHDRAWN"],
    ["SRC-REQ-007", "AUTO_REJECTED"],
    ["SRC-REQ-008", "AUTO_REJECTED"],
  ];

  for (const [id, status] of expectedStates) {
    const det = adapter.getSrcDetail(id, cht);
    assert(det.ok && det.data.request.status === status && !det.data.canManagerAct, `${id} must be terminal ${status} and read-only`);
  }

  // SRC-08: Registration already became Assignment — existing Assignment NEVER rolled back
  const asg08 = store.state.assignments.find((a) => a.shiftInstanceId === "SH-SRC-08");
  if (asg08) {
    assert(asg08.status === "ACTIVE", "Existing ShiftAssignment on SRC-08 must remain ACTIVE");
  }

  // SRC-15: Duplicate submission while PENDING fails 409; after withdraw, resubmission creates a brand new requestId
  const dup = adapter.submitEmployeeSrcRequest({ registrationId: "REG-SRC-15", reason: "Gửi trùng" });
  assert(dup.ok === false && dup.httpStatus === 409, "Duplicate pending SRC submission must fail 409");
  const wd = adapter.employeeWithdrawPendingSrc("SRC-REQ-015");
  assert(wd.ok && wd.data.status === "WITHDRAWN", "Withdraw SRC-15 must succeed");
  const resub = adapter.submitEmployeeSrcRequest({ registrationId: "REG-SRC-15", reason: "Gửi lại sau thu hồi" });
  assert(
    resub.ok && resub.data.requestId !== "SRC-REQ-015" && resub.data.previousWithdrawnRequestId === "SRC-REQ-015",
    "Resubmitted SRC must create a brand new requestId referencing previousWithdrawnRequestId"
  );
});

test("SRC-QA-10", "SRC-10 & SRC-14: Multi-Skill Shift Bucket Isolation (BARISTA +1 only, other skills untouched) & RECURRING_SHIFT Single-Instance Provenance", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoSrcApprovalAdapter(store);

  const quotasBefore = JSON.parse(
    JSON.stringify(store.state.shifts.find((s) => s.shiftInstanceId === "SH-SRC-10")!.skillQuotas)
  );
  const prev10 = adapter.previewSrcDecision({ requestId: "SRC-REQ-010", decision: "APPROVE" }, cht);
  assert(prev10.ok, "SRC-10 preview must succeed");
  if (prev10.ok) {
    const com10 = adapter.commitSrcDecision(
      {
        requestId: "SRC-REQ-010",
        decision: "APPROVE",
        expectedVersion: prev10.data.expectedVersion,
        expectedRegistrationId: prev10.data.expectedRegistrationId,
        expectedShiftInstanceId: prev10.data.expectedShiftInstanceId,
        previewToken: prev10.data.previewToken,
      },
      cht
    );
    assert(com10.ok, "SRC-10 commit must succeed");
  }

  const quotasAfter = store.state.shifts.find((s) => s.shiftInstanceId === "SH-SRC-10")!.skillQuotas;
  assert(quotasAfter.BARISTA.availableSlots === quotasBefore.BARISTA.availableSlots + 1, "BARISTA availableSlots must increment by +1");
  assert(
    quotasAfter.CASHIER.availableSlots === quotasBefore.CASHIER.availableSlots &&
      quotasAfter.SALES_ADVISOR.availableSlots === quotasBefore.SALES_ADVISOR.availableSlots,
    "Non-target skill buckets CASHIER and SALES_ADVISOR must remain untouched"
  );

  // SRC-14: RECURRING_SHIFT provenance
  const det14 = adapter.getSrcDetail("SRC-REQ-014", cht);
  assert(
    det14.ok && det14.data.registration.origin === "RECURRING_SHIFT" && Boolean(det14.data.registration.recurringSeriesId),
    "SRC-14 must expose RECURRING_SHIFT origin and recurringSeriesId"
  );
});

test("SRC-QA-11", "SRC-11, SRC-12, SRC-13: RBAC / Self-Approval / Scope Guards & Concurrent Withdraw / Shift Publish Race Conditions", () => {
  const store = new MultiDomainOperationalStore();
  const adapter = new LocalDemoSrcApprovalAdapter(store);

  // SRC-11: Self-approval blocked for CHT, allowed for Supervisor
  const selfPrev = adapter.previewSrcDecision({ requestId: "SRC-REQ-011", decision: "APPROVE" }, cht);
  assert(selfPrev.ok === false && selfPrev.httpStatus === 422, "CHT self-approval on SRC-11 must fail 422");
  const supPrev = adapter.previewSrcDecision({ requestId: "SRC-REQ-011", decision: "APPROVE" }, sup);
  assert(supPrev.ok, "Supervisor must be able to approve SRC-11");

  const tkList = adapter.listSrcRequests(tkOnly);
  assert(tkList.ok === false && tkList.httpStatus === 403, "Ticket-only Manager must get 403 on SRC list");
  const outDet = adapter.getSrcDetail("SRC-REQ-001", outScope);
  assert(outDet.ok === false && outDet.httpStatus === 403, "Out-of-scope Manager must get 403 on SRC detail");

  // SRC-12: Employee withdraws while Manager holds preview -> 409, status stays WITHDRAWN (never REJECTED)
  const prev12 = adapter.previewSrcDecision({ requestId: "SRC-REQ-012", decision: "APPROVE" }, cht);
  assert(prev12.ok, "SRC-12 preview must succeed");
  adapter.employeeWithdrawPendingSrc("SRC-REQ-012");
  if (prev12.ok) {
    const com12 = adapter.commitSrcDecision(
      {
        requestId: "SRC-REQ-012",
        decision: "APPROVE",
        expectedVersion: prev12.data.expectedVersion,
        expectedRegistrationId: prev12.data.expectedRegistrationId,
        expectedShiftInstanceId: prev12.data.expectedShiftInstanceId,
        previewToken: prev12.data.previewToken,
      },
      cht
    );
    assert(com12.ok === false && com12.httpStatus === 409, "Commit after employee withdrawal must fail 409");
  }
  assert(store.state.srcRequests.find((r) => r.requestId === "SRC-REQ-012")!.status === "WITHDRAWN", "Status must stay WITHDRAWN");

  // SRC-13: Shift publishes while Manager holds preview -> AUTO_REJECTED + 409
  const prev13 = adapter.previewSrcDecision({ requestId: "SRC-REQ-013", decision: "APPROVE" }, cht);
  assert(prev13.ok, "SRC-13 preview must succeed");
  const closedCount = adapter.systemPublishShiftAndAutoCloseSrc("SH-SRC-13");
  assert(closedCount >= 1, "Publishing SH-SRC-13 must auto-close SRC-REQ-013");
  if (prev13.ok) {
    const com13 = adapter.commitSrcDecision(
      {
        requestId: "SRC-REQ-013",
        decision: "APPROVE",
        expectedVersion: prev13.data.expectedVersion,
        expectedRegistrationId: prev13.data.expectedRegistrationId,
        expectedShiftInstanceId: prev13.data.expectedShiftInstanceId,
        previewToken: prev13.data.previewToken,
      },
      cht
    );
    assert(com13.ok === false && com13.httpStatus === 409, "Commit after shift publication must fail 409");
  }
});

test("SRC-QA-16", "React SSR & Domain Purity: Mandatory distinction callout rendered visibly and zero scenarioCode branching", () => {
  const listHtml = renderSrcList();
  const detHtml01 = renderSrcDetail("SRC-REQ-001");
  const detHtml06 = renderSrcDetail("SRC-REQ-006");

  assert(listHtml.includes(MANDATORY_SRC_DISTINCTION_COPY_VI), "SRC List must display mandatory distinction callout");
  assert(detHtml01.includes(MANDATORY_SRC_DISTINCTION_COPY_VI), "SRC Detail must display mandatory distinction callout");
  assert(detHtml06.includes("NV đã thu hồi"), "SRC-06 Detail must display distinct WITHDRAWN label");

  for (const rel of [
    "src/services/shiftRegistrationCancellationAdapter.ts",
    "src/screens/manager/ShiftCancellationListScreen.tsx",
    "src/screens/manager/ShiftCancellationDetailScreen.tsx",
  ]) {
    const src = fs.readFileSync(path.resolve(rel), "utf8");
    assert(!/scenarioCode\s*===/.test(src), `Forbidden scenarioCode === branching detected in ${rel}`);
  }
});

console.log(`\nShift Registration Cancellation QA Summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
