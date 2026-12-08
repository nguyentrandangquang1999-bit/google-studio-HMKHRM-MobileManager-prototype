import React from 'react';
import { Outlet, Navigate, useLocation, useNavigate } from 'react-router-dom';
import BottomNav from './BottomNav';
import { useApp } from '@/context/AppContext';
import { useManagerApproval } from '@/context/ManagerApprovalContext';
import { motion, AnimatePresence } from 'motion/react';
import { Briefcase, ChevronRight } from 'lucide-react';

export default function AppLayout() {
  const { user } = useApp();
  const { hasManagerAccess, pendingCountInScope } = useManagerApproval();
  const location = useLocation();
  const navigate = useNavigate();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="mobile-container bg-background">
      {/* Strictly isolated Manager Workspace entry — rendered ONLY for RBAC-authorized manager roles */}
      {hasManagerAccess && (
        <div className="shrink-0 bg-slate-900 text-white px-3.5 py-2 flex items-center justify-between gap-2 border-b border-slate-800 z-40">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-semibold text-slate-300 truncate">
              App Nhân viên
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate('/manager')}
            data-testid="manager-workspace-entry-btn"
            className="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#558BAD] hover:bg-[#467796] active:scale-[0.98] transition-all text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
          >
            <Briefcase className="w-3.5 h-3.5 shrink-0" />
            <span>App Quản lý</span>
            {pendingCountInScope > 0 && (
              <span className="ml-0.5 px-1.5 py-0.5 rounded bg-white/20 text-[10px] font-extrabold tabular-nums">
                {pendingCountInScope}
              </span>
            )}
            <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-90" />
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto overflow-x-hidden pb-20 overscroll-contain">
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="min-h-full flex flex-col"
          >
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </div>
      <BottomNav />
    </div>
  );
}
