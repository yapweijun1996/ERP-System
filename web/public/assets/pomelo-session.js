/* Browser OAuth and the Pomelo OS Bridge v1 for the ERP satellite. */
(function (root) {
  'use strict';

  const { APP_ID, ISSUER, SCOPES, BASE_PATH, MOCK, SIGN_IN_OPEN } = root.PomeloConfig;
  // App Contract v1: each satellite has its own OAuth endpoints under /apps/<app id>/oauth.
  const OAUTH_BASE = `${ISSUER}/apps/${APP_ID}/oauth`;
  const SESSION_KEY = 'erp.pomelo-session.v1';
  const SESSION_EVENT = 'pomelo-session-changed';
  const RESOURCE = `${ISSUER}/apps/${APP_ID}`;
  const REDIRECT_URI = `${root.location.origin}${BASE_PATH}`;
  const POPUP_NAME = 'pomelo-sign-in';
  const MOCK_TOKEN = 'pomelo-mock-token';
  const REFRESH_MARGIN_MS = 120_000;
  const RETRY_MS = 30_000;
  const ACCOUNT_MAX_AGE_MS = 60_000;
  const OS_ORIGIN = 'https://os.pomelostem.com';
  const LOCAL_OS = /^http:\/\/localhost:419[0-9]$/;

  let session = readSession() ?? {};
  let sessionStorageWritable = true;
  let initialization;
  let callbackCompleted = false;
  let refreshTimer;
  let refreshing;
  let bridge;
  let bridgeTokens;
  let bridgeAccount;
  let bridgeSignedOut = false;

  function readSession() {
    try {
      const stored = JSON.parse(root.localStorage.getItem(SESSION_KEY) ?? '{}') || {};
      if (!MOCK && stored.tokens?.accessToken === MOCK_TOKEN) return {};
      return stored;
    } catch {
      return undefined;
    }
  }

  function notify() {
    root.dispatchEvent(new Event(SESSION_EVENT));
  }

  function writeSession(value) {
    session = value;
    try {
      if (value.tokens || value.pending) {
        root.localStorage.setItem(SESSION_KEY, JSON.stringify(value));
      } else {
        root.localStorage.removeItem(SESSION_KEY);
      }
      sessionStorageWritable = true;
    } catch {
      // Storage may be unavailable in an embedded or private session.
      sessionStorageWritable = false;
    }
    notify();
  }

  function base64Url(bytes) {
    const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function randomString(length) {
    return base64Url(crypto.getRandomValues(new Uint8Array(length)));
  }

  async function challengeFor(verifier) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    return base64Url(new Uint8Array(digest));
  }

  function getToken() {
    for (const tokens of [bridgeTokens, session.tokens]) {
      if (tokens?.expiresAt > Date.now()) return tokens.accessToken;
    }
    return '';
  }

  function isSignedIn() {
    return Boolean(getToken());
  }

  function getAccount() {
    if (bridgeTokens?.expiresAt > Date.now()) return bridgeAccount ?? null;
    return session.tokens?.expiresAt > Date.now() ? session.account ?? null : null;
  }

  function creditOf(account) {
    const credit = account?.credit;
    return {
      points: Number.isFinite(credit) ? credit
        : Number.isFinite(credit?.balance_points) ? credit.balance_points : null,
      unlimited: credit?.unlimited === true,
    };
  }

  async function beginSignIn() {
    if (!SIGN_IN_OPEN || bridgeTokens?.expiresAt > Date.now()) return;
    if (MOCK) {
      const now = Date.now();
      writeSession({
        tokens: { accessToken: MOCK_TOKEN, expiresAt: now + 365 * 86_400_000 },
        account: {
          sub: 'mock-user',
          company_id: 'mock-company',
          company_name: 'Pomelo STEM Pte Ltd',
          role: 'manager',
          app_id: APP_ID,
          scopes: SCOPES,
          credit: { balance_points: 25_000 },
          fetched_at: now,
        },
      });
      return;
    }

    // Reserve the popup while the click still has user activation.
    const framed = root.parent && root.parent !== root;
    const popup = framed ? root.open('about:blank', POPUP_NAME, 'popup,width=480,height=720') : null;
    try {
      const pending = { verifier: randomString(48), state: randomString(16) };
      const url = new URL(`${OAUTH_BASE}/authorize`);
      url.search = new URLSearchParams({
        response_type: 'code',
        client_id: APP_ID,
        redirect_uri: REDIRECT_URI,
        scope: SCOPES.join(' '),
        state: pending.state,
        code_challenge: await challengeFor(pending.verifier),
        code_challenge_method: 'S256',
        resource: RESOURCE,
      }).toString();
      writeSession({ ...session, pending });
      if (!sessionStorageWritable) throw new Error('Allow storage for this site to sign in with Pomelo.');
      (popup || root).location.assign(url.href);
    } catch (error) {
      popup?.close();
      throw error;
    }
  }

  async function requestTokens(grant, previousRefreshToken) {
    const response = await root.fetch(`${OAUTH_BASE}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: APP_ID, resource: RESOURCE, ...grant }),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || typeof result?.access_token !== 'string' || !result.access_token) {
      throw Object.assign(new Error('Pomelo sign-in failed.'), { status: response.status });
    }
    const expiresIn = Number.isFinite(result.expires_in) ? result.expires_in : 900;
    return {
      accessToken: result.access_token,
      refreshToken: typeof result.refresh_token === 'string' ? result.refresh_token : previousRefreshToken,
      expiresAt: Date.now() + expiresIn * 1000,
    };
  }

  async function completeFromUrl() {
    const url = new URL(root.location.href);
    const code = url.searchParams.get('code');
    const error = url.searchParams.get('error');
    const state = url.searchParams.get('state');
    if (!url.searchParams.has('code') && !url.searchParams.has('error')) return false;

    for (const key of ['code', 'state', 'error', 'error_description', 'iss']) url.searchParams.delete(key);
    root.history.replaceState(root.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    if (!SIGN_IN_OPEN || MOCK) return false;

    const pending = session.pending;
    if (!pending?.verifier || !pending.state || pending.state !== state) {
      throw new Error('Pomelo sign-in could not be verified. Sign in again.');
    }
    const callbackSession = { tokens: session.tokens, account: session.account };
    writeSession(callbackSession);
    if (error === 'access_denied') {
      throw new Error('Pomelo sign-in was cancelled, or this app is not enabled for your company.');
    }
    if (error || !code) throw new Error('Pomelo sign-in failed.');

    const tokens = await requestTokens({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: pending.verifier,
    });
    if (session !== callbackSession) return false;
    writeSession({ tokens });
    return true;
  }

  function scheduleRefresh(retry = false) {
    clearTimeout(refreshTimer);
    const tokens = session.tokens;
    if (!tokens) return;
    const remaining = tokens.expiresAt - Date.now();
    if (tokens.refreshToken && !MOCK) {
      const delay = retry ? RETRY_MS : Math.max(0, remaining - REFRESH_MARGIN_MS);
      refreshTimer = setTimeout(() => {
        if (tokens.expiresAt <= Date.now()) notify();
        void refreshTokens();
      }, remaining > 0 && retry ? Math.min(delay, remaining) : delay);
    } else if (remaining > 0) {
      // Browser timers use a signed 32-bit delay.
      refreshTimer = setTimeout(() => {
        if (tokens.expiresAt <= Date.now()) notify();
        else scheduleRefresh();
      }, Math.min(remaining, 2_147_483_647));
    }
  }

  async function refreshTokens() {
    const tokens = session.tokens;
    if (!tokens?.refreshToken || MOCK) return;
    if (refreshing?.tokens === tokens) return refreshing.promise;

    const renew = async () => {
      // Another tab may have rotated or removed the token while we waited.
      if (session.tokens !== tokens || !keepCurrentStoredSession(tokens)) return;
      const updated = await requestTokens({
        grant_type: 'refresh_token',
        refresh_token: tokens.refreshToken,
      }, tokens.refreshToken);
      if (session.tokens !== tokens || !keepCurrentStoredSession(tokens)) return;
      writeSession({ ...session, tokens: updated });
      scheduleRefresh(updated.expiresAt - Date.now() <= REFRESH_MARGIN_MS);
    };
    // Serialize rotating refresh tokens across tabs where Web Locks is available.
    const locks = root.navigator?.locks;
    const request = locks ? locks.request(SESSION_KEY, renew) : renew();
    const promise = request.catch((error) => {
      if (session.tokens !== tokens || !keepCurrentStoredSession(tokens)) return;
      if (error.status === 400 || error.status === 401) {
        writeSession({ pending: session.pending });
      } else {
        scheduleRefresh(true);
      }
    }).finally(() => {
      if (refreshing?.promise === promise) refreshing = undefined;
    });
    refreshing = { tokens, promise };
    return promise;
  }

  async function refreshAccount(force = false, retryAfterRefresh = true) {
    const token = getToken();
    const account = getAccount();
    if (!token || (MOCK && token === MOCK_TOKEN)) return account;
    if (!force && account?.fetched_at && Date.now() - account.fetched_at < ACCOUNT_MAX_AGE_MS) return account;

    const ownTokens = bridgeTokens?.accessToken !== token && session.tokens?.accessToken === token
      ? session.tokens : undefined;
    try {
      const response = await root.fetch(`${ISSUER}/apps/api/v1/me`, {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
      });
      if (getToken() !== token) return getAccount();
      if (!ownTokens && (response.status === 401 || response.status === 403)) {
        bridgeTokens = undefined;
        bridgeAccount = undefined;
        bridgeSignedOut = true;
        notify();
      } else if (ownTokens && response.status === 401) {
        if (ownTokens.refreshToken && retryAfterRefresh) {
          await refreshTokens();
          if (getToken() && getToken() !== token) return refreshAccount(true, false);
        } else if (session.tokens === ownTokens && keepCurrentStoredSession(ownTokens)) {
          clearTimeout(refreshTimer);
          writeSession({ pending: session.pending });
        }
      } else if (response.ok) {
        const result = await response.json();
        if (getToken() !== token || !result || typeof result !== 'object' || Array.isArray(result)) return getAccount();

        const updated = { ...result, fetched_at: Date.now() };
        if (ownTokens) {
          if (keepCurrentStoredSession(ownTokens)) writeSession({ ...session, account: updated });
        } else {
          bridgeAccount = updated;
          notify();
        }
      }
    } catch {
      // An offline account read can reuse the last successful balance.
    }
    return getAccount();
  }

  async function signOut() {
    callbackCompleted = false;
    bridgeSignedOut = true;
    bridgeTokens = undefined;
    bridgeAccount = undefined;
    clearTimeout(refreshTimer);
    writeSession({});

    // Pomelo has no app token revocation endpoint yet; sign-out clears the local session only.
  }

  async function connectOsBridge() {
    if (!root.parent || root.parent === root) return null;
    let origin;
    try {
      if (new URL(root.location.href).searchParams.get('host') !== 'os') return null;
      origin = new URL(root.document.referrer).origin;
    } catch {
      return null;
    }
    if (origin !== OS_ORIGIN && !LOCAL_OS.test(origin)) return null;

    const port = await new Promise((resolve) => {
      function finish(port) {
        clearTimeout(timer);
        root.removeEventListener('message', welcome);
        resolve(port);
      }

      function welcome(event) {
        if (event.source !== root.parent || event.origin !== origin ||
            event.data?.pomeloOs !== 1 || event.data.type !== 'welcome' || !event.ports?.[0]) return;
        finish(event.ports[0]);
      }

      const timer = setTimeout(() => finish(null), 3_000);
      root.addEventListener('message', welcome);
      try {
        root.parent.postMessage({ pomeloOs: 1, type: 'hello', appId: APP_ID, contract: 1 }, origin);
      } catch {
        finish(null);
      }
    });
    if (!port) return null;

    let nextId = 0;
    const pending = new Map();
    port.onmessage = ({ data: message }) => {
      if (message?.v !== 1 || message.type === 'event' || typeof message.ok !== 'boolean') return;
      const request = pending.get(message.id);
      if (!request) return;
      pending.delete(message.id);
      clearTimeout(request.timer);
      if (message.ok) request.resolve(message.data);
      else request.reject(new Error('Pomelo OS request failed.'));
    };
    port.start();

    return (type, data) => new Promise((resolve, reject) => {
      const id = String(++nextId);
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('Pomelo OS request timed out.'));
      }, 10_000);
      pending.set(id, { resolve, reject, timer });
      try {
        port.postMessage({ v: 1, id, type, data });
      } catch (error) {
        clearTimeout(timer);
        pending.delete(id);
        reject(error);
      }
    });
  }

  async function pullBridgeToken() {
    if (bridgeSignedOut) return;
    if (bridgeTokens?.expiresAt - Date.now() > 60_000) {
      if (!bridgeAccount && bridgeTokens.accessToken === getToken()) await refreshAccount();
      return;
    }
    const previous = bridgeTokens?.accessToken;
    try {
      const token = await bridge('token.get', {});
      if (bridgeSignedOut) return;
      const expiresAt = typeof token?.expiresAt === 'number' ? token.expiresAt : Date.parse(token?.expiresAt);
      bridgeTokens = typeof token?.accessToken === 'string' && expiresAt > Date.now()
        ? { accessToken: token.accessToken, expiresAt } : undefined;
    } catch {
      if (bridgeTokens?.expiresAt <= Date.now()) bridgeTokens = undefined;
    }
    if (bridgeTokens?.accessToken !== previous) {
      bridgeAccount = undefined;
      if (bridgeTokens?.accessToken === getToken()) await refreshAccount(true);
      notify();
    }
  }

  function refreshWhenVisible() {
    if (session.tokens && session.tokens.expiresAt - Date.now() < REFRESH_MARGIN_MS) {
      return refreshTokens();
    }
  }

  function sameTokens(left, right) {
    return left?.accessToken === right?.accessToken && left?.refreshToken === right?.refreshToken &&
      left?.expiresAt === right?.expiresAt;
  }

  function keepCurrentStoredSession(tokens) {
    if (!sessionStorageWritable) return true;
    const stored = readSession();
    if (!stored || sameTokens(stored.tokens, tokens)) return true;
    applyStoredSession(stored);
    return false;
  }

  function applyStoredSession(stored) {
    const previous = session.tokens;
    if (sameTokens(stored.tokens, previous)) stored.tokens = previous;
    session = stored;
    scheduleRefresh();
    notify();
    if (session.tokens !== previous) void refreshAccount();
  }

  function syncFromStorage(event) {
    if (event.key !== SESSION_KEY && event.key !== null) return;
    const stored = readSession();
    if (stored) applyStoredSession(stored);
  }

  async function start() {
    root.addEventListener('storage', syncFromStorage);
    root.document.addEventListener('visibilitychange', () => {
      if (root.document.visibilityState === 'visible') void refreshWhenVisible();
    });
    const osConnection = connectOsBridge().catch(() => null).then(async (connection) => {
      if (!connection) return;
      bridge = connection;
      await pullBridgeToken();
      setInterval(() => void pullBridgeToken(), RETRY_MS);
    });

    let signInError = '';
    try {
      const completed = await completeFromUrl();
      if (completed && root.opener && root.name === POPUP_NAME) {
        root.close();
        return '';
      }
      callbackCompleted = completed;
    } catch (error) {
      signInError = error.message || 'Pomelo sign-in failed.';
    }

    await refreshWhenVisible();
    // A failed startup refresh has already set a retry timer.
    if (refreshTimer === undefined) scheduleRefresh();
    if (session.tokens?.expiresAt > Date.now()) void refreshAccount(true);

    await osConnection;
    return signInError;
  }

  root.PomeloSession = Object.freeze({
    SESSION_KEY,
    SESSION_EVENT,
    signInOpen: SIGN_IN_OPEN,
    initialize() {
      initialization ??= start();
      return initialization;
    },
    // Only a verified callback in this document may start an ERP session without a click.
    consumeSignInCallback() {
      const completed = callbackCompleted;
      callbackCompleted = false;
      return completed;
    },
    getToken,
    isSignedIn,
    getAccount,
    refreshAccount: (force) => refreshAccount(force),
    creditOf,
    beginSignIn,
    signOut,
    isInOs: () => Boolean(bridge),
    setOsTitle: (title) => bridge?.('window.set', { title }).catch(() => undefined),
  });
})(globalThis);
