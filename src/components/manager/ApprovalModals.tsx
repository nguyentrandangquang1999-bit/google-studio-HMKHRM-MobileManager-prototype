import React, { useState, useEffect } from "react";
import {
  X,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Lock,
  ShieldAlert,
  RotateCcw,
  Info,
  Paperclip,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import {
  TICKET_STATUS_META,
  type AdhocApprovedOutReconciliationInput,
  type AdhocCrossMidnightAccounting,
  type AdhocPolicyConfig,
  type DecisionImpactPreview,
  type EvidenceAttachment,
  type ManagerAttendanceTicket,
  type ManagerDecisionCode,
  type ManagerTicketEligibility,
  type ManagerTicketItem,
} from "@/types/managerTicketApproval";
import { DEMO_ADHOC_SKILLS } from "@/data/managerDemoTickets";
import {
  checkAdhocCrossesMidnight,
  evaluateAdhocStandardOverlapWarning,
  formatAttendanceActionLabel,
  formatCompactItemScopeTitle,
  formatCrossMidnightAccountingLabel,
  formatDecisionLabelForDisplay,
  formatDurationWithTotalMinutes,
  formatPayableDisplayLabel,
  formatSecurityViolationTypeLabel,
  formatSubmissionModeLabel,
  formatTravelCrossBranchDisplay,
  formatViolationPrimaryLabel,
  isAdhocTicketClassification,
  resolveAdhocOccurrenceDateWindow,
  resolveAdhocRawPunchIso,
  resolveSecurityNextActionGuidance,
  resolveTicketOtMetrics,
  validateAdhocOccurrenceDateContext,
  validateAdhocStandardSetup,
  type AdhocApprovedOutReconciliationEvaluation,
  type AdhocStandardOverlapWarningResult,
} from "@/lib/managerPresentationLabels";
import { cn } from "@/lib/utils";

/* ============================================================================
 * SCREEN M13 — APPROVE CONFIRMATION SHEET (including Setup & Post-Audit)
 * ============================================================================ */
interface ApproveConfirmSheetProps {
  open: boolean;
  preview: DecisionImpactPreview | null;
  ticket: ManagerAttendanceTicket;
  isSetupPostAudit?: boolean;
  onClose: () => void;
  onConfirm: (note: string) => void;
}

export function ApproveConfirmSheet({
  open,
  preview,
  ticket,
  isSetupPostAudit = false,
  onClose,
  onConfirm,
}: ApproveConfirmSheetProps) {
  const [note, setNote] = useState("");

  useEffect(() => {
    if (open) setNote("");
  }, [open]);

  return (
    <AnimatePresence>
      {open && preview && (
        <div className="fixed inset-0 z-[85] flex items-end justify-center bg-slate-900/55 backdrop-blur-[2px]">
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 320 }}
            className="w-full max-w-md bg-white rounded-t-3xl max-h-[86dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 pt-3 pb-3 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 font-display">
                  {isSetupPostAudit
                    ? "Xác nhận Thiết lập & Qua bước hậu kiểm"
                    : preview.travelPreview
                    ? preview.travelPreview.allComponentsRejected
                      ? "Xác nhận từ chối công di chuyển"
                      : "Xác nhận kết quả xét duyệt di chuyển"
                    : "Xác nhận duyệt Ticket"}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {ticket.ticketCode}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3.5 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Loại Ticket</span>
                  <span className="font-bold text-slate-900 text-right">
                    {formatViolationPrimaryLabel(ticket.violationType, ticket.violationLabel)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Nhân viên</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {preview.employeeName} ({preview.employeeCode})
                  </span>
                </div>
                {preview.travelPreview ? (() => {
                  const cb = formatTravelCrossBranchDisplay(preview.travelPreview);
                  return (
                    <div className="pt-2 border-t border-slate-200 space-y-2">
                      <p className="text-[11px] font-bold text-[#446E8A]">
                        Bước 1 · Đối chiếu chặng di chuyển ({cb.directionLabel})
                      </p>
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-xl bg-white border border-slate-200 p-2 space-y-0.5">
                          <span className="text-[10px] text-slate-500 block">{cb.sourceHeading}</span>
                          <span className="font-bold text-slate-900 block">{cb.sourceBranchName}</span>
                          <span className="text-[10px] text-slate-500 block">{cb.sourceShiftName}</span>
                          <span className="font-mono font-bold text-[#446E8A] block pt-0.5">
                            {cb.sourcePunchLabel}: {cb.sourcePunchTime}
                          </span>
                        </div>
                        <div className="rounded-xl bg-white border border-slate-200 p-2 space-y-0.5">
                          <span className="text-[10px] text-slate-500 block">{cb.destinationHeading}</span>
                          <span className="font-bold text-slate-900 block">{cb.destinationBranchName}</span>
                          <span className="text-[10px] text-slate-500 block">{cb.destinationShiftName}</span>
                          <span className="font-mono font-bold text-[#446E8A] block pt-0.5">
                            {cb.destinationPunchLabel}: {cb.destinationPunchTime}
                          </span>
                        </div>
                      </div>
                      <p className="text-[11px] font-semibold text-slate-700">
                        {cb.intervalSummaryText}
                      </p>
                    </div>
                  );
                })() : (
                  <>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Ca làm việc</span>
                      <span className="font-semibold text-slate-800 text-right">
                        {preview.relatedShiftLabel}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-[11px] text-slate-500 block">Giờ vào thực tế</span>
                        <span className="font-mono font-bold text-slate-900">{preview.rawActualIn}</span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-500 block">Giờ ra thực tế</span>
                        <span className="font-mono font-bold text-slate-900">{preview.rawActualOut}</span>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {preview.otPreview && (
                <div className="bg-[#F0F6FA] border border-[#558BAD]/30 rounded-2xl p-3.5 space-y-1.5 text-[11px]">
                  <p className="text-xs font-bold text-slate-900">Chi tiết quyết định OT (All-or-None)</p>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Giờ kết thúc ca</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {preview.otPreview.scheduledEndDisplay}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Chấm ra thực tế</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {preview.otPreview.rawActualOutDisplay}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Thời gian ra trễ thực tế</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {preview.otPreview.lateOutMinutes !== null
                        ? `${preview.otPreview.lateOutMinutes} phút`
                        : "Chưa xác định"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Ngưỡng không tính OT</span>
                    <span className="font-mono font-semibold text-slate-700">
                      {preview.otPreview.lateOutThresholdMinutes !== null
                        ? `${preview.otPreview.lateOutThresholdMinutes} phút`
                        : "Chưa xác định"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">OT đủ điều kiện</span>
                    <span className="font-mono font-bold text-[#446E8A]">
                      {preview.otPreview.eligibleOtMinutes !== null
                        ? `${preview.otPreview.eligibleOtMinutes} phút`
                        : "Chưa xác định"}
                    </span>
                  </div>
                  <div className="pt-1.5 border-t border-[#558BAD]/20 space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">Quyết định đã chọn</span>
                      <strong className="text-[#446E8A]">
                        {preview.otPreview.otApproved ? "Có tính OT" : "Không tính OT"}
                      </strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">OT dự kiến ghi nhận</span>
                      <span className="font-mono font-extrabold text-slate-900">
                        {preview.otPreview.expectedRecordedOtMinutes !== null
                          ? `${preview.otPreview.expectedRecordedOtMinutes} phút`
                          : "Chưa xác định"}
                      </span>
                    </div>
                  </div>
                  {preview.otPreview.evidenceFileNames.length > 0 && (
                    <p className="text-slate-600 pt-1 border-t border-[#558BAD]/15 truncate">
                      Bằng chứng:{" "}
                      <span className="font-medium text-slate-800">
                        {preview.otPreview.evidenceFileNames.join(", ")}
                      </span>
                    </p>
                  )}
                </div>
              )}

              {preview.missingOutPreview && (
                <div className="bg-[#F0F6FA] border border-[#558BAD]/30 rounded-2xl p-3.5 space-y-1.5 text-[11px]">
                  <p className="text-xs font-bold text-slate-900">
                    Chi tiết hợp thức hóa giờ chấm ra
                  </p>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Chiều bị thiếu</span>
                    <span className="font-semibold text-slate-900">Chấm ra (Check-Out)</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Check-in thực tế</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {preview.missingOutPreview.rawActualInDisplay}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Check-out thực tế</span>
                    <span className="font-mono font-semibold text-amber-800">
                      {preview.missingOutPreview.rawActualOutDisplay}
                    </span>
                  </div>
                  {preview.missingOutPreview.systemClosedAtDisplay && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">Mốc hệ thống tự đóng</span>
                      <span className="font-mono font-semibold text-amber-800">
                        {preview.missingOutPreview.systemClosedAtDisplay}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between gap-2 pt-1.5 border-t border-[#558BAD]/20">
                    <span className="text-slate-700 font-semibold">Giờ chấm ra được duyệt</span>
                    <span className="font-mono font-extrabold text-[#446E8A]">
                      {preview.missingOutPreview.proposedApprovedOutDisplay}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Hình thức nộp</span>
                    <span className="font-medium text-slate-800">
                      {preview.missingOutPreview.submissionModeLabel}
                    </span>
                  </div>
                  <div className="flex justify-between items-start gap-2">
                    <span className="text-slate-600 shrink-0">Trạng thái bằng chứng</span>
                    <span className="font-medium text-emerald-700 text-right">
                      {preview.missingOutPreview.evidenceGateLabel}
                    </span>
                  </div>
                  {preview.missingOutPreview.evidenceFileNames.length > 0 && (
                    <p className="text-slate-600 pt-1 border-t border-[#558BAD]/15 truncate">
                      Tệp bằng chứng:{" "}
                      <span className="font-medium text-slate-800">
                        {preview.missingOutPreview.evidenceFileNames.join(", ")}
                      </span>
                    </p>
                  )}
                  <p className="text-slate-700 pt-1 border-t border-[#558BAD]/15 leading-relaxed">
                    {preview.missingOutPreview.expectedAttendanceResolution}
                  </p>
                </div>
              )}

              {preview.missingInPreview && (
                <div className="bg-[#F0F6FA] border border-[#558BAD]/30 rounded-2xl p-3.5 space-y-1.5 text-[11px]">
                  <p className="text-xs font-bold text-slate-900">
                    Chi tiết hợp thức hóa giờ chấm vào
                  </p>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Chiều bị thiếu</span>
                    <span className="font-semibold text-slate-900">Chấm vào (Check-In)</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Check-in thực tế</span>
                    <span className="font-mono font-semibold text-amber-800">
                      {preview.missingInPreview.rawActualInDisplay}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Check-out thực tế</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {preview.missingInPreview.rawActualOutDisplay}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 pt-1.5 border-t border-[#558BAD]/20">
                    <span className="text-slate-700 font-semibold">Giờ chấm vào được duyệt</span>
                    <span className="font-mono font-extrabold text-[#446E8A]">
                      {preview.missingInPreview.proposedApprovedInDisplay}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Hình thức nộp</span>
                    <span className="font-medium text-slate-800">
                      {preview.missingInPreview.submissionModeLabel}
                    </span>
                  </div>
                  <div className="flex justify-between items-start gap-2">
                    <span className="text-slate-600 shrink-0">Trạng thái bằng chứng</span>
                    <span className="font-medium text-emerald-700 text-right">
                      {preview.missingInPreview.evidenceGateLabel}
                    </span>
                  </div>
                  {preview.missingInPreview.evidenceFileNames.length > 0 && (
                    <p className="text-slate-600 pt-1 border-t border-[#558BAD]/15 truncate">
                      Tệp bằng chứng:{" "}
                      <span className="font-medium text-slate-800">
                        {preview.missingInPreview.evidenceFileNames.join(", ")}
                      </span>
                    </p>
                  )}
                  <p className="text-slate-700 pt-1 border-t border-[#558BAD]/15 leading-relaxed">
                    {preview.missingInPreview.expectedAttendanceResolution}
                  </p>
                </div>
              )}

              {preview.missingBothPreview && (
                <div className="bg-[#F0F6FA] border border-[#558BAD]/30 rounded-2xl p-3.5 space-y-1.5 text-[11px]">
                  <p className="text-xs font-bold text-slate-900">
                    Chi tiết hợp thức hóa giờ chấm vào &amp; ra
                  </p>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Chiều bị thiếu</span>
                    <span className="font-semibold text-slate-900">Cả Chấm vào và Chấm ra</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Check-in thực tế</span>
                    <span className="font-mono font-semibold text-amber-800">
                      {preview.missingBothPreview.rawActualInDisplay}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Check-out thực tế</span>
                    <span className="font-mono font-semibold text-amber-800">
                      {preview.missingBothPreview.rawActualOutDisplay}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Giờ ca theo lịch</span>
                    <span className="font-mono font-semibold text-slate-800">
                      {preview.missingBothPreview.scheduledStartDisplay} –{" "}
                      {preview.missingBothPreview.scheduledEndDisplay.slice(-5)}
                    </span>
                  </div>
                  <div className="pt-1.5 border-t border-[#558BAD]/20 space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-700 font-semibold">Giờ chấm vào được duyệt</span>
                      <span className="font-mono font-extrabold text-[#446E8A]">
                        {preview.missingBothPreview.proposedApprovedInDisplay}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-700 font-semibold">Giờ chấm ra được duyệt</span>
                      <span className="font-mono font-extrabold text-[#446E8A]">
                        {preview.missingBothPreview.proposedApprovedOutDisplay}
                      </span>
                    </div>
                  </div>
                  <div className="flex justify-between gap-2 pt-1 border-t border-[#558BAD]/15">
                    <span className="text-slate-600">Hình thức nộp</span>
                    <span className="font-medium text-slate-800">
                      {preview.missingBothPreview.submissionModeLabel}
                    </span>
                  </div>
                  <div className="flex justify-between items-start gap-2">
                    <span className="text-slate-600 shrink-0">Trạng thái bằng chứng</span>
                    <span className="font-medium text-emerald-700 text-right">
                      {preview.missingBothPreview.evidenceGateLabel}
                    </span>
                  </div>
                  {preview.missingBothPreview.evidenceFileNames.length > 0 && (
                    <p className="text-slate-600 pt-1 border-t border-[#558BAD]/15 break-words">
                      Tệp bằng chứng:{" "}
                      <span className="font-medium text-slate-800">
                        {preview.missingBothPreview.evidenceFileNames.join(", ")}
                      </span>
                    </p>
                  )}
                  <p className="text-slate-700 pt-1 border-t border-[#558BAD]/15 leading-relaxed">
                    {preview.missingBothPreview.expectedAttendanceResolution}
                  </p>
                </div>
              )}

              {preview.securityApprovePreview && (
                <div className="bg-[#F0F6FA] border border-[#558BAD]/30 rounded-2xl p-3.5 space-y-1.5 text-[11px]">
                  <p className="text-xs font-bold text-slate-900">
                    {preview.securityApprovePreview.attendanceAction === "CHECK_OUT"
                      ? "Kết quả xét duyệt Check-Out bảo mật"
                      : "Kết quả xét duyệt Check-In bảo mật"}
                  </p>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Loại vi phạm bảo mật</span>
                    <span className="font-semibold text-slate-900">
                      {preview.securityApprovePreview.violationTypeLabel}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Hành động chấm công</span>
                    <span className="font-semibold text-slate-900">
                      {preview.securityApprovePreview.attendanceActionLabel}
                    </span>
                  </div>
                  {typeof preview.securityApprovePreview.gpsDistanceMeters === "number" && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">Khoảng cách GPS đo được</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {preview.securityApprovePreview.gpsDistanceMeters}m
                        {typeof preview.securityApprovePreview.allowedRadiusMeters === "number"
                          ? ` / ngưỡng ${preview.securityApprovePreview.allowedRadiusMeters}m`
                          : ""}
                      </span>
                    </div>
                  )}
                  {preview.securityApprovePreview.violationType === "WIFI" &&
                    (preview.securityApprovePreview.expectedBssid ||
                      preview.securityApprovePreview.detectedBssid) && (
                      <>
                        {preview.securityApprovePreview.expectedBssid && (
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-600">BSSID được phép</span>
                            <span className="font-mono font-semibold text-slate-900">
                              {preview.securityApprovePreview.expectedBssid}
                            </span>
                          </div>
                        )}
                        {preview.securityApprovePreview.detectedBssid && (
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-600">BSSID phát hiện</span>
                            <span className="font-mono font-semibold text-amber-800">
                              {preview.securityApprovePreview.detectedBssid}
                            </span>
                          </div>
                        )}
                      </>
                    )}
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Check-in thực tế</span>
                    <span className="font-mono font-semibold text-amber-800">
                      {preview.securityApprovePreview.rawActualInDisplay}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Check-out thực tế</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {preview.securityApprovePreview.rawActualOutDisplay}
                    </span>
                  </div>
                  {!preview.securityApprovePreview.hasExistingValidRawPunchForAction &&
                  preview.securityApprovePreview.proposedApprovedTimeDisplay ? (
                    <>
                      <div className="flex justify-between gap-2 pt-1.5 border-t border-[#558BAD]/20">
                        <span className="text-slate-700 font-semibold">
                          {preview.securityApprovePreview.attendanceAction === "CHECK_OUT"
                            ? "Giờ chấm ra được duyệt"
                            : "Giờ chấm vào được duyệt"}
                        </span>
                        <span className="font-mono font-extrabold text-[#446E8A]">
                          {preview.securityApprovePreview.proposedApprovedTimeDisplay}
                        </span>
                      </div>
                      <div className="flex justify-between items-start gap-2">
                        <span className="text-slate-600 shrink-0">Nguồn thời gian</span>
                        <span className="font-medium text-slate-700 text-right">
                          {preview.securityApprovePreview.approvedTimeProvenanceLabel}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between items-start gap-2 pt-1.5 border-t border-[#558BAD]/20">
                      <span className="text-slate-700 font-semibold shrink-0">Mốc giờ áp dụng</span>
                      <span className="font-semibold text-[#446E8A] text-right">
                        {preview.securityApprovePreview.approvedTimeProvenanceLabel}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between items-start gap-2 pt-1 border-t border-[#558BAD]/15">
                    <span className="text-slate-600 shrink-0">Trạng thái bằng chứng</span>
                    <span className="font-medium text-emerald-700 text-right">
                      {preview.securityApprovePreview.evidenceGateLabel}
                    </span>
                  </div>
                  {preview.securityApprovePreview.evidenceFileNames.length > 0 && (
                    <p className="text-slate-600 break-words">
                      Tệp bằng chứng:{" "}
                      <span className="font-medium text-slate-800">
                        {preview.securityApprovePreview.evidenceFileNames.join(", ")}
                      </span>
                    </p>
                  )}
                  <p className="text-slate-800 pt-1 border-t border-[#558BAD]/15 leading-relaxed">
                    <strong>Kết quả xử lý:</strong>{" "}
                    {preview.securityApprovePreview.expectedActionResolution}
                  </p>
                  <p className="text-slate-700 leading-relaxed">
                    <strong>Bước tiếp theo:</strong>{" "}
                    {preview.securityApprovePreview.expectedNextAction}
                  </p>
                  <p className="text-slate-600 leading-relaxed">
                    {preview.securityApprovePreview.securityGuardPreservationNote}
                  </p>
                </div>
              )}

              {preview.travelPreview && (() => {
                const trp = preview.travelPreview;
                return (
                  <div
                    className={cn(
                      "rounded-2xl p-3.5 space-y-2 text-[11px] border",
                      trp.allComponentsRejected
                        ? "bg-amber-50/70 border-amber-200"
                        : "bg-[#F0F6FA] border-[#558BAD]/30"
                    )}
                  >
                    <p className="text-xs font-bold text-slate-900">
                      {trp.allComponentsRejected
                        ? "Tóm tắt từ chối công di chuyển"
                        : "Tóm tắt kết quả xét duyệt di chuyển"}
                    </p>
                    <div className="rounded-xl bg-white border border-slate-200/80 p-2.5 space-y-1.5">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Tổng thời gian đề nghị gốc</span>
                        <span className="font-mono font-bold text-slate-900">
                          {trp.totalRequestedMinutes} phút
                        </span>
                      </div>
                      <div className="pt-1 border-t border-slate-100 space-y-1">
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-700">
                            Di chuyển thông thường (đề nghị {trp.claimedNormalMinutes} phút)
                          </span>
                          <span
                            className={cn(
                              "font-mono font-bold shrink-0",
                              trp.normalDecision === "APPROVED_CLAIMED"
                                ? "text-emerald-700"
                                : "text-red-700"
                            )}
                          >
                            {trp.normalDecision === "APPROVED_CLAIMED"
                              ? `Duyệt · ${trp.approvedNormalMinutes} phút`
                              : "Từ chối · 0 phút"}
                          </span>
                        </div>
                        {trp.incidentDecision !== "NOT_APPLICABLE" && (
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-700">
                              Ngoại lệ sự cố (đề nghị {trp.claimedIncidentMinutes} phút)
                            </span>
                            <span
                              className={cn(
                                "font-mono font-bold shrink-0",
                                trp.incidentDecision === "APPROVED_CLAIMED"
                                  ? "text-emerald-700"
                                  : "text-red-700"
                              )}
                            >
                              {trp.incidentDecision === "APPROVED_CLAIMED"
                                ? `Duyệt · ${trp.approvedIncidentMinutes} phút`
                                : "Từ chối · 0 phút"}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="flex justify-between gap-2 pt-1.5 border-t border-slate-200 font-bold text-xs">
                        <span className="text-slate-900">Tổng thời gian di chuyển được ghi nhận</span>
                        <span
                          className={cn(
                            "font-mono",
                            trp.allComponentsRejected ? "text-red-700" : "text-[#446E8A]"
                          )}
                        >
                          {trp.totalApprovedMinutes} phút
                        </span>
                      </div>
                      <div className="flex justify-between gap-2 pt-1 border-t border-slate-100">
                        <span className="text-slate-600">Chi nhánh chịu chi phí (Cost Center)</span>
                        <span className="font-bold text-slate-900 text-right">
                          {trp.costCenterBranchName}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Trạng thái Ticket sau xác nhận</span>
                        <span
                          className={cn(
                            "font-bold",
                            trp.expectedTerminalStatus === "REJECTED"
                              ? "text-red-700"
                              : "text-emerald-700"
                          )}
                        >
                          {trp.expectedTerminalStatus === "REJECTED" ? "Đã từ chối" : "Đã duyệt"}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-start gap-1.5 text-slate-700 leading-relaxed">
                      <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                      <span>
                        Giờ chấm công thực tế tại hai chi nhánh được giữ nguyên. Quyết định này
                        không làm thay đổi công ca của chi nhánh đi hoặc chi nhánh đến và không áp
                        dụng Không tính công ca.
                      </span>
                    </div>
                  </div>
                );
              })()}

              {preview.adhocFinalPreview && (
                <div className="bg-purple-50/70 border border-purple-200 rounded-2xl p-3.5 space-y-2.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-purple-950">
                      Tóm tắt Chốt công Ca đột xuất (Bước 2)
                    </p>
                    <span className="text-[10px] font-semibold text-purple-800">
                      {preview.adhocFinalPreview.zeroExceptions
                        ? "Không có ngoại lệ"
                        : `${preview.adhocFinalPreview.itemOutcomes.length} hạng mục`}
                    </span>
                  </div>

                  {/* UI-03: Explicitly separated payable summary rows */}
                  <div className="rounded-xl bg-white border border-purple-200/80 p-3 space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">Thời lượng chấm công thực tế</span>
                      <span className="font-mono font-bold text-slate-900 text-right">
                        {preview.adhocFinalPreview.rawDurationDisplay || "Chưa đủ mốc"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">Thời lượng ca chuẩn</span>
                      <span className="font-mono font-bold text-slate-900 text-right">
                        {preview.adhocFinalPreview.standardDurationDisplay} (
                        {preview.adhocFinalPreview.standardInDisplay} →{" "}
                        {preview.adhocFinalPreview.standardOutDisplay})
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">Kỹ năng được gán</span>
                      <span className="font-semibold text-slate-900 text-right">
                        {preview.adhocFinalPreview.assignedSkillLabel}
                      </span>
                    </div>
                    {preview.adhocFinalPreview.crossMidnightAccountingLabel && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Hạch toán qua nửa đêm</span>
                        <span className="font-semibold text-purple-900 text-right">
                          {preview.adhocFinalPreview.crossMidnightAccountingLabel}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-2 pt-1.5 border-t border-slate-100">
                      <span className="text-slate-600">Giờ chấm công chính thức</span>
                      <span className="font-mono font-bold text-slate-900 text-right">
                        {preview.adhocFinalPreview.officialInDisplay} →{" "}
                        {preview.adhocFinalPreview.officialOutDisplay}
                      </span>
                    </div>
                    {preview.adhocFinalPreview.officialDurationDisplay && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Thời lượng chấm công chính thức</span>
                        <span className="font-mono font-bold text-slate-900 text-right">
                          {preview.adhocFinalPreview.officialDurationDisplay}
                        </span>
                      </div>
                    )}
                    {preview.adhocFinalPreview.systemClosedAtDisplay && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Mốc hệ thống tự đóng</span>
                        <span className="font-mono font-semibold text-amber-800 text-right">
                          {preview.adhocFinalPreview.systemClosedAtDisplay}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">Mốc tính công tạm tính</span>
                      <span className="font-mono font-bold text-[#446E8A] text-right">
                        {preview.adhocFinalPreview.payableCandidateWindowDisplay ||
                          `${preview.adhocFinalPreview.payableStartCandidateDisplay} → ${preview.adhocFinalPreview.payableEndCandidateDisplay}`}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">Thời lượng tính công tạm tính</span>
                      <span className="font-mono font-bold text-[#446E8A] text-right">
                        {preview.adhocFinalPreview.candidateDurationDisplay ||
                          preview.adhocFinalPreview.candidateIntervalDisplay}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">Điều chỉnh công ngoại lệ</span>
                      <span className="font-mono font-bold text-emerald-700 text-right">
                        {preview.adhocFinalPreview.evidenceAdjustmentDisplay || "0 phút"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">OT được ghi nhận</span>
                      <span className="font-mono font-bold text-emerald-700 text-right">
                        {preview.adhocFinalPreview.recordedOtDisplay || "0 phút"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 pt-1.5 border-t border-slate-100">
                      <span className="text-slate-600 font-semibold">Giờ công cuối cùng</span>
                      <span className="font-semibold text-amber-800 text-right">
                        {preview.adhocFinalPreview.finalPayableDisplay ||
                          "Chờ hệ thống tính công xác nhận"}
                      </span>
                    </div>
                  </div>

                  {/* BD-SC15-03: Approved Out Reconciliation Summary inside Final Approval Preview */}
                  {preview.adhocFinalPreview.approvedOutReconciliation?.required && (
                    <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 space-y-1.5 text-[11px] text-amber-950">
                      <p className="font-bold text-amber-900 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span>ĐỐI SOÁT GIỜ RA ĐÃ THỰC HIỆN</span>
                      </p>
                      {preview.adhocFinalPreview.approvedOutReconciliation.systemClosedAtDisplay && (
                        <div className="flex justify-between gap-2">
                          <span className="text-amber-900/80">Mốc hệ thống tự đóng</span>
                          <span className="font-mono font-bold text-amber-950">
                            {preview.adhocFinalPreview.approvedOutReconciliation.systemClosedAtDisplay}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between gap-2">
                        <span className="text-amber-900/80">Giờ ra được đề xuất</span>
                        <span className="font-mono font-bold text-amber-950">
                          {preview.adhocFinalPreview.approvedOutReconciliation.reviewedApprovedOutDisplay}
                        </span>
                      </div>
                      {preview.adhocFinalPreview.approvedOutReconciliation.exceedsSystemClosedAt &&
                        preview.adhocFinalPreview.approvedOutReconciliation.closureOverrunMinutes !==
                          null && (
                          <div className="flex justify-between gap-2">
                            <span className="text-amber-900/80">Vượt mốc tự đóng ca</span>
                            <span className="font-mono font-bold text-amber-950">
                              {formatDurationWithTotalMinutes(
                                preview.adhocFinalPreview.approvedOutReconciliation
                                  .closureOverrunMinutes
                              )}
                            </span>
                          </div>
                        )}
                      {preview.adhocFinalPreview.approvedOutReconciliation
                        .overlapsStandardShiftSchedule &&
                        preview.adhocFinalPreview.approvedOutReconciliation
                          .scheduleOverlapMinutes !== null && (
                          <div className="flex justify-between gap-2">
                            <span className="text-amber-900/80">Giao với lịch ca tiêu chuẩn</span>
                            <span className="font-mono font-bold text-amber-950 text-right">
                              {formatDurationWithTotalMinutes(
                                preview.adhocFinalPreview.approvedOutReconciliation
                                  .scheduleOverlapMinutes
                              )}
                              {preview.adhocFinalPreview.approvedOutReconciliation
                                .referenceShiftWindowDisplay
                                ? ` (${preview.adhocFinalPreview.approvedOutReconciliation.referenceShiftWindowDisplay})`
                                : ""}
                            </span>
                          </div>
                        )}
                      <div className="pt-1 border-t border-amber-200/80 space-y-1">
                        <p className="leading-snug">
                          <strong>Lý do của người duyệt:</strong>{" "}
                          {preview.adhocFinalPreview.approvedOutReconciliation.reconciliationReason}
                        </p>
                        <p className="font-semibold text-emerald-800">
                          Đã xác nhận đối chiếu bằng chứng.
                        </p>
                        <p className="text-[10px] text-amber-900 leading-snug">
                          Kết quả công cuối cùng vẫn do hệ thống tính công xác nhận theo quy định.
                        </p>
                      </div>
                    </div>
                  )}

                  {preview.adhocFinalPreview.zeroExceptions ? (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-2.5 py-2 text-emerald-900 font-semibold">
                      Không có ngoại lệ cần xử lý — Sẵn sàng Duyệt chốt công.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <p className="font-bold text-slate-800">
                        Quyết định từng hạng mục ({preview.adhocFinalPreview.itemOutcomes.length})
                      </p>
                      {preview.adhocFinalPreview.itemOutcomes.map((item) => (
                        <div
                          key={item.itemId}
                          className="rounded-xl bg-white border border-slate-200 px-2.5 py-2 space-y-0.5"
                        >
                          <div className="flex justify-between gap-2">
                            <span className="font-bold text-slate-900">{item.title}</span>
                            <span className="font-semibold text-[#446E8A] shrink-0">
                              {item.payableAdjustmentDisplay}
                            </span>
                          </div>
                          <p className="text-slate-700">{item.decisionLabel}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  <p className="text-slate-600 leading-relaxed">
                    <strong>Chính sách áp dụng:</strong>{" "}
                    {preview.adhocFinalPreview.policyPresetLabel}
                  </p>
                  <div className="pt-1.5 border-t border-purple-200/70 flex items-start gap-2 text-slate-700 leading-relaxed">
                    <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                    <span>
                      {preview.approvalImpact?.rawActualPreservationNotice ||
                        "Giờ chấm công thực tế được giữ nguyên, không bị ghi đè."}
                    </span>
                  </div>
                  <p className="text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5 leading-relaxed">
                    {preview.adhocFinalPreview.finalPayableProvenanceNote}
                  </p>
                </div>
              )}

              {/* Clearly Separated Expected Impact Section (Non-Travel & Non-Adhoc Final Preview tickets) */}
              {!preview.travelPreview && !preview.adhocFinalPreview && preview.approvalImpact ? (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900">Tác động dự kiến</p>
                    <span className="text-[11px] font-medium text-slate-500">
                      {preview.approvalImpact.calculationProvenance === "BACKEND_VERIFIED"
                        ? "Đã đối soát hệ thống"
                        : "Xem trước mô phỏng"}
                    </span>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-200/80 text-xs">
                    {/* 1. Giờ công hiện tại */}
                    <div className="flex justify-between items-start gap-3">
                      <span className="text-slate-500 shrink-0">Giờ công hiện tại</span>
                      <div className="text-right min-w-0">
                        <span className="font-semibold text-slate-900 block">
                          {preview.approvalImpact.currentPayableDisplay}
                        </span>
                        {preview.approvalImpact.rawActualElapsedDisplay && (
                          <span className="text-[11px] text-slate-500 block">
                            Thời lượng chấm công thực tế:{" "}
                            <span className="font-mono tabular-nums">
                              {preview.approvalImpact.rawActualElapsedDisplay}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 2. Per-item breakdown (Chi tiết xét duyệt — R1.1.1.4 F02) OR Single-item Claim */}
                    {preview.approvalImpact.itemImpacts &&
                    preview.approvalImpact.itemImpacts.length > 1 ? (
                      <div className="space-y-2 pt-2 border-t border-slate-200/60">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-slate-800">
                            Chi tiết xét duyệt ({preview.approvalImpact.itemImpacts.length} hạng mục)
                          </span>
                          <span className="text-[10px] font-medium text-slate-500">
                            Quyết định cấp Ticket
                          </span>
                        </div>
                        <div className="space-y-2">
                          {preview.approvalImpact.itemImpacts.map((item) => (
                            <div
                              key={item.itemId}
                              className="rounded-xl bg-white border border-slate-200/90 p-2.5 space-y-1 text-[11px]"
                            >
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="font-bold text-slate-900">
                                  HẠNG MỤC {item.itemIndex}: {item.title}
                                </span>
                                <span
                                  className={cn(
                                    "text-[10px] font-semibold shrink-0",
                                    item.submissionMode === "EVIDENCE_EXCEPTION"
                                      ? "text-[#446E8A]"
                                      : "text-slate-600"
                                  )}
                                >
                                  {item.modeDisplayLabel}
                                </span>
                              </div>
                              {item.evidenceFileNames.length > 0 && (
                                <p className="text-slate-600 truncate">
                                  Bằng chứng:{" "}
                                  <span className="font-medium text-slate-800">
                                    {item.evidenceFileNames.join(", ")}
                                  </span>
                                </p>
                              )}
                              <p className="text-slate-600">
                                Đề nghị:{" "}
                                <span className="text-slate-800">
                                  {item.requestedAdjustmentDisplay}
                                </span>
                              </p>
                              <p className="text-slate-600">
                                Điều chỉnh công:{" "}
                                <span
                                  className={cn(
                                    "font-medium",
                                    item.expectedAdjustmentMinutes === null
                                      ? "text-amber-800"
                                      : "text-slate-800"
                                  )}
                                >
                                  {item.eligibleAdjustmentDisplay}
                                </span>
                              </p>
                              <p className="text-slate-500 leading-relaxed pt-0.5">
                                {item.outcomeNotice}
                              </p>
                            </div>
                          ))}
                        </div>
                        {preview.approvalImpact.decisionScopeNote && (
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            {preview.approvalImpact.decisionScopeNote}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-0.5 pt-2 border-t border-slate-200/60">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-slate-500">Phần ngoại lệ đề nghị</span>
                          <span className="text-[11px] font-semibold text-[#446E8A] shrink-0">
                            {formatSubmissionModeLabel(ticket.exceptionClaim.submissionMode)}
                            {ticket.exceptionClaim.attachments.length > 0
                              ? ` · ${ticket.exceptionClaim.attachments.length} tệp đính kèm`
                              : ""}
                          </span>
                        </div>
                        <p className="text-slate-800 leading-snug break-words">
                          {preview.approvalImpact.claimedExceptionLabel}
                        </p>
                      </div>
                    )}

                    {/* 3. Phút điều chỉnh dự kiến / Giờ chấm được duyệt */}
                    {preview.missingBothPreview ? (
                      <div className="space-y-2 pt-2 border-t border-slate-200/60">
                        <div className="flex justify-between items-start gap-3">
                          <span className="text-slate-500 shrink-0">Giờ chấm vào được duyệt</span>
                          <span className="text-right font-semibold text-[#446E8A] font-mono tabular-nums">
                            {preview.missingBothPreview.proposedApprovedInDisplay}
                          </span>
                        </div>
                        <div className="flex justify-between items-start gap-3">
                          <span className="text-slate-500 shrink-0">Giờ chấm ra được duyệt</span>
                          <span className="text-right font-semibold text-[#446E8A] font-mono tabular-nums">
                            {preview.missingBothPreview.proposedApprovedOutDisplay}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex justify-between items-start gap-3 pt-2 border-t border-slate-200/60">
                        <span className="text-slate-500 shrink-0">
                          {preview.securityApprovePreview
                            ? preview.securityApprovePreview.hasExistingValidRawPunchForAction
                              ? "Mốc giờ áp dụng"
                              : preview.securityApprovePreview.attendanceAction === "CHECK_OUT"
                              ? "Giờ chấm ra được duyệt"
                              : "Giờ chấm vào được duyệt"
                            : preview.missingOutPreview
                            ? "Giờ chấm ra được duyệt"
                            : preview.missingInPreview
                            ? "Giờ chấm vào được duyệt"
                            : "Phút điều chỉnh dự kiến"}
                        </span>
                        <span
                          className={cn(
                            "text-right font-semibold",
                            preview.missingOutPreview ||
                              preview.missingInPreview ||
                              preview.securityApprovePreview
                              ? "text-[#446E8A] font-mono tabular-nums"
                              : preview.approvalImpact.expectedAdjustmentMinutes === null
                              ? "text-amber-800"
                              : "text-slate-900 font-mono tabular-nums"
                          )}
                        >
                          {preview.missingInPreview
                            ? preview.missingInPreview.proposedApprovedInDisplay
                            : preview.approvalImpact.expectedAdjustmentDisplay}
                        </span>
                      </div>
                    )}

                    {/* 4. Giờ công dự kiến sau duyệt */}
                    <div className="flex justify-between items-start gap-3 pt-2 border-t border-slate-200/60">
                      <span className="text-slate-500 shrink-0">
                        {preview.missingOutPreview ||
                        preview.missingBothPreview ||
                        preview.missingInPreview ||
                        preview.securityApprovePreview ||
                        preview.adhocFinalPreview
                          ? "Kết quả tính công sau duyệt"
                          : "Giờ công dự kiến sau duyệt"}
                      </span>
                      <span
                        className={cn(
                          "text-right font-semibold",
                          preview.approvalImpact.projectedPayableMinutes === null
                            ? "text-amber-800"
                            : "text-emerald-800"
                        )}
                      >
                        {preview.approvalImpact.projectedPayableDisplay}
                      </span>
                    </div>
                  </div>

                  {/* REASON_ONLY Consequence Clarity Notice (R1.1.1.3 F02) */}
                  {preview.approvalImpact.reasonOnlyImpactNotice && (
                    <div className="rounded-xl bg-[#F0F6FA] border border-[#558BAD]/25 px-3 py-2 text-[11px] text-slate-800 leading-relaxed">
                      {preview.approvalImpact.reasonOnlyImpactNotice}
                    </div>
                  )}

                  {/* 5. Raw Actual Preservation Notice */}
                  <div className="pt-2 border-t border-slate-200/80 flex items-start gap-2 text-[11px] text-slate-700 leading-relaxed">
                    <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                    <span>{preview.approvalImpact.rawActualPreservationNotice}</span>
                  </div>

                  {/* Explicit Unavailable / Demo Provenance Notice */}
                  <div
                    className={cn(
                      "rounded-xl px-3 py-2 flex items-start gap-2 text-[11px] leading-relaxed border",
                      preview.approvalImpact.calculationProvenance ===
                        "UNAVAILABLE_CONTRACT_PENDING"
                        ? "bg-amber-50 border-amber-200 text-amber-950"
                        : "bg-white border-slate-200 text-slate-600"
                    )}
                  >
                    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{preview.approvalImpact.provenanceNote}</span>
                  </div>
                </div>
              ) : !preview.adhocFinalPreview && !preview.travelPreview ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-emerald-900 leading-relaxed">
                  <p className="font-bold mb-0.5">Tác động dự kiến</p>
                  <p>{preview.resultingPayableSummary}</p>
                </div>
              ) : null}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {preview.travelPreview?.allComponentsRejected
                    ? "Ghi chú từ chối (tùy chọn)"
                    : "Ghi chú phê duyệt (tùy chọn)"}
                </label>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={
                    preview.travelPreview?.allComponentsRejected
                      ? "Nhập lý do hoặc ghi chú từ chối cho nhân viên/HR..."
                      : "Nhập ghi chú đối soát cho nhân viên hoặc HR..."
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#558BAD] outline-none text-xs"
                />
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 grid grid-cols-2 gap-2.5 bg-white">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => onConfirm(note)}
                className={cn(
                  "min-h-[44px] rounded-xl text-white text-sm font-bold flex items-center justify-center gap-1.5",
                  preview.travelPreview?.allComponentsRejected
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-emerald-600 hover:bg-emerald-700"
                )}
              >
                {preview.travelPreview?.allComponentsRejected ? (
                  <>
                    <XCircle className="w-4 h-4" />
                    Xác nhận từ chối
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    {isSetupPostAudit
                      ? "Xác nhận hậu kiểm"
                      : preview.travelPreview
                      ? "Xác nhận kết quả"
                      : "Xác nhận duyệt"}
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ============================================================================
 * SCREEN M14 — REJECT DECISION SELECTION BOTTOM SHEET
 * ============================================================================ */
interface RejectSelectionSheetProps {
  open: boolean;
  ticket: ManagerAttendanceTicket;
  eligibility: ManagerTicketEligibility;
  draftTravelChoices?: {
    normalChoice: "APPROVED_CLAIMED" | "REJECTED_ZERO" | null;
    incidentChoice: "APPROVED_CLAIMED" | "REJECTED_ZERO" | null;
  };
  onClose: () => void;
  onSelectRejectDeviation: (reason: string) => void;
  onProceedToRejectFullPreview: () => void;
}

export function RejectSelectionSheet({
  open,
  ticket,
  eligibility,
  draftTravelChoices,
  onClose,
  onSelectRejectDeviation,
  onProceedToRejectFullPreview,
}: RejectSelectionSheetProps) {
  const [selectedOption, setSelectedOption] = useState<
    "REJECT_DEVIATION_ONLY" | "REJECT_FULL_TICKET"
  >("REJECT_DEVIATION_ONLY");
  const [deviationReason, setDeviationReason] = useState("");

  const isAdhocSheetTicket = isAdhocTicketClassification(ticket);
  const isTravelSheetTicket = Boolean(ticket.travel);

  useEffect(() => {
    if (open) {
      setSelectedOption(isAdhocSheetTicket ? "REJECT_FULL_TICKET" : "REJECT_DEVIATION_ONLY");
      setDeviationReason("");
    }
  }, [open, isAdhocSheetTicket]);

  const rawIn =
    ticket.rawAttendanceFacts.rawInStatus === "RECORDED" &&
    ticket.rawAttendanceFacts.rawActualInTime
      ? ticket.rawAttendanceFacts.rawActualInTime
      : "Chưa ghi nhận";
  const rawOut =
    ticket.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
    ticket.rawAttendanceFacts.rawActualOutTime
      ? ticket.rawAttendanceFacts.rawActualOutTime
      : "Chưa ghi nhận";

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[85] flex items-end justify-center bg-slate-900/55 backdrop-blur-[2px]">
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 320 }}
            className="w-full max-w-md bg-white rounded-t-3xl max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 pt-3 pb-3 border-b border-slate-200">
              <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-2.5" />
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900 font-display">
                    {isTravelSheetTicket ? "Từ chối đề nghị di chuyển" : "Chọn hình thức từ chối"}
                  </h3>
                  <p className="text-xs text-slate-500 font-mono">
                    {ticket.ticketCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Đóng"
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto space-y-3.5 text-xs">
              {/* OPTION 1: REJECT_DEVIATION_ONLY (Non-Ad-hoc Tickets only — Option E2.2) */}
              {!isAdhocSheetTicket && (() => {
                const isAdhocTicket = false;
                const isReasonOnly = ticket.exceptionClaim.submissionMode === "REASON_ONLY";
                const isLateOutOt = ticket.violationType === "LATE_OUT_OT";
                const isMissingCheckIn = ticket.violationType === "MISSING_CHECK_IN";
                const isMissingCheckOut =
                  ticket.violationType === "MISSING_CHECK_OUT" ||
                  ticket.violationType === "MISSING_CHECK_OUT_SYSTEM_CLOSED";
                const isMissingBoth = ticket.violationType === "MISSING_BOTH";
                const isSecurityTicket = Boolean(ticket.security);
                const sec = ticket.security ?? null;
                const secIsCheckOut = sec?.attendanceAction === "CHECK_OUT";
                const secActionEn = secIsCheckOut ? "Check-Out" : "Check-In";
                const secViolShort =
                  sec?.violationType === "GPS"
                    ? "GPS"
                    : sec?.violationType === "WIFI"
                    ? "Wi-Fi/MAC"
                    : "thiết bị";
                const secRejectTitle =
                  sec?.violationType === "GPS"
                    ? "Từ chối hợp thức hóa bảo mật GPS"
                    : sec?.violationType === "WIFI"
                    ? "Từ chối hợp thức hóa bảo mật Wi-Fi/MAC"
                    : "Từ chối hợp thức hóa bảo mật thiết bị";
                const otMetrics = isLateOutOt ? resolveTicketOtMetrics(ticket) : null;
                const isMultiItemDeviation = ticket.items.length > 1 && !ticket.travel && !isAdhocTicket;
                const scopeItems = isMultiItemDeviation
                  ? ticket.items.map((it) => formatCompactItemScopeTitle(it.title))
                  : [];
                return (
                  <>
                    <button
                      type="button"
                      disabled={!eligibility.canRejectDeviationOnly}
                      onClick={() => setSelectedOption("REJECT_DEVIATION_ONLY")}
                      className={cn(
                        "w-full text-left p-3.5 rounded-2xl border transition-all space-y-1.5",
                        selectedOption === "REJECT_DEVIATION_ONLY"
                          ? "border-amber-500 bg-amber-50/70 ring-1 ring-amber-500/30"
                          : "border-slate-200 bg-white hover:bg-slate-50",
                        !eligibility.canRejectDeviationOnly && "opacity-50 cursor-not-allowed"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {isTravelSheetTicket
                            ? "Từ chối toàn bộ đề nghị di chuyển"
                            : isAdhocTicket
                            ? "Từ chối yêu cầu ghi nhận ca bổ sung"
                            : isSecurityTicket
                            ? secRejectTitle
                            : isMissingCheckIn
                            ? "Từ chối hợp thức hóa chấm vào"
                            : isMissingCheckOut
                            ? "Từ chối hợp thức hóa chấm ra"
                            : isMissingBoth && !isReasonOnly
                            ? "Từ chối hợp thức hóa chấm vào & ra"
                            : isMissingBoth
                            ? "Từ chối giải trình"
                            : isLateOutOt
                            ? "Từ chối ghi nhận OT"
                            : isReasonOnly
                            ? "Từ chối giải trình"
                            : "Từ chối phần ngoại lệ"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        {isTravelSheetTicket
                          ? "Từ chối toàn bộ đề nghị thời gian di chuyển trong Ticket này (ghi nhận 0 phút). Không ảnh hưởng đến giờ chấm công hoặc công ca tại hai chi nhánh."
                          : isAdhocTicket
                          ? "Từ chối ghi nhận ca bổ sung. Dữ liệu chấm công thực tế được bảo toàn; giờ công xử lý theo chính sách hiện hành và không tự động áp dụng Không tính công ca."
                          : isSecurityTicket
                          ? `Không chấp nhận yêu cầu hợp thức hóa lần ${secActionEn} bị chặn do ${secViolShort}. Không tạo Approved ${secActionEn} từ Ticket này. Dữ liệu chấm công hợp lệ đã được ghi nhận trước hoặc sau sự kiện, nếu có, vẫn được bảo toàn.`
                          : isMissingCheckIn
                          ? `Không chấp nhận yêu cầu bổ sung giờ chấm vào. Giờ chấm ra thực tế ${rawOut} vẫn được giữ nguyên. Công ca tiếp tục được xử lý theo trạng thái thiếu dữ liệu và chính sách hiện hành.`
                          : isMissingCheckOut
                          ? `Không chấp nhận yêu cầu bổ sung giờ chấm ra. Giờ chấm vào thực tế ${rawIn} vẫn được bảo toàn. Công ca tiếp tục được xử lý theo trạng thái thiếu dữ liệu và chính sách hiện hành.`
                          : isMissingBoth && !isReasonOnly
                          ? "Không chấp nhận yêu cầu hợp thức hóa chấm vào & ra. Thiếu cả hai mốc chấm công và chưa có giờ vào/ra được duyệt; không tự động áp dụng Không tính công ca (NON_PAYABLE). Dữ liệu chấm công thực tế và lịch sử Ticket vẫn được bảo toàn."
                          : isMissingBoth
                          ? "Không chấp nhận giải trình của nhân viên. Do thiếu cả giờ chấm vào và chấm ra, ca không phát sinh công khi chưa được hợp thức hóa hợp lệ. Dữ liệu chấm công và lịch sử Ticket vẫn được bảo toàn."
                          : isLateOutOt
                          ? "Không ghi nhận thời gian làm thêm của Ticket này. Giờ chấm công thực tế và phần công ca hợp lệ vẫn được bảo toàn."
                          : isReasonOnly
                          ? "Không chấp nhận nội dung giải trình của nhân viên, nhưng vẫn giữ giờ công thực tế hợp lệ."
                          : isMultiItemDeviation
                          ? "Không chấp nhận phần ngoại lệ được đề nghị cho các hạng mục thuộc Ticket này. Giờ chấm công thực tế hợp lệ vẫn được giữ nguyên."
                          : "Không chấp nhận phần thời gian chênh lệch hoặc ngoại lệ được đề nghị, nhưng vẫn giữ giờ công thực tế hợp lệ."}
                      </p>
                    </button>

                    {/* Contextual Summary when REJECT_DEVIATION_ONLY is selected */}
                    {selectedOption === "REJECT_DEVIATION_ONLY" && (
                      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2">
                        <p className="font-bold text-slate-800">
                          {isTravelSheetTicket
                            ? "Tóm tắt tác động (Từ chối toàn bộ đề nghị di chuyển)"
                            : isAdhocTicket
                            ? "Tóm tắt tác động (Từ chối yêu cầu ghi nhận ca bổ sung)"
                            : isSecurityTicket
                            ? `Tóm tắt tác động (${secRejectTitle})`
                            : isMissingCheckIn
                            ? "Tóm tắt tác động (Từ chối hợp thức hóa chấm vào)"
                            : isMissingCheckOut
                            ? "Tóm tắt tác động (Từ chối hợp thức hóa chấm ra)"
                            : isMissingBoth && !isReasonOnly
                            ? "Tóm tắt tác động (Từ chối hợp thức hóa chấm vào & ra)"
                            : isMissingBoth
                            ? "Tóm tắt tác động (Từ chối giải trình)"
                            : isLateOutOt
                            ? "Tóm tắt tác động (Từ chối ghi nhận OT)"
                            : isReasonOnly
                            ? "Tóm tắt tác động (Từ chối giải trình)"
                            : "Tóm tắt tác động (Từ chối phần ngoại lệ)"}
                        </p>
                        {isSecurityTicket && sec && (
                          <div className="rounded-xl bg-white border border-slate-200/80 px-2.5 py-2 space-y-1 text-[11px]">
                            <div className="flex justify-between gap-2">
                              <span className="text-slate-600">Loại vi phạm bảo mật</span>
                              <span className="font-semibold text-slate-900">
                                {formatSecurityViolationTypeLabel(sec.violationType)}
                              </span>
                            </div>
                            <div className="flex justify-between gap-2">
                              <span className="text-slate-600">Hành động chấm công</span>
                              <span className="font-semibold text-slate-900">
                                {formatAttendanceActionLabel(sec.attendanceAction)}
                              </span>
                            </div>
                            {typeof sec.gpsDistanceMeters === "number" && (
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-600">Khoảng cách đo được</span>
                                <span className="font-mono font-semibold text-slate-900">
                                  {sec.gpsDistanceMeters}m
                                  {typeof sec.allowedRadiusMeters === "number"
                                    ? ` / ngưỡng ${sec.allowedRadiusMeters}m`
                                    : ""}
                                </span>
                              </div>
                            )}
                            {sec.violationType === "WIFI" &&
                              (sec.expectedBssid || sec.detectedBssid) && (
                                <>
                                  {sec.expectedBssid && (
                                    <div className="flex justify-between gap-2">
                                      <span className="text-slate-600">BSSID được phép</span>
                                      <span className="font-mono font-semibold text-slate-900">
                                        {sec.expectedBssid}
                                      </span>
                                    </div>
                                  )}
                                  {sec.detectedBssid && (
                                    <div className="flex justify-between gap-2">
                                      <span className="text-slate-600">BSSID phát hiện</span>
                                      <span className="font-mono font-semibold text-amber-800">
                                        {sec.detectedBssid}
                                      </span>
                                    </div>
                                  )}
                                </>
                              )}
                          </div>
                        )}
                        {isLateOutOt && otMetrics && (
                          <div className="rounded-xl bg-white border border-slate-200/80 px-2.5 py-2 space-y-1 text-[11px]">
                            <div className="flex justify-between gap-2">
                              <span className="text-slate-600">OT đủ điều kiện</span>
                              <span className="font-mono font-semibold text-slate-900">
                                {otMetrics.eligibleOtMinutes !== null
                                  ? `${otMetrics.eligibleOtMinutes} phút`
                                  : "Chưa xác định"}
                              </span>
                            </div>
                            <div className="flex justify-between gap-2">
                              <span className="text-slate-600">OT được ghi nhận sau từ chối</span>
                              <span className="font-mono font-bold text-amber-800">0 phút</span>
                            </div>
                          </div>
                        )}
                        {isMultiItemDeviation && scopeItems.length > 0 && (
                          <div className="rounded-xl bg-white border border-slate-200/80 px-2.5 py-2 space-y-1">
                            <p className="text-[11px] font-bold text-slate-800">Phạm vi từ chối</p>
                            <ul className="space-y-0.5 text-[11px] text-slate-700">
                              {scopeItems.map((label, idx) => (
                                <li key={`${label}-${idx}`}>• {label}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {isTravelSheetTicket && ticket.travel ? (() => {
                          const cb = formatTravelCrossBranchDisplay(ticket.travel);
                          const hasApprovedDraft =
                            draftTravelChoices?.normalChoice === "APPROVED_CLAIMED" ||
                            draftTravelChoices?.incidentChoice === "APPROVED_CLAIMED";
                          return (
                            <div className="space-y-2">
                              {hasApprovedDraft && (
                                <div className="rounded-xl bg-amber-50 border border-amber-200 p-2 text-[11px] text-amber-950 font-medium leading-relaxed">
                                  Lưu ý: Bạn đang có lựa chọn dự kiến duyệt thành phần di chuyển. Xác nhận thao tác này sẽ từ chối toàn bộ các thành phần di chuyển về 0 phút. Bấm Hủy để giữ nguyên lựa chọn dự kiến.
                                </div>
                              )}
                              <div className="grid grid-cols-2 gap-2 text-[11px]">
                                <div className="rounded-xl bg-white border border-slate-200/80 p-2 space-y-0.5">
                                  <span className="text-[10px] text-slate-500 block">{cb.sourceHeading}</span>
                                  <span className="font-bold text-slate-900 block">{cb.sourceBranchName}</span>
                                  <span className="text-[10px] text-slate-500 block">{cb.sourceShiftName}</span>
                                  <span className="font-mono font-bold text-[#446E8A] block">
                                    {cb.sourcePunchLabel}: {cb.sourcePunchTime}
                                  </span>
                                </div>
                                <div className="rounded-xl bg-white border border-slate-200/80 p-2 space-y-0.5">
                                  <span className="text-[10px] text-slate-500 block">{cb.destinationHeading}</span>
                                  <span className="font-bold text-slate-900 block">{cb.destinationBranchName}</span>
                                  <span className="text-[10px] text-slate-500 block">{cb.destinationShiftName}</span>
                                  <span className="font-mono font-bold text-[#446E8A] block">
                                    {cb.destinationPunchLabel}: {cb.destinationPunchTime}
                                  </span>
                                </div>
                              </div>
                              <p className="text-[11px] font-semibold text-slate-700">
                                {cb.intervalSummaryText}
                              </p>
                              <div className="rounded-xl bg-white border border-slate-200/80 px-2.5 py-2 space-y-1 text-[11px]">
                                <div className="flex justify-between gap-2">
                                  <span className="text-slate-600">Di chuyển thông thường</span>
                                  <span className="font-mono font-semibold text-slate-900">
                                    Đề nghị: {ticket.travel.claimedNormalTravelMinutes} phút → 0 phút
                                  </span>
                                </div>
                                {ticket.travel.claimedIncidentExceptionMinutes > 0 && (
                                  <div className="flex justify-between gap-2">
                                    <span className="text-slate-600">Ngoại lệ sự cố di chuyển</span>
                                    <span className="font-mono font-semibold text-slate-900">
                                      Đề nghị: {ticket.travel.claimedIncidentExceptionMinutes} phút → 0 phút
                                    </span>
                                  </div>
                                )}
                                <div className="flex justify-between gap-2 pt-1 border-t border-slate-100">
                                  <span className="text-slate-600">Tổng đề nghị</span>
                                  <span className="font-mono font-bold text-slate-900">
                                    {ticket.travel.totalRequestedMinutes} phút
                                  </span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-slate-600">Được ghi nhận</span>
                                  <span className="font-mono font-bold text-red-700">0 phút</span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-slate-600">Chi nhánh chịu chi phí (Cost Center)</span>
                                  <span className="font-semibold text-slate-900">
                                    {ticket.travel.costCenterBranchName}
                                  </span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-slate-600">Ticket sau xác nhận</span>
                                  <span className="font-bold text-red-700">Đã từ chối</span>
                                </div>
                              </div>
                            </div>
                          );
                        })() : (
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <span className="text-[11px] text-slate-500 block">Giờ vào thực tế</span>
                              <span className="font-mono font-bold text-slate-900">{rawIn}</span>
                            </div>
                            <div>
                              <span className="text-[11px] text-slate-500 block">Giờ ra thực tế</span>
                              <span className="font-mono font-bold text-slate-900">{rawOut}</span>
                            </div>
                          </div>
                        )}
                        {isTravelSheetTicket ? (
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            • Toàn bộ thành phần đề nghị di chuyển trong Ticket này được ghi nhận 0 phút.<br />
                            • Giờ chấm công thực tế tại hai chi nhánh được giữ nguyên chỉ đọc.<br />
                            • Không ảnh hưởng đến công ca của chi nhánh đi hoặc chi nhánh đến và không áp dụng Không tính công ca.<br />
                            • Bảo toàn lịch sử Ticket và quyết định xử lý.
                          </p>
                        ) : isAdhocTicket ? (() => {
                          const ev = ticket.adhoc?.postHocEvaluation;
                          const stagedAdj = ev?.stagedEvidenceAdjustmentMinutes ?? 0;
                          const stagedOt = ev?.recordedOtMinutes ?? 0;
                          const stagedOut = ev?.resolvedApprovedOutDisplay ?? null;
                          return (
                            <div className="space-y-1.5 text-[11px] text-slate-600 leading-relaxed">
                              {(stagedAdj > 0 || stagedOt > 0 || stagedOut) && (
                                <div className="rounded-xl bg-amber-50 border border-amber-200 p-2 text-amber-950 font-medium space-y-0.5">
                                  <p className="font-bold">
                                    Các mục đã chọn tạm tính ở Bước 2 sẽ không còn hiệu lực:
                                  </p>
                                  {stagedAdj > 0 && (
                                    <p>
                                      • Điều chỉnh ngoại lệ đã chọn (+{stagedAdj} phút) → hiệu lực =
                                      0 phút.
                                    </p>
                                  )}
                                  {stagedOt > 0 && (
                                    <p>
                                      • OT đã chọn ({stagedOt} phút) → hiệu lực = 0 phút.
                                    </p>
                                  )}
                                  {stagedOut && (
                                    <p>
                                      • Giờ ra hợp thức hóa tạm tính ({stagedOut}) → không cam kết.
                                    </p>
                                  )}
                                </div>
                              )}
                              <p>
                                • Không ghi nhận hoặc duyệt bổ sung ca đột xuất từ Ticket này.<br />
                                • Không ghi nhận ca đã hoàn tất thiết lập và hậu kiểm.<br />
                                • Giờ chấm công thực tế ({rawIn} / {rawOut}) và lịch sử Ticket vẫn được bảo toàn.<br />
                                • Không tự động áp dụng Không tính công ca; giờ công được xác định theo chính sách hiện hành.
                              </p>
                            </div>
                          );
                        })() : isSecurityTicket ? (
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            • Không tạo Approved {secActionEn} từ Ticket này.<br />
                            • Dữ liệu chấm công thực tế hiện tại ({rawIn} / {rawOut}) không thay đổi; dữ liệu chấm công hợp lệ ghi nhận trước hoặc sau sự kiện, nếu có, vẫn được bảo toàn.<br />
                            • Kiểm tra bảo mật {secViolShort} và các quy tắc bảo mật khác vẫn tiếp tục áp dụng bình thường.<br />
                            • Không tự động áp dụng Không tính công ca (NON_PAYABLE).<br />
                            • Bước tiếp theo:{" "}
                            {
                              resolveSecurityNextActionGuidance({
                                ticket,
                                decisionCode: "REJECT_DEVIATION_ONLY",
                              }).guidance
                            }
                          </p>
                        ) : isMissingCheckIn ? (
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            • Không ghi nhận Giờ chấm vào được duyệt; Check-in thực tế vẫn là Chưa ghi nhận.<br />
                            • Giờ chấm ra thực tế ({rawOut}) được giữ nguyên chỉ đọc.<br />
                            • Không tự động áp dụng Không tính công ca (NON_PAYABLE) và không tự tính giờ công khi thiếu Check-In.<br />
                            • Công ca tiếp tục được xử lý theo trạng thái thiếu dữ liệu và chính sách hiện hành.
                          </p>
                        ) : isMissingCheckOut ? (
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            • Không ghi nhận Giờ chấm ra được duyệt; Check-out thực tế vẫn là Chưa ghi nhận.<br />
                            • Giờ chấm vào thực tế ({rawIn}) được giữ nguyên chỉ đọc.<br />
                            • Không tự động áp dụng Không tính công ca (NON_PAYABLE) và không tự tính giờ công khi thiếu Check-Out.<br />
                            • Công ca tiếp tục được xử lý theo trạng thái thiếu dữ liệu và chính sách hiện hành.
                          </p>
                        ) : isMissingBoth && !isReasonOnly ? (
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            • Không ghi nhận Giờ chấm vào &amp; Giờ chấm ra được duyệt; Check-in &amp; Check-out thực tế vẫn là Chưa ghi nhận.<br />
                            • Không tự động áp dụng Không tính công ca (NON_PAYABLE) và không tự tính giờ công khi thiếu cả hai mốc.<br />
                            • Dữ liệu chấm công thực tế ({rawIn} / {rawOut}) và lịch sử Ticket vẫn được bảo toàn.
                          </p>
                        ) : isMissingBoth ? (
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            • Không chấp nhận giải trình của nhân viên cho ca thiếu cả vào &amp; ra.<br />
                            • Thiếu cả hai mốc chấm công và chưa có Approved Time hợp lệ nên ca hiện không phát sinh công (0 giờ).<br />
                            • Dữ liệu chấm công thực tế ({rawIn} / {rawOut}) và lịch sử Ticket vẫn được bảo toàn.<br />
                            • Không áp dụng trạng thái Không tính công ca (NON_PAYABLE) như Từ chối toàn bộ công ca.
                          </p>
                        ) : isLateOutOt ? (
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            • Không ghi nhận thời gian làm thêm (OT ghi nhận = 0 phút).<br />
                            • Giữ nguyên giờ chấm công thực tế và phần công ca chuẩn hợp lệ.<br />
                            • Chính sách xử lý vi phạm hiện hành (nếu có) vẫn áp dụng theo quy định.<br />
                            • Bảo toàn lịch sử Ticket và quyết định xử lý.
                          </p>
                        ) : isReasonOnly ? (
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            • Chỉ từ chối nội dung giải trình (không phải xóa điều chỉnh cộng công đã duyệt).<br />
                            • Không đưa toàn bộ giờ công ca về 0; giữ nguyên giờ công thực tế hợp lệ.<br />
                            • Chính sách xử lý vi phạm hiện hành (nếu có) vẫn áp dụng theo quy định.<br />
                            • Bảo toàn lịch sử Ticket và giờ chấm công thực tế.
                          </p>
                        ) : isMultiItemDeviation ? (
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            • Không chấp nhận phần ngoại lệ được đề nghị cho các hạng mục thuộc Ticket này.<br />
                            • Giờ chấm công thực tế hợp lệ vẫn được giữ nguyên; không đưa toàn bộ giờ công ca về 0.<br />
                            • Chính sách xử lý vi phạm hiện hành (nếu có) áp dụng theo điều kiện từng hạng mục.<br />
                            • Bảo toàn lịch sử Ticket và giờ chấm công thực tế.
                          </p>
                        ) : (
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            • Không đưa toàn bộ giờ công ca về 0.<br />
                            • Chính sách phạt hiện hành (nếu có) vẫn áp dụng theo quy định.<br />
                            • Bảo toàn lịch sử Ticket và giờ chấm công thực tế.
                          </p>
                        )}
                        <div className="pt-1">
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            {isTravelSheetTicket
                              ? "Lý do từ chối đề nghị di chuyển (tùy chọn)"
                              : isAdhocTicket
                              ? "Lý do từ chối yêu cầu ca bổ sung (tùy chọn)"
                              : isSecurityTicket
                              ? `Lý do ${secRejectTitle.toLowerCase()} (tùy chọn)`
                              : isMissingCheckIn
                              ? "Lý do từ chối hợp thức hóa chấm vào (tùy chọn)"
                              : isMissingCheckOut
                              ? "Lý do từ chối hợp thức hóa chấm ra (tùy chọn)"
                              : isMissingBoth && !isReasonOnly
                              ? "Lý do từ chối hợp thức hóa chấm vào & ra (tùy chọn)"
                              : isMissingBoth
                              ? "Lý do từ chối giải trình (tùy chọn)"
                              : isLateOutOt
                              ? "Lý do từ chối ghi nhận OT (tùy chọn)"
                              : isReasonOnly
                              ? "Lý do từ chối giải trình (tùy chọn)"
                              : "Lý do từ chối phần ngoại lệ (tùy chọn)"}
                          </label>
                          <textarea
                            rows={2}
                            value={deviationReason}
                            onChange={(e) => setDeviationReason(e.target.value)}
                            placeholder={
                              isTravelSheetTicket
                                ? "VD: Không phát sinh nhu cầu điều động liên chi nhánh trong khung giờ này..."
                                : isAdhocTicket
                                ? "VD: Chi nhánh chưa xác nhận nhu cầu điều động ca bổ sung tại khung giờ này..."
                                : isSecurityTicket
                                ? "VD: Bằng chứng chưa xác nhận vị trí nhân viên tại cửa hàng vào thời điểm chấm công..."
                                : "VD: Chưa có xác nhận của trưởng ca hoặc không thuộc diện miễn trừ..."
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:border-amber-500 outline-none text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}

              {/* OPTION 2: REJECT_FULL_TICKET — NOT an executable action for Travel-only tickets (R1.1.1.11.5 §6) */}
              {isTravelSheetTicket ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-slate-600">
                  <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    Ticket chỉ di chuyển không áp dụng Từ chối toàn bộ công ca. Việc từ chối chỉ tác
                    động lên đề nghị thời gian di chuyển, không làm thay đổi công ca tại chi nhánh
                    đi hoặc chi nhánh đến.
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!eligibility.canRejectFullTicket}
                  onClick={() => setSelectedOption("REJECT_FULL_TICKET")}
                  className={cn(
                    "w-full text-left p-3.5 rounded-2xl border transition-all space-y-1.5",
                    selectedOption === "REJECT_FULL_TICKET" && eligibility.canRejectFullTicket
                      ? "border-red-500 bg-red-50/70 ring-1 ring-red-500/30"
                      : "border-slate-200 bg-white",
                    !eligibility.canRejectFullTicket && "opacity-60 bg-slate-50 cursor-not-allowed"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-red-700">
                      Từ chối toàn bộ công ca
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    Không tính công cho đúng ca liên quan, nhưng vẫn giữ dữ liệu chấm công thực tế và
                    lịch sử Ticket.
                  </p>
                  {!eligibility.canRejectFullTicket && eligibility.rejectFullDisabledReason && (
                    <div className="mt-2 pt-2 border-t border-slate-200 flex items-start gap-1.5 text-[11px] text-red-700 font-medium">
                      <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>Không khả dụng: {eligibility.rejectFullDisabledReason}</span>
                    </div>
                  )}
                </button>
              )}
            </div>

            <div className="p-4 border-t border-slate-200 grid grid-cols-2 gap-2.5 bg-white">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                Hủy
              </button>
              {selectedOption === "REJECT_DEVIATION_ONLY" ? (
                <button
                  type="button"
                  disabled={!eligibility.canRejectDeviationOnly}
                  onClick={() => onSelectRejectDeviation(deviationReason)}
                  className="min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-bold"
                >
                  Xác nhận từ chối
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!eligibility.canRejectFullTicket}
                  onClick={onProceedToRejectFullPreview}
                  className="min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-bold"
                >
                  Xem tác động
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ============================================================================
 * SCREEN M15 — REJECT FULL IMPACT PREVIEW
 * ============================================================================ */
interface RejectFullImpactPreviewModalProps {
  open: boolean;
  preview: DecisionImpactPreview | null;
  initialReason?: string;
  onClose: () => void;
  onConfirm: (mandatoryReason: string) => void;
}

export function RejectFullImpactPreviewModal({
  open,
  preview,
  initialReason,
  onClose,
  onConfirm,
}: RejectFullImpactPreviewModalProps) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const isControlledCorrectionPreview = Boolean(
    preview?.controlledCorrectionContext?.isControlledCorrection
  );

  useEffect(() => {
    if (open) {
      setReason(initialReason || "");
      setError(null);
    }
  }, [open, initialReason]);

  const handleSubmit = () => {
    const trimmed = reason.trim();
    if (isControlledCorrectionPreview && trimmed.length < 5) {
      setError(
        "Bắt buộc nhập lý do Điều chỉnh có kiểm soát sang Từ chối toàn bộ công ca (tối thiểu 5 ký tự)."
      );
      return;
    }
    if (trimmed.length === 0) {
      setError("Bắt buộc nhập lý do từ chối toàn bộ công ca trước khi xác nhận.");
      return;
    }
    setError(null);
    onConfirm(trimmed);
  };

  return (
    <AnimatePresence>
      {open && preview && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-900/65 backdrop-blur-[2px]">
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 320 }}
            className="w-full max-w-md bg-white rounded-t-3xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-red-100 bg-red-50/70 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-red-600 shrink-0" />
                <div>
                  <h3 className="text-base font-bold text-red-900 font-display">
                    {isControlledCorrectionPreview
                      ? "Xem trước tác động — Điều chỉnh sang Từ chối toàn bộ"
                      : "Xem trước tác động — Từ chối toàn bộ công ca"}
                  </h3>
                  <p className="text-[11px] font-mono text-red-700">
                    {preview.ticketCode}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-white/80 text-slate-600 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3.5 text-xs">
              {preview.controlledCorrectionContext?.isControlledCorrection && (
                <div className="rounded-2xl bg-[#F0F6FA] border border-[#558BAD]/35 p-3.5 space-y-1.5 text-slate-800">
                  <p className="font-bold text-[#355A72] flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>Đối chiếu Điều chỉnh có kiểm soát (Trước → Sau)</span>
                  </p>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Quyết định trước đó</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {formatDecisionLabelForDisplay(
                        preview.controlledCorrectionContext.previousDecisionLabel
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Quyết định thay thế đề xuất</span>
                    <span className="font-bold text-red-700 text-right">
                      Từ chối toàn bộ công ca (0 giờ)
                    </span>
                  </div>
                </div>
              )}

              {/* Authoritative Warning Box */}
              <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5 text-red-900 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-red-800">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Cảnh báo tác động trực tiếp lên công ca</span>
                </div>
                <p className="leading-relaxed">
                  {preview.warningMessage || (
                    <>
                      Từ chối toàn bộ công ca sẽ khiến giờ công được tính của ca này bằng{" "}
                      <strong>0</strong>. Dữ liệu chấm công thực tế vẫn được bảo toàn.
                    </>
                  )}
                </p>
              </div>

              {/* Target Identity & Attendance Record */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Nhân viên</span>
                  <span className="font-bold text-slate-900">
                    {preview.employeeName} ({preview.employeeCode})
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Mã Ticket</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {preview.ticketCode}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Ca liên quan</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {preview.relatedShiftLabel}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Bản ghi chấm công đích</span>
                  <span className="font-mono font-bold text-[#446E8A]">
                    {preview.attendanceRecordId}
                  </span>
                </div>

                {/* Raw Actual Preserved */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                  <div className="bg-white border border-slate-200 rounded-xl p-2">
                    <span className="text-[10px] text-slate-500 flex items-center gap-1">
                      <Lock className="w-3 h-3" /> Giờ vào thực tế (Bảo toàn)
                    </span>
                    <span className="font-mono font-bold text-slate-900 block mt-0.5">
                      {preview.rawActualIn}
                    </span>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-2">
                    <span className="text-[10px] text-slate-500 flex items-center gap-1">
                      <Lock className="w-3 h-3" /> Giờ ra thực tế (Bảo toàn)
                    </span>
                    <span className="font-mono font-bold text-slate-900 block mt-0.5">
                      {preview.rawActualOut}
                    </span>
                  </div>
                </div>

                {/* Payable Before vs After (Separated Regular vs Pending/Approved OT on LATE_OUT_OT — R1.1.1.5 F04) */}
                {preview.otRejectFullBreakdown ? (
                  <div className="pt-2 border-t border-slate-200 space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Công ca chuẩn hiện tại</span>
                      <span className="font-semibold text-slate-800 text-right">
                        {preview.otRejectFullBreakdown.regularShiftPayableDisplay}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">OT đủ điều kiện chờ duyệt</span>
                      <span className="font-medium text-slate-700 text-right">
                        {preview.otRejectFullBreakdown.pendingEligibleOtDisplay}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">OT đã duyệt / ghi nhận</span>
                      <span className="font-medium text-slate-700 text-right">
                        {preview.otRejectFullBreakdown.approvedRecordedOtDisplay}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 pt-1 border-t border-slate-200/70">
                      <span className="text-slate-500">Công ca sau quyết định</span>
                      <span className="font-mono font-extrabold text-red-700 text-right">
                        {preview.otRejectFullBreakdown.finalShiftPayableDisplay}
                      </span>
                    </div>
                  </div>
                ) : (preview.missingOutRejectFullBreakdown || preview.missingInRejectFullBreakdown) ? (() => {
                  const mb = (preview.missingOutRejectFullBreakdown || preview.missingInRejectFullBreakdown)!;
                  return (
                    <div className="pt-2 border-t border-slate-200 space-y-1.5">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Trạng thái công hiện tại</span>
                        <span className="font-semibold text-amber-800 text-right">
                          {mb.currentPayableDisplay}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2 pt-1 border-t border-slate-200/70">
                        <span className="text-slate-500">Công ca sau quyết định</span>
                        <span className="font-mono font-extrabold text-red-700 text-right">
                          {mb.finalPayableDisplay}
                        </span>
                      </div>
                    </div>
                  );
                })() : preview.missingBothRejectFullBreakdown ? (
                  <div className="pt-2 border-t border-slate-200 space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 shrink-0">Công ca hiện tại</span>
                      <span className="font-semibold text-amber-800 text-right">
                        {preview.missingBothRejectFullBreakdown.currentPayableDisplay}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 shrink-0">Nguyên nhân hiện tại</span>
                      <span className="font-medium text-slate-700 text-right">
                        {preview.missingBothRejectFullBreakdown.currentReasonDisplay}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 pt-1 border-t border-slate-200/70">
                      <span className="text-slate-500 shrink-0">Công ca sau quyết định</span>
                      <span className="font-mono font-extrabold text-red-700 text-right">
                        {preview.missingBothRejectFullBreakdown.finalPayableDisplay}
                      </span>
                    </div>
                  </div>
                ) : preview.securityRejectFullBreakdown ? (
                  <div className="pt-2 border-t border-slate-200 space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 shrink-0">Trạng thái trước quyết định</span>
                      <span className="font-semibold text-amber-800 text-right">
                        {preview.securityRejectFullBreakdown.beforeAttendanceStateDisplay}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 shrink-0">Công ca hiện tại</span>
                      <span className="font-medium text-slate-700 text-right">
                        {preview.securityRejectFullBreakdown.beforePayableStatusDisplay}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 pt-1 border-t border-slate-200/70">
                      <span className="text-slate-500 shrink-0">Công ca sau quyết định</span>
                      <span className="font-mono font-extrabold text-red-700 text-right">
                        {preview.securityRejectFullBreakdown.afterPayableDispositionDisplay}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 pt-1 border-t border-slate-200/60 leading-relaxed">
                      {preview.securityRejectFullBreakdown.securityIncidentPreservationDisplay}
                    </p>
                  </div>
                ) : (
                  <div className="pt-2 border-t border-slate-200 space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Giờ công được tính hiện tại</span>
                      <span className="font-semibold text-slate-800 text-right">
                        {formatPayableDisplayLabel(preview.currentPayableLabel)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Công ca sau quyết định</span>
                      <span className="font-mono font-extrabold text-red-700">
                        0 giờ (Không tính công ca)
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Related Tickets, Suppressed Adjustments, Independent Travel */}
              <div className="rounded-2xl bg-white border border-slate-200 p-3.5 space-y-2.5">
                <div>
                  <p className="font-bold text-slate-800 mb-1">Ticket liên quan bị ảnh hưởng</p>
                  {preview.relatedTicketDetails && preview.relatedTicketDetails.length > 0 ? (
                    <ul className="space-y-1.5 text-slate-600">
                      {preview.relatedTicketDetails.map((rel) => {
                        const st = TICKET_STATUS_META[rel.status];
                        return (
                          <li
                            key={rel.ticketId}
                            className="bg-slate-50 border border-slate-200/80 rounded-xl p-2 space-y-0.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-bold text-slate-900">
                                {rel.ticketCode}
                              </span>
                              <span
                                className={cn(
                                  "text-[11px] font-semibold px-1.5 py-0.5 rounded border",
                                  st.bgClass,
                                  st.textClass,
                                  st.borderClass
                                )}
                              >
                                {st.label}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600">{rel.relationship}</p>
                            <p className="text-[11px] text-slate-700 font-medium">
                              Dự kiến: {rel.expectedImpact}
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                  ) : preview.relatedTicketsAffected.length > 0 ? (
                    <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
                      {preview.relatedTicketsAffected.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-slate-500">Không có Ticket liên quan khác</p>
                  )}
                </div>

                {preview.stagedAdjustmentsNotCommitted &&
                  preview.stagedAdjustmentsNotCommitted.length > 0 && (
                    <div>
                      <p className="font-bold text-amber-900 mb-1">
                        Khoản tạm tính chờ chốt công sẽ không có hiệu lực
                      </p>
                      <ul className="list-disc pl-4 text-amber-900/90 space-y-0.5">
                        {preview.stagedAdjustmentsNotCommitted.map((staged, i) => (
                          <li key={i}>{staged}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                <div>
                  <p className="font-bold text-slate-800 mb-1">
                    Điều chỉnh công đã duyệt bị ảnh hưởng
                  </p>
                  {preview.approvedAdjustmentsSuppressed.length > 0 ? (
                    <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
                      {preview.approvedAdjustmentsSuppressed.map((adj, i) => (
                        <li key={i}>{adj}</li>
                      ))}
                    </ul>
                  ) : preview.stagedAdjustmentsNotCommitted &&
                    preview.stagedAdjustmentsNotCommitted.length > 0 ? (
                    <p className="text-slate-500">
                      Chưa có khoản điều chỉnh nào đã cam kết trước đó (khoản đang chọn tạm tính ở
                      trên sẽ không được cam kết, về 0 phút)
                    </p>
                  ) : (
                    <p className="text-slate-500">
                      Không có điều chỉnh công đã duyệt bị ảnh hưởng
                    </p>
                  )}
                </div>

                <div>
                  <p className="font-bold text-slate-800 mb-1">
                    Thời gian di chuyển cần xét riêng
                  </p>
                  <p className="text-[11px] text-slate-600 mb-1 leading-relaxed">
                    Thời gian di chuyển được xét duyệt riêng, không tự động bị từ chối cùng công ca.
                  </p>
                  {preview.independentTravelSegments.length > 0 ? (
                    <ul className="list-disc pl-4 text-[#446E8A] space-y-0.5">
                      {preview.independentTravelSegments.map((seg, i) => (
                        <li key={i}>{seg}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-slate-500">Không có thời gian di chuyển cần xét riêng</p>
                  )}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 flex items-start gap-2 text-[11px] text-slate-600 leading-relaxed">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-500" />
                <span>
                  Bản xem trước mô phỏng · Kết quả cuối cùng sẽ được hệ thống tính công xác nhận khi áp dụng thực tế.
                </span>
              </div>

              {/* Mandatory Decision Reason */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-900">
                  Lý do từ chối toàn bộ công ca <span className="text-red-600">*</span>
                </label>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Bắt buộc nêu rõ lý do từ chối toàn bộ công ca này để lưu hồ sơ Audit..."
                  className={cn(
                    "w-full px-3 py-2.5 rounded-xl border bg-slate-50 focus:bg-white outline-none text-xs",
                    error ? "border-red-400 focus:border-red-500" : "border-slate-200 focus:border-red-500"
                  )}
                />
                {error && <p className="text-[11px] font-semibold text-red-600">{error}</p>}
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 grid grid-cols-2 gap-2.5 bg-white">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={
                  isControlledCorrectionPreview
                    ? reason.trim().length < 5
                    : reason.trim().length === 0
                }
                onClick={handleSubmit}
                className="min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-bold flex items-center justify-center gap-1.5"
              >
                <XCircle className="w-4 h-4" />
                {isControlledCorrectionPreview
                  ? "Xác nhận điều chỉnh"
                  : "Xác nhận từ chối toàn bộ"}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ============================================================================
 * SCREEN M18 — CONTROLLED CORRECTION / HOÀN TÁC CÓ KIỂM SOÁT
 * ============================================================================ */
export interface ControlledCorrectionPayload {
  otApproved?: boolean;
  approvedInDateTimeIso?: string;
  approvedOutDateTimeIso?: string;
  travelNormalDecision?: "APPROVED_CLAIMED" | "REJECTED_ZERO";
  travelIncidentDecision?: "APPROVED_CLAIMED" | "REJECTED_ZERO" | "NOT_APPLICABLE";
}

interface ControlledCorrectionSheetProps {
  open: boolean;
  ticket: ManagerAttendanceTicket;
  eligibility?: ManagerTicketEligibility;
  onClose: () => void;
  onConfirm: (
    newDecision: ManagerDecisionCode,
    reason: string,
    payload?: ControlledCorrectionPayload
  ) => void;
}

export function ControlledCorrectionSheet({
  open,
  ticket,
  eligibility,
  onClose,
  onConfirm,
}: ControlledCorrectionSheetProps) {
  const [newDecision, setNewDecision] = useState<ManagerDecisionCode>("APPROVE");
  const [reason, setReason] = useState("");
  const [otApproved, setOtApproved] = useState<boolean | null>(null);
  const [corrInDate, setCorrInDate] = useState("");
  const [corrInTime, setCorrInTime] = useState("");
  const [corrOutDate, setCorrOutDate] = useState("");
  const [corrOutTime, setCorrOutTime] = useState("");
  const [corrTravelNormal, setCorrTravelNormal] = useState<
    "APPROVED_CLAIMED" | "REJECTED_ZERO" | null
  >(null);
  const [corrTravelIncident, setCorrTravelIncident] = useState<
    "APPROVED_CLAIMED" | "REJECTED_ZERO" | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  const isAdhocCorrection = isAdhocTicketClassification(ticket);
  const isTravelTicket = ticket.requestGroup === "TRAVEL" || Boolean(ticket.travel);
  const isMissingOutTicket =
    ticket.violationType === "MISSING_CHECK_OUT" ||
    ticket.violationType === "MISSING_CHECK_OUT_SYSTEM_CLOSED";
  const hasSingleRecord = Boolean(
    ticket.attendance.attendanceRecordId &&
      ticket.attendance.attendanceRecordId.trim().length > 0 &&
      !/[\s,;|/]/.test(ticket.attendance.attendanceRecordId.trim())
  );

  const canTargetApprove = eligibility
    ? eligibility.canControlledCorrectionToApprove !== false
    : true;
  const approveBlockedReason = eligibility?.controlledCorrectionApproveBlockedReason ?? null;

  const canTargetRejectDeviation = !isAdhocCorrection &&
    (eligibility ? eligibility.canControlledCorrectionToRejectDeviation !== false : true);
  const rejectDeviationBlockedReason =
    eligibility?.controlledCorrectionRejectDeviationBlockedReason ?? null;

  const canTargetRejectFull = eligibility
    ? eligibility.canControlledCorrectionToRejectFull === true
    : hasSingleRecord && !isTravelTicket && ticket.rejectFullPolicyEligible !== false;
  const rejectFullBlockedReason =
    eligibility?.controlledCorrectionRejectFullBlockedReason ?? null;

  const needsOtInput =
    newDecision === "APPROVE" &&
    ticket.violationType === "LATE_OUT_OT" &&
    Boolean(ticket.deviation?.otEligible);
  const otMetrics = needsOtInput ? resolveTicketOtMetrics(ticket) : null;

  const securityNeedsManualIn =
    Boolean(ticket.security) &&
    ticket.security?.attendanceAction === "CHECK_IN" &&
    (ticket.rawAttendanceFacts.rawInStatus !== "RECORDED" ||
      !ticket.rawAttendanceFacts.rawActualInTime);
  const securityNeedsManualOut =
    Boolean(ticket.security) &&
    ticket.security?.attendanceAction === "CHECK_OUT" &&
    (ticket.rawAttendanceFacts.rawOutStatus !== "RECORDED" ||
      !ticket.rawAttendanceFacts.rawActualOutTime);

  const needsApprovedInInput =
    newDecision === "APPROVE" &&
    (ticket.violationType === "MISSING_CHECK_IN" ||
      ticket.violationType === "MISSING_BOTH" ||
      securityNeedsManualIn);
  const needsApprovedOutInput =
    newDecision === "APPROVE" &&
    (isMissingOutTicket || ticket.violationType === "MISSING_BOTH" || securityNeedsManualOut);
  const needsTravelInput = newDecision === "APPROVE" && Boolean(ticket.travel);

  useEffect(() => {
    if (open) {
      const preferredOrder: Array<{ code: ManagerDecisionCode; allowed: boolean }> =
        ticket.status === "APPROVED"
          ? [
              { code: "REJECT_DEVIATION_ONLY", allowed: canTargetRejectDeviation },
              { code: "REJECT_FULL_TICKET", allowed: canTargetRejectFull },
              { code: "APPROVE", allowed: canTargetApprove },
            ]
          : [
              { code: "APPROVE", allowed: canTargetApprove },
              {
                code:
                  ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET"
                    ? "REJECT_DEVIATION_ONLY"
                    : "REJECT_FULL_TICKET",
                allowed:
                  ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET"
                    ? canTargetRejectDeviation
                    : canTargetRejectFull,
              },
              { code: "REJECT_DEVIATION_ONLY", allowed: canTargetRejectDeviation },
              { code: "REJECT_FULL_TICKET", allowed: canTargetRejectFull },
            ];
      const firstAllowed = preferredOrder.find((item) => item.allowed)?.code ?? "APPROVE";
      setNewDecision(firstAllowed);
      setReason("");
      setOtApproved(
        typeof ticket.currentDecision?.otApproved === "boolean"
          ? ticket.currentDecision.otApproved
          : null
      );
      const existingIn = splitIsoToDateAndTime(ticket.attendance.approvedInIso);
      const existingOut = splitIsoToDateAndTime(ticket.attendance.approvedOutIso);
      setCorrInDate(existingIn.date || ticket.attendance.workDateIso || "");
      setCorrInTime(existingIn.time || "");
      setCorrOutDate(existingOut.date || ticket.attendance.workDateIso || "");
      setCorrOutTime(existingOut.time || "");
      setCorrTravelNormal(
        ticket.travel?.normalComponentDecision === "APPROVED_CLAIMED" ||
          ticket.travel?.normalComponentDecision === "REJECTED_ZERO"
          ? ticket.travel.normalComponentDecision
          : null
      );
      setCorrTravelIncident(
        ticket.travel?.incidentComponentDecision === "APPROVED_CLAIMED" ||
          ticket.travel?.incidentComponentDecision === "REJECTED_ZERO"
          ? ticket.travel.incidentComponentDecision
          : null
      );
      setError(null);
    }
  }, [
    open,
    ticket,
    canTargetApprove,
    canTargetRejectDeviation,
    canTargetRejectFull,
  ]);

  const requiresPreviewStep =
    newDecision === "REJECT_FULL_TICKET" || (Boolean(ticket.travel) && newDecision === "APPROVE");

  const handleSubmit = () => {
    const selectedAllowed =
      newDecision === "APPROVE"
        ? canTargetApprove
        : newDecision === "REJECT_DEVIATION_ONLY"
        ? canTargetRejectDeviation
        : canTargetRejectFull;
    if (!selectedAllowed) {
      setError(
        (newDecision === "APPROVE"
          ? approveBlockedReason
          : newDecision === "REJECT_DEVIATION_ONLY"
          ? rejectDeviationBlockedReason
          : rejectFullBlockedReason) ||
          "Quyết định mục tiêu không đủ điều kiện áp dụng cho Ticket này."
      );
      return;
    }
    if (reason.trim().length < 5) {
      setError("Bắt buộc nhập lý do Hoàn tác / Điều chỉnh có kiểm soát (tối thiểu 5 ký tự).");
      return;
    }
    if (needsOtInput && typeof otApproved !== "boolean") {
      setError("Vui lòng chọn rõ Có tính OT hoặc Không tính OT trước khi lưu điều chỉnh.");
      return;
    }
    if (needsApprovedInInput && (!corrInDate.trim() || !corrInTime.trim())) {
      setError("Vui lòng nhập đầy đủ ngày và giờ chấm vào được duyệt trước khi điều chỉnh sang Đã duyệt.");
      return;
    }
    if (needsApprovedOutInput && (!corrOutDate.trim() || !corrOutTime.trim())) {
      setError("Vui lòng nhập đầy đủ ngày và giờ chấm ra được duyệt trước khi điều chỉnh sang Đã duyệt.");
      return;
    }
    if (needsTravelInput) {
      if (!corrTravelNormal) {
        setError("Vui lòng chọn quyết định cho thành phần Di chuyển thông thường.");
        return;
      }
      if ((ticket.travel?.claimedIncidentExceptionMinutes ?? 0) > 0 && !corrTravelIncident) {
        setError("Vui lòng chọn quyết định cho thành phần Ngoại lệ sự cố di chuyển.");
        return;
      }
    }

    const payload: ControlledCorrectionPayload = {
      otApproved: needsOtInput ? (otApproved ?? undefined) : undefined,
      approvedInDateTimeIso: needsApprovedInInput
        ? `${corrInDate.trim()}T${corrInTime.trim()}:00+07:00`
        : undefined,
      approvedOutDateTimeIso: needsApprovedOutInput
        ? `${corrOutDate.trim()}T${corrOutTime.trim()}:00+07:00`
        : undefined,
      travelNormalDecision: needsTravelInput ? (corrTravelNormal ?? undefined) : undefined,
      travelIncidentDecision: needsTravelInput
        ? (ticket.travel?.claimedIncidentExceptionMinutes ?? 0) > 0
          ? (corrTravelIncident ?? undefined)
          : "NOT_APPLICABLE"
        : undefined,
    };
    setError(null);
    onConfirm(newDecision, reason.trim(), payload);
  };

  const decisionOptions: Array<{
    code: ManagerDecisionCode;
    label: string;
    enabled: boolean;
    blockedReason: string | null;
  }> = [
    {
      code: "APPROVE",
      label: isAdhocCorrection
        ? "Điều chỉnh thành: Duyệt chốt công"
        : "Điều chỉnh thành: Đã duyệt",
      enabled: canTargetApprove,
      blockedReason: approveBlockedReason,
    },
    ...(!isAdhocCorrection
      ? [
          {
            code: "REJECT_DEVIATION_ONLY" as const,
            label: "Điều chỉnh thành: Từ chối phần ngoại lệ",
            enabled: canTargetRejectDeviation,
            blockedReason: rejectDeviationBlockedReason,
          },
        ]
      : []),
    ...(!isTravelTicket
      ? [
          {
            code: "REJECT_FULL_TICKET" as const,
            label: "Điều chỉnh thành: Từ chối toàn bộ công ca",
            enabled: canTargetRejectFull,
            blockedReason: rejectFullBlockedReason,
          },
        ]
      : []),
  ];

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-900/60 backdrop-blur-[2px]">
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 320 }}
            className="w-full max-w-md bg-white rounded-t-3xl max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <RotateCcw className="w-5 h-5 text-[#558BAD]" />
                <div>
                  <h3 className="text-base font-bold text-slate-900 font-display">
                    Hoàn tác / Điều chỉnh có kiểm soát
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Lưu đầy đủ bản ghi Trước / Sau vào lịch sử xử lý
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-1">
                <p className="text-slate-500">Quyết định trước đó</p>
                <p className="font-bold text-slate-900">
                  {ticket.currentDecision?.decisionLabel
                    ? formatDecisionLabelForDisplay(ticket.currentDecision.decisionLabel)
                    : ticket.status}
                </p>
                <p className="text-[11px] text-slate-500">
                  Điều chỉnh có kiểm soát sẽ ghi nhận quyết định mới cùng dấu vết Trước / Sau đầy
                  đủ trong lịch sử xử lý.
                </p>
              </div>

              <div className="space-y-2">
                <label className="font-bold text-slate-800 block">Chọn quyết định mới</label>
                {decisionOptions.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    disabled={!opt.enabled}
                    onClick={() => {
                      if (!opt.enabled) return;
                      setNewDecision(opt.code);
                      if (error) setError(null);
                    }}
                    className={cn(
                      "w-full p-3 rounded-xl border text-left transition-colors space-y-1",
                      !opt.enabled
                        ? "border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed"
                        : newDecision === opt.code
                        ? "border-[#558BAD] bg-[#F0F6FA] text-slate-900 font-semibold"
                        : "border-slate-200 bg-white text-slate-700 font-semibold"
                    )}
                  >
                    <span className="block">{opt.label}</span>
                    {!opt.enabled && opt.blockedReason && (
                      <span className="block text-[11px] font-normal text-slate-500 leading-snug">
                        {opt.blockedReason}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {needsOtInput && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <p className="font-bold text-slate-800">
                    Xác nhận lựa chọn OT khi điều chỉnh sang Đã duyệt <span className="text-red-600">*</span>
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={otMetrics?.eligibleOtMinutes === null}
                      onClick={() => {
                        setOtApproved(true);
                        if (error) setError(null);
                      }}
                      className={cn(
                        "p-2.5 rounded-xl border text-left font-semibold disabled:opacity-45",
                        otApproved === true
                          ? "border-[#558BAD] bg-[#F0F6FA] text-slate-900"
                          : "border-slate-200 bg-white text-slate-700"
                      )}
                    >
                      Có tính OT ({otMetrics?.eligibleOtMinutes ?? 0}p)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOtApproved(false);
                        if (error) setError(null);
                      }}
                      className={cn(
                        "p-2.5 rounded-xl border text-left font-semibold",
                        otApproved === false
                          ? "border-[#558BAD] bg-[#F0F6FA] text-slate-900"
                          : "border-slate-200 bg-white text-slate-700"
                      )}
                    >
                      Không tính OT (0p)
                    </button>
                  </div>
                </div>
              )}

              {needsApprovedInInput && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <p className="font-bold text-slate-800">
                    Giờ chấm vào được duyệt <span className="text-red-600">*</span>
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={corrInDate}
                      onChange={(e) => setCorrInDate(e.target.value)}
                      className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                    />
                    <input
                      type="time"
                      value={corrInTime}
                      onChange={(e) => setCorrInTime(e.target.value)}
                      className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                    />
                  </div>
                </div>
              )}

              {needsApprovedOutInput && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <p className="font-bold text-slate-800">
                    Giờ chấm ra được duyệt <span className="text-red-600">*</span>
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={corrOutDate}
                      onChange={(e) => setCorrOutDate(e.target.value)}
                      className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                    />
                    <input
                      type="time"
                      value={corrOutTime}
                      onChange={(e) => setCorrOutTime(e.target.value)}
                      className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                    />
                  </div>
                </div>
              )}

              {needsTravelInput && ticket.travel && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                  <p className="font-bold text-slate-800">
                    Quyết định thành phần di chuyển <span className="text-red-600">*</span>
                  </p>
                  <div className="space-y-1">
                    <span className="text-[11px] text-slate-600">
                      Di chuyển thông thường ({ticket.travel.claimedNormalTravelMinutes} phút)
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setCorrTravelNormal("APPROVED_CLAIMED")}
                        className={cn(
                          "p-2 rounded-xl border font-semibold",
                          corrTravelNormal === "APPROVED_CLAIMED"
                            ? "border-[#558BAD] bg-[#F0F6FA] text-slate-900"
                            : "border-slate-200 bg-white text-slate-700"
                        )}
                      >
                        Duyệt ({ticket.travel.claimedNormalTravelMinutes}p)
                      </button>
                      <button
                        type="button"
                        onClick={() => setCorrTravelNormal("REJECTED_ZERO")}
                        className={cn(
                          "p-2 rounded-xl border font-semibold",
                          corrTravelNormal === "REJECTED_ZERO"
                            ? "border-[#558BAD] bg-[#F0F6FA] text-slate-900"
                            : "border-slate-200 bg-white text-slate-700"
                        )}
                      >
                        Từ chối (0p)
                      </button>
                    </div>
                  </div>
                  {ticket.travel.claimedIncidentExceptionMinutes > 0 && (
                    <div className="space-y-1">
                      <span className="text-[11px] text-slate-600">
                        Ngoại lệ sự cố ({ticket.travel.claimedIncidentExceptionMinutes} phút)
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setCorrTravelIncident("APPROVED_CLAIMED")}
                          className={cn(
                            "p-2 rounded-xl border font-semibold",
                            corrTravelIncident === "APPROVED_CLAIMED"
                              ? "border-[#558BAD] bg-[#F0F6FA] text-slate-900"
                              : "border-slate-200 bg-white text-slate-700"
                          )}
                        >
                          Duyệt ({ticket.travel.claimedIncidentExceptionMinutes}p)
                        </button>
                        <button
                          type="button"
                          onClick={() => setCorrTravelIncident("REJECTED_ZERO")}
                          className={cn(
                            "p-2 rounded-xl border font-semibold",
                            corrTravelIncident === "REJECTED_ZERO"
                              ? "border-[#558BAD] bg-[#F0F6FA] text-slate-900"
                              : "border-slate-200 bg-white text-slate-700"
                          )}
                        >
                          Từ chối (0p)
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="font-bold text-slate-800 block">
                  Lý do điều chỉnh bắt buộc (Audit) <span className="text-red-600">*</span>
                </label>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="VD: Đã bổ sung đối chiếu ảnh bàn giao khách VIP hợp lệ..."
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#558BAD] outline-none text-xs"
                />
                {error && <p className="text-[11px] font-semibold text-red-600">{error}</p>}
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 grid grid-cols-2 gap-2.5 bg-white">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                className={cn(
                  "min-h-[44px] rounded-xl text-white text-sm font-bold",
                  newDecision === "REJECT_FULL_TICKET"
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-[#558BAD] hover:bg-[#446E8A]"
                )}
              >
                {requiresPreviewStep ? "Tiếp tục xem trước tác động" : "Lưu điều chỉnh"}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ============================================================================
 * SCREEN M19 — AD-HOC STEP 1 STANDARD WORK TIME SETUP SHEET (SC-14)
 * ============================================================================ */
interface AdhocStep1SetupSheetProps {
  open: boolean;
  ticket: ManagerAttendanceTicket;
  policyConfig: AdhocPolicyConfig;
  onClose: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
  onSubmit: (req: {
    standardCheckInIso: string;
    standardCheckOutIso: string;
    assignedSkillTagId: string;
    crossMidnightAccounting?: AdhocCrossMidnightAccounting | null;
  }) => { ok: boolean; message?: string };
}

function splitIsoToDateAndTime(iso?: string | null): { date: string; time: string } {
  if (!iso) return { date: "", time: "" };
  const match = iso.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  if (!match) return { date: "", time: "" };
  return { date: match[1], time: match[2] };
}

export function AdhocStep1SetupSheet({
  open,
  ticket,
  policyConfig,
  onClose,
  onDirtyChange,
  onSubmit,
}: AdhocStep1SetupSheetProps) {
  const existingBaseline = ticket.adhoc?.standardBaseline ?? null;
  const activeSkills = DEMO_ADHOC_SKILLS.filter((s) => s.isActive);

  const resolvedRawInIso = resolveAdhocRawPunchIso({
    explicitIso: ticket.attendance.rawActualInIso,
    hhmmTime: ticket.rawAttendanceFacts.rawActualInTime,
    status: ticket.rawAttendanceFacts.rawInStatus,
    workDateIso: ticket.attendance.workDateIso,
  });
  const resolvedRawOutIso = resolveAdhocRawPunchIso({
    explicitIso: ticket.attendance.rawActualOutIso,
    hhmmTime: ticket.rawAttendanceFacts.rawActualOutTime,
    status: ticket.rawAttendanceFacts.rawOutStatus,
    workDateIso: ticket.attendance.workDateIso,
  });
  const occurrenceWindow = resolveAdhocOccurrenceDateWindow({
    workDateIso: ticket.attendance.workDateIso,
    rawActualInIso: resolvedRawInIso,
    rawActualOutIso: resolvedRawOutIso,
  });

  const initialConfirmedStart =
    existingBaseline && existingBaseline.standardTimeStatus === "CONFIRMED"
      ? splitIsoToDateAndTime(existingBaseline.standardCheckInIso)
      : null;
  const initialConfirmedEnd =
    existingBaseline && existingBaseline.standardTimeStatus === "CONFIRMED"
      ? splitIsoToDateAndTime(existingBaseline.standardCheckOutIso)
      : null;

  const [stdInDate, setStdInDate] = useState(
    initialConfirmedStart?.date || (occurrenceWindow.ok ? occurrenceWindow.defaultInDateIso : "")
  );
  const [stdInTime, setStdInTime] = useState(initialConfirmedStart?.time || "");
  const [stdOutDate, setStdOutDate] = useState(
    initialConfirmedEnd?.date || (occurrenceWindow.ok ? occurrenceWindow.defaultOutDateIso : "")
  );
  const [stdOutTime, setStdOutTime] = useState(initialConfirmedEnd?.time || "");
  const [skillId, setSkillId] = useState(
    existingBaseline && existingBaseline.standardTimeStatus === "CONFIRMED"
      ? existingBaseline.assignedSkillTagId ?? ""
      : ""
  );
  const [crossAccounting, setCrossAccounting] =
    useState<AdhocCrossMidnightAccounting | null>(
      existingBaseline && existingBaseline.standardTimeStatus === "CONFIRMED"
        ? existingBaseline.crossMidnightAccounting ?? null
        : null
    );
  const [historicalDateResetNotice, setHistoricalDateResetNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingOverlapConfirm, setPendingOverlapConfirm] = useState<{
    warning: AdhocStandardOverlapWarningResult;
    payload: {
      standardCheckInIso: string;
      standardCheckOutIso: string;
      assignedSkillTagId: string;
      crossMidnightAccounting: AdhocCrossMidnightAccounting | null;
    };
  } | null>(null);

  useEffect(() => {
    if (open) {
      if (existingBaseline && existingBaseline.standardTimeStatus === "CONFIRMED") {
        const start = splitIsoToDateAndTime(existingBaseline.standardCheckInIso);
        const end = splitIsoToDateAndTime(existingBaseline.standardCheckOutIso);
        const existingCtxCheck = validateAdhocOccurrenceDateContext({
          standardCheckInIso: existingBaseline.standardCheckInIso,
          standardCheckOutIso: existingBaseline.standardCheckOutIso,
          workDateIso: ticket.attendance.workDateIso,
          rawActualInIso: resolvedRawInIso,
          rawActualOutIso: resolvedRawOutIso,
        });
        if (existingCtxCheck.ok === false && occurrenceWindow.ok) {
          setStdInDate(occurrenceWindow.defaultInDateIso);
          setStdInTime(start.time);
          setStdOutDate(occurrenceWindow.defaultOutDateIso);
          setStdOutTime(end.time);
          setHistoricalDateResetNotice(
            "Ngày chuẩn đã lưu trước đó không thuộc ngày làm việc của ca nên đã được đưa về ngày làm việc gốc để bạn kiểm tra và xác nhận lại."
          );
        } else {
          setStdInDate(start.date);
          setStdInTime(start.time);
          setStdOutDate(end.date);
          setStdOutTime(end.time);
          setHistoricalDateResetNotice(null);
        }
        setSkillId(existingBaseline.assignedSkillTagId ?? "");
        setCrossAccounting(existingBaseline.crossMidnightAccounting ?? null);
      } else if (occurrenceWindow.ok) {
        // SC14-R31-UI01: Pre-anchor occurrence date from ticket.attendance.workDateIso; NEVER auto-fill clock times!
        setStdInDate(occurrenceWindow.defaultInDateIso);
        setStdInTime("");
        setStdOutDate(occurrenceWindow.defaultOutDateIso);
        setStdOutTime("");
        setSkillId("");
        setCrossAccounting(null);
        setHistoricalDateResetNotice(null);
      } else {
        // NEVER auto-fill from 09:30–13:30, Raw Actual, or device clock!
        setStdInDate("");
        setStdInTime("");
        setStdOutDate("");
        setStdOutTime("");
        setSkillId("");
        setCrossAccounting(null);
        setHistoricalDateResetNotice(null);
      }
      setError(null);
      setPendingOverlapConfirm(null);
      onDirtyChange?.(false);
    }
  }, [
    open,
    ticket.id,
    ticket.attendance.workDateIso,
    existingBaseline,
    occurrenceWindow.ok,
    occurrenceWindow.ok ? occurrenceWindow.defaultInDateIso : "",
    occurrenceWindow.ok ? occurrenceWindow.defaultOutDateIso : "",
    resolvedRawInIso,
    resolvedRawOutIso,
    onDirtyChange,
  ]);

  const composedInIso =
    stdInDate && stdInTime ? `${stdInDate}T${stdInTime}:00+07:00` : "";
  const composedOutIso =
    stdOutDate && stdOutTime ? `${stdOutDate}T${stdOutTime}:00+07:00` : "";
  const crossesMidnight =
    Boolean(composedInIso && composedOutIso) &&
    checkAdhocCrossesMidnight(composedInIso, composedOutIso);

  const liveOverlapWarning =
    composedInIso && composedOutIso
      ? evaluateAdhocStandardOverlapWarning({
          ticket,
          standardCheckInIso: composedInIso,
          standardCheckOutIso: composedOutIso,
        })
      : null;

  const markDirty = (
    nextInDate: string,
    nextInTime: string,
    nextOutDate: string,
    nextOutTime: string,
    nextSkillId: string,
    nextAcc: AdhocCrossMidnightAccounting | null
  ) => {
    setPendingOverlapConfirm(null);
    if (!existingBaseline) {
      const initInDate = occurrenceWindow.ok ? occurrenceWindow.defaultInDateIso : "";
      const initOutDate = occurrenceWindow.ok ? occurrenceWindow.defaultOutDateIso : "";
      const anyFilled = Boolean(
        nextInDate !== initInDate ||
          nextOutDate !== initOutDate ||
          nextInTime ||
          nextOutTime ||
          nextSkillId ||
          nextAcc
      );
      onDirtyChange?.(anyFilled);
      return;
    }
    const baseIn = splitIsoToDateAndTime(existingBaseline.standardCheckInIso);
    const baseOut = splitIsoToDateAndTime(existingBaseline.standardCheckOutIso);
    const changed =
      nextInDate !== baseIn.date ||
      nextInTime !== baseIn.time ||
      nextOutDate !== baseOut.date ||
      nextOutTime !== baseOut.time ||
      nextSkillId !== (existingBaseline.assignedSkillTagId ?? "") ||
      nextAcc !== (existingBaseline.crossMidnightAccounting ?? null);
    onDirtyChange?.(changed);
  };

  const handleCancel = () => {
    onDirtyChange?.(false);
    setError(null);
    setPendingOverlapConfirm(null);
    onClose();
  };

  const executeStep1Submit = (payload: {
    standardCheckInIso: string;
    standardCheckOutIso: string;
    assignedSkillTagId: string;
    crossMidnightAccounting: AdhocCrossMidnightAccounting | null;
  }) => {
    const res = onSubmit(payload);
    if (!res.ok) {
      setPendingOverlapConfirm(null);
      setError(res.message || "Không thể thiết lập Giờ làm việc chuẩn ở Bước 1.");
      return;
    }
    setPendingOverlapConfirm(null);
    onDirtyChange?.(false);
    setError(null);
  };

  const handleConfirm = () => {
    const check = validateAdhocStandardSetup({
      standardCheckInIso: composedInIso,
      standardCheckOutIso: composedOutIso,
      assignedSkillTagId: skillId,
      availableSkills: DEMO_ADHOC_SKILLS,
      crossMidnightAccounting: crossesMidnight ? crossAccounting : null,
      workDateIso: ticket.attendance.workDateIso,
      rawActualInIso: resolvedRawInIso,
      rawActualOutIso: resolvedRawOutIso,
    });
    if (check.ok === false) {
      setPendingOverlapConfirm(null);
      setError(check.message);
      return;
    }

    const validatedPayload = {
      standardCheckInIso: check.standardCheckInIso,
      standardCheckOutIso: check.standardCheckOutIso,
      assignedSkillTagId: check.assignedSkillTagId,
      crossMidnightAccounting: check.crossMidnightAccounting,
    };

    // BD-SC15-01 (Option B): Non-blocking Standard Time Overlap Warning (initial setup & recompute)
    const overlapWarning = evaluateAdhocStandardOverlapWarning({
      ticket,
      standardCheckInIso: check.standardCheckInIso,
      standardCheckOutIso: check.standardCheckOutIso,
    });
    if (overlapWarning.shouldWarn) {
      setError(null);
      setPendingOverlapConfirm({
        warning: overlapWarning,
        payload: validatedPayload,
      });
      return;
    }

    executeStep1Submit(validatedPayload);
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-900/60 backdrop-blur-[2px]">
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 320 }}
            className="w-full max-w-md bg-white rounded-t-3xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 font-display">
                  {existingBaseline
                    ? "Cập nhật Giờ chuẩn & Hậu kiểm lại"
                    : "Bước 1 · Thiết lập Giờ làm việc chuẩn"}
                </h3>
                <p className="text-xs text-slate-500 font-mono">{ticket.ticketCode}</p>
              </div>
              <button
                type="button"
                onClick={handleCancel}
                aria-label="Đóng"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3.5 text-xs">
              {existingBaseline && (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-amber-950 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>Lưu ý khi cập nhật lại Giờ làm việc chuẩn</span>
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    Thay đổi Giờ chuẩn sẽ chạy lại đối chiếu hậu kiểm, lưu trữ lịch sử thiết lập cũ
                    và đặt lại các quyết định hạng mục trước đó; các Giải trình / Bằng chứng gốc của
                    nhân viên (nếu có) vẫn được bảo toàn.
                  </p>
                </div>
              )}

              {historicalDateResetNotice && (
                <div className="rounded-2xl bg-red-50 border border-red-200 p-3 text-red-900 text-[11px] font-medium leading-relaxed">
                  {historicalDateResetNotice}
                </div>
              )}

              {/* Read-only Attendance Work Date & Raw Actual Context (Reference only, clock times NEVER auto-filled) */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200/80">
                  <span className="text-[11px] font-bold text-slate-700">
                    Ngày làm việc của ca (Chỉ đọc)
                  </span>
                  <span className="font-mono font-bold text-slate-900 text-xs">
                    {occurrenceWindow.ok ? occurrenceWindow.workDateVn : ticket.attendance.workDate}
                  </span>
                </div>
                <p className="text-[11px] font-bold text-slate-700">
                  Dữ liệu chấm công thực tế (Chỉ đọc để đối chiếu)
                </p>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="text-slate-500 block">Check-in thực tế</span>
                    <span className="font-mono font-bold text-slate-900">
                      {ticket.rawAttendanceFacts.rawInStatus === "RECORDED" &&
                      ticket.rawAttendanceFacts.rawActualInTime
                        ? ticket.rawAttendanceFacts.rawActualInTime
                        : "Chưa ghi nhận"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Check-out thực tế</span>
                    <span className="font-mono font-bold text-slate-900">
                      {ticket.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
                      ticket.rawAttendanceFacts.rawActualOutTime
                        ? ticket.rawAttendanceFacts.rawActualOutTime
                        : "Chưa ghi nhận"}
                    </span>
                  </div>
                </div>
                {(ticket.rawAttendanceFacts.systemClosedAt ||
                  ticket.adhoc?.referenceStandardShift ||
                  ticket.rawAttendanceFacts.rawOutStatus === "MISSING") && (
                  <div className="pt-2 border-t border-slate-200/80 space-y-1 text-[11px] text-slate-700">
                    {ticket.rawAttendanceFacts.systemClosedAt && (
                      <p>
                        Mốc hệ thống tự đóng (chỉ đọc):{" "}
                        <strong className="font-mono text-amber-900">
                          {ticket.rawAttendanceFacts.systemClosedAt}
                        </strong>
                      </p>
                    )}
                    {ticket.adhoc?.referenceStandardShift && (
                      <p>
                        Ca tiêu chuẩn liền kề (chỉ đọc):{" "}
                        <strong>{ticket.adhoc.referenceStandardShift.shiftName}</strong> (
                        <span className="font-mono">
                          {ticket.adhoc.referenceStandardShift.scheduledStart}–
                          {ticket.adhoc.referenceStandardShift.scheduledEnd}
                        </span>
                        )
                      </p>
                    )}
                    {(ticket.rawAttendanceFacts.rawOutStatus === "MISSING" ||
                      ticket.adhoc?.embeddedMissingOut) && (
                      <p className="text-[#446E8A] font-medium">
                        Giờ chấm ra còn thiếu sẽ được xử lý tại Bước 2.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Standard In Date (Occurrence-constrained) + Time (Explicit mandatory HH:mm) */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-900">
                  Giờ bắt đầu ca chuẩn (Standard In) <span className="text-red-600">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="adhoc-std-in-date"
                      className="block text-[11px] text-slate-500 mb-1"
                    >
                      Ngày vào chuẩn
                    </label>
                    {occurrenceWindow.ok ? (
                      <select
                        id="adhoc-std-in-date"
                        value={stdInDate}
                        onChange={(e) => {
                          const v = e.target.value;
                          const nextOut =
                            v === occurrenceWindow.nextWorkDateIso
                              ? occurrenceWindow.nextWorkDateIso
                              : stdOutDate;
                          setStdInDate(v);
                          if (nextOut !== stdOutDate) {
                            setStdOutDate(nextOut);
                          }
                          setError(null);
                          markDirty(v, stdInTime, nextOut, stdOutTime, skillId, crossAccounting);
                        }}
                        className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-purple-600 outline-none text-[11px] font-mono text-slate-900"
                      >
                        <option value={occurrenceWindow.workDateIso}>
                          {occurrenceWindow.workDateVn} (Ngày ca)
                        </option>
                        {occurrenceWindow.allowPostMidnightStart && (
                          <option value={occurrenceWindow.nextWorkDateIso}>
                            {occurrenceWindow.nextWorkDateVn} (Sau 00:00)
                          </option>
                        )}
                      </select>
                    ) : (
                      <input
                        id="adhoc-std-in-date"
                        type="date"
                        value={stdInDate}
                        onChange={(e) => {
                          const v = e.target.value;
                          setStdInDate(v);
                          setError(null);
                          markDirty(v, stdInTime, stdOutDate, stdOutTime, skillId, crossAccounting);
                        }}
                        className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-purple-600 outline-none text-xs font-mono text-slate-900"
                      />
                    )}
                  </div>
                  <div>
                    <label
                      htmlFor="adhoc-std-in-time"
                      className="block text-[11px] text-slate-500 mb-1"
                    >
                      Giờ vào chuẩn (HH:mm)
                    </label>
                    <input
                      id="adhoc-std-in-time"
                      type="time"
                      required
                      value={stdInTime}
                      onChange={(e) => {
                        const v = e.target.value;
                        setStdInTime(v);
                        setError(null);
                        markDirty(stdInDate, v, stdOutDate, stdOutTime, skillId, crossAccounting);
                      }}
                      className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-purple-600 outline-none text-xs font-mono text-slate-900"
                    />
                  </div>
                </div>
              </div>

              {/* Standard Out Date (Occurrence-constrained: same-day or +1 cross-midnight) + Time (Explicit mandatory HH:mm) */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-900">
                  Giờ kết thúc ca chuẩn (Standard Out) <span className="text-red-600">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="adhoc-std-out-date"
                      className="block text-[11px] text-slate-500 mb-1"
                    >
                      Ngày ra chuẩn
                    </label>
                    {occurrenceWindow.ok ? (
                      <select
                        id="adhoc-std-out-date"
                        value={stdOutDate}
                        onChange={(e) => {
                          const v = e.target.value;
                          setStdOutDate(v);
                          setError(null);
                          markDirty(stdInDate, stdInTime, v, stdOutTime, skillId, crossAccounting);
                        }}
                        className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-purple-600 outline-none text-[11px] font-mono text-slate-900"
                      >
                        {stdInDate !== occurrenceWindow.nextWorkDateIso && (
                          <option value={occurrenceWindow.workDateIso}>
                            {occurrenceWindow.workDateVn} (Trong ngày)
                          </option>
                        )}
                        <option value={occurrenceWindow.nextWorkDateIso}>
                          {occurrenceWindow.nextWorkDateVn} (Qua đêm +1)
                        </option>
                      </select>
                    ) : (
                      <input
                        id="adhoc-std-out-date"
                        type="date"
                        value={stdOutDate}
                        onChange={(e) => {
                          const v = e.target.value;
                          setStdOutDate(v);
                          setError(null);
                          markDirty(stdInDate, stdInTime, v, stdOutTime, skillId, crossAccounting);
                        }}
                        className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-purple-600 outline-none text-xs font-mono text-slate-900"
                      />
                    )}
                  </div>
                  <div>
                    <label
                      htmlFor="adhoc-std-out-time"
                      className="block text-[11px] text-slate-500 mb-1"
                    >
                      Giờ ra chuẩn (HH:mm)
                    </label>
                    <input
                      id="adhoc-std-out-time"
                      type="time"
                      required
                      value={stdOutTime}
                      onChange={(e) => {
                        const v = e.target.value;
                        setStdOutTime(v);
                        setError(null);
                        markDirty(stdInDate, stdInTime, stdOutDate, v, skillId, crossAccounting);
                      }}
                      className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-purple-600 outline-none text-xs font-mono text-slate-900"
                    />
                  </div>
                </div>
                {occurrenceWindow.ok && (
                  <p className="text-[10px] text-slate-500 leading-snug">
                    Ngày chọn được giới hạn theo ngày làm việc của ca ({occurrenceWindow.workDateVn}
                    {" "}hoặc qua nửa đêm sang {occurrenceWindow.nextWorkDateVn}). Giờ vào/ra chuẩn
                    bắt buộc nhập thủ công.
                  </p>
                )}
              </div>

              {/* Assigned Skill Tag (Active Skills only) */}
              <div className="space-y-1.5">
                <label htmlFor="adhoc-skill-select" className="block text-xs font-bold text-slate-900">
                  Kỹ năng được gán (Assigned Skill Tag) <span className="text-red-600">*</span>
                </label>
                <select
                  id="adhoc-skill-select"
                  value={skillId}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSkillId(v);
                    setError(null);
                    markDirty(stdInDate, stdInTime, stdOutDate, stdOutTime, v, crossAccounting);
                  }}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-purple-600 outline-none text-xs text-slate-900"
                >
                  <option value="">-- Chọn kỹ năng thực hiện ca đột xuất --</option>
                  {activeSkills.map((sk) => (
                    <option key={sk.skillId} value={sk.skillId}>
                      {sk.skillLabel}
                    </option>
                  ))}
                </select>
              </div>

              {/* Mandatory 3-way Cross-Midnight Day Accounting (FRS v1.4.4.1 §4.6 / §7.5) */}
              {crossesMidnight && (
                <div className="rounded-2xl bg-purple-50/70 border border-purple-200 p-3 space-y-2">
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold text-purple-950">
                      Hạch toán công ca qua nửa đêm (00:00) <span className="text-red-600">*</span>
                    </p>
                    <p className="text-[10px] text-purple-800 leading-snug">
                      Ca làm việc vượt qua mốc 00:00. Vui lòng chọn rõ một trong 3 phương thức hạch
                      toán ngày công (không tự động chọn ngầm).
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    {(
                      [
                        "ALLOCATE_TO_START_DATE",
                        "ALLOCATE_TO_NEXT_DATE",
                        "SPLIT_BY_CALENDAR_DATE",
                      ] as AdhocCrossMidnightAccounting[]
                    ).map((opt) => {
                      const active = crossAccounting === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            setCrossAccounting(opt);
                            setError(null);
                            markDirty(
                              stdInDate,
                              stdInTime,
                              stdOutDate,
                              stdOutTime,
                              skillId,
                              opt
                            );
                          }}
                          className={cn(
                            "w-full text-left px-3 py-2.5 rounded-xl border text-[11px] font-semibold transition-colors",
                            active
                              ? "border-purple-700 bg-white text-purple-950 ring-1 ring-purple-700/30"
                              : "border-purple-200/80 bg-white/70 text-slate-700 hover:bg-white"
                          )}
                        >
                          {formatCrossMidnightAccountingLabel(opt)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Read-Only Active Policy Provenance (NEVER editable threshold inputs here!) */}
              <div
                className={cn(
                  "rounded-2xl border p-3 text-[11px] space-y-1",
                  policyConfig.presetId === "UNVERIFIED_UNAVAILABLE"
                    ? "bg-red-50 border-red-200 text-red-900"
                    : "bg-slate-50 border-slate-200 text-slate-700"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">Chính sách ngưỡng áp dụng (Chỉ đọc)</span>
                  <span className="text-[10px] font-semibold">Đang áp dụng</span>
                </div>
                <p className="font-semibold">{policyConfig.label}</p>
                <p className="text-[10px] leading-snug opacity-90">{policyConfig.note}</p>
              </div>

              {/* BD-SC15-01 (Option B): Live Non-Blocking Standard Time Overlap Warning */}
              {liveOverlapWarning?.shouldWarn && !pendingOverlapConfirm && (
                <div
                  role="status"
                  className="rounded-2xl bg-amber-50 border border-amber-300 p-3 text-[11px] text-amber-950 space-y-1"
                >
                  <div className="flex items-center gap-1.5 font-bold text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>{liveOverlapWarning.title}</span>
                  </div>
                  <p className="leading-relaxed">{liveOverlapWarning.message}</p>
                </div>
              )}

              {/* BD-SC15-01 (Option B): Explicit Non-Blocking Confirmation before continuing */}
              {pendingOverlapConfirm && (
                <div
                  role="status"
                  className="rounded-2xl bg-amber-50 border-2 border-amber-400 p-3.5 text-[11px] text-amber-950 space-y-2.5 shadow-xs"
                >
                  <div className="flex items-center gap-1.5 font-bold text-amber-900 text-xs">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>{pendingOverlapConfirm.warning.title}</span>
                  </div>
                  <p className="leading-relaxed">{pendingOverlapConfirm.warning.message}</p>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setPendingOverlapConfirm(null)}
                      className="min-h-[42px] px-3 py-2 rounded-xl border border-amber-300 bg-white hover:bg-amber-100/50 text-amber-950 text-xs font-bold transition-colors"
                    >
                      Chỉnh sửa
                    </button>
                    <button
                      type="button"
                      onClick={() => executeStep1Submit(pendingOverlapConfirm.payload)}
                      className="min-h-[42px] px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors"
                    >
                      Tiếp tục hậu kiểm
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-[11px] font-semibold text-red-700 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-200 grid grid-cols-2 gap-2.5 bg-white">
              <button
                type="button"
                onClick={handleCancel}
                className="min-h-[44px] rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className="min-h-[44px] rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold px-2 flex items-center justify-center gap-1"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Xác nhận &amp; Hậu kiểm</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ============================================================================
 * SCREEN M20 — BD-SC15-03 APPROVED OUT RECONCILIATION DIALOG (STEP 2)
 * Human BA Accepted Option C: WARNING + MANDATORY RECONCILIATION REASON
 * Strictly triggered when SC-15 proposed Approved Out exceeds System Closure
 * or overlaps the adjacent Standard Shift schedule.
 * ============================================================================ */
interface AdhocApprovedOutReconciliationModalProps {
  open: boolean;
  item: ManagerTicketItem | null;
  proposedApprovedOutIso: string | null;
  proposedApprovedOutDisplay: string | null;
  evaluation: AdhocApprovedOutReconciliationEvaluation | null;
  onClose: () => void;
  onPreviewAttachment: (att: EvidenceAttachment) => void;
  onConfirm: (reconciliation: AdhocApprovedOutReconciliationInput) => {
    ok: boolean;
    message?: string;
  };
}

export function AdhocApprovedOutReconciliationModal({
  open,
  item,
  proposedApprovedOutIso,
  proposedApprovedOutDisplay,
  evaluation,
  onClose,
  onPreviewAttachment,
  onConfirm,
}: AdhocApprovedOutReconciliationModalProps) {
  const [reason, setReason] = useState("");
  const [evidenceConfirmed, setEvidenceConfirmed] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Never prefill reconciliation reason or pre-check attestation checkbox across opens/time edits
  useEffect(() => {
    if (open) {
      setReason("");
      setEvidenceConfirmed(false);
      setSubmitError(null);
    }
  }, [open, proposedApprovedOutIso, item?.itemId]);

  const attachments = item?.submittedSnapshot?.attachments ?? [];
  const trimmedReason = reason.trim();
  const canSubmit = Boolean(
    open &&
      item &&
      proposedApprovedOutIso &&
      evaluation?.reconciliationRequired &&
      trimmedReason.length > 0 &&
      evidenceConfirmed
  );

  const handleConfirm = () => {
    if (!proposedApprovedOutIso || !evaluation) return;
    if (!trimmedReason) {
      setSubmitError("Bắt buộc nhập lý do hợp thức hóa giờ ra này trước khi tiếp tục.");
      return;
    }
    if (!evidenceConfirmed) {
      setSubmitError("Vui lòng xác nhận đã đối chiếu bằng chứng trước khi tiếp tục.");
      return;
    }
    const res = onConfirm({
      reconciliationReason: trimmedReason,
      evidenceReviewedConfirmed: true,
      reviewedApprovedOutIso: proposedApprovedOutIso,
      reviewedSystemClosedAt: evaluation.systemClosedAtDisplay,
      reviewedShiftBCode: evaluation.referenceShiftCode,
    });
    if (!res.ok) {
      setSubmitError(
        res.message || "Không thể ghi nhận đối soát giờ chấm ra. Vui lòng kiểm tra lại."
      );
    }
  };

  return (
    <AnimatePresence>
      {open && item && evaluation && proposedApprovedOutIso && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 backdrop-blur-[2px] p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Đối soát giờ chấm ra"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: 60, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 60, opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[430px] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
          >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-amber-200 bg-amber-50/90 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-amber-950 truncate">
                    ĐỐI SOÁT GIỜ CHẤM RA
                  </h3>
                  <p className="text-[11px] text-amber-800 truncate">
                    Xác nhận trước khi lưu tạm ở Bước 2
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Đóng hộp thoại đối soát giờ chấm ra"
                onClick={onClose}
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-amber-100 text-amber-900 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 overflow-y-auto space-y-3 text-xs">
              <p className="text-slate-700 leading-relaxed">
                Giờ chấm ra bạn đề xuất đang{" "}
                {evaluation.exceedsSystemClosedAt && evaluation.overlapsStandardShiftSchedule
                  ? "vượt mốc hệ thống tự đóng ca và giao với khung giờ ca tiêu chuẩn liền kề"
                  : evaluation.exceedsSystemClosedAt
                  ? "vượt mốc hệ thống tự đóng ca"
                  : "giao với khung giờ ca tiêu chuẩn liền kề"}
                . Vui lòng đối chiếu bằng chứng hạng mục và ghi rõ lý do trước khi tiếp tục.
              </p>

              {/* Authoritative Context Comparison */}
              <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-3 space-y-1.5 text-[11px]">
                {evaluation.systemClosedAtDisplay && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Mốc hệ thống tự đóng ca</span>
                    <span className="font-mono font-bold text-amber-900">
                      {evaluation.systemClosedAtDisplay}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-slate-600">Giờ ra được đề xuất</span>
                  <span className="font-mono font-bold text-slate-900">
                    {proposedApprovedOutDisplay || proposedApprovedOutIso}
                  </span>
                </div>
                {evaluation.referenceShiftName && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">Ca tiêu chuẩn liên quan</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {evaluation.referenceShiftName}
                      {evaluation.referenceShiftWindowDisplay
                        ? ` (${evaluation.referenceShiftWindowDisplay})`
                        : ""}
                    </span>
                  </div>
                )}

                {/* Applicable Overrun / Schedule Overlap Metrics ONLY */}
                {(evaluation.exceedsSystemClosedAt || evaluation.overlapsStandardShiftSchedule) && (
                  <div className="pt-1.5 border-t border-amber-200/80 space-y-1">
                    {evaluation.exceedsSystemClosedAt &&
                      evaluation.closureOverrunMinutes !== null && (
                        <div className="flex justify-between gap-2">
                          <span className="text-amber-900 font-semibold">Vượt mốc tự đóng ca</span>
                          <span className="font-mono font-bold text-amber-950">
                            {formatDurationWithTotalMinutes(evaluation.closureOverrunMinutes)}
                          </span>
                        </div>
                      )}
                    {evaluation.overlapsStandardShiftSchedule &&
                      evaluation.scheduleOverlapMinutes !== null && (
                        <div className="flex justify-between gap-2">
                          <span className="text-amber-900 font-semibold">
                            Giao với lịch ca tiêu chuẩn
                          </span>
                          <span className="font-mono font-bold text-amber-950">
                            {formatDurationWithTotalMinutes(evaluation.scheduleOverlapMinutes)}
                          </span>
                        </div>
                      )}
                    {evaluation.overlapsStandardShiftSchedule && (
                      <p className="text-[10px] text-amber-900/90 leading-snug">
                        Lưu ý: Đây là thời gian giao với khung giờ lịch ca tiêu chuẩn, chưa khẳng
                        định việc tính công trùng; hệ thống tính công sẽ đối soát kết quả cuối cùng.
                      </p>
                    )}
                  </div>
                )}

                {evaluation.contextAvailability.disclosureMessage && (
                  <p className="text-[10px] text-amber-900 bg-white/80 border border-amber-200 rounded-lg px-2 py-1">
                    {evaluation.contextAvailability.disclosureMessage}
                  </p>
                )}
              </div>

              {/* Item-Level Evidence Review Section */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 space-y-2 text-[11px]">
                <p className="font-bold text-slate-800">Bằng chứng cần đối soát</p>
                {item.reason && (
                  <p className="text-slate-700 leading-snug">
                    <strong>Giải trình hạng mục:</strong> {item.reason}
                  </p>
                )}
                {attachments.length > 0 ? (
                  <div className="space-y-1.5">
                    {attachments.map((att) => (
                      <button
                        key={att.localId}
                        type="button"
                        onClick={() => onPreviewAttachment(att)}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-[#558BAD] flex items-center justify-between gap-2 text-left"
                      >
                        <span className="flex items-center gap-1.5 min-w-0 font-medium text-slate-800 truncate">
                          <Paperclip className="w-3.5 h-3.5 text-[#558BAD] shrink-0" />
                          <span className="truncate">{att.fileName}</span>
                        </span>
                        <span className="text-[#558BAD] font-bold shrink-0">Xem</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-amber-800 font-medium">
                    Không tìm thấy tệp bằng chứng cấp hạng mục.
                  </p>
                )}
              </div>

              {/* Mandatory Reconciliation Reason (Separate from optional item note, never prefilled) */}
              <div className="space-y-1.5">
                <label
                  htmlFor="adhoc-approved-out-reconciliation-reason"
                  className="block font-bold text-slate-800"
                >
                  Lý do hợp thức hóa giờ ra này <span className="text-red-600">*</span>
                </label>
                <textarea
                  id="adhoc-approved-out-reconciliation-reason"
                  rows={3}
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    if (submitError) setSubmitError(null);
                  }}
                  placeholder="Nhập lý do đối soát cụ thể (ví dụ: Đã đối chiếu biên bản bàn giao kho đến 14:05 có xác nhận quản lý ca...)"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#558BAD]"
                />
              </div>

              {/* Explicit Attestation Checkbox (Unchecked by default) */}
              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={evidenceConfirmed}
                  onChange={(e) => {
                    setEvidenceConfirmed(e.target.checked);
                    if (submitError) setSubmitError(null);
                  }}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#558BAD] focus:ring-[#558BAD] shrink-0"
                />
                <span className="text-[11px] font-medium text-slate-800 leading-snug">
                  Tôi đã đối chiếu bằng chứng và xác nhận giờ ra đề xuất là phù hợp.
                </span>
              </label>

              <p className="text-[11px] text-[#446E8A] bg-[#F0F6FA] border border-[#558BAD]/25 rounded-xl px-3 py-2 leading-snug">
                Lưu ý: Thao tác này chỉ lưu tạm kết quả xét duyệt hạng mục ở Bước 2. Phiếu cha vẫn
                giữ trạng thái <strong>Chờ duyệt</strong> cho đến khi bạn xác nhận{" "}
                <strong>Duyệt chốt công (B2)</strong>.
              </p>

              {submitError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-[11px] font-semibold text-red-700 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="p-4 border-t border-slate-200 grid grid-cols-2 gap-2.5 bg-white">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50"
              >
                Chỉnh sửa
              </button>
              <button
                type="button"
                disabled={!canSubmit}
                onClick={handleConfirm}
                className="min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-45 text-white text-xs font-bold px-2 flex items-center justify-center gap-1 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Tiếp tục hợp thức hóa</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
