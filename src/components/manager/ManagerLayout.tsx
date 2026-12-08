import React from "react";
import { Outlet, NavLink, Navigate, useLocation, useNavigate } from "react-router-dom";
import { LayoutGrid, ClipboardCheck, ArrowLeftRight, ShieldAlert, ArrowLeft } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "motion/react";

/**
 * Isolated Manager Workspace Shell & RBAC Route Guard (CRITICAL ADDENDUM).
 * - Blocks Employee-only accounts from all /manager/* routes.
 * - Completely separated from Employee BottomNav and Employee Requests/Attendance.
 * - Renders ONLY R1.0 active navigation items (App Quản lý, Duyệt Ticket, Về App NV).
 */
export default function ManagerLayout() {
  const { user } = useApp();
  const { hasManagerAccess, activePersona, pendingCountInScope } = useManagerApproval();
  const location = useLocation();
  const navigate = useNavigate();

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
              {activePersona.permission.roleLabel}) không có quyền quản lý hoặc phạm vi duyệt
              Ticket.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-left text-[11px] text-slate-600 space-y-1">
            <p className="font-semibold text-slate-800">Kiểm tra phân quyền RBAC (403)</p>
            <p>
              Menu App Quản lý và toàn bộ đường dẫn <span className="font-mono">/manager/*</span>{" "}
              bị chặn đối với tài khoản chỉ có quyền Nhân viên.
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

  // Hide Manager bottom nav on Ticket Detail so sticky approval CTA bar has clean thumb space
  const isTicketDetailRoute = /^\/manager\/approvals\/tickets\/[^/]+$/.test(location.pathname);

  return (
    <div className="mobile-container bg-slate-50">
      <div
        className={cn(
          "flex-1 overflow-y-auto overflow-x-hidden overscroll-contain",
          isTicketDetailRoute ? "pb-36" : "pb-20"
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

      {/* Isolated Manager Bottom Navigation (Strictly R1.0 Active Items Only) */}
      {!isTicketDetailRoute && (
        <nav
          aria-label="Điều hướng App Quản lý"
          className="bg-white border-t border-slate-200 px-3 py-1.5 pb-safe absolute bottom-0 w-full grid grid-cols-3 items-center z-50 shadow-[0_-4px_12px_rgba(0,0,0,0.04)]"
        >
          <NavLink
            to="/manager"
            end
            className={({ isActive }) =>
              cn(
                "flex flex-col items-center justify-center min-h-[48px] rounded-xl transition-colors",
                isActive
                  ? "text-[#558BAD] bg-[#F0F6FA] font-bold"
                  : "text-slate-500 hover:text-slate-800 font-medium"
              )
            }
          >
            <LayoutGrid className="w-5 h-5 mb-0.5" strokeWidth={2} />
            <span className="text-[11px] whitespace-nowrap">App Quản lý</span>
          </NavLink>

          <NavLink
            to="/manager/approvals/tickets"
            className={({ isActive }) =>
              cn(
                "flex flex-col items-center justify-center min-h-[48px] rounded-xl transition-colors relative",
                isActive
                  ? "text-[#558BAD] bg-[#F0F6FA] font-bold"
                  : "text-slate-500 hover:text-slate-800 font-medium"
              )
            }
          >
            <div className="relative">
              <ClipboardCheck className="w-5 h-5 mb-0.5" strokeWidth={2} />
              {pendingCountInScope > 0 && (
                <span className="absolute -top-1.5 -right-3 min-w-[18px] h-[16px] px-1 rounded-md bg-amber-500 text-white text-[10px] font-mono font-bold tabular-nums flex items-center justify-center">
                  {pendingCountInScope}
                </span>
              )}
            </div>
            <span className="text-[11px] whitespace-nowrap">Duyệt Ticket</span>
          </NavLink>

          <button
            type="button"
            onClick={() => navigate("/")}
            className="flex flex-col items-center justify-center min-h-[48px] rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-50 font-medium transition-colors"
          >
            <ArrowLeftRight className="w-5 h-5 mb-0.5" strokeWidth={1.9} />
            <span className="text-[11px] whitespace-nowrap">App Nhân viên</span>
          </button>
        </nav>
      )}
    </div>
  );
}
