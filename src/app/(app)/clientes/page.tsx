"use client";
import Link from "next/link";
import { useState } from "react";
import { LinhaGrau } from "@/components/grau";
import { Espera, useDados } from "@/components/ui";
import { listarClientes } from "@/lib/dados";
import { data, digitos, dinheiro, normalizar, telefone } from "@/lib/formato";

export default function Clientes() {
  const { dados, erro, recarregar } = useDados(listarClientes, "clientes", true);
  const [busca, setBusca] = useState("");
  if (!dados) return <Espera erro={erro} tentar={recarregar} />;
  const q = normalizar(busca), qd = digitos(busca);
  const lista = dados.filter((c) => !q || normalizar(`${c.nome} ${c.nome_contato ?? ""}`).includes(q) || (qd.length >= 4 && (c.telefone ?? "").includes(qd)))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const devendo = dados.filter((c) => c.saldo_aberto > 0).length;
  return <>
    <header className="cabeca pb-5"><div className="mx-auto max-w-4xl"><h1 className="text-[34px]">Clientes</h1>
      <p className="mt-1 mb-4 text-[#d3ebe3]">{dados.length} {dados.length === 1 ? "cadastro" : "cadastros"}{devendo > 0 && `, ${devendo} com saldo em aberto`}.</p>
      <input type="search" className="entrada border-0" aria-label="Buscar cliente" placeholder="Nome ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} /></div></header>
    {erro && <p className="mx-auto mt-3 max-w-4xl font-semibold text-alerta">{erro} A lista pode estar desatualizada.</p>}
    <div className="mx-auto max-w-4xl pt-4">
    <div className="folha py-0">{lista.map((c) => <Link key={c.id} href={`/clientes/${c.id}`} className="block border-t border-linha py-3 first:border-t-0">
      <span className="flex items-baseline justify-between gap-3"><strong className="min-w-0 text-[19px] [overflow-wrap:anywhere]">{c.nome}</strong><span className="shrink-0 text-tinta-2">{c.qtd_os} OS</span></span>
      {(c.telefone || c.ultima_os) && <span className="block text-tinta-2">{[telefone(c.telefone), c.ultima_os && `última em ${data(c.ultima_os)}`].filter(Boolean).join(", ")}</span>}
      {c.ultimo_grau && <span className="block tabular-nums"><LinhaGrau g={c.ultimo_grau} /></span>}
      {c.saldo_aberto > 0 && <strong className="block text-alerta">Deve {dinheiro(c.saldo_aberto)}</strong>}
    </Link>)}
    {!lista.length && <p className="py-6 text-center">{dados.length ? "Ninguém com esse nome ou telefone." : "Os clientes entram aqui quando você abre uma OS."}</p>}</div>
    </div>
  </>;
}
