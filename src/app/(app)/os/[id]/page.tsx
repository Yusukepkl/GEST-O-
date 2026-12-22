"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { usePerfil } from "@/components/casca";
import { FormGrau, QuadroGrau, lerFormGrau, type GrauEscrito } from "@/components/grau";
import { EditorItens, itemVazio, lerItens } from "@/components/itens";
import { EscolhaForma, JanelaReceber } from "@/components/receber";
import { Campo, Espera, Janela, Texto, Trilho, quitada, recado, useAcao, useDados } from "@/components/ui";
import { JanelaZap } from "@/components/zap";
import { anexar, apagarPagamento, editarOS, listarClientes, mudarStatus, obterOS, registrarReceita, removerAnexo, trocarCliente, type FichaOS } from "@/lib/dados";
import { reduzirFoto } from "@/lib/foto";
import { data, dataHora, dinheiro, escreverValor, lerValor, numeroOS, telefone } from "@/lib/formato";
import { ETAPA, FLUXO, FORMA, type Anexo, type Forma, type Status } from "@/lib/tipos";

type Aberta = "zap" | "receber" | "entregar" | "editar" | "grau" | "cliente" | "cancelar" | { apagar: string } | { foto: Anexo } | null;

export default function PaginaOS() {
  const { id } = useParams<{ id: string }>();
  const { dados, erro, recarregar } = useDados(() => obterOS(id), id);
  const [janela, setJanela] = useState<Aberta>(null);
  const { ocupado, fazer } = useAcao();
  const admin = usePerfil().papel === "admin";
  if (!dados) return <Espera erro={erro} tentar={recarregar} />;
  const { ordem: o, itens, graus, pagamentos, anexos, eventos } = dados;
  const fechar = () => setJanela(null);
  const pronto = async () => { fechar(); await recarregar(); };
  const pos = FLUXO.indexOf(o.status), proxima = pos >= 0 ? FLUXO[pos + 1] : undefined, anterior = pos > 0 ? FLUXO[pos - 1] : undefined;
  const mover = (s: Status, receber: Forma | null = null, liberar = false) => fazer(async () => {
    const aviso = await mudarStatus(o.id, s, receber, liberar);
    await pronto();
    recado(aviso ?? (s === "entregue" ? "Entrega registrada." : `OS em ${ETAPA[s]}.`));
  });
  const enviarFoto = (f: File | undefined, tipo: Anexo["tipo_anexo"]) => f && fazer(async () => { await anexar(o.id, await reduzirFoto(f), tipo); await recarregar(); }, "Foto salva.");

  return <div className="mx-auto max-w-6xl">
    <Link href="/" className="elo">Oficina</Link>
    <div className="grid items-start gap-4 lg:grid-cols-[1.1fr_1fr]">
      <div className="grid gap-4">
        <section className="talao"><div className="talao-moldura">
          <div className="flex items-baseline justify-between gap-3 px-4 pt-3"><h1>{ETAPA[o.status]}</h1><span className="numero text-[24px]">{numeroOS(o.numero_os)}</span></div>
          <div className="px-4 pt-2 pb-3"><Trilho status={o.status} /></div>
          <div className="talao-linha px-4">
            <Link href={`/clientes/${o.cliente_id}`} className="text-[22px] font-bold underline decoration-linha underline-offset-4">{o.cliente_nome}</Link>
            {o.nome_na_os && o.nome_na_os !== o.cliente_nome && <span className="block">Na OS: {o.nome_na_os}</span>}
            <span className="block">{telefone(o.telefone) || "Sem telefone no cadastro"}</span>
          </div>
          {itens.map((i) => <div key={i.id} className="talao-linha flex justify-between gap-3 px-4"><span>{i.descricao}</span>{i.valor > 0 && <span className="tabular-nums">{dinheiro(i.valor)}</span>}</div>)}
          {!itens.length && <div className="talao-linha px-4 text-tinta-2">Nenhum serviço anotado</div>}
          <div className="talao-linha grid grid-cols-2 px-4"><span>Aberta em {data(o.aberta_em)}</span>
            <span className={`text-right ${o.atrasada ? "font-bold text-numero" : ""}`}>{o.previsao_entrega ? `Entrega ${data(o.previsao_entrega)}` : "Sem previsão"}</span></div>
          <div className="talao-linha flex min-h-16 items-center justify-between px-4">
            <strong className="text-[20px]">{o.valor_total > 0 ? `Total ${dinheiro(o.valor_total)}` : "Valor não anotado"}</strong>
            {quitada(o) ? <span className="carimbo text-[24px]">PAGO</span> : o.saldo_restante > 0 && <strong className="text-numero">Resta {dinheiro(o.saldo_restante)}</strong>}
          </div>
        </div></section>

        <section className="grid gap-2">
          {o.status === "cancelada" ? <button className="botao botao-forte" disabled={ocupado} onClick={() => mover("aguardando")}>Reabrir OS</button>
          : proxima === "entregue" ? <button className="botao botao-forte min-h-14 text-[19px]" disabled={ocupado} onClick={() => (o.saldo_restante > 0 ? setJanela("entregar") : mover("entregue"))}>Entregar ao cliente</button>
          : proxima && <button className="botao botao-forte min-h-14 text-[19px]" disabled={ocupado} onClick={() => mover(proxima)}>{proxima === "pronto" ? "Marcar como pronto" : `Passar para ${ETAPA[proxima].toLowerCase()}`}</button>}
          {o.telefone && o.status !== "cancelada" && <button className="botao botao-zap" onClick={() => setJanela("zap")}>Mensagem no WhatsApp</button>}
          <div className="flex flex-wrap gap-x-5">
            {anterior && <button className="elo" disabled={ocupado} onClick={() => mover(anterior)}>{o.status === "entregue" ? "Desfazer entrega" : `Voltar para ${ETAPA[anterior].toLowerCase()}`}</button>}
            <button className="elo" onClick={() => setJanela("editar")}>Editar OS</button>
            <button className="elo" onClick={() => setJanela("cliente")}>Trocar cliente</button>
            {o.status !== "cancelada" && o.status !== "entregue" && <button className="elo text-numero" onClick={() => setJanela("cancelar")}>Cancelar OS</button>}
          </div>
        </section>
        {o.observacoes && <section className="folha"><h2 className="mb-2">Observações</h2><p className="whitespace-pre-line">{o.observacoes}</p></section>}
      </div>

      <div className="grid gap-4">
        <section className="folha"><div className="flex items-center justify-between"><h2>Pagamentos</h2>
          {o.saldo_restante > 0 && <button className="botao" onClick={() => setJanela("receber")}>Receber</button>}</div>
          {pagamentos.map((p) => <div key={p.id} className="mt-3 border-t border-linha pt-3">
            <div className="flex justify-between gap-3"><strong>{dinheiro(p.valor)} em {FORMA[p.forma_pagamento].toLowerCase()}{(p.parcelas ?? 0) > 1 && `, ${p.parcelas}x`}</strong><span>{data(p.pago_em) || "Sem data"}</span></div>
            {p.detalhe && <p className="whitespace-pre-line text-tinta-2">{p.detalhe}</p>}
            {admin && <button className="elo text-numero" onClick={() => setJanela({ apagar: p.id })}>Apagar</button>}
          </div>)}
          {!pagamentos.length && <p className="mt-2 text-tinta-2">{o.valor_total > 0 ? "Nada recebido ainda." : "Para registrar um pagamento, anote antes o valor total em Editar OS."}</p>}
        </section>

        <section className="folha"><div className="mb-3 flex items-center justify-between"><h2>Receita</h2><button className="botao" onClick={() => setJanela("grau")}>{graus.length ? "Nova receita" : "Anotar graus"}</button></div>
          {graus.map((g) => <QuadroGrau key={g.id} g={g} />)}{!graus.length && <p className="text-tinta-2">Nenhum grau anotado nesta OS.</p>}</section>

        <section className="folha"><h2>Fotos</h2>
          <div className="my-3 grid grid-cols-3 gap-2">{anexos.map((a) => <button key={a.id} className="aspect-square overflow-hidden rounded bg-bancada" onClick={() => setJanela({ foto: a })}>
            {a.url ? <img src={a.url} alt={`Foto: ${a.tipo_anexo}`} className="size-full object-cover" /> : <span className="p-2 text-[14px]">Foto ainda não enviada</span>}</button>)}</div>
          <div className="flex flex-wrap gap-2">{([["pedido", "Foto do pedido"], ["receita", "Foto da receita"]] as const).map(([t, r]) => <label key={t} className="botao">{r}
            <input type="file" accept="image/*" className="sr-only" disabled={ocupado} onChange={(e) => { void enviarFoto(e.target.files?.[0], t); e.target.value = ""; }} /></label>)}</div>
        </section>

        <details className="folha"><summary className="font-bold">Histórico de etapas</summary>
          <ol className="mt-2">{eventos.map((e) => <li key={e.id} className="flex justify-between gap-3 border-t border-linha py-2"><span>{ETAPA[e.para]}</span><span className="text-tinta-2">{dataHora(e.created_at)}</span></li>)}</ol></details>
      </div>
    </div>

    {janela === "zap" && <JanelaZap o={o} fechar={fechar} />}
    {janela === "receber" && <JanelaReceber o={o} fechar={fechar} feito={pronto} />}
    {janela === "entregar" && <Entregar resta={o.saldo_restante} ocupado={ocupado} fechar={fechar} receber={(f) => mover("entregue", f)} liberar={() => mover("entregue", null, true)} />}
    {janela === "editar" && <Editar ficha={dados} fechar={fechar} feito={pronto} />}
    {janela === "grau" && <NovaReceita salvar={(f) => fazer(async () => {
      const g = lerFormGrau(f); if (!g) throw new Error("Anote pelo menos um grau.");
      await registrarReceita(o.cliente_id, o.id, g); await pronto();
    }, "Receita salva.")} ocupado={ocupado} fechar={fechar} />}
    {janela === "cliente" && <TrocarCliente atual={o.cliente_id} fechar={fechar} escolher={(c) => fazer(async () => { await trocarCliente(o.id, c); await pronto(); }, "Cliente trocado.")} />}
    {janela === "cancelar" && <Janela titulo={`Cancelar a OS ${o.numero_os}?`} fechar={fechar}><p className="mb-4">Ela sai da bancada e do saldo a receber, mas o número e o histórico ficam guardados. Dá para reabrir depois.</p>
      <button className="botao botao-perigo w-full" disabled={ocupado} onClick={() => mover("cancelada")}>Cancelar OS</button></Janela>}
    {janela && typeof janela === "object" && "apagar" in janela && <Janela titulo="Apagar este pagamento?" fechar={fechar}><p className="mb-4">O valor volta para o saldo da OS. Não dá para desfazer.</p>
      <button className="botao botao-perigo w-full" disabled={ocupado} onClick={() => fazer(async () => { await apagarPagamento(janela.apagar); await pronto(); }, "Pagamento apagado.")}>Apagar pagamento</button></Janela>}
    {janela && typeof janela === "object" && "foto" in janela && <Janela titulo={janela.foto.tipo_anexo === "receita" ? "Receita" : "Pedido"} fechar={fechar}>
      {janela.foto.url ? <a href={janela.foto.url} target="_blank" rel="noopener noreferrer"><img src={janela.foto.url} alt="Foto em tamanho maior" className="w-full rounded" /></a> : <p>O arquivo desta foto ainda não foi enviado. Importe o arquivo com fotos em Ajustes.</p>}
      <button className="elo mt-2 text-numero" disabled={ocupado} onClick={() => fazer(async () => { await removerAnexo(janela.foto); await pronto(); }, "Foto removida.")}>Remover foto</button></Janela>}
  </div>;
}

function Entregar({ resta, ocupado, fechar, receber, liberar }: { resta: number; ocupado: boolean; fechar: () => void; receber: (f: Forma) => void; liberar: () => void }) {
  const [forma, setForma] = useState<Forma>("pix");
  return <Janela titulo={`Ainda resta ${dinheiro(resta)}`} fechar={fechar}><div className="grid gap-4">
    <p>Como o cliente pagou o restante?</p><EscolhaForma forma={forma} mudar={setForma} />
    <button className="botao botao-forte" disabled={ocupado} onClick={() => receber(forma)}>Receber {dinheiro(resta)} e entregar</button>
    <button className="elo justify-self-center" disabled={ocupado} onClick={liberar}>Entregar com saldo em aberto</button>
  </div></Janela>;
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
  const [f, setF] = useState({ numero: String(o.numero_os), nome: o.nome_na_os ?? "", aberta: o.aberta_em, previsao: o.previsao_entrega ?? "", total: escreverValor(o.valor_total), obs: o.observacoes ?? "" });
  const [lista, setLista] = useState(itens.length ? itens.map((i) => ({ tipo: i.tipo, descricao: i.descricao, valor: escreverValor(i.valor) })) : [itemVazio()]);
  const { ocupado, fazer } = useAcao();
  const p = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const salvar = async () => {
    if (!/^[1-9]\d*$/.test(f.numero)) return recado("O número da OS precisa ser um número inteiro.");
    if (await fazer(() => editarOS(o.id, { numero_os: Number(f.numero), nome_na_os: f.nome, aberta_em: f.aberta, previsao_entrega: f.previsao, valor_total: lerValor(f.total) ?? 0, observacoes: f.obs, itens: lerItens(lista) }), "OS atualizada.")) feito();
  };
  return <Janela titulo={`Editar OS ${o.numero_os}`} fechar={fechar}><form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
    <div className="grid grid-cols-2 gap-3">
      <Campo rotulo="Número"><Texto inputMode="numeric" valor={f.numero} mudar={p("numero")} /></Campo>
      <Campo rotulo="Valor total (R$)"><Texto inputMode="decimal" valor={f.total} mudar={p("total")} placeholder="0,00" /></Campo>
      <Campo rotulo="Aberta em"><Texto type="date" required valor={f.aberta} mudar={p("aberta")} /></Campo>
      <Campo rotulo="Previsão de entrega"><Texto type="date" valor={f.previsao} mudar={p("previsao")} /></Campo>
    </div>
    <Campo rotulo="Nome escrito na OS"><Texto valor={f.nome} mudar={p("nome")} /></Campo>
    <EditorItens itens={lista} mudar={setLista} />
    <Campo rotulo="Observações"><textarea className="entrada" value={f.obs} onChange={(e) => p("obs")(e.target.value)} /></Campo>
    <button className="botao botao-forte" disabled={ocupado}>Salvar alterações</button></form></Janela>;
}
