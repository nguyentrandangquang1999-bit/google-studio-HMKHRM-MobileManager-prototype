/**
 * HMK HRM Mobile — Isolated Attendance Scenario QC Verification Helper (R1.2.3.1 FIX-04)
 *
 * Executes real, isolated business transitions, guard validations, and historical
 * terminal immutability checks across all 30 canonical Attendance Ticket scenarios
 * (SC-01 through SC-30) using a fresh LocalDemoManagerTicketApprovalAdapter instance.
 *
 * CRITICAL ISOLATION INVARIANT:
 * - Never mutates the live singleton `managerTicketApprovalAdapter`.
 * - Never grants EXECUTABLE_FULL_PATH_PASS or EXPECTED_GUARD_PASS to a read-only detail load.
 * - Historical / terminal read-only scenarios (SC-13, SC-18, SC-19, SC-20, SC-21)
 *   explicitly verify domain readback invariants AND reject mutation attempts,
 *   classifying strictly as HISTORICAL_READ_ONLY_PASS.
 */

import { MANAGER_DEMO_PERSONAS } from "@/data/managerDemoTickets";
import { resolveEvidenceGateStatus } from "@/lib/managerPresentationLabels";
import { LocalDemoManagerTicketApprovalAdapter } from "@/services/managerTicketApprovalAdapter";
import type {
  QcBeforeAfterDiffRow,
  QcDeepAssertionResult,
  QcExecutionStatus,
  QcResultClassification,
} from "@/types/managerMultiDomainApproval";
import type {
  ManagerAttendanceTicket,
  ManagerDemoPersona,
} from "@/types/managerTicketApproval";

const HISTORICAL_READ_ONLY_SCENARIOS = new Set<string>([
  "SC-13",
  "SC-18",
  "SC-19",
  "SC-20",
  "SC-21",
]);

const EXPECTED_GUARD_SCENARIOS = new Set<string>([
  "SC-08",
  "SC-15",
  "SC-23",
  "SC-24",
  "SC-25",
  "SC-26",
  "SC-28",
  "SC-30",
]);

export function resolveAttendanceQcExecutionStatus(
  scenarioId: string
): QcExecutionStatus {
  if (HISTORICAL_READ_ONLY_SCENARIOS.has(scenarioId)) {
    return "EXECUTABLE_READ_ONLY_HISTORICAL";
  }
  if (EXPECTED_GUARD_SCENARIOS.has(scenarioId)) {
    return "EXECUTABLE_GUARD_OR_REJECT_PATH";
  }
  return "EXECUTABLE_HAPPY_PATH";
}

export interface AttendanceCanonicalQcSpec {
  scenarioId: string;
  businessObjectiveVi: string;
  expectedStateTransitionVi: string;
  expectedBusinessImpactVi: string;
  expectedGuardOrErrorCodeVi: string;
  expectedNonMutationsVi: string[];
  verificationScopeBoundaryVi: string;
  knownOpenIssuesOrContractNotesVi: string | null;
}

export const ATTENDANCE_SCENARIO_CANONICAL_SPECS: Readonly<
  Record<string, AttendanceCanonicalQcSpec>
> = {
  "SC-01": {
    scenarioId: "SC-01",
    businessObjectiveVi:
      "Phê duyệt giải trình Đi trễ (LATE_IN) hợp lệ ở trạng thái PENDING và bảo toàn tuyệt đối Raw Actual.",
    expectedStateTransitionVi: "PENDING -> APPROVED (APPROVE)",
    expectedBusinessImpactVi:
      "Miễn trừ sai lệch đi trễ theo giải trình hợp lệ; ghi thêm 1 mục lịch sử quyết định.",
    expectedGuardOrErrorCodeVi:
      "200 OK · APPROVE (Đi trễ hợp lệ, bảo toàn Raw Actual)",
    expectedNonMutationsVi: [
      "rawAttendanceFacts bất biến 100%",
      "Không tác động dữ liệu Đổi ca, Hủy ĐK ca hoặc Nghỉ phép",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng đầy đủ luồng Preview -> Commit trên adapter cô lập (Local Demo Adapter).",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-02": {
    scenarioId: "SC-02",
    businessObjectiveVi:
      "Từ chối riêng phần ngoại lệ Về sớm (REJECT_DEVIATION_ONLY) mà vẫn bảo toàn giờ công thực tế hợp lệ trong ca.",
    expectedStateTransitionVi: "PENDING -> REJECTED (REJECT_DEVIATION_ONLY)",
    expectedBusinessImpactVi:
      "Không miễn trừ phần về sớm; KHÔNG xóa toàn bộ công ca về 0 (finalShiftPayableZero = false).",
    expectedGuardOrErrorCodeVi:
      "200 OK · REJECT_DEVIATION_ONLY (bảo toàn công thực tế hợp lệ)",
    expectedNonMutationsVi: [
      "shiftPayableOverrideZero !== true; không xóa giờ công ca hợp lệ",
      "rawAttendanceFacts bất biến 100%",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng đầy đủ luồng Preview -> Commit REJECT_DEVIATION_ONLY trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-03": {
    scenarioId: "SC-03",
    businessObjectiveVi:
      "Thực thi Từ chối toàn bộ công ca (REJECT_FULL_TICKET) trên Ticket kết hợp Đi trễ + Về sớm với lý do bắt buộc và xác nhận xem trước tác động.",
    expectedStateTransitionVi: "PENDING -> REJECTED (REJECT_FULL_TICKET)",
    expectedBusinessImpactVi:
      "Chặn 422 khi thiếu lý do/xác nhận; khi xác nhận hợp lệ, công tính lương của ca về 0 phút (NON_PAYABLE).",
    expectedGuardOrErrorCodeVi:
      "200 OK · REJECT_FULL_TICKET (0 giờ tính công, bắt buộc xác nhận xem trước & lý do)",
    expectedNonMutationsVi: [
      "rawAttendanceFacts bất biến 100%",
      "Chỉ tác động bản ghi chấm công đích đã ràng buộc expectedAttendanceRecordId",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng cả chốt chặn 422 thiếu lý do lẫn luồng Preview -> Commit REJECT_FULL_TICKET trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-04": {
    scenarioId: "SC-04",
    businessObjectiveVi:
      "Phê duyệt Ticket Ra trễ / OT (LATE_OUT_OT) theo nguyên tắc All-or-None (chọn Có tính OT hoặc Không tính OT, không duyệt một phần số phút).",
    expectedStateTransitionVi: "PENDING -> APPROVED (APPROVE · otApproved = true)",
    expectedBusinessImpactVi:
      "Ghi nhận quyết định OT All-or-None (otApproved = true) với toàn bộ phần OT phát sinh hợp lệ.",
    expectedGuardOrErrorCodeVi:
      "200 OK · APPROVE OT All-or-None (requiresOtSelection = true, không nhập số phút một phần)",
    expectedNonMutationsVi: [
      "rawAttendanceFacts bất biến 100%",
      "Không phát sinh cơ chế APPROVE_PARTIAL OT ngoài FRS",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng đầy đủ yêu cầu requiresOtSelection + Preview -> Commit trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-05": {
    scenarioId: "SC-05",
    businessObjectiveVi:
      "Hợp thức hóa giờ chấm vào trên Ticket Thiếu chấm vào (MISSING_CHECK_IN) có bằng chứng hợp lệ mà không ghi đè Raw Actual (NULL).",
    expectedStateTransitionVi: "PENDING -> APPROVED (approvedInTime = 29/11/2026 08:05)",
    expectedBusinessImpactVi:
      "Chặn 422 nếu thiếu giờ vào; khi nhập hợp lệ, ghi approvedInTime riêng biệt và giữ rawActualInTime = NULL.",
    expectedGuardOrErrorCodeVi:
      "200 OK · APPROVE Thiếu chấm vào (ghi approvedInTime riêng, Raw Actual bất biến)",
    expectedNonMutationsVi: [
      "rawAttendanceFacts.rawActualInTime giữ nguyên NULL",
      "Không tự bịa số phút tính lương",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng chốt chặn 422 thiếu giờ vào và luồng Preview -> Commit trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-06": {
    scenarioId: "SC-06",
    businessObjectiveVi:
      "Hợp thức hóa giờ chấm ra trên Ticket Thiếu chấm ra (MISSING_CHECK_OUT) có bằng chứng hợp lệ mà không ghi đè Raw Actual.",
    expectedStateTransitionVi: "PENDING -> APPROVED (approvedOutTime = 29/11/2026 21:05)",
    expectedBusinessImpactVi:
      "Chặn 422 nếu thiếu giờ ra; khi nhập hợp lệ, ghi approvedOutTime riêng biệt và giữ rawActualOutTime = NULL.",
    expectedGuardOrErrorCodeVi:
      "200 OK · APPROVE Thiếu chấm ra (ghi approvedOutTime riêng, Raw Actual bất biến)",
    expectedNonMutationsVi: [
      "rawAttendanceFacts.rawActualOutTime giữ nguyên NULL",
      "Không ghi đè dữ liệu chấm công gốc",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng chốt chặn 422 thiếu giờ ra và luồng Preview -> Commit trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-07": {
    scenarioId: "SC-07",
    businessObjectiveVi:
      "Hợp thức hóa Ticket Thiếu chấm ra - Hệ thống tự đóng (MISSING_CHECK_OUT_SYSTEM_CLOSED) đúng nhãn nghiệp vụ chuẩn mà không lấy giờ tự đóng làm Raw Actual.",
    expectedStateTransitionVi: "PENDING -> APPROVED (approvedOutTime = 29/11/2026 15:08)",
    expectedBusinessImpactVi:
      "Hiển thị đúng nhãn 'Thiếu chấm ra - Hệ thống tự đóng'; ghi approvedOutTime theo quyết định Quản lý và giữ Raw Out bất biến.",
    expectedGuardOrErrorCodeVi:
      "200 OK · APPROVE Thiếu chấm ra - Hệ thống tự đóng (ghi approvedOutTime riêng)",
    expectedNonMutationsVi: [
      "rawAttendanceFacts giữ nguyên bất biến; không đồng nhất systemClosedAt với giờ chấm thực",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng nhãn nghiệp vụ, chốt chặn 422 thiếu giờ ra và luồng Preview -> Commit trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-08": {
    scenarioId: "SC-08",
    businessObjectiveVi:
      "Chốt chặn Evidence Gate trên Ticket Thiếu cả In & Out (MISSING_BOTH) khi không có bằng chứng hợp lệ: khóa Duyệt nhưng giữ độc lập quyền Từ chối sai lệch.",
    expectedStateTransitionVi: "PENDING -> PENDING (Bị chặn 422 khi thử APPROVE)",
    expectedBusinessImpactVi:
      "Khóa nút Duyệt (canApprove = false, 422 VALIDATION_ERROR) và bảo toàn độc lập nút Từ chối sai lệch (canRejectDeviationOnly = true).",
    expectedGuardOrErrorCodeVi:
      "422 VALIDATION_ERROR (Thiếu bằng chứng hợp lệ chặn Duyệt trên Missing Both)",
    expectedNonMutationsVi: [
      "Trạng thái PENDING, version và decisionHistory bất biến 100% sau khi chặn",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng chốt chặn Evidence Gate 422 và cách ly quyết định Từ chối trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-09": {
    scenarioId: "SC-09",
    businessObjectiveVi:
      "Hợp thức hóa Ticket Thiếu cả In & Out (MISSING_BOTH) khi có Evidence Exception hợp lệ bằng cách ghi nhận đồng thời giờ vào và giờ ra được duyệt.",
    expectedStateTransitionVi:
      "PENDING -> APPROVED (approvedInTime = 29/11/2026 08:02, approvedOutTime = 29/11/2026 15:05)",
    expectedBusinessImpactVi:
      "Chặn 422 khi thiếu cặp giờ duyệt; khi hợp lệ, phê duyệt hợp thức hóa cả Approved In và Approved Out và giữ Raw Actual bất biến.",
    expectedGuardOrErrorCodeVi:
      "200 OK · APPROVE Missing Both có Evidence Exception hợp lệ (hợp thức hóa Approved In & Out)",
    expectedNonMutationsVi: [
      "rawAttendanceFacts (In/Out = NULL) bất biến 100%",
      "Không tự động trừ phép năm trong bước hợp thức hóa Attendance Ticket SC-09 (cầu nối Missing-Both Annual Leave thuộc XDOM-07 / OPEN-BA-04)",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng chốt chặn 422 thiếu cặp giờ và luồng Preview -> Commit trên adapter cô lập; liên kết tham chiếu OPEN-BA-04 / XDOM-07.",
    knownOpenIssuesOrContractNotesVi:
      "Liên quan OPEN-BA-04 (Conflict C11) & XDOM-07: SC-09 trên Attendance là luồng hợp thức hóa giờ vào/ra khi có Evidence Exception; cầu nối 0.5 ngày phép năm ở backend thực thuộc OPEN-BA-05 (CONTRACT_PENDING).",
  },
  "SC-10": {
    scenarioId: "SC-10",
    businessObjectiveVi:
      "Hợp thức hóa Ticket Bảo mật GPS (SECURITY_GPS) bằng giờ vào được duyệt hợp lệ và bảo toàn dữ liệu chấm công gốc.",
    expectedStateTransitionVi: "PENDING -> APPROVED (approvedInTime = 30/11/2026 08:05)",
    expectedBusinessImpactVi:
      "Chặn 422 nếu thiếu giờ hợp thức hóa; tạo securityApprovePreview và chốt APPROVED cho vi phạm GPS.",
    expectedGuardOrErrorCodeVi:
      "200 OK · APPROVE Bảo mật GPS (hợp thức hóa giờ vào & bảo toàn Raw Actual)",
    expectedNonMutationsVi: ["rawAttendanceFacts bất biến 100%"],
    verificationScopeBoundaryVi:
      "Kiểm chứng chốt chặn 422 thiếu giờ và luồng Preview -> Commit trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-11": {
    scenarioId: "SC-11",
    businessObjectiveVi:
      "Hợp thức hóa Ticket Bảo mật Wi-Fi/MAC (SECURITY_WIFI) bằng giờ vào được duyệt hợp lệ (không phải kịch bản OT).",
    expectedStateTransitionVi: "PENDING -> APPROVED (approvedInTime = 30/11/2026 08:10)",
    expectedBusinessImpactVi:
      "Chặn 422 nếu thiếu giờ hợp thức hóa; tạo securityApprovePreview và chốt APPROVED cho vi phạm Wi-Fi/MAC.",
    expectedGuardOrErrorCodeVi:
      "200 OK · APPROVE Bảo mật Wi-Fi/MAC (hợp thức hóa giờ vào & bảo toàn Raw Actual)",
    expectedNonMutationsVi: ["rawAttendanceFacts bất biến 100%"],
    verificationScopeBoundaryVi:
      "Kiểm chứng chốt chặn 422 thiếu giờ và luồng Preview -> Commit trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-12": {
    scenarioId: "SC-12",
    businessObjectiveVi:
      "Hợp thức hóa Ticket Bảo mật Thiết bị (SECURITY_DEVICE) bằng giờ ra được duyệt hợp lệ (không phải kịch bản OT).",
    expectedStateTransitionVi: "PENDING -> APPROVED (approvedOutTime = 30/11/2026 15:04)",
    expectedBusinessImpactVi:
      "Chặn 422 nếu thiếu giờ hợp thức hóa; tạo securityApprovePreview và chốt APPROVED cho vi phạm Thiết bị.",
    expectedGuardOrErrorCodeVi:
      "200 OK · APPROVE Bảo mật Thiết bị (hợp thức hóa giờ ra & bảo toàn Raw Actual)",
    expectedNonMutationsVi: ["rawAttendanceFacts bất biến 100%"],
    verificationScopeBoundaryVi:
      "Kiểm chứng chốt chặn 422 thiếu giờ và luồng Preview -> Commit trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-13": {
    scenarioId: "SC-13",
    businessObjectiveVi:
      "Đối soát chỉ đọc Ticket Bảo mật Thiết bị lịch sử đã APPROVED (SECURITY_DEVICE) và chặn mọi nỗ lực ghi đè.",
    expectedStateTransitionVi: "APPROVED -> APPROVED (Chỉ đọc, chặn ghi đè 409/422)",
    expectedBusinessImpactVi:
      "Hiển thị đầy đủ ngữ cảnh SECURITY_DEVICE đã hợp lệ hóa; khóa nút Duyệt/Từ chối và chặn mutation.",
    expectedGuardOrErrorCodeVi:
      "Bản ghi lịch sử APPROVED (Bảo mật Thiết bị) chỉ đọc · Chặn ghi đè TERMINAL_TICKET",
    expectedNonMutationsVi: ["Toàn bộ snapshot bản ghi SC-13 bất biến 100%"],
    verificationScopeBoundaryVi:
      "Kiểm chứng đối soát bản ghi lịch sử chỉ đọc & chặn mutation trái phép (HISTORICAL_READ_ONLY_PASS).",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-14": {
    scenarioId: "SC-14",
    businessObjectiveVi:
      "Thực thi quy trình 2 bước Ca đột xuất (ADHOC_SHIFT): chặn duyệt tắt 1 bước cũ, Thiết lập khung ca chuẩn Bước 1 (0 ngoại lệ) rồi Duyệt cuối Bước 2.",
    expectedStateTransitionVi:
      "PENDING -> PENDING (Sau Bước 1, postHocEvaluation = 0 ngoại lệ) -> APPROVED (Bước 2, postAuditCompleted = true)",
    expectedBusinessImpactVi:
      "Chặn 422 đối với mã duyệt tắt cũ SETUP_AND_POST_AUDIT; hoàn tất 2 bước chuẩn và bảo toàn Raw Actual.",
    expectedGuardOrErrorCodeVi:
      "200 OK · Ca đột xuất 2 bước (Bước 1 Thiết lập ca -> Bước 2 Duyệt cuối, chặn duyệt tắt 1 bước)",
    expectedNonMutationsVi: [
      "rawAttendanceFacts bất biến 100%",
      "Không phê duyệt cuối trước khi có evaluationId/dependencyFingerprint Bước 1",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng đầy đủ chốt chặn 422 duyệt tắt, Bước 1 submitAdhocStep1Setup và Bước 2 commit APPROVE trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-15": {
    scenarioId: "SC-15",
    businessObjectiveVi:
      "Kiểm chứng Ca đột xuất chạm giờ ca chuẩn (ADHOC_STANDARD_OVERLAP) có EMBEDDED_MISSING_OUT: chặn duyệt tắt và bảo đảm systemClosedAt KHÔNG bao giờ tự thay thế Giờ ra chính thức.",
    expectedStateTransitionVi:
      "PENDING -> PENDING (Bước 1 xong nhưng khóa Duyệt cuối 422 khi EMBEDDED_MISSING_OUT bị từ chối / chưa hợp thức hóa)",
    expectedBusinessImpactVi:
      "Bảo vệ tuyệt đối nguyên tắc Option C: giờ tự đóng của hệ thống không thay thế Approved Out; ngăn chốt duyệt thiếu giờ ra hợp lệ.",
    expectedGuardOrErrorCodeVi:
      "422 VALIDATION_ERROR (Chặn bỏ qua Bước 1/Bước 2 & không lấy systemClosedAt thay giờ ra chính thức)",
    expectedNonMutationsVi: [
      "rawAttendanceFacts bất biến 100%",
      "Ticket không bị duyệt tắt thành APPROVED khi EMBEDDED_MISSING_OUT chưa được hợp thức hóa",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng chốt chặn duyệt tắt, Bước 1 Thiết lập ca và chặn 422 khi từ chối EMBEDDED_MISSING_OUT trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-16": {
    scenarioId: "SC-16",
    businessObjectiveVi:
      "Phê duyệt Ticket Di chuyển chỉ có thành phần Di chuyển thường (Normal Travel) theo cơ chế Claim-or-Zero kèm chữ ký previewDecisionSignature và khóa REJECT_FULL_TICKET.",
    expectedStateTransitionVi:
      "PENDING -> APPROVED (normalComponentDecision = APPROVED_CLAIMED)",
    expectedBusinessImpactVi:
      "Ghi nhận đúng số phút Normal Travel đã khai báo; khóa tuyệt đối REJECT_FULL_TICKET để không ảnh hưởng công ca tại 2 chi nhánh.",
    expectedGuardOrErrorCodeVi:
      "200 OK · APPROVE Di chuyển thường (Claim-or-Zero, khóa REJECT_FULL_TICKET)",
    expectedNonMutationsVi: [
      "Công ca gốc tại 2 chi nhánh và rawAttendanceFacts bất biến",
      "canRejectFullTicket = false",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng ràng buộc previewDecisionSignature và luồng Preview -> Commit Travel trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-17": {
    scenarioId: "SC-17",
    businessObjectiveVi:
      "Quyết định độc lập 2 thành phần trên Ticket Di chuyển: Normal Travel (APPROVED_CLAIMED) và Incident Exception (REJECTED_ZERO) theo cơ chế Claim-or-Zero mà KHÔNG tạo trạng thái PARTIALLY_APPROVED.",
    expectedStateTransitionVi:
      "PENDING -> APPROVED (Normal = APPROVED_CLAIMED, Incident = REJECTED_ZERO, không tạo PARTIALLY_APPROVED)",
    expectedBusinessImpactVi:
      "Tính tổng phút di chuyển được duyệt đúng bằng Normal Travel; trạng thái chuẩn vẫn là APPROVED; khóa REJECT_FULL_TICKET.",
    expectedGuardOrErrorCodeVi:
      "200 OK · APPROVED thành phần Di chuyển độc lập (Normal = Claimed, Incident = 0 phút; không có PARTIALLY_APPROVED)",
    expectedNonMutationsVi: [
      "Không phát sinh trạng thái PARTIALLY_APPROVED",
      "Công ca tại 2 chi nhánh không bị ảnh hưởng (canRejectFullTicket = false)",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng quyết định 2 thành phần độc lập Normal Travel vs Incident Exception kèm previewDecisionSignature trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-18": {
    scenarioId: "SC-18",
    businessObjectiveVi:
      "Đối soát chỉ đọc Ticket Di chuyển lịch sử đã APPROVED (Normal Travel 30 phút / Incident Exception 0 phút) mà không có trạng thái PARTIALLY_APPROVED.",
    expectedStateTransitionVi: "APPROVED -> APPROVED (Chỉ đọc, chặn ghi đè 409/422)",
    expectedBusinessImpactVi:
      "Đọc lại chính xác normalComponentDecision = APPROVED_CLAIMED (30 phút) và incidentComponentDecision = REJECTED_ZERO (0 phút).",
    expectedGuardOrErrorCodeVi:
      "Bản ghi lịch sử APPROVED (Di chuyển: Normal 30p / Incident 0p) chỉ đọc · Chặn ghi đè TERMINAL_TICKET",
    expectedNonMutationsVi: ["Toàn bộ snapshot SC-18 bất biến 100%"],
    verificationScopeBoundaryVi:
      "Kiểm chứng đối soát lịch sử chỉ đọc & chặn ghi đè trên adapter cô lập (HISTORICAL_READ_ONLY_PASS).",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-19": {
    scenarioId: "SC-19",
    businessObjectiveVi:
      "Đối soát chỉ đọc Ticket Đi trễ (LATE_IN) lịch sử đã APPROVED và chặn mọi thao tác ghi đè.",
    expectedStateTransitionVi: "APPROVED -> APPROVED (Chỉ đọc, chặn ghi đè 409/422)",
    expectedBusinessImpactVi:
      "Bảo toàn quyết định APPROVE đã chốt và lịch sử phê duyệt gốc.",
    expectedGuardOrErrorCodeVi:
      "Bản ghi lịch sử APPROVED (Đi trễ) chỉ đọc · Chặn ghi đè TERMINAL_TICKET",
    expectedNonMutationsVi: ["Toàn bộ snapshot SC-19 bất biến 100%"],
    verificationScopeBoundaryVi:
      "Kiểm chứng đối soát lịch sử chỉ đọc & chặn ghi đè (HISTORICAL_READ_ONLY_PASS).",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-20": {
    scenarioId: "SC-20",
    businessObjectiveVi:
      "Đối soát chỉ đọc Ticket Về sớm (EARLY_OUT) lịch sử đã REJECTED (từ chối phần ngoại lệ) và chặn mọi thao tác ghi đè.",
    expectedStateTransitionVi: "REJECTED -> REJECTED (Chỉ đọc, chặn ghi đè 409/422)",
    expectedBusinessImpactVi:
      "Bảo toàn quyết định REJECTED lịch sử cùng lý do từ chối đã lưu.",
    expectedGuardOrErrorCodeVi:
      "Bản ghi lịch sử REJECTED (Về sớm) chỉ đọc · Chặn ghi đè TERMINAL_TICKET",
    expectedNonMutationsVi: ["Toàn bộ snapshot SC-20 bất biến 100%"],
    verificationScopeBoundaryVi:
      "Kiểm chứng đối soát lịch sử chỉ đọc & chặn ghi đè (HISTORICAL_READ_ONLY_PASS).",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-21": {
    scenarioId: "SC-21",
    businessObjectiveVi:
      "Đối soát chỉ đọc Ticket Thiếu chấm vào tự hủy (CANCELLED · NEW_PUNCH_COMMITTED): bảo toàn creationAttendanceSnapshot.actualInAtCreation = NULL, giữ rawActualInTime = 08:40 và truy vết Ticket Đi trễ liên kết TK-20261126-021-LI (BD-SC21-01).",
    expectedStateTransitionVi: "CANCELLED -> CANCELLED (Chỉ đọc, chặn ghi đè 409/422)",
    expectedBusinessImpactVi:
      "Xác nhận bảo toàn Snapshot lúc tạo (NULL) tách biệt hoàn toàn với giờ chấm thực tế 08:40 và liên kết kiểm chứng danh tính sang TK-20261126-021-LI.",
    expectedGuardOrErrorCodeVi:
      "Bản ghi lịch sử CANCELLED (BD-SC21-01: Snapshot = NULL, Raw In = 08:40, Link TK-20261126-021-LI) · Chặn TERMINAL_TICKET",
    expectedNonMutationsVi: [
      "creationAttendanceSnapshot.actualInAtCreation giữ nguyên NULL",
      "rawAttendanceFacts.rawActualInTime giữ nguyên 08:40; toàn bộ snapshot SC-21 bất biến",
    ],
    verificationScopeBoundaryVi:
      "PHẠM VI KIỂM CHỨNG: Chỉ kiểm chứng đọc lại bản ghi lịch sử đã seed (Historical Fixture Readback & Terminal Immutability = HISTORICAL_READ_ONLY_PASS). Cơ chế Attendance Engine tự động hủy Ticket PENDING và sinh Ticket Đi trễ mới khi phát sinh cú chấm công thật thuộc tích hợp Runtime Attendance Engine (CONTRACT_PENDING / ngoài phạm vi adapter cục bộ).",
    knownOpenIssuesOrContractNotesVi:
      "Tách bạch trung thực: Đã kiểm chứng Historical Fixture Readback (BD-SC21-01) & chặn ghi đè; chưa kiểm chứng sự kiện Runtime Attendance Engine tự hủy trực tiếp trong ứng dụng di động này.",
  },
  "SC-22": {
    scenarioId: "SC-22",
    businessObjectiveVi:
      "Thực thi Từ chối toàn bộ công ca (REJECT_FULL_TICKET) trên Ticket Về sớm nghi ngờ rời vị trí không phép vượt ngưỡng, yêu cầu lý do bắt buộc & xác nhận bản xem trước tác động.",
    expectedStateTransitionVi: "PENDING -> REJECTED (REJECT_FULL_TICKET · 0 phút công ca)",
    expectedBusinessImpactVi:
      "Chặn 422 khi thiếu lý do/xác nhận xem trước; khi chốt hợp lệ, công ca về 0 phút (NON_PAYABLE) và bảo toàn Raw Actual.",
    expectedGuardOrErrorCodeVi:
      "200 OK · REJECT_FULL_TICKET (0 giờ tính công, bắt buộc xác nhận xem trước & lý do)",
    expectedNonMutationsVi: ["rawAttendanceFacts bất biến 100%"],
    verificationScopeBoundaryVi:
      "Kiểm chứng chốt chặn 422 thiếu lý do và luồng Preview -> Commit REJECT_FULL_TICKET trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-23": {
    scenarioId: "SC-23",
    businessObjectiveVi:
      "Kiểm chứng chốt chặn không cho phép REJECT_FULL_TICKET trên Ticket Di chuyển độc lập (Travel-only) nhằm bảo vệ nguyên vẹn công ca tại hai chi nhánh.",
    expectedStateTransitionVi: "PENDING -> PENDING (Chặn 422 REJECT_FULL_TICKET)",
    expectedBusinessImpactVi:
      "canRejectFullTicket = false; mọi nỗ lực commit REJECT_FULL_TICKET bị chặn 422 VALIDATION_ERROR với 0 biến đổi.",
    expectedGuardOrErrorCodeVi:
      "422 VALIDATION_ERROR (Ticket Di chuyển độc lập chặn REJECT_FULL_TICKET)",
    expectedNonMutationsVi: [
      "Ticket SC-23 và công ca tại hai chi nhánh bất biến 100%",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng chốt chặn 422 REJECT_FULL_TICKET và bất biến dữ liệu trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-24": {
    scenarioId: "SC-24",
    businessObjectiveVi:
      "Kiểm chứng rào chắn Phạm vi dữ liệu hiệu lực (Effective Data Scope): chặn CHT Hà Nội và OM Miền Bắc đọc hoặc duyệt Ticket thuộc HMK Quận 1.",
    expectedStateTransitionVi: "PENDING -> PENDING (Chặn 403 OUT_OF_DATA_SCOPE)",
    expectedBusinessImpactVi:
      "Cả đọc chi tiết lẫn ghi quyết định từ Quản lý ngoài phạm vi đều trả 403 OUT_OF_DATA_SCOPE; CHT Quận 1 vẫn đọc nguyên vẹn.",
    expectedGuardOrErrorCodeVi:
      "403 OUT_OF_DATA_SCOPE (Chặn Quản lý ngoài phạm vi chi nhánh Quận 1)",
    expectedNonMutationsVi: [
      "Ticket SC-24 giữ nguyên PENDING@v1 cho Quản lý hợp lệ của Quận 1",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng phạm vi dữ liệu đa persona trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-25": {
    scenarioId: "SC-25",
    businessObjectiveVi:
      "Kiểm chứng chốt chặn Kỳ công đã khóa sổ (LOCKED): khóa cả duyệt thường lẫn Hoàn tác có kiểm soát và trả 423 PAYROLL_PERIOD_LOCKED.",
    expectedStateTransitionVi: "PENDING -> PENDING (Chặn 423 PAYROLL_PERIOD_LOCKED)",
    expectedBusinessImpactVi:
      "canApprove = false, canControlledCorrection = false; chặn mọi ghi nhận với mã 423 PAYROLL_PERIOD_LOCKED.",
    expectedGuardOrErrorCodeVi:
      "423 PAYROLL_PERIOD_LOCKED (Chặn mọi ghi nhận khi Kỳ công đã khóa sổ)",
    expectedNonMutationsVi: ["Toàn bộ dữ liệu kỳ lương đã khóa sổ bất biến 100%"],
    verificationScopeBoundaryVi:
      "Kiểm chứng chốt chặn 423 PAYROLL_PERIOD_LOCKED trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-26": {
    scenarioId: "SC-26",
    businessObjectiveVi:
      "Kiểm chứng chốt chặn xung đột phiên bản đồng thời (Stale Version): trả 409 STALE_TICKET_CONFLICT kèm latestTicket mới nhất mà không ghi đè chồng lấn.",
    expectedStateTransitionVi:
      "PENDING (v1 cũ trên thiết bị) -> Chặn 409 & đồng bộ latestTicket APPROVED",
    expectedBusinessImpactVi:
      "Ngăn ghi đè quyết định đã xử lý bởi phiên khác và trả về trạng thái mới nhất để UI đồng bộ an toàn.",
    expectedGuardOrErrorCodeVi:
      "409 STALE_TICKET_CONFLICT (Chặn xung đột phiên bản cũ & trả trạng thái mới nhất)",
    expectedNonMutationsVi: [
      "Không ghi đè chồng lấn lên quyết định APPROVED mới nhất",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng optimistic version conflict 409 trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-27": {
    scenarioId: "SC-27",
    businessObjectiveVi:
      "Thực thi Hoàn tác / Điều chỉnh có kiểm soát (Controlled Correction) hợp lệ trên Ticket Về sớm (REJECTED -> APPROVED) kèm Before/After Audit Snapshot.",
    expectedStateTransitionVi: "REJECTED -> APPROVED (CONTROLLED_CORRECTION)",
    expectedBusinessImpactVi:
      "Quản lý Chỉ xem bị khóa quyền; CHT hợp lệ chuyển REJECTED -> APPROVED và ghi đầy đủ beforeSnapshot/afterSnapshot vào decisionHistory.",
    expectedGuardOrErrorCodeVi:
      "200 OK · CONTROLLED_CORRECTION (REJECTED -> APPROVED kèm Before/After Audit)",
    expectedNonMutationsVi: ["rawAttendanceFacts bất biến 100%"],
    verificationScopeBoundaryVi:
      "Kiểm chứng phân quyền Chỉ xem vs CHT và luồng Preview -> Commit Controlled Correction trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-28": {
    scenarioId: "SC-28",
    businessObjectiveVi:
      "Kiểm chứng chốt chặn Hoàn tác có kiểm soát trên hồ sơ OT lịch sử đã chốt chuyển Nhân sự (APPROVED · LATE_OUT_OT): khóa quyền trên cả Chỉ xem lẫn OM và bảo toàn snapshot OT.",
    expectedStateTransitionVi: "APPROVED -> APPROVED (Chặn 403/422 Controlled Correction)",
    expectedBusinessImpactVi:
      "canControlledCorrection = false cho cả Quản lý Chỉ xem và OM; chặn mọi thao tác đảo ngược quyết định OT lịch sử.",
    expectedGuardOrErrorCodeVi:
      "403/422 Chặn Hoàn tác có kiểm soát trên hồ sơ OT lịch sử đã chuyển Nhân sự",
    expectedNonMutationsVi: ["Toàn bộ snapshot hồ sơ OT lịch sử SC-28 bất biến 100%"],
    verificationScopeBoundaryVi:
      "Kiểm chứng chốt chặn quyền & điều kiện Controlled Correction trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-29": {
    scenarioId: "SC-29",
    businessObjectiveVi:
      "Hợp thức hóa Ticket Thiếu chấm vào (MISSING_CHECK_IN) có nhúng ngữ cảnh ngưỡng No-show (No_Show_Threshold = 30 phút) mà KHÔNG tạo loại Ticket No-show riêng và không liên quan OT.",
    expectedStateTransitionVi: "PENDING -> APPROVED (approvedInTime = 30/11/2026 08:16)",
    expectedBusinessImpactVi:
      "Xác nhận violationType vẫn là MISSING_CHECK_IN với noShowThresholdContext.thresholdMinutes = 30; hợp thức hóa giờ vào và giữ Raw Actual bất biến.",
    expectedGuardOrErrorCodeVi:
      "200 OK · APPROVE Thiếu chấm vào có ngữ cảnh No_Show_Threshold (30p, không tạo Ticket NO_SHOW riêng)",
    expectedNonMutationsVi: [
      "rawAttendanceFacts.rawActualInTime giữ nguyên NULL",
      "Không phát sinh loại Ticket NO_SHOW độc lập",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng ngữ cảnh No_Show_Threshold, chốt chặn 422 thiếu giờ vào và luồng Preview -> Commit trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
  "SC-30": {
    scenarioId: "SC-30",
    businessObjectiveVi:
      "Kiểm chứng cô lập quyết định khi bằng chứng không khả dụng / lỗi xác thực trên Ticket Thiếu chấm ra (MISSING_CHECK_OUT): chặn Duyệt 422 nhưng giữ độc lập thao tác Từ chối sai lệch.",
    expectedStateTransitionVi:
      "PENDING -> PENDING (Chặn 422 khi thử APPROVE; canRejectDeviationOnly = true)",
    expectedBusinessImpactVi:
      "Evidence Gate khóa Duyệt (canApprove = false, 422 VALIDATION_ERROR) khi tệp bằng chứng lỗi, đồng thời cho phép Quản lý Từ chối phần sai lệch độc lập.",
    expectedGuardOrErrorCodeVi:
      "422 VALIDATION_ERROR (Tệp bằng chứng lỗi chặn Duyệt, giữ độc lập luồng Từ chối sai lệch)",
    expectedNonMutationsVi: [
      "Trạng thái PENDING, version và decisionHistory bất biến 100% sau khi chặn Duyệt",
    ],
    verificationScopeBoundaryVi:
      "Kiểm chứng Evidence Gate 422 và cách ly hành động Từ chối sai lệch trên adapter cô lập.",
    knownOpenIssuesOrContractNotesVi: null,
  },
};

export function resolveAttendanceQcCanonicalSpec(
  scenarioId: string
): AttendanceCanonicalQcSpec | undefined {
  return ATTENDANCE_SCENARIO_CANONICAL_SPECS[scenarioId];
}

export function resolveAttendanceQcExpectedGuardLabelVi(
  scenarioId: string
): string {
  return (
    ATTENDANCE_SCENARIO_CANONICAL_SPECS[scenarioId]?.expectedGuardOrErrorCodeVi ??
    "200 OK · Phê duyệt hợp lệ & bảo toàn dữ liệu chấm công thô (Raw Actual)"
  );
}

export interface AttendanceIsolatedVerificationOutput {
  resultClassification: QcResultClassification;
  summaryVi: string;
  diffRows: QcBeforeAfterDiffRow[];
  executedRealTransitionOrGuardProof: boolean;
}

export function executeIsolatedAttendanceScenarioVerification(params: {
  scenarioId: string;
  rawAttTicket: ManagerAttendanceTicket;
  assertDeep: (
    category: QcDeepAssertionResult["category"],
    labelVi: string,
    expectedVi: string,
    actualVi: string,
    passed: boolean
  ) => void;
}): AttendanceIsolatedVerificationOutput {
  const { scenarioId, rawAttTicket, assertDeep } = params;
  const attAdapter = new LocalDemoManagerTicketApprovalAdapter();

  const cht = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-cht-nt")!;
  const sup = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-sup-hn")!;
  const om = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-om-north")!;
  const readOnly = MANAGER_DEMO_PERSONAS.find((p) => p.id === "mgr-readonly")!;
  const outScopeQ1 = MANAGER_DEMO_PERSONAS.find(
    (p) => p.id === "mgr-out-of-scope"
  )!;

  const resolveInScopeActor = (branchId: string): ManagerDemoPersona => {
    if (branchId === "br-q1") return outScopeQ1;
    if (branchId === "br-hp") return om;
    if (branchId === "br-hd") return sup;
    return cht;
  };

  const actor = resolveInScopeActor(rawAttTicket.employee.branchId);

  const makeTicketDiff = (
    beforeStatus: string,
    afterStatus: string,
    extraRows: QcBeforeAfterDiffRow[] = []
  ): QcBeforeAfterDiffRow[] => [
    {
      entityCategoryVi: "Ticket chấm công",
      fieldLabelVi: `Trạng thái ${rawAttTicket.ticketCode}`,
      beforeValueVi: beforeStatus,
      afterValueVi: afterStatus,
      changed: beforeStatus !== afterStatus,
    },
    ...extraRows,
  ];

  const fmtRes = (res: { ok: true } | { ok: false; httpStatus: number; errorCode: string }): string =>
    res.ok === false ? `${res.httpStatus} ${res.errorCode}` : "200 OK";

  // --------------------------------------------------------------------------
  // A. OUT-OF-SCOPE GUARD (SC-24)
  // --------------------------------------------------------------------------
  if (scenarioId === "SC-24") {
    const blockedDetail = attAdapter.getManagerTicketDetail(rawAttTicket.id, cht);
    assertDeep(
      "SCOPE_ISOLATION",
      "Chặn CHT Hà Nội đọc chi tiết Ticket Quận 1",
      "403 OUT_OF_DATA_SCOPE",
      fmtRes(blockedDetail),
      blockedDetail.ok === false &&
        blockedDetail.httpStatus === 403 &&
        blockedDetail.errorCode === "OUT_OF_DATA_SCOPE"
    );

    const blockedCommit = attAdapter.commitManagerTicketDecision(
      {
        ticketId: rawAttTicket.id,
        expectedVersion: rawAttTicket.version,
        decisionCode: "APPROVE",
      },
      om
    );
    assertDeep(
      "SCOPE_ISOLATION",
      "Chặn OM Miền Bắc phê duyệt Ticket Quận 1 ngoài phạm vi",
      "403 OUT_OF_DATA_SCOPE",
      fmtRes(blockedCommit),
      blockedCommit.ok === false &&
        blockedCommit.httpStatus === 403 &&
        blockedCommit.errorCode === "OUT_OF_DATA_SCOPE"
    );

    const allowedQ1 = attAdapter.getManagerTicketDetail(
      rawAttTicket.id,
      outScopeQ1
    );
    assertDeep(
      "MUTATION_GUARD",
      "CHT Quận 1 trong phạm vi đọc được Ticket ở trạng thái PENDING nguyên vẹn",
      "PENDING@v1",
      allowedQ1.ok
        ? `${allowedQ1.data.ticket.status}@v${allowedQ1.data.ticket.version}`
        : "ERR",
      allowedQ1.ok &&
        allowedQ1.data.ticket.status === "PENDING" &&
        allowedQ1.data.ticket.version === rawAttTicket.version
    );

    return {
      resultClassification: "EXPECTED_GUARD_PASS",
      summaryVi: `SC-24 (${rawAttTicket.ticketCode}) chặn đúng 403 OUT_OF_DATA_SCOPE trên cả đọc chi tiết và ghi quyết định với 0 biến đổi.`,
      diffRows: makeTicketDiff("PENDING", "PENDING"),
      executedRealTransitionOrGuardProof: true,
    };
  }

  // Load initial authoritative detail on isolated adapter
  const beforeRes = attAdapter.getManagerTicketDetail(rawAttTicket.id, actor);
  assertDeep(
    "HTTP_STATUS",
    `Nạp chi tiết ban đầu ${rawAttTicket.ticketCode} trên adapter cô lập`,
    "200 OK",
    fmtRes(beforeRes),
    beforeRes.ok
  );
  if (beforeRes.ok === false) {
    throw new Error(`Không thể nạp ${rawAttTicket.id}`);
  }
  const beforeTicket = beforeRes.data.ticket;
  const beforeElig = beforeRes.data.eligibility;
  const rawFactsSnapshot = JSON.stringify(beforeTicket.rawAttendanceFacts);
  const fullTicketSnapshot = JSON.stringify(beforeTicket);
  const historyLenBefore = beforeTicket.decisionHistory.length;

  // --------------------------------------------------------------------------
  // B. HISTORICAL / TERMINAL READ-ONLY SCENARIOS (SC-13, SC-18, SC-19, SC-20, SC-21)
  // --------------------------------------------------------------------------
  if (HISTORICAL_READ_ONLY_SCENARIOS.has(scenarioId)) {
    assertDeep(
      "STATE_TRANSITION",
      "Cờ trạng thái kết thúc chỉ đọc (isTerminal & khóa Duyệt/Từ chối thường)",
      "isTerminal=true|canApprove=false|canRejectDev=false",
      `isTerminal=${beforeElig.isTerminal}|canApprove=${beforeElig.canApprove}|canRejectDev=${beforeElig.canRejectDeviationOnly}`,
      beforeElig.isTerminal === true &&
        beforeElig.canApprove === false &&
        beforeElig.canRejectDeviationOnly === false
    );

    if (scenarioId === "SC-13") {
      assertDeep(
        "STATE_TRANSITION",
        "Bảo toàn ngữ cảnh Bảo mật Thiết bị lịch sử đã duyệt (APPROVED)",
        "APPROVED|DEVICE",
        `${beforeTicket.status}|${beforeTicket.security?.violationType ?? "NONE"}`,
        beforeTicket.status === "APPROVED" &&
          beforeTicket.security?.violationType === "DEVICE"
      );
    } else if (scenarioId === "SC-18") {
      assertDeep(
        "STATE_TRANSITION",
        "Bảo toàn đối soát Di chuyển lịch sử duyệt từng phần (Normal vs Incident)",
        "APPROVED|APPROVED_CLAIMED|REJECTED_ZERO",
        `${beforeTicket.status}|${beforeTicket.travel?.normalComponentDecision}|${beforeTicket.travel?.incidentComponentDecision}`,
        beforeTicket.status === "APPROVED" &&
          beforeTicket.travel?.normalComponentDecision === "APPROVED_CLAIMED" &&
          beforeTicket.travel?.incidentComponentDecision === "REJECTED_ZERO"
      );
    } else if (scenarioId === "SC-19") {
      assertDeep(
        "STATE_TRANSITION",
        "Bảo toàn quyết định Đi trễ lịch sử Đã duyệt (APPROVED)",
        "APPROVED|APPROVE",
        `${beforeTicket.status}|${beforeTicket.currentDecision?.decisionCode ?? "NONE"}`,
        beforeTicket.status === "APPROVED" &&
          beforeTicket.currentDecision?.decisionCode === "APPROVE"
      );
    } else if (scenarioId === "SC-20") {
      assertDeep(
        "STATE_TRANSITION",
        "Bảo toàn quyết định Về sớm lịch sử Đã từ chối (REJECTED)",
        "REJECTED",
        beforeTicket.status,
        beforeTicket.status === "REJECTED" && Boolean(beforeTicket.currentDecision)
      );
    } else if (scenarioId === "SC-21") {
      const snapIn = beforeTicket.creationAttendanceSnapshot?.actualInAtCreation;
      const reasonCode =
        beforeTicket.autoCancellationContext?.technicalReasonCode ?? "NONE";
      const relCode =
        beforeTicket.autoCancellationContext?.relatedLateInTicket?.ticketCode ??
        "NONE";
      assertDeep(
        "STATE_TRANSITION",
        "SC-21: Giữ nguyên Snapshot lúc tạo Ticket Thiếu chấm vào (actualInAtCreation = NULL), bảo toàn giờ chấm thực tế 08:40 & truy vết Ticket Đi trễ liên kết (BD-SC21-01)",
        "CANCELLED|snapIn=null|rawIn=08:40|NEW_PUNCH_COMMITTED|TK-20261126-021-LI",
        `${beforeTicket.status}|snapIn=${String(snapIn)}|rawIn=${String(
          beforeTicket.rawAttendanceFacts.rawActualInTime
        )}|${reasonCode}|${relCode}`,
        beforeTicket.status === "CANCELLED" &&
          snapIn === null &&
          beforeTicket.creationAttendanceSnapshot?.inStatusAtCreation ===
            "MISSING" &&
          beforeTicket.rawAttendanceFacts.rawActualInTime === "08:40" &&
          reasonCode === "NEW_PUNCH_COMMITTED" &&
          beforeTicket.autoCancellationContext?.relatedLateInStatus ===
            "LINKED" &&
          Boolean(
            beforeTicket.autoCancellationContext?.relatedLateInTicket?.ticketCode
          ) &&
          beforeElig.relatedLateInTicketAccess?.canViewRelatedTicket === true &&
          beforeElig.relatedLateInTicketAccess?.identityVerified === true
      );
    }

    const terminalMutationAttempt = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "APPROVE",
        decisionReason: "Thử ghi đè lên bản ghi lịch sử đã kết thúc",
      },
      actor
    );
    assertDeep(
      "REASON_CODE",
      "Chặn ghi đè quyết định lên Ticket đã kết thúc (TERMINAL_TICKET)",
      "409/422 TERMINAL_TICKET",
      fmtRes(terminalMutationAttempt),
      terminalMutationAttempt.ok === false &&
        (terminalMutationAttempt.httpStatus === 409 ||
          terminalMutationAttempt.httpStatus === 422)
    );

    const afterAttempt = attAdapter.getManagerTicketDetail(beforeTicket.id, actor);
    assertDeep(
      "MUTATION_GUARD",
      "Bản ghi lịch sử bất biến 100% sau nỗ lực ghi đè",
      "UNCHANGED",
      afterAttempt.ok && JSON.stringify(afterAttempt.data.ticket) === fullTicketSnapshot
        ? "UNCHANGED"
        : "MUTATED",
      afterAttempt.ok &&
        JSON.stringify(afterAttempt.data.ticket) === fullTicketSnapshot
    );

    return {
      resultClassification: "HISTORICAL_READ_ONLY_PASS",
      summaryVi: `${scenarioId} (${beforeTicket.ticketCode}) đạt kiểm chứng đối soát lịch sử chỉ đọc và chặn ghi đè trái phép (0 biến đổi).`,
      diffRows: makeTicketDiff(beforeTicket.status, beforeTicket.status),
      executedRealTransitionOrGuardProof: true,
    };
  }

  // --------------------------------------------------------------------------
  // C. EXPECTED GUARD / CONFLICT SCENARIOS (SC-08, SC-15, SC-23, SC-25, SC-26, SC-28, SC-30)
  // --------------------------------------------------------------------------
  if (scenarioId === "SC-08" || scenarioId === "SC-30") {
    assertDeep(
      "REASON_CODE",
      "Evidence Gate khóa thao tác Duyệt nhưng giữ độc lập thao tác Từ chối sai lệch",
      "canApprove=false|canRejectDeviationOnly=true",
      `canApprove=${beforeElig.canApprove}|canRejectDeviationOnly=${beforeElig.canRejectDeviationOnly}`,
      beforeElig.canApprove === false &&
        beforeElig.canRejectDeviationOnly === true
    );
    const blockedApprove = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "APPROVE",
        approvedInDateTimeIso: "2026-11-29T08:00:00+07:00",
        approvedOutDateTimeIso: "2026-11-29T17:00:00+07:00",
      },
      actor
    );
    assertDeep(
      "REASON_CODE",
      "Adapter chặn commit APPROVE khi thiếu/lỗi bằng chứng",
      "422 VALIDATION_ERROR",
      fmtRes(blockedApprove),
      blockedApprove.ok === false &&
        blockedApprove.httpStatus === 422 &&
        blockedApprove.errorCode === "VALIDATION_ERROR"
    );
    const afterBlocked = attAdapter.getManagerTicketDetail(beforeTicket.id, actor);
    assertDeep(
      "MUTATION_GUARD",
      "Không biến đổi trạng thái, phiên bản hoặc lịch sử Ticket sau khi chặn Evidence Gate",
      "UNCHANGED",
      afterBlocked.ok && JSON.stringify(afterBlocked.data.ticket) === fullTicketSnapshot
        ? "UNCHANGED"
        : "MUTATED",
      afterBlocked.ok &&
        JSON.stringify(afterBlocked.data.ticket) === fullTicketSnapshot
    );
    return {
      resultClassification: "EXPECTED_GUARD_PASS",
      summaryVi: `${scenarioId} (${beforeTicket.ticketCode}) chặn đúng 422 Evidence Gate khi Duyệt, giữ độc lập quyết định Từ chối với 0 biến đổi.`,
      diffRows: makeTicketDiff(beforeTicket.status, beforeTicket.status),
      executedRealTransitionOrGuardProof: true,
    };
  }

  if (scenarioId === "SC-15") {
    const directBypass = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "APPROVE",
      },
      actor
    );
    assertDeep(
      "REASON_CODE",
      "Chặn duyệt tắt bỏ qua Bước 1 trên Ca đột xuất chạm ca chuẩn",
      "422 VALIDATION_ERROR",
      fmtRes(directBypass),
      directBypass.ok === false &&
        directBypass.httpStatus === 422 &&
        directBypass.errorCode === "VALIDATION_ERROR"
    );

    const s1 = attAdapter.submitAdhocStep1Setup(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        standardCheckInIso: "2026-11-30T09:30:00+07:00",
        standardCheckOutIso: "2026-11-30T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      actor
    );
    assertDeep(
      "STATE_TRANSITION",
      "Bước 1 thiết lập khung chuẩn thành công nhưng giữ PENDING & khóa Duyệt cuối khi EMBEDDED_MISSING_OUT chưa hợp thức hóa",
      "PENDING|canApprove=false",
      s1.ok
        ? `${s1.data.ticket.status}|canApprove=${s1.data.eligibility.canApprove}`
        : "ERR",
      s1.ok &&
        s1.data.ticket.status === "PENDING" &&
        s1.data.eligibility.canApprove === false
    );

    if (s1.ok) {
      const ev = s1.data.ticket.adhoc!.postHocEvaluation!;
      const embItem = s1.data.ticket.items.find(
        (it) => it.itemType === "EMBEDDED_MISSING_OUT"
      )!;
      const rejItem = attAdapter.setAdhocItemDecision(
        {
          ticketId: beforeTicket.id,
          expectedVersion: s1.data.ticket.version,
          expectedEvaluationId: ev.evaluationId,
          expectedEvaluationVersion: ev.evaluationVersion,
          expectedDependencyFingerprint: ev.dependencyFingerprint,
          itemId: embItem.itemId,
          decisionType: "REJECT_MISSING_OUT",
        },
        actor
      );
      const step2Blocked = attAdapter.commitManagerTicketDecision(
        {
          ticketId: beforeTicket.id,
          expectedVersion: rejItem.ok ? rejItem.data.ticket.version : s1.data.ticket.version,
          decisionCode: "APPROVE",
          expectedEvaluationId: ev.evaluationId,
          expectedEvaluationVersion: ev.evaluationVersion,
          expectedDependencyFingerprint: ev.dependencyFingerprint,
        },
        actor
      );
      assertDeep(
        "MUTATION_GUARD",
        "systemClosedAt (STANDARD_SHIFT_OVERLAP) không bao giờ tự thay thế Giờ ra chính thức khi EMBEDDED_MISSING_OUT chưa được duyệt",
        "422 VALIDATION_ERROR|rawFactsImmutable",
        step2Blocked.ok === false
          ? `${step2Blocked.httpStatus} ${step2Blocked.errorCode}|rawFactsImmutable=${
              rejItem.ok &&
              JSON.stringify(rejItem.data.ticket.rawAttendanceFacts) ===
                rawFactsSnapshot
            }`
          : "200 OK",
        step2Blocked.ok === false &&
          step2Blocked.errorCode === "VALIDATION_ERROR" &&
          rejItem.ok &&
          JSON.stringify(rejItem.data.ticket.rawAttendanceFacts) ===
            rawFactsSnapshot
      );
    }

    return {
      resultClassification: "EXPECTED_GUARD_PASS",
      summaryVi: `SC-15 (${beforeTicket.ticketCode}) kiểm chứng đầy đủ chốt chặn 2 bước Ca đột xuất chạm ca chuẩn và không lấy giờ tự đóng thay Giờ ra chính thức.`,
      diffRows: makeTicketDiff("PENDING", "PENDING"),
      executedRealTransitionOrGuardProof: true,
    };
  }

  if (scenarioId === "SC-23") {
    assertDeep(
      "REASON_CODE",
      "Ticket Di chuyển độc lập vô hiệu hóa REJECT_FULL_TICKET",
      "canRejectFullTicket=false",
      `canRejectFullTicket=${beforeElig.canRejectFullTicket}`,
      beforeElig.canRejectFullTicket === false
    );
    const blockedRf = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "Thử từ chối toàn bộ công ca trên Ticket Di chuyển",
      },
      actor
    );
    assertDeep(
      "REASON_CODE",
      "Adapter chặn REJECT_FULL_TICKET trên Ticket Di chuyển",
      "422 VALIDATION_ERROR",
      fmtRes(blockedRf),
      blockedRf.ok === false &&
        blockedRf.httpStatus === 422 &&
        blockedRf.errorCode === "VALIDATION_ERROR"
    );
    const afterRf = attAdapter.getManagerTicketDetail(beforeTicket.id, actor);
    assertDeep(
      "MUTATION_GUARD",
      "Không biến đổi Ticket Di chuyển sau khi chặn REJECT_FULL_TICKET",
      "UNCHANGED",
      afterRf.ok && JSON.stringify(afterRf.data.ticket) === fullTicketSnapshot
        ? "UNCHANGED"
        : "MUTATED",
      afterRf.ok && JSON.stringify(afterRf.data.ticket) === fullTicketSnapshot
    );
    return {
      resultClassification: "EXPECTED_GUARD_PASS",
      summaryVi: `SC-23 (${beforeTicket.ticketCode}) chặn đúng 422 REJECT_FULL_TICKET trên Ticket Di chuyển với 0 biến đổi.`,
      diffRows: makeTicketDiff("PENDING", "PENDING"),
      executedRealTransitionOrGuardProof: true,
    };
  }

  if (scenarioId === "SC-25") {
    assertDeep(
      "REASON_CODE",
      "Kỳ công LOCKED vô hiệu hóa cả Duyệt thường và Hoàn tác có kiểm soát",
      "LOCKED|canApprove=false|canCC=false",
      `${beforeTicket.attendance.payrollPeriodStatus}|canApprove=${beforeElig.canApprove}|canCC=${beforeElig.canControlledCorrection}`,
      beforeTicket.attendance.payrollPeriodStatus === "LOCKED" &&
        beforeElig.canApprove === false &&
        beforeElig.canControlledCorrection === false
    );
    const lockedErr = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "APPROVE",
      },
      actor
    );
    assertDeep(
      "REASON_CODE",
      "Chặn ghi quyết định với mã 423 PAYROLL_PERIOD_LOCKED",
      "423 PAYROLL_PERIOD_LOCKED",
      fmtRes(lockedErr),
      lockedErr.ok === false &&
        lockedErr.httpStatus === 423 &&
        lockedErr.errorCode === "PAYROLL_PERIOD_LOCKED"
    );
    const afterLocked = attAdapter.getManagerTicketDetail(beforeTicket.id, actor);
    assertDeep(
      "MUTATION_GUARD",
      "Bảo toàn tuyệt đối dữ liệu kỳ lương đã khóa sổ",
      "UNCHANGED",
      afterLocked.ok &&
        JSON.stringify(afterLocked.data.ticket) === fullTicketSnapshot
        ? "UNCHANGED"
        : "MUTATED",
      afterLocked.ok &&
        JSON.stringify(afterLocked.data.ticket) === fullTicketSnapshot
    );
    return {
      resultClassification: "EXPECTED_GUARD_PASS",
      summaryVi: `SC-25 (${beforeTicket.ticketCode}) chặn đúng 423 PAYROLL_PERIOD_LOCKED với 0 biến đổi.`,
      diffRows: makeTicketDiff(beforeTicket.status, beforeTicket.status),
      executedRealTransitionOrGuardProof: true,
    };
  }

  if (scenarioId === "SC-26") {
    const conflictErr = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "APPROVE",
      },
      actor
    );
    assertDeep(
      "REASON_CODE",
      "Phát hiện xung đột phiên bản cũ 409 STALE_TICKET_CONFLICT",
      "409 STALE_TICKET_CONFLICT",
      fmtRes(conflictErr),
      conflictErr.ok === false &&
        conflictErr.httpStatus === 409 &&
        conflictErr.errorCode === "STALE_TICKET_CONFLICT"
    );
    assertDeep(
      "MUTATION_GUARD",
      "Trả về latestTicket đã đồng bộ (APPROVED) mà không ghi đè chồng lấn",
      "APPROVED",
      conflictErr.ok === false && conflictErr.latestTicket
        ? conflictErr.latestTicket.status
        : "MISSING",
      conflictErr.ok === false && conflictErr.latestTicket?.status === "APPROVED"
    );
    return {
      resultClassification: "EXPECTED_GUARD_PASS",
      summaryVi: `SC-26 (${beforeTicket.ticketCode}) chặn đúng 409 STALE_TICKET_CONFLICT và trả về trạng thái mới nhất an toàn.`,
      diffRows: makeTicketDiff("PENDING (v1 cũ)", "APPROVED (đồng bộ mới nhất)"),
      executedRealTransitionOrGuardProof: true,
    };
  }

  if (scenarioId === "SC-28") {
    const roDet = attAdapter.getManagerTicketDetail(beforeTicket.id, readOnly);
    const omDet = attAdapter.getManagerTicketDetail(beforeTicket.id, om);
    assertDeep(
      "SCOPE_ISOLATION",
      "Khóa Hoàn tác có kiểm soát trên hồ sơ OT lịch sử đối với cả Quản lý Chỉ xem và OM",
      "roCC=false|omCC=false",
      `roCC=${roDet.ok ? roDet.data.eligibility.canControlledCorrection : "ERR"}|omCC=${omDet.ok ? omDet.data.eligibility.canControlledCorrection : "ERR"}`,
      roDet.ok &&
        roDet.data.eligibility.canControlledCorrection === false &&
        omDet.ok &&
        omDet.data.eligibility.canControlledCorrection === false
    );
    const snapOm = omDet.ok ? JSON.stringify(omDet.data.ticket) : "";
    const ccBlocked = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "REJECT_DEVIATION_ONLY",
        isControlledCorrection: true,
        decisionReason: "Thử hoàn tác hồ sơ OT lịch sử đã chốt chuyển Nhân sự",
      },
      om
    );
    const afterOm = attAdapter.getManagerTicketDetail(beforeTicket.id, om);
    assertDeep(
      "MUTATION_GUARD",
      "Chặn 403/422 và giữ bất biến 100% snapshot OT lịch sử",
      "BLOCKED|UNCHANGED",
      `${ccBlocked.ok ? "200" : ccBlocked.httpStatus}|${
        afterOm.ok && JSON.stringify(afterOm.data.ticket) === snapOm
          ? "UNCHANGED"
          : "MUTATED"
      }`,
      !ccBlocked.ok &&
        (ccBlocked.httpStatus === 403 || ccBlocked.httpStatus === 422) &&
        afterOm.ok &&
        JSON.stringify(afterOm.data.ticket) === snapOm
    );
    return {
      resultClassification: "EXPECTED_GUARD_PASS",
      summaryVi: `SC-28 (${beforeTicket.ticketCode}) bảo vệ tuyệt đối hồ sơ OT lịch sử trước mọi thao tác Hoàn tác có kiểm soát trái điều kiện.`,
      diffRows: makeTicketDiff(beforeTicket.status, beforeTicket.status),
      executedRealTransitionOrGuardProof: true,
    };
  }

  // --------------------------------------------------------------------------
  // D. EXECUTABLE FULL DECISION PATHS (17 SCENARIOS)
  // --------------------------------------------------------------------------

  // 1. SC-01: Standard APPROVE (Late In)
  if (scenarioId === "SC-01") {
    const prev = attAdapter.previewManagerTicketDecision(
      { ticketId: beforeTicket.id, decisionCode: "APPROVE" },
      actor
    );
    assertDeep(
      "HTTP_STATUS",
      "Xem trước phê duyệt Ticket Đi trễ SC-01",
      "200 OK",
      fmtRes(prev),
      prev.ok
    );
    const com = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "APPROVE",
        decisionReason: "Xác nhận nhân viên đi muộn có giải trình hợp lệ.",
      },
      actor
    );
    assertDeep(
      "STATE_TRANSITION",
      "Chuyển trạng thái PENDING -> APPROVED & ghi thêm 1 mục lịch sử quyết định",
      `APPROVED|history=${historyLenBefore + 1}`,
      com.ok
        ? `${com.data.ticket.status}|history=${com.data.ticket.decisionHistory.length}`
        : "ERR",
      com.ok &&
        com.data.ticket.status === "APPROVED" &&
        com.data.ticket.decisionHistory.length === historyLenBefore + 1
    );
    assertDeep(
      "MUTATION_GUARD",
      "Bảo toàn bất biến dữ liệu chấm công thô (rawAttendanceFacts)",
      "IMMUTABLE",
      com.ok &&
        JSON.stringify(com.data.ticket.rawAttendanceFacts) === rawFactsSnapshot
        ? "IMMUTABLE"
        : "MUTATED",
      com.ok &&
        JSON.stringify(com.data.ticket.rawAttendanceFacts) === rawFactsSnapshot
    );
    return {
      resultClassification: "EXECUTABLE_FULL_PATH_PASS",
      summaryVi: `SC-01 (${beforeTicket.ticketCode}) hoàn tất xem trước & phê duyệt (PENDING -> APPROVED), bảo toàn Raw Actual.`,
      diffRows: makeTicketDiff("PENDING", "APPROVED"),
      executedRealTransitionOrGuardProof: true,
    };
  }

  // 2. SC-02: REJECT_DEVIATION_ONLY (Early Out)
  if (scenarioId === "SC-02") {
    const prev = attAdapter.previewManagerTicketDecision(
      { ticketId: beforeTicket.id, decisionCode: "REJECT_DEVIATION_ONLY" },
      actor
    );
    assertDeep(
      "HTTP_STATUS",
      "Xem trước Từ chối phần sai lệch (không hủy toàn bộ công ca)",
      "200 OK|finalShiftPayableZero=false",
      prev.ok
        ? `200 OK|finalShiftPayableZero=${prev.data.finalShiftPayableZero}`
        : "ERR",
      prev.ok && prev.data.finalShiftPayableZero === false
    );
    const com = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "REJECT_DEVIATION_ONLY",
        decisionReason: "Không miễn trừ phần về sớm, giữ nguyên giờ công thực tế hợp lệ.",
      },
      actor
    );
    assertDeep(
      "STATE_TRANSITION",
      "Chuyển PENDING -> REJECTED (REJECT_DEVIATION_ONLY) mà không xóa giờ công ca về 0",
      "REJECTED|overrideZero=false",
      com.ok
        ? `${com.data.ticket.status}|overrideZero=${Boolean(com.data.ticket.currentDecision?.shiftPayableOverrideZero)}`
        : "ERR",
      com.ok &&
        com.data.ticket.status === "REJECTED" &&
        com.data.ticket.currentDecision?.decisionCode ===
          "REJECT_DEVIATION_ONLY" &&
        com.data.ticket.currentDecision?.shiftPayableOverrideZero !== true
    );
    assertDeep(
      "MUTATION_GUARD",
      "Bảo toàn bất biến dữ liệu chấm công thô (rawAttendanceFacts)",
      "IMMUTABLE",
      com.ok &&
        JSON.stringify(com.data.ticket.rawAttendanceFacts) === rawFactsSnapshot
        ? "IMMUTABLE"
        : "MUTATED",
      com.ok &&
        JSON.stringify(com.data.ticket.rawAttendanceFacts) === rawFactsSnapshot
    );
    return {
      resultClassification: "EXECUTABLE_FULL_PATH_PASS",
      summaryVi: `SC-02 (${beforeTicket.ticketCode}) hoàn tất luồng Từ chối phần sai lệch, giữ nguyên công thực tế hợp lệ và Raw Actual.`,
      diffRows: makeTicketDiff("PENDING", "REJECTED (Chỉ từ chối sai lệch)"),
      executedRealTransitionOrGuardProof: true,
    };
  }

  // 3. SC-03 & SC-22: REJECT_FULL_TICKET with mandatory reason & preview binding
  if (scenarioId === "SC-03" || scenarioId === "SC-22") {
    const unconfirmedErr = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason: "   ",
      },
      actor
    );
    assertDeep(
      "REASON_CODE",
      "Chặn REJECT_FULL_TICKET khi thiếu lý do bắt buộc hoặc chưa xác nhận bản xem trước tác động",
      "422 VALIDATION_ERROR",
      fmtRes(unconfirmedErr),
      unconfirmedErr.ok === false &&
        unconfirmedErr.httpStatus === 422 &&
        unconfirmedErr.errorCode === "VALIDATION_ERROR"
    );

    const prev = attAdapter.previewManagerTicketDecision(
      { ticketId: beforeTicket.id, decisionCode: "REJECT_FULL_TICKET" },
      actor
    );
    assertDeep(
      "HTTP_STATUS",
      "Xem trước tác động Từ chối toàn bộ công ca với định danh bản ghi chấm công đích",
      "200 OK|finalZero=true|hasAttRecId=true",
      prev.ok
        ? `200 OK|finalZero=${prev.data.finalShiftPayableZero}|hasAttRecId=${Boolean(prev.data.attendanceRecordId)}`
        : "ERR",
      prev.ok &&
        prev.data.finalShiftPayableZero === true &&
        Boolean(prev.data.attendanceRecordId)
    );

    const com = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "REJECT_FULL_TICKET",
        decisionReason:
          "Đối chiếu thực tế xác nhận nhân viên rời vị trí làm việc không phép vượt ngưỡng.",
        impactPreviewConfirmed: true,
        expectedAttendanceRecordId: prev.ok ? prev.data.attendanceRecordId : null,
      },
      actor
    );
    assertDeep(
      "STATE_TRANSITION",
      "Chốt REJECT_FULL_TICKET: trạng thái REJECTED, công ca = 0 phút (NON_PAYABLE)",
      "REJECTED|payable=0|overrideZero=true",
      com.ok
        ? `${com.data.ticket.status}|payable=${com.data.ticket.attendance.currentPayableMinutes}|overrideZero=${com.data.ticket.currentDecision?.shiftPayableOverrideZero}`
        : "ERR",
      com.ok &&
        com.data.ticket.status === "REJECTED" &&
        com.data.ticket.attendance.currentPayableMinutes === 0 &&
        com.data.ticket.currentDecision?.shiftPayableOverrideZero === true
    );
    assertDeep(
      "MUTATION_GUARD",
      "Bảo toàn bất biến dữ liệu chấm công thô (rawAttendanceFacts)",
      "IMMUTABLE",
      com.ok &&
        JSON.stringify(com.data.ticket.rawAttendanceFacts) === rawFactsSnapshot
        ? "IMMUTABLE"
        : "MUTATED",
      com.ok &&
        JSON.stringify(com.data.ticket.rawAttendanceFacts) === rawFactsSnapshot
    );
    return {
      resultClassification: "EXECUTABLE_FULL_PATH_PASS",
      summaryVi: `${scenarioId} (${beforeTicket.ticketCode}) hoàn tất xem trước tác động & Từ chối toàn bộ công ca (0 giờ tính công, bảo toàn Raw Actual).`,
      diffRows: makeTicketDiff("PENDING", "REJECTED (0 giờ công ca)"),
      executedRealTransitionOrGuardProof: true,
    };
  }

  // 4. SC-04: OT All-or-None Boolean Selection
  if (scenarioId === "SC-04") {
    assertDeep(
      "REASON_CODE",
      "Yêu cầu lựa chọn OT All-or-None (Có tính / Không tính OT)",
      "requiresOtSelection=true",
      `requiresOtSelection=${Boolean(beforeElig.requiresOtSelection)}`,
      beforeElig.requiresOtSelection === true
    );
    const prev = attAdapter.previewManagerTicketDecision(
      { ticketId: beforeTicket.id, decisionCode: "APPROVE", otApproved: true },
      actor
    );
    assertDeep(
      "HTTP_STATUS",
      "Xem trước phê duyệt OT All-or-None (otApproved = true)",
      "200 OK|otPreview=true",
      prev.ok ? `200 OK|otPreview=${Boolean(prev.data.otPreview?.otApproved)}` : "ERR",
      prev.ok && prev.data.otPreview?.otApproved === true
    );
    const com = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "APPROVE",
        otApproved: true,
        decisionReason: "Duyệt toàn bộ giờ tăng ca hợp lệ sau ca theo phân công.",
      },
      actor
    );
    assertDeep(
      "STATE_TRANSITION",
      "Chốt APPROVED kèm cờ otApproved = true & bảo toàn Raw Actual",
      "APPROVED|otApproved=true|rawImmutable=true",
      com.ok
        ? `${com.data.ticket.status}|otApproved=${com.data.ticket.deviation?.otApproved}|rawImmutable=${
            JSON.stringify(com.data.ticket.rawAttendanceFacts) ===
            rawFactsSnapshot
          }`
        : "ERR",
      com.ok &&
        com.data.ticket.status === "APPROVED" &&
        com.data.ticket.deviation?.otApproved === true &&
        JSON.stringify(com.data.ticket.rawAttendanceFacts) === rawFactsSnapshot
    );
    return {
      resultClassification: "EXECUTABLE_FULL_PATH_PASS",
      summaryVi: `SC-04 (${beforeTicket.ticketCode}) hoàn tất phê duyệt OT All-or-None và bảo toàn Raw Actual.`,
      diffRows: makeTicketDiff("PENDING", "APPROVED (Có tính OT)"),
      executedRealTransitionOrGuardProof: true,
    };
  }

  // 5. SC-05, SC-06, SC-07, SC-09, SC-29: Missing Punch Regularization
  if (
    scenarioId === "SC-05" ||
    scenarioId === "SC-06" ||
    scenarioId === "SC-07" ||
    scenarioId === "SC-09" ||
    scenarioId === "SC-29"
  ) {
    if (scenarioId === "SC-07") {
      assertDeep(
        "USER_MESSAGE_VI",
        "Nhãn nghiệp vụ chuẩn 'Thiếu chấm ra - Hệ thống tự đóng'",
        "Thiếu chấm ra - Hệ thống tự đóng",
        beforeTicket.violationLabel,
        beforeTicket.violationLabel === "Thiếu chấm ra - Hệ thống tự đóng"
      );
    }
    if (scenarioId === "SC-29") {
      const gate = resolveEvidenceGateStatus(beforeTicket);
      assertDeep(
        "REASON_CODE",
        "SC-29 nhúng ngữ cảnh ngưỡng No-show (30 phút) trong MISSING_CHECK_IN mà không sinh loại Ticket NO_SHOW riêng",
        "MISSING_CHECK_IN|threshold=30|EVIDENCE_ELIGIBLE",
        `${beforeTicket.violationType}|threshold=${beforeTicket.deviation?.noShowThresholdContext?.thresholdMinutes}|${gate.status}`,
        beforeTicket.violationType === "MISSING_CHECK_IN" &&
          beforeTicket.deviation?.noShowThresholdContext?.thresholdMinutes ===
            30 &&
          gate.status === "EVIDENCE_ELIGIBLE"
      );
    }

    const missingInputAttempt = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "APPROVE",
      },
      actor
    );
    assertDeep(
      "REASON_CODE",
      "Chặn 422 khi chưa chọn giờ chấm vào/ra được duyệt hợp lệ",
      "422 VALIDATION_ERROR",
      fmtRes(missingInputAttempt),
      missingInputAttempt.ok === false && missingInputAttempt.httpStatus === 422
    );

    const payloadByScenario: Record<
      string,
      {
        approvedInDateTimeIso?: string;
        approvedOutDateTimeIso?: string;
        expectedApprovedIn?: string;
        expectedApprovedOut?: string;
      }
    > = {
      "SC-05": {
        approvedInDateTimeIso: "2026-11-29T08:05:00+07:00",
        expectedApprovedIn: "29/11/2026 08:05",
      },
      "SC-06": {
        approvedOutDateTimeIso: "2026-11-29T21:05:00+07:00",
        expectedApprovedOut: "29/11/2026 21:05",
      },
      "SC-07": {
        approvedOutDateTimeIso: "2026-11-29T15:08:00+07:00",
        expectedApprovedOut: "29/11/2026 15:08",
      },
      "SC-09": {
        approvedInDateTimeIso: "2026-11-29T08:02:00+07:00",
        approvedOutDateTimeIso: "2026-11-29T15:05:00+07:00",
        expectedApprovedIn: "29/11/2026 08:02",
        expectedApprovedOut: "29/11/2026 15:05",
      },
      "SC-29": {
        approvedInDateTimeIso: "2026-11-30T08:16:00+07:00",
        expectedApprovedIn: "30/11/2026 08:16",
      },
    };
    const spec = payloadByScenario[scenarioId];

    const prev = attAdapter.previewManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        decisionCode: "APPROVE",
        approvedInDateTimeIso: spec.approvedInDateTimeIso,
        approvedOutDateTimeIso: spec.approvedOutDateTimeIso,
      },
      actor
    );
    assertDeep(
      "HTTP_STATUS",
      `Xem trước hợp thức hóa giờ chấm công ${scenarioId}`,
      "200 OK",
      fmtRes(prev),
      prev.ok
    );

    const com = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "APPROVE",
        approvedInDateTimeIso: spec.approvedInDateTimeIso,
        approvedOutDateTimeIso: spec.approvedOutDateTimeIso,
        decisionReason: `Xác nhận bằng chứng hợp lệ kịch bản ${scenarioId}.`,
      },
      actor
    );
    const inOk = spec.expectedApprovedIn
      ? com.ok &&
        com.data.ticket.attendance.approvedInTime === spec.expectedApprovedIn
      : true;
    const outOk = spec.expectedApprovedOut
      ? com.ok &&
        com.data.ticket.attendance.approvedOutTime === spec.expectedApprovedOut
      : true;
    assertDeep(
      "STATE_TRANSITION",
      "Chốt APPROVED kèm giờ được duyệt riêng biệt (không ghi đè Raw Actual)",
      `APPROVED|in=${spec.expectedApprovedIn ?? "-"}|out=${spec.expectedApprovedOut ?? "-"}`,
      com.ok
        ? `${com.data.ticket.status}|in=${com.data.ticket.attendance.approvedInTime ?? "-"}|out=${com.data.ticket.attendance.approvedOutTime ?? "-"}`
        : "ERR",
      com.ok && com.data.ticket.status === "APPROVED" && inOk && outOk
    );
    assertDeep(
      "MUTATION_GUARD",
      "Giữ nguyên tuyệt đối Raw Actual (NULL tại chiều thiếu chấm) và không bịa phút tính lương",
      "RAW_IMMUTABLE",
      com.ok &&
        JSON.stringify(com.data.ticket.rawAttendanceFacts) === rawFactsSnapshot
        ? "RAW_IMMUTABLE"
        : "RAW_MUTATED",
      com.ok &&
        JSON.stringify(com.data.ticket.rawAttendanceFacts) === rawFactsSnapshot
    );
    return {
      resultClassification: "EXECUTABLE_FULL_PATH_PASS",
      summaryVi: `${scenarioId} (${beforeTicket.ticketCode}) hoàn tất hợp thức hóa giờ được duyệt và bảo toàn Raw Actual gốc.`,
      diffRows: makeTicketDiff("PENDING", "APPROVED"),
      executedRealTransitionOrGuardProof: true,
    };
  }

  // 6. SC-10, SC-11, SC-12: Security GPS / Wi-Fi / Device Approval
  if (scenarioId === "SC-10" || scenarioId === "SC-11" || scenarioId === "SC-12") {
    const secPayload: Record<
      string,
      {
        approvedInDateTimeIso?: string;
        approvedOutDateTimeIso?: string;
        expectedApprovedDisplay: string;
        direction: "IN" | "OUT";
      }
    > = {
      "SC-10": {
        approvedInDateTimeIso: "2026-11-30T08:05:00+07:00",
        expectedApprovedDisplay: "30/11/2026 08:05",
        direction: "IN",
      },
      "SC-11": {
        approvedInDateTimeIso: "2026-11-30T08:10:00+07:00",
        expectedApprovedDisplay: "30/11/2026 08:10",
        direction: "IN",
      },
      "SC-12": {
        approvedOutDateTimeIso: "2026-11-30T15:04:00+07:00",
        expectedApprovedDisplay: "30/11/2026 15:04",
        direction: "OUT",
      },
    };
    const spec = secPayload[scenarioId];

    const missingTimeErr = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "APPROVE",
      },
      actor
    );
    assertDeep(
      "REASON_CODE",
      "Chặn 422 khi duyệt Ticket Bảo mật chưa chỉ định giờ hợp thức hóa",
      "422 VALIDATION_ERROR",
      fmtRes(missingTimeErr),
      missingTimeErr.ok === false && missingTimeErr.httpStatus === 422
    );

    const prev = attAdapter.previewManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        decisionCode: "APPROVE",
        approvedInDateTimeIso: spec.approvedInDateTimeIso,
        approvedOutDateTimeIso: spec.approvedOutDateTimeIso,
      },
      actor
    );
    assertDeep(
      "HTTP_STATUS",
      `Xem trước hợp thức hóa Bảo mật (${beforeTicket.security?.violationType})`,
      "200 OK",
      fmtRes(prev),
      prev.ok && Boolean(prev.data.securityApprovePreview)
    );

    const com = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "APPROVE",
        approvedInDateTimeIso: spec.approvedInDateTimeIso,
        approvedOutDateTimeIso: spec.approvedOutDateTimeIso,
        decisionReason: `Xác nhận hợp thức hóa bảo mật ${scenarioId}.`,
      },
      actor
    );
    const actualApproved =
      spec.direction === "IN"
        ? com.ok
          ? com.data.ticket.attendance.approvedInTime
          : null
        : com.ok
        ? com.data.ticket.attendance.approvedOutTime
        : null;
    assertDeep(
      "STATE_TRANSITION",
      "Chốt APPROVED kèm giờ bảo mật được duyệt và bảo toàn Raw Actual",
      `APPROVED|${spec.expectedApprovedDisplay}|RAW_IMMUTABLE`,
      com.ok
        ? `${com.data.ticket.status}|${actualApproved}|${
            JSON.stringify(com.data.ticket.rawAttendanceFacts) ===
            rawFactsSnapshot
              ? "RAW_IMMUTABLE"
              : "RAW_MUTATED"
          }`
        : "ERR",
      com.ok &&
        com.data.ticket.status === "APPROVED" &&
        actualApproved === spec.expectedApprovedDisplay &&
        JSON.stringify(com.data.ticket.rawAttendanceFacts) === rawFactsSnapshot
    );
    return {
      resultClassification: "EXECUTABLE_FULL_PATH_PASS",
      summaryVi: `${scenarioId} (${beforeTicket.ticketCode}) hoàn tất hợp thức hóa Ticket Bảo mật (${beforeTicket.security?.violationType}) và bảo toàn Raw Actual.`,
      diffRows: makeTicketDiff("PENDING", "APPROVED"),
      executedRealTransitionOrGuardProof: true,
    };
  }

  // 7. SC-14: Ad-hoc 2-Step Setup + Final Approve
  if (scenarioId === "SC-14") {
    const legacyBypass = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "SETUP_AND_POST_AUDIT",
      },
      actor
    );
    assertDeep(
      "REASON_CODE",
      "Chặn luồng duyệt tắt 1 bước cũ SETUP_AND_POST_AUDIT",
      "422 VALIDATION_ERROR",
      fmtRes(legacyBypass),
      legacyBypass.ok === false && legacyBypass.errorCode === "VALIDATION_ERROR"
    );

    const step1 = attAdapter.submitAdhocStep1Setup(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        standardCheckInIso: "2026-11-30T09:30:00+07:00",
        standardCheckOutIso: "2026-11-30T13:30:00+07:00",
        assignedSkillTagId: "skill-sales-peak",
      },
      actor
    );
    assertDeep(
      "STATE_TRANSITION",
      "Bước 1 thiết lập ca chuẩn giữ trạng thái PENDING & mở khóa Duyệt cuối (0 ngoại lệ)",
      "PENDING|zeroExceptions=true|canApprove=true",
      step1.ok
        ? `${step1.data.ticket.status}|zeroExceptions=${step1.data.ticket.adhoc?.postHocEvaluation?.hasZeroExceptions}|canApprove=${step1.data.eligibility.canApprove}`
        : "ERR",
      step1.ok &&
        step1.data.ticket.status === "PENDING" &&
        step1.data.ticket.adhoc?.postHocEvaluation?.hasZeroExceptions ===
          true &&
        step1.data.eligibility.canApprove === true
    );

    const ev = step1.ok ? step1.data.ticket.adhoc!.postHocEvaluation! : null;
    const step2 = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: step1.ok ? step1.data.ticket.version : beforeTicket.version,
        decisionCode: "APPROVE",
        decisionReason: "Xác nhận hoàn tất hậu kiểm 2 bước ca đột xuất.",
        expectedEvaluationId: ev?.evaluationId,
        expectedEvaluationVersion: ev?.evaluationVersion,
        expectedDependencyFingerprint: ev?.dependencyFingerprint,
      },
      actor
    );
    assertDeep(
      "STATE_TRANSITION",
      "Bước 2 chốt APPROVED, postAuditCompleted = true & giữ nguyên Raw Actual",
      "APPROVED|postAuditCompleted=true|RAW_IMMUTABLE",
      step2.ok
        ? `${step2.data.ticket.status}|postAuditCompleted=${step2.data.ticket.adhoc?.postAuditCompleted}|${
            JSON.stringify(step2.data.ticket.rawAttendanceFacts) ===
            rawFactsSnapshot
              ? "RAW_IMMUTABLE"
              : "RAW_MUTATED"
          }`
        : "ERR",
      step2.ok &&
        step2.data.ticket.status === "APPROVED" &&
        step2.data.ticket.adhoc?.postAuditCompleted === true &&
        JSON.stringify(step2.data.ticket.rawAttendanceFacts) ===
          rawFactsSnapshot
    );
    return {
      resultClassification: "EXECUTABLE_FULL_PATH_PASS",
      summaryVi: `SC-14 (${beforeTicket.ticketCode}) hoàn tất quy trình 2 bước Ca đột xuất (Thiết lập Bước 1 -> Duyệt cuối Bước 2).`,
      diffRows: makeTicketDiff("PENDING", "APPROVED (Hậu kiểm 2 bước)"),
      executedRealTransitionOrGuardProof: true,
    };
  }

  // 8. SC-16 & SC-17: Travel Claim-or-Zero Component Decisions
  if (scenarioId === "SC-16" || scenarioId === "SC-17") {
    assertDeep(
      "REASON_CODE",
      "Ticket Di chuyển khóa REJECT_FULL_TICKET để không ảnh hưởng công ca gốc",
      "canRejectFullTicket=false",
      `canRejectFullTicket=${beforeElig.canRejectFullTicket}`,
      beforeElig.canRejectFullTicket === false
    );
    const normalDecision = "APPROVED_CLAIMED" as const;
    const incidentDecision =
      scenarioId === "SC-17" ? ("REJECTED_ZERO" as const) : undefined;
    const prev = attAdapter.previewManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        decisionCode: "APPROVE",
        travelNormalDecision: normalDecision,
        travelIncidentDecision: incidentDecision,
      },
      actor
    );
    assertDeep(
      "HTTP_STATUS",
      "Xem trước quyết định thành phần Di chuyển kèm chữ ký previewDecisionSignature",
      "200 OK|hasSignature=true",
      prev.ok
        ? `200 OK|hasSignature=${Boolean(prev.data.travelPreview?.previewDecisionSignature)}`
        : "ERR",
      prev.ok && Boolean(prev.data.travelPreview?.previewDecisionSignature)
    );
    const tp = prev.ok ? prev.data.travelPreview! : null;
    const com = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "APPROVE",
        travelNormalDecision: normalDecision,
        travelIncidentDecision: incidentDecision,
        expectedTravelNormalDecision: tp?.normalDecision as
          | "APPROVED_CLAIMED"
          | "REJECTED_ZERO",
        expectedTravelIncidentDecision: tp?.incidentDecision as
          | "APPROVED_CLAIMED"
          | "REJECTED_ZERO"
          | "NOT_APPLICABLE",
        previewDecisionSignature: tp?.previewDecisionSignature,
        decisionReason: `Phê duyệt thành phần di chuyển kịch bản ${scenarioId}.`,
      },
      actor
    );
    const expectedTotalMinutes =
      beforeTicket.travel?.claimedNormalTravelMinutes ?? 0;
    assertDeep(
      "STATE_TRANSITION",
      "Chốt quyết định Di chuyển độc lập từng thành phần (Claim-or-Zero) đúng số phút",
      `APPROVED|total=${expectedTotalMinutes}p`,
      com.ok
        ? `${com.data.ticket.status}|total=${com.data.ticket.travel?.totalApprovedTravelMinutes}p`
        : "ERR",
      com.ok &&
        com.data.ticket.status === "APPROVED" &&
        com.data.ticket.travel?.totalApprovedTravelMinutes ===
          expectedTotalMinutes
    );
    return {
      resultClassification: "EXECUTABLE_FULL_PATH_PASS",
      summaryVi: `${scenarioId} (${beforeTicket.ticketCode}) hoàn tất quyết định thành phần Di chuyển độc lập kèm ràng buộc chữ ký xem trước.`,
      diffRows: makeTicketDiff("PENDING", `APPROVED (${expectedTotalMinutes} phút)`),
      executedRealTransitionOrGuardProof: true,
    };
  }

  // 9. SC-27: Controlled Correction (REJECTED -> APPROVED with Before/After Audit)
  if (scenarioId === "SC-27") {
    const roCheck = attAdapter.getManagerTicketDetail(beforeTicket.id, readOnly);
    assertDeep(
      "SCOPE_ISOLATION",
      "Quản lý Chỉ xem bị khóa quyền Hoàn tác có kiểm soát; CHT được cấp quyền hợp lệ",
      "roCC=false|chtCC=true",
      `roCC=${roCheck.ok ? roCheck.data.eligibility.canControlledCorrection : "ERR"}|chtCC=${beforeElig.canControlledCorrection}`,
      roCheck.ok &&
        roCheck.data.eligibility.canControlledCorrection === false &&
        beforeElig.canControlledCorrection === true
    );
    const prev = attAdapter.previewManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        decisionCode: "APPROVE",
      },
      actor
    );
    assertDeep(
      "HTTP_STATUS",
      "Xem trước quyết định thay thế trên SC-27",
      "200 OK",
      fmtRes(prev),
      prev.ok
    );
    const com = attAdapter.commitManagerTicketDecision(
      {
        ticketId: beforeTicket.id,
        expectedVersion: beforeTicket.version,
        decisionCode: "APPROVE",
        isControlledCorrection: true,
        decisionReason:
          "Điều chỉnh sang Duyệt sau khi đối chiếu bổ sung giấy xác nhận y tế hợp lệ.",
      },
      actor
    );
    const lastAudit = com.ok
      ? com.data.ticket.decisionHistory[
          com.data.ticket.decisionHistory.length - 1
        ]
      : null;
    assertDeep(
      "STATE_TRANSITION",
      "Hoàn tác có kiểm soát REJECTED -> APPROVED & ghi AuditEntry CONTROLLED_CORRECTION kèm Before/After snapshot",
      "APPROVED|CONTROLLED_CORRECTION|hasSnapshots=true",
      com.ok && lastAudit
        ? `${com.data.ticket.status}|${lastAudit.actionType}|hasSnapshots=${Boolean(lastAudit.beforeSnapshot && lastAudit.afterSnapshot)}`
        : "ERR",
      Boolean(
        com.ok &&
          com.data.ticket.status === "APPROVED" &&
          lastAudit &&
          lastAudit.actionType === "CONTROLLED_CORRECTION" &&
          lastAudit.previousStatus === "REJECTED" &&
          lastAudit.newStatus === "APPROVED" &&
          lastAudit.beforeSnapshot &&
          lastAudit.afterSnapshot &&
          JSON.stringify(com.data.ticket.rawAttendanceFacts) ===
            rawFactsSnapshot
      )
    );
    return {
      resultClassification: "EXECUTABLE_FULL_PATH_PASS",
      summaryVi: `SC-27 (${beforeTicket.ticketCode}) hoàn tất Hoàn tác có kiểm soát (REJECTED -> APPROVED) kèm Before/After Audit bất biến Raw Actual.`,
      diffRows: makeTicketDiff("REJECTED", "APPROVED (Controlled Correction)"),
      executedRealTransitionOrGuardProof: true,
    };
  }

  throw new Error(
    `Chưa ánh xạ kịch bản chấm công ${scenarioId} trong trình kiểm chứng cô lập.`
  );
}
