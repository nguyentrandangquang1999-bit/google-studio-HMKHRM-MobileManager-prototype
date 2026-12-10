import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeftRight,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FolderTree,
  Globe2,
  MapPin,
  UserCog,
} from "lucide-react";
import { useManagerApproval } from "@/context/ManagerApprovalContext";
import {
  buildEffectiveScopeTree,
  type EffectiveScopeTreeModel,
  type ScopeTreeBranchLeaf,
} from "@/lib/managerFilterUtils";
import type { DataScopeContext } from "@/types/managerTicketApproval";

function BranchLeafList({ leaves }: { leaves: ScopeTreeBranchLeaf[] }) {
  return (
    <ul className="ml-3 pl-3.5 border-l border-slate-200 space-y-2 py-1">
      {leaves.map((leaf) => (
        <li
          key={leaf.branchId}
          className="flex items-start gap-2 text-xs text-slate-800"
        >
          <Building2 className="w-3.5 h-3.5 text-[#558BAD] shrink-0 mt-0.5" />
          <span className="font-medium leading-snug break-words">
            {leaf.branchName}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Read-only Hierarchical Effective Data Scope Tree / Accordion (R1.2.2 §§7–10).
 * - Uses whitespace, hairline dividers, indentation, and vertical connector lines (zero nested card boxes).
 * - Cluster and Region groups are collapsed by default so large multi-cluster / multi-region scopes remain compact on mobile.
 * - Strictly reflects deduplicated authorized leaf branches (`allowedBranchIds`).
 */
export const ManagementScopeTree: React.FC<{
  dataScope: DataScopeContext;
  treeModel?: EffectiveScopeTreeModel;
}> = ({ dataScope, treeModel }) => {
  const scopeTree = useMemo(
    () => treeModel ?? buildEffectiveScopeTree(dataScope),
    [dataScope, treeModel]
  );

  const scopeSignature = `${scopeTree.kind}:${scopeTree.branches
    .map((b) => b.branchId)
    .join(",")}`;

  const [expandedRegions, setExpandedRegions] = useState<
    Record<string, boolean>
  >({});
  const [expandedClusters, setExpandedClusters] = useState<
    Record<string, boolean>
  >({});

  useEffect(() => {
    setExpandedRegions({});
    setExpandedClusters({});
  }, [scopeSignature]);

  const hasCollapsibleGroups =
    (scopeTree.kind === "CLUSTER_TREE" && scopeTree.clusters.length > 0) ||
    (scopeTree.kind === "REGION_TREE" && scopeTree.regions.length > 0);

  const allExpanded = useMemo(() => {
    if (scopeTree.kind === "CLUSTER_TREE") {
      return (
        scopeTree.clusters.length > 0 &&
        scopeTree.clusters.every((c) => Boolean(expandedClusters[c.clusterId]))
      );
    }
    if (scopeTree.kind === "REGION_TREE") {
      return (
        scopeTree.regions.length > 0 &&
        scopeTree.regions.every(
          (r) =>
            Boolean(expandedRegions[r.regionId]) &&
            r.clusters.every((c) => Boolean(expandedClusters[c.clusterId]))
        )
      );
    }
    return false;
  }, [expandedClusters, expandedRegions, scopeTree]);

  const handleToggleAll = () => {
    if (allExpanded) {
      setExpandedRegions({});
      setExpandedClusters({});
      return;
    }
    const nextRegions: Record<string, boolean> = {};
    const nextClusters: Record<string, boolean> = {};
    for (const r of scopeTree.regions) {
      nextRegions[r.regionId] = true;
    }
    for (const c of scopeTree.clusters) {
      nextClusters[c.clusterId] = true;
    }
    setExpandedRegions(nextRegions);
    setExpandedClusters(nextClusters);
  };

  return (
    <section
      data-testid="personal-scope-section"
      aria-label="Phạm vi quản lý"
      className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
    >
      <div className="flex items-baseline justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <h2 className="text-sm font-bold text-slate-900 font-display">
            Phạm vi quản lý
          </h2>
          <p className="text-xs text-slate-500 tabular-nums">
            {scopeTree.summaryCountVi}
          </p>
        </div>

        {hasCollapsibleGroups ? (
          <button
            type="button"
            data-testid="scope-toggle-all-btn"
            onClick={handleToggleAll}
            className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-[#558BAD] hover:text-[#446E8A] hover:bg-[#F0F6FA] transition-colors whitespace-nowrap shrink-0"
          >
            {allExpanded ? "Thu gọn tất cả" : "Mở tất cả"}
          </button>
        ) : null}
      </div>

      <div className="pt-2 border-t border-slate-100">
        {scopeTree.kind === "EMPTY" ? (
          <div
            data-testid="scope-empty-state"
            className="py-2 flex items-center gap-2.5 text-xs text-slate-500"
          >
            <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              {scopeTree.emptyMessageVi ?? "Chưa được cấp phạm vi quản lý."}
            </span>
          </div>
        ) : null}

        {scopeTree.kind === "BRANCH_LIST" ? (
          <ul
            data-testid="scope-branch-flat-list"
            className="divide-y divide-slate-100"
          >
            {scopeTree.branches.map((leaf) => (
              <li
                key={leaf.branchId}
                className="py-2.5 first:pt-1 last:pb-0 flex items-start gap-2.5 text-xs text-slate-800"
              >
                <Building2 className="w-4 h-4 text-[#558BAD] shrink-0 mt-0.5" />
                <span className="font-semibold leading-snug break-words">
                  {leaf.branchName}
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        {scopeTree.kind === "CLUSTER_TREE" ? (
          <div className="divide-y divide-slate-100">
            {scopeTree.clusters.map((cluster) => {
              const isOpen = Boolean(expandedClusters[cluster.clusterId]);
              return (
                <div
                  key={cluster.clusterId}
                  className="py-1.5 first:pt-0 last:pb-0"
                >
                  <button
                    type="button"
                    data-testid={`scope-cluster-toggle-${cluster.clusterId}`}
                    aria-expanded={isOpen}
                    onClick={() =>
                      setExpandedClusters((prev) => ({
                        ...prev,
                        [cluster.clusterId]: !prev[cluster.clusterId],
                      }))
                    }
                    className="w-full min-h-[44px] py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-50 rounded-xl px-2 -mx-2 transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FolderTree className="w-4 h-4 text-[#558BAD] shrink-0" />
                      <span className="text-xs font-bold text-slate-900 break-words">
                        {cluster.clusterLabelVi}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 text-xs text-slate-500 tabular-nums">
                      <span>{cluster.leafCount} chi nhánh</span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                  </button>

                  {isOpen ? (
                    <div className="pt-1 pb-2">
                      <BranchLeafList leaves={cluster.branches} />
                    </div>
                  ) : null}
                </div>
              );
            })}

            {scopeTree.unmappedBranches.length > 0 ? (
              <div className="pt-2.5 space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Chi nhánh được cấp quyền trực tiếp (
                  {scopeTree.unmappedBranches.length})
                </span>
                <BranchLeafList leaves={scopeTree.unmappedBranches} />
              </div>
            ) : null}
          </div>
        ) : null}

        {scopeTree.kind === "REGION_TREE" ? (
          <div className="divide-y divide-slate-100">
            {scopeTree.regions.map((region) => {
              const isRegionOpen = Boolean(expandedRegions[region.regionId]);
              return (
                <div
                  key={region.regionId}
                  className="py-1.5 first:pt-0 last:pb-0"
                >
                  <button
                    type="button"
                    data-testid={`scope-region-toggle-${region.regionId}`}
                    aria-expanded={isRegionOpen}
                    onClick={() =>
                      setExpandedRegions((prev) => ({
                        ...prev,
                        [region.regionId]: !prev[region.regionId],
                      }))
                    }
                    className="w-full min-h-[44px] py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-50 rounded-xl px-2 -mx-2 transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Globe2 className="w-4 h-4 text-[#558BAD] shrink-0" />
                      <span className="text-xs font-bold text-slate-900 break-words">
                        {region.regionLabelVi}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 text-xs text-slate-500 tabular-nums">
                      <span>
                        {region.clusterCount} cụm · {region.leafCount} chi nhánh
                      </span>
                      {isRegionOpen ? (
                        <ChevronUp className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                  </button>

                  {isRegionOpen ? (
                    <div className="ml-3 pl-3.5 border-l border-slate-200 space-y-1 pt-1 pb-2">
                      {region.clusters.map((cluster) => {
                        const isClusterOpen = Boolean(
                          expandedClusters[cluster.clusterId]
                        );
                        return (
                          <div key={cluster.clusterId}>
                            <button
                              type="button"
                              data-testid={`scope-cluster-toggle-${cluster.clusterId}`}
                              aria-expanded={isClusterOpen}
                              onClick={() =>
                                setExpandedClusters((prev) => ({
                                  ...prev,
                                  [cluster.clusterId]:
                                    !prev[cluster.clusterId],
                                }))
                              }
                              className="w-full min-h-[42px] py-1.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 rounded-lg px-2 -mx-2 transition-colors"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <FolderTree className="w-3.5 h-3.5 text-[#558BAD] shrink-0" />
                                <span className="text-xs font-semibold text-slate-800 break-words">
                                  {cluster.clusterLabelVi}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0 text-xs text-slate-500 tabular-nums">
                                <span>{cluster.leafCount} chi nhánh</span>
                                {isClusterOpen ? (
                                  <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                                )}
                              </div>
                            </button>

                            {isClusterOpen ? (
                              <div className="pt-0.5 pb-1.5">
                                <BranchLeafList leaves={cluster.branches} />
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}

            {scopeTree.unmappedBranches.length > 0 ? (
              <div className="pt-2.5 space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Chi nhánh được cấp quyền trực tiếp (
                  {scopeTree.unmappedBranches.length})
                </span>
                <BranchLeafList leaves={scopeTree.unmappedBranches} />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
};

/**
 * Manager Personal Workspace (/manager/profile) — R1.2.2 §§6–10 (NAV-02).
 * Minimalist Manager-context personal screen:
 * 1. Manager Identity (Avatar, Full Name, Role / Title)
 * 2. Read-only Hierarchical Effective Data Scope Tree (`Phạm vi quản lý`)
 * 3. Clear Navigation Action: `Chuyển sang App Nhân viên`
 * 4. Demo / QC Role Switcher (`Đổi vai trò kiểm thử`)
 */
export const ManagerPersonalWorkspaceScreen: React.FC = () => {
  const navigate = useNavigate();
  const { personas, activePersona, setActivePersonaById } =
    useManagerApproval();
  const [rolePickerOpen, setRolePickerOpen] = useState(false);

  return (
    <div className="flex flex-col min-h-full bg-slate-50">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 h-14 flex items-center justify-between gap-2">
        <h1 className="text-base font-bold text-slate-900 font-display truncate">
          Cá nhân
        </h1>
      </header>

      <div className="p-4 space-y-3.5 pb-8">
        {/* 1. Manager Identity Block */}
        <section className="bg-white border border-slate-200 rounded-2xl p-4 flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#558BAD] text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
            {activePersona.avatarInitials}
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <h2 className="text-base font-bold text-slate-900 font-display leading-snug break-words">
              {activePersona.displayName}
            </h2>
            <p className="text-xs font-semibold text-[#446E8A] leading-snug">
              {activePersona.permission.roleLabel}
            </p>
            <p className="text-xs text-slate-500 leading-snug break-words">
              {activePersona.title}
            </p>
          </div>
        </section>

        {/* 2. Single Business Section: Phạm vi quản lý */}
        <ManagementScopeTree dataScope={activePersona.dataScope} />

        {/* 3. Clear Workspace Switch: Chuyển sang App Nhân viên */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <button
            type="button"
            data-testid="switch-to-employee-app-btn"
            onClick={() => navigate("/")}
            className="w-full min-h-[54px] px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 active:bg-slate-100/80 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#F0F6FA] text-[#558BAD] flex items-center justify-center shrink-0">
                <ArrowLeftRight className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-bold text-slate-900 block">
                  Chuyển sang App Nhân viên
                </span>
                <span className="text-[11px] text-slate-500 block">
                  Mở không gian chấm công, lịch ca và đơn từ cá nhân
                </span>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </section>

        {/* 4. Demo / QC Role Switcher */}
        {activePersona.isDemoSimulated ? (
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <button
              type="button"
              data-testid="role-picker-toggle-btn"
              aria-expanded={rolePickerOpen}
              onClick={() => setRolePickerOpen((v) => !v)}
              className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <UserCog className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold text-slate-900 block">
                    Đổi vai trò kiểm thử
                  </span>
                  <span className="text-[11px] text-slate-500 block">
                    Đang chọn: {activePersona.permission.roleLabel}
                  </span>
                </div>
              </div>
              {rolePickerOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              )}
            </button>

            {rolePickerOpen ? (
              <div className="px-4 pb-4 pt-1 border-t border-slate-100 divide-y divide-slate-100">
                {personas.map((p) => {
                  const isActive = p.id === activePersona.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      data-testid={`persona-option-${p.id}`}
                      onClick={() => {
                        setActivePersonaById(p.id);
                        setRolePickerOpen(false);
                      }}
                      className={`w-full py-3 px-2.5 -mx-2.5 rounded-xl text-left flex items-start justify-between gap-2.5 transition-colors min-h-[48px] ${
                        isActive ? "bg-[#F0F6FA]" : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-slate-900">
                            {p.displayName}
                          </span>
                          <span className="text-[11px] font-semibold text-[#446E8A]">
                            · {p.permission.roleLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-snug">
                          {p.description}
                        </p>
                      </div>
                      {isActive ? (
                        <Check className="w-4 h-4 text-[#558BAD] shrink-0 mt-0.5" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </div>
  );
};
