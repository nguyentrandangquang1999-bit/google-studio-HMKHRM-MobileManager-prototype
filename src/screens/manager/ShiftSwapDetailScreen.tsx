import React, { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { ArrowDown, Check } from "lucide-react";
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
  const { activePersona } = useManagerApproval();
  const {
    revision,
    bumpRevision,
    getEntityBeforeAfterDiff,
    showMultiDomainToast,
  } = useMultiDomainApproval();

  const [previewState, setPreviewState] =
    useState<ShiftSwapDecisionPreview | null>(null);
  const [note, setNote] = useState("");
  const [sheetError, setSheetError] = useState<string | null>(null);

  const detailRes = useMemo(() => {
    void revision;
    return shiftSwapApprovalAdapter.getShiftSwapDetail(requestId, activePersona);
  }, [activePersona, requestId, revision]);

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
    setSheetError(null);
    const prev = shiftSwapApprovalAdapter.previewShiftSwapDecision(
      { requestId: request.requestId, decision },
      activePersona
    );
    if (prev.ok === false) {
      showMultiDomainToast(prev.message, "ERROR");
      return;
    }
    setNote("");
    setPreviewState(prev.data);
  };

  const handleConfirmDecision = () => {
    if (!previewState) return;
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
      setSheetError(com.message);
      bumpRevision();
      return;
    }
    setPreviewState(null);
    bumpRevision();
    showMultiDomainToast(
      previewState.decision === "APPROVE"
        ? `Đã phê duyệt đổi ca ${request.requestCode} sang ${recipient.employeeName}.`
        : `Đã từ chối yêu cầu đổi ca ${request.requestCode}.`,
      "SUCCESS"
    );
  };

  const currentOwner =
    sourceAssignment.employeeId === recipient.employeeId
      ? recipient
      : requester;

  const isTerminal =
    request.status !== "WAITING_MANAGER" && request.status !== "WAITING_PEER";

  const cleanEligibilitySummaryVi = stripTechnicalIdsForOperationalCopy(
    det.eligibilitySummaryVi
  );

  const eligibilityPresentation = (() => {
    if (request.status === "WAITING_PEER") {
      return {
        tone: "WAITING" as const,
        headlineVi: "Đang chờ người nhận xác nhận",
        summaryVi: stripTechnicalIdsForOperationalCopy(
          det.actionBlockReasonVi ??
            "Quản lý chỉ thực hiện phê duyệt sau khi nhân viên nhận ca đã xác nhận đồng ý."
        ),
      };
    }
    if (det.eligibilityState === "CONTRACT_UNVERIFIED") {
      return {
        tone: "CONTRACT_PENDING" as const,
        headlineVi: "Đổi ca hai chiều đang chờ hoàn thiện quy trình hệ thống",
        summaryVi: cleanEligibilitySummaryVi,
      };
    }
    if (!det.canManagerAct && request.status === "WAITING_MANAGER") {
      return {
        tone: "BLOCKED" as const,
        headlineVi: "Tài khoản hiện tại không thể phê duyệt yêu cầu này",
        summaryVi: stripTechnicalIdsForOperationalCopy(
          det.actionBlockReasonVi ?? cleanEligibilitySummaryVi
        ),
      };
    }
    if (det.eligibilityState === "INELIGIBLE") {
      return {
        tone: "BLOCKED" as const,
        headlineVi: "Chưa đủ điều kiện phê duyệt chuyển ca",
        summaryVi: cleanEligibilitySummaryVi,
      };
    }
    return {
      tone: "ELIGIBLE" as const,
      headlineVi: "Đủ điều kiện chuyển giao ca",
      summaryVi: cleanEligibilitySummaryVi,
    };
  })();

  const advisoryNotesVi: string[] = [];
  if (request.laborBudgetExceededAtBranch) {
    advisoryNotesVi.push(
      "Lưu ý định mức giờ công chi nhánh: Ca đang vượt ngân sách giờ công dự kiến. Quản lý vẫn có thể xét duyệt yêu cầu."
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      <MultiDomainTopHeader
        title="Chi tiết Đổi ca"
        requestCode={request.requestCode}
        backRoute="/manager/approvals/shift-swaps"
      />
      <MultiDomainToastBanner />

      <div className="p-4 space-y-3.5">
        {/* 1. Top Eligibility / Operational Status Card (R1.2.2 §29 & §32) */}
        <CompactEligibilitySummaryCard
          sectionTitle="Điều kiện xử lý"
          tone={eligibilityPresentation.tone}
          headlineVi={eligibilityPresentation.headlineVi}
          summaryVi={eligibilityPresentation.summaryVi}
          advisoryNotesVi={advisoryNotesVi}
          detailChecks={det.validationChecks}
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
            <div className="py-2 last:pb-0 flex items-baseline justify-between gap-3">
              <span className="text-slate-500">Nhân sự đứng ca hiện tại</span>
              <span className="font-semibold text-slate-900 text-right">
                {currentOwner.employeeName} ({currentOwner.employeeCode})
              </span>
            </div>
          </div>
        </section>

        {/* 4. Thông tin nhường ca (Directional Transfer Flow — R1.2.2 §32) */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
          <h2 className="text-sm font-bold text-slate-900">
            Thông tin nhường ca
          </h2>

          <div className="space-y-2">
            {/* Người nhường ca */}
            <div className="bg-slate-50 rounded-xl p-3.5 space-y-2">
              <span className="text-[11px] font-semibold text-slate-500 block">
                Người nhường ca
              </span>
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

            {/* Brand Blue Directional Transfer Connector */}
            <div className="flex items-center justify-center gap-1.5 py-0.5 text-xs font-semibold text-[#558BAD]">
              <ArrowDown className="w-4 h-4 text-[#558BAD] shrink-0" />
              <span>
                {request.status === "APPROVED"
                  ? "Chuyển giao ca · Đã chuyển giao"
                  : "Chuyển giao ca · Nhường ca dự kiến"}
              </span>
            </div>

            {/* Người nhận ca */}
            <div className="bg-[#F0F6FA]/70 rounded-xl p-3.5 space-y-2">
              <span className="text-[11px] font-semibold text-slate-500 block">
                Người nhận ca
              </span>
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-full bg-[#558BAD]/15 text-[#446E8A] text-xs font-bold flex items-center justify-center shrink-0">
                  {getEmployeeInitials(recipient.employeeName)}
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-sm font-bold text-slate-900 leading-snug break-words">
                    {recipient.employeeName}
                  </p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    <span>{recipient.employeeCode}</span>
                    <span aria-hidden="true"> · </span>
                    <span>Vị trí: {request.transferredSkillLabelVi}</span>
                  </p>
                  <p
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

        {/* 5. Lý do yêu cầu */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 text-xs">
          <h2 className="text-sm font-bold text-slate-900">Lý do yêu cầu</h2>
          <p className="text-slate-700 leading-relaxed">
            {request.employeeReason}
          </p>
        </section>

        {/* 6. Kết quả xử lý */}
        {isTerminal ? (
          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 text-xs">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Kết quả xử lý
              </h2>
              <span
                className={`font-semibold ${
                  request.status === "APPROVED"
                    ? "text-emerald-700"
                    : request.status === "REJECTED"
                    ? "text-rose-700"
                    : "text-slate-700"
                }`}
              >
                {formatShiftSwapStatusVi(request.status)}
              </span>
            </div>
            <p className="text-slate-700 leading-relaxed">
              {request.status === "APPROVED"
                ? `Phân công ca làm việc đã được chuyển giao chính thức từ ${requester.employeeName} sang ${recipient.employeeName}, giữ nguyên vị trí ${request.transferredSkillLabelVi}.`
                : request.status === "REJECTED"
                ? `Yêu cầu đổi ca đã bị từ chối. Phân công ca vẫn thuộc về ${requester.employeeName} (${requester.employeeCode}).`
                : stripTechnicalIdsForOperationalCopy(
                    request.autoCloseReasonVi ??
                      "Yêu cầu đổi ca đã đóng tự động theo biến động lịch làm việc."
                  )}
            </p>
            {request.decidedByName || request.decidedAtDisplay ? (
              <p className="text-[11px] text-slate-500 tabular-nums">
                {request.decidedByName
                  ? `Người xử lý: ${request.decidedByName}`
                  : ""}
                {request.decidedByName && request.decidedAtDisplay ? " · " : ""}
                {request.decidedAtDisplay ?? ""}
              </p>
            ) : null}
            {request.managerDecisionNote ? (
              <div className="pt-2 border-t border-slate-100">
                <span className="text-slate-500 block">Ghi chú xử lý:</span>
                <p className="text-slate-900 font-medium mt-0.5 leading-relaxed">
                  {request.managerDecisionNote}
                </p>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* 7. Lịch sử xử lý (Default-Collapsed — R1.2.2 §27) */}
        <DomainAuditTimelineCard
          entityKey={request.requestId}
          events={request.auditTrail}
        />

        {/* 8. Thông tin kỹ thuật / QA / Đối soát */}
        <CollapsibleQaStateInspector
          entityId={request.requestId}
          scenarioCode={request.scenarioCode}
          technicalFields={[
            { label: "Request ID", value: request.requestId },
            { label: "Swap Mode", value: request.swapMode },
            { label: "Status Enum", value: request.status },
            { label: "Version", value: `v${request.version}` },
            { label: "Shift Instance ID", value: shift.shiftInstanceId },
            {
              label: "Source Assignment ID",
              value: `${sourceAssignment.assignmentId} (${sourceAssignment.assignedSkillTagId})`,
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
              ? "Yêu cầu không thỏa điều kiện duyệt chuyển ca — chỉ có thể Từ chối để đóng yêu cầu."
              : null
          }
          onApproveClick={() => openDecisionSheet("APPROVE")}
          onRejectClick={() => openDecisionSheet("REJECT")}
        />
      ) : null}

      <DecisionPreviewConfirmSheet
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
        warningsVi={previewState?.warningsVi}
        note={note}
        onNoteChange={setNote}
        errorMessageVi={sheetError}
        onClose={() => setPreviewState(null)}
        onConfirm={handleConfirmDecision}
      />
    </div>
  );
};
