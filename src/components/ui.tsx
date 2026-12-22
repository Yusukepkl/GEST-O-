'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { STATUS_COR, STATUS_ROTULO } from '@/lib/formato';
import type { StatusOS } from '@/lib/tipos';

export function StatusBadge({ status, atrasada }: { status: StatusOS; atrasada?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${STATUS_COR[status]}`}>{STATUS_ROTULO[status]}</span>
      {atrasada && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-semibold text-white">Atrasada</span>}
    </span>
  );
}

export function Cartao({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl bg-white p-4 shadow-sm ring-1 ring-zinc-200 ${className}`}>{children}</section>;
}

export function Titulo({ children, acao }: { children: ReactNode; acao?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="text-base font-semibold text-zinc-900">{children}</h2>
      {acao}
    </div>
  );
}

export function Campo({ rotulo, children, dica }: { rotulo: string; children: ReactNode; dica?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-zinc-700">{rotulo}</span>
      {children}
      {dica && <span className="mt-1 block text-xs text-zinc-500">{dica}</span>}
    </label>
  );
}

export const inputCls =
  'w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-base text-zinc-900 outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 disabled:bg-zinc-100';

export function Botao({
  children, onClick, tipo = 'secundario', type = 'button', disabled, className = '',
}: {
  children: ReactNode; onClick?: () => void; tipo?: 'primario' | 'secundario' | 'perigo' | 'whats';
  type?: 'button' | 'submit'; disabled?: boolean; className?: string;
}) {
  const cores = {
    primario: 'bg-zinc-900 text-white hover:bg-zinc-800',
    secundario: 'bg-white text-zinc-900 ring-1 ring-zinc-300 hover:bg-zinc-50',
    perigo: 'bg-rose-600 text-white hover:bg-rose-700',
    whats: 'bg-emerald-600 text-white hover:bg-emerald-700',
  }[tipo];
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-50 ${cores} ${className}`}>
      {children}
    </button>
  );
}

export function BotaoLink({ href, children, tipo = 'secundario', className = '' }: { href: string; children: ReactNode; tipo?: 'primario' | 'secundario'; className?: string }) {
  const cores = tipo === 'primario' ? 'bg-zinc-900 text-white hover:bg-zinc-800' : 'bg-white text-zinc-900 ring-1 ring-zinc-300 hover:bg-zinc-50';
  return (
    <Link href={href} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold ${cores} ${className}`}>
      {children}
    </Link>
  );
}

export function Aviso({ children, tipo = 'info' }: { children: ReactNode; tipo?: 'info' | 'erro' | 'ok' | 'alerta' }) {
  const cores = {
    info: 'bg-sky-50 text-sky-900 ring-sky-200',
    erro: 'bg-rose-50 text-rose-900 ring-rose-200',
    ok: 'bg-emerald-50 text-emerald-900 ring-emerald-200',
    alerta: 'bg-amber-50 text-amber-900 ring-amber-200',
  }[tipo];
  return <div className={`rounded-xl px-3 py-2 text-sm ring-1 ${cores}`}>{children}</div>;
}

export function Carregando() {
  return <p className="py-10 text-center text-sm text-zinc-500">Carregando…</p>;
}

export function Vazio({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm text-zinc-500">{children}</p>;
}

/** Diálogo próprio (confirm() não funciona bem em app instalado no iPhone). */
export function Dialogo({ aberto, titulo, children, onFechar }: { aberto: boolean; titulo: string; children: ReactNode; onFechar: () => void }) {
  if (!aberto) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onFechar}>
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">{titulo}</h3>
          <button onClick={onFechar} className="rounded-full p-2 text-zinc-500 hover:bg-zinc-100" aria-label="Fechar">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
