/**
 * HMK HRM Mobile — MODULE A: Shift Swap Approval Adapter (R1.2)
 * Authority: Core FRS v1.4.4.2 §5.3, UC_M_05, CR-12SEP-01/02, WA-01, WA-02
 *
 * Enforces:
 * - Domain-specific functional permission (canViewShiftSwaps / canApproveShiftSwaps)
 *   + Effective Data Visibility Scope + Self-Approval guard.
 * - One-way voluntary shift transfer (Employee A -> Employee B) on PUBLISHED shift.
 * - Two-way swap is honestly blocked as TWO_WAY_SWAP_CONTRACT_PENDING (SW-15).
 * - Full preview & commit re-validation:
 *   1) WAITING_MANAGER status & peerAccepted === true
 *   2) Source shift PUBLISHED & Payroll Period OPEN
 *   3) Source assignment ACTIVE & still owned by requesterEmployeeId
 *   4) Recipient employee ACTIVE
 *   5) Source branchId in recipient activeWorkingBranchIds
 *   6) Exact transferred assignedSkillTagId in recipient activeSkillTags (no Admin Skill Override)
 *   7) No overlapping ACTIVE assignment on recipient
 *   8) No conflicting PENDING or APPROVED Leave on recipient
 *   9) Time fence satisfied
 *   10) Labor budget warning surfaced without blocking (CR-12SEP-01)
 * - Atomic Approve transfers assignment ownership A -> B preserving assignedSkillTagId; NO Undo Swap.
 */

import type {
  CommitShiftSwapDecisionInput,
  MultiDomainAdapterResult,
  OperationalShiftInstance,
  ShiftInstancePublishState,
  ShiftSwapDecisionPreview,
  ShiftSwapDetailView,
  ShiftSwapEligibilityState,
  ShiftSwapMode,
  ShiftSwapRequest,
  ShiftSwapRequestStatus,
  ShiftSwapValidationCheck,
  SkillTagId,
} from "@/types/managerMultiDomainApproval";
import type { ManagerDemoPersona } from "@/types/managerTicketApproval";
import {
  formatNowVietnamDisplay,
  MultiDomainOperationalStore,
  multiDomainApprovalStore,
} from "@/services/multiDomainApprovalStore";
import {
  formatShiftDisplayParts,
  isWithinInclusiveDateRange,
  matchesViContains,
} from "@/lib/managerFilterUtils";
import { SKILL_TAG_CATALOG } from "@/data/managerMultiDomainDemoData";

export interface ScopedSelectOption {
  value: string;
  label: string;
  subLabel?: string;
  metaLabel?: string;
}

export interface ShiftSwapListFilter {
  /** Legacy single-value fields preserved for R1.2 backward compatibility */
  status?: ShiftSwapRequestStatus | "ALL";
  branchId?: string | "ALL";
  searchQuery?: string;
  /** R1.2.1 10-criteria advanced filter fields */
  requestCodeQuery?: string;
  swapModes?: ShiftSwapMode[];
  shiftInstanceIds?: string[];
  skillTagIds?: SkillTagId[];
  requesterEmployeeIds?: string[];
  recipientEmployeeIds?: string[];
  shiftPublishStates?: ShiftInstancePublishState[];
  branchIds?: string[];
  statuses?: ShiftSwapRequestStatus[];
  submittedDateFrom?: string;
  submittedDateTo?: string;
}

export const DEFAULT_SHIFT_SWAP_FILTER: ShiftSwapListFilter = {
  searchQuery: "",
  requestCodeQuery: "",
  swapModes: [],
  shiftInstanceIds: [],
  skillTagIds: [],
  requesterEmployeeIds: [],
  recipientEmployeeIds: [],
  shiftPublishStates: [],
  branchIds: [],
  statuses: [],
  submittedDateFrom: "",
  submittedDateTo: "",
};

/**
 * Counts active structured criteria inside the Shift Swap filter bottom sheet
 * (excluding inline quick searchQuery).
 */
export function countActiveShiftSwapFilters(
  filter: ShiftSwapListFilter
): number {
  let count = 0;
  if ((filter.requestCodeQuery ?? "").trim()) count += 1;
  if ((filter.swapModes?.length ?? 0) > 0) count += 1;
  if ((filter.shiftInstanceIds?.length ?? 0) > 0) count += 1;
  if ((filter.skillTagIds?.length ?? 0) > 0) count += 1;
  if ((filter.requesterEmployeeIds?.length ?? 0) > 0) count += 1;
  if ((filter.recipientEmployeeIds?.length ?? 0) > 0) count += 1;
  if ((filter.shiftPublishStates?.length ?? 0) > 0) count += 1;
  const hasBranch =
    (filter.branchIds?.length ?? 0) > 0 ||
    Boolean(filter.branchId && filter.branchId !== "ALL");
  if (hasBranch) count += 1;
  const hasStatus =
    (filter.statuses?.length ?? 0) > 0 ||
    Boolean(filter.status && filter.status !== "ALL");
  if (hasStatus) count += 1;
  if ((filter.submittedDateFrom ?? "").trim() || (filter.submittedDateTo ?? "").trim()) {
    count += 1;
  }
  return count;
}

export interface ShiftSwapScopedFilterOptions {
  branches: ScopedSelectOption[];
  shifts: ScopedSelectOption[];
  skills: ScopedSelectOption[];
  requesters: ScopedSelectOption[];
  recipients: ScopedSelectOption[];
}

export interface ShiftSwapListSummary {
  items: ShiftSwapDetailView[];
  counts: {
    waitingManager: number;
    waitingPeer: number;
    approved: number;
    rejected: number;
    closedOrInvalidated: number;
    totalScoped: number;
  };
  filterOptions: ShiftSwapScopedFilterOptions;
}

function intervalsOverlap(
  a: OperationalShiftInstance,
  b: OperationalShiftInstance
): boolean {
  const aStart = Date.parse(a.startDateTimeIso);
  const aEnd = Date.parse(a.endDateTimeIso);
  const bStart = Date.parse(b.startDateTimeIso);
  const bEnd = Date.parse(b.endDateTimeIso);
  return aStart < bEnd && bStart < aEnd;
}

export class LocalDemoShiftSwapApprovalAdapter {
  private store: MultiDomainOperationalStore;

  constructor(store: MultiDomainOperationalStore = multiDomainApprovalStore) {
    this.store = store;
  }

  private assertViewPermission(
    actor: ManagerDemoPersona
  ): MultiDomainAdapterResult<true> {
    if (
      !actor.permission.canAccessManagerWorkspace ||
      !actor.permission.canViewShiftSwaps
    ) {
      return {
        ok: false,
        httpStatus: 403,
        code: "FORBIDDEN_SHIFT_SWAP_VIEW",
        message: "Tài khoản không có quyền truy cập chức năng Duyệt Đổi ca.",
      };
    }
    return { ok: true, data: true };
  }

  private isInScope(branchId: string, actor: ManagerDemoPersona): boolean {
    return actor.dataScope.allowedBranchIds.includes(branchId);
  }

  private buildDetailViewInternal(
    req: ShiftSwapRequest,
    actor: ManagerDemoPersona
  ): ShiftSwapDetailView {
    const shift = this.store.state.shifts.find(
      (s) => s.shiftInstanceId === req.shiftInstanceId
    )!;
    const sourceAssignment = this.store.state.assignments.find(
      (a) => a.assignmentId === req.sourceAssignmentId
    )!;
    const requester = this.store.state.employees.find(
      (e) => e.employeeId === req.requesterEmployeeId
    )!;
    const recipient = this.store.state.employees.find(
      (e) => e.employeeId === req.recipientEmployeeId
    )!;

    const checks: ShiftSwapValidationCheck[] = [];

    const isTwoWay = req.swapMode === "TWO_WAY_EXCHANGE";
    if (isTwoWay) {
      checks.push({
        code: "TWO_WAY_SWAP_CONTRACT_PENDING",
        labelVi: "Chế độ đổi ca",
        passed: false,
        blocking: true,
        detailVi:
          "Đổi ca hai chiều (A ↔ B) đang ở trạng thái TWO_WAY_SWAP_CONTRACT_PENDING — chưa mở duyệt tự động trên R1.2.",
      });
    } else {
      checks.push({
        code: "ONE_WAY_MODE",
        labelVi: "Chế độ chuyển ca một chiều",
        passed: true,
        blocking: false,
        detailVi: "Chuyển nhượng 1 chiều A → B theo đúng chuẩn FRS §5.3.",
      });
    }

    checks.push({
      code: "PEER_ACCEPTED",
      labelVi: "Xác nhận của người nhận ca",
      passed: req.peerAccepted,
      blocking: true,
      detailVi: req.peerAccepted
        ? `Đã xác nhận đồng ý nhận ca (${req.peerAcceptedAtDisplay ?? "Đã ghi nhận"}).`
        : "Người nhận ca chưa xác nhận đồng ý (Chờ đồng nghiệp).",
    });

    const shiftPublished = shift.publishState === "PUBLISHED";
    checks.push({
      code: "SHIFT_PUBLISHED",
      labelVi: "Trạng thái phát hành ca",
      passed: shiftPublished,
      blocking: true,
      detailVi: shiftPublished
        ? "Ca nguồn đã Phát hành (PUBLISHED)."
        : "Ca nguồn chưa phát hành; không áp dụng đổi ca.",
    });

    const periodOpen = shift.payrollPeriodStatus === "OPEN";
    checks.push({
      code: "PAYROLL_OPEN",
      labelVi: "Trạng thái kỳ công",
      passed: periodOpen,
      blocking: true,
      detailVi: periodOpen
        ? `${shift.payrollPeriodLabel} đang Mở.`
        : `${shift.payrollPeriodLabel} đã Khóa sổ.`,
    });

    const assignmentOwnedByRequester =
      req.status === "APPROVED"
        ? sourceAssignment.employeeId === req.recipientEmployeeId
        : sourceAssignment.status === "ACTIVE" &&
          sourceAssignment.employeeId === req.requesterEmployeeId;
    checks.push({
      code: "SOURCE_ASSIGNMENT_VALID",
      labelVi: "Quyền sở hữu phân công nguồn",
      passed: assignmentOwnedByRequester,
      blocking: true,
      detailVi: assignmentOwnedByRequester
        ? `Phân công ${sourceAssignment.assignmentId} (${sourceAssignment.assignedSkillLabelVi}) hợp lệ.`
        : `Phân công nguồn không còn thuộc ${requester.employeeName} hoặc đã bị gỡ bởi đơn nghỉ phép.`,
    });

    const recipientActive = recipient.status === "ACTIVE";
    checks.push({
      code: "RECIPIENT_ACTIVE",
      labelVi: "Trạng thái làm việc người nhận",
      passed: recipientActive,
      blocking: true,
      detailVi: recipientActive
        ? `${recipient.employeeName} đang hoạt động (ACTIVE).`
        : `${recipient.employeeName} không còn ở trạng thái làm việc (INACTIVE).`,
    });

    const branchMatch = recipient.activeWorkingBranchIds.includes(shift.branchId);
    checks.push({
      code: "RECIPIENT_BRANCH",
      labelVi: "Chi nhánh làm việc hợp lệ",
      passed: branchMatch,
      blocking: true,
      detailVi: branchMatch
        ? `${recipient.employeeName} được phân công làm việc tại ${shift.branchName}.`
        : `${recipient.employeeName} không có ${shift.branchName} trong danh sách chi nhánh làm việc (${recipient.activeWorkingBranchNames.join(", ")}).`,
    });

    const exactSkillMatch = recipient.activeSkillTags.includes(
      sourceAssignment.assignedSkillTagId
    );
    const recipientSkillsLabelVi = recipient.activeSkillTags
      .map((tagId) => SKILL_TAG_CATALOG[tagId]?.labelVi ?? tagId)
      .join(", ");
    checks.push({
      code: "RECIPIENT_EXACT_SKILL",
      labelVi: `Kỹ năng bắt buộc (${sourceAssignment.assignedSkillLabelVi})`,
      passed: exactSkillMatch,
      blocking: true,
      detailVi: exactSkillMatch
        ? `${recipient.employeeName} có đúng kỹ năng ${sourceAssignment.assignedSkillLabelVi} của ca chuyển nhượng.`
        : `${recipient.employeeName} chưa có kỹ năng ${sourceAssignment.assignedSkillLabelVi} (hiện có: ${recipientSkillsLabelVi || "Chưa gán"}; không hỗ trợ ngoại lệ bỏ qua kỹ năng).`,
    });

    // Overlap check on recipient
    const overlappingAsg = this.store.state.assignments.find((a) => {
      if (a.assignmentId === sourceAssignment.assignmentId) return false;
      if (a.employeeId !== recipient.employeeId || a.status !== "ACTIVE") {
        return false;
      }
      const otherShift = this.store.state.shifts.find(
        (s) => s.shiftInstanceId === a.shiftInstanceId
      );
      return otherShift ? intervalsOverlap(shift, otherShift) : false;
    });
    checks.push({
      code: "NO_SCHEDULE_OVERLAP",
      labelVi: "Không trùng lịch phân công",
      passed: !overlappingAsg,
      blocking: true,
      detailVi: !overlappingAsg
        ? "Người nhận không có ca phân công trùng khung giờ."
        : `Người nhận đang có phân công trùng giờ (${overlappingAsg.assignmentId}).`,
    });

    // Conflicting Pending/Approved Leave on recipient
    const conflictingLeave = this.store.state.leaveRequests.find((lv) => {
      if (lv.employeeId !== recipient.employeeId) return false;
      if (lv.status !== "PENDING" && lv.status !== "APPROVED") return false;
      if (lv.shiftInstanceId === shift.shiftInstanceId) return true;
      const lvShift = this.store.state.shifts.find(
        (s) => s.shiftInstanceId === lv.shiftInstanceId
      );
      return lvShift ? intervalsOverlap(shift, lvShift) : false;
    });
    checks.push({
      code: "NO_CONFLICTING_LEAVE",
      labelVi: "Không trùng đơn nghỉ phép",
      passed: !conflictingLeave,
      blocking: true,
      detailVi: !conflictingLeave
        ? "Người nhận không có đơn nghỉ phép Chờ duyệt / Đã duyệt trùng khung giờ."
        : `Người nhận đang có đơn nghỉ phép ${conflictingLeave.requestCode} (${conflictingLeave.status}) trùng khung giờ.`,
    });

    checks.push({
      code: "TIME_FENCE",
      labelVi: "Mốc thời gian khóa đổi ca",
      passed: req.timeFenceSatisfied,
      blocking: true,
      detailVi: req.timeFenceSatisfied
        ? `Trong thời hạn cho phép (${req.timeFenceDeadlineDisplay}).`
        : req.timeFenceDeadlineDisplay,
    });

    if (req.laborBudgetExceededAtBranch) {
      checks.push({
        code: "CR_12SEP_01_LABOR_BUDGET_BYPASS",
        labelVi: "Ngân sách giờ công (CR-12SEP-01)",
        passed: true,
        blocking: false,
        detailVi:
          "Chi nhánh đang vượt ngưỡng cảnh báo Ngân sách giờ công; theo CR-12SEP-01 đổi ca ngang hàng được phép bỏ qua cảnh báo ngân sách (vẫn giữ nguyên kiểm tra Chi nhánh/Kỹ năng/Trùng lịch/Nghỉ phép).",
      });
    }

    let eligibilityState: ShiftSwapEligibilityState = "ELIGIBLE";
    let eligibilitySummaryVi = "Đủ điều kiện phê duyệt chuyển nhượng ca.";
    const failedBlocking = checks.filter((c) => c.blocking && !c.passed);

    if (isTwoWay) {
      eligibilityState = "CONTRACT_UNVERIFIED";
      eligibilitySummaryVi =
        "Chưa xác định hợp đồng đổi ca hai chiều (TWO_WAY_SWAP_CONTRACT_PENDING).";
    } else if (failedBlocking.length > 0) {
      eligibilityState = "INELIGIBLE";
      eligibilitySummaryVi = failedBlocking[0].detailVi;
    }

    const isSelf =
      actor.employeeId === req.requesterEmployeeId ||
      actor.employeeId === req.recipientEmployeeId;
    let actionBlockReasonVi: string | null = null;
    if (req.status !== "WAITING_MANAGER") {
      actionBlockReasonVi =
        req.status === "WAITING_PEER"
          ? "Yêu cầu đang chờ người nhận ca xác nhận đồng ý; Quản lý chưa thể xử lý."
          : "Yêu cầu đã ở trạng thái kết thúc (chỉ đọc).";
    } else if (!actor.permission.canApproveShiftSwaps) {
      actionBlockReasonVi =
        "Tài khoản chỉ có quyền xem Đổi ca, không có quyền phê duyệt / từ chối.";
    } else if (!this.isInScope(req.branchId, actor)) {
      actionBlockReasonVi = "Yêu cầu nằm ngoài phạm vi chi nhánh được phân quyền.";
    } else if (isSelf) {
      actionBlockReasonVi =
        "Quản lý không được tự phê duyệt hoặc từ chối yêu cầu đổi ca của chính mình.";
    } else if (!periodOpen) {
      actionBlockReasonVi = "Kỳ công của ca làm việc đã khóa sổ.";
    }

    return {
      request: req,
      shift,
      sourceAssignment,
      requester,
      recipient,
      eligibilityState,
      eligibilitySummaryVi,
      validationChecks: checks,
      canManagerAct: actionBlockReasonVi === null,
      actionBlockReasonVi,
    };
  }

  public listShiftSwaps(
    actor: ManagerDemoPersona,
    filter: ShiftSwapListFilter = {}
  ): MultiDomainAdapterResult<ShiftSwapListSummary> {
    const perm = this.assertViewPermission(actor);
    if (perm.ok === false) return perm;

    const scoped = this.store.state.shiftSwaps
      .filter((r) => this.isInScope(r.branchId, actor))
      .map((r) => this.buildDetailViewInternal(r, actor));

    const counts = {
      waitingManager: scoped.filter((x) => x.request.status === "WAITING_MANAGER").length,
      waitingPeer: scoped.filter((x) => x.request.status === "WAITING_PEER").length,
      approved: scoped.filter((x) => x.request.status === "APPROVED").length,
      rejected: scoped.filter((x) => x.request.status === "REJECTED").length,
      closedOrInvalidated: scoped.filter((x) =>
        ["CANCELLED", "EXPIRED", "INVALIDATED_BY_LEAVE"].includes(x.request.status)
      ).length,
      totalScoped: scoped.length,
    };

    // Build filterOptions strictly from authorized Effective Data Scope
    const branchOptions: ScopedSelectOption[] = actor.dataScope.allowedBranchIds.map(
      (id, idx) => ({
        value: id,
        label: actor.dataScope.allowedBranchNames[idx] ?? id,
      })
    );

    const shiftMap = new Map<string, ScopedSelectOption>();
    const requesterMap = new Map<string, ScopedSelectOption>();
    const recipientMap = new Map<string, ScopedSelectOption>();

    for (const item of scoped) {
      if (!shiftMap.has(item.shift.shiftInstanceId)) {
        const shiftParts = formatShiftDisplayParts(item.shift);
        shiftMap.set(item.shift.shiftInstanceId, {
          value: item.shift.shiftInstanceId,
          label: shiftParts.cleanShiftName,
          subLabel: shiftParts.hasTemplateScheduleMismatch
            ? `${item.shift.businessWorkDate} · Giờ làm việc: ${shiftParts.actualTimeRange} (mẫu ${shiftParts.embeddedTemplateRange})`
            : `${item.shift.businessWorkDate} · ${shiftParts.actualTimeRange}`,
          metaLabel: `${item.shift.branchName} · ${item.shift.shiftCode}`,
        });
      }
      if (!requesterMap.has(item.requester.employeeId)) {
        requesterMap.set(item.requester.employeeId, {
          value: item.requester.employeeId,
          label: `${item.requester.employeeName} (${item.requester.employeeCode})`,
          subLabel: item.requester.primaryBranchName,
        });
      }
      if (!recipientMap.has(item.recipient.employeeId)) {
        recipientMap.set(item.recipient.employeeId, {
          value: item.recipient.employeeId,
          label: `${item.recipient.employeeName} (${item.recipient.employeeCode})`,
          subLabel: item.recipient.primaryBranchName,
        });
      }
    }

    const filterOptions: ShiftSwapScopedFilterOptions = {
      branches: branchOptions,
      shifts: Array.from(shiftMap.values()),
      skills: Object.values(SKILL_TAG_CATALOG).map((sk) => ({
        value: sk.id,
        label: sk.labelVi,
      })),
      requesters: Array.from(requesterMap.values()),
      recipients: Array.from(recipientMap.values()),
    };

    const filtered = scoped.filter((item) => {
      // 01. Mã đổi ca
      if (
        filter.requestCodeQuery &&
        !matchesViContains(item.request.requestCode, filter.requestCodeQuery)
      ) {
        return false;
      }

      // 02. Loại yêu cầu
      if (
        filter.swapModes &&
        filter.swapModes.length > 0 &&
        !filter.swapModes.includes(item.request.swapMode)
      ) {
        return false;
      }

      // 03. Ca làm việc (stable shiftInstanceId)
      if (
        filter.shiftInstanceIds &&
        filter.shiftInstanceIds.length > 0 &&
        !filter.shiftInstanceIds.includes(item.shift.shiftInstanceId)
      ) {
        return false;
      }

      // 04. Kỹ năng làm việc (strictly request transferredSkillTagId / sourceAssignment assignedSkillTagId)
      if (
        filter.skillTagIds &&
        filter.skillTagIds.length > 0 &&
        !filter.skillTagIds.includes(item.request.transferredSkillTagId)
      ) {
        return false;
      }

      // 05. Người nhường ca
      if (
        filter.requesterEmployeeIds &&
        filter.requesterEmployeeIds.length > 0 &&
        !filter.requesterEmployeeIds.includes(item.request.requesterEmployeeId)
      ) {
        return false;
      }

      // 06. Người nhận ca
      if (
        filter.recipientEmployeeIds &&
        filter.recipientEmployeeIds.length > 0 &&
        !filter.recipientEmployeeIds.includes(item.request.recipientEmployeeId)
      ) {
        return false;
      }

      // 07. Trạng thái ca làm việc
      if (
        filter.shiftPublishStates &&
        filter.shiftPublishStates.length > 0 &&
        !filter.shiftPublishStates.includes(item.shift.publishState)
      ) {
        return false;
      }

      // 08. Chi nhánh (multi-select OR legacy single branchId)
      if (
        filter.branchIds &&
        filter.branchIds.length > 0 &&
        !filter.branchIds.includes(item.request.branchId)
      ) {
        return false;
      }
      if (
        filter.branchId &&
        filter.branchId !== "ALL" &&
        item.request.branchId !== filter.branchId
      ) {
        return false;
      }

      // 09. Trạng thái yêu cầu (multi-select OR legacy single status)
      if (
        filter.statuses &&
        filter.statuses.length > 0 &&
        !filter.statuses.includes(item.request.status)
      ) {
        return false;
      }
      if (
        filter.status &&
        filter.status !== "ALL" &&
        item.request.status !== filter.status
      ) {
        return false;
      }

      // 10. Thời gian gửi (strictly request.submittedAtDisplay, NOT shift workDate)
      if (
        !isWithinInclusiveDateRange(
          item.request.submittedAtDisplay,
          filter.submittedDateFrom,
          filter.submittedDateTo
        )
      ) {
        return false;
      }

      // Quick search (accent-insensitive)
      if (filter.searchQuery && filter.searchQuery.trim()) {
        const hay = [
          item.request.requestCode,
          item.request.scenarioCode ?? "",
          item.requester.employeeName,
          item.requester.employeeCode,
          item.recipient.employeeName,
          item.recipient.employeeCode,
          item.shift.shiftName,
          item.shift.shiftCode,
          item.request.transferredSkillLabelVi,
          item.request.employeeReason,
        ].join(" ");
        if (!matchesViContains(hay, filter.searchQuery)) {
          return false;
        }
      }

      return true;
    });

    return { ok: true, data: { items: filtered, counts, filterOptions } };
  }

  public getShiftSwapDetail(
    requestId: string,
    actor: ManagerDemoPersona
  ): MultiDomainAdapterResult<ShiftSwapDetailView> {
    const perm = this.assertViewPermission(actor);
    if (perm.ok === false) return perm;

    const req = this.store.state.shiftSwaps.find((r) => r.requestId === requestId);
    if (!req) {
      return {
        ok: false,
        httpStatus: 404,
        code: "SHIFT_SWAP_NOT_FOUND",
        message: `Không tìm thấy yêu cầu đổi ca ${requestId}.`,
      };
    }
    if (!this.isInScope(req.branchId, actor)) {
      return {
        ok: false,
        httpStatus: 403,
        code: "OUT_OF_DATA_SCOPE",
        message: `Chi nhánh ${req.branchName} nằm ngoài phạm vi quản lý được phân quyền.`,
      };
    }

    this.store.ensureBaselineCaptured(req.requestId);
    if (req.scenarioCode) {
      this.store.ensureBaselineCaptured(req.scenarioCode);
    }
    return { ok: true, data: this.buildDetailViewInternal(req, actor) };
  }

  public previewShiftSwapDecision(
    input: { requestId: string; decision: "APPROVE" | "REJECT" },
    actor: ManagerDemoPersona
  ): MultiDomainAdapterResult<ShiftSwapDecisionPreview> {
    const detRes = this.getShiftSwapDetail(input.requestId, actor);
    if (detRes.ok === false) return detRes;
    const det = detRes.data;

    if (!actor.permission.canApproveShiftSwaps) {
      return {
        ok: false,
        httpStatus: 403,
        code: "FORBIDDEN_SHIFT_SWAP_APPROVE",
        message: "Tài khoản không có quyền phê duyệt / từ chối Đổi ca.",
      };
    }
    if (
      actor.employeeId === det.request.requesterEmployeeId ||
      actor.employeeId === det.request.recipientEmployeeId
    ) {
      return {
        ok: false,
        httpStatus: 422,
        code: "SELF_APPROVAL_FORBIDDEN",
        message: "Quản lý không được tự xử lý yêu cầu đổi ca liên quan trực tiếp đến mình.",
      };
    }
    if (det.request.status !== "WAITING_MANAGER") {
      return {
        ok: false,
        httpStatus: 409,
        code: "SWAP_NOT_ACTIONABLE",
        message:
          det.actionBlockReasonVi ??
          `Yêu cầu đang ở trạng thái ${det.request.status}, không thể xử lý.`,
      };
    }
    if (det.shift.payrollPeriodStatus !== "OPEN") {
      return {
        ok: false,
        httpStatus: 422,
        code: "PAYROLL_PERIOD_LOCKED",
        message: "Kỳ công đã khóa sổ, không thể phê duyệt hoặc từ chối đổi ca.",
      };
    }

    if (input.decision === "APPROVE") {
      if (det.request.swapMode === "TWO_WAY_EXCHANGE") {
        return {
          ok: false,
          httpStatus: 422,
          code: "TWO_WAY_SWAP_CONTRACT_PENDING",
          message:
            "Đổi ca hai chiều đang chờ xác nhận hợp đồng backend (TWO_WAY_SWAP_CONTRACT_PENDING); không thực hiện chuyển ca giả định.",
        };
      }
      if (det.eligibilityState !== "ELIGIBLE") {
        return {
          ok: false,
          httpStatus: 422,
          code: "SWAP_INELIGIBLE",
          message: det.eligibilitySummaryVi,
        };
      }
    }

    const warningsVi: string[] = [];
    if (det.request.laborBudgetExceededAtBranch) {
      warningsVi.push(
        "Chi nhánh đang vượt ngưỡng cảnh báo Ngân sách giờ công (CR-12SEP-01: được phép tiếp tục duyệt đổi ca ngang hàng)."
      );
    }

    const previewToken = `SWP::${det.request.requestId}::v${det.request.version}::${det.sourceAssignment.assignmentId}::${det.sourceAssignment.employeeId}->${det.recipient.employeeId}::${input.decision}`;

    return {
      ok: true,
      data: {
        requestId: det.request.requestId,
        decision: input.decision,
        expectedVersion: det.request.version,
        expectedSourceAssignmentId: det.sourceAssignment.assignmentId,
        expectedRecipientEmployeeId: det.recipient.employeeId,
        previewToken,
        shiftSummaryVi: `${det.shift.shiftName} · ${det.shift.businessWorkDate} · ${det.shift.branchName}`,
        transferSummaryVi:
          input.decision === "APPROVE"
            ? `Chuyển phân công từ ${det.requester.employeeName} (${det.requester.employeeCode}) sang ${det.recipient.employeeName} (${det.recipient.employeeCode})`
            : `Giữ nguyên phân công hiện tại cho ${det.requester.employeeName} (${det.requester.employeeCode})`,
        skillPreservedLabelVi: `Giữ nguyên vị trí kỹ năng: ${det.sourceAssignment.assignedSkillLabelVi}`,
        warningsVi,
        irreversibleNoticeVi:
          input.decision === "APPROVE"
            ? "Sau khi duyệt đổi ca, phân công được chuyển chính thức sang người nhận. Hệ thống không có thao tác Hoàn tác đổi ca (Undo Swap)."
            : "Yêu cầu đổi ca sẽ chuyển sang Đã từ chối; lịch phân công của người nhường ca không thay đổi.",
      },
    };
  }

  public commitShiftSwapDecision(
    input: CommitShiftSwapDecisionInput,
    actor: ManagerDemoPersona
  ): MultiDomainAdapterResult<ShiftSwapDetailView> {
    // Enforce RBAC/Scope/Self-approval BEFORE checking simulated conflict flags
    const detRes = this.getShiftSwapDetail(input.requestId, actor);
    if (detRes.ok === false) return detRes;
    const det = detRes.data;

    if (!actor.permission.canApproveShiftSwaps) {
      return {
        ok: false,
        httpStatus: 403,
        code: "FORBIDDEN_SHIFT_SWAP_APPROVE",
        message: "Tài khoản không có quyền phê duyệt / từ chối Đổi ca.",
      };
    }
    if (
      actor.employeeId === det.request.requesterEmployeeId ||
      actor.employeeId === det.request.recipientEmployeeId
    ) {
      return {
        ok: false,
        httpStatus: 422,
        code: "SELF_APPROVAL_FORBIDDEN",
        message: "Quản lý không được tự xử lý yêu cầu đổi ca của chính mình.",
      };
    }

    if (this.store.qcNextCommitSimulatedError) {
      const sim = this.store.qcNextCommitSimulatedError;
      this.store.qcNextCommitSimulatedError = null;
      return {
        ok: false,
        httpStatus: sim.httpStatus,
        code: sim.code,
        message: sim.message,
      };
    }

    if (det.request.version !== input.expectedVersion) {
      return {
        ok: false,
        httpStatus: 409,
        code: "STALE_VERSION_CONFLICT",
        message: `Dữ liệu yêu cầu đổi ca đã thay đổi (phiên bản hiện tại v${det.request.version} ≠ v${input.expectedVersion}). Vui lòng tải lại trước khi xử lý.`,
      };
    }

    // Re-run full preview validation to guarantee strict preview -> commit parity
    const rePreview = this.previewShiftSwapDecision(
      { requestId: input.requestId, decision: input.decision },
      actor
    );
    if (rePreview.ok === false) return rePreview;

    if (
      rePreview.data.previewToken !== input.previewToken ||
      det.sourceAssignment.assignmentId !== input.expectedSourceAssignmentId ||
      det.recipient.employeeId !== input.expectedRecipientEmployeeId
    ) {
      return {
        ok: false,
        httpStatus: 409,
        code: "PREVIEW_CONTEXT_MISMATCH",
        message:
          "Ngữ cảnh xem trước không còn khớp với phân công nguồn hoặc người nhận hiện tại.",
      };
    }

    const note = (input.managerNote ?? "").trim();
    if (input.decision === "REJECT" && note.length < 3) {
      return {
        ok: false,
        httpStatus: 422,
        code: "REJECT_REASON_REQUIRED",
        message: "Vui lòng nhập lý do từ chối đổi ca (tối thiểu 3 ký tự).",
      };
    }

    const nowVi = formatNowVietnamDisplay();
    const req = det.request;
    const asg = det.sourceAssignment;

    if (input.decision === "APPROVE") {
      asg.employeeId = det.recipient.employeeId;
      asg.assignedAtDisplay = nowVi;
      asg.sourceNote = `Chuyển nhượng từ ${det.requester.employeeName} qua ${req.requestCode}`;
      req.status = "APPROVED";
      req.version += 1;
      req.managerDecisionNote = note || null;
      req.decidedByName = actor.displayName;
      req.decidedByRole = actor.permission.roleLabel;
      req.decidedAtDisplay = nowVi;
      req.auditTrail.push({
        eventId: `AUD-${req.requestId}-${req.version}`,
        atDisplay: nowVi,
        actorName: actor.displayName,
        actorRole: actor.permission.roleLabel,
        actionLabelVi: "Đã duyệt đổi ca",
        detailVi: `Chuyển phân công ${asg.assignmentId} (${asg.assignedSkillLabelVi}) từ ${det.requester.employeeName} sang ${det.recipient.employeeName}.${note ? ` Ghi chú: ${note}` : ""}`,
        tone: "SUCCESS",
      });
    } else {
      req.status = "REJECTED";
      req.version += 1;
      req.managerDecisionNote = note;
      req.decidedByName = actor.displayName;
      req.decidedByRole = actor.permission.roleLabel;
      req.decidedAtDisplay = nowVi;
      req.auditTrail.push({
        eventId: `AUD-${req.requestId}-${req.version}`,
        atDisplay: nowVi,
        actorName: actor.displayName,
        actorRole: actor.permission.roleLabel,
        actionLabelVi: "Từ chối đổi ca",
        detailVi: `Giữ nguyên phân công cho ${det.requester.employeeName}. Lý do: ${note}`,
        tone: "DANGER",
      });
    }

    this.store.recordPostMutationSnapshot(req.requestId);
    if (req.scenarioCode) {
      this.store.recordPostMutationSnapshot(req.scenarioCode);
    }

    return { ok: true, data: this.buildDetailViewInternal(req, actor) };
  }
}

export const shiftSwapApprovalAdapter = new LocalDemoShiftSwapApprovalAdapter();
