import React, { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Play, RotateCcw, Search, Wrench } from "lucide-react";
import { APP_BUILD_ID } from "@/buildInfo";
import { useMultiDomainApproval } from "@/context/MultiDomainApprovalContext";
import { matchesViContains } from "@/lib/managerFilterUtils";
import {
  DEDICATED_QC_CONTROLLER_ROUTES,
  resolveEffectiveBaReviewStatus,
} from "@/services/multiDomainQcControllerService";
import {
  QC_DOMAIN_LABELS_VI,
  QcDependencyResetConfirmModal,
  QcScenarioReviewCard,
} from "@/components/manager/qc/QcSharedControls";
import type {
  HumanBaReviewStatus,
  QcDomainKey,
  QcScenarioDependencyPlan,
  QcScenarioManifest,
} from "@/types/managerMultiDomainApproval";

type MultiDomainQcKey = Exclude<QcDomainKey, "ATTENDANCE">;

const DOMAIN_HEADER_DESCRIPTIONS_VI: Record<MultiDomainQcKey, string> = {
  SHIFT_SWAP:
    "Kiểm thử độc lập miền Duyệt Đổi ca (FAP-01 · FR-SW-01..06): xác thực người nhận ca, kỹ năng bàn giao, ngưỡng thời gian, vượt quỹ công có cảnh báo và chốt chặn contract đổi hai chiều.",
  SHIFT_REGISTRATION_CANCELLATION:
    "Kiểm thử độc lập miền Duyệt Hủy đăng ký ca (FAP-02 · FR-SRC-01..06): hoàn slot định mức chính thức/thử việc, nhân viên tự rút đơn, tự động đóng khi lịch ca chuyển trạng thái và cô lập lỗi thông báo.",
  LEAVE_REQUEST:
    "Kiểm thử độc lập miền Duyệt Đơn nghỉ phép (FAP-03 · FR-LV-01..10): quy đổi theo ca R2 với chốt chặn trước làm tròn [0..1], trần phép năm 1.0 ngày/ngày, thống kê nghỉ không lương độc lập, snapshot phiên bản chính sách và gỡ lịch ca.",
  LEAVE_CANCEL_REQUEST:
    "Kiểm thử độc lập miền Duyệt Đơn hủy nghỉ phép (FAP-04 · FR-LV-11): tính lại trần phép năm trong ngày, kích hoạt giữ chỗ đơn chờ duyệt cùng ngày, chặn kỳ công khóa và không tự xếp lại ca.",
  CROSS_DOMAIN:
    "Kiểm thử tương tác Liên miền (FAP-00..04): Nghỉ phép ↔ Đổi ca treo, Hủy đăng ký ca ↔ Công bố/Duyệt/Từ chối lịch, Thiếu cả vào/ra và cây phân quyền phạm vi hiệu lực.",
};

export const QcDomainControllerScreen: React.FC<{
  domain: MultiDomainQcKey;
}> = ({ domain }) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const focusedScenarioId = searchParams.get("focus");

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
    resetDomainState,
    getScenarioResetPlan,
    getDomainTechnicalInspector,
    getEntityBeforeAfterDiff,
    armEntityCommitConflict,
    getArmedCommitConflicts,
    clearArmedCommitConflicts,
    simulateSrcExternalEvent,
    multiDomainToast,
    clearMultiDomainToast,
  } = useMultiDomainApproval();

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [selectedBaFilter, setSelectedBaFilter] = useState<
    "ALL" | HumanBaReviewStatus
  >("ALL");
  const [selectedScopeFilter, setSelectedScopeFilter] = useState<
    "ALL" | "NEW_FRS" | "CONTRACT_PENDING"
  >("ALL");
  const [pendingResetPlan, setPendingResetPlan] =
    useState<QcScenarioDependencyPlan | null>(null);
  const [confirmDomainResetOpen, setConfirmDomainResetOpen] = useState(false);
  const [showSimTools, setShowSimTools] = useState(false);

  const domainManifests = useMemo(
    () => manifests.filter((m) => m.domain === domain),
    [manifests, domain]
  );

  const [selectedEntityForConflict, setSelectedEntityForConflict] =
    useState<string>(() => domainManifests[0]?.primaryEntityId ?? "");
  const [selectedSrcTargetId, setSelectedSrcTargetId] =
    useState<string>("SRC-REQ-001");

  const domainMetrics = getDomainRollupMetrics(domain);

  const categoryOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const m of domainManifests) {
      if (!seen.has(m.categoryKey)) {
        seen.set(m.categoryKey, m.categoryLabelVi);
      }
    }
    return Array.from(seen.entries()).map(([key, label]) => ({ key, label }));
  }, [domainManifests]);

  const linkedCrossDomainManifests = useMemo(() => {
    if (domain === "CROSS_DOMAIN") return [];
    const linkedIds = new Set<string>();
    for (const m of domainManifests) {
      for (const xId of m.linkedCrossDomainScenarioIds) {
        linkedIds.add(xId);
      }
    }
    return manifests.filter(
      (m) => m.domain === "CROSS_DOMAIN" && linkedIds.has(m.scenarioId)
    );
  }, [domain, domainManifests, manifests]);

  const filteredManifests = useMemo(() => {
    return domainManifests.filter((m) => {
      if (selectedCategory !== "ALL" && m.categoryKey !== selectedCategory) {
        return false;
      }
      const effBa = resolveEffectiveBaReviewStatus(m, baReviewRecords);
      if (selectedBaFilter !== "ALL" && effBa !== selectedBaFilter) {
        return false;
      }
      if (selectedScopeFilter === "NEW_FRS" && m.isBaselineR12Scenario) {
        return false;
      }
      if (
        selectedScopeFilter === "CONTRACT_PENDING" &&
        m.qcExecutionStatus !== "CONTRACT_PENDING"
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const haystack = [
          m.scenarioId,
          m.titleVi,
          m.businessObjectiveVi,
          m.primaryEntityId,
          m.categoryLabelVi,
          m.frsAuthorities.join(" "),
          m.reviewGuide.expectedGuardOrErrorCodeVi,
        ].join(" ");
        if (!matchesViContains(haystack, searchQuery)) {
          return false;
        }
      }
      return true;
    });
  }, [
    domainManifests,
    selectedCategory,
    selectedBaFilter,
    selectedScopeFilter,
    searchQuery,
    baReviewRecords,
  ]);

  const uniqueDomainEntities = useMemo(() => {
    const ids = new Set<string>();
    for (const m of domainManifests) {
      ids.add(m.primaryEntityId);
    }
    return Array.from(ids);
  }, [domainManifests]);

  const armedConflicts = getArmedCommitConflicts();

  const handleLaunchScenario = (manifest: QcScenarioManifest) => {
    const controllerRoute = DEDICATED_QC_CONTROLLER_ROUTES[domain];
    const prepared = prepareScenarioLaunch(
      manifest.scenarioId,
      controllerRoute
    );
    if (prepared) {
      navigate(prepared.targetRoute);
    }
  };

  return (
    <div
      data-testid={`qc-domain-screen-${domain}`}
      className="flex-1 flex flex-col bg-slate-50 min-h-full"
    >
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-2">
        <button
          type="button"
          data-testid="qc-domain-back-hub"
          onClick={() => navigate(DEDICATED_QC_CONTROLLER_ROUTES.HUB)}
          className="min-h-[44px] pr-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Danh mục QC</span>
        </button>

        <h1 className="text-sm font-bold text-slate-900 truncate">
          QC {QC_DOMAIN_LABELS_VI[domain]}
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
        {/* Domain Summary & Batch Controls — Single-level card */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="space-y-1">
            <p className="text-[11px] text-[#446E8A] font-medium tabular-nums">
              Miền nghiệp vụ: {QC_DOMAIN_LABELS_VI[domain]} ·{" "}
              {domainMetrics.totalScenarios} kịch bản ({domainMetrics.baselineScenarios} gốc +{" "}
              {domainMetrics.newFrsScenarios} mới từ FRS)
            </p>
            <h2 className="text-base font-bold text-slate-900 leading-snug">
              Bộ điều khiển QC chuyên biệt — {QC_DOMAIN_LABELS_VI[domain]}
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              {DOMAIN_HEADER_DESCRIPTIONS_VI[domain]}
            </p>
          </div>

          <div className="bg-slate-50 rounded-xl p-3 space-y-1 text-xs tabular-nums">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-slate-500">Nghiệm thu Human BA:</span>
              <span className="font-semibold text-slate-800 text-right">
                {domainMetrics.baAcceptedByHumanBa +
                  domainMetrics.baAcceptedPriorBaseline}
                /{domainMetrics.totalScenarios} đã nghiệm thu ·{" "}
                {domainMetrics.baInReview} đang review ·{" "}
                {domainMetrics.baNeedsRemediation} cần sửa
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-slate-500">Kiểm chứng tự động (hiệu lực):</span>
              <span className="font-semibold text-slate-800 text-right">
                {domainMetrics.currentVerifiedPassTotal}/
                {domainMetrics.totalScenarios} đạt ({domainMetrics.autoFullPathPass} luồng đủ ·{" "}
                {domainMetrics.autoExpectedGuardPass} chốt chặn ·{" "}
                {domainMetrics.autoContractPendingGuardPass} chờ contract
                {domainMetrics.autoStaleCount > 0
                  ? ` · ${domainMetrics.autoStaleCount} bằng chứng cũ không tính`
                  : ""}
                )
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="qc-domain-run-batch"
              onClick={() => runDomainVerificationBatch(domain)}
              className="flex-1 min-w-[165px] min-h-[44px] px-3.5 py-2 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 shrink-0" />
              <span>Chạy kiểm chứng miền ({domainMetrics.totalScenarios})</span>
            </button>

            <button
              type="button"
              data-testid="qc-domain-reset-trigger"
              onClick={() => setConfirmDomainResetOpen(true)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Khôi phục miền</span>
            </button>

            <button
              type="button"
              data-testid="qc-domain-toggle-sim"
              onClick={() => setShowSimTools((v) => !v)}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F0F6FA] hover:bg-slate-200/70 text-[#446E8A] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Wrench className="w-3.5 h-3.5 shrink-0" />
              <span>Mô phỏng</span>
            </button>
          </div>

          {/* Domain-Scoped Simulation & Entity Conflict Injector Drawer */}
          {showSimTools && (
            <div
              data-testid="qc-domain-sim-drawer"
              className="bg-slate-50 rounded-xl p-3 space-y-3 text-xs"
            >
              <div className="space-y-2">
                <p className="font-semibold text-slate-900">
                  Tiêm xung đột phiên bản 409 cô lập theo đúng thực thể (QC-09)
                </p>
                <div className="flex flex-wrap gap-2">
                  <select
                    aria-label="Chọn thực thể cần tiêm xung đột 409"
                    data-testid="qc-sim-entity-select"
                    value={selectedEntityForConflict}
                    onChange={(e) => setSelectedEntityForConflict(e.target.value)}
                    className="flex-1 min-w-[140px] min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs"
                  >
                    {uniqueDomainEntities.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    data-testid="qc-sim-arm-409"
                    onClick={() => {
                      if (selectedEntityForConflict) {
                        armEntityCommitConflict(selectedEntityForConflict);
                      }
                    }}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] text-white text-xs font-semibold whitespace-nowrap"
                  >
                    Gài lỗi 409 cho thực thể
                  </button>
                  {armedConflicts.length > 0 && (
                    <button
                      type="button"
                      data-testid="qc-sim-clear-409"
                      onClick={clearArmedCommitConflicts}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold whitespace-nowrap"
                    >
                      Xóa tất cả ({armedConflicts.length})
                    </button>
                  )}
                </div>
                {armedConflicts.length > 0 && (
                  <p className="text-[11px] text-amber-800 font-mono">
                    Thực thể đang gài lỗi:{" "}
                    {armedConflicts.map((c) => `${c.entityId}:${c.error.code}`).join(", ")}
                  </p>
                )}
              </div>

              {domain === "SHIFT_REGISTRATION_CANCELLATION" && (
                <div className="pt-2 border-t border-slate-200/70 space-y-2">
                  <p className="font-semibold text-slate-900">
                    Mô phỏng sự kiện bên ngoài trên đơn Hủy đăng ký ca
                  </p>
                  <select
                    aria-label="Chọn đơn Hủy đăng ký ca"
                    value={selectedSrcTargetId}
                    onChange={(e) => setSelectedSrcTargetId(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs"
                  >
                    {uniqueDomainEntities
                      .filter((id) => id.startsWith("SRC-"))
                      .map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                  </select>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        simulateSrcExternalEvent(
                          "PUBLISH_SHIFT",
                          selectedSrcTargetId
                        )
                      }
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white text-slate-800 text-[11px] font-semibold"
                    >
                      Công bố lịch ca
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        simulateSrcExternalEvent(
                          "APPROVE_ROSTER",
                          selectedSrcTargetId
                        )
                      }
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white text-slate-800 text-[11px] font-semibold"
                    >
                      Duyệt phân ca
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        simulateSrcExternalEvent(
                          "REJECT_ROSTER",
                          selectedSrcTargetId
                        )
                      }
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white text-slate-800 text-[11px] font-semibold"
                    >
                      Hệ thống từ chối đăng ký
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        simulateSrcExternalEvent(
                          "EMPLOYEE_WITHDRAW",
                          selectedSrcTargetId
                        )
                      }
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white text-slate-800 text-[11px] font-semibold"
                    >
                      Nhân viên tự rút đơn
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Search & Domain Filter Bar — Single-level card */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              data-testid="qc-domain-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã kịch bản, tên, điều khoản FRS hoặc mã lỗi..."
              className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800"
            />
          </div>

          {/* Category segmented filter buttons */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-slate-500">
              Nhóm nghiệp vụ trong miền
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedCategory("ALL")}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  selectedCategory === "ALL"
                    ? "bg-[#558BAD] text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                Tất cả nhóm ({domainManifests.length})
              </button>
              {categoryOptions.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  data-testid={`qc-cat-filter-${cat.key}`}
                  onClick={() => setSelectedCategory(cat.key)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    selectedCategory === cat.key
                      ? "bg-[#558BAD] text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {/* BA Status & Scope Filter Selects */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="qc-ba-filter"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                Lọc theo nghiệm thu BA
              </label>
              <select
                id="qc-ba-filter"
                data-testid="qc-ba-filter-select"
                value={selectedBaFilter}
                onChange={(e) =>
                  setSelectedBaFilter(
                    e.target.value as "ALL" | HumanBaReviewStatus
                  )
                }
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800"
              >
                <option value="ALL">Tất cả trạng thái BA</option>
                <option value="NOT_REVIEWED">Chưa review</option>
                <option value="IN_REVIEW">Đang review</option>
                <option value="NEEDS_REMEDIATION">Cần chỉnh sửa</option>
                <option value="ACCEPTED_BY_HUMAN_BA">
                  Đã được Human BA nghiệm thu
                </option>
              </select>
            </div>

            <div>
              <label
                htmlFor="qc-scope-filter"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                Lọc theo nguồn kịch bản
              </label>
              <select
                id="qc-scope-filter"
                data-testid="qc-scope-filter-select"
                value={selectedScopeFilter}
                onChange={(e) =>
                  setSelectedScopeFilter(
                    e.target.value as "ALL" | "NEW_FRS" | "CONTRACT_PENDING"
                  )
                }
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800"
              >
                <option value="ALL">Tất cả kịch bản trong miền</option>
                <option value="NEW_FRS">Chỉ kịch bản mới bổ sung từ FRS</option>
                <option value="CONTRACT_PENDING">
                  Chỉ kịch bản đang chờ contract
                </option>
              </select>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 tabular-nums">
            Đang hiển thị <strong>{filteredManifests.length}</strong> /{" "}
            {domainManifests.length} kịch bản của miền {QC_DOMAIN_LABELS_VI[domain]}.
          </p>
        </section>

        {/* Filtered Scenario List */}
        {filteredManifests.length === 0 ? (
          <section className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-800">
              Không tìm thấy kịch bản phù hợp bộ lọc
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSelectedCategory("ALL");
                setSelectedBaFilter("ALL");
                setSelectedScopeFilter("ALL");
              }}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#558BAD] text-white text-xs font-semibold"
            >
              Xóa bộ lọc tìm kiếm
            </button>
          </section>
        ) : (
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
                  liveDiffRows={getEntityBeforeAfterDiff(manifest.scenarioId)}
                  onLaunchScenario={handleLaunchScenario}
                  onRunVerification={runScenarioVerification}
                  onRequestReset={(id) =>
                    setPendingResetPlan(getScenarioResetPlan(id))
                  }
                  onSaveBaReview={updateHumanBaReviewRecord}
                  onNavigateCrossDomain={(xId) =>
                    navigate(
                      `${DEDICATED_QC_CONTROLLER_ROUTES.CROSS_DOMAIN}?focus=${encodeURIComponent(
                        xId
                      )}`
                    )
                  }
                />
              );
            })}
          </div>
        )}

        {/* Linked Cross-Domain References Section (No double-counting into domain totals) */}
        {linkedCrossDomainManifests.length > 0 && (
          <section
            data-testid={`qc-linked-xdom-section-${domain}`}
            className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5"
          >
            <div className="space-y-0.5">
              <p className="text-[11px] font-medium text-[#446E8A]">
                Tham chiếu liên miền (thuộc bộ đếm QC Liên miền — không tính trùng)
              </p>
              <h3 className="text-sm font-bold text-slate-900">
                Các kịch bản Liên miền có tác động đến {QC_DOMAIN_LABELS_VI[domain]}
              </h3>
            </div>
            <div className="divide-y divide-slate-100">
              {linkedCrossDomainManifests.map((xm) => (
                <div
                  key={xm.scenarioId}
                  className="py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {xm.scenarioId} · {xm.titleVi}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {xm.businessObjectiveVi}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `${DEDICATED_QC_CONTROLLER_ROUTES.CROSS_DOMAIN}?focus=${encodeURIComponent(
                          xm.scenarioId
                        )}`
                      )
                    }
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F0F6FA] hover:bg-[#558BAD] text-[#446E8A] hover:text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                  >
                    Mở {xm.scenarioId}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Scenario Dependency Reset Confirmation Modal */}
      <QcDependencyResetConfirmModal
        plan={pendingResetPlan}
        onCancel={() => setPendingResetPlan(null)}
        onConfirm={(scenarioId) => {
          resetScenarioState(scenarioId);
          setPendingResetPlan(null);
        }}
      />

      {/* Domain Reset Confirmation Modal */}
      {confirmDomainResetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="qc-domain-reset-modal"
          className="fixed inset-0 z-[110] bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xl">
            <h3 className="text-sm font-bold text-slate-900">
              Khôi phục toàn bộ dữ liệu miền {QC_DOMAIN_LABELS_VI[domain]}?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Thao tác này khôi phục các thực thể vận hành thuộc miền{" "}
              <strong>{QC_DOMAIN_LABELS_VI[domain]}</strong> về dữ liệu chuẩn ban đầu mà không ảnh hưởng đến Ticket chấm công (SC-01..SC-30) và không xóa ghi chú nghiệm thu của Human BA.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDomainResetOpen(false)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
              >
                Hủy
              </button>
              <button
                type="button"
                data-testid="qc-domain-reset-confirm-btn"
                onClick={() => {
                  resetDomainState(domain);
                  setConfirmDomainResetOpen(false);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] text-white text-xs font-semibold"
              >
                Xác nhận khôi phục miền
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
