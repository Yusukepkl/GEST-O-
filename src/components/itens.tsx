"use client";
import { dinheiro, lerValor } from "@/lib/formato";
import type { Item, TipoItem } from "@/lib/tipos";

export interface ItemEscrito { tipo: TipoItem; descricao: string; valor: string }
export const itemVazio = (): ItemEscrito => ({ tipo: "lente", descricao: "", valor: "" });
export const lerItens = (l: ItemEscrito[]): Item[] =>
  l.filter((i) => i.descricao.trim()).map((i) => ({ ...i, valor: lerValor(i.valor) ?? 0 }));
export const somaItens = (l: ItemEscrito[]) => l.reduce((s, i) => s + (lerValor(i.valor) ?? 0), 0);

export function EditorItens({ itens, mudar }: { itens: ItemEscrito[]; mudar: (l: ItemEscrito[]) => void }) {
  const p = (n: number, x: Partial<ItemEscrito>) => mudar(itens.map((i, k) => (k === n ? { ...i, ...x } : i)));
  return <div className="grid gap-3">
    {itens.map((i, n) => <div key={n} className="grid grid-cols-[1fr_7rem] gap-2 border-b border-linha pb-3 sm:grid-cols-[9rem_1fr_7rem_auto]">
      <select className="entrada" aria-label="Tipo" value={i.tipo} onChange={(e) => p(n, { tipo: e.target.value as TipoItem })}>
        <option value="lente">Lente</option><option value="armacao">Armação</option><option value="servico">Conserto ou serviço</option><option value="outro">Outro</option></select>
      <input className="entrada order-first col-span-2 sm:order-none sm:col-span-1" aria-label="Descrição" placeholder="Ex.: multifocal foto" value={i.descricao} onChange={(e) => p(n, { descricao: e.target.value })} />
      <input className="entrada" aria-label="Valor em reais" inputMode="decimal" placeholder="R$ 0,00" value={i.valor} onChange={(e) => p(n, { valor: e.target.value })} />
      {itens.length > 1 && <button type="button" className="elo justify-self-start text-numero" onClick={() => mudar(itens.filter((_, k) => k !== n))}>Tirar</button>}
    </div>)}
    <div className="flex items-center justify-between"><button type="button" className="elo" onClick={() => mudar([...itens, itemVazio()])}>Adicionar item</button>
      {somaItens(itens) > 0 && <span>Soma {dinheiro(somaItens(itens))}</span>}</div>
  </div>;
}
