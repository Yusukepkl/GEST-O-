"use client";
import Link from "next/link";
import { useState } from "react";
import { Espera, useDados } from "@/components/ui";
import { listarClientes } from "@/lib/dados";
import { data, digitos, dinheiro, normalizar, resumoGrau, telefone } from "@/lib/formato";

export default function Clientes() {
  const { dados, erro, recarregar } = useDados(listarClientes, "clientes");
  const [busca, setBusca] = useState("");
  if (!dados) return <Espera erro={erro} tentar={recarregar} />;
  const q = normalizar(busca), qd = digitos(busca);
  const lista = dados.filter((c) => !q || normalizar(`${c.nome} ${c.nome_contato ?? ""}`).includes(q) || (qd.length >= 4 && (c.telefone ?? "").includes(qd)))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return <div className="mx-auto max-w-4xl">
    <h1 className="mb-4">Clientes</h1>
    <input type="search" className="entrada mb-4" aria-label="Buscar cliente" placeholder="Nome ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} />
    <div className="folha py-0">{lista.map((c) => <Link key={c.id} href={`/clientes/${c.id}`} className="block border-t border-linha py-3 first:border-t-0">
      <span className="flex items-baseline justify-between gap-3"><strong className="text-[19px]">{c.nome}</strong><span className="shrink-0 text-tinta-2">{c.qtd_os} OS</span></span>
      {(c.telefone || c.ultima_os) && <span className="block text-tinta-2">{[telefone(c.telefone), c.ultima_os && `última em ${data(c.ultima_os)}`].filter(Boolean).join(", ")}</span>}
      {c.ultimo_grau && <span className="block tabular-nums">{resumoGrau(c.ultimo_grau)}</span>}
      {c.saldo_aberto > 0 && <strong className="block text-alerta">Deve {dinheiro(c.saldo_aberto)}</strong>}
    </Link>)}
    {!lista.length && <p className="py-6 text-center">{dados.length ? "Ninguém com esse nome ou telefone." : "Os clientes entram aqui quando você abre uma OS."}</p>}</div>
  </div>;
}
