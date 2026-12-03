/**
 * Shared pieces of the API tests: the app, users with a role and a session,
 * pilot data, and requests signed like VoiceLedger's bot.
 */
import { randomUUID } from 'crypto';
import { BatchStage, StaffRole } from '@prisma/client';
import { Keypair } from '@stellar/stellar-sdk';
import request from 'supertest';

import { createApp } from '@/app';
import { prisma } from '@/lib/prisma';
import { errorHandlerMiddleware } from '@/middleware/errorHandler';
import { signVoiceLedgerPayload } from '@/middleware/voiceLedgerSignature';
import * as AuthService from '@/services/app/AuthService';

import { VOICELEDGER_TEST_SECRET } from './env';

export const app = createApp();
app.use(errorHandlerMiddleware);

export const api = () => request(app);

export interface TestUser {
  id: string;
  token: string;
  role: StaffRole | null;
}

/**
 * A user with a session. `coop` is the cooperative code (the Export Manager
 * always belongs to the union); a Collector gets the cooperative's first
 * collection center.
 */
export async function makeUser(opts: { role?: StaffRole; coop?: string; admin?: boolean } = {}): Promise<TestUser> {
  const role = opts.role ?? null;
  const org = role
    ? await prisma.organization.findUniqueOrThrow({
        where: { code: role === StaffRole.EXPORT_MANAGER ? 'UNION' : (opts.coop ?? 'KK') },
        include: { collectionCenters: { orderBy: { chainId: 'asc' } } },
      })
    : null;
  const user = await prisma.user.create({
    data: {
      name: `Test ${role ?? (opts.admin ? 'admin' : 'no role')}`,
      walletAddress: Keypair.random().publicKey(),
      walletProvider: 'test',
      isAdmin: !!opts.admin,
      role,
      organizationId: org?.id ?? null,
      collectionCenterId: role === StaffRole.COLLECTOR ? org!.collectionCenters[0].id : null,
    },
    include: { organization: true, collectionCenter: true },
  });
  const { tokens } = await AuthService.createSession(user);
  return { id: user.id, token: tokens.accessToken, role };
}

export const bearer = (user: TestUser) => ({ Authorization: `Bearer ${user.token}` });

/** A farmer on the cooperative's list, not linked yet. */
export async function makeFarmer(coop = 'KK', coopFarmerId = `T${randomUUID().slice(0, 8).toUpperCase()}`) {
  const org = await prisma.organization.findUniqueOrThrow({ where: { code: coop } });
  return prisma.farmer.create({ data: { organizationId: org.id, coopFarmerId, fullName: 'Test farmer' } });
}

/** A batch of the cooperative at `stage`, as if it were already on chain. */
export async function makeBatch(coop = 'KK', stage: BatchStage = BatchStage.DELIVERED) {
  const farmer = await makeFarmer(coop);
  const org = await prisma.organization.findUniqueOrThrow({
    where: { code: coop },
    include: { collectionCenters: { orderBy: { chainId: 'asc' } } },
  });
  return prisma.batch.create({
    data: {
      number: `01-12-2026 ${coop}-${farmer.coopFarmerId}`,
      farmerId: farmer.id,
      organizationId: org.id,
      collectionCenterId: org.collectionCenters[0].id,
      stage,
      deliveredAt: new Date(),
      dataHash: '00'.repeat(32),
      createTx: 'ab'.repeat(32),
      createdOnChainAt: new Date(),
      // Past the delivery, the weight was recorded.
      ...(stage !== BatchStage.DELIVERED && { weightGrams: 10_000n, receivedAt: new Date(), receptionTx: 'cd'.repeat(32) }),
    },
  });
}

/** A VoiceLedger request, signed as the bot signs it (or with `secret`). */
export function voiceLedgerEvent(
  type: string,
  data: Record<string, unknown>,
  opts: { eventId?: string; secret?: string; timestamp?: number } = {}
) {
  const path = '/api/integrations/voiceledger/events';
  const body = JSON.stringify({
    event_id: opts.eventId ?? randomUUID(),
    type,
    occurred_at: new Date().toISOString(),
    data,
  });
  const timestamp = String(opts.timestamp ?? Math.floor(Date.now() / 1000));
  return api()
    .post(path)
    .set('Content-Type', 'application/json')
    .set('X-VoiceLedger-Timestamp', timestamp)
    .set('X-VoiceLedger-Signature', signVoiceLedgerPayload(opts.secret ?? VOICELEDGER_TEST_SECRET, timestamp, 'POST', path, body))
    .send(body);
}
