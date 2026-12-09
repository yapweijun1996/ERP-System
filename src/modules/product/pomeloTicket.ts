export const FEEDBACK_KINDS = ['bug', 'feedback', 'question'] as const;
const PRIORITIES = ['low', 'normal', 'high'] as const;
const MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const FEEDBACK_SCREENSHOT_BYTES = 512 * 1024;
const MAX_BASE64 = 4 * Math.ceil(FEEDBACK_SCREENSHOT_BYTES / 3);
const SLUG = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

export class FeedbackError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

type Screenshot = { filename: string; mimeType: typeof MIME_TYPES[number]; data: string };
export interface TicketReport {
  subject: string;
  body: string;
  kind: typeof FEEDBACK_KINDS[number];
  priority: typeof PRIORITIES[number];
  pageUrl?: string;
  screenshots?: Screenshot[];
}
export interface TicketReceipt {
  ticketId: string;
  ticketNumber: string;
  status: string;
}
export interface TicketIdentity {
  company_id: string;
  company_slug?: string;
  scopes: string[];
}

function invalid(): never {
  throw new FeedbackError(400, 'feedback_invalid', 'Check the feedback fields and screenshot limits.');
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

export function redactFeedbackText(value: string, accessToken = ''): string {
  if (accessToken) value = value.replaceAll(accessToken, '[redacted]');
  return value
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[redacted]')
    .replace(/\bBearer\s+[^\s,;]+/gi, 'Bearer [redacted]')
    .replace(/\b(?:[\w-]*(?:token|secret|password|api[_-]?key|authorization))["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;&]+)/gi, '[redacted]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, '[redacted]')
    .replace(/\b(?:sk-(?:proj-)?|gh[pousr]_|github_pat_|xox[baprs]-|AKIA)[A-Za-z0-9_-]{12,}\b/g, '[redacted]')
    .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, '[redacted]')
    .replace(/\b(?:https?:\/\/)[^\s<>"']+/gi, (url) => sanitizeFeedbackUrl(url) ?? '[redacted]');
}

export function sanitizeFeedbackUrl(value: string, accessToken = ''): string | undefined {
  if (value.length > 2000 || (accessToken && (value.includes(accessToken) || value.includes(encodeURIComponent(accessToken))))) {
    return undefined;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
    url.username = '';
    url.password = '';
    url.search = '';
    // ERP hash routes use a screen key followed by optional filters or record IDs.
    url.hash = /^#\/?([a-z][a-z0-9-]{0,63})(?=$|[/?&])/.exec(url.hash)?.[1] ?? '';
    return url.href.length <= 2000 ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function text(value: unknown, max: number, accessToken: string) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || value.includes('\0')) invalid();
  return redactFeedbackText(value.trim(), accessToken).slice(0, max);
}

function screenshot(value: unknown, token: string): Screenshot {
  const item = record(value);
  if (!item || Object.keys(item).some((key) => !['filename', 'mimeType', 'data'].includes(key))) invalid();
  const { filename, mimeType, data } = item;
  if (typeof data !== 'string' || data.length > MAX_BASE64 || data.length % 4 !== 0
    || !/^[A-Za-z0-9+/]+={0,2}$/.test(data) || typeof mimeType !== 'string'
    || !(MIME_TYPES as readonly string[]).includes(mimeType)) invalid();
  const size = data.length / 4 * 3 - (data.endsWith('==') ? 2 : Number(data.endsWith('=')));
  const magic = atob(data.slice(0, 16));
  const matches = mimeType === 'image/png' ? magic.startsWith('\x89PNG\r\n\x1a\n')
    : mimeType === 'image/jpeg' ? magic.startsWith('\xff\xd8\xff')
      : magic.startsWith('RIFF') && magic.slice(8, 12) === 'WEBP';
  if (!matches || size > FEEDBACK_SCREENSHOT_BYTES) invalid();
  return {
    filename: text(filename, 120, token).replace(/[^a-zA-Z0-9._-]/g, '_'),
    mimeType: mimeType as Screenshot['mimeType'], data,
  };
}

export function parseTicketReport(value: unknown, accessToken: string): TicketReport {
  const input = record(value);
  if (!input || Object.keys(input).some((key) => !['subject', 'body', 'kind', 'priority', 'pageUrl', 'screenshots'].includes(key))) {
    invalid();
  }
  const { kind, priority = 'normal', pageUrl, screenshots } = input;
  if (!FEEDBACK_KINDS.some((item) => item === kind) || !PRIORITIES.some((item) => item === priority)) invalid();
  const report: TicketReport = {
    subject: text(input.subject, 200, accessToken), body: text(input.body, 8000, accessToken),
    kind: kind as TicketReport['kind'], priority: priority as TicketReport['priority'],
  };
  if (pageUrl !== undefined) {
    if (typeof pageUrl !== 'string' || !URL.canParse(pageUrl) || !/^https?:/i.test(pageUrl) || pageUrl.length > 2000) invalid();
    report.pageUrl = sanitizeFeedbackUrl(pageUrl, accessToken);
  }
  if (screenshots !== undefined) {
    if (!Array.isArray(screenshots) || screenshots.length > 3) invalid();
    if (screenshots.length) report.screenshots = screenshots.map((item) => screenshot(item, accessToken));
  }
  return report;
}

export function companyTicketEndpoint(issuer: string, identity: TicketIdentity, template?: string, fixedCompanyId?: string): string {
  const missing = () => new FeedbackError(503, 'pomelo_feedback_not_configured', 'The Pomelo company ticket endpoint is unavailable.');
  const base = new URL(issuer);
  const slug = identity.company_slug;
  const source = template?.trim() || (slug && SLUG.test(slug) ? `${issuer.replace(/\/+$/, '')}/mcp/c/${slug}` : '');
  if (!source || (!slug && !source.includes('{company_id}') && fixedCompanyId !== identity.company_id)) throw missing();
  const target = source.replace(/\{(company_id|company_slug)\}/g, (_match, key: 'company_id' | 'company_slug') => {
    const value = identity[key];
    if (!value || !SLUG.test(value)) throw missing();
    return value;
  });
  if (!URL.canParse(target)) throw missing();
  const url = new URL(target);
  if (url.origin !== base.origin || url.username || url.password || url.search || url.hash
    || !/^\/mcp\/c\/[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(url.pathname)
    || (slug && url.pathname.split('/').pop() !== slug)) throw missing();
  return url.href;
}

function unavailable() {
  return new FeedbackError(503, 'pomelo_feedback_unavailable', 'Pomelo feedback is temporarily unavailable. Try again.');
}

function malformed() {
  return new FeedbackError(502, 'pomelo_feedback_bad_response', 'Pomelo did not return a valid ticket reference.');
}

export function feedbackUpstreamError(status: number): FeedbackError {
  if (status === 401) return new FeedbackError(401, 'pomelo_auth_invalid', 'Sign in to Pomelo again.');
  if (status === 403) return new FeedbackError(403, 'pomelo_feedback_scope_denied', 'Pomelo did not grant permission to report tickets.');
  if (status === 429) return new FeedbackError(429, 'pomelo_feedback_rate_limited', 'Pomelo is limiting feedback submissions. Try again later.');
  return status >= 500 ? unavailable() : malformed();
}

function rpcError(value: Record<string, unknown>): FeedbackError {
  const data = record(value.data);
  const status = Number(value.status ?? data?.status ?? value.code);
  const code = String(data?.code ?? value.code ?? '').toLowerCase();
  if (['insufficient_scope', 'forbidden', 'permission_denied'].includes(code)) return feedbackUpstreamError(403);
  if (['unauthorized', 'invalid_token'].includes(code)) return feedbackUpstreamError(401);
  if (['rate_limited', 'too_many_requests'].includes(code)) return feedbackUpstreamError(429);
  if (status === -32603 || status <= -32000 && status >= -32099) return unavailable();
  return feedbackUpstreamError(status);
}

function parseJson(value: string): unknown {
  try { return JSON.parse(value); } catch { throw malformed(); }
}

async function streamResult(response: Response, requestId: string): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw malformed();
  const decoder = new TextDecoder();
  let bytes = 0;
  let buffer = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 64 * 1024) throw malformed();
      buffer += decoder.decode(chunk.value, { stream: true });
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() ?? '';
      for (const event of events) {
        const data = event.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart());
        if (!data.length) continue;
        const message = record(parseJson(data.join('\n')));
        if (message?.id === requestId) return message;
      }
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
  throw malformed();
}

function ticketReceipt(response: unknown, requestId: string): TicketReceipt {
  const envelope = record(response);
  if (envelope?.jsonrpc !== '2.0') throw malformed();
  const error = record(envelope.error);
  if (error && (envelope.id === requestId || envelope.id === null)) throw rpcError(error);
  if (envelope.id !== requestId) throw malformed();
  const result = record(envelope.result);
  if (!result) throw malformed();
  const content = Array.isArray(result.content)
    ? result.content.map(record).find((item) => item?.type === 'text' && typeof item.text === 'string')
    : undefined;
  const value = record(result.structuredContent) ?? (result.isError || !('ticket' in result || 'ticketId' in result || 'ticket_id' in result || 'id' in result)
    ? typeof content?.text === 'string' ? record(parseJson(content.text)) : undefined
    : result);
  if (!value) throw malformed();
  if (result.isError) throw rpcError(record(value.error) ?? value);
  const ticket = record(value.ticket) ?? value;
  const ticketId = String(ticket.id ?? ticket.ticketId ?? ticket.ticket_id ?? '');
  const ticketNumber = String(ticket.number ?? ticket.ticketNumber ?? ticket.ticket_number ?? '');
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(ticketId) || !/^TK-\d{4,20}$/.test(ticketNumber)) throw malformed();
  const status = typeof ticket.status === 'string' && /^[a-z][a-z0-9_-]{0,39}$/i.test(ticket.status)
    ? ticket.status : 'submitted';
  return { ticketId, ticketNumber, status };
}

export function createPomeloTicketClient(issuer: string, {
  template, fixedCompanyId, fetcher = fetch, timeoutMs = 5_000,
}: { template?: string; fixedCompanyId?: string; fetcher?: typeof fetch; timeoutMs?: number } = {}) {
  return {
    async verify(token: string): Promise<TicketIdentity & { sub: string }> {
      if (!token || token.length > 8192 || /\s/.test(token)) {
        throw new FeedbackError(401, 'pomelo_auth_required', 'A Pomelo access token is required.');
      }
      let response: Response;
      try {
        response = await fetcher(`${issuer.replace(/\/+$/, '')}/apps/api/v1/me`, {
          headers: { Authorization: `Bearer ${token}` }, credentials: 'omit', cache: 'no-store',
          redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        throw unavailable();
      }
      if (!response.ok) throw feedbackUpstreamError(response.status);
      const identity = record(await response.json().catch(() => undefined));
      if (identity?.app_id !== 'erp' || typeof identity.sub !== 'string' || !identity.sub.trim() || identity.sub.length > 256
        || typeof identity.company_id !== 'string' || !identity.company_id.trim() || identity.company_id.length > 256
        || !Array.isArray(identity.scopes) || !identity.scopes.every((scope) => typeof scope === 'string')) throw malformed();
      return {
        sub: identity.sub, company_id: identity.company_id, scopes: identity.scopes,
        company_slug: typeof identity.company_slug === 'string' ? identity.company_slug : undefined,
      };
    },
    reporter(identity: TicketIdentity, token: string) {
      if (!identity.scopes.includes('pomelo.tickets.report')) throw feedbackUpstreamError(403);
      const endpoint = companyTicketEndpoint(issuer, identity, template, fixedCompanyId);
      return async (report: TicketReport, key: string): Promise<TicketReceipt> => {
        const body = JSON.stringify({
          jsonrpc: '2.0', id: key, method: 'tools/call',
          params: { name: 'report_ticket', arguments: report },
        });
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const signal = AbortSignal.timeout(timeoutMs);
          try {
            const response = await fetcher(endpoint, {
              method: 'POST', body, signal, credentials: 'omit', cache: 'no-store', redirect: 'manual',
              headers: {
                Authorization: `Bearer ${token}`, 'Content-Type': 'application/json',
                Accept: 'application/json, text/event-stream', 'Idempotency-Key': key,
              },
            });
            if (!response.ok) {
              void response.body?.cancel().catch(() => undefined);
              throw feedbackUpstreamError(response.status);
            }
            const message = response.headers.get('content-type')?.includes('text/event-stream')
              ? await streamResult(response, key) : parseJson(await response.text());
            return ticketReceipt(message, key);
          } catch (error) {
            if (error instanceof FeedbackError) throw error;
            // The native fetch API uses TypeError for transport failures and DOMException for timeouts.
            if ((!signal.aborted && !(error instanceof TypeError)) || attempt > 0) throw unavailable();
          }
        }
        throw unavailable();
      };
    },
  };
}

export function pomeloTicketUrl(issuer: string, id: string): string {
  return `${issuer.replace(/\/+$/, '')}/app/tickets/${encodeURIComponent(id)}`;
}

export async function feedbackDigest(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
