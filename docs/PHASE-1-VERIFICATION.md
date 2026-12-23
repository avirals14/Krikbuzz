# Phase 1 verification

The local verification used Node 24.24.0, npm 11.21.3 and Docker Compose 2.40.3. The locked dependencies were installed with `npm ci` from the npm registry. The official `postgres:16` image was pulled from Docker Hub. The existing `redis:7-alpine` image was used.

An isolated Compose project used random loopback ports, a generated password and its own named volumes. The test database was separate from the application database. No existing containers or volumes were used.

## Checks

| Check | Result |
| --- | --- |
| Compose startup and service health | Both services healthy |
| Database migrations | Passed on first and repeated runs |
| Seeds | Passed on first and repeated runs |
| `npm test` | 8 passed, 0 failed, 0 skipped |
| Admin provisioning | Created and repeated successfully |
| Server startup and health | Passed |
| Admin login and current user | Passed |
| Attempt to provision an existing fan as admin | Rejected, fan role preserved |

The integration suite also checks concurrent normalized signups, invalid credentials and tokens, role changes, migration checksums and preservation of active seed state. The temporary Compose project and its volumes are removed after verification.
