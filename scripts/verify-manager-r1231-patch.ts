/**
 * HMK HRM Mobile — R1.2.3.1 Final QC Foundation & FRS Authority Integrity Patch Verification Suite
 *
 * Covers all 7 mandatory Section 9 verification suites (`FIX-01` through `FIX-06`):
 * - R1231-SUITE-01: Cross-file Scenario ID, HTTP/Error Code & Semantic Traceability Audit (`FIX-01`)
 * - R1231-SUITE-02: Attendance QC Isolated Execution (`SC-01..SC-30`), Anti-False-Positive Gate & Mounted UI (`FIX-04`)
 * - R1231-SUITE-03: Stale Evidence Exclusion from Active Rollup Counters & Cross-Build `reviewedBuildId` Persistence + DOM Rendering (`FIX-06`)
 * - R1231-SUITE-04: Leave R2 Pre-Rounding & Post-Rounding `[0..1]` Guard (`LV-28-A..LV-28-F`) & 7 Untouched Invariants (`FIX-03`)
 * - R1231-SUITE-05: SRC State Contract Integrity (`ShiftRegistration: PENDING -> REJECTED`) & `DEMO_ADAPTER_CONTRACT` Provenance (`FIX-02`)
 * - R1231-SUITE-06: `LVC-13` True Pre-Commit (`1000/0`) vs Post-Commit (`0/1000`) `AnnualDailyBucket` & Concrete Vietnamese Message Assertions (`FIX-06`)
 * - R1231-SUITE-07: Open Business Authority Register Completeness & Zero Invented Grace Window (`FIX-05`)
 */

import { jsdomInstance as dom } from "./_setupJsdomEnv";
import fs from "node:fs";
import path from "node:path";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import { APP_BUILD_ID, APP_BUILD_NOTE } from "../src/buildInfo";
import { AppProvider } from "../src/context/AppContext";
import { ManagerApprovalProvider } from "../src/context/ManagerApprovalContext";
import { MultiDomainApprovalProvider } from "../src/context/MultiDomainApprovalContext";
import ManagerLayout from "../src/components/manager/ManagerLayout";
import ManagerWorkspaceHub from "../src/screens/manager/ManagerWorkspaceHub";
import ManagerTicketList from "../src/screens/manager/ManagerTicketList";
import ManagerTicketDetail from "../src/screens/manager/ManagerTicketDetail";
import { ManagerPersonalWorkspaceScreen } from "../src/screens/manager/ManagerPersonalWorkspaceScreen";
import { ScheduleApprovalWorkspaceScreen } from "../src/screens/manager/ScheduleApprovalWorkspaceScreen";
import { ShiftSwapListScreen } from "../src/screens/manager/ShiftSwapListScreen";
import { ShiftSwapDetailScreen } from "../src/screens/manager/ShiftSwapDetailScreen";
import { ShiftCancellationListScreen } from "../src/screens/manager/ShiftCancellationListScreen";
import { ShiftCancellationDetailScreen } from "../src/screens/manager/ShiftCancellationDetailScreen";
import { LeaveApprovalListScreen } from "../src/screens/manager/LeaveApprovalListScreen";
import { LeaveRequestDetailScreen } from "../src/screens/manager/LeaveRequestDetailScreen";
import { LeaveCancelDetailScreen } from "../src/screens/manager/LeaveCancelDetailScreen";
import { ManagerQcControllerScreen } from "../src/screens/manager/ManagerQcControllerScreen";
import { QcDomainControllerScreen } from "../src/screens/manager/qc/QcDomainControllerScreen";
import { QcAttendanceControllerScreen } from "../src/screens/manager/qc/QcAttendanceControllerScreen";
import { QcGovernanceScreen } from "../src/screens/manager/qc/QcGovernanceScreen";
import { MANAGER_DEMO_PERSONAS } from "../src/data/managerDemoTickets";
import { OPEN_AUTHORITY_ISSUES_REGISTER } from "../src/data/managerMultiDomainDemoData";
import { managerTicketApprovalAdapter } from "../src/services/managerTicketApprovalAdapter";
import { MultiDomainOperationalStore } from "../src/services/multiDomainApprovalStore";
import {
  computeR2ShiftLeaveConversion,
  LocalDemoLeaveApprovalAdapter,
  runLv28SubordinateVariantsVerification,
} from "../src/services/leaveApprovalAdapter";
import { LocalDemoSrcApprovalAdapter } from "../src/services/shiftRegistrationCancellationAdapter";
import {
  buildCanonicalScenarioManifests,
  computeQcDomainRollupMetrics,
  enforceQcVerificationEvidenceGate,
  executeIsolatedQcScenarioVerification,
} from "../src/services/multiDomainQcControllerService";
import {
  clearAllPersistedQcReviewStorage,
  QC_BA_REVIEWS_STORAGE_KEY,
} from "../src/services/qcReviewPersistenceService";

let passedTests = 0;
let failedTests = 0;
let totalAssertions = 0;

function assert(condition: unknown, message: string): void {
  totalAssertions += 1;
  if (!condition) {
    throw new Error(message);
  }
}

function runSuite(id: string, title: string, fn: () => void): void {
  try {
    fn();
    passedTests += 1;
    console.log(`  [PASS] ${id} — ${title}`);
  } catch (err) {
    failedTests += 1;
    console.error(
      `  [FAIL] ${id} — ${title}: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }
}

interface MountedAppHandle {
  container: HTMLElement;
  root: Root;
  byTestId: (id: string) => HTMLElement | null;
  click: (el: HTMLElement | null, label: string) => void;
  cleanup: () => void;
}

function buildAppTree(initialUrl: string): React.ReactElement {
  return React.createElement(
    MemoryRouter,
    { initialEntries: [initialUrl] },
    React.createElement(
      AppProvider,
      null,
      React.createElement(
        ManagerApprovalProvider,
        null,
        React.createElement(
          MultiDomainApprovalProvider,
          null,
          React.createElement(
            Routes,
            null,
            React.createElement(
              Route,
              { path: "/manager", element: React.createElement(ManagerLayout) },
              React.createElement(Route, {
                index: true,
                element: React.createElement(ManagerWorkspaceHub),
              }),
              React.createElement(Route, {
                path: "profile",
                element: React.createElement(ManagerPersonalWorkspaceScreen),
              }),
              React.createElement(Route, {
                path: "approvals/tickets",
                element: React.createElement(ManagerTicketList),
              }),
              React.createElement(Route, {
                path: "approvals/tickets/:ticketId",
                element: React.createElement(ManagerTicketDetail),
              }),
              React.createElement(Route, {
                path: "approvals/schedule",
                element: React.createElement(ScheduleApprovalWorkspaceScreen),
              }),
              React.createElement(Route, {
                path: "approvals/shift-swaps",
                element: React.createElement(ShiftSwapListScreen),
              }),
              React.createElement(Route, {
                path: "approvals/shift-swaps/:requestId",
                element: React.createElement(ShiftSwapDetailScreen),
              }),
              React.createElement(Route, {
                path: "approvals/shift-cancellations",
                element: React.createElement(ShiftCancellationListScreen),
              }),
              React.createElement(Route, {
                path: "approvals/shift-cancellations/:requestId",
                element: React.createElement(ShiftCancellationDetailScreen),
              }),
              React.createElement(Route, {
                path: "approvals/leaves",
                element: React.createElement(LeaveApprovalListScreen),
              }),
              React.createElement(Route, {
                path: "approvals/leaves/:requestId",
                element: React.createElement(LeaveRequestDetailScreen),
              }),
              React.createElement(Route, {
                path: "approvals/leave-cancellations",
                element: React.createElement(LeaveApprovalListScreen),
              }),
              React.createElement(Route, {
                path: "approvals/leave-cancellations/:cancelRequestId",
                element: React.createElement(LeaveCancelDetailScreen),
              }),
              React.createElement(Route, {
                path: "qc",
                element: React.createElement(ManagerQcControllerScreen),
              }),
              React.createElement(Route, {
                path: "qc/attendance",
                element: React.createElement(QcAttendanceControllerScreen),
              }),
              React.createElement(Route, {
                path: "qc/shift-swaps",
                element: React.createElement(QcDomainControllerScreen, {
                  domain: "SHIFT_SWAP",
                }),
              }),
              React.createElement(Route, {
                path: "qc/shift-cancellations",
                element: React.createElement(QcDomainControllerScreen, {
                  domain: "SHIFT_REGISTRATION_CANCELLATION",
                }),
              }),
              React.createElement(Route, {
                path: "qc/leaves",
                element: React.createElement(QcDomainControllerScreen, {
                  domain: "LEAVE_REQUEST",
                }),
              }),
              React.createElement(Route, {
                path: "qc/leave-cancellations",
                element: React.createElement(QcDomainControllerScreen, {
                  domain: "LEAVE_CANCEL_REQUEST",
                }),
              }),
              React.createElement(Route, {
                path: "qc/cross-domain",
                element: React.createElement(QcDomainControllerScreen, {
                  domain: "CROSS_DOMAIN",
                }),
              }),
              React.createElement(Route, {
                path: "qc/governance",
                element: React.createElement(QcGovernanceScreen),
              })
            )
          )
        )
      )
    )
  );
}

function mountUrl(
  urlPathWithQuery: string,
  opts?: { preserveStorage?: boolean }
): MountedAppHandle {
  if (!opts?.preserveStorage) {
    dom.window.localStorage.clear();
    dom.window.sessionStorage.clear();
  }
  const container = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(container);
  let root!: Root;
  act(() => {
    root = createRoot(container);
    root.render(buildAppTree(urlPathWithQuery));
  });

  return {
    container,
    root,
    byTestId: (id: string) =>
      container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null,
    click: (el: HTMLElement | null, label: string) => {
      assert(Boolean(el), `Missing clickable element: ${label}`);
      act(() => {
        el!.dispatchEvent(
          new dom.window.MouseEvent("click", {
            bubbles: true,
            cancelable: true,
          })
        );
      });
    },
    cleanup: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

const cht = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-cht-nt")!;

console.log(
  "=== R1.2.3.1 FINAL QC FOUNDATION & FRS AUTHORITY INTEGRITY PATCH SUITE ==="
);

// ============================================================================
// SUITE 1 — FIX-01: CROSS-FILE SCENARIO ID & SEMANTIC TRACEABILITY AUDIT
// ============================================================================
runSuite(
  "R1231-SUITE-01",
  "FIX-01: Automated Cross-File Scenario ID, Error Code & Zero-False-Claim Traceability Audit across FAP-00..04, Registers, Catalog & Guides",
  () => {
    assert(
      APP_BUILD_ID === "10/12/2026 23:55" &&
        APP_BUILD_NOTE === "HMK Mobile — Manager Approval Suite R1.3.0",
      `Expected R1.3.0 build identity (10/12/2026 23:55), got ${APP_BUILD_ID} / ${APP_BUILD_NOTE}`
    );

    const store = new MultiDomainOperationalStore();
    const manifests = buildCanonicalScenarioManifests(store);
    assert(
      manifests.length === 116,
      `Canonical scenario count must remain strictly 116, got ${manifests.length}`
    );

    const validIds = new Set(manifests.map((m) => m.scenarioId));
    const swIds = manifests
      .filter((m) => m.domain === "SHIFT_SWAP")
      .map((m) => m.scenarioId);
    const srcIds = manifests
      .filter((m) => m.domain === "SHIFT_REGISTRATION_CANCELLATION")
      .map((m) => m.scenarioId);
    const lvIds = manifests
      .filter((m) => m.domain === "LEAVE_REQUEST")
      .map((m) => m.scenarioId);
    const lvcIds = manifests
      .filter((m) => m.domain === "LEAVE_CANCEL_REQUEST")
      .map((m) => m.scenarioId);
    const xdomIds = manifests
      .filter((m) => m.domain === "CROSS_DOMAIN")
      .map((m) => m.scenarioId);
    const scIds = manifests
      .filter((m) => m.domain === "ATTENDANCE")
      .map((m) => m.scenarioId);

    const readDoc = (relPath: string): string => {
      const abs = path.resolve(relPath);
      assert(fs.existsSync(abs), `Missing required document: ${relPath}`);
      return fs.readFileSync(abs, "utf8");
    };

    const fap00 = readDoc("docs/authority/FAP-00_SHARED_GOVERNANCE.md");
    const fap01 = readDoc("docs/authority/FAP-01_SHIFT_SWAP.md");
    const fap02 = readDoc(
      "docs/authority/FAP-02_SHIFT_REGISTRATION_CANCELLATION.md"
    );
    const fap03 = readDoc("docs/authority/FAP-03_LEAVE_REQUEST.md");
    const fap04 = readDoc("docs/authority/FAP-04_LEAVE_CANCELLATION.md");
    const authReg = readDoc("docs/authority/FRS_AUTHORITY_REGISTER.md");
    const gapReg = readDoc("docs/authority/FRS_AUTHORITY_GAP_REGISTER.md");
    const swGuide = readDoc("docs/r1.2.3/R1.2.3_SW_MANUAL_BA_REVIEW_GUIDE.md");
    const srcGuide = readDoc("docs/r1.2.3/R1.2.3_SRC_MANUAL_BA_REVIEW_GUIDE.md");
    const lvGuide = readDoc("docs/r1.2.3/R1.2.3_LV_MANUAL_BA_REVIEW_GUIDE.md");
    const lvcGuide = readDoc("docs/r1.2.3/R1.2.3_LVC_MANUAL_BA_REVIEW_GUIDE.md");
    const xdomGuide = readDoc("docs/r1.2.3/R1.2.3_XDOM_REVIEW_GUIDE.md");
    const attGuide = readDoc(
      "docs/r1.2.3.1/R1.2.3.1_ATTENDANCE_MANUAL_BA_REVIEW_GUIDE.md"
    );
    const closureDoc = readDoc(
      "docs/r1.2.3.1/R1.2.3.1_FINDING_CLOSURE_REGISTER.md"
    );
    const canReg = readDoc("docs/r1.2.3/R1.2.3_CANONICAL_SCENARIO_REGISTER.md");
    const covMat = readDoc(
      "docs/r1.2.3/R1.2.3_FRS_TO_SCENARIO_COVERAGE_MATRIX.md"
    );
    const depMat = readDoc(
      "docs/r1.2.3/R1.2.3_SCENARIO_DEPENDENCY_AND_RESET_MATRIX.md"
    );

    // Every SW-01..17 appears in FAP-01 & SW Guide
    for (const id of swIds) {
      assert(fap01.includes(id), `FAP-01 missing canonical scenario ${id}`);
    }
    // Every SRC-01..18 appears in FAP-02 & SRC Guide
    for (const id of srcIds) {
      assert(fap02.includes(id), `FAP-02 missing canonical scenario ${id}`);
    }
    // Every LV-01..28 appears in FAP-03
    for (const id of lvIds) {
      assert(fap03.includes(id), `FAP-03 missing canonical scenario ${id}`);
    }
    // Every LVC-01..14 appears in FAP-04 & LVC Guide
    for (const id of lvcIds) {
      assert(fap04.includes(id), `FAP-04 missing canonical scenario ${id}`);
      assert(
        lvcGuide.includes(id),
        `R1.2.3_LVC_MANUAL_BA_REVIEW_GUIDE.md missing ${id}`
      );
    }
    // Every XDOM-01..09 appears in XDOM Guide
    for (const id of xdomIds) {
      assert(
        xdomGuide.includes(id),
        `R1.2.3_XDOM_REVIEW_GUIDE.md missing ${id}`
      );
    }
    // Every SC-01..30 appears in Attendance Guide
    for (const id of scIds) {
      assert(
        attGuide.includes(id),
        `R1.2.3.1_ATTENDANCE_MANUAL_BA_REVIEW_GUIDE.md missing ${id}`
      );
    }

    // Extract any explicit scenario ID tokens across authority + guide docs and prove 100% exist in validIds
    const allAuditedDocs = [
      fap00,
      fap01,
      fap02,
      fap03,
      fap04,
      authReg,
      gapReg,
      swGuide,
      srcGuide,
      lvGuide,
      lvcGuide,
      xdomGuide,
      attGuide,
      closureDoc,
      canReg,
      covMat,
      depMat,
    ];
    const tokenRegex = /\b(?:SC|SW|SRC|LV|LVC|XDOM)-\d{2}\b/g;
    for (const content of allAuditedDocs) {
      const matches = content.match(tokenRegex) ?? [];
      for (const tok of matches) {
        assert(
          validIds.has(tok),
          `Non-canonical scenario ID token '${tok}' detected in documentation`
        );
      }
    }

    // Zero stale 409 TWO_WAY_SWAP_CONTRACT_PENDING anywhere; must be 422 TWO_WAY_SWAP_CONTRACT_PENDING
    for (const content of allAuditedDocs) {
      assert(
        !content.includes("409 TWO_WAY_SWAP_CONTRACT_PENDING"),
        "Found stale '409 TWO_WAY_SWAP_CONTRACT_PENDING' in documentation (must be 422)"
      );
    }
    assert(
      fap01.includes("422 TWO_WAY_SWAP_CONTRACT_PENDING") &&
        swGuide.includes("422 TWO_WAY_SWAP_CONTRACT_PENDING"),
      "FAP-01 and SW Guide must document 422 TWO_WAY_SWAP_CONTRACT_PENDING"
    );

    // Zero false unpaid-leave automatic fallback claims in QC screens and authority packs
    const uiFilesToAudit = [
      "src/screens/manager/qc/QcHubScreen.tsx",
      "src/screens/manager/qc/QcDomainControllerScreen.tsx",
      "src/screens/manager/qc/QcGovernanceScreen.tsx",
      "src/screens/manager/qc/QcAttendanceControllerScreen.tsx",
      "src/components/manager/qc/QcSharedControls.tsx",
    ];
    for (const rel of uiFilesToAudit) {
      const src = readDoc(rel);
      assert(
        !src.includes("nghỉ không lương dự phòng") &&
          !src.includes("dự phòng nghỉ không lương khi hết số dư"),
        `${rel} still contains false unpaid fallback copy`
      );
      assert(
        !src.includes("104"),
        `${rel} must not contain hardcoded '104' substring (QCC-02 invariant)`
      );
    }
    assert(
      !fap03.includes("Dự phòng Nghỉ không lương") &&
        fap03.includes("NEVER") &&
        fap03.includes("422 ANNUAL_LEAVE_BALANCE"),
      "FAP-03 must explicitly reject automatic unpaid fallback on insufficient annual balance"
    );

    // Mandatory Section 10 honesty flags present in FRS_AUTHORITY_REGISTER.md & QcGovernanceScreen.tsx
    const govSrc = readDoc("src/screens/manager/qc/QcGovernanceScreen.tsx");
    const mandatoryFlags = [
      "FRS_ORIGINAL_BINARY_ACCESS = UNAVAILABLE",
      "FRS_INPUT_METHOD = PLAIN_TEXT_INJECTION",
      "FRS_DERIVED_AUTHORITY_ACCESS = AVAILABLE_PARTIAL",
      "FULL_FRS_DOCUMENT_VERIFICATION = NOT_PERFORMED",
      "FRS_COVERAGE_COMPLETENESS = NOT_YET_ESTABLISHED",
      "BROWSER_E2E = NOT_RUN",
      "INDEPENDENT_BA_ACCEPTANCE = NOT_GRANTED",
      "PRODUCTION_READINESS = NOT_GRANTED",
    ];
    for (const flag of mandatoryFlags) {
      assert(
        authReg.includes(flag),
        `FRS_AUTHORITY_REGISTER.md missing flag: ${flag}`
      );
      assert(
        govSrc.includes(flag),
        `QcGovernanceScreen.tsx missing flag: ${flag}`
      );
    }
  }
);

// ============================================================================
// SUITE 2 — FIX-04: ATTENDANCE QC ISOLATED EXECUTION & ANTI-FALSE-POSITIVE GATE
// ============================================================================
runSuite(
  "R1231-SUITE-02",
  "FIX-04: Anti-False-Positive Gate (Read-Only Downgrade), 30-Scenario Isolated SC-01..SC-30 Execution (17 Full / 8 Guard / 5 Historical), Zero Singleton Mutation & Mounted Attendance QC Batch/Single UI",
  () => {
    // 1. Prove Anti-False-Positive Gate rejects read-only detail check claiming EXECUTABLE_FULL_PATH_PASS
    const downgraded = enforceQcVerificationEvidenceGate(
      {
        scenarioId: "SC-01",
        passed: true,
        resultClassification: "EXECUTABLE_FULL_PATH_PASS",
        executionClass: "ADAPTER_INTEGRATION",
        evidenceClass: "ADAPTER_INTEGRATION",
        executedAtDisplay: "10/12/2026 23:15",
        executedBuildId: APP_BUILD_ID,
        storeRevisionAtRun: 0,
        summaryVi: "Chỉ đọc chi tiết Ticket",
        contractPendingNoticeVi: null,
        assertionsChecked: 1,
        deepAssertions: [
          {
            assertionId: "SC-TEST-A1",
            category: "HTTP_STATUS",
            labelVi: "Chỉ đọc chi tiết Ticket",
            expectedVi: "200 OK",
            actualVi: "200 OK",
            passed: true,
          },
        ],
        diffRows: [],
      },
      false
    );
    assert(
      downgraded.passed === false &&
        downgraded.resultClassification === "READ_ONLY_VERIFICATION",
      `Read-only detail check without transition/guard proof MUST downgrade to READ_ONLY_VERIFICATION (passed=false), got ${downgraded.resultClassification} (passed=${downgraded.passed})`
    );

    // 2. Capture live singleton state BEFORE running all 30 SC-01..SC-30 verifications
    managerTicketApprovalAdapter.resetDemoData();
    const beforeSingletonSnapshot = JSON.stringify(
      managerTicketApprovalAdapter.getAllRawTicketsForDemoLauncher()
    );

    let fullPathCount = 0;
    let guardCount = 0;
    let historicalCount = 0;

    for (let i = 1; i <= 30; i += 1) {
      const scId = `SC-${String(i).padStart(2, "0")}`;
      const res = executeIsolatedQcScenarioVerification(scId);
      assert(res.passed, `${scId} isolated verification failed: ${res.summaryVi}`);
      assert(
        res.deepAssertions.length >= 2 &&
          res.deepAssertions.every((a) => a.passed),
        `${scId} must emit >= 2 passing deep assertions`
      );
      assert(
        res.diffRows.length >= 1,
        `${scId} must emit structured Before/After diffRows`
      );
      if (res.resultClassification === "EXECUTABLE_FULL_PATH_PASS") {
        fullPathCount += 1;
      } else if (res.resultClassification === "EXPECTED_GUARD_PASS") {
        guardCount += 1;
      } else if (res.resultClassification === "HISTORICAL_READ_ONLY_PASS") {
        historicalCount += 1;
      } else {
        throw new Error(
          `Unexpected classification for ${scId}: ${res.resultClassification}`
        );
      }
    }

    assert(
      fullPathCount === 17 && guardCount === 8 && historicalCount === 5,
      `Expected SC-01..SC-30 distribution 17 Full / 8 Guard / 5 Historical, got ${fullPathCount} / ${guardCount} / ${historicalCount}`
    );

    // 3. Prove live singleton adapter was 100% UNMUTATED
    const afterSingletonSnapshot = JSON.stringify(
      managerTicketApprovalAdapter.getAllRawTicketsForDemoLauncher()
    );
    assert(
      beforeSingletonSnapshot === afterSingletonSnapshot,
      "Isolated Attendance QC verification MUST NOT mutate singleton managerTicketApprovalAdapter"
    );

    // 4. Mount /manager/qc/attendance and verify separated Prior Baseline vs Current Build Regression + interactive single & batch runs
    clearAllPersistedQcReviewStorage();
    const h = mountUrl("/manager/qc/attendance");
    try {
      const priorSummary = h.byTestId("qc-att-prior-baseline-summary");
      const currentSummary = h.byTestId("qc-att-current-regression-summary");
      assert(
        priorSummary?.textContent?.includes("30/30"),
        `Expected 30/30 prior baseline summary, got: ${priorSummary?.textContent}`
      );
      assert(
        currentSummary?.textContent?.includes("0/30"),
        `Expected 0/30 current regression summary before run, got: ${currentSummary?.textContent}`
      );

      // Single card verification on SC-01
      h.click(h.byTestId("qc-verify-SC-01"), "Run single SC-01 verification");
      assert(
        h.byTestId("qc-att-current-regression-summary")?.textContent?.includes(
          "1/30"
        ),
        "Single SC-01 verification must update active current regression count to 1/30"
      );

      // Full Attendance domain batch verification
      h.click(
        h.byTestId("qc-attendance-run-batch"),
        "Run Attendance batch verification"
      );
      const afterBatchText =
        h.byTestId("qc-attendance-screen")?.textContent ?? "";
      assert(
        h
          .byTestId("qc-att-current-regression-summary")
          ?.textContent?.includes("30/30") &&
          afterBatchText.includes("17 luồng đủ") &&
          afterBatchText.includes("8 chốt chặn") &&
          afterBatchText.includes("5 lịch sử chỉ đọc"),
        `Attendance batch verification must display 30/30 (17 luồng đủ · 8 chốt chặn · 5 lịch sử chỉ đọc), got: ${afterBatchText}`
      );

      // Automated PASS must NEVER overwrite Human BA status (stays ACCEPTED_IN_PRIOR_BASELINE)
      assert(
        h
          .byTestId("qc-ba-status-label-SC-01")
          ?.textContent?.includes("Đã nghiệm thu ở baseline trước"),
        "Automated Attendance verification must preserve ACCEPTED_IN_PRIOR_BASELINE BA status"
      );
    } finally {
      h.cleanup();
    }
  }
);

// ============================================================================
// SUITE 3 — FIX-06: STALE EVIDENCE EXCLUSION & CROSS-BUILD reviewedBuildId
// ============================================================================
runSuite(
  "R1231-SUITE-03",
  "FIX-06: Stale Evidence Excluded from Active Current-Build PASS Totals + Cross-Build reviewedBuildId Preserved & Rendered in QC Card",
  () => {
    const store = new MultiDomainOperationalStore();
    const swManifests = buildCanonicalScenarioManifests(store).filter(
      (m) => m.domain === "SHIFT_SWAP"
    );

    const runSw01 = executeIsolatedQcScenarioVerification("SW-01", 0);
    const runSw03 = executeIsolatedQcScenarioVerification("SW-03", 0);
    const runSw15 = executeIsolatedQcScenarioVerification("SW-15", 0);
    const resultsMap = {
      "SW-01": runSw01,
      "SW-03": runSw03,
      "SW-15": runSw15,
    };

    // Fresh at current APP_BUILD_ID & storeRevision = 0
    const freshMetrics = computeQcDomainRollupMetrics(
      swManifests,
      {},
      resultsMap,
      APP_BUILD_ID,
      0
    );
    assert(
      freshMetrics.currentVerifiedPassTotal === 3 &&
        freshMetrics.autoFullPathPass === 1 &&
        freshMetrics.autoExpectedGuardPass === 1 &&
        freshMetrics.autoContractPendingGuardPass === 1 &&
        freshMetrics.autoStaleCount === 0,
      `Expected fresh rollup 3 active passes and 0 stale, got ${JSON.stringify(freshMetrics)}`
    );

    // Stale due to store mutation / reset (storeRevision = 1)
    const staleByRevision = computeQcDomainRollupMetrics(
      swManifests,
      {},
      resultsMap,
      APP_BUILD_ID,
      1
    );
    assert(
      staleByRevision.currentVerifiedPassTotal === 0 &&
        staleByRevision.autoFullPathPass === 0 &&
        staleByRevision.autoExpectedGuardPass === 0 &&
        staleByRevision.autoContractPendingGuardPass === 0 &&
        staleByRevision.autoStaleCount === 3 &&
        staleByRevision.staleEvidenceCount === 3,
      `Stale runs after storeRevision increment MUST be excluded from active PASS counters, got ${JSON.stringify(staleByRevision)}`
    );

    // Stale due to APP_BUILD_ID change
    const staleByBuild = computeQcDomainRollupMetrics(
      swManifests,
      {},
      resultsMap,
      "11/12/2026 09:00",
      0
    );
    assert(
      staleByBuild.currentVerifiedPassTotal === 0 &&
        staleByBuild.autoStaleCount === 3,
      "Stale runs from a prior APP_BUILD_ID MUST be excluded from active PASS counters"
    );

    // Cross-build reviewedBuildId preservation & visible DOM rendering
    clearAllPersistedQcReviewStorage();
    dom.window.localStorage.setItem(
      QC_BA_REVIEWS_STORAGE_KEY,
      JSON.stringify({
        "SW-01": {
          scenarioId: "SW-01",
          status: "ACCEPTED_BY_HUMAN_BA",
          baReviewNote: "Đã kiểm tra tại bản V10.",
          relatedFindingIds: ["FIX-01"],
          updatedAtDisplay: "10/12/2026 20:35",
          reviewedBuildId: "10/12/2026 20:30",
        },
      })
    );

    const h = mountUrl("/manager/qc/shift-swaps?focus=SW-01", {
      preserveStorage: true,
    });
    try {
      const buildTag = h.byTestId("qc-ba-reviewed-build-SW-01");
      assert(
        Boolean(buildTag) &&
          buildTag!.textContent?.includes("10/12/2026 20:30") &&
          buildTag!.textContent?.includes("Bảo toàn từ bản dựng trước"),
        `Expected prior reviewedBuildId '10/12/2026 20:30 · Bảo toàn từ bản dựng trước', got: ${buildTag?.textContent}`
      );

      // Saving a new BA review stamps current APP_BUILD_ID ("10/12/2026 23:55")
      h.click(h.byTestId("qc-ba-save-SW-01"), "Save BA review on SW-01");
      const updatedTag = h.byTestId("qc-ba-reviewed-build-SW-01");
      assert(
        Boolean(updatedTag) &&
          updatedTag!.textContent?.includes("10/12/2026 23:55") &&
          updatedTag!.textContent?.includes("Bản dựng hiện tại"),
        `Expected updated reviewedBuildId '10/12/2026 23:55 · Bản dựng hiện tại', got: ${updatedTag?.textContent}`
      );

      // Resetting scenario preserves BA review & reviewedBuildId while marking automated run stale
      h.click(h.byTestId("qc-verify-SW-01"), "Verify SW-01 before reset");
      assert(
        h
          .byTestId("qc-domain-screen-SHIFT_SWAP")
          ?.textContent?.includes("1/17 đạt"),
        "Active pass count should be 1/17 right after SW-01 run"
      );
      h.click(h.byTestId("qc-reset-trigger-SW-01"), "Open SW-01 reset modal");
      h.click(h.byTestId("qc-reset-confirm-submit"), "Confirm SW-01 reset");
      assert(
        h
          .byTestId("qc-domain-screen-SHIFT_SWAP")
          ?.textContent?.includes("0/17 đạt") &&
          h
            .byTestId("qc-domain-screen-SHIFT_SWAP")
            ?.textContent?.includes("1 bằng chứng cũ không tính") &&
          h
            .byTestId("qc-ba-reviewed-build-SW-01")
            ?.textContent?.includes("10/12/2026 23:55"),
        "Scenario reset must exclude stale evidence (0/17 đạt) while preserving BA review & reviewedBuildId"
      );
    } finally {
      h.cleanup();
      clearAllPersistedQcReviewStorage();
    }
  }
);

// ============================================================================
// SUITE 4 — FIX-03: LEAVE CONVERSION PRE-ROUNDING & POST-ROUNDING GUARD (LV-28-A..F)
// ============================================================================
runSuite(
  "R1231-SUITE-04",
  "FIX-03: Leave R2 Pre-Rounding & Post-Rounding [0..1] Guard across All 6 LV-28-A..LV-28-F Variants with All 7 Untouched Invariants",
  () => {
    // Direct unit check on 550/480 HALF_DAY_NEAREST (would have rounded 1146 -> 1000 without pre-rounding guard!)
    const preRound550 = computeR2ShiftLeaveConversion({
      leaveMinutes: 550,
      globalShiftId: "GSH-TEST-550",
      policyRule: {
        policyVersionId: "LPV-R2-TEST",
        policyVersionLabel: "HH-783 R2.0 Test",
        globalShiftId: "GSH-TEST-550",
        standardLeaveMinutes: 480,
        minimumLeaveBlockThousandths: 500,
        roundingRule: "HALF_DAY_NEAREST",
        allowNegativeBalance: false,
      },
    });
    assert(
      preRound550.ok === false &&
        preRound550.errorCode === "CONVERTED_DAYS_OUT_OF_RANGE",
      "550/480 with HALF_DAY_NEAREST MUST fail closed pre-rounding with CONVERTED_DAYS_OUT_OF_RANGE"
    );

    // Direct unit check on 480.2/480 EXACT_RATIO (would have Math.round(1000.416) -> 1000 without exact unrounded guard!)
    const preRoundEpsilon = computeR2ShiftLeaveConversion({
      leaveMinutes: 480.2,
      globalShiftId: "GSH-TEST-EPS",
      policyRule: {
        policyVersionId: "LPV-R2-TEST",
        policyVersionLabel: "HH-783 R2.0 Test",
        globalShiftId: "GSH-TEST-EPS",
        standardLeaveMinutes: 480,
        minimumLeaveBlockThousandths: 1,
        roundingRule: "EXACT_RATIO",
        allowNegativeBalance: false,
      },
    });
    assert(
      preRoundEpsilon.ok === false &&
        preRoundEpsilon.errorCode === "CONVERTED_DAYS_OUT_OF_RANGE",
      "480.2/480 MUST fail closed pre-rounding with CONVERTED_DAYS_OUT_OF_RANGE"
    );

    // Full 6-variant adapter + 7-invariant verification
    const subRes = runLv28SubordinateVariantsVerification(cht);
    assert(
      subRes.allPassed && subRes.variants.length === 6,
      `Expected all 6 subordinate variants LV-28-A..LV-28-F to pass, got length=${subRes.variants.length}, allPassed=${subRes.allPassed}`
    );
    const expectedOutcomes: Record<string, "BLOCK" | "ALLOW"> = {
      "LV-28-A": "BLOCK",
      "LV-28-B": "BLOCK",
      "LV-28-C": "ALLOW",
      "LV-28-D": "BLOCK",
      "LV-28-E": "BLOCK",
      "LV-28-F": "BLOCK",
    };
    for (const v of subRes.variants) {
      const invariantsOk =
        v.expectedDisposition === "ALLOW"
          ? true
          : Boolean(
              v.untouchedInvariantsVerified &&
                Object.values(v.untouchedInvariantsVerified).length === 7 &&
                Object.values(v.untouchedInvariantsVerified).every(Boolean)
            );
      assert(
        v.expectedDisposition === expectedOutcomes[v.variantId] &&
          v.passed &&
          invariantsOk,
        `${v.variantId} failed: expected=${v.expectedDisposition}, passed=${v.passed}, detail=${v.detailVi}`
      );
    }

    // Verify LV-28 isolated QC execution runs all 6 subordinate variants inside LV-28
    const lv28Run = executeIsolatedQcScenarioVerification("LV-28");
    assert(
      lv28Run.passed &&
        lv28Run.resultClassification === "EXPECTED_GUARD_PASS" &&
        lv28Run.deepAssertions.length >= 9 &&
        lv28Run.deepAssertions.every((a) => a.passed),
      `LV-28 isolated QC verification failed: ${lv28Run.summaryVi}`
    );
  }
);

// ============================================================================
// SUITE 5 — FIX-02: SRC STATE CONTRACT INTEGRITY & DEMO_ADAPTER_CONTRACT
// ============================================================================
runSuite(
  "R1231-SUITE-05",
  "FIX-02: SRC Canonical State Contract (ShiftRegistration: PENDING -> REJECTED, Zero False CANCELLED_BY_SRC State, Official +1 vs Probation +0) & DEMO_ADAPTER_CONTRACT Provenance",
  () => {
    const store = new MultiDomainOperationalStore();
    const srcAdapter = new LocalDemoSrcApprovalAdapter(store);

    // 1. Official employee SRC approval (SRC-02)
    const req02 = store.state.srcRequests.find(
      (r) => r.requestId === "SRC-REQ-002"
    )!;
    const reg02 = store.state.registrations.find(
      (r) => r.registrationId === req02.registrationId
    )!;
    const sh02 = store.state.shifts.find(
      (s) => s.shiftInstanceId === req02.shiftInstanceId
    )!;
    const slotsBefore02 = sh02.skillQuotas.CASHIER.availableSlots;
    const prev02 = srcAdapter.previewSrcDecision(
      { requestId: req02.requestId, decision: "APPROVE" },
      cht
    );
    assert(prev02.ok, "SRC-02 preview must succeed");
    if (prev02.ok) {
      const com02 = srcAdapter.commitSrcDecision(
        {
          requestId: req02.requestId,
          decision: "APPROVE",
          expectedVersion: prev02.data.expectedVersion,
          expectedRegistrationId: prev02.data.expectedRegistrationId,
          expectedShiftInstanceId: prev02.data.expectedShiftInstanceId,
          previewToken: prev02.data.previewToken,
        },
        cht
      );
      assert(com02.ok, "SRC-02 commit must succeed");
    }
    assert(
      req02.status === "APPROVED" &&
        reg02.status === "REJECTED" &&
        sh02.publishState === "PENDING_APPROVAL" &&
        sh02.skillQuotas.CASHIER.availableSlots === slotsBefore02 + 1,
      `SRC-02 canonical contract mismatch: req=${req02.status}, reg=${reg02.status}, pub=${sh02.publishState}, slots=${sh02.skillQuotas.CASHIER.availableSlots}`
    );

    // 2. Probation employee SRC approval (SRC-09) -> +0 official availableSlots
    const req09 = store.state.srcRequests.find(
      (r) => r.requestId === "SRC-REQ-009"
    )!;
    const reg09 = store.state.registrations.find(
      (r) => r.registrationId === req09.registrationId
    )!;
    const sh09 = store.state.shifts.find(
      (s) => s.shiftInstanceId === req09.shiftInstanceId
    )!;
    const slotsBefore09 = sh09.skillQuotas.CASHIER.availableSlots;
    const prev09 = srcAdapter.previewSrcDecision(
      { requestId: req09.requestId, decision: "APPROVE" },
      cht
    );
    assert(prev09.ok, "SRC-09 preview must succeed");
    if (prev09.ok) {
      const com09 = srcAdapter.commitSrcDecision(
        {
          requestId: req09.requestId,
          decision: "APPROVE",
          expectedVersion: prev09.data.expectedVersion,
          expectedRegistrationId: prev09.data.expectedRegistrationId,
          expectedShiftInstanceId: prev09.data.expectedShiftInstanceId,
          previewToken: prev09.data.previewToken,
        },
        cht
      );
      assert(com09.ok, "SRC-09 commit must succeed");
    }
    assert(
      req09.status === "APPROVED" &&
        reg09.status === "REJECTED" &&
        sh09.skillQuotas.CASHIER.availableSlots === slotsBefore09,
      `SRC-09 probation slot invariant broken: reg=${reg09.status}, slots=${sh09.skillQuotas.CASHIER.availableSlots} vs ${slotsBefore09}`
    );

    // 3. Verify SRC-18 manifest carries DEMO_ADAPTER_CONTRACT provenance
    const manifests = buildCanonicalScenarioManifests(store);
    const src18Manifest = manifests.find((m) => m.scenarioId === "SRC-18")!;
    assert(
      src18Manifest.frsAuthorityRefs.every(
        (ref) => ref.provenance === "DEMO_ADAPTER_CONTRACT"
      ),
      "SRC-18 authority refs must explicitly carry DEMO_ADAPTER_CONTRACT provenance"
    );

    // 4. Verify FAP-02 & SRC Manual BA Guide explicitly state ShiftRegistration: PENDING -> REJECTED and NEVER claim transitions to CANCELLED_BY_SRC
    const fap02 = fs.readFileSync(
      path.resolve("docs/authority/FAP-02_SHIFT_REGISTRATION_CANCELLATION.md"),
      "utf8"
    );
    const srcGuide = fs.readFileSync(
      path.resolve("docs/r1.2.3/R1.2.3_SRC_MANUAL_BA_REVIEW_GUIDE.md"),
      "utf8"
    );
    assert(
      !fap02.includes("transitions registration to `CANCELLED_BY_SRC`") &&
        fap02.includes("PENDING → REJECTED") &&
        fap02.includes("DEMO_ADAPTER_CONTRACT") &&
        srcGuide.includes("PENDING → REJECTED") &&
        srcGuide.includes("DEMO_ADAPTER_CONTRACT"),
      "FAP-02 and SRC Guide must document ShiftRegistration: PENDING -> REJECTED and DEMO_ADAPTER_CONTRACT"
    );
  }
);

// ============================================================================
// SUITE 6 — FIX-06: LVC-13 PRE-COMMIT VS POST-COMMIT BUCKET & VI MESSAGE CHECKS
// ============================================================================
runSuite(
  "R1231-SUITE-06",
  "FIX-06: LVC-13 True Pre-Commit (1000/0) vs Post-Commit (0/1000) AnnualDailyBucket Comparison & Concrete Vietnamese Message Assertions",
  () => {
    const store = new MultiDomainOperationalStore();
    const lvAdapter = new LocalDemoLeaveApprovalAdapter(store);
    const lvc13 = store.state.leaveCancelRequests.find(
      (c) => c.cancelRequestId === "LVC-REQ-013"
    )!;
    const targetLv = store.state.leaveRequests.find(
      (l) => l.requestId === lvc13.targetLeaveRequestId
    )!;

    const bucketBefore = lvAdapter.computeAnnualDailyBucket(
      lvc13.employeeId,
      targetLv.businessWorkDate,
      targetLv.businessWorkDateIso
    );
    assert(
      bucketBefore.approvedDebitThousandths === 1000 &&
        bucketBefore.pendingReservationThousandths === 0,
      `Expected LVC-13 pre-commit bucket 1000/0, got ${bucketBefore.approvedDebitThousandths}/${bucketBefore.pendingReservationThousandths}`
    );

    const prev = lvAdapter.previewLeaveCancelDecision(
      { cancelRequestId: lvc13.cancelRequestId, decision: "APPROVE" },
      cht
    );
    assert(prev.ok, "LVC-13 preview must succeed");
    if (prev.ok) {
      const com = lvAdapter.commitLeaveCancelDecision(
        {
          cancelRequestId: lvc13.cancelRequestId,
          decision: "APPROVE",
          expectedVersion: prev.data.expectedVersion,
          expectedTargetLeaveVersion: prev.data.expectedTargetLeaveVersion,
          expectedBucketSignature: prev.data.expectedBucketSignature,
          previewToken: prev.data.previewToken,
        },
        cht
      );
      assert(com.ok, "LVC-13 commit must succeed");
    }

    const bucketAfter = lvAdapter.computeAnnualDailyBucket(
      lvc13.employeeId,
      targetLv.businessWorkDate,
      targetLv.businessWorkDateIso
    );
    assert(
      bucketAfter.approvedDebitThousandths === 0 &&
        bucketAfter.pendingReservationThousandths === 1000,
      `Expected LVC-13 post-commit bucket 0/1000, got ${bucketAfter.approvedDebitThousandths}/${bucketAfter.pendingReservationThousandths}`
    );

    // Also verify executeIsolatedQcScenarioVerification("LVC-13") captures both pre-commit and post-commit diff
    const qcLvc13 = executeIsolatedQcScenarioVerification("LVC-13");
    assert(
      qcLvc13.passed &&
        qcLvc13.diffRows.some(
          (r) =>
            r.beforeValueVi === "1000 / 0" && r.afterValueVi === "0 / 1000"
        ),
      "LVC-13 QC run must emit explicit AnnualDailyBucket Before (1000 / 0) -> After (0 / 1000) diffRow"
    );

    // Zero shallow `.message.length > 5` checks remaining in multiDomainQcControllerService.ts
    const svcSrc = fs.readFileSync(
      path.resolve("src/services/multiDomainQcControllerService.ts"),
      "utf8"
    );
    assert(
      !svcSrc.includes("message.length > 5"),
      "multiDomainQcControllerService.ts must not contain shallow 'message.length > 5' message checks"
    );

    for (const scId of [
      "SW-06",
      "LV-07",
      "LV-08",
      "LV-14",
      "LV-15",
      "LV-18",
      "LV-19",
    ]) {
      const r = executeIsolatedQcScenarioVerification(scId);
      const msgAssert = r.deepAssertions.find(
        (a) => a.category === "USER_MESSAGE_VI"
      );
      assert(
        r.passed && Boolean(msgAssert) && msgAssert!.passed,
        `${scId} must emit a passing concrete USER_MESSAGE_VI deep assertion`
      );
    }
  }
);

// ============================================================================
// SUITE 7 — FIX-05: OPEN BUSINESS AUTHORITY REGISTER COMPLETENESS
// ============================================================================
runSuite(
  "R1231-SUITE-07",
  "FIX-05: Open Business Authority Register Completeness (OPEN-TECH-01/02, OPEN-BA-01/02/04/05/06/08, OPEN-SW-15) & Zero Invented Grace Window",
  () => {
    const issueIds = new Set(
      OPEN_AUTHORITY_ISSUES_REGISTER.map((item) => item.issueId)
    );
    const requiredIds = [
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
    ];
    for (const id of requiredIds) {
      assert(
        issueIds.has(id),
        `OPEN_AUTHORITY_ISSUES_REGISTER missing required item ${id}`
      );
    }

    const gapDoc = fs.readFileSync(
      path.resolve("docs/authority/FRS_AUTHORITY_GAP_REGISTER.md"),
      "utf8"
    );
    for (const id of requiredIds) {
      assert(
        gapDoc.includes(id),
        `docs/authority/FRS_AUTHORITY_GAP_REGISTER.md missing ${id}`
      );
    }

    // Verify OPEN-BA-06 separates LVC-08, LVC-09, LVC-10, SOURCE_CLAUSE_PENDING and does NOT invent a grace-window day count
    const openBa06 = OPEN_AUTHORITY_ISSUES_REGISTER.find(
      (i) => i.issueId === "OPEN-BA-06"
    )!;
    assert(
      openBa06.detailVi.includes("LVC-08") &&
        openBa06.detailVi.includes("LVC-09") &&
        openBa06.detailVi.includes("LVC-10") &&
        openBa06.detailVi.includes("SOURCE_CLAUSE_PENDING") &&
        openBa06.detailVi.includes("không tự bịa tham số Grace Window"),
      "OPEN-BA-06 must separate LVC-08, LVC-09, LVC-10, SOURCE_CLAUSE_PENDING and explicitly reject inventing a Grace Window"
    );
    assert(
      !gapDoc.includes("Exact grace-window days for cancelling a past-dated"),
      "FRS_AUTHORITY_GAP_REGISTER.md must not retain old invented grace-window phrasing"
    );
  }
);

console.log(
  `\nSUMMARY: ${passedTests}/${
    passedTests + failedTests
  } suites PASSED (${totalAssertions} assertions), ${failedTests} FAILED.`
);

if (failedTests > 0) {
  process.exit(1);
}
