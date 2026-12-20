-- =====================================================================
-- Make an existing Supabase Auth user an administrator.
--
-- 1. Supabase Dashboard → Authentication → Users → "Add user" → "Create new user"
--    (enter your email + a strong password, tick "Auto Confirm User").
-- 2. Replace the email below and run this in Dashboard → SQL Editor.
-- 3. Authentication → Sign In / Providers → turn OFF "Allow new users to sign up".
-- =====================================================================
insert into public.admin_profiles (user_id, role)
select id, 'owner' from auth.users where email = 'YOUR-EMAIL@example.com'
on conflict (user_id) do nothing;
