# Backend — CofiBlocks Traceability

REST API built with Express + Prisma/Postgres. It is the core of the system: it authenticates users, stores private data, builds and submits transactions to the `traceability` contract on Stellar, and receives what farmers record through the VoiceLedger bot.

> 🚧 **Status:** login, on-chain roles, farmer upload, notifications, the testnet faucet, the farmer-agent wallet, the VoiceLedger integration (events, delivery confirmation, webhooks) batch creation and reception, the later stages, documents, "Verified on Stellar" and the CSV export work against the v1 contract on testnet. See [What is missing](#what-is-missing).

## What it does

- **Signature-based login.** There are no passwords: the user signs a nonce with their wallet. It supports Stellar wallets (SEP-53) and Cavos wallets, which use their own prefix and sign with a "control key" that the backend checks on Horizon. Sessions use short-lived JWTs and refresh tokens in cookies. On every request the backend checks that the session is still active and reads the user's current permissions from the database, so logging out, revoking a session or removing admin rights takes effect immediately.
- **Roles.** The admin assigns a role and an organization to each person. The role is written to the contract first and to the database second, so the database never claims something the chain does not back.
- **Farmers.** Imports each cooperative's list from a CSV, with per-line validation and a dry-run mode (`dryRun`). Uploading the same file again does not create duplicates.
- **Stellar.** Builds, simulates and submits transactions. The backend's admin account pays everyone's fees with fee-bump, so no user needs XLM. Transactions from the same backend account are built and sent one at a time, so they do not race for the sequence number.
- **Wallets funded automatically (testnet).** Own wallets are created by Friendbot at first login. Cavos wallets are created by Cavos and then funded once by a dedicated faucet account (`POST /wallet/fund`), with an exactly-once guarantee that survives retries and restarts: a payment whose outcome is unknown stays pending until it is found on the network or the network proves it never landed (expired, and missing from an index that has caught up past its expiry).
- **Farmer agent.** Farmers have no wallet: a dedicated backend account signs every farmer action on chain, and the admin pays its fees with fee-bump.
- **VoiceLedger integration.** Receives the signed events from VoiceLedger's farmer bot (see [below](#voiceledger-integration)).
- **Notifications** in English, Spanish, Afaan Oromoo and Amharic (`locales/`).

## Layout

```
backend/
├── prisma/
│   ├── schema.prisma          # models (see below)
│   └── migrations/            # applied with `prisma migrate deploy`; need a new database
├── scripts/
│   ├── seed.ts                # union, 3 cooperatives and their 11 collection centers
│   ├── grant-admin.ts         # grants admin rights to an address
│   ├── sow-evidence.ts        # end-to-end run on testnet that writes the SOW evidence
│   └── lib/                   # shared by the scripts: staff, VoiceLedger client, stages
├── test/                      # API tests (vitest + supertest)
├── locales/                   # notification texts (en, es, om, am)
└── src/
    ├── app.ts                 # Express app and routes
    ├── index.ts               # starts the server, the bot webhook and the worker
    ├── routes/                # endpoints
    ├── schemas/               # input validation with zod
    ├── services/
    │   ├── app/               # logic: auth, users, farmers, organizations, notifications, integrations
    │   ├── db/                # database access
    │   ├── onchain/           # Stellar accounts, faucet and traceability contract calls
    │   └── storage/           # files in Supabase Storage
    ├── lib/StellarContracts/  # Soroban client: TxBuilder, TxSubmitter, events, addresses
    ├── middleware/            # authentication, roles, logging, errors
    └── bot/                   # our own Telegram bot (no longer used, see below)
```

**Main models:**

| Model | What it stores |
|---|---|
| `User` | Staff who sign in to the web app: wallet, provider (Cavos or own wallet), role, organization, center. |
| `Organization`, `CollectionCenter` | The union, the cooperatives and their collection centers, with the numeric ID the contract uses. |
| `Farmer` | Farmer: cooperative ID, personal data, status (`PRELOADED` → `LINKED` → `REGISTERED` → `CONSENTED`) and on-chain transactions. |
| `AuthNonce`, `RefreshToken`, `Session` | Login and sessions. |
| `IntegrationEvent` | Every event received from VoiceLedger, with the answer returned, so retries get the same answer. |
| `Notification` | Notices for web app users. |

## Getting started

Requirements: Node.js 20+ and a **new** Postgres database. The initial migration is not compatible with the marketplace database.

The shared database is on **Supabase**. Supabase also exposes the `public` schema through its REST Data API with the public `anon` key; the `lock_down_public_schema` migration turns RLS on for every table and removes the table privileges of `anon` and `authenticated`, also for tables created later. Only the backend, connecting as the table owner, can read or write. Any new table should still get `ENABLE ROW LEVEL SECURITY` in its migration.

For a local database, a Docker container with a named volume survives restarts (the URL in `.env` is then `postgresql://postgres@127.0.0.1:55432/traceability`):

```bash
docker run -d --name cofiblocks-traceability-db --restart unless-stopped \
  -p 127.0.0.1:55432:5432 -v cofiblocks-traceability-pgdata:/var/lib/postgresql/data \
  -e POSTGRES_DB=traceability -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine
```

```bash
npm install
cp .env.example .env         # generate the JWT secrets with: openssl rand -hex 32
npx prisma migrate deploy    # creates the tables
npm run db:seed              # union, cooperatives and centers
npm run dev                  # http://localhost:4000
```

The first admin is granted from the console, after that person has signed in to the web app once:

```bash
npm run admin:grant -- G…
```

### Environment variables

| Variable | Purpose |
|---|---|
| `DATABASE_URL`, `DIRECT_URL` | Postgres. With Supabase, the first is the transaction pooler (port 6543, with `?pgbouncer=true`) and the second the session pooler or direct connection (port 5432), used for migrations. |
| `PORT`, `FRONTEND_URL`, `BACKEND_URL` | URLs. If the web app and the API are on different domains, cookies are issued as cross-domain. |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_*_EXPIRY` | Sessions. Required: the backend refuses to start if a secret is missing, shorter than 32 characters, still the example value, or equal to the other one. `JWT_ACCESS_SECRET` must match the web app's `JWT_SECRET`. |
| `STELLAR_NETWORK` | `testnet` (default) or `mainnet`. |
| `STELLAR_ADMIN_SECRET` | Secret key of the contract's admin account, which also pays the fees. Get it with `stellar keys show cofi-admin`. |
| `STELLAR_FARMER_AGENT_SECRET` | Secret key of the farmer agent (`stellar keys show cofi-farmer-agent`). |
| `STELLAR_FAUCET_SECRET`, `FAUCET_AMOUNT_XLM` | Testnet faucet account (`stellar keys show cofi-faucet`) and the XLM sent to each staff wallet (default 10). |
| `VOICELEDGER_WEBHOOK_SECRET` | Shared secret for VoiceLedger's HMAC signatures. Empty = the integration answers 503. |
| `VOICELEDGER_NOTIFY_URL`, `VOICELEDGER_NOTIFY_SECRET` | VoiceLedger's webhook URL and the secret we sign our notifications with. Without a URL they stay queued. |
| `INTEGRATION_WORKER` | `off` disables the background worker (webhooks and delivery expiry). |
| `NODE_ENV` | `production` on staging and production: cookies are then issued for `.cofiblocks.com`, so the web app and the API must be subdomains of it. |
| `LOG_LEVEL` | Optional. Defaults to `info` in production and `debug` otherwise. |
| `STELLAR_RPC_URL`, `STELLAR_HORIZON_URL` | Optional. Defaults to the network's public endpoints. |
| `STELLAR_TRACEABILITY_ADDRESS` | Optional. Overrides the contract address in `src/lib/StellarContracts/deployments.ts`. |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_STORAGE_BUCKET` | Supabase Storage (public bucket for images such as farm logos). |
| `SUPABASE_DOCUMENTS_BUCKET` | Private bucket for batch documents (default `batch-documents`; created on the first upload if missing). Files are served only through the API. |
| `DOCUMENTS_DIR` | Development only: without Supabase, documents are kept in this folder (default `uploads/documents`, ignored by git). In production the backend refuses to store documents without Supabase. |
| `TELEGRAM_*` | Only for our own bot, which is no longer used. |

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Server with auto-reload. |
| `npm test` | API tests (see [Tests](#tests)). |
| `npm run typecheck` | Type-checks `src`, `scripts` and `test`. |
| `npm run sow:evidence -- KK ID001 --out ../docs/sow-evidence.md` | The whole flow on testnet, writing the transactions to hand in (see [VoiceLedger integration](#voiceledger-integration)). |
| `npm run build` / `npm start` | Compiles to `dist/` and runs it. There is also a `dockerfile`. |
| `npm run prisma:migrate` | Creates a new migration in development. |
| `npm run prisma:studio` | Database browser. |
| `npm run db:seed` | Loads organizations and centers. Safe to run more than once. |
| `npm run admin:grant -- G…` | Grants admin rights. |
| `npm run chain:sync-roles` | Writes the roles stored in the database to the current contract (after a redeploy). |
| `npm run voiceledger:send -- <type> '<data>'` | Sends a signed event exactly as VoiceLedger's bot would (testing and demos). |
| `npm run voiceledger:deliveries -- KK ID001` | Whole delivery flow on testnet (see [VoiceLedger integration](#voiceledger-integration)). |
| `npm run batch:stages -- "<batch number>"` | Takes a `RECEIVED` batch through every stage with fresh test staff, checks the rejections (wrong role, other cooperative, skipped or repeated stage), attaches two documents, then checks "Verified on Stellar", the CSV and the `batch.updated` webhooks. Testnet. |

## Endpoints

All under `/api`.

| Method and route | Who | What it does |
|---|---|---|
| `POST /auth/nonce` | anyone | Requests the message to sign. |
| `POST /auth/register_wallet` | anyone | Verifies the signature and starts a session. If the user has their own wallet and its Stellar account does not exist, Friendbot creates it (testnet only; the backend does not spend its own balance). |
| `POST /auth/refresh` | session | Renews the access token. |
| `POST /auth/logout` | session | Closes the session of the access token used. |
| `GET /auth/me` | session | Current user with their role, organization and center. |
| `GET /auth/sessions`, `DELETE /auth/sessions[/:sessionId]` | session | Open sessions. A user can only revoke their own. |
| `GET /organizations` | session | Cooperatives and union, with their collection centers. |
| `GET /users`, `DELETE /users/:userId` | admin | Users, filterable by role and organization. |
| `PATCH /users` | session | Edits the user's own profile (name, email). |
| `PATCH /users/:userId/admin` | admin | Grants or removes admin rights. |
| `PUT /admin/users/:userId/role` | admin | Assigns a role: writes it to the contract, then to the database. |
| `DELETE /admin/users/:userId/role` | admin | Removes the role from the contract and the database. |
| `GET /admin/farmers` | admin | Farmers with filters and counts per status. |
| `POST /admin/farmers/import` | admin | Imports a cooperative's list (CSV as text). |
| `GET /notifications?lang=` | session | The user's notifications in `en`, `es`, `om` or `am`. |
| `PATCH /notifications` | session | Marks notifications as read. |
| `POST /notifications` | admin | Creates a notification. |
| `GET /wallet` | session | The user's Stellar account: whether it exists, XLM balance and funding transaction. |
| `POST /wallet/fund` | session | Sends testnet XLM to the user's account, once. The account must exist (`409 ACCOUNT_NOT_DEPLOYED`). |
| `GET /batches` | session | Every batch (pseudonymous data, already public on Stellar), newest first, with counts per stage. Filters: `stage`, `collection_center_id`, `organization_id`, `search`, and `for_me=true` (the batches the viewer's role moves forward now). |
| `GET /batches/export.csv` | session | The batches (same filters) as CSV: one row per batch with the date and transaction of each step. Pseudonymous IDs only. |
| `GET /batches/summary` | session | The pilot at a glance: farmers linked, batches per stage, kg received, per cooperative, and the latest on-chain steps. |
| `GET /batches/:id` | session | A batch with its history and documents; each step says whether its stored record still matches the hash on chain. Also `nextStages` (where the viewer can move it now) and `canAttach`. |
| `GET /batches/:id/verify` | session | "Verified on Stellar": reads the batch from the contract and checks every stored step (record hash, stage, signer), every attached document and the current stage. |
| `POST /batches/:id/stage/prepare` | Industry Manager, Store Keeper, Export Manager | Step 1 of a stage change: returns the `advance_stage` transaction to sign. Body: `stage`, optional `weight_kg` and `notes`. Same rules as the contract: role per stage, own cooperative (any for the Export Manager), only forward, Fermentation optional. |
| `POST /batches/:id/stage` | same | Step 2: the same body plus `signed_xdr`. Exactly once, like the reception; VoiceLedger gets `batch.updated`. |
| `POST /batches/:id/documents` | any role of the batch's cooperative, Export Manager | Uploads a file (multipart: `file`, `kind` = `receipt`, `certificate`, `quality`, `sale` or `other`; PDF, image, CSV, Excel or Word; 10 MB). Stored, not attached yet. |
| `POST /batches/:id/documents/:documentId/prepare` | the uploader | The `attach_document` transaction (the file's SHA-256) to sign. |
| `POST /batches/:id/documents/:documentId/attach` | the uploader | The signed transaction; the document is attached once it is confirmed. |
| `GET /batches/:id/documents/:documentId/file` | staff, admin | The file. Its SHA-256 is checked against the stored one before it is served. |
| `POST /batches/:id/reception/prepare` | Collector | Step 1 of weight and receipt: returns the `record_reception` transaction to sign. Body: `weight_kg`, `receipt_sha256`, `notes`. |
| `POST /batches/:id/reception` | Collector | Step 2: the same body plus `signed_xdr`. Checks it is exactly the prepared call, sends it with fee-bump and moves the batch to `RECEIVED`. A batch the farmer confirmed takes only the confirmed weight (`WEIGHT_MISMATCH` otherwise). |
| `GET /deliveries/farmers` | Collector | Farmers of their cooperative for the delivery form, with whether they linked the bot and consented. `search` filters by name or ID. |
| `GET /deliveries` | Collector, admin | The cooperative's latest recorded deliveries and the farmer's answer (`status`). |
| `POST /deliveries` | Collector | Records a delivery (`farmer_id`, `weight_kg`, optional `collection_center_id`, `delivered_at`). Nothing goes on chain: the farmer is asked to confirm it in the bot. |
| `POST /deliveries/:id/cancel` | Collector | Withdraws a delivery still waiting for the farmer. |
| `POST /integrations/voiceledger/events` | VoiceLedger (HMAC) | One event from the farmers' bot. |
| `GET /integrations/voiceledger/events/:eventId` | VoiceLedger (HMAC) | Status of an event. |
| `GET /config/stellar` | anyone | Network, passphrase, contract address and faucet address. |
| `GET /health` | anyone | Service status. |

## VoiceLedger integration

Farmers do not use the web app: they talk to a **Telegram voice bot built and run by VoiceLedger**. VoiceLedger turns what the farmer says into JSON and sends it to us. The full contract with VoiceLedger (headers, envelope, events, errors) is in [`docs/voiceledger-integration.md`](../docs/voiceledger-integration.md). The backend:

1. verifies the message's HMAC signature and timestamp, and discards duplicates by `event_id`;
2. validates the data, for example that the farmer's ID is on their cooperative's list or that the GPS point falls inside Gomma;
3. stores the full record off chain;
4. signs the on-chain action with the **farmer-agent wallet**, a backend account dedicated to that alone, because farmers have no wallet;
5. replies with the result and the transaction link, so the bot can show it to the farmer.

| Event | On-chain action (v1 contract) | Status |
|---|---|---|
| `farmer.linked` | `register_farmer` | Implemented |
| `farmer.consent` | `record_consent` (only for an acceptance with every declaration) | Implemented |
| `farmer.profile` | `set_profile`; every edit is a new version with its own hash | Implemented |
| `delivery.confirmation` | The farmer's answer to a delivery the Collector recorded. A yes runs `create_batch`; we generate the batch number `DD-MM-YYYY <farmer_ref>` (`/2`, `/3`… for more deliveries that day) | Implemented |
| `delivery.created` | `create_batch` for a delivery the farmer reported in the bot. Not part of the pilot's flow; kept for the simulator and as a fallback | Implemented |

**Deliveries.** In the pilot the Collector records each delivery in the web app (`POST /deliveries`). We notify VoiceLedger (`delivery.proposed`), the bot asks the farmer, and only their confirmation (`delivery.confirmation`) creates the batch on chain, signed by the farmer agent. A rejected, cancelled or expired (48 h) delivery records nothing. Then the Collector signs the weight the farmer confirmed (`record_reception`).

**Webhooks to VoiceLedger.** `delivery.proposed`, `delivery.proposal_closed` and `batch.updated` go through an outbox (`webhook_notifications`): they are enqueued in the same transaction as the change, and a worker in the API process (`src/services/app/IntegrationWorker.ts`, every 15 s) sends them signed with `VOICELEDGER_NOTIFY_SECRET` to `VOICELEDGER_NOTIFY_URL` and retries for 24 hours. The same worker expires unanswered deliveries. Without a URL the notifications stay queued. VoiceLedger reads a farmer's batches with the signed `GET /integrations/voiceledger/farmers/:farmerRef/batches`.

Retries with the same `event_id` get the stored answer and never write on chain twice; the same `event_id` with different content is rejected. Every farmer-agent write stores its transaction hash before sending it, so an interrupted write is reconciled with the network instead of being sent again (`src/services/onchain/ensureOnChain.ts`). The hashes on chain are SHA-256 of the canonical JSON of the off-chain record (`src/utils/canonicalJson.ts`), so anyone with the record can recompute them.

Pilot settings still being confirmed (consent texts, the fachasa → hectare factor, the pilot area for GPS checks) live in `src/config/pilot.ts`, with `FACHASA_TO_HECTARES` and `FARM_AREA_BBOX` as overrides.

**SOW evidence.** `npm run sow:evidence -- KK ID001 --out ../docs/sow-evidence.md` runs the pilot's whole flow on testnet and writes the transactions to hand in ([last run](../docs/sow-evidence.md)), grouped by SOW deliverable: the faucet transactions of real Cavos logins (read from the database); a farmer creates a batch (linked, consent and profile through the VoiceLedger API, then the Collector records the delivery and the farmer confirms it); a Collector records weight and receipt (prepared by the backend, signed with the Collector's key, checked and sent with fee-bump, the same path the web app uses with Cavos); two unauthorized attempts sent without simulation, so the contract rejects them on chain (`#4 WRONG_ORGANIZATION`, `#13 RECEPTION_ALREADY_RECORDED`); and every later stage by its role, two documents, "Verified on Stellar" and the CSV. It needs the backend running on the same database and creates five throwaway staff accounts per run.

**Simulator.** With the backend running, `npm run voiceledger:demo -- KK ID001` runs a farmer's whole journey (link → consent → profile → delivery → retry) through the signed API and prints the Stellar Expert link of each step. `npm run voiceledger:send` sends a single event. `npm run voiceledger:deliveries -- KK ID001` tests the whole delivery flow on testnet (a Collector records, the farmer confirms, rejects or the Collector cancels, the weight is signed, the bot reads the batches), with a local fake of VoiceLedger's webhook that checks every signature; start the backend with launch config `backend-local-db`, which points the webhooks at it. The OpenAPI description is [`docs/voiceledger-openapi.yaml`](../docs/voiceledger-openapi.yaml).

**Our own bot (`src/bot/`)** is a week-0 prototype from before VoiceLedger took over the bot. It validates the farmer's ID against the list. It is no longer used: it stays off while `TELEGRAM_BOT_TOKEN` is empty.

## Tests

`npm test` runs the API against a real Postgres, with every Stellar call replaced by a fake (`test/setup.ts`), so it needs no network or keys:

- **Permissions** (`test/permissions.test.ts`): every pilot role, an anonymous visitor and an admin against every protected endpoint; the cooperative rules (another cooperative's Collector or Industry Manager, a skipped or reversed stage, a second weight); sessions that are logged out or lose admin rights.
- **VoiceLedger** (`test/voiceledger.test.ts`): missing, wrong or stale signatures and a body changed after signing; an ID not on the cooperative's list; a repeated event that must not write on chain twice; consent and profile before the link.

The tests use the database in `TEST_DATABASE_URL` (default `postgresql://postgres@127.0.0.1:55432/traceability_test`) and refuse any database whose name does not end in `_test`. They apply pending migrations and the seed, and never delete anything: every test creates its own data. With the Docker database above, create it once:

```bash
docker exec cofiblocks-traceability-db createdb -U postgres traceability_test
```

CI runs them on every push with the contract tests (`.github/workflows/ci.yml`).

## What is missing

By sprint week (details in the [plan](../docs/implementation-plan.md)):

- **Staging:** being deployed. Hosting the web app and the API as subdomains of `cofiblocks.com` keeps the cookies working without the cross-domain setup (review finding R6).
- The farmers CSV for staff (optional in the plan) and photos per stage (a document can be attached instead).
