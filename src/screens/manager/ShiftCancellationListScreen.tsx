import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import { useMultiDomainApproval } from "@/context/MultiDomainApprovalContext";
import {
  countActiveSrcFilters,
  DEFAULT_SRC_FILTER,
  MANDATORY_SRC_DISTINCTION_COPY_VI,
  shiftRegistrationCancellationAdapter,
  type SrcListFilter,
} from "@/services/shiftRegistrationCancellationAdapter";
import {
  formatIsoDateToViDisplay,
  formatShiftDisplayParts,
} from "@/lib/managerFilterUtils";
import type { SrcRequestStatus } from "@/types/managerMultiDomainApproval";
import {
  CollapsibleNeutralInfoCard,
  DomainAccessBlockedView,
  MultiDomainToastBanner,
  MultiDomainTopHeader,
} from "@/components/manager/MultiDomainSharedComponents";
import {
  CompactApprovalListToolbar,
  ManagerApprovalFilterSheet,
  ScopedListEmptyState,
  type AppliedFilterChip,
  type FilterFieldConfig,
} from "@/components/manager/ManagerApprovalFilterSheet";
import { ScheduleSubModuleSwitcher } from "@/screens/manager/ScheduleApprovalWorkspaceScreen";

export function formatSrcStatusVi(status: SrcRequestStatus): string {
  switch (status) {
    case "PENDING":
      return "Chờ duyệt";
    case "APPROVED":
      return "Đã duyệt hủy";
    case "REJECTED":
      return "Từ chối yêu cầu";
    case "WITHDRAWN":
      return "NV đã thu hồi";
    case "AUTO_REJECTED":
      return "Tự động đóng";
  }
}

const SRC_STATUS_OPTIONS: Array<{ value: SrcRequestStatus; label: string }> = [
  { value: "PENDING", label: "Chờ duyệt" },
  { value: "APPROVED", label: "Đã duyệt hủy" },
  { value: "REJECTED", label: "Từ chối yêu cầu" },
  { value: "WITHDRAWN", label: "NV đã thu hồi" },
  { value: "AUTO_REJECTED", label: "Tự động đóng" },
];

export const ShiftCancellationListScreen: React.FC = () => {
  const navigate = useNavigate();
  const { activePersona } = useManagerApproval();
  const {
    revision,
    srcFilter,
    setSrcFilter,
    resetSrcFilter,
    setLastScheduleSubModule,
  } = useMultiDomainApproval();
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  useEffect(() => {
    setLastScheduleSubModule("SRC");
  }, [setLastScheduleSubModule]);

  const listResult = useMemo(() => {
    void revision;
    return shiftRegistrationCancellationAdapter.listSrcRequests(
      activePersona,
      srcFilter
    );
  }, [activePersona, revision, srcFilter]);

  if (listResult.ok === false) {
    return (
      <DomainAccessBlockedView
        title="Phê duyệt lịch làm việc"
        message={listResult.message}
        backRoute="/manager"
      />
    );
  }

  const { items, counts, filterOptions } = listResult.data;
  const activeFilterCount = countActiveSrcFilters(srcFilter);

  const primaryFields: FilterFieldConfig<SrcListFilter>[] = [
    {
      kind: "TEXT",
      id: "src-code",
      label: "Mã yêu cầu hủy đăng ký ca",
      placeholder: "Nhập mã yêu cầu (VD: SRC-2026-001)...",
      getValue: (f) => f.requestCodeQuery ?? "",
      setValue: (f, val) => ({ ...f, requestCodeQuery: val }),
    },
    {
      kind: "MULTI_CHIP",
      id: "src-status",
      label: "Trạng thái yêu cầu",
      options: SRC_STATUS_OPTIONS,
      getValues: (f) => f.statuses ?? [],
      setValues: (f, vals) => ({
        ...f,
        statuses: vals as SrcRequestStatus[],
        status: undefined,
      }),
    },
    {
      kind: "MULTI_CHIP",
      id: "src-branch",
      label: "Chi nhánh",
      options: filterOptions.branches,
      getValues: (f) => f.branchIds ?? [],
      setValues: (f, vals) => ({
        ...f,
        branchIds: vals,
        branchId: undefined,
      }),
    },
    {
      kind: "SEARCHABLE_MULTI_SELECT",
      id: "src-employee",
      label: "Nhân viên gửi",
      searchPlaceholder: "Tìm tên hoặc mã nhân viên...",
      options: filterOptions.employees,
      getValues: (f) => f.employeeIds ?? [],
      setValues: (f, vals) => ({ ...f, employeeIds: vals }),
    },
    {
      kind: "TEXT",
      id: "src-reason",
      label: "Lý do hủy",
      placeholder: "Tìm theo nội dung lý do hủy đăng ký ca...",
      getValue: (f) => f.reasonQuery ?? "",
      setValue: (f, val) => ({ ...f, reasonQuery: val }),
    },
    {
      kind: "DATE_RANGE",
      id: "src-submitted-date",
      label: "Thời gian gửi",
      helperText: "Lọc theo ngày nhân viên gửi yêu cầu hủy đăng ký ca",
      getFrom: (f) => f.submittedDateFrom ?? "",
      getTo: (f) => f.submittedDateTo ?? "",
      setRange: (f, fromIso, toIso) => ({
        ...f,
        submittedDateFrom: fromIso,
        submittedDateTo: toIso,
      }),
    },
  ];

  const appliedChips: AppliedFilterChip[] = [];
  if ((srcFilter.requestCodeQuery ?? "").trim()) {
    appliedChips.push({
      key: "code",
      label: `Mã: ${srcFilter.requestCodeQuery!.trim()}`,
      onRemove: () =>
        setSrcFilter((prev) => ({ ...prev, requestCodeQuery: "" })),
    });
  }
  if ((srcFilter.statuses?.length ?? 0) > 0) {
    appliedChips.push({
      key: "statuses",
      label: `Trạng thái (${srcFilter.statuses!.length})`,
      onRemove: () => setSrcFilter((prev) => ({ ...prev, statuses: [] })),
    });
  }
  if ((srcFilter.branchIds?.length ?? 0) > 0) {
    appliedChips.push({
      key: "branches",
      label: `Chi nhánh (${srcFilter.branchIds!.length})`,
      onRemove: () => setSrcFilter((prev) => ({ ...prev, branchIds: [] })),
    });
  }
  if ((srcFilter.employeeIds?.length ?? 0) > 0) {
    appliedChips.push({
      key: "employees",
      label: `Nhân viên (${srcFilter.employeeIds!.length})`,
      onRemove: () => setSrcFilter((prev) => ({ ...prev, employeeIds: [] })),
    });
  }
  if ((srcFilter.reasonQuery ?? "").trim()) {
    appliedChips.push({
      key: "reason",
      label: `Lý do: ${srcFilter.reasonQuery!.trim()}`,
      onRemove: () => setSrcFilter((prev) => ({ ...prev, reasonQuery: "" })),
    });
  }
  if (
    (srcFilter.submittedDateFrom ?? "").trim() ||
    (srcFilter.submittedDateTo ?? "").trim()
  ) {
    const fStr = formatIsoDateToViDisplay(srcFilter.submittedDateFrom);
    const tStr = formatIsoDateToViDisplay(srcFilter.submittedDateTo);
    appliedChips.push({
      key: "submitted",
      label: `Ngày gửi: ${fStr || "..."} → ${tStr || "..."}`,
      onRemove: () =>
        setSrcFilter((prev) => ({
          ...prev,
          submittedDateFrom: "",
          submittedDateTo: "",
        })),
    });
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <MultiDomainTopHeader
        title="Phê duyệt lịch làm việc"
        backRoute="/manager"
      />
      <MultiDomainToastBanner />

      <div className="p-4 space-y-3">
        {/* Coherent Schedule Workspace Sub-Module Switcher */}
        <ScheduleSubModuleSwitcher activeSubModule="SRC" />

        {/* Collapsible Neutral Distinction Info Card (SRC-LIST-02) */}
        <CollapsibleNeutralInfoCard
          title="Về yêu cầu hủy đăng ký ca"
          bodyVi={`${MANDATORY_SRC_DISTINCTION_COPY_VI}.`}
        />

        {/* Compact Search & Filter Sheet Trigger */}
        <CompactApprovalListToolbar
          searchQuery={srcFilter.searchQuery ?? ""}
          searchPlaceholder="Tìm mã yêu cầu, nhân viên, ca làm việc..."
          onSearchChange={(val) =>
            setSrcFilter((prev) => ({ ...prev, searchQuery: val }))
          }
          activeFilterCount={activeFilterCount}
          onOpenFilterSheet={() => setFilterSheetOpen(true)}
          visibleCount={items.length}
          totalScopedCount={counts.totalScoped}
          unitLabelVi="yêu cầu hủy đăng ký ca"
          appliedChips={appliedChips}
          onClearAllFilters={resetSrcFilter}
        />

        {/* Single-Column Mobile Request Cards (1 card per row — SRC-LIST-01) */}
        {items.length === 0 ? (
          <ScopedListEmptyState
            totalScopedCount={counts.totalScoped}
            emptyScopeMessageVi="Hiện không có yêu cầu hủy đăng ký ca nào trong các chi nhánh bạn quản lý."
            onClearAllFilters={resetSrcFilter}
          />
        ) : (
          <div className="space-y-2.5">
            {items.map((item) => {
              const { request, shift, employee } = item;
              const shiftParts = formatShiftDisplayParts(shift);
              const statusColor =
                request.status === "PENDING"
                  ? "text-amber-700"
                  : request.status === "APPROVED"
                  ? "text-emerald-700"
                  : request.status === "REJECTED"
                  ? "text-rose-700"
                  : request.status === "WITHDRAWN"
                  ? "text-indigo-700"
                  : "text-slate-600";

              return (
                <button
                  key={request.requestId}
                  type="button"
                  onClick={() =>
                    navigate(
                      `/manager/approvals/shift-cancellations/${request.requestId}`
                    )
                  }
                  className="w-full text-left bg-white border border-slate-200 rounded-2xl p-4 hover:border-[#558BAD]/60 active:scale-[0.995] transition-all space-y-2.5"
                >
                  {/* 1. Request Code vs Distinct 5-State Status */}
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-900 tabular-nums">
                      {request.requestCode}
                    </span>
                    <span className={`font-semibold shrink-0 ${statusColor}`}>
                      {formatSrcStatusVi(request.status)}
                    </span>
                  </div>

                  {/* 2. Employee Name + Code (full wrap, never truncated) */}
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 leading-snug break-words">
                      {employee.employeeName} ({employee.employeeCode})
                    </h2>
                  </div>

                  {/* 3–5. Shift Name, Work Date + Time Range (rendered once), Branch & Skill */}
                  <div className="bg-slate-50 rounded-xl px-3 py-2.5 text-xs space-y-1 tabular-nums">
                    <p className="font-semibold text-slate-900 break-words">
                      {shiftParts.hasTemplateScheduleMismatch
                        ? `Tên ca mẫu: ${shiftParts.rawShiftName}`
                        : shiftParts.cleanShiftName}
                    </p>
                    <p className="text-slate-700 font-medium">
                      {shiftParts.hasTemplateScheduleMismatch
                        ? `Khung giờ làm việc: ${shift.businessWorkDate} · ${shiftParts.actualTimeRange}`
                        : `${shift.businessWorkDate} · ${shiftParts.actualTimeRange}`}
                    </p>
                    <p className="text-slate-600 break-words">
                      {shift.branchName} · Vị trí đăng ký:{" "}
                      <strong className="text-slate-800 font-semibold">
                        {request.requestedSkillLabelVi}
                      </strong>
                    </p>
                  </div>

                  {/* 7. Reason Preview (2-line clamp) */}
                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                    Lý do: {request.employeeReason}
                  </p>

                  {/* 8. Submission Time & Disclosure Chevron */}
                  <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-500">
                    <span className="tabular-nums">
                      Gửi lúc: {request.submittedAtDisplay}
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <ManagerApprovalFilterSheet<SrcListFilter>
        open={filterSheetOpen}
        title="Bộ lọc Hủy đăng ký ca"
        appliedFilter={srcFilter}
        defaultFilter={DEFAULT_SRC_FILTER}
        primaryFields={primaryFields}
        countActiveFilters={countActiveSrcFilters}
        scopeSessionKey={`${activePersona.id}:${activePersona.dataScope.allowedBranchIds.join(",")}`}
        preserveQuickSearchOnReset={(curr, base) => ({
          ...base,
          searchQuery: curr.searchQuery ?? "",
        })}
        previewMatchCount={(draft) => {
          const r = shiftRegistrationCancellationAdapter.listSrcRequests(
            activePersona,
            draft
          );
          return r.ok ? r.data.items.length : 0;
        }}
        onApply={(committed) => {
          setSrcFilter(committed);
          setFilterSheetOpen(false);
        }}
        onClose={() => setFilterSheetOpen(false)}
      />
    </div>
  );
};
