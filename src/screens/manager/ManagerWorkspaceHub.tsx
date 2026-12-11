import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ClipboardCheck,
  ChevronRight,
  ShieldCheck,
  Building2,
  UserCog,
  Bell,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  ArrowLeft,
  SlidersHorizontal,
  Layers,
  ArrowLeftRight,
  CalendarX2,
  CalendarOff,
  Gauge,
} from "lucide-react";
import { APP_BUILD_ID, APP_BUILD_NOTE } from "@/buildInfo";
import {
  EXTENDED_SCENARIO_CAPABILITIES,
  SC14_VARIANT_QA_METADATA,
  SC15_VARIANT_QA_METADATA,
  formatAdhocPolicyCompactSummary,
  type QaLauncherRouteOriginState,
  type QaLauncherViewMode,
} from "@/config/managerQaLauncherMeta";
import {
  MANAGER_APPROVAL_DOMAIN_GROUPS,
  getActiveManagerModules,
} from "@/config/managerModules";
import {
  canViewLeaveCancelSubModule,
  canViewLeaveSubModule,
} from "@/lib/managerFilterUtils";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import { useMultiDomainApprovalOptional } from "@/context/MultiDomainApprovalContext";
import { shiftSwapApprovalAdapter } from "@/services/shiftSwapApprovalAdapter";
import { shiftRegistrationCancellationAdapter } from "@/services/shiftRegistrationCancellationAdapter";
import { leaveApprovalAdapter } from "@/services/leaveApprovalAdapter";
import {
  ADHOC_DEMO_POLICY_PRESETS,
  MANAGER_NOTIFICATION_DEEP_LINKS,
} from "@/data/managerDemoTickets";
import { cn } from "@/lib/utils";
import {
  TICKET_STATUS_META,
  type AdhocPolicyPresetId,
  type AdhocUnsubmittedAuthorityMode,
} from "@/types/managerTicketApproval";

/**
 * Independent "App Quản lý" Workspace Hub (/manager) — R1.1.1.11.3.2
 * - Operational focus ("Duyệt Ticket") leads cleanly at the top.
 * - Preserves full Manager Role & Effective Data Visibility Scope.
 * - Collapsible "Công cụ kiểm thử" implements a 3-Level Scenario-First QA Information Architecture:
 *   Level 1 (HOME): Primary Core Scenario Directory entry + collapsed Integration Testing + collapsed QA Data Admin.
 *   Level 2 (CORE_DIRECTORY): Canonical 30 Core Business Scenarios (SC-01 – SC-30) in original sequence with 1-tap Ticket Detail access.
 *   Level 3 (SCENARIO_WORKSPACE): Contextual workspace for scenarios with extended QA capabilities (SC-14).
 */
export default function ManagerWorkspaceHub() {
  const navigate = useNavigate();
  const {
    activePersona,
    listResult,
    pendingCountInScope,
    qaLauncherState,
    setQaLauncherState,
    resetDemoScenarioData,
    getAllDemoTicketsForScenarioLauncher,
    adhocPolicyConfig,
    configuredUnsubmittedAuthority,
    setAdhocQaPolicyConfig,
    adhocDemoVariants,
    sc15DemoVariants,
  } = useManagerApproval();

  const [showQaTools, setShowQaTools] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetFeedback, setResetFeedback] = useState<string | null>(null);

  const isQaToolsExpanded = showQaTools || qaLauncherState.openQaTools;

  const activeModules = getActiveManagerModules(activePersona.permission);
  const summary = listResult.ok ? listResult.data.summary : null;
  const allDemoTickets = getAllDemoTicketsForScenarioLauncher();
  const multiDomainCtx = useMultiDomainApprovalOptional();

  const multiCounters = React.useMemo(() => {
    if (multiDomainCtx) return multiDomainCtx.scopedCounters;
    const swRes = shiftSwapApprovalAdapter.listShiftSwaps(activePersona);
    const srcRes =
      shiftRegistrationCancellationAdapter.listSrcRequests(activePersona);
    const lvRes = leaveApprovalAdapter.listLeaveRequests(activePersona);
    const lvcRes = leaveApprovalAdapter.listLeaveCancelRequests(activePersona);
    return {
      shiftSwapWaitingManager: swRes.ok ? swRes.data.counts.waitingManager : 0,
      shiftSwapWaitingPeer: swRes.ok ? swRes.data.counts.waitingPeer : 0,
      shiftSwapTotal: swRes.ok ? swRes.data.counts.totalScoped : 0,
      srcPending: srcRes.ok ? srcRes.data.counts.pending : 0,
      srcTotal: srcRes.ok ? srcRes.data.counts.totalScoped : 0,
      leavePending: lvRes.ok ? lvRes.data.counts.pending : 0,
      leaveTotal: lvRes.ok ? lvRes.data.counts.totalScoped : 0,
      leaveCancelPending: lvcRes.ok ? lvcRes.data.counts.pending : 0,
      leaveCancelTotal: lvcRes.ok ? lvcRes.data.counts.totalScoped : 0,
    };
  }, [activePersona, multiDomainCtx]);

  const handleToggleQaTools = () => {
    const next = !isQaToolsExpanded;
    setShowQaTools(next);
    setConfirmResetOpen(false);
    setResetFeedback(null);
    setQaLauncherState((prev) => ({
      ...prev,
      openQaTools: next,
    }));
  };

  const openTicketFromQaLauncher = (
    ticketId: string,
    returnViewMode: QaLauncherViewMode,
    scenarioCode?: string | null
  ) => {
    setShowQaTools(true);
    setQaLauncherState((prev) => ({
      ...prev,
      openQaTools: true,
      viewMode: returnViewMode,
      activeScenarioWorkspaceCode:
        returnViewMode === "SCENARIO_WORKSPACE"
          ? scenarioCode ?? prev.activeScenarioWorkspaceCode ?? "SC-14"
          : prev.activeScenarioWorkspaceCode,
    }));
    const routeState: QaLauncherRouteOriginState = {
      fromQaLauncher: true,
      returnViewMode,
      scenarioCode: scenarioCode ?? null,
    };
    navigate(`/manager/approvals/tickets/${ticketId}`, { state: routeState });
  };

  const handleConfirmResetData = () => {
    resetDemoScenarioData();
    setConfirmResetOpen(false);
    setResetFeedback("Đã khôi phục toàn bộ dữ liệu kiểm thử về trạng thái mặc định ban đầu.");
  };

  const activeWorkspaceCode = qaLauncherState.activeScenarioWorkspaceCode ?? "SC-14";
  const activeWorkspaceMeta =
    EXTENDED_SCENARIO_CAPABILITIES[activeWorkspaceCode] ?? EXTENDED_SCENARIO_CAPABILITIES["SC-14"];
  const baseWorkspaceTicket =
    allDemoTickets.find((t) => t.id === activeWorkspaceMeta.baseTicketId) ??
    allDemoTickets.find((t) => t.scenarioCode === activeWorkspaceMeta.scenarioCode) ??
    null;
  const activeScenarioVariants =
    activeWorkspaceMeta.scenarioCode === "SC-15" ? sc15DemoVariants : adhocDemoVariants;
  const activeVariantMetaMap =
    activeWorkspaceMeta.scenarioCode === "SC-15"
      ? SC15_VARIANT_QA_METADATA
      : SC14_VARIANT_QA_METADATA;
  const activeVariantRangeLabel = "Variant A – I";

  const policySummary = formatAdhocPolicyCompactSummary(
    adhocPolicyConfig,
    configuredUnsubmittedAuthority
  );

  return (
    <div className="flex flex-col min-h-full bg-slate-50">
      {/* Clean Operational Top App Bar (R1.2.2 §5) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 h-14 flex items-center justify-between gap-3">
        <h1 className="text-base font-bold text-slate-900 font-display whitespace-nowrap shrink-0">
          App Quản lý
        </h1>
        <span className="text-xs font-medium text-slate-500 truncate">
          {activePersona.displayName}
        </span>
      </header>

      <div className="p-4 space-y-4 pb-8">
        {/* OPERATIONAL MULTI-DOMAIN APPROVAL GROUPS (R1.2) — Filtered strictly by functional domain permissions */}
        {MANAGER_APPROVAL_DOMAIN_GROUPS.map((group) => {
          const groupModules = activeModules.filter((m) => m.groupKey === group.key);
          if (groupModules.length === 0) return null;

          const groupPendingTotal =
            group.key === "ATTENDANCE_APPROVAL"
              ? pendingCountInScope
              : group.key === "SCHEDULE_APPROVAL"
              ? multiCounters.shiftSwapWaitingManager + multiCounters.srcPending
              : multiCounters.leavePending + multiCounters.leaveCancelPending;

          return (
            <section key={group.key} className="space-y-2">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <h2 className="text-sm font-bold text-slate-900 font-display">
                  {group.title}
                </h2>
                <span className="text-xs font-semibold text-amber-700 font-mono tabular-nums">
                  {groupPendingTotal} chờ duyệt
                </span>
              </div>

              <div className="space-y-2.5">
                {groupModules.map((mod) => {
                  const IconComp =
                    mod.id === "attendance_ticket_approval"
                      ? ClipboardCheck
                      : mod.id === "shift_swap_approval"
                      ? ArrowLeftRight
                      : mod.id === "shift_cancellation_approval"
                      ? CalendarX2
                      : CalendarOff;

                  return (
                    <div
                      key={mod.id}
                      className="w-full bg-white border border-slate-200 hover:border-[#558BAD] rounded-2xl p-4 transition-all shadow-xs"
                    >
                      <button
                        type="button"
                        onClick={() => navigate(mod.route)}
                        className="w-full text-left active:scale-[0.99]"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-11 h-11 rounded-xl bg-[#F0F6FA] text-[#558BAD] flex items-center justify-center shrink-0">
                              <IconComp className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <h3 className="text-base font-bold text-slate-900 font-display leading-snug">
                                {mod.title}
                              </h3>
                              <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                                {mod.subtitle}
                              </p>
                            </div>
                          </div>
                          <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
                        </div>

                        {/* Live Scoped Status Summary per Domain */}
                        {mod.id === "attendance_ticket_approval" && summary && (
                          <div className="grid grid-cols-4 gap-2 mt-3.5 pt-3 border-t border-slate-100 text-center">
                            <div>
                              <p className="text-lg font-bold font-mono tabular-nums text-amber-600 leading-tight">
                                {summary.byStatus.PENDING}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">Chờ duyệt</p>
                            </div>
                            <div>
                              <p className="text-lg font-bold font-mono tabular-nums text-emerald-600 leading-tight">
                                {summary.byStatus.APPROVED}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">Đã duyệt</p>
                            </div>
                            <div>
                              <p className="text-lg font-bold font-mono tabular-nums text-red-600 leading-tight">
                                {summary.byStatus.REJECTED}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">Từ chối</p>
                            </div>
                            <div>
                              <p className="text-lg font-bold font-mono tabular-nums text-slate-600 leading-tight">
                                {summary.byStatus.CANCELLED}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">Đã hủy</p>
                            </div>
                          </div>
                        )}

                        {mod.id === "shift_swap_approval" && (
                          <div className="grid grid-cols-3 gap-2 mt-3.5 pt-3 border-t border-slate-100 text-center">
                            <div>
                              <p className="text-lg font-bold font-mono tabular-nums text-amber-600 leading-tight">
                                {multiCounters.shiftSwapWaitingManager}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">Chờ Quản lý</p>
                            </div>
                            <div>
                              <p className="text-lg font-bold font-mono tabular-nums text-[#558BAD] leading-tight">
                                {multiCounters.shiftSwapWaitingPeer}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">Chờ người nhận</p>
                            </div>
                            <div>
                              <p className="text-lg font-bold font-mono tabular-nums text-slate-700 leading-tight">
                                {multiCounters.shiftSwapTotal}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">Trong phạm vi</p>
                            </div>
                          </div>
                        )}

                        {mod.id === "shift_cancellation_approval" && (
                          <div className="grid grid-cols-2 gap-2 mt-3.5 pt-3 border-t border-slate-100 text-center">
                            <div>
                              <p className="text-lg font-bold font-mono tabular-nums text-amber-600 leading-tight">
                                {multiCounters.srcPending}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">Chờ duyệt</p>
                            </div>
                            <div>
                              <p className="text-lg font-bold font-mono tabular-nums text-slate-700 leading-tight">
                                {multiCounters.srcTotal}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">Trong phạm vi</p>
                            </div>
                          </div>
                        )}

                        {mod.id === "leave_approval" && (
                          <div
                            className={cn(
                              "grid gap-2 mt-3.5 pt-3 border-t border-slate-100 text-center",
                              canViewLeaveSubModule(activePersona.permission) &&
                                canViewLeaveCancelSubModule(
                                  activePersona.permission
                                )
                                ? "grid-cols-2"
                                : "grid-cols-1"
                            )}
                          >
                            {canViewLeaveSubModule(activePersona.permission) && (
                              <div>
                                <p className="text-lg font-bold font-mono tabular-nums text-amber-600 leading-tight">
                                  {multiCounters.leavePending}
                                </p>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  Đơn nghỉ chờ duyệt
                                </p>
                              </div>
                            )}
                            {canViewLeaveCancelSubModule(
                              activePersona.permission
                            ) && (
                              <div>
                                <p className="text-lg font-bold font-mono tabular-nums text-[#558BAD] leading-tight">
                                  {multiCounters.leaveCancelPending}
                                </p>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  Đơn hủy phép chờ duyệt
                                </p>
                              </div>
                            )}
                          </div>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}

        {/* COLLAPSIBLE QA TOOLING SECTION — 3-Level Scenario-First QA Launcher */}
        <section
          aria-label="Công cụ kiểm thử"
          className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
        >
          <button
            type="button"
            aria-expanded={isQaToolsExpanded}
            onClick={handleToggleQaTools}
            className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors min-h-[48px]"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <FlaskConical className="w-4 h-4 text-slate-500 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800 truncate">
                  Công cụ kiểm thử
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  Danh mục {multiDomainCtx ? multiDomainCtx.manifests.length : allDemoTickets.length} kịch bản đa miền · Kiểm thử tích hợp · Quản trị dữ liệu
                </p>
              </div>
            </div>
            {isQaToolsExpanded ? (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
            )}
          </button>

          {isQaToolsExpanded && (
            <div className="px-4 pb-4 pt-3 border-t border-slate-100 space-y-3 bg-slate-50/50">
              {/* ================================================================
                  LEVEL 1: SCENARIO-FIRST QA LAUNCHER HOME
                 ================================================================ */}
              {qaLauncherState.viewMode === "HOME" && (
                <div className="space-y-3">
                  {/* 1. Prominent Primary Entry Point — Core Business Scenario Directory */}
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                    <div className="space-y-1">
                      <p className="text-[11px] font-medium text-[#446E8A]">
                        Kịch bản kiểm thử nghiệp vụ
                      </p>
                      <h3 className="text-sm font-bold text-slate-900 font-display leading-snug">
                        Danh mục kịch bản kiểm thử nghiệp vụ (SC-01 – SC-30)
                      </h3>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Duyệt tuần tự 30 kịch bản nghiệp vụ cốt lõi theo đúng thứ tự chuẩn và mở
                        trực tiếp Chi tiết Ticket chỉ với 1 chạm.
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums pt-0.5">
                        {allDemoTickets.length} kịch bản chuẩn · SC-01 → SC-30 · 1 kịch bản có biến
                        thể nâng cao (SC-14)
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setResetFeedback(null);
                        setQaLauncherState((prev) => ({
                          ...prev,
                          openQaTools: true,
                          viewMode: "CORE_DIRECTORY",
                        }));
                      }}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#558BAD] hover:bg-[#477898] text-white text-xs font-semibold flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="truncate">
                        Mở danh mục 30 kịch bản nghiệp vụ (SC-01 – SC-30)
                      </span>
                      <ChevronRight className="w-4 h-4 shrink-0" />
                    </button>
                  </div>

                  {/* 1B. R1.2.3 Dedicated Domain QC Hub Entry (Dynamic Scenario Counts) */}
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#446E8A]">
                        <Gauge className="w-3.5 h-3.5 shrink-0" />
                        <span>Trung tâm Kiểm thử Nghiệp vụ Chuyên biệt R1.2.3</span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 font-display leading-snug">
                        Danh mục {multiDomainCtx ? multiDomainCtx.manifests.length : allDemoTickets.length} kịch bản chuẩn Đa miền (SC · SW · SRC · LV · LVC · XDOM)
                      </h3>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Mở Trung tâm QC và bộ điều khiển chuyên biệt cho từng miền nghiệp vụ để chạy kiểm chứng sâu, ghi nhận kết quả Human BA Review và khôi phục dữ liệu theo nhóm phụ thuộc.
                      </p>
                      {multiDomainCtx && (
                        <p className="text-[11px] text-slate-500 font-mono tabular-nums pt-0.5">
                          {multiDomainCtx.getDomainRollupMetrics("ATTENDANCE").totalScenarios} SC ·{" "}
                          {multiDomainCtx.getDomainRollupMetrics("SHIFT_SWAP").totalScenarios} SW ·{" "}
                          {multiDomainCtx.getDomainRollupMetrics("SHIFT_REGISTRATION_CANCELLATION").totalScenarios} SRC ·{" "}
                          {multiDomainCtx.getDomainRollupMetrics("LEAVE_REQUEST").totalScenarios} LV ·{" "}
                          {multiDomainCtx.getDomainRollupMetrics("LEAVE_CANCEL_REQUEST").totalScenarios} LVC ·{" "}
                          {multiDomainCtx.getDomainRollupMetrics("CROSS_DOMAIN").totalScenarios} XDOM
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      data-testid="manager-home-open-qc-hub"
                      onClick={() => navigate("/manager/qc")}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] text-white text-xs font-semibold flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="truncate">
                        Mở Trung tâm Kiểm thử Nghiệp vụ (/manager/qc)
                      </span>
                      <ChevronRight className="w-4 h-4 shrink-0" />
                    </button>
                  </div>

                  {/* 2. Secondary — Integration Testing (Collapsed by default) */}
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={qaLauncherState.expandIntegrationSuite}
                      onClick={() =>
                        setQaLauncherState((prev) => ({
                          ...prev,
                          expandIntegrationSuite: !prev.expandIntegrationSuite,
                        }))
                      }
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors min-h-[44px]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Bell className="w-4 h-4 text-slate-500 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-800 truncate">
                            Kiểm thử tích hợp
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            HH-742 · Liên kết thông báo Deep-Link ·{" "}
                            {MANAGER_NOTIFICATION_DEEP_LINKS.length} kịch bản
                          </p>
                        </div>
                      </div>
                      {qaLauncherState.expandIntegrationSuite ? (
                        <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                      )}
                    </button>

                    {qaLauncherState.expandIntegrationSuite && (
                      <div className="px-3.5 pb-3 pt-1 border-t border-slate-100 divide-y divide-slate-100">
                        {MANAGER_NOTIFICATION_DEEP_LINKS.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => openTicketFromQaLauncher(item.targetTicketId, "HOME")}
                            className="w-full py-2.5 text-left flex items-center justify-between gap-2 hover:bg-slate-50 transition-colors min-h-[44px]"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-slate-900 truncate">
                                {item.title}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                {item.tag} · {item.subtitle}
                              </p>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 3. Secondary — QA Data Administration (Collapsed by default, isolated destructive reset) */}
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={qaLauncherState.expandQaAdmin}
                      onClick={() => {
                        setConfirmResetOpen(false);
                        setQaLauncherState((prev) => ({
                          ...prev,
                          expandQaAdmin: !prev.expandQaAdmin,
                        }));
                      }}
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors min-h-[44px]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <RotateCcw className="w-4 h-4 text-slate-500 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-800 truncate">
                            Quản trị dữ liệu kiểm thử
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            Nguồn dữ liệu Demo · Khôi phục dữ liệu ban đầu có xác nhận
                          </p>
                        </div>
                      </div>
                      {qaLauncherState.expandQaAdmin ? (
                        <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                      )}
                    </button>

                    {qaLauncherState.expandQaAdmin && (
                      <div className="px-3.5 pb-3.5 pt-2.5 border-t border-slate-100 space-y-3 text-xs">
                        <div className="space-y-1 text-[11px] text-slate-600">
                          <p className="font-mono text-slate-700">
                            DEMO · PREVIEW · CONTRACT_PENDING
                          </p>
                          <p className="text-slate-500">
                            {APP_BUILD_NOTE} · Bản dựng{" "}
                            <span className="font-mono tabular-nums">{APP_BUILD_ID}</span>
                          </p>
                          <p className="leading-relaxed pt-0.5">
                            Chuyển màn hình, đổi vai trò hoặc quay lại từ Chi tiết Ticket không tự
                            động đặt lại trạng thái Ticket hay cấu hình kiểm thử.
                          </p>
                        </div>

                        {resetFeedback && (
                          <p className="text-[11px] font-medium text-emerald-700 bg-emerald-50/70 border border-emerald-200 rounded-lg px-3 py-2">
                            {resetFeedback}
                          </p>
                        )}

                        {!confirmResetOpen ? (
                          <button
                            type="button"
                            onClick={() => {
                              setResetFeedback(null);
                              setConfirmResetOpen(true);
                            }}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Đặt lại dữ liệu kiểm thử về ban đầu...</span>
                          </button>
                        ) : (
                          <div className="border border-red-200 bg-red-50/60 rounded-xl p-3 space-y-2.5">
                            <p className="text-[11px] text-red-900 leading-relaxed">
                              Xác nhận khôi phục toàn bộ 30 kịch bản gốc, 9 biến thể SC-14, 8 biến
                              thể SC-15 và cấu hình hậu kiểm Ad-hoc về trạng thái mặc định ban đầu?
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmResetOpen(false)}
                                className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors"
                              >
                                Hủy
                              </button>
                              <button
                                type="button"
                                onClick={handleConfirmResetData}
                                className="min-h-[44px] px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors"
                              >
                                Xác nhận đặt lại
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ================================================================
                  LEVEL 2: CORE BUSINESS SCENARIO DIRECTORY (SC-01 – SC-30)
                 ================================================================ */}
              {qaLauncherState.viewMode === "CORE_DIRECTORY" && (
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                    <button
                      type="button"
                      onClick={() =>
                        setQaLauncherState((prev) => ({
                          ...prev,
                          viewMode: "HOME",
                        }))
                      }
                      className="min-h-[44px] px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Công cụ kiểm thử</span>
                    </button>
                    <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {allDemoTickets.length} kịch bản chuẩn
                    </span>
                  </div>

                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-slate-900 font-display">
                      Danh mục kịch bản kiểm thử nghiệp vụ (SC-01 – SC-30)
                    </h3>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Nhấn trực tiếp vào kịch bản để mở Chi tiết Ticket. Nhãn trạng thái bên dưới
                      phản ánh vòng đời Ticket nghiệp vụ hiện tại, không thay thế kết quả nghiệm
                      thu độc lập của BA.
                    </p>
                  </div>

                  <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto pr-0.5">
                    {allDemoTickets.map((t) => {
                      const st = TICKET_STATUS_META[t.status];
                      const inScope = activePersona.dataScope.allowedBranchIds.includes(
                        t.employee.branchId
                      );
                      const extendedCap = EXTENDED_SCENARIO_CAPABILITIES[t.scenarioCode];

                      return (
                        <div key={t.id} className="py-2 first:pt-1 last:pb-1 space-y-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              openTicketFromQaLauncher(t.id, "CORE_DIRECTORY", t.scenarioCode)
                            }
                            className="w-full py-1.5 px-2 -mx-2 rounded-lg text-left flex items-center justify-between gap-2 hover:bg-slate-50 transition-colors min-h-[44px]"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 leading-snug">
                                <span className="font-mono tabular-nums text-[#446E8A]">
                                  {t.scenarioCode}
                                </span>{" "}
                                · {t.scenarioTitle}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                                <span className={cn("font-medium", st.textClass)}>{st.label}</span>
                                {" · "}
                                <span className="font-mono tabular-nums">{t.ticketCode}</span>
                                {" · "}
                                {t.employee.branchName}
                                {!inScope && " · Ngoài phạm vi vai trò"}
                              </p>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                          </button>

                          {extendedCap && (
                            <div className="pl-2 flex items-center justify-between gap-2 pt-0.5">
                              <span className="text-[11px] text-slate-500">
                                {extendedCap.directorySecondaryIndicator}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setQaLauncherState((prev) => ({
                                    ...prev,
                                    openQaTools: true,
                                    viewMode: "SCENARIO_WORKSPACE",
                                    activeScenarioWorkspaceCode: extendedCap.scenarioCode,
                                  }))
                                }
                                className="min-h-[44px] px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#446E8A] text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors"
                              >
                                <Layers className="w-3.5 h-3.5" />
                                <span>Không gian {extendedCap.scenarioCode}</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ================================================================
                  LEVEL 3: CONTEXTUAL SCENARIO WORKSPACE (SC-14)
                 ================================================================ */}
              {qaLauncherState.viewMode === "SCENARIO_WORKSPACE" && (
                <div className="space-y-3">
                  {/* Workspace Navigation Header */}
                  <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <button
                        type="button"
                        onClick={() =>
                          setQaLauncherState((prev) => ({
                            ...prev,
                            viewMode: "CORE_DIRECTORY",
                          }))
                        }
                        className="min-h-[44px] px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Danh mục SC-01 – SC-30</span>
                      </button>
                      <span className="text-[11px] text-slate-500 font-mono">
                        Không gian kịch bản
                      </span>
                    </div>

                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-slate-900 font-display">
                        {activeWorkspaceMeta.workspaceTitle}
                      </h3>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {activeWorkspaceMeta.workspaceSummary}
                      </p>
                    </div>
                  </div>

                  {/* 1. Kịch bản chính (Base Core Ticket SC-14) */}
                  {baseWorkspaceTicket && (
                    <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
                      <div className="space-y-1">
                        <p className="text-[11px] font-medium text-[#446E8A]">Kịch bản chính</p>
                        <h4 className="text-xs font-bold text-slate-900 leading-snug">
                          <span className="font-mono">{baseWorkspaceTicket.scenarioCode}</span> ·{" "}
                          {baseWorkspaceTicket.scenarioTitle}
                        </h4>
                        <p className="text-[11px] text-slate-600 leading-snug">
                          <span
                            className={cn(
                              "font-medium",
                              TICKET_STATUS_META[baseWorkspaceTicket.status].textClass
                            )}
                          >
                            {TICKET_STATUS_META[baseWorkspaceTicket.status].label}
                          </span>
                          {" · "}
                          <span className="font-mono tabular-nums">
                            {baseWorkspaceTicket.ticketCode}
                          </span>
                          {" · "}
                          {baseWorkspaceTicket.employee.employeeName} ·{" "}
                          {baseWorkspaceTicket.employee.branchName}
                        </p>
                        <p className="text-[11px] text-slate-500 leading-snug">
                          {baseWorkspaceTicket.scenarioCode === "SC-15"
                            ? "Thực tế gốc: 10:02 → Thiếu chấm ra (Hệ thống tự đóng lúc 13:00 khi chạm Ca Chiều 13:00–21:00) · Quy trình 2 bước & Gộp thiếu chấm ra."
                            : `Thực tế gốc ghi nhận: ${baseWorkspaceTicket.rawAttendanceFacts.rawActualInTime ?? "Thiếu vào"} → ${baseWorkspaceTicket.rawAttendanceFacts.rawActualOutTime ?? "Thiếu ra"} (${baseWorkspaceTicket.attendance.workDate}) · Quy trình Thiết lập giờ chuẩn & Hậu kiểm 2 bước.`}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          openTicketFromQaLauncher(
                            baseWorkspaceTicket.id,
                            "SCENARIO_WORKSPACE",
                            activeWorkspaceMeta.scenarioCode
                          )
                        }
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#558BAD] hover:bg-[#477898] text-white text-xs font-semibold flex items-center justify-between gap-2 transition-colors"
                      >
                        <span className="truncate">
                          Mở Chi tiết Ticket gốc ({baseWorkspaceTicket.ticketCode})
                        </span>
                        <ChevronRight className="w-4 h-4 shrink-0" />
                      </button>
                    </div>
                  )}

                  {/* 2. Cấu hình kiểm thử (Compact Read-Only Summary + 2 Separate Expandable Controls) */}
                  {activeWorkspaceMeta.supportsAdhocPolicyConfig && (
                    <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3 text-xs">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <SlidersHorizontal className="w-3.5 h-3.5 text-[#446E8A] shrink-0" />
                            <h4 className="text-xs font-bold text-slate-900">Cấu hình kiểm thử</h4>
                          </div>
                          <span className="font-mono text-[11px] text-slate-500">
                            {adhocPolicyConfig.policyVersion}
                          </span>
                        </div>

                        {/* Compact Read-Only Effective Summary visible before expanding */}
                        <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-2.5 space-y-1 text-[11px]">
                          <p className="text-slate-800">
                            <span className="text-slate-500">Ngưỡng hậu kiểm: </span>
                            <strong className="font-semibold">
                              {policySummary.thresholdSummary}
                            </strong>
                          </p>
                          <p className="text-slate-800">
                            <span className="text-slate-500">Chưa giải trình (NO_SUBMISSION): </span>
                            <strong className="font-semibold">
                              {policySummary.authoritySummary}
                            </strong>
                          </p>
                          {adhocPolicyConfig.presetId === "UNVERIFIED_UNAVAILABLE" && (
                            <p className="text-slate-600">
                              <span className="text-slate-500">
                                Thiết lập NO_SUBMISSION đang lưu riêng:{" "}
                              </span>
                              <span>{policySummary.configuredAuthoritySummary}</span>
                            </p>
                          )}
                        </div>

                        <p className="text-[11px] text-slate-500 leading-relaxed">
                          {policySummary.scopeDisclosure}
                        </p>
                      </div>

                      {/* Expandable Control A: Time Window Threshold Presets */}
                      <div className="border-t border-slate-100 pt-2">
                        <button
                          type="button"
                          aria-expanded={qaLauncherState.expandPolicyThresholds}
                          onClick={() =>
                            setQaLauncherState((prev) => ({
                              ...prev,
                              expandPolicyThresholds: !prev.expandPolicyThresholds,
                            }))
                          }
                          className="w-full py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-50 rounded-lg transition-colors min-h-[44px]"
                        >
                          <span className="text-xs font-semibold text-slate-800">
                            Ngưỡng khung giờ chi nhánh (Time Window Presets)
                          </span>
                          {qaLauncherState.expandPolicyThresholds ? (
                            <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                          )}
                        </button>

                        {qaLauncherState.expandPolicyThresholds && (
                          <div className="space-y-1.5 pt-1.5">
                            {(Object.keys(ADHOC_DEMO_POLICY_PRESETS) as AdhocPolicyPresetId[]).map(
                              (presetId) => {
                                const preset = ADHOC_DEMO_POLICY_PRESETS[presetId];
                                const isActive = adhocPolicyConfig.presetId === presetId;
                                return (
                                  <button
                                    key={presetId}
                                    type="button"
                                    onClick={() => setAdhocQaPolicyConfig({ presetId })}
                                    className={cn(
                                      "w-full text-left p-2.5 rounded-xl border transition-colors min-h-[44px]",
                                      isActive
                                        ? "border-[#558BAD] bg-[#F0F6FA]"
                                        : "border-slate-200 bg-white hover:bg-slate-50"
                                    )}
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-xs font-bold text-slate-900">
                                        {preset.label}
                                      </span>
                                      <span className="font-mono text-[10px] text-slate-500 shrink-0">
                                        {preset.policyVersion}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                                      {preset.note}
                                    </p>
                                  </button>
                                );
                              }
                            )}
                          </div>
                        )}
                      </div>

                      {/* Expandable Control B: Independent NO_SUBMISSION Item Authority */}
                      <div className="border-t border-slate-100 pt-2">
                        <button
                          type="button"
                          aria-expanded={qaLauncherState.expandUnsubmittedAuthority}
                          onClick={() =>
                            setQaLauncherState((prev) => ({
                              ...prev,
                              expandUnsubmittedAuthority: !prev.expandUnsubmittedAuthority,
                            }))
                          }
                          className="w-full py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-50 rounded-lg transition-colors min-h-[44px]"
                        >
                          <span className="text-xs font-semibold text-slate-800">
                            Thẩm quyền xử lý hạng mục chưa giải trình (NO_SUBMISSION)
                          </span>
                          {qaLauncherState.expandUnsubmittedAuthority ? (
                            <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                          )}
                        </button>

                        {qaLauncherState.expandUnsubmittedAuthority && (
                          <div className="space-y-2 pt-1.5">
                            {adhocPolicyConfig.presetId === "UNVERIFIED_UNAVAILABLE" && (
                              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 leading-snug">
                                Chế độ ngưỡng chi nhánh đang ở trạng thái chưa đối soát nên hệ thống
                                tạm khóa hậu kiểm an toàn. Lựa chọn NO_SUBMISSION bên dưới vẫn được
                                lưu độc lập khi chuyển lại preset khả dụng.
                              </p>
                            )}
                            <div className="space-y-1.5">
                              {(
                                [
                                  {
                                    mode: "ALLOW_DEMO_VIOLATION_ADJUDICATION" as AdhocUnsubmittedAuthorityMode,
                                    title: "Cho phép ghi nhận vi phạm chưa giải trình (Demo)",
                                    desc: "Quản lý được ghi nhận vi phạm cho hạng mục chưa có giải trình/bằng chứng để hoàn tất chốt công.",
                                  },
                                  {
                                    mode: "UNAVAILABLE_BLOCKED" as AdhocUnsubmittedAuthorityMode,
                                    title: "Chặn khi nhân viên chưa nộp giải trình cấp hạng mục",
                                    desc: "Khóa quyết định hạng mục NO_SUBMISSION và Duyệt chốt công, nhưng vẫn giữ Bước 1 mở để chỉnh lại giờ chuẩn.",
                                  },
                                ] as const
                              ).map((opt) => {
                                const active = configuredUnsubmittedAuthority === opt.mode;
                                return (
                                  <button
                                    key={opt.mode}
                                    type="button"
                                    onClick={() =>
                                      setAdhocQaPolicyConfig({
                                        unsubmittedItemAuthority: opt.mode,
                                      })
                                    }
                                    className={cn(
                                      "w-full text-left p-2.5 rounded-xl border transition-colors min-h-[44px]",
                                      active
                                        ? "border-[#558BAD] bg-[#F0F6FA]"
                                        : "border-slate-200 bg-white hover:bg-slate-50"
                                    )}
                                  >
                                    <p className="text-xs font-bold text-slate-900">{opt.title}</p>
                                    <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                                      {opt.desc}
                                    </p>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* 3. Kiểm thử nâng cao (Collapsed by default — Contextual Variants) */}
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={qaLauncherState.expandExtendedVariants}
                      onClick={() =>
                        setQaLauncherState((prev) => ({
                          ...prev,
                          expandExtendedVariants: !prev.expandExtendedVariants,
                        }))
                      }
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors min-h-[44px]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          Kiểm thử nâng cao ({activeScenarioVariants.length} biến thể{" "}
                          {activeVariantRangeLabel})
                        </p>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          Tách riêng khỏi 30 kịch bản gốc · Kèm mục tiêu và hành vi nghiệp vụ kỳ
                          vọng
                        </p>
                      </div>
                      {qaLauncherState.expandExtendedVariants ? (
                        <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                      )}
                    </button>

                    {qaLauncherState.expandExtendedVariants && (
                      <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-100 divide-y divide-slate-100">
                        {activeScenarioVariants.map((variant) => {
                          const st = TICKET_STATUS_META[variant.status];
                          const meta = activeVariantMetaMap[variant.id];

                          return (
                            <div
                              key={variant.id}
                              className="py-3 first:pt-1 last:pb-0.5 space-y-2"
                            >
                              <div className="space-y-1">
                                <p className="text-xs font-bold text-slate-900 leading-snug">
                                  <span className="font-mono text-[#446E8A]">
                                    {variant.scenarioCode}
                                  </span>{" "}
                                  · {variant.scenarioTitle}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  <span className={cn("font-medium", st.textClass)}>
                                    {st.label}
                                  </span>
                                  {" · "}
                                  <span className="font-mono tabular-nums">
                                    {variant.ticketCode}
                                  </span>
                                  {" · "}
                                  {variant.employee.employeeName}
                                </p>
                              </div>

                              {meta && (
                                <div className="space-y-1 text-[11px] text-slate-600 leading-relaxed">
                                  <p>
                                    <span className="font-semibold text-slate-700">
                                      Mục tiêu kiểm chứng:{" "}
                                    </span>
                                    {meta.verificationObjective}
                                  </p>
                                  {meta.inputGuidance && (
                                    <p>
                                      <span className="font-semibold text-slate-700">
                                        Dữ liệu &amp; thao tác gợi ý:{" "}
                                      </span>
                                      {meta.inputGuidance}
                                    </p>
                                  )}
                                  <p>
                                    <span className="font-semibold text-slate-700">
                                      Hành vi kỳ vọng:{" "}
                                    </span>
                                    {meta.expectedBusinessBehavior}
                                  </p>
                                  <p className="text-slate-500">
                                    <span className="font-semibold text-slate-600">
                                      Cấu hình gợi ý:{" "}
                                    </span>
                                    {meta.recommendedTestConfig}
                                  </p>
                                </div>
                              )}

                              <button
                                type="button"
                                onClick={() =>
                                  openTicketFromQaLauncher(
                                    variant.id,
                                    "SCENARIO_WORKSPACE",
                                    activeWorkspaceMeta.scenarioCode
                                  )
                                }
                                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center justify-between gap-2 transition-colors"
                              >
                                <span className="truncate">
                                  Mở Chi tiết {meta?.variantBadge ?? variant.scenarioCode} (
                                  {variant.ticketCode})
                                </span>
                                <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
