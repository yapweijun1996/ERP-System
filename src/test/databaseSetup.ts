import { openAsBlob } from 'node:fs';
import { aroundAll, aroundEach, inject } from 'vitest';
import { configureTestDatabase, withTestDatabases } from './helpers';

configureTestDatabase(() => openAsBlob(inject('databaseTemplate')));

// Before/after-each fixtures use the test lifetime. Databases opened by
// beforeAll stay available through afterAll, then close with the suite.
aroundAll(withTestDatabases);
aroundEach(withTestDatabases);
