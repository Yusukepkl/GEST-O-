"use client";
import Link from "next/link";
import { useState } from "react";
import { CartaoOS, Espera, useDados } from "@/components/ui";
import { listarOrdens } from "@/lib/dados";
import { digitos, normalizar } from "@/lib/formato";
import type { Ordem } from "@/lib/tipos";

const FILTROS: [string, string, (o: Ordem) => boolean][] = [
  ["todas", "Todas", () => true],
  ["andamento", "Em andamento", (o) => ["aguardando", "laboratorio", "montagem"].includes(o.status)],
  ["prontas", "Prontas", (o) => o.status === "pronto"],
  ["entregues", "Entregues", (o) => o.status === "entregue"],
  ["consertos", "Consertos", (o) => o.tipo === "conserto"],
  ["atrasadas", "Atrasadas", (o) => o.atrasada],
  ["receber", "Falta receber", (o) => o.saldo_restante > 0],
  ["canceladas", "Canceladas", (o) => o.status === "cancelada"],
];
const PAGINA = 60;

export default function TodasAsOS() {
  const { dados, erro, recarregar } = useDados(listarOrdens, "ordens", true);
  const [filtro, setFiltro] = useState("todas");
  const [busca, setBusca] = useState("");
  const [limite, setLimite] = useState(PAGINA);
  if (!dados) return <Espera erro={erro} tentar={recarregar} />;
  const q = normalizar(busca), qd = digitos(busca), serve = FILTROS.find(([k]) => k === filtro)![2];
  const lista = dados.filter((o) => serve(o) && (!q || String(o.numero_os).includes(q) || normalizar(`${o.cliente_nome} ${o.nome_na_os ?? ""}`).includes(q) || (qd.length >= 4 && (o.telefone ?? "").includes(qd))));
  return <div className="mx-auto max-w-6xl">
    <Link href="/" className="elo">Oficina</Link>
    <h1 className="mb-4">Todas as OS</h1>
    {erro && <p className="mb-3 font-semibold text-alerta">{erro} A lista pode estar desatualizada.</p>}
    <input type="search" className="entrada" aria-label="Buscar em todas as OS" placeholder="Número, cliente ou telefone" value={busca} onChange={(e) => { setBusca(e.target.value); setLimite(PAGINA); }} />
    <div role="group" aria-label="Filtro" className="my-4 flex flex-wrap gap-2">{FILTROS.map(([k, nome, f]) => {
      const n = dados.filter(f).length;
      return (n > 0 || k === "todas" || k === filtro) && <button key={k} aria-pressed={k === filtro} onClick={() => { setFiltro(k); setLimite(PAGINA); }}
        className={`min-h-11.5 rounded-full border-[1.5px] px-4 font-semibold ${k === filtro ? "border-marca bg-marca text-white" : "border-[#a9b8b3] bg-white"}`}>{nome} {n}</button>;
    })}</div>
    <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">{lista.slice(0, limite).map((o) => <CartaoOS key={o.id} o={o} />)}</div>
    {!lista.length && <p className="py-8 text-center text-tinta-2">Nenhuma OS encontrada.</p>}
    {lista.length > limite && <button className="botao mt-4 w-full" onClick={() => setLimite(limite + PAGINA)}>Mostrar mais {Math.min(PAGINA, lista.length - limite)}</button>}
  </div>;
}
