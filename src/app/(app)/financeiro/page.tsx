'use client';

import Link from 'next/link';
import { useState } from 'react';
import { supabaseNavegador } from '@/lib/supabase/client';
import { ok, useDados } from '@/lib/useDados';
import { data, dataHora, FORMA_ROTULO, FORMAS, hojeISO, moeda, somarDias } from '@/lib/formato';
import type { OSResumo, Pagamento } from '@/lib/tipos';
import { Aviso, Botao, Carregando, Cartao, Titulo } from '@/components/ui';

const PERIODOS = [
  { id: 'hoje', rotulo: 'Hoje' },
  { id: '7d', rotulo: '7 dias' },
  { id: 'mes', rotulo: 'Este mês' },
  { id: 'mes_passado', rotulo: 'Mês passado' },
] as const;

function intervalo(p: string): [string, string] {
  const hoje = hojeISO();
  if (p === 'hoje') return [hoje, somarDias(hoje, 1)];
  if (p === '7d') return [somarDias(hoje, -6), somarDias(hoje, 1)];
  const [a, m] = hoje.split('-').map(Number);
  if (p === 'mes') return [`${a}-${String(m).padStart(2, '0')}-01`, somarDias(hoje, 1)];
  const ini = new Date(a, m - 2, 1);
  return [`${ini.getFullYear()}-${String(ini.getMonth() + 1).padStart(2, '0')}-01`, `${a}-${String(m).padStart(2, '0')}-01`];
}

type PagamentoComOS = Pagamento & { ordens_servico: { numero_os: number } | null; clientes: { nome: string } | null };

export default function Financeiro() {
  const [periodo, setPeriodo] = useState<string>('mes');
  const sb = supabaseNavegador();
  const { dados, erro, carregando } = useDados(async () => {
    const [de, ate] = intervalo(periodo);
    const pagamentos = ok(await sb.from('pagamentos').select('*, ordens_servico(numero_os), clientes(nome)')
      .gte('pago_em', new Date(de + 'T00:00:00').toISOString()).lt('pago_em', new Date(ate + 'T00:00:00').toISOString())
      .order('pago_em', { ascending: false })) as PagamentoComOS[];
    const aReceber = ok(await sb.from('os_resumo').select('*').gt('saldo_restante', 0).neq('status', 'cancelada').order('data_abertura')) as OSResumo[];
    return { pagamentos, aReceber, de, ate };
  }, [periodo]);

  function baixarCSV() {
    if (!dados) return;
    const linhas = [['data', 'os', 'cliente', 'valor', 'forma', 'parcelas', 'observacao']].concat(
      dados.pagamentos.map((p) => [dataHora(p.pago_em), String(p.ordens_servico?.numero_os ?? ''), p.clientes?.nome ?? '', String(p.valor).replace('.', ','), FORMA_ROTULO[p.forma_pagamento], String(p.parcelas ?? ''), p.observacoes]));
    const csv = linhas.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
    a.download = `recebimentos-${dados.de}.csv`;
    a.click();
  }

  const total = (dados?.pagamentos ?? []).reduce((s, p) => s + Number(p.valor), 0);
  const totalAReceber = (dados?.aReceber ?? []).reduce((s, o) => s + Number(o.saldo_restante), 0);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Financeiro</h1>
      <div className="flex gap-1 overflow-x-auto rounded-xl bg-zinc-200/70 p-1">
        {PERIODOS.map((p) => (
          <button key={p.id} onClick={() => setPeriodo(p.id)} className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${periodo === p.id ? 'bg-white shadow-sm' : 'text-zinc-600'}`}>{p.rotulo}</button>
        ))}
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {carregando && !dados ? <Carregando /> : dados && (
        <>
          <Cartao>
            <Titulo acao={<Botao onClick={baixarCSV}>Baixar CSV</Botao>}>Recebido: {moeda(total)}</Titulo>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {FORMAS.map((f) => {
                const v = dados.pagamentos.filter((p) => p.forma_pagamento === f.valor).reduce((s, p) => s + Number(p.valor), 0);
                return <div key={f.valor} className="rounded-xl bg-zinc-50 p-2 text-center"><div className="text-xs text-zinc-500">{f.rotulo}</div><div className="font-semibold">{moeda(v)}</div></div>;
              })}
            </div>
            <ul className="mt-3 divide-y divide-zinc-100 text-sm">
              {dados.pagamentos.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                  <Link href={`/os/${p.os_id}`} className="min-w-0">
                    <span className="font-semibold">{moeda(p.valor)}</span> · {FORMA_ROTULO[p.forma_pagamento]}{p.parcelas ? ` ${p.parcelas}x` : ''}
                    <span className="block truncate text-xs text-zinc-500">OS {p.ordens_servico?.numero_os} · {p.clientes?.nome}{p.automatico ? ' · quitado na entrega' : ''}</span>
                  </Link>
                  <span className="shrink-0 text-xs text-zinc-500">{dataHora(p.pago_em)}</span>
                </li>
              ))}
              {!dados.pagamentos.length && <li className="py-4 text-center text-zinc-500">Nada recebido no período.</li>}
            </ul>
          </Cartao>

          <Cartao>
            <Titulo>A receber: {moeda(totalAReceber)}</Titulo>
            <ul className="divide-y divide-zinc-100 text-sm">
              {dados.aReceber.map((o) => (
                <li key={o.id}>
                  <Link href={`/os/${o.id}`} className="flex items-center justify-between gap-2 py-2">
                    <span className="min-w-0 truncate">OS {o.numero_os} · {o.cliente_nome}<span className="block text-xs text-zinc-500">Aberta {data(o.data_abertura)} · total {moeda(o.valor_total)}</span></span>
                    <span className="shrink-0 font-semibold text-amber-700">{moeda(o.saldo_restante)}</span>
                  </Link>
                </li>
              ))}
              {!dados.aReceber.length && <li className="py-4 text-center text-zinc-500">Nenhum saldo em aberto.</li>}
            </ul>
          </Cartao>
        </>
      )}
    </div>
  );
}
