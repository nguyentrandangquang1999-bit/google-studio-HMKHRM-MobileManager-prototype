import React, { useState, useEffect } from "react";
import { X, RotateCcw, Check } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import {
  DEFAULT_MANAGER_FILTERS,
  REQUEST_GROUP_META,
  TICKET_STATUS_META,
  type ManagerTicketFilterState,
  type ManagerTicketStatus,
  type ManagerViolationType,
  type TicketRequestGroup,
} from "@/types/managerTicketApproval";
import { VIOLATION_PRIMARY_LABELS } from "@/lib/managerPresentationLabels";
import { cn } from "@/lib/utils";

interface TicketFilterBottomSheetProps {
  open: boolean;
  onClose: () => void;
  appliedFilters: ManagerTicketFilterState;
  onApply: (next: ManagerTicketFilterState) => void;
  availableBranches: { id: string; name: string }[];
  availablePayrollPeriods: { id: string; label: string; status: "OPEN" | "LOCKED" }[];
}

const ALL_STATUSES: ManagerTicketStatus[] = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"];
const ALL_GROUPS: TicketRequestGroup[] = ["ABNORMAL", "MISSING_PUNCH", "ADHOC", "TRAVEL"];
const ALL_VIOLATIONS: ManagerViolationType[] = [
  "LATE_IN",
  "EARLY_OUT",
  "LATE_IN_EARLY_OUT",
  "LATE_OUT_OT",
  "MISSING_CHECK_IN",
  "MISSING_CHECK_OUT",
  "MISSING_CHECK_OUT_SYSTEM_CLOSED",
  "MISSING_BOTH",
  "SECURITY_GPS",
  "SECURITY_WIFI",
  "SECURITY_DEVICE",
  "ADHOC_SHIFT",
  "ADHOC_STANDARD_OVERLAP",
  "TRAVEL_TIME",
];

function toggleInArray<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

export default function TicketFilterBottomSheet({
  open,
  onClose,
  appliedFilters,
  onApply,
  availableBranches,
  availablePayrollPeriods,
}: TicketFilterBottomSheetProps) {
  const [draft, setDraft] = useState<ManagerTicketFilterState>(appliedFilters);

  useEffect(() => {
    if (open) {
      setDraft(appliedFilters);
    }
  }, [open, appliedFilters]);

  const handleReset = () => {
    setDraft({
      ...DEFAULT_MANAGER_FILTERS,
      searchQuery: appliedFilters.searchQuery,
      sortOrder: appliedFilters.sortOrder,
    });
  };

  const handleApply = () => {
    onApply(draft);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/50 backdrop-blur-[2px]">
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 320 }}
            className="w-full max-w-md bg-white rounded-t-3xl max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            {/* Drag handle + Header */}
            <div className="pt-2.5 pb-3 px-4 border-b border-slate-200 shrink-0">
              <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-3" />
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900 font-display">
                    Bộ lọc Ticket chấm công
                  </h2>
                  <p className="text-xs text-slate-500">
                    Lọc theo phạm vi chi nhánh, kỳ công, nhóm và loại vi phạm
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Đóng bộ lọc"
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable 9-filter body */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5 text-xs">
              {/* 1. Branch */}
              <section className="space-y-2">
                <label className="text-xs font-bold text-slate-800 block">
                  1. Chi nhánh (trong phạm vi quản lý)
                </label>
                <div className="flex flex-wrap gap-2">
                  {availableBranches.map((br) => {
                    const selected = draft.branchIds.includes(br.id);
                    return (
                      <button
                        key={br.id}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            branchIds: toggleInArray(prev.branchIds, br.id),
                          }))
                        }
                        className={cn(
                          "px-3 py-2 rounded-lg text-xs font-medium border transition-colors min-h-[38px] flex items-center gap-1.5",
                          selected
                            ? "bg-[#558BAD] text-white border-[#558BAD]"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        )}
                      >
                        {selected && <Check className="w-3.5 h-3.5" />}
                        <span>{br.name}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 2. Payroll Period */}
              <section className="space-y-2">
                <label className="text-xs font-bold text-slate-800 block">2. Kỳ công</label>
                <div className="space-y-1.5">
                  {availablePayrollPeriods.map((pp) => {
                    const selected = draft.payrollPeriodIds.includes(pp.id);
                    return (
                      <button
                        key={pp.id}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            payrollPeriodIds: toggleInArray(prev.payrollPeriodIds, pp.id),
                          }))
                        }
                        className={cn(
                          "w-full px-3 py-2.5 rounded-xl text-left border flex items-center justify-between transition-colors min-h-[42px]",
                          selected
                            ? "bg-[#F0F6FA] border-[#558BAD] text-slate-900 font-semibold"
                            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                        )}
                      >
                        <span>{pp.label}</span>
                        <span
                          className={cn(
                            "text-[11px] font-semibold",
                            pp.status === "OPEN" ? "text-emerald-700" : "text-red-600"
                          )}
                        >
                          {pp.status === "OPEN" ? "Đang mở" : "Đã khóa"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 3 & 4. Ticket Code & Employee Name/Code */}
              <section className="grid grid-cols-1 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-1.5">
                    3. Mã Ticket
                  </label>
                  <input
                    type="text"
                    value={draft.ticketCode}
                    onChange={(e) => setDraft((prev) => ({ ...prev, ticketCode: e.target.value }))}
                    placeholder="VD: TK-20261130-004"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#558BAD] outline-none text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-1.5">
                    4. Tên nhân viên / Mã nhân viên
                  </label>
                  <input
                    type="text"
                    value={draft.employeeQuery}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, employeeQuery: e.target.value }))
                    }
                    placeholder="VD: Nguyễn Ngọc Hân hoặc HMK-2024-101"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#558BAD] outline-none text-xs"
                  />
                </div>
              </section>

              {/* 5. Request Group */}
              <section className="space-y-2">
                <label className="text-xs font-bold text-slate-800 block">
                  5. Nhóm yêu cầu
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {ALL_GROUPS.map((grp) => {
                    const selected = draft.requestGroups.includes(grp);
                    return (
                      <button
                        key={grp}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            requestGroups: toggleInArray(prev.requestGroups, grp),
                          }))
                        }
                        className={cn(
                          "px-3 py-2.5 rounded-xl text-xs font-medium border text-left transition-colors min-h-[40px]",
                          selected
                            ? "bg-[#558BAD] text-white border-[#558BAD]"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        )}
                      >
                        {REQUEST_GROUP_META[grp].label}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 6. Ticket Status */}
              <section className="space-y-2">
                <label className="text-xs font-bold text-slate-800 block">
                  6. Trạng thái Ticket
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {ALL_STATUSES.map((st) => {
                    const selected = draft.statuses.includes(st);
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            statuses: toggleInArray(prev.statuses, st),
                          }))
                        }
                        className={cn(
                          "px-3 py-2.5 rounded-xl text-xs font-medium border text-left transition-colors min-h-[40px]",
                          selected
                            ? "bg-[#558BAD] text-white border-[#558BAD]"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        )}
                      >
                        {TICKET_STATUS_META[st].label}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 7. Violation Type */}
              <section className="space-y-2">
                <label className="text-xs font-bold text-slate-800 block">
                  7. Loại vi phạm / Ngoại lệ
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_VIOLATIONS.map((vt) => {
                    const selected = draft.violationTypes.includes(vt);
                    return (
                      <button
                        key={vt}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            violationTypes: toggleInArray(prev.violationTypes, vt),
                          }))
                        }
                        className={cn(
                          "px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors min-h-[34px]",
                          selected
                            ? "bg-[#558BAD] text-white border-[#558BAD]"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        )}
                      >
                        {VIOLATION_PRIMARY_LABELS[vt]}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 8. Reason Exists */}
              <section className="space-y-2">
                <label className="text-xs font-bold text-slate-800 block">
                  8. Giải trình nhân viên
                </label>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
                  {(
                    [
                      { value: "ALL", label: "Tất cả" },
                      { value: "HAS_REASON", label: "Có lý do" },
                      { value: "NO_REASON", label: "Chưa có" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, reasonExists: opt.value }))}
                      className={cn(
                        "py-2 rounded-lg text-xs font-semibold transition-colors min-h-[36px]",
                        draft.reasonExists === opt.value
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </section>

              {/* 9. Created Date Range */}
              <section className="space-y-2 pb-2">
                <label className="text-xs font-bold text-slate-800 block">
                  9. Khoảng ngày tạo Ticket
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <span className="text-[11px] text-slate-500 block mb-1">Từ ngày</span>
                    <input
                      type="date"
                      value={draft.createdDateFrom}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, createdDateFrom: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block mb-1">Đến ngày</span>
                    <input
                      type="date"
                      value={draft.createdDateTo}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, createdDateTo: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono"
                    />
                  </div>
                </div>
              </section>
            </div>

            {/* Sticky Sheet Actions */}
            <div className="p-4 border-t border-slate-200 bg-white grid grid-cols-2 gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleReset}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50"
              >
                <RotateCcw className="w-4 h-4" />
                Đặt lại
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] text-white text-sm font-bold flex items-center justify-center"
              >
                Áp dụng bộ lọc
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
