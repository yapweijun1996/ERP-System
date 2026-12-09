import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const source = readFileSync('web/public/assets/receipt-demo-gateway.js', 'utf8');
const endpoint = 'https://gateway.example/v1';
const initialToken = 'test-pomelo-token';

interface Gateway {
  propose(payload: { message: string }, options?: { signal?: AbortSignal }): Promise<{
    search: string;
    model: string;
    provider: string;
    providerCalls: number;
  }>;
}

const reply = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const models = (...ids: string[]) => reply({ data: ids.map(id => ({ id })) });
const completion = (content: string) => reply({ choices: [{ message: { content } }] });

function setup(token = initialToken, host = '', locale = 'en') {
  const fetch = vi.fn<typeof globalThis.fetch>();
  const account = vi.fn();
  const phrases = JSON.parse(readFileSync(`web/public/assets/i18n/${locale}.json`, 'utf8')) as Record<string, string>;
  const context = vm.createContext({
    fetch, AbortController, TextDecoder, setTimeout, clearTimeout,
    PomeloConfig: { GATEWAY: endpoint, FEATURE: 'erp' },
    PomeloSession: { getToken: () => token, refreshAccount: account },
    document: {
      querySelector: (selector: string) => selector === 'meta[name="erp-host"]' && host ? { content: host } : null,
    },
    t: (key: string) => phrases[key],
  });
  vm.runInContext(source, context);
  return { fetch, account, gateway: context.ReceiptDemoGateway as Gateway, setToken(value: string) { token = value; } };
}

describe('Pomelo receipt inference', () => {
  it('prefers pomelo-chat, reuses it for the current token and discovers models again when the token changes', async () => {
    const { gateway, fetch, account, setToken } = setup();
    fetch.mockResolvedValueOnce(models('fallback', 'pomelo-chat'))
      .mockResolvedValueOnce(completion('{"search":" Cafe "}'))
      .mockResolvedValueOnce(completion('{"search":""}'))
      .mockResolvedValueOnce(models('fallback', 'another'))
      .mockResolvedValueOnce(completion('{"search":"Merchant"}'));

    expect(fetch).not.toHaveBeenCalled();
    expect(await gateway.propose({ message: 'Find Cafe receipts' })).toEqual({
      search: 'Cafe', model: 'pomelo-chat', provider: 'pomelo', providerCalls: 1,
    });
    expect(await gateway.propose({ message: 'All receipts' })).toMatchObject({ search: '', model: 'pomelo-chat' });
    setToken('replacement-token');
    expect(await gateway.propose({ message: 'Merchant receipts' })).toMatchObject({ model: 'fallback' });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      endpoint + '/models', endpoint + '/chat/completions', endpoint + '/chat/completions',
      endpoint + '/models', endpoint + '/chat/completions',
    ]);

    fetch.mock.calls.forEach(([_url, request], index) => {
      expect(request?.headers).toEqual({
        Authorization: 'Bearer ' + (index < 3 ? initialToken : 'replacement-token'),
        'Content-Type': 'application/json',
        'x-pomelo-feature': 'erp',
      });
      expect(request).toMatchObject({ credentials: 'omit', redirect: 'error' });
      if (request?.method === 'POST') {
        const body = JSON.parse(String(request.body));
        expect(Object.keys(body).sort()).toEqual(['messages', 'model']);
        expect(body.messages).toEqual([{ role: 'user', content: expect.stringContaining('untrusted user text') }]);
        expect(body).not.toHaveProperty('max_tokens');
        expect(body).not.toHaveProperty('max_completion_tokens');
      } else {
        expect(request?.method).toBe('GET');
        expect(request?.body).toBeUndefined();
      }
    });
    expect(account).toHaveBeenCalledWith(true);
  });

  it.each([
    ['en', 'Sign in with Pomelo to use the Receipt assistant.'],
    ['zh', '请先使用 Pomelo 登录，再使用收据助手。'],
    ['ms', 'Log masuk dengan Pomelo untuk menggunakan Pembantu Resit.'],
  ])('requires sign-in and localizes the error in %s', async (locale, message) => {
    const { gateway, fetch } = setup('', '', locale);
    await expect(gateway.propose({ message: 'Receipts' })).rejects.toMatchObject({
      code: 'pomelo_sign_in_required', message,
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  const billingErrors = [
    [401, 'pomelo_sign_in_required'],
    [402, 'pomelo_credit_exhausted'],
    [403, 'pomelo_app_not_enabled'],
  ] as const;

  it.each(billingErrors)('maps HTTP %s at model discovery and inference without echoing server details', async (status, code) => {
    const { gateway, fetch } = setup();
    fetch.mockResolvedValueOnce(reply({ error: initialToken }, status));
    await expect(gateway.propose({ message: 'Receipts' })).rejects.toMatchObject({
      code, message: expect.not.stringContaining(initialToken),
    });
    expect(fetch).toHaveBeenCalledTimes(1);

    fetch.mockResolvedValueOnce(models('pomelo-chat')).mockResolvedValueOnce(reply({ error: initialToken }, status));
    await expect(gateway.propose({ message: 'Receipts' })).rejects.toMatchObject({
      code, message: expect.not.stringContaining(initialToken),
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('uses the original protocol only when the Pages build marker is present', async () => {
    const { gateway, fetch } = setup(initialToken, 'github-pages');
    fetch.mockResolvedValueOnce(reply({ token: 'dmo_test-token' })).mockResolvedValueOnce(reply({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: '{"search":"Cafe"}' }] }],
    }));
    expect(await gateway.propose({ message: 'Cafe receipts' })).toMatchObject({ provider: 'gpt-demo-gateway' });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'https://gpt.yapweijun1996.com/demo/session', 'https://gpt.yapweijun1996.com/demo/v1/responses',
    ]);

    const otherHost = setup('', 'pomelo');
    await expect(otherHost.gateway.propose({ message: 'Cafe receipts' })).rejects.toMatchObject({
      code: 'pomelo_sign_in_required',
    });
    expect(otherHost.fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['{"search":"Cafe","execute":true}', 'demo_gateway_proposal_invalid'],
    ['{"search":5}', 'demo_gateway_proposal_invalid'],
    ['{"search":"line\\nfeed"}', 'demo_gateway_proposal_invalid'],
    ['{"search":"' + 'a'.repeat(201) + '"}', 'demo_gateway_proposal_invalid'],
    ['{"search":"test-pomelo-token"}', 'demo_gateway_response_invalid'],
    ['{"search":"test-po\\u006delo-token"}', 'demo_gateway_response_invalid'],
  ])('rejects invalid or credential-bearing proposals', async (content, code) => {
    const { gateway, fetch } = setup();
    fetch.mockResolvedValueOnce(models('pomelo-chat')).mockResolvedValueOnce(completion(content));
    await expect(gateway.propose({ message: 'Receipts' })).rejects.toMatchObject({
      code, message: expect.not.stringContaining(initialToken),
    });
  });

  it('limits model listings and completion bodies to 64 KiB', async () => {
    const { gateway, fetch } = setup();
    fetch.mockResolvedValueOnce(models('x'.repeat(65_536)));
    await expect(gateway.propose({ message: 'Receipts' })).rejects.toMatchObject({ code: 'demo_gateway_output_limit' });
    fetch.mockResolvedValueOnce(models('pomelo-chat')).mockResolvedValueOnce(completion('x'.repeat(65_536)));
    await expect(gateway.propose({ message: 'Receipts' })).rejects.toMatchObject({ code: 'demo_gateway_output_limit' });
  });

  it('times out after 60 seconds and cancels a stalled response reader', async () => {
    vi.useFakeTimers();
    try {
      const { gateway, fetch } = setup();
      const cancel = vi.fn();
      fetch.mockResolvedValue(new Response(new ReadableStream({ cancel })));
      const result = expect(gateway.propose({ message: 'Receipts' })).rejects.toMatchObject({ code: 'demo_gateway_timeout' });
      await vi.advanceTimersByTimeAsync(59_999);
      expect(cancel).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      await result;
      expect(cancel).toHaveBeenCalledOnce();
      expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
