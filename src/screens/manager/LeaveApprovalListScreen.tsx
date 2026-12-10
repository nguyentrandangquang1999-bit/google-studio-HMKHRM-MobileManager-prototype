import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import { useMultiDomainApproval } from "@/context/MultiDomainApprovalContext";
import {
  countActiveLeaveCancelFilters,
  countActiveLeaveFilters,
  DEFAULT_LEAVE_CANCEL_FILTER,
  DEFAULT_LEAVE_FILTER,
  leaveApprovalAdapter,
  type LeaveCancelListFilter,
  type LeaveFilterCategoryKey,
  type LeaveListFilter,
} from "@/services/leaveApprovalAdapter";
import { formatThousandthsToDaysVi } from "@/services/multiDomainApprovalStore";
import {
  canViewAnyLeaveWorkspace,
  canViewLeaveCancelSubModule,
  canViewLeaveSubModule,
  formatIsoDateToViDisplay,
  formatShiftDisplayParts,
} from "@/lib/managerFilterUtils";
import type {
  CanonicalLeaveType,
  LeaveCancelRequestStatus,
  LeaveRequestStatus,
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
  type CollapsibleFilterSectionConfig,
  type FilterFieldConfig,
} from "@/components/manager/ManagerApprovalFilterSheet";

export function formatLeaveStatusVi(status: LeaveRequestStatus): string {
  switch (status) {
    case "DRAFT":
      return "Nháp";
    case "PENDING":
      return "Chờ duyệt";
    case "APPROVED":
      return "Đã duyệt";
    case "REJECTED":
      return "Từ chối";
    case "CANCELLED":
      return "Đã hủy";
    case "AUTO_REJECTED":
      return "Tự động đóng";
  }
}

export function formatLeaveCancelStatusVi(
  status: LeaveCancelRequestStatus
): string {
  switch (status) {
    case "PENDING":
      return "Chờ duyệt";
    case "APPROVED":
      return "Đã duyệt hủy phép";
    case "REJECTED":
      return "Từ chối hủy phép";
    case "AUTO_REJECTED":
      return "Tự động đóng";
  }
}

const LEAVE_CATEGORY_OPTIONS: Array<{
  value: LeaveFilterCategoryKey;
  label: string;
}> = [
  { value: "ANNUAL_LEAVE", label: "Nghỉ phép năm" },
  { value: "UNPAID", label: "Nghỉ không lương" },
  { value: "HISTORICAL_MULTI_SHIFT", label: "Đơn nhiều ca lịch sử" },
  { value: "LINKED_MISSING_BOTH", label: "Bản ghi liên kết chấm công" },
];

const LEAVE_STATUS_OPTIONS: Array<{
  value: LeaveRequestStatus;
  label: string;
}> = [
  { value: "PENDING", label: "Chờ duyệt" },
  { value: "APPROVED", label: "Đã duyệt" },
  { value: "REJECTED", label: "Từ chối" },
  { value: "CANCELLED", label: "Đã hủy" },
  { value: "AUTO_REJECTED", label: "Tự động đóng" },
];

const LEAVE_CANCEL_STATUS_OPTIONS: Array<{
  value: LeaveCancelRequestStatus;
  label: string;
}> = [
  { value: "PENDING", label: "Chờ duyệt" },
  { value: "APPROVED", label: "Đã duyệt hủy phép" },
  { value: "REJECTED", label: "Từ chối hủy phép" },
  { value: "AUTO_REJECTED", label: "Tự động đóng" },
];

const TARGET_LEAVE_TYPE_OPTIONS: Array<{
  value: CanonicalLeaveType;
  label: string;
}> = [
  { value: "ANNUAL_LEAVE", label: "Nghỉ phép năm" },
  { value: "UNPAID", label: "Nghỉ không lương" },
];

const TARGET_LEAVE_STATUS_OPTIONS: Array<{
  value: LeaveRequestStatus;
  label: string;
}> = [
  { value: "APPROVED", label: "Đã duyệt" },
  { value: "CANCELLED", label: "Đã hủy" },
  { value: "PENDING", label: "Chờ duyệt" },
  { value: "REJECTED", label: "Từ chối" },
];

export const LeaveApprovalListScreen: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { activePersona } = useManagerApproval();
  const {
    revision,
    scopedCounters,
    leaveFilter,
    setLeaveFilter,
    resetLeaveFilter,
    leaveCancelFilter,
    setLeaveCancelFilter,
    resetLeaveCancelFilter,
    setLastLeaveSubModule,
  } = useMultiDomainApproval();

  const canViewLeave = canViewLeaveSubModule(activePersona.permission);
  const canViewLeaveCancel = canViewLeaveCancelSubModule(
    activePersona.permission
  );

  const isCancelRoute = location.pathname.includes("leave-cancellations");
  const activeSubTab: "LEAVE" | "LEAVE_CANCEL" = isCancelRoute
    ? "LEAVE_CANCEL"
    : "LEAVE";

  const [leaveSheetOpen, setLeaveSheetOpen] = useState(false);
  const [cancelSheetOpen, setCancelSheetOpen] = useState(false);

  useEffect(() => {
    if (
      (activeSubTab === "LEAVE" && canViewLeave) ||
      (activeSubTab === "LEAVE_CANCEL" && canViewLeaveCancel)
    ) {
      setLastLeaveSubModule(activeSubTab);
    }
  }, [activeSubTab, canViewLeave, canViewLeaveCancel, setLastLeaveSubModule]);

  const leaveRes = useMemo(() => {
    void revision;
    if (!canViewLeave) return null;
    return leaveApprovalAdapter.listLeaveRequests(activePersona, leaveFilter);
  }, [activePersona, canViewLeave, leaveFilter, revision]);

  const cancelRes = useMemo(() => {
    void revision;
    if (!canViewLeaveCancel) return null;
    return leaveApprovalAdapter.listLeaveCancelRequests(
      activePersona,
      leaveCancelFilter
    );
  }, [activePersona, canViewLeaveCancel, leaveCancelFilter, revision]);

  if (!canViewAnyLeaveWorkspace(activePersona.permission)) {
    return (
      <DomainAccessBlockedView
        title="Phê duyệt nghỉ phép"
        message="Tài khoản không có quyền truy cập chức năng Duyệt đơn nghỉ phép hoặc Đơn hủy nghỉ phép."
        backRoute="/manager"
      />
    );
  }

  if (activeSubTab === "LEAVE" && !canViewLeave) {
    return (
      <DomainAccessBlockedView
        title="Duyệt đơn nghỉ phép"
        message="Tài khoản không có quyền xem danh sách Đơn nghỉ phép."
        backRoute={
          canViewLeaveCancel
            ? "/manager/approvals/leave-cancellations"
            : "/manager"
        }
      />
    );
  }

  if (activeSubTab === "LEAVE_CANCEL" && !canViewLeaveCancel) {
    return (
      <DomainAccessBlockedView
        title="Duyệt đơn hủy nghỉ phép"
        message="Tài khoản không có quyền xem danh sách Đơn hủy nghỉ phép."
        backRoute={canViewLeave ? "/manager/approvals/leaves" : "/manager"}
      />
    );
  }

  if (activeSubTab === "LEAVE" && leaveRes && leaveRes.ok === false) {
    return (
      <DomainAccessBlockedView
        title="Phê duyệt nghỉ phép"
        message={leaveRes.message}
        backRoute="/manager"
      />
    );
  }

  if (activeSubTab === "LEAVE_CANCEL" && cancelRes && cancelRes.ok === false) {
    return (
      <DomainAccessBlockedView
        title="Phê duyệt nghỉ phép"
        message={cancelRes.message}
        backRoute="/manager"
      />
    );
  }

  // =========================================================================
  // CONTEXT-AWARE FILTER SCHEMA A — ĐƠN NGHỈ PHÉP (§29)
  // =========================================================================
  const leaveData = leaveRes && leaveRes.ok ? leaveRes.data : null;
  const leaveActiveFilterCount = countActiveLeaveFilters(leaveFilter);

  const leavePrimaryFields: FilterFieldConfig<LeaveListFilter>[] = [
    {
      kind: "TEXT",
      id: "lv-code",
      label: "Mã đơn nghỉ phép",
      placeholder: "Nhập mã đơn nghỉ phép (VD: LV-2026-001)...",
      getValue: (f) => f.requestCodeQuery ?? "",
      setValue: (f, val) => ({ ...f, requestCodeQuery: val }),
    },
    {
      kind: "MULTI_CHIP",
      id: "lv-type",
      label: "Loại nghỉ / Loại yêu cầu",
      options: LEAVE_CATEGORY_OPTIONS,
      getValues: (f) => f.leaveCategoryKeys ?? [],
      setValues: (f, vals) => ({
        ...f,
        leaveCategoryKeys: vals as LeaveFilterCategoryKey[],
        leaveType: undefined,
      }),
    },
    {
      kind: "MULTI_CHIP",
      id: "lv-status",
      label: "Trạng thái đơn nghỉ phép",
      options: LEAVE_STATUS_OPTIONS,
      getValues: (f) => f.statuses ?? [],
      setValues: (f, vals) => ({
        ...f,
        statuses: vals as LeaveRequestStatus[],
        status: undefined,
      }),
    },
    {
      kind: "MULTI_CHIP",
      id: "lv-branch",
      label: "Chi nhánh",
      options: leaveData?.filterOptions.branches ?? [],
      getValues: (f) => f.branchIds ?? [],
      setValues: (f, vals) => ({
        ...f,
        branchIds: vals,
        branchId: undefined,
      }),
    },
    {
      kind: "SEARCHABLE_MULTI_SELECT",
      id: "lv-employee",
      label: "Nhân viên",
      searchPlaceholder: "Tìm tên hoặc mã nhân viên...",
      options: leaveData?.filterOptions.employees ?? [],
      getValues: (f) => f.employeeIds ?? [],
      setValues: (f, vals) => ({ ...f, employeeIds: vals }),
    },
    {
      kind: "DATE_RANGE",
      id: "lv-workdate",
      label: "Ngày nghỉ",
      helperText: "Lọc theo ngày công của ca xin nghỉ phép",
      getFrom: (f) => f.workDateFrom ?? "",
      getTo: (f) => f.workDateTo ?? "",
      setRange: (f, fromIso, toIso) => ({
        ...f,
        workDateFrom: fromIso,
        workDateTo: toIso,
      }),
    },
    {
      kind: "DATE_RANGE",
      id: "lv-submitted",
      label: "Thời gian gửi đơn nghỉ phép",
      helperText: "Lọc theo ngày gửi đơn nghỉ phép",
      getFrom: (f) => f.submittedDateFrom ?? "",
      getTo: (f) => f.submittedDateTo ?? "",
      setRange: (f, fromIso, toIso) => ({
        ...f,
        submittedDateFrom: fromIso,
        submittedDateTo: toIso,
      }),
    },
    {
      kind: "TEXT",
      id: "lv-reason",
      label: "Lý do nghỉ phép",
      placeholder: "Tìm theo nội dung lý do nghỉ phép...",
      getValue: (f) => f.reasonQuery ?? "",
      setValue: (f, val) => ({ ...f, reasonQuery: val }),
    },
  ];

  const leaveCollapsibleSections: CollapsibleFilterSectionConfig<LeaveListFilter>[] =
    [
      {
        id: "lv-related-cancel",
        title: "Thông tin liên quan",
        subtitle: "Lọc theo đơn hủy nghỉ phép liên kết (nếu có)",
        fields: [
          {
            kind: "TEXT",
            id: "lv-rel-cancel-code",
            label: "Mã đơn hủy nghỉ phép liên kết",
            placeholder: "Nhập mã đơn hủy (VD: LVC-2026-001)...",
            getValue: (f) => f.relatedCancelCodeQuery ?? "",
            setValue: (f, val) => ({ ...f, relatedCancelCodeQuery: val }),
          },
          {
            kind: "MULTI_CHIP",
            id: "lv-rel-cancel-status",
            label: "Trạng thái đơn hủy liên kết",
            options: LEAVE_CANCEL_STATUS_OPTIONS,
            getValues: (f) => f.relatedCancelStatuses ?? [],
            setValues: (f, vals) => ({
              ...f,
              relatedCancelStatuses: vals as LeaveCancelRequestStatus[],
            }),
          },
        ],
      },
    ];

  const leaveAppliedChips: AppliedFilterChip[] = [];
  if ((leaveFilter.requestCodeQuery ?? "").trim()) {
    leaveAppliedChips.push({
      key: "lv-code",
      label: `Mã đơn: ${leaveFilter.requestCodeQuery!.trim()}`,
      onRemove: () =>
        setLeaveFilter((prev) => ({ ...prev, requestCodeQuery: "" })),
    });
  }
  if ((leaveFilter.leaveCategoryKeys?.length ?? 0) > 0) {
    leaveAppliedChips.push({
      key: "lv-type",
      label: `Loại nghỉ (${leaveFilter.leaveCategoryKeys!.length})`,
      onRemove: () =>
        setLeaveFilter((prev) => ({ ...prev, leaveCategoryKeys: [] })),
    });
  }
  if ((leaveFilter.statuses?.length ?? 0) > 0) {
    leaveAppliedChips.push({
      key: "lv-status",
      label: `Trạng thái (${leaveFilter.statuses!.length})`,
      onRemove: () => setLeaveFilter((prev) => ({ ...prev, statuses: [] })),
    });
  }
  if ((leaveFilter.branchIds?.length ?? 0) > 0) {
    leaveAppliedChips.push({
      key: "lv-branch",
      label: `Chi nhánh (${leaveFilter.branchIds!.length})`,
      onRemove: () => setLeaveFilter((prev) => ({ ...prev, branchIds: [] })),
    });
  }
  if ((leaveFilter.employeeIds?.length ?? 0) > 0) {
    leaveAppliedChips.push({
      key: "lv-emp",
      label: `Nhân viên (${leaveFilter.employeeIds!.length})`,
      onRemove: () => setLeaveFilter((prev) => ({ ...prev, employeeIds: [] })),
    });
  }
  if (
    (leaveFilter.workDateFrom ?? "").trim() ||
    (leaveFilter.workDateTo ?? "").trim()
  ) {
    leaveAppliedChips.push({
      key: "lv-work",
      label: `Ngày nghỉ: ${
        formatIsoDateToViDisplay(leaveFilter.workDateFrom) || "..."
      } → ${formatIsoDateToViDisplay(leaveFilter.workDateTo) || "..."}`,
      onRemove: () =>
        setLeaveFilter((prev) => ({
          ...prev,
          workDateFrom: "",
          workDateTo: "",
        })),
    });
  }
  if (
    (leaveFilter.submittedDateFrom ?? "").trim() ||
    (leaveFilter.submittedDateTo ?? "").trim()
  ) {
    leaveAppliedChips.push({
      key: "lv-sub",
      label: `Ngày gửi: ${
        formatIsoDateToViDisplay(leaveFilter.submittedDateFrom) || "..."
      } → ${formatIsoDateToViDisplay(leaveFilter.submittedDateTo) || "..."}`,
      onRemove: () =>
        setLeaveFilter((prev) => ({
          ...prev,
          submittedDateFrom: "",
          submittedDateTo: "",
        })),
    });
  }
  if ((leaveFilter.reasonQuery ?? "").trim()) {
    leaveAppliedChips.push({
      key: "lv-reason",
      label: `Lý do: ${leaveFilter.reasonQuery!.trim()}`,
      onRemove: () => setLeaveFilter((prev) => ({ ...prev, reasonQuery: "" })),
    });
  }
  if ((leaveFilter.relatedCancelCodeQuery ?? "").trim()) {
    leaveAppliedChips.push({
      key: "lv-rel-code",
      label: `Đơn hủy LK: ${leaveFilter.relatedCancelCodeQuery!.trim()}`,
      onRemove: () =>
        setLeaveFilter((prev) => ({ ...prev, relatedCancelCodeQuery: "" })),
    });
  }
  if ((leaveFilter.relatedCancelStatuses?.length ?? 0) > 0) {
    leaveAppliedChips.push({
      key: "lv-rel-st",
      label: `TT đơn hủy LK (${leaveFilter.relatedCancelStatuses!.length})`,
      onRemove: () =>
        setLeaveFilter((prev) => ({ ...prev, relatedCancelStatuses: [] })),
    });
  }

  // =========================================================================
  // CONTEXT-AWARE FILTER SCHEMA B — ĐƠN HỦY NGHỈ PHÉP (§30)
  // =========================================================================
  const cancelData = cancelRes && cancelRes.ok ? cancelRes.data : null;
  const cancelActiveFilterCount =
    countActiveLeaveCancelFilters(leaveCancelFilter);

  const cancelPrimaryFields: FilterFieldConfig<LeaveCancelListFilter>[] = [
    {
      kind: "TEXT",
      id: "lvc-code",
      label: "Mã đơn hủy nghỉ phép",
      placeholder: "Nhập mã đơn hủy (VD: LVC-2026-001)...",
      getValue: (f) => f.cancelRequestCodeQuery ?? "",
      setValue: (f, val) => ({ ...f, cancelRequestCodeQuery: val }),
    },
    {
      kind: "MULTI_CHIP",
      id: "lvc-status",
      label: "Trạng thái đơn hủy nghỉ phép",
      options: LEAVE_CANCEL_STATUS_OPTIONS,
      getValues: (f) => f.statuses ?? [],
      setValues: (f, vals) => ({
        ...f,
        statuses: vals as LeaveCancelRequestStatus[],
        status: undefined,
      }),
    },
    {
      kind: "MULTI_CHIP",
      id: "lvc-branch",
      label: "Chi nhánh",
      options: cancelData?.filterOptions.branches ?? [],
      getValues: (f) => f.branchIds ?? [],
      setValues: (f, vals) => ({
        ...f,
        branchIds: vals,
        branchId: undefined,
      }),
    },
    {
      kind: "SEARCHABLE_MULTI_SELECT",
      id: "lvc-employee",
      label: "Nhân viên",
      searchPlaceholder: "Tìm tên hoặc mã nhân viên...",
      options: cancelData?.filterOptions.employees ?? [],
      getValues: (f) => f.employeeIds ?? [],
      setValues: (f, vals) => ({ ...f, employeeIds: vals }),
    },
    {
      kind: "DATE_RANGE",
      id: "lvc-submitted",
      label: "Thời gian gửi đơn hủy nghỉ phép",
      helperText: "Lọc theo ngày nhân viên gửi đơn hủy nghỉ phép",
      getFrom: (f) => f.submittedDateFrom ?? "",
      getTo: (f) => f.submittedDateTo ?? "",
      setRange: (f, fromIso, toIso) => ({
        ...f,
        submittedDateFrom: fromIso,
        submittedDateTo: toIso,
      }),
    },
    {
      kind: "TEXT",
      id: "lvc-reason",
      label: "Lý do hủy nghỉ phép",
      placeholder: "Tìm theo nội dung lý do xin hủy phép...",
      getValue: (f) => f.cancelReasonQuery ?? "",
      setValue: (f, val) => ({ ...f, cancelReasonQuery: val }),
    },
  ];

  const cancelCollapsibleSections: CollapsibleFilterSectionConfig<LeaveCancelListFilter>[] =
    [
      {
        id: "lvc-target-leave",
        title: "Thông tin đơn nghỉ phép gốc",
        subtitle: "Lọc theo mã, ngày gửi, loại nghỉ, trạng thái và lý do đơn gốc",
        fields: [
          {
            kind: "TEXT",
            id: "lvc-target-code",
            label: "Mã đơn nghỉ phép gốc",
            placeholder: "Nhập mã đơn nghỉ gốc (VD: LV-2026-T01)...",
            getValue: (f) => f.targetLeaveCodeQuery ?? "",
            setValue: (f, val) => ({ ...f, targetLeaveCodeQuery: val }),
          },
          {
            kind: "DATE_RANGE",
            id: "lvc-target-submitted",
            label: "Thời gian gửi đơn nghỉ phép gốc",
            helperText: "Lọc theo thời điểm gửi của đơn nghỉ phép gốc",
            getFrom: (f) => f.targetLeaveSubmittedDateFrom ?? "",
            getTo: (f) => f.targetLeaveSubmittedDateTo ?? "",
            setRange: (f, fromIso, toIso) => ({
              ...f,
              targetLeaveSubmittedDateFrom: fromIso,
              targetLeaveSubmittedDateTo: toIso,
            }),
          },
          {
            kind: "MULTI_CHIP",
            id: "lvc-target-type",
            label: "Loại nghỉ gốc",
            options: TARGET_LEAVE_TYPE_OPTIONS,
            getValues: (f) => f.targetLeaveTypes ?? [],
            setValues: (f, vals) => ({
              ...f,
              targetLeaveTypes: vals as CanonicalLeaveType[],
            }),
          },
          {
            kind: "MULTI_CHIP",
            id: "lvc-target-status",
            label: "Trạng thái đơn nghỉ phép gốc",
            options: TARGET_LEAVE_STATUS_OPTIONS,
            getValues: (f) => f.targetLeaveStatuses ?? [],
            setValues: (f, vals) => ({
              ...f,
              targetLeaveStatuses: vals as LeaveRequestStatus[],
            }),
          },
          {
            kind: "TEXT",
            id: "lvc-target-reason",
            label: "Lý do nghỉ phép gốc",
            placeholder: "Tìm theo lý do của đơn nghỉ phép gốc...",
            getValue: (f) => f.targetLeaveReasonQuery ?? "",
            setValue: (f, val) => ({ ...f, targetLeaveReasonQuery: val }),
          },
        ],
      },
    ];

  const cancelAppliedChips: AppliedFilterChip[] = [];
  if ((leaveCancelFilter.cancelRequestCodeQuery ?? "").trim()) {
    cancelAppliedChips.push({
      key: "lvc-code",
      label: `Mã đơn hủy: ${leaveCancelFilter.cancelRequestCodeQuery!.trim()}`,
      onRemove: () =>
        setLeaveCancelFilter((prev) => ({
          ...prev,
          cancelRequestCodeQuery: "",
        })),
    });
  }
  if ((leaveCancelFilter.statuses?.length ?? 0) > 0) {
    cancelAppliedChips.push({
      key: "lvc-st",
      label: `Trạng thái (${leaveCancelFilter.statuses!.length})`,
      onRemove: () =>
        setLeaveCancelFilter((prev) => ({ ...prev, statuses: [] })),
    });
  }
  if ((leaveCancelFilter.branchIds?.length ?? 0) > 0) {
    cancelAppliedChips.push({
      key: "lvc-br",
      label: `Chi nhánh (${leaveCancelFilter.branchIds!.length})`,
      onRemove: () =>
        setLeaveCancelFilter((prev) => ({ ...prev, branchIds: [] })),
    });
  }
  if ((leaveCancelFilter.employeeIds?.length ?? 0) > 0) {
    cancelAppliedChips.push({
      key: "lvc-emp",
      label: `Nhân viên (${leaveCancelFilter.employeeIds!.length})`,
      onRemove: () =>
        setLeaveCancelFilter((prev) => ({ ...prev, employeeIds: [] })),
    });
  }
  if (
    (leaveCancelFilter.submittedDateFrom ?? "").trim() ||
    (leaveCancelFilter.submittedDateTo ?? "").trim()
  ) {
    cancelAppliedChips.push({
      key: "lvc-sub",
      label: `Ngày gửi hủy: ${
        formatIsoDateToViDisplay(leaveCancelFilter.submittedDateFrom) || "..."
      } → ${
        formatIsoDateToViDisplay(leaveCancelFilter.submittedDateTo) || "..."
      }`,
      onRemove: () =>
        setLeaveCancelFilter((prev) => ({
          ...prev,
          submittedDateFrom: "",
          submittedDateTo: "",
        })),
    });
  }
  if ((leaveCancelFilter.cancelReasonQuery ?? "").trim()) {
    cancelAppliedChips.push({
      key: "lvc-reason",
      label: `Lý do hủy: ${leaveCancelFilter.cancelReasonQuery!.trim()}`,
      onRemove: () =>
        setLeaveCancelFilter((prev) => ({ ...prev, cancelReasonQuery: "" })),
    });
  }
  if ((leaveCancelFilter.targetLeaveCodeQuery ?? "").trim()) {
    cancelAppliedChips.push({
      key: "lvc-tcode",
      label: `Đơn gốc: ${leaveCancelFilter.targetLeaveCodeQuery!.trim()}`,
      onRemove: () =>
        setLeaveCancelFilter((prev) => ({ ...prev, targetLeaveCodeQuery: "" })),
    });
  }
  if (
    (leaveCancelFilter.targetLeaveSubmittedDateFrom ?? "").trim() ||
    (leaveCancelFilter.targetLeaveSubmittedDateTo ?? "").trim()
  ) {
    cancelAppliedChips.push({
      key: "lvc-tsub",
      label: `Ngày gửi đơn gốc: ${
        formatIsoDateToViDisplay(
          leaveCancelFilter.targetLeaveSubmittedDateFrom
        ) || "..."
      } → ${
        formatIsoDateToViDisplay(
          leaveCancelFilter.targetLeaveSubmittedDateTo
        ) || "..."
      }`,
      onRemove: () =>
        setLeaveCancelFilter((prev) => ({
          ...prev,
          targetLeaveSubmittedDateFrom: "",
          targetLeaveSubmittedDateTo: "",
        })),
    });
  }
  if ((leaveCancelFilter.targetLeaveTypes?.length ?? 0) > 0) {
    cancelAppliedChips.push({
      key: "lvc-ttype",
      label: `Loại nghỉ gốc (${leaveCancelFilter.targetLeaveTypes!.length})`,
      onRemove: () =>
        setLeaveCancelFilter((prev) => ({ ...prev, targetLeaveTypes: [] })),
    });
  }
  if ((leaveCancelFilter.targetLeaveStatuses?.length ?? 0) > 0) {
    cancelAppliedChips.push({
      key: "lvc-tst",
      label: `TT đơn gốc (${leaveCancelFilter.targetLeaveStatuses!.length})`,
      onRemove: () =>
        setLeaveCancelFilter((prev) => ({ ...prev, targetLeaveStatuses: [] })),
    });
  }
  if ((leaveCancelFilter.targetLeaveReasonQuery ?? "").trim()) {
    cancelAppliedChips.push({
      key: "lvc-treason",
      label: `Lý do gốc: ${leaveCancelFilter.targetLeaveReasonQuery!.trim()}`,
      onRemove: () =>
        setLeaveCancelFilter((prev) => ({
          ...prev,
          targetLeaveReasonQuery: "",
        })),
    });
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <MultiDomainTopHeader title="Phê duyệt nghỉ phép" backRoute="/manager" />
      <MultiDomainToastBanner />

      <div className="p-4 space-y-3">
        {/* Permission-Aware Segmented Sub-Module Switcher (§6 & §7) */}
        {canViewLeave && canViewLeaveCancel ? (
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/75 rounded-2xl">
            <button
              type="button"
              onClick={() => {
                setLastLeaveSubModule("LEAVE");
                navigate("/manager/approvals/leaves");
              }}
              className={`min-h-[44px] px-3 rounded-xl text-xs font-bold transition-colors whitespace-nowrap tabular-nums ${
                activeSubTab === "LEAVE"
                  ? "bg-[#558BAD] text-white shadow-xs"
                  : "text-slate-700 hover:text-slate-900 hover:bg-white/60"
              }`}
            >
              Đơn nghỉ phép ({scopedCounters.leavePending})
            </button>
            <button
              type="button"
              onClick={() => {
                setLastLeaveSubModule("LEAVE_CANCEL");
                navigate("/manager/approvals/leave-cancellations");
              }}
              className={`min-h-[44px] px-3 rounded-xl text-xs font-bold transition-colors whitespace-nowrap tabular-nums ${
                activeSubTab === "LEAVE_CANCEL"
                  ? "bg-[#558BAD] text-white shadow-xs"
                  : "text-slate-700 hover:text-slate-900 hover:bg-white/60"
              }`}
            >
              Đơn hủy nghỉ phép ({scopedCounters.leaveCancelPending})
            </button>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-900">
              {canViewLeave ? "Đơn nghỉ phép" : "Đơn hủy nghỉ phép"}
            </span>
            <span className="text-amber-700 font-semibold tabular-nums">
              {canViewLeave
                ? `${scopedCounters.leavePending} chờ duyệt`
                : `${scopedCounters.leaveCancelPending} chờ duyệt`}
            </span>
          </div>
        )}

        {/* Active Sub-Module Isolated Toolbar + Single-Column Cards */}
        {activeSubTab === "LEAVE" && leaveData ? (
          <>
            <CompactApprovalListToolbar
              searchQuery={leaveFilter.searchQuery ?? ""}
              searchPlaceholder="Tìm mã đơn nghỉ, nhân viên, ca, ngày nghỉ..."
              onSearchChange={(val) =>
                setLeaveFilter((prev) => ({ ...prev, searchQuery: val }))
              }
              activeFilterCount={leaveActiveFilterCount}
              onOpenFilterSheet={() => setLeaveSheetOpen(true)}
              visibleCount={leaveData.items.length}
              totalScopedCount={leaveData.counts.totalScoped}
              unitLabelVi="đơn nghỉ phép"
              appliedChips={leaveAppliedChips}
              onClearAllFilters={resetLeaveFilter}
            />

            {leaveData.items.length === 0 ? (
              <ScopedListEmptyState
                totalScopedCount={leaveData.counts.totalScoped}
                emptyScopeMessageVi="Hiện không có đơn nghỉ phép nào trong các chi nhánh bạn quản lý."
                onClearAllFilters={resetLeaveFilter}
              />
            ) : (
              <div className="space-y-2.5">
                {leaveData.items.map((item) => {
                  const { request, employee, shift, computedConversion } = item;
                  const statusColor =
                    request.status === "PENDING"
                      ? "text-amber-700"
                      : request.status === "APPROVED"
                      ? "text-emerald-700"
                      : request.status === "REJECTED"
                      ? "text-rose-700"
                      : "text-slate-600";

                  const typeLabel =
                    request.legacyDisplayTypeLabelVi ??
                    (request.leaveType === "ANNUAL_LEAVE"
                      ? "Nghỉ phép năm"
                      : "Nghỉ không lương");

                  let leaveSummaryBlock: React.ReactNode;
                  if (request.leaveType === "UNPAID") {
                    leaveSummaryBlock = (
                      <p className="text-slate-600">
                        Không sử dụng quỹ phép năm.
                      </p>
                    );
                  } else if (request.isLegacyHistoricalMultiShift) {
                    leaveSummaryBlock = (
                      <p className="text-slate-600">
                        Đơn nhiều ca lịch sử · Đã ghi nhận:{" "}
                        <strong className="text-slate-900">
                          {formatThousandthsToDaysVi(
                            request.committedAdditionalDebitThousandths ?? 0
                          )}
                        </strong>
                      </p>
                    );
                  } else if (request.linkedAttendanceTicketId) {
                    leaveSummaryBlock = (
                      <p className="text-slate-600">
                        Bản ghi liên kết Ticket chấm công{" "}
                        <strong className="text-slate-900">
                          {request.linkedAttendanceScenarioCode ??
                            request.linkedAttendanceTicketId}
                        </strong>
                      </p>
                    );
                  } else if (computedConversion.ok === false) {
                    leaveSummaryBlock = (
                      <p className="text-rose-700 font-medium">
                        Chưa cấu hình định mức quy đổi phép cho ca này.
                      </p>
                    );
                  } else if (request.status === "APPROVED") {
                    leaveSummaryBlock = (
                      <div className="space-y-0.5 text-slate-600">
                        <p>
                          Phép quy đổi của ca:{" "}
                          <strong className="text-slate-900">
                            {formatThousandthsToDaysVi(
                              computedConversion.snapshot
                                .shiftConvertedDaysThousandths
                            )}
                          </strong>
                        </p>
                        <p>
                          Đã trừ quỹ phép:{" "}
                          <strong className="text-emerald-800">
                            {formatThousandthsToDaysVi(
                              request.committedAdditionalDebitThousandths ?? 0
                            )}
                          </strong>
                        </p>
                      </div>
                    );
                  } else {
                    leaveSummaryBlock = (
                      <div className="space-y-0.5 text-slate-600">
                        <p>
                          Phép quy đổi của ca:{" "}
                          <strong className="text-slate-900">
                            {formatThousandthsToDaysVi(
                              computedConversion.snapshot
                                .shiftConvertedDaysThousandths
                            )}
                          </strong>
                        </p>
                        <p>
                          Dự kiến trừ thêm:{" "}
                          <strong className="text-slate-900">
                            {formatThousandthsToDaysVi(
                              item.projectedAdditionalAnnualDebitThousandths
                            )}
                          </strong>
                        </p>
                      </div>
                    );
                  }

                  const shiftParts = formatShiftDisplayParts(shift);

                  return (
                    <button
                      key={request.requestId}
                      type="button"
                      onClick={() =>
                        navigate(
                          `/manager/approvals/leaves/${request.requestId}`
                        )
                      }
                      className="w-full text-left bg-white border border-slate-200 rounded-2xl p-4 hover:border-[#558BAD]/60 active:scale-[0.995] transition-all space-y-2.5"
                    >
                      {/* 1. Request Code vs Distinct Status */}
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-bold text-slate-900 tabular-nums">
                          {request.requestCode}
                        </span>
                        <span
                          className={`font-semibold shrink-0 ${statusColor}`}
                        >
                          {formatLeaveStatusVi(request.status)}
                        </span>
                      </div>

                      {/* 2. Employee Name + Code, Branch & Leave Type */}
                      <div className="space-y-0.5">
                        <h2 className="text-sm font-bold text-slate-900 leading-snug break-words">
                          {employee.employeeName} ({employee.employeeCode})
                        </h2>
                        <p className="text-xs font-medium text-slate-600 break-words">
                          {typeLabel} · {request.branchName}
                        </p>
                      </div>

                      {/* 3–6. Shift Name, Work Date + Time Range (rendered once), & Leave Summary */}
                      <div className="bg-slate-50 rounded-xl px-3 py-2.5 text-xs space-y-1 tabular-nums">
                        <p className="font-semibold text-slate-900 break-words">
                          {shiftParts.hasTemplateScheduleMismatch
                            ? `Tên ca mẫu: ${shiftParts.rawShiftName}`
                            : shiftParts.cleanShiftName}
                        </p>
                        <p className="text-slate-700 font-medium">
                          {shiftParts.hasTemplateScheduleMismatch
                            ? `Ngày nghỉ: ${request.businessWorkDate} · Khung giờ thực tế: ${shiftParts.actualTimeRange}`
                            : `Ngày nghỉ: ${request.businessWorkDate} · ${shiftParts.actualTimeRange}`}
                        </p>
                        {leaveSummaryBlock}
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
          </>
        ) : null}

        {activeSubTab === "LEAVE_CANCEL" && cancelData ? (
          <>
            <CompactApprovalListToolbar
              searchQuery={leaveCancelFilter.searchQuery ?? ""}
              searchPlaceholder="Tìm mã đơn hủy, mã đơn gốc, nhân viên..."
              onSearchChange={(val) =>
                setLeaveCancelFilter((prev) => ({ ...prev, searchQuery: val }))
              }
              activeFilterCount={cancelActiveFilterCount}
              onOpenFilterSheet={() => setCancelSheetOpen(true)}
              visibleCount={cancelData.items.length}
              totalScopedCount={cancelData.counts.totalScoped}
              unitLabelVi="đơn hủy nghỉ phép"
              appliedChips={cancelAppliedChips}
              onClearAllFilters={resetLeaveCancelFilter}
            />

            {cancelData.items.length === 0 ? (
              <ScopedListEmptyState
                totalScopedCount={cancelData.counts.totalScoped}
                emptyScopeMessageVi="Hiện không có đơn hủy nghỉ phép nào trong các chi nhánh bạn quản lý."
                onClearAllFilters={resetLeaveCancelFilter}
              />
            ) : (
              <div className="space-y-2.5">
                {cancelData.items.map((item) => {
                  const { cancelRequest, targetLeave, employee, shift } = item;
                  const statusColor =
                    cancelRequest.status === "PENDING"
                      ? "text-amber-700"
                      : cancelRequest.status === "APPROVED"
                      ? "text-emerald-700"
                      : cancelRequest.status === "REJECTED"
                      ? "text-rose-700"
                      : "text-slate-600";

                  let reversalLine: React.ReactNode;
                  if (targetLeave.leaveType === "UNPAID") {
                    reversalLine = (
                      <p className="text-slate-600">
                        Không phát sinh hoàn phép năm.
                      </p>
                    );
                  } else if (cancelRequest.status === "APPROVED") {
                    reversalLine = (
                      <p className="text-slate-600">
                        Đã hoàn phép:{" "}
                        <strong className="text-emerald-800">
                          {formatThousandthsToDaysVi(
                            cancelRequest.actualReversedDaysThousandths ?? 0
                          )}
                        </strong>
                      </p>
                    );
                  } else if (cancelRequest.status === "PENDING") {
                    reversalLine = (
                      <p className="text-slate-600">
                        Dự kiến hoàn phép:{" "}
                        <strong className="text-slate-900">
                          {formatThousandthsToDaysVi(
                            item.projectedActualReversalThousandths
                          )}
                        </strong>
                      </p>
                    );
                  } else {
                    reversalLine = (
                      <p className="text-slate-600">
                        Không hoàn phép (0.0 ngày).
                      </p>
                    );
                  }

                  const shiftParts = formatShiftDisplayParts(shift);

                  return (
                    <button
                      key={cancelRequest.cancelRequestId}
                      type="button"
                      onClick={() =>
                        navigate(
                          `/manager/approvals/leave-cancellations/${cancelRequest.cancelRequestId}`
                        )
                      }
                      className="w-full text-left bg-white border border-slate-200 rounded-2xl p-4 hover:border-[#558BAD]/60 active:scale-[0.995] transition-all space-y-2.5"
                    >
                      {/* 1. Cancel Code vs Status */}
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-bold text-slate-900 tabular-nums">
                          {cancelRequest.cancelRequestCode}
                        </span>
                        <span
                          className={`font-semibold shrink-0 ${statusColor}`}
                        >
                          {formatLeaveCancelStatusVi(cancelRequest.status)}
                        </span>
                      </div>

                      {/* 2. Employee Name + Code, Branch & Original Leave Code */}
                      <div className="space-y-0.5">
                        <h2 className="text-sm font-bold text-slate-900 leading-snug break-words">
                          {employee.employeeName} ({employee.employeeCode})
                        </h2>
                        <p className="text-xs text-slate-600 tabular-nums break-words">
                          {cancelRequest.branchName} · Đơn nghỉ phép gốc:{" "}
                          <strong className="text-slate-800 font-semibold">
                            {targetLeave.requestCode}
                          </strong>
                          {cancelRequest.isPastLeaveDate
                            ? " · Ngày nghỉ đã qua"
                            : ""}
                        </p>
                      </div>

                      {/* 3–6. Shift Name vs Scheduled Hours (LIST-02 & LIST-03), Leave Date & Reversal */}
                      <div className="bg-slate-50 rounded-xl px-3 py-2.5 text-xs space-y-1 tabular-nums">
                        <p className="font-semibold text-slate-900 break-words">
                          {shiftParts.hasTemplateScheduleMismatch
                            ? `Tên ca mẫu: ${shiftParts.rawShiftName}`
                            : shiftParts.cleanShiftName}
                        </p>
                        <p className="text-slate-700 font-medium">
                          {shiftParts.hasTemplateScheduleMismatch
                            ? `Ngày nghỉ: ${cancelRequest.businessWorkDate} · Khung giờ làm việc: ${shiftParts.actualTimeRange}`
                            : `Ngày nghỉ: ${cancelRequest.businessWorkDate} · ${shiftParts.actualTimeRange}`}
                        </p>
                        {reversalLine}
                      </div>

                      {/* 7. Cancel Reason Preview (2-line clamp) */}
                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                        Lý do hủy: {cancelRequest.cancelReason}
                      </p>

                      {/* 8. Submission Time & Disclosure Chevron */}
                      <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-500">
                        <span className="tabular-nums">
                          Gửi lúc: {cancelRequest.submittedAtDisplay}
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        ) : null}
      </div>

      {/* Strictly Isolated Filter Sheet A: Đơn nghỉ phép */}
      <ManagerApprovalFilterSheet<LeaveListFilter>
        open={leaveSheetOpen}
        title="Bộ lọc Đơn nghỉ phép"
        appliedFilter={leaveFilter}
        defaultFilter={DEFAULT_LEAVE_FILTER}
        primaryFields={leavePrimaryFields}
        collapsibleSections={leaveCollapsibleSections}
        countActiveFilters={countActiveLeaveFilters}
        scopeSessionKey={`${activePersona.id}:${activePersona.dataScope.allowedBranchIds.join(",")}`}
        preserveQuickSearchOnReset={(curr, base) => ({
          ...base,
          searchQuery: curr.searchQuery ?? "",
        })}
        previewMatchCount={(draft) => {
          const r = leaveApprovalAdapter.listLeaveRequests(
            activePersona,
            draft
          );
          return r.ok ? r.data.items.length : 0;
        }}
        onApply={(committed) => {
          setLeaveFilter(committed);
          setLeaveSheetOpen(false);
        }}
        onClose={() => setLeaveSheetOpen(false)}
      />

      {/* Strictly Isolated Filter Sheet B: Đơn hủy nghỉ phép */}
      <ManagerApprovalFilterSheet<LeaveCancelListFilter>
        open={cancelSheetOpen}
        title="Bộ lọc Đơn hủy nghỉ phép"
        appliedFilter={leaveCancelFilter}
        defaultFilter={DEFAULT_LEAVE_CANCEL_FILTER}
        primaryFields={cancelPrimaryFields}
        collapsibleSections={cancelCollapsibleSections}
        countActiveFilters={countActiveLeaveCancelFilters}
        scopeSessionKey={`${activePersona.id}:${activePersona.dataScope.allowedBranchIds.join(",")}`}
        preserveQuickSearchOnReset={(curr, base) => ({
          ...base,
          searchQuery: curr.searchQuery ?? "",
        })}
        previewMatchCount={(draft) => {
          const r = leaveApprovalAdapter.listLeaveCancelRequests(
            activePersona,
            draft
          );
          return r.ok ? r.data.items.length : 0;
        }}
        onApply={(committed) => {
          setLeaveCancelFilter(committed);
          setCancelSheetOpen(false);
        }}
        onClose={() => setCancelSheetOpen(false)}
      />
    </div>
  );
};
