"use client";
/** Pede a posição ao navegador, com mensagem clara para cada falha. */
export function askPosition(precise = false): Promise<{ lat: number; lng: number; accuracy: number } | { error: string }> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) { resolve({ error: "Este navegador não informa a localização." }); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => resolve({ error: e.code === e.PERMISSION_DENIED ? "Localização não autorizada. Libere nas permissões do navegador." : e.code === e.TIMEOUT ? "O aparelho demorou para informar a localização. Tente de novo." : "Não foi possível obter a localização." }),
      { enableHighAccuracy: precise, timeout: 12_000, maximumAge: precise ? 0 : 300_000 },
    );
  });
}
