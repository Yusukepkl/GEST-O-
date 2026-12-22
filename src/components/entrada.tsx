"use client";
import { useId, useState, type ReactNode } from "react";
import { Oculos, Texto } from "./ui";

export const FOLHA = "porta-folha grid w-full gap-4";

/** Moldura das telas de fora: a marca no verde e, no celular, a folha presa embaixo, perto do polegar. */
export function Porta({ children }: { children: ReactNode }) {
  return <main className="porta">
    <div className="grid justify-items-center gap-1 px-4 py-10">
      <Oculos className="w-52" />
      <h1 translate="no" className="marca-nome">Gestão<b>PKT</b></h1>
    </div>
    {children}
  </main>;
}

export function Senha({ rotulo = "Senha", nova, valor, mudar }: { rotulo?: string; nova?: boolean; valor: string; mudar: (v: string) => void }) {
  const id = useId();
  const [visivel, setVisivel] = useState(false);
  return <div className="campo">
    <label htmlFor={id} className="mb-[5px] block text-[15px] font-semibold">{rotulo}</label>
    <div className="relative">
      <Texto id={id} name="senha" type={visivel ? "text" : "password"} autoComplete={nova ? "new-password" : "current-password"} autoCapitalize="none" autoCorrect="off" spellCheck={false}
        enterKeyHint="go" required aria-describedby={nova ? `${id}-dica` : undefined} valor={valor} mudar={mudar} style={{ paddingRight: 92 }} />
      <button type="button" className="elo absolute inset-y-0 right-0 px-4" aria-label={visivel ? "Ocultar senha" : "Mostrar senha"} onClick={() => setVisivel(!visivel)}>{visivel ? "Ocultar" : "Mostrar"}</button>
    </div>
    {nova && <small id={`${id}-dica`} className="mt-1 block text-[14px] text-tinta-2">Pelo menos 8 caracteres.</small>}
  </div>;
}

export const Aviso = ({ texto, bom }: { texto: string; bom?: boolean }) =>
  <p role={bom ? "status" : "alert"} className={`font-semibold empty:hidden ${bom ? "" : "text-alerta"}`}>{texto}</p>;
