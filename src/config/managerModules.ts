/**
 * Manager Approval Suite — Multi-Domain Module Registry & Navigation Model (R1.2.1)
 *
 * Groups operational approval workflows under App Quản lý:
 * 1. Phê duyệt chấm công: Duyệt Ticket
 * 2. Phê duyệt lịch làm việc: Đổi ca, Hủy đăng ký ca
 * 3. Phê duyệt nghỉ phép: Duyệt nghỉ phép & Hủy nghỉ phép
 */

import type { PermissionContext } from "@/types/managerTicketApproval";
import {
  canViewAnyLeaveWorkspace,
  canViewAnyScheduleWorkspace,
  canViewLeaveCancelSubModule,
  canViewLeaveSubModule,
  canViewShiftSwapSubModule,
  canViewSrcSubModule,
} from "@/lib/managerFilterUtils";

export type ManagerModuleId =
  | "attendance_ticket_approval"
  | "shift_swap_approval"
  | "shift_cancellation_approval"
  | "leave_approval";

export type ManagerApprovalDomainGroupKey =
  | "ATTENDANCE_APPROVAL"
  | "SCHEDULE_APPROVAL"
  | "LEAVE_APPROVAL";

export interface ManagerModuleConfig {
  id: ManagerModuleId;
  title: string;
  subtitle: string;
  route: string;
  releasePhase: "R1.0" | "R1.2";
  enabledInRelease: boolean;
  groupKey: ManagerApprovalDomainGroupKey;
  groupTitle: string;
  requiredPermissionPredicate: (perm: PermissionContext) => boolean;
}

export const MANAGER_APPROVAL_DOMAIN_GROUPS: readonly {
  key: ManagerApprovalDomainGroupKey;
  title: string;
  description: string;
}[] = [
  {
    key: "ATTENDANCE_APPROVAL",
    title: "Phê duyệt chấm công",
    description: "Xét duyệt các yêu cầu chấm công trong phạm vi quản lý.",
  },
  {
    key: "SCHEDULE_APPROVAL",
    title: "Phê duyệt lịch làm việc",
    description: "Xét duyệt yêu cầu đổi ca và yêu cầu rút đăng ký ca.",
  },
  {
    key: "LEAVE_APPROVAL",
    title: "Phê duyệt nghỉ phép",
    description: "Xét duyệt đơn nghỉ phép và đơn hủy nghỉ phép.",
  },
];

export const MANAGER_WORKSPACE_MODULES: readonly ManagerModuleConfig[] = [
  {
    id: "attendance_ticket_approval",
    title: "Duyệt Ticket",
    subtitle: "Xét duyệt các yêu cầu chấm công.",
    route: "/manager/approvals/tickets",
    releasePhase: "R1.0",
    enabledInRelease: true,
    groupKey: "ATTENDANCE_APPROVAL",
    groupTitle: "Phê duyệt chấm công",
    requiredPermissionPredicate: (perm) =>
      perm.canAccessManagerWorkspace && perm.canViewTickets,
  },
  {
    id: "shift_swap_approval",
    title: "Đổi ca",
    subtitle: "Xét duyệt yêu cầu nhường ca, đổi ca.",
    route: "/manager/approvals/shift-swaps",
    releasePhase: "R1.2",
    enabledInRelease: true,
    groupKey: "SCHEDULE_APPROVAL",
    groupTitle: "Phê duyệt lịch làm việc",
    requiredPermissionPredicate: (perm) => canViewShiftSwapSubModule(perm),
  },
  {
    id: "shift_cancellation_approval",
    title: "Hủy đăng ký ca",
    subtitle: "Xét duyệt yêu cầu rút đăng ký ca.",
    route: "/manager/approvals/shift-cancellations",
    releasePhase: "R1.2",
    enabledInRelease: true,
    groupKey: "SCHEDULE_APPROVAL",
    groupTitle: "Phê duyệt lịch làm việc",
    requiredPermissionPredicate: (perm) => canViewSrcSubModule(perm),
  },
  {
    id: "leave_approval",
    title: "Duyệt nghỉ phép",
    subtitle: "Xét duyệt đơn nghỉ phép và hủy nghỉ phép.",
    route: "/manager/approvals/leaves",
    releasePhase: "R1.2",
    enabledInRelease: true,
    groupKey: "LEAVE_APPROVAL",
    groupTitle: "Phê duyệt nghỉ phép",
    requiredPermissionPredicate: (perm) => canViewAnyLeaveWorkspace(perm),
  },
];

/**
 * Returns active modules authorized for the active Manager Persona.
 * Each domain requires its own functional view permission; Attendance permissions
 * never grant visibility into Shift Swap, Shift Registration Cancellation, or Leave.
 */
export function getActiveManagerModules(
  permission: PermissionContext
): ManagerModuleConfig[] {
  return MANAGER_WORKSPACE_MODULES.filter(
    (m) => m.enabledInRelease && m.requiredPermissionPredicate(permission)
  ).map((m) => {
    if (
      m.id === "leave_approval" &&
      !canViewLeaveSubModule(permission) &&
      canViewLeaveCancelSubModule(permission)
    ) {
      return { ...m, route: "/manager/approvals/leave-cancellations" };
    }
    return m;
  });
}

export type ManagerBottomNavKey =
  | "MANAGER_HOME"
  | "ATTENDANCE"
  | "SCHEDULE"
  | "LEAVE"
  | "PERSONAL";

export interface ManagerBottomNavDestination {
  key: ManagerBottomNavKey;
  labelVi: string;
  targetRoute: string;
  pendingBadgeCount: number;
  isActiveForPathname: (pathname: string) => boolean;
}

export function getScheduleWorkspaceTargetRoute(
  perm: PermissionContext,
  preferredSubModule: "SHIFT_SWAP" | "SRC" = "SHIFT_SWAP"
): string {
  const canSwap = canViewShiftSwapSubModule(perm);
  const canSrc = canViewSrcSubModule(perm);
  if (preferredSubModule === "SRC" && canSrc) {
    return "/manager/approvals/shift-cancellations";
  }
  if (canSwap) {
    return "/manager/approvals/shift-swaps";
  }
  if (canSrc) {
    return "/manager/approvals/shift-cancellations";
  }
  return "/manager";
}

export function getLeaveWorkspaceTargetRoute(
  perm: PermissionContext,
  preferredSubModule: "LEAVE" | "LEAVE_CANCEL" = "LEAVE"
): string {
  const canLeave = canViewLeaveSubModule(perm);
  const canCancel = canViewLeaveCancelSubModule(perm);
  if (preferredSubModule === "LEAVE_CANCEL" && canCancel) {
    return "/manager/approvals/leave-cancellations";
  }
  if (canLeave) {
    return "/manager/approvals/leaves";
  }
  if (canCancel) {
    return "/manager/approvals/leave-cancellations";
  }
  return "/manager";
}

/**
 * Computes authorized bottom navigation destinations (up to 5 items)
 * with strictly scoped pending decision badge counts (§4 & §7).
 * Note: Shift Swap WAITING_PEER is excluded from pending manager decision badges.
 */
export function getManagerBottomNavDestinations(
  perm: PermissionContext,
  counters: {
    attendancePending: number;
    shiftSwapWaitingManager: number;
    srcPending: number;
    leavePending: number;
    leaveCancelPending: number;
  },
  preferences?: {
    lastScheduleSubModule?: "SHIFT_SWAP" | "SRC";
    lastLeaveSubModule?: "LEAVE" | "LEAVE_CANCEL";
  }
): ManagerBottomNavDestination[] {
  if (!perm.canAccessManagerWorkspace) return [];

  const items: ManagerBottomNavDestination[] = [
    {
      key: "MANAGER_HOME",
      labelVi: "Quản lý",
      targetRoute: "/manager",
      pendingBadgeCount: 0,
      isActiveForPathname: (p) => p === "/manager" || p === "/manager/",
    },
  ];

  if (perm.canViewTickets) {
    items.push({
      key: "ATTENDANCE",
      labelVi: "Chấm công",
      targetRoute: "/manager/approvals/tickets",
      pendingBadgeCount: counters.attendancePending,
      isActiveForPathname: (p) => p.startsWith("/manager/approvals/tickets"),
    });
  }

  if (canViewAnyScheduleWorkspace(perm)) {
    const scheduleBadge =
      (canViewShiftSwapSubModule(perm) ? counters.shiftSwapWaitingManager : 0) +
      (canViewSrcSubModule(perm) ? counters.srcPending : 0);
    items.push({
      key: "SCHEDULE",
      labelVi: "Lịch làm việc",
      targetRoute: getScheduleWorkspaceTargetRoute(
        perm,
        preferences?.lastScheduleSubModule ?? "SHIFT_SWAP"
      ),
      pendingBadgeCount: scheduleBadge,
      isActiveForPathname: (p) =>
        p.startsWith("/manager/approvals/schedule") ||
        p.startsWith("/manager/approvals/shift-swaps") ||
        p.startsWith("/manager/approvals/shift-cancellations"),
    });
  }

  if (canViewAnyLeaveWorkspace(perm)) {
    const leaveBadge =
      (canViewLeaveSubModule(perm) ? counters.leavePending : 0) +
      (canViewLeaveCancelSubModule(perm) ? counters.leaveCancelPending : 0);
    items.push({
      key: "LEAVE",
      labelVi: "Nghỉ phép",
      targetRoute: getLeaveWorkspaceTargetRoute(
        perm,
        preferences?.lastLeaveSubModule ?? "LEAVE"
      ),
      pendingBadgeCount: leaveBadge,
      isActiveForPathname: (p) =>
        p.startsWith("/manager/approvals/leaves") ||
        p.startsWith("/manager/approvals/leave-cancellations"),
    });
  }

  items.push({
    key: "PERSONAL",
    labelVi: "Cá nhân",
    targetRoute: "/manager/profile",
    pendingBadgeCount: 0,
    isActiveForPathname: (p) => p.startsWith("/manager/profile"),
  });

  return items;
}

/**
 * Truthful domain-grouped permission summary for Manager Home (§8).
 * Never implies Attendance-only permissions when multi-domain permissions exist,
 * and never claims permissions the role lacks.
 */
export function buildDomainPermissionSummaryLinesVi(
  perm: PermissionContext
): Array<{ domainLabelVi: string; summaryVi: string }> {
  const lines: Array<{ domainLabelVi: string; summaryVi: string }> = [];

  if (perm.canViewTickets) {
    const actions: string[] = [];
    if (perm.canApproveTickets) actions.push("Duyệt");
    if (perm.canRejectDeviationOnly) actions.push("Từ chối ngoại lệ");
    if (perm.canRejectFullTicket) actions.push("Từ chối toàn bộ công ca");
    if (perm.canControlledCorrection) actions.push("Điều chỉnh có kiểm soát");
    lines.push({
      domainLabelVi: "Chấm công",
      summaryVi: actions.length > 0 ? actions.join(" · ") : "Chỉ xem",
    });
  }

  if (canViewAnyScheduleWorkspace(perm)) {
    const parts: string[] = [];
    if (canViewShiftSwapSubModule(perm)) {
      parts.push(perm.canApproveShiftSwaps ? "Đổi ca (Duyệt)" : "Đổi ca (Chỉ xem)");
    }
    if (canViewSrcSubModule(perm)) {
      parts.push(
        perm.canApproveShiftRegistrationCancellations
          ? "Hủy đăng ký ca (Duyệt)"
          : "Hủy đăng ký ca (Chỉ xem)"
      );
    }
    lines.push({
      domainLabelVi: "Lịch làm việc",
      summaryVi: parts.join(" · "),
    });
  }

  if (canViewAnyLeaveWorkspace(perm)) {
    const parts: string[] = [];
    if (canViewLeaveSubModule(perm)) {
      parts.push(
        perm.canApproveLeaveRequests
          ? "Nghỉ phép (Duyệt)"
          : "Nghỉ phép (Chỉ xem)"
      );
    }
    if (canViewLeaveCancelSubModule(perm)) {
      const cancelLabel = perm.canApproveLeaveCancelRequests
        ? perm.canProcessPastLeaveCancellationAsHr
          ? "Hủy nghỉ phép (Duyệt, gồm ngày đã qua)"
          : "Hủy nghỉ phép (Duyệt)"
        : "Hủy nghỉ phép (Chỉ xem)";
      parts.push(cancelLabel);
    }
    lines.push({
      domainLabelVi: "Nghỉ phép",
      summaryVi: parts.join(" · "),
    });
  }

  return lines;
}
