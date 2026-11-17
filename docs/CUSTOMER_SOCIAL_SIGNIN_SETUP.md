# Guest Google and Telegram sign-in setup

The guest account page already supports Google, Telegram, and email sign-in. Production uses Supabase (`VITE_BACKEND=supabase`). Google is handled by Supabase Auth; Telegram is verified by the `customer-telegram` Edge Function. Google and Telegram sign-in create a customer account the first time and sign in to it on later visits.

## Google

1. In Google Cloud Console, create an OAuth client with application type **Web application**.
2. Add this authorized redirect URI to the Google client:

   `https://xkephfqdzmpipqzquuhw.supabase.co/auth/v1/callback`

3. In Supabase Dashboard → **Authentication → Sign In / Providers → Google**, enable Google and enter the client ID and client secret. Keep the secret in Supabase; do not add it to a `VITE_*` variable or commit it.
4. In Supabase Dashboard → **Authentication → URL Configuration**, set the Site URL to `https://restonus.pages.dev` and allow these redirects:

   - `https://restonus.pages.dev/account*`
   - `https://rmg-psi.vercel.app/account*`
   - `http://localhost:5173/account*` (local development)

   The wildcard covers the success result and the optional return path to the table a guest was viewing.

## Telegram

1. In Telegram, open **@BotFather → select your bot → Login Widget** and register these allowed website origins and callback URLs. Telegram’s current Login flow uses OIDC authorization code with PKCE; the old iframe widget is archived.

   - `https://restonus.pages.dev`
   - `https://rmg-psi.vercel.app`
   - `https://restonus.pages.dev/account?telegram=callback`
   - `https://rmg-psi.vercel.app/account?telegram=callback`
   - `http://localhost:5173/account?telegram=callback` (local development)

   Copy the Client ID and Client Secret shown by BotFather.
2. Production already has the public bot ID configured as `VITE_TELEGRAM_BOT_ID`. For local development, use `VITE_BACKEND=supabase` and put the BotFather Client ID in `rmg-frontend/.env.local` (the OIDC Telegram option is shown only with Supabase).
3. In Supabase Dashboard → **Edge Functions → Secrets**, set `TELEGRAM_CLIENT_ID` and `TELEGRAM_CLIENT_SECRET` to the BotFather credentials. The secret must stay server-side; never put it in a frontend variable or share it in chat.
4. Deploy the OIDC verifier from the repository root:

   ```powershell
   supabase functions deploy customer-telegram --project-ref xkephfqdzmpipqzquuhw
   ```

   Supabase provides the function with its project URL and service keys. The verifier exchanges the one-time authorization code, validates Telegram’s signed ID token, nonce, audience, issuer, expiry, and PKCE proof, then creates or opens the matching account.

## Verify the setup

- Test Google in a private browser window on `https://restonus.pages.dev/account`: a new Google identity should create a profile; signing in again should open the same profile.
- Test Telegram with a new account and then sign in again. If the app says Telegram is not configured, confirm the bot ID is present in the production frontend deployment. If Telegram responds but sign-in fails, confirm the Edge Function is deployed and its `TELEGRAM_CLIENT_ID` and `TELEGRAM_CLIENT_SECRET` match the selected bot.
- Test an account opening sign-in from a table QR code; successful Google or Telegram sign-in should return to that table.

Provider setup and redirects follow the [Supabase Google provider guide](https://supabase.com/docs/guides/auth/social-login/auth-google), [Supabase redirect URL guide](https://supabase.com/docs/guides/auth/redirect-urls), and [Telegram Login with OIDC guide](https://core.telegram.org/bots/telegram-login).
