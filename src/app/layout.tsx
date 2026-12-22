import type { Metadata, Viewport } from "next";
import { Archivo_Black, Source_Sans_3 } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const titulo = Archivo_Black({ weight: "400", subsets: ["latin"], variable: "--font-titulo" });
const texto = Source_Sans_3({ subsets: ["latin"], variable: "--font-texto" });

export const metadata: Metadata = {
  title: "Gestão da Ótica",
  description: "Ordens de serviço, clientes, receitas e caixa da ótica.",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Ótica", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#e9edf1" };

export default function Raiz({ children }: { children: ReactNode }) {
  return <html lang="pt-BR" className={`${titulo.variable} ${texto.variable}`}><body>{children}</body></html>;
}
