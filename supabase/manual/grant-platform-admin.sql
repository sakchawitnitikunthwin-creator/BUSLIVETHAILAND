-- BUS LIVE THAILAND — make ONE existing account a platform admin.
--
-- Run in the Supabase SQL Editor (which runs as the database owner). There is deliberately
-- no way to do this from the website or the API: platform admin can never be self-assigned.
--
-- 1. Sign up on the website with the account that should become the admin.
-- 2. Replace the e-mail below with that account's e-mail, then run this file.
-- 3. Do NOT commit the edited file or share it: keep the real e-mail out of source control.

insert into public.platform_admins (user_id, note)
select id, 'initial platform admin'
from auth.users
where lower(email) = lower('REPLACE-WITH-ADMIN-EMAIL@example.com')
on conflict (user_id) do nothing
returning user_id;
-- Expect exactly one row back. Zero rows means no account uses that e-mail yet.
