import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Play, RotateCcw } from "lucide-react";
import { APP_BUILD_ID, APP_BUILD_NOTE } from "@/buildInfo";
import { useMultiDomainApproval } from "@/context/MultiDomainApprovalContext";
import {
  LEGACY_VS_CURRENT_DISCREPANCY_REGISTER,
  OPEN_AUTHORITY_ISSUES_REGISTER,
} from "@/data/managerMultiDomainDemoData";
import { DEDICATED_QC_CONTROLLER_ROUTES } from "@/services/multiDomainQcControllerService";
import {
  runSupplementalR121InAppVerification,
  type SupplementalUxBatchReport,
} from "@/services/uxRegressionVerificationService";
import {
  runR122EngineAndAdapterChecks,
  type R122EngineCheckResult,
} from "@/services/uxPolishR122VerificationService";

const FAP_PACK_SUMMARIES = [
  {
    packId: "FAP-00",
    titleVi: "Quản trị chung, Cây phạm vi dữ liệu hiệu lực & Cô lập lỗi thông báo",
    clausesVi: "Phân quyền RBAC 6 cấp tổ chức, Preview→Commit idempotency, kiểm soát phiên bản (409), cô lập lỗi gửi thông báo sau commit",
  },
  {
    packId: "FAP-01",
    titleVi: "Duyệt Đổi ca (Shift Swap — FR-SW-01..06)",
    clausesVi: "Chuyển ca 1 chiều, kiểm tra trạng thái hợp đồng/nghỉ việc, kỹ năng bàn giao, ngưỡng thời gian, bypass quỹ công có cảnh báo, chốt chặn contract hai chiều",
  },
  {
    packId: "FAP-02",
    titleVi: "Duyệt Hủy đăng ký ca (SRC — FR-SRC-01..06, AC-SRC-08..17)",
    clausesVi: "Duyệt SRC chuyển ShiftRegistration PENDING → REJECTED (không dùng trạng thái giả CANCELLED_BY_SRC), hoàn slot chính thức (+1) vs thử việc (+0), nhân viên tự rút đơn (VAL-SRC-WD-01..05), tự động đóng khi công bố/duyệt/từ chối lịch ca, DEMO_ADAPTER_CONTRACT cho rollback & thông báo",
  },
  {
    packId: "FAP-03",
    titleVi: "Duyệt Đơn nghỉ phép (Leave — FR-LV-01..10, AC-R2-01..14)",
    clausesVi: "Quy đổi theo cấu hình ca R2 với chốt chặn tỷ lệ trước làm tròn [0..1] (LV-28-A..F), trần phép năm 1.0 ngày/ngày, thống kê nghỉ không lương độc lập (không tự động chuyển phép năm sang nghỉ không lương), bất biến snapshot chính sách, gỡ lịch & đóng đổi ca treo",
  },
  {
    packId: "FAP-04",
    titleVi: "Duyệt Đơn hủy nghỉ phép (Leave Cancel — FR-LV-11, AC-R2-14)",
    clausesVi: "Tính lại trần ngày trước/sau hủy (1000/0 → 0/1000), kích hoạt giữ chỗ đơn chờ duyệt cùng ngày, chặn hủy ngày quá khứ khi khóa kỳ công hoặc thiếu thẩm quyền HR/Admin (OPEN-BA-06), không tự động xếp lại ca",
  },
];

export const QcGovernanceScreen: React.FC = () => {
  const navigate = useNavigate();
  const {
    manifests,
    getDomainRollupMetrics,
    runDomainVerificationBatch,
    resetAllNewMultiDomainState,
    armEntityCommitConflict,
    getArmedCommitConflicts,
    clearArmedCommitConflicts,
    multiDomainToast,
    clearMultiDomainToast,
  } = useMultiDomainApproval();

  const [r121Report, setR121Report] =
    useState<SupplementalUxBatchReport | null>(null);
  const [r122Results, setR122Results] = useState<R122EngineCheckResult[] | null>(
    null
  );
  const [confirmGlobalResetOpen, setConfirmGlobalResetOpen] = useState(false);

  const nonAttendanceEntities = useMemo(() => {
    const ids = new Set<string>();
    for (const m of manifests) {
      if (m.domain !== "ATTENDANCE") {
        ids.add(m.primaryEntityId);
      }
    }
    return Array.from(ids);
  }, [manifests]);

  const [selectedEntityId, setSelectedEntityId] = useState<string>(
    () => nonAttendanceEntities[0] ?? "SW-REQ-001"
  );

  const suiteMetrics = getDomainRollupMetrics("ALL");
  const armedConflicts = getArmedCommitConflicts();

  const handleRunUnifiedUxChecks = () => {
    const rep121 = runSupplementalR121InAppVerification();
    const res122 = runR122EngineAndAdapterChecks();
    setR121Report(rep121);
    setR122Results(res122);
  };

  const r122PassedCount = r122Results
    ? r122Results.filter((c) => c.passed).length
    : 0;

  return (
    <div
      data-testid="qc-governance-screen"
      className="flex-1 flex flex-col bg-slate-50 min-h-full"
    >
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-2">
        <button
          type="button"
          data-testid="qc-governance-back-hub"
          onClick={() => navigate(DEDICATED_QC_CONTROLLER_ROUTES.HUB)}
          className="min-h-[44px] pr-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Danh mục QC</span>
        </button>

        <h1 className="text-sm font-bold text-slate-900 truncate">
          Quản trị FRS & Hồi quy UX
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
        {/* 1. FRS Authority Bridge & Governance Truthfulness Card */}
        <section
          data-testid="qc-gov-frs-authority-card"
          className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
        >
          <div className="space-y-1">
            <p className="text-[11px] font-medium text-[#446E8A]">
              {APP_BUILD_NOTE} · Plain-Text FRS Authority Bridge
            </p>
            <h2 className="text-base font-bold text-slate-900 leading-snug">
              Tuyên bố trung thực về nguồn thẩm quyền FRS v1.4.4.2
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tệp nhị phân <span className="font-mono">.docx</span> gốc chưa được gắn trực tiếp vào workspace. Hệ thống sử dụng bộ trích xuất chuẩn hóa Plain-Text Authority Packs (FAP-00..FAP-04) do Human BA cung cấp.
            </p>
          </div>

          <div className="bg-slate-50 rounded-xl p-3 space-y-1 text-[11px] font-mono text-slate-700">
            <p>FRS_ORIGINAL_BINARY_ACCESS = UNAVAILABLE</p>
            <p>FRS_INPUT_METHOD = PLAIN_TEXT_INJECTION</p>
            <p>FRS_DERIVED_AUTHORITY_ACCESS = AVAILABLE_PARTIAL</p>
            <p>FULL_FRS_DOCUMENT_VERIFICATION = NOT_PERFORMED</p>
            <p>FRS_COVERAGE_COMPLETENESS = NOT_YET_ESTABLISHED</p>
            <p>BROWSER_E2E = NOT_RUN</p>
            <p>INDEPENDENT_BA_ACCEPTANCE = NOT_GRANTED</p>
            <p>PRODUCTION_READINESS = NOT_GRANTED</p>
          </div>

          <div className="divide-y divide-slate-100">
            {FAP_PACK_SUMMARIES.map((pack) => (
              <div key={pack.packId} className="py-2 space-y-0.5">
                <p className="text-xs font-semibold text-slate-900">
                  <span className="font-mono text-[#446E8A]">{pack.packId}</span>{" "}
                  — {pack.titleVi}
                </p>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  {pack.clausesVi}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 2. QC-07 Unified UX Regression Runner (R1.2.1 + R1.2.2 In-App vs CLI Mounted) */}
        <section
          data-testid="qc-gov-unified-ux-card"
          className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
        >
          <div className="space-y-1">
            <p className="text-[11px] font-medium text-[#446E8A]">
              QC-07 · Kiểm chứng Hồi quy UX & Quy tắc Nghiệp vụ Âm tính Hợp nhất
            </p>
            <h2 className="text-sm font-bold text-slate-900 leading-snug">
              Thực thi đồng thời bộ kiểm tra trong ứng dụng R1.2.1 + R1.2.2
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Chạy trên bản sao dữ liệu cô lập (không làm biến đổi dữ liệu vận hành). Phân tách trung thực giữa kiểm tra Engine/Adapter trong ứng dụng và kiểm tra DOM gắn kết trên CLI.
            </p>
          </div>

          <button
            type="button"
            data-testid="qc-gov-run-unified-ux"
            onClick={handleRunUnifiedUxChecks}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Play className="w-3.5 h-3.5 shrink-0" />
            <span>Chạy bộ kiểm chứng UX hợp nhất (R1.2.1 + R1.2.2)</span>
          </button>

          {r121Report && r122Results && (
            <div
              data-testid="qc-gov-unified-ux-results"
              className="bg-slate-50 rounded-xl p-3 space-y-2 text-xs"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-slate-600">
                  1. Bộ kiểm tra R1.2.1 (Bộ lọc & 13 hồi quy âm tính):
                </span>
                <strong
                  className={
                    r121Report.failedCount === 0
                      ? "text-emerald-700"
                      : "text-rose-700"
                  }
                >
                  {r121Report.passedCount}/{r121Report.totalChecks} ĐẠT
                </strong>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-slate-600">
                  2. Bộ kiểm tra R1.2.2 (Cây phạm vi hiệu lực & định dạng ca):
                </span>
                <strong
                  className={
                    r122PassedCount === r122Results.length
                      ? "text-emerald-700"
                      : "text-rose-700"
                  }
                >
                  {r122PassedCount}/{r122Results.length} ĐẠT
                </strong>
              </div>
              <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-200/70 leading-relaxed">
                Lớp bằng chứng trong ứng dụng: <span className="font-mono">PURE_ENGINE_UNIT</span> +{" "}
                <span className="font-mono">ADAPTER_INTEGRATION</span>. Các bài kiểm tra tương tác DOM gắn kết (<span className="font-mono">MOUNTED_COMPONENT</span>: UXP-01..UXP-30 & QCC-01..QCC-30) chạy qua tập lệnh CLI JSDOM. Kiểm thử trình duyệt thật: <span className="font-mono">BROWSER_E2E = NOT_RUN</span>.
              </p>
            </div>
          )}
        </section>

        {/* 3. Suite-wide Verification, Entity-Scoped Conflict Injector & Global Multi-Domain Reset */}
        <section
          data-testid="qc-gov-global-tools-card"
          className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
        >
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-slate-900">
              Công cụ Kiểm chứng Toàn diện & Mô phỏng Xung đột Cô lập
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Thực thi lô kiểm chứng cô lập cho toàn bộ {suiteMetrics.totalScenarios} kịch bản trên tất cả các miền (bao gồm 30 kịch bản Chấm công và các miền mới), tiêm lỗi 409 theo đúng mã thực thể hoặc khôi phục dữ liệu vận hành.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="qc-gov-run-all-domains"
              onClick={() => runDomainVerificationBatch("ALL")}
              className="flex-1 min-w-[175px] min-h-[44px] px-3.5 py-2 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Play className="w-3.5 h-3.5 shrink-0" />
              <span>Chạy toàn bộ ({suiteMetrics.totalScenarios} kịch bản)</span>
            </button>

            <button
              type="button"
              data-testid="qc-gov-reset-all-new"
              onClick={() => setConfirmGlobalResetOpen(true)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Khôi phục 4 miền mới</span>
            </button>
          </div>

          <div className="bg-slate-50 rounded-xl p-3 space-y-2 text-xs">
            <p className="font-semibold text-slate-900">
              Tiêm lỗi xung đột đồng thời (409) theo đúng thực thể mục tiêu (QC-09)
            </p>
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Chọn thực thể đa miền"
                data-testid="qc-gov-conflict-entity-select"
                value={selectedEntityId}
                onChange={(e) => setSelectedEntityId(e.target.value)}
                className="flex-1 min-w-[140px] min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs"
              >
                {nonAttendanceEntities.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
              <button
                type="button"
                data-testid="qc-gov-arm-conflict-btn"
                onClick={() => armEntityCommitConflict(selectedEntityId)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#F0F6FA] hover:bg-[#558BAD] text-[#446E8A] hover:text-white text-xs font-semibold transition-colors"
              >
                Gài lỗi 409
              </button>
              {armedConflicts.length > 0 && (
                <button
                  type="button"
                  data-testid="qc-gov-clear-conflicts-btn"
                  onClick={clearArmedCommitConflicts}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-200 text-slate-800 text-xs font-semibold"
                >
                  Xóa ({armedConflicts.length})
                </button>
              )}
            </div>
            {armedConflicts.length > 0 && (
              <p className="text-[11px] text-amber-800 font-mono">
                Đang gài lỗi:{" "}
                {armedConflicts.map((c) => `${c.entityId}:${c.error.code}`).join(", ")}
              </p>
            )}
          </div>
        </section>

        {/* 4. Open Authority & Contract Pending Register */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
          <h2 className="text-sm font-bold text-slate-900">
            Sổ đăng ký Hạng mục chờ Contract / Thẩm quyền ({OPEN_AUTHORITY_ISSUES_REGISTER.length})
          </h2>
          <div className="divide-y divide-slate-100">
            {OPEN_AUTHORITY_ISSUES_REGISTER.map((item) => (
              <div key={item.issueId} className="py-2.5 space-y-1 text-xs">
                <p className="font-semibold text-slate-900">
                  <span className="font-mono text-[#446E8A]">{item.issueId}</span>{" "}
                  · {item.category} — {item.titleVi}
                </p>
                <p className="text-slate-600 leading-relaxed">{item.detailVi}</p>
                <p className="text-[11px] text-slate-500">
                  <strong>Cơ chế an toàn hiện hành:</strong> {item.safeFallbackInR12Vi}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 5. Legacy vs Current Normative Discrepancy Register */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
          <h2 className="text-sm font-bold text-slate-900">
            Đối chiếu khác biệt Bản cũ vs Chuẩn FRS R2 ({LEGACY_VS_CURRENT_DISCREPANCY_REGISTER.length})
          </h2>
          <div className="divide-y divide-slate-100">
            {LEGACY_VS_CURRENT_DISCREPANCY_REGISTER.map((disc) => (
              <div key={disc.discrepancyId} className="py-2.5 space-y-1 text-xs">
                <p className="font-semibold text-slate-900">
                  <span className="font-mono text-[#446E8A]">
                    {disc.discrepancyId}
                  </span>{" "}
                  · {disc.r12ResolutionStatus}
                </p>
                <p className="text-slate-600">
                  <strong>Quan sát cũ:</strong> {disc.legacyObservationVi}
                </p>
                <p className="text-slate-700">
                  <strong>Hành vi chuẩn hiện tại:</strong>{" "}
                  {disc.mobileBehaviorSummaryVi}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      {confirmGlobalResetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[110] bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xl">
            <h3 className="text-sm font-bold text-slate-900">
              Khôi phục toàn bộ dữ liệu vận hành 4 miền mới & Liên miền?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Toàn bộ dữ liệu Đổi ca, Hủy đăng ký ca, Đơn nghỉ phép, Đơn hủy nghỉ phép và Liên miền sẽ quay về trạng thái gốc. Dữ liệu Ticket chấm công (SC-01..SC-30) và toàn bộ ghi chú nghiệm thu của Human BA được bảo toàn nguyên vẹn.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmGlobalResetOpen(false)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold"
              >
                Hủy
              </button>
              <button
                type="button"
                data-testid="qc-gov-confirm-reset-all"
                onClick={() => {
                  resetAllNewMultiDomainState();
                  setConfirmGlobalResetOpen(false);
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
