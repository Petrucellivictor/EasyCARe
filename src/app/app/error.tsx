"use client";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorPanel error={error} retry={retry} home="/app" homeLabel="Voltar ao início" />;
}
