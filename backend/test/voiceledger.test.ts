/**
 * The VoiceLedger integration API: only correctly signed, fresh requests get
 * in; a repeated event never writes twice; only farmers on the cooperative's
 * list can be linked.
 */
import { randomUUID } from 'crypto';
import { describe, expect, it } from 'vitest';

import { signVoiceLedgerPayload } from '@/middleware/voiceLedgerSignature';

import { VOICELEDGER_TEST_SECRET } from './env';
import { api, makeFarmer, voiceLedgerEvent } from './helpers';
import { onChain } from './setup';

let telegramSeq = 0;
const telegramId = () => String(8_000_000_000 + Date.now() % 1_000_000 * 100 + telegramSeq++);

const link = (farmerId: string, telegram = telegramId(), opts: { eventId?: string } = {}) =>
  voiceLedgerEvent('farmer.linked', { coop_code: 'KK', farmer_id: farmerId, telegram_user_id: telegram, language: 'om' }, opts);

describe('signature', () => {
  it('refuses a request without signature headers', async () => {
    const res = await api().post('/api/integrations/voiceledger/events').send({ event_id: randomUUID(), type: 'farmer.linked', data: {} });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('MISSING_SIGNATURE');
  });

  it('refuses a request signed with another secret', async () => {
    const farmer = await makeFarmer();
    const res = await voiceLedgerEvent('farmer.linked', { coop_code: 'KK', farmer_id: farmer.coopFarmerId, telegram_user_id: telegramId() }, { secret: 'wrong' });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_SIGNATURE');
  });

  it('refuses a stale request (replay)', async () => {
    const farmer = await makeFarmer();
    const res = await voiceLedgerEvent(
      'farmer.linked',
      { coop_code: 'KK', farmer_id: farmer.coopFarmerId, telegram_user_id: telegramId() },
      { timestamp: Math.floor(Date.now() / 1000) - 10 * 60 }
    );
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('STALE_TIMESTAMP');
  });

  it('refuses a body changed after signing', async () => {
    const path = '/api/integrations/voiceledger/events';
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signed = JSON.stringify({ event_id: randomUUID(), type: 'farmer.linked', data: { farmer_id: 'A' } });
    const sent = signed.replace('"A"', '"B"');
    const res = await api()
      .post(path)
      .set('Content-Type', 'application/json')
      .set('X-VoiceLedger-Timestamp', timestamp)
      .set('X-VoiceLedger-Signature', signVoiceLedgerPayload(VOICELEDGER_TEST_SECRET, timestamp, 'POST', path, signed))
      .send(sent);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_SIGNATURE');
  });
});

describe('farmer.linked', () => {
  it('refuses an ID that is not on the cooperative\'s list', async () => {
    const res = await link('NOT-ON-LIST');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('FARMER_NOT_FOUND');
  });

  it('links a farmer on the list and registers them on chain once', async () => {
    const farmer = await makeFarmer();
    const eventId = randomUUID();
    const telegram = telegramId();
    const before = onChain.calls.length;

    const first = await link(farmer.coopFarmerId, telegram, { eventId });
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body.result.farmer_ref).toBe(`KK-${farmer.coopFarmerId}`);
    expect(onChain.calls.length - before).toBe(1);

    // The same event again: the same answer, nothing new on chain.
    const repeated = await link(farmer.coopFarmerId, telegram, { eventId });
    expect(repeated.status).toBe(200);
    expect(repeated.body.result.tx_hash).toBe(first.body.result.tx_hash);

    // A new event for the same link: already linked, nothing new on chain.
    const again = await link(farmer.coopFarmerId, telegram);
    expect(again.status).toBe(200);
    expect(again.body.result.already_linked).toBe(true);
    expect(again.body.result.tx_hash).toBe(first.body.result.tx_hash);
    expect(onChain.calls.length - before).toBe(1);
  });

  it("returns the farmer's name from the cooperative's list", async () => {
    const farmer = await makeFarmer();
    const res = await link(farmer.coopFarmerId);
    expect(res.status).toBe(200);
    expect(res.body.result.farmer_name).toBe('Test farmer');
  });

  it('refuses a farmer already linked to another Telegram account', async () => {
    const farmer = await makeFarmer();
    expect((await link(farmer.coopFarmerId)).status).toBe(200);
    const res = await link(farmer.coopFarmerId);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('FARMER_REF_TAKEN');
  });
});

describe('farmer.unlinked', () => {
  const unlink = (farmerRef: string, telegram: string) =>
    voiceLedgerEvent('farmer.unlinked', { farmer_ref: farmerRef, telegram_user_id: telegram });

  it('releases a wrong link so the account can be linked to the right ID', async () => {
    const wrong = await makeFarmer();
    const right = await makeFarmer();
    const telegram = telegramId();
    expect((await link(wrong.coopFarmerId, telegram)).status).toBe(200);
    expect((await link(right.coopFarmerId, telegram)).body.error.code).toBe('TELEGRAM_ALREADY_LINKED');

    const res = await unlink(`KK-${wrong.coopFarmerId}`, telegram);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.result).toEqual({ farmer_ref: `KK-${wrong.coopFarmerId}`, already_unlinked: false });

    const relinked = await link(right.coopFarmerId, telegram);
    expect(relinked.status).toBe(200);
    expect(relinked.body.result.farmer_ref).toBe(`KK-${right.coopFarmerId}`);

    // A second "Not me" for the released ID changes nothing.
    expect((await unlink(`KK-${wrong.coopFarmerId}`, telegram)).body.result.already_unlinked).toBe(true);
  });

  it('linking the released ID again reuses its on-chain registration', async () => {
    const farmer = await makeFarmer();
    const wrongAccount = telegramId();
    const first = await link(farmer.coopFarmerId, wrongAccount);
    expect(first.status).toBe(200);
    expect((await unlink(`KK-${farmer.coopFarmerId}`, wrongAccount)).status).toBe(200);

    const before = onChain.calls.length;
    const again = await link(farmer.coopFarmerId, telegramId());
    expect(again.status).toBe(200);
    expect(again.body.result.tx_hash).toBe(first.body.result.tx_hash);
    expect(onChain.calls.length).toBe(before);
  });

  it('refuses another Telegram account', async () => {
    const farmer = await makeFarmer();
    expect((await link(farmer.coopFarmerId)).status).toBe(200);
    const res = await unlink(`KK-${farmer.coopFarmerId}`, telegramId());
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('TELEGRAM_MISMATCH');
  });

  it('refuses after the farmer accepted the consent', async () => {
    const farmer = await makeFarmer();
    const telegram = telegramId();
    expect((await link(farmer.coopFarmerId, telegram)).status).toBe(200);
    const consent = await voiceLedgerEvent('farmer.consent', {
      farmer_ref: `KK-${farmer.coopFarmerId}`,
      consent_version: '2026-11-v1',
      language: 'om',
      accepted: true,
      answered_at: new Date().toISOString(),
      declarations: { data_processing: true, no_deforestation_since_2020_12_31: true, information_is_accurate: true },
    });
    expect(consent.status, JSON.stringify(consent.body)).toBe(200);

    const res = await unlink(`KK-${farmer.coopFarmerId}`, telegram);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONSENT_ALREADY_GIVEN');
  });
});

describe('farmer actions need the link and the consent', () => {
  it('refuses consent from a farmer who never linked the bot', async () => {
    const farmer = await makeFarmer();
    const res = await voiceLedgerEvent('farmer.consent', {
      farmer_ref: `KK-${farmer.coopFarmerId}`,
      consent_version: '2026-11-v1',
      language: 'om',
      accepted: true,
      answered_at: new Date().toISOString(),
      declarations: { data_processing: true, no_deforestation_since_2020_12_31: true, information_is_accurate: true },
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('FARMER_NOT_LINKED');
  });

  it('refuses a farm profile before the consent', async () => {
    const farmer = await makeFarmer();
    expect((await link(farmer.coopFarmerId)).status).toBe(200);
    const res = await voiceLedgerEvent('farmer.profile', {
      farmer_ref: `KK-${farmer.coopFarmerId}`,
      plots: [{ name: 'Plot 1', size: { value: 1, unit: 'fachasa' }, location: { lat: 7.86, lng: 36.62, source: 'shared' } }],
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONSENT_REQUIRED');
  });
});

describe("the farmer's batches", () => {
  it('needs a signature too', async () => {
    const res = await api().get('/api/integrations/voiceledger/farmers/KK-ANY/batches');
    expect(res.status).toBe(401);
  });

  it('answers 404 for an unknown farmer', async () => {
    const path = '/api/integrations/voiceledger/farmers/KK-UNKNOWN/batches';
    const timestamp = String(Math.floor(Date.now() / 1000));
    const res = await api()
      .get(path)
      .set('X-VoiceLedger-Timestamp', timestamp)
      .set('X-VoiceLedger-Signature', signVoiceLedgerPayload(VOICELEDGER_TEST_SECRET, timestamp, 'GET', path, ''));
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('FARMER_NOT_FOUND');
  });
});
