import type { Metadata, Viewport } from "next";
import { Saira } from "next/font/google";
import "./globals.css";

// Saira é variável também na largura: estreita nos títulos, números e placas, normal no texto.
const sans = Saira({ variable: "--font-saira", subsets: ["latin"], axes: ["wdth"] });

export const metadata: Metadata = {
  title: { default: "EasyCARe — Manutenção preventiva inteligente", template: "%s · EasyCARe" },
  description:
    "Saiba quando seu veículo precisa de manutenção. Informe os intervalos do manual, a quilometragem e os últimos serviços. O EasyCARe calcula a previsão e avisa antes de vencer.",
  applicationName: "EasyCARe",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e6f0fa" },
    { media: "(prefers-color-scheme: dark)", color: "#07111f" },
  ],
};

/** Aplica o tema salvo antes da primeira pintura (evita piscar). Sem escolha, abre no escuro; "system" segue o aparelho. */
const THEME_BOOT = `try{var t=localStorage.getItem("ec-theme");if(t!=="system")document.documentElement.dataset.theme=t==="light"?"light":"dark"}catch(e){document.documentElement.dataset.theme="dark"}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={sans.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
