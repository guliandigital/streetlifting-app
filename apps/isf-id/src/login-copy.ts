/** RU/EN copy for the ISF ID browser sign-in page and its client script. */
export type LoginLocale = 'ru' | 'en';

export interface LoginClientCopy {
  sendingCode: string;
  sendCode: string;
  checkingCode: string;
  continue: string;
  sentTo: string;
  enterLatestCode: string;
  requestTimeout: string;
  connection: string;
  unexpected: string;
  tooMany: string;
  retryIn: string;
  waitBeforeRetry: string;
  unavailable: string;
  invalidCode: string;
  unableToContinue: string;
  sessionCheck: string;
  unableToSend: string;
  afterSendHint: string;
  unableToContinueGeneric: string;
}

export interface LoginCopy {
  htmlLang: LoginLocale;
  title: string;
  description: string;
  brandName: string;
  brandSub: string;
  headLink: string;
  switchLabel: string;
  kicker: string;
  heading: string;
  lede: string;
  emailLabel: string;
  sendCode: string;
  enterCode: string;
  codeLabel: string;
  continue: string;
  restart: string;
  help: string;
  helpPrefix: string;
  contact: string;
  introEyebrow: string;
  introTitle1: string;
  introTitle2: string;
  introBody1: string;
  introBody2: string;
  services: readonly { title: string; text: string }[];
  about: string;
  footerOrg: string;
  footerLink: string;
  client: LoginClientCopy;
}

const ENGLISH: LoginCopy = {
  htmlLang: 'en',
  title: 'ISF ID — International Streetlifting Federation',
  description:
    'Sign in to ISF Passport, the account for International Streetlifting Federation services.',
  brandName: 'ISF ID',
  brandSub: 'International Streetlifting Federation',
  headLink: 'streetlifting.pro',
  switchLabel: 'Language',
  kicker: 'ISF ID / Passport',
  heading: 'Sign in to your Passport',
  lede: 'Enter your email. We will send you a six-digit sign-in code. No password needed.',
  emailLabel: 'Email',
  sendCode: 'Send code',
  enterCode: 'I already have a code',
  codeLabel: 'Six-digit code',
  continue: 'Continue',
  restart: 'Use another email',
  help: 'New to ISF? Your account is created when you verify your email. No separate registration is needed.',
  helpPrefix: 'Need help?',
  contact: 'Contact ISF',
  introEyebrow: 'International Streetlifting Federation',
  introTitle1: 'Your federation.',
  introTitle2: 'Your ISF Passport.',
  introBody1:
    'ISF is the international governing body for streetlifting: competition rules, referee standards, records and national federations.',
  introBody2:
    'ISF ID is your account for federation services, whether you are an athlete, referee, competition secretary or organizer.',
  services: [
    { title: 'Learn and certify', text: 'Courses, examinations and your certificates.' },
    {
      title: 'Manage your federation profile',
      text: 'Your Passport, applications and documents.',
    },
  ],
  about: 'About the federation',
  footerOrg: 'International Streetlifting Federation',
  footerLink: 'Visit the official website',
  client: {
    sendingCode: 'Sending code…',
    sendCode: 'Send code',
    checkingCode: 'Checking code…',
    continue: 'Continue',
    sentTo: 'We sent a code to {email}.',
    enterLatestCode: 'Enter the latest code sent to {email}.',
    requestTimeout: 'The request took too long. Please try again.',
    connection: 'Unable to connect. Check your connection and try again.',
    unexpected: 'Unexpected sign-in response. Please try again.',
    tooMany: 'Too many attempts. ',
    retryIn: 'Try again in {seconds} seconds.',
    waitBeforeRetry: 'Please wait before trying again.',
    unavailable: 'Sign-in is temporarily unavailable. Please try again shortly.',
    invalidCode: 'The code is invalid or expired. Check the latest email or request a new code.',
    unableToContinue: 'Unable to continue right now. Please try again.',
    sessionCheck:
      'We could not check your existing session. You can still sign in with your email.',
    unableToSend: 'Unable to send a code. Check your connection and try again.',
    afterSendHint: ' If a code arrived, choose “I already have a code”.',
    unableToContinueGeneric: 'Unable to continue. Check your connection and try again.',
  },
};

const RUSSIAN: LoginCopy = {
  htmlLang: 'ru',
  title: 'ISF ID — Международная федерация стритлифтинга',
  description: 'Вход в ISF Passport — аккаунт для сервисов Международной федерации стритлифтинга.',
  brandName: 'ISF ID',
  brandSub: 'Международная федерация стритлифтинга',
  headLink: 'streetlifting.pro',
  switchLabel: 'Язык',
  kicker: 'ISF ID / Passport',
  heading: 'Вход в Passport',
  lede: 'Введите email — мы отправим шестизначный код для входа. Пароль не нужен.',
  emailLabel: 'Email',
  sendCode: 'Отправить код',
  enterCode: 'У меня уже есть код',
  codeLabel: 'Шестизначный код',
  continue: 'Продолжить',
  restart: 'Другой email',
  help: 'Впервые в ISF? Аккаунт создаётся после подтверждения email. Отдельная регистрация не нужна.',
  helpPrefix: 'Нужна помощь?',
  contact: 'Написать в ISF',
  introEyebrow: 'Международная федерация стритлифтинга',
  introTitle1: 'Ваша федерация.',
  introTitle2: 'Ваш ISF Passport.',
  introBody1:
    'ISF — международная руководящая организация стритлифтинга: правила соревнований, стандарты судейства, рекорды и национальные федерации.',
  introBody2:
    'ISF ID — ваш аккаунт для сервисов федерации: спортсмен, судья, секретарь соревнований или организатор.',
  services: [
    { title: 'Обучение и сертификация', text: 'Курсы, экзамены и сертификаты.' },
    { title: 'Профиль в федерации', text: 'Passport, заявки и документы.' },
  ],
  about: 'О федерации',
  footerOrg: 'Международная федерация стритлифтинга',
  footerLink: 'Официальный сайт',
  client: {
    sendingCode: 'Отправляем код…',
    sendCode: 'Отправить код',
    checkingCode: 'Проверяем код…',
    continue: 'Продолжить',
    sentTo: 'Код отправлен на {email}.',
    enterLatestCode: 'Введите последний код, отправленный на {email}.',
    requestTimeout: 'Запрос занял слишком много времени. Повторите попытку.',
    connection: 'Не удалось подключиться. Проверьте соединение и повторите.',
    unexpected: 'Неожиданный ответ сервера входа. Повторите попытку.',
    tooMany: 'Слишком много попыток. ',
    retryIn: 'Повторите через {seconds} с.',
    waitBeforeRetry: 'Подождите перед следующей попыткой.',
    unavailable: 'Вход временно недоступен. Попробуйте чуть позже.',
    invalidCode: 'Код неверный или истёк. Проверьте последнее письмо или запросите новый код.',
    unableToContinue: 'Сейчас не удалось продолжить. Повторите попытку.',
    sessionCheck: 'Не удалось проверить текущую сессию. Вы всё равно можете войти по email.',
    unableToSend: 'Не удалось отправить код. Проверьте соединение и повторите.',
    afterSendHint: ' Если код уже пришёл, выберите «У меня уже есть код».',
    unableToContinueGeneric: 'Не удалось продолжить. Проверьте соединение и повторите.',
  },
};

export function loginCopy(locale: LoginLocale): LoginCopy {
  return locale === 'ru' ? RUSSIAN : ENGLISH;
}

/** Query `lang` wins; otherwise the browser language decides (any `ru*` tag means Russian). */
export function loginLocaleFromRequest(
  query: unknown,
  acceptLanguage?: string | string[],
): LoginLocale {
  const requested = (query as { lang?: unknown } | null | undefined)?.lang;
  if (requested === 'ru' || requested === 'en') return requested;
  const header = Array.isArray(acceptLanguage) ? acceptLanguage[0] : acceptLanguage;
  const primary = header?.split(',')[0]?.trim().toLowerCase() ?? '';
  return primary.startsWith('ru') ? 'ru' : 'en';
}

/**
 * RU/EN links that keep the current sign-in query (audience, return_to, OAuth PKCE parameters),
 * so switching the language never loses the relying-party context.
 */
export function loginLanguageLinks(rawUrl: string | undefined): { ru: string; en: string } {
  let url: URL;
  try {
    url = new URL(rawUrl ?? '/login', 'https://isf-id.invalid');
  } catch {
    url = new URL('/login', 'https://isf-id.invalid');
  }
  const link = (lang: LoginLocale) => {
    const query = new URLSearchParams(url.search);
    query.set('lang', lang);
    return `${url.pathname}?${query.toString()}`;
  };
  return { ru: link('ru'), en: link('en') };
}
