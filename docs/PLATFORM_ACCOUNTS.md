# Admin and moderator accounts

The admin and moderator console uses a password, a six-digit code sent through Brevo, and a security question. On the first successful sign-in, the user chooses a question and answer. Password resets require the stored answer and a code sent to the account email; a reset clears the question so it must be enrolled again at the next sign-in.

## Configure once

1. Apply the `20261108001900_platform_mfa.sql` Supabase migration.
2. Copy `supabase/functions/.env.example` to the ignored `supabase/functions/.env` and set `BREVO_API_KEY` plus a verified `BREVO_SENDER_EMAIL` (optionally set `BREVO_SENDER_NAME`). Separately copy `supabase/.env.local.example` to the ignored `supabase/.env.local` and set the three Supabase values there for terminal commands. Keep both keys private; the service-role key is only for the local operator CLI.
3. Deploy the `platform-auth` Supabase Edge Function and set its Brevo secrets in the Supabase project. The function requires `BREVO_API_KEY` and `BREVO_SENDER_EMAIL`; Supabase supplies the standard `SUPABASE_*` function variables.

## Create an account

From `rmg-frontend`, run:

```powershell
npm.cmd run make -- admin
npm.cmd run make -- moderator
```

Enter the person's staff ID, name, and reachable email when prompted. The terminal generates and displays a strong initial password. Deliver it to the person through a private channel. If the staff ID already exists, the command can update its email, issue a new password, and require security-question setup again.

## Reset a password

```powershell
npm.cmd run reset -- P-1001
```

The operator enters the account's security answer and then the six-digit code sent to its email. A new password is printed only after Supabase confirms the reset.

The browser-based team page is read-only for account membership; create, update, and reset accounts from the terminal.
