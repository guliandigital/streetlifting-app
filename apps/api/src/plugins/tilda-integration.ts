import { createHash, timingSafeEqual } from 'node:crypto';
import type { FeaturePlugin } from '../lib/load-plugins.js';
import { prisma, Prisma } from '../lib/db.js';
import { moduleLogger } from '../lib/logger.js';

const log = moduleLogger('tilda-integration');

// Tilda sends service fields alongside the user-entered ones; api_key is the
// shared secret and must never be stored with the payload.
const SECRET_FIELDS = new Set(['api_key']);

function firstString(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return null;
}

function field(payload: Record<string, unknown>, keys: string[], maxLength: number): string | null {
  for (const key of keys) {
    const raw = firstString(payload[key]);
    const trimmed = raw?.trim();
    if (trimmed) return trimmed.slice(0, maxLength);
  }
  return null;
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function canonicalHash(payload: Record<string, unknown>): string {
  const sorted = Object.fromEntries(
    Object.entries(payload).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
  return createHash('sha256').update(JSON.stringify(sorted)).digest('hex');
}

export const tildaIntegrationPlugin: FeaturePlugin = {
  name: 'tilda-integration',
  register: async (app) => {
    // Tilda delivers webhooks as application/x-www-form-urlencoded; the rest of
    // the API is JSON-only, so this parser is introduced by this plugin.
    if (!app.hasContentTypeParser('application/x-www-form-urlencoded')) {
      app.addContentTypeParser(
        'application/x-www-form-urlencoded',
        { parseAs: 'string', bodyLimit: 64 * 1024 },
        (_req, body, done) => {
          try {
            const params = new URLSearchParams(body as string);
            const parsed: Record<string, string | string[]> = {};
            for (const [key, value] of params) {
              const prev = parsed[key];
              if (prev === undefined) parsed[key] = value;
              else if (Array.isArray(prev)) prev.push(value);
              else parsed[key] = [prev, value];
            }
            done(null, parsed);
          } catch (err) {
            done(err as Error, undefined);
          }
        },
      );
    }

    app.get('/health/tilda-integration', async () => ({
      status: 'ok',
      module: 'tilda-integration',
    }));

    app.post(
      '/integrations/tilda/webhook',
      {
        config: {
          rateLimit: { max: 60, timeWindow: '1 minute' },
        },
      },
      async (req, reply) => {
        const configuredKey = process.env.TILDA_WEBHOOK_API_KEY;
        if (!configuredKey) {
          return reply.code(503).send({
            error: {
              code: 'not_configured',
              message: 'Tilda webhook is not configured',
              requestId: req.requestId,
            },
          });
        }

        const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<
          string,
          unknown
        >;

        const providedKey = firstString(body.api_key) ?? '';
        if (!providedKey || !constantTimeEquals(providedKey, configuredKey)) {
          log.warn({ ip: req.ip }, 'tilda webhook rejected: invalid api_key');
          return reply.code(401).send({
            error: {
              code: 'unauthorized',
              message: 'Invalid api_key',
              requestId: req.requestId,
            },
          });
        }

        // Tilda sends {test: "test"} when the receiver settings are saved.
        if (firstString(body.test) === 'test') {
          log.info('tilda webhook test ping acknowledged');
          return reply.code(200).send({ ok: true, test: true });
        }

        const payload: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(body)) {
          if (!SECRET_FIELDS.has(key)) payload[key] = value;
        }

        const email = field(payload, ['email', 'Email', 'EMAIL'], 320)?.toLowerCase() ?? null;
        const name = field(payload, ['name', 'Name', 'NAME'], 256);
        const phone = field(payload, ['phone', 'Phone', 'PHONE'], 64);
        const formId = field(payload, ['formid'], 64);
        const formName = field(payload, ['formname'], 256);
        const tranId = field(payload, ['tranid'], 128);
        const bodyHash = canonicalHash(payload);

        try {
          const submission = await prisma.tildaWebhookSubmission.create({
            data: {
              formId,
              formName,
              tranId,
              email,
              name,
              phone,
              payload: payload as Prisma.InputJsonValue,
              bodyHash,
            },
            select: { id: true },
          });
          log.info(
            { submissionId: submission.id, formId, formName, hasEmail: Boolean(email) },
            'tilda webhook submission stored',
          );
          return reply.code(200).send({ ok: true, id: submission.id });
        } catch (err) {
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            // Exact redelivery of an already-stored submission: acknowledge it
            // so Tilda does not keep reporting an error.
            log.info({ formId, tranId }, 'tilda webhook duplicate delivery ignored');
            return reply.code(200).send({ ok: true, duplicate: true });
          }
          throw err;
        }
      },
    );
  },
};
