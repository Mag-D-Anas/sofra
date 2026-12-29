import { env } from 'cloudflare:workers';
import { chatGPTSignInPath, chatGPTSignOutPath, getChatGPTUser } from '../../chatgpt-auth';
import { serve } from '../../../lib/service.js';

export const dynamic = 'force-dynamic';
async function handler(req: Request) {
  const user = await getChatGPTUser();
  return serve(req, env.DB, user?.userId ?? null, chatGPTSignInPath('/'), chatGPTSignOutPath('/'), {
    user,
    env,
  });
}
export { handler as GET, handler as POST };
