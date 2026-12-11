export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="grid place-items-center py-16" role="status">
      <span className="relative flex size-10 items-center justify-center" aria-hidden>
        <span className="absolute inset-0 animate-spin rounded-full border-[3px] border-cream-300 border-t-brand-500" />
        <span className="size-2 rounded-full bg-lime-400" />
      </span>
      <span className="sr-only">{label}</span>
    </div>
  );
}
