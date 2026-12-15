import assert from 'assert';
import { createRequire } from 'module';

import TahsilatDefault, * as tahsilat from 'tahsilat';

const require = createRequire(import.meta.url);
const commonJsExports = require('tahsilat');
const expectedNames = Object.keys(commonJsExports).sort();
const actualNames = Object.keys(tahsilat).sort();

assert.deepStrictEqual(actualNames, expectedNames);
assert.strictEqual(TahsilatDefault, commonJsExports.TahsilatClient);
assert.strictEqual(tahsilat.TahsilatClient, commonJsExports.TahsilatClient);
assert.strictEqual(tahsilat.TahsilatError, commonJsExports.TahsilatError);

const client = new TahsilatDefault('sk_test_compatSmoke123');

assert.strictEqual(client.isSandbox, true);
assert.strictEqual(client.apiBase, tahsilat.SANDBOX_API_BASE);

console.log('ES module smoke test passed on Node ' + process.version);
