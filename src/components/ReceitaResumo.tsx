'use client';

import { data, grau } from '@/lib/formato';
import type { Receita } from '@/lib/tipos';

export function ReceitaResumo({ r }: { r: Receita }) {
  const linha = (olho: 'od' | 'oe') => {
    const p = [grau(r[`${olho}_esf`]), grau(r[`${olho}_cil`]), r[`${olho}_eixo`] != null ? `${r[`${olho}_eixo`]}°` : '', r[`${olho}_adicao`] != null ? `Ad ${grau(r[`${olho}_adicao`])}` : '', r[`${olho}_dnp`] != null ? `DNP ${r[`${olho}_dnp`]}` : '', r[`${olho}_altura`] != null ? `Alt ${r[`${olho}_altura`]}` : ''].filter(Boolean);
    return p.join('  ');
  };
  return (
    <div className="mb-2 rounded-xl bg-zinc-50 p-3 text-sm">
      <div className="mb-1 text-xs text-zinc-500">{r.data_receita ? data(r.data_receita) : 'Sem data'}{r.medico ? ` · ${r.medico}` : ''}</div>
      <div className="font-mono"><b>OD</b> {linha('od') || '—'}</div>
      <div className="font-mono"><b>OE</b> {linha('oe') || '—'}</div>
      {(r.perto_od || r.perto_oe) && <div className="mt-1 text-xs">Perto: OD {r.perto_od || '—'} · OE {r.perto_oe || '—'}</div>}
      {r.observacoes && <div className="mt-1 text-xs text-zinc-600">{r.observacoes}</div>}
    </div>
  );
}

