'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabaseNavegador } from '@/lib/supabase/client';
import { enviarAnexo } from '@/lib/anexos';
import { erroAmigavel, FORMAS, hojeISO, lerValor, moeda, normalizarTelefone, somarDias, telefone } from '@/lib/formato';
import type { ClienteResumo, FormaPagamento, ItemOS } from '@/lib/tipos';
import { Aviso, Botao, Campo, Cartao, inputCls, Titulo } from '@/components/ui';
import { ReceitaForm, receitaParaBanco, receitaVazia, validarReceita } from '@/components/ReceitaForm';

type ItemTexto = { tipo: ItemOS['tipo']; descricao: string; valor: string };
const TIPOS: { v: ItemOS['tipo']; r: string }[] = [
  { v: 'lente', r: 'Lente' }, { v: 'armacao', r: 'Armação' }, { v: 'conserto', r: 'Conserto' }, { v: 'servico', r: 'Serviço' }, { v: 'outro', r: 'Outro' },
];

function NovaOS() {
  const router = useRouter();
  const params = useSearchParams();
  const [numero, setNumero] = useState('');
  const [cliente, setCliente] = useState<ClienteResumo | null>(null);
  const [nomeReceita, setNomeReceita] = useState('');
  const [nomeContato, setNomeContato] = useState('');
  const [tel, setTel] = useState('');
  const [sugestoes, setSugestoes] = useState<ClienteResumo[]>([]);
  const [abertura, setAbertura] = useState(hojeISO());
  const [previsao, setPrevisao] = useState(somarDias(hojeISO(), 7));
  const [itens, setItens] = useState<ItemTexto[]>([{ tipo: 'lente', descricao: '', valor: '' }]);
  const [totalManual, setTotalManual] = useState('');
  const [forma, setForma] = useState<FormaPagamento | ''>('');
  const [parcelas, setParcelas] = useState('');
  const [sinal, setSinal] = useState('');
  const [formaSinal, setFormaSinal] = useState<FormaPagamento>('pix');
  const [obs, setObs] = useState('');
  const [comReceita, setComReceita] = useState(false);
  const [receita, setReceita] = useState(receitaVazia());
  const [fotos, setFotos] = useState<File[]>([]);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const sb = supabaseNavegador();

  useEffect(() => {
    sb.rpc('proximo_numero_os').then(({ data }) => data && setNumero(String(data)));
    const cid = params.get('cliente');
    if (cid) sb.from('clientes_resumo').select('*').eq('id', cid).maybeSingle().then(({ data }) => data && setCliente(data as ClienteResumo));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Procura cliente existente pelo telefone ou nome enquanto digita (vinculação automática)
  useEffect(() => {
    if (cliente) return;
    const dig = normalizarTelefone(tel);
    const nome = (nomeReceita || nomeContato).trim();
    const t = setTimeout(async () => {
      if (dig.length < 8 && nome.length < 3) return setSugestoes([]);
      let q = sb.from('clientes_resumo').select('*').limit(6);
      if (dig.length >= 8) q = q.like('telefone', `%${dig.slice(-8)}%`);
      else q = q.ilike('nome', `%${nome}%`);
      const { data } = await q;
      setSugestoes((data as ClienteResumo[]) ?? []);
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tel, nomeReceita, nomeContato, cliente]);

  const somaItens = useMemo(() => itens.reduce((s, i) => s + lerValor(i.valor), 0), [itens]);
  const total = totalManual !== '' ? lerValor(totalManual) : somaItens;

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    if (!cliente && !nomeReceita.trim() && !nomeContato.trim()) return setErro('Informe o nome do cliente.');
    const d = normalizarTelefone(tel);
    if (!cliente && d && d.length !== 10 && d.length !== 11) return setErro('Telefone precisa ter DDD (10 ou 11 dígitos).');
    if (!previsao) return setErro('Informe a previsão de entrega.');
    if (!itens.some((i) => i.descricao.trim())) return setErro('Descreva pelo menos um serviço.');
    if (comReceita) {
      const er = validarReceita(receita);
      if (er) return setErro(er);
    }
    if (lerValor(sinal) > total && total > 0) return setErro('O sinal é maior que o total.');

    setSalvando(true);
    try {
      const { data: osId, error } = await sb.rpc('criar_os', {
        p_dados: {
          cliente_id: cliente?.id ?? null,
          cliente: cliente ? {} : { nome_receita: nomeReceita, nome_contato: nomeContato, telefone: d },
          numero_os: numero ? Number(numero) : null,
          data_abertura: abertura,
          previsao_entrega: previsao,
          valor_total: total,
          forma_prevista: forma || null,
          parcelas: parcelas ? Number(parcelas) : null,
          nome_na_os: nomeContato || nomeReceita || cliente?.nome_contato || '',
          observacoes: obs,
          itens: itens.map((i) => ({ tipo: i.tipo, descricao: i.descricao, quantidade: 1, valor: lerValor(i.valor) })),
          sinal: lerValor(sinal) > 0 ? { valor: lerValor(sinal), forma_pagamento: formaSinal } : null,
          receita: comReceita ? receitaParaBanco(receita) : null,
        },
      });
      if (error) throw error;
      for (const f of fotos) await enviarAnexo(osId as string, f, 'pedido');
      router.replace(`/os/${osId}?nova=1`);
    } catch (e2) {
      setErro(erroAmigavel(e2));
      setSalvando(false);
    }
  }

  return (
    <form onSubmit={salvar} className="space-y-4">
      <h1 className="text-xl font-bold">Nova OS</h1>

      <Cartao>
        <div className="grid grid-cols-3 gap-3">
          <Campo rotulo="Nº da OS" dica="Mude se o talão tiver outro número"><input className={inputCls} inputMode="numeric" value={numero} onChange={(e) => setNumero(e.target.value.replace(/\D/g, ''))} /></Campo>
          <Campo rotulo="Abertura"><input type="date" className={inputCls} value={abertura} onChange={(e) => setAbertura(e.target.value)} /></Campo>
          <Campo rotulo="Previsão *"><input type="date" required className={inputCls} value={previsao} onChange={(e) => setPrevisao(e.target.value)} /></Campo>
        </div>
      </Cartao>

      <Cartao>
        <Titulo>Cliente</Titulo>
        {cliente ? (
          <div className="flex items-start justify-between gap-2 rounded-xl bg-zinc-50 p-3 ring-1 ring-zinc-200">
            <div>
              <p className="font-semibold">{cliente.nome}</p>
              <p className="text-sm text-zinc-600">{telefone(cliente.telefone) || 'sem telefone'} · {cliente.qtd_os} OS</p>
              {cliente.ultimo_grau && <p className="mt-1 text-xs text-zinc-600">Último grau: {cliente.ultimo_grau}</p>}
              {Number(cliente.saldo_devedor) > 0 && <p className="mt-1 text-xs font-semibold text-amber-700">Saldo em aberto: {moeda(cliente.saldo_devedor)}</p>}
            </div>
            <button type="button" className="text-sm underline" onClick={() => setCliente(null)}>trocar</button>
          </div>
        ) : (
          <div className="space-y-3">
            <Campo rotulo="Telefone (WhatsApp)"><input className={inputCls} inputMode="tel" placeholder="(21) 99999-9999" value={tel} onChange={(e) => setTel(e.target.value)} /></Campo>
            <Campo rotulo="Nome como está na receita" dica="Tem prioridade como nome principal do cadastro"><input className={inputCls} value={nomeReceita} onChange={(e) => setNomeReceita(e.target.value)} /></Campo>
            <Campo rotulo="Nome de contato / como chamar"><input className={inputCls} value={nomeContato} onChange={(e) => setNomeContato(e.target.value)} /></Campo>
            {sugestoes.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-zinc-500">Já cadastrado? Toque para usar:</p>
                {sugestoes.map((s) => (
                  <button type="button" key={s.id} onClick={() => setCliente(s)} className="block w-full rounded-xl bg-sky-50 px-3 py-2 text-left text-sm ring-1 ring-sky-200">
                    <span className="font-semibold">{s.nome}</span> · {telefone(s.telefone) || 'sem telefone'} · {s.qtd_os} OS
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </Cartao>

      <Cartao>
        <Titulo acao={<button type="button" className="text-sm underline" onClick={() => setItens([...itens, { tipo: 'lente', descricao: '', valor: '' }])}>+ item</button>}>Serviços</Titulo>
        <div className="space-y-3">
          {itens.map((it, i) => (
            <div key={i} className="grid grid-cols-[6.5rem_1fr_6rem_auto] items-center gap-2">
              <select className={inputCls} value={it.tipo} onChange={(e) => setItens(itens.map((x, j) => (j === i ? { ...x, tipo: e.target.value as ItemOS['tipo'] } : x)))}>
                {TIPOS.map((t) => <option key={t.v} value={t.v}>{t.r}</option>)}
              </select>
              <input className={inputCls} placeholder="Ex.: Multifocal Space" value={it.descricao} onChange={(e) => setItens(itens.map((x, j) => (j === i ? { ...x, descricao: e.target.value } : x)))} />
              <input className={inputCls} inputMode="decimal" placeholder="R$" value={it.valor} onChange={(e) => setItens(itens.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))} />
              <button type="button" aria-label="Remover" className="px-1 text-zinc-400" onClick={() => setItens(itens.length > 1 ? itens.filter((_, j) => j !== i) : itens)}>✕</button>
            </div>
          ))}
        </div>
      </Cartao>

      <Cartao>
        <Titulo>Pagamento</Titulo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Valor total" dica={totalManual === '' ? 'Soma dos itens' : 'Valor digitado'}>
            <input className={inputCls} inputMode="decimal" placeholder={somaItens ? somaItens.toFixed(2).replace('.', ',') : '0,00'} value={totalManual} onChange={(e) => setTotalManual(e.target.value)} />
          </Campo>
          <Campo rotulo="Forma prevista">
            <select className={inputCls} value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)}>
              <option value="">—</option>
              {FORMAS.map((f) => <option key={f.valor} value={f.valor}>{f.rotulo}</option>)}
            </select>
          </Campo>
          {forma === 'credito' && (
            <Campo rotulo="Parcelas"><input className={inputCls} inputMode="numeric" value={parcelas} onChange={(e) => setParcelas(e.target.value.replace(/\D/g, ''))} /></Campo>
          )}
          <Campo rotulo="Sinal pago agora"><input className={inputCls} inputMode="decimal" placeholder="0,00" value={sinal} onChange={(e) => setSinal(e.target.value)} /></Campo>
          {lerValor(sinal) > 0 && (
            <Campo rotulo="Forma do sinal">
              <select className={inputCls} value={formaSinal} onChange={(e) => setFormaSinal(e.target.value as FormaPagamento)}>
                {FORMAS.map((f) => <option key={f.valor} value={f.valor}>{f.rotulo}</option>)}
              </select>
            </Campo>
          )}
        </div>
        <p className="mt-3 text-sm">Total {moeda(total)} · Falta {moeda(Math.max(total - lerValor(sinal), 0))}</p>
      </Cartao>

      <Cartao>
        <Titulo acao={<button type="button" className="text-sm underline" onClick={() => setComReceita(!comReceita)}>{comReceita ? 'tirar' : '+ adicionar'}</button>}>Receita / graus</Titulo>
        {comReceita ? <ReceitaForm valor={receita} onChange={setReceita} /> : <p className="text-sm text-zinc-500">Opcional. Também dá para lançar depois na ficha do cliente.</p>}
      </Cartao>

      <Cartao>
        <Titulo>Fotos do pedido e da receita</Titulo>
        <input type="file" accept="image/*" capture="environment" multiple className="block w-full text-sm"
          onChange={(e) => setFotos([...fotos, ...Array.from(e.target.files ?? [])])} />
        {fotos.length > 0 && <p className="mt-2 text-sm text-zinc-600">{fotos.length} foto(s) para enviar · <button type="button" className="underline" onClick={() => setFotos([])}>limpar</button></p>}
      </Cartao>

      <Cartao>
        <Campo rotulo="Observações"><textarea className={inputCls} rows={3} value={obs} onChange={(e) => setObs(e.target.value)} /></Campo>
      </Cartao>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <Botao type="submit" tipo="primario" disabled={salvando} className="h-14 w-full text-base">{salvando ? 'Salvando…' : 'Abrir OS'}</Botao>
    </form>
  );
}

export default function Pagina() {
  return <Suspense><NovaOS /></Suspense>;
}
