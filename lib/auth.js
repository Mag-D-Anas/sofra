// Google sign-in for hosts. Guests never sign in.
const enc = new TextEncoder();
const MONTH = 30 * 24 * 60 * 60 * 1000;
const b64 = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const hmacKey = (secret) =>
  crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
export async function seal(data, secret) {
  const body = b64(enc.encode(JSON.stringify(data)));
  return body + '.' + b64(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body)));
}
export async function unseal(value, secret) {
  try {
    const [body, mark] = value.split('.');
    if (!(await crypto.subtle.verify('HMAC', await hmacKey(secret), unb64(mark), enc.encode(body))))
      return null;
    const data = JSON.parse(new TextDecoder().decode(unb64(body)));
    return data.until > Date.now() ? data : null;
  } catch {
    return null;
  }
}
const cookies = (req) =>
  Object.fromEntries(
    (req.headers.get('Cookie') || '').split(/;\s*/).map((x) => {
      const i = x.indexOf('=');
      return [x.slice(0, i), x.slice(i + 1)];
    }),
  );
const ready = (env) =>
  !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.SESSION_SECRET?.length >= 32);
export const approved = (email, env) =>
  (env.ALLOWED_EMAILS || '')
    .split(/[\s,;]+/)
    .filter(Boolean)
    .some((x) => x.toLowerCase() === String(email).toLowerCase());
const bake = (name, value, seconds, url) =>
  name +
  '=' +
  value +
  '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' +
  seconds +
  (url.protocol === 'https:' ? '; Secure' : '');
function go(to, ...set) {
  const headers = new Headers({
    Location: to,
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  });
  for (const c of set) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
}

// The approved list is checked on every request, so removing an email signs it out.
export async function currentUser(req, env) {
  if (!(env.SESSION_SECRET?.length >= 32)) return null;
  const data = await unseal(cookies(req).sofra_session || '', env.SESSION_SECRET);
  return data?.kind === 'session' && approved(data.email, env) ? { id: data.id, email: data.email } : null;
}

export async function auth(req, env, send = fetch) {
  const url = new URL(req.url);
  if (req.method !== 'GET') return new Response(null, { status: 405 });
  if (url.pathname === '/auth/logout') return go('/', bake('sofra_session', '', 0, url));
  if (!ready(env)) return go('/#auth=setup');
  const redirect = url.origin + '/auth/callback';
  if (url.pathname === '/auth/login') {
    const state = random(),
      nonce = random(),
      verifier = random();
    const challenge = b64(await crypto.subtle.digest('SHA-256', enc.encode(verifier)));
    const flow = await seal(
      { kind: 'flow', state, nonce, verifier, until: Date.now() + 600000 },
      env.SESSION_SECRET,
    );
    const to = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    to.search = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: redirect,
      response_type: 'code',
      scope: 'openid email',
      state,
      nonce,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    return go(to.href, bake('sofra_flow', flow, 600, url));
  }
  if (url.pathname !== '/auth/callback') return new Response(null, { status: 404 });
  const clear = bake('sofra_flow', '', 0, url);
  try {
    const flow = await unseal(cookies(req).sofra_flow || '', env.SESSION_SECRET);
    const code = url.searchParams.get('code');
    if (flow?.kind !== 'flow' || !code || url.searchParams.get('state') !== flow.state) throw Error();
    const response = await send('https://oauth2.googleapis.com/token', {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirect,
        grant_type: 'authorization_code',
        code_verifier: flow.verifier,
      }),
    });
    if (!response.ok) throw Error();
    // This token came straight from Google over TLS, so its claims can be read directly.
    const claims = JSON.parse(
      new TextDecoder().decode(unb64((await response.json()).id_token.split('.')[1])),
    );
    if (
      !['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss) ||
      claims.aud !== env.GOOGLE_CLIENT_ID ||
      claims.nonce !== flow.nonce ||
      claims.exp * 1000 < Date.now() ||
      claims.email_verified !== true ||
      !claims.sub
    )
      throw Error();
    if (!approved(claims.email, env)) return go('/#auth=denied', clear);
    const session = await seal(
      { kind: 'session', id: 'google:' + claims.sub, email: claims.email, until: Date.now() + MONTH },
      env.SESSION_SECRET,
    );
    return go('/', clear, bake('sofra_session', session, MONTH / 1000, url));
  } catch {
    return go('/#auth=failed', clear);
  }
}
