# Putting Sofra online

You need a Cloudflare account and a Google account. The free Cloudflare plan is enough to start.
Never put a key in a file in this repository. It is public.

## 1. Connect Cloudflare to GitHub

1. In **Workers & Pages**, create an application from this repository and name it `sofra`.
2. On the Worker, open **Settings → Build** and set the **Deploy command** to `npm run deploy`.
3. The build token cannot use databases by default. Open **My Profile → API Tokens**, edit the token named in the build settings (such as `sofra build token`) and add **Account → D1 → Edit**.
4. Run the newest build again. It creates the `sofra` database and its tables, then publishes the site.

Your address is shown on the Worker, such as `https://sofra.<your-subdomain>.workers.dev`. Later changes to `main` deploy by themselves.

## 2. Google sign-in

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project and set up the OAuth consent screen as **External**.
2. Create an **OAuth client ID** of type **Web application**.
3. Add this authorised redirect URI, with your real address: `https://sofra.<your-subdomain>.workers.dev/auth/callback`
4. While the consent screen is in testing, add every host's email as a test user, or publish it.

## 3. Secrets

On the Worker, open **Settings → Variables and Secrets** and add these with type **Secret**. Do not put them under **Build** variables, because the running site cannot read those.

| Name | Value |
|---|---|
| `GOOGLE_CLIENT_ID` | From step 2 |
| `GOOGLE_CLIENT_SECRET` | From step 2 |
| `SESSION_SECRET` | A random value of 32 characters or more |
| `ALLOWED_EMAILS` | Emails that may host, separated by commas |
| `ANTHROPIC_API_KEY` | Optional. Turns on built-in screenshot reading |

## Reading screenshots with Claude

Without a key, Sofra gives you a request to send to Claude with your screenshots, and you paste the reply back. That works with any Claude plan.

With `ANTHROPIC_API_KEY`, the host picks up to four screenshots inside Sofra and they are sent to Claude. Create the key in the Claude Console and set a spending limit there. Claude Max, Ultra and Team plans include monthly API credits once you link a Console organization. The Pro plan does not. The default model is `claude-haiku-5-5`, and each host is limited to 20 readings a day.

## Changing who can host

Edit the `ALLOWED_EMAILS` secret on the Worker. Removing an email signs that person out.

## Running it on your computer

Use Node.js 22.13 or later. Create a file named `.dev.vars` (Git ignores it) with the same names as the secrets, then run:

```
npm install
npm run dev
```

For Google sign-in locally, also add `http://localhost:8787/auth/callback` as a redirect URI.
