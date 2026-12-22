"use client";
import { useState } from "react";
import { data, grau, lerGrau, lerValor, resumoGrau } from "@/lib/formato";
import type { Grau } from "@/lib/tipos";
import { Campo, Texto } from "./ui";

export type GrauEscrito = Record<string, string>;
const COLUNAS = [["esf", "Esférico"], ["cil", "Cilíndrico"], ["eixo", "Eixo"], ["adicao", "Adição"]] as const;
const OLHOS = [["od", "OD", "Olho direito"], ["oe", "OE", "Olho esquerdo"]] as const;

/** Transforma o que foi digitado em numeros; erro em portugues quando algo nao faz sentido. */
export function lerFormGrau(f: GrauEscrito): Grau | null {
  if (!Object.values(f).some((v) => v.replace(/^[+-]$/, "").trim())) return null;
  const g: Record<string, string | number | null> = {};
  for (const [k, v] of Object.entries(f)) {
    const t = v.trim();
    if (!t || t === "+" || t === "-") { g[k] = null; continue; }
    if (/_(esf|cil|adicao)$/.test(k)) {
      const n = lerGrau(t);
      if (n === null) throw new Error(`Confira o grau "${t}". Use um número, como 1,25.`);
      g[k] = n;
    } else if (k.endsWith("_eixo")) {
      if (!/^\d{1,3}$/.test(t) || Number(t) > 180) throw new Error("O eixo vai de 0 a 180.");
      g[k] = Number(t);
    } else if (/_(dnp|altura)$/.test(k)) g[k] = lerValor(t);
    else g[k] = t;
  }
  return g as unknown as Grau;
}

/** O teclado numerico do iPhone nao tem sinal de menos: por isso o botao. */
function Dioptria({ valor, mudar, nome, padrao }: { valor: string; mudar: (v: string) => void; nome: string; padrao: "+" | "-" }) {
  const sinal = valor.startsWith("+") ? "+" : valor.startsWith("-") ? "-" : padrao;
  const resto = valor.replace(/^[+-]/, "");
  return <div className="flex">
    <button type="button" className="w-9 shrink-0 rounded-l-[10px] border border-r-0 border-[#a9b8b3] bg-claro text-xl font-bold"
      aria-label={`${nome}: sinal ${sinal === "-" ? "negativo" : "positivo"}, tocar para trocar`}
      onClick={() => mudar((sinal === "-" ? "+" : "-") + resto)}>{sinal === "-" ? "−" : "+"}</button>
    <input className="entrada rounded-l-none px-1 text-center" inputMode="decimal" aria-label={nome} value={resto} placeholder="0,00"
      onChange={(e) => {
        const t = e.target.value.trim();
        mudar(/^[+-]/.test(t) ? t : t ? sinal + t : "");
      }} />
  </div>;
}

export function FormGrau({ f, mudar }: { f: GrauEscrito; mudar: (f: GrauEscrito) => void }) {
  const [mais, setMais] = useState(false);
  const p = (k: string) => (v: string) => mudar({ ...f, [k]: v });
  return <div className="grid gap-4">
    <div className="grid grid-cols-2 gap-3">
      <Campo rotulo="Data da receita"><Texto type="date" valor={f.data_receita ?? ""} mudar={p("data_receita")} /></Campo>
      <Campo rotulo="Médico ou local"><Texto valor={f.medico ?? ""} mudar={p("medico")} /></Campo>
    </div>
    {OLHOS.map(([o, sigla, nome]) => <fieldset key={o}>
      <legend className="mb-1 font-bold">{nome} ({sigla})</legend>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
        {COLUNAS.map(([c, rotulo]) => <div key={c}><span className="text-[15px] text-tinta-2">{rotulo}</span>
          {c === "eixo"
            ? <input className="entrada text-center" inputMode="numeric" aria-label={`${sigla} eixo`} placeholder="0 a 180" value={f[`${o}_eixo`] ?? ""} onChange={(e) => p(`${o}_eixo`)(e.target.value)} />
            : <Dioptria nome={`${sigla} ${rotulo.toLowerCase()}`} padrao={c === "adicao" ? "+" : "-"} valor={f[`${o}_${c}`] ?? ""} mudar={p(`${o}_${c}`)} />}
        </div>)}
      </div>
    </fieldset>)}
    <button type="button" className="elo justify-self-start" aria-expanded={mais} onClick={() => setMais(!mais)}>{mais ? "Esconder medidas extras" : "Perto, DNP, altura e prisma"}</button>
    {mais && OLHOS.map(([o, sigla]) => <div key={o} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {([["perto", "Perto"], ["dnp", "DNP (mm)"], ["altura", "Altura (mm)"], ["prisma", "Prisma"]] as const).map(([c, r]) =>
        <Campo key={c} rotulo={`${r} ${sigla}`}><Texto valor={f[`${o}_${c}`] ?? ""} mudar={p(`${o}_${c}`)} /></Campo>)}
    </div>)}
    <Campo rotulo="Observações da receita"><Texto valor={f.observacoes ?? ""} mudar={p("observacoes")} /></Campo>
  </div>;
}

/** Grau em uma linha; se nao couber, quebra entre um olho e outro. */
export const LinhaGrau = ({ g }: { g: Grau }) => resumoGrau(g).split("  ").map((t) => <span key={t} className="mr-3 inline-block">{t}</span>);

/** Tabela da receita, na mesma disposicao do papel do medico. */
export function QuadroGrau({ g, origem }: { g: Grau; origem?: string }) {
  const extras = OLHOS.flatMap(([o, s]) => [
    g[`${o}_perto`] && `Perto ${s}: ${g[`${o}_perto`]}`, g[`${o}_dnp`] && `DNP ${s}: ${String(g[`${o}_dnp`]).replace(".", ",")} mm`,
    g[`${o}_altura`] && `Altura ${s}: ${String(g[`${o}_altura`]).replace(".", ",")} mm`, g[`${o}_prisma`] && `Prisma ${s}: ${g[`${o}_prisma`]}`,
  ]).filter(Boolean);
  const temGrau = OLHOS.some(([o]) => COLUNAS.some(([c]) => g[`${o}_${c}`] !== null && g[`${o}_${c}`] !== undefined));
  return <div className="border-t border-linha py-3 first:border-t-0 first:pt-0">
    <p className="mb-2"><strong>{data(g.data_receita) || "Sem data"}</strong>{g.medico && ` com ${g.medico}`}{origem && <span className="text-tinta-2"> ({origem})</span>}</p>
    {temGrau && <table className="w-full table-fixed text-center tabular-nums">
      <thead className="text-[14px] text-tinta-2"><tr><th className="w-10" aria-label="Olho" />{COLUNAS.map(([c, r]) => <th key={c} className="font-semibold">{r}</th>)}</tr></thead>
      <tbody>{OLHOS.map(([o, s]) => <tr key={o} className="border-t border-linha text-[18px]"><th className="py-1.5 text-left">{s}</th>
        <td>{grau(g[`${o}_esf`], true)}</td><td>{grau(g[`${o}_cil`])}</td>
        <td>{g[`${o}_eixo`] ?? ""}{g[`${o}_eixo`] !== null && g[`${o}_eixo`] !== undefined && "°"}</td><td>{grau(g[`${o}_adicao`])}</td></tr>)}</tbody>
    </table>}
    {extras.length > 0 && <p className="mt-2">{extras.join(". ")}</p>}
    {g.observacoes && <p className="mt-2 whitespace-pre-line text-tinta-2">{g.observacoes}</p>}
  </div>;
}
