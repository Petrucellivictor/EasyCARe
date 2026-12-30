import { Silhouette } from "@/components/vehicle/Silhouette";
import type { VehicleType } from "@/lib/types";

export const photoUrl = (id: string) => `/api/anuncios/fotos/${id}`;

/** Foto do anúncio ou, sem foto, a ilustração do tipo de veículo. */
export function ListingImage({ photoId, type, alt, className = "", eager = false }: { photoId: string | null | undefined; type: VehicleType; alt: string; className?: string; eager?: boolean }) {
  return (
    <div className={`studio relative overflow-hidden ${className}`}>
      {photoId
        // eslint-disable-next-line @next/next/no-img-element -- rota que assina a URL do bucket privado
        ? <img src={photoUrl(photoId)} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" className="size-full object-cover" />
        : <Silhouette type={type} className="absolute bottom-[8%] left-1/2 w-[78%] -translate-x-1/2" />}
    </div>
  );
}
