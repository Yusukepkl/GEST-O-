import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const texto = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-texto" });

export const metadata: Metadata = {
  title: "Gestão da Ótica",
  description: "Ordens de serviço, clientes, receitas e caixa da ótica.",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Ótica", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f1f5f3" };

export default function Raiz({ children }: { children: ReactNode }) {
  return <html lang="pt-BR" className={texto.variable}><body>{children}</body></html>;
}
