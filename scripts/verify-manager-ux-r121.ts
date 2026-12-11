/**
 * HMK HRM Mobile — Manager Approval Suite R1.2.1
 * Supplemental UI/UX, Navigation, Single-Column Readability, Advanced Filter & Negative Business Regression Suite
 *
 * Covers:
 * - UX-01 through UX-26 (Full 26-item R1.2.1 UX & Filter Verification Matrix)
 * - NEG-A through NEG-M (13 Negative Business Regressions ensuring UI simplification never weakens domain rules)
 * - Honest Evidence Classification: SOURCE_INSPECTION, PURE_ENGINE_UNIT, ADAPTER_INTEGRATION, REACT_SSR
 */

import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { APP_BUILD_ID, APP_BUILD_NOTE } from "../src/buildInfo";
import { AppProvider } from "../src/context/AppContext";
import { ManagerApprovalProvider } from "../src/context/ManagerApprovalContext";
import { MultiDomainApprovalProvider } from "../src/context/MultiDomainApprovalContext";
import ManagerLayout from "../src/components/manager/ManagerLayout";
import { ManagerApprovalFilterSheet } from "../src/components/manager/ManagerApprovalFilterSheet";
import ManagerWorkspaceHub from "../src/screens/manager/ManagerWorkspaceHub";
import { ScheduleApprovalWorkspaceScreen } from "../src/screens/manager/ScheduleApprovalWorkspaceScreen";
import { ShiftSwapListScreen } from "../src/screens/manager/ShiftSwapListScreen";
import { ShiftSwapDetailScreen } from "../src/screens/manager/ShiftSwapDetailScreen";
import { ShiftCancellationListScreen } from "../src/screens/manager/ShiftCancellationListScreen";
import { ShiftCancellationDetailScreen } from "../src/screens/manager/ShiftCancellationDetailScreen";
import { LeaveApprovalListScreen } from "../src/screens/manager/LeaveApprovalListScreen";
import { LeaveRequestDetailScreen } from "../src/screens/manager/LeaveRequestDetailScreen";
import { LeaveCancelDetailScreen } from "../src/screens/manager/LeaveCancelDetailScreen";
import { ManagerPersonalWorkspaceScreen } from "../src/screens/manager/ManagerPersonalWorkspaceScreen";
import {
  MANDATORY_NO_AUTO_RESTORE_COPY_VI,
  MANDATORY_UNPAID_NOTICE_VI,
} from "../src/services/leaveApprovalAdapter";
import { MANDATORY_SRC_DISTINCTION_COPY_VI } from "../src/services/shiftRegistrationCancellationAdapter";
import { runSupplementalR121InAppVerification } from "../src/services/uxRegressionVerificationService";

type EvidenceClass =
  | "SOURCE_INSPECTION"
  | "PURE_ENGINE_UNIT"
  | "ADAPTER_INTEGRATION"
  | "REACT_SSR";

interface CliCheckRecord {
  id: string;
  evidenceClass: EvidenceClass;
  title: string;
  passed: boolean;
}

const records: CliCheckRecord[] = [];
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

function renderWithManagerShell(initialUrl: string): string {
  return renderToStaticMarkup(
    React.createElement(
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
              {
                path: "/manager",
                element: React.createElement(ManagerLayout),
              },
              React.createElement(Route, {
                index: true,
                element: React.createElement(ManagerWorkspaceHub),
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
                path: "profile",
                element: React.createElement(ManagerPersonalWorkspaceScreen),
              })
              )
            )
          )
        )
      )
    )
  );
}

console.log(
  "=== R1.2.1 SUPPLEMENTAL UI/UX, ADVANCED FILTER & NEGATIVE REGRESSION SUITE ==="
);

verify(
  "BUILD-ID",
  "PURE_ENGINE_UNIT",
  "Build identity matches R1.3.0 target (APP_BUILD_NOTE & APP_BUILD_ID)",
  () => {
    assert(
      APP_BUILD_NOTE === "HMK Mobile — Manager Approval Suite R1.3.0",
      `Unexpected APP_BUILD_NOTE: ${APP_BUILD_NOTE}`
    );
    assert(
      APP_BUILD_ID === "10/12/2026 23:55",
      `Unexpected APP_BUILD_ID: ${APP_BUILD_ID}`
    );
  }
);

// Execute all in-app pure engine + adapter integration checks (UX-01..05, UX-07..11, UX-14, UX-18..20, UX-24..25, NEG-A..M)
const inAppReport = runSupplementalR121InAppVerification();
for (const item of inAppReport.results) {
  verify(item.checkId, item.executionClass, item.titleVi, () => {
    assert(item.passed, item.detailVi);
  });
}

// Execute SSR & Source Inspection checks for the remaining UI/DOM layout items (UX-06, UX-12, UX-13, UX-15, UX-16, UX-17, UX-21, UX-22, UX-23, UX-26 + SSR NAV checks)

verify(
  "UX-01-SSR",
  "REACT_SSR",
  "ManagerLayout SSR renders 5-destination bottom navigation [Quản lý, Chấm công, Lịch làm việc, Nghỉ phép, Cá nhân] and preserves Employee App switch inside /manager/profile",
  () => {
    const html = renderWithManagerShell("/manager");
    for (const label of [
      "Quản lý",
      "Chấm công",
      "Lịch làm việc",
      "Nghỉ phép",
      "Cá nhân",
    ]) {
      assert(
        html.includes(label),
        `Bottom navigation SSR missing destination label: ${label}`
      );
    }
    assert(
      !html.includes("App NV"),
      "Bottom navigation must replace raw App NV label with Cá nhân in R1.2.2"
    );
    assert(
      html.includes("Danh mục 116 kịch bản đa miền"),
      "ManagerWorkspaceHub collapsed QA section must derive dynamic 116 multi-domain scenarios"
    );
    const profileHtml = renderWithManagerShell("/manager/profile");
    assert(
      profileHtml.includes("Chuyển sang App Nhân viên"),
      "ManagerPersonalWorkspaceScreen (/manager/profile) must provide Chuyển sang App Nhân viên action"
    );
  }
);

verify(
  "UX-02-SSR",
  "REACT_SSR",
  "ScheduleApprovalWorkspaceScreen & ShiftSwap/SRC routes render shared [ Đổi ca (n) ] [ Hủy đăng ký ca (n) ] workspace switcher",
  () => {
    const swHtml = renderWithManagerShell("/manager/approvals/shift-swaps");
    const srcHtml = renderWithManagerShell(
      "/manager/approvals/shift-cancellations"
    );
    assert(
      swHtml.includes("Phê duyệt lịch làm việc") &&
        swHtml.includes("Đổi ca (") &&
        swHtml.includes("Hủy đăng ký ca ("),
      "Shift Swap list must render coherent Schedule workspace header & sub-module switcher"
    );
    assert(
      srcHtml.includes("Phê duyệt lịch làm việc") &&
        srcHtml.includes("Đổi ca (") &&
        srcHtml.includes("Hủy đăng ký ca ("),
      "SRC list must render coherent Schedule workspace header & sub-module switcher"
    );
  }
);

verify(
  "UX-06",
  "SOURCE_INSPECTION",
  "Single-column mobile cards enforced across all 4 operational lists & details (zero lg:grid-cols-2 / md:grid-cols-2, zero border-l-4, ManagerTicketList preserved)",
  () => {
    const refinedFiles = [
      "src/screens/manager/ShiftSwapListScreen.tsx",
      "src/screens/manager/ShiftCancellationListScreen.tsx",
      "src/screens/manager/LeaveApprovalListScreen.tsx",
      "src/screens/manager/ShiftSwapDetailScreen.tsx",
      "src/screens/manager/ShiftCancellationDetailScreen.tsx",
      "src/screens/manager/LeaveRequestDetailScreen.tsx",
      "src/screens/manager/LeaveCancelDetailScreen.tsx",
    ];
    for (const rel of refinedFiles) {
      const src = fs.readFileSync(path.resolve(rel), "utf8");
      assert(
        !src.includes("lg:grid-cols-2") && !src.includes("md:grid-cols-2"),
        `Forbidden multi-column desktop grid found inside mobile screen ${rel}`
      );
      assert(
        !src.includes("border-l-4") && !src.includes("border-l-2"),
        `Forbidden thick left accent border found in ${rel}`
      );
    }
    assert(
      fs.existsSync(path.resolve("src/screens/manager/ManagerTicketList.tsx")),
      "ManagerTicketList.tsx must remain intact"
    );
  }
);

verify(
  "UX-12",
  "REACT_SSR",
  "ShiftSwapDetailScreen renders vertical stacked 'Thông tin nhường ca' (Người nhường ca -> Chuyển giao ca -> Người nhận ca) with full names and zero horizontal 1fr_auto_1fr split",
  () => {
    const detSrc = fs.readFileSync(
      path.resolve("src/screens/manager/ShiftSwapDetailScreen.tsx"),
      "utf8"
    );
    assert(
      !detSrc.includes("grid-cols-[1fr_auto_1fr]"),
      "Horizontal 1fr_auto_1fr split must be eliminated from ShiftSwapDetailScreen"
    );

    const html = renderWithManagerShell(
      "/manager/approvals/shift-swaps/SW-REQ-001"
    );
    for (const heading of [
      "Thông tin yêu cầu",
      "Ca làm việc liên quan",
      "Thông tin nhường ca",
      "Người nhường ca",
      "Chuyển giao dự kiến",
      "Người nhận ca",
      "Lý do yêu cầu",
      "Điều kiện xử lý",
      "Lịch sử xử lý",
      "Thông tin kỹ thuật / QA / Đối soát",
    ]) {
      assert(
        html.includes(heading),
        `ShiftSwapDetailScreen SSR missing expected section/label: ${heading}`
      );
    }
  }
);

verify(
  "UX-13",
  "REACT_SSR",
  "ShiftSwapDetailScreen CompactEligibilitySummaryCard surfaces specific skill mismatch (SW-09), labor budget advisory note (SW-01), and two-way pending status (SW-15) cleanly",
  () => {
    const html01 = renderWithManagerShell(
      "/manager/approvals/shift-swaps/SW-REQ-001"
    );
    const html09 = renderWithManagerShell(
      "/manager/approvals/shift-swaps/SW-REQ-009"
    );
    const html15 = renderWithManagerShell(
      "/manager/approvals/shift-swaps/SW-REQ-015"
    );

    assert(
      html01.includes("Đủ điều kiện chuyển giao ca") &&
        html01.includes("Lưu ý định mức giờ công chi nhánh"),
      "SW-01 must render compact eligible status with non-blocking labor budget note"
    );
    assert(
      html09.includes("Chưa đủ điều kiện phê duyệt chuyển ca") &&
        html09.includes("Thu ngân") &&
        html09.includes("Pha chế"),
      "SW-09 must render specific skill mismatch (Thu ngân vs Pha chế)"
    );
    assert(
      html15.includes("Đổi ca hai chiều"),
      "SW-15 must render clean Vietnamese two-way pending explanation"
    );
  }
);

verify(
  "UX-15",
  "REACT_SSR",
  "SRC list & detail render default-collapsed neutral helper (<details> without open attribute) containing mandatory distinction copy",
  () => {
    const listHtml = renderWithManagerShell(
      "/manager/approvals/shift-cancellations"
    );
    const detHtml = renderWithManagerShell(
      "/manager/approvals/shift-cancellations/SRC-REQ-001"
    );

    for (const [name, html] of [
      ["SRC List", listHtml],
      ["SRC Detail", detHtml],
    ] as const) {
      assert(
        html.includes("<details") &&
          !html.includes("<details open") &&
          html.includes("Về yêu cầu hủy đăng ký ca") &&
          html.includes(MANDATORY_SRC_DISTINCTION_COPY_VI),
        `${name} must render default-collapsed <details> helper with mandatory distinction copy`
      );
    }
  }
);

verify(
  "UX-16",
  "REACT_SSR",
  "SRC detail renders simplified 'Định biên vị trí' metrics (Tổng định biên, Đã giữ chỗ, Còn trống), distinct probation line on SRC-09, and omits routine '+1 slot' prose",
  () => {
    const det01 = renderWithManagerShell(
      "/manager/approvals/shift-cancellations/SRC-REQ-001"
    );
    const det09 = renderWithManagerShell(
      "/manager/approvals/shift-cancellations/SRC-REQ-009"
    );

    assert(
      det01.includes("Định biên vị trí") &&
        det01.includes("Tổng định biên") &&
        det01.includes("Đã giữ chỗ") &&
        det01.includes("Còn trống") &&
        !det01.includes("+1 slot"),
      "SRC-01 detail must render simplified quota labels and omit routine '+1 slot' prose"
    );
    assert(
      det09.includes("Đăng ký thử việc chờ duyệt") &&
        det09.includes("không giữ chỗ định biên chính thức"),
      "SRC-09 detail must distinguish probation pending count from official quota"
    );
  }
);

verify(
  "UX-17",
  "REACT_SSR",
  "SRC detail hides validation checklist by default on clean actionable request (SRC-01) and surfaces material blocker card when blocked (SRC-11 self-approval)",
  () => {
    const det01 = renderWithManagerShell(
      "/manager/approvals/shift-cancellations/SRC-REQ-001"
    );
    const det11 = renderWithManagerShell(
      "/manager/approvals/shift-cancellations/SRC-REQ-011"
    );

    assert(
      !det01.includes("Điều kiện xử lý") &&
        !det01.includes("Kiểm tra điều kiện xử lý"),
      "Clean actionable SRC-01 detail must omit default validation checklist card"
    );
    assert(
      det11.includes("Điều kiện xử lý") &&
        det11.includes("Không thể thực hiện phê duyệt"),
      "Blocked SRC-11 detail must surface material blocker card"
    );
  }
);

verify(
  "UX-21",
  "REACT_SSR",
  "LeaveRequestDetailScreen uses clean Vietnamese operational headings (zero HH-783 R2.0 / AnnualDailyBucket / DOC-RULE-42 headings) and distinguishes insufficient balance (LV-07) from missing config (LV-08) and duplicate shift (LV-14)",
  () => {
    const html01 = renderWithManagerShell(
      "/manager/approvals/leaves/LV-REQ-001"
    );
    const html07 = renderWithManagerShell(
      "/manager/approvals/leaves/LV-REQ-007"
    );
    const html08 = renderWithManagerShell(
      "/manager/approvals/leaves/LV-REQ-008"
    );
    const html14 = renderWithManagerShell(
      "/manager/approvals/leaves/LV-REQ-014"
    );

    for (const heading of [
      "Thông tin đơn nghỉ phép",
      "Ca làm việc và ngày công",
      "Quy đổi phép của ca",
      "Quỹ phép ngày công",
      "Số dư quỹ phép nhân viên",
      "Tác động đến lịch phân công",
      "Lý do nghỉ phép",
      "Điều kiện xử lý",
      "Lịch sử xử lý",
    ]) {
      assert(
        html01.includes(heading),
        `LV-01 detail SSR missing clean Vietnamese heading: ${heading}`
      );
    }
    assert(
      !html01.includes("HH-783") &&
        !html01.includes("AnnualDailyBucket") &&
        !html01.includes("DOC-RULE-42"),
      "LV-01 normal operational UI must not leak HH-783 / AnnualDailyBucket / DOC-RULE-42"
    );
    assert(
      html07.includes("Không đủ số dư quỹ phép năm khả dụng"),
      "LV-07 must specifically headline insufficient annual leave balance"
    );
    assert(
      html08.includes("Thiếu cấu hình quy đổi ngày phép") &&
        !html08.includes("Không đủ số dư quỹ phép năm"),
      "LV-08 must specifically headline missing shift conversion config, never insufficient balance"
    );
    assert(
      html14.includes("Trùng đơn nghỉ phép trên cùng ca làm việc") &&
        !html14.includes("Không đủ số dư quỹ phép năm"),
      "LV-14 must specifically headline duplicate shift leave, never insufficient balance"
    );
  }
);

verify(
  "UX-22",
  "REACT_SSR",
  "Unpaid Leave detail (LV-05) renders mandatory unpaid notice while omitting Annual Leave daily bucket & annual balance deduction cards",
  () => {
    const html05 = renderWithManagerShell(
      "/manager/approvals/leaves/LV-REQ-005"
    );
    assert(
      html05.includes(MANDATORY_UNPAID_NOTICE_VI),
      "LV-05 must display MANDATORY_UNPAID_NOTICE_VI"
    );
    assert(
      !html05.includes("Quỹ phép ngày công") &&
        !html05.includes("Số dư quỹ phép nhân viên"),
      "LV-05 UNPAID leave must omit Quỹ phép ngày công and Số dư quỹ phép nhân viên"
    );
  }
);

verify(
  "UX-23",
  "REACT_SSR",
  "LeaveCancelDetailScreen renders single concise No-Auto-Restore notice, 'Quỹ phép được hoàn' (Số phép dự kiến hoàn vs Số phép đã hoàn), and backRoute to /manager/approvals/leave-cancellations",
  () => {
    const pendingHtml = renderWithManagerShell(
      "/manager/approvals/leave-cancellations/LVC-REQ-001"
    );
    const approvedHtml = renderWithManagerShell(
      "/manager/approvals/leave-cancellations/LVC-REQ-006"
    );
    const pastBlockedHtml = renderWithManagerShell(
      "/manager/approvals/leave-cancellations/LVC-REQ-009"
    );

    const occurrences =
      pendingHtml.split(MANDATORY_NO_AUTO_RESTORE_COPY_VI).length - 1;
    assert(
      occurrences === 1,
      `Expected exactly 1 prominent No-Auto-Restore notice on LeaveCancelDetailScreen, found ${occurrences}`
    );
    assert(
      pendingHtml.includes("Quỹ phép được hoàn") &&
        pendingHtml.includes("Số phép dự kiến hoàn") &&
        !pendingHtml.includes("LEAVE_CANCEL_REVERSE") &&
        !pendingHtml.includes("FR-LV-11"),
      "Pending LVC-01 must render 'Quỹ phép được hoàn' & 'Số phép dự kiến hoàn' without internal code tags"
    );
    assert(
      approvedHtml.includes("Số phép đã hoàn"),
      "Approved LVC-06 must render 'Số phép đã hoàn'"
    );
    assert(
      pastBlockedHtml.includes(
        "Ngày nghỉ đã qua — thuộc thẩm quyền xử lý của Nhân sự (HR/Admin)"
      ),
      "Past-date LVC-09 must clearly display HR/Admin past-date rule for Store Manager"
    );

    const lvcSrc = fs.readFileSync(
      path.resolve("src/screens/manager/LeaveCancelDetailScreen.tsx"),
      "utf8"
    );
    assert(
      lvcSrc.includes('backRoute="/manager/approvals/leave-cancellations"'),
      "LeaveCancelDetailScreen must return directly to /manager/approvals/leave-cancellations"
    );
  }
);

verify(
  "UX-24-SSR",
  "REACT_SSR",
  "ManagerApprovalFilterSheet SSR renders mobile bottom sheet with Đặt lại / Áp dụng actions, collapsible sections, and blocks Áp dụng when date range is invalid",
  () => {
    interface DummyFilter {
      fromIso: string;
      toIso: string;
      origCode: string;
    }
    const invalidFilter: DummyFilter = {
      fromIso: "2026-12-20",
      toIso: "2026-12-10",
      origCode: "LV-2026",
    };
    const defaultDummy: DummyFilter = {
      fromIso: "",
      toIso: "",
      origCode: "",
    };

    const invalidSheetHtml = renderToStaticMarkup(
      React.createElement(ManagerApprovalFilterSheet<DummyFilter>, {
        open: true,
        title: "Bộ lọc kiểm thử",
        appliedFilter: invalidFilter,
        defaultFilter: defaultDummy,
        countActiveFilters: () => 2,
        previewMatchCount: () => 0,
        primaryFields: [
          {
            kind: "DATE_RANGE",
            id: "workDate",
            label: "Khoảng ngày ca",
            getFrom: (f) => f.fromIso,
            getTo: (f) => f.toIso,
            setRange: (f, fromIso, toIso) => ({ ...f, fromIso, toIso }),
          },
        ],
        collapsibleSections: [
          {
            id: "orig",
            title: "Thông tin đơn nghỉ phép gốc",
            fields: [
              {
                kind: "TEXT",
                id: "origCode",
                label: "Mã đơn nghỉ phép gốc",
                placeholder: "Nhập mã...",
                getValue: (f) => f.origCode,
                setValue: (f, origCode) => ({ ...f, origCode }),
              },
            ],
          },
        ],
        onApply: () => {},
        onClose: () => {},
      })
    );

    assert(
      invalidSheetHtml.includes(
        "Ngày bắt đầu không được lớn hơn ngày kết thúc"
      ) &&
        invalidSheetHtml.includes("Thông tin đơn nghỉ phép gốc") &&
        invalidSheetHtml.includes("Đặt lại") &&
        invalidSheetHtml.includes('disabled=""'),
      "Filter sheet must display invalid date-range warning, collapsible section, and disable Áp dụng button"
    );
  }
);

verify(
  "UX-26",
  "SOURCE_INSPECTION",
  "Pure Vietnamese operational copy & zero scenarioCode branching or Attendance decision leakage across all new operational modules",
  () => {
    const adapterAndScreenFiles = [
      "src/services/shiftSwapApprovalAdapter.ts",
      "src/services/shiftRegistrationCancellationAdapter.ts",
      "src/services/leaveApprovalAdapter.ts",
      "src/screens/manager/ScheduleApprovalWorkspaceScreen.tsx",
      "src/screens/manager/ShiftSwapListScreen.tsx",
      "src/screens/manager/ShiftSwapDetailScreen.tsx",
      "src/screens/manager/ShiftCancellationListScreen.tsx",
      "src/screens/manager/ShiftCancellationDetailScreen.tsx",
      "src/screens/manager/LeaveApprovalListScreen.tsx",
      "src/screens/manager/LeaveRequestDetailScreen.tsx",
      "src/screens/manager/LeaveCancelDetailScreen.tsx",
    ];
    for (const rel of adapterAndScreenFiles) {
      const src = fs.readFileSync(path.resolve(rel), "utf8");
      const codeWithoutComments = src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      assert(
        !/scenarioCode\s*===/.test(codeWithoutComments),
        `Forbidden scenarioCode === branching in ${rel}`
      );
      assert(
        !codeWithoutComments.includes("REJECT_FULL_TICKET") &&
          !codeWithoutComments.includes("Từ chối toàn bộ công ca") &&
          !codeWithoutComments.includes("Admin Skill Override"),
        `Forbidden Attendance / Override string leaked in executable code of ${rel}`
      );
    }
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
  }
);

console.log("\n=== R1.2.1 SUPPLEMENTAL UX & REGRESSION SUMMARY ===");
console.log(`Total checks executed : ${records.length}`);
console.log(`Passed                : ${passed}`);
console.log(`Failed                : ${failed}`);
console.log(
  `Evidence breakdown    : SOURCE_INSPECTION=${byClass.SOURCE_INSPECTION}, PURE_ENGINE_UNIT=${byClass.PURE_ENGINE_UNIT}, ADAPTER_INTEGRATION=${byClass.ADAPTER_INTEGRATION}, REACT_SSR=${byClass.REACT_SSR}, MOUNTED_COMPONENT=NOT_RUN, BROWSER_E2E=NOT_RUN`
);

if (failed > 0) {
  process.exit(1);
}
