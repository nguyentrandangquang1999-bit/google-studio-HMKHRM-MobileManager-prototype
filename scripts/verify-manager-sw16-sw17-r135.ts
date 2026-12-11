/**
 * HMK HRM — Manager Approval Suite
 * Deep Domain Review Verification: SW-16 & SW-17 (SW-F16 & SW-F17 — R1.3.5)
 *
 * Verifies:
 * 1. SW-F16 (Sequential Swap Traceability):
 *    - Real business chain: Transaction 1 (SW-SUP-16-PRIOR / SW-2026-016P: A -> B, APPROVED, ASG-SW-16-OLD)
 *      + Transaction 2 (SW-REQ-016 / SW-2026-016: B -> C, WAITING_MANAGER, ASG-SW-16 linked via previousAssignmentId & originSwapRequestId).
 *    - QA accordion displays Assignment ID / Assignment Lineage (ASG-SW-16-OLD -> ASG-SW-16), previous swap code & status,
 *      Previous Assignment Owner, Current Assignment Owner, and Assignment Owner Before/After Decision (derived dynamically, zero hard-coding).
 *    - Approve SW-16 in JSDOM UI: B -> C transfer, Shift/Branch/Skill preserved, 1 unique ACTIVE assignment,
 *      prior A -> B stays APPROVED immutable, no Undo Swap, QA Before/After updates to B -> C.
 *    - Reject SW-16 in JSDOM UI: B retains ownership, C does not receive assignment, prior A -> B untouched,
 *      QA Before/After shows B -> B (Giữ nguyên).
 *    - Unrelated shift/assignment lineage isolation: another shift for the same employee does NOT falsely link to SW-SUP-16-PRIOR.
 * 2. SW-F17 (Locked Period Semantic & Commit-Boundary Enforcement):
 *    - Top card shows Lock icon, tone LOCKED_PERIOD, title "Kỳ công đã khóa", description
 *      "Kỳ công T10/2026 đã khóa sổ. Bạn chỉ có thể xem thông tin, không thể duyệt hoặc từ chối yêu cầu này."
 *      (NEVER uses account permission error wording).
 *    - "Ca làm việc liên quan" renders "Kỳ công" row with "Kỳ công T10/2026 — Đã khóa" and Lock badge.
 *    - SW-17 remains WAITING_MANAGER, read-only (Sticky Decision Footer hidden), 0 mutation, 0 audit events.
 *    - Mid-confirmation period lock in JSDOM UI: open Confirmation Bottom Sheet while period is OPEN ->
 *      payroll period transitions to LOCKED before clicking Confirm -> clicking Confirm is blocked at commit boundary
 *      with 422 PAYROLL_PERIOD_LOCKED, surfaces error in Bottom Sheet, updates background card to "Kỳ công đã khóa",
 *      preserves WAITING_MANAGER & original owner & 0 audit events!
 * 3. Full Shift Swap QC Controller Regression (SW-01 -> SW-17):
 *    - All 17 scenarios pass with exact honest classifications (SW-01/02/16 EXECUTABLE_FULL_PATH_PASS,
 *      SW-03..14 & SW-17 EXPECTED_GUARD_PASS, SW-15 CONTRACT_PENDING_GUARD_PASS).
 */

import "./_setupJsdomEnv";
import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { ManagerApprovalProvider } from "@/context/ManagerApprovalContext";
import { MultiDomainApprovalProvider } from "@/context/MultiDomainApprovalContext";
import { ShiftSwapDetailScreen } from "@/screens/manager/ShiftSwapDetailScreen";
import {
  MultiDomainOperationalStore,
  multiDomainApprovalStore,
} from "@/services/multiDomainApprovalStore";
import { LocalDemoShiftSwapApprovalAdapter } from "@/services/shiftSwapApprovalAdapter";
import { executeIsolatedQcScenarioVerification } from "@/services/multiDomainQcControllerService";
import { clearAllPersistedQcReviewStorage } from "@/services/qcReviewPersistenceService";
import { MANAGER_DEMO_PERSONAS } from "@/data/managerDemoTickets";

const cht = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-cht-nt")!;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

interface MountedHarness {
  container: HTMLDivElement;
  byTestId: (id: string) => HTMLElement | null;
  byExactButton: (label: string) => HTMLButtonElement | null;
  byTextButton: (label: string) => HTMLButtonElement | null;
  click: (el: HTMLElement | null, desc: string) => void;
  setTextareaValue: (val: string) => void;
  navigateTo: (path: string) => void;
  cleanup: () => void;
}

function mountSwapDetail(initialPath: string): MountedHarness {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let root: Root | null = null;
  let navFn: ((to: string) => void) | null = null;

  const Probe: React.FC = () => {
    useLocation();
    const nav = useNavigate();
    navFn = (to: string) => nav(to);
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
// SUITE 1: SW-F16 Sequential Swap Traceability (UI + Approve + Reject + Lineage Isolation)
// =========================================================================
runSuite(
  "SW-R135-01",
  "SW-F16 Sequential Swap Traceability (Approve B -> C, Reject preserves B, QA Lineage & Isolation)",
  () => {
    resetEnv();
    const harness = mountSwapDetail("/manager/approvals/shift-swaps/SW-REQ-016");
    try {
      // Open QA accordion before action
      const qaToggle = harness.byTextButton("Thông tin kỹ thuật / QA / Đối soát");
      assert(qaToggle !== null, "SW-16 must have QA accordion");
      harness.click(qaToggle, "Open SW-16 QA accordion");
      const qaTextBefore = harness.container.textContent ?? "";
      assert(
        qaTextBefore.includes("ASG-SW-16-OLD → ASG-SW-16"),
        "SW-16 QA accordion must show real assignment lineage ASG-SW-16-OLD → ASG-SW-16"
      );
      assert(
        qaTextBefore.includes("SW-2026-016P") && qaTextBefore.includes("Đã duyệt (APPROVED)"),
        "SW-16 QA accordion must show prior swap SW-2026-016P with APPROVED status"
      );
      assert(
        qaTextBefore.includes("Lê Minh Tuấn (NV101)"),
        "SW-16 QA accordion must show Previous Assignment Owner Lê Minh Tuấn (NV101)"
      );
      assert(
        qaTextBefore.includes("Phạm Thu Trang (NV102)"),
        "SW-16 QA accordion must show Current Assignment Owner Phạm Thu Trang (NV102)"
      );
      assert(
        qaTextBefore.includes("Trước: Phạm Thu Trang (NV102) → Sau: Chưa phát sinh quyết định"),
        "SW-16 QA accordion must show pending Before/After owner state"
      );
      // Verify Kỳ công row is clean on OPEN period
      const periodRowBefore = harness.byTestId("swap-payroll-period-row")?.textContent ?? "";
      assert(
        periodRowBefore.includes("Kỳ công T12/2026") && periodRowBefore.includes("Đang mở"),
        `SW-16 should show open payroll period, got: ${periodRowBefore}`
      );

      // Approve SW-16 in JSDOM UI
      const approveBtn = harness.byExactButton("Duyệt đổi ca");
      assert(approveBtn && !approveBtn.disabled, "SW-16 Approve must be enabled");
      harness.click(approveBtn, "Open SW-16 approve sheet");
      harness.click(harness.byTestId("decision-sheet-confirm-btn"), "Confirm SW-16 approve");

      // Post-approve UI & Store checks
      assert(
        harness.byTestId("compact-eligibility-summary-card")?.getAttribute("data-card-tone") ===
          "APPROVED_RESULT",
        "SW-16 post-approve must show APPROVED_RESULT card"
      );
      assert(
        (harness.byTestId("swap-current-assignment-owner")?.textContent ?? "").includes(
          "Đinh Tuấn Kiệt (NV111)"
        ),
        "SW-16 post-approve owner must be Đinh Tuấn Kiệt (NV111)"
      );
      assert(
        (harness.container.textContent ?? "").includes(
          "Trước: Phạm Thu Trang (NV102) → Sau: Đinh Tuấn Kiệt (NV111)"
        ),
        "SW-16 QA accordion must update Owner Before/After to Phạm Thu Trang -> Đinh Tuấn Kiệt"
      );
      assert(!(harness.container.textContent ?? "").includes("Hoàn tác đổi ca"), "SW-16 must never show Undo Swap");
      assert(harness.byExactButton("Duyệt đổi ca") === null && harness.byExactButton("Từ chối") === null, "SW-16 post-approve must hide action buttons");

      const activeOnSh16 = multiDomainApprovalStore.state.assignments.filter(
        (a) => a.shiftInstanceId === "SH-SW-16" && a.assignedSkillTagId === "CASHIER" && a.status === "ACTIVE"
      );
      assert(
        activeOnSh16.length === 1 &&
          activeOnSh16[0].assignmentId === "ASG-SW-16" &&
          activeOnSh16[0].employeeId === "EMP-REPL-01",
        "SH-SW-16 must have exactly 1 ACTIVE assignment owned by EMP-REPL-01 (no duplicates)"
      );
      const priorReq = multiDomainApprovalStore.state.shiftSwaps.find(
        (r) => r.requestId === "SW-SUP-16-PRIOR"
      )!;
      assert(
        priorReq.status === "APPROVED" && priorReq.version === 2,
        "Prior A -> B transaction SW-SUP-16-PRIOR must remain APPROVED and immutable"
      );

      // Reject SW-16 in JSDOM UI on fresh reset
      resetEnv();
      harness.navigateTo("/manager/approvals/shift-swaps/SW-REQ-001");
      harness.navigateTo("/manager/approvals/shift-swaps/SW-REQ-016");
      const rejectBtn = harness.byExactButton("Từ chối");
      assert(rejectBtn && !rejectBtn.disabled, "SW-16 Reject must be enabled");
      harness.click(rejectBtn, "Open SW-16 reject sheet");
      harness.setTextareaValue("Không đủ điều phối ca ngày 15/12.");
      harness.click(harness.byTestId("decision-sheet-confirm-btn"), "Confirm SW-16 reject");

      assert(
        multiDomainApprovalStore.state.assignments.find((a) => a.assignmentId === "ASG-SW-16")
          ?.employeeId === "EMP-B01",
        "SW-16 Reject must keep EMP-B01 as owner"
      );
      const priorAfterRej = multiDomainApprovalStore.state.shiftSwaps.find(
        (r) => r.requestId === "SW-SUP-16-PRIOR"
      )!;
      assert(
        priorAfterRej.status === "APPROVED" && priorAfterRej.version === 2,
        "SW-16 Reject must keep prior A -> B transaction untouched"
      );
      harness.click(harness.byTextButton("Thông tin kỹ thuật / QA / Đối soát"), "Open QA after reject");
      assert(
        (harness.container.textContent ?? "").includes(
          "Trước: Phạm Thu Trang (NV102) → Sau: Phạm Thu Trang (NV102) (Giữ nguyên)"
        ),
        "SW-16 QA accordion after Reject must show owner preserved"
      );

      // Unrelated shift isolation: SW-01 (same shift name Ca Sáng, unrelated assignment) must NOT inherit SW-16 lineage
      const isoStore = new MultiDomainOperationalStore();
      const isoAdapter = new LocalDemoShiftSwapApprovalAdapter(isoStore);
      const sw01Det = isoAdapter.getShiftSwapDetail("SW-REQ-001", cht);
      assert(
        sw01Det.ok &&
          sw01Det.data.assignmentLineage?.previousSwapRequestCode === null &&
          sw01Det.data.assignmentLineage?.assignmentLineageChain.length === 1,
        "Unrelated request SW-01 must NOT fabricate or borrow prior swap lineage"
      );
    } finally {
      harness.cleanup();
    }
  }
);

// =========================================================================
// SUITE 2: SW-F17 Locked Period Semantic & Mid-Confirmation Lock UI/Commit Guard
// =========================================================================
runSuite(
  "SW-R135-02",
  "SW-F17 Locked Period UI Semantic, Read-Only Guard & Mid-Confirmation Lock Enforcement",
  () => {
    resetEnv();
    const harness = mountSwapDetail("/manager/approvals/shift-swaps/SW-REQ-017");
    try {
      const topCard = harness.byTestId("compact-eligibility-summary-card");
      assert(
        topCard?.getAttribute("data-card-tone") === "LOCKED_PERIOD",
        `SW-17 top card tone must be LOCKED_PERIOD, got ${topCard?.getAttribute("data-card-tone")}`
      );
      assert(
        harness.byTestId("eligibility-lock-icon") !== null,
        "SW-17 top card must render Lock icon"
      );
      const topText = topCard?.textContent ?? "";
      assert(topText.includes("Kỳ công đã khóa"), `SW-17 must show title 'Kỳ công đã khóa', got: ${topText}`);
      assert(
        topText.includes(
          "Kỳ công T10/2026 đã khóa sổ. Bạn chỉ có thể xem thông tin, không thể duyệt hoặc từ chối yêu cầu này."
        ),
        `SW-17 must show exact TO-BE locked period description, got: ${topText}`
      );
      assert(
        !topText.includes("Tài khoản hiện tại không thể phê duyệt yêu cầu này"),
        "SW-17 MUST NOT use account permission error wording for locked period"
      );

      // Block "Ca làm việc liên quan" must show Kỳ công T10/2026 — Đã khóa with badge
      const periodRow = harness.byTestId("swap-payroll-period-row");
      const periodBadge = harness.byTestId("swap-payroll-period-badge");
      assert(periodRow !== null && periodBadge !== null, "SW-17 must render Kỳ công row and badge");
      const periodText = periodRow.textContent ?? "";
      assert(
        periodText.includes("Kỳ công T10/2026 —") && periodText.includes("Đã khóa"),
        `SW-17 Kỳ công row must show 'Kỳ công T10/2026 — Đã khóa', got: ${periodText}`
      );

      // Read-only: Sticky Decision Footer hidden, status stays WAITING_MANAGER
      assert(harness.byExactButton("Duyệt đổi ca") === null, "SW-17 must hide Approve button");
      assert(harness.byExactButton("Từ chối") === null, "SW-17 must hide Reject button");
      const sw17Req = multiDomainApprovalStore.state.shiftSwaps.find(
        (r) => r.requestId === "SW-REQ-017"
      )!;
      assert(sw17Req.status === "WAITING_MANAGER", "SW-17 must remain WAITING_MANAGER (never auto-REJECTED)");

      // Mid-confirmation period lock in JSDOM UI:
      // 1) Open SW-01 (OPEN period) and open Approve Confirmation Bottom Sheet
      harness.navigateTo("/manager/approvals/shift-swaps/SW-REQ-001");
      const sw01Req = multiDomainApprovalStore.state.shiftSwaps.find(
        (r) => r.requestId === "SW-REQ-001"
      )!;
      const sw01Shift = multiDomainApprovalStore.state.shifts.find(
        (s) => s.shiftInstanceId === sw01Req.shiftInstanceId
      )!;
      const sw01Asg = multiDomainApprovalStore.state.assignments.find(
        (a) => a.assignmentId === sw01Req.sourceAssignmentId
      )!;
      const auditCountBefore = sw01Req.auditTrail.length;

      harness.click(harness.byExactButton("Duyệt đổi ca"), "Open SW-01 approve confirmation sheet while period OPEN");
      assert(
        harness.byTestId("decision-sheet-confirm-btn") !== null,
        "Confirmation Bottom Sheet must be open before lock happens"
      );

      // 2) Lock payroll period BEFORE Manager clicks Confirm
      sw01Shift.payrollPeriodStatus = "LOCKED";

      // 3) Click Confirm -> commit boundary MUST reject with PAYROLL_PERIOD_LOCKED
      harness.click(harness.byTestId("decision-sheet-confirm-btn"), "Click Confirm after period locked");

      assert(
        sw01Req.status === "WAITING_MANAGER",
        "Mid-confirmation lock must keep ticket in WAITING_MANAGER"
      );
      assert(
        sw01Asg.employeeId === "EMP-A01",
        "Mid-confirmation lock must NOT mutate Assignment Ownership"
      );
      assert(
        sw01Req.auditTrail.length === auditCountBefore,
        "Mid-confirmation lock must NOT append any success audit event"
      );
      assert(
        (harness.container.textContent ?? "").includes("đã khóa sổ"),
        "Mid-confirmation lock must display locked period error message in UI"
      );
      assert(
        harness.byTestId("compact-eligibility-summary-card")?.getAttribute("data-card-tone") ===
          "LOCKED_PERIOD",
        "Background card must immediately re-render as LOCKED_PERIOD after blocked commit"
      );
    } finally {
      harness.cleanup();
    }
  }
);

// =========================================================================
// SUITE 3: Consolidated Shift Swap QC Controller Regression (SW-01 -> SW-17)
// =========================================================================
runSuite(
  "SW-R135-03",
  "Consolidated Shift Swap QC Controller Regression (SW-01 -> SW-17)",
  () => {
    const allSwCodes = [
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
      "SW-16",
      "SW-17",
    ];
    for (const code of allSwCodes) {
      const res = executeIsolatedQcScenarioVerification(code);
      assert(res.passed, `${code} failed QC verification: ${res.summaryVi}`);
      if (code === "SW-01" || code === "SW-02" || code === "SW-16") {
        assert(
          res.resultClassification === "EXECUTABLE_FULL_PATH_PASS",
          `${code} expected EXECUTABLE_FULL_PATH_PASS, got ${res.resultClassification}`
        );
      } else if (code === "SW-15") {
        assert(
          res.resultClassification === "CONTRACT_PENDING_GUARD_PASS",
          `SW-15 expected CONTRACT_PENDING_GUARD_PASS, got ${res.resultClassification}`
        );
      } else {
        assert(
          res.resultClassification === "EXPECTED_GUARD_PASS",
          `${code} expected EXPECTED_GUARD_PASS, got ${res.resultClassification}`
        );
      }
    }
  }
);

console.log(`\nSUMMARY: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
