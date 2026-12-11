/**
 * HMK HRM — Manager Approval Suite
 * Deep Domain Review Remediation Verification: SW-03, SW-04 & SW-05 (SW-F06 .. SW-F08)
 *
 * Verifies:
 * 1. SW-F06 (SW-03 + shared Shift Swap Rejection Bottom Sheet):
 *    - Confirm Reject button is disabled with neutral styling (bg-slate-200 / text-slate-400, NOT bg-rose-600)
 *      when reason is empty, whitespace-only, or < 3 trimmed characters.
 *    - Confirm Reject button turns active rose-red when trimmed reason >= 3 characters.
 *    - Adapter commit rejects "", "   ", "ab", "  a  " with 422 REJECT_REASON_REQUIRED and 0 mutation.
 *    - Valid reject transitions SW-03 -> REJECTED, keeps original owner (EMP-A01), saves note, records
 *      Simulated Business Clock timestamp (12/11/2026 09:00), and appends 3rd audit event.
 *    - Ineligible recipient (SW-10 overlap): Approve disabled, Reject enabled & succeeds without mutating ASG-SW-10.
 * 2. SW-F07 & SW-F08 (SW-04 & SW-05 Historical Timeline, Time Fence Chronology & Audit Completeness):
 *    - Submitted <= Peer Accepted <= Manager Decision <= Time Fence Cutoff (4h before shift start).
 *    - Complete 3-event audit trail matching terminal decision, actor (Nguyễn Minh Anh · Cửa hàng trưởng (CHT)),
 *      decidedAtDisplay, and note/reason.
 *    - Collapsed DomainAuditTimelineCard shows exact "3 sự kiện" and latest event/timestamp; expanded view shows
 *      all 3 events chronologically; repeated opens add 0 audit events; no action footer & no Undo Swap.
 *    - SW-04 shows EMP-B01 as Current Assignment Owner; SW-05 shows EMP-A01.
 * 3. Section 4 Cross-Scenario Historical Consistency & QC Controller:
 *    - Audits all terminal/historical Shift Swap fixtures (SW-04, SW-05, SW-SUP-16-PRIOR, SW-17, SW-06)
 *      and lifecycle transitions (SW-16 chained swap, XDOM-01 INVALIDATED_BY_LEAVE, pre-peer CANCELLED).
 *    - Runs executeIsolatedQcScenarioVerification for SW-03, SW-04, SW-05 with EXPECTED_GUARD_PASS
 *      and honest 5-layer breakdown (humanBaAcceptance = MANUAL_ONLY_NEVER_AUTO_ACCEPTED).
 */

import "./_setupJsdomEnv";
import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ManagerApprovalProvider } from "@/context/ManagerApprovalContext";
import { MultiDomainApprovalProvider } from "@/context/MultiDomainApprovalContext";
import { ShiftSwapDetailScreen } from "@/screens/manager/ShiftSwapDetailScreen";
import {
  MultiDomainOperationalStore,
  multiDomainApprovalStore,
} from "@/services/multiDomainApprovalStore";
import { LocalDemoShiftSwapApprovalAdapter } from "@/services/shiftSwapApprovalAdapter";
import { LocalDemoLeaveApprovalAdapter } from "@/services/leaveApprovalAdapter";
import { executeIsolatedQcScenarioVerification } from "@/services/multiDomainQcControllerService";
import { clearAllPersistedQcReviewStorage } from "@/services/qcReviewPersistenceService";
import { MANAGER_DEMO_PERSONAS } from "@/data/managerDemoTickets";

const cht = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-cht-nt")!;
const sup = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-sup-hn")!;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function parseViDateTimeMs(display: string | null | undefined): number | null {
  if (!display) return null;
  const m = display.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})$/);
  if (!m) return null;
  const [, dd, mm, yyyy, hh, min] = m;
  const ms = Date.parse(`${yyyy}-${mm}-${dd}T${hh}:${min}:00+07:00`);
  return Number.isNaN(ms) ? null : ms;
}

interface MountedHarness {
  container: HTMLDivElement;
  byTestId: (id: string) => HTMLElement | null;
  byTextButton: (label: string) => HTMLButtonElement | null;
  click: (el: HTMLElement | null, desc: string) => void;
  setTextareaValue: (val: string) => void;
  cleanup: () => void;
}

function mountShiftSwapDetail(requestId: string): MountedHarness {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let root: Root | null = null;

  act(() => {
    root = createRoot(container);
    root.render(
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

console.log("=== SW-03, SW-04 & SW-05 DEEP DOMAIN REMEDIATION VERIFICATION (SW-F06..SW-F08) ===");

// ---------------------------------------------------------------------------
// SUITE 1 — SW-F06: REJECTION REASON VALIDATION UX (SW-03 UI & ADAPTER + SW-10)
// ---------------------------------------------------------------------------
runSuite(
  "SW-R132-01",
  "SW-F06 Rejection Reason Validation UX on SW-03 (UI Disabled Neutral Button -> Active Rose-Red + Adapter 422 Guard + SW-10 Ineligible Reject)",
  () => {
    clearAllPersistedQcReviewStorage();
    multiDomainApprovalStore.resetAllMultiDomainData();

    // 1A. JSDOM Mounted UI Test on SW-03
    const h = mountShiftSwapDetail("SW-REQ-003");
    try {
      const card = h.byTestId("compact-eligibility-summary-card");
      assert(
        Boolean(card) && (card?.textContent ?? "").includes("Điều kiện xử lý"),
        "SW-03 initial card must render Điều kiện xử lý"
      );

      const rejectFooterBtn = h.byTextButton("Từ chối");
      assert(rejectFooterBtn && !rejectFooterBtn.disabled, "SW-03 Từ chối button must be enabled");
      h.click(rejectFooterBtn, "Open SW-03 Reject Sheet");

      const confirmBtn = h.byTestId("decision-sheet-confirm-btn") as HTMLButtonElement | null;
      const hintEl = h.byTestId("reject-reason-validation-hint");
      assert(confirmBtn, "Decision confirm button must render");
      assert(hintEl, "Reject reason validation hint must render");

      // Empty "" -> disabled + neutral slate styling (NOT bg-rose-600)
      assert(confirmBtn.disabled === true, "Confirm button must be disabled when reason is empty");
      assert(
        confirmBtn.className.includes("bg-slate-200") &&
          confirmBtn.className.includes("text-slate-400") &&
          !confirmBtn.className.includes("bg-rose-600"),
        `Disabled button must use neutral slate classes (not red), got: ${confirmBtn.className}`
      );

      // Whitespace-only "    " -> still disabled & neutral
      h.setTextareaValue("    ");
      assert(confirmBtn.disabled === true, "Whitespace-only reason must keep confirm button disabled");
      assert(!confirmBtn.className.includes("bg-rose-600"), "Whitespace-only must NOT show rose-red");

      // < 3 trimmed chars ("ab", "  a ") -> still disabled & neutral
      h.setTextareaValue("ab");
      assert(confirmBtn.disabled === true, "2-char reason must keep confirm button disabled");
      h.setTextareaValue("  a ");
      assert(confirmBtn.disabled === true, "1-char padded reason must keep confirm button disabled");

      // Trying to click disabled confirm must NOT mutate SW-REQ-003
      h.click(confirmBtn, "Attempt disabled click");
      const reqBeforeValid = multiDomainApprovalStore.state.shiftSwaps.find(
        (x) => x.requestId === "SW-REQ-003"
      )!;
      assert(reqBeforeValid.status === "WAITING_MANAGER", "Disabled click must not mutate SW-REQ-003");

      // Valid reason (>= 3 trimmed chars) -> enabled & rose-red
      h.setTextareaValue("  Cần giữ nhân sự kiểm kê ca chính  ");
      const confirmBtnAfter = h.byTestId("decision-sheet-confirm-btn") as HTMLButtonElement | null;
      assert(confirmBtnAfter && confirmBtnAfter.disabled === false, "Valid >= 3 char reason must enable confirm button");
      assert(
        confirmBtnAfter.className.includes("bg-rose-600") &&
          confirmBtnAfter.className.includes("text-white"),
        `Enabled reject button must use rose-red active styling, got: ${confirmBtnAfter.className}`
      );
      assert(
        (h.byTestId("reject-reason-validation-hint")?.textContent ?? "").includes("Lý do hợp lệ"),
        "Hint must acknowledge valid reject reason"
      );

      h.click(confirmBtnAfter, "Confirm SW-03 Reject");

      // Verify post-reject UI state
      const postCard = h.byTestId("compact-eligibility-summary-card");
      assert(
        postCard?.getAttribute("data-card-tone") === "REJECTED_RESULT",
        "SW-03 card must transition to REJECTED_RESULT"
      );
      assert(
        (h.byTestId("swap-transfer-direction-section")?.textContent ?? "").includes(
          "Không chuyển giao ca"
        ),
        "Post-reject direction must show Không chuyển giao ca"
      );
      assert(
        (h.byTestId("swap-current-assignment-owner")?.textContent ?? "").includes(
          "Lê Minh Tuấn"
        ),
        "Post-reject assignment owner must remain Lê Minh Tuấn"
      );
      assert(
        !Array.from(h.container.querySelectorAll("button")).some((b) => {
          const txt = (b.textContent ?? "").trim();
          return txt === "Duyệt đổi ca" || txt === "Từ chối";
        }),
        "Action buttons must disappear after REJECTED"
      );

      // Audit timeline must show 3 events including manager reject at Simulated Business Clock
      const auditToggle = h.byTestId("domain-audit-timeline-toggle");
      assert(
        (auditToggle?.textContent ?? "").includes("3 sự kiện") &&
          (auditToggle?.textContent ?? "").includes("12/11/2026 09:00"),
        `Collapsed audit card must show 3 events & 12/11/2026 09:00, got: ${auditToggle?.textContent}`
      );
      h.click(auditToggle, "Expand SW-03 audit timeline");
      const auditBody = h.byTestId("domain-audit-timeline-events")?.textContent ?? "";
      assert(
        auditBody.includes("Từ chối đổi ca") &&
          auditBody.includes("Cần giữ nhân sự kiểm kê ca chính"),
        "Expanded SW-03 audit must include reject event and trimmed reason"
      );
    } finally {
      h.cleanup();
      multiDomainApprovalStore.resetAllMultiDomainData();
    }

    // 1B. Adapter commit-time validation guard (zero assignment mutation on invalid reasons)
    const iso = new MultiDomainOperationalStore();
    const adp = new LocalDemoShiftSwapApprovalAdapter(iso);
    const prev = adp.previewShiftSwapDecision({ requestId: "SW-REQ-003", decision: "REJECT" }, cht);
    assert(prev.ok, "SW-03 reject preview must succeed");
    const swBefore = iso.state.shiftSwaps.find((x) => x.requestId === "SW-REQ-003")!;
    const auditBefore = swBefore.auditTrail.length;

    for (const bad of ["", "   ", "ab", "  a  "]) {
      const badCom = adp.commitShiftSwapDecision(
        {
          requestId: "SW-REQ-003",
          decision: "REJECT",
          expectedVersion: prev.data.expectedVersion,
          expectedSourceAssignmentId: prev.data.expectedSourceAssignmentId,
          expectedRecipientEmployeeId: prev.data.expectedRecipientEmployeeId,
          previewToken: prev.data.previewToken,
          managerNote: bad,
        },
        cht
      );
      assert(
        !badCom.ok && badCom.httpStatus === 422 && badCom.code === "REJECT_REASON_REQUIRED",
        `Adapter must block "${bad}" with 422 REJECT_REASON_REQUIRED`
      );
    }
    assert(
      swBefore.status === "WAITING_MANAGER" &&
        swBefore.auditTrail.length === auditBefore &&
        iso.state.assignments.find((a) => a.assignmentId === "ASG-SW-03")!.employeeId === "EMP-A01",
      "Failed reject commits must produce 0 mutations"
    );

    // 1C. Rule preservation: SW-10 ineligible recipient (Approve disabled, Reject still enabled & works)
    multiDomainApprovalStore.resetAllMultiDomainData();
    const h10 = mountShiftSwapDetail("SW-REQ-010");
    try {
      const approveBtn10 = h10.byTextButton("Duyệt đổi ca");
      const rejectBtn10 = h10.byTextButton("Từ chối");
      assert(approveBtn10?.disabled === true, "SW-10 Approve button must be disabled (overlap)");
      assert(rejectBtn10 && rejectBtn10.disabled === false, "SW-10 Reject button must remain enabled");

      h10.click(rejectBtn10, "Open SW-10 Reject sheet");
      const confirm10 = h10.byTestId("decision-sheet-confirm-btn") as HTMLButtonElement | null;
      assert(confirm10?.disabled === true, "SW-10 reject confirm disabled when blank");
      h10.setTextareaValue("Người nhận bị trùng giờ ca khác");
      const confirm10After = h10.byTestId("decision-sheet-confirm-btn") as HTMLButtonElement | null;
      assert(confirm10After?.disabled === false, "SW-10 reject confirm enabled when >= 3 chars");
      h10.click(confirm10After, "Commit SW-10 Reject");

      const asg10 = multiDomainApprovalStore.state.assignments.find(
        (a) => a.assignmentId === "ASG-SW-10"
      )!;
      assert(
        asg10.employeeId === "EMP-A01" &&
          h10.byTestId("compact-eligibility-summary-card")?.getAttribute("data-card-tone") ===
            "REJECTED_RESULT",
        "SW-10 reject must close request cleanly without mutating requester assignment"
      );
    } finally {
      h10.cleanup();
      multiDomainApprovalStore.resetAllMultiDomainData();
    }
  }
);

// ---------------------------------------------------------------------------
// SUITE 2 — SW-F07 & SW-F08: SW-04 & SW-05 HISTORICAL TIMELINE, AUDIT & READ-ONLY UI
// ---------------------------------------------------------------------------
runSuite(
  "SW-R132-02",
  "SW-F07 & SW-F08 Historical Timeline Integrity, Audit Completeness (3 Events) & Read-Only UI on SW-04 and SW-05",
  () => {
    multiDomainApprovalStore.resetAllMultiDomainData();

    // 2A. SW-04 (Historical APPROVED)
    const h4 = mountShiftSwapDetail("SW-REQ-004");
    try {
      const card4 = h4.byTestId("compact-eligibility-summary-card");
      assert(card4?.getAttribute("data-card-tone") === "APPROVED_RESULT", "SW-04 tone must be APPROVED_RESULT");
      assert(
        (card4?.textContent ?? "").includes("Kết quả xử lý") &&
          (card4?.textContent ?? "").includes("09/11/2026 15:20") &&
          (card4?.textContent ?? "").includes("Nguyễn Minh Anh"),
        "SW-04 top result card must display consolidated decision metadata"
      );
      assert(
        (h4.byTestId("swap-transfer-direction-section")?.textContent ?? "").includes("Đã chuyển giao ca"),
        "SW-04 must show Đã chuyển giao ca"
      );
      assert(
        (h4.byTestId("swap-current-assignment-owner")?.textContent ?? "").includes("Phạm Thu Trang"),
        "SW-04 current assignment owner must be Phạm Thu Trang (EMP-B01)"
      );
      assert(
        !h4.byTextButton("Duyệt đổi ca") &&
          !h4.byTextButton("Từ chối") &&
          !(h4.container.textContent ?? "").includes("Hoàn tác đổi ca"),
        "SW-04 must be strictly read-only with no action buttons and no Undo Swap"
      );

      const toggle4 = h4.byTestId("domain-audit-timeline-toggle");
      assert(
        (toggle4?.textContent ?? "").includes("3 sự kiện") &&
          (toggle4?.textContent ?? "").includes("09/11/2026 15:20 · Quản lý duyệt đổi ca"),
        `SW-04 collapsed audit must reflect 3 events & latest decision timestamp, got: ${toggle4?.textContent}`
      );
      h4.click(toggle4, "Expand SW-04 audit timeline");
      const eventsContainer4 = h4.byTestId("domain-audit-timeline-events");
      assert(eventsContainer4, "SW-04 expanded audit container must render");
      const eventTexts4 = Array.from(eventsContainer4.children).map((c) => c.textContent ?? "");
      assert(eventTexts4.length === 3, `SW-04 must render 3 audit items, got ${eventTexts4.length}`);
      assert(
        eventTexts4[0].includes("09/11/2026 09:00") &&
          eventTexts4[1].includes("09/11/2026 09:30") &&
          eventTexts4[2].includes("09/11/2026 15:20") &&
          eventTexts4[2].includes("Quản lý duyệt đổi ca") &&
          eventTexts4[2].includes("Nguyễn Minh Anh"),
        "SW-04 expanded audit items must follow chronological order and include full decision details"
      );
    } finally {
      h4.cleanup();
    }

    // Re-mounting SW-04 / calling getShiftSwapDetail repeatedly must add 0 audit events
    const h4Again = mountShiftSwapDetail("SW-REQ-004");
    h4Again.cleanup();
    const sw4AfterRead = multiDomainApprovalStore.state.shiftSwaps.find(
      (x) => x.requestId === "SW-REQ-004"
    )!;
    assert(
      sw4AfterRead.auditTrail.length === 3,
      `Opening SW-04 must add 0 audit events, got ${sw4AfterRead.auditTrail.length}`
    );

    // 2B. SW-05 (Historical REJECTED)
    const h5 = mountShiftSwapDetail("SW-REQ-005");
    try {
      const card5 = h5.byTestId("compact-eligibility-summary-card");
      assert(card5?.getAttribute("data-card-tone") === "REJECTED_RESULT", "SW-05 tone must be REJECTED_RESULT");
      assert(
        (card5?.textContent ?? "").includes("Yêu cầu đã bị từ chối") &&
          (card5?.textContent ?? "").includes("09/11/2026 16:10") &&
          (card5?.textContent ?? "").includes("Cần nhân sự chính trực quầy kiểm kê đầu ngày."),
        "SW-05 top card must show rejection metadata and reason"
      );
      assert(
        (h5.byTestId("swap-transfer-direction-section")?.textContent ?? "").includes("Không chuyển giao ca"),
        "SW-05 must show Không chuyển giao ca"
      );
      assert(
        (h5.byTestId("swap-current-assignment-owner")?.textContent ?? "").includes("Lê Minh Tuấn"),
        "SW-05 current assignment owner must remain Lê Minh Tuấn (EMP-A01)"
      );
      assert(
        !h5.byTextButton("Duyệt đổi ca") && !h5.byTextButton("Từ chối"),
        "SW-05 must have no decision footer"
      );

      const toggle5 = h5.byTestId("domain-audit-timeline-toggle");
      assert(
        (toggle5?.textContent ?? "").includes("3 sự kiện") &&
          (toggle5?.textContent ?? "").includes("09/11/2026 16:10 · Quản lý từ chối đổi ca"),
        `SW-05 collapsed audit must reflect 3 events & latest reject timestamp, got: ${toggle5?.textContent}`
      );
      h5.click(toggle5, "Expand SW-05 audit timeline");
      const eventsContainer5 = h5.byTestId("domain-audit-timeline-events");
      assert(eventsContainer5, "SW-05 expanded audit container must render");
      const eventTexts5 = Array.from(eventsContainer5.children).map((c) => c.textContent ?? "");
      assert(eventTexts5.length === 3, `SW-05 must render 3 audit items, got ${eventTexts5.length}`);
      assert(
        eventTexts5[0].includes("09/11/2026 09:00") &&
          eventTexts5[1].includes("09/11/2026 09:30") &&
          eventTexts5[2].includes("09/11/2026 16:10") &&
          eventTexts5[2].includes("Quản lý từ chối đổi ca") &&
          eventTexts5[2].includes("Cần nhân sự chính trực quầy kiểm kê đầu ngày."),
        "SW-05 expanded audit items must follow chronological order and show rejection reason"
      );
    } finally {
      h5.cleanup();
      multiDomainApprovalStore.resetAllMultiDomainData();
    }
  }
);

// ---------------------------------------------------------------------------
// SUITE 3 — CROSS-SCENARIO HISTORICAL CONSISTENCY & QC CONTROLLER
// ---------------------------------------------------------------------------
runSuite(
  "SW-R132-03",
  "Section 4 Cross-Scenario Historical Consistency (SW-04, SW-05, SW-SUP-16-PRIOR, SW-17, XDOM-01 Leave Invalidation, Pre-Peer CANCELLED) + QC Controller SW-03..SW-05",
  () => {
    const store = new MultiDomainOperationalStore();
    const swAdapter = new LocalDemoShiftSwapApprovalAdapter(store);
    const lvAdapter = new LocalDemoLeaveApprovalAdapter(store);

    // 3A. Every seeded Shift Swap must have valid timestamps and chronological audit trail
    for (const sw of store.state.shiftSwaps) {
      const subMs = parseViDateTimeMs(sw.submittedAtDisplay);
      assert(subMs !== null, `${sw.requestId} invalid submittedAtDisplay: ${sw.submittedAtDisplay}`);

      if (sw.peerAccepted && sw.peerAcceptedAtDisplay) {
        const peerMs = parseViDateTimeMs(sw.peerAcceptedAtDisplay);
        assert(
          peerMs !== null && subMs <= peerMs,
          `${sw.requestId} peerAccepted (${sw.peerAcceptedAtDisplay}) must be >= submitted (${sw.submittedAtDisplay})`
        );
      }

      if (sw.decidedAtDisplay) {
        const decMs = parseViDateTimeMs(sw.decidedAtDisplay);
        const peerMs = sw.peerAcceptedAtDisplay
          ? parseViDateTimeMs(sw.peerAcceptedAtDisplay)
          : subMs;
        assert(
          decMs !== null && peerMs !== null && peerMs <= decMs,
          `${sw.requestId} decidedAt (${sw.decidedAtDisplay}) must be >= peerAccepted/submitted`
        );
        const det = swAdapter.getShiftSwapDetail(sw.requestId, sup);
        if (det.ok) {
          const cutoffMs = Date.parse(det.data.timeFenceCutoffIso);
          assert(
            !Number.isNaN(cutoffMs) && decMs <= cutoffMs,
            `${sw.requestId} decidedAt (${sw.decidedAtDisplay}) must satisfy Time Fence cutoff (${det.data.timeFenceCutoffDisplayVi})`
          );
        }
      }

      // Non-duplicate eventIds & chronological audit trail
      const evIds = new Set(sw.auditTrail.map((e) => e.eventId));
      assert(evIds.size === sw.auditTrail.length, `${sw.requestId} has duplicate audit eventId`);
      const evTimes = sw.auditTrail.map((e) => parseViDateTimeMs(e.atDisplay));
      assert(
        evTimes.every((t): t is number => t !== null),
        `${sw.requestId} has invalid audit timestamp`
      );
      for (let i = 1; i < evTimes.length; i += 1) {
        assert(
          evTimes[i - 1] <= evTimes[i],
          `${sw.requestId} audit trail not chronological at index ${i}`
        );
      }
    }

    // 3B. Verify SW-SUP-16-PRIOR (historical prior swap before SW-REQ-016):
    // Owner MUST be EMP-B01 (via active ASG-SW-16, while ASG-SW-16-OLD is TRANSFERRED_BY_SWAP),
    // decidedAtDisplay strictly precedes SW-REQ-016 submittedAtDisplay, 3 audit events, read-only 409.
    const priorDet = swAdapter.getShiftSwapDetail("SW-SUP-16-PRIOR", sup);
    assert(priorDet.ok, "SW-SUP-16-PRIOR detail must load for SUP");
    assert(
      priorDet.data.actualShiftOwner?.employeeId === "EMP-B01",
      `SW-SUP-16-PRIOR actualShiftOwner must be EMP-B01, got ${priorDet.data.actualShiftOwner?.employeeId}`
    );
    assert(
      priorDet.data.request.auditTrail.length === 3 &&
        priorDet.data.request.decidedAtDisplay === "09/11/2026 17:00",
      "SW-SUP-16-PRIOR must have 3 audit events ending at 09/11/2026 17:00"
    );
    const req16 = store.state.shiftSwaps.find((x) => x.requestId === "SW-REQ-016")!;
    assert(
      (parseViDateTimeMs(priorDet.data.request.decidedAtDisplay) ?? Infinity) <
        (parseViDateTimeMs(req16.submittedAtDisplay) ?? 0),
      "SW-SUP-16-PRIOR decision must precede SW-REQ-016 submission"
    );
    const priorRetry = swAdapter.previewShiftSwapDecision(
      { requestId: "SW-SUP-16-PRIOR", decision: "APPROVE" },
      sup
    );
    assert(
      !priorRetry.ok && priorRetry.httpStatus === 409 && priorRetry.code === "SWAP_NOT_ACTIONABLE",
      "SW-SUP-16-PRIOR must reject repeated manager action with 409 SWAP_NOT_ACTIONABLE"
    );

    // 3C. Lifecycle consistency: Leave approval invalidating Swap (XDOM-01 -> INVALIDATED_BY_LEAVE)
    // Must produce honest 3-event audit without claiming manager approval, and actualShiftOwner = null (REMOVED_BY_LEAVE)
    const lvPrev = lvAdapter.previewLeaveDecision({ requestId: "LV-XDOM-01", decision: "APPROVE" }, cht);
    assert(lvPrev.ok, "LV-XDOM-01 approve preview must pass");
    const lvCom = lvAdapter.commitLeaveDecision(
      {
        requestId: "LV-XDOM-01",
        decision: "APPROVE",
        expectedVersion: lvPrev.data.expectedVersion,
        expectedBucketSignature: lvPrev.data.expectedBucketSignature,
        previewToken: lvPrev.data.previewToken,
      },
      cht
    );
    assert(lvCom.ok, "LV-XDOM-01 approve commit must pass");

    const xdomDet = swAdapter.getShiftSwapDetail("SW-XDOM-01", cht);
    assert(xdomDet.ok, "SW-XDOM-01 detail must load after invalidation");
    assert(
      xdomDet.data.request.status === "INVALIDATED_BY_LEAVE" &&
        xdomDet.data.actualShiftOwner === null &&
        xdomDet.data.request.auditTrail.length === 3 &&
        !xdomDet.data.request.auditTrail.some((e) => e.actionLabelVi.includes("duyệt đổi ca")),
      "INVALIDATED_BY_LEAVE must clear owner (null) and log leave invalidation without claiming swap approval"
    );

    // Also mount SW-XDOM-01 in store singleton to check UI shows "Đã gỡ phân công (Nghỉ phép)"
    multiDomainApprovalStore.resetAllMultiDomainData();
    const lvSingletonAdapter = new LocalDemoLeaveApprovalAdapter(multiDomainApprovalStore);
    const pLv = lvSingletonAdapter.previewLeaveDecision(
      { requestId: "LV-XDOM-01", decision: "APPROVE" },
      cht
    );
    assert(pLv.ok, "Singleton LV-XDOM-01 preview must pass");
    lvSingletonAdapter.commitLeaveDecision(
      {
        requestId: "LV-XDOM-01",
        decision: "APPROVE",
        expectedVersion: pLv.data.expectedVersion,
        expectedBucketSignature: pLv.data.expectedBucketSignature,
        previewToken: pLv.data.previewToken,
      },
      cht
    );
    const hXdom = mountShiftSwapDetail("SW-XDOM-01");
    try {
      assert(
        (hXdom.byTestId("swap-current-assignment-owner")?.textContent ?? "").includes(
          "Đã gỡ phân công (Nghỉ phép)"
        ),
        "INVALIDATED_BY_LEAVE UI must display Đã gỡ phân công (Nghỉ phép)"
      );
      assert(
        (hXdom.byTestId("domain-audit-timeline-toggle")?.textContent ?? "").includes("3 sự kiện"),
        "INVALIDATED_BY_LEAVE audit toggle must show 3 sự kiện"
      );
    } finally {
      hXdom.cleanup();
      multiDomainApprovalStore.resetAllMultiDomainData();
    }

    // 3D. Synthetic pre-peer CANCELLED swap must reflect its exact 2-event lifecycle (not hardcoded 3)
    const cancelledId = "SW-TEST-CANCELLED-PREPEER";
    const sw06 = multiDomainApprovalStore.state.shiftSwaps.find((x) => x.requestId === "SW-REQ-006")!;
    multiDomainApprovalStore.state.shiftSwaps.push({
      ...sw06,
      requestId: cancelledId,
      requestCode: "SW-2026-999",
      scenarioCode: undefined,
      status: "CANCELLED",
      peerAccepted: false,
      peerAcceptedAtDisplay: null,
      decidedAtDisplay: "10/11/2026 09:45",
      decidedBusinessClockIso: "2026-11-10T09:45:00+07:00",
      decidedByName: "Lê Minh Tuấn",
      decidedByRole: "Nhân viên tạo yêu cầu",
      auditTrail: [
        sw06.auditTrail[0],
        {
          eventId: "AUD-CANCEL-TEST-2",
          atDisplay: "10/11/2026 09:45",
          actorName: "Lê Minh Tuấn",
          actorRole: "Nhân viên tạo yêu cầu",
          actionLabelVi: "Nhân viên rút yêu cầu đổi ca",
          detailVi: "Chuyển trạng thái Đang chờ đồng nghiệp → Đã hủy.",
          tone: "NEUTRAL",
        },
      ],
    });
    const hCancel = mountShiftSwapDetail(cancelledId);
    try {
      assert(
        (hCancel.byTestId("domain-audit-timeline-toggle")?.textContent ?? "").includes("2 sự kiện"),
        "Pre-peer CANCELLED swap must dynamically show 2 sự kiện (not hardcoded 3)"
      );
      assert(
        hCancel.byTestId("compact-eligibility-summary-card")?.getAttribute("data-card-tone") ===
          "TERMINAL_NEUTRAL",
        "CANCELLED top card must use TERMINAL_NEUTRAL"
      );
    } finally {
      hCancel.cleanup();
      multiDomainApprovalStore.resetAllMultiDomainData();
    }

    // 3E. Execute QC Controller verification for SW-03, SW-04, SW-05
    for (const id of ["SW-03", "SW-04", "SW-05"] as const) {
      const qcRes = executeIsolatedQcScenarioVerification(id);
      assert(
        qcRes.passed && qcRes.resultClassification === "EXPECTED_GUARD_PASS",
        `${id} QC run must pass with EXPECTED_GUARD_PASS, got ${qcRes.resultClassification}: ${qcRes.summaryVi}`
      );
      assert(
        qcRes.verificationLayers?.businessRuleVerification.status === "PASSED" &&
          qcRes.verificationLayers?.stateMutationVerification.status === "PASSED" &&
          qcRes.verificationLayers?.uiInteractionVerification.status === "NOT_RUN_IN_ADAPTER_MODE" &&
          qcRes.verificationLayers?.humanBaAcceptance.status === "MANUAL_ONLY_NEVER_AUTO_ACCEPTED",
        `${id} QC 5-layer honesty breakdown mismatch`
      );
    }
  }
);

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
