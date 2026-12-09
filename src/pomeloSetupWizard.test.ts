import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const wizard = vm.createContext({ window: new EventTarget() });
vm.runInContext(readFileSync('web/public/assets/screens-setup-wizard.js', 'utf8'), wizard);
const deriveCode: (name: string, id: string, slug?: string) => string = wizard.derivePomeloOrganizationCode;
const prefill: (account: Record<string, unknown> | null) => unknown = wizard.pomeloSetupPrefill;

describe('Pomelo company setup defaults', () => {
  it.each([
    ['Pomelo STEM Pte Ltd', 'aa1234-extra', undefined, 'POMELOSTEMPTELTD'],
    ['Pomelo STEM Pte Ltd', 'aa1234-extra', 'Stem-MY-42', 'STEMMY42'],
    ['柚子科技', 'ab12cd-extra', undefined, 'COAB12CD'],
    ['柚子科技', '07-a8c-extra', '柚子', 'CO07A8C'],
    ['A', 'ab12cd-extra', undefined, 'COA'],
    ['A'.repeat(48), 'aa1234-extra', undefined, 'A'.repeat(32)],
  ])('derives the organization login code for %s using company ID %s', (name, id, slug, code) => {
    expect(deriveCode(name, id, slug)).toBe(code);
  });

  it('uses the Pomelo names and defaults to Malaysia with a blank email and password', () => {
    expect(prefill({
      company_id: 'pomelo-company', company_name: 'Pomelo STEM Pte Ltd',
      role: 'manager', credit: 25_000,
    })).toEqual({
      pomeloCompanyId: 'pomelo-company', masterName: 'Pomelo STEM Pte Ltd', companyName: 'Pomelo STEM Pte Ltd',
      organizationCode: 'POMELOSTEMPTELTD', country: 'MY', adminName: '',
      adminUsername: 'admin.pomelostempteltd', adminEmail: '', adminPassword: '', adminPasswordConfirm: '',
    });
  });

  it('uses the optional slug, country, currency and available account profile', () => {
    expect(prefill({
      company_id: 'sg-company', company_name: 'Pomelo STEM Pte Ltd',
      company_slug: 'pomelo-sg', company_country: 'sg', company_currency: 'sgd',
      username: 'Erp.Admin', name: 'Alex Tan',
    })).toMatchObject({
      organizationCode: 'POMELOSG', country: 'SG', adminName: 'Alex Tan',
      adminUsername: 'erp.admin', adminEmail: '',
    });
  });

  it('uses currency when country is absent and preserves the supported country when they disagree', () => {
    const account = { company_id: 'my-company', company_name: 'Pomelo STEM Pte Ltd', company_currency: 'SGD' };
    expect(prefill(account)).toMatchObject({ country: 'SG' });
    expect(prefill({ ...account, company_country: 'MY' })).toMatchObject({ country: 'MY' });
    expect(prefill({ ...account, company_country: 'GB', company_currency: 'GBP' })).toMatchObject({ country: 'MY' });
  });

  it('waits for a company ID and name before it can prefill', () => {
    expect(prefill(null)).toBeNull();
    expect(prefill({ company_name: 'Pomelo STEM Pte Ltd' })).toBeNull();
    expect(prefill({ company_id: 'pomelo-company' })).toBeNull();
  });
});
