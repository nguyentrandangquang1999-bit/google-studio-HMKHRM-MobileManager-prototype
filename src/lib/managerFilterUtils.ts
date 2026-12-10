/**
 * HMK HRM Mobile — Manager Approval Suite R1.2.2
 * Shared Vietnamese Search Normalization, Vietnam Calendar Date Range Parsing,
 * Concise Scope Formatting, Hierarchical Effective Data Scope Tree Builder,
 * Shift Display Time De-Duplication, and Independent Sub-Module Permission Predicates.
 */

import { DEMO_BRANCHES } from "@/data/managerDemoTickets";

export type DemoBranchMeta = (typeof DEMO_BRANCHES)[number];
import type {
  DataScopeContext,
  DataScopeLevel,
  ManagerDemoPersona,
  PermissionContext,
} from "@/types/managerTicketApproval";

/**
 * Strips Vietnamese diacritics (including đ/Đ -> d), lowercases, and collapses whitespace
 * so managers can search with or without accents (e.g. "nguyen", "thu ngan", "ban", "viec gia dinh").
 */
export function normalizeViSearch(input?: string | null): string {
  if (!input) return "";
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Accent-insensitive, case-insensitive substring check.
 * Returns true if query is empty/blank.
 */
export function matchesViContains(
  haystack?: string | null,
  query?: string | null
): boolean {
  const normalizedQuery = normalizeViSearch(query);
  if (!normalizedQuery) return true;
  const normalizedHaystack = normalizeViSearch(haystack);
  return normalizedHaystack.includes(normalizedQuery);
}

/**
 * Parses Vietnam display timestamps ("dd/MM/yyyy HH:mm", "dd/MM/yyyy") or ISO dates ("YYYY-MM-DD", ISO-8601)
 * into an integer calendar key YYYYMMDD (e.g. 20261110) in Vietnam timezone (UTC+7),
 * avoiding lexical dd/MM/yyyy bugs and UTC/Asia/Ho_Chi_Minh timezone boundary drift.
 */
export function extractDateKeyFromDisplayOrIso(
  input?: string | null
): number | null {
  if (!input) return null;
  const raw = input.trim();
  if (!raw) return null;

  // Format 1: Vietnam display "dd/MM/yyyy" or "dd/MM/yyyy HH:mm"
  const viMatch = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+\d{2}:\d{2}(?::\d{2})?)?$/.exec(
    raw
  );
  if (viMatch) {
    const day = Number(viMatch[1]);
    const month = Number(viMatch[2]);
    const year = Number(viMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return year * 10000 + month * 100 + day;
    }
    return null;
  }

  // Format 2: Plain ISO date "YYYY-MM-DD"
  const isoDateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (isoDateMatch) {
    const year = Number(isoDateMatch[1]);
    const month = Number(isoDateMatch[2]);
    const day = Number(isoDateMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return year * 10000 + month * 100 + day;
    }
    return null;
  }

  // Format 3: Full ISO timestamp -> evaluate calendar date in Asia/Ho_Chi_Minh
  const parsedMs = Date.parse(raw);
  if (!Number.isNaN(parsedMs)) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(parsedMs));
    const y = Number(parts.find((p) => p.type === "year")?.value ?? "0");
    const m = Number(parts.find((p) => p.type === "month")?.value ?? "0");
    const d = Number(parts.find((p) => p.type === "day")?.value ?? "0");
    if (y > 0 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return y * 10000 + m * 100 + d;
    }
  }

  return null;
}

export function isDateRangeInvalid(
  fromIso?: string | null,
  toIso?: string | null
): boolean {
  const fromKey = extractDateKeyFromDisplayOrIso(fromIso);
  const toKey = extractDateKeyFromDisplayOrIso(toIso);
  if (fromKey !== null && toKey !== null) {
    return fromKey > toKey;
  }
  return false;
}

/**
 * Inclusive Vietnam calendar date range check [fromIso .. toIso].
 * Supports single-bound (from-only or to-only) and dual-bound ranges.
 */
export function isWithinInclusiveDateRange(
  targetDisplayOrIso?: string | null,
  fromIso?: string | null,
  toIso?: string | null
): boolean {
  const fromKey = extractDateKeyFromDisplayOrIso(fromIso);
  const toKey = extractDateKeyFromDisplayOrIso(toIso);
  if (fromKey === null && toKey === null) return true;
  if (fromKey !== null && toKey !== null && fromKey > toKey) {
    return false;
  }

  const targetKey = extractDateKeyFromDisplayOrIso(targetDisplayOrIso);
  if (targetKey === null) return false;

  if (fromKey !== null && targetKey < fromKey) return false;
  if (toKey !== null && targetKey > toKey) return false;
  return true;
}

export function formatIsoDateToViDisplay(iso?: string | null): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/**
 * Concise single-line header scope summary (§37) that avoids destructive mid-word truncation
 * on narrow mobile screens (e.g. "Nguyễn Minh Anh · 2 chi nhánh").
 */
export function formatConcisePersonaScope(
  persona: ManagerDemoPersona
): string {
  const uniqueIds = Array.from(
    new Set(persona.dataScope.allowedBranchIds.filter(Boolean))
  );
  const branchCount = uniqueIds.length;
  if (branchCount === 0) {
    return `${persona.displayName} · Chưa gán chi nhánh`;
  }
  if (branchCount === 1) {
    const firstId = uniqueIds[0];
    const idx = persona.dataScope.allowedBranchIds.indexOf(firstId);
    const branchName =
      persona.dataScope.allowedBranchNames[idx] ??
      DEMO_BRANCHES.find((b) => b.id === firstId)?.name ??
      firstId;
    return `${persona.displayName} · ${branchName}`;
  }
  return `${persona.displayName} · ${branchCount} chi nhánh`;
}

export function canViewShiftSwapSubModule(perm: PermissionContext): boolean {
  return Boolean(perm.canAccessManagerWorkspace && perm.canViewShiftSwaps);
}

export function canViewSrcSubModule(perm: PermissionContext): boolean {
  return Boolean(
    perm.canAccessManagerWorkspace && perm.canViewShiftRegistrationCancellations
  );
}

export function canViewAnyScheduleWorkspace(perm: PermissionContext): boolean {
  return canViewShiftSwapSubModule(perm) || canViewSrcSubModule(perm);
}

export function canViewLeaveSubModule(perm: PermissionContext): boolean {
  return Boolean(perm.canAccessManagerWorkspace && perm.canViewLeaveRequests);
}

export function canViewLeaveCancelSubModule(perm: PermissionContext): boolean {
  const effectiveFlag =
    perm.canViewLeaveCancelRequests !== undefined
      ? perm.canViewLeaveCancelRequests
      : perm.canViewLeaveRequests;
  return Boolean(perm.canAccessManagerWorkspace && effectiveFlag);
}

export function canViewAnyLeaveWorkspace(perm: PermissionContext): boolean {
  return canViewLeaveSubModule(perm) || canViewLeaveCancelSubModule(perm);
}

/**
 * Presentation helper for Shift Name & Scheduled Time Range (R1.2.2 §22 LIST-02 & §23 LIST-03).
 * - Never mutates underlying domain shift timing or calculation data.
 * - Strips redundant trailing "(HH:mm - HH:mm)" from shiftName when it matches actual startTime–endTime.
 * - Detects when shiftName embeds a template time range that differs from actual scheduled hours
 *   (e.g. SH-LVC-03B where template label is "Ca Sáng Tiêu chuẩn (08:00 - 16:00)" while actual hours are 14:30–22:30)
 *   so operational lists and detail cards explicitly distinguish template name vs actual scheduled time range.
 */
export interface ShiftDisplayParts {
  cleanShiftName: string;
  rawShiftName: string;
  actualTimeRange: string;
  embeddedTemplateRange: string | null;
  hasTemplateScheduleMismatch: boolean;
}

const TRAILING_TIME_RANGE_REGEX =
  /^(.*?)\s*\((\d{2}:\d{2})\s*[-–]\s*(\d{2}:\d{2})(?:\s*\+1)?\)\s*$/;

export function formatShiftDisplayParts(shift: {
  shiftName: string;
  startTime: string;
  endTime: string;
}): ShiftDisplayParts {
  const rawShiftName = shift.shiftName.trim();
  const actualTimeRange = `${shift.startTime}–${shift.endTime}`;
  const match = TRAILING_TIME_RANGE_REGEX.exec(rawShiftName);

  if (!match) {
    return {
      cleanShiftName: rawShiftName,
      rawShiftName,
      actualTimeRange,
      embeddedTemplateRange: null,
      hasTemplateScheduleMismatch: false,
    };
  }

  const baseName = match[1].trim() || rawShiftName;
  const embStart = match[2];
  const embEnd = match[3];
  const embeddedTemplateRange = `${embStart}–${embEnd}`;
  const matchesActual =
    embStart === shift.startTime && embEnd === shift.endTime;

  if (matchesActual) {
    return {
      cleanShiftName: baseName,
      rawShiftName,
      actualTimeRange,
      embeddedTemplateRange,
      hasTemplateScheduleMismatch: false,
    };
  }

  return {
    cleanShiftName: baseName,
    rawShiftName,
    actualTimeRange,
    embeddedTemplateRange,
    hasTemplateScheduleMismatch: true,
  };
}

/**
 * Strips parenthesized internal entity IDs such as "(ASG-LV-03)" from normal operational list/card summaries
 * while technical/QA inspectors preserve full raw validation & assignment IDs (§25).
 */
export function stripTechnicalIdsForOperationalCopy(text: string): string {
  if (!text) return "";
  return text
    .replace(/\s*\((?:ASG|REG|SH|SRC-REG|LV-ASG)-[A-Z0-9-]+\)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// ============================================================================
// EFFECTIVE DATA SCOPE HIERARCHICAL TREE MODEL (R1.2.2 §§7–10)
// ============================================================================

export const KNOWN_CLUSTER_LABELS_VI: Readonly<Record<string, string>> = {
  "CL-HN-01": "Cụm Hà Nội",
  "CL-HP-01": "Cụm Hải Phòng",
  "CL-HCM-01": "Cụm TP.HCM",
};

export const KNOWN_REGION_LABELS_VI: Readonly<Record<string, string>> = {
  "REG-NORTH": "Vùng Miền Bắc",
  "REG-SOUTH": "Vùng Miền Nam",
};

export interface ScopeTreeBranchLeaf {
  branchId: string;
  branchName: string;
  clusterId: string | null;
  regionId: string | null;
}

export interface ScopeTreeClusterNode {
  clusterId: string;
  clusterLabelVi: string;
  leafCount: number;
  branches: ScopeTreeBranchLeaf[];
}

export interface ScopeTreeRegionNode {
  regionId: string;
  regionLabelVi: string;
  clusterCount: number;
  leafCount: number;
  clusters: ScopeTreeClusterNode[];
}

export interface EffectiveScopeTreeModel {
  kind: "EMPTY" | "BRANCH_LIST" | "CLUSTER_TREE" | "REGION_TREE";
  scopeLevel: DataScopeLevel;
  canonicalLeafCount: number;
  summaryCountVi: string;
  emptyMessageVi: string | null;
  branches: ScopeTreeBranchLeaf[];
  clusters: ScopeTreeClusterNode[];
  regions: ScopeTreeRegionNode[];
  /** Fallback leaf branches lacking cluster/region hierarchy metadata (§9.H) */
  unmappedBranches: ScopeTreeBranchLeaf[];
}

export function resolveClusterLabelVi(
  clusterId: string,
  customLabels?: Readonly<Record<string, string>>
): string {
  return (
    customLabels?.[clusterId] ??
    KNOWN_CLUSTER_LABELS_VI[clusterId] ??
    `Cụm ${clusterId}`
  );
}

export function resolveRegionLabelVi(
  regionId: string,
  customLabels?: Readonly<Record<string, string>>
): string {
  return (
    customLabels?.[regionId] ??
    KNOWN_REGION_LABELS_VI[regionId] ??
    `Vùng ${regionId}`
  );
}

/**
 * Pure, deterministic builder for the read-only Management Scope Tree / Accordion in Personal Workspace (§§7–10).
 * Invariants enforced:
 * - Source of truth is strictly the deduplicated set of `dataScope.allowedBranchIds`.
 * - Never includes unauthorized sibling branches from a cluster or region (partial-cluster safe).
 * - Deduplicates repeated branch IDs so leaf counts never double-count.
 * - Handles missing hierarchy metadata gracefully under `unmappedBranches` without inventing fake cluster/region names.
 */
export function buildEffectiveScopeTree(
  dataScope: DataScopeContext,
  options?: {
    branchCatalog?: readonly DemoBranchMeta[];
    clusterLabels?: Readonly<Record<string, string>>;
    regionLabels?: Readonly<Record<string, string>>;
  }
): EffectiveScopeTreeModel {
  const catalog = options?.branchCatalog ?? DEMO_BRANCHES;
  const seenBranchIds = new Set<string>();
  const leaves: ScopeTreeBranchLeaf[] = [];

  dataScope.allowedBranchIds.forEach((rawId, idx) => {
    const branchId = (rawId ?? "").trim();
    if (!branchId || seenBranchIds.has(branchId)) return;
    seenBranchIds.add(branchId);

    const meta = catalog.find((b) => b.id === branchId);
    const fallbackName =
      meta?.name ?? dataScope.allowedBranchNames[idx] ?? branchId;

    leaves.push({
      branchId,
      branchName: fallbackName,
      clusterId: meta?.clusterId ?? null,
      regionId: meta?.regionId ?? null,
    });
  });

  const canonicalLeafCount = leaves.length;

  if (dataScope.scopeLevel === "NONE" || canonicalLeafCount === 0) {
    return {
      kind: "EMPTY",
      scopeLevel: dataScope.scopeLevel,
      canonicalLeafCount: 0,
      summaryCountVi: "0 chi nhánh",
      emptyMessageVi: "Chưa được cấp phạm vi quản lý.",
      branches: [],
      clusters: [],
      regions: [],
      unmappedBranches: [],
    };
  }

  if (dataScope.scopeLevel === "BRANCH") {
    return {
      kind: "BRANCH_LIST",
      scopeLevel: "BRANCH",
      canonicalLeafCount,
      summaryCountVi: `${canonicalLeafCount} chi nhánh`,
      emptyMessageVi: null,
      branches: leaves,
      clusters: [],
      regions: [],
      unmappedBranches: [],
    };
  }

  if (dataScope.scopeLevel === "CLUSTER") {
    const clusterMap = new Map<string, ScopeTreeBranchLeaf[]>();
    const unmappedBranches: ScopeTreeBranchLeaf[] = [];

    for (const leaf of leaves) {
      if (!leaf.clusterId) {
        unmappedBranches.push(leaf);
        continue;
      }
      const bucket = clusterMap.get(leaf.clusterId);
      if (bucket) {
        bucket.push(leaf);
      } else {
        clusterMap.set(leaf.clusterId, [leaf]);
      }
    }

    const clusters: ScopeTreeClusterNode[] = Array.from(
      clusterMap.entries()
    ).map(([clusterId, clusterBranches]) => ({
      clusterId,
      clusterLabelVi: resolveClusterLabelVi(clusterId, options?.clusterLabels),
      leafCount: clusterBranches.length,
      branches: clusterBranches,
    }));

    const summaryCountVi =
      clusters.length > 0
        ? `${clusters.length} cụm · ${canonicalLeafCount} chi nhánh`
        : `${canonicalLeafCount} chi nhánh`;

    return {
      kind: "CLUSTER_TREE",
      scopeLevel: "CLUSTER",
      canonicalLeafCount,
      summaryCountVi,
      emptyMessageVi: null,
      branches: leaves,
      clusters,
      regions: [],
      unmappedBranches,
    };
  }

  // REGION level: Region -> Cluster -> Authorized Leaf Branches
  const regionMap = new Map<string, Map<string, ScopeTreeBranchLeaf[]>>();
  const unmappedBranches: ScopeTreeBranchLeaf[] = [];

  for (const leaf of leaves) {
    if (!leaf.regionId || !leaf.clusterId) {
      unmappedBranches.push(leaf);
      continue;
    }
    let clusterMap = regionMap.get(leaf.regionId);
    if (!clusterMap) {
      clusterMap = new Map<string, ScopeTreeBranchLeaf[]>();
      regionMap.set(leaf.regionId, clusterMap);
    }
    const bucket = clusterMap.get(leaf.clusterId);
    if (bucket) {
      bucket.push(leaf);
    } else {
      clusterMap.set(leaf.clusterId, [leaf]);
    }
  }

  const regions: ScopeTreeRegionNode[] = Array.from(regionMap.entries()).map(
    ([regionId, clusterMap]) => {
      const clusters: ScopeTreeClusterNode[] = Array.from(
        clusterMap.entries()
      ).map(([clusterId, clusterBranches]) => ({
        clusterId,
        clusterLabelVi: resolveClusterLabelVi(
          clusterId,
          options?.clusterLabels
        ),
        leafCount: clusterBranches.length,
        branches: clusterBranches,
      }));
      const regionLeafCount = clusters.reduce(
        (sum, c) => sum + c.leafCount,
        0
      );
      return {
        regionId,
        regionLabelVi: resolveRegionLabelVi(regionId, options?.regionLabels),
        clusterCount: clusters.length,
        leafCount: regionLeafCount,
        clusters,
      };
    }
  );

  const totalClusters = regions.reduce((sum, r) => sum + r.clusterCount, 0);
  const summaryCountVi =
    regions.length > 0
      ? `${regions.length} vùng · ${totalClusters} cụm · ${canonicalLeafCount} chi nhánh`
      : `${canonicalLeafCount} chi nhánh`;

  return {
    kind: "REGION_TREE",
    scopeLevel: "REGION",
    canonicalLeafCount,
    summaryCountVi,
    emptyMessageVi: null,
    branches: leaves,
    clusters: regions.flatMap((r) => r.clusters),
    regions,
    unmappedBranches,
  };
}
