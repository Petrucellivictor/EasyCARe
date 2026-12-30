import Link from "next/link";
import { CarFront } from "lucide-react";
import { EmptyState, buttonClass } from "@/components/ui/primitives";
export default function NotFound() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-16">
      <EmptyState icon={<CarFront className="size-6" />} title="Este anúncio não está mais disponível" description="Ele pode ter sido vendido, pausado ou removido." action={<Link href="/anuncios" className={buttonClass("primary")}>Ver outros anúncios</Link>} />
    </main>
  );
}
