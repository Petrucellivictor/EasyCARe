import { CarFront } from "lucide-react";
import { EmptyState, LinkButton } from "@/components/ui/primitives";
export default function NotFound() {
  return <EmptyState icon={<CarFront className="size-6" />} title="Este anúncio não está mais disponível" description="Ele pode ter sido vendido, pausado ou removido." action={<LinkButton href="/app/classificados">Ver outros anúncios</LinkButton>} />;
}
