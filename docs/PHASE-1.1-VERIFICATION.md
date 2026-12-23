# Phase 1.1 verification

Local Windows run on 23 December 2026 against baseline 77517ec. Node 24.24.0 and npm 11.21.3 ran with a temporary PostgreSQL 16.16 container on a random loopback port. Each database test used a separate schema in krikbuzz_test. The container used temporary storage and was stopped with automatic removal.

## Dependencies

`npm audit --omit=dev` initially reported one high Zod advisory and one moderate semver advisory. Ran `npm install --workspace server --save-exact zod@4.6.7` and `npm update semver`. The final audit reported zero vulnerabilities. `npm ls zod semver` showed Zod 4.6.7 and semver 7.8.6 under jsonwebtoken 9.0.3. Only those two package versions changed.

## Local results

`npm test` reported **15 passed, 0 failed, 0 skipped**, including parent tests.

| Coverage | Observed result |
| --- | --- |
| Database upgrade | Applied original 001 and the seed from 77517ec, added a fixture admin and set last_seq to 4294967296. After migration and two seeds the user row, match and cycle records, selected player IDs and all player UUIDs matched the snapshot. |
| Migrations | Concurrent and repeated application passed. The ledger matched discovered filenames. Changed checksum rejected. Deliberate division by zero rolled back the preceding table creation. |
| Roster | Upgraded and fresh player rows matched. Eight squads, 88 names, eleven positions per squad, keeper, batting mix and bowling eligibility checks passed. |
| Lineups | Complete fixture accepted. Incomplete selection, third team, owner mismatch, invalid team change, invalid slots, duplicate order, out-of-range ratings and cross-match pointer rejected. |
| HTTP | Health, missing route, invalid JSON, body limit, normalized racing signups, login, malformed bearer headers, expiration, issuer, audience, role changes and deleted user passed. |
| Unit | Secret validation, safe sequence conversion, pool size validation and sanitized idle error handling passed. |

The upgrade used a reconstructed Phase 1 dataset. No production database or hosted CI was used. Ratings are illustrative. No simulation or live-feed measurements were attempted.
