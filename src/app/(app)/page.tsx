'use client';

import Link from 'next/link';
import { supabaseNavegador } from '@/lib/supabase/client';
import { ok, useDados } from '@/lib/useDados';
import { hojeISO, moeda, STATUS_COR, STATUS_ROTULO } from '@/lib/formato';
import type { OSResumo, StatusOS } from '@/lib/tipos';
import { Aviso, BotaoLink, Carregando, Cartao, Titulo } from '@/components/ui';
import { LinhaOS } from '@/components/ListaOS';

const ANDAMENTO: StatusOS[] = ['aguardando', 'laboratorio', 'montagem', 'pronto'];

export default function Inicio() {
  const { dados, erro, carregando } = useDados(async () => {
    const sb = supabaseNavegador();
    const abertas = ok(await sb.from('os_resumo').select('*').in('status', ANDAMENTO).order('numero_os', { ascending: false })) as OSResumo[];
    const inicioHoje = new Date(hojeISO() + 'T00:00:00').toISOString();
    const entreguesHoje = ok(await sb.from('os_resumo').select('id', { count: 'exact', head: false }).eq('status', 'entregue').gte('entregue_em', inicioHoje)) as { id: string }[];
    const recebidoHoje = ok(await sb.from('pagamentos').select('valor').gte('pago_em', inicioHoje)) as { valor: number }[];
    return { abertas, entreguesHoje: entreguesHoje.length, recebidoHoje: recebidoHoje.reduce((s, p) => s + Number(p.valor), 0) };
  });

  if (carregando && !dados) return <Carregando />;
  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!dados) return null;

  const porStatus = (s: StatusOS) => dados.abertas.filter((o) => o.status === s);
  const atrasadas = dados.abertas.filter((o) => o.atrasada);
  const aReceber = dados.abertas.reduce((s, o) => s + Number(o.saldo_restante), 0);
  const prontas = porStatus('pronto');

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <BotaoLink href="/os/nova" tipo="primario" className="h-14 text-base">＋ Nova OS</BotaoLink>
        <BotaoLink href="/os" className="h-14 text-base">Consultar</BotaoLink>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {ANDAMENTO.map((s) => (
          <Link key={s} href={`/os?status=${s}`} className={`rounded-2xl p-3 ring-1 ${STATUS_COR[s]}`}>
            <div className="text-3xl font-bold">{porStatus(s).length}</div>
            <div className="text-sm font-medium">{STATUS_ROTULO[s]}</div>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Link href="/os?filtro=atrasadas" className={`rounded-2xl p-3 ring-1 ${atrasadas.length ? 'bg-rose-600 text-white ring-rose-600' : 'bg-white ring-zinc-200'}`}>
          <div className="text-2xl font-bold">{atrasadas.length}</div>
          <div className="text-xs font-medium">Atrasadas</div>
        </Link>
        <Link href="/financeiro" className="rounded-2xl bg-white p-3 ring-1 ring-zinc-200">
          <div className="text-lg font-bold">{moeda(aReceber)}</div>
          <div className="text-xs text-zinc-600">A receber</div>
        </Link>
        <Link href="/financeiro" className="rounded-2xl bg-white p-3 ring-1 ring-zinc-200">
          <div className="text-lg font-bold">{moeda(dados.recebidoHoje)}</div>
          <div className="text-xs text-zinc-600">Recebido hoje · {dados.entreguesHoje} entregue(s)</div>
        </Link>
      </div>

      {atrasadas.length > 0 && (
        <Cartao>
          <Titulo>Atrasadas</Titulo>
          <div className="space-y-2">{atrasadas.map((o) => <LinhaOS key={o.id} os={o} />)}</div>
        </Cartao>
      )}

      <Cartao>
        <Titulo acao={<Link href="/os?status=pronto" className="text-sm text-zinc-600 underline">ver todas</Link>}>Prontas para retirar</Titulo>
        {prontas.length ? <div className="space-y-2">{prontas.slice(0, 8).map((o) => <LinhaOS key={o.id} os={o} />)}</div> : <p className="text-sm text-zinc-500">Nenhuma OS pronta agora.</p>}
      </Cartao>
    </div>
  );
}
