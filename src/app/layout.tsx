import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Semi_Condensed } from "next/font/google";
import "./globals.css";
import "./accessibility.css";

// Barlow nasceu das placas de carro e da sinalização de estrada. A versão estreita faz títulos, placas e números.
const sans = Barlow({ variable: "--font-barlow", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const display = Barlow_Semi_Condensed({ variable: "--font-barlow-condensed", subsets: ["latin"], weight: ["500", "600", "700"] });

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
    { media: "(prefers-color-scheme: light)", color: "#f5f6f8" },
    { media: "(prefers-color-scheme: dark)", color: "#0a1120" },
  ],
};

/** Aplica o tema e as opções de leitura salvas antes da primeira pintura (evita piscar). Sem nada salvo, segue o sistema. */
const THEME_BOOT = `try{var t=localStorage.getItem("ec-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t;[["text",["large","larger"]],["contrast",["more"]],["motion",["reduce"]]].forEach(function(a){var v=localStorage.getItem("ec-"+a[0]);if(a[1].indexOf(v)>=0)document.documentElement.dataset[a[0]]=v})}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={`${sans.variable} ${display.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
