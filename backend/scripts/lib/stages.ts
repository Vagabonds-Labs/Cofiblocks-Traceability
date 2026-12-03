/**
 * Staff actions after the reception, signed with the test staff's own keys
 * the way the web app signs them with Cavos: advance a stage and attach a
 * document. Shared by `stage-flow.ts` and `sow-evidence.ts`.
 */
import { randomBytes } from 'crypto';
import { BatchStage } from '@prisma/client';
import { Keypair, Transaction, TransactionBuilder } from '@stellar/stellar-sdk';

import { ContractFactory } from '@/lib/StellarContracts';
import type { PreparedTransaction } from '@/lib/StellarContracts/types/transactions';
import * as DocumentsService from '@/services/app/DocumentsService';
import * as StagesService from '@/services/app/StagesService';

import type { createStaff } from './staff';

const client = new ContractFactory().getClient();

export type Staff = Awaited<ReturnType<typeof createStaff>>;

/** Signs a prepared transaction with a test key, as the wallet would. */
export function sign(prepared: PreparedTransaction, keypair: Keypair): string {
  const tx = TransactionBuilder.fromXDR(prepared.xdr, client.networkPassphrase) as Transaction;
  tx.sign(keypair);
  return tx.toXDR();
}

/** Prepares, signs and submits one stage. */
export async function advance(staff: Staff, batchId: string, stage: BatchStage, extra: { weightKg?: number; notes?: string } = {}) {
  const input = { batchId, stage, weightKg: extra.weightKg ?? null, notes: extra.notes ?? `${stage} (script)` };
  const { prepared } = await StagesService.prepareStage(staff.user.id, input);
  const signed = sign(prepared, staff.keypair);
  const step = await StagesService.submitStage(staff.user.id, input, signed);
  return { input, signed, step };
}

/** Uploads a small PDF, then prepares, signs and submits `attach_document`. */
export async function attach(staff: Staff, batchId: string, name: string, kind: DocumentsService.DocumentKind) {
  const buffer = Buffer.concat([Buffer.from(`%PDF-1.4\n% ${name}\n`), randomBytes(64)]);
  const file = { buffer, originalname: name, mimetype: 'application/pdf', size: buffer.length };
  const uploaded = await DocumentsService.upload(staff.user.id, batchId, file, kind);
  const prepared = await DocumentsService.prepareAttach(staff.user.id, batchId, uploaded.id);
  const document = await DocumentsService.submitAttach(staff.user.id, batchId, uploaded.id, sign(prepared, staff.keypair));
  return { file, document };
}
