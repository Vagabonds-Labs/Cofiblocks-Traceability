/**
 * The pilot summary on the landing page: public, with the kg received and
 * sold.
 */
import { BatchStage } from '@prisma/client';
import { randomUUID } from 'crypto';
import { describe, expect, it } from 'vitest';

import { prisma } from '@/lib/prisma';

import { api, makeBatch } from './helpers';

async function summary() {
  const res = await api().get('/api/batches/summary');
  expect(res.status).toBe(200);
  return res.body.data.summary as {
    soldKg: number;
    cooperatives: { code: string; soldKg: number }[];
  };
}

describe('GET /api/batches/summary', () => {
  it('is public and counts a sold batch by its latest stage weight', async () => {
    const before = await summary();
    const kkBefore = before.cooperatives.find((c) => c.code === 'KK')!.soldKg;

    // Received at 10 kg (makeBatch), dried down to 8.5 kg, then sold.
    const dried = await makeBatch('KK', BatchStage.SOLD);
    for (const [stage, data] of [
      [BatchStage.DRYING, { weight_kg: 8.5 }],
      [BatchStage.SOLD, { notes: 'Sold' }],
    ] as const) {
      await prisma.batchEvent.create({
        data: { batchId: dried.id, stage, actorAddress: 'G'.repeat(56), data, dataHash: '00'.repeat(32), txHash: randomUUID() },
      });
    }
    // No stage weight: the reception weight counts.
    await makeBatch('KK', BatchStage.SOLD);
    // Not sold yet: not counted.
    await makeBatch('KK', BatchStage.IN_TRANSPORT_TO_UNION);

    const after = await summary();
    expect(after.soldKg - before.soldKg).toBeCloseTo(18.5);
    expect(after.cooperatives.find((c) => c.code === 'KK')!.soldKg - kkBefore).toBeCloseTo(18.5);
  });
});
