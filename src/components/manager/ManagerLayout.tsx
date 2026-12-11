import React from "react";
import { Outlet, Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  CalendarClock,
  CalendarOff,
  ClipboardCheck,
  LayoutGrid,
  ShieldAlert,
  User,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import { useMultiDomainApprovalOptional } from "@/context/MultiDomainApprovalContext";
import {
  getManagerBottomNavDestinations,
  type ManagerBottomNavKey,
} from "@/config/managerModules";
import { shiftSwapApprovalAdapter } from "@/services/shiftSwapApprovalAdapter";
import { shiftRegistrationCancellationAdapter } from "@/services/shiftRegistrationCancellationAdapter";
import { leaveApprovalAdapter } from "@/services/leaveApprovalAdapter";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "motion/react";

const NAV_ICON_MAP: Record<
  ManagerBottomNavKey,
  React.ComponentType<{ className?: string; strokeWidth?: number }>
> = {
  MANAGER_HOME: LayoutGrid,
  ATTENDANCE: ClipboardCheck,
  SCHEDULE: CalendarClock,
  LEAVE: CalendarOff,
  PERSONAL: User,
};

/**
 * Isolated Manager Workspace Shell & RBAC Route Guard (R1.2.2 NAV-02).
 * - Blocks Employee-only accounts from all /manager/* routes.
 * - Renders permission-filtered up-to-5-destination bottom navigation:
 *   [Quản lý] [Chấm công] [Lịch làm việc] [Nghỉ phép] [Cá nhân]
 * - Adapts grid column count cleanly to authorized destinations with zero empty slots.
 * - Hides bottom nav on approval detail screens so sticky decision CTAs have clean thumb space.
 */
export default function ManagerLayout() {
  const { user } = useApp();
  const { hasManagerAccess, activePersona, pendingCountInScope } =
    useManagerApproval();
  const multiDomainCtx = useMultiDomainApprovalOptional();
  const location = useLocation();
  const navigate = useNavigate();

  const multiCounters = React.useMemo(() => {
    if (multiDomainCtx) return multiDomainCtx.scopedCounters;
    const swRes = shiftSwapApprovalAdapter.listShiftSwaps(activePersona);
    const srcRes =
      shiftRegistrationCancellationAdapter.listSrcRequests(activePersona);
    const lvRes = leaveApprovalAdapter.listLeaveRequests(activePersona);
    const lvcRes = leaveApprovalAdapter.listLeaveCancelRequests(activePersona);
    return {
      shiftSwapWaitingManager: swRes.ok ? swRes.data.counts.waitingManager : 0,
      srcPending: srcRes.ok ? srcRes.data.counts.pending : 0,
      leavePending: lvRes.ok ? lvRes.data.counts.pending : 0,
      leaveCancelPending: lvcRes.ok ? lvcRes.data.counts.pending : 0,
    };
  }, [activePersona, multiDomainCtx]);

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Strict RBAC guard: Employee-only users cannot access /manager/* routes
  if (!hasManagerAccess) {
    return (
      <div className="mobile-container bg-slate-50 flex flex-col justify-between p-6">
        <div className="pt-8">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900 min-h-[44px]"
          >
            <ArrowLeft className="w-4 h-4" />
            Về App Nhân viên
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4 shadow-card">
          <div className="w-14 h-14 rounded-2xl bg-red-50 border border-red-100 text-red-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-slate-900 font-display">
              Không có quyền truy cập App Quản lý
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tài khoản hiện tại (<strong>{activePersona.displayName}</strong> ·{" "}
              {activePersona.permission.roleLabel}) không có quyền quản lý hoặc
              phạm vi xét duyệt.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-left text-[11px] text-slate-600 space-y-1">
            <p className="font-semibold text-slate-800">
              Kiểm tra phân quyền RBAC (403)
            </p>
            <p>
              Menu App Quản lý và toàn bộ đường dẫn{" "}
              <span className="font-mono">/manager/*</span> bị chặn đối với tài
              khoản chỉ có quyền Nhân viên.
            </p>
          </div>

          <div className="space-y-2 pt-2">
            <button
              type="button"
              onClick={() => navigate("/")}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] text-white text-sm font-bold transition-colors"
            >
              Quay về App Nhân viên
            </button>
            <button
              type="button"
              onClick={() => navigate("/profile")}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
            >
              Chuyển vai trò kiểm thử (DEMO) trong Cá nhân
            </button>
          </div>
        </div>

        <p className="text-center text-[11px] text-slate-400">
          RBAC Guard · HMK HRM Mobile Approval Hub
        </p>
      </div>
    );
  }

  // Hide Manager bottom nav on Approval Detail screens and isolated QC Controller routes
  const isApprovalDetailRoute =
    /^\/manager\/approvals\/(tickets|shift-swaps|shift-cancellations|leaves|leave-cancellations)\/[^/]+$/.test(
      location.pathname
    );
  const isQcRoute =
    location.pathname === "/manager/qc" ||
    location.pathname.startsWith("/manager/qc/");

  const navDestinations = getManagerBottomNavDestinations(
    activePersona.permission,
    {
      attendancePending: pendingCountInScope,
      shiftSwapWaitingManager: multiCounters.shiftSwapWaitingManager,
      srcPending: multiCounters.srcPending,
      leavePending: multiCounters.leavePending,
      leaveCancelPending: multiCounters.leaveCancelPending,
    },
    {
      lastScheduleSubModule: multiDomainCtx?.lastScheduleSubModule,
      lastLeaveSubModule: multiDomainCtx?.lastLeaveSubModule,
    }
  );

  const gridColsClass =
    navDestinations.length <= 2
      ? "grid-cols-2"
      : navDestinations.length === 3
      ? "grid-cols-3"
      : navDestinations.length === 4
      ? "grid-cols-4"
      : "grid-cols-5";

  return (
    <div className="mobile-container bg-slate-50">
      <div
        className={cn(
          "flex-1 overflow-y-auto overflow-x-hidden overscroll-contain",
          isApprovalDetailRoute ? "pb-36" : isQcRoute ? "pb-8" : "pb-20"
        )}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="min-h-full flex flex-col"
          >
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </div>

      {!isApprovalDetailRoute && !isQcRoute && navDestinations.length > 0 && (
        <nav
          aria-label="Điều hướng App Quản lý"
          className={cn(
            "bg-white border-t border-slate-200 px-1.5 py-1 pb-safe absolute bottom-0 w-full grid items-center z-40 shadow-[0_-4px_12px_rgba(0,0,0,0.04)]",
            gridColsClass
          )}
        >
          {navDestinations.map((dest) => {
            const IconComp = NAV_ICON_MAP[dest.key];
            const isActive = dest.isActiveForPathname(location.pathname);

            return (
              <button
                key={dest.key}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() => navigate(dest.targetRoute)}
                className={cn(
                  "flex flex-col items-center justify-center min-h-[50px] px-1 rounded-xl transition-colors relative min-w-0",
                  isActive
                    ? "text-[#558BAD] bg-[#F0F6FA] font-bold"
                    : "text-slate-500 hover:text-slate-800 hover:bg-slate-50 font-medium"
                )}
              >
                <div className="relative flex items-center justify-center">
                  <IconComp
                    className="w-[19px] h-[19px] mb-0.5 shrink-0"
                    strokeWidth={isActive ? 2.2 : 1.9}
                  />
                  {dest.pendingBadgeCount > 0 && (
                    <span className="absolute -top-1.5 -right-3 min-w-[17px] h-[15px] px-1 rounded-md bg-amber-500 text-white text-[9.5px] font-mono font-bold tabular-nums flex items-center justify-center leading-none">
                      {dest.pendingBadgeCount}
                    </span>
                  )}
                </div>
                <span className="text-[10px] leading-tight tracking-tight whitespace-nowrap truncate max-w-full">
                  {dest.labelVi}
                </span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
