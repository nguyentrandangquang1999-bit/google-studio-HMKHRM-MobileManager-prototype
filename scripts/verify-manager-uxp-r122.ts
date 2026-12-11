/**
 * HMK HRM Mobile — Manager Approval Suite R1.2.2
 * Supplemental UX Polish, Mounted Filter Interaction, Personal Workspace & Detail Readability Verification Suite
 *
 * Covers the complete 30-item R1.2.2 Verification Matrix:
 * - UXP-01 through UXP-30 (§48–§52)
 *
 * Mandatory Mounted/Browser Interaction Compliance (§49):
 * Filter interaction repair (FILTER-02), Personal Workspace Scope Tree accordions, Role/Scope switching,
 * Navigation roundtrip (/manager -> /manager/profile -> / -> /manager), and Default-Collapsed Audit History
 * are verified via REAL MOUNTED_COMPONENT execution in JSDOM + React 19 createRoot + act() dispatching
 * real DOM click/input events across re-renders!
 */

import { jsdomInstance as dom } from "./_setupJsdomEnv";
import fs from "node:fs";
import path from "node:path";
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { APP_BUILD_ID, APP_BUILD_NOTE } from "../src/buildInfo";
import { DEMO_BRANCHES } from "../src/data/managerDemoTickets";
import { AppProvider } from "../src/context/AppContext";
import {
  ManagerApprovalProvider,
  useManagerApproval,
} from "../src/context/ManagerApprovalContext";
import { MultiDomainApprovalProvider } from "../src/context/MultiDomainApprovalContext";
import ManagerLayout from "../src/components/manager/ManagerLayout";
import {
  ManagerApprovalFilterSheet,
  type FilterFieldConfig,
} from "../src/components/manager/ManagerApprovalFilterSheet";
import ManagerWorkspaceHub from "../src/screens/manager/ManagerWorkspaceHub";
import {
  ManagementScopeTree,
  ManagerPersonalWorkspaceScreen,
} from "../src/screens/manager/ManagerPersonalWorkspaceScreen";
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
import { buildEffectiveScopeTree } from "../src/lib/managerFilterUtils";
import { MANDATORY_NO_AUTO_RESTORE_COPY_VI } from "../src/services/leaveApprovalAdapter";
import { MultiDomainOperationalStore } from "../src/services/multiDomainApprovalStore";
import { buildCanonicalScenarioManifests } from "../src/services/multiDomainQcControllerService";
import { runSupplementalR121InAppVerification } from "../src/services/uxRegressionVerificationService";
import { runR122EngineAndAdapterChecks } from "../src/services/uxPolishR122VerificationService";
import type { DataScopeContext } from "../src/types/managerTicketApproval";

type EvidenceClass =
  | "SOURCE_INSPECTION"
  | "PURE_ENGINE_UNIT"
  | "ADAPTER_INTEGRATION"
  | "REACT_SSR"
  | "MOUNTED_COMPONENT";

interface UxpRecord {
  id: string;
  evidenceClass: EvidenceClass;
  title: string;
  passed: boolean;
}

const records: UxpRecord[] = [];
let passed = 0;
let failed = 0;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(msg);
  }
}

function verify(
  id: string,
  evidenceClass: EvidenceClass,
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
    console.error(
      `         ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

// ============================================================================
// JSDOM + REACT 19 MOUNTED COMPONENT HARNESS
// ============================================================================

interface MountedHarness {
  container: HTMLElement;
  rerender: (el: React.ReactElement) => void;
  click: (target: Element) => void;
  setInputValue: (
    input: HTMLInputElement | HTMLTextAreaElement,
    val: string
  ) => void;
  findButtonByText: (substring: string, root?: ParentNode) => HTMLButtonElement;
  queryButtonByText: (
    substring: string,
    root?: ParentNode
  ) => HTMLButtonElement | null;
  getConsoleErrors: () => string[];
  cleanup: () => void;
}

function mountElement(initialEl: React.ReactElement): MountedHarness {
  dom.window.localStorage.clear();
  dom.window.sessionStorage.clear();

  const container = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(container);
  const consoleErrors: string[] = [];
  const origConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    const msg = args.map((a) => String(a)).join(" ");
    consoleErrors.push(msg);
  };

  const root = createRoot(container);
  act(() => {
    root.render(initialEl);
  });

  const findButtons = (rootNode: ParentNode = container): HTMLButtonElement[] =>
    Array.from(rootNode.querySelectorAll("button")) as HTMLButtonElement[];

  return {
    container,
    rerender: (nextEl: React.ReactElement) => {
      act(() => {
        root.render(nextEl);
      });
    },
    click: (target: Element) => {
      act(() => {
        target.dispatchEvent(
          new dom.window.MouseEvent("click", {
            bubbles: true,
            cancelable: true,
          })
        );
      });
    },
    setInputValue: (
      input: HTMLInputElement | HTMLTextAreaElement,
      val: string
    ) => {
      const proto =
        input instanceof dom.window.HTMLTextAreaElement
          ? dom.window.HTMLTextAreaElement.prototype
          : dom.window.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      act(() => {
        const lastValue = input.value;
        if (setter) {
          setter.call(input, val);
        } else {
          input.value = val;
        }
        const tracker = (
          input as unknown as {
            _valueTracker?: { setValue: (v: string) => void };
          }
        )._valueTracker;
        if (tracker) {
          tracker.setValue(lastValue);
        }
        input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
        input.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
      });
    },
    findButtonByText: (substring: string, rootNode: ParentNode = container) => {
      const match = findButtons(rootNode).find((b) =>
        (b.textContent ?? "").replace(/\s+/g, " ").trim().includes(substring)
      );
      if (!match) {
        const sample = findButtons(rootNode)
          .map((b) => (b.textContent ?? "").replace(/\s+/g, " ").trim())
          .slice(0, 18)
          .join(" | ");
        throw new Error(
          `Button containing "${substring}" not found. Visible buttons: [${sample}]`
        );
      }
      return match;
    },
    queryButtonByText: (substring: string, rootNode: ParentNode = container) =>
      findButtons(rootNode).find((b) =>
        (b.textContent ?? "").replace(/\s+/g, " ").trim().includes(substring)
      ) ?? null,
    getConsoleErrors: () => [...consoleErrors],
    cleanup: () => {
      try {
        act(() => {
          root.unmount();
        });
      } finally {
        console.error = origConsoleError;
        container.remove();
      }
    },
  };
}

// Helper stub for Employee Home route "/" to test roundtrip navigation
const EmployeeHomeStub: React.FC = () => {
  const navigate = useNavigate();
  const loc = useLocation();
  return React.createElement(
    "div",
    { "data-testid": "employee-home-stub" },
    React.createElement("span", null, `EMPLOYEE_HOME:${loc.pathname}`),
    React.createElement(
      "button",
      {
        type: "button",
        onClick: () => navigate("/manager"),
      },
      "Mở App Quản lý"
    )
  );
};

let testNavigateFn: ((to: string) => void) | null = null;
let testSetPersonaFn: ((id: string) => void) | null = null;
const testRouteState: { pathname: string } = { pathname: "" };
const getTestPathname = (): string => testRouteState.pathname;

const TestHarnessProbe: React.FC = () => {
  const nav = useNavigate();
  const loc = useLocation();
  const { setActivePersonaById } = useManagerApproval();
  testNavigateFn = nav;
  testSetPersonaFn = setActivePersonaById;
  testRouteState.pathname = loc.pathname;
  return null;
};

function buildFullManagerAppTree(initialUrl: string): React.ReactElement {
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
          React.createElement(TestHarnessProbe),
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path: "/",
              element: React.createElement(EmployeeHomeStub),
            }),
            React.createElement(
              Route,
              {
                path: "/manager",
                element: React.createElement(ManagerLayout),
              },
              React.createElement(Route, {
                index: true,
                element: React.createElement(ManagerWorkspaceHub),
              }),
              React.createElement(Route, {
                path: "profile",
                element: React.createElement(ManagerPersonalWorkspaceScreen),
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
                path: "qc/leaves",
                element: React.createElement(QcDomainControllerScreen, {
                  domain: "LEAVE_REQUEST",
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

function renderSsr(initialUrl: string): string {
  return renderToStaticMarkup(buildFullManagerAppTree(initialUrl));
}

function assertZeroMaxDepthErrors(errors: string[], context: string) {
  const bad = errors.filter(
    (e) =>
      e.includes("Maximum update depth exceeded") ||
      e.includes("Too many re-renders")
  );
  assert(
    bad.length === 0,
    `${context}: React render loop / update depth error detected: ${bad.join("; ")}`
  );
}

console.log(
  "=== R1.2.2 UX POLISH, MOUNTED FILTER INTERACTION & PERSONAL WORKSPACE SUITE (UXP-01..UXP-30) ==="
);

const engineChecks = runR122EngineAndAdapterChecks();
for (const chk of engineChecks) {
  assert(chk.passed, `${chk.id} failed: ${chk.detailVi}`);
}
assert(
  APP_BUILD_NOTE === "HMK Mobile — Manager Approval Suite R1.3.0" &&
    APP_BUILD_ID === "10/12/2026 23:55",
  "R1.3.0 build identity mismatch"
);

// ============================================================================
// UXP-01..UXP-10: NAVIGATION, MANAGER HOME DECLUTTER & PERSONAL WORKSPACE
// ============================================================================

verify(
  "UXP-01",
  "MOUNTED_COMPONENT",
  "Bottom Navigation Personal Destination: 5th bottom nav item displays Cá nhân, routes to /manager/profile, highlights active state, and removes App NV from bottom bar",
  () => {
    const h = mountElement(buildFullManagerAppTree("/manager"));
    try {
      const nav = h.container.querySelector(
        "nav[aria-label='Điều hướng App Quản lý']"
      );
      assert(nav, "Bottom navigation element missing");
      const navText = nav.textContent ?? "";
      assert(
        navText.includes("Cá nhân") && !navText.includes("App NV"),
        `Bottom nav must show 'Cá nhân' and omit 'App NV', got: ${navText}`
      );
      const personalBtn = h.findButtonByText("Cá nhân", nav);
      assert(
        personalBtn.getAttribute("aria-current") !== "page",
        "Cá nhân must not be active while on /manager"
      );
      h.click(personalBtn);
      assert(
        getTestPathname() === "/manager/profile",
        `Clicking Cá nhân must navigate to /manager/profile, got ${getTestPathname()}`
      );
      const activePersonalBtn = h.findButtonByText("Cá nhân", nav);
      assert(
        activePersonalBtn.getAttribute("aria-current") === "page",
        "Cá nhân bottom-nav item must highlight active state on /manager/profile"
      );
      assertZeroMaxDepthErrors(h.getConsoleErrors(), "UXP-01");
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-02",
  "REACT_SSR",
  "Manager Home Declutter: Manager Home removes profile/scope/permission card and header role-switch/back clutter while keeping operational KPIs & approval modules",
  () => {
    const homeHtml = renderSsr("/manager");
    for (const removedCopy of [
      "Tóm tắt quyền phê duyệt:",
      "Phạm vi quản lý:",
      "Đổi vai trò kiểm thử",
      "Về App NV",
    ]) {
      assert(
        !homeHtml.includes(removedCopy),
        `Manager Home must not render cluttered profile/role/back element: "${removedCopy}"`
      );
    }
    for (const keptCopy of [
      "App Quản lý",
      "Duyệt Ticket",
      "Đổi ca",
      "Hủy đăng ký ca",
      "Duyệt nghỉ phép",
    ]) {
      assert(
        homeHtml.includes(keptCopy),
        `Manager Home must retain operational module/summary: "${keptCopy}"`
      );
    }
  }
);

verify(
  "UXP-03",
  "MOUNTED_COMPONENT",
  "Personal Screen -> Employee App Roundtrip: /manager -> Cá nhân (/manager/profile) -> Chuyển sang App Nhân viên (/) -> App Quản lý (/manager) works cleanly without dead end",
  () => {
    const h = mountElement(buildFullManagerAppTree("/manager"));
    try {
      const nav = h.container.querySelector("nav")!;
      h.click(h.findButtonByText("Cá nhân", nav));
      assert(
        getTestPathname() === "/manager/profile",
        "Must reach /manager/profile"
      );

      const switchToEmpBtn = h.container.querySelector(
        "[data-testid='switch-to-employee-app-btn']"
      );
      assert(
        switchToEmpBtn,
        "Chuyển sang App Nhân viên button must exist on /manager/profile"
      );
      h.click(switchToEmpBtn);
      assert(
        getTestPathname() === "/" &&
          Boolean(
            h.container.querySelector("[data-testid='employee-home-stub']")
          ),
        "Clicking Chuyển sang App Nhân viên must route cleanly to Employee Home '/'"
      );

      h.click(h.findButtonByText("Mở App Quản lý"));
      assert(
        getTestPathname() === "/manager" &&
          (h.container.textContent ?? "").includes("App Quản lý") &&
          (h.container.textContent ?? "").includes("Duyệt Ticket"),
        "Returning from Employee Home to /manager must restore Manager Home cleanly"
      );
      assertZeroMaxDepthErrors(h.getConsoleErrors(), "UXP-03");
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-04",
  "MOUNTED_COMPONENT",
  "Personal Scope — Branch Manager: Store Manager (mgr-cht-nt) renders clean flat branch list of exact assigned branches without empty Region/Cluster wrappers",
  () => {
    const h = mountElement(buildFullManagerAppTree("/manager/profile"));
    try {
      const scopeSection = h.container.querySelector(
        "[data-testid='personal-scope-section']"
      );
      assert(scopeSection, "Phạm vi quản lý section missing");
      assert(
        Boolean(
          h.container.querySelector("[data-testid='scope-branch-flat-list']")
        ) &&
          !h.container.querySelector("[data-testid^='scope-region-toggle-']") &&
          !h.container.querySelector("[data-testid^='scope-cluster-toggle-']"),
        "Store Manager must render flat branch list without redundant Region/Cluster accordion wrappers"
      );
      const txt = scopeSection.textContent ?? "";
      assert(
        txt.includes("Nguyễn Trãi") &&
          txt.includes("Cầu Giấy") &&
          !txt.includes("Hà Đông") &&
          !txt.includes("Quận 1"),
        `Store Manager must see exact 2 assigned branches (Nguyễn Trãi, Cầu Giấy) and zero unauthorized branches, got: ${txt}`
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-05",
  "MOUNTED_COMPONENT",
  "Personal Scope — Multi-Cluster Supervisor: Supervisor managing 2 clusters renders Cluster accordion nodes (default-collapsed) and expands to show exact assigned branches",
  () => {
    const twoClusterScope: DataScopeContext = {
      scopeLevel: "CLUSTER",
      scopeSummaryLabel: "Cụm Hà Nội & Cụm TP.HCM",
      regionIds: ["REG-NORTH", "REG-SOUTH"],
      clusterIds: ["CL-HN-01", "CL-HCM-01"],
      allowedBranchIds: ["br-nt", "br-cg", "br-hd", "br-q1"],
      allowedBranchNames: [],
    };
    const h = mountElement(
      React.createElement(ManagementScopeTree, { dataScope: twoClusterScope })
    );
    try {
      const cl1Btn = h.container.querySelector(
        "[data-testid='scope-cluster-toggle-CL-HN-01']"
      ) as HTMLButtonElement | null;
      const cl2Btn = h.container.querySelector(
        "[data-testid='scope-cluster-toggle-CL-HCM-01']"
      ) as HTMLButtonElement | null;
      assert(cl1Btn && cl2Btn, "Both cluster accordion headers must render");
      assert(
        cl1Btn.getAttribute("aria-expanded") === "false" &&
          cl2Btn.getAttribute("aria-expanded") === "false",
        "Cluster nodes must be default-collapsed"
      );
      assert(
        !(h.container.textContent ?? "").includes("Nguyễn Trãi"),
        "Branch leaves must stay hidden while cluster is collapsed"
      );

      h.click(cl1Btn);
      assert(
        cl1Btn.getAttribute("aria-expanded") === "true" &&
          (h.container.textContent ?? "").includes("Nguyễn Trãi") &&
          !(h.container.textContent ?? "").includes("Quận 1"),
        "Expanding CL-HN-01 must reveal HN-01 branches while keeping CL-HCM-01 collapsed"
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-06",
  "MOUNTED_COMPONENT",
  "Personal Scope — Regional / Multi-Region Manager: Region -> Cluster -> Branch hierarchy supports expand/collapse and Mở tất cả / Thu gọn tất cả",
  () => {
    const multiRegionScope: DataScopeContext = {
      scopeLevel: "REGION",
      scopeSummaryLabel: "Vùng Miền Bắc & Vùng Miền Nam",
      regionIds: ["REG-NORTH", "REG-SOUTH"],
      clusterIds: ["CL-HN-01", "CL-HCM-01"],
      allowedBranchIds: ["br-nt", "br-cg", "br-hd", "br-q1"],
      allowedBranchNames: [],
    };
    const h = mountElement(
      React.createElement(ManagementScopeTree, { dataScope: multiRegionScope })
    );
    try {
      const regNorth = h.container.querySelector(
        "[data-testid='scope-region-toggle-REG-NORTH']"
      ) as HTMLButtonElement | null;
      const regSouth = h.container.querySelector(
        "[data-testid='scope-region-toggle-REG-SOUTH']"
      ) as HTMLButtonElement | null;
      assert(regNorth && regSouth, "Both Region accordion toggles must render");
      assert(
        regNorth.getAttribute("aria-expanded") === "false",
        "Region nodes must be default-collapsed"
      );

      const toggleAllBtn = h.container.querySelector(
        "[data-testid='scope-toggle-all-btn']"
      ) as HTMLButtonElement | null;
      assert(
        toggleAllBtn && (toggleAllBtn.textContent ?? "").includes("Mở tất cả"),
        "Mở tất cả button must render for multi-level tree"
      );

      // Expand all
      h.click(toggleAllBtn);
      const expandedText = h.container.textContent ?? "";
      assert(
        expandedText.includes("Cụm Hà Nội") &&
          expandedText.includes("Nguyễn Trãi") &&
          expandedText.includes("Cụm TP.HCM") &&
          expandedText.includes("Quận 1") &&
          (toggleAllBtn.textContent ?? "").includes("Thu gọn tất cả"),
        "Mở tất cả must expand Region -> Cluster -> Branch across all regions"
      );

      // Collapse all
      h.click(toggleAllBtn);
      assert(
        !(h.container.textContent ?? "").includes("Nguyễn Trãi") &&
          (toggleAllBtn.textContent ?? "").includes("Mở tất cả"),
        "Thu gọn tất cả must collapse all regions and clusters"
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-07",
  "MOUNTED_COMPONENT",
  "Partial-Cluster Scope Leaf-Only Safety: Manager assigned only 1 of 3 branches in CL-HN-01 displays 1 chi nhánh and renders ONLY that 1 authorized branch leaf",
  () => {
    const ntName =
      DEMO_BRANCHES.find((b) => b.id === "br-nt")?.name ?? "HMK Nguyễn Trãi";
    const partialScope: DataScopeContext = {
      scopeLevel: "CLUSTER",
      scopeSummaryLabel: "Một phần Cụm Hà Nội",
      regionIds: ["REG-NORTH"],
      clusterIds: ["CL-HN-01"],
      allowedBranchIds: ["br-nt"],
      allowedBranchNames: [ntName],
    };
    const h = mountElement(
      React.createElement(ManagementScopeTree, { dataScope: partialScope })
    );
    try {
      const clBtn = h.container.querySelector(
        "[data-testid='scope-cluster-toggle-CL-HN-01']"
      ) as HTMLButtonElement;
      assert(
        (clBtn.textContent ?? "").includes("1 chi nhánh") &&
          !(clBtn.textContent ?? "").includes("3 chi nhánh"),
        `Cluster header must count only effective authorized branch leaves (1 chi nhánh), got: ${clBtn.textContent}`
      );
      h.click(clBtn);
      const txt = h.container.textContent ?? "";
      assert(
        txt.includes("Nguyễn Trãi") &&
          !txt.includes("Cầu Giấy") &&
          !txt.includes("Hà Đông"),
        "Expanded partial cluster must never leak unauthorized sibling branches from the same cluster"
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-08",
  "PURE_ENGINE_UNIT",
  "Scope Deduplication Safety: Duplicate branch IDs across overlapping grants render and count each effective branch once",
  () => {
    const dupScope: DataScopeContext = {
      scopeLevel: "REGION",
      scopeSummaryLabel: "Miền Bắc trùng lặp",
      regionIds: ["REG-NORTH", "REG-NORTH"],
      clusterIds: ["CL-HN-01", "CL-HN-01"],
      allowedBranchIds: ["br-nt", "br-nt", "br-cg", "br-nt"],
      allowedBranchNames: [],
    };
    const tree = buildEffectiveScopeTree(dupScope);
    assert(
      tree.canonicalLeafCount === 2 &&
        tree.regions.length === 1 &&
        tree.regions[0].leafCount === 2 &&
        tree.regions[0].clusters.length === 1 &&
        tree.regions[0].clusters[0].branches.length === 2,
      `Duplicate branch IDs must deduplicate to 2 unique branches, got ${tree.canonicalLeafCount}`
    );
  }
);

verify(
  "UXP-09",
  "MOUNTED_COMPONENT",
  "Empty Scope & Role Switching Refresh: Opening Đổi vai trò kiểm thử on /manager/profile and switching personas updates identity & scope tree immediately, including clean empty scope state",
  () => {
    const h = mountElement(buildFullManagerAppTree("/manager/profile"));
    try {
      // Expand role picker accordion and switch to Regional Operations Manager (mgr-om-north)
      const pickerToggle = h.container.querySelector(
        "[data-testid='role-picker-toggle-btn']"
      ) as HTMLButtonElement;
      assert(pickerToggle, "Role picker toggle button must exist on /manager/profile");
      h.click(pickerToggle);

      const omBtn = h.container.querySelector(
        "[data-testid='persona-option-mgr-om-north']"
      ) as HTMLButtonElement;
      assert(omBtn, "mgr-om-north persona button must render when picker opens");
      h.click(omBtn);
      assert(
        Boolean(
          h.container.querySelector(
            "[data-testid='scope-region-toggle-REG-NORTH']"
          )
        ),
        "Switching to mgr-om-north must immediately render Region scope tree"
      );

      // Re-open role picker and switch to Cluster Supervisor (mgr-sup-hn) & Out-of-Scope CHT Quận 1 (mgr-out-of-scope)
      h.click(
        h.container.querySelector(
          "[data-testid='role-picker-toggle-btn']"
        ) as HTMLButtonElement
      );
      const supBtn = h.container.querySelector(
        "[data-testid='persona-option-mgr-sup-hn']"
      ) as HTMLButtonElement;
      assert(supBtn, "mgr-sup-hn persona button must render");
      h.click(supBtn);
      assert(
        Boolean(
          h.container.querySelector(
            "[data-testid='scope-cluster-toggle-CL-HN-01']"
          )
        ) && (h.container.textContent ?? "").includes("Trần Quốc Bảo"),
        "Switching to mgr-sup-hn must update identity and render Cluster scope tree"
      );

      h.click(
        h.container.querySelector(
          "[data-testid='role-picker-toggle-btn']"
        ) as HTMLButtonElement
      );
      const q1Btn = h.container.querySelector(
        "[data-testid='persona-option-mgr-out-of-scope']"
      ) as HTMLButtonElement;
      assert(q1Btn, "mgr-out-of-scope persona button must render");
      h.click(q1Btn);
      assert(
        (h.container.textContent ?? "").includes("Võ Thị Lan") &&
          (h.container.textContent ?? "").includes("Quận 1"),
        "Switching to mgr-out-of-scope must update identity and render Quận 1 branch scope"
      );
      assertZeroMaxDepthErrors(h.getConsoleErrors(), "UXP-09");
    } finally {
      h.cleanup();
    }

    // Verify clean Vietnamese empty-scope state when a manager account has 0 assigned branches
    const emptyScope: DataScopeContext = {
      scopeLevel: "NONE",
      scopeSummaryLabel: "Chưa được cấp phạm vi",
      allowedBranchIds: [],
      allowedBranchNames: [],
    };
    const hEmpty = mountElement(
      React.createElement(ManagementScopeTree, { dataScope: emptyScope })
    );
    try {
      assert(
        Boolean(
          hEmpty.container.querySelector("[data-testid='scope-empty-state']")
        ) &&
          (hEmpty.container.textContent ?? "").includes(
            "Chưa được cấp phạm vi quản lý"
          ),
        "Empty scope must render clean Vietnamese empty-scope state"
      );
    } finally {
      hEmpty.cleanup();
    }
  }
);

verify(
  "UXP-10",
  "REACT_SSR",
  "Leave Home Card Quick-Access Removal: Leave card on Manager Home shows pending counters without redundant 'Truy cập nhanh Đơn hủy nghỉ phép' footer",
  () => {
    const homeHtml = renderSsr("/manager");
    assert(
      homeHtml.includes("Đơn nghỉ chờ duyệt") &&
        homeHtml.includes("Đơn hủy phép chờ duyệt"),
      "Leave card on Manager Home must preserve Đơn nghỉ chờ duyệt & Đơn hủy phép chờ duyệt counters"
    );
    assert(
      !homeHtml.includes("Truy cập nhanh Đơn hủy nghỉ phép") &&
        !homeHtml.includes("Đơn hủy phép ("),
      "Redundant Truy cập nhanh Đơn hủy nghỉ phép footer must be removed from Manager Home Leave card"
    );
  }
);

// ============================================================================
// UXP-11..UXP-22: MOUNTED FILTER BOTTOM SHEET INTERACTION SUITE (FILTER-02)
// ============================================================================

verify(
  "UXP-11",
  "MOUNTED_COMPONENT",
  "Shift Swap Filter Mounted Interaction: Open sheet (omitted collapsibleSections), click Status chip, Swap type chip, Shift option, Requester option, Branch chip — selections stick on 1st click across parent rerenders",
  () => {
    const h = mountElement(
      buildFullManagerAppTree("/manager/approvals/shift-swaps")
    );
    try {
      const openFilterBtn = h.container.querySelector(
        "[data-testid='open-domain-filter-btn']"
      ) as HTMLButtonElement;
      assert(openFilterBtn, "Open filter button missing on ShiftSwapListScreen");
      h.click(openFilterBtn);

      const sheet = h.container.querySelector(
        "[data-testid='manager-approval-filter-sheet']"
      );
      assert(sheet, "Filter sheet must open on ShiftSwapListScreen");

      // 1. Click Status chip "Chờ quản lý duyệt"
      const statusChip = h.findButtonByText("Chờ quản lý duyệt", sheet);
      assert(
        statusChip.getAttribute("aria-pressed") === "false",
        "Initial chip must be unselected"
      );
      h.click(statusChip);
      assert(
        statusChip.getAttribute("aria-pressed") === "true" &&
          statusChip.className.includes("bg-[#558BAD]"),
        "Status chip must remain selected on first click with Brand Blue #558BAD"
      );

      // 2. Click Swap mode chip "Nhường ca"
      const modeChip = h.findButtonByText("Nhường ca", sheet);
      h.click(modeChip);
      assert(
        modeChip.getAttribute("aria-pressed") === "true" &&
          statusChip.getAttribute("aria-pressed") === "true",
        "Swap mode chip must remain selected while earlier status chip stays selected"
      );

      // 3. Click first Shift option in SEARCHABLE_MULTI_SELECT (id: sw-shift)
      const shiftOption = sheet.querySelector(
        "[data-testid^='filter-option-sw-shift-']"
      ) as HTMLButtonElement;
      assert(shiftOption, "Shift multi-select option must exist");
      h.click(shiftOption);
      assert(
        shiftOption.getAttribute("aria-pressed") === "true" &&
          shiftOption.className.includes("bg-[#F0F6FA]"),
        "Shift option must stick on first click with #F0F6FA selected row"
      );

      // 4. Click first Requester option in SEARCHABLE_MULTI_SELECT (id: sw-requester)
      const reqOption = sheet.querySelector(
        "[data-testid^='filter-option-sw-requester-']"
      ) as HTMLButtonElement;
      assert(reqOption, "Requester multi-select option must exist");
      h.click(reqOption);
      assert(
        reqOption.getAttribute("aria-pressed") === "true",
        "Requester option must stick on first click"
      );

      // 5. Click Branch chip (id: sw-branch)
      const branchChip = sheet.querySelector(
        "[data-testid^='filter-chip-sw-branch-']"
      ) as HTMLButtonElement;
      assert(branchChip, "Branch filter chip must exist");
      h.click(branchChip);
      assert(
        branchChip.getAttribute("aria-pressed") === "true",
        "Branch chip must stick on first click"
      );

      assertZeroMaxDepthErrors(h.getConsoleErrors(), "UXP-11");
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-12",
  "MOUNTED_COMPONENT",
  "SRC Filter Mounted Interaction: Open sheet (omitted collapsibleSections), select multiple statuses, search & select employee, type request code & reason — draft remains intact",
  () => {
    const h = mountElement(
      buildFullManagerAppTree("/manager/approvals/shift-cancellations")
    );
    try {
      h.click(
        h.container.querySelector(
          "[data-testid='open-domain-filter-btn']"
        ) as HTMLButtonElement
      );
      const sheet = h.container.querySelector(
        "[data-testid='manager-approval-filter-sheet']"
      )!;

      // Select 2 statuses (rapid multi-click)
      const stPending = sheet.querySelector(
        "[data-testid='filter-chip-src-status-PENDING']"
      ) as HTMLButtonElement;
      const stWithdrawn = sheet.querySelector(
        "[data-testid='filter-chip-src-status-WITHDRAWN']"
      ) as HTMLButtonElement;
      assert(stPending && stWithdrawn, "SRC status chips must render");
      h.click(stPending);
      h.click(stWithdrawn);
      assert(
        stPending.getAttribute("aria-pressed") === "true" &&
          stWithdrawn.getAttribute("aria-pressed") === "true",
        "Both SRC status chips must remain selected"
      );

      // Search employee (verify search input renders regardless of option count)
      const empSearch = sheet.querySelector(
        "[data-testid='filter-search-src-employee']"
      ) as HTMLInputElement;
      assert(
        empSearch,
        "Employee search input must be visible in SRC filter sheet"
      );
      const firstEmpBtn = sheet.querySelector(
        "[data-testid^='filter-option-src-employee-']"
      ) as HTMLButtonElement;
      assert(firstEmpBtn, "Employee option must exist");
      h.click(firstEmpBtn);
      assert(
        firstEmpBtn.getAttribute("aria-pressed") === "true",
        "Employee option must remain selected"
      );

      // Type request code and reason
      const codeInput = sheet.querySelector(
        "[data-testid='filter-text-src-code']"
      ) as HTMLInputElement;
      const reasonInput = sheet.querySelector(
        "[data-testid='filter-text-src-reason']"
      ) as HTMLInputElement;
      assert(codeInput && reasonInput, "SRC text filter inputs must render");
      h.setInputValue(codeInput, "SRC-2026");
      h.setInputValue(reasonInput, "lịch học");

      assert(
        codeInput.value === "SRC-2026" &&
          reasonInput.value === "lịch học" &&
          stPending.getAttribute("aria-pressed") === "true" &&
          firstEmpBtn.getAttribute("aria-pressed") === "true",
        "Typing text inputs must preserve all chip and employee selections"
      );
      assertZeroMaxDepthErrors(h.getConsoleErrors(), "UXP-12");
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-13",
  "MOUNTED_COMPONENT",
  "Leave Filter Mounted Interaction: Select Leave type, Status, Employee, expand collapsible 'Thông tin liên quan', enter related cancel code & status — accordion stays open and draft preserved",
  () => {
    const h = mountElement(buildFullManagerAppTree("/manager/approvals/leaves"));
    try {
      h.click(
        h.container.querySelector(
          "[data-testid='open-domain-filter-btn']"
        ) as HTMLButtonElement
      );
      const sheet = h.container.querySelector(
        "[data-testid='manager-approval-filter-sheet']"
      )!;

      const annualChip = sheet.querySelector(
        "[data-testid='filter-chip-lv-type-ANNUAL_LEAVE']"
      ) as HTMLButtonElement;
      const pendingChip = sheet.querySelector(
        "[data-testid='filter-chip-lv-status-PENDING']"
      ) as HTMLButtonElement;
      assert(annualChip && pendingChip, "Leave type & status chips must render");
      h.click(annualChip);
      h.click(pendingChip);

      const empOpt = sheet.querySelector(
        "[data-testid^='filter-option-lv-employee-']"
      ) as HTMLButtonElement;
      assert(empOpt, "Leave employee option must exist");
      h.click(empOpt);

      // Expand collapsible section "Thông tin liên quan" (id: lv-related-cancel)
      const secToggle = sheet.querySelector(
        "[data-testid='filter-section-toggle-lv-related-cancel']"
      ) as HTMLButtonElement;
      assert(
        secToggle && secToggle.getAttribute("aria-expanded") === "false",
        "Thông tin liên quan section must start default-collapsed"
      );
      h.click(secToggle);
      assert(
        secToggle.getAttribute("aria-expanded") === "true",
        "Thông tin liên quan section must stay expanded after click"
      );

      const relCodeInput = sheet.querySelector(
        "[data-testid='filter-text-lv-rel-cancel-code']"
      ) as HTMLInputElement;
      assert(
        relCodeInput,
        "Related cancel code input must appear when expanded"
      );
      h.setInputValue(relCodeInput, "LVC-2026");

      const relStatusChip = sheet.querySelector(
        "[data-testid^='filter-chip-lv-rel-cancel-status-']"
      ) as HTMLButtonElement;
      assert(
        relStatusChip,
        "Related cancel status chip must appear when expanded"
      );
      h.click(relStatusChip);

      assert(
        secToggle.getAttribute("aria-expanded") === "true" &&
          annualChip.getAttribute("aria-pressed") === "true" &&
          pendingChip.getAttribute("aria-pressed") === "true" &&
          empOpt.getAttribute("aria-pressed") === "true" &&
          relCodeInput.value === "LVC-2026" &&
          relStatusChip.getAttribute("aria-pressed") === "true",
        "All primary + collapsible selections must persist without collapsing section"
      );
      assertZeroMaxDepthErrors(h.getConsoleErrors(), "UXP-13");
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-14",
  "MOUNTED_COMPONENT",
  "Leave Cancellation Filter Mounted Interaction: Select cancel status, expand 'Thông tin đơn nghỉ phép gốc', select original leave type & status — selections stick",
  () => {
    const h = mountElement(
      buildFullManagerAppTree("/manager/approvals/leave-cancellations")
    );
    try {
      h.click(
        h.container.querySelector(
          "[data-testid='open-domain-filter-btn']"
        ) as HTMLButtonElement
      );
      const sheet = h.container.querySelector(
        "[data-testid='manager-approval-filter-sheet']"
      )!;

      const cancelPending = sheet.querySelector(
        "[data-testid='filter-chip-lvc-status-PENDING']"
      ) as HTMLButtonElement;
      assert(cancelPending, "Cancel PENDING chip must exist");
      h.click(cancelPending);

      const origToggle = sheet.querySelector(
        "[data-testid='filter-section-toggle-lvc-target-leave']"
      ) as HTMLButtonElement;
      assert(origToggle, "Thông tin đơn nghỉ phép gốc toggle must exist");
      h.click(origToggle);
      assert(
        origToggle.getAttribute("aria-expanded") === "true",
        "Thông tin đơn nghỉ phép gốc must remain open"
      );

      const origTypeChip = sheet.querySelector(
        "[data-testid='filter-chip-lvc-target-type-ANNUAL_LEAVE']"
      ) as HTMLButtonElement;
      const origStatusChip = sheet.querySelector(
        "[data-testid='filter-chip-lvc-target-status-APPROVED']"
      ) as HTMLButtonElement;
      assert(origTypeChip && origStatusChip, "Original leave chips must render");
      h.click(origTypeChip);
      h.click(origStatusChip);

      assert(
        cancelPending.getAttribute("aria-pressed") === "true" &&
          origTypeChip.getAttribute("aria-pressed") === "true" &&
          origStatusChip.getAttribute("aria-pressed") === "true" &&
          origToggle.getAttribute("aria-expanded") === "true",
        "Leave Cancellation primary + original leave draft selections must stick"
      );
      assertZeroMaxDepthErrors(h.getConsoleErrors(), "UXP-14");
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-15",
  "MOUNTED_COMPONENT",
  "Parent Rerender Resilience: Forcing repeated parent rerenders with newly allocated primaryFields array & omitted collapsibleSections while sheet is open NEVER overwrites user's draft",
  () => {
    interface MiniFilter {
      statuses: string[];
    }
    const ParentRerenderHost: React.FC = () => {
      const [tick, setTick] = useState(0);
      const [applied] = useState<MiniFilter>({ statuses: [] });
      const primaryFields: FilterFieldConfig<MiniFilter>[] = [
        {
          kind: "MULTI_CHIP",
          id: "st",
          label: `Trạng thái (nhịp ${tick})`,
          options: [
            { value: "PENDING", label: "Chờ duyệt" },
            { value: "APPROVED", label: "Đã duyệt" },
          ],
          getValues: (f) => f.statuses,
          setValues: (f, statuses) => ({ ...f, statuses }),
        },
      ];
      return React.createElement(
        "div",
        null,
        React.createElement(
          "button",
          {
            type: "button",
            "data-testid": "force-parent-rerender",
            onClick: () => setTick((t) => t + 1),
          },
          `Rerender ${tick}`
        ),
        React.createElement(ManagerApprovalFilterSheet<MiniFilter>, {
          open: true,
          title: "Bộ lọc thử độ bền",
          appliedFilter: { ...applied },
          defaultFilter: { statuses: [] },
          countActiveFilters: (f) => (f.statuses.length > 0 ? 1 : 0),
          previewMatchCount: (f) => (f.statuses.includes("PENDING") ? 3 : 10),
          primaryFields,
          onApply: () => {},
          onClose: () => {},
        })
      );
    };

    const h = mountElement(React.createElement(ParentRerenderHost));
    try {
      const chip = h.findButtonByText("Chờ duyệt");
      h.click(chip);
      assert(chip.getAttribute("aria-pressed") === "true", "Chip selected");

      const forceBtn = h.container.querySelector(
        "[data-testid='force-parent-rerender']"
      ) as HTMLButtonElement;
      h.click(forceBtn);
      h.click(forceBtn);
      h.click(forceBtn);

      const chipAfter = h.findButtonByText("Chờ duyệt");
      const applyBtn = h.container.querySelector(
        "[data-testid='filter-sheet-apply-btn']"
      )!;
      assert(
        chipAfter.getAttribute("aria-pressed") === "true" &&
          (applyBtn.textContent ?? "").includes("3 yêu cầu"),
        "3 forced parent rerenders with fresh prop references must NOT wipe draft selection"
      );
      assertZeroMaxDepthErrors(h.getConsoleErrors(), "UXP-15");
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-16",
  "MOUNTED_COMPONENT",
  "Draft Preview Count Without Premature Apply: Changing draft options updates 'Áp dụng (N yêu cầu)' live while underlying list cards remain unchanged until Áp dụng",
  () => {
    const h = mountElement(
      buildFullManagerAppTree("/manager/approvals/shift-swaps")
    );
    try {
      const getSummaryText = () =>
        (h.container.textContent ?? "").match(
          /Hiển thị\s+\d+\/\d+\s+yêu cầu đổi ca/
        )?.[0] ?? "";
      const beforeSummary = getSummaryText();
      assert(beforeSummary.length > 0, "Initial list summary must be present");

      h.click(
        h.container.querySelector(
          "[data-testid='open-domain-filter-btn']"
        ) as HTMLButtonElement
      );
      const sheet = h.container.querySelector(
        "[data-testid='manager-approval-filter-sheet']"
      )!;
      const applyBtn = sheet.querySelector(
        "[data-testid='filter-sheet-apply-btn']"
      ) as HTMLButtonElement;
      const initialPreviewLabel = applyBtn.textContent ?? "";

      h.click(h.findButtonByText("Đã từ chối", sheet));
      const updatedPreviewLabel = applyBtn.textContent ?? "";

      assert(
        updatedPreviewLabel !== initialPreviewLabel,
        `Live preview count on Apply CTA must update (${initialPreviewLabel} -> ${updatedPreviewLabel})`
      );
      assert(
        getSummaryText() === beforeSummary,
        `Underlying list must NOT change before clicking Áp dụng (was '${beforeSummary}', got '${getSummaryText()}')`
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-17",
  "MOUNTED_COMPONENT",
  "Dismiss Without Apply: Modifying draft in sheet and dismissing via X discards draft and preserves applied list; reopening shows previous applied state",
  () => {
    const h = mountElement(
      buildFullManagerAppTree("/manager/approvals/shift-swaps")
    );
    try {
      h.click(
        h.container.querySelector(
          "[data-testid='open-domain-filter-btn']"
        ) as HTMLButtonElement
      );
      let sheet = h.container.querySelector(
        "[data-testid='manager-approval-filter-sheet']"
      )!;
      h.click(h.findButtonByText("Đã từ chối", sheet));

      h.click(
        sheet.querySelector(
          "[data-testid='filter-sheet-close-btn']"
        ) as HTMLButtonElement
      );
      assert(
        !h.container.querySelector(
          "[data-testid='manager-approval-filter-sheet']"
        ),
        "Filter sheet must close on X click"
      );
      const filterBtn = h.container.querySelector(
        "[data-testid='open-domain-filter-btn']"
      )!;
      assert(
        !(filterBtn.textContent ?? "").includes("Lọc ("),
        "Dismissing without Apply must leave 0 active filters"
      );

      h.click(filterBtn);
      sheet = h.container.querySelector(
        "[data-testid='manager-approval-filter-sheet']"
      )!;
      assert(
        h.findButtonByText("Đã từ chối", sheet).getAttribute("aria-pressed") ===
          "false",
        "Reopened sheet after dismiss must restore clean applied state"
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-18",
  "MOUNTED_COMPONENT",
  "Reset Inside Sheet: With active applied filters + quick search, 'Đặt lại' clears draft inside sheet only until 'Áp dụng' is clicked, while preserving quick search",
  () => {
    const h = mountElement(
      buildFullManagerAppTree("/manager/approvals/shift-cancellations")
    );
    try {
      const quickSearch = h.container.querySelector(
        "input[type='text']"
      ) as HTMLInputElement;
      h.setInputValue(quickSearch, "SRC");

      const openBtn = h.container.querySelector(
        "[data-testid='open-domain-filter-btn']"
      ) as HTMLButtonElement;
      h.click(openBtn);
      let sheet = h.container.querySelector(
        "[data-testid='manager-approval-filter-sheet']"
      )!;
      h.click(
        sheet.querySelector(
          "[data-testid='filter-chip-src-status-PENDING']"
        ) as HTMLButtonElement
      );
      h.click(
        sheet.querySelector(
          "[data-testid='filter-sheet-apply-btn']"
        ) as HTMLButtonElement
      );
      assert(
        (openBtn.textContent ?? "").includes("Lọc (1)"),
        "Applied filter badge must show Lọc (1)"
      );

      h.click(openBtn);
      sheet = h.container.querySelector(
        "[data-testid='manager-approval-filter-sheet']"
      )!;
      h.click(
        sheet.querySelector(
          "[data-testid='filter-sheet-reset-btn']"
        ) as HTMLButtonElement
      );
      assert(
        (
          sheet.querySelector(
            "[data-testid='filter-chip-src-status-PENDING']"
          ) as HTMLButtonElement
        ).getAttribute("aria-pressed") === "false",
        "Đặt lại must clear draft selection inside sheet"
      );
      assert(
        (openBtn.textContent ?? "").includes("Lọc (1)"),
        "Đặt lại must NOT overwrite applied list before Áp dụng is clicked"
      );

      h.click(
        sheet.querySelector(
          "[data-testid='filter-sheet-apply-btn']"
        ) as HTMLButtonElement
      );
      assert(
        !(openBtn.textContent ?? "").includes("Lọc (1)") &&
          quickSearch.value === "SRC",
        "Áp dụng after Đặt lại must clear applied filter while keeping quick search intact"
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-19",
  "MOUNTED_COMPONENT",
  "Apply & Reopen Persistence: Selecting multiple filters and clicking Áp dụng updates list, Lọc (n) badge, removable chips, and persists when reopened",
  () => {
    const h = mountElement(buildFullManagerAppTree("/manager/approvals/leaves"));
    try {
      const openBtn = h.container.querySelector(
        "[data-testid='open-domain-filter-btn']"
      ) as HTMLButtonElement;
      h.click(openBtn);
      let sheet = h.container.querySelector(
        "[data-testid='manager-approval-filter-sheet']"
      )!;

      h.click(
        sheet.querySelector(
          "[data-testid='filter-chip-lv-type-ANNUAL_LEAVE']"
        ) as HTMLButtonElement
      );
      h.click(
        sheet.querySelector(
          "[data-testid='filter-chip-lv-status-PENDING']"
        ) as HTMLButtonElement
      );
      h.click(
        sheet.querySelector(
          "[data-testid='filter-sheet-apply-btn']"
        ) as HTMLButtonElement
      );

      assert(
        (openBtn.textContent ?? "").includes("Lọc (2)") &&
          openBtn.className.includes("bg-[#558BAD]"),
        "Active filter button must show Lọc (2) in Brand Blue #558BAD"
      );

      h.click(openBtn);
      sheet = h.container.querySelector(
        "[data-testid='manager-approval-filter-sheet']"
      )!;
      assert(
        (
          sheet.querySelector(
            "[data-testid='filter-chip-lv-type-ANNUAL_LEAVE']"
          ) as HTMLButtonElement
        ).getAttribute("aria-pressed") === "true" &&
          (
            sheet.querySelector(
              "[data-testid='filter-chip-lv-status-PENDING']"
            ) as HTMLButtonElement
          ).getAttribute("aria-pressed") === "true",
        "Reopened filter sheet must reflect all currently applied selections"
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-20",
  "MOUNTED_COMPONENT",
  "Invalid Date Range Guard: Setting From Date > To Date displays inline Vietnamese validation error and disables Áp dụng",
  () => {
    const h = mountElement(buildFullManagerAppTree("/manager/approvals/leaves"));
    try {
      h.click(
        h.container.querySelector(
          "[data-testid='open-domain-filter-btn']"
        ) as HTMLButtonElement
      );
      const sheet = h.container.querySelector(
        "[data-testid='manager-approval-filter-sheet']"
      )!;
      const fromInput = sheet.querySelector(
        "[data-testid='filter-date-from-lv-workdate']"
      ) as HTMLInputElement;
      const toInput = sheet.querySelector(
        "[data-testid='filter-date-to-lv-workdate']"
      ) as HTMLInputElement;
      assert(fromInput && toInput, "Date range inputs must render");

      h.setInputValue(fromInput, "2026-12-25");
      h.setInputValue(toInput, "2026-12-10");

      const applyBtn = sheet.querySelector(
        "[data-testid='filter-sheet-apply-btn']"
      ) as HTMLButtonElement;
      assert(
        (sheet.textContent ?? "").includes(
          "Ngày bắt đầu không được lớn hơn ngày kết thúc"
        ) && applyBtn.disabled === true,
        "Invalid date range must show inline Vietnamese error and disable Áp dụng"
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-21",
  "MOUNTED_COMPONENT",
  "Leave vs Leave Cancellation Filter Isolation: Applying filters on Leave list does NOT affect Leave Cancellation list when switching sub-tabs",
  () => {
    const h = mountElement(buildFullManagerAppTree("/manager/approvals/leaves"));
    try {
      const openBtn = h.container.querySelector(
        "[data-testid='open-domain-filter-btn']"
      ) as HTMLButtonElement;
      h.click(openBtn);
      const sheet = h.container.querySelector(
        "[data-testid='manager-approval-filter-sheet']"
      )!;
      h.click(
        sheet.querySelector(
          "[data-testid='filter-chip-lv-type-UNPAID']"
        ) as HTMLButtonElement
      );
      h.click(
        sheet.querySelector(
          "[data-testid='filter-sheet-apply-btn']"
        ) as HTMLButtonElement
      );
      assert(
        (openBtn.textContent ?? "").includes("Lọc (1)"),
        "Leave tab must have Lọc (1)"
      );

      h.click(h.findButtonByText("Đơn hủy nghỉ phép ("));
      assert(
        getTestPathname() === "/manager/approvals/leave-cancellations",
        "Must switch to /manager/approvals/leave-cancellations"
      );
      const lvcFilterBtn = h.container.querySelector(
        "[data-testid='open-domain-filter-btn']"
      ) as HTMLButtonElement;
      assert(
        !(lvcFilterBtn.textContent ?? "").includes("Lọc (1)"),
        "Leave Cancellation filter state must remain completely isolated (0 active filters)"
      );
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-22",
  "MOUNTED_COMPONENT",
  "Role / Scope Switch Filter Safety: Switching active manager persona clears applied & open-draft branch/employee filter selections from previous scope",
  () => {
    const h = mountElement(
      buildFullManagerAppTree("/manager/approvals/shift-swaps")
    );
    try {
      const openBtn = h.container.querySelector(
        "[data-testid='open-domain-filter-btn']"
      ) as HTMLButtonElement;
      h.click(openBtn);
      let sheet = h.container.querySelector(
        "[data-testid='manager-approval-filter-sheet']"
      )!;

      const ntChip = sheet.querySelector(
        "[data-testid='filter-chip-sw-branch-br-nt']"
      ) as HTMLButtonElement;
      assert(ntChip, "br-nt branch chip must exist for mgr-cht-nt");
      h.click(ntChip);
      h.click(
        sheet.querySelector(
          "[data-testid='filter-sheet-apply-btn']"
        ) as HTMLButtonElement
      );
      assert(
        (openBtn.textContent ?? "").includes("Lọc (1)"),
        "br-nt filter applied"
      );

      // Reopen sheet, select another chip in draft, then switch persona mid-session to mgr-out-of-scope (Quận 7)
      h.click(openBtn);
      sheet = h.container.querySelector(
        "[data-testid='manager-approval-filter-sheet']"
      )!;
      h.click(h.findButtonByText("Chờ quản lý duyệt", sheet));

      act(() => {
        testSetPersonaFn!("mgr-out-of-scope");
      });

      const resetFilterBtn = h.container.querySelector(
        "[data-testid='open-domain-filter-btn']"
      )!;
      const refreshedSheet = h.container.querySelector(
        "[data-testid='manager-approval-filter-sheet']"
      )!;
      assert(
        !(resetFilterBtn.textContent ?? "").includes("Lọc (1)") &&
          !refreshedSheet.querySelector(
            "[data-testid='filter-chip-sw-branch-br-nt']"
          ) &&
          h
            .findButtonByText("Chờ quản lý duyệt", refreshedSheet)
            .getAttribute("aria-pressed") === "false",
        "Persona/scope switch must purge both applied and open-draft selections from previous scope"
      );
    } finally {
      h.cleanup();
    }
  }
);

// ============================================================================
// UXP-23..UXP-30: DESIGN LANGUAGE, STICKY HEADER, COLLAPSED AUDIT, READABILITY & 104 REGRESSION
// ============================================================================

verify(
  "UXP-23",
  "SOURCE_INSPECTION",
  "Brand Blue Consistency (#558BAD / #446E8A / #F0F6FA): Unified across Filter Sheet tags, checkboxes, Apply CTA, active Lọc (n), and Schedule & Leave active sub-tabs (zero dark teal/slate-900 drift)",
  () => {
    const filterSrc = fs.readFileSync(
      path.resolve("src/components/manager/ManagerApprovalFilterSheet.tsx"),
      "utf8"
    );
    const schedSrc = fs.readFileSync(
      path.resolve("src/screens/manager/ScheduleApprovalWorkspaceScreen.tsx"),
      "utf8"
    );
    const leaveListSrc = fs.readFileSync(
      path.resolve("src/screens/manager/LeaveApprovalListScreen.tsx"),
      "utf8"
    );

    assert(
      filterSrc.includes("bg-[#558BAD]") &&
        filterSrc.includes("hover:bg-[#446E8A]") &&
        filterSrc.includes("bg-[#F0F6FA]") &&
        !filterSrc.includes("bg-teal-700") &&
        !filterSrc.includes("bg-slate-900"),
      "ManagerApprovalFilterSheet must use Brand Blue (#558BAD/#446E8A/#F0F6FA) without dark teal-700 or slate-900 buttons"
    );
    assert(
      schedSrc.includes("bg-[#558BAD]") &&
        !schedSrc.includes("bg-white text-slate-900 shadow-xs"),
      "ScheduleSubModuleSwitcher active sub-tab must use Brand Blue #558BAD"
    );
    assert(
      leaveListSrc.includes("bg-[#558BAD]") &&
        !leaveListSrc.includes("bg-white text-slate-900 shadow-xs"),
      "LeaveApprovalListScreen active sub-tab must use Brand Blue #558BAD"
    );
  }
);

verify(
  "UXP-24",
  "MOUNTED_COMPONENT",
  "Detail Header Sticky Request Code: All 4 authorized detail screens render requestCode in sticky top header, while 403 DomainAccessBlockedView omits unauthorized requestCode",
  () => {
    const detailChecks: Array<[string, string]> = [
      ["/manager/approvals/shift-swaps/SW-REQ-001", "SW-2026-001"],
      ["/manager/approvals/shift-cancellations/SRC-REQ-001", "SRC-2026-001"],
      ["/manager/approvals/leaves/LV-REQ-001", "LV-2026-001"],
      ["/manager/approvals/leave-cancellations/LVC-REQ-001", "LVC-2026-001"],
    ];

    for (const [route, expectedCode] of detailChecks) {
      const h = mountElement(buildFullManagerAppTree(route));
      try {
        const stickyHeader = h.container.querySelector(".sticky.top-0");
        const codeEl = stickyHeader?.querySelector(
          "[data-testid='sticky-header-request-code']"
        );
        assert(
          codeEl && (codeEl.textContent ?? "").trim() === expectedCode,
          `Route ${route} sticky header must display requestCode ${expectedCode}`
        );
      } finally {
        h.cleanup();
      }
    }

    // Out-of-scope 403 detail check (LV-REQ-020 belongs to Hà Đông br-hd, unauthorized for mgr-cht-nt)
    const h403 = mountElement(
      buildFullManagerAppTree("/manager/approvals/leaves/LV-REQ-020")
    );
    try {
      assert(
        !h403.container.querySelector(
          "[data-testid='sticky-header-request-code']"
        ) &&
          (h403.container.textContent ?? "").includes(
            "Không thể truy cập hoặc ngoài phạm vi phân quyền"
          ),
        "403 DomainAccessBlockedView must NOT leak unauthorized requestCode in sticky header"
      );
    } finally {
      h403.cleanup();
    }
  }
);

verify(
  "UXP-25",
  "MOUNTED_COMPONENT",
  "Default-Collapsed Processing History: DomainAuditTimelineCard is default-collapsed on all 4 detail screens, expands on click to show full chronological events, and resets to collapsed on request navigation",
  () => {
    const h = mountElement(
      buildFullManagerAppTree("/manager/approvals/shift-swaps/SW-REQ-001")
    );
    try {
      const toggle = h.container.querySelector(
        "[data-testid='domain-audit-timeline-toggle']"
      ) as HTMLButtonElement;
      assert(toggle, "DomainAuditTimelineCard toggle button must render");
      assert(
        toggle.getAttribute("aria-expanded") === "false" &&
          !h.container.querySelector(
            "[data-testid='domain-audit-timeline-events']"
          ) &&
          (toggle.textContent ?? "").includes("Lịch sử xử lý") &&
          (toggle.textContent ?? "").includes("sự kiện") &&
          (toggle.textContent ?? "").includes("Cập nhật gần nhất:"),
        "Audit history must be default-collapsed with event count and latest timestamp summary"
      );

      h.click(toggle);
      assert(
        toggle.getAttribute("aria-expanded") === "true" &&
          Boolean(
            h.container.querySelector(
              "[data-testid='domain-audit-timeline-events']"
            )
          ),
        "Clicking Lịch sử xử lý must expand full chronological audit events"
      );

      act(() => {
        testNavigateFn!("/manager/approvals/shift-swaps/SW-REQ-002");
      });
      const toggleNext = h.container.querySelector(
        "[data-testid='domain-audit-timeline-toggle']"
      ) as HTMLButtonElement;
      assert(
        toggleNext.getAttribute("aria-expanded") === "false" &&
          !h.container.querySelector(
            "[data-testid='domain-audit-timeline-events']"
          ),
        "Navigating to another detail request must reset Lịch sử xử lý to default-collapsed"
      );

      for (const url of [
        "/manager/approvals/shift-cancellations/SRC-REQ-001",
        "/manager/approvals/leaves/LV-REQ-001",
        "/manager/approvals/leave-cancellations/LVC-REQ-001",
      ]) {
        const ssr = renderSsr(url);
        assert(
          ssr.includes('data-testid="domain-audit-timeline-toggle"') &&
            !ssr.includes('data-testid="domain-audit-timeline-events"'),
          `SSR of ${url} must render DomainAuditTimelineCard default-collapsed`
        );
      }
    } finally {
      h.cleanup();
    }
  }
);

verify(
  "UXP-26",
  "REACT_SSR",
  "Top Blue Information Card & Semantic Color Discipline: Neutral/eligible top guidance uses Brand Blue (#F0F6FA / #558BAD) while true blockers use Rose and genuine warnings use Amber",
  () => {
    const sw01 = renderSsr("/manager/approvals/shift-swaps/SW-REQ-001");
    const sw09 = renderSsr("/manager/approvals/shift-swaps/SW-REQ-009");
    const src01 = renderSsr(
      "/manager/approvals/shift-cancellations/SRC-REQ-001"
    );
    const lvc01 = renderSsr(
      "/manager/approvals/leave-cancellations/LVC-REQ-001"
    );

    assert(
      sw01.includes("bg-[#F0F6FA]") && sw01.includes("bg-amber-50/90"),
      "SW-01 must use Brand Blue #F0F6FA for eligible info surface and Amber for non-blocking labor budget note"
    );
    assert(
      sw09.includes("bg-rose-50/85"),
      "Blocked SW-09 must preserve semantic Rose blocker surface"
    );
    assert(
      src01.includes("bg-[#F0F6FA]") && src01.includes("border-[#558BAD]/35"),
      "SRC-01 top helper card must use Brand Blue #F0F6FA / #558BAD"
    );
    assert(
      lvc01.includes("Lưu ý khi hủy nghỉ phép") &&
        lvc01.includes("bg-[#F0F6FA]") &&
        !lvc01.includes("bg-amber-50/90 px-3.5 py-3"),
      "LVC-01 top No-Auto-Restore guidance must use Brand Blue information card instead of alarmist amber banner"
    );
  }
);

verify(
  "UXP-27",
  "REACT_SSR",
  "No Duplicate Shift Time / No Conflicting Time Range / No Duplicate Warning: Clean shift time on lists & details, explicit template-vs-schedule distinction on LVC-2026-003, single min-staffing warning on Leave detail, single concise No-Auto-Restore sentence",
  () => {
    for (const url of [
      "/manager/approvals/shift-swaps",
      "/manager/approvals/shift-swaps/SW-REQ-001",
      "/manager/approvals/shift-cancellations",
      "/manager/approvals/shift-cancellations/SRC-REQ-001",
      "/manager/approvals/leaves",
      "/manager/approvals/leaves/LV-REQ-001",
    ]) {
      const html = renderSsr(url);
      assert(
        !html.includes("(08:00 - 16:00) · 08:00") &&
          !html.includes("(08:00 - 16:00) (08:00"),
        `Duplicate shift time range still present on ${url}`
      );
    }

    const lvcListHtml = renderSsr("/manager/approvals/leave-cancellations");
    const lvc03Html = renderSsr(
      "/manager/approvals/leave-cancellations/LVC-REQ-003"
    );
    assert(
      lvcListHtml.includes("Tên ca mẫu:") &&
        lvcListHtml.includes("Khung giờ làm việc: 14:30–22:30") &&
        lvc03Html.includes("Tên ca mẫu") &&
        lvc03Html.includes("Khung giờ làm việc") &&
        lvc03Html.includes("14:30–22:30"),
      "LVC-2026-003 must explicitly separate Tên ca mẫu from Khung giờ làm việc (14:30–22:30)"
    );

    for (const lvId of ["LV-REQ-001", "LV-REQ-002", "LV-REQ-003", "LV-REQ-013"]) {
      const lvHtml = renderSsr(`/manager/approvals/leaves/${lvId}`);
      const count = lvHtml.split("Lưu ý định biên tối thiểu").length - 1;
      assert(
        count <= 1,
        `${lvId} must render Lưu ý định biên tối thiểu at most once, found ${count}`
      );
    }

    const lvc01Html = renderSsr(
      "/manager/approvals/leave-cancellations/LVC-REQ-001"
    );
    assert(
      MANDATORY_NO_AUTO_RESTORE_COPY_VI ===
        "Duyệt hủy nghỉ phép không tự động xếp lại ca làm việc." &&
        lvc01Html.split(MANDATORY_NO_AUTO_RESTORE_COPY_VI).length - 1 === 1 &&
        !lvc01Html.includes("Không tự động khôi phục lịch ca"),
      "LeaveCancelDetailScreen must render single non-repetitive No-Auto-Restore sentence"
    );
  }
);

verify(
  "UXP-28",
  "REACT_SSR",
  "Directional Accuracy: Shift Swap transfer flow, SRC quota occupancy bar, Leave conversion/daily-cap/balance/roster impact, and Leave Cancellation Before->After refund render clear directional cues",
  () => {
    const sw01 = renderSsr("/manager/approvals/shift-swaps/SW-REQ-001");
    const src01 = renderSsr(
      "/manager/approvals/shift-cancellations/SRC-REQ-001"
    );
    const lv01 = renderSsr("/manager/approvals/leaves/LV-REQ-001");
    const lv11 = renderSsr("/manager/approvals/leaves/LV-REQ-011");
    const lvc01 = renderSsr(
      "/manager/approvals/leave-cancellations/LVC-REQ-001"
    );
    const lvc03 = renderSsr(
      "/manager/approvals/leave-cancellations/LVC-REQ-003"
    );

    assert(
      sw01.includes("Chuyển giao dự kiến") &&
        sw01.includes("Đã xác nhận nhận ca"),
      "SW-01 must render directional transfer connector and confirmed peer state"
    );
    assert(
      src01.includes('role="progressbar"'),
      "SRC-01 must render compact quota occupancy progress bar"
    );
    assert(
      lv01.includes("Quy đổi theo cấu hình ca") &&
        lv01.includes("không trừ trùng hai lần") &&
        lv01.includes("Còn khả dụng") &&
        lv01.includes("Sau khi duyệt đơn nghỉ phép"),
      "LV-01 must render directional shift conversion, non-double-deduction helper, prominent Còn khả dụng, and directional roster removal"
    );
    assert(
      lv11.includes("Không trừ thêm phép năm (0.0 ngày)"),
      "LV-11 must clearly state Không trừ thêm phép năm (0.0 ngày)"
    );
    assert(
      lvc01.includes("Trước khi hủy") &&
        lvc01.includes("Sau khi hủy") &&
        lvc01.includes("Số phép dự kiến hoàn"),
      "LVC-01 must render directional Trước khi hủy -> Sau khi hủy refund block"
    );
    assert(
      lvc03.includes("Không phát sinh hoàn phép năm (0.0 ngày)"),
      "LVC-03 must clearly explain Không phát sinh hoàn phép năm (0.0 ngày)"
    );
  }
);

verify(
  "UXP-29",
  "MOUNTED_COMPONENT",
  "JSDOM Multi-Width DOM Mount (320px/360px/390px/430px) & Single-Level Card Hierarchy Check (QC-08 Fixed): Mounts Personal, 4 Detail & Dedicated QC screens at every width with zero nested 4-sided bordered cards (BROWSER_E2E=NOT_RUN)",
  () => {
    const routesToInspect = [
      "/manager/profile",
      "/manager/approvals/shift-swaps/SW-REQ-001",
      "/manager/approvals/shift-cancellations/SRC-REQ-001",
      "/manager/approvals/leaves/LV-REQ-001",
      "/manager/approvals/leave-cancellations/LVC-REQ-001",
      "/manager/qc",
      "/manager/qc/shift-swaps",
      "/manager/qc/leaves",
      "/manager/qc/governance",
    ];

    const hasFourSidedCardBorder = (el: Element): boolean => {
      if (
        el.tagName === "BUTTON" ||
        el.tagName === "INPUT" ||
        el.tagName === "TEXTAREA" ||
        el.tagName === "SELECT"
      ) {
        return false;
      }
      const cls = el.getAttribute("class") ?? "";
      const tokens = cls.split(/\s+/);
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

      for (const route of routesToInspect) {
        const h = mountElement(buildFullManagerAppTree(route));
        try {
          assert(
            dom.window.innerWidth === widthPx,
            `Expected innerWidth=${widthPx} while inspecting ${route}, got ${dom.window.innerWidth}`
          );
          const mainSections = Array.from(
            h.container.querySelectorAll("section")
          );
          for (const sec of mainSections) {
            if (!hasFourSidedCardBorder(sec)) continue;
            const nestedCards = Array.from(
              sec.querySelectorAll("div, section")
            ).filter((child) => hasFourSidedCardBorder(child));
            assert(
              nestedCards.length === 0,
              `Route ${route} at ${widthPx}px contains nested card-inside-card box (>1 bordered card level): ${nestedCards[0]?.getAttribute("class")}`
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
  "UXP-30",
  "ADAPTER_INTEGRATION",
  "Full 104 Baseline + 12 New FRS Canonical Scenarios & Negative Business Rule Regression Preservation: 116 total scenarios intact, all R1.2.1 NEG-A..NEG-M pass, and Attendance SC-01..SC-30 screens untouched",
  () => {
    const store = new MultiDomainOperationalStore();
    const manifests = buildCanonicalScenarioManifests(store);
    const baselineCount = manifests.filter(
      (m) => m.isBaselineR12Scenario
    ).length;
    assert(
      manifests.length === 116 && baselineCount === 104,
      `Canonical QC manifest count must preserve 104 baseline within 116 total, got total=${manifests.length}, baseline=${baselineCount}`
    );

    const r121Report = runSupplementalR121InAppVerification();
    assert(
      r121Report.failedCount === 0 && r121Report.negativeRegressionCount === 13,
      `All R1.2.1 checks & 13 negative business regressions must pass (failed=${r121Report.failedCount})`
    );

    const attDetailSrc = fs.readFileSync(
      path.resolve("src/screens/manager/ManagerTicketDetail.tsx"),
      "utf8"
    );
    assert(
      !attDetailSrc.includes("DomainAuditTimelineCard"),
      "Attendance ManagerTicketDetail.tsx (SC-01..SC-30) must remain untouched by R1.2 DomainAuditTimelineCard"
    );
  }
);

const byClass = records.reduce<Record<EvidenceClass, number>>(
  (acc, r) => {
    acc[r.evidenceClass] = (acc[r.evidenceClass] ?? 0) + 1;
    return acc;
  },
  {
    SOURCE_INSPECTION: 0,
    PURE_ENGINE_UNIT: 0,
    ADAPTER_INTEGRATION: 0,
    REACT_SSR: 0,
    MOUNTED_COMPONENT: 0,
  }
);

console.log("\n=== R1.2.2 UX POLISH & MOUNTED INTERACTION SUMMARY ===");
console.log(`Total checks executed : ${records.length}`);
console.log(`Passed                : ${passed}`);
console.log(`Failed                : ${failed}`);
console.log(
  `Evidence breakdown    : SOURCE_INSPECTION=${byClass.SOURCE_INSPECTION}, PURE_ENGINE_UNIT=${byClass.PURE_ENGINE_UNIT}, ADAPTER_INTEGRATION=${byClass.ADAPTER_INTEGRATION}, REACT_SSR=${byClass.REACT_SSR}, MOUNTED_COMPONENT=${byClass.MOUNTED_COMPONENT}, BROWSER_E2E=NOT_RUN`
);

if (failed > 0) {
  process.exit(1);
}
