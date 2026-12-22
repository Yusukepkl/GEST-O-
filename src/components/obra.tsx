import { ARO, LADOS } from "@/components/ui";
import type { Acompanhamento } from "@/lib/dados";

const PONTE = "M147 50Q160 38 173 50";
const lado = ([x, s]: readonly [number, number]) => `translate(${x} 66) scale(${s} 1)`;

/** O oculos sendo feito, em volta continua: o risco, a armacao, as lentes, as hastes, os parafusos e o brilho. Os tempos estao em globals.css. */
export function OculosEmObra({ estado, className }: { estado: Acompanhamento | null; className?: string }) {
  return <svg viewBox="0 -24 320 160" aria-hidden="true" data-s={estado ?? "espera"} className={`obra ${className ?? ""}`}>
    <defs>
      <linearGradient id="obra-lente" x1="0" y1="0" x2=".7" y2="1"><stop stopColor="#e6fbf3" /><stop offset="1" stopColor="#6fcdb1" /></linearGradient>
      <clipPath id="obra-aro"><path d={ARO} /></clipPath>
    </defs>
    <g className="risco" fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray="2.5 8" strokeLinecap="round">
      {LADOS.map((l) => <path key={l[0]} d={ARO} transform={lado(l)} />)}<path d={PONTE} />
    </g>
    <g className="peca">
      <g fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round"><path className="haste" d="M35 40 8 26" /><path className="haste direita" d="M285 40 312 26" /></g>
      {LADOS.map((l, i) => <g key={l[0]} className={`lente ${i ? "direita" : ""}`}><g transform={lado(l)}>
        <path d={ARO} fill="url(#obra-lente)" />
        <g clipPath="url(#obra-aro)"><g transform={`scale(${l[1]} 1)`}><path className="brilho" d="M-34 50 6-50H22L-18 50ZM-8 50 32-50H38L-2 50Z" fill="#fff" opacity=".75" /></g></g>
      </g></g>)}
      <g fill="none" stroke="currentColor" strokeWidth="10" strokeLinejoin="round" strokeLinecap="round">
        {LADOS.map((l) => <path key={l[0]} className="traco" pathLength={1} d={ARO} transform={lado(l)} />)}<path className="traco ponte" pathLength={1} d={PONTE} />
      </g>
      {[35, 285].map((x, i) => <g key={x} transform={`translate(${x + (i ? -1 : 1)} 41)`}><g className="parafuso">
        <circle r="5" className="cabeca-parafuso" /><path d="M-3 0H3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></g></g>)}
    </g>
    <g fill="none" strokeWidth="13" strokeLinecap="round">{LADOS.map((l) => <path key={l[0]} className="ponta" pathLength={1} d={ARO} transform={lado(l)} />)}</g>
  </svg>;
}
