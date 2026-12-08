# HMK HRM — MANAGER MOBILE TICKET APPROVAL (`R1.1.1.12`)
## FINAL BA UAT & HANDOVER GUIDE

- **Build Identity (`APP_BUILD_NOTE`)**: `HMK Mobile — Manager Ticket Approval R1.1.1.12`
- **Authoritative Core FRS**: `HMK HRM Core FRS v1.4.4.2`
- **Authoritative Source Archive**: `release/HMK_HRM_MANAGER_TICKET_APPROVAL_R1.1.1.12_FINAL_SOURCE.zip`

---

## 1. Quick Start & Automated Verification Commands

```bash
# 1. Install dependencies (if running from extracted ZIP)
npm install

# 2. Start local prototype server (port 3000)
npm run dev

# 3. Run full Manager Ticket Approval QA suite in UTC & Vietnam business timezones
TZ=UTC npx tsx scripts/verify-manager-approval.ts
TZ=Asia/Ho_Chi_Minh npx tsx scripts/verify-manager-approval.ts

# 4. Run Employee Evidence CR & Travel Boundary regression suite
npx tsx scripts/verify-evidence-cr.ts

# 5. Run TypeScript static check & production build
npm run lint
npm run build
```

Expected QA Summary in both `TZ=UTC` and `TZ=Asia/Ho_Chi_Minh`:
`Summary: 503/503 PASSED, 0 FAILED, 8 CONTRACT_PENDING (3935 assertions executed)`

---

## 2. Demo Manager Personas for Human BA UAT

Use the top Manager Persona Switcher / QA Scenario Launcher in the Manager Workspace:

| Persona ID | Display Name & Role | Branch Scope | Key Permission Profile |
| --- | --- | --- | --- |
| **`mgr-cht-nt`** | **Lê Hoàng Nam** — Cửa hàng trưởng (`CHT`) | `br-nt` (HMK Nguyễn Trãi) | Full Manager Actions (`Approve`, `Reject Deviation`, `Reject Full`, `Ad-hoc Step 1/2`, `Controlled Correction`). |
| **`mgr-sup-hn`** | **Trần Quốc Bảo** — Supervisor Cụm Hà Nội | `br-nt`, `br-cg` | Multi-branch Cluster Supervisor (`Approve`, `Reject Deviation`, `Reject Full`, `Ad-hoc Step 1/2`, `Controlled Correction`). |
| **`mgr-om-north`** | **Nguyễn Minh Tuấn** — Operation Manager Miền Bắc (`OM`) | `br-nt`, `br-cg`, `br-hd` | Regional Manager covering `SC-24` (`br-hd`), `SC-25`, `SC-28`, `SC-30`. |
| **`mgr-readonly`** | **Phạm Thu Trang** — Quản lý Chỉ xem (`HR / Audit Read-Only`) | `br-nt`, `br-cg`, `br-hd` | `canViewTickets = true`, all decision & Controlled Correction permissions `false`. |
| **`mgr-out-of-scope`** | **Vũ Đức Anh** — CHT Ngoài phạm vi (`HMK Đà Nẵng`) | `br-dn` | Out-of-scope verification (`403` on northern branch tickets). |
| **`emp-only`** | **Hoàng Văn Phúc** — Nhân viên (`Employee Only`) | None | Blocked from Manager Workspace (`403`). |

---

## 3. Step-by-Step Human BA UAT Checklist for `R1.1.1.12` Closures

### UAT-01 — Mandatory Reject Full Impact Preview & Record Binding (`FINAL-F01` & `FINAL-F03`)
1. Switch to **`Lê Hoàng Nam (CHT)`** and open **`SC-22` (`TK-20261130-022`)**.
2. Tap **Từ chối** → select **Từ chối toàn bộ công ca** → tap **Xem tác động**.
3. Verify `RejectFullImpactPreviewModal` displays target record **`ATT-REC-2201`**, preserved Raw Actual (`08:05` / `14:40`), affected adjustment **`TK-20261130-022-ADJ`**, and independent travel **`TRV-SEG-22A`**.
4. Confirm CTA remains disabled until a non-empty mandatory reason is entered; submit and verify status becomes **Đã từ chối**, Công ca = **0 giờ (Không tính công ca)**, and `Raw Actual` remains `08:05 / 14:40`.
5. Open **`SC-16`**, **`SC-17`**, or **`SC-23`** (Travel-only) and open **`SC22-VAR-UNAUTH`** (ordinary Early Out via SC-22 variant launcher): verify **Từ chối toàn bộ công ca** is blocked/unavailable with clear Vietnamese business guidance and zero internal enum tokens.

### UAT-02 — Controlled Correction Target Filtering, Input Collection & Mandatory Preview Routing (`FINAL-F02`, `F02B`, `F02C`)
1. Open **`SC-27` (`TK-20261128-027`)** as **`Lê Hoàng Nam (CHT)`** → tap **Hoàn tác / Điều chỉnh có kiểm soát**.
2. Select **Điều chỉnh thành: Đã duyệt**, enter a reason (`>= 5` chars), tap **Lưu điều chỉnh** → verify canonical `SC-27` happy path succeeds and logs `CONTROLLED_CORRECTION` with Before/After snapshots.
3. Reset demo data (or open another eligible terminal ticket) on **`SC-27`**, open **Hoàn tác / Điều chỉnh có kiểm soát**, and select **Điều chỉnh thành: Từ chối toàn bộ công ca**:
   - Verify the primary button changes to **"Tiếp tục xem trước tác động"** (does NOT commit directly).
   - Tap **"Tiếp tục xem trước tác động"** → verify `RejectFullImpactPreviewModal` opens with the **"Đối chiếu Điều chỉnh có kiểm soát (Trước → Sau)"** banner and pre-filled reason (`>= 5` chars required) → tap **"Xác nhận điều chỉnh"** to commit `0 giờ (Không tính công ca)`.
4. Open **`SC-30` (`TK-20261130-030`)** as **`Nguyễn Minh Tuấn (OM)`**: verify `APPROVE` is blocked due to `UPLOAD_FAILED` evidence while `REJECT_DEVIATION_ONLY` and `REJECT_FULL_TICKET` remain operable.
5. Open **`SC-13`** and **`SC-28`**: verify Controlled Correction is strictly disabled/read-only.

### UAT-03 — Travel Preview-to-Commit Binding & Component Matrix (`FINAL-F04`)
1. Open **`SC-17` (`TK-20261130-017`)** as **`Lê Hoàng Nam (CHT)`**.
2. Select component decisions for **Di chuyển thông thường (`30p` / `0p`)** and **Ngoại lệ sự cố (`20p` / `0p`)**, then tap **Xem trước & Xác nhận quyết định**.
3. Verify `ApproveConfirmSheet` previews exact minutes and destination Cost Center (**HMK Cầu Giấy**) before committing (`50p`, `30p`, `20p` → `Đã duyệt`; `0p + 0p` → `Đã từ chối` without contradictory `APPROVED` audit).
4. Also test **Từ chối nhanh toàn bộ đề nghị di chuyển (`0 phút`)** via the Reject sheet (`REJECT_DEVIATION_ONLY`) without needing component selections.

### UAT-04 — `SC-26` Stale Conflict RBAC Isolation (`FINAL-F08`) & `SC-21` Historical Snapshot Readback (`FINAL-F06B`)
1. Switch to **`Phạm Thu Trang (Read-Only)`** and view **`SC-26` (`TK-20261130-026`)**: verify action buttons are disabled in read-only mode and `SC-26` remains `PENDING` at `version 1`.
2. Switch back to **`Lê Hoàng Nam (CHT)`** on **`SC-26`** and attempt to approve: verify the `409` Stale Conflict banner appears and refreshes the ticket to **Đã duyệt** by **Supervisor Trần Quốc Bảo (`version 2`)**.
3. Open **`SC-21` (`TK-20261126-021`)**: verify `CANCELLED` terminal read-only state, Creation Snapshot (`Actual In = Chưa ghi nhận` at `08:35`) distinct from Current Attendance Record (`08:40` – `15:00`), and navigation link to Related Late-in Ticket **`TK-20261126-021-LI`**.

---

## 4.Prototype Boundaries & Final Governance Sign-Off Table

- **In-Memory Prototype Persistence (`FINAL-F06`)**: Mutations persist across screen transitions within the active session (`SAME_INSTANCE_READBACK = VERIFIED`). Performing a full browser hard reload (`F5`) or tapping Reset Demo re-initializes canonical seeded fixtures (`DURABLE_PERSISTENCE = NOT_IMPLEMENTED_BY_PROTOTYPE_DESIGN`).
- **Backend Runtime Contracts (`FINAL-F06B`)**: Live punch ingestion auto-cancellation (`SC-21`), cross-record payroll recalculation (`SC-22`, `SC-29`), HR transfer lock API (`SC-28`), and Object Storage streaming (`SC-30`) are tracked in `RUNTIME_CONTRACT_PENDING_REGISTER`.

| Governance Gate | Authority | Current Status | Sign-Off Date / Notes |
| --- | --- | --- | --- |
| Automated Executable QA (`503/503` in `UTC` & `Asia/Ho_Chi_Minh`) | Engineering / QA | `VERIFIED` (`0 FAILED`) | `2026-12-08` |
| Source Package SHA-256 Parity (`R1.1.1.12` Single ZIP) | Release Integrity | `VERIFIED` (`100% Parity`) | `release/HMK_HRM_MANAGER_TICKET_APPROVAL_R1.1.1.12_FINAL_SOURCE.zip` |
| Independent Human BA Functional Acceptance | **Independent Human BA** | **`NOT_SELF_GRANTED`** | Pending Human BA review of `R1.1.1.12` |
| Enterprise Policy Pending Items (`BA-PEND-R112-01`, `BA-PEND-R112-02`) | **Human BA / IAM Governance** | **`BUSINESS_AUTHORITY_PENDING`** | Documented in `FINAL_IMPLEMENTATION_AND_FINDINGS_CLOSURE.md` |
| Production Deployment Readiness | **Architecture / Backend / QA** | **`NOT_GRANTED`** | Prototype adapter only; backend contracts `CONTRACT_PENDING` |
