import type { Viewport } from "next";
import type { ReactNode } from "react";

// a barra do iPhone acompanha o verde do topo desta tela
export const viewport: Viewport = { themeColor: "#0b5f4d" };
export default function Moldura({ children }: { children: ReactNode }) { return children; }
