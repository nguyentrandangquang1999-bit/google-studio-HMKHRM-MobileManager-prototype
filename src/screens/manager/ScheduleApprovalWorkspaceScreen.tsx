import React from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import { useMultiDomainApproval } from "@/context/MultiDomainApprovalContext";
import {
  canViewAnyScheduleWorkspace,
  canViewShiftSwapSubModule,
  canViewSrcSubModule,
} from "@/lib/managerFilterUtils";
import { getScheduleWorkspaceTargetRoute } from "@/config/managerModules";
import { DomainAccessBlockedView } from "@/components/manager/MultiDomainSharedComponents";

/**
 * Shared mutually exclusive sub-module switcher inside Schedule Approval Workspace (§5):
 * [ Đổi ca (n) ] [ Hủy đăng ký ca (n) ]
 * - Only renders sub-modules authorized for the active Manager Persona.
 * - Pending counts strictly reflect manager-actionable requests (excludes WAITING_PEER).
 */
export const ScheduleSubModuleSwitcher: React.FC<{
  activeSubModule: "SHIFT_SWAP" | "SRC";
}> = ({ activeSubModule }) => {
  const navigate = useNavigate();
  const { activePersona } = useManagerApproval();
  const { scopedCounters, setLastScheduleSubModule } = useMultiDomainApproval();

  const canSwap = canViewShiftSwapSubModule(activePersona.permission);
  const canSrc = canViewSrcSubModule(activePersona.permission);

  if (!canSwap && !canSrc) return null;

  // If manager has permission for both sub-modules, render the 2-button segmented control.
  // If manager only has permission for 1 sub-module, render a clean single active header indicator without exposing the unauthorized sub-module.
  if (canSwap && canSrc) {
    return (
      <div className="bg-slate-200/75 p-1 rounded-2xl grid grid-cols-2 gap-1">
        <button
          type="button"
          onClick={() => {
            setLastScheduleSubModule("SHIFT_SWAP");
            navigate("/manager/approvals/shift-swaps");
          }}
          className={`min-h-[44px] px-3 rounded-xl text-xs font-bold transition-colors whitespace-nowrap tabular-nums ${
            activeSubModule === "SHIFT_SWAP"
              ? "bg-[#558BAD] text-white shadow-xs"
              : "text-slate-700 hover:text-slate-900 hover:bg-white/60"
          }`}
        >
          Đổi ca ({scopedCounters.shiftSwapWaitingManager})
        </button>
        <button
          type="button"
          onClick={() => {
            setLastScheduleSubModule("SRC");
            navigate("/manager/approvals/shift-cancellations");
          }}
          className={`min-h-[44px] px-3 rounded-xl text-xs font-bold transition-colors whitespace-nowrap tabular-nums ${
            activeSubModule === "SRC"
              ? "bg-[#558BAD] text-white shadow-xs"
              : "text-slate-700 hover:text-slate-900 hover:bg-white/60"
          }`}
        >
          Hủy đăng ký ca ({scopedCounters.srcPending})
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
      <span className="font-bold text-slate-900">
        {canSwap ? "Đổi ca" : "Hủy đăng ký ca"}
      </span>
      <span className="text-amber-700 font-semibold tabular-nums">
        {canSwap
          ? `${scopedCounters.shiftSwapWaitingManager} chờ duyệt`
          : `${scopedCounters.srcPending} chờ duyệt`}
      </span>
    </div>
  );
};

/**
 * Entry route for `/manager/approvals/schedule` (§5):
 * Routes directly to the active/authorized Schedule Approval sub-module
 * (`/manager/approvals/shift-swaps` or `/manager/approvals/shift-cancellations`),
 * or renders a clean 403 view if the role lacks both schedule view permissions.
 */
export const ScheduleApprovalWorkspaceScreen: React.FC = () => {
  const { activePersona } = useManagerApproval();
  const { lastScheduleSubModule } = useMultiDomainApproval();

  if (!canViewAnyScheduleWorkspace(activePersona.permission)) {
    return (
      <DomainAccessBlockedView
        title="Phê duyệt lịch làm việc"
        message="Tài khoản không có quyền truy cập chức năng Đổi ca hoặc Hủy đăng ký ca."
        backRoute="/manager"
      />
    );
  }

  const target = getScheduleWorkspaceTargetRoute(
    activePersona.permission,
    lastScheduleSubModule
  );
  return <Navigate to={target} replace />;
};
