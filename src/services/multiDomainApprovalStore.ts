/**
 * HMK HRM Mobile — Shared Multi-Domain Operational Store (R1.2.3)
 *
 * Provides deterministic in-memory operational state shared across:
 * - Shift Swap Adapter (SW-01..SW-17)
 * - Shift Registration Cancellation Adapter (SRC-01..SRC-18)
 * - Leave Request & Leave Cancellation Adapter (LV-01..LV-28, LVC-01..LVC-14)
 * - Cross-Domain Integration Scenarios (XDOM-01..XDOM-09)
 *
 * Strictly isolated from Attendance Ticket Approval Adapter (SC-01..SC-30)
 * and from Human BA Review persistence so domain/scenario resets never wipe
 * Attendance ticket state or Human BA review statuses/notes.
 */

import {
  createInitialMultiDomainSeed,
  SKILL_TAG_CATALOG,
  type MultiDomainInitialStateSeed,
} from "@/data/managerMultiDomainDemoData";
import type {
  OperationalShiftInstance,
  QcBeforeAfterDiffRow,
  QcDomainKey,
  QcDomainTechnicalInspectorModel,
  QcScenarioDependencyPlan,
  ShiftSwapRequest,
  SkillTagId,
} from "@/types/managerMultiDomainApproval";

/**
 * Deterministic QC reference clock (QC-09 §50) so seeded time-fence, cutoff,
 * and past-date assertions never drift regardless of real calendar clock.
 */
export const AS_OF_QC_REFERENCE_ISO = "2026-11-12T09:00:00+07:00";
export const AS_OF_QC_REFERENCE_DISPLAY = "12/11/2026 09:00";
export const DEFAULT_SHIFT_SWAP_TIME_FENCE_LEAD_MINUTES = 240;

export function formatNowVietnamDisplay(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    map[part.type] = part.value;
  }
  return `${map.day}/${map.month}/${map.year} ${map.hour}:${map.minute}`;
}

export function formatIsoVietnamDisplay(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return AS_OF_QC_REFERENCE_DISPLAY;
  return formatNowVietnamDisplay(new Date(ms));
}

export interface EvaluatedShiftSwapTimeFence {
  passed: boolean;
  businessClockIso: string;
  businessClockDisplayVi: string;
  cutoffIso: string;
  cutoffDisplayVi: string;
  leadMinutes: number;
  policyLabelVi: string;
  detailVi: string;
}

/**
 * Single source of truth for Shift Swap Time Fence evaluation (SW-F05 / FRS §5.3).
 * Computes cutoff from shift.startDateTimeIso minus existing policy leadMinutes (default 4 hours)
 * and compares live against the controlled Business Clock (or historical decidedBusinessClockIso
 * for already-terminal requests). Never trusts a stale static boolean for pending requests.
 */
export function evaluateShiftSwapTimeFence(
  req: ShiftSwapRequest,
  shift: OperationalShiftInstance,
  activeBusinessClockIso: string
): EvaluatedShiftSwapTimeFence {
  const leadMinutes =
    typeof req.timeFenceLeadMinutes === "number" && req.timeFenceLeadMinutes >= 0
      ? req.timeFenceLeadMinutes
      : DEFAULT_SHIFT_SWAP_TIME_FENCE_LEAD_MINUTES;
  const shiftStartMs = Date.parse(shift.startDateTimeIso);
  const cutoffMs = shiftStartMs - leadMinutes * 60_000;
  const cutoffIso = new Date(cutoffMs).toISOString();
  const cutoffDisplayVi = formatNowVietnamDisplay(new Date(cutoffMs));

  const isTerminalWithDecisionClock =
    req.status !== "WAITING_MANAGER" &&
    req.status !== "WAITING_PEER" &&
    Boolean(req.decidedBusinessClockIso);

  const effectiveClockIso = isTerminalWithDecisionClock
    ? (req.decidedBusinessClockIso as string)
    : activeBusinessClockIso;
  const effectiveClockMs = Date.parse(effectiveClockIso);
  const businessClockDisplayVi = formatIsoVietnamDisplay(effectiveClockIso);

  const passed =
    !Number.isNaN(effectiveClockMs) &&
    !Number.isNaN(cutoffMs) &&
    effectiveClockMs <= cutoffMs;

  const hoursLabel =
    leadMinutes % 60 === 0
      ? `Trước giờ vào ca ${leadMinutes / 60} giờ`
      : `Trước giờ vào ca ${leadMinutes} phút`;

  const detailVi = passed
    ? `Trong thời hạn cho phép (Hạn chót: ${cutoffDisplayVi} · ${hoursLabel}).`
    : `Đã quá hạn mốc khóa đổi ca (${cutoffDisplayVi}).`;

  return {
    passed,
    businessClockIso: effectiveClockIso,
    businessClockDisplayVi,
    cutoffIso,
    cutoffDisplayVi,
    leadMinutes,
    policyLabelVi: `${hoursLabel} (${cutoffDisplayVi})`,
    detailVi,
  };
}

export function formatThousandthsToDaysVi(thousandths: number): string {
  const sign = thousandths < 0 ? "-" : "";
  const abs = Math.abs(thousandths);
  const whole = Math.floor(abs / 1000);
  const frac = abs % 1000;
  if (frac === 0) return `${sign}${whole}.0 ngày`;
  if (frac % 100 === 0) return `${sign}${whole}.${frac / 100} ngày`;
  if (frac % 10 === 0) {
    return `${sign}${whole}.${String(frac / 10).padStart(2, "0")} ngày`;
  }
  return `${sign}${whole}.${String(frac).padStart(3, "0")} ngày`;
}

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

export interface CompactDomainStateSnapshot {
  capturedAtDisplay: string;
  entries: Record<string, { categoryVi: string; labelVi: string; valueVi: string }>;
}

export interface QcSimulatedCommitError {
  httpStatus: 409 | 422;
  code: string;
  message: string;
}

export class MultiDomainOperationalStore {
  public state: MultiDomainInitialStateSeed;
  private baselineSnapshotsByKey: Map<string, CompactDomainStateSnapshot> = new Map();
  private latestSnapshotsByKey: Map<string, CompactDomainStateSnapshot> = new Map();
  /** Entity-scoped conflict injectors (QC-09 §48) so unrelated requests are never hit */
  private qcTargetedCommitErrors: Map<string, QcSimulatedCommitError> = new Map();
  /** Legacy global fallback preserved for R1.2 compatibility */
  public qcNextCommitSimulatedError: QcSimulatedCommitError | null = null;
  /** Controlled Business Clock override for deterministic Time Fence simulation (SW-F05) */
  private qcBusinessClockOverrideIso: string | null = null;

  constructor() {
    this.state = createInitialMultiDomainSeed();
    this.recomputeAllLeaveBalances();
  }

  public getBusinessClockIso(entitySimulatedClockIso?: string | null): string {
    return (
      this.qcBusinessClockOverrideIso ??
      entitySimulatedClockIso ??
      AS_OF_QC_REFERENCE_ISO
    );
  }

  public setBusinessClockOverrideIso(iso: string | null): void {
    this.qcBusinessClockOverrideIso = iso;
  }

  public resetAllMultiDomainData(): void {
    this.state = createInitialMultiDomainSeed();
    this.recomputeAllLeaveBalances();
    this.baselineSnapshotsByKey.clear();
    this.latestSnapshotsByKey.clear();
    this.qcTargetedCommitErrors.clear();
    this.qcNextCommitSimulatedError = null;
    this.qcBusinessClockOverrideIso = null;
  }

  /**
   * Resets a single domain without disturbing unrelated domains, Attendance SC-01..SC-30,
   * or Human BA review notes/statuses.
   */
  public resetDomain(domain: Exclude<QcDomainKey, "ATTENDANCE">): void {
    const fresh = createInitialMultiDomainSeed();
    this.qcTargetedCommitErrors.clear();
    this.qcNextCommitSimulatedError = null;
    this.qcBusinessClockOverrideIso = null;

    if (domain === "CROSS_DOMAIN") {
      this.state.leaveCancelRequests = this.state.leaveCancelRequests.filter(
        (c) => c.cancelRequestId !== "LVC-XDOM-04"
      );
      this.replaceMatchingEntities(fresh, (sc, id) =>
        Boolean(sc?.startsWith("XDOM-") || id.includes("XDOM"))
      );
      this.recomputeAllLeaveBalances();
      return;
    }
    if (domain === "SHIFT_SWAP") {
      this.replaceMatchingEntities(fresh, (sc, id) =>
        Boolean(
          sc?.startsWith("SW-") ||
            id.startsWith("SW-REQ-") ||
            id.startsWith("SW-SUP-")
        )
      );
      return;
    }
    if (domain === "SHIFT_REGISTRATION_CANCELLATION") {
      this.state.srcRequests = this.state.srcRequests.filter(
        (r) => !r.requestId.startsWith("SRC-REQ-NEW-")
      );
      this.replaceMatchingEntities(fresh, (sc, id) =>
        Boolean(sc?.startsWith("SRC-") || id.startsWith("SRC-REQ-"))
      );
      return;
    }
    if (domain === "LEAVE_REQUEST") {
      this.replaceMatchingEntities(fresh, (sc, id) =>
        Boolean(
          sc?.startsWith("LV-") ||
            id.startsWith("LV-REQ-0") ||
            id.startsWith("LV-SUP-") ||
            id.startsWith("SW-LINK-LV")
        )
      );
      this.recomputeAllLeaveBalances();
      return;
    }
    if (domain === "LEAVE_CANCEL_REQUEST") {
      this.state.leaveCancelRequests = this.state.leaveCancelRequests.filter(
        (c) => !c.cancelRequestId.startsWith("LVC-REQ-NEW-")
      );
      this.replaceMatchingEntities(fresh, (sc, id) =>
        Boolean(
          sc?.startsWith("LVC-") ||
            id.startsWith("LVC-REQ-") ||
            id.startsWith("LV-TGT-LVC") ||
            id === "LV-SUP-LVC13B" ||
            id === "LV-REQ-LVC14-PEND"
        )
      );
      this.recomputeAllLeaveBalances();
    }
  }

  /**
   * Computes explicit dependency-aware reset scope (QC-09 §49) before resetting a scenario.
   */
  public getScenarioResetDependencyPlan(
    scenarioId: string
  ): QcScenarioDependencyPlan {
    if (scenarioId.startsWith("SC-")) {
      return {
        scenarioId,
        dependencyGroupId: `ATT-${scenarioId}`,
        primaryEntityId: scenarioId,
        affectedEntitiesSummaryVi: [
          `Ticket chấm công ${scenarioId} thuộc bộ dữ liệu Attendance Adapter riêng biệt.`,
        ],
        coupledScenarioIds: [],
        preservesBaReviewRecords: true,
        attendanceScopeDisclosureVi:
          "Kịch bản Ticket chấm công (SC-01..SC-30) sử dụng kho dữ liệu Attendance riêng; thao tác khôi phục tại miền Chấm công sẽ khôi phục bộ dữ liệu mẫu 30 Ticket chấm công mà không ảnh hưởng Đổi ca, Hủy ĐK ca, Nghỉ phép hay Ghi chú BA Review.",
      };
    }

    const fresh = createInitialMultiDomainSeed();
    const affected: string[] = [];
    const coupled = new Set<string>();
    let primaryEntityId = scenarioId;
    let dependencyGroupId = `ISO-${scenarioId}`;

    for (const sw of fresh.shiftSwaps) {
      if (
        sw.scenarioCode === scenarioId ||
        (scenarioId === "SW-16" && sw.requestId === "SW-SUP-16-PRIOR") ||
        (scenarioId === "LV-11" && sw.requestId === "SW-LINK-LV11") ||
        (scenarioId === "LV-22" && sw.requestId.startsWith("SW-LINK-LV22"))
      ) {
        if (sw.scenarioCode === scenarioId) primaryEntityId = sw.requestId;
        affected.push(`Đổi ca ${sw.requestCode} (Ca ${sw.shiftInstanceId})`);
      }
    }

    for (const src of fresh.srcRequests) {
      if (src.scenarioCode === scenarioId) {
        primaryEntityId = src.requestId;
        affected.push(
          `Hủy đăng ký ca ${src.requestCode} · Đăng ký ${src.registrationId} · Ca ${src.shiftInstanceId}`
        );
      }
    }

    for (const lvc of fresh.leaveCancelRequests) {
      if (lvc.scenarioCode === scenarioId) {
        primaryEntityId = lvc.cancelRequestId;
        affected.push(
          `Đơn hủy phép ${lvc.cancelRequestCode} · Đơn nghỉ gốc ${lvc.targetLeaveRequestCode} · Ngày ${lvc.businessWorkDate}`
        );
      }
    }

    for (const lv of fresh.leaveRequests) {
      if (
        lv.scenarioCode === scenarioId ||
        (scenarioId === "SW-11" && lv.requestId === "LV-SUP-SW11") ||
        (scenarioId === "LV-10" && lv.requestId === "LV-SUP-10A") ||
        (scenarioId === "LV-11" && lv.requestId === "LV-SUP-11A") ||
        (scenarioId === "LV-12" && lv.requestId === "LV-SUP-12A") ||
        (scenarioId === "LV-14" && lv.requestId === "LV-SUP-14-EXISTING") ||
        (scenarioId === "LV-15" && lv.requestId === "LV-SUP-15A") ||
        (scenarioId === "LV-25" && lv.requestId === "LV-SUP-25A") ||
        (scenarioId === "LV-26" && lv.requestId.startsWith("LV-REQ-026")) ||
        (scenarioId === "LVC-03" && lv.requestId.startsWith("LV-TGT-LVC03")) ||
        (scenarioId === "LVC-13" &&
          (lv.requestId === "LV-TGT-LVC13A" || lv.requestId === "LV-SUP-LVC13B"))
      ) {
        if (lv.scenarioCode === scenarioId) primaryEntityId = lv.requestId;
        affected.push(`Đơn nghỉ phép ${lv.requestCode} (${lv.businessWorkDate})`);
      }
    }

    if (scenarioId.startsWith("XDOM-")) {
      dependencyGroupId = `XDOM-GRP-${scenarioId.replace("XDOM-", "")}`;
    } else if (
      ["LV-10", "LV-11", "LV-12", "LV-22", "LV-25", "LV-26", "LVC-03", "LVC-13", "SW-16"].includes(
        scenarioId
      )
    ) {
      dependencyGroupId = `MULTI-ENTITY-${scenarioId}`;
    }

    if (scenarioId === "LV-24") coupled.add("SC-09");
    if (scenarioId === "LV-23") coupled.add("SC-09");

    if (affected.length === 0) {
      affected.push(`Dữ liệu kịch bản ${scenarioId}`);
    }
    affected.push("Tái đồng bộ Quỹ phép năm & Định mức slot trên đúng các ca liên quan");

    return {
      scenarioId,
      dependencyGroupId,
      primaryEntityId,
      affectedEntitiesSummaryVi: affected,
      coupledScenarioIds: Array.from(coupled),
      preservesBaReviewRecords: true,
    };
  }

  /**
   * Resets a specific scenario (and any coupled shifts/registrations/assignments/balances)
   * back to its canonical initial seed while preserving unrelated scenarios & BA Review records.
   */
  public resetScenario(scenarioId: string): void {
    this.qcBusinessClockOverrideIso = null;
    const fresh = createInitialMultiDomainSeed();
    const touchedShiftIds = new Set<string>();
    const touchedRequestIds = new Set<string>();

    for (const sw of fresh.shiftSwaps) {
      if (
        sw.scenarioCode === scenarioId ||
        (scenarioId === "SW-16" && sw.requestId === "SW-SUP-16-PRIOR") ||
        (scenarioId === "LV-11" && sw.requestId === "SW-LINK-LV11") ||
        (scenarioId === "LV-22" && sw.requestId.startsWith("SW-LINK-LV22"))
      ) {
        touchedShiftIds.add(sw.shiftInstanceId);
        touchedRequestIds.add(sw.requestId);
        this.qcTargetedCommitErrors.delete(sw.requestId);
        this.upsertById(this.state.shiftSwaps, deepClone(sw), "requestId");
      }
    }

    for (const src of fresh.srcRequests) {
      if (src.scenarioCode === scenarioId) {
        touchedShiftIds.add(src.shiftInstanceId);
        touchedRequestIds.add(src.requestId);
        this.qcTargetedCommitErrors.delete(src.requestId);
        // Remove any dynamically resubmitted SRC on the same registrationId (e.g. SRC-15)
        this.state.srcRequests = this.state.srcRequests.filter(
          (existing) =>
            !(
              existing.registrationId === src.registrationId &&
              existing.requestId.startsWith("SRC-REQ-NEW-")
            )
        );
        this.upsertById(this.state.srcRequests, deepClone(src), "requestId");
      }
    }

    const lvcMatches = fresh.leaveCancelRequests.filter(
      (c) => c.scenarioCode === scenarioId
    );
    const targetLeaveIds = new Set<string>(
      lvcMatches.map((c) => c.targetLeaveRequestId)
    );
    if (scenarioId === "LVC-03") {
      targetLeaveIds.add("LV-TGT-LVC03A");
      targetLeaveIds.add("LV-TGT-LVC03B");
    }
    if (scenarioId === "LVC-13") {
      targetLeaveIds.add("LV-TGT-LVC13A");
      targetLeaveIds.add("LV-SUP-LVC13B");
    }

    for (const lvc of lvcMatches) {
      touchedShiftIds.add(lvc.shiftInstanceId);
      touchedRequestIds.add(lvc.cancelRequestId);
      this.qcTargetedCommitErrors.delete(lvc.cancelRequestId);
      this.upsertById(
        this.state.leaveCancelRequests,
        deepClone(lvc),
        "cancelRequestId"
      );
    }
    if (scenarioId === "XDOM-04" || scenarioId === "LVC-14") {
      this.state.leaveCancelRequests = this.state.leaveCancelRequests.filter(
        (c) =>
          c.cancelRequestId !== "LVC-XDOM-04" &&
          !c.cancelRequestId.startsWith("LVC-REQ-NEW-")
      );
    }

    const touchedDatesByEmployee = new Set<string>();
    for (const lv of fresh.leaveRequests) {
      if (
        lv.scenarioCode === scenarioId ||
        targetLeaveIds.has(lv.requestId) ||
        (scenarioId === "SW-11" && lv.requestId === "LV-SUP-SW11") ||
        (scenarioId === "LV-10" && lv.requestId === "LV-SUP-10A") ||
        (scenarioId === "LV-11" && lv.requestId === "LV-SUP-11A") ||
        (scenarioId === "LV-12" && lv.requestId === "LV-SUP-12A") ||
        (scenarioId === "LV-14" && lv.requestId === "LV-SUP-14-EXISTING") ||
        (scenarioId === "LV-15" && lv.requestId === "LV-SUP-15A") ||
        (scenarioId === "LV-25" && lv.requestId === "LV-SUP-25A") ||
        (scenarioId === "LV-26" && lv.requestId.startsWith("LV-REQ-026"))
      ) {
        touchedShiftIds.add(lv.shiftInstanceId);
        touchedRequestIds.add(lv.requestId);
        this.qcTargetedCommitErrors.delete(lv.requestId);
        touchedDatesByEmployee.add(`${lv.employeeId}::${lv.businessWorkDateIso}`);
        this.upsertById(this.state.leaveRequests, deepClone(lv), "requestId");
      }
    }

    // Refresh any sibling leaves on the same employee × date
    for (const lv of fresh.leaveRequests) {
      if (touchedDatesByEmployee.has(`${lv.employeeId}::${lv.businessWorkDateIso}`)) {
        touchedShiftIds.add(lv.shiftInstanceId);
        touchedRequestIds.add(lv.requestId);
        this.upsertById(this.state.leaveRequests, deepClone(lv), "requestId");
      }
    }

    // Clean up ledger transactions belonging to reset requests
    if (touchedRequestIds.size > 0) {
      this.state.leaveLedger = this.state.leaveLedger.filter(
        (entry) => !touchedRequestIds.has(entry.requestId)
      );
    }

    // Restore shifts, registrations, and assignments belonging to touchedShiftIds
    for (const sh of fresh.shifts) {
      if (touchedShiftIds.has(sh.shiftInstanceId)) {
        this.upsertById(this.state.shifts, deepClone(sh), "shiftInstanceId");
      }
    }
    this.state.registrations = this.state.registrations.filter(
      (r) => !touchedShiftIds.has(r.shiftInstanceId)
    );
    for (const reg of fresh.registrations) {
      if (touchedShiftIds.has(reg.shiftInstanceId)) {
        this.state.registrations.push(deepClone(reg));
      }
    }
    this.state.assignments = this.state.assignments.filter(
      (a) => !touchedShiftIds.has(a.shiftInstanceId)
    );
    for (const asg of fresh.assignments) {
      if (touchedShiftIds.has(asg.shiftInstanceId)) {
        this.state.assignments.push(deepClone(asg));
      }
    }

    // Restore policy rules
    this.state.policyRules = deepClone(fresh.policyRules);
    this.recomputeAllLeaveBalances();
    this.baselineSnapshotsByKey.delete(scenarioId);
    this.latestSnapshotsByKey.delete(scenarioId);
    for (const reqId of touchedRequestIds) {
      this.baselineSnapshotsByKey.delete(reqId);
      this.latestSnapshotsByKey.delete(reqId);
    }
  }

  private replaceMatchingEntities(
    fresh: MultiDomainInitialStateSeed,
    matcher: (scenarioCode: string | undefined, primaryId: string) => boolean
  ): void {
    const touchedShifts = new Set<string>();
    const touchedReqIds = new Set<string>();

    for (const sw of fresh.shiftSwaps) {
      if (matcher(sw.scenarioCode, sw.requestId)) {
        touchedShifts.add(sw.shiftInstanceId);
        touchedReqIds.add(sw.requestId);
        this.upsertById(this.state.shiftSwaps, deepClone(sw), "requestId");
      }
    }
    for (const src of fresh.srcRequests) {
      if (matcher(src.scenarioCode, src.requestId)) {
        touchedShifts.add(src.shiftInstanceId);
        touchedReqIds.add(src.requestId);
        this.upsertById(this.state.srcRequests, deepClone(src), "requestId");
      }
    }
    for (const lv of fresh.leaveRequests) {
      if (matcher(lv.scenarioCode, lv.requestId)) {
        touchedShifts.add(lv.shiftInstanceId);
        touchedReqIds.add(lv.requestId);
        this.upsertById(this.state.leaveRequests, deepClone(lv), "requestId");
      }
    }
    for (const lvc of fresh.leaveCancelRequests) {
      if (matcher(lvc.scenarioCode, lvc.cancelRequestId)) {
        touchedShifts.add(lvc.shiftInstanceId);
        touchedReqIds.add(lvc.cancelRequestId);
        this.upsertById(
          this.state.leaveCancelRequests,
          deepClone(lvc),
          "cancelRequestId"
        );
      }
    }
    if (touchedReqIds.size > 0) {
      this.state.leaveLedger = this.state.leaveLedger.filter(
        (entry) => !touchedReqIds.has(entry.requestId)
      );
    }
    for (const sh of fresh.shifts) {
      if (touchedShifts.has(sh.shiftInstanceId)) {
        this.upsertById(this.state.shifts, deepClone(sh), "shiftInstanceId");
      }
    }
    this.state.registrations = this.state.registrations.filter(
      (r) => !touchedShifts.has(r.shiftInstanceId)
    );
    for (const r of fresh.registrations) {
      if (touchedShifts.has(r.shiftInstanceId)) {
        this.state.registrations.push(deepClone(r));
      }
    }
    this.state.assignments = this.state.assignments.filter(
      (a) => !touchedShifts.has(a.shiftInstanceId)
    );
    for (const a of fresh.assignments) {
      if (touchedShifts.has(a.shiftInstanceId)) {
        this.state.assignments.push(deepClone(a));
      }
    }
  }

  private upsertById<T>(arr: T[], item: T, key: keyof T): void {
    const idx = arr.findIndex((x) => x[key] === item[key]);
    if (idx >= 0) {
      arr[idx] = item;
    } else {
      arr.push(item);
    }
  }

  public recomputeAllLeaveBalances(): void {
    for (const bal of this.state.leaveBalances) {
      const empLeaves = this.state.leaveRequests.filter(
        (l) => l.employeeId === bal.employeeId
      );
      const dates = new Set<string>(
        empLeaves
          .filter((l) => l.leaveType === "ANNUAL_LEAVE")
          .map((l) => l.businessWorkDateIso)
      );
      for (const extKey of Object.keys(this.state.externalMissingBothAnnualSources)) {
        if (extKey.startsWith(`${bal.employeeId}::`)) {
          dates.add(extKey.split("::")[1]);
        }
      }

      let totalApprovedDebit = 0;
      let totalPendingReserved = 0;

      for (const dateIso of dates) {
        const dayLeaves = empLeaves.filter(
          (l) =>
            l.businessWorkDateIso === dateIso && l.leaveType === "ANNUAL_LEAVE"
        );
        const legacyMulti = dayLeaves.filter(
          (l) => l.isLegacyHistoricalMultiShift && l.status === "APPROVED"
        );
        if (legacyMulti.length > 0) {
          for (const lm of legacyMulti) {
            totalApprovedDebit += lm.committedAdditionalDebitThousandths ?? 0;
          }
        }

        const r2DayLeaves = dayLeaves.filter((l) => !l.isLegacyHistoricalMultiShift);
        const extEntries =
          this.state.externalMissingBothAnnualSources[
            `${bal.employeeId}::${dateIso}`
          ] ?? [];
        const approvedRaw =
          r2DayLeaves
            .filter((l) => l.status === "APPROVED")
            .reduce(
              (s, l) =>
                s + (l.calculationSnapshot?.shiftConvertedDaysThousandths ?? 0),
              0
            ) +
          extEntries
            .filter((e) => e.status === "APPROVED")
            .reduce((s, e) => s + e.shiftConvertedDaysThousandths, 0);

        const pendingRaw = r2DayLeaves
          .filter((l) => l.status === "PENDING" && l.reservationStatus === "ACTIVE")
          .reduce(
            (s, l) =>
              s +
              (l.calculationSnapshot?.shiftConvertedDaysThousandths ??
                l.reservedDaysThousandths),
            0
          );

        const approvedDebit = Math.min(1000, approvedRaw);
        const dailyOccupied = Math.min(1000, approvedRaw + pendingRaw);
        const pendingRes = Math.max(0, dailyOccupied - approvedDebit);
        totalApprovedDebit += approvedDebit;
        totalPendingReserved += pendingRes;
      }

      const unpaidApproved = empLeaves.filter(
        (l) => l.leaveType === "UNPAID" && l.status === "APPROVED"
      );
      bal.approvedUsedThousandths = totalApprovedDebit;
      bal.pendingReservedThousandths = totalPendingReserved;
      bal.availableThousandths =
        bal.totalEntitlementThousandths -
        totalApprovedDebit -
        totalPendingReserved;
      bal.unpaidApprovedMinutes = unpaidApproved.reduce(
        (s, u) => s + u.leaveMinutes,
        0
      );
      bal.unpaidApprovedShiftCount = unpaidApproved.length;
      bal.unpaidApprovedWorkDates = Array.from(
        new Set(unpaidApproved.map((u) => u.businessWorkDateIso))
      );
    }
  }

  // ==========================================================================
  // DOMAIN-SPECIFIC TECHNICAL STATE INSPECTOR (§§22, 27, 34, 38, 54)
  // ==========================================================================

  public buildDomainTechnicalInspectorModel(
    scenarioId: string,
    primaryEntityId: string
  ): QcDomainTechnicalInspectorModel {
    if (scenarioId.startsWith("SC-")) {
      return {
        kind: "ATTENDANCE",
        scenarioId,
        ticketId: primaryEntityId,
        baselineStatusVi: "Đã nghiệm thu ở baseline R1.1.1.12 (ACCEPTED_IN_PRIOR_BASELINE)",
        routeVi: `/manager/approvals/tickets/${primaryEntityId}`,
      };
    }

    if (scenarioId.startsWith("XDOM-")) {
      const snap = this.buildStateSnapshotForEntity(primaryEntityId);
      const rows = Object.values(snap.entries).map((e) => ({
        labelVi: `${e.categoryVi} — ${e.labelVi}`,
        valueVi: e.valueVi,
      }));
      return {
        kind: "CROSS_DOMAIN",
        scenarioId,
        primaryEntityId,
        coupledSummaryRows:
          rows.length > 0
            ? rows
            : [
                {
                  labelVi: "Đối tượng chính",
                  valueVi: `${primaryEntityId} (${scenarioId})`,
                },
              ],
      };
    }

    const sw = this.state.shiftSwaps.find(
      (x) => x.requestId === primaryEntityId || x.scenarioCode === scenarioId
    );
    if (sw) {
      const sh = this.state.shifts.find((s) => s.shiftInstanceId === sw.shiftInstanceId)!;
      const asg = this.state.assignments.find((a) => a.assignmentId === sw.sourceAssignmentId)!;
      const reqEmp = this.state.employees.find((e) => e.employeeId === sw.requesterEmployeeId)!;
      const recEmp = this.state.employees.find((e) => e.employeeId === sw.recipientEmployeeId)!;
      const ownerEmp = this.state.employees.find((e) => e.employeeId === asg.employeeId);

      const branchOk = recEmp.activeWorkingBranchIds.includes(sh.branchId);
      const skillOk = recEmp.activeSkillTags.includes(asg.assignedSkillTagId);
      const activeClockIso = this.getBusinessClockIso(sw.simulatedBusinessClockIso);
      const tf = evaluateShiftSwapTimeFence(sw, sh, activeClockIso);

      return {
        kind: "SHIFT_SWAP",
        requestCode: sw.requestCode,
        statusCode: sw.status,
        swapMode: sw.swapMode,
        shiftSummaryVi: `${sh.shiftName} · ${sh.businessWorkDate} (${sh.startTime}-${sh.endTime}) · ${sh.branchName}`,
        publishState: sh.publishState,
        payrollPeriodStatus: sh.payrollPeriodStatus,
        sourceAssignmentOwnerVi: `${asg.assignmentId}: ${ownerEmp?.employeeName ?? asg.employeeId} (${asg.assignedSkillLabelVi})`,
        sourceAssignmentStatus: asg.status,
        requesterSummaryVi: `${reqEmp.employeeName} (${reqEmp.employeeCode}) · ${reqEmp.status}`,
        recipientSummaryVi: `${recEmp.employeeName} (${recEmp.employeeCode}) · ${recEmp.status} · CN: ${recEmp.activeWorkingBranchNames.join(", ")}`,
        transferredSkillVi: `${asg.assignedSkillLabelVi} (${asg.assignedSkillTagId}) — Người nhận có: ${recEmp.activeSkillTags.join(", ")}`,
        peerAcceptedVi: sw.peerAccepted
          ? `Đã đồng ý (${sw.peerAcceptedAtDisplay ?? "Đã ghi nhận"})`
          : "Chưa đồng ý (WAITING_PEER)",
        timeFenceVi: tf.passed
          ? `Đạt mốc khóa đổi ca (${tf.policyLabelVi})`
          : `Quá hạn mốc khóa (${tf.cutoffDisplayVi})`,
        simulatedBusinessClockVi: `${tf.businessClockDisplayVi} (${tf.businessClockIso}) [Simulated Business Clock]`,
        actualExecutionTimestampVi: sw.decidedActualExecutedAtDisplay
          ? `${sw.decidedActualExecutedAtDisplay} [Actual Execution Clock]`
          : "Chưa phát sinh quyết định trong phiên này",
        notificationStatusVi: sw.notificationDeliveryRecord
          ? `[${sw.notificationDeliveryRecord.status}] ${sw.notificationDeliveryRecord.summaryVi}`
          : "NOT_VERIFIED (Chưa có quyết định duyệt hoặc chưa tích hợp Push/SMS production)",
        laborBudgetBypassVi: sw.laborBudgetExceededAtBranch
          ? "CR-12SEP-01: Cảnh báo vượt ngân sách giờ công được phép bỏ qua cho đổi ca ngang hàng"
          : "Trong định mức ngân sách giờ công",
        eligibilityChecks: [
          {
            code: "PEER_ACCEPTED",
            labelVi: "Đồng nghiệp nhận ca xác nhận",
            passed: sw.peerAccepted,
            detailVi: sw.peerAccepted ? "peerAccepted = true" : "peerAccepted = false",
          },
          {
            code: "PAYROLL_OPEN",
            labelVi: "Kỳ công mở",
            passed: sh.payrollPeriodStatus === "OPEN",
            detailVi: `${sh.payrollPeriodLabel}: ${sh.payrollPeriodStatus}`,
          },
          {
            code: "RECIPIENT_ACTIVE",
            labelVi: "Người nhận đang làm việc",
            passed: recEmp.status === "ACTIVE",
            detailVi: `${recEmp.employeeName}: ${recEmp.status}`,
          },
          {
            code: "RECIPIENT_BRANCH",
            labelVi: "Đúng chi nhánh làm việc",
            passed: branchOk,
            detailVi: branchOk ? `Có ${sh.branchName}` : `Thiếu ${sh.branchName}`,
          },
          {
            code: "RECIPIENT_EXACT_SKILL",
            labelVi: "Khớp đúng kỹ năng chuyển nhượng",
            passed: skillOk,
            detailVi: skillOk
              ? `Có ${asg.assignedSkillLabelVi}`
              : `Thiếu ${asg.assignedSkillLabelVi}`,
          },
          {
            code: "TIME_FENCE",
            labelVi: "Mốc thời gian khóa đổi ca",
            passed: tf.passed,
            detailVi: tf.detailVi,
          },
        ],
      };
    }

    const src = this.state.srcRequests.find(
      (x) => x.requestId === primaryEntityId || x.scenarioCode === scenarioId
    );
    if (src) {
      const sh = this.state.shifts.find((s) => s.shiftInstanceId === src.shiftInstanceId)!;
      const reg = this.state.registrations.find((r) => r.registrationId === src.registrationId)!;
      const emp = this.state.employees.find((e) => e.employeeId === src.employeeId)!;
      const bucket = sh.skillQuotas[src.requestedSkillTagId];

      const terminalMap: Record<string, string> = {
        PENDING: "Đang chờ Quản lý xử lý (PENDING)",
        APPROVED: "1/4 Kết thúc: Quản lý Đã duyệt hủy (APPROVED)",
        REJECTED: "2/4 Kết thúc: Quản lý Từ chối yêu cầu (REJECTED)",
        WITHDRAWN: "3/4 Kết thúc: Nhân viên chủ động thu hồi (WITHDRAWN — khác REJECTED)",
        AUTO_REJECTED: "4/4 Kết thúc: Hệ thống Tự động đóng (AUTO_REJECTED)",
      };

      return {
        kind: "SHIFT_REGISTRATION_CANCELLATION",
        requestCode: src.requestCode,
        statusCode: src.status,
        terminalOriginClassificationVi: terminalMap[src.status] ?? src.status,
        registrationId: reg.registrationId,
        registrationState: reg.status,
        registrationOrigin: reg.origin,
        recurringSeriesVi:
          reg.origin === "RECURRING_SHIFT"
            ? `Sinh từ chuỗi ${reg.recurringSeriesId ?? "RECURRING_SHIFT"} (chỉ hủy 1 buổi, không xóa chuỗi)`
            : "Đăng ký ca đơn lẻ (MANUAL_REGISTRATION)",
        shiftPublishState: sh.publishState,
        employeeStage: emp.employmentStage,
        consumedOfficialQuotaSlot: reg.consumedOfficialQuotaSlot,
        skillBucketSummaryVi: `${bucket.skillLabelVi}: Trống ${bucket.availableSlots}/${bucket.totalQuota} (Chính thức giữ: ${bucket.officialHeldCount}, Chờ thử việc: ${bucket.probationPendingCount})`,
        cutoffSummaryVi: src.cutoffSatisfied
          ? `Đạt mốc cutoff (${src.cutoffDeadlineDisplay})`
          : `Quá mốc cutoff (${src.cutoffDeadlineDisplay})`,
        withdrawnMetadataVi: src.withdrawnAtDisplay
          ? `Thu hồi lúc ${src.withdrawnAtDisplay} bởi ${src.withdrawnByEmployeeId ?? src.employeeId}${
              src.previousWithdrawnRequestId ? ` · Gửi lại từ ${src.previousWithdrawnRequestId}` : ""
            }`
          : src.previousWithdrawnRequestId
          ? `Mã yêu cầu mới gửi lại sau khi đã thu hồi ${src.previousWithdrawnRequestId}`
          : "Chưa phát sinh thu hồi",
        notificationIsolationVi:
          src.postCommitNotificationStatus === "FAILED_LOGGED"
            ? "Thông báo sau commit lỗi (FAILED_LOGGED) — quyết định đã commit vẫn được bảo toàn (AC-SRC-17)"
            : "Cô lập thông báo sau commit bình thường",
      };
    }

    const lvc = this.state.leaveCancelRequests.find(
      (x) => x.cancelRequestId === primaryEntityId || x.scenarioCode === scenarioId
    );
    if (lvc) {
      const tgt = this.state.leaveRequests.find((l) => l.requestId === lvc.targetLeaveRequestId)!;
      const sh = this.state.shifts.find((s) => s.shiftInstanceId === lvc.shiftInstanceId)!;
      const bal = this.state.leaveBalances.find((b) => b.employeeId === lvc.employeeId)!;
      const activeHolder = this.state.assignments.find(
        (a) => a.shiftInstanceId === lvc.shiftInstanceId && a.status === "ACTIVE"
      );
      const holderEmp = activeHolder
        ? this.state.employees.find((e) => e.employeeId === activeHolder.employeeId)
        : null;

      const dayLeaves = this.state.leaveRequests.filter(
        (l) =>
          l.employeeId === lvc.employeeId &&
          l.businessWorkDateIso === lvc.businessWorkDateIso &&
          l.leaveType === "ANNUAL_LEAVE" &&
          !l.isLegacyHistoricalMultiShift
      );
      const rawApprovedBefore = dayLeaves
        .filter((l) => l.status === "APPROVED")
        .reduce((s, l) => s + (l.calculationSnapshot?.shiftConvertedDaysThousandths ?? 0), 0);
      const rawApprovedAfter = dayLeaves
        .filter((l) => l.status === "APPROVED" && l.requestId !== tgt.requestId)
        .reduce((s, l) => s + (l.calculationSnapshot?.shiftConvertedDaysThousandths ?? 0), 0);
      const rawPendingAfter = dayLeaves
        .filter((l) => l.status === "PENDING" && l.reservationStatus === "ACTIVE")
        .reduce(
          (s, l) =>
            s + (l.calculationSnapshot?.shiftConvertedDaysThousandths ?? l.reservedDaysThousandths),
          0
        );
      const beforeCap = Math.min(1000, rawApprovedBefore);
      const afterCap = Math.min(1000, rawApprovedAfter);
      const afterOcc = Math.min(1000, rawApprovedAfter + rawPendingAfter);
      const afterPend = Math.max(0, afterOcc - afterCap);
      const rev =
        lvc.status === "APPROVED"
          ? lvc.actualReversedDaysThousandths ?? 0
          : tgt.leaveType === "UNPAID"
          ? 0
          : Math.max(0, beforeCap - afterCap);

      return {
        kind: "LEAVE_CANCEL_REQUEST",
        cancelRequestCode: lvc.cancelRequestCode,
        statusCode: lvc.status,
        targetLeaveCode: tgt.requestCode,
        targetLeaveType: tgt.leaveType,
        targetLeaveStatus: tgt.status,
        isPastLeaveDate: lvc.isPastLeaveDate,
        payrollPeriodStatus: sh.payrollPeriodStatus,
        dailyBucketRecomputeVi: `Ngày ${lvc.businessWorkDate}: Đã trừ ${formatThousandthsToDaysVi(
          beforeCap
        )} → ${formatThousandthsToDaysVi(afterCap)} · Giữ chỗ còn lại: ${formatThousandthsToDaysVi(
          afterPend
        )} · Chiếm dụng ngày: ${formatThousandthsToDaysVi(afterOcc)}`,
        actualReversedDaysVi:
          tgt.leaveType === "UNPAID"
            ? "0.0 ngày phép năm (Đơn gốc là Nghỉ không lương)"
            : `+${formatThousandthsToDaysVi(rev)} (bút toán LEAVE_CANCEL_REVERSE)`,
        balanceSummaryVi: `Đã dùng: ${formatThousandthsToDaysVi(
          bal.approvedUsedThousandths
        )} · Giữ chỗ: ${formatThousandthsToDaysVi(
          bal.pendingReservedThousandths
        )} · Khả dụng: ${formatThousandthsToDaysVi(bal.availableThousandths)}`,
        currentShiftHolderVi: holderEmp
          ? `Đang xếp cho người thay thế ${holderEmp.employeeName} (${holderEmp.employeeCode}) — ACTIVE`
          : "Ca đang trống (phân công cũ ở trạng thái REMOVED_BY_LEAVE)",
        noAutoRestoreStatusVi:
          "KHÔNG tự động xếp lại ca làm việc · KHÔNG đẩy nhân sự thay thế · KHÔNG mở lại yêu cầu đổi ca đã đóng",
      };
    }

    const lv = this.state.leaveRequests.find(
      (x) => x.requestId === primaryEntityId || x.scenarioCode === scenarioId
    );
    if (lv) {
      const sh = this.state.shifts.find((s) => s.shiftInstanceId === lv.shiftInstanceId)!;
      const bal = this.state.leaveBalances.find((b) => b.employeeId === lv.employeeId)!;
      const asg = lv.assignmentId
        ? this.state.assignments.find((a) => a.assignmentId === lv.assignmentId) ?? null
        : null;
      const rule =
        this.state.policyRules.find(
          (r) =>
            r.globalShiftId === sh.globalShiftId &&
            (!lv.policyVersionId || r.policyVersionId === lv.policyVersionId)
        ) ??
        this.state.policyRules.find((r) => r.globalShiftId === sh.globalShiftId) ??
        null;

      const dayLeaves = this.state.leaveRequests.filter(
        (l) =>
          l.employeeId === lv.employeeId &&
          l.businessWorkDateIso === lv.businessWorkDateIso &&
          l.leaveType === "ANNUAL_LEAVE" &&
          !l.isLegacyHistoricalMultiShift &&
          (l.status === "APPROVED" || (l.status === "PENDING" && l.reservationStatus === "ACTIVE"))
      );
      const extEntries =
        this.state.externalMissingBothAnnualSources[
          `${lv.employeeId}::${lv.businessWorkDateIso}`
        ] ?? [];
      const contributors = [
        ...extEntries.map(
          (e) =>
            `${e.sourceCode} (Missing Both · ${e.status}): ${formatThousandthsToDaysVi(
              e.shiftConvertedDaysThousandths
            )}`
        ),
        ...dayLeaves.map(
          (l) =>
            `${l.requestCode} (${l.status}): ${formatThousandthsToDaysVi(
              l.calculationSnapshot?.shiftConvertedDaysThousandths ?? l.reservedDaysThousandths
            )}`
        ),
      ];
      const rawApproved =
        extEntries
          .filter((e) => e.status === "APPROVED")
          .reduce((s, e) => s + e.shiftConvertedDaysThousandths, 0) +
        dayLeaves
          .filter((l) => l.status === "APPROVED")
          .reduce((s, l) => s + (l.calculationSnapshot?.shiftConvertedDaysThousandths ?? 0), 0);
      const rawPending = dayLeaves
        .filter((l) => l.status === "PENDING")
        .reduce(
          (s, l) =>
            s + (l.calculationSnapshot?.shiftConvertedDaysThousandths ?? l.reservedDaysThousandths),
          0
        );
      const approvedCap = Math.min(1000, rawApproved);
      const occCap = Math.min(1000, rawApproved + rawPending);
      const pendCap = Math.max(0, occCap - approvedCap);

      const snap = lv.calculationSnapshot;
      const conversionVi =
        lv.leaveType === "UNPAID"
          ? `${lv.leaveMinutes} phút nghỉ không lương (0.0 ngày phép năm)`
          : lv.isLegacyHistoricalMultiShift
          ? `Snapshot lịch sử gộp nhiều ca: ${formatThousandthsToDaysVi(
              lv.committedAdditionalDebitThousandths ?? 0
            )}`
          : snap
          ? `${snap.leaveMinutes} phút / ${snap.standardLeaveMinutes} phút = ${formatThousandthsToDaysVi(
              snap.shiftConvertedDaysThousandths
            )} (${snap.roundingRuleApplied})`
          : rule?.standardLeaveMinutes == null
          ? "CHẶN: Thiếu cấu hình standardLeaveMinutes (không mặc định 480 phút)"
          : `${lv.leaveMinutes} phút / ${rule.standardLeaveMinutes} phút (kiểm tra biên [0..1.0])`;

      const affectedSwaps = this.state.shiftSwaps.filter(
        (s) =>
          s.shiftInstanceId === lv.shiftInstanceId &&
          (s.requesterEmployeeId === lv.employeeId || s.recipientEmployeeId === lv.employeeId)
      );
      const ledgerCount = this.state.leaveLedger.filter(
        (e) => e.employeeId === lv.employeeId && e.businessWorkDateIso === lv.businessWorkDateIso
      ).length;
      const skillBucket = sh.skillQuotas[asg?.assignedSkillTagId ?? "CASHIER"];

      return {
        kind: "LEAVE_REQUEST",
        requestCode: lv.requestCode,
        leaveType: lv.leaveType,
        statusCode: lv.status,
        reservationStatus: lv.reservationStatus,
        policyVersionVi:
          snap?.policyVersionLabel ??
          rule?.policyVersionLabel ??
          (lv.isLegacyHistoricalMultiShift ? "Snapshot lịch sử trước R2.0" : "Chưa gán cấu hình"),
        conversionFormulaVi: conversionVi,
        dailyBucketSummaryVi: `Ngày ${lv.businessWorkDate}: Đã duyệt ${formatThousandthsToDaysVi(
          approvedCap
        )} · Giữ chỗ ${formatThousandthsToDaysVi(
          pendCap
        )} · Chiếm dụng ${formatThousandthsToDaysVi(occCap)} / trần 1.0 ngày`,
        bucketContributorsVi:
          contributors.length > 0 ? contributors : ["Chưa có nguồn phép năm trong ngày công này"],
        additionalAnnualDebitVi:
          lv.status === "APPROVED"
            ? formatThousandthsToDaysVi(lv.committedAdditionalDebitThousandths ?? 0)
            : lv.leaveType === "UNPAID"
            ? "0.0 ngày"
            : formatThousandthsToDaysVi(
                Math.max(
                  0,
                  Math.min(1000, rawApproved + (snap?.shiftConvertedDaysThousandths ?? 0)) -
                    approvedCap
                )
              ),
        balanceSummaryVi: `Tổng quỹ: ${formatThousandthsToDaysVi(
          bal.totalEntitlementThousandths
        )} · Đã dùng: ${formatThousandthsToDaysVi(
          bal.approvedUsedThousandths
        )} · Giữ chỗ: ${formatThousandthsToDaysVi(
          bal.pendingReservedThousandths
        )} · Khả dụng: ${formatThousandthsToDaysVi(bal.availableThousandths)}`,
        ledgerEntriesCount: ledgerCount,
        rosterAssignmentStateVi: asg
          ? `${asg.assignmentId} (${asg.assignedSkillLabelVi}): ${asg.status}`
          : "Không gắn phân công trực tiếp",
        affectedPendingSwapsVi:
          affectedSwaps.length > 0
            ? affectedSwaps.map((s) => `${s.requestCode} (${s.status})`).join(", ")
            : "Không có yêu cầu đổi ca trên ca này",
        minStaffingAdvisoryVi: `Định biên vị trí ${skillBucket.skillLabelVi}: đang xếp ${skillBucket.assignedActiveCount} / tối thiểu ${skillBucket.effectiveMinStaffing} (chỉ cảnh báo, không tự chặn)`,
      };
    }

    return {
      kind: "CROSS_DOMAIN",
      scenarioId,
      primaryEntityId,
      coupledSummaryRows: [{ labelVi: "Mã kịch bản", valueVi: scenarioId }],
    };
  }

  // ==========================================================================
  // BEFORE / AFTER DIFF CAPTURE FOR QC & DETAIL STATE INSPECTOR
  // ==========================================================================

  public buildStateSnapshotForEntity(primaryId: string): CompactDomainStateSnapshot {
    const entries: CompactDomainStateSnapshot["entries"] = {};
    const add = (key: string, categoryVi: string, labelVi: string, valueVi: string) => {
      entries[key] = { categoryVi, labelVi, valueVi };
    };

    const sw = this.state.shiftSwaps.find(
      (x) => x.requestId === primaryId || x.scenarioCode === primaryId
    );
    if (sw) {
      add("sw.status", "Đổi ca", `Trạng thái ${sw.requestCode}`, `${sw.status} (v${sw.version})`);
      const asg = this.state.assignments.find((a) => a.assignmentId === sw.sourceAssignmentId);
      if (asg) {
        const owner = this.state.employees.find((e) => e.employeeId === asg.employeeId);
        add(
          "sw.asg",
          "Phân công ca",
          `Chủ sở hữu ${asg.assignmentId}`,
          `${owner?.employeeName ?? asg.employeeId} · ${asg.assignedSkillLabelVi} · ${asg.status}`
        );
      }
    }

    const src = this.state.srcRequests.find(
      (x) => x.requestId === primaryId || x.scenarioCode === primaryId
    );
    if (src) {
      add("src.status", "Hủy đăng ký ca", `Trạng thái ${src.requestCode}`, `${src.status} (v${src.version})`);
      const reg = this.state.registrations.find((r) => r.registrationId === src.registrationId);
      if (reg) {
        add("src.reg", "Đăng ký ca", `Trạng thái ${reg.registrationId}`, reg.status);
      }
      const sh = this.state.shifts.find((s) => s.shiftInstanceId === src.shiftInstanceId);
      if (sh) {
        add("src.shift", "Ca làm việc", `Trạng thái ca ${sh.shiftInstanceId}`, sh.publishState);
        const q = sh.skillQuotas[src.requestedSkillTagId];
        add(
          "src.quota",
          "Định mức vị trí",
          `Slot trống ${q.skillLabelVi}`,
          `Trống ${q.availableSlots}/${q.totalQuota} (Chính thức giữ: ${q.officialHeldCount}, Thử việc: ${q.probationPendingCount})`
        );
      }
    }

    const lv = this.state.leaveRequests.find(
      (x) => x.requestId === primaryId || x.scenarioCode === primaryId
    );
    if (lv) {
      add(
        "lv.status",
        "Đơn nghỉ phép",
        `Trạng thái ${lv.requestCode}`,
        `${lv.status} · Giữ chỗ: ${lv.reservationStatus} (v${lv.version})`
      );
      const bal = this.state.leaveBalances.find((b) => b.employeeId === lv.employeeId);
      if (bal) {
        add(
          "lv.bal",
          "Quỹ phép nhân viên",
          "Đã dùng / Giữ chỗ / Khả dụng",
          `${formatThousandthsToDaysVi(bal.approvedUsedThousandths)} / ${formatThousandthsToDaysVi(
            bal.pendingReservedThousandths
          )} / ${formatThousandthsToDaysVi(bal.availableThousandths)}`
        );
        if (lv.leaveType === "UNPAID") {
          add(
            "lv.unpaid",
            "Thống kê không lương",
            "Số phút / Số ca không lương",
            `${bal.unpaidApprovedMinutes} phút / ${bal.unpaidApprovedShiftCount} ca`
          );
        }
      }
      if (lv.assignmentId) {
        const asg = this.state.assignments.find((a) => a.assignmentId === lv.assignmentId);
        if (asg) {
          add("lv.asg", "Lịch phân công", `Phân công ${asg.assignmentId}`, asg.status);
        }
      }
      const relatedSwaps = this.state.shiftSwaps.filter(
        (s) =>
          s.shiftInstanceId === lv.shiftInstanceId ||
          (s.requesterEmployeeId === lv.employeeId &&
            this.state.shifts.find((sh) => sh.shiftInstanceId === s.shiftInstanceId)
              ?.businessWorkDateIso === lv.businessWorkDateIso)
      );
      for (const rs of relatedSwaps) {
        add(`lv.sw.${rs.requestId}`, "Đổi ca liên quan", `Yêu cầu ${rs.requestCode}`, rs.status);
      }
    }

    const lvc = this.state.leaveCancelRequests.find(
      (x) => x.cancelRequestId === primaryId || x.scenarioCode === primaryId
    );
    if (lvc) {
      add("lvc.status", "Đơn hủy nghỉ phép", `Trạng thái ${lvc.cancelRequestCode}`, `${lvc.status} (v${lvc.version})`);
      const tgt = this.state.leaveRequests.find((x) => x.requestId === lvc.targetLeaveRequestId);
      if (tgt) {
        add("lvc.target", "Đơn nghỉ gốc", `Trạng thái ${tgt.requestCode}`, tgt.status);
      }
      const bal = this.state.leaveBalances.find((b) => b.employeeId === lvc.employeeId);
      if (bal) {
        add(
          "lvc.bal",
          "Quỹ phép nhân viên",
          "Đã dùng / Giữ chỗ / Khả dụng",
          `${formatThousandthsToDaysVi(bal.approvedUsedThousandths)} / ${formatThousandthsToDaysVi(
            bal.pendingReservedThousandths
          )} / ${formatThousandthsToDaysVi(bal.availableThousandths)}`
        );
      }
      const activeAsg = this.state.assignments.find(
        (a) => a.shiftInstanceId === lvc.shiftInstanceId && a.status === "ACTIVE"
      );
      add(
        "lvc.roster",
        "Lịch ca hiện tại",
        `Ca ${lvc.shiftInstanceId}`,
        activeAsg
          ? `Đang xếp cho ${
              this.state.employees.find((e) => e.employeeId === activeAsg.employeeId)
                ?.employeeName ?? activeAsg.employeeId
            } (${activeAsg.status})`
          : "Không có nhân sự xếp ca (KHÔNG tự khôi phục)"
      );
    }

    return {
      capturedAtDisplay: formatNowVietnamDisplay(),
      entries,
    };
  }

  public ensureBaselineCaptured(key: string): CompactDomainStateSnapshot {
    const existing = this.baselineSnapshotsByKey.get(key);
    if (existing) return existing;
    const snap = this.buildStateSnapshotForEntity(key);
    this.baselineSnapshotsByKey.set(key, snap);
    return snap;
  }

  public recordPostMutationSnapshot(key: string): CompactDomainStateSnapshot {
    const snap = this.buildStateSnapshotForEntity(key);
    this.latestSnapshotsByKey.set(key, snap);
    return snap;
  }

  public getBeforeAfterDiffRows(key: string): QcBeforeAfterDiffRow[] {
    const before = this.ensureBaselineCaptured(key);
    const after =
      this.latestSnapshotsByKey.get(key) ?? this.buildStateSnapshotForEntity(key);
    const allKeys = Array.from(
      new Set([...Object.keys(before.entries), ...Object.keys(after.entries)])
    );
    return allKeys.map((k) => {
      const b = before.entries[k];
      const a = after.entries[k];
      const beforeVal = b?.valueVi ?? "—";
      const afterVal = a?.valueVi ?? "—";
      return {
        entityCategoryVi: a?.categoryVi ?? b?.categoryVi ?? "Đối tượng",
        fieldLabelVi: a?.labelVi ?? b?.labelVi ?? k,
        beforeValueVi: beforeVal,
        afterValueVi: afterVal,
        changed: beforeVal !== afterVal,
      };
    });
  }

  // ==========================================================================
  // SCOPED QC EXTERNAL EVENT & CONFLICT SIMULATION COMMANDS (QC-09 §48)
  // ==========================================================================

  public qcArmCommitFailureForEntity(
    targetEntityId: string,
    httpStatus: 409 | 422,
    code: string,
    message: string
  ): void {
    this.qcTargetedCommitErrors.set(targetEntityId, {
      httpStatus,
      code,
      message,
    });
  }

  public qcGetArmedEntities(): Array<{ entityId: string; error: QcSimulatedCommitError }> {
    return Array.from(this.qcTargetedCommitErrors.entries()).map(
      ([entityId, error]) => ({ entityId, error })
    );
  }

  public qcClearArmedCommitFailures(): void {
    this.qcTargetedCommitErrors.clear();
    this.qcNextCommitSimulatedError = null;
  }

  /** Legacy global injector preserved for R1.2 test compatibility */
  public qcArmNextCommitFailure(
    httpStatus: 409 | 422,
    code: string,
    message: string
  ): void {
    this.qcNextCommitSimulatedError = { httpStatus, code, message };
  }

  public consumeSimulatedErrorForEntity(
    entityId: string
  ): QcSimulatedCommitError | null {
    const targeted = this.qcTargetedCommitErrors.get(entityId);
    if (targeted) {
      this.qcTargetedCommitErrors.delete(entityId);
      return targeted;
    }
    if (this.qcNextCommitSimulatedError) {
      const globalSim = this.qcNextCommitSimulatedError;
      this.qcNextCommitSimulatedError = null;
      return globalSim;
    }
    return null;
  }

  public qcBumpEntityVersionForStaleConflict(primaryId: string): boolean {
    const sw = this.state.shiftSwaps.find((x) => x.requestId === primaryId);
    if (sw) {
      sw.version += 1;
      return true;
    }
    const src = this.state.srcRequests.find((x) => x.requestId === primaryId);
    if (src) {
      src.version += 1;
      return true;
    }
    const lv = this.state.leaveRequests.find((x) => x.requestId === primaryId);
    if (lv) {
      lv.version += 1;
      return true;
    }
    const lvc = this.state.leaveCancelRequests.find(
      (x) => x.cancelRequestId === primaryId
    );
    if (lvc) {
      lvc.version += 1;
      return true;
    }
    return false;
  }

  public qcAssignReplacementOnShift(
    shiftInstanceId: string,
    replacementEmployeeId: string,
    skill: SkillTagId = "CASHIER"
  ): void {
    const existing = this.state.assignments.find(
      (a) =>
        a.shiftInstanceId === shiftInstanceId &&
        a.employeeId === replacementEmployeeId &&
        a.status === "ACTIVE"
    );
    if (existing) return;
    this.state.assignments.push({
      assignmentId: `ASG-REPL-${shiftInstanceId}`,
      shiftInstanceId,
      employeeId: replacementEmployeeId,
      assignedSkillTagId: skill,
      assignedSkillLabelVi: SKILL_TAG_CATALOG[skill].labelVi,
      status: "ACTIVE",
      assignedAtDisplay: formatNowVietnamDisplay(),
      sourceNote: "Phân công nhân sự thay thế sau khi ca cũ được nghỉ phép",
    });
  }
}

export const multiDomainApprovalStore = new MultiDomainOperationalStore();
