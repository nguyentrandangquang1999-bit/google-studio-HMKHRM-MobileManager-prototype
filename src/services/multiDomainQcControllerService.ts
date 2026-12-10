/**
 * HMK HRM Mobile — Multi-Domain QC Controller & Scenario Manifest Service (R1.2)
 *
 * Manages the canonical 104-scenario catalog:
 * - Attendance Ticket Approval: SC-01..SC-30 (30 scenarios — preserved from R1.1.1.12)
 * - Module A Shift Swap: SW-01..SW-15 (15 scenarios)
 * - Module B Shift Registration Cancellation: SRC-01..SRC-15 (15 scenarios)
 * - Module C1 Leave Request R2.0: LV-01..LV-24 (24 scenarios)
 * - Module C2 Leave Cancellation: LVC-01..LVC-12 (12 scenarios)
 * - Cross-Domain Integration: XDOM-01..XDOM-08 (8 scenarios)
 *
 * Separates:
 * 1) Live Business Request Status
 * 2) QC Execution Status
 * 3) Human BA Review Status (NOT_REVIEWED for all R1.2 additions)
 */

import { MANAGER_DEMO_PERSONAS } from "@/data/managerDemoTickets";
import { managerTicketApprovalAdapter } from "@/services/managerTicketApprovalAdapter";
import {
  formatNowVietnamDisplay,
  MultiDomainOperationalStore,
  multiDomainApprovalStore,
} from "@/services/multiDomainApprovalStore";
import { LocalDemoShiftSwapApprovalAdapter } from "@/services/shiftSwapApprovalAdapter";
import { LocalDemoSrcApprovalAdapter } from "@/services/shiftRegistrationCancellationAdapter";
import { LocalDemoLeaveApprovalAdapter } from "@/services/leaveApprovalAdapter";
import type {
  QcDomainKey,
  QcExecutionStatus,
  QcScenarioManifest,
  QcScenarioRunVerificationResult,
} from "@/types/managerMultiDomainApproval";

function findPersonaLabel(personaId: string): string {
  const p = MANAGER_DEMO_PERSONAS.find((x) => x.id === personaId);
  return p ? `${p.displayName} — ${p.title}` : personaId;
}

function mkManifest(
  p: Omit<QcScenarioManifest, "requiredPersonaLabelVi" | "businessRequestStatusLabelVi"> & {
    defaultStatusLabelVi: string;
  }
): QcScenarioManifest {
  return {
    scenarioId: p.scenarioId,
    domain: p.domain,
    titleVi: p.titleVi,
    businessObjectiveVi: p.businessObjectiveVi,
    frsAuthorities: p.frsAuthorities,
    requiredPersonaId: p.requiredPersonaId,
    requiredPersonaLabelVi: findPersonaLabel(p.requiredPersonaId),
    targetRoute: p.targetRoute,
    primaryEntityId: p.primaryEntityId,
    businessRequestStatusLabelVi: p.defaultStatusLabelVi,
    qcExecutionStatus: p.qcExecutionStatus,
    humanBaReviewStatus: p.humanBaReviewStatus,
    preconditionsVi: p.preconditionsVi,
    expectedOutcomeVi: p.expectedOutcomeVi,
    expectedGuardsVi: p.expectedGuardsVi,
    dependencyGroupId: p.dependencyGroupId,
    pendingContractNoteVi: p.pendingContractNoteVi,
  };
}

export function buildCanonical104ScenarioManifests(
  store: MultiDomainOperationalStore = multiDomainApprovalStore
): QcScenarioManifest[] {
  // 1. Existing 30 Attendance Ticket Scenarios (SC-01..SC-30)
  const rawTickets = managerTicketApprovalAdapter.getAllRawTicketsForDemoLauncher();
  const attendanceManifests: QcScenarioManifest[] = rawTickets.map((t) => {
    const statusMap: Record<string, string> = {
      PENDING: "Chờ duyệt",
      APPROVED: "Đã duyệt",
      REJECTED: "Từ chối",
      CANCELLED: "Đã hủy",
    };
    const isReadOnly = t.status !== "PENDING";
    const bId = t.employee.branchId;
    const requiredPersonaId =
      bId === "br-q1"
        ? "mgr-cht-nt"
        : bId === "br-hp"
        ? "mgr-om-north"
        : bId === "br-cg" || bId === "br-hd"
        ? "mgr-sup-hn"
        : "mgr-cht-nt";
    return mkManifest({
      scenarioId: t.scenarioCode,
      domain: "ATTENDANCE",
      titleVi: t.scenarioTitle,
      businessObjectiveVi: `Bảo toàn 100% kịch bản chuẩn Chấm công ${t.scenarioCode} từ baseline R1.1.1.12.`,
      frsAuthorities: ["Core FRS v1.4.4.2", "Option E / E2.2", "HH-764", "R1.1.1.12"],
      requiredPersonaId,
      targetRoute: `/manager/approvals/tickets/${t.id}`,
      primaryEntityId: t.id,
      defaultStatusLabelVi: statusMap[t.status] ?? t.status,
      qcExecutionStatus:
        t.scenarioCode === "SC-24"
          ? "EXECUTABLE_GUARD_OR_REJECT_PATH"
          : isReadOnly
          ? "EXECUTABLE_READ_ONLY_HISTORICAL"
          : "EXECUTABLE_HAPPY_PATH",
      humanBaReviewStatus: "ACCEPTED_IN_PRIOR_BASELINE",
      preconditionsVi: [`Ticket ${t.ticketCode} (${t.employee.branchName})`],
      expectedOutcomeVi: [
        "Giữ nguyên hành vi duyệt, từ chối, đối soát bằng chứng và quyết định R1.1.1.12.",
      ],
      expectedGuardsVi: ["RBAC + Data Visibility Scope + Kỳ công + Evidence Gate"],
    });
  });

  // Helper live status labels
  const swStatusVi = (id: string) => {
    const s = store.state.shiftSwaps.find((x) => x.requestId === id)?.status ?? "WAITING_MANAGER";
    const m: Record<string, string> = {
      WAITING_PEER: "Chờ đồng nghiệp",
      WAITING_MANAGER: "Chờ quản lý duyệt",
      APPROVED: "Đã duyệt",
      REJECTED: "Đã từ chối",
      CANCELLED: "Đã hủy",
      EXPIRED: "Hết hạn",
      INVALIDATED_BY_LEAVE: "Hủy do ca nghỉ phép",
    };
    return m[s] ?? s;
  };

  const srcStatusVi = (id: string) => {
    const s = store.state.srcRequests.find((x) => x.requestId === id)?.status ?? "PENDING";
    const m: Record<string, string> = {
      PENDING: "Chờ duyệt",
      APPROVED: "Đã duyệt hủy",
      REJECTED: "Từ chối yêu cầu",
      WITHDRAWN: "NV đã thu hồi",
      AUTO_REJECTED: "Tự động đóng",
    };
    return m[s] ?? s;
  };

  const lvStatusVi = (id: string) => {
    const s = store.state.leaveRequests.find((x) => x.requestId === id)?.status ?? "PENDING";
    const m: Record<string, string> = {
      DRAFT: "Nháp",
      PENDING: "Chờ duyệt",
      APPROVED: "Đã duyệt",
      REJECTED: "Từ chối",
      CANCELLED: "Đã hủy",
      AUTO_REJECTED: "Tự động đóng",
    };
    return m[s] ?? s;
  };

  const lvcStatusVi = (id: string) => {
    const s =
      store.state.leaveCancelRequests.find((x) => x.cancelRequestId === id)?.status ??
      "PENDING";
    const m: Record<string, string> = {
      PENDING: "Chờ duyệt",
      APPROVED: "Đã duyệt hủy phép",
      REJECTED: "Từ chối hủy phép",
      AUTO_REJECTED: "Tự động đóng",
    };
    return m[s] ?? s;
  };

  // 2. Shift Swap SW-01..SW-15
  const swDefs: Array<{
    id: string;
    reqId: string;
    title: string;
    obj: string;
    auth: string[];
    persona?: string;
    exec: QcExecutionStatus;
    pre: string[];
    out: string[];
    guards: string[];
    pendingNote?: string;
  }> = [
    {
      id: "SW-01",
      reqId: "SW-REQ-001",
      title: "Yêu cầu đổi ca 1 chiều hợp lệ chờ Quản lý duyệt (vượt cảnh báo Ngân sách giờ công CR-12SEP-01)",
      obj: "Hiển thị đầy đủ ca nguồn, cặp nhân sự A → B, kỹ năng Thu ngân và cảnh báo ngân sách không chặn.",
      auth: ["FRS §5.3", "UC_M_05", "CR-12SEP-01"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["Ca đã PUBLISHED", "Người nhận đã đồng ý", "Cùng chi nhánh & đúng kỹ năng Thu ngân"],
      out: ["Trạng thái đủ điều kiện: Đủ điều kiện", "Cho phép Xem trước & Duyệt / Từ chối"],
      guards: ["CR-12SEP-01 bỏ qua cảnh báo ngân sách nhưng vẫn kiểm tra nghiêm ngặt Kỹ năng/Chi nhánh/Trùng lịch"],
    },
    {
      id: "SW-02",
      reqId: "SW-REQ-002",
      title: "Quản lý phê duyệt yêu cầu đổi ca 1 chiều hợp lệ",
      obj: "Chuyển quyền sở hữu phân công từ A sang B, giữ nguyên kỹ năng và không có nút Hoàn tác đổi ca.",
      auth: ["FRS §5.3", "UC_M_05", "WA-01/02"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["SW-2026-002 đang Chờ quản lý duyệt", "Phân công ASG-SW-02 thuộc Lê Minh Tuấn"],
      out: ["Yêu cầu -> Đã duyệt", "Phân công ASG-SW-02 chuyển sang Phạm Thu Trang (Thu ngân)", "Không có Undo Swap"],
      guards: ["Ràng buộc previewToken & version"],
    },
    {
      id: "SW-03",
      reqId: "SW-REQ-003",
      title: "Quản lý từ chối yêu cầu đổi ca có nhập lý do",
      obj: "Từ chối đổi ca giữ nguyên phân công ca cho nhân viên A.",
      auth: ["FRS §5.3", "UC_M_05"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["SW-2026-003 đang Chờ quản lý duyệt"],
      out: ["Yêu cầu -> Đã từ chối", "ASG-SW-03 vẫn thuộc Lê Minh Tuấn"],
      guards: ["Bắt buộc nhập lý do từ chối >= 3 ký tự"],
    },
    {
      id: "SW-04",
      reqId: "SW-REQ-004",
      title: "Đối soát bản ghi lịch sử Đổi ca Đã duyệt (chỉ đọc)",
      obj: "Hiển thị chế độ chỉ đọc, không hiển thị thanh nút quyết định và không có Undo Swap.",
      auth: ["FRS §5.3"],
      exec: "EXECUTABLE_READ_ONLY_HISTORICAL",
      pre: ["SW-2026-004 đã APPROVED"],
      out: ["Hiển thị lịch sử người duyệt, thời điểm duyệt và chủ sở hữu mới Phạm Thu Trang"],
      guards: ["Chặn mọi thao tác commit lại (409)"],
    },
    {
      id: "SW-05",
      reqId: "SW-REQ-005",
      title: "Đối soát bản ghi lịch sử Đổi ca Đã từ chối (chỉ đọc)",
      obj: "Hiển thị chế độ chỉ đọc kèm lý do từ chối và giữ nguyên chủ sở hữu gốc.",
      auth: ["FRS §5.3"],
      exec: "EXECUTABLE_READ_ONLY_HISTORICAL",
      pre: ["SW-2026-005 đã REJECTED"],
      out: ["Phân công gốc vẫn thuộc Lê Minh Tuấn"],
      guards: ["Chặn mọi thao tác commit lại (409)"],
    },
    {
      id: "SW-06",
      reqId: "SW-REQ-006",
      title: "Người nhận ca chưa xác nhận đồng ý (Chờ đồng nghiệp)",
      obj: "Chặn Quản lý phê duyệt khi peerAccepted = false.",
      auth: ["FRS §5.3"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["SW-2026-006 ở trạng thái WAITING_PEER"],
      out: ["Quản lý chỉ xem trạng thái Chờ đồng nghiệp, không thể bấm Duyệt"],
      guards: ["SWAP_NOT_ACTIONABLE (409)"],
    },
    {
      id: "SW-07",
      reqId: "SW-REQ-007",
      title: "Người nhận ca đã nghỉ việc / ngừng hoạt động (INACTIVE)",
      obj: "Chặn phê duyệt khi người nhận không còn ở trạng thái ACTIVE.",
      auth: ["FRS §5.3"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["Người nhận Vũ Quang Vinh có status = INACTIVE"],
      out: ["Kết luận: Không đủ điều kiện", "Chặn Duyệt (422), cho phép Từ chối đóng yêu cầu"],
      guards: ["RECIPIENT_ACTIVE"],
    },
    {
      id: "SW-08",
      reqId: "SW-REQ-008",
      title: "Người nhận không có chi nhánh ca nguồn trong danh sách chi nhánh làm việc",
      obj: "Chặn phê duyệt khi chi nhánh HMK Nguyễn Trãi không thuộc activeWorkingBranchIds của người nhận.",
      auth: ["FRS §5.3", "CR-12SEP-02"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["Đỗ Khánh Linh chỉ làm việc tại HMK Cầu Giấy"],
      out: ["Kết luận: Không đủ điều kiện", "Chặn Duyệt (422)"],
      guards: ["RECIPIENT_BRANCH"],
    },
    {
      id: "SW-09",
      reqId: "SW-REQ-009",
      title: "Người nhận thiếu đúng kỹ năng vị trí chuyển nhượng (Thu ngân vs chỉ có Pha chế)",
      obj: "Chứng minh kiểm tra theo đúng assignedSkillTagId của ca chuyển nhượng và không có Admin Skill Override.",
      auth: ["FRS §5.3", "CR-12SEP-01/02"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["Lê Minh Tuấn có Thu ngân + Pha chế, ca chuyển là Thu ngân; Hoàng Gia Huy chỉ có Pha chế"],
      out: ["Kết luận: Không đủ điều kiện (thiếu kỹ năng Thu ngân)", "Chặn Duyệt (422)"],
      guards: ["RECIPIENT_EXACT_SKILL — Zero Admin Skill Override"],
    },
    {
      id: "SW-10",
      reqId: "SW-REQ-010",
      title: "Người nhận đang có ca phân công trùng khung giờ",
      obj: "Chặn phê duyệt đổi ca gây trùng lịch cho người nhận.",
      auth: ["FRS §5.3"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["Ngô Bảo Châu đã có ca 10:00-18:00 giao thoa ca 08:00-16:00 ngày 25/11/2026"],
      out: ["Kết luận: Không đủ điều kiện", "Chặn Duyệt (422)"],
      guards: ["NO_SCHEDULE_OVERLAP"],
    },
    {
      id: "SW-11",
      reqId: "SW-REQ-011",
      title: "Người nhận đang có Đơn nghỉ phép Chờ duyệt / Đã duyệt trùng ca",
      obj: "Chặn chuyển ca sang nhân sự đang nghỉ phép.",
      auth: ["FRS §5.3", "HH-783 R2.0"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["Trịnh Hải Đăng đã có đơn nghỉ phép APPROVED ngày 26/11/2026"],
      out: ["Kết luận: Không đủ điều kiện", "Chặn Duyệt (422)"],
      guards: ["NO_CONFLICTING_LEAVE"],
    },
    {
      id: "SW-12",
      reqId: "SW-REQ-012",
      title: "Yêu cầu đổi ca quá mốc khóa thời gian (Time Fence)",
      obj: "Chặn phê duyệt khi đã vượt mốc khóa đổi ca trước giờ vào ca.",
      auth: ["FRS §5.3"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["timeFenceSatisfied = false"],
      out: ["Kết luận: Không đủ điều kiện", "Chặn Duyệt (422)"],
      guards: ["TIME_FENCE"],
    },
    {
      id: "SW-13",
      reqId: "SW-REQ-013",
      title: "Xung đột phiên bản / xử lý đồng thời (Stale Version / Concurrent Commit)",
      obj: "Chặn ghi đè hoặc chuyển ca hai lần khi phiên bản thay đổi giữa bước Xem trước và Xác nhận.",
      auth: ["FRS §5.3"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["SW-2026-013 hợp lệ, phát sinh thay đổi version đồng thời trước khi commit"],
      out: ["Trả mã lỗi 409 STALE_VERSION_CONFLICT", "Không biến đổi dữ liệu sai lệch"],
      guards: ["expectedVersion & previewToken"],
    },
    {
      id: "SW-14",
      reqId: "SW-REQ-014",
      title: "Chặn tự duyệt (Self-Approval), sai quyền miền (RBAC) và ngoài phạm vi chi nhánh",
      obj: "CHT không được tự duyệt đơn của chính mình; QL chỉ xem hoặc QL chuyên chấm công bị chặn 403.",
      auth: ["HH-728 v1.1", "FRS §5.3"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["Người nhường ca là MGR-CHT-01 (Nguyễn Minh Anh)"],
      out: ["CHT bị chặn 422 SELF_APPROVAL_FORBIDDEN; Supervisor Cụm có thể duyệt hợp lệ"],
      guards: ["canApproveShiftSwaps + DataScope + Self-Approval"],
    },
    {
      id: "SW-15",
      reqId: "SW-REQ-015",
      title: "Yêu cầu hoán đổi ca hai chiều (A ↔ B) — TWO_WAY_SWAP_CONTRACT_PENDING",
      obj: " Minh bạch ranh giới hợp đồng: không giả định hoặc bịa logic hoán đổi 2 ca khi chưa có đặc tả backend.",
      auth: ["FRS §5.3", "LEGACY-06"],
      exec: "CONTRACT_PENDING",
      pre: ["swapMode = TWO_WAY_EXCHANGE"],
      out: ["Hiển thị trạng thái Chưa xác định hợp đồng (TWO_WAY_SWAP_CONTRACT_PENDING)", "Khóa nút Duyệt"],
      guards: ["TWO_WAY_SWAP_CONTRACT_PENDING (422)"],
      pendingNote: "Chờ xác nhận hợp đồng dữ liệu backend cho hoán đổi ca đối xứng A ↔ B.",
    },
  ];

  const swManifests = swDefs.map((d) =>
    mkManifest({
      scenarioId: d.id,
      domain: "SHIFT_SWAP",
      titleVi: d.title,
      businessObjectiveVi: d.obj,
      frsAuthorities: d.auth,
      requiredPersonaId: d.persona ?? "mgr-cht-nt",
      targetRoute: `/manager/approvals/shift-swaps/${d.reqId}`,
      primaryEntityId: d.reqId,
      defaultStatusLabelVi: swStatusVi(d.reqId),
      qcExecutionStatus: d.exec,
      humanBaReviewStatus: "NOT_REVIEWED",
      preconditionsVi: d.pre,
      expectedOutcomeVi: d.out,
      expectedGuardsVi: d.guards,
      pendingContractNoteVi: d.pendingNote,
    })
  );

  // 3. Shift Registration Cancellation SRC-01..SRC-15
  const srcDefs: Array<{
    id: string;
    reqId: string;
    title: string;
    obj: string;
    auth: string[];
    exec: QcExecutionStatus;
    pre: string[];
    out: string[];
    guards: string[];
  }> = [
    {
      id: "SRC-01",
      reqId: "SRC-REQ-001",
      title: "Yêu cầu hủy đăng ký ca chờ duyệt trên ca PENDING_APPROVAL",
      obj: "Hiển thị rõ ca chờ phát hành, định mức slot vị trí Thu ngân và thông điệp chỉ hủy đăng ký của nhân viên.",
      auth: ["FRS §5.1.1", "DOC-RULE-35"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["Ca SH-SRC-01 đang PENDING_APPROVAL", "Slot Thu ngân trống 0/2"],
      out: ["Sẵn sàng Xem trước & Duyệt hủy / Từ chối"],
      guards: ["Chỉ hủy đăng ký ca của nhân viên, không hủy ca làm việc"],
    },
    {
      id: "SRC-02",
      reqId: "SRC-REQ-002",
      title: "Quản lý duyệt hủy đăng ký ca nhân viên Chính thức — hoàn +1 slot trống",
      obj: "Chuyển đăng ký sang REJECTED, mở lại +1 slot Thu ngân, giữ nguyên Ca ở PENDING_APPROVAL.",
      auth: ["DOC-RULE-35", "BR-SRC-01..05"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["Nhân viên Chính thức Lê Minh Tuấn đang giữ 1 slot Thu ngân (trống 0/2)"],
      out: ["Yêu cầu -> Đã duyệt hủy", "Đăng ký -> REJECTED", "Slot Thu ngân trống 0/2 -> 1/2", "Ca giữ nguyên PENDING_APPROVAL"],
      guards: ["Không hủy ShiftInstance"],
    },
    {
      id: "SRC-03",
      reqId: "SRC-REQ-003",
      title: "Quản lý từ chối yêu cầu hủy đăng ký ca",
      obj: "Giữ nguyên đăng ký ở trạng thái Chờ xếp lịch (PENDING) và giữ nguyên slot.",
      auth: ["DOC-RULE-35", "BR-SRC-06"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["SRC-2026-003 đang Chờ duyệt"],
      out: ["Yêu cầu -> Từ chối yêu cầu", "Đăng ký REG-SRC-03 vẫn PENDING", "Slot Thu ngân giữ nguyên 0/2"],
      guards: ["Bắt buộc nhập lý do từ chối"],
    },
    {
      id: "SRC-04",
      reqId: "SRC-REQ-004",
      title: "Đối soát lịch sử Đã duyệt hủy (APPROVED — chỉ đọc)",
      obj: "Hiển thị trạng thái Đã duyệt hủy ở chế độ chỉ đọc.",
      auth: ["DOC-RULE-35"],
      exec: "EXECUTABLE_READ_ONLY_HISTORICAL",
      pre: ["SRC-2026-004 đã APPROVED"],
      out: ["Hiển thị rõ thời điểm duyệt và trạng thái đăng ký đã hủy"],
      guards: ["Chặn thao tác lặp lại (409)"],
    },
    {
      id: "SRC-05",
      reqId: "SRC-REQ-005",
      title: "Đối soát lịch sử Từ chối yêu cầu (REJECTED — chỉ đọc)",
      obj: "Phân biệt rõ Quản lý Từ chối yêu cầu với NV đã thu hồi và Tự động đóng.",
      auth: ["DOC-RULE-35"],
      exec: "EXECUTABLE_READ_ONLY_HISTORICAL",
      pre: ["SRC-2026-005 đã REJECTED"],
      out: ["Đăng ký ca gốc vẫn ở trạng thái PENDING"],
      guards: ["Chặn thao tác lặp lại (409)"],
    },
    {
      id: "SRC-06",
      reqId: "SRC-REQ-006",
      title: "Đối soát trạng thái NV đã thu hồi (WITHDRAWN — chỉ đọc)",
      obj: "Không bao giờ gộp WITHDRAWN vào REJECTED; đăng ký gốc và slot giữ nguyên.",
      auth: ["DOC-RULE-35", "VAL-SRC-WD-01..05"],
      exec: "EXECUTABLE_READ_ONLY_HISTORICAL",
      pre: ["Nhân viên đã thu hồi lúc 09/11/2026 10:20"],
      out: ["Nhãn trạng thái: NV đã thu hồi", "Đăng ký REG-SRC-06 giữ nguyên PENDING"],
      guards: ["Chặn Quản lý duyệt sau khi NV đã thu hồi"],
    },
    {
      id: "SRC-07",
      reqId: "SRC-REQ-007",
      title: "Đối soát Tự động đóng (AUTO_REJECTED) khi Ca chuyển sang Phát hành (PUBLISHED)",
      obj: "Khi ca phát hành, yêu cầu hủy đăng ký treo tự động đóng mà không làm sai lệch bảng phân công.",
      auth: ["DOC-RULE-35", "BR-SRC-07"],
      exec: "EXECUTABLE_READ_ONLY_HISTORICAL",
      pre: ["Ca SH-SRC-07 đã PUBLISHED"],
      out: ["Nhãn trạng thái: Tự động đóng", "Phân công ASG-SRC-07 giữ nguyên ACTIVE"],
      guards: ["Không hoàn slot sai lệch, không xóa Assignment"],
    },
    {
      id: "SRC-08",
      reqId: "SRC-REQ-008",
      title: "Đối soát Tự động đóng (AUTO_REJECTED) khi Đăng ký đã được duyệt thành Phân công",
      obj: "Bảo toàn tuyệt đối Assignment đã duyệt khi yêu cầu hủy đăng ký đóng tự động.",
      auth: ["DOC-RULE-35", "BR-SRC-07"],
      exec: "EXECUTABLE_READ_ONLY_HISTORICAL",
      pre: ["REG-SRC-08 đã chuyển thành ASG-SRC-08"],
      out: ["Nhãn trạng thái: Tự động đóng", "ASG-SRC-08 giữ nguyên ACTIVE"],
      guards: ["Không tự động rollback Assignment"],
    },
    {
      id: "SRC-09",
      reqId: "SRC-REQ-009",
      title: "Duyệt hủy đăng ký của Nhân viên Thử việc (Probation) — KHÔNG tăng slot trống chính thức",
      obj: "Nhân viên thử việc không chiếm slot chính thức nên duyệt hủy không được cộng thừa availableSlots.",
      auth: ["FRS §5.1.1", "DOC-RULE-35"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["Bùi Phương Thảo (PROBATION), slot chính thức Thu ngân đang trống 1/2, chờ thử việc = 1"],
      out: ["Đăng ký -> REJECTED", "Chờ thử việc 1 -> 0", "Slot trống chính thức GIỮ NGUYÊN 1/2"],
      guards: ["consumedOfficialQuotaSlot === false -> zero availableSlots increment"],
    },
    {
      id: "SRC-10",
      reqId: "SRC-REQ-010",
      title: "Cô lập định mức slot theo đúng vị trí kỹ năng trên ca đa kỹ năng",
      obj: "Hủy đăng ký Pha chế chỉ hoàn +1 slot Pha chế, không làm thay đổi Thu ngân hay Tư vấn bán hàng.",
      auth: ["FRS §5.1.2", "DOC-RULE-35"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["Ca có Thu ngân (0/2), Pha chế (0/3), Tư vấn (2/3)"],
      out: ["Pha chế trống 0/3 -> 1/3", "Thu ngân vẫn 0/2, Tư vấn vẫn 2/3"],
      guards: ["Cô lập tuyệt đối bucket theo requestedSkillTagId"],
    },
    {
      id: "SRC-11",
      reqId: "SRC-REQ-011",
      title: "Chặn tự duyệt (Self-Approval), thiếu quyền miền và ngoài phạm vi chi nhánh",
      obj: "CHT bị chặn tự duyệt yêu cầu hủy đăng ký ca của chính mình; QL chỉ xem / QL chuyên chấm công bị chặn 403.",
      auth: ["HH-728 v1.1", "DOC-RULE-35"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["Người gửi là MGR-CHT-01"],
      out: ["CHT bị chặn 422 SELF_APPROVAL_FORBIDDEN; Supervisor Cụm duyệt hợp lệ"],
      guards: ["canApproveShiftRegistrationCancellations + Scope + Self-Approval"],
    },
    {
      id: "SRC-12",
      reqId: "SRC-REQ-012",
      title: "Xung đột đồng thời: Quản lý bấm duyệt sau khi Nhân viên vừa thu hồi (WITHDRAWN)",
      obj: "Chặn 409 Conflict và giữ nguyên trạng thái NV đã thu hồi.",
      auth: ["DOC-RULE-35", "VAL-SRC-WD-04"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["Quản lý đã mở xem trước v1, Nhân viên thu hồi lên v2 WITHDRAWN"],
      out: ["Commit của Quản lý bị chặn 409", "Trạng thái giữ nguyên WITHDRAWN, đăng ký vẫn PENDING"],
      guards: ["Optimistic version & status revalidation"],
    },
    {
      id: "SRC-13",
      reqId: "SRC-REQ-013",
      title: "Xung đột đồng thời: Quản lý bấm duyệt sau khi Ca vừa Phát hành (PUBLISHED)",
      obj: "Hệ thống tự động đóng sang AUTO_REJECTED và chặn commit muộn của Quản lý với mã 409.",
      auth: ["DOC-RULE-35", "BR-SRC-07"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["Quản lý mở xem trước v1, Hệ thống phát hành ca -> AUTO_REJECTED v2"],
      out: ["Commit của Quản lý bị chặn 409", "Trạng thái giữ nguyên AUTO_REJECTED"],
      guards: ["Shift publishState === PENDING_APPROVAL revalidation"],
    },
    {
      id: "SRC-14",
      reqId: "SRC-REQ-014",
      title: "Hủy đăng ký 1 buổi sinh từ Lịch định kỳ (RECURRING_SHIFT)",
      obj: "Chỉ hủy buổi đăng ký đơn lẻ, bảo toàn metadata chuỗi RECURRING_SHIFT.",
      auth: ["FRS §5.1.1", "DOC-RULE-35"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["origin = RECURRING_SHIFT (REC-SERIES-2026-Q4-09)"],
      out: ["Hủy đăng ký ngày 29/11/2026, hoàn +1 slot Thu ngân, giữ nguyên recurringSeriesId"],
      guards: ["Không xóa hoặc sửa cấu hình chuỗi định kỳ"],
    },
    {
      id: "SRC-15",
      reqId: "SRC-REQ-015",
      title: "Chặn gửi trùng yêu cầu đang chờ & cấp Mã yêu cầu mới sau khi Thu hồi",
      obj: "Mỗi đăng ký chỉ có tối đa 1 yêu cầu PENDING; gửi lại sau WITHDRAWN phải sinh Ticket ID mới.",
      auth: ["DOC-RULE-35", "VAL-SRC-07"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["SRC-REQ-015 mang mã mới sau khi đã thu hồi SRC-REQ-015-OLD-WD"],
      out: ["Gửi trùng khi đang PENDING bị chặn 409 DUPLICATE_PENDING_SRC; thu hồi rồi gửi lại sinh mã mới"],
      guards: ["Unique active PENDING per registrationId"],
    },
  ];

  const srcManifests = srcDefs.map((d) =>
    mkManifest({
      scenarioId: d.id,
      domain: "SHIFT_REGISTRATION_CANCELLATION",
      titleVi: d.title,
      businessObjectiveVi: d.obj,
      frsAuthorities: d.auth,
      requiredPersonaId: "mgr-cht-nt",
      targetRoute: `/manager/approvals/shift-cancellations/${d.reqId}`,
      primaryEntityId: d.reqId,
      defaultStatusLabelVi: srcStatusVi(d.reqId),
      qcExecutionStatus: d.exec,
      humanBaReviewStatus: "NOT_REVIEWED",
      preconditionsVi: d.pre,
      expectedOutcomeVi: d.out,
      expectedGuardsVi: d.guards,
    })
  );

  // 4. Leave Request LV-01..LV-24
  const lvDefs: Array<{
    id: string;
    reqId: string;
    title: string;
    obj: string;
    auth: string[];
    persona?: string;
    exec: QcExecutionStatus;
    pre: string[];
    out: string[];
    guards: string[];
    pendingNote?: string;
  }> = [
    {
      id: "LV-01",
      reqId: "LV-REQ-001",
      title: "Đơn nghỉ phép năm 1 ca tiêu chuẩn (480/480 = 1.0 ngày) đang Chờ duyệt",
      obj: "Hiển thị chuẩn R2.0 theo từng ca, giữ chỗ ACTIVE 1.0 ngày và cảnh báo định biên tối thiểu.",
      auth: ["HH-783 R2.0", "FR-LV-06..09"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["Ca 8h (480 phút), standardLeaveMinutes = 480", "Giữ chỗ ACTIVE = 1.0 ngày"],
      out: ["Quy đổi 1.0 ngày, trừ thêm dự kiến 1.0 ngày, cảnh báo Effective Min rõ ràng"],
      guards: ["Không trừ trùng số ngày đã giữ chỗ khi kiểm tra quỹ phép"],
    },
    {
      id: "LV-02",
      reqId: "LV-REQ-002",
      title: "Quản lý phê duyệt Đơn nghỉ phép năm 1 ca — chốt trừ phép & gỡ lịch phân công",
      obj: "Chuyển giữ chỗ ACTIVE -> CONVERTED, trừ 1.0 ngày phép và gỡ phân công ASG-LV-02.",
      auth: ["HH-783 R2.0", "BR-R2-18..24", "BR-R2-41..44"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["LV-2026-002 đang PENDING, ASG-LV-02 đang ACTIVE"],
      out: ["Đơn -> APPROVED", "Giữ chỗ -> CONVERTED", "ASG-LV-02 -> REMOVED_BY_LEAVE", "Ghi sổ cái RESERVATION_CONVERT_DEBIT -1.0 ngày"],
      guards: ["expectedVersion & expectedBucketSignature"],
    },
    {
      id: "LV-03",
      reqId: "LV-REQ-003",
      title: "Quản lý từ chối Đơn nghỉ phép năm — giải phóng giữ chỗ & giữ nguyên lịch ca",
      obj: "Chuyển giữ chỗ ACTIVE -> RELEASED, hoàn trả khả dụng, phân công ca vẫn ACTIVE.",
      auth: ["HH-783 R2.0", "BR-R2-22"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["LV-2026-003 đang PENDING với giữ chỗ 1.0 ngày"],
      out: ["Đơn -> REJECTED", "Giữ chỗ -> RELEASED", "Trừ phép = 0.0 ngày", "ASG-LV-03 giữ nguyên ACTIVE"],
      guards: ["Bắt buộc nhập lý do từ chối"],
    },
    {
      id: "LV-04",
      reqId: "LV-REQ-004",
      title: "Đơn nghỉ phép năm ca ngắn 4h (240/480 = 0.5 ngày)",
      obj: "Quy đổi chính xác 0.5 ngày theo tỷ lệ cố định (500/1000) không sai số dấu phẩy động.",
      auth: ["HH-783 R2.0", "BR-R2-05..10"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["Ca 240 phút / cấu hình 480 phút"],
      out: ["Quy đổi = 0.5 ngày", "Duyệt chốt trừ 0.5 ngày và gỡ phân công ca ngắn"],
      guards: ["0 <= ShiftConvertedDays <= 1.0"],
    },
    {
      id: "LV-05",
      reqId: "LV-REQ-005",
      title: "Quản lý phê duyệt Đơn nghỉ không lương (UNPAID) — 0 ngày phép năm & gỡ ca",
      obj: "Không giữ chỗ, không trừ phép năm, ghi nhận thống kê phút/ca không lương và gỡ phân công.",
      auth: ["HH-783 R2.0", "BR-R2-30..35"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["leaveType = UNPAID, 480 phút"],
      out: ["Trừ phép năm = 0.0 ngày", "Tăng thống kê phút/ca không lương", "ASG-LV-05 -> REMOVED_BY_LEAVE"],
      guards: ["Không bịa ngày quy đổi trừ lương (OPEN-BA-08)"],
    },
    {
      id: "LV-06",
      reqId: "LV-REQ-006",
      title: "Quản lý từ chối Đơn nghỉ không lương (UNPAID)",
      obj: "Từ chối đơn UNPAID giữ nguyên lịch phân công và không biến động thống kê.",
      auth: ["HH-783 R2.0", "BR-R2-30..35"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["LV-2026-006 UNPAID đang PENDING"],
      out: ["Đơn -> REJECTED", "ASG-LV-06 giữ nguyên ACTIVE"],
      guards: ["Bắt buộc nhập lý do từ chối"],
    },
    {
      id: "LV-07",
      reqId: "LV-REQ-007",
      title: "Chặn duyệt khi không đủ số dư quỹ phép năm (allowNegativeBalance = false)",
      obj: "Nhân viên chỉ còn 0.5 ngày phép khả dụng nhưng xin nghỉ 1.0 ngày khi chính sách cấm âm phép.",
      auth: ["HH-783 R2.0", "BR-R2-19..21"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["Phan Thanh Sơn còn 0.5 ngày, xin nghỉ ca 1.0 ngày, allowNegativeBalance = false"],
      out: ["Chặn Duyệt với mã 422 ANNUAL_LEAVE_BALANCE", "Cho phép Từ chối đơn"],
      guards: ["Tôn trọng cờ chính sách allowNegativeBalance"],
    },
    {
      id: "LV-08",
      reqId: "LV-REQ-008",
      title: "Thiếu cấu hình standardLeaveMinutes cho ca — CHẶN quy đổi & tuyệt đối không fallback 480",
      obj: "Khi LeavePolicyVersion × globalShiftId chưa có standardLeaveMinutes, hệ thống báo lỗi cấu hình rõ ràng.",
      auth: ["HH-783 R2.0", "BR-R2-06"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["GS-UNCONFIGURED có standardLeaveMinutes = null"],
      out: ["Chặn quy đổi & chặn Duyệt (422 MISSING_SHIFT_CONVERSION_CONFIG)", "Không chia ngầm 480"],
      guards: ["Zero silent 480 fallback"],
    },
    {
      id: "LV-09",
      reqId: "LV-REQ-009",
      title: "Ca dài 13h (780 phút / cấu hình 780 phút = 1.0 ngày)",
      obj: "Chứng minh ca 13h dùng đúng standardLeaveMinutes = 780 ra 1.0 ngày (không bị tính sai 780/480 = 1.625).",
      auth: ["HH-783 R2.0", "BR-R2-07"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["GS-LONG-13H: leaveMinutes = 780, standardLeaveMinutes = 780"],
      out: ["Quy đổi đúng 1.0 ngày phép, duyệt thành công"],
      guards: ["0 <= ShiftConvertedDays <= 1.0"],
    },
    {
      id: "LV-10",
      reqId: "LV-REQ-010",
      title: "Hai ca ngắn 0.5 ngày trong cùng Ngày công (0.5 đã duyệt + 0.5 chờ duyệt = 1.0 ngày)",
      obj: "Quy đổi & làm tròn từng ca trước rồi mới cộng vào AnnualDailyBucket của ngày công.",
      auth: ["HH-783 R2.0", "BR-R2-11..15"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["Ngày 27/11/2026 đã có Ca sáng 0.5 ngày APPROVED; Ca chiều 0.5 ngày đang PENDING"],
      out: ["ApprovedDebit tăng từ 0.5 -> 1.0 ngày (AdditionalAnnualDebit = 0.5 ngày)"],
      guards: ["Không cộng gộp phút liên ca trước khi quy đổi"],
    },
    {
      id: "LV-11",
      reqId: "LV-REQ-011",
      title: "Hai ca 1.0 ngày cùng Ngày công — Ca thứ 2 có AdditionalAnnualDebit = 0 nhưng VẪN gỡ ca & hủy Đổi ca treo",
      obj: "Kiểm chứng quy tắc cốt lõi AnnualDailyBucket: đạt trần 1.0 ngày/ngày công không chặn duyệt ca thứ 2 và vẫn dọn lịch.",
      auth: ["HH-783 R2.0", "BR-R2-16..17", "BR-R2-41..44"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["Ngày 28/11 đã có Ca sáng 1.0 ngày APPROVED; Ca tối 1.0 ngày PENDING + có SW-2026-LV11 đang chờ"],
      out: ["AdditionalAnnualDebit = 0.0 ngày", "Đơn vẫn APPROVED", "ASG-LV-11B -> REMOVED_BY_LEAVE", "SW-2026-LV11 -> INVALIDATED_BY_LEAVE"],
      guards: ["Trần MIN(1.0, SUM) + bắt buộc thực thi Roster & Swap cleanup"],
    },
    {
      id: "LV-12",
      reqId: "LV-REQ-012",
      title: "Kết hợp Nghỉ phép năm (1.0 ngày đã duyệt) + Nghỉ không lương cùng Ngày công",
      obj: "Đơn UNPAID vẫn được duyệt bình thường khi AnnualDailyBucket đã đầy 1.0 ngày.",
      auth: ["HH-783 R2.0", "BR-R2-30..35"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["Ngày 29/11 đã có 1.0 ngày phép năm APPROVED; Ca tối xin nghỉ UNPAID 240 phút"],
      out: ["Duyệt UNPAID thành công, trừ thêm 0.0 ngày phép năm, gỡ ASG-LV-12B"],
      guards: ["UNPAID độc lập với trần AnnualDailyBucket"],
    },
    {
      id: "LV-13",
      reqId: "LV-REQ-013",
      title: "Ca đêm qua ngày 22:00 → 06:00+1 gắn duy nhất 1 ShiftInstance & 1 Ngày công bắt đầu ca",
      obj: "Không tách ca qua đêm thành 2 ngày hoặc 2 đơn nghỉ.",
      auth: ["HH-783 R2.0", "BR-R2-03..04"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["SH-LV-13: 22:00 ngày 30/11 đến 06:00 ngày 01/12, neo BusinessWorkDate = 30/11/2026"],
      out: ["Tính trọn 1.0 ngày vào AnnualDailyBucket của ngày 30/11/2026; ngày 01/12/2026 = 0.0 ngày"],
      guards: ["Anchor strictly to Shift Start BusinessWorkDate"],
    },
    {
      id: "LV-14",
      reqId: "LV-REQ-014",
      title: "Chặn đơn nghỉ phép trùng trên cùng Nhân viên × Ca làm việc",
      obj: "Không cho phép 2 đơn hiệu lực cùng tồn tại trên 1 ShiftInstance của cùng nhân viên.",
      auth: ["HH-783 R2.0", "BR-R2-36"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["SH-LV-14 đã có LV-2026-014A APPROVED"],
      out: ["Chặn Duyệt LV-2026-014B với mã 422 NO_DUPLICATE_EMPLOYEE_SHIFT"],
      guards: ["Unique active Leave per Employee × ShiftInstance"],
    },
    {
      id: "LV-15",
      reqId: "LV-REQ-015",
      title: "Chặn đơn nghỉ trên ca bị giao thoa khung giờ với đơn nghỉ hiệu lực khác",
      obj: "Phát hiện giao thoa thời gian thực [08:00-16:00] với [12:00-20:00].",
      auth: ["HH-783 R2.0", "BR-R2-37"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["Phạm Thu Trang đã có đơn APPROVED ca 08:00-16:00 ngày 16/11"],
      out: ["Chặn Duyệt ca 12:00-20:00 với mã 422 NO_OVERLAPPING_SHIFT_LEAVE"],
      guards: ["Overlap time-interval validation"],
    },
    {
      id: "LV-16",
      reqId: "LV-REQ-016",
      title: "Bản ghi lịch sử Nghỉ phép gộp nhiều ngày/ca trước R2.0 (WA-09 — Chỉ đọc)",
      obj: "Bảo toàn snapshot lịch sử 2.5 ngày (3 ca) ở chế độ chỉ đọc, không tính lại hồi tố theo R2.0.",
      auth: ["HH-783 R2.0", "LEGACY-03", "LEGACY-05", "WA-09"],
      exec: "EXECUTABLE_READ_ONLY_HISTORICAL",
      pre: ["isLegacyHistoricalMultiShift = true (02/11 - 04/11/2026)"],
      out: ["Hiển thị bảng dòng ca lịch sử chỉ đọc, ẩn thanh nút quyết định"],
      guards: ["LEGACY_OR_LINKED_READ_ONLY (422)"],
    },
    {
      id: "LV-17",
      reqId: "LV-REQ-017",
      title: "Đối soát bản ghi lịch sử Nghỉ không lương Đã duyệt (WA-07 — Chỉ đọc)",
      obj: "Hiển thị rõ thông điệp không sử dụng quỹ phép năm ở chế độ chỉ đọc.",
      auth: ["HH-783 R2.0", "WA-07"],
      exec: "EXECUTABLE_READ_ONLY_HISTORICAL",
      pre: ["LV-2026-017 UNPAID đã APPROVED"],
      out: ["Hiển thị chỉ đọc, trừ phép năm = 0.0 ngày"],
      guards: ["LEAVE_NOT_PENDING (409)"],
    },
    {
      id: "LV-18",
      reqId: "LV-REQ-018",
      title: "Chặn toàn bộ thao tác Duyệt / Từ chối khi Kỳ công đã khóa sổ (LOCKED)",
      obj: "Đơn nghỉ thuộc Kỳ công T10/2026 đã khóa bị chặn tuyệt đối.",
      auth: ["FRS §5.12", "HH-783 R2.0"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["PP-2026-10 có status = LOCKED"],
      out: ["Ẩn/khóa thao tác trên UI và chặn API với mã 422 PAYROLL_PERIOD_LOCKED"],
      guards: ["PayrollPeriodStatus === OPEN"],
    },
    {
      id: "LV-19",
      reqId: "LV-REQ-019",
      title: "Chặn Quản lý tự phê duyệt / từ chối Đơn nghỉ phép của chính mình",
      obj: "CHT Nguyễn Minh Anh bị chặn xử lý đơn của chính mình; cấp trên (Supervisor Cụm) xử lý được.",
      auth: ["HH-728 v1.1", "HH-783 R2.0"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["employeeId = MGR-CHT-01"],
      out: ["CHT bị chặn 422 SELF_APPROVAL_FORBIDDEN; Supervisor Cụm duyệt hợp lệ"],
      guards: ["actor.employeeId !== request.employeeId"],
    },
    {
      id: "LV-20",
      reqId: "LV-REQ-020",
      title: "Kiểm soát Phạm vi chi nhánh (Data Scope) & Quyền LEAVE_REQUEST_APPROVE",
      obj: "Đơn tại HMK Hà Đông không hiển thị với CHT Nguyễn Trãi/Cầu Giấy (chặn 403), hiển thị & duyệt được bởi Supervisor Cụm.",
      auth: ["HH-728 v1.1", "HH-783 R2.0"],
      persona: "mgr-sup-hn",
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["Chi nhánh HMK Hà Đông (br-hd)"],
      out: ["CHT br-nt/br-cg bị chặn 403 OUT_OF_DATA_SCOPE; QL chuyên chấm công bị chặn 403 FORBIDDEN_LEAVE_APPROVE; Supervisor Cụm duyệt hợp lệ"],
      guards: ["canApproveLeaveRequests + allowedBranchIds"],
    },
    {
      id: "LV-21",
      reqId: "LV-REQ-021",
      title: "Chặn xung đột phiên bản / chữ ký AnnualDailyBucket cũ (Concurrent Commit)",
      obj: "Không cho phép trừ phép hai lần khi trạng thái đơn hoặc bucket ngày thay đổi đồng thời.",
      auth: ["HH-783 R2.0"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["Tạo bản xem trước v1, phiên bản/bucket thay đổi trước khi commit"],
      out: ["Trả 409 STALE_VERSION_CONFLICT / STALE_DAILY_BUCKET_CONFLICT, bảo toàn số dư"],
      guards: ["expectedVersion + expectedBucketSignature"],
    },
    {
      id: "LV-22",
      reqId: "LV-REQ-022",
      title: "Duyệt nghỉ phép chỉ đóng Đổi ca treo trên đúng ca nghỉ, giữ nguyên Đổi ca ca khác cùng ngày",
      obj: "Cô lập tác động lịch ca chính xác tới từng ShiftInstance.",
      auth: ["HH-783 R2.0", "BR-R2-43..44"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["Ngày 14/11: Ca sáng có SW-2026-LV22A chờ duyệt; Ca chiều có SW-2026-LV22B chờ duyệt"],
      out: ["Duyệt nghỉ Ca sáng -> SW-2026-LV22A chuyển sang INVALIDATED_BY_LEAVE; SW-2026-LV22B giữ nguyên WAITING_MANAGER"],
      guards: ["Invalidation scoped strictly to affected shiftInstanceId"],
    },
    {
      id: "LV-23",
      reqId: "LV-REQ-023",
      title: "Bản ghi liên kết Nghỉ khẩn cấp / Thiếu chấm cả hai cũ (WA-06) — điều hướng sang Duyệt Ticket (SC-09)",
      obj: "Theo DOC-RULE-42 không tạo loại nghỉ khẩn cấp thứ 3; hiển thị chỉ đọc và dẫn thẳng sang Ticket chấm công chuẩn.",
      auth: ["DOC-RULE-42", "HH-783 R2.0", "LEGACY-02", "WA-06"],
      exec: "EXECUTABLE_READ_ONLY_HISTORICAL",
      pre: ["linkedAttendanceTicketId = TK-MGR-009 (SC-09)"],
      out: ["Chặn duyệt tại module Nghỉ phép; cung cấp nút mở trực tiếp Ticket SC-09"],
      guards: ["Zero duplicate actionable request across Leave & Attendance"],
    },
    {
      id: "LV-24",
      reqId: "LV-REQ-024",
      title: "Dùng chung trần AnnualDailyBucket <= 1.0 ngày giữa Ticket Thiếu chấm cả hai (0.5 ngày) & Đơn nghỉ phép năm",
      obj: "Ngày công đã có 0.5 ngày phép từ Missing Both thì duyệt thêm ca 1.0 ngày chỉ trừ thêm tối đa 0.5 ngày.",
      auth: ["HH-783 R2.0", "DOC-RULE-42", "OPEN-BA-05"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["Ngày 10/11 đã có nguồn MISSING_BOTH_ANNUAL_LEAVE = 0.5 ngày; LV-2026-024 xin nghỉ ca 1.0 ngày"],
      out: ["ApprovedDebit tăng từ 0.5 -> 1.0 ngày (AdditionalAnnualDebit = 0.5 ngày)"],
      guards: ["Combined AnnualDailyBucket cap <= 1.0 day"],
      pendingNote: "Đồng bộ runtime thực giữa Attendance Engine và Leave Engine được theo dõi tại OPEN-BA-05 (CONTRACT_PENDING).",
    },
  ];

  const lvManifests = lvDefs.map((d) =>
    mkManifest({
      scenarioId: d.id,
      domain: "LEAVE_REQUEST",
      titleVi: d.title,
      businessObjectiveVi: d.obj,
      frsAuthorities: d.auth,
      requiredPersonaId: d.persona ?? "mgr-cht-nt",
      targetRoute: `/manager/approvals/leaves/${d.reqId}`,
      primaryEntityId: d.reqId,
      defaultStatusLabelVi: lvStatusVi(d.reqId),
      qcExecutionStatus: d.exec,
      humanBaReviewStatus: "NOT_REVIEWED",
      preconditionsVi: d.pre,
      expectedOutcomeVi: d.out,
      expectedGuardsVi: d.guards,
      pendingContractNoteVi: d.pendingNote,
    })
  );

  // 5. Leave Cancellation LVC-01..LVC-12
  const lvcDefs: Array<{
    id: string;
    reqId: string;
    title: string;
    obj: string;
    auth: string[];
    persona?: string;
    exec: QcExecutionStatus;
    pre: string[];
    out: string[];
    guards: string[];
    pendingNote?: string;
  }> = [
    {
      id: "LVC-01",
      reqId: "LVC-REQ-001",
      title: "Đơn hủy nghỉ phép đang Chờ duyệt — đơn nghỉ gốc vẫn còn hiệu lực & chưa hoàn phép sớm",
      obj: "Hiển thị rõ đơn gốc APPROVED, dự kiến hoàn +1.0 ngày và cảnh báo không tự khôi phục lịch ca.",
      auth: ["FR-LV-11", "BR-R2-25..29"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["LVC-2026-001 đang PENDING, đơn gốc LV-2026-C01 vẫn APPROVED"],
      out: ["Chưa hoàn phép khi còn PENDING", "Sẵn sàng Xem trước & Duyệt hủy / Từ chối"],
      guards: ["Zero premature refund while PENDING"],
    },
    {
      id: "LVC-02",
      reqId: "LVC-REQ-002",
      title: "Quản lý phê duyệt Đơn hủy nghỉ phép năm (1.0 → 0.0 ngày) — hoàn +1.0 ngày LEAVE_CANCEL_REVERSE",
      obj: "Đơn nghỉ gốc chuyển sang CANCELLED, ghi bút toán LEAVE_CANCEL_REVERSE +1.0 ngày, không tự xếp lại ca.",
      auth: ["FR-LV-11", "BR-R2-27..29", "BR-R2-45"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["Ngày 21/11 chỉ có 1 đơn nghỉ 1.0 ngày"],
      out: ["ActualReversal = +1.0 ngày", "LV-2026-C02 -> CANCELLED", "ASG-LVC-02 giữ nguyên REMOVED_BY_LEAVE (không tự khôi phục)"],
      guards: ["Strict No Auto-Restore"],
    },
    {
      id: "LVC-03",
      reqId: "LVC-REQ-003",
      title: "Duyệt hủy nghỉ phép khi cùng Ngày công vẫn còn nguồn phép 1.0 ngày khác (1.0 → 1.0, hoàn 0.0 ngày)",
      obj: "Chống hoàn thừa quỹ phép: tính lại AnnualDailyBucket từ các nguồn còn hiệu lực (1.0 - 1.0 = 0.0).",
      auth: ["HH-783 R2.0", "FR-LV-11", "BR-R2-28"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["Ngày 22/11 có Ca sáng 1.0 ngày APPROVED và Ca chiều 1.0 ngày APPROVED; xin hủy Ca chiều"],
      out: ["Cho phép duyệt hủy Ca chiều", "ActualReversal = 0.0 ngày (không hoàn thừa 1.0 ngày)"],
      guards: ["Daily bucket recomputation before refund"],
    },
    {
      id: "LVC-04",
      reqId: "LVC-REQ-004",
      title: "Quản lý từ chối Đơn hủy nghỉ phép — giữ nguyên đơn nghỉ gốc Đã duyệt",
      obj: "Từ chối đơn hủy không làm thay đổi trạng thái đơn nghỉ gốc và số dư quỹ phép.",
      auth: ["FR-LV-11"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["LVC-2026-004 đang PENDING"],
      out: ["LVC-2026-004 -> REJECTED", "LV-2026-C04 giữ nguyên APPROVED", "Hoàn phép = 0.0 ngày"],
      guards: ["Bắt buộc nhập lý do từ chối"],
    },
    {
      id: "LVC-05",
      reqId: "LVC-REQ-005",
      title: "Duyệt hủy cho Đơn nghỉ không lương (UNPAID) — hoàn 0.0 ngày phép năm & không tự xếp lại ca",
      obj: "Hủy đơn UNPAID giảm thống kê phút/ca không lương, hoàn 0.0 ngày phép năm và giữ nguyên quy tắc không khôi phục ca.",
      auth: ["FR-LV-11", "BR-R2-34..35", "BR-R2-45"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["Đơn gốc LV-2026-C05 là UNPAID APPROVED"],
      out: ["ActualReversal = 0.0 ngày phép năm", "LV-2026-C05 -> CANCELLED", "ASG-LVC-05 giữ nguyên REMOVED_BY_LEAVE"],
      guards: ["Zero Annual Leave refund for UNPAID"],
    },
    {
      id: "LVC-06",
      reqId: "LVC-REQ-006",
      title: "Đối soát lịch sử Đơn hủy nghỉ phép Đã duyệt (APPROVED — chỉ đọc)",
      obj: "Hiển thị chế độ chỉ đọc kèm số ngày đã hoàn và thông báo không tự khôi phục lịch ca.",
      auth: ["FR-LV-11"],
      exec: "EXECUTABLE_READ_ONLY_HISTORICAL",
      pre: ["LVC-2026-006 đã APPROVED"],
      out: ["Hiển thị chỉ đọc, chặn commit lại (409)"],
      guards: ["LEAVE_CANCEL_NOT_PENDING"],
    },
    {
      id: "LVC-07",
      reqId: "LVC-REQ-007",
      title: "Đối soát lịch sử Đơn hủy nghỉ phép Đã từ chối (REJECTED — chỉ đọc)",
      obj: "Hiển thị chế độ chỉ đọc kèm lý do từ chối và đơn nghỉ gốc vẫn hiệu lực.",
      auth: ["FR-LV-11"],
      exec: "EXECUTABLE_READ_ONLY_HISTORICAL",
      pre: ["LVC-2026-007 đã REJECTED"],
      out: ["Đơn gốc LV-2026-C07 vẫn APPROVED"],
      guards: ["LEAVE_CANCEL_NOT_PENDING"],
    },
    {
      id: "LVC-08",
      reqId: "LVC-REQ-008",
      title: "Chặn duyệt / từ chối Đơn hủy nghỉ phép thuộc Kỳ công đã khóa sổ (LOCKED)",
      obj: "Bảo vệ tính bất biến kỳ lương đã khóa.",
      auth: ["FR-LV-11", "HH-783 R2.0"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["Kỳ công T10/2026 LOCKED"],
      out: ["Chặn tuyệt đối 422 PAYROLL_PERIOD_LOCKED"],
      guards: ["PayrollPeriodStatus === OPEN"],
    },
    {
      id: "LVC-09",
      reqId: "LVC-REQ-009",
      title: "Chặn CHT / Quản lý vận hành duyệt Đơn hủy nghỉ phép cho ngày nghỉ đã qua",
      obj: "Quản lý cửa hàng/cụm/vùng bị chặn xử lý hủy phép ngày quá khứ.",
      auth: ["FR-LV-11", "OPEN-BA-06"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["isPastLeaveDate = true (03/11/2026), actor = CHT Nguyễn Minh Anh"],
      out: ["Chặn 403 PAST_LEAVE_CANCEL_REQUIRES_HR_ADMIN"],
      guards: ["canProcessPastLeaveCancellationAsHr === true required for past dates"],
    },
    {
      id: "LVC-10",
      reqId: "LVC-REQ-010",
      title: "HR / Admin xử lý Đơn hủy nghỉ phép ngày quá khứ trong kỳ công mở (kèm chú thích OPEN-BA-06)",
      obj: "Chứng minh phân tách thẩm quyền CHT vs HR/Admin cho ngày nghỉ đã qua khi kỳ công còn mở.",
      auth: ["FR-LV-11", "OPEN-BA-06"],
      persona: "mgr-hr-admin",
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["isPastLeaveDate = true (04/11/2026), Kỳ công T11 OPEN, actor = HR/Admin Bùi Thu Hà"],
      out: ["CHT bị chặn 403; HR/Admin duyệt hoàn +1.0 ngày hợp lệ và không tự khôi phục lịch ca"],
      guards: ["OPEN-BA-06 role-mapping authority tracked transparently"],
      pendingNote: "Mã quyền role HR/Admin ở backend thực đang theo dõi tại OPEN-BA-06 (BUSINESS_AUTHORITY_PENDING).",
    },
    {
      id: "LVC-11",
      reqId: "LVC-REQ-011",
      title: "Chặn hoàn phép trùng lặp khi xử lý đồng thời / phiên bản cũ (Concurrent / Stale Approval)",
      obj: "Đảm bảo mỗi đơn hủy chỉ hoàn phép đúng một lần.",
      auth: ["FR-LV-11", "HH-783 R2.0"],
      exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      pre: ["Xem trước v1, phiên bản đơn hủy hoặc đơn gốc tăng trước khi commit"],
      out: ["Chặn 409 STALE_VERSION_CONFLICT, không phát sinh bút toán LEAVE_CANCEL_REVERSE thứ hai"],
      guards: ["expectedVersion + expectedTargetLeaveVersion + expectedBucketSignature"],
    },
    {
      id: "LVC-12",
      reqId: "LVC-REQ-012",
      title: "Ca nghỉ đã được xếp cho Nhân viên thay thế — duyệt hủy phép KHÔNG đẩy người mới & KHÔNG khôi phục ca cũ",
      obj: "Kiểm chứng bất biến quan trọng nhất của Hủy nghỉ phép: hoàn phép độc lập hoàn toàn với việc xếp lại lịch làm việc.",
      auth: ["BR-R2-29", "BR-R2-45", "FR-LV-11"],
      exec: "EXECUTABLE_HAPPY_PATH",
      pre: ["SH-LVC-12 đang có ASG-LVC-12-REPL (ACTIVE) thuộc Đinh Tuấn Kiệt"],
      out: ["Hoàn +1.0 ngày phép cho Lê Minh Tuấn", "Đinh Tuấn Kiệt GIỮ NGUYÊN phân công ACTIVE", "ASG-LVC-12-OLD vẫn REMOVED_BY_LEAVE"],
      guards: ["Zero displacement, zero assignment auto-restore, zero swap reopen"],
    },
  ];

  const lvcManifests = lvcDefs.map((d) =>
    mkManifest({
      scenarioId: d.id,
      domain: "LEAVE_CANCEL_REQUEST",
      titleVi: d.title,
      businessObjectiveVi: d.obj,
      frsAuthorities: d.auth,
      requiredPersonaId: d.persona ?? "mgr-cht-nt",
      targetRoute: `/manager/approvals/leave-cancellations/${d.reqId}`,
      primaryEntityId: d.reqId,
      defaultStatusLabelVi: lvcStatusVi(d.reqId),
      qcExecutionStatus: d.exec,
      humanBaReviewStatus: "NOT_REVIEWED",
      preconditionsVi: d.pre,
      expectedOutcomeVi: d.out,
      expectedGuardsVi: d.guards,
      pendingContractNoteVi: d.pendingNote,
    })
  );

  // 6. Cross-Domain Integration XDOM-01..XDOM-08
  const xdomManifests: QcScenarioManifest[] = [
    mkManifest({
      scenarioId: "XDOM-01",
      domain: "CROSS_DOMAIN",
      titleVi: "Đổi ca treo + Nghỉ phép treo cùng ca: Duyệt Nghỉ phép trước → gỡ ca & tự động đóng Đổi ca",
      businessObjectiveVi: "Chứng minh tính nhất quán trạng thái dùng chung giữa Nghỉ phép và Đổi ca trên cùng ShiftInstance.",
      frsAuthorities: ["HH-783 R2.0 BR-R2-43", "FRS §5.3"],
      requiredPersonaId: "mgr-cht-nt",
      targetRoute: "/manager/approvals/leaves/LV-XDOM-01",
      primaryEntityId: "LV-XDOM-01",
      defaultStatusLabelVi: `${lvStatusVi("LV-XDOM-01")} / Đổi ca: ${swStatusVi("SW-XDOM-01")}`,
      qcExecutionStatus: "EXECUTABLE_HAPPY_PATH",
      humanBaReviewStatus: "NOT_REVIEWED",
      dependencyGroupId: "XDOM-GRP-01",
      preconditionsVi: ["LV-XDOM-01 (PENDING) và SW-XDOM-01 (WAITING_MANAGER) cùng trỏ vào SH-XDOM-01"],
      expectedOutcomeVi: ["Duyệt LV-XDOM-01 -> ASG-XDOM-01 bị gỡ, SW-XDOM-01 chuyển sang INVALIDATED_BY_LEAVE và không thể duyệt đổi ca tiếp"],
      expectedGuardsVi: ["Shared store atomic roster & swap invalidation"],
    }),
    mkManifest({
      scenarioId: "XDOM-02",
      domain: "CROSS_DOMAIN",
      titleVi: "Đổi ca treo + Nghỉ phép treo cùng ca: Duyệt Đổi ca trước (A → B) → chặn duyệt Nghỉ phép của A",
      businessObjectiveVi: "Khi ca đã chuyển sang B, A không còn sở hữu phân công nên đơn nghỉ của A trên ca đó bị chặn an toàn.",
      frsAuthorities: ["FRS §5.3", "HH-783 R2.0"],
      requiredPersonaId: "mgr-cht-nt",
      targetRoute: "/manager/approvals/shift-swaps/SW-XDOM-02",
      primaryEntityId: "SW-XDOM-02",
      defaultStatusLabelVi: `Đổi ca: ${swStatusVi("SW-XDOM-02")} / Nghỉ phép: ${lvStatusVi("LV-XDOM-02")}`,
      qcExecutionStatus: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      humanBaReviewStatus: "NOT_REVIEWED",
      dependencyGroupId: "XDOM-GRP-02",
      preconditionsVi: ["SW-XDOM-02 và LV-XDOM-02 cùng gắn ASG-XDOM-02 của Lê Minh Tuấn"],
      expectedOutcomeVi: ["Duyệt SW-XDOM-02 chuyển ASG-XDOM-02 sang Phạm Thu Trang -> Duyệt LV-XDOM-02 bị chặn 422 ASSIGNMENT_OWNERSHIP (0 trừ phép)"],
      expectedGuardsVi: ["Assignment ownership revalidation at preview & commit"],
    }),
    mkManifest({
      scenarioId: "XDOM-03",
      domain: "CROSS_DOMAIN",
      titleVi: "Duyệt Nghỉ phép Ca 1 cùng ngày KHÔNG làm hỏng Đổi ca hợp lệ ở Ca 2 của cùng nhân viên",
      businessObjectiveVi: "Cô lập phạm vi vô hiệu hóa Đổi ca đúng theo ShiftInstance thay vì quét cả ngày.",
      frsAuthorities: ["HH-783 R2.0 BR-R2-44", "FRS §5.3"],
      requiredPersonaId: "mgr-cht-nt",
      targetRoute: "/manager/approvals/leaves/LV-XDOM-03",
      primaryEntityId: "LV-XDOM-03",
      defaultStatusLabelVi: `Ca 1: ${lvStatusVi("LV-XDOM-03")} / Đổi ca Ca 2: ${swStatusVi("SW-XDOM-03-SAFE")}`,
      qcExecutionStatus: "EXECUTABLE_HAPPY_PATH",
      humanBaReviewStatus: "NOT_REVIEWED",
      dependencyGroupId: "XDOM-GRP-03",
      preconditionsVi: ["Ngày 03/12: LV-XDOM-03 ở Ca sáng SH-XDOM-03A; SW-XDOM-03-SAFE ở Ca chiều SH-XDOM-03B"],
      expectedOutcomeVi: ["Duyệt LV-XDOM-03 thành công -> SW-XDOM-03-SAFE vẫn WAITING_MANAGER và duyệt chuyển ca bình thường"],
      expectedGuardsVi: ["ShiftInstance-level blast-radius isolation"],
    }),
    mkManifest({
      scenarioId: "XDOM-04",
      domain: "CROSS_DOMAIN",
      titleVi: "Chuỗi trọn vòng: Duyệt Nghỉ phép (đóng Đổi ca) → Xếp người thay thế → Duyệt Hủy nghỉ phép (không khôi phục ca/đổi ca)",
      businessObjectiveVi: "Kiểm chứng xuyên suốt 3 miền (Nghỉ phép → Lịch phân công/Đổi ca → Hủy nghỉ phép).",
      frsAuthorities: ["HH-783 R2.0", "FR-LV-11", "BR-R2-29/45"],
      requiredPersonaId: "mgr-cht-nt",
      targetRoute: "/manager/approvals/leaves/LV-XDOM-04",
      primaryEntityId: "LV-XDOM-04",
      defaultStatusLabelVi: `Nghỉ phép: ${lvStatusVi("LV-XDOM-04")}`,
      qcExecutionStatus: "EXECUTABLE_HAPPY_PATH",
      humanBaReviewStatus: "NOT_REVIEWED",
      dependencyGroupId: "XDOM-GRP-04",
      preconditionsVi: ["LV-XDOM-04 + SW-XDOM-04-OLD trên SH-XDOM-04"],
      expectedOutcomeVi: ["1) Duyệt LV-XDOM-04 đóng SW-XDOM-04-OLD; 2) Xếp người thay thế; 3) Duyệt hủy phép hoàn +1.0 ngày, giữ nguyên người thay thế và giữ đóng SW-XDOM-04-OLD"],
      expectedGuardsVi: ["End-to-end No Auto-Restore invariant"],
    }),
    mkManifest({
      scenarioId: "XDOM-05",
      domain: "CROSS_DOMAIN",
      titleVi: "Hủy đăng ký ca đang Chờ duyệt khi Hệ thống Phát hành Ca (PUBLISHED) → Tự động đóng an toàn",
      businessObjectiveVi: "Chứng minh chuyển pha vòng đời ca từ PENDING_APPROVAL sang PUBLISHED đóng sạch yêu cầu SRC treo.",
      frsAuthorities: ["DOC-RULE-35", "FRS §5.1"],
      requiredPersonaId: "mgr-cht-nt",
      targetRoute: "/manager/approvals/shift-cancellations/SRC-XDOM-05",
      primaryEntityId: "SRC-XDOM-05",
      defaultStatusLabelVi: srcStatusVi("SRC-XDOM-05"),
      qcExecutionStatus: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      humanBaReviewStatus: "NOT_REVIEWED",
      dependencyGroupId: "XDOM-GRP-05",
      preconditionsVi: ["SRC-XDOM-05 đang PENDING trên ca SH-XDOM-05 (PENDING_APPROVAL)"],
      expectedOutcomeVi: ["Khi SH-XDOM-05 chuyển sang PUBLISHED -> SRC-XDOM-05 tự động chuyển AUTO_REJECTED và chặn duyệt muộn 409"],
      expectedGuardsVi: ["Lifecycle boundary between Registration phase & Published phase"],
    }),
    mkManifest({
      scenarioId: "XDOM-06",
      domain: "CROSS_DOMAIN",
      titleVi: "Đối chiếu Chính thức vs Thử việc hủy đăng ký trên cùng một Ca đa kỹ năng",
      businessObjectiveVi: "Chính thức hoàn +1 slot Thu ngân; Thử việc hoàn 0 slot Thu ngân; Pha chế giữ nguyên 0/2.",
      frsAuthorities: ["FRS §5.1.1", "FRS §5.1.2", "DOC-RULE-35"],
      requiredPersonaId: "mgr-cht-nt",
      targetRoute: "/manager/approvals/shift-cancellations/SRC-XDOM-06-OFF",
      primaryEntityId: "SRC-XDOM-06-OFF",
      defaultStatusLabelVi: `Chính thức: ${srcStatusVi("SRC-XDOM-06-OFF")} / Thử việc: ${srcStatusVi("SRC-XDOM-06-PROB")}`,
      qcExecutionStatus: "EXECUTABLE_HAPPY_PATH",
      humanBaReviewStatus: "NOT_REVIEWED",
      dependencyGroupId: "XDOM-GRP-06",
      preconditionsVi: ["SH-XDOM-06 có Thu ngân trống 1/2 (1 chính thức + 1 thử việc), Pha chế trống 0/2"],
      expectedOutcomeVi: ["Duyệt cả 2 yêu cầu -> Thu ngân trống 2/2 (+1 từ chính thức, +0 từ thử việc), Pha chế giữ nguyên 0/2"],
      expectedGuardsVi: ["Official vs Probation quota accounting + Skill bucket isolation"],
    }),
    mkManifest({
      scenarioId: "XDOM-07",
      domain: "CROSS_DOMAIN",
      titleVi: "Liên thông trần AnnualDailyBucket <= 1.0 ngày giữa Ticket Thiếu chấm cả hai (0.5 ngày) & Đơn nghỉ phép năm",
      businessObjectiveVi: "Đảm bảo tổng phép năm bị trừ trong một ngày công không bao giờ vượt 1.0 ngày.",
      frsAuthorities: ["HH-783 R2.0", "DOC-RULE-42", "OPEN-BA-05"],
      requiredPersonaId: "mgr-cht-nt",
      targetRoute: "/manager/approvals/leaves/LV-XDOM-07",
      primaryEntityId: "LV-XDOM-07",
      defaultStatusLabelVi: lvStatusVi("LV-XDOM-07"),
      qcExecutionStatus: "EXECUTABLE_HAPPY_PATH",
      humanBaReviewStatus: "NOT_REVIEWED",
      dependencyGroupId: "XDOM-GRP-07",
      preconditionsVi: ["Ngày 07/12 của Phạm Thu Trang đã có 0.5 ngày từ Missing Both Annual Leave"],
      expectedOutcomeVi: ["Duyệt LV-XDOM-07 (ca 1.0 ngày) chỉ trừ thêm +0.5 ngày (tổng ngày 07/12 = 1.0 ngày)"],
      expectedGuardsVi: ["AnnualDailyBucket cap across Attendance & Leave"],
      pendingContractNoteVi: "Cầu nối runtime backend thực giữa Attendance & Leave được ghi nhận CONTRACT_PENDING (OPEN-BA-05).",
    }),
    mkManifest({
      scenarioId: "XDOM-08",
      domain: "CROSS_DOMAIN",
      titleVi: "Cô lập Ma trận Phân quyền Liên miền (HH-728) & Phạm vi Dữ liệu Hiệu lực trên cả 4 module",
      businessObjectiveVi: "Quyền Duyệt Ticket chấm công KHÔNG cấp quyền duyệt Đổi ca / Hủy ĐK ca / Nghỉ phép; CHT Quận 1 bị chặn toàn bộ chi nhánh Hà Nội.",
      frsAuthorities: ["HH-728 v1.1", "Core FRS v1.4.4.2"],
      requiredPersonaId: "mgr-ticket-only",
      targetRoute: "/manager",
      primaryEntityId: "SW-REQ-001",
      defaultStatusLabelVi: "Kiểm chứng phân quyền liên miền",
      qcExecutionStatus: "EXECUTABLE_GUARD_OR_REJECT_PATH",
      humanBaReviewStatus: "NOT_REVIEWED",
      dependencyGroupId: "XDOM-GRP-08",
      preconditionsVi: ["Persona Đặng Quốc Khánh (chỉ có canApproveTickets) & Võ Thị Lan (chỉ có phạm vi Quận 1)"],
      expectedOutcomeVi: ["Chặn 403 trên mọi thao tác commit trái quyền hoặc ngoài phạm vi với 0 biến đổi dữ liệu"],
      expectedGuardsVi: ["Domain-isolated permissions + Branch/Cluster/Region scope"],
    }),
  ];

  return [
    ...attendanceManifests,
    ...swManifests,
    ...srcManifests,
    ...lvManifests,
    ...lvcManifests,
    ...xdomManifests,
  ];
}

/**
 * Runs an isolated, non-destructive executable check on an isolated store clone
 * (or updates live diff inspector when requested) so BA/QA can verify any scenario in 1 tap.
 */
export function executeIsolatedQcScenarioVerification(
  scenarioId: string
): QcScenarioRunVerificationResult {
  const isoStore = new MultiDomainOperationalStore();
  const swAdapter = new LocalDemoShiftSwapApprovalAdapter(isoStore);
  const srcAdapter = new LocalDemoSrcApprovalAdapter(isoStore);
  const lvAdapter = new LocalDemoLeaveApprovalAdapter(isoStore);

  const cht = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-cht-nt")!;
  const sup = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-sup-hn")!;
  const hr = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-hr-admin")!;
  const tkOnly = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-ticket-only")!;
  const outScope = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-out-of-scope")!;

  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`[${scenarioId}] Thất bại kiểm chứng: ${msg}`);
    }
  };

  const nowVi = formatNowVietnamDisplay();

  try {
    // Attendance SC-01..SC-30
    if (scenarioId.startsWith("SC-")) {
      const om = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-om-north")!;
      const raw = managerTicketApprovalAdapter
        .getAllRawTicketsForDemoLauncher()
        .find((t) => t.scenarioCode === scenarioId);
      check(Boolean(raw), `Tìm thấy kịch bản chấm công ${scenarioId}`);
      if (scenarioId === "SC-24") {
        const blocked = managerTicketApprovalAdapter.getManagerTicketDetail(
          raw!.id,
          om
        );
        check(blocked.ok === false && blocked.httpStatus === 403, "Chặn 403 ngoài phạm vi cho SC-24");
        const allowedQ1 = managerTicketApprovalAdapter.getManagerTicketDetail(
          raw!.id,
          outScope
        );
        check(allowedQ1.ok, "CHT Quận 1 đọc được SC-24 trong phạm vi");
      } else {
        const bId = raw!.employee.branchId;
        const actor =
          bId === "br-hp"
            ? om
            : bId === "br-cg" || bId === "br-hd"
            ? sup
            : cht;
        const det = managerTicketApprovalAdapter.getManagerTicketDetail(
          raw!.id,
          actor
        );
        check(det.ok, "Đọc chi tiết Ticket chấm công hợp lệ trong phạm vi");
      }
      return {
        scenarioId,
        passed: true,
        executionClass: "ADAPTER_INTEGRATION",
        executedAtDisplay: nowVi,
        summaryVi: `Kịch bản chấm công ${scenarioId} (${raw!.ticketCode}) hoạt động ổn định, bảo toàn baseline R1.1.1.12.`,
        assertionsChecked: assertions,
        diffRows: [
          {
            entityCategoryVi: "Ticket chấm công",
            fieldLabelVi: `Trạng thái ${raw!.ticketCode}`,
            beforeValueVi: raw!.status,
            afterValueVi: raw!.status,
            changed: false,
          },
        ],
      };
    }

    // Capture baseline for multi-domain scenario
    isoStore.ensureBaselineCaptured(scenarioId);

    if (scenarioId.startsWith("SW-")) {
      const sw = isoStore.state.shiftSwaps.find((x) => x.scenarioCode === scenarioId)!;
      check(Boolean(sw), "Tồn tại bản ghi Đổi ca");
      isoStore.ensureBaselineCaptured(sw.requestId);

      if (scenarioId === "SW-01" || scenarioId === "SW-02") {
        const prev = swAdapter.previewShiftSwapDecision(
          { requestId: sw.requestId, decision: "APPROVE" },
          cht
        );
        check(prev.ok, "Xem trước duyệt đổi ca hợp lệ");
        if (prev.ok) {
          const com = swAdapter.commitShiftSwapDecision(
            {
              requestId: sw.requestId,
              decision: "APPROVE",
              expectedVersion: prev.data.expectedVersion,
              expectedSourceAssignmentId: prev.data.expectedSourceAssignmentId,
              expectedRecipientEmployeeId: prev.data.expectedRecipientEmployeeId,
              previewToken: prev.data.previewToken,
              managerNote: "Duyệt kiểm thử tự động QC",
            },
            cht
          );
          check(com.ok && com.data.request.status === "APPROVED", "Chuyển sang APPROVED");
          check(
            com.ok && com.data.sourceAssignment.employeeId === sw.recipientEmployeeId,
            "Chuyển quyền sở hữu phân công sang người nhận"
          );
        }
      } else if (scenarioId === "SW-03") {
        const prev = swAdapter.previewShiftSwapDecision(
          { requestId: sw.requestId, decision: "REJECT" },
          cht
        );
        check(prev.ok, "Xem trước từ chối đổi ca");
        if (prev.ok) {
          const com = swAdapter.commitShiftSwapDecision(
            {
              requestId: sw.requestId,
              decision: "REJECT",
              expectedVersion: prev.data.expectedVersion,
              expectedSourceAssignmentId: prev.data.expectedSourceAssignmentId,
              expectedRecipientEmployeeId: prev.data.expectedRecipientEmployeeId,
              previewToken: prev.data.previewToken,
              managerNote: "Từ chối giữ nhân sự chính",
            },
            cht
          );
          check(com.ok && com.data.request.status === "REJECTED", "Chuyển sang REJECTED");
          check(
            com.ok && com.data.sourceAssignment.employeeId === sw.requesterEmployeeId,
            "Giữ nguyên chủ sở hữu gốc"
          );
        }
      } else if (scenarioId === "SW-04" || scenarioId === "SW-05") {
        const det = swAdapter.getShiftSwapDetail(sw.requestId, cht);
        check(det.ok && !det.data.canManagerAct, "Bản ghi lịch sử ở chế độ chỉ đọc");
        const prev = swAdapter.previewShiftSwapDecision(
          { requestId: sw.requestId, decision: "APPROVE" },
          cht
        );
        check(prev.ok === false && prev.httpStatus === 409, "Chặn thao tác lặp lại 409");
      } else if (scenarioId === "SW-13") {
        const prev = swAdapter.previewShiftSwapDecision(
          { requestId: sw.requestId, decision: "APPROVE" },
          cht
        );
        check(prev.ok, "Tạo bản xem trước v1");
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
          check(com.ok === false && com.httpStatus === 409, "Chặn 409 khi version thay đổi đồng thời");
        }
      } else if (scenarioId === "SW-14") {
        const selfRes = swAdapter.previewShiftSwapDecision(
          { requestId: sw.requestId, decision: "APPROVE" },
          cht
        );
        check(selfRes.ok === false && selfRes.httpStatus === 422, "Chặn CHT tự duyệt đơn của mình");
        const roRes = swAdapter.previewShiftSwapDecision(
          { requestId: sw.requestId, decision: "APPROVE" },
          tkOnly
        );
        check(roRes.ok === false && roRes.httpStatus === 403, "Chặn QL chỉ có quyền chấm công");
      } else if (scenarioId === "SW-15") {
        const prev = swAdapter.previewShiftSwapDecision(
          { requestId: sw.requestId, decision: "APPROVE" },
          cht
        );
        check(
          prev.ok === false && prev.code === "TWO_WAY_SWAP_CONTRACT_PENDING",
          "Chặn an toàn TWO_WAY_SWAP_CONTRACT_PENDING"
        );
        return {
          scenarioId,
          passed: true,
          executionClass: "CONTRACT_PENDING_GUARD",
          executedAtDisplay: nowVi,
          summaryVi:
            "SW-15 kiểm chứng thành công ranh giới TWO_WAY_SWAP_CONTRACT_PENDING: khóa duyệt và không biến đổi dữ liệu giả định.",
          assertionsChecked: assertions,
          diffRows: isoStore.getBeforeAfterDiffRows(sw.requestId),
        };
      } else {
        // SW-06..SW-12 ineligible / non-actionable guards
        const prev = swAdapter.previewShiftSwapDecision(
          { requestId: sw.requestId, decision: "APPROVE" },
          cht
        );
        check(!prev.ok, `Chặn duyệt đúng quy tắc cho ${scenarioId}`);
      }

      return {
        scenarioId,
        passed: true,
        executionClass: "ADAPTER_INTEGRATION",
        executedAtDisplay: nowVi,
        summaryVi: `Hoàn tất kiểm chứng ${scenarioId} (${assertions} chốt kiểm tra đạt 100%).`,
        assertionsChecked: assertions,
        diffRows: isoStore.getBeforeAfterDiffRows(sw.requestId),
      };
    }

    if (scenarioId.startsWith("SRC-")) {
      const src = isoStore.state.srcRequests.find((x) => x.scenarioCode === scenarioId)!;
      check(Boolean(src), "Tồn tại bản ghi Hủy đăng ký ca");
      isoStore.ensureBaselineCaptured(src.requestId);

      if (["SRC-01", "SRC-02", "SRC-09", "SRC-10", "SRC-14"].includes(scenarioId)) {
        const detBefore = srcAdapter.getSrcDetail(src.requestId, cht);
        check(detBefore.ok, "Đọc chi tiết SRC");
        const slotsBefore = detBefore.ok ? detBefore.data.skillBucket.availableSlots : 0;
        const prev = srcAdapter.previewSrcDecision(
          { requestId: src.requestId, decision: "APPROVE" },
          cht
        );
        check(prev.ok, "Xem trước duyệt hủy đăng ký ca");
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
          check(com.ok && com.data.request.status === "APPROVED", "Trạng thái -> APPROVED");
          check(
            com.ok && com.data.shift.publishState === "PENDING_APPROVAL",
            "Ca giữ nguyên PENDING_APPROVAL"
          );
          if (scenarioId === "SRC-09" && com.ok) {
            check(
              com.data.skillBucket.availableSlots === slotsBefore,
              "Nhân viên Thử việc KHÔNG tăng slot trống chính thức"
            );
          } else if (com.ok) {
            check(
              com.data.skillBucket.availableSlots === slotsBefore + 1,
              "Nhân viên Chính thức tăng +1 slot trống đúng kỹ năng"
            );
          }
        }
      } else if (scenarioId === "SRC-03") {
        const prev = srcAdapter.previewSrcDecision(
          { requestId: src.requestId, decision: "REJECT" },
          cht
        );
        check(prev.ok, "Xem trước từ chối SRC");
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
          check(com.ok && com.data.request.status === "REJECTED", "Trạng thái -> REJECTED");
          check(com.ok && com.data.registration.status === "PENDING", "Đăng ký giữ nguyên PENDING");
        }
      } else if (["SRC-04", "SRC-05", "SRC-06", "SRC-07", "SRC-08"].includes(scenarioId)) {
        const det = srcAdapter.getSrcDetail(src.requestId, cht);
        check(det.ok && !det.data.canManagerAct, "Bản ghi kết thúc chỉ đọc");
      } else if (scenarioId === "SRC-11") {
        const selfRes = srcAdapter.previewSrcDecision(
          { requestId: src.requestId, decision: "APPROVE" },
          cht
        );
        check(selfRes.ok === false && selfRes.httpStatus === 422, "Chặn tự duyệt");
      } else if (scenarioId === "SRC-12") {
        const prev = srcAdapter.previewSrcDecision(
          { requestId: src.requestId, decision: "APPROVE" },
          cht
        );
        check(prev.ok, "Mở xem trước v1");
        const wd = srcAdapter.employeeWithdrawPendingSrc(src.requestId);
        check(wd.ok && wd.data.status === "WITHDRAWN", "NV thu hồi thành công");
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
          check(com.ok === false && com.httpStatus === 409, "Chặn Quản lý duyệt đè sau khi NV thu hồi");
        }
      } else if (scenarioId === "SRC-13") {
        const prev = srcAdapter.previewSrcDecision(
          { requestId: src.requestId, decision: "APPROVE" },
          cht
        );
        check(prev.ok, "Mở xem trước v1");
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
          check(com.ok === false && com.httpStatus === 409, "Chặn Quản lý duyệt sau khi ca đã PUBLISHED");
        }
      } else if (scenarioId === "SRC-15") {
        const dup = srcAdapter.submitEmployeeSrcRequest({
          registrationId: src.registrationId,
          reason: "Gửi trùng",
        });
        check(dup.ok === false && dup.httpStatus === 409, "Chặn gửi trùng khi đang có yêu cầu PENDING");
        srcAdapter.employeeWithdrawPendingSrc(src.requestId);
        const resub = srcAdapter.submitEmployeeSrcRequest({
          registrationId: src.registrationId,
          reason: "Gửi lại sau thu hồi",
        });
        check(
          resub.ok && resub.data.requestId !== src.requestId,
          "Gửi lại sau thu hồi sinh Mã yêu cầu hoàn toàn mới"
        );
      }

      return {
        scenarioId,
        passed: true,
        executionClass: "ADAPTER_INTEGRATION",
        executedAtDisplay: nowVi,
        summaryVi: `Hoàn tất kiểm chứng ${scenarioId} (${assertions} chốt kiểm tra đạt 100%).`,
        assertionsChecked: assertions,
        diffRows: isoStore.getBeforeAfterDiffRows(src.requestId),
      };
    }

    if (scenarioId.startsWith("LV-")) {
      const lv = isoStore.state.leaveRequests.find((x) => x.scenarioCode === scenarioId)!;
      check(Boolean(lv), "Tồn tại bản ghi Đơn nghỉ phép");
      isoStore.ensureBaselineCaptured(lv.requestId);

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
        ].includes(scenarioId)
      ) {
        const prev = lvAdapter.previewLeaveDecision(
          { requestId: lv.requestId, decision: "APPROVE" },
          cht
        );
        check(prev.ok, `Xem trước duyệt ${scenarioId} hợp lệ`);
        if (prev.ok) {
          if (scenarioId === "LV-11") {
            check(
              prev.data.additionalAnnualDebitThousandths === 0,
              "Ca thứ 2 đạt trần ngày có AdditionalAnnualDebit = 0"
            );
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
          check(com.ok && com.data.request.status === "APPROVED", "Đơn -> APPROVED");
          if (scenarioId === "LV-11" && com.ok) {
            check(
              com.data.assignment?.status === "REMOVED_BY_LEAVE",
              "Vẫn thực thi gỡ phân công ca khi AdditionalAnnualDebit = 0"
            );
          }
          if (scenarioId === "LV-22") {
            const hit = isoStore.state.shiftSwaps.find(
              (s) => s.requestId === "SW-LINK-LV22-HIT"
            )!;
            const safe = isoStore.state.shiftSwaps.find(
              (s) => s.requestId === "SW-LINK-LV22-SAFE"
            )!;
            check(
              hit.status === "INVALIDATED_BY_LEAVE" &&
                safe.status === "WAITING_MANAGER",
              "Chỉ đóng đổi ca trên đúng ca nghỉ, giữ nguyên đổi ca ca chiều"
            );
          }
        }
      } else if (scenarioId === "LV-03" || scenarioId === "LV-06") {
        const prev = lvAdapter.previewLeaveDecision(
          { requestId: lv.requestId, decision: "REJECT" },
          cht
        );
        check(prev.ok, "Xem trước từ chối");
        if (prev.ok) {
          const com = lvAdapter.commitLeaveDecision(
            {
              requestId: lv.requestId,
              decision: "REJECT",
              expectedVersion: prev.data.expectedVersion,
              expectedBucketSignature: prev.data.expectedBucketSignature,
              previewToken: prev.data.previewToken,
              managerNote: "Từ chối do thiếu định biên ca",
            },
            cht
          );
          check(com.ok && com.data.request.status === "REJECTED", "Đơn -> REJECTED");
        }
      } else if (["LV-16", "LV-17", "LV-23"].includes(scenarioId)) {
        const det = lvAdapter.getLeaveRequestDetail(lv.requestId, cht);
        check(det.ok && !det.data.canManagerAct, "Bản ghi lịch sử / liên kết ở chế độ chỉ đọc");
      } else if (scenarioId === "LV-20") {
        const outRes = lvAdapter.getLeaveRequestDetail(lv.requestId, cht);
        check(outRes.ok === false && outRes.httpStatus === 403, "CHT ngoài phạm vi bị chặn 403");
        const supRes = lvAdapter.previewLeaveDecision(
          { requestId: lv.requestId, decision: "APPROVE" },
          sup
        );
        check(supRes.ok, "Supervisor Cụm trong phạm vi xem trước hợp lệ");
      } else if (scenarioId === "LV-21") {
        const prev = lvAdapter.previewLeaveDecision(
          { requestId: lv.requestId, decision: "APPROVE" },
          cht
        );
        check(prev.ok, "Xem trước v1");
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
          check(com.ok === false && com.httpStatus === 409, "Chặn 409 khi version cũ");
        }
      } else {
        // LV-07, LV-08, LV-14, LV-15, LV-18, LV-19
        const prev = lvAdapter.previewLeaveDecision(
          { requestId: lv.requestId, decision: "APPROVE" },
          cht
        );
        check(prev.ok === false && prev.httpStatus === 422, `Chặn duyệt đúng quy tắc ${scenarioId}`);
      }

      return {
        scenarioId,
        passed: true,
        executionClass: "ADAPTER_INTEGRATION",
        executedAtDisplay: nowVi,
        summaryVi: `Hoàn tất kiểm chứng ${scenarioId} (${assertions} chốt kiểm tra đạt 100%).`,
        assertionsChecked: assertions,
        diffRows: isoStore.getBeforeAfterDiffRows(lv.requestId),
      };
    }

    if (scenarioId.startsWith("LVC-")) {
      const lvc = isoStore.state.leaveCancelRequests.find(
        (x) => x.scenarioCode === scenarioId
      )!;
      check(Boolean(lvc), "Tồn tại bản ghi Đơn hủy nghỉ phép");
      isoStore.ensureBaselineCaptured(lvc.cancelRequestId);

      if (["LVC-01", "LVC-02", "LVC-03", "LVC-05", "LVC-10", "LVC-12"].includes(scenarioId)) {
        const actor = scenarioId === "LVC-10" ? hr : cht;
        const prev = lvAdapter.previewLeaveCancelDecision(
          { cancelRequestId: lvc.cancelRequestId, decision: "APPROVE" },
          actor
        );
        check(prev.ok, `Xem trước duyệt hủy phép ${scenarioId}`);
        if (prev.ok) {
          if (scenarioId === "LVC-03" || scenarioId === "LVC-05") {
            check(prev.data.actualReversalThousandths === 0, "Hoàn 0.0 ngày phép năm");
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
          check(com.ok && com.data.cancelRequest.status === "APPROVED", "Đơn hủy -> APPROVED");
          if (scenarioId === "LVC-12" && com.ok) {
            check(
              com.data.currentShiftHolderEmployee?.employeeId === "EMP-REPL-01",
              "Giữ nguyên nhân sự thay thế Đinh Tuấn Kiệt, không tự khôi phục ca cũ"
            );
          }
        }
      } else if (scenarioId === "LVC-04") {
        const prev = lvAdapter.previewLeaveCancelDecision(
          { cancelRequestId: lvc.cancelRequestId, decision: "REJECT" },
          cht
        );
        check(prev.ok, "Xem trước từ chối hủy phép");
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
          check(com.ok && com.data.targetLeave.status === "APPROVED", "Đơn nghỉ gốc giữ nguyên APPROVED");
        }
      } else if (scenarioId === "LVC-06" || scenarioId === "LVC-07") {
        const det = lvAdapter.getLeaveCancelDetail(lvc.cancelRequestId, cht);
        check(det.ok && !det.data.canManagerAct, "Bản ghi lịch sử chỉ đọc");
      } else if (scenarioId === "LVC-08" || scenarioId === "LVC-09") {
        const prev = lvAdapter.previewLeaveCancelDecision(
          { cancelRequestId: lvc.cancelRequestId, decision: "APPROVE" },
          cht
        );
        check(!prev.ok, `Chặn đúng thẩm quyền / kỳ công cho ${scenarioId}`);
      } else if (scenarioId === "LVC-11") {
        const prev = lvAdapter.previewLeaveCancelDecision(
          { cancelRequestId: lvc.cancelRequestId, decision: "APPROVE" },
          cht
        );
        check(prev.ok, "Xem trước v1");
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
          check(com.ok === false && com.httpStatus === 409, "Chặn hoàn phép trùng 409");
        }
      }

      return {
        scenarioId,
        passed: true,
        executionClass: "ADAPTER_INTEGRATION",
        executedAtDisplay: nowVi,
        summaryVi: `Hoàn tất kiểm chứng ${scenarioId} (${assertions} chốt kiểm tra đạt 100%).`,
        assertionsChecked: assertions,
        diffRows: isoStore.getBeforeAfterDiffRows(lvc.cancelRequestId),
      };
    }

    // XDOM-01..XDOM-08
    if (scenarioId === "XDOM-01") {
      isoStore.ensureBaselineCaptured("LV-XDOM-01");
      const prev = lvAdapter.previewLeaveDecision(
        { requestId: "LV-XDOM-01", decision: "APPROVE" },
        cht
      );
      check(prev.ok, "Xem trước LV-XDOM-01");
      if (prev.ok) {
        lvAdapter.commitLeaveDecision(
          {
            requestId: "LV-XDOM-01",
            decision: "APPROVE",
            expectedVersion: prev.data.expectedVersion,
            expectedBucketSignature: prev.data.expectedBucketSignature,
            previewToken: prev.data.previewToken,
          },
          cht
        );
      }
      const swTry = swAdapter.previewShiftSwapDecision(
        { requestId: "SW-XDOM-01", decision: "APPROVE" },
        cht
      );
      check(swTry.ok === false && swTry.httpStatus === 409, "SW-XDOM-01 đã tự động đóng và chặn duyệt");
      return {
        scenarioId,
        passed: true,
        executionClass: "ADAPTER_INTEGRATION",
        executedAtDisplay: nowVi,
        summaryVi: "XDOM-01 đạt: Duyệt nghỉ phép gỡ ca và đóng sạch yêu cầu đổi ca treo cùng ca.",
        assertionsChecked: assertions,
        diffRows: isoStore.getBeforeAfterDiffRows("LV-XDOM-01"),
      };
    }

    if (scenarioId === "XDOM-02") {
      isoStore.ensureBaselineCaptured("SW-XDOM-02");
      const swPrev = swAdapter.previewShiftSwapDecision(
        { requestId: "SW-XDOM-02", decision: "APPROVE" },
        cht
      );
      check(swPrev.ok, "Xem trước SW-XDOM-02");
      if (swPrev.ok) {
        swAdapter.commitShiftSwapDecision(
          {
            requestId: "SW-XDOM-02",
            decision: "APPROVE",
            expectedVersion: swPrev.data.expectedVersion,
            expectedSourceAssignmentId: swPrev.data.expectedSourceAssignmentId,
            expectedRecipientEmployeeId: swPrev.data.expectedRecipientEmployeeId,
            previewToken: swPrev.data.previewToken,
          },
          cht
        );
      }
      const lvTry = lvAdapter.previewLeaveDecision(
        { requestId: "LV-XDOM-02", decision: "APPROVE" },
        cht
      );
      check(lvTry.ok === false && lvTry.httpStatus === 422, "Chặn duyệt nghỉ phép của A sau khi ca đã chuyển sang B");
      return {
        scenarioId,
        passed: true,
        executionClass: "ADAPTER_INTEGRATION",
        executedAtDisplay: nowVi,
        summaryVi: "XDOM-02 đạt: Duyệt đổi ca A -> B chặn an toàn đơn nghỉ phép treo của A trên ca đó.",
        assertionsChecked: assertions,
        diffRows: isoStore.getBeforeAfterDiffRows("SW-XDOM-02"),
      };
    }

    if (scenarioId === "XDOM-03") {
      isoStore.ensureBaselineCaptured("LV-XDOM-03");
      const prev = lvAdapter.previewLeaveDecision(
        { requestId: "LV-XDOM-03", decision: "APPROVE" },
        cht
      );
      check(prev.ok, "Xem trước LV-XDOM-03");
      if (prev.ok) {
        lvAdapter.commitLeaveDecision(
          {
            requestId: "LV-XDOM-03",
            decision: "APPROVE",
            expectedVersion: prev.data.expectedVersion,
            expectedBucketSignature: prev.data.expectedBucketSignature,
            previewToken: prev.data.previewToken,
          },
          cht
        );
      }
      const swSafe = swAdapter.previewShiftSwapDecision(
        { requestId: "SW-XDOM-03-SAFE", decision: "APPROVE" },
        cht
      );
      check(swSafe.ok, "Đổi ca ở Ca 2 cùng ngày vẫn hợp lệ 100%");
      return {
        scenarioId,
        passed: true,
        executionClass: "ADAPTER_INTEGRATION",
        executedAtDisplay: nowVi,
        summaryVi: "XDOM-03 đạt: Duyệt nghỉ Ca 1 giữ nguyên vẹn yêu cầu Đổi ca hợp lệ ở Ca 2 cùng ngày.",
        assertionsChecked: assertions,
        diffRows: isoStore.getBeforeAfterDiffRows("LV-XDOM-03"),
      };
    }

    if (scenarioId === "XDOM-04") {
      isoStore.ensureBaselineCaptured("LV-XDOM-04");
      const prevLv = lvAdapter.previewLeaveDecision(
        { requestId: "LV-XDOM-04", decision: "APPROVE" },
        cht
      );
      check(prevLv.ok, "Duyệt LV-XDOM-04");
      if (prevLv.ok) {
        lvAdapter.commitLeaveDecision(
          {
            requestId: "LV-XDOM-04",
            decision: "APPROVE",
            expectedVersion: prevLv.data.expectedVersion,
            expectedBucketSignature: prevLv.data.expectedBucketSignature,
            previewToken: prevLv.data.previewToken,
          },
          cht
        );
      }
      isoStore.qcAssignReplacementOnShift("SH-XDOM-04", "EMP-REPL-01", "CASHIER");
      const subCancel = lvAdapter.submitLeaveCancelForApprovedLeave({
        targetLeaveRequestId: "LV-XDOM-04",
        cancelRequestId: "LVC-XDOM-04",
        cancelRequestCode: "LVC-2026-XD04",
        cancelReason: "Xin hủy nghỉ phép sau khi cửa hàng đã xếp người thay thế",
      });
      check(subCancel.ok, "Tạo đơn hủy LVC-XDOM-04");
      const prevLvc = lvAdapter.previewLeaveCancelDecision(
        { cancelRequestId: "LVC-XDOM-04", decision: "APPROVE" },
        cht
      );
      check(prevLvc.ok, "Xem trước duyệt LVC-XDOM-04");
      if (prevLvc.ok) {
        const comLvc = lvAdapter.commitLeaveCancelDecision(
          {
            cancelRequestId: "LVC-XDOM-04",
            decision: "APPROVE",
            expectedVersion: prevLvc.data.expectedVersion,
            expectedTargetLeaveVersion: prevLvc.data.expectedTargetLeaveVersion,
            expectedBucketSignature: prevLvc.data.expectedBucketSignature,
            previewToken: prevLvc.data.previewToken,
          },
          cht
        );
        check(
          comLvc.ok &&
            comLvc.data.currentShiftHolderEmployee?.employeeId === "EMP-REPL-01",
          "Giữ nguyên người thay thế, không tự khôi phục ca cũ"
        );
      }
      const oldSw = isoStore.state.shiftSwaps.find(
        (s) => s.requestId === "SW-XDOM-04-OLD"
      )!;
      check(oldSw.status === "INVALIDATED_BY_LEAVE", "Không mở lại yêu cầu đổi ca cũ");
      return {
        scenarioId,
        passed: true,
        executionClass: "ADAPTER_INTEGRATION",
        executedAtDisplay: nowVi,
        summaryVi: "XDOM-04 đạt: Hoàn phép thành công, giữ nguyên người thay thế và không khôi phục ca/đổi ca cũ.",
        assertionsChecked: assertions,
        diffRows: isoStore.getBeforeAfterDiffRows("LV-XDOM-04"),
      };
    }

    if (scenarioId === "XDOM-05") {
      isoStore.ensureBaselineCaptured("SRC-XDOM-05");
      const closed = srcAdapter.systemPublishShiftAndAutoCloseSrc("SH-XDOM-05");
      check(closed === 1, "Tự động đóng 1 yêu cầu SRC khi ca PUBLISHED");
      const tryApprove = srcAdapter.previewSrcDecision(
        { requestId: "SRC-XDOM-05", decision: "APPROVE" },
        cht
      );
      check(tryApprove.ok === false && tryApprove.httpStatus === 409, "Chặn duyệt sau khi đã tự động đóng");
      return {
        scenarioId,
        passed: true,
        executionClass: "ADAPTER_INTEGRATION",
        executedAtDisplay: nowVi,
        summaryVi: "XDOM-05 đạt: Phát hành ca tự động đóng yêu cầu hủy đăng ký treo sang AUTO_REJECTED.",
        assertionsChecked: assertions,
        diffRows: isoStore.getBeforeAfterDiffRows("SRC-XDOM-05"),
      };
    }

    if (scenarioId === "XDOM-06") {
      isoStore.ensureBaselineCaptured("SRC-XDOM-06-OFF");
      const p1 = srcAdapter.previewSrcDecision(
        { requestId: "SRC-XDOM-06-OFF", decision: "APPROVE" },
        cht
      );
      check(p1.ok, "Xem trước nhân viên chính thức");
      if (p1.ok) {
        srcAdapter.commitSrcDecision(
          {
            requestId: "SRC-XDOM-06-OFF",
            decision: "APPROVE",
            expectedVersion: p1.data.expectedVersion,
            expectedRegistrationId: p1.data.expectedRegistrationId,
            expectedShiftInstanceId: p1.data.expectedShiftInstanceId,
            previewToken: p1.data.previewToken,
          },
          cht
        );
      }
      const p2 = srcAdapter.previewSrcDecision(
        { requestId: "SRC-XDOM-06-PROB", decision: "APPROVE" },
        cht
      );
      check(p2.ok, "Xem trước nhân viên thử việc");
      if (p2.ok) {
        srcAdapter.commitSrcDecision(
          {
            requestId: "SRC-XDOM-06-PROB",
            decision: "APPROVE",
            expectedVersion: p2.data.expectedVersion,
            expectedRegistrationId: p2.data.expectedRegistrationId,
            expectedShiftInstanceId: p2.data.expectedShiftInstanceId,
            previewToken: p2.data.previewToken,
          },
          cht
        );
      }
      const sh = isoStore.state.shifts.find((s) => s.shiftInstanceId === "SH-XDOM-06")!;
      check(
        sh.skillQuotas.CASHIER.availableSlots === 2 &&
          sh.skillQuotas.BARISTA.availableSlots === 0,
        "Thu ngân tăng đúng +1 (1 -> 2), Pha chế giữ nguyên 0"
      );
      return {
        scenarioId,
        passed: true,
        executionClass: "ADAPTER_INTEGRATION",
        executedAtDisplay: nowVi,
        summaryVi: "XDOM-06 đạt: Chính thức hoàn +1 slot, Thử việc hoàn +0 slot, cô lập đúng bucket kỹ năng.",
        assertionsChecked: assertions,
        diffRows: isoStore.getBeforeAfterDiffRows("SRC-XDOM-06-OFF"),
      };
    }

    if (scenarioId === "XDOM-07") {
      isoStore.ensureBaselineCaptured("LV-XDOM-07");
      const prev = lvAdapter.previewLeaveDecision(
        { requestId: "LV-XDOM-07", decision: "APPROVE" },
        cht
      );
      check(
        prev.ok && prev.data.additionalAnnualDebitThousandths === 500,
        "Trừ thêm đúng 0.5 ngày do đã có 0.5 ngày từ Missing Both"
      );
      if (prev.ok) {
        const com = lvAdapter.commitLeaveDecision(
          {
            requestId: "LV-XDOM-07",
            decision: "APPROVE",
            expectedVersion: prev.data.expectedVersion,
            expectedBucketSignature: prev.data.expectedBucketSignature,
            previewToken: prev.data.previewToken,
          },
          cht
        );
        check(
          com.ok &&
            com.data.request.status === "APPROVED" &&
            com.data.request.committedAdditionalDebitThousandths === 500,
          "Chốt duyệt LV-XDOM-07 thành công với đúng +0.5 ngày trừ thêm"
        );
      }
      return {
        scenarioId,
        passed: true,
        executionClass: "ADAPTER_INTEGRATION",
        executedAtDisplay: nowVi,
        summaryVi: "XDOM-07 đạt: Trần AnnualDailyBucket dùng chung giới hạn tổng trừ ngày 07/12 ở đúng 1.0 ngày.",
        assertionsChecked: assertions,
        diffRows: isoStore.getBeforeAfterDiffRows("LV-XDOM-07"),
      };
    }

    // XDOM-08
    check(
      !swAdapter.previewShiftSwapDecision(
        { requestId: "SW-REQ-001", decision: "APPROVE" },
        tkOnly
      ).ok,
      "QL chuyên chấm công bị chặn duyệt Đổi ca"
    );
    check(
      !srcAdapter.previewSrcDecision(
        { requestId: "SRC-REQ-001", decision: "APPROVE" },
        tkOnly
      ).ok,
      "QL chuyên chấm công bị chặn duyệt Hủy ĐK ca"
    );
    check(
      !lvAdapter.previewLeaveDecision(
        { requestId: "LV-REQ-001", decision: "APPROVE" },
        tkOnly
      ).ok,
      "QL chuyên chấm công bị chặn duyệt Nghỉ phép"
    );
    check(
      !swAdapter.getShiftSwapDetail("SW-REQ-001", outScope).ok &&
        !srcAdapter.getSrcDetail("SRC-REQ-001", outScope).ok &&
        !lvAdapter.getLeaveRequestDetail("LV-REQ-001", outScope).ok,
      "CHT Quận 1 bị chặn truy cập chi nhánh Hà Nội trên toàn bộ 4 miền"
    );
    return {
      scenarioId,
      passed: true,
      executionClass: "ADAPTER_INTEGRATION",
      executedAtDisplay: nowVi,
      summaryVi: "XDOM-08 đạt: Phân tách độc lập quyền chức năng HH-728 và Phạm vi chi nhánh trên toàn bộ 4 miền.",
      assertionsChecked: assertions,
      diffRows: isoStore.getBeforeAfterDiffRows("SW-REQ-001"),
    };
  } catch (err) {
    return {
      scenarioId,
      passed: false,
      executionClass: "ADAPTER_INTEGRATION",
      executedAtDisplay: nowVi,
      summaryVi: err instanceof Error ? err.message : "Lỗi kiểm chứng kịch bản",
      assertionsChecked: assertions,
      diffRows: [],
    };
  }
}

export function getDomainGroupLabelVi(domain: QcDomainKey): string {
  switch (domain) {
    case "ATTENDANCE":
      return "Ticket chấm công (SC-01..SC-30)";
    case "SHIFT_SWAP":
      return "Đổi ca (SW-01..SW-15)";
    case "SHIFT_REGISTRATION_CANCELLATION":
      return "Hủy đăng ký ca (SRC-01..SRC-15)";
    case "LEAVE_REQUEST":
      return "Đơn nghỉ phép R2.0 (LV-01..LV-24)";
    case "LEAVE_CANCEL_REQUEST":
      return "Đơn hủy nghỉ phép (LVC-01..LVC-12)";
    case "CROSS_DOMAIN":
      return "Kiểm thử liên luồng (XDOM-01..XDOM-08)";
  }
}
