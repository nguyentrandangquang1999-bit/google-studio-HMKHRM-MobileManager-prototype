/**
 * HMK HRM Mobile — Manager Approval Suite R1.2.3
 * Dedicated Domain QC Controllers, FRS Authority Bridge & QC Integrity QA Suite (QCC-01..QCC-30)
 */

import { jsdomInstance as dom } from "./_setupJsdomEnv";
import fs from "node:fs";
import path from "node:path";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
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
import {
  AS_OF_QC_REFERENCE_ISO,
  MultiDomainOperationalStore,
  multiDomainApprovalStore,
} from "../src/services/multiDomainApprovalStore";
import { LocalDemoShiftSwapApprovalAdapter } from "../src/services/shiftSwapApprovalAdapter";
import { LocalDemoSrcApprovalAdapter } from "../src/services/shiftRegistrationCancellationAdapter";
import { LocalDemoLeaveApprovalAdapter } from "../src/services/leaveApprovalAdapter";
import { managerTicketApprovalAdapter } from "../src/services/managerTicketApprovalAdapter";
import {
  buildCanonicalScenarioManifests,
  computeQcDomainRollupMetrics,
  DEDICATED_QC_CONTROLLER_ROUTES,
  executeIsolatedQcScenarioVerification,
} from "../src/services/multiDomainQcControllerService";
import { clearAllPersistedQcReviewStorage } from "../src/services/qcReviewPersistenceService";
import type { QcDomainKey, QcEvidenceClass } from "../src/types/managerMultiDomainApproval";

interface QccRecord {
  id: string;
  evidenceClass: QcEvidenceClass;
  title: string;
  passed: boolean;
}

const records: QccRecord[] = [];
let passed = 0;
let failed = 0;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(msg);
  }
}

function verify(
  id: string,
  evidenceClass: QcEvidenceClass,
  title: string,
  fn: () => void
) {
  try {
    fn();
    passed += 1;
    records.push({ id, evidenceClass, title, passed: true });
    console.log(`  [PASS] [${evidenceClass}] ${id}: ${title}`);
  } catch (err) {
    failed += 1;
    records.push({ id, evidenceClass, title, passed: false });
    console.error(`  [FAIL] [${evidenceClass}] ${id}: ${title}`);
    console.error(`         ${err instanceof Error ? err.message : String(err)}`);
  }
}

const routeProbe: { pathname: string; search: string } = {
  pathname: "",
  search: "",
};
const getPathname = (): string => routeProbe.pathname;
const getSearch = (): string => routeProbe.search;

const RouteProbe: React.FC = () => {
  const loc = useLocation();
  routeProbe.pathname = loc.pathname;
  routeProbe.search = loc.search;
  return null;
};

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
          React.createElement(RouteProbe),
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
  initialUrl: string,
  opts?: { preserveStorage?: boolean }
) {
  if (!opts?.preserveStorage) {
    dom.window.localStorage.clear();
    dom.window.sessionStorage.clear();
    clearAllPersistedQcReviewStorage();
  }
  const container = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(buildAppTree(initialUrl));
  });

  const click = (el: Element | null, label = "target") => {
    assert(el, `Expected element (${label}) to exist before click`);
    act(() => {
      el.dispatchEvent(
        new dom.window.MouseEvent("click", { bubbles: true, cancelable: true })
      );
    });
  };

  const setControlValue = (
    el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null,
    val: string
  ) => {
    assert(el, "Expected form control to exist");
    const proto =
      el instanceof dom.window.HTMLTextAreaElement
        ? dom.window.HTMLTextAreaElement.prototype
        : el instanceof dom.window.HTMLSelectElement
        ? dom.window.HTMLSelectElement.prototype
        : dom.window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    act(() => {
      const prev = el.value;
      if (setter) {
        setter.call(el, val);
      } else {
        el.value = val;
      }
      const tracker = (
        el as unknown as { _valueTracker?: { setValue: (v: string) => void } }
      )._valueTracker;
      if (tracker) {
        tracker.setValue(prev);
      }
      el.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
      el.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    });
  };

  const byTestId = (testId: string): HTMLElement | null =>
    container.querySelector(`[data-testid="${testId}"]`);

  const cleanup = () => {
    act(() => {
      root.unmount();
    });
    container.remove();
  };

  return { container, click, setControlValue, byTestId, cleanup };
}

const cht = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-cht-nt")!;

console.log(
  "=== R1.2.3 DEDICATED DOMAIN QC CONTROLLERS & FRS COVERAGE SUITE (QCC-01..QCC-30) ==="
);

verify(
  "QCC-01",
  "SOURCE_INSPECTION",
  "Build Identity (10/12/2026 23:55 / R1.3.0) & Complete FRS Authority Bridge + R1.2.3/R1.2.3.1/R1.3.0 Documentation Artifacts",
  () => {
    assert(
      APP_BUILD_ID === "10/12/2026 23:55" &&
        APP_BUILD_NOTE === "HMK Mobile — Manager Approval Suite R1.3.0",
      `Unexpected build identity: ${APP_BUILD_ID} / ${APP_BUILD_NOTE}`
    );
    const requiredDocs = [
      "docs/authority/FAP-00_SHARED_GOVERNANCE.md",
      "docs/authority/FAP-01_SHIFT_SWAP.md",
      "docs/authority/FAP-02_SHIFT_REGISTRATION_CANCELLATION.md",
      "docs/authority/FAP-03_LEAVE_REQUEST.md",
      "docs/authority/FAP-04_LEAVE_CANCELLATION.md",
      "docs/authority/FRS_AUTHORITY_REGISTER.md",
      "docs/authority/FRS_AUTHORITY_GAP_REGISTER.md",
      "docs/r1.2.3/R1.2.3_QC_CONTROLLER_IMPLEMENTATION_REPORT.md",
      "docs/r1.2.3/R1.2.3_FRS_SOURCE_AUTHORITY_REGISTER.md",
      "docs/r1.2.3/R1.2.3_FRS_TO_SCENARIO_COVERAGE_MATRIX.md",
      "docs/r1.2.3/R1.2.3_CANONICAL_SCENARIO_REGISTER.md",
      "docs/r1.2.3/R1.2.3_QC_INTEGRITY_REMEDIATION_REPORT.md",
      "docs/r1.2.3/R1.2.3_EXECUTABLE_QA_REPORT.md",
      "docs/r1.2.3/R1.2.3_SCENARIO_DEPENDENCY_AND_RESET_MATRIX.md",
      "docs/r1.2.3/R1.2.3_SW_MANUAL_BA_REVIEW_GUIDE.md",
      "docs/r1.2.3/R1.2.3_SRC_MANUAL_BA_REVIEW_GUIDE.md",
      "docs/r1.2.3/R1.2.3_LV_MANUAL_BA_REVIEW_GUIDE.md",
      "docs/r1.2.3/R1.2.3_LVC_MANUAL_BA_REVIEW_GUIDE.md",
      "docs/r1.2.3/R1.2.3_XDOM_REVIEW_GUIDE.md",
      "docs/r1.2.3/R1.2.3_OPEN_FINDINGS_REGISTER.md",
    ];
    for (const rel of requiredDocs) {
      assert(fs.existsSync(path.resolve(rel)), `Missing required doc: ${rel}`);
    }
    const authReg = fs.readFileSync(
      path.resolve("docs/authority/FRS_AUTHORITY_REGISTER.md"),
      "utf8"
    );
    assert(
      authReg.includes("FRS_ORIGINAL_BINARY_ACCESS = UNAVAILABLE") &&
        authReg.includes("FRS_INPUT_METHOD = PLAIN_TEXT_INJECTION") &&
        authReg.includes("FRS_DERIVED_AUTHORITY_ACCESS = AVAILABLE_PARTIAL"),
      "FRS_AUTHORITY_REGISTER.md must declare honest Plain-Text Authority Bridge flags"
    );
  }
);

verify(
  "QCC-02",
  "PURE_ENGINE_UNIT",
  "Dynamic Canonical Scenario Registry (QC-02): Preserves 104 baseline scenarios, adds 12 FRS scenarios (116 total), zero hardcoded 104 in QC UI files",
  () => {
    const store = new MultiDomainOperationalStore();
    const manifests = buildCanonicalScenarioManifests(store);
    assert(manifests.length === 116, `Expected 116 manifests, got ${manifests.length}`);
    assert(
      manifests.filter((m) => m.isBaselineR12Scenario).length === 104 &&
        manifests.filter((m) => !m.isBaselineR12Scenario).length === 12,
      "Must separate 104 baseline R1.2 scenarios and 12 new R1.2.3 FRS scenarios"
    );
    for (const uiFile of [
      "src/screens/manager/qc/QcHubScreen.tsx",
      "src/screens/manager/qc/QcDomainControllerScreen.tsx",
      "src/screens/manager/qc/QcAttendanceControllerScreen.tsx",
      "src/screens/manager/qc/QcGovernanceScreen.tsx",
      "src/components/manager/qc/QcSharedControls.tsx",
    ]) {
      const src = fs.readFileSync(path.resolve(uiFile), "utf8");
      assert(
        !src.includes("104"),
        `QC UI file ${uiFile} must derive counts dynamically and never hardcode 104`
      );
    }
  }
);

verify(
  "QCC-03",
  "MOUNTED_COMPONENT",
  "Mounted QC Hub (/manager/qc): Renders dynamic 116-scenario total, single-column domain navigation cards, navigates to dedicated controllers, and suppresses operational bottom nav",
  () => {
    const h = mountUrl("/manager/qc");
    try {
      assert(h.byTestId("qc-hub-screen"), "QC Hub screen must mount");
      assert(
        (h.byTestId("qc-hub-total-scenarios")?.textContent ?? "").includes("116"),
        "QC Hub must dynamically display 116 scenarios"
      );
      assert(
        !h.container.querySelector('nav[aria-label="Điều hướng App Quản lý"]'),
        "Operational bottom nav must be hidden on /manager/qc"
      );
      h.click(h.byTestId("qc-hub-open-SHIFT_SWAP"), "Open Shift Swap QC");
      assert(
        routeProbe.pathname === "/manager/qc/shift-swaps" &&
          h.byTestId("qc-domain-screen-SHIFT_SWAP"),
        "Clicking Shift Swap card must navigate to /manager/qc/shift-swaps"
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "QCC-04",
  "MOUNTED_COMPONENT",
  "Mounted Dedicated Shift Swap QC Controller (/manager/qc/shift-swaps): 17 scenarios (SW-01..17), search/category filter, technical inspector, and linked XDOM section without double-counting",
  () => {
    const h = mountUrl("/manager/qc/shift-swaps");
    try {
      assert(h.byTestId("qc-scenario-card-SW-01"), "SW-01 card must render");
      assert(h.byTestId("qc-scenario-card-SW-16"), "New FRS SW-16 card must render");
      assert(h.byTestId("qc-scenario-card-SW-17"), "New FRS SW-17 card must render");
      assert(
        h.byTestId("qc-linked-xdom-section-SHIFT_SWAP"),
        "Linked XDOM reference section must render on Shift Swap QC"
      );

      // Expand SW-16 drawer to verify Technical Inspector & Review Pack
      h.click(h.byTestId("qc-expand-SW-16"), "Expand SW-16");
      assert(
        h.byTestId("qc-drawer-SW-16") &&
          h.byTestId("qc-tech-inspector-SHIFT_SWAP"),
        "Expanding SW-16 must render Review Pack and SHIFT_SWAP technical inspector"
      );

      // Search filter narrows down strictly
      const searchInput = h.byTestId("qc-domain-search") as HTMLInputElement;
      h.setControlValue(searchInput, "SW-17");
      assert(
        h.byTestId("qc-scenario-card-SW-17") &&
          !h.byTestId("qc-scenario-card-SW-01"),
        "Domain search for SW-17 must filter list to matching scenario"
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "QCC-05",
  "MOUNTED_COMPONENT",
  "Mounted Dedicated SRC QC Controller (/manager/qc/shift-cancellations): 18 scenarios (SRC-01..18), terminal origin technical inspector, and simulation drawer",
  () => {
    const h = mountUrl("/manager/qc/shift-cancellations");
    try {
      assert(h.byTestId("qc-scenario-card-SRC-01"), "SRC-01 must render");
      assert(h.byTestId("qc-scenario-card-SRC-16"), "SRC-16 must render");
      assert(h.byTestId("qc-scenario-card-SRC-17"), "SRC-17 must render");
      assert(h.byTestId("qc-scenario-card-SRC-18"), "SRC-18 must render");

      h.click(h.byTestId("qc-expand-SRC-18"), "Expand SRC-18");
      assert(
        h.byTestId("qc-tech-inspector-SHIFT_REGISTRATION_CANCELLATION"),
        "SRC technical inspector must render inside expanded SRC-18 drawer"
      );

      h.click(h.byTestId("qc-domain-toggle-sim"), "Toggle SRC Simulation Drawer");
      assert(
        h.byTestId("qc-domain-sim-drawer"),
        "SRC simulation & entity conflict drawer must mount"
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "QCC-06",
  "MOUNTED_COMPONENT",
  "Mounted Dedicated Leave Request QC Controller (/manager/qc/leaves): 28 scenarios (LV-01..28), NEW_FRS scope filter isolates LV-25..LV-28, and LEAVE_REQUEST technical inspector renders",
  () => {
    const h = mountUrl("/manager/qc/leaves");
    try {
      assert(h.byTestId("qc-scenario-card-LV-01"), "LV-01 must render");
      assert(h.byTestId("qc-scenario-card-LV-28"), "LV-28 must render");

      const scopeSelect = h.byTestId(
        "qc-scope-filter-select"
      ) as HTMLSelectElement;
      h.setControlValue(scopeSelect, "NEW_FRS");
      assert(
        h.byTestId("qc-scenario-card-LV-25") &&
          h.byTestId("qc-scenario-card-LV-26") &&
          h.byTestId("qc-scenario-card-LV-27") &&
          h.byTestId("qc-scenario-card-LV-28") &&
          !h.byTestId("qc-scenario-card-LV-01"),
        "NEW_FRS filter on Leave QC must isolate LV-25..LV-28"
      );

      h.click(h.byTestId("qc-expand-LV-27"), "Expand LV-27");
      assert(
        h.byTestId("qc-tech-inspector-LEAVE_REQUEST") &&
          (h.byTestId("qc-drawer-LV-27")?.textContent ?? "").includes("LP-R2-2026-V1"),
        "LV-27 technical inspector must display policy snapshot LP-R2-2026-V1"
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "QCC-07",
  "MOUNTED_COMPONENT",
  "Mounted Dedicated Leave Cancellation QC Controller (/manager/qc/leave-cancellations): 14 scenarios (LVC-01..14) and LEAVE_CANCEL_REQUEST technical inspector",
  () => {
    const h = mountUrl("/manager/qc/leave-cancellations");
    try {
      assert(h.byTestId("qc-scenario-card-LVC-01"), "LVC-01 must render");
      assert(h.byTestId("qc-scenario-card-LVC-13"), "LVC-13 must render");
      assert(h.byTestId("qc-scenario-card-LVC-14"), "LVC-14 must render");

      h.click(h.byTestId("qc-expand-LVC-13"), "Expand LVC-13");
      assert(
        h.byTestId("qc-tech-inspector-LEAVE_CANCEL_REQUEST"),
        "LEAVE_CANCEL_REQUEST technical inspector must render"
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "QCC-08",
  "MOUNTED_COMPONENT",
  "Mounted Cross-Domain (/manager/qc/cross-domain) & Attendance Baseline (/manager/qc/attendance): XDOM-01..09 present and SC-01..30 preserve ACCEPTED_IN_PRIOR_BASELINE",
  () => {
    const hX = mountUrl("/manager/qc/cross-domain");
    try {
      assert(
        hX.byTestId("qc-scenario-card-XDOM-01") &&
          hX.byTestId("qc-scenario-card-XDOM-09"),
        "XDOM-01..XDOM-09 must render in Cross-Domain QC Controller"
      );
    } finally {
      hX.cleanup();
    }

    const hA = mountUrl("/manager/qc/attendance");
    try {
      assert(
        hA.byTestId("qc-scenario-card-SC-01") &&
          hA.byTestId("qc-scenario-card-SC-30"),
        "SC-01..SC-30 must render in Attendance Baseline QC Controller"
      );
      assert(
        (hA.byTestId("qc-ba-status-label-SC-01")?.textContent ?? "").includes(
          "Đã nghiệm thu ở baseline trước"
        ),
        "SC-01 must preserve ACCEPTED_IN_PRIOR_BASELINE label"
      );
    } finally {
      hA.cleanup();
    }
  }
);

verify(
  "QCC-09",
  "MOUNTED_COMPONENT",
  "Launch -> Operational Detail -> QC Context Strip -> Return to Exact Domain Controller & Focused Scenario (?focus=SW-01)",
  () => {
    multiDomainApprovalStore.resetAllMultiDomainData();
    const h = mountUrl("/manager/qc/shift-swaps");
    try {
      h.click(h.byTestId("qc-launch-SW-01"), "Launch SW-01");
      assert(
        routeProbe.pathname === "/manager/approvals/shift-swaps/SW-REQ-001",
        `Expected navigation to /manager/approvals/shift-swaps/SW-REQ-001, got ${routeProbe.pathname}`
      );
      const strip = h.byTestId("qc-operational-context-strip");
      assert(
        strip && (strip.textContent ?? "").includes("Đang kiểm thử SW-01"),
        "Operational detail screen must render QcOperationalContextStrip for active QC session"
      );

      h.click(h.byTestId("qc-strip-return-scenario"), "Back to SW-01 card");
      assert(
        getPathname() === "/manager/qc/shift-swaps" &&
          getSearch() === "?focus=SW-01" &&
          h.byTestId("qc-drawer-SW-01"),
        `Returning from operational detail must navigate to /manager/qc/shift-swaps?focus=SW-01 and auto-expand SW-01 (got ${getPathname()}${getSearch()})`
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "QCC-10",
  "MOUNTED_COMPONENT",
  "Next/Prev Scenario Navigation & Dirty-Input Guard Modal (qc-dirty-guard-modal) when DecisionPreviewConfirmSheet is open",
  () => {
    multiDomainApprovalStore.resetAllMultiDomainData();
    const h = mountUrl("/manager/qc/shift-swaps");
    try {
      h.click(h.byTestId("qc-launch-SW-01"), "Launch SW-01");
      assert(
        getPathname() === "/manager/approvals/shift-swaps/SW-REQ-001",
        "Must arrive at SW-01 operational screen"
      );

      // Step to next scenario cleanly when not dirty
      h.click(h.byTestId("qc-strip-next-case"), "Next scenario -> SW-02");
      assert(
        getPathname() === "/manager/approvals/shift-swaps/SW-REQ-002" &&
          (h.byTestId("qc-operational-context-strip")?.textContent ?? "").includes(
            "SW-02"
          ),
        "Next Scenario button must navigate directly to SW-02 when clean"
      );

      // Open Reject confirm sheet on SW-02 -> marks operational decision dirty!
      const rejectBtn = Array.from(h.container.querySelectorAll("button")).find(
        (b) => (b.textContent ?? "").includes("Từ chối")
      );
      h.click(rejectBtn ?? null, "Open Reject Sheet on SW-02");

      // Attempt to click Back to Scenario while confirm sheet is open
      h.click(
        h.byTestId("qc-strip-return-scenario"),
        "Attempt exit while decision sheet is open"
      );
      assert(
        h.byTestId("qc-dirty-guard-modal") &&
          getPathname() === "/manager/approvals/shift-swaps/SW-REQ-002",
        "Dirty-input guard modal must block navigation while confirm sheet is open"
      );

      // Stay on page first
      h.click(h.byTestId("qc-dirty-guard-stay"), "Stay on current scenario");
      assert(
        !h.byTestId("qc-dirty-guard-modal") &&
          getPathname() === "/manager/approvals/shift-swaps/SW-REQ-002",
        "Clicking Stay must dismiss guard modal and remain on SW-02"
      );

      // Trigger exit again and confirm discard
      h.click(h.byTestId("qc-strip-return-scenario"), "Attempt exit again");
      h.click(h.byTestId("qc-dirty-guard-leave"), "Confirm discard");
      assert(
        getPathname() === "/manager/qc/shift-swaps",
        "Confirming discard must return cleanly to /manager/qc/shift-swaps"
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "QCC-11",
  "MOUNTED_COMPONENT",
  "5-Dimension Status Separation & Non-Auto-Promotion Rule: Automated verification PASS NEVER auto-promotes HumanBaReviewStatus to ACCEPTED_BY_HUMAN_BA",
  () => {
    const h = mountUrl("/manager/qc/shift-swaps");
    try {
      h.click(h.byTestId("qc-verify-SW-01"), "Run verification for SW-01");
      const execText = h.byTestId("qc-exec-result-SW-01")?.textContent ?? "";
      const baText = h.byTestId("qc-ba-status-label-SW-01")?.textContent ?? "";
      assert(
        execText.includes("Đạt luồng thực thi hoàn chỉnh") &&
          baText.includes("Chưa review"),
        `Automated PASS must update Test Execution Result without changing Human BA Review Status (exec='${execText}', ba='${baText}')`
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "QCC-12",
  "MOUNTED_COMPONENT",
  "Human BA Review Persistence & Reset Survival: Saving BA review status/notes persists across remounts, survives scenario & domain resets, and populates Resume Last Session on QC Hub",
  () => {
    const h1 = mountUrl("/manager/qc/shift-swaps");
    try {
      h1.click(h1.byTestId("qc-expand-SW-02"), "Expand SW-02");
      h1.setControlValue(
        h1.byTestId("qc-ba-status-select-SW-02") as HTMLSelectElement,
        "ACCEPTED_BY_HUMAN_BA"
      );
      h1.setControlValue(
        h1.byTestId("qc-ba-note-input-SW-02") as HTMLTextAreaElement,
        "Đã kiểm tra bắt buộc nhập lý do từ chối SW-02."
      );
      h1.setControlValue(
        h1.byTestId("qc-ba-findings-input-SW-02") as HTMLInputElement,
        "BA-OK-02"
      );
      h1.click(h1.byTestId("qc-ba-save-SW-02"), "Save BA Review SW-02");

      // Trigger scenario reset with modal confirmation -> BA review must survive!
      h1.click(h1.byTestId("qc-reset-trigger-SW-02"), "Open Reset Modal SW-02");
      assert(h1.byTestId("qc-reset-confirm-modal"), "Reset modal must open");
      h1.click(h1.byTestId("qc-reset-confirm-submit"), "Confirm Reset SW-02");

      // Trigger full domain reset -> BA review must still survive!
      h1.click(h1.byTestId("qc-domain-reset-trigger"), "Open Domain Reset");
      h1.click(
        h1.byTestId("qc-domain-reset-confirm-btn"),
        "Confirm Domain Reset"
      );

      assert(
        (h1.byTestId("qc-ba-status-label-SW-02")?.textContent ?? "").includes(
          "Đã được Human BA nghiệm thu"
        ),
        "Human BA review status must survive scenario and domain resets"
      );
    } finally {
      h1.cleanup();
    }

    // Remount QC Hub preserving localStorage -> Resume Last Session card must appear!
    const h2 = mountUrl("/manager/qc", { preserveStorage: true });
    try {
      const resumeCard = h2.byTestId("qc-hub-resume-last-session");
      assert(
        resumeCard && (resumeCard.textContent ?? "").includes("SW-02"),
        "QC Hub must render Resume Last Session entry pointing to SW-02"
      );
      h2.click(h2.byTestId("qc-hub-resume-btn"), "Click Resume Last Session");
      assert(
        routeProbe.pathname === "/manager/qc/shift-swaps" &&
          routeProbe.search === "?focus=SW-02",
        "Resume button must navigate back to /manager/qc/shift-swaps?focus=SW-02"
      );
    } finally {
      h2.cleanup();
    }
  }
);

verify(
  "QCC-13",
  "MOUNTED_COMPONENT",
  "Stale Verification Evidence Invalidation: Mutating or resetting operational data marks prior automated verification evidence stale (qc-stale-warning)",
  () => {
    const h = mountUrl("/manager/qc/shift-swaps");
    try {
      h.click(h.byTestId("qc-verify-SW-01"), "Run verification for SW-01");
      assert(
        !h.byTestId("qc-stale-warning-SW-01"),
        "Fresh verification result must not show stale warning"
      );

      // Reset scenario bumps store revision -> prior verification becomes stale
      h.click(h.byTestId("qc-expand-SW-01"), "Expand SW-01");
      h.click(h.byTestId("qc-reset-trigger-SW-01"), "Request reset SW-01");
      h.click(h.byTestId("qc-reset-confirm-submit"), "Confirm reset SW-01");

      assert(
        h.byTestId("qc-stale-warning-SW-01"),
        "Resetting/mutating store must flag prior SW-01 verification evidence as stale"
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "QCC-14",
  "PURE_ENGINE_UNIT",
  "QC-06 Fail-Closed Unknown Scenario ID Handling: Unknown or typo scenario IDs return passed=false and INVALID_SCENARIO_ID",
  () => {
    const res = executeIsolatedQcScenarioVerification("SW-999-NON-EXISTENT");
    assert(
      res.passed === false &&
        res.resultClassification === "INVALID_SCENARIO_ID" &&
        res.deepAssertions.length >= 1 &&
        res.deepAssertions[0].passed === false,
      `Unknown scenario ID must fail closed with INVALID_SCENARIO_ID, got ${JSON.stringify(res)}`
    );
  }
);

verify(
  "QCC-15",
  "ADAPTER_INTEGRATION",
  "QC-03 + FAP-01 Shift Swap Deep Guard (SW-06..12) & New FRS Scenarios (SW-16 Chained Swap A->B->C & SW-17 Payroll Period Locked) with Zero Partial Mutation",
  () => {
    for (const id of ["SW-06", "SW-07", "SW-08", "SW-09", "SW-10", "SW-11", "SW-12", "SW-17"]) {
      const r = executeIsolatedQcScenarioVerification(id);
      assert(
        r.passed &&
          r.resultClassification === "EXPECTED_GUARD_PASS" &&
          r.deepAssertions.some((a) => a.category === "REASON_CODE" && a.passed) &&
          r.deepAssertions.some((a) => a.category === "MUTATION_GUARD" && a.passed),
        `${id} must pass with EXPECTED_GUARD_PASS, verified REASON_CODE, and verified MUTATION_GUARD`
      );
    }
    const r16 = executeIsolatedQcScenarioVerification("SW-16");
    assert(
      r16.passed &&
        r16.resultClassification === "EXECUTABLE_FULL_PATH_PASS" &&
        r16.deepAssertions.some((a) => a.category === "MUTATION_GUARD" && a.passed),
      `SW-16 chained swap must pass with EXECUTABLE_FULL_PATH_PASS and prior-swap MUTATION_GUARD`
    );
  }
);

verify(
  "QCC-16",
  "ADAPTER_INTEGRATION",
  "QC-03 + FAP-02 SRC New FRS Scenarios: AC-SRC-12 Roster Reject Auto-Close (SRC-16), VAL-SRC-WD-01..05 Withdraw Guards (SRC-17), AC-SRC-14/17 Atomic Rollback & Notification Isolation (SRC-18), & AC-SRC-11 Duplicate Guard (SRC-15)",
  () => {
    const r16 = executeIsolatedQcScenarioVerification("SRC-16");
    const r17 = executeIsolatedQcScenarioVerification("SRC-17");
    const r18 = executeIsolatedQcScenarioVerification("SRC-18");
    const r15 = executeIsolatedQcScenarioVerification("SRC-15");

    assert(
      r16.passed && r16.resultClassification === "EXPECTED_GUARD_PASS",
      `SRC-16 failed: ${r16.summaryVi}`
    );
    assert(
      r17.passed && r17.resultClassification === "EXPECTED_GUARD_PASS",
      `SRC-17 withdraw guards failed: ${r17.summaryVi}`
    );
    assert(
      r18.passed && r18.resultClassification === "EXECUTABLE_FULL_PATH_PASS",
      `SRC-18 rollback & notification isolation failed: ${r18.summaryVi}`
    );
    assert(r15.passed, `SRC-15 duplicate & resubmit guard failed: ${r15.summaryVi}`);
  }
);

verify(
  "QCC-17",
  "ADAPTER_INTEGRATION",
  "QC-03 + FAP-03 Leave Request New FRS Scenarios: Zero-Additional-Debit Second Shift with Available=0 on Capped Day (LV-25), 3-Shift Order-Invariant Cap Saturation (LV-26), Policy Snapshot Immutability (LV-27), & ShiftConvertedDays > 1.0 Pre/Post-Rounding Fail-Closed Guard (LV-28)",
  () => {
    for (const id of ["LV-25", "LV-26", "LV-27", "LV-28"]) {
      const r = executeIsolatedQcScenarioVerification(id);
      assert(r.passed, `${id} failed verification: ${r.summaryVi}`);
    }
  }
);

verify(
  "QCC-18",
  "ADAPTER_INTEGRATION",
  "QC-03 + FAP-04 / FAP-02 Leave Cancellation & Cross-Domain New FRS Scenarios: AC-R2-14 Sibling Pending Reservation Promotion (LVC-13), Direct Employee Pending Cancel & Guard Matrix (LVC-14), & Roster Approval Assignment Creation Auto-Closing Pending SRC (XDOM-09)",
  () => {
    const rLvc13 = executeIsolatedQcScenarioVerification("LVC-13");
    const rLvc14 = executeIsolatedQcScenarioVerification("LVC-14");
    const rXdom09 = executeIsolatedQcScenarioVerification("XDOM-09");
    assert(rLvc13.passed, `LVC-13 failed: ${rLvc13.summaryVi}`);
    assert(rLvc14.passed, `LVC-14 failed: ${rLvc14.summaryVi}`);
    assert(rXdom09.passed, `XDOM-09 failed: ${rXdom09.summaryVi}`);
  }
);

verify(
  "QCC-19",
  "CONTRACT_PENDING_GUARD",
  "QC-04 Contract-Pending Honesty: SW-15 (TWO_WAY_SWAP) classifies strictly as CONTRACT_PENDING_GUARD_PASS with CONTRACT_PENDING_GUARD evidence and explicit Vietnamese notice",
  () => {
    const r = executeIsolatedQcScenarioVerification("SW-15");
    assert(
      r.passed &&
        r.resultClassification === "CONTRACT_PENDING_GUARD_PASS" &&
        r.evidenceClass === "CONTRACT_PENDING_GUARD" &&
        (r.contractPendingNoticeVi ?? "").includes("hai chiều"),
      `SW-15 must classify strictly as CONTRACT_PENDING_GUARD_PASS, got ${JSON.stringify(r)}`
    );
  }
);

verify(
  "QCC-20",
  "ADAPTER_INTEGRATION",
  "QC-05 Complete 4-Domain XDOM-08 Effective Scope & RBAC Verification: Explicitly verifies SW, SRC, LV, AND LVC (Leave Cancellation) detail/preview/commit 403 fail-closed checks",
  () => {
    const r = executeIsolatedQcScenarioVerification("XDOM-08");
    assert(r.passed, `XDOM-08 failed: ${r.summaryVi}`);
    const hasLvcScopeAssertion = r.deepAssertions.some(
      (a) =>
        a.category === "SCOPE_ISOLATION" &&
        a.passed &&
        (a.labelVi.includes("LVC") || a.labelVi.includes("Hủy nghỉ phép"))
    );
    assert(
      hasLvcScopeAssertion,
      "XDOM-08 must include explicit SCOPE_ISOLATION deep assertion for Leave Cancellation (LVC)"
    );
  }
);

verify(
  "QCC-21",
  "ADAPTER_INTEGRATION",
  "QC-09 Entity-Scoped Conflict Injection Isolation: Arming 409 CONCURRENT_MODIFICATION on SW-REQ-001 never leaks to LV-REQ-001 or SRC-REQ-001 and fires strictly on SW-REQ-001",
  () => {
    const store = new MultiDomainOperationalStore();
    const swAdapter = new LocalDemoShiftSwapApprovalAdapter(store);
    const lvAdapter = new LocalDemoLeaveApprovalAdapter(store);

    store.qcArmCommitFailureForEntity(
      "SW-REQ-001",
      409,
      "CONCURRENT_MODIFICATION",
      "Xung đột đồng thời mô phỏng trên SW-REQ-001"
    );

    // Unrelated Leave Request LV-REQ-001 must commit cleanly without consuming SW-REQ-001's armed conflict!
    const pLv = lvAdapter.previewLeaveDecision(
      { requestId: "LV-REQ-001", decision: "APPROVE" },
      cht
    );
    assert(pLv.ok, "LV-REQ-001 preview must succeed");
    if (pLv.ok) {
      const cLv = lvAdapter.commitLeaveDecision(
        {
          requestId: "LV-REQ-001",
          decision: "APPROVE",
          expectedVersion: pLv.data.expectedVersion,
          expectedBucketSignature: pLv.data.expectedBucketSignature,
          previewToken: pLv.data.previewToken,
        },
        cht
      );
      assert(
        cLv.ok,
        "Entity-scoped conflict on SW-REQ-001 MUST NOT leak to unrelated LV-REQ-001"
      );
    }

    // Target SW-REQ-001 must now fail closed with 409 CONCURRENT_MODIFICATION
    const pSw = swAdapter.previewShiftSwapDecision(
      { requestId: "SW-REQ-001", decision: "APPROVE" },
      cht
    );
    assert(pSw.ok, "SW-REQ-001 preview must succeed");
    if (pSw.ok) {
      const cSw = swAdapter.commitShiftSwapDecision(
        {
          requestId: "SW-REQ-001",
          decision: "APPROVE",
          expectedVersion: pSw.data.expectedVersion,
          expectedSourceAssignmentId: pSw.data.expectedSourceAssignmentId,
          expectedRecipientEmployeeId: pSw.data.expectedRecipientEmployeeId,
          previewToken: pSw.data.previewToken,
        },
        cht
      );
      assert(
        !cSw.ok &&
          cSw.httpStatus === 409 &&
          cSw.code === "CONCURRENT_MODIFICATION",
        "Armed entity SW-REQ-001 must fail closed with 409 CONCURRENT_MODIFICATION"
      );
    }
  }
);

verify(
  "QCC-22",
  "ADAPTER_INTEGRATION",
  "QC-09 Dependency-Aware Reset Plan & Coupled Entity Restoration: Resetting XDOM-01 restores coupled leave, assignment, pending swaps, and balance while leaving Attendance SC-01..SC-30 untouched",
  () => {
    managerTicketApprovalAdapter.resetDemoData();
    const attCommit = managerTicketApprovalAdapter.commitManagerTicketDecision(
      { ticketId: "TK-MGR-001", expectedVersion: 1, decisionCode: "APPROVE" },
      cht
    );
    assert(attCommit.ok, "Attendance SC-01 setup commit must succeed");

    const store = new MultiDomainOperationalStore();
    const lvAdapter = new LocalDemoLeaveApprovalAdapter(store);
    const plan = store.getScenarioResetDependencyPlan("XDOM-01");
    assert(
      plan.preservesBaReviewRecords === true &&
        plan.affectedEntitiesSummaryVi.length >= 2,
      "XDOM-01 dependency reset plan must disclose coupled entities and BA preservation"
    );

    const p = lvAdapter.previewLeaveDecision(
      { requestId: "LV-XDOM-01", decision: "APPROVE" },
      cht
    );
    if (p.ok) {
      lvAdapter.commitLeaveDecision(
        {
          requestId: "LV-XDOM-01",
          decision: "APPROVE",
          expectedVersion: p.data.expectedVersion,
          expectedBucketSignature: p.data.expectedBucketSignature,
          previewToken: p.data.previewToken,
        },
        cht
      );
    }
    store.resetScenario("XDOM-01");
    assert(
      store.state.leaveRequests.find((l) => l.requestId === "LV-XDOM-01")?.status ===
        "PENDING",
      "resetScenario('XDOM-01') must restore coupled LV-XDOM-01 to PENDING"
    );

    const sc01After = managerTicketApprovalAdapter.getManagerTicketDetail(
      "TK-MGR-001",
      cht
    );
    assert(
      sc01After.ok && sc01After.data.ticket.status === "APPROVED",
      "Multi-domain scenario reset must never wipe Attendance SC-01 state"
    );
    managerTicketApprovalAdapter.resetDemoData();
  }
);

verify(
  "QCC-23",
  "MOUNTED_COMPONENT",
  "QC-07 Mounted Governance Unified UX Regression Runner (/manager/qc/governance): Runs BOTH R1.2.1 & R1.2.2 in-app checks and explicitly declares BROWSER_E2E = NOT_RUN",
  () => {
    const h = mountUrl("/manager/qc/governance");
    try {
      assert(
        h.byTestId("qc-gov-frs-authority-card") &&
          (h.container.textContent ?? "").includes(
            "FRS_ORIGINAL_BINARY_ACCESS = UNAVAILABLE"
          ),
        "Governance screen must display honest FRS Authority Bridge status"
      );

      h.click(
        h.byTestId("qc-gov-run-unified-ux"),
        "Run Unified R1.2.1 + R1.2.2 UX Checks"
      );
      const resultsBox = h.byTestId("qc-gov-unified-ux-results");
      const txt = resultsBox?.textContent ?? "";
      assert(
        resultsBox &&
          txt.includes("Bộ kiểm tra R1.2.1") &&
          txt.includes("Bộ kiểm tra R1.2.2") &&
          txt.includes("BROWSER_E2E = NOT_RUN") &&
          !txt.includes("0/"),
        `Unified UX runner must execute both R1.2.1 and R1.2.2 suites cleanly: ${txt}`
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "QCC-24",
  "PURE_ENGINE_UNIT",
  "QC-09 Deterministic Reference Clock (AS_OF_QC_REFERENCE_ISO): Time-fence (SW-12) and Terminal SRC Guard (SRC-04) evaluate identically regardless of wall-clock date or host TZ",
  () => {
    assert(
      AS_OF_QC_REFERENCE_ISO === "2026-11-12T09:00:00+07:00",
      `Expected deterministic AS_OF_QC_REFERENCE_ISO, got ${AS_OF_QC_REFERENCE_ISO}`
    );
    const store = new MultiDomainOperationalStore();
    const swAdapter = new LocalDemoShiftSwapApprovalAdapter(store);
    const sw12 = swAdapter.getShiftSwapDetail("SW-REQ-012", cht);
    const sw12Prev = swAdapter.previewShiftSwapDecision(
      { requestId: "SW-REQ-012", decision: "APPROVE" },
      cht
    );
    const src04 = new LocalDemoSrcApprovalAdapter(store).getSrcDetail(
      "SRC-REQ-004",
      cht
    );
    assert(
      sw12.ok &&
        sw12.data.eligibilityState === "INELIGIBLE" &&
        sw12.data.validationChecks.some(
          (c) => c.code === "TIME_FENCE" && !c.passed
        ) &&
        !sw12Prev.ok &&
        sw12Prev.httpStatus === 422,
      "SW-12 time-fence guard must deterministically fail eligibility and block approval with 422"
    );
    assert(
      src04.ok && !src04.data.canManagerAct,
      "SRC-04 terminal guard must deterministically block manager action"
    );
  }
);

verify(
  "QCC-25",
  "MOUNTED_COMPONENT",
  "QC-08 Multi-Width DOM Mount (320px/360px/390px/430px) & Single-Level Bordered Card Hierarchy across All 8 QC Routes",
  () => {
    const qcRoutes = Object.values(DEDICATED_QC_CONTROLLER_ROUTES);
    const isBorderedCard = (el: Element): boolean => {
      if (
        el.tagName === "BUTTON" ||
        el.tagName === "INPUT" ||
        el.tagName === "TEXTAREA" ||
        el.tagName === "SELECT"
      ) {
        return false;
      }
      const tokens = (el.getAttribute("class") ?? "").split(/\s+/);
      return (
        tokens.includes("border") && tokens.some((t) => t.startsWith("rounded-"))
      );
    };

    for (const widthPx of [320, 360, 390, 430]) {
      Object.defineProperty(dom.window, "innerWidth", {
        value: widthPx,
        configurable: true,
      });
      dom.window.dispatchEvent(new dom.window.Event("resize"));

      for (const route of qcRoutes) {
        const h = mountUrl(route);
        try {
          const sections = Array.from(h.container.querySelectorAll("section"));
          assert(sections.length > 0, `Route ${route} must render card sections`);
          for (const sec of sections) {
            if (!isBorderedCard(sec)) continue;
            const nested = Array.from(
              sec.querySelectorAll("div, section, article")
            ).filter((child) => isBorderedCard(child));
            assert(
              nested.length === 0,
              `QC route ${route} at ${widthPx}px has nested bordered card (>1 card elevation): ${nested[0]?.getAttribute("class")}`
            );
          }
        } finally {
          h.cleanup();
        }
      }
    }
  }
);

verify(
  "QCC-26",
  "SOURCE_INSPECTION",
  "Design Constitution & Anti-Slop Compliance across QC Modules: Brand Blue #558BAD, zero border-l-4, zero animate-pulse decorative dots, zero window.alert",
  () => {
    const files = [
      "src/components/manager/qc/QcSharedControls.tsx",
      "src/screens/manager/qc/QcHubScreen.tsx",
      "src/screens/manager/qc/QcDomainControllerScreen.tsx",
      "src/screens/manager/qc/QcAttendanceControllerScreen.tsx",
      "src/screens/manager/qc/QcGovernanceScreen.tsx",
    ];
    for (const f of files) {
      const src = fs.readFileSync(path.resolve(f), "utf8");
      assert(
        src.includes("#558BAD"),
        `${f} must use Brand Blue #558BAD accent system`
      );
      assert(
        !src.includes("border-l-4") &&
          !src.includes("animate-pulse") &&
          !src.includes("window.alert"),
        `${f} violates anti-slop ban (border-l-4 / animate-pulse / window.alert)`
      );
    }
  }
);

verify(
  "QCC-27",
  "PURE_ENGINE_UNIT",
  "Dynamic Rollup Arithmetic Integrity: Suite total equals exact sum of 6 domains (30 + 17 + 18 + 28 + 14 + 9 = 116) with zero double-counting of linked XDOM references",
  () => {
    const store = new MultiDomainOperationalStore();
    const manifests = buildCanonicalScenarioManifests(store);
    const allRollup = computeQcDomainRollupMetrics(manifests, {}, {});
    const domains: QcDomainKey[] = [
      "ATTENDANCE",
      "SHIFT_SWAP",
      "SHIFT_REGISTRATION_CANCELLATION",
      "LEAVE_REQUEST",
      "LEAVE_CANCEL_REQUEST",
      "CROSS_DOMAIN",
    ];
    const sumDomains = domains.reduce(
      (acc, d) =>
        acc +
        computeQcDomainRollupMetrics(
          manifests.filter((m) => m.domain === d),
          {},
          {}
        ).totalScenarios,
      0
    );
    assert(
      allRollup.totalScenarios === 116 && sumDomains === allRollup.totalScenarios,
      `Domain rollup sum (${sumDomains}) must equal suite rollup (${allRollup.totalScenarios}) with zero double-counting`
    );
  }
);

verify(
  "QCC-28",
  "ADAPTER_INTEGRATION",
  "Full 116-Scenario Isolated Verification Sweep: Every scenario (including SC-01..SC-30) passes and emits structured passing deepAssertions",
  () => {
    const store = new MultiDomainOperationalStore();
    const manifests = buildCanonicalScenarioManifests(store);
    for (const m of manifests) {
      const r = executeIsolatedQcScenarioVerification(m.scenarioId);
      assert(r.passed, `${m.scenarioId} failed: ${r.summaryVi}`);
      assert(
        r.deepAssertions.length >= 1 && r.deepAssertions.every((a) => a.passed),
        `${m.scenarioId} must emit passing structured deepAssertions`
      );
    }
  }
);

verify(
  "QCC-29",
  "MOUNTED_COMPONENT",
  "Attendance Baseline Launch Roundtrip: Launching SC-01 from /manager/qc/attendance mounts ManagerTicketDetail with QcOperationalContextStrip and returns to ?focus=SC-01",
  () => {
    managerTicketApprovalAdapter.resetDemoData();
    const h = mountUrl("/manager/qc/attendance");
    try {
      h.click(h.byTestId("qc-launch-SC-01"), "Launch SC-01");
      assert(
        getPathname() === "/manager/approvals/tickets/TK-MGR-001" &&
          h.byTestId("qc-operational-context-strip"),
        "ManagerTicketDetail must render QcOperationalContextStrip when launched from Attendance QC"
      );
      h.click(h.byTestId("qc-strip-return-scenario"), "Return to Attendance QC");
      assert(
        getPathname() === "/manager/qc/attendance" &&
          getSearch() === "?focus=SC-01",
        "Must return to /manager/qc/attendance?focus=SC-01"
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "QCC-30",
  "MOUNTED_COMPONENT",
  "Operational Workspace Cleanliness: Direct operational visits (/manager, Detail screens, /manager/profile) render zero QC context strips and zero QC bottom-nav tabs",
  () => {
    for (const route of [
      "/manager",
      "/manager/approvals/shift-swaps/SW-REQ-001",
      "/manager/approvals/leaves/LV-REQ-001",
      "/manager/profile",
    ]) {
      const h = mountUrl(route);
      try {
        assert(
          !h.byTestId("qc-operational-context-strip"),
          `Direct operational route ${route} must not render QcOperationalContextStrip when no QC session is active`
        );
        const nav = h.container.querySelector(
          'nav[aria-label="Điều hướng App Quản lý"]'
        );
        if (nav) {
          assert(
            !(nav.textContent ?? "").includes("QC"),
            "Operational 5-item bottom nav must contain zero QC tabs"
          );
        }
      } finally {
        h.cleanup();
      }
    }
  }
);

const byEvidence = records.reduce<Record<string, number>>((acc, r) => {
  acc[r.evidenceClass] = (acc[r.evidenceClass] ?? 0) + 1;
  return acc;
}, {});

console.log("\n=== R1.2.3 DEDICATED QC CONTROLLER & FRS COVERAGE QA SUMMARY ===");
console.log(`Total checks executed : ${records.length}`);
console.log(`Passed                : ${passed}`);
console.log(`Failed                : ${failed}`);
console.log(
  `Evidence breakdown    : SOURCE_INSPECTION=${byEvidence.SOURCE_INSPECTION ?? 0}, PURE_ENGINE_UNIT=${byEvidence.PURE_ENGINE_UNIT ?? 0}, ADAPTER_INTEGRATION=${byEvidence.ADAPTER_INTEGRATION ?? 0}, CONTRACT_PENDING_GUARD=${byEvidence.CONTRACT_PENDING_GUARD ?? 0}, MOUNTED_COMPONENT=${byEvidence.MOUNTED_COMPONENT ?? 0}, BROWSER_E2E=NOT_RUN`
);

if (failed > 0) {
  process.exit(1);
}
