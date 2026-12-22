"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { FormGrau, QuadroGrau, lerFormGrau, type GrauEscrito } from "@/components/grau";
import { Campo, Espera, Janela, Talao, Texto, recado, useAcao, useDados } from "@/components/ui";
import { JanelaZap } from "@/components/zap";
import { listarClientes, mesclar, obterCliente, registrarReceita, salvarCliente } from "@/lib/dados";
import { data, dinheiro, resumoGrau, telefone, telefoneValido } from "@/lib/formato";
import { FORMA, type Cliente } from "@/lib/tipos";

export default function PaginaCliente() {
  const { id } = useParams<{ id: string }>();
  const rota = useRouter();
  const { dados, erro, recarregar } = useDados(() => obterCliente(id), id);
  const [janela, setJanela] = useState<"editar" | "mesclar" | "grau" | "zap" | null>(null);
  const [rx, setRx] = useState<GrauEscrito>({});
  const { ocupado, fazer } = useAcao();
  if (!dados) return <Espera erro={erro} tentar={recarregar} />;
  const { cliente: c, ordens, graus, pagamentos } = dados;
  const fechar = () => setJanela(null);
  const numero = new Map(ordens.map((o) => [o.id, o.numero_os]));
  // a mensagem parte da OS que mais importa: com saldo, em andamento ou a ultima
  const osZap = ordens.find((o) => o.status === "pronto") ?? ordens.find((o) => o.saldo_restante > 0) ?? ordens.find((o) => !["entregue", "cancelada"].includes(o.status)) ?? ordens[0];
  return <div className="mx-auto max-w-6xl">
    <Link href="/clientes" className="elo">Clientes</Link>
    <section className="folha mb-4 border-t-3 border-numero">
      <h1>{c.nome}</h1>
      {c.nome_contato && c.nome_contato !== c.nome && <p>Na OS: {c.nome_contato}</p>}
      <p>{telefone(c.telefone) || "Sem telefone"}</p>
      <p className="my-3 rounded bg-talao-claro px-3 py-2 text-[19px] font-semibold tabular-nums">{c.ultimo_grau ? `${resumoGrau(c.ultimo_grau)}${c.ultimo_grau.data_receita ? `, em ${data(c.ultimo_grau.data_receita)}` : ""}` : "Nenhum grau anotado"}</p>
      <dl className="grid grid-cols-2 gap-3"><div><dt className="text-tinta-2">Total gasto</dt><dd className="text-[20px] font-bold">{dinheiro(c.total_gasto)}</dd></div>
        <div><dt className="text-tinta-2">Em aberto</dt><dd className={`text-[20px] font-bold ${c.saldo_aberto > 0 ? "text-numero" : ""}`}>{dinheiro(c.saldo_aberto)}</dd></div></dl>
      {[c.endereco, c.bairro, c.cidade].some(Boolean) && <p className="mt-3">{[c.endereco, c.bairro, c.cidade].filter(Boolean).join(", ")}</p>}
      {c.observacoes && <p className="mt-3 whitespace-pre-line">{c.observacoes}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        {c.telefone && osZap && <button className="botao botao-zap" onClick={() => setJanela("zap")}>Mensagem no WhatsApp</button>}
        <button className="elo" onClick={() => setJanela("editar")}>Editar cadastro</button><button className="elo" onClick={() => setJanela("mesclar")}>Mesclar cadastro repetido</button></div>
    </section>
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <section><h2 className="mb-3">Ordens de serviço</h2><div className="grid gap-3">{ordens.map((o) => <Talao key={o.id} o={o} semNome />)}</div>{!ordens.length && <p className="folha">Nenhuma OS neste cadastro.</p>}</section>
      <div className="grid gap-4">
        <section className="folha"><div className="mb-3 flex items-center justify-between"><h2>Receitas</h2><button className="botao" onClick={() => { setRx({}); setJanela("grau"); }}>Nova receita</button></div>
          {graus.map((g) => <QuadroGrau key={g.id} g={g} origem={g.os_id && numero.has(g.os_id) ? `OS ${numero.get(g.os_id)}` : undefined} />)}{!graus.length && <p className="text-tinta-2">Nenhuma receita anotada.</p>}</section>
        <section className="folha"><h2 className="mb-2">Pagamentos</h2>{pagamentos.map((p) => <Link key={p.id} href={`/os/${p.os_id}`} className="flex justify-between gap-3 border-t border-linha py-2">
          <span><strong>{dinheiro(p.valor)}</strong> em {FORMA[p.forma_pagamento].toLowerCase()}, OS {numero.get(p.os_id)}</span><span>{data(p.pago_em) || "Sem data"}</span></Link>)}{!pagamentos.length && <p className="text-tinta-2">Nenhum pagamento registrado.</p>}</section>
      </div>
    </div>
    {janela === "zap" && osZap && <JanelaZap o={osZap} fechar={fechar} />}
    {janela === "grau" && <Janela titulo="Nova receita" fechar={fechar}><form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void fazer(async () => {
      const g = lerFormGrau(rx); if (!g) throw new Error("Anote pelo menos um grau."); await registrarReceita(c.id, null, g); fechar(); await recarregar(); }, "Receita salva."); }}>
      <FormGrau f={rx} mudar={setRx} /><button className="botao botao-forte" disabled={ocupado}>Salvar receita</button></form></Janela>}
    {janela === "editar" && <Editar c={c} fechar={fechar} feito={async () => { fechar(); await recarregar(); }} />}
    {janela === "mesclar" && <Mesclar c={c} fechar={fechar} feito={(d) => rota.replace(`/clientes/${d}`)} />}
  </div>;
}

function Editar({ c, fechar, feito }: { c: Cliente; fechar: () => void; feito: () => void }) {
  const [f, setF] = useState({ nome_receita: c.nome_receita ?? "", nome_contato: c.nome_contato ?? "", telefone: telefone(c.telefone), endereco: c.endereco ?? "", bairro: c.bairro ?? "", cidade: c.cidade ?? "", observacoes: c.observacoes ?? "" });
  const { ocupado, fazer } = useAcao();
  const p = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const salvar = async () => {
    if (!f.nome_receita.trim() && !f.nome_contato.trim()) return recado("O cadastro precisa de um nome.");
    if (f.telefone.trim() && !telefoneValido(f.telefone)) return recado("Confira o telefone: precisa do DDD.");
    const vazioNulo = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || null]));
    if (await fazer(() => salvarCliente(c.id, vazioNulo), "Cadastro salvo.")) feito();
  };
  return <Janela titulo="Editar cadastro" fechar={fechar}><form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
    <Campo rotulo="Nome na receita" dica="É o nome principal do cadastro."><Texto valor={f.nome_receita} mudar={p("nome_receita")} /></Campo>
    <Campo rotulo="Nome escrito na OS"><Texto valor={f.nome_contato} mudar={p("nome_contato")} /></Campo>
    <Campo rotulo="Telefone com DDD"><Texto type="tel" valor={f.telefone} mudar={p("telefone")} /></Campo>
    <Campo rotulo="Endereço"><Texto valor={f.endereco} mudar={p("endereco")} /></Campo>
    <div className="grid grid-cols-2 gap-3"><Campo rotulo="Bairro"><Texto valor={f.bairro} mudar={p("bairro")} /></Campo><Campo rotulo="Cidade"><Texto valor={f.cidade} mudar={p("cidade")} /></Campo></div>
    <Campo rotulo="Observações"><textarea className="entrada" value={f.observacoes} onChange={(e) => p("observacoes")(e.target.value)} /></Campo>
    <button className="botao botao-forte" disabled={ocupado}>Salvar cadastro</button></form></Janela>;
}

function Mesclar({ c, fechar, feito }: { c: Cliente; fechar: () => void; feito: (destino: string) => void }) {
  const { dados, erro } = useDados(listarClientes, "clientes");
  const [id, setId] = useState("");
  const { ocupado, fazer } = useAcao();
  const d = dados?.find((x) => x.id === id);
  return <Janela titulo="Mesclar cadastro repetido" fechar={fechar}>{!dados ? <Espera erro={erro} /> : <div className="grid gap-4">
    <Campo rotulo="Qual cadastro fica?"><select className="entrada" value={id} onChange={(e) => setId(e.target.value)}><option value="">Escolha</option>
      {dados.filter((x) => x.id !== c.id).map((x) => <option key={x.id} value={x.id}>{x.nome}{x.telefone && ` ${telefone(x.telefone)}`}</option>)}</select></Campo>
    {d && <p>As {c.qtd_os} OS, as receitas e os pagamentos de <strong>{c.nome}</strong> passam para <strong>{d.nome}</strong>. O cadastro de {c.nome} é arquivado. Não dá para desfazer por aqui.</p>}
    <button className="botao botao-forte" disabled={!d || ocupado} onClick={async () => { if (await fazer(() => mesclar(c.id, id), "Cadastros mesclados.")) feito(id); }}>Mesclar cadastros</button></div>}</Janela>;
}
