import type { Metadata, Viewport } from "next";
import { Instrument_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const sans = Instrument_Sans({ variable: "--font-instrument", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], weight: ["500", "600"] });

export const metadata: Metadata = {
  title: { default: "EasyCARe — Manutenção preventiva inteligente", template: "%s · EasyCARe" },
  description:
    "Saiba exatamente quando seu veículo precisa de manutenção. Planejamento por km e tempo, histórico digital, alertas e oficinas conectadas.",
  applicationName: "EasyCARe",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f8fa" },
    { media: "(prefers-color-scheme: dark)", color: "#07090e" },
  ],
};

/** Aplica o tema salvo antes da primeira pintura (evita piscar). Sem tema salvo, segue o sistema. */
const THEME_BOOT = `try{var t=localStorage.getItem("ec-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
