const test = require('node:test');
const assert = require('node:assert');
const UA = require('../src/useragent');
const makeTools = require('../src/tools');

const BASE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) llm-browser/0.3.1 Chrome/156.0.8078.48 Electron/45.0.0 Safari/537.36';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.8078.48 Safari/537.36';

test('chrome mode drops the llm-browser and Electron tokens', () => {
  assert.strictEqual(UA.resolve('chrome', undefined, BASE), CHROME);
  assert.strictEqual(UA.resolve('browser', 'x', BASE), BASE);
  assert.strictEqual(UA.resolve(undefined, undefined, BASE), BASE);
});

test('custom mode uses the text, and falls back when it is empty', () => {
  assert.strictEqual(UA.resolve('custom', '  Foo/1  ', BASE), 'Foo/1');
  assert.strictEqual(UA.resolve('custom', '', BASE), BASE);
});

test('normalize validates the mode and the custom text', () => {
  assert.deepStrictEqual(UA.normalize('chrome'), { mode: 'chrome' });
  assert.deepStrictEqual(UA.normalize('custom', 'A\r\nB'), { mode: 'custom', custom: 'A B' });
  assert.throws(() => UA.normalize('firefox'), /desconocido/);
  assert.throws(() => UA.normalize('custom', '  '), /necesita/);
  assert.throws(() => UA.normalize('custom', 'x'.repeat(513)), /largo/);
});

test('user_agent reads in read-only mode but changing it is an action', async () => {
  const seen = [];
  const call = makeTools({ active: () => null, tabs: () => [], isActEnabled: () => false, searchUrl: q => q, userAgent: (m, v) => { seen.push([m, v]); return 'ok'; } });
  assert.strictEqual((await call('user_agent', {})).text, 'ok');
  await assert.rejects(call('user_agent', { mode: 'chrome' }), /desactivado/);
  assert.deepStrictEqual(seen, [[undefined, undefined]]);
});
