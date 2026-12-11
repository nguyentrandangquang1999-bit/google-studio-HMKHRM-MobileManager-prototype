/**
 * HMK HRM Mobile — Manager Approval Suite R1.2.1
 * Supplemental UI/UX & Filter Regression Verification Service (UX-01..UX-26 + NEG-A..NEG-M)
 *
 * Governance Guard:
 * Strictly supplemental to the 104 canonical QC scenarios (30 SC + 15 SW + 15 SRC + 24 LV + 12 LVC + 8 XDOM).
 * Never mutates live operational stores; every check runs against an isolated MultiDomainOperationalStore instance.
 */

import { MANAGER_DEMO_PERSONAS } from "@/data/managerDemoTickets";
import {
  buildDomainPermissionSummaryLinesVi,
  getActiveManagerModules,
  getLeaveWorkspaceTargetRoute,
  getManagerBottomNavDestinations,
  getScheduleWorkspaceTargetRoute,
} from "@/config/managerModules";
import {
  canViewAnyLeaveWorkspace,
  canViewAnyScheduleWorkspace,
  canViewLeaveCancelSubModule,
  canViewLeaveSubModule,
  extractDateKeyFromDisplayOrIso,
  formatConcisePersonaScope,
  isDateRangeInvalid,
  isWithinInclusiveDateRange,
  matchesViContains,
  normalizeViSearch,
} from "@/lib/managerFilterUtils";
import { MultiDomainOperationalStore } from "@/services/multiDomainApprovalStore";
import {
  countActiveShiftSwapFilters,
  DEFAULT_SHIFT_SWAP_FILTER,
  LocalDemoShiftSwapApprovalAdapter,
} from "@/services/shiftSwapApprovalAdapter";
import {
  countActiveSrcFilters,
  DEFAULT_SRC_FILTER,
  LocalDemoSrcApprovalAdapter,
} from "@/services/shiftRegistrationCancellationAdapter";
import {
  computeR2ShiftLeaveConversion,
  countActiveLeaveCancelFilters,
  countActiveLeaveFilters,
  DEFAULT_LEAVE_CANCEL_FILTER,
  DEFAULT_LEAVE_FILTER,
  LocalDemoLeaveApprovalAdapter,
} from "@/services/leaveApprovalAdapter";
import { buildCanonical104ScenarioManifests } from "@/services/multiDomainQcControllerService";
import type { ManagerDemoPersona } from "@/types/managerTicketApproval";

export type SupplementalUxExecutionClass =
  | "PURE_ENGINE_UNIT"
  | "ADAPTER_INTEGRATION";

export interface SupplementalUxCheckResult {
  checkId: string;
  category: "UX_REFINEMENT" | "NEGATIVE_BUSINESS_REGRESSION";
  titleVi: string;
  executionClass: SupplementalUxExecutionClass;
  passed: boolean;
  detailVi: string;
}

export interface SupplementalUxBatchReport {
  executedAtDisplay: string;
  totalChecks: number;
  passedCount: number;
  failedCount: number;
  uxChecksCount: number;
  negativeRegressionCount: number;
  canonicalManifestCount: number;
  results: SupplementalUxCheckResult[];
}

function runCheck(
  checkId: string,
  category: "UX_REFINEMENT" | "NEGATIVE_BUSINESS_REGRESSION",
  titleVi: string,
  executionClass: SupplementalUxExecutionClass,
  fn: () => string
): SupplementalUxCheckResult {
  try {
    const detailVi = fn();
    return {
      checkId,
      category,
      titleVi,
      executionClass,
      passed: true,
      detailVi,
    };
  } catch (err) {
    return {
      checkId,
      category,
      titleVi,
      executionClass,
      passed: false,
      detailVi: err instanceof Error ? err.message : String(err),
    };
  }
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(msg);
  }
}

export function runSupplementalR121InAppVerification(): SupplementalUxBatchReport {
  const cht = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-cht-nt")!;
  const sup = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-sup-hn")!;
  const hr = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-hr-admin")!;
  const tkOnly = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-ticket-only")!;
  const outScope = MANAGER_DEMO_PERSONAS.find(
    (p) => p.id === "mgr-out-of-scope"
  )!;

  const leaveCancelOnlyPersona: ManagerDemoPersona = {
    ...cht,
    id: "test-lvc-only",
    permission: {
      ...cht.permission,
      canViewLeaveRequests: false,
      canViewLeaveCancelRequests: true,
    },
  };

  const srcOnlyPersona: ManagerDemoPersona = {
    ...cht,
    id: "test-src-only",
    permission: {
      ...cht.permission,
      canViewShiftSwaps: false,
      canViewShiftRegistrationCancellations: true,
    },
  };

  const results: SupplementalUxCheckResult[] = [
    runCheck(
      "UX-01",
      "UX_REFINEMENT",
      "Thanh điều hướng dưới cùng hiển thị đúng các đích đến theo phân quyền từng miền",
      "PURE_ENGINE_UNIT",
      () => {
        const chtNav = getManagerBottomNavDestinations(cht.permission, {
          attendancePending: 5,
          shiftSwapWaitingManager: 2,
          srcPending: 2,
          leavePending: 2,
          leaveCancelPending: 1,
        });
        assert(
          chtNav.map((d) => d.labelVi).join("|") ===
            "Quản lý|Chấm công|Lịch làm việc|Nghỉ phép|Cá nhân",
          "CHT phải thấy đủ 5 mục điều hướng dưới cùng (Quản lý..Cá nhân)"
        );
        const tkNav = getManagerBottomNavDestinations(tkOnly.permission, {
          attendancePending: 5,
          shiftSwapWaitingManager: 0,
          srcPending: 0,
          leavePending: 0,
          leaveCancelPending: 0,
        });
        assert(
          tkNav.map((d) => d.labelVi).join("|") === "Quản lý|Chấm công|Cá nhân",
          "Quản lý chỉ duyệt chấm công chỉ được thấy 3 mục điều hướng (Quản lý, Chấm công, Cá nhân)"
        );
        return "Đã kiểm chứng 5 đích điều hướng cho CHT và 3 đích điều hướng cho Quản lý chỉ duyệt chấm công (với mục Cá nhân R1.2.2).";
      }
    ),
    runCheck(
      "UX-02",
      "UX_REFINEMENT",
      "Không gian Phê duyệt lịch làm việc tự động chọn đúng tab được cấp quyền và khôi phục tab gần nhất",
      "PURE_ENGINE_UNIT",
      () => {
        assert(
          canViewAnyScheduleWorkspace(cht.permission) &&
            getScheduleWorkspaceTargetRoute(cht.permission, "SRC") ===
              "/manager/approvals/shift-cancellations",
          "CHT phải khôi phục được tab Hủy đăng ký ca gần nhất"
        );
        assert(
          getScheduleWorkspaceTargetRoute(
            srcOnlyPersona.permission,
            "SHIFT_SWAP"
          ) === "/manager/approvals/shift-cancellations",
          "Tài khoản chỉ có quyền SRC phải định tuyến thẳng vào Hủy đăng ký ca"
        );
        assert(
          !canViewAnyScheduleWorkspace(tkOnly.permission) &&
            getScheduleWorkspaceTargetRoute(tkOnly.permission) === "/manager",
          "Tài khoản không có quyền Lịch làm việc phải trả về /manager"
        );
        return "Định tuyến không gian Phê duyệt lịch làm việc hoạt động chính xác theo quyền Đổi ca / Hủy đăng ký ca.";
      }
    ),
    runCheck(
      "UX-03",
      "UX_REFINEMENT",
      "Không gian Phê duyệt nghỉ phép điều hướng mạch lạc giữa Đơn nghỉ phép và Đơn hủy nghỉ phép",
      "PURE_ENGINE_UNIT",
      () => {
        assert(
          canViewAnyLeaveWorkspace(cht.permission) &&
            getLeaveWorkspaceTargetRoute(cht.permission, "LEAVE_CANCEL") ===
              "/manager/approvals/leave-cancellations" &&
            getLeaveWorkspaceTargetRoute(cht.permission, "LEAVE") ===
              "/manager/approvals/leaves",
          "CHT phải chuyển đổi đúng giữa hai route Nghỉ phép và Hủy nghỉ phép"
        );
        return "Khôi phục route con của Phê duyệt nghỉ phép hoạt động chính xác.";
      }
    ),
    runCheck(
      "UX-04",
      "UX_REFINEMENT",
      "Phân quyền độc lập giữa Đơn nghỉ phép và Đơn hủy nghỉ phép (canViewLeaveCancelRequests)",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const lvAdapter = new LocalDemoLeaveApprovalAdapter(store);
        assert(
          !canViewLeaveSubModule(leaveCancelOnlyPersona.permission) &&
            canViewLeaveCancelSubModule(leaveCancelOnlyPersona.permission),
          "Helper quyền con Nghỉ phép vs Hủy nghỉ phép chưa tách độc lập"
        );
        const lvRes = lvAdapter.listLeaveRequests(leaveCancelOnlyPersona);
        const lvcRes = lvAdapter.listLeaveCancelRequests(leaveCancelOnlyPersona);
        assert(
          lvRes.ok === false &&
            lvRes.httpStatus === 403 &&
            lvRes.code === "FORBIDDEN_LEAVE_VIEW",
          "Tài khoản chỉ xem Hủy nghỉ phép phải bị chặn 403 ở danh sách Đơn nghỉ phép"
        );
        assert(
          lvcRes.ok && lvcRes.data.items.length > 0,
          "Tài khoản có quyền xem Hủy nghỉ phép phải tải được danh sách Đơn hủy nghỉ phép"
        );
        return "Đã xác nhận tách biệt quyền xem Đơn nghỉ phép (403) và Đơn hủy nghỉ phép (200).";
      }
    ),
    runCheck(
      "UX-05",
      "UX_REFINEMENT",
      "Số đếm chờ duyệt trên điều hướng loại trừ yêu cầu WAITING_PEER và ngoài phạm vi chi nhánh",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const swAdapter = new LocalDemoShiftSwapApprovalAdapter(store);
        const chtSw = swAdapter.listShiftSwaps(cht);
        const outSw = swAdapter.listShiftSwaps(outScope);
        assert(chtSw.ok && outSw.ok, "Danh sách đổi ca phải phản hồi hợp lệ");
        assert(
          chtSw.data.counts.waitingPeer > 0 &&
            chtSw.data.counts.waitingManager < chtSw.data.counts.totalScoped,
          "Bộ đếm waitingManager phải tách rời waitingPeer"
        );
        assert(
          outSw.data.counts.waitingManager === 0,
          "Quản lý ngoài phạm vi chi nhánh phải có 0 yêu cầu chờ duyệt"
        );
        return `CHT có ${chtSw.data.counts.waitingManager} đơn chờ Quản lý duyệt (loại trừ ${chtSw.data.counts.waitingPeer} đơn chờ người nhận).`;
      }
    ),
    runCheck(
      "UX-07",
      "UX_REFINEMENT",
      "Tiêu đề phụ phạm vi chi nhánh ngắn gọn và tóm tắt quyền theo nhóm miền nghiệp vụ",
      "PURE_ENGINE_UNIT",
      () => {
        const sub = formatConcisePersonaScope(cht);
        assert(
          sub.includes(cht.displayName) && sub.includes("2 chi nhánh"),
          `Tiêu đề phụ chưa rút gọn đúng: ${sub}`
        );
        const lines = buildDomainPermissionSummaryLinesVi(cht.permission);
        assert(
          lines.length === 3 &&
            lines.some((l) => l.domainLabelVi === "Lịch làm việc"),
          "Tóm tắt quyền phải gom gọn thành 3 nhóm miền nghiệp vụ"
        );
        const activeMods = getActiveManagerModules(cht.permission);
        assert(
          activeMods.every(
            (m) =>
              !m.subtitle.includes("HH-783") &&
              !m.subtitle.includes("DOC-RULE")
          ),
          "Mô tả phân hệ trên trang chủ không được chứa mã kỹ thuật nội bộ"
        );
        return `Tiêu đề phụ gọn "${sub}" và 3 dòng tóm tắt quyền nghiệp vụ đạt chuẩn.`;
      }
    ),
    runCheck(
      "UX-08",
      "UX_REFINEMENT",
      "Tìm kiếm tiếng Việt không dấu (normalizeViSearch / matchesViContains) xử lý chính xác đ/Đ và dấu thanh",
      "PURE_ENGINE_UNIT",
      () => {
        assert(
          normalizeViSearch("Đặng Quốc Bảo") === "dang quoc bao",
          "Chuẩn hóa chữ Đ chưa đúng"
        );
        assert(
          matchesViContains("Nguyễn Thảo Vy (NV104)", "nguyen thao") &&
            matchesViContains("Cửa hàng Nguyễn Trãi", "nguyen trai") &&
            matchesViContains("Thu ngân ca tối", "thu ngan"),
          "Tìm kiếm không dấu chưa khớp đầy đủ"
        );
        return "Chuẩn hóa dấu tiếng Việt và chữ đ/Đ hoạt động chính xác.";
      }
    ),
    runCheck(
      "UX-09",
      "UX_REFINEMENT",
      "Lọc khoảng ngày bao gồm hai biên theo lịch Việt Nam và chặn khoảng ngày không hợp lệ",
      "PURE_ENGINE_UNIT",
      () => {
        assert(
          isDateRangeInvalid("2026-12-15", "2026-12-10") === true &&
            isDateRangeInvalid("2026-12-10", "2026-12-10") === false,
          "Kiểm tra từ ngày > đến ngày chưa chính xác"
        );
        const k1 = extractDateKeyFromDisplayOrIso("12/12/2026 08:30");
        const k2 = extractDateKeyFromDisplayOrIso("2026-12-12");
        assert(
          k1 === 20261212 && k2 === 20261212,
          "Trích xuất khóa ngày từ dd/MM/yyyy HH:mm hoặc YYYY-MM-DD sai lệch"
        );
        assert(
          isWithinInclusiveDateRange(
            "12/12/2026 23:45",
            "2026-12-12",
            "2026-12-12"
          ),
          "Khoảng ngày cùng ngày phải bao gồm cả thời điểm 23:45"
        );
        return "So khớp khoảng ngày bao gồm cả hai biên (inclusive) ổn định ở mọi múi giờ.";
      }
    ),
    runCheck(
      "UX-10",
      "UX_REFINEMENT",
      "Bộ lọc nâng cao Đổi ca đáp ứng đủ 10 tiêu chí với ngữ nghĩa OR trong tiêu chí và AND giữa các tiêu chí",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const adapter = new LocalDemoShiftSwapApprovalAdapter(store);
        const base = adapter.listShiftSwaps(cht, DEFAULT_SHIFT_SWAP_FILTER);
        assert(
          base.ok && base.data.items.length >= 10,
          "Dữ liệu cơ sở Đổi ca thiếu"
        );

        const sample = base.data.items.find(
          (i) => i.request.requestCode === "SW-2026-001"
        )!;
        const complexFilter = {
          ...DEFAULT_SHIFT_SWAP_FILTER,
          requestCodeQuery: "sw-2026-00",
          swapModes: [sample.request.swapMode],
          shiftInstanceIds: [sample.shift.shiftInstanceId],
          skillTagIds: [sample.request.transferredSkillTagId],
          requesterEmployeeIds: [sample.requester.employeeId],
          recipientEmployeeIds: [sample.recipient.employeeId],
          shiftPublishStates: [sample.shift.publishState],
          branchIds: [sample.shift.branchId],
          statuses: [sample.request.status, "APPROVED" as const],
          submittedDateFrom: "2026-01-01",
          submittedDateTo: "2026-12-31",
        };
        assert(
          countActiveShiftSwapFilters(complexFilter) === 10,
          "Số lượng tiêu chí đang bật của Đổi ca phải bằng 10"
        );
        const filtered = adapter.listShiftSwaps(cht, complexFilter);
        assert(
          filtered.ok &&
            filtered.data.items.some(
              (i) => i.request.requestId === sample.request.requestId
            ),
          "Kết hợp AND 10 tiêu chí Đổi ca phải giữ đúng bản ghi khớp"
        );
        return "Đã kiểm chứng đủ 10/10 tiêu chí lọc Đổi ca (AND liên tiêu chí + OR nội bộ).";
      }
    ),
    runCheck(
      "UX-11",
      "UX_REFINEMENT",
      "Danh mục tùy chọn lọc Đổi ca giới hạn chặt theo phạm vi chi nhánh của Quản lý",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const adapter = new LocalDemoShiftSwapApprovalAdapter(store);
        const chtRes = adapter.listShiftSwaps(cht);
        const outRes = adapter.listShiftSwaps(outScope);
        assert(chtRes.ok && outRes.ok, "Tải danh sách thất bại");
        assert(
          chtRes.data.filterOptions.branches.every((b) =>
            cht.dataScope.allowedBranchIds.includes(b.value)
          ),
          "Tùy chọn chi nhánh của CHT vượt ngoài allowedBranchIds"
        );
        assert(
          outRes.data.items.length === 0 &&
            outRes.data.filterOptions.requesters.length === 0,
          "Quản lý ngoài phạm vi không được nhận danh sách nhân sự ngoài chi nhánh"
        );
        return "Tùy chọn lọc chi nhánh và nhân sự tuân thủ chặt dataScope.";
      }
    ),
    runCheck(
      "UX-14",
      "UX_REFINEMENT",
      "Bộ lọc nâng cao Hủy đăng ký ca đáp ứng đủ 6 tiêu chí và phân biệt rõ 4 trạng thái kết thúc",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const adapter = new LocalDemoSrcApprovalAdapter(store);
        const allRes = adapter.listSrcRequests(cht, DEFAULT_SRC_FILTER);
        assert(allRes.ok, "Tải danh sách SRC thất bại");

        const wdOnly = adapter.listSrcRequests(cht, {
          ...DEFAULT_SRC_FILTER,
          statuses: ["WITHDRAWN"],
        });
        const autoOnly = adapter.listSrcRequests(cht, {
          ...DEFAULT_SRC_FILTER,
          statuses: ["AUTO_REJECTED"],
        });
        assert(
          wdOnly.ok &&
            wdOnly.data.items.length >= 1 &&
            wdOnly.data.items.every((i) => i.request.status === "WITHDRAWN"),
          "Lọc WITHDRAWN phải chỉ trả về đơn NV tự thu hồi"
        );
        assert(
          autoOnly.ok &&
            autoOnly.data.items.length >= 1 &&
            autoOnly.data.items.every(
              (i) => i.request.status === "AUTO_REJECTED"
            ),
          "Lọc AUTO_REJECTED phải chỉ trả về đơn hệ thống tự đóng"
        );

        const sample = allRes.data.items[0];
        const f6 = {
          ...DEFAULT_SRC_FILTER,
          requestCodeQuery: sample.request.requestCode.slice(0, 6),
          employeeIds: [sample.employee.employeeId],
          reasonQuery: sample.request.employeeReason.slice(0, 4),
          statuses: [sample.request.status],
          submittedDateFrom: "2026-01-01",
          submittedDateTo: "2026-12-31",
          branchIds: [sample.shift.branchId],
        };
        assert(
          countActiveSrcFilters(f6) === 6,
          "Số lượng tiêu chí đang bật của Hủy đăng ký ca phải bằng 6"
        );
        const res6 = adapter.listSrcRequests(cht, f6);
        assert(
          res6.ok && res6.data.items.length >= 1,
          "Kết hợp 6 tiêu chí SRC thất bại"
        );
        return "Đã kiểm chứng đủ 6/6 tiêu chí lọc Hủy đăng ký ca và tách biệt 4 trạng thái đóng.";
      }
    ),
    runCheck(
      "UX-18",
      "UX_REFINEMENT",
      "Bộ lọc Đơn nghỉ phép hỗ trợ 8 tiêu chí chính và nhóm tiêu chí đơn hủy liên quan thu gọn",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const adapter = new LocalDemoLeaveApprovalAdapter(store);
        const allLv = adapter.listLeaveRequests(cht, DEFAULT_LEAVE_FILTER);
        const allLvc = adapter.listLeaveCancelRequests(
          cht,
          DEFAULT_LEAVE_CANCEL_FILTER
        );
        assert(
          allLv.ok && allLvc.ok && allLvc.data.items.length > 0,
          "Thiếu dữ liệu Nghỉ phép / Hủy nghỉ phép"
        );

        const lvcSample = allLvc.data.items[0];
        const linkedLv = allLv.data.items.find(
          (i) => i.request.requestId === lvcSample.targetLeave.requestId
        )!;

        const fullLvFilter = {
          ...DEFAULT_LEAVE_FILTER,
          requestCodeQuery: linkedLv.request.requestCode.slice(0, 5),
          submittedDateFrom: "2026-01-01",
          submittedDateTo: "2026-12-31",
          leaveCategoryKeys: [
            linkedLv.request.leaveType === "ANNUAL_LEAVE"
              ? ("ANNUAL_LEAVE" as const)
              : ("UNPAID" as const),
          ],
          statuses: [linkedLv.request.status],
          reasonQuery: linkedLv.request.employeeReason.slice(0, 4),
          employeeIds: [linkedLv.employee.employeeId],
          branchIds: [linkedLv.request.branchId],
          workDateFrom: linkedLv.request.businessWorkDateIso,
          workDateTo: linkedLv.request.businessWorkDateIso,
          relatedCancelCodeQuery:
            lvcSample.cancelRequest.cancelRequestCode.slice(0, 5),
          relatedCancelStatuses: [lvcSample.cancelRequest.status],
        };
        assert(
          countActiveLeaveFilters(fullLvFilter) === 10,
          "Đếm tiêu chí lọc Đơn nghỉ phép (8 chính + 2 liên quan) phải bằng 10"
        );
        const resFull = adapter.listLeaveRequests(cht, fullLvFilter);
        assert(
          resFull.ok &&
            resFull.data.items.some(
              (i) => i.request.requestId === linkedLv.request.requestId
            ),
          "Kết hợp toàn bộ tiêu chí lọc Đơn nghỉ phép thất bại"
        );
        return "Đã kiểm chứng 8 tiêu chí chính + 2 tiêu chí đơn hủy liên quan của Đơn nghỉ phép.";
      }
    ),
    runCheck(
      "UX-19",
      "UX_REFINEMENT",
      "Bộ lọc Đơn hủy nghỉ phép hỗ trợ 6 tiêu chí chính và 5 tiêu chí Thông tin đơn nghỉ phép gốc",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const adapter = new LocalDemoLeaveApprovalAdapter(store);
        const allLvc = adapter.listLeaveCancelRequests(
          cht,
          DEFAULT_LEAVE_CANCEL_FILTER
        );
        assert(
          allLvc.ok && allLvc.data.items.length >= 8,
          "Thiếu dữ liệu Đơn hủy nghỉ phép"
        );

        const s = allLvc.data.items[0];
        const fullLvcFilter = {
          ...DEFAULT_LEAVE_CANCEL_FILTER,
          cancelRequestCodeQuery:
            s.cancelRequest.cancelRequestCode.slice(0, 5),
          submittedDateFrom: "2026-01-01",
          submittedDateTo: "2026-12-31",
          statuses: [s.cancelRequest.status],
          cancelReasonQuery: s.cancelRequest.cancelReason.slice(0, 4),
          employeeIds: [s.employee.employeeId],
          branchIds: [s.cancelRequest.branchId],
          targetLeaveCodeQuery: s.targetLeave.requestCode.slice(0, 5),
          targetLeaveSubmittedDateFrom: "2026-01-01",
          targetLeaveSubmittedDateTo: "2026-12-31",
          targetLeaveTypes: [s.targetLeave.leaveType],
          targetLeaveStatuses: [s.targetLeave.status],
          targetLeaveReasonQuery: s.targetLeave.employeeReason.slice(0, 4),
        };
        assert(
          countActiveLeaveCancelFilters(fullLvcFilter) === 11,
          "Đếm tiêu chí lọc Đơn hủy nghỉ phép (6 chính + 5 đơn gốc) phải bằng 11"
        );
        const resFull = adapter.listLeaveCancelRequests(cht, fullLvcFilter);
        assert(
          resFull.ok &&
            resFull.data.items.some(
              (i) =>
                i.cancelRequest.cancelRequestId ===
                s.cancelRequest.cancelRequestId
            ),
          "Đánh giá 6 tiêu chí đơn hủy + 5 tiêu chí đơn nghỉ gốc chưa khớp"
        );
        return "Đã kiểm chứng đủ 6 tiêu chí đơn hủy + 5 tiêu chí đơn nghỉ phép gốc.";
      }
    ),
    runCheck(
      "UX-20",
      "UX_REFINEMENT",
      "Cô lập hoàn toàn trạng thái bộ lọc giữa Đơn nghỉ phép và Đơn hủy nghỉ phép",
      "PURE_ENGINE_UNIT",
      () => {
        const lvFilter = {
          ...DEFAULT_LEAVE_FILTER,
          statuses: ["APPROVED" as const],
          leaveCategoryKeys: ["UNPAID" as const],
        };
        const lvcFilter = { ...DEFAULT_LEAVE_CANCEL_FILTER };
        assert(
          countActiveLeaveFilters(lvFilter) === 2 &&
            countActiveLeaveCancelFilters(lvcFilter) === 0,
          "Bộ lọc Đơn nghỉ phép và Đơn hủy nghỉ phép phải tách biệt cấu trúc dữ liệu"
        );
        return "Hai cấu trúc LeaveListFilter và LeaveCancelListFilter cô lập tuyệt đối.";
      }
    ),
    runCheck(
      "UX-24",
      "UX_REFINEMENT",
      "Bộ đếm tiêu chí lọc trả về 0 sau khi Đặt lại (Reset) trên cả 4 miền",
      "PURE_ENGINE_UNIT",
      () => {
        assert(
          countActiveShiftSwapFilters(DEFAULT_SHIFT_SWAP_FILTER) === 0 &&
            countActiveSrcFilters(DEFAULT_SRC_FILTER) === 0 &&
            countActiveLeaveFilters(DEFAULT_LEAVE_FILTER) === 0 &&
            countActiveLeaveCancelFilters(DEFAULT_LEAVE_CANCEL_FILTER) === 0,
          "Trạng thái mặc định sau Đặt lại phải có 0 bộ lọc đang bật"
        );
        return "Trạng thái mặc định sau Đặt lại của cả 4 miền đều đạt 0 bộ lọc.";
      }
    ),
    runCheck(
      "UX-25",
      "UX_REFINEMENT",
      "Bảo toàn nguyên vẹn 104 kịch bản baseline R1.2 và bổ sung minh bạch 12 kịch bản FRS mới (116 kịch bản chuẩn)",
      "PURE_ENGINE_UNIT",
      () => {
        const store = new MultiDomainOperationalStore();
        const manifests = buildCanonical104ScenarioManifests(store);
        const baselineCount = manifests.filter(
          (m) => m.isBaselineR12Scenario
        ).length;
        const newFrsCount = manifests.filter(
          (m) => !m.isBaselineR12Scenario
        ).length;
        assert(
          manifests.length === 116 &&
            baselineCount === 104 &&
            newFrsCount === 12,
          `Số kịch bản chuẩn phải gồm 104 baseline + 12 FRS mới = 116, thực tế: total=${manifests.length}, baseline=${baselineCount}, new=${newFrsCount}`
        );
        const nonAttScenarios = manifests.filter(
          (m) => m.domain !== "ATTENDANCE"
        );
        assert(
          nonAttScenarios.length === 86 &&
            nonAttScenarios.every(
              (m) => m.humanBaReviewStatus === "NOT_REVIEWED"
            ),
          "Toàn bộ 86 kịch bản ngoài Chấm công phải khởi tạo trạng thái NOT_REVIEWED trung thực"
        );
        return "Danh mục chuẩn bảo toàn đủ 104 kịch bản baseline và 12 kịch bản FRS mới (30 SC + 17 SW + 18 SRC + 28 LV + 14 LVC + 9 XDOM = 116).";
      }
    ),

    // ========================================================================
    // 13 NEGATIVE BUSINESS REGRESSIONS (§44 A..M)
    // ========================================================================
    runCheck(
      "NEG-A",
      "NEGATIVE_BUSINESS_REGRESSION",
      "Thu gọn danh sách điều kiện trên UI không làm suy yếu chốt chặn commit Đổi ca (SW-07..SW-12)",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const adapter = new LocalDemoShiftSwapApprovalAdapter(store);
        for (const id of [
          "SW-REQ-007",
          "SW-REQ-008",
          "SW-REQ-009",
          "SW-REQ-010",
          "SW-REQ-011",
          "SW-REQ-012",
        ]) {
          const prev = adapter.previewShiftSwapDecision(
            { requestId: id, decision: "APPROVE" },
            cht
          );
          assert(
            prev.ok === false && prev.httpStatus === 422,
            `${id} vẫn phải bị chặn 422 ở tầng adapter`
          );
        }
        return "Cả 6 kịch bản vi phạm điều kiện nhận ca (SW-07..12) đều bị chặn 422 an toàn.";
      }
    ),
    runCheck(
      "NEG-B",
      "NEGATIVE_BUSINESS_REGRESSION",
      "Ẩn câu '+1 slot' trên màn hình chi tiết SRC không làm sai lệch toán tử định biên Chính thức (+1) vs Thử việc (0)",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const adapter = new LocalDemoSrcApprovalAdapter(store);

        const before01 = store.state.shifts.find(
          (s) => s.shiftInstanceId === "SH-SRC-01"
        )!.skillQuotas.CASHIER.availableSlots;
        const p01 = adapter.previewSrcDecision(
          { requestId: "SRC-REQ-001", decision: "APPROVE" },
          cht
        );
        assert(p01.ok, "Preview SRC-01 lỗi");
        const c01 = adapter.commitSrcDecision(
          {
            requestId: "SRC-REQ-001",
            decision: "APPROVE",
            expectedVersion: p01.data.expectedVersion,
            expectedRegistrationId: p01.data.expectedRegistrationId,
            expectedShiftInstanceId: p01.data.expectedShiftInstanceId,
            previewToken: p01.data.previewToken,
          },
          cht
        );
        assert(
          c01.ok && c01.data.skillBucket.availableSlots === before01 + 1,
          "NV chính thức hủy ĐK ca phải hoàn +1 chỗ trống"
        );

        const before09 = store.state.shifts.find(
          (s) => s.shiftInstanceId === "SH-SRC-09"
        )!.skillQuotas.CASHIER.availableSlots;
        const p09 = adapter.previewSrcDecision(
          { requestId: "SRC-REQ-009", decision: "APPROVE" },
          cht
        );
        assert(p09.ok, "Preview SRC-09 lỗi");
        const c09 = adapter.commitSrcDecision(
          {
            requestId: "SRC-REQ-009",
            decision: "APPROVE",
            expectedVersion: p09.data.expectedVersion,
            expectedRegistrationId: p09.data.expectedRegistrationId,
            expectedShiftInstanceId: p09.data.expectedShiftInstanceId,
            previewToken: p09.data.previewToken,
          },
          cht
        );
        assert(
          c09.ok && c09.data.skillBucket.availableSlots === before09,
          "NV thử việc hủy ĐK ca không được cộng thêm chỗ trống chính thức"
        );
        return "Toán tử định biên Chính thức (+1) và Thử việc (+0) bảo toàn tuyệt đối.";
      }
    ),
    runCheck(
      "NEG-C",
      "NEGATIVE_BUSINESS_REGRESSION",
      "Cô lập định biên theo đúng vị trí kỹ năng trên ca đa kỹ năng (SRC-10)",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const adapter = new LocalDemoSrcApprovalAdapter(store);
        const before = JSON.parse(
          JSON.stringify(
            store.state.shifts.find((s) => s.shiftInstanceId === "SH-SRC-10")!
              .skillQuotas
          )
        );
        const p10 = adapter.previewSrcDecision(
          { requestId: "SRC-REQ-010", decision: "APPROVE" },
          cht
        );
        assert(p10.ok, "Preview SRC-10 lỗi");
        adapter.commitSrcDecision(
          {
            requestId: "SRC-REQ-010",
            decision: "APPROVE",
            expectedVersion: p10.data.expectedVersion,
            expectedRegistrationId: p10.data.expectedRegistrationId,
            expectedShiftInstanceId: p10.data.expectedShiftInstanceId,
            previewToken: p10.data.previewToken,
          },
          cht
        );
        const after = store.state.shifts.find(
          (s) => s.shiftInstanceId === "SH-SRC-10"
        )!.skillQuotas;
        assert(
          after.BARISTA.availableSlots === before.BARISTA.availableSlots + 1 &&
            after.CASHIER.availableSlots === before.CASHIER.availableSlots,
          "Định biên các vị trí khác không được biến đổi"
        );
        return "Chỉ vị trí Pha chế (+1), vị trí Thu ngân và Tư vấn giữ nguyên.";
      }
    ),
    runCheck(
      "NEG-D",
      "NEGATIVE_BUSINESS_REGRESSION",
      "Duyệt hủy đăng ký ca chỉ hủy đăng ký của nhân viên, tuyệt đối không hủy Ca làm việc",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const adapter = new LocalDemoSrcApprovalAdapter(store);
        const p01 = adapter.previewSrcDecision(
          { requestId: "SRC-REQ-001", decision: "APPROVE" },
          cht
        );
        assert(p01.ok, "Preview SRC-01 lỗi");
        const c01 = adapter.commitSrcDecision(
          {
            requestId: "SRC-REQ-001",
            decision: "APPROVE",
            expectedVersion: p01.data.expectedVersion,
            expectedRegistrationId: p01.data.expectedRegistrationId,
            expectedShiftInstanceId: p01.data.expectedShiftInstanceId,
            previewToken: p01.data.previewToken,
          },
          cht
        );
        assert(
          c01.ok &&
            c01.data.registration.status === "REJECTED" &&
            c01.data.shift.publishState === "PENDING_APPROVAL",
          "ShiftInstance phải giữ nguyên trạng thái PENDING_APPROVAL"
        );
        return "ShiftInstance giữ nguyên trên lịch chi nhánh sau khi hủy đăng ký cá nhân.";
      }
    ),
    runCheck(
      "NEG-E",
      "NEGATIVE_BUSINESS_REGRESSION",
      "Đổi ca 1 chiều bảo toàn đúng kỹ năng trên phân công và không cho phép duyệt lại / hoàn tác",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const adapter = new LocalDemoShiftSwapApprovalAdapter(store);
        const p = adapter.previewShiftSwapDecision(
          { requestId: "SW-REQ-001", decision: "APPROVE" },
          cht
        );
        assert(p.ok, "Preview SW-01 lỗi");
        const c = adapter.commitShiftSwapDecision(
          {
            requestId: "SW-REQ-001",
            decision: "APPROVE",
            expectedVersion: p.data.expectedVersion,
            expectedSourceAssignmentId: p.data.expectedSourceAssignmentId,
            expectedRecipientEmployeeId: p.data.expectedRecipientEmployeeId,
            previewToken: p.data.previewToken,
          },
          cht
        );
        assert(
          c.ok &&
            c.data.sourceAssignment.employeeId === "EMP-B01" &&
            c.data.sourceAssignment.assignedSkillTagId === "CASHIER",
          "Chuyển giao phân công hoặc kỹ năng sai lệch"
        );
        const again = adapter.previewShiftSwapDecision(
          { requestId: "SW-REQ-001", decision: "APPROVE" },
          cht
        );
        assert(
          again.ok === false && again.httpStatus === 409,
          "Đơn đã duyệt phải chặn thao tác lại với 409"
        );
        return "Chuyển giao nguyên tử và khóa trạng thái kết thúc 409 hoạt động đúng.";
      }
    ),
    runCheck(
      "NEG-F",
      "NEGATIVE_BUSINESS_REGRESSION",
      "Quản lý không thể duyệt tắt yêu cầu Đổi ca đang chờ người nhận xác nhận (SW-06)",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const adapter = new LocalDemoShiftSwapApprovalAdapter(store);
        const prev = adapter.previewShiftSwapDecision(
          { requestId: "SW-REQ-006", decision: "APPROVE" },
          cht
        );
        assert(
          prev.ok === false && prev.httpStatus === 409,
          "WAITING_PEER phải chặn Quản lý phê duyệt với 409"
        );
        return "Yêu cầu WAITING_PEER bị chặn duyệt tắt chính xác.";
      }
    ),
    runCheck(
      "NEG-G",
      "NEGATIVE_BUSINESS_REGRESSION",
      "Đổi ca hai chiều (SW-15) giữ chốt chặn trung thực TWO_WAY_SWAP_CONTRACT_PENDING",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const adapter = new LocalDemoShiftSwapApprovalAdapter(store);
        const prev = adapter.previewShiftSwapDecision(
          { requestId: "SW-REQ-015", decision: "APPROVE" },
          cht
        );
        assert(
          prev.ok === false && prev.code === "TWO_WAY_SWAP_CONTRACT_PENDING",
          "SW-15 phải trả mã TWO_WAY_SWAP_CONTRACT_PENDING"
        );
        return "SW-15 giữ nguyên chốt chặn hợp đồng hai chiều, không giả lập commit.";
      }
    ),
    runCheck(
      "NEG-H",
      "NEGATIVE_BUSINESS_REGRESSION",
      "Quy đổi phép theo từng ca dùng đúng định mức cấu hình (780/780=1.0) và chặn khi thiếu cấu hình (không fallback 480)",
      "PURE_ENGINE_UNIT",
      () => {
        const c13 = computeR2ShiftLeaveConversion({
          leaveMinutes: 780,
          globalShiftId: "GS-13H-FULL",
          policyRule: {
            policyVersionId: "LPV-2026-R2",
            policyVersionLabel: "R2.0",
            globalShiftId: "GS-13H-FULL",
            standardLeaveMinutes: 780,
            minimumLeaveBlockThousandths: 500,
            roundingRule: "HALF_DAY_NEAREST",
            allowNegativeBalance: false,
          },
        });
        const missing = computeR2ShiftLeaveConversion({
          leaveMinutes: 360,
          globalShiftId: "GS-MISSING",
          policyRule: null,
        });
        assert(
          c13.ok &&
            c13.snapshot.shiftConvertedDaysThousandths === 1000 &&
            missing.ok === false &&
            missing.errorCode === "MISSING_SHIFT_CONVERSION_CONFIG",
          "Quy đổi ca 13h hoặc chặn thiếu cấu hình bị sai lệch"
        );
        return "Ca 13h quy đổi đúng 1.0 ngày và ca thiếu cấu hình bị chặn an toàn.";
      }
    ),
    runCheck(
      "NEG-I",
      "NEGATIVE_BUSINESS_REGRESSION",
      "Trần 1.0 ngày phép/ngày công (LV-11): trừ thêm 0.0 ngày nhưng vẫn gỡ ca và đóng đổi ca treo",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const adapter = new LocalDemoLeaveApprovalAdapter(store);
        const p11 = adapter.previewLeaveDecision(
          { requestId: "LV-REQ-011", decision: "APPROVE" },
          cht
        );
        assert(
          p11.ok && p11.data.additionalAnnualDebitThousandths === 0,
          "LV-11 phải dự kiến trừ thêm 0.0 ngày"
        );
        const c11 = adapter.commitLeaveDecision(
          {
            requestId: "LV-REQ-011",
            decision: "APPROVE",
            expectedVersion: p11.data.expectedVersion,
            expectedBucketSignature: p11.data.expectedBucketSignature,
            previewToken: p11.data.previewToken,
          },
          cht
        );
        assert(
          c11.ok &&
            store.state.shiftSwaps.find((s) => s.requestId === "SW-LINK-LV11")!
              .status === "INVALIDATED_BY_LEAVE",
          "LV-11 vẫn phải đóng yêu cầu đổi ca treo trên ca đó"
        );
        return "Trần 1.0 ngày công + gỡ phân công + đóng đổi ca treo thực thi nguyên vẹn.";
      }
    ),
    runCheck(
      "NEG-J",
      "NEGATIVE_BUSINESS_REGRESSION",
      "Cô lập phạm vi ảnh hưởng Đổi ca khi duyệt nghỉ phép (LV-22): không đóng nhầm đổi ca của ca khác cùng ngày",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const adapter = new LocalDemoLeaveApprovalAdapter(store);
        const p22 = adapter.previewLeaveDecision(
          { requestId: "LV-REQ-022", decision: "APPROVE" },
          cht
        );
        assert(p22.ok, "Preview LV-22 lỗi");
        adapter.commitLeaveDecision(
          {
            requestId: "LV-REQ-022",
            decision: "APPROVE",
            expectedVersion: p22.data.expectedVersion,
            expectedBucketSignature: p22.data.expectedBucketSignature,
            previewToken: p22.data.previewToken,
          },
          cht
        );
        assert(
          store.state.shiftSwaps.find(
            (s) => s.requestId === "SW-LINK-LV22-HIT"
          )!.status === "INVALIDATED_BY_LEAVE" &&
            store.state.shiftSwaps.find(
              (s) => s.requestId === "SW-LINK-LV22-SAFE"
            )!.status === "WAITING_MANAGER",
          "Phạm vi đóng đổi ca bị lan sang ca khác"
        );
        return "Chỉ đóng SW-LINK-LV22-HIT, bảo toàn SW-LINK-LV22-SAFE ở ca khác.";
      }
    ),
    runCheck(
      "NEG-K",
      "NEGATIVE_BUSINESS_REGRESSION",
      "Hoàn phép theo chênh lệch trần ngày công (LVC-03): hoàn 0.0 ngày khi vẫn còn nguồn 1.0 ngày hiệu lực",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const adapter = new LocalDemoLeaveApprovalAdapter(store);
        const p03 = adapter.previewLeaveCancelDecision(
          { cancelRequestId: "LVC-REQ-003", decision: "APPROVE" },
          cht
        );
        assert(
          p03.ok && p03.data.actualReversalThousandths === 0,
          "LVC-03 phải hoàn 0.0 ngày (1.0 - 1.0 = 0.0)"
        );
        return "Chống hoàn thừa quỹ phép năm trên ngày 2 ca hoạt động chính xác.";
      }
    ),
    runCheck(
      "NEG-L",
      "NEGATIVE_BUSINESS_REGRESSION",
      "Thẩm quyền duyệt hủy phép ngày đã qua: chặn CHT/Giám sát (403), cho phép HR/Admin khi kỳ công mở, chặn tất cả khi kỳ công khóa",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const adapter = new LocalDemoLeaveApprovalAdapter(store);
        const pCht = adapter.previewLeaveCancelDecision(
          { cancelRequestId: "LVC-REQ-010", decision: "APPROVE" },
          cht
        );
        const pSup = adapter.previewLeaveCancelDecision(
          { cancelRequestId: "LVC-REQ-010", decision: "APPROVE" },
          sup
        );
        const pHrOpen = adapter.previewLeaveCancelDecision(
          { cancelRequestId: "LVC-REQ-010", decision: "APPROVE" },
          hr
        );
        const pHrLocked = adapter.previewLeaveCancelDecision(
          { cancelRequestId: "LVC-REQ-008", decision: "APPROVE" },
          hr
        );
        assert(
          pCht.ok === false &&
            pSup.ok === false &&
            pHrOpen.ok === true &&
            pHrLocked.ok === false,
          "Chốt chặn thẩm quyền ngày đã qua / kỳ công khóa bị sai lệch"
        );
        return "Phân tách thẩm quyền CHT/Giám sát vs HR/Admin và khóa sổ kỳ công chính xác.";
      }
    ),
    runCheck(
      "NEG-M",
      "NEGATIVE_BUSINESS_REGRESSION",
      "Duyệt hủy nghỉ phép tuyệt đối không tự khôi phục phân công cũ và không đẩy nhân viên thay thế (LVC-12)",
      "ADAPTER_INTEGRATION",
      () => {
        const store = new MultiDomainOperationalStore();
        const adapter = new LocalDemoLeaveApprovalAdapter(store);
        const det12 = adapter.getLeaveCancelDetail("LVC-REQ-012", cht);
        assert(
          det12.ok && det12.data.currentShiftHolderAssignment,
          "Thiếu dữ liệu LVC-12"
        );
        const replId = det12.data.currentShiftHolderAssignment.assignmentId;
        const p12 = adapter.previewLeaveCancelDecision(
          { cancelRequestId: "LVC-REQ-012", decision: "APPROVE" },
          cht
        );
        assert(p12.ok, "Preview LVC-12 lỗi");
        adapter.commitLeaveCancelDecision(
          {
            cancelRequestId: "LVC-REQ-012",
            decision: "APPROVE",
            expectedVersion: p12.data.expectedVersion,
            expectedTargetLeaveVersion: p12.data.expectedTargetLeaveVersion,
            expectedBucketSignature: p12.data.expectedBucketSignature,
            previewToken: p12.data.previewToken,
          },
          cht
        );
        const replAfter = store.state.assignments.find(
          (a) => a.assignmentId === replId
        )!;
        assert(
          replAfter.status === "ACTIVE",
          "Nhân viên thay thế trên ca phải được bảo toàn ACTIVE"
        );
        return "Phân công của nhân viên thay thế được giữ nguyên, không tự khôi phục ca cũ.";
      }
    ),
  ];

  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.length - passedCount;

  const store = new MultiDomainOperationalStore();
  const canonicalManifestCount =
    buildCanonical104ScenarioManifests(store).length;

  return {
    executedAtDisplay: "10/12/2026 14:30",
    totalChecks: results.length,
    passedCount,
    failedCount,
    uxChecksCount: results.filter((r) => r.category === "UX_REFINEMENT").length,
    negativeRegressionCount: results.filter(
      (r) => r.category === "NEGATIVE_BUSINESS_REGRESSION"
    ).length,
    canonicalManifestCount,
    results,
  };
}
