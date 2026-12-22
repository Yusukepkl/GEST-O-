"use client";
import Link from "next/link";
import { useState } from "react";
import { Espera, useDados } from "@/components/ui";
import { listarOrdens, pagamentosEntre, pagamentosSemData } from "@/lib/dados";
import { dataCurta, dinheiro, hoje } from "@/lib/formato";
import { FORMA, type Forma } from "@/lib/tipos";

const somarMes = (m: string, n: number) => { const [a, b] = m.split("-").map(Number); return new Date(Date.UTC(a, b - 1 + n, 1)).toISOString().slice(0, 7); };
const nomeMes = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });

export default function Caixa() {
  const [mes, setMes] = useState(hoje().slice(0, 7));
  const { dados, erro, recarregar } = useDados(async () => {
    const [ordens, pagos, semData] = await Promise.all([listarOrdens(), pagamentosEntre(`${mes}-01`, `${somarMes(mes, 1)}-01`), pagamentosSemData()]);
    return { mes, devem: ordens.filter((o) => o.saldo_restante > 0), pagos, semData };
  }, mes);
  if (!dados) return <Espera erro={erro} tentar={recarregar} />;
  const { devem, pagos, semData } = dados;
  const total = pagos.reduce((s, p) => s + p.valor, 0), aReceber = devem.reduce((s, o) => s + o.saldo_restante, 0);
  const formas = (Object.keys(FORMA) as Forma[]).map((f) => [f, pagos.filter((p) => p.forma_pagamento === f).reduce((s, p) => s + p.valor, 0)] as const).filter(([, v]) => v > 0);
  return <div className="mx-auto max-w-5xl">
    <h1 className="mb-4">Caixa</h1>
    {erro && <p className="mb-3 font-semibold text-numero">{erro}</p>}
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <section className={`folha ${dados.mes !== mes ? "opacity-50" : ""}`}>
        <div className="flex items-center justify-between"><button className="elo" onClick={() => setMes(somarMes(mes, -1))}>Anterior</button><h2 className="first-letter:uppercase">{nomeMes(mes)}</h2>
          <button className="elo" disabled={mes >= hoje().slice(0, 7)} onClick={() => setMes(somarMes(mes, 1))}>Próximo</button></div>
        <p className="mt-3">Recebido</p><p className="font-chapa text-[32px]">{dinheiro(total)}</p>
        {formas.map(([f, v]) => <div key={f} className="mt-2"><div className="flex justify-between"><span>{FORMA[f]}</span><span className="tabular-nums">{dinheiro(v)}</span></div>
          <div className="h-2 bg-talao-claro"><div className="h-full bg-tinta" style={{ width: `${(v / total) * 100}%` }} /></div></div>)}
        {semData > 0 && <p className="mt-4 text-tinta-2">Mais {dinheiro(semData)} em pagamentos antigos sem data anotada, fora de qualquer mês.</p>}
        {pagos.length > 0 && <div className="mt-4">{pagos.map((p) => <Link key={p.id} href={`/os/${p.os_id}`} className="flex justify-between gap-3 border-t border-linha py-2"><span>{dataCurta(p.pago_em)}, OS {p.ordens_servico.numero_os}, {FORMA[p.forma_pagamento].toLowerCase()}</span><strong className="tabular-nums">{dinheiro(p.valor)}</strong></Link>)}</div>}
        {!pagos.length && <p className="mt-3 text-tinta-2">Nenhum pagamento com data neste mês.</p>}
      </section>
      <section className="folha"><h2>A receber</h2><p className="font-chapa text-[32px]">{dinheiro(aReceber)}</p>
        {devem.map((o) => <Link key={o.id} href={`/os/${o.id}`} className="flex justify-between gap-3 border-t border-linha py-2"><span>{o.cliente_nome}<span className="block text-tinta-2">OS {o.numero_os}{o.status === "entregue" && ", já entregue"}</span></span><strong className="tabular-nums">{dinheiro(o.saldo_restante)}</strong></Link>)}
        {!devem.length && <p className="mt-2 text-tinta-2">Ninguém está devendo.</p>}
      </section>
    </div>
  </div>;
}
