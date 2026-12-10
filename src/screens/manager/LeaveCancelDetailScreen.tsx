import React, { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowDown, ExternalLink } from "lucide-react";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import { useMultiDomainApproval } from "@/context/MultiDomainApprovalContext";
import { leaveApprovalAdapter } from "@/services/leaveApprovalAdapter";
import { formatThousandthsToDaysVi } from "@/services/multiDomainApprovalStore";
import { formatShiftDisplayParts } from "@/lib/managerFilterUtils";
import type { LeaveCancelDecisionPreview } from "@/types/managerMultiDomainApproval";
import {
  CollapsibleQaStateInspector,
  CompactEligibilitySummaryCard,
  DecisionPreviewConfirmSheet,
  DomainAccessBlockedView,
  DomainAuditTimelineCard,
  MultiDomainToastBanner,
  MultiDomainTopHeader,
  StickyDecisionFooterBar,
  TopBlueNoticeCard,
} from "@/components/manager/MultiDomainSharedComponents";
import { formatLeaveCancelStatusVi } from "@/screens/manager/LeaveApprovalListScreen";

function getEmployeeInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "NV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const LeaveCancelDetailScreen: React.FC = () => {
  const { cancelRequestId = "" } = useParams<{ cancelRequestId: string }>();
  const navigate = useNavigate();
  const { activePersona } = useManagerApproval();
  const {
    revision,
    bumpRevision,
    getEntityBeforeAfterDiff,
    showMultiDomainToast,
  } = useMultiDomainApproval();

  const [previewState, setPreviewState] =
    useState<LeaveCancelDecisionPreview | null>(null);
  const [note, setNote] = useState("");
  const [sheetError, setSheetError] = useState<string | null>(null);

  const detailRes = useMemo(() => {
    void revision;
    return leaveApprovalAdapter.getLeaveCancelDetail(
      cancelRequestId,
      activePersona
    );
  }, [activePersona, cancelRequestId, revision]);

  if (detailRes.ok === false) {
    return (
      <DomainAccessBlockedView
        title="Chi tiết Đơn hủy nghỉ phép"
        message={detailRes.message}
        backRoute="/manager/approvals/leave-cancellations"
      />
    );
  }

  const det = detailRes.data;
  const { cancelRequest, targetLeave, employee, shift, dailyBucketBefore } =
    det;
  const diffRows = getEntityBeforeAfterDiff(cancelRequest.cancelRequestId);
  const shiftParts = formatShiftDisplayParts(shift);

  const openDecisionSheet = (decision: "APPROVE" | "REJECT") => {
    setSheetError(null);
    const prev = leaveApprovalAdapter.previewLeaveCancelDecision(
      { cancelRequestId: cancelRequest.cancelRequestId, decision },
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
    const com = leaveApprovalAdapter.commitLeaveCancelDecision(
      {
        cancelRequestId: previewState.cancelRequestId,
        decision: previewState.decision,
        expectedVersion: previewState.expectedVersion,
        expectedTargetLeaveVersion: previewState.expectedTargetLeaveVersion,
        expectedBucketSignature: previewState.expectedBucketSignature,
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
        ? `Đã duyệt đơn hủy nghỉ phép ${cancelRequest.cancelRequestCode} (không tự xếp lại lịch ca).`
        : `Đã từ chối đơn hủy nghỉ phép ${cancelRequest.cancelRequestCode}.`,
      "SUCCESS"
    );
  };

  const failedChecks = det.validationChecks.filter((c) => !c.passed);
  const isTerminal = cancelRequest.status !== "PENDING";

  const eligibilityPresentation = (() => {
    if (failedChecks.length > 0) {
      const primaryFail = failedChecks[0];
      const headlineByCode: Record<string, string> = {
        PAST_LEAVE_DATE_AUTHORITY:
          "Ngày nghỉ đã qua — thuộc thẩm quyền xử lý của Nhân sự (HR/Admin)",
        PAYROLL_PERIOD_LOCKED: "Kỳ công của ngày nghỉ đã khóa sổ",
        TARGET_LEAVE_APPROVED:
          "Đơn nghỉ phép gốc không còn ở trạng thái hiệu lực",
      };
      return {
        tone: "BLOCKED" as const,
        headlineVi:
          headlineByCode[primaryFail.code] ??
          "Đơn hủy nghỉ phép chưa thỏa điều kiện xử lý",
        summaryVi: det.actionBlockReasonVi ?? primaryFail.detailVi,
      };
    }
    if (!det.canManagerAct && cancelRequest.status === "PENDING") {
      return {
        tone: "BLOCKED" as const,
        headlineVi: "Tài khoản hiện tại không thể xử lý đơn hủy này",
        summaryVi:
          det.actionBlockReasonVi ??
          "Vui lòng kiểm tra thẩm quyền xử lý đơn hủy nghỉ phép.",
      };
    }
    if (isTerminal) {
      return {
        tone: "WAITING" as const,
        headlineVi: "Đơn hủy nghỉ phép đã hoàn tất xử lý",
        summaryVi:
          det.actionBlockReasonVi ??
          `Trạng thái hiện tại: ${formatLeaveCancelStatusVi(
            cancelRequest.status
          )}.`,
      };
    }
    return {
      tone: "ELIGIBLE" as const,
      headlineVi: "Đủ điều kiện phê duyệt hủy nghỉ phép",
      summaryVi:
        targetLeave.leaveType === "UNPAID"
          ? "Đơn nghỉ không lương gốc đang có hiệu lực và kỳ công đang mở."
          : det.isZeroReversalDueToRemainingSource
          ? "Đơn hợp lệ. Ngày công vẫn còn nguồn phép năm 1.0 ngày khác nên không phát sinh hoàn phép năm (0.0 ngày)."
          : "Đơn nghỉ phép gốc đang có hiệu lực, kỳ công đang mở và đủ điều kiện hoàn quỹ phép.",
    };
  })();

  const displayedReversalThousandths =
    cancelRequest.status === "APPROVED" &&
    cancelRequest.actualReversedDaysThousandths !== null
      ? cancelRequest.actualReversedDaysThousandths
      : det.projectedActualReversalThousandths;

  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      <MultiDomainTopHeader
        title="Chi tiết Đơn hủy nghỉ phép"
        requestCode={cancelRequest.cancelRequestCode}
        backRoute="/manager/approvals/leave-cancellations"
      />
      <MultiDomainToastBanner />

      <div className="p-4 space-y-3.5">
        {/* 1. Top Concise Brand Blue No-Auto-Restore Notice (R1.2.2 §28, §29, §38) */}
        <TopBlueNoticeCard
          title="Lưu ý khi hủy nghỉ phép"
          bodyVi={det.noAutoRestoreNoticeVi}
        />

        {/* 2. Top Operational Eligibility Card (R1.2.2 §29) */}
        <CompactEligibilitySummaryCard
          sectionTitle="Điều kiện xử lý"
          tone={eligibilityPresentation.tone}
          headlineVi={eligibilityPresentation.headlineVi}
          summaryVi={eligibilityPresentation.summaryVi}
          detailChecks={det.validationChecks}
        />

        {/* 3. Thông tin đơn hủy nghỉ phép */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              Thông tin đơn hủy nghỉ phép
            </h2>
            <span
              className={`text-xs font-bold ${
                cancelRequest.status === "PENDING"
                  ? "text-amber-700"
                  : cancelRequest.status === "APPROVED"
                  ? "text-emerald-700"
                  : "text-rose-700"
              }`}
            >
              {formatLeaveCancelStatusVi(cancelRequest.status)}
            </span>
          </div>

          <div className="flex items-start gap-3 bg-slate-50 rounded-xl p-3">
            <div className="w-9 h-9 rounded-full bg-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0">
              {getEmployeeInitials(employee.employeeName)}
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm font-bold text-slate-900 leading-snug break-words">
                {employee.employeeName}
              </p>
              <p className="text-xs text-slate-600 tabular-nums">
                <span>{employee.employeeCode}</span>
                <span aria-hidden="true"> · </span>
                <span>{employee.roleTitle}</span>
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100 text-xs">
            <div className="py-2 first:pt-0 flex items-baseline justify-between gap-3 tabular-nums">
              <span className="text-slate-500">Mã đơn hủy</span>
              <span className="font-mono font-semibold text-slate-900">
                {cancelRequest.cancelRequestCode}
              </span>
            </div>
            <div className="py-2 flex items-baseline justify-between gap-3 tabular-nums">
              <span className="text-slate-500">Ngày nghỉ xin hủy</span>
              <span className="font-semibold text-slate-900 text-right">
                {cancelRequest.businessWorkDate}
                {cancelRequest.isPastLeaveDate ? " (Ngày nghỉ đã qua)" : ""}
              </span>
            </div>
            {shiftParts.hasTemplateScheduleMismatch ? (
              <>
                <div className="py-2 flex items-baseline justify-between gap-3">
                  <span className="text-slate-500">Tên ca mẫu</span>
                  <span className="font-medium text-slate-900 text-right">
                    {shiftParts.rawShiftName}
                  </span>
                </div>
                <div className="py-2 flex items-baseline justify-between gap-3 tabular-nums">
                  <span className="text-slate-500">Khung giờ làm việc</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {shiftParts.actualTimeRange}
                  </span>
                </div>
              </>
            ) : (
              <div className="py-2 flex items-baseline justify-between gap-3 tabular-nums">
                <span className="text-slate-500">Ca làm việc</span>
                <span className="font-medium text-slate-900 text-right">
                  {shiftParts.cleanShiftName} · {shiftParts.actualTimeRange}
                </span>
              </div>
            )}
            <div className="py-2 flex items-baseline justify-between gap-3">
              <span className="text-slate-500">Chi nhánh</span>
              <span className="font-medium text-slate-900 text-right">
                {cancelRequest.branchName}
              </span>
            </div>
            <div className="py-2 last:pb-0 flex items-baseline justify-between gap-3 tabular-nums">
              <span className="text-slate-500">Thời điểm gửi</span>
              <span className="font-medium text-slate-900">
                {cancelRequest.submittedAtDisplay}
              </span>
            </div>
          </div>
        </section>

        {/* 4. Đơn nghỉ phép gốc liên quan */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              Đơn nghỉ phép gốc liên quan
            </h2>
            <button
              type="button"
              onClick={() =>
                navigate(`/manager/approvals/leaves/${targetLeave.requestId}`)
              }
              className="min-h-[36px] px-3 rounded-lg bg-[#F0F6FA] hover:bg-[#558BAD]/15 text-[#446E8A] font-semibold flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              <span className="font-mono">{targetLeave.requestCode}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            <div className="py-2 first:pt-0 flex items-baseline justify-between gap-3">
              <span className="text-slate-500">Loại nghỉ phép gốc</span>
              <span className="font-medium text-slate-900">
                {targetLeave.leaveType === "ANNUAL_LEAVE"
                  ? "Nghỉ phép năm"
                  : "Nghỉ không lương"}
              </span>
            </div>
            <div className="py-2 flex items-baseline justify-between gap-3">
              <span className="text-slate-500">Trạng thái đơn gốc</span>
              <span className="font-semibold text-slate-900">
                {targetLeave.status === "APPROVED"
                  ? "Đã duyệt (đang có hiệu lực)"
                  : "Đã hủy hiệu lực"}
              </span>
            </div>
            <div className="py-2 last:pb-0 flex items-baseline justify-between gap-3 tabular-nums">
              <span className="text-slate-500">Thời lượng nghỉ gốc</span>
              <span className="font-medium text-slate-900">
                {targetLeave.leaveMinutes} phút
              </span>
            </div>
          </div>

          {det.currentShiftHolderEmployee &&
          det.currentShiftHolderAssignment ? (
            <div className="rounded-xl bg-[#F0F6FA] p-3 text-slate-800 leading-relaxed">
              Hiện trạng ca {shiftParts.cleanShiftName}: Đang được phân công hợp
              lệ cho{" "}
              <strong>
                {det.currentShiftHolderEmployee.employeeName} (
                {det.currentShiftHolderEmployee.employeeCode})
              </strong>
              . Duyệt hủy nghỉ phép vẫn giữ nguyên nhân sự thay thế này trên ca.
            </div>
          ) : null}
        </section>

        {/* 5. Quỹ phép được hoàn (R1.2.2 §39: Directional Before -> After Refund Block) */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs tabular-nums">
          <h2 className="text-sm font-bold text-slate-900">
            Quỹ phép được hoàn
          </h2>

          {targetLeave.leaveType === "UNPAID" ? (
            <div className="bg-[#F0F6FA] rounded-xl p-3 text-slate-800 leading-relaxed">
              Đơn nghỉ phép gốc là <strong>Nghỉ không lương</strong> — Không
              phát sinh hoàn phép năm (0.0 ngày).
            </div>
          ) : (
            <>
              <div className="bg-slate-50 rounded-xl p-3 space-y-2">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-slate-500">Trước khi hủy</span>
                  <span className="font-semibold text-slate-900">
                    Đã trừ{" "}
                    {formatThousandthsToDaysVi(
                      dailyBucketBefore.approvedDebitThousandths
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#558BAD]">
                  <ArrowDown className="w-3.5 h-3.5 text-[#558BAD] shrink-0" />
                  <span>Tính lại quỹ phép ngày công</span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-slate-500">Sau khi hủy</span>
                  <span className="font-semibold text-slate-900">
                    Còn trừ{" "}
                    {formatThousandthsToDaysVi(
                      det.projectedRemainingApprovedDebitThousandths
                    )}
                  </span>
                </div>
              </div>

              <div className="bg-[#F0F6FA] rounded-xl px-3.5 py-3 flex items-baseline justify-between gap-3">
                <span className="font-semibold text-slate-800">
                  {cancelRequest.status === "APPROVED"
                    ? "Số phép đã hoàn"
                    : "Số phép dự kiến hoàn"}
                </span>
                <span
                  className={`text-sm font-bold ${
                    displayedReversalThousandths > 0
                      ? "text-emerald-700"
                      : "text-[#446E8A]"
                  }`}
                >
                  +{formatThousandthsToDaysVi(displayedReversalThousandths)}
                </span>
              </div>

              {det.isZeroReversalDueToRemainingSource ? (
                <div className="rounded-xl bg-[#F0F6FA]/75 p-3 text-slate-800 leading-relaxed">
                  Trong ngày công {cancelRequest.businessWorkDate} vẫn còn một
                  nguồn nghỉ phép năm 1.0 ngày khác đang có hiệu lực —{" "}
                  <strong>Không phát sinh hoàn phép năm (0.0 ngày)</strong>; đơn
                  hủy vẫn được phép phê duyệt hợp lệ.
                </div>
              ) : null}
            </>
          )}
        </section>

        {/* 6. Lý do hủy nghỉ phép */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 text-xs">
          <h2 className="text-sm font-bold text-slate-900">
            Lý do hủy nghỉ phép
          </h2>
          <p className="text-slate-700 leading-relaxed">
            {cancelRequest.cancelReason}
          </p>
        </section>

        {/* 7. Kết quả xử lý */}
        {isTerminal ? (
          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 text-xs">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Kết quả xử lý
              </h2>
              <span
                className={`font-semibold ${
                  cancelRequest.status === "APPROVED"
                    ? "text-emerald-700"
                    : "text-rose-700"
                }`}
              >
                {formatLeaveCancelStatusVi(cancelRequest.status)}
              </span>
            </div>
            {cancelRequest.decidedByName || cancelRequest.decidedAtDisplay ? (
              <p className="text-[11px] text-slate-500 tabular-nums">
                {cancelRequest.decidedByName
                  ? `Người xử lý: ${cancelRequest.decidedByName}`
                  : ""}
                {cancelRequest.decidedByName && cancelRequest.decidedAtDisplay
                  ? " · "
                  : ""}
                {cancelRequest.decidedAtDisplay ?? ""}
              </p>
            ) : null}
            {cancelRequest.managerDecisionNote ? (
              <div className="pt-1">
                <span className="text-slate-500 block">Ghi chú xử lý:</span>
                <p className="text-slate-900 font-medium mt-0.5 leading-relaxed">
                  {cancelRequest.managerDecisionNote}
                </p>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* 8. Lịch sử xử lý (Default-Collapsed — R1.2.2 §27) & Collapsible QA Inspector */}
        <DomainAuditTimelineCard
          entityKey={cancelRequest.cancelRequestId}
          events={cancelRequest.auditTrail}
        />

        <CollapsibleQaStateInspector
          entityId={cancelRequest.cancelRequestId}
          scenarioCode={cancelRequest.scenarioCode}
          technicalFields={[
            { label: "Cancel Request ID", value: cancelRequest.cancelRequestId },
            { label: "Target Leave ID", value: targetLeave.requestId },
            { label: "Status Enum", value: cancelRequest.status },
            { label: "Version", value: `v${cancelRequest.version}` },
            {
              label: "Is Past Leave Date",
              value: String(cancelRequest.isPastLeaveDate),
            },
          ]}
          validationChecks={det.validationChecks}
          diffRows={diffRows}
        />
      </div>

      {det.canManagerAct ? (
        <StickyDecisionFooterBar
          canApprove={true}
          canReject={true}
          approveLabel="Duyệt hủy phép"
          rejectLabel="Từ chối"
          onApproveClick={() => openDecisionSheet("APPROVE")}
          onRejectClick={() => openDecisionSheet("REJECT")}
        />
      ) : null}

      <DecisionPreviewConfirmSheet
        open={Boolean(previewState)}
        decision={previewState?.decision ?? "APPROVE"}
        title={
          previewState?.decision === "APPROVE"
            ? "Xác nhận phê duyệt Đơn hủy nghỉ phép"
            : "Xác nhận từ chối Đơn hủy nghỉ phép"
        }
        mandatoryCalloutVi={previewState?.noAutoRestoreMandatoryVi}
        summaryRows={
          previewState
            ? [
                { label: "Đơn nghỉ gốc", value: previewState.targetLeaveCode },
                {
                  label: "Đã trừ trước hủy",
                  value: previewState.previousApprovedDebitLabelVi,
                },
                {
                  label: "Đã trừ còn lại sau hủy",
                  value: previewState.newApprovedDebitLabelVi,
                },
                {
                  label: "Số ngày phép thực hoàn",
                  value: previewState.actualReversalLabelVi,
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
