import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import { feedbackDigest, listFeedback, submitFeedback } from './feedback';
import { createPomeloTicketClient, parseTicketReport } from './pomeloTicket';

export interface DemoFeedbackSession {
  localUserId: number;
  issuer: string;
  token: string;
  template?: string;
  fixedCompanyId?: string;
}

export function createDemoFeedbackCommands(fetcher: typeof fetch = fetch) {
  async function resolve(session: DemoFeedbackSession) {
    const client = createPomeloTicketClient(session.issuer, {
      template: session.template, fixedCompanyId: session.fixedCompanyId, fetcher,
    });
    const identity = await client.verify(session.token);
    const submitter = await feedbackDigest(JSON.stringify([session.issuer, session.localUserId, identity.company_id, identity.sub]));
    return { identity, client, actor: { source: 'human' as const, submitter } };
  }

  return {
    async submit(db: DB, scope: Scope, session: DemoFeedbackSession, input: unknown, key: string) {
      const { identity, client, actor } = await resolve(session);
      return submitFeedback(db, scope, actor, parseTicketReport(input, session.token), key,
        session.issuer, client.reporter(identity, session.token));
    },
    async list(db: DB, scope: Scope, session: DemoFeedbackSession, before?: number) {
      const { actor } = await resolve(session);
      return listFeedback(db, scope, session.issuer, actor, before);
    },
  };
}
