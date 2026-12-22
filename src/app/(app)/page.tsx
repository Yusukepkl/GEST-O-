"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Espera, Talao, useDados } from "@/components/ui";
import { listarOrdens } from "@/lib/dados";
import { digitos, normalizar } from "@/lib/formato";
import { ETAPA, type Ordem, type Status } from "@/lib/tipos";

const BANCADA: Status[] = ["aguardando", "laboratorio", "montagem", "pronto"];

/** Mais urgente primeiro: previsao mais proxima, depois sem previsao, depois numero. */
const porUrgencia = (a: Ordem, b: Ordem) =>
  (a.previsao_entrega ?? "9999").localeCompare(b.previsao_entrega ?? "9999") || a.numero_os - b.numero_os;

export default function Oficina() {
  const { dados, erro, recarregar } = useDados(listarOrdens, "ordens");
  const [aba, setAba] = useState<Status | "atrasadas">("aguardando");
  const [busca, setBusca] = useState("");
  const grupos = useMemo(() => {
    const g = Object.fromEntries((Object.keys(ETAPA) as Status[]).map((s) => [s, [] as Ordem[]])) as Record<Status, Ordem[]>;
    dados?.forEach((o) => g[o.status].push(o));
    BANCADA.forEach((s) => g[s].sort(porUrgencia));
    g.entregue.sort((a, b) => (b.entregue_em ?? "").localeCompare(a.entregue_em ?? ""));
    return g;
  }, [dados]);
  if (!dados) return <Espera erro={erro} tentar={recarregar} />;

  const atrasadas = dados.filter((o) => o.atrasada).sort(porUrgencia);
  const q = normalizar(busca), qd = digitos(busca);
  const achadas = q ? dados.filter((o) => String(o.numero_os).includes(q) || normalizar(`${o.cliente_nome} ${o.nome_na_os ?? ""}`).includes(q)
    || (qd.length >= 4 && (o.telefone ?? "").includes(qd))) : [];
  const naBancada = BANCADA.includes(aba as Status);
  const lista = aba === "atrasadas" ? atrasadas : grupos[aba];

  return <>
    <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1>Oficina</h1><Link href="/os/nova" className="botao botao-forte">Nova OS</Link>
      <input type="search" className="entrada basis-full lg:order-none lg:max-w-md" aria-label="Buscar OS" placeholder="Número, cliente ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} />
    </header>
    {erro && <p className="mb-3 font-semibold text-numero">{erro} A lista pode estar desatualizada.</p>}

    {q ? <section aria-live="polite"><p className="mb-3">{achadas.length === 1 ? "1 OS encontrada" : `${achadas.length} OS encontradas`}</p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{achadas.map((o) => <Talao key={o.id} o={o} />)}</div></section>
    : <>
      <div role="tablist" aria-label="Etapa" className="mb-3 grid grid-cols-4 gap-px overflow-hidden rounded-md bg-linha lg:hidden">
        {BANCADA.map((s) => <button key={s} role="tab" aria-selected={aba === s} onClick={() => setAba(s)}
          className={`px-1 py-2 text-[14px] leading-tight font-semibold ${aba === s ? "bg-tinta text-white" : "bg-white"}`}>
          <span className="block font-chapa text-[24px]">{grupos[s].length}</span>{ETAPA[s]}</button>)}
      </div>
      <div className="mb-3 flex flex-wrap gap-x-5">
        {atrasadas.length > 0 && <button className="elo text-numero" aria-pressed={aba === "atrasadas"} onClick={() => setAba("atrasadas")}>{atrasadas.length} {atrasadas.length === 1 ? "atrasada" : "atrasadas"}</button>}
        <button className="elo" aria-pressed={aba === "entregue"} onClick={() => setAba("entregue")}>Entregues ({grupos.entregue.length})</button>
        {grupos.cancelada.length > 0 && <button className="elo" aria-pressed={aba === "cancelada"} onClick={() => setAba("cancelada")}>Canceladas ({grupos.cancelada.length})</button>}
        {!naBancada && <button className="elo hidden lg:inline-flex" onClick={() => setAba("aguardando")}>Voltar para a bancada</button>}
      </div>

      <section className={naBancada ? "lg:hidden" : ""}>
        {!naBancada && <h2 className="mb-3">{aba === "atrasadas" ? "Passaram da previsão" : aba === "entregue" ? "Entregues" : "Canceladas"}</h2>}
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{lista.map((o) => <Talao key={o.id} o={o} />)}</div>
        {!lista.length && <p className="folha text-center">{dados.length ? "Nenhuma OS nesta etapa." : "Nenhuma OS ainda. Toque em Nova OS para abrir a primeira, ou importe seus dados em Ajustes."}</p>}
      </section>
      {naBancada && <div className="hidden grid-cols-4 items-start gap-4 lg:grid">
        {BANCADA.map((s) => <section key={s}><h2 className="mb-3 flex justify-between border-b-2 border-tinta pb-1"><span>{ETAPA[s]}</span><span>{grupos[s].length}</span></h2>
          <div className="grid gap-3">{grupos[s].map((o) => <Talao key={o.id} o={o} />)}</div></section>)}
      </div>}
    </>}
  </>;
}
