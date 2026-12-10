import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Clock,
  FlaskConical,
  History,
  Info,
  RotateCcw,
  ShieldAlert,
  X,
} from "lucide-react";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import { useMultiDomainApproval } from "@/context/MultiDomainApprovalContext";
import { formatConcisePersonaScope } from "@/lib/managerFilterUtils";
import type {
  DomainAuditEvent,
  QcBeforeAfterDiffRow,
} from "@/types/managerMultiDomainApproval";

export const MultiDomainTopHeader: React.FC<{
  title: string;
  requestCode?: string;
  subtitle?: string;
  backRoute: string;
  rightSlot?: React.ReactNode;
}> = ({ title, requestCode, subtitle, backRoute, rightSlot }) => {
  const navigate = useNavigate();
  const { activePersona } = useManagerApproval();
  const { activeQcScenarioId, resetScenarioState } = useMultiDomainApproval();

  const fullScopeTooltip =
    activePersona.dataScope.allowedBranchNames.length > 0
      ? `${activePersona.displayName} (${activePersona.permission.roleLabel}) · ${activePersona.dataScope.allowedBranchNames.join(", ")}`
      : `${activePersona.displayName} · ${activePersona.dataScope.scopeSummaryLabel}`;

  return (
    <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="px-4 min-h-14 py-1.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate(backRoute)}
          className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
          aria-label="Quay lại"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-[15px] font-bold text-slate-900 truncate leading-snug">
            {title}
          </h1>
          {requestCode ? (
            <div
              className="flex items-center gap-1.5 text-[11px] min-w-0"
              title={fullScopeTooltip}
            >
              <span
                data-testid="sticky-header-request-code"
                className="font-mono font-bold tabular-nums text-[#446E8A] shrink-0"
              >
                {requestCode}
              </span>
              <span className="text-slate-300 shrink-0" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-500 truncate">
                {subtitle ?? formatConcisePersonaScope(activePersona)}
              </span>
            </div>
          ) : (
            <p
              className="text-[11px] text-slate-500 truncate"
              title={fullScopeTooltip}
            >
              {subtitle ?? formatConcisePersonaScope(activePersona)}
            </p>
          )}
        </div>
        {rightSlot ? <div className="shrink-0">{rightSlot}</div> : null}
      </div>

      {activeQcScenarioId ? (
        <div className="px-4 py-1.5 bg-slate-900 text-slate-100 flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 min-w-0">
            <FlaskConical className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="truncate">
              Đang kiểm thử kịch bản <strong>{activeQcScenarioId}</strong>
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => resetScenarioState(activeQcScenarioId)}
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-100 flex items-center gap-1 whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              Đặt lại
            </button>
            <button
              type="button"
              onClick={() => navigate("/manager/qc")}
              className="px-2 py-1 rounded bg-amber-400 text-slate-950 font-semibold whitespace-nowrap"
            >
              Bộ điều khiển QC
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export const MultiDomainToastBanner: React.FC = () => {
  const { multiDomainToast, clearMultiDomainToast } = useMultiDomainApproval();
  if (!multiDomainToast) return null;

  const toneClasses =
    multiDomainToast.tone === "SUCCESS"
      ? "bg-emerald-950 text-emerald-50 border-emerald-800"
      : multiDomainToast.tone === "ERROR"
      ? "bg-rose-950 text-rose-50 border-rose-800"
      : "bg-slate-900 text-slate-50 border-slate-700";

  return (
    <div className="px-4 pt-3">
      <div
        className={`rounded-2xl border px-3.5 py-2.5 flex items-start justify-between gap-2 text-xs ${toneClasses}`}
      >
        <span className="leading-relaxed">{multiDomainToast.message}</span>
        <button
          type="button"
          onClick={clearMultiDomainToast}
          className="p-1 -mr-1 -mt-0.5 opacity-80 hover:opacity-100 shrink-0"
          aria-label="Đóng thông báo"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

export const DomainAccessBlockedView: React.FC<{
  title: string;
  message: string;
  backRoute: string;
}> = ({ title, message, backRoute }) => {
  const navigate = useNavigate();
  return (
    <div className="min-h-screen bg-slate-50">
      <MultiDomainTopHeader title={title} backRoute={backRoute} />
      <div className="p-4">
        <div className="bg-white border border-rose-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-rose-700 font-semibold text-sm">
            <ShieldAlert className="w-5 h-5 shrink-0" />
            <span>Không thể truy cập hoặc ngoài phạm vi phân quyền</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">{message}</p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => navigate(backRoute)}
              className="min-h-[44px] px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold whitespace-nowrap"
            >
              Quay lại danh sách
            </button>
            <button
              type="button"
              onClick={() => navigate("/manager")}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold whitespace-nowrap"
            >
              Về App Quản lý
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Brand Blue default-collapsed operational helper card (R1.2.2 §28 & §33).
 * Uses semantic <details> without `open` so it renders compactly by default on mobile
 * while keeping mandatory distinction text accessible in DOM / on tap.
 */
export const CollapsibleNeutralInfoCard: React.FC<{
  title: string;
  bodyVi: string;
}> = ({ title, bodyVi }) => {
  return (
    <details className="group bg-[#F0F6FA] border border-[#558BAD]/35 rounded-2xl overflow-hidden">
      <summary className="list-none cursor-pointer min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-slate-900 hover:bg-[#558BAD]/10 transition-colors">
        <span className="flex items-center gap-2 min-w-0">
          <Info className="w-4 h-4 text-[#558BAD] shrink-0" />
          <span className="truncate">{title}</span>
        </span>
        <ChevronDown className="w-4 h-4 text-[#558BAD] shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-3.5 pb-3 pt-1.5 text-xs text-slate-700 leading-relaxed border-t border-[#558BAD]/20">
        {bodyVi}
      </div>
    </details>
  );
};

/**
 * Top Brand Blue non-collapsible operational guidance card (R1.2.2 §28, §29, §38).
 */
export const TopBlueNoticeCard: React.FC<{
  title?: string;
  bodyVi: string;
}> = ({ title, bodyVi }) => {
  return (
    <div className="rounded-2xl border border-[#558BAD]/35 bg-[#F0F6FA] px-3.5 py-3 flex items-start gap-2.5 text-xs text-slate-900">
      <Info className="w-4 h-4 text-[#558BAD] shrink-0 mt-0.5" />
      <div className="min-w-0 space-y-0.5">
        {title ? (
          <p className="font-bold text-slate-900 leading-snug">{title}</p>
        ) : null}
        <p className="text-slate-700 font-medium leading-relaxed">{bodyVi}</p>
      </div>
    </div>
  );
};

/**
 * Compact operational eligibility summary card (R1.2.2 §28 & §29).
 * Uses Brand Blue (#F0F6FA / #558BAD) for neutral/eligible informational guidance,
 * Rose/Red for true blockers, and Amber for genuine warnings or waiting states.
 * Uses flat unbordered tint surfaces inside the outer card to prevent nested card-inside-card depth > 1.
 */
export const CompactEligibilitySummaryCard: React.FC<{
  sectionTitle?: string;
  tone: "ELIGIBLE" | "BLOCKED" | "WAITING" | "CONTRACT_PENDING";
  headlineVi: string;
  summaryVi: string;
  advisoryNotesVi?: string[];
  detailChecks?: Array<{
    code: string;
    labelVi: string;
    passed: boolean;
    detailVi: string;
  }>;
}> = ({
  sectionTitle = "Điều kiện xử lý",
  tone,
  headlineVi,
  summaryVi,
  advisoryNotesVi = [],
  detailChecks = [],
}) => {
  const [showDetails, setShowDetails] = useState(false);

  const surfaceClasses =
    tone === "ELIGIBLE"
      ? "bg-[#F0F6FA] text-slate-900"
      : tone === "BLOCKED"
      ? "bg-rose-50/85 text-rose-950"
      : tone === "CONTRACT_PENDING"
      ? "bg-amber-50/85 text-amber-950"
      : "bg-slate-100/80 text-slate-800";

  const iconEl =
    tone === "ELIGIBLE" ? (
      <Info className="w-4 h-4 text-[#558BAD] shrink-0 mt-0.5" />
    ) : tone === "BLOCKED" ? (
      <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
    ) : (
      <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
    );

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-900">{sectionTitle}</h2>
        {detailChecks.length > 0 ? (
          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="min-h-[36px] text-xs font-semibold text-[#558BAD] hover:text-[#446E8A] flex items-center gap-1 whitespace-nowrap"
          >
            <span>
              {showDetails ? "Ẩn chi tiết" : "Xem chi tiết điều kiện"}
            </span>
            {showDetails ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        ) : null}
      </div>

      <div className={`rounded-xl p-3 space-y-1.5 ${surfaceClasses}`}>
        <div className="flex items-start gap-2">
          {iconEl}
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-bold leading-snug">{headlineVi}</p>
            <p className="text-xs text-slate-700 leading-relaxed">
              {summaryVi}
            </p>
          </div>
        </div>
      </div>

      {advisoryNotesVi.length > 0 ? (
        <div className="rounded-xl bg-amber-50/90 p-3 space-y-1 text-[11px] text-amber-950">
          {advisoryNotesVi.map((note, idx) => (
            <div key={idx} className="flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{note}</p>
            </div>
          ))}
        </div>
      ) : null}

      {showDetails && detailChecks.length > 0 ? (
        <div className="pt-1 divide-y divide-slate-100 border-t border-slate-100">
          {detailChecks.map((chk) => (
            <div
              key={chk.code}
              className="py-2 first:pt-1 last:pb-0 flex items-start gap-2 text-xs"
            >
              <span
                className={`font-bold shrink-0 mt-0.5 ${
                  chk.passed ? "text-emerald-700" : "text-rose-700"
                }`}
              >
                {chk.passed ? "✓" : "✕"}
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-slate-800">{chk.labelVi}</p>
                <p className="text-slate-600 leading-relaxed">{chk.detailVi}</p>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
};

/**
 * Default-collapsed Audit / Processing History card for R1.2 domains (R1.2.2 §27 DETAIL-02).
 * Does NOT affect Attendance Ticket detail (`SC-01..SC-30`).
 */
export const DomainAuditTimelineCard: React.FC<{
  events: DomainAuditEvent[];
  entityKey?: string;
}> = ({ events, entityKey }) => {
  const [expanded, setExpanded] = useState(false);
  const resetToken = entityKey ?? events[0]?.eventId ?? "";

  useEffect(() => {
    setExpanded(false);
  }, [resetToken]);

  const latestEvent = events.length > 0 ? events[events.length - 1] : null;

  return (
    <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      <button
        type="button"
        data-testid="domain-audit-timeline-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors"
      >
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <History className="w-4 h-4 text-[#558BAD] shrink-0" />
            <h2 className="text-sm font-bold text-slate-900">
              Lịch sử xử lý
            </h2>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              · {events.length} sự kiện
            </span>
          </div>
          <p className="text-[11px] text-slate-500 truncate tabular-nums">
            {latestEvent
              ? `Cập nhật gần nhất: ${latestEvent.atDisplay} · ${latestEvent.actionLabelVi}`
              : "Chưa có sự kiện ghi nhận"}
          </p>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
        )}
      </button>

      {expanded ? (
        <div
          data-testid="domain-audit-timeline-events"
          className="px-4 pb-4 pt-2 border-t border-slate-100 divide-y divide-slate-100"
        >
          {events.map((ev) => (
            <div
              key={ev.eventId}
              className="py-2.5 first:pt-0 last:pb-0 space-y-1"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span
                  className={`text-xs font-semibold ${
                    ev.tone === "SUCCESS"
                      ? "text-emerald-700"
                      : ev.tone === "DANGER"
                      ? "text-rose-700"
                      : ev.tone === "WARNING"
                      ? "text-amber-700"
                      : "text-slate-900"
                  }`}
                >
                  {ev.actionLabelVi}
                </span>
                <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                  {ev.atDisplay}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {ev.detailVi}
              </p>
              <p className="text-[11px] text-slate-400">
                {ev.actorName} · {ev.actorRole}
              </p>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
};

export const CollapsibleQaStateInspector: React.FC<{
  entityId: string;
  scenarioCode?: string;
  technicalFields: Array<{ label: string; value: string }>;
  validationChecks?: Array<{
    code: string;
    labelVi: string;
    passed: boolean;
    detailVi: string;
  }>;
  diffRows: QcBeforeAfterDiffRow[];
}> = ({
  entityId,
  scenarioCode,
  technicalFields,
  validationChecks = [],
  diffRows,
}) => {
  const [open, setOpen] = useState(false);
  const changedCount = diffRows.filter((r) => r.changed).length;

  return (
    <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors"
      >
        <div className="min-w-0">
          <span className="text-xs font-semibold text-slate-700 block">
            Thông tin kỹ thuật / QA / Đối soát
          </span>
          <span className="text-[11px] text-slate-500">
            {scenarioCode ? `Kịch bản ${scenarioCode} · ` : ""}
            ID: {entityId} · {changedCount} trường biến đổi trước/sau
          </span>
        </div>
        {open ? (
          <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
        )}
      </button>

      {open ? (
        <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-4">
          <div className="space-y-1.5">
            <h3 className="text-[11px] font-semibold text-slate-500">
              Định danh & phiên bản thực thể
            </h3>
            <div className="bg-slate-50 rounded-xl p-3 space-y-1.5 text-xs">
              {technicalFields.map((f) => (
                <div
                  key={f.label}
                  className="flex items-baseline justify-between gap-3"
                >
                  <span className="text-slate-500">{f.label}</span>
                  <span className="font-mono text-[11px] text-slate-800 text-right break-all">
                    {f.value}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {validationChecks.length > 0 ? (
            <div className="space-y-1.5">
              <h3 className="text-[11px] font-semibold text-slate-500">
                Chi tiết kiểm tra quy tắc miền (Domain Validation Checks)
              </h3>
              <div className="bg-slate-50 rounded-xl p-3 divide-y divide-slate-200/70 text-xs">
                {validationChecks.map((chk) => (
                  <div
                    key={chk.code}
                    className="py-2 first:pt-0 last:pb-0 space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">
                        {chk.labelVi}
                      </span>
                      <span
                        className={`font-mono text-[10px] ${
                          chk.passed ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        {chk.code} · {chk.passed ? "PASS" : "BLOCK"}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {chk.detailVi}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <h3 className="text-[11px] font-semibold text-slate-500">
              Đối chiếu dữ liệu trước / sau xử lý (Local State Diff)
            </h3>
            <div className="bg-slate-50 rounded-xl divide-y divide-slate-200/60">
              {diffRows.map((row, idx) => (
                <div
                  key={`${row.fieldLabelVi}-${idx}`}
                  className="p-2.5 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800">
                      {row.entityCategoryVi} · {row.fieldLabelVi}
                    </span>
                    <span
                      className={`text-[11px] font-medium ${
                        row.changed ? "text-emerald-700" : "text-slate-400"
                      }`}
                    >
                      {row.changed ? "Đã cập nhật" : "Không đổi"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="bg-white rounded-lg p-2">
                      <span className="text-slate-400 block">Trước</span>
                      <span className="text-slate-700 break-words">
                        {row.beforeValueVi}
                      </span>
                    </div>
                    <div
                      className={`rounded-lg p-2 ${
                        row.changed ? "bg-emerald-50/80" : "bg-white"
                      }`}
                    >
                      <span className="text-slate-400 block">Sau</span>
                      <span className="text-slate-900 font-medium break-words">
                        {row.afterValueVi}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
};

export const StickyDecisionFooterBar: React.FC<{
  canApprove: boolean;
  canReject: boolean;
  approveLabel?: string;
  rejectLabel?: string;
  onApproveClick: () => void;
  onRejectClick: () => void;
  disabledHintVi?: string | null;
}> = ({
  canApprove,
  canReject,
  approveLabel = "Duyệt",
  rejectLabel = "Từ chối",
  onApproveClick,
  onRejectClick,
  disabledHintVi,
}) => {
  return (
    <div className="absolute bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 p-3 pb-safe shadow-[0_-4px_16px_rgba(0,0,0,0.06)]">
      <div className="space-y-1.5">
        {disabledHintVi ? (
          <p className="text-[11px] text-amber-700 leading-snug">
            {disabledHintVi}
          </p>
        ) : null}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={!canReject}
            onClick={onRejectClick}
            className="min-h-[46px] px-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-sm font-semibold hover:bg-rose-100 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap"
          >
            {rejectLabel}
          </button>
          <button
            type="button"
            disabled={!canApprove}
            onClick={onApproveClick}
            className="min-h-[46px] px-4 rounded-xl bg-[#558BAD] text-white text-sm font-semibold hover:bg-[#446E8A] disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap"
          >
            {approveLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export const DecisionPreviewConfirmSheet: React.FC<{
  open: boolean;
  decision: "APPROVE" | "REJECT";
  title: string;
  summaryRows: Array<{ label: string; value: string }>;
  mandatoryCalloutVi?: string | null;
  warningsVi?: string[];
  note: string;
  onNoteChange: (val: string) => void;
  errorMessageVi?: string | null;
  onClose: () => void;
  onConfirm: () => void;
}> = ({
  open,
  decision,
  title,
  summaryRows,
  mandatoryCalloutVi,
  warningsVi = [],
  note,
  onNoteChange,
  errorMessageVi,
  onClose,
  onConfirm,
}) => {
  if (!open) return null;

  const isReject = decision === "REJECT";

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-end justify-center">
      <div className="w-full max-w-md bg-white rounded-t-3xl max-h-[88vh] flex flex-col shadow-2xl">
        <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5" />
        <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-3.5">
          {mandatoryCalloutVi ? (
            <div className="rounded-2xl border border-[#558BAD]/35 bg-[#F0F6FA] p-3.5 text-xs text-slate-900 font-medium leading-relaxed">
              {mandatoryCalloutVi}
            </div>
          ) : null}

          <div className="bg-slate-50 rounded-2xl p-3.5 space-y-2 text-xs">
            {summaryRows.map((row) => (
              <div
                key={row.label}
                className="flex items-baseline justify-between gap-3"
              >
                <span className="text-slate-500 shrink-0">{row.label}</span>
                <span className="text-slate-900 font-medium text-right">
                  {row.value}
                </span>
              </div>
            ))}
          </div>

          {warningsVi.length > 0 ? (
            <div className="rounded-2xl bg-amber-50/90 p-3.5 space-y-1.5 text-xs text-amber-950">
              {warningsVi.map((w, i) => (
                <p key={i} className="leading-relaxed">
                  • {w}
                </p>
              ))}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              {isReject
                ? "Lý do từ chối (bắt buộc)"
                : "Ghi chú phê duyệt (không bắt buộc)"}
            </label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => onNoteChange(e.target.value)}
              placeholder={
                isReject
                  ? "Nhập lý do từ chối rõ ràng cho nhân viên..."
                  : "Nhập ghi chú điều phối nếu cần..."
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#558BAD]"
            />
          </div>

          {errorMessageVi ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {errorMessageVi}
            </div>
          ) : null}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-100 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`min-h-[46px] rounded-xl text-white text-sm font-semibold ${
              isReject
                ? "bg-rose-600 hover:bg-rose-700"
                : "bg-[#558BAD] hover:bg-[#446E8A]"
            }`}
          >
            {isReject ? "Xác nhận từ chối" : "Xác nhận phê duyệt"}
          </button>
        </div>
      </div>
    </div>
  );
};
