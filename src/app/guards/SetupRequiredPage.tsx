import { TriangleAlert } from 'lucide-react';

/** Shown instead of the app when Supabase isn't configured: nothing can work without it. */
export function SetupRequiredPage() {
  return (
    <div className="mx-auto grid min-h-dvh max-w-xl content-center px-4">
      <div
        role="alert"
        className="flex items-start gap-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-700"
      >
        <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
        <div>
          <p className="font-medium">Supabase is not configured</p>
          <p className="mt-0.5">
            Copy <code>.env.example</code> to <code>.env.local</code> and fill in your Supabase URL
            and publishable key, then restart the dev server. MealMate needs it to sign you in and
            store your data.
          </p>
        </div>
      </div>
    </div>
  );
}
