'use client';

import Link from 'next/link';
import { data, moeda } from '@/lib/formato';
import type { OSResumo } from '@/lib/tipos';
import { StatusBadge } from './ui';

export function LinhaOS({ os }: { os: OSResumo }) {
  return (
    <Link href={`/os/${os.id}`}
      className={`block rounded-2xl bg-white p-3 shadow-sm ring-1 transition hover:ring-zinc-400 ${os.atrasada ? 'ring-rose-300' : 'ring-zinc-200'}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-bold text-zinc-500">OS {os.numero_os}</span>
            <span className="truncate font-semibold">{os.cliente_nome}</span>
          </div>
          {os.itens_resumo && <p className="truncate text-sm text-zinc-600">{os.itens_resumo}</p>}
        </div>
        <StatusBadge status={os.status} atrasada={os.atrasada} />
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500">
        <span>Aberta {data(os.data_abertura)}</span>
        {os.previsao_entrega && os.status !== 'entregue' && <span className={os.atrasada ? 'font-semibold text-rose-700' : ''}>Previsão {data(os.previsao_entrega)}</span>}
        {os.entregue_em && <span>Entregue {data(os.entregue_em)}</span>}
        {Number(os.valor_total) > 0 ? <span>Total {moeda(os.valor_total)}</span> : <span>Total não anotado</span>}
        {Number(os.saldo_restante) > 0 && <span className="font-semibold text-amber-700">Falta {moeda(os.saldo_restante)}</span>}
      </div>
    </Link>
  );
}
