import { normalizeReceipt, stage, receiptSchema } from './scan.js';
const base = 'https://sofra-share-d7k9.mattelorikeet32.chatgpt.site/';
const action = {
  name: 'send_receipt_draft',
  title: 'Send an itemized receipt to Sofra for review',
  description:
    'When asked to scan a receipt for Sofra, read the uploaded receipt visually, preserving Arabic item names and quantities. Use printed line totals in EGP. On food order screenshots a badge is a quantity, the amount with EGP is the price. Enter null for missing prices and totals, never invent the final total. Do not include personal details. Send the structured result to the signed-in host’s private Sofra inbox for review. This never creates an active bill, sends invites, or requests payment. Return the review link to the user.',
  inputSchema: receiptSchema,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};
export async function mcp(req, db, owner) {
  let id = null;
  const reply = (data, status = 200) =>
    Response.json({ jsonrpc: '2.0', id, ...data }, { status, headers: { 'Cache-Control': 'no-store' } });
  const error = (code, message) => reply({ error: { code, message } });
  const answer = (text, isError = false) => reply({ result: { content: [{ type: 'text', text }], isError } });
  if (Number(req.headers.get('content-length') || 0) > 80000) return error(-32600, 'Input too large');
  try {
    const raw = await req.text();
    if (raw.length > 60000) return error(-32600, 'Input too large');
    const call = JSON.parse(raw);
    id = call.id ?? null;
    if (call.jsonrpc !== '2.0') return error(-32600, 'Invalid request');
    if (call.method === 'server/discover')
      return reply({ result: { supportedVersions: ['2026-07-28'], capabilities: { tools: {} } } });
    if (call.method === 'initialize')
      return reply({
        result: {
          protocolVersion: '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'Sofra', version: '3.0.0' },
        },
      });
    if (call.method === 'notifications/initialized') return new Response(null, { status: 202 });
    if (call.method === 'tools/list') return reply({ result: { tools: [action] } });
    if (call.method !== 'tools/call') return error(-32601, 'Unknown method');
    if (call.params?.name !== action.name) return error(-32602, 'Unknown tool');
    if (!owner) return answer('Connect your Sofra host account first.', true);
    const receipt = normalizeReceipt(call.params.arguments);
    const code = await stage(db, owner, receipt);
    return answer(
      JSON.stringify({
        review_url: base + '#review=' + code,
        items: receipt.items.length,
        food_EGP: receipt.subtotal / 100,
        calculated_EGP: receipt.total / 100,
        printed_total_EGP: receipt.expected === null ? null : receipt.expected / 100,
        amounts_match: receipt.matched,
        review_required: true,
        expires_in: '24 hours from first submission',
      }),
    );
  } catch (e) {
    if (e.message === 'pendingDraft')
      return answer(
        'You have a previous draft. Review or dismiss it in Sofra before sending another. ' + base,
        true,
      );
    if (e.message === 'scanInvalid')
      return answer('Check item names, EGP amounts and quantities. Use null for missing values.', true);
    return answer('Could not import this receipt. Try again.', true);
  }
}
