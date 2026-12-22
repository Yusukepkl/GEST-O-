'use client';

import { Campo, inputCls } from './ui';

export type ReceitaTexto = {
  data_receita: string; medico: string; observacoes: string;
  od_esf: string; od_cil: string; od_eixo: string; od_adicao: string; od_dnp: string; od_altura: string;
  oe_esf: string; oe_cil: string; oe_eixo: string; oe_adicao: string; oe_dnp: string; oe_altura: string;
  perto_od: string; perto_oe: string;
};

export const receitaVazia = (): ReceitaTexto => ({
  data_receita: '', medico: '', observacoes: '',
  od_esf: '', od_cil: '', od_eixo: '', od_adicao: '', od_dnp: '', od_altura: '',
  oe_esf: '', oe_cil: '', oe_eixo: '', oe_adicao: '', oe_dnp: '', oe_altura: '',
  perto_od: '', perto_oe: '',
});

const num = (t: string) => {
  const s = t.trim().toLowerCase();
  if (!s) return null;
  if (s.startsWith('pl')) return 0;
  const n = Number(s.replace(',', '.').replace('+', ''));
  return Number.isFinite(n) ? n : null;
};

/** Converte o formulário em registro. Devolve null se nada foi preenchido. */
export function receitaParaBanco(r: ReceitaTexto) {
  const preenchida = Object.entries(r).some(([, v]) => v.trim() !== '');
  if (!preenchida) return null;
  const eixo = (t: string) => {
    const n = parseInt(t.replace(/\D/g, ''), 10);
    return Number.isFinite(n) ? n : null;
  };
  return {
    data_receita: r.data_receita || null,
    medico: r.medico, observacoes: r.observacoes,
    od_esf: num(r.od_esf), od_cil: num(r.od_cil), od_eixo: eixo(r.od_eixo), od_adicao: num(r.od_adicao), od_dnp: num(r.od_dnp), od_altura: num(r.od_altura),
    oe_esf: num(r.oe_esf), oe_cil: num(r.oe_cil), oe_eixo: eixo(r.oe_eixo), oe_adicao: num(r.oe_adicao), oe_dnp: num(r.oe_dnp), oe_altura: num(r.oe_altura),
    perto_od: r.perto_od, perto_oe: r.perto_oe,
  };
}

export function validarReceita(r: ReceitaTexto): string | null {
  for (const olho of ['od', 'oe'] as const) {
    const e = r[`${olho}_eixo`].trim();
    if (e && (!/^\d{1,3}°?$/.test(e) || Number(e.replace('°', '')) > 180)) return `Eixo ${olho.toUpperCase()} vai de 0 a 180.`;
    for (const c of ['esf', 'cil', 'adicao'] as const) {
      const v = r[`${olho}_${c}`].trim();
      if (v && num(v) === null) return `Valor inválido em ${olho.toUpperCase()} ${c}: use algo como -1,25 ou +2,00.`;
    }
  }
  return null;
}

const CELULAS = [
  { k: 'esf', r: 'Esférico', ph: '-1,25' },
  { k: 'cil', r: 'Cilíndrico', ph: '-0,50' },
  { k: 'eixo', r: 'Eixo', ph: '90' },
  { k: 'adicao', r: 'Adição', ph: '+2,00' },
  { k: 'dnp', r: 'DNP', ph: '32' },
  { k: 'altura', r: 'Altura', ph: '18' },
] as const;

export function ReceitaForm({ valor, onChange }: { valor: ReceitaTexto; onChange: (r: ReceitaTexto) => void }) {
  const set = (k: keyof ReceitaTexto, v: string) => onChange({ ...valor, [k]: v });
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Data da receita"><input type="date" className={inputCls} value={valor.data_receita} onChange={(e) => set('data_receita', e.target.value)} /></Campo>
        <Campo rotulo="Médico / clínica"><input className={inputCls} value={valor.medico} onChange={(e) => set('medico', e.target.value)} /></Campo>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-sm">
          <thead>
            <tr className="text-left text-xs text-zinc-500">
              <th className="w-10 pb-1" />
              {CELULAS.map((c) => <th key={c.k} className="pb-1 font-medium">{c.r}</th>)}
            </tr>
          </thead>
          <tbody>
            {(['od', 'oe'] as const).map((olho) => (
              <tr key={olho}>
                <td className="pr-2 font-semibold">{olho.toUpperCase()}</td>
                {CELULAS.map((c) => {
                  const k = `${olho}_${c.k}` as keyof ReceitaTexto;
                  return (
                    <td key={c.k} className="p-0.5">
                      <input className="w-full rounded-lg border border-zinc-300 px-2 py-2 text-center text-base" inputMode="decimal" placeholder={c.ph} value={valor[k]} onChange={(e) => set(k, e.target.value)} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Perto OD (se vier separado)"><input className={inputCls} value={valor.perto_od} onChange={(e) => set('perto_od', e.target.value)} /></Campo>
        <Campo rotulo="Perto OE"><input className={inputCls} value={valor.perto_oe} onChange={(e) => set('perto_oe', e.target.value)} /></Campo>
      </div>
      <Campo rotulo="Observações da receita"><input className={inputCls} value={valor.observacoes} onChange={(e) => set('observacoes', e.target.value)} /></Campo>
    </div>
  );
}
