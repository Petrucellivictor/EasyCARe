"use client";
import { ListingError } from "@/components/listing/ListingError";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <main className="mx-auto max-w-3xl px-4 py-16"><ListingError retry={reset} /></main>;
}
