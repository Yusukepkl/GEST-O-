'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { supabaseNavegador } from '@/lib/supabase/client';
import { ok, useDados } from '@/lib/useDados';
import { moeda, normalizarTelefone, telefone } from '@/lib/formato';
import type { ClienteResumo } from '@/lib/tipos';
import { Aviso, Carregando, inputCls, Vazio } from '@/components/ui';

export default function Clientes() {
  const [busca, setBusca] = useState('');
  const [soDevendo, setSoDevendo] = useState(false);
  const { dados, erro, carregando } = useDados(async () =>
    ok(await supabaseNavegador().from('clientes_resumo').select('*').order('nome').limit(5000)) as ClienteResumo[]);

  const lista = useMemo(() => {
    const b = busca.trim().toLowerCase();
    const dig = normalizarTelefone(b);
    return (dados ?? []).filter((c) =>
      (!soDevendo || Number(c.saldo_devedor) > 0) &&
      (!b || c.nome.toLowerCase().includes(b) || c.nome_contato.toLowerCase().includes(b) || (dig.length >= 4 && (c.telefone ?? '').includes(dig))));
  }, [dados, busca, soDevendo]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Clientes</h1>
        <span className="text-sm text-zinc-500">{dados?.length ?? 0} cadastros</span>
      </div>
      <input className={inputCls} placeholder="Buscar por nome ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} inputMode="search" />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={soDevendo} onChange={(e) => setSoDevendo(e.target.checked)} /> Só quem tem saldo em aberto</label>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {carregando && !dados ? <Carregando /> : lista.length ? (
        <div className="space-y-2">
          {lista.map((c) => (
            <Link key={c.id} href={`/clientes/${c.id}`} className="block rounded-2xl bg-white p-3 shadow-sm ring-1 ring-zinc-200 hover:ring-zinc-400">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate font-semibold">{c.nome}</span>
                <span className="shrink-0 text-xs text-zinc-500">{c.qtd_os} OS</span>
              </div>
              <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-zinc-600">
                {c.nome_contato && c.nome_contato !== c.nome && <span>“{c.nome_contato}”</span>}
                <span>{telefone(c.telefone) || 'sem telefone'}</span>
                {Number(c.saldo_devedor) > 0 && <span className="font-semibold text-amber-700">Deve {moeda(c.saldo_devedor)}</span>}
              </div>
              {c.ultimo_grau && <p className="mt-1 truncate font-mono text-xs text-zinc-700">{c.ultimo_grau}</p>}
            </Link>
          ))}
        </div>
      ) : <Vazio>Nenhum cliente encontrado.</Vazio>}
    </div>
  );
}
