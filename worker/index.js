import { auth, currentUser } from '../lib/auth.js';
import { serve } from '../lib/service.js';

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (pathname.startsWith('/auth/')) return auth(req, env);
    if (pathname.startsWith('/api/')) return serve(req, env.DB, await currentUser(req, env), env);
    return env.ASSETS.fetch(req);
  },
};
