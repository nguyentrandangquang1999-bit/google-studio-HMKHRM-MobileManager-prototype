/**
 * HMK HRM Mobile — MODULE C1 & MODULE C2:
 * Leave Request Approval (HH-783 R2.0) & Leave Cancellation Approval (FR-LV-11)
 *
 * Authority:
 * - Core FRS v1.4.4.2 §5.12 / Part VII, HH-783 R2.0, DOC-RULE-42
 * - FR-LV-06..12, BR-R2-01..54, WA-05..WA-09
 *
 * Fixed-Point Day Arithmetic:
 * - 1000 units = 1.000 day (500 = 0.5 day) to prevent IEEE-754 floating-point drift.
 * - Per-shift conversion & rounding BEFORE summing into AnnualDailyBucket (capped at 1000/workDate).
 * - Zero silent 480-minute fallback when LeavePolicyVersion × globalShiftId lacks standardLeaveMinutes.
 * - Zero-Additional-Debit second shift on capped workDate (LV-11) still executes roster cleanup & swap invalidation.
 * - Leave Cancellation uses LEAVE_CANCEL_REVERSE bucket recomputation and NEVER auto-restores roster/swaps.
 */

import type {
  AnnualDailyBucketSourceEntry,
  AnnualDailyBucketSummary,
  CanonicalLeaveType,
  CommitLeaveCancelDecisionInput,
  CommitLeaveDecisionInput,
  LeaveApprovalRequest,
  LeaveCalculationSnapshot,
  LeaveCancelApprovalRequest,
  LeaveCancelDecisionPreview,
  LeaveCancelDetailView,
  LeaveCancelRequestStatus,
  LeaveDecisionPreview,
  LeavePolicyVersionShiftRule,
  LeaveRequestDetailView,
  LeaveRequestStatus,
  LeaveRoundingRule,
  LeaveValidationCheck,
  MultiDomainAdapterResult,
  OperationalShiftInstance,
} from "@/types/managerMultiDomainApproval";
import type { ManagerDemoPersona } from "@/types/managerTicketApproval";
import {
  formatNowVietnamDisplay,
  formatThousandthsToDaysVi,
  MultiDomainOperationalStore,
  multiDomainApprovalStore,
} from "@/services/multiDomainApprovalStore";
import {
  canViewLeaveCancelSubModule,
  canViewLeaveSubModule,
  formatShiftDisplayParts,
  isWithinInclusiveDateRange,
  matchesViContains,
} from "@/lib/managerFilterUtils";
import type { ScopedSelectOption } from "@/services/shiftSwapApprovalAdapter";

export const MANDATORY_UNPAID_NOTICE_VI =
  "Nghỉ không lương. Yêu cầu này không sử dụng quỹ phép năm.";

export const MANDATORY_NO_AUTO_RESTORE_COPY_VI =
  "Duyệt hủy nghỉ phép không tự động xếp lại ca làm việc.";

export function applyPolicyRoundingThousandths(
  rawThousandths: number,
  minimumBlockThousandths: number,
  rule: LeaveRoundingRule
): number {
  if (rule === "EXACT_RATIO") {
    return rawThousandths;
  }
  if (rule === "HALF_DAY_NEAREST") {
    return Math.round(rawThousandths / 500) * 500;
  }
  if (rule === "MINIMUM_BLOCK_CEIL" && minimumBlockThousandths > 0) {
    return (
      Math.ceil(rawThousandths / minimumBlockThousandths) *
      minimumBlockThousandths
    );
  }
  return rawThousandths;
}

export function computeR2ShiftLeaveConversion(params: {
  leaveMinutes: number;
  globalShiftId: string;
  policyRule: LeavePolicyVersionShiftRule | null;
  capturedAtDisplay?: string;
}):
  | { ok: true; snapshot: LeaveCalculationSnapshot }
  | { ok: false; errorCode: string; errorMessageVi: string } {
  const { leaveMinutes, globalShiftId, policyRule } = params;
  if (
    !policyRule ||
    policyRule.standardLeaveMinutes === null ||
    policyRule.standardLeaveMinutes === undefined ||
    !Number.isFinite(policyRule.standardLeaveMinutes) ||
    policyRule.standardLeaveMinutes <= 0
  ) {
    return {
      ok: false,
      errorCode: "MISSING_SHIFT_CONVERSION_CONFIG",
      errorMessageVi: `Ca làm việc (${globalShiftId}) chưa được cấu hình định mức phút quy đổi phép (standardLeaveMinutes) trong phiên bản chính sách. Hệ thống chặn quy đổi và tuyệt đối không mặc định chia 480 phút.`,
    };
  }
  if (!Number.isFinite(leaveMinutes) || leaveMinutes <= 0) {
    return {
      ok: false,
      errorCode: "INVALID_LEAVE_MINUTES",
      errorMessageVi: "Số phút nghỉ phép phải lớn hơn 0.",
    };
  }

  // FIX-03 (HH-783 R2.0 · BR-R2-02 / BR-R2-11):
  // Mandatory PRE-ROUNDING range guard on exact unrounded ratio (leaveMinutes / standardLeaveMinutes)
  // BEFORE thousandths discretization and BEFORE policy rounding (HALF_DAY_NEAREST / MINIMUM_BLOCK_CEIL).
  if (leaveMinutes < 0 || leaveMinutes > policyRule.standardLeaveMinutes) {
    const exactRatioStr = (leaveMinutes / policyRule.standardLeaveMinutes).toFixed(4);
    return {
      ok: false,
      errorCode: "CONVERTED_DAYS_OUT_OF_RANGE",
      errorMessageVi: `Tỷ lệ quy đổi thô trước làm tròn của ca (${leaveMinutes}/${policyRule.standardLeaveMinutes} phút = ${exactRatioStr} ngày) vượt ngoài biên hợp lệ [0.0 .. 1.0 ngày/ca]. Hệ thống chặn cấu hình lỗi và không tự làm tròn hay cắt trần 1.0 ngày.`,
    };
  }

  const rawThousandths = Math.round(
    (leaveMinutes * 1000) / policyRule.standardLeaveMinutes
  );
  if (rawThousandths < 0 || rawThousandths > 1000) {
    return {
      ok: false,
      errorCode: "CONVERTED_DAYS_OUT_OF_RANGE",
      errorMessageVi: `Giá trị ngày phép thô trước làm tròn (${formatThousandthsToDaysVi(
        rawThousandths
      )}) vượt ngoài biên hợp lệ [0.0 .. 1.0 ngày/ca].`,
    };
  }

  const convertedThousandths = applyPolicyRoundingThousandths(
    rawThousandths,
    policyRule.minimumLeaveBlockThousandths,
    policyRule.roundingRule
  );

  // Mandatory POST-ROUNDING range guard [0.0 .. 1.0]:
  if (convertedThousandths < 0 || convertedThousandths > 1000) {
    return {
      ok: false,
      errorCode: "CONVERTED_DAYS_OUT_OF_RANGE",
      errorMessageVi: `Giá trị ngày phép quy đổi sau làm tròn của ca (${formatThousandthsToDaysVi(
        convertedThousandths
      )}) vượt ngoài biên hợp lệ [0.0 .. 1.0 ngày/ca].`,
    };
  }

  return {
    ok: true,
    snapshot: {
      policyVersionId: policyRule.policyVersionId,
      policyVersionLabel: policyRule.policyVersionLabel,
      globalShiftId,
      leaveMinutes,
      standardLeaveMinutes: policyRule.standardLeaveMinutes,
      rawLeaveDaysThousandths: rawThousandths,
      shiftConvertedDaysThousandths: convertedThousandths,
      roundingRuleApplied: policyRule.roundingRule,
      capturedAtDisplay: params.capturedAtDisplay ?? formatNowVietnamDisplay(),
    },
  };
}

function shiftsOverlap(
  a: OperationalShiftInstance,
  b: OperationalShiftInstance
): boolean {
  const aS = Date.parse(a.startDateTimeIso);
  const aE = Date.parse(a.endDateTimeIso);
  const bS = Date.parse(b.startDateTimeIso);
  const bE = Date.parse(b.endDateTimeIso);
  return aS < bE && bS < aE;
}

export type LeaveFilterCategoryKey =
  | "ANNUAL_LEAVE"
  | "UNPAID"
  | "HISTORICAL_MULTI_SHIFT"
  | "LINKED_MISSING_BOTH";

export interface LeaveListFilter {
  /** Legacy single-value fields preserved for R1.2 backward compatibility */
  status?: LeaveRequestStatus | "ALL";
  leaveType?: CanonicalLeaveType | "ALL";
  branchId?: string | "ALL";
  searchQuery?: string;
  /** R1.2.1 context-aware Leave Request filter criteria (§29) */
  requestCodeQuery?: string;
  submittedDateFrom?: string;
  submittedDateTo?: string;
  leaveCategoryKeys?: LeaveFilterCategoryKey[];
  statuses?: LeaveRequestStatus[];
  reasonQuery?: string;
  employeeIds?: string[];
  branchIds?: string[];
  workDateFrom?: string;
  workDateTo?: string;
  /** Optional collapsible related Leave Cancellation criteria */
  relatedCancelCodeQuery?: string;
  relatedCancelStatuses?: LeaveCancelRequestStatus[];
}

export const DEFAULT_LEAVE_FILTER: LeaveListFilter = {
  searchQuery: "",
  requestCodeQuery: "",
  submittedDateFrom: "",
  submittedDateTo: "",
  leaveCategoryKeys: [],
  statuses: [],
  reasonQuery: "",
  employeeIds: [],
  branchIds: [],
  workDateFrom: "",
  workDateTo: "",
  relatedCancelCodeQuery: "",
  relatedCancelStatuses: [],
};

export function countActiveLeaveFilters(filter: LeaveListFilter): number {
  let count = 0;
  if ((filter.requestCodeQuery ?? "").trim()) count += 1;
  if ((filter.submittedDateFrom ?? "").trim() || (filter.submittedDateTo ?? "").trim()) {
    count += 1;
  }
  const hasType =
    (filter.leaveCategoryKeys?.length ?? 0) > 0 ||
    Boolean(filter.leaveType && filter.leaveType !== "ALL");
  if (hasType) count += 1;
  const hasStatus =
    (filter.statuses?.length ?? 0) > 0 ||
    Boolean(filter.status && filter.status !== "ALL");
  if (hasStatus) count += 1;
  if ((filter.reasonQuery ?? "").trim()) count += 1;
  if ((filter.employeeIds?.length ?? 0) > 0) count += 1;
  const hasBranch =
    (filter.branchIds?.length ?? 0) > 0 ||
    Boolean(filter.branchId && filter.branchId !== "ALL");
  if (hasBranch) count += 1;
  if ((filter.workDateFrom ?? "").trim() || (filter.workDateTo ?? "").trim()) {
    count += 1;
  }
  if ((filter.relatedCancelCodeQuery ?? "").trim()) count += 1;
  if ((filter.relatedCancelStatuses?.length ?? 0) > 0) count += 1;
  return count;
}

export interface LeaveScopedFilterOptions {
  branches: ScopedSelectOption[];
  employees: ScopedSelectOption[];
}

export interface LeaveCancelListFilter {
  /** Legacy single-value fields preserved for R1.2 backward compatibility */
  status?: LeaveCancelRequestStatus | "ALL";
  branchId?: string | "ALL";
  searchQuery?: string;
  /** R1.2.1 context-aware Leave Cancellation primary criteria (§30) */
  cancelRequestCodeQuery?: string;
  submittedDateFrom?: string;
  submittedDateTo?: string;
  statuses?: LeaveCancelRequestStatus[];
  cancelReasonQuery?: string;
  employeeIds?: string[];
  branchIds?: string[];
  /** Collapsible "Thông tin đơn nghỉ phép gốc" criteria (§30) */
  targetLeaveCodeQuery?: string;
  targetLeaveSubmittedDateFrom?: string;
  targetLeaveSubmittedDateTo?: string;
  targetLeaveTypes?: CanonicalLeaveType[];
  targetLeaveStatuses?: LeaveRequestStatus[];
  targetLeaveReasonQuery?: string;
}

export const DEFAULT_LEAVE_CANCEL_FILTER: LeaveCancelListFilter = {
  searchQuery: "",
  cancelRequestCodeQuery: "",
  submittedDateFrom: "",
  submittedDateTo: "",
  statuses: [],
  cancelReasonQuery: "",
  employeeIds: [],
  branchIds: [],
  targetLeaveCodeQuery: "",
  targetLeaveSubmittedDateFrom: "",
  targetLeaveSubmittedDateTo: "",
  targetLeaveTypes: [],
  targetLeaveStatuses: [],
  targetLeaveReasonQuery: "",
};

export function countActiveLeaveCancelFilters(
  filter: LeaveCancelListFilter
): number {
  let count = 0;
  if ((filter.cancelRequestCodeQuery ?? "").trim()) count += 1;
  if ((filter.submittedDateFrom ?? "").trim() || (filter.submittedDateTo ?? "").trim()) {
    count += 1;
  }
  const hasStatus =
    (filter.statuses?.length ?? 0) > 0 ||
    Boolean(filter.status && filter.status !== "ALL");
  if (hasStatus) count += 1;
  if ((filter.cancelReasonQuery ?? "").trim()) count += 1;
  if ((filter.employeeIds?.length ?? 0) > 0) count += 1;
  const hasBranch =
    (filter.branchIds?.length ?? 0) > 0 ||
    Boolean(filter.branchId && filter.branchId !== "ALL");
  if (hasBranch) count += 1;
  if ((filter.targetLeaveCodeQuery ?? "").trim()) count += 1;
  if (
    (filter.targetLeaveSubmittedDateFrom ?? "").trim() ||
    (filter.targetLeaveSubmittedDateTo ?? "").trim()
  ) {
    count += 1;
  }
  if ((filter.targetLeaveTypes?.length ?? 0) > 0) count += 1;
  if ((filter.targetLeaveStatuses?.length ?? 0) > 0) count += 1;
  if ((filter.targetLeaveReasonQuery ?? "").trim()) count += 1;
  return count;
}

export interface LeaveCancelScopedFilterOptions {
  branches: ScopedSelectOption[];
  employees: ScopedSelectOption[];
}

export class LocalDemoLeaveApprovalAdapter {
  private store: MultiDomainOperationalStore;

  constructor(store: MultiDomainOperationalStore = multiDomainApprovalStore) {
    this.store = store;
  }

  private assertViewPermission(
    actor: ManagerDemoPersona
  ): MultiDomainAdapterResult<true> {
    if (!canViewLeaveSubModule(actor.permission)) {
      return {
        ok: false,
        httpStatus: 403,
        code: "FORBIDDEN_LEAVE_VIEW",
        message: "Tài khoản không có quyền truy cập chức năng Duyệt đơn nghỉ phép.",
      };
    }
    return { ok: true, data: true };
  }

  private assertViewLeaveCancelPermission(
    actor: ManagerDemoPersona
  ): MultiDomainAdapterResult<true> {
    if (!canViewLeaveCancelSubModule(actor.permission)) {
      return {
        ok: false,
        httpStatus: 403,
        code: "FORBIDDEN_LEAVE_CANCEL_VIEW",
        message: "Tài khoản không có quyền truy cập chức năng Duyệt đơn hủy nghỉ phép.",
      };
    }
    return { ok: true, data: true };
  }

  private isInScope(branchId: string, actor: ManagerDemoPersona): boolean {
    return actor.dataScope.allowedBranchIds.includes(branchId);
  }

  public computeAnnualDailyBucket(
    employeeId: string,
    businessWorkDate: string,
    businessWorkDateIso: string,
    options?: { excludeApprovedLeaveId?: string }
  ): AnnualDailyBucketSummary {
    const sources: AnnualDailyBucketSourceEntry[] = [];

    // External Missing Both Annual Leave contributors (LV-24 / XDOM-07)
    const extList =
      this.store.state.externalMissingBothAnnualSources[
        `${employeeId}::${businessWorkDateIso}`
      ] ?? [];
    for (const ext of extList) {
      sources.push({ ...ext });
    }

    const dayLeaves = this.store.state.leaveRequests.filter(
      (l) =>
        l.employeeId === employeeId &&
        l.businessWorkDateIso === businessWorkDateIso &&
        l.leaveType === "ANNUAL_LEAVE" &&
        !l.isLegacyHistoricalMultiShift &&
        (l.status === "APPROVED" ||
          (l.status === "PENDING" && l.reservationStatus === "ACTIVE"))
    );

    for (const lv of dayLeaves) {
      if (
        options?.excludeApprovedLeaveId &&
        lv.requestId === options.excludeApprovedLeaveId
      ) {
        continue;
      }
      const sh = this.store.state.shifts.find(
        (s) => s.shiftInstanceId === lv.shiftInstanceId
      );
      const targetVer =
        lv.policyVersionId ?? lv.calculationSnapshot?.policyVersionId;
      const rule = sh
        ? this.store.state.policyRules.find(
            (r) =>
              r.globalShiftId === sh.globalShiftId &&
              (!targetVer || r.policyVersionId === targetVer)
          ) ??
          this.store.state.policyRules.find(
            (r) => r.globalShiftId === sh.globalShiftId
          ) ??
          null
        : null;
      const conv = lv.calculationSnapshot
        ? lv.calculationSnapshot.shiftConvertedDaysThousandths
        : sh
        ? (() => {
            const c = computeR2ShiftLeaveConversion({
              leaveMinutes: lv.leaveMinutes,
              globalShiftId: sh.globalShiftId,
              policyRule: rule,
            });
            return c.ok ? c.snapshot.shiftConvertedDaysThousandths : 0;
          })()
        : 0;

      const shiftParts = sh ? formatShiftDisplayParts(sh) : null;
      sources.push({
        sourceId: lv.requestId,
        sourceKind: "LEAVE_REQUEST",
        sourceCode: lv.requestCode,
        shiftInstanceId: lv.shiftInstanceId,
        shiftLabelVi: shiftParts
          ? `${shiftParts.cleanShiftName} (${shiftParts.actualTimeRange})`
          : lv.shiftInstanceId,
        status: lv.status === "APPROVED" ? "APPROVED" : "PENDING",
        shiftConvertedDaysThousandths: conv,
      });
    }

    const sumApprovedRaw = sources
      .filter((s) => s.status === "APPROVED")
      .reduce((acc, s) => acc + s.shiftConvertedDaysThousandths, 0);
    const sumAllRaw = sources.reduce(
      (acc, s) => acc + s.shiftConvertedDaysThousandths,
      0
    );
    const approvedDebit = Math.min(1000, sumApprovedRaw);
    const dailyOccupied = Math.min(1000, sumAllRaw);
    const pendingReservation = Math.max(0, dailyOccupied - approvedDebit);

    return {
      employeeId,
      businessWorkDate,
      businessWorkDateIso,
      sources,
      sumApprovedRawThousandths: sumApprovedRaw,
      sumApprovedAndPendingRawThousandths: sumAllRaw,
      approvedDebitThousandths: approvedDebit,
      dailyOccupiedThousandths: dailyOccupied,
      pendingReservationThousandths: pendingReservation,
    };
  }

  private buildBucketSignature(bucket: AnnualDailyBucketSummary): string {
    return `${bucket.employeeId}::${bucket.businessWorkDateIso}::A${bucket.approvedDebitThousandths}::O${bucket.dailyOccupiedThousandths}::S${bucket.sources.length}`;
  }

  // ==========================================================================
  // MODULE C1 — ĐƠN NGHỈ PHÉP (LEAVE_REQUEST)
  // ==========================================================================

  private buildLeaveDetailViewInternal(
    req: LeaveApprovalRequest,
    actor: ManagerDemoPersona
  ): LeaveRequestDetailView {
    const employee = this.store.state.employees.find(
      (e) => e.employeeId === req.employeeId
    )!;
    const shift = this.store.state.shifts.find(
      (s) => s.shiftInstanceId === req.shiftInstanceId
    )!;
    const assignment = req.assignmentId
      ? this.store.state.assignments.find(
          (a) => a.assignmentId === req.assignmentId
        ) ?? null
      : null;
    const targetPolicyVersionId =
      req.policyVersionId ?? req.calculationSnapshot?.policyVersionId;
    const policyRule =
      this.store.state.policyRules.find(
        (r) =>
          r.globalShiftId === shift.globalShiftId &&
          (!targetPolicyVersionId || r.policyVersionId === targetPolicyVersionId)
      ) ??
      this.store.state.policyRules.find(
        (r) => r.globalShiftId === shift.globalShiftId
      ) ??
      null;

    const computedConversion =
      req.leaveType === "UNPAID"
        ? {
            ok: true as const,
            snapshot: {
              policyVersionId: policyRule?.policyVersionId ?? "LP-R2-2026-V1",
              policyVersionLabel:
                policyRule?.policyVersionLabel ?? "Chính sách phép R2.0 (2026-V1)",
              globalShiftId: shift.globalShiftId,
              leaveMinutes: req.leaveMinutes,
              standardLeaveMinutes: shift.durationMinutes,
              rawLeaveDaysThousandths: 0,
              shiftConvertedDaysThousandths: 0,
              roundingRuleApplied: "EXACT_RATIO" as const,
              capturedAtDisplay: req.submittedAtDisplay,
            },
          }
        : req.isLegacyHistoricalMultiShift
        ? {
            ok: true as const,
            snapshot: {
              policyVersionId: "LEGACY-PRE-R2",
              policyVersionLabel: "Snapshot lịch sử trước R2.0 (Chỉ đọc)",
              globalShiftId: shift.globalShiftId,
              leaveMinutes: req.leaveMinutes,
              standardLeaveMinutes: 480,
              rawLeaveDaysThousandths: req.committedAdditionalDebitThousandths ?? 0,
              shiftConvertedDaysThousandths:
                req.committedAdditionalDebitThousandths ?? 0,
              roundingRuleApplied: "EXACT_RATIO" as const,
              capturedAtDisplay: req.submittedAtDisplay,
            },
          }
        : req.status === "APPROVED" && req.calculationSnapshot
        ? {
            // BR-R2-04 / BR-R2-46..54: Committed historical snapshot is immutable (no retroactive recalculation)
            ok: true as const,
            snapshot: req.calculationSnapshot,
          }
        : computeR2ShiftLeaveConversion({
            leaveMinutes: req.leaveMinutes,
            globalShiftId: shift.globalShiftId,
            policyRule,
            capturedAtDisplay: req.submittedAtDisplay,
          });

    const dailyBucketBefore = this.computeAnnualDailyBucket(
      req.employeeId,
      req.businessWorkDate,
      req.businessWorkDateIso
    );

    const convertedForThisShift =
      req.leaveType === "ANNUAL_LEAVE" && computedConversion.ok
        ? computedConversion.snapshot.shiftConvertedDaysThousandths
        : 0;

    const projectedNewApprovedDebit =
      req.leaveType === "ANNUAL_LEAVE"
        ? req.status === "APPROVED"
          ? dailyBucketBefore.approvedDebitThousandths
          : Math.min(
              1000,
              dailyBucketBefore.sumApprovedRawThousandths + convertedForThisShift
            )
        : dailyBucketBefore.approvedDebitThousandths;

    const projectedAdditionalAnnualDebit =
      req.leaveType === "ANNUAL_LEAVE"
        ? req.status === "APPROVED"
          ? req.committedAdditionalDebitThousandths ?? 0
          : Math.max(
              0,
              projectedNewApprovedDebit -
                dailyBucketBefore.approvedDebitThousandths
            )
        : 0;

    const isZeroAdditionalDebitDueToDailyCap =
      req.leaveType === "ANNUAL_LEAVE" &&
      !req.isLegacyHistoricalMultiShift &&
      computedConversion.ok &&
      convertedForThisShift > 0 &&
      projectedAdditionalAnnualDebit === 0;

    const balanceAccount = this.store.state.leaveBalances.find(
      (b) => b.employeeId === req.employeeId
    )!;

    const affectedPendingSwaps = this.store.state.shiftSwaps.filter(
      (sw) =>
        sw.shiftInstanceId === req.shiftInstanceId &&
        (sw.requesterEmployeeId === req.employeeId ||
          sw.recipientEmployeeId === req.employeeId) &&
        (sw.status === "WAITING_MANAGER" || sw.status === "WAITING_PEER")
    );

    const unrelatedSameDayPendingSwapsCount = this.store.state.shiftSwaps.filter(
      (sw) => {
        if (sw.shiftInstanceId === req.shiftInstanceId) return false;
        if (
          sw.requesterEmployeeId !== req.employeeId &&
          sw.recipientEmployeeId !== req.employeeId
        ) {
          return false;
        }
        if (sw.status !== "WAITING_MANAGER" && sw.status !== "WAITING_PEER") {
          return false;
        }
        const swShift = this.store.state.shifts.find(
          (s) => s.shiftInstanceId === sw.shiftInstanceId
        );
        return swShift?.businessWorkDateIso === req.businessWorkDateIso;
      }
    ).length;

    const skillKey = assignment?.assignedSkillTagId ?? "CASHIER";
    const quota = shift.skillQuotas[skillKey];
    const willBreachEffectiveMinStaffing =
      assignment?.status === "ACTIVE" &&
      quota.assignedActiveCount - 1 < quota.effectiveMinStaffing;

    const checks: LeaveValidationCheck[] = [];

    // 1. Conversion rule check
    if (req.leaveType === "ANNUAL_LEAVE" && !req.isLegacyHistoricalMultiShift && !req.linkedAttendanceTicketId) {
      checks.push({
        code: "R2_CONVERSION_CONFIG",
        labelVi: "Quy đổi ngày phép theo ca",
        passed: computedConversion.ok,
        blocking: true,
        detailVi:
          computedConversion.ok === false
            ? computedConversion.errorMessageVi
            : `${req.leaveMinutes} phút / ${computedConversion.snapshot.standardLeaveMinutes} phút chuẩn = ${formatThousandthsToDaysVi(
                computedConversion.snapshot.shiftConvertedDaysThousandths
              )}.`,
      });
    } else if (req.leaveType === "UNPAID") {
      checks.push({
        code: "UNPAID_ZERO_ANNUAL_DEBIT",
        labelVi: "Chính sách Nghỉ không lương",
        passed: true,
        blocking: false,
        detailVi: MANDATORY_UNPAID_NOTICE_VI,
      });
    }

    // 2. Duplicate Employee × ShiftInstance check (LV-14)
    const duplicateOnSameShift = this.store.state.leaveRequests.find(
      (other) =>
        other.requestId !== req.requestId &&
        other.employeeId === req.employeeId &&
        other.shiftInstanceId === req.shiftInstanceId &&
        (other.status === "APPROVED" || other.status === "PENDING")
    );
    checks.push({
      code: "NO_DUPLICATE_EMPLOYEE_SHIFT",
      labelVi: "Không trùng đơn trên cùng Nhân viên × Ca",
      passed: !duplicateOnSameShift,
      blocking: true,
      detailVi: !duplicateOnSameShift
        ? "Không có đơn nghỉ phép trùng trên ca làm việc này."
        : `Đã tồn tại đơn nghỉ hiệu lực ${duplicateOnSameShift.requestCode} (${duplicateOnSameShift.status}) trên cùng ca.`,
    });

    // 3. Overlapping shift check (LV-15)
    const overlappingLeave = this.store.state.leaveRequests.find((other) => {
      if (other.requestId === req.requestId) return false;
      if (other.employeeId !== req.employeeId) return false;
      if (other.shiftInstanceId === req.shiftInstanceId) return false;
      if (other.status !== "APPROVED" && other.status !== "PENDING") return false;
      const otherShift = this.store.state.shifts.find(
        (s) => s.shiftInstanceId === other.shiftInstanceId
      );
      return otherShift ? shiftsOverlap(shift, otherShift) : false;
    });
    checks.push({
      code: "NO_OVERLAPPING_SHIFT_LEAVE",
      labelVi: "Không giao thoa khung giờ với đơn nghỉ khác",
      passed: !overlappingLeave,
      blocking: true,
      detailVi: !overlappingLeave
        ? "Khung giờ ca không giao thoa với đơn nghỉ khác của nhân viên."
        : `Giao thoa khung giờ với đơn nghỉ ${overlappingLeave.requestCode} (${overlappingLeave.status}).`,
    });

    // 4. Assignment ownership check (XDOM-02)
    const assignmentStillValid =
      req.status !== "PENDING" ||
      !assignment ||
      (assignment.status === "ACTIVE" && assignment.employeeId === req.employeeId);
    checks.push({
      code: "ASSIGNMENT_OWNERSHIP",
      labelVi: "Phân công ca làm việc của nhân viên",
      passed: assignmentStillValid,
      blocking: true,
      detailVi: assignmentStillValid
        ? assignment
          ? `Phân công ${assignment.assignmentId} (${assignment.assignedSkillLabelVi}) thuộc ${employee.employeeName}.`
          : "Không gắn phân công ca trực tiếp."
        : `Phân công ${assignment?.assignmentId} không còn thuộc ${employee.employeeName} (đã chuyển qua Đổi ca hoặc bị gỡ).`,
    });

    // 5. Annual Leave Balance check without double-subtracting active reservation (LV-07)
    if (req.leaveType === "ANNUAL_LEAVE" && !req.isLegacyHistoricalMultiShift && !req.linkedAttendanceTicketId) {
      const allowNeg =
        policyRule?.allowNegativeBalance || balanceAccount.allowNegativeBalance;
      const projectedAvailableAfterApprove =
        balanceAccount.availableThousandths +
        req.reservedDaysThousandths -
        projectedAdditionalAnnualDebit;
      const balanceOk = allowNeg || projectedAvailableAfterApprove >= 0;
      checks.push({
        code: "ANNUAL_LEAVE_BALANCE",
        labelVi: "Số dư quỹ phép năm khả dụng",
        passed: balanceOk,
        blocking: true,
        detailVi: balanceOk
          ? `Khả dụng hiện tại: ${formatThousandthsToDaysVi(
              balanceAccount.availableThousandths
            )} (sau khi chốt đơn còn ${formatThousandthsToDaysVi(
              projectedAvailableAfterApprove
            )}).`
          : `Không đủ quỹ phép năm: cần trừ thêm ${formatThousandthsToDaysVi(
              projectedAdditionalAnnualDebit
            )}, khả dụng thực tế chỉ còn ${formatThousandthsToDaysVi(
              balanceAccount.availableThousandths + req.reservedDaysThousandths
            )} (chính sách không cho phép âm phép).`,
      });
    }

    // 6. Payroll period check (LV-18)
    const periodOpen = shift.payrollPeriodStatus === "OPEN";
    checks.push({
      code: "PAYROLL_PERIOD_OPEN",
      labelVi: "Trạng thái kỳ công",
      passed: periodOpen,
      blocking: true,
      detailVi: periodOpen
        ? `${shift.payrollPeriodLabel} đang Mở.`
        : `${shift.payrollPeriodLabel} đã Khóa sổ — chặn mọi thao tác duyệt/từ chối.`,
    });

    let actionBlockReasonVi: string | null = null;
    if (req.isLegacyHistoricalMultiShift) {
      actionBlockReasonVi =
        "Đơn nghỉ phép nhiều ngày/ca lịch sử (trước chuẩn R2.0) — hiển thị chế độ chỉ đọc theo snapshot gốc.";
    } else if (req.linkedAttendanceTicketId) {
      actionBlockReasonVi = `Bản ghi liên kết luồng Thiếu chấm cả hai / Nghỉ khẩn cấp cũ — vui lòng xử lý tại Ticket chấm công ${req.linkedAttendanceScenarioCode ?? req.linkedAttendanceTicketId}.`;
    } else if (req.status !== "PENDING") {
      actionBlockReasonVi = "Đơn nghỉ phép đã ở trạng thái kết thúc (chỉ đọc).";
    } else if (!actor.permission.canApproveLeaveRequests) {
      actionBlockReasonVi =
        "Tài khoản không có quyền phê duyệt Đơn nghỉ phép (thiếu quyền LEAVE_REQUEST_APPROVE).";
    } else if (!this.isInScope(req.branchId, actor)) {
      actionBlockReasonVi = "Đơn nghỉ phép nằm ngoài phạm vi chi nhánh được phân quyền.";
    } else if (actor.employeeId === req.employeeId) {
      actionBlockReasonVi =
        "Quản lý không được tự phê duyệt hoặc từ chối đơn nghỉ phép của chính mình.";
    } else if (!periodOpen) {
      actionBlockReasonVi = "Kỳ công của ngày nghỉ đã khóa sổ.";
    }

    return {
      request: req,
      employee,
      shift,
      assignment,
      policyRule,
      computedConversion,
      dailyBucketBefore,
      projectedAdditionalAnnualDebitThousandths: projectedAdditionalAnnualDebit,
      projectedNewApprovedDebitThousandths: projectedNewApprovedDebit,
      isZeroAdditionalDebitDueToDailyCap,
      balanceAccount,
      affectedPendingSwaps,
      unrelatedSameDayPendingSwapsCount,
      willBreachEffectiveMinStaffing,
      validationChecks: checks,
      canManagerAct: actionBlockReasonVi === null,
      actionBlockReasonVi,
    };
  }

  public listLeaveRequests(
    actor: ManagerDemoPersona,
    filter: LeaveListFilter = {}
  ): MultiDomainAdapterResult<{
    items: LeaveRequestDetailView[];
    counts: {
      pending: number;
      approved: number;
      rejected: number;
      cancelled: number;
      autoRejected: number;
      cancelledOrAutoClosed: number;
      totalScoped: number;
    };
    filterOptions: LeaveScopedFilterOptions;
  }> {
    const perm = this.assertViewPermission(actor);
    if (perm.ok === false) return perm;

    const scopedRaw = [...this.store.state.leaveRequests]
      .filter((l) => this.isInScope(l.branchId, actor))
      .sort((a, b) => {
        const aHasSc = a.scenarioCode ? 0 : 1;
        const bHasSc = b.scenarioCode ? 0 : 1;
        if (aHasSc !== bHasSc) return aHasSc - bHasSc;
        return a.requestCode.localeCompare(b.requestCode);
      });

    const scoped = scopedRaw.map((l) =>
      this.buildLeaveDetailViewInternal(l, actor)
    );

    const counts = {
      pending: scoped.filter((x) => x.request.status === "PENDING").length,
      approved: scoped.filter((x) => x.request.status === "APPROVED").length,
      rejected: scoped.filter((x) => x.request.status === "REJECTED").length,
      cancelled: scoped.filter((x) => x.request.status === "CANCELLED").length,
      autoRejected: scoped.filter((x) => x.request.status === "AUTO_REJECTED").length,
      cancelledOrAutoClosed: scoped.filter((x) =>
        ["CANCELLED", "AUTO_REJECTED"].includes(x.request.status)
      ).length,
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
    const filterOptions: LeaveScopedFilterOptions = {
      branches: branchOptions,
      employees: Array.from(empMap.values()),
    };

    const scopedLeaveCancels = this.store.state.leaveCancelRequests.filter((c) =>
      this.isInScope(c.branchId, actor)
    );

    const filtered = scoped.filter((item) => {
      // 01. Mã đơn nghỉ phép
      if (
        filter.requestCodeQuery &&
        !matchesViContains(item.request.requestCode, filter.requestCodeQuery)
      ) {
        return false;
      }

      // 02. Thời gian gửi đơn nghỉ phép
      if (
        !isWithinInclusiveDateRange(
          item.request.submittedAtDisplay,
          filter.submittedDateFrom,
          filter.submittedDateTo
        )
      ) {
        return false;
      }

      // 03. Loại nghỉ / Loại yêu cầu
      if (filter.leaveCategoryKeys && filter.leaveCategoryKeys.length > 0) {
        const matchesCat = filter.leaveCategoryKeys.some((key) => {
          if (key === "HISTORICAL_MULTI_SHIFT") {
            return item.request.isLegacyHistoricalMultiShift;
          }
          if (key === "LINKED_MISSING_BOTH") {
            return Boolean(item.request.linkedAttendanceTicketId);
          }
          return (
            !item.request.isLegacyHistoricalMultiShift &&
            !item.request.linkedAttendanceTicketId &&
            item.request.leaveType === key
          );
        });
        if (!matchesCat) return false;
      }
      if (
        filter.leaveType &&
        filter.leaveType !== "ALL" &&
        item.request.leaveType !== filter.leaveType
      ) {
        return false;
      }

      // 04. Trạng thái đơn nghỉ phép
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

      // 05. Lý do nghỉ phép
      if (
        filter.reasonQuery &&
        !matchesViContains(item.request.employeeReason, filter.reasonQuery)
      ) {
        return false;
      }

      // 06. Nhân viên
      if (
        filter.employeeIds &&
        filter.employeeIds.length > 0 &&
        !filter.employeeIds.includes(item.request.employeeId)
      ) {
        return false;
      }

      // 07. Chi nhánh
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

      // 08. Ngày nghỉ
      if (
        !isWithinInclusiveDateRange(
          item.request.businessWorkDateIso,
          filter.workDateFrom,
          filter.workDateTo
        )
      ) {
        return false;
      }

      // Collapsible: Thông tin liên quan (Đơn hủy nghỉ phép liên kết nếu có)
      const hasRelatedCancelFilter =
        Boolean((filter.relatedCancelCodeQuery ?? "").trim()) ||
        (filter.relatedCancelStatuses?.length ?? 0) > 0;
      if (hasRelatedCancelFilter) {
        const linkedCancels = scopedLeaveCancels.filter(
          (c) =>
            c.targetLeaveRequestId === item.request.requestId ||
            (item.request.linkedCancelRequestId &&
              c.cancelRequestId === item.request.linkedCancelRequestId)
        );
        if (linkedCancels.length === 0) return false;
        const anyMatched = linkedCancels.some((c) => {
          if (
            filter.relatedCancelCodeQuery &&
            !matchesViContains(
              c.cancelRequestCode,
              filter.relatedCancelCodeQuery
            )
          ) {
            return false;
          }
          if (
            filter.relatedCancelStatuses &&
            filter.relatedCancelStatuses.length > 0 &&
            !filter.relatedCancelStatuses.includes(c.status)
          ) {
            return false;
          }
          return true;
        });
        if (!anyMatched) return false;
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
          item.request.businessWorkDate,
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

  public getLeaveRequestDetail(
    requestId: string,
    actor: ManagerDemoPersona
  ): MultiDomainAdapterResult<LeaveRequestDetailView> {
    const perm = this.assertViewPermission(actor);
    if (perm.ok === false) return perm;

    const req = this.store.state.leaveRequests.find((r) => r.requestId === requestId);
    if (!req) {
      return {
        ok: false,
        httpStatus: 404,
        code: "LEAVE_REQUEST_NOT_FOUND",
        message: `Không tìm thấy đơn nghỉ phép ${requestId}.`,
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
    return { ok: true, data: this.buildLeaveDetailViewInternal(req, actor) };
  }

  public previewLeaveDecision(
    input: { requestId: string; decision: "APPROVE" | "REJECT" },
    actor: ManagerDemoPersona
  ): MultiDomainAdapterResult<LeaveDecisionPreview> {
    const detRes = this.getLeaveRequestDetail(input.requestId, actor);
    if (detRes.ok === false) return detRes;
    const det = detRes.data;

    if (!actor.permission.canApproveLeaveRequests) {
      return {
        ok: false,
        httpStatus: 403,
        code: "FORBIDDEN_LEAVE_APPROVE",
        message: "Tài khoản không có quyền phê duyệt / từ chối Đơn nghỉ phép (LEAVE_REQUEST_APPROVE).",
      };
    }
    if (actor.employeeId === det.request.employeeId) {
      return {
        ok: false,
        httpStatus: 422,
        code: "SELF_APPROVAL_FORBIDDEN",
        message: "Quản lý không được tự xử lý đơn nghỉ phép của chính mình.",
      };
    }
    if (det.request.isLegacyHistoricalMultiShift || det.request.linkedAttendanceTicketId) {
      return {
        ok: false,
        httpStatus: 422,
        code: "LEGACY_OR_LINKED_READ_ONLY",
        message: det.actionBlockReasonVi ?? "Bản ghi lịch sử / liên kết chỉ đọc.",
      };
    }
    if (det.request.status !== "PENDING") {
      return {
        ok: false,
        httpStatus: 409,
        code: "LEAVE_NOT_PENDING",
        message: `Đơn nghỉ phép đang ở trạng thái ${det.request.status}, không thể xử lý.`,
      };
    }
    if (det.shift.payrollPeriodStatus !== "OPEN") {
      return {
        ok: false,
        httpStatus: 422,
        code: "PAYROLL_PERIOD_LOCKED",
        message: "Kỳ công đã khóa sổ, không thể phê duyệt hoặc từ chối đơn nghỉ phép.",
      };
    }

    if (input.decision === "APPROVE") {
      if (det.computedConversion.ok === false) {
        return {
          ok: false,
          httpStatus: 422,
          code: det.computedConversion.errorCode,
          message: det.computedConversion.errorMessageVi,
        };
      }
      const failedBlocking = det.validationChecks.filter(
        (c) => c.blocking && !c.passed
      );
      if (failedBlocking.length > 0) {
        return {
          ok: false,
          httpStatus: 422,
          code: failedBlocking[0].code,
          message: failedBlocking[0].detailVi,
        };
      }
    }

    const bucketSig = this.buildBucketSignature(det.dailyBucketBefore);
    const previewToken = `LVP::${det.request.requestId}::v${det.request.version}::${bucketSig}::${input.decision}`;
    const warningsVi: string[] = [];
    if (input.decision === "APPROVE" && det.willBreachEffectiveMinStaffing) {
      warningsVi.push(
        `Cảnh báo định biên tối thiểu (Effective Min): Sau khi gỡ ca, quân số vị trí sẽ thấp hơn định biên tối thiểu của ca.`
      );
    }
    if (input.decision === "APPROVE" && det.affectedPendingSwaps.length > 0) {
      warningsVi.push(
        `Sẽ tự động hủy hiệu lực ${det.affectedPendingSwaps.length} yêu cầu đổi ca đang chờ trên ca này (${det.affectedPendingSwaps
          .map((s) => s.requestCode)
          .join(", ")}).`
      );
    }

    const convertedDaysLabelVi =
      det.request.leaveType === "UNPAID"
        ? `${det.request.leaveMinutes} phút (Nghỉ không lương — 0.0 ngày phép năm)`
        : det.computedConversion.ok
        ? formatThousandthsToDaysVi(
            det.computedConversion.snapshot.shiftConvertedDaysThousandths
          )
        : "Chưa đủ cấu hình quy đổi";

    return {
      ok: true,
      data: {
        requestId: det.request.requestId,
        decision: input.decision,
        expectedVersion: det.request.version,
        expectedBucketSignature: bucketSig,
        previewToken,
        leaveTypeLabelVi:
          det.request.leaveType === "ANNUAL_LEAVE"
            ? "Nghỉ phép năm (ANNUAL_LEAVE)"
            : "Nghỉ không lương (UNPAID)",
        shiftConvertedDaysLabelVi: convertedDaysLabelVi,
        dailyBucketBeforeAfterVi:
          det.request.leaveType === "UNPAID"
            ? `Giữ nguyên trần phép ngày ${det.request.businessWorkDate}: ${formatThousandthsToDaysVi(
                det.dailyBucketBefore.approvedDebitThousandths
              )}`
            : input.decision === "APPROVE"
            ? `Ngày công ${det.request.businessWorkDate}: Đã trừ ${formatThousandthsToDaysVi(
                det.dailyBucketBefore.approvedDebitThousandths
              )} → ${formatThousandthsToDaysVi(
                det.projectedNewApprovedDebitThousandths
              )} (trần tối đa 1.0 ngày/ngày công)`
            : `Ngày công ${det.request.businessWorkDate}: Giải phóng giữ chỗ, giữ nguyên đã trừ ${formatThousandthsToDaysVi(
                det.dailyBucketBefore.approvedDebitThousandths
              )}`,
        additionalAnnualDebitThousandths:
          input.decision === "APPROVE"
            ? det.projectedAdditionalAnnualDebitThousandths
            : 0,
        additionalAnnualDebitLabelVi:
          input.decision === "APPROVE"
            ? formatThousandthsToDaysVi(
                det.projectedAdditionalAnnualDebitThousandths
              )
            : "0.0 ngày",
        isZeroAdditionalDebitNoticeVi:
          input.decision === "APPROVE" && det.isZeroAdditionalDebitDueToDailyCap
            ? "Ngày công này đã đạt trần 1.0 ngày phép năm đã duyệt. Duyệt ca thứ hai sẽ trừ thêm 0.0 ngày phép nhưng VẪN thực thi gỡ phân công ca và đóng yêu cầu đổi ca treo trên ca này."
            : null,
        rosterCleanupSummaryVi:
          input.decision === "APPROVE"
            ? det.assignment
              ? `Gỡ phân công ${det.assignment.assignmentId} (${det.assignment.assignedSkillLabelVi}) khỏi lịch làm việc và giải phóng quân số ca.`
              : "Cập nhật trạng thái nghỉ trên ca."
            : "Giữ nguyên lịch phân công ca hiện tại của nhân viên.",
        affectedPendingSwapCodes:
          input.decision === "APPROVE"
            ? det.affectedPendingSwaps.map((s) => s.requestCode)
            : [],
        warningsVi,
      },
    };
  }

  public commitLeaveDecision(
    input: CommitLeaveDecisionInput,
    actor: ManagerDemoPersona
  ): MultiDomainAdapterResult<LeaveRequestDetailView> {
    const detRes = this.getLeaveRequestDetail(input.requestId, actor);
    if (detRes.ok === false) return detRes;
    const det = detRes.data;

    if (!actor.permission.canApproveLeaveRequests) {
      return {
        ok: false,
        httpStatus: 403,
        code: "FORBIDDEN_LEAVE_APPROVE",
        message: "Tài khoản không có quyền phê duyệt / từ chối Đơn nghỉ phép.",
      };
    }
    if (actor.employeeId === det.request.employeeId) {
      return {
        ok: false,
        httpStatus: 422,
        code: "SELF_APPROVAL_FORBIDDEN",
        message: "Quản lý không được tự xử lý đơn nghỉ phép của chính mình.",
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
        message: `Đơn nghỉ phép đã thay đổi phiên bản (v${det.request.version} ≠ v${input.expectedVersion}).`,
      };
    }

    const rePreview = this.previewLeaveDecision(
      { requestId: input.requestId, decision: input.decision },
      actor
    );
    if (rePreview.ok === false) return rePreview;

    if (
      rePreview.data.expectedBucketSignature !== input.expectedBucketSignature ||
      rePreview.data.previewToken !== input.previewToken
    ) {
      return {
        ok: false,
        httpStatus: 409,
        code: "STALE_DAILY_BUCKET_CONFLICT",
        message:
          "Trạng thái quỹ phép ngày công hoặc ngữ cảnh xem trước đã thay đổi đồng thời. Vui lòng xem trước lại trước khi xác nhận.",
      };
    }

    const note = (input.managerNote ?? "").trim();
    if (input.decision === "REJECT" && note.length < 3) {
      return {
        ok: false,
        httpStatus: 422,
        code: "REJECT_REASON_REQUIRED",
        message: "Vui lòng nhập lý do từ chối đơn nghỉ phép (tối thiểu 3 ký tự).",
      };
    }

    const nowVi = formatNowVietnamDisplay();
    const req = det.request;

    if (input.decision === "APPROVE") {
      if (req.leaveType === "ANNUAL_LEAVE" && det.computedConversion.ok) {
        req.calculationSnapshot = {
          ...det.computedConversion.snapshot,
          capturedAtDisplay: nowVi,
        };
      }
      const addDebit = det.projectedAdditionalAnnualDebitThousandths;
      req.status = "APPROVED";
      req.version += 1;
      req.reservationStatus =
        req.leaveType === "ANNUAL_LEAVE" ? "CONVERTED" : "NONE";
      req.reservedDaysThousandths = 0;
      req.committedAdditionalDebitThousandths =
        req.leaveType === "ANNUAL_LEAVE" ? addDebit : 0;
      req.managerDecisionNote = note || null;
      req.decidedByName = actor.displayName;
      req.decidedByRole = actor.permission.roleLabel;
      req.decidedAtDisplay = nowVi;

      if (req.leaveType === "ANNUAL_LEAVE") {
        this.store.state.leaveLedger.push({
          ledgerEntryId: `LED-${req.requestId}-${req.version}`,
          employeeId: req.employeeId,
          businessWorkDateIso: req.businessWorkDateIso,
          requestId: req.requestId,
          transactionType: "RESERVATION_CONVERT_DEBIT",
          deltaDaysThousandths: -addDebit,
          noteVi:
            addDebit === 0
              ? `Chốt đơn ${req.requestCode} (trừ thêm 0.0 ngày do đã đạt trần 1.0 ngày/ngày công).`
              : `Chốt trừ phép năm ${formatThousandthsToDaysVi(addDebit)} cho đơn ${req.requestCode}.`,
          createdAtDisplay: nowVi,
        });
      }

      // Roster cleanup: ALWAYS executes on approval (including LV-11 zero additional debit & UNPAID)
      if (det.assignment && det.assignment.status === "ACTIVE") {
        det.assignment.status = "REMOVED_BY_LEAVE";
        det.assignment.sourceNote = `Gỡ phân công do duyệt đơn nghỉ ${req.requestCode}`;
        const q = det.shift.skillQuotas[det.assignment.assignedSkillTagId];
        q.assignedActiveCount = Math.max(0, q.assignedActiveCount - 1);
      }

      // Affected Pending Swap invalidation ONLY on the affected shiftInstanceId (preserving unrelated same-day swaps — LV-22 / XDOM-03)
      for (const sw of det.affectedPendingSwaps) {
        sw.status = "INVALIDATED_BY_LEAVE";
        sw.version += 1;
        sw.autoCloseReasonVi = `Tự động đóng do Đơn nghỉ phép ${req.requestCode} trên cùng ca đã được phê duyệt.`;
        sw.auditTrail.push({
          eventId: `AUD-${sw.requestId}-INV-${sw.version}`,
          atDisplay: nowVi,
          actorName: "Hệ thống Nghỉ phép & Lịch ca",
          actorRole: "SYSTEM",
          actionLabelVi: "Hủy hiệu lực do ca đã duyệt nghỉ phép",
          detailVi: sw.autoCloseReasonVi,
          tone: "WARNING",
        });
        this.store.recordPostMutationSnapshot(sw.requestId);
      }

      req.auditTrail.push({
        eventId: `AUD-${req.requestId}-${req.version}`,
        atDisplay: nowVi,
        actorName: actor.displayName,
        actorRole: actor.permission.roleLabel,
        actionLabelVi: "Đã duyệt đơn nghỉ phép",
        detailVi:
          req.leaveType === "ANNUAL_LEAVE"
            ? `Trừ thêm ${formatThousandthsToDaysVi(
                addDebit
              )} vào quỹ phép năm; đã gỡ phân công ca${
                det.affectedPendingSwaps.length > 0
                  ? ` và đóng ${det.affectedPendingSwaps.length} yêu cầu đổi ca treo trên ca này`
                  : ""
              }.`
            : `Duyệt nghỉ không lương (${req.leaveMinutes} phút — 0.0 ngày phép năm); đã gỡ phân công ca.`,
        tone: "SUCCESS",
      });
    } else {
      req.status = "REJECTED";
      req.version += 1;
      if (req.leaveType === "ANNUAL_LEAVE" && req.reservationStatus === "ACTIVE") {
        this.store.state.leaveLedger.push({
          ledgerEntryId: `LED-${req.requestId}-REL-${req.version}`,
          employeeId: req.employeeId,
          businessWorkDateIso: req.businessWorkDateIso,
          requestId: req.requestId,
          transactionType: "RESERVATION_RELEASE",
          deltaDaysThousandths: 0,
          noteVi: `Giải phóng giữ chỗ đơn bị từ chối ${req.requestCode}.`,
          createdAtDisplay: nowVi,
        });
      }
      req.reservationStatus =
        req.leaveType === "ANNUAL_LEAVE" ? "RELEASED" : "NONE";
      req.reservedDaysThousandths = 0;
      req.committedAdditionalDebitThousandths = 0;
      req.managerDecisionNote = note;
      req.decidedByName = actor.displayName;
      req.decidedByRole = actor.permission.roleLabel;
      req.decidedAtDisplay = nowVi;
      req.auditTrail.push({
        eventId: `AUD-${req.requestId}-${req.version}`,
        atDisplay: nowVi,
        actorName: actor.displayName,
        actorRole: actor.permission.roleLabel,
        actionLabelVi: "Từ chối đơn nghỉ phép",
        detailVi: `Giải phóng giữ chỗ (0.0 ngày trừ phép), giữ nguyên phân công ca. Lý do: ${note}`,
        tone: "DANGER",
      });
    }

    this.store.recomputeAllLeaveBalances();
    this.store.recordPostMutationSnapshot(req.requestId);
    if (req.scenarioCode) {
      this.store.recordPostMutationSnapshot(req.scenarioCode);
    }

    return { ok: true, data: this.buildLeaveDetailViewInternal(req, actor) };
  }

  // ==========================================================================
  // MODULE C2 — ĐƠN HỦY NGHỈ PHÉP (LEAVE_CANCEL_REQUEST — FR-LV-11)
  // ==========================================================================

  private buildLeaveCancelDetailViewInternal(
    cancelReq: LeaveCancelApprovalRequest,
    actor: ManagerDemoPersona
  ): LeaveCancelDetailView {
    const targetLeave = this.store.state.leaveRequests.find(
      (l) => l.requestId === cancelReq.targetLeaveRequestId
    )!;
    const employee = this.store.state.employees.find(
      (e) => e.employeeId === cancelReq.employeeId
    )!;
    const shift = this.store.state.shifts.find(
      (s) => s.shiftInstanceId === cancelReq.shiftInstanceId
    )!;
    const currentShiftHolderAssignment =
      this.store.state.assignments.find(
        (a) =>
          a.shiftInstanceId === cancelReq.shiftInstanceId &&
          a.status === "ACTIVE"
      ) ?? null;
    const currentShiftHolderEmployee = currentShiftHolderAssignment
      ? this.store.state.employees.find(
          (e) => e.employeeId === currentShiftHolderAssignment.employeeId
        ) ?? null
      : null;

    const dailyBucketBefore = this.computeAnnualDailyBucket(
      cancelReq.employeeId,
      cancelReq.businessWorkDate,
      cancelReq.businessWorkDateIso
    );

    const dailyBucketAfterExcludingTarget = this.computeAnnualDailyBucket(
      cancelReq.employeeId,
      cancelReq.businessWorkDate,
      cancelReq.businessWorkDateIso,
      { excludeApprovedLeaveId: targetLeave.requestId }
    );

    const projectedRemainingApprovedDebit =
      targetLeave.leaveType === "ANNUAL_LEAVE"
        ? dailyBucketAfterExcludingTarget.approvedDebitThousandths
        : dailyBucketBefore.approvedDebitThousandths;

    const projectedActualReversal =
      targetLeave.leaveType === "ANNUAL_LEAVE"
        ? cancelReq.status === "APPROVED"
          ? cancelReq.actualReversedDaysThousandths ?? 0
          : Math.max(
              0,
              dailyBucketBefore.approvedDebitThousandths -
                projectedRemainingApprovedDebit
            )
        : 0;

    const isZeroReversalDueToRemainingSource =
      targetLeave.leaveType === "ANNUAL_LEAVE" &&
      cancelReq.status === "PENDING" &&
      projectedActualReversal === 0 &&
      projectedRemainingApprovedDebit === 1000;

    const balanceAccount = this.store.state.leaveBalances.find(
      (b) => b.employeeId === cancelReq.employeeId
    )!;

    const checks: LeaveValidationCheck[] = [
      {
        code: "TARGET_LEAVE_APPROVED",
        labelVi: "Trạng thái Đơn nghỉ phép gốc",
        passed:
          cancelReq.status === "APPROVED"
            ? targetLeave.status === "CANCELLED"
            : targetLeave.status === "APPROVED",
        blocking: true,
        detailVi:
          targetLeave.status === "APPROVED"
            ? `Đơn nghỉ gốc ${targetLeave.requestCode} đang có hiệu lực (APPROVED) cho tới khi đơn hủy được duyệt.`
            : `Đơn nghỉ gốc ${targetLeave.requestCode} hiện ở trạng thái ${targetLeave.status}.`,
      },
      {
        code: "PAYROLL_PERIOD_OPEN",
        labelVi: "Trạng thái kỳ công",
        passed: shift.payrollPeriodStatus === "OPEN",
        blocking: true,
        detailVi:
          shift.payrollPeriodStatus === "OPEN"
            ? `${shift.payrollPeriodLabel} đang Mở.`
            : `${shift.payrollPeriodLabel} đã Khóa sổ — chặn mọi chỉnh sửa.`,
      },
      {
        code: "PAST_LEAVE_DATE_AUTHORITY",
        labelVi: "Thẩm quyền hủy phép ngày đã qua",
        passed:
          !cancelReq.isPastLeaveDate ||
          Boolean(actor.permission.canProcessPastLeaveCancellationAsHr),
        blocking: true,
        detailVi: !cancelReq.isPastLeaveDate
          ? "Ngày nghỉ chưa qua — Quản lý có quyền LEAVE_CANCEL_REQUEST_APPROVE được phép xử lý."
          : actor.permission.canProcessPastLeaveCancellationAsHr
          ? "Ngày nghỉ đã qua trong kỳ công mở — Tài khoản HR/Admin được phép thẩm định xử lý (FR-LV-11)."
          : "Ngày nghỉ đã qua — Quản lý vận hành (CHT/Supervisor/OM) bị chặn duyệt; chỉ bộ phận HR/Admin được phép xử lý khi kỳ công còn mở.",
      },
      {
        code: "NO_AUTO_ROSTER_RESTORE",
        labelVi: "Quy tắc lịch ca khi hủy phép (BR-R2-29 / BR-R2-45)",
        passed: true,
        blocking: false,
        detailVi: currentShiftHolderEmployee
          ? `${MANDATORY_NO_AUTO_RESTORE_COPY_VI} Ca hiện đang được xếp hợp lệ cho ${currentShiftHolderEmployee.employeeName} (${currentShiftHolderEmployee.employeeCode}) — giữ nguyên người thay thế.`
          : MANDATORY_NO_AUTO_RESTORE_COPY_VI,
      },
    ];

    let actionBlockReasonVi: string | null = null;
    if (cancelReq.status !== "PENDING") {
      actionBlockReasonVi = "Đơn hủy nghỉ phép đã ở trạng thái kết thúc (chỉ đọc).";
    } else if (!actor.permission.canApproveLeaveCancelRequests) {
      actionBlockReasonVi =
        "Tài khoản không có quyền xử lý Đơn hủy nghỉ phép (thiếu quyền LEAVE_CANCEL_REQUEST_APPROVE).";
    } else if (!this.isInScope(cancelReq.branchId, actor)) {
      actionBlockReasonVi = "Đơn hủy nghỉ phép nằm ngoài phạm vi chi nhánh được phân quyền.";
    } else if (actor.employeeId === cancelReq.employeeId) {
      actionBlockReasonVi = "Quản lý không được tự duyệt đơn hủy nghỉ phép của chính mình.";
    } else if (shift.payrollPeriodStatus !== "OPEN") {
      actionBlockReasonVi = "Kỳ công của ngày nghỉ đã khóa sổ.";
    } else if (
      cancelReq.isPastLeaveDate &&
      !actor.permission.canProcessPastLeaveCancellationAsHr
    ) {
      actionBlockReasonVi =
        "Ngày nghỉ phép đã qua — CHT/Quản lý vận hành không được phép duyệt; vui lòng chuyển bộ phận HR/Admin xử lý.";
    } else if (targetLeave.status !== "APPROVED") {
      actionBlockReasonVi = "Đơn nghỉ phép gốc không còn ở trạng thái Đã duyệt.";
    }

    return {
      cancelRequest: cancelReq,
      targetLeave,
      employee,
      shift,
      currentShiftHolderAssignment,
      currentShiftHolderEmployee,
      dailyBucketBefore,
      projectedRemainingApprovedDebitThousandths: projectedRemainingApprovedDebit,
      projectedActualReversalThousandths: projectedActualReversal,
      isZeroReversalDueToRemainingSource,
      balanceAccount,
      validationChecks: checks,
      noAutoRestoreNoticeVi: MANDATORY_NO_AUTO_RESTORE_COPY_VI,
      canManagerAct: actionBlockReasonVi === null,
      actionBlockReasonVi,
    };
  }

  public listLeaveCancelRequests(
    actor: ManagerDemoPersona,
    filter: LeaveCancelListFilter = {}
  ): MultiDomainAdapterResult<{
    items: LeaveCancelDetailView[];
    counts: {
      pending: number;
      approved: number;
      rejected: number;
      autoRejected: number;
      totalScoped: number;
    };
    filterOptions: LeaveCancelScopedFilterOptions;
  }> {
    const perm = this.assertViewLeaveCancelPermission(actor);
    if (perm.ok === false) return perm;

    const scoped = this.store.state.leaveCancelRequests
      .filter((c) => this.isInScope(c.branchId, actor))
      .map((c) => this.buildLeaveCancelDetailViewInternal(c, actor));

    const counts = {
      pending: scoped.filter((x) => x.cancelRequest.status === "PENDING").length,
      approved: scoped.filter((x) => x.cancelRequest.status === "APPROVED").length,
      rejected: scoped.filter((x) => x.cancelRequest.status === "REJECTED").length,
      autoRejected: scoped.filter((x) => x.cancelRequest.status === "AUTO_REJECTED").length,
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
    const filterOptions: LeaveCancelScopedFilterOptions = {
      branches: branchOptions,
      employees: Array.from(empMap.values()),
    };

    const filtered = scoped.filter((item) => {
      // 01. Mã đơn hủy nghỉ phép
      if (
        filter.cancelRequestCodeQuery &&
        !matchesViContains(
          item.cancelRequest.cancelRequestCode,
          filter.cancelRequestCodeQuery
        )
      ) {
        return false;
      }

      // 02. Thời gian gửi đơn hủy nghỉ phép (strictly cancelRequest.submittedAtDisplay)
      if (
        !isWithinInclusiveDateRange(
          item.cancelRequest.submittedAtDisplay,
          filter.submittedDateFrom,
          filter.submittedDateTo
        )
      ) {
        return false;
      }

      // 03. Trạng thái đơn hủy nghỉ phép
      if (
        filter.statuses &&
        filter.statuses.length > 0 &&
        !filter.statuses.includes(item.cancelRequest.status)
      ) {
        return false;
      }
      if (
        filter.status &&
        filter.status !== "ALL" &&
        item.cancelRequest.status !== filter.status
      ) {
        return false;
      }

      // 04. Lý do hủy nghỉ phép
      if (
        filter.cancelReasonQuery &&
        !matchesViContains(item.cancelRequest.cancelReason, filter.cancelReasonQuery)
      ) {
        return false;
      }

      // 05. Nhân viên
      if (
        filter.employeeIds &&
        filter.employeeIds.length > 0 &&
        !filter.employeeIds.includes(item.cancelRequest.employeeId)
      ) {
        return false;
      }

      // 06. Chi nhánh
      if (
        filter.branchIds &&
        filter.branchIds.length > 0 &&
        !filter.branchIds.includes(item.cancelRequest.branchId)
      ) {
        return false;
      }
      if (
        filter.branchId &&
        filter.branchId !== "ALL" &&
        item.cancelRequest.branchId !== filter.branchId
      ) {
        return false;
      }

      // --- Collapsible "Thông tin đơn nghỉ phép gốc" (strictly targetLeave fields) ---
      // 07. Mã đơn nghỉ phép gốc
      if (
        filter.targetLeaveCodeQuery &&
        !matchesViContains(item.targetLeave.requestCode, filter.targetLeaveCodeQuery)
      ) {
        return false;
      }

      // 08. Thời gian gửi đơn nghỉ phép gốc (strictly targetLeave.submittedAtDisplay)
      if (
        !isWithinInclusiveDateRange(
          item.targetLeave.submittedAtDisplay,
          filter.targetLeaveSubmittedDateFrom,
          filter.targetLeaveSubmittedDateTo
        )
      ) {
        return false;
      }

      // 09. Loại nghỉ gốc
      if (
        filter.targetLeaveTypes &&
        filter.targetLeaveTypes.length > 0 &&
        !filter.targetLeaveTypes.includes(item.targetLeave.leaveType)
      ) {
        return false;
      }

      // 10. Trạng thái đơn nghỉ phép gốc
      if (
        filter.targetLeaveStatuses &&
        filter.targetLeaveStatuses.length > 0 &&
        !filter.targetLeaveStatuses.includes(item.targetLeave.status)
      ) {
        return false;
      }

      // 11. Lý do nghỉ phép gốc
      if (
        filter.targetLeaveReasonQuery &&
        !matchesViContains(
          item.targetLeave.employeeReason,
          filter.targetLeaveReasonQuery
        )
      ) {
        return false;
      }

      // Quick search
      if (filter.searchQuery && filter.searchQuery.trim()) {
        const hay = [
          item.cancelRequest.cancelRequestCode,
          item.cancelRequest.scenarioCode ?? "",
          item.cancelRequest.targetLeaveRequestCode,
          item.employee.employeeName,
          item.employee.employeeCode,
          item.shift.shiftName,
          item.shift.shiftCode,
          item.cancelRequest.businessWorkDate,
          item.cancelRequest.cancelReason,
        ].join(" ");
        if (!matchesViContains(hay, filter.searchQuery)) {
          return false;
        }
      }

      return true;
    });

    return { ok: true, data: { items: filtered, counts, filterOptions } };
  }

  public getLeaveCancelDetail(
    cancelRequestId: string,
    actor: ManagerDemoPersona
  ): MultiDomainAdapterResult<LeaveCancelDetailView> {
    const perm = this.assertViewLeaveCancelPermission(actor);
    if (perm.ok === false) return perm;

    const req = this.store.state.leaveCancelRequests.find(
      (c) => c.cancelRequestId === cancelRequestId
    );
    if (!req) {
      return {
        ok: false,
        httpStatus: 404,
        code: "LEAVE_CANCEL_NOT_FOUND",
        message: `Không tìm thấy đơn hủy nghỉ phép ${cancelRequestId}.`,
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

    this.store.ensureBaselineCaptured(req.cancelRequestId);
    if (req.scenarioCode) {
      this.store.ensureBaselineCaptured(req.scenarioCode);
    }
    return {
      ok: true,
      data: this.buildLeaveCancelDetailViewInternal(req, actor),
    };
  }

  public previewLeaveCancelDecision(
    input: { cancelRequestId: string; decision: "APPROVE" | "REJECT" },
    actor: ManagerDemoPersona
  ): MultiDomainAdapterResult<LeaveCancelDecisionPreview> {
    const detRes = this.getLeaveCancelDetail(input.cancelRequestId, actor);
    if (detRes.ok === false) return detRes;
    const det = detRes.data;

    if (!actor.permission.canApproveLeaveCancelRequests) {
      return {
        ok: false,
        httpStatus: 403,
        code: "FORBIDDEN_LEAVE_CANCEL_APPROVE",
        message:
          "Tài khoản không có quyền xử lý Đơn hủy nghỉ phép (LEAVE_CANCEL_REQUEST_APPROVE).",
      };
    }
    if (actor.employeeId === det.cancelRequest.employeeId) {
      return {
        ok: false,
        httpStatus: 422,
        code: "SELF_APPROVAL_FORBIDDEN",
        message: "Quản lý không được tự xử lý đơn hủy nghỉ phép của chính mình.",
      };
    }
    if (det.cancelRequest.status !== "PENDING") {
      return {
        ok: false,
        httpStatus: 409,
        code: "LEAVE_CANCEL_NOT_PENDING",
        message: `Đơn hủy nghỉ phép đang ở trạng thái ${det.cancelRequest.status}.`,
      };
    }
    if (det.shift.payrollPeriodStatus !== "OPEN") {
      return {
        ok: false,
        httpStatus: 422,
        code: "PAYROLL_PERIOD_LOCKED",
        message: "Kỳ công đã khóa sổ, không thể xử lý đơn hủy nghỉ phép.",
      };
    }
    if (
      det.cancelRequest.isPastLeaveDate &&
      !actor.permission.canProcessPastLeaveCancellationAsHr
    ) {
      return {
        ok: false,
        httpStatus: 403,
        code: "PAST_LEAVE_CANCEL_REQUIRES_HR_ADMIN",
        message:
          "Ngày nghỉ phép đã qua — CHT/Quản lý vận hành bị chặn xử lý; chỉ HR/Admin được phép xử lý khi kỳ công còn mở.",
      };
    }
    if (det.targetLeave.status !== "APPROVED") {
      return {
        ok: false,
        httpStatus: 409,
        code: "TARGET_LEAVE_NOT_APPROVED",
        message: "Đơn nghỉ phép gốc không còn ở trạng thái Đã duyệt.",
      };
    }

    const bucketSig = this.buildBucketSignature(det.dailyBucketBefore);
    const previewToken = `LVCP::${det.cancelRequest.cancelRequestId}::v${det.cancelRequest.version}::tv${det.targetLeave.version}::${bucketSig}::${input.decision}`;
    const warningsVi: string[] = [];
    if (input.decision === "APPROVE" && det.isZeroReversalDueToRemainingSource) {
      warningsVi.push(
        "Trong cùng ngày công vẫn còn một nguồn phép năm Đã duyệt 1.0 ngày còn hiệu lực. Theo trần quỹ phép ngày công, số ngày hoàn lại quỹ phép năm là 0.0 ngày (1.0 - 1.0 = 0.0)."
      );
    }
    if (input.decision === "APPROVE" && det.currentShiftHolderEmployee) {
      warningsVi.push(
        `Ca làm việc hiện đang xếp cho ${det.currentShiftHolderEmployee.employeeName} — hệ thống giữ nguyên phân công hiện tại và không tự động xếp lại ca cho người hủy phép.`
      );
    }

    return {
      ok: true,
      data: {
        cancelRequestId: det.cancelRequest.cancelRequestId,
        decision: input.decision,
        expectedVersion: det.cancelRequest.version,
        expectedTargetLeaveVersion: det.targetLeave.version,
        expectedBucketSignature: bucketSig,
        previewToken,
        targetLeaveCode: det.targetLeave.requestCode,
        previousApprovedDebitLabelVi: formatThousandthsToDaysVi(
          det.dailyBucketBefore.approvedDebitThousandths
        ),
        newApprovedDebitLabelVi:
          input.decision === "APPROVE"
            ? formatThousandthsToDaysVi(
                det.projectedRemainingApprovedDebitThousandths
              )
            : formatThousandthsToDaysVi(
                det.dailyBucketBefore.approvedDebitThousandths
              ),
        actualReversalThousandths:
          input.decision === "APPROVE"
            ? det.projectedActualReversalThousandths
            : 0,
        actualReversalLabelVi:
          input.decision === "APPROVE"
            ? det.targetLeave.leaveType === "UNPAID"
              ? "0.0 ngày phép năm (Đơn gốc là Nghỉ không lương)"
              : formatThousandthsToDaysVi(det.projectedActualReversalThousandths)
            : "0.0 ngày",
        noAutoRestoreMandatoryVi: MANDATORY_NO_AUTO_RESTORE_COPY_VI,
        warningsVi,
      },
    };
  }

  public commitLeaveCancelDecision(
    input: CommitLeaveCancelDecisionInput,
    actor: ManagerDemoPersona
  ): MultiDomainAdapterResult<LeaveCancelDetailView> {
    const detRes = this.getLeaveCancelDetail(input.cancelRequestId, actor);
    if (detRes.ok === false) return detRes;
    const det = detRes.data;

    if (!actor.permission.canApproveLeaveCancelRequests) {
      return {
        ok: false,
        httpStatus: 403,
        code: "FORBIDDEN_LEAVE_CANCEL_APPROVE",
        message: "Tài khoản không có quyền xử lý Đơn hủy nghỉ phép.",
      };
    }
    if (actor.employeeId === det.cancelRequest.employeeId) {
      return {
        ok: false,
        httpStatus: 422,
        code: "SELF_APPROVAL_FORBIDDEN",
        message: "Quản lý không được tự xử lý đơn hủy nghỉ phép của chính mình.",
      };
    }
    if (
      det.cancelRequest.isPastLeaveDate &&
      !actor.permission.canProcessPastLeaveCancellationAsHr
    ) {
      return {
        ok: false,
        httpStatus: 403,
        code: "PAST_LEAVE_CANCEL_REQUIRES_HR_ADMIN",
        message:
          "Ngày nghỉ phép đã qua — CHT/Quản lý vận hành không có quyền duyệt hủy phép quá khứ.",
      };
    }

    const sim = this.store.consumeSimulatedErrorForEntity(
      det.cancelRequest.cancelRequestId
    );
    if (sim) {
      return {
        ok: false,
        httpStatus: sim.httpStatus,
        code: sim.code,
        message: sim.message,
      };
    }

    if (
      det.cancelRequest.version !== input.expectedVersion ||
      det.targetLeave.version !== input.expectedTargetLeaveVersion
    ) {
      return {
        ok: false,
        httpStatus: 409,
        code: "STALE_VERSION_CONFLICT",
        message:
          "Đơn hủy nghỉ phép hoặc đơn nghỉ gốc đã thay đổi phiên bản đồng thời. Vui lòng tải lại.",
      };
    }

    const rePreview = this.previewLeaveCancelDecision(
      { cancelRequestId: input.cancelRequestId, decision: input.decision },
      actor
    );
    if (rePreview.ok === false) return rePreview;

    if (
      rePreview.data.expectedBucketSignature !== input.expectedBucketSignature ||
      rePreview.data.previewToken !== input.previewToken
    ) {
      return {
        ok: false,
        httpStatus: 409,
        code: "STALE_DAILY_BUCKET_CONFLICT",
        message:
          "Trạng thái quỹ phép ngày công không khớp với bản xem trước. Chặn hoàn phép trùng lặp.",
      };
    }

    const note = (input.managerNote ?? "").trim();
    if (input.decision === "REJECT" && note.length < 3) {
      return {
        ok: false,
        httpStatus: 422,
        code: "REJECT_REASON_REQUIRED",
        message: "Vui lòng nhập lý do từ chối đơn hủy nghỉ phép (tối thiểu 3 ký tự).",
      };
    }

    const nowVi = formatNowVietnamDisplay();
    const cancelReq = det.cancelRequest;
    const target = det.targetLeave;

    if (input.decision === "APPROVE") {
      const reversal = det.projectedActualReversalThousandths;
      target.status = "CANCELLED";
      target.reservationStatus =
        target.leaveType === "ANNUAL_LEAVE" ? "RELEASED" : "NONE";
      target.version += 1;
      target.auditTrail.push({
        eventId: `AUD-${target.requestId}-LVC-${target.version}`,
        atDisplay: nowVi,
        actorName: actor.displayName,
        actorRole: actor.permission.roleLabel,
        actionLabelVi: "Đơn nghỉ phép đã được hủy theo Đơn hủy nghỉ phép",
        detailVi: `Hủy hiệu lực theo ${cancelReq.cancelRequestCode}. ${MANDATORY_NO_AUTO_RESTORE_COPY_VI}`,
        tone: "WARNING",
      });

      cancelReq.status = "APPROVED";
      cancelReq.version += 1;
      cancelReq.actualReversedDaysThousandths = reversal;
      cancelReq.managerDecisionNote = note || null;
      cancelReq.decidedByName = actor.displayName;
      cancelReq.decidedByRole = actor.permission.roleLabel;
      cancelReq.decidedAtDisplay = nowVi;

      if (target.leaveType === "ANNUAL_LEAVE") {
        this.store.state.leaveLedger.push({
          ledgerEntryId: `LED-LVC-${cancelReq.cancelRequestId}-${cancelReq.version}`,
          employeeId: cancelReq.employeeId,
          businessWorkDateIso: cancelReq.businessWorkDateIso,
          requestId: cancelReq.cancelRequestId,
          transactionType: "LEAVE_CANCEL_REVERSE",
          deltaDaysThousandths: reversal,
          noteVi: `Hoàn phép LEAVE_CANCEL_REVERSE +${formatThousandthsToDaysVi(
            reversal
          )} từ ${cancelReq.cancelRequestCode} (đơn gốc ${target.requestCode}).`,
          createdAtDisplay: nowVi,
        });

        // AC-R2-14: Recompute daily bucket and promote remaining active PENDING reservations on same workDate
        const bucketAfter = this.computeAnnualDailyBucket(
          cancelReq.employeeId,
          cancelReq.businessWorkDate,
          cancelReq.businessWorkDateIso
        );
        let remainingPendingCap = bucketAfter.pendingReservationThousandths;
        const siblingPendingLeaves = this.store.state.leaveRequests.filter(
          (l) =>
            l.employeeId === cancelReq.employeeId &&
            l.businessWorkDateIso === cancelReq.businessWorkDateIso &&
            l.leaveType === "ANNUAL_LEAVE" &&
            !l.isLegacyHistoricalMultiShift &&
            l.status === "PENDING" &&
            l.reservationStatus === "ACTIVE"
        );
        for (const sib of siblingPendingLeaves) {
          const sibConv =
            sib.calculationSnapshot?.shiftConvertedDaysThousandths ?? 0;
          const alloc = Math.min(remainingPendingCap, sibConv);
          const prevRes = sib.reservedDaysThousandths;
          sib.reservedDaysThousandths = alloc;
          remainingPendingCap = Math.max(0, remainingPendingCap - alloc);
          if (alloc > prevRes) {
            this.store.state.leaveLedger.push({
              ledgerEntryId: `LED-PROM-${sib.requestId}-${cancelReq.version}`,
              employeeId: sib.employeeId,
              businessWorkDateIso: sib.businessWorkDateIso,
              requestId: sib.requestId,
              transactionType: "RESERVATION_HOLD",
              deltaDaysThousandths: -(alloc - prevRes),
              noteVi: `Tái phân bổ giữ chỗ +${formatThousandthsToDaysVi(
                alloc - prevRes
              )} cho đơn chờ duyệt ${sib.requestCode} sau khi hủy ${target.requestCode} (AC-R2-14).`,
              createdAtDisplay: nowVi,
            });
          }
        }
      }

      // STRICT RULE (BR-R2-29 / BR-R2-45): DO NOT touch assignments, registrations, or closed swaps!
      cancelReq.auditTrail.push({
        eventId: `AUD-${cancelReq.cancelRequestId}-${cancelReq.version}`,
        atDisplay: nowVi,
        actorName: actor.displayName,
        actorRole: actor.permission.roleLabel,
        actionLabelVi: "Đã duyệt đơn hủy nghỉ phép",
        detailVi: `${
          target.leaveType === "ANNUAL_LEAVE"
            ? `Hoàn quỹ phép năm +${formatThousandthsToDaysVi(reversal)} (LEAVE_CANCEL_REVERSE).`
            : "Hủy đơn nghỉ không lương (hoàn 0.0 ngày phép năm)."
        } ${MANDATORY_NO_AUTO_RESTORE_COPY_VI}`,
        tone: "SUCCESS",
      });
    } else {
      cancelReq.status = "REJECTED";
      cancelReq.version += 1;
      cancelReq.actualReversedDaysThousandths = 0;
      cancelReq.managerDecisionNote = note;
      cancelReq.decidedByName = actor.displayName;
      cancelReq.decidedByRole = actor.permission.roleLabel;
      cancelReq.decidedAtDisplay = nowVi;
      cancelReq.auditTrail.push({
        eventId: `AUD-${cancelReq.cancelRequestId}-${cancelReq.version}`,
        atDisplay: nowVi,
        actorName: actor.displayName,
        actorRole: actor.permission.roleLabel,
        actionLabelVi: "Từ chối đơn hủy nghỉ phép",
        detailVi: `Giữ nguyên hiệu lực đơn nghỉ gốc ${target.requestCode}. Lý do: ${note}`,
        tone: "DANGER",
      });
    }

    this.store.recomputeAllLeaveBalances();
    this.store.recordPostMutationSnapshot(cancelReq.cancelRequestId);
    this.store.recordPostMutationSnapshot(target.requestId);
    if (cancelReq.scenarioCode) {
      this.store.recordPostMutationSnapshot(cancelReq.scenarioCode);
    }

    return {
      ok: true,
      data: this.buildLeaveCancelDetailViewInternal(cancelReq, actor),
    };
  }

  /**
   * Helper used by XDOM-04 to submit a Leave Cancel Request after approving an R2.0 Leave Request.
   */
  public submitLeaveCancelForApprovedLeave(input: {
    targetLeaveRequestId: string;
    cancelReason: string;
    cancelRequestId?: string;
    cancelRequestCode?: string;
    scenarioCode?: string;
    isPastLeaveDate?: boolean;
  }): MultiDomainAdapterResult<LeaveCancelApprovalRequest> {
    const target = this.store.state.leaveRequests.find(
      (l) => l.requestId === input.targetLeaveRequestId
    );
    if (!target) {
      return {
        ok: false,
        httpStatus: 404,
        code: "TARGET_LEAVE_NOT_FOUND",
        message: "Không tìm thấy đơn nghỉ phép gốc.",
      };
    }
    if (target.status !== "APPROVED") {
      return {
        ok: false,
        httpStatus: 422,
        code: "TARGET_LEAVE_NOT_APPROVED",
        message: "Chỉ được gửi đơn hủy cho đơn nghỉ phép đang ở trạng thái Đã duyệt.",
      };
    }
    const existingPending = this.store.state.leaveCancelRequests.find(
      (c) =>
        c.targetLeaveRequestId === target.requestId && c.status === "PENDING"
    );
    if (existingPending) {
      return {
        ok: false,
        httpStatus: 409,
        code: "DUPLICATE_PENDING_LEAVE_CANCEL",
        message: `Đơn nghỉ ${target.requestCode} đã có đơn hủy đang Chờ duyệt (${existingPending.cancelRequestCode}).`,
      };
    }
    const seq = this.store.state.leaveCancelRequests.length + 101;
    const nowVi = formatNowVietnamDisplay();
    const cancelRequestId = input.cancelRequestId ?? `LVC-REQ-NEW-${seq}`;
    const created: LeaveCancelApprovalRequest = {
      domain: "LEAVE_CANCEL_REQUEST",
      cancelRequestId,
      cancelRequestCode: input.cancelRequestCode ?? `LVC-2026-N${seq}`,
      scenarioCode: input.scenarioCode,
      targetLeaveRequestId: target.requestId,
      targetLeaveRequestCode: target.requestCode,
      status: "PENDING",
      version: 1,
      employeeId: target.employeeId,
      branchId: target.branchId,
      branchName: target.branchName,
      shiftInstanceId: target.shiftInstanceId,
      businessWorkDate: target.businessWorkDate,
      businessWorkDateIso: target.businessWorkDateIso,
      isPastLeaveDate: input.isPastLeaveDate ?? false,
      cancelReason: input.cancelReason,
      submittedAtDisplay: nowVi,
      actualReversedDaysThousandths: null,
      managerDecisionNote: null,
      decidedByName: null,
      decidedByRole: null,
      decidedAtDisplay: null,
      autoRejectedReasonVi: null,
      auditTrail: [
        {
          eventId: `AUD-${cancelRequestId}-1`,
          atDisplay: nowVi,
          actorName: "Nhân viên",
          actorRole: "Nhân viên",
          actionLabelVi: "Gửi đơn hủy nghỉ phép",
          detailVi: `Đề nghị hủy đơn nghỉ đã duyệt ${target.requestCode}.`,
          tone: "NEUTRAL",
        },
      ],
    };
    target.linkedCancelRequestId = cancelRequestId;
    this.store.state.leaveCancelRequests.push(created);
    return { ok: true, data: created };
  }

  /**
   * FR-LV-11 & BR-R2-25: Employee cancels a PENDING leave request directly without
   * creating a LeaveCancelRequest. Releases ACTIVE reservation immediately with
   * zero LEAVE_CANCEL_REVERSE ledger entries.
   */
  public employeeCancelPendingLeaveDirectly(
    requestId: string
  ): MultiDomainAdapterResult<LeaveApprovalRequest> {
    const req = this.store.state.leaveRequests.find((l) => l.requestId === requestId);
    if (!req) {
      return {
        ok: false,
        httpStatus: 404,
        code: "LEAVE_REQUEST_NOT_FOUND",
        message: "Không tìm thấy đơn nghỉ phép.",
      };
    }
    if (req.status !== "PENDING") {
      return {
        ok: false,
        httpStatus: 409,
        code: "DIRECT_CANCEL_REQUIRES_PENDING",
        message:
          "Chỉ đơn nghỉ phép đang Chờ duyệt mới được hủy trực tiếp; đơn Đã duyệt phải tạo Đơn hủy nghỉ phép.",
      };
    }
    const nowVi = formatNowVietnamDisplay();
    req.status = "CANCELLED";
    req.version += 1;
    if (req.leaveType === "ANNUAL_LEAVE" && req.reservationStatus === "ACTIVE") {
      this.store.state.leaveLedger.push({
        ledgerEntryId: `LED-DIRCAN-${req.requestId}-${req.version}`,
        employeeId: req.employeeId,
        businessWorkDateIso: req.businessWorkDateIso,
        requestId: req.requestId,
        transactionType: "RESERVATION_RELEASE",
        deltaDaysThousandths: 0,
        noteVi: `Nhân viên hủy trực tiếp đơn đang chờ duyệt ${req.requestCode} — giải phóng giữ chỗ (không qua LeaveCancelRequest).`,
        createdAtDisplay: nowVi,
      });
    }
    req.reservationStatus =
      req.leaveType === "ANNUAL_LEAVE" ? "RELEASED" : "NONE";
    req.reservedDaysThousandths = 0;
    req.auditTrail.push({
      eventId: `AUD-${req.requestId}-DIRCAN-${req.version}`,
      atDisplay: nowVi,
      actorName: "Nhân viên",
      actorRole: "Nhân viên",
      actionLabelVi: "Nhân viên hủy trực tiếp đơn chờ duyệt",
      detailVi: "Đơn đang PENDING được hủy trực tiếp và giải phóng giữ chỗ ngay lập tức.",
      tone: "WARNING",
    });
    this.store.recomputeAllLeaveBalances();
    this.store.recordPostMutationSnapshot(req.requestId);
    if (req.scenarioCode) this.store.recordPostMutationSnapshot(req.scenarioCode);
    return { ok: true, data: req };
  }
}

export const leaveApprovalAdapter = new LocalDemoLeaveApprovalAdapter();

export interface Lv28SubordinateVariantCheck {
  variantId: "LV-28-A" | "LV-28-B" | "LV-28-C" | "LV-28-D" | "LV-28-E" | "LV-28-F";
  labelVi: string;
  expectedDisposition: "BLOCK" | "ALLOW";
  expectedErrorCode: string | null;
  passed: boolean;
  untouchedInvariantsVerified: {
    leaveRequestStatus: boolean;
    leaveReservation: boolean;
    annualDailyBucket: boolean;
    leaveBalance: boolean;
    leaveLedger: boolean;
    shiftAssignment: boolean;
    calculationSnapshot: boolean;
  } | null;
  detailVi: string;
}

/**
 * FIX-03 (HH-783 R2.0 · BR-R2-01..04, BR-R2-09..12, AC-R2-03):
 * Runs all 6 subordinate conversion-guard test variants inside canonical scenario LV-28
 * against isolated MultiDomainOperationalStore instances, verifying pre-rounding & post-rounding
 * guards and all 7 untouched state invariants on every blocked variant.
 */
export function runLv28SubordinateVariantsVerification(
  actor: ManagerDemoPersona
): { allPassed: boolean; variants: Lv28SubordinateVariantCheck[] } {
  const specs: Array<{
    variantId: Lv28SubordinateVariantCheck["variantId"];
    labelVi: string;
    leaveMinutes: number;
    standardLeaveMinutes: number | null;
    roundingRule: LeavePolicyVersionShiftRule["roundingRule"];
    minimumLeaveBlockThousandths: number;
    expectedDisposition: "BLOCK" | "ALLOW";
    expectedErrorCode: string | null;
  }> = [
    {
      variantId: "LV-28-A",
      labelVi: "600/480 phút (thô 1.25 > 1.0, EXACT_RATIO sau làm tròn 1.25 > 1.0) -> CHẶN",
      leaveMinutes: 600,
      standardLeaveMinutes: 480,
      roundingRule: "EXACT_RATIO",
      minimumLeaveBlockThousandths: 500,
      expectedDisposition: "BLOCK",
      expectedErrorCode: "CONVERTED_DAYS_OUT_OF_RANGE",
    },
    {
      variantId: "LV-28-B",
      labelVi: "550/480 phút + HALF_DAY_NEAREST (thô 1.1458 > 1.0 dù làm tròn 0.5 gần nhất sẽ về 1.0) -> CHẶN TRƯỚC LÀM TRÒN",
      leaveMinutes: 550,
      standardLeaveMinutes: 480,
      roundingRule: "HALF_DAY_NEAREST",
      minimumLeaveBlockThousandths: 500,
      expectedDisposition: "BLOCK",
      expectedErrorCode: "CONVERTED_DAYS_OUT_OF_RANGE",
    },
    {
      variantId: "LV-28-C",
      labelVi: "480/480 phút (thô = 1.0, sau làm tròn = 1.0) -> CHO PHÉP DUYỆT HỢP LỆ",
      leaveMinutes: 480,
      standardLeaveMinutes: 480,
      roundingRule: "EXACT_RATIO",
      minimumLeaveBlockThousandths: 500,
      expectedDisposition: "ALLOW",
      expectedErrorCode: null,
    },
    {
      variantId: "LV-28-D",
      labelVi: "470/480 phút + MINIMUM_BLOCK_CEIL 0.6d (thô 0.979 <= 1.0 nhưng làm tròn lên 1.2 > 1.0) -> CHẶN SAU LÀM TRÒN",
      leaveMinutes: 470,
      standardLeaveMinutes: 480,
      roundingRule: "MINIMUM_BLOCK_CEIL",
      minimumLeaveBlockThousandths: 600,
      expectedDisposition: "BLOCK",
      expectedErrorCode: "CONVERTED_DAYS_OUT_OF_RANGE",
    },
    {
      variantId: "LV-28-E",
      labelVi: "Thiếu standardLeaveMinutes (null) -> CHẶN MISSING_SHIFT_CONVERSION_CONFIG (không fallback 480)",
      leaveMinutes: 480,
      standardLeaveMinutes: null,
      roundingRule: "EXACT_RATIO",
      minimumLeaveBlockThousandths: 500,
      expectedDisposition: "BLOCK",
      expectedErrorCode: "MISSING_SHIFT_CONVERSION_CONFIG",
    },
    {
      variantId: "LV-28-F",
      labelVi: "480.2/480 phút (thô 1.000417 vượt 1.0 một lượng epsilon dù Math.round phần nghìn = 1000) -> CHẶN TRƯỚC LÀM TRÒN",
      leaveMinutes: 480.2,
      standardLeaveMinutes: 480,
      roundingRule: "EXACT_RATIO",
      minimumLeaveBlockThousandths: 500,
      expectedDisposition: "BLOCK",
      expectedErrorCode: "CONVERTED_DAYS_OUT_OF_RANGE",
    },
  ];

  const variants: Lv28SubordinateVariantCheck[] = specs.map((spec) => {
    const isolatedStore = new MultiDomainOperationalStore();
    const adapter = new LocalDemoLeaveApprovalAdapter(isolatedStore);
    const req = isolatedStore.state.leaveRequests.find(
      (r) => r.requestId === "LV-REQ-028"
    )!;
    const shift = isolatedStore.state.shifts.find(
      (s) => s.shiftInstanceId === req.shiftInstanceId
    )!;

    // Bind isolated globalShiftId + policyVersionId so variant policyRule resolves deterministically
    const variantGlobalShiftId = `GS-LV28-${spec.variantId}`;
    const variantPolicyVersionId = "LP-R2-2026-LV28-VAR";
    shift.globalShiftId = variantGlobalShiftId;
    req.policyVersionId = variantPolicyVersionId;
    req.leaveMinutes = spec.leaveMinutes;
    const updatedRule: LeavePolicyVersionShiftRule = {
      policyVersionId: variantPolicyVersionId,
      policyVersionLabel: "Chính sách phép R2.0 (Kiểm thử biến thể LV-28)",
      globalShiftId: variantGlobalShiftId,
      standardLeaveMinutes: spec.standardLeaveMinutes,
      minimumLeaveBlockThousandths: spec.minimumLeaveBlockThousandths,
      roundingRule: spec.roundingRule,
      allowNegativeBalance: false,
    };
    isolatedStore.state.policyRules.push(updatedRule);

    if (spec.expectedDisposition === "ALLOW") {
      req.reservationStatus = "ACTIVE";
      req.reservedDaysThousandths = 1000;
      isolatedStore.recomputeAllLeaveBalances();

      const unitConv = computeR2ShiftLeaveConversion({
        leaveMinutes: spec.leaveMinutes,
        globalShiftId: shift.globalShiftId,
        policyRule: updatedRule,
      });
      const prev = adapter.previewLeaveDecision(
        { requestId: req.requestId, decision: "APPROVE" },
        actor
      );
      if (unitConv.ok === false || prev.ok === false) {
        return {
          variantId: spec.variantId,
          labelVi: spec.labelVi,
          expectedDisposition: "ALLOW",
          expectedErrorCode: null,
          passed: false,
          untouchedInvariantsVerified: null,
          detailVi: `Kỳ vọng ALLOW nhưng bị chặn: ${
            prev.ok === false
              ? `${prev.code} (${prev.message})`
              : unitConv.ok === false
              ? unitConv.errorCode
              : ""
          }`,
        };
      }
      const commit = adapter.commitLeaveDecision(
        {
          requestId: req.requestId,
          decision: "APPROVE",
          expectedVersion: prev.data.expectedVersion,
          expectedBucketSignature: prev.data.expectedBucketSignature,
          previewToken: prev.data.previewToken,
          managerNote: "Kiểm chứng LV-28-C tỷ lệ chuẩn 480/480 = 1.0 ngày.",
        },
        actor
      );
      const asgAfter = isolatedStore.state.assignments.find(
        (a) => a.assignmentId === req.assignmentId
      )!;
      const passed =
        commit.ok === true &&
        commit.data.request.status === "APPROVED" &&
        commit.data.request.calculationSnapshot?.shiftConvertedDaysThousandths === 1000 &&
        asgAfter.status === "REMOVED_BY_LEAVE";
      return {
        variantId: spec.variantId,
        labelVi: spec.labelVi,
        expectedDisposition: "ALLOW",
        expectedErrorCode: null,
        passed,
        untouchedInvariantsVerified: null,
        detailVi: passed
          ? "480/480 = 1.000 ngày -> 200 APPROVED, snapshot=1.0d, gỡ phân công REMOVED_BY_LEAVE."
          : "Commit LV-28-C không đạt trạng thái APPROVED hợp lệ.",
      };
    }

    // BLOCK disposition: snapshot all 7 domain invariants BEFORE preview/commit attempts
    isolatedStore.recomputeAllLeaveBalances();
    const statusBefore = `${req.status}@v${req.version}`;
    const reservationBefore = `${req.reservationStatus}:${req.reservedDaysThousandths}`;
    const bucketBefore = JSON.stringify(
      adapter.computeAnnualDailyBucket(
        req.employeeId,
        req.businessWorkDate,
        req.businessWorkDateIso
      )
    );
    const balanceBefore = JSON.stringify(
      isolatedStore.state.leaveBalances.find(
        (b) => b.employeeId === req.employeeId
      )
    );
    const ledgerBefore = JSON.stringify(isolatedStore.state.leaveLedger);
    const assignmentBefore = JSON.stringify(
      isolatedStore.state.assignments.find(
        (a) => a.assignmentId === req.assignmentId
      )
    );
    const snapshotBefore = JSON.stringify(req.calculationSnapshot);

    const unitConv = computeR2ShiftLeaveConversion({
      leaveMinutes: spec.leaveMinutes,
      globalShiftId: shift.globalShiftId,
      policyRule: updatedRule,
    });
    const prev = adapter.previewLeaveDecision(
      { requestId: req.requestId, decision: "APPROVE" },
      actor
    );
    const commit = adapter.commitLeaveDecision(
      {
        requestId: req.requestId,
        decision: "APPROVE",
        expectedVersion: req.version,
        expectedBucketSignature: "FORCED_PROBE",
        previewToken: "FORCED_PROBE",
      },
      actor
    );

    const invariants = {
      leaveRequestStatus: `${req.status}@v${req.version}` === statusBefore,
      leaveReservation:
        `${req.reservationStatus}:${req.reservedDaysThousandths}` ===
        reservationBefore,
      annualDailyBucket:
        JSON.stringify(
          adapter.computeAnnualDailyBucket(
            req.employeeId,
            req.businessWorkDate,
            req.businessWorkDateIso
          )
        ) === bucketBefore,
      leaveBalance:
        JSON.stringify(
          isolatedStore.state.leaveBalances.find(
            (b) => b.employeeId === req.employeeId
          )
        ) === balanceBefore,
      leaveLedger:
        JSON.stringify(isolatedStore.state.leaveLedger) === ledgerBefore,
      shiftAssignment:
        JSON.stringify(
          isolatedStore.state.assignments.find(
            (a) => a.assignmentId === req.assignmentId
          )
        ) === assignmentBefore,
      calculationSnapshot:
        JSON.stringify(req.calculationSnapshot) === snapshotBefore,
    };

    const allInvariantsUntouched = Object.values(invariants).every(Boolean);
    const blockedProperly =
      unitConv.ok === false &&
      unitConv.errorCode === spec.expectedErrorCode &&
      prev.ok === false &&
      prev.httpStatus === 422 &&
      prev.code === spec.expectedErrorCode &&
      commit.ok === false &&
      commit.httpStatus === 422 &&
      commit.code === spec.expectedErrorCode;

    return {
      variantId: spec.variantId,
      labelVi: spec.labelVi,
      expectedDisposition: "BLOCK",
      expectedErrorCode: spec.expectedErrorCode,
      passed: blockedProperly && allInvariantsUntouched,
      untouchedInvariantsVerified: invariants,
      detailVi:
        blockedProperly && allInvariantsUntouched
          ? `Chặn đúng 422 ${spec.expectedErrorCode}; bảo toàn 7/7 bất biến (Status, Reservation, Bucket, Balance, Ledger, Assignment, Snapshot).`
          : `Sai lệch chốt chặn hoặc rò rỉ đột biến trên ${spec.variantId}.`,
    };
  });

  return {
    allPassed: variants.every((v) => v.passed),
    variants,
  };
}
