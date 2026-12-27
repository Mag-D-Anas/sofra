# Sofra

Mobile bill splitting for group orders in Egypt. Hosts review receipt items and prices, share expiring invites and track each person's payment in Arabic or English.

- Scan printed receipts locally or import itemized ChatGPT results.
- Split delivery fees, tax, discounts and shared dishes using integer piastres.
- Save each selection before opening a personal InstaPay link. The host verifies transfers manually.

## Development

Use Node.js 24 and npm. Run `node --test tests/*` for the calculation, import and API tests. For installation and local D1 setup see [the framework guide](FRAMEWORK.md).

## Hosting

This is a server-backed Sites app with Cloudflare Workers and D1. GitHub Pages alone cannot run the backend. Replace the placeholder in `.openai/hosting.json` with your own Site ID, apply the migrations in order and change the review URL in `lib/receipt-tool.js` to your deployment. Host sign-in requires trusted identity headers supplied by Sites. Never accept client-provided identity headers on a standalone deployment.

The optional paid scanner stays disabled unless OPENAI_API_KEY and SOFRA_SCAN_HOST are configured on the server. Keep secrets out of Git. Third-party notices are in public/legal and vendor.
