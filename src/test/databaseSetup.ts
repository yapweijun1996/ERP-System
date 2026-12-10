import { openAsBlob } from 'node:fs';
import { aroundAll, aroundEach, inject } from 'vitest';
import { configureTestDatabase, withTestDatabases } from './databaseFixtures';

const templatePath = inject('databaseTemplate');
let template: Promise<Blob> | undefined;
configureTestDatabase(() => template ??= openAsBlob(templatePath));

// Before/after-each fixtures use the test lifetime. Databases opened by
// beforeAll stay available through afterAll, then close with the suite.
aroundAll(withTestDatabases);
aroundEach(withTestDatabases);
