export function ListingSkeleton() {
  return (
    <div role="status" aria-label="Carregando anúncios" className="animate-pulse">
      <div className="h-9 w-64 max-w-full rounded-xl bg-slate-200" />
      <div className="mt-4 h-5 w-96 max-w-full rounded-lg bg-slate-100" />
      <div className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(min(100%,248px),1fr))] gap-4">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="card overflow-hidden"><div className="aspect-[4/3] bg-slate-100" /><div className="space-y-3 p-4"><div className="h-6 w-28 rounded bg-slate-200" /><div className="h-4 w-full rounded bg-slate-100" /><div className="h-4 w-2/3 rounded bg-slate-100" /></div></div>
        ))}
      </div>
    </div>
  );
}
