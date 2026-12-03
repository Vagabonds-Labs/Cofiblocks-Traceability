/**
 * Fakes for every Stellar call, so the tests run without a network. Each fake
 * transaction gets a random hash; `onChain.calls` counts what was sent, which
 * is how the tests check that a retried event does not write twice.
 */
import { randomBytes } from 'crypto';
import { vi } from 'vitest';

const calls: string[] = [];
export const onChain = { calls };

const fakeHash = () => randomBytes(32).toString('hex');

vi.mock('@/services/onchain/OnChainTraceabilityService', () => {
  const sent = async (label: string, beforeSubmit: (hash: string, validUntil: Date) => Promise<void>) => {
    const hash = fakeHash();
    await beforeSubmit(hash, new Date(Date.now() + 5 * 60_000));
    calls.push(label);
    return hash;
  };
  return {
    grantRole: vi.fn(async () => {
      calls.push('grant_role');
      return fakeHash();
    }),
    revokeRole: vi.fn(async () => fakeHash()),
    // `build.<method>(...)` returns a builder; the fake only needs its name.
    build: new Proxy({}, { get: (_t, method) => () => ({ method: String(method) }) }),
    submitAsFarmerAgent: vi.fn(async (build: { method: string }, beforeSubmit: (h: string, v: Date) => Promise<void>) =>
      sent(build.method, beforeSubmit)
    ),
    submitStaffSigned: vi.fn(async (_xdr: string, beforeSubmit: (h: string, v: Date) => Promise<void>) =>
      sent('staff_signed', beforeSubmit)
    ),
    getTransactionOutcome: vi.fn(async () => 'success'),
    verifyFarmerRegistered: vi.fn(async () => undefined),
    verifyConsentRecorded: vi.fn(async () => undefined),
    verifyProfileUpdated: vi.fn(async () => undefined),
    verifyBatchCreated: vi.fn(async () => undefined),
    verifyReceptionRecorded: vi.fn(async () => undefined),
    verifyStageAdvanced: vi.fn(async () => undefined),
    verifyDocumentAttached: vi.fn(async () => undefined),
    assertStaffInvocation: vi.fn(() => undefined),
    prepareReception: vi.fn(async () => ({ xdr: 'AAAA', hash: fakeHash(), valid_until: new Date().toISOString() })),
    prepareAdvanceStage: vi.fn(async () => ({ xdr: 'AAAA', hash: fakeHash(), valid_until: new Date().toISOString() })),
    prepareAttachDocument: vi.fn(async () => ({ xdr: 'AAAA', hash: fakeHash(), valid_until: new Date().toISOString() })),
    getFarmer: vi.fn(async () => null),
    getMember: vi.fn(async () => null),
    getBatch: vi.fn(async () => null),
    findBatch: vi.fn(async () => null),
    getFarmerAgentAddress: vi.fn(() => 'GDFARMERAGENTFAKEADDRESSFORTESTSXXXXXXXXXXXXXXXXXXXXXXXX'),
  };
});
