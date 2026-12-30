"use client";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  return <main className="mx-auto max-w-3xl px-4 py-16"><ErrorPanel error={error} retry={retry} home="/" homeLabel="Página inicial" /></main>;
}
