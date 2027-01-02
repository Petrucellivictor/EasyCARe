import { LISTING_STATUS_LABEL, type ListingStatus } from "@/lib/listings";

const TONE: Record<ListingStatus, string> = {
  draft: "bg-slate-100 text-slate-700", pending_verification: "bg-status-soon/15 text-status-soon-ink", published: "bg-status-ok/12 text-status-ok-ink",
  paused: "bg-status-urgent/12 text-status-urgent-ink", sold: "bg-brand-50 text-brand-800", removed: "bg-status-overdue/12 text-status-overdue-ink",
};
export function ListingStatusChip({ status }: { status: ListingStatus }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-bold ${TONE[status]}`}>{LISTING_STATUS_LABEL[status]}</span>;
}
