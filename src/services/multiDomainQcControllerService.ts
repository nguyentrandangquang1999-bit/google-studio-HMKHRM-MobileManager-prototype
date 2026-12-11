/**
 * HMK HRM Mobile — Shared Multi-Domain QC Engine & Scenario Verification Service (R1.2.3)
 *
 * Single canonical QC engine powering QC Hub + all 7 Dedicated Domain QC Controllers.
 * Enforces:
 * - QC-03: Deep status/code/Vietnamese-detail assertions + zero-mutation guards on all guard scenarios
 * - QC-04: Honest separation of EXECUTABLE_FULL_PATH_PASS, EXPECTED_GUARD_PASS, CONTRACT_PENDING_GUARD_PASS
 * - QC-05: Full 4-domain RBAC & Effective Data Scope verification in XDOM-08 (SW, SRC, LV, and LVC)
 * - QC-06: Fail-closed scenario dispatch (unknown scenarioId returns INVALID_SCENARIO_ID, never falls through)
 */

import { APP_BUILD_ID } from "@/buildInfo";
import { MANAGER_DEMO_PERSONAS } from "@/data/managerDemoTickets";
import { managerTicketApprovalAdapter } from "@/services/managerTicketApprovalAdapter";
import {
  formatNowVietnamDisplay,
  MultiDomainOperationalStore,
  multiDomainApprovalStore,
} from "@/services/multiDomainApprovalStore";
import { LocalDemoShiftSwapApprovalAdapter } from "@/services/shiftSwapApprovalAdapter";
import { LocalDemoSrcApprovalAdapter } from "@/services/shiftRegistrationCancellationAdapter";
import {
  LocalDemoLeaveApprovalAdapter,
  runLv28SubordinateVariantsVerification,
} from "@/services/leaveApprovalAdapter";
import { isVerificationEvidenceStale } from "@/services/qcReviewPersistenceService";
import {
  executeIsolatedAttendanceScenarioVerification,
  resolveAttendanceQcCanonicalSpec,
  resolveAttendanceQcExecutionStatus,
  resolveAttendanceQcExpectedGuardLabelVi,
} from "@/services/attendanceQcVerificationHelper";
import {
  BASELINE_R12_SCENARIO_IDS,
  DEDICATED_QC_CONTROLLER_ROUTES,
  MULTI_DOMAIN_CATALOG_ENTRIES,
  NEW_R123_FRS_SCENARIO_IDS,
  QC_CATEGORY_LABELS_VI,
} from "@/services/qcScenarioCatalogData";
import type {
  HumanBaReviewStatus,
  QcDeepAssertionResult,
  QcDomainKey,
  QcHumanBaReviewRecord,
  QcResultClassification,
  QcScenarioCategoryKey,
  QcScenarioManifest,
  QcScenarioRunVerificationResult,
} from "@/types/managerMultiDomainApproval";

export {
  BASELINE_R12_SCENARIO_IDS,
  DEDICATED_QC_CONTROLLER_ROUTES,
  NEW_R123_FRS_SCENARIO_IDS,
  QC_CATEGORY_LABELS_VI,
};

const BASELINE_SET = new Set<string>(BASELINE_R12_SCENARIO_IDS);

function findPersonaSummary(personaId: string): { labelVi: string; scopeVi: string } {
  const p = MANAGER_DEMO_PERSONAS.find((x) => x.id === personaId);
  if (!p) return { labelVi: personaId, scopeVi: "Theo phân quyền hiện hành" };
  return {
    labelVi: `${p.displayName} — ${p.title}`,
    scopeVi: `${p.dataScope.scopeLevel}: ${p.dataScope.scopeSummaryLabel}`,
  };
}

function parseViDateTimeMs(display: string | null | undefined): number | null {
  if (!display) return null;
  const m = display.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})$/);
  if (!m) return null;
  const [, dd, mm, yyyy, hh, min] = m;
  const ms = Date.parse(`${yyyy}-${mm}-${dd}T${hh}:${min}:00+07:00`);
  return Number.isNaN(ms) ? null : ms;
}

export function getDomainTitleVi(domain: QcDomainKey): string {
  switch (domain) {
    case "ATTENDANCE":
      return "Ticket chấm công";
    case "SHIFT_SWAP":
      return "Đổi ca";
    case "SHIFT_REGISTRATION_CANCELLATION":
      return "Hủy đăng ký ca";
    case "LEAVE_REQUEST":
      return "Đơn nghỉ phép";
    case "LEAVE_CANCEL_REQUEST":
      return "Đơn hủy nghỉ phép";
    case "CROSS_DOMAIN":
      return "Liên miền";
  }
}

export function getDomainShortCode(domain: QcDomainKey): string {
  switch (domain) {
    case "ATTENDANCE":
      return "SC";
    case "SHIFT_SWAP":
      return "SW";
    case "SHIFT_REGISTRATION_CANCELLATION":
      return "SRC";
    case "LEAVE_REQUEST":
      return "LV";
    case "LEAVE_CANCEL_REQUEST":
      return "LVC";
    case "CROSS_DOMAIN":
      return "XDOM";
  }
}

export function getDomainGroupLabelVi(
  domain: QcDomainKey,
  manifests?: QcScenarioManifest[]
): string {
  const countSuffix = manifests
    ? ` · ${manifests.filter((m) => m.domain === domain).length} kịch bản`
    : "";
  return `${getDomainTitleVi(domain)} (${getDomainShortCode(domain)})${countSuffix}`;
}

export function getDomainCategories(
  domain: QcDomainKey
): Array<{ key: QcScenarioCategoryKey; labelVi: string }> {
  const map: Record<QcDomainKey, QcScenarioCategoryKey[]> = {
    ATTENDANCE: ["ATT_BASELINE_ACCEPTED"],
    SHIFT_SWAP: [
      "SW_APPROVE_REJECT",
      "SW_RECIPIENT_ELIGIBILITY_GUARD",
      "SW_TIME_FENCE_BUDGET_SCOPE",
      "SW_CONCURRENCY_CONTRACT",
    ],
    SHIFT_REGISTRATION_CANCELLATION: [
      "SRC_APPROVE_REJECT_QUOTA",
      "SRC_TERMINAL_WITHDRAW_AUTO_CLOSE",
      "SRC_PROBATION_RECURRING_RESUBMIT",
      "SRC_RACE_CONCURRENCY_SCOPE",
    ],
    LEAVE_REQUEST: [
      "LV_CONVERSION_POLICY_SNAPSHOT",
      "LV_DAILY_BUCKET_CAP_ORDER",
      "LV_UNPAID_BALANCE_CONFLICT",
      "LV_ROSTER_SWAP_CLEANUP",
      "LV_HISTORICAL_GOVERNANCE_SCOPE",
    ],
    LEAVE_CANCEL_REQUEST: [
      "LVC_APPROVE_REJECT_REVERSAL",
      "LVC_DAILY_CAP_BUCKET_RECOMPUTE",
      "LVC_PAST_LOCKED_LIFECYCLE_GUARD",
      "LVC_NO_AUTO_RESTORE_SCOPE",
    ],
    CROSS_DOMAIN: [
      "XDOM_LEAVE_VS_SWAP",
      "XDOM_SRC_VS_ROSTER",
      "XDOM_MISSING_BOTH_BUCKET",
      "XDOM_RBAC_EFFECTIVE_SCOPE",
    ],
  };
  return map[domain].map((key) => ({ key, labelVi: QC_CATEGORY_LABELS_VI[key] }));
}

export interface QcDomainRollupMetrics {
  total: number;
  totalScenarios: number;
  baselineCount: number;
  baselineScenarios: number;
  newFrsCount: number;
  newFrsScenarios: number;
  baAcceptedCount: number;
  baAcceptedPriorBaselineCount: number;
  baAcceptedPriorBaseline: number;
  baAcceptedByHumanCount: number;
  baAcceptedByHumanBa: number;
  baInReviewCount: number;
  baInReview: number;
  baNeedsRemediationCount: number;
  baNeedsRemediation: number;
  baNotReviewedCount: number;
  baNotReviewed: number;
  execFullPathPassCount: number;
  autoFullPathPass: number;
  execGuardPassCount: number;
  autoExpectedGuardPass: number;
  execHistoricalReadOnlyPassCount: number;
  autoHistoricalReadOnlyPass: number;
  execContractPendingGuardPassCount: number;
  autoContractPendingGuardPass: number;
  currentVerifiedPassTotal: number;
  execFailedCount: number;
  execNotRunCount: number;
  staleEvidenceCount: number;
  autoStaleCount: number;
  unresolvedContractOrAuthorityCount: number;
}

export function resolveEffectiveBaReviewStatus(
  manifest: QcScenarioManifest,
  baReviewRecords: Record<string, QcHumanBaReviewRecord>
): HumanBaReviewStatus {
  return baReviewRecords[manifest.scenarioId]?.status ?? manifest.humanBaReviewStatus;
}

export function computeQcDomainRollupMetrics(
  manifests: QcScenarioManifest[],
  baReviewRecords: Record<string, QcHumanBaReviewRecord>,
  verificationResults: Record<string, QcScenarioRunVerificationResult>,
  currentBuildId: string = APP_BUILD_ID,
  currentRevision = 0
): QcDomainRollupMetrics {
  let baselineCount = 0;
  let newFrsCount = 0;
  let baAcceptedPriorBaselineCount = 0;
  let baAcceptedByHumanCount = 0;
  let baInReviewCount = 0;
  let baNeedsRemediationCount = 0;
  let baNotReviewedCount = 0;
  let execFullPathPassCount = 0;
  let execGuardPassCount = 0;
  let execHistoricalReadOnlyPassCount = 0;
  let execContractPendingGuardPassCount = 0;
  let execFailedCount = 0;
  let execNotRunCount = 0;
  let staleEvidenceCount = 0;
  let unresolvedContractOrAuthorityCount = 0;

  for (const m of manifests) {
    if (m.isBaselineR12Scenario) baselineCount += 1;
    else newFrsCount += 1;

    if (
      m.qcExecutionStatus === "CONTRACT_PENDING" ||
      m.qcExecutionStatus === "BUSINESS_AUTHORITY_PENDING" ||
      Boolean(m.pendingContractNoteVi)
    ) {
      unresolvedContractOrAuthorityCount += 1;
    }

    const baStatus = resolveEffectiveBaReviewStatus(m, baReviewRecords);
    if (baStatus === "ACCEPTED_IN_PRIOR_BASELINE") baAcceptedPriorBaselineCount += 1;
    else if (baStatus === "ACCEPTED_BY_HUMAN_BA") baAcceptedByHumanCount += 1;
    else if (baStatus === "IN_REVIEW") baInReviewCount += 1;
    else if (baStatus === "NEEDS_REMEDIATION") baNeedsRemediationCount += 1;
    else baNotReviewedCount += 1;

    const vr = verificationResults[m.scenarioId];
    if (!vr) {
      execNotRunCount += 1;
    } else {
      const isStale = isVerificationEvidenceStale(
        vr,
        currentBuildId,
        currentRevision
      );
      // FIX-06: Stale evidence runs are strictly excluded from active current-build PASS totals!
      if (isStale) {
        staleEvidenceCount += 1;
      } else if (
        !vr.passed ||
        vr.resultClassification === "FAIL" ||
        vr.resultClassification === "READ_ONLY_VERIFICATION" ||
        vr.resultClassification === "INVALID_SCENARIO_ID"
      ) {
        execFailedCount += 1;
      } else if (vr.resultClassification === "CONTRACT_PENDING_GUARD_PASS") {
        execContractPendingGuardPassCount += 1;
      } else if (vr.resultClassification === "HISTORICAL_READ_ONLY_PASS") {
        execHistoricalReadOnlyPassCount += 1;
      } else if (vr.resultClassification === "EXPECTED_GUARD_PASS") {
        execGuardPassCount += 1;
      } else if (vr.resultClassification === "EXECUTABLE_FULL_PATH_PASS") {
        execFullPathPassCount += 1;
      }
    }
  }

  const currentVerifiedPassTotal =
    execFullPathPassCount +
    execGuardPassCount +
    execHistoricalReadOnlyPassCount +
    execContractPendingGuardPassCount;

  return {
    total: manifests.length,
    totalScenarios: manifests.length,
    baselineCount,
    baselineScenarios: baselineCount,
    newFrsCount,
    newFrsScenarios: newFrsCount,
    baAcceptedCount: baAcceptedPriorBaselineCount + baAcceptedByHumanCount,
    baAcceptedPriorBaselineCount,
    baAcceptedPriorBaseline: baAcceptedPriorBaselineCount,
    baAcceptedByHumanCount,
    baAcceptedByHumanBa: baAcceptedByHumanCount,
    baInReviewCount,
    baInReview: baInReviewCount,
    baNeedsRemediationCount,
    baNeedsRemediation: baNeedsRemediationCount,
    baNotReviewedCount,
    baNotReviewed: baNotReviewedCount,
    execFullPathPassCount,
    autoFullPathPass: execFullPathPassCount,
    execGuardPassCount,
    autoExpectedGuardPass: execGuardPassCount,
    execHistoricalReadOnlyPassCount,
    autoHistoricalReadOnlyPass: execHistoricalReadOnlyPassCount,
    execContractPendingGuardPassCount,
    autoContractPendingGuardPass: execContractPendingGuardPassCount,
    currentVerifiedPassTotal,
    execFailedCount,
    execNotRunCount,
    staleEvidenceCount,
    autoStaleCount: staleEvidenceCount,
    unresolvedContractOrAuthorityCount,
  };
}

export function buildCanonicalScenarioManifests(
  store: MultiDomainOperationalStore = multiDomainApprovalStore
): QcScenarioManifest[] {
  // 1. Existing 30 Attendance Ticket Scenarios (SC-01..SC-30)
  const rawTickets = managerTicketApprovalAdapter.getAllRawTicketsForDemoLauncher();
  const attStatusVi: Record<string, string> = {
    PENDING: "Chờ duyệt",
    APPROVED: "Đã duyệt",
    REJECTED: "Từ chối",
    CANCELLED: "Đã hủy",
  };

  const attendanceManifests: QcScenarioManifest[] = rawTickets.map((t) => {
    const bId = t.employee.branchId;
    const requiredPersonaId =
      bId === "br-q1"
        ? "mgr-cht-nt"
        : bId === "br-hp"
        ? "mgr-om-north"
        : bId === "br-hd"
        ? "mgr-sup-hn"
        : "mgr-cht-nt";
    const persona = findPersonaSummary(requiredPersonaId);
    const depPlan = store.getScenarioResetDependencyPlan(t.scenarioCode);
    const execStatus = resolveAttendanceQcExecutionStatus(t.scenarioCode);
    const canonicalSpec = resolveAttendanceQcCanonicalSpec(t.scenarioCode);
    const expectedGuardLabelVi =
      canonicalSpec?.expectedGuardOrErrorCodeVi ??
      resolveAttendanceQcExpectedGuardLabelVi(t.scenarioCode);
    const frsRefs = [
      {
        packId: "ATTENDANCE-FRS" as const,
        clauseRef: "Core FRS v1.4.4.2 · Option E / E2.2 · HH-764 · R1.1.1.12",
        ruleSummaryVi:
          canonicalSpec?.businessObjectiveVi ??
          `Kịch bản chuẩn Chấm công ${t.scenarioCode} (${t.violationLabel}) đã nghiệm thu ở baseline R1.1.1.12 và có bộ kiểm chứng thực thi cô lập ở bản dựng hiện tại.`,
        provenance: "FRS_DERIVED_AUTHORITY" as const,
      },
    ];
    return {
      scenarioId: t.scenarioCode,
      domain: "ATTENDANCE",
      isBaselineR12Scenario: true,
      categoryKey: "ATT_BASELINE_ACCEPTED",
      categoryLabelVi: QC_CATEGORY_LABELS_VI.ATT_BASELINE_ACCEPTED,
      titleVi: t.scenarioTitle,
      businessObjectiveVi:
        canonicalSpec?.businessObjectiveVi ??
        `Bảo toàn 100% kịch bản chuẩn Chấm công ${t.scenarioCode} (${t.violationLabel}) từ baseline R1.1.1.12 và thực thi kiểm chứng hồi quy cô lập trên bản dựng hiện tại.`,
      frsAuthorities: ["Core FRS v1.4.4.2", "Option E / E2.2", "HH-764", "R1.1.1.12"],
      frsAuthorityRefs: frsRefs,
      requiredPersonaId,
      requiredPersonaLabelVi: persona.labelVi,
      targetRoute: `/manager/approvals/tickets/${t.id}`,
      dedicatedControllerRoute: DEDICATED_QC_CONTROLLER_ROUTES.ATTENDANCE,
      primaryEntityId: t.id,
      businessRequestStatusCode: t.status,
      businessRequestStatusLabelVi: attStatusVi[t.status] ?? t.status,
      qcExecutionStatus: execStatus,
      humanBaReviewStatus: "ACCEPTED_IN_PRIOR_BASELINE",
      preconditionsVi: [
        `Ticket ${t.ticketCode} (${t.violationLabel} — ${t.employee.branchName})`,
      ],
      expectedOutcomeVi: canonicalSpec
        ? [canonicalSpec.expectedStateTransitionVi, canonicalSpec.expectedBusinessImpactVi]
        : [expectedGuardLabelVi],
      expectedGuardsVi: [
        "RBAC + Data Visibility Scope + Kỳ công + Evidence Gate + Bất biến Raw Actual",
      ],
      linkedCrossDomainScenarioIds: t.scenarioCode === "SC-09" ? ["XDOM-07"] : [],
      reviewGuide: {
        scenarioId: t.scenarioCode,
        titleVi: t.scenarioTitle,
        domainLabelVi: "Ticket chấm công",
        categoryLabelVi: QC_CATEGORY_LABELS_VI.ATT_BASELINE_ACCEPTED,
        frsTraceabilitySummaryVi:
          "Core FRS v1.4.4.2 · Option E / E2.2 · HH-764 · R1.1.1.12",
        requiredPersonaVi: persona.labelVi,
        effectiveDataScopeVi: persona.scopeVi,
        seededPreconditionsVi: [
          `Ticket ${t.ticketCode} (${t.violationLabel}) tại ${t.employee.branchName}`,
        ],
        recommendedReviewStepsVi: [
          `1. Nhấn "Chạy kiểm chứng" để thực thi kiểm chứng hồi quy cô lập trên bản dựng hiện tại (tách biệt với trạng thái nghiệm thu baseline trước).`,
          `2. Nhấn "Mở kịch bản" để chuyển đúng Persona và mở màn hình chi tiết ${t.ticketCode}.`,
          `3. Đối soát thông tin ca, bằng chứng, Raw Actual bất biến và thanh điều hướng QC ở đầu trang.`,
        ],
        expectedOperationalUiBehaviorVi: canonicalSpec
          ? [canonicalSpec.expectedBusinessImpactVi]
          : [expectedGuardLabelVi],
        expectedStateTransitionVi: canonicalSpec?.expectedStateTransitionVi,
        expectedBusinessImpactVi: canonicalSpec?.expectedBusinessImpactVi,
        expectedGuardOrErrorCodeVi: expectedGuardLabelVi,
        expectedStateChangesVi: canonicalSpec
          ? [canonicalSpec.expectedStateTransitionVi]
          : [expectedGuardLabelVi],
        expectedNonMutationsVi: canonicalSpec?.expectedNonMutationsVi ?? [
          "Bảo toàn bất biến rawAttendanceFacts; không ảnh hưởng dữ liệu Đổi ca, Hủy ĐK ca và Nghỉ phép",
        ],
        verificationScopeBoundaryVi: canonicalSpec?.verificationScopeBoundaryVi,
        knownOpenIssuesOrContractNotesVi:
          canonicalSpec?.knownOpenIssuesOrContractNotesVi ?? null,
      },
      dependencyPlan: depPlan,
      dependencyGroupId: depPlan.dependencyGroupId,
    };
  });

  // Live status resolvers for Multi-Domain
  const resolveLiveStatus = (
    domain: Exclude<QcDomainKey, "ATTENDANCE">,
    scenarioId: string,
    reqId: string
  ): { code: string; labelVi: string } => {
    const swMap: Record<string, string> = {
      WAITING_PEER: "Chờ đồng nghiệp",
      WAITING_MANAGER: "Chờ quản lý duyệt",
      APPROVED: "Đã duyệt",
      REJECTED: "Đã từ chối",
      CANCELLED: "Đã hủy",
      EXPIRED: "Hết hạn",
      INVALIDATED_BY_LEAVE: "Hủy do ca nghỉ phép",
    };
    const srcMap: Record<string, string> = {
      PENDING: "Chờ duyệt",
      APPROVED: "Đã duyệt hủy",
      REJECTED: "Từ chối yêu cầu",
      WITHDRAWN: "NV đã thu hồi",
      AUTO_REJECTED: "Tự động đóng",
    };
    const lvMap: Record<string, string> = {
      DRAFT: "Nháp",
      PENDING: "Chờ duyệt",
      APPROVED: "Đã duyệt",
      REJECTED: "Từ chối",
      CANCELLED: "Đã hủy",
      AUTO_REJECTED: "Tự động đóng",
    };
    const lvcMap: Record<string, string> = {
      PENDING: "Chờ duyệt",
      APPROVED: "Đã duyệt hủy phép",
      REJECTED: "Từ chối hủy phép",
      AUTO_REJECTED: "Tự động đóng",
    };

    if (domain === "SHIFT_SWAP") {
      const code =
        store.state.shiftSwaps.find((x) => x.requestId === reqId)?.status ??
        "WAITING_MANAGER";
      return { code, labelVi: swMap[code] ?? code };
    }
    if (domain === "SHIFT_REGISTRATION_CANCELLATION") {
      const code =
        store.state.srcRequests.find((x) => x.requestId === reqId)?.status ?? "PENDING";
      return { code, labelVi: srcMap[code] ?? code };
    }
    if (domain === "LEAVE_REQUEST") {
      const code =
        store.state.leaveRequests.find((x) => x.requestId === reqId)?.status ?? "PENDING";
      return { code, labelVi: lvMap[code] ?? code };
    }
    if (domain === "LEAVE_CANCEL_REQUEST") {
      if (scenarioId === "LVC-14") {
        const code =
          store.state.leaveRequests.find((x) => x.requestId === reqId)?.status ??
          "PENDING";
        return { code, labelVi: `Đơn gốc: ${lvMap[code] ?? code}` };
      }
      const code =
        store.state.leaveCancelRequests.find((x) => x.cancelRequestId === reqId)
          ?.status ?? "PENDING";
      return { code, labelVi: lvcMap[code] ?? code };
    }

    // CROSS_DOMAIN compound labels
    if (scenarioId === "XDOM-01") {
      const lvCode =
        store.state.leaveRequests.find((x) => x.requestId === "LV-XDOM-01")?.status ??
        "PENDING";
      const swCode =
        store.state.shiftSwaps.find((x) => x.requestId === "SW-XDOM-01")?.status ??
        "WAITING_MANAGER";
      return {
        code: `${lvCode}|${swCode}`,
        labelVi: `Nghỉ phép: ${lvMap[lvCode] ?? lvCode} · Đổi ca: ${swMap[swCode] ?? swCode}`,
      };
    }
    if (scenarioId === "XDOM-02") {
      const swCode =
        store.state.shiftSwaps.find((x) => x.requestId === "SW-XDOM-02")?.status ??
        "WAITING_MANAGER";
      const lvCode =
        store.state.leaveRequests.find((x) => x.requestId === "LV-XDOM-02")?.status ??
        "PENDING";
      return {
        code: `${swCode}|${lvCode}`,
        labelVi: `Đổi ca: ${swMap[swCode] ?? swCode} · Nghỉ phép: ${lvMap[lvCode] ?? lvCode}`,
      };
    }
    if (scenarioId === "XDOM-08") {
      return { code: "RBAC_SCOPE_GUARD", labelVi: "Kiểm chứng phân quyền 4 miền" };
    }
    if (scenarioId === "XDOM-05" || scenarioId === "XDOM-06" || scenarioId === "XDOM-09") {
      const code =
        store.state.srcRequests.find((x) => x.requestId === reqId)?.status ?? "PENDING";
      return { code, labelVi: srcMap[code] ?? code };
    }
    const lvCode =
      store.state.leaveRequests.find((x) => x.requestId === reqId)?.status ?? "PENDING";
    return { code: lvCode, labelVi: lvMap[lvCode] ?? lvCode };
  };

  const multiDomainManifests: QcScenarioManifest[] = MULTI_DOMAIN_CATALOG_ENTRIES.map(
    (entry) => {
      const personaId = entry.persona ?? "mgr-cht-nt";
      const persona = findPersonaSummary(personaId);
      const liveStatus = resolveLiveStatus(entry.domain, entry.id, entry.reqId);
      const depPlan = store.getScenarioResetDependencyPlan(entry.id);
      const catLabel = QC_CATEGORY_LABELS_VI[entry.cat];
      const domainLabel = getDomainTitleVi(entry.domain);
      const provenance = entry.provenance ?? "FRS_DERIVED_AUTHORITY";

      return {
        scenarioId: entry.id,
        domain: entry.domain,
        isBaselineR12Scenario: BASELINE_SET.has(entry.id),
        categoryKey: entry.cat,
        categoryLabelVi: catLabel,
        titleVi: entry.title,
        businessObjectiveVi: entry.obj,
        frsAuthorities: entry.auth,
        frsAuthorityRefs: entry.auth.map((clause) => ({
          packId: entry.packId,
          clauseRef: clause,
          ruleSummaryVi: entry.obj,
          provenance,
        })),
        requiredPersonaId: personaId,
        requiredPersonaLabelVi: persona.labelVi,
        targetRoute: entry.targetRoute,
        dedicatedControllerRoute: DEDICATED_QC_CONTROLLER_ROUTES[entry.domain],
        primaryEntityId: entry.reqId,
        businessRequestStatusCode: liveStatus.code,
        businessRequestStatusLabelVi: liveStatus.labelVi,
        qcExecutionStatus: entry.exec,
        humanBaReviewStatus: "NOT_REVIEWED",
        preconditionsVi: entry.pre,
        expectedOutcomeVi: entry.out,
        expectedGuardsVi: entry.guards,
        linkedCrossDomainScenarioIds: entry.linkedXdom ?? [],
        reviewGuide: {
          scenarioId: entry.id,
          titleVi: entry.title,
          domainLabelVi: domainLabel,
          categoryLabelVi: catLabel,
          frsTraceabilitySummaryVi: `${entry.packId} · ${entry.auth.join(" · ")}`,
          requiredPersonaVi: persona.labelVi,
          effectiveDataScopeVi: persona.scopeVi,
          seededPreconditionsVi: entry.pre,
          recommendedReviewStepsVi: entry.reviewStepsVi ?? [
            `1. Nhấn "Mở kịch bản" để tự động kích hoạt Persona ${persona.labelVi} và mở màn hình vận hành thực tế (không tự động duyệt hay reset ngầm).`,
            `2. Quan sát dữ liệu ban đầu, trạng thái đủ điều kiện, thông báo nghiệp vụ tiếng Việt và thực hiện thao tác Xem trước / Xác nhận (hoặc kiểm tra chốt chặn).`,
            `3. Nhấn "Về kịch bản" trên dải ngữ cảnh QC để đối chiếu Bảng Trạng thái Kỹ thuật, Chốt kiểm chứng sâu và ghi nhận kết luận Human BA Review.`,
          ],
          expectedOperationalUiBehaviorVi: entry.out,
          expectedStateTransitionVi: entry.expectedStateTransitionVi,
          expectedBusinessImpactVi: entry.expectedBusinessImpactVi,
          expectedGuardOrErrorCodeVi: entry.expectedCodeVi,
          expectedStateChangesVi: entry.out,
          expectedNonMutationsVi: entry.nonMutVi,
          screenshotChecklistVi: entry.screenshotChecklistVi,
          verificationScopeBoundaryVi: entry.verificationScopeBoundaryVi,
          knownOpenIssuesOrContractNotesVi: entry.pendingNote ?? null,
        },
        dependencyPlan: depPlan,
        dependencyGroupId: depPlan.dependencyGroupId,
        pendingContractNoteVi: entry.pendingNote,
      };
    }
  );

  return [...attendanceManifests, ...multiDomainManifests];
}

/** Backward-compatible alias preserved for R1.2 / R1.2.1 / R1.2.2 callers */
export const buildCanonical104ScenarioManifests = buildCanonicalScenarioManifests;

const KNOWN_MULTI_DOMAIN_IDS = new Set<string>(
  MULTI_DOMAIN_CATALOG_ENTRIES.map((e) => e.id)
);

/**
 * FIX-04 Anti-False-Positive Evidence Gate:
 * Ensures a read-only detail load (without real post-commit state transition,
 * guard rejection, or terminal write-immutability proof) can NEVER be promoted
 * to EXECUTABLE_FULL_PATH_PASS, EXPECTED_GUARD_PASS, HISTORICAL_READ_ONLY_PASS,
 * or CONTRACT_PENDING_GUARD_PASS.
 */
export function enforceQcVerificationEvidenceGate(
  candidate: QcScenarioRunVerificationResult,
  hasRealTransitionOrGuardProof: boolean
): QcScenarioRunVerificationResult {
  const hasDomainProofAssertion = candidate.deepAssertions.some(
    (a) =>
      a.passed &&
      (a.category === "REASON_CODE" ||
        a.category === "SCOPE_ISOLATION" ||
        a.category === "MUTATION_GUARD")
  );
  const hasAtLeastTwoAssertions = candidate.deepAssertions.length >= 2;

  if (
    !hasRealTransitionOrGuardProof ||
    !hasAtLeastTwoAssertions ||
    (!hasDomainProofAssertion &&
      candidate.deepAssertions.filter((a) => a.category === "STATE_TRANSITION" && a.passed)
        .length < 2)
  ) {
    return {
      ...candidate,
      passed: false,
      resultClassification: "READ_ONLY_VERIFICATION",
      summaryVi: `[CHẶN DƯƠNG TÍNH GIẢ QC] Kịch bản ${candidate.scenarioId} chỉ mới đọc dữ liệu chi tiết mà chưa có bằng chứng chuyển trạng thái, chốt chặn hoặc kiểm chứng bất biến ghi đè.`,
    };
  }
  return candidate;
}

/**
 * Executes an isolated, non-destructive verification of a single canonical scenario
 * with fail-closed dispatch (QC-06), deep guard & zero-mutation assertions (QC-03),
 * honest contract-pending classification (QC-04), full 4-domain RBAC/scope checks (QC-05),
 * and full 30-scenario executable Attendance verification (R1.2.3.1 FIX-04).
 */
export function executeIsolatedQcScenarioVerification(
  scenarioId: string,
  storeRevisionAtRun = 0
): QcScenarioRunVerificationResult {
  const nowVi = formatNowVietnamDisplay();
  const deepAssertions: QcDeepAssertionResult[] = [];
  let assertions = 0;

  const assertDeep = (
    category: QcDeepAssertionResult["category"],
    labelVi: string,
    expectedVi: string,
    actualVi: string,
    passed: boolean
  ) => {
    assertions += 1;
    deepAssertions.push({
      assertionId: `${scenarioId}-A${String(assertions).padStart(2, "0")}`,
      category,
      labelVi,
      expectedVi,
      actualVi,
      passed,
    });
    if (!passed) {
      throw new Error(
        `[${scenarioId}] Thất bại kiểm chứng (${labelVi}): kỳ vọng "${expectedVi}", thực tế "${actualVi}".`
      );
    }
  };

  // QC-06: Explicit Fail-Closed Scenario Registry Check (ZERO fallthrough!)
  const rawAttTicket = scenarioId.startsWith("SC-")
    ? managerTicketApprovalAdapter
        .getAllRawTicketsForDemoLauncher()
        .find((t) => t.scenarioCode === scenarioId)
    : undefined;

  if (!rawAttTicket && !KNOWN_MULTI_DOMAIN_IDS.has(scenarioId)) {
    return {
      scenarioId,
      passed: false,
      resultClassification: "INVALID_SCENARIO_ID",
      executionClass: "ADAPTER_INTEGRATION",
      evidenceClass: "ADAPTER_INTEGRATION",
      executedAtDisplay: nowVi,
      executedBuildId: APP_BUILD_ID,
      storeRevisionAtRun,
      summaryVi: `Mã kịch bản "${scenarioId}" không hợp lệ hoặc không tồn tại trong danh mục QC chính tắc (Fail-closed QC-06).`,
      contractPendingNoticeVi: null,
      assertionsChecked: 1,
      deepAssertions: [
        {
          assertionId: "INVALID-ID-01",
          category: "REASON_CODE",
          labelVi: "Tra cứu mã kịch bản trong danh mục chính tắc",
          expectedVi: "Mã kịch bản hợp lệ đã đăng ký",
          actualVi: `Không tìm thấy "${scenarioId}"`,
          passed: false,
        },
      ],
      diffRows: [],
    };
  }

  const isoStore = new MultiDomainOperationalStore();
  const swAdapter = new LocalDemoShiftSwapApprovalAdapter(isoStore);
  const srcAdapter = new LocalDemoSrcApprovalAdapter(isoStore);
  const lvAdapter = new LocalDemoLeaveApprovalAdapter(isoStore);

  const cht = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-cht-nt")!;
  const sup = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-sup-hn")!;
  const hr = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-hr-admin")!;
  const tkOnly = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-ticket-only")!;
  const outScope = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-out-of-scope")!;

  const finish = (
    resultClassification: QcResultClassification,
    summaryVi: string,
    diffEntityKey: string,
    contractPendingNoticeVi: string | null = null,
    hasRealTransitionOrGuardProof = true,
    extra?: {
      simulatedBusinessClockVi?: string;
      verificationLayers?: QcScenarioRunVerificationResult["verificationLayers"];
      branchDiffSnapshots?: QcScenarioRunVerificationResult["branchDiffSnapshots"];
    }
  ): QcScenarioRunVerificationResult =>
    enforceQcVerificationEvidenceGate(
      {
        scenarioId,
        passed: true,
        resultClassification,
        executionClass:
          resultClassification === "CONTRACT_PENDING_GUARD_PASS"
            ? "CONTRACT_PENDING_GUARD"
            : "ADAPTER_INTEGRATION",
        evidenceClass:
          resultClassification === "CONTRACT_PENDING_GUARD_PASS"
            ? "CONTRACT_PENDING_GUARD"
            : "ADAPTER_INTEGRATION",
        executedAtDisplay: nowVi,
        executedBuildId: APP_BUILD_ID,
        storeRevisionAtRun,
        summaryVi,
        contractPendingNoticeVi,
        assertionsChecked: assertions,
        deepAssertions,
        diffRows: diffEntityKey ? isoStore.getBeforeAfterDiffRows(diffEntityKey) : [],
        simulatedBusinessClockVi: extra?.simulatedBusinessClockVi,
        verificationLayers: extra?.verificationLayers,
        branchDiffSnapshots: extra?.branchDiffSnapshots,
      },
      hasRealTransitionOrGuardProof
    );

  try {
    // ------------------------------------------------------------------------
    // 1. ATTENDANCE BASELINE (SC-01..SC-30) — FIX-04 Real Isolated Execution
    // ------------------------------------------------------------------------
    if (rawAttTicket) {
      const attOut = executeIsolatedAttendanceScenarioVerification({
        scenarioId,
        rawAttTicket,
        assertDeep,
      });
      return {
        ...finish(
          attOut.resultClassification,
          attOut.summaryVi,
          "",
          null,
          attOut.executedRealTransitionOrGuardProof
        ),
        diffRows: attOut.diffRows,
      };
    }

    isoStore.ensureBaselineCaptured(scenarioId);

    // ------------------------------------------------------------------------
    // 2. SHIFT SWAP (SW-01..SW-17)
    // ------------------------------------------------------------------------
    if (scenarioId.startsWith("SW-")) {
      const sw = isoStore.state.shiftSwaps.find((x) => x.scenarioCode === scenarioId)!;
      isoStore.ensureBaselineCaptured(sw.requestId);
      const asgBefore = isoStore.state.assignments.find(
        (a) => a.assignmentId === sw.sourceAssignmentId
      )!;
      const ownerBefore = asgBefore.employeeId;
      const skillBefore = asgBefore.assignedSkillTagId;
      const statusBefore = sw.status;
      const auditLenBefore = sw.auditTrail.length;

      if (scenarioId === "SW-01" || scenarioId === "SW-02") {
        const shiftBefore = isoStore.state.shifts.find(
          (s) => s.shiftInstanceId === sw.shiftInstanceId
        )!;
        const branchBefore = shiftBefore.branchId;
        const shiftAssignmentCountBefore = isoStore.state.assignments.filter(
          (a) => a.shiftInstanceId === sw.shiftInstanceId
        ).length;

        // ---- BRANCH 1 (ISOLATED): APPROVE FLOW + TIME CLOCK + NOTIFICATION ----
        const detBefore = swAdapter.getShiftSwapDetail(sw.requestId, cht);
        assertDeep(
          "STATE_TRANSITION",
          "Điều kiện đầu vào WAITING_MANAGER, đồng nghiệp đã xác nhận & ca PUBLISHED",
          "WAITING_MANAGER|peerAccepted=true|PUBLISHED",
          detBefore.ok
            ? `${detBefore.data.request.status}|peerAccepted=${detBefore.data.request.peerAccepted}|${detBefore.data.shift.publishState}`
            : detBefore.code,
          detBefore.ok &&
            detBefore.data.request.status === "WAITING_MANAGER" &&
            detBefore.data.request.peerAccepted &&
            detBefore.data.shift.publishState === "PUBLISHED"
        );
        const simClockDisplay = detBefore.ok
          ? `${detBefore.data.businessClockDisplayVi} (${detBefore.data.businessClockIso})`
          : "12/11/2026 09:00";

        const prevApprove = swAdapter.previewShiftSwapDecision(
          { requestId: sw.requestId, decision: "APPROVE" },
          cht
        );
        assertDeep(
          "HTTP_STATUS",
          "[Nhánh Approve] Xem trước phê duyệt đổi ca",
          "200 OK",
          prevApprove.ok ? "200 OK" : `${prevApprove.httpStatus} ${prevApprove.code}`,
          prevApprove.ok
        );
        if (prevApprove.ok) {
          if (scenarioId === "SW-01") {
            assertDeep(
              "USER_MESSAGE_VI",
              "[Nhánh Approve] Hiển thị cảnh báo định mức giờ công không chặn (CR-12SEP-01)",
              "warningsVi >= 1 (Ngân sách giờ công)",
              `warningsVi=${prevApprove.data.warningsVi.length}`,
              prevApprove.data.warningsVi.some((w) =>
                w.includes("Ngân sách giờ công")
              )
            );
          } else {
            assertDeep(
              "USER_MESSAGE_VI",
              "[Nhánh Approve] Không phát sinh cảnh báo ngân sách thừa trên SW-02",
              "warningsVi = 0",
              `warningsVi=${prevApprove.data.warningsVi.length}`,
              prevApprove.data.warningsVi.length === 0
            );
          }

          const comApprove = swAdapter.commitShiftSwapDecision(
            {
              requestId: sw.requestId,
              decision: "APPROVE",
              expectedVersion: prevApprove.data.expectedVersion,
              expectedSourceAssignmentId: prevApprove.data.expectedSourceAssignmentId,
              expectedRecipientEmployeeId: prevApprove.data.expectedRecipientEmployeeId,
              previewToken: prevApprove.data.previewToken,
              managerNote: "Phê duyệt kiểm chứng QC cô lập",
            },
            cht
          );
          assertDeep(
            "STATE_TRANSITION",
            "[Nhánh Approve] Trạng thái yêu cầu -> APPROVED",
            "APPROVED",
            comApprove.ok ? comApprove.data.request.status : comApprove.code,
            comApprove.ok && comApprove.data.request.status === "APPROVED"
          );
          assertDeep(
            "STATE_TRANSITION",
            "[Nhánh Approve] Chuyển chủ sở hữu phân công A -> B",
            sw.recipientEmployeeId,
            comApprove.ok ? comApprove.data.sourceAssignment.employeeId : "ERROR",
            comApprove.ok &&
              comApprove.data.sourceAssignment.employeeId === sw.recipientEmployeeId
          );
          const shiftAssignmentCountAfter = isoStore.state.assignments.filter(
            (a) => a.shiftInstanceId === sw.shiftInstanceId
          ).length;
          assertDeep(
            "MUTATION_GUARD",
            "[Nhánh Approve] Giữ nguyên Chi nhánh, Ca, Kỹ năng & không tạo bản ghi phân công trùng",
            `${branchBefore}|${skillBefore}|count=${shiftAssignmentCountBefore}`,
            comApprove.ok
              ? `${comApprove.data.shift.branchId}|${comApprove.data.sourceAssignment.assignedSkillTagId}|count=${shiftAssignmentCountAfter}`
              : "ERROR",
            comApprove.ok &&
              comApprove.data.shift.branchId === branchBefore &&
              comApprove.data.sourceAssignment.assignedSkillTagId === skillBefore &&
              shiftAssignmentCountAfter === shiftAssignmentCountBefore
          );
          assertDeep(
            "STATE_TRANSITION",
            "[SW-F05] Thời điểm duyệt & lịch sử khớp Simulated Business Clock (không lệch wall-clock)",
            "12/11/2026 09:00",
            comApprove.ok ? (comApprove.data.request.decidedAtDisplay ?? "NULL") : "ERROR",
            comApprove.ok &&
              comApprove.data.request.decidedAtDisplay === "12/11/2026 09:00" &&
              Boolean(comApprove.data.request.decidedActualExecutedAtDisplay)
          );
          const repeatAfterApprove = swAdapter.previewShiftSwapDecision(
            { requestId: sw.requestId, decision: "APPROVE" },
            cht
          );
          assertDeep(
            "HTTP_STATUS",
            "[Nhánh Approve] Trạng thái kết thúc chặn thao tác lặp lại / không có Undo Swap",
            "409 SWAP_NOT_ACTIONABLE",
            repeatAfterApprove.ok
              ? "200 OK"
              : `${repeatAfterApprove.httpStatus} ${repeatAfterApprove.code}`,
            !repeatAfterApprove.ok &&
              repeatAfterApprove.httpStatus === 409 &&
              repeatAfterApprove.code === "SWAP_NOT_ACTIONABLE"
          );
          assertDeep(
            "CONTRACT_BOUNDARY",
            "[Notification Honesty] Ghi nhận thông báo A & B ở trạng thái SIMULATED (chưa tích hợp Push production)",
            "SIMULATED (2 recipients)",
            comApprove.ok && comApprove.data.request.notificationDeliveryRecord
              ? `${comApprove.data.request.notificationDeliveryRecord.status} (${comApprove.data.request.notificationDeliveryRecord.recipientIds.length} recipients)`
              : "MISSING",
            Boolean(
              comApprove.ok &&
                comApprove.data.request.notificationDeliveryRecord?.status === "SIMULATED" &&
                comApprove.data.request.notificationDeliveryRecord.recipientIds.includes(
                  sw.requesterEmployeeId
                ) &&
                comApprove.data.request.notificationDeliveryRecord.recipientIds.includes(
                  sw.recipientEmployeeId
                )
            )
          );

          // SW-02: Verify Recipient B can initiate a valid subsequent swap B -> C under current rules
          if (scenarioId === "SW-02" && comApprove.ok) {
            const chainReqId = "SW-QC-CHAIN-02";
            isoStore.state.shiftSwaps.push({
              ...sw,
              requestId: chainReqId,
              requestCode: "SW-2026-002-NEXT",
              scenarioCode: undefined,
              status: "WAITING_MANAGER",
              version: 1,
              requesterEmployeeId: sw.recipientEmployeeId,
              recipientEmployeeId: "EMP-REPL-01",
              peerAccepted: true,
              peerAcceptedAtDisplay: "12/11/2026 09:30",
              decidedAtDisplay: null,
              decidedBusinessClockIso: null,
              decidedActualExecutedAtDisplay: null,
              decidedByName: null,
              decidedByRole: null,
              managerDecisionNote: null,
              notificationDeliveryRecord: null,
              auditTrail: [],
            });
            const chainPrev = swAdapter.previewShiftSwapDecision(
              { requestId: chainReqId, decision: "APPROVE" },
              cht
            );
            assertDeep(
              "STATE_TRANSITION",
              "[SW-02 Chainability] Người nhận B đủ điều kiện tạo & duyệt yêu cầu chuyển ca tiếp theo B -> C",
              "200 OK (ELIGIBLE)",
              chainPrev.ok ? "200 OK (ELIGIBLE)" : `${chainPrev.httpStatus} ${chainPrev.code}`,
              chainPrev.ok
            );
          }
        }
        const approveDiffRows = isoStore.getBeforeAfterDiffRows(sw.requestId);

        // ---- BRANCH 2 (ISOLATED FRESH STORE): REJECT FLOW + WARNING ISOLATION ----
        const isoRejectStore = new MultiDomainOperationalStore();
        const swRejectAdapter = new LocalDemoShiftSwapApprovalAdapter(isoRejectStore);
        const swRej = isoRejectStore.state.shiftSwaps.find(
          (x) => x.scenarioCode === scenarioId
        )!;
        isoRejectStore.ensureBaselineCaptured(swRej.requestId);
        const prevReject = swRejectAdapter.previewShiftSwapDecision(
          { requestId: swRej.requestId, decision: "REJECT" },
          cht
        );
        assertDeep(
          "HTTP_STATUS",
          "[Nhánh Reject cô lập] Xem trước từ chối đổi ca",
          "200 OK",
          prevReject.ok ? "200 OK" : `${prevReject.httpStatus} ${prevReject.code}`,
          prevReject.ok
        );
        if (prevReject.ok) {
          assertDeep(
            "USER_MESSAGE_VI",
            "[SW-F03] Không hiển thị cảnh báo Ngân sách giờ công trong hộp thoại Từ chối",
            "warningsVi = 0",
            `warningsVi=${prevReject.data.warningsVi.length}`,
            prevReject.data.warningsVi.length === 0
          );
          const comReject = swRejectAdapter.commitShiftSwapDecision(
            {
              requestId: swRej.requestId,
              decision: "REJECT",
              expectedVersion: prevReject.data.expectedVersion,
              expectedSourceAssignmentId: prevReject.data.expectedSourceAssignmentId,
              expectedRecipientEmployeeId: prevReject.data.expectedRecipientEmployeeId,
              previewToken: prevReject.data.previewToken,
              managerNote: "Từ chối kiểm chứng QC cô lập",
            },
            cht
          );
          assertDeep(
            "MUTATION_GUARD",
            "[Nhánh Reject cô lập] Trạng thái REJECTED & phân công vẫn giữ nguyên cho Người nhường A",
            `REJECTED|${ownerBefore}|${skillBefore}`,
            comReject.ok
              ? `${comReject.data.request.status}|${comReject.data.sourceAssignment.employeeId}|${comReject.data.sourceAssignment.assignedSkillTagId}`
              : comReject.code,
            comReject.ok &&
              comReject.data.request.status === "REJECTED" &&
              comReject.data.sourceAssignment.employeeId === ownerBefore &&
              comReject.data.sourceAssignment.assignedSkillTagId === skillBefore
          );
        }
        const rejectDiffRows = isoRejectStore.getBeforeAfterDiffRows(swRej.requestId);

        // ---- BRANCH 3 (ISOLATED FRESH STORE): TIME FENCE BOUNDARY & COMMIT REVALIDATION ----
        const isoTfStore = new MultiDomainOperationalStore();
        const swTfAdapter = new LocalDemoShiftSwapApprovalAdapter(isoTfStore);
        const swTf = isoTfStore.state.shiftSwaps.find(
          (x) => x.scenarioCode === scenarioId
        )!;
        const shiftTf = isoTfStore.state.shifts.find(
          (s) => s.shiftInstanceId === swTf.shiftInstanceId
        )!;
        isoTfStore.ensureBaselineCaptured(swTf.requestId);
        const cutoffBoundaryIso =
          scenarioId === "SW-01"
            ? "2026-11-18T04:00:00+07:00"
            : "2026-11-19T04:00:00+07:00";
        const postCutoffIso =
          scenarioId === "SW-01"
            ? "2026-11-18T04:01:00+07:00"
            : "2026-11-19T04:01:00+07:00";

        // 3a. Preview at exact boundary (<= cutoff)
        isoTfStore.setBusinessClockOverrideIso(cutoffBoundaryIso);
        const boundaryPrev = swTfAdapter.previewShiftSwapDecision(
          { requestId: swTf.requestId, decision: "APPROVE" },
          cht
        );
        assertDeep(
          "REASON_CODE",
          `[SW-F05 Time Fence] Đúng ranh giới mốc khóa (${shiftTf.businessWorkDate} 04:00) vẫn hợp lệ theo policy <= cutoff`,
          "200 OK",
          boundaryPrev.ok ? "200 OK" : `${boundaryPrev.httpStatus} ${boundaryPrev.code}`,
          boundaryPrev.ok
        );

        // 3b. Eligibility changes after opening detail/preview: clock advances past cutoff BEFORE commit
        isoTfStore.setBusinessClockOverrideIso(postCutoffIso);
        const postCutoffCommit = boundaryPrev.ok
          ? swTfAdapter.commitShiftSwapDecision(
              {
                requestId: swTf.requestId,
                decision: "APPROVE",
                expectedVersion: boundaryPrev.data.expectedVersion,
                expectedSourceAssignmentId: boundaryPrev.data.expectedSourceAssignmentId,
                expectedRecipientEmployeeId: boundaryPrev.data.expectedRecipientEmployeeId,
                previewToken: boundaryPrev.data.previewToken,
              },
              cht
            )
          : boundaryPrev;
        const tfAsgAfter = isoTfStore.state.assignments.find(
          (a) => a.assignmentId === swTf.sourceAssignmentId
        )!;
        assertDeep(
          "MUTATION_GUARD",
          "[SW-F05 Time Fence] Revalidate tại Commit khi vượt mốc khóa (+1 phút): chặn 422 SWAP_INELIGIBLE và 0 đột biến phân công",
          `422 SWAP_INELIGIBLE|${ownerBefore}`,
          postCutoffCommit.ok
            ? `200 OK|${tfAsgAfter.employeeId}`
            : `${postCutoffCommit.httpStatus} ${postCutoffCommit.code}|${tfAsgAfter.employeeId}`,
          !postCutoffCommit.ok &&
            postCutoffCommit.httpStatus === 422 &&
            postCutoffCommit.code === "SWAP_INELIGIBLE" &&
            tfAsgAfter.employeeId === ownerBefore
        );
        const tfDiffRows = isoTfStore.getBeforeAfterDiffRows(swTf.requestId);

        const allRulesPassed = deepAssertions
          .filter((a) =>
            ["HTTP_STATUS", "REASON_CODE", "USER_MESSAGE_VI", "CONTRACT_BOUNDARY"].includes(
              a.category
            )
          )
          .every((a) => a.passed);
        const allMutationsPassed = deepAssertions
          .filter((a) =>
            ["STATE_TRANSITION", "MUTATION_GUARD"].includes(a.category)
          )
          .every((a) => a.passed);

        return finish(
          "EXECUTABLE_FULL_PATH_PASS",
          `Hoàn tất kiểm chứng cô lập 3 nhánh (Approve, Reject, Time Fence Boundary/Commit) cho ${scenarioId} (${assertions} chốt kiểm tra).`,
          sw.requestId,
          null,
          true,
          {
            simulatedBusinessClockVi: simClockDisplay,
            verificationLayers: {
              businessRuleVerification: {
                status: allRulesPassed ? "PASSED" : "FAILED",
                detailVi:
                  "Kiểm chứng quy tắc FRS §5.3, CR-12SEP-01 & Time Fence trực tiếp qua Local Demo Adapter cô lập.",
              },
              stateMutationVerification: {
                status: allMutationsPassed ? "PASSED" : "FAILED",
                detailVi:
                  "Đối soát đột biến Trước/Sau độc lập cho nhánh Approve, nhánh Reject và chốt chặn sau mốc khóa (không nhiễm chéo baseline).",
              },
              uiInteractionVerification: {
                status: "NOT_RUN_IN_ADAPTER_MODE",
                detailVi:
                  "Nút Chạy kiểm chứng chỉ thực thi lớp Adapter (KHÔNG phải End-to-End UI); tương tác UI được kiểm chứng riêng tại bộ JSDOM Mounted & rà soát thủ công (BROWSER_E2E = NOT_RUN).",
              },
              screenshotEvidence: {
                status: "MANUAL_BA_REQUIRED",
                detailVi:
                  "Cần Human BA chụp đối soát trực tiếp trên giao diện theo Danh mục ảnh chụp bên trên.",
              },
              humanBaAcceptance: {
                status: "MANUAL_ONLY_NEVER_AUTO_ACCEPTED",
                detailVi:
                  "Trạng thái nghiệm thu Human BA luôn giữ nguyên theo ghi nhận thủ công, không bao giờ tự động đánh dấu Đạt.",
              },
            },
            branchDiffSnapshots: [
              {
                branchId: "APPROVE_ISOLATED",
                branchLabelVi: "Nhánh 1 (Cô lập) — Phê duyệt (WAITING_MANAGER → APPROVED)",
                diffRows: approveDiffRows,
              },
              {
                branchId: "REJECT_ISOLATED",
                branchLabelVi: "Nhánh 2 (Cô lập) — Từ chối (WAITING_MANAGER → REJECTED, giữ nguyên A)",
                diffRows: rejectDiffRows,
              },
              {
                branchId: "TIME_FENCE_POST_CUTOFF",
                branchLabelVi: "Nhánh 3 (Cô lập) — Chặn Commit sau mốc khóa Time Fence (0 đột biến)",
                diffRows: tfDiffRows,
              },
            ],
          }
        );
      }

      if (scenarioId === "SW-16") {
        const detBefore = swAdapter.getShiftSwapDetail(sw.requestId, cht);
        const linBefore = detBefore.ok ? detBefore.data.assignmentLineage : null;
        assertDeep(
          "STATE_TRANSITION",
          "[SW-F16] Truy vết chuỗi chuyển nhượng trước đó (A → B APPROVED trên cùng ca & lineage)",
          "SW-2026-016P|APPROVED|ASG-SW-16-OLD->ASG-SW-16|prevOwner=EMP-A01",
          linBefore
            ? `${linBefore.previousSwapRequestCode ?? "NONE"}|${linBefore.previousSwapRequestStatus ?? "NONE"}|${linBefore.assignmentLineageChain.join("->")}|prevOwner=${linBefore.previousAssignmentOwner?.employeeId ?? "NONE"}`
            : "ERR",
          Boolean(
            linBefore &&
              linBefore.previousSwapRequestCode === "SW-2026-016P" &&
              linBefore.previousSwapRequestId === "SW-SUP-16-PRIOR" &&
              linBefore.previousSwapRequestStatus === "APPROVED" &&
              linBefore.assignmentLineageChain.join("->") === "ASG-SW-16-OLD->ASG-SW-16" &&
              linBefore.previousAssignmentOwner?.employeeId === "EMP-A01"
          )
        );
        assertDeep(
          "STATE_TRANSITION",
          "[SW-F16] Xác minh chủ phân công hợp lệ trước khi xử lý (B đang giữ ASG-SW-16 ACTIVE)",
          `${sw.requesterEmployeeId}|ACTIVE`,
          `${asgBefore.employeeId}|${asgBefore.status}`,
          asgBefore.employeeId === sw.requesterEmployeeId &&
            asgBefore.status === "ACTIVE" &&
            linBefore?.currentAssignmentOwner?.employeeId === sw.requesterEmployeeId
        );

        const prev = swAdapter.previewShiftSwapDecision(
          { requestId: sw.requestId, decision: "APPROVE" },
          cht
        );
        assertDeep(
          "HTTP_STATUS",
          "Xem trước phê duyệt đổi ca nối tiếp (B → C)",
          "200 OK",
          prev.ok ? "200 OK" : `${prev.httpStatus} ${prev.code}`,
          prev.ok
        );
        if (prev.ok) {
          const shiftIdBefore = asgBefore.shiftInstanceId;
          const branchIdBefore = sw.branchId;
          const com = swAdapter.commitShiftSwapDecision(
            {
              requestId: sw.requestId,
              decision: "APPROVE",
              expectedVersion: prev.data.expectedVersion,
              expectedSourceAssignmentId: prev.data.expectedSourceAssignmentId,
              expectedRecipientEmployeeId: prev.data.expectedRecipientEmployeeId,
              previewToken: prev.data.previewToken,
              managerNote: "Phê duyệt kiểm chứng QC",
            },
            cht
          );
          assertDeep(
            "STATE_TRANSITION",
            "Trạng thái yêu cầu SW-16 sau duyệt",
            "APPROVED",
            com.ok ? com.data.request.status : com.code,
            com.ok && com.data.request.status === "APPROVED"
          );
          assertDeep(
            "STATE_TRANSITION",
            "Chuyển chủ sở hữu phân công B → C sau duyệt",
            sw.recipientEmployeeId,
            com.ok ? com.data.sourceAssignment.employeeId : "ERROR",
            com.ok &&
              com.data.sourceAssignment.employeeId === sw.recipientEmployeeId &&
              com.data.assignmentLineage?.ownerAfterDecision?.employeeId ===
                sw.recipientEmployeeId
          );
          assertDeep(
            "MUTATION_GUARD",
            "Giữ nguyên ca làm việc, chi nhánh và kỹ năng vị trí chuyển nhượng",
            `${shiftIdBefore}|${branchIdBefore}|${skillBefore}`,
            com.ok
              ? `${com.data.sourceAssignment.shiftInstanceId}|${com.data.shift.branchId}|${com.data.sourceAssignment.assignedSkillTagId}`
              : "ERROR",
            com.ok &&
              com.data.sourceAssignment.shiftInstanceId === shiftIdBefore &&
              com.data.shift.branchId === branchIdBefore &&
              com.data.sourceAssignment.assignedSkillTagId === skillBefore
          );
          const activeAssignmentsOnSlot = isoStore.state.assignments.filter(
            (a) =>
              a.shiftInstanceId === shiftIdBefore &&
              a.assignedSkillTagId === skillBefore &&
              a.status === "ACTIVE"
          );
          assertDeep(
            "MUTATION_GUARD",
            "Đảm bảo tính duy nhất phân công ACTIVE (không tạo duplicate active assignment)",
            "1 ACTIVE assignment",
            `${activeAssignmentsOnSlot.length} ACTIVE (${activeAssignmentsOnSlot.map((a) => a.assignmentId).join(",")})`,
            activeAssignmentsOnSlot.length === 1 &&
              activeAssignmentsOnSlot[0].assignmentId === asgBefore.assignmentId &&
              activeAssignmentsOnSlot[0].employeeId === sw.recipientEmployeeId
          );
          const prior = isoStore.state.shiftSwaps.find(
            (x) => x.requestId === "SW-SUP-16-PRIOR"
          )!;
          const priorAsg = isoStore.state.assignments.find(
            (a) => a.assignmentId === "ASG-SW-16-OLD"
          )!;
          assertDeep(
            "MUTATION_GUARD",
            "Bảo toàn bất biến giao dịch A → B trước đó (SW-2026-016P & ASG-SW-16-OLD)",
            "APPROVED|v2|TRANSFERRED_BY_SWAP|EMP-A01",
            `${prior.status}|v${prior.version}|${priorAsg.status}|${priorAsg.employeeId}`,
            prior.status === "APPROVED" &&
              prior.version === 2 &&
              priorAsg.status === "TRANSFERRED_BY_SWAP" &&
              priorAsg.employeeId === "EMP-A01"
          );
          // Verify no Undo Swap / no re-action once approved
          const retryAfterApprove = swAdapter.previewShiftSwapDecision(
            { requestId: sw.requestId, decision: "REJECT" },
            cht
          );
          assertDeep(
            "REASON_CODE",
            "Không hỗ trợ Hoàn tác đổi ca (Undo Swap) sau khi đã APPROVED",
            "409 SWAP_NOT_ACTIONABLE",
            retryAfterApprove.ok
              ? "200 OK"
              : `${retryAfterApprove.httpStatus} ${retryAfterApprove.code}`,
            !retryAfterApprove.ok &&
              retryAfterApprove.httpStatus === 409 &&
              retryAfterApprove.code === "SWAP_NOT_ACTIONABLE"
          );
        }

        // Isolated Rejection branch: verify Reject preserves B ownership & prior A -> B integrity
        const rejStore = new MultiDomainOperationalStore();
        const rejAdapter = new LocalDemoShiftSwapApprovalAdapter(rejStore);
        const rejPrev = rejAdapter.previewShiftSwapDecision(
          { requestId: "SW-REQ-016", decision: "REJECT" },
          cht
        );
        let rejBranchOk = false;
        let rejBranchActual = "PREVIEW_ERR";
        if (rejPrev.ok) {
          const rejCom = rejAdapter.commitShiftSwapDecision(
            {
              requestId: "SW-REQ-016",
              decision: "REJECT",
              expectedVersion: rejPrev.data.expectedVersion,
              expectedSourceAssignmentId: rejPrev.data.expectedSourceAssignmentId,
              expectedRecipientEmployeeId: rejPrev.data.expectedRecipientEmployeeId,
              previewToken: rejPrev.data.previewToken,
              managerNote: "Từ chối kiểm chứng QC: giữ nguyên phân công cho B.",
            },
            cht
          );
          const rejPrior = rejStore.state.shiftSwaps.find(
            (x) => x.requestId === "SW-SUP-16-PRIOR"
          )!;
          rejBranchOk = Boolean(
            rejCom.ok &&
              rejCom.data.request.status === "REJECTED" &&
              rejCom.data.sourceAssignment.employeeId === "EMP-B01" &&
              rejPrior.status === "APPROVED" &&
              rejPrior.version === 2
          );
          rejBranchActual = rejCom.ok
            ? `${rejCom.data.request.status}|owner=${rejCom.data.sourceAssignment.employeeId}|prior=${rejPrior.status}`
            : `${rejCom.httpStatus} ${rejCom.code}`;
        }
        assertDeep(
          "STATE_TRANSITION",
          "[SW-F16] Nhánh Từ chối cô lập giữ nguyên B làm chủ phân công & không đổi giao dịch A → B",
          "REJECTED|owner=EMP-B01|prior=APPROVED",
          rejBranchActual,
          rejBranchOk
        );

        return finish(
          "EXECUTABLE_FULL_PATH_PASS",
          `Hoàn tất kiểm chứng truy vết nối tiếp A → B → C cho ${scenarioId} (${assertions} chốt kiểm tra đạt).`,
          sw.requestId
        );
      }

      if (scenarioId === "SW-03") {
        const detBefore = swAdapter.getShiftSwapDetail(sw.requestId, cht);
        assertDeep(
          "STATE_TRANSITION",
          "Đầu vào SW-03 WAITING_MANAGER, có quyền thao tác và đúng chủ sở hữu gốc",
          `WAITING_MANAGER|canAct=true|owner=${ownerBefore}`,
          detBefore.ok
            ? `${detBefore.data.request.status}|canAct=${detBefore.data.canManagerAct}|owner=${detBefore.data.actualShiftOwner?.employeeId ?? "NONE"}`
            : detBefore.code,
          detBefore.ok &&
            detBefore.data.request.status === "WAITING_MANAGER" &&
            detBefore.data.canManagerAct &&
            detBefore.data.actualShiftOwner?.employeeId === ownerBefore
        );
        const simClockDisplay = detBefore.ok
          ? `${detBefore.data.businessClockDisplayVi} (${detBefore.data.businessClockIso})`
          : "12/11/2026 09:00";

        const prev = swAdapter.previewShiftSwapDecision(
          { requestId: sw.requestId, decision: "REJECT" },
          cht
        );
        assertDeep(
          "HTTP_STATUS",
          "Xem trước từ chối đổi ca",
          "200 OK",
          prev.ok ? "200 OK" : prev.code,
          prev.ok
        );
        if (prev.ok) {
          for (const invalidNote of ["", "   ", "ab", "  a  "]) {
            const invalidCommit = swAdapter.commitShiftSwapDecision(
              {
                requestId: sw.requestId,
                decision: "REJECT",
                expectedVersion: prev.data.expectedVersion,
                expectedSourceAssignmentId: prev.data.expectedSourceAssignmentId,
                expectedRecipientEmployeeId: prev.data.expectedRecipientEmployeeId,
                previewToken: prev.data.previewToken,
                managerNote: invalidNote,
              },
              cht
            );
            assertDeep(
              "REASON_CODE",
              `[SW-F06] Chặn lý do từ chối không hợp lệ ("${invalidNote}")`,
              "422 REJECT_REASON_REQUIRED",
              invalidCommit.ok
                ? "200 OK"
                : `${invalidCommit.httpStatus} ${invalidCommit.code}`,
              !invalidCommit.ok &&
                invalidCommit.httpStatus === 422 &&
                invalidCommit.code === "REJECT_REASON_REQUIRED" &&
                sw.status === statusBefore &&
                asgBefore.employeeId === ownerBefore &&
                sw.auditTrail.length === auditLenBefore
            );
          }

          const com = swAdapter.commitShiftSwapDecision(
            {
              requestId: sw.requestId,
              decision: "REJECT",
              expectedVersion: prev.data.expectedVersion,
              expectedSourceAssignmentId: prev.data.expectedSourceAssignmentId,
              expectedRecipientEmployeeId: prev.data.expectedRecipientEmployeeId,
              previewToken: prev.data.previewToken,
              managerNote: "Từ chối giữ nhân sự ca chính",
            },
            cht
          );
          assertDeep(
            "STATE_TRANSITION",
            "Trạng thái yêu cầu -> REJECTED",
            "REJECTED",
            com.ok ? com.data.request.status : com.code,
            com.ok && com.data.request.status === "REJECTED"
          );
          assertDeep(
            "MUTATION_GUARD",
            "Giữ nguyên chủ sở hữu gốc",
            ownerBefore,
            com.ok ? com.data.sourceAssignment.employeeId : "ERROR",
            com.ok && com.data.sourceAssignment.employeeId === ownerBefore
          );
          assertDeep(
            "STATE_TRANSITION",
            "Lưu lý do từ chối, mốc Simulated Business Clock & cập nhật nhật ký xử lý",
            "12/11/2026 09:00 | Từ chối giữ nhân sự ca chính | audit+1",
            com.ok
              ? `${com.data.request.decidedAtDisplay ?? "NULL"} | ${com.data.request.managerDecisionNote ?? ""} | audit=${com.data.request.auditTrail.length}`
              : "ERROR",
            com.ok &&
              com.data.request.decidedAtDisplay === "12/11/2026 09:00" &&
              com.data.request.managerDecisionNote === "Từ chối giữ nhân sự ca chính" &&
              com.data.request.auditTrail.length === auditLenBefore + 1 &&
              com.data.request.auditTrail[com.data.request.auditTrail.length - 1]
                .atDisplay === "12/11/2026 09:00"
          );
          const lastAudit =
            com.ok ? com.data.request.auditTrail[com.data.request.auditTrail.length - 1] : undefined;
          assertDeep(
            "STATE_TRANSITION",
            "Nhật ký từ chối ghi nhận đúng actor, nhãn hành động & tone DANGER",
            "Từ chối đổi ca | Nguyễn Minh Anh | DANGER",
            com.ok && lastAudit
              ? `${lastAudit.actionLabelVi} | ${lastAudit.actorName} | ${lastAudit.tone}`
              : "MISSING",
            Boolean(
              com.ok &&
                lastAudit?.actionLabelVi === "Từ chối đổi ca" &&
                lastAudit.actorName === "Nguyễn Minh Anh" &&
                lastAudit.tone === "DANGER"
            )
          );
          const repeatAfterReject = swAdapter.previewShiftSwapDecision(
            { requestId: sw.requestId, decision: "APPROVE" },
            cht
          );
          assertDeep(
            "HTTP_STATUS",
            "Chặn thao tác lặp lại sau khi đã từ chối (không có Undo Swap)",
            "409 SWAP_NOT_ACTIONABLE",
            repeatAfterReject.ok
              ? "200 OK"
              : `${repeatAfterReject.httpStatus} ${repeatAfterReject.code}`,
            !repeatAfterReject.ok &&
              repeatAfterReject.httpStatus === 409 &&
              repeatAfterReject.code === "SWAP_NOT_ACTIONABLE"
          );
        }
        const allRulesPassed = deepAssertions
          .filter((a) => ["REASON_CODE", "HTTP_STATUS", "USER_MESSAGE_VI"].includes(a.category))
          .every((a) => a.passed);
        const allMutationsPassed = deepAssertions
          .filter((a) => ["STATE_TRANSITION", "MUTATION_GUARD"].includes(a.category))
          .every((a) => a.passed);
        return finish(
          "EXPECTED_GUARD_PASS",
          `Từ chối ${scenarioId} chặn lý do rỗng/<3 ký tự (422 REJECT_REASON_REQUIRED) và giữ nguyên chủ sở hữu gốc (${assertions} chốt kiểm tra).`,
          sw.requestId,
          null,
          true,
          {
            simulatedBusinessClockVi: simClockDisplay,
            verificationLayers: {
              businessRuleVerification: {
                status: allRulesPassed ? "PASSED" : "FAILED",
                detailVi:
                  "Kiểm chứng rule lý do từ chối bắt buộc (>= 3 ký tự không khoảng trắng), từ chối đổi ca và chặn thao tác lặp lại qua Local Demo Adapter.",
              },
              stateMutationVerification: {
                status: allMutationsPassed ? "PASSED" : "FAILED",
                detailVi:
                  "Đảm bảo 0 đột biến khi validation thất bại; khi từ chối hợp lệ giữ nguyên phân công A, lưu lý do & nhật ký đúng Simulated Business Clock.",
              },
              uiInteractionVerification: {
                status: "NOT_RUN_IN_ADAPTER_MODE",
                detailVi:
                  "Trạng thái disable/màu xám trung tính của nút Xác nhận từ chối được kiểm chứng qua bộ JSDOM Mounted UI; BROWSER_E2E = NOT_RUN.",
              },
              screenshotEvidence: {
                status: "MANUAL_BA_REQUIRED",
                detailVi:
                  "Cần Human BA chụp màn hình Bottom Sheet từ chối (chưa nhập/dưới 3 ký tự vs hợp lệ) và trạng thái sau từ chối.",
              },
              humanBaAcceptance: {
                status: "MANUAL_ONLY_NEVER_AUTO_ACCEPTED",
                detailVi:
                  "Trạng thái nghiệm thu Human BA luôn giữ nguyên theo ghi nhận thủ công, không bao giờ tự động đánh dấu Đạt.",
              },
            },
          }
        );
      }

      if (scenarioId === "SW-04" || scenarioId === "SW-05") {
        const det1 = swAdapter.getShiftSwapDetail(sw.requestId, cht);
        const det2 = swAdapter.getShiftSwapDetail(sw.requestId, cht);
        const expectedOwnerId = scenarioId === "SW-04" ? "EMP-B01" : "EMP-A01";
        assertDeep(
          "STATE_TRANSITION",
          "Chế độ bản ghi lịch sử chỉ đọc & chủ sở hữu phân công thực tế",
          `canManagerAct=false|owner=${expectedOwnerId}`,
          det1.ok
            ? `canManagerAct=${det1.data.canManagerAct}|owner=${det1.data.actualShiftOwner?.employeeId ?? "NONE"}`
            : det1.code,
          det1.ok &&
            det2.ok &&
            !det1.data.canManagerAct &&
            det1.data.actualShiftOwner?.employeeId === expectedOwnerId
        );

        // SW-F07: Timeline & Time Fence Chronology Integrity
        const submittedMs = parseViDateTimeMs(sw.submittedAtDisplay);
        const peerAcceptedMs = parseViDateTimeMs(sw.peerAcceptedAtDisplay);
        const decidedMs = parseViDateTimeMs(sw.decidedAtDisplay);
        const cutoffMs = det1.ok ? Date.parse(det1.data.timeFenceCutoffIso) : NaN;
        const timelineChronoOk =
          submittedMs !== null &&
          peerAcceptedMs !== null &&
          decidedMs !== null &&
          !Number.isNaN(cutoffMs) &&
          submittedMs <= peerAcceptedMs &&
          peerAcceptedMs <= decidedMs &&
          decidedMs <= cutoffMs;
        assertDeep(
          "REASON_CODE",
          "[SW-F07] Trình tự thời gian lịch sử hợp lệ (Gửi <= Nhận <= Duyệt/Từ chối <= Hạn chót ca)",
          `Gửi <= Nhận <= Xử lý <= ${det1.ok ? det1.data.timeFenceCutoffDisplayVi : "CUTOFF"}`,
          `${sw.submittedAtDisplay} <= ${sw.peerAcceptedAtDisplay ?? "NULL"} <= ${sw.decidedAtDisplay ?? "NULL"}`,
          timelineChronoOk
        );

        // SW-F08: Audit Trail Completeness & Chronology
        const auditTimes = sw.auditTrail.map((ev) => parseViDateTimeMs(ev.atDisplay));
        const uniqueIds = new Set(sw.auditTrail.map((ev) => ev.eventId)).size;
        const expectedDecisionLabel =
          scenarioId === "SW-04" ? "Quản lý duyệt đổi ca" : "Quản lý từ chối đổi ca";
        const lastEv = sw.auditTrail[sw.auditTrail.length - 1];
        const auditCompleteOk =
          sw.auditTrail.length === 3 &&
          uniqueIds === 3 &&
          auditTimes.every((t): t is number => t !== null) &&
          auditTimes[0] <= auditTimes[1] &&
          auditTimes[1] <= auditTimes[2] &&
          lastEv?.actionLabelVi === expectedDecisionLabel &&
          lastEv?.atDisplay === sw.decidedAtDisplay &&
          lastEv?.actorName.includes("Nguyễn Minh Anh") &&
          Boolean(sw.managerDecisionNote && lastEv?.detailVi.includes(sw.managerDecisionNote));
        assertDeep(
          "STATE_TRANSITION",
          "[SW-F08] Nhật ký lịch sử đủ 3 sự kiện không trùng lặp, đúng thứ tự & actor",
          `3 sự kiện | ${expectedDecisionLabel} @ ${sw.decidedAtDisplay}`,
          `${sw.auditTrail.length} sự kiện (unique=${uniqueIds}) | ${lastEv?.actionLabelVi ?? "NONE"} @ ${lastEv?.atDisplay ?? "NULL"}`,
          auditCompleteOk
        );

        const prevApprove = swAdapter.previewShiftSwapDecision(
          { requestId: sw.requestId, decision: "APPROVE" },
          cht
        );
        const prevReject = swAdapter.previewShiftSwapDecision(
          { requestId: sw.requestId, decision: "REJECT" },
          cht
        );
        assertDeep(
          "HTTP_STATUS",
          "Chặn thao tác lặp lại (APPROVE & REJECT trên bản ghi lịch sử)",
          "409 SWAP_NOT_ACTIONABLE (cả 2 nhánh)",
          `${prevApprove.ok ? "200" : `${prevApprove.httpStatus} ${prevApprove.code}`} | ${prevReject.ok ? "200" : `${prevReject.httpStatus} ${prevReject.code}`}`,
          !prevApprove.ok &&
            prevApprove.httpStatus === 409 &&
            prevApprove.code === "SWAP_NOT_ACTIONABLE" &&
            !prevReject.ok &&
            prevReject.httpStatus === 409 &&
            prevReject.code === "SWAP_NOT_ACTIONABLE"
        );
        assertDeep(
          "MUTATION_GUARD",
          "Không biến đổi chủ sở hữu, trạng thái và nhật ký khi mở xem / gọi chặn",
          `${statusBefore}|${ownerBefore}|audit=3`,
          `${sw.status}|${asgBefore.employeeId}|audit=${sw.auditTrail.length}`,
          sw.status === statusBefore &&
            asgBefore.employeeId === ownerBefore &&
            sw.auditTrail.length === 3
        );
        const simClockDisplay = det1.ok
          ? `${det1.data.businessClockDisplayVi} (${det1.data.businessClockIso})`
          : sw.decidedAtDisplay ?? "09/11/2026";
        const allRulesPassed = deepAssertions
          .filter((a) => ["REASON_CODE", "HTTP_STATUS"].includes(a.category))
          .every((a) => a.passed);
        const allMutationsPassed = deepAssertions
          .filter((a) => ["STATE_TRANSITION", "MUTATION_GUARD"].includes(a.category))
          .every((a) => a.passed);
        return finish(
          "EXPECTED_GUARD_PASS",
          `Bản ghi lịch sử ${scenarioId} đảm bảo trình tự mốc thời gian (SW-F07), đủ 3 sự kiện nhật ký (SW-F08) và chặn thao tác lặp lại 409 với 0 biến đổi.`,
          sw.requestId,
          null,
          true,
          {
            simulatedBusinessClockVi: simClockDisplay,
            verificationLayers: {
              businessRuleVerification: {
                status: allRulesPassed ? "PASSED" : "FAILED",
                detailVi:
                  "Kiểm chứng mốc thời gian Gửi <= Nhận <= Quyết định <= Mốc khóa 4h và chốt chặn 409 SWAP_NOT_ACTIONABLE qua Adapter.",
              },
              stateMutationVerification: {
                status: allMutationsPassed ? "PASSED" : "FAILED",
                detailVi:
                  "Mở xem lặp lại & gọi preview hành động đều tạo 0 đột biến trên Request, Assignment và Audit Trail 3 sự kiện.",
              },
              uiInteractionVerification: {
                status: "NOT_RUN_IN_ADAPTER_MODE",
                detailVi:
                  "Hiển thị thẻ kết quả, nút mở rộng Lịch sử xử lý (3 sự kiện) được kiểm chứng riêng qua JSDOM Mounted UI; BROWSER_E2E = NOT_RUN.",
              },
              screenshotEvidence: {
                status: "MANUAL_BA_REQUIRED",
                detailVi:
                  "Cần Human BA chụp màn hình chi tiết lịch sử (mở rộng Lịch sử xử lý 3 sự kiện) để nghiệm thu.",
              },
              humanBaAcceptance: {
                status: "MANUAL_ONLY_NEVER_AUTO_ACCEPTED",
                detailVi:
                  "Trạng thái nghiệm thu Human BA luôn giữ nguyên theo ghi nhận thủ công, không bao giờ tự động đánh dấu Đạt.",
              },
            },
          }
        );
      }

      if (scenarioId === "SW-06") {
        const det = swAdapter.getShiftSwapDetail(sw.requestId, cht);
        const peerCheck = det.ok ? det.data.validationChecks.find((c) => c.code === "PEER_ACCEPTED") : undefined;
        assertDeep("REASON_CODE", "Kiểm tra điều kiện PEER_ACCEPTED", "PEER_ACCEPTED = false", peerCheck ? `PEER_ACCEPTED = ${peerCheck.passed}` : "MISSING", Boolean(peerCheck && !peerCheck.passed));
        assertDeep("STATE_TRANSITION", "Khóa thao tác Quản lý khi chờ đồng nghiệp", "canManagerAct = false", det.ok ? `canManagerAct = ${det.data.canManagerAct}` : det.code, det.ok && !det.data.canManagerAct);
        const prevApp = swAdapter.previewShiftSwapDecision({ requestId: sw.requestId, decision: "APPROVE" }, cht);
        const prevRej = swAdapter.previewShiftSwapDecision({ requestId: sw.requestId, decision: "REJECT" }, cht);
        assertDeep("HTTP_STATUS", "Chặn Quản lý Approve & Reject khi đồng nghiệp chưa đồng ý", "409 SWAP_NOT_ACTIONABLE (cả 2 nhánh)", `${prevApp.ok ? "200" : `${prevApp.httpStatus} ${prevApp.code}`} | ${prevRej.ok ? "200" : `${prevRej.httpStatus} ${prevRej.code}`}`, !prevApp.ok && prevApp.httpStatus === 409 && prevApp.code === "SWAP_NOT_ACTIONABLE" && !prevRej.ok && prevRej.httpStatus === 409 && prevRej.code === "SWAP_NOT_ACTIONABLE");
        const directCommit = swAdapter.commitShiftSwapDecision(
          {
            requestId: sw.requestId,
            decision: "APPROVE",
            expectedVersion: sw.version,
            expectedSourceAssignmentId: sw.sourceAssignmentId,
            expectedRecipientEmployeeId: sw.recipientEmployeeId,
            previewToken: "FORGED",
          },
          cht
        );
        assertDeep("HTTP_STATUS", "Chặn tại commit boundary không cho bypass UI", "409 SWAP_NOT_ACTIONABLE", directCommit.ok ? "200 OK" : `${directCommit.httpStatus} ${directCommit.code}`, !directCommit.ok && directCommit.httpStatus === 409 && directCommit.code === "SWAP_NOT_ACTIONABLE");
        assertDeep("USER_MESSAGE_VI", "Thông báo tiếng Việt giải thích chờ đồng nghiệp xác nhận", "Chứa từ khóa chờ đồng nghiệp / trạng thái", prevApp.ok ? "" : prevApp.message, !prevApp.ok && (prevApp.message.toLowerCase().includes("đồng nghiệp") || prevApp.message.toLowerCase().includes("chờ")));
        assertDeep("MUTATION_GUARD", "Giữ nguyên trạng thái WAITING_PEER, chủ sở hữu & không sinh audit quyết định", `${statusBefore}|${ownerBefore}|${auditLenBefore}`, `${sw.status}|${asgBefore.employeeId}|${sw.auditTrail.length}`, sw.status === statusBefore && asgBefore.employeeId === ownerBefore && sw.auditTrail.length === auditLenBefore);
        return finish("EXPECTED_GUARD_PASS", "SW-06 chặn đúng 409 SWAP_NOT_ACTIONABLE (Approve & Reject + commit boundary) với 0 biến đổi.", sw.requestId);
      }

      // QC-03: Deep guard verification for SW-07..SW-12
      const expectedEligibilityFailCode: Record<string, string> = {
        "SW-07": "RECIPIENT_ACTIVE",
        "SW-08": "RECIPIENT_BRANCH",
        "SW-09": "RECIPIENT_EXACT_SKILL",
        "SW-10": "NO_SCHEDULE_OVERLAP",
        "SW-11": "NO_CONFLICTING_LEAVE",
        "SW-12": "TIME_FENCE",
      };
      if (expectedEligibilityFailCode[scenarioId]) {
        const expectedRule = expectedEligibilityFailCode[scenarioId];
        const det = swAdapter.getShiftSwapDetail(sw.requestId, cht);
        const failedRule = det.ok
          ? det.data.validationChecks.find((c) => c.code === expectedRule && !c.passed)
          : undefined;
        assertDeep("REASON_CODE", `Xác định đúng điều kiện không đạt (${expectedRule})`, `${expectedRule} = false`, failedRule ? `${failedRule.code} = false` : "NOT_FAILED", Boolean(failedRule));
        const prev = swAdapter.previewShiftSwapDecision({ requestId: sw.requestId, decision: "APPROVE" }, cht);
        assertDeep("HTTP_STATUS", "Mã HTTP & mã lỗi chặn phê duyệt", "422 SWAP_INELIGIBLE", prev.ok ? "200 OK" : `${prev.httpStatus} ${prev.code}`, !prev.ok && prev.httpStatus === 422 && prev.code === "SWAP_INELIGIBLE");
        const directApproveCommit = swAdapter.commitShiftSwapDecision(
          {
            requestId: sw.requestId,
            decision: "APPROVE",
            expectedVersion: sw.version,
            expectedSourceAssignmentId: sw.sourceAssignmentId,
            expectedRecipientEmployeeId: sw.recipientEmployeeId,
            previewToken: "FORGED",
          },
          cht
        );
        assertDeep("HTTP_STATUS", "Chặn Approve tại commit boundary (không dựa vào nút UI disable)", "422 SWAP_INELIGIBLE", directApproveCommit.ok ? "200 OK" : `${directApproveCommit.httpStatus} ${directApproveCommit.code}`, !directApproveCommit.ok && directApproveCommit.httpStatus === 422 && directApproveCommit.code === "SWAP_INELIGIBLE");
        assertDeep("USER_MESSAGE_VI", "Thông báo tiếng Việt khớp đúng nguyên nhân chặn", failedRule?.detailVi ?? expectedRule, prev.ok ? "" : prev.message, !prev.ok && Boolean(failedRule) && prev.message.includes(failedRule!.detailVi.slice(0, 12)));
        assertDeep("MUTATION_GUARD", "Không biến đổi trạng thái, chủ sở hữu ca, kỹ năng hoặc nhật ký", `${statusBefore}|${ownerBefore}|${skillBefore}|${auditLenBefore}`, `${sw.status}|${asgBefore.employeeId}|${asgBefore.assignedSkillTagId}|${sw.auditTrail.length}`, sw.status === statusBefore && asgBefore.employeeId === ownerBefore && asgBefore.assignedSkillTagId === skillBefore && sw.auditTrail.length === auditLenBefore);

        if (scenarioId === "SW-10") {
          assertDeep(
            "USER_MESSAGE_VI",
            "[SW-10] Cung cấp đầy đủ ngữ cảnh ca trùng (Tên ca, Ngày công, Khung giờ, Chi nhánh)",
            "Ca Giữa Ngày | 25/11/2026 | 10:00–18:00 | HMK Nguyễn Trãi",
            det.ok && det.data.scheduleConflictContext
              ? `${det.data.scheduleConflictContext.shiftName} | ${det.data.scheduleConflictContext.businessWorkDate} | ${det.data.scheduleConflictContext.timeRange} | ${det.data.scheduleConflictContext.branchName}`
              : "MISSING",
            Boolean(
              det.ok &&
                det.data.scheduleConflictContext &&
                det.data.scheduleConflictContext.shiftName.includes("Ca Giữa Ngày") &&
                det.data.scheduleConflictContext.businessWorkDate === "25/11/2026" &&
                det.data.scheduleConflictContext.timeRange === "10:00–18:00" &&
                det.data.scheduleConflictContext.branchName === "HMK Nguyễn Trãi"
            )
          );
        }

        if (scenarioId === "SW-11") {
          assertDeep(
            "USER_MESSAGE_VI",
            "[SW-11] Wording chuẩn tiếng Việt & gắn mã đơn nghỉ phép kèm liên kết trong phạm vi",
            "Người nhận có đơn nghỉ phép đã duyệt trùng với khung giờ ca này. | LV-2026-SW11 | canOpen=true",
            det.ok && det.data.leaveConflictContext
              ? `${failedRule?.detailVi ?? ""} | ${det.data.leaveConflictContext.requestCode ?? "NULL"} | canOpen=${det.data.leaveConflictContext.canOpenDetail}`
              : "MISSING",
            Boolean(
              det.ok &&
                failedRule?.detailVi ===
                  "Người nhận có đơn nghỉ phép đã duyệt trùng với khung giờ ca này." &&
                det.data.leaveConflictContext?.requestCode === "LV-2026-SW11" &&
                det.data.leaveConflictContext.canOpenDetail &&
                det.data.leaveConflictContext.detailRoute ===
                  "/manager/approvals/leaves/LV-SUP-SW11"
            )
          );
        }

        if (scenarioId === "SW-12") {
          assertDeep(
            "STATE_TRANSITION",
            "[SW-12] Đồng bộ Scenario Evaluation Time (14/11 05:30) > Cutoff (14/11 04:00) và không tự chuyển EXPIRED",
            "WAITING_MANAGER | clock=14/11/2026 05:30 | cutoff=14/11/2026 04:00",
            det.ok
              ? `${det.data.request.status} | clock=${det.data.businessClockDisplayVi} | cutoff=${det.data.timeFenceCutoffDisplayVi}`
              : "ERROR",
            Boolean(
              det.ok &&
                det.data.request.status === "WAITING_MANAGER" &&
                det.data.businessClockDisplayVi === "14/11/2026 05:30" &&
                det.data.timeFenceCutoffDisplayVi === "14/11/2026 04:00"
            )
          );

          // Boundary checks around 14/11/2026 04:00 cutoff using isolated stores
          const bStore = new MultiDomainOperationalStore();
          const bAdp = new LocalDemoShiftSwapApprovalAdapter(bStore);
          bStore.setBusinessClockOverrideIso("2026-11-14T03:59:00+07:00");
          const beforeCut = bAdp.previewShiftSwapDecision(
            { requestId: sw.requestId, decision: "APPROVE" },
            cht
          );
          bStore.setBusinessClockOverrideIso("2026-11-14T04:00:00+07:00");
          const atCut = bAdp.previewShiftSwapDecision(
            { requestId: sw.requestId, decision: "APPROVE" },
            cht
          );
          bStore.setBusinessClockOverrideIso("2026-11-14T04:01:00+07:00");
          const afterCut = bAdp.previewShiftSwapDecision(
            { requestId: sw.requestId, decision: "APPROVE" },
            cht
          );
          assertDeep(
            "REASON_CODE",
            "[SW-12] Kiểm tra biên mốc khóa (03:59 Đạt | 04:00 Đạt | 04:01 Chặn 422)",
            "03:59=OK | 04:00=OK | 04:01=422",
            `03:59=${beforeCut.ok ? "OK" : beforeCut.httpStatus} | 04:00=${atCut.ok ? "OK" : atCut.httpStatus} | 04:01=${afterCut.ok ? "OK" : afterCut.httpStatus}`,
            beforeCut.ok &&
              atCut.ok &&
              !afterCut.ok &&
              afterCut.httpStatus === 422 &&
              afterCut.code === "SWAP_INELIGIBLE"
          );
        }

        if (
          scenarioId === "SW-07" ||
          scenarioId === "SW-08" ||
          scenarioId === "SW-09" ||
          scenarioId === "SW-10" ||
          scenarioId === "SW-11" ||
          scenarioId === "SW-12"
        ) {
          const rejStore = new MultiDomainOperationalStore();
          const rejAdp = new LocalDemoShiftSwapApprovalAdapter(rejStore);
          const rejPrev = rejAdp.previewShiftSwapDecision({ requestId: sw.requestId, decision: "REJECT" }, cht);
          assertDeep("HTTP_STATUS", "Nhánh Từ chối trên yêu cầu không đủ điều kiện vẫn khả dụng", "200 OK", rejPrev.ok ? "200 OK" : `${rejPrev.httpStatus} ${rejPrev.code}`, rejPrev.ok);
          if (rejPrev.ok) {
            const rejCom = rejAdp.commitShiftSwapDecision(
              {
                requestId: sw.requestId,
                decision: "REJECT",
                expectedVersion: rejPrev.data.expectedVersion,
                expectedSourceAssignmentId: rejPrev.data.expectedSourceAssignmentId,
                expectedRecipientEmployeeId: rejPrev.data.expectedRecipientEmployeeId,
                previewToken: rejPrev.data.previewToken,
                managerNote: `Từ chối do không đạt ${expectedRule}`,
              },
              cht
            );
            assertDeep(
              "STATE_TRANSITION",
              "[SW-F10] Sau khi Reject giữ nguyên Historical Consent & Assignment Owner ban đầu",
              `REJECTED|peerAccepted=true|owner=${ownerBefore}`,
              rejCom.ok
                ? `${rejCom.data.request.status}|peerAccepted=${rejCom.data.request.peerAccepted}|owner=${rejCom.data.actualShiftOwner?.employeeId ?? "NONE"}`
                : rejCom.code,
              rejCom.ok &&
                rejCom.data.request.status === "REJECTED" &&
                rejCom.data.request.peerAccepted &&
                Boolean(rejCom.data.request.peerAcceptedAtDisplay) &&
                rejCom.data.actualShiftOwner?.employeeId === ownerBefore
            );
          }
        }
        return finish(
          "EXPECTED_GUARD_PASS",
          `${scenarioId} chặn đúng 422 SWAP_INELIGIBLE (${expectedRule}) tại preview & commit boundary với 0 biến đổi dữ liệu.`,
          sw.requestId,
          null,
          true,
          det.ok
            ? {
                simulatedBusinessClockVi: `${det.data.businessClockDisplayVi} (${det.data.businessClockIso})`,
              }
            : undefined
        );
      }

      if (scenarioId === "SW-13") {
        const prev = swAdapter.previewShiftSwapDecision({ requestId: sw.requestId, decision: "APPROVE" }, cht);
        assertDeep("HTTP_STATUS", "Tạo bản xem trước v1", "200 OK", prev.ok ? "200 OK" : prev.code, prev.ok);
        isoStore.qcBumpEntityVersionForStaleConflict(sw.requestId);
        if (prev.ok) {
          const com = swAdapter.commitShiftSwapDecision(
            {
              requestId: sw.requestId,
              decision: "APPROVE",
              expectedVersion: prev.data.expectedVersion,
              expectedSourceAssignmentId: prev.data.expectedSourceAssignmentId,
              expectedRecipientEmployeeId: prev.data.expectedRecipientEmployeeId,
              previewToken: prev.data.previewToken,
            },
            cht
          );
          assertDeep("REASON_CODE", "Chặn xung đột phiên bản đồng thời", "409 STALE_VERSION_CONFLICT", com.ok ? "200 OK" : `${com.httpStatus} ${com.code}`, !com.ok && com.httpStatus === 409 && com.code === "STALE_VERSION_CONFLICT");
          assertDeep("MUTATION_GUARD", "Chủ sở hữu phân công không bị ghi đè", ownerBefore, asgBefore.employeeId, asgBefore.employeeId === ownerBefore);
        }
        return finish("EXPECTED_GUARD_PASS", "SW-13 chặn đúng 409 STALE_VERSION_CONFLICT với 0 chuyển ca sai lệch.", sw.requestId);
      }

      if (scenarioId === "SW-14") {
        const selfAppPrev = swAdapter.previewShiftSwapDecision({ requestId: sw.requestId, decision: "APPROVE" }, cht);
        const selfRejPrev = swAdapter.previewShiftSwapDecision({ requestId: sw.requestId, decision: "REJECT" }, cht);
        const selfAppCommit = swAdapter.commitShiftSwapDecision(
          {
            requestId: sw.requestId,
            decision: "APPROVE",
            expectedVersion: sw.version,
            expectedSourceAssignmentId: sw.sourceAssignmentId,
            expectedRecipientEmployeeId: sw.recipientEmployeeId,
            previewToken: "FORGED",
          },
          cht
        );
        const selfRejCommit = swAdapter.commitShiftSwapDecision(
          {
            requestId: sw.requestId,
            decision: "REJECT",
            expectedVersion: sw.version,
            expectedSourceAssignmentId: sw.sourceAssignmentId,
            expectedRecipientEmployeeId: sw.recipientEmployeeId,
            previewToken: "FORGED",
            managerNote: "Tự từ chối đơn của chính mình",
          },
          cht
        );
        assertDeep(
          "REASON_CODE",
          "Chặn CHT tự duyệt & tự từ chối đơn đổi ca của chính mình (Preview & Commit boundary)",
          "422 SELF_APPROVAL_FORBIDDEN (cả 4 lệnh)",
          `${selfAppPrev.ok ? "200" : selfAppPrev.code}|${selfRejPrev.ok ? "200" : selfRejPrev.code}|${selfAppCommit.ok ? "200" : selfAppCommit.code}|${selfRejCommit.ok ? "200" : selfRejCommit.code}`,
          !selfAppPrev.ok &&
            selfAppPrev.httpStatus === 422 &&
            selfAppPrev.code === "SELF_APPROVAL_FORBIDDEN" &&
            !selfRejPrev.ok &&
            selfRejPrev.httpStatus === 422 &&
            selfRejPrev.code === "SELF_APPROVAL_FORBIDDEN" &&
            !selfAppCommit.ok &&
            selfAppCommit.httpStatus === 422 &&
            selfAppCommit.code === "SELF_APPROVAL_FORBIDDEN" &&
            !selfRejCommit.ok &&
            selfRejCommit.httpStatus === 422 &&
            selfRejCommit.code === "SELF_APPROVAL_FORBIDDEN"
        );
        assertDeep(
          "USER_MESSAGE_VI",
          "[SW-14] Thông điệp định hướng xử lý bởi cấp quản lý có thẩm quyền",
          "Yêu cầu của bạn cần được cấp quản lý có thẩm quyền xử lý.",
          selfAppPrev.ok ? "" : selfAppPrev.message,
          !selfAppPrev.ok &&
            selfAppPrev.message.includes(
              "Yêu cầu của bạn cần được cấp quản lý có thẩm quyền xử lý."
            )
        );
        const roRes = swAdapter.previewShiftSwapDecision({ requestId: sw.requestId, decision: "APPROVE" }, tkOnly);
        assertDeep("SCOPE_ISOLATION", "Chặn QL chỉ có quyền chấm công", "403 FORBIDDEN_SHIFT_SWAP_APPROVE", roRes.ok ? "200 OK" : `${roRes.httpStatus} ${roRes.code}`, !roRes.ok && roRes.httpStatus === 403);
        const outRes = swAdapter.getShiftSwapDetail(sw.requestId, outScope);
        assertDeep("SCOPE_ISOLATION", "Chặn CHT ngoài phạm vi chi nhánh", "403 OUT_OF_DATA_SCOPE", outRes.ok ? "200 OK" : `${outRes.httpStatus} ${outRes.code}`, !outRes.ok && outRes.httpStatus === 403 && outRes.code === "OUT_OF_DATA_SCOPE");
        assertDeep("MUTATION_GUARD", "Không biến đổi dữ liệu sau các thao tác bị chặn", `${statusBefore}|${ownerBefore}`, `${sw.status}|${asgBefore.employeeId}`, sw.status === statusBefore && asgBefore.employeeId === ownerBefore);
        return finish("EXPECTED_GUARD_PASS", "SW-14 chặn đúng tự duyệt/tự từ chối (422 tại preview & commit), sai quyền (403) và ngoài phạm vi (403).", sw.requestId);
      }

      if (scenarioId === "SW-15") {
        const det = swAdapter.getShiftSwapDetail(sw.requestId, cht);
        assertDeep(
          "CONTRACT_BOUNDARY",
          "[SW-15] Không tạo dữ liệu giả cho ca đối ứng khi hợp đồng hai chiều chưa hoàn thiện",
          "TWO_WAY_EXCHANGE | counterpartShift=null | counterpartAssignment=null",
          det.ok
            ? `${det.data.request.swapMode} | counterpartShift=${det.data.counterpartShift ? "SET" : "null"} | counterpartAssignment=${det.data.counterpartAssignment ? "SET" : "null"}`
            : det.code,
          Boolean(
            det.ok &&
              det.data.request.swapMode === "TWO_WAY_EXCHANGE" &&
              det.data.counterpartShift === null &&
              det.data.counterpartAssignment === null
          )
        );
        const prev = swAdapter.previewShiftSwapDecision({ requestId: sw.requestId, decision: "APPROVE" }, cht);
        const directApprove = swAdapter.commitShiftSwapDecision(
          {
            requestId: sw.requestId,
            decision: "APPROVE",
            expectedVersion: sw.version,
            expectedSourceAssignmentId: sw.sourceAssignmentId,
            expectedRecipientEmployeeId: sw.recipientEmployeeId,
            previewToken: "FORGED",
          },
          cht
        );
        assertDeep(
          "CONTRACT_BOUNDARY",
          "Chặn an toàn hoán đổi hai chiều khi chưa có contract (Preview & Commit boundary)",
          "422 TWO_WAY_SWAP_CONTRACT_PENDING",
          `${prev.ok ? "200" : `${prev.httpStatus} ${prev.code}`} | ${directApprove.ok ? "200" : `${directApprove.httpStatus} ${directApprove.code}`}`,
          !prev.ok &&
            prev.httpStatus === 422 &&
            prev.code === "TWO_WAY_SWAP_CONTRACT_PENDING" &&
            !directApprove.ok &&
            directApprove.httpStatus === 422 &&
            directApprove.code === "TWO_WAY_SWAP_CONTRACT_PENDING"
        );
        assertDeep("MUTATION_GUARD", "Không biến đổi chủ sở hữu ca nguồn hoặc ca đối ứng", `${statusBefore}|${ownerBefore}`, `${sw.status}|${asgBefore.employeeId}`, sw.status === statusBefore && asgBefore.employeeId === ownerBefore);

        // Isolated Reject check for SW-15: must close cleanly with "Không thực hiện đổi ca" & 0 assignment mutation
        const rejStore15 = new MultiDomainOperationalStore();
        const rejAdp15 = new LocalDemoShiftSwapApprovalAdapter(rejStore15);
        const rejPrev15 = rejAdp15.previewShiftSwapDecision({ requestId: sw.requestId, decision: "REJECT" }, cht);
        if (rejPrev15.ok) {
          const rejCom15 = rejAdp15.commitShiftSwapDecision(
            {
              requestId: sw.requestId,
              decision: "REJECT",
              expectedVersion: rejPrev15.data.expectedVersion,
              expectedSourceAssignmentId: rejPrev15.data.expectedSourceAssignmentId,
              expectedRecipientEmployeeId: rejPrev15.data.expectedRecipientEmployeeId,
              previewToken: rejPrev15.data.previewToken,
              managerNote: "Từ chối do đổi ca hai chiều chưa mở hỗ trợ",
            },
            cht
          );
          assertDeep(
            "STATE_TRANSITION",
            "[SW-15] Nhánh Từ chối đóng đơn sạch với ngữ nghĩa Không thực hiện đổi ca & giữ nguyên phân công",
            `REJECTED|owner=${ownerBefore}`,
            rejCom15.ok
              ? `${rejCom15.data.request.status}|owner=${rejCom15.data.actualShiftOwner?.employeeId ?? "NONE"}`
              : rejCom15.code,
            Boolean(
              rejCom15.ok &&
                rejCom15.data.request.status === "REJECTED" &&
                rejCom15.data.actualShiftOwner?.employeeId === ownerBefore &&
                rejCom15.data.request.auditTrail[
                  rejCom15.data.request.auditTrail.length - 1
                ]?.detailVi.includes("Không thực hiện đổi ca")
            )
          );
        }
        return finish(
          "CONTRACT_PENDING_GUARD_PASS",
          "Chốt chặn đã được kiểm chứng. Luồng đổi ca hai chiều chưa có contract hoàn chỉnh (TWO_WAY_SWAP_CONTRACT_PENDING).",
          sw.requestId,
          "Luồng đổi ca hai chiều chưa có contract hoàn chỉnh."
        );
      }

      if (scenarioId === "SW-17") {
        const detLocked = swAdapter.getShiftSwapDetail(sw.requestId, cht);
        assertDeep(
          "STATE_TRANSITION",
          "[SW-F17] Kỳ công khóa ở chế độ chỉ đọc (WAITING_MANAGER, canManagerAct=false, đúng thông điệp khóa kỳ công)",
          "WAITING_MANAGER|LOCKED|canAct=false|lockedPeriodMsg",
          detLocked.ok
            ? `${detLocked.data.request.status}|${detLocked.data.shift.payrollPeriodStatus}|canAct=${detLocked.data.canManagerAct}|msg=${detLocked.data.actionBlockReasonVi ?? "NONE"}`
            : detLocked.code,
          Boolean(
            detLocked.ok &&
              detLocked.data.request.status === "WAITING_MANAGER" &&
              detLocked.data.shift.payrollPeriodStatus === "LOCKED" &&
              detLocked.data.canManagerAct === false &&
              (detLocked.data.actionBlockReasonVi ?? "").includes(
                "Kỳ công T10/2026 đã khóa sổ. Bạn chỉ có thể xem thông tin, không thể duyệt hoặc từ chối yêu cầu này."
              )
          )
        );
        const prevApp = swAdapter.previewShiftSwapDecision(
          { requestId: sw.requestId, decision: "APPROVE" },
          cht
        );
        const prevRej = swAdapter.previewShiftSwapDecision(
          { requestId: sw.requestId, decision: "REJECT" },
          cht
        );
        assertDeep(
          "REASON_CODE",
          "Chặn Xem trước Duyệt đổi ca thuộc kỳ công đã khóa",
          "422 PAYROLL_PERIOD_LOCKED",
          prevApp.ok ? "200 OK" : `${prevApp.httpStatus} ${prevApp.code}`,
          !prevApp.ok &&
            prevApp.httpStatus === 422 &&
            prevApp.code === "PAYROLL_PERIOD_LOCKED"
        );
        assertDeep(
          "REASON_CODE",
          "Chặn Xem trước Từ chối đổi ca thuộc kỳ công đã khóa",
          "422 PAYROLL_PERIOD_LOCKED",
          prevRej.ok ? "200 OK" : `${prevRej.httpStatus} ${prevRej.code}`,
          !prevRej.ok &&
            prevRej.httpStatus === 422 &&
            prevRej.code === "PAYROLL_PERIOD_LOCKED"
        );

        // Commit-boundary direct enforcement (bypassing UI) for BOTH Approve and Reject
        const comApp = swAdapter.commitShiftSwapDecision(
          {
            requestId: sw.requestId,
            decision: "APPROVE",
            expectedVersion: sw.version,
            expectedSourceAssignmentId: sw.sourceAssignmentId,
            expectedRecipientEmployeeId: sw.recipientEmployeeId,
            previewToken: "FORGED_LOCKED_APPROVE",
          },
          cht
        );
        const comRej = swAdapter.commitShiftSwapDecision(
          {
            requestId: sw.requestId,
            decision: "REJECT",
            expectedVersion: sw.version,
            expectedSourceAssignmentId: sw.sourceAssignmentId,
            expectedRecipientEmployeeId: sw.recipientEmployeeId,
            previewToken: "FORGED_LOCKED_REJECT",
            managerNote: "Cố tình từ chối khi kỳ công đã khóa",
          },
          cht
        );
        assertDeep(
          "REASON_CODE",
          "[SW-F17] Chặn trực tiếp tại commit boundary cho cả APPROVE & REJECT trên kỳ công khóa",
          "422 PAYROLL_PERIOD_LOCKED (APPROVE & REJECT)",
          `${comApp.ok ? "200" : `${comApp.httpStatus} ${comApp.code}`} | ${comRej.ok ? "200" : `${comRej.httpStatus} ${comRej.code}`}`,
          !comApp.ok &&
            comApp.httpStatus === 422 &&
            comApp.code === "PAYROLL_PERIOD_LOCKED" &&
            !comRej.ok &&
            comRej.httpStatus === 422 &&
            comRej.code === "PAYROLL_PERIOD_LOCKED"
        );

        // Mid-confirmation period lock simulation: preview while OPEN -> period locks -> commit blocked
        const midLockStore = new MultiDomainOperationalStore();
        const midLockAdapter = new LocalDemoShiftSwapApprovalAdapter(midLockStore);
        const midSw = midLockStore.state.shiftSwaps.find(
          (x) => x.requestId === "SW-REQ-001"
        )!;
        const midShift = midLockStore.state.shifts.find(
          (s) => s.shiftInstanceId === midSw.shiftInstanceId
        )!;
        const midAsg = midLockStore.state.assignments.find(
          (a) => a.assignmentId === midSw.sourceAssignmentId
        )!;
        const midOwnerBefore = midAsg.employeeId;
        const midAuditBefore = midSw.auditTrail.length;
        const openPrevApp = midLockAdapter.previewShiftSwapDecision(
          { requestId: midSw.requestId, decision: "APPROVE" },
          cht
        );
        const openPrevRej = midLockAdapter.previewShiftSwapDecision(
          { requestId: midSw.requestId, decision: "REJECT" },
          cht
        );
        // Lock the payroll period AFTER manager opened Confirmation Bottom Sheet
        midShift.payrollPeriodStatus = "LOCKED";
        const midCommitApp = openPrevApp.ok
          ? midLockAdapter.commitShiftSwapDecision(
              {
                requestId: midSw.requestId,
                decision: "APPROVE",
                expectedVersion: openPrevApp.data.expectedVersion,
                expectedSourceAssignmentId:
                  openPrevApp.data.expectedSourceAssignmentId,
                expectedRecipientEmployeeId:
                  openPrevApp.data.expectedRecipientEmployeeId,
                previewToken: openPrevApp.data.previewToken,
              },
              cht
            )
          : openPrevApp;
        const midCommitRej = openPrevRej.ok
          ? midLockAdapter.commitShiftSwapDecision(
              {
                requestId: midSw.requestId,
                decision: "REJECT",
                expectedVersion: openPrevRej.data.expectedVersion,
                expectedSourceAssignmentId:
                  openPrevRej.data.expectedSourceAssignmentId,
                expectedRecipientEmployeeId:
                  openPrevRej.data.expectedRecipientEmployeeId,
                previewToken: openPrevRej.data.previewToken,
                managerNote: "Lý do từ chối khi kỳ công vừa bị khóa",
              },
              cht
            )
          : openPrevRej;
        assertDeep(
          "REASON_CODE",
          "[SW-F17] Kỳ công bị khóa sau khi đã mở Confirmation Bottom Sheet phải chặn tại commit boundary (0 đột biến)",
          "422 PAYROLL_PERIOD_LOCKED|WAITING_MANAGER|0 audit added",
          `${midCommitApp.ok ? "200" : `${midCommitApp.httpStatus} ${midCommitApp.code}`}|${midCommitRej.ok ? "200" : `${midCommitRej.httpStatus} ${midCommitRej.code}`}|${midSw.status}|auditDelta=${midSw.auditTrail.length - midAuditBefore}`,
          !midCommitApp.ok &&
            midCommitApp.httpStatus === 422 &&
            midCommitApp.code === "PAYROLL_PERIOD_LOCKED" &&
            !midCommitRej.ok &&
            midCommitRej.httpStatus === 422 &&
            midCommitRej.code === "PAYROLL_PERIOD_LOCKED" &&
            midSw.status === "WAITING_MANAGER" &&
            midAsg.employeeId === midOwnerBefore &&
            midSw.auditTrail.length === midAuditBefore
        );

        assertDeep(
          "MUTATION_GUARD",
          "Không biến đổi trạng thái, phân công hay lịch sử kiểm toán trên SW-17",
          `${statusBefore}|${ownerBefore}|audit=${auditLenBefore}`,
          `${sw.status}|${asgBefore.employeeId}|audit=${sw.auditTrail.length}`,
          sw.status === statusBefore &&
            asgBefore.employeeId === ownerBefore &&
            sw.auditTrail.length === auditLenBefore
        );
        return finish(
          "EXPECTED_GUARD_PASS",
          "SW-17 chặn tuyệt đối 422 PAYROLL_PERIOD_LOCKED tại cả preview, commit và khóa kỳ công giữa chừng (chế độ chỉ đọc).",
          sw.requestId
        );
      }
    }

    // ------------------------------------------------------------------------
    // 3. SHIFT REGISTRATION CANCELLATION (SRC-01..SRC-18)
    // ------------------------------------------------------------------------
    if (scenarioId.startsWith("SRC-")) {
      const src = isoStore.state.srcRequests.find((x) => x.scenarioCode === scenarioId)!;
      isoStore.ensureBaselineCaptured(src.requestId);
      const sh = isoStore.state.shifts.find((s) => s.shiftInstanceId === src.shiftInstanceId)!;
      const reg = isoStore.state.registrations.find((r) => r.registrationId === src.registrationId)!;
      const slotsBefore = sh.skillQuotas[src.requestedSkillTagId].availableSlots;
      const cashierBefore = sh.skillQuotas.CASHIER.availableSlots;

      if (["SRC-01", "SRC-02", "SRC-09", "SRC-10", "SRC-14"].includes(scenarioId)) {
        const prev = srcAdapter.previewSrcDecision({ requestId: src.requestId, decision: "APPROVE" }, cht);
        assertDeep("HTTP_STATUS", "Xem trước duyệt hủy đăng ký ca", "200 OK", prev.ok ? "200 OK" : prev.code, prev.ok);
        if (prev.ok) {
          const com = srcAdapter.commitSrcDecision(
            {
              requestId: src.requestId,
              decision: "APPROVE",
              expectedVersion: prev.data.expectedVersion,
              expectedRegistrationId: prev.data.expectedRegistrationId,
              expectedShiftInstanceId: prev.data.expectedShiftInstanceId,
              previewToken: prev.data.previewToken,
            },
            cht
          );
          assertDeep("STATE_TRANSITION", "Yêu cầu SRC -> APPROVED & Đăng ký -> REJECTED", "APPROVED|REJECTED", com.ok ? `${com.data.request.status}|${com.data.registration.status}` : "ERR", com.ok && com.data.request.status === "APPROVED" && com.data.registration.status === "REJECTED");
          assertDeep("MUTATION_GUARD", "ShiftInstance giữ nguyên PENDING_APPROVAL", "PENDING_APPROVAL", com.ok ? com.data.shift.publishState : "ERR", com.ok && com.data.shift.publishState === "PENDING_APPROVAL");
          const expectedSlots = scenarioId === "SRC-09" ? slotsBefore : slotsBefore + 1;
          assertDeep("STATE_TRANSITION", "Định mức slot trống sau khi duyệt hủy", String(expectedSlots), com.ok ? String(com.data.skillBucket.availableSlots) : "ERR", com.ok && com.data.skillBucket.availableSlots === expectedSlots);
          if (scenarioId === "SRC-10") {
            assertDeep("MUTATION_GUARD", "Cô lập slot kỹ năng khác (Thu ngân giữ nguyên)", String(cashierBefore), String(sh.skillQuotas.CASHIER.availableSlots), sh.skillQuotas.CASHIER.availableSlots === cashierBefore);
          }
          if (scenarioId === "SRC-14") {
            assertDeep("MUTATION_GUARD", "Giữ nguyên recurringSeriesId của chuỗi định kỳ", "REC-SERIES-2026-Q4-09", reg.recurringSeriesId ?? "NULL", reg.recurringSeriesId === "REC-SERIES-2026-Q4-09");
          }
        }
        return finish("EXECUTABLE_FULL_PATH_PASS", `Hoàn tất kiểm chứng duyệt hủy ĐK ca ${scenarioId}.`, src.requestId);
      }

      if (scenarioId === "SRC-03") {
        const prev = srcAdapter.previewSrcDecision({ requestId: src.requestId, decision: "REJECT" }, cht);
        assertDeep("HTTP_STATUS", "Xem trước từ chối SRC", "200 OK", prev.ok ? "200 OK" : prev.code, prev.ok);
        if (prev.ok) {
          const com = srcAdapter.commitSrcDecision(
            {
              requestId: src.requestId,
              decision: "REJECT",
              expectedVersion: prev.data.expectedVersion,
              expectedRegistrationId: prev.data.expectedRegistrationId,
              expectedShiftInstanceId: prev.data.expectedShiftInstanceId,
              previewToken: prev.data.previewToken,
              managerNote: "Giữ đăng ký ca sáng",
            },
            cht
          );
          assertDeep("STATE_TRANSITION", "SRC -> REJECTED & Đăng ký giữ PENDING", "REJECTED|PENDING", com.ok ? `${com.data.request.status}|${com.data.registration.status}` : "ERR", com.ok && com.data.request.status === "REJECTED" && com.data.registration.status === "PENDING");
          assertDeep("MUTATION_GUARD", "Slot trống giữ nguyên", String(slotsBefore), String(sh.skillQuotas[src.requestedSkillTagId].availableSlots), sh.skillQuotas[src.requestedSkillTagId].availableSlots === slotsBefore);
        }
        return finish("EXPECTED_GUARD_PASS", "SRC-03 từ chối giữ nguyên đăng ký PENDING và định mức slot.", src.requestId);
      }

      if (["SRC-04", "SRC-05", "SRC-06", "SRC-07", "SRC-08"].includes(scenarioId)) {
        const det = srcAdapter.getSrcDetail(src.requestId, cht);
        assertDeep("STATE_TRANSITION", "Bản ghi kết thúc chỉ đọc", "canManagerAct = false", det.ok ? `canManagerAct = ${det.data.canManagerAct}` : det.code, det.ok && !det.data.canManagerAct);
        const prev = srcAdapter.previewSrcDecision({ requestId: src.requestId, decision: "APPROVE" }, cht);
        assertDeep("REASON_CODE", "Chặn xử lý lại bản ghi đã kết thúc", "409 SRC_ALREADY_TERMINAL", prev.ok ? "200 OK" : `${prev.httpStatus} ${prev.code}`, !prev.ok && prev.httpStatus === 409 && prev.code === "SRC_ALREADY_TERMINAL");
        assertDeep("MUTATION_GUARD", "Slot trống không thay đổi", String(slotsBefore), String(sh.skillQuotas[src.requestedSkillTagId].availableSlots), sh.skillQuotas[src.requestedSkillTagId].availableSlots === slotsBefore);
        return finish("EXPECTED_GUARD_PASS", `Bản ghi lịch sử/kết thúc ${scenarioId} chặn 409 SRC_ALREADY_TERMINAL đúng chuẩn.`, src.requestId);
      }

      if (scenarioId === "SRC-11") {
        const selfRes = srcAdapter.previewSrcDecision({ requestId: src.requestId, decision: "APPROVE" }, cht);
        assertDeep("REASON_CODE", "Chặn CHT tự duyệt SRC của chính mình", "422 SELF_APPROVAL_FORBIDDEN", selfRes.ok ? "200 OK" : `${selfRes.httpStatus} ${selfRes.code}`, !selfRes.ok && selfRes.httpStatus === 422 && selfRes.code === "SELF_APPROVAL_FORBIDDEN");
        const roRes = srcAdapter.previewSrcDecision({ requestId: src.requestId, decision: "APPROVE" }, tkOnly);
        assertDeep("SCOPE_ISOLATION", "Chặn QL chỉ có quyền chấm công", "403 FORBIDDEN_SRC_APPROVE", roRes.ok ? "200 OK" : `${roRes.httpStatus} ${roRes.code}`, !roRes.ok && roRes.httpStatus === 403);
        const outRes = srcAdapter.getSrcDetail(src.requestId, outScope);
        assertDeep("SCOPE_ISOLATION", "Chặn CHT ngoài phạm vi chi nhánh", "403 OUT_OF_DATA_SCOPE", outRes.ok ? "200 OK" : `${outRes.httpStatus} ${outRes.code}`, !outRes.ok && outRes.httpStatus === 403 && outRes.code === "OUT_OF_DATA_SCOPE");
        assertDeep("MUTATION_GUARD", "Slot và trạng thái không biến đổi", `PENDING|${slotsBefore}`, `${src.status}|${sh.skillQuotas[src.requestedSkillTagId].availableSlots}`, src.status === "PENDING" && sh.skillQuotas[src.requestedSkillTagId].availableSlots === slotsBefore);
        return finish("EXPECTED_GUARD_PASS", "SRC-11 chặn tự duyệt (422), sai quyền (403) và ngoài phạm vi (403).", src.requestId);
      }

      if (scenarioId === "SRC-12") {
        const prev = srcAdapter.previewSrcDecision({ requestId: src.requestId, decision: "APPROVE" }, cht);
        assertDeep("HTTP_STATUS", "Mở xem trước v1", "200 OK", prev.ok ? "200 OK" : prev.code, prev.ok);
        const wd = srcAdapter.employeeWithdrawPendingSrc(src.requestId, src.employeeId);
        assertDeep("STATE_TRANSITION", "Nhân viên thu hồi thành WITHDRAWN", "WITHDRAWN", wd.ok ? wd.data.status : wd.code, wd.ok && wd.data.status === "WITHDRAWN");
        if (prev.ok) {
          const com = srcAdapter.commitSrcDecision(
            {
              requestId: src.requestId,
              decision: "APPROVE",
              expectedVersion: prev.data.expectedVersion,
              expectedRegistrationId: prev.data.expectedRegistrationId,
              expectedShiftInstanceId: prev.data.expectedShiftInstanceId,
              previewToken: prev.data.previewToken,
            },
            cht
          );
          assertDeep("REASON_CODE", "Chặn Quản lý commit sau khi NV thu hồi", "409 STALE_VERSION_CONFLICT", com.ok ? "200 OK" : `${com.httpStatus} ${com.code}`, !com.ok && com.httpStatus === 409 && com.code === "STALE_VERSION_CONFLICT");
          assertDeep("MUTATION_GUARD", "Giữ nguyên WITHDRAWN, đăng ký PENDING & slot không đổi", `WITHDRAWN|PENDING|${slotsBefore}`, `${src.status}|${reg.status}|${sh.skillQuotas[src.requestedSkillTagId].availableSlots}`, src.status === "WITHDRAWN" && reg.status === "PENDING" && sh.skillQuotas[src.requestedSkillTagId].availableSlots === slotsBefore);
        }
        return finish("EXPECTED_GUARD_PASS", "SRC-12 chặn 409 khi NV đã thu hồi trước thời điểm Quản lý xác nhận.", src.requestId);
      }

      if (scenarioId === "SRC-13") {
        const prev = srcAdapter.previewSrcDecision({ requestId: src.requestId, decision: "APPROVE" }, cht);
        assertDeep("HTTP_STATUS", "Mở xem trước v1", "200 OK", prev.ok ? "200 OK" : prev.code, prev.ok);
        srcAdapter.systemPublishShiftAndAutoCloseSrc(src.shiftInstanceId);
        if (prev.ok) {
          const com = srcAdapter.commitSrcDecision(
            {
              requestId: src.requestId,
              decision: "APPROVE",
              expectedVersion: prev.data.expectedVersion,
              expectedRegistrationId: prev.data.expectedRegistrationId,
              expectedShiftInstanceId: prev.data.expectedShiftInstanceId,
              previewToken: prev.data.previewToken,
            },
            cht
          );
          assertDeep("REASON_CODE", "Chặn Quản lý commit sau khi ca PUBLISHED", "409 STALE_VERSION_CONFLICT", com.ok ? "200 OK" : `${com.httpStatus} ${com.code}`, !com.ok && com.httpStatus === 409 && com.code === "STALE_VERSION_CONFLICT");
          assertDeep("MUTATION_GUARD", "Giữ nguyên AUTO_REJECTED & PUBLISHED", "AUTO_REJECTED|PUBLISHED", `${src.status}|${sh.publishState}`, src.status === "AUTO_REJECTED" && sh.publishState === "PUBLISHED");
        }
        return finish("EXPECTED_GUARD_PASS", "SRC-13 tự động đóng AUTO_REJECTED khi ca PUBLISHED và chặn commit muộn 409.", src.requestId);
      }

      if (scenarioId === "SRC-15") {
        const dup = srcAdapter.submitEmployeeSrcRequest({ registrationId: src.registrationId, reason: "Gửi trùng" });
        assertDeep("REASON_CODE", "Chặn gửi trùng SRC khi đang có đơn PENDING", "409 DUPLICATE_PENDING_SRC", dup.ok ? "200 OK" : `${dup.httpStatus} ${dup.code}`, !dup.ok && dup.httpStatus === 409 && dup.code === "DUPLICATE_PENDING_SRC");
        srcAdapter.employeeWithdrawPendingSrc(src.requestId, src.employeeId);
        const resub = srcAdapter.submitEmployeeSrcRequest({ registrationId: src.registrationId, reason: "Gửi lại sau thu hồi" });
        assertDeep("STATE_TRANSITION", "Gửi lại sau thu hồi cấp Mã yêu cầu mới", `Khác ${src.requestId}`, resub.ok ? resub.data.requestId : "ERR", resub.ok && resub.data.requestId !== src.requestId && resub.data.previousWithdrawnRequestId === src.requestId);
        return finish("EXPECTED_GUARD_PASS", "SRC-15 chặn gửi trùng 409 và cấp Mã yêu cầu mới sau khi thu hồi.", src.requestId);
      }

      if (scenarioId === "SRC-16") {
        const res = srcAdapter.systemRejectRegistrationAndAutoCloseSrc(src.registrationId);
        const closedCount = res.ok ? res.data.closedSrcIds.length : -1;
        assertDeep("STATE_TRANSITION", "Từ chối xếp lịch tự động đóng SRC sang AUTO_REJECTED", "closedCount = 1, AUTO_REJECTED", `closedCount = ${closedCount}, ${src.status}`, res.ok && closedCount === 1 && src.status === "AUTO_REJECTED");
        assertDeep("MUTATION_GUARD", "Hoàn slot đúng 1 lần (không hoàn kép)", String(slotsBefore + 1), String(sh.skillQuotas[src.requestedSkillTagId].availableSlots), sh.skillQuotas[src.requestedSkillTagId].availableSlots === slotsBefore + 1);
        return finish("EXPECTED_GUARD_PASS", "SRC-16 tự động đóng SRC khi đăng ký bị từ chối trực tiếp mà không cộng kép slot.", src.requestId);
      }

      if (scenarioId === "SRC-17") {
        const wrongOwner = srcAdapter.employeeWithdrawPendingSrc(src.requestId, "EMP-B01");
        assertDeep("REASON_CODE", "Chặn nhân viên khác thu hồi hộ", "403 CANCEL_WITHDRAW_NOT_OWNER", wrongOwner.ok ? "200 OK" : `${wrongOwner.httpStatus} ${wrongOwner.code}`, !wrongOwner.ok && wrongOwner.httpStatus === 403 && wrongOwner.code === "CANCEL_WITHDRAW_NOT_OWNER");
        const alreadyProc = srcAdapter.employeeWithdrawPendingSrc("SRC-REQ-004", "EMP-A01");
        assertDeep("REASON_CODE", "Chặn thu hồi yêu cầu đã xử lý", "409 CANCEL_WITHDRAW_ALREADY_PROCESSED", alreadyProc.ok ? "200 OK" : `${alreadyProc.httpStatus} ${alreadyProc.code}`, !alreadyProc.ok && alreadyProc.httpStatus === 409 && alreadyProc.code === "CANCEL_WITHDRAW_ALREADY_PROCESSED");
        const okWd = srcAdapter.employeeWithdrawPendingSrc(src.requestId, "EMP-A01");
        assertDeep("STATE_TRANSITION", "Chính chủ thu hồi thành công & ghi nhận withdrawnBy", "WITHDRAWN|EMP-A01", okWd.ok ? `${okWd.data.status}|${okWd.data.withdrawnByEmployeeId}` : "ERR", okWd.ok && okWd.data.status === "WITHDRAWN" && okWd.data.withdrawnByEmployeeId === "EMP-A01" && Boolean(okWd.data.withdrawnAtDisplay));
        const repeatWd = srcAdapter.employeeWithdrawPendingSrc(src.requestId, "EMP-A01");
        assertDeep("REASON_CODE", "Chặn thu hồi lặp lại đơn đã WITHDRAWN", "409 CANCEL_WITHDRAW_ONLY_PENDING", repeatWd.ok ? "200 OK" : `${repeatWd.httpStatus} ${repeatWd.code}`, !repeatWd.ok && repeatWd.httpStatus === 409 && repeatWd.code === "CANCEL_WITHDRAW_ONLY_PENDING");
        assertDeep("MUTATION_GUARD", "Đăng ký gốc vẫn PENDING và slot không đổi", `PENDING|${slotsBefore}`, `${reg.status}|${sh.skillQuotas[src.requestedSkillTagId].availableSlots}`, reg.status === "PENDING" && sh.skillQuotas[src.requestedSkillTagId].availableSlots === slotsBefore);
        return finish("EXPECTED_GUARD_PASS", "SRC-17 kiểm chứng đầy đủ VAL-SRC-WD-01..05 (403/409/metadata thu hồi).", src.requestId);
      }

      if (scenarioId === "SRC-18") {
        const prev = srcAdapter.previewSrcDecision({ requestId: src.requestId, decision: "APPROVE" }, cht);
        assertDeep("HTTP_STATUS", "Mở xem trước SRC-18", "200 OK", prev.ok ? "200 OK" : prev.code, prev.ok);
        if (prev.ok) {
          const midTxFail = srcAdapter.commitSrcDecision(
            {
              requestId: src.requestId,
              decision: "APPROVE",
              expectedVersion: prev.data.expectedVersion,
              expectedRegistrationId: prev.data.expectedRegistrationId,
              expectedShiftInstanceId: prev.data.expectedShiftInstanceId,
              previewToken: prev.data.previewToken,
            },
            cht,
            { simulateMidTransactionFailure: true }
          );
          assertDeep("REASON_CODE", "Lỗi giữa giao dịch kích hoạt rollback nguyên tử", "409 ATOMIC_PERSISTENCE_ROLLBACK", midTxFail.ok ? "200 OK" : `${midTxFail.httpStatus} ${midTxFail.code}`, !midTxFail.ok && midTxFail.httpStatus === 409 && midTxFail.code === "ATOMIC_PERSISTENCE_ROLLBACK");
          assertDeep("MUTATION_GUARD", "Trạng thái & slot nguyên vẹn sau rollback", `PENDING|PENDING|${slotsBefore}`, `${src.status}|${reg.status}|${sh.skillQuotas[src.requestedSkillTagId].availableSlots}`, src.status === "PENDING" && reg.status === "PENDING" && sh.skillQuotas[src.requestedSkillTagId].availableSlots === slotsBefore);

          const okNotifyFail = srcAdapter.commitSrcDecision(
            {
              requestId: src.requestId,
              decision: "APPROVE",
              expectedVersion: prev.data.expectedVersion,
              expectedRegistrationId: prev.data.expectedRegistrationId,
              expectedShiftInstanceId: prev.data.expectedShiftInstanceId,
              previewToken: prev.data.previewToken,
            },
            cht,
            { simulatePostCommitNotificationFailure: true }
          );
          assertDeep("STATE_TRANSITION", "Lỗi thông báo sau commit KHÔNG làm rollback quyết định đã lưu", "APPROVED|FAILED_LOGGED", okNotifyFail.ok ? `${okNotifyFail.data.request.status}|${okNotifyFail.data.request.postCommitNotificationStatus}` : "ERR", okNotifyFail.ok && okNotifyFail.data.request.status === "APPROVED" && okNotifyFail.data.request.postCommitNotificationStatus === "FAILED_LOGGED");

          const lateConvert = srcAdapter.systemApproveRegistrationIntoAssignmentAndAutoCloseSrc(src.registrationId);
          assertDeep("REASON_CODE", "Chặn chuyển đăng ký thành Assignment sau khi SRC đã APPROVED", "409 REGISTRATION_ALREADY_CANCELLED_BY_SRC", lateConvert.ok ? "200 OK" : `${lateConvert.httpStatus} ${lateConvert.code}`, !lateConvert.ok && lateConvert.httpStatus === 409 && lateConvert.code === "REGISTRATION_ALREADY_CANCELLED_BY_SRC");
        }
        return finish("EXECUTABLE_FULL_PATH_PASS", "SRC-18 kiểm chứng trọn vẹn AC-SRC-11, AC-SRC-14 (rollback nguyên tử) và AC-SRC-17 (cô lập thông báo).", src.requestId);
      }
    }

    // ------------------------------------------------------------------------
    // 4. LEAVE REQUEST (LV-01..LV-28)
    // ------------------------------------------------------------------------
    if (scenarioId.startsWith("LV-")) {
      const lv = isoStore.state.leaveRequests.find((x) => x.scenarioCode === scenarioId)!;
      isoStore.ensureBaselineCaptured(lv.requestId);
      const bal = isoStore.state.leaveBalances.find((b) => b.employeeId === lv.employeeId)!;
      const availBefore = bal.availableThousandths;
      const usedBefore = bal.approvedUsedThousandths;
      const ledgerLenBefore = isoStore.state.leaveLedger.length;
      const asg = lv.assignmentId
        ? isoStore.state.assignments.find((a) => a.assignmentId === lv.assignmentId) ?? null
        : null;
      const asgStatusBefore = asg?.status ?? "NONE";

      if (
        [
          "LV-01",
          "LV-02",
          "LV-04",
          "LV-05",
          "LV-09",
          "LV-10",
          "LV-11",
          "LV-12",
          "LV-13",
          "LV-22",
          "LV-24",
          "LV-25",
          "LV-27",
        ].includes(scenarioId)
      ) {
        if (scenarioId === "LV-25") {
          assertDeep("STATE_TRANSITION", "Số dư khả dụng ban đầu = 0.0 ngày", "0", String(availBefore), availBefore === 0);
        }
        const historicalV1SnapBefore =
          scenarioId === "LV-27"
            ? JSON.stringify(
                isoStore.state.leaveRequests.find((x) => x.requestId === "LV-SUP-10A")
                  ?.calculationSnapshot
              )
            : "";

        const prev = lvAdapter.previewLeaveDecision({ requestId: lv.requestId, decision: "APPROVE" }, cht);
        assertDeep("HTTP_STATUS", `Xem trước duyệt ${scenarioId}`, "200 OK", prev.ok ? "200 OK" : `${prev.httpStatus} ${prev.code}`, prev.ok);
        if (prev.ok) {
          if (scenarioId === "LV-11" || scenarioId === "LV-25") {
            assertDeep("STATE_TRANSITION", "Ca thứ 2 đạt trần ngày có AdditionalAnnualDebit = 0", "0", String(prev.data.additionalAnnualDebitThousandths), prev.data.additionalAnnualDebitThousandths === 0);
          }
          const com = lvAdapter.commitLeaveDecision(
            {
              requestId: lv.requestId,
              decision: "APPROVE",
              expectedVersion: prev.data.expectedVersion,
              expectedBucketSignature: prev.data.expectedBucketSignature,
              previewToken: prev.data.previewToken,
            },
            cht
          );
          assertDeep("STATE_TRANSITION", "Đơn nghỉ phép -> APPROVED", "APPROVED", com.ok ? com.data.request.status : com.code, com.ok && com.data.request.status === "APPROVED");
          if (com.ok) {
            if (lv.assignmentId) {
              assertDeep(
                "STATE_TRANSITION",
                "Gỡ phân công ca sang REMOVED_BY_LEAVE (Roster Cleanup)",
                "REMOVED_BY_LEAVE",
                com.data.assignment?.status ?? "NULL",
                com.data.assignment?.status === "REMOVED_BY_LEAVE"
              );
            }
            if (lv.leaveType === "ANNUAL_LEAVE") {
              const expectedUsed = usedBefore + prev.data.additionalAnnualDebitThousandths;
              assertDeep(
                "STATE_TRANSITION",
                "Cập nhật quỹ phép năm đã sử dụng & ghi sổ cái",
                `${expectedUsed}|ledger+1`,
                `${bal.approvedUsedThousandths}|ledger+${isoStore.state.leaveLedger.length - ledgerLenBefore}`,
                bal.approvedUsedThousandths === expectedUsed &&
                  isoStore.state.leaveLedger.length === ledgerLenBefore + 1
              );
            } else {
              assertDeep(
                "MUTATION_GUARD",
                "Nghỉ không lương (UNPAID) không trừ quỹ phép năm & không ghi bút toán trừ phép năm",
                `${usedBefore}|${ledgerLenBefore}`,
                `${bal.approvedUsedThousandths}|${isoStore.state.leaveLedger.length}`,
                bal.approvedUsedThousandths === usedBefore &&
                  isoStore.state.leaveLedger.length === ledgerLenBefore
              );
            }
          }
          if (scenarioId === "LV-22") {
            const hit = isoStore.state.shiftSwaps.find((s) => s.requestId === "SW-LINK-LV22-HIT")!;
            const safe = isoStore.state.shiftSwaps.find((s) => s.requestId === "SW-LINK-LV22-SAFE")!;
            assertDeep("MUTATION_GUARD", "Đóng đổi ca đúng ca nghỉ & giữ nguyên đổi ca ca chiều", "INVALIDATED_BY_LEAVE|WAITING_MANAGER", `${hit.status}|${safe.status}`, hit.status === "INVALIDATED_BY_LEAVE" && safe.status === "WAITING_MANAGER");
          }
          if (scenarioId === "LV-27" && com.ok) {
            const afterV1Snap = JSON.stringify(
              isoStore.state.leaveRequests.find((x) => x.requestId === "LV-SUP-10A")
                ?.calculationSnapshot
            );
            assertDeep("STATE_TRANSITION", "Đơn mới lưu snapshot theo chính sách LP-R2-2026-V2", "LP-R2-2026-V2", com.data.request.calculationSnapshot?.policyVersionId ?? "NULL", com.data.request.calculationSnapshot?.policyVersionId === "LP-R2-2026-V2");
            assertDeep("MUTATION_GUARD", "Snapshot lịch sử V1 bất biến 100%", historicalV1SnapBefore, afterV1Snap, historicalV1SnapBefore === afterV1Snap);
          }
        }
        return finish("EXECUTABLE_FULL_PATH_PASS", `Hoàn tất kiểm chứng duyệt nghỉ phép ${scenarioId} (${assertions} chốt kiểm tra đạt).`, lv.requestId);
      }

      if (scenarioId === "LV-26") {
        // Order 1: A -> B -> C
        for (const id of ["LV-REQ-026A", "LV-REQ-026B", "LV-REQ-026C"]) {
          const p = lvAdapter.previewLeaveDecision({ requestId: id, decision: "APPROVE" }, cht);
          assertDeep("HTTP_STATUS", `Xem trước ${id} (thứ tự thuận)`, "200 OK", p.ok ? "200 OK" : p.code, p.ok);
          if (p.ok) {
            const c = lvAdapter.commitLeaveDecision(
              {
                requestId: id,
                decision: "APPROVE",
                expectedVersion: p.data.expectedVersion,
                expectedBucketSignature: p.data.expectedBucketSignature,
                previewToken: p.data.previewToken,
              },
              cht
            );
            assertDeep("STATE_TRANSITION", `Duyệt ${id} thành công`, "APPROVED", c.ok ? c.data.request.status : c.code, c.ok && c.data.request.status === "APPROVED");
          }
        }
        const usedForward = bal.approvedUsedThousandths;
        assertDeep("STATE_TRANSITION", "Tổng phép tăng thêm của 3 ca 0.5 ngày bị chặn trần ở đúng 1.0 ngày (1000)", String(usedBefore + 1000), String(usedForward), usedForward === usedBefore + 1000);

        // Order 2: C -> B -> A on second isolated store
        const revStore = new MultiDomainOperationalStore();
        const revAdapter = new LocalDemoLeaveApprovalAdapter(revStore);
        for (const id of ["LV-REQ-026C", "LV-REQ-026B", "LV-REQ-026A"]) {
          const p = revAdapter.previewLeaveDecision({ requestId: id, decision: "APPROVE" }, cht);
          if (p.ok) {
            revAdapter.commitLeaveDecision(
              {
                requestId: id,
                decision: "APPROVE",
                expectedVersion: p.data.expectedVersion,
                expectedBucketSignature: p.data.expectedBucketSignature,
                previewToken: p.data.previewToken,
              },
              cht
            );
          }
        }
        const usedReverse = revStore.state.leaveBalances.find((b) => b.employeeId === lv.employeeId)!.approvedUsedThousandths;
        assertDeep("MUTATION_GUARD", "Bất biến theo thứ tự duyệt (A→B→C === C→B→A)", String(usedForward), String(usedReverse), usedForward === usedReverse);
        return finish("EXECUTABLE_FULL_PATH_PASS", "LV-26 đạt: 3 ca 0.5 ngày hội tụ đúng trần 1.0 ngày và bất biến theo thứ tự duyệt.", lv.requestId);
      }

      if (scenarioId === "LV-03" || scenarioId === "LV-06") {
        const prev = lvAdapter.previewLeaveDecision({ requestId: lv.requestId, decision: "REJECT" }, cht);
        assertDeep("HTTP_STATUS", "Xem trước từ chối đơn nghỉ", "200 OK", prev.ok ? "200 OK" : prev.code, prev.ok);
        if (prev.ok) {
          const com = lvAdapter.commitLeaveDecision(
            {
              requestId: lv.requestId,
              decision: "REJECT",
              expectedVersion: prev.data.expectedVersion,
              expectedBucketSignature: prev.data.expectedBucketSignature,
              previewToken: prev.data.previewToken,
              managerNote: "Từ chối giữ định biên ca",
            },
            cht
          );
          assertDeep("STATE_TRANSITION", "Đơn -> REJECTED", "REJECTED", com.ok ? com.data.request.status : com.code, com.ok && com.data.request.status === "REJECTED");
          assertDeep("MUTATION_GUARD", "Phân công ca giữ nguyên ACTIVE & số ngày đã dùng không tăng", `ACTIVE|${usedBefore}`, `${asg?.status}|${bal.approvedUsedThousandths}`, asg?.status === "ACTIVE" && bal.approvedUsedThousandths === usedBefore);
        }
        return finish("EXPECTED_GUARD_PASS", `Từ chối ${scenarioId} giải phóng giữ chỗ và bảo toàn phân công ACTIVE.`, lv.requestId);
      }

      if (["LV-16", "LV-17", "LV-23"].includes(scenarioId)) {
        const det = lvAdapter.getLeaveRequestDetail(lv.requestId, cht);
        assertDeep("STATE_TRANSITION", "Bản ghi lịch sử / liên kết ở chế độ chỉ đọc", "canManagerAct = false", det.ok ? `canManagerAct = ${det.data.canManagerAct}` : det.code, det.ok && !det.data.canManagerAct);
        const prev = lvAdapter.previewLeaveDecision({ requestId: lv.requestId, decision: "APPROVE" }, cht);
        assertDeep("HTTP_STATUS", "Chặn gọi quyết định trên bản ghi chỉ đọc", "409/422", prev.ok ? "200 OK" : `${prev.httpStatus} ${prev.code}`, !prev.ok && (prev.httpStatus === 409 || prev.httpStatus === 422));
        assertDeep("MUTATION_GUARD", "Số dư và sổ cái không biến đổi", `${usedBefore}|${ledgerLenBefore}`, `${bal.approvedUsedThousandths}|${isoStore.state.leaveLedger.length}`, bal.approvedUsedThousandths === usedBefore && isoStore.state.leaveLedger.length === ledgerLenBefore);
        return finish("EXPECTED_GUARD_PASS", `Bản ghi chỉ đọc ${scenarioId} bảo toàn snapshot lịch sử / liên kết.`, lv.requestId);
      }

      if (scenarioId === "LV-20") {
        const outRes = lvAdapter.getLeaveRequestDetail(lv.requestId, cht);
        assertDeep("SCOPE_ISOLATION", "CHT ngoài phạm vi Hà Đông bị chặn 403", "403 OUT_OF_DATA_SCOPE", outRes.ok ? "200 OK" : `${outRes.httpStatus} ${outRes.code}`, !outRes.ok && outRes.httpStatus === 403 && outRes.code === "OUT_OF_DATA_SCOPE");
        const tkRes = lvAdapter.previewLeaveDecision({ requestId: lv.requestId, decision: "APPROVE" }, tkOnly);
        assertDeep("SCOPE_ISOLATION", "QL chuyên chấm công bị chặn 403", "403 FORBIDDEN_LEAVE_APPROVE", tkRes.ok ? "200 OK" : `${tkRes.httpStatus} ${tkRes.code}`, !tkRes.ok && tkRes.httpStatus === 403);
        const supRes = lvAdapter.previewLeaveDecision({ requestId: lv.requestId, decision: "APPROVE" }, sup);
        assertDeep("HTTP_STATUS", "Supervisor Cụm trong phạm vi xem trước hợp lệ", "200 OK", supRes.ok ? "200 OK" : supRes.code, supRes.ok);
        return finish("EXPECTED_GUARD_PASS", "LV-20 kiểm chứng chặt chẽ phạm vi chi nhánh và quyền LEAVE_REQUEST_APPROVE.", lv.requestId);
      }

      if (scenarioId === "LV-21") {
        const prev = lvAdapter.previewLeaveDecision({ requestId: lv.requestId, decision: "APPROVE" }, cht);
        assertDeep("HTTP_STATUS", "Xem trước v1", "200 OK", prev.ok ? "200 OK" : prev.code, prev.ok);
        isoStore.qcBumpEntityVersionForStaleConflict(lv.requestId);
        if (prev.ok) {
          const com = lvAdapter.commitLeaveDecision(
            {
              requestId: lv.requestId,
              decision: "APPROVE",
              expectedVersion: prev.data.expectedVersion,
              expectedBucketSignature: prev.data.expectedBucketSignature,
              previewToken: prev.data.previewToken,
            },
            cht
          );
          assertDeep("REASON_CODE", "Chặn xung đột phiên bản đồng thời", "409 STALE_VERSION_CONFLICT", com.ok ? "200 OK" : `${com.httpStatus} ${com.code}`, !com.ok && com.httpStatus === 409);
          assertDeep("MUTATION_GUARD", "Không trừ phép trùng & không ghi sổ cái", `${usedBefore}|${ledgerLenBefore}`, `${bal.approvedUsedThousandths}|${isoStore.state.leaveLedger.length}`, bal.approvedUsedThousandths === usedBefore && isoStore.state.leaveLedger.length === ledgerLenBefore);
        }
        return finish("EXPECTED_GUARD_PASS", "LV-21 chặn 409 xung đột phiên bản với 0 biến đổi quỹ phép.", lv.requestId);
      }

      if (scenarioId === "LV-28") {
        const prev = lvAdapter.previewLeaveDecision({ requestId: lv.requestId, decision: "APPROVE" }, cht);
        assertDeep("REASON_CODE", "Chặn LV-28 gốc (600/480 = 1.25 > 1.0) với mã CONVERTED_DAYS_OUT_OF_RANGE", "422 CONVERTED_DAYS_OUT_OF_RANGE", prev.ok ? "200 OK" : `${prev.httpStatus} ${prev.code}`, !prev.ok && prev.httpStatus === 422 && prev.code === "CONVERTED_DAYS_OUT_OF_RANGE");
        assertDeep("USER_MESSAGE_VI", "Thông báo tiếng Việt nêu rõ vượt biên [0.0 .. 1.0 ngày/ca]", "Chứa [0.0 .. 1.0 ngày/ca]", prev.ok ? "" : prev.message, !prev.ok && prev.message.includes("0.0 .. 1.0"));
        assertDeep("MUTATION_GUARD", "Không biến đổi quỹ phép, sổ cái và phân công ca trên LV-28 gốc", `${usedBefore}|${availBefore}|${ledgerLenBefore}|${asgStatusBefore}`, `${bal.approvedUsedThousandths}|${bal.availableThousandths}|${isoStore.state.leaveLedger.length}|${asg?.status ?? "NONE"}`, bal.approvedUsedThousandths === usedBefore && bal.availableThousandths === availBefore && isoStore.state.leaveLedger.length === ledgerLenBefore && (asg?.status ?? "NONE") === asgStatusBefore);

        const subSuite = runLv28SubordinateVariantsVerification(cht);
        for (const v of subSuite.variants) {
          assertDeep(
            v.expectedDisposition === "BLOCK" ? "MUTATION_GUARD" : "STATE_TRANSITION",
            `${v.variantId}: ${v.labelVi}`,
            v.expectedDisposition === "BLOCK"
              ? `CHẶN 422 ${v.expectedErrorCode} + 7/7 bất biến`
              : "200 APPROVED + REMOVED_BY_LEAVE",
            v.detailVi,
            v.passed
          );
        }
        return finish(
          "EXPECTED_GUARD_PASS",
          "LV-28 đạt toàn bộ 6 biến thể con LV-28-A..LV-28-F (chốt chặn tỷ lệ thô trước làm tròn, sau làm tròn, thiếu cấu hình và bảo toàn 7/7 bất biến).",
          lv.requestId
        );
      }

      // QC-03: Deep guard assertions for LV-07, LV-08, LV-14, LV-15, LV-18, LV-19
      const expectedLeaveGuardCode: Record<string, string> = {
        "LV-07": "ANNUAL_LEAVE_BALANCE",
        "LV-08": "MISSING_SHIFT_CONVERSION_CONFIG",
        "LV-14": "NO_DUPLICATE_EMPLOYEE_SHIFT",
        "LV-15": "NO_OVERLAPPING_SHIFT_LEAVE",
        "LV-18": "PAYROLL_PERIOD_LOCKED",
        "LV-19": "SELF_APPROVAL_FORBIDDEN",
      };
      const expectedLeaveKeywordVi: Record<string, string> = {
        "LV-07": "phép",
        "LV-08": "480",
        "LV-14": "trên cùng ca",
        "LV-15": "giao thoa",
        "LV-18": "khóa",
        "LV-19": "chính mình",
      };
      const expectedCode = expectedLeaveGuardCode[scenarioId];
      const expectedKw = expectedLeaveKeywordVi[scenarioId] ?? "";
      const prev = lvAdapter.previewLeaveDecision({ requestId: lv.requestId, decision: "APPROVE" }, cht);
      assertDeep("REASON_CODE", `Chặn duyệt đúng mã quy tắc (${expectedCode})`, `422 ${expectedCode}`, prev.ok ? "200 OK" : `${prev.httpStatus} ${prev.code}`, !prev.ok && prev.httpStatus === 422 && prev.code === expectedCode);
      assertDeep("USER_MESSAGE_VI", `Thông báo tiếng Việt khớp đúng nguyên nhân (${expectedKw})`, `Chứa "${expectedKw}"`, prev.ok ? "" : prev.message, !prev.ok && prev.message.toLowerCase().includes(expectedKw.toLowerCase()));
      assertDeep("MUTATION_GUARD", "Không biến đổi quỹ phép, sổ cái và phân công ca", `${usedBefore}|${availBefore}|${ledgerLenBefore}|${asgStatusBefore}`, `${bal.approvedUsedThousandths}|${bal.availableThousandths}|${isoStore.state.leaveLedger.length}|${asg?.status ?? "NONE"}`, bal.approvedUsedThousandths === usedBefore && bal.availableThousandths === availBefore && isoStore.state.leaveLedger.length === ledgerLenBefore && (asg?.status ?? "NONE") === asgStatusBefore);
      return finish("EXPECTED_GUARD_PASS", `${scenarioId} chặn đúng 422 ${expectedCode} với 0 biến đổi dữ liệu.`, lv.requestId);
    }

    // ------------------------------------------------------------------------
    // 5. LEAVE CANCELLATION (LVC-01..LVC-14)
    // ------------------------------------------------------------------------
    if (scenarioId.startsWith("LVC-")) {
      if (scenarioId === "LVC-14") {
        const pendLv = isoStore.state.leaveRequests.find((x) => x.requestId === "LV-REQ-LVC14-PEND")!;
        isoStore.ensureBaselineCaptured(pendLv.requestId);
        const ledgerBefore = isoStore.state.leaveLedger.filter((e) => e.transactionType === "LEAVE_CANCEL_REVERSE").length;

        const invalidCancelReq = lvAdapter.submitLeaveCancelForApprovedLeave({
          targetLeaveRequestId: pendLv.requestId,
          cancelReason: "Thử tạo LeaveCancelRequest cho đơn còn PENDING",
        });
        assertDeep("REASON_CODE", "Chặn tạo LeaveCancelRequest cho đơn chưa APPROVED", "422 TARGET_LEAVE_NOT_APPROVED", invalidCancelReq.ok ? "200 OK" : `${invalidCancelReq.httpStatus} ${invalidCancelReq.code}`, !invalidCancelReq.ok && invalidCancelReq.httpStatus === 422 && invalidCancelReq.code === "TARGET_LEAVE_NOT_APPROVED");

        const dupCancelReq = lvAdapter.submitLeaveCancelForApprovedLeave({
          targetLeaveRequestId: "LV-TGT-LVC01",
          cancelReason: "Thử gửi trùng đơn hủy đang chờ duyệt",
        });
        assertDeep("REASON_CODE", "Chặn gửi trùng LeaveCancelRequest đang PENDING", "409 DUPLICATE_PENDING_LEAVE_CANCEL", dupCancelReq.ok ? "200 OK" : `${dupCancelReq.httpStatus} ${dupCancelReq.code}`, !dupCancelReq.ok && dupCancelReq.httpStatus === 409 && dupCancelReq.code === "DUPLICATE_PENDING_LEAVE_CANCEL");

        const directCancel = lvAdapter.employeeCancelPendingLeaveDirectly(pendLv.requestId);
        assertDeep("STATE_TRANSITION", "Hủy trực tiếp đơn PENDING -> CANCELLED & giải phóng giữ chỗ RELEASED", "CANCELLED|RELEASED", directCancel.ok ? `${directCancel.data.status}|${directCancel.data.reservationStatus}` : "ERR", directCancel.ok && directCancel.data.status === "CANCELLED" && directCancel.data.reservationStatus === "RELEASED");

        const ledgerAfter = isoStore.state.leaveLedger.filter((e) => e.transactionType === "LEAVE_CANCEL_REVERSE").length;
        assertDeep("MUTATION_GUARD", "Không sinh bút toán LEAVE_CANCEL_REVERSE khi hủy đơn PENDING", String(ledgerBefore), String(ledgerAfter), ledgerBefore === ledgerAfter);
        return finish("EXPECTED_GUARD_PASS", "LVC-14 kiểm chứng đầy đủ FR-LV-11 & BR-R2-25 (hủy trực tiếp đơn PENDING, chặn tạo LeaveCancelRequest sai trạng thái/trùng lặp).", pendLv.requestId);
      }

      const lvc = isoStore.state.leaveCancelRequests.find((x) => x.scenarioCode === scenarioId)!;
      isoStore.ensureBaselineCaptured(lvc.cancelRequestId);
      const tgt = isoStore.state.leaveRequests.find((l) => l.requestId === lvc.targetLeaveRequestId)!;
      const bal = isoStore.state.leaveBalances.find((b) => b.employeeId === lvc.employeeId)!;
      const usedBefore = bal.approvedUsedThousandths;
      const ledgerLenBefore = isoStore.state.leaveLedger.length;

      if (["LVC-01", "LVC-02", "LVC-03", "LVC-05", "LVC-10", "LVC-12", "LVC-13"].includes(scenarioId)) {
        if (scenarioId === "LVC-10") {
          const chtBlocked = lvAdapter.previewLeaveCancelDecision({ cancelRequestId: lvc.cancelRequestId, decision: "APPROVE" }, cht);
          assertDeep("SCOPE_ISOLATION", "CHT bị chặn 403 trên ngày nghỉ đã qua", "403 PAST_LEAVE_CANCEL_REQUIRES_HR_ADMIN", chtBlocked.ok ? "200 OK" : `${chtBlocked.httpStatus} ${chtBlocked.code}`, !chtBlocked.ok && chtBlocked.httpStatus === 403 && chtBlocked.code === "PAST_LEAVE_CANCEL_REQUIRES_HR_ADMIN");
        }
        const actor = scenarioId === "LVC-10" ? hr : cht;
        // FIX-06 (LVC-13): Capture TRUE pre-commit AnnualDailyBucket snapshot BEFORE commitLeaveCancelDecision!
        const bucketBeforeCommit = lvAdapter.computeAnnualDailyBucket(
          lvc.employeeId,
          lvc.businessWorkDate,
          lvc.businessWorkDateIso
        );
        const siblingPendBefore =
          scenarioId === "LVC-13"
            ? isoStore.state.leaveRequests.find((l) => l.requestId === "LV-SUP-LVC13B")
                ?.reservedDaysThousandths ?? -1
            : 0;

        const prev = lvAdapter.previewLeaveCancelDecision({ cancelRequestId: lvc.cancelRequestId, decision: "APPROVE" }, actor);
        assertDeep("HTTP_STATUS", `Xem trước duyệt hủy phép ${scenarioId}`, "200 OK", prev.ok ? "200 OK" : `${prev.httpStatus} ${prev.code}`, prev.ok);
        if (prev.ok) {
          if (scenarioId === "LVC-03" || scenarioId === "LVC-05") {
            assertDeep("STATE_TRANSITION", "Số ngày phép năm hoàn trả = 0.0 ngày", "0", String(prev.data.actualReversalThousandths), prev.data.actualReversalThousandths === 0);
          }
          if (scenarioId === "LVC-13") {
            assertDeep(
              "STATE_TRANSITION",
              "Trạng thái AnnualDailyBucket TRƯỚC khi commit hủy Ca 1 (Approved=1.0d, PendingReservation=0.0d, SiblingReserved=0.0d)",
              "1000|0|0",
              `${bucketBeforeCommit.approvedDebitThousandths}|${bucketBeforeCommit.pendingReservationThousandths}|${siblingPendBefore}`,
              bucketBeforeCommit.approvedDebitThousandths === 1000 &&
                bucketBeforeCommit.pendingReservationThousandths === 0 &&
                siblingPendBefore === 0
            );
          }
          const com = lvAdapter.commitLeaveCancelDecision(
            {
              cancelRequestId: lvc.cancelRequestId,
              decision: "APPROVE",
              expectedVersion: prev.data.expectedVersion,
              expectedTargetLeaveVersion: prev.data.expectedTargetLeaveVersion,
              expectedBucketSignature: prev.data.expectedBucketSignature,
              previewToken: prev.data.previewToken,
            },
            actor
          );
          assertDeep("STATE_TRANSITION", "Đơn hủy -> APPROVED & Đơn nghỉ gốc -> CANCELLED", "APPROVED|CANCELLED", com.ok ? `${com.data.cancelRequest.status}|${com.data.targetLeave.status}` : "ERR", com.ok && com.data.cancelRequest.status === "APPROVED" && com.data.targetLeave.status === "CANCELLED");
          if (com.ok) {
            const tgtAsg = tgt.assignmentId
              ? isoStore.state.assignments.find((a) => a.assignmentId === tgt.assignmentId)
              : null;
            assertDeep(
              "MUTATION_GUARD",
              "Không tự động khôi phục phân công ca cũ của nhân viên nghỉ phép (FR-LV-11)",
              "NOT_AUTO_RESTORED",
              !tgtAsg || tgtAsg.status === "REMOVED_BY_LEAVE" ? "NOT_AUTO_RESTORED" : tgtAsg.status,
              !tgtAsg || tgtAsg.status === "REMOVED_BY_LEAVE"
            );
            const expectedUsedAfterCancel = usedBefore - prev.data.actualReversalThousandths;
            assertDeep(
              "STATE_TRANSITION",
              "Đối soát hoàn trả quỹ phép năm sau duyệt hủy",
              String(expectedUsedAfterCancel),
              String(bal.approvedUsedThousandths),
              bal.approvedUsedThousandths === expectedUsedAfterCancel
            );
          }
          if (scenarioId === "LVC-12" && com.ok) {
            assertDeep("MUTATION_GUARD", "Giữ nguyên người thay thế Đinh Tuấn Kiệt (EMP-REPL-01)", "EMP-REPL-01", com.data.currentShiftHolderEmployee?.employeeId ?? "NONE", com.data.currentShiftHolderEmployee?.employeeId === "EMP-REPL-01");
          }
          if (scenarioId === "LVC-13" && com.ok) {
            const bucketAfterCommit = lvAdapter.computeAnnualDailyBucket(
              lvc.employeeId,
              lvc.businessWorkDate,
              lvc.businessWorkDateIso
            );
            const siblingPendAfter = isoStore.state.leaveRequests.find((l) => l.requestId === "LV-SUP-LVC13B")!;
            assertDeep(
              "STATE_TRANSITION",
              "Đối chiếu Trước -> Sau commit hủy Ca 1: ApprovedDebit 1.0 -> 0.0, PendingReservation 0.0 -> 1.0, Ca 2 giữ chỗ 0.0 -> 1.0 (AC-R2-14)",
              "before=1000/0/0 -> after=0/1000/1000",
              `before=${bucketBeforeCommit.approvedDebitThousandths}/${bucketBeforeCommit.pendingReservationThousandths}/${siblingPendBefore} -> after=${bucketAfterCommit.approvedDebitThousandths}/${bucketAfterCommit.pendingReservationThousandths}/${siblingPendAfter.reservedDaysThousandths}`,
              bucketBeforeCommit.approvedDebitThousandths === 1000 &&
                bucketBeforeCommit.pendingReservationThousandths === 0 &&
                bucketAfterCommit.approvedDebitThousandths === 0 &&
                bucketAfterCommit.pendingReservationThousandths === 1000 &&
                bucketAfterCommit.dailyOccupiedThousandths === 1000 &&
                siblingPendAfter.reservedDaysThousandths === 1000
            );
            const baseResult = finish(
              "EXECUTABLE_FULL_PATH_PASS",
              `Hoàn tất kiểm chứng duyệt hủy nghỉ phép ${scenarioId} (AnnualDailyBucket 1000/0 -> 0/1000).`,
              lvc.cancelRequestId
            );
            return {
              ...baseResult,
              diffRows: [
                ...baseResult.diffRows,
                {
                  entityCategoryVi: "Quỹ phép ngày công (AnnualDailyBucket)",
                  fieldLabelVi: `${lvc.businessWorkDate} · Đã trừ / Giữ chỗ`,
                  beforeValueVi: `${bucketBeforeCommit.approvedDebitThousandths} / ${bucketBeforeCommit.pendingReservationThousandths}`,
                  afterValueVi: `${bucketAfterCommit.approvedDebitThousandths} / ${bucketAfterCommit.pendingReservationThousandths}`,
                  changed: true,
                },
              ],
            };
          }
        }
        return finish("EXECUTABLE_FULL_PATH_PASS", `Hoàn tất kiểm chứng duyệt hủy nghỉ phép ${scenarioId}.`, lvc.cancelRequestId);
      }

      if (scenarioId === "LVC-04") {
        const prev = lvAdapter.previewLeaveCancelDecision({ cancelRequestId: lvc.cancelRequestId, decision: "REJECT" }, cht);
        assertDeep("HTTP_STATUS", "Xem trước từ chối hủy phép", "200 OK", prev.ok ? "200 OK" : prev.code, prev.ok);
        if (prev.ok) {
          const com = lvAdapter.commitLeaveCancelDecision(
            {
              cancelRequestId: lvc.cancelRequestId,
              decision: "REJECT",
              expectedVersion: prev.data.expectedVersion,
              expectedTargetLeaveVersion: prev.data.expectedTargetLeaveVersion,
              expectedBucketSignature: prev.data.expectedBucketSignature,
              previewToken: prev.data.previewToken,
              managerNote: "Giữ lịch nhân sự thay thế",
            },
            cht
          );
          assertDeep("STATE_TRANSITION", "LVC -> REJECTED & Đơn gốc vẫn APPROVED", "REJECTED|APPROVED", com.ok ? `${com.data.cancelRequest.status}|${com.data.targetLeave.status}` : "ERR", com.ok && com.data.cancelRequest.status === "REJECTED" && com.data.targetLeave.status === "APPROVED");
          assertDeep("MUTATION_GUARD", "Số dư đã dùng không đổi", String(usedBefore), String(bal.approvedUsedThousandths), bal.approvedUsedThousandths === usedBefore);
        }
        return finish("EXPECTED_GUARD_PASS", "LVC-04 từ chối đơn hủy giữ nguyên đơn nghỉ gốc APPROVED.", lvc.cancelRequestId);
      }

      if (scenarioId === "LVC-06" || scenarioId === "LVC-07") {
        const det = lvAdapter.getLeaveCancelDetail(lvc.cancelRequestId, cht);
        assertDeep("STATE_TRANSITION", "Bản ghi lịch sử chỉ đọc", "canManagerAct = false", det.ok ? `canManagerAct = ${det.data.canManagerAct}` : det.code, det.ok && !det.data.canManagerAct);
        const prev = lvAdapter.previewLeaveCancelDecision({ cancelRequestId: lvc.cancelRequestId, decision: "APPROVE" }, cht);
        assertDeep("REASON_CODE", "Chặn thao tác lặp lại 409", "409 LEAVE_CANCEL_NOT_PENDING", prev.ok ? "200 OK" : `${prev.httpStatus} ${prev.code}`, !prev.ok && prev.httpStatus === 409 && prev.code === "LEAVE_CANCEL_NOT_PENDING");
        return finish("EXPECTED_GUARD_PASS", `Bản ghi chỉ đọc ${scenarioId} chặn 409 LEAVE_CANCEL_NOT_PENDING.`, lvc.cancelRequestId);
      }

      if (scenarioId === "LVC-08" || scenarioId === "LVC-09") {
        const expStatus = scenarioId === "LVC-08" ? 422 : 403;
        const expCode = scenarioId === "LVC-08" ? "PAYROLL_PERIOD_LOCKED" : "PAST_LEAVE_CANCEL_REQUIRES_HR_ADMIN";
        const prev = lvAdapter.previewLeaveCancelDecision({ cancelRequestId: lvc.cancelRequestId, decision: "APPROVE" }, cht);
        assertDeep("REASON_CODE", `Chặn đúng thẩm quyền / kỳ công (${expCode})`, `${expStatus} ${expCode}`, prev.ok ? "200 OK" : `${prev.httpStatus} ${prev.code}`, !prev.ok && prev.httpStatus === expStatus && prev.code === expCode);
        assertDeep("MUTATION_GUARD", "Đơn gốc vẫn APPROVED, quỹ phép & sổ cái không đổi", `APPROVED|${usedBefore}|${ledgerLenBefore}`, `${tgt.status}|${bal.approvedUsedThousandths}|${isoStore.state.leaveLedger.length}`, tgt.status === "APPROVED" && bal.approvedUsedThousandths === usedBefore && isoStore.state.leaveLedger.length === ledgerLenBefore);
        return finish("EXPECTED_GUARD_PASS", `${scenarioId} chặn đúng ${expStatus} ${expCode} với 0 biến đổi.`, lvc.cancelRequestId);
      }

      if (scenarioId === "LVC-11") {
        const prev = lvAdapter.previewLeaveCancelDecision({ cancelRequestId: lvc.cancelRequestId, decision: "APPROVE" }, cht);
        assertDeep("HTTP_STATUS", "Xem trước v1", "200 OK", prev.ok ? "200 OK" : prev.code, prev.ok);
        isoStore.qcBumpEntityVersionForStaleConflict(lvc.cancelRequestId);
        if (prev.ok) {
          const com = lvAdapter.commitLeaveCancelDecision(
            {
              cancelRequestId: lvc.cancelRequestId,
              decision: "APPROVE",
              expectedVersion: prev.data.expectedVersion,
              expectedTargetLeaveVersion: prev.data.expectedTargetLeaveVersion,
              expectedBucketSignature: prev.data.expectedBucketSignature,
              previewToken: prev.data.previewToken,
            },
            cht
          );
          assertDeep("REASON_CODE", "Chặn hoàn phép trùng khi phiên bản cũ", "409 STALE_VERSION_CONFLICT", com.ok ? "200 OK" : `${com.httpStatus} ${com.code}`, !com.ok && com.httpStatus === 409);
          assertDeep("MUTATION_GUARD", "Không phát sinh bút toán hoàn phép", String(ledgerLenBefore), String(isoStore.state.leaveLedger.length), isoStore.state.leaveLedger.length === ledgerLenBefore);
        }
        return finish("EXPECTED_GUARD_PASS", "LVC-11 chặn 409 STALE_VERSION_CONFLICT với 0 bút toán hoàn phép thừa.", lvc.cancelRequestId);
      }
    }

    // ------------------------------------------------------------------------
    // 6. CROSS-DOMAIN (XDOM-01..XDOM-09)
    // ------------------------------------------------------------------------
    if (scenarioId === "XDOM-01") {
      isoStore.ensureBaselineCaptured("LV-XDOM-01");
      const prev = lvAdapter.previewLeaveDecision({ requestId: "LV-XDOM-01", decision: "APPROVE" }, cht);
      assertDeep("HTTP_STATUS", "Xem trước LV-XDOM-01", "200 OK", prev.ok ? "200 OK" : prev.code, prev.ok);
      if (prev.ok) {
        lvAdapter.commitLeaveDecision({ requestId: "LV-XDOM-01", decision: "APPROVE", expectedVersion: prev.data.expectedVersion, expectedBucketSignature: prev.data.expectedBucketSignature, previewToken: prev.data.previewToken }, cht);
      }
      const swAfter = isoStore.state.shiftSwaps.find((s) => s.requestId === "SW-XDOM-01")!;
      assertDeep("STATE_TRANSITION", "Đổi ca cùng ca chuyển sang INVALIDATED_BY_LEAVE", "INVALIDATED_BY_LEAVE", swAfter.status, swAfter.status === "INVALIDATED_BY_LEAVE");
      const swTry = swAdapter.previewShiftSwapDecision({ requestId: "SW-XDOM-01", decision: "APPROVE" }, cht);
      assertDeep("REASON_CODE", "Chặn duyệt đổi ca đã bị đóng bởi nghỉ phép", "409 SWAP_NOT_ACTIONABLE", swTry.ok ? "200 OK" : `${swTry.httpStatus} ${swTry.code}`, !swTry.ok && swTry.httpStatus === 409);
      return finish("EXECUTABLE_FULL_PATH_PASS", "XDOM-01 đạt: Duyệt nghỉ phép gỡ ca và tự động đóng đổi ca treo cùng ca.", "LV-XDOM-01");
    }

    if (scenarioId === "XDOM-02") {
      isoStore.ensureBaselineCaptured("SW-XDOM-02");
      const swPrev = swAdapter.previewShiftSwapDecision({ requestId: "SW-XDOM-02", decision: "APPROVE" }, cht);
      assertDeep("HTTP_STATUS", "Xem trước SW-XDOM-02", "200 OK", swPrev.ok ? "200 OK" : swPrev.code, swPrev.ok);
      if (swPrev.ok) {
        swAdapter.commitShiftSwapDecision({ requestId: "SW-XDOM-02", decision: "APPROVE", expectedVersion: swPrev.data.expectedVersion, expectedSourceAssignmentId: swPrev.data.expectedSourceAssignmentId, expectedRecipientEmployeeId: swPrev.data.expectedRecipientEmployeeId, previewToken: swPrev.data.previewToken }, cht);
      }
      const lvTry = lvAdapter.previewLeaveDecision({ requestId: "LV-XDOM-02", decision: "APPROVE" }, cht);
      assertDeep("REASON_CODE", "Chặn duyệt nghỉ phép của A sau khi ca đã chuyển sang B", "422 ASSIGNMENT_OWNERSHIP", lvTry.ok ? "200 OK" : `${lvTry.httpStatus} ${lvTry.code}`, !lvTry.ok && lvTry.httpStatus === 422 && lvTry.code === "ASSIGNMENT_OWNERSHIP");
      return finish("EXPECTED_GUARD_PASS", "XDOM-02 đạt: Duyệt đổi ca A → B chặn an toàn đơn nghỉ phép của A trên ca đó.", "SW-XDOM-02");
    }

    if (scenarioId === "XDOM-03") {
      isoStore.ensureBaselineCaptured("LV-XDOM-03");
      const prev = lvAdapter.previewLeaveDecision({ requestId: "LV-XDOM-03", decision: "APPROVE" }, cht);
      assertDeep("HTTP_STATUS", "Xem trước duyệt nghỉ Ca 1 (LV-XDOM-03)", "200 OK", prev.ok ? "200 OK" : prev.code, prev.ok);
      if (prev.ok) {
        const com = lvAdapter.commitLeaveDecision({ requestId: "LV-XDOM-03", decision: "APPROVE", expectedVersion: prev.data.expectedVersion, expectedBucketSignature: prev.data.expectedBucketSignature, previewToken: prev.data.previewToken }, cht);
        assertDeep("STATE_TRANSITION", "Duyệt nghỉ Ca 1 thành công (APPROVED)", "APPROVED", com.ok ? com.data.request.status : com.code, com.ok && com.data.request.status === "APPROVED");
      }
      const swSafe = swAdapter.previewShiftSwapDecision({ requestId: "SW-XDOM-03-SAFE", decision: "APPROVE" }, cht);
      assertDeep("MUTATION_GUARD", "Đổi ca ở Ca 2 cùng ngày vẫn WAITING_MANAGER và xem trước duyệt hợp lệ", "200 OK", swSafe.ok ? "200 OK" : swSafe.code, swSafe.ok);
      return finish("EXECUTABLE_FULL_PATH_PASS", "XDOM-03 đạt: Duyệt nghỉ Ca 1 không làm hỏng Đổi ca hợp lệ ở Ca 2 cùng ngày.", "LV-XDOM-03");
    }

    if (scenarioId === "XDOM-04") {
      isoStore.ensureBaselineCaptured("LV-XDOM-04");
      const prevLv = lvAdapter.previewLeaveDecision({ requestId: "LV-XDOM-04", decision: "APPROVE" }, cht);
      if (prevLv.ok) {
        lvAdapter.commitLeaveDecision({ requestId: "LV-XDOM-04", decision: "APPROVE", expectedVersion: prevLv.data.expectedVersion, expectedBucketSignature: prevLv.data.expectedBucketSignature, previewToken: prevLv.data.previewToken }, cht);
      }
      isoStore.qcAssignReplacementOnShift("SH-XDOM-04", "EMP-REPL-01", "CASHIER");
      const subCancel = lvAdapter.submitLeaveCancelForApprovedLeave({ targetLeaveRequestId: "LV-XDOM-04", cancelRequestId: "LVC-XDOM-04", cancelRequestCode: "LVC-2026-XD04", cancelReason: "Xin hủy nghỉ phép sau khi đã xếp người thay thế" });
      assertDeep("HTTP_STATUS", "Tạo đơn hủy LVC-XDOM-04", "200 OK", subCancel.ok ? "200 OK" : subCancel.code, subCancel.ok);
      const prevLvc = lvAdapter.previewLeaveCancelDecision({ cancelRequestId: "LVC-XDOM-04", decision: "APPROVE" }, cht);
      if (prevLvc.ok) {
        const comLvc = lvAdapter.commitLeaveCancelDecision({ cancelRequestId: "LVC-XDOM-04", decision: "APPROVE", expectedVersion: prevLvc.data.expectedVersion, expectedTargetLeaveVersion: prevLvc.data.expectedTargetLeaveVersion, expectedBucketSignature: prevLvc.data.expectedBucketSignature, previewToken: prevLvc.data.previewToken }, cht);
        assertDeep("MUTATION_GUARD", "Giữ nguyên người thay thế EMP-REPL-01", "EMP-REPL-01", comLvc.ok ? comLvc.data.currentShiftHolderEmployee?.employeeId ?? "NONE" : "ERR", comLvc.ok && comLvc.data.currentShiftHolderEmployee?.employeeId === "EMP-REPL-01");
      }
      const oldSw = isoStore.state.shiftSwaps.find((s) => s.requestId === "SW-XDOM-04-OLD")!;
      assertDeep("MUTATION_GUARD", "Không mở lại yêu cầu đổi ca cũ", "INVALIDATED_BY_LEAVE", oldSw.status, oldSw.status === "INVALIDATED_BY_LEAVE");
      return finish("EXECUTABLE_FULL_PATH_PASS", "XDOM-04 đạt: Hoàn phép thành công, giữ nguyên người thay thế và giữ đóng đổi ca cũ.", "LV-XDOM-04");
    }

    if (scenarioId === "XDOM-05") {
      isoStore.ensureBaselineCaptured("SRC-XDOM-05");
      const closed = srcAdapter.systemPublishShiftAndAutoCloseSrc("SH-XDOM-05");
      assertDeep("STATE_TRANSITION", "Phát hành ca tự động đóng 1 yêu cầu SRC", "1", String(closed), closed === 1);
      const tryApprove = srcAdapter.previewSrcDecision({ requestId: "SRC-XDOM-05", decision: "APPROVE" }, cht);
      assertDeep("REASON_CODE", "Chặn duyệt SRC sau khi ca PUBLISHED", "409 SRC_ALREADY_TERMINAL", tryApprove.ok ? "200 OK" : `${tryApprove.httpStatus} ${tryApprove.code}`, !tryApprove.ok && tryApprove.httpStatus === 409 && tryApprove.code === "SRC_ALREADY_TERMINAL");
      return finish("EXPECTED_GUARD_PASS", "XDOM-05 đạt: Phát hành ca tự động đóng SRC treo sang AUTO_REJECTED.", "SRC-XDOM-05");
    }

    if (scenarioId === "XDOM-06") {
      isoStore.ensureBaselineCaptured("SRC-XDOM-06-OFF");
      for (const reqId of ["SRC-XDOM-06-OFF", "SRC-XDOM-06-PROB"]) {
        const p = srcAdapter.previewSrcDecision({ requestId: reqId, decision: "APPROVE" }, cht);
        if (p.ok) {
          srcAdapter.commitSrcDecision({ requestId: reqId, decision: "APPROVE", expectedVersion: p.data.expectedVersion, expectedRegistrationId: p.data.expectedRegistrationId, expectedShiftInstanceId: p.data.expectedShiftInstanceId, previewToken: p.data.previewToken }, cht);
        }
      }
      const sh = isoStore.state.shifts.find((s) => s.shiftInstanceId === "SH-XDOM-06")!;
      assertDeep("STATE_TRANSITION", "Chính thức hoàn +1 slot Thu ngân (1->2), Thử việc hoàn +0", "2", String(sh.skillQuotas.CASHIER.availableSlots), sh.skillQuotas.CASHIER.availableSlots === 2);
      assertDeep("MUTATION_GUARD", "Cô lập bucket Pha chế giữ nguyên 0 slot trống", "0", String(sh.skillQuotas.BARISTA.availableSlots), sh.skillQuotas.BARISTA.availableSlots === 0);
      return finish("EXECUTABLE_FULL_PATH_PASS", "XDOM-06 đạt: Chính thức +1 slot, Thử việc +0 slot, cô lập đúng bucket kỹ năng.", "SRC-XDOM-06-OFF");
    }

    if (scenarioId === "XDOM-07") {
      isoStore.ensureBaselineCaptured("LV-XDOM-07");
      const prev = lvAdapter.previewLeaveDecision({ requestId: "LV-XDOM-07", decision: "APPROVE" }, cht);
      assertDeep("STATE_TRANSITION", "Trừ thêm đúng 0.5 ngày do đã có 0.5 ngày từ Missing Both", "500", prev.ok ? String(prev.data.additionalAnnualDebitThousandths) : "ERR", prev.ok && prev.data.additionalAnnualDebitThousandths === 500);
      if (prev.ok) {
        const com = lvAdapter.commitLeaveDecision({ requestId: "LV-XDOM-07", decision: "APPROVE", expectedVersion: prev.data.expectedVersion, expectedBucketSignature: prev.data.expectedBucketSignature, previewToken: prev.data.previewToken }, cht);
        assertDeep("STATE_TRANSITION", "Chốt duyệt LV-XDOM-07 với +0.5 ngày", "500", com.ok ? String(com.data.request.committedAdditionalDebitThousandths) : "ERR", com.ok && com.data.request.committedAdditionalDebitThousandths === 500);
      }
      return finish("EXECUTABLE_FULL_PATH_PASS", "XDOM-07 đạt: Trần AnnualDailyBucket giới hạn tổng trừ ngày 07/12 ở đúng 1.0 ngày.", "LV-XDOM-07", "Cầu nối runtime backend thực giữa Attendance & Leave được ghi nhận CONTRACT_PENDING (OPEN-BA-05).");
    }

    if (scenarioId === "XDOM-08") {
      // QC-05: Direct functional permission + Effective Data Scope checks across ALL 4 domains (SW, SRC, LV, LVC)
      isoStore.ensureBaselineCaptured("SW-REQ-001");
      const swPerm = swAdapter.previewShiftSwapDecision({ requestId: "SW-REQ-001", decision: "APPROVE" }, tkOnly);
      const srcPerm = srcAdapter.previewSrcDecision({ requestId: "SRC-REQ-001", decision: "APPROVE" }, tkOnly);
      const lvPerm = lvAdapter.previewLeaveDecision({ requestId: "LV-REQ-001", decision: "APPROVE" }, tkOnly);
      const lvcDetPerm = lvAdapter.getLeaveCancelDetail("LVC-REQ-001", tkOnly);
      const lvcPrevPerm = lvAdapter.previewLeaveCancelDecision({ cancelRequestId: "LVC-REQ-001", decision: "APPROVE" }, tkOnly);
      const lvcComPerm = lvAdapter.commitLeaveCancelDecision({ cancelRequestId: "LVC-REQ-001", decision: "APPROVE", expectedVersion: 1, expectedTargetLeaveVersion: 1, expectedBucketSignature: "SIG", previewToken: "TOK" }, tkOnly);

      assertDeep("SCOPE_ISOLATION", "QL chuyên chấm công bị chặn 403 trên Đổi ca", "403", swPerm.ok ? "200" : String(swPerm.httpStatus), !swPerm.ok && swPerm.httpStatus === 403);
      assertDeep("SCOPE_ISOLATION", "QL chuyên chấm công bị chặn 403 trên Hủy đăng ký ca", "403", srcPerm.ok ? "200" : String(srcPerm.httpStatus), !srcPerm.ok && srcPerm.httpStatus === 403);
      assertDeep("SCOPE_ISOLATION", "QL chuyên chấm công bị chặn 403 trên Đơn nghỉ phép", "403", lvPerm.ok ? "200" : String(lvPerm.httpStatus), !lvPerm.ok && lvPerm.httpStatus === 403);
      assertDeep("SCOPE_ISOLATION", "QL chuyên chấm công bị chặn 403 trên Đơn hủy nghỉ phép (Detail/Preview/Commit)", "403|403|403", `${lvcDetPerm.ok ? 200 : lvcDetPerm.httpStatus}|${lvcPrevPerm.ok ? 200 : lvcPrevPerm.httpStatus}|${lvcComPerm.ok ? 200 : lvcComPerm.httpStatus}`, !lvcDetPerm.ok && lvcDetPerm.httpStatus === 403 && !lvcPrevPerm.ok && lvcPrevPerm.httpStatus === 403 && !lvcComPerm.ok && lvcComPerm.httpStatus === 403);

      const swScope = swAdapter.getShiftSwapDetail("SW-REQ-001", outScope);
      const srcScope = srcAdapter.getSrcDetail("SRC-REQ-001", outScope);
      const lvScope = lvAdapter.getLeaveRequestDetail("LV-REQ-001", outScope);
      const lvcScope = lvAdapter.getLeaveCancelDetail("LVC-REQ-001", outScope);
      const lvcPrevScope = lvAdapter.previewLeaveCancelDecision({ cancelRequestId: "LVC-REQ-001", decision: "APPROVE" }, outScope);
      assertDeep("SCOPE_ISOLATION", "CHT Quận 1 bị chặn 403 OUT_OF_DATA_SCOPE trên đủ cả 4 miền (SW, SRC, LV, LVC)", "403×5 OUT_OF_DATA_SCOPE", `${!swScope.ok && swScope.code}|${!srcScope.ok && srcScope.code}|${!lvScope.ok && lvScope.code}|${!lvcScope.ok && lvcScope.code}|${!lvcPrevScope.ok && lvcPrevScope.code}`, !swScope.ok && swScope.httpStatus === 403 && !srcScope.ok && srcScope.httpStatus === 403 && !lvScope.ok && lvScope.httpStatus === 403 && !lvcScope.ok && lvcScope.httpStatus === 403 && lvcScope.code === "OUT_OF_DATA_SCOPE" && !lvcPrevScope.ok && lvcPrevScope.httpStatus === 403);

      const lvcEntity = isoStore.state.leaveCancelRequests.find((c) => c.cancelRequestId === "LVC-REQ-001")!;
      assertDeep("MUTATION_GUARD", "Không biến đổi trạng thái trên cả 4 miền sau các truy cập bị chặn", "PENDING", lvcEntity.status, lvcEntity.status === "PENDING");
      return finish("EXPECTED_GUARD_PASS", "XDOM-08 đạt: Cô lập phân quyền HH-728 & Phạm vi chi nhánh trên đủ cả 4 miền (Đổi ca, Hủy ĐK ca, Nghỉ phép, Hủy nghỉ phép).", "SW-REQ-001");
    }

    if (scenarioId === "XDOM-09") {
      isoStore.ensureBaselineCaptured("SRC-XDOM-09");
      const prev = srcAdapter.previewSrcDecision({ requestId: "SRC-XDOM-09", decision: "APPROVE" }, cht);
      assertDeep("HTTP_STATUS", "Quản lý mở xem trước SRC-XDOM-09", "200 OK", prev.ok ? "200 OK" : prev.code, prev.ok);
      const rosterWin = srcAdapter.systemApproveRegistrationIntoAssignmentAndAutoCloseSrc("REG-XDOM-09");
      const createdAsg = rosterWin.ok
        ? isoStore.state.assignments.find((a) => a.assignmentId === rosterWin.data.assignmentId)
        : undefined;
      assertDeep("STATE_TRANSITION", "Luồng xếp lịch duyệt REG-XDOM-09 -> tạo Assignment ACTIVE & đóng SRC sang AUTO_REJECTED", "ACTIVE|1", rosterWin.ok && createdAsg ? `${createdAsg.status}|${rosterWin.data.closedSrcIds.length}` : "ERR", Boolean(rosterWin.ok && createdAsg && createdAsg.status === "ACTIVE" && rosterWin.data.closedSrcIds.length === 1));
      if (prev.ok) {
        const lateCom = srcAdapter.commitSrcDecision({ requestId: "SRC-XDOM-09", decision: "APPROVE", expectedVersion: prev.data.expectedVersion, expectedRegistrationId: prev.data.expectedRegistrationId, expectedShiftInstanceId: prev.data.expectedShiftInstanceId, previewToken: prev.data.previewToken }, cht);
        assertDeep("REASON_CODE", "Chặn commit SRC muộn sau khi đã tạo ShiftAssignment", "409 STALE_VERSION_CONFLICT", lateCom.ok ? "200 OK" : `${lateCom.httpStatus} ${lateCom.code}`, !lateCom.ok && lateCom.httpStatus === 409 && lateCom.code === "STALE_VERSION_CONFLICT");
      }
      assertDeep("MUTATION_GUARD", "Bảo toàn ShiftAssignment mới ở trạng thái ACTIVE", "ACTIVE", createdAsg?.status ?? "MISSING", createdAsg?.status === "ACTIVE");
      return finish("EXPECTED_GUARD_PASS", "XDOM-09 đạt: Duyệt đăng ký thành Phân công tự động đóng SRC và bảo vệ Assignment mới.", "SRC-XDOM-09");
    }

    throw new Error(`Chưa định nghĩa bộ kiểm chứng cho mã kịch bản ${scenarioId}`);
  } catch (err) {
    return {
      scenarioId,
      passed: false,
      resultClassification: "FAIL",
      executionClass: "ADAPTER_INTEGRATION",
      evidenceClass: "ADAPTER_INTEGRATION",
      executedAtDisplay: nowVi,
      executedBuildId: APP_BUILD_ID,
      storeRevisionAtRun,
      summaryVi: err instanceof Error ? err.message : "Lỗi kiểm chứng kịch bản",
      contractPendingNoticeVi: null,
      assertionsChecked: assertions,
      deepAssertions,
      diffRows: [],
    };
  }
}
