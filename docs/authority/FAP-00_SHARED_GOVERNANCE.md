# FAP-00 — Shared Governance, Effective Scope & Transaction Isolation Authority Pack

- **Document Origin**: `HMK_FRS_Consolidated_All_CR_Update_v1.4.4.2_BA_Review_Candidate_R1.docx` (Injected via Plain-Text Authority Bridge; Reconciled in `R1.2.3.1`)
- **Pack ID**: `FAP-00`
- **Authority Provenance**: `FRS_DERIVED_AUTHORITY` + `HUMAN_BA_DECISION` + `DEMO_ADAPTER_CONTRACT` (where physical backend error/enum codes are pending)
- **Binary Status**: `FRS_ORIGINAL_BINARY_ACCESS = UNAVAILABLE` (`FRS_INPUT_METHOD = PLAIN_TEXT_INJECTION`)
- **Canonical Scenarios Directly Anchored**: `XDOM-01..04`, `XDOM-08`, plus cross-domain concurrency/scope invariants across `SW-13..14`, `SW-17`, `SRC-11..13`, `SRC-18`, `LV-18..21`, `LVC-08..11`, and `SC-23..26`.

## 1. Organizational Hierarchy & Effective Data Scope (`HH-728 v1.1`)
- **6-Tier Organization Model**: `Công ty -> Miền -> Vùng -> Khu vực -> Chi nhánh -> Phòng ban / Bộ phận`.
- **Effective Scope Evaluation**:
  - Manager visibility and decision authority are evaluated against the effective assigned scope (`allowedBranchIds` + optional department/function restrictions).
  - Out-of-scope or unauthorized domain requests MUST fail closed with `HTTP 403` (`OUT_OF_DATA_SCOPE` or domain-specific `FORBIDDEN_*_APPROVE`) on list, detail, preview, and commit endpoints with zero partial state mutation (`XDOM-08`, `SW-14`, `SRC-11`, `LV-20`, `LVC-09`, `SC-23`, `SC-24`).
- **Self-Approval Prohibition**:
  - Store/cluster managers MUST NOT approve or reject their own requests (`422 SELF_APPROVAL_FORBIDDEN` — `SW-14`, `SRC-11`, `LV-19`); escalation to higher-tier in-scope supervisor is required.
- **Role Separation**:
  - Employee-only personas (`emp-only`) are blocked at `/manager/*` shell level.
  - Module-scoped managers (e.g., `mgr-ticket-only`, who holds `canApproveTickets` only) are denied `403` across Shift Swap (`SW`), Shift Registration Cancellation (`SRC`), Leave Request (`LV`), and Leave Cancellation (`LVC`) (`XDOM-08`).

## 2. Payroll Period Lock Immutability (`FRS §5.12`)
- Requests belonging to a `LOCKED` payroll period (`PP-2026-10`) are strictly immutable: both Approve and Reject fail closed (`422 PAYROLL_PERIOD_LOCKED` on multi-domain adapters: `SW-17`, `LV-18`, `LVC-08`; `423 PAYROLL_PERIOD_LOCKED` on Attendance adapter: `SC-25`) with zero state, roster, quota, or ledger mutation.

## 3. Preview → Commit Decision Contract & Optimistic Concurrency
- All manager approval mutations across Shift Swap (`SW`), Shift Registration Cancellation (`SRC`), Leave Request (`LV`), and Leave Cancellation (`LVC`) require:
  1. Validated `previewToken` bound to `requestId`, `decision`, `expectedVersion`, and domain entity/bucket signatures (`expectedBucketSignature`, `expectedRegistrationId`, `expectedTargetLeaveVersion`).
  2. Fail-closed `409 STALE_VERSION_CONFLICT` (or `409 STALE_TICKET_CONFLICT` in Attendance `SC-26`) when `expectedVersion` or underlying roster/daily-bucket signature changes between Preview and Commit (`SW-13`, `SRC-12`, `SRC-13`, `LV-21`, `LVC-11`, `XDOM-09`).
- **Entity-Scoped Simulation Isolation (`QC-09`)**:
  - Simulated concurrency/commit conflicts target a single explicit `entityId` (`qcArmCommitFailureForEntity`) and never leak across unrelated requests or domains.

## 4. Transaction Atomicity vs Post-Commit Notification Isolation (`AC-SRC-14`, `AC-SRC-17`, `OPEN-TECH-02`)
- **Business Semantics (`FRS_DERIVED_AUTHORITY`)**:
  - Mid-transaction persistence failures MUST roll back all participating entities atomically (request status, shift registration/assignment, quota bucket, leave balance/ledger).
  - Post-commit notification failures occurring after transaction commit MUST NOT roll back the committed approval decision; failure is logged asynchronously for retry observability.
- **Physical Backend Error/Status Codes (`DEMO_ADAPTER_CONTRACT` / `OPEN-TECH-02: SOURCE_CLAUSE_PENDING`)**:
  - In the local demo adapter (`SRC-18`), mid-transaction rollback returns `409 ATOMIC_PERSISTENCE_ROLLBACK` and post-commit notification isolation records `postCommitNotificationStatus = "FAILED_LOGGED"`. Exact physical backend HTTP status and enum wire codes remain tracked under `OPEN-TECH-02` (`SOURCE_CLAUSE_PENDING`).
