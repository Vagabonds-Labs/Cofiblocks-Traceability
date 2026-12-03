/**
 * Who can call what: every pilot role against every protected endpoint, and
 * the cooperative rules the contract also enforces (the backend refuses
 * these calls before anything reaches the chain).
 */
import { randomUUID } from 'crypto';
import { BatchStage, StaffRole } from '@prisma/client';
import { beforeAll, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/prisma';

import { api, bearer, makeBatch, makeFarmer, makeUser, type TestUser } from './helpers';

const PERSONAS = [
  'anonymous',
  'no role',
  'COLLECTOR',
  'INDUSTRY_MANAGER',
  'STORE_KEEPER',
  'EXPORT_MANAGER',
  'COMMITTEE_MEMBER',
  'admin',
] as const;
type Persona = (typeof PERSONAS)[number];

const STAFF = ['COLLECTOR', 'INDUSTRY_MANAGER', 'STORE_KEEPER', 'EXPORT_MANAGER', 'COMMITTEE_MEMBER'] as const;
const SIGNED_IN = PERSONAS.filter((p) => p !== 'anonymous');

const users = {} as Record<Exclude<Persona, 'anonymous'>, TestUser>;

beforeAll(async () => {
  users['no role'] = await makeUser();
  users.admin = await makeUser({ admin: true });
  for (const role of STAFF) users[role] = await makeUser({ role: StaffRole[role], coop: 'KK' });
});

/** A farmer of KK who linked the bot and consented: deliveries can be recorded for them. */
async function linkedFarmer() {
  const farmer = await makeFarmer('KK');
  return prisma.farmer.update({
    where: { id: farmer.id },
    data: {
      status: 'LINKED',
      telegramUserId: BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000)),
      linkedAt: new Date(),
      registeredAt: new Date(),
      consentAt: new Date(),
      consentVersion: '2026-11-v1',
    },
  });
}

interface Endpoint {
  name: string;
  allowed: readonly Persona[];
  /** Builds the request for one persona; fresh data per call, so calls do not interfere. */
  send: (headers: Record<string, string>) => Promise<import('supertest').Response>;
}

const pdf = Buffer.from('%PDF-1.4\n% test\n');

const ENDPOINTS: Endpoint[] = [
  // Any signed-in user: the data is pseudonymous and already public on chain.
  { name: 'GET /api/auth/me', allowed: SIGNED_IN, send: (h) => api().get('/api/auth/me').set(h) },
  { name: 'GET /api/batches', allowed: SIGNED_IN, send: (h) => api().get('/api/batches').set(h) },
  { name: 'GET /api/batches/summary', allowed: SIGNED_IN, send: (h) => api().get('/api/batches/summary').set(h) },
  { name: 'GET /api/batches/export.csv', allowed: SIGNED_IN, send: (h) => api().get('/api/batches/export.csv').set(h) },
  { name: 'GET /api/organizations', allowed: SIGNED_IN, send: (h) => api().get('/api/organizations').set(h) },
  {
    name: 'GET /api/batches/:id',
    allowed: SIGNED_IN,
    send: async (h) => api().get(`/api/batches/${(await makeBatch()).id}`).set(h),
  },

  // Admin only.
  { name: 'GET /api/users', allowed: ['admin'], send: (h) => api().get('/api/users').set(h) },
  { name: 'GET /api/admin/farmers', allowed: ['admin'], send: (h) => api().get('/api/admin/farmers').set(h) },
  {
    name: 'PUT /api/admin/users/:id/role',
    allowed: ['admin'],
    send: async (h) => {
      const target = await makeUser();
      const kk = await prisma.organization.findUniqueOrThrow({ where: { code: 'KK' } });
      return api()
        .put(`/api/admin/users/${target.id}/role`)
        .set(h)
        .send({ role: 'COMMITTEE_MEMBER', organizationId: kk.id });
    },
  },
  {
    name: 'DELETE /api/users/:id',
    allowed: ['admin'],
    send: async (h) => api().delete(`/api/users/${(await makeUser()).id}`).set(h),
  },

  // Collector.
  {
    name: 'POST /api/deliveries',
    allowed: ['COLLECTOR'],
    send: async (h) => api().post('/api/deliveries').set(h).send({ farmer_id: (await linkedFarmer()).id, weight_kg: 12.5 }),
  },
  { name: 'GET /api/deliveries', allowed: ['COLLECTOR', 'admin'], send: (h) => api().get('/api/deliveries').set(h) },
  {
    name: 'POST /api/batches/:id/reception/prepare',
    allowed: ['COLLECTOR'],
    send: async (h) =>
      api()
        .post(`/api/batches/${(await makeBatch('KK', BatchStage.DELIVERED)).id}/reception/prepare`)
        .set(h)
        .send({ weight_kg: 12.5, receipt_sha256: 'ab'.repeat(32) }),
  },

  // Each stage, only its role (see the contract's `advance_stage`).
  {
    name: 'POST /api/batches/:id/stage/prepare (RECEIVED → WASHING)',
    allowed: ['INDUSTRY_MANAGER'],
    send: async (h) =>
      api().post(`/api/batches/${(await makeBatch('KK', BatchStage.RECEIVED)).id}/stage/prepare`).set(h).send({ stage: 'WASHING' }),
  },
  {
    name: 'POST /api/batches/:id/stage/prepare (DRYING → STORAGE)',
    allowed: ['INDUSTRY_MANAGER', 'STORE_KEEPER'],
    send: async (h) =>
      api().post(`/api/batches/${(await makeBatch('KK', BatchStage.DRYING)).id}/stage/prepare`).set(h).send({ stage: 'STORAGE' }),
  },
  {
    name: 'POST /api/batches/:id/stage/prepare (STORAGE → IN_TRANSPORT_TO_UNION)',
    allowed: ['STORE_KEEPER'],
    send: async (h) =>
      api()
        .post(`/api/batches/${(await makeBatch('KK', BatchStage.STORAGE)).id}/stage/prepare`)
        .set(h)
        .send({ stage: 'IN_TRANSPORT_TO_UNION' }),
  },
  {
    name: 'POST /api/batches/:id/stage/prepare (IN_TRANSPORT_TO_UNION → PREPARED_WITH_EXPORTABLE_BAG)',
    allowed: ['EXPORT_MANAGER'],
    send: async (h) =>
      api()
        .post(`/api/batches/${(await makeBatch('KK', BatchStage.IN_TRANSPORT_TO_UNION)).id}/stage/prepare`)
        .set(h)
        .send({ stage: 'PREPARED_WITH_EXPORTABLE_BAG' }),
  },

  // Documents: any role of the batch's cooperative, or the Export Manager.
  {
    name: 'POST /api/batches/:id/documents',
    allowed: STAFF,
    send: async (h) =>
      api()
        .post(`/api/batches/${(await makeBatch()).id}/documents`)
        .set(h)
        .field('kind', 'quality')
        .attach('file', Buffer.concat([pdf, Buffer.from(randomUUID())]), { filename: 'report.pdf', contentType: 'application/pdf' }),
  },
];

describe('every role against every protected endpoint', () => {
  for (const endpoint of ENDPOINTS) {
    describe(endpoint.name, () => {
      for (const persona of PERSONAS) {
        const allowed = endpoint.allowed.includes(persona);
        it(`${persona}: ${allowed ? 'allowed' : 'refused'}`, async () => {
          const headers = persona === 'anonymous' ? {} : bearer(users[persona]);
          const res = await endpoint.send(headers);
          if (allowed) {
            expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
          } else {
            expect(res.status, JSON.stringify(res.body)).toBe(persona === 'anonymous' ? 401 : 403);
          }
        });
      }
    });
  }
});

describe('cooperative rules', () => {
  let dm: Record<'COLLECTOR' | 'INDUSTRY_MANAGER', TestUser>;
  beforeAll(async () => {
    dm = {
      COLLECTOR: await makeUser({ role: StaffRole.COLLECTOR, coop: 'DM' }),
      INDUSTRY_MANAGER: await makeUser({ role: StaffRole.INDUSTRY_MANAGER, coop: 'DM' }),
    };
  });

  it("a Collector of another cooperative cannot record a batch's weight", async () => {
    const batch = await makeBatch('KK', BatchStage.DELIVERED);
    const res = await api()
      .post(`/api/batches/${batch.id}/reception/prepare`)
      .set(bearer(dm.COLLECTOR))
      .send({ weight_kg: 10, receipt_sha256: 'ab'.repeat(32) });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('WRONG_ORGANIZATION');
  });

  it('an Industry Manager of another cooperative cannot advance the batch', async () => {
    const batch = await makeBatch('KK', BatchStage.RECEIVED);
    const res = await api().post(`/api/batches/${batch.id}/stage/prepare`).set(bearer(dm.INDUSTRY_MANAGER)).send({ stage: 'WASHING' });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('WRONG_ORGANIZATION');
  });

  it('staff of another cooperative cannot attach documents', async () => {
    const batch = await makeBatch('KK');
    const res = await api()
      .post(`/api/batches/${batch.id}/documents`)
      .set(bearer(dm.INDUSTRY_MANAGER))
      .field('kind', 'quality')
      .attach('file', pdf, { filename: 'report.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('WRONG_ORGANIZATION');
  });

  it('the weight is recorded only once', async () => {
    const batch = await makeBatch('KK', BatchStage.RECEIVED);
    const res = await api()
      .post(`/api/batches/${batch.id}/reception/prepare`)
      .set(bearer(users.COLLECTOR))
      .send({ weight_kg: 10, receipt_sha256: 'ab'.repeat(32) });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('RECEPTION_ALREADY_RECORDED');
  });

  it('a stage cannot be skipped', async () => {
    const batch = await makeBatch('KK', BatchStage.RECEIVED);
    const res = await api().post(`/api/batches/${batch.id}/stage/prepare`).set(bearer(users.INDUSTRY_MANAGER)).send({ stage: 'DRYING' });
    expect(res.body.code).toBe('INVALID_TRANSITION');
  });

  it('a stage cannot go back', async () => {
    const batch = await makeBatch('KK', BatchStage.DRYING);
    const res = await api().post(`/api/batches/${batch.id}/stage/prepare`).set(bearer(users.INDUSTRY_MANAGER)).send({ stage: 'WASHING' });
    expect(res.body.code).toBe('INVALID_TRANSITION');
  });

  it('a Collector cannot record a delivery for another cooperative\'s farmer', async () => {
    const farmer = await linkedFarmer();
    const res = await api().post('/api/deliveries').set(bearer(dm.COLLECTOR)).send({ farmer_id: farmer.id, weight_kg: 10 });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('FARMER_NOT_FOUND');
  });
});

describe('sessions', () => {
  it('a logged-out session no longer works', async () => {
    const user = await makeUser({ role: StaffRole.COLLECTOR });
    expect((await api().get('/api/auth/me').set(bearer(user))).status).toBe(200);
    expect((await api().post('/api/auth/logout').set(bearer(user)).send({})).status).toBe(200);
    const res = await api().get('/api/auth/me').set(bearer(user));
    expect(res.status).toBe(401);
  });

  it('a forged token is refused', async () => {
    const res = await api().get('/api/auth/me').set('Authorization', 'Bearer not-a-token');
    expect(res.status).toBe(401);
  });

  it('removing the admin flag cuts admin access at once', async () => {
    const admin = await makeUser({ admin: true });
    expect((await api().get('/api/users').set(bearer(admin))).status).toBe(200);
    await prisma.user.update({ where: { id: admin.id }, data: { isAdmin: false } });
    expect((await api().get('/api/users').set(bearer(admin))).status).toBe(403);
  });
});
