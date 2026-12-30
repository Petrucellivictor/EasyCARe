"use client";
import { ListingError } from "@/components/listing/ListingError";
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return <ListingError retry={retry} />;
}
