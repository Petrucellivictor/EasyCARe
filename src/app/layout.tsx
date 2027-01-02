import type { Metadata, Viewport } from "next";
import { Saira } from "next/font/google";
import "./globals.css";
import "./accessibility.css";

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
  themeColor: "#07111f", // o app abre no escuro, qualquer que seja o tema do aparelho
};

/** Aplica o tema e as opções de leitura salvas antes da primeira pintura (evita piscar). Sem escolha, abre no escuro; "system" segue o aparelho. */
const THEME_BOOT = `var r=document.documentElement;try{var t=localStorage.getItem("ec-theme");if(t!=="system")r.dataset.theme=t==="light"?"light":"dark";[["text",["large","larger"]],["contrast",["more"]],["motion",["reduce"]]].forEach(function(a){var v=localStorage.getItem("ec-"+a[0]);if(a[1].indexOf(v)>=0)r.dataset[a[0]]=v})}catch(e){r.dataset.theme="dark"}`;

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
