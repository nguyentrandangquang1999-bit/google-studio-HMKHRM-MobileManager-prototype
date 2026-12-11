# FAP-02 — Shift Registration Cancellation (SRC) Authority Pack (DOC-RULE-35, BR-SRC-01..07, AC-SRC-05..17, VAL-SRC-WD-01..05)

- **Document Origin**: `HMK_FRS_Consolidated_All_CR_Update_v1.4.4.2_BA_Review_Candidate_R1.docx` (Plain-Text Authority Bridge; Reconciled in `R1.2.3.1`)
- **Pack ID**: `FAP-02`
- **Authority Provenance**: `FRS_DERIVED_AUTHORITY` for business state/quota semantics; `DEMO_ADAPTER_CONTRACT` (`OPEN-TECH-02: SOURCE_CLAUSE_PENDING`) for simulated physical mid-transaction rollback & notification status codes
- **Canonical Scenarios Covered**: `SRC-01` through `SRC-18` (`15` baseline + `3` new FRS scenarios `SRC-16`, `SRC-17`, `SRC-18`) + Cross-Domain `XDOM-05`, `XDOM-06`, `XDOM-08`, `XDOM-09`

## 1. Canonical SRC State Transition Contract (`FIX-02` — Mandatory Invariant)
1. **Manager Approves SRC (`SRC-01`, `SRC-02`, `SRC-09`, `SRC-10`, `SRC-14`, `SRC-18`)**:
   - Cancellation Request (`ShiftRegistrationCancellationRequest.status`): `PENDING → APPROVED`.
   - Underlying Shift Registration (`ShiftRegistration.status`): **`PENDING → REJECTED`** (withdrawn from pending roster queue).
     - *Terminology Clarification*: `ShiftRegistration.status` NEVER transitions to a fabricated `CANCELLED_BY_SRC` state. The identifier `409 REGISTRATION_ALREADY_CANCELLED_BY_SRC` is strictly the **guard error code** returned if the roster engine attempts late conversion of a registration whose status already became `REJECTED` via an approved SRC (`SRC-18`, `AC-SRC-11`).
   - Target Shift Instance (`ShiftInstance.publishState`): **`PENDING_APPROVAL → PENDING_APPROVAL`** (cancels only the employee's registration, NEVER cancels the shift instance).
   - Skill Quota Accounting:
     - **Official Employee (`employmentStage = "OFFICIAL"` and `consumedOfficialQuotaSlot = true`)**: `+1 availableSlots` and `-1 officialHeldCount` on `requestedSkillTagId` (`SRC-01`, `SRC-02`, `SRC-10`, `SRC-14`, `XDOM-06`), with zero impact on other skill buckets (`SRC-10`).
     - **Probation Employee (`employmentStage = "PROBATION"` / `consumedOfficialQuotaSlot = false`)**: **`+0` change to official `availableSlots`** (`-1 probationPendingCount` only — `SRC-09`, `XDOM-06`).
2. **Manager Rejects SRC (`SRC-03`)**:
   - Mandatory rejection reason (`>= 3` characters; `422 REJECT_REASON_REQUIRED` if missing).
   - Cancellation Request: `PENDING → REJECTED`; `ShiftRegistration.status` stays `PENDING`; quota slot unchanged (`0/2`).
3. **Employee Withdraws Pending SRC (`SRC-06`, `SRC-12`, `SRC-15`, `SRC-17`, `VAL-SRC-WD-01..05`)**:
   - Cancellation Request: `PENDING → WITHDRAWN` (distinct from `REJECTED`), recording `withdrawnByEmployeeId` and `withdrawnAtDisplay`.
   - `ShiftRegistration.status` stays `PENDING`; quota slot unchanged.
4. **System Auto-Closes Pending SRC (`SRC-07`, `SRC-08`, `SRC-13`, `SRC-16`, `XDOM-05`, `XDOM-09`)**:
   - Cancellation Request: `PENDING → AUTO_REJECTED` (distinct from manager `REJECTED` and employee `WITHDRAWN`), recording explicit `autoClosedReasonCode`:
     - Shift published (`PENDING_APPROVAL → PUBLISHED`): `SRC-07`, `SRC-13`, `XDOM-05` (`AC-SRC-13`).
     - Registration approved into `ShiftAssignment` (`ACTIVE`): `SRC-08`, `XDOM-09` (`AC-SRC-10`) — preserves active assignment untouched.
     - Registration directly rejected on roster screen: `SRC-16` (`AC-SRC-12`) — releases `+1` slot **once** from roster rejection with **zero double quota refund**.

## 2. Canonical Scenario-to-Rule Mapping (`SRC-01..SRC-18`)
- **`SRC-01` (`SRC-REQ-001`)**: Pending SRC on `PENDING_APPROVAL` shift (`SH-SRC-01`), Cashier `0/2` available; ready for preview & approval (`200 OK · APPROVED`).
- **`SRC-02` (`SRC-REQ-002`)**: Official employee SRC approval → `SRC: APPROVED`, `REG-SRC-02: REJECTED`, Cashier `availableSlots: 0/2 → 1/2`, shift stays `PENDING_APPROVAL`.
- **`SRC-03` (`SRC-REQ-003`)**: Manager rejects SRC with reason → `SRC: REJECTED`, `REG-SRC-03` stays `PENDING`, Cashier stays `0/2`.
- **`SRC-04` (`SRC-REQ-004`)**: Historical `APPROVED` read-only; repeat decision blocked `409 SRC_ALREADY_TERMINAL`.
- **`SRC-05` (`SRC-REQ-005`)**: Historical `REJECTED` read-only; repeat decision blocked `409 SRC_ALREADY_TERMINAL`.
- **`SRC-06` (`SRC-REQ-006`)**: Historical `WITHDRAWN` (`NV đã thu hồi`) read-only; repeat decision blocked `409 SRC_ALREADY_TERMINAL`.
- **`SRC-07` (`SRC-REQ-007`)**: Historical `AUTO_REJECTED` (`Tự động đóng`) after shift published (`PUBLISHED`); preserves `ASG-SRC-07` `ACTIVE`; blocked `409 SRC_ALREADY_TERMINAL`.
- **`SRC-08` (`SRC-REQ-008`)**: Historical `AUTO_REJECTED` after registration converted to `ASG-SRC-08` (`ACTIVE`); blocked `409 SRC_ALREADY_TERMINAL`.
- **`SRC-09` (`SRC-REQ-009`)**: Probation employee SRC approval → `REG-SRC-09: REJECTED`, `probationPendingCount: 1 → 0`, official `availableSlots` unchanged (`1/2 → 1/2`).
- **`SRC-10` (`SRC-REQ-010`)**: Multi-skill shift quota isolation → Barista `0/3 → 1/3`, Cashier (`0/2`) and Sales Consultant (`2/3`) untouched.
- **`SRC-11` (`SRC-REQ-011`)**: Self-approval (`422 SELF_APPROVAL_FORBIDDEN`), ticket-only RBAC (`403 FORBIDDEN_SRC_APPROVE`), and out-of-scope (`403 OUT_OF_DATA_SCOPE`) guards; Cluster Supervisor approves validly.
- **`SRC-12` (`SRC-REQ-012`)**: Concurrency race — employee withdraws (`v1 → v2 WITHDRAWN`) after manager preview; late manager commit fails closed with `409 STALE_VERSION_CONFLICT`.
- **`SRC-13` (`SRC-REQ-013`)**: Concurrency race — shift publishes (`v1 → v2 AUTO_REJECTED`) after manager preview; late manager commit fails closed with `409 STALE_VERSION_CONFLICT`.
- **`SRC-14` (`SRC-REQ-014`)**: Recurring shift (`RECURRING_SHIFT`) single-occurrence SRC approval releases `+1` slot for the target date while preserving `recurringSeriesId` (`REC-SERIES-2026-Q4-09`).
- **`SRC-15` (`SRC-REQ-015`)**: Blocks duplicate pending SRC on same registration (`409 DUPLICATE_PENDING_SRC`, `VAL-SRC-07`); resubmitting after `WITHDRAWN` mints a fresh Request ID (`AC-SRC-WD-04`).
- **`SRC-16` (`SRC-REQ-016`)**: Roster direct rejection of `REG-SRC-16` releases `+1` slot once (`1/2 → 2/2`) and auto-closes `SRC-2026-016` to `AUTO_REJECTED` (`AC-SRC-12`, zero double refund).
- **`SRC-17` (`SRC-REQ-017`)**: Withdrawal validation suite (`VAL-SRC-WD-01..05`): non-owner blocked `403 CANCEL_WITHDRAW_NOT_OWNER`, already-processed blocked `409 CANCEL_WITHDRAW_ALREADY_PROCESSED`, owner withdrawal succeeds (`WITHDRAWN`), second withdrawal blocked `409 CANCEL_WITHDRAW_ONLY_PENDING`.
- **`SRC-18` (`SRC-REQ-018`)**:
  - Mid-transaction failure rolls back atomically (`409 ATOMIC_PERSISTENCE_ROLLBACK`, `DEMO_ADAPTER_CONTRACT` — `AC-SRC-14`).
  - Post-commit notification failure preserves `SRC: APPROVED`, `REG-SRC-18: REJECTED`, `+1` slot, and logs `postCommitNotificationStatus = "FAILED_LOGGED"` (`DEMO_ADAPTER_CONTRACT` — `AC-SRC-17`; physical codes tracked under `OPEN-TECH-02`).
  - Late roster conversion attempt on `REG-SRC-18` fails closed with `409 REGISTRATION_ALREADY_CANCELLED_BY_SRC` (`AC-SRC-11`).
