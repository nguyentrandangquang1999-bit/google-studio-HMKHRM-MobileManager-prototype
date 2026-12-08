import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Search,
  SlidersHorizontal,
  ArrowUpDown,
  X,
  Paperclip,
  MessageSquareText,
  Lock,
  Clock,
  ChevronRight,
  RotateCcw,
} from "lucide-react";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import TicketFilterBottomSheet from "@/components/manager/TicketFilterBottomSheet";
import { formatViolationPrimaryLabel } from "@/lib/managerPresentationLabels";
import {
  REQUEST_GROUP_META,
  TICKET_STATUS_META,
  type ManagerAttendanceTicket,
  type ManagerTicketSortOrder,
  type ManagerTicketStatus,
  type TicketRequestGroup,
} from "@/types/managerTicketApproval";
import { cn } from "@/lib/utils";

const STATUS_ORDER: ManagerTicketStatus[] = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"];
const GROUP_ORDER: TicketRequestGroup[] = ["ABNORMAL", "MISSING_PUNCH", "ADHOC", "TRAVEL"];

const SORT_LABELS: Record<ManagerTicketSortOrder, string> = {
  PENDING_NEWEST: "Chờ duyệt trước",
  NEWEST: "Mới nhất",
  OLDEST: "Cũ nhất",
};

/**
 * SCREEN M01 — Manager Attendance Ticket List ("Duyệt Ticket chấm công") — R1.1 Refinement
 * - Clear 3-tier hierarchy on every Ticket Card (Primary -> Secondary -> Supporting)
 *   preserving 100% of existing fields without removal.
 * - Sleeker vertical height for the 8 interactive summary filter buttons.
 */
export default function ManagerTicketList() {
  const navigate = useNavigate();
  const {
    activePersona,
    filters,
    setFilters,
    resetFilters,
    activeFilterCount,
    page,
    setPage,
    listResult,
  } = useManagerApproval();

  const [isFilterOpen, setIsFilterOpen] = useState(false);

  if (!listResult.ok) {
    return (
      <div className="p-4 space-y-3">
        <p className="text-sm font-bold text-red-700">{listResult.message}</p>
        <button
          type="button"
          onClick={() => navigate("/manager")}
          className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
        >
          Quay lại App Quản lý
        </button>
      </div>
    );
  }

  const {
    items,
    totalFilteredCount,
    totalScopedCount,
    hasMore,
    summary,
    availableBranches,
    availablePayrollPeriods,
  } = listResult.data;

  const toggleStatusFilter = (status: ManagerTicketStatus) => {
    setPage(1);
    setFilters((prev) => {
      const exists = prev.statuses.includes(status);
      return {
        ...prev,
        statuses: exists ? prev.statuses.filter((s) => s !== status) : [status],
      };
    });
  };

  const toggleGroupFilter = (group: TicketRequestGroup) => {
    setPage(1);
    setFilters((prev) => {
      const exists = prev.requestGroups.includes(group);
      return {
        ...prev,
        requestGroups: exists ? prev.requestGroups.filter((g) => g !== group) : [group],
      };
    });
  };

  const cycleSortOrder = () => {
    const order: ManagerTicketSortOrder[] = ["PENDING_NEWEST", "NEWEST", "OLDEST"];
    const nextIdx = (order.indexOf(filters.sortOrder) + 1) % order.length;
    setFilters((prev) => ({ ...prev, sortOrder: order[nextIdx] }));
  };

  const renderTicketCard = (ticket: ManagerAttendanceTicket) => {
    const st = TICKET_STATUS_META[ticket.status];
    const grp = REQUEST_GROUP_META[ticket.requestGroup];
    const violationTitle = formatViolationPrimaryLabel(
      ticket.violationType,
      ticket.violationLabel
    );

    const rawIn =
      ticket.rawAttendanceFacts.rawInStatus === "RECORDED" &&
      ticket.rawAttendanceFacts.rawActualInTime
        ? ticket.rawAttendanceFacts.rawActualInTime
        : "Thiếu vào";
    const rawOut =
      ticket.rawAttendanceFacts.rawOutStatus === "RECORDED" &&
      ticket.rawAttendanceFacts.rawActualOutTime
        ? ticket.rawAttendanceFacts.rawActualOutTime
        : ticket.rawAttendanceFacts.systemClosedAt
        ? "Thiếu ra (Tự đóng)"
        : "Thiếu ra";

    return (
      <button
        key={ticket.id}
        type="button"
        onClick={() => navigate(`/manager/approvals/tickets/${ticket.id}`)}
        className="w-full text-left bg-white border border-slate-200 hover:border-[#558BAD] rounded-2xl p-3 transition-all active:scale-[0.99] space-y-2"
      >
        {/* PRIMARY TIER: Violation Title + Full Status, followed by Employee & Branch */}
        <div className="space-y-0.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-[15px] font-bold text-slate-900 leading-snug break-words min-w-0">
              {violationTitle}
            </h3>
            <span
              className={cn(
                "shrink-0 px-2 py-0.5 rounded-md text-[11px] font-bold border whitespace-nowrap",
                st.bgClass,
                st.textClass,
                st.borderClass
              )}
            >
              {st.label}
            </span>
          </div>

          <div className="text-xs text-slate-700 leading-snug truncate">
            <span className="font-semibold text-slate-900">{ticket.employee.employeeName}</span>{" "}
            <span className="font-mono text-[11px] text-slate-500">
              ({ticket.employee.employeeCode})
            </span>
            <span className="text-slate-300 mx-1" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-600">{ticket.employee.branchName}</span>
          </div>
        </div>

        {/* SECONDARY TIER: Shift Schedule vs Actual In/Out (Flat hairline divider — no heavy nested padding) */}
        <div className="py-2 border-y border-slate-100 grid grid-cols-2 gap-2.5 text-[11px]">
          <div className="min-w-0">
            <span className="text-slate-500 block truncate">
              {ticket.attendance.shiftName} · {ticket.attendance.workDate}
            </span>
            <span className="font-mono font-semibold text-slate-800 tabular-nums flex items-center gap-1 mt-0.5 whitespace-nowrap">
              <Clock className="w-3 h-3 text-[#558BAD] shrink-0" />
              {ticket.attendance.scheduledStart}–{ticket.attendance.scheduledEnd}
            </span>
          </div>
          <div className="min-w-0">
            <span className="text-slate-500 block">Chấm công thực tế</span>
            <span className="font-mono font-bold text-slate-900 tabular-nums block truncate mt-0.5">
              {rawIn} / {rawOut}
            </span>
          </div>
        </div>

        {/* SUPPORTING TIER: Ticket ID & Created Time + Payroll Period & Indicators */}
        <div className="space-y-1 text-[11px] text-slate-500">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 truncate">
              <span className="font-mono font-medium text-slate-700">{ticket.ticketCode}</span>
              <span className="mx-1 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-mono tabular-nums">{ticket.createdAtDisplay}</span>
            </div>
            <span className="text-slate-600 font-medium shrink-0 whitespace-nowrap">
              {grp.shortLabel}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 min-w-0 truncate">
              <span className="whitespace-nowrap">{ticket.attendance.payrollPeriodLabel}</span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span
                className={cn(
                  "font-semibold whitespace-nowrap inline-flex items-center gap-0.5 shrink-0",
                  ticket.attendance.payrollPeriodStatus === "LOCKED"
                    ? "text-red-600"
                    : "text-emerald-700"
                )}
              >
                {ticket.attendance.payrollPeriodStatus === "LOCKED" && (
                  <Lock className="w-3 h-3" />
                )}
                {ticket.attendance.payrollPeriodStatus === "LOCKED" ? "Đã khóa" : "Đang mở"}
              </span>
              {ticket.attendance.shiftCode && (
                <>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-slate-500 truncate">
                    {ticket.attendance.shiftCode}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0 text-slate-500">
              {ticket.exceptionClaim.hasEmployeeReason && (
                <span title="Có giải trình nhân viên" className="inline-flex items-center">
                  <MessageSquareText className="w-3.5 h-3.5 text-[#558BAD]" />
                </span>
              )}
              {ticket.exceptionClaim.attachments.length > 0 && (
                <span
                  title={`${ticket.exceptionClaim.attachments.length} tệp bằng chứng`}
                  className="inline-flex items-center gap-0.5 font-mono text-[11px] text-[#446E8A] font-semibold tabular-nums"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  {ticket.exceptionClaim.attachments.length}
                </span>
              )}
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </div>
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="flex flex-col min-h-full bg-slate-50">
      {/* Compact Sticky Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 py-2 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => navigate("/manager")}
              aria-label="Quay lại App Quản lý"
              className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-base font-bold text-slate-900 font-display truncate">
                  Duyệt Ticket
                </h1>
                <span className="font-mono text-xs font-bold tabular-nums text-amber-700 shrink-0">
                  ({summary.byStatus.PENDING})
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {activePersona.dataScope.scopeSummaryLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsFilterOpen(true)}
            aria-label="Mở bộ lọc"
            className={cn(
              "min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors",
              activeFilterCount > 0
                ? "bg-[#558BAD] text-white border-[#558BAD]"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            )}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Lọc</span>
            {activeFilterCount > 0 && (
              <span className="font-mono font-bold tabular-nums">({activeFilterCount})</span>
            )}
          </button>
        </div>

        {/* Search Input + Sort Trigger */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filters.searchQuery}
              onChange={(e) => {
                setPage(1);
                setFilters((prev) => ({ ...prev, searchQuery: e.target.value }));
              }}
              placeholder="Tìm mã Ticket, nhân viên, chi nhánh..."
              className="w-full h-11 pl-9 pr-8 rounded-xl bg-slate-100/80 border border-slate-200/80 focus:bg-white focus:border-[#558BAD] outline-none text-xs text-slate-900 placeholder:text-slate-400"
            />
            {filters.searchQuery && (
              <button
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, searchQuery: "" }))}
                aria-label="Xóa tìm kiếm"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={cycleSortOrder}
            className="h-11 px-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-[11px] font-semibold flex items-center gap-1 shrink-0 whitespace-nowrap"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-[#558BAD]" />
            <span>{SORT_LABELS[filters.sortOrder]}</span>
          </button>
        </div>
      </header>

      <div className="p-3.5 space-y-2.5">
        {/* Compact Interactive Summary Bars (All 8 filters preserved with >=44px tap targets) */}
        <div className="space-y-1.5">
          {/* Status Filter Strip */}
          <section
            aria-label="Tổng hợp theo trạng thái"
            className="grid grid-cols-4 gap-1 bg-slate-200/60 p-1 rounded-xl"
          >
            {STATUS_ORDER.map((status) => {
              const meta = TICKET_STATUS_META[status];
              const active = filters.statuses.includes(status);
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => toggleStatusFilter(status)}
                  className={cn(
                    "rounded-lg py-1.5 px-1 text-center transition-all min-h-[44px] flex flex-col items-center justify-center",
                    active
                      ? "bg-[#558BAD] text-white shadow-xs"
                      : "bg-white text-slate-700 hover:bg-slate-50"
                  )}
                >
                  <span
                    className={cn(
                      "text-sm font-bold font-mono tabular-nums leading-none",
                      active ? "text-white" : meta.textClass
                    )}
                  >
                    {summary.byStatus[status]}
                  </span>
                  <span
                    className={cn(
                      "text-[10px] font-medium mt-1 whitespace-nowrap",
                      active ? "text-white/95" : "text-slate-600"
                    )}
                  >
                    {meta.shortLabel}
                  </span>
                </button>
              );
            })}
          </section>

          {/* Category Filter Strip */}
          <section
            aria-label="Tổng hợp theo nhóm yêu cầu"
            className="grid grid-cols-4 gap-1"
          >
            {GROUP_ORDER.map((grp) => {
              const meta = REQUEST_GROUP_META[grp];
              const active = filters.requestGroups.includes(grp);
              return (
                <button
                  key={grp}
                  type="button"
                  onClick={() => toggleGroupFilter(grp)}
                  className={cn(
                    "rounded-lg py-1.5 px-1 border text-center transition-all min-h-[44px] flex flex-col items-center justify-center gap-0.5",
                    active
                      ? "bg-slate-900 border-slate-900 text-white"
                      : "bg-white border-slate-200 text-slate-700 hover:border-slate-300"
                  )}
                >
                  <span
                    className={cn(
                      "text-xs font-bold font-mono tabular-nums leading-none",
                      active ? "text-white" : meta.accentText
                    )}
                  >
                    {summary.byGroup[grp]}
                  </span>
                  <span className="text-[10px] font-medium truncate max-w-full">
                    {meta.shortLabel}
                  </span>
                </button>
              );
            })}
          </section>
        </div>

        {/* Active Result Count & Quick Reset */}
        <div className="flex items-center justify-between text-xs text-slate-500 px-0.5">
          <span>
            Hiển thị <strong className="font-mono text-slate-900">{items.length}</strong> /{" "}
            <strong className="font-mono text-slate-900">{totalFilteredCount}</strong> Ticket
            {totalFilteredCount !== totalScopedCount && ` (phạm vi ${totalScopedCount})`}
          </span>
          {(activeFilterCount > 0 || filters.searchQuery) && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-semibold text-[#558BAD] hover:underline inline-flex items-center gap-1 min-h-[32px]"
            >
              <RotateCcw className="w-3 h-3" />
              Xóa lọc
            </button>
          )}
        </div>

        {/* Ticket Cards List */}
        {items.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
            <p className="text-sm font-bold text-slate-900">
              Không có Ticket nào phù hợp bộ lọc
            </p>
            <p className="text-xs text-slate-500 leading-relaxed">
              Thử thay đổi từ khóa tìm kiếm, đặt lại bộ lọc hoặc kiểm tra phạm vi chi nhánh đang
              chọn ({activePersona.dataScope.scopeSummaryLabel}).
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#558BAD] text-white text-xs font-bold"
            >
              Đặt lại bộ lọc
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {items.map(renderTicketCard)}

            {hasMore && (
              <button
                type="button"
                onClick={() => setPage(page + 1)}
                className="w-full min-h-[44px] py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-[#446E8A]"
              >
                Xem thêm Ticket ({totalFilteredCount - items.length} còn lại)
              </button>
            )}
          </div>
        )}
      </div>

      {/* SCREEN M02 — Filter Bottom Sheet */}
      <TicketFilterBottomSheet
        open={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        appliedFilters={filters}
        onApply={(next) => {
          setPage(1);
          setFilters(next);
        }}
        availableBranches={availableBranches}
        availablePayrollPeriods={availablePayrollPeriods}
      />
    </div>
  );
}
