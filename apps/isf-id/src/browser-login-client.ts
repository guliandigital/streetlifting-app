import type { LoginClientCopy } from './login-copy.js';

interface BrowserLoginConfig {
  audience: string;
  returnTo: string;
  authorizationUrl?: string;
  copy: LoginClientCopy;
}

/** Serialized into the login page: keep every runtime dependency inside this function. */
export function browserLoginClient(config: BrowserLoginConfig): void {
  const copy = config.copy;
  const fill = (template: string, values: Record<string, string | number>) =>
    template.replace(/\{(\w+)\}/g, (_match, key: string) => String(values[key] ?? ''));
  const startForm = document.getElementById('start-form') as HTMLFormElement;
  const verifyForm = document.getElementById('verify-form') as HTMLFormElement;
  const email = document.getElementById('email') as HTMLInputElement;
  const code = document.getElementById('code') as HTMLInputElement;
  const message = document.getElementById('message') as HTMLElement;
  const sentTo = document.getElementById('sent-to') as HTMLElement;
  const startButton = document.getElementById('start-button') as HTMLButtonElement;
  const verifyButton = document.getElementById('verify-button') as HTMLButtonElement;
  const restartButton = document.getElementById('restart-button') as HTMLButtonElement;
  const enterCodeButton = document.getElementById('enter-code-button') as HTMLButtonElement;
  let revision = 0;
  let active: AbortController | undefined;
  let busy = '';
  const retryUntil = { start: 0, verify: 0 };
  const retryTimers: Partial<Record<'start' | 'verify', ReturnType<typeof setTimeout>>> = {};

  const renderButtons = () => {
    startButton.disabled = busy === 'start' || retryUntil.start > Date.now();
    verifyButton.disabled = busy === 'verify' || retryUntil.verify > Date.now();
    startButton.textContent = busy === 'start' ? copy.sendingCode : copy.sendCode;
    verifyButton.textContent = busy === 'verify' ? copy.checkingCode : copy.continue;
    startButton.setAttribute('aria-busy', String(busy === 'start'));
    verifyButton.setAttribute('aria-busy', String(busy === 'verify'));
  };
  const cancel = () => {
    revision++;
    active?.abort();
    active = undefined;
    busy = '';
    renderButtons();
  };
  const begin = (kind: string) => {
    cancel();
    active = new AbortController();
    busy = kind;
    renderButtons();
    return { revision, controller: active };
  };
  type Operation = ReturnType<typeof begin>;
  const current = (operation: Operation) => operation.revision === revision;
  const finish = (operation: Operation) => {
    if (!current(operation)) return;
    busy = '';
    active = undefined;
    renderButtons();
  };
  const showCode = (delivered: boolean) => {
    startForm.classList.add('hidden');
    verifyForm.classList.remove('hidden');
    sentTo.textContent = fill(delivered ? copy.sentTo : copy.enterLatestCode, {
      email: email.value.trim(),
    });
    code.focus();
  };
  const throttle = (response: Response, operation: Operation) => {
    const value = response.headers.get('retry-after');
    if (response.status !== 429 || !value || !current(operation)) return;
    const seconds = /^\d+$/.test(value.trim())
      ? Number(value) * 1000
      : Date.parse(value) - Date.now();
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    const kind = busy === 'verify' ? 'verify' : 'start';
    retryUntil[kind] = Date.now() + seconds;
    clearTimeout(retryTimers[kind]);
    retryTimers[kind] = setTimeout(renderButtons, Math.min(seconds, 2_147_483_647));
    renderButtons();
  };
  const request = async (
    path: string,
    options: RequestInit,
    operation: Operation,
    signedOutIsExpected = false,
  ): Promise<Record<string, unknown> | null> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(copy.requestTimeout));
        operation.controller.abort();
      }, 20_000);
    });
    try {
      return await Promise.race([
        (async () => {
          let response: Response;
          try {
            response = await fetch(path, {
              ...options,
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json', ...options.headers },
              signal: operation.controller.signal,
            });
          } catch {
            throw new Error(copy.connection);
          }
          if (signedOutIsExpected && response.status === 401) return null;
          throttle(response, operation);
          let body: unknown;
          try {
            body = await response.json();
          } catch {
            if (response.ok) throw new Error(copy.unexpected);
          }
          if (!response.ok) {
            if (response.status === 429) {
              const wait =
                Math.ceil(Math.max(retryUntil.start, retryUntil.verify) - Date.now()) / 1000;
              throw new Error(
                copy.tooMany +
                  (wait > 0
                    ? fill(copy.retryIn, { seconds: Math.ceil(wait) })
                    : copy.waitBeforeRetry),
              );
            }
            if (response.status === 503) {
              throw new Error(copy.unavailable);
            }
            if (response.status === 401) {
              throw new Error(copy.invalidCode);
            }
            throw new Error(copy.unableToContinue);
          }
          if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new Error(copy.unexpected);
          }
          return body as Record<string, unknown>;
        })(),
        deadline,
      ]);
    } finally {
      clearTimeout(timer);
    }
  };
  const hasAccount = (body: Record<string, unknown> | null) => {
    const account = body?.account as { id?: unknown } | undefined;
    return typeof account?.id === 'string' && account.id.length > 0;
  };
  const complete = async (operation: Operation) => {
    if (!current(operation)) return;
    if (config.authorizationUrl) {
      window.location.replace(config.authorizationUrl);
      return;
    }
    const body = await request(
      '/sso/launch',
      {
        method: 'POST',
        body: JSON.stringify({ audience: config.audience }),
      },
      operation,
    );
    if (!body || typeof body.token !== 'string' || !body.token) {
      throw new Error(copy.unexpected);
    }
    if (!current(operation)) return;
    const destination = new URL(config.returnTo);
    destination.hash = 'isf_assertion=' + encodeURIComponent(body.token);
    window.location.replace(destination.toString());
  };

  const bootstrap = async () => {
    const operation = begin('bootstrap');
    try {
      const body = await request('/auth/me', { method: 'GET' }, operation, true);
      if (body === null) return;
      if (!hasAccount(body)) throw new Error(copy.unexpected);
      await complete(operation);
    } catch {
      if (current(operation)) {
        message.textContent = copy.sessionCheck;
      }
    } finally {
      finish(operation);
    }
  };
  void bootstrap();

  startForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy === 'start' || retryUntil.start > Date.now()) return;
    const operation = begin('start');
    message.textContent = '';
    try {
      const body = await request(
        '/auth/email/start',
        {
          method: 'POST',
          body: JSON.stringify({ email: email.value.trim() }),
        },
        operation,
      );
      if (body?.status !== 'sent') throw new Error(copy.unexpected);
      if (current(operation)) showCode(true);
    } catch (error) {
      if (current(operation)) {
        message.textContent =
          (error instanceof Error ? error.message : copy.unableToSend) + copy.afterSendHint;
      }
    } finally {
      finish(operation);
    }
  });
  verifyForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy === 'verify' || retryUntil.verify > Date.now()) return;
    const operation = begin('verify');
    message.textContent = '';
    try {
      const body = await request(
        '/auth/email/verify',
        {
          method: 'POST',
          body: JSON.stringify({ email: email.value.trim(), code: code.value.trim() }),
        },
        operation,
      );
      if (!hasAccount(body)) throw new Error(copy.unexpected);
      await complete(operation);
    } catch (error) {
      if (current(operation)) {
        message.textContent = error instanceof Error ? error.message : copy.unableToContinueGeneric;
      }
    } finally {
      finish(operation);
    }
  });
  enterCodeButton.addEventListener('click', () => {
    if (!email.reportValidity()) return;
    cancel();
    message.textContent = '';
    showCode(false);
  });
  restartButton.addEventListener('click', () => {
    cancel();
    verifyForm.classList.add('hidden');
    startForm.classList.remove('hidden');
    code.value = '';
    message.textContent = '';
    email.focus();
  });
  email.addEventListener('input', () => {
    cancel();
    retryUntil.start = retryUntil.verify = 0;
    renderButtons();
    message.textContent = '';
  });
}
