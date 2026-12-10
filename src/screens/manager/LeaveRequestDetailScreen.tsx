import React, { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowDown, ExternalLink } from "lucide-react";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import { useMultiDomainApproval } from "@/context/MultiDomainApprovalContext";
import {
  leaveApprovalAdapter,
  MANDATORY_UNPAID_NOTICE_VI,
} from "@/services/leaveApprovalAdapter";
import { formatThousandthsToDaysVi } from "@/services/multiDomainApprovalStore";
import { formatShiftDisplayParts } from "@/lib/managerFilterUtils";
import type { LeaveDecisionPreview } from "@/types/managerMultiDomainApproval";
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
import { formatLeaveStatusVi } from "@/screens/manager/LeaveApprovalListScreen";

function getEmployeeInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "NV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const LeaveRequestDetailScreen: React.FC = () => {
  const { requestId = "" } = useParams<{ requestId: string }>();
  const navigate = useNavigate();
  const { activePersona } = useManagerApproval();
  const {
    revision,
    bumpRevision,
    getEntityBeforeAfterDiff,
    showMultiDomainToast,
  } = useMultiDomainApproval();

  const [previewState, setPreviewState] =
    useState<LeaveDecisionPreview | null>(null);
  const [note, setNote] = useState("");
  const [sheetError, setSheetError] = useState<string | null>(null);

  const detailRes = useMemo(() => {
    void revision;
    return leaveApprovalAdapter.getLeaveRequestDetail(requestId, activePersona);
  }, [activePersona, requestId, revision]);

  if (detailRes.ok === false) {
    return (
      <DomainAccessBlockedView
        title="Chi tiết Đơn nghỉ phép"
        message={detailRes.message}
        backRoute="/manager/approvals/leaves"
      />
    );
  }

  const det = detailRes.data;
  const {
    request,
    employee,
    shift,
    assignment,
    balanceAccount,
    dailyBucketBefore,
  } = det;
  const diffRows = getEntityBeforeAfterDiff(request.requestId);
  const shiftParts = formatShiftDisplayParts(shift);

  const failedBlockingChecks = det.validationChecks.filter(
    (c) => c.blocking && !c.passed
  );
  const canApproveButton =
    det.canManagerAct &&
    det.computedConversion.ok &&
    failedBlockingChecks.length === 0;
  const canRejectButton = det.canManagerAct;

  const openDecisionSheet = (decision: "APPROVE" | "REJECT") => {
    setSheetError(null);
    const prev = leaveApprovalAdapter.previewLeaveDecision(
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
    const com = leaveApprovalAdapter.commitLeaveDecision(
      {
        requestId: previewState.requestId,
        decision: previewState.decision,
        expectedVersion: previewState.expectedVersion,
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
        ? `Đã phê duyệt đơn nghỉ phép ${request.requestCode}.`
        : `Đã từ chối đơn nghỉ phép ${request.requestCode}.`,
      "SUCCESS"
    );
  };

  const isTerminal = request.status !== "PENDING" && request.status !== "DRAFT";

  const eligibilityPresentation = (() => {
    if (request.linkedAttendanceTicketId) {
      return {
        tone: "WAITING" as const,
        headlineVi: "Bản ghi tham chiếu sang Ticket Chấm công (chỉ đọc)",
        summaryVi:
          det.actionBlockReasonVi ??
          "Trường hợp vắng mặt toàn ca / báo nghỉ sau ca được xử lý tập trung tại luồng Duyệt Ticket Chấm công.",
      };
    }
    if (request.isLegacyHistoricalMultiShift) {
      return {
        tone: "WAITING" as const,
        headlineVi: "Đơn nghỉ phép lịch sử nhiều ngày (chỉ đọc)",
        summaryVi:
          det.actionBlockReasonVi ??
          "Bản ghi lịch sử được giữ nguyên dữ liệu gốc để tra cứu, không chỉnh sửa lại.",
      };
    }
    if (det.computedConversion.ok === false) {
      return {
        tone: "BLOCKED" as const,
        headlineVi: "Thiếu cấu hình quy đổi ngày phép của ca làm việc",
        summaryVi: det.computedConversion.errorMessageVi,
      };
    }
    if (failedBlockingChecks.length > 0) {
      const primaryFail = failedBlockingChecks[0];
      const headlineByCode: Record<string, string> = {
        ANNUAL_LEAVE_BALANCE: "Không đủ số dư quỹ phép năm khả dụng",
        NO_DUPLICATE_EMPLOYEE_SHIFT:
          "Trùng đơn nghỉ phép trên cùng ca làm việc",
        NO_OVERLAPPING_SHIFT_LEAVE:
          "Trùng khung giờ với đơn nghỉ phép của ca khác",
        PAYROLL_PERIOD_LOCKED: "Kỳ công của ngày nghỉ đã khóa sổ",
      };
      return {
        tone: "BLOCKED" as const,
        headlineVi:
          headlineByCode[primaryFail.code] ??
          "Đơn chưa thỏa điều kiện phê duyệt",
        summaryVi: primaryFail.detailVi,
      };
    }
    if (!det.canManagerAct && request.status === "PENDING") {
      return {
        tone: "BLOCKED" as const,
        headlineVi: "Tài khoản hiện tại không thể xử lý đơn này",
        summaryVi:
          det.actionBlockReasonVi ??
          "Vui lòng kiểm tra phạm vi phân quyền hoặc kỳ công.",
      };
    }
    if (isTerminal) {
      return {
        tone: "WAITING" as const,
        headlineVi: "Đơn nghỉ phép đã hoàn tất xử lý",
        summaryVi:
          det.actionBlockReasonVi ??
          `Trạng thái hiện tại: ${formatLeaveStatusVi(request.status)}.`,
      };
    }
    return {
      tone: "ELIGIBLE" as const,
      headlineVi: "Đủ điều kiện phê duyệt đơn nghỉ phép",
      summaryVi:
        request.leaveType === "UNPAID"
          ? "Đơn nghỉ không lương hợp lệ, không sử dụng quỹ phép năm."
          : det.isZeroAdditionalDebitDueToDailyCap
          ? "Đơn hợp lệ. Ngày công đã đạt trần 1.0 ngày phép năm nên không trừ thêm phép năm (0.0 ngày) và vẫn gỡ phân công ca."
          : "Đơn thỏa điều kiện lịch phân công, kỳ công và quỹ phép khả dụng.",
    };
  })();

  const displayedDebitThousandths =
    request.status === "APPROVED" &&
    request.committedAdditionalDebitThousandths !== null
      ? request.committedAdditionalDebitThousandths
      : det.projectedAdditionalAnnualDebitThousandths;

  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      <MultiDomainTopHeader
        title="Chi tiết Đơn nghỉ phép"
        requestCode={request.requestCode}
        backRoute="/manager/approvals/leaves"
      />
      <MultiDomainToastBanner />

      <div className="p-4 space-y-3.5">
        {/* 1. Top Operational Eligibility Summary Card (R1.2.2 §28, §29, §30 — No duplicated min-staffing note here) */}
        <CompactEligibilitySummaryCard
          sectionTitle="Điều kiện xử lý"
          tone={eligibilityPresentation.tone}
          headlineVi={eligibilityPresentation.headlineVi}
          summaryVi={eligibilityPresentation.summaryVi}
          detailChecks={det.validationChecks}
        />

        {/* 2. Thông tin đơn nghỉ phép */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              Thông tin đơn nghỉ phép
            </h2>
            <span
              className={`text-xs font-bold ${
                request.status === "PENDING"
                  ? "text-amber-700"
                  : request.status === "APPROVED"
                  ? "text-emerald-700"
                  : request.status === "REJECTED"
                  ? "text-rose-700"
                  : "text-slate-600"
              }`}
            >
              {formatLeaveStatusVi(request.status)}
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
              <span className="text-slate-500">Mã đơn nghỉ phép</span>
              <span className="font-mono font-semibold text-slate-900">
                {request.requestCode}
              </span>
            </div>
            <div className="py-2 flex items-baseline justify-between gap-3">
              <span className="text-slate-500">Loại nghỉ phép</span>
              <span className="font-semibold text-slate-900 text-right">
                {request.legacyDisplayTypeLabelVi ??
                  (request.leaveType === "ANNUAL_LEAVE"
                    ? "Nghỉ phép năm"
                    : "Nghỉ không lương")}
              </span>
            </div>
            <div className="py-2 flex items-baseline justify-between gap-3">
              <span className="text-slate-500">Chi nhánh</span>
              <span className="font-medium text-slate-900 text-right">
                {request.branchName}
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

        {/* Linked Attendance Ticket Bridge (LV-23) */}
        {request.linkedAttendanceTicketId ? (
          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
            <h2 className="text-sm font-bold text-slate-900">
              Liên kết xử lý bên Duyệt chấm công
            </h2>
            <p className="text-slate-600 leading-relaxed">
              Trường hợp vắng mặt toàn ca hoặc báo nghỉ đột xuất sau ca được xử
              lý thống nhất qua Ticket Thiếu chấm vào/ra bên Chấm công để không
              phát sinh trùng hai yêu cầu phê duyệt.
            </p>
            <button
              type="button"
              onClick={() =>
                navigate(
                  `/manager/approvals/tickets/${request.linkedAttendanceTicketId}`
                )
              }
              className="min-h-[44px] px-4 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] text-white font-semibold flex items-center gap-2 whitespace-nowrap transition-colors"
            >
              <span>
                Mở Ticket{" "}
                {request.linkedAttendanceScenarioCode ??
                  request.linkedAttendanceTicketId}
              </span>
              <ExternalLink className="w-4 h-4" />
            </button>
          </section>
        ) : null}

        {/* Historical Multi-Shift Read-Only Snapshot (LV-16) */}
        {request.isLegacyHistoricalMultiShift &&
        request.legacyHistoricalLineItems ? (
          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
            <h2 className="text-sm font-bold text-slate-900">
              Chi tiết đơn nghỉ nhiều ngày lịch sử (chỉ đọc)
            </h2>
            <p className="text-slate-500 leading-relaxed">
              Bản ghi lịch sử được giữ nguyên dữ liệu gốc; hệ thống không tự ý
              tách hoặc tính lại các ca đã chốt.
            </p>
            <div className="divide-y divide-slate-200/70 bg-slate-50 rounded-xl">
              {request.legacyHistoricalLineItems.map((line, idx) => (
                <div
                  key={idx}
                  className="p-2.5 flex items-center justify-between gap-2 tabular-nums"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {line.workDateDisplay} · {line.shiftLabelVi}
                    </p>
                    <p className="text-slate-500">{line.leaveMinutes} phút</p>
                  </div>
                  <span className="font-semibold text-slate-800">
                    {line.historicalDaysLabelVi}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* 3. Ca làm việc và ngày công (Zero duplicate time range — R1.2.2 §22 & §23) */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
          <h2 className="text-sm font-bold text-slate-900">
            Ca làm việc và ngày công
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
              <span className="text-slate-500">Ngày công</span>
              <span className="font-semibold text-slate-900 text-right">
                {request.businessWorkDate}
                {shift.isCrossDay ? " (Ca qua ngày)" : ""}
              </span>
            </div>
            <div className="py-2 flex items-baseline justify-between gap-3 tabular-nums">
              <span className="text-slate-500">Khung giờ làm việc</span>
              <span className="font-medium text-slate-900">
                {shiftParts.actualTimeRange} ({shift.durationMinutes} phút)
              </span>
            </div>
            <div className="py-2 flex items-baseline justify-between gap-3 tabular-nums">
              <span className="text-slate-500">Thời lượng xin nghỉ</span>
              <span className="font-semibold text-slate-900">
                {request.leaveMinutes} phút
              </span>
            </div>
            <div className="py-2 last:pb-0 flex items-baseline justify-between gap-3">
              <span className="text-slate-500">Kỳ công</span>
              <span className="font-medium text-slate-900">
                {shift.payrollPeriodLabel} (
                {shift.payrollPeriodStatus === "LOCKED"
                  ? "Đã khóa sổ"
                  : "Đang mở"}
                )
              </span>
            </div>
          </div>
        </section>

        {/* 4. Quy đổi phép của ca (R1.2.2 §34: Compact directional conversion block) */}
        {!request.isLegacyHistoricalMultiShift &&
        !request.linkedAttendanceTicketId ? (
          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 text-xs">
            <h2 className="text-sm font-bold text-slate-900">
              Quy đổi phép của ca
            </h2>

            {request.leaveType === "UNPAID" ? (
              <div className="bg-[#F0F6FA] rounded-xl p-3 space-y-1">
                <p className="font-semibold text-slate-900 leading-relaxed">
                  {MANDATORY_UNPAID_NOTICE_VI}
                </p>
                <p className="text-slate-600 tabular-nums">
                  Thời lượng nghỉ không lương ghi nhận theo ca:{" "}
                  <strong>{request.leaveMinutes} phút</strong>.
                </p>
              </div>
            ) : det.computedConversion.ok === false ? (
              <div className="rounded-xl bg-rose-50/85 p-3 text-rose-950 space-y-1">
                <p className="font-bold">
                  Chưa thể quy đổi ngày phép cho ca làm việc này
                </p>
                <p className="leading-relaxed">
                  {det.computedConversion.errorMessageVi}
                </p>
              </div>
            ) : (
              <div className="bg-[#F0F6FA]/70 rounded-xl p-3 space-y-2 tabular-nums">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-slate-600">Thời lượng / Định mức</span>
                  <span className="font-semibold text-slate-900">
                    {det.computedConversion.snapshot.leaveMinutes} phút nghỉ /{" "}
                    {det.computedConversion.snapshot.standardLeaveMinutes} phút
                    chuẩn
                  </span>
                </div>
                <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#558BAD]">
                  <ArrowDown className="w-3.5 h-3.5 text-[#558BAD] shrink-0" />
                  <span>Quy đổi theo cấu hình ca</span>
                </div>
                <div className="flex items-baseline justify-between gap-3 pt-1 border-t border-[#558BAD]/15">
                  <span className="font-semibold text-slate-700">
                    Quy đổi của ca
                  </span>
                  <span className="text-sm font-bold text-[#446E8A]">
                    {formatThousandthsToDaysVi(
                      det.computedConversion.snapshot
                        .shiftConvertedDaysThousandths
                    )}
                  </span>
                </div>
              </div>
            )}
          </section>
        ) : null}

        {/* 5. Quỹ phép ngày công (R1.2.2 §35: Unmistakable reservation-to-committed clarity) */}
        {request.leaveType === "ANNUAL_LEAVE" &&
        !request.isLegacyHistoricalMultiShift &&
        !request.linkedAttendanceTicketId &&
        det.computedConversion.ok ? (
          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs tabular-nums">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Quỹ phép ngày công
              </h2>
              <span className="text-[11px] text-slate-500">
                Ngày {request.businessWorkDate} · Trần 1.0 ngày
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-slate-50 rounded-xl p-2.5 space-y-0.5">
                <span className="text-[11px] text-slate-500 block">
                  Đã duyệt ngày
                </span>
                <span className="font-bold text-slate-900">
                  {formatThousandthsToDaysVi(
                    dailyBucketBefore.approvedDebitThousandths
                  )}
                </span>
              </div>
              <div className="bg-slate-50 rounded-xl p-2.5 space-y-0.5">
                <span className="text-[11px] text-slate-500 block">
                  Đang giữ chỗ
                </span>
                <span className="font-bold text-amber-700">
                  {formatThousandthsToDaysVi(
                    dailyBucketBefore.pendingReservationThousandths
                  )}
                </span>
              </div>
              <div className="bg-[#F0F6FA] rounded-xl p-2.5 space-y-0.5">
                <span className="text-[11px] text-slate-600 block">
                  {request.status === "APPROVED"
                    ? "Đã trừ đơn này"
                    : "Chuyển trừ khi duyệt"}
                </span>
                <span className="font-bold text-[#446E8A]">
                  {formatThousandthsToDaysVi(displayedDebitThousandths)}
                </span>
              </div>
            </div>

            {request.status === "PENDING" &&
            !det.isZeroAdditionalDebitDueToDailyCap &&
            displayedDebitThousandths > 0 ? (
              <p className="text-[11px] text-slate-600 bg-slate-50 rounded-xl px-3 py-2 leading-relaxed">
                Khoản đang giữ chỗ của đơn này sẽ chuyển thành phép đã sử dụng
                khi duyệt (không trừ trùng hai lần).
              </p>
            ) : null}

            {dailyBucketBefore.sources.length > 0 ? (
              <div className="pt-1 space-y-1">
                <span className="text-[11px] text-slate-500 block">
                  Các khoản nghỉ phép năm trong cùng ngày công:
                </span>
                {dailyBucketBefore.sources.map((src) => (
                  <div
                    key={src.sourceId}
                    className="flex items-center justify-between gap-2 text-[11px] text-slate-700"
                  >
                    <span className="truncate">
                      • {src.sourceCode} · {src.shiftLabelVi} (
                      {src.status === "APPROVED" ? "Đã duyệt" : "Chờ duyệt"})
                    </span>
                    <span className="font-semibold shrink-0">
                      {formatThousandthsToDaysVi(
                        src.shiftConvertedDaysThousandths
                      )}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}

            {det.isZeroAdditionalDebitDueToDailyCap ? (
              <div className="rounded-xl bg-[#F0F6FA] p-3 text-slate-900 font-medium leading-relaxed">
                Ngày công này đã đạt trần 1.0 ngày phép năm đã duyệt —{" "}
                <strong>Không trừ thêm phép năm (0.0 ngày)</strong> khi duyệt ca
                này, đồng thời vẫn gỡ phân công ca và đóng yêu cầu đổi ca treo
                trên ca này.
              </div>
            ) : null}
          </section>
        ) : null}

        {/* 6. Số dư quỹ phép nhân viên (R1.2.2 §36: Highlight Còn khả dụng prominently) */}
        {request.leaveType === "ANNUAL_LEAVE" ? (
          <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 text-xs tabular-nums">
            <h2 className="text-sm font-bold text-slate-900">
              Số dư quỹ phép nhân viên ({balanceAccount.entitlementYear})
            </h2>

            <div className="bg-[#F0F6FA] rounded-xl px-3.5 py-3 flex items-baseline justify-between gap-3">
              <span className="text-xs font-semibold text-slate-700">
                Còn khả dụng
              </span>
              <span
                className={`text-base font-bold ${
                  balanceAccount.availableThousandths > 0
                    ? "text-emerald-700"
                    : "text-rose-700"
                }`}
              >
                {formatThousandthsToDaysVi(balanceAccount.availableThousandths)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-slate-50 rounded-xl p-2.5 space-y-0.5">
                <span className="text-[11px] text-slate-500 block">
                  Tổng phép năm
                </span>
                <span className="font-bold text-slate-900">
                  {formatThousandthsToDaysVi(
                    balanceAccount.totalEntitlementThousandths
                  )}
                </span>
              </div>
              <div className="bg-slate-50 rounded-xl p-2.5 space-y-0.5">
                <span className="text-[11px] text-slate-500 block">
                  Đã sử dụng
                </span>
                <span className="font-bold text-slate-900">
                  {formatThousandthsToDaysVi(
                    balanceAccount.approvedUsedThousandths
                  )}
                </span>
              </div>
              <div className="bg-slate-50 rounded-xl p-2.5 space-y-0.5">
                <span className="text-[11px] text-slate-500 block">
                  Đang giữ chỗ
                </span>
                <span className="font-bold text-amber-700">
                  {formatThousandthsToDaysVi(
                    balanceAccount.pendingReservedThousandths
                  )}
                </span>
              </div>
            </div>
          </section>
        ) : null}

        {/* 7. Tác động đến lịch phân công (R1.2.2 §30 & §37: Directional Before -> After + single min-staffing warning) */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 text-xs">
          <h2 className="text-sm font-bold text-slate-900">
            Tác động đến lịch phân công
          </h2>

          {assignment ? (
            assignment.status === "REMOVED_BY_LEAVE" ? (
              <div className="bg-slate-50 rounded-xl p-3 text-slate-700 leading-relaxed">
                Phân công vị trí{" "}
                <strong>{assignment.assignedSkillLabelVi}</strong> trên ca{" "}
                <strong>{shiftParts.cleanShiftName}</strong> đã được gỡ khỏi
                lịch làm việc theo đơn nghỉ phép.
              </div>
            ) : (
              <div className="bg-slate-50 rounded-xl p-3 space-y-1.5">
                <p className="text-slate-700">
                  <span className="text-slate-500">Hiện tại: </span>
                  <strong className="text-slate-900">
                    Đang đứng ca {shiftParts.cleanShiftName} ·{" "}
                    {assignment.assignedSkillLabelVi}
                  </strong>
                </p>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#558BAD]">
                  <ArrowDown className="w-3.5 h-3.5 text-[#558BAD] shrink-0" />
                  <span>Sau khi duyệt đơn nghỉ phép</span>
                </div>
                <p className="text-slate-900 font-semibold">
                  Gỡ phân công của {employee.employeeName} khỏi ca{" "}
                  {shiftParts.cleanShiftName}
                </p>
              </div>
            )
          ) : (
            <p className="text-slate-700 leading-relaxed">
              Đơn nghỉ phép hiện không còn phân công ca đang hoạt động gắn trực
              tiếp.
            </p>
          )}

          {det.willBreachEffectiveMinStaffing ? (
            <div className="rounded-xl bg-amber-50/90 p-3 flex items-start gap-2 text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span className="leading-relaxed">
                Lưu ý định biên tối thiểu: Duyệt nghỉ ca này sẽ làm quân số vị
                trí thấp hơn mức tối thiểu khuyến nghị của ca.
              </span>
            </div>
          ) : null}

          {det.affectedPendingSwaps.length > 0 ? (
            <p className="text-amber-950 bg-amber-50/90 rounded-xl p-3 leading-relaxed">
              Khi phê duyệt đơn nghỉ này, hệ thống sẽ tự động đóng{" "}
              <strong>{det.affectedPendingSwaps.length}</strong> yêu cầu đổi ca
              đang treo trên đúng ca này:{" "}
              {det.affectedPendingSwaps.map((s) => s.requestCode).join(", ")}.
              {det.unrelatedSameDayPendingSwapsCount > 0
                ? ` (${det.unrelatedSameDayPendingSwapsCount} yêu cầu đổi ca ở ca khác cùng ngày vẫn được giữ nguyên).`
                : ""}
            </p>
          ) : null}
        </section>

        {/* 8. Lý do nghỉ phép */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 text-xs">
          <h2 className="text-sm font-bold text-slate-900">Lý do nghỉ phép</h2>
          <p className="text-slate-700 leading-relaxed">
            {request.employeeReason}
          </p>
          {request.attachmentsCount > 0 ? (
            <p className="text-[11px] text-slate-500 tabular-nums">
              Tệp minh chứng đính kèm: {request.attachmentsCount} tệp
            </p>
          ) : null}
        </section>

        {/* 9. Kết quả xử lý */}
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
                {formatLeaveStatusVi(request.status)}
              </span>
            </div>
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
              <div className="pt-1">
                <span className="text-slate-500 block">Ghi chú xử lý:</span>
                <p className="text-slate-900 font-medium mt-0.5 leading-relaxed">
                  {request.managerDecisionNote}
                </p>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* 10. Lịch sử xử lý (Default-Collapsed — R1.2.2 §27) & Collapsible QA Inspector */}
        <DomainAuditTimelineCard
          entityKey={request.requestId}
          events={request.auditTrail}
        />

        <CollapsibleQaStateInspector
          entityId={request.requestId}
          scenarioCode={request.scenarioCode}
          technicalFields={[
            { label: "Leave Request ID", value: request.requestId },
            { label: "Canonical Leave Type", value: request.leaveType },
            {
              label: "Status / Reservation",
              value: `${request.status} / ${request.reservationStatus}`,
            },
            { label: "Version", value: `v${request.version}` },
            {
              label: "Shift / GlobalShift",
              value: `${shift.shiftInstanceId} / ${shift.globalShiftId}`,
            },
            {
              label: "Business Work Date ISO",
              value: request.businessWorkDateIso,
            },
            {
              label: "Assignment ID",
              value: assignment
                ? `${assignment.assignmentId} (${assignment.status})`
                : "NONE",
            },
          ]}
          validationChecks={det.validationChecks}
          diffRows={diffRows}
        />
      </div>

      {/* Sticky Decision Footer */}
      {det.canManagerAct ? (
        <StickyDecisionFooterBar
          canApprove={canApproveButton}
          canReject={canRejectButton}
          approveLabel="Duyệt nghỉ phép"
          rejectLabel="Từ chối"
          disabledHintVi={
            !canApproveButton
              ? "Đơn chưa thỏa điều kiện phê duyệt — vui lòng xem mục Điều kiện xử lý hoặc Từ chối đơn."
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
            ? "Xác nhận phê duyệt Đơn nghỉ phép"
            : "Xác nhận từ chối Đơn nghỉ phép"
        }
        mandatoryCalloutVi={previewState?.isZeroAdditionalDebitNoticeVi}
        summaryRows={
          previewState
            ? [
                { label: "Loại nghỉ", value: previewState.leaveTypeLabelVi },
                {
                  label: "Quy đổi của ca",
                  value: previewState.shiftConvertedDaysLabelVi,
                },
                {
                  label: "Biến động trần ngày",
                  value: previewState.dailyBucketBeforeAfterVi,
                },
                {
                  label: "Số ngày phép trừ thêm",
                  value: previewState.additionalAnnualDebitLabelVi,
                },
                {
                  label: "Tác động lịch ca",
                  value: previewState.rosterCleanupSummaryVi,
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
