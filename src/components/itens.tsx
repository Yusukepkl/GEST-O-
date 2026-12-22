"use client";
import { adivinharTipo, dinheiro, lerValor } from "@/lib/formato";
import type { Item } from "@/lib/tipos";

export interface ItemEscrito { descricao: string; valor: string }
export const itemVazio = (): ItemEscrito => ({ descricao: "", valor: "" });
export const lerItens = (l: ItemEscrito[]): Item[] =>
  l.filter((i) => i.descricao.trim()).map((i) => ({ descricao: i.descricao, tipo: adivinharTipo(i.descricao), valor: lerValor(i.valor) ?? 0 }));
export const somaItens = (l: ItemEscrito[]) => l.reduce((s, i) => s + (lerValor(i.valor) ?? 0), 0);

export function EditorItens({ itens, mudar }: { itens: ItemEscrito[]; mudar: (l: ItemEscrito[]) => void }) {
  const p = (n: number, x: Partial<ItemEscrito>) => mudar(itens.map((i, k) => (k === n ? { ...i, ...x } : i)));
  return <div className="grid gap-2">
    {itens.map((i, n) => <div key={n} className="flex gap-2">
      <input className="entrada flex-1" aria-label="Serviço" placeholder="Ex.: multifocal foto" value={i.descricao} onChange={(e) => p(n, { descricao: e.target.value })} />
      <input className="entrada w-28 shrink-0" aria-label="Valor em reais" inputMode="decimal" placeholder="R$" value={i.valor} onChange={(e) => p(n, { valor: e.target.value })} />
      {itens.length > 1 && <button type="button" aria-label="Tirar serviço" className="w-9 shrink-0 text-2xl text-alerta" onClick={() => mudar(itens.filter((_, k) => k !== n))}>×</button>}
    </div>)}
    <div className="flex items-center justify-between"><button type="button" className="elo" onClick={() => mudar([...itens, itemVazio()])}>Adicionar serviço</button>
      {itens.length > 1 && somaItens(itens) > 0 && <span>Soma {dinheiro(somaItens(itens))}</span>}</div>
  </div>;
}
