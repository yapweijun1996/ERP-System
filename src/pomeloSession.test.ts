import { createHash, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const configSource = readFileSync('web/public/assets/pomelo-config.js', 'utf8');
const sessionSource = readFileSync('web/public/assets/pomelo-session.js', 'utf8');
const key = 'erp.pomelo-session.v1';
const issuer = 'https://app.pomelostem.com';
const appUrl = 'https://erp.pomelostem.com/';
const osOrigin = 'https://os.pomelostem.com';
const epoch = new Date('2026-12-09T00:00:00Z');

interface Account {
  company_name: string;
  credit?: number | { balance_points?: number; unlimited?: boolean };
}
interface Session {
  signInOpen: boolean;
  initialize(): Promise<string>;
  consumeSignInCallback(): boolean;
  beginSignIn(): Promise<void>;
  getToken(): string;
  isSignedIn(): boolean;
  getAccount(): Account | null;
  creditOf(account: Account | null): { points: number | null; unlimited: boolean };
  refreshAccount(force?: boolean): Promise<Account | null>;
  signOut(): Promise<void>;
  isInOs(): boolean;
  setOsTitle(title: string): Promise<unknown>;
}
interface BridgeRequest { v: number; id: string; type: string; data: unknown }

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const credits = { company_name: 'Pomelo company', credit: { balance_points: 25000 } };

function setup({
  href = appUrl,
  meta = {} as Record<string, string>,
  storage = new Map<string, string>(),
  referrer = '',
  framed = false,
  isPopup = false,
} = {}) {
  const bus = new EventTarget();
  const document = new EventTarget();
  const parent = { postMessage: vi.fn() };
  const popup = { location: { assign: vi.fn() }, close: vi.fn() };
  const assign = vi.fn();
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => json(credits));
  const history = { state: null, replaceState: vi.fn() };
  const context = vm.createContext({
    URL, URLSearchParams, Date, Event, TextEncoder, Uint8Array, btoa,
    setTimeout, clearTimeout, setInterval, crypto: webcrypto,
    addEventListener: bus.addEventListener.bind(bus),
    removeEventListener: bus.removeEventListener.bind(bus),
    dispatchEvent: bus.dispatchEvent.bind(bus),
    document: Object.assign(document, {
      referrer,
      visibilityState: 'visible',
      querySelector: (selector: string) => {
        const name = selector.match(/^meta\[name="(.+)"\]$/)?.[1] ?? '';
        return Object.hasOwn(meta, name) ? { content: meta[name] } : null;
      },
    }),
    location: Object.assign(new URL(href), { assign }),
    history,
    fetch,
    open: vi.fn(() => popup),
    close: vi.fn(),
    opener: isPopup ? {} : null,
    name: isPopup ? 'pomelo-sign-in' : '',
    localStorage: {
      getItem: (name: string) => storage.get(name) ?? null,
      setItem: (name: string, value: string) => storage.set(name, value),
      removeItem: (name: string) => storage.delete(name),
    },
  });
  if (framed) context.parent = parent;
  vm.runInContext(configSource, context);
  vm.runInContext(sessionSource, context);

  function emit(type: string, properties: Record<string, unknown> = {}) {
    bus.dispatchEvent(Object.assign(new Event(type), properties));
  }

  return {
    session: context.PomeloSession as Session, context, fetch, history, parent, popup, assign, bus, storage, emit,
  };
}

const gateOpen = { 'pomelo-signin': '1' };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(epoch);
});
afterEach(() => vi.useRealTimers());

describe('Pomelo satellite session', () => {
  it('closes standalone sign-in by default and limits query-based mock access to loopback', async () => {
    const production = setup({ href: appUrl + '?pomelo_mock=1' });
    expect(production.session.signInOpen).toBe(false);
    expect(Object.isFrozen(production.context.PomeloConfig)).toBe(true);
    expect(Object.isFrozen(production.session)).toBe(true);
    expect(await production.session.initialize()).toBe('');
    await production.session.beginSignIn();
    expect(production.fetch).not.toHaveBeenCalled();
    expect(production.assign).not.toHaveBeenCalled();
    expect(production.storage.has(key)).toBe(false);

    const mock = setup({ href: 'http://localhost:8080/?pomelo_mock=1' });
    expect(mock.session.signInOpen).toBe(true);
    await mock.session.beginSignIn();
    expect(mock.session.getToken()).toBe('pomelo-mock-token');
    expect(mock.session.getAccount()?.company_name).toBe('Pomelo STEM Pte Ltd');
    expect(mock.session.creditOf(mock.session.getAccount())).toEqual({ points: 25000, unlimited: false });
    expect(mock.session.creditOf({ company_name: 'Company', credit: { unlimited: true } }))
      .toEqual({ points: null, unlimited: true });
    expect(mock.session.creditOf({ company_name: 'Company', credit: 12 })).toEqual({ points: 12, unlimited: false });
    expect(setup({ href: 'http://localhost:8080/', storage: mock.storage }).session.isSignedIn()).toBe(false);
    expect(setup({ meta: { 'pomelo-mock': '1' } }).session.signInOpen).toBe(true);
    expect(mock.fetch).not.toHaveBeenCalled();
  });

  it('creates a PKCE S256 authorization request and redeems its state exactly once', async () => {
    const meta = {
      ...gateOpen,
      'erp-base': '/ERP-System/',
      'pomelo-issuer': 'https://issuer.example/',
      'pomelo-gateway': 'https://gateway.example/v1/',
    };
    const startup = setup({ meta });
    await startup.session.beginSignIn();
    const url = new URL(startup.assign.mock.calls[0][0]);
    const { pending } = JSON.parse(startup.storage.get(key) || '{}');
    expect(url.origin + url.pathname).toBe('https://issuer.example/apps/erp/oauth/authorize');
    expect(startup.context.PomeloConfig.GATEWAY).toBe('https://gateway.example/v1');
    expect(pending.verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
    expect(pending.state).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code',
      client_id: 'erp',
      redirect_uri: appUrl + 'ERP-System/',
      scope: 'pomelo.read pomelo.tickets.report',
      resource: 'https://issuer.example/apps/erp',
      state: pending.state,
      code_challenge: createHash('sha256').update(pending.verifier).digest('base64url'),
      code_challenge_method: 'S256',
    });

    const callback = setup({
      href: appUrl + `ERP-System/?code=auth-code&state=${pending.state}&iss=issuer&keep=1#dashboard`,
      meta,
      storage: startup.storage,
    });
    callback.fetch.mockResolvedValueOnce(json({ access_token: 'access', refresh_token: 'refresh', expires_in: 900 }));
    const initialization = callback.session.initialize();
    expect(callback.session.initialize()).toBe(initialization);
    expect(await initialization).toBe('');
    expect(callback.history.replaceState).toHaveBeenCalledWith(null, '', '/ERP-System/?keep=1#dashboard');
    expect(callback.session.getToken()).toBe('access');
    expect(callback.session.consumeSignInCallback()).toBe(true);
    expect(callback.session.consumeSignInCallback()).toBe(false);
    expect(JSON.parse(callback.storage.get(key) || '{}')).not.toHaveProperty('pending');
    const [endpoint, request] = callback.fetch.mock.calls[0];
    expect(endpoint).toBe('https://issuer.example/apps/erp/oauth/token');
    expect(Object.fromEntries(request?.body as URLSearchParams)).toEqual({
      grant_type: 'authorization_code', client_id: 'erp', code: 'auth-code',
      redirect_uri: appUrl + 'ERP-System/', resource: 'https://issuer.example/apps/erp',
      code_verifier: pending.verifier,
    });
    expect(callback.fetch.mock.calls[1]).toEqual([
      'https://issuer.example/apps/api/v1/me',
      expect.objectContaining({ headers: { Authorization: 'Bearer access' } }),
    ]);
  });

  it('stays on the sign-in page when it cannot retain PKCE state', async () => {
    const app = setup({ meta: gateOpen });
    app.context.localStorage.setItem = () => { throw new Error('Storage blocked'); };
    await expect(app.session.beginSignIn()).rejects.toThrow('Allow storage');
    expect(app.assign).not.toHaveBeenCalled();
  });

  it('strips failed callbacks and refuses to exchange an unrecognized or gated state', async () => {
    const pending = { verifier: 'valid-verifier', state: 'known' };
    const storage = new Map([[key, JSON.stringify({ pending })]]);
    for (const [state, meta] of [['wrong', gateOpen], ['known', {}]] as const) {
      const app = setup({ href: appUrl + `?code=auth-code&state=${state}#dashboard`, meta, storage });
      const message = await app.session.initialize();
      if (state === 'wrong') expect(message).toMatch(/could not be verified/);
      expect(app.fetch).not.toHaveBeenCalled();
      expect(app.history.replaceState).toHaveBeenCalledWith(null, '', '/#dashboard');
      expect(app.session.isSignedIn()).toBe(false);
      expect(app.session.consumeSignInCallback()).toBe(false);
    }
  });

  it('opens authorization in a popup and syncs sign-in and sign-out through storage events', async () => {
    const frame = setup({ framed: true, meta: gateOpen });
    const changes = vi.fn();
    frame.bus.addEventListener('pomelo-session-changed', changes);
    await frame.session.initialize();
    const login = frame.session.beginSignIn();
    expect(frame.context.open).toHaveBeenCalledWith('about:blank', 'pomelo-sign-in', 'popup,width=480,height=720');
    await login;
    const authorized = new URL(frame.popup.location.assign.mock.calls[0][0]);
    expect(authorized.origin + authorized.pathname).toBe(issuer + '/apps/erp/oauth/authorize');
    expect(frame.assign).not.toHaveBeenCalled();

    const callback = setup({
      href: appUrl + '?code=popup-code&state=' + authorized.searchParams.get('state'),
      meta: gateOpen,
      isPopup: true,
      storage: frame.storage,
    });
    callback.fetch.mockResolvedValueOnce(json({ access_token: 'popup-access' }));
    expect(await callback.session.initialize()).toBe('');
    expect(callback.context.close).toHaveBeenCalledOnce();
    frame.emit('storage', { key: 'unrelated' });
    expect(frame.session.isSignedIn()).toBe(false);
    frame.emit('storage', { key });
    expect(frame.session.getToken()).toBe('popup-access');
    expect(changes).toHaveBeenCalled();

    await callback.session.signOut();
    frame.emit('storage', { key });
    expect(frame.session.isSignedIn()).toBe(false);
    expect(frame.session.getAccount()).toBeNull();
  });

  it('refreshes two minutes before expiration, refreshes account credit and revokes on sign-out', async () => {
    const tokens = { accessToken: 'old-access', refreshToken: 'old-refresh', expiresAt: +epoch + 300_000 };
    const app = setup({ storage: new Map([[key, JSON.stringify({ tokens })]]) });
    app.fetch.mockImplementation(async (input) => String(input).endsWith('/apps/erp/oauth/token')
      ? json({ access_token: 'new-access', refresh_token: 'new-refresh', expires_in: 900 })
      : json(credits));
    await app.session.initialize();
    expect(app.fetch).toHaveBeenCalledTimes(1);
    expect(await app.session.refreshAccount(true)).toMatchObject(credits);
    expect(await app.session.refreshAccount()).toMatchObject(credits);
    expect(app.fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(179_999);
    expect(app.session.getToken()).toBe('old-access');
    await vi.advanceTimersByTimeAsync(1);
    expect(app.session.getToken()).toBe('new-access');
    const [tokenEndpoint, request] = app.fetch.mock.calls[2];
    expect(tokenEndpoint).toBe(issuer + '/apps/erp/oauth/token');
    expect(Object.fromEntries(request?.body as URLSearchParams)).toMatchObject({
      grant_type: 'refresh_token', refresh_token: 'old-refresh', client_id: 'erp', resource: issuer + '/apps/erp',
    });
    await app.session.signOut();
    expect(app.storage.has(key)).toBe(false);
    expect(app.session.getToken()).toBe('');
    expect(app.fetch).toHaveBeenCalledTimes(3);
  });

  it('discards a refresh result that arrives after sign-out', async () => {
    const tokens = { accessToken: 'access', refreshToken: 'refresh', expiresAt: +epoch + 121_000 };
    const app = setup({ storage: new Map([[key, JSON.stringify({ tokens })]]) });
    let finish!: (response: Response) => void;
    app.fetch.mockImplementation(async (input) => String(input).endsWith('/apps/erp/oauth/token')
      ? new Promise<Response>(resolve => { finish = resolve; }) : json(credits));
    await app.session.initialize();
    await vi.advanceTimersByTimeAsync(1_000);
    await app.session.signOut();
    finish(json({ access_token: 'stale-result', expires_in: 900 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(app.session.isSignedIn()).toBe(false);
    expect(app.storage.has(key)).toBe(false);
  });

  it('serializes a rotating refresh token across tabs with Web Locks', async () => {
    const tokens = { accessToken: 'access', refreshToken: 'rotating', expiresAt: +epoch + 300_000 };
    const storage = new Map([[key, JSON.stringify({ tokens })]]);
    const first = setup({ storage });
    const second = setup({ storage });
    const exchange = vi.fn(() => json({ access_token: 'rotated-access', refresh_token: 'rotated-refresh' }));
    let previous = Promise.resolve();
    const locks = {
      request(_name: string, callback: () => Promise<void>) {
        const current = previous.then(callback);
        previous = current;
        return current;
      },
    };
    for (const tab of [first, second]) {
      tab.context.navigator = { locks };
      tab.fetch.mockImplementation(async (input) => String(input).endsWith('/apps/erp/oauth/token') ? exchange() : json(credits));
      await tab.session.initialize();
    }

    await vi.advanceTimersByTimeAsync(180_000);
    expect(exchange).toHaveBeenCalledOnce();
    expect(first.session.getToken()).toBe('rotated-access');
    expect(second.session.getToken()).toBe('rotated-access');
  });

  it.each([401, 400])('clears the session after an HTTP %s refresh refusal', async (status) => {
    const tokens = { accessToken: 'expired', refreshToken: 'invalid', expiresAt: +epoch - 1_000 };
    const app = setup({ storage: new Map([[key, JSON.stringify({ tokens })]]) });
    app.fetch.mockResolvedValueOnce(json({ error: 'invalid_grant' }, status));
    await app.session.initialize();
    expect(app.fetch).toHaveBeenCalledTimes(1);
    expect(app.session.isSignedIn()).toBe(false);
    expect(app.storage.has(key)).toBe(false);
  });

  it('does not recurse when /me returns 401 for a session without a refresh token', async () => {
    const tokens = { accessToken: 'invalid', expiresAt: +epoch + 300_000 };
    const app = setup({ storage: new Map([[key, JSON.stringify({ tokens })]]) });
    app.fetch.mockImplementation(async () => json({}, 401));
    await app.session.initialize();
    expect(await app.session.refreshAccount(true)).toBeNull();
    expect(app.fetch).toHaveBeenCalledOnce();
    expect(app.session.isSignedIn()).toBe(false);
  });
});

describe('Pomelo OS Bridge v1', () => {
  it.each([
    ['https://os.pomelostem.com.evil.example/', '?host=os', 'untrusted referrer'],
    ['http://localhost:4200/', '?host=os', 'unapproved localhost port'],
    ['https://localhost:4191/', '?host=os', 'wrong localhost scheme'],
    [osOrigin, '', 'missing host flag'],
    ['', '?host=os', 'missing referrer'],
  ])('ignores %s%s (%s)', async (referrer, search) => {
    const app = setup({ href: appUrl + search, referrer, framed: true });
    await app.session.initialize();
    expect(app.parent.postMessage).not.toHaveBeenCalled();
    expect(app.fetch).not.toHaveBeenCalled();
    expect(app.session.isInOs()).toBe(false);
  });

  it.each([osOrigin, 'http://localhost:4197'])('validates the welcome origin and source, then uses only the port from %s', async (origin) => {
    const app = setup({ href: appUrl + '?host=os', referrer: origin + '/workspace', framed: true });
    const port = {
      onmessage: null as ((event: { data: unknown }) => void) | null,
      start: vi.fn(),
      postMessage: vi.fn((request: BridgeRequest) => {
        const data = request.type === 'token.get' ? { accessToken: 'os-access', expiresAt: +epoch + 90_000 } : {};
        port.onmessage?.({ data: { v: 1, id: request.id, ok: true, data } });
      }),
    };
    const waiting = app.session.initialize();
    await vi.advanceTimersByTimeAsync(0);
    expect(app.parent.postMessage).toHaveBeenCalledWith({ pomeloOs: 1, type: 'hello', appId: 'erp', contract: 1 }, origin);
    const welcome = { data: { pomeloOs: 1, type: 'welcome' }, ports: [port] };
    app.emit('message', { ...welcome, origin: 'https://untrusted.example', source: app.parent });
    app.emit('message', { ...welcome, origin, source: {} });
    app.emit('message', { ...welcome, origin, source: app.parent, data: { pomeloOs: 2, type: 'welcome' } });
    expect(port.start).not.toHaveBeenCalled();
    app.emit('message', { ...welcome, origin, source: app.parent });
    await waiting;
    expect(app.session.signInOpen).toBe(false);
    expect(app.session.isInOs()).toBe(true);
    expect(app.session.getToken()).toBe('os-access');
    expect(app.session.consumeSignInCallback()).toBe(false);
    expect(app.session.getAccount()).toMatchObject(credits);
    expect(app.storage.has(key)).toBe(false);
    expect(port.postMessage).toHaveBeenNthCalledWith(1, { v: 1, id: '1', type: 'token.get', data: {} });
    await app.session.setOsTitle('Aria ERP');
    expect(port.postMessage).toHaveBeenNthCalledWith(2, { v: 1, id: '2', type: 'window.set', data: { title: 'Aria ERP' } });
    await app.session.signOut();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(app.session.getToken()).toBe('');
    expect(port.postMessage).toHaveBeenCalledTimes(2);
  });
});
