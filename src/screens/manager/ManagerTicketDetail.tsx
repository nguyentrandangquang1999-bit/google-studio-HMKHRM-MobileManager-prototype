import React, { useState, useEffect, useRef } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import type { QaLauncherRouteOriginState } from "@/config/managerQaLauncherMeta";
import {
  ArrowLeft,
  Lock,
  AlertTriangle,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Paperclip,
  Eye,
  Clock,
  Building2,
  RotateCcw,
  History,
  Info,
  Wrench,
  Route as RouteIcon,
  ChevronDown,
  ChevronUp,
  ExternalLink,
} from "lucide-react";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import { QcOperationalContextStrip } from "@/components/manager/MultiDomainSharedComponents";
import EvidencePreviewModal from "@/components/manager/EvidencePreviewModal";
import {
  ApproveConfirmSheet,
  ControlledCorrectionSheet,
  RejectFullImpactPreviewModal,
  RejectSelectionSheet,
  AdhocStep1SetupSheet,
  AdhocApprovedOutReconciliationModal,
  type ControlledCorrectionPayload,
} from "@/components/manager/ApprovalModals";
import {
  EXCEPTION_CATEGORY_OPTIONS,
  TRAVEL_INCIDENT_CATEGORY_OPTIONS,
} from "@/types/attendanceEvidence";
import {
  REQUEST_GROUP_META,
  TICKET_STATUS_META,
  type AdhocApprovedOutReconciliationInput,
  type AdhocCrossMidnightAccounting,
  type AdhocItemDecisionType,
  type DecisionImpactPreview,
  type EvidenceAttachment,
  type ManagerDecisionCode,
  type ManagerTicketItem,
  type ManagerTicketStatus,
} from "@/types/managerTicketApproval";
import {
  addCalendarDaysIso,
  ADHOC_INVALID_CANDIDATE_RANGE_MESSAGE,
  computeRawActualElapsed,
  evaluateAdhocApprovedOutReconciliation,
  evaluateAdhocFinalizationReadiness,
  evaluateDeviationThresholdStatus,
  formatAdhocTerminalSummary,
  formatAssignmentStatusLabel,
  formatAttachmentCategoryLabel,
  formatAttendanceActionLabel,
  formatAuditEventHeadline,
  formatAuditReasonForDisplay,
  formatCompactItemScopeTitle,
  formatCrossMidnightAccountingLabel,
  formatDecisionLabelForDisplay,
  formatDecisionSuccessReadback,
  formatDurationWithTotalMinutes,
  formatEmbeddedMissingOutState,
  formatHoursMinutesVietnamese,
  formatItemSubmissionModeLabel,
  formatPayableDisplayLabel,
  formatPolicyNoteForBusinessDisplay,
  formatReasonOnlyHelperNotice,
  formatSecurityPayableDisplayLabel,
  formatSecurityViolationTypeLabel,
  formatSubmissionModeLabel,
  formatTerminalDecisionSummaryLine,
  formatTicketItemSummary,
  formatTicketItemTitle,
  formatTicketStatusLabel,
  formatTravelBusinessSystemSummary,
  formatTravelCrossBranchDisplay,
  formatUploadStateLabel,
  formatViolationPrimaryLabel,
  hasCompleteRawActualDirections,
  isAdhocTicketClassification,
  isAutoCancelledMissingCheckIn,
  resolveAdhocItemEvidenceAdjustment,
  resolveAdhocItemEvidenceGate,
  resolveAdhocNonMatchingSubmittedEvidence,
  resolveAdhocPendingStatusReadback,
  resolveEvidenceGateStatus,
  resolveSecurityNextActionGuidance,
  resolveTicketOtMetrics,
  validateMissingBothApprovedTimes,
  validateMissingPunchApprovedTime,
  validateSecurityApprovedTime,
  type AdhocApprovedOutReconciliationEvaluation,
} from "@/lib/managerPresentationLabels";
import { cn } from "@/lib/utils";

/**
 * Full-Screen Dynamic Ticket Detail covering:
 * - SCREEN M03 (Common Information A-H)
 * - SCREEN M04 (Late In / Early Out / Combined)
 * - SCREEN M05 (Late Out / OT — All-or-None)
 * - SCREEN M06 (Missing In + No-show context)
 * - SCREEN M07 (Missing Out + Canonical "Thiếu chấm ra - Hệ thống tự đóng")
 * - SCREEN M08 (Missing Both + Evidence eligibility gate)
 * - SCREEN M09 (Security GPS / Wi-Fi / Device)
 * - SCREEN M10 (Ad-hoc + Setup & Post-Audit + Standard Overlap embedded Missing Out)
 * - SCREEN M11 (Travel FRS-Derived Independent Claim-or-Zero Component Approval)
 * - SCREEN M16 (Approval Result / Readback)
 * - SCREEN M17 (Terminal Read-Only)
 * - SCREEN M18 (Controlled Correction)
 */
export default function ManagerTicketDetail() {
  const { ticketId } = useParams<{ ticketId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const qaOrigin = (location.state as QaLauncherRouteOriginState | null) ?? null;
  const isFromQaLauncher = Boolean(qaOrigin?.fromQaLauncher);

  const handleBackNavigation = () => {
    if (qaOrigin?.returnToTicketId) {
      navigate(`/manager/approvals/tickets/${qaOrigin.returnToTicketId}`, {
        state: qaOrigin.parentOriginState ?? undefined,
      });
      return;
    }
    if (isFromQaLauncher) {
      navigate("/manager");
      return;
    }
    navigate("/manager/approvals/tickets");
  };
  const {
    getTicketDetail,
    previewDecision,
    commitDecision,
    activePersona,
    adhocPolicyConfig,
    submitAdhocStep1Setup,
    setAdhocItemDecision,
  } = useManagerApproval();

  const detailRes = getTicketDetail(ticketId || "");

  // Interactive decision selections (OT All-or-None, Travel Claim-or-Zero, Missing In/Out Regularization)
  const [otChoice, setOtChoice] = useState<boolean | null>(null);
  const [approvedInDate, setApprovedInDate] = useState<string>("");
  const [approvedInTime, setApprovedInTime] = useState<string>("");
  const [approvedOutDate, setApprovedOutDate] = useState<string>("");
  const [approvedOutTime, setApprovedOutTime] = useState<string>("");
  const [missingPunchFieldError, setMissingPunchFieldError] = useState<string | null>(null);
  const [missingBothInvalidTarget, setMissingBothInvalidTarget] = useState<
    "IN" | "OUT" | "BOTH" | null
  >(null);
  const missingDateInputRef = useRef<HTMLInputElement | null>(null);
  const missingTimeInputRef = useRef<HTMLInputElement | null>(null);
  const missingBothInDateRef = useRef<HTMLInputElement | null>(null);
  const missingBothInTimeRef = useRef<HTMLInputElement | null>(null);
  const missingBothOutDateRef = useRef<HTMLInputElement | null>(null);
  const missingBothOutTimeRef = useRef<HTMLInputElement | null>(null);
  const [travelNormalChoice, setTravelNormalChoice] = useState<
    "APPROVED_CLAIMED" | "REJECTED_ZERO" | null
  >(null);
  const [travelIncidentChoice, setTravelIncidentChoice] = useState<
    "APPROVED_CLAIMED" | "REJECTED_ZERO" | null
  >(null);

  // Ad-hoc Step 1 & Step 2 states (SC-14)
  const [showAdhocStep1Modal, setShowAdhocStep1Modal] = useState(false);
  const [hasDirtyAdhocStep1Draft, setHasDirtyAdhocStep1Draft] = useState(false);
  const [adhocItemNotes, setAdhocItemNotes] = useState<Record<string, string>>({});
  const [adhocMissingOutDates, setAdhocMissingOutDates] = useState<Record<string, string>>({});
  const [adhocMissingOutTimes, setAdhocMissingOutTimes] = useState<Record<string, string>>({});
  const [adhocItemErrors, setAdhocItemErrors] = useState<Record<string, string | null>>({});
  const [showInvalidatedEvals, setShowInvalidatedEvals] = useState(false);
  const [pendingReconciliationModal, setPendingReconciliationModal] = useState<{
    item: ManagerTicketItem;
    proposedApprovedOutIso: string;
    proposedApprovedOutDisplay: string;
    evaluation: AdhocApprovedOutReconciliationEvaluation;
  } | null>(null);

  // Modals & feedback states
  const [previewAttachment, setPreviewAttachment] = useState<EvidenceAttachment | null>(null);
  const [approvePreview, setApprovePreview] = useState<DecisionImpactPreview | null>(null);
  const [isSetupPostAuditMode, setIsSetupPostAuditMode] = useState(false);
  const [showRejectSheet, setShowRejectSheet] = useState(false);
  const [rejectFullPreview, setRejectFullPreview] = useState<DecisionImpactPreview | null>(null);
  const [showCorrectionSheet, setShowCorrectionSheet] = useState(false);
  const [pendingControlledCorrection, setPendingControlledCorrection] = useState<{
    reason: string;
    payload?: ControlledCorrectionPayload;
  } | null>(null);
  const [showTechnicalQa, setShowTechnicalQa] = useState(false);
  const [previewConcurrencySnapshot, setPreviewConcurrencySnapshot] = useState<{
    expectedVersion: number;
    expectedEvaluationId?: string;
    expectedEvaluationVersion?: number;
    expectedDependencyFingerprint?: string;
    travelNormalDecision?: "APPROVED_CLAIMED" | "REJECTED_ZERO";
    travelIncidentDecision?: "APPROVED_CLAIMED" | "REJECTED_ZERO" | "NOT_APPLICABLE";
    previewDecisionSignature?: string;
  } | null>(null);

  const [inlineValidationError, setInlineValidationError] = useState<string | null>(null);
  const [resultFeedback, setResultFeedback] = useState<{
    type: "SUCCESS" | "CONFLICT" | "ERROR";
    outcome?: ManagerTicketStatus;
    title: string;
    message: string;
  } | null>(null);

  // Reset local choice state when switching tickets (NEVER auto-fill Approved In/Out from schedule, camera, or clock)
  useEffect(() => {
    setOtChoice(null);
    setApprovedInDate("");
    setApprovedInTime("");
    setApprovedOutDate("");
    setApprovedOutTime("");
    setMissingPunchFieldError(null);
    setMissingBothInvalidTarget(null);
    setTravelNormalChoice(null);
    setTravelIncidentChoice(null);
    setShowAdhocStep1Modal(false);
    setPendingReconciliationModal(null);
    setHasDirtyAdhocStep1Draft(false);
    setAdhocItemNotes({});
    setAdhocMissingOutDates({});
    setAdhocMissingOutTimes({});
    setAdhocItemErrors({});
    setShowInvalidatedEvals(false);
    setApprovePreview(null);
    setRejectFullPreview(null);
    setPendingControlledCorrection(null);
    setPreviewConcurrencySnapshot(null);
    setInlineValidationError(null);
    setResultFeedback(null);
    setShowTechnicalQa(false);
  }, [ticketId]);

  // Handle 403 Out-of-Scope or 404 Not Found cleanly
  if (!detailRes.ok) {
    const isScopeDenied = detailRes.errorCode === "OUT_OF_DATA_SCOPE";
    return (
      <div className="flex flex-col min-h-full bg-slate-50">
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 py-3 flex items-center gap-2">
          <button
            type="button"
            onClick={handleBackNavigation}
            aria-label={
              isFromQaLauncher ? "Quay lại Công cụ kiểm thử" : "Quay lại danh sách Ticket"
            }
            className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="text-base font-bold text-slate-900 font-display">Chi tiết Ticket</h1>
        </header>

        <div className="p-4 flex-1 flex items-center justify-center">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4 w-full">
            <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-slate-900">
                {isScopeDenied
                  ? "Không có quyền xem Ticket này (403)"
                  : "Không tìm thấy Ticket (404)"}
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">{detailRes.message}</p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-left text-[11px] text-slate-600">
              <p>
                <strong>Vai trò đang chọn:</strong> {activePersona.displayName} (
                {activePersona.permission.roleLabel})
              </p>
              <p>
                <strong>Phạm vi:</strong> {activePersona.dataScope.scopeSummaryLabel}
              </p>
            </div>
            <button
              type="button"
              onClick={handleBackNavigation}
              className="w-full min-h-[44px] rounded-xl bg-[#558BAD] text-white text-sm font-bold"
            >
              {isFromQaLauncher ? "Quay lại Công cụ kiểm thử" : "Quay lại danh sách Ticket"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const { ticket, eligibility } = detailRes.data;
  const stMeta = TICKET_STATUS_META[ticket.status];
  const grpMeta = REQUEST_GROUP_META[ticket.requestGroup];
  const primaryViolationTitle = formatViolationPrimaryLabel(
    ticket.violationType,
    ticket.violationLabel
  );
  const exceptionCatLabel = EXCEPTION_CATEGORY_OPTIONS.find(
    (c) => c.value === ticket.exceptionClaim.exceptionCategory
  )?.label;
  const travelIncidentCatLabel = TRAVEL_INCIDENT_CATEGORY_OPTIONS.find(
    (c) => c.value === ticket.travel?.incidentCategory
  )?.label;

  const rawInRecorded =
    ticket.rawAttendanceFacts.rawInStatus === "RECORDED" &&
    Boolean(ticket.rawAttendanceFacts.rawActualInTime);
  const rawOutRecorded =
    ticket.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
    Boolean(ticket.rawAttendanceFacts.rawActualOutTime);
  const rawActualElapsed = computeRawActualElapsed({
    rawActualInTime: ticket.rawAttendanceFacts.rawActualInTime,
    rawActualOutTime: ticket.rawAttendanceFacts.rawActualOutTime,
    rawInStatus: ticket.rawAttendanceFacts.rawInStatus,
    rawOutStatus: ticket.rawAttendanceFacts.rawOutStatus,
    isTravelTicket: Boolean(ticket.travel),
  });
  const isAdhocTicket = isAdhocTicketClassification(ticket);
  const isSc21AutoCancelled = isAutoCancelledMissingCheckIn(ticket);
  const autoCancelCtx = isSc21AutoCancelled ? ticket.autoCancellationContext ?? null : null;
  const creationSnapshot = ticket.creationAttendanceSnapshot ?? null;
  const relatedLateInAccess = eligibility.relatedLateInTicketAccess ?? null;
  const adhocConfirmedBaseline =
    isAdhocTicket && ticket.adhoc?.standardBaseline?.standardTimeStatus === "CONFIRMED"
      ? ticket.adhoc.standardBaseline
      : null;
  const adhocPendingReadback =
    isAdhocTicket && ticket.status === "PENDING"
      ? resolveAdhocPendingStatusReadback(ticket)
      : null;
  const payableDisplayLabel = ticket.security
    ? formatSecurityPayableDisplayLabel(ticket)
    : adhocPendingReadback
    ? adhocPendingReadback.payableStatusLabel
    : formatPayableDisplayLabel(ticket.attendance.currentPayableLabel);

  const isMissingOutTicket =
    ticket.violationType === "MISSING_CHECK_OUT" ||
    ticket.violationType === "MISSING_CHECK_OUT_SYSTEM_CLOSED";

  const composedApprovedInIso =
    approvedInDate && approvedInTime
      ? `${approvedInDate}T${approvedInTime}:00+07:00`
      : undefined;

  const composedApprovedOutIso =
    approvedOutDate && approvedOutTime
      ? `${approvedOutDate}T${approvedOutTime}:00+07:00`
      : undefined;

  const focusMissingPunchInput = (dateVal: string, timeVal: string) => {
    const target = !dateVal
      ? missingDateInputRef.current
      : !timeVal
      ? missingTimeInputRef.current
      : missingTimeInputRef.current || missingDateInputRef.current;
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.focus({ preventScroll: true });
    }
  };

  const focusMissingBothInput = (target: "IN" | "OUT" | "BOTH") => {
    const focusIn =
      target === "IN" ||
      (target === "BOTH" && (!approvedInDate || !approvedInTime));
    const el = focusIn
      ? !approvedInDate
        ? missingBothInDateRef.current
        : missingBothInTimeRef.current || missingBothInDateRef.current
      : !approvedOutDate
      ? missingBothOutDateRef.current
      : missingBothOutTimeRef.current || missingBothOutDateRef.current;
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus({ preventScroll: true });
    }
  };

  const openApproveConfirmation = (setupPostAudit: boolean) => {
    setInlineValidationError(null);
    setMissingPunchFieldError(null);
    setMissingBothInvalidTarget(null);

    if (!setupPostAudit) {
      if (ticket.requestGroup === "ADHOC" && hasDirtyAdhocStep1Draft) {
        setInlineValidationError(
          "Bạn đang có thay đổi Giờ chuẩn chưa lưu (bản nháp). Hãy xác nhận Bước 1 hoặc Hủy bản nháp trước khi Duyệt chốt công."
        );
        return;
      }
      if (eligibility.requiresSecurityApprovedTime && ticket.security) {
        const isSecOut = ticket.security.attendanceAction === "CHECK_OUT";
        const secTimeCheck = validateSecurityApprovedTime({
          attendanceAction: ticket.security.attendanceAction,
          approvedDateTimeIso: isSecOut ? composedApprovedOutIso : composedApprovedInIso,
          workDateIso: ticket.attendance.workDateIso,
          counterpartRawIso: isSecOut
            ? ticket.attendance.rawActualInIso
            : ticket.attendance.rawActualOutIso,
          counterpartRawTime: isSecOut
            ? ticket.rawAttendanceFacts.rawActualInTime
            : ticket.rawAttendanceFacts.rawActualOutTime,
        });
        if (secTimeCheck.ok === false) {
          setMissingPunchFieldError(secTimeCheck.message);
          focusMissingPunchInput(
            isSecOut ? approvedOutDate : approvedInDate,
            isSecOut ? approvedOutTime : approvedInTime
          );
          return;
        }
      }
      if (eligibility.requiresMissingBothRegularization) {
        const bothCheck = validateMissingBothApprovedTimes({
          approvedInDateTimeIso: composedApprovedInIso,
          approvedOutDateTimeIso: composedApprovedOutIso,
          workDateIso: ticket.attendance.workDateIso,
        });
        if (bothCheck.ok === false) {
          setMissingPunchFieldError(bothCheck.message);
          setMissingBothInvalidTarget(bothCheck.invalidTarget);
          focusMissingBothInput(bothCheck.invalidTarget);
          return;
        }
      }
      if (eligibility.requiresMissingInRegularization) {
        const timeCheck = validateMissingPunchApprovedTime({
          direction: "MISSING_IN",
          approvedDateTimeIso: composedApprovedInIso,
          workDateIso: ticket.attendance.workDateIso,
          counterpartRawIso: ticket.attendance.rawActualOutIso,
          counterpartRawTime: ticket.rawAttendanceFacts.rawActualOutTime,
        });
        if (timeCheck.ok === false) {
          setMissingPunchFieldError(timeCheck.message);
          focusMissingPunchInput(approvedInDate, approvedInTime);
          return;
        }
      }
      if (eligibility.requiresMissingOutRegularization) {
        const timeCheck = validateMissingPunchApprovedTime({
          direction: "MISSING_OUT",
          approvedDateTimeIso: composedApprovedOutIso,
          workDateIso: ticket.attendance.workDateIso,
          counterpartRawIso: ticket.attendance.rawActualInIso,
          counterpartRawTime: ticket.rawAttendanceFacts.rawActualInTime,
        });
        if (timeCheck.ok === false) {
          setMissingPunchFieldError(timeCheck.message);
          focusMissingPunchInput(approvedOutDate, approvedOutTime);
          return;
        }
      }
      if (eligibility.requiresOtSelection && otChoice === null) {
        setInlineValidationError(
          "Vui lòng chọn Có tính OT hoặc Không tính OT (All-or-None) tại Bước 2 trước khi duyệt."
        );
        return;
      }
      if (eligibility.requiresTravelComponentSelection && ticket.travel) {
        if (!travelNormalChoice) {
          setInlineValidationError(
            "Vui lòng chọn quyết định cho thành phần Di chuyển thông thường tại Bước 2."
          );
          return;
        }
        if (ticket.travel.claimedIncidentExceptionMinutes > 0 && !travelIncidentChoice) {
          setInlineValidationError(
            "Vui lòng chọn quyết định độc lập cho thành phần Ngoại lệ sự cố di chuyển tại Bước 2."
          );
          return;
        }
      }
    }

    const prevRes = previewDecision({
      ticketId: ticket.id,
      decisionCode: setupPostAudit ? "SETUP_AND_POST_AUDIT" : "APPROVE",
      otApproved: otChoice ?? undefined,
      approvedInDateTimeIso:
        !setupPostAudit &&
        (ticket.violationType === "MISSING_CHECK_IN" ||
          ticket.violationType === "MISSING_BOTH" ||
          (ticket.security?.attendanceAction === "CHECK_IN" &&
            eligibility.requiresSecurityApprovedTime))
          ? composedApprovedInIso
          : undefined,
      approvedOutDateTimeIso:
        !setupPostAudit &&
        (isMissingOutTicket ||
          ticket.violationType === "MISSING_BOTH" ||
          (ticket.security?.attendanceAction === "CHECK_OUT" &&
            eligibility.requiresSecurityApprovedTime))
          ? composedApprovedOutIso
          : undefined,
      travelNormalDecision: travelNormalChoice ?? undefined,
      travelIncidentDecision:
        ticket.travel && ticket.travel.claimedIncidentExceptionMinutes > 0
          ? travelIncidentChoice ?? undefined
          : "NOT_APPLICABLE",
    });

    if (!prevRes.ok) {
      if (eligibility.requiresMissingBothRegularization) {
        setMissingPunchFieldError(prevRes.message);
        setMissingBothInvalidTarget("BOTH");
        focusMissingBothInput("BOTH");
      } else if (
        eligibility.requiresMissingInRegularization ||
        eligibility.requiresMissingOutRegularization ||
        eligibility.requiresSecurityApprovedTime
      ) {
        const isOutFocus =
          isMissingOutTicket || ticket.security?.attendanceAction === "CHECK_OUT";
        setMissingPunchFieldError(prevRes.message);
        focusMissingPunchInput(
          isOutFocus ? approvedOutDate : approvedInDate,
          isOutFocus ? approvedOutTime : approvedInTime
        );
      } else {
        setInlineValidationError(prevRes.message);
      }
      return;
    }

    setPreviewConcurrencySnapshot({
      expectedVersion: ticket.version,
      expectedEvaluationId: ticket.adhoc?.postHocEvaluation?.evaluationId,
      expectedEvaluationVersion: ticket.adhoc?.postHocEvaluation?.evaluationVersion,
      expectedDependencyFingerprint: ticket.adhoc?.postHocEvaluation?.dependencyFingerprint,
      travelNormalDecision: prevRes.data.travelPreview?.normalDecision,
      travelIncidentDecision: prevRes.data.travelPreview?.incidentDecision,
      previewDecisionSignature: prevRes.data.travelPreview?.previewDecisionSignature,
    });
    setIsSetupPostAuditMode(setupPostAudit);
    setApprovePreview(prevRes.data);
  };

  const executeCommit = (params: {
    decisionCode: ManagerDecisionCode | "SETUP_AND_POST_AUDIT";
    decisionReason?: string;
    isControlledCorrection?: boolean;
    correctionPayload?: ControlledCorrectionPayload;
  }) => {
    const boundVersion = previewConcurrencySnapshot
      ? previewConcurrencySnapshot.expectedVersion
      : ticket.version;
    const isTravelApproveCommit = Boolean(ticket.travel) && params.decisionCode === "APPROVE";
    const boundTravelNormal = isTravelApproveCommit
      ? previewConcurrencySnapshot?.travelNormalDecision ??
        params.correctionPayload?.travelNormalDecision ??
        travelNormalChoice ??
        undefined
      : params.correctionPayload?.travelNormalDecision ?? travelNormalChoice ?? undefined;
    const boundTravelIncident = isTravelApproveCommit
      ? previewConcurrencySnapshot?.travelIncidentDecision ??
        params.correctionPayload?.travelIncidentDecision ??
        (ticket.travel && ticket.travel.claimedIncidentExceptionMinutes > 0
          ? travelIncidentChoice ?? undefined
          : "NOT_APPLICABLE")
      : params.correctionPayload?.travelIncidentDecision ??
        (ticket.travel && ticket.travel.claimedIncidentExceptionMinutes > 0
          ? travelIncidentChoice ?? undefined
          : "NOT_APPLICABLE");

    const res = commitDecision({
      ticketId: ticket.id,
      expectedVersion: boundVersion,
      decisionCode: params.decisionCode,
      decisionReason: params.decisionReason,
      otApproved: params.correctionPayload?.otApproved ?? otChoice ?? undefined,
      approvedInDateTimeIso:
        params.decisionCode === "APPROVE" &&
        (ticket.violationType === "MISSING_CHECK_IN" ||
          ticket.violationType === "MISSING_BOTH" ||
          (ticket.security?.attendanceAction === "CHECK_IN" &&
            eligibility.requiresSecurityApprovedTime))
          ? params.correctionPayload?.approvedInDateTimeIso ?? composedApprovedInIso
          : undefined,
      approvedOutDateTimeIso:
        params.decisionCode === "APPROVE" &&
        (isMissingOutTicket ||
          ticket.violationType === "MISSING_BOTH" ||
          (ticket.security?.attendanceAction === "CHECK_OUT" &&
            eligibility.requiresSecurityApprovedTime))
          ? params.correctionPayload?.approvedOutDateTimeIso ?? composedApprovedOutIso
          : undefined,
      travelNormalDecision: boundTravelNormal,
      travelIncidentDecision: boundTravelIncident,
      expectedTravelNormalDecision: isTravelApproveCommit
        ? previewConcurrencySnapshot?.travelNormalDecision
        : undefined,
      expectedTravelIncidentDecision: isTravelApproveCommit
        ? previewConcurrencySnapshot?.travelIncidentDecision
        : undefined,
      previewDecisionSignature: isTravelApproveCommit
        ? previewConcurrencySnapshot?.previewDecisionSignature
        : undefined,
      isControlledCorrection: params.isControlledCorrection,
      expectedEvaluationId:
        isAdhocTicket && params.decisionCode === "APPROVE"
          ? previewConcurrencySnapshot?.expectedEvaluationId ??
            ticket.adhoc?.postHocEvaluation?.evaluationId
          : undefined,
      expectedEvaluationVersion:
        isAdhocTicket && params.decisionCode === "APPROVE"
          ? previewConcurrencySnapshot?.expectedEvaluationVersion ??
            ticket.adhoc?.postHocEvaluation?.evaluationVersion
          : undefined,
      expectedDependencyFingerprint:
        isAdhocTicket && params.decisionCode === "APPROVE"
          ? previewConcurrencySnapshot?.expectedDependencyFingerprint ??
            ticket.adhoc?.postHocEvaluation?.dependencyFingerprint
          : undefined,
      impactPreviewConfirmed:
        params.decisionCode === "REJECT_FULL_TICKET"
          ? rejectFullPreview
            ? true
            : undefined
          : undefined,
      expectedAttendanceRecordId:
        params.decisionCode === "REJECT_FULL_TICKET"
          ? rejectFullPreview?.attendanceRecordId
          : undefined,
    });

    setApprovePreview(null);
    setShowRejectSheet(false);
    setRejectFullPreview(null);
    setPendingControlledCorrection(null);
    setPreviewConcurrencySnapshot(null);
    setShowCorrectionSheet(false);

    if (!res.ok) {
      if (
        res.errorCode === "STALE_TICKET_CONFLICT" ||
        res.errorCode === "STALE_ADHOC_EVALUATION"
      ) {
        setResultFeedback({
          type: "CONFLICT",
          title: "Xung đột dữ liệu cũ (409) — Đã tự động làm mới",
          message: res.message,
        });
      } else {
        setResultFeedback({
          type: "ERROR",
          title: "Không thể thực hiện quyết định",
          message: res.message,
        });
      }
      return;
    }

    const readback = formatDecisionSuccessReadback(
      res.data.ticket,
      params.isControlledCorrection
    );
    setResultFeedback({
      type: "SUCCESS",
      outcome: readback.outcome,
      title: readback.title,
      message: readback.message,
    });
  };

  const handleAdhocStep1Submit = (req: {
    standardCheckInIso: string;
    standardCheckOutIso: string;
    assignedSkillTagId: string;
    crossMidnightAccounting?: AdhocCrossMidnightAccounting | null;
  }): { ok: boolean; message?: string } => {
    const res = submitAdhocStep1Setup({
      ticketId: ticket.id,
      expectedVersion: ticket.version,
      ...req,
    });
    if (!res.ok) {
      if (
        res.errorCode === "STALE_TICKET_CONFLICT" ||
        res.errorCode === "STALE_ADHOC_EVALUATION"
      ) {
        setShowAdhocStep1Modal(false);
        setHasDirtyAdhocStep1Draft(false);
        setResultFeedback({
          type: "CONFLICT",
          title: "Xung đột dữ liệu cũ (409) — Đã tự động làm mới",
          message: res.message,
        });
      }
      return { ok: false, message: res.message };
    }
    setShowAdhocStep1Modal(false);
    setHasDirtyAdhocStep1Draft(false);
    setAdhocItemErrors({});
    setAdhocMissingOutDates({});
    setAdhocMissingOutTimes({});
    setAdhocItemNotes({});
    const ev = res.data.ticket.adhoc?.postHocEvaluation;
    setResultFeedback({
      type: "SUCCESS",
      outcome: "PENDING",
      title: "Đã hoàn tất thiết lập giờ công chuẩn (Bước 1)",
      message: ev?.hasZeroExceptions
        ? "Không có ngoại lệ cần xử lý. Bạn có thể nhấn Duyệt chốt công (Bước 2) để hoàn tất."
        : `${ev?.summaryText || "Đã chạy hậu kiểm."} Vui lòng xử lý các hạng mục ở Bước 2 trước khi Duyệt chốt công.`,
    });
    return { ok: true };
  };

  const handleAdhocItemDecide = (params: {
    itemId: string;
    decisionType: AdhocItemDecisionType;
    reconciliation?: AdhocApprovedOutReconciliationInput | null;
  }): { ok: boolean; message?: string } => {
    const ev = ticket.adhoc?.postHocEvaluation;
    if (!ev) return { ok: false, message: "Chưa có kết quả hậu kiểm." };
    const outDate =
      adhocMissingOutDates[params.itemId] || ticket.attendance.workDateIso || "";
    const outTime = adhocMissingOutTimes[params.itemId] || "";
    const approvedOutDateTimeIso =
      outDate && outTime ? `${outDate}T${outTime}:00+07:00` : undefined;

    // BD-SC15-03: Intercept Step 2 Missing Out regularization when reconciliation is required
    // BEFORE committing any state mutation. Invalid evidence/time still fails cleanly via validation first.
    if (params.decisionType === "REGULARIZE_MISSING_OUT" && !params.reconciliation) {
      const targetItem = ticket.items.find((it) => it.itemId === params.itemId) ?? null;
      if (targetItem) {
        const itemGate = resolveAdhocItemEvidenceGate(targetItem, ticket.id);
        if (itemGate.canRenderApprovedOutControls && approvedOutDateTimeIso) {
          const outCheck = validateMissingPunchApprovedTime({
            direction: "MISSING_OUT",
            approvedDateTimeIso: approvedOutDateTimeIso,
            workDateIso: ticket.attendance.workDateIso,
            counterpartRawIso: ticket.attendance.rawActualInIso,
            counterpartRawTime: ticket.rawAttendanceFacts.rawActualInTime,
          });
          if (outCheck.ok) {
            const reconEval = evaluateAdhocApprovedOutReconciliation({
              ticket,
              resolvedOfficialInIso: ev.officialInIso,
              proposedApprovedOutIso: outCheck.normalizedIso,
            });
            if (reconEval.reconciliationRequired) {
              setAdhocItemErrors((prev) => ({ ...prev, [params.itemId]: null }));
              setPendingReconciliationModal({
                item: targetItem,
                proposedApprovedOutIso: outCheck.normalizedIso,
                proposedApprovedOutDisplay: outCheck.displayDateTime,
                evaluation: reconEval,
              });
              return { ok: true };
            }
          }
        }
      }
    }

    const res = setAdhocItemDecision({
      ticketId: ticket.id,
      expectedVersion: ticket.version,
      expectedEvaluationId: ev.evaluationId,
      expectedEvaluationVersion: ev.evaluationVersion,
      expectedDependencyFingerprint: ev.dependencyFingerprint,
      itemId: params.itemId,
      decisionType: params.decisionType,
      approvedOutDateTimeIso,
      reconciliation: params.reconciliation,
      note: adhocItemNotes[params.itemId],
    });
    if (!res.ok) {
      if (
        res.errorCode === "STALE_TICKET_CONFLICT" ||
        res.errorCode === "STALE_ADHOC_EVALUATION"
      ) {
        setPendingReconciliationModal(null);
        setResultFeedback({
          type: "CONFLICT",
          title: "Xung đột dữ liệu cũ (409) — Đã tự động làm mới",
          message: res.message,
        });
      } else {
        setAdhocItemErrors((prev) => ({ ...prev, [params.itemId]: res.message }));
      }
      return { ok: false, message: res.message };
    }
    setPendingReconciliationModal(null);
    setAdhocItemErrors((prev) => ({ ...prev, [params.itemId]: null }));
    setInlineValidationError(null);
    return { ok: true };
  };

  const handleOpenRejectFullPreview = () => {
    setPendingControlledCorrection(null);
    const prevRes = previewDecision({
      ticketId: ticket.id,
      decisionCode: "REJECT_FULL_TICKET",
    });
    setShowRejectSheet(false);
    if (!prevRes.ok) {
      setResultFeedback({
        type: "ERROR",
        title: "Không thể mở xem trước tác động",
        message: prevRes.message,
      });
      return;
    }
    setPreviewConcurrencySnapshot({
      expectedVersion: ticket.version,
      expectedEvaluationId: ticket.adhoc?.postHocEvaluation?.evaluationId,
      expectedEvaluationVersion: ticket.adhoc?.postHocEvaluation?.evaluationVersion,
      expectedDependencyFingerprint: ticket.adhoc?.postHocEvaluation?.dependencyFingerprint,
    });
    setRejectFullPreview(prevRes.data);
  };

  const handleControlledCorrectionConfirm = (
    newDecision: ManagerDecisionCode,
    reason: string,
    payload?: ControlledCorrectionPayload
  ) => {
    if (newDecision === "REJECT_FULL_TICKET") {
      const prevRes = previewDecision({
        ticketId: ticket.id,
        decisionCode: "REJECT_FULL_TICKET",
        isControlledCorrection: true,
      });
      setShowCorrectionSheet(false);
      if (!prevRes.ok) {
        setPendingControlledCorrection(null);
        setResultFeedback({
          type: "ERROR",
          title: "Không thể mở xem trước tác động đính chính",
          message: prevRes.message,
        });
        return;
      }
      setPendingControlledCorrection({ reason, payload });
      setPreviewConcurrencySnapshot({
        expectedVersion: ticket.version,
        expectedEvaluationId: ticket.adhoc?.postHocEvaluation?.evaluationId,
        expectedEvaluationVersion: ticket.adhoc?.postHocEvaluation?.evaluationVersion,
        expectedDependencyFingerprint: ticket.adhoc?.postHocEvaluation?.dependencyFingerprint,
      });
      setRejectFullPreview(prevRes.data);
      return;
    }

    if (Boolean(ticket.travel) && newDecision === "APPROVE") {
      const prevRes = previewDecision({
        ticketId: ticket.id,
        decisionCode: "APPROVE",
        travelNormalDecision: payload?.travelNormalDecision,
        travelIncidentDecision: payload?.travelIncidentDecision,
        isControlledCorrection: true,
      });
      setShowCorrectionSheet(false);
      if (!prevRes.ok) {
        setPendingControlledCorrection(null);
        setResultFeedback({
          type: "ERROR",
          title: "Không thể mở xem trước phê duyệt di chuyển",
          message: prevRes.message,
        });
        return;
      }
      setPendingControlledCorrection({ reason, payload });
      setPreviewConcurrencySnapshot({
        expectedVersion: ticket.version,
        travelNormalDecision: prevRes.data.travelPreview?.normalDecision,
        travelIncidentDecision: prevRes.data.travelPreview?.incidentDecision,
        previewDecisionSignature: prevRes.data.travelPreview?.previewDecisionSignature,
      });
      setIsSetupPostAuditMode(false);
      setApprovePreview(prevRes.data);
      return;
    }

    executeCommit({
      decisionCode: newDecision,
      decisionReason: reason,
      isControlledCorrection: true,
      correctionPayload: payload,
    });
  };

  return (
    <div className="flex flex-col min-h-full bg-slate-50">
      {/* Clean Sticky Top Bar (No repeated Ticket ID or technical SC/version tokens) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={handleBackNavigation}
            aria-label={
              qaOrigin?.returnToTicketCode
                ? `Quay lại Ticket ${qaOrigin.returnToTicketCode}`
                : isFromQaLauncher
                ? "Quay lại Công cụ kiểm thử"
                : "Quay lại danh sách"
            }
            className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-slate-900 font-display truncate">
              Chi tiết Ticket
            </h1>
            <p className="text-[11px] text-slate-500 truncate">{grpMeta.label}</p>
          </div>
        </div>

        <span
          className={cn(
            "px-2.5 py-1 rounded-lg text-xs font-bold border whitespace-nowrap shrink-0",
            stMeta.bgClass,
            stMeta.textClass,
            stMeta.borderClass
          )}
        >
          {stMeta.label}
        </span>
      </header>
      <QcOperationalContextStrip />

      <div className="p-4 space-y-4">
        {/* SCREEN M16 — Decision Result / Conflict Feedback Banner */}
        {resultFeedback && (
          <div
            role="status"
            className={cn(
              "rounded-2xl p-3.5 border text-xs space-y-1",
              resultFeedback.type === "SUCCESS"
                ? resultFeedback.outcome === "REJECTED"
                  ? "bg-red-50 border-red-200 text-red-900"
                  : resultFeedback.outcome === "CANCELLED"
                  ? "bg-slate-100 border-slate-300 text-slate-800"
                  : "bg-emerald-50 border-emerald-200 text-emerald-900"
                : resultFeedback.type === "CONFLICT"
                ? "bg-amber-50 border-amber-300 text-amber-950"
                : "bg-red-50 border-red-200 text-red-900"
            )}
          >
            <div className="flex items-center gap-1.5 font-bold">
              {resultFeedback.type === "SUCCESS" ? (
                resultFeedback.outcome === "REJECTED" ? (
                  <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                ) : resultFeedback.outcome === "CANCELLED" ? (
                  <Info className="w-4 h-4 text-slate-600 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                )
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{resultFeedback.title}</span>
            </div>
            <p className="leading-relaxed">
              {formatDecisionLabelForDisplay(resultFeedback.message)}
            </p>
          </div>
        )}

        {/* Locked Payroll Period Warning Banner */}
        {eligibility.isPeriodLocked && (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5 text-xs text-red-900 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold">Kỳ công đã khóa ({ticket.attendance.payrollPeriodLabel})</p>
              <p className="leading-relaxed">
                Bạn vẫn xem được đầy đủ thông tin Ticket nhưng các thao tác Duyệt, Từ chối và Hoàn
                tác đều bị khóa theo quy tắc khóa bảng công.
              </p>
            </div>
          </div>
        )}

        {/* 1. TICKET VIOLATION & IDENTITY (Single occurrence — no repetition with header) */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 text-xs">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 font-display leading-snug break-words">
              {primaryViolationTitle}
            </h2>
            <p className="text-[11px] text-slate-500 mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span className="font-mono font-medium text-slate-700 break-all">
                {ticket.ticketCode}
              </span>
              <span aria-hidden="true">·</span>
              <span>{grpMeta.label}</span>
              <span aria-hidden="true">·</span>
              <span>
                Tạo lúc <span className="font-mono tabular-nums">{ticket.createdAtDisplay}</span>
              </span>
            </p>
          </div>
        </section>

        {/* SC-21 (BD-SC21-01): Terminal Auto-Cancellation Informational Banner */}
        {isSc21AutoCancelled && autoCancelCtx && (
          <section
            aria-label="Thông báo tự động hủy Ticket"
            className="rounded-2xl bg-slate-100/90 border border-slate-300 p-4 space-y-3 text-xs text-slate-800"
          >
            <div className="flex items-start gap-2.5">
              <Info className="w-4 h-4 text-[#446E8A] shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <h3 className="text-sm font-bold text-slate-900">
                  Ticket đã được hệ thống tự động hủy
                </h3>
                <p className="leading-relaxed text-slate-700">
                  Nhân viên đã Check-in thành công lúc{" "}
                  <strong className="font-mono text-slate-900">
                    {autoCancelCtx.subsequentCheckInTime}
                  </strong>{" "}
                  ngày{" "}
                  <strong className="font-mono text-slate-900">
                    {autoCancelCtx.subsequentCheckInDateDisplay}
                  </strong>
                  . Không cần tiếp tục hợp thức hóa giờ chấm vào.
                </p>
              </div>
            </div>

            {/* Conditional Related Late-in Ticket Traceability Block (Cases A..E) */}
            {autoCancelCtx.relatedLateInStatus === "LINKED" && autoCancelCtx.relatedLateInTicket ? (
              relatedLateInAccess?.canViewRelatedTicket ? (
                <div className="rounded-xl bg-white border border-slate-200 p-3 flex items-center justify-between gap-2.5">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[11px] text-slate-500 font-medium">
                      Ticket đi trễ liên quan
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-slate-900 break-all">
                        {autoCancelCtx.relatedLateInTicket.ticketCode}
                      </span>
                      {relatedLateInAccess.relatedTicketStatus && (
                        <span
                          className={cn(
                            "px-1.5 py-0.5 rounded-md text-[10px] font-semibold border",
                            TICKET_STATUS_META[relatedLateInAccess.relatedTicketStatus].bgClass,
                            TICKET_STATUS_META[relatedLateInAccess.relatedTicketStatus].textClass,
                            TICKET_STATUS_META[relatedLateInAccess.relatedTicketStatus].borderClass
                          )}
                        >
                          {TICKET_STATUS_META[relatedLateInAccess.relatedTicketStatus].label}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/manager/approvals/tickets/${autoCancelCtx.relatedLateInTicket!.ticketId}`,
                        {
                          state: {
                            returnToTicketId: ticket.id,
                            returnToTicketCode: ticket.ticketCode,
                            parentOriginState: qaOrigin,
                          } satisfies QaLauncherRouteOriginState,
                        }
                      )
                    }
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] text-white text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    <span>Xem chi tiết</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="rounded-xl bg-white/80 border border-slate-200 p-2.5 flex items-start gap-2 text-[11px] text-slate-600">
                  <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    {relatedLateInAccess?.blockedReason ||
                      "Ticket đi trễ liên quan không khả dụng trong phạm vi phân quyền hiện tại."}
                  </span>
                </div>
              )
            ) : autoCancelCtx.relatedLateInStatus === "NO_VIOLATION" ? (
              <div className="rounded-xl bg-white/80 border border-slate-200 p-2.5 text-[11px] text-slate-600">
                Lần Check-in thực tế nằm trong ngưỡng cho phép — không phát sinh Ticket đi trễ liên
                quan.
              </div>
            ) : (
              <div className="rounded-xl bg-white/80 border border-slate-200 p-2.5 text-[11px] text-slate-600">
                {autoCancelCtx.relatedLateInUnavailableNote ||
                  "Chưa có tham chiếu Ticket đi trễ từ hệ thống chấm công."}
              </div>
            )}

            <p className="text-[11px] text-slate-600 pt-1 border-t border-slate-200/80">
              Việc hủy Ticket không miễn các vi phạm chấm công khác nếu có.
            </p>
          </section>
        )}

        {/* 2. EMPLOYEE & SHIFT IDENTITY (Unified card removing repetitive headings, preserving all fields) */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5 text-xs">
          {/* Employee Identity */}
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-sm font-bold text-slate-900 break-words">
                {ticket.employee.employeeName}
              </p>
              <span className="font-mono text-[11px] font-semibold text-slate-500 shrink-0">
                {ticket.employee.employeeCode}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
              <div className="min-w-0">
                <span className="text-slate-500 block">Chi nhánh</span>
                <span className="font-semibold text-slate-800 break-words">
                  {ticket.employee.branchName}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-slate-500 block">Vị trí</span>
                <span className="font-medium text-slate-700 break-words">
                  {ticket.employee.roleTitle}
                </span>
              </div>
            </div>
          </div>

          {/* Shift & Payroll Period Metadata (Full Web Baseline Fields preserved) */}
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="grid grid-cols-2 gap-y-2 gap-x-3 text-[11px]">
              <div className="min-w-0">
                <span className="text-slate-500 block">Ca làm việc</span>
                <span className="font-bold text-slate-900 break-words">
                  {ticket.attendance.shiftName}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-slate-500 block">
                  {isAdhocTicket
                    ? adhocConfirmedBaseline
                      ? "Giờ chuẩn đã thiết lập"
                      : "Khung giờ tham chiếu ban đầu"
                    : "Ngày & Giờ lịch"}
                </span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {isAdhocTicket && adhocConfirmedBaseline
                    ? `${adhocConfirmedBaseline.standardCheckInDisplay} → ${adhocConfirmedBaseline.standardCheckOutDisplay}`
                    : `${ticket.attendance.workDate} · ${ticket.attendance.scheduledStart}–${ticket.attendance.scheduledEnd}`}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-slate-500 block">Mã ca</span>
                <span className="font-mono font-medium text-slate-700 break-all">
                  {ticket.attendance.shiftCode}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-slate-500 block">Nhóm ca</span>
                <span className="font-medium text-slate-700 break-words">
                  {ticket.attendance.shiftGroup}
                </span>
              </div>
              <div className="col-span-2 min-w-0">
                <span className="text-slate-500 block">Ca tiêu chuẩn tham chiếu</span>
                <span className="font-medium text-slate-800 break-words">
                  {ticket.attendance.standardShiftName}
                </span>
              </div>
              <div className="col-span-2 min-w-0">
                <span className="text-slate-500 block">
                  Kỳ công ({ticket.attendance.payrollPeriodId})
                </span>
                <span className="font-semibold text-slate-900">
                  {ticket.attendance.payrollPeriodLabel} ·{" "}
                  <span
                    className={
                      ticket.attendance.payrollPeriodStatus === "LOCKED"
                        ? "text-red-600"
                        : "text-emerald-700"
                    }
                  >
                    {ticket.attendance.payrollPeriodStatus === "LOCKED" ? "Đã khóa" : "Đang mở"}
                  </span>
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 3. ATTENDANCE TIME COMPARISON (Contextual Cross-Branch for Travel-only F01; preserve non-Travel) */}
        {ticket.travel ? (() => {
          const cb = formatTravelCrossBranchDisplay(ticket.travel);
          return (
            <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold text-[#446E8A]">
                    Bước 1 · Đối chiếu chặng di chuyển
                  </p>
                  <h3 className="text-sm font-bold text-slate-900 mt-0.5">
                    Mốc chấm công liên chi nhánh ({cb.directionLabel})
                  </h3>
                </div>
                <RouteIcon className="w-4 h-4 text-[#558BAD] shrink-0" />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {/* Departure Branch (Out first — chronological order) */}
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>{cb.sourceHeading}</span>
                    {ticket.travel.actualCheckOutAtA && (
                      <Lock className="w-3.5 h-3.5 text-slate-500" />
                    )}
                  </div>
                  <p className="font-bold text-slate-900 leading-snug">{cb.sourceBranchName}</p>
                  <p className="text-[10px] text-slate-500 leading-snug">{cb.sourceShiftName}</p>
                  <p
                    className={cn(
                      "font-mono text-xs font-bold pt-0.5",
                      ticket.travel.actualCheckOutAtA ? "text-[#446E8A]" : "text-red-600 font-sans"
                    )}
                  >
                    {cb.sourcePunchLabel}: {cb.sourcePunchTime}
                  </p>
                </div>

                {/* Destination Branch (In second — chronological order) */}
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>{cb.destinationHeading}</span>
                    {ticket.travel.actualCheckInAtB && (
                      <Lock className="w-3.5 h-3.5 text-slate-500" />
                    )}
                  </div>
                  <p className="font-bold text-slate-900 leading-snug">
                    {cb.destinationBranchName}
                  </p>
                  <p className="text-[10px] text-slate-500 leading-snug">
                    {cb.destinationShiftName}
                  </p>
                  <p
                    className={cn(
                      "font-mono text-xs font-bold pt-0.5",
                      ticket.travel.actualCheckInAtB ? "text-[#446E8A]" : "text-red-600 font-sans"
                    )}
                  >
                    {cb.destinationPunchLabel}: {cb.destinationPunchTime}
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-[#F0F6FA] border border-[#558BAD]/25 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-700 font-medium">Thời gian giữa hai mốc chấm</span>
                <span className="font-mono font-bold text-[#446E8A] tabular-nums">
                  {cb.intervalMinutes !== null ? `${cb.intervalMinutes} phút` : "Chưa đủ mốc"}
                </span>
              </div>

              <div className="flex items-start gap-2 text-[11px] text-slate-600 pt-0.5">
                <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span>
                  Mốc chấm ra tại chi nhánh đi và chấm vào tại chi nhánh đến được bảo toàn chỉ đọc,
                  không thay đổi khi xét duyệt di chuyển.
                </span>
              </div>

              <div className="pt-2.5 border-t border-slate-100 flex justify-between items-start gap-2 text-[11px]">
                <span className="text-slate-500 shrink-0">Trạng thái công di chuyển</span>
                <span className="font-semibold text-slate-900 text-right break-words">
                  {payableDisplayLabel}
                </span>
              </div>
            </section>
          );
        })() : isSc21AutoCancelled && autoCancelCtx ? (
          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold text-[#446E8A]">
                  Bước 1 · Đối chiếu dữ liệu phát sinh Ticket
                </p>
                <h3 className="text-sm font-bold text-slate-900 mt-0.5">
                  Giờ chấm công tại thời điểm tạo Ticket
                </h3>
              </div>
              <Clock className="w-4 h-4 text-[#558BAD] shrink-0" />
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-500">Thời điểm ghi nhận Snapshot</span>
              <span className="font-mono font-semibold text-slate-800 tabular-nums">
                {creationSnapshot?.capturedAtDisplay ?? ticket.createdAtDisplay}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {/* Historical Creation Snapshot — Actual Check-In (NULL) */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                <span className="text-[11px] text-slate-500 block">
                  Check-in thực tế tại thời điểm tạo Ticket
                </span>
                <p
                  className={cn(
                    "text-sm font-bold",
                    creationSnapshot?.actualInAtCreation
                      ? "font-mono text-slate-900"
                      : "text-slate-700"
                  )}
                >
                  {creationSnapshot?.actualInAtCreation ?? "Chưa ghi nhận"}
                </p>
                <p className="text-[10px] text-slate-500">
                  Giờ bắt đầu ca theo lịch:{" "}
                  <span className="font-mono">{ticket.attendance.scheduledStart}</span>
                </p>
              </div>

              {/* Historical Creation Snapshot — Actual Check-Out (NULL) */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                <span className="text-[11px] text-slate-500 block">
                  Check-out tại thời điểm tạo Ticket
                </span>
                <p
                  className={cn(
                    "text-sm font-bold",
                    creationSnapshot?.actualOutAtCreation
                      ? "font-mono text-slate-900"
                      : "text-slate-700"
                  )}
                >
                  {creationSnapshot?.actualOutAtCreation ?? "Chưa ghi nhận"}
                </p>
                <p className="text-[10px] text-slate-500">
                  Giờ kết thúc ca theo lịch:{" "}
                  <span className="font-mono">{ticket.attendance.scheduledEnd}</span>
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2 text-[11px] text-slate-600 pt-0.5">
              <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span>
                Dữ liệu trên phản ánh tình trạng chấm công tại thời điểm Ticket được tạo và được giữ
                nguyên để đối soát lịch sử.
              </span>
            </div>

            {/* Strictly Separated Current Attendance Record Read-Only Context (Concept E) */}
            <div className="pt-2.5 border-t border-slate-100 space-y-1.5 text-[11px]">
              <p className="text-[11px] font-semibold text-slate-700">
                Dữ liệu chấm công phát sinh sau đó (Bản ghi chấm công hiện tại)
              </p>
              <div className="flex justify-between items-start gap-2">
                <span className="text-slate-500 shrink-0">Check-in thành công sau đó</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {rawInRecorded ? ticket.rawAttendanceFacts.rawActualInTime : "Chưa ghi nhận"}
                </span>
              </div>
              <div className="flex justify-between items-start gap-2">
                <span className="text-slate-500 shrink-0">Check-out thực tế hiện tại</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {rawOutRecorded ? ticket.rawAttendanceFacts.rawActualOutTime : "Chưa ghi nhận"}
                </span>
              </div>
              {rawActualElapsed && (
                <div className="flex justify-between items-start gap-2">
                  <span className="text-slate-500 shrink-0">
                    Thời lượng chấm công thực tế (hiện tại)
                  </span>
                  <span className="font-mono font-semibold text-slate-800 tabular-nums text-right">
                    {formatDurationWithTotalMinutes(rawActualElapsed.minutes)}
                  </span>
                </div>
              )}
              <p className="text-[10px] text-slate-500 leading-snug pt-0.5">
                Phản ánh bản ghi chấm công hiện tại sau khi Check-in thành công — không phát sinh từ
                việc duyệt Ticket này; giờ công cuối cùng do hệ thống tính công tổng hợp.
              </p>
            </div>
          </section>
        ) : (
          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold text-[#446E8A]">
                  {isAdhocTicket ? "Đối chiếu giờ chấm công" : "Bước 1 · Đối chiếu giờ chấm công"}
                </p>
                <h3 className="text-sm font-bold text-slate-900 mt-0.5">
                  Giờ chấm công thực tế
                </h3>
              </div>
              <Clock className="w-4 h-4 text-[#558BAD] shrink-0" />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {/* Actual Check-In */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Check-in thực tế</span>
                  {rawInRecorded && <Lock className="w-3.5 h-3.5 text-slate-500" />}
                </div>
                <p
                  className={cn(
                    "font-mono text-sm font-bold",
                    rawInRecorded ? "text-slate-900" : "text-red-600 font-sans text-xs"
                  )}
                >
                  {rawInRecorded ? ticket.rawAttendanceFacts.rawActualInTime : "Thiếu chấm vào"}
                </p>
                <p className="text-[10px] text-slate-500">
                  {isAdhocTicket ? (
                    adhocConfirmedBaseline ? (
                      <>
                        Giờ chuẩn:{" "}
                        <span className="font-mono">
                          {adhocConfirmedBaseline.standardCheckInDisplay.split(" ").pop()}
                        </span>
                      </>
                    ) : (
                      <>
                        Tham chiếu ban đầu:{" "}
                        <span className="font-mono">{ticket.attendance.scheduledStart}</span>
                      </>
                    )
                  ) : (
                    <>
                      Lịch: <span className="font-mono">{ticket.attendance.scheduledStart}</span>
                    </>
                  )}
                </p>
              </div>

              {/* Actual Check-Out */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Check-out thực tế</span>
                  {rawOutRecorded && <Lock className="w-3.5 h-3.5 text-slate-500" />}
                </div>
                <p
                  className={cn(
                    "font-mono text-sm font-bold",
                    rawOutRecorded ? "text-slate-900" : "text-red-600 font-sans text-xs"
                  )}
                >
                  {rawOutRecorded ? ticket.rawAttendanceFacts.rawActualOutTime : "Thiếu chấm ra"}
                </p>
                <p className="text-[10px] text-slate-500">
                  {isAdhocTicket ? (
                    adhocConfirmedBaseline ? (
                      <>
                        Giờ chuẩn:{" "}
                        <span className="font-mono">
                          {adhocConfirmedBaseline.standardCheckOutDisplay.split(" ").pop()}
                        </span>
                      </>
                    ) : (
                      <>
                        Tham chiếu ban đầu:{" "}
                        <span className="font-mono">{ticket.attendance.scheduledEnd}</span>
                      </>
                    )
                  ) : (
                    <>
                      Lịch: <span className="font-mono">{ticket.attendance.scheduledEnd}</span>
                    </>
                  )}
                </p>
              </div>
            </div>

            {/* Creation Snapshot vs Later Counterpart Check-Out Reference (generalized Missing Check-In snapshot transparency) */}
            {creationSnapshot &&
              creationSnapshot.inStatusAtCreation === "MISSING" &&
              creationSnapshot.outStatusAtCreation === "MISSING" &&
              rawOutRecorded &&
              ticket.rawAttendanceFacts.rawActualOutTime && (
                <div className="rounded-xl bg-slate-50 border border-slate-200/90 px-3 py-2 text-[11px] text-slate-600 leading-relaxed">
                  Trạng thái lúc tạo Ticket (
                  <span className="font-mono font-semibold text-slate-800">
                    {creationSnapshot.capturedAtDisplay}
                  </span>
                  ): Check-in chưa ghi nhận · Check-out chưa ghi nhận. Dữ liệu Check-out thực tế (
                  <span className="font-mono font-semibold text-slate-800">
                    {ticket.rawAttendanceFacts.rawActualOutTime}
                  </span>
                  ) được ghi nhận sau thời điểm tạo Ticket.
                </div>
              )}

            {/* System Closure Time (strictly separated from Raw Actual Out!) */}
            {ticket.rawAttendanceFacts.systemClosedAt && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-950 space-y-1">
                <p className="font-bold">
                  {ticket.rawAttendanceFacts.closeSource === "STANDARD_SHIFT_OVERLAP"
                    ? "Đóng ca vận hành do chạm giờ ca tiêu chuẩn"
                    : "Thiếu chấm ra - Hệ thống tự đóng"}
                </p>
                <p>
                  Mốc hệ thống tự đóng:{" "}
                  <strong className="font-mono">{ticket.rawAttendanceFacts.systemClosedAt}</strong>.
                  Mốc này tách biệt hoàn toàn và <strong>không phải</strong> giờ chấm ra thực tế của
                  nhân viên.
                </p>
              </div>
            )}

            {/* Approved / Resolved Times if any */}
            {(ticket.attendance.approvedInTime || ticket.attendance.approvedOutTime) && (
              <div className="rounded-xl bg-[#F0F6FA] border border-[#558BAD]/25 p-3 text-[11px] space-y-1">
                <p className="font-bold text-slate-900">Mốc giờ đã chốt / hợp thức hóa</p>
                <div className="flex gap-4 font-mono font-bold text-[#446E8A]">
                  {ticket.attendance.approvedInTime && (
                    <span>Vào: {ticket.attendance.approvedInTime}</span>
                  )}
                  {ticket.attendance.approvedOutTime && (
                    <span>Ra: {ticket.attendance.approvedOutTime}</span>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-start gap-2 text-[11px] text-slate-600 pt-1">
              <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span>
                Giờ thực tế đã được hệ thống ghi nhận và không thể điều chỉnh khi duyệt Ticket.
              </span>
            </div>

            <div className="pt-2.5 border-t border-slate-100 space-y-1.5 text-[11px]">
              {ticket.status === "APPROVED" &&
                ticket.currentDecision &&
                !isAdhocTicket &&
                !ticket.security &&
                ticket.violationType !== "MISSING_BOTH" &&
                ticket.violationType !== "LATE_OUT_OT" &&
                ticket.deviation?.thresholdPolicyProvenance && (
                  <div className="flex justify-between items-start gap-2">
                    <span className="text-slate-500 shrink-0">Kết quả xét duyệt</span>
                    <span className="font-semibold text-emerald-700 text-right break-words">
                      {formatDecisionLabelForDisplay(ticket.currentDecision.decisionLabel)}
                    </span>
                  </div>
                )}
              {rawActualElapsed && (
                <div className="flex justify-between items-start gap-2">
                  <span className="text-slate-500 shrink-0">Thời lượng chấm công thực tế</span>
                  <span className="font-mono font-semibold text-slate-700 tabular-nums text-right">
                    {ticket.deviation?.thresholdPolicyProvenance
                      ? formatHoursMinutesVietnamese(rawActualElapsed.minutes)
                      : rawActualElapsed.label}
                  </span>
                </div>
              )}
              <div className="space-y-1">
                <div className="flex justify-between items-start gap-2">
                  <span className="text-slate-500 shrink-0">
                    {ticket.violationType === "MISSING_BOTH" &&
                    !ticket.currentDecision?.shiftPayableOverrideZero
                      ? "Công ca hiện tại"
                      : ticket.attendance.currentPayableMinutes !== null ||
                        Boolean(ticket.deviation?.thresholdPolicyProvenance)
                      ? "Giờ công được tính"
                      : "Trạng thái công hiện tại"}
                  </span>
                  <span className="font-semibold text-slate-900 text-right break-words">
                    {payableDisplayLabel}
                  </span>
                </div>
                {ticket.violationType === "MISSING_BOTH" &&
                  !ticket.currentDecision?.shiftPayableOverrideZero &&
                  ticket.attendance.currentPayableMinutes === 0 && (
                    <p className="text-[11px] text-slate-600 text-right leading-relaxed">
                      Thiếu cả hai mốc chấm công. Chưa có Approved Time hợp lệ.
                    </p>
                  )}
              </div>
            </div>
          </section>
        )}

        {/* 4. REASON & EVIDENCE */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Giải trình & Bằng chứng</h3>
            <span
              className={cn(
                "text-[11px] font-semibold text-right",
                ticket.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION"
                  ? "text-[#446E8A]"
                  : "text-slate-600"
              )}
            >
              {ticket.items.some((it) => it.submissionMode === "EVIDENCE_EXCEPTION") &&
              ticket.items.some((it) => it.submissionMode === "REASON_ONLY")
                ? "Kết hợp · Có bằng chứng & Chỉ giải trình"
                : formatSubmissionModeLabel(ticket.exceptionClaim.submissionMode)}
            </span>
          </div>

          {exceptionCatLabel && (
            <div className="flex justify-between gap-2 text-[11px]">
              <span className="text-slate-500 shrink-0">Danh mục ngoại lệ</span>
              <span className="font-semibold text-slate-900 text-right break-words">
                {exceptionCatLabel}
              </span>
            </div>
          )}

          <div className="rounded-xl bg-slate-50 p-3 space-y-1">
            <span className="text-[11px] font-semibold text-slate-500 block">
              Giải trình nhân viên
            </span>
            <p className="text-slate-800 leading-relaxed break-words">
              {ticket.exceptionClaim.hasEmployeeReason
                ? ticket.exceptionClaim.employeeReason
                : isSc21AutoCancelled && ticket.exceptionClaim.submissionMode === "NO_SUBMISSION"
                ? "Nhân viên chưa nộp giải trình trước khi Ticket được hệ thống tự động hủy."
                : "Nhân viên chưa nhập giải trình."}
            </p>
          </div>

          {ticket.exceptionClaim.systemReason && (
            <div className="rounded-xl bg-slate-50 p-3 space-y-1">
              <span className="text-[11px] font-semibold text-slate-500 block">
                Ghi chú hệ thống
              </span>
              <p className="text-slate-700 leading-relaxed break-words">
                {ticket.travel
                  ? formatTravelBusinessSystemSummary(ticket)
                  : ticket.exceptionClaim.systemReason}
              </p>
            </div>
          )}

          {ticket.exceptionClaim.submissionMode === "REASON_ONLY" &&
            (isSc21AutoCancelled ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5 flex items-start gap-2 text-[11px] text-slate-600">
                <Info className="w-3.5 h-3.5 text-[#558BAD] shrink-0 mt-0.5" />
                <span>
                  Bản giải trình lịch sử đã được nhân viên gửi trước thời điểm hệ thống tự động hủy
                  Ticket và được lưu giữ ở chế độ chỉ đọc.
                </span>
              </div>
            ) : (
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5 flex items-start gap-2 text-[11px] text-slate-600">
                <Info className="w-3.5 h-3.5 text-[#558BAD] shrink-0 mt-0.5" />
                {ticket.travel && ticket.travel.claimedIncidentExceptionMinutes === 0 ? (
                  <span>{formatReasonOnlyHelperNotice(ticket)}</span>
                ) : hasCompleteRawActualDirections(ticket) ? (
                  <span>
                    <strong>Chỉ giải trình</strong>: Duyệt giải trình không tự động điều chỉnh giờ
                    công hoặc miễn xử lý vi phạm.
                  </span>
                ) : (
                  <span>
                    Hình thức <strong>Chỉ giải trình</strong>: Duyệt giải trình không tự động tạo
                    điều chỉnh cộng công ngoại lệ hay hợp thức hóa chiều chấm công bị thiếu.
                  </span>
                )}
              </div>
            ))}

          {/* Historical Evidence Absence Notice (terminal EVIDENCE_EXCEPTION with no attachment records) */}
          {ticket.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION" &&
            ticket.exceptionClaim.attachments.length === 0 &&
            ticket.status !== "PENDING" && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5 text-[11px] text-slate-600 leading-relaxed">
                Không có dữ liệu tệp bằng chứng trong hồ sơ hiện tại.
              </div>
            )}

          {/* Evidence Attachments (Read-Only Immutable Snapshot + Unavailable Error Handling) */}
          {ticket.exceptionClaim.attachments.length > 0 && (() => {
            const hasFailedOrUnavailableEvidence =
              ticket.exceptionClaim.evidenceAvailability === "UNAVAILABLE" ||
              ticket.exceptionClaim.evidenceAvailability === "INVALID" ||
              ticket.exceptionClaim.attachments.every((att) => att.uploadState === "UPLOAD_FAILED");
            return (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-700">
                    {isAdhocTicket
                      ? `Bằng chứng của yêu cầu ca đột xuất (${ticket.exceptionClaim.attachments.length})`
                      : hasFailedOrUnavailableEvidence
                      ? `Tệp bằng chứng (${ticket.exceptionClaim.attachments.length})`
                      : `Bằng chứng đính kèm (${ticket.exceptionClaim.attachments.length})`}
                  </span>
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {hasFailedOrUnavailableEvidence ? "Siêu dữ liệu bản nộp" : "Bản chụp bất biến"}
                  </span>
                </div>

                {isAdhocTicket &&
                  (Boolean(ticket.adhoc?.embeddedMissingOut) ||
                    ticket.rawAttendanceFacts.rawOutStatus === "MISSING") && (
                    <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5 leading-snug">
                      Tệp đính kèm của yêu cầu ca đột xuất gốc không tự động dùng để hợp thức hóa giờ
                      chấm ra bị thiếu tại Bước 2 (cần bản nộp bằng chứng cấp hạng mục riêng theo quy
                      định HH-764).
                    </p>
                  )}

                {ticket.exceptionClaim.evidenceAvailability === "UNAVAILABLE" ||
                ticket.exceptionClaim.evidenceAvailability === "INVALID" ? (
                  <div
                    className={cn(
                      "rounded-xl border p-3 text-[11px] space-y-1",
                      ticket.status === "PENDING"
                        ? "bg-red-50 border-red-200 text-red-800"
                        : "bg-slate-50 border-slate-200 text-slate-700"
                    )}
                  >
                    <div className="flex items-center gap-1.5 font-bold">
                      <AlertTriangle
                        className={cn(
                          "w-4 h-4 shrink-0",
                          ticket.status === "PENDING" ? "text-red-600" : "text-slate-500"
                        )}
                      />
                      <span>
                        {ticket.status === "PENDING"
                          ? "Bằng chứng không khả dụng / Lỗi xác thực"
                          : "Trạng thái bằng chứng (Lịch sử): Không khả dụng"}
                      </span>
                    </div>
                    <p>{ticket.exceptionClaim.evidenceUnavailableReason}</p>
                  </div>
                ) : null}

                <div className="space-y-2">
                  {ticket.exceptionClaim.attachments.map((att) => {
                    const linkedItem =
                      ticket.items.length > 1 && att.sourceTicketItemId
                        ? ticket.items.find((it) => it.itemId === att.sourceTicketItemId)
                        : null;
                    const isUploadFailed = att.uploadState === "UPLOAD_FAILED";
                    return (
                      <button
                        key={att.localId}
                        type="button"
                        disabled={isUploadFailed}
                        onClick={isUploadFailed ? undefined : () => setPreviewAttachment(att)}
                        className={cn(
                          "w-full p-2.5 rounded-xl border flex items-center justify-between gap-2 text-left transition-colors min-h-[48px]",
                          isUploadFailed
                            ? "border-red-200 bg-slate-50/90 cursor-not-allowed opacity-95"
                            : "border-slate-200 hover:border-[#558BAD] bg-white"
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Paperclip
                            className={cn(
                              "w-4 h-4 shrink-0",
                              isUploadFailed ? "text-red-500" : "text-[#558BAD]"
                            )}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {att.fileName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {formatAttachmentCategoryLabel(att.category)} ·{" "}
                              <span className="font-mono tabular-nums">
                                {(att.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                              </span>{" "}
                              ·{" "}
                              <span
                                className={
                                  isUploadFailed
                                    ? "text-red-600 font-semibold"
                                    : "text-emerald-700 font-medium"
                                }
                              >
                                {formatUploadStateLabel(att.uploadState)}
                              </span>
                              {linkedItem && (
                                <span className="text-[#446E8A] font-medium">
                                  {" "}
                                  · Hạng mục: {formatCompactItemScopeTitle(linkedItem.title)}
                                </span>
                              )}
                            </p>
                          </div>
                        </div>
                        {isUploadFailed ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 shrink-0">
                            Không thể xem tệp
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#558BAD] shrink-0">
                            <Eye className="w-3.5 h-3.5" />
                            Xem
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </section>

        {/* 5A & 5B. AD-HOC TWO-STEP SECTIONS (UI-01: Separate Bước 1 & Bước 2 cleanly) */}
        {isAdhocTicket && (() => {
          const adhocCtx = ticket.adhoc ?? null;
          const baseline = adhocCtx?.standardBaseline ?? null;
          const ev = adhocCtx?.postHocEvaluation ?? null;
          const evalItems = ev
            ? ticket.items.filter((it) => it.evaluationVersion === ev.evaluationVersion)
            : [];
          const terminalSummary =
            ticket.status !== "PENDING" ? formatAdhocTerminalSummary(ticket) : null;
          const invalidatedList = adhocCtx?.invalidatedEvaluations ?? [];
          const adhocReadiness = adhocCtx
            ? evaluateAdhocFinalizationReadiness(ticket, adhocPolicyConfig)
            : null;
          const hasInvalidAdhocRange = Boolean(
            ev &&
              adhocReadiness &&
              (adhocReadiness.standardRangeStatus !== "VALID" ||
                adhocReadiness.candidateRangeStatus === "INVALID")
          );
          const hasRejectedMissingOutEndpoint = Boolean(
            ev && adhocReadiness?.officialRangeStatus === "REJECTED_MISSING_OUT"
          );

          return (
            <>
              {/* 5A. BƯỚC 1 · THIẾT LẬP GIỜ CÔNG CHUẨN */}
              <section className="bg-white border border-purple-200 rounded-2xl p-4 space-y-3.5 text-xs shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-purple-950">
                    Bước 1 · Thiết lập giờ công chuẩn
                  </h3>
                  <span
                    className={cn(
                      "text-[10px] font-bold shrink-0",
                      ticket.status !== "PENDING"
                        ? ticket.status === "APPROVED"
                          ? "text-emerald-700"
                          : ticket.status === "REJECTED"
                          ? "text-red-700"
                          : "text-slate-600"
                        : ev
                        ? "text-[#446E8A]"
                        : "text-purple-800"
                    )}
                  >
                    {terminalSummary
                      ? terminalSummary.badgeLabel
                      : adhocPendingReadback?.badgeLabel || "Chờ thiết lập giờ công chuẩn"}
                  </span>
                </div>

                {/* SC14-R3-F03: Missing or Malformed Ad-hoc Context Blocker */}
                {(!adhocCtx || eligibility.adhocMissingContextBlocked) && (
                  <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-[11px] text-red-900 space-y-1">
                    <p className="font-bold flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                      <span>Thiếu ngữ cảnh hậu kiểm ca đột xuất</span>
                    </p>
                    <p className="leading-relaxed">
                      {eligibility.adhocMissingContextBlockedReason ||
                        "Ticket ca đột xuất thiếu dữ liệu ngữ cảnh hậu kiểm hợp lệ nên đã bị chặn an toàn, không chuyển sang luồng duyệt thường."}
                    </p>
                  </div>
                )}

                {adhocCtx && (
                  <>
                    <div className="rounded-xl bg-purple-50/70 border border-purple-200 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-purple-900">
                          {adhocCtx.adhocSubtypeLabel
                            .replace(/\s*\(STANDARD_SHIFT_OVERLAP\)\s*/gi, "")
                            .trim() || adhocCtx.adhocSubtypeLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-700">
                        <strong>Lý do ca đột xuất gốc:</strong> {adhocCtx.originalAdhocReason}
                      </p>

                      {adhocCtx.referenceStandardShift && (
                        <div className="bg-white border border-purple-200 rounded-xl p-2.5 text-[11px] space-y-1">
                          <p className="font-bold text-slate-900">
                            Ca tiêu chuẩn kích hoạt đóng ca
                          </p>
                          <p className="text-slate-700">
                            {adhocCtx.referenceStandardShift.shiftName} (
                            <span className="font-mono">
                              {adhocCtx.referenceStandardShift.shiftCode}
                            </span>
                            ) ·{" "}
                            <span className="font-mono">
                              {adhocCtx.referenceStandardShift.scheduledStart}–
                              {adhocCtx.referenceStandardShift.scheduledEnd}
                            </span>
                          </p>
                          <p className="text-purple-800 font-semibold">
                            Trạng thái phân công:{" "}
                            <span>
                              {formatAssignmentStatusLabel(
                                adhocCtx.referenceStandardShift.assignmentStatus
                              )}
                            </span>
                          </p>
                        </div>
                      )}

                      {adhocCtx.embeddedMissingOut && (
                        <div className="bg-white border border-amber-200 rounded-xl p-2.5 text-[11px] space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-amber-900">
                              Thiếu chấm ra gộp trong Ticket ca đột xuất
                            </span>
                            <span className="text-[10px] font-bold text-amber-800">
                              {formatEmbeddedMissingOutState(
                                adhocCtx.embeddedMissingOut.resolutionState
                              )}
                            </span>
                          </div>
                          <p className="text-slate-700">
                            Đóng vận hành lúc:{" "}
                            <strong className="font-mono">
                              {adhocCtx.embeddedMissingOut.systemClosedAt}
                            </strong>{" "}
                            · Giờ ra thực tế:{" "}
                            <strong>
                              {adhocCtx.embeddedMissingOut.actualOutTime || "Chưa ghi nhận"}
                            </strong>
                            {ev?.resolvedApprovedOutDisplay && ticket.status !== "REJECTED" && (
                              <>
                                {" "}
                                ·{" "}
                                {ticket.status === "APPROVED"
                                  ? "Giờ ra đã hợp thức hóa:"
                                  : "Giờ ra đề xuất hợp thức hóa:"}{" "}
                                <strong className="font-mono text-[#446E8A]">
                                  {ev.resolvedApprovedOutDisplay}
                                </strong>
                              </>
                            )}
                          </p>
                          <p className="text-slate-600 leading-snug">
                            {adhocCtx.embeddedMissingOut.note}
                          </p>
                          {ticket.status === "PENDING" && (
                            <p className="text-[11px] font-semibold text-amber-900 pt-0.5">
                              Giờ chấm ra còn thiếu sẽ được xử lý tại Bước 2.
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* SC14-R3-F04: Positive Attendance Lifecycle Guard Banner */}
                    {ticket.status === "PENDING" && eligibility.adhocLifecycleBlocked && (
                      <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-950 space-y-1">
                        <p className="font-bold flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                          <span>Chưa đủ điều kiện vòng đời ca để chốt công</span>
                        </p>
                        <p className="leading-relaxed">
                          {eligibility.adhocLifecycleBlockedReason ||
                            "Ca đột xuất vẫn đang diễn ra. Vui lòng xử lý sau khi ca kết thúc."}
                        </p>
                      </div>
                    )}

                    {/* SC14-R3-F06: Threshold Policy Unavailable Blocker Banner */}
                    {ticket.status === "PENDING" &&
                      !eligibility.adhocLifecycleBlocked &&
                      eligibility.adhocPolicyUnverifiedBlocked && (
                        <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-[11px] text-red-900 space-y-1">
                          <p className="font-bold flex items-center gap-1.5">
                            <Lock className="w-4 h-4 text-red-600 shrink-0" />
                            <span>Chưa đủ cấu hình ngưỡng hậu kiểm chi nhánh</span>
                          </p>
                          <p className="leading-relaxed">
                            {eligibility.adhocPolicyBlockedReason}
                          </p>
                        </div>
                      )}

                    {/* STEP 1 BASELINE SUMMARY & TRIGGER */}
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 text-xs">
                          Giờ công chuẩn &amp; Kỹ năng thực hiện
                        </span>
                        <span className="text-[10px] font-semibold text-slate-500">
                          {baseline
                            ? ticket.status === "REJECTED"
                              ? "Đã thiết lập (phiếu đã từ chối)"
                              : "Đã xác nhận"
                            : "Chưa thiết lập"}
                        </span>
                      </div>

                      {baseline ? (
                        <div className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-1.5">
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-600">Giờ vào / ra chuẩn</span>
                            <span className="font-mono font-bold text-slate-900 text-right">
                              {baseline.standardCheckInDisplay} → {baseline.standardCheckOutDisplay}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-600">Thời lượng ca chuẩn</span>
                            <span className="font-mono font-bold text-[#446E8A]">
                              {baseline.standardDurationMinutes} phút
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-600">Kỹ năng được gán</span>
                            <span className="font-semibold text-slate-900 text-right">
                              {baseline.assignedSkillTagLabel}
                            </span>
                          </div>
                          {baseline.crossesMidnight && (
                            <div className="pt-1 border-t border-slate-100 space-y-0.5">
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-600">Hạch toán qua nửa đêm</span>
                                <span className="font-semibold text-purple-900 text-right">
                                  {formatCrossMidnightAccountingLabel(
                                    baseline.crossMidnightAccounting
                                  )}
                                </span>
                              </div>
                            </div>
                          )}
                          <div className="flex justify-between gap-2 pt-1 border-t border-slate-100">
                            <span className="text-slate-500">Chính sách áp dụng</span>
                            <span className="text-slate-700 font-medium text-right">
                              {adhocPolicyConfig.label}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-2.5 text-slate-600 space-y-1">
                          <p className="font-semibold text-slate-800">
                            Chưa thiết lập giờ công chuẩn (Bước 1)
                          </p>
                          <p className="leading-snug">
                            Quản lý cần nhập Giờ vào/ra chuẩn và Kỹ năng thực hiện trước khi hệ
                            thống chạy đối chiếu hậu kiểm.
                          </p>
                          <p className="text-[10px] text-slate-500">
                            Chính sách hiện tại: {adhocPolicyConfig.label}
                          </p>
                        </div>
                      )}

                      {hasDirtyAdhocStep1Draft && (
                        <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-2 text-amber-900 font-semibold">
                          Đang có bản nháp thay đổi Giờ chuẩn chưa lưu — Duyệt chốt công tạm khóa
                          cho đến khi Xác nhận Bước 1 hoặc Hủy bản nháp.
                        </div>
                      )}

                      {ticket.status === "PENDING" && eligibility.canSetupAndPostAudit && (
                        <button
                          type="button"
                          onClick={() => setShowAdhocStep1Modal(true)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Wrench className="w-4 h-4 shrink-0" />
                          <span>
                            {baseline
                              ? "Chỉnh sửa giờ chuẩn & Hậu kiểm lại"
                              : "Thiết lập giờ công chuẩn (B1)"}
                          </span>
                        </button>
                      )}

                      {invalidatedList.length > 0 && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => setShowInvalidatedEvals((v) => !v)}
                            className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1"
                          >
                            {showInvalidatedEvals ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                            <span>
                              Lịch sử thiết lập giờ chuẩn trước đó ({invalidatedList.length})
                            </span>
                          </button>
                          {showInvalidatedEvals && (
                            <div className="mt-1.5 space-y-1.5">
                              {invalidatedList.map((inv) => (
                                <div
                                  key={inv.evaluationId}
                                  className="rounded-lg bg-white border border-slate-200 p-2 text-[10px] text-slate-600 space-y-0.5"
                                >
                                  <p className="font-bold text-slate-800">
                                    Lần thiết lập #{inv.evaluationVersion} · Lưu trữ lúc{" "}
                                    {inv.invalidatedAt}
                                  </p>
                                  <p>
                                    Giờ chuẩn trước đó: {inv.previousStandardInDisplay} →{" "}
                                    {inv.previousStandardOutDisplay}
                                  </p>
                                  {inv.discardedDecisions.length > 0 && (
                                    <p className="text-amber-800">
                                      Đã đặt lại {inv.discardedDecisions.length} quyết định hạng mục
                                      khi cập nhật giờ chuẩn mới.
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </section>

              {/* 5B. BƯỚC 2 · XỬ LÝ NGOẠI LỆ SAU HẬU KIỂM */}
              <section className="bg-white border border-[#558BAD]/35 rounded-2xl p-4 space-y-3.5 text-xs shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#375A72]">
                    Bước 2 · Xử lý ngoại lệ sau hậu kiểm
                  </h3>
                </div>

                {/* Terminal Readback Card when Ticket is no longer PENDING */}
                {terminalSummary && (
                  <div
                    className={cn(
                      "rounded-xl border p-3 text-[11px] space-y-1",
                      ticket.status === "APPROVED"
                        ? "bg-emerald-50/70 border-emerald-200 text-emerald-950"
                        : ticket.status === "REJECTED"
                        ? "bg-red-50/70 border-red-200 text-red-950"
                        : "bg-slate-100 border-slate-200 text-slate-800"
                    )}
                  >
                    <p className="font-bold flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>{terminalSummary.headline}</span>
                    </p>
                    <p className="leading-relaxed">{terminalSummary.detailText}</p>
                    <p className="opacity-75 pt-0.5">
                      Ticket đã ở trạng thái kết thúc chỉ đọc. Không thể thực hiện thêm quyết định.
                    </p>
                  </div>
                )}

                {/* SC14-R3-F06: Unsubmitted-Item Policy Banner (Step 1 edit remains unlocked!) */}
                {ticket.status === "PENDING" && eligibility.adhocUnsubmittedItemBlocked && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-950 space-y-1">
                    <p className="font-bold flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      <span>Hạng mục chưa có giải trình đang bị khóa chốt công</span>
                    </p>
                    <p className="leading-relaxed">
                      {eligibility.adhocUnsubmittedItemBlockedReason} Bạn vẫn có thể chọn{" "}
                      <strong>Chỉnh sửa giờ chuẩn &amp; Hậu kiểm lại</strong> ở Bước 1 nếu cần điều
                      chỉnh lại khung giờ chuẩn.
                    </p>
                  </div>
                )}

                {!ev ? (
                  <div className="space-y-2.5">
                    {ticket.status === "REJECTED" ? (
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-[11px]">
                        <p className="font-bold text-slate-900">
                          Tổng hợp chấm công &amp; Hiệu lực tính công
                        </p>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600">Giờ vào thực tế</span>
                          <span className="font-mono font-bold text-slate-900">
                            {rawInRecorded ? ticket.rawAttendanceFacts.rawActualInTime : "Chưa ghi nhận"}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600">Giờ ra thực tế</span>
                          <span className="font-mono font-bold text-slate-900">
                            {rawOutRecorded ? ticket.rawAttendanceFacts.rawActualOutTime : "Chưa ghi nhận"}
                          </span>
                        </div>
                        {ticket.rawAttendanceFacts.systemClosedAt && (
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-600">
                              Mốc hệ thống tự đóng (Đóng vận hành)
                            </span>
                            <span className="font-mono font-semibold text-amber-800">
                              {ticket.rawAttendanceFacts.systemClosedAt}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600">Thời lượng chấm công thực tế</span>
                          <span className="font-mono font-semibold text-slate-800">
                            {rawActualElapsed ? rawActualElapsed.label : "Chưa đủ mốc"}
                          </span>
                        </div>
                        {adhocCtx?.adhocSubtype === "STANDARD_OVERLAP" &&
                          (ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET" ||
                            ticket.currentDecision?.shiftPayableOverrideZero) && (
                            <p className="text-[10px] text-slate-600 leading-snug pt-0.5">
                              Phạm vi từ chối: Chỉ áp dụng cho Ca đột xuất A (Ca tiêu chuẩn B được
                              giữ nguyên độc lập).
                            </p>
                          )}
                        <div className="flex justify-between gap-2 pt-1 border-t border-slate-200">
                          <span className="text-slate-600">Giờ công cuối cùng</span>
                          <span
                            className={cn(
                              "font-bold text-right",
                              ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET" ||
                                ticket.currentDecision?.shiftPayableOverrideZero
                                ? "text-red-700"
                                : "text-slate-800"
                            )}
                          >
                            {ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET" ||
                            ticket.currentDecision?.shiftPayableOverrideZero
                              ? "0 giờ — Không tính công ca"
                              : "Chưa đối soát hiệu lực (Dữ liệu lịch sử)"}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600">Điều chỉnh công có hiệu lực</span>
                          <span className="font-mono font-bold text-slate-900">
                            {ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET" ||
                            ticket.currentDecision?.shiftPayableOverrideZero ||
                            ticket.currentDecision?.effectiveEvidenceAdjustmentMinutes === 0
                              ? "0 phút"
                              : "Chưa đối soát"}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600">OT có hiệu lực thuộc ca</span>
                          <span className="font-mono font-bold text-slate-900">
                            {ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET" ||
                            ticket.currentDecision?.shiftPayableOverrideZero ||
                            ticket.currentDecision?.effectiveRecordedOtMinutes === 0 ||
                            ticket.currentDecision?.recordedOtMinutes === 0
                              ? "0 phút"
                              : "Chưa đối soát"}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600">
                        Chưa có kết quả hậu kiểm · Hoàn tất Bước 1 để hệ thống đối chiếu giờ thực tế
                        với Giờ công chuẩn.
                      </div>
                    )}
                    {ticket.items.length > 0 && ticket.status === "PENDING" && (
                      <div className="pt-2 border-t border-slate-100 space-y-2">
                        <p className="text-[11px] font-bold text-slate-700">
                          Hạng mục ghi nhận ban đầu ({ticket.items.length})
                        </p>
                        <div className="space-y-1.5">
                          {ticket.items.map((item) => (
                            <div
                              key={item.itemId}
                              className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 flex items-start justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900">
                                  {formatTicketItemTitle(item.title)}
                                </p>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  {formatTicketItemSummary(
                                    item.summary,
                                    item.submissionMode ?? ticket.exceptionClaim.submissionMode
                                  )}
                                </p>
                              </div>
                              <span className="text-[10px] font-bold text-amber-700 shrink-0">
                                {TICKET_STATUS_META[item.status].label}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* SC14-R31-F01 / F02 / UI02 & §6: Explicit Validation Failure Banner for Invalid Baseline Date or Reversed Candidate Range */}
                    {hasInvalidAdhocRange && (
                      <div
                        role="alert"
                        className="rounded-xl bg-red-50 border border-red-200 p-3 text-[11px] text-red-900 space-y-2"
                      >
                        <p className="font-bold flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                          <span>{ADHOC_INVALID_CANDIDATE_RANGE_MESSAGE}</span>
                        </p>
                        {adhocReadiness?.standardRangeStatus === "INVALID_WORK_DATE" &&
                          adhocReadiness.blockerMessage && (
                            <p className="leading-relaxed">{adhocReadiness.blockerMessage}</p>
                          )}
                        {ticket.status === "PENDING" && eligibility.canSetupAndPostAudit && (
                          <button
                            type="button"
                            onClick={() => setShowAdhocStep1Modal(true)}
                            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white font-bold text-[11px] transition-colors"
                          >
                            Cập nhật lại giờ công chuẩn (B1)
                          </button>
                        )}
                      </div>
                    )}

                    {/* SC14-R31-F03: Explicit Missing Official Endpoint Guard Banner after REJECT_MISSING_OUT */}
                    {ticket.status === "PENDING" &&
                      !hasInvalidAdhocRange &&
                      hasRejectedMissingOutEndpoint && (
                        <div
                          role="alert"
                          className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-[11px] text-amber-950 space-y-1"
                        >
                          <p className="font-bold flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                            <span>Chưa đủ mốc giờ kết thúc chính thức hợp lệ để duyệt công</span>
                          </p>
                          <p className="leading-relaxed">
                            Chưa xác định được giờ ra hợp lệ. Phiếu cha vẫn giữ trạng thái{" "}
                            <strong>Chờ duyệt</strong> và không tự động chuyển Không tính công ca.
                            Vui lòng hợp thức hóa giờ ra khi có bằng chứng phù hợp hoặc chọn{" "}
                            <strong>Từ chối toàn bộ công ca</strong> ở thanh tác vụ bên dưới.
                          </p>
                        </div>
                      )}

                    {/* Official Time vs Payable Calculation Boundaries */}
                    {(() => {
                      const isRejectedParent = ticket.status === "REJECTED";
                      const isRejectFull =
                        ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET" ||
                        Boolean(ticket.currentDecision?.shiftPayableOverrideZero);
                      const isApprovedParent = ticket.status === "APPROVED";
                      const hasExplicitZeroLegacyEffective =
                        ticket.currentDecision?.effectiveEvidenceAdjustmentMinutes === 0 ||
                        ev.effectiveEvidenceAdjustmentMinutes === 0;
                      const effectiveAdjMins = isRejectedParent
                        ? 0
                        : isApprovedParent
                        ? ticket.currentDecision?.effectiveEvidenceAdjustmentMinutes ??
                          ev.effectiveEvidenceAdjustmentMinutes ??
                          ev.committedEvidenceAdjustmentMinutes ??
                          0
                        : ev.stagedEvidenceAdjustmentMinutes ?? 0;
                      const effectiveOtMins = isRejectedParent
                        ? 0
                        : isApprovedParent
                        ? ticket.currentDecision?.effectiveRecordedOtMinutes ??
                          ticket.currentDecision?.recordedOtMinutes ??
                          ev.effectiveRecordedOtMinutes ??
                          ev.recordedOtMinutes ??
                          0
                        : ev.recordedOtMinutes ?? 0;

                      const missingOutItemForSummary = evalItems.find(
                        (it) =>
                          it.direction === "OUT" &&
                          (it.itemType === "EMBEDDED_MISSING_OUT" || it.itemType === "MISSING_OUT")
                      );
                      const stagedRecon =
                        missingOutItemForSummary?.itemDecision?.decisionType ===
                        "REGULARIZE_MISSING_OUT"
                          ? missingOutItemForSummary.itemDecision.reconciliation ?? null
                          : null;
                      const isPendingStagedRegularizedOut =
                        ticket.status === "PENDING" && Boolean(ev.resolvedApprovedOutDisplay);
                      const isPendingUnresolvedMissingOut =
                        ticket.status === "PENDING" &&
                        !ev.resolvedApprovedOutDisplay &&
                        !ev.officialOutIso;
                      const officialInMs = ev.officialInIso ? Date.parse(ev.officialInIso) : NaN;
                      const officialOutIsoResolved =
                        !isRejectedParent && ev.resolvedApprovedOutIso
                          ? ev.resolvedApprovedOutIso
                          : ev.officialOutIso;
                      const officialOutMs = officialOutIsoResolved
                        ? Date.parse(officialOutIsoResolved)
                        : NaN;
                      const officialDurationMins =
                        !Number.isNaN(officialInMs) &&
                        !Number.isNaN(officialOutMs) &&
                        officialOutMs > officialInMs
                          ? Math.round((officialOutMs - officialInMs) / 60_000)
                          : null;

                      return (
                        <div className="rounded-xl bg-[#F0F6FA] border border-[#558BAD]/30 p-3 space-y-2 text-[11px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900">
                              {isRejectedParent
                                ? "Tổng hợp chấm công & Hiệu lực tính công"
                                : isPendingStagedRegularizedOut
                                ? "Giờ chấm công đề xuất & Mốc tính công tạm tính"
                                : "Đối chiếu giờ chấm công chính thức & Mốc tính công tạm tính"}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-0.5">
                              <span className="text-[10px] font-bold text-slate-500 block">
                                {isPendingStagedRegularizedOut
                                  ? "Giờ chấm công đề xuất"
                                  : isApprovedParent && ev.resolvedApprovedOutDisplay
                                  ? "Khoảng giờ chấm công chính thức"
                                  : "Giờ chính thức (Bảo toàn thực tế)"}
                              </span>
                              <span className="font-mono font-bold text-slate-900 block">
                                Vào: {ev.officialInDisplay}
                              </span>
                              <span className="font-mono font-bold text-slate-900 block">
                                Ra:{" "}
                                {isPendingUnresolvedMissingOut
                                  ? "Chưa xác định"
                                  : isPendingStagedRegularizedOut
                                  ? `${ev.resolvedApprovedOutDisplay} (Đề xuất)`
                                  : !isRejectedParent && ev.resolvedApprovedOutDisplay
                                  ? `${ev.resolvedApprovedOutDisplay} (Đã hợp thức hóa)`
                                  : ev.officialOutDisplay}
                              </span>
                            </div>
                            <div
                              className={cn(
                                "bg-white border rounded-xl p-2.5 space-y-0.5",
                                isRejectedParent
                                  ? "border-slate-200"
                                  : hasInvalidAdhocRange
                                  ? "border-red-300"
                                  : "border-[#558BAD]/30"
                              )}
                            >
                              <span
                                className={cn(
                                  "text-[10px] font-bold block",
                                  isRejectedParent
                                    ? "text-slate-500"
                                    : hasInvalidAdhocRange
                                    ? "text-red-700"
                                    : "text-[#446E8A]"
                                )}
                              >
                                {isRejectedParent
                                  ? "Mốc đối soát trước đó"
                                  : "Mốc tính công tạm tính"}
                              </span>
                              {isPendingUnresolvedMissingOut ? (
                                <span className="font-semibold text-amber-800 block pt-1">
                                  Chưa đủ mốc để tính
                                </span>
                              ) : (
                                <>
                                  <span
                                    className={cn(
                                      "font-mono font-bold block",
                                      isRejectedParent ? "text-slate-600" : "text-slate-900"
                                    )}
                                  >
                                    Từ: {ev.payableStartCandidateDisplay}
                                  </span>
                                  <span
                                    className={cn(
                                      "font-mono font-bold block",
                                      isRejectedParent ? "text-slate-600" : "text-slate-900"
                                    )}
                                  >
                                    Đến: {ev.payableEndCandidateDisplay}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          {isPendingStagedRegularizedOut && (
                            <p className="text-[10px] font-semibold text-[#446E8A] bg-white/80 border border-[#558BAD]/25 rounded-lg px-2.5 py-1.5 leading-snug">
                              Đã xét duyệt hạng mục — Giờ ra hợp thức hóa chỉ có hiệu lực sau khi
                              Duyệt chốt công.
                            </p>
                          )}

                          {ticket.rawAttendanceFacts.systemClosedAt && (
                            <div className="rounded-lg bg-white/80 border border-amber-200/80 px-2.5 py-2 space-y-1">
                              <div className="flex justify-between items-center gap-2">
                                <span className="text-slate-600">
                                  Mốc hệ thống tự đóng (Đóng vận hành)
                                </span>
                                <span className="font-mono font-bold text-amber-800">
                                  {ticket.rawAttendanceFacts.systemClosedAt}
                                </span>
                              </div>
                              <div className="flex justify-between items-center gap-2">
                                <span className="text-slate-600">Giờ ra thực tế (Raw Out)</span>
                                <span className="font-mono font-semibold text-slate-800">
                                  {rawOutRecorded
                                    ? ticket.rawAttendanceFacts.rawActualOutTime
                                    : "Chưa ghi nhận"}
                                </span>
                              </div>
                              <div className="flex justify-between items-center gap-2">
                                <span className="text-slate-600">
                                  {isApprovedParent
                                    ? "Giờ ra đã hợp thức hóa"
                                    : "Giờ ra đề xuất hợp thức hóa"}
                                </span>
                                <span className="font-mono font-bold text-[#446E8A]">
                                  {!isRejectedParent && ev.resolvedApprovedOutDisplay
                                    ? ev.resolvedApprovedOutDisplay
                                    : isPendingUnresolvedMissingOut
                                    ? "Chưa xác định"
                                    : "Không ghi nhận"}
                                </span>
                              </div>
                              {isApprovedParent &&
                                ev.resolvedApprovedOutDisplay &&
                                officialDurationMins !== null && (
                                  <div className="flex justify-between items-center gap-2 pt-1 border-t border-amber-100">
                                    <span className="text-slate-600">
                                      Thời lượng chấm công chính thức
                                    </span>
                                    <span className="font-mono font-bold text-slate-900">
                                      {formatDurationWithTotalMinutes(officialDurationMins)}
                                    </span>
                                  </div>
                                )}
                            </div>
                          )}

                          {/* Compact BD-SC15-03 Reconciliation Readback (Staged or Finalized) */}
                          {!isRejectedParent && stagedRecon?.required && (
                            <div className="rounded-lg bg-amber-50 border border-amber-300 px-2.5 py-2 space-y-1 text-[10px] text-amber-950">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-amber-900">
                                  Đã đối soát giờ ra
                                </span>
                                <span className="font-semibold text-amber-800">
                                  {isApprovedParent ? "Đã chốt" : "Đã lưu tạm (B2)"}
                                </span>
                              </div>
                              {stagedRecon.exceedsSystemClosedAt &&
                                stagedRecon.closureOverrunMinutes !== null && (
                                  <p>
                                    Vượt mốc tự đóng ca:{" "}
                                    <strong>
                                      {formatDurationWithTotalMinutes(
                                        stagedRecon.closureOverrunMinutes
                                      )}
                                    </strong>
                                  </p>
                                )}
                              {stagedRecon.overlapsStandardShiftSchedule &&
                                stagedRecon.scheduleOverlapMinutes !== null && (
                                  <p>
                                    Giao với lịch ca tiêu chuẩn:{" "}
                                    <strong>
                                      {formatDurationWithTotalMinutes(
                                        stagedRecon.scheduleOverlapMinutes
                                      )}
                                    </strong>
                                    {stagedRecon.referenceShiftWindowDisplay
                                      ? ` (${stagedRecon.referenceShiftWindowDisplay})`
                                      : ""}
                                  </p>
                                )}
                              <p className="leading-snug">
                                <strong>Lý do đối soát:</strong> {stagedRecon.reconciliationReason}
                              </p>
                            </div>
                          )}

                          {!isRejectedParent &&
                            !hasInvalidAdhocRange &&
                            ev.candidatePayableIntervalMinutes !== null && (
                              <div className="flex justify-between items-center gap-2 pt-1 border-t border-[#558BAD]/20">
                                <span className="text-slate-600">
                                  Thời lượng tính công tạm tính
                                </span>
                                <span className="font-mono font-bold text-[#446E8A]">
                                  {ev.candidatePayableIntervalMinutes} phút
                                </span>
                              </div>
                            )}

                          {isRejectedParent ? (
                            <div className="space-y-1.5 pt-1.5 border-t border-[#558BAD]/20">
                              <div className="flex justify-between items-center gap-2">
                                <span className="text-slate-600">Giờ vào thực tế</span>
                                <span className="font-mono font-bold text-slate-900">
                                  {rawInRecorded
                                    ? ticket.rawAttendanceFacts.rawActualInTime
                                    : "Chưa ghi nhận"}
                                </span>
                              </div>
                              <div className="flex justify-between items-center gap-2">
                                <span className="text-slate-600">Giờ ra thực tế</span>
                                <span className="font-mono font-bold text-slate-900">
                                  {rawOutRecorded
                                    ? ticket.rawAttendanceFacts.rawActualOutTime
                                    : "Chưa ghi nhận"}
                                </span>
                              </div>
                              <div className="flex justify-between items-center gap-2">
                                <span className="text-slate-600">Thời lượng chấm công thực tế</span>
                                <span className="font-mono font-semibold text-slate-800">
                                  {rawActualElapsed
                                    ? formatHoursMinutesVietnamese(rawActualElapsed.minutes)
                                    : "Chưa đủ mốc"}
                                </span>
                              </div>
                              {adhocCtx?.adhocSubtype === "STANDARD_OVERLAP" && isRejectFull && (
                                <p className="text-[10px] text-slate-600 leading-snug">
                                  Phạm vi từ chối: Chỉ áp dụng cho Ca đột xuất A (Ca tiêu chuẩn B
                                  được giữ nguyên độc lập).
                                </p>
                              )}
                              <div className="flex justify-between items-start gap-2 pt-1 border-t border-[#558BAD]/15">
                                <span className="text-slate-600 shrink-0">Giờ công cuối cùng</span>
                                <span
                                  className={cn(
                                    "font-bold text-right",
                                    isRejectFull ? "text-red-700" : "text-slate-800"
                                  )}
                                >
                                  {isRejectFull
                                    ? "0 giờ — Không tính công ca"
                                    : "Chưa xác nhận — Bản ghi lịch sử từ chối yêu cầu ca bổ sung"}
                                </span>
                              </div>
                              <div className="flex justify-between items-center gap-2">
                                <span className="text-slate-600">
                                  Điều chỉnh công có hiệu lực
                                </span>
                                <span className="font-mono font-bold text-slate-900">
                                  {isRejectFull || hasExplicitZeroLegacyEffective
                                    ? "0 phút"
                                    : "Chưa đối soát"}
                                </span>
                              </div>
                              <div className="flex justify-between items-center gap-2">
                                <span className="text-slate-600">OT có hiệu lực thuộc ca</span>
                                <span className="font-mono font-bold text-slate-900">
                                  {isRejectFull || hasExplicitZeroLegacyEffective
                                    ? "0 phút"
                                    : "Chưa đối soát"}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="flex justify-between items-center gap-2">
                                <span className="text-slate-600">
                                  {isApprovedParent
                                    ? "Điều chỉnh công có hiệu lực"
                                    : "Điều chỉnh công ngoại lệ (tạm tính)"}
                                </span>
                                <span
                                  className={cn(
                                    "font-mono font-bold",
                                    effectiveAdjMins > 0 ? "text-emerald-700" : "text-slate-800"
                                  )}
                                >
                                  {effectiveAdjMins > 0 ? `+${effectiveAdjMins} phút` : "0 phút"}
                                </span>
                              </div>
                              {(effectiveOtMins > 0 || (ev.eligibleOtMinutes ?? 0) > 0 || isApprovedParent) && (
                                <div className="flex justify-between items-center gap-2">
                                  <span className="text-slate-600">
                                    {isApprovedParent
                                      ? "OT có hiệu lực thuộc ca"
                                      : "OT dự kiến ghi nhận (tạm tính)"}
                                  </span>
                                  <span
                                    className={cn(
                                      "font-mono font-bold",
                                      effectiveOtMins > 0 ? "text-emerald-700" : "text-slate-800"
                                    )}
                                  >
                                    {effectiveOtMins} phút
                                  </span>
                                </div>
                              )}
                              <div className="flex justify-between items-start gap-2">
                                <span className="text-slate-600 shrink-0">Giờ công cuối cùng</span>
                                <span
                                  className={cn(
                                    "font-semibold text-right",
                                    hasInvalidAdhocRange ? "text-red-700" : "text-amber-800"
                                  )}
                                >
                                  {hasInvalidAdhocRange
                                    ? ADHOC_INVALID_CANDIDATE_RANGE_MESSAGE
                                    : hasRejectedMissingOutEndpoint && ticket.status === "PENDING"
                                    ? "Chưa đủ mốc giờ kết thúc hợp lệ"
                                    : "Chờ hệ thống tính công xác nhận"}
                                </span>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })()}

                    {/* Case A Zero-Exception vs Generated Step 2 Items */}
                    {ev.hasZeroExceptions ? (
                      ticket.status === "PENDING" && !hasInvalidAdhocRange ? (
                        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-emerald-950 space-y-1">
                          <p className="font-bold flex items-center gap-1.5 text-xs">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>Không có ngoại lệ cần xử lý</span>
                          </p>
                          <p className="text-[11px] leading-relaxed">
                            {ev.inOutcome.classification === "EARLY_IN" &&
                            ev.inOutcome.thresholdStatus === "BEYOND"
                              ? "Nhân viên chấm vào sớm hơn giờ chuẩn nhưng không phát sinh hạng mục vi phạm; mốc bắt đầu tính công đã được neo tại Giờ bắt đầu ca chuẩn. Hãy nhấn Duyệt chốt công (B2) bên dưới để hoàn tất."
                              : "Tất cả mốc chấm công đều hợp lệ trong ngưỡng quy định. Hãy nhấn Duyệt chốt công (B2) ở thanh tác vụ bên dưới để hoàn tất duyệt Ticket."}
                          </p>
                        </div>
                      ) : null
                    ) : (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-bold text-slate-900">
                            Hạng mục hậu kiểm phát sinh ({evalItems.length})
                          </p>
                          <span className="text-[10px] font-semibold text-[#446E8A]">
                            Xử lý độc lập từng hạng mục
                          </span>
                        </div>

                        {evalItems.map((item) => {
                          const situation = item.submissionSituation ?? "NO_SUBMISSION";
                          const isMissingItem =
                            item.itemType === "MISSING_IN" ||
                            item.itemType === "MISSING_OUT" ||
                            item.itemType === "EMBEDDED_MISSING_OUT";
                          const isOtItem = item.itemType === "LATE_OUT_OT";
                          const itemGate = resolveAdhocItemEvidenceGate(item, ticket.id);
                          const evAdjCheck =
                            !isOtItem && !isMissingItem && situation === "EVIDENCE_EXCEPTION"
                              ? resolveAdhocItemEvidenceAdjustment(item)
                              : null;
                          const nonMatchingSubmittedEv = resolveAdhocNonMatchingSubmittedEvidence({
                            ticket,
                            item,
                            baseline,
                          });
                          const itemSnap = item.submittedSnapshot ?? null;
                          const itemAttachments = itemSnap?.attachments ?? [];
                          const dec = item.itemDecision;
                          const isDecided = Boolean(dec && dec.decisionType !== "PENDING");
                          const isAffirmativePriorDecision = Boolean(
                            dec &&
                              (dec.decisionType === "APPROVE_EXPLANATION" ||
                                dec.decisionType === "OT_APPROVED" ||
                                dec.decisionType === "REGULARIZE_MISSING_OUT" ||
                                dec.decisionType === "APPROVE_VIOLATION_ONLY")
                          );
                          const isSuppressedByParent = Boolean(dec?.suppressedByDecisionCode);
                          const showInactiveItemBadge =
                            (isSuppressedByParent && isAffirmativePriorDecision) ||
                            (!isDecided && ticket.status === "REJECTED");
                          const canDecideItem =
                            ticket.status === "PENDING" &&
                            eligibility.canSetupAndPostAudit &&
                            !eligibility.adhocLifecycleBlocked &&
                            !eligibility.adhocPolicyUnverifiedBlocked;
                          const blockedNoSub =
                            situation === "NO_SUBMISSION" &&
                            adhocPolicyConfig.unsubmittedItemAuthority === "UNAVAILABLE_BLOCKED";
                          const itemErr = adhocItemErrors[item.itemId];

                          return (
                            <div
                              key={item.itemId}
                              className="rounded-xl bg-white border border-slate-200 p-3 space-y-2.5 text-[11px]"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-bold text-slate-900 text-xs">{item.title}</p>
                                  <p className="text-slate-600 mt-0.5 leading-snug">
                                    {item.summary}
                                  </p>
                                </div>
                                <span
                                  className={cn(
                                    "text-[10px] font-bold shrink-0 px-2 py-0.5 rounded border",
                                    showInactiveItemBadge
                                      ? "bg-slate-100 text-slate-700 border-slate-300"
                                      : dec?.isViolationOnlyAdjudication && item.status === "APPROVED"
                                      ? "bg-slate-100 text-slate-800 border-slate-300"
                                      : item.status === "APPROVED"
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                      : item.status === "REJECTED"
                                      ? "bg-red-50 text-red-700 border-red-200"
                                      : "bg-amber-50 text-amber-800 border-amber-200"
                                  )}
                                >
                                  {showInactiveItemBadge
                                    ? "Không còn hiệu lực"
                                    : dec?.isViolationOnlyAdjudication && item.status === "APPROVED"
                                    ? "Đã ghi nhận"
                                    : TICKET_STATUS_META[item.status].label}
                                </span>
                              </div>

                              {/* Authentic Submission Situation (BD-02 & Option E2.2 §11 & BD-SC15-02 §9.3 — NO fabrication!) */}
                              <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2.5 space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-slate-700">
                                    {isMissingItem
                                      ? "Bằng chứng hợp thức hóa giờ chấm ra"
                                      : "Tình trạng giải trình hạng mục"}
                                  </span>
                                  <span
                                    className={cn(
                                      "font-semibold text-right",
                                      situation === "EVIDENCE_EXCEPTION"
                                        ? isMissingItem && !itemGate.isEvidenceEligible
                                          ? "text-amber-800"
                                          : "text-[#446E8A]"
                                        : situation === "REASON_ONLY"
                                        ? "text-slate-700"
                                        : "text-amber-800"
                                    )}
                                  >
                                    {isMissingItem
                                      ? situation === "EVIDENCE_EXCEPTION"
                                        ? itemGate.isEvidenceEligible
                                          ? "Ngoại lệ có bằng chứng hợp lệ"
                                          : "Bằng chứng chưa đủ điều kiện"
                                        : situation === "REASON_ONLY"
                                        ? "Chỉ giải trình"
                                        : nonMatchingSubmittedEv?.hasNonMatchingSubmission
                                        ? nonMatchingSubmittedEv.statusLabel
                                        : "Chưa nộp giải trình / bằng chứng"
                                      : situation === "EVIDENCE_EXCEPTION"
                                      ? "Ngoại lệ có bằng chứng"
                                      : situation === "REASON_ONLY"
                                      ? "Chỉ giải trình"
                                      : nonMatchingSubmittedEv?.hasNonMatchingSubmission
                                      ? nonMatchingSubmittedEv.statusLabel
                                      : "Chưa có giải trình / bằng chứng"}
                                  </span>
                                </div>

                                {situation === "NO_SUBMISSION" ? (
                                  nonMatchingSubmittedEv?.hasNonMatchingSubmission ? (
                                    <div className="space-y-1">
                                      <p className="text-amber-900 leading-snug">
                                        {nonMatchingSubmittedEv.detailMessage}
                                      </p>
                                      {nonMatchingSubmittedEv.fileNames.length > 0 && (
                                        <p className="text-[10px] text-slate-600 font-mono truncate">
                                          Tệp gốc bảo toàn:{" "}
                                          {nonMatchingSubmittedEv.fileNames.join(", ")}
                                        </p>
                                      )}
                                    </div>
                                  ) : (
                                    <p className="text-slate-600 leading-snug">
                                      Chưa có giải trình / bằng chứng cấp hạng mục (không tự sao chép
                                      lý do ca đột xuất gốc).
                                    </p>
                                  )
                                ) : (
                                  <>
                                    {item.reason && (
                                      <p className="text-slate-800 leading-snug">
                                        <strong>Giải trình:</strong> {item.reason}
                                      </p>
                                    )}
                                    {item.claimedAdjustmentSummary && (
                                      <p className="text-slate-600">
                                        {item.claimedAdjustmentSummary}
                                      </p>
                                    )}
                                    {evAdjCheck && (
                                      <p
                                        className={cn(
                                          "font-medium leading-snug",
                                          evAdjCheck.ok ? "text-emerald-800" : "text-amber-800"
                                        )}
                                      >
                                        {evAdjCheck.ok === true
                                          ? `Đủ điều kiện bằng chứng hợp lệ · Điều chỉnh công ngoại lệ khi duyệt: +${evAdjCheck.authorizedMinutes} phút (giữ nguyên giờ thực tế).`
                                          : evAdjCheck.message}
                                      </p>
                                    )}
                                    {itemAttachments.length > 0 && (
                                      <div className="pt-1 space-y-1">
                                        {itemAttachments.map((att) => (
                                          <button
                                            key={att.localId}
                                            type="button"
                                            onClick={() => setPreviewAttachment(att)}
                                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-[#558BAD] flex items-center justify-between gap-2 text-left"
                                          >
                                            <span className="flex items-center gap-1.5 min-w-0 font-medium text-slate-800 truncate">
                                              <Paperclip className="w-3.5 h-3.5 text-[#558BAD] shrink-0" />
                                              <span className="truncate">{att.fileName}</span>
                                            </span>
                                            <span className="text-[#558BAD] font-semibold shrink-0">
                                              Xem
                                            </span>
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>

                              {/* Current / Historical Item Decision Readback (Option E2.2 §8.5 & §9.3) */}
                              {isDecided && dec && (() => {
                                const priorEvAdj =
                                  dec.stagedEvidenceAdjustmentMinutes ??
                                  dec.payableAdjustmentMinutes ??
                                  0;
                                const priorOtMins = dec.recordedOtMinutes ?? 0;

                                if (dec.suppressedByDecisionCode) {
                                  const historicalDecisionText =
                                    dec.decisionType === "OT_APPROVED"
                                      ? `Có tính OT (${priorOtMins} phút).`
                                      : dec.decisionType === "OT_REJECTED"
                                      ? "Không tính OT (0 phút)."
                                      : dec.decisionType === "REGULARIZE_MISSING_OUT"
                                      ? `Hợp thức hóa giờ chấm ra (${dec.approvedOutDisplay || "Không rõ"}).`
                                      : dec.decisionType === "REJECT_MISSING_OUT"
                                      ? "Từ chối hợp thức hóa giờ chấm ra."
                                      : dec.decisionType === "APPROVE_VIOLATION_ONLY"
                                      ? "Ghi nhận vi phạm (chưa có giải trình · 0 phút điều chỉnh)."
                                      : dec.decisionType === "APPROVE_EXPLANATION"
                                      ? situation === "EVIDENCE_EXCEPTION"
                                        ? `Duyệt ngoại lệ có bằng chứng (+${priorEvAdj} phút).`
                                        : "Duyệt giải trình (0 phút điều chỉnh)."
                                      : situation === "EVIDENCE_EXCEPTION"
                                      ? "Từ chối ngoại lệ (0 phút điều chỉnh)."
                                      : "Từ chối giải trình (0 phút điều chỉnh).";

                                  const invalidationMessage =
                                    dec.suppressedByDecisionCode === "REJECT_DEVIATION_ONLY"
                                      ? isAffirmativePriorDecision
                                        ? "Không còn hiệu lực do yêu cầu ghi nhận ca bổ sung đã bị từ chối."
                                        : "Bản ghi lịch sử từ chối yêu cầu ghi nhận ca bổ sung; không phát sinh điều chỉnh công."
                                      : isAffirmativePriorDecision
                                      ? "Không còn hiệu lực tính công do toàn bộ công ca đã bị từ chối."
                                      : "Toàn bộ công ca đã bị từ chối; không phát sinh điều chỉnh công.";

                                  const effectiveContributionText = isOtItem
                                    ? "OT có hiệu lực thuộc ca: 0 phút."
                                    : isMissingItem
                                    ? "Giờ ra bổ sung hiệu lực: Không ghi nhận."
                                    : "Điều chỉnh công có hiệu lực: 0 phút.";

                                  return (
                                    <div className="rounded-lg bg-slate-50 border border-slate-300 px-2.5 py-2 space-y-0.5">
                                      <p className="font-bold text-slate-900">
                                        Quyết định trước đó: {historicalDecisionText}
                                      </p>
                                      <p className="text-[11px] font-semibold text-red-700 leading-snug">
                                        {invalidationMessage}
                                      </p>
                                      <p className="text-[10px] font-medium text-slate-700">
                                        {effectiveContributionText}
                                      </p>
                                      {dec.decidedBy && (
                                        <p className="text-[10px] text-slate-500">
                                          {dec.decidedBy} · {dec.decidedAt}
                                        </p>
                                      )}
                                    </div>
                                  );
                                }

                                const pendingHeadline =
                                  dec.decisionType === "OT_APPROVED"
                                    ? `Đã chọn: Có tính OT (${priorOtMins} phút)`
                                    : dec.decisionType === "OT_REJECTED"
                                    ? "Đã chọn: Không tính OT (0 phút)"
                                    : dec.decisionType === "REGULARIZE_MISSING_OUT"
                                    ? `Đã chọn: Hợp thức hóa giờ chấm ra (${dec.approvedOutDisplay})`
                                    : dec.decisionType === "REJECT_MISSING_OUT"
                                    ? "Đã chọn: Từ chối hợp thức hóa giờ chấm ra"
                                    : dec.decisionType === "APPROVE_VIOLATION_ONLY"
                                    ? "Đã chọn: Ghi nhận vi phạm (chưa có giải trình · 0 phút điều chỉnh)"
                                    : dec.decisionType === "APPROVE_EXPLANATION"
                                    ? situation === "EVIDENCE_EXCEPTION"
                                      ? "Đã chọn duyệt ngoại lệ — Chờ duyệt chốt công"
                                      : "Đã chọn duyệt giải trình — 0 phút điều chỉnh"
                                    : situation === "EVIDENCE_EXCEPTION"
                                    ? "Đã chọn từ chối ngoại lệ — 0 phút điều chỉnh"
                                    : "Đã chọn từ chối giải trình — 0 phút điều chỉnh";

                                const committedHeadline =
                                  dec.decisionType === "OT_APPROVED"
                                    ? `Đã chốt: Có tính OT (${priorOtMins} phút)`
                                    : dec.decisionType === "OT_REJECTED"
                                    ? "Đã chốt: Không tính OT (0 phút)"
                                    : dec.decisionType === "REGULARIZE_MISSING_OUT"
                                    ? `Đã chốt: Hợp thức hóa giờ chấm ra (${dec.approvedOutDisplay})`
                                    : dec.decisionType === "REJECT_MISSING_OUT"
                                    ? "Đã chốt: Từ chối hợp thức hóa giờ chấm ra"
                                    : dec.decisionType === "APPROVE_VIOLATION_ONLY"
                                    ? "Đã chốt: Ghi nhận vi phạm (chưa có giải trình · 0 phút điều chỉnh)"
                                    : dec.decisionType === "APPROVE_EXPLANATION"
                                    ? situation === "EVIDENCE_EXCEPTION"
                                      ? `Đã chốt: Duyệt ngoại lệ có bằng chứng (+${priorEvAdj} phút điều chỉnh công ngoại lệ)`
                                      : "Đã chốt: Duyệt giải trình (0 phút điều chỉnh)"
                                    : situation === "EVIDENCE_EXCEPTION"
                                    ? "Đã chốt: Từ chối ngoại lệ (0 phút điều chỉnh)"
                                    : "Đã chốt: Từ chối giải trình (0 phút điều chỉnh)";

                                return (
                                  <div className="rounded-lg bg-[#F0F6FA] border border-[#558BAD]/25 px-2.5 py-2 space-y-0.5">
                                    <p className="font-bold text-slate-900">
                                      {ticket.status === "APPROVED"
                                        ? committedHeadline
                                        : pendingHeadline}
                                    </p>
                                    {ticket.status === "PENDING" && (
                                      <p className="text-[10px] text-[#446E8A] font-medium">
                                        {dec.decisionType === "REJECT_MISSING_OUT"
                                          ? "Chưa xác định được giờ ra hợp lệ. Vui lòng hợp thức hóa giờ ra khi có bằng chứng phù hợp hoặc chọn Từ chối toàn bộ công ca."
                                          : dec.decisionType === "REGULARIZE_MISSING_OUT"
                                          ? "Đã xét duyệt hạng mục — Giờ ra hợp thức hóa chỉ có hiệu lực sau khi Duyệt chốt công."
                                          : dec.decisionType === "APPROVE_EXPLANATION" &&
                                            situation === "EVIDENCE_EXCEPTION"
                                          ? `Tạm tính +${priorEvAdj} phút điều chỉnh công ngoại lệ — Chỉ có hiệu lực khi Duyệt chốt công (B2).`
                                          : dec.decisionType === "REJECT_EXPLANATION"
                                          ? "Không từ chối phiếu ca đột xuất — Nhấn Duyệt chốt công (B2) để ghi nhận phần công hợp lệ của ca."
                                          : "Đang tạm tính — Chỉ có hiệu lực khi Duyệt chốt công (B2)."}
                                      </p>
                                    )}
                                    {dec.reconciliation?.required && (
                                      <div className="mt-1 pt-1 border-t border-[#558BAD]/20 text-[10px] text-amber-900 space-y-0.5">
                                        <p className="font-bold">
                                          Đã đối soát giờ ra vượt mốc tự đóng ca
                                        </p>
                                        <p className="leading-snug">
                                          Lý do đối soát: {dec.reconciliation.reconciliationReason}
                                        </p>
                                      </div>
                                    )}
                                    {dec.decidedBy && (
                                      <p className="text-[10px] text-slate-600">
                                        {dec.decidedBy} · {dec.decidedAt}
                                      </p>
                                    )}
                                  </div>
                                );
                              })()}

                              {/* Interactive Item Controls when PENDING */}
                              {canDecideItem && (
                                <div className="space-y-2 pt-1 border-t border-slate-100">
                                  {blockedNoSub ? (
                                    <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-2 text-amber-900 font-medium">
                                      Hạng mục chưa có giải trình / bằng chứng cấp hạng mục và chính
                                      sách hiện tại chưa cho phép ghi nhận trực tiếp. Bạn vẫn có thể
                                      điều chỉnh lại Giờ công chuẩn ở Bước 1 nếu cần.
                                    </div>
                                  ) : isOtItem ? (
                                    <div className="grid grid-cols-2 gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleAdhocItemDecide({
                                            itemId: item.itemId,
                                            decisionType: "OT_APPROVED",
                                          })
                                        }
                                        className={cn(
                                          "min-h-[42px] px-2.5 py-2 rounded-xl border font-bold transition-colors",
                                          dec?.decisionType === "OT_APPROVED"
                                            ? "bg-emerald-600 text-white border-emerald-600"
                                            : "bg-white text-slate-800 border-slate-200 hover:bg-emerald-50"
                                        )}
                                      >
                                        Có tính OT (
                                        {item.eligibleOtMinutes ?? ev.eligibleOtMinutes ?? 0}p)
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleAdhocItemDecide({
                                            itemId: item.itemId,
                                            decisionType: "OT_REJECTED",
                                          })
                                        }
                                        className={cn(
                                          "min-h-[42px] px-2.5 py-2 rounded-xl border font-bold transition-colors",
                                          dec?.decisionType === "OT_REJECTED"
                                            ? "bg-amber-600 text-white border-amber-600"
                                            : "bg-white text-slate-800 border-slate-200 hover:bg-amber-50"
                                        )}
                                      >
                                        Không tính OT (0p)
                                      </button>
                                    </div>
                                  ) : isMissingItem ? (
                                    /* SC14-R3-F08: Direction-safe Missing Out Evidence Gate */
                                    <div className="space-y-2">
                                      {itemGate.isUnsupportedMissingIn ? (
                                        <div className="rounded-lg bg-red-50 border border-red-200 px-2.5 py-2 text-red-900 font-medium">
                                          {itemGate.reason}
                                        </div>
                                      ) : itemGate.canRenderApprovedOutControls ? (
                                        <>
                                          <div className="grid grid-cols-2 gap-2">
                                            <div>
                                              <label className="block text-[10px] text-slate-500 mb-1">
                                                Ngày ra được duyệt
                                              </label>
                                              <input
                                                type="date"
                                                min={ticket.attendance.workDateIso}
                                                max={
                                                  addCalendarDaysIso(
                                                    ticket.attendance.workDateIso,
                                                    1
                                                  ) || undefined
                                                }
                                                value={
                                                  adhocMissingOutDates[item.itemId] ??
                                                  ticket.attendance.workDateIso ??
                                                  ""
                                                }
                                                onChange={(e) =>
                                                  setAdhocMissingOutDates((prev) => ({
                                                    ...prev,
                                                    [item.itemId]: e.target.value,
                                                  }))
                                                }
                                                className="w-full min-h-[38px] px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono"
                                              />
                                            </div>
                                            <div>
                                              <label className="block text-[10px] text-slate-500 mb-1">
                                                Giờ ra được duyệt
                                              </label>
                                              <input
                                                type="time"
                                                value={adhocMissingOutTimes[item.itemId] || ""}
                                                onChange={(e) =>
                                                  setAdhocMissingOutTimes((prev) => ({
                                                    ...prev,
                                                    [item.itemId]: e.target.value,
                                                  }))
                                                }
                                                className="w-full min-h-[38px] px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono"
                                              />
                                              </div>
                                            </div>
                                            {/* BD-SC15-03 Live Inline Reconciliation Warning before pressing Regularize */}
                                            {(() => {
                                              const liveOutDate =
                                                adhocMissingOutDates[item.itemId] ||
                                                ticket.attendance.workDateIso ||
                                                "";
                                              const liveOutTime =
                                                adhocMissingOutTimes[item.itemId] || "";
                                              if (!liveOutDate || !liveOutTime) return null;
                                              const liveEval =
                                                evaluateAdhocApprovedOutReconciliation({
                                                  ticket,
                                                  resolvedOfficialInIso: ev.officialInIso,
                                                  proposedApprovedOutIso: `${liveOutDate}T${liveOutTime}:00+07:00`,
                                                });
                                              if (!liveEval.reconciliationRequired) return null;
                                              return (
                                                <div
                                                  role="status"
                                                  className="rounded-lg bg-amber-50 border border-amber-300 px-2.5 py-2 text-[10px] text-amber-950 space-y-1"
                                                >
                                                  <p className="font-bold text-amber-900 flex items-center gap-1">
                                                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                                                    <span>Cần đối soát giờ chấm ra</span>
                                                  </p>
                                                  <p className="leading-snug">
                                                    {liveEval.inlineWarningMessage}
                                                  </p>
                                                  {liveEval.applicableConditionLabels.length > 0 && (
                                                    <p className="font-semibold text-amber-900">
                                                      {liveEval.applicableConditionLabels.join(
                                                        " · "
                                                      )}
                                                    </p>
                                                  )}
                                                </div>
                                              );
                                            })()}
                                            <div className="grid grid-cols-2 gap-2">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleAdhocItemDecide({
                                                  itemId: item.itemId,
                                                  decisionType: "REGULARIZE_MISSING_OUT",
                                                })
                                              }
                                              className={cn(
                                                "min-h-[40px] px-2.5 py-2 rounded-xl border font-bold transition-colors",
                                                dec?.decisionType === "REGULARIZE_MISSING_OUT"
                                                  ? "bg-emerald-600 text-white border-emerald-600"
                                                  : "bg-white text-slate-800 border-slate-200 hover:bg-emerald-50"
                                              )}
                                            >
                                              Hợp thức hóa giờ ra
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleAdhocItemDecide({
                                                  itemId: item.itemId,
                                                  decisionType: "REJECT_MISSING_OUT",
                                                })
                                              }
                                              className={cn(
                                                "min-h-[40px] px-2.5 py-2 rounded-xl border font-bold transition-colors",
                                                dec?.decisionType === "REJECT_MISSING_OUT"
                                                  ? "bg-red-600 text-white border-red-600"
                                                  : "bg-white text-slate-800 border-slate-200 hover:bg-red-50"
                                              )}
                                            >
                                              Từ chối hợp thức hóa giờ ra
                                            </button>
                                          </div>
                                        </>
                                      ) : (
                                        <div className="space-y-1.5">
                                          <p className="text-[10px] text-amber-800 leading-snug">
                                            {itemGate.reason ||
                                              "Chưa đủ điều kiện bằng chứng hợp lệ: không thể hợp thức hóa chiều chấm ra bị thiếu."}
                                          </p>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleAdhocItemDecide({
                                                itemId: item.itemId,
                                                decisionType: "REJECT_MISSING_OUT",
                                              })
                                            }
                                            className={cn(
                                              "w-full min-h-[40px] px-2.5 py-2 rounded-xl border font-bold transition-colors",
                                              dec?.decisionType === "REJECT_MISSING_OUT"
                                                ? "bg-red-600 text-white border-red-600"
                                                : "bg-white text-slate-800 border-slate-200 hover:bg-red-50"
                                            )}
                                          >
                                            Từ chối hợp thức hóa giờ ra
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  ) : situation === "NO_SUBMISSION" ? (
                                    /* UI-02: Single explicit violation-recording action on NO_SUBMISSION */
                                    <div className="space-y-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleAdhocItemDecide({
                                            itemId: item.itemId,
                                            decisionType: "APPROVE_VIOLATION_ONLY",
                                          })
                                        }
                                        className={cn(
                                          "w-full min-h-[42px] px-3 py-2 rounded-xl border font-bold transition-colors",
                                          dec?.decisionType === "APPROVE_VIOLATION_ONLY"
                                            ? "bg-emerald-600 text-white border-emerald-600"
                                            : "bg-white text-slate-800 border-slate-200 hover:bg-emerald-50"
                                        )}
                                      >
                                        Ghi nhận vi phạm (chưa có giải trình)
                                      </button>
                                      <p className="text-[10px] text-slate-500 leading-snug">
                                        Ghi nhận sai lệch vượt ngưỡng khi nhân viên chưa nộp giải
                                        trình cấp hạng mục · Điều chỉnh công ngoại lệ = 0 phút.
                                      </p>
                                    </div>
                                  ) : (
                                    <div className="grid grid-cols-2 gap-2">
                                      <button
                                        type="button"
                                        disabled={Boolean(evAdjCheck && !evAdjCheck.ok)}
                                        onClick={() =>
                                          handleAdhocItemDecide({
                                            itemId: item.itemId,
                                            decisionType: "APPROVE_EXPLANATION",
                                          })
                                        }
                                        className={cn(
                                          "min-h-[42px] px-2 py-2 rounded-xl border font-bold transition-colors disabled:opacity-45",
                                          dec?.decisionType === "APPROVE_EXPLANATION"
                                            ? "bg-emerald-600 text-white border-emerald-600"
                                            : "bg-white text-slate-800 border-slate-200 hover:bg-emerald-50"
                                        )}
                                      >
                                        {situation === "EVIDENCE_EXCEPTION"
                                          ? evAdjCheck?.ok === true
                                            ? `Duyệt ngoại lệ (+${evAdjCheck.authorizedMinutes}p)`
                                            : "Duyệt ngoại lệ"
                                          : "Duyệt giải trình (0p)"}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleAdhocItemDecide({
                                            itemId: item.itemId,
                                            decisionType: "REJECT_EXPLANATION",
                                          })
                                        }
                                        className={cn(
                                          "min-h-[42px] px-2 py-2 rounded-xl border font-bold transition-colors",
                                          dec?.decisionType === "REJECT_EXPLANATION"
                                            ? "bg-red-600 text-white border-red-600"
                                            : "bg-white text-slate-800 border-slate-200 hover:bg-red-50"
                                        )}
                                      >
                                        {situation === "EVIDENCE_EXCEPTION"
                                          ? "Từ chối ngoại lệ (0p)"
                                          : "Từ chối giải trình (0p)"}
                                      </button>
                                    </div>
                                  )}

                                  {!blockedNoSub && !itemGate.isUnsupportedMissingIn && (
                                    <input
                                      type="text"
                                      value={adhocItemNotes[item.itemId] || ""}
                                      onChange={(e) =>
                                        setAdhocItemNotes((prev) => ({
                                          ...prev,
                                          [item.itemId]: e.target.value,
                                        }))
                                      }
                                      placeholder="Ghi chú hạng mục (tùy chọn)..."
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#558BAD] outline-none text-[11px]"
                                    />
                                  )}

                                  {itemErr && (
                                    <p
                                      role="alert"
                                      className="text-[11px] font-semibold text-red-600"
                                    >
                                      {itemErr}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {inlineValidationError && (
                  <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-semibold text-red-700 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{inlineValidationError}</span>
                  </div>
                )}
              </section>
            </>
          );
        })()}

        {/* 5. STEP 2 — EXCEPTION DECISION FOCUS (Non-Ad-hoc tickets SC-01..SC-13, SC-16..SC-18 preserved 100%) */}
        {!isAdhocTicket && (
        <section className="bg-white border border-[#558BAD]/35 rounded-2xl p-4 space-y-3.5 text-xs shadow-xs">
          <div>
            <h3 className="text-sm font-bold text-[#375A72]">
              {isSc21AutoCancelled
                ? "Bước 2 · Kết quả xử lý Ticket"
                : ticket.violationType === "LATE_OUT_OT"
                ? "Xét thời gian làm thêm"
                : "Bước 2 · Xét ngoại lệ"}
            </h3>
          </div>

          {/* TYPES A & B: Late In & Early Out (renders BOTH sections when combined; threshold-aware on SC-22 F01) */}
          {(ticket.deviation?.lateMinutes || ticket.deviation?.earlyOutMinutes) && (() => {
            const lateItem = ticket.items.find((it) => it.itemType === "LATE_IN");
            const earlyItem = ticket.items.find((it) => it.itemType === "EARLY_OUT");
            const lateModeLabel = lateItem
              ? formatItemSubmissionModeLabel(lateItem, ticket.exceptionClaim.attachments)
              : null;
            const earlyModeLabel = earlyItem
              ? formatItemSubmissionModeLabel(earlyItem, ticket.exceptionClaim.attachments)
              : null;
            const isThresholdAware = Boolean(ticket.deviation?.thresholdPolicyProvenance);
            const lateEval =
              isThresholdAware && typeof ticket.deviation.lateMinutes === "number"
                ? evaluateDeviationThresholdStatus({
                    deviationMinutes: ticket.deviation.lateMinutes,
                    thresholdMinutes: ticket.deviation.lateInThresholdMinutes,
                    direction: "LATE_IN",
                  })
                : null;
            const earlyEval =
              isThresholdAware && typeof ticket.deviation.earlyOutMinutes === "number"
                ? evaluateDeviationThresholdStatus({
                    deviationMinutes: ticket.deviation.earlyOutMinutes,
                    thresholdMinutes: ticket.deviation.earlyOutThresholdMinutes,
                    direction: "EARLY_OUT",
                  })
                : null;

            return (
              <div className="space-y-2.5">
                {typeof ticket.deviation.lateMinutes === "number" && (
                  <div
                    className={cn(
                      "rounded-xl border p-3 space-y-1",
                      lateEval?.status === "WITHIN_THRESHOLD"
                        ? "bg-slate-50 border-slate-200"
                        : "bg-amber-50/70 border-amber-200"
                    )}
                  >
                    <div className="flex justify-between items-center gap-2">
                      <span className="font-bold text-slate-900">
                        {isThresholdAware ? "Chênh lệch giờ vào" : "Đi trễ"}
                      </span>
                      <span
                        className={cn(
                          "font-mono font-extrabold tabular-nums",
                          lateEval?.status === "WITHIN_THRESHOLD"
                            ? "text-slate-800"
                            : "text-amber-800"
                        )}
                      >
                        {isThresholdAware
                          ? `${ticket.deviation.lateMinutes} phút`
                          : `+${ticket.deviation.lateMinutes} phút`}
                      </span>
                    </div>
                    {lateEval && (
                      <p
                        className={cn(
                          "text-[11px] font-semibold",
                          lateEval.status === "WITHIN_THRESHOLD"
                            ? "text-emerald-700"
                            : "text-amber-800"
                        )}
                      >
                        {lateEval.statusLabel}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-700">
                      Giờ bắt đầu ca: <strong className="font-mono">{ticket.attendance.scheduledStart}</strong> ·
                      Chấm vào thực tế:{" "}
                      <strong className="font-mono">{ticket.rawAttendanceFacts.rawActualInTime}</strong>
                    </p>
                    {lateModeLabel && (
                      <p className="text-[11px] font-semibold text-[#446E8A] pt-0.5">
                        {lateModeLabel}
                      </p>
                    )}
                  </div>
                )}

                {typeof ticket.deviation.earlyOutMinutes === "number" && (
                  <div
                    className={cn(
                      "rounded-xl border p-3 space-y-1",
                      earlyEval?.status === "WITHIN_THRESHOLD"
                        ? "bg-slate-50 border-slate-200"
                        : "bg-red-50/70 border-red-200"
                    )}
                  >
                    <div className="flex justify-between items-center gap-2">
                      <span className="font-bold text-slate-900">
                        {isThresholdAware ? "Thời gian về sớm" : "Về sớm"}
                      </span>
                      <span
                        className={cn(
                          "font-mono font-extrabold tabular-nums",
                          earlyEval?.status === "WITHIN_THRESHOLD"
                            ? "text-slate-800"
                            : "text-red-700"
                        )}
                      >
                        {isThresholdAware
                          ? `${ticket.deviation.earlyOutMinutes} phút`
                          : `-${ticket.deviation.earlyOutMinutes} phút`}
                      </span>
                    </div>
                    {earlyEval && (
                      <p
                        className={cn(
                          "text-[11px] font-semibold",
                          earlyEval.status === "WITHIN_THRESHOLD"
                            ? "text-emerald-700"
                            : "text-red-700"
                        )}
                      >
                        {earlyEval.statusLabel}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-700">
                      Giờ kết thúc ca: <strong className="font-mono">{ticket.attendance.scheduledEnd}</strong> ·
                      Chấm ra thực tế:{" "}
                      <strong className="font-mono">{ticket.rawAttendanceFacts.rawActualOutTime}</strong>
                    </p>
                    {earlyModeLabel && (
                      <p className="text-[11px] font-semibold text-slate-600 pt-0.5">
                        {earlyModeLabel}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* TYPE C: Late Out / OT (STRICT ALL-OR-NONE — R1.1.1.5 Separated Display + Historical Provenance) */}
          {ticket.violationType === "LATE_OUT_OT" && ticket.deviation && (() => {
            const otMetrics = resolveTicketOtMetrics(ticket);
            const hasEligibleOt = otMetrics.eligibleOtMinutes !== null;
            const isTerminalOt = ticket.status !== "PENDING";
            const recordedOt =
              otMetrics.recordedOtMinutes ??
              ticket.currentDecision?.recordedOtMinutes ??
              (ticket.deviation.otApproved ? ticket.deviation.otMinutes ?? null : null);
            return (
              <div className="space-y-3">
                <div className="rounded-xl bg-[#F0F6FA] border border-[#558BAD]/30 p-3 space-y-2">
                  <div className="space-y-1 text-[11px]">
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-slate-600">Thời gian ra trễ thực tế</span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {otMetrics.lateOutMinutes !== null
                          ? `${otMetrics.lateOutMinutes} phút`
                          : "Chưa xác định"}
                      </span>
                    </div>
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-slate-600">
                        {isTerminalOt ? "Ngưỡng OT tại thời điểm xét duyệt" : "Ngưỡng không tính OT"}
                      </span>
                      <span className="font-mono font-semibold text-slate-700 tabular-nums">
                        {otMetrics.lateOutThresholdMinutes !== null
                          ? `${otMetrics.lateOutThresholdMinutes} phút`
                          : isTerminalOt
                          ? "Chưa có dữ liệu"
                          : "Chưa xác định"}
                      </span>
                    </div>
                    {(!isTerminalOt || hasEligibleOt) && (
                      <div className="flex justify-between items-center gap-2 pt-1.5 border-t border-[#558BAD]/20">
                        <span className="font-bold text-slate-900">OT đủ điều kiện</span>
                        <span
                          className={cn(
                            "font-mono text-sm font-extrabold tabular-nums",
                            hasEligibleOt ? "text-[#446E8A]" : "text-amber-800"
                          )}
                        >
                          {hasEligibleOt ? `${otMetrics.eligibleOtMinutes} phút` : "Chưa xác định"}
                        </span>
                      </div>
                    )}
                    {isTerminalOt && ticket.deviation.otApproved === true && recordedOt !== null && (
                      <div className="flex justify-between items-center gap-2 pt-1.5 border-t border-[#558BAD]/20">
                        <span className="font-bold text-slate-900">OT đã được duyệt</span>
                        <span className="font-mono text-sm font-extrabold tabular-nums text-emerald-700">
                          {recordedOt} phút
                        </span>
                      </div>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-700">
                    Kết ca lịch:{" "}
                    <strong className="font-mono">{otMetrics.scheduledEndDisplay}</strong> ·
                    Chấm ra thực tế:{" "}
                    <strong className="font-mono">{otMetrics.rawActualOutDisplay}</strong>
                  </p>
                  {(!isTerminalOt || hasEligibleOt) && (
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Thời gian OT đủ điều kiện được tính sau khi loại trừ ngưỡng theo chính sách.
                    </p>
                  )}
                </div>

                {ticket.status === "PENDING" && eligibility.canApprove ? (
                  <div className="space-y-2">
                    <p className="font-bold text-slate-900">
                      Chọn quyết định OT bắt buộc <span className="text-red-600">*</span>
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setOtChoice(true);
                          setInlineValidationError(null);
                        }}
                        className={cn(
                          "min-h-[48px] p-3 rounded-xl border text-left transition-colors",
                          otChoice === true
                            ? "bg-emerald-50 border-emerald-600 text-emerald-900 font-bold"
                            : "bg-white border-slate-200 text-slate-700"
                        )}
                      >
                        <span className="block text-xs font-bold">Có tính OT</span>
                        <span className="block text-[11px] font-mono mt-0.5">
                          {hasEligibleOt ? `+${otMetrics.eligibleOtMinutes} phút` : "Chưa xác định"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOtChoice(false);
                          setInlineValidationError(null);
                        }}
                        className={cn(
                          "min-h-[48px] p-3 rounded-xl border text-left transition-colors",
                          otChoice === false
                            ? "bg-amber-50 border-amber-600 text-amber-900 font-bold"
                            : "bg-white border-slate-200 text-slate-700"
                        )}
                      >
                        <span className="block text-xs font-bold">Không tính OT</span>
                        <span className="block text-[11px] font-mono mt-0.5">0 phút OT</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  typeof ticket.deviation.otApproved === "boolean" && (
                    <p className="text-xs font-semibold text-slate-800">
                      Kết quả OT đã chốt:{" "}
                      <strong>
                        {ticket.deviation.otApproved
                          ? `Có tính OT — ${recordedOt ?? otMetrics.eligibleOtMinutes ?? 0} phút`
                          : "Không tính OT (0 phút)"}
                      </strong>
                    </p>
                  )
                )}
              </div>
            );
          })()}

          {/* TYPE D0 & D1: Shared Missing Check-In / Missing Check-Out Regularization Workflow (R1.1.1.6 & R1.1.1.7) */}
          {(ticket.violationType === "MISSING_CHECK_IN" || isMissingOutTicket) && (() => {
            // SC-21 (BD-SC21-01): Terminal Auto-Cancellation Readback replaces active regularization UI
            if (isSc21AutoCancelled && autoCancelCtx) {
              return (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                    <span className="text-xs font-bold text-slate-900">
                      Kết quả xử lý Ticket
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-200/80 text-slate-700 border border-slate-300">
                      Đã hủy
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 shrink-0">Hình thức xử lý</span>
                      <span className="font-semibold text-slate-900 text-right">
                        Hệ thống tự động hủy
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 shrink-0">Lý do</span>
                      <span className="font-medium text-slate-800 text-right">
                        {autoCancelCtx.businessReason}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 shrink-0">
                        Thời điểm Check-in thành công
                      </span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums text-right">
                        {autoCancelCtx.subsequentCheckInDateDisplay}{" "}
                        {autoCancelCtx.subsequentCheckInTime}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 shrink-0">Hợp thức hóa giờ chấm vào</span>
                      <span className="font-semibold text-slate-800 text-right">
                        Không phát sinh
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 shrink-0">Điều chỉnh công từ Ticket này</span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums text-right">
                        0 phút
                      </span>
                    </div>
                    {autoCancelCtx.relatedLateInStatus === "LINKED" &&
                      autoCancelCtx.relatedLateInTicket &&
                      relatedLateInAccess?.canViewRelatedTicket && (
                        <div className="flex justify-between items-center gap-2 pt-1.5 border-t border-slate-200/80">
                          <span className="text-slate-500 shrink-0">Ticket đi trễ liên quan</span>
                          <span className="font-mono font-bold text-[#446E8A] text-right">
                            {autoCancelCtx.relatedLateInTicket.ticketCode}
                          </span>
                        </div>
                      )}
                  </div>
                </div>
              );
            }

            const isOut = isMissingOutTicket;
            const evidenceGate = resolveEvidenceGateStatus(ticket);
            const rawInDisplay =
              ticket.rawAttendanceFacts.rawInStatus === "RECORDED" &&
              ticket.rawAttendanceFacts.rawActualInTime
                ? ticket.rawAttendanceFacts.rawActualInTime
                : "Chưa ghi nhận";
            const rawOutDisplay =
              ticket.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
              ticket.rawAttendanceFacts.rawActualOutTime
                ? ticket.rawAttendanceFacts.rawActualOutTime
                : "Chưa ghi nhận";

            const activeDate = isOut ? approvedOutDate : approvedInDate;
            const activeTime = isOut ? approvedOutTime : approvedInTime;
            const setDate = isOut ? setApprovedOutDate : setApprovedInDate;
            const setTime = isOut ? setApprovedOutTime : setApprovedInTime;
            const canRegularize = isOut
              ? eligibility.canRegularizeMissingOut
              : eligibility.canRegularizeMissingIn;
            const blockedReason = isOut
              ? eligibility.missingOutRegularizationBlockedReason
              : eligibility.missingInRegularizationBlockedReason;
            const proposedDisplay =
              activeDate && activeTime
                ? `${activeDate.slice(8, 10)}/${activeDate.slice(5, 7)}/${activeDate.slice(0, 4)} ${activeTime}`
                : null;
            const claimedTime = isOut
              ? ticket.exceptionClaim.employeeClaimedActualOutTime
              : ticket.exceptionClaim.employeeClaimedActualInTime;
            const dateInputId = isOut ? "approved-out-date" : "approved-in-date";
            const timeInputId = isOut ? "approved-out-time" : "approved-in-time";

            return (
              <div className="space-y-3">
                <div className="rounded-xl bg-[#F0F6FA] border border-[#558BAD]/30 p-3 space-y-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900">
                      {isOut ? "Hợp thức hóa giờ chấm ra" : "Hợp thức hóa giờ chấm vào"}
                    </p>
                    <span
                      className={cn(
                        "font-semibold text-[10px]",
                        eligibility.isActiveShiftBlocked
                          ? "text-red-700"
                          : canRegularize
                          ? "text-emerald-700"
                          : "text-amber-800"
                      )}
                    >
                      {eligibility.isActiveShiftBlocked
                        ? "Ca đang diễn ra"
                        : ticket.status !== "PENDING"
                        ? TICKET_STATUS_META[ticket.status].label
                        : canRegularize
                        ? "Đủ điều kiện xét"
                        : "Chưa đủ điều kiện"}
                    </span>
                  </div>

                  {/* RAW FACTS vs SCHEDULE vs CLAIM vs EVIDENCE GATE */}
                  <div className="space-y-1 pt-1.5 border-t border-[#558BAD]/20">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">Chiều bị thiếu</span>
                      <span className="font-bold text-slate-900">
                        {isOut ? "Chấm ra (Check-Out)" : "Chấm vào (Check-In)"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">
                        {isOut ? "Check-in thực tế (Chỉ đọc)" : "Check-in thực tế"}
                      </span>
                      <span
                        className={cn(
                          "font-mono",
                          isOut ? "font-bold text-slate-900" : "font-semibold text-amber-800"
                        )}
                      >
                        {rawInDisplay}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">
                        {isOut ? "Check-out thực tế" : "Check-out thực tế (Chỉ đọc)"}
                      </span>
                      <span
                        className={cn(
                          "font-mono",
                          isOut ? "font-semibold text-amber-800" : "font-bold text-slate-900"
                        )}
                      >
                        {rawOutDisplay}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">
                        {isOut ? "Giờ kết thúc ca theo lịch" : "Giờ bắt đầu ca theo lịch"}
                      </span>
                      <span className="font-mono font-semibold text-slate-800">
                        {isOut ? ticket.attendance.scheduledEnd : ticket.attendance.scheduledStart}
                      </span>
                    </div>
                    {isOut && ticket.rawAttendanceFacts.systemClosedAt && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Mốc hệ thống tự đóng</span>
                        <span className="font-mono font-semibold text-amber-800">
                          {ticket.rawAttendanceFacts.systemClosedAt}
                        </span>
                      </div>
                    )}
                    {claimedTime && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Giờ nhân viên khai báo</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {claimedTime}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between items-start gap-2 pt-1 border-t border-[#558BAD]/15">
                      <span className="text-slate-600 shrink-0">Trạng thái bằng chứng</span>
                      <span
                        className={cn(
                          "font-semibold text-right",
                          evidenceGate.isRegularizationEligible
                            ? "text-emerald-700"
                            : "text-amber-800"
                        )}
                      >
                        {evidenceGate.label}
                      </span>
                    </div>
                    <div className="flex justify-between items-start gap-2">
                      <span className="text-slate-600 shrink-0">Điều kiện hợp thức hóa</span>
                      <span className="font-medium text-slate-800 text-right">
                        {eligibility.isActiveShiftBlocked
                          ? "Bị chặn — Ca làm việc đang diễn ra"
                          : canRegularize
                          ? isOut
                            ? "Cho phép chọn Giờ chấm ra được duyệt"
                            : "Cho phép chọn Giờ chấm vào được duyệt"
                          : ticket.status !== "PENDING"
                          ? "Ticket đã kết thúc"
                          : "Không đủ điều kiện duyệt hợp thức hóa"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Active Shift Missing Punch Blocker */}
                {eligibility.isActiveShiftBlocked && (
                  <div className="rounded-xl bg-red-50 border border-red-200 p-3 space-y-1 text-[11px] text-red-900">
                    <p className="font-bold flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                      Ca làm việc đang diễn ra — Chưa thể xử lý
                    </p>
                    <p className="leading-relaxed">{eligibility.activeShiftBlockedReason}</p>
                  </div>
                )}

                {/* Manager Resolution Input (Date + Time, NEVER auto-filled) */}
                {ticket.status === "PENDING" && canRegularize ? (
                  <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-slate-900">
                        {isOut ? "Giờ chấm ra được duyệt" : "Giờ chấm vào được duyệt"}{" "}
                        <span className="text-red-600">*</span>
                      </label>
                      {proposedDisplay && (
                        <span className="font-mono text-[11px] font-bold text-[#446E8A]">
                          {proposedDisplay}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label
                          htmlFor={dateInputId}
                          className="block text-[11px] font-medium text-slate-600 mb-1"
                        >
                          Ngày
                        </label>
                        <input
                          ref={missingDateInputRef}
                          id={dateInputId}
                          type="date"
                          aria-invalid={Boolean(missingPunchFieldError && (!activeDate || Boolean(activeTime)))}
                          value={activeDate}
                          onChange={(e) => {
                            setDate(e.target.value);
                            setMissingPunchFieldError(null);
                            setInlineValidationError(null);
                          }}
                          className={cn(
                            "w-full min-h-[42px] px-2.5 py-2 rounded-xl border bg-slate-50 focus:bg-white outline-none text-xs font-mono text-slate-900",
                            missingPunchFieldError && !activeDate
                              ? "border-red-400 focus:border-red-500"
                              : "border-slate-200 focus:border-[#558BAD]"
                          )}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={timeInputId}
                          className="block text-[11px] font-medium text-slate-600 mb-1"
                        >
                          Giờ
                        </label>
                        <input
                          ref={missingTimeInputRef}
                          id={timeInputId}
                          type="time"
                          aria-invalid={Boolean(missingPunchFieldError && (Boolean(activeDate) || !activeTime))}
                          value={activeTime}
                          onChange={(e) => {
                            setTime(e.target.value);
                            setMissingPunchFieldError(null);
                            setInlineValidationError(null);
                          }}
                          className={cn(
                            "w-full min-h-[42px] px-2.5 py-2 rounded-xl border bg-slate-50 focus:bg-white outline-none text-xs font-mono text-slate-900",
                            missingPunchFieldError && (activeDate || !activeTime)
                              ? "border-red-400 focus:border-red-500"
                              : "border-slate-200 focus:border-[#558BAD]"
                          )}
                        />
                      </div>
                    </div>
                    {missingPunchFieldError && (
                      <p
                        role="alert"
                        className="text-[11px] font-semibold text-red-600 leading-snug"
                      >
                        {missingPunchFieldError}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {isOut
                        ? "Chỉ ghi nhận vào kết quả duyệt bổ sung. Giờ chấm vào thực tế được giữ nguyên. Không ghi đè dữ liệu chấm công thực tế."
                        : `Chỉ ghi nhận vào kết quả duyệt bổ sung; không ghi đè Check-in thực tế (Chưa ghi nhận) và phải sớm hơn Check-out thực tế (${rawOutDisplay}). Không tự động điền theo lịch ca.`}
                    </p>
                  </div>
                ) : (
                  ticket.status === "PENDING" &&
                  !eligibility.isActiveShiftBlocked &&
                  blockedReason && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-1 text-[11px] text-amber-950">
                      <p className="font-bold flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        {isOut
                          ? "Chưa thể duyệt hợp thức hóa giờ chấm ra"
                          : "Chưa thể duyệt hợp thức hóa giờ chấm vào"}
                      </p>
                      <p className="leading-relaxed">{blockedReason}</p>
                    </div>
                  )
                )}

                {/* Terminal Readback for Missing Check-In / Missing Check-Out */}
                {ticket.status !== "PENDING" && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-[11px] space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">
                        {isOut ? "Giờ chấm ra được duyệt" : "Giờ chấm vào được duyệt"}
                      </span>
                      <span className="font-mono font-bold text-slate-900">
                        {(isOut
                          ? ticket.attendance.approvedOutTime
                          : ticket.attendance.approvedInTime) || "Không ghi nhận"}
                      </span>
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      {isOut ? (
                        <>
                          Check-in thực tế: <strong className="font-mono">{rawInDisplay}</strong> ·
                          Check-out thực tế vẫn giữ nguyên: <strong>Chưa ghi nhận</strong>.
                        </>
                      ) : ticket.status === "APPROVED" && ticket.attendance.approvedInTime ? (
                        <>
                          Giờ chấm vào thực tế chưa được ghi nhận. Mốc giờ trên được bổ sung thông
                          qua quyết định phê duyệt · Check-out thực tế:{" "}
                          <strong className="font-mono">{rawOutDisplay}</strong>.
                        </>
                      ) : (
                        <>
                          Check-in thực tế vẫn giữ nguyên: <strong>Chưa ghi nhận</strong> · Check-out
                          thực tế: <strong className="font-mono">{rawOutDisplay}</strong>.
                        </>
                      )}
                    </p>
                  </div>
                )}
              </div>
            );
          })()}

          {/* TYPE D: No-Show Threshold Context inside Missing Check-In (Clean Business Card, NO standalone No-Show Ticket) */}
          {ticket.deviation?.noShowThresholdContext && (
            <div
              className={cn(
                "rounded-xl border p-3 space-y-1.5 text-[11px]",
                ticket.status === "PENDING"
                  ? "bg-amber-50 border-amber-200 text-amber-950"
                  : "bg-slate-50 border-slate-200 text-slate-700"
              )}
            >
              <p className="font-bold">
                {ticket.status === "PENDING"
                  ? "Cảnh báo thiếu chấm vào"
                  : "Cảnh báo thiếu chấm vào (Ngữ cảnh lịch sử)"}
              </p>
              <div className="space-y-0.5">
                <div className="flex justify-between gap-2">
                  <span className="opacity-80">Ngưỡng cảnh báo</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {ticket.deviation.noShowThresholdContext.thresholdMinutes} phút sau giờ bắt đầu ca
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="opacity-80">Mốc cảnh báo</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {ticket.deviation.noShowThresholdContext.triggeredAt}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="opacity-80">Ticket được tạo lúc</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {ticket.createdAtDisplay}
                  </span>
                </div>
              </div>
              <p className="leading-relaxed pt-0.5">
                {ticket.deviation.noShowThresholdContext.note}
              </p>
            </div>
          )}

          {/* TYPE F: Missing Both — Evidence Regularization (SC-09) vs Reason-Only Gate (SC-08) & Terminal Readback */}
          {ticket.violationType === "MISSING_BOTH" && (() => {
            const evidenceGate = resolveEvidenceGateStatus(ticket);
            const proposedInDisplay =
              approvedInDate && approvedInTime
                ? `${approvedInDate.slice(8, 10)}/${approvedInDate.slice(5, 7)}/${approvedInDate.slice(0, 4)} ${approvedInTime}`
                : null;
            const proposedOutDisplay =
              approvedOutDate && approvedOutTime
                ? `${approvedOutDate.slice(8, 10)}/${approvedOutDate.slice(5, 7)}/${approvedOutDate.slice(0, 4)} ${approvedOutTime}`
                : null;
            const hasInError =
              Boolean(missingPunchFieldError) &&
              (missingBothInvalidTarget === "IN" || missingBothInvalidTarget === "BOTH");
            const hasOutError =
              Boolean(missingPunchFieldError) &&
              (missingBothInvalidTarget === "OUT" || missingBothInvalidTarget === "BOTH");

            if (ticket.status === "PENDING") {
              if (ticket.exceptionClaim.submissionMode !== "EVIDENCE_EXCEPTION") {
                return (
                  !ticket.exceptionClaim.isEvidenceRegularizationEligible && (
                    <div className="rounded-xl bg-red-50 border border-red-200 p-3 space-y-1 text-[11px] text-red-900">
                      <p className="font-bold flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                        Không thể duyệt hợp thức hóa công ca
                      </p>
                      <p className="leading-relaxed">
                        {ticket.exceptionClaim.regularizationIneligibleReason}
                      </p>
                      <p className="text-red-800/90 leading-relaxed">
                        Thao tác <strong>Duyệt</strong> bị chặn khi chỉ có giải trình. Quản lý vẫn
                        có thể chọn <strong>Từ chối giải trình</strong> hoặc{" "}
                        <strong>Từ chối toàn bộ công ca</strong>.
                      </p>
                    </div>
                  )
                );
              }

              return (
                <div className="space-y-3">
                  <div className="rounded-xl bg-[#F0F6FA] border border-[#558BAD]/30 p-3 space-y-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900">
                        Hợp thức hóa giờ chấm vào &amp; ra
                      </p>
                      <span
                        className={cn(
                          "font-semibold text-[10px]",
                          eligibility.isActiveShiftBlocked
                            ? "text-red-700"
                            : eligibility.canRegularizeMissingBoth
                            ? "text-emerald-700"
                            : "text-amber-800"
                        )}
                      >
                        {eligibility.isActiveShiftBlocked
                          ? "Ca đang diễn ra"
                          : eligibility.canRegularizeMissingBoth
                          ? "Đủ điều kiện xét"
                          : "Chưa đủ điều kiện"}
                      </span>
                    </div>

                    <div className="space-y-1 pt-1.5 border-t border-[#558BAD]/20">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Chiều bị thiếu</span>
                        <span className="font-bold text-slate-900">Cả Chấm vào và Chấm ra</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Check-in thực tế</span>
                        <span className="font-mono font-semibold text-amber-800">
                          Chưa ghi nhận
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Check-out thực tế</span>
                        <span className="font-mono font-semibold text-amber-800">
                          Chưa ghi nhận
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Giờ bắt đầu ca theo lịch</span>
                        <span className="font-mono font-semibold text-slate-800">
                          {ticket.attendance.scheduledStart}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Giờ kết thúc ca theo lịch</span>
                        <span className="font-mono font-semibold text-slate-800">
                          {ticket.attendance.scheduledEnd}
                        </span>
                      </div>
                      <div className="flex justify-between items-start gap-2 pt-1 border-t border-[#558BAD]/15">
                        <span className="text-slate-600 shrink-0">Trạng thái bằng chứng</span>
                        <span
                          className={cn(
                            "font-semibold text-right",
                            evidenceGate.isRegularizationEligible
                              ? "text-emerald-700"
                              : "text-amber-800"
                          )}
                        >
                          {evidenceGate.label}
                        </span>
                      </div>
                      <div className="flex justify-between items-start gap-2">
                        <span className="text-slate-600 shrink-0">Điều kiện hợp thức hóa</span>
                        <span className="font-medium text-slate-800 text-right">
                          {eligibility.isActiveShiftBlocked
                            ? "Bị chặn — Ca làm việc đang diễn ra"
                            : eligibility.canRegularizeMissingBoth
                            ? "Cho phép chọn Giờ chấm vào & ra được duyệt (Demo Adapter)"
                            : "Không đủ điều kiện duyệt hợp thức hóa"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {eligibility.isActiveShiftBlocked && (
                    <div className="rounded-xl bg-red-50 border border-red-200 p-3 space-y-1 text-[11px] text-red-900">
                      <p className="font-bold flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                        Ca làm việc đang diễn ra — Chưa thể xử lý
                      </p>
                      <p className="leading-relaxed">{eligibility.activeShiftBlockedReason}</p>
                    </div>
                  )}

                  {eligibility.canRegularizeMissingBoth ? (
                    <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-3">
                      {/* A. Approved Check-In */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900">
                            Giờ chấm vào được duyệt <span className="text-red-600">*</span>
                          </span>
                          {proposedInDisplay && (
                            <span className="font-mono text-[11px] font-bold text-[#446E8A]">
                              {proposedInDisplay}
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label
                              htmlFor="approved-both-in-date"
                              className="block text-[11px] font-medium text-slate-600 mb-1"
                            >
                              Ngày vào
                            </label>
                            <input
                              ref={missingBothInDateRef}
                              id="approved-both-in-date"
                              type="date"
                              aria-invalid={hasInError}
                              value={approvedInDate}
                              onChange={(e) => {
                                setApprovedInDate(e.target.value);
                                setMissingPunchFieldError(null);
                                setMissingBothInvalidTarget(null);
                                setInlineValidationError(null);
                              }}
                              className={cn(
                                "w-full min-h-[42px] px-2.5 py-2 rounded-xl border bg-slate-50 focus:bg-white outline-none text-xs font-mono text-slate-900",
                                hasInError && !approvedInDate
                                  ? "border-red-400 focus:border-red-500"
                                  : hasInError && missingBothInvalidTarget === "BOTH"
                                  ? "border-red-400 focus:border-red-500"
                                  : "border-slate-200 focus:border-[#558BAD]"
                              )}
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="approved-both-in-time"
                              className="block text-[11px] font-medium text-slate-600 mb-1"
                            >
                              Giờ vào
                            </label>
                            <input
                              ref={missingBothInTimeRef}
                              id="approved-both-in-time"
                              type="time"
                              aria-invalid={hasInError}
                              value={approvedInTime}
                              onChange={(e) => {
                                setApprovedInTime(e.target.value);
                                setMissingPunchFieldError(null);
                                setMissingBothInvalidTarget(null);
                                setInlineValidationError(null);
                              }}
                              className={cn(
                                "w-full min-h-[42px] px-2.5 py-2 rounded-xl border bg-slate-50 focus:bg-white outline-none text-xs font-mono text-slate-900",
                                hasInError && (approvedInDate || !approvedInTime)
                                  ? "border-red-400 focus:border-red-500"
                                  : "border-slate-200 focus:border-[#558BAD]"
                              )}
                            />
                          </div>
                        </div>
                      </div>

                      {/* B. Approved Check-Out */}
                      <div className="space-y-1.5 pt-2.5 border-t border-slate-100">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900">
                            Giờ chấm ra được duyệt <span className="text-red-600">*</span>
                          </span>
                          {proposedOutDisplay && (
                            <span className="font-mono text-[11px] font-bold text-[#446E8A]">
                              {proposedOutDisplay}
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label
                              htmlFor="approved-both-out-date"
                              className="block text-[11px] font-medium text-slate-600 mb-1"
                            >
                              Ngày ra
                            </label>
                            <input
                              ref={missingBothOutDateRef}
                              id="approved-both-out-date"
                              type="date"
                              aria-invalid={hasOutError}
                              value={approvedOutDate}
                              onChange={(e) => {
                                setApprovedOutDate(e.target.value);
                                setMissingPunchFieldError(null);
                                setMissingBothInvalidTarget(null);
                                setInlineValidationError(null);
                              }}
                              className={cn(
                                "w-full min-h-[42px] px-2.5 py-2 rounded-xl border bg-slate-50 focus:bg-white outline-none text-xs font-mono text-slate-900",
                                hasOutError && !approvedOutDate
                                  ? "border-red-400 focus:border-red-500"
                                  : hasOutError && missingBothInvalidTarget === "BOTH"
                                  ? "border-red-400 focus:border-red-500"
                                  : "border-slate-200 focus:border-[#558BAD]"
                              )}
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="approved-both-out-time"
                              className="block text-[11px] font-medium text-slate-600 mb-1"
                            >
                              Giờ ra
                            </label>
                            <input
                              ref={missingBothOutTimeRef}
                              id="approved-both-out-time"
                              type="time"
                              aria-invalid={hasOutError}
                              value={approvedOutTime}
                              onChange={(e) => {
                                setApprovedOutTime(e.target.value);
                                setMissingPunchFieldError(null);
                                setMissingBothInvalidTarget(null);
                                setInlineValidationError(null);
                              }}
                              className={cn(
                                "w-full min-h-[42px] px-2.5 py-2 rounded-xl border bg-slate-50 focus:bg-white outline-none text-xs font-mono text-slate-900",
                                hasOutError && (approvedOutDate || !approvedOutTime)
                                  ? "border-red-400 focus:border-red-500"
                                  : "border-slate-200 focus:border-[#558BAD]"
                              )}
                            />
                          </div>
                        </div>
                      </div>

                      {missingPunchFieldError && (
                        <p
                          role="alert"
                          className="text-[11px] font-semibold text-red-600 leading-snug"
                        >
                          {missingPunchFieldError}
                        </p>
                      )}

                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        Chỉ ghi nhận vào kết quả duyệt bổ sung; không ghi đè dữ liệu chấm công thực
                        tế (Chưa ghi nhận) và không tự động điền theo lịch ca. Giờ chấm ra được
                        duyệt phải muộn hơn Giờ chấm vào được duyệt.
                      </p>
                    </div>
                  ) : (
                    !eligibility.isActiveShiftBlocked &&
                    eligibility.missingBothRegularizationBlockedReason && (
                      <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-1 text-[11px] text-amber-950">
                        <p className="font-bold flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          Chưa thể duyệt hợp thức hóa giờ chấm vào &amp; ra
                        </p>
                        <p className="leading-relaxed">
                          {eligibility.missingBothRegularizationBlockedReason}
                        </p>
                      </div>
                    )
                  )}
                </div>
              );
            }

            return (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2 text-[11px] text-slate-800">
                <p className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  Ticket đã được xử lý
                </p>
                <p>
                  Quyết định:{" "}
                  <strong>
                    {ticket.currentDecision
                      ? formatDecisionLabelForDisplay(ticket.currentDecision.decisionLabel)
                      : formatTicketStatusLabel(ticket.status)}
                  </strong>
                </p>
                <p>
                  Trạng thái: <strong>{formatTicketStatusLabel(ticket.status)}</strong>
                </p>
                {ticket.status === "APPROVED" &&
                  (ticket.attendance.approvedInTime || ticket.attendance.approvedOutTime) && (
                    <div className="rounded-lg bg-[#F0F6FA] border border-[#558BAD]/25 p-2.5 space-y-1">
                      <p className="font-bold text-slate-900">
                        Mốc giờ đã chốt / hợp thức hóa
                      </p>
                      <div className="flex flex-wrap gap-x-4 gap-y-0.5 font-mono font-bold text-[#446E8A]">
                        <span>Vào: {ticket.attendance.approvedInTime || "Không ghi nhận"}</span>
                        <span>Ra: {ticket.attendance.approvedOutTime || "Không ghi nhận"}</span>
                      </div>
                      <p className="text-slate-600 leading-relaxed pt-0.5">
                        Check-in thực tế và Check-out thực tế vẫn giữ nguyên:{" "}
                        <strong>Chưa ghi nhận</strong> · Kết quả công cuối cùng sẽ được hệ thống
                        tính công xác nhận sau khi đối soát.
                      </p>
                    </div>
                  )}
                {ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET" && (
                  <p className="font-semibold text-red-700">
                    Kết quả công ca: 0 giờ — Không tính công ca (NON_PAYABLE) · Dữ liệu chấm công
                    thực tế vẫn được bảo toàn.
                  </p>
                )}
                {ticket.currentDecision?.decisionCode === "REJECT_DEVIATION_ONLY" &&
                  (ticket.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION" ? (
                    <p className="text-slate-700">
                      Chưa hợp thức hóa giờ chấm vào &amp; ra · Không áp dụng Không tính công ca
                      (NON_PAYABLE) · Check-in và Check-out thực tế vẫn giữ nguyên: Chưa ghi nhận.
                    </p>
                  ) : (
                    <p className="text-slate-700">
                      Kết quả công ca: 0 giờ — Không áp dụng Không tính công ca (NON_PAYABLE) ·
                      Thiếu cả hai mốc chấm công và chưa có Approved Time hợp lệ.
                    </p>
                  ))}
                <p className="text-slate-600 pt-0.5">
                  Không thể thực hiện thêm quyết định trên Ticket đã kết thúc.
                </p>
              </div>
            );
          })()}

          {/* TYPE G: Security Ticket (GPS / Wi-Fi / Device) */}
          {ticket.security && (() => {
            const sec = ticket.security;
            const isSecOut = sec.attendanceAction === "CHECK_OUT";
            const evidenceGate = resolveEvidenceGateStatus(ticket);
            const activeDate = isSecOut ? approvedOutDate : approvedInDate;
            const activeTime = isSecOut ? approvedOutTime : approvedInTime;
            const setDate = isSecOut ? setApprovedOutDate : setApprovedInDate;
            const setTime = isSecOut ? setApprovedOutTime : setApprovedInTime;
            const proposedDisplay =
              activeDate && activeTime
                ? `${activeDate.slice(8, 10)}/${activeDate.slice(5, 7)}/${activeDate.slice(0, 4)} ${activeTime}`
                : null;
            const existingRawForAction = isSecOut
              ? ticket.rawAttendanceFacts.rawOutStatus === "RECORDED"
                ? ticket.rawAttendanceFacts.rawActualOutTime
                : null
              : ticket.rawAttendanceFacts.rawInStatus === "RECORDED"
              ? ticket.rawAttendanceFacts.rawActualInTime
              : null;
            const committedApprovedTime = isSecOut
              ? ticket.attendance.approvedOutTime
              : ticket.attendance.approvedInTime;

            return (
              <div className="space-y-3">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{sec.violationLabel}</span>
                    <span
                      className={cn(
                        "font-bold text-[11px] text-right",
                        sec.securityResolutionStatus === "VALIDATED"
                          ? "text-emerald-700"
                          : sec.securityResolutionStatus === "REJECTED"
                          ? "text-red-700"
                          : "text-amber-700"
                      )}
                    >
                      {sec.securityResolutionLabel}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <span className="text-slate-500 block">Loại bảo mật</span>
                      <span className="font-bold text-slate-900">
                        {formatSecurityViolationTypeLabel(sec.violationType)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Hành động chấm công</span>
                      <span className="font-bold text-slate-900">
                        {formatAttendanceActionLabel(sec.attendanceAction)}
                      </span>
                    </div>
                  </div>
                  {sec.violationType === "WIFI" && (sec.expectedBssid || sec.detectedBssid) && (
                    <div className="pt-1.5 border-t border-slate-200 space-y-1 text-[11px]">
                      {sec.expectedBssid && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">BSSID được phép</span>
                          <span className="font-mono font-bold text-slate-900">
                            {sec.expectedBssid}
                          </span>
                        </div>
                      )}
                      {sec.detectedBssid && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">BSSID phát hiện</span>
                          <span className="font-mono font-bold text-amber-800">
                            {sec.detectedBssid}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                  <p className="text-[11px] text-slate-700 leading-relaxed">
                    {sec.violationDetails}
                  </p>
                  {ticket.status === "PENDING" && (
                    <div className="flex justify-between items-start gap-2 pt-1.5 border-t border-slate-200 text-[11px]">
                      <span className="text-slate-500 shrink-0">Trạng thái bằng chứng</span>
                      <span
                        className={cn(
                          "font-semibold text-right",
                          evidenceGate.isRegularizationEligible
                            ? "text-emerald-700"
                            : "text-amber-800"
                        )}
                      >
                        {evidenceGate.label}
                      </span>
                    </div>
                  )}
                  <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-200">
                    Ticket bảo mật không phải lượt chấm công thành công và không tự động vượt qua
                    kiểm tra bảo mật. Việc hợp thức hóa chỉ áp dụng riêng cho hành động của Ticket
                    này và không ghi đè dữ liệu chấm công thực tế.
                  </p>
                </div>

                {/* Pending Security Approved Time Input (when target Raw Actual is missing) */}
                {ticket.status === "PENDING" ? (
                  eligibility.securityActionAlreadySatisfiedByRawPunch && existingRawForAction ? (
                    <div className="rounded-xl bg-[#F0F6FA] border border-[#558BAD]/30 p-3 space-y-1 text-[11px] text-slate-800">
                      <p className="font-bold text-slate-900">
                        Đã có {isSecOut ? "Check-out" : "Check-in"} thực tế hợp lệ (
                        <span className="font-mono text-[#446E8A]">{existingRawForAction}</span>)
                      </p>
                      <p className="text-slate-600 leading-relaxed">
                        Hành động {isSecOut ? "Check-Out" : "Check-In"} của ca này đã có giờ chấm
                        công thực tế hợp lệ. Nếu duyệt Ticket bảo mật, hệ thống giữ nguyên giờ thực
                        tế này và không tạo bản ghi đè.
                      </p>
                    </div>
                  ) : eligibility.canRegularizeSecurityAction &&
                    eligibility.requiresSecurityApprovedTime ? (
                    <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold text-slate-900">
                          {isSecOut ? "Giờ chấm ra được duyệt" : "Giờ chấm vào được duyệt"}{" "}
                          <span className="text-red-600">*</span>
                        </label>
                        {proposedDisplay && (
                          <span className="font-mono text-[11px] font-bold text-[#446E8A]">
                            {proposedDisplay}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label
                            htmlFor="security-approved-date"
                            className="block text-[11px] font-medium text-slate-600 mb-1"
                          >
                            Ngày
                          </label>
                          <input
                            ref={missingDateInputRef}
                            id="security-approved-date"
                            type="date"
                            aria-invalid={Boolean(
                              missingPunchFieldError && (!activeDate || Boolean(activeTime))
                            )}
                            value={activeDate}
                            onChange={(e) => {
                              setDate(e.target.value);
                              setMissingPunchFieldError(null);
                              setInlineValidationError(null);
                            }}
                            className={cn(
                              "w-full min-h-[42px] px-2.5 py-2 rounded-xl border bg-slate-50 focus:bg-white outline-none text-xs font-mono text-slate-900",
                              missingPunchFieldError && !activeDate
                                ? "border-red-400 focus:border-red-500"
                                : "border-slate-200 focus:border-[#558BAD]"
                            )}
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="security-approved-time"
                            className="block text-[11px] font-medium text-slate-600 mb-1"
                          >
                            Giờ
                          </label>
                          <input
                            ref={missingTimeInputRef}
                            id="security-approved-time"
                            type="time"
                            aria-invalid={Boolean(
                              missingPunchFieldError && (Boolean(activeDate) || !activeTime)
                            )}
                            value={activeTime}
                            onChange={(e) => {
                              setTime(e.target.value);
                              setMissingPunchFieldError(null);
                              setInlineValidationError(null);
                            }}
                            className={cn(
                              "w-full min-h-[42px] px-2.5 py-2 rounded-xl border bg-slate-50 focus:bg-white outline-none text-xs font-mono text-slate-900",
                              missingPunchFieldError && (activeDate || !activeTime)
                                ? "border-red-400 focus:border-red-500"
                                : "border-slate-200 focus:border-[#558BAD]"
                            )}
                          />
                        </div>
                      </div>
                      {missingPunchFieldError && (
                        <p
                          role="alert"
                          className="text-[11px] font-semibold text-red-600 leading-snug"
                        >
                          {missingPunchFieldError}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        {isSecOut
                          ? "Chỉ ghi nhận Giờ chấm ra được duyệt cho hành động Check-Out bị chặn bảo mật; không tạo Giờ chấm vào được duyệt và không tự động điền theo giờ lịch hay thời điểm tạo Ticket."
                          : "Chỉ ghi nhận Giờ chấm vào được duyệt cho hành động Check-In bị chặn bảo mật; không tạo Giờ chấm ra được duyệt, không ghi đè dữ liệu thực tế và không tự động điền theo giờ lịch hay thời điểm tạo Ticket."}
                      </p>
                    </div>
                  ) : (
                    eligibility.securityRegularizationBlockedReason && (
                      <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-1 text-[11px] text-amber-950">
                        <p className="font-bold flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          Chưa thể duyệt hợp thức hóa bảo mật
                        </p>
                        <p className="leading-relaxed">
                          {eligibility.securityRegularizationBlockedReason}
                        </p>
                      </div>
                    )
                  )
                ) : (
                  /* Terminal Security Decision Readback (Hides all pending inputs & guidance) */
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2 text-[11px] text-slate-800">
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      Ticket bảo mật đã được xử lý
                    </p>
                    <p>
                      Trạng thái: <strong>{formatTicketStatusLabel(ticket.status)}</strong>
                    </p>
                    <p>
                      Quyết định:{" "}
                      <strong>
                        {ticket.currentDecision
                          ? formatDecisionLabelForDisplay(ticket.currentDecision.decisionLabel)
                          : formatTicketStatusLabel(ticket.status)}
                      </strong>
                    </p>
                    {ticket.status === "APPROVED" && (
                      <div className="rounded-lg bg-[#F0F6FA] border border-[#558BAD]/25 p-2.5 space-y-1">
                        {committedApprovedTime ? (
                          <>
                            <div className="flex justify-between gap-2">
                              <span className="text-slate-600">
                                {isSecOut ? "Giờ chấm ra được duyệt" : "Giờ chấm vào được duyệt"}
                              </span>
                              <span className="font-mono font-bold text-[#446E8A]">
                                {committedApprovedTime}
                              </span>
                            </div>
                            <p className="text-slate-600 leading-relaxed">
                              Dữ liệu chấm công thực tế vẫn giữ nguyên chỉ đọc; chỉ hợp thức hóa
                              riêng hành động {isSecOut ? "Check-Out" : "Check-In"} của Ticket này.
                            </p>
                          </>
                        ) : existingRawForAction ? (
                          <>
                            <div className="flex justify-between gap-2">
                              <span className="text-slate-600">
                                {isSecOut
                                  ? "Giờ chấm ra thực tế bảo toàn"
                                  : "Giờ chấm vào thực tế bảo toàn"}
                              </span>
                              <span className="font-mono font-bold text-[#446E8A]">
                                {existingRawForAction}
                              </span>
                            </div>
                            <p className="text-slate-600 leading-relaxed">
                              Đã có dữ liệu chấm công thực tế hợp lệ; không tạo bản ghi đè Raw
                              Actual.
                            </p>
                          </>
                        ) : (
                          <p className="text-slate-700 leading-relaxed">
                            Đã xác nhận quyết định bảo mật (chưa có mốc giờ hợp thức hóa được ghi
                            nhận).
                          </p>
                        )}
                      </div>
                    )}
                    {ticket.currentDecision?.decisionCode === "REJECT_DEVIATION_ONLY" && (
                      <p className="text-slate-700 leading-relaxed">
                        Không tạo {isSecOut ? "Approved Check-Out" : "Approved Check-In"} từ Ticket
                        này · Không áp dụng Không tính công ca (NON_PAYABLE) · Dữ liệu chấm công
                        thực tế hợp lệ (nếu có) vẫn được bảo toàn.
                      </p>
                    )}
                    {ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET" && (
                      <p className="font-semibold text-red-700 leading-relaxed">
                        Kết quả công ca: 0 giờ — Không tính công ca (NON_PAYABLE) · Dữ liệu chấm
                        công thực tế và sự cố bảo mật vẫn được bảo toàn.
                      </p>
                    )}
                    {(() => {
                      const secResolution = resolveSecurityNextActionGuidance({
                        ticket,
                      });
                      return (
                        <p className="text-slate-600 leading-relaxed">
                          <strong>{secResolution.headingLabel}:</strong> {secResolution.guidance}
                        </p>
                      );
                    })()}
                    <p className="text-slate-500 pt-0.5">
                      Không thể thực hiện thêm quyết định trên Ticket đã kết thúc.
                    </p>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Ad-hoc rendered in dedicated Sections 5A & 5B above */}

          {/* TYPE I & I1: Travel Time Ticket (FRS-DERIVED MOBILE DESIGN · Independent Claim-or-Zero) */}
          {ticket.travel && (() => {
            const cb = formatTravelCrossBranchDisplay(ticket.travel);
            const hasIncidentComp = ticket.travel.claimedIncidentExceptionMinutes > 0;
            const allRequiredTravelSelected =
              Boolean(travelNormalChoice) && (!hasIncidentComp || Boolean(travelIncidentChoice));
            const draftTotalMinutes =
              (travelNormalChoice === "APPROVED_CLAIMED"
                ? ticket.travel.claimedNormalTravelMinutes
                : 0) +
              (travelIncidentChoice === "APPROVED_CLAIMED"
                ? ticket.travel.claimedIncidentExceptionMinutes
                : 0);
            const draftAllRejected =
              allRequiredTravelSelected && draftTotalMinutes === 0;

            return (
              <div className="space-y-3">
                <div className="rounded-xl bg-[#F0F6FA] border border-[#558BAD]/30 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 flex items-center gap-1.5">
                      <RouteIcon className="w-4 h-4 text-[#558BAD]" />
                      Chặng di chuyển ({cb.directionLabel})
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="bg-white rounded-xl p-2.5 border border-slate-200">
                      <span className="text-slate-500 block">{cb.sourceHeading}</span>
                      <span className="font-bold text-slate-900 block">
                        {cb.sourceBranchName}
                      </span>
                      <span className="text-[10px] text-slate-500 block mt-0.5">
                        {cb.sourceShiftName}
                      </span>
                      <span className="font-mono font-bold text-[#446E8A] block mt-1">
                        {cb.sourcePunchLabel}: {cb.sourcePunchTime}
                      </span>
                    </div>
                    <div className="bg-white rounded-xl p-2.5 border border-slate-200">
                      <span className="text-slate-500 block">{cb.destinationHeading}</span>
                      <span className="font-bold text-slate-900 block">
                        {cb.destinationBranchName}
                      </span>
                      <span className="text-[10px] text-slate-500 block mt-0.5">
                        {cb.destinationShiftName}
                      </span>
                      <span className="font-mono font-bold text-[#446E8A] block mt-1">
                        {cb.destinationPunchLabel}: {cb.destinationPunchTime}
                      </span>
                    </div>
                  </div>

                  {/* Derived Window & 4-Row Breakdown */}
                  <div className="bg-white rounded-xl p-3 border border-slate-200 space-y-1.5 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Thời gian giữa hai mốc chấm</span>
                      <span className="font-mono font-bold text-slate-900">
                        {cb.intervalMinutes !== null ? `${cb.intervalMinutes} phút` : "Chưa đủ mốc"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Đề nghị di chuyển thông thường</span>
                      <span className="font-mono font-bold text-slate-900">
                        {ticket.travel.claimedNormalTravelMinutes} phút
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Đề nghị ngoại lệ sự cố</span>
                      <span className="font-mono font-bold text-slate-900">
                        {ticket.travel.claimedIncidentExceptionMinutes} phút
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Không đề nghị tính công</span>
                      <span className="font-mono font-semibold text-slate-600">
                        {ticket.travel.unclaimedMinutes} phút
                      </span>
                    </div>
                    <div className="flex justify-between pt-1.5 border-t border-slate-100 font-bold">
                      <span className="text-slate-900">Tổng đề nghị xét duyệt</span>
                      <span className="font-mono text-[#446E8A]">
                        {ticket.travel.totalRequestedMinutes} phút
                      </span>
                    </div>
                    <div className="flex justify-between pt-1 border-t border-slate-100">
                      <span className="text-slate-500 inline-flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 text-[#558BAD]" /> Cost Center (Chi nhánh đích)
                      </span>
                      <span className="font-bold text-slate-900">
                        {ticket.travel.costCenterBranchName}
                      </span>
                    </div>
                  </div>

                  {travelIncidentCatLabel && (
                    <p className="text-[11px] text-slate-700">
                      <strong>Sự cố di chuyển:</strong> {travelIncidentCatLabel} —{" "}
                      {ticket.travel.incidentReason}
                    </p>
                  )}
                </div>

                {/* Independent Component Review Controls (Pending) OR Resolution Readback (Terminal) */}
                {ticket.status === "PENDING" && eligibility.canApprove ? (
                  <div className="space-y-3">
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Xét duyệt <strong>độc lập từng thành phần</strong> theo quy tắc{" "}
                      <strong>Claim-or-Zero</strong> (chỉ duyệt đúng số phút đề nghị hoặc từ chối 0
                      phút; không nhập số phút tùy chỉnh):
                    </p>

                    {/* Component 1: NORMAL_TRAVEL */}
                    <div className="rounded-xl border border-slate-200 p-3 space-y-2">
                      <div className="flex justify-between items-center gap-2">
                        <span className="font-bold text-slate-900">Di chuyển thông thường</span>
                        <span className="font-mono font-bold text-[#446E8A] shrink-0">
                          Đề nghị: {ticket.travel.claimedNormalTravelMinutes} phút
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setTravelNormalChoice("APPROVED_CLAIMED");
                            setApprovePreview(null);
                            setPreviewConcurrencySnapshot(null);
                            setInlineValidationError(null);
                          }}
                          className={cn(
                            "min-h-[42px] px-3 py-2 rounded-xl border text-xs font-bold transition-colors",
                            travelNormalChoice === "APPROVED_CLAIMED"
                              ? "bg-emerald-600 text-white border-emerald-600"
                              : "bg-white text-slate-700 border-slate-200"
                          )}
                        >
                          Duyệt ({ticket.travel.claimedNormalTravelMinutes}p)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTravelNormalChoice("REJECTED_ZERO");
                            setApprovePreview(null);
                            setPreviewConcurrencySnapshot(null);
                            setInlineValidationError(null);
                          }}
                          className={cn(
                            "min-h-[42px] px-3 py-2 rounded-xl border text-xs font-bold transition-colors",
                            travelNormalChoice === "REJECTED_ZERO"
                              ? "bg-red-600 text-white border-red-600"
                              : "bg-white text-slate-700 border-slate-200"
                          )}
                        >
                          Từ chối (0p)
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] pt-0.5">
                        <span
                          className={cn(
                            "font-semibold",
                            travelNormalChoice === "APPROVED_CLAIMED"
                              ? "text-emerald-700"
                              : travelNormalChoice === "REJECTED_ZERO"
                              ? "text-red-700"
                              : "text-slate-500"
                          )}
                        >
                          {travelNormalChoice === "APPROVED_CLAIMED"
                            ? `Đã chọn duyệt ${ticket.travel.claimedNormalTravelMinutes} phút.`
                            : travelNormalChoice === "REJECTED_ZERO"
                            ? "Đã chọn từ chối — Ghi nhận 0 phút."
                            : "Chưa xét duyệt."}
                        </span>
                        {travelNormalChoice && (
                          <span className="text-[10px] font-semibold text-amber-800 shrink-0">
                            Dự kiến · Chưa xác nhận
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Component 2: TRAVEL_INCIDENT_EXCEPTION (when claimed > 0) */}
                    {hasIncidentComp && (
                      <div className="rounded-xl border border-slate-200 p-3 space-y-2">
                        <div className="flex justify-between items-center gap-2">
                          <span className="font-bold text-slate-900">
                            Ngoại lệ sự cố di chuyển
                          </span>
                          <span className="font-mono font-bold text-[#446E8A] shrink-0">
                            Đề nghị: {ticket.travel.claimedIncidentExceptionMinutes} phút
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setTravelIncidentChoice("APPROVED_CLAIMED");
                              setApprovePreview(null);
                              setPreviewConcurrencySnapshot(null);
                              setInlineValidationError(null);
                            }}
                            className={cn(
                              "min-h-[42px] px-3 py-2 rounded-xl border text-xs font-bold transition-colors",
                              travelIncidentChoice === "APPROVED_CLAIMED"
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : "bg-white text-slate-700 border-slate-200"
                            )}
                          >
                            Duyệt ({ticket.travel.claimedIncidentExceptionMinutes}p)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setTravelIncidentChoice("REJECTED_ZERO");
                              setApprovePreview(null);
                              setPreviewConcurrencySnapshot(null);
                              setInlineValidationError(null);
                            }}
                            className={cn(
                              "min-h-[42px] px-3 py-2 rounded-xl border text-xs font-bold transition-colors",
                              travelIncidentChoice === "REJECTED_ZERO"
                                ? "bg-red-600 text-white border-red-600"
                                : "bg-white text-slate-700 border-slate-200"
                            )}
                          >
                            Từ chối (0p)
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] pt-0.5">
                          <span
                            className={cn(
                              "font-semibold",
                              travelIncidentChoice === "APPROVED_CLAIMED"
                                ? "text-emerald-700"
                                : travelIncidentChoice === "REJECTED_ZERO"
                                ? "text-red-700"
                                : "text-slate-500"
                            )}
                          >
                            {travelIncidentChoice === "APPROVED_CLAIMED"
                              ? `Đã chọn duyệt ${ticket.travel.claimedIncidentExceptionMinutes} phút.`
                              : travelIncidentChoice === "REJECTED_ZERO"
                              ? "Đã chọn từ chối — Ghi nhận 0 phút."
                              : "Chưa xét duyệt."}
                          </span>
                          {travelIncidentChoice && (
                            <span className="text-[10px] font-semibold text-amber-800 shrink-0">
                              Dự kiến · Chưa xác nhận
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Live Calculated Draft Claim-or-Zero Summary (Ticket stays PENDING until confirmation) */}
                    {(travelNormalChoice || travelIncidentChoice) && (
                      <div className="rounded-xl bg-slate-900 text-white p-3 space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span>Tổng công di chuyển dự kiến</span>
                          <span className="font-mono font-extrabold text-sm">
                            {draftTotalMinutes} phút
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 leading-snug">
                          {allRequiredTravelSelected
                            ? draftAllRejected
                              ? "Lựa chọn dự kiến: Từ chối toàn bộ đề nghị di chuyển (Ticket vẫn đang Chờ duyệt cho đến khi bấm Xác nhận kết quả)."
                              : "Lựa chọn dự kiến đã sẵn sàng. Ticket vẫn đang Chờ duyệt cho đến khi bấm Xác nhận kết quả."
                            : "Vui lòng hoàn tất lựa chọn cho tất cả thành phần áp dụng trước khi xác nhận kết quả."}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-[11px]">
                    <p className="font-bold text-slate-900">Kết quả xét duyệt thành phần di chuyển</p>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Di chuyển thông thường</span>
                      <span className="font-mono font-bold text-slate-900">
                        {ticket.travel.approvedNormalTravelMinutes} /{" "}
                        {ticket.travel.claimedNormalTravelMinutes} phút
                      </span>
                    </div>
                    {hasIncidentComp && (
                      <div className="flex justify-between">
                        <span className="text-slate-600">Ngoại lệ sự cố di chuyển</span>
                        <span className="font-mono font-bold text-slate-900">
                          {ticket.travel.approvedIncidentMinutes} /{" "}
                          {ticket.travel.claimedIncidentExceptionMinutes} phút
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between pt-1.5 border-t border-slate-200 font-bold">
                      <span className="text-slate-900">Tổng phút di chuyển được ghi nhận</span>
                      <span
                        className={cn(
                          "font-mono",
                          ticket.travel.totalApprovedTravelMinutes > 0
                            ? "text-emerald-700"
                            : "text-red-700"
                        )}
                      >
                        {ticket.travel.totalApprovedTravelMinutes} phút
                      </span>
                    </div>
                    <div className="flex justify-between pt-1 border-t border-slate-100">
                      <span className="text-slate-600">Chi nhánh chịu chi phí (Cost Center)</span>
                      <span className="font-semibold text-slate-900">
                        {ticket.travel.costCenterBranchName}
                      </span>
                    </div>
                    <p className="text-slate-500 pt-1 leading-relaxed">
                      Giờ chấm công thực tế tại {cb.sourceBranchName} ({cb.sourcePunchTime}) và{" "}
                      {cb.destinationBranchName} ({cb.destinationPunchTime}) vẫn được bảo toàn;
                      không ảnh hưởng công ca của hai chi nhánh.
                    </p>
                  </div>
                )}
              </div>
            );
          })()}

          {/* SC-22 F03: Committed Terminal Reject Full Impact Readback (for non-Adhoc/non-Security/non-MissingBoth tickets) */}
          {ticket.status === "REJECTED" &&
            ticket.currentDecision?.decisionCode === "REJECT_FULL_TICKET" &&
            ticket.currentDecision.committedRejectFullImpact &&
            !ticket.security &&
            !ticket.travel &&
            ticket.violationType !== "MISSING_BOTH" && (() => {
              const imp = ticket.currentDecision.committedRejectFullImpact!;
              return (
                <div
                  aria-label="Kết quả áp dụng từ chối toàn bộ công ca"
                  className="rounded-xl bg-red-50/70 border border-red-200 p-3.5 space-y-2.5 text-[11px] text-slate-800"
                >
                  <div className="flex items-center gap-1.5 font-bold text-red-800 text-xs">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>Kết quả áp dụng — Đã từ chối toàn bộ công ca</span>
                  </div>

                  <div className="rounded-lg bg-white border border-red-100 p-2.5 space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 shrink-0">Ca làm việc</span>
                      <span className="font-semibold text-slate-900 text-right">
                        {imp.shiftName} ({imp.scheduledWindow}) · {imp.workDate}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 shrink-0">Chi nhánh</span>
                      <span className="font-semibold text-slate-900 text-right">
                        {imp.branchName}
                      </span>
                    </div>
                    {imp.attendanceRecordId && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 shrink-0">Bản ghi chấm công đích</span>
                        <span className="font-mono font-bold text-[#446E8A]">
                          {imp.attendanceRecordId}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 shrink-0">Giờ chấm công thực tế (bảo toàn)</span>
                      <span className="font-mono font-semibold text-slate-900 text-right">
                        {imp.rawActualIn} – {imp.rawActualOut}
                      </span>
                    </div>
                    {imp.rawActualDurationLabel && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 shrink-0">Thời lượng chấm công thực tế</span>
                        <span className="font-mono font-semibold text-slate-800 text-right">
                          {imp.rawActualDurationLabel}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-2 pt-1.5 border-t border-slate-100">
                      <span className="text-slate-600 font-semibold shrink-0">Công ca sau quyết định</span>
                      <span className="font-bold text-red-700 text-right">
                        {imp.resultingShiftPayableLabel}
                      </span>
                    </div>
                  </div>

                  {imp.relatedDecisions.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="font-bold text-slate-800">
                        Quyết định liên quan trên cùng bản ghi chấm công
                      </p>
                      {imp.relatedDecisions.map((rel) => {
                        const relSt = TICKET_STATUS_META[rel.ticketStatus];
                        return (
                          <div
                            key={rel.ticketCode}
                            className="rounded-lg bg-white border border-slate-200 p-2.5 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-bold text-slate-900">
                                {rel.ticketCode}
                              </span>
                              <span
                                className={cn(
                                  "px-1.5 py-0.5 rounded text-[10px] font-semibold border",
                                  relSt.bgClass,
                                  relSt.textClass,
                                  relSt.borderClass
                                )}
                              >
                                Trạng thái Ticket: {relSt.label}
                              </span>
                            </div>
                            <p className="text-slate-600">{rel.relationship}</p>
                            <p className="text-slate-700 font-medium leading-relaxed">
                              {rel.effectiveContributionNote}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {imp.independentTravelSegments.length > 0 && (
                    <div className="space-y-1">
                      <p className="font-bold text-slate-800">
                        Thời gian di chuyển độc lập (không bị từ chối cùng công ca)
                      </p>
                      <ul className="list-disc pl-4 text-[#446E8A] space-y-0.5">
                        {imp.independentTravelSegments.map((seg, i) => (
                          <li key={i}>{seg}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {imp.managerReason && (
                    <p className="text-slate-800 pt-1 border-t border-red-200/70 break-words">
                      <strong>Lý do đã ghi nhận:</strong> {imp.managerReason}
                    </p>
                  )}
                </div>
              );
            })()}

          {/* SC-22 F04 & F05: Clean Terminal Readback for APPROVED / REJECT_DEVIATION_ONLY on threshold-aware tickets */}
          {ticket.status !== "PENDING" &&
            ticket.currentDecision &&
            ticket.currentDecision.decisionCode !== "REJECT_FULL_TICKET" &&
            !ticket.security &&
            !ticket.travel &&
            ticket.violationType !== "MISSING_BOTH" &&
            ticket.deviation?.thresholdPolicyProvenance && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-[11px] text-slate-800">
                <p className="font-bold text-slate-900">
                  Kết quả xét duyệt:{" "}
                  <span
                    className={
                      ticket.status === "APPROVED" ? "text-emerald-700" : "text-red-700"
                    }
                  >
                    {formatTerminalDecisionSummaryLine(ticket)}
                  </span>
                </p>
                {ticket.status === "APPROVED" ? (
                  <>
                    <p className="text-slate-700">
                      Giờ công được tính:{" "}
                      <strong>{payableDisplayLabel}</strong>
                    </p>
                    {rawActualElapsed && (
                      <p className="text-slate-600">
                        Thời lượng chấm công thực tế:{" "}
                        <strong className="font-mono">
                          {formatHoursMinutesVietnamese(rawActualElapsed.minutes)}
                        </strong>{" "}
                        (giờ chấm công thực tế được bảo toàn chỉ đọc).
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-slate-700 leading-relaxed">
                    Không áp dụng Không tính công ca · Dữ liệu chấm công thực tế (
                    <strong className="font-mono">
                      {ticket.rawAttendanceFacts.rawActualInTime} –{" "}
                      {ticket.rawAttendanceFacts.rawActualOutTime}
                    </strong>
                    {rawActualElapsed
                      ? `, ${formatHoursMinutesVietnamese(rawActualElapsed.minutes)}`
                      : ""}
                    ) vẫn được bảo toàn.
                  </p>
                )}
              </div>
            )}

          {/* Penalty / Policy Note: Show eligible actions ONLY while PENDING; show recorded decision when terminal (SC-22 F05) */}
          {ticket.deviation?.penaltyInfo &&
            (ticket.status === "PENDING" ? (
              <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-100 rounded-xl p-2.5 leading-relaxed">
                <strong>Thông tin chính sách:</strong>{" "}
                {formatPolicyNoteForBusinessDisplay(ticket.deviation.penaltyInfo)}
              </p>
            ) : (
              <p className="text-[11px] text-slate-700 bg-slate-50 border border-slate-200/80 rounded-xl p-2.5 leading-relaxed">
                <strong>Quyết định đã ghi nhận:</strong> {formatTerminalDecisionSummaryLine(ticket)}
              </p>
            ))}

          {/* Ticket Items Sub-list (Multi-item visibility: SC-03, SC-15, SC-17, SC-18) */}
          {ticket.items.length > 0 &&
            !(ticket.requestGroup === "ADHOC" && ticket.adhoc?.postHocEvaluation) && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <p className="text-[11px] font-bold text-slate-700">
                Hạng mục trong Ticket ({ticket.items.length})
              </p>
              <div className="space-y-1.5">
                {ticket.items.map((item) => {
                  const itemModeLabel = formatItemSubmissionModeLabel(
                    item,
                    ticket.exceptionClaim.attachments
                  );
                  const displayItemSummary =
                    ticket.status !== "PENDING" && ticket.deviation?.thresholdPolicyProvenance
                      ? formatTerminalDecisionSummaryLine(ticket)
                      : formatTicketItemSummary(
                          item.summary,
                          item.submissionMode ?? ticket.exceptionClaim.submissionMode
                        );
                  return (
                    <div
                      key={item.itemId}
                      className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">
                          {formatTicketItemTitle(item.title)}
                        </p>
                        {itemModeLabel && (
                          <p
                            className={cn(
                              "text-[11px] font-semibold mt-0.5",
                              item.submissionMode === "EVIDENCE_EXCEPTION"
                                ? "text-[#446E8A]"
                                : "text-slate-600"
                            )}
                          >
                            {itemModeLabel}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {displayItemSummary}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "text-[10px] font-bold shrink-0",
                          item.status === "APPROVED"
                            ? "text-emerald-700"
                            : item.status === "REJECTED"
                            ? "text-red-700"
                            : item.status === "CANCELLED"
                            ? "text-slate-500"
                            : "text-amber-700"
                        )}
                      >
                        {TICKET_STATUS_META[item.status].label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Inline Validation Error when attempting to approve without required selection */}
          {inlineValidationError && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-semibold text-red-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{inlineValidationError}</span>
            </div>
          )}
        </section>
        )}

        {/* 7. AUDIT & PROCESSING HISTORY (Lịch sử xử lý — Quiet visual weight) */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <History className="w-4 h-4 text-slate-500" />
              Lịch sử xử lý
            </h3>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              {ticket.decisionHistory.length} sự kiện
            </span>
          </div>

          {ticket.currentDecision && (
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Tóm tắt quyết định hiện tại
              </p>
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900">
                  {formatDecisionLabelForDisplay(ticket.currentDecision.decisionLabel)}
                </span>
              </div>
              <p className="text-[11px] text-slate-600">
                Người xử lý: <strong>{ticket.currentDecision.decidedBy}</strong> (
                {ticket.currentDecision.decidedByRole}) ·{" "}
                <span className="font-mono tabular-nums">{ticket.currentDecision.decidedAt}</span>
              </p>
              {ticket.currentDecision.decisionReason && (
                <p className="text-[11px] text-slate-800 pt-1 border-t border-slate-200 break-words">
                  <strong>Lý do quyết định:</strong> {ticket.currentDecision.decisionReason}
                </p>
              )}
              {ticket.currentDecision.shiftPayableOverrideZero && (
                <p className="text-[11px] font-semibold text-red-700">
                  Công ca được tính = 0 giờ · Giờ chấm công thực tế vẫn được bảo toàn.
                </p>
              )}
            </div>
          )}

          {/* Human-Readable Audit Timeline (Authoritative Event Log — SC11-F04) */}
          <div className="space-y-2 pt-1 border-t border-slate-100">
            <p className="text-[11px] font-semibold text-slate-600">
              Nhật ký sự kiện ({ticket.decisionHistory.length})
            </p>
            {ticket.decisionHistory.map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl border border-slate-100 bg-slate-50/60 p-2.5 space-y-1 text-[11px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{entry.actorName}</span>
                  <span className="font-mono text-slate-500 tabular-nums shrink-0">
                    {entry.timestamp}
                  </span>
                </div>
                <p className="text-slate-700">
                  <span className="font-semibold text-[#446E8A]">
                    {isSc21AutoCancelled && entry.actionType === "CREATED"
                      ? "Đã tạo Ticket Thiếu chấm vào"
                      : formatAuditEventHeadline(entry)}
                  </span>
                </p>
                {entry.reason && (
                  <p className="text-slate-600 break-words">
                    Lý do: {formatAuditReasonForDisplay(entry.reason)}
                  </p>
                )}
                {entry.reconciliationSummary?.required && (
                  <div className="mt-1 rounded-lg bg-amber-50/80 border border-amber-200 px-2 py-1.5 text-[10px] text-amber-950 space-y-0.5">
                    <p className="font-bold text-amber-900">
                      Đối soát giờ ra ({entry.reconciliationSummary.reviewedApprovedOutDisplay})
                    </p>
                    {entry.reconciliationSummary.systemClosedAtDisplay && (
                      <p>
                        Mốc tự đóng: {entry.reconciliationSummary.systemClosedAtDisplay}
                        {entry.reconciliationSummary.closureOverrunMinutes !== null &&
                        entry.reconciliationSummary.exceedsSystemClosedAt
                          ? ` · Vượt ${entry.reconciliationSummary.closureOverrunMinutes} phút`
                          : ""}
                      </p>
                    )}
                    {entry.reconciliationSummary.overlapsStandardShiftSchedule &&
                      entry.reconciliationSummary.scheduleOverlapMinutes !== null && (
                        <p>
                          Giao lịch ca tiêu chuẩn:{" "}
                          {entry.reconciliationSummary.scheduleOverlapMinutes} phút
                          {entry.reconciliationSummary.referenceShiftWindowDisplay
                            ? ` (${entry.reconciliationSummary.referenceShiftWindowDisplay})`
                            : ""}
                        </p>
                      )}
                  </div>
                )}
              </div>
            ))}
            {isSc21AutoCancelled &&
              autoCancelCtx?.relatedLateInStatus === "LINKED" &&
              autoCancelCtx.relatedLateInTicket &&
              relatedLateInAccess?.canViewRelatedTicket && (
                <p className="text-[11px] text-slate-600 pt-1">
                  Tham chiếu liên kết sau Check-in: Ticket đi trễ{" "}
                  <strong className="font-mono text-slate-800">
                    {autoCancelCtx.relatedLateInTicket.ticketCode}
                  </strong>{" "}
                  (xử lý độc lập với Ticket đã hủy này).
                </p>
              )}
          </div>

          {/* Controlled Correction / Hoàn tác Notice for Terminal Tickets */}
          {eligibility.isTerminal &&
            (ticket.status === "APPROVED" || ticket.status === "REJECTED") && (
              <div className="pt-2 border-t border-slate-100">
                {eligibility.canControlledCorrection ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewConcurrencySnapshot({
                        expectedVersion: ticket.version,
                        expectedEvaluationId: ticket.adhoc?.postHocEvaluation?.evaluationId,
                        expectedEvaluationVersion:
                          ticket.adhoc?.postHocEvaluation?.evaluationVersion,
                        expectedDependencyFingerprint:
                          ticket.adhoc?.postHocEvaluation?.dependencyFingerprint,
                      });
                      setShowCorrectionSheet(true);
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F0F6FA] border border-[#558BAD]/40 hover:bg-[#E2EDF4] text-[#375A72] text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Hoàn tác / Điều chỉnh có kiểm soát
                  </button>
                ) : (
                  <p className="text-[11px] text-slate-500 flex items-start gap-1.5">
                    <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                    <span>
                      Hoàn tác không khả dụng:{" "}
                      {eligibility.correctionDisabledReason ||
                        "Ticket ở trạng thái kết thúc chỉ đọc."}
                    </span>
                  </p>
                )}
              </div>
            )}
        </section>

        {/* COLLAPSIBLE TECHNICAL / QA METADATA SECTION — Default: COLLAPSED (R1.1.1 F02, SC11-F04) */}
        <section
          aria-label="Thông tin kỹ thuật (QA / Đối soát)"
          className="rounded-xl bg-slate-100/80 border border-slate-200/80 overflow-hidden"
        >
          <button
            type="button"
            aria-expanded={showTechnicalQa}
            onClick={() => setShowTechnicalQa((v) => !v)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-200/50 transition-colors min-h-[44px]"
          >
            <span className="font-sans font-semibold text-slate-600 text-[11px]">
              Thông tin kỹ thuật (QA / Đối soát)
            </span>
            {showTechnicalQa ? (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
            )}
          </button>

          {showTechnicalQa && (
            <div className="px-3.5 pb-3 pt-2 border-t border-slate-200/70 text-[10px] font-mono text-slate-600 space-y-1.5 break-words">
              <p>
                Kịch bản: {ticket.scenarioCode} · Version: v{ticket.version} · Enum:{" "}
                {ticket.violationType}
              </p>
              <p>
                Submission Mode: {ticket.exceptionClaim.submissionMode}
                {ticket.currentDecision
                  ? ` · Decision: ${ticket.currentDecision.decisionCode}`
                  : ""}
                {ticket.travel?.frsDerivedDesign ? " · Design: FRS-DERIVED MOBILE DESIGN" : ""}
              </p>
              <p>
                Payable Minutes:{" "}
                {ticket.attendance.currentPayableMinutes !== null
                  ? `${ticket.attendance.currentPayableMinutes}m`
                  : "null"}{" "}
                · Source Label: {ticket.attendance.currentPayableLabel}
              </p>
              {ticket.security && (
                <p>
                  Security: {ticket.security.violationType}/{ticket.security.attendanceAction} ·
                  ApprovedTimeSource: {ticket.currentDecision?.approvedTimeSource ?? ticket.security.approvedTimeSource ?? "null"} ·
                  EvidenceGate: {resolveEvidenceGateStatus(ticket).status}
                </p>
              )}
              {ticket.adhoc && (() => {
                const techReadiness = evaluateAdhocFinalizationReadiness(ticket, adhocPolicyConfig);
                return (
                  <>
                    <p>
                      Adhoc: postAuditCompleted={String(Boolean(ticket.adhoc.postAuditCompleted))} ·
                      StandardStatus={techReadiness.standardRangeStatus} · OfficialStatus=
                      {techReadiness.officialRangeStatus} · CandidateStatus=
                      {techReadiness.candidateRangeStatus}
                    </p>
                    {ticket.status === "APPROVED" && !techReadiness.canFinalizeApprove && (
                      <p className="text-red-700 font-semibold">
                        Cảnh báo đối soát lịch sử: Bản ghi đã duyệt trước đó chứa mốc thời gian không
                        hợp lệ ({techReadiness.blockerMessage}). Giữ nguyên trạng thái chỉ đọc để đối
                        soát, không tự động sửa đổi dữ liệu lịch sử.
                      </p>
                    )}
                  </>
                );
              })()}
              {ticket.decisionHistory.some((e) => e.beforeSnapshot || e.afterSnapshot) && (
                <div className="pt-1.5 border-t border-slate-200/80 space-y-1">
                  <p className="font-semibold text-slate-700">
                    Đối soát chuyển trạng thái Audit ({ticket.decisionHistory.length} sự kiện)
                  </p>
                  {ticket.decisionHistory.map((entry) => (
                    <div key={`tech-${entry.id}`} className="space-y-0.5 pl-2 border-l border-slate-300">
                      <p>
                        [{entry.id}] {entry.timestamp} · {entry.actorName} ({entry.actorRole}) ·{" "}
                        {entry.actionType}
                      </p>
                      {entry.beforeSnapshot && <p>Trước: {entry.beforeSnapshot}</p>}
                      {entry.afterSnapshot && <p>Sau: {entry.afterSnapshot}</p>}
                    </div>
                  ))}
                </div>
              )}
              {ticket.travel && ticket.exceptionClaim.systemReason && (
                <p>
                  Ghi chú kỹ thuật Travel (systemReason): {ticket.exceptionClaim.systemReason}
                </p>
              )}
              {autoCancelCtx && (
                <p>
                  AutoCancel: TechnicalReasonCode={autoCancelCtx.technicalReasonCode} ·
                  SnapshotProvenance={creationSnapshot?.provenance ?? "NONE"} ·
                  RelatedLateInStatus={autoCancelCtx.relatedLateInStatus} ·
                  LinkProvenance={autoCancelCtx.relatedLateInTicket?.linkProvenance ?? "NONE"} ·
                  AttendanceEngineRuntime={autoCancelCtx.runtimeEngineStatus}
                </p>
              )}
              {ticket.deviation?.thresholdPolicyProvenance && (
                <p>
                  ThresholdPolicy: Provenance={ticket.deviation.thresholdPolicyProvenance} ·
                  LateInThreshold={ticket.deviation.lateInThresholdMinutes ?? "null"}m ·
                  EarlyOutThreshold={ticket.deviation.earlyOutThresholdMinutes ?? "null"}m ·
                  RejectFullPolicyEligible={String(ticket.rejectFullPolicyEligible !== false)}
                </p>
              )}
              {ticket.currentDecision?.committedRejectFullImpact && (
                <p>
                  CommittedRejectFullImpact: Record=
                  {ticket.currentDecision.committedRejectFullImpact.attendanceRecordId ?? "null"} ·
                  RelatedCount=
                  {ticket.currentDecision.committedRejectFullImpact.relatedDecisions.length} ·
                  RuntimeEngine=
                  {ticket.currentDecision.committedRejectFullImpact.runtimeEngineStatus}
                </p>
              )}
              {ticket.deviation?.noShowThresholdContext && (
                <p>
                  NoShowThresholdContext: Key=No_Show_Threshold · Threshold=
                  {ticket.deviation.noShowThresholdContext.thresholdMinutes}m · TriggeredAt=
                  {ticket.deviation.noShowThresholdContext.triggeredAt} · SingleLifecycle=
                  {ticket.violationType} (không tạo Ticket No-Show độc lập)
                </p>
              )}
              {ticket.violationType === "LATE_OUT_OT" && ticket.deviation && (
                <p>
                  OtPolicyProvenance: Source={ticket.deviation.otPolicySource ?? "UNVERIFIED_UNAVAILABLE"}{" "}
                  · Threshold={ticket.deviation.lateOutThresholdMinutes ?? "null"}m · RecordedOT=
                  {ticket.deviation.recordedOtMinutes ?? ticket.currentDecision?.recordedOtMinutes ?? "null"}m ·
                  CorrectionPolicyEligible={String(ticket.correctionPolicyEligible)}
                </p>
              )}
              {ticket.exceptionClaim.submissionMode === "EVIDENCE_EXCEPTION" && (
                <p>
                  EvidenceIntegrity: Availability={ticket.exceptionClaim.evidenceAvailability} ·
                  Gate={resolveEvidenceGateStatus(ticket).status} · RejectFullPolicyEligible=
                  {String(ticket.rejectFullPolicyEligible !== false)}
                </p>
              )}
              <p>Trạng thái kết nối dữ liệu: CONTRACT_PENDING (DEMO / PREVIEW)</p>
            </div>
          )}
        </section>
      </div>

      {/* SECTION H — STICKY BOTTOM APPROVAL ACTION BAR */}
      <div className="absolute bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 p-3 pb-safe shadow-[0_-4px_16px_rgba(0,0,0,0.06)]">
        {eligibility.isTerminal ? (
          <div className="flex items-center justify-between gap-2 px-1 py-1 text-xs">
            <span className="font-semibold text-slate-600">
              Trạng thái cuối ({stMeta.label}) · Chỉ đọc
            </span>
            <button
              type="button"
              onClick={handleBackNavigation}
              className="min-h-[40px] px-4 rounded-xl bg-slate-900 text-white text-xs font-bold"
            >
              Về danh sách
            </button>
          </div>
        ) : eligibility.isPeriodLocked || !activePersona.permission.canApproveTickets ? (
          <div className="flex items-center justify-between gap-2 px-1 py-1 text-xs">
            <span className="text-slate-600 flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-slate-400 shrink-0" />
              {eligibility.isPeriodLocked
                ? "Kỳ công đã khóa — Không thể thao tác"
                : "Tài khoản Chỉ xem (Read-Only)"}
            </span>
          </div>
        ) : (
          <div className="space-y-2">
            {!eligibility.canApprove && eligibility.approveDisabledReason && (
              <p className="text-[11px] font-medium text-red-700 leading-snug px-1">
                {ticket.violationType === "MISSING_BOTH" &&
                !ticket.exceptionClaim.isEvidenceRegularizationEligible
                  ? "Cần bằng chứng hợp lệ để duyệt công ca · Có thể chọn Từ chối"
                  : eligibility.approveDisabledReason}
              </p>
            )}

            {/* Action Bar: Option E2.2 Canonical Ad-hoc [Từ chối toàn bộ công ca] [Thiết lập giờ công chuẩn (B1) / Duyệt chốt công (B2)] vs Non-Ad-hoc [Từ chối] [Duyệt] */}
            <div className="grid grid-cols-2 gap-2.5">
              {eligibility.isAdhocPostAuditWorkflow ? (
                <button
                  type="button"
                  disabled={!eligibility.canRejectFullTicket}
                  onClick={handleOpenRejectFullPreview}
                  className="min-h-[46px] px-2.5 rounded-xl border border-red-300 bg-red-50 hover:bg-red-100 disabled:opacity-45 text-red-700 text-xs font-bold flex items-center justify-center gap-1 transition-colors"
                >
                  <XCircle className="w-4 h-4 shrink-0" />
                  <span>Từ chối toàn bộ công ca</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!eligibility.canRejectDeviationOnly && !eligibility.canRejectFullTicket}
                  onClick={() => setShowRejectSheet(true)}
                  className="min-h-[46px] px-4 rounded-xl border border-red-300 bg-red-50 hover:bg-red-100 disabled:opacity-45 text-red-700 text-sm font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <XCircle className="w-4 h-4" />
                  Từ chối
                </button>
              )}

              {eligibility.isAdhocPostAuditWorkflow ? (
                !eligibility.adhocStep1Ready ? (
                  <button
                    type="button"
                    disabled={!eligibility.canSetupAndPostAudit}
                    onClick={() => setShowAdhocStep1Modal(true)}
                    className="min-h-[46px] px-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 disabled:opacity-45 text-white text-xs font-bold flex items-center justify-center gap-1 transition-colors"
                  >
                    <Wrench className="w-4 h-4 shrink-0" />
                    <span>Thiết lập giờ công chuẩn (B1)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!eligibility.canApprove || hasDirtyAdhocStep1Draft}
                    onClick={() => openApproveConfirmation(false)}
                    className="min-h-[46px] px-2.5 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] disabled:opacity-45 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Duyệt chốt công (B2)</span>
                  </button>
                )
              ) : ticket.adhoc?.requiresSetupAndPostAudit ? (
                <button
                  type="button"
                  disabled={!eligibility.canSetupAndPostAudit}
                  onClick={() => openApproveConfirmation(true)}
                  className="min-h-[46px] px-3 rounded-xl bg-purple-700 hover:bg-purple-800 disabled:opacity-45 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Wrench className="w-4 h-4 shrink-0" />
                  <span>Thiết lập & Hậu kiểm</span>
                </button>
              ) : ticket.travel ? (
                <button
                  type="button"
                  disabled={
                    !eligibility.canApprove ||
                    !travelNormalChoice ||
                    (ticket.travel.claimedIncidentExceptionMinutes > 0 && !travelIncidentChoice)
                  }
                  onClick={() => openApproveConfirmation(false)}
                  className="min-h-[46px] px-3 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] disabled:opacity-45 text-white text-sm font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  Xác nhận kết quả
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!eligibility.canApprove}
                  onClick={() => openApproveConfirmation(false)}
                  className="min-h-[46px] px-4 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] disabled:opacity-45 text-white text-sm font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Duyệt
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* SCREEN M12 — Evidence Preview Modal */}
      <EvidencePreviewModal
        attachment={previewAttachment}
        availability={ticket.exceptionClaim.evidenceAvailability}
        unavailableReason={ticket.exceptionClaim.evidenceUnavailableReason}
        onClose={() => setPreviewAttachment(null)}
      />

      {/* SCREEN M13 — Approve Confirmation Sheet */}
      <ApproveConfirmSheet
        open={Boolean(approvePreview)}
        preview={approvePreview}
        ticket={ticket}
        isSetupPostAudit={isSetupPostAuditMode}
        onClose={() => {
          setApprovePreview(null);
          setPendingControlledCorrection(null);
          setPreviewConcurrencySnapshot(null);
        }}
        onConfirm={(note) => {
          if (pendingControlledCorrection) {
            executeCommit({
              decisionCode: "APPROVE",
              decisionReason: note?.trim()
                ? `${pendingControlledCorrection.reason} (${note.trim()})`
                : pendingControlledCorrection.reason,
              isControlledCorrection: true,
              correctionPayload: pendingControlledCorrection.payload,
            });
            return;
          }
          executeCommit({
            decisionCode: isSetupPostAuditMode ? "SETUP_AND_POST_AUDIT" : "APPROVE",
            decisionReason: note,
          });
        }}
      />

      {/* SCREEN M14 — Reject Decision Selection Bottom Sheet */}
      <RejectSelectionSheet
        open={showRejectSheet}
        ticket={ticket}
        eligibility={eligibility}
        draftTravelChoices={
          ticket.travel
            ? {
                normalChoice: travelNormalChoice,
                incidentChoice: travelIncidentChoice,
              }
            : undefined
        }
        onClose={() => setShowRejectSheet(false)}
        onSelectRejectDeviation={(reason) =>
          executeCommit({
            decisionCode: "REJECT_DEVIATION_ONLY",
            decisionReason: reason,
          })
        }
        onProceedToRejectFullPreview={handleOpenRejectFullPreview}
      />

      {/* SCREEN M15 — Reject Full Impact Preview */}
      <RejectFullImpactPreviewModal
        open={Boolean(rejectFullPreview)}
        preview={rejectFullPreview}
        initialReason={pendingControlledCorrection?.reason}
        onClose={() => {
          setRejectFullPreview(null);
          setPendingControlledCorrection(null);
          setPreviewConcurrencySnapshot(null);
        }}
        onConfirm={(mandatoryReason) =>
          executeCommit({
            decisionCode: "REJECT_FULL_TICKET",
            decisionReason: mandatoryReason,
            isControlledCorrection: Boolean(pendingControlledCorrection),
            correctionPayload: pendingControlledCorrection?.payload,
          })
        }
      />

      {/* SCREEN M18 — Controlled Correction Sheet */}
      <ControlledCorrectionSheet
        open={showCorrectionSheet}
        ticket={ticket}
        eligibility={eligibility}
        onClose={() => setShowCorrectionSheet(false)}
        onConfirm={handleControlledCorrectionConfirm}
      />

      {/* SCREEN M19 — Ad-hoc Step 1 Standard Work Time Setup Sheet (SC-14) */}
      <AdhocStep1SetupSheet
        open={showAdhocStep1Modal}
        ticket={ticket}
        policyConfig={adhocPolicyConfig}
        onClose={() => setShowAdhocStep1Modal(false)}
        onDirtyChange={setHasDirtyAdhocStep1Draft}
        onSubmit={handleAdhocStep1Submit}
      />

      {/* SCREEN M20 — BD-SC15-03 Approved Out Reconciliation Modal (SC-15 Step 2) */}
      <AdhocApprovedOutReconciliationModal
        open={Boolean(pendingReconciliationModal)}
        item={pendingReconciliationModal?.item ?? null}
        proposedApprovedOutIso={pendingReconciliationModal?.proposedApprovedOutIso ?? null}
        proposedApprovedOutDisplay={pendingReconciliationModal?.proposedApprovedOutDisplay ?? null}
        evaluation={pendingReconciliationModal?.evaluation ?? null}
        onClose={() => setPendingReconciliationModal(null)}
        onPreviewAttachment={(att) => setPreviewAttachment(att)}
        onConfirm={(reconciliation) => {
          if (!pendingReconciliationModal) {
            return { ok: false, message: "Thiếu ngữ cảnh đối soát giờ chấm ra." };
          }
          return handleAdhocItemDecide({
            itemId: pendingReconciliationModal.item.itemId,
            decisionType: "REGULARIZE_MISSING_OUT",
            reconciliation,
          });
        }}
      />
    </div>
  );
}
