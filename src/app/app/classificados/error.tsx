"use client";
import { ListingError } from "@/components/listing/ListingError";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <ListingError retry={reset} />;
}
