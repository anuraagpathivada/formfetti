-- Company SSO (SAML) creates its own account even when a password account already uses the same email (Supabase does
-- not link SAML users). 20261120090000 made profile emails unique, which would make that sign-in fail ("Database error
-- saving new user"). Keep fast lookups but allow the same address on two accounts; enable_account and erase_account
-- already refuse to act when an address belongs to more than one account, and invites match the confirmed sign-in
-- address of the person accepting.
drop index if exists public.profiles_unique_email;
create index if not exists profiles_email_lower on public.profiles (lower(email)) where email <> '';
