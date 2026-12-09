import { describe, expect, it } from 'vitest';
import { loginCopy, loginLanguageLinks, loginLocaleFromRequest } from './login-copy.js';
import { renderBrowserLoginPage } from './browser-login.js';

describe('ISF ID login locale', () => {
  it('prefers an explicit supported lang query', () => {
    expect(loginLocaleFromRequest({ lang: 'ru' }, 'en-US,en;q=0.9')).toBe('ru');
    expect(loginLocaleFromRequest({ lang: 'en' }, 'ru-RU,ru;q=0.9')).toBe('en');
    expect(loginLocaleFromRequest({ lang: 'de' }, 'ru-RU')).toBe('ru');
  });

  it('falls back to the primary browser language and defaults to English', () => {
    expect(loginLocaleFromRequest({}, 'ru-RU,ru;q=0.9,en;q=0.8')).toBe('ru');
    expect(loginLocaleFromRequest({}, ['ru', 'en'])).toBe('ru');
    expect(loginLocaleFromRequest({}, 'de-DE,de;q=0.9')).toBe('en');
    expect(loginLocaleFromRequest({})).toBe('en');
  });

  it('builds language links that keep the relying-party query', () => {
    const links = loginLanguageLinks(
      '/login?audience=streetlifting-app&return_to=https%3A%2F%2Fstreetlifting.app%2F',
    );
    expect(links.ru).toBe(
      '/login?audience=streetlifting-app&return_to=https%3A%2F%2Fstreetlifting.app%2F&lang=ru',
    );
    expect(links.en).toBe(
      '/login?audience=streetlifting-app&return_to=https%3A%2F%2Fstreetlifting.app%2F&lang=en',
    );
  });

  it('keeps OAuth authorization parameters when switching the language', () => {
    const links = loginLanguageLinks(
      '/oauth/authorize?response_type=code&client_id=streetlifting-pro&redirect_uri=https%3A%2F%2Fstreetlifting.pro%2Fpassport%2Fcallback%2F&code_challenge=abc&code_challenge_method=S256',
    );
    expect(links.ru).toContain('/oauth/authorize?');
    expect(links.ru).toContain('client_id=streetlifting-pro');
    expect(links.ru).toContain('code_challenge=abc');
    expect(links.ru).toContain('lang=ru');
    expect(links.en).toContain('lang=en');
  });

  it('has complete Russian and English page copy', () => {
    expect(loginCopy('ru').heading).toBe('Вход в Passport');
    expect(loginCopy('en').heading).toBe('Sign in to your Passport');
    expect(loginCopy('ru').client.sendCode).toBe('Отправить код');
    expect(loginCopy('en').client.sendCode).toBe('Send code');
    expect(loginCopy('ru').client.sentTo).toContain('{email}');
    expect(loginCopy('ru').services).toHaveLength(loginCopy('en').services.length);
  });
});

describe('localized login page rendering', () => {
  const party = {
    audience: 'streetlifting-app',
    returnTo: 'https://streetlifting.app/',
  };

  it('renders the Russian page with a working language switcher', () => {
    const html = renderBrowserLoginPage(party, 'test', undefined, 'ru', {
      ru: '/login?audience=streetlifting-app&lang=ru',
      en: '/login?audience=streetlifting-app&lang=en',
    });
    expect(html).toContain('<html lang="ru">');
    expect(html).toContain('Вход в Passport');
    expect(html).toContain('Отправить код');
    expect(html).toContain('aria-current="true">RU</a>');
    expect(html).toContain('href="/login?audience=streetlifting-app&amp;lang=en"');
    expect(html).toContain('data:font/woff2;base64,');
  });

  it('keeps the English rendering as the default for existing integrations', () => {
    const html = renderBrowserLoginPage(party, 'test');
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('Sign in to your Passport');
    expect(html).toContain('aria-current="true">EN</a>');
    expect(html).not.toContain('Вход в Passport');
  });
});
