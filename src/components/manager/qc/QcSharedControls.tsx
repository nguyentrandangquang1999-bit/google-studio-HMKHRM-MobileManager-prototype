import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Play,
  RotateCcw,
} from "lucide-react";
import { APP_BUILD_ID } from "@/buildInfo";
import type {
  FrsAuthorityProvenance,
  HumanBaReviewStatus,
  QcBeforeAfterDiffRow,
  QcDomainKey,
  QcDomainTechnicalInspectorModel,
  QcEvidenceClass,
  QcExecutionStatus,
  QcHumanBaReviewRecord,
  QcResultClassification,
  QcScenarioDependencyPlan,
  QcScenarioManifest,
  QcScenarioRunVerificationResult,
} from "@/types/managerMultiDomainApproval";

export const QC_DOMAIN_LABELS_VI: Record<QcDomainKey, string> = {
  SHIFT_SWAP: "Đổi ca",
  SHIFT_REGISTRATION_CANCELLATION: "Hủy đăng ký ca",
  LEAVE_REQUEST: "Đơn nghỉ phép",
  LEAVE_CANCEL_REQUEST: "Đơn hủy nghỉ phép",
  CROSS_DOMAIN: "Liên miền",
  ATTENDANCE: "Ticket chấm công",
};

export function formatImplementationStatusVi(status: QcExecutionStatus): string {
  switch (status) {
    case "EXECUTABLE_HAPPY_PATH":
      return "Luồng thực thi hoàn chỉnh";
    case "EXECUTABLE_GUARD_OR_REJECT_PATH":
      return "Luồng chốt chặn / từ chối thực thi";
    case "EXECUTABLE_READ_ONLY_HISTORICAL":
      return "Bản ghi lịch sử / chỉ đọc";
    case "CONTRACT_PENDING":
      return "Chờ hoàn thiện contract";
    case "BUSINESS_AUTHORITY_PENDING":
      return "Chờ làm rõ thẩm quyền FRS";
    case "NOT_IMPLEMENTED":
      return "Chưa hiện thực";
  }
}

export function formatResultClassificationVi(
  cls: QcResultClassification
): string {
  switch (cls) {
    case "NOT_RUN":
      return "Chưa chạy trong phiên này";
    case "EXECUTABLE_FULL_PATH_PASS":
      return "Đạt luồng thực thi hoàn chỉnh";
    case "EXPECTED_GUARD_PASS":
      return "Đạt kiểm chứng chốt chặn nghiệp vụ";
    case "HISTORICAL_READ_ONLY_PASS":
      return "Đạt kiểm chứng bản ghi lịch sử / chỉ đọc";
    case "CONTRACT_PENDING_GUARD_PASS":
      return "Chốt chặn đã được kiểm chứng (Contract hai chiều đang chờ)";
    case "READ_ONLY_VERIFICATION":
      return "Chỉ mới kiểm tra đọc dữ liệu (chưa đủ bằng chứng thực thi)";
    case "CONTRACT_PENDING_NOT_EXECUTED":
      return "Chưa thực thi do chờ contract";
    case "BUSINESS_AUTHORITY_PENDING":
      return "Chờ thẩm quyền nghiệp vụ FRS";
    case "FAIL":
      return "Không đạt kiểm chứng";
    case "BLOCKED":
      return "Bị chặn điều kiện thực thi";
    case "INVALID_SCENARIO_ID":
      return "Mã kịch bản không hợp lệ (Fail-Closed)";
  }
}

export function formatEvidenceClassVi(ev: QcEvidenceClass | null): string {
  if (!ev) return "Chưa phát sinh bằng chứng tự động";
  switch (ev) {
    case "ADAPTER_INTEGRATION":
      return "Tích hợp Adapter cô lập (ADAPTER_INTEGRATION)";
    case "CONTRACT_PENDING_GUARD":
      return "Kiểm chứng chốt chặn chờ contract (CONTRACT_PENDING_GUARD)";
    case "PURE_ENGINE_UNIT":
      return "Đơn vị logic thuần (PURE_ENGINE_UNIT)";
    case "SOURCE_INSPECTION":
      return "Đối chiếu mã nguồn (SOURCE_INSPECTION)";
    case "REACT_SSR":
      return "Kết xuất SSR (REACT_SSR)";
    case "MOUNTED_COMPONENT":
      return "Tương tác DOM gắn kết (MOUNTED_COMPONENT)";
    case "BROWSER_E2E":
      return "Trình duyệt E2E (BROWSER_E2E)";
    case "MANUAL_UI_REVIEW":
      return "Đối chiếu giao diện thủ công (MANUAL_UI_REVIEW)";
  }
}

export function formatHumanBaStatusVi(status: HumanBaReviewStatus): string {
  switch (status) {
    case "NOT_REVIEWED":
      return "Chưa review";
    case "IN_REVIEW":
      return "Đang review";
    case "NEEDS_REMEDIATION":
      return "Cần chỉnh sửa";
    case "ACCEPTED_IN_PRIOR_BASELINE":
      return "Đã nghiệm thu ở baseline trước";
    case "ACCEPTED_BY_HUMAN_BA":
      return "Đã được Human BA nghiệm thu";
  }
}

export function formatProvenanceVi(prov: FrsAuthorityProvenance): string {
  switch (prov) {
    case "FRS_DERIVED_AUTHORITY":
      return "Trích xuất chuẩn từ FRS v1.4.4.2";
    case "HUMAN_BA_DECISION":
      return "Quyết định làm rõ từ Human BA";
    case "EXISTING_IMPLEMENTATION_CONTRACT":
      return "Contract baseline hiện hành";
    case "DEMO_ADAPTER_CONTRACT":
      return "Hợp đồng Demo Adapter cục bộ (chờ API backend thực)";
    case "SOURCE_CLAUSE_PENDING":
      return "Đang chờ đối chiếu điều khoản gốc";
    case "BUSINESS_AUTHORITY_PENDING":
      return "Đang chờ chốt thẩm quyền nghiệp vụ";
  }
}

export const QcDomainTechnicalInspectorPanel: React.FC<{
  inspector: QcDomainTechnicalInspectorModel;
}> = ({ inspector }) => {
  const renderRow = (label: string, value: React.ReactNode) => (
    <div className="flex flex-col gap-0.5 py-1.5 border-b border-slate-100 last:border-b-0">
      <span className="text-[11px] text-slate-500">{label}</span>
      <span className="text-xs font-medium text-slate-800 break-words">
        {value}
      </span>
    </div>
  );

  return (
    <div
      data-testid={`qc-tech-inspector-${inspector.kind}`}
      className="bg-slate-50 rounded-xl p-3 space-y-1"
    >
      <p className="text-xs font-semibold text-slate-900 pb-1">
        Trạng thái kỹ thuật chuyên sâu theo miền
      </p>
      {inspector.kind === "SHIFT_SWAP" && (
        <div>
          {renderRow(
            "Mã đơn & chế độ đổi ca",
            `${inspector.requestCode} · ${inspector.swapMode} · ${inspector.statusCode}`
          )}
          {renderRow("Ca mục tiêu", inspector.shiftSummaryVi)}
          {renderRow(
            "Trạng thái công bố & kỳ công",
            `Lịch ca: ${inspector.publishState} · Kỳ công: ${inspector.payrollPeriodStatus}`
          )}
          {renderRow(
            "Chủ ca hiện tại trên lịch",
            `${inspector.sourceAssignmentOwnerVi} (${inspector.sourceAssignmentStatus})`
          )}
          {renderRow("Người gửi yêu cầu", inspector.requesterSummaryVi)}
          {renderRow("Người nhận ca", inspector.recipientSummaryVi)}
          {renderRow("Kỹ năng bàn giao", inspector.transferredSkillVi)}
          {renderRow("Xác nhận từ đồng nghiệp", inspector.peerAcceptedVi)}
          {renderRow("Ngưỡng thời gian (Time Fence)", inspector.timeFenceVi)}
          {inspector.simulatedBusinessClockVi &&
            renderRow(
              "Thời điểm nghiệp vụ mô phỏng (Simulated Business Clock)",
              inspector.simulatedBusinessClockVi
            )}
          {inspector.actualExecutionTimestampVi &&
            renderRow(
              "Thời điểm thực thi thực tế (Actual Execution Clock)",
              inspector.actualExecutionTimestampVi
            )}
          {inspector.notificationStatusVi &&
            renderRow("Trạng thái thông báo A & B", inspector.notificationStatusVi)}
          {renderRow("Chính sách quỹ công (Labor Budget)", inspector.laborBudgetBypassVi)}
          <div className="pt-2 space-y-1">
            <p className="text-[11px] font-semibold text-slate-700">
              Danh sách điều kiện hợp lệ ({inspector.eligibilityChecks.length} mục)
            </p>
            {inspector.eligibilityChecks.map((chk) => (
              <p
                key={chk.code}
                className={`text-[11px] leading-relaxed ${
                  chk.passed ? "text-slate-700" : "text-rose-700 font-medium"
                }`}
              >
                [{chk.passed ? "ĐẠT" : "CHẶN"}] {chk.code} — {chk.labelVi}:{" "}
                {chk.detailVi}
              </p>
            ))}
          </div>
        </div>
      )}

      {inspector.kind === "SHIFT_REGISTRATION_CANCELLATION" && (
        <div>
          {renderRow(
            "Mã đơn & trạng thái",
            `${inspector.requestCode} · ${inspector.statusCode}`
          )}
          {renderRow(
            "Phân loại nguồn kết thúc",
            inspector.terminalOriginClassificationVi
          )}
          {renderRow(
            "Bản ghi đăng ký gốc",
            `${inspector.registrationId} · Trạng thái: ${inspector.registrationState} · Nguồn: ${inspector.registrationOrigin}`
          )}
          {renderRow("Chuỗi đăng ký định kỳ", inspector.recurringSeriesVi)}
          {renderRow("Trạng thái công bố ca", inspector.shiftPublishState)}
          {renderRow(
            "Loại hợp đồng & định mức chính thức",
            `${inspector.employeeStage} · Chiếm slot chính thức: ${
              inspector.consumedOfficialQuotaSlot ? "Có" : "Không (Thử việc)"
            }`
          )}
          {renderRow("Định biên nhóm kỹ năng", inspector.skillBucketSummaryVi)}
          {renderRow("Hạn chót hủy đăng ký (Cut-off)", inspector.cutoffSummaryVi)}
          {renderRow("Thông tin nhân viên tự rút đơn", inspector.withdrawnMetadataVi)}
          {renderRow("Cô lập thông báo sau commit", inspector.notificationIsolationVi)}
        </div>
      )}

      {inspector.kind === "LEAVE_REQUEST" && (
        <div>
          {renderRow(
            "Mã đơn, loại nghỉ & trạng thái",
            `${inspector.requestCode} · ${inspector.leaveType} · ${inspector.statusCode}`
          )}
          {renderRow("Trạng thái giữ chỗ quỹ phép", inspector.reservationStatus)}
          {renderRow("Phiên bản chính sách (Policy Snapshot)", inspector.policyVersionVi)}
          {renderRow("Công thức quy đổi theo ca", inspector.conversionFormulaVi)}
          {renderRow("Trần phép năm trong ngày (Daily Cap 1.0)", inspector.dailyBucketSummaryVi)}
          {inspector.bucketContributorsVi.length > 0 &&
            renderRow(
              "Các nguồn đóng góp vào trần ngày",
              inspector.bucketContributorsVi.join(" | ")
            )}
          {renderRow("Khấu trừ phép năm tăng thêm", inspector.additionalAnnualDebitVi)}
          {renderRow("Tài khoản phép năm & sổ cái", `${inspector.balanceSummaryVi} · Sổ cái: ${inspector.ledgerEntriesCount} bút toán`)}
          {renderRow("Tác động phân ca trên lịch", inspector.rosterAssignmentStateVi)}
          {renderRow("Đơn đổi ca treo bị tự động đóng", inspector.affectedPendingSwapsVi)}
          {renderRow("Cảnh báo định biên tối thiểu", inspector.minStaffingAdvisoryVi)}
        </div>
      )}

      {inspector.kind === "LEAVE_CANCEL_REQUEST" && (
        <div>
          {renderRow(
            "Mã đơn hủy & trạng thái",
            `${inspector.cancelRequestCode} · ${inspector.statusCode}`
          )}
          {renderRow(
            "Đơn nghỉ phép mục tiêu",
            `${inspector.targetLeaveCode} (${inspector.targetLeaveType}) · Trạng thái: ${inspector.targetLeaveStatus}`
          )}
          {renderRow(
            "Ngày nghỉ quá khứ & kỳ công",
            `Quá khứ: ${inspector.isPastLeaveDate ? "Có" : "Không"} · Kỳ công: ${inspector.payrollPeriodStatus}`
          )}
          {renderRow("Tính lại trần ngày (Daily Bucket Recompute)", inspector.dailyBucketRecomputeVi)}
          {renderRow("Số phép hoàn thực tế", inspector.actualReversedDaysVi)}
          {renderRow("Số dư tài khoản phép năm", inspector.balanceSummaryVi)}
          {renderRow("Người đang giữ ca hiện tại", inspector.currentShiftHolderVi)}
          {renderRow("Quy tắc không tự động xếp lại ca", inspector.noAutoRestoreStatusVi)}
        </div>
      )}

      {inspector.kind === "CROSS_DOMAIN" && (
        <div>
          {inspector.coupledSummaryRows.map((r) =>
            renderRow(r.labelVi, r.valueVi)
          )}
        </div>
      )}

      {inspector.kind === "ATTENDANCE" && (
        <div>
          {renderRow("Mã kịch bản & Ticket", `${inspector.scenarioId} · ${inspector.ticketId}`)}
          {renderRow("Trạng thái nghiệm thu baseline", inspector.baselineStatusVi)}
          {renderRow("Đường dẫn vận hành", inspector.routeVi)}
        </div>
      )}
    </div>
  );
};

export const QcDependencyResetConfirmModal: React.FC<{
  plan: QcScenarioDependencyPlan | null;
  onCancel: () => void;
  onConfirm: (scenarioId: string) => void;
}> = ({ plan, onCancel, onConfirm }) => {
  if (!plan) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="qc-reset-confirm-modal"
      className="fixed inset-0 z-[110] bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xl">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-slate-900">
            Xác nhận khôi phục dữ liệu kịch bản {plan.scenarioId}
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Nhóm phụ thuộc: <span className="font-mono">{plan.dependencyGroupId}</span>. Các thực thể liên kết sẽ được khôi phục đồng bộ về trạng thái gốc:
          </p>
        </div>
        <div className="bg-slate-50 rounded-xl p-3 space-y-1 text-xs text-slate-700">
          {plan.affectedEntitiesSummaryVi.map((item, idx) => (
            <p key={idx}>• {item}</p>
          ))}
          {plan.coupledScenarioIds.length > 1 && (
            <p className="text-[11px] text-slate-500 pt-1">
              Kịch bản dùng chung thực thể: {plan.coupledScenarioIds.join(", ")}
            </p>
          )}
          {plan.attendanceScopeDisclosureVi && (
            <p className="text-[11px] text-[#446E8A] pt-1">
              {plan.attendanceScopeDisclosureVi}
            </p>
          )}
        </div>
        <p className="text-[11px] text-emerald-700 font-medium">
          Đảm bảo bảo toàn: Ghi chú và trạng thái nghiệm thu của Human BA không bị xóa khi khôi phục dữ liệu.
        </p>
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
          >
            Hủy
          </button>
          <button
            type="button"
            data-testid="qc-reset-confirm-submit"
            onClick={() => onConfirm(plan.scenarioId)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] text-white text-xs font-semibold transition-colors"
          >
            Khôi phục dữ liệu
          </button>
        </div>
      </div>
    </div>
  );
};

export const QcScenarioReviewCard: React.FC<{
  manifest: QcScenarioManifest;
  effectiveBaStatus: HumanBaReviewStatus;
  baRecord?: QcHumanBaReviewRecord;
  verificationResult?: QcScenarioRunVerificationResult;
  isEvidenceStale: boolean;
  isFocused?: boolean;
  inspector: QcDomainTechnicalInspectorModel;
  liveDiffRows: QcBeforeAfterDiffRow[];
  onLaunchScenario: (manifest: QcScenarioManifest) => void;
  onRunVerification: (scenarioId: string) => void;
  onRequestReset: (scenarioId: string) => void;
  onSaveBaReview: (
    scenarioId: string,
    input: {
      status: HumanBaReviewStatus;
      baReviewNote: string;
      relatedFindingIds: string[];
    }
  ) => void;
  onNavigateCrossDomain?: (xdomScenarioId: string) => void;
}> = ({
  manifest,
  effectiveBaStatus,
  baRecord,
  verificationResult,
  isEvidenceStale,
  isFocused = false,
  inspector,
  liveDiffRows,
  onLaunchScenario,
  onRunVerification,
  onRequestReset,
  onSaveBaReview,
  onNavigateCrossDomain,
}) => {
  const [expanded, setExpanded] = useState<boolean>(isFocused);
  const [draftBaStatus, setDraftBaStatus] =
    useState<HumanBaReviewStatus>(effectiveBaStatus);
  const [draftBaNote, setDraftBaNote] = useState<string>(
    baRecord?.baReviewNote ?? ""
  );
  const [draftFindings, setDraftFindings] = useState<string>(
    baRecord?.relatedFindingIds.join(", ") ?? ""
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isFocused) {
      setExpanded(true);
    }
  }, [isFocused]);

  useEffect(() => {
    setDraftBaStatus(effectiveBaStatus);
    setDraftBaNote(baRecord?.baReviewNote ?? "");
    setDraftFindings(baRecord?.relatedFindingIds.join(", ") ?? "");
  }, [effectiveBaStatus, baRecord]);

  const resultClass: QcResultClassification =
    verificationResult?.resultClassification ?? "NOT_RUN";

  const diffRowsToRender =
    verificationResult && verificationResult.diffRows.length > 0
      ? verificationResult.diffRows
      : liveDiffRows;

  const handleSaveBa = () => {
    const parsedFindings = draftFindings
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    onSaveBaReview(manifest.scenarioId, {
      status: draftBaStatus,
      baReviewNote: draftBaNote,
      relatedFindingIds: parsedFindings,
    });
    setSavedNotice("Đã lưu đánh giá Human BA vào bộ nhớ phiên review.");
  };

  return (
    <section
      id={`qc-card-${manifest.scenarioId}`}
      data-testid={`qc-scenario-card-${manifest.scenarioId}`}
      className={`bg-white border rounded-2xl p-4 space-y-3 transition-colors ${
        isFocused ? "border-[#558BAD]" : "border-slate-200"
      }`}
    >
      {/* Header & Unboxed Metadata */}
      <div className="space-y-1">
        <p className="text-[11px] text-slate-500 leading-snug">
          <span className="font-mono font-semibold text-[#446E8A]">
            {manifest.scenarioId}
          </span>
          <span aria-hidden="true"> · </span>
          <span>{manifest.categoryLabelVi}</span>
          <span aria-hidden="true"> · </span>
          <span>
            {manifest.isBaselineR12Scenario
              ? "Baseline R1.2"
              : "Bổ sung từ FRS R1.2.3"}
          </span>
        </p>
        <h3 className="text-sm font-bold text-slate-900 leading-snug">
          {manifest.titleVi}
        </h3>
        <p className="text-xs text-slate-600 leading-relaxed">
          {manifest.businessObjectiveVi}
        </p>
        <p className="text-[11px] text-slate-500">
          Vai trò kiểm thử: <strong className="text-slate-700">{manifest.requiredPersonaLabelVi}</strong>
          <span aria-hidden="true"> · </span>
          Thực thể gốc: <span className="font-mono">{manifest.primaryEntityId}</span>
        </p>
      </div>

      {/* 5 Strictly Separated Status Dimensions (Flat Unbordered Surface) */}
      <div
        data-testid={`qc-status-dimensions-${manifest.scenarioId}`}
        className="bg-slate-50 rounded-xl p-3 space-y-1.5 text-xs"
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-slate-500">1. Trạng thái nghiệp vụ:</span>
          <span className="font-semibold text-slate-800 text-right">
            {manifest.businessRequestStatusLabelVi} ({manifest.businessRequestStatusCode})
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-slate-500">2. Trạng thái hiện thực:</span>
          <span className="font-medium text-slate-800 text-right">
            {formatImplementationStatusVi(manifest.qcExecutionStatus)}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-slate-500">3. Kết quả chạy tự động:</span>
          <span
            data-testid={`qc-exec-result-${manifest.scenarioId}`}
            className={`font-semibold text-right ${
              resultClass === "FAIL" ||
              resultClass === "INVALID_SCENARIO_ID" ||
              resultClass === "READ_ONLY_VERIFICATION"
                ? "text-rose-700"
                : resultClass === "CONTRACT_PENDING_GUARD_PASS"
                ? "text-amber-800"
                : resultClass === "HISTORICAL_READ_ONLY_PASS"
                ? "text-[#446E8A]"
                : resultClass === "EXECUTABLE_FULL_PATH_PASS" ||
                  resultClass === "EXPECTED_GUARD_PASS"
                ? "text-emerald-700"
                : "text-slate-700"
            }`}
          >
            {formatResultClassificationVi(resultClass)}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-slate-500">4. Lớp bằng chứng:</span>
          <span className="font-mono text-[11px] text-slate-700 text-right">
            {formatEvidenceClassVi(verificationResult?.evidenceClass ?? null)}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-slate-500">5. Nghiệm thu Human BA:</span>
          <span
            data-testid={`qc-ba-status-label-${manifest.scenarioId}`}
            className={`font-semibold text-right ${
              effectiveBaStatus === "ACCEPTED_BY_HUMAN_BA" ||
              effectiveBaStatus === "ACCEPTED_IN_PRIOR_BASELINE"
                ? "text-emerald-700"
                : effectiveBaStatus === "NEEDS_REMEDIATION"
                ? "text-rose-700"
                : effectiveBaStatus === "IN_REVIEW"
                ? "text-[#446E8A]"
                : "text-slate-700"
            }`}
          >
            {formatHumanBaStatusVi(effectiveBaStatus)}
          </span>
        </div>

        {/* Contract-Pending Explicit Notice (QC-04) */}
        {(manifest.qcExecutionStatus === "CONTRACT_PENDING" ||
          verificationResult?.contractPendingNoticeVi) && (
          <p className="text-[11px] text-amber-800 pt-1 border-t border-slate-200/70 leading-relaxed">
            Chốt chặn đã được kiểm chứng.{" "}
            {verificationResult?.contractPendingNoticeVi ??
              manifest.pendingContractNoteVi ??
              "Luồng đổi ca hai chiều chưa có contract hoàn chỉnh."}
          </p>
        )}

        {/* Stale Evidence Warning (QC-09 / Section 49) */}
        {isEvidenceStale && (
          <p
            data-testid={`qc-stale-warning-${manifest.scenarioId}`}
            className="text-[11px] text-amber-800 font-medium pt-1 border-t border-slate-200/70 flex items-center gap-1.5"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              Bằng chứng kiểm chứng đã cũ do dữ liệu hoặc phiên bản đã thay đổi — vui lòng chạy lại.
            </span>
          </p>
        )}
      </div>

      {/* Primary Action Row — Single Dominant Brand Blue CTA + Secondary Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid={`qc-launch-${manifest.scenarioId}`}
          onClick={() => onLaunchScenario(manifest)}
          className="flex-1 min-w-[150px] min-h-[44px] px-3.5 py-2 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <span>Mở kịch bản</span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </button>

        <button
          type="button"
          data-testid={`qc-verify-${manifest.scenarioId}`}
          onClick={() => onRunVerification(manifest.scenarioId)}
          className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F0F6FA] hover:bg-slate-200/70 text-[#446E8A] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Play className="w-3.5 h-3.5 shrink-0" />
          <span>Chạy kiểm chứng</span>
        </button>

        <button
          type="button"
          data-testid={`qc-expand-${manifest.scenarioId}`}
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
        >
          <span>Chi tiết QC</span>
          {expanded ? (
            <ChevronUp className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          )}
        </button>
      </div>

      {/* Expanded Scenario Review Pack, Technical Inspector, Deep Assertions & BA Review Recorder */}
      {expanded && (
        <div
          data-testid={`qc-drawer-${manifest.scenarioId}`}
          className="pt-3 border-t border-slate-100 space-y-3"
        >
          {/* 14-point Scenario Review Pack */}
          <div className="bg-[#F0F6FA] rounded-xl p-3 space-y-2 text-xs text-slate-700">
            <p className="font-semibold text-slate-900">
              Hướng dẫn Human BA Review & Đối chiếu FRS
            </p>
            <p>
              <strong>Căn cứ FRS:</strong>{" "}
              {manifest.reviewGuide.frsTraceabilitySummaryVi}
            </p>
            <p>
              <strong>Phạm vi dữ liệu hiệu lực:</strong>{" "}
              {manifest.reviewGuide.effectiveDataScopeVi}
            </p>
            <div>
              <strong>Điều kiện tiên quyết đã seed:</strong>
              <ul className="list-disc pl-4 mt-0.5 space-y-0.5">
                {manifest.reviewGuide.seededPreconditionsVi.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <strong>Các bước review khuyến nghị:</strong>
              <ol className="list-decimal pl-4 mt-0.5 space-y-0.5">
                {manifest.reviewGuide.recommendedReviewStepsVi.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>
            <div>
              <strong>Kỳ vọng hiển thị & hành vi vận hành:</strong>
              <ul className="list-disc pl-4 mt-0.5 space-y-0.5">
                {manifest.reviewGuide.expectedOperationalUiBehaviorVi.map(
                  (item, i) => (
                    <li key={i}>{item}</li>
                  )
                )}
              </ul>
            </div>
            {manifest.reviewGuide.expectedStateTransitionVi && (
              <p>
                <strong>Chuyển trạng thái kỳ vọng:</strong>{" "}
                <span className="font-mono text-[11px] text-slate-900">
                  {manifest.reviewGuide.expectedStateTransitionVi}
                </span>
              </p>
            )}
            {manifest.reviewGuide.expectedBusinessImpactVi && (
              <p>
                <strong>Tác động nghiệp vụ kỳ vọng:</strong>{" "}
                {manifest.reviewGuide.expectedBusinessImpactVi}
              </p>
            )}
            <p>
              <strong>Mã chặn / lỗi kỳ vọng:</strong>{" "}
              <span className="font-mono text-[11px]">
                {manifest.reviewGuide.expectedGuardOrErrorCodeVi}
              </span>
            </p>
            <div>
              <strong>Đảm bảo không đột biến ngoài phạm vi:</strong>
              <ul className="list-disc pl-4 mt-0.5 space-y-0.5">
                {manifest.reviewGuide.expectedNonMutationsVi.map((nm, i) => (
                  <li key={i}>{nm}</li>
                ))}
              </ul>
            </div>
            {manifest.reviewGuide.verificationScopeBoundaryVi && (
              <p className="text-slate-800">
                <strong>Phạm vi kiểm chứng &amp; ranh giới hợp đồng:</strong>{" "}
                {manifest.reviewGuide.verificationScopeBoundaryVi}
              </p>
            )}
            {manifest.reviewGuide.knownOpenIssuesOrContractNotesVi && (
              <p className="text-amber-900">
                <strong>Lưu ý Contract / Open Issue:</strong>{" "}
                {manifest.reviewGuide.knownOpenIssuesOrContractNotesVi}
              </p>
            )}
          </div>

          {/* Human BA Screenshot Evidence Checklist (R1.3.0) */}
          {manifest.reviewGuide.screenshotChecklistVi &&
            manifest.reviewGuide.screenshotChecklistVi.length > 0 && (
              <div
                data-testid={`qc-screenshot-checklist-${manifest.scenarioId}`}
                className="bg-slate-50 rounded-xl p-3 space-y-1.5 text-xs text-slate-700"
              >
                <p className="font-semibold text-slate-900">
                  Danh mục ảnh chụp đối soát Human BA ({manifest.reviewGuide.screenshotChecklistVi.length} ảnh)
                </p>
                <ul className="list-disc pl-4 space-y-1">
                  {manifest.reviewGuide.screenshotChecklistVi.map((shot, idx) => (
                    <li key={idx}>{shot}</li>
                  ))}
                </ul>
              </div>
            )}

          {/* Provenance list */}
          <div className="bg-slate-50 rounded-xl p-3 space-y-1.5 text-xs">
            <p className="font-semibold text-slate-900">
              Nguồn dẫn chiếu thẩm quyền FRS ({manifest.frsAuthorityRefs.length})
            </p>
            {manifest.frsAuthorityRefs.map((ref, idx) => (
              <div
                key={`${ref.clauseRef}-${idx}`}
                className="py-1 border-b border-slate-200/60 last:border-b-0"
              >
                <p className="font-mono text-[11px] font-semibold text-[#446E8A]">
                  {ref.packId} · {ref.clauseRef} · {formatProvenanceVi(ref.provenance)}
                </p>
                <p className="text-slate-600">{ref.ruleSummaryVi}</p>
              </div>
            ))}
          </div>

          {/* Domain Technical Inspector */}
          <QcDomainTechnicalInspectorPanel inspector={inspector} />

          {/* Automated Verification Summary, 5-Layer Honesty Breakdown & Deep Assertions */}
          {verificationResult && (
            <div className="bg-slate-50 rounded-xl p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-slate-900">
                  Bằng chứng kiểm chứng sâu ({verificationResult.assertionsChecked} kiểm tra)
                </p>
                <span className="text-[11px] font-mono text-slate-500">
                  Thực thi: {verificationResult.executedAtDisplay}
                </span>
              </div>
              {verificationResult.simulatedBusinessClockVi && (
                <p className="text-[11px] font-mono text-[#446E8A]">
                  Business Clock mô phỏng: {verificationResult.simulatedBusinessClockVi}
                </p>
              )}
              <p className="text-slate-700 leading-relaxed">
                {verificationResult.summaryVi}
              </p>

              {verificationResult.verificationLayers && (
                <div
                  data-testid={`qc-verification-layers-${manifest.scenarioId}`}
                  className="pt-2 border-t border-slate-200/70 space-y-1 text-[11px]"
                >
                  <p className="font-semibold text-slate-900">
                    Phân tách 5 lớp kiểm chứng trung thực
                  </p>
                  <p className="text-slate-700">
                    <strong>1. Business Rule Verification:</strong>{" "}
                    <span className="font-mono font-semibold text-emerald-700">
                      {verificationResult.verificationLayers.businessRuleVerification.status}
                    </span>{" "}
                    — {verificationResult.verificationLayers.businessRuleVerification.detailVi}
                  </p>
                  <p className="text-slate-700">
                    <strong>2. State Mutation Verification:</strong>{" "}
                    <span className="font-mono font-semibold text-emerald-700">
                      {verificationResult.verificationLayers.stateMutationVerification.status}
                    </span>{" "}
                    — {verificationResult.verificationLayers.stateMutationVerification.detailVi}
                  </p>
                  <p className="text-slate-700">
                    <strong>3. UI Interaction Verification:</strong>{" "}
                    <span className="font-mono font-semibold text-amber-800">
                      {verificationResult.verificationLayers.uiInteractionVerification.status}
                    </span>{" "}
                    — {verificationResult.verificationLayers.uiInteractionVerification.detailVi}
                  </p>
                  <p className="text-slate-700">
                    <strong>4. Screenshot Evidence:</strong>{" "}
                    <span className="font-mono font-semibold text-slate-700">
                      {verificationResult.verificationLayers.screenshotEvidence.status}
                    </span>{" "}
                    — {verificationResult.verificationLayers.screenshotEvidence.detailVi}
                  </p>
                  <p className="text-slate-700">
                    <strong>5. Human BA Acceptance:</strong>{" "}
                    <span className="font-mono font-semibold text-[#446E8A]">
                      {effectiveBaStatus}
                    </span>{" "}
                    — {verificationResult.verificationLayers.humanBaAcceptance.detailVi}
                  </p>
                </div>
              )}

              {verificationResult.deepAssertions.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {verificationResult.deepAssertions.map((a) => (
                    <div
                      key={a.assertionId}
                      className="py-1 border-b border-slate-200/60 last:border-b-0"
                    >
                      <p
                        className={`font-medium ${
                          a.passed ? "text-emerald-800" : "text-rose-700"
                        }`}
                      >
                        [{a.passed ? "ĐẠT" : "LỖI"}] {a.labelVi} ({a.category})
                      </p>
                      <p className="text-[11px] text-slate-600 font-mono">
                        Kỳ vọng: {a.expectedVi} | Thực tế: {a.actualVi}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Isolated Branch Before / After Diffs (when available, e.g., SW-01 & SW-02) */}
          {verificationResult?.branchDiffSnapshots &&
            verificationResult.branchDiffSnapshots.length > 0 && (
              <div
                data-testid={`qc-branch-diffs-${manifest.scenarioId}`}
                className="bg-slate-50 rounded-xl p-3 space-y-2.5 text-xs"
              >
                <p className="font-semibold text-slate-900">
                  Đối chiếu Trước / Sau theo từng nhánh cô lập (Approve · Reject · Time Fence)
                </p>
                {verificationResult.branchDiffSnapshots.map((branch) => (
                  <div
                    key={branch.branchId}
                    className="pt-1.5 border-t border-slate-200/70 first:border-t-0 first:pt-0 space-y-1"
                  >
                    <p className="text-[11px] font-semibold text-[#446E8A]">
                      {branch.branchLabelVi}
                    </p>
                    {branch.diffRows.map((row, idx) => (
                      <p
                        key={`${branch.branchId}-${idx}`}
                        className="font-mono text-[11px] text-slate-700"
                      >
                        {row.fieldLabelVi}: {row.beforeValueVi} →{" "}
                        <strong
                          className={
                            row.changed ? "text-slate-900" : "text-slate-500"
                          }
                        >
                          {row.afterValueVi}
                        </strong>
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            )}

          {/* Before / After Diff Rows */}
          {diffRowsToRender.length > 0 && (
            <div className="bg-slate-50 rounded-xl p-3 space-y-1.5 text-xs">
              <p className="font-semibold text-slate-900">
                Đối chiếu trạng thái Trước / Sau (Before / After Diff)
              </p>
              {diffRowsToRender.map((row, idx) => (
                <div
                  key={`${row.fieldLabelVi}-${idx}`}
                  className="py-1 border-b border-slate-200/60 last:border-b-0"
                >
                  <p className="text-[11px] text-slate-500">
                    {row.entityCategoryVi} · {row.fieldLabelVi}
                  </p>
                  <p className="font-mono text-[11px] text-slate-800">
                    {row.beforeValueVi} →{" "}
                    <strong
                      className={
                        row.changed ? "text-[#446E8A]" : "text-slate-700"
                      }
                    >
                      {row.afterValueVi}
                    </strong>
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Linked Cross-Domain References (no double-count) */}
          {manifest.linkedCrossDomainScenarioIds.length > 0 &&
            manifest.domain !== "CROSS_DOMAIN" && (
              <div className="bg-slate-50 rounded-xl p-3 space-y-1.5 text-xs">
                <p className="font-semibold text-slate-900">
                  Tham chiếu kịch bản Liên miền liên quan (không tính trùng vào tổng số miền)
                </p>
                <div className="flex flex-wrap gap-2">
                  {manifest.linkedCrossDomainScenarioIds.map((xId) => (
                    <button
                      key={xId}
                      type="button"
                      onClick={() => onNavigateCrossDomain?.(xId)}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white hover:bg-[#F0F6FA] text-[#446E8A] text-xs font-semibold transition-colors"
                    >
                      Xem {xId} trong QC Liên miền →
                    </button>
                  ))}
                </div>
              </div>
            )}

          {/* Isolated Scenario Reset trigger */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-500">
              Khôi phục dữ liệu thực thể mà không làm mất ghi chú BA
            </span>
            <button
              type="button"
              data-testid={`qc-reset-trigger-${manifest.scenarioId}`}
              onClick={() => onRequestReset(manifest.scenarioId)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Khôi phục kịch bản</span>
            </button>
          </div>

          {/* Human BA Review Recorder */}
          <div className="bg-slate-50 rounded-xl p-3 space-y-2.5">
            <p className="text-xs font-semibold text-slate-900">
              Ghi nhận kết quả nghiệm thu của Human BA
            </p>
            <div className="space-y-1">
              <label
                htmlFor={`ba-status-${manifest.scenarioId}`}
                className="block text-[11px] font-medium text-slate-600"
              >
                Trạng thái nghiệm thu BA
              </label>
              <select
                id={`ba-status-${manifest.scenarioId}`}
                data-testid={`qc-ba-status-select-${manifest.scenarioId}`}
                value={draftBaStatus}
                onChange={(e) => {
                  setDraftBaStatus(e.target.value as HumanBaReviewStatus);
                  setSavedNotice(null);
                }}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-800"
              >
                <option value="NOT_REVIEWED">Chưa review</option>
                <option value="IN_REVIEW">Đang review</option>
                <option value="NEEDS_REMEDIATION">Cần chỉnh sửa</option>
                {manifest.domain === "ATTENDANCE" && (
                  <option value="ACCEPTED_IN_PRIOR_BASELINE">
                    Đã nghiệm thu ở baseline trước
                  </option>
                )}
                <option value="ACCEPTED_BY_HUMAN_BA">
                  Đã được Human BA nghiệm thu
                </option>
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor={`ba-note-${manifest.scenarioId}`}
                className="block text-[11px] font-medium text-slate-600"
              >
                Ghi chú nhận xét của Human BA
              </label>
              <textarea
                id={`ba-note-${manifest.scenarioId}`}
                data-testid={`qc-ba-note-input-${manifest.scenarioId}`}
                rows={2}
                value={draftBaNote}
                onChange={(e) => {
                  setDraftBaNote(e.target.value);
                  setSavedNotice(null);
                }}
                placeholder="Nhập nhận xét nghiệm thu, điểm cần lưu ý hoặc quyết định nghiệp vụ..."
                className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-800"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor={`ba-findings-${manifest.scenarioId}`}
                className="block text-[11px] font-medium text-slate-600"
              >
                Mã Finding liên quan (phân tách bằng dấu phẩy, tùy chọn)
              </label>
              <input
                id={`ba-findings-${manifest.scenarioId}`}
                data-testid={`qc-ba-findings-input-${manifest.scenarioId}`}
                type="text"
                value={draftFindings}
                onChange={(e) => {
                  setDraftFindings(e.target.value);
                  setSavedNotice(null);
                }}
                placeholder="Ví dụ: F-SW-01, OAI-03"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs text-slate-800"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="space-y-0.5">
                <span className="block text-[11px] text-slate-500">
                  {baRecord
                    ? `Cập nhật lần cuối: ${baRecord.updatedAtDisplay}`
                    : "Chưa có bản ghi lưu tay từ BA"}
                </span>
                {baRecord && (
                  <span
                    data-testid={`qc-ba-reviewed-build-${manifest.scenarioId}`}
                    className="block text-[11px] font-mono text-[#446E8A]"
                  >
                    Bản dựng ghi nhận: {baRecord.reviewedBuildId}
                    {baRecord.reviewedBuildId !== APP_BUILD_ID
                      ? " · Bảo toàn từ bản dựng trước"
                      : " · Bản dựng hiện tại"}
                  </span>
                )}
              </div>
              <button
                type="button"
                data-testid={`qc-ba-save-${manifest.scenarioId}`}
                onClick={handleSaveBa}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                Lưu đánh giá BA
              </button>
            </div>
            {savedNotice && (
              <p
                data-testid={`qc-ba-saved-notice-${manifest.scenarioId}`}
                className="text-[11px] text-emerald-700 font-medium"
              >
                {savedNotice}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
