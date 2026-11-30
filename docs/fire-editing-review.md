# FIRE stable-editing regression review

**Final disposition — no remaining frontend review blocker.** Reviewed the working tree of `fix/fire-stable-editing` against `origin/main` at `3c12875af5134c09b9c9881a46714d9655c73fa9`. All four issues identified during the review are resolved, including the delay introduced in the intermediate submission implementation.

| Previously observed issue | Final behavior and evidence |
| --- | --- |
| Remember persisted an unsubmitted draft and restored it as the applied plan after reopening. | The opt-in storage effect writes only the applied scenario. Turning remembering off removes the saved value. The existing v1 decoder restores previously saved inputs. See `frontend/src/components/planning/FireView.tsx:37`, `:49` and `:55`. |
| An API validation or network failure displaced the last accepted plan and disabled Undo. | `FireView.tsx:77` awaits the candidate projection before changing the applied scenario. On rejection, the error is shown in the editor and the edit remains available to correct or undo. The result query at `:61` still references the prior scenario. The chart at `:206` receives the corresponding applied inputs. During explicit submission the fieldset at `:116` prevents the candidate changing under the pending response. |
| A numeric error in a hidden section could be difficult to locate, with stale feedback after correction. | `frontend/src/lib/fire-display.ts:27` identifies invalid fields and names the affected investment for asset fields. The summary at `FireView.tsx:197` is below the editor and updates after correction. The input panels stay mounted across tab switches. |
| A read-only update used the global mutation refresh and waited on unrelated source data. | Display and submission now share `frontend/src/lib/fire-projection.ts:6`. Submission uses the query cache directly at `FireView.tsx:77`. A successful candidate becomes available to the display observer while the baseline remains pending. The test observed one baseline read, no mutation callback and no duplicate projection fetch when displaying the accepted response. The global write-refresh callback stays intact for ledger saves. |

## Regression verification

I added `frontend/tests/fire-projection.test.mjs`. It exercises the production projection options and API client with an installed TanStack Query client, mocked HTTP, an unresolved observed FIRE baseline and a mutation callback that fails the test if invoked. It submits a valid scenario, a rejected scenario and a corrected scenario. It checks that the old result survives the rejection, each request carries the correct candidate, and the display observer consumes the corrected result immediately from its distinct cache entry.

I ran `pnpm exec node --test tests/fire-projection.test.mjs tests/fire.test.mjs tests/fire-display.test.mjs tests/finance-refresh.test.mjs`. All **16 tests passed**, with no skips. This covers calculation caching, freshness behavior for actual writes, numeric drafts, hidden invalid assets, stored-scenario decoding and display helpers.

## Scroll and privacy scope

The typing path changes only the draft. Editing disables the applied projection observer, keeps the editor mounted and leaves the FX field in a stable layout position. Only an explicit Update can submit edited inputs. The editor retains the existing privacy-mode masking for sensitive values and results. These are source-level checks. The coordinator owns the separate browser measurement of salary-field position, keyboard focus and scroll offset. My test uses only synthetic values and makes no live requests.

## Local browser acceptance (30 November 2026)

Used only the fictional ledger on port 8089; production port 8080 was not edited.

- Before: editing the salary field changed page height from 2338 to 1598px, scroll offset from 1450 to 878px, and field top from 383.75 to 215.75px. The original height and offset returned when the projection completed. Repeated twice.
- After: six desktop salary replacements (including decimal and zero values) retained height 1376px, offset 584px, field top 383.75px and keyboard focus. A final real decimal keystroke sequence retained the same measurements. Mobile decimal keystrokes retained height 2508px, offset 1445px and field top 445.640625px. The 390px viewport had no horizontal overflow. Initial automation focus positioning was allowed to settle before the mobile keystroke measurement.
- Unapplied retirement spending remained separate from the displayed plan and was discarded on reload. Applied inputs restored correctly with remembering enabled.
- A rejected 0% withdrawal target left the previous plan available and Undo enabled. Undo restored 3%. A successful spending change updated the retirement month and its matching chart/asset figures.
- Named validation identified an invalid PF return after switching away from its editor. Discreet mode hid financial values and charts. The evidence shortcut focused its heading after the committed tab change.
- Production frontend build, typecheck and lint passed (existing warnings). Full frontend suite: 83 tests, 81 passed, zero failures, two existing environment-dependent setup skips. CGO-free portable application built and ran locally.

Typing now changes draft state only. The underlying retirement engine, ledger, API and MCP contracts are unchanged.
