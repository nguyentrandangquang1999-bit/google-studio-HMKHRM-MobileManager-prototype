import React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ChevronRight, History } from "lucide-react";
import { APP_BUILD_ID, APP_BUILD_NOTE } from "@/buildInfo";
import { useMultiDomainApproval } from "@/context/MultiDomainApprovalContext";
import { DEDICATED_QC_CONTROLLER_ROUTES } from "@/services/multiDomainQcControllerService";
import type { QcDomainKey } from "@/types/managerMultiDomainApproval";

interface HubDomainCardDescriptor {
  domain: QcDomainKey;
  titleVi: string;
  subtitleVi: string;
  route: string;
  isPriorBaseline?: boolean;
}

const HUB_DOMAIN_CARDS: HubDomainCardDescriptor[] = [
  {
    domain: "SHIFT_SWAP",
    titleVi: "QC Duyệt Đổi ca",
    subtitleVi:
      "Kiểm thử điều kiện người nhận ca, kỹ năng bàn giao, ngưỡng thời gian, vượt quỹ công có cảnh báo và chốt chặn contract hai chiều",
    route: DEDICATED_QC_CONTROLLER_ROUTES.SHIFT_SWAP,
  },
  {
    domain: "SHIFT_REGISTRATION_CANCELLATION",
    titleVi: "QC Duyệt Hủy đăng ký ca",
    subtitleVi:
      "Kiểm thử hoàn slot định mức chính thức/thử việc, nhân viên tự rút đơn, tự động đóng khi ca công bố/duyệt/từ chối và cô lập lỗi thông báo",
    route: DEDICATED_QC_CONTROLLER_ROUTES.SHIFT_REGISTRATION_CANCELLATION,
  },
  {
    domain: "LEAVE_REQUEST",
    titleVi: "QC Duyệt Đơn nghỉ phép",
    subtitleVi:
      "Kiểm thử quy đổi theo ca R2 với chốt chặn trước làm tròn [0..1], trần phép năm 1.0 ngày/ngày, thống kê nghỉ không lương độc lập, snapshot chính sách và gỡ lịch ca",
    route: DEDICATED_QC_CONTROLLER_ROUTES.LEAVE_REQUEST,
  },
  {
    domain: "LEAVE_CANCEL_REQUEST",
    titleVi: "QC Duyệt Đơn hủy nghỉ phép",
    subtitleVi:
      "Kiểm thử tính lại trần phép năm trong ngày, kích hoạt giữ chỗ đơn chờ duyệt cùng ngày, chặn kỳ công khóa và không tự xếp lại ca",
    route: DEDICATED_QC_CONTROLLER_ROUTES.LEAVE_CANCEL_REQUEST,
  },
  {
    domain: "CROSS_DOMAIN",
    titleVi: "QC Nghiệp vụ Liên miền",
    subtitleVi:
      "Kiểm thử tương tác liên miền Nghỉ phép ↔ Đổi ca, Hủy đăng ký ca ↔ Công bố lịch, Thiếu cả vào/ra và cây phân quyền phạm vi hiệu lực",
    route: DEDICATED_QC_CONTROLLER_ROUTES.CROSS_DOMAIN,
  },
  {
    domain: "ATTENDANCE",
    titleVi: "QC Ticket chấm công (Baseline đã nghiệm thu)",
    subtitleVi:
      "Tách bạch kết quả nghiệm thu Baseline trước (R1.1.1.12) với kiểm chứng hồi quy cô lập trên bản dựng hiện tại cho toàn bộ SC-01..SC-30",
    route: DEDICATED_QC_CONTROLLER_ROUTES.ATTENDANCE,
    isPriorBaseline: true,
  },
];

export const QcHubScreen: React.FC = () => {
  const navigate = useNavigate();
  const {
    getDomainRollupMetrics,
    lastReviewedSession,
    multiDomainToast,
    clearMultiDomainToast,
  } = useMultiDomainApproval();

  const suiteMetrics = getDomainRollupMetrics("ALL");

  return (
    <div
      data-testid="qc-hub-screen"
      className="flex-1 flex flex-col bg-slate-50 min-h-full"
    >
      {/* Clean Sticky Mobile Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-3">
        <button
          type="button"
          data-testid="qc-hub-back-manager"
          onClick={() => navigate("/manager")}
          className="min-h-[44px] pr-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>App Quản lý</span>
        </button>

        <h1 className="text-sm font-bold text-slate-900 truncate">
          Trung tâm Kiểm thử Nghiệp vụ
        </h1>

        <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap shrink-0">
          R1.2.3.1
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
        {/* Suite Overview Rollup Card — Single-level elevation */}
        <section
          data-testid="qc-hub-suite-summary"
          className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5"
        >
          <div className="space-y-1">
            <p className="text-[11px] text-[#446E8A] font-medium">
              {APP_BUILD_NOTE} · Bản dựng {APP_BUILD_ID}
            </p>
            <h2 className="text-base font-bold text-slate-900 leading-snug">
              Tổng quan độ phủ kịch bản & tiến độ nghiệm thu BA
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Mỗi miền nghiệp vụ có bộ điều khiển độc lập riêng, dùng chung một nhân kiểm chứng và lưu trữ bền vững ghi chú nghiệm thu của Human BA.
            </p>
          </div>

          <div className="bg-slate-50 rounded-xl p-3 space-y-1.5 text-xs tabular-nums">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-slate-500">Tổng số kịch bản chuẩn toàn bộ:</span>
              <strong
                data-testid="qc-hub-total-scenarios"
                className="text-slate-900 font-mono text-sm"
              >
                {suiteMetrics.totalScenarios} kịch bản
              </strong>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-slate-500">Phân bổ nguồn kịch bản:</span>
              <span className="text-slate-800 font-medium text-right">
                {suiteMetrics.baselineScenarios} baseline R1.2 ·{" "}
                {suiteMetrics.newFrsScenarios} bổ sung từ FRS v1.4.4.2
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-slate-500">Tiến độ Human BA nghiệm thu:</span>
              <span className="text-slate-800 font-medium text-right">
                {suiteMetrics.baAcceptedPriorBaseline +
                  suiteMetrics.baAcceptedByHumanBa}
                /{suiteMetrics.totalScenarios} đã nghiệm thu ·{" "}
                {suiteMetrics.baInReview} đang review ·{" "}
                {suiteMetrics.baNeedsRemediation} cần sửa
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-slate-500">Kết quả tự động (hiệu lực):</span>
              <span className="text-slate-800 font-medium text-right">
                {suiteMetrics.currentVerifiedPassTotal}/
                {suiteMetrics.totalScenarios} đạt ({suiteMetrics.autoFullPathPass} luồng đủ ·{" "}
                {suiteMetrics.autoExpectedGuardPass} chốt chặn ·{" "}
                {suiteMetrics.autoHistoricalReadOnlyPass} lịch sử ·{" "}
                {suiteMetrics.autoContractPendingGuardPass} chờ contract
                {suiteMetrics.autoStaleCount > 0
                  ? ` · ${suiteMetrics.autoStaleCount} cũ không tính`
                  : ""}
                )
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-slate-500">Hạng mục chờ contract / thẩm quyền:</span>
              <span className="text-amber-800 font-medium text-right">
                {suiteMetrics.unresolvedContractOrAuthorityCount} kịch bản cần lưu ý
              </span>
            </div>
          </div>
        </section>

        {/* Resume Last Review Session Entry */}
        {lastReviewedSession && (
          <section
            data-testid="qc-hub-resume-last-session"
            className="bg-white border border-[#558BAD]/50 rounded-2xl p-4 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium text-[#446E8A] flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 shrink-0" />
                  <span>Phiên làm việc gần nhất ({lastReviewedSession.updatedAtDisplay})</span>
                </p>
                <h3 className="text-sm font-bold text-slate-900">
                  Tiếp tục từ kịch bản {lastReviewedSession.lastScenarioId}
                </h3>
              </div>
            </div>
            <button
              type="button"
              data-testid="qc-hub-resume-btn"
              onClick={() =>
                navigate(
                  `${lastReviewedSession.lastControllerRoute}?focus=${encodeURIComponent(
                    lastReviewedSession.lastScenarioId
                  )}`
                )
              }
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] text-white text-xs font-semibold flex items-center justify-between gap-2 transition-colors"
            >
              <span className="truncate">
                Tiếp tục phiên review gần nhất ({lastReviewedSession.lastScenarioId})
              </span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </button>
          </section>
        )}

        {/* Dedicated Domain QC Controller Navigation Cards (Single-column mobile layout) */}
        <div className="space-y-3">
          {HUB_DOMAIN_CARDS.map((card) => {
            const m = getDomainRollupMetrics(card.domain);
            const acceptedTotal =
              m.baAcceptedByHumanBa + m.baAcceptedPriorBaseline;

            return (
              <section
                key={card.domain}
                data-testid={`qc-hub-card-${card.domain}`}
                className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
              >
                <div className="space-y-1">
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    <strong className="text-[#446E8A]">
                      {m.totalScenarios} kịch bản
                    </strong>
                    {m.newFrsScenarios > 0 && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>
                          {m.baselineScenarios} gốc + {m.newFrsScenarios} mới từ FRS
                        </span>
                      </>
                    )}
                    {card.isPriorBaseline && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="text-emerald-700 font-medium">
                          Đã nghiệm thu baseline trước
                        </span>
                      </>
                    )}
                  </p>
                  <h3 className="text-sm font-bold text-slate-900 leading-snug">
                    {card.titleVi}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {card.subtitleVi}
                  </p>
                </div>

                <div className="bg-slate-50 rounded-xl p-2.5 space-y-1 text-[11px] text-slate-600 tabular-nums">
                  <p>
                    Tiến độ BA:{" "}
                    <strong className="text-slate-800">
                      {acceptedTotal}/{m.totalScenarios} đã nghiệm thu
                    </strong>
                    {" · "}
                    {m.baNotReviewed} chưa review
                    {m.baNeedsRemediation > 0
                      ? ` · ${m.baNeedsRemediation} cần sửa`
                      : ""}
                  </p>
                  <p>
                    Tự động (hiệu lực):{" "}
                    <strong className="text-slate-800">
                      {m.currentVerifiedPassTotal}/{m.totalScenarios} đã chạy đạt
                    </strong>
                    {m.autoStaleCount > 0
                      ? ` · ${m.autoStaleCount} bằng chứng cũ không tính`
                      : ""}
                    {m.unresolvedContractOrAuthorityCount > 0
                      ? ` · ${m.unresolvedContractOrAuthorityCount} chờ contract/FRS`
                      : ""}
                  </p>
                </div>

                <button
                  type="button"
                  data-testid={`qc-hub-open-${card.domain}`}
                  onClick={() => navigate(card.route)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F0F6FA] hover:bg-[#558BAD] text-[#446E8A] hover:text-white text-xs font-semibold flex items-center justify-between gap-2 transition-colors"
                >
                  <span className="truncate">Mở {card.titleVi}</span>
                  <ChevronRight className="w-4 h-4 shrink-0" />
                </button>
              </section>
            );
          })}

          {/* Governance, FRS Coverage & Unified UX Regression Controller Card */}
          <section
            data-testid="qc-hub-card-GOVERNANCE"
            className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
          >
            <div className="space-y-1">
              <p className="text-[11px] text-[#446E8A] font-medium">
                FAP-00..FAP-04 · Hồi quy UX R1.2.1 + R1.2.2 · Công cụ mô phỏng xung đột
              </p>
              <h3 className="text-sm font-bold text-slate-900 leading-snug">
                Quản trị Thẩm quyền FRS, Hồi quy UX & Mô phỏng Xung đột
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Đối chiếu nguồn thẩm quyền FRS v1.4.4.2 (Plain-Text Authority Bridge), danh sách hạng mục chờ làm rõ, kiểm chứng hồi quy UX hợp nhất và đặt lại toàn bộ dữ liệu đa miền.
              </p>
            </div>

            <button
              type="button"
              data-testid="qc-hub-open-GOVERNANCE"
              onClick={() => navigate(DEDICATED_QC_CONTROLLER_ROUTES.GOVERNANCE)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F0F6FA] hover:bg-[#558BAD] text-[#446E8A] hover:text-white text-xs font-semibold flex items-center justify-between gap-2 transition-colors"
            >
              <span className="truncate">
                Mở Quản trị FRS, Hồi quy UX & Công cụ mô phỏng
              </span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </button>
          </section>
        </div>
      </main>
    </div>
  );
};
