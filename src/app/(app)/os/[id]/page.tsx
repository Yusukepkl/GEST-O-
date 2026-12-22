"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { usePerfil } from "@/components/casca";
import { JanelaComprovante } from "@/components/comprovante";
import { FormGrau, QuadroGrau, lerFormGrau, type GrauEscrito } from "@/components/grau";
import { EditorItens, itemVazio, lerItens } from "@/components/itens";
import { Logo, useMarca } from "@/components/marca";
import { JanelaEntregar, JanelaReceber } from "@/components/receber";
import { Campo, Espera, Janela, Oculos, Seta, Texto, Valor, prazo, recado, useAcao, useDados } from "@/components/ui";
import { JanelaLink, JanelaZap } from "@/components/zap";
import { anexar, apagarPagamento, editarOS, listarClientes, mudarEtapaServico, mudarStatus, obterOS, registrarReceita, removerAnexo, trocarCliente, ultimoAviso, type FichaOS } from "@/lib/dados";
import { reduzirFoto } from "@/lib/foto";
import { data, dataHora, dinheiro, escreverValor, lerValor, telefone } from "@/lib/formato";
import { ETAPA, FLUXO, FORMA, etapaDo, fluxoDe, type Anexo, type Forma, type Status, type TipoOS } from "@/lib/tipos";

const CURTA: Partial<Record<Status, string>> = { aguardando: "Aguarda", laboratorio: "Lab.", montagem: "Monta", pronto: "Pronto", entregue: "Entregue" };
const PASSO: Partial<Record<Status, string>> = { laboratorio: "Mandar ao laboratório", montagem: "Passar para montagem", pronto: "Marcar como pronto", entregue: "Entregar ao cliente" };

type Aberta = "zap" | "link" | "comprovante" | "receber" | "entregar" | "editar" | "grau" | "cliente" | "cancelar" | { apagar: string } | { foto: Anexo } | null;

export default function PaginaOS() {
  const { id } = useParams<{ id: string }>();
  const { dados, erro, recarregar } = useDados(() => obterOS(id), id, true);
  const [janela, setJanela] = useState<Aberta>(null);
  const { ocupado, fazer } = useAcao();
  const dono = usePerfil().papel === "dono";
  const { marca } = useMarca();
  if (!dados) return <Espera erro={erro} tentar={recarregar} />;
  const { ordem: o, itens, graus, pagamentos, anexos, eventos, avisos } = dados;
  const fechar = () => setJanela(null);
  const pronto = async () => { fechar(); await recarregar(); };
  const conserto = o.tipo === "conserto", fluxo = fluxoDe(o.tipo), pos = fluxo.indexOf(o.status), proxima = pos >= 0 ? fluxo[pos + 1] : undefined, anterior = pos > 0 ? fluxo[pos - 1] : undefined;
  const desenho = FLUXO.indexOf(o.status), colunas = (n: number) => ({ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` });
  const contar = (s: Status, aviso: string | null) => recado(aviso ?? (s === "entregue" ? "Entrega registrada." : `OS em ${ETAPA[s]}.`), undefined, s === "pronto" && !aviso && o.telefone ? () => setJanela("zap") : undefined);
  const mover = (s: Status, receber: Forma | null = null, liberar = false) => fazer(async () => {
    const aviso = await mudarStatus(o.id, s, receber, liberar);
    await pronto();
    contar(s, aviso);
  });
  const enviarFoto = (f: File | undefined, tipo: Anexo["tipo_anexo"]) => f && fazer(async () => { await anexar(o.id, await reduzirFoto(f), tipo); await recarregar(); }, "Foto salva.");

  const passarServico = (item: string, etapa: Status) => fazer(async () => {
    const r = await mudarEtapaServico(o, item, etapa);
    await recarregar();
    if (r.status !== o.status) contar(r.status, r.aviso);
  });
  const avisado = ultimoAviso(avisos, "pronto");
  const andando = pos >= 0 && o.status !== "entregue", recebido = o.valor_total > 0 ? Math.min(1, o.total_pago / o.valor_total) : 0;

  return <>
    <header className="cabeca pb-5"><div className="mx-auto max-w-6xl">
      <div className="flex items-center justify-between"><Link href={conserto ? "/consertos" : "/"} className="inline-flex min-h-11 items-center font-semibold text-[#d3ebe3]">{conserto ? "Consertos" : "Oficina"}</Link><span className="flex items-center gap-2.5 font-semibold text-[#d3ebe3]">{marca?.logo && <span className="lg:hidden"><Logo src={marca.logo} className="h-8 max-w-20" /></span>}{conserto ? "Conserto, OS" : "OS"} {o.numero_os}</span></div>
      <div className="lg:flex lg:items-center lg:gap-12">
        <Oculos etapa={Math.max(0, desenho)} className={`mx-auto mt-1 w-44 shrink-0 lg:mx-0 lg:mb-6 ${desenho === 1 ? "mb-7" : desenho === 2 ? "mb-2" : "-mb-3"} ${pos < 0 ? "opacity-40" : ""}`} />
        <div className="min-w-0 flex-1">
          <h1 className="[overflow-wrap:anywhere]">{o.cliente_nome}</h1>
          <p className="mt-1 text-[#d3ebe3]">{o.nome_na_os && o.nome_na_os !== o.cliente_nome ? `Na OS: ${o.nome_na_os}. ` : ""}{telefone(o.telefone) || "Sem telefone"}</p>
          <p className="mt-2 font-bold">{o.atrasada ? <span className="inline-block rounded-lg bg-white px-2.5 py-1 text-alerta">{prazo(o)}</span> : prazo(o)}</p>
          {pos >= 0 && <ol style={colunas(fluxo.length)} className="mt-4 grid gap-1 text-[13px] text-[#bfe0d5]">{fluxo.map((s, i) => <li key={s} aria-current={i === pos ? "step" : undefined} className={i === pos ? "font-bold text-white" : ""}>
            <i className={`mb-1.5 block h-[7px] rounded transition-colors duration-300 ${i <= pos ? "bg-white" : "bg-white/25"}`} />{CURTA[s]}</li>)}</ol>}
        </div>
      </div>
    </div></header>

    <div className="mx-auto grid max-w-6xl items-start gap-4 pt-4 lg:grid-cols-2 lg:pt-6">
      <div className="grid gap-4">
        <section className="grid gap-2">
          {o.status === "cancelada" ? <button className="botao botao-forte min-h-14 text-[19px]" disabled={ocupado} onClick={() => mover("aguardando")}>Reabrir OS</button>
          : proxima && <button className="botao botao-forte min-h-14 text-[19px]" disabled={ocupado} onClick={() => (proxima === "entregue" && o.saldo_restante > 0 ? setJanela("entregar") : mover(proxima))}>{PASSO[proxima]}</button>}
          <div className="grid grid-cols-2 gap-2 empty:hidden">
            {o.telefone && o.status !== "cancelada" && <button className={`botao ${anterior ? "" : "col-span-2"}`} onClick={() => setJanela("zap")}>WhatsApp</button>}
            {anterior && <button className={`botao ${o.telefone ? "" : "col-span-2"}`} disabled={ocupado} onClick={() => mover(anterior)}>{o.status === "entregue" ? "Desfazer entrega" : "Voltar etapa"}</button>}
          </div>
          {o.status !== "cancelada" && <button className="botao" onClick={() => setJanela("comprovante")}>Ver comprovante</button>}
          {o.status === "pronto" && o.telefone && <p className="text-center text-tinta-2">{!avisado ? "Cliente ainda não avisado." : avisado.status_envio === "aberto" ? `Conversa de aviso aberta em ${dataHora(avisado.enviado_em)}.` : avisado.status_envio === "pendente" ? "O aviso automático pode não ter saído. Confira no WhatsApp." : `Cliente avisado em ${dataHora(avisado.enviado_em)}.`}</p>}
        </section>

        <section className="folha">
          <div className="flex flex-wrap items-end justify-between gap-3"><div><span className="text-tinta-2">{o.saldo_restante > 0 ? "Falta receber" : o.valor_total > 0 ? "Tudo pago" : "Sem valor anotado"}</span>
            <Valor valor={o.saldo_restante > 0 ? o.saldo_restante : o.valor_total} className="text-[34px] leading-tight font-[750] tracking-tight tabular-nums" /></div>
            {o.saldo_restante > 0 && <button className="botao" onClick={() => setJanela("receber")}>Receber</button>}</div>
          {o.valor_total > 0 && <><div className="mt-3 mb-1.5 h-3.5 overflow-hidden rounded-full bg-claro"><i className="block h-full origin-left bg-marca transition-transform duration-700 ease-(--sai)" style={{ transform: `scaleX(${recebido})` }} /></div>
            <p className="text-tinta-2 tabular-nums">{dinheiro(o.total_pago)} recebidos de {dinheiro(o.valor_total)}</p></>}
          {pagamentos.map((p) => <div key={p.id} className="mt-3 border-t border-linha pt-3">
            <div className="flex justify-between gap-3"><strong>{dinheiro(p.valor)} em {FORMA[p.forma_pagamento].toLowerCase()}{(p.parcelas ?? 0) > 1 && `, ${p.parcelas}x`}</strong><span>{data(p.pago_em)}</span></div>
            {p.detalhe && <p className="whitespace-pre-line text-tinta-2">{p.detalhe}</p>}
            {dono && <button className="elo text-alerta" onClick={() => setJanela({ apagar: p.id })}>Apagar</button>}
          </div>)}
          {o.valor_total === 0 && <p className="mt-2 text-tinta-2">Para registrar um pagamento, anote antes o valor total em Editar OS.</p>}
        </section>

        <section className="folha"><h2>Serviços</h2>
          {itens.map((i) => { const etapa = etapaDo(i, o.status); return <div key={i.id} className="mt-3 border-t border-linha pt-3 first-of-type:border-t-0 first-of-type:pt-0">
            <div className="flex justify-between gap-3"><strong>{i.descricao}</strong>{i.valor > 0 && <span className="tabular-nums">{dinheiro(i.valor)}</span>}</div>
            {andando && itens.length > 1 && <div role="group" aria-label={`Etapa de ${i.descricao}`} style={colunas(fluxo.length - 1)} className="mt-2 grid rounded-xl bg-claro p-1">{fluxo.slice(0, -1).map((s) => <button key={s} aria-pressed={etapa === s} disabled={ocupado} onClick={() => etapa !== s && passarServico(i.id!, s)}
              className={`min-h-11 rounded-lg text-[15px] font-semibold transition-colors disabled:opacity-100 ${etapa === s ? "bg-marca text-white" : "text-marca"}`}>{CURTA[s]}</button>)}</div>}
          </div>; })}
          {!itens.length && <p className="mt-2 text-tinta-2">Nenhum serviço anotado.</p>}
          {andando && itens.length > 1 && <p className="mt-3 text-[15px] text-tinta-2">A OS acompanha o serviço mais atrasado.</p>}
          {o.observacoes && <p className="mt-3 border-t border-linha pt-3 whitespace-pre-line">{o.observacoes}</p>}
        </section>
      </div>

      <div className="grid gap-4">
        <section className="folha"><h2>Fotos</h2>
          <div className="my-3 grid grid-cols-3 gap-2 empty:hidden">{anexos.map((a) => <button key={a.id} className="aspect-square overflow-hidden rounded-xl bg-claro" onClick={() => setJanela({ foto: a })}>
            {a.url ? <img src={a.url} alt={`Foto: ${a.tipo_anexo}`} className="size-full object-cover" /> : <span className="p-2 text-[14px]">Foto ainda não enviada</span>}</button>)}</div>
          <div className="mt-3 flex flex-wrap gap-2">{([["pedido", conserto ? "Foto da peça" : "Foto do pedido"], ["receita", "Foto da receita"]] as const).filter(([t]) => t === "pedido" || !conserto).map(([t, r]) => <label key={t} className="botao">{r}
            <input type="file" accept="image/*" className="sr-only" disabled={ocupado} onChange={(e) => { void enviarFoto(e.target.files?.[0], t); e.target.value = ""; }} /></label>)}</div>
        </section>

        {(!conserto || graus.length > 0) && <section className="folha"><div className="mb-3 flex items-center justify-between"><h2>Receita</h2><button className="botao" onClick={() => setJanela("grau")}>{graus.length ? "Nova receita" : "Anotar grau"}</button></div>
          {graus.map((g) => <QuadroGrau key={g.id} g={g} />)}{!graus.length && <p className="text-tinta-2">Nenhum grau anotado nesta OS.</p>}</section>}

        <section className="folha py-1">
          {andando && <button className="linha" onClick={() => setJanela("link")}><span><strong className="block">Link para o cliente acompanhar</strong><span className="text-tinta-2">{o.status === "pronto" ? "O cliente vê: Pronto para retirada" : "O cliente vê: Confeccionando"}</span></span><Seta className="size-5 shrink-0 text-marca" /></button>}
          <Link href={`/clientes/${o.cliente_id}`} className="linha"><span><strong className="block">Cadastro do cliente</strong><span className="text-tinta-2">Endereço, histórico de grau e outras OS</span></span><Seta className="size-5 shrink-0 text-marca" /></Link>
          <button className="linha" onClick={() => setJanela("editar")}><span><strong className="block">Editar OS</strong><span className="text-tinta-2">Número, serviços, datas, valor e observações</span></span><Seta className="size-5 shrink-0 text-marca" /></button>
          <button className="linha" onClick={() => setJanela("cliente")}><span><strong className="block">Trocar cliente</strong><span className="text-tinta-2">Quando a OS está no cadastro errado</span></span><Seta className="size-5 shrink-0 text-marca" /></button>
        </section>

        <details className="folha"><summary className="min-h-11 content-center font-bold">Histórico de etapas</summary>
          <p className="mt-2 text-tinta-2">Aberta em {data(o.aberta_em)}</p>
          <ol className="mt-2">{eventos.map((e) => <li key={e.id} className="flex justify-between gap-3 border-t border-linha py-2"><span>{ETAPA[e.para]}</span><span className="text-tinta-2">{dataHora(e.created_at)}</span></li>)}</ol></details>
        {o.status !== "cancelada" && o.status !== "entregue" && <button className="elo justify-self-center text-alerta" onClick={() => setJanela("cancelar")}>Cancelar OS</button>}
      </div>
    </div>

    {janela === "zap" && <JanelaZap o={o} fechar={() => { fechar(); void recarregar(); }} />}
    {janela === "link" && <JanelaLink o={o} fechar={fechar} />}
    {janela === "comprovante" && <JanelaComprovante ficha={dados} fechar={fechar} />}
    {janela === "receber" && <JanelaReceber o={o} fechar={fechar} feito={pronto} />}
    {janela === "entregar" && <JanelaEntregar resta={o.saldo_restante} ocupado={ocupado} fechar={fechar} receber={(f) => mover("entregue", f)} liberar={() => mover("entregue", null, true)} />}
    {janela === "editar" && <Editar ficha={dados} fechar={fechar} feito={pronto} />}
    {janela === "grau" && <NovaReceita salvar={(f) => fazer(async () => {
      const g = lerFormGrau(f); if (!g) throw new Error("Anote pelo menos um grau.");
      await registrarReceita(o.cliente_id, o.id, g); await pronto();
    }, "Receita salva.")} ocupado={ocupado} fechar={fechar} />}
    {janela === "cliente" && <TrocarCliente atual={o.cliente_id} fechar={fechar} escolher={(c) => fazer(async () => { await trocarCliente(o.id, c); await pronto(); }, "Cliente trocado.")} />}
    {janela === "cancelar" && <Janela titulo={`Cancelar a OS ${o.numero_os}?`} fechar={fechar}><p className="mb-4">Ela sai da Oficina e do saldo a receber, mas o número e o histórico ficam guardados. Dá para reabrir depois.</p>
      <button className="botao botao-perigo w-full" disabled={ocupado} onClick={() => mover("cancelada")}>Cancelar OS</button></Janela>}
    {janela && typeof janela === "object" && "apagar" in janela && <Janela titulo="Apagar este pagamento?" fechar={fechar}><p className="mb-4">O valor volta para o saldo da OS. Não dá para desfazer.</p>
      <button className="botao botao-perigo w-full" disabled={ocupado} onClick={() => fazer(async () => { await apagarPagamento(janela.apagar); await pronto(); }, "Pagamento apagado.")}>Apagar pagamento</button></Janela>}
    {janela && typeof janela === "object" && "foto" in janela && <Janela titulo={janela.foto.tipo_anexo === "receita" ? "Receita" : "Pedido"} fechar={fechar}>
      {janela.foto.url ? <a href={janela.foto.url} target="_blank" rel="noopener noreferrer"><img src={janela.foto.url} alt="Foto em tamanho maior" className="w-full rounded" /></a> : <p>O arquivo desta foto ainda não foi enviado. Importe o arquivo com fotos em Ajustes.</p>}
      {dono && <button className="elo mt-2 text-alerta" disabled={ocupado} onClick={() => fazer(async () => { await removerAnexo(janela.foto); await pronto(); }, "Foto removida.")}>Remover foto</button>}</Janela>}
  </>;
}

function NovaReceita({ salvar, ocupado, fechar }: { salvar: (f: GrauEscrito) => void; ocupado: boolean; fechar: () => void }) {
  const [f, setF] = useState<GrauEscrito>({});
  return <Janela titulo="Nova receita" fechar={fechar}><form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); salvar(f); }}>
    <FormGrau f={f} mudar={setF} /><button className="botao botao-forte" disabled={ocupado}>Salvar receita</button></form></Janela>;
}

function TrocarCliente({ atual, fechar, escolher }: { atual: string; fechar: () => void; escolher: (id: string) => void }) {
  const { dados, erro } = useDados(listarClientes, "clientes");
  const [id, setId] = useState("");
  return <Janela titulo="Trocar cliente" fechar={fechar}>{!dados ? <Espera erro={erro} /> : <div className="grid gap-4">
    <p>A receita e os pagamentos desta OS vão junto para o outro cadastro.</p>
    <Campo rotulo="Cliente"><select className="entrada" value={id} onChange={(e) => setId(e.target.value)}><option value="">Escolha</option>
      {dados.filter((c) => c.id !== atual).map((c) => <option key={c.id} value={c.id}>{c.nome}{c.telefone && ` ${telefone(c.telefone)}`}</option>)}</select></Campo>
    <button className="botao botao-forte" disabled={!id} onClick={() => escolher(id)}>Trocar cliente</button></div>}</Janela>;
}

function Editar({ ficha: { ordem: o, itens }, fechar, feito }: { ficha: FichaOS; fechar: () => void; feito: () => void }) {
  const [f, setF] = useState({ numero: String(o.numero_os), nome: o.nome_na_os ?? "", aberta: o.aberta_em, previsao: o.previsao_entrega ?? "", total: escreverValor(o.valor_total), obs: o.observacoes ?? "", tipo: o.tipo });
  const [lista, setLista] = useState(itens.length ? itens.map((i) => ({ descricao: i.descricao, valor: escreverValor(i.valor), etapa: i.etapa })) : [itemVazio()]);
  const { ocupado, fazer } = useAcao();
  const p = (k: Exclude<keyof typeof f, "tipo">) => (v: string) => setF({ ...f, [k]: v });
  const salvar = async () => {
    if (!/^[1-9]\d*$/.test(f.numero)) return recado("O número da OS precisa ser um número inteiro.");
    if (await fazer(() => editarOS(o.id, { tipo: f.tipo, numero_os: Number(f.numero), nome_na_os: f.nome, aberta_em: f.aberta, previsao_entrega: f.previsao, valor_total: lerValor(f.total) ?? 0, observacoes: f.obs, itens: lerItens(lista) }), "OS atualizada.")) feito();
  };
  return <Janela titulo={`Editar OS ${o.numero_os}`} fechar={fechar}><form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
    <div className="grid grid-cols-2 gap-3">
      <Campo rotulo="Número"><Texto inputMode="numeric" valor={f.numero} mudar={p("numero")} /></Campo>
      <Campo rotulo="Valor total (R$)"><Texto inputMode="decimal" valor={f.total} mudar={p("total")} placeholder="0,00" /></Campo>
      <Campo rotulo="Aberta em"><Texto type="date" required valor={f.aberta} mudar={p("aberta")} /></Campo>
      <Campo rotulo="Previsão de entrega"><Texto type="date" valor={f.previsao} mudar={p("previsao")} /></Campo>
    </div>
    <Campo rotulo="Tipo da OS" dica={f.tipo === "conserto" && o.tipo !== "conserto" && ["laboratorio", "montagem"].includes(o.status) ? "Conserto não tem laboratório nem montagem: a OS volta para Aguardando." : undefined}>
      <select className="entrada" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as TipoOS })}><option value="grau">Óculos de grau</option><option value="conserto">Conserto</option></select></Campo>
    <Campo rotulo="Nome escrito na OS"><Texto valor={f.nome} mudar={p("nome")} /></Campo>
    <EditorItens itens={lista} mudar={setLista} />
    <Campo rotulo="Observações"><textarea className="entrada" value={f.obs} onChange={(e) => p("obs")(e.target.value)} /></Campo>
    <button className="botao botao-forte" disabled={ocupado}>Salvar alterações</button></form></Janela>;
}
