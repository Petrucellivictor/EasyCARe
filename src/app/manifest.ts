import type { MetadataRoute } from "next";

/** Permite instalar o EasyCARe na tela inicial do celular e no computador (continua sendo o app web, DT-001). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/app", name: "EasyCARe", short_name: "EasyCARe", lang: "pt-BR", start_url: "/app", scope: "/", display: "standalone",
    description: "Manutenção preventiva, histórico e oficinas para qualquer veículo.",
    background_color: "#f5f6f8", theme_color: "#0e1a2b",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    shortcuts: [
      { name: "Minha garagem", url: "/app/garagem" }, { name: "Manutenções", url: "/app/manutencoes" }, { name: "Conversas", url: "/app/chat" },
    ],
  };
}
