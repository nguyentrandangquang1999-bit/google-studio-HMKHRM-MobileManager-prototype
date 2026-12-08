import type { AdhocPolicyConfig, AdhocUnsubmittedAuthorityMode } from "@/types/managerTicketApproval";

export type QaLauncherViewMode = "HOME" | "CORE_DIRECTORY" | "SCENARIO_WORKSPACE";

export interface QaLauncherNavigationState {
  openQaTools: boolean;
  viewMode: QaLauncherViewMode;
  activeScenarioWorkspaceCode: string | null;
  expandIntegrationSuite: boolean;
  expandQaAdmin: boolean;
  expandPolicyThresholds: boolean;
  expandUnsubmittedAuthority: boolean;
  expandExtendedVariants: boolean;
}

export const INITIAL_QA_LAUNCHER_NAVIGATION_STATE: QaLauncherNavigationState = {
  openQaTools: false,
  viewMode: "HOME",
  activeScenarioWorkspaceCode: null,
  expandIntegrationSuite: false,
  expandQaAdmin: false,
  expandPolicyThresholds: false,
  expandUnsubmittedAuthority: false,
  expandExtendedVariants: false,
};

export interface QaLauncherRouteOriginState {
  fromQaLauncher?: boolean;
  returnViewMode?: QaLauncherViewMode;
  scenarioCode?: string | null;
  returnToTicketId?: string | null;
  returnToTicketCode?: string | null;
  parentOriginState?: QaLauncherRouteOriginState | null;
}

export interface ExtendedScenarioCapabilityMeta {
  scenarioCode: string;
  baseTicketId: string;
  workspaceTitle: string;
  directorySecondaryIndicator: string;
  workspaceSummary: string;
  supportsAdhocPolicyConfig: boolean;
  variantCount: number;
}

/**
 * Extensible registry for Core Scenarios that expose contextual QA capabilities
 * (Level 3 Scenario Workspace). Designed so future scenarios (e.g. SC-15) can
 * plug into the same hierarchy without adding top-level sections on Manager Home.
 */
export const EXTENDED_SCENARIO_CAPABILITIES: Record<string, ExtendedScenarioCapabilityMeta> = {
  "SC-14": {
    scenarioCode: "SC-14",
    baseTicketId: "TK-MGR-014",
    workspaceTitle: "SC-14 — Ca đột xuất / Bổ sung",
    directorySecondaryIndicator: "Có 9 biến thể kiểm thử nâng cao",
    workspaceSummary:
      "Truy cập trực tiếp Ticket SC-14 gốc, xem/chỉnh cấu hình hậu kiểm Ad-hoc và mở 9 biến thể kiểm chứng độc lập (Variant A–I) theo quy trình chuẩn Option E2.2 (tách biệt quyết định hạng mục Bước 2 với 2 quyết định cấp phiếu: Duyệt chốt công (B2) và Từ chối toàn bộ công ca).",
    supportsAdhocPolicyConfig: true,
    variantCount: 9,
  },
  "SC-15": {
    scenarioCode: "SC-15",
    baseTicketId: "TK-MGR-015",
    workspaceTitle: "SC-15 — Tự đóng ca đột xuất khi trùng ca chuẩn",
    directorySecondaryIndicator: "Có 9 biến thể & Cấu hình",
    workspaceSummary:
      "Truy cập trực tiếp Ticket SC-15 gốc (chưa có bằng chứng cấp hạng mục cho chiều chấm ra bị thiếu), chỉnh cấu hình hậu kiểm Ad-hoc và mở 9 biến thể kiểm chứng độc lập (Variant A–I), bao gồm SC15-VAR-C (bằng chứng 13:00 chuẩn) và SC15-VAR-I (kiểm thử nâng cao đối soát giờ ra vượt mốc tự đóng ca 14:05 theo BD-SC15-03).",
    supportsAdhocPolicyConfig: true,
    variantCount: 9,
  },
};

export interface ManagerQaVariantMeta {
  variantId: string;
  variantBadge: string;
  verificationObjective: string;
  expectedBusinessBehavior: string;
  recommendedTestConfig: string;
  inputGuidance?: string;
}

export type Sc14VariantQaMetadata = ManagerQaVariantMeta;

/**
 * Authoritative QA verification guidance for existing SC-14 Extended Variants A–I.
 * Preserves all original fixture IDs, Ticket codes, Raw Actual data, and Evidence data.
 */
export const SC14_VARIANT_QA_METADATA: Record<string, Sc14VariantQaMetadata> = {
  "SC14-VAR-A": {
    variantId: "SC14-VAR-A",
    variantBadge: "Variant A",
    verificationObjective:
      "Kiểm chứng hậu kiểm 0 ngoại lệ khi Chấm vào sớm & Chấm ra trễ đều nằm trong ngưỡng cho phép.",
    expectedBusinessBehavior:
      "Giờ chuẩn 30/11/2026 09:30 → 13:30 so với thực tế 09:28 → 13:34: sinh 0 hạng mục ngoại lệ, giữ Official Time = 30/11/2026 09:28 → 13:34, mở nút Duyệt chốt công (B2) ở Bước 2 (hoặc Từ chối toàn bộ công ca 0 giờ).",
    recommendedTestConfig: "Demo mặc định (15p / 5p / 5p / 30p).",
  },
  "SC14-VAR-B": {
    variantId: "SC14-VAR-B",
    variantBadge: "Variant B",
    verificationObjective:
      "Kiểm chứng quy tắc chống vượt công khi nhân viên Chấm vào sớm vượt ngưỡng (Early In BEYOND).",
    expectedBusinessBehavior:
      "Thực tế vào 08:40 so với chuẩn 30/11/2026 09:30 (sớm 50p > 15p): phân loại BEYOND, neo mốc tính công về giờ chuẩn 09:30, giữ Official In = 08:40, sinh 0 hạng mục vi phạm vào sớm và 0 phút OT đầu ca.",
    recommendedTestConfig: "Demo mặc định (15p / 5p / 5p / 30p) hoặc Demo nghiêm ngặt.",
  },
  "SC14-VAR-C": {
    variantId: "SC14-VAR-C",
    variantBadge: "Variant C",
    verificationObjective:
      "Kiểm chứng hạng mục Đi trễ vượt ngưỡng có bản nộp Chỉ giải trình (REASON_ONLY) cấp hạng mục.",
    expectedBusinessBehavior:
      "Thực tế vào 09:50 so với chuẩn 30/11/2026 09:30 (trễ 20p > 5p): sinh 1 hạng mục Đi trễ gắn giải trình; cả Duyệt lẫn Từ chối giải trình ở Bước 2 đều ghi nhận 0 phút điều chỉnh và vẫn mở Duyệt chốt công (B2) cho phần công hợp lệ.",
    recommendedTestConfig: "Demo mặc định (15p / 5p / 5p / 30p).",
  },
  "SC14-VAR-D": {
    variantId: "SC14-VAR-D",
    variantBadge: "Variant D",
    verificationObjective:
      "Kiểm chứng hạng mục Về sớm vượt ngưỡng có bằng chứng hợp lệ (EVIDENCE_EXCEPTION), tách biệt tạm tính với hiệu lực chốt công.",
    expectedBusinessBehavior:
      "Giờ chuẩn 30/11/2026 09:30 → 13:30, thực tế ra 13:10 (sớm 20p > 5p): Duyệt ngoại lệ tạm tính +20p (chỉ có hiệu lực khi bấm Duyệt chốt công (B2)); Từ chối ngoại lệ ghi 0p điều chỉnh nhưng vẫn cho Duyệt chốt công (B2); Từ chối toàn bộ công ca đưa công ca = 0 giờ và hủy hiệu lực +20p tạm tính.",
    recommendedTestConfig: "Demo mặc định (15p / 5p / 5p / 30p).",
  },
  "SC14-VAR-E": {
    variantId: "SC14-VAR-E",
    variantBadge: "Variant E",
    verificationObjective:
      "Kiểm chứng quyết định OT trọn gói (All-or-None) khi Ra trễ vượt ngưỡng và hủy hiệu lực OT khi Từ chối toàn bộ công ca.",
    expectedBusinessBehavior:
      "Thực tế ra 14:45 so với chuẩn 30/11/2026 13:30 (trễ 75p, ngưỡng 30p): OT đủ điều kiện = 45 phút; chọn Có tính OT (45p) hoặc Không tính OT (0p) ở Bước 2 rồi Duyệt chốt công (B2), hoặc Từ chối toàn bộ công ca (OT hiệu lực = 0p).",
    recommendedTestConfig: "Demo mặc định (15p / 5p / 5p / 30p).",
  },
  "SC14-VAR-F": {
    variantId: "SC14-VAR-F",
    variantBadge: "Variant F",
    verificationObjective:
      "Kiểm chứng xử lý độc lập 2 hạng mục cùng lúc (Chiều vào chưa giải trình NO_SUBMISSION + Chiều ra OT có bằng chứng).",
    expectedBusinessBehavior:
      "Sinh 2 hạng mục trên cùng phiên hậu kiểm; quyết định từng hạng mục ở Bước 2 không làm mất hiệu lực phiên hậu kiểm của chiều còn lại trước khi Duyệt chốt công (B2). Có thể đổi quyền NO_SUBMISSION để kiểm tra chặn chốt công.",
    recommendedTestConfig:
      "Thử lần lượt 'Cho phép ghi nhận vi phạm chưa giải trình' và 'Chặn khi chưa nộp giải trình'.",
  },
  "SC14-VAR-G": {
    variantId: "SC14-VAR-G",
    variantBadge: "Variant G",
    verificationObjective:
      "Kiểm chứng ca đột xuất qua nửa đêm (00:00) với 3 lựa chọn hạch toán ngày công và tính OT qua ngày.",
    expectedBusinessBehavior:
      "Giờ chuẩn 30/11/2026 22:00 → 01/12/2026 06:00 bắt buộc Quản lý chọn rõ 1 trong 3 phương thức hạch toán ngày công ở Bước 1 trước khi xử lý Bước 2 và Duyệt chốt công (B2).",
    recommendedTestConfig: "Demo mặc định (15p / 5p / 5p / 30p) · Thiết lập giờ chuẩn qua 00:00.",
  },
  "SC14-VAR-H": {
    variantId: "SC14-VAR-H",
    variantBadge: "Variant H",
    verificationObjective:
      "Kiểm chứng cổng bảo vệ vòng đời ca khi Ca đột xuất vẫn đang diễn ra (ACTIVE_SHIFT).",
    expectedBusinessBehavior:
      "Cổng bảo vệ an toàn (fail-closed) chặn Thiết lập giờ công chuẩn (B1), Duyệt chốt công (B2) và Từ chối toàn bộ công ca khi ca đang diễn ra (ACTIVE_SHIFT), hiển thị: 'Ca đột xuất vẫn đang diễn ra. Vui lòng xử lý sau khi ca kết thúc.' mà không tự đóng ca hay tạo Raw Out.",
    recommendedTestConfig: "Mọi cấu hình chính sách (vòng đời ca chặn trước hậu kiểm và từ chối).",
  },
  "SC14-VAR-I": {
    variantId: "SC14-VAR-I",
    variantBadge: "Variant I",
    verificationObjective:
      "Kiểm chứng chế độ chỉ đọc (Read-Only) toàn diện khi Ticket thuộc kỳ công đã khóa (LOCKED).",
    expectedBusinessBehavior:
      "Khóa toàn bộ thao tác Thiết lập giờ công chuẩn (B1), xử lý hạng mục Bước 2, Duyệt chốt công (B2) và Từ chối toàn bộ công ca (mã bảo vệ 423 PAYROLL_PERIOD_LOCKED).",
    recommendedTestConfig: "Mọi cấu hình chính sách (khóa kỳ công ưu tiên cao nhất).",
  },
};

/**
 * Authoritative QA verification guidance for SC-15 Extended Variants A–H
 * (Auto-closed Ad-hoc on Standard Shift Overlap with Embedded Missing Out).
 * Preserves SC-15 base ticket TK-MGR-015 untouched while giving BA direct
 * access to deterministic SC-15 test paths including SC15-VAR-C (valid item evidence).
 */
export const SC15_VARIANT_QA_METADATA: Record<string, ManagerQaVariantMeta> = {
  "SC15-VAR-A": {
    variantId: "SC15-VAR-A",
    variantBadge: "Variant A",
    verificationObjective:
      "Kiểm chứng SC-15 khi nhân viên chỉ có tệp đính kèm ở yêu cầu ca đột xuất gốc (phieu_nhap_kho_sang_cg.pdf) nhưng chưa nộp bằng chứng cấp hạng mục cho chiều chấm ra bị thiếu (NO_SUBMISSION).",
    expectedBusinessBehavior:
      "Chặn Hợp thức hóa giờ chấm ra (không tự sao chép bằng chứng hay lý do của phiếu cha sang hạng mục thiếu chấm ra theo HH-764); cho phép Từ chối hợp thức hóa giờ ra (giữ phiếu cha Chờ duyệt) hoặc Từ chối toàn bộ công ca (0 giờ, chỉ áp dụng Ca đột xuất A).",
    recommendedTestConfig: "Demo mặc định (15p / 5p / 5p / 30p).",
    inputGuidance: "Bước 1: 30/11/2026 10:02 → 30/11/2026 13:00 (không cảnh báo chồng ca).",
  },
  "SC15-VAR-B": {
    variantId: "SC15-VAR-B",
    variantBadge: "Variant B",
    verificationObjective:
      "Kiểm chứng SC-15 khi nhân viên chỉ nộp giải trình văn bản cấp hạng mục (REASON_ONLY), không đính kèm bằng chứng.",
    expectedBusinessBehavior:
      "Hiển thị trạng thái 'Chỉ giải trình', ẩn/chặn ô nhập Giờ ra được duyệt (HH-764 bắt buộc có bằng chứng hợp lệ để hợp thức hóa thiếu chấm công), không thể Duyệt chốt công (B2) khi chưa hợp thức hóa chiều ra.",
    recommendedTestConfig: "Demo mặc định (15p / 5p / 5p / 30p).",
    inputGuidance: "Bước 1: 30/11/2026 10:02 → 30/11/2026 13:00.",
  },
  "SC15-VAR-C": {
    variantId: "SC15-VAR-C",
    variantBadge: "Variant C",
    verificationObjective:
      "Kiểm chứng luồng thành công SC-15 với bản nộp bằng chứng hợp lệ cấp hạng mục (DEMO snapshot SUB-SC15-VAR-C-OUT · xac_nhan_ban_giao_kho_1300.pdf).",
    expectedBusinessBehavior:
      "Bước 1 thiết lập giờ chuẩn (không cảnh báo tại 13:00) → Bước 2 mở ô nhập Giờ ra được duyệt → Hợp thức hóa 30/11/2026 13:00 (phiếu cha vẫn Chờ duyệt ở trạng thái tạm tính) → Duyệt chốt công (B2) chốt Official In 10:02, Official Out 13:00, bảo toàn Raw Out = Chưa ghi nhận và System Closure = 13:00.",
    recommendedTestConfig: "Demo mặc định (15p / 5p / 5p / 30p).",
    inputGuidance:
      "Bước 1: 30/11/2026 10:02 → 30/11/2026 13:00 · Bước 2: Giờ ra được duyệt = 30/11/2026 13:00 (hoặc 13:30 để kiểm tra không giới hạn cứng).",
  },
  "SC15-VAR-D": {
    variantId: "SC15-VAR-D",
    variantBadge: "Variant D",
    verificationObjective:
      "Kiểm chứng cảnh báo không chặn Option B (BD-SC15-01) khi Giờ kết thúc ca chuẩn vượt mốc đóng vận hành 13:00 / chồng Ca tiêu chuẩn B (13:00–21:00) và kiểm chứng chặn Giờ ra được duyệt không hợp lệ (≤ 10:02 hoặc sai ngày).",
    expectedBusinessBehavior:
      "Nhập Giờ kết thúc chuẩn 13:30 hoặc 21:00 hiện cảnh báo 'Lưu ý về khung giờ ca đột xuất' với 2 nút 'Chỉnh sửa' (giữ nguyên dữ liệu) và 'Tiếp tục hậu kiểm' (không chặn cứng); tại Bước 2, nhập Giờ ra được duyệt ≤ 10:02 bị chặn an toàn.",
    recommendedTestConfig: "Demo mặc định (15p / 5p / 5p / 30p).",
    inputGuidance:
      "Bước 1: Thử 13:30 (vượt mốc đóng & chồng ca B) hoặc 23:00; Bước 2: Thử giờ ra 09:50 (chặn) rồi đổi thành 13:00 (hợp lệ).",
  },
  "SC15-VAR-E": {
    variantId: "SC15-VAR-E",
    variantBadge: "Variant E",
    verificationObjective:
      "Kiểm chứng phát sinh đồng thời 2 hạng mục độc lập trên SC-15: Đi trễ chiều vào (LATE_IN) và Thiếu chấm ra gộp (EMBEDDED_MISSING_OUT).",
    expectedBusinessBehavior:
      "Thiết lập Giờ chuẩn 09:40 → 13:00 so với Raw In 10:02 (trễ 22p > 5p) sinh 2 hạng mục IN và OUT xử lý độc lập; mỗi hạng mục giữ đúng trạng thái bằng chứng và yêu cầu hoàn tất cả 2 trước khi Duyệt chốt công (B2).",
    recommendedTestConfig: "Demo mặc định (15p / 5p / 5p / 30p).",
    inputGuidance: "Bước 1: 30/11/2026 09:40 → 30/11/2026 13:00 · Bước 2: xử lý riêng chiều Vào và chiều Ra.",
  },
  "SC15-VAR-F": {
    variantId: "SC15-VAR-F",
    variantBadge: "Variant F",
    verificationObjective:
      "Kiểm chứng Hậu kiểm lại (Recompute) ở Bước 1 sau khi đã tạm hợp thức hóa giờ chấm ra ở Bước 2.",
    expectedBusinessBehavior:
      "Chỉnh Giờ chuẩn Bước 1 làm mất hiệu lực quyết định tạm tính cũ và lưu vào lịch sử hậu kiểm (invalidatedEvaluations), đồng thời vẫn giữ nguyên bản nộp bằng chứng hợp lệ của hạng mục thiếu chấm ra (xac_nhan_ban_giao_kho_1300.pdf) để gắn lại ở phiên mới.",
    recommendedTestConfig: "Demo mặc định (15p / 5p / 5p / 30p).",
    inputGuidance:
      "Bước 1 (10:02–13:00) → Bước 2 Hợp thức hóa 13:00 → Quay lại Bước 1 đổi sang 10:02–13:30 (xem cảnh báo Option B) → Tiếp tục hậu kiểm.",
  },
  "SC15-VAR-G": {
    variantId: "SC15-VAR-G",
    variantBadge: "Variant G",
    verificationObjective:
      "Kiểm chứng Từ chối toàn bộ công ca (REJECT_FULL_TICKET) sau khi đã tạm hợp thức hóa giờ chấm ra ở Bước 2.",
    expectedBusinessBehavior:
      "Xem trước và kết thúc ghi rõ chỉ từ chối Ca đột xuất A (0 giờ, hủy hiệu lực Giờ ra hợp thức hóa tạm tính) và giữ nguyên độc lập Ca tiêu chuẩn B (13:00–21:00), không tự mở lại Ca đột xuất A.",
    recommendedTestConfig: "Demo mặc định (15p / 5p / 5p / 30p).",
    inputGuidance:
      "Bước 1 (10:02–13:00) → Bước 2 Hợp thức hóa 13:00 → Chọn 'Từ chối toàn bộ công ca' và đối chiếu Terminal Readback.",
  },
  "SC15-VAR-H": {
    variantId: "SC15-VAR-H",
    variantBadge: "Variant H",
    verificationObjective:
      "Kiểm chứng chế độ chỉ đọc (Read-Only) của SC-15 khi thuộc kỳ công đã khóa (423 PAYROLL_PERIOD_LOCKED).",
    expectedBusinessBehavior:
      "Hiển thị đầy đủ bằng chứng hợp lệ của hạng mục và thông tin đóng ca trùng ca chuẩn nhưng khóa toàn bộ thao tác Bước 1, Bước 2, Duyệt chốt công (B2) và Từ chối toàn bộ công ca.",
    recommendedTestConfig: "Mọi cấu hình chính sách (khóa kỳ công ưu tiên cao nhất).",
    inputGuidance: "Mở Ticket để kiểm tra trạng thái chỉ đọc và mã bảo vệ khóa kỳ công.",
  },
  "SC15-VAR-I": {
    variantId: "SC15-VAR-I",
    variantBadge: "Variant I",
    verificationObjective:
      "Kiểm thử nâng cao — Giờ ra vượt mốc tự đóng ca (BD-SC15-03 Option C: Cảnh báo + Lý do đối soát bắt buộc + Xác nhận đối chiếu bằng chứng). Sử dụng dữ liệu kiểm thử DEMO (bien_ban_ban_giao_kho_keo_dai_1405_demo.pdf).",
    expectedBusinessBehavior:
      "Case 1 (13:00): Không bật hộp thoại đối soát. Case 2 (14:05): Hiện cảnh báo inline & hộp thoại 'ĐỐI SOÁT GIỜ CHẤM RA' (vượt 65p, giao lịch Ca Chiều 65p), bắt buộc nhập lý do + tích xác nhận; chọn 'Chỉnh sửa' không lưu thay đổi; chọn 'Tiếp tục hợp thức hóa' chỉ lưu tạm ở Bước 2 (giờ đề xuất, chưa chính thức) và hiển thị tóm tắt đối soát trong Xem trước Duyệt chốt công (B2). Case 3 (đổi 14:05 → 14:30 hoặc 22:00): Yêu cầu đối soát lại với thời lượng chính xác (vượt 540p, giao lịch Ca Chiều 480p).",
    recommendedTestConfig: "Demo mặc định (15p / 5p / 5p / 30p).",
    inputGuidance:
      "Bước 1: 30/11/2026 10:02 → 30/11/2026 13:00 · Bước 2: Thử 13:00 (không hộp thoại), rồi thử 14:05 (bật đối soát 65p), sau đó kiểm tra Xem trước Duyệt chốt công (B2) & Terminal Readback.",
  },
};

export function formatAdhocPolicyCompactSummary(
  policy: AdhocPolicyConfig,
  configuredUnsubmittedAuthority?: AdhocUnsubmittedAuthorityMode
): {
  thresholdSummary: string;
  authoritySummary: string;
  configuredAuthoritySummary: string;
  scopeDisclosure: string;
} {
  let thresholdSummary: string;
  if (
    policy.presetId === "UNVERIFIED_UNAVAILABLE" ||
    policy.earlyInThresholdMinutes === null ||
    policy.lateInThresholdMinutes === null ||
    policy.earlyOutThresholdMinutes === null ||
    policy.lateOutThresholdMinutes === null
  ) {
    thresholdSummary = "Chưa đối soát chi nhánh · Chặn hậu kiểm an toàn";
  } else {
    const shortName =
      policy.presetId === "DEMO_DEFAULT"
        ? "Demo mặc định"
        : policy.presetId === "DEMO_STRICT"
        ? "Demo nghiêm ngặt"
        : policy.label;
    thresholdSummary = `${shortName} · ${policy.earlyInThresholdMinutes}p / ${policy.lateInThresholdMinutes}p / ${policy.earlyOutThresholdMinutes}p / ${policy.lateOutThresholdMinutes}p`;
  }

  const effectiveAuth = policy.unsubmittedItemAuthority;
  const authoritySummary =
    effectiveAuth === "ALLOW_DEMO_VIOLATION_ADJUDICATION"
      ? "Cho phép ghi nhận vi phạm chưa giải trình (Demo)"
      : "Chặn khi nhân viên chưa nộp giải trình cấp hạng mục";

  const savedAuth = configuredUnsubmittedAuthority ?? effectiveAuth;
  const configuredAuthoritySummary =
    savedAuth === "ALLOW_DEMO_VIOLATION_ADJUDICATION"
      ? "Cho phép ghi nhận vi phạm chưa giải trình (Demo)"
      : "Chặn khi nhân viên chưa nộp giải trình cấp hạng mục";

  return {
    thresholdSummary,
    authoritySummary,
    configuredAuthoritySummary,
    scopeDisclosure:
      "Phạm vi áp dụng: Cấu hình QA này dùng chung cho các kịch bản Ca đột xuất (gồm SC-14 gốc, biến thể A–I và SC-15) và được giữ nguyên khi chuyển màn hình.",
  };
}
