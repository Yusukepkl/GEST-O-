'use client';

import { Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabaseNavegador } from '@/lib/supabase/client';
import { ok, useDados } from '@/lib/useDados';
import { normalizarTelefone, STATUS_ROTULO } from '@/lib/formato';
import type { OSResumo, StatusOS } from '@/lib/tipos';
import { Aviso, Carregando, inputCls, Vazio } from '@/components/ui';
import { LinhaOS } from '@/components/ListaOS';

const ABAS = [
  { id: 'andamento', rotulo: 'Em andamento' },
  { id: 'pronto', rotulo: 'Prontas' },
  { id: 'entregue', rotulo: 'Entregues' },
  { id: 'todas', rotulo: 'Todas' },
] as const;
const ETAPAS_ANDAMENTO: StatusOS[] = ['aguardando', 'laboratorio', 'montagem'];

function Consulta() {
  const params = useSearchParams();
  const router = useRouter();
  const statusParam = params.get('status') as StatusOS | null;
  const atrasadas = params.get('filtro') === 'atrasadas';
  const [aba, setAba] = useState<string>(statusParam === 'pronto' ? 'pronto' : statusParam === 'entregue' ? 'entregue' : statusParam ? 'andamento' : 'andamento');
  const [etapa, setEtapa] = useState<StatusOS | null>(statusParam && ETAPAS_ANDAMENTO.includes(statusParam) ? statusParam : null);
  const [busca, setBusca] = useState('');

  const { dados, erro, carregando } = useDados(async () => {
    const sb = supabaseNavegador();
    return ok(await sb.from('os_resumo').select('*').order('numero_os', { ascending: false }).limit(2000)) as OSResumo[];
  });

  const lista = useMemo(() => {
    let l = dados ?? [];
    if (atrasadas) l = l.filter((o) => o.atrasada);
    else if (aba === 'andamento') l = l.filter((o) => ETAPAS_ANDAMENTO.includes(o.status) && (!etapa || o.status === etapa));
    else if (aba === 'pronto') l = l.filter((o) => o.status === 'pronto');
    else if (aba === 'entregue') l = l.filter((o) => o.status === 'entregue');
    const b = busca.trim().toLowerCase();
    if (b) {
      const dig = normalizarTelefone(b);
      l = (dados ?? []).filter((o) =>
        String(o.numero_os) === b ||
        o.cliente_nome.toLowerCase().includes(b) ||
        o.nome_na_os.toLowerCase().includes(b) ||
        o.itens_resumo.toLowerCase().includes(b) ||
        (dig.length >= 4 && (o.cliente_telefone ?? '').includes(dig)));
    }
    return l;
  }, [dados, aba, etapa, busca, atrasadas]);

  return (
    <div className="space-y-3">
      <input className={inputCls} placeholder="Buscar por nº da OS, nome ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} inputMode="search" />
      {atrasadas ? (
        <div className="flex items-center justify-between rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-900 ring-1 ring-rose-200">
          Mostrando só as atrasadas
          <button className="underline" onClick={() => router.replace('/os')}>ver todas</button>
        </div>
      ) : !busca && (
        <>
          <div className="flex gap-1 overflow-x-auto rounded-xl bg-zinc-200/70 p-1">
            {ABAS.map((a) => (
              <button key={a.id} onClick={() => { setAba(a.id); setEtapa(null); }}
                className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${aba === a.id ? 'bg-white shadow-sm' : 'text-zinc-600'}`}>{a.rotulo}</button>
            ))}
          </div>
          {aba === 'andamento' && (
            <div className="flex flex-wrap gap-2">
              {ETAPAS_ANDAMENTO.map((s) => {
                const n = (dados ?? []).filter((o) => o.status === s).length;
                return (
                  <button key={s} onClick={() => setEtapa(etapa === s ? null : s)}
                    className={`rounded-full px-3 py-1.5 text-sm ring-1 ${etapa === s ? 'bg-zinc-900 text-white ring-zinc-900' : 'bg-white ring-zinc-300'}`}>
                    {STATUS_ROTULO[s]} · {n}
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {carregando && !dados ? <Carregando /> : lista.length ? (
        <div className="space-y-2">{lista.map((o) => <LinhaOS key={o.id} os={o} />)}</div>
      ) : <Vazio>Nenhuma OS aqui.</Vazio>}
    </div>
  );
}

export default function Pagina() {
  return <Suspense fallback={<Carregando />}><Consulta /></Suspense>;
}
