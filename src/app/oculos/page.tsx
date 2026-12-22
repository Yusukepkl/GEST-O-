import type { Metadata, Viewport } from "next";
import { Acompanhar } from "./acompanhar";

// Aberta pelo cliente, sem login. O titulo e a descricao aparecem na previa do WhatsApp.
const title = "Acompanhe seu óculos", description = "Veja se o seu óculos já está pronto para retirada.";
export const metadata: Metadata = { title, description, openGraph: { title, description, locale: "pt_BR", type: "website" } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0b5f4d" };

export default function PaginaOculos() { return <Acompanhar />; }
