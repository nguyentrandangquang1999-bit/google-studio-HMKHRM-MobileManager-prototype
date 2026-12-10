import React, { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import { useMultiDomainApproval } from "@/context/MultiDomainApprovalContext";
import {
  MANDATORY_SRC_DISTINCTION_COPY_VI,
  shiftRegistrationCancellationAdapter,
} from "@/services/shiftRegistrationCancellationAdapter";
import { formatShiftDisplayParts } from "@/lib/managerFilterUtils";
import type { SrcDecisionPreview } from "@/types/managerMultiDomainApproval";
import {
  CollapsibleNeutralInfoCard,
  CollapsibleQaStateInspector,
  CompactEligibilitySummaryCard,
  DecisionPreviewConfirmSheet,
  DomainAccessBlockedView,
  DomainAuditTimelineCard,
  MultiDomainToastBanner,
  MultiDomainTopHeader,
  StickyDecisionFooterBar,
} from "@/components/manager/MultiDomainSharedComponents";
import { formatSrcStatusVi } from "@/screens/manager/ShiftCancellationListScreen";

function getEmployeeInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "NV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const ShiftCancellationDetailScreen: React.FC = () => {
  const { requestId = "" } = useParams<{ requestId: string }>();
  const { activePersona } = useManagerApproval();
  const {
    revision,
    bumpRevision,
    getEntityBeforeAfterDiff,
    showMultiDomainToast,
  } = useMultiDomainApproval();

  const [previewState, setPreviewState] = useState<SrcDecisionPreview | null>(
    null
  );
  const [note, setNote] = useState("");
  const [sheetError, setSheetError] = useState<string | null>(null);

  const detailRes = useMemo(() => {
    void revision;
    return shiftRegistrationCancellationAdapter.getSrcDetail(
      requestId,
      activePersona
    );
  }, [activePersona, requestId, revision]);

  if (detailRes.ok === false) {
    return (
      <DomainAccessBlockedView
        title="Chi tiết Hủy đăng ký ca"
        message={detailRes.message}
        backRoute="/manager/approvals/shift-cancellations"
      />
    );
  }

  const det = detailRes.data;
  const { request, shift, registration, employee, skillBucket } = det;
  const diffRows = getEntityBeforeAfterDiff(request.requestId);
  const shiftParts = formatShiftDisplayParts(shift);

  const openDecisionSheet = (decision: "APPROVE" | "REJECT") => {
    setSheetError(null);
    const prev = shiftRegistrationCancellationAdapter.previewSrcDecision(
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
    const com = shiftRegistrationCancellationAdapter.commitSrcDecision(
      {
        requestId: previewState.requestId,
        decision: previewState.decision,
        expectedVersion: previewState.expectedVersion,
        expectedRegistrationId: previewState.expectedRegistrationId,
        expectedShiftInstanceId: previewState.expectedShiftInstanceId,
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
        ? `Đã duyệt hủy đăng ký ca ${request.requestCode} (giữ nguyên ca làm việc).`
        : `Đã từ chối yêu cầu hủy đăng ký ca ${request.requestCode}.`,
      "SUCCESS"
    );
  };

  const failedChecks = det.validationChecks.filter((c) => !c.passed);
  const hasMaterialBlocker =
    request.status === "PENDING" &&
    (!det.canManagerAct || failedChecks.length > 0);
  const isTerminal = request.status !== "PENDING";

  const occupancyPct =
    skillBucket.totalQuota > 0
      ? Math.min(
          100,
          Math.round(
            (skillBucket.officialHeldCount / skillBucket.totalQuota) * 100
          )
        )
      : 0;

  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      <MultiDomainTopHeader
        title="Chi tiết Hủy đăng ký ca"
        requestCode={request.requestCode}
        backRoute="/manager/approvals/shift-cancellations"
      />
      <MultiDomainToastBanner />

      <div className="p-4 space-y-3.5">
        {/* 1. Top Brand Blue Collapsible Guidance Helper (R1.2.2 §28, §29, §33) */}
        <CollapsibleNeutralInfoCard
          title="Về yêu cầu hủy đăng ký ca"
          bodyVi={`${MANDATORY_SRC_DISTINCTION_COPY_VI}.`}
        />

        {/* 2. Top Material Blocker Card (shown ONLY when blocked — R1.2.2 §29 & SRC-DETAIL-02) */}
        {hasMaterialBlocker ? (
          <CompactEligibilitySummaryCard
            sectionTitle="Điều kiện xử lý"
            tone="BLOCKED"
            headlineVi="Không thể thực hiện phê duyệt trên yêu cầu này"
            summaryVi={
              det.actionBlockReasonVi ??
              failedChecks[0]?.detailVi ??
              "Yêu cầu hiện không thỏa điều kiện xử lý."
            }
            detailChecks={det.validationChecks}
          />
        ) : null}

        {/* 3. Thông tin yêu cầu */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              Thông tin yêu cầu
            </h2>
            <span
              className={`text-xs font-bold ${
                request.status === "PENDING"
                  ? "text-amber-700"
                  : request.status === "APPROVED"
                  ? "text-emerald-700"
                  : request.status === "REJECTED"
                  ? "text-rose-700"
                  : request.status === "WITHDRAWN"
                  ? "text-indigo-700"
                  : "text-slate-600"
              }`}
            >
              {formatSrcStatusVi(request.status)}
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
                <span>
                  {employee.employmentStage === "PROBATION"
                    ? "Nhân viên thử việc"
                    : "Nhân viên chính thức"}
                </span>
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100 text-xs">
            <div className="py-2 first:pt-0 flex items-baseline justify-between gap-3 tabular-nums">
              <span className="text-slate-500">Mã yêu cầu</span>
              <span className="font-mono font-semibold text-slate-900">
                {request.requestCode}
              </span>
            </div>
            <div className="py-2 flex items-baseline justify-between gap-3">
              <span className="text-slate-500">Nguồn đăng ký</span>
              <span className="font-medium text-slate-900 text-right">
                {registration.origin === "RECURRING_SHIFT"
                  ? "Ca định kỳ"
                  : "Đăng ký chủ động"}
              </span>
            </div>
            <div className="py-2 last:pb-0 flex items-baseline justify-between gap-3 tabular-nums">
              <span className="text-slate-500">Thời điểm gửi</span>
              <span className="font-medium text-slate-900">
                {request.submittedAtDisplay}
              </span>
            </div>
          </div>

          {request.previousWithdrawnRequestId ? (
            <p className="text-xs text-slate-700 bg-[#F0F6FA] rounded-xl px-3 py-2">
              Yêu cầu tạo mới sau khi nhân viên đã thu hồi yêu cầu trước đó.
            </p>
          ) : null}
        </section>

        {/* 4. Ca làm việc và vị trí đăng ký (Zero duplicate time range — R1.2.2 §22) */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
          <h2 className="text-sm font-bold text-slate-900">
            Ca làm việc và vị trí đăng ký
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
              <span className="text-slate-500">Vị trí đăng ký</span>
              <span className="font-semibold text-slate-900">
                {request.requestedSkillLabelVi}
              </span>
            </div>
            <div className="py-2 flex items-baseline justify-between gap-3">
              <span className="text-slate-500">Trạng thái ca</span>
              <span className="font-medium text-slate-900">
                {shift.publishState === "PENDING_APPROVAL"
                  ? "Chờ phát hành"
                  : "Đã phát hành"}
              </span>
            </div>
            <div className="py-2 last:pb-0 flex items-baseline justify-between gap-3">
              <span className="text-slate-500">Trạng thái đăng ký gốc</span>
              <span className="font-medium text-slate-900 text-right">
                {registration.status === "PENDING"
                  ? "Chờ duyệt xếp lịch"
                  : registration.status === "APPROVED"
                  ? "Đã chuyển thành phân công ca"
                  : "Đã hủy đăng ký"}
              </span>
            </div>
          </div>
        </section>

        {/* 5. Định biên vị trí — <Kỹ năng> (R1.2.2 §33: Quota metrics + occupancy progress bar) */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              Định biên vị trí — {skillBucket.skillLabelVi}
            </h2>
            {skillBucket.totalQuota > 0 ? (
              <span className="text-[11px] font-semibold text-[#558BAD] tabular-nums">
                {skillBucket.officialHeldCount}/{skillBucket.totalQuota} vị trí
              </span>
            ) : null}
          </div>

          <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
            <div className="bg-slate-50 rounded-xl p-2.5 space-y-0.5">
              <span className="text-[11px] text-slate-500 block">
                Tổng định biên
              </span>
              <span className="text-base font-bold text-slate-900">
                {skillBucket.totalQuota}
              </span>
            </div>
            <div className="bg-slate-50 rounded-xl p-2.5 space-y-0.5">
              <span className="text-[11px] text-slate-500 block">
                Đã giữ chỗ
              </span>
              <span className="text-base font-bold text-slate-900">
                {skillBucket.officialHeldCount}
              </span>
            </div>
            <div className="bg-[#F0F6FA] rounded-xl p-2.5 space-y-0.5">
              <span className="text-[11px] text-slate-600 block">
                Còn trống
              </span>
              <span className="text-base font-bold text-[#446E8A]">
                {skillBucket.availableSlots}
              </span>
            </div>
          </div>

          {skillBucket.totalQuota > 0 ? (
            <div className="space-y-1">
              <div
                className="h-2 w-full rounded-full bg-slate-100 overflow-hidden"
                role="progressbar"
                aria-valuenow={skillBucket.officialHeldCount}
                aria-valuemin={0}
                aria-valuemax={skillBucket.totalQuota}
              >
                <div
                  className={`h-full rounded-full bg-[#558BAD] transition-all ${
                    occupancyPct >= 100
                      ? "w-full"
                      : occupancyPct >= 75
                      ? "w-3/4"
                      : occupancyPct >= 66
                      ? "w-2/3"
                      : occupancyPct >= 50
                      ? "w-1/2"
                      : occupancyPct >= 33
                      ? "w-1/3"
                      : occupancyPct > 0
                      ? "w-1/4"
                      : "w-0"
                  }`}
                />
              </div>
            </div>
          ) : null}

          {skillBucket.probationPendingCount > 0 ||
          employee.employmentStage === "PROBATION" ? (
            <p className="text-[11px] text-slate-600 bg-[#F0F6FA] rounded-xl px-3 py-2 tabular-nums">
              Đăng ký thử việc chờ duyệt: {skillBucket.probationPendingCount}{" "}
              (không giữ chỗ định biên chính thức).
            </p>
          ) : null}
        </section>

        {/* 6. Lý do hủy đăng ký ca */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 text-xs">
          <h2 className="text-sm font-bold text-slate-900">
            Lý do hủy đăng ký ca
          </h2>
          <p className="text-slate-700 leading-relaxed">
            {request.employeeReason}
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
                  request.status === "APPROVED"
                    ? "text-emerald-700"
                    : request.status === "REJECTED"
                    ? "text-rose-700"
                    : "text-slate-700"
                }`}
              >
                {formatSrcStatusVi(request.status)}
              </span>
            </div>
            <p className="text-slate-700 leading-relaxed">
              {request.status === "APPROVED"
                ? `Đã duyệt hủy đăng ký ca của ${employee.employeeName}. Ca làm việc ${shiftParts.cleanShiftName} vẫn được giữ nguyên trên lịch chi nhánh.`
                : request.status === "REJECTED"
                ? `Đã từ chối yêu cầu hủy đăng ký ca. Đăng ký ca của ${employee.employeeName} vẫn được giữ chờ xếp lịch.`
                : request.status === "WITHDRAWN"
                ? `Nhân viên ${employee.employeeName} đã chủ động thu hồi yêu cầu hủy đăng ký ca${
                    request.withdrawnAtDisplay
                      ? ` lúc ${request.withdrawnAtDisplay}`
                      : ""
                  }.`
                : request.autoRejectedReasonVi ??
                  "Hệ thống đã tự động từ chối yêu cầu do ca làm việc đã chuyển sang trạng thái phát hành."}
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

        {/* 8. Lịch sử xử lý (Default-Collapsed — R1.2.2 §27) & Collapsible QA Inspector */}
        <DomainAuditTimelineCard
          entityKey={request.requestId}
          events={request.auditTrail}
        />

        <CollapsibleQaStateInspector
          entityId={request.requestId}
          scenarioCode={request.scenarioCode}
          technicalFields={[
            { label: "SRC Request ID", value: request.requestId },
            { label: "Status Enum", value: request.status },
            { label: "Version", value: `v${request.version}` },
            { label: "Registration ID", value: registration.registrationId },
            { label: "Registration Origin", value: registration.origin },
            {
              label: "Recurring Series ID",
              value: registration.recurringSeriesId ?? "N/A",
            },
            {
              label: "Consumed Official Slot",
              value: String(registration.consumedOfficialQuotaSlot),
            },
            { label: "Shift Publish State", value: shift.publishState },
            { label: "Slot Impact Rule", value: det.slotImpactSummaryVi },
          ]}
          validationChecks={det.validationChecks}
          diffRows={diffRows}
        />
      </div>

      {/* Sticky Decision Footer */}
      {det.canManagerAct ? (
        <StickyDecisionFooterBar
          canApprove={true}
          canReject={true}
          approveLabel="Duyệt hủy đăng ký"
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
            ? "Xác nhận Duyệt hủy đăng ký ca"
            : "Xác nhận Từ chối hủy đăng ký ca"
        }
        mandatoryCalloutVi={previewState?.mandatoryDistinctionNoticeVi}
        summaryRows={
          previewState
            ? [
                {
                  label: "Đăng ký ca",
                  value: previewState.registrationAfterStateVi,
                },
                {
                  label: "Định biên vị trí",
                  value: previewState.slotAfterSummaryVi,
                },
                {
                  label: "Trạng thái ca làm việc",
                  value: previewState.shiftAfterStateVi,
                },
              ]
            : []
        }
        note={note}
        onNoteChange={setNote}
        errorMessageVi={sheetError}
        onClose={() => setPreviewState(null)}
        onConfirm={handleConfirmDecision}
      />
    </div>
  );
};
