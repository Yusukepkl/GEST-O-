'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { supabaseNavegador } from '@/lib/supabase/client';
import { ok, useDados } from '@/lib/useDados';
import { LOJA } from '@/lib/whatsapp';
import { data, dataHora, erroAmigavel, FORMA_ROTULO, moeda, normalizarTelefone, telefone } from '@/lib/formato';
import type { ClienteResumo, OSResumo, Pagamento, Receita } from '@/lib/tipos';
import { Aviso, Botao, BotaoLink, Campo, Carregando, Cartao, Dialogo, inputCls, Titulo } from '@/components/ui';
import { LinhaOS } from '@/components/ListaOS';
import { ReceitaResumo } from '@/components/ReceitaResumo';
import { ReceitaForm, receitaParaBanco, receitaVazia, validarReceita } from '@/components/ReceitaForm';
import { WhatsDialogo } from '@/components/WhatsDialogo';

export default function FichaCliente() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const sb = supabaseNavegador();
  const [dlg, setDlg] = useState<'' | 'editar' | 'receita' | 'mesclar' | 'whats' | 'arquivar'>('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const { dados, carregando, erro: erroCarga, recarregar } = useDados(async () => {
    const c = ok(await sb.from('clientes_resumo').select('*').eq('id', id).maybeSingle()) as ClienteResumo | null;
    if (!c) {
      const { data: arq } = await sb.from('clientes').select('mesclado_em_id').eq('id', id).maybeSingle();
      if (arq?.mesclado_em_id) router.replace(`/clientes/${arq.mesclado_em_id}`);
      throw new Error('Cadastro não encontrado (pode ter sido arquivado).');
    }
    const [ordens, receitas, pagamentos] = await Promise.all([
      sb.from('os_resumo').select('*').eq('cliente_id', id).order('numero_os', { ascending: false }).then(ok) as Promise<OSResumo[]>,
      sb.from('receitas_graus').select('*').eq('cliente_id', id).order('data_receita', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).then(ok) as Promise<Receita[]>,
      sb.from('pagamentos').select('*').eq('cliente_id', id).order('pago_em', { ascending: false }).then(ok) as Promise<Pagamento[]>,
    ]);
    return { c, ordens, receitas, pagamentos };
  }, [id]);

  async function executar(fn: () => PromiseLike<{ error: unknown }>, depois?: () => void) {
    setErro(''); setOcupado(true);
    const r = await fn();
    setOcupado(false);
    if (r.error) return setErro(erroAmigavel(r.error));
    setDlg('');
    if (depois) depois(); else recarregar();
  }

  if (carregando && !dados) return <Carregando />;
  if (erroCarga) return <Aviso tipo="erro">{erroCarga}</Aviso>;
  if (!dados) return null;
  const { c, ordens, receitas, pagamentos } = dados;
  const saldo = Number(c.saldo_devedor);
  const comSaldo = ordens.filter((o) => Number(o.saldo_restante) > 0 && o.status !== 'cancelada');

  return (
    <div className="space-y-4">
      <Cartao>
        <h1 className="text-xl font-bold">{c.nome}</h1>
        {c.nome_contato && c.nome_contato !== c.nome && <p className="text-sm text-zinc-500">Chamado de “{c.nome_contato}”</p>}
        <p className="text-sm text-zinc-700">{telefone(c.telefone) || 'sem telefone'}</p>
        {(c.endereco || c.bairro || c.cidade) && <p className="text-sm text-zinc-600">{[c.endereco, c.bairro, c.cidade].filter(Boolean).join(' · ')}</p>}

        <div className="mt-3 rounded-xl bg-zinc-900 p-3 text-white">
          <div className="text-xs text-zinc-300">Último grau {c.ultimo_grau_data ? `(${data(c.ultimo_grau_data)})` : ''}</div>
          <div className="font-mono text-sm">{c.ultimo_grau || 'Nenhuma receita registrada'}</div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-zinc-50 p-2"><div className="text-xs text-zinc-500">Total gasto</div><div className="font-bold">{moeda(c.total_gasto)}</div></div>
          <div className={`rounded-xl p-2 ${saldo > 0 ? 'bg-amber-50' : 'bg-zinc-50'}`}><div className="text-xs text-zinc-500">Saldo em aberto</div><div className="font-bold">{moeda(saldo)}</div></div>
          <div className="rounded-xl bg-zinc-50 p-2"><div className="text-xs text-zinc-500">OS</div><div className="font-bold">{c.qtd_os}</div></div>
        </div>
        {c.observacoes && <p className="mt-3 whitespace-pre-wrap text-sm text-zinc-600">{c.observacoes}</p>}

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <BotaoLink href={`/os/nova?cliente=${c.id}`} tipo="primario">Nova OS</BotaoLink>
          <Botao tipo="whats" onClick={() => setDlg('whats')}>WhatsApp</Botao>
          <Botao onClick={() => setDlg('receita')}>Nova receita</Botao>
          <Botao onClick={() => setDlg('editar')}>Editar dados</Botao>
          <Botao onClick={() => setDlg('mesclar')}>Mesclar duplicado</Botao>
          <Botao onClick={() => setDlg('arquivar')}>Arquivar</Botao>
        </div>
      </Cartao>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <Cartao>
        <Titulo>Ordens de serviço</Titulo>
        {ordens.length ? <div className="space-y-2">{ordens.map((o) => <LinhaOS key={o.id} os={o} />)}</div> : <p className="text-sm text-zinc-500">Nenhuma OS.</p>}
      </Cartao>

      <Cartao>
        <Titulo>Histórico de receitas</Titulo>
        {receitas.length ? receitas.map((r) => <ReceitaResumo key={r.id} r={r} />) : <p className="text-sm text-zinc-500">Nenhuma receita.</p>}
      </Cartao>

      <Cartao>
        <Titulo>Pagamentos</Titulo>
        {pagamentos.length ? (
          <ul className="divide-y divide-zinc-100 text-sm">
            {pagamentos.map((p) => {
              const os = ordens.find((o) => o.id === p.os_id);
              return (
                <li key={p.id} className="flex justify-between py-2">
                  <span>{moeda(p.valor)} · {FORMA_ROTULO[p.forma_pagamento]}{p.parcelas ? ` ${p.parcelas}x` : ''}</span>
                  <span className="text-xs text-zinc-500">{dataHora(p.pago_em)}{os ? ` · OS ${os.numero_os}` : ''}</span>
                </li>
              );
            })}
          </ul>
        ) : <p className="text-sm text-zinc-500">Nenhum pagamento.</p>}
      </Cartao>

      <DialogoEditarCliente aberto={dlg === 'editar'} c={c} ocupado={ocupado} onFechar={() => setDlg('')}
        onSalvar={(campos) => executar(() => sb.from('clientes').update(campos).eq('id', c.id))} />

      <DialogoNovaReceita aberto={dlg === 'receita'} ocupado={ocupado} onFechar={() => setDlg('')}
        onSalvar={(r) => executar(() => sb.from('receitas_graus').insert({ ...r, cliente_id: c.id }))} />

      <DialogoMesclar aberto={dlg === 'mesclar'} c={c} ocupado={ocupado} onFechar={() => setDlg('')}
        onMesclar={(origem, destino) => executar(() => sb.rpc('mesclar_clientes', { p_origem: origem, p_destino: destino }), () => router.replace(`/clientes/${destino}`))} />

      <Dialogo aberto={dlg === 'arquivar'} titulo="Arquivar cadastro?" onFechar={() => setDlg('')}>
        <p className="mb-4 text-sm text-zinc-600">{ordens.length ? 'Este cliente tem OS registradas. Se for um cadastro repetido, use “Mesclar duplicado” para não perder o histórico.' : 'O cadastro sai das listas, mas não é apagado.'}</p>
        <Botao tipo="perigo" className="w-full" disabled={ocupado || ordens.length > 0} onClick={() => executar(() => sb.from('clientes').update({ deleted_at: new Date().toISOString() }).eq('id', c.id), () => router.replace('/clientes'))}>Arquivar</Botao>
      </Dialogo>

      {dlg === 'whats' && (comSaldo.length ? (
        <WhatsDialogo aberto onFechar={() => setDlg('')} evento="cobranca" tel={c.telefone} clienteId={c.id} osId={comSaldo[0].id} titulo="Lembrete de saldo"
          textoInicial={`Olá, ${c.nome.split(' ')[0]}! Tudo bem? Aqui é da ${LOJA}.\nPassando para lembrar do saldo de ${moeda(saldo)} (${comSaldo.map((o) => `OS ${o.numero_os}`).join(', ')}).\nSe já acertou, pode desconsiderar. Obrigado!`} />
      ) : (
        <WhatsDialogo aberto onFechar={() => setDlg('')} evento="outro" tel={c.telefone} clienteId={c.id} titulo="Mensagem" textoInicial={`Olá, ${c.nome.split(' ')[0]}! Aqui é da ${LOJA}.`} />
      ))}
    </div>
  );
}

function DialogoEditarCliente({ aberto, c, ocupado, onFechar, onSalvar }: { aberto: boolean; c: ClienteResumo; ocupado: boolean; onFechar: () => void; onSalvar: (x: Record<string, unknown>) => void }) {
  const [f, setF] = useState({ nome_receita: c.nome_receita, nome_contato: c.nome_contato, telefone: telefone(c.telefone), endereco: c.endereco, bairro: c.bairro, cidade: c.cidade, observacoes: c.observacoes });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const tel = normalizarTelefone(f.telefone);
  return (
    <Dialogo aberto={aberto} titulo="Editar cliente" onFechar={onFechar}>
      <div className="space-y-3">
        <Campo rotulo="Nome da receita (principal)"><input className={inputCls} value={f.nome_receita} onChange={set('nome_receita')} /></Campo>
        <Campo rotulo="Nome de contato"><input className={inputCls} value={f.nome_contato} onChange={set('nome_contato')} /></Campo>
        <Campo rotulo="Telefone"><input className={inputCls} inputMode="tel" value={f.telefone} onChange={set('telefone')} /></Campo>
        <Campo rotulo="Endereço"><input className={inputCls} value={f.endereco} onChange={set('endereco')} /></Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Bairro"><input className={inputCls} value={f.bairro} onChange={set('bairro')} /></Campo>
          <Campo rotulo="Cidade"><input className={inputCls} value={f.cidade} onChange={set('cidade')} /></Campo>
        </div>
        <Campo rotulo="Observações"><textarea className={inputCls} rows={3} value={f.observacoes} onChange={set('observacoes')} /></Campo>
        {tel && tel.length !== 10 && tel.length !== 11 && <Aviso tipo="erro">Telefone precisa ter DDD (10 ou 11 dígitos).</Aviso>}
        <Botao tipo="primario" className="w-full" disabled={ocupado || (!!tel && tel.length !== 10 && tel.length !== 11)} onClick={() => onSalvar({ ...f, telefone: tel || null })}>Salvar</Botao>
      </div>
    </Dialogo>
  );
}

function DialogoNovaReceita({ aberto, ocupado, onFechar, onSalvar }: { aberto: boolean; ocupado: boolean; onFechar: () => void; onSalvar: (r: Record<string, unknown>) => void }) {
  const [r, setR] = useState(receitaVazia());
  const [erro, setErro] = useState('');
  return (
    <Dialogo aberto={aberto} titulo="Nova receita" onFechar={onFechar}>
      <ReceitaForm valor={r} onChange={setR} />
      {erro && <div className="mt-3"><Aviso tipo="erro">{erro}</Aviso></div>}
      <p className="mt-3 text-xs text-zinc-500">A receita entra como registro novo; as anteriores ficam no histórico.</p>
      <Botao tipo="primario" className="mt-3 w-full" disabled={ocupado} onClick={() => {
        const e = validarReceita(r); if (e) return setErro(e);
        const dados = receitaParaBanco(r); if (!dados) return setErro('Preencha pelo menos um campo.');
        onSalvar(dados); setR(receitaVazia());
      }}>Salvar receita</Botao>
    </Dialogo>
  );
}

function DialogoMesclar({ aberto, c, ocupado, onFechar, onMesclar }: { aberto: boolean; c: ClienteResumo; ocupado: boolean; onFechar: () => void; onMesclar: (origem: string, destino: string) => void }) {
  const [busca, setBusca] = useState('');
  const [achados, setAchados] = useState<ClienteResumo[]>([]);
  const [outro, setOutro] = useState<ClienteResumo | null>(null);
  const [manter, setManter] = useState<'este' | 'outro'>('este');
  useEffect(() => {
    const dig = normalizarTelefone(busca);
    const t = setTimeout(async () => {
      if (busca.trim().length < 2) return setAchados([]);
      let q = supabaseNavegador().from('clientes_resumo').select('*').neq('id', c.id).limit(8);
      q = dig.length >= 4 ? q.like('telefone', `%${dig}%`) : q.ilike('nome', `%${busca.trim()}%`);
      setAchados(((await q).data as ClienteResumo[]) ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [busca, c.id]);
  const destino = manter === 'este' ? c : outro;
  const origem = manter === 'este' ? outro : c;
  return (
    <Dialogo aberto={aberto} titulo="Mesclar cadastros repetidos" onFechar={onFechar}>
      <div className="space-y-3">
        <input className={inputCls} placeholder="Buscar o outro cadastro (nome ou telefone)" value={busca} onChange={(e) => setBusca(e.target.value)} />
        {!outro && achados.map((a) => (
          <button key={a.id} className="block w-full rounded-xl bg-zinc-50 px-3 py-2 text-left text-sm ring-1 ring-zinc-200" onClick={() => setOutro(a)}>
            <b>{a.nome}</b> · {telefone(a.telefone) || 'sem telefone'} · {a.qtd_os} OS
          </button>
        ))}
        {outro && (
          <>
            <p className="text-sm">Qual cadastro fica?</p>
            <label className="flex items-center gap-2 text-sm"><input type="radio" checked={manter === 'este'} onChange={() => setManter('este')} /> {c.nome} (este)</label>
            <label className="flex items-center gap-2 text-sm"><input type="radio" checked={manter === 'outro'} onChange={() => setManter('outro')} /> {outro.nome}</label>
            <Aviso tipo="alerta">OS, receitas e pagamentos de <b>{origem!.nome}</b> passam para <b>{destino!.nome}</b>. Telefone e observações que faltarem no cadastro que fica são completados. O outro cadastro é arquivado.</Aviso>
            <Botao tipo="primario" className="w-full" disabled={ocupado} onClick={() => onMesclar(origem!.id, destino!.id)}>Mesclar</Botao>
            <button className="w-full text-sm underline" onClick={() => setOutro(null)}>escolher outro</button>
          </>
        )}
      </div>
    </Dialogo>
  );
}
