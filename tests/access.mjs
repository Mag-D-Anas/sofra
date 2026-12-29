import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import C from '../public/core.js';
import { auth, currentUser, seal } from '../lib/auth.js';
import { normalizeReceipt, hostedScan } from '../lib/scan.js';
import { database, client } from './db.mjs';

const env = {
  GOOGLE_CLIENT_ID: 'cid',
  GOOGLE_CLIENT_SECRET: 'test-only',
  SESSION_SECRET: 'x'.repeat(40),
  ALLOWED_EMAILS: 'Host@example.test, second@example.test',
};
const get = (path, cookie = '') => new Request('https://sofra.test' + path, { headers: { Cookie: cookie } });
const cookie = (res, name) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith(name + '='))
    ?.split(';')[0];
async function login(claims = {}, change = (x) => x) {
  const start = await auth(get('/auth/login'), env);
  const to = new URL(start.headers.get('Location'));
  assert.equal(to.origin, 'https://accounts.google.com');
  assert.match(start.headers.getSetCookie()[0], /HttpOnly; SameSite=Lax; Max-Age=600; Secure/);
  const body = {
    iss: 'https://accounts.google.com',
    aud: 'cid',
    sub: '42',
    email: 'host@example.test',
    email_verified: true,
    nonce: to.searchParams.get('nonce'),
    exp: Date.now() / 1000 + 600,
    ...claims,
  };
  const send = async () =>
    Response.json({ id_token: 'h.' + Buffer.from(JSON.stringify(body)).toString('base64url') + '.s' });
  const path = change('/auth/callback?code=c&state=' + to.searchParams.get('state'));
  return auth(get(path, cookie(start, 'sofra_flow')), env, send);
}
test('approved Google accounts sign in, everyone else is refused', async () => {
  const done = await login();
  assert.equal(done.headers.get('Location'), '/');
  const session = cookie(done, 'sofra_session');
  assert.deepEqual(await currentUser(get('/', session), env), {
    id: 'google:42',
    email: 'host@example.test',
  });
  // Taking an email off the list ends its session.
  assert.equal(await currentUser(get('/', session), { ...env, ALLOWED_EMAILS: '' }), null);
  assert.equal(await currentUser(get('/', session + 'x'), env), null);
  assert.equal(await currentUser(get('/', session), { ...env, SESSION_SECRET: 'y'.repeat(40) }), null);
  for (const [claims, where] of [
    [{ email: 'stranger@example.test' }, 'denied'],
    [{ email_verified: false }, 'failed'],
    [{ aud: 'another-app' }, 'failed'],
    [{ iss: 'https://evil.test' }, 'failed'],
    [{ nonce: 'old' }, 'failed'],
    [{ exp: 1 }, 'failed'],
  ]) {
    const res = await login(claims);
    assert.equal(res.headers.get('Location'), '/#auth=' + where);
    assert.equal(cookie(res, 'sofra_session'), undefined);
  }
  assert.equal((await login({}, (p) => p + 'x')).headers.get('Location'), '/#auth=failed');
});
test('identity headers and other signed cookies never sign anyone in', async () => {
  const forged = new Request('https://sofra.test/', {
    headers: { 'oai-authenticated-user-id': 'victim', 'oai-authenticated-user-email': 'host@example.test' },
  });
  assert.equal(await currentUser(forged, env), null);
  const flow = await seal(
    { kind: 'flow', id: 'x', email: 'host@example.test', until: Date.now() + 9999 },
    env.SESSION_SECRET,
  );
  assert.equal(await currentUser(get('/', 'sofra_session=' + flow), env), null);
  const old = await seal(
    { kind: 'session', id: 'x', email: 'host@example.test', until: 1 },
    env.SESSION_SECRET,
  );
  assert.equal(await currentUser(get('/', 'sofra_session=' + old), env), null);
});

const scan = {
  items: [
    { name: 'فول', quantity: 2, line_total: 75.5, unit_price: 37.75, uncertain: false },
    { name: 'شاي', quantity: 1, line_total: 13.5, unit_price: null, uncertain: false },
  ],
  subtotal: 89,
  total: null,
  delivery: 10.24,
  service: null,
  tax: null,
  discount: 15,
  incomplete: true,
};
test('checkout reading keeps missing totals empty and flags doubtful prices', () => {
  const d = normalizeReceipt(scan);
  assert.equal(d.total, 8424);
  assert.equal(d.expected, null);
  assert.equal(d.matched, true);
  assert.equal(normalizeReceipt({ ...scan, total: 89 }).matched, false);
  assert.throws(() => normalizeReceipt({ ...scan, discount: -210 }));
  assert.throws(() => normalizeReceipt({ ...scan, items: [{ ...scan.items[0], name: '45.00EGP' }] }));
  assert.ok(normalizeReceipt({ ...scan, items: [{ ...scan.items[0], line_total: 277717 }] }).items[0].review);
});
test('the photo reader needs a signed-in host and a key, and sends only photos and fixed instructions', async () => {
  const { db } = database();
  const image = '/9j/' + 'A'.repeat(300);
  await client(db, null)('scan', { images: [image] }, 401);
  await client(db, 'a')('scan', { images: [image] }, 403);
  const send = async (url, init) => {
    assert.equal(url, 'https://api.anthropic.com/v1/messages');
    const body = JSON.parse(init.body);
    assert.equal(body.messages[0].content.filter((x) => x.type === 'image').length, 2);
    assert.ok(!init.body.includes('test-only'));
    return Response.json({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify(scan) }],
    });
  };
  const key = { ANTHROPIC_API_KEY: 'test-only' };
  assert.equal((await hostedScan({ images: [image, image] }, db, 'a', key, send)).total, 8424);
  await assert.rejects(hostedScan({ images: [image] }, db, 'a', key, send), /scanLimit/);
  await assert.rejects(hostedScan({ images: ['PHN2Zz4' + image] }, db, 'b', key, send), /scanInvalid/);
  await assert.rejects(hostedScan({ images: Array(5).fill(image) }, db, 'b', key, send), /scanInvalid/);
});
test('a pasted result cannot set a payee or hide a mismatch', () => {
  const ctx = vm.createContext({ TextDecoder, atob });
  vm.runInContext(fs.readFileSync('public/import.js', 'utf8') + ';this.imp=SofraImport', ctx);
  const raw = '٢|فول|75.50\n1|شاي|13.50\nSubtotal|89\nDelivery|10.24\nDiscount|15';
  assert.equal(ctx.imp.parse(raw, C).total, 8424);
  assert.throws(() => ctx.imp.parse(raw + '\npay|evil', C));
  const draft = {
    items: [{ name: 'Tea', amount: '89', qty: '1' }],
    expected: '90',
    expectedSubtotal: '89',
    requireSubtotal: true,
    checked: true,
  };
  assert.equal(ctx.imp.checks(draft, 8900, 8424, C).ok, false);
});
test('there is no secret or fixed deployment address in the source', () => {
  for (const dir of ['lib', 'worker', 'public', '.'])
    for (const f of fs.readdirSync(dir).filter((f) => /\.(js|jsonc|html|md)$/.test(f))) {
      const s = fs.readFileSync(dir + '/' + f, 'utf8');
      assert.doesNotMatch(s, /sk-ant-|GOCSPX-|\.chatgpt\.site/, dir + '/' + f);
    }
});
