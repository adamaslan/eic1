# Switching on username + password login

The form stays hidden until step 4. Do the steps in order.

Run these after the PR is merged.

- [ ] **1a. Fresh checkout of main, linked to the project.**

```bash
cd ~/code/eic1 && git fetch origin main && git worktree add ../eic1-login-setup origin/main && cd ../eic1-login-setup && npm ci && npx supabase link
```

- [ ] **1b. Dry run.**

```bash
cd ~/code/eic1-login-setup && npx supabase db push --dry-run
```
Expect `20270101000000_username_password.sql` in the list. If it lists more than you expect, stop.

- [ ] **1c. Apply** (changes the production database).

```bash
cd ~/code/eic1-login-setup && npx supabase db push
```

- [ ] **2. 🖱 Dashboard: turn on the signup hook.** https://supabase.com/dashboard/project/_/auth/hooks
      → Add "Before User Created" → Postgres → schema `public`, function `eic_before_user_created`.
      Without it, anyone can register a password on someone else's real email address.

- [ ] **3. 🖱 Dashboard: email provider.** https://supabase.com/dashboard/project/_/auth/providers
      → Email: enabled, "Confirm email" **off**, minimum password length **8**.

- [ ] **4. 🖱 Dashboard: show the form.** https://app.netlify.com/projects/everybodyiscool/configuration/env
      → add `VITE_EIC_PASSWORD_LOGIN` with value `on`, then Deploys → Trigger deploy.

- [ ] **Check:** on `/me`, create a throwaway account, log out, log in again. Then confirm a real
      address is refused (expect `username_only`):

```bash
cd ~/code/eic1-login-setup && npx netlify link --name everybodyiscool && URL=$(npx netlify env:get VITE_EIC_SUPABASE_URL) KEY=$(npx netlify env:get VITE_EIC_SUPABASE_KEY) && curl -s "$URL/auth/v1/signup" -H "apikey: $KEY" -H 'content-type: application/json' -d '{"email":"someone@gmail.com","password":"not-a-real-password"}'
```

- [ ] **Clean up the setup checkout.**

```bash
cd ~/code/eic1 && git worktree remove ../eic1-login-setup
```

There is no password reset: these accounts have no real email address.

<!-- model-stamp: Claude Sonnet 5.6 (claude-sonnet-5-6) | session unknown | 2027-01-01 | author -->
