import Fastify from 'fastify';
import { Prisma } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerRequestContext } from '../lib/request-context.js';
import { tildaIntegrationPlugin } from './tilda-integration.js';

const prismaMock = vi.hoisted(() => ({
  tildaWebhookSubmission: {
    create: vi.fn(),
  },
}));

vi.mock('../lib/db.js', async () => {
  const { Prisma: ActualPrisma } = await vi.importActual('@prisma/client');
  return { prisma: prismaMock, Prisma: ActualPrisma };
});

const API_KEY = 'unit-test-key';

async function buildApp() {
  const app = Fastify({ logger: false });
  await registerRequestContext(app);
  await app.register(tildaIntegrationPlugin.register);
  return app;
}

function formBody(fields: Record<string, string>): string {
  return new URLSearchParams(fields).toString();
}

describe('Tilda webhook route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.TILDA_WEBHOOK_API_KEY = API_KEY;
    prismaMock.tildaWebhookSubmission.create.mockResolvedValue({
      id: '00000000-0000-0000-0000-000000000401',
    });
  });

  afterEach(() => {
    delete process.env.TILDA_WEBHOOK_API_KEY;
  });

  it('returns 503 when the api key is not configured', async () => {
    delete process.env.TILDA_WEBHOOK_API_KEY;
    const app = await buildApp();
    const response = await app.inject({
      method: 'POST',
      url: '/integrations/tilda/webhook',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: formBody({ api_key: API_KEY, email: 'a@b.c' }),
    });
    expect(response.statusCode).toBe(503);
    expect(prismaMock.tildaWebhookSubmission.create).not.toHaveBeenCalled();
  });

  it('rejects a missing or wrong api_key', async () => {
    const app = await buildApp();
    for (const fields of [{ email: 'a@b.c' }, { api_key: 'wrong', email: 'a@b.c' }]) {
      const response = await app.inject({
        method: 'POST',
        url: '/integrations/tilda/webhook',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        payload: formBody(fields),
      });
      expect(response.statusCode).toBe(401);
    }
    expect(prismaMock.tildaWebhookSubmission.create).not.toHaveBeenCalled();
  });

  it('acknowledges the Tilda test ping without storing it', async () => {
    const app = await buildApp();
    const response = await app.inject({
      method: 'POST',
      url: '/integrations/tilda/webhook',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: formBody({ api_key: API_KEY, test: 'test' }),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ ok: true, test: true });
    expect(prismaMock.tildaWebhookSubmission.create).not.toHaveBeenCalled();
  });

  it('stores a form submission without the api_key and normalizes the email', async () => {
    const app = await buildApp();
    const response = await app.inject({
      method: 'POST',
      url: '/integrations/tilda/webhook',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: formBody({
        api_key: API_KEY,
        name: 'Иван Иванов',
        email: 'Ivan@Example.RU ',
        phone: '+7 900 000-00-00',
        formid: 'form123456',
        formname: 'Регистрация спортсмена',
        tranid: '123456:7890',
      }),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ ok: true });

    expect(prismaMock.tildaWebhookSubmission.create).toHaveBeenCalledTimes(1);
    const args = prismaMock.tildaWebhookSubmission.create.mock.calls[0]![0];
    expect(args.data.email).toBe('ivan@example.ru');
    expect(args.data.name).toBe('Иван Иванов');
    expect(args.data.formId).toBe('form123456');
    expect(args.data.formName).toBe('Регистрация спортсмена');
    expect(args.data.tranId).toBe('123456:7890');
    expect(args.data.payload).not.toHaveProperty('api_key');
    expect(args.data.bodyHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('answers 200 on an exact duplicate delivery', async () => {
    prismaMock.tildaWebhookSubmission.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    const app = await buildApp();
    const response = await app.inject({
      method: 'POST',
      url: '/integrations/tilda/webhook',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: formBody({ api_key: API_KEY, email: 'a@b.c', tranid: '1:1' }),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ ok: true, duplicate: true });
  });

  it('accepts a JSON payload as well', async () => {
    const app = await buildApp();
    const response = await app.inject({
      method: 'POST',
      url: '/integrations/tilda/webhook',
      payload: { api_key: API_KEY, email: 'json@example.com', formid: 'form1' },
    });
    expect(response.statusCode).toBe(200);
    const args = prismaMock.tildaWebhookSubmission.create.mock.calls[0]![0];
    expect(args.data.email).toBe('json@example.com');
  });
});
