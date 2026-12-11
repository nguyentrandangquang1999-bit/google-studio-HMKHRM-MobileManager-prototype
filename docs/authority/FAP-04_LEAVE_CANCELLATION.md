# FAP-04 — Leave Cancellation Approval Authority Pack (FR-LV-11, BR-R2-25..29, BR-R2-45, AC-R2-14)

- **Document Origin**: `HMK_FRS_Consolidated_All_CR_Update_v1.4.4.2_BA_Review_Candidate_R1.docx` (Plain-Text Authority Bridge; Reconciled in `R1.2.3.1`)
- **Pack ID**: `FAP-04`
- **Authority Provenance**: `FRS_DERIVED_AUTHORITY` (`OPEN-BA-06` past-leave HR/Admin role/policy config tracked honestly as `BUSINESS_AUTHORITY_PENDING` / `SOURCE_CLAUSE_PENDING` without inventing any Grace Window)
- **Canonical Scenarios Covered**: `LVC-01` through `LVC-14` (`12` baseline + `2` new FRS scenarios `LVC-13`, `LVC-14`) + Cross-Domain `XDOM-04`, `XDOM-08`

## 1. Normative Leave Cancellation, Daily Bucket Recompute & Past-Leave Governance
- **FR-LV-11.1 / Direct Cancel of `PENDING` Leave vs Manager Approval for `APPROVED` Leave (`BR-R2-25..26`)**:
  - **`PENDING` Target Leave (`LVC-14`)**: Employee cancels directly on the pending leave (`PENDING → CANCELLED`), releasing `ACTIVE → RELEASED` reservation immediately with **zero `LEAVE_CANCEL_REVERSE` ledger entry** and **no `LeaveCancelRequest`**. Attempting to create a `LeaveCancelRequest` for a non-approved leave fails closed with **`422 TARGET_LEAVE_NOT_APPROVED`**; duplicate pending `LeaveCancelRequest` fails closed with **`409 DUPLICATE_PENDING_LEAVE_CANCEL`**.
  - **`APPROVED` Target Leave (`LVC-01..05`, `LVC-10`, `LVC-12`, `LVC-13`)**: Requires a `LeaveCancelRequest` (`PENDING`) for authorized approval; zero premature refund occurs while `LVC` is still `PENDING` (`LVC-01`).
- **FR-LV-11.2 / Annual Daily Bucket Recomputation & Sibling Pending Reservation Promotion (`BR-R2-27..28`, `AC-R2-14`)**:
  - Upon approving cancellation of an `APPROVED` annual leave on work date $D$, the engine recomputes `AnnualDailyBucket(employeeId, D)` across all remaining `APPROVED` contributors (`remainingApprovedRaw`) and remaining `PENDING` requests (`remainingPendingRaw`):
    $$\text{newApprovedCapped} = \min(1.0,\ \text{remainingApprovedRaw}), \quad \text{actualReversal} = \max(0,\ \text{prevApprovedCapped} - \text{newApprovedCapped})$$
    $$\text{newPendingReserved} = \max\bigl(0,\ \min(1.0,\ \text{newApprovedCapped} + \text{remainingPendingRaw}) - \text{newApprovedCapped}\bigr)$$
  - In `LVC-13` (`AC-R2-14`), pre-commit bucket (`approvedDebit = 1000`, `pendingReserved = 0`) transitions atomically to post-commit bucket (`approvedDebit = 0`, `pendingReserved = 1000`), recording `+1.0` day `LEAVE_CANCEL_REVERSE` while promoting sibling `LV-REQ-013B` reservation from `0` to `1000` thousandths.
- **FR-LV-11.3 / Four-Part Past-Leave & Payroll Lock Separation (`OPEN-BA-06` — Zero Invented Grace Window)**:
  1. **Locked Payroll Period (`LVC-08`)**: Fails closed with **`422 PAYROLL_PERIOD_LOCKED`** for all actors (`FRS_DERIVED_AUTHORITY`).
  2. **Operational Manager Restriction on Past Leave Dates (`LVC-09`)**: Store/Cluster/Regional operational managers (`canProcessPastLeaveCancellationAsHr = false`) fail closed with **`403 PAST_LEAVE_CANCEL_REQUIRES_HR_ADMIN`** (`FRS_DERIVED_AUTHORITY`).
  3. **HR / Admin Processing in Open Payroll Period (`LVC-10`)**: Authorized HR/Admin persona (`mgr-hr-admin`) processes past-date leave cancellation while payroll period is `OPEN` (`BUSINESS_AUTHORITY_PENDING`).
  4. **Unresolved HR Policy Parameters**: Physical backend HR/Admin permission code and any retrospective cutoff configuration are NOT provided in injected clauses and remain **`SOURCE_CLAUSE_PENDING`** (system **NEVER** invents a grace-window day count).
- **FR-LV-11.4 / Strict `No-Auto-Restore` Roster Invariant (`BR-R2-29`, `BR-R2-45`)**:
  - Mandatory exact Vietnamese copy on Detail and Confirmation views: `"Duyệt hủy nghỉ phép không tự động xếp lại ca làm việc."`
  - Original removed assignment stays `REMOVED_BY_LEAVE`, invalidated shift swaps stay `INVALIDATED_BY_LEAVE`, and any replacement employee (`ASG-LVC-12-REPL`) remains `ACTIVE` untouched (`LVC-02`, `LVC-05`, `LVC-12`, `XDOM-04`).

## 2. Complete Canonical Scenario Mapping (`LVC-01..LVC-14`)
- **`LVC-01` (`LVC-REQ-001`)**: Pending `LeaveCancelRequest` on `LV-2026-C01` (`APPROVED`) — zero premature refund while `PENDING`; approves `+1.0` day (`200 OK · APPROVED`).
- **`LVC-02` (`LVC-REQ-002`)**: Manager approves `1.0 → 0.0` annual leave cancellation → `LV-2026-C02: CANCELLED`, `+1.0` day `LEAVE_CANCEL_REVERSE` ledger entry, `ASG-LVC-02` stays `REMOVED_BY_LEAVE`.
- **`LVC-03` (`LVC-REQ-003`)**: Daily bucket recomputation when another `1.0` day approved shift remains on the same work date (`22/11`) → approves cancellation with `ActualReversal = 0.0` day (prevents over-refund).
- **`LVC-04` (`LVC-REQ-004`)**: Manager rejects `LeaveCancelRequest` with mandatory reason → `LVC-2026-004: REJECTED`, `LV-2026-C04` remains `APPROVED`, `0.0` refund.
- **`LVC-05` (`LVC-REQ-005`)**: Manager approves cancellation of `UNPAID` leave (`LV-2026-C05`) → `0.0` annual leave refund, decrements unpaid stats, `ASG-LVC-05` stays `REMOVED_BY_LEAVE`.
- **`LVC-06` (`LVC-REQ-006`)**: Historical `APPROVED` leave cancellation read-only; repeat decision blocked **`409 LEAVE_CANCEL_NOT_PENDING`**.
- **`LVC-07` (`LVC-REQ-007`)**: Historical `REJECTED` leave cancellation read-only; repeat decision blocked **`409 LEAVE_CANCEL_NOT_PENDING`**.
- **`LVC-08` (`LVC-REQ-008`)**: Locked payroll period (`PP-2026-10`) blocks Approve and Reject with **`422 PAYROLL_PERIOD_LOCKED`**.
- **`LVC-09` (`LVC-REQ-009`)**: Operational Store Manager (`MGR-CHT-01`) blocked from cancelling past leave date (`03/11/2026`) with **`403 PAST_LEAVE_CANCEL_REQUIRES_HR_ADMIN`**.
- **`LVC-10` (`LVC-REQ-010`)**: HR/Admin (`mgr-hr-admin`) approves past leave date (`04/11/2026`) in `OPEN` period (`+1.0` day refund, No-Auto-Restore; tracked under `OPEN-BA-06`).
- **`LVC-11` (`LVC-REQ-011`)**: Concurrent/stale version conflict fails closed with **`409 STALE_VERSION_CONFLICT`** (zero duplicate refund).
- **`LVC-12` (`LVC-REQ-012`)**: Replacement employee (`Đinh Tuấn Kiệt`, `ASG-LVC-12-REPL` `ACTIVE`) is preserved untouched when original employee's leave cancellation is approved (`+1.0` day refund, `ASG-LVC-12-OLD` stays `REMOVED_BY_LEAVE`).
- **`LVC-13` (`LVC-REQ-013`)**: Cancelling Shift 1 (`1.0` `APPROVED`) while Shift 2 (`1.0` `PENDING`) exists on `06/12` transitions `AnnualDailyBucket` from `1000 / 0` to `0 / 1000` (`AC-R2-14`).
- **`LVC-14` (`LV-REQ-LVC14-PEND`)**: Blocks `LeaveCancelRequest` on `PENDING` leave (`422 TARGET_LEAVE_NOT_APPROVED`), blocks duplicate `LVC` (`409 DUPLICATE_PENDING_LEAVE_CANCEL`), and verifies direct employee cancel releases reservation (`RELEASED`) with `0` reversal ledger entries.
