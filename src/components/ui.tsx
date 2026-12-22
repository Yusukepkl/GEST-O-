"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { dataCurta, dinheiro, hoje } from "@/lib/formato";
import { ETAPA, FLUXO, type Ordem, type Status } from "@/lib/tipos";

/* recado curto no rodape, com desfazer quando a acao tem volta */
type Recado = { texto: string; desfazer?: () => void };
let mostrar: (r: Recado) => void = () => {};
export const recado = (texto: string, desfazer?: () => void) => mostrar({ texto, desfazer });
export const erroTexto = (e: unknown) => (e instanceof Error ? e.message : "Algo deu errado. Tente de novo.");
export function Recados() {
  const [r, setR] = useState<Recado | null>(null);
  useEffect(() => { mostrar = setR; }, []);
  useEffect(() => { if (r) { const x = setTimeout(() => setR(null), r.desfazer ? 7000 : 5000); return () => clearTimeout(x); } }, [r]);
  return <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+88px)] z-50 flex justify-center px-4 lg:bottom-8 lg:pl-52">
    {r && <div key={r.texto} className="entra pointer-events-auto flex min-h-13 items-center gap-1 rounded-2xl bg-tinta py-1 pr-2 pl-5 font-semibold text-white"><span className="pr-3">{r.texto}</span>
      {r.desfazer && <button className="min-h-11 px-3 font-bold text-[#d9f26b]" onClick={() => { const volta = r.desfazer!; setR(null); volta(); }}>Desfazer</button>}</div>}
  </div>;
}

/** Menos movimento para quem pediu isso no aparelho. */
export const semMovimento = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Valor que corre ate o novo total. */
export function Valor({ valor, className }: { valor: number; className?: string }) {
  const [visto, setVisto] = useState(valor);
  const ultimo = useRef(valor);
  useEffect(() => {
    const de = ultimo.current, inicio = performance.now();
    let quadro = 0;
    const passo = (t: number) => {
      const p = semMovimento() ? 1 : Math.min(1, (t - inicio) / 500);
      const v = p < 1 ? Math.round(de + (valor - de) * (1 - (1 - p) ** 3)) : valor;
      ultimo.current = v; setVisto(v);
      if (p < 1) quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [valor]);
  return <p className={className}><span aria-hidden="true">{dinheiro(visto)}</span><span className="sr-only">{dinheiro(valor)}</span></p>;
}

export const Seta = ({ className = "size-6" }: { className?: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}><path d="M5 12h13M12.5 6l6 6-6 6" /></svg>;

/** Carrega dados e recarrega quando a pessoa volta para o app. */
export function useDados<T>(buscar: () => Promise<T>, chave: string) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState("");
  const fn = useRef(buscar);
  useEffect(() => { fn.current = buscar; });
  const vez = useRef(0);
  const recarregar = useCallback(async () => {
    const minha = ++vez.current;
    try {
      const d = await fn.current();
      if (minha === vez.current) { setDados(d); setErro(""); }
    } catch (e) { if (minha === vez.current) setErro(erroTexto(e)); }
  }, []);
  useEffect(() => {
    void recarregar();
    const voltou = () => { if (document.visibilityState === "visible") void recarregar(); };
    document.addEventListener("visibilitychange", voltou);
    return () => document.removeEventListener("visibilitychange", voltou);
  }, [chave, recarregar]);
  return { dados, erro, recarregar };
}

/** Executa uma acao uma vez so, mostrando o erro se houver. */
export function useAcao() {
  const [ocupado, setOcupado] = useState(false);
  const trava = useRef(false);
  const fazer = async (acao: () => Promise<unknown>, pronto?: string): Promise<boolean> => {
    if (trava.current) return false;
    trava.current = true; setOcupado(true);
    try { await acao(); if (pronto) recado(pronto); return true; }
    catch (e) { recado(erroTexto(e)); return false; }
    finally { trava.current = false; setOcupado(false); }
  };
  return { ocupado, fazer };
}

export function Espera({ erro, tentar }: { erro?: string; tentar?: () => void }) {
  if (!erro) return <p className="py-10 text-center text-tinta-2">Carregando</p>;
  return <div className="folha my-4 text-center"><p>{erro}</p>{tentar && <button className="botao mt-3" onClick={tentar}>Tentar de novo</button>}</div>;
}

export function Campo({ rotulo, dica, children }: { rotulo: string; dica?: string; children: ReactNode }) {
  return <label className="campo"><span>{rotulo}</span>{children}{dica && <small className="mt-1 block text-[14px] text-tinta-2">{dica}</small>}</label>;
}
export function Texto({ valor, mudar, ...r }: { valor: string; mudar: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return <input className="entrada" value={valor} onChange={(e) => mudar(e.target.value)} {...r} />;
}

export function Janela({ titulo, fechar, children }: { titulo: string; fechar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return <dialog ref={ref} className="janela" onCancel={(e) => { e.preventDefault(); fechar(); }} aria-label={titulo}>
    <div className="mb-4 flex items-start justify-between gap-4"><h2 className="pt-2">{titulo}</h2>
      <button className="elo shrink-0" onClick={fechar}>Fechar</button></div>
    {children}
  </dialog>;
}

/** Lente que se completa conforme a OS avanca; o numero e a etapa, de 1 a 5. */
export function Lente({ status, tamanho = 44 }: { status: Status; tamanho?: number }) {
  const n = FLUXO.indexOf(status) + 1, volta = 2 * Math.PI * 18;
  return <svg width={tamanho} height={tamanho} viewBox="0 0 44 44" role="img" aria-label={n ? `${ETAPA[status]}, etapa ${n} de 5` : ETAPA[status]} className="shrink-0">
    <circle cx="22" cy="22" r="18" fill={n === 5 ? "var(--color-marca)" : "#fff"} stroke="var(--color-linha)" strokeWidth="5" />
    {n > 0 && <circle cx="22" cy="22" r="18" fill="none" stroke="var(--color-marca)" strokeWidth="5" strokeDasharray={`${(volta * n) / 5} ${volta}`} transform="rotate(-90 22 22)" />}
    {n === 5 ? <path d="m14 22.5 6 6 11-12" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      : <text x="22" y="27.5" textAnchor="middle" fontSize="16" fontWeight="700" fill="var(--color-tinta)">{n || "×"}</text>}
  </svg>;
}

export const quitada = (o: Ordem) => o.valor_total > 0 && o.saldo_restante === 0 && o.status !== "cancelada";
export function prazo(o: Ordem): string {
  if (o.status === "entregue") return `Entregue em ${dataCurta(o.entregue_em && hoje(new Date(o.entregue_em)))}`;
  if (o.status === "cancelada") return "Cancelada";
  if (!o.previsao_entrega) return "Sem previsão";
  if (o.atrasada) return `Atrasada desde ${dataCurta(o.previsao_entrega)}`;
  return o.previsao_entrega === hoje() ? "Entrega hoje" : `Entrega ${dataCurta(o.previsao_entrega)}`;
}

/** Cartao da OS. Com "avancar", ganha a seta que passa para a proxima etapa. */
export function CartaoOS({ o, semNome, avancar }: { o: Ordem; semNome?: boolean; avancar?: { nome: string; ocupado: boolean; fazer: () => void } }) {
  return <article data-os={o.id} className={`folha flex overflow-hidden p-0 ${o.status === "cancelada" ? "opacity-60" : ""}`}>
    <Link href={`/os/${o.id}`} className="min-w-0 flex-1 py-4 pr-3 pl-[17px]">
      <span className="flex items-baseline justify-between gap-2">
        <strong className="truncate text-[20px] leading-tight font-bold tracking-tight">{semNome ? `OS ${o.numero_os}` : o.cliente_nome}</strong>
        {!semNome && <span className="shrink-0 text-[15px] text-tinta-2 tabular-nums">{o.numero_os}</span>}
      </span>
      <span className="block truncate text-tinta-2">{o.resumo || "Nenhum serviço anotado"}</span>
      <span className="mt-2 flex flex-wrap gap-x-3.5 gap-y-0.5 text-[16px] font-semibold">
        <span className={o.atrasada ? "text-alerta" : ""}>{prazo(o)}</span>
        {quitada(o) ? <span className="text-marca">Pago</span> : o.saldo_restante > 0 ? <span>Falta {dinheiro(o.saldo_restante)}</span>
          : o.status !== "cancelada" && <span className="font-normal text-tinta-2">Sem valor</span>}
      </span>
    </Link>
    {avancar && <button className="grid w-15 shrink-0 place-items-center bg-claro text-marca active:brightness-95" disabled={avancar.ocupado} aria-label={`${avancar.nome}: ${o.cliente_nome}`} onClick={avancar.fazer}><Seta className="size-[26px]" /></button>}
  </article>;
}

const ARO = "M-54-26Q-54-42-36-42L36-42Q55-42 55-24Q55 12 40 29Q28 43 2 43Q-32 43-45 24Q-54 8-54-26Z";
const LADOS = [[92, 1], [228, -1]] as const;
/** Oculos que se montam quando a tela abre. */
export function Oculos({ className }: { className?: string }) {
  const [pronto, setPronto] = useState(false);
  useEffect(() => { const t = setTimeout(() => setPronto(true), 150); return () => clearTimeout(t); }, []);
  const aros = LADOS.map(([x, s]) => <g key={x} transform={`translate(${x} 66) scale(${s} 1)`}><path d={ARO} /></g>);
  return <svg viewBox="0 0 320 172" aria-hidden="true" data-pronto={pronto} className={`oculos ${className ?? ""}`}>
    <defs><linearGradient id="lente" x1="0" y1="0" x2=".7" y2="1"><stop stopColor="#bdf0dd" /><stop offset="1" stopColor="#4fb597" /></linearGradient><clipPath id="aro"><path d={ARO} /></clipPath></defs>
    <g className="hastes" fill="none" stroke="#f4fbf8" strokeWidth="9" strokeLinecap="round"><path d="M35 40 8 26M285 40 312 26" /></g>
    <g className="lentes">{LADOS.map(([x, s]) => <g key={x} transform={`translate(${x} 66) scale(${s} 1)`}><path d={ARO} fill="url(#lente)" /><g clipPath="url(#aro)"><path className="brilho" d="M-34 50 6-50H22L-18 50ZM-8 50 32-50H38L-2 50Z" fill="#fff" opacity=".55" /></g></g>)}</g>
    <g fill="none" stroke="#f4fbf8" strokeWidth="3" strokeDasharray="3 8" strokeLinecap="round">{aros}</g>
    <g className="cheio" fill="none" stroke="#f4fbf8" strokeWidth="10" strokeLinejoin="round">{aros}<path d="M147 50Q160 38 173 50" strokeLinecap="round" /></g>
  </svg>;
}
