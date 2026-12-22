"use client";
import type { Cadastro, Cliente } from "@/lib/tipos";
import { Campo, Texto } from "./ui";

export const cadastroVazio = (c?: Cliente | null): Cadastro => ({
  nome_contato: c?.nome_contato ?? "", endereco: c?.endereco ?? "", bairro: c?.bairro ?? "", cidade: c?.cidade ?? "", observacoes: c?.observacoes ?? "",
});

/** Parte opcional do cadastro. Ninguem precisa preencher para abrir uma OS. */
export function CamposCadastro({ c, mudar }: { c: Cadastro; mudar: (c: Cadastro) => void }) {
  const p = (k: keyof Cadastro) => (v: string) => mudar({ ...c, [k]: v });
  return <>
    <Campo rotulo="Como é chamado"><Texto autoComplete="off" valor={c.nome_contato} mudar={p("nome_contato")} /></Campo>
    <Campo rotulo="Endereço e número"><Texto autoComplete="off" valor={c.endereco} mudar={p("endereco")} /></Campo>
    <div className="grid grid-cols-2 gap-3">
      <Campo rotulo="Bairro"><Texto autoComplete="off" valor={c.bairro} mudar={p("bairro")} /></Campo>
      <Campo rotulo="Cidade"><Texto autoComplete="off" valor={c.cidade} mudar={p("cidade")} /></Campo>
    </div>
    <Campo rotulo="Observações do cliente"><textarea className="entrada" value={c.observacoes} onChange={(e) => p("observacoes")(e.target.value)} /></Campo>
  </>;
}
