/**
 * HMK HRM — Manager Approval Suite
 * Deep Domain Review Remediation Verification: SW-01 & SW-02 (SW-F01 .. SW-F05)
 *
 * Verifies:
 * 1. SW-F01: State-Aware Information Card (WAITING_MANAGER, APPROVED, REJECTED, CANCELLED, EXPIRED, INVALIDATED_BY_LEAVE; zero duplicate Kết quả xử lý block)
 * 2. SW-F02: State-Aware Transfer Direction & Owner Highlight (preserving original requester/recipient snapshot)
 * 3. SW-F03: Labor Budget Warning Context (shown in pending detail & Approve sheet ONLY; absent from Reject sheet & terminal card; preserved in Audit & QA)
 * 4. SW-F04: Toast Context Isolation (cleared on SW-01 -> SW-02 switch, resetScenario, exitQcSession; never leaks across entities; audit trail untouched)
 * 5. SW-F05: Time Fence & Business Clock Integrity (before cutoff, exact boundary, post-cutoff blocked even with Labor Budget warning, eligibility change between detail/preview and commit, consistent simulated Business Clock timestamps vs actual execution timestamp)
 * 6. Section 6 Business Regression for SW-01 & SW-02 (Approve, Reject, no duplicate assignment, no Undo Swap, chainability B -> C, SIMULATED notification honesty)
 * 7. Section 7 QC Controller 5-layer honesty breakdown, isolated Approve/Reject/Time Fence branches, zero auto-BA-acceptance, zero QCC-25 box nesting
 */

import "./_setupJsdomEnv";
import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { ManagerApprovalProvider } from "@/context/ManagerApprovalContext";
import { MultiDomainApprovalProvider, useMultiDomainApproval } from "@/context/MultiDomainApprovalContext";
import { ShiftSwapDetailScreen } from "@/screens/manager/ShiftSwapDetailScreen";
import { QcDomainControllerScreen } from "@/screens/manager/qc/QcDomainControllerScreen";
import {
  MultiDomainOperationalStore,
  multiDomainApprovalStore,
} from "@/services/multiDomainApprovalStore";
import { LocalDemoShiftSwapApprovalAdapter } from "@/services/shiftSwapApprovalAdapter";
import {
  executeIsolatedQcScenarioVerification,
} from "@/services/multiDomainQcControllerService";
import { clearAllPersistedQcReviewStorage } from "@/services/qcReviewPersistenceService";
import { MANAGER_DEMO_PERSONAS } from "@/data/managerDemoTickets";

const cht = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-cht-nt")!;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

interface MountedHarness {
  container: HTMLDivElement;
  byTestId: (id: string) => HTMLElement | null;
  byTextButton: (label: string) => HTMLButtonElement | null;
  click: (el: HTMLElement | null, desc: string) => void;
  setTextareaValue: (val: string) => void;
  getPath: () => string;
  triggerResetScenario: (scenarioId: string) => void;
  cleanup: () => void;
}

function mountShiftSwapApp(initialEntries: string[]): MountedHarness {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let root: Root | null = null;
  let currentPath = initialEntries[0] ?? "/";
  let resetFn: ((id: string) => void) | null = null;

  const Probe: React.FC = () => {
    const loc = useLocation();
    const ctx = useMultiDomainApproval();
    currentPath = loc.pathname;
    resetFn = ctx.resetScenarioState;
    return null;
  };

  act(() => {
    root = createRoot(container);
    root.render(
      React.createElement(
        MemoryRouter,
        { initialEntries },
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
                path: "/manager/qc/shift-swaps",
                element: React.createElement(QcDomainControllerScreen, {
                  domain: "SHIFT_SWAP",
                }),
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
    byTextButton: (label) => {
      const buttons = Array.from(container.querySelectorAll("button"));
      return (
        (buttons.find((b) =>
          (b.textContent ?? "").trim().includes(label)
        ) as HTMLButtonElement | undefined) ?? null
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
    getPath: () => currentPath,
    triggerResetScenario: (scenarioId) => {
      if (!resetFn) throw new Error("Context probe not mounted");
      act(() => {
        resetFn!(scenarioId);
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
    console.log(`[PASS] ${id}: ${title}`);
  } catch (err) {
    failed += 1;
    console.error(`[FAIL] ${id}: ${title} -> ${(err as Error).message}`);
  }
}

console.log("=== SW-01 & SW-02 DEEP DOMAIN REMEDIATION VERIFICATION (SW-F01..SW-F05) ===");

// ---------------------------------------------------------------------------
// SUITE 1 — SW-F05: TIME FENCE & BUSINESS CLOCK INTEGRITY + SECTION 6 REGRESSION
// ---------------------------------------------------------------------------
runSuite(
  "SW-R131-01",
  "SW-F05 Time Fence & Business Clock Integrity + SW-01/SW-02 Business Regression (Before/Boundary/After Cutoff, Mid-Flow Revalidation, Chainability B->C, SIMULATED Notification)",
  () => {
    // 1. SW-01 Approve Branch (isolated store)
    const s1 = new MultiDomainOperationalStore();
    const a1 = new LocalDemoShiftSwapApprovalAdapter(s1);
    const d1 = a1.getShiftSwapDetail("SW-REQ-001", cht);
    assert(d1.ok, "SW-01 detail must load");
    assert(
      d1.data.businessClockDisplayVi === "12/11/2026 09:00" &&
        d1.data.timeFenceCutoffDisplayVi === "18/11/2026 04:00",
      `SW-01 clock/cutoff mismatch: ${d1.data.businessClockDisplayVi} vs ${d1.data.timeFenceCutoffDisplayVi}`
    );

    const p1App = a1.previewShiftSwapDecision(
      { requestId: "SW-REQ-001", decision: "APPROVE" },
      cht
    );
    assert(p1App.ok, "SW-01 approve preview must succeed");
    assert(
      p1App.data.warningsVi.some((w) => w.includes("Ngân sách giờ công")),
      "SW-01 approve preview MUST surface Labor Budget warning"
    );

    // SW-F03: Reject preview on SW-01 MUST NOT include Labor Budget warning!
    const p1Rej = a1.previewShiftSwapDecision(
      { requestId: "SW-REQ-001", decision: "REJECT" },
      cht
    );
    assert(p1Rej.ok, "SW-01 reject preview must succeed");
    assert(
      p1Rej.data.warningsVi.length === 0,
      `SW-F03 violated: SW-01 reject preview must have 0 warnings, got ${p1Rej.data.warningsVi.length}`
    );

    const c1 = a1.commitShiftSwapDecision(
      {
        requestId: "SW-REQ-001",
        decision: "APPROVE",
        expectedVersion: p1App.data.expectedVersion,
        expectedSourceAssignmentId: p1App.data.expectedSourceAssignmentId,
        expectedRecipientEmployeeId: p1App.data.expectedRecipientEmployeeId,
        previewToken: p1App.data.previewToken,
        managerNote: "Duyệt SW-01 kiểm chứng",
      },
      cht
    );
    assert(c1.ok, "SW-01 approve commit must succeed");
    assert(
      c1.data.request.status === "APPROVED" &&
        c1.data.sourceAssignment.employeeId === "EMP-B01" &&
        c1.data.sourceAssignment.assignedSkillTagId === "CASHIER" &&
        c1.data.shift.branchId === "br-nt",
      "SW-01 approve must transfer A->B keeping skill & branch"
    );
    assert(
      c1.data.request.decidedAtDisplay === "12/11/2026 09:00" &&
        c1.data.request.decidedBusinessClockIso === "2026-11-12T09:00:00+07:00" &&
        Boolean(c1.data.request.decidedActualExecutedAtDisplay),
      `SW-F05 violated: SW-01 decidedAtDisplay=${c1.data.request.decidedAtDisplay} must match simulated business clock 12/11/2026 09:00 and store actual execution clock separately`
    );
    assert(
      c1.data.request.auditTrail[c1.data.request.auditTrail.length - 1].atDisplay ===
        "12/11/2026 09:00" &&
        c1.data.request.auditTrail[
          c1.data.request.auditTrail.length - 1
        ].detailVi.includes("CR-12SEP-01"),
      "SW-01 audit event must use simulated business clock and preserve historical CR-12SEP-01 note"
    );
    assert(
      c1.data.request.notificationDeliveryRecord?.status === "SIMULATED",
      "SW-01 notification must be explicitly marked SIMULATED"
    );

    // 2. SW-01 Time Fence Boundary & Mid-Flow Eligibility Change (isolated store)
    const sTf = new MultiDomainOperationalStore();
    const aTf = new LocalDemoShiftSwapApprovalAdapter(sTf);

    // Before cutoff
    sTf.setBusinessClockOverrideIso("2026-11-18T03:59:00+07:00");
    assert(
      aTf.previewShiftSwapDecision({ requestId: "SW-REQ-001", decision: "APPROVE" }, cht).ok,
      "1 minute before cutoff must be allowed"
    );

    // Exact boundary (18/11/2026 04:00)
    sTf.setBusinessClockOverrideIso("2026-11-18T04:00:00+07:00");
    const boundPrev = aTf.previewShiftSwapDecision(
      { requestId: "SW-REQ-001", decision: "APPROVE" },
      cht
    );
    assert(boundPrev.ok, "Exact Time Fence boundary (<= cutoff) must be allowed");

    // Advance clock past cutoff BEFORE commit (simulating eligibility change after opening detail!)
    sTf.setBusinessClockOverrideIso("2026-11-18T04:01:00+07:00");
    const postCom = aTf.commitShiftSwapDecision(
      {
        requestId: "SW-REQ-001",
        decision: "APPROVE",
        expectedVersion: boundPrev.data.expectedVersion,
        expectedSourceAssignmentId: boundPrev.data.expectedSourceAssignmentId,
        expectedRecipientEmployeeId: boundPrev.data.expectedRecipientEmployeeId,
        previewToken: boundPrev.data.previewToken,
      },
      cht
    );
    assert(
      !postCom.ok &&
        postCom.httpStatus === 422 &&
        postCom.code === "SWAP_INELIGIBLE",
      "Post-cutoff commit MUST fail with 422 SWAP_INELIGIBLE even on SW-01 with Labor Budget warning"
    );
    assert(
      sTf.state.assignments.find((x) => x.assignmentId === "ASG-SW-01")!.employeeId ===
        "EMP-A01",
      "Post-cutoff blocked commit MUST NOT mutate assignment"
    );

    // Eligibility change mid-flow (recipient becomes INACTIVE after preview!)
    const sMid = new MultiDomainOperationalStore();
    const aMid = new LocalDemoShiftSwapApprovalAdapter(sMid);
    const pMid = aMid.previewShiftSwapDecision(
      { requestId: "SW-REQ-002", decision: "APPROVE" },
      cht
    );
    assert(pMid.ok, "SW-02 initial preview must succeed");
    sMid.state.employees.find((e) => e.employeeId === "EMP-B01")!.status = "INACTIVE";
    const cMid = aMid.commitShiftSwapDecision(
      {
        requestId: "SW-REQ-002",
        decision: "APPROVE",
        expectedVersion: pMid.data.expectedVersion,
        expectedSourceAssignmentId: pMid.data.expectedSourceAssignmentId,
        expectedRecipientEmployeeId: pMid.data.expectedRecipientEmployeeId,
        previewToken: pMid.data.previewToken,
      },
      cht
    );
    assert(
      !cMid.ok && cMid.httpStatus === 422 && cMid.code === "SWAP_INELIGIBLE",
      "Mid-flow recipient inactivation MUST block commit with 422 SWAP_INELIGIBLE"
    );
    assert(
      sMid.state.assignments.find((x) => x.assignmentId === "ASG-SW-02")!.employeeId ===
        "EMP-A01",
      "Blocked mid-flow commit MUST preserve EMP-A01 ownership"
    );

    // 3. SW-12 genuine clock comparison failure
    const s12 = new MultiDomainOperationalStore();
    const a12 = new LocalDemoShiftSwapApprovalAdapter(s12);
    const d12 = a12.getShiftSwapDetail("SW-REQ-012", cht);
    assert(
      d12.ok &&
        d12.data.businessClockDisplayVi === "14/11/2026 05:30" &&
        d12.data.timeFenceCutoffDisplayVi === "14/11/2026 04:00" &&
        d12.data.eligibilityState === "INELIGIBLE",
      "SW-12 must fail Time Fence genuinely via clock comparison (14/11/2026 05:30 > 14/11/2026 04:00)"
    );
  }
);

// ---------------------------------------------------------------------------
// SUITE 2 — SW-F01, SW-F02, SW-F03, SW-F04 MOUNTED UI INTERACTION VERIFICATION
// ---------------------------------------------------------------------------
runSuite(
  "SW-R131-02",
  "Mounted DOM UI Verification: SW-F01 State-Aware Card, SW-F02 Direction & Highlight, SW-F03 Warning Context, SW-F04 Toast Isolation across SW-01 -> SW-02 & Reset",
  () => {
    clearAllPersistedQcReviewStorage();
    multiDomainApprovalStore.resetAllMultiDomainData();

    // Launch via /manager/qc/shift-swaps so QC context strip (Case tiếp theo SW-02) is active
    const h = mountShiftSwapApp(["/manager/qc/shift-swaps"]);
    try {
      // Launch SW-01
      h.click(h.byTestId("qc-launch-SW-01"), "Launch SW-01");
      assert(
        h.getPath() === "/manager/approvals/shift-swaps/SW-REQ-001",
        `Expected SW-REQ-001 route, got ${h.getPath()}`
      );

      // Pending SW-01 assertions
      const topCardPending = h.byTestId("compact-eligibility-summary-card");
      assert(
        topCardPending?.getAttribute("data-card-tone") === "ELIGIBLE" &&
          topCardPending.textContent?.includes("Điều kiện xử lý") &&
          topCardPending.textContent?.includes("Đủ điều kiện chuyển giao ca") &&
          Boolean(h.byTestId("eligibility-advisory-notes")),
        "Pending SW-01 must show ELIGIBLE card + Labor Budget advisory note"
      );
      assert(
        h.byTestId("swap-transfer-direction-connector")?.textContent?.trim() ===
          "Chuyển giao dự kiến",
        "Pending SW-01 direction label must be 'Chuyển giao dự kiến'"
      );

      // SW-F03: Open Rejection sheet on SW-01 -> MUST NOT show Labor Budget warning
      h.click(h.byTextButton("Từ chối"), "Open Reject sheet on SW-01");
      assert(
        h.container.textContent?.includes("Xác nhận từ chối Đổi ca") &&
          !h.container.textContent?.includes("Ngân sách giờ công (CR-12SEP-01"),
        "SW-F03 violated: Rejection Confirmation Bottom Sheet must NOT show active Labor Budget warning"
      );
      h.click(h.byTextButton("Hủy bỏ"), "Close Reject sheet");

      // SW-F03: Open Approve sheet on SW-01 -> MUST show Labor Budget warning
      h.click(h.byTextButton("Duyệt đổi ca"), "Open Approve sheet on SW-01");
      assert(
        h.container.textContent?.includes("Xác nhận phê duyệt Đổi ca") &&
          h.container.textContent?.includes("Ngân sách giờ công"),
        "SW-F03 violated: Approval Confirmation Bottom Sheet must show Labor Budget warning"
      );
      h.click(h.byTextButton("Xác nhận phê duyệt"), "Confirm Approve SW-01");

      // Post-Approve SW-01 assertions (SW-F01, SW-F02, SW-F03, SW-F05)
      const topCardApproved = h.byTestId("compact-eligibility-summary-card");
      assert(
        topCardApproved?.getAttribute("data-card-tone") === "APPROVED_RESULT" &&
          topCardApproved.textContent?.includes("Kết quả xử lý") &&
          topCardApproved.textContent?.includes("Đã chuyển giao ca thành công") &&
          topCardApproved.textContent?.includes(
            "Phân công đã được chuyển từ Lê Minh Tuấn sang Phạm Thu Trang."
          ) &&
          !topCardApproved.textContent?.includes("Đủ điều kiện chuyển giao ca") &&
          !topCardApproved.textContent?.includes("Xem chi tiết điều kiện") &&
          !h.byTestId("eligibility-advisory-notes"),
        "SW-F01/F03 violated on APPROVED SW-01 top Information Card"
      );
      // Zero duplicate Kết quả xử lý headings
      const ketQuaHeadings = Array.from(h.container.querySelectorAll("h2")).filter(
        (el) => el.textContent?.trim() === "Kết quả xử lý"
      );
      assert(
        ketQuaHeadings.length === 1,
        `Expected exactly 1 'Kết quả xử lý' heading on APPROVED SW-01, found ${ketQuaHeadings.length}`
      );
      // SW-F02: Direction = "Đã chuyển giao ca" & recipient highlighted, original requester preserved
      assert(
        h.byTestId("swap-transfer-direction-connector")?.textContent?.trim() ===
          "Đã chuyển giao ca" &&
          h.byTestId("swap-recipient-owner-highlight")?.textContent?.includes(
            "Đang giữ phân công mới"
          ) &&
          h.byTestId("swap-requester-card")?.textContent?.includes("Lê Minh Tuấn") &&
          h.byTestId("swap-recipient-card")?.textContent?.includes("Phạm Thu Trang"),
        "SW-F02 violated on APPROVED SW-01 transfer direction"
      );
      // SW-F05: Displayed Approval Time is 12/11/2026 09:00 (not 11/12/2026!)
      assert(
        h.byTestId("swap-terminal-decision-meta")?.textContent?.includes(
          "12/11/2026 09:00"
        ),
        "SW-F05 violated: Displayed approval time must match controlled Business Clock 12/11/2026 09:00"
      );
      // Toast visible on SW-01 right after commit
      assert(
        Boolean(h.byTestId("multi-domain-toast-banner")) &&
          h.byTestId("multi-domain-toast-banner")?.textContent?.includes("SW-2026-001"),
        "Success toast should appear on SW-01 immediately after approval"
      );

      // SW-F04: Switch from SW-01 -> SW-02 via QC strip "Case tiếp theo (SW-02)"
      h.click(h.byTestId("qc-strip-next-case"), "Switch SW-01 -> SW-02");
      assert(
        h.getPath() === "/manager/approvals/shift-swaps/SW-REQ-002",
        `Expected SW-REQ-002 route, got ${h.getPath()}`
      );
      assert(
        !h.byTestId("multi-domain-toast-banner"),
        "SW-F04 violated: Toast from SW-01 leaked onto SW-02 after case switch!"
      );

      // Now test REJECT branch on SW-02 in UI (SW-F01 + SW-F02 + SW-F04 Reset)
      h.click(h.byTextButton("Từ chối"), "Open Reject sheet on SW-02");
      h.setTextareaValue("Cần giữ nhân sự ca sáng cho quầy thu ngân");
      h.click(h.byTextButton("Xác nhận từ chối"), "Confirm Reject SW-02");

      const topCardRejected = h.byTestId("compact-eligibility-summary-card");
      assert(
        topCardRejected?.getAttribute("data-card-tone") === "REJECTED_RESULT" &&
          topCardRejected.textContent?.includes("Yêu cầu đã bị từ chối") &&
          topCardRejected.textContent?.includes("Phân công vẫn thuộc Lê Minh Tuấn.") &&
          !topCardRejected.textContent?.includes("Đủ điều kiện chuyển giao ca"),
        "SW-F01 violated on REJECTED SW-02 top Information Card"
      );
      assert(
        h.byTestId("swap-transfer-direction-connector")?.textContent?.trim() ===
          "Không chuyển giao ca" &&
          !h.container.textContent?.includes("Nhường ca dự kiến") &&
          h.byTestId("swap-requester-owner-highlight")?.textContent?.includes(
            "Vẫn giữ phân công"
          ) &&
          h.byTestId("swap-current-assignment-owner")?.textContent?.includes(
            "Lê Minh Tuấn"
          ),
        "SW-F02 violated on REJECTED SW-02 transfer direction"
      );
      assert(
        Boolean(h.byTestId("multi-domain-toast-banner")),
        "Reject success toast should appear on SW-02"
      );

      // SW-F04: Reset scenario SW-02 -> transient toast MUST clear immediately!
      h.triggerResetScenario("SW-02");
      assert(
        !h.byTestId("multi-domain-toast-banner"),
        "SW-F04 violated: Transient toast must clear when resetting SW-02 scenario!"
      );
      assert(
        h.byTestId("compact-eligibility-summary-card")?.getAttribute("data-card-tone") ===
          "ELIGIBLE",
        "After reset, SW-02 must cleanly return to ELIGIBLE WAITING_MANAGER state"
      );
    } finally {
      h.cleanup();
      multiDomainApprovalStore.resetAllMultiDomainData();
      clearAllPersistedQcReviewStorage();
    }
  }
);

// ---------------------------------------------------------------------------
// SUITE 3 — SECTION 7: QC CONTROLLER ISOLATED VERIFICATION & 5-LAYER HONESTY
// ---------------------------------------------------------------------------
runSuite(
  "SW-R131-03",
  "QC Controller SW-01 & SW-02 Isolated 3-Branch Verification, 5-Layer Honesty Matrix, Zero Auto-BA-Acceptance & Zero QCC-25 Box Nesting",
  () => {
    for (const id of ["SW-01", "SW-02"] as const) {
      const res = executeIsolatedQcScenarioVerification(id, 0);
      assert(res.passed, `${id} isolated QC verification must pass`);
      assert(
        res.resultClassification === "EXECUTABLE_FULL_PATH_PASS",
        `${id} expected EXECUTABLE_FULL_PATH_PASS, got ${res.resultClassification}`
      );
      assert(
        Boolean(res.verificationLayers) &&
          res.verificationLayers!.businessRuleVerification.status === "PASSED" &&
          res.verificationLayers!.stateMutationVerification.status === "PASSED" &&
          res.verificationLayers!.uiInteractionVerification.status ===
            "NOT_RUN_IN_ADAPTER_MODE" &&
          res.verificationLayers!.screenshotEvidence.status === "MANUAL_BA_REQUIRED" &&
          res.verificationLayers!.humanBaAcceptance.status ===
            "MANUAL_ONLY_NEVER_AUTO_ACCEPTED",
        `${id} 5-layer honest verification metadata incomplete`
      );
      assert(
        (res.branchDiffSnapshots?.length ?? 0) === 3,
        `${id} expected 3 isolated branch Before/After snapshots (Approve/Reject/TimeFence), got ${res.branchDiffSnapshots?.length}`
      );
    }

    // Mounted QC Controller UI renders 5-layer matrix & branch diffs cleanly without QCC-25 box nesting
    clearAllPersistedQcReviewStorage();
    multiDomainApprovalStore.resetAllMultiDomainData();
    const hQc = mountShiftSwapApp(["/manager/qc/shift-swaps"]);
    try {
      hQc.click(hQc.byTestId("qc-verify-SW-01"), "Run verification SW-01");
      hQc.click(hQc.byTestId("qc-expand-SW-01"), "Expand SW-01");
      const drawer = hQc.byTestId("qc-drawer-SW-01");
      const layers = hQc.byTestId("qc-verification-layers-SW-01");
      const branches = hQc.byTestId("qc-branch-diffs-SW-01");
      assert(
        Boolean(drawer) &&
          Boolean(layers) &&
          Boolean(branches) &&
          layers!.textContent?.includes("NOT_RUN_IN_ADAPTER_MODE") &&
          layers!.textContent?.includes("NOT_REVIEWED") &&
          drawer!.textContent?.includes("Simulated Business Clock"),
        "Mounted /manager/qc/shift-swaps must render 5-layer breakdown, isolated branch diffs, Business Clock, and preserve NOT_REVIEWED BA status"
      );
      const nestedBoxes = drawer!.querySelectorAll(
        "div.border.rounded-xl, div.border.rounded-2xl"
      );
      assert(
        nestedBoxes.length === 0,
        `QCC-25 violation inside upgraded SW-01 drawer: found ${nestedBoxes.length} nested bordered divs`
      );
    } finally {
      hQc.cleanup();
      clearAllPersistedQcReviewStorage();
    }
  }
);

console.log(`SUMMARY: ${passed} passed, ${failed} failed (total ${passed + failed} SW-01/SW-02 R1.3.1 suites)`);
if (failed > 0) process.exit(1);
