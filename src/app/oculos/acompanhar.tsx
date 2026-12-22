"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { OculosEmObra } from "@/components/obra";
import { useDados } from "@/components/ui";
import { acompanhar, type Acompanhamento } from "@/lib/dados";

const TEXTO: Record<Acompanhamento, [string, string]> = {
  confeccionando: ["Confeccionando", "Seu óculos está sendo preparado. Esta página muda sozinha quando ele ficar pronto."],
  pronto: ["Pronto para retirada", "Já pode buscar seu óculos na ótica."],
  encerrado: ["Link encerrado", "Se você já retirou seu óculos, está tudo certo. Se não, fale com a ótica."],
};
const CADA = 30_000; // o visitante nao recebe o aviso ao vivo do banco: a tela pergunta de novo

const ouvir = (f: () => void) => { window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); };
const nunca = new Promise<Acompanhamento>(() => {});

/** O codigo vem depois do # e por isso nao fica nos registros do servidor. */
export function Acompanhar() {
  const codigo = useSyncExternalStore(ouvir, () => window.location.hash.slice(1), () => null);
  const { dados, erro, recarregar } = useDados(() => (codigo === null ? nunca : acompanhar(codigo)), codigo ?? "");
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") void recarregar(); }, CADA);
    return () => clearInterval(t);
  }, [recarregar]);

  // a barra do Safari acompanha a cor da tela
  useEffect(() => { document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dados === "pronto" ? "#d9f26b" : "#0b5f4d"); }, [dados]);
  const [parado, setParado] = useState(false);
  const desenho = <OculosEmObra key={dados ?? "espera"} estado={dados} className="w-full" />;

  return <main className="acompanha" data-s={dados ?? "espera"}>
    {dados === "confeccionando" // a volta nao tem fim: tocar no oculos para e continua
      ? <button className="w-full max-w-[460px] rounded-[18px] focus-visible:outline-white" data-parado={parado || undefined} aria-label={parado ? "Continuar a animação" : "Parar a animação"} onClick={() => setParado(!parado)}>{desenho}</button>
      : <div className="w-full max-w-[460px]">{desenho}</div>}
    <div role="status" className="min-h-40 w-full max-w-[460px]">
      {!dados && !erro && <p className="entra text-[19px] [animation-delay:.7s]">Buscando o andamento do seu óculos</p>}
      {dados && <div key={dados}>
        <h1 className="entra text-[clamp(34px,11.4vw,68px)] leading-none font-[780] tracking-[-.035em]">{TEXTO[dados][0]}</h1>
        <p className="entra mt-4 max-w-[30ch] text-[19px] leading-snug [animation-delay:60ms]">{TEXTO[dados][1]}</p>
      </div>}
      {erro && <p className={dados ? "mt-4 font-semibold" : "text-[19px] font-semibold"}>Não deu para atualizar agora. A página tenta de novo sozinha.</p>}
    </div>
  </main>;
}
