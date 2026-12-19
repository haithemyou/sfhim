// Creates (or promotes) an administrator.
//   npm run create-admin -- you@example.com "a-strong-password"
// Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY from .env.local (never commit that file).
import { createClient } from "@supabase/supabase-js";

const [email, password] = process.argv.slice(2);
if (!email || !password || password.length < 10) {
  console.error('Usage: npm run create-admin -- <email> "<password of at least 10 characters>"');
  process.exit(1);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local");
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

let userId;
const created = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
if (created.error) {
  if (!/already|registered|exists/i.test(created.error.message)) { console.error(created.error.message); process.exit(1); }
  const { data } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
  userId = data?.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())?.id;
  if (!userId) { console.error("User exists but could not be found."); process.exit(1); }
  console.log("User already existed — promoting to admin (password unchanged).");
} else {
  userId = created.data.user.id;
}
const { error } = await supabase.from("admin_profiles").upsert({ user_id: userId, role: "owner" }, { onConflict: "user_id" });
if (error) { console.error(error.message); process.exit(1); }
console.log(`✓ ${email} is now an administrator. Sign in at /admin/login`);
