/**
 * SOW evidence for the three deliverables, end to end on Stellar Testnet, with
 * the pilot's real flow. It writes the list of transactions to hand in.
 *
 *   npm run sow:evidence -- KK ID001 [--center Kirkir] [--other-coop DM] [--out ../docs/sow-evidence.md]
 *
 * Setup: fresh test staff, with their roles granted on chain (Collector of
 * the batch's cooperative and of another one, Industry Manager, Store Keeper
 * and the union's Export Manager).
 *
 * 1. Auth and invisible wallets: the faucet transactions that funded Cavos
 *    wallets after a real email or Telegram login, read from the database
 *    (a Cavos login cannot be scripted).
 * 2. Role-based contracts:
 *    1. A farmer creates a batch: the farmer is linked, consents and sends
 *       their farm profile through the VoiceLedger integration API (signed as
 *       the bot signs it); the Collector records the delivery and the farmer
 *       confirms it, which creates the batch with the farmer-agent wallet.
 *       The same answer again changes nothing.
 *    2. A Collector adds an authorized event: `record_reception` (weight and
 *       receipt), prepared by the backend, signed with the Collector's own
 *       key and sent with the backend's fee-bump, the path the web app uses
 *       with Cavos `signXdr`.
 *    3. Unauthorized attempts rejected by the contract, sent without
 *       simulating so they land as failed transactions with the contract's
 *       error: a Collector of another cooperative records the weight
 *       (WRONG_ORGANIZATION, #4), and the batch's Collector records it twice
 *       (RECEPTION_ALREADY_RECORDED, #13). The backend API refuses both first.
 * 3. UI for state tracking and export: each role advances its stages up to
 *    Sold, two documents are attached, the history is verified against the
 *    contract and the batch is exported to CSV (the same services the web app
 *    calls).
 *
 * Needs the backend running (API_URL, default http://localhost:4000) on the
 * same database as this script (DATABASE_URL), VOICELEDGER_WEBHOOK_SECRET, and
 * the farmer on the cooperative's list. Creates five throwaway staff accounts
 * (Friendbot) and users named "SOW evidence …" on every run.
 */
import 'dotenv/config';
import { createHash } from 'crypto';
import { writeFileSync } from 'fs';
import { StaffRole } from '@prisma/client';
import { Transaction, TransactionBuilder } from '@stellar/stellar-sdk';

import { ContractFactory } from '@/lib/StellarContracts';
import { addressVal, bytes32Val, stringVal, u64Val } from '@/lib/StellarContracts/utils/scval';
import { prisma } from '@/lib/prisma';
import * as BatchesService from '@/services/app/BatchesService';
import * as DeliveryProposalsService from '@/services/app/DeliveryProposalsService';
import * as ReceptionService from '@/services/app/ReceptionService';
import { getExplorerBaseURL } from '@/services/onchain/OnChainEnvService';

import { advance, attach } from './lib/stages';
import { createCollector, createStaff } from './lib/staff';
import { expectRejected, footprintOf, sendUnsimulated, sorobanDataOf } from './lib/unsimulated';
import { confirmationData, linkAndConsent, sendOk, sendProfile } from './lib/voiceledger';

const contracts = new ContractFactory();
const client = contracts.getClient();
const explorer = (hash: string) => `${getExplorerBaseURL()}/tx/${hash}`;

function option(name: string, fallback: string): string {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : process.argv[index + 1];
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`✗ ${message}`);
  console.log(`  ✓ ${message}`);
}

/** Sections of the evidence, in the order they are written out. */
const SECTIONS = {
  setup: 'Setup: test staff with their roles on chain',
  d1: 'Deliverable 1 · Invisible wallets funded by the faucet',
  d2a: 'Deliverable 2 · Proof 1: a farmer creates a batch',
  d2b: 'Deliverable 2 · Proof 2: a Collector adds an authorized event',
  d2c: 'Deliverable 2 · Proof 3: unauthorized attempts rejected by the contract',
  d3: 'Deliverable 3 · Each role advances the batch and attaches documents',
} as const;
type Section = keyof typeof SECTIONS;

interface EvidenceRow {
  section: Section;
  step: string;
  signer: string;
  rejected: boolean;
  hash: string;
}
const rows: EvidenceRow[] = [];

function record(section: Section, step: string, signer: string, hash: string, rejected = false) {
  rows.push({ section, step, signer, rejected, hash });
  console.log(`  ${rejected ? '✗ (expected)' : '✓'} ${step}`);
  console.log(`    ${explorer(hash)}`);
}

const short = (address: string) => `${address.slice(0, 6)}…`;

async function main() {
  const [coopArg, farmerArg] = process.argv.slice(2).filter((arg, i, all) => !arg.startsWith('--') && !all[i - 1]?.startsWith('--'));
  if (!coopArg || !farmerArg) {
    console.error('Usage: npm run sow:evidence -- <COOP_CODE> <FARMER_ID> [--center <name>] [--other-coop <code>] [--out <file.md>]');
    process.exit(1);
  }
  const coopCode = coopArg.toUpperCase();
  const farmerId = farmerArg.toUpperCase();
  const centerName = option('--center', 'Kirkir');
  const otherCoop = option('--other-coop', coopCode === 'DM' ? 'KK' : 'DM').toUpperCase();
  const contractId = contracts.getTraceabilityService().contractAddress;
  console.log(`Contract ${contractId} on ${client.network}\n`);

  // ── setup ────────────────────────────────────────────────────────────────
  console.log('Setup: test staff (roles granted on chain by the admin)');
  const collector = await createCollector(coopCode, centerName, 'SOW evidence collector');
  const outsider = await createCollector(otherCoop, null, 'SOW evidence collector');
  const industry = await createStaff(StaffRole.INDUSTRY_MANAGER, coopCode, 'SOW evidence');
  const store = await createStaff(StaffRole.STORE_KEEPER, coopCode, 'SOW evidence');
  const exporter = await createStaff(StaffRole.EXPORT_MANAGER, coopCode, 'SOW evidence');
  for (const s of [
    { label: `Collector → ${coopCode}`, address: collector.keypair.publicKey(), tx: collector.roleTx },
    { label: `Collector → ${otherCoop}`, address: outsider.keypair.publicKey(), tx: outsider.roleTx },
    { label: `Industry Manager → ${coopCode}`, address: industry.keypair.publicKey(), tx: industry.roleTx },
    { label: `Store Keeper → ${coopCode}`, address: store.keypair.publicKey(), tx: store.roleTx },
    { label: `Export Manager → ${exporter.org.code}`, address: exporter.keypair.publicKey(), tx: exporter.roleTx },
  ]) {
    record('setup', `grant_role ${s.label} (${short(s.address)})`, 'Admin', s.tx);
  }

  // ── 1. invisible wallets ─────────────────────────────────────────────────
  console.log('\n1. Invisible wallets funded by the faucet (real Cavos logins)');
  const funded = await prisma.user.findMany({
    where: { loginMethod: { in: ['email', 'telegram'] }, fundedAt: { not: null }, fundTx: { not: null } },
    orderBy: { fundedAt: 'desc' },
    take: 3,
  });
  for (const user of funded) {
    record('d1', `Faucet funds the Cavos wallet ${short(user.walletAddress ?? '')} (${user.loginMethod} login)`, 'Faucet', user.fundTx!);
  }
  if (funded.length === 0) console.log('  (no Cavos wallet funded in this database yet: sign in once with email on staging)');

  // ── 2.1 a farmer creates a batch ─────────────────────────────────────────
  console.log('\n2.1 A farmer creates a batch (VoiceLedger integration API, farmer-agent wallet)');
  const { farmerRef, linked, consent } = await linkAndConsent({ coopCode, farmerId });
  record('d2a', `register_farmer ${farmerRef}${linked.result.already_linked ? ' (linked earlier)' : ''}`, 'Farmer agent', String(linked.result.tx_hash));
  record('d2a', 'record_consent (EUDR)', 'Farmer agent', String(consent.result.tx_hash));
  const profile = await sendProfile(farmerRef);
  record('d2a', `set_profile v${profile.result.profile_version}`, 'Farmer agent', String(profile.result.tx_hash));

  const weightKg = 44.75;
  const farmer = await prisma.farmer.findFirstOrThrow({ where: { coopFarmerId: farmerId, organization: { code: coopCode } } });
  const proposal = await DeliveryProposalsService.propose(collector.user.id, { farmerId: farmer.id, weightKg });
  console.log(`  ✓ The Collector recorded ${weightKg} kg at ${proposal.collectionCenter.name}; the bot asks the farmer`);
  const yes = await sendOk('delivery.confirmation', confirmationData(proposal.id, farmerRef, true));
  const batchId = String(yes.result.batch_id);
  record('d2a', `create_batch "${batchId}" (the farmer confirms the delivery)`, 'Farmer agent', String(yes.result.tx_hash));
  const again = await sendOk('delivery.confirmation', confirmationData(proposal.id, farmerRef, true));
  check(again.result.tx_hash === yes.result.tx_hash, 'The same answer again: same batch, nothing new on chain');

  // The reception both the real Collector and the outsider build on.
  const receipt = Buffer.from(`Receipt for ${batchId}: ${weightKg} kg, ${new Date().toISOString()}`);
  const input = {
    batchNumber: batchId,
    weightKg,
    receiptSha256: createHash('sha256').update(receipt).digest('hex'),
    notes: 'SOW evidence',
  };
  const { prepared } = await ReceptionService.prepareReception(collector.user.id, input);
  const preparedTx = TransactionBuilder.fromXDR(prepared.xdr, client.networkPassphrase) as Transaction;
  const baseData = sorobanDataOf(preparedTx);
  const preparedArgs = [
    addressVal(collector.keypair.publicKey()),
    stringVal(batchId),
    u64Val(BigInt(Math.round(weightKg * 1000))),
    bytes32Val(input.receiptSha256),
  ];

  // ── 2.3a another cooperative's Collector, before the real reception ──────
  console.log('\n2.3 Unauthorized attempts, sent to the contract without simulation');
  try {
    await ReceptionService.prepareReception(outsider.user.id, input);
    throw new Error('The backend accepted a Collector from another cooperative');
  } catch (error) {
    check((error as { code?: string }).code === 'WRONG_ORGANIZATION', 'The backend API refuses it first: WRONG_ORGANIZATION');
  }
  const outsiderArgs = [addressVal(outsider.keypair.publicKey()), ...preparedArgs.slice(1), bytes32Val('00'.repeat(32))];
  const wrongOrg = await sendUnsimulated(
    outsider.keypair,
    'record_reception',
    outsiderArgs,
    baseData,
    await footprintOf('get_member', [addressVal(outsider.keypair.publicKey())])
  );
  expectRejected(wrongOrg, 4);
  record(
    'd2c',
    `record_reception by a ${otherCoop} Collector on a ${coopCode} batch → Error(Contract, #4) WRONG_ORGANIZATION`,
    `Collector ${otherCoop}`,
    wrongOrg.hash,
    true
  );

  // ── 2.2 the batch's Collector records weight and receipt ─────────────────
  console.log('\n2.2 A Collector adds an authorized event (own wallet, backend fee-bump)');
  preparedTx.sign(collector.keypair);
  const reception = await ReceptionService.submitReception(collector.user.id, input, preparedTx.toXDR());
  record('d2b', `record_reception "${batchId}": ${weightKg} kg + receipt hash`, `Collector ${coopCode}`, reception.tx_hash);
  const resent = await ReceptionService.submitReception(collector.user.id, input, preparedTx.toXDR());
  check(resent.tx_hash === reception.tx_hash, 'The same signed transaction again: same result, nothing new on chain');

  // ── 2.3b second reception of the same batch ──────────────────────────────
  console.log('\n2.3 Unauthorized attempts (continued)');
  const twice = await sendUnsimulated(collector.keypair, 'record_reception', [...preparedArgs, bytes32Val('11'.repeat(32))], baseData);
  expectRejected(twice, 13);
  record(
    'd2c',
    `record_reception a second time on "${batchId}" → Error(Contract, #13) RECEPTION_ALREADY_RECORDED`,
    `Collector ${coopCode}`,
    twice.hash,
    true
  );

  // ── 3. each role advances the batch and attaches documents ───────────────
  console.log('\n3. Each role advances the batch, attaches documents; history and CSV');
  const steps = [
    { staff: industry, stage: 'WASHING' as const, label: 'Industry Manager' },
    { staff: industry, stage: 'DRYING' as const, label: 'Industry Manager', weightKg: 18.4 },
    { staff: store, stage: 'STORAGE' as const, label: 'Store Keeper' },
    { staff: store, stage: 'IN_TRANSPORT_TO_UNION' as const, label: 'Store Keeper' },
    { staff: exporter, stage: 'PREPARED_WITH_EXPORTABLE_BAG' as const, label: 'Export Manager', weightKg: 18 },
    { staff: exporter, stage: 'SOLD' as const, label: 'Export Manager' },
  ];
  const batch = await prisma.batch.findUniqueOrThrow({ where: { number: batchId } });
  for (const s of steps) {
    const { step } = await advance(s.staff, batch.id, s.stage, { weightKg: s.weightKg, notes: `${s.stage} (SOW evidence)` });
    record('d3', `advance_stage → ${s.stage}`, s.label, step.tx_hash);
  }
  const quality = await attach(industry, batch.id, 'washing-report.pdf', 'quality');
  record('d3', `attach_document washing-report.pdf (${quality.document.sha256.slice(0, 10)}…)`, 'Industry Manager', quality.document.txHash!);
  const sale = await attach(exporter, batch.id, 'sale-contract.pdf', 'sale');
  record('d3', `attach_document sale-contract.pdf (${sale.document.sha256.slice(0, 10)}…)`, 'Export Manager', sale.document.txHash!);

  const viewer = { userId: store.user.id, isAdmin: false };
  const verification = await BatchesService.verifyBatch(viewer, batch.id);
  check(
    verification.verified,
    `Verified on Stellar: ${verification.steps.length} steps and ${verification.documents.length} documents match the contract`
  );
  const csv = await BatchesService.exportBatchesCsv(viewer, { search: batchId });
  const [header, row] = csv.trim().split('\r\n');
  const values = row.split(',');
  check(values[header.split(',').indexOf('stage')] === 'SOLD', 'CSV export: one row with every step and its transaction');

  const onChain = await contracts.getTraceabilityService().getBatch(batchId);
  console.log(`\nOn chain now: "${onChain.id}" is ${onChain.stage}, history ${onChain.history.map((h) => h.stage).join(' → ')}`);

  const out = process.argv.includes('--out') ? option('--out', '') : '';
  if (out) {
    writeFileSync(out, evidenceMarkdown({ contractId, batchId, farmerRef, verification, stage: String(onChain.stage), funded: funded.length }));
    console.log(`\nEvidence written to ${out}`);
  }
  await prisma.$disconnect();
}

function evidenceMarkdown(info: {
  contractId: string;
  batchId: string;
  farmerRef: string;
  verification: { steps: unknown[]; documents: unknown[] };
  stage: string;
  funded: number;
}): string {
  const lines = [
    `# SOW evidence (${new Date().toISOString().slice(0, 10)})`,
    '',
    `Contract: [\`${info.contractId}\`](${getExplorerBaseURL()}/contract/${info.contractId}) on Stellar ${client.network}.`,
    `Batch: \`${info.batchId}\` (farmer \`${info.farmerRef}\`), final stage on chain ${info.stage}. "Verified on Stellar": ${info.verification.steps.length} steps and ${info.verification.documents.length} documents match the contract.`,
    '',
  ];
  for (const [section, title] of Object.entries(SECTIONS) as [Section, string][]) {
    const sectionRows = rows.filter((r) => r.section === section);
    lines.push(`## ${title}`, '');
    if (sectionRows.length === 0) {
      lines.push(section === 'd1' && info.funded === 0 ? '_No Cavos wallet was funded in this database yet._' : '_None._', '');
      continue;
    }
    lines.push('| Call | Signed by | Result | Transaction |', '|---|---|---|---|');
    for (const r of sectionRows) {
      lines.push(
        `| ${r.step.replace(/\|/g, '\\|')} | ${r.signer} | ${r.rejected ? 'Rejected by the contract' : 'Succeeded'} | [${r.hash.slice(0, 10)}…](${explorer(r.hash)}) |`
      );
    }
    lines.push('');
  }
  lines.push(
    '## How it was produced',
    '',
    '`npm run sow:evidence` (backend), against Stellar testnet. Farmer steps go through the VoiceLedger integration API, signed like the VoiceLedger bot, and the farmer-agent wallet signs them on chain. Staff sign with their own wallet, the way the web app signs with Cavos, and the backend pays the fee (fee-bump). The rejected attempts were sent without simulation, so the contract itself rejects them on chain; the backend API refuses them first. The contract tests (`cargo test` in `contracts/`) and the API permission tests (`npm test` in `backend/`) run in CI.',
    ''
  );
  return lines.join('\n');
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
