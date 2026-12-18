/**
 * Unexpected errors: the response stays generic, but the log must carry the
 * error itself and the request it happened in.
 */
import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HttpException } from '@/exceptions/HttpException';
import { logger } from '@/lib/logger';
import { errorHandlerMiddleware } from '@/middleware/errorHandler';

function appThrowing(error: unknown) {
  const app = express();
  app.get('/boom', () => {
    throw error;
  });
  app.use(errorHandlerMiddleware);
  return app;
}

describe('errorHandlerMiddleware', () => {
  afterEach(() => vi.restoreAllMocks());

  it('logs an unexpected error with its stack, cause and request', async () => {
    const spy = vi.spyOn(logger, 'error');
    const error = Object.assign(new Error('db exploded'), { cause: new Error('socket closed') });

    const res = await request(appThrowing(error)).get('/boom?x=1');

    expect(res.status).toBe(500);
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ err: error, code: 'INTERNAL_ERROR', method: 'GET', path: '/boom' }),
      'INTERNAL_ERROR on GET /boom: db exploded'
    );
  });

  it('logs a 5xx HttpException with its cause', async () => {
    const spy = vi.spyOn(logger, 'error');
    const error = new HttpException(502, 'Stellar transaction failed', 'STELLAR_TX_FAILED', undefined, new Error('rpc'));

    const res = await request(appThrowing(error)).get('/boom');

    expect(res.status).toBe(502);
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ err: error }), expect.stringContaining('STELLAR_TX_FAILED'));
  });

  it('serializes errors logged under `error` too', () => {
    const serialize = (logger as any)[Symbol.for('pino.serializers')].error;
    const out = serialize(new Error('boom'));
    expect(out).toMatchObject({ type: 'Error', message: 'boom' });
    expect(out.stack).toContain('Error: boom');
  });
});
