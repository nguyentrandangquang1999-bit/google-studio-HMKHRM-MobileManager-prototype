# FRS Source Authority Register — R1.2.3.1

## 1. Authority Hierarchy & Source Precedence (`FIX-01`)
1. **Scenario Identity Authority (`116` Canonical IDs)**: `src/services/qcScenarioCatalogData.ts` + `src/data/managerDemoTickets.ts` (`SC-01..30`, `SW-01..17`, `SRC-01..18`, `LV-01..28`, `LVC-01..14`, `XDOM-01..09`). Subordinate variants (`LV-28-A..LV-28-F`) execute inside `LV-28` without inflating the `116` total.
2. **Business Rule Semantics Authority**: Plain-Text FRS Authority Injection (`HMK FRS v1.4.4.2`, `HH-783 R2.0`, `DOC-RULE-35`, `DOC-RULE-42`, `HH-728 v1.1`) + Accepted Human BA Clarifications (`HUMAN_BA_DECISION`).
3. **Unprovided Clauses & Physical Backend Wire Contracts**: Marked explicitly as `SOURCE_CLAUSE_PENDING`, `BUSINESS_AUTHORITY_PENDING`, or `DEMO_ADAPTER_CONTRACT` — never fabricated.

## 2. Registered Authority Sources
| Authority ID | Source Artifact / Pack | Access Method | Verification Scope | Status |
| :--- | :--- | :--- | :--- | :--- |
| `FRS-DOC-01` | `HMK_FRS_Consolidated_All_CR_Update_v1.4.4.2_BA_Review_Candidate_R1.docx` | Original `.docx` binary NOT mounted in workspace | Full-document binary audit not performed | `FRS_ORIGINAL_BINARY_ACCESS = UNAVAILABLE` |
| `FAP-00` | `docs/authority/FAP-00_SHARED_GOVERNANCE.md` | Plain-Text Authority Injection | 6-tier Effective Scope (`HH-728`), Payroll Lock (`FRS §5.12`), Preview→Commit concurrency, Mid-Tx rollback vs Post-Commit notification (`DEMO_ADAPTER_CONTRACT` for physical codes) | `AVAILABLE_PARTIAL` (`FRS_DERIVED_AUTHORITY`) |
| `FAP-01` | `docs/authority/FAP-01_SHIFT_SWAP.md` | Plain-Text Authority Injection | `SW-01..SW-17`: 1-way transfer, chained `B → C` (`SW-16`), recipient active/branch/exact-skill/overlap/leave/time-fence/payroll-lock guards, `422 TWO_WAY_SWAP_CONTRACT_PENDING` (`SW-15`) | `AVAILABLE_PARTIAL` (`FRS_DERIVED_AUTHORITY`) |
| `FAP-02` | `docs/authority/FAP-02_SHIFT_REGISTRATION_CANCELLATION.md` | Plain-Text Authority Injection | `SRC-01..SRC-18`: `ShiftRegistration: PENDING → REJECTED`, Official (`+1`) vs Probation (`+0`) quota, `VAL-SRC-WD-01..05` withdraw, `AC-SRC-10..17` auto-close & tx/notif isolation | `AVAILABLE_PARTIAL` (`FRS_DERIVED_AUTHORITY` + `DEMO_ADAPTER_CONTRACT`) |
| `FAP-03` | `docs/authority/FAP-03_LEAVE_REQUEST.md` | Plain-Text Authority Injection | `LV-01..LV-28` (`LV-28-A..F`): R2 shift conversion, exact pre-rounding & post-rounding `[0..1]` guard, `1.0` daily cap, independent `UNPAID` accounting (no auto-fallback), policy snapshot immutability | `AVAILABLE_PARTIAL` (`FRS_DERIVED_AUTHORITY`) |
| `FAP-04` | `docs/authority/FAP-04_LEAVE_CANCELLATION.md` | Plain-Text Authority Injection | `LVC-01..LVC-14`: Direct cancel of `PENDING` leave (`LVC-14`), daily bucket recompute, `AC-R2-14` sibling reservation promotion (`LVC-13`: `1000/0 → 0/1000`), `OPEN-BA-06` 4-part separation, `No-Auto-Restore` | `AVAILABLE_PARTIAL` (`FRS_DERIVED_AUTHORITY`) |
| `ATT-BASELINE` | Prior accepted Attendance Ticket baseline (`SC-01..SC-30`) | Preserved from `R1.1.1.12` + isolated `R1.2.3.1` regression runner | 30 canonical Attendance scenarios (`17` Full Path, `8` Expected Guard, `5` Historical Read-Only) + `SC-14`/`SC-15` variants | `ACCEPTED_IN_PRIOR_BASELINE` |

## 3. Mandatory Governance & Honesty Flags
- `FRS_ORIGINAL_BINARY_ACCESS = UNAVAILABLE`
- `FRS_INPUT_METHOD = PLAIN_TEXT_INJECTION`
- `FRS_DERIVED_AUTHORITY_ACCESS = AVAILABLE_PARTIAL`
- `FULL_FRS_DOCUMENT_VERIFICATION = NOT_PERFORMED`
- `FRS_COVERAGE_COMPLETENESS = NOT_YET_ESTABLISHED`
- `BROWSER_E2E = NOT_RUN`
- `INDEPENDENT_BA_ACCEPTANCE = NOT_GRANTED`
- `PRODUCTION_READINESS = NOT_GRANTED`
