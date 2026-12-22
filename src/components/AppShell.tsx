'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { supabaseNavegador } from '@/lib/supabase/client';
import type { MembroEquipe } from '@/lib/tipos';

const NAV = [
  { href: '/', rotulo: 'Início', icone: '⌂' },
  { href: '/os', rotulo: 'OS', icone: '☰' },
  { href: '/os/nova', rotulo: 'Nova OS', icone: '＋' },
  { href: '/clientes', rotulo: 'Clientes', icone: '☺' },
  { href: '/financeiro', rotulo: 'Financeiro', icone: '$' },
];

function useAtivo() {
  const caminho = usePathname();
  return (href: string) => (href === '/' ? caminho === '/' : caminho === href || (href !== '/os' && caminho.startsWith(href + '/')) || (href === '/os' && caminho.startsWith('/os') && caminho !== '/os/nova'));
}

function NavTopo() {
  const ativo = useAtivo();
  return (
    <nav className="mt-2 hidden gap-1 sm:flex">
      {NAV.map((n) => (
        <Link key={n.href} href={n.href} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${ativo(n.href) ? 'bg-zinc-900 text-white' : 'text-zinc-700 hover:bg-zinc-100'}`}>{n.rotulo}</Link>
      ))}
    </nav>
  );
}

function NavBaixo() {
  const ativo = useAtivo();
  return (
    <div className="mx-auto grid max-w-3xl grid-cols-5">
      {NAV.map((n) => (
        <Link key={n.href} href={n.href} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${ativo(n.href) ? 'text-zinc-900' : 'text-zinc-500'}`}>
          <span className={`flex h-7 w-7 items-center justify-center rounded-full text-base ${n.href === '/os/nova' ? 'bg-zinc-900 text-white' : ''}`}>{n.icone}</span>
          {n.rotulo}
        </Link>
      ))}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [membro, setMembro] = useState<MembroEquipe | null | undefined>(undefined);

  useEffect(() => {
    const sb = supabaseNavegador();
    sb.auth.getUser().then(async ({ data }) => {
      if (!data.user) return setMembro(null);
      const { data: m } = await sb.from('equipe').select('*').eq('user_id', data.user.id).maybeSingle();
      setMembro((m as MembroEquipe) ?? null);
    });
  }, []);

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col">
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/90 px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur">
        <div className="flex items-center justify-between">
          <Link href="/" className="text-lg font-bold">{process.env.NEXT_PUBLIC_NOME_LOJA || 'Ótica'}</Link>
          <Link href="/ajustes" className="rounded-full px-3 py-1.5 text-sm text-zinc-600 ring-1 ring-zinc-200">Ajustes</Link>
        </div>
        <Suspense fallback={null}><NavTopo /></Suspense>
      </header>

      {membro && !membro.ativo && (
        <div className="mx-4 mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          Sua conta ({membro.email}) foi criada, mas ainda não foi liberada. Peça ao dono da loja para liberar em Ajustes.
        </div>
      )}

      <main className="flex-1 px-4 pb-28 pt-4 sm:pb-10"><Suspense fallback={<p className="py-10 text-center text-sm text-zinc-500">Carregando…</p>}>{children}</Suspense></main>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden">
        <Suspense fallback={null}><NavBaixo /></Suspense>
      </nav>
    </div>
  );
}
