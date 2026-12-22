"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { dataCurta, dinheiro, hoje } from "@/lib/formato";
import { ETAPA, FLUXO, type Ordem, type Status } from "@/lib/tipos";

/* recado curto no rodape */
let mostrar: (t: string) => void = () => {};
export const recado = (t: string) => mostrar(t);
export const erroTexto = (e: unknown) => (e instanceof Error ? e.message : "Algo deu errado. Tente de novo.");
export function Recados() {
  const [t, setT] = useState("");
  useEffect(() => { mostrar = setT; }, []);
  useEffect(() => { if (t) { const x = setTimeout(() => setT(""), 5000); return () => clearTimeout(x); } }, [t]);
  return <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4">
    {t && <div className="rounded-full bg-tinta px-5 py-3 font-semibold text-white">{t}</div>}
  </div>;
}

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

export function CartaoOS({ o, semNome }: { o: Ordem; semNome?: boolean }) {
  return <Link href={`/os/${o.id}`} className={`folha flex gap-3 p-4 ${o.status === "cancelada" ? "opacity-60" : ""}`}>
    <Lente status={o.status} />
    <div className="min-w-0 flex-1">
      <div className="flex items-baseline justify-between gap-2">
        <strong className="truncate text-[18px]">{semNome ? `OS ${o.numero_os}` : o.cliente_nome}</strong>
        {!semNome && <span className="shrink-0 text-tinta-2 tabular-nums">{o.numero_os}</span>}
      </div>
      <span className="block truncate text-tinta-2">{o.resumo || "Nenhum serviço anotado"}</span>
      <div className="mt-1 flex flex-wrap justify-between gap-x-3">
        <span className={o.atrasada ? "font-semibold text-alerta" : ""}>{prazo(o)}</span>
        {quitada(o) ? <span className="font-semibold text-marca">Pago</span>
          : o.saldo_restante > 0 ? <strong>Falta {dinheiro(o.saldo_restante)}</strong>
          : o.status !== "cancelada" && <span className="text-tinta-2">Sem valor</span>}
      </div>
    </div>
  </Link>;
}
