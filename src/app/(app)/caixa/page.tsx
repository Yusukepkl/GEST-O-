"use client";
import Link from "next/link";
import { useState } from "react";
import { Espera, Seta, Valor, recado, useDados } from "@/components/ui";
import { DetalheAvulso } from "@/components/avulso";
import { JanelaZap } from "@/components/zap";
import { listarOrdens, recebimentosEntre } from "@/lib/dados";
import { data, dataCurta, dinheiro } from "@/lib/formato";
import { ANTERIOR, MODOS, colunas, faixa, fechar, somar, type Modo } from "@/lib/periodo";
import { FORMA, type Ordem, type Recebimento } from "@/lib/tipos";

const semCifra = (v: number) => (v ? v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0");
const PAGINA = 30;

export default function Caixa() {
  const [{ modo, n }, setPeriodo] = useState<{ modo: Modo; n: number }>({ modo: "dia", n: 0 });
  const [cobrar, setCobrar] = useState<Ordem | null>(null);
  const [avulso, setAvulso] = useState<Recebimento | null>(null);
  const [todos, setTodos] = useState(false);
  const chave = `${modo}:${n}`;
  const { dados, erro, recarregar } = useDados(async () => {
    const atual = faixa(modo, n), antes = faixa(modo, n - 1);
    const [ordens, pagos] = await Promise.all([listarOrdens(), recebimentosEntre(antes.de, atual.ate)]);
    return {
      chave, modo, n, atual, pagos: pagos.filter((p) => p.pago_em >= atual.de), anterior: somar(pagos.filter((p) => p.pago_em < atual.de)),
      devem: ordens.filter((o) => o.saldo_restante > 0).sort((a, b) => b.saldo_restante - a.saldo_restante),
    };
  }, chave, true);
  if (!dados) return <Espera erro={erro} tentar={recarregar} />;

  const ir = (m: Modo, k: number) => { setTodos(false); setPeriodo({ modo: m, n: Math.min(0, k) }); };
  const { pagos, devem, atual } = dados, carregando = dados.chave !== chave;
  const f = fechar(pagos), total = f.total, aReceber = devem.reduce((s, o) => s + o.saldo_restante, 0);
  const cartoes = `crédito ${dinheiro(f.credito)}, débito ${dinheiro(f.debito)}`;
  const formas: [string, number, string?][] = [["Pix", f.pix], ["Cartão", f.cartao, f.cartao > 0 ? cartoes : undefined], ["Dinheiro", f.dinheiro]];
  if (f.outro > 0) formas.push(["Outro", f.outro]);
  const maiorForma = Math.max(1, ...formas.map(([, v]) => v));
  const barras = colunas(dados.modo, dados.n, pagos), alto = Math.max(1, ...barras.map((b) => b.valor));
  const dias = dados.modo !== "mes" ? [] : barras.filter((b) => b.valor > 0).map((b) => { const d = faixa("dia", b.n); return { ...b, de: d.de, f: fechar(pagos.filter((p) => p.pago_em >= d.de && p.pago_em < d.ate)) }; });
  const soltos = pagos.filter((p) => !p.os);
  const visiveis = todos ? pagos : pagos.slice(0, PAGINA);

  const copiar = async () => {
    const texto = [`Fechamento do caixa: ${atual.nome}${dados.modo === "dia" ? ` (${data(atual.de)})` : ""}`, `Total: ${dinheiro(total)}`, ...formas.map(([nome, v, partes]) => `${nome}: ${dinheiro(v)}${partes ? ` (${partes})` : ""}`), `Recebimentos: ${pagos.length}`, ...(soltos.length ? [`Serviços avulsos: ${soltos.length}, ${dinheiro(somar(soltos))}`] : [])].join("\n");
    try { await navigator.clipboard.writeText(texto); recado("Fechamento copiado"); } catch { recado("O navegador não deixou copiar."); }
  };
  const csv = () => {
    // aspas e apostrofo evitam que a planilha leia texto como formula
    const cel = (v: string) => `"${(/^[=+\-@]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`;
    const linhas = [["Data", "OS", "Cliente", "Valor", "Forma", "Parcelas", "Anotação"], ...pagos.map((p) => [data(p.pago_em), p.os ? String(p.os.numero) : "Avulso", p.nome, p.valor.toFixed(2).replace(".", ","), FORMA[p.forma_pagamento], String(p.parcelas ?? ""), p.detalhe ?? ""])];
    const url = URL.createObjectURL(new Blob(["\ufeff" + linhas.map((l) => l.map(cel).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    Object.assign(document.createElement("a"), { href: url, download: `caixa-${dados.modo}-${atual.de}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  return <>
    <header className="cabeca pb-5.5"><div className="mx-auto max-w-[640px]">
      <h1 className="text-[34px]">Caixa</h1>
      <div role="group" aria-label="Período" className="relative mt-4 mb-2.5 grid grid-cols-4 rounded-2xl bg-marca-2 p-1">
        <i className="absolute inset-y-1 left-1 w-[calc(25%-2px)] rounded-xl bg-white transition-transform duration-300 ease-(--sai)" style={{ transform: `translateX(${MODOS.findIndex(([m]) => m === modo) * 100}%)` }} />
        {MODOS.map(([m, r]) => <button key={m} aria-pressed={m === modo} onClick={() => ir(m, 0)} className={`relative min-h-11 font-semibold transition-colors ${m === modo ? "text-marca" : "text-[#cfeae1]"}`}>{r}</button>)}
      </div>
      <div className="-mx-2.5 grid grid-cols-[44px_1fr_44px] items-center text-center">
        <button className="grid h-11 place-items-center" aria-label="Período anterior" onClick={() => ir(modo, n - 1)}><Seta className="size-6 -scale-x-100" /></button>
        <h2 aria-live="polite" className="text-[19px] font-semibold tracking-normal">{faixa(modo, n).nome}</h2>
        <button className="grid h-11 place-items-center disabled:opacity-30" aria-label="Próximo período" disabled={n >= 0} onClick={() => ir(modo, n + 1)}><Seta /></button>
      </div>
      <div className={`transition-opacity ${carregando ? "opacity-50" : ""}`}>
        <Valor valor={total} className="mt-1.5 text-[clamp(40px,12vw,60px)] leading-none font-[750] tracking-[-.04em] tabular-nums" />
        <p className="mt-2 text-[#d3ebe3]">{pagos.length} {pagos.length === 1 ? "recebimento" : "recebimentos"}. {ANTERIOR[dados.modo]}: {dinheiro(dados.anterior)}.</p>
        {barras.length > 0 && <div key={dados.chave}>
          <div className={`mt-5 flex h-30 ${dados.modo === "mes" ? "gap-0.5" : "gap-1.5"}`}>{barras.map((b, i) => <button key={b.n} disabled={b.n > 0} onClick={() => ir(b.modo, b.n)} aria-label={`${b.nome}: ${dinheiro(b.valor)}`}
            className="flex flex-1 items-end border-b-2 border-[#3b8272] disabled:opacity-100"><i className="barra block w-full rounded-t bg-[#c9efe2]" style={{ height: `${(b.valor / alto) * 100}%`, animationDelay: `${(i * 200) / barras.length}ms` }} /></button>)}</div>
          <div aria-hidden="true" className={`mt-1 flex text-[13px] text-[#d3ebe3] ${dados.modo === "mes" ? "gap-0.5" : "gap-1.5"}`}>{barras.map((b) => <span key={b.n} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">{b.rotulo}</span>)}</div>
        </div>}
      </div>
    </div></header>

    <div className={`mx-auto max-w-[640px] px-1 transition-opacity ${carregando ? "opacity-50" : ""}`}>
      {erro && <p className="mt-4 font-semibold text-alerta">{erro} Os valores podem estar desatualizados.</p>}
      <h2 className="mt-6 mb-3">{dados.modo === "dia" ? "Fechamento do dia" : dados.modo === "mes" ? "Fechamento do mês" : "Como entrou"}</h2>
      <div className="grid gap-2.5">{formas.map(([nome, v, partes]) => <div key={nome} className="grid grid-cols-[78px_1fr_auto] items-center gap-x-2.5"><span>{nome}</span>
        <span>{v > 0 && <i key={dados.chave} className="faixa block h-3.5 rounded-full bg-marca" style={{ width: `${Math.max(2, (v / maiorForma) * 100)}%` }} />}</span><b className="tabular-nums">{dinheiro(v)}</b>
        {partes && <span className="col-span-2 col-start-2 block text-[15px] text-tinta-2 tabular-nums first-letter:uppercase">{partes}</span>}</div>)}</div>
      <div className="mt-5 grid grid-cols-2 gap-2"><button className="botao px-2" onClick={() => void copiar()}>Copiar fechamento</button><button className="botao px-2" disabled={!pagos.length} onClick={csv}>Baixar planilha</button></div>

      {dias.length > 0 && <><h2 className="mt-8 mb-2">Dia a dia</h2>
        <div className="grid grid-cols-[2.9rem_1fr_1fr_1fr_1.1fr] gap-x-1.5 pb-1.5 text-right text-[14px] text-tinta-2" aria-hidden="true"><span className="text-left">Dia</span><span>Pix</span><span>Cartão</span><span>Dinheiro</span><span>Total</span></div>
        {dias.map((d) => <button key={d.n} onClick={() => ir("dia", d.n)} aria-label={`${d.nome}: Pix ${dinheiro(d.f.pix)}, cartão ${dinheiro(d.f.cartao)}, dinheiro ${dinheiro(d.f.dinheiro)}, total ${dinheiro(d.f.total)}`}
          className="grid min-h-12 w-full grid-cols-[2.9rem_1fr_1fr_1fr_1.1fr] items-center gap-x-1.5 border-t border-linha text-right text-[14px] tabular-nums min-[390px]:text-[15px]">
          <span className="text-left font-semibold text-marca">{dataCurta(d.de)}</span>{[d.f.pix, d.f.cartao, d.f.dinheiro].map((v, i) => <span key={i} className={v ? "" : "text-tinta-2"}>{semCifra(v)}</span>)}<b>{semCifra(d.f.total)}</b></button>)}
        {f.outro > 0 && <p className="mt-2 text-[15px] text-tinta-2">O total inclui {dinheiro(f.outro)} em outras formas.</p>}</>}

      <h2 className="mt-8 mb-2">Recebimentos</h2>
      {soltos.length > 0 && <p className="mb-2 text-tinta-2">{soltos.length === 1 ? "1 serviço avulso" : `${soltos.length} serviços avulsos`}, {dinheiro(somar(soltos))}.</p>}
      {visiveis.map((p) => { const conteudo = <><span className="min-w-0"><strong className="block truncate text-[18px]">{p.nome}</strong>
        <span className="text-tinta-2">{dados.modo !== "dia" && `${dataCurta(p.pago_em)}, `}{FORMA[p.forma_pagamento]}{(p.parcelas ?? 0) > 1 && ` em ${p.parcelas}x`}, {p.os ? `OS ${p.os.numero}` : `avulso: ${p.detalhe}`}</span></span><b className="shrink-0 tabular-nums">{dinheiro(p.valor)}</b></>, classe = "flex w-full items-center justify-between gap-3.5 border-t border-linha py-3 text-left";
        return p.os ? <Link key={p.id} href={`/os/${p.os.id}`} className={classe}>{conteudo}</Link> : <button key={p.id} className={classe} onClick={() => setAvulso(p)}>{conteudo}</button>; })}
      {!pagos.length && <p className="text-tinta-2">Nada entrou neste período.</p>}
      {pagos.length > visiveis.length && <button className="botao mt-2 w-full" onClick={() => setTodos(true)}>Mostrar os {pagos.length}</button>}

      <h2 className="mt-8 mb-2">Para receber: {dinheiro(aReceber)}</h2>
      {devem.map((o) => <div key={o.id} className="flex items-center gap-2 border-t border-linha"><Link href={`/os/${o.id}`} className="flex min-w-0 flex-1 items-center justify-between gap-3.5 py-3"><span className="min-w-0"><strong className="block text-[18px] leading-tight [overflow-wrap:anywhere]">{o.cliente_nome}</strong>
        <span className="text-tinta-2">OS {o.numero_os}{o.status === "entregue" && ", já entregue"}</span></span><b className="shrink-0 tabular-nums">{dinheiro(o.saldo_restante)}</b></Link>
        {o.telefone && <button className="botao min-h-11 shrink-0 px-3" aria-label={`Lembrar ${o.cliente_nome} do saldo`} onClick={() => setCobrar(o)}>Lembrar</button>}</div>)}
      {!devem.length && <p className="text-tinta-2">Ninguém está devendo.</p>}
    </div>
    {avulso && <DetalheAvulso a={avulso} fechar={() => setAvulso(null)} feito={() => { setAvulso(null); void recarregar(); }} />}
    {cobrar && <JanelaZap o={cobrar} inicial="cobranca" fechar={() => setCobrar(null)} />}
  </>;
}
