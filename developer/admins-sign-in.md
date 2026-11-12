# Admin and moderator accounts

This guide is for the production admin console. Admin and moderator accounts are separate from restaurant staff accounts. They sign in with a platform Staff ID, a password, a security question, and a one-time code sent to their email.

## Roles

- **Admin** can review reports, manage restaurant listings and offers, manage platform team accounts, and view platform health.
- **Moderator** can review reports and restaurant listings. Platform-wide offers, team management, and health are admin-only.

## Create an account

1. Open PowerShell in the repository's `rmg-frontend` folder:

   ```powershell
   cd C:\Users\natha\Desktop\RMG\rmg-frontend
   ```

2. Run the command for the role:

   ```powershell
   npm.cmd run make -- admin
   # or
   npm.cmd run make -- moderator
   ```

3. Enter a unique Staff ID (for example `P-1001`), the person's name, and an email address they can access. The script generates a strong initial password and prints it in the terminal. Give the Staff ID and password to that person through a secure channel; the password is not emailed.

Do not use the demo IDs (`P-0001`, `P-0002`) for production. Do not paste passwords, Supabase keys, or `.env` contents into chat, tickets, or source control.

## First sign-in and every sign-in after that

Open the production admin site (`https://rmg-admin.vercel.app/`) or `/admin` on the deployed RMG app. The account holder enters their Staff ID and password. RMG emails a six-digit code through Brevo. On the first sign-in, they choose a security question and provide an answer; they then enter that answer and the email code to finish signing in. On later sign-ins, they enter the answer to their saved question and the new email code.

Codes expire after 10 minutes. A verification request expires after five incorrect attempts; too many requests can temporarily rate-limit sign-in. Start again to get a fresh code. If no email arrives, check spam and verify the account email and Brevo sender configuration with the system administrator.

## Change a password

After signing in, open the profile/account menu in the console header, choose **Profile**, and use **Change password**. Enter the current password and a new password twice. The new password must be 12–72 characters and must differ from the current password. Changing it does not remove the security question or email-code requirement.

## If someone forgets a password

Password recovery is run by a trusted system administrator from the `rmg-frontend` folder; it is not a self-service button on the sign-in page.

```powershell
npm.cmd run reset -- admin@example.com
```

Replace `admin@example.com` with the reachable email address registered to the account. The operator enters that address and the answer to its saved security question. If it matches, RMG sends a six-digit recovery code to that email. The operator enters the code; the script generates and displays a new password in the terminal. Deliver it privately to the account holder. At their next sign-in, they choose a security question and answer again, then complete the email-code check. Sign-in still uses the person's Staff ID; only password recovery uses email.

If the person also forgot the security answer, or no longer has access to the email, an authorized administrator must verify their identity before resetting the account. Run the account setup command for the account's existing role, enter the existing Staff ID and the new reachable email, and confirm the update when prompted. This issues a new initial password and clears the old security question so the user can set it up again. The existing account keeps its role; this update flow does not promote a moderator to admin or vice versa. Keep the generated password private.

If the person forgot their Staff ID, an authorized operator should look it up in the `platform_team` account records using their verified work email. Do not create a second account just because the ID was forgotten.

## Required server configuration

The terminal account commands read configuration from `supabase/.env.local`, `supabase/functions/.env`, `rmg-frontend/.env.production`, or `rmg-frontend/.env.local`, or from the current terminal environment. They need:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

The service-role key is highly privileged. Keep it only in a private, ignored environment file or a secure secret manager. Never use a `VITE_` service-role variable because `VITE_` values can be exposed to the browser.

The deployed `platform-auth` Edge Function needs `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, and optionally `BREVO_SENDER_NAME` as Supabase function secrets. Verify the sender in Brevo first, then set the secrets without committing them. The project documents the CLI setup in `supabase/functions/.env.example` and `supabase/config.toml`. Deploy the function with:

```powershell
npx.cmd supabase functions deploy platform-auth
```

The Supabase platform MFA migration must also be applied to the linked database before creating production accounts. Confirm with the project operator if you are unsure; do not push migrations blindly.

## Troubleshooting

- **“Missing Supabase configuration”**: check that all three required variables above are available to the command. Do not put service-role credentials in a public or committed file.
- **Email code is not delivered**: check the account email, Brevo API key, verified sender address, and the `platform-auth` Edge Function logs.
- **Security answer is rejected**: answers are normalized for case and surrounding whitespace, but spelling still matters. If it cannot be recalled, use the identity-verified administrator reset procedure above.
- **Password was reset but sign-in still fails**: use the newly generated password, not the old one; then request a new email code and complete security-question setup.
- **Too many attempts**: wait 15 minutes before retrying.

