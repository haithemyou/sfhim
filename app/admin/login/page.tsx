import type { Metadata } from "next";
import ActionForm from "@/components/admin/ActionForm";
import { signIn } from "./actions";

export const metadata: Metadata = { title: "تسجيل دخول الإدارة", robots: { index: false, follow: false } };

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-royal-50 to-white p-4">
      <div className="card w-full max-w-sm p-6">
        <div className="mb-5 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo.jpg" alt="" width={64} height={64} className="mx-auto h-16 w-16 rounded-full object-cover" />
          <h1 className="mt-3 text-2xl font-black">لوحة الإدارة</h1>
          <p className="text-sm text-slate-500">للمشرفين فقط</p>
        </div>
        <ActionForm action={signIn} submitLabel="دخول" submitClassName="btn-primary w-full">
          <div className="space-y-4">
            <div>
              <label htmlFor="email" className="mb-1.5 block text-sm font-bold">البريد الإلكتروني</label>
              <input id="email" name="email" type="email" dir="ltr" autoComplete="username" required className="field text-right" />
            </div>
            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-bold">كلمة المرور</label>
              <input id="password" name="password" type="password" dir="ltr" autoComplete="current-password" required className="field text-right" />
            </div>
          </div>
        </ActionForm>
      </div>
    </main>
  );
}
