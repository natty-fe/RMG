# Set up customer Google and Telegram sign-in

This guide configures the sign-in buttons on the customer account page (`/account`). Google sign-in uses Supabase Auth. Telegram sign-in uses Telegram's OpenID Connect (OIDC) flow and the `customer-telegram` Supabase Edge Function.

When this is set up, the first successful sign-in creates the customer's account. Later sign-ins with the same Google or Telegram identity return to that account. If the customer starts sign-in from a table QR page, the app returns them to that table afterward.

## Before you start

You need:

- Access to the Google Cloud project that will own RMG's OAuth client.
- Access to Telegram and permission to use `@BotFather`.
- Owner or administrator access to the Supabase project `xkephfqdzmpipqzquuhw` (**RMG Management**).
- Access to the Cloudflare Pages project `restonus` if you need to change the public Telegram Client ID used by the live site.
- The repository's `main` branch with the customer sign-in code.

The public customer site is `https://restonus.pages.dev`. The older `https://rmg-psi.vercel.app` host is also supported by the current sign-in code. Use the host guests actually visit; do not substitute the staff site.

Keep Google and Telegram client secrets in Supabase. Never put a client secret or Supabase service-role key in a `VITE_*` variable, frontend file, Git commit, or chat message.

## Part 1: Configure Google

### 1. Create or select a Google Cloud project

1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Sign in with the Google account that should own RMG's OAuth setup.
3. Use the project selector at the top of the page to select RMG's existing project. If there is no project for RMG, create one and give it a recognizable name, such as **RMG customer sign-in**.
4. Make sure the correct project name is visible in the project selector before continuing. OAuth clients belong to the selected project.

### 2. Set up the Google consent screen

1. Open **Google Auth Platform → Branding**. Google may first show a **Get started** setup button.
2. Enter the app name customers should recognize, such as **RMG**, and an email address customers can use for support.
3. Choose **External** for the audience so customers outside your Google organization can sign in.
4. Add a developer contact email and save.
5. If the app is in **Testing**, add the Google accounts you will use as test users under **Audience**. Only those accounts will be able to sign in while it remains in Testing.
6. Before opening sign-in to all customers, publish the consent screen using Google's **Publish app** control. Complete any verification Google requires for the app. This sign-in requests basic identity details, not access to Google Drive or other Google data.

Google's console labels may change slightly. The required end result is a configured Google Auth Platform consent screen and a **Web application** OAuth client.

### 3. Create the Web application OAuth client

1. Open **Google Auth Platform → Clients** and select **Create client**.
2. Set **Application type** to **Web application**.
3. Give the client a name, for example **RMG Supabase customer sign-in**.
4. Under **Authorized JavaScript origins**, add each site origin you will use:

   ```text
   https://restonus.pages.dev
   https://rmg-psi.vercel.app
   http://localhost:5173
   ```

   Add `localhost` only for local testing. An origin is just the scheme, host, and optional port; do not add `/account` here.

5. Under **Authorized redirect URIs**, add the Supabase Auth callback:

   ```text
   https://xkephfqdzmpipqzquuhw.supabase.co/auth/v1/callback
   ```

   Google checks this URI exactly. Keep the `https`, path, and spelling unchanged. This is Supabase's callback, not the customer's `/account` URL.

6. Select **Create**. Copy the **Client ID** and **Client secret** somewhere private for the next step. Google may show the secret only once; if you lose it, create a replacement secret in Google Cloud and update Supabase.

### 4. Enable Google in Supabase Auth

1. Open the [Supabase Dashboard](https://supabase.com/dashboard/) and select **RMG Management**, project reference `xkephfqdzmpipqzquuhw`.
2. Go to **Authentication → Sign In / Providers** (the menu may say **Sign In / Providers** or **Providers**).
3. Open **Google**, switch it on, and paste in the Google **Client ID** and **Client secret** from the previous step.
4. Save. Keep the secret in this provider settings page; do not copy it into the frontend.

### 5. Allow the customer callback in Supabase

1. In Supabase, open **Authentication → URL Configuration**.
2. Set **Site URL** to:

   ```text
   https://restonus.pages.dev
   ```

   Supabase uses this as a default return address. The app normally supplies the account page explicitly.

3. Add these entries to **Redirect URLs** (one per entry):

   ```text
   https://restonus.pages.dev/account**
   https://rmg-psi.vercel.app/account**
   http://localhost:5173/account**
   ```

   Keep only the production domains that RMG actually uses; keep `localhost` only if local development is needed. The `**` allows the query and return information used by the account page and Telegram callback. Supabase requires the destination to be on this allow-list.

4. Save the URL Configuration.

## Part 2: Configure Telegram

Telegram sign-in uses OIDC authorization code flow with PKCE. The browser receives a one-time code; the server-side Edge Function exchanges it with Telegram and verifies Telegram's signed identity token. The Telegram Client Secret never goes to the browser.

### 1. Create or select the Telegram bot's Login setup

1. Open Telegram and start a chat with the verified **@BotFather** account.
2. Open BotFather's mini app or menu, choose the bot that represents RMG, and open **Login Widget** / **Telegram Login** settings. If RMG does not have a bot yet, create one with `/newbot`, follow BotFather's prompts for a display name and unique username, and then return to its Login settings.
3. Use a name and profile image customers will recognize as RMG. This is the identity Telegram shows during consent.
4. In the bot's Login settings, add these **Allowed URLs**. Register both origins and the exact account callback URLs:

   ```text
   https://restonus.pages.dev
   https://restonus.pages.dev/account?telegram=callback
   https://rmg-psi.vercel.app
   https://rmg-psi.vercel.app/account?telegram=callback
   http://localhost:5173
   http://localhost:5173/account?telegram=callback
   ```

   The localhost entries are only for local testing. If you do not use the Vercel host, you can leave out its two entries. Do not change the callback's path or `telegram=callback` query: the app and verifier expect that exact value.

5. Save the allowed URLs. Copy the **Client ID** and **Client Secret** BotFather displays. The Client ID is public; the Client Secret is private. The bot's `@username` is not its Client ID.

### 2. Add Telegram's public Client ID to the customer website

The Client ID tells the browser which Telegram Login app to open. It is okay for it to be public; the Client Secret is not.

**For the live customer site:**

1. In Cloudflare, open **Workers & Pages → restonus → Settings → Variables and Secrets** (menu wording can vary).
2. Add or update the build-time variable:

   ```text
   VITE_TELEGRAM_BOT_ID=<BotFather Client ID>
   ```

3. Save and trigger a new deployment of the customer Pages site. Vite embeds `VITE_*` values during the build, so changing the value alone does not update an already-built deployment.
4. Optionally set `VITE_TELEGRAM_BOT_USERNAME` to the bot username without the `@` if the frontend needs to display it. This value is not the Client ID.

Do not put `TELEGRAM_CLIENT_SECRET` in Cloudflare's frontend build variables.

**For local development:**

1. Create `rmg-frontend/.env.local` if it does not exist. This file is local and must not be committed.
2. Add or confirm these variables, using the existing Supabase URL and public anon key for this project:

   ```dotenv
   VITE_BACKEND=supabase
   VITE_SUPABASE_URL=https://xkephfqdzmpipqzquuhw.supabase.co
   VITE_SUPABASE_ANON_KEY=<project anon key>
   VITE_TELEGRAM_BOT_ID=<BotFather Client ID>
   ```

3. Restart the frontend development server after changing `.env.local`. Vite reads these values when it starts.

The anon key is designed to be used by the frontend; never use the service-role key here. If local development uses a different port, register that exact origin and callback with BotFather and add its account URL to Supabase's Redirect URLs too.

### 3. Store Telegram's secret in Supabase

1. In Supabase Dashboard, open **Edge Functions → Secrets** (sometimes shown under **Project Settings → Edge Functions**).
2. Add these two server-side secrets, using the values BotFather gave you:

   | Secret name | Value |
   | --- | --- |
   | `TELEGRAM_CLIENT_ID` | Telegram Login Client ID |
   | `TELEGRAM_CLIENT_SECRET` | Telegram Login Client Secret |

3. Save the secrets. Do not add them to `.env.local`, `VITE_*` variables, or any file that gets committed. Supabase supplies these secrets to the Edge Function at runtime.

### 4. Deploy the Telegram verifier

From the repository root in PowerShell, run:

```powershell
npx.cmd supabase functions deploy customer-telegram --project-ref xkephfqdzmpipqzquuhw
```

Sign in to the Supabase CLI if it asks. Confirm that the project reference in the command is `xkephfqdzmpipqzquuhw`. This function is called by guests before they have a Supabase session, so `supabase/config.toml` deliberately sets `verify_jwt = false` for it. Deploy using the checked-in config; do not change that setting casually. The function still performs its own state, nonce, PKCE, and Telegram token checks.

The function verifies the Telegram token and creates or reopens the customer account. It also checks that the callback host is one of the hosts allowed by its code. If you change the production domain in the future, update the function's `ALLOWED_ORIGINS` in `supabase/functions/customer-telegram/index.ts`, deploy the function again, and register the new URL in BotFather and Supabase.

## Part 3: Test both providers

Use a private/incognito browser window so an existing login does not hide the sign-in screen.

### Google test

1. Open `https://restonus.pages.dev/account`.
2. Choose **Continue with Google** and select a Google account allowed by the consent screen's testing/publishing state.
3. Approve the basic profile/email request. Google should return to RMG's account page.
4. Confirm the customer profile is signed in. Sign out, repeat with the same Google account, and confirm it opens the same profile rather than making a second one.

### Telegram test

1. Open `https://restonus.pages.dev/account`.
2. Choose **Continue with Telegram** and approve the login in Telegram.
3. Confirm the browser returns to the account page and shows the customer as signed in.
4. Sign out and repeat with the same Telegram account; it should reopen the same profile.

### Return-to-table test

1. Open a table QR ordering URL in a private window and choose the account/sign-in action.
2. Sign in with Google or Telegram.
3. Confirm the app returns to the same table and that the guest can continue ordering.

## Troubleshooting

| What you see | Check this |
| --- | --- |
| Google says `redirect_uri_mismatch` | Google Cloud → OAuth client → **Authorized redirect URIs**. The Supabase callback must match exactly, including HTTPS and `/auth/v1/callback`. |
| Supabase says the redirect URL is not allowed | Supabase → Authentication → URL Configuration. Add the exact `/account**` URL for the host in the browser. |
| Google consent says the app is unavailable to this user | If the consent screen is in Testing, add that Google account as a test user; otherwise publish the app and complete any Google-required verification. |
| Telegram button says it is not configured | Check that `VITE_TELEGRAM_BOT_ID` is present in the customer site's build environment and that the site was rebuilt afterward. |
| Telegram reports an invalid or unapproved return URL | Check BotFather's Allowed URLs character-for-character. Include both the origin and exact `/account?telegram=callback` URI. |
| Telegram reports that sign-in is not configured on the server | Check the Supabase Edge Function secrets `TELEGRAM_CLIENT_ID` and `TELEGRAM_CLIENT_SECRET`. |
| Telegram returns to the site but login fails | Confirm the function `customer-telegram` was deployed after the secrets were saved, and that its Client ID and Secret belong to the same BotFather Login setup. |
| Local Telegram sign-in fails but production works | Confirm the frontend is on `http://localhost:5173`, the `.env.local` values are set, the dev server was restarted, and both localhost URLs are allowed in BotFather and Supabase. |

## Reference links

- [Google OAuth client setup](https://developers.google.com/identity/protocols/oauth2/web-server)
- [Supabase Google provider setup](https://supabase.com/docs/guides/auth/social-login/auth-google)
- [Supabase Auth redirect URL configuration](https://supabase.com/docs/guides/auth/redirect-urls)
- [Telegram Login and OIDC setup](https://core.telegram.org/bots/telegram-login)
