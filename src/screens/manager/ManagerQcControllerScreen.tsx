import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  ExternalLink,
  Play,
  RotateCcw,
  Search,
  Wrench,
  XCircle,
} from "lucide-react";
import { APP_BUILD_ID, APP_BUILD_NOTE } from "@/buildInfo";
import {
  LEGACY_VS_CURRENT_DISCREPANCY_REGISTER,
  OPEN_AUTHORITY_ISSUES_REGISTER,
} from "@/data/managerMultiDomainDemoData";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import { useMultiDomainApproval } from "@/context/MultiDomainApprovalContext";
import { multiDomainApprovalStore } from "@/services/multiDomainApprovalStore";
import { shiftRegistrationCancellationAdapter } from "@/services/shiftRegistrationCancellationAdapter";
import {
  runSupplementalR121InAppVerification,
  type SupplementalUxBatchReport,
} from "@/services/uxRegressionVerificationService";
import type {
  HumanBaReviewStatus,
  QcDomainKey,
  QcExecutionStatus,
} from "@/types/managerMultiDomainApproval";
import {
  MultiDomainToastBanner,
  MultiDomainTopHeader,
} from "@/components/manager/MultiDomainSharedComponents";

function formatQcExecStatusVi(st: QcExecutionStatus): string {
  switch (st) {
    case "EXECUTABLE_HAPPY_PATH":
      return "Luồng duyệt chuẩn (Thực thi)";
    case "EXECUTABLE_GUARD_OR_REJECT_PATH":
      return "Luồng chặn / Từ chối (Thực thi)";
    case "EXECUTABLE_READ_ONLY_HISTORICAL":
      return "Đối soát lịch sử chỉ đọc";
    case "CONTRACT_PENDING":
      return "Chờ hợp đồng backend (CONTRACT_PENDING)";
    case "BUSINESS_AUTHORITY_PENDING":
      return "Chờ xác nhận BA (BUSINESS_AUTHORITY_PENDING)";
    case "NOT_IMPLEMENTED":
      return "Chưa triển khai";
  }
}

function formatBaReviewStatusVi(st: HumanBaReviewStatus): string {
  switch (st) {
    case "NOT_REVIEWED":
      return "BA: Chưa nghiệm thu (NOT_REVIEWED)";
    case "IN_REVIEW":
      return "BA: Đang rà soát";
    case "NEEDS_REMEDIATION":
      return "BA: Cần hiệu chỉnh";
    case "ACCEPTED_IN_PRIOR_BASELINE":
      return "BA: Đã nghiệm thu ở R1.1.1.12";
  }
}

type ControllerTabKey = QcDomainKey | "GOVERNANCE_AND_RESET";

export const ManagerQcControllerScreen: React.FC = () => {
  const navigate = useNavigate();
  const { activePersona, setActivePersonaById, resetDemoScenarioData } =
    useManagerApproval();
  const {
    manifests,
    lastVerificationResults,
    runScenarioVerification,
    runDomainVerificationBatch,
    resetScenarioState,
    resetDomainState,
    resetAllNewMultiDomainState,
    setActiveQcScenarioId,
    getEntityBeforeAfterDiff,
    bumpRevision,
    showMultiDomainToast,
  } = useMultiDomainApproval();

  const [activeTab, setActiveTab] = useState<ControllerTabKey>("SHIFT_SWAP");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedScenarioId, setExpandedScenarioId] = useState<string | null>(
    null
  );
  const [batchSummary, setBatchSummary] = useState<string | null>(null);
  const [qcTargetEntityId, setQcTargetEntityId] = useState("SW-REQ-013");
  const [uxReport, setUxReport] = useState<SupplementalUxBatchReport | null>(
    null
  );

  const tabs: Array<{ key: ControllerTabKey; label: string; count?: number }> =
    useMemo(() => {
      const countOf = (d: QcDomainKey) =>
        manifests.filter((m) => m.domain === d).length;
      return [
        {
          key: "SHIFT_SWAP",
          label: "Đổi ca (SW)",
          count: countOf("SHIFT_SWAP"),
        },
        {
          key: "SHIFT_REGISTRATION_CANCELLATION",
          label: "Hủy đăng ký ca (SRC)",
          count: countOf("SHIFT_REGISTRATION_CANCELLATION"),
        },
        {
          key: "LEAVE_REQUEST",
          label: "Đơn nghỉ phép (LV)",
          count: countOf("LEAVE_REQUEST"),
        },
        {
          key: "LEAVE_CANCEL_REQUEST",
          label: "Đơn hủy phép (LVC)",
          count: countOf("LEAVE_CANCEL_REQUEST"),
        },
        {
          key: "CROSS_DOMAIN",
          label: "Liên luồng (XDOM)",
          count: countOf("CROSS_DOMAIN"),
        },
        {
          key: "ATTENDANCE",
          label: "Chấm công (SC)",
          count: countOf("ATTENDANCE"),
        },
        {
          key: "GOVERNANCE_AND_RESET",
          label: "Quản trị kiểm thử & FRS",
        },
      ];
    }, [manifests]);

  const filteredManifests = useMemo(() => {
    if (activeTab === "GOVERNANCE_AND_RESET") return [];
    const q = searchQuery.trim().toLowerCase();
    return manifests.filter((m) => {
      if (m.domain !== activeTab) return false;
      if (!q) return true;
      return [
        m.scenarioId,
        m.titleVi,
        m.businessObjectiveVi,
        m.primaryEntityId,
        m.frsAuthorities.join(" "),
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [activeTab, manifests, searchQuery]);

  const handleOpenScenario = (
    scenarioId: string,
    requiredPersonaId: string,
    targetRoute: string
  ) => {
    if (activePersona.id !== requiredPersonaId) {
      setActivePersonaById(requiredPersonaId);
    }
    setActiveQcScenarioId(scenarioId);
    navigate(targetRoute);
  };

  const handleRunBatch = (domain: QcDomainKey | "ALL") => {
    const res = runDomainVerificationBatch(domain);
    const msg = `Đã thực thi ${res.total} kịch bản: ${res.passed}/${res.total} ĐẠT (${res.failed} lỗi).`;
    setBatchSummary(msg);
    showMultiDomainToast(msg, res.failed === 0 ? "SUCCESS" : "ERROR");
  };

  const handleRunSupplementalUxPack = () => {
    const rep = runSupplementalR121InAppVerification();
    setUxReport(rep);
    const msg = `Gói hồi quy bổ sung R1.2.1: ${rep.passedCount}/${rep.totalChecks} kiểm tra ĐẠT (Danh mục chuẩn giữ nguyên ${rep.canonicalManifestCount} kịch bản).`;
    showMultiDomainToast(msg, rep.failedCount === 0 ? "SUCCESS" : "ERROR");
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <MultiDomainTopHeader
        title="Bộ điều khiển Kiểm thử Đa miền (QC)"
        subtitle={`${APP_BUILD_NOTE} · ${APP_BUILD_ID} · 104 kịch bản chuẩn`}
        backRoute="/manager"
      />
      <MultiDomainToastBanner />

      <div className="max-w-6xl mx-auto p-4 space-y-4">
        {/* Suite Overview & Batch Verification Bar */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Danh mục kịch bản chuẩn R1.2 (104 kịch bản · BA Review:
                NOT_GRANTED)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tách biệt rõ Trạng thái nghiệp vụ của đơn, Trạng thái thực thi
                QC và Trạng thái nghiệm thu BA độc lập.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {activeTab !== "GOVERNANCE_AND_RESET" ? (
                <button
                  type="button"
                  onClick={() => handleRunBatch(activeTab)}
                  className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  Chạy miền hiện tại
                </button>
              ) : null}
              <button
                type="button"
                onClick={handleRunSupplementalUxPack}
                className="min-h-[40px] px-3.5 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                Hồi quy UI/UX R1.2.1
              </button>
              <button
                type="button"
                onClick={() => handleRunBatch("ALL")}
                className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                Chạy hồi quy 104 kịch bản
              </button>
            </div>
          </div>

          {batchSummary ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900">
              {batchSummary}
            </div>
          ) : null}

          {uxReport ? (
            <div className="rounded-xl border border-teal-200 bg-teal-50/80 p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-teal-950">
                  Báo cáo Hồi quy UI/UX & Bộ lọc R1.2.1 (Gói bổ sung — không làm
                  tăng 104 kịch bản chuẩn)
                </span>
                <span className="font-bold text-teal-800 tabular-nums">
                  {uxReport.passedCount}/{uxReport.totalChecks} ĐẠT
                </span>
              </div>
              <p className="text-[11px] text-teal-900 tabular-nums">
                Kiểm tra UI/Bộ lọc trong ứng dụng: {uxReport.uxChecksCount} ·
                Chốt chặn hồi quy nghiệp vụ âm tính (NEG-A..M):{" "}
                {uxReport.negativeRegressionCount} · Danh mục chuẩn:{" "}
                {uxReport.canonicalManifestCount} kịch bản.
              </p>
            </div>
          ) : null}

          {/* Category Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {tabs.map((t) => {
              const active = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setActiveTab(t.key)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 tabular-nums transition-colors ${
                    active
                      ? "bg-teal-700 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {t.label}
                  {t.count !== undefined ? ` (${t.count})` : ""}
                </button>
              );
            })}
          </div>
        </section>

        {activeTab === "GOVERNANCE_AND_RESET" ? (
          <div className="space-y-4">
            {/* Domain & Global Reset Isolation */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900">
                1. Khôi phục dữ liệu kiểm thử theo miền (Cô lập với SC-01..SC-30)
              </h3>
              <p className="text-slate-600">
                Khôi phục từng miền mới không bao giờ xóa hoặc đặt lại trạng
                thái Ticket chấm công SC-01..SC-30.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => resetDomainState("SHIFT_SWAP")}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-slate-800"
                >
                  Đặt lại miền Đổi ca (SW)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    resetDomainState("SHIFT_REGISTRATION_CANCELLATION")
                  }
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-slate-800"
                >
                  Đặt lại miền Hủy ĐK ca (SRC)
                </button>
                <button
                  type="button"
                  onClick={() => resetDomainState("LEAVE_REQUEST")}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-slate-800"
                >
                  Đặt lại miền Đơn nghỉ phép (LV)
                </button>
                <button
                  type="button"
                  onClick={() => resetDomainState("LEAVE_CANCEL_REQUEST")}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-slate-800"
                >
                  Đặt lại miền Hủy nghỉ phép (LVC)
                </button>
                <button
                  type="button"
                  onClick={() => resetDomainState("CROSS_DOMAIN")}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-slate-800"
                >
                  Đặt lại miền Liên luồng (XDOM)
                </button>
                <button
                  type="button"
                  onClick={resetAllNewMultiDomainState}
                  className="min-h-[40px] px-3 rounded-xl bg-slate-900 text-white font-semibold"
                >
                  Đặt lại toàn bộ 4 miền R1.2 (giữ SC-01..30)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetAllNewMultiDomainState();
                    resetDemoScenarioData();
                  }}
                  className="min-h-[40px] px-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 font-semibold"
                >
                  Đặt lại toàn bộ 104 kịch bản (kể cả Chấm công)
                </button>
              </div>
            </section>

            {/* Isolated QC Conflict & External Event Injectors */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-slate-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  2. Mô phỏng sự kiện ngoại vi & xung đột đồng thời (Chỉ dành cho
                  QC)
                </h3>
              </div>
              <p className="text-slate-600">
                Các nút mô phỏng này được cô lập hoàn toàn trong Bộ điều khiển
                QC, tuyệt đối không xuất hiện trên màn hình tác nghiệp của Quản
                lý.
              </p>
              <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                <input
                  type="text"
                  value={qcTargetEntityId}
                  onChange={(e) => setQcTargetEntityId(e.target.value)}
                  placeholder="Nhập Request ID (VD: SW-REQ-013, SRC-REQ-012, LV-REQ-021)"
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 flex-1 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    const ok =
                      multiDomainApprovalStore.qcBumpEntityVersionForStaleConflict(
                        qcTargetEntityId.trim()
                      );
                    bumpRevision();
                    showMultiDomainToast(
                      ok
                        ? `Đã tăng version của ${qcTargetEntityId} để kiểm thử 409 Stale Conflict.`
                        : `Không tìm thấy thực thể ${qcTargetEntityId}.`,
                      ok ? "INFO" : "ERROR"
                    );
                  }}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 font-semibold"
                >
                  Tăng version (409 Stale)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    multiDomainApprovalStore.qcArmNextCommitFailure(
                      409,
                      "SIMULATED_CONCURRENT_COMMIT_409",
                      "Mô phỏng QC: Yêu cầu vừa được một Quản lý khác xử lý đồng thời (409 Conflict)."
                    );
                    showMultiDomainToast(
                      "Đã cài bẫy lỗi 409 Conflict cho lần bấm Xác nhận kế tiếp.",
                      "INFO"
                    );
                  }}
                  className="min-h-[42px] px-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 font-semibold"
                >
                  Giả lập lỗi 409 lần commit kế tiếp
                </button>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const res =
                      shiftRegistrationCancellationAdapter.employeeWithdrawPendingSrc(
                        "SRC-REQ-012"
                      );
                    bumpRevision();
                    showMultiDomainToast(
                      res.ok === false
                        ? res.message
                        : "Đã mô phỏng Nhân viên thu hồi SRC-REQ-012 (SRC-12).",
                      res.ok ? "INFO" : "ERROR"
                    );
                  }}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 font-medium"
                >
                  SRC-12: Giả lập NV thu hồi SRC-REQ-012
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const count =
                      shiftRegistrationCancellationAdapter.systemPublishShiftAndAutoCloseSrc(
                        "SH-SRC-13"
                      );
                    bumpRevision();
                    showMultiDomainToast(
                      `Đã mô phỏng Phát hành ca SH-SRC-13 (tự động đóng ${count} yêu cầu SRC — SRC-13).`,
                      "INFO"
                    );
                  }}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 font-medium"
                >
                  SRC-13: Giả lập Phát hành ca SH-SRC-13
                </button>
              </div>
            </section>

            {/* Legacy vs Current FRS Discrepancy Register */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900">
                3. Bảng đối chiếu Khác biệt Web Admin cũ vs Chuẩn FRS / R2.0
                (LEGACY-01..06)
              </h3>
              <div className="divide-y divide-slate-100">
                {LEGACY_VS_CURRENT_DISCREPANCY_REGISTER.map((item) => (
                  <div key={item.discrepancyId} className="py-2.5 space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {item.discrepancyId} · Tham chiếu {item.legacyScreenshotRef}
                      </span>
                      <span className="text-[11px] font-semibold text-teal-700">
                        {item.r12ResolutionStatus}
                      </span>
                    </div>
                    <p className="text-slate-500">
                      Quan sát Web cũ: {item.legacyObservationVi}
                    </p>
                    <p className="text-slate-800">
                      Ứng xử Mobile R1.2 ({item.currentNormativeAuthority}):{" "}
                      {item.mobileBehaviorSummaryVi}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Open Authority & Contract Pending Register */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900">
                4. Danh mục Ranh giới Thẩm quyền mở & Chờ hợp đồng
                (FRS_SOURCE_UNAVAILABLE / OPEN-BA / CONTRACT_PENDING)
              </h3>
              <div className="divide-y divide-slate-100">
                {OPEN_AUTHORITY_ISSUES_REGISTER.map((op) => (
                  <div key={op.issueId} className="py-2.5 space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {op.issueId} — {op.titleVi}
                      </span>
                      <span className="text-[11px] font-mono text-amber-800 shrink-0">
                        {op.category}
                      </span>
                    </div>
                    <p className="text-slate-600">{op.detailVi}</p>
                    <p className="text-slate-800 font-medium">
                       Xử lý an toàn trên R1.2: {op.safeFallbackInR12Vi}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Search within Domain */}
            <div className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center justify-between">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm mã kịch bản (VD: SW-09, SRC-09, LV-11, LVC-12, XDOM-04)..."
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              {activeTab !== "ATTENDANCE" ? (
                <button
                  type="button"
                  onClick={() => resetDomainState(activeTab)}
                  className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Đặt lại toàn miền này
                </button>
              ) : null}
            </div>

            {/* Scenario Cards */}
            <div className="space-y-3">
              {filteredManifests.map((m) => {
                const runRes = lastVerificationResults[m.scenarioId];
                const isExpanded = expandedScenarioId === m.scenarioId;
                const liveDiff = isExpanded
                  ? getEntityBeforeAfterDiff(m.primaryEntityId)
                  : [];

                return (
                  <div
                    key={m.scenarioId}
                    className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
                  >
                    {/* Top Metadata Line (Zero-pill clean typography) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5 text-slate-500">
                        <span className="font-bold text-slate-900">
                          {m.scenarioId}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Trạng thái đơn:{" "}
                          <strong className="text-slate-800">
                            {m.businessRequestStatusLabelVi}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-teal-700 font-medium">
                          {formatQcExecStatusVi(m.qcExecutionStatus)}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500 font-medium">
                        {formatBaReviewStatusVi(m.humanBaReviewStatus)}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {m.titleVi}
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                        {m.businessObjectiveVi}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-1">
                        Thẩm quyền: {m.frsAuthorities.join(" · ")} · Persona
                        khuyến nghị: {m.requiredPersonaLabelVi}
                      </p>
                    </div>

                    {m.pendingContractNoteVi ? (
                      <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                        {m.pendingContractNoteVi}
                      </p>
                    ) : null}

                    {runRes ? (
                      <div
                        className={`rounded-xl border px-3 py-2 flex items-start gap-2 text-xs ${
                          runRes.passed
                            ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                            : "border-rose-200 bg-rose-50 text-rose-900"
                        }`}
                      >
                        {runRes.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold">{runRes.summaryVi}</p>
                          <p className="text-[11px] opacity-80 tabular-nums">
                            Lớp bằng chứng: {runRes.executionClass} ·{" "}
                            {runRes.assertionsChecked} chốt kiểm tra · Lúc{" "}
                            {runRes.executedAtDisplay}
                          </p>
                        </div>
                      </div>
                    ) : null}

                    {/* 4 Action Buttons required by §47 */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenScenario(
                            m.scenarioId,
                            m.requiredPersonaId,
                            m.targetRoute
                          )
                        }
                        className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <span>Mở kịch bản</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => resetScenarioState(m.scenarioId)}
                        className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Đặt lại kịch bản</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedScenarioId(isExpanded ? null : m.scenarioId)
                        }
                        className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap"
                      >
                        {isExpanded
                          ? "Ẩn kết quả kỳ vọng"
                          : "Xem kết quả kỳ vọng"}
                      </button>

                      <button
                        type="button"
                        onClick={() => runScenarioVerification(m.scenarioId)}
                        className="min-h-[40px] px-3 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Chạy kiểm thử</span>
                      </button>
                    </div>

                    {isExpanded ? (
                      <div className="border-t border-slate-100 pt-3 space-y-3 text-xs">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div className="bg-slate-50 rounded-xl p-3 space-y-1">
                            <span className="font-bold text-slate-800 block">
                              Điều kiện tiên quyết
                            </span>
                            {m.preconditionsVi.map((p, i) => (
                              <p key={i} className="text-slate-600">
                                • {p}
                              </p>
                            ))}
                          </div>
                          <div className="bg-slate-50 rounded-xl p-3 space-y-1">
                            <span className="font-bold text-slate-800 block">
                              Kết quả kỳ vọng
                            </span>
                            {m.expectedOutcomeVi.map((o, i) => (
                              <p key={i} className="text-slate-600">
                                • {o}
                              </p>
                            ))}
                          </div>
                          <div className="bg-slate-50 rounded-xl p-3 space-y-1">
                            <span className="font-bold text-slate-800 block">
                              Chốt chặn bảo vệ
                            </span>
                            {m.expectedGuardsVi.map((g, i) => (
                              <p key={i} className="text-slate-600">
                                • {g}
                              </p>
                            ))}
                          </div>
                        </div>

                        {liveDiff.length > 0 ? (
                          <div className="space-y-1.5">
                            <span className="font-bold text-slate-800 block">
                              Đối chiếu dữ liệu trước / sau xử lý trên Store hiện
                              tại ({m.primaryEntityId})
                            </span>
                            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                              {liveDiff.map((row, idx) => (
                                <div
                                  key={idx}
                                  className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]"
                                >
                                  <span className="font-semibold text-slate-700">
                                    {row.entityCategoryVi} · {row.fieldLabelVi}
                                  </span>
                                  <span className="text-slate-600">
                                    Trước: <strong>{row.beforeValueVi}</strong>{" "}
                                    → Sau: <strong>{row.afterValueVi}</strong>
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
