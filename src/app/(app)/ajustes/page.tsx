'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { supabaseNavegador } from '@/lib/supabase/client';
import { ok, useDados } from '@/lib/useDados';
import { erroAmigavel, hojeISO } from '@/lib/formato';
import type { MembroEquipe } from '@/lib/tipos';
import { Aviso, Botao, Carregando, Cartao, Titulo } from '@/components/ui';

export default function Ajustes() {
  const router = useRouter();
  const sb = supabaseNavegador();
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState('');
  const { dados, carregando, recarregar } = useDados(async () => {
    const { data: u } = await sb.auth.getUser();
    const equipe = ok(await sb.from('equipe').select('*').order('created_at')) as MembroEquipe[];
    const eu = equipe.find((m) => m.user_id === u.user?.id) ?? null;
    return { eu, equipe };
  });

  async function backup() {
    setErro(''); setMsg('');
    const { data, error } = await sb.rpc('exportar_backup');
    if (error) return setErro(erroAmigavel(error));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = `backup-otica-${hojeISO()}.json`;
    a.click();
    setMsg('Backup baixado. Guarde o arquivo em lugar seguro: ele tem os dados dos clientes.');
  }

  async function definir(m: MembroEquipe, papel: MembroEquipe['papel'], ativo: boolean) {
    setErro('');
    const { error } = await sb.rpc('definir_membro', { p_user_id: m.user_id, p_papel: papel, p_ativo: ativo });
    if (error) return setErro(erroAmigavel(error));
    recarregar();
  }

  async function sair() {
    await sb.auth.signOut();
    router.replace('/login');
    router.refresh();
  }

  if (carregando && !dados) return <Carregando />;
  const dono = dados?.eu?.papel === 'dono' && dados.eu.ativo;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Ajustes</h1>
      {msg && <Aviso tipo="ok">{msg}</Aviso>}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <Cartao>
        <Titulo>Minha conta</Titulo>
        <p className="text-sm">{dados?.eu?.email} · {dados?.eu?.papel === 'dono' ? 'Dono' : 'Atendente'}{dados?.eu && !dados.eu.ativo ? ' (aguardando liberação)' : ''}</p>
        <Botao className="mt-3" onClick={sair}>Sair</Botao>
      </Cartao>

      <Cartao>
        <Titulo>Backup</Titulo>
        <p className="mb-3 text-sm text-zinc-600">Baixa tudo (clientes, OS, itens, receitas, pagamentos, anexos e envios de WhatsApp) em um arquivo JSON. As fotos continuam no Storage.</p>
        <Botao tipo="primario" onClick={backup}>Baixar backup completo</Botao>
      </Cartao>

      {dono && (
        <Cartao>
          <Titulo>Equipe</Titulo>
          <p className="mb-3 text-sm text-zinc-600">Quem cria conta na tela de entrada aparece aqui e só consegue usar o sistema depois de liberado.</p>
          <ul className="divide-y divide-zinc-100">
            {dados!.equipe.map((m) => (
              <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span>{m.email}<span className="block text-xs text-zinc-500">{m.papel === 'dono' ? 'Dono' : 'Atendente'} · {m.ativo ? 'liberado' : 'bloqueado'}</span></span>
                {m.user_id !== dados!.eu?.user_id && (
                  <span className="flex gap-2">
                    <Botao onClick={() => definir(m, m.papel, !m.ativo)}>{m.ativo ? 'Bloquear' : 'Liberar'}</Botao>
                    <Botao onClick={() => definir(m, m.papel === 'dono' ? 'atendente' : 'dono', m.ativo)}>{m.papel === 'dono' ? 'Tornar atendente' : 'Tornar dono'}</Botao>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Cartao>
      )}
    </div>
  );
}
