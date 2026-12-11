# FAP-03 — Leave Request Approval Authority Pack (HH-783 R2.0, FR-LV-01..10, BR-R2-01..54, AC-R2-01..14)

- **Document Origin**: `HMK_FRS_Consolidated_All_CR_Update_v1.4.4.2_BA_Review_Candidate_R1.docx` (Plain-Text Authority Bridge; Reconciled in `R1.2.3.1`)
- **Pack ID**: `FAP-03`
- **Authority Provenance**: `FRS_DERIVED_AUTHORITY` (`OPEN-TECH-01`, `OPEN-BA-04`/`C11`, `OPEN-BA-05`, `OPEN-BA-08` tracked explicitly as pending clauses/contracts)
- **Canonical Scenarios Covered**: `LV-01` through `LV-28` (`24` baseline + `4` new FRS scenarios `LV-25`, `LV-26`, `LV-27`, `LV-28` with subordinate variants `LV-28-A..LV-28-F`) + Cross-Domain `XDOM-01..04`, `XDOM-07`, `XDOM-08`

## 1. Normative R2.0 Shift-Based Conversion & Pre-Rounding Guard (`FIX-03`)
- **Single-Shift Binding & Overnight Anchor (`BR-R2-01..04`)**:
  - Every R2.0 leave request binds to exactly one `ShiftInstance` and anchors to the shift's start `BusinessWorkDate` (an overnight shift `22:00 → 06:00+1` anchors strictly to the start work date with `0.0` debit on the next calendar date — `LV-13`).
- **Mandatory Configuration & Zero `480` Fallback (`BR-R2-06`)**:
  - `standardLeaveMinutes` MUST come from `LeavePolicyVersion × globalShiftId`. Missing/null/non-positive configuration fails closed with **`422 MISSING_SHIFT_CONVERSION_CONFIG`** (`LV-08`, `LV-28-E`), never falling back silently to `480`.
- **Mandatory Pre-Rounding & Post-Rounding Range Guards (`BR-R2-02`, `BR-R2-09..12`, `AC-R2-03`)**:
  - Let $\text{RawRatio} = \frac{\text{FullShiftLeaveMinutes}}{\text{StandardLeaveMinutes}}$.
  - **Pre-Rounding Guard**: System MUST check $0 \le \text{RawRatio} \le 1$ (`0 <= leaveMinutes <= standardLeaveMinutes`) **BEFORE** converting to thousandths or applying `PolicyRounding` (`EXACT_RATIO`, `HALF_DAY_NEAREST`, `QUARTER_DAY_NEAREST`, `MINIMUM_BLOCK_CEIL`). Any $\text{RawRatio} < 0$ or $\text{RawRatio} > 1$ fails closed with **`422 CONVERTED_DAYS_OUT_OF_RANGE`** (even if a rounding mode like `HALF_DAY_NEAREST` would have rounded `550/480 = 1.1458` down to `1.0`!).
  - **Post-Rounding Guard**: After `applyPolicyRoundingThousandths`, if `roundedConvertedThousandths < 0 || roundedConvertedThousandths > 1000` (e.g., `470/480` with `MINIMUM_BLOCK_CEIL` step `600` producing `1200`), system fails closed with **`422 CONVERTED_DAYS_OUT_OF_RANGE`**.
  - **Subordinate Test Variants inside `LV-28` (`LV-28-A..LV-28-F`)**:
    - `LV-28-A`: `600 / 480` (`1.25`) + `EXACT_RATIO` → `BLOCK` (`CONVERTED_DAYS_OUT_OF_RANGE`)
    - `LV-28-B`: `550 / 480` (`1.1458`) + `HALF_DAY_NEAREST` → `BLOCK` pre-rounding (`CONVERTED_DAYS_OUT_OF_RANGE`)
    - `LV-28-C`: `480 / 480` (`1.0000`) + `EXACT_RATIO` → `ALLOW` (`1000` thousandths = `1.0` day)
    - `LV-28-D`: `470 / 480` (`0.9792`) + `MINIMUM_BLOCK_CEIL` (`600`) → `BLOCK` post-rounding (`1200 > 1000`, `CONVERTED_DAYS_OUT_OF_RANGE`)
    - `LV-28-E`: `standardLeaveMinutes = null` → `BLOCK` (`MISSING_SHIFT_CONVERSION_CONFIG`)
    - `LV-28-F`: `480.2 / 480` (`1.000416...`) + `EXACT_RATIO` → `BLOCK` exact unrounded pre-rounding guard (`CONVERTED_DAYS_OUT_OF_RANGE`)
    - Every blocked variant guarantees **7 untouched invariants**: Request Status, Reservation, `AnnualDailyBucket`, `LeaveBalance`, `LeaveLedger`, `ShiftAssignment`, and `CalculationSnapshot`.
  - *Open Technical Clause (`OPEN-TECH-01`)*: Exact upstream shift-catalog source field for `FullShiftLeaveMinutes` when mid-shift unpaid break deduction applies is marked `SOURCE_CLAUSE_PENDING`.

## 2. Annual Daily Bucket Cap (`<= 1.0` Day) & Independent `UNPAID` Leave Accounting
- **Daily Cap (`BR-R2-11..17`, `AC-R2-04`, `AC-R2-09`)**:
  - Total annual leave debited across all approved annual-leave shifts plus Missing-Both attendance annual-leave deductions (`LV-24`, `XDOM-07`) on a single `BusinessWorkDate` never exceeds `1.0` day (`1000` thousandths):
    $$\Delta_{\text{additional}} = \max\bigl(0,\ \min(1.0,\ B_{\text{before}} + \text{ShiftConvertedDays}) - B_{\text{before}}\bigr)$$
  - Balance sufficiency (`allowNegativeBalance = false`) is checked strictly against $\Delta_{\text{additional}}$ (`LV-07` blocks `1.0` net debit when available is `0.5` with **`422 ANNUAL_LEAVE_BALANCE`**; `LV-25` approves a 2nd shift on an already-saturated `1.0` day when available is `0.0` because $\Delta_{\text{additional}} = 0.0$).
- **Strict Separation Between `ANNUAL_LEAVE` and `UNPAID` (`BR-R2-30..35`)**:
  - System **NEVER** auto-converts or auto-falls-back an insufficient `ANNUAL_LEAVE` request into `UNPAID` leave (`LV-07` blocks with `422 ANNUAL_LEAVE_BALANCE`).
  - `UNPAID` is an independent leave type explicitly submitted by the employee (`LV-05`, `LV-06`, `LV-12`, `LV-17`): approving `UNPAID` records `0.0` annual leave debit/reservation, removes the shift assignment (`REMOVED_BY_LEAVE`), and tracks unpaid minutes/shifts without fabricating payroll salary-deduction day conversion (`OPEN-BA-08: SOURCE_CLAUSE_PENDING`).

## 3. Complete Canonical Scenario Mapping (`LV-01..LV-28`)
- **`LV-01` (`LV-REQ-001`)**: Standard 8h shift (`480/480 = 1.0` day) pending with `ACTIVE` reservation + non-blocking Effective Min staffing advisory (`200 OK · APPROVED`).
- **`LV-02` (`LV-REQ-002`)**: Manager approves `1.0` day annual leave → reservation `CONVERTED`, ledger `-1.0` day, `ASG-LV-02 → REMOVED_BY_LEAVE` (`OPEN-BA-02`/`C05` notes downstream `OFF` UI schedule display is `SOURCE_CLAUSE_PENDING`).
- **`LV-03` (`LV-REQ-003`)**: Manager rejects annual leave with reason → reservation `RELEASED`, `0.0` debit, `ASG-LV-03` stays `ACTIVE`.
- **`LV-04` (`LV-REQ-004`)**: Short 4h shift (`240/480 = 0.5` day = `500` thousandths) approved (`-0.5` day).
- **`LV-05` (`LV-REQ-005`)**: Manager approves `UNPAID` leave (`480` min) → `0.0` annual leave debit, unpaid stats incremented, `ASG-LV-05 → REMOVED_BY_LEAVE`.
- **`LV-06` (`LV-REQ-006`)**: Manager rejects `UNPAID` leave with reason → `ASG-LV-06` stays `ACTIVE`, stats unchanged.
- **`LV-07` (`LV-REQ-007`)**: Insufficient annual leave balance (`0.5` available vs `1.0` required, `allowNegativeBalance = false`) → blocked **`422 ANNUAL_LEAVE_BALANCE`** (zero auto-fallback to `UNPAID`).
- **`LV-08` (`LV-REQ-008`)**: Unconfigured shift (`standardLeaveMinutes = null`) → blocked **`422 MISSING_SHIFT_CONVERSION_CONFIG`** (zero `480` fallback).
- **`LV-09` (`LV-REQ-009`)**: Long 13h shift (`780/780 = 1.0` day) approved (`-1.0` day).
- **`LV-10` (`LV-REQ-010`)**: Two `0.5` day shifts on same work date (`0.5` approved + `0.5` pending → `1.0` day total, `+0.5` additional debit).
- **`LV-11` (`LV-REQ-011`)**: Two `1.0` day shifts on same work date → 2nd shift has `AdditionalAnnualDebit = 0.0`, approves, sets `ASG-LV-11B → REMOVED_BY_LEAVE`, and invalidates `SW-2026-LV11` (`INVALIDATED_BY_LEAVE`).
- **`LV-12` (`LV-REQ-012`)**: Approved `1.0` day `ANNUAL_LEAVE` + `UNPAID` shift on same work date → `UNPAID` approves independently with `0.0` annual debit and removes `ASG-LV-12B`.
- **`LV-13` (`LV-REQ-013`)**: Overnight shift `22:00 → 06:00+1` anchored to start work date `30/11/2026` (`1.0` day on `30/11`, `0.0` on `01/12`).
- **`LV-14` (`LV-REQ-014`)**: Duplicate active leave on same `Employee × ShiftInstance` blocked **`422 NO_DUPLICATE_EMPLOYEE_SHIFT`**.
- **`LV-15` (`LV-REQ-015`)**: Overlapping shift time interval (`08:00–16:00` vs `12:00–20:00`) blocked **`422 NO_OVERLAPPING_SHIFT_LEAVE`**.
- **`LV-16` (`LV-REQ-016`)**: Pre-R2.0 historical multi-shift leave (`2.5` days across 3 shifts, `WA-09`) strictly read-only (`409 LEAVE_NOT_PENDING`), zero retroactive recomputation.
- **`LV-17` (`LV-REQ-017`)**: Historical `APPROVED` `UNPAID` leave (`WA-07`) strictly read-only (`409 LEAVE_NOT_PENDING`).
- **`LV-18` (`LV-REQ-018`)**: Locked payroll period (`PP-2026-10`) blocks Approve and Reject with **`422 PAYROLL_PERIOD_LOCKED`**.
- **`LV-19` (`LV-REQ-019`)**: Self-approval by Store Manager (`MGR-CHT-01`) blocked **`422 SELF_APPROVAL_FORBIDDEN`**; Cluster Supervisor approves validly.
- **`LV-20` (`LV-REQ-020`)**: Out-of-scope (`403 OUT_OF_DATA_SCOPE`) & missing permission (`403 FORBIDDEN_LEAVE_APPROVE`) blocked; in-scope Supervisor approves validly.
- **`LV-21` (`LV-REQ-021`)**: Concurrent version / `AnnualDailyBucket` signature mismatch blocked **`409 STALE_VERSION_CONFLICT`**.
- **`LV-22` (`LV-REQ-022`)**: Shift-scoped swap invalidation — approving leave on morning shift invalidates `SW-2026-LV22A` while preserving afternoon `SW-2026-LV22B` (`WAITING_MANAGER`).
- **`LV-23` (`LV-REQ-023`)**: Linked legacy Missing-Both/emergency record (`WA-06`, `DOC-RULE-42`, `OPEN-BA-01`/`C04`) is read-only (`422 LEGACY_OR_LINKED_READ_ONLY`) and navigates directly to Attendance Ticket `SC-09` (`OPEN-BA-04`/`C11` tracks Missing-Both evidence rule as `SOURCE_CLAUSE_PENDING`).
- **`LV-24` (`LV-REQ-024`)**: Shared `AnnualDailyBucket <= 1.0` day between Missing-Both Attendance (`0.5` day) and `1.0` day Leave Request → `+0.5` day additional debit (`OPEN-BA-05: CONTRACT_PENDING`).
- **`LV-25` (`LV-REQ-025`)**: 2nd shift on same work date when available balance is `0.0` (`AC-R2-09`) approves with `AdditionalAnnualDebit = 0.0` and removes `ASG-LV-25B`.
- **`LV-26` (`LV-REQ-026A`)**: Three `0.5` day shifts on same work date (`1.5` raw → `1.0` cap, `AC-R2-04`), order-independent (`A→B→C` vs `C→B→A`).
- **`LV-27` (`LV-REQ-027`)**: Policy version advancement (`LP-R2-2026-V1 → LP-R2-2026-V2`) binds `V2` to new requests while keeping prior `V1` `calculationSnapshot` immutable (`BR-R2-04`, `BR-R2-46..54`).
- **`LV-28` (`LV-REQ-028` + `LV-28-A..LV-28-F`)**: Single-shift pre-rounding and post-rounding conversion ratio `[0..1]` guard (`422 CONVERTED_DAYS_OUT_OF_RANGE` / `422 MISSING_SHIFT_CONVERSION_CONFIG`) with 7 untouched invariants.
