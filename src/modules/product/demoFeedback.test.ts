import { describe, expect, it, vi } from 'vitest';
import { company, feedbackReference } from '../../data/schema';
import { freshDb } from '../../test/helpers';
import { seedDemo } from '../../data/seed';
import { createDemoFeedbackCommands } from './demoFeedback';

describe('Demo product feedback in PGlite', () => {
  it('requires Pomelo sign-in, persists a receipt, replays once, and isolates Pomelo accounts and Demo companies', async () => {
    const db = await freshDb();
    await seedDemo(db);
    const scopes = await db.select({ masterFn: company.masterFn, companyFn: company.companyFn }).from(company);
    const scope = scopes.find((row) => row.companyFn === 'C-SG')!;
    const otherCompany = scopes.find((row) => row.companyFn === 'C-MY')!;
    const session = { issuer: 'https://pomelo.test', localUserId: 4, token: 'demo-pomelo-account-a' };
    const payload = { kind: 'feedback', subject: 'Demo reference', body: 'body stays in Pomelo' };
    const key = 'demo-feedback-key-01';
    let ticketCalls = 0;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url, options) => {
      const authorization = new Headers(options?.headers).get('authorization');
      if (String(url).endsWith('/me')) {
        return Response.json({
          sub: 'demo-sub', company_id: authorization === 'Bearer ' + session.token ? 'pm-a' : 'pm-b',
          company_slug: authorization === 'Bearer ' + session.token ? 'pm-a' : 'pm-b', app_id: 'erp',
          scopes: ['pomelo.tickets.report'],
        });
      }
      ticketCalls += 1;
      expect(url).toBe(session.issuer + '/mcp/c/pm-a');
      const { id } = JSON.parse(String(options?.body));
      return Response.json({ jsonrpc: '2.0', id, result: { ticketId: 'demo-ticket', ticketNumber: 'TK-0042' } });
    });
    const demo = createDemoFeedbackCommands(fetcher);
    await expect(demo.submit(db, scope, { ...session, token: '' }, payload, key))
      .rejects.toMatchObject({ code: 'pomelo_auth_required' });
    expect(fetcher).not.toHaveBeenCalled();
    expect(await db.select().from(feedbackReference)).toEqual([]);

    const [first, concurrent] = await Promise.all([
      demo.submit(db, scope, session, payload, key),
      demo.submit(db, scope, session, payload, key),
    ]);
    expect(new Set([first.replayed, concurrent.replayed])).toEqual(new Set([true, false]));
    expect(first.data).toEqual(concurrent.data);
    expect(first.data).toMatchObject({ ticketNumber: 'TK-0042', status: 'submitted' });
    expect(ticketCalls).toBe(1);
    await expect(demo.submit(db, scope, session, { ...payload, body: 'Changed' }, key))
      .rejects.toMatchObject({ code: 'feedback_idempotency_conflict' });

    expect((await demo.list(db, scope, session)).data).toEqual([first.data]);
    expect((await demo.list(db, scope, { ...session, token: 'different-company-account' })).data).toEqual([]);
    expect((await demo.list(db, scope, { ...session, localUserId: 5 })).data).toEqual([]);
    expect((await demo.list(db, otherCompany, session)).data).toEqual([]);
    const rows = await db.select().from(feedbackReference);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ evidenceSummary: 'page_context=false; screenshots=0' });
    expect(JSON.stringify(rows)).not.toContain(session.token);
    expect(JSON.stringify(rows)).not.toContain(payload.body);
    expect(JSON.stringify(rows)).not.toContain(key);
  });
});
