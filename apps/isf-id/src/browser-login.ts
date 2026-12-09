import { loginFonts } from './login-brand.js';
import { browserLoginClient } from './browser-login-client.js';
import {
  loginCopy,
  loginLanguageLinks,
  loginLocaleFromRequest,
  type LoginLocale,
} from './login-copy.js';
import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { findRelyingParty, type IsfIdRelyingParty } from './relying-parties.js';

const BrowserLoginQuery = z
  .object({
    audience: z.string().trim().min(1).max(255),
    return_to: z.string().trim().url().max(2048),
    lang: z.string().trim().max(8).optional(),
  })
  .strict();

export function registerBrowserLogin(
  app: FastifyInstance,
  relyingParties: readonly IsfIdRelyingParty[],
): void {
  app.get('/login', async (req, reply) => {
    const parsed = BrowserLoginQuery.safeParse(req.query);
    const party = parsed.success
      ? findRelyingParty(relyingParties, parsed.data.audience, parsed.data.return_to)
      : null;
    if (!party) {
      return reply
        .code(400)
        .type('text/plain; charset=utf-8')
        .send('Unknown ISF ID relying party.');
    }

    const nonce = randomBytes(16).toString('base64');
    reply
      .header('cache-control', 'no-store')
      .header('referrer-policy', 'no-referrer')
      .header('x-content-type-options', 'nosniff')
      .header('content-security-policy', browserLoginCsp(nonce))
      .type('text/html; charset=utf-8');
    const locale = loginLocaleFromRequest(req.query, req.headers['accept-language']);
    return reply.send(
      renderBrowserLoginPage(party, nonce, undefined, locale, loginLanguageLinks(req.url)),
    );
  });
}

export function browserLoginCsp(nonce: string): string {
  return [
    "default-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "connect-src 'self'",
    'img-src data:',
    'font-src data:',
    "style-src 'unsafe-inline'",
    `script-src 'nonce-${nonce}'`,
  ].join('; ');
}

function browserJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

/**
 * ISF ID browser sign-in, using the StreetLift (Strenos) visual code: warm neutral canvas,
 * Onest typography, a white card with a large radius, and lime reserved for the primary action.
 * The markup keeps the same element ids as `browserLoginClient`, which owns the flow behaviour.
 * Copy is available in Russian and English; the language switcher keeps the relying-party query.
 */
export function renderBrowserLoginPage(
  party: IsfIdRelyingParty,
  nonce: string,
  authorizationUrl?: string,
  locale: LoginLocale = 'en',
  langLinks: { ru: string; en: string } = { ru: '?lang=ru', en: '?lang=en' },
): string {
  const copy = loginCopy(locale);
  const ruHref = langLinks.ru.replaceAll('&', '&amp;');
  const enHref = langLinks.en.replaceAll('&', '&amp;');
  const config = browserJson({
    audience: party.audience,
    returnTo: party.returnTo,
    authorizationUrl,
    copy: copy.client,
  });
  return `<!doctype html>
<html lang="${copy.htmlLang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${copy.title}</title><meta name="description" content="${copy.description}"><style>
${loginFonts}
:root{color-scheme:light;--bg:#eeedea;--bg-2:#e5e3df;--surface:#fff;--surface-2:#f7f6f3;--line:rgba(14,14,15,.08);--line-strong:rgba(14,14,15,.14);--ink:#0e0e0f;--ink-2:#4d4b47;--muted:#6e6b66;--lime:#ccff00;--lime-2:#d9ff40;--radius:28px;--radius-sm:14px;--shadow:0 1px 2px rgba(14,14,15,.04),0 16px 48px -16px rgba(14,14,15,.16);--font:'Onest',-apple-system,'Segoe UI',Roboto,sans-serif}
*{box-sizing:border-box}html,body{margin:0;min-height:100%}body{background:radial-gradient(900px 520px at 92% -10%,#ffffffb8,transparent 62%),radial-gradient(760px 460px at -12% 108%,#dbd8d280,transparent 60%),var(--bg);color:var(--ink);font-family:var(--font);font-size:16px;line-height:1.55;color-scheme:light;-webkit-font-smoothing:antialiased}a{color:inherit}
.page{display:flex;flex-direction:column;min-height:100vh}
.site-head{width:100%;max-width:1240px;margin:0 auto;padding:26px 32px;display:flex;align-items:center;justify-content:space-between;gap:18px}
.brand{display:inline-flex;align-items:center;gap:12px;text-decoration:none}
.brand-mark{display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:var(--ink);color:var(--lime);font-weight:800;font-size:13px;letter-spacing:-.05em;flex:none}
.brand-copy strong{display:block;font-size:18px;font-weight:700;letter-spacing:-.03em;line-height:1.1}
.brand-copy small{display:block;color:var(--muted);font-size:12px;line-height:1.3;margin-top:1px}
.head-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:flex-end}
.lang{display:inline-flex;align-items:center;gap:2px;border:1px solid var(--line-strong);border-radius:999px;padding:3px;background:var(--surface)}
.lang a{display:inline-flex;align-items:center;justify-content:center;min-width:38px;min-height:30px;padding:4px 9px;border-radius:999px;font-size:11.5px;font-weight:700;letter-spacing:.04em;color:var(--ink-2);text-decoration:none}
.lang a:hover{background:var(--surface-2);color:var(--ink)}
.lang a[aria-current="true"]{background:var(--ink);color:var(--lime)}
.head-link{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:8px 16px;border:1px solid var(--line-strong);border-radius:999px;background:var(--surface);color:var(--ink-2);font-size:13px;text-decoration:none;white-space:nowrap;transition:background .15s,color .15s}
.head-link:hover{background:var(--surface-2);color:var(--ink)}
.layout{width:100%;max-width:1240px;margin:0 auto;padding:clamp(8px,2vw,32px) 32px clamp(32px,5vw,72px);display:grid;grid-template-columns:minmax(0,1fr) minmax(340px,460px);grid-template-areas:"intro auth";gap:clamp(32px,5vw,96px);align-items:center;flex:1}
.card{grid-area:auth;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);padding:clamp(26px,3vw,38px)}
.kicker{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--line-strong);border-radius:999px;background:var(--surface-2);color:var(--ink-2);padding:6px 12px;font-size:11px;font-weight:600;letter-spacing:.09em;text-transform:uppercase}
.kicker i{display:block;width:7px;height:7px;border-radius:50%;background:var(--ink);font-style:normal}
.card h2{font-size:clamp(26px,2.6vw,31px);line-height:1.1;letter-spacing:-.03em;font-weight:600;margin:18px 0 10px}
.lede{color:var(--ink-2);font-size:14px;line-height:1.65;margin:0}
label{display:block;margin:22px 0 8px;font-size:13px;font-weight:600;color:var(--ink)}
input{width:100%;min-height:52px;padding:13px 15px;border:1px solid var(--line-strong);border-radius:var(--radius-sm);background:var(--surface-2);color:var(--ink);font:inherit;font-size:15px;transition:background .15s,border-color .15s,box-shadow .15s}
input::placeholder{color:var(--muted)}
input:focus{outline:none;background:var(--surface);border-color:var(--ink);box-shadow:0 0 0 3px rgba(204,255,0,.5)}
button{width:100%;min-height:52px;margin-top:22px;padding:13px 20px;border:0;border-radius:999px;background:var(--lime);color:var(--ink);font:700 15px var(--font);cursor:pointer;transition:background .15s}
button:hover:not(:disabled){background:var(--lime-2)}
button:disabled{opacity:.55;cursor:not-allowed}
button.secondary{background:transparent;border:1px solid var(--line-strong);color:var(--ink);margin-top:12px}
button.secondary:hover:not(:disabled){background:var(--surface-2)}
button:focus-visible,input:focus-visible,a:focus-visible{outline:2px solid var(--ink);outline-offset:3px}
.hidden{display:none!important}
.error{color:#b3261e;background:#f8e8e5;border:1px solid rgba(179,38,30,.18);border-radius:var(--radius-sm);padding:12px 14px;margin:16px 0 0;font-size:13px;line-height:1.5;overflow-wrap:anywhere}
.error:empty{display:none}
.sent-to{color:var(--ink-2);font-size:14px;margin:18px 0 0}
.help{border-top:1px solid var(--line);margin:22px 0 0;padding-top:18px;font-size:12.5px;line-height:1.65;color:var(--muted)}
.hint{margin:12px 0 0;font-size:12.5px;line-height:1.6;color:var(--muted)}
.hint a{color:var(--ink);text-decoration:underline;text-underline-offset:3px}
.intro{grid-area:intro;max-width:560px}
.eyebrow{font-size:11px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)}
.intro h1{font-size:clamp(40px,5vw,74px);line-height:1.02;letter-spacing:-.05em;font-weight:600;margin:18px 0 22px}
.intro p{font-size:16px;line-height:1.7;color:var(--ink-2);margin:0 0 14px;max-width:520px}
.services{list-style:none;margin:30px 0 0;padding:0;border-top:1px solid var(--line)}
.services li{position:relative;padding:15px 0 15px 24px;border-bottom:1px solid var(--line);font-size:13.5px;line-height:1.6;color:var(--muted)}
.services li::before{position:absolute;left:0;top:22px;content:"";display:block;width:7px;height:7px;border-radius:50%;background:var(--ink)}
.services strong{display:block;color:var(--ink);font-size:14px;font-weight:600;margin-bottom:2px}
.about{display:inline-flex;align-items:center;gap:7px;margin-top:26px;font-size:14px;font-weight:600;color:var(--ink);text-decoration:underline;text-underline-offset:4px}
footer{width:100%;max-width:1240px;margin:0 auto;padding:20px 32px 34px;display:flex;justify-content:space-between;gap:16px;border-top:1px solid var(--line);font-size:12px;color:var(--muted)}
footer a{color:var(--ink-2);text-decoration:none}
footer a:hover{color:var(--ink);text-decoration:underline;text-underline-offset:3px}
@media(max-width:800px){.layout{grid-template-columns:1fr;grid-template-areas:"auth" "intro";gap:28px;max-width:560px;padding:8px 20px 40px;align-items:start}.site-head{padding:20px;flex-wrap:wrap;row-gap:12px}.intro h1{font-size:clamp(34px,9vw,44px)}.services{display:none}footer{padding:18px 20px 28px;flex-wrap:wrap}}
@media(max-width:520px){.head-link{display:none}}
@media(prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto}}
</style></head><body><div class="page"><header class="site-head"><a class="brand" href="https://streetlifting.pro/"><span class="brand-mark" aria-hidden="true">ISF</span><span class="brand-copy"><strong>${copy.brandName}</strong><small>${copy.brandSub}</small></span></a><div class="head-actions"><nav class="lang" aria-label="${copy.switchLabel}"><a href="${ruHref}" hreflang="ru" lang="ru"${locale === 'ru' ? ' aria-current="true"' : ''}>RU</a><a href="${enHref}" hreflang="en" lang="en"${locale === 'en' ? ' aria-current="true"' : ''}>EN</a></nav><a class="head-link" href="https://streetlifting.pro/">${copy.headLink} <span aria-hidden="true">↗</span></a></div></header>
<main class="layout">
<section class="card" aria-labelledby="login-title"><span class="kicker"><i aria-hidden="true"></i>${copy.kicker}</span><h2 id="login-title">${copy.heading}</h2><p class="lede">${copy.lede}</p>
<form id="start-form"><label for="email">${copy.emailLabel}</label><input id="email" name="email" type="email" autocomplete="email" maxlength="254" required><button id="start-button">${copy.sendCode}</button><button id="enter-code-button" class="secondary" type="button">${copy.enterCode}</button></form>
<form id="verify-form" class="hidden"><p id="sent-to" class="sent-to"></p><label for="code">${copy.codeLabel}</label><input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required><button id="verify-button">${copy.continue}</button><button id="restart-button" class="secondary" type="button">${copy.restart}</button></form><p id="message" class="error" role="alert"></p><p class="help">${copy.help}</p><p class="hint">${copy.helpPrefix} <a href="mailto:info@streetlifting.pro">${copy.contact}</a></p></section>
<section class="intro" aria-labelledby="federation-title"><div class="eyebrow">${copy.introEyebrow}</div><h1 id="federation-title">${copy.introTitle1}<br>${copy.introTitle2}</h1><p>${copy.introBody1}</p><p>${copy.introBody2}</p><ul class="services">${copy.services.map((service) => `<li><strong>${service.title}</strong>${service.text}</li>`).join('')}</ul><a class="about" href="https://streetlifting.pro/about/">${copy.about} <span aria-hidden="true">→</span></a></section>
</main><footer><span>${copy.footerOrg}</span><a href="https://streetlifting.pro/">${copy.footerLink} <span aria-hidden="true">→</span></a></footer></div>
<script nonce="${nonce}">(${browserLoginClient.toString()})(${config});</script></body></html>`;
}
