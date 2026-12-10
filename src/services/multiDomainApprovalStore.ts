/**
 * HMK HRM Mobile — Shared Multi-Domain Operational Store (R1.2)
 *
 * Provides deterministic in-memory operational state shared across:
 * - Shift Swap Adapter (SW-01..SW-15)
 * - Shift Registration Cancellation Adapter (SRC-01..SRC-15)
 * - Leave Request & Leave Cancellation Adapter (LV-01..LV-24, LVC-01..LVC-12)
 * - Cross-Domain Integration Scenarios (XDOM-01..XDOM-08)
 *
 * Strictly isolated from Attendance Ticket Approval Adapter (SC-01..SC-30)
 * so domain/scenario resets never wipe Attendance ticket state.
 */

import {
  createInitialMultiDomainSeed,
  SKILL_TAG_CATALOG,
  type MultiDomainInitialStateSeed,
} from "@/data/managerMultiDomainDemoData";
import type {
  QcBeforeAfterDiffRow,
  QcDomainKey,
  SkillTagId,
} from "@/types/managerMultiDomainApproval";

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

export class MultiDomainOperationalStore {
  public state: MultiDomainInitialStateSeed;
  private baselineSnapshotsByKey: Map<string, CompactDomainStateSnapshot> = new Map();
  private latestSnapshotsByKey: Map<string, CompactDomainStateSnapshot> = new Map();
  public qcNextCommitSimulatedError: {
    httpStatus: 409 | 422;
    code: string;
    message: string;
  } | null = null;

  constructor() {
    this.state = createInitialMultiDomainSeed();
    this.recomputeAllLeaveBalances();
  }

  public resetAllMultiDomainData(): void {
    this.state = createInitialMultiDomainSeed();
    this.recomputeAllLeaveBalances();
    this.baselineSnapshotsByKey.clear();
    this.latestSnapshotsByKey.clear();
    this.qcNextCommitSimulatedError = null;
  }

  /**
   * Resets a single domain without disturbing unrelated domains or Attendance SC-01..SC-30.
   */
  public resetDomain(domain: Exclude<QcDomainKey, "ATTENDANCE">): void {
    const fresh = createInitialMultiDomainSeed();
    if (domain === "CROSS_DOMAIN") {
      this.replaceMatchingEntities(fresh, (sc) => Boolean(sc?.startsWith("XDOM-")));
      return;
    }
    if (domain === "SHIFT_SWAP") {
      this.replaceMatchingEntities(fresh, (sc, id) =>
        Boolean(sc?.startsWith("SW-") || id.startsWith("SW-REQ-"))
      );
      return;
    }
    if (domain === "SHIFT_REGISTRATION_CANCELLATION") {
      this.replaceMatchingEntities(fresh, (sc, id) =>
        Boolean(sc?.startsWith("SRC-") || id.startsWith("SRC-REQ-"))
      );
      return;
    }
    if (domain === "LEAVE_REQUEST") {
      this.replaceMatchingEntities(fresh, (sc, id) =>
        Boolean(
          sc?.startsWith("LV-") ||
            id.startsWith("LV-REQ-") ||
            id.startsWith("LV-SUP-") ||
            id.startsWith("SW-LINK-LV")
        )
      );
      this.recomputeAllLeaveBalances();
      return;
    }
    if (domain === "LEAVE_CANCEL_REQUEST") {
      this.replaceMatchingEntities(fresh, (sc, id) =>
        Boolean(
          sc?.startsWith("LVC-") ||
            id.startsWith("LVC-REQ-") ||
            id.startsWith("LV-TGT-LVC")
        )
      );
      this.recomputeAllLeaveBalances();
    }
  }

  /**
   * Resets a specific scenario (and any coupled shifts/registrations/assignments/balances)
   * back to its canonical initial seed.
   */
  public resetScenario(scenarioId: string): void {
    const fresh = createInitialMultiDomainSeed();
    const touchedShiftIds = new Set<string>();

    for (const sw of fresh.shiftSwaps) {
      if (
        sw.scenarioCode === scenarioId ||
        (scenarioId === "LV-11" && sw.requestId === "SW-LINK-LV11") ||
        (scenarioId === "LV-22" && sw.requestId.startsWith("SW-LINK-LV22"))
      ) {
        touchedShiftIds.add(sw.shiftInstanceId);
        this.upsertById(this.state.shiftSwaps, deepClone(sw), "requestId");
      }
    }

    for (const src of fresh.srcRequests) {
      if (src.scenarioCode === scenarioId) {
        touchedShiftIds.add(src.shiftInstanceId);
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

    for (const lvc of lvcMatches) {
      touchedShiftIds.add(lvc.shiftInstanceId);
      this.upsertById(
        this.state.leaveCancelRequests,
        deepClone(lvc),
        "cancelRequestId"
      );
    }
    if (scenarioId === "XDOM-04") {
      this.state.leaveCancelRequests = this.state.leaveCancelRequests.filter(
        (c) => c.cancelRequestId !== "LVC-XDOM-04"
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
        (scenarioId === "LV-15" && lv.requestId === "LV-SUP-15A")
      ) {
        touchedShiftIds.add(lv.shiftInstanceId);
        touchedDatesByEmployee.add(`${lv.employeeId}::${lv.businessWorkDateIso}`);
        this.upsertById(this.state.leaveRequests, deepClone(lv), "requestId");
      }
    }

    // Also refresh any sibling leaves on the same employee × date
    for (const lv of fresh.leaveRequests) {
      if (touchedDatesByEmployee.has(`${lv.employeeId}::${lv.businessWorkDateIso}`)) {
        touchedShiftIds.add(lv.shiftInstanceId);
        this.upsertById(this.state.leaveRequests, deepClone(lv), "requestId");
      }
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

    // Restore policy rules (e.g. if LV-07 toggled allowNegativeBalance)
    this.state.policyRules = deepClone(fresh.policyRules);
    this.recomputeAllLeaveBalances();
    this.baselineSnapshotsByKey.delete(scenarioId);
    this.latestSnapshotsByKey.delete(scenarioId);
  }

  private replaceMatchingEntities(
    fresh: MultiDomainInitialStateSeed,
    matcher: (scenarioCode: string | undefined, primaryId: string) => boolean
  ): void {
    const touchedShifts = new Set<string>();
    for (const sw of fresh.shiftSwaps) {
      if (matcher(sw.scenarioCode, sw.requestId)) {
        touchedShifts.add(sw.shiftInstanceId);
        this.upsertById(this.state.shiftSwaps, deepClone(sw), "requestId");
      }
    }
    for (const src of fresh.srcRequests) {
      if (matcher(src.scenarioCode, src.requestId)) {
        touchedShifts.add(src.shiftInstanceId);
        this.upsertById(this.state.srcRequests, deepClone(src), "requestId");
      }
    }
    for (const lv of fresh.leaveRequests) {
      if (matcher(lv.scenarioCode, lv.requestId)) {
        touchedShifts.add(lv.shiftInstanceId);
        this.upsertById(this.state.leaveRequests, deepClone(lv), "requestId");
      }
    }
    for (const lvc of fresh.leaveCancelRequests) {
      if (matcher(lvc.scenarioCode, lvc.cancelRequestId)) {
        touchedShifts.add(lvc.shiftInstanceId);
        this.upsertById(
          this.state.leaveCancelRequests,
          deepClone(lvc),
          "cancelRequestId"
        );
      }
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
      // Group approved Annual Leave by BusinessWorkDate to strictly respect 1.0/day bucket cap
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
        // Legacy multi-shift historical record keeps its historical committed debit directly
        const legacyMulti = dayLeaves.filter((l) => l.isLegacyHistoricalMultiShift && l.status === "APPROVED");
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
          "Đã dùng / Khả dụng",
          `${formatThousandthsToDaysVi(bal.approvedUsedThousandths)} / ${formatThousandthsToDaysVi(
            bal.availableThousandths
          )}`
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
  // ISOLATED QC EXTERNAL EVENT & CONFLICT SIMULATION COMMANDS
  // ==========================================================================

  public qcArmNextCommitFailure(
    httpStatus: 409 | 422,
    code: string,
    message: string
  ): void {
    this.qcNextCommitSimulatedError = { httpStatus, code, message };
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
