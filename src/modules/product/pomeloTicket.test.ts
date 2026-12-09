import { describe, expect, it, vi } from 'vitest';
import {
  companyTicketEndpoint, createPomeloTicketClient, parseTicketReport, type TicketIdentity,
} from './pomeloTicket';

const issuer = 'https://pomelo.test';
const identity: TicketIdentity = { company_id: 'c-1', company_slug: 'company-one', scopes: ['pomelo.tickets.report'] };
const token = 'request-scoped-pomelo-token';
const report = parseTicketReport({ kind: 'bug', subject: 'Editor issue', body: 'The dialog stays open.' }, token);
const key = 'feedback-idempotency-1';

function reply(id = key, result: Record<string, unknown> = { ticket: { id: 'ticket-7', number: 'TK-0007' } }) {
  return Response.json({ jsonrpc: '2.0', id, result });
}

describe('Pomelo report_ticket transport', () => {
  it('sends the exact JSON-RPC request and keeps the token in its Authorization header', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(reply());
    const send = createPomeloTicketClient(issuer, { fetcher }).reporter(identity, token);
    expect(await send(report, key)).toEqual({ ticketId: 'ticket-7', ticketNumber: 'TK-0007', status: 'submitted' });
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, options] = fetcher.mock.calls[0];
    expect(url).toBe(issuer + '/mcp/c/company-one');
    expect(options).toMatchObject({
      method: 'POST', credentials: 'omit', redirect: 'manual',
      headers: {
        Authorization: 'Bearer ' + token, 'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream', 'Idempotency-Key': key,
      },
    });
    expect(JSON.parse(String(options?.body))).toEqual({
      jsonrpc: '2.0', id: key, method: 'tools/call', params: { name: 'report_ticket', arguments: report },
    });
  });

  it('reads the correlated MCP SSE result and accepts structured content', async () => {
    const event = (value: unknown) => 'event: message\r\ndata: ' + JSON.stringify(value) + '\r\n\r\n';
    const response = new Response(event({ jsonrpc: '2.0', method: 'notifications/progress' }) + event({
      jsonrpc: '2.0', id: key, result: { structuredContent: { ticketId: 52, ticketNumber: 'TK-0052', status: 'open' } },
    }), { headers: { 'content-type': 'text/event-stream' } });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
    const send = createPomeloTicketClient(issuer, { fetcher }).reporter(identity, token);
    expect(await send(report, key)).toEqual({ ticketId: '52', ticketNumber: 'TK-0052', status: 'open' });
  });

  it('accepts a standard text-content MCP result and snake-case ticket identifiers', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(reply(key, {
      content: [{ type: 'text', text: JSON.stringify({ ticket_id: 't8', ticket_number: 'TK-0008' }) }],
    }));
    const send = createPomeloTicketClient(issuer, { fetcher }).reporter(identity, token);
    expect(await send(report, key)).toMatchObject({ ticketId: 't8', ticketNumber: 'TK-0008' });
  });

  it.each([
    [401, 'pomelo_auth_invalid'], [403, 'pomelo_feedback_scope_denied'],
    [429, 'pomelo_feedback_rate_limited'], [500, 'pomelo_feedback_unavailable'],
    [503, 'pomelo_feedback_unavailable'],
  ])('maps upstream HTTP %s without retrying or exposing the upstream response', async (status, code) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(token, { status }));
    const send = createPomeloTicketClient(issuer, { fetcher }).reporter(identity, token);
    await expect(send(report, key)).rejects.toMatchObject({ code, message: expect.not.stringContaining(token) });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('rejects missing scope before outbound calls and maps MCP tool scope errors', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(reply(key, {
      isError: true, structuredContent: { code: 'insufficient_scope', message: token },
    }));
    const client = createPomeloTicketClient(issuer, { fetcher });
    expect(() => client.reporter({ ...identity, scopes: ['pomelo.read'] }, token))
      .toThrow(expect.objectContaining({ code: 'pomelo_feedback_scope_denied' }));
    expect(fetcher).not.toHaveBeenCalled();
    await expect(client.reporter(identity, token)(report, key))
      .rejects.toMatchObject({ code: 'pomelo_feedback_scope_denied', message: expect.not.stringContaining(token) });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('retries a timeout once with the exact same key and payload', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => {
        options?.signal?.addEventListener('abort', () => reject(options.signal?.reason), { once: true });
      }))
      .mockResolvedValueOnce(reply());
    const send = createPomeloTicketClient(issuer, { fetcher, timeoutMs: 5 }).reporter(identity, token);
    const keepEventLoopActive = setTimeout(() => undefined, 1_000);
    try {
      await expect(send(report, key)).resolves.toMatchObject({ ticketNumber: 'TK-0007' });
    } finally {
      clearTimeout(keepEventLoopActive);
    }
    const [, first] = fetcher.mock.calls[0];
    const [, second] = fetcher.mock.calls[1];
    expect(second?.headers).toEqual(first?.headers);
    expect(second?.body).toBe(first?.body);
    expect(first?.signal?.aborted).toBe(true);
  });

  it('omits the token from diagnostics on repeated network failure', async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Network error for ' + token));
    const logs = ['log', 'warn', 'error'].map((level) =>
      vi.spyOn(console, level as 'log' | 'warn' | 'error').mockImplementation(() => {}));
    try {
      await expect(createPomeloTicketClient(issuer, { fetcher }).reporter(identity, token)(report, key))
        .rejects.toMatchObject({ code: 'pomelo_feedback_unavailable', message: expect.not.stringContaining(token) });
      expect(fetcher).toHaveBeenCalledTimes(2);
      for (const log of logs) expect(log).not.toHaveBeenCalled();
    } finally {
      for (const log of logs) log.mockRestore();
    }
  });

  it('fails closed when the issuer, company, or ticket result cannot be verified', async () => {
    const noSlug = { ...identity, company_slug: undefined };
    expect(companyTicketEndpoint(issuer, noSlug, issuer + '/mcp/c/{company_id}')).toBe(issuer + '/mcp/c/c-1');
    expect(companyTicketEndpoint(issuer, noSlug, issuer + '/mcp/c/other-slug', 'c-1')).toBe(issuer + '/mcp/c/other-slug');
    for (const [id, template] of [
      [noSlug, undefined], [noSlug, issuer + '/mcp/c/fixed'], [identity, issuer + '/mcp/c/other'],
      [identity, 'https://outside.test/mcp/c/company-one'],
      [{ ...noSlug, company_id: '../other' }, issuer + '/mcp/c/{company_id}'],
    ] as const) {
      expect(() => companyTicketEndpoint(issuer, id, template))
        .toThrow(expect.objectContaining({ code: 'pomelo_feedback_not_configured' }));
    }
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(reply('different-request'));
    await expect(createPomeloTicketClient(issuer, { fetcher }).reporter(identity, token)(report, key))
      .rejects.toMatchObject({ code: 'pomelo_feedback_bad_response' });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('redacts credentials and strips URL details and rejects unapproved evidence shapes', () => {
    const input = {
      kind: 'question', subject: 'Report for person@example.test',
      body: `Bearer ${token}; password=secret123. Token: ${token}`,
      pageUrl: 'https://user:pw@erp.test/?token=private#dashboard?record=1',
    };
    expect(parseTicketReport(input, token)).toEqual({
      kind: 'question', priority: 'normal', subject: 'Report for [redacted]',
      body: 'Bearer [redacted]; [redacted] [redacted]', pageUrl: 'https://erp.test/#dashboard',
    });
    expect(() => parseTicketReport({ ...input, company_slug: 'elsewhere' }, token)).toThrow();
    expect(() => parseTicketReport({ ...input, screenshots: [{ filename: 'bad.png', mimeType: 'image/png', data: 'AAAA' }] }, token)).toThrow();
  });
});
