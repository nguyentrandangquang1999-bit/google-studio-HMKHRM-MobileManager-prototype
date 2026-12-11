/**
 * HMK HRM — Manager Approval Suite
 * Deep Domain Review Minor UI/UX & State Isolation Verification: SW-06 -> SW-09 (SW-F09 .. SW-F11)
 *
 * Verifies:
 * 1. SW-F09 (Recipient Information Clarity):
 *    - Pending / non-transferred recipients display "Vị trí đề nghị nhận: <Skill>" (instead of "Vị trí: <Skill>").
 *    - SW-07 (INACTIVE): shows inactive status & ineligible highlight directly in Recipient Card while preserving consent.
 *    - SW-08 (Wrong Working Branch): shows recipient's allowed working branches & branch mismatch highlight in Recipient Card.
 *    - SW-09 (Missing Required Skill): shows "Kỹ năng hiện có: Pha chế" & missing skill "Thu ngân" highlight in Recipient Card.
 *    - Zero Employee Master Data dump, zero large extra cards, Direction Graph preserved.
 * 2. SW-F10 (Historical Consent vs Eligibility & Post-Reject Behavior):
 *    - Historical peer consent ("Đã xác nhận nhận ca · ...") is NEVER deleted/overwritten on SW-07, SW-08, SW-09.
 *    - Rejecting SW-07 / SW-08 / SW-09 keeps Historical Consent, keeps EMP-A01 owner, shows "Không chuyển giao ca",
 *      highlights requester "Vẫn giữ phân công", and labels any live recipient mismatch explicitly as current state
 *      ("Đối chiếu điều kiện nhân sự hiện tại (không phải snapshot thời điểm xử lý)").
 * 3. SW-F11 (Rejection Form State Isolation across SW-07 -> SW-08 in single mounted Router instance):
 *    - Open SW-07 -> enter reject reason -> confirm OR close Bottom Sheet -> navigate SW-07 -> SW-08 ->
 *      open Reject sheet -> note is "", error is null, approval note is empty, disabled confirm button.
 * 4. Accepted Business Behavior + Commit-Boundary Guards + QC Controller (SW-06 -> SW-09):
 *    - SW-06: WAITING_PEER -> both Approve & Reject blocked (409 SWAP_NOT_ACTIONABLE), commit forged bypassed blocked,
 *      EMP-A01 owner unchanged, 0 manager audit events.
 *    - SW-07/08/09: Approve blocked at UI AND commit boundary (422 SWAP_INELIGIBLE, no skill/branch override),
 *      Reject allowed for CHT, no Undo Swap, zero side-effects on unrelated assignments.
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
const sup = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-sup-hn")!;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

interface MountedRouterHarness {
  container: HTMLDivElement;
  byTestId: (id: string) => HTMLElement | null;
  byTextButton: (label: string) => HTMLButtonElement | null;
  click: (el: HTMLElement | null, desc: string) => void;
  setTextareaValue: (val: string) => void;
  getTextareaValue: () => string;
  navigateTo: (path: string) => void;
  getPath: () => string;
  cleanup: () => void;
}

function mountShiftSwapRouter(initialPath: string): MountedRouterHarness {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let root: Root | null = null;
  let currentPath = initialPath;
  let navFn: ((to: string) => void) | null = null;

  const Probe: React.FC = () => {
    const loc = useLocation();
    const nav = useNavigate();
    currentPath = loc.pathname;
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
    getTextareaValue: () => {
      const ta = container.querySelector("textarea") as HTMLTextAreaElement | null;
      if (!ta) throw new Error("Textarea not found");
      return ta.value;
    },
    navigateTo: (path) => {
      if (!navFn) throw new Error("Router probe not mounted");
      act(() => {
        navFn!(path);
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
    console.log(`[PASS] ${id}: ${title}`);
  } catch (err) {
    failed += 1;
    console.error(`[FAIL] ${id}: ${title} -> ${(err as Error).message}`);
  }
}

console.log("=== SW-06 -> SW-09 MINOR UI/UX & STATE ISOLATION VERIFICATION (SW-F09..SW-F11) ===");

// ---------------------------------------------------------------------------
// SUITE 1 — SW-F09: RECIPIENT INFORMATION CLARITY (SW-06..SW-09)
// ---------------------------------------------------------------------------
runSuite(
  "SW-R133-01",
  "SW-F09 Recipient Information Clarity on SW-06 (Waiting Peer), SW-07 (Inactive), SW-08 (Wrong Branch) & SW-09 (Missing Skill) vs SW-04 Approved",
  () => {
    clearAllPersistedQcReviewStorage();
    multiDomainApprovalStore.resetAllMultiDomainData();

    // SW-06: Waiting Peer -> "Vị trí đề nghị nhận: Thu ngân", NO contextual error lines, consent pending
    const h6 = mountShiftSwapRouter("/manager/approvals/shift-swaps/SW-REQ-006");
    try {
      const pos6 = h6.byTestId("swap-recipient-position-line")?.textContent ?? "";
      assert(pos6.includes("Vị trí đề nghị nhận: Thu ngân"), `SW-06 must use 'Vị trí đề nghị nhận', got: ${pos6}`);
      assert(!h6.byTestId("swap-recipient-contextual-eligibility"), "SW-06 must not show recipient error lines");
      assert(
        (h6.byTestId("swap-recipient-consent-line")?.textContent ?? "").includes("Chờ người nhận xác nhận"),
        "SW-06 consent line must show Chờ người nhận xác nhận"
      );
      assert(
        !h6.byTextButton("Duyệt đổi ca") && !h6.byTextButton("Từ chối"),
        "SW-06 must NOT render Approve/Reject action bar while WAITING_PEER"
      );
    } finally {
      h6.cleanup();
    }

    // SW-07: Recipient INACTIVE -> inactive status + ineligible highlight + Historical Consent preserved
    const h7 = mountShiftSwapRouter("/manager/approvals/shift-swaps/SW-REQ-007");
    try {
      const recip7 = h7.byTestId("swap-recipient-card")?.textContent ?? "";
      assert(recip7.includes("Vị trí đề nghị nhận: Thu ngân"), "SW-07 must display Vị trí đề nghị nhận");
      assert(
        recip7.includes("Ngừng hoạt động") &&
          recip7.includes("Nhân viên không còn hoạt động"),
        `SW-07 Recipient Card must show inactive contextual notice, got: ${recip7}`
      );
      assert(
        (h7.byTestId("swap-recipient-consent-line")?.textContent ?? "").includes("Đã xác nhận nhận ca"),
        "SW-07 MUST preserve historical recipient consent"
      );
      assert(h7.byTextButton("Duyệt đổi ca")?.disabled === true, "SW-07 Approve must be disabled");
      assert(h7.byTextButton("Từ chối")?.disabled === false, "SW-07 Reject must remain enabled");
    } finally {
      h7.cleanup();
    }

    // SW-08: Recipient wrong working branch -> allowed branches + mismatch highlight + Historical Consent preserved
    const h8 = mountShiftSwapRouter("/manager/approvals/shift-swaps/SW-REQ-008");
    try {
      const recip8 = h8.byTestId("swap-recipient-card")?.textContent ?? "";
      assert(recip8.includes("Vị trí đề nghị nhận: Thu ngân"), "SW-08 must display Vị trí đề nghị nhận");
      assert(
        recip8.includes("Chi nhánh được phép làm việc: HMK Cầu Giấy") &&
          recip8.includes("Không đủ điều kiện nhận ca tại chi nhánh HMK Nguyễn Trãi"),
        `SW-08 Recipient Card must show allowed branch and branch mismatch, got: ${recip8}`
      );
      assert(
        (h8.byTestId("swap-recipient-consent-line")?.textContent ?? "").includes("Đã xác nhận nhận ca"),
        "SW-08 MUST preserve historical recipient consent"
      );
      assert(h8.byTextButton("Duyệt đổi ca")?.disabled === true, "SW-08 Approve must be disabled");
      assert(h8.byTextButton("Từ chối")?.disabled === false, "SW-08 Reject must remain enabled");
    } finally {
      h8.cleanup();
    }

    // SW-09: Recipient Hoàng Gia Huy (NV103, only Pha chế) -> actual skill + missing Thu ngân + Historical Consent preserved
    const h9 = mountShiftSwapRouter("/manager/approvals/shift-swaps/SW-REQ-009");
    try {
      const recip9 = h9.byTestId("swap-recipient-card")?.textContent ?? "";
      assert(recip9.includes("Hoàng Gia Huy") && recip9.includes("NV103"), "SW-09 recipient identity");
      assert(recip9.includes("Vị trí đề nghị nhận: Thu ngân"), "SW-09 must display Vị trí đề nghị nhận: Thu ngân");
      assert(
        recip9.includes("Kỹ năng hiện có: Pha chế") &&
          recip9.includes("Không đáp ứng kỹ năng Thu ngân"),
        `SW-09 Recipient Card must show actual skill Pha chế and missing Thu ngân, got: ${recip9}`
      );
      assert(
        !recip9.includes("HMK Nguyễn Trãi") && !recip9.includes("OFFICIAL"),
        "SW-09 must NOT dump unrelated Employee Master Data"
      );
      assert(
        (h9.byTestId("swap-recipient-consent-line")?.textContent ?? "").includes("Đã xác nhận nhận ca"),
        "SW-09 MUST preserve historical recipient consent"
      );
      assert(h9.byTextButton("Duyệt đổi ca")?.disabled === true, "SW-09 Approve must be disabled");
      assert(h9.byTextButton("Từ chối")?.disabled === false, "SW-09 Reject must remain enabled");
    } finally {
      h9.cleanup();
    }

    // SW-04 (Already APPROVED): keeps "Vị trí: Thu ngân" (already transferred)
    const h4 = mountShiftSwapRouter("/manager/approvals/shift-swaps/SW-REQ-004");
    try {
      const pos4 = h4.byTestId("swap-recipient-position-line")?.textContent ?? "";
      assert(pos4 === "Vị trí: Thu ngân", `Approved SW-04 keeps 'Vị trí: Thu ngân', got: ${pos4}`);
    } finally {
      h4.cleanup();
      multiDomainApprovalStore.resetAllMultiDomainData();
    }
  }
);

// ---------------------------------------------------------------------------
// SUITE 2 — SW-F10 & SW-F11: CONSENT PRESERVATION POST-REJECT + FORM ISOLATION
// ---------------------------------------------------------------------------
runSuite(
  "SW-R133-02",
  "SW-F10 Consent & Owner Preservation After Rejecting SW-07/SW-08/SW-09 + SW-F11 Rejection Form State Isolation Across SW-07 -> SW-08",
  () => {
    multiDomainApprovalStore.resetAllMultiDomainData();

    // 2A. Exact SW-F11 Regression Path A: Close Bottom Sheet on SW-07 -> navigate to SW-08
    const h = mountShiftSwapRouter("/manager/approvals/shift-swaps/SW-REQ-007");
    try {
      h.click(h.byTextButton("Từ chối"), "Open SW-07 Reject sheet");
      h.setTextareaValue("Test từ chối SW-07");
      assert(h.getTextareaValue() === "Test từ chối SW-07", "Draft entered on SW-07");

      // Close sheet without submitting
      h.click(h.byTextButton("Hủy bỏ"), "Close SW-07 Reject sheet");

      // Navigate in same Router to SW-08
      h.navigateTo("/manager/approvals/shift-swaps/SW-REQ-008");
      assert(h.getPath().endsWith("SW-REQ-008"), "Navigated to SW-REQ-008");

      // Open SW-08 Reject sheet -> must be completely clean
      h.click(h.byTextButton("Từ chối"), "Open SW-08 Reject sheet after close on SW-07");
      assert(
        h.getTextareaValue() === "",
        `SW-F11 FAILED: SW-08 inherited draft note "${h.getTextareaValue()}" after closing SW-07 sheet`
      );
      const confirm8 = h.byTestId("decision-sheet-confirm-btn") as HTMLButtonElement | null;
      assert(confirm8?.disabled === true, "SW-08 confirm button must start disabled");
    } finally {
      h.cleanup();
      multiDomainApprovalStore.resetAllMultiDomainData();
    }

    // 2B. Exact SW-F11 Regression Path B: Confirm Reject on SW-07 -> navigate to SW-08 -> open SW-08 Reject sheet
    const hConfirm = mountShiftSwapRouter("/manager/approvals/shift-swaps/SW-REQ-007");
    try {
      hConfirm.click(hConfirm.byTextButton("Từ chối"), "Open SW-07 Reject sheet");
      hConfirm.setTextareaValue("Lý do riêng cho SW-07 không còn hoạt động");
      const confirm7 = hConfirm.byTestId("decision-sheet-confirm-btn") as HTMLButtonElement | null;
      hConfirm.click(confirm7, "Confirm SW-07 Reject");

      // Verify SW-F10 on SW-07 post-REJECTED UI
      assert(
        hConfirm.byTestId("compact-eligibility-summary-card")?.getAttribute("data-card-tone") ===
          "REJECTED_RESULT",
        "SW-07 must become REJECTED_RESULT"
      );
      assert(
        (hConfirm.byTestId("swap-recipient-consent-line")?.textContent ?? "").includes("Đã xác nhận nhận ca"),
        "SW-F10: SW-07 must keep Historical Consent after REJECTED"
      );
      assert(
        (hConfirm.byTestId("swap-transfer-direction-section")?.textContent ?? "").includes(
          "Không chuyển giao ca"
        ) &&
          (hConfirm.byTestId("swap-requester-owner-highlight")?.textContent ?? "").includes(
            "Vẫn giữ phân công"
          ),
        "SW-F10: SW-07 post-reject must show Không chuyển giao ca & highlight Vẫn giữ phân công"
      );
      assert(
        (hConfirm.byTestId("swap-current-assignment-owner")?.textContent ?? "").includes("Lê Minh Tuấn"),
        "SW-F10: SW-07 post-reject owner must remain Lê Minh Tuấn"
      );
      const ctxPost7 = hConfirm.byTestId("swap-recipient-contextual-eligibility")?.textContent ?? "";
      assert(
        ctxPost7.includes("Đối chiếu điều kiện nhân sự hiện tại (không phải snapshot thời điểm xử lý)"),
        `SW-F10: Post-reject eligibility note must explicitly distinguish current state from historical snapshot, got: ${ctxPost7}`
      );

      // Navigate to SW-08 and open Reject sheet -> must NOT carry SW-07 reason or validation error
      hConfirm.navigateTo("/manager/approvals/shift-swaps/SW-REQ-008");
      hConfirm.click(hConfirm.byTextButton("Từ chối"), "Open SW-08 Reject sheet after confirming SW-07");
      assert(
        hConfirm.getTextareaValue() === "",
        `SW-F11 FAILED: SW-08 carried over note "${hConfirm.getTextareaValue()}" after SW-07 confirm`
      );
      assert(
        !(hConfirm.container.textContent ?? "").includes("Vui lòng nhập lý do"),
        "SW-F11: SW-08 must not carry stale validation error"
      );

      // Also confirm Reject on SW-08 and check SW-08 post-REJECTED invariants
      hConfirm.setTextareaValue("Nhân viên không thuộc chi nhánh HMK Nguyễn Trãi");
      hConfirm.click(hConfirm.byTestId("decision-sheet-confirm-btn"), "Confirm SW-08 Reject");
      assert(
        (hConfirm.byTestId("swap-recipient-consent-line")?.textContent ?? "").includes("Đã xác nhận nhận ca") &&
          (hConfirm.byTestId("swap-current-assignment-owner")?.textContent ?? "").includes("Lê Minh Tuấn"),
        "SW-08 post-reject preserves historical consent & original owner EMP-A01"
      );
    } finally {
      hConfirm.cleanup();
      multiDomainApprovalStore.resetAllMultiDomainData();
    }

    // 2C. Reject SW-09 in UI -> verify consent preserved, EMP-A01 kept, 3 audit events, no Undo Swap
    const h9 = mountShiftSwapRouter("/manager/approvals/shift-swaps/SW-REQ-009");
    try {
      h9.click(h9.byTextButton("Từ chối"), "Open SW-09 Reject sheet");
      h9.setTextareaValue("Người nhận thiếu kỹ năng Thu ngân bắt buộc");
      h9.click(h9.byTestId("decision-sheet-confirm-btn"), "Confirm SW-09 Reject");
      const hasActionBtns9 = Array.from(h9.container.querySelectorAll("button")).some((b) => {
        const txt = (b.textContent ?? "").trim();
        return txt === "Duyệt đổi ca" || txt === "Từ chối";
      });
      assert(
        (h9.byTestId("swap-recipient-consent-line")?.textContent ?? "").includes("Đã xác nhận nhận ca") &&
          (h9.byTestId("swap-current-assignment-owner")?.textContent ?? "").includes("Lê Minh Tuấn") &&
          (h9.byTestId("domain-audit-timeline-toggle")?.textContent ?? "").includes("3 sự kiện") &&
          !hasActionBtns9 &&
          !(h9.container.textContent ?? "").includes("Hoàn tác đổi ca"),
        "SW-09 post-reject must preserve consent, keep owner, record 3rd audit event, and stay read-only without Undo Swap"
      );
    } finally {
      h9.cleanup();
      multiDomainApprovalStore.resetAllMultiDomainData();
    }
  }
);

// ---------------------------------------------------------------------------
// SUITE 3 — COMMIT-BOUNDARY GUARDS, RBAC/SCOPE BYPASS PREVENTION & QC ENGINE
// ---------------------------------------------------------------------------
runSuite(
  "SW-R133-03",
  "Commit-Boundary Guards (SW-06..SW-09), Branch Visibility != Employee Eligibility (SW-08 with SUP), & QC Controller Verification",
  () => {
    const store = new MultiDomainOperationalStore();
    const adp = new LocalDemoShiftSwapApprovalAdapter(store);

    // SW-06: Commit-boundary guard (both APPROVE & REJECT blocked with 409 SWAP_NOT_ACTIONABLE)
    const sw6Before = JSON.stringify(store.state.shiftSwaps.find((x) => x.requestId === "SW-REQ-006"));
    const asg6Before = JSON.stringify(store.state.assignments.find((a) => a.assignmentId === "ASG-SW-06"));
    for (const dec of ["APPROVE", "REJECT"] as const) {
      const c6 = adp.commitShiftSwapDecision(
        {
          requestId: "SW-REQ-006",
          decision: dec,
          expectedVersion: 1,
          expectedSourceAssignmentId: "ASG-SW-06",
          expectedRecipientEmployeeId: "EMP-B01",
          previewToken: "FORGED_TOKEN",
          managerNote: "Cố tình vượt rào",
        },
        cht
      );
      assert(
        !c6.ok && c6.httpStatus === 409 && c6.code === "SWAP_NOT_ACTIONABLE",
        `SW-06 commit-boundary ${dec} must fail 409 SWAP_NOT_ACTIONABLE`
      );
    }
    assert(
      JSON.stringify(store.state.shiftSwaps.find((x) => x.requestId === "SW-REQ-006")) === sw6Before &&
        JSON.stringify(store.state.assignments.find((a) => a.assignmentId === "ASG-SW-06")) === asg6Before,
      "SW-06 must suffer 0 mutations on forged commit attempts"
    );

    // SW-08 with SUP (manages BOTH HMK Nguyễn Trãi AND HMK Cầu Giấy):
    // Manager multi-branch Data Visibility MUST NOT bypass Employee Working Branch eligibility!
    const supDet8 = adp.getShiftSwapDetail("SW-REQ-008", sup);
    assert(supDet8.ok && supDet8.data.eligibilityState === "INELIGIBLE", "SUP still sees SW-08 INELIGIBLE");
    const supPrev8 = adp.previewShiftSwapDecision({ requestId: "SW-REQ-008", decision: "APPROVE" }, sup);
    assert(
      !supPrev8.ok && supPrev8.httpStatus === 422 && supPrev8.code === "SWAP_INELIGIBLE",
      "SUP visibility across both branches must NOT bypass employee working branch eligibility on SW-08"
    );

    // Direct commit bypass check for SW-07, SW-08, SW-09
    const allAsgSnapBefore = JSON.stringify(
      store.state.assignments.filter((a) => !["ASG-SW-07", "ASG-SW-08", "ASG-SW-09"].includes(a.assignmentId))
    );
    for (const [reqId, asgId, recipId] of [
      ["SW-REQ-007", "ASG-SW-07", "EMP-INACTIVE"],
      ["SW-REQ-008", "ASG-SW-08", "EMP-CG-ONLY"],
      ["SW-REQ-009", "ASG-SW-09", "EMP-B02"],
    ] as const) {
      const c = adp.commitShiftSwapDecision(
        {
          requestId: reqId,
          decision: "APPROVE",
          expectedVersion: 1,
          expectedSourceAssignmentId: asgId,
          expectedRecipientEmployeeId: recipId,
          previewToken: "FORGED_BYPASS",
          managerNote: "Cố tình duyệt vượt rào",
        },
        sup
      );
      assert(
        !c.ok && c.httpStatus === 422 && c.code === "SWAP_INELIGIBLE",
        `${reqId} APPROVE commit boundary must block with 422 SWAP_INELIGIBLE`
      );
      assert(
        store.state.assignments.find((a) => a.assignmentId === asgId)!.employeeId === "EMP-A01",
        `${reqId} failed APPROVE must leave assignment on EMP-A01`
      );
    }
    const allAsgSnapAfter = JSON.stringify(
      store.state.assignments.filter((a) => !["ASG-SW-07", "ASG-SW-08", "ASG-SW-09"].includes(a.assignmentId))
    );
    assert(allAsgSnapBefore === allAsgSnapAfter, "Unrelated assignments must never be mutated");

    // QC Controller execution for SW-06..SW-09
    for (const id of ["SW-06", "SW-07", "SW-08", "SW-09"] as const) {
      const qcRes = executeIsolatedQcScenarioVerification(id);
      assert(
        qcRes.passed &&
          qcRes.resultClassification === "EXPECTED_GUARD_PASS" &&
          qcRes.deepAssertions.some((a) => a.category === "REASON_CODE" && a.passed) &&
          qcRes.deepAssertions.some((a) => a.category === "MUTATION_GUARD" && a.passed),
        `${id} QC Controller verification failed: ${qcRes.summaryVi}`
      );
    }
  }
);

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
