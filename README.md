# Krikbuzz Live

Mobile-first cricket match centre for India AI Open Round 2. Phase 0 provides an npm workspace and a working public health endpoint. The client workspace is empty. Authentication, simulation, streaming, AI and hosting are pending. No test accounts exist yet.

## Local start

Use Node.js 24. From the directory containing this file run

```sh
npm ci
npm test
npm start
```

Open http://localhost:3000/api/health and expect {"status":"ok"}. Stop with Ctrl+C. To override the port, copy .env.example to .env and change PORT.

## Continuing in Codex

Open this directory in Codex and ask it to execute docs/PHASE-1.md. AGENTS.md contains the contract and design constraints. See ARCHITECTURE.md for the target system.

If working from the ZIP, the archive contains source only. Initialize a fresh repository with git init -b main after extraction, review git status and commit the baseline before continuing. Keep real commits as you work. Use a fresh public repository for submission and keep the deployed URL operational through 31 January 2027. Submission closes 27 December 2026 at 11:59 PM IST.

## AI usage log

23 December 2026 — Codex prepared the workspace, Node health endpoint, local tests, CI definition, architecture notes and project prompts from the supplied competition brief. Local checks are recorded separately from hosted checks. Update this section after each phase.
