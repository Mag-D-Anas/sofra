# Sofra

Collect a group's food order, split the real price and track who paid. Arabic and English, built for phones.

1. **Collect.** Share one link. Everyone adds dishes, notes and a backup choice.
2. **Order** from any app using the combined list.
3. **Price.** Add the checkout. Sofra matches it to the orders and the host approves.
4. **Collect money.** Guests enter what they paid and it counts at once. The host can add cash, cancel a wrong entry, and return extra money or keep it as credit.

It can also split a receipt without an order round. Prices come from the checkout you paid, never from a saved menu. Prices from past orders appear only as estimates.

## Setup and development

See [docs/setup.md](docs/setup.md). Run `npm test` and `npm run lint` before you push.

| Path | What it holds |
|---|---|
| `public/core.js` | All rules for orders, matching, splitting and payments. Used by the server and the browser |
| `public/app.js` | Screens |
| `lib/`, `worker/` | API, Google sign-in and screenshot reading |
| `migrations/` | Database |

Money is stored in whole piastres. Third-party notices are in `public/legal`.
