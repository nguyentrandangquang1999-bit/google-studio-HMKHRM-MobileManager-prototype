import React from "react";
import { X, AlertTriangle, FileText, Image as ImageIcon, Film, Lock, CheckCircle2 } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import {
  formatAttachmentCategoryLabel,
  formatUploadStateLabel,
} from "@/lib/managerPresentationLabels";
import type { EvidenceAttachment } from "@/types/managerTicketApproval";

interface EvidencePreviewModalProps {
  attachment: EvidenceAttachment | null;
  availability: "AVAILABLE" | "UNAVAILABLE" | "INVALID" | "NONE";
  unavailableReason?: string | null;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * SCREEN M12 — Manager Evidence Preview (Read-Only Immutable Snapshot).
 * - Preserves employee evidence ownership (no edit/replace controls).
 * - Displays explicit error state when evidence is unavailable/invalid (SC-30).
 * - Never displays a fake successful preview on broken/failed attachments.
 */
export default function EvidencePreviewModal({
  attachment,
  availability,
  unavailableReason,
  onClose,
}: EvidencePreviewModalProps) {
  const isBroken =
    !attachment ||
    availability === "UNAVAILABLE" ||
    availability === "INVALID" ||
    attachment.uploadState === "UPLOAD_FAILED";

  return (
    <AnimatePresence>
      {attachment && (
        <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-0 sm:p-4">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.18 }}
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-500">
                  Xem trước bằng chứng · Bản chụp bất biến
                </p>
                <h3 className="text-sm font-bold text-slate-900 truncate">{attachment.fileName}</h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng xem trước"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Preview Viewport */}
            <div className="p-4 overflow-y-auto space-y-4">
              {isBroken ? (
                <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-white border border-red-200 text-red-600 flex items-center justify-center mx-auto">
                    <AlertTriangle className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-red-800">
                      Không thể hiển thị bằng chứng
                    </p>
                    <p className="text-xs text-red-700 leading-relaxed">
                      {attachment.validationError ||
                        unavailableReason ||
                        "Tệp đính kèm không khả dụng hoặc chưa vượt qua xác thực máy chủ."}
                    </p>
                  </div>
                  <p className="text-[11px] text-red-700">
                    Trạng thái: <strong>{formatUploadStateLabel(attachment.uploadState)}</strong> ·
                    Kích thước: <span className="font-mono">{formatBytes(attachment.sizeBytes)}</span>
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden">
                  {attachment.category === "IMAGE" && (
                    <div className="p-5 flex flex-col items-center justify-center min-h-[210px] bg-gradient-to-br from-slate-100 to-[#F0F6FA] text-center space-y-3">
                      <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-[#558BAD] shadow-xs">
                        <ImageIcon className="w-7 h-7" />
                      </div>
                      <div className="space-y-1 max-w-xs">
                        <p className="text-xs font-bold text-slate-900">
                          Ảnh bằng chứng đã xác thực
                        </p>
                        <p className="text-[11px] text-slate-600 font-mono break-all">
                          {attachment.fileName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Định dạng {attachment.mimeType} · {formatBytes(attachment.sizeBytes)} · Dưới ngưỡng 5 MB
                        </p>
                      </div>
                    </div>
                  )}

                  {attachment.category === "DOCUMENT" && (
                    <div className="p-5 flex flex-col items-center justify-center min-h-[210px] bg-white text-center space-y-3">
                      <div className="w-14 h-14 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-700">
                        <FileText className="w-7 h-7" />
                      </div>
                      <div className="space-y-1 max-w-xs">
                        <p className="text-xs font-bold text-slate-900">
                          Tài liệu PDF / Biên bản xác nhận
                        </p>
                        <p className="text-[11px] text-slate-600 font-mono break-all">
                          {attachment.fileName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {attachment.mimeType} · {formatBytes(attachment.sizeBytes)}
                        </p>
                      </div>
                    </div>
                  )}

                  {attachment.category === "VIDEO" && (
                    <div className="p-5 flex flex-col items-center justify-center min-h-[210px] bg-slate-900 text-white text-center space-y-3">
                      <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center">
                        <Film className="w-7 h-7 text-sky-300" />
                      </div>
                      <div className="space-y-1 max-w-xs">
                        <p className="text-xs font-bold">Video bằng chứng đã xác thực</p>
                        <p className="text-[11px] text-slate-300 font-mono break-all">
                          {attachment.fileName}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {attachment.mimeType} · {formatBytes(attachment.sizeBytes)}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Evidence Metadata Table */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Mã tệp</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {attachment.attachmentId || "Chưa cấp"}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Phân loại</span>
                  <span className="font-semibold text-slate-800">
                    {formatAttachmentCategoryLabel(attachment.category)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Dung lượng (≤ 5 MB)</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {formatBytes(attachment.sizeBytes)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Trạng thái tệp</span>
                  <span className="font-semibold text-slate-800 inline-flex items-center gap-1">
                    {!isBroken && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                    {formatUploadStateLabel(attachment.uploadState)}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-200 flex items-start gap-1.5 text-[11px] text-slate-500">
                  <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                  <span>
                    Bằng chứng thuộc quyền sở hữu bản nộp của nhân viên và được khóa bất biến sau
                    khi gửi. Quản lý chỉ xem đối soát, không thể thay thế tệp.
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 bg-white">
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold"
              >
                Đóng xem trước
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
