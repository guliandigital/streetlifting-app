import { generateKeyPairSync } from 'node:crypto';
import { createLocalJWKSet, jwtVerify } from 'jose';
import { describe, expect, it } from 'vitest';
import { buildIsfIdApp } from './isf-id-app.js';
import { createIsfIdIssuer } from './issuer.js';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const serviceToken = 's'.repeat(48);

async function testApp() {
  const issuer = await createIsfIdIssuer({
    issuer: 'https://id.isf.example',
    keyId: 'isf-id-test-1',
    privateKeyPem,
    allowedAudiences: ['streetlifting-api', 'streetlifting-pro'],
    assertionTtlSeconds: 120,
  });
  return { app: buildIsfIdApp(issuer, serviceToken), issuer };
}

describe('ISF ID internal launch endpoint', () => {
  it('does not issue an assertion without the internal service token', async () => {
    const { app } = await testApp();
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/internal/v1/launch',
        payload: {
          subjectId: '00000000-0000-4000-8000-000000000001',
          email: 'athlete@example.test',
          displayName: 'ISF Athlete',
          audience: 'streetlifting-api',
        },
      });
      expect(response.statusCode).toBe(401);
    } finally {
      await app.close();
    }
  });

  it('only renders browser login for an explicit relying-party return URL', async () => {
    const previous = process.env.ISF_ID_RELYING_PARTIES;
    process.env.ISF_ID_RELYING_PARTIES = [
      'streetlifting-api=https://streetlifting.example/isf-id',
      'streetlifting-pro=https://streetlifting.pro/passport/callback/',
    ].join(',');
    const { app } = await testApp();
    try {
      const accepted = await app.inject({
        method: 'GET',
        url: '/login?audience=streetlifting-api&return_to=https%3A%2F%2Fstreetlifting.example%2Fisf-id',
      });
      expect(accepted.statusCode).toBe(200);
      expect(accepted.headers['cache-control']).toBe('no-store');
      expect(accepted.body).toContain('ISF ID');
      expect(accepted.body).toContain('International Streetlifting Federation');
      expect(accepted.body).toContain('data:font/woff2;base64,');
      expect(accepted.body).toContain("font-family: 'Onest'");
      expect(accepted.headers['content-security-policy']).toContain('img-src data:');
      expect(accepted.headers['content-security-policy']).toContain('font-src data:');
      expect(accepted.headers['content-security-policy']).toContain("connect-src 'self'");
      expect(accepted.body).toMatch(/credentials:\s*['"]same-origin['"]/);
      expect(accepted.body).not.toContain('sessionStorage');

      const localized = await app.inject({
        method: 'GET',
        url: '/login?audience=streetlifting-api&return_to=https%3A%2F%2Fstreetlifting.example%2Fisf-id&lang=ru',
      });
      expect(localized.statusCode).toBe(200);
      expect(localized.body).toContain('<html lang="ru">');
      expect(localized.body).toContain('Вход в Passport');
      expect(localized.body).toContain('lang=en');

      const unknownLocale = await app.inject({
        method: 'GET',
        url: '/login?audience=streetlifting-api&return_to=https%3A%2F%2Fstreetlifting.example%2Fisf-id&lang=de',
      });
      expect(unknownLocale.statusCode).toBe(200);
      expect(unknownLocale.body).toContain('Sign in to your Passport');

      const federationSite = await app.inject({
        method: 'GET',
        url: '/login?audience=streetlifting-pro&return_to=https%3A%2F%2Fstreetlifting.pro%2Fpassport%2Fcallback%2F',
      });
      expect(federationSite.statusCode).toBe(200);

      const rejected = await app.inject({
        method: 'GET',
        url: '/login?audience=streetlifting-api&return_to=https%3A%2F%2Fevil.example%2Fisf-id',
      });
      expect(rejected.statusCode).toBe(400);
    } finally {
      if (previous === undefined) delete process.env.ISF_ID_RELYING_PARTIES;
      else process.env.ISF_ID_RELYING_PARTIES = previous;
      await app.close();
    }
  });

  it('starts PKCE authorization only for the registered federation callback', async () => {
    const previous = process.env.ISF_ID_RELYING_PARTIES;
    process.env.ISF_ID_RELYING_PARTIES =
      'streetlifting-pro=https://streetlifting.pro/passport/callback/';
    const { app } = await testApp();
    const query =
      'response_type=code&client_id=streetlifting-pro&redirect_uri=https%3A%2F%2Fstreetlifting.pro%2Fpassport%2Fcallback%2F&state=passport-state-123&code_challenge=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&code_challenge_method=S256';
    try {
      const accepted = await app.inject({ method: 'GET', url: `/oauth/authorize?${query}` });
      expect(accepted.statusCode).toBe(200);
      expect(accepted.headers['cache-control']).toBe('no-store');
      expect(accepted.body).toContain('authorizationUrl');
      expect(accepted.body).toContain('/oauth/authorize?');

      const localized = await app.inject({
        method: 'GET',
        url: `/oauth/authorize?${query}&lang=ru`,
      });
      expect(localized.statusCode).toBe(200);
      expect(localized.body).toContain('<html lang="ru">');
      expect(localized.body).toContain('Вход в Passport');

      const fresh = await app.inject({
        method: 'GET',
        url: `/oauth/authorize?${query}&prompt=login`,
      });
      expect(fresh.statusCode).toBe(200);
      expect(String(fresh.headers['set-cookie'])).toContain('__Host-isf_id_session=; Max-Age=0');
      expect(fresh.body).toContain('authorizationUrl');
      const resumeUrl = /"authorizationUrl":"([^"]*)"/.exec(fresh.body)?.[1] ?? '';
      expect(resumeUrl).toContain('/oauth/authorize?');
      expect(resumeUrl).not.toContain('prompt');

      const badPrompt = await app.inject({
        method: 'GET',
        url: `/oauth/authorize?${query}&prompt=none`,
      });
      expect(badPrompt.statusCode).toBe(400);

      const rejected = await app.inject({
        method: 'GET',
        url: `/oauth/authorize?${query.replace('streetlifting.pro', 'evil.example')}`,
      });
      expect(rejected.statusCode).toBe(400);
    } finally {
      if (previous === undefined) delete process.env.ISF_ID_RELYING_PARTIES;
      else process.env.ISF_ID_RELYING_PARTIES = previous;
      await app.close();
    }
  });

  it('issues a signed assertion for a trusted service request', async () => {
    const { app, issuer } = await testApp();
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/internal/v1/launch',
        headers: { authorization: `Bearer ${serviceToken}` },
        payload: {
          subjectId: '00000000-0000-4000-8000-000000000001',
          email: 'athlete@example.test',
          displayName: 'ISF Athlete',
          audience: 'streetlifting-api',
        },
      });
      expect(response.statusCode).toBe(200);
      const { token } = response.json() as { token: string };
      const { payload } = await jwtVerify(token, createLocalJWKSet(issuer.jwks()), {
        issuer: 'https://id.isf.example',
        audience: 'streetlifting-api',
        algorithms: ['RS256'],
      });
      expect(payload.sub).toBe('00000000-0000-4000-8000-000000000001');
    } finally {
      await app.close();
    }
  });

  it('clears the host-only browser session cookie on central logout', async () => {
    const { app } = await testApp();
    try {
      const response = await app.inject({ method: 'POST', url: '/auth/session/logout' });
      expect(response.statusCode).toBe(204);
      expect(response.headers['set-cookie']).toContain('__Host-isf_id_session=;');
      expect(response.headers['set-cookie']).toContain('Max-Age=0');
      expect(response.headers['set-cookie']).toContain('HttpOnly');
      expect(response.headers['set-cookie']).toContain('Secure');
      expect(response.headers['set-cookie']).toContain('SameSite=Lax');
    } finally {
      await app.close();
    }
  });
});
