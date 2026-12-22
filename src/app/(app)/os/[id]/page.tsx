'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { supabaseNavegador } from '@/lib/supabase/client';
import { ok, useDados } from '@/lib/useDados';
import { enviarAnexo, urlsAssinadas } from '@/lib/anexos';
import { mensagemPadrao, type EventoWhats } from '@/lib/whatsapp';
import {
  data, dataHora, erroAmigavel, ETAPAS, FORMA_ROTULO, FORMAS, hojeISO, lerValor, moeda, STATUS_ROTULO, telefone,
} from '@/lib/formato';
import type { Anexo, FormaPagamento, ItemOS, OSResumo, Pagamento, Receita, StatusOS } from '@/lib/tipos';
import { Aviso, Botao, Campo, Carregando, Cartao, Dialogo, inputCls, StatusBadge, Titulo } from '@/components/ui';
import { WhatsDialogo } from '@/components/WhatsDialogo';
import { ReceitaResumo } from '@/components/ReceitaResumo';

function DetalheOS() {
  const { id } = useParams<{ id: string }>();
  const nova = useSearchParams().get('nova') === '1';
  const sb = supabaseNavegador();
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [dlg, setDlg] = useState<'' | 'entregar' | 'pagamento' | 'editar' | 'cancelar' | 'desfazer'>('');
  const [whats, setWhats] = useState<EventoWhats | null>(null);

  const { dados, carregando, erro: erroCarga, recarregar } = useDados(async () => {
    const os = ok(await sb.from('os_resumo').select('*').eq('id', id).single()) as OSResumo;
    const [itens, pagamentos, receitas, anexos, souDono] = await Promise.all([
      sb.from('os_itens').select('*').eq('os_id', id).order('ordem').then(ok) as Promise<ItemOS[]>,
      sb.from('pagamentos').select('*').eq('os_id', id).order('pago_em').then(ok) as Promise<Pagamento[]>,
      sb.from('receitas_graus').select('*').eq('os_id', id).order('created_at').then(ok) as Promise<Receita[]>,
      sb.from('os_anexos').select('*').eq('os_id', id).order('created_at').then(ok) as Promise<Anexo[]>,
      sb.auth.getUser().then(async ({ data: u }) => (await sb.from('equipe').select('papel').eq('user_id', u.user?.id ?? '').maybeSingle()).data?.papel === 'dono'),
    ]);
    const urls = await urlsAssinadas(anexos.map((a) => a.storage_path));
    return { os, itens, pagamentos, receitas, anexos, urls, souDono };
  }, [id]);

  async function executar(fn: () => PromiseLike<{ error: unknown }> | Promise<void>) {
    setErro(''); setOcupado(true);
    try {
      const r = await fn();
      if (r && (r as { error: unknown }).error) throw (r as { error: unknown }).error;
      setDlg('');
      await recarregar();
    } catch (e) {
      setErro(erroAmigavel(e));
    } finally {
      setOcupado(false);
    }
  }

  if (carregando && !dados) return <Carregando />;
  if (erroCarga) return <Aviso tipo="erro">{erroCarga}</Aviso>;
  if (!dados) return null;
  const { os, itens, pagamentos, receitas, anexos, urls, souDono } = dados;
  const saldo = Number(os.saldo_restante);
  const fechada = os.status === 'entregue' || os.status === 'cancelada';

  return (
    <div className="space-y-4">
      {nova && <Aviso tipo="ok">OS {os.numero_os} aberta. Quer mandar a confirmação pelo WhatsApp? <button className="font-semibold underline" onClick={() => setWhats('confirmacao_os')}>Enviar</button></Aviso>}

      <Cartao>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-sm font-bold text-zinc-500">OS {os.numero_os}</p>
            <Link href={`/clientes/${os.cliente_id}`} className="text-xl font-bold underline-offset-2 hover:underline">{os.cliente_nome}</Link>
            {os.nome_na_os && os.nome_na_os !== os.cliente_nome && <p className="text-sm text-zinc-500">Na OS: {os.nome_na_os}</p>}
            <p className="text-sm text-zinc-600">{telefone(os.cliente_telefone) || 'sem telefone'}</p>
          </div>
          <StatusBadge status={os.status} atrasada={os.atrasada} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <div><span className="block text-xs text-zinc-500">Abertura</span>{data(os.data_abertura)}</div>
          <div><span className="block text-xs text-zinc-500">Previsão</span><span className={os.atrasada ? 'font-semibold text-rose-700' : ''}>{data(os.previsao_entrega)}</span></div>
          {os.entregue_em && <div><span className="block text-xs text-zinc-500">Entregue</span>{dataHora(os.entregue_em)}</div>}
          <div><span className="block text-xs text-zinc-500">Forma prevista</span>{os.forma_prevista ? FORMA_ROTULO[os.forma_prevista] : '—'}{os.parcelas ? ` ${os.parcelas}x` : ''}</div>
        </div>
        {os.observacoes && <p className="mt-3 whitespace-pre-wrap rounded-xl bg-zinc-50 p-3 text-sm text-zinc-700">{os.observacoes}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <Botao onClick={() => setDlg('editar')}>Editar</Botao>
          {!fechada && <Botao onClick={() => setDlg('cancelar')}>Cancelar OS</Botao>}
        </div>
      </Cartao>

      {os.status !== 'cancelada' && (
        <Cartao>
          <Titulo>Etapa</Titulo>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ETAPAS.filter((e) => e !== 'entregue').map((e) => (
              <Botao key={e} tipo={os.status === e ? 'primario' : 'secundario'} disabled={ocupado || os.status === e}
                onClick={() => (os.status === 'entregue' ? setDlg('desfazer') : executar(() => sb.rpc('mudar_status_os', { p_os_id: os.id, p_status: e })))}>
                {STATUS_ROTULO[e]}
              </Botao>
            ))}
          </div>
          {os.status === 'entregue'
            ? <Botao className="mt-3 w-full" onClick={() => setDlg('desfazer')}>Desfazer entrega</Botao>
            : <Botao tipo="primario" className="mt-3 h-12 w-full" onClick={() => setDlg('entregar')}>Confirmar entrega</Botao>}
        </Cartao>
      )}

      <Cartao>
        <Titulo>WhatsApp</Titulo>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Botao tipo="whats" onClick={() => setWhats('confirmacao_os')}>Confirmação da OS</Botao>
          <Botao tipo="whats" onClick={() => setWhats('oculos_pronto')}>Óculos pronto</Botao>
          {saldo > 0 && <Botao tipo="whats" onClick={() => setWhats('cobranca')}>Lembrar saldo</Botao>}
        </div>
      </Cartao>

      <Cartao>
        <Titulo acao={<Botao onClick={() => setDlg('pagamento')}>+ Pagamento</Botao>}>Financeiro</Titulo>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-zinc-50 p-2"><div className="text-xs text-zinc-500">Total</div><div className="font-bold">{Number(os.valor_total) > 0 ? moeda(os.valor_total) : 'não anotado'}</div></div>
          <div className="rounded-xl bg-zinc-50 p-2"><div className="text-xs text-zinc-500">Pago</div><div className="font-bold">{moeda(os.total_pago)}</div></div>
          <div className={`rounded-xl p-2 ${saldo > 0 ? 'bg-amber-50' : 'bg-emerald-50'}`}><div className="text-xs text-zinc-500">Falta</div><div className="font-bold">{moeda(saldo)}</div></div>
        </div>
        {pagamentos.length > 0 && (
          <ul className="mt-3 divide-y divide-zinc-100 text-sm">
            {pagamentos.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                <div>
                  <span className="font-semibold">{moeda(p.valor)}</span> · {FORMA_ROTULO[p.forma_pagamento]}{p.parcelas ? ` ${p.parcelas}x` : ''}
                  <span className="block text-xs text-zinc-500">{dataHora(p.pago_em)}{p.automatico ? ' · quitado na entrega' : ''}{p.observacoes && !p.automatico ? ` · ${p.observacoes}` : ''}</span>
                </div>
                {souDono && !p.automatico && <button className="text-xs text-rose-600 underline" onClick={() => executar(() => sb.from('pagamentos').delete().eq('id', p.id))}>apagar</button>}
              </li>
            ))}
          </ul>
        )}
      </Cartao>

      <Cartao>
        <Titulo>Serviços</Titulo>
        {itens.length ? (
          <ul className="divide-y divide-zinc-100 text-sm">
            {itens.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-2 py-2">
                <span>{i.quantidade > 1 ? `${i.quantidade}x ` : ''}{i.descricao}</span>
                <span className="flex items-center gap-2 text-zinc-500">
                  {i.etapa && i.etapa !== os.status && <span className="rounded bg-zinc-100 px-1.5 text-xs">{STATUS_ROTULO[i.etapa]}</span>}
                  {Number(i.valor) > 0 && moeda(i.valor)}
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-zinc-500">Nenhum serviço anotado.</p>}
      </Cartao>

      {receitas.length > 0 && (
        <Cartao>
          <Titulo>Receita</Titulo>
          {receitas.map((r) => <ReceitaResumo key={r.id} r={r} />)}
        </Cartao>
      )}

      <Cartao>
        <Titulo acao={
          <label className="cursor-pointer rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-zinc-300">
            + Foto
            <input type="file" accept="image/*" capture="environment" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) executar(() => enviarAnexo(os.id, f, 'pedido')); }} />
          </label>
        }>Fotos</Titulo>
        {anexos.length ? (
          <div className="grid grid-cols-3 gap-2">
            {anexos.map((a) => (
              <a key={a.id} href={urls[a.storage_path]} target="_blank" rel="noreferrer" className="block aspect-square overflow-hidden rounded-xl bg-zinc-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {urls[a.storage_path] && <img src={urls[a.storage_path]} alt={`Foto ${a.tipo_anexo}`} className="h-full w-full object-cover" />}
              </a>
            ))}
          </div>
        ) : <p className="text-sm text-zinc-500">Nenhuma foto.</p>}
      </Cartao>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <DialogoEntregar aberto={dlg === 'entregar'} os={os} ocupado={ocupado} onFechar={() => setDlg('')}
        onConfirmar={(forma) => executar(() => sb.rpc('entregar_os', { p_os_id: os.id, p_forma: forma }))} />
      <DialogoPagamento aberto={dlg === 'pagamento'} saldo={saldo} ocupado={ocupado} onFechar={() => setDlg('')}
        onSalvar={(p) => executar(() => sb.from('pagamentos').insert({ os_id: os.id, cliente_id: os.cliente_id, ...p }))} />
      <DialogoEditar aberto={dlg === 'editar'} os={os} ocupado={ocupado} onFechar={() => setDlg('')}
        onSalvar={(c) => executar(() => sb.from('ordens_servico').update(c).eq('id', os.id))} />
      <Dialogo aberto={dlg === 'cancelar'} titulo={`Cancelar OS ${os.numero_os}?`} onFechar={() => setDlg('')}>
        <p className="mb-4 text-sm text-zinc-600">A OS continua guardada (com o número e os pagamentos), só sai das listas de andamento.</p>
        <Botao tipo="perigo" className="w-full" disabled={ocupado} onClick={() => executar(() => sb.from('ordens_servico').update({ status: 'cancelada', entregue_em: null }).eq('id', os.id))}>Cancelar OS</Botao>
      </Dialogo>
      <Dialogo aberto={dlg === 'desfazer'} titulo="Desfazer a entrega?" onFechar={() => setDlg('')}>
        <p className="mb-4 text-sm text-zinc-600">A OS volta para Pronto e o pagamento lançado automaticamente na entrega é removido.</p>
        <Botao tipo="primario" className="w-full" disabled={ocupado} onClick={() => executar(() => sb.rpc('desfazer_entrega', { p_os_id: os.id, p_status: 'pronto' }))}>Desfazer entrega</Botao>
      </Dialogo>

      {whats && (
        <WhatsDialogo aberto onFechar={() => setWhats(null)} evento={whats} tel={os.cliente_telefone} osId={os.id} clienteId={os.cliente_id}
          titulo={{ confirmacao_os: 'Confirmação da OS', oculos_pronto: 'Óculos pronto', cobranca: 'Lembrete de saldo', outro: 'Mensagem' }[whats]}
          textoInicial={mensagemPadrao(whats, os)} />
      )}
    </div>
  );
}

function DialogoEntregar({ aberto, os, ocupado, onFechar, onConfirmar }: { aberto: boolean; os: OSResumo; ocupado: boolean; onFechar: () => void; onConfirmar: (f: FormaPagamento | null) => void }) {
  const saldo = Number(os.saldo_restante);
  const [forma, setForma] = useState<FormaPagamento>(os.forma_prevista ?? 'pix');
  return (
    <Dialogo aberto={aberto} titulo={`Entregar OS ${os.numero_os}`} onFechar={onFechar}>
      <div className="space-y-3">
        {saldo > 0 ? (
          <>
            <Aviso tipo="alerta">Falta receber <b>{moeda(saldo)}</b>. Ao confirmar, esse valor fica registrado como pago na entrega.</Aviso>
            <Campo rotulo="Como o cliente pagou o restante?">
              <select className={inputCls} value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)}>
                {FORMAS.map((f) => <option key={f.valor} value={f.valor}>{f.rotulo}</option>)}
              </select>
            </Campo>
          </>
        ) : <p className="text-sm text-zinc-600">{Number(os.valor_total) > 0 ? 'Tudo pago.' : 'Valor total não anotado.'} A OS será marcada como entregue agora.</p>}
        <Botao tipo="primario" className="h-12 w-full" disabled={ocupado} onClick={() => onConfirmar(saldo > 0 ? forma : null)}>Confirmar entrega</Botao>
      </div>
    </Dialogo>
  );
}

function DialogoPagamento({ aberto, saldo, ocupado, onFechar, onSalvar }: { aberto: boolean; saldo: number; ocupado: boolean; onFechar: () => void; onSalvar: (p: Partial<Pagamento>) => void }) {
  const [valor, setValor] = useState('');
  const [forma, setForma] = useState<FormaPagamento>('pix');
  const [parcelas, setParcelas] = useState('');
  const [dia, setDia] = useState(hojeISO());
  const [obs, setObs] = useState('');
  return (
    <Dialogo aberto={aberto} titulo="Registrar pagamento" onFechar={onFechar}>
      <div className="space-y-3">
        <Campo rotulo="Valor" dica={saldo > 0 ? `Falta ${moeda(saldo)}` : undefined}><input className={inputCls} inputMode="decimal" placeholder={saldo > 0 ? saldo.toFixed(2).replace('.', ',') : '0,00'} value={valor} onChange={(e) => setValor(e.target.value)} /></Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Forma"><select className={inputCls} value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)}>{FORMAS.map((f) => <option key={f.valor} value={f.valor}>{f.rotulo}</option>)}</select></Campo>
          {forma === 'credito' ? <Campo rotulo="Parcelas"><input className={inputCls} inputMode="numeric" value={parcelas} onChange={(e) => setParcelas(e.target.value.replace(/\D/g, ''))} /></Campo>
            : <Campo rotulo="Data"><input type="date" className={inputCls} value={dia} onChange={(e) => setDia(e.target.value)} /></Campo>}
        </div>
        <Campo rotulo="Observação"><input className={inputCls} value={obs} onChange={(e) => setObs(e.target.value)} /></Campo>
        <Botao tipo="primario" className="w-full" disabled={ocupado || lerValor(valor || String(saldo)) <= 0}
          onClick={() => onSalvar({ valor: lerValor(valor || String(saldo)), forma_pagamento: forma, parcelas: parcelas ? Number(parcelas) : null, pago_em: new Date(dia + 'T12:00:00').toISOString(), observacoes: obs })}>
          Salvar pagamento
        </Botao>
      </div>
    </Dialogo>
  );
}

function DialogoEditar({ aberto, os, ocupado, onFechar, onSalvar }: { aberto: boolean; os: OSResumo; ocupado: boolean; onFechar: () => void; onSalvar: (c: Record<string, unknown>) => void }) {
  const [numero, setNumero] = useState(String(os.numero_os));
  const [previsao, setPrevisao] = useState(os.previsao_entrega ?? '');
  const [total, setTotal] = useState(Number(os.valor_total) ? String(os.valor_total).replace('.', ',') : '');
  const [forma, setForma] = useState<FormaPagamento | ''>(os.forma_prevista ?? '');
  const [parcelas, setParcelas] = useState(os.parcelas ? String(os.parcelas) : '');
  const [obs, setObs] = useState(os.observacoes);
  const [status, setStatus] = useState<StatusOS>(os.status);
  return (
    <Dialogo aberto={aberto} titulo={`Editar OS ${os.numero_os}`} onFechar={onFechar}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Nº da OS" dica="Só mude para casar com o talão"><input className={inputCls} inputMode="numeric" value={numero} onChange={(e) => setNumero(e.target.value.replace(/\D/g, ''))} /></Campo>
          <Campo rotulo="Previsão"><input type="date" className={inputCls} value={previsao} onChange={(e) => setPrevisao(e.target.value)} /></Campo>
          <Campo rotulo="Valor total"><input className={inputCls} inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} /></Campo>
          <Campo rotulo="Forma prevista"><select className={inputCls} value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)}><option value="">—</option>{FORMAS.map((f) => <option key={f.valor} value={f.valor}>{f.rotulo}</option>)}</select></Campo>
          {forma === 'credito' && <Campo rotulo="Parcelas"><input className={inputCls} inputMode="numeric" value={parcelas} onChange={(e) => setParcelas(e.target.value.replace(/\D/g, ''))} /></Campo>}
          {os.status === 'cancelada' && (
            <Campo rotulo="Reabrir na etapa"><select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as StatusOS)}>
              {(['cancelada', 'aguardando', 'laboratorio', 'montagem', 'pronto'] as StatusOS[]).map((s) => <option key={s} value={s}>{STATUS_ROTULO[s]}</option>)}
            </select></Campo>
          )}
        </div>
        <Campo rotulo="Observações"><textarea className={inputCls} rows={3} value={obs} onChange={(e) => setObs(e.target.value)} /></Campo>
        <Botao tipo="primario" className="w-full" disabled={ocupado || !numero}
          onClick={() => onSalvar({ numero_os: Number(numero), previsao_entrega: previsao || null, valor_total: lerValor(total), forma_prevista: forma || null, parcelas: parcelas ? Number(parcelas) : null, observacoes: obs, ...(os.status === 'cancelada' ? { status } : {}) })}>
          Salvar
        </Botao>
      </div>
    </Dialogo>
  );
}

export default function Pagina() {
  return <Suspense fallback={<Carregando />}><DetalheOS /></Suspense>;
}
