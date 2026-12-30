interface Place { latitude: number | null; longitude: number | null; name: string; street?: string | null; number?: string | null; district?: string | null; city?: string | null; state?: string | null }

/** Links de rota por URL (sem API paga). Sem coordenadas, usa o endereço cadastrado. */
export function routeLinks(w: Place): { label: string; href: string }[] {
  if (w.latitude != null && w.longitude != null) {
    const ll = `${w.latitude},${w.longitude}`;
    return [
      { label: "Google Maps", href: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(ll)}` },
      { label: "Waze", href: `https://waze.com/ul?ll=${encodeURIComponent(ll)}&navigate=yes` },
      { label: "OpenStreetMap", href: `https://www.openstreetmap.org/directions?to=${encodeURIComponent(ll)}` },
    ];
  }
  const address = [w.street && `${w.street}${w.number ? `, ${w.number}` : ""}`, w.district, w.city, w.state].filter(Boolean).join(", ");
  if (!w.street || !w.city) return [];
  const q = encodeURIComponent(address);
  return [
    { label: "Google Maps", href: `https://www.google.com/maps/dir/?api=1&destination=${q}` },
    { label: "Waze", href: `https://waze.com/ul?q=${q}&navigate=yes` },
    { label: "OpenStreetMap", href: `https://www.openstreetmap.org/search?query=${q}` },
  ];
}

export function formatDistance(km: number | null | undefined): string | null {
  if (km == null) return null;
  const v = Number(km);
  if (v < 1) return `${Math.max(100, Math.round(v * 10) * 100)} m`;
  return `${v.toLocaleString("pt-BR", { maximumFractionDigits: v < 10 ? 1 : 0 })} km`;
}
