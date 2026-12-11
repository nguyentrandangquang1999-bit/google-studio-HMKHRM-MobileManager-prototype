/**
 * HMK HRM Mobile — Manager Approval Suite R1.2.2
 * Supplemental UX Polish, Effective Scope Tree & Shift Formatting Engine Verification Service
 *
 * Governance Guard:
 * Strictly supplemental to the 104 canonical QC scenarios (30 SC + 15 SW + 15 SRC + 24 LV + 12 LVC + 8 XDOM).
 * Never mutates live operational stores; runs on isolated MultiDomainOperationalStore instances.
 */

import { APP_BUILD_ID, APP_BUILD_NOTE } from "@/buildInfo";
import { DEMO_BRANCHES, MANAGER_DEMO_PERSONAS } from "@/data/managerDemoTickets";
import { getManagerBottomNavDestinations } from "@/config/managerModules";
import {
  buildEffectiveScopeTree,
  formatShiftDisplayParts,
  stripTechnicalIdsForOperationalCopy,
} from "@/lib/managerFilterUtils";
import { MultiDomainOperationalStore } from "@/services/multiDomainApprovalStore";
import { LocalDemoShiftSwapApprovalAdapter } from "@/services/shiftSwapApprovalAdapter";
import { LocalDemoSrcApprovalAdapter } from "@/services/shiftRegistrationCancellationAdapter";
import { LocalDemoLeaveApprovalAdapter } from "@/services/leaveApprovalAdapter";
import { buildCanonical104ScenarioManifests } from "@/services/multiDomainQcControllerService";
import type { DataScopeContext } from "@/types/managerTicketApproval";

export type R122EngineEvidenceClass =
  | "PURE_ENGINE_UNIT"
  | "ADAPTER_INTEGRATION";

export interface R122EngineCheckResult {
  id: string;
  evidenceClass: R122EngineEvidenceClass;
  titleVi: string;
  passed: boolean;
  detailVi: string;
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(msg);
  }
}

export function runR122EngineAndAdapterChecks(): R122EngineCheckResult[] {
  const checks: R122EngineCheckResult[] = [];

  const run = (
    id: string,
    evidenceClass: R122EngineEvidenceClass,
    titleVi: string,
    fn: () => string
  ) => {
    try {
      const detailVi = fn();
      checks.push({ id, evidenceClass, titleVi, passed: true, detailVi });
    } catch (err) {
      checks.push({
        id,
        evidenceClass,
        titleVi,
        passed: false,
        detailVi: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const cht = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-cht-nt")!;
  const sup = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-sup-hn")!;
  const om = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-om-north")!;
  const outScope = MANAGER_DEMO_PERSONAS.find(
    (p) => p.id === "mgr-out-of-scope"
  )!;
  const empOnly = MANAGER_DEMO_PERSONAS.find((p) => p.id === "emp-only")!;

  run(
    "R122-ENG-BUILD",
    "PURE_ENGINE_UNIT",
    "Định danh phiên bản R1.3.0 (10/12/2026 23:55), bảo toàn 104 kịch bản gốc và 12 kịch bản FRS mới (116 kịch bản)",
    () => {
      assert(
        APP_BUILD_NOTE === "HMK Mobile — Manager Approval Suite R1.3.0" &&
          APP_BUILD_ID === "10/12/2026 23:55",
        `Sai lệch APP_BUILD_NOTE/APP_BUILD_ID: ${APP_BUILD_NOTE} / ${APP_BUILD_ID}`
      );
      const store = new MultiDomainOperationalStore();
      const manifests = buildCanonical104ScenarioManifests(store);
      const baselineCount = manifests.filter(
        (m) => m.isBaselineR12Scenario
      ).length;
      assert(
        manifests.length === 116 && baselineCount === 104,
        `Danh mục chuẩn phải bảo toàn 104 kịch bản gốc trong tổng 116 kịch bản, thực tế: total=${manifests.length}, baseline=${baselineCount}`
      );
      return "APP_BUILD_NOTE, APP_BUILD_ID, 104 kịch bản gốc và 12 kịch bản FRS mới khớp tuyệt đối.";
    }
  );

  run(
    "R122-ENG-NAV",
    "PURE_ENGINE_UNIT",
    "Đích điều hướng thứ 5 đổi thành Cá nhân (/manager/profile) trên mọi vai trò",
    () => {
      const dests = getManagerBottomNavDestinations(cht.permission, {
        attendancePending: 3,
        shiftSwapWaitingManager: 2,
        srcPending: 1,
        leavePending: 2,
        leaveCancelPending: 1,
      });
      const last = dests[dests.length - 1];
      assert(
        last.key === "PERSONAL" &&
          last.labelVi === "Cá nhân" &&
          last.targetRoute === "/manager/profile" &&
          !dests.some((d) => d.labelVi === "App NV"),
        "Đích cuối thanh điều hướng chưa chuyển sang Cá nhân (/manager/profile)"
      );
      return "Thanh điều hướng dưới cùng hiển thị đúng Cá nhân -> /manager/profile.";
    }
  );

  run(
    "R122-ENG-SCOPE-TREE",
    "PURE_ENGINE_UNIT",
    "Cây Phạm vi quản lý hiệu lực: Cửa hàng, Cụm, Vùng, lọc lá cụm bán phần, khử trùng lặp và phạm vi rỗng",
    () => {
      // 1. Store Manager (BRANCH_LIST)
      const chtTree = buildEffectiveScopeTree(cht.dataScope);
      assert(
        chtTree.kind === "BRANCH_LIST" &&
          chtTree.canonicalLeafCount === 2 &&
          chtTree.branches.map((b) => b.branchId).join(",") === "br-nt,br-cg",
        "Cây phạm vi CHT phải hiển thị danh sách phẳng 2 chi nhánh được giao"
      );

      // 2. Cluster Supervisor (CLUSTER_TREE)
      const supTree = buildEffectiveScopeTree(sup.dataScope);
      assert(
        supTree.kind === "CLUSTER_TREE" &&
          supTree.clusters.length === 1 &&
          supTree.canonicalLeafCount === 3,
        "Giám sát cụm HN-01 phải nhóm đúng 1 cụm với 3 chi nhánh"
      );

      // Synthetic 2-cluster Supervisor scope (HN-01 + HCM-01)
      const multiClusterScope: DataScopeContext = {
        scopeLevel: "CLUSTER",
        scopeSummaryLabel: "Cụm Hà Nội & Cụm TP.HCM",
        regionIds: ["REG-NORTH", "REG-SOUTH"],
        clusterIds: ["CL-HN-01", "CL-HCM-01"],
        allowedBranchIds: ["br-nt", "br-cg", "br-hd", "br-q1"],
        allowedBranchNames: [],
      };
      const multiClTree = buildEffectiveScopeTree(multiClusterScope);
      assert(
        multiClTree.kind === "CLUSTER_TREE" &&
          multiClTree.clusters.length === 2 &&
          multiClTree.canonicalLeafCount === 4,
        "Giám sát đa cụm phải hiển thị cây 2 cụm với đúng 4 chi nhánh được cấp"
      );

      // 3. Operations Manager Region scope (REGION_TREE)
      const omTree = buildEffectiveScopeTree(om.dataScope);
      assert(
        omTree.kind === "REGION_TREE" &&
          omTree.regions.length === 1 &&
          omTree.clusters.length === 2 &&
          omTree.canonicalLeafCount === 4,
        `OM Miền Bắc phải hiển thị cây Vùng -> 2 Cụm -> 4 Chi nhánh (thực tế: ${omTree.canonicalLeafCount})`
      );

      // 4. Partial-Cluster Leaf-Only Safety (1 of 3 branches in CL-HN-01)
      const ntBranchName =
        DEMO_BRANCHES.find((b) => b.id === "br-nt")?.name ?? "HMK Nguyễn Trãi";
      const partialClusterScope: DataScopeContext = {
        scopeLevel: "CLUSTER",
        scopeSummaryLabel: "Phạm vi một phần Cụm Hà Nội",
        regionIds: ["REG-NORTH"],
        clusterIds: ["CL-HN-01"],
        allowedBranchIds: ["br-nt"],
        allowedBranchNames: [ntBranchName],
      };
      const partialTree = buildEffectiveScopeTree(partialClusterScope);
      assert(
        partialTree.canonicalLeafCount === 1 &&
          partialTree.clusters.length === 1 &&
          partialTree.clusters[0].branches.length === 1 &&
          partialTree.clusters[0].branches[0].branchId === "br-nt",
        "Cụm bán phần tuyệt đối chỉ được hiển thị đúng 1 chi nhánh có hiệu lực (không phình thành 3 chi nhánh)"
      );

      // 5. Deduplication Safety
      const dupScope: DataScopeContext = {
        scopeLevel: "BRANCH",
        scopeSummaryLabel: "Trùng ID kiểm thử",
        regionIds: ["REG-NORTH"],
        clusterIds: ["CL-HN-01"],
        allowedBranchIds: ["br-nt", "br-nt", "br-cg", "br-cg"],
        allowedBranchNames: [],
      };
      const dupTree = buildEffectiveScopeTree(dupScope);
      assert(
        dupTree.canonicalLeafCount === 2 && dupTree.branches.length === 2,
        "Phải khử trùng lặp branchId chính xác (2 chi nhánh duy nhất)"
      );

      // 6. Empty / None Scope & Single Out-of-scope Store
      const emptyTree = buildEffectiveScopeTree(empOnly.dataScope);
      const outTree = buildEffectiveScopeTree(outScope.dataScope);
      assert(
        emptyTree.kind === "EMPTY" && emptyTree.canonicalLeafCount === 0,
        "Phạm vi NONE phải hiển thị trạng thái rỗng an toàn"
      );
      assert(
        outTree.canonicalLeafCount === 1 &&
          outTree.branches[0].branchId === "br-q1",
        "CHT Quận 1 chỉ được hiển thị đúng 1 chi nhánh Quận 1"
      );

      return "Đã kiểm chứng toàn diện 6 trường hợp Cây Phạm vi quản lý hiệu lực.";
    }
  );

  run(
    "R122-ENG-SHIFT-FORMAT",
    "PURE_ENGINE_UNIT",
    "Chuẩn hóa hiển thị khung giờ ca (khử lặp 08:00-16:00 và tách bạch Tên ca mẫu vs Khung giờ làm việc khi lệch như LVC-2026-003)",
    () => {
      const store = new MultiDomainOperationalStore();
      const normalShift = store.state.shifts.find(
        (s) => s.shiftInstanceId === "SH-SW-01"
      )!;
      const pNormal = formatShiftDisplayParts(normalShift);
      assert(
        pNormal.cleanShiftName === "Ca Sáng Tiêu chuẩn" &&
          pNormal.actualTimeRange === "08:00–16:00" &&
          pNormal.hasTemplateScheduleMismatch === false &&
          !pNormal.cleanShiftName.includes("(08:00 - 16:00)"),
        `Khử lặp khung giờ ca chuẩn chưa đúng: ${pNormal.cleanShiftName}`
      );

      const mismatchShift = store.state.shifts.find(
        (s) => s.shiftInstanceId === "SH-LVC-03B"
      )!;
      const pMismatch = formatShiftDisplayParts(mismatchShift);
      assert(
        pMismatch.hasTemplateScheduleMismatch === true &&
          pMismatch.embeddedTemplateRange === "08:00–16:00" &&
          pMismatch.actualTimeRange === "14:30–22:30",
        "Phải nhận diện đúng ca có Tên ca mẫu chứa giờ khác với Khung giờ làm việc thực tế (SH-LVC-03B)"
      );

      const cleanedCopy = stripTechnicalIdsForOperationalCopy(
        "Ca làm việc đang có phân công ACTIVE (ASG-LV-03)."
      );
      assert(
        !cleanedCopy.includes("ASG-LV-03"),
        `Chưa ẩn mã kỹ thuật nội bộ trong câu tóm tắt vận hành: ${cleanedCopy}`
      );

      return "Chuẩn hóa tên ca, khung giờ thực tế và ẩn mã kỹ thuật vận hành chính xác.";
    }
  );

  run(
    "R122-ADP-4DOMAINS",
    "ADAPTER_INTEGRATION",
    "Bảo toàn toàn vẹn logic lọc và thẩm quyền phê duyệt trên cả 4 miền sau khi nâng cấp UI R1.2.2",
    () => {
      const store = new MultiDomainOperationalStore();
      const sw = new LocalDemoShiftSwapApprovalAdapter(store);
      const src = new LocalDemoSrcApprovalAdapter(store);
      const lv = new LocalDemoLeaveApprovalAdapter(store);

      const swRes = sw.listShiftSwaps(cht, { statuses: ["WAITING_MANAGER"] });
      const srcRes = src.listSrcRequests(cht, { statuses: ["PENDING"] });
      const lvRes = lv.listLeaveRequests(cht, { statuses: ["PENDING"] });
      const lvcRes = lv.listLeaveCancelRequests(cht, { statuses: ["PENDING"] });

      assert(
        swRes.ok &&
          swRes.data.items.length > 0 &&
          swRes.data.filterOptions.shifts.every(
            (opt) =>
              !opt.label.includes("(08:00 - 16:00)") && Boolean(opt.subLabel)
          ),
        "Tùy chọn lọc Ca làm việc bên Đổi ca phải được tách dòng gọn gàng, không lặp giờ"
      );
      assert(
        srcRes.ok &&
          srcRes.data.items.length > 0 &&
          lvRes.ok &&
          lvRes.data.items.length > 0 &&
          lvcRes.ok &&
          lvcRes.data.items.length > 0,
        "Danh sách chờ duyệt trên cả 4 miền phải phản hồi hợp lệ"
      );
      return "Cả 4 adapter Đổi ca, Hủy ĐK ca, Nghỉ phép, Hủy nghỉ phép phản hồi chính xác.";
    }
  );

  return checks;
}
