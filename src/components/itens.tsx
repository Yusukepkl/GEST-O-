"use client";
import { adivinharTipo, dinheiro, lerValor } from "@/lib/formato";
import type { Item, Status, TipoOS } from "@/lib/tipos";

export interface ItemEscrito { descricao: string; valor: string; etapa?: Status | null }
export const itemVazio = (): ItemEscrito => ({ descricao: "", valor: "" });
export const lerItens = (l: ItemEscrito[]): Item[] =>
  l.filter((i) => i.descricao.trim()).map((i) => ({ descricao: i.descricao, tipo: adivinharTipo(i.descricao), valor: lerValor(i.valor) ?? 0, etapa: i.etapa ?? null }));
export const somaItens = (l: ItemEscrito[]) => l.reduce((s, i) => s + (lerValor(i.valor) ?? 0), 0);

export const COMUNS: Record<TipoOS, string[]> = { grau: ["Visão simples", "Multifocal", "Troca de lentes", "Conserto"], conserto: ["Limpar lentes", "Solda", "Haste", "Charneira", "Plaquetas", "Parafuso"] };
/** Os servicos mais pedidos, com um toque. Tocar de novo tira. */
export function ServicosComuns({ tipo, itens, mudar }: { tipo: TipoOS; itens: ItemEscrito[]; mudar: (l: ItemEscrito[]) => void }) {
  const tem = (d: string) => itens.some((i) => i.descricao === d);
  const tocar = (d: string) => {
    if (tem(d)) { const l = itens.filter((i) => i.descricao !== d); return mudar(l.length ? l : [itemVazio()]); }
    const vaga = itens.findIndex((i) => !i.descricao.trim());
    mudar(vaga < 0 ? [...itens, { ...itemVazio(), descricao: d }] : itens.map((i, n) => (n === vaga ? { ...i, descricao: d } : i)));
  };
  return <div className="flex flex-wrap gap-2">{COMUNS[tipo].map((d) => <button key={d} type="button" aria-pressed={tem(d)} onClick={() => tocar(d)}
    className={`botao min-h-11 px-3.5 ${tem(d) ? "botao-forte" : ""}`}>{d}</button>)}</div>;
}

export function EditorItens({ itens, mudar, exemplo = "Ex.: multifocal foto" }: { exemplo?: string; itens: ItemEscrito[]; mudar: (l: ItemEscrito[]) => void }) {
  const p = (n: number, x: Partial<ItemEscrito>) => mudar(itens.map((i, k) => (k === n ? { ...i, ...x } : i)));
  return <div className="grid gap-2">
    {itens.map((i, n) => <div key={n} className="flex gap-2">
      <input className="entrada flex-1" aria-label="Serviço" placeholder={exemplo} value={i.descricao} onChange={(e) => p(n, { descricao: e.target.value })} />
      <input className="entrada w-28 shrink-0" aria-label="Valor em reais" inputMode="decimal" placeholder="R$" value={i.valor} onChange={(e) => p(n, { valor: e.target.value })} />
      {itens.length > 1 && <button type="button" aria-label="Tirar serviço" className="w-9 shrink-0 text-2xl text-alerta" onClick={() => mudar(itens.filter((_, k) => k !== n))}>×</button>}
    </div>)}
    <div className="flex items-center justify-between"><button type="button" className="elo" onClick={() => mudar([...itens, itemVazio()])}>Adicionar serviço</button>
      {itens.length > 1 && somaItens(itens) > 0 && <span>Soma {dinheiro(somaItens(itens))}</span>}</div>
  </div>;
}
