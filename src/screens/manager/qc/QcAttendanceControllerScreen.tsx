import React, { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ChevronRight, Play, RotateCcw, Search } from "lucide-react";
import { APP_BUILD_ID } from "@/buildInfo";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import { useMultiDomainApproval } from "@/context/MultiDomainApprovalContext";
import { matchesViContains } from "@/lib/managerFilterUtils";
import {
  DEDICATED_QC_CONTROLLER_ROUTES,
  resolveEffectiveBaReviewStatus,
} from "@/services/multiDomainQcControllerService";
import {
  QcDependencyResetConfirmModal,
  QcScenarioReviewCard,
} from "@/components/manager/qc/QcSharedControls";
import type {
  HumanBaReviewStatus,
  QcScenarioDependencyPlan,
  QcScenarioManifest,
} from "@/types/managerMultiDomainApproval";

export const QcAttendanceControllerScreen: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const focusedScenarioId = searchParams.get("focus");

  const { resetDemoScenarioData } = useManagerApproval();
  const {
    manifests,
    baReviewRecords,
    updateHumanBaReviewRecord,
    lastVerificationResults,
    isScenarioEvidenceStale,
    getDomainRollupMetrics,
    prepareScenarioLaunch,
    runScenarioVerification,
    runDomainVerificationBatch,
    resetScenarioState,
    getScenarioResetPlan,
    getDomainTechnicalInspector,
    showMultiDomainToast,
    multiDomainToast,
    clearMultiDomainToast,
  } = useMultiDomainApproval();

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedBaFilter, setSelectedBaFilter] = useState<
    "ALL" | HumanBaReviewStatus
  >("ALL");
  const [pendingResetPlan, setPendingResetPlan] =
    useState<QcScenarioDependencyPlan | null>(null);
  const [confirmFullAttReset, setConfirmFullAttReset] = useState(false);

  const attendanceManifests = useMemo(
    () => manifests.filter((m) => m.domain === "ATTENDANCE"),
    [manifests]
  );

  const metrics = getDomainRollupMetrics("ATTENDANCE");

  const filteredManifests = useMemo(() => {
    return attendanceManifests.filter((m) => {
      const effBa = resolveEffectiveBaReviewStatus(m, baReviewRecords);
      if (selectedBaFilter !== "ALL" && effBa !== selectedBaFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const hay = `${m.scenarioId} ${m.titleVi} ${m.businessObjectiveVi} ${m.primaryEntityId}`;
        if (!matchesViContains(hay, searchQuery)) return false;
      }
      return true;
    });
  }, [attendanceManifests, selectedBaFilter, searchQuery, baReviewRecords]);

  const handleLaunch = (manifest: QcScenarioManifest) => {
    const prepared = prepareScenarioLaunch(
      manifest.scenarioId,
      DEDICATED_QC_CONTROLLER_ROUTES.ATTENDANCE
    );
    if (prepared) {
      navigate(prepared.targetRoute);
    }
  };

  return (
    <div
      data-testid="qc-attendance-screen"
      className="flex-1 flex flex-col bg-slate-50 min-h-full"
    >
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-2">
        <button
          type="button"
          data-testid="qc-attendance-back-hub"
          onClick={() => navigate(DEDICATED_QC_CONTROLLER_ROUTES.HUB)}
          className="min-h-[44px] pr-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Danh mục QC</span>
        </button>

        <h1 className="text-sm font-bold text-slate-900 truncate">
          QC Ticket chấm công (Baseline)
        </h1>

        <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap shrink-0">
          {APP_BUILD_ID.split(" ")[0]}
        </span>
      </header>

      {multiDomainToast && (
        <div className="mx-4 mt-3 px-3.5 py-2.5 rounded-xl bg-[#F0F6FA] text-xs text-slate-800 flex items-center justify-between gap-2">
          <span>{multiDomainToast.message}</span>
          <button
            type="button"
            onClick={clearMultiDomainToast}
            className="text-[11px] font-semibold text-[#446E8A] px-2 py-1"
          >
            Đóng
          </button>
        </div>
      )}

      <main className="p-4 space-y-3 pb-10">
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="space-y-1">
            <p className="text-[11px] font-medium text-emerald-700">
              Baseline đã được Human BA nghiệm thu ở các vòng trước (SC-01..SC-30)
            </p>
            <h2 className="text-base font-bold text-slate-900 leading-snug">
              Bảo toàn nguyên vẹn {metrics.totalScenarios} kịch bản Ticket chấm công
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Toàn bộ logic xét duyệt Ticket chấm công, đối soát giờ ra Option C (SC-15), thời gian di chuyển (SC-16..18), thiếu chấm vào tự hủy (SC-21), từ chối toàn phần (SC-22) và OT lịch sử (SC-28..30) được giữ nguyên 100%.
            </p>
          </div>

          <div className="bg-slate-50 rounded-xl p-3 space-y-1.5 text-xs tabular-nums">
            <p>
              1. Nghiệm thu Baseline trước (R1.1.1.12):{" "}
              <strong
                data-testid="qc-att-prior-baseline-summary"
                className="text-emerald-700"
              >
                {metrics.baAcceptedPriorBaseline + metrics.baAcceptedByHumanBa}/
                {metrics.totalScenarios} kịch bản đã nghiệm thu
              </strong>
            </p>
            <p>
              2. Kiểm chứng hồi quy bản dựng hiện tại (hiệu lực):{" "}
              <strong
                data-testid="qc-att-current-regression-summary"
                className="text-slate-900"
              >
                {metrics.currentVerifiedPassTotal}/{metrics.totalScenarios} đạt
              </strong>
              {" · "}
              <span>
                {metrics.autoFullPathPass} luồng đủ ·{" "}
                {metrics.autoExpectedGuardPass} chốt chặn ·{" "}
                {metrics.autoHistoricalReadOnlyPass} lịch sử chỉ đọc
                {metrics.autoStaleCount > 0
                  ? ` · ${metrics.autoStaleCount} bằng chứng cũ không tính`
                  : ""}
              </span>
            </p>
            <p className="text-[11px] text-slate-500 pt-0.5">
              Thực thi trên bộ điều hợp cô lập (không làm biến đổi dữ liệu vận hành đang mở). Kho dữ liệu Ticket chấm công dùng bộ khôi phục nguyên khối cho cả 30 Ticket (tách biệt với 4 miền mới và không xóa ghi chú BA).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="qc-attendance-run-batch"
              onClick={() => runDomainVerificationBatch("ATTENDANCE")}
              className="flex-1 min-w-[175px] min-h-[44px] px-3.5 py-2 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 shrink-0" />
              <span>Chạy kiểm chứng miền ({metrics.totalScenarios})</span>
            </button>

            <button
              type="button"
              data-testid="qc-attendance-reset-all"
              onClick={() => setConfirmFullAttReset(true)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Khôi phục 30 Ticket</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate("/manager")}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F0F6FA] hover:bg-[#558BAD] text-[#446E8A] hover:text-white text-xs font-semibold inline-flex items-center justify-between gap-1.5 transition-colors"
          >
            <span className="truncate">
              Mở biến thể nâng cao SC-14 / SC-15 tại Trang chủ
            </span>
            <ChevronRight className="w-4 h-4 shrink-0" />
          </button>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              data-testid="qc-attendance-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm kịch bản SC-01..SC-30 hoặc mã Ticket..."
              className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800"
            />
          </div>

          <div>
            <label
              htmlFor="att-ba-filter"
              className="block text-[11px] font-medium text-slate-500 mb-1"
            >
              Lọc theo trạng thái nghiệm thu BA
            </label>
            <select
              id="att-ba-filter"
              value={selectedBaFilter}
              onChange={(e) =>
                setSelectedBaFilter(
                  e.target.value as "ALL" | HumanBaReviewStatus
                )
              }
              className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800"
            >
              <option value="ALL">Tất cả ({attendanceManifests.length})</option>
              <option value="ACCEPTED_IN_PRIOR_BASELINE">
                Đã nghiệm thu ở baseline trước
              </option>
              <option value="ACCEPTED_BY_HUMAN_BA">
                Đã được Human BA nghiệm thu bổ sung
              </option>
              <option value="IN_REVIEW">Đang review lại</option>
              <option value="NEEDS_REMEDIATION">Cần chỉnh sửa</option>
            </select>
          </div>
        </section>

        <div className="space-y-3">
          {filteredManifests.map((manifest) => {
            const effBa = resolveEffectiveBaReviewStatus(
              manifest,
              baReviewRecords
            );
            return (
              <QcScenarioReviewCard
                key={manifest.scenarioId}
                manifest={manifest}
                effectiveBaStatus={effBa}
                baRecord={baReviewRecords[manifest.scenarioId]}
                verificationResult={
                  lastVerificationResults[manifest.scenarioId]
                }
                isEvidenceStale={isScenarioEvidenceStale(manifest.scenarioId)}
                isFocused={focusedScenarioId === manifest.scenarioId}
                inspector={getDomainTechnicalInspector(
                  manifest.scenarioId,
                  manifest.primaryEntityId
                )}
                liveDiffRows={[]}
                onLaunchScenario={handleLaunch}
                onRunVerification={runScenarioVerification}
                onRequestReset={(id) =>
                  setPendingResetPlan(getScenarioResetPlan(id))
                }
                onSaveBaReview={updateHumanBaReviewRecord}
              />
            );
          })}
        </div>
      </main>

      <QcDependencyResetConfirmModal
        plan={pendingResetPlan}
        onCancel={() => setPendingResetPlan(null)}
        onConfirm={(scenarioId) => {
          resetScenarioState(scenarioId);
          setPendingResetPlan(null);
        }}
      />

      {confirmFullAttReset && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[110] bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xl">
            <h3 className="text-sm font-bold text-slate-900">
              Khôi phục toàn bộ 30 kịch bản Ticket chấm công?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Kho dữ liệu Ticket chấm công (SC-01..SC-30) sẽ quay về trạng thái gốc. Dữ liệu của 4 miền Đổi ca, Hủy đăng ký ca, Nghỉ phép, Hủy nghỉ phép và toàn bộ ghi chú Human BA được giữ nguyên.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmFullAttReset(false)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  resetDemoScenarioData();
                  setConfirmFullAttReset(false);
                  showMultiDomainToast(
                    "Đã khôi phục 30 kịch bản Ticket chấm công (bảo toàn 4 miền mới và ghi chú BA).",
                    "INFO"
                  );
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] text-white text-xs font-semibold"
              >
                Xác nhận khôi phục
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
