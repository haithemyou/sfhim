"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

export interface ActionState {
  ok?: string;
  error?: string;
}
export type AdminAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

export function SubmitButton({ label, pendingLabel = "جارٍ الحفظ...", className = "btn-primary !py-2.5 text-sm" }: { label: string; pendingLabel?: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? pendingLabel : label}
    </button>
  );
}

/** <form> bound to a server action that returns {ok} / {error}, shown inline. */
export default function ActionForm({
  action, children, submitLabel = "حفظ", className = "", submitClassName, inline = false, encType,
}: {
  action: AdminAction;
  children?: React.ReactNode;
  submitLabel?: string;
  className?: string;
  submitClassName?: string;
  inline?: boolean;
  encType?: string;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(action, {});
  return (
    <form action={formAction} className={className} encType={encType}>
      {children}
      <div className={inline ? "flex items-center gap-2" : "mt-4 flex flex-wrap items-center gap-3"}>
        <SubmitButton label={submitLabel} className={submitClassName} />
        {state.ok && <span className="text-sm font-bold text-green-700" role="status">✓ {state.ok}</span>}
        {state.error && <span className="text-sm font-bold text-red-600" role="alert">{state.error}</span>}
      </div>
    </form>
  );
}
