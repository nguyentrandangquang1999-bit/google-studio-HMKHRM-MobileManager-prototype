/**
 * HMK HRM Mobile — Manager Ticket Approval Customer-Facing Presentation Mappers (R1.1)
 *
 * GOVERNANCE:
 * - Strictly presentation-layer label formatting ONLY.
 * - NEVER renames backend API fields, enum values, state codes, or business decision codes.
 * - Underlying technical enums remain preserved in data models, adapter contracts, and QA metadata.
 */

import type {
  AttachmentUploadState,
  EvidenceFileCategory,
  SubmissionMode,
  TravelComponentDecision,
} from "@/types/attendanceEvidence";
import {
  TICKET_STATUS_META,
  type AdhocApprovedOutReconciliationRecord,
  type AdhocAuthenticSubmissionSnapshot,
  type AdhocCrossMidnightAccounting,
  type AdhocMiniDirectionOutcome,
  type AdhocPolicyConfig,
  type AdhocPostHocEvaluation,
  type AdhocSkillOption,
  type AdhocStandardBaseline,
  type AuditEntry,
  type AuthoritativeAssignmentStatus,
  type EvidenceGateStatus,
  type ManagerAttendanceTicket,
  type ManagerTicketItem,
  type ManagerTicketStatus,
  type ManagerViolationType,
  type TicketRequestGroup,
  type TravelTicketContext,
} from "@/types/managerTicketApproval";

/**
 * Clean primary customer-facing violation titles (preserving canonical wording
 * such as "Thiếu chấm ra - Hệ thống tự đóng").
 */
export const VIOLATION_PRIMARY_LABELS: Record<ManagerViolationType, string> = {
  LATE_IN: "Đi trễ",
  EARLY_OUT: "Về sớm",
  LATE_IN_EARLY_OUT: "Đi trễ & Về sớm",
  LATE_OUT_OT: "Ra trễ / Tăng ca (OT)",
  MISSING_CHECK_IN: "Thiếu chấm vào",
  MISSING_CHECK_OUT: "Thiếu chấm ra",
  MISSING_CHECK_OUT_SYSTEM_CLOSED: "Thiếu chấm ra - Hệ thống tự đóng",
  MISSING_BOTH: "Thiếu cả vào & ra",
  SECURITY_GPS: "Bảo mật · GPS",
  SECURITY_WIFI: "Bảo mật · Wi-Fi",
  SECURITY_DEVICE: "Bảo mật · Thiết bị",
  ADHOC_SHIFT: "Ca đột xuất / Bổ sung",
  ADHOC_STANDARD_OVERLAP: "Ca đột xuất chạm giờ ca chuẩn",
  TRAVEL_TIME: "Thời gian di chuyển",
};

export function formatViolationPrimaryLabel(
  violationType: ManagerViolationType,
  fallback?: string
): string {
  return VIOLATION_PRIMARY_LABELS[violationType] || fallback || violationType;
}

export function formatSubmissionModeLabel(
  mode: SubmissionMode | "NO_SUBMISSION"
): string {
  switch (mode) {
    case "EVIDENCE_EXCEPTION":
      return "Có bằng chứng";
    case "REASON_ONLY":
      return "Chỉ giải trình";
    case "NO_SUBMISSION":
      return "Chưa nộp giải trình";
    default:
      return mode;
  }
}

export function formatUploadStateLabel(state: AttachmentUploadState): string {
  switch (state) {
    case "ATTACHED_TO_SUBMISSION":
      return "Đã đính kèm";
    case "SERVER_VALIDATED":
      return "Đã xác thực tệp";
    case "UPLOADED":
      return "Đã tải lên";
    case "UPLOAD_FAILED":
      return "Tải lên thất bại";
    case "UPLOADING":
      return "Đang tải lên";
    case "LOCAL_SELECTED":
      return "Đã chọn trên thiết bị";
    default:
      return state;
  }
}

export function formatAttachmentCategoryLabel(category: EvidenceFileCategory): string {
  switch (category) {
    case "IMAGE":
      return "Ảnh";
    case "DOCUMENT":
      return "Tài liệu";
    case "VIDEO":
      return "Video";
    default:
      return category;
  }
}

export function formatAuditActionLabel(actionType: AuditEntry["actionType"]): string {
  switch (actionType) {
    case "CREATED":
      return "Đã tạo";
    case "SYSTEM_AUTO_CLOSED":
      return "Hệ thống tự đóng ca";
    case "EMPLOYEE_SUBMITTED":
      return "Nhân viên gửi giải trình";
    case "APPROVED":
      return "Đã duyệt";
    case "REJECTED_DEVIATION_ONLY":
      return "Từ chối phần ngoại lệ";
    case "REJECTED_FULL_TICKET":
      return "Từ chối toàn bộ công ca";
    case "SETUP_AND_POST_AUDIT":
      return "Thiết lập & Qua bước hậu kiểm";
    case "ADHOC_STEP1_SETUP":
      return "Xác nhận giờ làm việc chuẩn (Bước 1)";
    case "ADHOC_STEP1_RECOMPUTED":
      return "Cập nhật giờ chuẩn & Hậu kiểm lại";
    case "ADHOC_ITEM_DECIDED":
      return "Xử lý hạng mục vi phạm nhỏ (Bước 2)";
    case "CANCELLED":
      return "Đã hủy";
    case "CONTROLLED_CORRECTION":
      return "Điều chỉnh có kiểm soát";
    default:
      return actionType;
  }
}

export function formatTicketStatusLabel(status: ManagerTicketStatus): string {
  return TICKET_STATUS_META[status]?.label || status;
}

/**
 * Customer-facing audit event headline & transition formatter (R1.1.1.3 F03, R1.1.1.8 F02).
 * Replaces repetitive "Chờ duyệt → Chờ duyệt" on EMPLOYEE_SUBMITTED and accurately
 * identifies SYSTEM_AUTO_CLOSED closure events separately from CREATED.
 */
export function formatAuditEventHeadline(entry: AuditEntry): string {
  if (entry.actionType === "SYSTEM_AUTO_CLOSED") {
    return "Hệ thống tự đóng ca · Chờ xử lý thiếu chấm ra";
  }
  if (
    entry.actionType === "EMPLOYEE_SUBMITTED" &&
    entry.previousStatus === "PENDING" &&
    entry.newStatus === "PENDING"
  ) {
    return "Đã gửi giải trình · Ticket tiếp tục chờ duyệt";
  }

  // R1.1.1.11.5 §7: Business-accurate Travel Audit headline derived from actual component outcomes
  // (never mislabels an all-rejected Travel decision as "Đã duyệt · Chờ duyệt → Đã từ chối")
  if (entry.travelOutcomeSummary) {
    const tr = entry.travelOutcomeSummary;
    const hasIncident = tr.incidentDecision !== "NOT_APPLICABLE";
    let businessLabel: string;
    if (tr.allRejected) {
      businessLabel = "Đã từ chối toàn bộ đề nghị di chuyển (0 phút)";
    } else if (!hasIncident) {
      businessLabel = `Đã duyệt công di chuyển thông thường (${tr.approvedNormalMinutes} phút)`;
    } else {
      const normalPart =
        tr.normalDecision === "APPROVED_CLAIMED"
          ? `Di chuyển thường: Duyệt ${tr.approvedNormalMinutes}p`
          : "Di chuyển thường: Từ chối 0p";
      const incidentPart =
        tr.incidentDecision === "APPROVED_CLAIMED"
          ? `Sự cố: Duyệt ${tr.approvedIncidentMinutes}p`
          : "Sự cố: Từ chối 0p";
      businessLabel = `Đã chốt công di chuyển (${normalPart} · ${incidentPart} — Tổng ${tr.totalApprovedMinutes}p)`;
    }
    if (entry.previousStatus && entry.newStatus) {
      if (entry.previousStatus === entry.newStatus) {
        return `${businessLabel} · Ticket tiếp tục ${formatTicketStatusLabel(entry.newStatus).toLowerCase()}`;
      }
      return `${businessLabel} · ${formatTicketStatusLabel(entry.previousStatus)} → ${formatTicketStatusLabel(entry.newStatus)}`;
    }
    return businessLabel;
  }

  // Defensive guard if a legacy/external entry carries actionType="APPROVED" on a REJECTED Travel outcome
  if (entry.actionType === "APPROVED" && entry.newStatus === "REJECTED") {
    const fallbackLabel =
      entry.newDecision && entry.newDecision.trim().length > 0
        ? formatDecisionLabelForDisplay(entry.newDecision)
        : "Đã từ chối toàn bộ đề nghị di chuyển (0 phút)";
    if (entry.previousStatus) {
      return `${fallbackLabel} · ${formatTicketStatusLabel(entry.previousStatus)} → ${formatTicketStatusLabel(entry.newStatus)}`;
    }
    return fallbackLabel;
  }

  // SC-21 (BD-SC21-01): System auto-cancellation event headline
  if (
    entry.actionType === "CANCELLED" &&
    entry.technicalReasonCode === "NEW_PUNCH_COMMITTED"
  ) {
    if (entry.previousStatus && entry.newStatus) {
      return `Tự động hủy Ticket · ${formatTicketStatusLabel(entry.previousStatus)} → ${formatTicketStatusLabel(entry.newStatus)}`;
    }
    return "Tự động hủy Ticket";
  }

  const actionLabel =
    entry.actionType === "REJECTED_DEVIATION_ONLY" &&
    entry.newDecision &&
    (entry.newDecision.startsWith("Từ chối hợp thức hóa bảo mật") ||
      entry.newDecision.includes("từ chối toàn bộ đề nghị di chuyển") ||
      entry.newDecision.includes("Từ chối toàn bộ đề nghị di chuyển"))
      ? entry.newDecision.replace(/\s*\(REJECT_DEVIATION_ONLY\)\s*$/i, "").trim()
      : formatAuditActionLabel(entry.actionType);
  if (entry.previousStatus && entry.newStatus) {
    if (entry.previousStatus === entry.newStatus) {
      return `${actionLabel} · Ticket tiếp tục ${formatTicketStatusLabel(entry.newStatus).toLowerCase()}`;
    }
    return `${actionLabel} · ${formatTicketStatusLabel(entry.previousStatus)} → ${formatTicketStatusLabel(entry.newStatus)}`;
  }
  return actionLabel;
}

/**
 * Customer-facing audit reason formatter (R1.1.1.3 F03, SC-21 §10).
 * Refines technical tokens such as REASON_ONLY or NEW_PUNCH_COMMITTED in business display strings
 * while preserving the raw historical reason / technicalReasonCode intact in AuditEntry diagnostics.
 */
export function formatAuditReasonForDisplay(rawReason: string): string {
  const trimmed = rawReason.trim();
  if (/^(nhân viên )?gửi giải trình\s+REASON_ONLY\.?$/i.test(trimmed)) {
    return "Nhân viên gửi giải trình (không kèm bằng chứng)";
  }
  return trimmed
    .replace(/Gửi giải trình\s+REASON_ONLY\.?/gi, "Nhân viên gửi giải trình (không kèm bằng chứng)")
    .replace(/\bREASON_ONLY\b/g, "không kèm bằng chứng")
    .replace(/\bEVIDENCE_EXCEPTION\b/g, "kèm bằng chứng")
    .replace(/\s*\(\s*NEW_PUNCH_COMMITTED\s*\)\.?/g, ".")
    .replace(/\bNEW_PUNCH_COMMITTED\b/g, "")
    .replace(/\.{2,}/g, ".")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function formatSecurityViolationTypeLabel(type: "GPS" | "WIFI" | "DEVICE"): string {
  switch (type) {
    case "GPS":
      return "Vị trí GPS";
    case "WIFI":
      return "Mạng Wi-Fi";
    case "DEVICE":
      return "Thiết bị";
  }
}

export function formatAttendanceActionLabel(action: "CHECK_IN" | "CHECK_OUT"): string {
  return action === "CHECK_IN" ? "Chấm vào" : "Chấm ra";
}

export function formatAssignmentStatusLabel(status: AuthoritativeAssignmentStatus): string {
  switch (status) {
    case "OPEN_FOR_REGISTRATION":
      return "Mở đăng ký";
    case "PENDING_APPROVAL":
      return "Chờ duyệt lịch";
    case "PUBLISHED":
      return "Đã công bố lịch";
  }
}

export function formatEmbeddedMissingOutState(
  state: "PENDING" | "REGULARIZED" | "REJECTED"
): string {
  switch (state) {
    case "PENDING":
      return "Chờ xử lý";
    case "REGULARIZED":
      return "Đã hợp thức hóa";
    case "REJECTED":
      return "Đã từ chối";
  }
}

export function formatTravelDecisionLabel(
  decision: TravelComponentDecision | "NOT_APPLICABLE"
): string {
  switch (decision) {
    case "APPROVED_CLAIMED":
      return "Duyệt theo đề nghị";
    case "REJECTED_ZERO":
      return "Từ chối (0 phút)";
    case "PENDING":
      return "Chờ duyệt";
    case "NOT_APPLICABLE":
      return "Không áp dụng";
    default:
      return decision;
  }
}

/**
 * Formats integer minutes into compact Vietnamese duration string (e.g., 426 -> "7g 06p").
 */
export function formatDurationVietnamese(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins} phút`;
  return `${hours}g ${String(mins).padStart(2, "0")}p`;
}

/**
 * Formats integer minutes into full Vietnamese hours & minutes (e.g., X giờ YY phút).
 */
export function formatHoursMinutesVietnamese(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hours} giờ ${String(mins).padStart(2, "0")} phút`;
}

/**
 * Authoritative Payable Confirmation Guard (SC13-F01).
 *
 * Returns true ONLY when the authoritative backend model confirms payable calculation:
 * - Not NON_PAYABLE / REJECT_FULL_TICKET
 * - Finite numeric currentPayableMinutes
 * - payableResolutionState === "RESOLVED"
 * - payableProvenance === "BACKEND_RESOLVED"
 * - payableIsAuthoritative === true
 *
 * NEVER infers confirmation solely from non-null currentPayableMinutes, APPROVED status,
 * Approved Out timestamp, display labels, payrollPeriodStatus === "OPEN", or
 * securityResolutionStatus === "VALIDATED".
 */
export function isAuthoritativePayableConfirmed(
  attendance?: Partial<ManagerAttendanceTicket["attendance"]> | null,
  ticket?: {
    currentDecision?: {
      decisionCode?: string | null;
      shiftPayableOverrideZero?: boolean | null;
    } | null;
  } | null
): boolean {
  if (!attendance) return false;
  if (
    ticket?.currentDecision?.decisionCode === "REJECT_FULL_TICKET" ||
    ticket?.currentDecision?.shiftPayableOverrideZero === true
  ) {
    return false;
  }
  return (
    typeof attendance.currentPayableMinutes === "number" &&
    Number.isFinite(attendance.currentPayableMinutes) &&
    attendance.payableResolutionState === "RESOLVED" &&
    attendance.payableProvenance === "BACKEND_RESOLVED" &&
    attendance.payableIsAuthoritative === true
  );
}

/**
 * Payable-aware Step 1 display formatter for Security Tickets (SC13-F01).
 * Keeps Step 1 payable presentation strictly consistent with authoritative payable state.
 */
export function formatSecurityPayableDisplayLabel(ticket: {
  status: ManagerTicketStatus;
  attendance: Partial<ManagerAttendanceTicket["attendance"]>;
  currentDecision?: {
    decisionCode?: string | null;
    shiftPayableOverrideZero?: boolean | null;
  } | null;
}): string {
  const att = ticket.attendance;
  if (
    ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET" ||
    ticket.currentDecision?.shiftPayableOverrideZero === true
  ) {
    return "0 giờ (Không tính công ca)";
  }
  if (isAuthoritativePayableConfirmed(att, ticket)) {
    return `${formatDurationVietnamese(att.currentPayableMinutes!)} (Đã xác nhận tính công bởi hệ thống)`;
  }
  if (typeof att.currentPayableMinutes === "number" && Number.isFinite(att.currentPayableMinutes)) {
    return `${formatDurationVietnamese(att.currentPayableMinutes)} (Dữ liệu mô phỏng · Cần đối soát trạng thái tính công)`;
  }
  if (
    ticket.status === "APPROVED" &&
    (att.payableResolutionState === "UNKNOWN" ||
      att.payableProvenance === "UNKNOWN" ||
      att.payableResolutionState !== "PENDING_REGULARIZATION")
  ) {
    return "Chưa xác định (Cần đối soát trạng thái tính công với hệ thống)";
  }
  return formatPayableDisplayLabel(att.currentPayableLabel || "Chờ hệ thống tính công xác nhận");
}

/**
 * Computes unambiguous same-day elapsed Raw Actual duration strictly from recorded
 * rawActualInTime and rawActualOutTime (HH:mm).
 *
 * GOVERNANCE (R1.1.1 F01):
 * - NEVER mutates Raw Actual or currentPayableMinutes.
 * - Returns null for Travel-only tickets (where in/out represent cross-branch B-in / A-out),
 *   missing punches, or cross-day/non-HH:mm strings so we never invent calculation rules.
 */
export function computeRawActualElapsed(params: {
  rawActualInTime: string | null;
  rawActualOutTime: string | null;
  rawInStatus: "RECORDED" | "MISSING" | "UNAVAILABLE";
  rawOutStatus: "RECORDED" | "MISSING" | "UNAVAILABLE";
  isTravelTicket?: boolean;
}): { minutes: number; label: string } | null {
  if (params.isTravelTicket) return null;
  if (params.rawInStatus !== "RECORDED" || params.rawOutStatus !== "RECORDED") return null;
  if (!params.rawActualInTime || !params.rawActualOutTime) return null;

  const hhmm = /^(\d{2}):(\d{2})$/;
  const inMatch = params.rawActualInTime.trim().match(hhmm);
  const outMatch = params.rawActualOutTime.trim().match(hhmm);
  if (!inMatch || !outMatch) return null;

  const inMinutes = Number(inMatch[1]) * 60 + Number(inMatch[2]);
  const outMinutes = Number(outMatch[1]) * 60 + Number(outMatch[2]);
  if (outMinutes < inMinutes) return null;

  const diff = outMinutes - inMinutes;
  return {
    minutes: diff,
    label: formatDurationVietnamese(diff),
  };
}

/**
 * Customer-facing presentation formatter for attendance payable display strings (R1.1.1 F01).
 *
 * Preserves numeric payable values untouched while removing unsupported
 * "(theo Raw Actual)" / "(Raw Actual)" claims and raw internal enum suffixes.
 */
export function formatPayableDisplayLabel(rawLabel: string): string {
  return rawLabel
    .replace(/\s*\(theo Raw Actual\)/gi, "")
    .replace(/\s*\(Raw Actual\)/gi, "")
    .replace(/\(Giữ Raw Actual\s*·\s*Từ chối ngoại lệ\)/gi, "(Từ chối phần ngoại lệ)")
    .replace(
      /\(Non-Payable\s*·\s*Raw Actual vẫn được bảo toàn\)/gi,
      "(Không tính công ca)"
    )
    .replace(/\s*\(Raw Actual bảo toàn chỉ đọc\)/gi, "")
    .replace(/\s*\(Raw Actual bảo toàn\)/gi, "")
    .replace(
      /\(Raw Actual giữ nguyên, chờ backend đồng bộ\)/gi,
      "(Chờ hệ thống đồng bộ)"
    )
    .replace(/Đã duyệt giải trình REASON_ONLY/g, "Đã duyệt giải trình (Chỉ giải trình)")
    .replace(/Đã duyệt Evidence Exception/g, "Đã duyệt ngoại lệ có bằng chứng")
    .replace(/\(Kích hoạt qua No_Show_Threshold\)/g, "(Kích hoạt ngưỡng vắng mặt)")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Customer-facing presentation formatter for Ticket Item titles (R1.1.1 F03).
 * Preserves underlying item.itemType and source fixture data untouched.
 */
export function formatTicketItemTitle(rawTitle: string): string {
  return rawTitle
    .replace(/Embedded Missing Out \(STANDARD_SHIFT_OVERLAP\)/g, "Thiếu chấm ra gộp (Chạm giờ ca tiêu chuẩn)")
    .replace(/\s*\(CHECK_IN\)/g, " (Chấm vào)")
    .replace(/\s*\(CHECK_OUT\)/g, " (Chấm ra)")
    .replace(/\s*\(NORMAL_TRAVEL\)/g, "")
    .replace(/\s*\(TRAVEL_INCIDENT_EXCEPTION\)/g, "")
    .replace(/\s*\(Missing Check-In\)/gi, "")
    .replace(/\s*\(Missing Check-Out\)/gi, "")
    .replace(/\s*\(Evidence Exception\)/gi, " (Có bằng chứng)")
    .replace(/No_Show_Threshold/g, "ngưỡng vắng mặt")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Customer-facing presentation formatter for Ticket Item summaries (R1.1.1 F03).
 * Maps authoritative SubmissionMode & decision enums to clean Vietnamese operational wording
 * without modifying source enums or persisted data.
 */
export function formatTicketItemSummary(
  rawSummary: string,
  submissionMode: SubmissionMode | "NO_SUBMISSION"
): string {
  let text = rawSummary;

  // Authoritative EVIDENCE_EXCEPTION mapping (e.g. SC-02 -> "Có bằng chứng · 1 tệp PDF")
  if (submissionMode === "EVIDENCE_EXCEPTION" && text.includes("EVIDENCE_EXCEPTION")) {
    const fileMatch = text.match(/EVIDENCE_EXCEPTION\s*·\s*([^)]+)/);
    if (fileMatch) {
      const attachmentText = fileMatch[1].trim().replace(/\btài liệu\b/gi, "tệp");
      return `${formatSubmissionModeLabel("EVIDENCE_EXCEPTION")} · ${attachmentText}`;
    }
    return formatSubmissionModeLabel("EVIDENCE_EXCEPTION");
  }

  // Authoritative REASON_ONLY mapping (e.g. SC-01 -> "Chỉ giải trình")
  if (submissionMode === "REASON_ONLY" && text.includes("REASON_ONLY")) {
    return formatSubmissionModeLabel("REASON_ONLY");
  }

  // Clean secondary technical tokens inside operational item summaries
  text = text
    .replace(/\s*\(REJECT_DEVIATION_ONLY\)/g, "")
    .replace(/\s*\(REJECT_FULL_TICKET\)/g, "")
    .replace(/REJECT_FULL_TICKET/g, "Từ chối toàn bộ công ca")
    .replace(/\(Thiếu Evidence Exception\)/g, "(Chưa có bằng chứng hợp lệ)")
    .replace(/\(PUBLISHED\)/g, "(Đã công bố)")
    .replace(/Raw Actual Out vẫn là null/g, "Giờ chấm ra thực tế chưa ghi nhận")
    .replace(/Raw Actual Out:/g, "Giờ ra thực tế:")
    .replace(/Đã có Raw Actual Out/g, "Đã có giờ ra thực tế")
    .replace(/Đã có Raw Actual In/g, "Đã có giờ vào thực tế")
    .replace(/Travel-only Ticket:/g, "Ticket chỉ di chuyển:")
    .replace(/Controlled Correction/g, "Điều chỉnh có kiểm soát")
    .replace(/\s{2,}/g, " ")
    .trim();

  return text;
}

/**
 * Formats stored decision labels for customer-facing display in Lịch sử xử lý
 * by stripping trailing raw enum codes while keeping decisionCode intact in data/QA.
 */
export function formatDecisionLabelForDisplay(rawDecisionLabel: string): string {
  return rawDecisionLabel
    .replace(/\s*\(REJECT_DEVIATION_ONLY\)/g, "")
    .replace(/\s*\(REJECT_FULL_TICKET\)/g, "")
    .replace(/\s*\(APPROVE\)/g, "")
    .replace(/\s*\(SETUP_AND_POST_AUDIT\)/g, "")
    .trim();
}

/**
 * Unified Time Window threshold classifier (SC-22 F01).
 * Strictly distinguishes Raw Time Deviation vs Time Violation vs Policy Threshold.
 * Never hard-codes a global threshold: when thresholdMinutes is null/undefined, returns UNVERIFIED.
 */
export function evaluateDeviationThresholdStatus(params: {
  deviationMinutes: number;
  thresholdMinutes: number | null | undefined;
  direction: "LATE_IN" | "EARLY_OUT";
}): {
  status: "WITHIN_THRESHOLD" | "BEYOND_THRESHOLD" | "UNVERIFIED";
  isViolation: boolean | null;
  statusLabel: string;
} {
  if (typeof params.thresholdMinutes !== "number" || !Number.isFinite(params.thresholdMinutes)) {
    return {
      status: "UNVERIFIED",
      isViolation: null,
      statusLabel: "Chưa có cấu hình ngưỡng hiệu lực (chờ xác nhận từ chính sách chi nhánh)",
    };
  }
  const threshold = Math.max(0, params.thresholdMinutes);
  const dev = Math.max(0, params.deviationMinutes);
  if (dev <= threshold) {
    return {
      status: "WITHIN_THRESHOLD",
      isViolation: false,
      statusLabel:
        params.direction === "LATE_IN"
          ? `Trong ngưỡng cho phép (≤ ${threshold} phút · Không tính vi phạm đi trễ)`
          : `Trong ngưỡng cho phép (≤ ${threshold} phút · Không tính vi phạm về sớm)`,
    };
  }
  return {
    status: "BEYOND_THRESHOLD",
    isViolation: true,
    statusLabel:
      params.direction === "LATE_IN"
        ? `Vượt ngưỡng cho phép (> ${threshold} phút · Vi phạm đi trễ)`
        : `Vượt ngưỡng cho phép (> ${threshold} phút · Vi phạm về sớm)`,
  };
}

/**
 * Formats pending policy/penalty notes for business UI without leaking raw technical enums (SC-22 F05).
 */
export function formatPolicyNoteForBusinessDisplay(rawNote: string): string {
  return rawNote
    .replace(/\bREJECT_DEVIATION_ONLY\b/g, "Từ chối phần ngoại lệ")
    .replace(/\bREJECT_FULL_TICKET\b/g, "Từ chối toàn bộ công ca")
    .replace(/\bImpact Preview\b/gi, "bản xem trước tác động")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Formats clean Vietnamese recorded decision sentence for terminal tickets,
 * replacing pending action eligibility notes once a decision is committed (SC-22 F05).
 */
export function formatTerminalDecisionSummaryLine(ticket: {
  status: ManagerTicketStatus;
  exceptionClaim?: { submissionMode?: SubmissionMode | "NO_SUBMISSION" } | null;
  currentDecision?: {
    decisionCode?: string | null;
    decisionLabel?: string | null;
  } | null;
}): string {
  const code = ticket.currentDecision?.decisionCode;
  if (code === "REJECT_FULL_TICKET") {
    return "Đã từ chối toàn bộ công ca.";
  }
  if (code === "REJECT_DEVIATION_ONLY") {
    if (ticket.exceptionClaim?.submissionMode === "REASON_ONLY") {
      return "Đã từ chối giải trình.";
    }
    return "Đã từ chối phần ngoại lệ.";
  }
  if (ticket.status === "APPROVED" || code === "APPROVE") {
    if (ticket.exceptionClaim?.submissionMode === "REASON_ONLY") {
      return "Đã duyệt giải trình.";
    }
    return "Đã duyệt ngoại lệ.";
  }
  if (ticket.status === "CANCELLED") {
    return "Ticket đã được hủy.";
  }
  return ticket.currentDecision?.decisionLabel
    ? `${formatDecisionLabelForDisplay(ticket.currentDecision.decisionLabel)}.`
    : `${formatTicketStatusLabel(ticket.status)}.`;
}

/**
 * Determines whether a ticket has both recorded Raw Actual punch directions
 * (used strictly for contextual REASON_ONLY helper wording).
 */
export function hasCompleteRawActualDirections(ticket: {
  violationType: ManagerViolationType;
  rawAttendanceFacts: {
    rawInStatus: "RECORDED" | "MISSING" | "UNAVAILABLE";
    rawOutStatus: "RECORDED" | "MISSING" | "UNAVAILABLE";
    rawActualInTime?: string | null;
    rawActualOutTime?: string | null;
  };
  adhoc?: { embeddedMissingOut?: unknown | null } | null;
}): boolean {
  const isMissingTicket =
    ticket.violationType === "MISSING_CHECK_IN" ||
    ticket.violationType === "MISSING_CHECK_OUT" ||
    ticket.violationType === "MISSING_CHECK_OUT_SYSTEM_CLOSED" ||
    ticket.violationType === "MISSING_BOTH" ||
    Boolean(ticket.adhoc?.embeddedMissingOut);

  if (isMissingTicket) return false;

  return (
    ticket.rawAttendanceFacts.rawInStatus === "RECORDED" &&
    ticket.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
    Boolean(ticket.rawAttendanceFacts.rawActualInTime) &&
    Boolean(ticket.rawAttendanceFacts.rawActualOutTime)
  );
}

/**
 * Cross-branch attendance representation helper for Travel-only tickets (R1.1.1.11.5 F01).
 * Uses existing source/destination Travel fields dynamically for both A_TO_B and B_TO_A
 * in chronological order (Departure Out -> Arrival In) without mutating Raw Actual fields.
 */
export interface TravelCrossBranchDisplay {
  directionLabel: string;
  sourceHeading: string;
  sourceBranchName: string;
  sourceShiftName: string;
  sourcePunchLabel: string;
  sourcePunchTime: string;
  destinationHeading: string;
  destinationBranchName: string;
  destinationShiftName: string;
  destinationPunchLabel: string;
  destinationPunchTime: string;
  intervalMinutes: number | null;
  intervalSummaryText: string;
}

export function formatTravelCrossBranchDisplay(
  travel: Pick<
    TravelTicketContext,
    | "segmentDirection"
    | "sourceBranchName"
    | "destinationBranchName"
    | "sourceShiftName"
    | "destinationShiftName"
    | "actualCheckOutAtA"
    | "actualCheckInAtB"
    | "derivedActualAbsenceMinutes"
  >
): TravelCrossBranchDisplay {
  const isBToA = travel.segmentDirection === "B_TO_A";
  const sourceCode = isBToA ? "B" : "A";
  const destCode = isBToA ? "A" : "B";
  const intervalMinutes = travel.derivedActualAbsenceMinutes;

  return {
    directionLabel: isBToA ? "B → A" : "A → B",
    sourceHeading: `Chi nhánh đi (${sourceCode})`,
    sourceBranchName: travel.sourceBranchName,
    sourceShiftName: travel.sourceShiftName,
    sourcePunchLabel: `Chấm ra tại ${sourceCode}`,
    sourcePunchTime: travel.actualCheckOutAtA || "Thiếu mốc chấm ra",
    destinationHeading: `Chi nhánh đến (${destCode})`,
    destinationBranchName: travel.destinationBranchName,
    destinationShiftName: travel.destinationShiftName,
    destinationPunchLabel: `Chấm vào tại ${destCode}`,
    destinationPunchTime: travel.actualCheckInAtB || "Thiếu mốc chấm vào",
    intervalMinutes,
    intervalSummaryText:
      intervalMinutes !== null
        ? `Thời gian giữa hai mốc chấm: ${intervalMinutes} phút.`
        : "Thời gian giữa hai mốc chấm: Chưa đủ mốc chấm công.",
  };
}

/**
 * Business-readable Travel system summary replacing technical variable strings
 * (`derivedActualAbsenceMinutes = ...`) in business UI while keeping raw technical
 * text preserved in ticket.exceptionClaim.systemReason for QA/Reconciliation (R1.1.1.11.5 F02).
 */
export function formatTravelBusinessSystemSummary(ticket: {
  travel?: TravelTicketContext | null;
  exceptionClaim: { systemReason?: string | null };
}): string | null {
  const tr = ticket.travel;
  if (!tr) return ticket.exceptionClaim.systemReason ?? null;

  if (tr.boundaryMissingBlocked || tr.derivedActualAbsenceMinutes === null) {
    return (
      tr.boundaryBlockedReason ||
      "Chưa đủ mốc chấm công tại chi nhánh đi và chi nhánh đến để xác định thời gian giữa hai mốc chấm."
    );
  }

  const absence = tr.derivedActualAbsenceMinutes;
  const normal = tr.claimedNormalTravelMinutes;
  const incident = tr.claimedIncidentExceptionMinutes;
  const total = normal + incident;
  const withinCeiling = normal >= 0 && incident >= 0 && total <= absence;

  if (incident === 0) {
    if (withinCeiling) {
      return `Thời gian giữa hai mốc chấm là ${absence} phút. Nhân viên đề nghị tính công ${normal} phút, không vượt quá thời gian hợp lệ.`;
    }
    return `Thời gian giữa hai mốc chấm là ${absence} phút. Đề nghị ${normal} phút vượt quá thời gian di chuyển hợp lệ nên không thể phê duyệt.`;
  }

  if (withinCeiling) {
    return `Thời gian giữa hai mốc chấm là ${absence} phút. Nhân viên đề nghị tổng ${total} phút (Di chuyển thông thường ${normal} phút và Ngoại lệ sự cố ${incident} phút), không vượt quá thời gian hợp lệ.`;
  }
  return `Thời gian giữa hai mốc chấm là ${absence} phút. Tổng đề nghị ${total} phút vượt quá thời gian hợp lệ nên không thể phê duyệt.`;
}

/**
 * Authoritative HMK Business Timezone (Vietnam UTC+7 — FINAL-F05).
 * Produces deterministic `dd/MM/yyyy HH:mm` (24-hour) output across TZ=UTC, TZ=Asia/Ho_Chi_Minh,
 * and arbitrary host OS timezones without mutating historical seeded strings.
 */
export const HMK_BUSINESS_TIMEZONE = "Asia/Ho_Chi_Minh" as const;

export function formatVietnamBusinessDateTime(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: HMK_BUSINESS_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const lookup = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const rawHour = lookup("hour");
  const normalizedHour = rawHour === "24" ? "00" : rawHour;
  return `${lookup("day")}/${lookup("month")}/${lookup("year")} ${normalizedHour}:${lookup("minute")}`;
}

/**
 * Deterministic Travel preview-to-commit decision signature binding confirmation
 * strictly to the reviewed component decisions and Ticket version (R1.1.1.11.5 F04 & R1.1.1.12 FINAL-F04).
 */
export function buildTravelPreviewDecisionSignature(params: {
  version: number;
  decisionCode: "APPROVE" | "REJECT_DEVIATION_ONLY";
  normalDecision: "APPROVED_CLAIMED" | "REJECTED_ZERO";
  incidentDecision: "APPROVED_CLAIMED" | "REJECTED_ZERO" | "NOT_APPLICABLE";
}): string {
  return `TRV-V${params.version}|${params.decisionCode}|N:${params.normalDecision}|I:${params.incidentDecision}`;
}

export function isValidTravelPreviewDecisionSignatureFormat(
  signature?: string | null
): signature is string {
  if (typeof signature !== "string") return false;
  return /^TRV-V\d+\|(APPROVE|REJECT_DEVIATION_ONLY)\|N:(APPROVED_CLAIMED|REJECTED_ZERO)\|I:(APPROVED_CLAIMED|REJECTED_ZERO|NOT_APPLICABLE)$/.test(
    signature
  );
}

/**
 * Unified Reject Full policy provenance resolver (R1.1.1.12 FINAL-F03).
 * Never branches on scenarioCode; reconciles explicit true / explicit false / legacy undefined default.
 */
export function resolveRejectFullPolicyState(ticket: {
  requestGroup?: TicketRequestGroup;
  travel?: TravelTicketContext | null;
  rejectFullPolicyEligible?: boolean;
  rejectFullPolicyProvenance?:
    | "AUTHORITATIVE_POLICY_ELIGIBLE"
    | "AUTHORITATIVE_POLICY_INELIGIBLE"
    | "DEMO_DEFAULT_ELIGIBLE_PENDING_POLICY_MATRIX"
    | "TRAVEL_ONLY_INELIGIBLE";
  rejectFullIneligibleReason?: string | null;
}): {
  eligible: boolean;
  isPolicyEligible: boolean;
  provenance:
    | "AUTHORITATIVE_POLICY_ELIGIBLE"
    | "AUTHORITATIVE_POLICY_INELIGIBLE"
    | "DEMO_DEFAULT_ELIGIBLE_PENDING_POLICY_MATRIX"
    | "TRAVEL_ONLY_INELIGIBLE";
  ineligibleReason: string | null;
} {
  if (ticket.requestGroup === "TRAVEL" || Boolean(ticket.travel)) {
    return {
      eligible: false,
      isPolicyEligible: false,
      provenance: "TRAVEL_ONLY_INELIGIBLE",
      ineligibleReason:
        "Ticket chỉ di chuyển (Travel-only) không áp dụng Từ chối toàn bộ công ca. Chỉ được xét duyệt hoặc từ chối từng thành phần đề nghị di chuyển.",
    };
  }
  if (ticket.rejectFullPolicyEligible === false) {
    return {
      eligible: false,
      isPolicyEligible: false,
      provenance: ticket.rejectFullPolicyProvenance ?? "AUTHORITATIVE_POLICY_INELIGIBLE",
      ineligibleReason:
        ticket.rejectFullIneligibleReason ||
        "Vi phạm đi trễ / về sớm thông thường không thuộc diện được phép Từ chối toàn bộ công ca.",
    };
  }
  if (ticket.rejectFullPolicyEligible === true) {
    return {
      eligible: true,
      isPolicyEligible: true,
      provenance:
        ticket.rejectFullPolicyProvenance ?? "DEMO_DEFAULT_ELIGIBLE_PENDING_POLICY_MATRIX",
      ineligibleReason: null,
    };
  }
  return {
    eligible: true,
    isPolicyEligible: true,
    provenance: "DEMO_DEFAULT_ELIGIBLE_PENDING_POLICY_MATRIX",
    ineligibleReason: null,
  };
}

/**
 * Contextual REASON_ONLY helper text (R1.1.1.3.1 Section 3 & R1.1.1.11.5 F02).
 * - Eligible Normal Travel-only (SC-16 / SC-23): Travel-specific authorization guidance.
 * - Complete Raw Actual directions (e.g. SC-01 Late In): concise explanation without Missing Direction wording.
 * - Missing In/Out/Both cases: preserves Evidence Gate Missing Direction explanation.
 */
export function formatReasonOnlyHelperNotice(ticket: {
  requestGroup?: TicketRequestGroup;
  violationType: ManagerViolationType;
  rawAttendanceFacts: {
    rawInStatus: "RECORDED" | "MISSING" | "UNAVAILABLE";
    rawOutStatus: "RECORDED" | "MISSING" | "UNAVAILABLE";
    rawActualInTime?: string | null;
    rawActualOutTime?: string | null;
  };
  adhoc?: { embeddedMissingOut?: unknown | null } | null;
  travel?: TravelTicketContext | null;
}): string {
  const isTravelOnly = ticket.requestGroup === "TRAVEL" || Boolean(ticket.travel);
  if (
    isTravelOnly &&
    (!ticket.travel || ticket.travel.claimedIncidentExceptionMinutes === 0)
  ) {
    return "Thời gian di chuyển được xét duyệt theo số phút nhân viên đề nghị và thời gian di chuyển hợp lệ. Quyết định này không thay đổi giờ chấm công tại hai chi nhánh.";
  }
  if (hasCompleteRawActualDirections(ticket)) {
    return "Chỉ giải trình: Duyệt giải trình không tự động điều chỉnh giờ công hoặc miễn xử lý vi phạm.";
  }
  return "Hình thức Chỉ giải trình: Duyệt giải trình không tự động tạo điều chỉnh cộng công ngoại lệ hay hợp thức hóa chiều chấm công bị thiếu.";
}

/**
 * Resolves attachments strictly associated with a specific TicketItem via
 * explicit sourceTicketItemId or item.attachmentIds (never guesses ownership
 * or leaks an attachment onto another TicketItem).
 */
export function getAttachmentsForTicketItem(
  item: { itemId: string; attachmentIds?: string[] },
  allAttachments: Array<{
    localId: string;
    fileName: string;
    category: EvidenceFileCategory;
    sourceTicketItemId?: string | null;
  }>
): Array<{
  localId: string;
  fileName: string;
  category: EvidenceFileCategory;
  sourceTicketItemId?: string | null;
}> {
  return allAttachments.filter(
    (att) =>
      att.sourceTicketItemId === item.itemId ||
      (Array.isArray(item.attachmentIds) && item.attachmentIds.includes(att.localId))
  );
}

/**
 * Formats compact customer-facing item-level evidence / mode label (R1.1.1.4 F01).
 * Examples:
 * - EVIDENCE_EXCEPTION + 1 IMAGE -> "Có bằng chứng · 1 ảnh"
 * - REASON_ONLY -> "Chỉ giải trình"
 */
export function formatItemSubmissionModeLabel(
  item: {
    itemId: string;
    submissionMode?: SubmissionMode | "NO_SUBMISSION";
    attachmentIds?: string[];
  },
  allAttachments: Array<{
    localId: string;
    fileName: string;
    category: EvidenceFileCategory;
    sourceTicketItemId?: string | null;
  }>
): string | null {
  if (!item.submissionMode) return null;
  if (item.submissionMode === "NO_SUBMISSION") {
    return "Chưa nộp giải trình";
  }
  if (item.submissionMode === "REASON_ONLY") {
    return "Chỉ giải trình";
  }

  const linked = getAttachmentsForTicketItem(item, allAttachments);
  if (linked.length === 0) {
    return "Có bằng chứng (chưa xác định tệp liên kết)";
  }
  const allImages = linked.every((a) => a.category === "IMAGE");
  const allDocs = linked.every((a) => a.category === "DOCUMENT");
  const allVideos = linked.every((a) => a.category === "VIDEO");
  const unit = allImages ? "ảnh" : allDocs ? "tài liệu" : allVideos ? "video" : "tệp";
  return `Có bằng chứng · ${linked.length} ${unit}`;
}

/**
 * Compact item scope title without timestamp parentheticals (e.g., "Đi trễ 14 phút").
 */
export function formatCompactItemScopeTitle(rawTitle: string): string {
  return formatTicketItemTitle(rawTitle)
    .replace(/\s*\([^)]*→[^)]*\)\s*/g, "")
    .trim();
}

/**
 * Pure cross-midnight Late Out & Eligible OT calculator (R1.1.1.5 F01 & F05).
 *
 * Rules:
 * - LateOutMinutes = MAX(0, floor((ActualCheckOutInstant - ScheduledEndInstant) / 60_000)).
 *   Uses full timezone-aware ISO timestamps across calendar dates (never negative same-day
 *   arithmetic, never truncates at midnight, never includes early check-in).
 * - EligibleOTMinutes = lateOutThresholdMinutes === null ? null : MAX(0, LateOutMinutes - lateOutThresholdMinutes).
 */
export function calculateCrossMidnightLateOutOt(params: {
  scheduledEndIso: string;
  rawActualOutIso: string;
  lateOutThresholdMinutes: number | null;
}): {
  lateOutMinutes: number;
  lateOutThresholdMinutes: number | null;
  eligibleOtMinutes: number | null;
} {
  const scheduledEndMs = Date.parse(params.scheduledEndIso);
  const actualOutMs = Date.parse(params.rawActualOutIso);
  if (Number.isNaN(scheduledEndMs) || Number.isNaN(actualOutMs)) {
    return {
      lateOutMinutes: 0,
      lateOutThresholdMinutes: params.lateOutThresholdMinutes,
      eligibleOtMinutes: params.lateOutThresholdMinutes === null ? null : 0,
    };
  }
  const diffMinutes = Math.max(0, Math.round((actualOutMs - scheduledEndMs) / 60_000));
  const eligible =
    params.lateOutThresholdMinutes === null
      ? null
      : Math.max(0, diffMinutes - Math.max(0, params.lateOutThresholdMinutes));

  return {
    lateOutMinutes: diffMinutes,
    lateOutThresholdMinutes: params.lateOutThresholdMinutes,
    eligibleOtMinutes: eligible,
  };
}

/**
 * Resolves separated LateOutMinutes, Effective LateOutThreshold, EligibleOTMinutes,
 * RecordedOTMinutes, and date-time displays for a LATE_OUT_OT ticket without
 * conflating raw Late Out duration with Eligible OT.
 */
export function resolveTicketOtMetrics(ticket: {
  attendance: {
    workDate: string;
    scheduledEnd: string;
  };
  rawAttendanceFacts: {
    rawActualOutTime: string | null;
  };
  deviation?: {
    lateOutMinutes?: number | null;
    lateOutThresholdMinutes?: number | null;
    eligibleOtMinutes?: number | null;
    otMinutes?: number | null;
    recordedOtMinutes?: number | null;
    otPolicySource?:
      | "AUTHORITATIVE_BRANCH_POLICY"
      | "FRS_DEFAULT_DEMO_ASSUMPTION"
      | "UNVERIFIED_UNAVAILABLE";
    scheduledEndIso?: string | null;
    rawActualOutIso?: string | null;
  } | null;
}): {
  lateOutMinutes: number | null;
  lateOutThresholdMinutes: number | null;
  eligibleOtMinutes: number | null;
  recordedOtMinutes: number | null;
  otPolicySource:
    | "AUTHORITATIVE_BRANCH_POLICY"
    | "FRS_DEFAULT_DEMO_ASSUMPTION"
    | "UNVERIFIED_UNAVAILABLE";
  scheduledEndDisplay: string;
  rawActualOutDisplay: string;
} {
  const dev = ticket.deviation;
  const shortWorkDate = ticket.attendance.workDate.slice(0, 5); // dd/MM
  const scheduledEndDisplay = `${shortWorkDate} ${ticket.attendance.scheduledEnd}`;
  const rawActualOutDisplay = dev?.rawActualOutIso
    ? `${dev.rawActualOutIso.slice(8, 10)}/${dev.rawActualOutIso.slice(5, 7)} ${dev.rawActualOutIso.slice(11, 16)}`
    : ticket.rawAttendanceFacts.rawActualOutTime || "Chưa ghi nhận";

  if (!dev) {
    return {
      lateOutMinutes: null,
      lateOutThresholdMinutes: null,
      eligibleOtMinutes: null,
      recordedOtMinutes: null,
      otPolicySource: "UNVERIFIED_UNAVAILABLE",
      scheduledEndDisplay,
      rawActualOutDisplay,
    };
  }

  // If full ISO timestamps exist, compute strictly via cross-midnight date-time arithmetic
  if (dev.scheduledEndIso && dev.rawActualOutIso) {
    const threshold =
      typeof dev.lateOutThresholdMinutes === "number" ? dev.lateOutThresholdMinutes : null;
    const calc = calculateCrossMidnightLateOutOt({
      scheduledEndIso: dev.scheduledEndIso,
      rawActualOutIso: dev.rawActualOutIso,
      lateOutThresholdMinutes: threshold,
    });
    return {
      lateOutMinutes: calc.lateOutMinutes,
      lateOutThresholdMinutes: calc.lateOutThresholdMinutes,
      eligibleOtMinutes: calc.eligibleOtMinutes,
      recordedOtMinutes: dev.recordedOtMinutes ?? null,
      otPolicySource:
        dev.otPolicySource ??
        (threshold === null ? "UNVERIFIED_UNAVAILABLE" : "FRS_DEFAULT_DEMO_ASSUMPTION"),
      scheduledEndDisplay,
      rawActualOutDisplay,
    };
  }

  // Fallback for legacy/historical OT fixtures without explicit ISO timestamps
  const lateOut = dev.lateOutMinutes ?? dev.otMinutes ?? null;
  const threshold =
    typeof dev.lateOutThresholdMinutes === "number" ? dev.lateOutThresholdMinutes : null;
  const eligible =
    typeof dev.eligibleOtMinutes === "number"
      ? dev.eligibleOtMinutes
      : dev.eligibleOtMinutes === null
      ? null
      : threshold !== null && lateOut !== null
      ? Math.max(0, lateOut - threshold)
      : typeof dev.recordedOtMinutes === "number"
      ? null
      : dev.otMinutes ?? null;

  return {
    lateOutMinutes: lateOut,
    lateOutThresholdMinutes: threshold,
    eligibleOtMinutes: eligible,
    recordedOtMinutes: dev.recordedOtMinutes ?? null,
    otPolicySource: dev.otPolicySource ?? "UNVERIFIED_UNAVAILABLE",
    scheduledEndDisplay,
    rawActualOutDisplay,
  };
}

/**
 * Resolves Evidence Gate eligibility for Missing Check-In / Missing Check-Out regularization
 * (R1.1.1.6 F02 & R1.1.1.7 F02).
 * Strictly distinguishes attachment presence (ATTACHMENT_PRESENT / EVIDENCE_VALIDATION_PENDING)
 * from verified/eligible regularization authorization (EVIDENCE_ELIGIBLE).
 */
export function resolveEvidenceGateStatus(ticket: {
  violationType?: ManagerViolationType;
  exceptionClaim: {
    submissionMode: SubmissionMode | "NO_SUBMISSION";
    attachments: Array<{ uploadState?: AttachmentUploadState }>;
    evidenceAvailability: "AVAILABLE" | "UNAVAILABLE" | "INVALID" | "NONE";
    isEvidenceRegularizationEligible: boolean;
    evidenceGateStatus?: EvidenceGateStatus;
    regularizationIneligibleReason?: string | null;
  };
}): {
  status: EvidenceGateStatus;
  label: string;
  isRegularizationEligible: boolean;
  reason: string | null;
} {
  const claim = ticket.exceptionClaim;
  const isSecurityTicket =
    ticket.violationType === "SECURITY_GPS" ||
    ticket.violationType === "SECURITY_WIFI" ||
    ticket.violationType === "SECURITY_DEVICE";
  const isMissingBoth = ticket.violationType === "MISSING_BOTH";
  const isMissingOut =
    ticket.violationType === "MISSING_CHECK_OUT" ||
    ticket.violationType === "MISSING_CHECK_OUT_SYSTEM_CLOSED";
  const punchPhrase = isSecurityTicket
    ? "lần chấm công bị chặn bảo mật"
    : isMissingBoth
    ? "giờ chấm vào & ra"
    : isMissingOut
    ? "giờ chấm ra"
    : "giờ chấm vào";
  const violationPhrase = isSecurityTicket
    ? "Bảo mật chấm công"
    : isMissingBoth
    ? "Thiếu cả vào & ra"
    : isMissingOut
    ? "Thiếu chấm ra"
    : "Thiếu chấm vào";

  if (claim.submissionMode === "NO_SUBMISSION") {
    return {
      status: "NOT_APPLICABLE",
      label: "Chưa nộp giải trình",
      isRegularizationEligible: false,
      reason: `Nhân viên chưa nộp giải trình hoặc bằng chứng ngoại lệ cho Ticket ${violationPhrase}.`,
    };
  }

  if (claim.submissionMode === "REASON_ONLY") {
    return {
      status: "NOT_APPLICABLE",
      label: "Chỉ giải trình — Không đủ điều kiện hợp thức hóa",
      isRegularizationEligible: false,
      reason: `Chỉ gửi giải trình (không có ngoại lệ kèm bằng chứng) nên không thể hợp thức hóa ${punchPhrase}.`,
    };
  }

  const hasUploadFailed = claim.attachments.some((a) => a.uploadState === "UPLOAD_FAILED");
  if (
    claim.evidenceAvailability === "INVALID" ||
    claim.evidenceAvailability === "UNAVAILABLE" ||
    claim.evidenceGateStatus === "EVIDENCE_REJECTED_OR_INVALID" ||
    hasUploadFailed
  ) {
    return {
      status: "EVIDENCE_REJECTED_OR_INVALID",
      label: "Bằng chứng không hợp lệ / không khả dụng",
      isRegularizationEligible: false,
      reason:
        claim.regularizationIneligibleReason ||
        `Bằng chứng đính kèm không hợp lệ hoặc không khả dụng. Không thể duyệt hợp thức hóa ${punchPhrase}.`,
    };
  }

  if (claim.attachments.length === 0) {
    return {
      status: "EVIDENCE_REJECTED_OR_INVALID",
      label: "Chưa có tệp bằng chứng đính kèm",
      isRegularizationEligible: false,
      reason:
        claim.regularizationIneligibleReason ||
        `Không có bằng chứng đính kèm hợp lệ cho ngoại lệ ${violationPhrase}.`,
    };
  }

  if (claim.evidenceGateStatus === "EVIDENCE_VALIDATION_PENDING") {
    return {
      status: "EVIDENCE_VALIDATION_PENDING",
      label: "Có tệp đính kèm · Chờ xác thực tính hợp lệ",
      isRegularizationEligible: false,
      reason:
        claim.regularizationIneligibleReason ||
        "Bằng chứng đang chờ xác thực tính hợp lệ. Tệp đính kèm chưa đồng nghĩa bằng chứng đã đủ điều kiện hợp thức hóa.",
    };
  }

  if (claim.evidenceGateStatus === "ATTACHMENT_PRESENT" || !claim.isEvidenceRegularizationEligible) {
    return {
      status: "ATTACHMENT_PRESENT",
      label: "Có tệp đính kèm (Chưa đủ điều kiện hợp thức hóa)",
      isRegularizationEligible: false,
      reason:
        claim.regularizationIneligibleReason ||
        `Tệp đính kèm hiện có mới xác nhận tồn tại tệp, chưa đủ điều kiện duyệt hợp thức hóa ${punchPhrase}.`,
    };
  }

  return {
    status: "EVIDENCE_ELIGIBLE",
    label: "Đủ điều kiện xem xét hợp thức hóa",
    isRegularizationEligible: true,
    reason: null,
  };
}

export type MissingPunchDirection = "MISSING_IN" | "MISSING_OUT";

export interface ParsedApprovedDateTime {
  normalizedIso: string;
  displayDateTime: string;
  displayTimeOnly: string;
  epochMs: number;
}

/**
 * Shared pure parser for Manager-entered Approved Date+Time ISO strings.
 * Validates strict calendar existence and explicit timezone (+07:00 default).
 */
export function parseApprovedDateTime(params: {
  approvedDateTimeIso?: string | null;
  fieldLabel: string;
  lowerField: string;
}):
  | ({ ok: true } & ParsedApprovedDateTime)
  | { ok: false; message: string } {
  const rawInput = (params.approvedDateTimeIso || "").trim();
  if (!rawInput) {
    return {
      ok: false,
      message: `Vui lòng chọn đầy đủ ngày và giờ cho ${params.fieldLabel} trước khi tiếp tục.`,
    };
  }

  const isoMatch = rawInput.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})?$/
  );
  if (!isoMatch) {
    return {
      ok: false,
      message: `${params.fieldLabel} phải đầy đủ ngày và giờ hợp lệ (YYYY-MM-DD HH:mm).`,
    };
  }

  const [, yStr, mStr, dStr, hhStr, mmStr, ssStr, offsetStr] = isoMatch;
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const hour = Number(hhStr);
  const minute = Number(mmStr);
  const second = ssStr ? Number(ssStr) : 0;

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return {
      ok: false,
      message: `Ngày hoặc giờ ${params.lowerField} không hợp lệ.`,
    };
  }

  const checkUtc = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    checkUtc.getUTCFullYear() !== year ||
    checkUtc.getUTCMonth() + 1 !== month ||
    checkUtc.getUTCDate() !== day
  ) {
    return {
      ok: false,
      message: `Ngày ${params.lowerField} không tồn tại trên lịch.`,
    };
  }

  const tzOffset = offsetStr || "+07:00";
  const normalizedIso = `${yStr}-${mStr}-${dStr}T${hhStr}:${mmStr}:${ssStr || "00"}${tzOffset}`;
  const epochMs = Date.parse(normalizedIso);
  if (Number.isNaN(epochMs)) {
    return {
      ok: false,
      message: `Không thể phân tích mốc thời gian ${params.fieldLabel}.`,
    };
  }

  return {
    ok: true,
    normalizedIso,
    displayDateTime: `${dStr}/${mStr}/${yStr} ${hhStr}:${mmStr}`,
    displayTimeOnly: `${hhStr}:${mmStr}`,
    epochMs,
  };
}

/**
 * Shared pure date-time validator for Missing Check-In (Approved In) &
 * Missing Check-Out (Approved Out) regularization (R1.1.1.6 F01 & R1.1.1.7 F03).
 *
 * Rules:
 * - Requires complete valid date + time (never defaults to schedule, camera timestamp, Ticket Created, or device clock).
 * - Handles timezone explicitly (+07:00 Asia/Ho_Chi_Minh) and supports cross-midnight shifts.
 * - MISSING_IN: Approved In must be strictly earlier (<) than valid Raw Actual Out.
 * - MISSING_OUT: Approved Out must be strictly later (>) than valid Raw Actual In.
 * - Does NOT invent arbitrary fixed maximum shift duration or automatic OT awards.
 */
export function validateMissingPunchApprovedTime(params: {
  direction: MissingPunchDirection;
  approvedDateTimeIso?: string | null;
  workDateIso: string;
  counterpartRawIso?: string | null;
  counterpartRawTime?: string | null;
}):
  | {
      ok: true;
      normalizedIso: string;
      displayDateTime: string;
      displayTimeOnly: string;
    }
  | {
      ok: false;
      message: string;
    } {
  const isMissingOut = params.direction === "MISSING_OUT";
  const fieldLabel = isMissingOut ? "Giờ chấm ra được duyệt" : "Giờ chấm vào được duyệt";
  const lowerField = isMissingOut ? "chấm ra được duyệt" : "chấm vào được duyệt";

  const parsed = parseApprovedDateTime({
    approvedDateTimeIso: params.approvedDateTimeIso,
    fieldLabel,
    lowerField,
  });
  if (parsed.ok === false) {
    return parsed;
  }

  const { normalizedIso, displayDateTime, displayTimeOnly, epochMs: proposedMs } = parsed;

  let counterpartIso = params.counterpartRawIso || null;
  if (!counterpartIso && params.counterpartRawTime) {
    const timeMatch = params.counterpartRawTime.match(/^(\d{2}):(\d{2})/);
    if (timeMatch) {
      counterpartIso = `${params.workDateIso}T${timeMatch[1]}:${timeMatch[2]}:00+07:00`;
    }
  }

  if (!counterpartIso) {
    return {
      ok: false,
      message: isMissingOut
        ? `Chưa có giờ chấm vào thực tế hợp lệ để đối chiếu ${fieldLabel}.`
        : `Chưa có giờ chấm ra thực tế hợp lệ để đối chiếu ${fieldLabel}.`,
    };
  }

  const counterpartMs = Date.parse(counterpartIso);
  if (Number.isNaN(counterpartMs)) {
    return {
      ok: false,
      message: isMissingOut
        ? "Mốc giờ chấm vào thực tế không hợp lệ để đối chiếu."
        : "Mốc giờ chấm ra thực tế không hợp lệ để đối chiếu.",
    };
  }

  const counterpartLabel = params.counterpartRawTime || counterpartIso.slice(11, 16);
  if (isMissingOut) {
    if (proposedMs <= counterpartMs) {
      return {
        ok: false,
        message: `Giờ chấm ra được duyệt phải muộn hơn giờ chấm vào thực tế (${counterpartLabel}).`,
      };
    }
  } else if (proposedMs >= counterpartMs) {
    return {
      ok: false,
      message: `Giờ chấm vào được duyệt phải sớm hơn giờ chấm ra thực tế (${counterpartLabel}).`,
    };
  }

  return {
    ok: true,
    normalizedIso,
    displayDateTime,
    displayTimeOnly,
  };
}

/**
 * Dual-direction date-time validator for Missing Both (SC-09 / R1.1.1.10 F02).
 *
 * Rules:
 * - Both Approved In and Approved Out must carry valid calendar dates and HH:mm times.
 * - Approved Out must be strictly later (>) than Approved In (supports cross-midnight).
 * - Never auto-fills from shift schedule or invents maximum shift duration / automatic OT.
 */
export function validateMissingBothApprovedTimes(params: {
  approvedInDateTimeIso?: string | null;
  approvedOutDateTimeIso?: string | null;
  workDateIso: string;
}):
  | {
      ok: true;
      approvedIn: {
        normalizedIso: string;
        displayDateTime: string;
        displayTimeOnly: string;
      };
      approvedOut: {
        normalizedIso: string;
        displayDateTime: string;
        displayTimeOnly: string;
      };
    }
  | {
      ok: false;
      invalidTarget: "IN" | "OUT" | "BOTH";
      message: string;
    } {
  const inParsed = parseApprovedDateTime({
    approvedDateTimeIso: params.approvedInDateTimeIso,
    fieldLabel: "Giờ chấm vào được duyệt",
    lowerField: "chấm vào được duyệt",
  });
  if (inParsed.ok === false) {
    return {
      ok: false,
      invalidTarget: "IN",
      message: inParsed.message,
    };
  }

  const outParsed = parseApprovedDateTime({
    approvedDateTimeIso: params.approvedOutDateTimeIso,
    fieldLabel: "Giờ chấm ra được duyệt",
    lowerField: "chấm ra được duyệt",
  });
  if (outParsed.ok === false) {
    return {
      ok: false,
      invalidTarget: "OUT",
      message: outParsed.message,
    };
  }

  if (outParsed.epochMs <= inParsed.epochMs) {
    return {
      ok: false,
      invalidTarget: "BOTH",
      message: `Giờ chấm ra được duyệt (${outParsed.displayDateTime}) phải muộn hơn Giờ chấm vào được duyệt (${inParsed.displayDateTime}).`,
    };
  }

  return {
    ok: true,
    approvedIn: {
      normalizedIso: inParsed.normalizedIso,
      displayDateTime: inParsed.displayDateTime,
      displayTimeOnly: inParsed.displayTimeOnly,
    },
    approvedOut: {
      normalizedIso: outParsed.normalizedIso,
      displayDateTime: outParsed.displayDateTime,
      displayTimeOnly: outParsed.displayTimeOnly,
    },
  };
}

/**
 * Pure date-time validator for Security Ticket Approved Check-In / Check-Out resolution
 * (R1.1.1.11 F01 / ATT-SEC-09).
 *
 * Rules:
 * - Validates ONLY the targeted Security Ticket attendanceAction (CHECK_IN or CHECK_OUT).
 * - Never requires or creates the opposite direction (a CHECK_IN Security Ticket NEVER
 *   requires Approved Out even when Raw Out is currently NULL).
 * - If the opposite direction ALREADY has a recorded valid Raw Actual timestamp, enforces
 *   chronological consistency (Approved In < Raw Actual Out; Approved Out > Raw Actual In).
 * - Never defaults to Ticket.createdAt, scheduledStart, current clock, or attachment filename.
 */
export function validateSecurityApprovedTime(params: {
  attendanceAction: "CHECK_IN" | "CHECK_OUT";
  approvedDateTimeIso?: string | null;
  workDateIso: string;
  counterpartRawIso?: string | null;
  counterpartRawTime?: string | null;
}):
  | {
      ok: true;
      normalizedIso: string;
      displayDateTime: string;
      displayTimeOnly: string;
    }
  | {
      ok: false;
      message: string;
    } {
  const isCheckOut = params.attendanceAction === "CHECK_OUT";
  const fieldLabel = isCheckOut ? "Giờ chấm ra được duyệt" : "Giờ chấm vào được duyệt";
  const lowerField = isCheckOut ? "chấm ra được duyệt" : "chấm vào được duyệt";

  const parsed = parseApprovedDateTime({
    approvedDateTimeIso: params.approvedDateTimeIso,
    fieldLabel,
    lowerField,
  });
  if (parsed.ok === false) {
    return parsed;
  }

  let counterpartIso = params.counterpartRawIso || null;
  if (!counterpartIso && params.counterpartRawTime) {
    const timeMatch = params.counterpartRawTime.match(/^(\d{2}):(\d{2})/);
    if (timeMatch) {
      counterpartIso = `${params.workDateIso}T${timeMatch[1]}:${timeMatch[2]}:00+07:00`;
    }
  }

  if (counterpartIso) {
    const counterpartMs = Date.parse(counterpartIso);
    if (!Number.isNaN(counterpartMs)) {
      const counterpartLabel = params.counterpartRawTime || counterpartIso.slice(11, 16);
      if (isCheckOut && parsed.epochMs <= counterpartMs) {
        return {
          ok: false,
          message: `Giờ chấm ra được duyệt phải muộn hơn giờ chấm vào thực tế (${counterpartLabel}).`,
        };
      }
      if (!isCheckOut && parsed.epochMs >= counterpartMs) {
        return {
          ok: false,
          message: `Giờ chấm vào được duyệt phải sớm hơn giờ chấm ra thực tế (${counterpartLabel}).`,
        };
      }
    }
  }

  return {
    ok: true,
    normalizedIso: parsed.normalizedIso,
    displayDateTime: parsed.displayDateTime,
    displayTimeOnly: parsed.displayTimeOnly,
  };
}

/**
 * Backward-compatible Missing Check-In validator wrapper delegating to shared
 * validateMissingPunchApprovedTime (R1.1.1.6 F01).
 */
export function validateMissingCheckInApprovedTime(params: {
  approvedInDateTimeIso?: string | null;
  workDateIso: string;
  rawActualOutIso?: string | null;
  rawActualOutTime?: string | null;
}):
  | {
      ok: true;
      normalizedIso: string;
      displayDateTime: string;
      displayTimeOnly: string;
    }
  | {
      ok: false;
      message: string;
    } {
  return validateMissingPunchApprovedTime({
    direction: "MISSING_IN",
    approvedDateTimeIso: params.approvedInDateTimeIso,
    workDateIso: params.workDateIso,
    counterpartRawIso: params.rawActualOutIso,
    counterpartRawTime: params.rawActualOutTime,
  });
}

export type SecurityShiftTemporalState = "ACTIVE" | "ENDED" | "UNKNOWN";

export type SecurityNextActionCaseCode =
  | "CASE_A_ACTIVE_CHECKIN_APPROVED_CHECKOUT_ELIGIBLE"
  | "CASE_B_ENDED_CHECKIN_APPROVED_MISSING_OUT"
  | "CASE_C_CHECKIN_APPROVED_VALID_OUT_EXISTS"
  | "CASE_D_ENDED_REJECT_DEVIATION"
  | "CASE_E_ACTIVE_REJECT_DEVIATION_ELIGIBLE"
  | "CASE_E_ACTIVE_REJECT_DEVIATION_NEUTRAL"
  | "CASE_F_REJECT_FULL_NON_PAYABLE"
  | "CASE_G_UNKNOWN_STATE_NEUTRAL"
  | "CHECK_OUT_SECURITY_GUIDANCE"
  | "PENDING_SECURITY_GUIDANCE";

export interface ResolveSecurityNextActionInput {
  ticket: {
    status: ManagerTicketStatus;
    attendance?: Partial<ManagerAttendanceTicket["attendance"]> | null;
    rawAttendanceFacts?: Partial<ManagerAttendanceTicket["rawAttendanceFacts"]> | null;
    security?: ManagerAttendanceTicket["security"] | null;
    currentDecision?: ManagerAttendanceTicket["currentDecision"] | null;
    deviation?: { scheduledEndIso?: string | null } | null;
  };
  decisionCode?: "PENDING" | "APPROVE" | "REJECT_DEVIATION_ONLY" | "REJECT_FULL_TICKET";
  /** Full ISO timestamp for effective evaluation time (defaults to current runtime instant when omitted; explicit null yields UNKNOWN) */
  evaluationTimeIso?: string | null;
  /** Optional proposed Approved In/Out ISO during confirmation preview before commit */
  proposedApprovedInIso?: string | null;
  proposedApprovedOutIso?: string | null;
  /** Explicit guard signals for active-shift normal action applicability (never assumed true for REJECT_DEVIATION_ONLY Case E) */
  securityRequirementsSatisfied?: boolean | null;
  effectiveTimeWindowPermitsAction?: boolean | null;
  policyAllowsNormalAction?: boolean | null;
  isNonPayable?: boolean;
}

export type SecurityPayableUiState = "CONFIRMED" | "PENDING" | "UNKNOWN" | "NON_PAYABLE";

export interface SecurityNextActionResolution {
  caseCode: SecurityNextActionCaseCode;
  shiftState: SecurityShiftTemporalState;
  scheduledStartIso: string | null;
  scheduledEndIso: string | null;
  headingLabel: "Kết quả xử lý" | "Bước tiếp theo";
  payableState?: SecurityPayableUiState;
  guidance: string;
}

const NEUTRAL_VERIFICATION_GUIDANCE =
  "Cần xác minh trạng thái ca làm việc và dữ liệu chấm công trước khi xác định hướng xử lý tiếp theo.";

const NON_PAYABLE_SECURITY_GUIDANCE =
  "Ca làm việc liên kết đã được chốt Không tính công ca (0 giờ · NON_PAYABLE). Dữ liệu chấm công thực tế và bản ghi sự cố bảo mật vẫn được bảo toàn.";

function addCalendarDaysToIsoDate(isoDate: string, days: number): string | null {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days, 12, 0, 0));
  if (Number.isNaN(dt.getTime())) return null;
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Resolves full timezone-aware (+07:00) shift start & end ISO timestamps,
 * handling cross-midnight shifts without ever comparing bare HH:mm strings (R1.1.1.11.1 Case H).
 */
export function resolveSecurityShiftWindowIso(params: {
  workDateIso?: string | null;
  scheduledStart?: string | null;
  scheduledEnd?: string | null;
  scheduledStartIso?: string | null;
  scheduledEndIso?: string | null;
}): {
  scheduledStartIso: string | null;
  scheduledEndIso: string | null;
  startMs: number | null;
  endMs: number | null;
} {
  let startIso = params.scheduledStartIso?.trim() || null;
  let endIso = params.scheduledEndIso?.trim() || null;

  const workDate = params.workDateIso?.trim() || null;
  const startHm = params.scheduledStart?.trim().match(/^(\d{2}):(\d{2})$/);
  const endHm = params.scheduledEnd?.trim().match(/^(\d{2}):(\d{2})$/);

  if (!startIso && workDate && /^\d{4}-\d{2}-\d{2}$/.test(workDate) && startHm) {
    startIso = `${workDate}T${startHm[1]}:${startHm[2]}:00+07:00`;
  }

  if (!endIso && workDate && /^\d{4}-\d{2}-\d{2}$/.test(workDate) && endHm) {
    const startMins = startHm ? Number(startHm[1]) * 60 + Number(startHm[2]) : null;
    const endMins = Number(endHm[1]) * 60 + Number(endHm[2]);
    let endDate = workDate;
    if (startMins !== null && endMins <= startMins) {
      const nextDay = addCalendarDaysToIsoDate(workDate, 1);
      if (nextDay) endDate = nextDay;
    }
    endIso = `${endDate}T${endHm[1]}:${endHm[2]}:00+07:00`;
  }

  const startMs = startIso ? Date.parse(startIso) : Number.NaN;
  const endMs = endIso ? Date.parse(endIso) : Number.NaN;

  return {
    scheduledStartIso: Number.isNaN(startMs) ? null : startIso,
    scheduledEndIso: Number.isNaN(endMs) ? null : endIso,
    startMs: Number.isNaN(startMs) ? null : startMs,
    endMs: Number.isNaN(endMs) ? null : endMs,
  };
}

/**
 * Shared State-Aware Next Action resolver for Security Tickets (R1.1.1.11.1 — SC-10 F05 & SC11-F01).
 *
 * Evaluates full ISO timestamps (supporting cross-midnight shifts), authoritative lifecycle state,
 * latest Raw Actual & Approved In/Out presence, decision code, NON_PAYABLE disposition, and
 * explicit active-shift eligibility guards. Never fabricates lifecycle or assumes future eligibility.
 * Preserves CHECK_OUT-specific Security semantics separately from CHECK_IN logic.
 */
export function resolveSecurityNextActionGuidance(
  input: ResolveSecurityNextActionInput
): SecurityNextActionResolution {
  const { ticket } = input;
  const sec = ticket.security;
  const att = ticket.attendance;
  const raw = ticket.rawAttendanceFacts;

  const effectiveDecision: "PENDING" | "APPROVE" | "REJECT_DEVIATION_ONLY" | "REJECT_FULL_TICKET" =
    input.decisionCode ??
    (ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET"
      ? "REJECT_FULL_TICKET"
      : ticket.currentDecision?.decisionCode === "REJECT_DEVIATION_ONLY"
      ? "REJECT_DEVIATION_ONLY"
      : ticket.currentDecision?.decisionCode === "APPROVE" || ticket.status === "APPROVED"
      ? "APPROVE"
      : "PENDING");

  const window = resolveSecurityShiftWindowIso({
    workDateIso: att?.workDateIso,
    scheduledStart: att?.scheduledStart,
    scheduledEnd: att?.scheduledEnd,
    scheduledStartIso: att?.scheduledStartIso,
    scheduledEndIso: att?.scheduledEndIso ?? ticket.deviation?.scheduledEndIso,
  });

  // Determine shift temporal state strictly from authoritative lifecycle or full ISO comparison
  let shiftState: SecurityShiftTemporalState = "UNKNOWN";
  if (att?.shiftLifecycleState === "UNVERIFIED") {
    shiftState = "UNKNOWN";
  } else if (att?.shiftLifecycleState === "ACTIVE_SHIFT") {
    shiftState = "ACTIVE";
  } else if (att?.shiftLifecycleState === "POST_SHIFT_ACTIONABLE") {
    shiftState = "ENDED";
  } else {
    const evalIso =
      input.evaluationTimeIso === undefined
        ? new Date().toISOString()
        : input.evaluationTimeIso;
    const evalMs = evalIso ? Date.parse(evalIso) : Number.NaN;
    if (
      !Number.isNaN(evalMs) &&
      window.startMs !== null &&
      window.endMs !== null &&
      window.endMs > window.startMs
    ) {
      if (evalMs > window.endMs) {
        shiftState = "ENDED";
      } else if (evalMs >= window.startMs && evalMs <= window.endMs) {
        shiftState = "ACTIVE";
      } else {
        shiftState = "UNKNOWN";
      }
    }
  }

  // Case F / Case D (SC-13): REJECT_FULL_TICKET / NON_PAYABLE disposition (applies to both CHECK_IN & CHECK_OUT)
  if (
    effectiveDecision === "REJECT_FULL_TICKET" ||
    input.isNonPayable === true ||
    ticket.currentDecision?.shiftPayableOverrideZero === true
  ) {
    return {
      caseCode: "CASE_F_REJECT_FULL_NON_PAYABLE",
      shiftState,
      scheduledStartIso: window.scheduledStartIso,
      scheduledEndIso: window.scheduledEndIso,
      headingLabel: "Kết quả xử lý",
      payableState: "NON_PAYABLE",
      guidance: NON_PAYABLE_SECURITY_GUIDANCE,
    };
  }

  // Missing core attendance/security facts -> Case G neutral verification-required guidance
  const hasKnownAttendanceFacts =
    Boolean(sec) &&
    Boolean(att) &&
    Boolean(raw) &&
    Boolean(raw?.rawInStatus) &&
    Boolean(raw?.rawOutStatus);
  if (!hasKnownAttendanceFacts || !sec || !att || !raw) {
    return {
      caseCode: "CASE_G_UNKNOWN_STATE_NEUTRAL",
      shiftState: "UNKNOWN",
      scheduledStartIso: window.scheduledStartIso,
      scheduledEndIso: window.scheduledEndIso,
      headingLabel: "Bước tiếp theo",
      payableState: "UNKNOWN",
      guidance: NEUTRAL_VERIFICATION_GUIDANCE,
    };
  }

  const hasValidRawIn = raw.rawInStatus === "RECORDED" && Boolean(raw.rawActualInTime);
  const hasValidRawOut = raw.rawOutStatus === "RECORDED" && Boolean(raw.rawActualOutTime);
  const hasApprovedIn = Boolean(
    input.proposedApprovedInIso || att.approvedInTime || att.approvedInIso
  );
  const hasApprovedOut = Boolean(
    input.proposedApprovedOutIso || att.approvedOutTime || att.approvedOutIso
  );
  const hasEffectiveIn = hasValidRawIn || hasApprovedIn;
  const hasEffectiveOut = hasValidRawOut || hasApprovedOut;
  const isPayableConfirmed = isAuthoritativePayableConfirmed(att, ticket);
  const hasNonNullUnconfirmedPayable =
    !isPayableConfirmed &&
    typeof att.currentPayableMinutes === "number" &&
    Number.isFinite(att.currentPayableMinutes);
  const isExplicitUnknownPayable =
    att.payableResolutionState === "UNKNOWN" || att.payableProvenance === "UNKNOWN";

  // Separate CHECK_OUT branch (QA-SEC-STATE-17 & SC13-F01: never apply CHECK_IN-specific logic to CHECK_OUT)
  if (sec.attendanceAction === "CHECK_OUT") {
    if (effectiveDecision === "APPROVE") {
      // CASE A — PAYABLE CONFIRMED (only when authoritative model establishes confirmed payable calculation)
      if (isPayableConfirmed) {
        const confirmedDuration = formatHoursMinutesVietnamese(att.currentPayableMinutes!);
        return {
          caseCode: "CHECK_OUT_SECURITY_GUIDANCE",
          shiftState,
          scheduledStartIso: window.scheduledStartIso,
          scheduledEndIso: window.scheduledEndIso,
          headingLabel: "Kết quả xử lý",
          payableState: "CONFIRMED",
          guidance:
            hasValidRawOut && !hasApprovedOut
              ? `Đã xác nhận dữ liệu Check-Out bảo mật. Hệ thống đã xác nhận giờ công là ${confirmedDuration}.`
              : `Đã hợp thức hóa Check-Out bảo mật. Hệ thống đã xác nhận giờ công là ${confirmedDuration}.`,
        };
      }

      // CASE C — PAYABLE STATE UNKNOWN (including non-null currentPayableMinutes without authoritative confirmation)
      if (
        isExplicitUnknownPayable ||
        hasNonNullUnconfirmedPayable ||
        (ticket.status === "APPROVED" && att.payableResolutionState !== "PENDING_REGULARIZATION")
      ) {
        return {
          caseCode: "CHECK_OUT_SECURITY_GUIDANCE",
          shiftState,
          scheduledStartIso: window.scheduledStartIso,
          scheduledEndIso: window.scheduledEndIso,
          headingLabel: "Kết quả xử lý",
          payableState: "UNKNOWN",
          guidance: "Đã ghi nhận quyết định duyệt. Cần đối soát trạng thái tính công với hệ thống.",
        };
      }

      // CASE B — PAYABLE CALCULATION PENDING (preserves accepted SC-12 behavior)
      if (hasValidRawOut && !hasApprovedOut) {
        return {
          caseCode: "CHECK_OUT_SECURITY_GUIDANCE",
          shiftState,
          scheduledStartIso: window.scheduledStartIso,
          scheduledEndIso: window.scheduledEndIso,
          headingLabel: "Bước tiếp theo",
          payableState: "PENDING",
          guidance:
            "Giờ chấm ra thực tế hợp lệ đã được bảo toàn; chờ hệ thống tính công tổng hợp.",
        };
      }
      return {
        caseCode: "CHECK_OUT_SECURITY_GUIDANCE",
        shiftState,
        scheduledStartIso: window.scheduledStartIso,
        scheduledEndIso: window.scheduledEndIso,
        headingLabel: "Bước tiếp theo",
        payableState: "PENDING",
        guidance: hasEffectiveIn
          ? "Đã có Check-In thực tế và Giờ chấm ra được duyệt; kết quả tính công cuối cùng do hệ thống xác nhận."
          : "Chưa có Check-In thực tế hợp lệ; cần xử lý chiều Check-In riêng theo quy trình hiện hành.",
      };
    }
    if (effectiveDecision === "REJECT_DEVIATION_ONLY") {
      if (hasValidRawOut && raw.rawActualOutTime) {
        return {
          caseCode: "CHECK_OUT_SECURITY_GUIDANCE",
          shiftState,
          scheduledStartIso: window.scheduledStartIso,
          scheduledEndIso: window.scheduledEndIso,
          headingLabel: "Bước tiếp theo",
          guidance: `Dữ liệu chấm công thực tế hợp lệ (${raw.rawActualOutTime}) đã ghi nhận vẫn được bảo toàn.`,
        };
      }
      if (shiftState === "ENDED") {
        return {
          caseCode: "CHECK_OUT_SECURITY_GUIDANCE",
          shiftState,
          scheduledStartIso: window.scheduledStartIso,
          scheduledEndIso: window.scheduledEndIso,
          headingLabel: "Bước tiếp theo",
          guidance:
            "Ca làm việc đã kết thúc. Không ghi nhận giờ chấm ra được duyệt từ Ticket này. Chiều chấm ra còn thiếu cần được xử lý theo quy trình hiện hành.",
        };
      }
      if (
        shiftState === "ACTIVE" &&
        input.securityRequirementsSatisfied === true &&
        input.effectiveTimeWindowPermitsAction === true &&
        input.policyAllowsNormalAction === true
      ) {
        return {
          caseCode: "CHECK_OUT_SECURITY_GUIDANCE",
          shiftState,
          scheduledStartIso: window.scheduledStartIso,
          scheduledEndIso: window.scheduledEndIso,
          headingLabel: "Bước tiếp theo",
          guidance:
            "Không ghi nhận giờ chấm ra được duyệt từ Ticket này. Nhân viên có thể thực hiện Check-Out khi đáp ứng đầy đủ điều kiện bảo mật, khung giờ hiệu lực và quy định hiện hành.",
        };
      }
      return {
        caseCode: "CASE_G_UNKNOWN_STATE_NEUTRAL",
        shiftState,
        scheduledStartIso: window.scheduledStartIso,
        scheduledEndIso: window.scheduledEndIso,
        headingLabel: "Bước tiếp theo",
        guidance: NEUTRAL_VERIFICATION_GUIDANCE,
      };
    }

    // PENDING CHECK_OUT
    return {
      caseCode: "PENDING_SECURITY_GUIDANCE",
      shiftState,
      scheduledStartIso: window.scheduledStartIso,
      scheduledEndIso: window.scheduledEndIso,
      headingLabel: "Bước tiếp theo",
      guidance:
        shiftState === "ENDED"
          ? "Ca làm việc đã kết thúc. Chờ quản lý xét duyệt Ticket bảo mật cho hành động Check-Out bị chặn."
          : shiftState === "ACTIVE"
          ? "Chờ quản lý xét duyệt Ticket bảo mật cho hành động Check-Out."
          : NEUTRAL_VERIFICATION_GUIDANCE,
    };
  }

  // CHECK_IN Security Ticket matrix (Cases A..I + SC13 payable-aware confirmed state)
  if (effectiveDecision === "APPROVE") {
    if (isPayableConfirmed) {
      const confirmedDuration = formatHoursMinutesVietnamese(att.currentPayableMinutes!);
      return {
        caseCode: "CASE_C_CHECKIN_APPROVED_VALID_OUT_EXISTS",
        shiftState,
        scheduledStartIso: window.scheduledStartIso,
        scheduledEndIso: window.scheduledEndIso,
        headingLabel: "Kết quả xử lý",
        payableState: "CONFIRMED",
        guidance: hasApprovedIn
          ? `Đã hợp thức hóa Check-In bảo mật. Hệ thống đã xác nhận giờ công là ${confirmedDuration}.`
          : `Đã xác nhận dữ liệu Check-In bảo mật. Hệ thống đã xác nhận giờ công là ${confirmedDuration}.`,
      };
    }

    if (isExplicitUnknownPayable || hasNonNullUnconfirmedPayable) {
      return {
        caseCode: "CASE_C_CHECKIN_APPROVED_VALID_OUT_EXISTS",
        shiftState,
        scheduledStartIso: window.scheduledStartIso,
        scheduledEndIso: window.scheduledEndIso,
        headingLabel: "Kết quả xử lý",
        payableState: "UNKNOWN",
        guidance: "Đã ghi nhận quyết định duyệt. Cần đối soát trạng thái tính công với hệ thống.",
      };
    }

    // Explicit UNVERIFIED / UNKNOWN lifecycle must yield Case G neutral guidance
    if (shiftState === "UNKNOWN") {
      return {
        caseCode: "CASE_G_UNKNOWN_STATE_NEUTRAL",
        shiftState,
        scheduledStartIso: window.scheduledStartIso,
        scheduledEndIso: window.scheduledEndIso,
        headingLabel: "Bước tiếp theo",
        guidance: NEUTRAL_VERIFICATION_GUIDANCE,
      };
    }

    // Case C: Valid Raw Actual Out OR Approved Out already exists -> preserve & await calculation
    if (hasEffectiveOut) {
      return {
        caseCode: "CASE_C_CHECKIN_APPROVED_VALID_OUT_EXISTS",
        shiftState,
        scheduledStartIso: window.scheduledStartIso,
        scheduledEndIso: window.scheduledEndIso,
        headingLabel: "Bước tiếp theo",
        payableState: "PENDING",
        guidance: hasApprovedIn
          ? "Đã ghi nhận giờ chấm vào được duyệt và có giờ chấm ra hợp lệ. Chờ hệ thống tính công xác nhận."
          : "Đã bảo toàn giờ chấm vào thực tế hợp lệ và có giờ chấm ra hợp lệ. Chờ hệ thống tính công xác nhận.",
      };
    }

    // Case B: Shift ended, Raw Out missing, Approved Out missing
    if (shiftState === "ENDED") {
      return {
        caseCode: "CASE_B_ENDED_CHECKIN_APPROVED_MISSING_OUT",
        shiftState,
        scheduledStartIso: window.scheduledStartIso,
        scheduledEndIso: window.scheduledEndIso,
        headingLabel: "Bước tiếp theo",
        guidance: hasApprovedIn
          ? "Ca làm việc đã kết thúc và đã ghi nhận giờ chấm vào được duyệt. Chưa ghi nhận giờ chấm ra hợp lệ. Cần xử lý chiều chấm ra theo quy trình hiện hành."
          : "Ca làm việc đã kết thúc và đã bảo toàn giờ chấm vào thực tế hợp lệ. Chưa ghi nhận giờ chấm ra hợp lệ. Cần xử lý chiều chấm ra theo quy trình hiện hành.",
      };
    }

    // Case A: Shift active, Raw Out missing, Approved Out missing
    if (
      input.effectiveTimeWindowPermitsAction === false ||
      input.policyAllowsNormalAction === false
    ) {
      return {
        caseCode: "CASE_G_UNKNOWN_STATE_NEUTRAL",
        shiftState,
        scheduledStartIso: window.scheduledStartIso,
        scheduledEndIso: window.scheduledEndIso,
        headingLabel: "Bước tiếp theo",
        guidance: NEUTRAL_VERIFICATION_GUIDANCE,
      };
    }

    return {
      caseCode: "CASE_A_ACTIVE_CHECKIN_APPROVED_CHECKOUT_ELIGIBLE",
      shiftState,
      scheduledStartIso: window.scheduledStartIso,
      scheduledEndIso: window.scheduledEndIso,
      headingLabel: "Bước tiếp theo",
      guidance: hasApprovedIn
        ? "Đã ghi nhận giờ chấm vào được duyệt. Nhân viên thực hiện Check-Out khi đủ điều kiện chấm công theo quy định."
        : "Đã bảo toàn giờ chấm vào thực tế hợp lệ. Nhân viên thực hiện Check-Out khi đủ điều kiện chấm công theo quy định.",
    };
  }

  if (effectiveDecision === "REJECT_DEVIATION_ONLY") {
    if (shiftState === "UNKNOWN") {
      return {
        caseCode: "CASE_G_UNKNOWN_STATE_NEUTRAL",
        shiftState,
        scheduledStartIso: window.scheduledStartIso,
        scheduledEndIso: window.scheduledEndIso,
        headingLabel: "Bước tiếp theo",
        guidance: NEUTRAL_VERIFICATION_GUIDANCE,
      };
    }

    // Case D: Shift ended
    if (shiftState === "ENDED") {
      if (!hasEffectiveIn && !hasEffectiveOut) {
        return {
          caseCode: "CASE_D_ENDED_REJECT_DEVIATION",
          shiftState,
          scheduledStartIso: window.scheduledStartIso,
          scheduledEndIso: window.scheduledEndIso,
          headingLabel: "Bước tiếp theo",
          guidance:
            "Ca làm việc đã kết thúc. Không ghi nhận giờ chấm vào được duyệt từ Ticket này. Các mốc chấm công còn thiếu cần được xử lý theo quy trình hiện hành.",
        };
      }
      if (!hasEffectiveIn && hasEffectiveOut) {
        return {
          caseCode: "CASE_D_ENDED_REJECT_DEVIATION",
          shiftState,
          scheduledStartIso: window.scheduledStartIso,
          scheduledEndIso: window.scheduledEndIso,
          headingLabel: "Bước tiếp theo",
          guidance:
            "Ca làm việc đã kết thúc. Không ghi nhận giờ chấm vào được duyệt từ Ticket này. Giờ chấm ra hợp lệ đã ghi nhận vẫn được bảo toàn; chiều chấm vào còn thiếu cần được xử lý theo quy trình hiện hành.",
        };
      }
      if (hasEffectiveIn && hasEffectiveOut) {
        return {
          caseCode: "CASE_D_ENDED_REJECT_DEVIATION",
          shiftState,
          scheduledStartIso: window.scheduledStartIso,
          scheduledEndIso: window.scheduledEndIso,
          headingLabel: "Bước tiếp theo",
          guidance:
            "Ca làm việc đã kết thúc. Không tạo giờ chấm vào bổ sung từ Ticket này. Giờ chấm vào và giờ chấm ra hợp lệ đã ghi nhận vẫn được bảo toàn.",
        };
      }
      return {
        caseCode: "CASE_D_ENDED_REJECT_DEVIATION",
        shiftState,
        scheduledStartIso: window.scheduledStartIso,
        scheduledEndIso: window.scheduledEndIso,
        headingLabel: "Bước tiếp theo",
        guidance:
          "Ca làm việc đã kết thúc. Không tạo giờ chấm vào bổ sung từ Ticket này. Giờ chấm vào thực tế hợp lệ đã ghi nhận vẫn được bảo toàn; chiều chấm ra còn thiếu cần được xử lý theo quy trình hiện hành.",
      };
    }

    // Case E: Shift still active
    if (hasEffectiveIn) {
      return {
        caseCode: "CASE_E_ACTIVE_REJECT_DEVIATION_NEUTRAL",
        shiftState,
        scheduledStartIso: window.scheduledStartIso,
        scheduledEndIso: window.scheduledEndIso,
        headingLabel: "Bước tiếp theo",
        guidance: hasEffectiveOut
          ? "Không tạo giờ chấm vào bổ sung từ Ticket này. Giờ chấm vào và giờ chấm ra hợp lệ đã ghi nhận vẫn được bảo toàn."
          : "Không tạo giờ chấm vào bổ sung từ Ticket này. Giờ chấm vào thực tế hợp lệ đã ghi nhận vẫn được bảo toàn.",
      };
    }

    if (
      input.securityRequirementsSatisfied === true &&
      input.effectiveTimeWindowPermitsAction === true &&
      input.policyAllowsNormalAction === true
    ) {
      return {
        caseCode: "CASE_E_ACTIVE_REJECT_DEVIATION_ELIGIBLE",
        shiftState,
        scheduledStartIso: window.scheduledStartIso,
        scheduledEndIso: window.scheduledEndIso,
        headingLabel: "Bước tiếp theo",
        guidance:
          "Không ghi nhận giờ chấm vào được duyệt từ Ticket này. Nhân viên có thể thực hiện Check-In bình thường khi đáp ứng đầy đủ điều kiện bảo mật, khung giờ hiệu lực và quy định hiện hành.",
      };
    }

    return {
      caseCode: "CASE_E_ACTIVE_REJECT_DEVIATION_NEUTRAL",
      shiftState,
      scheduledStartIso: window.scheduledStartIso,
      scheduledEndIso: window.scheduledEndIso,
      headingLabel: "Bước tiếp theo",
      guidance:
        "Không ghi nhận giờ chấm vào được duyệt từ Ticket này. Cần xác minh trạng thái ca làm việc, điều kiện bảo mật và khung giờ chấm công trước khi xác định hướng xử lý tiếp theo.",
    };
  }

  // PENDING CHECK_IN
  if (shiftState === "UNKNOWN") {
    return {
      caseCode: "CASE_G_UNKNOWN_STATE_NEUTRAL",
      shiftState,
      scheduledStartIso: window.scheduledStartIso,
      scheduledEndIso: window.scheduledEndIso,
      headingLabel: "Bước tiếp theo",
      guidance: NEUTRAL_VERIFICATION_GUIDANCE,
    };
  }
  return {
    caseCode: "PENDING_SECURITY_GUIDANCE",
    shiftState,
    scheduledStartIso: window.scheduledStartIso,
    scheduledEndIso: window.scheduledEndIso,
    headingLabel: "Bước tiếp theo",
    guidance:
      shiftState === "ENDED"
        ? hasValidRawIn
          ? "Ca làm việc đã kết thúc và đã ghi nhận Check-In thực tế hợp lệ. Chờ quản lý xác nhận Ticket bảo mật."
          : "Ca làm việc đã kết thúc. Chờ quản lý xét duyệt Ticket bảo mật cho hành động Check-In bị chặn."
        : "Chờ quản lý xét duyệt Ticket bảo mật. Chỉ thực hiện chấm công bổ sung khi đáp ứng đầy đủ điều kiện bảo mật và khung giờ hiệu lực.",
  };
}

export interface DecisionSuccessReadback {
  title: string;
  message: string;
  outcome: ManagerTicketStatus;
}

/**
 * Derives notification wording strictly from the committed Ticket status & decisionCode
 * (R1.1.1.9.1 F05, R1.1.1.11.1 State-Aware Next Action consistency).
 * Never displays an approval success message for a rejection.
 */
export function formatDecisionSuccessReadback(
  ticket: Pick<
    ManagerAttendanceTicket,
    "status" | "violationType" | "exceptionClaim" | "currentDecision"
  > & {
    requestGroup?: ManagerAttendanceTicket["requestGroup"];
    security?: ManagerAttendanceTicket["security"];
    adhoc?: ManagerAttendanceTicket["adhoc"];
    travel?: ManagerAttendanceTicket["travel"];
    attendance?: Partial<ManagerAttendanceTicket["attendance"]>;
    rawAttendanceFacts?: Partial<ManagerAttendanceTicket["rawAttendanceFacts"]>;
    items?: ManagerAttendanceTicket["items"];
  },
  isControlledCorrection?: boolean,
  evaluationTimeIso?: string | null
): DecisionSuccessReadback {
  const decision = ticket.currentDecision;
  const statusLabel = formatTicketStatusLabel(ticket.status);
  const decisionLabel = decision?.decisionLabel || statusLabel;

  const resolveCurrentSecurityResolution = (): {
    headingLabel: "Kết quả xử lý" | "Bước tiếp theo";
    guidance: string;
  } | null => {
    if (!ticket.security) return null;
    if (ticket.attendance && ticket.rawAttendanceFacts) {
      const resolved = resolveSecurityNextActionGuidance({
        ticket,
        evaluationTimeIso,
      });
      return {
        headingLabel: resolved.headingLabel,
        guidance: resolved.guidance,
      };
    }
    const fallbackGuidance =
      decision?.nextActionGuidance || ticket.security.nextActionGuidance || null;
    return fallbackGuidance
      ? {
          headingLabel:
            decision?.decisionCode === "REJECT_FULL_TICKET" ||
            decision?.shiftPayableOverrideZero === true
              ? "Kết quả xử lý"
              : "Bước tiếp theo",
          guidance: fallbackGuidance,
        }
      : null;
  };

  if (isControlledCorrection) {
    return {
      title: "Đã lưu điều chỉnh có kiểm soát",
      message: formatDecisionLabelForDisplay(decisionLabel),
      outcome: ticket.status,
    };
  }

  if (ticket.status === "CANCELLED") {
    return {
      title: "Ticket đã được hủy",
      message: formatDecisionLabelForDisplay(decisionLabel),
      outcome: "CANCELLED",
    };
  }

  // R1.1.1.11.5 §7: Business-accurate Travel readback (never displays approval title when all components are rejected)
  if (ticket.requestGroup === "TRAVEL" || ticket.travel) {
    const tr = ticket.travel;
    if (ticket.status === "REJECTED") {
      const requestedPart = tr
        ? `Đề nghị: ${tr.totalRequestedMinutes} phút → Ghi nhận: 0 phút`
        : "Ghi nhận: 0 phút";
      const branchPreserve = tr
        ? `Giờ chấm công thực tế tại ${tr.sourceBranchName} (${tr.actualCheckOutAtA || "Chưa ghi nhận"}) và ${tr.destinationBranchName} (${tr.actualCheckInAtB || "Chưa ghi nhận"}) vẫn được bảo toàn; không ảnh hưởng công ca.`
        : "Giờ chấm công thực tế và công ca hai chi nhánh vẫn được bảo toàn.";
      return {
        title: "Đã từ chối toàn bộ đề nghị di chuyển",
        message: `Đã từ chối toàn bộ đề nghị di chuyển (0 phút) · ${requestedPart} · Trạng thái Ticket: Đã từ chối. ${branchPreserve}`,
        outcome: "REJECTED",
      };
    }

    if (tr) {
      const hasIncident = tr.claimedIncidentExceptionMinutes > 0;
      if (!hasIncident) {
        return {
          title: "Đã duyệt công di chuyển thông thường",
          message: `Đã duyệt công di chuyển thông thường (${tr.approvedNormalTravelMinutes} phút) · Chi nhánh chịu chi phí: ${tr.costCenterBranchName} · Giờ chấm công thực tế tại hai chi nhánh vẫn được bảo toàn.`,
          outcome: "APPROVED",
        };
      }
      const normalPart =
        tr.normalComponentDecision === "APPROVED_CLAIMED"
          ? `Di chuyển thường: Duyệt ${tr.approvedNormalTravelMinutes} phút`
          : "Di chuyển thường: Từ chối 0 phút";
      const incPart =
        tr.incidentComponentDecision === "APPROVED_CLAIMED"
          ? `Ngoại lệ sự cố: Duyệt ${tr.approvedIncidentMinutes} phút`
          : "Ngoại lệ sự cố: Từ chối 0 phút";
      return {
        title: "Đã ghi nhận kết quả xét duyệt di chuyển",
        message: `${normalPart} · ${incPart} · Tổng ghi nhận: ${tr.totalApprovedTravelMinutes} phút · Chi nhánh chịu chi phí: ${tr.costCenterBranchName}. Giờ chấm công thực tế tại hai chi nhánh vẫn được bảo toàn.`,
        outcome: "APPROVED",
      };
    }
  }

  if (decision?.decisionCode === "REJECT_FULL_TICKET") {
    const reasonPart = decision.decisionReason ? ` · Lý do: ${decision.decisionReason}` : "";
    const secRes = ticket.security ? resolveCurrentSecurityResolution() : null;
    const guidancePart = secRes ? ` · ${secRes.headingLabel}: ${secRes.guidance}` : "";
    const suppressedOtPart =
      ticket.requestGroup === "ADHOC" &&
      typeof decision.historicalStagedOtMinutes === "number" &&
      decision.historicalStagedOtMinutes > 0
        ? ` · OT hậu kiểm đã chọn (${decision.historicalStagedOtMinutes} phút) bị vô hiệu về 0 phút`
        : "";
    const suppressedAdjPart =
      ticket.requestGroup === "ADHOC" &&
      typeof decision.historicalStagedEvidenceAdjustmentMinutes === "number" &&
      decision.historicalStagedEvidenceAdjustmentMinutes > 0
        ? ` · Điều chỉnh ngoại lệ (${decision.historicalStagedEvidenceAdjustmentMinutes} phút) bị vô hiệu về 0 phút`
        : "";
    // Preserve exact legacy SC-08 MISSING_BOTH readback string; strip raw enums for SC-22 & other business flows (F05)
    const displayBase =
      ticket.violationType === "MISSING_BOTH"
        ? decisionLabel || "Từ chối toàn bộ công ca (REJECT_FULL_TICKET)"
        : formatDecisionLabelForDisplay(decisionLabel || "Đã từ chối toàn bộ công ca");
    return {
      title: "Đã ghi nhận quyết định từ chối",
      message: `${displayBase}${suppressedOtPart}${suppressedAdjPart}${ticket.security ? `${reasonPart}${guidancePart}` : ""}`,
      outcome: "REJECTED",
    };
  }

  if (decision?.decisionCode === "REJECT_DEVIATION_ONLY") {
    if (ticket.requestGroup === "ADHOC" || ticket.adhoc) {
      const histAdj = decision.historicalStagedEvidenceAdjustmentMinutes ?? 0;
      const histOt = decision.historicalStagedOtMinutes ?? 0;
      const suppressedParts: string[] = [];
      if (histAdj > 0) {
        suppressedParts.push(
          `Điều chỉnh ngoại lệ đã chọn trước đó (+${histAdj} phút) không còn hiệu lực (hiệu lực = 0 phút)`
        );
      }
      if (histOt > 0) {
        suppressedParts.push(
          `OT đã chọn trước đó (${histOt} phút) không còn hiệu lực (hiệu lực = 0 phút)`
        );
      }
      const suppressedText =
        suppressedParts.length > 0 ? ` ${suppressedParts.join("; ")}.` : "";
      return {
        title: "Đã từ chối yêu cầu ghi nhận ca bổ sung",
        message:
          `Yêu cầu ghi nhận ca bổ sung đã bị từ chối (chưa hoàn tất hậu kiểm).${suppressedText} Không cam kết OT hoặc điều chỉnh công ngoại lệ từ phiếu này; dữ liệu chấm công thực tế được bảo toàn và không áp dụng Không tính công ca.`,
        outcome: "REJECTED",
      };
    }

    if (ticket.security) {
      const secParts: string[] = [formatDecisionLabelForDisplay(decisionLabel)];
      if (decision.effectiveTimeDisplay) {
        secParts.push(`Giờ thực tế bảo toàn: ${decision.effectiveTimeDisplay}`);
      }
      if (decision.decisionReason) {
        secParts.push(`Lý do: ${decision.decisionReason}`);
      }
      const secRes = resolveCurrentSecurityResolution();
      if (secRes) {
        secParts.push(`${secRes.headingLabel}: ${secRes.guidance}`);
      }
      return {
        title: "Đã ghi nhận quyết định từ chối",
        message: secParts.join(" · "),
        outcome: "REJECTED",
      };
    }

    const isExplanationReject =
      (ticket.violationType === "MISSING_BOTH" &&
        ticket.exceptionClaim.submissionMode === "REASON_ONLY") ||
      ticket.exceptionClaim.submissionMode === "REASON_ONLY";
    return {
      title: isExplanationReject
        ? "Đã ghi nhận quyết định từ chối giải trình"
        : "Đã ghi nhận quyết định từ chối",
      message:
        ticket.violationType === "MISSING_BOTH"
          ? decisionLabel
          : formatDecisionLabelForDisplay(decisionLabel),
      outcome: "REJECTED",
    };
  }

  if (ticket.status === "REJECTED") {
    return {
      title: "Đã ghi nhận quyết định từ chối",
      message: formatDecisionLabelForDisplay(decisionLabel),
      outcome: "REJECTED",
    };
  }

  if (ticket.security && ticket.status === "APPROVED") {
    const isCheckOut = ticket.security.attendanceAction === "CHECK_OUT";
    const approvedTime = isCheckOut
      ? decision?.approvedOutTime || ticket.attendance?.approvedOutTime || null
      : decision?.approvedInTime || ticket.attendance?.approvedInTime || null;
    const rawTime = isCheckOut
      ? ticket.rawAttendanceFacts?.rawOutStatus === "RECORDED"
        ? ticket.rawAttendanceFacts.rawActualOutTime
        : null
      : ticket.rawAttendanceFacts?.rawInStatus === "RECORDED"
      ? ticket.rawAttendanceFacts.rawActualInTime
      : null;

    const parts: string[] = [decisionLabel];
    if (approvedTime) {
      parts.push(
        isCheckOut
          ? `Giờ chấm ra được duyệt: ${approvedTime}`
          : `Giờ chấm vào được duyệt: ${approvedTime}`
      );
    } else if (rawTime) {
      parts.push(
        isCheckOut
          ? `Giờ chấm ra thực tế bảo toàn: ${rawTime}`
          : `Giờ chấm vào thực tế bảo toàn: ${rawTime}`
      );
    }
    if (decision?.decisionReason) {
      parts.push(`Ghi chú: ${decision.decisionReason}`);
    }
    const secRes = resolveCurrentSecurityResolution();
    if (secRes) {
      parts.push(`${secRes.headingLabel}: ${secRes.guidance}`);
    }

    return {
      title: "Đã ghi nhận quyết định duyệt",
      message: parts.join(" · "),
      outcome: ticket.status,
    };
  }

  if ((ticket.requestGroup === "ADHOC" || ticket.adhoc) && ticket.status === "APPROVED") {
    const base = ticket.adhoc?.standardBaseline;
    const ev = ticket.adhoc?.postHocEvaluation;
    const regularizedOutDisplay = ev?.resolvedApprovedOutDisplay || null;
    const effectiveOfficialOut =
      regularizedOutDisplay || ev?.officialOutDisplay || "Chưa ghi nhận";

    if (regularizedOutDisplay && base && ev) {
      const missingOutItem = ticket.items?.find(
        (it) =>
          it.evaluationVersion === ev.evaluationVersion &&
          (it.itemType === "EMBEDDED_MISSING_OUT" || it.itemType === "MISSING_OUT")
      );
      const recon = missingOutItem?.itemDecision?.reconciliation ?? null;
      const officialInMs = ev.officialInIso ? Date.parse(ev.officialInIso) : NaN;
      const officialOutMs = ev.resolvedApprovedOutIso
        ? Date.parse(ev.resolvedApprovedOutIso)
        : NaN;
      const officialDurationMins =
        !Number.isNaN(officialInMs) &&
        !Number.isNaN(officialOutMs) &&
        officialOutMs > officialInMs
          ? Math.round((officialOutMs - officialInMs) / 60_000)
          : null;

      const stdWindow = `${base.standardCheckInDisplay.slice(-5)}–${base.standardCheckOutDisplay.slice(-5)}`;
      const offWindow = `${ev.officialInDisplay.slice(-5)}–${regularizedOutDisplay.slice(-5)}`;
      const parts: string[] = [
        `Giờ chuẩn: ${stdWindow}`,
        `Giờ chấm công chính thức: ${offWindow}${
          officialDurationMins !== null
            ? ` (${formatDurationWithTotalMinutes(officialDurationMins)})`
            : ""
        }`,
        `Giờ ra đã hợp thức hóa: ${regularizedOutDisplay}`,
      ];
      if (recon?.required && recon.evidenceReviewedConfirmed) {
        parts.push("Đã đối soát giờ ra vượt mốc tự đóng ca");
      }
      const adjMins =
        decision?.effectiveEvidenceAdjustmentMinutes ??
        decision?.committedEvidenceAdjustmentMinutes ??
        ev?.committedEvidenceAdjustmentMinutes ??
        0;
      if (typeof adjMins === "number" && adjMins > 0) {
        parts.push(`Điều chỉnh công ngoại lệ: +${adjMins} phút`);
      }
      const otMins = decision?.recordedOtMinutes ?? ev?.recordedOtMinutes ?? 0;
      if (typeof otMins === "number" && otMins > 0) {
        parts.push(`OT ghi nhận: ${otMins} phút`);
      }
      return {
        title: "Đã hoàn tất duyệt chốt công ca đột xuất",
        message: `${parts.join(" · ")}. Giờ công cuối cùng sẽ được hệ thống tính công xác nhận.`,
        outcome: "APPROVED",
      };
    }

    const baselinePart = base
      ? `Giờ chuẩn: ${base.standardCheckInDisplay} → ${base.standardCheckOutDisplay}`
      : "";
    const officialPart = ev
      ? `Chấm công hợp lệ: ${ev.officialInDisplay} → ${effectiveOfficialOut}`
      : "";
    const adjMins =
      decision?.effectiveEvidenceAdjustmentMinutes ??
      decision?.committedEvidenceAdjustmentMinutes ??
      ev?.committedEvidenceAdjustmentMinutes ??
      0;
    const adjPart =
      typeof adjMins === "number" && adjMins > 0
        ? `Điều chỉnh công ngoại lệ: +${adjMins} phút`
        : "";
    const otMins = decision?.recordedOtMinutes ?? ev?.recordedOtMinutes ?? 0;
    const otPart =
      typeof otMins === "number" && otMins > 0 ? `OT ghi nhận: ${otMins} phút` : "";
    const parts = [decisionLabel, baselinePart, officialPart, adjPart, otPart].filter(Boolean);
    return {
      title: "Đã hoàn tất Thiết lập & Hậu kiểm ca đột xuất",
      message: `${parts.join(" · ")}. Kết quả công cuối cùng sẽ được hệ thống tính công xác nhận sau đối soát.`,
      outcome: "APPROVED",
    };
  }

  return {
    title: "Đã ghi nhận quyết định duyệt",
    message: decisionLabel,
    outcome: ticket.status,
  };
}

/* ============================================================================
 * AD-HOC POST-HOC EVALUATION PURE ENGINE & VALIDATORS (R1.1.1.11.3 — SC-14)
 * Strictly scoped to requestGroup === "ADHOC". Never alters SC-01..13 behavior.
 * ============================================================================ */

export function formatCrossMidnightAccountingLabel(
  accounting: AdhocCrossMidnightAccounting | null | undefined
): string | null {
  switch (accounting) {
    case "ALLOCATE_TO_START_DATE":
      return "Tính toàn bộ công vào ngày bắt đầu ca";
    case "ALLOCATE_TO_NEXT_DATE":
      return "Tính toàn bộ công vào ngày kết thúc ca";
    case "SPLIT_BY_CALENDAR_DATE":
      return "Tách công theo từng ngày tương ứng";
    default:
      return null;
  }
}

export function formatAdhocBaselineWindowKey(
  standardCheckInIso: string,
  standardCheckOutIso: string
): string {
  return `${standardCheckInIso}__${standardCheckOutIso}`;
}

export function resolveIsoLocalCalendarDate(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso.slice(0, 10);
  // Shift +07:00 Asia/Ho_Chi_Minh deterministic projection
  return new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10);
}

export function checkAdhocCrossesMidnight(
  standardCheckInIso: string,
  standardCheckOutIso: string
): boolean {
  const inMs = Date.parse(standardCheckInIso);
  const outMs = Date.parse(standardCheckOutIso);
  if (Number.isNaN(inMs) || Number.isNaN(outMs) || outMs <= inMs) return false;
  return resolveIsoLocalCalendarDate(standardCheckInIso) !== resolveIsoLocalCalendarDate(standardCheckOutIso);
}

export function formatIsoToShortVnDisplay(iso: string | null | undefined): string {
  if (!iso) return "Chưa ghi nhận";
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (match) {
    const [, y, m, d, hh, mm] = match;
    return `${d}/${m}/${y} ${hh}:${mm}`;
  }
  return iso;
}

export function resolveAdhocRawPunchIso(params: {
  explicitIso?: string | null;
  hhmmTime?: string | null;
  status: "RECORDED" | "MISSING" | "UNAVAILABLE";
  workDateIso: string;
}): string | null {
  if (params.status !== "RECORDED") return null;
  if (params.explicitIso && !Number.isNaN(Date.parse(params.explicitIso))) {
    return params.explicitIso;
  }
  const time = (params.hhmmTime || "").trim();
  if (!/^\d{2}:\d{2}$/.test(time)) return null;
  return `${params.workDateIso}T${time}:00+07:00`;
}

export function addCalendarDaysIso(dateIso: string, deltaDays: number): string | null {
  const m = (dateIso || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const baseUtc = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    baseUtc.getUTCFullYear() !== year ||
    baseUtc.getUTCMonth() + 1 !== month ||
    baseUtc.getUTCDate() !== day
  ) {
    return null;
  }
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays, 12, 0, 0));
  const y2 = String(shifted.getUTCFullYear()).padStart(4, "0");
  const m2 = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d2 = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y2}-${m2}-${d2}`;
}

export function formatCalendarDateIsoToVn(dateIso: string | null | undefined): string {
  if (!dateIso) return "Chưa xác định";
  const m = dateIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateIso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/**
 * Resolves the authoritative Attendance Occurrence date window in +07:00 business timezone (SC14-R31-F01 & UI01).
 * Never uses device clock, browser local timezone, or ticket.createdAt.
 */
export function resolveAdhocOccurrenceDateWindow(params: {
  workDateIso?: string | null;
  rawActualInIso?: string | null;
  rawActualOutIso?: string | null;
}):
  | {
      ok: true;
      workDateIso: string;
      nextWorkDateIso: string;
      workDateVn: string;
      nextWorkDateVn: string;
      allowPostMidnightStart: boolean;
      defaultInDateIso: string;
      defaultOutDateIso: string;
      selectableInDates: string[];
      selectableOutDates: string[];
    }
  | { ok: false; message: string } {
  const workDate = (params.workDateIso || "").trim();
  const nextWorkDate = addCalendarDaysIso(workDate, 1);
  if (!workDate || !nextWorkDate) {
    return {
      ok: false,
      message:
        "Không xác định được ngày làm việc gốc của ca đột xuất để đối chiếu giờ công chuẩn.",
    };
  }

  const rawInLocalDate =
    params.rawActualInIso && !Number.isNaN(Date.parse(params.rawActualInIso))
      ? resolveIsoLocalCalendarDate(params.rawActualInIso)
      : null;
  const rawOutLocalDate =
    params.rawActualOutIso && !Number.isNaN(Date.parse(params.rawActualOutIso))
      ? resolveIsoLocalCalendarDate(params.rawActualOutIso)
      : null;

  // Post-midnight Standard In (on D+1) is ONLY plausible when Raw In occurred on D
  // (e.g. 23:50 before 00:00 shift) and Raw Out was NOT already recorded on D.
  const allowPostMidnightStart =
    rawInLocalDate === workDate && (!rawOutLocalDate || rawOutLocalDate === nextWorkDate);

  const defaultInDateIso = workDate;
  const defaultOutDateIso = rawOutLocalDate === nextWorkDate ? nextWorkDate : workDate;

  return {
    ok: true,
    workDateIso: workDate,
    nextWorkDateIso: nextWorkDate,
    workDateVn: formatCalendarDateIsoToVn(workDate),
    nextWorkDateVn: formatCalendarDateIsoToVn(nextWorkDate),
    allowPostMidnightStart,
    defaultInDateIso,
    defaultOutDateIso,
    selectableInDates: allowPostMidnightStart ? [workDate, nextWorkDate] : [workDate],
    selectableOutDates: [workDate, nextWorkDate],
  };
}

export const ADHOC_INVALID_WORK_DATE_MESSAGE =
  "Giờ công chuẩn phải thuộc ngày làm việc của ca đột xuất hoặc khoảng thời gian qua ngày hợp lệ. Vui lòng kiểm tra lại ngày đã chọn.";

export const ADHOC_INVALID_CANDIDATE_RANGE_MESSAGE =
  "Khoảng thời gian tính công không hợp lệ. Vui lòng kiểm tra lại giờ công chuẩn.";

/**
 * Validates Standard Work Time dates against the linked Attendance occurrence (SC14-R31-F01).
 */
export function validateAdhocOccurrenceDateContext(params: {
  standardCheckInIso: string;
  standardCheckOutIso: string;
  workDateIso?: string | null;
  rawActualInIso?: string | null;
  rawActualOutIso?: string | null;
}): { ok: true } | { ok: false; message: string } {
  const win = resolveAdhocOccurrenceDateWindow({
    workDateIso: params.workDateIso,
    rawActualInIso: params.rawActualInIso,
    rawActualOutIso: params.rawActualOutIso,
  });
  if (win.ok === false) {
    return win;
  }

  const stdInDate = resolveIsoLocalCalendarDate(params.standardCheckInIso);
  const stdOutDate = resolveIsoLocalCalendarDate(params.standardCheckOutIso);
  const stdInMs = Date.parse(params.standardCheckInIso);
  const stdOutMs = Date.parse(params.standardCheckOutIso);
  if (Number.isNaN(stdInMs) || Number.isNaN(stdOutMs) || stdOutMs <= stdInMs) {
    return {
      ok: false,
      message:
        "Giờ kết thúc chuẩn (Standard Out) phải muộn hơn Giờ bắt đầu chuẩn (Standard In).",
    };
  }

  // Case 1: Standard In on Attendance Work Date (same-day D->D or cross-midnight D->D+1)
  if (stdInDate === win.workDateIso) {
    if (stdOutDate === win.workDateIso || stdOutDate === win.nextWorkDateIso) {
      return { ok: true };
    }
    return { ok: false, message: ADHOC_INVALID_WORK_DATE_MESSAGE };
  }

  // Case 2: Pre-midnight Early In on D into a post-midnight shift starting on D+1 (e.g. Raw In 23:50 Nov 30 -> Std 00:00..04:00 Dec 1)
  if (
    stdInDate === win.nextWorkDateIso &&
    stdOutDate === win.nextWorkDateIso &&
    win.allowPostMidnightStart &&
    params.rawActualInIso
  ) {
    const rawInMs = Date.parse(params.rawActualInIso);
    if (!Number.isNaN(rawInMs) && rawInMs < stdInMs) {
      return { ok: true };
    }
  }

  return { ok: false, message: ADHOC_INVALID_WORK_DATE_MESSAGE };
}

export function validateAdhocStandardSetup(params: {
  standardCheckInIso?: string | null;
  standardCheckOutIso?: string | null;
  assignedSkillTagId?: string | null;
  availableSkills: AdhocSkillOption[];
  crossMidnightAccounting?: AdhocCrossMidnightAccounting | null;
  workDateIso?: string | null;
  rawActualInIso?: string | null;
  rawActualOutIso?: string | null;
}):
  | {
      ok: true;
      standardCheckInIso: string;
      standardCheckOutIso: string;
      standardCheckInDisplay: string;
      standardCheckOutDisplay: string;
      standardDurationMinutes: number;
      crossesMidnight: boolean;
      crossMidnightAccounting: AdhocCrossMidnightAccounting | null;
      assignedSkillTagId: string;
      assignedSkillTagLabel: string;
    }
  | { ok: false; message: string } {
  const inCheck = parseApprovedDateTime({
    approvedDateTimeIso: params.standardCheckInIso,
    fieldLabel: "Giờ bắt đầu ca chuẩn (Standard In)",
    lowerField: "bắt đầu ca chuẩn",
  });
  if (inCheck.ok === false) {
    return inCheck;
  }

  const outCheck = parseApprovedDateTime({
    approvedDateTimeIso: params.standardCheckOutIso,
    fieldLabel: "Giờ kết thúc ca chuẩn (Standard Out)",
    lowerField: "kết thúc ca chuẩn",
  });
  if (outCheck.ok === false) {
    return outCheck;
  }

  if (outCheck.epochMs <= inCheck.epochMs) {
    return {
      ok: false,
      message:
        "Giờ kết thúc chuẩn (Standard Out) phải muộn hơn Giờ bắt đầu chuẩn (Standard In).",
    };
  }

  // SC14-R31-F01: Enforce Attendance Work Date occurrence context (and block multi-day spans even when workDateIso is omitted)
  if (params.workDateIso !== undefined) {
    const ctxCheck = validateAdhocOccurrenceDateContext({
      standardCheckInIso: inCheck.normalizedIso,
      standardCheckOutIso: outCheck.normalizedIso,
      workDateIso: params.workDateIso,
      rawActualInIso: params.rawActualInIso,
      rawActualOutIso: params.rawActualOutIso,
    });
    if (ctxCheck.ok === false) {
      return ctxCheck;
    }
  } else {
    const inDate = resolveIsoLocalCalendarDate(inCheck.normalizedIso);
    const outDate = resolveIsoLocalCalendarDate(outCheck.normalizedIso);
    const nextDate = addCalendarDaysIso(inDate, 1);
    if (outDate !== inDate && outDate !== nextDate) {
      return {
        ok: false,
        message: ADHOC_INVALID_WORK_DATE_MESSAGE,
      };
    }
  }

  const skillId = (params.assignedSkillTagId || "").trim();
  if (!skillId) {
    return {
      ok: false,
      message: "Vui lòng chọn Kỹ năng được gán (Assigned Skill Tag) trước khi xác nhận Bước 1.",
    };
  }

  const skill = params.availableSkills.find((s) => s.skillId === skillId);
  if (!skill || !skill.isActive) {
    return {
      ok: false,
      message:
        "Kỹ năng được chọn không tồn tại hoặc đã ngừng hoạt động. Vui lòng chọn kỹ năng hợp lệ.",
    };
  }

  const crossesMidnight = checkAdhocCrossesMidnight(
    inCheck.normalizedIso,
    outCheck.normalizedIso
  );

  let accounting: AdhocCrossMidnightAccounting | null = null;
  if (crossesMidnight) {
    if (
      params.crossMidnightAccounting !== "ALLOCATE_TO_START_DATE" &&
      params.crossMidnightAccounting !== "ALLOCATE_TO_NEXT_DATE" &&
      params.crossMidnightAccounting !== "SPLIT_BY_CALENDAR_DATE"
    ) {
      return {
        ok: false,
        message:
          "Ca làm việc qua nửa đêm (00:00). Vui lòng chọn rõ một trong 3 phương thức hạch toán công qua ngày.",
      };
    }
    accounting = params.crossMidnightAccounting;
  }

  const standardDurationMinutes = Math.round((outCheck.epochMs - inCheck.epochMs) / 60_000);

  return {
    ok: true,
    standardCheckInIso: inCheck.normalizedIso,
    standardCheckOutIso: outCheck.normalizedIso,
    standardCheckInDisplay: inCheck.displayDateTime,
    standardCheckOutDisplay: outCheck.displayDateTime,
    standardDurationMinutes,
    crossesMidnight,
    crossMidnightAccounting: accounting,
    assignedSkillTagId: skill.skillId,
    assignedSkillTagLabel: skill.skillLabel,
  };
}

/**
 * Positive Ad-hoc workflow classification & context validation (SC14-R3-F03).
 * Prevents any Ad-hoc ticket with missing/malformed `ticket.adhoc` from falling
 * through to generic `APPROVE`.
 */
export function isAdhocTicketClassification(ticket: ManagerAttendanceTicket): boolean {
  return (
    ticket.requestGroup === "ADHOC" ||
    ticket.violationType === "ADHOC_SHIFT" ||
    ticket.violationType === "ADHOC_STANDARD_OVERLAP" ||
    Boolean(ticket.adhoc)
  );
}

export function hasValidAdhocContext(
  ticket: ManagerAttendanceTicket
): ticket is ManagerAttendanceTicket & { adhoc: NonNullable<ManagerAttendanceTicket["adhoc"]> } {
  if (!ticket.adhoc || typeof ticket.adhoc !== "object") return false;
  if (
    ticket.adhoc.adhocSubtype !== "CHECK_IN_RECORD" &&
    ticket.adhoc.adhocSubtype !== "ADDITIONAL_REGISTRATION" &&
    ticket.adhoc.adhocSubtype !== "AUTO_CLOSED" &&
    ticket.adhoc.adhocSubtype !== "STANDARD_OVERLAP"
  ) {
    return false;
  }
  if (
    typeof ticket.adhoc.originalAdhocReason !== "string" ||
    !ticket.adhoc.originalAdhocReason.trim()
  ) {
    return false;
  }
  return true;
}

/**
 * Positive Attendance Lifecycle Guard for Ad-hoc workflow (SC14-R3-F04).
 *
 * Requires an explicitly verified closed/actionable lifecycle state:
 * - `shiftLifecycleState === "POST_SHIFT_ACTIONABLE"`, OR
 * - Legacy system-closed `STANDARD_SHIFT_OVERLAP` context with valid `systemClosedAt`
 *   and `embeddedMissingOut` ONLY when `shiftLifecycleState` was omitted (never when
 *   explicitly `ACTIVE_SHIFT`, `RECOVERED_AUTO_CANCELLED`, `UNVERIFIED`, or invalid).
 *
 * Blocks missing `shiftLifecycleState` on non-overlap Ad-hoc tickets, `ACTIVE_SHIFT`,
 * `RECOVERED_AUTO_CANCELLED`, and `UNVERIFIED`.
 */
export function resolveAdhocLifecycleEligibility(ticket: ManagerAttendanceTicket): {
  isActionable: boolean;
  reason: string | null;
} {
  const state = ticket.attendance?.shiftLifecycleState;
  if (state === "POST_SHIFT_ACTIONABLE") {
    return { isActionable: true, reason: null };
  }
  if (state === "ACTIVE_SHIFT") {
    return {
      isActionable: false,
      reason:
        "Ca đột xuất vẫn đang diễn ra. Vui lòng xử lý sau khi ca kết thúc.",
    };
  }
  if (state === "RECOVERED_AUTO_CANCELLED") {
    return {
      isActionable: false,
      reason:
        "Ca đột xuất đã bị hệ thống thu hồi / tự động hủy do không phát sinh chấm ra hợp lệ. Không thể thiết lập giờ chuẩn hoặc phê duyệt tính công.",
    };
  }
  if (state === "UNVERIFIED") {
    return {
      isActionable: false,
      reason:
        "Chưa đối soát được vòng đời kết thúc của ca đột xuất. Hệ thống chặn thiết lập và phê duyệt để bảo toàn dữ liệu.",
    };
  }
  if (
    state === undefined &&
    ticket.rawAttendanceFacts?.closeSource === "STANDARD_SHIFT_OVERLAP" &&
    Boolean(ticket.rawAttendanceFacts?.systemClosedAt) &&
    Boolean(ticket.adhoc?.embeddedMissingOut)
  ) {
    return { isActionable: true, reason: null };
  }
  return {
    isActionable: false,
    reason:
      "Thiếu trạng thái vòng đời ca hợp lệ (shiftLifecycleState). Chỉ cho phép hậu kiểm và phê duyệt khi ca đã kết thúc hợp lệ.",
  };
}

/**
 * Direction-safe HH-764 Item-Level Evidence Gate for Ad-hoc Step 2 (SC14-R3-F08).
 *
 * - `MISSING_IN` (`direction === "IN"`): NEVER exposes Approved Out controls or allows Missing Out regularization.
 * - `MISSING_OUT` / `EMBEDDED_MISSING_OUT` (`direction === "OUT"`): requires `EVIDENCE_ELIGIBLE` on the item's authentic snapshot.
 * - Valid Raw directions (`LATE_IN`, `EARLY_OUT`, `LATE_OUT_OT`): NEVER expose Approved Time controls; `isEvidenceEligible` gates Evidence-based PayableAdjustment.
 */
export function resolveAdhocItemEvidenceGate(
  item: ManagerTicketItem,
  expectedTicketId?: string | null
): {
  status: EvidenceGateStatus;
  label: string;
  isEvidenceEligible: boolean;
  isMissingOutDirection: boolean;
  isUnsupportedMissingIn: boolean;
  canRenderApprovedOutControls: boolean;
  reason: string | null;
} {
  const isUnsupportedMissingIn =
    item.itemType === "MISSING_IN" ||
    (item.direction === "IN" &&
      item.itemType !== "LATE_IN" &&
      item.itemType !== "EARLY_IN");

  if (isUnsupportedMissingIn) {
    return {
      status: "NOT_APPLICABLE",
      label: "Chiều chấm vào thiếu dữ liệu — Không thuộc hợp thức hóa chấm ra",
      isEvidenceEligible: false,
      isMissingOutDirection: false,
      isUnsupportedMissingIn: true,
      canRenderApprovedOutControls: false,
      reason:
        "Hạng mục Thiếu chấm vào (chiều Vào) nằm ngoài phạm vi hợp thức hóa Thiếu chấm ra ở Bước 2 Ca đột xuất. Tuyệt đối không nhập Giờ ra được duyệt cho chiều Vào.",
    };
  }

  const isMissingOutDirection =
    item.direction === "OUT" &&
    (item.itemType === "MISSING_OUT" || item.itemType === "EMBEDDED_MISSING_OUT");

  const snap = item.submittedSnapshot;
  if (!snap || snap.submissionState !== "SUBMITTED" || !snap.submissionMode) {
    return {
      status: "NOT_APPLICABLE",
      label: "Chưa nộp giải trình / bằng chứng cấp hạng mục",
      isEvidenceEligible: false,
      isMissingOutDirection,
      isUnsupportedMissingIn: false,
      canRenderApprovedOutControls: false,
      reason: isMissingOutDirection
        ? "Chưa có ngoại lệ kèm bằng chứng hợp lệ cấp hạng mục theo HH-764 nên không thể nhập Giờ chấm ra được duyệt."
        : "Chưa có ngoại lệ kèm bằng chứng hợp lệ cấp hạng mục.",
    };
  }

  // Strictly block wrong direction, wrong itemType, or wrong owning ticket association
  const directionMismatch = Boolean(item.direction && snap.direction !== item.direction);
  const itemTypeMismatch = snap.itemType !== item.itemType;
  const ticketMismatch = Boolean(
    expectedTicketId && snap.targetTicketId && snap.targetTicketId !== expectedTicketId
  );
  if (directionMismatch || itemTypeMismatch || ticketMismatch) {
    return {
      status: "EVIDENCE_REJECTED_OR_INVALID",
      label: "Bằng chứng chưa khớp hạng mục / chiều chấm công",
      isEvidenceEligible: false,
      isMissingOutDirection,
      isUnsupportedMissingIn: false,
      canRenderApprovedOutControls: false,
      reason:
        "Bản nộp bằng chứng không khớp với hạng mục, chiều chấm công hoặc phiếu mục tiêu nên không đủ điều kiện hợp thức hóa.",
    };
  }

  const gate = resolveEvidenceGateStatus({
    violationType: isMissingOutDirection ? "MISSING_CHECK_OUT" : "EARLY_OUT",
    exceptionClaim: {
      submissionMode: snap.submissionMode,
      attachments: snap.attachments ?? [],
      evidenceAvailability: snap.evidenceAvailability,
      isEvidenceRegularizationEligible: snap.isEvidenceRegularizationEligible,
      evidenceGateStatus: snap.evidenceGateStatus,
      regularizationIneligibleReason: null,
    },
  });

  return {
    status: gate.status,
    label: gate.label,
    isEvidenceEligible: gate.isRegularizationEligible,
    isMissingOutDirection,
    isUnsupportedMissingIn: false,
    canRenderApprovedOutControls: isMissingOutDirection && gate.isRegularizationEligible,
    reason: gate.reason,
  };
}

/**
 * Resolves demo-local Evidence-based PayableAdjustment for non-OT Ad-hoc items (SC14-R3-F02).
 *
 * - Never fabricates adjustments when claim authority or Evidence eligibility is missing/invalid.
 * - Keeps Official Time = Valid Raw Actual and FinalShiftPayable = null/pending.
 * - `REASON_ONLY`, `NO_SUBMISSION`, and `LATE_OUT_OT` never produce Evidence PayableAdjustment.
 */
export function resolveAdhocItemEvidenceAdjustment(item: ManagerTicketItem):
  | {
      ok: true;
      isApplicable: boolean;
      authorizedMinutes: number;
      provenance: "DEMO_AUTHORIZED_CLAIM" | "NOT_APPLICABLE";
    }
  | {
      ok: false;
      errorCode: "VALIDATION_ERROR" | "ADHOC_POLICY_UNVERIFIED";
      message: string;
    } {
  if (item.itemType !== "LATE_IN" && item.itemType !== "EARLY_OUT") {
    return {
      ok: true,
      isApplicable: false,
      authorizedMinutes: 0,
      provenance: "NOT_APPLICABLE",
    };
  }

  if (item.submissionSituation !== "EVIDENCE_EXCEPTION") {
    return {
      ok: true,
      isApplicable: false,
      authorizedMinutes: 0,
      provenance: "NOT_APPLICABLE",
    };
  }

  const gate = resolveAdhocItemEvidenceGate(item);
  if (!gate.isEvidenceEligible) {
    return {
      ok: false,
      errorCode: "VALIDATION_ERROR",
      message:
        gate.reason ||
        "Hạng mục chưa đạt điều kiện bằng chứng hợp lệ theo HH-764 nên không thể duyệt điều chỉnh công ngoại lệ.",
    };
  }

  const snap = item.submittedSnapshot;
  if (!snap || snap.adjustmentAuthorityStatus === "UNVERIFIED_UNAVAILABLE" || !snap.adjustmentAuthorityStatus) {
    return {
      ok: false,
      errorCode: "ADHOC_POLICY_UNVERIFIED",
      message:
        "Chưa có thẩm quyền đối soát điều chỉnh phút công ngoại lệ cho hạng mục này. Hệ thống không tự ý cộng công khi thiếu nguồn thẩm quyền.",
    };
  }

  if (snap.adjustmentAuthorityStatus !== "AUTHORIZED_DEMO_CLAIM") {
    return {
      ok: false,
      errorCode: "VALIDATION_ERROR",
      message:
        "Đề nghị điều chỉnh phút công trên hạng mục không hợp lệ hoặc không có thẩm quyền cộng công.",
    };
  }

  const rawMinutes = snap.authorizedAdjustmentMinutes ?? snap.claimedAdjustmentMinutes;
  if (
    typeof rawMinutes !== "number" ||
    !Number.isFinite(rawMinutes) ||
    rawMinutes <= 0 ||
    (typeof item.deviationMinutes === "number" && rawMinutes > item.deviationMinutes)
  ) {
    return {
      ok: false,
      errorCode: "VALIDATION_ERROR",
      message:
        "Số phút điều chỉnh công ngoại lệ không hợp lệ (phải lớn hơn 0 và không vượt quá số phút sai lệch của hạng mục).",
    };
  }

  return {
    ok: true,
    isApplicable: true,
    authorizedMinutes: Math.round(rawMinutes),
    provenance: "DEMO_AUTHORIZED_CLAIM",
  };
}

/**
 * Recomputes Payable Candidate Out boundary & duration after authorized Missing Out regularization (SC14-R31-F02 & F03).
 * Rejects reversed/zero candidate intervals (`endMs <= startMs`) without mutating Raw Actual.
 */
export function recomputeAdhocCandidateForResolvedOut(params: {
  payableStartCandidateIso: string | null;
  approvedOutIso: string;
  baseline: AdhocStandardBaseline;
  policy: AdhocPolicyConfig;
}):
  | {
      ok: true;
      payableEndCandidateIso: string;
      payableEndCandidateDisplay: string;
      candidatePayableIntervalMinutes: number | null;
    }
  | {
      ok: false;
      errorCode: "INVALID_APPROVED_RANGE" | "ADHOC_POLICY_UNVERIFIED";
      message: string;
    } {
  const { payableStartCandidateIso, approvedOutIso, baseline, policy } = params;
  if (
    policy.presetId === "UNVERIFIED_UNAVAILABLE" ||
    policy.policyProvenance === "UNVERIFIED_UNAVAILABLE" ||
    policy.earlyOutThresholdMinutes === null ||
    policy.lateOutThresholdMinutes === null
  ) {
    return {
      ok: false,
      errorCode: "ADHOC_POLICY_UNVERIFIED",
      message: "Chưa có cấu hình ngưỡng thời gian hiệu lực để đối chiếu giờ chấm ra được duyệt.",
    };
  }

  const stdOutMs = Date.parse(baseline.standardCheckOutIso);
  const appOutMs = Date.parse(approvedOutIso);
  if (Number.isNaN(stdOutMs) || Number.isNaN(appOutMs)) {
    return {
      ok: false,
      errorCode: "INVALID_APPROVED_RANGE",
      message: ADHOC_INVALID_CANDIDATE_RANGE_MESSAGE,
    };
  }

  const diffOut = Math.round((appOutMs - stdOutMs) / 60_000);
  let endCandidateIso = baseline.standardCheckOutIso;
  let endCandidateDisplay = baseline.standardCheckOutDisplay;
  if (diffOut < 0) {
    const earlyMins = Math.abs(diffOut);
    if (earlyMins > policy.earlyOutThresholdMinutes) {
      endCandidateIso = approvedOutIso;
      endCandidateDisplay = formatIsoToShortVnDisplay(approvedOutIso);
    }
  } else if (diffOut > 0) {
    if (diffOut > policy.lateOutThresholdMinutes) {
      endCandidateIso = approvedOutIso;
      endCandidateDisplay = formatIsoToShortVnDisplay(approvedOutIso);
    }
  }

  if (!payableStartCandidateIso) {
    return {
      ok: true,
      payableEndCandidateIso: endCandidateIso,
      payableEndCandidateDisplay: endCandidateDisplay,
      candidatePayableIntervalMinutes: null,
    };
  }

  const startMs = Date.parse(payableStartCandidateIso);
  const endMs = Date.parse(endCandidateIso);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    return {
      ok: false,
      errorCode: "INVALID_APPROVED_RANGE",
      message: ADHOC_INVALID_CANDIDATE_RANGE_MESSAGE,
    };
  }

  return {
    ok: true,
    payableEndCandidateIso: endCandidateIso,
    payableEndCandidateDisplay: endCandidateDisplay,
    candidatePayableIntervalMinutes: Math.round((endMs - startMs) / 60_000),
  };
}

export interface AdhocFinalizationReadiness {
  standardRangeStatus: "UNSET" | "VALID" | "INVALID_WORK_DATE" | "INVALID_RANGE";
  officialRangeStatus:
    | "UNSET"
    | "VALID"
    | "MISSING_IN"
    | "UNRESOLVED_MISSING_OUT"
    | "REJECTED_MISSING_OUT"
    | "INVALID_RANGE";
  candidateRangeStatus: "UNSET" | "VALID" | "UNRESOLVED" | "INVALID";
  finalPayableProvenance: "PENDING_PAYROLL" | "NON_PAYABLE_OVERRIDE";
  effectiveOfficialInIso: string | null;
  effectiveOfficialOutIso: string | null;
  effectivePayableStartIso: string | null;
  effectivePayableEndIso: string | null;
  candidatePayableMinutes: number | null;
  canFinalizeApprove: boolean;
  reconciliationStatus?: "NOT_REQUIRED" | "VALID" | "MISSING_OR_STALE";
  blockerErrorCode: "VALIDATION_ERROR" | "INVALID_APPROVED_RANGE" | null;
  blockerMessage: string | null;
}

/**
 * 4-Dimension Ad-hoc Temporal & Finalization Validator (SC14-R31-F01, F02, F03 & §6 Recovery).
 *
 * Separates:
 * A. Standard Work Time range & Attendance Work Date context
 * B. Official / Approved Time endpoint completeness & ordering
 * C. Payable Calculation Candidate range (`VALID` vs `UNRESOLVED` vs `INVALID`)
 * D. Final Shift Payable provenance (`PENDING_PAYROLL` vs `NON_PAYABLE_OVERRIDE`)
 */
export function evaluateAdhocFinalizationReadiness(
  ticket: ManagerAttendanceTicket,
  policy?: AdhocPolicyConfig | null
): AdhocFinalizationReadiness {
  const finalPayableProvenance = ticket.currentDecision?.shiftPayableOverrideZero
    ? "NON_PAYABLE_OVERRIDE"
    : "PENDING_PAYROLL";

  const baseline = ticket.adhoc?.standardBaseline ?? null;
  const ev = ticket.adhoc?.postHocEvaluation ?? null;

  if (!baseline || baseline.standardTimeStatus !== "CONFIRMED" || !ev) {
    return {
      standardRangeStatus: "UNSET",
      officialRangeStatus: "UNSET",
      candidateRangeStatus: "UNSET",
      finalPayableProvenance,
      effectiveOfficialInIso: null,
      effectiveOfficialOutIso: null,
      effectivePayableStartIso: null,
      effectivePayableEndIso: null,
      candidatePayableMinutes: null,
      canFinalizeApprove: false,
      blockerErrorCode: "VALIDATION_ERROR",
      blockerMessage:
        "Vui lòng hoàn tất Thiết lập Giờ làm việc chuẩn (Bước 1) trước khi Duyệt chốt công.",
    };
  }

  const rawInIso = resolveAdhocRawPunchIso({
    explicitIso: ticket.attendance.rawActualInIso,
    hhmmTime: ticket.rawAttendanceFacts.rawActualInTime,
    status: ticket.rawAttendanceFacts.rawInStatus,
    workDateIso: ticket.attendance.workDateIso,
  });
  const rawOutIso = resolveAdhocRawPunchIso({
    explicitIso: ticket.attendance.rawActualOutIso,
    hhmmTime: ticket.rawAttendanceFacts.rawActualOutTime,
    status: ticket.rawAttendanceFacts.rawOutStatus,
    workDateIso: ticket.attendance.workDateIso,
  });

  // Dimension A: Standard Work Time range & occurrence date context
  const stdInMs = Date.parse(baseline.standardCheckInIso);
  const stdOutMs = Date.parse(baseline.standardCheckOutIso);
  let standardRangeStatus: AdhocFinalizationReadiness["standardRangeStatus"] = "VALID";
  let stdBlockerMessage: string | null = null;

  if (Number.isNaN(stdInMs) || Number.isNaN(stdOutMs) || stdOutMs <= stdInMs) {
    standardRangeStatus = "INVALID_RANGE";
    stdBlockerMessage =
      "Giờ kết thúc chuẩn (Standard Out) phải muộn hơn Giờ bắt đầu chuẩn (Standard In).";
  } else {
    const occCheck = validateAdhocOccurrenceDateContext({
      standardCheckInIso: baseline.standardCheckInIso,
      standardCheckOutIso: baseline.standardCheckOutIso,
      workDateIso: ticket.attendance.workDateIso,
      rawActualInIso: rawInIso,
      rawActualOutIso: rawOutIso,
    });
    if (occCheck.ok === false) {
      standardRangeStatus = "INVALID_WORK_DATE";
      stdBlockerMessage = occCheck.message;
    }
  }

  // Dimension B: Official / Approved Time endpoint completeness & ordering
  const evalItems = ticket.items.filter((it) => it.evaluationVersion === ev.evaluationVersion);
  const missingOutItem = evalItems.find(
    (it) =>
      it.direction === "OUT" &&
      (it.itemType === "MISSING_OUT" || it.itemType === "EMBEDDED_MISSING_OUT")
  );

  const effectiveOfficialInIso = ev.officialInIso ?? null;
  let effectiveOfficialOutIso: string | null = ev.officialOutIso ?? null;
  let officialRangeStatus: AdhocFinalizationReadiness["officialRangeStatus"] = "VALID";
  let officialBlockerCode: "VALIDATION_ERROR" | "INVALID_APPROVED_RANGE" | null = null;
  let officialBlockerMessage: string | null = null;

  if (!effectiveOfficialInIso) {
    officialRangeStatus = "MISSING_IN";
    officialBlockerCode = "VALIDATION_ERROR";
    officialBlockerMessage =
      "Chưa có giờ chấm vào thực tế hợp lệ; hạng mục Thiếu chấm vào trong Ca đột xuất không thuộc phạm vi hợp thức hóa Thiếu chấm ra.";
  } else if (!effectiveOfficialOutIso) {
    const moDec = missingOutItem?.itemDecision;
    if (moDec?.decisionType === "REGULARIZE_MISSING_OUT" && moDec.approvedOutIso) {
      const nextDateIso = addCalendarDaysIso(ticket.attendance.workDateIso, 1);
      const appOutLocalDate = resolveIsoLocalCalendarDate(moDec.approvedOutIso);
      if (
        appOutLocalDate !== ticket.attendance.workDateIso &&
        appOutLocalDate !== nextDateIso
      ) {
        officialRangeStatus = "INVALID_RANGE";
        officialBlockerCode = "INVALID_APPROVED_RANGE";
        officialBlockerMessage =
          "Giờ chấm ra được duyệt phải thuộc ngày làm việc của ca đột xuất hoặc ngày kế tiếp hợp lệ.";
      } else {
        effectiveOfficialOutIso = moDec.approvedOutIso;
      }
    } else if (
      moDec?.decisionType === "REJECT_MISSING_OUT" ||
      moDec?.decisionType === "REJECT_EXPLANATION"
    ) {
      officialRangeStatus = "REJECTED_MISSING_OUT";
      officialBlockerCode = "VALIDATION_ERROR";
      officialBlockerMessage =
        "Đã từ chối hợp thức hóa giờ chấm ra nên ca đột xuất chưa có mốc giờ kết thúc chính thức hợp lệ. Không thể Duyệt chốt công; vui lòng chọn Từ chối toàn bộ công ca hoặc hợp thức hóa giờ ra khi có bằng chứng hợp lệ.";
    } else {
      officialRangeStatus = "UNRESOLVED_MISSING_OUT";
      officialBlockerCode = "VALIDATION_ERROR";
      officialBlockerMessage =
        "Ca đột xuất đang thiếu giờ chấm ra hợp lệ. Vui lòng xử lý hợp thức hóa giờ chấm ra ở Bước 2 hoặc chọn Từ chối toàn bộ công ca.";
    }
  }

  if (officialRangeStatus === "VALID" && effectiveOfficialInIso && effectiveOfficialOutIso) {
    const offInMs = Date.parse(effectiveOfficialInIso);
    const offOutMs = Date.parse(effectiveOfficialOutIso);
    if (Number.isNaN(offInMs) || Number.isNaN(offOutMs) || offOutMs <= offInMs) {
      officialRangeStatus = "INVALID_RANGE";
      officialBlockerCode = "INVALID_APPROVED_RANGE";
      officialBlockerMessage = "Giờ kết thúc hợp lệ phải muộn hơn Giờ bắt đầu hợp lệ.";
    }
  }

  // Dimension C: Payable Calculation Candidate range (`VALID` vs `UNRESOLVED` vs `INVALID`)
  const effectivePayableStartIso = ev.payableStartCandidateIso ?? null;
  let effectivePayableEndIso = ev.payableEndCandidateIso ?? null;
  let candidateRangeStatus: AdhocFinalizationReadiness["candidateRangeStatus"] = "UNRESOLVED";
  let candidatePayableMinutes: number | null = null;

  if (
    !effectivePayableEndIso &&
    !ev.officialOutIso &&
    effectiveOfficialOutIso &&
    policy &&
    policy.earlyOutThresholdMinutes !== null &&
    policy.lateOutThresholdMinutes !== null
  ) {
    const recomp = recomputeAdhocCandidateForResolvedOut({
      payableStartCandidateIso: effectivePayableStartIso,
      approvedOutIso: effectiveOfficialOutIso,
      baseline,
      policy,
    });
    if (recomp.ok) {
      effectivePayableEndIso = recomp.payableEndCandidateIso;
    } else if (recomp.ok === false && recomp.errorCode === "INVALID_APPROVED_RANGE") {
      candidateRangeStatus = "INVALID";
    }
  }

  if (candidateRangeStatus !== "INVALID") {
    if (!effectivePayableStartIso || !effectivePayableEndIso) {
      // If both Official In and Official Out ARE valid, missing candidate boundaries means an invalid/corrupted snapshot
      candidateRangeStatus = officialRangeStatus === "VALID" ? "INVALID" : "UNRESOLVED";
    } else {
      const cStartMs = Date.parse(effectivePayableStartIso);
      const cEndMs = Date.parse(effectivePayableEndIso);
      if (Number.isNaN(cStartMs) || Number.isNaN(cEndMs) || cEndMs <= cStartMs) {
        candidateRangeStatus = "INVALID";
      } else {
        candidateRangeStatus = "VALID";
        candidatePayableMinutes = Math.round((cEndMs - cStartMs) / 60_000);
      }
    }
  }

  // Priority blocker resolution
  if (standardRangeStatus !== "VALID") {
    return {
      standardRangeStatus,
      officialRangeStatus,
      candidateRangeStatus,
      finalPayableProvenance,
      effectiveOfficialInIso,
      effectiveOfficialOutIso,
      effectivePayableStartIso,
      effectivePayableEndIso,
      candidatePayableMinutes: null,
      canFinalizeApprove: false,
      blockerErrorCode: "INVALID_APPROVED_RANGE",
      blockerMessage: stdBlockerMessage || ADHOC_INVALID_WORK_DATE_MESSAGE,
    };
  }

  if (candidateRangeStatus === "INVALID") {
    return {
      standardRangeStatus,
      officialRangeStatus,
      candidateRangeStatus,
      finalPayableProvenance,
      effectiveOfficialInIso,
      effectiveOfficialOutIso,
      effectivePayableStartIso,
      effectivePayableEndIso,
      candidatePayableMinutes: null,
      canFinalizeApprove: false,
      blockerErrorCode: "INVALID_APPROVED_RANGE",
      blockerMessage: ADHOC_INVALID_CANDIDATE_RANGE_MESSAGE,
    };
  }

  if (officialRangeStatus !== "VALID" || candidateRangeStatus !== "VALID") {
    return {
      standardRangeStatus,
      officialRangeStatus,
      candidateRangeStatus,
      finalPayableProvenance,
      effectiveOfficialInIso,
      effectiveOfficialOutIso,
      effectivePayableStartIso,
      effectivePayableEndIso,
      candidatePayableMinutes: null,
      canFinalizeApprove: false,
      blockerErrorCode: officialBlockerCode || "VALIDATION_ERROR",
      blockerMessage:
        officialBlockerMessage ||
        "Chưa đủ mốc thời gian tính công hợp lệ để Duyệt chốt công ca đột xuất.",
    };
  }

  // BD-SC15-03: Enforce Approved Out Reconciliation validity before allowing Final Approval
  let reconciliationStatus: "NOT_REQUIRED" | "VALID" | "MISSING_OR_STALE" = "NOT_REQUIRED";
  if (
    missingOutItem?.itemDecision?.decisionType === "REGULARIZE_MISSING_OUT" &&
    missingOutItem.itemDecision.approvedOutIso
  ) {
    const reconValidation = validateAdhocApprovedOutReconciliationState({
      ticket,
      item: missingOutItem,
      evaluationVersion: ev.evaluationVersion,
    });
    if (reconValidation.ok === false) {
      reconciliationStatus = "MISSING_OR_STALE";
      return {
        standardRangeStatus: "VALID",
        officialRangeStatus: "VALID",
        candidateRangeStatus: "VALID",
        finalPayableProvenance,
        effectiveOfficialInIso,
        effectiveOfficialOutIso,
        effectivePayableStartIso,
        effectivePayableEndIso,
        candidatePayableMinutes,
        canFinalizeApprove: false,
        reconciliationStatus,
        blockerErrorCode: "VALIDATION_ERROR",
        blockerMessage: reconValidation.message,
      };
    }
    reconciliationStatus = reconValidation.required ? "VALID" : "NOT_REQUIRED";
  }

  return {
    standardRangeStatus: "VALID",
    officialRangeStatus: "VALID",
    candidateRangeStatus: "VALID",
    finalPayableProvenance,
    effectiveOfficialInIso,
    effectiveOfficialOutIso,
    effectivePayableStartIso,
    effectivePayableEndIso,
    candidatePayableMinutes,
    canFinalizeApprove: true,
    reconciliationStatus,
    blockerErrorCode: null,
    blockerMessage: null,
  };
}

/**
 * State-aware Ad-hoc pending/resolved status readback (UI-04, SC14-R31-F02, F03, UI02).
 */
export function resolveAdhocPendingStatusReadback(ticket: ManagerAttendanceTicket): {
  badgeLabel: string;
  statusSummary: string;
  payableStatusLabel: string;
  resolvedCount: number;
  totalCount: number;
  unresolvedCount: number;
} {
  const base = ticket.adhoc?.standardBaseline;
  const ev = ticket.adhoc?.postHocEvaluation;

  if (!base || base.standardTimeStatus !== "CONFIRMED" || !ev) {
    return {
      badgeLabel: "Chờ thiết lập giờ công chuẩn",
      statusSummary: "Chờ thiết lập giờ công chuẩn",
      payableStatusLabel: "Chờ thiết lập giờ công chuẩn",
      resolvedCount: 0,
      totalCount: 0,
      unresolvedCount: 0,
    };
  }

  const readiness = evaluateAdhocFinalizationReadiness(ticket);
  const step2Items = ticket.items.filter((it) => it.evaluationVersion === ev.evaluationVersion);
  const totalCount = step2Items.length;
  const resolvedCount = step2Items.filter(
    (it) => it.itemDecision && it.itemDecision.decisionType !== "PENDING"
  ).length;
  const unresolvedCount = Math.max(0, totalCount - resolvedCount);

  if (
    readiness.standardRangeStatus !== "VALID" ||
    readiness.candidateRangeStatus === "INVALID"
  ) {
    return {
      badgeLabel: "Khoảng thời gian tính công không hợp lệ",
      statusSummary: ADHOC_INVALID_CANDIDATE_RANGE_MESSAGE,
      payableStatusLabel: ADHOC_INVALID_CANDIDATE_RANGE_MESSAGE,
      resolvedCount,
      totalCount,
      unresolvedCount,
    };
  }

  if (ev.hasZeroExceptions) {
    return {
      badgeLabel: "Không có ngoại lệ · Chờ xác nhận duyệt",
      statusSummary: "Không có ngoại lệ cần xử lý · Chờ xác nhận duyệt",
      payableStatusLabel: "Không có ngoại lệ cần xử lý · Chờ xác nhận duyệt",
      resolvedCount: 0,
      totalCount: 0,
      unresolvedCount: 0,
    };
  }

  if (unresolvedCount > 0) {
    return {
      badgeLabel: `Còn ${unresolvedCount} hạng mục hậu kiểm cần xử lý`,
      statusSummary: `Còn ${unresolvedCount} hạng mục hậu kiểm cần xử lý`,
      payableStatusLabel: `Còn ${unresolvedCount} hạng mục hậu kiểm cần xử lý`,
      resolvedCount,
      totalCount,
      unresolvedCount,
    };
  }

  if (readiness.officialRangeStatus === "REJECTED_MISSING_OUT") {
    return {
      badgeLabel: "Thiếu giờ ra chính thức · Không đủ điều kiện duyệt",
      statusSummary:
        "Đã từ chối hợp thức hóa giờ chấm ra · Chưa có giờ kết thúc hợp lệ để duyệt công",
      payableStatusLabel:
        "Đã từ chối hợp thức hóa giờ chấm ra · Chưa có giờ kết thúc hợp lệ để duyệt công",
      resolvedCount,
      totalCount,
      unresolvedCount: 0,
    };
  }

  if (!readiness.canFinalizeApprove) {
    return {
      badgeLabel: "Chưa đủ mốc giờ hợp lệ để duyệt",
      statusSummary:
        readiness.blockerMessage || "Chưa đủ mốc giờ chính thức hợp lệ để duyệt chốt công",
      payableStatusLabel:
        readiness.blockerMessage || "Chưa đủ mốc giờ chính thức hợp lệ để duyệt chốt công",
      resolvedCount,
      totalCount,
      unresolvedCount: 0,
    };
  }

  return {
    badgeLabel: `Đã xử lý ${resolvedCount}/${totalCount} hạng mục hậu kiểm · Chờ xác nhận duyệt`,
    statusSummary: `Đã xử lý ${resolvedCount}/${totalCount} hạng mục hậu kiểm · Chờ xác nhận duyệt`,
    payableStatusLabel: `Đã xử lý ${resolvedCount}/${totalCount} hạng mục hậu kiểm · Chờ xác nhận duyệt`,
    resolvedCount,
    totalCount,
    unresolvedCount: 0,
  };
}

/**
 * Computes deterministic Ad-hoc calculation dependency fingerprint (V2-F02).
 *
 * CRITICAL: Hashes ONLY immutable calculation inputs + baseline + policy + authentic
 * submission Evidence refs. Strictly EXCLUDES Manager item decisions (`itemDecision`) and
 * Ticket concurrency `version` so deciding Item In NEVER self-invalidates `evaluationVersion`
 * before Item Out is decided.
 */
export function computeAdhocCalculationFingerprint(params: {
  ticket: ManagerAttendanceTicket;
  baseline: AdhocStandardBaseline;
  policy: AdhocPolicyConfig;
}): string {
  const { ticket, baseline, policy } = params;
  const authSnaps = Object.values(ticket.adhoc?.authenticItemSubmissions ?? {})
    .map(
      (s) =>
        `${s.sourceSubmissionId}:${s.direction}:${s.itemType}:${s.submissionMode ?? "NONE"}:${s.evidenceSnapshotRef ?? "NONE"}:${s.evidenceAvailability}:${s.isEvidenceRegularizationEligible}:${s.adjustmentAuthorityStatus ?? "UNSET"}:${s.authorizedAdjustmentMinutes ?? s.claimedAdjustmentMinutes ?? "null"}:${s.boundStandardWindowKey ?? "*"}`
    )
    .sort()
    .join("|");

  return [
    `rawIn=${ticket.rawAttendanceFacts.rawInStatus}@${ticket.attendance.rawActualInIso ?? ticket.rawAttendanceFacts.rawActualInTime ?? "null"}`,
    `rawOut=${ticket.rawAttendanceFacts.rawOutStatus}@${ticket.attendance.rawActualOutIso ?? ticket.rawAttendanceFacts.rawActualOutTime ?? "null"}`,
    `sysClose=${ticket.rawAttendanceFacts.closeSource ?? "NONE"}@${ticket.rawAttendanceFacts.systemClosedAt ?? "null"}`,
    `lifecycle=${ticket.attendance.shiftLifecycleState ?? "UNKNOWN"}`,
    `period=${ticket.attendance.payrollPeriodStatus}`,
    `stdIn=${baseline.standardCheckInIso}`,
    `stdOut=${baseline.standardCheckOutIso}`,
    `xmid=${baseline.crossesMidnight ? baseline.crossMidnightAccounting ?? "UNSET" : "SAME_DAY"}`,
    `skill=${baseline.assignedSkillTagId ?? "NONE"}`,
    `policy=${policy.presetId}@${policy.policyVersion}@${policy.policyProvenance}@${policy.unsubmittedItemAuthority}`,
    `thr=${policy.earlyInThresholdMinutes ?? "null"}/${policy.lateInThresholdMinutes ?? "null"}/${policy.earlyOutThresholdMinutes ?? "null"}/${policy.lateOutThresholdMinutes ?? "null"}`,
    `snaps=[${authSnaps}]`,
  ].join(";");
}

function formatBoundWindowIsoPart(iso: string): string {
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]} ${m[4]}`;
}

/**
 * Pure presentation helper distinguishing:
 * 1) Employee never submitted item-level explanation/evidence.
 * 2) Submitted Evidence exists in `authenticItemSubmissions` for this direction,
 *    but its `boundStandardWindowKey` no longer matches the current Step 1 Standard Window
 *    (Option E2.2 §11: "Bằng chứng cần được đối soát lại" — never falsely claim evidence never existed,
 *    and never invent a new production Evidence State or reuse the old adjustment).
 */
export function resolveAdhocNonMatchingSubmittedEvidence(params: {
  ticket: ManagerAttendanceTicket;
  item: ManagerTicketItem;
  baseline: AdhocStandardBaseline | null | undefined;
}): {
  hasNonMatchingSubmission: boolean;
  statusLabel: string;
  detailMessage: string;
  boundWindowDisplay: string | null;
  fileNames: string[];
} | null {
  const { ticket, item, baseline } = params;
  if (!baseline || (item.submissionSituation ?? "NO_SUBMISSION") !== "NO_SUBMISSION") {
    return null;
  }
  const currentWindowKey = `${baseline.standardCheckInIso}__${baseline.standardCheckOutIso}`;
  const snapshots = Object.values(ticket.adhoc?.authenticItemSubmissions ?? {});
  const mismatched = snapshots.find((snap) => {
    if (snap.submissionState !== "SUBMITTED" || !snap.submissionMode) return false;
    if (snap.direction !== item.direction) return false;
    if (!snap.boundStandardWindowKey) return false;
    return snap.boundStandardWindowKey !== currentWindowKey;
  });

  if (!mismatched || !mismatched.boundStandardWindowKey) {
    return null;
  }

  const [rawStart, rawEnd] = mismatched.boundStandardWindowKey.split("__");
  const boundWindowDisplay =
    rawStart && rawEnd
      ? `${formatBoundWindowIsoPart(rawStart)} → ${formatBoundWindowIsoPart(rawEnd)}`
      : mismatched.boundStandardWindowKey;

  const fileNames = mismatched.attachments.map((a) => a.fileName);

  return {
    hasNonMatchingSubmission: true,
    statusLabel: "Bằng chứng cần được đối soát lại",
    detailMessage: boundWindowDisplay
      ? `Nhân viên đã gửi bằng chứng/giải trình gắn với khung giờ chuẩn ${boundWindowDisplay}. Khi đổi sang khung giờ chuẩn hiện tại, mức điều chỉnh cũ không tự động áp dụng lại; dữ liệu bằng chứng gốc vẫn được bảo toàn.`
      : "Nhân viên đã gửi bằng chứng/giải trình gắn với khung giờ chuẩn trước đó nên không tự động áp dụng mức điều chỉnh cũ cho khung giờ hiện tại.",
    boundWindowDisplay,
    fileNames,
  };
}

function buildGeneratedAdhocItem(params: {
  ticket: ManagerAttendanceTicket;
  direction: "IN" | "OUT";
  itemType: ManagerTicketItem["itemType"];
  title: string;
  summary: string;
  deviationMinutes: number | null;
  evaluationVersion: number;
  baselineWindowKey: string;
  policy: AdhocPolicyConfig;
  eligibleOtMinutes?: number | null;
  lateOutThresholdMinutes?: number | null;
}): ManagerTicketItem {
  const { ticket, direction, itemType, baselineWindowKey, evaluationVersion } = params;
  const itemId = `ITEM-${ticket.id}-V${evaluationVersion}-${direction}`;
  const decisionId = `DEC-${itemId}`;

  // V2-F03: Never auto-attach parent TK-MGR-014 reason or unrelated historic Evidence
  // solely by direction or violationType. Bind ONLY matching authentic item snapshot whose
  // boundStandardWindowKey matches (or wildcard undefined for initial scenario fixtures).
  const snapshots = Object.values(ticket.adhoc?.authenticItemSubmissions ?? {});
  const matchedSnap: AdhocAuthenticSubmissionSnapshot | null =
    snapshots.find((snap) => {
      if (snap.direction !== direction) return false;
      if (snap.itemType !== itemType) return false;
      if (snap.targetTicketId && snap.targetTicketId !== ticket.id) return false;
      if (snap.submissionState !== "SUBMITTED" || !snap.submissionMode) return false;
      if (snap.boundStandardWindowKey && snap.boundStandardWindowKey !== baselineWindowKey) {
        return false;
      }
      return true;
    }) ?? null;

  const submissionSituation = matchedSnap
    ? matchedSnap.submissionMode === "EVIDENCE_EXCEPTION"
      ? "EVIDENCE_EXCEPTION"
      : "REASON_ONLY"
    : "NO_SUBMISSION";

  const attachmentIds =
    matchedSnap && matchedSnap.submissionMode === "EVIDENCE_EXCEPTION"
      ? matchedSnap.attachments.map((a) => a.localId)
      : [];

  return {
    itemId,
    itemType,
    direction,
    title: params.title,
    summary: params.summary,
    status: "PENDING",
    deviationMinutes: params.deviationMinutes,
    submissionState: matchedSnap ? "SUBMITTED" : "NOT_SUBMITTED",
    submissionSituation,
    submissionMode: matchedSnap?.submissionMode ?? undefined,
    exceptionCategory: matchedSnap?.exceptionCategory ?? null,
    reason: matchedSnap?.employeeReason ?? null,
    sourceSubmissionId: matchedSnap?.sourceSubmissionId ?? null,
    evaluationVersion,
    submittedSnapshot: matchedSnap ? { ...matchedSnap } : null,
    evidenceSnapshotRef: matchedSnap?.evidenceSnapshotRef ?? null,
    attachmentIds,
    claimedAdjustmentMinutes: matchedSnap?.claimedAdjustmentMinutes ?? null,
    claimedAdjustmentSummary: matchedSnap?.claimedAdjustmentSummary ?? null,
    evidenceAssociationProvenance: matchedSnap ? "DEMO_FIXTURE_MAPPED" : undefined,
    decisionId,
    eligibleOtMinutes: params.eligibleOtMinutes ?? null,
    lateOutThresholdMinutes: params.lateOutThresholdMinutes ?? null,
    itemDecision: {
      decisionId,
      decisionType: "PENDING",
      isViolationOnlyAdjudication: false,
      otApproved: itemType === "LATE_OUT_OT" ? null : undefined,
      recordedOtMinutes: itemType === "LATE_OUT_OT" ? null : undefined,
      payableAdjustmentMinutes: null,
      stagedEvidenceAdjustmentMinutes: null,
      contributionType: "NONE",
      adjustmentProvenance: "NOT_APPLICABLE",
      decisionRevision: 0,
      decidedBy: null,
      decidedAt: null,
      note: null,
    },
  };
}

/**
 * Authoritative Ad-hoc Mini Time Engine (BD-01, BD-02, PLAN-F03, PLAN-F05, SC14-R3-F01).
 *
 * Strictly scoped to Ad-hoc tickets — NEVER called on SC-01..13 normal Attendance tickets.
 *
 * Key Invariants:
 * - Official Time = Valid Raw Actual (NEVER overwritten with Standard fallback!).
 * - Early In (WITHIN & BEYOND): Payable Candidate starts at Standard In (anti-bypass);
 *   Official In = Raw In; NEVER generates an EARLY_IN TicketItem (0 items, 0 pre-shift OT).
 * - Late In / Early Out / Late Out WITHIN (<=): Payable Candidate = Standard In/Out; 0 items; Official = Raw Actual.
 * - Late In / Early Out / Late Out BEYOND (>): No auto-fallback; Official = Raw Actual; generates item (max 1 In + 1 Out).
 * - OT: Reuses calculateCrossMidnightLateOutOt with confirmed Standard Out; 0 from Early In or systemClosedAt.
 */
export function evaluateAdhocMiniTimeWindow(params: {
  ticket: ManagerAttendanceTicket;
  baseline: AdhocStandardBaseline;
  policy: AdhocPolicyConfig;
  evaluationId: string;
  evaluationVersion: number;
  evaluatedAt: string;
}):
  | {
      ok: true;
      evaluation: AdhocPostHocEvaluation;
      generatedItems: ManagerTicketItem[];
    }
  | {
      ok: false;
      errorCode: "ADHOC_POLICY_UNVERIFIED" | "INVALID_APPROVED_RANGE";
      message: string;
    } {
  const { ticket, baseline, policy, evaluationId, evaluationVersion, evaluatedAt } = params;

  if (
    policy.presetId === "UNVERIFIED_UNAVAILABLE" ||
    policy.policyProvenance === "UNVERIFIED_UNAVAILABLE" ||
    policy.earlyInThresholdMinutes === null ||
    policy.lateInThresholdMinutes === null ||
    policy.earlyOutThresholdMinutes === null ||
    policy.lateOutThresholdMinutes === null
  ) {
    return {
      ok: false,
      errorCode: "ADHOC_POLICY_UNVERIFIED",
      message:
        `Chưa có cấu hình ngưỡng thời gian hiệu lực cho chi nhánh ${ticket.employee.branchName}. Không thể chạy hậu kiểm hoặc chốt công khi chưa có chính sách hợp lệ.`,
    };
  }

  const stdInMs = Date.parse(baseline.standardCheckInIso);
  const stdOutMs = Date.parse(baseline.standardCheckOutIso);
  const baselineWindowKey = formatAdhocBaselineWindowKey(
    baseline.standardCheckInIso,
    baseline.standardCheckOutIso
  );

  const rawInIso = resolveAdhocRawPunchIso({
    explicitIso: ticket.attendance.rawActualInIso,
    hhmmTime: ticket.rawAttendanceFacts.rawActualInTime,
    status: ticket.rawAttendanceFacts.rawInStatus,
    workDateIso: ticket.attendance.workDateIso,
  });

  const rawOutIso = resolveAdhocRawPunchIso({
    explicitIso: ticket.attendance.rawActualOutIso,
    hhmmTime: ticket.rawAttendanceFacts.rawActualOutTime,
    status: ticket.rawAttendanceFacts.rawOutStatus,
    workDateIso: ticket.attendance.workDateIso,
  });

  const generatedItems: ManagerTicketItem[] = [];

  // 1. Evaluate IN direction
  let inOutcome: AdhocMiniDirectionOutcome;
  if (!rawInIso) {
    const item = buildGeneratedAdhocItem({
      ticket,
      direction: "IN",
      itemType: "MISSING_IN",
      title: "Thiếu chấm vào sau thiết lập giờ chuẩn",
      summary: `Chưa có dữ liệu chấm vào thực tế đối chiếu với giờ vào chuẩn ${baseline.standardCheckInDisplay}. Hạng mục chiều Vào không thuộc hợp thức hóa Thiếu chấm ra.`,
      deviationMinutes: null,
      evaluationVersion,
      baselineWindowKey,
      policy,
    });
    generatedItems.push(item);
    inOutcome = {
      direction: "IN",
      classification: "MISSING_PUNCH",
      thresholdStatus: "MISSING",
      deviationMinutes: 0,
      thresholdMinutes: null,
      rawActualIso: null,
      rawActualDisplay: "Chưa ghi nhận",
      standardIso: baseline.standardCheckInIso,
      standardDisplay: baseline.standardCheckInDisplay,
      officialIso: null,
      officialDisplay: "Chưa ghi nhận",
      payableBoundaryCandidateIso: null,
      payableBoundaryCandidateDisplay: "Chưa xác định (Thiếu chấm vào)",
      fallbackApplied: false,
      fallbackTarget: "NONE",
      generatedItemId: item.itemId,
    };
  } else {
    const rawInMs = Date.parse(rawInIso);
    const rawInDisplay = formatIsoToShortVnDisplay(rawInIso);
    const diffIn = Math.round((rawInMs - stdInMs) / 60_000);

    if (diffIn === 0) {
      inOutcome = {
        direction: "IN",
        classification: "EXACT",
        thresholdStatus: "EXACT",
        deviationMinutes: 0,
        thresholdMinutes: policy.earlyInThresholdMinutes,
        rawActualIso: rawInIso,
        rawActualDisplay: rawInDisplay,
        standardIso: baseline.standardCheckInIso,
        standardDisplay: baseline.standardCheckInDisplay,
        officialIso: rawInIso,
        officialDisplay: rawInDisplay,
        payableBoundaryCandidateIso: baseline.standardCheckInIso,
        payableBoundaryCandidateDisplay: baseline.standardCheckInDisplay,
        fallbackApplied: false,
        fallbackTarget: "NONE",
        generatedItemId: null,
      };
    } else if (diffIn < 0) {
      // SC14-R3-F01 (FRS v1.4.4.1 §7.5.1 / §7.5.2):
      // Both Early In WITHIN and Early In BEYOND apply Standard In fallback for Payable Boundary,
      // preserve Official In = Raw Actual In, grant 0 pre-shift OT, and NEVER generate an EARLY_IN item!
      const earlyMins = Math.abs(diffIn);
      const isBeyond = earlyMins > policy.earlyInThresholdMinutes;
      inOutcome = {
        direction: "IN",
        classification: "EARLY_IN",
        thresholdStatus: isBeyond ? "BEYOND" : "WITHIN",
        deviationMinutes: earlyMins,
        thresholdMinutes: policy.earlyInThresholdMinutes,
        rawActualIso: rawInIso,
        rawActualDisplay: rawInDisplay,
        standardIso: baseline.standardCheckInIso,
        standardDisplay: baseline.standardCheckInDisplay,
        officialIso: rawInIso,
        officialDisplay: rawInDisplay,
        payableBoundaryCandidateIso: baseline.standardCheckInIso,
        payableBoundaryCandidateDisplay: baseline.standardCheckInDisplay,
        fallbackApplied: true,
        fallbackTarget: "STANDARD_IN",
        generatedItemId: null,
      };
    } else {
      const lateMins = diffIn;
      const isBeyond = lateMins > policy.lateInThresholdMinutes;
      let itemId: string | null = null;
      if (isBeyond) {
        const item = buildGeneratedAdhocItem({
          ticket,
          direction: "IN",
          itemType: "LATE_IN",
          title: `Đi trễ vượt ngưỡng (${lateMins} phút)`,
          summary: `Chấm vào thực tế ${rawInDisplay} trễ ${lateMins}p so với giờ chuẩn ${baseline.standardCheckInDisplay} (vượt ngưỡng ${policy.lateInThresholdMinutes}p).`,
          deviationMinutes: lateMins,
          evaluationVersion,
          baselineWindowKey,
          policy,
        });
        generatedItems.push(item);
        itemId = item.itemId;
      }
      inOutcome = {
        direction: "IN",
        classification: "LATE_IN",
        thresholdStatus: isBeyond ? "BEYOND" : "WITHIN",
        deviationMinutes: lateMins,
        thresholdMinutes: policy.lateInThresholdMinutes,
        rawActualIso: rawInIso,
        rawActualDisplay: rawInDisplay,
        standardIso: baseline.standardCheckInIso,
        standardDisplay: baseline.standardCheckInDisplay,
        officialIso: rawInIso,
        officialDisplay: rawInDisplay,
        payableBoundaryCandidateIso: isBeyond ? rawInIso : baseline.standardCheckInIso,
        payableBoundaryCandidateDisplay: isBeyond
          ? rawInDisplay
          : baseline.standardCheckInDisplay,
        fallbackApplied: !isBeyond,
        fallbackTarget: isBeyond ? "NONE" : "STANDARD_IN",
        generatedItemId: itemId,
      };
    }
  }

  // 2. Evaluate OUT direction (respecting STANDARD_SHIFT_OVERLAP & Missing Out)
  let outOutcome: AdhocMiniDirectionOutcome;
  if (!rawOutIso) {
    const isOverlap =
      ticket.rawAttendanceFacts.closeSource === "STANDARD_SHIFT_OVERLAP" ||
      Boolean(ticket.adhoc?.embeddedMissingOut);
    const item = buildGeneratedAdhocItem({
      ticket,
      direction: "OUT",
      itemType: isOverlap ? "EMBEDDED_MISSING_OUT" : "MISSING_OUT",
      title: isOverlap
        ? "Thiếu chấm ra gộp (Chạm giờ ca tiêu chuẩn)"
        : "Thiếu chấm ra sau thiết lập giờ chuẩn",
      summary: ticket.rawAttendanceFacts.systemClosedAt
        ? `Hệ thống tự đóng lúc ${ticket.rawAttendanceFacts.systemClosedAt}; giờ chấm ra thực tế vẫn chưa ghi nhận. Bắt buộc bằng chứng hợp lệ theo HH-764.`
        : `Chưa có giờ chấm ra thực tế đối chiếu với giờ kết thúc chuẩn ${baseline.standardCheckOutDisplay}.`,
      deviationMinutes: null,
      evaluationVersion,
      baselineWindowKey,
      policy,
    });
    generatedItems.push(item);
    outOutcome = {
      direction: "OUT",
      classification: isOverlap ? "STANDARD_OVERLAP_CLOSED" : "MISSING_PUNCH",
      thresholdStatus: "MISSING",
      deviationMinutes: 0,
      thresholdMinutes: null,
      rawActualIso: null,
      rawActualDisplay: ticket.rawAttendanceFacts.systemClosedAt
        ? `Chưa ghi nhận (Tự đóng lúc ${ticket.rawAttendanceFacts.systemClosedAt})`
        : "Chưa ghi nhận",
      standardIso: baseline.standardCheckOutIso,
      standardDisplay: baseline.standardCheckOutDisplay,
      officialIso: null,
      officialDisplay: "Chưa ghi nhận",
      payableBoundaryCandidateIso: null,
      payableBoundaryCandidateDisplay: "Chưa xác định (Thiếu chấm ra)",
      fallbackApplied: false,
      fallbackTarget: "NONE",
      generatedItemId: item.itemId,
      eligibleOtMinutes: 0,
    };
  } else {
    const rawOutMs = Date.parse(rawOutIso);
    const rawOutDisplay = formatIsoToShortVnDisplay(rawOutIso);
    const diffOut = Math.round((rawOutMs - stdOutMs) / 60_000);

    if (diffOut === 0) {
      outOutcome = {
        direction: "OUT",
        classification: "EXACT",
        thresholdStatus: "EXACT",
        deviationMinutes: 0,
        thresholdMinutes: policy.earlyOutThresholdMinutes,
        rawActualIso: rawOutIso,
        rawActualDisplay: rawOutDisplay,
        standardIso: baseline.standardCheckOutIso,
        standardDisplay: baseline.standardCheckOutDisplay,
        officialIso: rawOutIso,
        officialDisplay: rawOutDisplay,
        payableBoundaryCandidateIso: baseline.standardCheckOutIso,
        payableBoundaryCandidateDisplay: baseline.standardCheckOutDisplay,
        fallbackApplied: false,
        fallbackTarget: "NONE",
        generatedItemId: null,
        eligibleOtMinutes: 0,
      };
    } else if (diffOut < 0) {
      const earlyOutMins = Math.abs(diffOut);
      const isBeyond = earlyOutMins > policy.earlyOutThresholdMinutes;
      let itemId: string | null = null;
      if (isBeyond) {
        const item = buildGeneratedAdhocItem({
          ticket,
          direction: "OUT",
          itemType: "EARLY_OUT",
          title: `Về sớm vượt ngưỡng (${earlyOutMins} phút)`,
          summary: `Chấm ra thực tế ${rawOutDisplay} sớm ${earlyOutMins}p so với giờ chuẩn ${baseline.standardCheckOutDisplay} (vượt ngưỡng ${policy.earlyOutThresholdMinutes}p).`,
          deviationMinutes: earlyOutMins,
          evaluationVersion,
          baselineWindowKey,
          policy,
        });
        generatedItems.push(item);
        itemId = item.itemId;
      }
      outOutcome = {
        direction: "OUT",
        classification: "EARLY_OUT",
        thresholdStatus: isBeyond ? "BEYOND" : "WITHIN",
        deviationMinutes: earlyOutMins,
        thresholdMinutes: policy.earlyOutThresholdMinutes,
        rawActualIso: rawOutIso,
        rawActualDisplay: rawOutDisplay,
        standardIso: baseline.standardCheckOutIso,
        standardDisplay: baseline.standardCheckOutDisplay,
        officialIso: rawOutIso,
        officialDisplay: rawOutDisplay,
        payableBoundaryCandidateIso: isBeyond ? rawOutIso : baseline.standardCheckOutIso,
        payableBoundaryCandidateDisplay: isBeyond
          ? rawOutDisplay
          : baseline.standardCheckOutDisplay,
        fallbackApplied: !isBeyond,
        fallbackTarget: isBeyond ? "NONE" : "STANDARD_OUT",
        generatedItemId: itemId,
        eligibleOtMinutes: 0,
      };
    } else {
      // Late Out -> reuse cross-midnight OT calculation (PLAN-F05)
      const otCalc = calculateCrossMidnightLateOutOt({
        scheduledEndIso: baseline.standardCheckOutIso,
        rawActualOutIso: rawOutIso,
        lateOutThresholdMinutes: policy.lateOutThresholdMinutes,
      });
      const lateOutMins = otCalc.lateOutMinutes;
      const isBeyond = lateOutMins > policy.lateOutThresholdMinutes;
      const eligibleOt = otCalc.eligibleOtMinutes ?? 0;
      let itemId: string | null = null;
      if (isBeyond) {
        const item = buildGeneratedAdhocItem({
          ticket,
          direction: "OUT",
          itemType: "LATE_OUT_OT",
          title: `Ra trễ vượt ngưỡng · OT đủ điều kiện (${eligibleOt} phút)`,
          summary: `Ra trễ ${lateOutMins}p (ngưỡng ${policy.lateOutThresholdMinutes}p) → OT đủ điều kiện ${eligibleOt}p. Cần quyết định All-or-None (Có tính OT / Không tính OT).`,
          deviationMinutes: lateOutMins,
          evaluationVersion,
          baselineWindowKey,
          policy,
          eligibleOtMinutes: eligibleOt,
          lateOutThresholdMinutes: policy.lateOutThresholdMinutes,
        });
        generatedItems.push(item);
        itemId = item.itemId;
      }
      outOutcome = {
        direction: "OUT",
        classification: "LATE_OUT",
        thresholdStatus: isBeyond ? "BEYOND" : "WITHIN",
        deviationMinutes: lateOutMins,
        thresholdMinutes: policy.lateOutThresholdMinutes,
        rawActualIso: rawOutIso,
        rawActualDisplay: rawOutDisplay,
        standardIso: baseline.standardCheckOutIso,
        standardDisplay: baseline.standardCheckOutDisplay,
        officialIso: rawOutIso,
        officialDisplay: rawOutDisplay,
        payableBoundaryCandidateIso: isBeyond ? rawOutIso : baseline.standardCheckOutIso,
        payableBoundaryCandidateDisplay: isBeyond
          ? rawOutDisplay
          : baseline.standardCheckOutDisplay,
        fallbackApplied: !isBeyond,
        fallbackTarget: isBeyond ? "NONE" : "STANDARD_OUT",
        generatedItemId: itemId,
        eligibleOtMinutes: eligibleOt,
      };
    }
  }

  // Candidate interval for Payable Boundaries ONLY (never promoted as Final Shift Payable!)
  // SC14-R31-F02: When both candidate boundaries are determinable, endMs <= startMs MUST fail closed!
  let candidatePayableIntervalMinutes: number | null = null;
  if (inOutcome.payableBoundaryCandidateIso && outOutcome.payableBoundaryCandidateIso) {
    const startMs = Date.parse(inOutcome.payableBoundaryCandidateIso);
    const endMs = Date.parse(outOutcome.payableBoundaryCandidateIso);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      return {
        ok: false,
        errorCode: "INVALID_APPROVED_RANGE",
        message: ADHOC_INVALID_CANDIDATE_RANGE_MESSAGE,
      };
    }
    candidatePayableIntervalMinutes = Math.round((endMs - startMs) / 60_000);
  }

  const dependencyFingerprint = computeAdhocCalculationFingerprint({
    ticket,
    baseline,
    policy,
  });

  const hasZeroExceptions = generatedItems.length === 0;
  const eligibleOtMinutes = outOutcome.eligibleOtMinutes ?? 0;

  const summaryText = hasZeroExceptions
    ? "Không có ngoại lệ cần xử lý"
    : `Phát sinh ${generatedItems.length} hạng mục cần xử lý hậu kiểm ở Bước 2.`;

  return {
    ok: true,
    evaluation: {
      evaluationId,
      evaluationVersion,
      evaluatedAt,
      policyPresetId: policy.presetId,
      policyVersion: policy.policyVersion,
      policyProvenance: policy.policyProvenance,
      unsubmittedItemAuthority: policy.unsubmittedItemAuthority,
      dependencyFingerprint,
      inOutcome,
      outOutcome,
      officialInIso: inOutcome.officialIso,
      officialOutIso: outOutcome.officialIso,
      officialInDisplay: inOutcome.officialDisplay,
      officialOutDisplay: outOutcome.officialDisplay,
      resolvedApprovedOutIso: null,
      resolvedApprovedOutDisplay: null,
      payableStartCandidateIso: inOutcome.payableBoundaryCandidateIso,
      payableEndCandidateIso: outOutcome.payableBoundaryCandidateIso,
      payableStartCandidateDisplay: inOutcome.payableBoundaryCandidateDisplay,
      payableEndCandidateDisplay: outOutcome.payableBoundaryCandidateDisplay,
      candidatePayableIntervalMinutes,
      eligibleOtMinutes,
      recordedOtMinutes: hasZeroExceptions ? 0 : null,
      stagedEvidenceAdjustmentMinutes: 0,
      committedEvidenceAdjustmentMinutes: null,
      effectiveEvidenceAdjustmentMinutes: 0,
      effectiveRecordedOtMinutes: 0,
      exceptionCount: generatedItems.length,
      hasZeroExceptions,
      summaryText,
    },
    generatedItems,
  };
}

export interface AdhocStandardOverlapWarningResult {
  shouldWarn: boolean;
  exceedsSystemClosedAt: boolean;
  overlapsReferenceStandardShift: boolean;
  title: string;
  message: string;
  systemClosedAtDisplay: string | null;
  referenceShiftName: string | null;
  referenceShiftWindowDisplay: string | null;
}

/**
 * Parses a systemClosedAt string ("DD/MM/YYYY HH:mm", ISO-8601, or "HH:mm") into a
 * timezone-aware (+07:00) normalized ISO timestamp for full datetime comparison.
 */
export function parseSystemClosedAtToIso(
  systemClosedAt?: string | null,
  fallbackWorkDateIso?: string | null
): { iso: string; epochMs: number; localDate: string; clockDisplay: string } | null {
  const raw = (systemClosedAt || "").trim();
  if (!raw) return null;

  // Format 1: DD/MM/YYYY HH:mm
  const vnMatch = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (vnMatch) {
    const [, dd, mm, yyyy, hh, min, sec] = vnMatch;
    const localDate = `${yyyy}-${mm}-${dd}`;
    const iso = `${localDate}T${hh}:${min}:${sec || "00"}+07:00`;
    const epochMs = Date.parse(iso);
    if (Number.isNaN(epochMs)) return null;
    return {
      iso,
      epochMs,
      localDate,
      clockDisplay:
        fallbackWorkDateIso && fallbackWorkDateIso !== localDate
          ? `${dd}/${mm}/${yyyy} ${hh}:${min}`
          : `${hh}:${min}`,
    };
  }

  // Format 2: ISO-8601
  const parsedIso = parseApprovedDateTime({
    approvedDateTimeIso: raw,
    fieldLabel: "Mốc đóng ca hệ thống",
    lowerField: "đóng ca hệ thống",
  });
  if (parsedIso.ok) {
    const localDate = parsedIso.normalizedIso.slice(0, 10);
    return {
      iso: parsedIso.normalizedIso,
      epochMs: parsedIso.epochMs,
      localDate,
      clockDisplay:
        fallbackWorkDateIso && fallbackWorkDateIso !== localDate
          ? parsedIso.displayDateTime
          : parsedIso.displayTimeOnly,
    };
  }

  // Format 3: HH:mm anchored to workDateIso
  const hhmmMatch = raw.match(/^(\d{2}):(\d{2})$/);
  if (hhmmMatch && fallbackWorkDateIso) {
    const iso = `${fallbackWorkDateIso}T${hhmmMatch[1]}:${hhmmMatch[2]}:00+07:00`;
    const epochMs = Date.parse(iso);
    if (Number.isNaN(epochMs)) return null;
    return {
      iso,
      epochMs,
      localDate: fallbackWorkDateIso,
      clockDisplay: `${hhmmMatch[1]}:${hhmmMatch[2]}`,
    };
  }

  return null;
}

/**
 * BD-SC15-01 (Human BA Accepted — Option B):
 * Non-blocking Standard Time Overlap Warning evaluator using full normalized datetime
 * timestamps (never HH:mm-only strings).
 *
 * Condition A: proposed Standard Out strictly exceeds (>) systemClosedAt.
 *   Exact boundary (e.g. 13:00 === 13:00) does NOT warn.
 * Condition B: proposed Standard interval [standardIn, standardOut) strictly overlaps
 *   reference Standard Shift B [refStart, refEnd) (stdIn < refEnd && stdOut > refStart).
 *   Touching boundaries (e.g. 10:02–13:00 vs 13:00–21:00) do NOT warn.
 *
 * Strictly advisory / non-blocking: NEVER caps, truncates, or mutates Manager input,
 * Raw Actual, or Standard Shift B.
 */
export function evaluateAdhocStandardOverlapWarning(params: {
  ticket: ManagerAttendanceTicket;
  standardCheckInIso: string;
  standardCheckOutIso: string;
}): AdhocStandardOverlapWarningResult {
  const { ticket, standardCheckInIso, standardCheckOutIso } = params;
  const noWarn: AdhocStandardOverlapWarningResult = {
    shouldWarn: false,
    exceedsSystemClosedAt: false,
    overlapsReferenceStandardShift: false,
    title: "Lưu ý về khung giờ ca đột xuất",
    message: "",
    systemClosedAtDisplay: ticket.rawAttendanceFacts.systemClosedAt ?? null,
    referenceShiftName: ticket.adhoc?.referenceStandardShift?.shiftName ?? null,
    referenceShiftWindowDisplay: ticket.adhoc?.referenceStandardShift
      ? `${ticket.adhoc.referenceStandardShift.scheduledStart}–${ticket.adhoc.referenceStandardShift.scheduledEnd}`
      : null,
  };

  const inParsed = parseApprovedDateTime({
    approvedDateTimeIso: standardCheckInIso,
    fieldLabel: "Giờ bắt đầu ca chuẩn",
    lowerField: "bắt đầu ca chuẩn",
  });
  const outParsed = parseApprovedDateTime({
    approvedDateTimeIso: standardCheckOutIso,
    fieldLabel: "Giờ kết thúc ca chuẩn",
    lowerField: "kết thúc ca chuẩn",
  });
  if (inParsed.ok === false || outParsed.ok === false) {
    return noWarn;
  }
  const stdInMs = inParsed.epochMs;
  const stdOutMs = outParsed.epochMs;
  if (stdOutMs <= stdInMs) {
    return noWarn;
  }

  const workDateIso = ticket.attendance.workDateIso;

  // Condition A: Standard Out strictly exceeds systemClosedAt
  const closedParsed = parseSystemClosedAtToIso(
    ticket.rawAttendanceFacts.systemClosedAt ||
      ticket.adhoc?.embeddedMissingOut?.systemClosedAt ||
      null,
    workDateIso
  );
  const exceedsSystemClosedAt = Boolean(closedParsed && stdOutMs > closedParsed.epochMs);

  // Condition B: Standard interval [stdIn, stdOut) strictly overlaps reference Standard Shift B
  let overlapsReferenceStandardShift = false;
  const refShift = ticket.adhoc?.referenceStandardShift ?? null;
  let refWindowDisplay: string | null = null;
  if (refShift && workDateIso) {
    refWindowDisplay = `${refShift.scheduledStart}–${refShift.scheduledEnd}`;
    const refStartIso = `${workDateIso}T${refShift.scheduledStart}:00+07:00`;
    let refEndIso = `${workDateIso}T${refShift.scheduledEnd}:00+07:00`;
    const refStartMs = Date.parse(refStartIso);
    let refEndMs = Date.parse(refEndIso);
    if (!Number.isNaN(refStartMs) && !Number.isNaN(refEndMs)) {
      if (refEndMs <= refStartMs) {
        // Cross-midnight reference standard shift (e.g. 22:00–06:00+1)
        const nextDateIso = addCalendarDaysIso(workDateIso, 1);
        if (nextDateIso) {
          refEndIso = `${nextDateIso}T${refShift.scheduledEnd}:00+07:00`;
          refEndMs = Date.parse(refEndIso);
        }
      }
      if (!Number.isNaN(refEndMs) && refEndMs > refStartMs) {
        overlapsReferenceStandardShift = stdInMs < refEndMs && stdOutMs > refStartMs;
      }
    }
  }

  if (!exceedsSystemClosedAt && !overlapsReferenceStandardShift) {
    return noWarn;
  }

  const closedClock = closedParsed?.clockDisplay ?? "";
  const refName = refShift?.shiftName ?? "ca tiêu chuẩn liền kề";
  let message = "";
  if (exceedsSystemClosedAt && overlapsReferenceStandardShift) {
    message = `Giờ kết thúc chuẩn đang vượt mốc hệ thống tự đóng ca lúc ${closedClock} và giao với khung giờ ${refName} (${refWindowDisplay}). Vui lòng đối soát lại trước khi tiếp tục hậu kiểm.`;
  } else if (exceedsSystemClosedAt) {
    message = `Giờ kết thúc chuẩn đang vượt mốc hệ thống tự đóng ca lúc ${closedClock}. Vui lòng đối soát lại trước khi tiếp tục hậu kiểm.`;
  } else {
    message = `Khung giờ chuẩn đang giao với khung giờ ${refName} (${refWindowDisplay}). Vui lòng đối soát lại trước khi tiếp tục hậu kiểm.`;
  }

  return {
    shouldWarn: true,
    exceedsSystemClosedAt,
    overlapsReferenceStandardShift,
    title: "Lưu ý về khung giờ ca đột xuất",
    message,
    systemClosedAtDisplay: closedParsed?.clockDisplay ?? ticket.rawAttendanceFacts.systemClosedAt ?? null,
    referenceShiftName: refShift?.shiftName ?? null,
    referenceShiftWindowDisplay: refWindowDisplay,
  };
}

export function formatDurationWithTotalMinutes(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins} phút`;
  const paddedMins = String(mins).padStart(2, "0");
  return `${hours} giờ ${paddedMins} phút (${safe} phút)`;
}

/**
 * Checks whether a ticket belongs strictly to the SC-15 Embedded Missing Out
 * System Closure / Standard Shift Overlap scope (BD-SC15-03).
 * Never matches SC-14 normal Ad-hoc tickets or unrelated ticket types.
 */
export function isSc15OverlapReconciliationScope(ticket: ManagerAttendanceTicket): boolean {
  if (!ticket.adhoc) return false;
  return (
    ticket.adhoc.adhocSubtype === "STANDARD_OVERLAP" ||
    ticket.rawAttendanceFacts.closeSource === "STANDARD_SHIFT_OVERLAP" ||
    ticket.adhoc.embeddedMissingOut?.closeReasonCode === "STANDARD_SHIFT_OVERLAP"
  );
}

export interface AdhocApprovedOutReconciliationEvaluation {
  isSc15OverlapScope: boolean;
  reconciliationRequired: boolean;
  exceedsSystemClosedAt: boolean;
  overlapsStandardShiftSchedule: boolean;
  closureOverrunMinutes: number | null;
  scheduleOverlapMinutes: number | null;
  systemClosedAtIso: string | null;
  systemClosedAtDisplay: string | null;
  referenceShiftCode: string | null;
  referenceShiftName: string | null;
  referenceShiftWindowDisplay: string | null;
  contextAvailability: {
    systemClosureAvailable: boolean;
    referenceShiftAvailable: boolean;
    disclosureMessage: string | null;
  };
  inlineWarningMessage: string | null;
  applicableConditionLabels: string[];
}

/**
 * BD-SC15-03 (Human BA Accepted — Option C: WARNING + MANDATORY RECONCILIATION REASON):
 * Evaluates whether a proposed Approved Out timestamp in SC-15 Step 2 Embedded Missing Out
 * requires Manager reconciliation before staging.
 *
 * Condition A (System Closure Overrun):
 *   proposedApprovedOut > systemClosedAt (full timezone-aware datetime; exact equality 13:00 === 13:00 is FALSE).
 * Condition B (Standard Shift Schedule Overlap):
 *   interval [resolvedOfficialIn, proposedApprovedOut) strictly intersects Shift B [refStart, refEnd)
 *   (cross-midnight safe; touching boundary 13:00 vs 13:00–21:00 has 0 overlap => FALSE).
 *
 * Strictly advisory & reconciliation-triggering ONLY: NEVER auto-caps, auto-truncates,
 * or fabricates missing closure/Shift B metadata.
 */
export function evaluateAdhocApprovedOutReconciliation(params: {
  ticket: ManagerAttendanceTicket;
  resolvedOfficialInIso?: string | null;
  proposedApprovedOutIso?: string | null;
}): AdhocApprovedOutReconciliationEvaluation {
  const { ticket, resolvedOfficialInIso, proposedApprovedOutIso } = params;
  const isScope = isSc15OverlapReconciliationScope(ticket);
  const workDateIso = ticket.attendance.workDateIso;

  const closedParsed = parseSystemClosedAtToIso(
    ticket.rawAttendanceFacts.systemClosedAt ||
      ticket.adhoc?.embeddedMissingOut?.systemClosedAt ||
      null,
    workDateIso
  );
  const refShift = ticket.adhoc?.referenceStandardShift ?? null;
  const refWindowDisplay = refShift
    ? `${refShift.scheduledStart}–${refShift.scheduledEnd}`
    : null;

  let refStartMs: number | null = null;
  let refEndMs: number | null = null;
  if (refShift && workDateIso) {
    const startParsed = Date.parse(`${workDateIso}T${refShift.scheduledStart}:00+07:00`);
    let endParsed = Date.parse(`${workDateIso}T${refShift.scheduledEnd}:00+07:00`);
    if (!Number.isNaN(startParsed) && !Number.isNaN(endParsed)) {
      if (endParsed <= startParsed) {
        const nextDateIso = addCalendarDaysIso(workDateIso, 1);
        if (nextDateIso) {
          endParsed = Date.parse(`${nextDateIso}T${refShift.scheduledEnd}:00+07:00`);
        }
      }
      if (!Number.isNaN(endParsed) && endParsed > startParsed) {
        refStartMs = startParsed;
        refEndMs = endParsed;
      }
    }
  }

  const systemClosureAvailable = closedParsed !== null;
  const referenceShiftAvailable = refStartMs !== null && refEndMs !== null;

  const missingParts: string[] = [];
  if (isScope && !systemClosureAvailable) {
    missingParts.push("thiếu mốc hệ thống tự đóng ca");
  }
  if (isScope && !referenceShiftAvailable) {
    missingParts.push("thiếu thông tin lịch ca tiêu chuẩn liền kề");
  }
  const disclosureMessage =
    missingParts.length > 0
      ? `Chưa đủ dữ liệu đối chiếu đầy đủ (${missingParts.join(", ")}); hệ thống không tự giả định bằng 0.`
      : null;

  const baseEmpty: AdhocApprovedOutReconciliationEvaluation = {
    isSc15OverlapScope: isScope,
    reconciliationRequired: false,
    exceedsSystemClosedAt: false,
    overlapsStandardShiftSchedule: false,
    closureOverrunMinutes: systemClosureAvailable ? 0 : null,
    scheduleOverlapMinutes: referenceShiftAvailable ? 0 : null,
    systemClosedAtIso: closedParsed?.iso ?? null,
    systemClosedAtDisplay:
      closedParsed?.clockDisplay ?? ticket.rawAttendanceFacts.systemClosedAt ?? null,
    referenceShiftCode: refShift?.shiftCode ?? null,
    referenceShiftName: refShift?.shiftName ?? null,
    referenceShiftWindowDisplay: refWindowDisplay,
    contextAvailability: {
      systemClosureAvailable,
      referenceShiftAvailable,
      disclosureMessage,
    },
    inlineWarningMessage: null,
    applicableConditionLabels: [],
  };

  if (!isScope || !proposedApprovedOutIso) {
    return baseEmpty;
  }

  const outParsed = parseApprovedDateTime({
    approvedDateTimeIso: proposedApprovedOutIso,
    fieldLabel: "Giờ chấm ra được duyệt",
    lowerField: "chấm ra được duyệt",
  });
  if (outParsed.ok === false) {
    return baseEmpty;
  }

  const effectiveInIso =
    resolvedOfficialInIso ??
    ticket.adhoc?.postHocEvaluation?.officialInIso ??
    resolveAdhocRawPunchIso({
      explicitIso: ticket.attendance.rawActualInIso,
      hhmmTime: ticket.rawAttendanceFacts.rawActualInTime,
      status: ticket.rawAttendanceFacts.rawInStatus,
      workDateIso,
    });
  const inParsed = effectiveInIso
    ? parseApprovedDateTime({
        approvedDateTimeIso: effectiveInIso,
        fieldLabel: "Giờ chấm vào chính thức",
        lowerField: "chấm vào chính thức",
      })
    : null;

  const outMs = outParsed.epochMs;
  const inMs = inParsed && inParsed.ok ? inParsed.epochMs : null;
  if (inMs !== null && outMs <= inMs) {
    return baseEmpty;
  }

  // Condition A: System Closure Overrun (strict >)
  let exceedsSystemClosedAt = false;
  let closureOverrunMinutes: number | null = systemClosureAvailable ? 0 : null;
  if (closedParsed !== null) {
    if (outMs > closedParsed.epochMs) {
      exceedsSystemClosedAt = true;
      closureOverrunMinutes = Math.max(1, Math.round((outMs - closedParsed.epochMs) / 60_000));
    } else {
      exceedsSystemClosedAt = false;
      closureOverrunMinutes = 0;
    }
  }

  // Condition B: Standard Shift Schedule Overlap (strict positive intersection)
  let overlapsStandardShiftSchedule = false;
  let scheduleOverlapMinutes: number | null = referenceShiftAvailable ? 0 : null;
  if (refStartMs !== null && refEndMs !== null && inMs !== null) {
    const overlapStart = Math.max(inMs, refStartMs);
    const overlapEnd = Math.min(outMs, refEndMs);
    if (overlapEnd > overlapStart) {
      overlapsStandardShiftSchedule = true;
      scheduleOverlapMinutes = Math.max(1, Math.round((overlapEnd - overlapStart) / 60_000));
    } else {
      overlapsStandardShiftSchedule = false;
      scheduleOverlapMinutes = 0;
    }
  } else if (refStartMs !== null && refEndMs !== null && inMs === null) {
    scheduleOverlapMinutes = null;
  }

  const reconciliationRequired = exceedsSystemClosedAt || overlapsStandardShiftSchedule;
  const applicableConditionLabels: string[] = [];
  if (exceedsSystemClosedAt && closureOverrunMinutes !== null) {
    applicableConditionLabels.push(
      `Vượt mốc tự đóng ca: ${closureOverrunMinutes} phút${
        closureOverrunMinutes >= 60 ? ` (${formatDurationWithTotalMinutes(closureOverrunMinutes).split(" (")[0]})` : ""
      }`
    );
  }
  if (overlapsStandardShiftSchedule && scheduleOverlapMinutes !== null) {
    applicableConditionLabels.push(
      `Giao với lịch ca tiêu chuẩn: ${scheduleOverlapMinutes} phút${
        scheduleOverlapMinutes >= 60 ? ` (${formatDurationWithTotalMinutes(scheduleOverlapMinutes).split(" (")[0]})` : ""
      }`
    );
  }

  let inlineWarningMessage: string | null = null;
  if (reconciliationRequired) {
    inlineWarningMessage =
      "Giờ ra được đề xuất vượt mốc hệ thống tự đóng ca hoặc giao với khung giờ ca tiêu chuẩn. Cần đối soát trước khi hợp thức hóa.";
  }

  return {
    isSc15OverlapScope: isScope,
    reconciliationRequired,
    exceedsSystemClosedAt,
    overlapsStandardShiftSchedule,
    closureOverrunMinutes,
    scheduleOverlapMinutes,
    systemClosedAtIso: closedParsed?.iso ?? null,
    systemClosedAtDisplay:
      closedParsed?.clockDisplay ?? ticket.rawAttendanceFacts.systemClosedAt ?? null,
    referenceShiftCode: refShift?.shiftCode ?? null,
    referenceShiftName: refShift?.shiftName ?? null,
    referenceShiftWindowDisplay: refWindowDisplay,
    contextAvailability: {
      systemClosureAvailable,
      referenceShiftAvailable,
      disclosureMessage,
    },
    inlineWarningMessage,
    applicableConditionLabels,
  };
}

/**
 * Authoritative validator verifying that a staged REGULARIZE_MISSING_OUT decision
 * satisfies BD-SC15-03 reconciliation requirements (and is not stale or tampered).
 */
export function validateAdhocApprovedOutReconciliationState(params: {
  ticket: ManagerAttendanceTicket;
  item: ManagerTicketItem;
  evaluationVersion: number;
}):
  | {
      ok: true;
      required: boolean;
      evaluation: AdhocApprovedOutReconciliationEvaluation;
      record: AdhocApprovedOutReconciliationRecord | null;
    }
  | {
      ok: false;
      errorCode: "VALIDATION_ERROR" | "STALE_ADHOC_EVALUATION";
      message: string;
    } {
  const { ticket, item, evaluationVersion } = params;
  const dec = item.itemDecision;
  const evalRes = evaluateAdhocApprovedOutReconciliation({
    ticket,
    resolvedOfficialInIso: ticket.adhoc?.postHocEvaluation?.officialInIso ?? null,
    proposedApprovedOutIso: dec?.approvedOutIso ?? null,
  });

  if (!evalRes.reconciliationRequired) {
    return {
      ok: true,
      required: false,
      evaluation: evalRes,
      record: null,
    };
  }

  const recon = dec?.reconciliation ?? null;
  if (!recon || recon.required !== true) {
    return {
      ok: false,
      errorCode: "VALIDATION_ERROR",
      message:
        "Giờ chấm ra đề xuất vượt mốc hệ thống tự đóng ca hoặc giao với lịch ca tiêu chuẩn nhưng chưa hoàn tất đối soát bắt buộc. Vui lòng đối soát lại hạng mục giờ chấm ra trước khi Duyệt chốt công.",
    };
  }
  if (recon.evidenceReviewedConfirmed !== true) {
    return {
      ok: false,
      errorCode: "VALIDATION_ERROR",
      message:
        "Thiếu xác nhận đã đối chiếu bằng chứng cho giờ chấm ra vượt mốc tự đóng ca. Vui lòng xác nhận đối soát lại ở Bước 2.",
    };
  }
  if (!recon.reconciliationReason || recon.reconciliationReason.trim().length === 0) {
    return {
      ok: false,
      errorCode: "VALIDATION_ERROR",
      message:
        "Thiếu lý do đối soát bắt buộc cho giờ chấm ra vượt mốc tự đóng ca. Vui lòng nhập lý do đối soát ở Bước 2.",
    };
  }
  if (recon.reviewedApprovedOutIso !== dec?.approvedOutIso) {
    return {
      ok: false,
      errorCode: "STALE_ADHOC_EVALUATION",
      message:
        "Giờ chấm ra đã thay đổi so với bản đối soát trước đó. Vui lòng đối soát lại giờ ra mới trước khi Duyệt chốt công.",
    };
  }
  if (recon.evaluationVersion !== evaluationVersion) {
    return {
      ok: false,
      errorCode: "STALE_ADHOC_EVALUATION",
      message:
        "Bản đối soát giờ chấm ra thuộc phiên bản hậu kiểm cũ đã hết hiệu lực. Vui lòng đối soát lại trên kết quả hậu kiểm hiện tại.",
    };
  }
  if (
    evalRes.systemClosedAtDisplay &&
    recon.systemClosedAtDisplay &&
    recon.systemClosedAtDisplay !== evalRes.systemClosedAtDisplay
  ) {
    return {
      ok: false,
      errorCode: "STALE_ADHOC_EVALUATION",
      message:
        "Mốc hệ thống tự đóng ca đã thay đổi so với thời điểm đối soát. Vui lòng đối soát lại trước khi Duyệt chốt công.",
    };
  }
  if (
    evalRes.referenceShiftCode &&
    recon.referenceShiftCode &&
    recon.referenceShiftCode !== evalRes.referenceShiftCode
  ) {
    return {
      ok: false,
      errorCode: "STALE_ADHOC_EVALUATION",
      message:
        "Thông tin ca tiêu chuẩn liền kề đã thay đổi so với thời điểm đối soát. Vui lòng đối soát lại trước khi Duyệt chốt công.",
    };
  }

  return {
    ok: true,
    required: true,
    evaluation: evalRes,
    record: recon,
  };
}

/**
 * Authoritative Terminal Readback formatter for Ad-hoc Tickets (SC14-F02, BD-03, UI-04, SC14-R3-F05, BD-SC15-02, BD-SC15-03).
 * Never emits pending action guidance ("Cần thiết lập & hậu kiểm") once terminal.
 */
export function formatAdhocTerminalSummary(ticket: ManagerAttendanceTicket): {
  badgeLabel: string;
  headline: string;
  detailText: string;
} {
  if (ticket.status === "REJECTED") {
    if (ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET") {
      const shiftB = ticket.adhoc?.referenceStandardShift;
      if (ticket.adhoc?.adhocSubtype === "STANDARD_OVERLAP" && shiftB) {
        return {
          badgeLabel: "Đã từ chối toàn bộ công ca",
          headline: "Đã từ chối toàn bộ công ca",
          detailText: `Ca đột xuất A không được tính công (0 giờ). Chỉ áp dụng cho ca đột xuất này; ${shiftB.shiftName} (${shiftB.scheduledStart}–${shiftB.scheduledEnd}) được giữ nguyên độc lập. Dữ liệu chấm công thực tế, mốc hệ thống tự đóng và lịch sử xử lý vẫn được bảo toàn.`,
        };
      }
      return {
        badgeLabel: "Đã từ chối toàn bộ công ca",
        headline: "Đã từ chối toàn bộ công ca",
        detailText:
          "Ca này không được tính công. Dữ liệu chấm công thực tế và lịch sử xử lý vẫn được bảo toàn.",
      };
    }
    const histOt =
      ticket.currentDecision?.historicalStagedOtMinutes ??
      ticket.adhoc?.postHocEvaluation?.historicalStagedOtMinutes ??
      0;
    const histAdj =
      ticket.currentDecision?.historicalStagedEvidenceAdjustmentMinutes ??
      ticket.adhoc?.postHocEvaluation?.historicalStagedEvidenceAdjustmentMinutes ??
      0;
    const hasExplicitZeroEffective =
      ticket.currentDecision?.effectiveEvidenceAdjustmentMinutes === 0 ||
      ticket.adhoc?.postHocEvaluation?.effectiveEvidenceAdjustmentMinutes === 0;
    const suppressedParts: string[] = [];
    if (histAdj > 0) {
      suppressedParts.push(
        `Điều chỉnh ngoại lệ đã chọn trước đó (+${histAdj} phút) không còn hiệu lực do yêu cầu ghi nhận ca bổ sung đã bị từ chối`
      );
    }
    if (histOt > 0) {
      suppressedParts.push(
        `OT đã chọn trước đó (${histOt} phút) không còn hiệu lực do yêu cầu ghi nhận ca bổ sung đã bị từ chối`
      );
    }
    const suppressedText =
      suppressedParts.length > 0 ? ` ${suppressedParts.join("; ")}.` : "";
    const effectivenessClause = hasExplicitZeroEffective
      ? "Điều chỉnh công có hiệu lực = 0 phút, OT có hiệu lực = 0 phút."
      : "Chưa đối soát hiệu lực điều chỉnh công từ bản ghi lịch sử (không tự động cam kết cộng công).";
    return {
      badgeLabel: "Đã từ chối yêu cầu ca bổ sung (Bản ghi lịch sử)",
      headline: "Từ chối yêu cầu ghi nhận ca bổ sung (Dữ liệu lịch sử)",
      detailText:
        `Bản ghi lịch sử từ chối yêu cầu ghi nhận ca bổ sung. ${effectivenessClause}${suppressedText} Dữ liệu chấm công thực tế được bảo toàn.`,
    };
  }

  if (ticket.status === "CANCELLED") {
    return {
      badgeLabel: "Đã hủy",
      headline: "Phiếu ca đột xuất đã hủy",
      detailText: "Không còn thao tác khả dụng trên phiếu đã kết thúc.",
    };
  }

  const base = ticket.adhoc?.standardBaseline;
  const ev = ticket.adhoc?.postHocEvaluation;
  const regularizedOut = ev?.resolvedApprovedOutDisplay || ticket.attendance.approvedOutTime || null;
  const effectiveOut = regularizedOut || ev?.officialOutDisplay || "Chưa ghi nhận";
  const systemClosedAt = ticket.rawAttendanceFacts.systemClosedAt;
  const missingOutItem = ev
    ? ticket.items.find(
        (it) =>
          it.evaluationVersion === ev.evaluationVersion &&
          (it.itemType === "EMBEDDED_MISSING_OUT" || it.itemType === "MISSING_OUT")
      )
    : undefined;
  const recon = missingOutItem?.itemDecision?.reconciliation ?? null;

  const officialInMs = ev?.officialInIso ? Date.parse(ev.officialInIso) : NaN;
  const officialOutMs = ev?.resolvedApprovedOutIso
    ? Date.parse(ev.resolvedApprovedOutIso)
    : ev?.officialOutIso
    ? Date.parse(ev.officialOutIso)
    : NaN;
  const officialDurationMins =
    !Number.isNaN(officialInMs) && !Number.isNaN(officialOutMs) && officialOutMs > officialInMs
      ? Math.round((officialOutMs - officialInMs) / 60_000)
      : null;

  const adjMins =
    ticket.currentDecision?.effectiveEvidenceAdjustmentMinutes ??
    ticket.currentDecision?.committedEvidenceAdjustmentMinutes ??
    ev?.committedEvidenceAdjustmentMinutes ??
    0;
  const otMins = ticket.currentDecision?.recordedOtMinutes ?? ev?.recordedOtMinutes ?? 0;
  const extraParts: string[] = [];
  if (systemClosedAt) {
    extraParts.push(`Mốc đóng vận hành: ${systemClosedAt}`);
  }
  if (regularizedOut) {
    extraParts.push(
      `Giờ ra đã hợp thức hóa: ${regularizedOut} (Giờ ra thực tế vẫn chưa ghi nhận)`
    );
    if (officialDurationMins !== null) {
      extraParts.push(
        `Thời lượng chấm công chính thức: ${formatDurationWithTotalMinutes(officialDurationMins)}`
      );
    }
    if (recon?.required && recon.evidenceReviewedConfirmed) {
      extraParts.push("Đã đối soát giờ ra vượt mốc tự đóng ca");
    }
  }
  if (typeof adjMins === "number" && adjMins > 0) {
    extraParts.push(`Điều chỉnh công ngoại lệ: +${adjMins} phút`);
  }
  if (typeof otMins === "number" && otMins > 0) {
    extraParts.push(`OT được ghi nhận: ${otMins} phút`);
  }
  const extraSegment = extraParts.length > 0 ? ` · ${extraParts.join(" · ")}` : "";

  return {
    badgeLabel: "Đã hoàn tất Thiết lập & Hậu kiểm",
    headline: regularizedOut
      ? "Đã hoàn tất duyệt chốt công ca đột xuất"
      : ticket.currentDecision?.decisionLabel
      ? formatDecisionLabelForDisplay(ticket.currentDecision.decisionLabel)
      : "Đã duyệt ca đột xuất",
    detailText: base && ev
      ? `Giờ chuẩn ${base.standardCheckInDisplay} → ${base.standardCheckOutDisplay} · Giờ chấm công chính thức ${ev.officialInDisplay} → ${effectiveOut}${extraSegment} · Kết quả công cuối cùng do hệ thống tính công xác nhận.`
      : "Đã hoàn tất thiết lập giờ chuẩn & hậu kiểm. Kết quả công cuối cùng do hệ thống tính công xác nhận.",
  };
}

/**
 * Strict SC-21 (BD-SC21-01) scope predicate.
 * Returns true ONLY for system auto-cancelled Missing Check-in tickets carrying structured autoCancellationContext.
 * Guarantees active PENDING Missing Check-in tickets and all other ticket types remain 100% unchanged.
 */
export function isAutoCancelledMissingCheckIn(
  ticket: Pick<
    ManagerAttendanceTicket,
    "violationType" | "status" | "autoCancellationContext"
  >
): boolean {
  return (
    ticket.violationType === "MISSING_CHECK_IN" &&
    ticket.status === "CANCELLED" &&
    Boolean(ticket.autoCancellationContext)
  );
}







