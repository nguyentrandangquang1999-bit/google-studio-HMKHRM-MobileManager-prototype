# HMK HRM — MANAGER MOBILE TICKET APPROVAL (`R1.1.1.12`)
## FINAL EXECUTABLE QA REPORT

- **Build Identity (`APP_BUILD_NOTE`)**: `HMK Mobile — Manager Ticket Approval R1.1.1.12`
- **Execution Date**: `2026-12-08`
- **Governance & Honest Verification Classification**:
  - `SAME_INSTANCE_READBACK = VERIFIED`
  - `DURABLE_PERSISTENCE = NOT_IMPLEMENTED_BY_PROTOTYPE_DESIGN`
  - `SC21_HISTORICAL_FIXTURE_INTEGRITY = VERIFIED`
  - `ATTENDANCE_ENGINE_RUNTIME = CONTRACT_PENDING`
  - `REAL_PUNCH_AUTO_CANCELLATION = NOT_VERIFIED`
  - `INDEPENDENT_BA_ACCEPTANCE = NOT_SELF_GRANTED`
  - `PRODUCTION_READINESS = NOT_GRANTED`

---

## 1. Executed Test Commands & Deterministic Summary Results

All executable verification suites were run in clean Node/TSX processes, including explicit dual-timezone runs (`TZ=UTC` and `TZ=Asia/Ho_Chi_Minh`) to verify `FINAL-F05`:

| Suite | Exact Command Executed | Exit Code | Total Tests | Passed | Failed | Contract Pending / Not Run | Assertions Executed |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Manager Ticket Approval Full Suite (UTC Host Clock)** | `TZ=UTC npx tsx scripts/verify-manager-approval.ts` | `0` | `503` | **`503`** | **`0`** | `8 CONTRACT_PENDING` | `3,935` |
| **Manager Ticket Approval Full Suite (Vietnam Business Clock)** | `TZ=Asia/Ho_Chi_Minh npx tsx scripts/verify-manager-approval.ts` | `0` | `503` | **`503`** | **`0`** | `8 CONTRACT_PENDING` | `3,935` |
| **Employee Evidence CR & Travel Boundary Suite** | `npx tsx scripts/verify-evidence-cr.ts` | `0` | `180` | **`149`** | **`0`** | `31 notRun` (`0 blocked`, `0 unknown`) | `149` structured scenarios |
| **TypeScript Static Typecheck (`tsc --noEmit`)** | `npm run lint` | `0` | — | **PASS** | **`0`** | — | Full project AST |
| **Production Vite Bundle Build** | `npm run build` | `0` | — | **PASS** | **`0`** | — | Production bundle |

---

## 2. New `R1.1.1.12` Verification Packs (`62` New Executable Tests: `441 → 503`)

### Pack 1 — Mandatory Reject Full Impact Preview Binding & Policy Provenance (`RF-01` .. `RF-14`)
- **`RF-01`**: `REJECT_FULL_TICKET` commit omitting `impactPreviewConfirmed` fails `422 VALIDATION_ERROR` with zero ticket or `NON_PAYABLE` mutation.
- **`RF-02`**: `REJECT_FULL_TICKET` commit with `impactPreviewConfirmed: false` fails `422 VALIDATION_ERROR` with zero mutation.
- **`RF-03`**: `REJECT_FULL_TICKET` commit omitting `expectedAttendanceRecordId` fails `422 VALIDATION_ERROR` with zero mutation.
- **`RF-04`**: `REJECT_FULL_TICKET` commit with `null`, `""`, `"   "`, comma/semicolon/pipe-delimited, or whitespace-separated multi-record `expectedAttendanceRecordId` (`"ATT-REC-022 ATT-REC-023"`) fails `422 VALIDATION_ERROR`.
- **`RF-05`**: `REJECT_FULL_TICKET` commit with valid single `expectedAttendanceRecordId` (`"ATT-REC-999"`) mismatching stored record (`"ATT-REC-2201"`) fails `409 STALE_TICKET_CONFLICT` with zero mutation.
- **`RF-06`**: `REJECT_FULL_TICKET` commit with missing/empty/whitespace `decisionReason` fails `422 VALIDATION_ERROR` even when preview binding is valid.
- **`RF-07`**: Travel-only tickets (`TK-MGR-016`, `TK-MGR-017`, `TK-MGR-023`) return `canRejectFullTicket === false`, `resolveRejectFullPolicyState(ticket).provenance === "TRAVEL_ONLY_INELIGIBLE"`, and `422` on both preview and commit.
- **`RF-08`**: `resolveRejectFullPolicyState` enforces `AUTHORITATIVE_POLICY_ELIGIBLE` on `SC-22`, `DEMO_DEFAULT_ELIGIBLE_PENDING_POLICY_MATRIX` on `SC-29` & `SC-30`, and `AUTHORITATIVE_POLICY_INELIGIBLE` (`422` preview & commit) on `SC22-VAR-UNAUTH` and `SC29-VAR-NO-REJECT-FULL`.
- **`RF-09`**: RBAC, Data Scope, Read-Only, and Self-Approval block `REJECT_FULL_TICKET` even when valid preview-binding fields are supplied.
- **`RF-10`**: Bound `REJECT_FULL_TICKET` on `TK-MGR-022` preserves sibling Independent Travel metadata (`TRV-SEG-22A`) and leaves independent Travel ticket `TK-MGR-016` completely untouched.
- **`RF-11`**: Bound `REJECT_FULL_TICKET` on Ad-hoc Shift A (`SC15-VAR-G`) preserves Reference Standard Shift B (`referenceStandardShift`) and unrelated `ATT-REC-001`.
- **`RF-12`**: Bound `REJECT_FULL_TICKET` on `TK-MGR-022` marks `ATT-REC-2201` `NON_PAYABLE` without leaking status or `NON_PAYABLE` onto `TK-MGR-001` (`ATT-REC-001`).
- **`RF-13`**: Positive bound `REJECT_FULL_TICKET` commits cleanly across Time Violation (`TK-MGR-022`), Missing In (`TK-MGR-029`), Missing Out (`TK-MGR-006`), Ad-hoc (`SC14-VAR-D`), and Security (`TK-MGR-030`) while preserving `rawAttendanceFacts` 100%.
- **`RF-14`**: Static source verification confirms `ManagerTicketDetail.tsx` contains zero `?? ticket.attendance.attendanceRecordId` fallback.

### Pack 2 — Controlled Correction Target Integrity, Permission Conjunction & UI Preview Flow (`CC-01` .. `CC-18`)
- **`CC-01`**: Controlled Correction on `PENDING` ticket (`TK-MGR-001`) fails `422 VALIDATION_ERROR` with zero mutation.
- **`CC-02`**: Controlled Correction on `CANCELLED` ticket (`TK-MGR-021`) fails `409 TERMINAL_TICKET` with zero mutation.
- **`CC-03`**: Controlled Correction on `LOCKED` payroll period ticket (`TK-MGR-025`) fails `423 PAYROLL_PERIOD_LOCKED`.
- **`CC-04`**: Controlled Correction when `correctionPolicyEligible === false` (`TK-MGR-013`) fails `403 UNAUTHORIZED_ACTION` with zero mutation.
- **`CC-05`**: Controlled Correction with blank or `< 5` character reason on `TK-MGR-027` fails `422 VALIDATION_ERROR`.
- **`CC-06`**: Controlled Correction to `REJECT_FULL_TICKET` without `impactPreviewConfirmed === true` fails `422 VALIDATION_ERROR`.
- **`CC-07`**: Controlled Correction to `REJECT_FULL_TICKET` with missing (`422`) or mismatched (`409`) `expectedAttendanceRecordId` fails closed.
- **`CC-08`**: Controlled Correction to `REJECT_FULL_TICKET` is blocked (`canControlledCorrectionToRejectFull === false` and `422` on commit) on Travel-only (`TK-MGR-018`) and `rejectFullPolicyEligible === false` (`SC22-VAR-UNAUTH`).
- **`CC-09`**: Controlled Correction to `APPROVE` fails closed (`422`) when Evidence Gate is ineligible (`TK-MGR-030`), and `ControlledCorrectionSheet` SSR disables the `APPROVE` button and renders `controlledCorrectionApproveBlockedReason`.
- **`CC-10`**: Controlled Correction to `APPROVE` enforces OT boolean choice (`TK-MGR-004` → `422`), Missing In timestamp (`TK-MGR-005` → `422`), Missing Both timestamps (`TK-MGR-009` → `422`), and Travel preview signature binding (`TK-MGR-016` → `422` unbound, `200 OK` `30m` when bound).
- **`CC-11`**: Unauthorized personas (`empOnly`, `readOnly`, `outOfScopeMgr`, `selfActor`) are blocked from Controlled Correction.
- **`CC-12`**: Synthetic custom persona with `canControlledCorrection: true` ONLY (lacking `canApproveTickets`, `canRejectDeviationOnly`, `canRejectFullTicket`) has `canControlledCorrection === false`, all 3 `canControlledCorrectionTo* === false`, and fails `403 UNAUTHORIZED_ACTION` across preview and commit for all 3 target decisions (`FINAL-F02B`).
- **`CC-13`**: Valid Controlled Correction to `REJECT_FULL_TICKET` on `TK-MGR-027` produces `controlledCorrectionContext` in preview, renders `"Đối chiếu Điều chỉnh có kiểm soát (Trước → Sau)"` and `"Xác nhận điều chỉnh"` in `RejectFullImpactPreviewModal` SSR, marks `ATT-REC-027` `NON_PAYABLE`, and logs `CONTROLLED_CORRECTION`.
- **`CC-14`**: Reversing `REJECT_FULL_TICKET` → `REJECT_DEVIATION_ONLY` → `APPROVE` on `TK-MGR-022` (`ATT-REC-2201`) clears `NON_PAYABLE` and clears `shiftPayableOverrideZero` without fabricating shift payable minutes (`currentPayableMinutes === null`).
- **`CC-15`**: Controlled Correction preserves all prior `decisionHistory` entries immutably and appends `CONTROLLED_CORRECTION` with `beforeSnapshot` and `afterSnapshot`.
- **`CC-16`**: Failed Controlled Correction leaves `status`, `version`, `decisionHistory`, `currentDecision`, and `NON_PAYABLE` 100% unchanged.
- **`CC-17`**: `SC-28` (`TK-MGR-028`) historical HR-transferred OT record remains strictly immutable (`canControlledCorrection === false`, `403` on commit).
- **`CC-18`**: `SC-27` (`TK-MGR-027`) canonical Controlled Correction happy path (`REJECT_DEVIATION_ONLY` → `APPROVE`) succeeds cleanly (`version: 2 → 3`) and `ControlledCorrectionSheet` SSR renders `"Hoàn tác / Điều chỉnh có kiểm soát"`.

### Pack 3 — Travel Preview-to-Commit Signature Binding & Component Matrix (`TR-01` .. `TR-17`)
- **`TR-01` .. `TR-04`**: Travel `APPROVE` commit without `previewDecisionSignature`, without `expectedTravelNormalDecision`, without `expectedTravelIncidentDecision`, or with malformed signature fails `422 VALIDATION_ERROR` with zero mutation.
- **`TR-05` .. `TR-07`**: Travel `APPROVE` commit where `travelNormalDecision` changed after preview (`TR-05`), `travelIncidentDecision` changed after preview (`TR-06`), or `stored.version` advanced after preview (`TR-07`) fails `409 STALE_TICKET_CONFLICT` with zero mutation.
- **`TR-08`**: `SC-16` (`TK-MGR-016`) bound Normal Travel approval (`30m`) and bound `REJECTED_ZERO` (`0m → REJECTED`) commit cleanly.
- **`TR-09` .. `TR-12`**: `SC-17` (`TK-MGR-017`) full 2×2 independent component matrix with preview binding:
  - `TR-09`: `30m + 20m = 50m` (`APPROVED`)
  - `TR-10`: `30m + 0m = 30m` (`APPROVED`)
  - `TR-11`: `0m + 20m = 20m` (`APPROVED`)
  - `TR-12`: `0m + 0m = 0m` (`REJECTED` with non-contradictory rejection audit)
- **`TR-13`**: `SC-17` Incident `APPROVED_CLAIMED` fails closed (`422 VALIDATION_ERROR`) if incident evidence degrades to `UPLOAD_FAILED` / ineligible between preview and commit.
- **`TR-14`**: Global `REJECT_DEVIATION_ONLY` Travel rejection shortcut continues to commit `0m REJECTED` without component selections or preview signature.
- **`TR-15`**: `SC-23` (`TK-MGR-023`, `B_TO_A`) bound approval allocates `25m` to destination Cost Center `HMK Nguyễn Trãi` (`br-nt`).
- **`TR-16`**: Travel decisions never mutate shift attendance records or trigger `NON_PAYABLE`.
- **`TR-17`**: `SC-18` (`TK-MGR-018`) historical approved Travel ticket remains strictly terminal read-only.

### Pack 4 — Vietnam Business Timezone, Honest QA Boundaries & `SC-26` RBAC Isolation (`QA-INT-01` .. `QA-INT-12`, `SC26-F08-01`)
- **`QA-INT-01` & `QA-INT-02`**: `formatVietnamBusinessDateTime` formats `2026-12-08T08:15:00Z` → `"08/12/2026 15:15"` and Vietnam midnight rollover `2026-12-08T17:30:00Z` → `"09/12/2026 00:30"` identically in `TZ=UTC` and `TZ=Asia/Ho_Chi_Minh`.
- **`QA-INT-03` .. `QA-INT-05`**: `setClockProvider` proves Normal Commit, Controlled Correction, Ad-hoc Step 1 setup, and Ad-hoc Step 2 item adjudication all stamp `Asia/Ho_Chi_Minh` timestamps.
- **`QA-INT-06`**: Seeded historical audit timestamps (`SC-13`, `SC-28`) remain 100% preserved without retroactive rewriting.
- **`QA-INT-07`**: Static inspection of `managerTicketApprovalAdapter.ts` confirms `formatVietnamBusinessDateTime(` is used with zero `toLocaleTimeString` or `.getHours(` calls.
- **`QA-INT-08`**: Proves `SAME_INSTANCE_READBACK` retains committed state on `instanceA` while a fresh `new LocalDemoManagerTicketApprovalAdapter()` starts clean (`DURABLE_PERSISTENCE = NOT_IMPLEMENTED_BY_PROTOTYPE_DESIGN`).
- **`QA-INT-09` & `QA-INT-10`**: Proves `SC-21` (`TK-MGR-021`) historical fixture integrity (`creationAttendanceSnapshot.actualInAtCreation === null`, `rawActualInTime === "08:40"`, `runtimeEngineStatus === "CONTRACT_PENDING"`, `relatedLateInTicket.ticketId === "TK-MGR-021-LATE-IN"`) and verifies zero overstated reload-durability or unverified real-punch claims remain in `verify-manager-approval.ts`.
- **`QA-INT-11` & `QA-INT-12`**: Verifies `APP_BUILD_NOTE === "HMK Mobile — Manager Ticket Approval R1.1.1.12"`, strictly 30 canonical scenarios `SC-01..SC-30` (zero `SC-31`), zero `scenarioCode === "SC-..."` branching in production modules, and zero internal provenance token leakage in `ManagerTicketDetail.tsx`.
- **`SC26-F08-01`**: Proves unauthorized callers (`empOnly`, `outOfScopeMgr`, `readOnly`, `selfActor`) on `TK-MGR-026` receive `403` without mutating `TK-MGR-026` or consuming `simulateStaleConflictOnNextCommit`, and subsequent authorized `cht` commit receives `409 STALE_TICKET_CONFLICT` with Supervisor Trần Quốc Bảo's approval preserved at `version = 2`.

---

## 3. Complete Inventory of Migrated Pre-Existing Positive-Path Tests (`61` Test Blocks — Zero Weakened Assertions)

Because `FINAL-F01` and `FINAL-F04` intentionally reject unbound direct `commitManagerTicketDecision` calls for `REJECT_FULL_TICKET` and Travel `APPROVE`, pre-existing positive-path tests that previously called `commitManagerTicketDecision` directly were migrated to execute `previewManagerTicketDecision` first (via `confirmRejectFullBinding` / `confirmTravelApproveBinding` or explicit preview fields), mirroring the real Manager UI flow while keeping **100% of their original post-commit assertions intact**:

| Pre-Existing Test ID(s) | Script Line | Binding Migration Applied | Reason & Assertion Integrity Proof |
| --- | --- | --- | --- |
| `QA-MGR-06` | `L397` | `confirmRejectFullBinding` | Positive `SC-22` Reject Full test; added mandatory preview step before commit; all `NON_PAYABLE` & audit assertions preserved. |
| `QA-MGR-12` | `L639` | `confirmTravelApproveBinding` | Positive `SC-16`/`SC-17` Travel `APPROVE` test; added mandatory preview signature step; all minute & cost-center assertions preserved. |
| `QA-MGR-25`, `QA-MGR-26` | `L1243`, `L1326` | `confirmRejectFullBinding` | Positive Missing Check-In (`SC-05`) & Missing Check-Out (`SC-06`) Reject Full tests; preview step added; all assertions preserved. |
| `QA-MGR-31`, `QA-MGR-37` | `L1917`, `L3088` | `confirmRejectFullBinding` | Positive `SC-07` & `SC-09` Reject Full tests; preview step added; all raw-preservation & `NON_PAYABLE` assertions preserved. |
| `QA-MGR-41`, `QA-MGR-42`, `QA-MGR-46`, `QA-SEC-STATE-08` | `L3548`, `L3736`, `L4601`, `L5145` | `confirmRejectFullBinding` | Positive Security (`SC-10`/`SC-11`) Reject Full tests; preview step added; all Case F & security incident preservation assertions preserved. |
| `QA-13-04`, `QA-13-05` | `L5650`, `L5681` | `confirmRejectFullBinding` | Positive Multi-item (`SC-12`) Reject Full & external `NON_PAYABLE` lock tests; preview step added; all assertions preserved. |
| `QA-AHV-39`, `QA-AHV-42`, `QA-V21-18`, `R3-QA-18`, `R31-QA-26` | `L6585`..`L10233` | `confirmRejectFullBinding` | Positive Ad-hoc (`SC-14`) Reject Full tests; preview step added; all evaluation-reset & raw-preservation assertions preserved. |
| `R3-QA-36`, `E22-F03` | `L8774`, `L12536` | `confirmTravelApproveBinding` | Positive Travel regression checks inside Ad-hoc regression packs; preview signature bound; all Travel assertions preserved. |
| `REJ-QA-04..08`, `E22-B03..05`, `E22-B09`, `E22-C01`, `E22-E03`, `E22-F05` | `L10912`..`L12560` | `confirmRejectFullBinding` | Positive Option E / E2.2 Ad-hoc parent `REJECT_FULL_TICKET` reconciliation tests; preview step added; all staged-vs-effective zeroing assertions preserved. |
| `INT-01..08`, `CONC-03` | `L12657`..`L13735` | `confirmRejectFullBinding` | Positive Ad-hoc Controlled Correction & concurrency Reject Full tests; preview step added (including `isControlledCorrection: true` where applicable); all assertions preserved. |
| `SC15-UI-01`, `QA-R1141-23` | `L14495`, `L15410` | `confirmRejectFullBinding` | Positive `SC-15` Ad-hoc System-Closed Missing Out Reject Full tests; preview step added; all Shift B isolation assertions preserved. |
| `SC16-QA-13`, `SC16-QA-14`, `SC16-QA-15` | `L16415`..`L16539` | `confirmTravelApproveBinding` / `TravelPreviewBinding` | Positive `SC-16` & `SC-17` Travel approval & matrix tests; bound preview signature from `previewManagerTicketDecision`; all assertions preserved. |
| `SC22-QA-04..08`, `SC22-QA-10`, `SC22-QA-11`, `SC22-QA-13`, `SC22-QA-14`, `SC22-QA-17`, `SC22-QA-18`, `SC22-QA-20..22` | `L17494`..`L18365` | `RejectFullBinding` (`impactPreviewConfirmed: true`, `expectedAttendanceRecordId`) | Positive `SC-22` Reject Full & Controlled Correction tests; bound to `previewManagerTicketDecision` output (and upgraded `SC22-QA-09` to verify strict `422` when `impactPreviewConfirmed` is omitted); all assertions preserved. |
| `SC29-QA-24..34` | `L18875` | `RejectFullBinding` | Positive `SC-29` No-Show Reject Full commit & readback checks; bound to previewed `attendanceRecordId`; all assertions preserved. |
| `SC30-QA-17..28` | `L19131` | `RejectFullBinding` | Positive `SC-30` Evidence Failure Reject Full isolation check; bound to previewed `attendanceRecordId`; all assertions preserved. |

---

## 4. Explicit `CONTRACT_PENDING` Items (`8` Logged Items)

1. `SC21-QA-13` — Attendance Engine Late-in Reassessment Runtime (`08:40` real punch auto-cancel + dynamic Late-in Ticket creation/linking): `CONTRACT_PENDING`.
2. `SC21-QA-14` — Attendance Engine Duplicate Prevention & Idempotent Punch Reassessment Runtime: `CONTRACT_PENDING`.
3. `SC22-QA-12` — Backend Cross-Record Payable Recalculation Engine (`ATT-REC-2201` `NON_PAYABLE` payroll feed suppression): `CONTRACT_PENDING`.
4. `CP-SC28-BACKEND-01` — Production Backend HR Reconciliation Lock & Controlled Correction RBAC API: `CONTRACT_PENDING`.
5. `CP-SC29-BACKEND-01` — Production Backend Attendance Payable Recalculation after `Approved In`: `CONTRACT_PENDING`.
6. `CP-SC30-BACKEND-01` — Production Backend Object Storage Validation & Commit-Time Revalidation API: `CONTRACT_PENDING`.
7. `CP-R112-CUSTOM-IAM-01` — Custom IAM Role Matrix for Controlled Correction Target-Decision Permissions: `BUSINESS_AUTHORITY_PENDING / CONTRACT_PENDING`.
8. `CP-R112-REJECT-FULL-POLICY-MATRIX-01` — Enterprise Violation-to-Reject-Full Policy Matrix across `SC-01..SC-30`: `BUSINESS_AUTHORITY_PENDING`.
