"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, type ReactNode } from "react";
import { meuAcesso, obterMarca, sair } from "@/lib/dados";
import type { Acesso } from "@/lib/tipos";
import { ContextoMarca, MarcaDaOtica } from "./marca";
import { Suspenso } from "./suspenso";
import { Espera, Recados, useDados } from "./ui";

const ContextoPerfil = createContext<Acesso | null>(null);
export const usePerfil = () => useContext(ContextoPerfil)!;

const MENU = [
  { href: "/", nome: "Oficina" }, { href: "/consertos", nome: "Consertos" }, { href: "/os/nova", nome: "Nova OS" }, { href: "/clientes", nome: "Clientes" }, { href: "/caixa", nome: "Caixa" },
];
const item = "grid min-h-13 place-items-center rounded-[14px] text-[13px] font-semibold min-[375px]:text-[14px] lg:justify-start lg:px-4 lg:text-[17px]";

export function Casca({ children }: { children: ReactNode }) {
  const caminho = usePathname();
  const { dados: perfil, erro, recarregar } = useDados(async () => (await meuAcesso()) ?? "sem-perfil" as const, caminho); // confere a cada tela: a suspensao vale na hora
  const liberado = perfil !== null && perfil !== "sem-perfil" && perfil.empresa_ativa && perfil.ativo;
  const { dados: marca, recarregar: recarregarMarca } = useDados(async () => (liberado ? obterMarca() : null), `marca ${liberado}`);
  const encerrar = async () => { await sair(); window.location.href = "/entrar"; };
  if (!perfil) return <main className="mx-auto max-w-md p-4"><Espera erro={erro} tentar={recarregar} /></main>;
  if (perfil !== "sem-perfil" && !perfil.empresa_ativa) return <main className="grid min-h-dvh place-items-center bg-marca p-4"><Suspenso empresa={perfil.empresa_nome} aguardando={perfil.aguardando} contato={perfil} voltar={encerrar} /></main>;
  if (perfil === "sem-perfil" || !perfil.ativo) return <main className="mx-auto grid max-w-md gap-4 p-6 pt-20">
    <h1>Falta liberar sua conta</h1><p>Peça ao dono da ótica para liberar seu acesso em Ajustes, na parte Equipe.</p>
    <button className="botao botao-forte" onClick={() => void recarregar()}>Já fui liberado</button><button className="botao" onClick={encerrar}>Sair</button></main>;
  const ativo = (h: string) => (h === "/" ? caminho === "/" || (caminho.startsWith("/os") && caminho !== "/os/nova") : caminho.startsWith(h));
  const cor = (h: string) => (h === "/os/nova" ? "bg-marca text-[15px] font-bold whitespace-nowrap text-white" : ativo(h) ? "bg-claro text-marca" : "text-tinta-2");
  return <ContextoPerfil.Provider value={perfil}><ContextoMarca.Provider value={{ marca, recarregar: recarregarMarca }}>
    <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-[1fr_1.2fr_1.25fr_1fr_.85fr] gap-0.5 border-t border-linha bg-white px-1.5 min-[375px]:px-2.5 pt-2 pb-[calc(env(safe-area-inset-bottom)+8px)] lg:inset-y-0 lg:right-auto lg:flex lg:w-52 lg:flex-col lg:border-t-0 lg:border-r lg:pt-6">
      <MarcaDaOtica className="mb-4 hidden px-3 lg:flex lg:h-26 lg:flex-col lg:items-start lg:justify-end" />
      {MENU.map((m) => <Link key={m.href} href={m.href} aria-current={ativo(m.href) ? "page" : undefined} className={`${item} ${cor(m.href)}`}>{m.nome}</Link>)}
      <Link href="/ajustes" aria-current={ativo("/ajustes") ? "page" : undefined} className={`${item} hidden lg:grid ${cor("/ajustes")}`}>Ajustes</Link>
      {perfil.admin && <Link href="/oticas" aria-current={ativo("/oticas") ? "page" : undefined} className={`${item} hidden lg:grid ${cor("/oticas")}`}>Óticas</Link>}
    </nav>
    <main className="px-4 pt-[calc(env(safe-area-inset-top)+20px)] pb-32 lg:ml-52 lg:px-8 lg:pt-5 lg:pb-12">{children}</main>
    <Recados />
  </ContextoMarca.Provider></ContextoPerfil.Provider>;
}
