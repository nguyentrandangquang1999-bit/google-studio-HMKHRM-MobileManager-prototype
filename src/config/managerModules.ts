/**
 * HMK HRM Mobile — Manager Workspace Module Registry
 * CR: HH-732 — Mobile Approval Hub
 *
 * CRITICAL ADDENDUM (STRICT MENU ISOLATION):
 * - Prepares Manager Workspace navigation architecture for future independent modules:
 *   1. Duyệt Ticket (Phase 01 — ENABLED in R1.0)
 *   2. Duyệt đổi ca (Future Phase — NOT enabled / NOT displayed in R1.0)
 *   3. Duyệt nghỉ phép (Future Phase — NOT enabled / NOT displayed in R1.0)
 *   4. Duyệt hủy đăng ký ca (Future Phase — NOT enabled / NOT displayed in R1.0)
 * - Modules with enabledInRelease === false MUST NOT render non-functional menu items in UI.
 */

import type { PermissionContext } from "@/types/managerTicketApproval";

export type ManagerModuleId =
  | "attendance_ticket_approval"
  | "shift_swap_approval"
  | "leave_approval"
  | "shift_cancellation_approval";

export interface ManagerWorkspaceModuleConfig {
  id: ManagerModuleId;
  title: string;
  subtitle: string;
  route: string;
  phase: "PHASE_01" | "FUTURE_PHASE";
  enabledInRelease: boolean;
  hasPermission: (perm: PermissionContext) => boolean;
}

export const MANAGER_WORKSPACE_MODULES: readonly ManagerWorkspaceModuleConfig[] = [
  {
    id: "attendance_ticket_approval",
    title: "Duyệt Ticket",
    subtitle: "Duyệt Ticket chấm công, ngoại lệ, bảo mật, ca đột xuất & di chuyển",
    route: "/manager/approvals/tickets",
    phase: "PHASE_01",
    enabledInRelease: true,
    hasPermission: (perm) => perm.canAccessManagerWorkspace && perm.canViewTickets,
  },
  {
    id: "shift_swap_approval",
    title: "Duyệt đổi ca",
    subtitle: "Phê duyệt yêu cầu đổi ca nhân viên (Out of scope R1.0)",
    route: "/manager/approvals/shift-swaps",
    phase: "FUTURE_PHASE",
    enabledInRelease: false,
    hasPermission: () => false,
  },
  {
    id: "leave_approval",
    title: "Duyệt nghỉ phép",
    subtitle: "Phê duyệt đơn nghỉ phép năm / không lương (Out of scope R1.0)",
    route: "/manager/approvals/leaves",
    phase: "FUTURE_PHASE",
    enabledInRelease: false,
    hasPermission: () => false,
  },
  {
    id: "shift_cancellation_approval",
    title: "Duyệt hủy đăng ký ca",
    subtitle: "Phê duyệt yêu cầu hủy đăng ký ca (Out of scope R1.0)",
    route: "/manager/approvals/shift-cancellations",
    phase: "FUTURE_PHASE",
    enabledInRelease: false,
    hasPermission: () => false,
  },
] as const;

/**
 * Returns strictly active, authorized Manager Workspace modules for the current release.
 * Never returns disabled/future placeholder navigation items.
 */
export function getActiveManagerModules(
  permission: PermissionContext
): ManagerWorkspaceModuleConfig[] {
  return MANAGER_WORKSPACE_MODULES.filter(
    (mod) => mod.enabledInRelease && mod.hasPermission(permission)
  );
}
