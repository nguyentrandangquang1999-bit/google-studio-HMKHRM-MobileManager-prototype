/**
 * HMK HRM — Manager Approval Suite
 * Deep Domain Review Verification: SW-10 -> SW-15 (R1.3.4)
 */

import "./_setupJsdomEnv";
import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { ManagerApprovalProvider, useManagerApproval } from "@/context/ManagerApprovalContext";
import { MultiDomainApprovalProvider } from "@/context/MultiDomainApprovalContext";
import { ShiftSwapDetailScreen } from "@/screens/manager/ShiftSwapDetailScreen";
import { LeaveRequestDetailScreen } from "@/screens/manager/LeaveRequestDetailScreen";
import {
  MultiDomainOperationalStore,
  multiDomainApprovalStore,
} from "@/services/multiDomainApprovalStore";
import { LocalDemoShiftSwapApprovalAdapter } from "@/services/shiftSwapApprovalAdapter";
import { executeIsolatedQcScenarioVerification } from "@/services/multiDomainQcControllerService";
import { clearAllPersistedQcReviewStorage } from "@/services/qcReviewPersistenceService";
import { MANAGER_DEMO_PERSONAS } from "@/data/managerDemoTickets";

const cht = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-cht-nt")!;
const sup = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-sup-hn")!;
const ticketOnly = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-ticket-only")!;
const outOfScope = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-out-of-scope")!;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

interface MountedRouterHarness {
  container: HTMLDivElement;
  byTestId: (id: string) => HTMLElement | null;
  byExactButton: (label: string) => HTMLButtonElement | null;
  byTextButton: (label: string) => HTMLButtonElement | null;
  click: (el: HTMLElement | null, desc: string) => void;
  setTextareaValue: (val: string) => void;
  navigateTo: (path: string) => void;
  setPersonaId: (personaId: string) => void;
  getPath: () => string;
  cleanup: () => void;
}

function mountManagerRouter(initialPath: string): MountedRouterHarness {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let root: Root | null = null;
  let currentPath = initialPath;
  let navFn: ((to: string) => void) | null = null;
  let personaFn: ((id: string) => void) | null = null;

  const Probe: React.FC = () => {
    const loc = useLocation();
    const nav = useNavigate();
    const { setActivePersonaById } = useManagerApproval();
    currentPath = loc.pathname;
    navFn = (to: string) => nav(to);
    personaFn = (id: string) => setActivePersonaById(id);
    return null;
  };

  act(() => {
    root = createRoot(container);
    root.render(
      React.createElement(
        MemoryRouter,
        { initialEntries: [initialPath] },
        React.createElement(
          ManagerApprovalProvider,
          null,
          React.createElement(
            MultiDomainApprovalProvider,
            null,
            React.createElement(Probe),
            React.createElement(
              Routes,
              null,
              React.createElement(Route, {
                path: "/manager/approvals/shift-swaps/:requestId",
                element: React.createElement(ShiftSwapDetailScreen),
              }),
              React.createElement(Route, {
                path: "/manager/approvals/leaves/:requestId",
                element: React.createElement(LeaveRequestDetailScreen),
              })
            )
          )
        )
      )
    );
  });

  return {
    container,
    byTestId: (id) => container.querySelector(`[data-testid="${id}"]`),
    byExactButton: (label) => {
      const buttons = Array.from(container.querySelectorAll("button"));
      return (
        (buttons.find((b) => (b.textContent ?? "").trim() === label) as
          | HTMLButtonElement
          | undefined) ?? null
      );
    },
    byTextButton: (label) => {
      const buttons = Array.from(container.querySelectorAll("button"));
      return (
        (buttons.find((b) => (b.textContent ?? "").trim().includes(label)) as
          | HTMLButtonElement
          | undefined) ?? null
      );
    },
    click: (el, desc) => {
      if (!el) throw new Error(`Element not found for click: ${desc}`);
      act(() => {
        el.click();
      });
    },
    setTextareaValue: (val) => {
      const ta = container.querySelector("textarea") as HTMLTextAreaElement | null;
      if (!ta) throw new Error("Textarea not found");
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype,
        "value"
      )?.set;
      act(() => {
        setter?.call(ta, val);
        ta.dispatchEvent(new Event("input", { bubbles: true }));
      });
    },
    navigateTo: (path) => {
      if (!navFn) throw new Error("Router probe not mounted");
      act(() => {
        navFn!(path);
      });
    },
    setPersonaId: (personaId) => {
      if (!personaFn) throw new Error("Persona probe not mounted");
      act(() => {
        personaFn!(personaId);
      });
    },
    getPath: () => currentPath,
    cleanup: () => {
      act(() => {
        root?.unmount();
      });
      container.remove();
    },
  };
}

let passed = 0;
let failed = 0;

function runSuite(id: string, title: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`PASS [${id}] ${title}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL [${id}] ${title}`);
    console.error(err instanceof Error ? err.stack ?? err.message : String(err));
  }
}

function resetEnv(): void {
  multiDomainApprovalStore.resetAllMultiDomainData();
  clearAllPersistedQcReviewStorage();
}

// =========================================================================
// SUITE 1: SW-10 Schedule Conflict Context & SW-11 Leave Conflict Context
// =========================================================================
runSuite(
  "SW-R134-01",
  "SW-10 Schedule Conflict Context & SW-11 Leave Conflict Context with Strict Scope Protection",
  () => {
    resetEnv();
    const harness = mountManagerRouter("/manager/approvals/shift-swaps/SW-REQ-010");
    try {
      const conflictCtx = harness.byTestId("swap-schedule-conflict-context");
      assert(conflictCtx !== null, "SW-10 must render swap-schedule-conflict-context in top card");
      const conflictText = conflictCtx.textContent ?? "";
      assert(conflictText.includes("Ca Giữa Ngày"), `SW-10 must show conflict shift name, got: ${conflictText}`);
      assert(conflictText.includes("25/11/2026"), `SW-10 must show conflict work date, got: ${conflictText}`);
      assert(conflictText.includes("10:00–18:00"), `SW-10 must show conflict time range, got: ${conflictText}`);
      assert(conflictText.includes("HMK Nguyễn Trãi"), `SW-10 must show conflict branch, got: ${conflictText}`);
      assert(!conflictText.includes("SH-SW-10-CONFLICT"), "SW-10 operational card must not leak raw shiftInstanceId");

      const expandBtn = harness.byTextButton("Xem chi tiết điều kiện");
      assert(expandBtn !== null, "SW-10 must have 'Xem chi tiết điều kiện' toggle");
      harness.click(expandBtn, "Expand SW-10 eligibility checks");
      const topCard = harness.byTestId("compact-eligibility-summary-card");
      const topText = topCard?.textContent ?? "";
      assert(
        topText.includes("Ca Giữa Ngày") && topText.includes("10:00–18:00"),
        "SW-10 expanded eligibility checks must show conflict shift name and time range"
      );

      const approveBtn = harness.byExactButton("Duyệt đổi ca");
      const rejectBtn = harness.byExactButton("Từ chối");
      assert(approveBtn?.disabled === true, "SW-10 Approve button must be disabled");
      assert(rejectBtn && !rejectBtn.disabled, "SW-10 Reject button must remain enabled for authorized CHT");

      harness.click(rejectBtn, "Open SW-10 reject sheet");
      harness.setTextareaValue("Người nhận bị trùng ca giữa ngày 25/11.");
      harness.click(harness.byTestId("decision-sheet-confirm-btn"), "Confirm SW-10 reject");
      assert(
        multiDomainApprovalStore.state.assignments.find((a) => a.assignmentId === "ASG-SW-10")
          ?.employeeId === "EMP-A01",
        "SW-10 Reject must NOT mutate Assignment Ownership"
      );
      assert(
        multiDomainApprovalStore.state.assignments.find(
          (a) => a.assignmentId === "ASG-SW-10-OVERLAP"
        )?.employeeId === "EMP-OVERLAP",
        "SW-10 Reject must NOT mutate conflicting assignment"
      );

      // SW-10 Out-of-scope conflict branch masking (isolated store)
      const isoStore = new MultiDomainOperationalStore();
      const isoAdapter = new LocalDemoShiftSwapApprovalAdapter(isoStore);
      const conflictSh = isoStore.state.shifts.find(
        (s) => s.shiftInstanceId === "SH-SW-10-CONFLICT"
      )!;
      conflictSh.branchId = "br-q1";
      conflictSh.branchName = "HMK Quận 1";
      const maskedDet = isoAdapter.getShiftSwapDetail("SW-REQ-010", cht);
      assert(maskedDet.ok, "SW-10 detail should still load for CHT when source shift is in-scope");
      assert(
        maskedDet.data.scheduleConflictContext === null,
        "Out-of-scope conflicting shift must NOT expose scheduleConflictContext metadata"
      );
      const overlapCheck = maskedDet.data.validationChecks.find(
        (c) => c.code === "NO_SCHEDULE_OVERLAP"
      );
      assert(overlapCheck && !overlapCheck.passed, "Overlap guard must still block when conflict is at another branch");
      assert(
        !overlapCheck.detailVi.includes("HMK Quận 1") &&
          overlapCheck.detailVi.includes("ngoài phạm vi hiển thị"),
        `Out-of-scope conflict must mask branch name, got: ${overlapCheck.detailVi}`
      );

      // SW-11 Mounted UI & Scoped Leave Link
      resetEnv();
      harness.navigateTo("/manager/approvals/shift-swaps/SW-REQ-011");
      const sw11TopText =
        harness.byTestId("compact-eligibility-summary-card")?.textContent ?? "";
      assert(
        sw11TopText.includes(
          "Người nhận có đơn nghỉ phép đã duyệt trùng với khung giờ ca này."
        ),
        `SW-11 must show refined leave conflict wording, got: ${sw11TopText}`
      );
      const leaveCtx = harness.byTestId("swap-leave-conflict-context");
      assert(leaveCtx !== null, "SW-11 must render swap-leave-conflict-context");
      assert(
        (leaveCtx.textContent ?? "").includes("LV-2026-SW11"),
        "SW-11 must display related leave request code LV-2026-SW11"
      );
      const leaveLink = harness.byTestId("swap-leave-conflict-link");
      assert(leaveLink !== null, "Authorized CHT with canViewLeaveRequests must see leave detail link");
      harness.click(leaveLink, "Navigate to SW-11 conflicting leave detail");
      assert(
        harness.getPath() === "/manager/approvals/leaves/LV-SUP-SW11",
        `Clicking SW-11 leave link must navigate to /manager/approvals/leaves/LV-SUP-SW11, got ${harness.getPath()}`
      );
      assert(
        (harness.container.textContent ?? "").includes("LV-2026-SW11"),
        "Leave detail screen must render LV-2026-SW11 after navigation"
      );

      // SW-11 Data Visibility Protection (no canViewLeaveRequests -> no link & no code leak)
      const noLeaveActor = {
        ...cht,
        permission: {
          ...cht.permission,
          canViewLeaveRequests: false,
        },
      };
      const isoStore2 = new MultiDomainOperationalStore();
      const isoAdapter2 = new LocalDemoShiftSwapApprovalAdapter(isoStore2);
      const restrictedSw11 = isoAdapter2.getShiftSwapDetail("SW-REQ-011", noLeaveActor);
      assert(restrictedSw11.ok, "Actor with shift-swap permission should still view SW-11");
      assert(
        restrictedSw11.data.leaveConflictContext?.canOpenDetail === false &&
          restrictedSw11.data.leaveConflictContext?.detailRoute === null &&
          restrictedSw11.data.leaveConflictContext?.requestCode === null,
        "Actor without canViewLeaveRequests must NOT get leave detail route or requestCode"
      );
    } finally {
      harness.cleanup();
    }
  }
);

// =========================================================================
// SUITE 2: SW-12 Cutoff & Lifecycle, SW-13 Preserved Behavior, SW-14 Anti Self-Approval
// =========================================================================
runSuite(
  "SW-R134-02",
  "SW-12 Swap Cutoff & Lifecycle, SW-13 Preserved Happy+Conflict Behavior, SW-14 Anti Self-Approval",
  () => {
    const isoStore = new MultiDomainOperationalStore();
    const isoAdapter = new LocalDemoShiftSwapApprovalAdapter(isoStore);
    const sw12Det = isoAdapter.getShiftSwapDetail("SW-REQ-012", cht);
    assert(sw12Det.ok, "SW-12 detail must load");
    assert(
      sw12Det.data.request.status === "WAITING_MANAGER",
      "SW-12 must stay WAITING_MANAGER (no unauthorized auto-EXPIRED)"
    );
    assert(
      sw12Det.data.businessClockDisplayVi === "14/11/2026 05:30",
      `SW-12 Scenario Evaluation Time must be 14/11/2026 05:30, got ${sw12Det.data.businessClockDisplayVi}`
    );
    assert(
      sw12Det.data.timeFencePolicyLabelVi.includes("14/11/2026 04:00"),
      `SW-12 Cutoff must be 14/11/2026 04:00, got ${sw12Det.data.timeFencePolicyLabelVi}`
    );

    const checkAtClock = (iso: string): boolean => {
      const s = new MultiDomainOperationalStore();
      const r = s.state.shiftSwaps.find((x) => x.requestId === "SW-REQ-012")!;
      r.simulatedBusinessClockIso = iso;
      const a = new LocalDemoShiftSwapApprovalAdapter(s);
      const d = a.getShiftSwapDetail("SW-REQ-012", cht);
      assert(d.ok, "Detail must load at custom clock");
      const tf = d.data.validationChecks.find((c) => c.code === "TIME_FENCE");
      return Boolean(tf?.passed);
    };
    assert(checkAtClock("2026-11-14T03:59:00+07:00") === true, "SW-12 at 03:59 must pass TIME_FENCE");
    assert(checkAtClock("2026-11-14T04:00:00+07:00") === true, "SW-12 at 04:00 exact boundary must pass TIME_FENCE");
    assert(checkAtClock("2026-11-14T04:01:00+07:00") === false, "SW-12 at 04:01 must fail TIME_FENCE");
    assert(checkAtClock("2026-11-14T05:30:00+07:00") === false, "SW-12 at 05:30 must fail TIME_FENCE");

    const rejPrev = isoAdapter.previewShiftSwapDecision(
      { requestId: "SW-REQ-012", decision: "REJECT" },
      cht
    );
    assert(rejPrev.ok, "SW-12 Reject preview must succeed under current lifecycle");
    const rejCommit = isoAdapter.commitShiftSwapDecision(
      {
        requestId: "SW-REQ-012",
        decision: "REJECT",
        expectedVersion: rejPrev.data.expectedVersion,
        expectedSourceAssignmentId: rejPrev.data.expectedSourceAssignmentId,
        expectedRecipientEmployeeId: rejPrev.data.expectedRecipientEmployeeId,
        previewToken: rejPrev.data.previewToken,
        managerNote: "Đóng đơn do đã quá mốc khóa đổi ca.",
      },
      cht
    );
    assert(rejCommit.ok, "SW-12 Reject commit must succeed");
    assert(
      isoStore.state.assignments.find((a) => a.assignmentId === "ASG-SW-12")?.employeeId ===
        "EMP-A01",
      "SW-12 Reject must preserve EMP-A01 owner"
    );

    // SW-13 Preserved Happy-Path UI + 409 Concurrency Guard
    resetEnv();
    const harness = mountManagerRouter("/manager/approvals/shift-swaps/SW-REQ-013");
    try {
      const approveBtn = harness.byExactButton("Duyệt đổi ca");
      assert(approveBtn && !approveBtn.disabled, "SW-13 Approve button must be enabled for happy-path");
      harness.click(approveBtn, "Open SW-13 approve sheet");
      harness.click(harness.byTestId("decision-sheet-confirm-btn"), "Confirm SW-13 approve");

      const topCard = harness.byTestId("compact-eligibility-summary-card");
      assert(
        topCard?.getAttribute("data-card-tone") === "APPROVED_RESULT",
        "SW-13 after approve must show APPROVED_RESULT card at top"
      );
      assert(
        (harness.byTestId("swap-current-assignment-owner")?.textContent ?? "").includes(
          "Phạm Thu Trang"
        ),
        "SW-13 after approve must show new owner Phạm Thu Trang"
      );
      assert(
        (harness.byTestId("swap-transfer-direction-connector")?.textContent ?? "").includes(
          "Đã chuyển giao ca"
        ),
        "SW-13 after approve must show 'Đã chuyển giao ca'"
      );
      assert(
        (harness.byTestId("swap-recipient-owner-highlight")?.textContent ?? "").includes(
          "Đang giữ phân công mới"
        ),
        "SW-13 after approve must show 'Đang giữ phân công mới'"
      );
      assert(harness.byExactButton("Duyệt đổi ca") === null, "SW-13 after approve must hide Approve button");
      assert(harness.byExactButton("Từ chối") === null, "SW-13 after approve must hide Reject button");
      assert(!(harness.container.textContent ?? "").includes("Hoàn tác đổi ca"), "SW-13 must never have Undo Swap");

      const sw13Asg = multiDomainApprovalStore.state.assignments.find(
        (a) => a.assignmentId === "ASG-SW-13"
      )!;
      const sw13Shift = multiDomainApprovalStore.state.shifts.find(
        (s) => s.shiftInstanceId === sw13Asg.shiftInstanceId
      )!;
      const sw13Req = multiDomainApprovalStore.state.shiftSwaps.find(
        (r) => r.requestId === "SW-REQ-013"
      )!;
      assert(sw13Asg.employeeId === "EMP-B01", "SW-13 assignment owner must be EMP-B01");
      assert(
        sw13Shift.branchId === "br-nt" && sw13Asg.assignedSkillTagId === "CASHIER",
        "SW-13 Branch/Skill must be preserved"
      );
      assert(
        sw13Req.auditTrail.some((e) => e.actionLabelVi.includes("Đã duyệt đổi ca")),
        "SW-13 audit trail must record actual approval"
      );

      // Concurrency 409 check on isolated store
      const concStore = new MultiDomainOperationalStore();
      const concAdapter = new LocalDemoShiftSwapApprovalAdapter(concStore);
      const p1 = concAdapter.previewShiftSwapDecision(
        { requestId: "SW-REQ-013", decision: "APPROVE" },
        cht
      );
      assert(p1.ok, "SW-13 preview v1 must succeed");
      concStore.state.shiftSwaps.find((r) => r.requestId === "SW-REQ-013")!.version += 1;
      const staleCommit = concAdapter.commitShiftSwapDecision(
        {
          requestId: "SW-REQ-013",
          decision: "APPROVE",
          expectedVersion: p1.data.expectedVersion,
          expectedSourceAssignmentId: p1.data.expectedSourceAssignmentId,
          expectedRecipientEmployeeId: p1.data.expectedRecipientEmployeeId,
          previewToken: p1.data.previewToken,
        },
        cht
      );
      assert(
        !staleCommit.ok &&
          staleCommit.httpStatus === 409 &&
          staleCommit.code === "STALE_VERSION_CONFLICT",
        "SW-13 stale commit must return 409 STALE_VERSION_CONFLICT"
      );

      // SW-14 Anti Self-Approval
      resetEnv();
      harness.navigateTo("/manager/approvals/shift-swaps/SW-REQ-014");
      const sw14Card = harness.byTestId("compact-eligibility-summary-card");
      const sw14CardText = sw14Card?.textContent ?? "";
      assert(
        sw14CardText.includes("Yêu cầu của bạn cần được cấp quản lý có thẩm quyền xử lý."),
        `SW-14 must show self-approval guidance wording, got: ${sw14CardText}`
      );
      assert(harness.byExactButton("Duyệt đổi ca") === null, "SW-14 must hide Approve button for self-requester CHT");
      assert(harness.byExactButton("Từ chối") === null, "SW-14 must hide Reject button for self-requester CHT");

      const s14 = new MultiDomainOperationalStore();
      const a14 = new LocalDemoShiftSwapApprovalAdapter(s14);
      const prevApp = a14.previewShiftSwapDecision(
        { requestId: "SW-REQ-014", decision: "APPROVE" },
        cht
      );
      const prevRej = a14.previewShiftSwapDecision(
        { requestId: "SW-REQ-014", decision: "REJECT" },
        cht
      );
      const comApp = a14.commitShiftSwapDecision(
        {
          requestId: "SW-REQ-014",
          decision: "APPROVE",
          expectedVersion: 1,
          expectedSourceAssignmentId: "ASG-SW-014",
          expectedRecipientEmployeeId: "EMP-B01",
          previewToken: "FORGED",
        },
        cht
      );
      const comRej = a14.commitShiftSwapDecision(
        {
          requestId: "SW-REQ-014",
          decision: "REJECT",
          expectedVersion: 1,
          expectedSourceAssignmentId: "ASG-SW-014",
          expectedRecipientEmployeeId: "EMP-B01",
          previewToken: "FORGED",
          managerNote: "Tự từ chối",
        },
        cht
      );
      assert(
        !prevApp.ok && prevApp.httpStatus === 422 && prevApp.code === "SELF_APPROVAL_FORBIDDEN",
        "SW-14 preview APPROVE must return 422 SELF_APPROVAL_FORBIDDEN"
      );
      assert(
        !prevRej.ok && prevRej.httpStatus === 422 && prevRej.code === "SELF_APPROVAL_FORBIDDEN",
        "SW-14 preview REJECT must return 422 SELF_APPROVAL_FORBIDDEN"
      );
      assert(
        !comApp.ok && comApp.httpStatus === 422 && comApp.code === "SELF_APPROVAL_FORBIDDEN",
        "SW-14 commit APPROVE must return 422 SELF_APPROVAL_FORBIDDEN"
      );
      assert(
        !comRej.ok && comRej.httpStatus === 422 && comRej.code === "SELF_APPROVAL_FORBIDDEN",
        "SW-14 commit REJECT must return 422 SELF_APPROVAL_FORBIDDEN"
      );

      const rbacDet = a14.getShiftSwapDetail("SW-REQ-014", ticketOnly);
      const scopeDet = a14.getShiftSwapDetail("SW-REQ-014", outOfScope);
      const supPrev = a14.previewShiftSwapDecision(
        { requestId: "SW-REQ-014", decision: "APPROVE" },
        sup
      );
      assert(!rbacDet.ok && rbacDet.httpStatus === 403, "SW-14 ticket-only must be 403");
      assert(!scopeDet.ok && scopeDet.httpStatus === 403, "SW-14 out-of-scope must be 403");
      assert(supPrev.ok, "SW-14 authorized Supervisor must still be able to preview cleanly");
    } finally {
      harness.cleanup();
    }
  }
);

// =========================================================================
// SUITE 3: SW-15 Two-Way Swap UI Semantic, Cross-Scenario Isolation & SW-01..SW-15 QC
// =========================================================================
runSuite(
  "SW-R134-03",
  "SW-15 Two-Way Swap UI Semantic, Cross-Scenario Isolation & SW-01..SW-15 QC Controller Regression",
  () => {
    resetEnv();
    const harness = mountManagerRouter("/manager/approvals/shift-swaps/SW-REQ-015");
    try {
      const twoWaySec = harness.byTestId("swap-two-way-section");
      assert(twoWaySec !== null, "SW-15 must render dedicated swap-two-way-section");
      assert(
        harness.byTestId("swap-transfer-direction-section") === null,
        "SW-15 MUST NOT render one-way swap-transfer-direction-section"
      );
      const fullText = harness.container.textContent ?? "";
      assert(fullText.includes("Thông tin đổi ca hai chiều"), "SW-15 must show 'Thông tin đổi ca hai chiều'");
      assert(!fullText.includes("Thông tin nhường ca"), "SW-15 MUST NOT show 'Thông tin nhường ca'");
      assert(!fullText.includes("Chuyển giao dự kiến"), "SW-15 MUST NOT show one-way 'Chuyển giao dự kiến'");
      assert(
        (harness.byTestId("swap-two-way-connector")?.textContent ?? "").includes(
          "Chưa hỗ trợ đầy đủ nghiệp vụ đổi ca hai chiều"
        ),
        "SW-15 connector must honestly state two-way swap is not yet fully supported"
      );
      assert(
        harness.byTestId("swap-two-way-missing-counterpart") !== null,
        "SW-15 must render honest missing counterpart note instead of fabricating fake second shift"
      );
      const approveBtn = harness.byExactButton("Duyệt đổi ca");
      assert(approveBtn?.disabled === true, "SW-15 Approve button must be disabled");

      const iso15 = new MultiDomainOperationalStore();
      const ad15 = new LocalDemoShiftSwapApprovalAdapter(iso15);
      const forgedApprove = ad15.commitShiftSwapDecision(
        {
          requestId: "SW-REQ-015",
          decision: "APPROVE",
          expectedVersion: 1,
          expectedSourceAssignmentId: "ASG-SW-015",
          expectedRecipientEmployeeId: "EMP-B01",
          previewToken: "FORGED",
        },
        cht
      );
      assert(
        !forgedApprove.ok &&
          forgedApprove.httpStatus === 422 &&
          forgedApprove.code === "TWO_WAY_SWAP_CONTRACT_PENDING",
        "SW-15 forged Approve commit must return 422 TWO_WAY_SWAP_CONTRACT_PENDING"
      );

      const beforeAsgSnapshot = JSON.stringify(multiDomainApprovalStore.state.assignments);
      const rejectBtn = harness.byExactButton("Từ chối");
      assert(rejectBtn && !rejectBtn.disabled, "SW-15 Reject button must work when closing contract-pending request");
      harness.click(rejectBtn, "Open SW-15 reject sheet");
      harness.setTextareaValue("Hệ thống chưa hỗ trợ duyệt đổi ca hai chiều.");
      harness.click(harness.byTestId("decision-sheet-confirm-btn"), "Confirm SW-15 reject");

      const sw15AfterCardText =
        harness.byTestId("compact-eligibility-summary-card")?.textContent ?? "";
      assert(
        sw15AfterCardText.includes("Yêu cầu đổi ca hai chiều đã bị từ chối") &&
          sw15AfterCardText.includes("Không thực hiện đổi ca"),
        `SW-15 post-reject top card must say 'Không thực hiện đổi ca', got: ${sw15AfterCardText}`
      );
      assert(
        (harness.byTestId("swap-two-way-connector")?.textContent ?? "").includes("Không thực hiện đổi ca"),
        "SW-15 post-reject connector must display 'Không thực hiện đổi ca'"
      );
      assert(
        JSON.stringify(multiDomainApprovalStore.state.assignments) === beforeAsgSnapshot,
        "SW-15 Reject must cause ZERO assignment mutations across entire store"
      );
      assert(!(harness.container.textContent ?? "").includes("Hoàn tác đổi ca"), "SW-15 must never offer Undo Swap");

      // Synthetic full counterpart verification
      resetEnv();
      const sw15Req = multiDomainApprovalStore.state.shiftSwaps.find(
        (r) => r.requestId === "SW-REQ-015"
      )!;
      sw15Req.counterpartShiftInstanceId = "SH-SW-02";
      sw15Req.counterpartAssignmentId = "ASG-SW-02";
      harness.navigateTo("/manager/approvals/shift-swaps/SW-REQ-001");
      harness.navigateTo("/manager/approvals/shift-swaps/SW-REQ-015");
      assert(
        (harness.byTestId("swap-two-way-connector")?.textContent ?? "").includes(
          "Đề nghị trao đổi hai chiều (A ↔ B)"
        ),
        "When real counterpart shift+assignment exist, two-way connector should render 'Đề nghị trao đổi hai chiều (A ↔ B)'"
      );
      assert(
        harness.byTestId("swap-two-way-missing-counterpart") === null,
        "Missing counterpart notice must hide when real counterpart data is present"
      );

      // Cross-Scenario Isolation: SW-01 -> SW-10 -> SW-12 -> SW-01
      resetEnv();
      harness.navigateTo("/manager/approvals/shift-swaps/SW-REQ-001");
      assert(harness.byTestId("swap-transfer-direction-section") !== null, "SW-01 one-way transfer section must remain intact");
      harness.click(harness.byExactButton("Từ chối"), "Open SW-01 reject sheet");
      harness.setTextareaValue("Nháp từ chối SW-01 không được rò sang SW-10");
      harness.navigateTo("/manager/approvals/shift-swaps/SW-REQ-010");
      assert(harness.byTestId("decision-sheet-confirm-btn") === null, "Decision sheet must close cleanly when navigating SW-01 -> SW-10");
      assert(harness.byTestId("multi-domain-toast-banner") === null, "No toast carryover on SW-10");

      harness.navigateTo("/manager/approvals/shift-swaps/SW-REQ-012");
      harness.click(harness.byTextButton("Thông tin kỹ thuật"), "Open SW-12 QA inspector");
      assert(
        (harness.container.textContent ?? "").includes("14/11/2026 05:30"),
        "SW-12 must display its own Simulated Business Clock 14/11/2026 05:30"
      );
      harness.navigateTo("/manager/approvals/shift-swaps/SW-REQ-001");
      harness.click(harness.byTextButton("Thông tin kỹ thuật"), "Open SW-01 QA inspector");
      assert(
        (harness.container.textContent ?? "").includes("12/11/2026 09:00"),
        "SW-01 must retain its own Simulated Business Clock 12/11/2026 09:00 without clock pollution from SW-12"
      );
    } finally {
      harness.cleanup();
    }

    const swCodes = [
      "SW-01",
      "SW-02",
      "SW-03",
      "SW-04",
      "SW-05",
      "SW-06",
      "SW-07",
      "SW-08",
      "SW-09",
      "SW-10",
      "SW-11",
      "SW-12",
      "SW-13",
      "SW-14",
      "SW-15",
    ];
    for (const code of swCodes) {
      const res = executeIsolatedQcScenarioVerification(code);
      assert(res.passed, `${code} QC verification failed: ${res.summaryVi}`);
      if (code === "SW-01" || code === "SW-02") {
        assert(
          res.resultClassification === "EXECUTABLE_FULL_PATH_PASS",
          `${code} must be EXECUTABLE_FULL_PATH_PASS, got ${res.resultClassification}`
        );
      } else if (code === "SW-15") {
        assert(
          res.resultClassification === "CONTRACT_PENDING_GUARD_PASS",
          `SW-15 must remain CONTRACT_PENDING_GUARD_PASS, got ${res.resultClassification}`
        );
      } else {
        assert(
          res.resultClassification === "EXPECTED_GUARD_PASS",
          `${code} must be EXPECTED_GUARD_PASS, got ${res.resultClassification}`
        );
      }
    }
  }
);

console.log(`\nSUMMARY: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
