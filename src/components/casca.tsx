"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, type ReactNode } from "react";
import { meuPerfil, sair } from "@/lib/dados";
import type { Perfil } from "@/lib/tipos";
import { Espera, Recados, useDados } from "./ui";

const ContextoPerfil = createContext<Perfil | null>(null);
export const usePerfil = () => useContext(ContextoPerfil)!;

const traco = { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
const MENU = [
  { href: "/", nome: "Oficina", icone: <svg {...traco}><circle cx="6.5" cy="13" r="4" /><circle cx="17.5" cy="13" r="4" /><path d="M10.5 12.5c1-.8 2-.8 3 0M2.5 13 4 7M21.5 13 20 7" /></svg> },
  { href: "/clientes", nome: "Clientes", icone: <svg {...traco}><circle cx="12" cy="8" r="4" /><path d="M4 21c.8-4.5 4-7 8-7s7.2 2.5 8 7" /></svg> },
  { href: "/caixa", nome: "Caixa", icone: <svg {...traco}><path d="M3 7h18v12H3zM3 7l3-3h12l3 3" /><circle cx="12" cy="13" r="2.5" /></svg> },
  { href: "/ajustes", nome: "Ajustes", icone: <svg {...traco}><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="3" /><circle cx="8" cy="17" r="3" /></svg> },
];

export function Casca({ children }: { children: ReactNode }) {
  const caminho = usePathname();
  const { dados: perfil, erro, recarregar } = useDados(async () => (await meuPerfil()) ?? "sem-perfil" as const, "perfil");
  const encerrar = async () => { await sair(); window.location.href = "/entrar"; };
  if (!perfil) return <main className="mx-auto max-w-md p-4"><Espera erro={erro} tentar={recarregar} /></main>;
  if (perfil === "sem-perfil" || !perfil.ativo) return <main className="mx-auto grid max-w-md gap-4 p-6 pt-20">
    <h1>Falta liberar sua conta</h1><p>Peça ao administrador da ótica para liberar seu acesso em Ajustes, na parte Equipe.</p>
    <button className="botao botao-forte" onClick={() => void recarregar()}>Já fui liberado</button><button className="botao" onClick={encerrar}>Sair</button></main>;
  const ativo = (h: string) => (h === "/" ? caminho === "/" || caminho.startsWith("/os") : caminho.startsWith(h));
  return <ContextoPerfil.Provider value={perfil}>
    <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-linha bg-white pb-[env(safe-area-inset-bottom)] text-tinta-2 lg:border-t-0 lg:border-r lg:inset-y-0 lg:right-auto lg:flex lg:w-52 lg:flex-col lg:gap-1 lg:p-3 lg:pt-6">
      {MENU.map((m) => <Link key={m.href} href={m.href} aria-current={ativo(m.href) ? "page" : undefined}
        className={`flex min-h-15 flex-col items-center justify-center gap-0.5 text-[14px] font-semibold lg:min-h-12 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-full lg:px-4 lg:text-[17px] ${ativo(m.href) ? "text-marca lg:bg-claro" : ""}`}>{m.icone}{m.nome}</Link>)}
    </nav>
    <main className="mx-auto max-w-[1500px] px-4 pt-[calc(env(safe-area-inset-top)+20px)] pb-28 lg:ml-52 lg:px-8 lg:pb-12">{children}</main>
    <Recados />
  </ContextoPerfil.Provider>;
}
