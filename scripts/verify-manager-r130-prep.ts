/**
 * HMK HRM Mobile — R1.3.0 Foundation Micro-Patch & Shift Swap Deep Domain Review Preparation Suite
 *
 * Verifies:
 * 1. R130-SUITE-01: Attendance Semantic Micro-Patch & Zero-Drift Audit (SC-01..SC-30)
 * 2. R130-SUITE-02: Shift Swap Deep Review Readiness (SW-01..SW-17) — Traceability, Checklists & SW-15 Contract Guard
 * 3. R130-SUITE-03: Mounted DOM Verification (/manager/qc/shift-swaps, /manager/qc/attendance & ShiftSwapDetailScreen)
 * 4. R130-SUITE-04: Full 116-Scenario Execution Breakdown, Open Authority Sync & R1.3.0 Deliverables Integrity
 */

import fs from "node:fs";
import path from "node:path";
import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { JSDOM } from "jsdom";
import { APP_BUILD_ID, APP_BUILD_NOTE } from "../src/buildInfo";
import { createInitialManagerDemoTickets } from "../src/data/managerDemoTickets";
import {
  createInitialMultiDomainSeed,
  OPEN_AUTHORITY_ISSUES_REGISTER,
} from "../src/data/managerMultiDomainDemoData";
import { managerTicketApprovalAdapter } from "../src/services/managerTicketApprovalAdapter";
import { ATTENDANCE_SCENARIO_CANONICAL_SPECS } from "../src/services/attendanceQcVerificationHelper";
import {
  buildCanonicalScenarioManifests,
  executeIsolatedQcScenarioVerification,
} from "../src/services/multiDomainQcControllerService";
import {
  MultiDomainOperationalStore,
  multiDomainApprovalStore,
} from "../src/services/multiDomainApprovalStore";
import { clearAllPersistedQcReviewStorage } from "../src/services/qcReviewPersistenceService";
import { ManagerApprovalProvider } from "../src/context/ManagerApprovalContext";
import { MultiDomainApprovalProvider } from "../src/context/MultiDomainApprovalContext";
import { QcDomainControllerScreen } from "../src/screens/manager/qc/QcDomainControllerScreen";
import { ShiftSwapDetailScreen } from "../src/screens/manager/ShiftSwapDetailScreen";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const jsdomInstance = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost:3000/manager/qc/shift-swaps",
});

const domWindow = jsdomInstance.window;
Object.defineProperty(globalThis, "window", { value: domWindow, configurable: true });
Object.defineProperty(globalThis, "document", { value: domWindow.document, configurable: true });
Object.defineProperty(globalThis, "navigator", { value: domWindow.navigator, configurable: true });
Object.defineProperty(globalThis, "localStorage", { value: domWindow.localStorage, configurable: true });
Object.defineProperty(globalThis, "HTMLElement", { value: domWindow.HTMLElement, configurable: true });
Object.defineProperty(globalThis, "Element", { value: domWindow.Element, configurable: true });
Object.defineProperty(globalThis, "Node", { value: domWindow.Node, configurable: true });
Object.defineProperty(globalThis, "Event", { value: domWindow.Event, configurable: true });
Object.defineProperty(globalThis, "MouseEvent", { value: domWindow.MouseEvent, configurable: true });
Object.defineProperty(globalThis, "KeyboardEvent", { value: domWindow.KeyboardEvent, configurable: true });
Object.defineProperty(globalThis, "CustomEvent", { value: domWindow.CustomEvent, configurable: true });
Object.defineProperty(globalThis, "getComputedStyle", {
  value: domWindow.getComputedStyle.bind(domWindow),
  configurable: true,
});
domWindow.scrollTo = () => {};
(globalThis as unknown as { scrollTo: () => void }).scrollTo = () => {};

function assert(cond: boolean, message: string): void {
  if (!cond) {
    throw new Error(message);
  }
}

interface MountedHarness {
  container: HTMLElement;
  byTestId: (id: string) => HTMLElement | null;
  click: (el: Element | null, label: string) => void;
  cleanup: () => void;
}

function mountApp(initialEntries: string[]): MountedHarness {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let root: Root | null = null;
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
            React.createElement(
              Routes,
              null,
              React.createElement(Route, {
                path: "/manager/qc/shift-swaps",
                element: React.createElement(QcDomainControllerScreen, {
                  domain: "SHIFT_SWAP",
                }),
              }),
              React.createElement(Route, {
                path: "/manager/qc/attendance",
                element: React.createElement(QcDomainControllerScreen, {
                  domain: "ATTENDANCE",
                }),
              }),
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
    byTestId: (id: string) => container.querySelector(`[data-testid="${id}"]`),
    click: (el: Element | null, label: string) => {
      assert(Boolean(el), `Element not found for click: ${label}`);
      act(() => {
        el!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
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
    console.error(
      `[FAIL] ${id}: ${title} -> ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

console.log(
  "=== R1.3.0 FOUNDATION MICRO-PATCH & SHIFT SWAP DEEP REVIEW PREPARATION SUITE ==="
);

// ============================================================================
// SUITE 1 — ATTENDANCE SEMANTIC MICRO-PATCH & ZERO-DRIFT GATE (SC-01..SC-30)
// ============================================================================
runSuite(
  "R130-SUITE-01",
  "Attendance Semantic Integrity: SC-01..SC-30 synced across managerDemoTickets, ATTENDANCE_SCENARIO_CANONICAL_SPECS, QC Manifests & R1.2.3.1 Attendance Guide with zero stale semantic drift",
  () => {
    assert(
      APP_BUILD_ID === "10/12/2026 23:55" &&
        APP_BUILD_NOTE === "HMK Mobile — Manager Approval Suite R1.3.0",
      `Expected Source V12 R1.3.0 build identity (10/12/2026 23:55), got ${APP_BUILD_ID} / ${APP_BUILD_NOTE}`
    );

    const tickets = createInitialManagerDemoTickets();
    assert(tickets.length === 30, `Expected 30 Attendance tickets, got ${tickets.length}`);

    const store = new MultiDomainOperationalStore();
    const manifests = buildCanonicalScenarioManifests(store);
    const attManifests = manifests.filter((m) => m.domain === "ATTENDANCE");
    assert(attManifests.length === 30, `Expected 30 Attendance manifests, got ${attManifests.length}`);

    const guidePath = path.resolve(
      process.cwd(),
      "docs/r1.2.3.1/R1.2.3.1_ATTENDANCE_MANUAL_BA_REVIEW_GUIDE.md"
    );
    const guideText = fs.readFileSync(guidePath, "utf8");

    // Anti-drift negative assertions (stale V11 guide misconceptions must never return)
    const forbiddenGuideStrings = [
      "chặng đi",
      "chặng về",
      "No-show OT",
      "AUTO_CANCELLED",
      "APPROVE_PARTIAL` `120",
      "Lịch sử di chuyển `PARTIALLY_APPROVED`",
      "`SC-20`** (Ticket nhân viên tự hủy",
    ];
    for (const bad of forbiddenGuideStrings) {
      assert(
        !guideText.includes(bad),
        `Attendance Manual BA Review Guide still contains stale semantic drift: "${bad}"`
      );
    }

    // Verify all SC-01..SC-30 present in specs, manifests & guide
    for (const t of tickets) {
      const spec = ATTENDANCE_SCENARIO_CANONICAL_SPECS[t.scenarioCode];
      assert(Boolean(spec), `Missing ATTENDANCE_SCENARIO_CANONICAL_SPECS for ${t.scenarioCode}`);
      const m = attManifests.find((x) => x.scenarioId === t.scenarioCode);
      assert(Boolean(m), `Missing Attendance QC manifest for ${t.scenarioCode}`);
      assert(
        Boolean(m!.reviewGuide.expectedStateTransitionVi) &&
          Boolean(m!.reviewGuide.expectedBusinessImpactVi) &&
          Boolean(m!.reviewGuide.verificationScopeBoundaryVi),
        `${t.scenarioCode} manifest missing R1.3.0 reviewGuide fields`
      );
      assert(
        guideText.includes(`\`${t.scenarioCode}\``) && guideText.includes(`\`${t.ticketCode}\``),
        `Attendance Guide missing ${t.scenarioCode} / ${t.ticketCode}`
      );
    }

    // Spot-check all 13 critical remediated scenarios against authoritative tickets
    const byCode = new Map(tickets.map((t) => [t.scenarioCode, t]));
    assert(byCode.get("SC-11")!.violationType === "SECURITY_WIFI", "SC-11 must be SECURITY_WIFI");
    assert(byCode.get("SC-12")!.violationType === "SECURITY_DEVICE", "SC-12 must be SECURITY_DEVICE");
    assert(byCode.get("SC-14")!.violationType === "ADHOC_SHIFT", "SC-14 must be ADHOC_SHIFT");
    assert(byCode.get("SC-15")!.violationType === "ADHOC_STANDARD_OVERLAP", "SC-15 must be ADHOC_STANDARD_OVERLAP");
    assert(byCode.get("SC-17")!.violationType === "TRAVEL_TIME", "SC-17 must be TRAVEL_TIME");
    assert(byCode.get("SC-18")!.status === "APPROVED", "SC-18 must be APPROVED");
    assert(byCode.get("SC-19")!.status === "APPROVED", "SC-19 must be APPROVED");
    assert(byCode.get("SC-20")!.status === "REJECTED", "SC-20 must be REJECTED");
    assert(byCode.get("SC-21")!.status === "CANCELLED", "SC-21 must be CANCELLED");
    assert(byCode.get("SC-23")!.violationType === "TRAVEL_TIME", "SC-23 must be TRAVEL_TIME");
    assert(byCode.get("SC-29")!.violationType === "MISSING_CHECK_IN", "SC-29 must be MISSING_CHECK_IN");
    assert(byCode.get("SC-30")!.violationType === "MISSING_CHECK_OUT", "SC-30 must be MISSING_CHECK_OUT");

    // SC-21 explicit Historical Fixture vs Runtime Engine separation
    const sc21Spec = ATTENDANCE_SCENARIO_CANONICAL_SPECS["SC-21"];
    assert(
      sc21Spec.verificationScopeBoundaryVi.includes("Historical Fixture") &&
        sc21Spec.verificationScopeBoundaryVi.includes("Runtime Attendance Engine") &&
        sc21Spec.verificationScopeBoundaryVi.includes("CONTRACT_PENDING"),
      "SC-21 must explicitly distinguish Historical Fixture verification from Runtime Attendance Engine CONTRACT_PENDING"
    );

    // Zero live Attendance singleton mutation check
    const liveBefore = JSON.stringify(
      managerTicketApprovalAdapter.getAllRawTicketsForDemoLauncher()
    );
    for (const t of tickets) {
      const res = executeIsolatedQcScenarioVerification(t.scenarioCode, 0);
      assert(res.passed, `Attendance isolated run failed on ${t.scenarioCode}: ${res.summaryVi}`);
    }
    const liveAfter = JSON.stringify(
      managerTicketApprovalAdapter.getAllRawTicketsForDemoLauncher()
    );
    assert(
      liveBefore === liveAfter,
      "Isolated Attendance QC verification mutated live managerTicketApprovalAdapter singleton!"
    );
  }
);

// ============================================================================
// SUITE 2 — SHIFT SWAP DEEP REVIEW READINESS (SW-01..SW-17)
// ============================================================================
runSuite(
  "R130-SUITE-02",
  "Shift Swap Deep Review Readiness: SW-01..SW-17 complete 11-dimension metadata, concrete review steps, screenshot checklists, entity ID parity & SW-15 CONTRACT_PENDING preservation",
  () => {
    const store = new MultiDomainOperationalStore();
    const seed = createInitialMultiDomainSeed();
    const manifests = buildCanonicalScenarioManifests(store);
    const swManifests = manifests.filter((m) => m.domain === "SHIFT_SWAP");

    assert(swManifests.length === 17, `Expected 17 Shift Swap scenarios, got ${swManifests.length}`);

    const swapIds = new Set(seed.shiftSwaps.map((x) => x.requestId));
    const swapCodes = new Set(seed.shiftSwaps.map((x) => x.requestCode));
    const asgIds = new Set(seed.assignments.map((x) => x.assignmentId));

    assert(swapCodes.has("SW-2026-016P"), "Seed must contain SW-2026-016P");
    assert(asgIds.has("ASG-SW-10") && asgIds.has("ASG-SW-15"), "Seed must contain ASG-SW-10 and ASG-SW-15");

    for (let i = 1; i <= 17; i += 1) {
      const id = `SW-${String(i).padStart(2, "0")}`;
      const m = swManifests.find((x) => x.scenarioId === id);
      assert(Boolean(m), `Missing manifest for ${id}`);
      assert(
        swapIds.has(m!.primaryEntityId),
        `${id} primaryEntityId ${m!.primaryEntityId} does not exist in shiftSwaps seed`
      );
      assert(
        m!.humanBaReviewStatus === "NOT_REVIEWED",
        `${id} must default to NOT_REVIEWED (never self-accepted), got ${m!.humanBaReviewStatus}`
      );
      assert(
        Boolean(m!.reviewGuide.expectedStateTransitionVi) &&
          Boolean(m!.reviewGuide.expectedBusinessImpactVi) &&
          Boolean(m!.reviewGuide.verificationScopeBoundaryVi),
        `${id} missing expectedStateTransitionVi / expectedBusinessImpactVi / verificationScopeBoundaryVi`
      );
      assert(
        (m!.reviewGuide.recommendedReviewStepsVi?.length ?? 0) >= 3,
        `${id} must have >= 3 concrete manual review steps`
      );
      assert(
        (m!.reviewGuide.screenshotChecklistVi?.length ?? 0) >= 2,
        `${id} must have >= 2 scenario-specific screenshot checklist items`
      );
      assert(
        !JSON.stringify(m).includes("SW-2026-016-PRIOR") &&
          !JSON.stringify(m).includes("ASG-SW-10A") &&
          !JSON.stringify(m).includes("ASG-SW-15A"),
        `${id} contains stale entity code typo`
      );
    }

    // SW-15 MUST remain TWO_WAY_SWAP_CONTRACT_PENDING
    const sw15 = swManifests.find((x) => x.scenarioId === "SW-15")!;
    assert(
      sw15.qcExecutionStatus === "CONTRACT_PENDING" &&
        sw15.reviewGuide.expectedGuardOrErrorCodeVi.includes("TWO_WAY_SWAP_CONTRACT_PENDING"),
      "SW-15 must remain CONTRACT_PENDING (TWO_WAY_SWAP_CONTRACT_PENDING)"
    );
    const sw15Run = executeIsolatedQcScenarioVerification("SW-15", 0);
    assert(
      sw15Run.passed && sw15Run.resultClassification === "CONTRACT_PENDING_GUARD_PASS",
      `SW-15 must classify strictly as CONTRACT_PENDING_GUARD_PASS, got ${sw15Run.resultClassification}`
    );
  }
);

// ============================================================================
// SUITE 3 — MOUNTED DOM VERIFICATION (/manager/qc/shift-swaps, /attendance & Operational Detail)
// ============================================================================
runSuite(
  "R130-SUITE-03",
  "Mounted DOM Verification: /manager/qc/shift-swaps renders Screenshot Checklists & Traceability without QCC-25 box nesting; operational ShiftSwapDetailScreen stays clean; /manager/qc/attendance renders SC-21 boundary",
  () => {
    clearAllPersistedQcReviewStorage();
    multiDomainApprovalStore.resetAllMultiDomainData();

    // 1. Mount /manager/qc/shift-swaps and launch SW-01
    const hSw = mountApp(["/manager/qc/shift-swaps"]);
    try {
      const screen = hSw.byTestId("qc-domain-screen-SHIFT_SWAP");
      assert(Boolean(screen), "Shift Swap QC controller screen failed to mount");

      // Expand SW-01 and verify R1.3.0 review pack + screenshot checklist
      hSw.click(hSw.byTestId("qc-expand-SW-01"), "Expand SW-01");
      const drawer01 = hSw.byTestId("qc-drawer-SW-01");
      const checklist01 = hSw.byTestId("qc-screenshot-checklist-SW-01");
      assert(
        Boolean(drawer01) &&
          drawer01!.textContent?.includes("Chuyển trạng thái kỳ vọng") &&
          drawer01!.textContent?.includes("Tác động nghiệp vụ kỳ vọng") &&
          drawer01!.textContent?.includes("Phạm vi kiểm chứng") &&
          Boolean(checklist01) &&
          checklist01!.textContent?.includes("Danh mục ảnh chụp đối soát Human BA"),
        "SW-01 expanded drawer missing R1.3.0 traceability or screenshot checklist"
      );

      // Expand SW-15 and verify TWO_WAY_SWAP_CONTRACT_PENDING + screenshot checklist
      hSw.click(hSw.byTestId("qc-expand-SW-15"), "Expand SW-15");
      const checklist15 = hSw.byTestId("qc-screenshot-checklist-SW-15");
      assert(
        Boolean(checklist15) &&
          hSw
            .byTestId("qc-drawer-SW-15")
            ?.textContent?.includes("TWO_WAY_SWAP_CONTRACT_PENDING"),
        "SW-15 expanded drawer missing TWO_WAY_SWAP_CONTRACT_PENDING or screenshot checklist"
      );

      // Verify QCC-25: no nested bordered rounded boxes inside drawer
      const nestedBordered = drawer01!.querySelectorAll(
        "div.border.rounded-xl, div.border.rounded-2xl"
      );
      assert(
        nestedBordered.length === 0,
        `QCC-25 violation: found ${nestedBordered.length} nested bordered rounded divs inside SW-01 drawer`
      );

      // Save BA review on SW-01 and confirm reviewedBuildId = APP_BUILD_ID (10/12/2026 23:55)
      hSw.click(hSw.byTestId("qc-ba-save-SW-01"), "Save BA review SW-01");
      assert(
        hSw
          .byTestId("qc-ba-reviewed-build-SW-01")
          ?.textContent?.includes("10/12/2026 23:55"),
        "Saving BA review on SW-01 must stamp current build ID 10/12/2026 23:55"
      );

      // Launch SW-01 into operational ShiftSwapDetailScreen
      hSw.click(hSw.byTestId("qc-launch-SW-01"), "Launch SW-01 detail");
      assert(
        Boolean(hSw.byTestId("qc-operational-context-strip")) &&
          hSw.container.textContent?.includes("SW-2026-001") &&
          !hSw.container.textContent?.includes("Danh mục ảnh chụp đối soát Human BA"),
        "Operational ShiftSwapDetailScreen must show QC return strip & clean operational content without leaking QC checklist clutter"
      );
    } finally {
      hSw.cleanup();
      clearAllPersistedQcReviewStorage();
    }

    // 2. Mount /manager/qc/attendance and verify SC-21 scope boundary
    const hAtt = mountApp(["/manager/qc/attendance"]);
    try {
      hAtt.click(hAtt.byTestId("qc-expand-SC-21"), "Expand SC-21");
      const drawer21 = hAtt.byTestId("qc-drawer-SC-21");
      assert(
        Boolean(drawer21) &&
          drawer21!.textContent?.includes("Historical Fixture") &&
          drawer21!.textContent?.includes("Runtime Attendance Engine") &&
          !drawer21!.textContent?.includes("AUTO_CANCELLED"),
        "SC-21 expanded drawer in /manager/qc/attendance must show honest Historical Fixture vs Runtime Engine boundary"
      );
    } finally {
      hAtt.cleanup();
      clearAllPersistedQcReviewStorage();
    }
  }
);

// ============================================================================
// SUITE 4 — 116-SCENARIO BREAKDOWN, OPEN AUTHORITY & DELIVERABLES CHECK
// ============================================================================
runSuite(
  "R130-SUITE-04",
  "Full 116-Scenario Breakdown (52/58/5/1), Open Authority Sync (11 items incl. OPEN-BA-09) & R1.3.0 Deliverables Integrity",
  () => {
    const store = new MultiDomainOperationalStore();
    const manifests = buildCanonicalScenarioManifests(store);
    assert(manifests.length === 116, `Expected 116 scenarios, got ${manifests.length}`);

    let fullPass = 0;
    let guardPass = 0;
    let histPass = 0;
    let contractPass = 0;
    let failedCount = 0;

    for (const m of manifests) {
      const res = executeIsolatedQcScenarioVerification(m.scenarioId, 0);
      if (!res.passed) {
        failedCount += 1;
        continue;
      }
      if (res.resultClassification === "EXECUTABLE_FULL_PATH_PASS") fullPass += 1;
      else if (res.resultClassification === "EXPECTED_GUARD_PASS") guardPass += 1;
      else if (res.resultClassification === "HISTORICAL_READ_ONLY_PASS") histPass += 1;
      else if (res.resultClassification === "CONTRACT_PENDING_GUARD_PASS") contractPass += 1;
      else failedCount += 1;
    }

    assert(
      failedCount === 0 &&
        fullPass === 52 &&
        guardPass === 58 &&
        histPass === 5 &&
        contractPass === 1,
      `Expected 52/58/5/1 (0 fail), got ${fullPass}/${guardPass}/${histPass}/${contractPass} (${failedCount} fail)`
    );

    // Open Authority Register 1-to-1 sync
    const expectedAuthIds = [
      "FRS-DOC-01",
      "OPEN-TECH-01",
      "OPEN-BA-01",
      "OPEN-BA-02",
      "OPEN-BA-04",
      "OPEN-BA-05",
      "OPEN-BA-06",
      "OPEN-BA-08",
      "OPEN-SW-15",
      "OPEN-TECH-02",
      "OPEN-BA-09",
    ];
    const codeAuthIds = new Set(OPEN_AUTHORITY_ISSUES_REGISTER.map((x) => x.issueId));
    const gapDoc = fs.readFileSync(
      path.resolve(process.cwd(), "docs/authority/FRS_AUTHORITY_GAP_REGISTER.md"),
      "utf8"
    );
    for (const id of expectedAuthIds) {
      assert(codeAuthIds.has(id), `OPEN_AUTHORITY_ISSUES_REGISTER missing ${id}`);
      assert(gapDoc.includes(id), `FRS_AUTHORITY_GAP_REGISTER.md missing ${id}`);
    }

    // R1.3.0 Deliverables check + honest governance flags
    const requiredR130Docs = [
      "docs/r1.2.3.1/R1.2.3.1_ATTENDANCE_MANUAL_BA_REVIEW_GUIDE.md",
      "docs/r1.3.0/R1.3.0_FOUNDATION_MICROPATCH_CLOSURE.md",
      "docs/r1.3.0/R1.3.0_SHIFT_SWAP_BUSINESS_REVIEW_MATRIX.md",
      "docs/r1.3.0/R1.3.0_SHIFT_SWAP_MANUAL_BA_REVIEW_GUIDE.md",
      "docs/r1.3.0/R1.3.0_SHIFT_SWAP_SCREENSHOT_CHECKLIST.md",
    ];
    for (const rel of requiredR130Docs) {
      const abs = path.resolve(process.cwd(), rel);
      assert(fs.existsSync(abs), `Missing mandatory R1.3.0 deliverable: ${rel}`);
    }

    const matrixText = fs.readFileSync(
      path.resolve(process.cwd(), "docs/r1.3.0/R1.3.0_SHIFT_SWAP_BUSINESS_REVIEW_MATRIX.md"),
      "utf8"
    );
    for (const flag of [
      "BROWSER_E2E = NOT_RUN",
      "FRS_COVERAGE_COMPLETENESS = NOT_YET_ESTABLISHED",
      "INDEPENDENT_BA_ACCEPTANCE = NOT_SELF_GRANTED",
      "PRODUCTION_READINESS = NOT_GRANTED",
    ]) {
      assert(
        matrixText.includes(flag),
        `Shift Swap Business Review Matrix missing honest governance flag: ${flag}`
      );
    }
  }
);

console.log(
  `\nSUMMARY: ${passed} passed, ${failed} failed (total ${passed + failed} R1.3.0 suites)`
);
if (failed > 0) {
  process.exit(1);
}
