# Putting Sofra online

You need a Cloudflare account and a Google account. The free Cloudflare plan is enough to start.
Never put a key in a file in this repository. It is public.

## 1. Cloudflare

1. In the Cloudflare dashboard, open **Storage & databases → D1** and create a database named `sofra`. Copy its **Database ID**.
2. Copy your **Account ID** from **Workers & Pages**.
3. Under **My Profile → API Tokens**, create a token from the **Edit Cloudflare Workers** template and add the permission **Account → D1 → Edit**. Copy the token.

Your site address will be `https://sofra.<your-subdomain>.workers.dev`. Workers & Pages shows your subdomain.

## 2. Google sign-in

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project and set up the OAuth consent screen as **External**.
2. Create an **OAuth client ID** of type **Web application**.
3. Add this authorised redirect URI, with your real address: `https://sofra.<your-subdomain>.workers.dev/auth/callback`
4. Copy the client ID and client secret.
5. While the consent screen is in testing, add every host's email as a test user, or publish it.

## 3. GitHub

In the repository, open **Settings → Secrets and variables → Actions**.

**Variables**

| Name | Value |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | Account ID from step 1 |
| `D1_DATABASE_ID` | Database ID from step 1 |

**Secrets**

| Name | Value |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Token from step 1 |
| `GOOGLE_CLIENT_ID` | From step 2 |
| `GOOGLE_CLIENT_SECRET` | From step 2 |
| `SESSION_SECRET` | A random value of 32 characters or more, for example from `openssl rand -hex 32` |
| `ALLOWED_EMAILS` | Emails that may host, separated by commas |
| `ANTHROPIC_API_KEY` | Optional. Turns on built-in screenshot reading |

Then open **Actions → Test and deploy → Run workflow** on `main`. Later changes to `main` deploy by themselves.

## Reading screenshots with Claude

Without a key, Sofra gives you a request to send to Claude with your screenshots, and you paste the reply back. That works with any Claude plan.

With `ANTHROPIC_API_KEY`, the host picks up to four screenshots inside Sofra and they are sent to Claude. Create the key in the Claude Console and set a spending limit there. Claude Max, Ultra and Team plans include monthly API credits once you link a Console organization. The Pro plan does not. The default model is `claude-haiku-5-5`, and each host is limited to 20 readings a day.

## Changing who can host

Edit the `ALLOWED_EMAILS` secret and run the workflow again. Removing an email signs that person out.

## Running it on your computer

Use Node.js 22.13 or later. Create a file named `.dev.vars` (Git ignores it) with the same names as the secrets, then run:

```
npm install
npm run dev
```

For Google sign-in locally, also add `http://localhost:8787/auth/callback` as a redirect URI.
