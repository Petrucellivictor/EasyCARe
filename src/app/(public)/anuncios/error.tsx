"use client";
import { ListingError } from "@/components/listing/ListingError";
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return <main className="mx-auto max-w-3xl px-4 py-16"><ListingError retry={retry} /></main>;
}
