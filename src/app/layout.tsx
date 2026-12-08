import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "EasyCARe — Manutenção preventiva inteligente", template: "%s · EasyCARe" },
  description:
    "Saiba exatamente quando seu veículo precisa de manutenção. Planejamento por km e tempo, histórico digital, alertas e oficinas conectadas.",
  applicationName: "EasyCARe",
};

export const viewport: Viewport = { themeColor: "#0b1430", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
