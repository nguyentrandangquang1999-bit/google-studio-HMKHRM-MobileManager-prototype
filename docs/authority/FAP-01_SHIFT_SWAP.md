# FAP-01 — Shift Swap Approval Authority Pack (FRS §5.3, UC_M_05, CR-12SEP-01/02)

- **Document Origin**: `HMK_FRS_Consolidated_All_CR_Update_v1.4.4.2_BA_Review_Candidate_R1.docx` (Plain-Text Authority Bridge; Reconciled in `R1.2.3.1`)
- **Pack ID**: `FAP-01`
- **Authority Provenance**: `FRS_DERIVED_AUTHORITY` + `HUMAN_BA_DECISION` (`SW-15` two-way contract tracked as `SOURCE_CLAUSE_PENDING` / `OPEN-SW-15`)
- **Canonical Scenarios Covered**: `SW-01` through `SW-17` (`15` baseline + `2` new FRS scenarios `SW-16`, `SW-17`) + Cross-Domain `XDOM-01`, `XDOM-02`, `XDOM-03`, `XDOM-04`, `XDOM-08`

## 1. Canonical Scenario-to-Rule Mapping (`100%` Reconciled with `qcScenarioCatalogData.ts`)

### A. One-Way Shift Transfer (`ONE_WAY_TRANSFER`), Labor Budget Advisory & Chained Swaps
- **`SW-01` (`SW-REQ-001`) — Valid 1-Way Swap Waiting Manager + Labor Budget Advisory (`CR-12SEP-01`)**:
  - Published shift (`PUBLISHED`) in an `OPEN` payroll period where peer has accepted (`WAITING_MANAGER`), matching branch and `CASHIER` skill.
  - Because 1-way shift transfer does not add net shift hours, an over-budget branch state renders a single non-blocking Amber advisory (`CR-12SEP-01`) while permitting approval (`200 OK · APPROVED`).
- **`SW-02` (`SW-REQ-002`) — Manager Approves Valid 1-Way Swap (`UC_M_05`, `WA-01/02`)**:
  - Transfers `ASG-SW-02` ownership from requester (`EMP-A01`) to recipient (`EMP-B01`), preserves `assignedSkillTagId` (`CASHIER`), and exposes **no Undo Swap** button (`200 OK · APPROVED`).
- **`SW-03` (`SW-REQ-003`) — Manager Rejects 1-Way Swap with Mandatory Note**:
  - Requires rejection reason (`>= 3` characters; empty/short reason blocked `422 REJECT_REASON_REQUIRED`). On valid reject (`200 OK · REJECTED`), requester retains original `ASG-SW-03`.
- **`SW-04` (`SW-REQ-004`) & `SW-05` (`SW-REQ-005`) — Historical Terminal Read-Only (`APPROVED` / `REJECTED`)**:
  - Rendered read-only with no decision bar and no Undo Swap; repeat preview/commit attempts fail closed with `409 SWAP_NOT_ACTIONABLE`.
- **`SW-16` (`SW-REQ-016`) — Chained One-Way Swap (`B → C`) After Prior `A → B` Approval (`WA-01/02`)**:
  - Because Undo Swap does not exist, once `A → B` (`SW-2026-016-PRIOR`) is `APPROVED`, recipient `B` submits a fresh swap request `B → C` (`SW-2026-016`). Approving transfers `ASG-SW-16` to `C` (`200 OK · APPROVED`) while preserving `SW-2026-016-PRIOR` untouched in history.

### B. Peer Handshake & Recipient Eligibility Guards
- **`SW-06` (`SW-REQ-006`) — Waiting Peer Confirmation (`WAITING_PEER`)**:
  - When `peerAccepted = false`, manager approval is blocked (`409 SWAP_NOT_ACTIONABLE`), keeping `ASG-SW-06` with `EMP-A01`.
- **`SW-07` (`SW-REQ-007`) — Inactive / Resigned Recipient Guard**:
  - When recipient employment status is `INACTIVE`, approval fails closed with `422 SWAP_INELIGIBLE` (`RECIPIENT_ACTIVE = false`); manager may still reject to close the request.
- **`SW-08` (`SW-REQ-008`) — Working Branch Mismatch Guard (`CR-12SEP-02`)**:
  - When target shift branch (`br-nt`) is not in recipient's `activeWorkingBranchIds`, approval fails closed with `422 SWAP_INELIGIBLE` (`RECIPIENT_BRANCH = false`).
- **`SW-09` (`SW-REQ-009`) — Exact Transferred Skill Mismatch Guard (`CR-12SEP-01/02`)**:
  - Validated strictly against `assignedSkillTagId` (`CASHIER` vs recipient having `BARISTA` only); fails closed with `422 SWAP_INELIGIBLE` (`RECIPIENT_EXACT_SKILL = false`), with **no Admin Skill Override**.
- **`SW-10` (`SW-REQ-010`) — Recipient Schedule Overlap Guard**:
  - Overlapping active assignment on the same timeframe (`08:00–16:00` vs `10:00–18:00`) fails closed with `422 SWAP_INELIGIBLE` (`NO_SCHEDULE_OVERLAP = false`).
- **`SW-11` (`SW-REQ-011`) — Recipient Conflicting Leave Guard (`HH-783 R2.0`)**:
  - Recipient holding an effective `PENDING` or `APPROVED` leave conflicting with the shift fails closed with `422 SWAP_INELIGIBLE` (`NO_CONFLICTING_LEAVE = false`).

### C. Time Fence, Concurrency, Scope/Self-Approval, Payroll Lock & Two-Way Contract Boundary
- **`SW-12` (`SW-REQ-012`) — Swap Time Fence Expired Guard (`UC_E_06`)**:
  - Past swap cut-off before shift start (`timeFenceSatisfied = false`) fails closed with `422 SWAP_INELIGIBLE` (`TIME_FENCE = false`).
- **`SW-13` (`SW-REQ-013`) — Optimistic Concurrency / Stale Version Guard (`FAP-00 §3`)**:
  - Version increment between Preview (`v1`) and Commit (`v2`) fails closed with `409 STALE_VERSION_CONFLICT` and zero duplicate transfer.
- **`SW-14` (`SW-REQ-014`) — Self-Approval (`422`), RBAC (`403`) & Out-of-Scope (`403`) Guards (`HH-728 v1.1`)**:
  - Store manager (`MGR-CHT-01`) cannot self-approve (`422 SELF_APPROVAL_FORBIDDEN`); ticket-only manager blocked (`403`); out-of-scope manager blocked (`403 OUT_OF_DATA_SCOPE`); in-scope Cluster Supervisor approves validly.
- **`SW-15` (`SW-REQ-015`) — Two-Way Exchange Contract Boundary (`TWO_WAY_EXCHANGE` — `OPEN-SW-15`)**:
  - Provenance: `SOURCE_CLAUSE_PENDING` (`CONTRACT_PENDING`).
  - Fails closed with **`422 TWO_WAY_SWAP_CONTRACT_PENDING`**, zero mutation to `ASG-SW-15A` / `ASG-SW-15B`, and explicit QC classification `CONTRACT_PENDING_GUARD_PASS` (`QC-04`).
- **`SW-17` (`SW-REQ-017`) — Locked Payroll Period Guard (`FRS §5.12`)**:
  - Blocks both Approve and Reject with **`422 PAYROLL_PERIOD_LOCKED`** when shift belongs to locked period `PP-2026-10`.

## 2. Coupled Cross-Domain Interactions
- `XDOM-01`: Approving Leave on a shift removes assignment (`REMOVED_BY_LEAVE`) and invalidates pending Shift Swap on that shift (`INVALIDATED_BY_LEAVE`).
- `XDOM-02`: Approving Shift Swap (`A → B`) first blocks A's stale pending Leave on that shift (`422 ASSIGNMENT_OWNERSHIP`).
- `XDOM-03`: Approving Leave on Shift 1 preserves unrelated pending Shift Swap on Shift 2 of the same day.
- `XDOM-04`: Full chain Leave Approve → Replacement Assigned → Leave Cancel Approve never reopens invalidated Shift Swap (`INVALIDATED_BY_LEAVE`).
