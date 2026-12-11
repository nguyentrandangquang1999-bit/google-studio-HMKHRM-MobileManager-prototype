/**
 * HMK HRM Mobile — Canonical QC Scenario Catalog Metadata (R1.2.3)
 *
 * Preserves all 104 baseline R1.2 scenario IDs intact and adds 12 FRS-driven
 * canonical scenarios (SW-16..17, SRC-16..18, LV-25..28, LVC-13..14, XDOM-09)
 * with FRS Authority Pack (FAP-00..04) provenance and category classifications.
 */

import type {
  FrsAuthorityProvenance,
  QcDomainKey,
  QcExecutionStatus,
  QcFrsAuthorityReference,
  QcScenarioCategoryKey,
} from "@/types/managerMultiDomainApproval";

export const DEDICATED_QC_CONTROLLER_ROUTES: Record<
  QcDomainKey | "HUB" | "GOVERNANCE",
  string
> = {
  HUB: "/manager/qc",
  ATTENDANCE: "/manager/qc/attendance",
  SHIFT_SWAP: "/manager/qc/shift-swaps",
  SHIFT_REGISTRATION_CANCELLATION: "/manager/qc/shift-cancellations",
  LEAVE_REQUEST: "/manager/qc/leaves",
  LEAVE_CANCEL_REQUEST: "/manager/qc/leave-cancellations",
  CROSS_DOMAIN: "/manager/qc/cross-domain",
  GOVERNANCE: "/manager/qc/governance",
};

export const QC_CATEGORY_LABELS_VI: Record<QcScenarioCategoryKey, string> = {
  SW_APPROVE_REJECT: "Luồng duyệt, từ chối & chỉ đọc",
  SW_RECIPIENT_ELIGIBILITY_GUARD: "Điều kiện nhân sự nhận ca & kỹ năng",
  SW_TIME_FENCE_BUDGET_SCOPE: "Mốc khóa, kỳ công, ngân sách & thẩm quyền",
  SW_CONCURRENCY_CONTRACT: "Xung đột đồng thời & ranh giới hợp đồng",
  SRC_APPROVE_REJECT_QUOTA: "Duyệt, từ chối & định mức slot kỹ năng",
  SRC_TERMINAL_WITHDRAW_AUTO_CLOSE: "4 trạng thái kết thúc, thu hồi & tự động đóng",
  SRC_PROBATION_RECURRING_RESUBMIT: "Thử việc, ca định kỳ & gửi lại mã mới",
  SRC_RACE_CONCURRENCY_SCOPE: "Xung đột vòng đời ca, nguyên tử & thẩm quyền",
  LV_CONVERSION_POLICY_SNAPSHOT: "Quy đổi phút, PolicyVersion & snapshot bất biến",
  LV_DAILY_BUCKET_CAP_ORDER: "Trần ngày công 1.0 & độc lập thứ tự duyệt",
  LV_UNPAID_BALANCE_CONFLICT: "Nghỉ không lương, số dư & chặn trùng/giao thoa",
  LV_ROSTER_SWAP_CLEANUP: "Gỡ lịch phân công & đóng đổi ca theo đúng ca",
  LV_HISTORICAL_GOVERNANCE_SCOPE: "Lịch sử trước R2.0, kỳ công & phân quyền",
  LVC_APPROVE_REJECT_REVERSAL: "Duyệt hủy, từ chối & bút toán hoàn phép",
  LVC_DAILY_CAP_BUCKET_RECOMPUTE: "Tái tính trần ngày công & giữ chỗ còn lại",
  LVC_PAST_LOCKED_LIFECYCLE_GUARD: "Kỳ khóa sổ, ngày đã qua & hủy đơn PENDING",
  LVC_NO_AUTO_RESTORE_SCOPE: "Không tự xếp lại ca & xung đột phiên bản",
  XDOM_LEAVE_VS_SWAP: "Tương tác Nghỉ phép ↔ Đổi ca ↔ Hủy phép",
  XDOM_SRC_VS_ROSTER: "Tương tác Hủy ĐK ca ↔ Phát hành / Duyệt lịch",
  XDOM_MISSING_BOTH_BUCKET: "Trần phép năm dùng chung Chấm công ↔ Nghỉ phép",
  XDOM_RBAC_EFFECTIVE_SCOPE: "Ma trận phân quyền HH-728 & phạm vi chi nhánh",
  ATT_BASELINE_ACCEPTED: "Baseline Chấm công đã nghiệm thu (R1.1.1.12)",
};

export const BASELINE_R12_SCENARIO_IDS: readonly string[] = [
  ...Array.from({ length: 30 }, (_, i) => `SC-${String(i + 1).padStart(2, "0")}`),
  ...Array.from({ length: 15 }, (_, i) => `SW-${String(i + 1).padStart(2, "0")}`),
  ...Array.from({ length: 15 }, (_, i) => `SRC-${String(i + 1).padStart(2, "0")}`),
  ...Array.from({ length: 24 }, (_, i) => `LV-${String(i + 1).padStart(2, "0")}`),
  ...Array.from({ length: 12 }, (_, i) => `LVC-${String(i + 1).padStart(2, "0")}`),
  ...Array.from({ length: 8 }, (_, i) => `XDOM-${String(i + 1).padStart(2, "0")}`),
];

export const NEW_R123_FRS_SCENARIO_IDS: readonly string[] = [
  "SW-16",
  "SW-17",
  "SRC-16",
  "SRC-17",
  "SRC-18",
  "LV-25",
  "LV-26",
  "LV-27",
  "LV-28",
  "LVC-13",
  "LVC-14",
  "XDOM-09",
];

export interface RawScenarioCatalogEntry {
  id: string;
  domain: Exclude<QcDomainKey, "ATTENDANCE">;
  reqId: string;
  targetRoute: string;
  cat: QcScenarioCategoryKey;
  title: string;
  obj: string;
  packId: QcFrsAuthorityReference["packId"];
  auth: string[];
  provenance?: FrsAuthorityProvenance;
  persona?: string;
  exec: QcExecutionStatus;
  pre: string[];
  out: string[];
  guards: string[];
  expectedCodeVi: string;
  nonMutVi: string[];
  linkedXdom?: string[];
  pendingNote?: string;
  expectedStateTransitionVi?: string;
  expectedBusinessImpactVi?: string;
  reviewStepsVi?: string[];
  screenshotChecklistVi?: string[];
  verificationScopeBoundaryVi?: string;
}

const sw = (
  id: string,
  reqId: string,
  cat: QcScenarioCategoryKey,
  title: string,
  obj: string,
  auth: string[],
  exec: QcExecutionStatus,
  pre: string[],
  out: string[],
  guards: string[],
  expectedCodeVi: string,
  nonMutVi: string[],
  opts?: {
    persona?: string;
    provenance?: FrsAuthorityProvenance;
    linkedXdom?: string[];
    pendingNote?: string;
    expectedStateTransitionVi?: string;
    expectedBusinessImpactVi?: string;
    reviewStepsVi?: string[];
    screenshotChecklistVi?: string[];
    verificationScopeBoundaryVi?: string;
  }
): RawScenarioCatalogEntry => ({
  id,
  domain: "SHIFT_SWAP",
  reqId,
  targetRoute: `/manager/approvals/shift-swaps/${reqId}`,
  cat,
  title,
  obj,
  packId: "FAP-01",
  auth,
  exec,
  pre,
  out,
  guards,
  expectedCodeVi,
  nonMutVi,
  ...opts,
});

const src = (
  id: string,
  reqId: string,
  cat: QcScenarioCategoryKey,
  title: string,
  obj: string,
  auth: string[],
  exec: QcExecutionStatus,
  pre: string[],
  out: string[],
  guards: string[],
  expectedCodeVi: string,
  nonMutVi: string[],
  opts?: {
    persona?: string;
    provenance?: FrsAuthorityProvenance;
    linkedXdom?: string[];
    pendingNote?: string;
  }
): RawScenarioCatalogEntry => ({
  id,
  domain: "SHIFT_REGISTRATION_CANCELLATION",
  reqId,
  targetRoute: `/manager/approvals/shift-cancellations/${reqId}`,
  cat,
  title,
  obj,
  packId: "FAP-02",
  auth,
  exec,
  pre,
  out,
  guards,
  expectedCodeVi,
  nonMutVi,
  ...opts,
});

const lv = (
  id: string,
  reqId: string,
  cat: QcScenarioCategoryKey,
  title: string,
  obj: string,
  auth: string[],
  exec: QcExecutionStatus,
  pre: string[],
  out: string[],
  guards: string[],
  expectedCodeVi: string,
  nonMutVi: string[],
  opts?: {
    persona?: string;
    provenance?: FrsAuthorityProvenance;
    linkedXdom?: string[];
    pendingNote?: string;
  }
): RawScenarioCatalogEntry => ({
  id,
  domain: "LEAVE_REQUEST",
  reqId,
  targetRoute: `/manager/approvals/leaves/${reqId}`,
  cat,
  title,
  obj,
  packId: "FAP-03",
  auth,
  exec,
  pre,
  out,
  guards,
  expectedCodeVi,
  nonMutVi,
  ...opts,
});

const lvc = (
  id: string,
  reqId: string,
  cat: QcScenarioCategoryKey,
  title: string,
  obj: string,
  auth: string[],
  exec: QcExecutionStatus,
  pre: string[],
  out: string[],
  guards: string[],
  expectedCodeVi: string,
  nonMutVi: string[],
  opts?: {
    targetRoute?: string;
    persona?: string;
    provenance?: FrsAuthorityProvenance;
    linkedXdom?: string[];
    pendingNote?: string;
  }
): RawScenarioCatalogEntry => ({
  id,
  domain: "LEAVE_CANCEL_REQUEST",
  reqId,
  targetRoute: opts?.targetRoute ?? `/manager/approvals/leave-cancellations/${reqId}`,
  cat,
  title,
  obj,
  packId: "FAP-04",
  auth,
  exec,
  pre,
  out,
  guards,
  expectedCodeVi,
  nonMutVi,
  persona: opts?.persona,
  provenance: opts?.provenance,
  linkedXdom: opts?.linkedXdom,
  pendingNote: opts?.pendingNote,
});

export const MULTI_DOMAIN_CATALOG_ENTRIES: readonly RawScenarioCatalogEntry[] = [
  // SHIFT SWAP SW-01..SW-17
  sw(
    "SW-01",
    "SW-REQ-001",
    "SW_TIME_FENCE_BUDGET_SCOPE",
    "Yêu cầu đổi ca 1 chiều hợp lệ chờ Quản lý duyệt (bỏ qua cảnh báo Ngân sách giờ công CR-12SEP-01)",
    "Hiển thị ca nguồn, cặp nhân sự A → B, kỹ năng Thu ngân và cảnh báo ngân sách giờ công không chặn phê duyệt.",
    ["FRS §5.3", "UC_M_05", "CR-12SEP-01"],
    "EXECUTABLE_HAPPY_PATH",
    [
      "SW-2026-001 đang WAITING_MANAGER trên ca SH-SW-01 (18/11/2026 08:00-16:00, PUBLISHED, kỳ công OPEN)",
      "Người nhường Lê Minh Tuấn (NV101) -> Người nhận Phạm Thu Trang (NV102, đã xác nhận, cùng chi nhánh & có kỹ năng Thu ngân)",
      "Chi nhánh HMK Nguyễn Trãi đang bật cờ vượt ngưỡng cảnh báo Ngân sách giờ công (CR-12SEP-01)",
    ],
    [
      "Đủ điều kiện xem trước & phê duyệt; cảnh báo ngân sách hiển thị dạng lưu ý không chặn",
      "Chuyển ASG-SW-01 từ Lê Minh Tuấn sang Phạm Thu Trang, giữ nguyên kỹ năng Thu ngân",
    ],
    ["CR-12SEP-01 bỏ qua cảnh báo ngân sách nhưng vẫn kiểm tra đầy đủ Chi nhánh/Kỹ năng/Trùng lịch/Nghỉ phép"],
    "200 OK · APPROVED",
    ["Không thay đổi assignedSkillTagId (CASHIER)", "Không ảnh hưởng ca làm việc hoặc yêu cầu đổi ca khác"],
    {
      linkedXdom: ["XDOM-01", "XDOM-02"],
      expectedStateTransitionVi:
        "WAITING_MANAGER -> APPROVED (ASG-SW-01: NV101 -> NV102) hoặc WAITING_MANAGER -> REJECTED (giữ NV101) — Business Clock 12/11/2026 09:00 <= Cutoff 18/11/2026 04:00",
      expectedBusinessImpactVi:
        "Phê duyệt thành công bất chấp cảnh báo định mức giờ công chi nhánh; nhân sự đứng ca chuyển sang Phạm Thu Trang (NV102), giữ nguyên vị trí Thu ngân và không có Undo Swap. Khi từ chối, không hiện cảnh báo ngân sách trong hộp thoại Từ chối và giữ nguyên ca cho Lê Minh Tuấn (NV101).",
      reviewStepsVi: [
        "1. Nhấn 'Mở kịch bản' với Persona CHT Nguyễn Minh Anh để mở chi tiết SW-2026-001 (Ca 18/11/2026, Business Clock mô phỏng 12/11/2026 09:00).",
        "2. Kiểm tra thẻ 'Điều kiện xử lý' hiển thị Đủ điều kiện + lưu ý định mức giờ công chi nhánh (không chặn) và hướng 'Chuyển giao dự kiến' NV101 -> NV102.",
        "3. Mở thử hộp thoại 'Từ chối' để xác nhận KHÔNG có cảnh báo ngân sách, sau đó đóng lại; mở 'Duyệt đổi ca' để xác nhận CÓ cảnh báo ngân sách không chặn & cảnh báo không có Undo Swap, rồi xác nhận duyệt.",
        "4. Sau khi duyệt, kiểm tra thẻ đầu trang chuyển thành 'Kết quả xử lý' ('Đã chuyển giao ca thành công', KHÔNG còn cảnh báo ngân sách), hướng chuyển thành 'Đã chuyển giao ca' (highlight Phạm Thu Trang), thời điểm duyệt = 12/11/2026 09:00 và khi bấm 'Case tiếp theo (SW-02)' Toast của SW-01 tự biến mất.",
      ],
      screenshotChecklistVi: [
        "Ảnh 1: SW-2026-001 chờ duyệt (thẻ Điều kiện xử lý + lưu ý ngân sách CR-12SEP-01 + hướng 'Chuyển giao dự kiến').",
        "Ảnh 2: Bottom Sheet Duyệt (có cảnh báo ngân sách) vs Bottom Sheet Từ chối (không có cảnh báo ngân sách).",
        "Ảnh 3: SW-2026-001 sau duyệt (thẻ Kết quả xử lý success, không còn cảnh báo ngân sách, hướng 'Đã chuyển giao ca' highlight NV102, thời điểm 12/11/2026 09:00).",
        "Ảnh 4: Chuyển sang SW-02 xác nhận không còn Toast cũ của SW-01; kiểm tra mục QA/Đối soát phân tách Business Clock vs Actual Execution Clock.",
      ],
      verificationScopeBoundaryVi:
        "Kiểm chứng cô lập 3 nhánh (Approve, Reject, Time Fence Boundary/Commit) trên Local Demo Adapter. Lưu ý: đồng bộ thực tế với Ngân sách giờ công & Push Notification (SIMULATED) thuộc backend production; BROWSER_E2E = NOT_RUN.",
    }
  ),
  sw(
    "SW-02",
    "SW-REQ-002",
    "SW_APPROVE_REJECT",
    "Quản lý phê duyệt yêu cầu đổi ca 1 chiều hợp lệ",
    "Chuyển quyền sở hữu phân công từ A sang B, giữ nguyên kỹ năng và không có nút Hoàn tác đổi ca.",
    ["FRS §5.3", "UC_M_05", "WA-01/02"],
    "EXECUTABLE_HAPPY_PATH",
    [
      "SW-2026-002 đang WAITING_MANAGER trên ca SH-SW-02 (19/11/2026 08:00-16:00, PUBLISHED)",
      "ASG-SW-02 đang thuộc Lê Minh Tuấn (NV101, Thu ngân); Phạm Thu Trang (NV102) đã xác nhận nhận ca",
    ],
    [
      "Yêu cầu chuyển WAITING_MANAGER -> APPROVED",
      "ASG-SW-02 chuyển sang Phạm Thu Trang (NV102), giữ nguyên kỹ năng Thu ngân",
      "Không tồn tại thao tác Hoàn tác đổi ca (Undo Swap)",
    ],
    ["Ràng buộc previewToken, expectedVersion, expectedSourceAssignmentId và expectedRecipientEmployeeId"],
    "200 OK · APPROVED",
    ["Không sinh nút Undo Swap; kỹ năng vị trí CASHIER giữ nguyên", "Các ca khác của NV101/NV102 không thay đổi"],
    {
      expectedStateTransitionVi:
        "WAITING_MANAGER -> APPROVED (ASG-SW-02: NV101 -> NV102) hoặc WAITING_MANAGER -> REJECTED (giữ NV101) — Business Clock 12/11/2026 09:00 <= Cutoff 19/11/2026 04:00",
      expectedBusinessImpactVi:
        "Chuyển giao phân công nguyên tử A -> B giữ nguyên vị trí Thu ngân, không tạo bản ghi trùng, khóa vĩnh viễn không có Undo Swap; Phạm Thu Trang (NV102) đủ điều kiện tạo yêu cầu chuyển ca tiếp theo B -> C. Thông báo tới A & B ghi nhận ở trạng thái SIMULATED.",
      reviewStepsVi: [
        "1. Nhấn 'Mở kịch bản' với Persona CHT Nguyễn Minh Anh để mở SW-2026-002 (Ca 19/11/2026, Business Clock mô phỏng 12/11/2026 09:00); xác nhận không còn Toast mang sang từ SW-01.",
        "2. Đối soát thẻ 'Điều kiện xử lý' (không có cảnh báo ngân sách), hướng 'Chuyển giao dự kiến' và Nhân sự đứng ca hiện tại = Lê Minh Tuấn.",
        "3. Nhấn 'Duyệt đổi ca', kiểm tra Bottom Sheet Xem trước không có Undo Swap và xác nhận; đối chiếu thẻ đầu trang đổi sang 'Kết quả xử lý' ('Đã chuyển giao ca thành công'), hướng 'Đã chuyển giao ca' highlight NV102 và thời điểm duyệt = 12/11/2026 09:00.",
        "4. Khôi phục kịch bản SW-02, kiểm tra nhánh 'Từ chối' (thẻ 'Yêu cầu đã bị từ chối', hướng 'Không chuyển giao ca' highlight NV101, không có mũi tên 'Nhường ca dự kiến') và mở QA/Đối soát xem trạng thái Notification = SIMULATED.",
      ],
      screenshotChecklistVi: [
        "Ảnh 1: Chi tiết SW-2026-002 trước duyệt (không dính Toast từ SW-01, hướng 'Chuyển giao dự kiến', Nhân sự đứng ca = Lê Minh Tuấn).",
        "Ảnh 2: Bottom Sheet Xác nhận phê duyệt hiển thị tác động phân công và cảnh báo không có Undo Swap.",
        "Ảnh 3: SW-2026-002 sau duyệt (thẻ Kết quả xử lý 'Đã chuyển giao ca thành công', hướng 'Đã chuyển giao ca' highlight NV102, thời điểm 12/11/2026 09:00, Lịch sử xử lý mở rộng).",
        "Ảnh 4: SW-2026-002 nhánh Từ chối (thẻ 'Yêu cầu đã bị từ chối', hướng 'Không chuyển giao ca' highlight NV101, không có thanh nút hành động).",
      ],
      verificationScopeBoundaryVi:
        "Kiểm chứng cô lập 3 nhánh (Approve + Chainability B -> C, Reject, Time Fence Boundary/Commit) trên Local Demo Adapter. Push Notification tới A & B là SIMULATED (chưa tích hợp production); BROWSER_E2E = NOT_RUN.",
    }
  ),
  sw(
    "SW-03",
    "SW-REQ-003",
    "SW_APPROVE_REJECT",
    "Quản lý từ chối yêu cầu đổi ca có nhập lý do",
    "Từ chối đổi ca bắt buộc nhập lý do >= 3 ký tự (sau khi trim), khóa nút xác nhận khi chưa hợp lệ và giữ nguyên phân công ca cho nhân viên A.",
    ["FRS §5.3", "UC_M_05"],
    "EXECUTABLE_GUARD_OR_REJECT_PATH",
    [
      "SW-2026-003 đang WAITING_MANAGER trên ca SH-SW-03 (20/11/2026 08:00-16:00)",
      "ASG-SW-03 đang thuộc Lê Minh Tuấn (NV101, Thu ngân)",
    ],
    [
      "Khi lý do trống, chỉ có khoảng trắng hoặc < 3 ký tự (sau trim): nút 'Xác nhận từ chối' bị disable (không tô đỏ) và bị chặn 422 REJECT_REASON_REQUIRED",
      "Khi nhập lý do hợp lệ (>= 3 ký tự): nút 'Xác nhận từ chối' bật, yêu cầu -> REJECTED, ASG-SW-03 vẫn thuộc Lê Minh Tuấn (NV101), Audit ghi nhận sự kiện từ chối",
    ],
    ["Bắt buộc nhập lý do từ chối >= 3 ký tự sau khi trim (disable nút + chặn 422 REJECT_REASON_REQUIRED)"],
    "200 OK · REJECTED",
    ["Chủ sở hữu ASG-SW-03 giữ nguyên EMP-A01 (Lê Minh Tuấn)", "Kỹ năng và lịch phân công của NV102 không biến đổi"],
    {
      expectedStateTransitionVi: "WAITING_MANAGER -> REJECTED (ASG-SW-03 giữ nguyên NV101)",
      expectedBusinessImpactVi:
        "Đóng yêu cầu ở trạng thái Đã từ chối kèm lý do lưu audit; giữ nguyên lịch phân công gốc của Lê Minh Tuấn.",
      reviewStepsVi: [
        "1. Nhấn 'Mở kịch bản' với Persona CHT Nguyễn Minh Anh để mở SW-2026-003.",
        "2. Nhấn 'Từ chối' ở thanh cuối màn hình để mở Bottom Sheet Xác nhận từ chối.",
        "3. Khi ô lý do còn trống, chỉ nhập khoảng trắng ('   ') hoặc nhập dưới 3 ký tự ('ab'): xác nhận nút 'Xác nhận từ chối' bị vô hiệu hóa (màu xám trung tính, không tô đỏ).",
        "4. Nhập lý do từ chối hợp lệ >= 3 ký tự (VD: 'Cần giữ nhân sự ca chính') -> nút 'Xác nhận từ chối' bật sang màu đỏ và Xác nhận; kiểm tra thẻ 'Kết quả xử lý' ('Yêu cầu đã bị từ chối'), hướng 'Không chuyển giao ca' highlight Lê Minh Tuấn và Lịch sử xử lý ghi nhận sự kiện từ chối.",
      ],
      screenshotChecklistVi: [
        "Ảnh 1: Bottom Sheet Từ chối khi lý do trống / khoảng trắng: nút 'Xác nhận từ chối' ở trạng thái disabled (không tô đỏ).",
        "Ảnh 2: Bottom Sheet Từ chối sau khi nhập >= 3 ký tự: nút 'Xác nhận từ chối' được kích hoạt.",
        "Ảnh 3: Chi tiết SW-2026-003 sau khi Từ chối (Kết quả xử lý, Không chuyển giao ca, Nhân sự đứng ca vẫn = Lê Minh Tuấn).",
      ],
      verificationScopeBoundaryVi:
        "Kiểm chứng empty / whitespace / <3 ký tự / valid reject qua Local Demo Adapter (SW-03) và JSDOM Mounted UI; BROWSER_E2E = NOT_RUN.",
    }
  ),
  sw(
    "SW-04",
    "SW-REQ-004",
    "SW_APPROVE_REJECT",
    "Đối soát bản ghi lịch sử Đổi ca Đã duyệt (chỉ đọc)",
    "Hiển thị chế độ chỉ đọc cho yêu cầu đã duyệt với timeline hợp lệ (Gửi 09/11 09:00 -> Đồng ý 09/11 09:30 -> Duyệt 09/11 15:20), đủ 3 sự kiện lịch sử và không có Undo Swap.",
    ["FRS §5.3", "UC_M_05"],
    "EXECUTABLE_READ_ONLY_HISTORICAL",
    [
      "SW-2026-004 đã APPROVED (v2): gửi 09/11/2026 09:00 -> người nhận đồng ý 09/11/2026 09:30 -> CHT Nguyễn Minh Anh duyệt 09/11/2026 15:20 (trước ca 12/11/2026)",
      "ASG-SW-04 đã chuyển sang Phạm Thu Trang (NV102); Lịch sử xử lý có đủ 3 sự kiện",
    ],
    [
      "Thẻ đầu trang hiển thị 'Kết quả xử lý' ('Đã chuyển giao ca thành công'), hướng 'Đã chuyển giao ca' highlight Phạm Thu Trang (NV102)",
      "Lịch sử xử lý collapsed hiển thị '3 sự kiện · Cập nhật gần nhất: 09/11/2026 15:20 · Quản lý duyệt đổi ca' và mở rộng đủ 3 sự kiện theo đúng trình tự; không tạo thêm audit khi mở xem",
      "Ẩn hoàn toàn thanh nút Duyệt/Từ chối và không có nút Undo Swap",
    ],
    ["Chặn mọi thao tác commit lại (409 SWAP_NOT_ACTIONABLE) & kiểm tra toàn vẹn timeline lịch sử"],
    "409 SWAP_NOT_ACTIONABLE",
    ["Trạng thái APPROVED, phân công ASG-SW-04 và nhật ký 3 sự kiện không biến đổi khi truy cập"],
    {
      expectedStateTransitionVi: "APPROVED -> APPROVED (Chỉ đọc; chặn mọi thao tác lặp 409 SWAP_NOT_ACTIONABLE)",
      expectedBusinessImpactVi:
        "Bảo toàn bất biến bản ghi lịch sử đã duyệt với timeline và nhật ký kiểm toán đầy đủ; không cho phép duyệt/từ chối lại hoặc hoàn tác đổi ca.",
      reviewStepsVi: [
        "1. Nhấn 'Mở kịch bản' để mở SW-2026-004 ở trạng thái Đã duyệt.",
        "2. Kiểm tra thẻ 'Kết quả xử lý' đầu trang, thời điểm gửi 09/11/2026 09:00, người nhận đồng ý 09/11/2026 09:30, thời điểm duyệt 09/11/2026 15:20, hướng 'Đã chuyển giao ca' và Nhân sự đứng ca hiện tại = Phạm Thu Trang (NV102).",
        "3. Kiểm tra thẻ 'Lịch sử xử lý' mặc định collapsed hiển thị '3 sự kiện' và sự kiện gần nhất '09/11/2026 15:20 · Quản lý duyệt đổi ca'; chạm mở rộng để đối chiếu đủ 3 sự kiện theo thứ tự.",
        "4. Xác nhận cuối màn hình KHÔNG hiển thị thanh nút Duyệt / Từ chối, KHÔNG có Undo Swap và việc mở lại không làm tăng số sự kiện.",
      ],
      screenshotChecklistVi: [
        "Ảnh 1: Phần đầu SW-2026-004 (Kết quả xử lý APPROVED, Thời điểm gửi 09/11/2026 09:00, Nhân sự đứng ca = Phạm Thu Trang).",
        "Ảnh 2: Hướng 'Đã chuyển giao ca' highlight NV102 + Lịch sử xử lý collapsed ('3 sự kiện · 09/11/2026 15:20 · Quản lý duyệt đổi ca').",
        "Ảnh 3: Lịch sử xử lý mở rộng đủ 3 sự kiện theo thứ tự thời gian và không có thanh nút hành động cuối trang.",
      ],
      verificationScopeBoundaryVi:
        "Kiểm chứng bản ghi lịch sử chỉ đọc, trình tự thời gian, đủ 3 sự kiện audit và chặn 409 SWAP_NOT_ACTIONABLE với 0 biến đổi trên Local Demo Adapter.",
    }
  ),
  sw(
    "SW-05",
    "SW-REQ-005",
    "SW_APPROVE_REJECT",
    "Đối soát bản ghi lịch sử Đổi ca Đã từ chối (chỉ đọc)",
    "Hiển thị chỉ đọc với timeline hợp lệ (Gửi 09/11 09:00 -> Đồng ý 09/11 09:30 -> Từ chối 09/11 16:10), đủ 3 sự kiện lịch sử, kèm lý do từ chối và giữ nguyên chủ sở hữu gốc.",
    ["FRS §5.3", "UC_M_05"],
    "EXECUTABLE_READ_ONLY_HISTORICAL",
    [
      "SW-2026-005 đã REJECTED (v2): gửi 09/11/2026 09:00 -> người nhận đồng ý 09/11/2026 09:30 -> CHT Nguyễn Minh Anh từ chối 09/11/2026 16:10 (trước ca 13/11/2026)",
      "ASG-SW-05 vẫn thuộc Lê Minh Tuấn (NV101); Lịch sử xử lý có đủ 3 sự kiện",
    ],
    [
      "Thẻ đầu trang hiển thị 'Kết quả xử lý' ('Yêu cầu đã bị từ chối') kèm lý do, hướng 'Không chuyển giao ca' highlight Lê Minh Tuấn (NV101)",
      "Lịch sử xử lý collapsed hiển thị '3 sự kiện · Cập nhật gần nhất: 09/11/2026 16:10 · Quản lý từ chối đổi ca' và mở rộng đủ 3 sự kiện; không tạo thêm audit khi mở xem",
      "Ẩn hoàn toàn thanh nút quyết định",
    ],
    ["Chặn mọi thao tác commit lại (409 SWAP_NOT_ACTIONABLE) & kiểm tra toàn vẹn timeline lịch sử"],
    "409 SWAP_NOT_ACTIONABLE",
    ["Trạng thái REJECTED, phân công ASG-SW-05 và nhật ký 3 sự kiện không biến đổi khi truy cập"],
    {
      expectedStateTransitionVi: "REJECTED -> REJECTED (Chỉ đọc; chặn mọi thao tác lặp 409 SWAP_NOT_ACTIONABLE)",
      expectedBusinessImpactVi:
        "Bảo toàn bất biến bản ghi lịch sử đã từ chối với timeline và nhật ký kiểm toán đầy đủ, giữ nguyên quyền đứng ca gốc của Lê Minh Tuấn.",
      reviewStepsVi: [
        "1. Nhấn 'Mở kịch bản' để mở SW-2026-005 ở trạng thái Đã từ chối.",
        "2. Kiểm tra thẻ 'Kết quả xử lý' hiển thị đúng lý do từ chối, thời điểm gửi 09/11/2026 09:00, người nhận đồng ý 09/11/2026 09:30, thời điểm từ chối 09/11/2026 16:10, hướng 'Không chuyển giao ca' và Nhân sự đứng ca = Lê Minh Tuấn (NV101).",
        "3. Kiểm tra thẻ 'Lịch sử xử lý' mặc định collapsed hiển thị '3 sự kiện' và sự kiện gần nhất '09/11/2026 16:10 · Quản lý từ chối đổi ca'; chạm mở rộng để đối chiếu đủ 3 sự kiện theo thứ tự.",
        "4. Xác nhận cuối màn hình KHÔNG hiển thị thanh nút Duyệt / Từ chối và việc mở lại không tạo thêm audit event.",
      ],
      screenshotChecklistVi: [
        "Ảnh 1: Phần đầu SW-2026-005 (Kết quả xử lý REJECTED kèm lý do từ chối, Thời điểm gửi 09/11/2026 09:00, Nhân sự đứng ca = Lê Minh Tuấn).",
        "Ảnh 2: Hướng 'Không chuyển giao ca' highlight NV101 + Lịch sử xử lý collapsed ('3 sự kiện · 09/11/2026 16:10 · Quản lý từ chối đổi ca').",
        "Ảnh 3: Lịch sử xử lý mở rộng đủ 3 sự kiện theo thứ tự thời gian và không có thanh nút hành động cuối trang.",
      ],
      verificationScopeBoundaryVi:
        "Kiểm chứng bản ghi lịch sử chỉ đọc, trình tự thời gian, đủ 3 sự kiện audit và chặn 409 SWAP_NOT_ACTIONABLE với 0 biến đổi trên Local Demo Adapter.",
    }
  ),
  sw(
    "SW-06",
    "SW-REQ-006",
    "SW_RECIPIENT_ELIGIBILITY_GUARD",
    "Người nhận ca chưa xác nhận đồng ý (Chờ đồng nghiệp)",
    "Chặn Quản lý phê duyệt hoặc từ chối khi đồng nghiệp nhận ca chưa xác nhận (peerAccepted = false).",
    ["FRS §5.3", "UC_E_06"],
    "EXECUTABLE_GUARD_OR_REJECT_PATH",
    [
      "SW-2026-006 ở trạng thái WAITING_PEER (peerAccepted = false)",
      "ASG-SW-06 vẫn thuộc Lê Minh Tuấn (NV101)",
    ],
    [
      "Quản lý chỉ xem trạng thái 'Chờ đồng nghiệp'; thẻ Điều kiện xử lý giải thích đang chờ người nhận xác nhận",
      "Ẩn hoàn toàn thanh nút Duyệt / Từ chối",
    ],
    ["409 SWAP_NOT_ACTIONABLE · PEER_ACCEPTED = false"],
    "409 SWAP_NOT_ACTIONABLE (PEER_ACCEPTED)",
    ["SW-REQ-006 giữ nguyên WAITING_PEER; ASG-SW-06 giữ nguyên EMP-A01; nhật ký không đổi"],
    {
      expectedStateTransitionVi: "WAITING_PEER -> WAITING_PEER (Chặn 409 SWAP_NOT_ACTIONABLE)",
      expectedBusinessImpactVi:
        "Đảm bảo luồng 2 bước bắt buộc: Đồng nghiệp phải xác nhận đồng ý trước khi Quản lý có thể xét duyệt.",
      reviewStepsVi: [
        "1. Nhấn 'Mở kịch bản' để mở SW-2026-006.",
        "2. Kiểm tra thẻ 'Điều kiện xử lý' hiển thị trạng thái chờ ('Đang chờ người nhận xác nhận') và khối Người nhận ca hiển thị 'Chờ người nhận xác nhận'.",
        "3. Mở rộng 'Xem chi tiết kiểm tra' trong thẻ Điều kiện xử lý để đối chiếu mục 'Xác nhận của người nhận ca' ở trạng thái chưa đạt.",
        "4. Xác nhận cuối màn hình KHÔNG hiển thị nút Duyệt hoặc Từ chối.",
      ],
      screenshotChecklistVi: [
        "Ảnh 1: Chi tiết SW-2026-006 hiển thị trạng thái Chờ đồng nghiệp và thẻ Điều kiện xử lý ở trạng thái chờ.",
        "Ảnh 2: Khối Thông tin nhường ca hiển thị 'Chờ người nhận xác nhận' và không có thanh nút hành động ở cuối trang.",
      ],
      verificationScopeBoundaryVi:
        "Kiểm chứng chốt chặn 409 SWAP_NOT_ACTIONABLE (PEER_ACCEPTED = false) và 0 biến đổi trên Local Demo Adapter.",
    }
  ),
  sw(
    "SW-07",
    "SW-REQ-007",
    "SW_RECIPIENT_ELIGIBILITY_GUARD",
    "Người nhận ca đã nghỉ việc / ngừng hoạt động (INACTIVE)",
    "Chặn phê duyệt khi người nhận không còn ở trạng thái làm việc ACTIVE.",
    ["FRS §5.3", "UC_M_05"],
    "EXECUTABLE_GUARD_OR_REJECT_PATH",
    [
      "SW-2026-007 đang WAITING_MANAGER trên ca SH-SW-07 (22/11/2026)",
      "Người nhận Vũ Quang Vinh (NV105) có status = INACTIVE",
    ],
    [
      "Chặn Duyệt 422 SWAP_INELIGIBLE (RECIPIENT_ACTIVE = false); nút 'Duyệt đổi ca' bị vô hiệu hóa",
      "Giữ nút 'Từ chối' để Quản lý có thể đóng đơn không đủ điều kiện (xem SW-FIND-04 để BA xác nhận)",
    ],
    ["RECIPIENT_ACTIVE = false"],
    "422 SWAP_INELIGIBLE · RECIPIENT_ACTIVE",
    ["ASG-SW-07 giữ nguyên EMP-A01; không phát sinh chuyển ca"],
    {
      expectedStateTransitionVi: "WAITING_MANAGER -> WAITING_MANAGER (Chặn Duyệt 422 RECIPIENT_ACTIVE)",
      expectedBusinessImpactVi:
        "Ngăn tuyệt đối việc gán ca làm việc cho nhân sự đã nghỉ việc/ngừng hoạt động.",
      reviewStepsVi: [
        "1. Nhấn 'Mở kịch bản' để mở SW-2026-007.",
        "2. Kiểm tra thẻ 'Điều kiện xử lý' cảnh báo đỏ nêu rõ Vũ Quang Vinh không còn ở trạng thái làm việc (INACTIVE).",
        "3. Kiểm tra thanh cuối màn hình: nút 'Duyệt đổi ca' bị khóa kèm dòng giải thích, nút 'Từ chối' vẫn khả dụng để đóng yêu cầu.",
        "4. Chạy 'Chạy kiểm chứng' tại QC Controller để đối chiếu mã chặn 422 SWAP_INELIGIBLE và 0 biến đổi.",
      ],
      screenshotChecklistVi: [
        "Ảnh 1: Thẻ Điều kiện xử lý báo chặn INACTIVE trên SW-2026-007 (mở chi tiết kiểm tra thấy RECIPIENT_ACTIVE không đạt).",
        "Ảnh 2: Thanh quyết định cuối màn hình hiển thị nút 'Duyệt đổi ca' bị khóa và gợi ý chỉ có thể Từ chối.",
      ],
      verificationScopeBoundaryVi:
        "Kiểm chứng chốt chặn 422 SWAP_INELIGIBLE (RECIPIENT_ACTIVE) trên Local Demo Adapter. Xem thêm SW-FIND-04 về chính sách cho phép Từ chối đơn không đủ điều kiện.",
    }
  ),
  sw(
    "SW-08",
    "SW-REQ-008",
    "SW_RECIPIENT_ELIGIBILITY_GUARD",
    "Người nhận không có chi nhánh ca nguồn trong danh sách chi nhánh làm việc",
    "Chặn phê duyệt khi chi nhánh ca nguồn (HMK Nguyễn Trãi) không nằm trong activeWorkingBranchIds của người nhận.",
    ["FRS §5.3", "CR-12SEP-02"],
    "EXECUTABLE_GUARD_OR_REJECT_PATH",
    [
      "SW-2026-008 thuộc chi nhánh HMK Nguyễn Trãi (br-nt)",
      "Người nhận Đỗ Khánh Linh (NV104) chỉ có chi nhánh làm việc HMK Cầu Giấy (br-cg)",
    ],
    [
      "Chặn Duyệt 422 SWAP_INELIGIBLE (RECIPIENT_BRANCH = false)",
      "Hiển thị rõ nguyên nhân khác chi nhánh làm việc và khóa nút Duyệt đổi ca",
    ],
    ["RECIPIENT_BRANCH = false"],
    "422 SWAP_INELIGIBLE · RECIPIENT_BRANCH",
    ["ASG-SW-08 giữ nguyên EMP-A01; chi nhánh phân công không đổi"],
    {
      expectedStateTransitionVi: "WAITING_MANAGER -> WAITING_MANAGER (Chặn Duyệt 422 RECIPIENT_BRANCH)",
      expectedBusinessImpactVi:
        "Bảo đảm người nhận ca phải được phân công làm việc hợp lệ tại chi nhánh phát sinh ca nguồn theo CR-12SEP-02.",
      reviewStepsVi: [
        "1. Nhấn 'Mở kịch bản' để mở SW-2026-008.",
        "2. Kiểm tra thẻ 'Điều kiện xử lý' báo chặn rõ Đỗ Khánh Linh chỉ làm việc tại HMK Cầu Giấy, không bao gồm HMK Nguyễn Trãi.",
        "3. Mở phần 'Thông tin kỹ thuật / QA / Đối soát' cuối trang để đối chiếu Recipient Working Branches = HMK Cầu Giấy.",
        "4. Xác nhận nút 'Duyệt đổi ca' bị khóa.",
      ],
      screenshotChecklistVi: [
        "Ảnh 1: Thẻ Điều kiện xử lý báo chặn RECIPIENT_BRANCH rõ tiếng Việt trên SW-2026-008.",
        "Ảnh 2: Thanh quyết định khóa nút Duyệt đổi ca + đối chiếu Recipient Working Branches.",
      ],
      verificationScopeBoundaryVi:
        "Kiểm chứng chốt chặn 422 SWAP_INELIGIBLE (RECIPIENT_BRANCH) và 0 biến đổi trên Local Demo Adapter.",
    }
  ),
  sw(
    "SW-09",
    "SW-REQ-009",
    "SW_RECIPIENT_ELIGIBILITY_GUARD",
    "Người nhận thiếu đúng kỹ năng vị trí chuyển nhượng (Thu ngân vs chỉ có Pha chế)",
    "Kiểm tra đúng assignedSkillTagId của phân công chuyển nhượng, tuyệt đối không có Admin Skill Override.",
    ["FRS §5.3", "CR-12SEP-01/02"],
    "EXECUTABLE_GUARD_OR_REJECT_PATH",
    [
      "ASG-SW-09 có vị trí chuyển nhượng là Thu ngân (CASHIER)",
      "Người nhận Hoàng Gia Huy (NV103) chỉ có kỹ năng Pha chế (BARISTA)",
    ],
    [
      "Chặn Duyệt 422 SWAP_INELIGIBLE (RECIPIENT_EXACT_SKILL = false)",
      "Hiển thị rõ người nhận chưa có kỹ năng Thu ngân và không hỗ trợ ngoại lệ bỏ qua kỹ năng",
    ],
    ["RECIPIENT_EXACT_SKILL = false — Không có Admin Skill Override"],
    "422 SWAP_INELIGIBLE · RECIPIENT_EXACT_SKILL",
    ["ASG-SW-09 giữ nguyên EMP-A01 và kỹ năng CASHIER"],
    {
      expectedStateTransitionVi: "WAITING_MANAGER -> WAITING_MANAGER (Chặn Duyệt 422 RECIPIENT_EXACT_SKILL)",
      expectedBusinessImpactVi:
        "Bảo vệ chất lượng vị trí chuyên môn trên ca: chỉ nhân sự có đúng kỹ năng Thu ngân mới được nhận ca Thu ngân; không có nút bỏ qua kỹ năng.",
      reviewStepsVi: [
        "1. Nhấn 'Mở kịch bản' để mở SW-2026-009.",
        "2. Kiểm tra thẻ 'Điều kiện xử lý' nêu rõ Hoàng Gia Huy chưa có kỹ năng Thu ngân (hiện có: Pha chế) và không hỗ trợ ngoại lệ bỏ qua kỹ năng.",
        "3. Xác nhận nút 'Duyệt đổi ca' bị khóa và không tồn tại tùy chọn Admin Skill Override.",
      ],
      screenshotChecklistVi: [
        "Ảnh 1: Thẻ Điều kiện xử lý báo chặn thiếu kỹ năng Thu ngân trên SW-2026-009.",
        "Ảnh 2: Thanh quyết định khóa nút Duyệt đổi ca (không có nút bỏ qua kỹ năng).",
      ],
      verificationScopeBoundaryVi:
        "Kiểm chứng chốt chặn 422 SWAP_INELIGIBLE (RECIPIENT_EXACT_SKILL) và 0 biến đổi trên Local Demo Adapter.",
    }
  ),
  sw(
    "SW-10",
    "SW-REQ-010",
    "SW_RECIPIENT_ELIGIBILITY_GUARD",
    "Người nhận đang có ca phân công trùng khung giờ",
    "Chặn phê duyệt đổi ca gây trùng lịch phân công cho người nhận.",
    ["FRS §5.3", "UC_M_05"],
    "EXECUTABLE_GUARD_OR_REJECT_PATH",
    [
      "Ca nguồn SH-SW-10 ngày 25/11/2026 (08:00-16:00)",
      "Người nhận Ngô Bảo Châu (NV106) đã có ca phân công ACTIVE SH-SW-10-CONFLICT (10:00-18:00 cùng ngày 25/11/2026)",
    ],
    [
      "Chặn Duyệt 422 SWAP_INELIGIBLE (NO_SCHEDULE_OVERLAP = false)",
      "Hiển thị rõ thông tin ca trùng (Tên ca, Ngày công & khung giờ, Chi nhánh) trong phạm vi dữ liệu cho phép và khóa nút Duyệt đổi ca",
    ],
    ["NO_SCHEDULE_OVERLAP = false"],
    "422 SWAP_INELIGIBLE · NO_SCHEDULE_OVERLAP",
    ["ASG-SW-10 và ASG-SW-10-CONFLICT không thay đổi"],
    {
      expectedStateTransitionVi: "WAITING_MANAGER -> WAITING_MANAGER (Chặn Duyệt 422 NO_SCHEDULE_OVERLAP)",
      expectedBusinessImpactVi:
        "Ngăn trùng lịch phân công đồng thời của cùng một nhân sự trên hai khung giờ giao thoa, đồng thời cung cấp ngữ cảnh ca trùng ngay trong phạm vi phân quyền.",
      reviewStepsVi: [
        "1. Nhấn 'Mở kịch bản' để mở SW-2026-010.",
        "2. Kiểm tra thẻ 'Điều kiện xử lý' báo chặn trùng giờ và hiển thị thông tin ca trùng của người nhận (Ca Giữa Ngày · 25/11/2026 · 10:00 - 18:00 · HMK Nguyễn Trãi) cả trong thẻ tóm tắt lẫn ngăn 'Xem chi tiết điều kiện'.",
        "3. Xác nhận nút 'Duyệt đổi ca' bị khóa; nút 'Từ chối' vẫn khả dụng nếu đúng thẩm quyền và không thay đổi Assignment Ownership.",
      ],
      screenshotChecklistVi: [
        "Ảnh 1: Thẻ Điều kiện xử lý báo chặn trùng lịch phân công kèm tên ca, ngày công, khung giờ, chi nhánh trên SW-2026-010.",
        "Ảnh 2: Ngăn 'Xem chi tiết điều kiện' + Thanh quyết định khóa nút Duyệt đổi ca.",
      ],
      verificationScopeBoundaryVi:
        "Kiểm chứng chốt chặn giao thoa khoảng thời gian phân công (422 NO_SCHEDULE_OVERLAP) và bảo vệ Data Visibility scope trên Local Demo Adapter.",
    }
  ),
  sw(
    "SW-11",
    "SW-REQ-011",
    "SW_RECIPIENT_ELIGIBILITY_GUARD",
    "Người nhận đang có Đơn nghỉ phép hiệu lực trùng ca",
    "Chặn chuyển ca sang nhân sự đang có đơn nghỉ phép PENDING hoặc APPROVED trùng khung giờ.",
    ["FRS §5.3", "HH-783 R2.0"],
    "EXECUTABLE_GUARD_OR_REJECT_PATH",
    [
      "Ca nguồn SH-SW-11 ngày 26/11/2026 (08:00-16:00)",
      "Người nhận Trịnh Hải Đăng (NV107) đã có đơn nghỉ phép APPROVED trùng khung giờ ngày 26/11/2026",
    ],
    [
      "Chặn Duyệt 422 SWAP_INELIGIBLE (NO_CONFLICTING_LEAVE = false)",
      "Hiển thị thông điệp rõ ràng về đơn nghỉ phép đã duyệt trùng khung giờ, mã đơn LV-2026-SW11 và liên kết xem chi tiết khi actor có quyền Xem Đơn nghỉ phép trong phạm vi chi nhánh",
    ],
    ["NO_CONFLICTING_LEAVE = false"],
    "422 SWAP_INELIGIBLE · NO_CONFLICTING_LEAVE",
    ["ASG-SW-11 giữ nguyên EMP-A01; đơn nghỉ phép trùng giờ của NV107 không đổi"],
    {
      linkedXdom: ["XDOM-01", "XDOM-02"],
      expectedStateTransitionVi: "WAITING_MANAGER -> WAITING_MANAGER (Chặn Duyệt 422 NO_CONFLICTING_LEAVE)",
      expectedBusinessImpactVi:
        "Ngăn chuyển ca sang nhân sự đang nghỉ phép hoặc chờ duyệt nghỉ phép trùng ca; bảo toàn tính nhất quán giữa Đổi ca và Nghỉ phép mà không mở rộng Data Visibility.",
      reviewStepsVi: [
        "1. Nhấn 'Mở kịch bản' để mở SW-2026-011.",
        "2. Kiểm tra thẻ 'Điều kiện xử lý' hiển thị thông điệp 'Người nhận có đơn nghỉ phép đã duyệt trùng với khung giờ ca này.', mã đơn LV-2026-SW11 và nút 'Xem chi tiết đơn nghỉ phép' (khi có quyền canViewLeaveRequests + đúng phạm vi chi nhánh).",
        "3. Xác nhận nút 'Duyệt đổi ca' bị khóa; thử mở liên kết xem đơn nghỉ phép LV-2026-SW11 nếu cần đối chiếu.",
      ],
      screenshotChecklistVi: [
        "Ảnh 1: Thẻ Điều kiện xử lý báo chặn trùng đơn nghỉ phép kèm mã LV-2026-SW11 và liên kết Xem chi tiết trên SW-2026-011.",
        "Ảnh 2: Thanh quyết định khóa nút Duyệt đổi ca.",
      ],
      verificationScopeBoundaryVi:
        "Kiểm chứng chốt chặn 422 NO_CONFLICTING_LEAVE và phạm vi hiển thị liên kết Đơn nghỉ phép trên Local Demo Adapter (liên kết XDOM-01/XDOM-02).",
    }
  ),
  sw(
    "SW-12",
    "SW-REQ-012",
    "SW_TIME_FENCE_BUDGET_SCOPE",
    "Yêu cầu đổi ca quá mốc khóa thời gian (Time Fence)",
    "Chặn phê duyệt khi đã vượt mốc khóa đổi ca trước giờ vào ca.",
    ["FRS §5.3", "UC_E_06"],
    "EXECUTABLE_GUARD_OR_REJECT_PATH",
    [
      "SW-2026-012 đang WAITING_MANAGER trên ca SH-SW-12 (14/11/2026)",
      "timeFenceSatisfied = false ('Đã quá hạn mốc khóa đổi ca (14/11/2026 04:00)')",
    ],
    [
      "Chặn Duyệt 422 SWAP_INELIGIBLE (TIME_FENCE = false)",
      "Khóa nút Duyệt đổi ca; Quản lý vẫn thấy rõ mốc quá hạn và có thể Từ chối để đóng đơn (xem OPEN-BA-09 để BA chốt quy tắc EXPIRED tự động)",
    ],
    ["TIME_FENCE = false"],
    "422 SWAP_INELIGIBLE · TIME_FENCE",
    ["ASG-SW-12 giữ nguyên EMP-A01"],
    {
      expectedStateTransitionVi: "WAITING_MANAGER -> WAITING_MANAGER (Chặn Duyệt 422 TIME_FENCE)",
      expectedBusinessImpactVi:
        "Ngăn phê duyệt đổi ca sau khi đã vượt mốc khóa thời gian cho phép trước giờ vào ca.",
      reviewStepsVi: [
        "1. Nhấn 'Mở kịch bản' để mở SW-2026-012.",
        "2. Kiểm tra thẻ 'Điều kiện xử lý' hiển thị rõ thông báo đã quá hạn mốc khóa đổi ca (14/11/2026 04:00).",
        "3. Xác nhận nút 'Duyệt đổi ca' bị khóa; đối chiếu thêm mục OPEN-BA-09 (quá hạn giữ WAITING_MANAGER cho phép Từ chối hay tự chuyển EXPIRED).",
      ],
      screenshotChecklistVi: [
        "Ảnh 1: Thẻ Điều kiện xử lý báo quá hạn mốc khóa đổi ca trên SW-2026-012.",
        "Ảnh 2: Thanh quyết định khóa nút Duyệt đổi ca.",
      ],
      verificationScopeBoundaryVi:
        "Kiểm chứng chốt chặn 422 TIME_FENCE trên Local Demo Adapter. Quy tắc batch/job tự động chuyển trạng thái EXPIRED thuộc OPEN-BA-09 (SOURCE_CLAUSE_PENDING).",
      pendingNote:
        "OPEN-BA-09 (SOURCE_CLAUSE_PENDING): Cần Human BA xác nhận yêu cầu quá mốc khóa giữ WAITING_MANAGER (chặn Duyệt, cho phép Từ chối) hay hệ thống tự đóng EXPIRED.",
    }
  ),
  sw(
    "SW-13",
    "SW-REQ-013",
    "SW_CONCURRENCY_CONTRACT",
    "Xung đột phiên bản / xử lý đồng thời (Stale Version / Concurrent Commit)",
    "Chặn ghi đè hoặc chuyển ca hai lần khi phiên bản thay đổi giữa Xem trước và Xác nhận.",
    ["FRS §5.3", "FAP-00 §6"],
    "EXECUTABLE_GUARD_OR_REJECT_PATH",
    [
      "SW-2026-013 đang WAITING_MANAGER (v1)",
      "Giữa bước Xem trước (v1) và Xác nhận, version bản ghi tăng lên v2 (mô phỏng phiên xử lý đồng thời)",
    ],
    [
      "Trả 409 STALE_VERSION_CONFLICT, yêu cầu tải lại trước khi xử lý",
      "Không phát sinh chuyển ca sai lệch hoặc ghi đè",
    ],
    ["expectedVersion & previewToken re-validation"],
    "409 STALE_VERSION_CONFLICT",
    ["ASG-SW-13 giữ nguyên EMP-A01 sau lỗi 409"],
    {
      expectedStateTransitionVi: "WAITING_MANAGER (v1 preview vs v2 live) -> Chặn 409 STALE_VERSION_CONFLICT",
      expectedBusinessImpactVi:
        "Đảm bảo an toàn xử lý đồng thời (optimistic concurrency): ngăn 2 quản lý duyệt chồng lấn hoặc duyệt trên snapshot cũ.",
      reviewStepsVi: [
        "1. Nhấn 'Chạy kiểm chứng' trên thẻ SW-13 để thực thi mô phỏng mở Preview v1 -> tăng version v2 -> commit v1 và đối chiếu Deep Assertions 409 STALE_VERSION_CONFLICT.",
        "2. Nhấn 'Mở kịch bản' để kiểm tra giao diện SW-2026-013 và mở 'Thông tin kỹ thuật / QA / Đối soát' kiểm tra Version = v1.",
        "3. Đối chiếu mã lỗi 409 và xác nhận chủ sở hữu ASG-SW-13 không bị ghi đè.",
      ],
      screenshotChecklistVi: [
        "Ảnh 1: Thẻ SW-13 trong QC Controller đã mở 'Chi tiết QC' hiển thị Bằng chứng kiểm chứng sâu 409 STALE_VERSION_CONFLICT và 0 đột biến.",
        "Ảnh 2: Màn hình chi tiết SW-2026-013 hiển thị trạng thái chờ duyệt sạch và Version trong ngăn kỹ thuật thu gọn.",
      ],
      verificationScopeBoundaryVi:
        "Kiểm chứng xung đột phiên bản lạc quan (expectedVersion + previewToken) trên Local Demo Adapter. Khóa mức DB row-lock thuộc backend production.",
    }
  ),
  sw(
    "SW-14",
    "SW-REQ-014",
    "SW_TIME_FENCE_BUDGET_SCOPE",
    "Chặn tự duyệt (Self-Approval), sai quyền miền (RBAC) và ngoài phạm vi chi nhánh",
    "CHT không được tự duyệt đơn của chính mình; QL chuyên chấm công bị chặn 403; CHT chi nhánh khác bị chặn 403 OUT_OF_DATA_SCOPE.",
    ["HH-728 v1.1", "FRS §5.3"],
    "EXECUTABLE_GUARD_OR_REJECT_PATH",
    [
      "SW-2026-014 có Người nhường ca là chính CHT Nguyễn Minh Anh (MGR-CHT-01) tại HMK Nguyễn Trãi",
      "Đối chiếu 3 Persona chặn: CHT tự duyệt (422), QL chỉ quyền chấm công (403), CHT Quận 1 ngoài phạm vi (403)",
    ],
    [
      "CHT (mgr-cht-nt) bị chặn 422 SELF_APPROVAL_FORBIDDEN và ẩn thanh quyết định",
      "QL chấm công (mgr-ticket-only) bị chặn 403 FORBIDDEN_SHIFT_SWAP_APPROVE",
      "CHT Quận 1 (mgr-out-of-scope) bị chặn 403 OUT_OF_DATA_SCOPE",
      "Supervisor Cụm (mgr-sup-hn) nhìn thấy và xử lý hợp lệ",
    ],
    ["canApproveShiftSwaps + Effective Data Scope + Self-Approval Guard"],
    "422 SELF_APPROVAL_FORBIDDEN / 403 FORBIDDEN",
    ["Khi CHT/QL trái quyền thao tác, SW-REQ-014 và ASG-SW-14 không biến đổi"],
    {
      linkedXdom: ["XDOM-08"],
      expectedStateTransitionVi: "WAITING_MANAGER -> WAITING_MANAGER (Chặn 422 tự duyệt / 403 sai quyền / 403 ngoài phạm vi)",
      expectedBusinessImpactVi:
        "Thực thi phân tách nhiệm vụ (segregation of duties) và phạm vi dữ liệu hiệu lực HH-728 trên toàn bộ hành động xem/duyệt Đổi ca.",
      reviewStepsVi: [
        "1. Nhấn 'Mở kịch bản' (tự kích hoạt Persona CHT Nguyễn Minh Anh — chính là người gửi đơn SW-2026-014).",
        "2. Kiểm tra thẻ 'Điều kiện xử lý' cảnh báo đỏ chặn tự duyệt kèm thông điệp 'Yêu cầu của bạn cần được cấp quản lý có thẩm quyền xử lý.' và ẩn hoàn toàn thanh nút quyết định (chặn cả Duyệt và Từ chối).",
        "3. Chuyển Persona sang 'Quản lý chỉ có quyền chấm công' hoặc 'CHT Quận 1' (từ Hồ sơ / Bộ chuyển Persona) để kiểm tra màn hình chặn truy cập theo quyền / phạm vi.",
        "4. Chạy 'Chạy kiểm chứng' tại QC Controller để kiểm chứng đồng thời cả 3 chốt chặn 422/403/403.",
      ],
      screenshotChecklistVi: [
        "Ảnh 1: SW-2026-014 dưới Persona CHT Nguyễn Minh Anh hiển thị chặn tự duyệt kèm thông điệp hướng dẫn và ẩn Sticky Decision Footer.",
        "Ảnh 2: Bằng chứng kiểm chứng sâu SW-14 trong QC Controller xác nhận đủ 3 chốt chặn (422 Self-Approval Approve+Reject, 403 RBAC, 403 Out-of-Scope).",
      ],
      verificationScopeBoundaryVi:
        "Kiểm chứng 3 chốt chặn phân quyền đa Persona (bao gồm chặn cả Approve và Reject tự xử lý tại preview & commit) trên Local Demo Adapter (liên kết XDOM-08).",
    }
  ),
  sw(
    "SW-15",
    "SW-REQ-015",
    "SW_CONCURRENCY_CONTRACT",
    "Yêu cầu hoán đổi ca hai chiều (A ↔ B) — TWO_WAY_SWAP_CONTRACT_PENDING",
    "Minh bạch ranh giới hợp đồng: khóa phê duyệt và không bịa logic hoán đổi 2 ca khi chưa có contract hoàn chỉnh.",
    ["FRS §5.3", "LEGACY-06", "FAP-01 §4"],
    "CONTRACT_PENDING",
    [
      "SW-2026-015 có swapMode = TWO_WAY_EXCHANGE trên ca SH-SW-15 (29/11/2026)",
      "Trạng thái hợp đồng backend cho hoán đổi hai chiều đang là TWO_WAY_SWAP_CONTRACT_PENDING (OPEN-SW-15)",
    ],
    [
      "Chốt chặn đã được kiểm chứng: trả 422 TWO_WAY_SWAP_CONTRACT_PENDING (phân loại CONTRACT_PENDING_GUARD_PASS)",
      "Hiển thị rõ trên UI rằng đổi ca hai chiều đang chờ hoàn thiện quy trình hệ thống và khóa nút Duyệt đổi ca",
    ],
    ["TWO_WAY_SWAP_CONTRACT_PENDING (422)"],
    "422 TWO_WAY_SWAP_CONTRACT_PENDING",
    ["SW-REQ-015 và ASG-SW-15 giữ nguyên chủ sở hữu, 0 biến đổi phân công"],
    {
      provenance: "SOURCE_CLAUSE_PENDING",
      pendingNote:
        "Luồng đổi ca hai chiều chưa có contract hoàn chỉnh (OPEN-SW-15). Quan sát BA (SW-FIND-07): hiện nút Từ chối vẫn mở trên SW-15 — chờ BA xác nhận có nên khóa luôn Từ chối hay cho phép từ chối đóng đơn.",
      expectedStateTransitionVi: "WAITING_MANAGER -> WAITING_MANAGER (Fail-closed 422 TWO_WAY_SWAP_CONTRACT_PENDING)",
      expectedBusinessImpactVi:
        "Không thực hiện chuyển ca giả định một chiều cho đơn hai chiều; bảo toàn nguyên vẹn phân công gốc cho tới khi chốt hợp đồng hai chiều.",
      reviewStepsVi: [
        "1. Nhấn 'Mở kịch bản' để mở SW-2026-015.",
        "2. Kiểm tra mục 'Loại yêu cầu' = 'Đổi ca hai chiều', thẻ 'Điều kiện xử lý' cảnh báo chờ hoàn thiện quy trình hệ thống, và khu vực thông tin hiển thị 'Thông tin đổi ca hai chiều' (KHÔNG hiển thị đồ họa nhường ca một chiều hay nhãn 'Chuyển giao dự kiến').",
        "3. Xác nhận nút 'Duyệt đổi ca' bị khóa tuyệt đối (422 TWO_WAY_SWAP_CONTRACT_PENDING); nếu thực hiện Từ chối, xác nhận kết quả hiển thị 'Không thực hiện đổi ca' và giữ nguyên phân công hiện tại.",
        "4. Chạy 'Chạy kiểm chứng' tại QC Controller để xác minh phân loại trung thực CONTRACT_PENDING_GUARD_PASS (không xếp vào EXECUTABLE_FULL_PATH_PASS).",
      ],
      screenshotChecklistVi: [
        "Ảnh 1: Chi tiết SW-2026-015 hiển thị 'Thông tin đổi ca hai chiều' (không còn 'Thông tin nhường ca' / 'Chuyển giao dự kiến') và cảnh báo 'Chưa hỗ trợ đầy đủ nghiệp vụ đổi ca hai chiều'.",
        "Ảnh 2: Thanh quyết định khóa nút Duyệt đổi ca + kết quả sau Từ chối hiển thị 'Không thực hiện đổi ca' + phân loại CONTRACT_PENDING_GUARD_PASS trong QC Controller.",
      ],
      verificationScopeBoundaryVi:
        "CHỈ KIỂM CHỨNG CHỐT CHẶN AN TOÀN (CONTRACT_PENDING_GUARD_PASS / 422 TWO_WAY_SWAP_CONTRACT_PENDING) và ngữ nghĩa UI hai chiều. Luồng duyệt hoán đổi 2 ca đối xứng chưa được triển khai do thiếu contract (OPEN-SW-15).",
    }
  ),
  sw(
    "SW-16",
    "SW-REQ-016",
    "SW_APPROVE_REJECT",
    "Đổi ca nối tiếp một chiều (B → C) sau khi đã duyệt (A → B) — không có Hoàn tác đổi ca",
    "Sau khi A đã chuyển ca cho B, nếu B cần đổi tiếp phải tạo yêu cầu đổi ca mới B → C thay vì Undo Swap.",
    ["FRS §5.3", "UC_M_05", "WA-01/02", "FAP-01 §3"],
    "EXECUTABLE_HAPPY_PATH",
    [
      "SW-2026-016P (SW-SUP-16-PRIOR: Lê Minh Tuấn -> Phạm Thu Trang) đã APPROVED trên ca SH-SW-16 (ASG-SW-16-OLD = TRANSFERRED_BY_SWAP)",
      "Phạm Thu Trang (NV102) đang giữ ASG-SW-16 (ACTIVE) và gửi SW-2026-016 chuyển tiếp sang Đinh Tuấn Kiệt (NV111)",
    ],
    [
      "Duyệt SW-2026-016 chuyển ASG-SW-16 từ Phạm Thu Trang sang Đinh Tuấn Kiệt (Thu ngân)",
      "Bản ghi lịch sử SW-2026-016P (A → B) giữ nguyên APPROVED, không bị đảo ngược và không có Undo Swap",
    ],
    ["Kiểm tra chủ sở hữu hiện tại là B (NV102) và đầy đủ điều kiện chi nhánh/kỹ năng/trùng lịch của C (NV111)"],
    "200 OK · APPROVED (B → C)",
    ["Bản ghi lịch sử SW-2026-016P (SW-SUP-16-PRIOR) và ASG-SW-16-OLD không bị đảo ngược"],
    {
      expectedStateTransitionVi: "WAITING_MANAGER -> APPROVED (ASG-SW-16: NV102 -> NV111; SW-2026-016P giữ nguyên APPROVED)",
      expectedBusinessImpactVi:
        "Khẳng định mô hình chuyển giao nối tiếp 1 chiều A -> B -> C thay thế cho Undo Swap, bảo toàn đầy đủ chuỗi lịch sử chuyển ca.",
      reviewStepsVi: [
        "1. Nhấn 'Mở kịch bản' để mở SW-2026-016 (Phạm Thu Trang -> Đinh Tuấn Kiệt).",
        "2. Mở ngăn 'Thông tin kỹ thuật / QA / Đối soát' kiểm tra Assignment Lineage (ASG-SW-16-OLD → ASG-SW-16), mã yêu cầu trước đó SW-2026-016P (Đã duyệt), Previous Assignment Owner (Lê Minh Tuấn) và Current Assignment Owner (Phạm Thu Trang).",
        "3. Nhấn 'Duyệt đổi ca', xem trước và Xác nhận; kiểm tra Nhân sự đứng ca cập nhật thành Đinh Tuấn Kiệt (NV111) và Assignment Owner Before/After cập nhật đúng.",
        "4. Quay ra Danh sách Đổi ca tìm SW-2026-016P để xác nhận bản ghi lịch sử lần 1 (A -> B) vẫn giữ nguyên APPROVED bất biến.",
      ],
      screenshotChecklistVi: [
        "Ảnh 1: Chi tiết SW-2026-016 trước khi duyệt + ngăn QA hiển thị chuỗi truy vết ASG-SW-16-OLD → ASG-SW-16 và SW-2026-016P (APPROVED).",
        "Ảnh 2: Chi tiết SW-2026-016 sau khi duyệt (Đã duyệt, Nhân sự đứng ca = Đinh Tuấn Kiệt, không có Hoàn tác đổi ca).",
        "Ảnh 3: Bản ghi SW-2026-016P trong danh sách/chi tiết vẫn giữ nguyên trạng thái Đã duyệt không bị đảo ngược.",
      ],
      verificationScopeBoundaryVi:
        "Kiểm chứng đầy đủ luồng Preview -> Commit nối tiếp B -> C, nhánh Từ chối cô lập, truy vết Assignment Lineage và bất biến lịch sử A -> B trên Local Demo Adapter.",
    }
  ),
  sw(
    "SW-17",
    "SW-REQ-017",
    "SW_TIME_FENCE_BUDGET_SCOPE",
    "Chặn tuyệt đối Duyệt / Từ chối Đổi ca khi Kỳ công đã khóa sổ (LOCKED)",
    "Bảo vệ tính bất biến của kỳ công T10/2026 đã khóa sổ đối với yêu cầu đổi ca còn tồn.",
    ["FRS §5.12", "FRS §5.3", "FAP-00 §5"],
    "EXECUTABLE_GUARD_OR_REJECT_PATH",
    [
      "SW-2026-017 đang WAITING_MANAGER trên ca SH-SW-17 ngày 24/10/2026 thuộc Kỳ công PP-2026-10 (LOCKED)",
    ],
    [
      "Hiển thị thẻ 'Kỳ công đã khóa' với biểu tượng ổ khóa, tách biệt hoàn toàn khỏi lỗi phân quyền tài khoản, và bổ sung dòng 'Kỳ công: Kỳ công T10/2026 — Đã khóa' trong khối Ca làm việc liên quan",
      "Ẩn hoàn toàn thanh nút Duyệt / Từ chối trên UI và chặn cả Preview/Commit Duyệt lẫn Từ chối với mã 422 PAYROLL_PERIOD_LOCKED (bao gồm trường hợp khóa kỳ công sau khi đã mở Bottom Sheet)",
    ],
    ["PAYROLL_OPEN = false"],
    "422 PAYROLL_PERIOD_LOCKED",
    ["SW-REQ-017 và ASG-SW-17 không biến đổi trạng thái"],
    {
      expectedStateTransitionVi: "WAITING_MANAGER -> WAITING_MANAGER (Chặn cả Duyệt và Từ chối: 422 PAYROLL_PERIOD_LOCKED)",
      expectedBusinessImpactVi:
        "Đảm bảo bất biến sổ công đã khóa kỳ lương: mọi yêu cầu đổi ca tồn trên kỳ công LOCKED chỉ được xem, không thể duyệt hoặc từ chối làm thay đổi dữ liệu.",
      reviewStepsVi: [
        "1. Nhấn 'Mở kịch bản' để mở SW-2026-017.",
        "2. Kiểm tra thẻ 'Điều kiện xử lý' hiển thị biểu tượng ổ khóa, tiêu đề 'Kỳ công đã khóa' và nội dung 'Kỳ công T10/2026 đã khóa sổ. Bạn chỉ có thể xem thông tin, không thể duyệt hoặc từ chối yêu cầu này.' (không dùng thông điệp lỗi phân quyền tài khoản).",
        "3. Kiểm tra khối 'Ca làm việc liên quan' hiển thị 'Kỳ công: Kỳ công T10/2026 — Đã khóa' và cuối màn hình KHÔNG hiển thị thanh nút Duyệt / Từ chối.",
        "4. Chạy 'Chạy kiểm chứng' tại QC Controller để xác nhận cả APPROVE và REJECT đều bị chặn 422 PAYROLL_PERIOD_LOCKED tại cả preview, commit và khi kỳ công bị khóa sau khi mở Bottom Sheet.",
      ],
      screenshotChecklistVi: [
        "Ảnh 1: Chi tiết SW-2026-017 hiển thị thẻ 'Kỳ công đã khóa' (Lock icon), dòng 'Kỳ công: Kỳ công T10/2026 — Đã khóa' và ẩn hoàn toàn thanh nút quyết định.",
        "Ảnh 2: Bằng chứng kiểm chứng sâu SW-17 xác nhận cả Duyệt, Từ chối và khóa kỳ công giữa chừng đều trả 422 PAYROLL_PERIOD_LOCKED với 0 đột biến.",
      ],
      verificationScopeBoundaryVi:
        "Kiểm chứng chốt chặn 422 PAYROLL_PERIOD_LOCKED tại preview, commit boundary và khóa kỳ công trước xác nhận trên Local Demo Adapter (mã HTTP 422 vs 423 thuộc DEMO_ADAPTER_CONTRACT / OPEN-TECH-02).",
    }
  ),

  // SHIFT REGISTRATION CANCELLATION SRC-01..SRC-18
  src("SRC-01", "SRC-REQ-001", "SRC_APPROVE_REJECT_QUOTA", "Yêu cầu hủy đăng ký ca chờ duyệt trên ca PENDING_APPROVAL", "Hiển thị ca chờ phát hành, định mức slot Thu ngân và thông điệp chỉ hủy đăng ký của nhân viên.", ["FRS §5.1.1", "DOC-RULE-35"], "EXECUTABLE_HAPPY_PATH", ["Ca SH-SRC-01 đang PENDING_APPROVAL, slot Thu ngân trống 0/2"], ["Sẵn sàng xem trước & duyệt hủy (+1 slot Thu ngân)"], ["Chỉ hủy đăng ký của nhân viên, không hủy ShiftInstance"], "200 OK · APPROVED", ["ShiftInstance giữ nguyên PENDING_APPROVAL"], { linkedXdom: ["XDOM-05", "XDOM-09"] }),
  src("SRC-02", "SRC-REQ-002", "SRC_APPROVE_REJECT_QUOTA", "Quản lý duyệt hủy đăng ký ca nhân viên Chính thức — hoàn +1 slot trống", "Chuyển đăng ký sang REJECTED, mở lại +1 slot Thu ngân, giữ nguyên Ca ở PENDING_APPROVAL.", ["DOC-RULE-35", "BR-SRC-01..05", "AC-SRC-05..07"], "EXECUTABLE_HAPPY_PATH", ["Nhân viên Chính thức Lê Minh Tuấn đang giữ 1 slot Thu ngân (trống 0/2)"], ["SRC -> APPROVED", "Đăng ký -> REJECTED", "Slot Thu ngân trống 0/2 -> 1/2", "Ca vẫn PENDING_APPROVAL"], ["Không hủy ca làm việc"], "200 OK · APPROVED (+1 slot)", ["Các vị trí kỹ năng khác và trạng thái phát hành ca không đổi"], { linkedXdom: ["XDOM-06"] }),
  src("SRC-03", "SRC-REQ-003", "SRC_APPROVE_REJECT_QUOTA", "Quản lý từ chối yêu cầu hủy đăng ký ca", "Giữ nguyên đăng ký ở trạng thái PENDING và giữ nguyên slot.", ["DOC-RULE-35", "BR-SRC-06", "AC-SRC-08..09"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["SRC-2026-003 đang PENDING"], ["SRC -> REJECTED", "Đăng ký REG-SRC-03 vẫn PENDING", "Slot Thu ngân giữ nguyên 0/2"], ["Bắt buộc nhập lý do từ chối >= 3 ký tự"], "200 OK · REJECTED", ["REG-SRC-03 vẫn PENDING; slot Thu ngân vẫn 0/2"]),
  src("SRC-04", "SRC-REQ-004", "SRC_TERMINAL_WITHDRAW_AUTO_CLOSE", "Đối soát lịch sử Đã duyệt hủy (APPROVED — chỉ đọc)", "Hiển thị trạng thái Đã duyệt hủy ở chế độ chỉ đọc.", ["DOC-RULE-35"], "EXECUTABLE_READ_ONLY_HISTORICAL", ["SRC-2026-004 đã APPROVED"], ["Hiển thị chỉ đọc, chặn xử lý lại 409 SRC_ALREADY_TERMINAL"], ["SRC_ALREADY_TERMINAL (409)"], "409 SRC_ALREADY_TERMINAL", ["Không hoàn slot lặp lại"]),
  src("SRC-05", "SRC-REQ-005", "SRC_TERMINAL_WITHDRAW_AUTO_CLOSE", "Đối soát lịch sử Từ chối yêu cầu (REJECTED — chỉ đọc)", "Phân biệt rõ Quản lý Từ chối yêu cầu với NV đã thu hồi và Tự động đóng.", ["DOC-RULE-35"], "EXECUTABLE_READ_ONLY_HISTORICAL", ["SRC-2026-005 đã REJECTED"], ["Đăng ký gốc vẫn PENDING, chặn xử lý lại 409 SRC_ALREADY_TERMINAL"], ["SRC_ALREADY_TERMINAL (409)"], "409 SRC_ALREADY_TERMINAL", ["Trạng thái đăng ký và slot không đổi"]),
  src("SRC-06", "SRC-REQ-006", "SRC_TERMINAL_WITHDRAW_AUTO_CLOSE", "Đối soát trạng thái NV đã thu hồi (WITHDRAWN — chỉ đọc)", "Không gộp WITHDRAWN vào REJECTED; đăng ký gốc và slot giữ nguyên.", ["DOC-RULE-35", "VAL-SRC-WD-01..05"], "EXECUTABLE_READ_ONLY_HISTORICAL", ["Nhân viên đã thu hồi lúc 09/11/2026 10:20"], ["Nhãn trạng thái: NV đã thu hồi; REG-SRC-06 giữ nguyên PENDING"], ["Chặn Quản lý duyệt sau khi NV đã thu hồi (409 SRC_ALREADY_TERMINAL)"], "409 SRC_ALREADY_TERMINAL", ["REG-SRC-06 và slot giữ nguyên"]),
  src("SRC-07", "SRC-REQ-007", "SRC_TERMINAL_WITHDRAW_AUTO_CLOSE", "Đối soát Tự động đóng (AUTO_REJECTED) khi Ca chuyển sang Phát hành (PUBLISHED)", "Khi ca phát hành, SRC treo tự động đóng mà không làm sai lệch bảng phân công.", ["DOC-RULE-35", "BR-SRC-07", "AC-SRC-13"], "EXECUTABLE_READ_ONLY_HISTORICAL", ["Ca SH-SRC-07 đã PUBLISHED"], ["Nhãn trạng thái: Tự động đóng; ASG-SRC-07 giữ nguyên ACTIVE"], ["Không hoàn slot sai lệch, không xóa Assignment"], "409 SRC_ALREADY_TERMINAL", ["ASG-SRC-07 giữ nguyên ACTIVE"], { linkedXdom: ["XDOM-05"] }),
  src("SRC-08", "SRC-REQ-008", "SRC_TERMINAL_WITHDRAW_AUTO_CLOSE", "Đối soát Tự động đóng (AUTO_REJECTED) khi Đăng ký đã được duyệt thành Phân công", "Bảo toàn tuyệt đối Assignment đã duyệt khi SRC đóng tự động.", ["DOC-RULE-35", "BR-SRC-07", "AC-SRC-10"], "EXECUTABLE_READ_ONLY_HISTORICAL", ["REG-SRC-08 đã chuyển thành ASG-SRC-08"], ["Nhãn trạng thái: Tự động đóng; ASG-SRC-08 giữ nguyên ACTIVE"], ["Không tự động rollback Assignment"], "409 SRC_ALREADY_TERMINAL", ["ASG-SRC-08 giữ nguyên ACTIVE"], { linkedXdom: ["XDOM-09"] }),
  src("SRC-09", "SRC-REQ-009", "SRC_PROBATION_RECURRING_RESUBMIT", "Duyệt hủy đăng ký của Nhân viên Thử việc (Probation) — KHÔNG tăng slot trống chính thức", "Nhân viên thử việc không chiếm slot chính thức nên duyệt hủy không được cộng thừa availableSlots.", ["FRS §5.1.1", "DOC-RULE-35"], "EXECUTABLE_HAPPY_PATH", ["Bùi Phương Thảo (PROBATION), slot chính thức Thu ngân trống 1/2, chờ thử việc = 1"], ["Đăng ký -> REJECTED, chờ thử việc 1 -> 0, slot trống chính thức GIỮ NGUYÊN 1/2"], ["consumedOfficialQuotaSlot === false -> zero availableSlots increment"], "200 OK · APPROVED (+0 official slot)", ["availableSlots chính thức giữ nguyên 1/2"], { linkedXdom: ["XDOM-06"] }),
  src("SRC-10", "SRC-REQ-010", "SRC_APPROVE_REJECT_QUOTA", "Cô lập định mức slot theo đúng vị trí kỹ năng trên ca đa kỹ năng", "Hủy đăng ký Pha chế chỉ hoàn +1 slot Pha chế, không làm thay đổi Thu ngân hay Tư vấn.", ["FRS §5.1.2", "DOC-RULE-35"], "EXECUTABLE_HAPPY_PATH", ["Ca có Thu ngân (0/2), Pha chế (0/3), Tư vấn (2/3)"], ["Pha chế trống 0/3 -> 1/3; Thu ngân vẫn 0/2; Tư vấn vẫn 2/3"], ["Cô lập bucket theo requestedSkillTagId"], "200 OK · APPROVED (BARISTA +1)", ["Bucket CASHIER và SALES_CONSULTANT không biến đổi"], { linkedXdom: ["XDOM-06"] }),
  src("SRC-11", "SRC-REQ-011", "SRC_RACE_CONCURRENCY_SCOPE", "Chặn tự duyệt (Self-Approval), thiếu quyền miền và ngoài phạm vi chi nhánh", "CHT bị chặn tự duyệt yêu cầu hủy đăng ký ca của chính mình; QL chuyên chấm công bị chặn 403.", ["HH-728 v1.1", "DOC-RULE-35"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["Người gửi là MGR-CHT-01"], ["CHT bị chặn 422 SELF_APPROVAL_FORBIDDEN; QL chấm công bị chặn 403; Supervisor Cụm duyệt hợp lệ"], ["canApproveShiftRegistrationCancellations + Scope + Self-Approval"], "422 SELF_APPROVAL_FORBIDDEN / 403 FORBIDDEN", ["Không thay đổi trạng thái khi CHT/QL trái quyền thao tác"], { linkedXdom: ["XDOM-08"] }),
  src("SRC-12", "SRC-REQ-012", "SRC_RACE_CONCURRENCY_SCOPE", "Xung đột đồng thời: Quản lý bấm duyệt sau khi Nhân viên vừa thu hồi (WITHDRAWN)", "Chặn 409 Conflict và giữ nguyên trạng thái NV đã thu hồi.", ["DOC-RULE-35", "VAL-SRC-WD-04", "AC-SRC-WD-05"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["Quản lý mở xem trước v1, Nhân viên thu hồi lên v2 WITHDRAWN"], ["Commit của Quản lý bị chặn 409 STALE_VERSION_CONFLICT; trạng thái giữ nguyên WITHDRAWN"], ["Optimistic version & status revalidation"], "409 STALE_VERSION_CONFLICT", ["REG-SRC-12 vẫn PENDING; slot không bị cộng nhầm"]),
  src("SRC-13", "SRC-REQ-013", "SRC_RACE_CONCURRENCY_SCOPE", "Xung đột đồng thời: Quản lý bấm duyệt sau khi Ca vừa Phát hành (PUBLISHED)", "Hệ thống tự động đóng sang AUTO_REJECTED và chặn commit muộn của Quản lý với mã 409.", ["DOC-RULE-35", "BR-SRC-07", "AC-SRC-13"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["Quản lý mở xem trước v1, Hệ thống phát hành ca -> AUTO_REJECTED v2"], ["Commit của Quản lý bị chặn 409 STALE_VERSION_CONFLICT; trạng thái giữ nguyên AUTO_REJECTED"], ["Shift publishState === PENDING_APPROVAL revalidation"], "409 STALE_VERSION_CONFLICT", ["Ca giữ nguyên PUBLISHED; không hoàn slot sau phát hành"], { linkedXdom: ["XDOM-05"] }),
  src("SRC-14", "SRC-REQ-014", "SRC_PROBATION_RECURRING_RESUBMIT", "Hủy đăng ký 1 buổi sinh từ Lịch định kỳ (RECURRING_SHIFT)", "Chỉ hủy buổi đăng ký đơn lẻ, bảo toàn metadata chuỗi RECURRING_SHIFT.", ["FRS §5.1.1", "DOC-RULE-35"], "EXECUTABLE_HAPPY_PATH", ["origin = RECURRING_SHIFT (REC-SERIES-2026-Q4-09)"], ["Hủy đăng ký ngày 29/11/2026, hoàn +1 slot Thu ngân, giữ nguyên recurringSeriesId"], ["Không xóa cấu hình chuỗi định kỳ"], "200 OK · APPROVED", ["recurringSeriesId REC-SERIES-2026-Q4-09 được giữ nguyên"]),
  src("SRC-15", "SRC-REQ-015", "SRC_PROBATION_RECURRING_RESUBMIT", "Chặn gửi trùng yêu cầu đang chờ & cấp Mã yêu cầu mới sau khi Thu hồi", "Mỗi đăng ký chỉ có tối đa 1 yêu cầu PENDING; gửi lại sau WITHDRAWN phải sinh Ticket ID mới.", ["DOC-RULE-35", "VAL-SRC-07", "AC-SRC-WD-04"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["SRC-REQ-015 mang mã mới sau khi đã thu hồi SRC-REQ-015-OLD-WD"], ["Gửi trùng khi đang PENDING bị chặn 409 DUPLICATE_PENDING_SRC; thu hồi rồi gửi lại sinh mã mới"], ["Unique active PENDING per registrationId"], "409 DUPLICATE_PENDING_SRC", ["Bản ghi đã thu hồi không bị tái mở lại"]),
  src("SRC-16", "SRC-REQ-016", "SRC_TERMINAL_WITHDRAW_AUTO_CLOSE", "Tự động đóng yêu cầu SRC khi luồng xếp lịch từ chối trực tiếp đăng ký ca (AC-SRC-12)", "Khi Quản lý từ chối đăng ký ca trên bảng xếp lịch, yêu cầu SRC treo phải tự động đóng AUTO_REJECTED mà không hoàn slot hai lần.", ["DOC-RULE-35", "AC-SRC-12", "FAP-02 §3"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["SRC-2026-016 đang PENDING trên REG-SRC-16 (slot Thu ngân trống 1/2)"], ["Từ chối REG-SRC-16 hoàn +1 slot đúng 1 lần (1/2 -> 2/2) và đóng SRC-2026-016 sang AUTO_REJECTED"], ["Chặn hoàn slot trùng lặp (no double quota release)"], "AUTO_REJECTED · Slot 2/2 (không cộng kép)", ["availableSlots tăng đúng +1 (không vượt totalQuota 2)"]),
  src("SRC-17", "SRC-REQ-017", "SRC_TERMINAL_WITHDRAW_AUTO_CLOSE", "Chốt chặn thu hồi yêu cầu SRC: sai chủ sở hữu (403) và yêu cầu đã xử lý / không còn PENDING (409)", "Kiểm chứng bộ quy tắc VAL-SRC-WD-01..05 và ghi nhận withdrawnBy / withdrawnAt khi chính chủ thu hồi hợp lệ.", ["DOC-RULE-35", "VAL-SRC-WD-01..05", "AC-SRC-WD-03..06"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["SRC-2026-017 của EMP-A01 đang PENDING; SRC-2026-004 đã APPROVED"], ["EMP-B01 thu hồi bị chặn 403 CANCEL_WITHDRAW_NOT_OWNER; thu hồi đơn đã duyệt bị chặn 409 CANCEL_WITHDRAW_ALREADY_PROCESSED; EMP-A01 thu hồi thành công ghi nhận withdrawnAt & chặn thu hồi lần 2 (409 CANCEL_WITHDRAW_ONLY_PENDING)"], ["VAL-SRC-WD-01..05"], "403 CANCEL_WITHDRAW_NOT_OWNER / 409 CANCEL_WITHDRAW_ALREADY_PROCESSED", ["REG-SRC-17 giữ nguyên PENDING và slot Thu ngân giữ nguyên 1/2"]),
  src("SRC-18", "SRC-REQ-018", "SRC_RACE_CONCURRENCY_SCOPE", "Duyệt SRC thắng trước chuyển đổi xếp lịch + Rollback nguyên tử vs Cô lập lỗi thông báo sau commit", "Khi SRC đã APPROVED (ShiftRegistration: PENDING -> REJECTED) thì chặn chuyển đăng ký thành Assignment (AC-SRC-11); lỗi giữa giao dịch rollback hoàn toàn (AC-SRC-14), lỗi gửi thông báo sau commit không rollback quyết định (AC-SRC-17).", ["DOC-RULE-35", "AC-SRC-11", "AC-SRC-14", "AC-SRC-17"], "EXECUTABLE_HAPPY_PATH", ["SRC-2026-018 đang PENDING trên REG-SRC-18 (slot Thu ngân 1/2)"], ["1) Lỗi giữa giao dịch trả 409 ATOMIC_PERSISTENCE_ROLLBACK với 0 thay đổi; 2) Duyệt kèm lỗi thông báo vẫn APPROVED (REG-SRC-18 -> REJECTED, +1 slot, FAILED_LOGGED); 3) Duyệt xếp lịch muộn bị chặn 409 REGISTRATION_ALREADY_CANCELLED_BY_SRC"], ["Atomic persistence & post-commit notification isolation"], "409 ATOMIC_PERSISTENCE_ROLLBACK / 200 APPROVED / 409 REGISTRATION_ALREADY_CANCELLED_BY_SRC", ["Không tạo ShiftAssignment cho đăng ký đã duyệt hủy SRC; ShiftRegistration chuyển sang REJECTED"], { provenance: "DEMO_ADAPTER_CONTRACT", linkedXdom: ["XDOM-09"], pendingNote: "Ngữ nghĩa nghiệp vụ (AC-SRC-11/14/17) thuộc FRS_DERIVED_AUTHORITY; mã HTTP/enum kỹ thuật mô phỏng (409 ATOMIC_PERSISTENCE_ROLLBACK, FAILED_LOGGED) thuộc DEMO_ADAPTER_CONTRACT (mã vật lý backend ở trạng thái SOURCE_CLAUSE_PENDING / OPEN-TECH-02)." }),

  // LEAVE REQUEST LV-01..LV-28
  lv("LV-01", "LV-REQ-001", "LV_CONVERSION_POLICY_SNAPSHOT", "Đơn nghỉ phép năm 1 ca tiêu chuẩn (480/480 = 1.0 ngày) đang Chờ duyệt", "Hiển thị chuẩn R2.0 theo từng ca, giữ chỗ ACTIVE 1.0 ngày và cảnh báo định biên tối thiểu không chặn.", ["HH-783 R2.0", "FR-LV-06..09", "BR-R2-38..40"], "EXECUTABLE_HAPPY_PATH", ["Ca 8h (480 phút) / cấu hình 480 phút, giữ chỗ ACTIVE 1.0 ngày"], ["Quy đổi 1.0 ngày, cảnh báo Effective Min rõ ràng, duyệt thành công"], ["Không trừ trùng số ngày đã giữ chỗ khi kiểm tra quỹ phép"], "200 OK · APPROVED (-1.0 ngày)", ["Cảnh báo Effective Min không tự chặn phê duyệt"]),
  lv("LV-02", "LV-REQ-002", "LV_ROSTER_SWAP_CLEANUP", "Quản lý phê duyệt Đơn nghỉ phép năm 1 ca — chốt trừ phép & gỡ lịch phân công", "Chuyển giữ chỗ ACTIVE -> CONVERTED, trừ 1.0 ngày phép và gỡ phân công ASG-LV-02.", ["HH-783 R2.0", "BR-R2-18..24", "BR-R2-41..44"], "EXECUTABLE_HAPPY_PATH", ["LV-2026-002 đang PENDING, ASG-LV-02 đang ACTIVE"], ["Đơn -> APPROVED, Giữ chỗ -> CONVERTED, ASG-LV-02 -> REMOVED_BY_LEAVE, ghi sổ cái -1.0 ngày"], ["expectedVersion & expectedBucketSignature"], "200 OK · APPROVED", ["ShiftInstance giữ nguyên PUBLISHED; chỉ gỡ Assignment của nhân viên nghỉ"], { linkedXdom: ["XDOM-01"] }),
  lv("LV-03", "LV-REQ-003", "LV_ROSTER_SWAP_CLEANUP", "Quản lý từ chối Đơn nghỉ phép năm — giải phóng giữ chỗ & giữ nguyên lịch ca", "Chuyển giữ chỗ ACTIVE -> RELEASED, hoàn trả khả dụng, phân công ca vẫn ACTIVE.", ["HH-783 R2.0", "BR-R2-22"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["LV-2026-003 đang PENDING với giữ chỗ 1.0 ngày"], ["Đơn -> REJECTED, Giữ chỗ -> RELEASED, Trừ phép = 0.0 ngày, ASG-LV-03 vẫn ACTIVE"], ["Bắt buộc nhập lý do từ chối"], "200 OK · REJECTED", ["ASG-LV-03 giữ nguyên ACTIVE; approvedUsed không tăng"]),
  lv("LV-04", "LV-REQ-004", "LV_CONVERSION_POLICY_SNAPSHOT", "Đơn nghỉ phép năm ca ngắn 4h (240/480 = 0.5 ngày)", "Quy đổi chính xác 0.5 ngày theo tỷ lệ cố định (500/1000) không sai số dấu phẩy động.", ["HH-783 R2.0", "BR-R2-05..10"], "EXECUTABLE_HAPPY_PATH", ["Ca 240 phút / cấu hình 480 phút"], ["Quy đổi = 0.5 ngày, chốt trừ 0.5 ngày và gỡ phân công ca ngắn"], ["0 <= ShiftConvertedDays <= 1.0"], "200 OK · APPROVED (-0.5 ngày)", ["Không làm tròn vọt lên 1.0 ngày"]),
  lv("LV-05", "LV-REQ-005", "LV_UNPAID_BALANCE_CONFLICT", "Quản lý phê duyệt Đơn nghỉ không lương (UNPAID) — 0 ngày phép năm & gỡ ca", "Không giữ chỗ, không trừ phép năm, ghi nhận thống kê phút/ca không lương và gỡ phân công.", ["HH-783 R2.0", "BR-R2-30..35"], "EXECUTABLE_HAPPY_PATH", ["leaveType = UNPAID, 480 phút"], ["Trừ phép năm = 0.0 ngày, tăng thống kê phút/ca không lương, ASG-LV-05 -> REMOVED_BY_LEAVE"], ["Không bịa ngày quy đổi trừ lương (OPEN-BA-08)"], "200 OK · APPROVED (0.0 ngày phép năm)", ["Quỹ phép năm giữ nguyên 100%"]),
  lv("LV-06", "LV-REQ-006", "LV_UNPAID_BALANCE_CONFLICT", "Quản lý từ chối Đơn nghỉ không lương (UNPAID)", "Từ chối đơn UNPAID giữ nguyên lịch phân công và không biến động thống kê.", ["HH-783 R2.0", "BR-R2-30..35"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["LV-2026-006 UNPAID đang PENDING"], ["Đơn -> REJECTED, ASG-LV-06 giữ nguyên ACTIVE"], ["Bắt buộc nhập lý do từ chối"], "200 OK · REJECTED", ["Thống kê phút không lương và ASG-LV-06 không đổi"]),
  lv("LV-07", "LV-REQ-007", "LV_UNPAID_BALANCE_CONFLICT", "Chặn duyệt khi không đủ số dư quỹ phép năm (allowNegativeBalance = false)", "Nhân viên chỉ còn 0.5 ngày phép khả dụng nhưng xin nghỉ 1.0 ngày khi chính sách cấm âm phép.", ["HH-783 R2.0", "BR-R2-19..21"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["Phan Thanh Sơn tổng còn 0.5 ngày, xin nghỉ ca 1.0 ngày, allowNegativeBalance = false"], ["Chặn Duyệt 422 ANNUAL_LEAVE_BALANCE, cho phép Từ chối đơn"], ["Tôn trọng cờ allowNegativeBalance"], "422 ANNUAL_LEAVE_BALANCE", ["Số dư, sổ cái và phân công ASG-LV-07 không biến đổi"]),
  lv("LV-08", "LV-REQ-008", "LV_CONVERSION_POLICY_SNAPSHOT", "Thiếu cấu hình standardLeaveMinutes cho ca — CHẶN quy đổi & tuyệt đối không fallback 480", "Khi LeavePolicyVersion × globalShiftId chưa có standardLeaveMinutes, hệ thống báo lỗi cấu hình rõ ràng.", ["HH-783 R2.0", "BR-R2-06"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["GS-UNCONFIGURED có standardLeaveMinutes = null"], ["Chặn quy đổi & chặn Duyệt 422 MISSING_SHIFT_CONVERSION_CONFIG"], ["Zero silent 480 fallback"], "422 MISSING_SHIFT_CONVERSION_CONFIG", ["Không tính ngầm 480; số dư và ASG-LV-08 không đổi"]),
  lv("LV-09", "LV-REQ-009", "LV_CONVERSION_POLICY_SNAPSHOT", "Ca dài 13h (780 phút / cấu hình 780 phút = 1.0 ngày)", "Chứng minh ca 13h dùng đúng standardLeaveMinutes = 780 ra 1.0 ngày (không bị tính sai 780/480 = 1.625).", ["HH-783 R2.0", "BR-R2-07"], "EXECUTABLE_HAPPY_PATH", ["GS-LONG-13H: leaveMinutes = 780, standardLeaveMinutes = 780"], ["Quy đổi đúng 1.0 ngày phép, duyệt thành công"], ["0 <= ShiftConvertedDays <= 1.0"], "200 OK · APPROVED (-1.0 ngày)", ["Không vượt trần 1.0 ngày/ca"]),
  lv("LV-10", "LV-REQ-010", "LV_DAILY_BUCKET_CAP_ORDER", "Hai ca ngắn 0.5 ngày trong cùng Ngày công (0.5 đã duyệt + 0.5 chờ duyệt = 1.0 ngày)", "Quy đổi & làm tròn từng ca trước rồi mới cộng vào AnnualDailyBucket của ngày công.", ["HH-783 R2.0", "BR-R2-11..15"], "EXECUTABLE_HAPPY_PATH", ["Ngày 27/11 đã có Ca sáng 0.5 ngày APPROVED; Ca chiều 0.5 ngày đang PENDING"], ["ApprovedDebit tăng từ 0.5 -> 1.0 ngày (AdditionalAnnualDebit = 0.5 ngày)"], ["Không cộng gộp phút liên ca trước khi quy đổi"], "200 OK · APPROVED (+0.5 ngày)", ["Snapshot của đơn Ca sáng LV-SUP-10A không bị ghi đè"]),
  lv("LV-11", "LV-REQ-011", "LV_DAILY_BUCKET_CAP_ORDER", "Hai ca 1.0 ngày cùng Ngày công — Ca thứ 2 có AdditionalAnnualDebit = 0 nhưng VẪN gỡ ca & hủy Đổi ca treo", "Đạt trần 1.0 ngày/ngày công không chặn duyệt ca thứ 2 và vẫn bắt buộc dọn lịch & đóng đổi ca.", ["HH-783 R2.0", "BR-R2-16..17", "BR-R2-41..44"], "EXECUTABLE_HAPPY_PATH", ["Ngày 28/11 đã có Ca sáng 1.0 ngày APPROVED; Ca tối 1.0 ngày PENDING + có SW-2026-LV11 chờ duyệt"], ["AdditionalAnnualDebit = 0.0 ngày, Đơn APPROVED, ASG-LV-11B -> REMOVED_BY_LEAVE, SW-2026-LV11 -> INVALIDATED_BY_LEAVE"], ["MIN(1.0, SUM) + bắt buộc Roster & Swap cleanup"], "200 OK · APPROVED (+0.0 ngày trừ thêm)", ["Tổng trừ ngày 28/11 không vượt 1.0 ngày"], { linkedXdom: ["XDOM-01"] }),
  lv("LV-12", "LV-REQ-012", "LV_UNPAID_BALANCE_CONFLICT", "Kết hợp Nghỉ phép năm (1.0 ngày đã duyệt) + Nghỉ không lương cùng Ngày công", "Đơn UNPAID vẫn được duyệt bình thường khi AnnualDailyBucket đã đầy 1.0 ngày.", ["HH-783 R2.0", "BR-R2-30..35"], "EXECUTABLE_HAPPY_PATH", ["Ngày 29/11 đã có 1.0 ngày phép năm APPROVED; Ca tối xin nghỉ UNPAID 240 phút"], ["Duyệt UNPAID thành công, trừ thêm 0.0 ngày phép năm, gỡ ASG-LV-12B"], ["UNPAID độc lập với trần AnnualDailyBucket"], "200 OK · APPROVED (UNPAID)", ["AnnualDailyBucket phép năm giữ nguyên 1.0 ngày"]),
  lv("LV-13", "LV-REQ-013", "LV_CONVERSION_POLICY_SNAPSHOT", "Ca đêm qua ngày 22:00 → 06:00+1 gắn duy nhất 1 ShiftInstance & 1 Ngày công bắt đầu ca", "Không tách ca qua đêm thành 2 ngày hoặc 2 đơn nghỉ.", ["HH-783 R2.0", "BR-R2-03..04"], "EXECUTABLE_HAPPY_PATH", ["SH-LV-13: 22:00 ngày 30/11 đến 06:00 ngày 01/12, neo BusinessWorkDate = 30/11/2026"], ["Tính trọn 1.0 ngày vào AnnualDailyBucket ngày 30/11/2026; ngày 01/12/2026 = 0.0 ngày"], ["Neo chặt theo Ngày công bắt đầu ca"], "200 OK · APPROVED (Neo 30/11/2026)", ["Ngày 01/12/2026 phát sinh 0.0 ngày trừ phép"]),
  lv("LV-14", "LV-REQ-014", "LV_UNPAID_BALANCE_CONFLICT", "Chặn đơn nghỉ phép trùng trên cùng Nhân viên × Ca làm việc", "Không cho phép 2 đơn hiệu lực cùng tồn tại trên 1 ShiftInstance của cùng nhân viên.", ["HH-783 R2.0", "BR-R2-36"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["SH-LV-14 đã có LV-2026-014A APPROVED"], ["Chặn Duyệt LV-2026-014B với mã 422 NO_DUPLICATE_EMPLOYEE_SHIFT"], ["Unique active Leave per Employee × ShiftInstance"], "422 NO_DUPLICATE_EMPLOYEE_SHIFT", ["Số dư, sổ cái và đơn LV-2026-014A không đổi"]),
  lv("LV-15", "LV-REQ-015", "LV_UNPAID_BALANCE_CONFLICT", "Chặn đơn nghỉ trên ca bị giao thoa khung giờ với đơn nghỉ hiệu lực khác", "Phát hiện giao thoa thời gian thực [08:00-16:00] với [12:00-20:00].", ["HH-783 R2.0", "BR-R2-37"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["Phạm Thu Trang đã có đơn APPROVED ca 08:00-16:00 ngày 16/11"], ["Chặn Duyệt ca 12:00-20:00 với mã 422 NO_OVERLAPPING_SHIFT_LEAVE"], ["Overlap time-interval validation"], "422 NO_OVERLAPPING_SHIFT_LEAVE", ["Số dư và ASG-LV-15B không biến đổi"]),
  lv("LV-16", "LV-REQ-016", "LV_HISTORICAL_GOVERNANCE_SCOPE", "Bản ghi lịch sử Nghỉ phép gộp nhiều ngày/ca trước R2.0 (WA-09 — Chỉ đọc)", "Bảo toàn snapshot lịch sử 2.5 ngày (3 ca) ở chế độ chỉ đọc, không tính lại hồi tố theo R2.0.", ["HH-783 R2.0", "LEGACY-03/05", "WA-09", "BR-R2-46..54"], "EXECUTABLE_READ_ONLY_HISTORICAL", ["isLegacyHistoricalMultiShift = true (02/11 - 04/11/2026)"], ["Hiển thị bảng dòng ca lịch sử chỉ đọc, chặn 409/422 nếu gọi API quyết định"], ["LEGACY_OR_LINKED_READ_ONLY"], "409 LEAVE_NOT_PENDING", ["Snapshot lịch sử 2.5 ngày giữ nguyên tuyệt đối"]),
  lv("LV-17", "LV-REQ-017", "LV_HISTORICAL_GOVERNANCE_SCOPE", "Đối soát bản ghi lịch sử Nghỉ không lương Đã duyệt (WA-07 — Chỉ đọc)", "Hiển thị rõ thông điệp không sử dụng quỹ phép năm ở chế độ chỉ đọc.", ["HH-783 R2.0", "WA-07"], "EXECUTABLE_READ_ONLY_HISTORICAL", ["LV-2026-017 UNPAID đã APPROVED"], ["Hiển thị chỉ đọc, trừ phép năm = 0.0 ngày"], ["LEAVE_NOT_PENDING (409)"], "409 LEAVE_NOT_PENDING", ["Trạng thái và thống kê không đổi"]),
  lv("LV-18", "LV-REQ-018", "LV_HISTORICAL_GOVERNANCE_SCOPE", "Chặn toàn bộ thao tác Duyệt / Từ chối khi Kỳ công đã khóa sổ (LOCKED)", "Đơn nghỉ thuộc Kỳ công T10/2026 đã khóa bị chặn tuyệt đối.", ["FRS §5.12", "HH-783 R2.0"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["PP-2026-10 có status = LOCKED"], ["Khóa thao tác trên UI và chặn API với mã 422 PAYROLL_PERIOD_LOCKED"], ["PayrollPeriodStatus === OPEN"], "422 PAYROLL_PERIOD_LOCKED", ["LV-REQ-018, số dư và ASG-LV-18 không biến đổi"]),
  lv("LV-19", "LV-REQ-019", "LV_HISTORICAL_GOVERNANCE_SCOPE", "Chặn Quản lý tự phê duyệt / từ chối Đơn nghỉ phép của chính mình", "CHT Nguyễn Minh Anh bị chặn xử lý đơn của chính mình; Supervisor Cụm xử lý hợp lệ.", ["HH-728 v1.1", "HH-783 R2.0"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["employeeId = MGR-CHT-01"], ["CHT bị chặn 422 SELF_APPROVAL_FORBIDDEN; Supervisor Cụm duyệt hợp lệ"], ["actor.employeeId !== request.employeeId"], "422 SELF_APPROVAL_FORBIDDEN", ["Khi CHT tự thao tác, đơn và quỹ phép không đổi"], { linkedXdom: ["XDOM-08"] }),
  lv("LV-20", "LV-REQ-020", "LV_HISTORICAL_GOVERNANCE_SCOPE", "Kiểm soát Phạm vi chi nhánh (Data Scope) & Quyền LEAVE_REQUEST_APPROVE", "Đơn tại HMK Hà Đông bị chặn 403 với CHT Nguyễn Trãi và QL chuyên chấm công; Supervisor Cụm duyệt được.", ["HH-728 v1.1", "HH-783 R2.0"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["Chi nhánh HMK Hà Đông (br-hd)"], ["CHT br-nt bị chặn 403 OUT_OF_DATA_SCOPE; QL chấm công bị chặn 403 FORBIDDEN_LEAVE_APPROVE; Supervisor Cụm duyệt hợp lệ"], ["canApproveLeaveRequests + allowedBranchIds"], "403 OUT_OF_DATA_SCOPE / 403 FORBIDDEN_LEAVE_APPROVE", ["Truy cập trái phép trả 403 với 0 biến đổi"], { persona: "mgr-sup-hn", linkedXdom: ["XDOM-08"] }),
  lv("LV-21", "LV-REQ-021", "LV_HISTORICAL_GOVERNANCE_SCOPE", "Chặn xung đột phiên bản / chữ ký AnnualDailyBucket cũ (Concurrent Commit)", "Không cho phép trừ phép hai lần khi trạng thái đơn hoặc bucket ngày thay đổi đồng thời.", ["HH-783 R2.0", "FAP-00 §6"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["Tạo bản xem trước v1, phiên bản/bucket thay đổi trước khi commit"], ["Trả 409 STALE_VERSION_CONFLICT, bảo toàn số dư"], ["expectedVersion + expectedBucketSignature"], "409 STALE_VERSION_CONFLICT", ["Không phát sinh bút toán sổ cái trùng lặp"]),
  lv("LV-22", "LV-REQ-022", "LV_ROSTER_SWAP_CLEANUP", "Duyệt nghỉ phép chỉ đóng Đổi ca treo trên đúng ca nghỉ, giữ nguyên Đổi ca ca khác cùng ngày", "Cô lập tác động lịch ca chính xác tới từng ShiftInstance.", ["HH-783 R2.0", "BR-R2-43..44"], "EXECUTABLE_HAPPY_PATH", ["Ngày 14/11: Ca sáng có SW-2026-LV22A; Ca chiều có SW-2026-LV22B"], ["Duyệt nghỉ Ca sáng -> SW-2026-LV22A sang INVALIDATED_BY_LEAVE; SW-2026-LV22B vẫn WAITING_MANAGER"], ["Invalidation scoped strictly to shiftInstanceId"], "200 OK · APPROVED", ["SW-2026-LV22B và ASG-LV-22B giữ nguyên 100%"], { linkedXdom: ["XDOM-03"] }),
  lv("LV-23", "LV-REQ-023", "LV_HISTORICAL_GOVERNANCE_SCOPE", "Bản ghi liên kết Nghỉ khẩn cấp / Thiếu chấm cả hai cũ (WA-06) — điều hướng sang Duyệt Ticket (SC-09)", "Theo DOC-RULE-42 không tạo loại nghỉ khẩn cấp thứ 3; hiển thị chỉ đọc và dẫn thẳng sang Ticket SC-09.", ["DOC-RULE-42", "HH-783 R2.0", "WA-06"], "EXECUTABLE_READ_ONLY_HISTORICAL", ["linkedAttendanceTicketId = TK-MGR-009 (SC-09)"], ["Chặn duyệt tại module Nghỉ phép; cung cấp nút mở Ticket SC-09"], ["Zero duplicate actionable request across Leave & Attendance"], "422 LEGACY_OR_LINKED_READ_ONLY", ["Không trừ phép trùng tại module Nghỉ phép"], { linkedXdom: ["XDOM-07"] }),
  lv("LV-24", "LV-REQ-024", "LV_DAILY_BUCKET_CAP_ORDER", "Dùng chung trần AnnualDailyBucket <= 1.0 ngày giữa Ticket Thiếu chấm cả hai (0.5 ngày) & Đơn nghỉ phép năm", "Ngày công đã có 0.5 ngày phép từ Missing Both thì duyệt thêm ca 1.0 ngày chỉ trừ thêm tối đa 0.5 ngày.", ["HH-783 R2.0", "DOC-RULE-42", "OPEN-BA-05"], "EXECUTABLE_HAPPY_PATH", ["Ngày 10/11 đã có MISSING_BOTH_ANNUAL_LEAVE = 0.5 ngày; LV-2026-024 xin nghỉ ca 1.0 ngày"], ["ApprovedDebit tăng từ 0.5 -> 1.0 ngày (AdditionalAnnualDebit = 0.5 ngày)"], ["Combined AnnualDailyBucket cap <= 1.0 day"], "200 OK · APPROVED (+0.5 ngày)", ["Tổng trừ ngày 10/11 không vượt 1.0 ngày"], { provenance: "FRS_DERIVED_AUTHORITY", linkedXdom: ["XDOM-07"], pendingNote: "Đồng bộ runtime thực giữa Attendance Engine và Leave Engine được theo dõi tại OPEN-BA-05 (CONTRACT_PENDING)." }),
  lv("LV-25", "LV-REQ-025", "LV_DAILY_BUCKET_CAP_ORDER", "Ca thứ 2 cùng ngày công khi Quỹ phép khả dụng = 0.0 ngày (AdditionalAnnualDebit = 0) vẫn được duyệt & gỡ ca (AC-R2-09)", "Khi nhân viên đã hết sạch phép khả dụng (0.0 ngày) nhưng ngày công đó đã đạt trần 1.0 ngày từ Ca 1, Ca 2 có trừ thêm = 0.0 ngày nên KHÔNG bị chặn thiếu phép và vẫn dọn lịch.", ["HH-783 R2.0", "BR-R2-16..20", "AC-R2-09", "FAP-03 §4"], "EXECUTABLE_HAPPY_PATH", ["Trương Quốc Bảo (NV112) tổng quỹ 1.0 ngày, đã dùng 1.0 ngày ở Ca sáng ngày 19/11 -> Khả dụng = 0.0 ngày; Ca tối LV-2026-025 đang PENDING"], ["Xem trước & duyệt LV-2026-025 thành công với AdditionalAnnualDebit = 0.0 ngày, ASG-LV-25B -> REMOVED_BY_LEAVE, Khả dụng vẫn = 0.0 ngày"], ["Kiểm tra đủ phép trên AdditionalAnnualDebit (= 0) chứ không chặn sai theo raw 1.0 ngày"], "200 OK · APPROVED (+0.0 ngày, Available = 0.0)", ["Không đẩy số dư xuống âm (-1.0 ngày)"]),
  lv("LV-26", "LV-REQ-026A", "LV_DAILY_BUCKET_CAP_ORDER", "Ba ca ngắn 0.5 ngày cùng Ngày công (tổng thô 1.5 → trần 1.0 ngày) & bất biến theo thứ tự duyệt (AC-R2-04)", "Dù Quản lý duyệt theo thứ tự A→B→C hay C→B→A trên 3 ca 0.5 ngày ngày 24/11, tổng phép năm bị trừ của ngày công luôn hội tụ chính xác ở 1.0 ngày.", ["HH-783 R2.0", "BR-R2-12..17", "AC-R2-04", "FAP-03 §4"], "EXECUTABLE_HAPPY_PATH", ["Ngày 24/11 có 3 đơn PENDING: LV-2026-026A (0.5), LV-2026-026B (0.5), LV-2026-026C (0.5) — tổng giữ chỗ ngày bị chặn trần ở 1.0 ngày"], ["Duyệt cả 3 đơn theo A→B→C hoặc C→B→A đều cho ApprovedDebit = 1.0 ngày (+0.5, +0.5, +0.0) và gỡ đủ 3 phân công ca"], ["Order-independent AnnualDailyBucket cap MIN(1.0, SUM)"], "200 OK · Tổng ngày = 1.0 ngày (bất biến thứ tự)", ["Không bao giờ trừ 1.5 ngày phép cho 1 ngày công"]),
  lv("LV-27", "LV-REQ-027", "LV_CONVERSION_POLICY_SNAPSHOT", "Bất biến Snapshot lịch sử khi cập nhật phiên bản chính sách LeavePolicyVersion (V1 → V2)", "Đơn mới gắn chính sách V2 áp dụng quy tắc V2, trong khi toàn bộ đơn đã duyệt ở V1 giữ nguyên calculationSnapshot bất biến (không tính lại hồi tố).", ["HH-783 R2.0", "BR-R2-04", "BR-R2-46..54", "FAP-03 §2"], "EXECUTABLE_HAPPY_PATH", ["LV-2026-027 gắn policyVersionId = LP-R2-2026-V2; LV-SUP-10A đã chốt ở LP-R2-2026-V1"], ["Duyệt LV-2026-027 lưu snapshot LP-R2-2026-V2; snapshot của LV-SUP-10A vẫn giữ nguyên LP-R2-2026-V1 từng trường"], ["Immutable committed LeaveCalculationSnapshot"], "200 OK · Snapshot V2 (bảo toàn V1 lịch sử)", ["Snapshot của các đơn APPROVED trước đó không bị sửa hồi tố"]),
  lv("LV-28", "LV-REQ-028", "LV_CONVERSION_POLICY_SNAPSHOT", "Chặn lỗi dữ liệu/cấu hình khi tỷ lệ quy đổi 1 ca vượt 1.0 ngày (Trước & Sau làm tròn: LV-28-A..LV-28-F — BR-R2-02/11, AC-R2-03)", "Trần 1.0 ngày chỉ áp dụng ở cấp AnnualDailyBucket; bản thân 1 ca đơn lẻ phải thỏa 0 <= RawRatio <= 1.0 TRƯỚC khi làm tròn và 0 <= ShiftConvertedDays <= 1.0 SAU khi làm tròn (bao gồm 6 biến thể kiểm chứng LV-28-A..LV-28-F).", ["HH-783 R2.0", "BR-R2-01..04", "BR-R2-09..12", "AC-R2-03", "FAP-03 §3"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["LV-2026-028 có leaveMinutes = 600 / standardLeaveMinutes = 480 (1.25 ngày) + bộ 6 biến thể con LV-28-A..LV-28-F (600/480, 550/480 HALF_DAY_NEAREST, 480/480 chuẩn, 470/480 MINIMUM_BLOCK_CEIL > 1.0, null config, 480.2/480 epsilon)"], ["Chặn 422 CONVERTED_DAYS_OUT_OF_RANGE ngay từ tỷ lệ thô trước làm tròn lẫn sau làm tròn (và 422 MISSING_SHIFT_CONVERSION_CONFIG khi thiếu cấu hình); cho phép 480/480 = 1.0 ngày"], ["Pre-rounding exact ratio guard [0..1] + Post-rounding guard [0..1] + Zero silent 480 fallback"], "422 CONVERTED_DAYS_OUT_OF_RANGE (LV-28-A/B/D/F) · 422 MISSING_SHIFT_CONVERSION_CONFIG (LV-28-E) · 200 OK (LV-28-C)", ["Bảo toàn tuyệt đối 7/7 bất biến khi chặn: Status, Reservation, AnnualDailyBucket, LeaveBalance, LeaveLedger, ShiftAssignment, CalculationSnapshot"], { pendingNote: "Nguồn ánh xạ FullShiftLeaveMinutes khi ca có trừ giờ nghỉ giữa ca được giữ mở trung thực tại OPEN-TECH-01 (SOURCE_CLAUSE_PENDING)." }),

  // LEAVE CANCELLATION LVC-01..LVC-14
  lvc("LVC-01", "LVC-REQ-001", "LVC_APPROVE_REJECT_REVERSAL", "Đơn hủy nghỉ phép đang Chờ duyệt — đơn nghỉ gốc vẫn còn hiệu lực & chưa hoàn phép sớm", "Hiển thị rõ đơn gốc APPROVED, dự kiến hoàn +1.0 ngày và cảnh báo không tự khôi phục lịch ca.", ["FR-LV-11", "BR-R2-25..29"], "EXECUTABLE_HAPPY_PATH", ["LVC-2026-001 đang PENDING, đơn gốc LV-2026-C01 vẫn APPROVED"], ["Chưa hoàn phép khi còn PENDING; duyệt hoàn +1.0 ngày"], ["Zero premature refund while PENDING"], "200 OK · APPROVED (+1.0 ngày)", ["Khi còn PENDING chưa ghi bút toán LEAVE_CANCEL_REVERSE"]),
  lvc("LVC-02", "LVC-REQ-002", "LVC_APPROVE_REJECT_REVERSAL", "Quản lý phê duyệt Đơn hủy nghỉ phép năm (1.0 → 0.0 ngày) — hoàn +1.0 ngày LEAVE_CANCEL_REVERSE", "Đơn nghỉ gốc chuyển sang CANCELLED, ghi bút toán LEAVE_CANCEL_REVERSE +1.0 ngày, không tự xếp lại ca.", ["FR-LV-11", "BR-R2-27..29", "BR-R2-45"], "EXECUTABLE_HAPPY_PATH", ["Ngày 21/11 chỉ có 1 đơn nghỉ 1.0 ngày"], ["ActualReversal = +1.0 ngày, LV-2026-C02 -> CANCELLED, ASG-LVC-02 giữ nguyên REMOVED_BY_LEAVE"], ["Strict No Auto-Restore"], "200 OK · APPROVED (+1.0 ngày)", ["ASG-LVC-02 không tự chuyển về ACTIVE"], { linkedXdom: ["XDOM-04"] }),
  lvc("LVC-03", "LVC-REQ-003", "LVC_DAILY_CAP_BUCKET_RECOMPUTE", "Duyệt hủy nghỉ phép khi cùng Ngày công vẫn còn nguồn phép 1.0 ngày khác (1.0 → 1.0, hoàn 0.0 ngày)", "Chống hoàn thừa quỹ phép: tính lại AnnualDailyBucket từ các nguồn còn hiệu lực (1.0 - 1.0 = 0.0).", ["HH-783 R2.0", "FR-LV-11", "BR-R2-28"], "EXECUTABLE_HAPPY_PATH", ["Ngày 22/11 có Ca sáng 1.0 ngày APPROVED và Ca chiều 1.0 ngày APPROVED; xin hủy Ca chiều"], ["Cho phép duyệt hủy Ca chiều với ActualReversal = 0.0 ngày (không hoàn thừa 1.0 ngày)"], ["Daily bucket recomputation before refund"], "200 OK · APPROVED (+0.0 ngày hoàn)", ["Không hoàn thừa 1.0 ngày khi ngày công vẫn còn nguồn 1.0 ngày"]),
  lvc("LVC-04", "LVC-REQ-004", "LVC_APPROVE_REJECT_REVERSAL", "Quản lý từ chối Đơn hủy nghỉ phép — giữ nguyên đơn nghỉ gốc Đã duyệt", "Từ chối đơn hủy không làm thay đổi trạng thái đơn nghỉ gốc và số dư quỹ phép.", ["FR-LV-11"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["LVC-2026-004 đang PENDING"], ["LVC-2026-004 -> REJECTED, LV-2026-C04 giữ nguyên APPROVED, hoàn phép = 0.0 ngày"], ["Bắt buộc nhập lý do từ chối"], "200 OK · REJECTED", ["Đơn nghỉ gốc LV-2026-C04 và số dư không đổi"]),
  lvc("LVC-05", "LVC-REQ-005", "LVC_APPROVE_REJECT_REVERSAL", "Duyệt hủy cho Đơn nghỉ không lương (UNPAID) — hoàn 0.0 ngày phép năm & không tự xếp lại ca", "Hủy đơn UNPAID giảm thống kê phút/ca không lương, hoàn 0.0 ngày phép năm và không khôi phục ca.", ["FR-LV-11", "BR-R2-34..35", "BR-R2-45"], "EXECUTABLE_HAPPY_PATH", ["Đơn gốc LV-2026-C05 là UNPAID APPROVED"], ["ActualReversal = 0.0 ngày phép năm, LV-2026-C05 -> CANCELLED, ASG-LVC-05 giữ nguyên REMOVED_BY_LEAVE"], ["Zero Annual Leave refund for UNPAID"], "200 OK · APPROVED (0.0 ngày phép năm)", ["Quỹ phép năm không tăng; ASG-LVC-05 không tự khôi phục"]),
  lvc("LVC-06", "LVC-REQ-006", "LVC_APPROVE_REJECT_REVERSAL", "Đối soát lịch sử Đơn hủy nghỉ phép Đã duyệt (APPROVED — chỉ đọc)", "Hiển thị chế độ chỉ đọc kèm số ngày đã hoàn và thông báo không tự khôi phục lịch ca.", ["FR-LV-11"], "EXECUTABLE_READ_ONLY_HISTORICAL", ["LVC-2026-006 đã APPROVED"], ["Hiển thị chỉ đọc, chặn commit lại 409 LEAVE_CANCEL_NOT_PENDING"], ["LEAVE_CANCEL_NOT_PENDING (409)"], "409 LEAVE_CANCEL_NOT_PENDING", ["Không hoàn phép lần 2"]),
  lvc("LVC-07", "LVC-REQ-007", "LVC_APPROVE_REJECT_REVERSAL", "Đối soát lịch sử Đơn hủy nghỉ phép Đã từ chối (REJECTED — chỉ đọc)", "Hiển thị chế độ chỉ đọc kèm lý do từ chối và đơn nghỉ gốc vẫn hiệu lực.", ["FR-LV-11"], "EXECUTABLE_READ_ONLY_HISTORICAL", ["LVC-2026-007 đã REJECTED"], ["Đơn gốc LV-2026-C07 vẫn APPROVED, chặn commit lại 409"], ["LEAVE_CANCEL_NOT_PENDING (409)"], "409 LEAVE_CANCEL_NOT_PENDING", ["Đơn gốc và quỹ phép không đổi"]),
  lvc("LVC-08", "LVC-REQ-008", "LVC_PAST_LOCKED_LIFECYCLE_GUARD", "Chặn duyệt / từ chối Đơn hủy nghỉ phép thuộc Kỳ công đã khóa sổ (LOCKED)", "Bảo vệ tính bất biến kỳ lương đã khóa.", ["FR-LV-11", "HH-783 R2.0", "FRS §5.12"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["Kỳ công T10/2026 LOCKED"], ["Chặn tuyệt đối 422 PAYROLL_PERIOD_LOCKED"], ["PayrollPeriodStatus === OPEN"], "422 PAYROLL_PERIOD_LOCKED", ["Đơn gốc LV-TGT-LVC08, số dư và sổ cái không đổi"]),
  lvc("LVC-09", "LVC-REQ-009", "LVC_PAST_LOCKED_LIFECYCLE_GUARD", "Chặn CHT / Quản lý vận hành duyệt Đơn hủy nghỉ phép cho ngày nghỉ đã qua", "Quản lý cửa hàng/cụm/vùng bị chặn xử lý hủy phép ngày quá khứ.", ["FR-LV-11", "OPEN-BA-06"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["isPastLeaveDate = true (03/11/2026), actor = CHT Nguyễn Minh Anh"], ["Chặn 403 PAST_LEAVE_CANCEL_REQUIRES_HR_ADMIN"], ["canProcessPastLeaveCancellationAsHr === true required"], "403 PAST_LEAVE_CANCEL_REQUIRES_HR_ADMIN", ["Đơn gốc LV-TGT-LVC09 và số dư không biến đổi"], { provenance: "FRS_DERIVED_AUTHORITY", linkedXdom: ["XDOM-08"] }),
  lvc("LVC-10", "LVC-REQ-010", "LVC_PAST_LOCKED_LIFECYCLE_GUARD", "HR / Admin xử lý Đơn hủy nghỉ phép ngày quá khứ trong kỳ công mở (theo dõi OPEN-BA-06)", "Chứng minh phân tách thẩm quyền CHT vs HR/Admin cho ngày nghỉ đã qua khi kỳ công còn mở.", ["FR-LV-11", "OPEN-BA-06"], "EXECUTABLE_HAPPY_PATH", ["isPastLeaveDate = true (04/11/2026), Kỳ công T11 OPEN, actor = HR/Admin Bùi Thu Hà"], ["CHT bị chặn 403; HR/Admin duyệt hoàn +1.0 ngày hợp lệ và không tự khôi phục lịch ca"], ["OPEN-BA-06 role-mapping authority tracked transparently"], "200 OK · APPROVED (HR/Admin)", ["Không tự khôi phục phân công ca quá khứ"], { persona: "mgr-hr-admin", provenance: "BUSINESS_AUTHORITY_PENDING", pendingNote: "Mã quyền role HR/Admin ở backend thực đang theo dõi tại OPEN-BA-06 (BUSINESS_AUTHORITY_PENDING)." }),
  lvc("LVC-11", "LVC-REQ-011", "LVC_NO_AUTO_RESTORE_SCOPE", "Chặn hoàn phép trùng lặp khi xử lý đồng thời / phiên bản cũ (Concurrent / Stale Approval)", "Đảm bảo mỗi đơn hủy chỉ hoàn phép đúng một lần.", ["FR-LV-11", "HH-783 R2.0"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["Xem trước v1, phiên bản đơn hủy hoặc đơn gốc tăng trước khi commit"], ["Chặn 409 STALE_VERSION_CONFLICT, không phát sinh bút toán LEAVE_CANCEL_REVERSE thứ hai"], ["expectedVersion + expectedTargetLeaveVersion + expectedBucketSignature"], "409 STALE_VERSION_CONFLICT", ["Chỉ có tối đa 1 lần hoàn phép"]),
  lvc("LVC-12", "LVC-REQ-012", "LVC_NO_AUTO_RESTORE_SCOPE", "Ca nghỉ đã được xếp cho Nhân viên thay thế — duyệt hủy phép KHÔNG đẩy người mới & KHÔNG khôi phục ca cũ", "Kiểm chứng bất biến quan trọng nhất của Hủy nghỉ phép: hoàn phép độc lập hoàn toàn với việc xếp lại lịch làm việc.", ["BR-R2-29", "BR-R2-45", "FR-LV-11"], "EXECUTABLE_HAPPY_PATH", ["SH-LVC-12 đang có ASG-LVC-12-REPL (ACTIVE) thuộc Đinh Tuấn Kiệt"], ["Hoàn +1.0 ngày phép cho Lê Minh Tuấn; Đinh Tuấn Kiệt GIỮ NGUYÊN phân công ACTIVE; ASG-LVC-12-OLD vẫn REMOVED_BY_LEAVE"], ["Zero displacement, zero assignment auto-restore, zero swap reopen"], "200 OK · APPROVED (Bảo toàn người thay thế)", ["ASG-LVC-12-REPL của Đinh Tuấn Kiệt không bị gỡ/đẩy"], { linkedXdom: ["XDOM-04"] }),
  lvc("LVC-13", "LVC-REQ-013", "LVC_DAILY_CAP_BUCKET_RECOMPUTE", "Hủy Ca 1 đã duyệt khi Ca 2 cùng ngày vẫn đang PENDING — hoàn +1.0 đã dùng & tái lập Giữ chỗ 1.0 ngày cho Ca 2 (AC-R2-14)", "Khi Ca 1 (1.0 APPROVED) bị hủy trong khi Ca 2 (1.0 PENDING) vẫn chờ duyệt trên cùng ngày công, hệ thống hoàn +1.0 ngày đã trừ nhưng tự động đẩy giữ chỗ của Ca 2 từ 0.0 lên 1.0 ngày.", ["HH-783 R2.0", "FR-LV-11", "BR-R2-28", "AC-R2-14", "FAP-04 §3"], "EXECUTABLE_HAPPY_PATH", ["Ngày 06/12 có Ca sáng LV-2026-C13A (1.0 APPROVED) và Ca tối LV-2026-C13B (1.0 PENDING, giữ chỗ hiệu lực ban đầu = 0 do chạm trần); xin hủy Ca sáng"], ["Duyệt LVC-2026-013 hoàn +1.0 ngày ApprovedDebit (1.0 -> 0.0), đồng thời tái tính PendingReservation của ngày 06/12 từ 0.0 -> 1.0 ngày cho LV-2026-C13B"], ["Recompute both ApprovedDebit and PendingReservation in AnnualDailyBucket"], "200 OK · ApprovedDebit 0.0 / PendingReservation 1.0", ["Đơn chờ duyệt LV-2026-C13B vẫn giữ chỗ đủ 1.0 ngày, không hở trần giữ chỗ"]),
  lvc("LVC-14", "LV-REQ-LVC14-PEND", "LVC_PAST_LOCKED_LIFECYCLE_GUARD", "Hủy trực tiếp Đơn nghỉ phép còn PENDING (không tạo LeaveCancelRequest) & chặn tạo Đơn hủy cho đơn chưa APPROVED", "Theo FR-LV-11 & BR-R2-25: đơn nghỉ còn PENDING do nhân viên hủy trực tiếp để giải phóng giữ chỗ ngay (0 bút toán LEAVE_CANCEL_REVERSE); chỉ đơn APPROVED mới tạo LeaveCancelRequest (và tối đa 1 đơn hủy PENDING).", ["FR-LV-11", "BR-R2-25..26", "FAP-04 §2"], "EXECUTABLE_GUARD_OR_REJECT_PATH", ["LV-2026-LVC14-PEND đang ở trạng thái PENDING với giữ chỗ ACTIVE 1.0 ngày"], ["1) Gửi LeaveCancelRequest cho đơn PENDING bị chặn 422 TARGET_LEAVE_NOT_APPROVED; 2) Gửi trùng LeaveCancelRequest bị chặn 409 DUPLICATE_PENDING_LEAVE_CANCEL; 3) Nhân viên hủy trực tiếp đơn PENDING -> CANCELLED, giải phóng giữ chỗ RELEASED với 0 bút toán LEAVE_CANCEL_REVERSE"], ["LeaveCancelRequest strictly restricted to APPROVED target leaves"], "422 TARGET_LEAVE_NOT_APPROVED / 409 DUPLICATE_PENDING_LEAVE_CANCEL / Direct Cancel RELEASED", ["Không sinh bản ghi LeaveCancelRequest rác và không sinh bút toán LEAVE_CANCEL_REVERSE"], { targetRoute: "/manager/approvals/leaves/LV-REQ-LVC14-PEND" }),

  // CROSS-DOMAIN XDOM-01..XDOM-09
  {
    id: "XDOM-01",
    domain: "CROSS_DOMAIN",
    reqId: "LV-XDOM-01",
    targetRoute: "/manager/approvals/leaves/LV-XDOM-01",
    cat: "XDOM_LEAVE_VS_SWAP",
    title: "Đổi ca treo + Nghỉ phép treo cùng ca: Duyệt Nghỉ phép trước → gỡ ca & tự động đóng Đổi ca",
    obj: "Chứng minh tính nhất quán trạng thái dùng chung giữa Nghỉ phép và Đổi ca trên cùng ShiftInstance.",
    packId: "FAP-00",
    auth: ["HH-783 R2.0 BR-R2-43", "FRS §5.3"],
    exec: "EXECUTABLE_HAPPY_PATH",
    pre: ["LV-XDOM-01 (PENDING) và SW-XDOM-01 (WAITING_MANAGER) cùng trỏ vào SH-XDOM-01"],
    out: ["Duyệt LV-XDOM-01 -> ASG-XDOM-01 bị gỡ, SW-XDOM-01 sang INVALIDATED_BY_LEAVE và bị chặn duyệt 409"],
    guards: ["Shared store atomic roster & swap invalidation"],
    expectedCodeVi: "LV APPROVED -> SW INVALIDATED_BY_LEAVE (409)",
    nonMutVi: ["Không thể duyệt chuyển ca sau khi phân công đã REMOVED_BY_LEAVE"],
  },
  {
    id: "XDOM-02",
    domain: "CROSS_DOMAIN",
    reqId: "SW-XDOM-02",
    targetRoute: "/manager/approvals/shift-swaps/SW-XDOM-02",
    cat: "XDOM_LEAVE_VS_SWAP",
    title: "Đổi ca treo + Nghỉ phép treo cùng ca: Duyệt Đổi ca trước (A → B) → chặn duyệt Nghỉ phép của A",
    obj: "Khi ca đã chuyển sang B, A không còn sở hữu phân công nên đơn nghỉ của A trên ca đó bị chặn an toàn.",
    packId: "FAP-00",
    auth: ["FRS §5.3", "HH-783 R2.0"],
    exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
    pre: ["SW-XDOM-02 và LV-XDOM-02 cùng gắn ASG-XDOM-02 của Lê Minh Tuấn"],
    out: ["Duyệt SW-XDOM-02 chuyển ASG-XDOM-02 sang Phạm Thu Trang -> Duyệt LV-XDOM-02 bị chặn 422 ASSIGNMENT_OWNERSHIP"],
    guards: ["Assignment ownership revalidation at preview & commit"],
    expectedCodeVi: "422 ASSIGNMENT_OWNERSHIP",
    nonMutVi: ["Phân công mới của Phạm Thu Trang không bị gỡ; A không bị trừ phép"],
  },
  {
    id: "XDOM-03",
    domain: "CROSS_DOMAIN",
    reqId: "LV-XDOM-03",
    targetRoute: "/manager/approvals/leaves/LV-XDOM-03",
    cat: "XDOM_LEAVE_VS_SWAP",
    title: "Duyệt Nghỉ phép Ca 1 cùng ngày KHÔNG làm hỏng Đổi ca hợp lệ ở Ca 2 của cùng nhân viên",
    obj: "Cô lập phạm vi vô hiệu hóa Đổi ca đúng theo ShiftInstance thay vì quét cả ngày.",
    packId: "FAP-00",
    auth: ["HH-783 R2.0 BR-R2-44", "FRS §5.3"],
    exec: "EXECUTABLE_HAPPY_PATH",
    pre: ["Ngày 03/12: LV-XDOM-03 ở Ca sáng SH-XDOM-03A; SW-XDOM-03-SAFE ở Ca chiều SH-XDOM-03B"],
    out: ["Duyệt LV-XDOM-03 thành công -> SW-XDOM-03-SAFE vẫn WAITING_MANAGER và duyệt chuyển ca bình thường"],
    guards: ["ShiftInstance-level blast-radius isolation"],
    expectedCodeVi: "200 OK trên cả Ca 1 (LV) và Ca 2 (SW)",
    nonMutVi: ["SW-XDOM-03-SAFE không bị đóng nhầm"],
  },
  {
    id: "XDOM-04",
    domain: "CROSS_DOMAIN",
    reqId: "LV-XDOM-04",
    targetRoute: "/manager/approvals/leaves/LV-XDOM-04",
    cat: "XDOM_LEAVE_VS_SWAP",
    title: "Chuỗi trọn vòng: Duyệt Nghỉ phép (đóng Đổi ca) → Xếp người thay thế → Duyệt Hủy nghỉ phép (không khôi phục ca/đổi ca)",
    obj: "Kiểm chứng xuyên suốt 3 miền (Nghỉ phép → Lịch phân công/Đổi ca → Hủy nghỉ phép).",
    packId: "FAP-00",
    auth: ["HH-783 R2.0", "FR-LV-11", "BR-R2-29/45"],
    exec: "EXECUTABLE_HAPPY_PATH",
    pre: ["LV-XDOM-04 + SW-XDOM-04-OLD trên SH-XDOM-04"],
    out: ["1) Duyệt LV-XDOM-04 đóng SW-XDOM-04-OLD; 2) Xếp người thay thế; 3) Duyệt hủy phép hoàn +1.0 ngày, giữ nguyên người thay thế và giữ đóng SW-XDOM-04-OLD"],
    guards: ["End-to-end No Auto-Restore invariant"],
    expectedCodeVi: "200 OK · Hoàn +1.0 ngày & giữ người thay thế",
    nonMutVi: ["Người thay thế EMP-REPL-01 vẫn ACTIVE; SW-XDOM-04-OLD vẫn INVALIDATED_BY_LEAVE"],
  },
  {
    id: "XDOM-05",
    domain: "CROSS_DOMAIN",
    reqId: "SRC-XDOM-05",
    targetRoute: "/manager/approvals/shift-cancellations/SRC-XDOM-05",
    cat: "XDOM_SRC_VS_ROSTER",
    title: "Hủy đăng ký ca đang Chờ duyệt khi Hệ thống Phát hành Ca (PUBLISHED) → Tự động đóng an toàn",
    obj: "Chứng minh chuyển pha vòng đời ca từ PENDING_APPROVAL sang PUBLISHED đóng sạch yêu cầu SRC treo.",
    packId: "FAP-02",
    auth: ["DOC-RULE-35", "AC-SRC-13", "FRS §5.1"],
    exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
    pre: ["SRC-XDOM-05 đang PENDING trên ca SH-XDOM-05 (PENDING_APPROVAL)"],
    out: ["Khi SH-XDOM-05 chuyển sang PUBLISHED -> SRC-XDOM-05 tự động chuyển AUTO_REJECTED và chặn duyệt muộn 409"],
    guards: ["Lifecycle boundary between Registration phase & Published phase"],
    expectedCodeVi: "AUTO_REJECTED -> 409 SRC_ALREADY_TERMINAL",
    nonMutVi: ["Không hoàn slot sau khi ca đã PUBLISHED"],
  },
  {
    id: "XDOM-06",
    domain: "CROSS_DOMAIN",
    reqId: "SRC-XDOM-06-OFF",
    targetRoute: "/manager/approvals/shift-cancellations/SRC-XDOM-06-OFF",
    cat: "XDOM_SRC_VS_ROSTER",
    title: "Đối chiếu Chính thức vs Thử việc hủy đăng ký trên cùng một Ca đa kỹ năng",
    obj: "Chính thức hoàn +1 slot Thu ngân; Thử việc hoàn 0 slot Thu ngân; Pha chế giữ nguyên 0/2.",
    packId: "FAP-02",
    auth: ["FRS §5.1.1", "FRS §5.1.2", "DOC-RULE-35"],
    exec: "EXECUTABLE_HAPPY_PATH",
    pre: ["SH-XDOM-06 có Thu ngân trống 1/2 (1 chính thức + 1 thử việc), Pha chế trống 0/2"],
    out: ["Duyệt cả 2 yêu cầu -> Thu ngân trống 2/2 (+1 từ chính thức, +0 từ thử việc), Pha chế giữ nguyên 0/2"],
    guards: ["Official vs Probation quota accounting + Skill bucket isolation"],
    expectedCodeVi: "200 OK · CASHIER 2/2, BARISTA 0/2",
    nonMutVi: ["Bucket Pha chế không bị cộng nhầm"],
  },
  {
    id: "XDOM-07",
    domain: "CROSS_DOMAIN",
    reqId: "LV-XDOM-07",
    targetRoute: "/manager/approvals/leaves/LV-XDOM-07",
    cat: "XDOM_MISSING_BOTH_BUCKET",
    title: "Liên thông trần AnnualDailyBucket <= 1.0 ngày giữa Ticket Thiếu chấm cả hai (0.5 ngày) & Đơn nghỉ phép năm",
    obj: "Đảm bảo tổng phép năm bị trừ trong một ngày công không bao giờ vượt 1.0 ngày.",
    packId: "FAP-03",
    auth: ["HH-783 R2.0", "DOC-RULE-42", "OPEN-BA-05"],
    exec: "EXECUTABLE_HAPPY_PATH",
    pre: ["Ngày 07/12 của Phạm Thu Trang đã có 0.5 ngày từ Missing Both Annual Leave"],
    out: ["Duyệt LV-XDOM-07 (ca 1.0 ngày) chỉ trừ thêm +0.5 ngày (tổng ngày 07/12 = 1.0 ngày)"],
    guards: ["AnnualDailyBucket cap across Attendance & Leave"],
    expectedCodeVi: "200 OK · AdditionalAnnualDebit = 0.5 ngày",
    nonMutVi: ["Tổng trừ phép ngày 07/12 không vượt 1.0 ngày"],
    pendingNote: "Cầu nối runtime backend thực giữa Attendance & Leave được ghi nhận CONTRACT_PENDING (OPEN-BA-05).",
  },
  {
    id: "XDOM-08",
    domain: "CROSS_DOMAIN",
    reqId: "SW-REQ-001",
    targetRoute: "/manager",
    cat: "XDOM_RBAC_EFFECTIVE_SCOPE",
    title: "Cô lập Ma trận Phân quyền Liên miền (HH-728) & Phạm vi Dữ liệu Hiệu lực trên đủ cả 4 module (SW, SRC, LV, LVC)",
    obj: "Quyền Duyệt Ticket chấm công KHÔNG cấp quyền xem/duyệt Đổi ca, Hủy ĐK ca, Nghỉ phép và Hủy nghỉ phép; CHT Quận 1 bị chặn 403 trên cả 4 miền tại Hà Nội.",
    packId: "FAP-00",
    auth: ["HH-728 v1.1", "Core FRS v1.4.4.2", "QC-05"],
    persona: "mgr-ticket-only",
    exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
    pre: ["Persona Đặng Quốc Khánh (chỉ có canApproveTickets) & Võ Thị Lan (chỉ có phạm vi Quận 1)"],
    out: ["Chặn 403 trên detail, preview và commit ở đủ cả 4 miền (Đổi ca, Hủy ĐK ca, Nghỉ phép, Hủy nghỉ phép) với 0 biến đổi dữ liệu"],
    guards: ["Domain-isolated permissions + Effective Branch/Cluster/Region scope across all 4 modules"],
    expectedCodeVi: "403 FORBIDDEN_* / 403 OUT_OF_DATA_SCOPE (trên cả 4 miền)",
    nonMutVi: ["SW-REQ-001, SRC-REQ-001, LV-REQ-001 và LVC-REQ-001 không biến đổi trạng thái hay audit"],
  },
  {
    id: "XDOM-09",
    domain: "CROSS_DOMAIN",
    reqId: "SRC-XDOM-09",
    targetRoute: "/manager/approvals/shift-cancellations/SRC-XDOM-09",
    cat: "XDOM_SRC_VS_ROSTER",
    title: "Luồng Xếp lịch duyệt Đăng ký thành Phân công (ShiftAssignment) trong khi Quản lý đang mở SRC → Tự động đóng SRC & chặn commit đè (AC-SRC-10)",
    obj: "Kiểm chứng ranh giới đồng thời giữa màn hình Duyệt bảng đăng ký ca và màn hình Duyệt hủy đăng ký ca.",
    packId: "FAP-02",
    auth: ["DOC-RULE-35", "AC-SRC-10", "BR-SRC-07", "FAP-02 §3"],
    exec: "EXECUTABLE_GUARD_OR_REJECT_PATH",
    pre: ["SRC-XDOM-09 đang PENDING trên REG-XDOM-09 (Ca SH-XDOM-09 PENDING_APPROVAL)"],
    out: ["Luồng xếp lịch duyệt REG-XDOM-09 -> tạo ASG-FROM-REG-XDOM-09 (ACTIVE) và tự động đóng SRC-XDOM-09 sang AUTO_REJECTED; Quản lý bấm commit SRC muộn bị chặn 409"],
    guards: ["Registration conversion wins -> auto-close pending SRC & protect active ShiftAssignment"],
    expectedCodeVi: "AUTO_REJECTED -> 409 STALE_VERSION_CONFLICT",
    nonMutVi: ["Phân công mới ASG-FROM-REG-XDOM-09 giữ nguyên ACTIVE, không bị xóa ngược"],
  },
];
