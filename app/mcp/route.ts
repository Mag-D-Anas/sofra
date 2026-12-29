import { env } from 'cloudflare:workers';
import { mcp } from '../../lib/receipt-tool.js';

export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  return mcp(request, env.DB, request.headers.get('oai-authenticated-user-id'));
}
