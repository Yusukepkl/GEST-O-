"use client";
import { createContext, useContext } from "react";
import type { Marca } from "@/lib/tipos";

export const ContextoMarca = createContext<{ marca: Marca | null; recarregar: () => Promise<void> }>({ marca: null, recarregar: async () => {} });
export const useMarca = () => useContext(ContextoMarca);

/** O logo sobre um cartao branco, para aparecer bem tambem na faixa verde. */
export const Logo = ({ src, className = "h-10 max-w-28" }: { src: string; className?: string }) =>
  <span className="inline-flex shrink-0 rounded-[10px] bg-white p-1"><img src={src} alt="" className={`w-auto object-contain ${className}`} /></span>;

/** Logo e nome da otica de quem entrou. Sem logo, so o nome. */
export function MarcaDaOtica({ className = "" }: { className?: string }) {
  const { marca } = useMarca();
  return <p className={`flex min-h-12 min-w-0 items-center gap-2.5 font-semibold ${className}`}>
    {marca && <>{marca.logo && <Logo src={marca.logo} />}<span className="line-clamp-2 min-w-0 leading-tight [overflow-wrap:anywhere]">{marca.nome}</span></>}</p>;
}
