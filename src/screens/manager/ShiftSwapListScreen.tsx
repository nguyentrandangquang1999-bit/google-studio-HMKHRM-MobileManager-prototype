import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import { useMultiDomainApproval } from "@/context/MultiDomainApprovalContext";
import {
  countActiveShiftSwapFilters,
  DEFAULT_SHIFT_SWAP_FILTER,
  shiftSwapApprovalAdapter,
  type ShiftSwapListFilter,
} from "@/services/shiftSwapApprovalAdapter";
import {
  formatIsoDateToViDisplay,
  formatShiftDisplayParts,
  stripTechnicalIdsForOperationalCopy,
} from "@/lib/managerFilterUtils";
import type {
  ShiftInstancePublishState,
  ShiftSwapEligibilityState,
  ShiftSwapMode,
  ShiftSwapRequestStatus,
  SkillTagId,
} from "@/types/managerMultiDomainApproval";
import {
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

export function formatShiftSwapStatusVi(status: ShiftSwapRequestStatus): string {
  switch (status) {
    case "WAITING_PEER":
      return "Chờ đồng nghiệp";
    case "WAITING_MANAGER":
      return "Chờ quản lý duyệt";
    case "APPROVED":
      return "Đã duyệt";
    case "REJECTED":
      return "Đã từ chối";
    case "CANCELLED":
      return "Đã hủy";
    case "EXPIRED":
      return "Hết hạn";
    case "INVALIDATED_BY_LEAVE":
      return "Đóng do ca nghỉ phép";
  }
}

export function formatSwapEligibilityLabelVi(
  state: ShiftSwapEligibilityState
): string {
  switch (state) {
    case "ELIGIBLE":
      return "Đủ điều kiện";
    case "INELIGIBLE":
      return "Chưa đủ điều kiện";
    case "CONTRACT_UNVERIFIED":
      return "Chưa mở xử lý tự động";
  }
}

export function formatSwapModeVi(mode: ShiftSwapMode): string {
  return mode === "TWO_WAY_EXCHANGE" ? "Đổi ca 2 chiều" : "Nhường ca";
}

const SWAP_STATUS_OPTIONS: Array<{
  value: ShiftSwapRequestStatus;
  label: string;
}> = [
  { value: "WAITING_MANAGER", label: "Chờ quản lý duyệt" },
  { value: "WAITING_PEER", label: "Chờ đồng nghiệp" },
  { value: "APPROVED", label: "Đã duyệt" },
  { value: "REJECTED", label: "Đã từ chối" },
  { value: "CANCELLED", label: "Đã hủy" },
  { value: "EXPIRED", label: "Hết hạn" },
  { value: "INVALIDATED_BY_LEAVE", label: "Đóng do ca nghỉ phép" },
];

const SWAP_MODE_OPTIONS: Array<{ value: ShiftSwapMode; label: string }> = [
  { value: "ONE_WAY_TRANSFER", label: "Nhường ca" },
  { value: "TWO_WAY_EXCHANGE", label: "Đổi ca 2 chiều" },
];

const SHIFT_PUBLISH_OPTIONS: Array<{
  value: ShiftInstancePublishState;
  label: string;
}> = [
  { value: "PUBLISHED", label: "Đã phát hành" },
  { value: "PENDING_APPROVAL", label: "Chờ phát hành" },
];

export const ShiftSwapListScreen: React.FC = () => {
  const navigate = useNavigate();
  const { activePersona } = useManagerApproval();
  const {
    revision,
    shiftSwapFilter,
    setShiftSwapFilter,
    resetShiftSwapFilter,
    setLastScheduleSubModule,
  } = useMultiDomainApproval();
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  useEffect(() => {
    setLastScheduleSubModule("SHIFT_SWAP");
  }, [setLastScheduleSubModule]);

  const listResult = useMemo(() => {
    void revision;
    return shiftSwapApprovalAdapter.listShiftSwaps(
      activePersona,
      shiftSwapFilter
    );
  }, [activePersona, revision, shiftSwapFilter]);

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
  const activeFilterCount = countActiveShiftSwapFilters(shiftSwapFilter);

  const primaryFields: FilterFieldConfig<ShiftSwapListFilter>[] = [
    {
      kind: "TEXT",
      id: "sw-code",
      label: "Mã đổi ca",
      placeholder: "Nhập mã yêu cầu (VD: SW-2026-001)...",
      getValue: (f) => f.requestCodeQuery ?? "",
      setValue: (f, val) => ({ ...f, requestCodeQuery: val }),
    },
    {
      kind: "MULTI_CHIP",
      id: "sw-mode",
      label: "Loại yêu cầu",
      options: SWAP_MODE_OPTIONS,
      getValues: (f) => f.swapModes ?? [],
      setValues: (f, vals) => ({ ...f, swapModes: vals as ShiftSwapMode[] }),
    },
    {
      kind: "MULTI_CHIP",
      id: "sw-status",
      label: "Trạng thái yêu cầu",
      options: SWAP_STATUS_OPTIONS,
      getValues: (f) => f.statuses ?? [],
      setValues: (f, vals) => ({
        ...f,
        statuses: vals as ShiftSwapRequestStatus[],
        status: undefined,
      }),
    },
    {
      kind: "MULTI_CHIP",
      id: "sw-branch",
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
      kind: "MULTI_CHIP",
      id: "sw-skill",
      label: "Kỹ năng làm việc",
      options: filterOptions.skills,
      getValues: (f) => f.skillTagIds ?? [],
      setValues: (f, vals) => ({
        ...f,
        skillTagIds: vals as SkillTagId[],
      }),
    },
    {
      kind: "SEARCHABLE_MULTI_SELECT",
      id: "sw-shift",
      label: "Ca làm việc",
      searchPlaceholder: "Tìm tên ca, mã ca, ngày ca...",
      options: filterOptions.shifts,
      getValues: (f) => f.shiftInstanceIds ?? [],
      setValues: (f, vals) => ({ ...f, shiftInstanceIds: vals }),
    },
    {
      kind: "MULTI_CHIP",
      id: "sw-shift-state",
      label: "Trạng thái ca làm việc",
      options: SHIFT_PUBLISH_OPTIONS,
      getValues: (f) => f.shiftPublishStates ?? [],
      setValues: (f, vals) => ({
        ...f,
        shiftPublishStates: vals as ShiftInstancePublishState[],
      }),
    },
    {
      kind: "SEARCHABLE_MULTI_SELECT",
      id: "sw-requester",
      label: "Người nhường ca",
      searchPlaceholder: "Tìm tên hoặc mã nhân viên nhường ca...",
      options: filterOptions.requesters,
      getValues: (f) => f.requesterEmployeeIds ?? [],
      setValues: (f, vals) => ({ ...f, requesterEmployeeIds: vals }),
    },
    {
      kind: "SEARCHABLE_MULTI_SELECT",
      id: "sw-recipient",
      label: "Người nhận ca",
      searchPlaceholder: "Tìm tên hoặc mã nhân viên nhận ca...",
      options: filterOptions.recipients,
      getValues: (f) => f.recipientEmployeeIds ?? [],
      setValues: (f, vals) => ({ ...f, recipientEmployeeIds: vals }),
    },
    {
      kind: "DATE_RANGE",
      id: "sw-submitted-date",
      label: "Thời gian gửi",
      helperText: "Lọc theo ngày gửi yêu cầu đổi ca",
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
  if ((shiftSwapFilter.requestCodeQuery ?? "").trim()) {
    appliedChips.push({
      key: "code",
      label: `Mã: ${shiftSwapFilter.requestCodeQuery!.trim()}`,
      onRemove: () =>
        setShiftSwapFilter((prev) => ({ ...prev, requestCodeQuery: "" })),
    });
  }
  if ((shiftSwapFilter.swapModes?.length ?? 0) > 0) {
    appliedChips.push({
      key: "modes",
      label: `Loại: ${shiftSwapFilter
        .swapModes!.map((m) => formatSwapModeVi(m))
        .join(", ")}`,
      onRemove: () =>
        setShiftSwapFilter((prev) => ({ ...prev, swapModes: [] })),
    });
  }
  if ((shiftSwapFilter.statuses?.length ?? 0) > 0) {
    appliedChips.push({
      key: "statuses",
      label: `Trạng thái (${shiftSwapFilter.statuses!.length})`,
      onRemove: () => setShiftSwapFilter((prev) => ({ ...prev, statuses: [] })),
    });
  }
  if ((shiftSwapFilter.branchIds?.length ?? 0) > 0) {
    appliedChips.push({
      key: "branches",
      label: `Chi nhánh (${shiftSwapFilter.branchIds!.length})`,
      onRemove: () =>
        setShiftSwapFilter((prev) => ({ ...prev, branchIds: [] })),
    });
  }
  if ((shiftSwapFilter.skillTagIds?.length ?? 0) > 0) {
    appliedChips.push({
      key: "skills",
      label: `Kỹ năng (${shiftSwapFilter.skillTagIds!.length})`,
      onRemove: () =>
        setShiftSwapFilter((prev) => ({ ...prev, skillTagIds: [] })),
    });
  }
  if ((shiftSwapFilter.shiftInstanceIds?.length ?? 0) > 0) {
    appliedChips.push({
      key: "shifts",
      label: `Ca làm việc (${shiftSwapFilter.shiftInstanceIds!.length})`,
      onRemove: () =>
        setShiftSwapFilter((prev) => ({ ...prev, shiftInstanceIds: [] })),
    });
  }
  if ((shiftSwapFilter.shiftPublishStates?.length ?? 0) > 0) {
    appliedChips.push({
      key: "publish",
      label: `TT ca (${shiftSwapFilter.shiftPublishStates!.length})`,
      onRemove: () =>
        setShiftSwapFilter((prev) => ({ ...prev, shiftPublishStates: [] })),
    });
  }
  if ((shiftSwapFilter.requesterEmployeeIds?.length ?? 0) > 0) {
    appliedChips.push({
      key: "requesters",
      label: `Người nhường (${shiftSwapFilter.requesterEmployeeIds!.length})`,
      onRemove: () =>
        setShiftSwapFilter((prev) => ({ ...prev, requesterEmployeeIds: [] })),
    });
  }
  if ((shiftSwapFilter.recipientEmployeeIds?.length ?? 0) > 0) {
    appliedChips.push({
      key: "recipients",
      label: `Người nhận (${shiftSwapFilter.recipientEmployeeIds!.length})`,
      onRemove: () =>
        setShiftSwapFilter((prev) => ({ ...prev, recipientEmployeeIds: [] })),
    });
  }
  if (
    (shiftSwapFilter.submittedDateFrom ?? "").trim() ||
    (shiftSwapFilter.submittedDateTo ?? "").trim()
  ) {
    const fStr = formatIsoDateToViDisplay(shiftSwapFilter.submittedDateFrom);
    const tStr = formatIsoDateToViDisplay(shiftSwapFilter.submittedDateTo);
    appliedChips.push({
      key: "submitted",
      label: `Ngày gửi: ${fStr || "..."} → ${tStr || "..."}`,
      onRemove: () =>
        setShiftSwapFilter((prev) => ({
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
        <ScheduleSubModuleSwitcher activeSubModule="SHIFT_SWAP" />

        {/* Compact Search & Filter Sheet Trigger */}
        <CompactApprovalListToolbar
          searchQuery={shiftSwapFilter.searchQuery ?? ""}
          searchPlaceholder="Tìm mã đổi ca, người nhường / nhận ca..."
          onSearchChange={(val) =>
            setShiftSwapFilter((prev) => ({ ...prev, searchQuery: val }))
          }
          activeFilterCount={activeFilterCount}
          onOpenFilterSheet={() => setFilterSheetOpen(true)}
          visibleCount={items.length}
          totalScopedCount={counts.totalScoped}
          unitLabelVi="yêu cầu đổi ca"
          appliedChips={appliedChips}
          onClearAllFilters={resetShiftSwapFilter}
        />

        {/* Single-Column Mobile Request Cards (1 card per row — SW-LIST-01) */}
        {items.length === 0 ? (
          <ScopedListEmptyState
            totalScopedCount={counts.totalScoped}
            emptyScopeMessageVi="Hiện không có yêu cầu đổi ca nào trong các chi nhánh bạn quản lý."
            onClearAllFilters={resetShiftSwapFilter}
          />
        ) : (
          <div className="space-y-2.5">
            {items.map((item) => {
              const {
                request,
                shift,
                requester,
                recipient,
                eligibilityState,
                eligibilitySummaryVi,
              } = item;
              const statusColor =
                request.status === "WAITING_MANAGER"
                  ? "text-amber-700"
                  : request.status === "APPROVED"
                  ? "text-emerald-700"
                  : request.status === "REJECTED"
                  ? "text-rose-700"
                  : "text-slate-600";

              const shiftParts = formatShiftDisplayParts(shift);

              // Show concise blocker / special state only when material (without raw technical IDs like ASG-LV-03)
              const materialNotice =
                request.status === "WAITING_PEER"
                  ? {
                      tone: "text-slate-600",
                      text: "Đang chờ người nhận ca xác nhận đồng ý.",
                    }
                  : request.status === "WAITING_MANAGER" &&
                    eligibilityState !== "ELIGIBLE"
                  ? {
                      tone:
                        eligibilityState === "CONTRACT_UNVERIFIED"
                          ? "text-amber-700"
                          : "text-rose-700",
                      text: stripTechnicalIdsForOperationalCopy(
                        eligibilitySummaryVi
                      ),
                    }
                  : request.status === "INVALIDATED_BY_LEAVE" &&
                    request.autoCloseReasonVi
                  ? {
                      tone: "text-amber-700",
                      text: stripTechnicalIdsForOperationalCopy(
                        request.autoCloseReasonVi
                      ),
                    }
                  : null;

              return (
                <button
                  key={request.requestId}
                  type="button"
                  onClick={() =>
                    navigate(
                      `/manager/approvals/shift-swaps/${request.requestId}`
                    )
                  }
                  className="w-full text-left bg-white border border-slate-200 rounded-2xl p-4 hover:border-[#558BAD]/60 active:scale-[0.995] transition-all space-y-2.5"
                >
                  {/* 1. Request Code · Request Type vs Status */}
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 text-slate-500 min-w-0 tabular-nums">
                      <span className="font-bold text-slate-900">
                        {request.requestCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-600 truncate">
                        {formatSwapModeVi(request.swapMode)}
                      </span>
                    </div>
                    <span className={`font-semibold shrink-0 ${statusColor}`}>
                      {formatShiftSwapStatusVi(request.status)}
                    </span>
                  </div>

                  {/* 2. Readable Vertical Participant Block (Primary Subjects — full names without truncation) */}
                  <div className="bg-slate-50 rounded-xl px-3 py-2.5 space-y-1.5 text-xs">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-slate-500 shrink-0">
                        Người nhường ca
                      </span>
                      <span className="font-semibold text-slate-900 text-right break-words">
                        {requester.employeeName} ({requester.employeeCode})
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2 border-t border-slate-200/70 pt-1.5">
                      <span className="text-slate-500 shrink-0">
                        Người nhận ca
                      </span>
                      <span className="font-semibold text-slate-900 text-right break-words">
                        {recipient.employeeName} ({recipient.employeeCode})
                      </span>
                    </div>
                  </div>

                  {/* 3–5. Shift Name, Work Date + Time Range (rendered once), Branch & Skill */}
                  <div className="space-y-0.5 text-xs">
                    <h2 className="text-sm font-bold text-slate-900 leading-snug break-words">
                      {shiftParts.hasTemplateScheduleMismatch
                        ? shiftParts.rawShiftName
                        : shiftParts.cleanShiftName}
                    </h2>
                    <p className="text-slate-700 font-medium tabular-nums leading-snug">
                      {shift.businessWorkDate} · {shiftParts.actualTimeRange}
                    </p>
                    <p className="text-slate-500 leading-snug break-words">
                      {shift.branchName} · Vị trí:{" "}
                      <strong className="text-slate-800 font-semibold">
                        {request.transferredSkillLabelVi}
                      </strong>
                    </p>
                  </div>

                  {/* 6. Material Blocker or Special State (Only when applicable) */}
                  {materialNotice ? (
                    <p
                      className={`text-xs font-medium leading-snug line-clamp-2 ${materialNotice.tone}`}
                    >
                      {materialNotice.text}
                    </p>
                  ) : null}

                  {/* 7. Reason Preview (2-line clamp) */}
                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                    Lý do: {request.employeeReason}
                  </p>

                  {/* 8. Submission Timestamp & Disclosure Chevron */}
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

      <ManagerApprovalFilterSheet<ShiftSwapListFilter>
        open={filterSheetOpen}
        title="Bộ lọc Đổi ca"
        appliedFilter={shiftSwapFilter}
        defaultFilter={DEFAULT_SHIFT_SWAP_FILTER}
        primaryFields={primaryFields}
        countActiveFilters={countActiveShiftSwapFilters}
        scopeSessionKey={`${activePersona.id}:${activePersona.dataScope.allowedBranchIds.join(",")}`}
        preserveQuickSearchOnReset={(curr, base) => ({
          ...base,
          searchQuery: curr.searchQuery ?? "",
        })}
        previewMatchCount={(draft) => {
          const r = shiftSwapApprovalAdapter.listShiftSwaps(
            activePersona,
            draft
          );
          return r.ok ? r.data.items.length : 0;
        }}
        onApply={(committed) => {
          setShiftSwapFilter(committed);
          setFilterSheetOpen(false);
        }}
        onClose={() => setFilterSheetOpen(false)}
      />
    </div>
  );
};
