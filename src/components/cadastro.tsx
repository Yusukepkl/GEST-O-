"use client";
import type { Cadastro, Cliente } from "@/lib/tipos";
import { Campo, Texto } from "./ui";

export const cadastroVazio = (c?: Cliente | null): Cadastro => ({ nome_contato: c?.nome_contato ?? "", observacoes: c?.observacoes ?? "" });

/** Parte opcional do cadastro. Ninguem precisa preencher para abrir uma OS. */
export function CamposCadastro({ c, mudar }: { c: Cadastro; mudar: (c: Cadastro) => void }) {
  return <>
    <Campo rotulo="Como é chamado"><Texto autoComplete="off" valor={c.nome_contato} mudar={(v) => mudar({ ...c, nome_contato: v })} /></Campo>
    <Campo rotulo="Observações do cliente"><textarea className="entrada" value={c.observacoes} onChange={(e) => mudar({ ...c, observacoes: e.target.value })} /></Campo>
  </>;
}
