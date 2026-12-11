import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowDown,
  ArrowLeftRight,
  Ban,
  Check,
  ExternalLink,
  Lock,
  XCircle,
} from "lucide-react";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import { useMultiDomainApproval } from "@/context/MultiDomainApprovalContext";
import { shiftSwapApprovalAdapter } from "@/services/shiftSwapApprovalAdapter";
import { SKILL_TAG_CATALOG } from "@/data/managerMultiDomainDemoData";
import {
  formatShiftDisplayParts,
  stripTechnicalIdsForOperationalCopy,
} from "@/lib/managerFilterUtils";
import type { ShiftSwapDecisionPreview } from "@/types/managerMultiDomainApproval";
import {
  CollapsibleQaStateInspector,
  CompactEligibilitySummaryCard,
  DecisionPreviewConfirmSheet,
  DomainAccessBlockedView,
  DomainAuditTimelineCard,
  MultiDomainToastBanner,
  MultiDomainTopHeader,
  StickyDecisionFooterBar,
} from "@/components/manager/MultiDomainSharedComponents";
import { formatShiftSwapStatusVi } from "@/screens/manager/ShiftSwapListScreen";

function getEmployeeInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "NV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const ShiftSwapDetailScreen: React.FC = () => {
  const { requestId = "" } = useParams<{ requestId: string }>();
  const navigate = useNavigate();
  const { activePersona } = useManagerApproval();
  const {
    revision,
    bumpRevision,
    getEntityBeforeAfterDiff,
    showMultiDomainToast,
    clearMultiDomainToast,
  } = useMultiDomainApproval();

  const [formState, setFormState] = useState<{
    entityId: string;
    previewState: ShiftSwapDecisionPreview | null;
    note: string;
    sheetError: string | null;
  }>({
    entityId: requestId,
    previewState: null,
    note: "",
    sheetError: null,
  });

  // SW-F11: Synchronous entity-scoped view so switching SW-07 -> SW-08 never leaks draft note/error for even 1 frame
  const previewState = formState.entityId === requestId ? formState.previewState : null;
  const note = formState.entityId === requestId ? formState.note : "";
  const sheetError = formState.entityId === requestId ? formState.sheetError : null;

  // SW-F04 & SW-F11: Clear transient toast and draft dialog state whenever switching tickets/cases or unmounting
  useEffect(() => {
    clearMultiDomainToast();
    setFormState({
      entityId: requestId,
      previewState: null,
      note: "",
      sheetError: null,
    });
    return () => {
      clearMultiDomainToast();
    };
  }, [requestId, clearMultiDomainToast]);

  const detailRes = useMemo(() => {
    void revision;
    return shiftSwapApprovalAdapter.getShiftSwapDetail(requestId, activePersona);
  }, [activePersona, requestId, revision]);

  // SW-F04 & SW-F11: If the active scenario is reset in-place (version drops back to initial seed), clear stale toast and form state
  const observedVersion = detailRes.ok ? detailRes.data.request.version : null;
  const prevVersionRef = useRef<{ id: string; version: number | null }>({
    id: requestId,
    version: observedVersion,
  });
  useEffect(() => {
    if (
      prevVersionRef.current.id === requestId &&
      prevVersionRef.current.version !== null &&
      observedVersion !== null &&
      observedVersion < prevVersionRef.current.version
    ) {
      clearMultiDomainToast();
      setFormState({
        entityId: requestId,
        previewState: null,
        note: "",
        sheetError: null,
      });
    }
    prevVersionRef.current = { id: requestId, version: observedVersion };
  }, [requestId, observedVersion, clearMultiDomainToast]);

  if (detailRes.ok === false) {
    return (
      <DomainAccessBlockedView
        title="Chi tiết Đổi ca"
        message={detailRes.message}
        backRoute="/manager/approvals/shift-swaps"
      />
    );
  }

  const det = detailRes.data;
  const { request, shift, sourceAssignment, requester, recipient } = det;
  const diffRows = getEntityBeforeAfterDiff(request.requestId);
  const shiftParts = formatShiftDisplayParts(shift);

  const canApproveButton =
    det.canManagerAct && det.eligibilityState === "ELIGIBLE";
  const canRejectButton = det.canManagerAct;

  const openDecisionSheet = (decision: "APPROVE" | "REJECT") => {
    const prev = shiftSwapApprovalAdapter.previewShiftSwapDecision(
      { requestId: request.requestId, decision },
      activePersona
    );
    if (prev.ok === false) {
      showMultiDomainToast(prev.message, "ERROR", request.requestId);
      return;
    }
    setFormState({
      entityId: request.requestId,
      previewState: prev.data,
      note: "",
      sheetError: null,
    });
  };

  const closeDecisionSheet = () => {
    setFormState({
      entityId: request.requestId,
      previewState: null,
      note: "",
      sheetError: null,
    });
  };

  const handleConfirmDecision = () => {
    if (!previewState) return;
    if (previewState.decision === "REJECT" && note.trim().length < 3) {
      setFormState((prev) => ({
        ...prev,
        entityId: request.requestId,
        sheetError: "Vui lòng nhập lý do từ chối đổi ca (tối thiểu 3 ký tự).",
      }));
      return;
    }
    const com = shiftSwapApprovalAdapter.commitShiftSwapDecision(
      {
        requestId: previewState.requestId,
        decision: previewState.decision,
        expectedVersion: previewState.expectedVersion,
        expectedSourceAssignmentId: previewState.expectedSourceAssignmentId,
        expectedRecipientEmployeeId: previewState.expectedRecipientEmployeeId,
        previewToken: previewState.previewToken,
        managerNote: note,
      },
      activePersona
    );
    if (com.ok === false) {
      setFormState((prev) => ({
        ...prev,
        entityId: request.requestId,
        sheetError: com.message,
      }));
      bumpRevision();
      return;
    }
    setFormState({
      entityId: request.requestId,
      previewState: null,
      note: "",
      sheetError: null,
    });
    bumpRevision();
    showMultiDomainToast(
      previewState.decision === "APPROVE"
        ? `Đã phê duyệt đổi ca ${request.requestCode} sang ${recipient.employeeName}.`
        : request.swapMode === "TWO_WAY_EXCHANGE"
        ? `Đã từ chối yêu cầu đổi ca hai chiều ${request.requestCode}.`
        : `Đã từ chối yêu cầu đổi ca ${request.requestCode}.`,
      "SUCCESS",
      request.requestId
    );
  };

  const isTwoWay = request.swapMode === "TWO_WAY_EXCHANGE";
  const isPayrollLocked = shift.payrollPeriodStatus === "LOCKED";
  const cleanPayrollPeriodLabel = shift.payrollPeriodLabel
    .replace(/\s*\(Đã khóa\)\s*/gi, "")
    .trim();
  const actualOwner = det.actualShiftOwner ?? null;
  const currentOwnerDisplay = actualOwner
    ? `${actualOwner.employeeName} (${actualOwner.employeeCode})`
    : sourceAssignment.status === "REMOVED_BY_LEAVE"
    ? "Đã gỡ phân công (Nghỉ phép)"
    : "Chưa có nhân sự đứng ca";

  const isTerminal =
    request.status !== "WAITING_MANAGER" && request.status !== "WAITING_PEER";

  const cleanEligibilitySummaryVi = stripTechnicalIdsForOperationalCopy(
    det.eligibilitySummaryVi
  );

  // SW-F01: Lifecycle-aware top Information Card (replaces active eligibility on terminal states,
  // avoiding duplicate "Kết quả xử lý" blocks while preserving historical checks in QA/Audit)
  const topCardPresentation = (() => {
    if (request.status === "APPROVED") {
      return {
        sectionTitle: "Kết quả xử lý",
        tone: "APPROVED_RESULT" as const,
        headlineVi: "Đã chuyển giao ca thành công",
        summaryVi: `Phân công đã được chuyển từ ${requester.employeeName} sang ${recipient.employeeName}.`,
        showEligibilityChecks: false,
      };
    }
    if (request.status === "REJECTED") {
      return {
        sectionTitle: "Kết quả xử lý",
        tone: "REJECTED_RESULT" as const,
        headlineVi: isTwoWay
          ? "Yêu cầu đổi ca hai chiều đã bị từ chối"
          : "Yêu cầu đã bị từ chối",
        summaryVi: isTwoWay
          ? `Không thực hiện đổi ca. Giữ nguyên phân công hiện tại cho ${requester.employeeName}.`
          : `Phân công vẫn thuộc ${requester.employeeName}.`,
        showEligibilityChecks: false,
      };
    }
    if (request.status === "CANCELLED") {
      return {
        sectionTitle: "Kết quả xử lý",
        tone: "TERMINAL_NEUTRAL" as const,
        headlineVi: "Yêu cầu đã bị hủy",
        summaryVi: `Phân công vẫn thuộc ${requester.employeeName}.`,
        showEligibilityChecks: false,
      };
    }
    if (request.status === "EXPIRED") {
      return {
        sectionTitle: "Kết quả xử lý",
        tone: "TERMINAL_NEUTRAL" as const,
        headlineVi: "Yêu cầu đã hết hạn xử lý",
        summaryVi: `Phân công vẫn thuộc ${requester.employeeName}.`,
        showEligibilityChecks: false,
      };
    }
    if (request.status === "INVALIDATED_BY_LEAVE") {
      return {
        sectionTitle: "Kết quả xử lý",
        tone: "TERMINAL_NEUTRAL" as const,
        headlineVi: "Yêu cầu đã đóng tự động",
        summaryVi: stripTechnicalIdsForOperationalCopy(
          request.autoCloseReasonVi ??
            "Yêu cầu đổi ca đã đóng tự động theo biến động lịch làm việc."
        ),
        showEligibilityChecks: false,
      };
    }
    if (request.status === "WAITING_PEER") {
      return {
        sectionTitle: "Điều kiện xử lý",
        tone: "WAITING" as const,
        headlineVi: "Đang chờ người nhận xác nhận",
        summaryVi: stripTechnicalIdsForOperationalCopy(
          det.actionBlockReasonVi ??
            "Quản lý chỉ thực hiện phê duyệt sau khi nhân viên nhận ca đã xác nhận đồng ý."
        ),
        showEligibilityChecks: true,
      };
    }
    if (det.eligibilityState === "CONTRACT_UNVERIFIED") {
      return {
        sectionTitle: "Điều kiện xử lý",
        tone: "CONTRACT_PENDING" as const,
        headlineVi: "Đổi ca hai chiều đang chờ hoàn thiện quy trình hệ thống",
        summaryVi: cleanEligibilitySummaryVi,
        showEligibilityChecks: true,
      };
    }
    if (request.status === "WAITING_MANAGER" && isPayrollLocked) {
      return {
        sectionTitle: "Điều kiện xử lý",
        tone: "LOCKED_PERIOD" as const,
        headlineVi: "Kỳ công đã khóa",
        summaryVi: `${cleanPayrollPeriodLabel} đã khóa sổ. Bạn chỉ có thể xem thông tin, không thể duyệt hoặc từ chối yêu cầu này.`,
        showEligibilityChecks: true,
      };
    }
    if (!det.canManagerAct && request.status === "WAITING_MANAGER") {
      return {
        sectionTitle: "Điều kiện xử lý",
        tone: "BLOCKED" as const,
        headlineVi: "Tài khoản hiện tại không thể phê duyệt yêu cầu này",
        summaryVi: stripTechnicalIdsForOperationalCopy(
          det.actionBlockReasonVi ?? cleanEligibilitySummaryVi
        ),
        showEligibilityChecks: true,
      };
    }
    if (det.eligibilityState === "INELIGIBLE") {
      return {
        sectionTitle: "Điều kiện xử lý",
        tone: "BLOCKED" as const,
        headlineVi: "Chưa đủ điều kiện phê duyệt chuyển ca",
        summaryVi: cleanEligibilitySummaryVi,
        showEligibilityChecks: true,
      };
    }
    return {
      sectionTitle: "Điều kiện xử lý",
      tone: "ELIGIBLE" as const,
      headlineVi: "Đủ điều kiện chuyển giao ca",
      summaryVi: cleanEligibilitySummaryVi,
      showEligibilityChecks: true,
    };
  })();

  // SW-F03: Labor Budget Warning is shown ONLY on pending WAITING_MANAGER detail (never as active warning on terminal card)
  const advisoryNotesVi: string[] = [];
  if (
    request.status === "WAITING_MANAGER" &&
    request.laborBudgetExceededAtBranch
  ) {
    advisoryNotesVi.push(
      "Lưu ý định mức giờ công chi nhánh: Ca đang vượt ngân sách giờ công dự kiến. Quản lý vẫn có thể xét duyệt yêu cầu."
    );
  }

  // SW-F01 + SW-10 + SW-11: Consolidate terminal metadata OR concise scoped conflict context inside top card
  const pendingConflictFooterContent =
    !isTerminal && (det.scheduleConflictContext || det.leaveConflictContext) ? (
      <div className="space-y-2">
        {det.scheduleConflictContext ? (
          <div
            data-testid="swap-schedule-conflict-context"
            className="space-y-1 text-xs"
          >
            <p className="text-[11px] font-semibold text-slate-500">
              Ca phân công bị trùng của người nhận
            </p>
            <div className="grid grid-cols-1 gap-0.5 text-slate-700 tabular-nums">
              <p>
                <span className="text-slate-500">Ca làm việc: </span>
                <span className="font-semibold text-slate-900">
                  {det.scheduleConflictContext.shiftName}
                </span>
              </p>
              <p>
                <span className="text-slate-500">Ngày công & khung giờ: </span>
                <span className="font-semibold text-slate-900">
                  {det.scheduleConflictContext.businessWorkDate} ·{" "}
                  {det.scheduleConflictContext.timeRange}
                </span>
              </p>
              <p>
                <span className="text-slate-500">Chi nhánh: </span>
                <span className="font-medium text-slate-900">
                  {det.scheduleConflictContext.branchName}
                </span>
              </p>
            </div>
          </div>
        ) : null}

        {det.leaveConflictContext ? (
          <div
            data-testid="swap-leave-conflict-context"
            className="space-y-1 text-xs"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-slate-700 tabular-nums">
                <span className="text-slate-500">Đơn nghỉ phép liên quan: </span>
                <span className="font-mono font-semibold text-slate-900">
                  {det.leaveConflictContext.requestCode ?? "Ngoài phạm vi hiển thị"}
                </span>
                <span className="text-slate-400" aria-hidden="true">
                  {" "}
                  ·{" "}
                </span>
                <span className="font-medium text-slate-700">
                  {det.leaveConflictContext.statusLabelVi}
                </span>
              </p>
              {det.leaveConflictContext.canOpenDetail &&
              det.leaveConflictContext.detailRoute ? (
                <button
                  type="button"
                  data-testid="swap-leave-conflict-link"
                  onClick={() =>
                    navigate(det.leaveConflictContext!.detailRoute!)
                  }
                  className="min-h-[36px] text-xs font-semibold text-[#558BAD] hover:text-[#446E8A] inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <span>Xem chi tiết đơn nghỉ phép</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    ) : null;

  const terminalFooterContent = isTerminal ? (
    <div data-testid="swap-terminal-decision-meta" className="space-y-1.5">
      {request.decidedByName || request.decidedAtDisplay ? (
        <p className="text-[11px] text-slate-600 tabular-nums">
          {request.decidedByName ? `Người xử lý: ${request.decidedByName}` : ""}
          {request.decidedByName && request.decidedAtDisplay ? " · " : ""}
          {request.decidedAtDisplay
            ? `Thời điểm xử lý: ${request.decidedAtDisplay}`
            : ""}
        </p>
      ) : null}
      {request.managerDecisionNote ? (
        <div>
          <span className="text-[11px] text-slate-500 block">
            {request.status === "REJECTED"
              ? "Lý do từ chối:"
              : "Ghi chú xử lý:"}
          </span>
          <p className="text-xs text-slate-900 font-medium mt-0.5 leading-relaxed">
            {request.managerDecisionNote}
          </p>
        </div>
      ) : null}
    </div>
  ) : (
    pendingConflictFooterContent
  );

  // SW-F02: Lifecycle-aware Transfer Direction & Owner Highlight (preserving original requester/recipient snapshot)
  const transferDirectionPresentation = (() => {
    if (request.status === "APPROVED") {
      return {
        labelVi: "Đã chuyển giao ca",
        icon: "ARROW_APPROVED" as const,
        connectorClass: "text-emerald-700",
        requesterBoxClass: "bg-slate-50",
        requesterHeaderVi: "Người nhường ca",
        requesterBadgeVi: null as string | null,
        recipientBoxClass: "bg-emerald-50/90",
        recipientHeaderVi: "Người nhận ca",
        recipientBadgeVi: "Đang giữ phân công mới",
      };
    }
    if (request.status === "REJECTED") {
      return {
        labelVi: "Không chuyển giao ca",
        icon: "REJECTED" as const,
        connectorClass: "text-rose-700",
        requesterBoxClass: "bg-[#F0F6FA]",
        requesterHeaderVi: "Người nhường ca",
        requesterBadgeVi: "Vẫn giữ phân công",
        recipientBoxClass: "bg-slate-50",
        recipientHeaderVi: "Người nhận ca",
        recipientBadgeVi: null as string | null,
      };
    }
    if (request.status === "CANCELLED") {
      return {
        labelVi: "Đã hủy chuyển giao",
        icon: "CANCELLED" as const,
        connectorClass: "text-slate-600",
        requesterBoxClass: "bg-[#F0F6FA]/70",
        requesterHeaderVi: "Người nhường ca",
        requesterBadgeVi: "Vẫn giữ phân công",
        recipientBoxClass: "bg-slate-50",
        recipientHeaderVi: "Người nhận ca",
        recipientBadgeVi: null as string | null,
      };
    }
    if (
      request.status === "EXPIRED" ||
      request.status === "INVALIDATED_BY_LEAVE"
    ) {
      return {
        labelVi: "Không chuyển giao ca",
        icon: "CANCELLED" as const,
        connectorClass: "text-slate-600",
        requesterBoxClass: "bg-slate-50",
        requesterHeaderVi: "Người nhường ca",
        requesterBadgeVi:
          sourceAssignment.status === "ACTIVE" &&
          sourceAssignment.employeeId === requester.employeeId
            ? "Vẫn giữ phân công"
            : null,
        recipientBoxClass: "bg-slate-50",
        recipientHeaderVi: "Người nhận ca",
        recipientBadgeVi: null as string | null,
      };
    }
    return {
      labelVi: "Chuyển giao dự kiến",
      icon: "ARROW_PENDING" as const,
      connectorClass: "text-[#558BAD]",
      requesterBoxClass: "bg-slate-50",
      requesterHeaderVi: "Người nhường ca",
      requesterBadgeVi: null as string | null,
      recipientBoxClass: "bg-[#F0F6FA]/70",
      recipientHeaderVi: "Người nhận ca",
      recipientBadgeVi: null as string | null,
    };
  })();

  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      <MultiDomainTopHeader
        title="Chi tiết Đổi ca"
        requestCode={request.requestCode}
        backRoute="/manager/approvals/shift-swaps"
      />
      <MultiDomainToastBanner expectedEntityId={request.requestId} />

      <div className="p-4 space-y-3.5">
        {/* 1. State-Aware Top Information / Processing Result Card (SW-F01 & SW-F03) */}
        <CompactEligibilitySummaryCard
          sectionTitle={topCardPresentation.sectionTitle}
          tone={topCardPresentation.tone}
          headlineVi={topCardPresentation.headlineVi}
          summaryVi={topCardPresentation.summaryVi}
          advisoryNotesVi={advisoryNotesVi}
          detailChecks={
            topCardPresentation.showEligibilityChecks
              ? det.validationChecks
              : []
          }
          footerContent={terminalFooterContent}
        />

        {/* 2. Thông tin yêu cầu */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              Thông tin yêu cầu
            </h2>
            <span
              className={`text-xs font-bold ${
                request.status === "WAITING_MANAGER"
                  ? "text-amber-700"
                  : request.status === "APPROVED"
                  ? "text-emerald-700"
                  : request.status === "REJECTED"
                  ? "text-rose-700"
                  : "text-slate-600"
              }`}
            >
              {formatShiftSwapStatusVi(request.status)}
            </span>
          </div>

          <div className="divide-y divide-slate-100 text-xs">
            <div className="py-2 first:pt-0 flex items-baseline justify-between gap-3">
              <span className="text-slate-500">Mã yêu cầu</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {request.requestCode}
              </span>
            </div>
            <div className="py-2 flex items-baseline justify-between gap-3">
              <span className="text-slate-500">Loại yêu cầu</span>
              <span className="font-medium text-slate-900">
                {request.swapMode === "TWO_WAY_EXCHANGE"
                  ? "Đổi ca hai chiều"
                  : "Nhường ca một chiều"}
              </span>
            </div>
            <div className="py-2 last:pb-0 flex items-baseline justify-between gap-3 tabular-nums">
              <span className="text-slate-500">Thời điểm gửi</span>
              <span className="font-medium text-slate-900">
                {request.submittedAtDisplay}
              </span>
            </div>
          </div>
        </section>

        {/* 3. Ca làm việc liên quan (Zero duplicate time range — R1.2.2 §22) */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
          <h2 className="text-sm font-bold text-slate-900">
            Ca làm việc liên quan
          </h2>
          <div className="divide-y divide-slate-100 text-xs">
            <div className="py-2 first:pt-0 flex items-baseline justify-between gap-3">
              <span className="text-slate-500">
                {shiftParts.hasTemplateScheduleMismatch
                  ? "Tên ca mẫu"
                  : "Ca làm việc"}
              </span>
              <span className="font-semibold text-slate-900 text-right">
                {shiftParts.hasTemplateScheduleMismatch
                  ? shiftParts.rawShiftName
                  : shiftParts.cleanShiftName}
              </span>
            </div>
            <div className="py-2 flex items-baseline justify-between gap-3 tabular-nums">
              <span className="text-slate-500">Ngày công & khung giờ</span>
              <span className="font-semibold text-slate-900 text-right">
                {shift.businessWorkDate} · {shiftParts.actualTimeRange}
              </span>
            </div>
            <div className="py-2 flex items-baseline justify-between gap-3">
              <span className="text-slate-500">Chi nhánh</span>
              <span className="font-medium text-slate-900 text-right">
                {shift.branchName}
              </span>
            </div>
            <div className="py-2 flex items-baseline justify-between gap-3">
              <span className="text-slate-500">Vị trí trên ca</span>
              <span className="font-semibold text-slate-900">
                {request.transferredSkillLabelVi}
              </span>
            </div>
            <div className="py-2 flex items-baseline justify-between gap-3">
              <span className="text-slate-500">Trạng thái ca</span>
              <span className="font-medium text-slate-900">
                {shift.publishState === "PUBLISHED"
                  ? "Đã phát hành"
                  : "Chờ phát hành"}
              </span>
            </div>
            <div
              data-testid="swap-payroll-period-row"
              className="py-2 flex items-center justify-between gap-3"
            >
              <span className="text-slate-500">Kỳ công</span>
              <span className="inline-flex items-center gap-1.5 text-right flex-wrap justify-end">
                <span className="font-medium text-slate-900">
                  {cleanPayrollPeriodLabel} —
                </span>
                {isPayrollLocked ? (
                  <span
                    data-testid="swap-payroll-period-badge"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-700 text-[11px] font-semibold"
                  >
                    <Lock className="w-3 h-3 shrink-0" />
                    <span>Đã khóa</span>
                  </span>
                ) : (
                  <span
                    data-testid="swap-payroll-period-badge"
                    className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-semibold"
                  >
                    Đang mở
                  </span>
                )}
              </span>
            </div>
            <div className="py-2 last:pb-0 flex items-baseline justify-between gap-3">
              <span className="text-slate-500">Nhân sự đứng ca hiện tại</span>
              <span
                data-testid="swap-current-assignment-owner"
                className="font-semibold text-slate-900 text-right"
              >
                {currentOwnerDisplay}
              </span>
            </div>
          </div>
        </section>

        {/* 4. Thông tin nhường ca (ONE_WAY) vs Thông tin đổi ca hai chiều (TWO_WAY — SW-15) */}
        {isTwoWay ? (
          <section
            data-testid="swap-two-way-section"
            className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5"
          >
            <h2 className="text-sm font-bold text-slate-900">
              Thông tin đổi ca hai chiều
            </h2>

            <div className="space-y-2">
              {/* Bên A: Ca nguồn thực có */}
              <div
                data-testid="swap-two-way-side-a"
                className={`${
                  request.status === "REJECTED" ? "bg-[#F0F6FA]" : "bg-slate-50"
                } rounded-xl p-3.5 space-y-2`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Bên đề nghị đổi ca (Ca A)
                  </span>
                  {request.status === "REJECTED" ? (
                    <span
                      data-testid="swap-requester-owner-highlight"
                      className="text-[11px] font-bold text-[#446E8A]"
                    >
                      Vẫn giữ phân công
                    </span>
                  ) : null}
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-full bg-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0">
                    {getEmployeeInitials(requester.employeeName)}
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-bold text-slate-900 leading-snug break-words">
                      {requester.employeeName}
                    </p>
                    <p className="text-xs text-slate-600 tabular-nums">
                      <span>{requester.employeeCode}</span>
                      <span aria-hidden="true"> · </span>
                      <span>Vị trí: {request.transferredSkillLabelVi}</span>
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {shiftParts.cleanShiftName} · {shift.businessWorkDate} ·{" "}
                      {shiftParts.actualTimeRange}
                    </p>
                  </div>
                </div>
              </div>

              {/* Trạng thái quan hệ hai chiều (NEVER uses one-way transfer arrow/wording) */}
              <div
                data-testid="swap-two-way-connector"
                className={`flex items-center justify-center gap-1.5 py-0.5 text-xs font-semibold ${
                  request.status === "REJECTED"
                    ? "text-rose-700"
                    : det.counterpartShift && det.counterpartAssignment
                    ? "text-[#558BAD]"
                    : "text-amber-700"
                }`}
              >
                {request.status === "REJECTED" ? (
                  <>
                    <Ban className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Không thực hiện đổi ca</span>
                  </>
                ) : isTerminal ? (
                  <>
                    <XCircle className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>Không thực hiện đổi ca</span>
                  </>
                ) : det.counterpartShift && det.counterpartAssignment ? (
                  <>
                    <ArrowLeftRight className="w-4 h-4 text-[#558BAD] shrink-0" />
                    <span>Đề nghị trao đổi hai chiều (A ↔ B)</span>
                  </>
                ) : (
                  <>
                    <ArrowLeftRight className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>Chưa hỗ trợ đầy đủ nghiệp vụ đổi ca hai chiều</span>
                  </>
                )}
              </div>

              {/* Bên B: Chỉ hiển thị ca đối ứng khi có dữ liệu thực; không tạo dữ liệu giả */}
              <div
                data-testid="swap-two-way-side-b"
                className="bg-slate-50 rounded-xl p-3.5 space-y-2"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Bên đối ứng (Ca B)
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-full bg-[#558BAD]/15 text-[#446E8A] text-xs font-bold flex items-center justify-center shrink-0">
                    {getEmployeeInitials(recipient.employeeName)}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div>
                      <p className="text-sm font-bold text-slate-900 leading-snug break-words">
                        {recipient.employeeName}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {recipient.employeeCode}
                      </p>
                    </div>
                    {det.counterpartShift && det.counterpartAssignment ? (
                      <p className="text-xs text-slate-600 tabular-nums">
                        {formatShiftDisplayParts(det.counterpartShift).cleanShiftName} ·{" "}
                        {det.counterpartShift.businessWorkDate} ·{" "}
                        {formatShiftDisplayParts(det.counterpartShift).actualTimeRange} ·{" "}
                        {det.counterpartAssignment.assignedSkillLabelVi}
                      </p>
                    ) : (
                      <p
                        data-testid="swap-two-way-missing-counterpart"
                        className="text-xs text-amber-800 leading-relaxed"
                      >
                        Chưa có dữ liệu ca/phân công đối ứng trong hợp đồng hiện tại. Hệ thống chưa hỗ trợ phê duyệt đổi ca hai chiều.
                      </p>
                    )}
                    <p
                      data-testid="swap-recipient-consent-line"
                      className={`text-xs font-medium pt-0.5 flex items-center gap-1 tabular-nums ${
                        request.peerAccepted
                          ? "text-emerald-700"
                          : "text-amber-700"
                      }`}
                    >
                      {request.peerAccepted ? (
                        <>
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Đã xác nhận nhận ca
                            {request.peerAcceptedAtDisplay
                              ? ` · ${request.peerAcceptedAtDisplay}`
                              : ""}
                          </span>
                        </>
                      ) : (
                        <span>Chờ người nhận xác nhận</span>
                      )}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        ) : (
        <section
          data-testid="swap-transfer-direction-section"
          className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5"
        >
          <h2 className="text-sm font-bold text-slate-900">
            Thông tin nhường ca
          </h2>

          <div className="space-y-2">
            {/* Người nhường ca (Original Historical Requester Preserved) */}
            <div
              data-testid="swap-requester-card"
              className={`${transferDirectionPresentation.requesterBoxClass} rounded-xl p-3.5 space-y-2`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500">
                  {transferDirectionPresentation.requesterHeaderVi}
                </span>
                {transferDirectionPresentation.requesterBadgeVi ? (
                  <span
                    data-testid="swap-requester-owner-highlight"
                    className="text-[11px] font-bold text-[#446E8A]"
                  >
                    {transferDirectionPresentation.requesterBadgeVi}
                  </span>
                ) : null}
              </div>
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-full bg-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0">
                  {getEmployeeInitials(requester.employeeName)}
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-sm font-bold text-slate-900 leading-snug break-words">
                    {requester.employeeName}
                  </p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    <span>{requester.employeeCode}</span>
                    <span aria-hidden="true"> · </span>
                    <span>Vị trí: {request.transferredSkillLabelVi}</span>
                  </p>
                </div>
              </div>
            </div>

            {/* State-Aware Transfer Direction Connector */}
            <div
              data-testid="swap-transfer-direction-connector"
              className={`flex items-center justify-center gap-1.5 py-0.5 text-xs font-semibold ${transferDirectionPresentation.connectorClass}`}
            >
              {transferDirectionPresentation.icon === "ARROW_PENDING" ? (
                <ArrowDown className="w-4 h-4 text-[#558BAD] shrink-0" />
              ) : transferDirectionPresentation.icon === "ARROW_APPROVED" ? (
                <ArrowDown className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : transferDirectionPresentation.icon === "REJECTED" ? (
                <Ban className="w-4 h-4 text-rose-600 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 text-slate-500 shrink-0" />
              )}
              <span>{transferDirectionPresentation.labelVi}</span>
            </div>

            {/* Người nhận ca (Original Historical Recipient Preserved) */}
            <div
              data-testid="swap-recipient-card"
              className={`${transferDirectionPresentation.recipientBoxClass} rounded-xl p-3.5 space-y-2`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500">
                  {transferDirectionPresentation.recipientHeaderVi}
                </span>
                {transferDirectionPresentation.recipientBadgeVi ? (
                  <span
                    data-testid="swap-recipient-owner-highlight"
                    className="text-[11px] font-bold text-emerald-700"
                  >
                    {transferDirectionPresentation.recipientBadgeVi}
                  </span>
                ) : null}
              </div>
              <div className="flex items-start gap-3">
                <div
                  className={`w-9 h-9 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                    request.status === "APPROVED"
                      ? "bg-emerald-600/15 text-emerald-800"
                      : "bg-[#558BAD]/15 text-[#446E8A]"
                  }`}
                >
                  {getEmployeeInitials(recipient.employeeName)}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div>
                    <p className="text-sm font-bold text-slate-900 leading-snug break-words">
                      {recipient.employeeName}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {recipient.employeeCode}
                    </p>
                  </div>

                  {/* SW-F09: Distinguish proposed shift position vs actual recipient eligibility */}
                  <div className="space-y-0.5 text-xs">
                    <p
                      data-testid="swap-recipient-position-line"
                      className="text-slate-700 font-medium"
                    >
                      {request.status === "APPROVED"
                        ? `Vị trí: ${request.transferredSkillLabelVi}`
                        : `Vị trí đề nghị nhận: ${request.transferredSkillLabelVi}`}
                    </p>

                    {(() => {
                      const showRecipientContext =
                        request.status === "WAITING_MANAGER" ||
                        request.status === "WAITING_PEER" ||
                        request.status === "REJECTED";
                      if (!showRecipientContext) return null;

                      const failedActive = det.validationChecks.some(
                        (c) => c.code === "RECIPIENT_ACTIVE" && !c.passed
                      );
                      const failedBranch = det.validationChecks.some(
                        (c) => c.code === "RECIPIENT_BRANCH" && !c.passed
                      );
                      const failedSkill = det.validationChecks.some(
                        (c) => c.code === "RECIPIENT_EXACT_SKILL" && !c.passed
                      );
                      if (!failedActive && !failedBranch && !failedSkill) {
                        return null;
                      }

                      const recipientSkillsLabelVi = recipient.activeSkillTags
                        .map((k) => SKILL_TAG_CATALOG[k]?.labelVi ?? k)
                        .join(", ");
                      const recipientBranchesLabelVi =
                        recipient.activeWorkingBranchNames.join(", ");

                      return (
                        <div
                          data-testid="swap-recipient-contextual-eligibility"
                          className="pt-0.5 space-y-0.5"
                        >
                          {request.status === "REJECTED" ? (
                            <p className="text-[11px] font-medium text-slate-500">
                              Đối chiếu điều kiện nhân sự hiện tại (không phải snapshot thời điểm xử lý):
                            </p>
                          ) : null}

                          {failedActive ? (
                            <>
                              <p className="text-slate-600">
                                Trạng thái nhân sự hiện tại:{" "}
                                <span className="font-semibold text-slate-900">
                                  Ngừng hoạt động
                                </span>
                              </p>
                              <p className="text-rose-700 font-semibold">
                                Nhân viên không còn hoạt động, không thể nhận ca.
                              </p>
                            </>
                          ) : null}

                          {failedBranch ? (
                            <>
                              <p className="text-slate-600">
                                Chi nhánh được phép làm việc:{" "}
                                <span className="font-semibold text-slate-900">
                                  {recipientBranchesLabelVi || "Chưa gán chi nhánh"}
                                </span>
                              </p>
                              <p className="text-rose-700 font-semibold">
                                Không đủ điều kiện nhận ca tại chi nhánh {shift.branchName}.
                              </p>
                            </>
                          ) : null}

                          {failedSkill ? (
                            <>
                              <p className="text-slate-600">
                                Kỹ năng hiện có:{" "}
                                <span className="font-semibold text-slate-900">
                                  {recipientSkillsLabelVi || "Chưa có kỹ năng"}
                                </span>
                              </p>
                              <p className="text-rose-700 font-semibold">
                                Không đáp ứng kỹ năng {request.transferredSkillLabelVi}.
                              </p>
                            </>
                          ) : null}
                        </div>
                      );
                    })()}
                  </div>

                  {/* SW-F10: Preserve Historical Consent regardless of recipient eligibility or REJECTED status */}
                  <p
                    data-testid="swap-recipient-consent-line"
                    className={`text-xs font-medium pt-0.5 flex items-center gap-1 tabular-nums ${
                      request.peerAccepted
                        ? "text-emerald-700"
                        : "text-amber-700"
                    }`}
                  >
                    {request.peerAccepted ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Đã xác nhận nhận ca
                          {request.peerAcceptedAtDisplay
                            ? ` · ${request.peerAcceptedAtDisplay}`
                            : ""}
                        </span>
                      </>
                    ) : (
                      <span>Chờ người nhận xác nhận</span>
                    )}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
        )}

        {/* 5. Lý do yêu cầu */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 text-xs">
          <h2 className="text-sm font-bold text-slate-900">Lý do yêu cầu</h2>
          <p className="text-slate-700 leading-relaxed">
            {request.employeeReason}
          </p>
        </section>

        {/* 6. Lịch sử xử lý (Default-Collapsed — R1.2.2 §27) */}
        <DomainAuditTimelineCard
          entityKey={request.requestId}
          events={request.auditTrail}
        />

        {/* 7. Thông tin kỹ thuật / QA / Đối soát (Preserves Historical Validation, Business Clock & Notification Status) */}
        <CollapsibleQaStateInspector
          entityId={request.requestId}
          scenarioCode={request.scenarioCode}
          technicalFields={[
            { label: "Request ID", value: request.requestId },
            { label: "Swap Mode", value: request.swapMode },
            { label: "Status Enum", value: request.status },
            { label: "Version", value: `v${request.version}` },
            {
              label: "Thời điểm nghiệp vụ mô phỏng (Simulated Business Clock)",
              value: `${det.businessClockDisplayVi} (${det.businessClockIso})`,
            },
            {
              label: "Mốc khóa đổi ca (Time Fence Cutoff)",
              value: det.timeFencePolicyLabelVi,
            },
            {
              label: "Thời điểm thực thi kiểm thử thực tế (Actual Execution Clock)",
              value:
                request.decidedActualExecutedAtDisplay ??
                "Chưa phát sinh quyết định trong phiên này",
            },
            {
              label: "Trạng thái thông báo A & B (Notification)",
              value: request.notificationDeliveryRecord
                ? `[${request.notificationDeliveryRecord.status}] ${request.notificationDeliveryRecord.summaryVi}`
                : "NOT_VERIFIED (Chưa duyệt hoặc chưa tích hợp Push/SMS production)",
            },
            { label: "Shift Instance ID", value: shift.shiftInstanceId },
            {
              label: "Payroll Period",
              value: `${shift.payrollPeriodId} · ${cleanPayrollPeriodLabel} (${shift.payrollPeriodStatus})`,
            },
            {
              label: "Assignment ID / Assignment Lineage",
              value: det.assignmentLineage
                ? `${det.assignmentLineage.assignmentLineageChain.join(" → ")} (${sourceAssignment.assignedSkillTagId})`
                : `${sourceAssignment.assignmentId} (${sourceAssignment.assignedSkillTagId})`,
            },
            ...(det.assignmentLineage?.previousSwapRequestCode
              ? [
                  {
                    label: "Mã yêu cầu chuyển nhượng trước đó",
                    value: `${det.assignmentLineage.previousSwapRequestCode} (${det.assignmentLineage.previousSwapRequestId})`,
                  },
                  {
                    label: "Trạng thái yêu cầu trước đó",
                    value: det.assignmentLineage.previousSwapRequestStatus
                      ? `${formatShiftSwapStatusVi(det.assignmentLineage.previousSwapRequestStatus)} (${det.assignmentLineage.previousSwapRequestStatus})`
                      : "Không xác định",
                  },
                  ...(det.assignmentLineage.previousAssignmentOwner
                    ? [
                        {
                          label: "Previous Assignment Owner",
                          value: `${det.assignmentLineage.previousAssignmentOwner.employeeName} (${det.assignmentLineage.previousAssignmentOwner.employeeCode})`,
                        },
                      ]
                    : []),
                ]
              : []),
            {
              label: "Current Assignment Owner",
              value: currentOwnerDisplay,
            },
            {
              label: "Assignment Owner Before/After Decision",
              value: (() => {
                const lin = det.assignmentLineage;
                const beforeStr = `${requester.employeeName} (${requester.employeeCode})`;
                if (!lin || !lin.ownerAfterDecision) {
                  return `Trước: ${beforeStr} → Sau: Chưa phát sinh quyết định`;
                }
                const afterStr = `${lin.ownerAfterDecision.employeeName} (${lin.ownerAfterDecision.employeeCode})`;
                return request.status === "REJECTED"
                  ? `Trước: ${beforeStr} → Sau: ${afterStr} (Giữ nguyên)`
                  : `Trước: ${beforeStr} → Sau: ${afterStr}`;
              })(),
            },
            {
              label: "Requester Skills",
              value: requester.activeSkillTags
                .map((k) => SKILL_TAG_CATALOG[k].labelVi)
                .join(", "),
            },
            {
              label: "Recipient Skills",
              value: recipient.activeSkillTags
                .map((k) => SKILL_TAG_CATALOG[k].labelVi)
                .join(", "),
            },
            {
              label: "Recipient Working Branches",
              value: recipient.activeWorkingBranchNames.join(", "),
            },
          ]}
          validationChecks={det.validationChecks}
          diffRows={diffRows}
        />
      </div>

      {/* Sticky Decision Footer (only when Manager can act) */}
      {det.canManagerAct ? (
        <StickyDecisionFooterBar
          canApprove={canApproveButton}
          canReject={canRejectButton}
          approveLabel="Duyệt đổi ca"
          rejectLabel="Từ chối"
          disabledHintVi={
            !canApproveButton
              ? isTwoWay
                ? "Đổi ca hai chiều chưa hỗ trợ phê duyệt tự động — chỉ có thể Từ chối để đóng yêu cầu."
                : "Yêu cầu không thỏa điều kiện duyệt chuyển ca — chỉ có thể Từ chối để đóng yêu cầu."
              : null
          }
          onApproveClick={() => openDecisionSheet("APPROVE")}
          onRejectClick={() => openDecisionSheet("REJECT")}
        />
      ) : null}

      <DecisionPreviewConfirmSheet
        key={request.requestId}
        open={Boolean(previewState)}
        decision={previewState?.decision ?? "APPROVE"}
        title={
          previewState?.decision === "APPROVE"
            ? "Xác nhận phê duyệt Đổi ca"
            : "Xác nhận từ chối Đổi ca"
        }
        mandatoryCalloutVi={previewState?.irreversibleNoticeVi}
        summaryRows={
          previewState
            ? [
                { label: "Ca làm việc", value: previewState.shiftSummaryVi },
                {
                  label: "Tác động phân công",
                  value: previewState.transferSummaryVi,
                },
                {
                  label: "Vị trí kỹ năng",
                  value: previewState.skillPreservedLabelVi,
                },
              ]
            : []
        }
        warningsVi={
          previewState?.decision === "APPROVE"
            ? previewState.warningsVi
            : []
        }
        note={note}
        onNoteChange={(val) => {
          setFormState((prev) => ({
            ...prev,
            entityId: request.requestId,
            note: val,
            sheetError: null,
          }));
        }}
        minRejectReasonLength={3}
        errorMessageVi={sheetError}
        onClose={closeDecisionSheet}
        onConfirm={handleConfirmDecision}
      />
    </div>
  );
};
