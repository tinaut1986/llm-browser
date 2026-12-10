const test = require('node:test');
const assert = require('node:assert');
const makeTools = require('../src/tools');

const { normalizeUrl } = makeTools;
const search = q => 'https://search/?q=' + encodeURIComponent(q);

test('normalizeUrl keeps http, https and about', () => {
  assert.strictEqual(normalizeUrl('https://example.com/a', search), 'https://example.com/a');
  assert.strictEqual(normalizeUrl('http://example.com', search), 'http://example.com');
  assert.strictEqual(normalizeUrl('about:blank', search), 'about:blank');
});

test('normalizeUrl completes hosts and falls back to search', () => {
  assert.strictEqual(normalizeUrl('example.com', search), 'https://example.com');
  assert.strictEqual(normalizeUrl('localhost:3000/x', search), 'http://localhost:3000/x');
  assert.strictEqual(normalizeUrl('hello world', search), search('hello world'));
});

test('normalizeUrl rejects dangerous schemes for the model', () => {
  for (const u of ['file:///C:/Windows/win.ini', 'data:text/html,hi', 'javascript:alert(1)', 'FILE:///etc/passwd']) {
    assert.throws(() => normalizeUrl(u, search), /no permitido/, u);
  }
});

test('normalizeUrl allows any scheme when the user types it', () => {
  assert.strictEqual(normalizeUrl('file:///tmp/a.html', search, true), 'file:///tmp/a.html');
});

function makeCtx(overrides = {}) {
  const loaded = [];
  const view = { webContents: { loadURL: async u => { loaded.push(u); }, isLoading: () => false, getTitle: () => 't', getURL: () => 'u', executeJavaScript: async () => 1 } };
  const tab = { view, secrets: false };
  return { loaded, ctx: { active: () => tab, tabs: () => [], isActEnabled: () => true, searchUrl: search, ...overrides }, tab };
}

test('read-only switch blocks the model but not the user', async () => {
  const { ctx, loaded } = makeCtx({ isActEnabled: () => false });
  const call = makeTools(ctx);
  await assert.rejects(call('navigate', { url: 'https://a.com' }), /desactivado/);
  await call('navigate', { url: 'https://a.com' }, { user: true });
  assert.deepStrictEqual(loaded, ['https://a.com']);
});

test('model cannot navigate to file:', async () => {
  const { ctx } = makeCtx();
  await assert.rejects(makeTools(ctx)('navigate', { url: 'file:///etc/passwd' }), /no permitido/);
});

test('evaluate is blocked while credentials are in the page', async () => {
  const { ctx, tab } = makeCtx();
  const call = makeTools(ctx);
  assert.strictEqual((await call('evaluate', { code: '1' })).text, '1');
  tab.secrets = true;
  await assert.rejects(call('evaluate', { code: 'document.title' }), /bloqueado/);
});

test('input actions warn when the page is hidden', async () => {
  const { ctx, tab } = makeCtx();
  Object.assign(tab.view.webContents, { executeJavaScript: async () => 'hidden', sendInputEvent: () => {} });
  const call = makeTools(ctx);
  assert.match((await call('press_key', { key: 'a' })).text, /keep_active/);
  const kept = makeTools({ ...ctx, keepActive: () => true });
  assert.doesNotMatch((await kept('press_key', { key: 'a' })).text, /keep_active/);
});

test('keep_active is an action and reaches main', async () => {
  const seen = [];
  const { ctx } = makeCtx({ setKeepActive: on => { seen.push(on); return 'ok'; } });
  await makeTools(ctx)('keep_active', {});
  await makeTools(ctx)('keep_active', { enabled: false });
  assert.deepStrictEqual(seen, [true, false]);
  await assert.rejects(makeTools({ ...ctx, isActEnabled: () => false })('keep_active', {}), /desactivado/);
});
test('upload_file only takes images and checks the destination site', async () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llmb-'));
  const png = path.join(dir, 'a.png'), fake = path.join(dir, 'secret.png');
  fs.writeFileSync(png, Buffer.from('89504e470d0a1a0a', 'hex'));
  fs.writeFileSync(fake, 'PRIVATE KEY');
  const sent = [];
  const { ctx, tab } = makeCtx();
  Object.assign(tab.view.webContents, {
    getURL: () => 'https://wiki.example.com/edit',
    debugger: { isAttached: () => false, attach: () => {}, detach: () => {}, sendCommand: async (m, p) => { sent.push([m, p]); return { result: { objectId: 'o1' } }; } },
  });
  const call = makeTools({ ...ctx, keepActive: () => true });
  const upload = a => call('upload_file', { paths: [png], site: 'wiki.example.com', ...a });
  await assert.rejects(upload({ paths: [fake] }), /Solo se pueden subir/);
  await assert.rejects(upload({ paths: ['a.png'] }), /absoluta/);
  await assert.rejects(upload({ site: 'evil.com' }), /no coincide/);
  assert.strictEqual(sent.length, 0);
  assert.match((await upload()).text, /adjuntado: a\.png/);
  assert.deepStrictEqual(sent.at(-1), ['DOM.setFileInputFiles', { files: [png], objectId: 'o1' }]);
  await assert.rejects(makeTools({ ...ctx, isActEnabled: () => false })('upload_file', {}), /desactivado/);
  fs.rmSync(dir, { recursive: true });
});
