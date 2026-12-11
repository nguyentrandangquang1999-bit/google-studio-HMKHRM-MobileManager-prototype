/**
 * HMK HRM Mobile — MODULE B: Shift Registration Cancellation Approval Adapter (R1.2)
 * Authority: Core FRS v1.4.4.2 §5.1.1, §5.1.2, DOC-RULE-35, BR-SRC-01..07,
 *            VAL-SRC-01..07, VAL-SRC-WD-01..05, WA-03, WA-04
 *
 * Enforces:
 * - Cancels Employee's ShiftRegistration, NEVER cancels the entire ShiftInstance.
 * - Mandatory distinction copy: "Chỉ hủy đăng ký ca của nhân viên, không hủy ca làm việc".
 * - 4 distinct mutually exclusive terminal outcomes from PENDING:
 *   1) APPROVED ("Đã duyệt hủy"): Registration -> REJECTED; Official held slot released (+1 availableSlots for exact requestedSkillTagId); Probation employee does NOT increment availableSlots; ShiftInstance stays PENDING_APPROVAL.
 *   2) REJECTED ("Từ chối yêu cầu"): Registration stays PENDING; slot remains held.
 *   3) WITHDRAWN ("NV đã thu hồi"): Employee withdrew before Manager processed; never mapped to REJECTED; resubmission creates a new Ticket ID.
 *   4) AUTO_REJECTED ("Tự động đóng"): System auto-closed (Shift PUBLISHED or Registration already approved into Assignment — existing Assignment never rolled back).
 */

import type {
  CommitSrcDecisionInput,
  MultiDomainAdapterResult,
  ShiftRegistrationCancellationRequest,
  SrcDecisionPreview,
  SrcDetailView,
  SrcRequestStatus,
  SrcValidationCheck,
} from "@/types/managerMultiDomainApproval";
import type { ManagerDemoPersona } from "@/types/managerTicketApproval";
import {
  formatNowVietnamDisplay,
  MultiDomainOperationalStore,
  multiDomainApprovalStore,
} from "@/services/multiDomainApprovalStore";
import {
  isWithinInclusiveDateRange,
  matchesViContains,
} from "@/lib/managerFilterUtils";
import type { ScopedSelectOption } from "@/services/shiftSwapApprovalAdapter";

export const MANDATORY_SRC_DISTINCTION_COPY_VI =
  "Chỉ hủy đăng ký ca của nhân viên, không hủy ca làm việc";

export interface SrcListFilter {
  /** Legacy single-value fields preserved for R1.2 backward compatibility */
  status?: SrcRequestStatus | "ALL";
  branchId?: string | "ALL";
  searchQuery?: string;
  /** R1.2.1 6-criteria advanced filter fields */
  requestCodeQuery?: string;
  employeeIds?: string[];
  reasonQuery?: string;
  statuses?: SrcRequestStatus[];
  submittedDateFrom?: string;
  submittedDateTo?: string;
  branchIds?: string[];
}

export const DEFAULT_SRC_FILTER: SrcListFilter = {
  searchQuery: "",
  requestCodeQuery: "",
  employeeIds: [],
  reasonQuery: "",
  statuses: [],
  submittedDateFrom: "",
  submittedDateTo: "",
  branchIds: [],
};

/**
 * Counts active structured criteria inside the SRC filter bottom sheet
 * (excluding inline quick searchQuery).
 */
export function countActiveSrcFilters(filter: SrcListFilter): number {
  let count = 0;
  if ((filter.requestCodeQuery ?? "").trim()) count += 1;
  if ((filter.employeeIds?.length ?? 0) > 0) count += 1;
  if ((filter.reasonQuery ?? "").trim()) count += 1;
  const hasStatus =
    (filter.statuses?.length ?? 0) > 0 ||
    Boolean(filter.status && filter.status !== "ALL");
  if (hasStatus) count += 1;
  if ((filter.submittedDateFrom ?? "").trim() || (filter.submittedDateTo ?? "").trim()) {
    count += 1;
  }
  const hasBranch =
    (filter.branchIds?.length ?? 0) > 0 ||
    Boolean(filter.branchId && filter.branchId !== "ALL");
  if (hasBranch) count += 1;
  return count;
}

export interface SrcScopedFilterOptions {
  branches: ScopedSelectOption[];
  employees: ScopedSelectOption[];
}

export interface SrcListSummary {
  items: SrcDetailView[];
  counts: {
    pending: number;
    approved: number;
    rejected: number;
    withdrawn: number;
    autoRejected: number;
    totalScoped: number;
  };
  filterOptions: SrcScopedFilterOptions;
}

export class LocalDemoSrcApprovalAdapter {
  private store: MultiDomainOperationalStore;

  constructor(store: MultiDomainOperationalStore = multiDomainApprovalStore) {
    this.store = store;
  }

  private assertViewPermission(
    actor: ManagerDemoPersona
  ): MultiDomainAdapterResult<true> {
    if (
      !actor.permission.canAccessManagerWorkspace ||
      !actor.permission.canViewShiftRegistrationCancellations
    ) {
      return {
        ok: false,
        httpStatus: 403,
        code: "FORBIDDEN_SRC_VIEW",
        message: "Tài khoản không có quyền truy cập chức năng Hủy đăng ký ca.",
      };
    }
    return { ok: true, data: true };
  }

  private isInScope(branchId: string, actor: ManagerDemoPersona): boolean {
    return actor.dataScope.allowedBranchIds.includes(branchId);
  }

  private buildDetailViewInternal(
    req: ShiftRegistrationCancellationRequest,
    actor: ManagerDemoPersona
  ): SrcDetailView {
    const shift = this.store.state.shifts.find(
      (s) => s.shiftInstanceId === req.shiftInstanceId
    )!;
    const registration = this.store.state.registrations.find(
      (r) => r.registrationId === req.registrationId
    )!;
    const employee = this.store.state.employees.find(
      (e) => e.employeeId === req.employeeId
    )!;
    const skillBucket = shift.skillQuotas[req.requestedSkillTagId];

    const checks: SrcValidationCheck[] = [
      {
        code: "VAL_SRC_SHIFT_PENDING_APPROVAL",
        labelVi: "Trạng thái Ca làm việc",
        passed: shift.publishState === "PENDING_APPROVAL",
        detailVi:
          shift.publishState === "PENDING_APPROVAL"
            ? "Ca đang ở giai đoạn Chờ xếp lịch / Chờ phát hành (PENDING_APPROVAL)."
            : "Ca đã Phát hành (PUBLISHED); yêu cầu hủy đăng ký không còn hiệu lực xử lý.",
      },
      {
        code: "VAL_SRC_REGISTRATION_PENDING",
        labelVi: "Trạng thái Đăng ký ca gốc",
        passed:
          req.status === "APPROVED"
            ? registration.status === "REJECTED"
            : registration.status === "PENDING",
        detailVi:
          registration.status === "PENDING"
            ? `Đăng ký ${registration.registrationId} đang Chờ duyệt xếp lịch.`
            : registration.status === "APPROVED"
            ? `Đăng ký đã được duyệt thành Phân công (${registration.linkedAssignmentId ?? "Assignment"}).`
            : "Đăng ký đã được hủy theo quyết định trước đó.",
      },
      {
        code: "VAL_SRC_CUTOFF",
        labelVi: "Mốc thời hạn gửi yêu cầu",
        passed: req.cutoffSatisfied,
        detailVi: req.cutoffDeadlineDisplay,
      },
      {
        code: "VAL_SRC_PROVENANCE",
        labelVi: "Nguồn gốc đăng ký",
        passed: true,
        detailVi:
          registration.origin === "RECURRING_SHIFT"
            ? `Sinh từ Lịch định kỳ (${registration.recurringSeriesId ?? "RECURRING_SHIFT"}) — chỉ hủy buổi ca đơn lẻ này, giữ nguyên chuỗi định kỳ.`
            : "Đăng ký ca chủ động của nhân viên.",
      },
    ];

    const isOfficialConsuming =
      employee.employmentStage === "OFFICIAL" &&
      registration.consumedOfficialQuotaSlot;
    const slotImpactSummaryVi = isOfficialConsuming
      ? `Nhân viên Chính thức: nếu Duyệt hủy sẽ hoàn trả +1 slot trống cho vị trí ${skillBucket.skillLabelVi} (${skillBucket.availableSlots} → ${Math.min(
          skillBucket.totalQuota,
          skillBucket.availableSlots + 1
        )}/${skillBucket.totalQuota}).`
      : `Nhân viên Thử việc (không chiếm slot chính thức): nếu Duyệt hủy sẽ rút khỏi danh sách chờ duyệt thử việc, giữ nguyên số slot trống vị trí ${skillBucket.skillLabelVi} (${skillBucket.availableSlots}/${skillBucket.totalQuota}).`;

    let actionBlockReasonVi: string | null = null;
    if (req.status !== "PENDING") {
      actionBlockReasonVi =
        req.status === "WITHDRAWN"
          ? "Nhân viên đã thu hồi yêu cầu hủy đăng ký ca (chỉ đọc)."
          : req.status === "AUTO_REJECTED"
          ? req.autoRejectedReasonVi ?? "Hệ thống đã tự động đóng yêu cầu (chỉ đọc)."
          : "Yêu cầu đã được xử lý kết thúc (chỉ đọc).";
    } else if (!actor.permission.canApproveShiftRegistrationCancellations) {
      actionBlockReasonVi =
        "Tài khoản chỉ có quyền xem, không có quyền phê duyệt / từ chối Hủy đăng ký ca.";
    } else if (!this.isInScope(req.branchId, actor)) {
      actionBlockReasonVi = "Yêu cầu nằm ngoài phạm vi chi nhánh được phân quyền.";
    } else if (actor.employeeId === req.employeeId) {
      actionBlockReasonVi =
        "Quản lý không được tự phê duyệt yêu cầu hủy đăng ký ca của chính mình.";
    } else if (shift.payrollPeriodStatus !== "OPEN") {
      actionBlockReasonVi = "Kỳ công đã khóa sổ.";
    } else if (shift.publishState !== "PENDING_APPROVAL") {
      actionBlockReasonVi =
        "Ca làm việc đã Phát hành (PUBLISHED); yêu cầu hủy đăng ký không thể duyệt.";
    } else if (registration.status !== "PENDING") {
      actionBlockReasonVi =
        "Đăng ký ca gốc không còn ở trạng thái Chờ duyệt xếp lịch.";
    } else if (!req.cutoffSatisfied) {
      actionBlockReasonVi = "Đã quá thời hạn cho phép hủy đăng ký ca.";
    }

    return {
      request: req,
      shift,
      registration,
      employee,
      skillBucket,
      validationChecks: checks,
      slotImpactSummaryVi,
      canManagerAct: actionBlockReasonVi === null,
      actionBlockReasonVi,
    };
  }

  public listSrcRequests(
    actor: ManagerDemoPersona,
    filter: SrcListFilter = {}
  ): MultiDomainAdapterResult<SrcListSummary> {
    const perm = this.assertViewPermission(actor);
    if (perm.ok === false) return perm;

    const scoped = this.store.state.srcRequests
      .filter((r) => this.isInScope(r.branchId, actor))
      .map((r) => this.buildDetailViewInternal(r, actor));

    const counts = {
      pending: scoped.filter((x) => x.request.status === "PENDING").length,
      approved: scoped.filter((x) => x.request.status === "APPROVED").length,
      rejected: scoped.filter((x) => x.request.status === "REJECTED").length,
      withdrawn: scoped.filter((x) => x.request.status === "WITHDRAWN").length,
      autoRejected: scoped.filter((x) => x.request.status === "AUTO_REJECTED").length,
      totalScoped: scoped.length,
    };

    const branchOptions: ScopedSelectOption[] = actor.dataScope.allowedBranchIds.map(
      (id, idx) => ({
        value: id,
        label: actor.dataScope.allowedBranchNames[idx] ?? id,
      })
    );

    const empMap = new Map<string, ScopedSelectOption>();
    for (const item of scoped) {
      if (!empMap.has(item.employee.employeeId)) {
        empMap.set(item.employee.employeeId, {
          value: item.employee.employeeId,
          label: `${item.employee.employeeName} (${item.employee.employeeCode})`,
          subLabel: item.employee.primaryBranchName,
        });
      }
    }

    const filterOptions: SrcScopedFilterOptions = {
      branches: branchOptions,
      employees: Array.from(empMap.values()),
    };

    const filtered = scoped.filter((item) => {
      // 01. Mã yêu cầu hủy đăng ký ca
      if (
        filter.requestCodeQuery &&
        !matchesViContains(item.request.requestCode, filter.requestCodeQuery)
      ) {
        return false;
      }

      // 02. Nhân viên gửi
      if (
        filter.employeeIds &&
        filter.employeeIds.length > 0 &&
        !filter.employeeIds.includes(item.request.employeeId)
      ) {
        return false;
      }

      // 03. Lý do hủy
      if (
        filter.reasonQuery &&
        !matchesViContains(item.request.employeeReason, filter.reasonQuery)
      ) {
        return false;
      }

      // 04. Trạng thái yêu cầu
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

      // 05. Thời gian gửi
      if (
        !isWithinInclusiveDateRange(
          item.request.submittedAtDisplay,
          filter.submittedDateFrom,
          filter.submittedDateTo
        )
      ) {
        return false;
      }

      // 06. Chi nhánh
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

      // Quick search
      if (filter.searchQuery && filter.searchQuery.trim()) {
        const hay = [
          item.request.requestCode,
          item.request.scenarioCode ?? "",
          item.employee.employeeName,
          item.employee.employeeCode,
          item.shift.shiftName,
          item.shift.shiftCode,
          item.request.requestedSkillLabelVi,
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

  public getSrcDetail(
    requestId: string,
    actor: ManagerDemoPersona
  ): MultiDomainAdapterResult<SrcDetailView> {
    const perm = this.assertViewPermission(actor);
    if (perm.ok === false) return perm;

    const req = this.store.state.srcRequests.find((r) => r.requestId === requestId);
    if (!req) {
      return {
        ok: false,
        httpStatus: 404,
        code: "SRC_NOT_FOUND",
        message: `Không tìm thấy yêu cầu hủy đăng ký ca ${requestId}.`,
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

  public previewSrcDecision(
    input: { requestId: string; decision: "APPROVE" | "REJECT" },
    actor: ManagerDemoPersona
  ): MultiDomainAdapterResult<SrcDecisionPreview> {
    const detRes = this.getSrcDetail(input.requestId, actor);
    if (detRes.ok === false) return detRes;
    const det = detRes.data;

    if (!actor.permission.canApproveShiftRegistrationCancellations) {
      return {
        ok: false,
        httpStatus: 403,
        code: "FORBIDDEN_SRC_APPROVE",
        message: "Tài khoản không có quyền phê duyệt / từ chối Hủy đăng ký ca.",
      };
    }
    if (actor.employeeId === det.request.employeeId) {
      return {
        ok: false,
        httpStatus: 422,
        code: "SELF_APPROVAL_FORBIDDEN",
        message: "Quản lý không được tự xử lý yêu cầu hủy đăng ký ca của chính mình.",
      };
    }
    if (det.request.status !== "PENDING") {
      return {
        ok: false,
        httpStatus: 409,
        code: "SRC_ALREADY_TERMINAL",
        message:
          det.actionBlockReasonVi ??
          `Yêu cầu đã ở trạng thái ${det.request.status}, không thể xử lý.`,
      };
    }
    if (
      det.shift.publishState !== "PENDING_APPROVAL" ||
      det.registration.status !== "PENDING"
    ) {
      return {
        ok: false,
        httpStatus: 409,
        code: "SRC_SHIFT_OR_REGISTRATION_NOT_PENDING",
        message:
          "Ca làm việc đã phát hành hoặc đăng ký ca không còn ở trạng thái Chờ duyệt.",
      };
    }
    if (!det.request.cutoffSatisfied || det.shift.payrollPeriodStatus !== "OPEN") {
      return {
        ok: false,
        httpStatus: 422,
        code: "SRC_CUTOFF_OR_PERIOD_BLOCKED",
        message: det.actionBlockReasonVi ?? "Yêu cầu không thỏa điều kiện thời hạn / kỳ công.",
      };
    }

    const isOfficialConsuming =
      det.employee.employmentStage === "OFFICIAL" &&
      det.registration.consumedOfficialQuotaSlot;
    const bucket = det.skillBucket;

    const previewToken = `SRC::${det.request.requestId}::v${det.request.version}::${det.registration.registrationId}::${det.shift.shiftInstanceId}::${input.decision}`;

    return {
      ok: true,
      data: {
        requestId: det.request.requestId,
        decision: input.decision,
        expectedVersion: det.request.version,
        expectedRegistrationId: det.registration.registrationId,
        expectedShiftInstanceId: det.shift.shiftInstanceId,
        previewToken,
        mandatoryDistinctionNoticeVi: MANDATORY_SRC_DISTINCTION_COPY_VI,
        registrationAfterStateVi:
          input.decision === "APPROVE"
            ? `Đăng ký ${det.registration.registrationId} chuyển sang Đã hủy đăng ký (REJECTED); rút khỏi danh sách chờ xếp lịch.`
            : `Đăng ký ${det.registration.registrationId} giữ nguyên trạng thái Chờ duyệt xếp lịch (PENDING).`,
        slotAfterSummaryVi:
          input.decision === "APPROVE"
            ? isOfficialConsuming
              ? `Vị trí ${bucket.skillLabelVi}: slot trống tăng từ ${bucket.availableSlots} lên ${Math.min(
                  bucket.totalQuota,
                  bucket.availableSlots + 1
                )}/${bucket.totalQuota}.`
              : `Nhân viên Thử việc: giữ nguyên slot trống chính thức ${bucket.availableSlots}/${bucket.totalQuota} (chỉ giảm số chờ thử việc).`
            : `Giữ nguyên định mức hiện tại của vị trí ${bucket.skillLabelVi} (trống ${bucket.availableSlots}/${bucket.totalQuota}).`,
        shiftAfterStateVi: `Ca ${det.shift.shiftName} (${det.shift.businessWorkDate}) giữ nguyên trạng thái Chờ phát hành (PENDING_APPROVAL).`,
      },
    };
  }

  public commitSrcDecision(
    input: CommitSrcDecisionInput,
    actor: ManagerDemoPersona,
    options?: {
      simulateMidTransactionFailure?: boolean;
      simulatePostCommitNotificationFailure?: boolean;
    }
  ): MultiDomainAdapterResult<SrcDetailView> {
    const detRes = this.getSrcDetail(input.requestId, actor);
    if (detRes.ok === false) return detRes;
    const det = detRes.data;

    if (!actor.permission.canApproveShiftRegistrationCancellations) {
      return {
        ok: false,
        httpStatus: 403,
        code: "FORBIDDEN_SRC_APPROVE",
        message: "Tài khoản không có quyền phê duyệt / từ chối Hủy đăng ký ca.",
      };
    }
    if (actor.employeeId === det.request.employeeId) {
      return {
        ok: false,
        httpStatus: 422,
        code: "SELF_APPROVAL_FORBIDDEN",
        message: "Quản lý không được tự xử lý yêu cầu hủy đăng ký ca của chính mình.",
      };
    }

    const sim = this.store.consumeSimulatedErrorForEntity(det.request.requestId);
    if (sim) {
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
        message: `Yêu cầu hủy đăng ký ca đã thay đổi trạng thái hoặc phiên bản (v${det.request.version} ≠ v${input.expectedVersion}).`,
      };
    }

    const rePreview = this.previewSrcDecision(
      { requestId: input.requestId, decision: input.decision },
      actor
    );
    if (rePreview.ok === false) return rePreview;

    if (
      rePreview.data.previewToken !== input.previewToken ||
      det.registration.registrationId !== input.expectedRegistrationId ||
      det.shift.shiftInstanceId !== input.expectedShiftInstanceId
    ) {
      return {
        ok: false,
        httpStatus: 409,
        code: "PREVIEW_CONTEXT_MISMATCH",
        message: "Ngữ cảnh xem trước không khớp với đăng ký ca hoặc ca làm việc hiện tại.",
      };
    }

    const note = (input.managerNote ?? "").trim();
    if (input.decision === "REJECT" && note.length < 3) {
      return {
        ok: false,
        httpStatus: 422,
        code: "REJECT_REASON_REQUIRED",
        message: "Vui lòng nhập lý do từ chối yêu cầu hủy đăng ký ca (tối thiểu 3 ký tự).",
      };
    }

    const nowVi = formatNowVietnamDisplay();
    const req = det.request;
    const reg = det.registration;
    const bucket = det.shift.skillQuotas[req.requestedSkillTagId];
    const isOfficialConsuming =
      det.employee.employmentStage === "OFFICIAL" &&
      reg.consumedOfficialQuotaSlot;

    // AC-SRC-14: Mid-transaction persistence failure rolls back atomically with zero partial state
    if (options?.simulateMidTransactionFailure) {
      return {
        ok: false,
        httpStatus: 409,
        code: "ATOMIC_PERSISTENCE_ROLLBACK",
        message:
          "Lỗi lưu trữ giữa giao dịch — hệ thống đã hoàn tác nguyên tử, bảo toàn trạng thái đăng ký ca và định mức slot.",
      };
    }

    if (input.decision === "APPROVE") {
      reg.status = "REJECTED";
      if (isOfficialConsuming) {
        bucket.officialHeldCount = Math.max(0, bucket.officialHeldCount - 1);
        bucket.availableSlots = Math.min(
          bucket.totalQuota,
          bucket.availableSlots + 1
        );
        reg.consumedOfficialQuotaSlot = false;
      } else {
        // SRC-09: Probation employee MUST NOT increment Official Available Slots
        bucket.probationPendingCount = Math.max(
          0,
          bucket.probationPendingCount - 1
        );
      }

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
        actionLabelVi: "Đã duyệt hủy đăng ký ca",
        detailVi: `${MANDATORY_SRC_DISTINCTION_COPY_VI}. ${
          isOfficialConsuming
            ? `Đã mở lại +1 slot vị trí ${bucket.skillLabelVi} (trống ${bucket.availableSlots}/${bucket.totalQuota}).`
            : `Nhân viên thử việc: giữ nguyên slot chính thức ${bucket.availableSlots}/${bucket.totalQuota}.`
        }`,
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
        actionLabelVi: "Từ chối yêu cầu hủy đăng ký ca",
        detailVi: `Giữ nguyên đăng ký chờ xếp lịch của ${det.employee.employeeName}. Lý do: ${note}`,
        tone: "DANGER",
      });
    }

    // AC-SRC-17: Post-commit notification failure MUST NOT roll back the committed decision
    if (options?.simulatePostCommitNotificationFailure) {
      req.postCommitNotificationStatus = "FAILED_LOGGED";
      req.auditTrail.push({
        eventId: `AUD-${req.requestId}-NOTIF-${req.version}`,
        atDisplay: nowVi,
        actorName: "Dịch vụ Thông báo",
        actorRole: "SYSTEM",
        actionLabelVi: "Ghi nhận lỗi gửi thông báo sau commit",
        detailVi:
          "Gửi push notification thất bại tạm thời — đã ghi log retry, không hoàn tác quyết định đã lưu thành công.",
        tone: "WARNING",
      });
    } else {
      req.postCommitNotificationStatus = "SENT";
    }

    this.store.recordPostMutationSnapshot(req.requestId);
    if (req.scenarioCode) {
      this.store.recordPostMutationSnapshot(req.scenarioCode);
    }

    return { ok: true, data: this.buildDetailViewInternal(req, actor) };
  }

  // ==========================================================================
  // LIFECYCLE / QC CONTROLLER TRANSITIONS (WITHDRAW, RESUBMIT, AUTO-CLOSE)
  // ==========================================================================

  /**
   * VAL-SRC-WD-01..05 & AC-SRC-WD-03: Employee withdraws a PENDING cancellation request.
   * Enforces owner check (CANCEL_WITHDRAW_NOT_OWNER), processed guard (CANCEL_WITHDRAW_ALREADY_PROCESSED),
   * and pending-only guard (CANCEL_WITHDRAW_ONLY_PENDING), recording withdrawnBy + withdrawnAt.
   */
  public employeeWithdrawPendingSrc(
    requestId: string,
    actorEmployeeId?: string
  ): MultiDomainAdapterResult<ShiftRegistrationCancellationRequest> {
    const req = this.store.state.srcRequests.find((r) => r.requestId === requestId);
    if (!req) {
      return {
        ok: false,
        httpStatus: 404,
        code: "SRC_NOT_FOUND",
        message: "Không tìm thấy yêu cầu hủy đăng ký ca.",
      };
    }
    if (actorEmployeeId && actorEmployeeId !== req.employeeId) {
      return {
        ok: false,
        httpStatus: 403,
        code: "CANCEL_WITHDRAW_NOT_OWNER",
        message:
          "Chỉ nhân viên tạo yêu cầu mới được phép thu hồi yêu cầu hủy đăng ký ca của chính mình.",
      };
    }
    if (
      req.status === "APPROVED" ||
      req.status === "REJECTED" ||
      req.status === "AUTO_REJECTED"
    ) {
      return {
        ok: false,
        httpStatus: 409,
        code: "CANCEL_WITHDRAW_ALREADY_PROCESSED",
        message: `Yêu cầu đã được xử lý kết thúc (${req.status}), không thể thu hồi.`,
      };
    }
    if (req.status !== "PENDING") {
      return {
        ok: false,
        httpStatus: 409,
        code: "CANCEL_WITHDRAW_ONLY_PENDING",
        message: `Chỉ được thu hồi khi yêu cầu đang Chờ duyệt (hiện tại: ${req.status}).`,
      };
    }
    const emp = this.store.state.employees.find((e) => e.employeeId === req.employeeId);
    const nowVi = formatNowVietnamDisplay();
    req.status = "WITHDRAWN";
    req.version += 1;
    req.withdrawnAtDisplay = nowVi;
    req.withdrawnByEmployeeId = actorEmployeeId ?? req.employeeId;
    req.auditTrail.push({
      eventId: `AUD-${req.requestId}-WD-${req.version}`,
      atDisplay: nowVi,
      actorName: emp?.employeeName ?? req.employeeId,
      actorRole: "Nhân viên",
      actionLabelVi: "NV đã thu hồi yêu cầu",
      detailVi: "Nhân viên chủ động thu hồi yêu cầu; giữ nguyên đăng ký ca và định mức slot.",
      tone: "WARNING",
    });
    this.store.recordPostMutationSnapshot(req.requestId);
    if (req.scenarioCode) this.store.recordPostMutationSnapshot(req.scenarioCode);
    return { ok: true, data: req };
  }

  /**
   * SRC-15: Prevents duplicate active PENDING cancellation on the same registrationId,
   * while allowing resubmission with a BRAND NEW Ticket ID after WITHDRAWN.
   */
  public submitEmployeeSrcRequest(input: {
    registrationId: string;
    reason: string;
  }): MultiDomainAdapterResult<ShiftRegistrationCancellationRequest> {
    const reg = this.store.state.registrations.find(
      (r) => r.registrationId === input.registrationId
    );
    if (!reg) {
      return {
        ok: false,
        httpStatus: 404,
        code: "REGISTRATION_NOT_FOUND",
        message: "Không tìm thấy đăng ký ca.",
      };
    }
    const existingPending = this.store.state.srcRequests.find(
      (r) => r.registrationId === input.registrationId && r.status === "PENDING"
    );
    if (existingPending) {
      return {
        ok: false,
        httpStatus: 409,
        code: "DUPLICATE_PENDING_SRC",
        message: `Đăng ký ${input.registrationId} đã có yêu cầu hủy đang Chờ duyệt (${existingPending.requestCode}).`,
      };
    }
    const shift = this.store.state.shifts.find(
      (s) => s.shiftInstanceId === reg.shiftInstanceId
    )!;
    if (shift.publishState !== "PENDING_APPROVAL" || reg.status !== "PENDING") {
      return {
        ok: false,
        httpStatus: 422,
        code: "REGISTRATION_NOT_ELIGIBLE_FOR_SRC",
        message: "Ca đã phát hành hoặc đăng ký không còn ở trạng thái Chờ duyệt.",
      };
    }
    const prevWithdrawn = this.store.state.srcRequests
      .filter(
        (r) => r.registrationId === input.registrationId && r.status === "WITHDRAWN"
      )
      .pop();
    const seq = this.store.state.srcRequests.length + 101;
    const nowVi = formatNowVietnamDisplay();
    const created: ShiftRegistrationCancellationRequest = {
      domain: "SHIFT_REGISTRATION_CANCELLATION",
      requestId: `SRC-REQ-NEW-${seq}`,
      requestCode: `SRC-2026-N${seq}`,
      status: "PENDING",
      version: 1,
      registrationId: reg.registrationId,
      shiftInstanceId: shift.shiftInstanceId,
      branchId: shift.branchId,
      branchName: shift.branchName,
      employeeId: reg.employeeId,
      requestedSkillTagId: reg.requestedSkillTagId,
      requestedSkillLabelVi: reg.requestedSkillLabelVi,
      employeeReason: input.reason,
      submittedAtDisplay: nowVi,
      cutoffSatisfied: true,
      cutoffDeadlineDisplay: "Trong thời hạn cho phép",
      managerDecisionNote: null,
      decidedByName: null,
      decidedByRole: null,
      decidedAtDisplay: null,
      withdrawnAtDisplay: null,
      autoRejectedAtDisplay: null,
      autoRejectedReasonVi: null,
      previousWithdrawnRequestId: prevWithdrawn?.requestId ?? null,
      auditTrail: [
        {
          eventId: `AUD-SRC-NEW-${seq}-1`,
          atDisplay: nowVi,
          actorName: "Nhân viên",
          actorRole: "Nhân viên",
          actionLabelVi: "Gửi yêu cầu hủy đăng ký ca (Mã mới)",
          detailVi: prevWithdrawn
            ? `Tạo mã yêu cầu mới sau khi đã thu hồi ${prevWithdrawn.requestCode}.`
            : "Tạo yêu cầu hủy đăng ký ca.",
          tone: "NEUTRAL",
        },
      ],
    };
    this.store.state.srcRequests.push(created);
    return { ok: true, data: created };
  }

  /**
   * System auto-closes any PENDING SRC on a shift when the shift transitions to PUBLISHED
   * or when a specific registration is approved into an Assignment (without rolling back Assignment).
   */
  public systemPublishShiftAndAutoCloseSrc(shiftInstanceId: string): number {
    const shift = this.store.state.shifts.find(
      (s) => s.shiftInstanceId === shiftInstanceId
    );
    if (!shift) return 0;
    shift.publishState = "PUBLISHED";
    const nowVi = formatNowVietnamDisplay();
    let closedCount = 0;
    for (const req of this.store.state.srcRequests) {
      if (req.shiftInstanceId === shiftInstanceId && req.status === "PENDING") {
        req.status = "AUTO_REJECTED";
        req.version += 1;
        req.autoRejectedAtDisplay = nowVi;
        req.autoRejectedReasonVi =
          "Hệ thống tự động đóng do Ca làm việc đã chuyển sang Phát hành (PUBLISHED).";
        req.auditTrail.push({
          eventId: `AUD-${req.requestId}-AUTO-${req.version}`,
          atDisplay: nowVi,
          actorName: "Hệ thống Xếp lịch",
          actorRole: "SYSTEM",
          actionLabelVi: "Tự động đóng (Ca đã phát hành)",
          detailVi: req.autoRejectedReasonVi,
          tone: "WARNING",
        });
        this.store.recordPostMutationSnapshot(req.requestId);
        if (req.scenarioCode) this.store.recordPostMutationSnapshot(req.scenarioCode);
        closedCount += 1;
      }
    }
    return closedCount;
  }

  public systemApproveRegistrationIntoAssignmentAndAutoCloseSrc(
    registrationId: string
  ): MultiDomainAdapterResult<{ assignmentId: string; closedSrcIds: string[] }> {
    const reg = this.store.state.registrations.find(
      (r) => r.registrationId === registrationId
    );
    if (!reg) {
      return {
        ok: false,
        httpStatus: 404,
        code: "REGISTRATION_NOT_FOUND",
        message: "Không tìm thấy đăng ký ca.",
      };
    }
    // AC-SRC-11: If SRC approval already cancelled the registration, roster approval MUST fail closed
    if (reg.status === "REJECTED") {
      return {
        ok: false,
        httpStatus: 409,
        code: "REGISTRATION_ALREADY_CANCELLED_BY_SRC",
        message:
          "Đăng ký ca đã bị hủy theo yêu cầu hủy đăng ký ca trước đó; không thể chuyển thành phân công.",
      };
    }
    const nowVi = formatNowVietnamDisplay();
    const assignmentId = reg.linkedAssignmentId ?? `ASG-FROM-${reg.registrationId}`;
    reg.status = "APPROVED";
    reg.linkedAssignmentId = assignmentId;
    if (!this.store.state.assignments.some((a) => a.assignmentId === assignmentId)) {
      this.store.state.assignments.push({
        assignmentId,
        shiftInstanceId: reg.shiftInstanceId,
        employeeId: reg.employeeId,
        assignedSkillTagId: reg.requestedSkillTagId,
        assignedSkillLabelVi: reg.requestedSkillLabelVi,
        status: "ACTIVE",
        assignedAtDisplay: nowVi,
        sourceNote: `Duyệt từ đăng ký ${reg.registrationId}`,
      });
    }
    const closedSrcIds: string[] = [];
    for (const req of this.store.state.srcRequests) {
      if (req.registrationId === registrationId && req.status === "PENDING") {
        req.status = "AUTO_REJECTED";
        req.version += 1;
        req.autoRejectedAtDisplay = nowVi;
        req.autoRejectedReasonVi =
          "Hệ thống tự động đóng do Đăng ký ca đã được duyệt thành Phân công (Assignment); giữ nguyên Assignment.";
        req.auditTrail.push({
          eventId: `AUD-${req.requestId}-AUTOASG-${req.version}`,
          atDisplay: nowVi,
          actorName: "Hệ thống Xếp lịch",
          actorRole: "SYSTEM",
          actionLabelVi: "Tự động đóng (Đã chuyển thành Phân công)",
          detailVi: req.autoRejectedReasonVi,
          tone: "WARNING",
        });
        this.store.recordPostMutationSnapshot(req.requestId);
        if (req.scenarioCode) this.store.recordPostMutationSnapshot(req.scenarioCode);
        closedSrcIds.push(req.requestId);
      }
    }
    return { ok: true, data: { assignmentId, closedSrcIds } };
  }

  /**
   * AC-SRC-12: Normal Roster rejection of ShiftRegistration releases quota once
   * and auto-closes any pending SRC as AUTO_REJECTED without double-releasing the slot.
   */
  public systemRejectRegistrationAndAutoCloseSrc(
    registrationId: string
  ): MultiDomainAdapterResult<{ closedSrcIds: string[]; availableSlotsAfter: number }> {
    const reg = this.store.state.registrations.find(
      (r) => r.registrationId === registrationId
    );
    if (!reg) {
      return {
        ok: false,
        httpStatus: 404,
        code: "REGISTRATION_NOT_FOUND",
        message: "Không tìm thấy đăng ký ca.",
      };
    }
    if (reg.status !== "PENDING") {
      return {
        ok: false,
        httpStatus: 409,
        code: "REGISTRATION_NOT_PENDING",
        message: `Đăng ký ca đã ở trạng thái ${reg.status}.`,
      };
    }
    const shift = this.store.state.shifts.find(
      (s) => s.shiftInstanceId === reg.shiftInstanceId
    )!;
    const emp = this.store.state.employees.find(
      (e) => e.employeeId === reg.employeeId
    );
    const bucket = shift.skillQuotas[reg.requestedSkillTagId];
    const nowVi = formatNowVietnamDisplay();

    reg.status = "REJECTED";
    if (emp?.employmentStage === "OFFICIAL" && reg.consumedOfficialQuotaSlot) {
      bucket.officialHeldCount = Math.max(0, bucket.officialHeldCount - 1);
      bucket.availableSlots = Math.min(
        bucket.totalQuota,
        bucket.availableSlots + 1
      );
      reg.consumedOfficialQuotaSlot = false;
    } else {
      bucket.probationPendingCount = Math.max(
        0,
        bucket.probationPendingCount - 1
      );
    }

    const closedSrcIds: string[] = [];
    for (const req of this.store.state.srcRequests) {
      if (req.registrationId === registrationId && req.status === "PENDING") {
        req.status = "AUTO_REJECTED";
        req.version += 1;
        req.autoRejectedAtDisplay = nowVi;
        req.autoRejectedReasonVi =
          "Hệ thống tự động đóng do Quản lý đã từ chối Đăng ký ca từ màn Xếp lịch (slot đã được hoàn 1 lần duy nhất, không hoàn trùng).";
        req.auditTrail.push({
          eventId: `AUD-${req.requestId}-AUTOREJ-${req.version}`,
          atDisplay: nowVi,
          actorName: "Hệ thống Xếp lịch",
          actorRole: "SYSTEM",
          actionLabelVi: "Tự động đóng (Đăng ký ca bị từ chối khi xếp lịch)",
          detailVi: req.autoRejectedReasonVi,
          tone: "WARNING",
        });
        this.store.recordPostMutationSnapshot(req.requestId);
        if (req.scenarioCode) this.store.recordPostMutationSnapshot(req.scenarioCode);
        closedSrcIds.push(req.requestId);
      }
    }

    return {
      ok: true,
      data: {
        closedSrcIds,
        availableSlotsAfter: bucket.availableSlots,
      },
    };
  }
}

export const shiftRegistrationCancellationAdapter =
  new LocalDemoSrcApprovalAdapter();
