"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { CamposCadastro, cadastroVazio } from "@/components/cadastro";
import { FormGrau, LinhaGrau, QuadroGrau, lerFormGrau, type GrauEscrito } from "@/components/grau";
import { Campo, Espera, Janela, CartaoOS, Seta, Texto, erroTexto, recado, useAcao, useDados } from "@/components/ui";
import { JanelaZap } from "@/components/zap";
import { excluirCliente, fichaDoCpf, listarClientes, mesclar, obterCliente, registrarReceita, salvarCliente } from "@/lib/dados";
import { cpf, cpfValido, data, dinheiro, telefone, telefoneValido } from "@/lib/formato";
import { FORMA, type Cliente } from "@/lib/tipos";

export default function PaginaCliente() {
  const { id } = useParams<{ id: string }>();
  const rota = useRouter();
  const { dados, erro, recarregar } = useDados(() => obterCliente(id), id, true);
  const [janela, setJanela] = useState<"editar" | "mesclar" | "grau" | "zap" | "excluir" | null>(null);
  const [rx, setRx] = useState<GrauEscrito>({});
  const { ocupado, fazer } = useAcao();
  if (!dados) return <Espera erro={erro} tentar={recarregar} />;
  const { cliente: c, ordens, graus, pagamentos } = dados;
  const fechar = () => setJanela(null);
  const numero = new Map(ordens.map((o) => [o.id, o.numero_os]));
  // a mensagem parte da OS que mais importa: com saldo, em andamento ou a ultima
  const osZap = ordens.find((o) => o.status === "pronto") ?? ordens.find((o) => o.saldo_restante > 0) ?? ordens.find((o) => !["entregue", "cancelada"].includes(o.status)) ?? ordens[0];
  const excluir = () => fazer(async () => {
    await excluirCliente(c.id);
    rota.replace("/clientes");
    recado("Cadastro excluído, OS mantidas.", () => excluirCliente(c.id, true).then(() => { recado("Cadastro de volta."); rota.push(`/clientes/${c.id}`); }, (e) => recado(erroTexto(e))));
  });
  return <>
    <header className="cabeca pb-5"><div className="mx-auto max-w-6xl">
      <Link href="/clientes" className="inline-flex min-h-11 items-center font-semibold text-[#d3ebe3]">Clientes</Link>
      <h1 className="[overflow-wrap:anywhere]">{c.nome}</h1>
      {c.nome_contato && c.nome_contato !== c.nome && <p className="mt-1">Atende por {c.nome_contato}</p>}
      <p className="mt-1 text-[#d3ebe3]">{telefone(c.telefone) || "Sem telefone"}</p>
      <p className="text-[#d3ebe3] tabular-nums">{c.cpf ? `CPF ${cpf(c.cpf)}` : "Sem CPF"}</p>
      <div className="mt-4 rounded-2xl bg-marca-2 px-4 py-3"><span className="text-[15px] text-[#d3ebe3]">Último grau{c.ultimo_grau?.data_receita ? `, em ${data(c.ultimo_grau.data_receita)}` : ""}</span>
        <p className="text-[19px] font-semibold tabular-nums">{c.ultimo_grau ? <LinhaGrau g={c.ultimo_grau} /> : "Nenhum grau anotado"}</p></div>
      <dl className="mt-4 grid grid-cols-2 gap-3"><div><dt className="text-[#d3ebe3]">Total gasto</dt><dd className="text-[24px] font-bold tabular-nums">{dinheiro(c.total_gasto)}</dd>{c.gasto_consertos > 0 && <dd className="text-[15px] text-[#d3ebe3] tabular-nums">{c.gasto_consertos === c.total_gasto ? "Tudo em consertos" : `${dinheiro(c.gasto_consertos)} em consertos`}</dd>}</div>
        <div><dt className="text-[#d3ebe3]">Em aberto</dt><dd className="text-[24px] font-bold tabular-nums">{dinheiro(c.saldo_aberto)}</dd></div></dl>
    </div></header>
    <div className="mx-auto grid max-w-6xl gap-4 pt-4">
    <div className="flex flex-wrap gap-2"><button className="botao flex-1" onClick={() => setJanela("editar")}>Editar cadastro</button>
      {c.telefone && osZap && <button className="botao flex-1" onClick={() => setJanela("zap")}>WhatsApp</button>}</div>
    {c.observacoes && <section className="folha"><p className="whitespace-pre-line text-tinta-2">{c.observacoes}</p></section>}
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <section><h2 className="mb-3">Ordens de serviço</h2><div className="grid gap-3">{ordens.map((o) => <CartaoOS key={o.id} o={o} semNome />)}</div>{!ordens.length && <p className="folha">Nenhuma OS neste cadastro.</p>}</section>
      <div className="grid gap-4">
        <section className="folha"><div className="mb-3 flex items-center justify-between"><h2>Receitas</h2><button className="botao" onClick={() => { setRx({}); setJanela("grau"); }}>Nova receita</button></div>
          {graus.map((g) => <QuadroGrau key={g.id} g={g} origem={g.os_id && numero.has(g.os_id) ? `OS ${numero.get(g.os_id)}` : undefined} />)}{!graus.length && <p className="text-tinta-2">Nenhuma receita anotada.</p>}</section>
        <section className="folha"><h2 className="mb-2">Pagamentos</h2>{pagamentos.map((p) => <Link key={p.id} href={`/os/${p.os_id}`} className="flex justify-between gap-3 border-t border-linha py-2">
          <span><strong>{dinheiro(p.valor)}</strong> em {FORMA[p.forma_pagamento].toLowerCase()}, OS {numero.get(p.os_id)}</span><span>{data(p.pago_em)}</span></Link>)}{!pagamentos.length && <p className="text-tinta-2">Nenhum pagamento registrado.</p>}</section>
        <section className="folha py-1">
          <button className="linha" onClick={() => setJanela("mesclar")}><span><strong className="block">Juntar cadastro repetido</strong><span className="text-tinta-2">Quando a mesma pessoa está duas vezes</span></span><Seta className="size-5 shrink-0 text-marca" /></button>
        </section>
        <button className="elo justify-self-center text-alerta" onClick={() => setJanela("excluir")}>Excluir cadastro</button>
      </div>
    </div>
    </div>
    {janela === "zap" && osZap && <JanelaZap o={osZap} fechar={fechar} />}
    {janela === "grau" && <Janela titulo="Nova receita" fechar={fechar}><form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void fazer(async () => {
      const g = lerFormGrau(rx); if (!g) throw new Error("Anote pelo menos um grau."); await registrarReceita(c.id, null, g); fechar(); await recarregar(); }, "Receita salva."); }}>
      <FormGrau f={rx} mudar={setRx} /><button className="botao botao-forte" disabled={ocupado}>Salvar receita</button></form></Janela>}
    {janela === "editar" && <Editar c={c} fechar={fechar} feito={async () => { fechar(); await recarregar(); }} juntada={(d) => rota.replace(`/clientes/${d}`)} />}
    {janela === "excluir" && <Janela titulo={`Excluir o cadastro de ${c.nome}?`} fechar={fechar}><p className="mb-4">Ele sai da lista de clientes. As {c.qtd_os} OS e os pagamentos continuam guardados.{c.saldo_aberto > 0 && ` Ainda falta receber ${dinheiro(c.saldo_aberto)}.`}</p>
      <button className="botao botao-perigo w-full" disabled={ocupado} onClick={excluir}>Excluir cadastro</button></Janela>}
    {janela === "mesclar" && <Mesclar c={c} fechar={fechar} feito={(d) => rota.replace(`/clientes/${d}`)} />}
  </>;
}

function Editar({ c, fechar, feito, juntada }: { c: Cliente; fechar: () => void; feito: () => void; juntada: (destino: string) => void }) {
  const [f, setF] = useState({ ...cadastroVazio(c), nome_receita: c.nome_receita ?? "", telefone: telefone(c.telefone), cpf: cpf(c.cpf) });
  const [outra, setOutra] = useState<Awaited<ReturnType<typeof fichaDoCpf>>>(null);
  const { ocupado, fazer } = useAcao();
  const p = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const salvar = async () => {
    if (!f.nome_receita.trim() && !f.nome_contato.trim()) return recado("O cadastro precisa de um nome.");
    if (f.telefone.trim() && !telefoneValido(f.telefone)) return recado("Confira o telefone: precisa do DDD.");
    if (f.cpf && !cpfValido(f.cpf)) return recado("Confira o CPF: os números não batem.");
    await fazer(async () => {
      const repetida = f.cpf ? await fichaDoCpf(f.cpf, c.id) : null;
      if (repetida) return setOutra(repetida);
      await salvarCliente(c.id, f);
      recado("Cadastro salvo.");
      feito();
    });
  };
  return <Janela titulo="Editar cadastro" fechar={fechar}><form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
    <Campo rotulo="Nome na receita" dica="É o nome principal do cadastro."><Texto valor={f.nome_receita} mudar={p("nome_receita")} /></Campo>
    <Campo rotulo="Telefone com DDD"><Texto type="tel" valor={f.telefone} mudar={p("telefone")} /></Campo>
    <Campo rotulo="CPF"><Texto inputMode="numeric" autoComplete="off" valor={f.cpf} mudar={(v) => { setOutra(null); p("cpf")(cpf(v)); }} placeholder="000.000.000-00" /></Campo>
    {outra && <div className="grid gap-3 rounded-xl bg-claro p-3" role="status"><p>Este CPF já está na ficha de <strong>{outra.nome}</strong>, com {outra.qtd_os} OS. {c.cpf ? "Como esta ficha tem outro CPF, confira qual está certo." : <>Se é a mesma pessoa, as OS, as receitas e os pagamentos daqui passam para lá e esta ficha é arquivada. Não dá para desfazer por aqui.</>}</p>
      {!c.cpf && <button type="button" className="botao bg-white" disabled={ocupado} onClick={async () => { if (await fazer(() => mesclar(c.id, outra.id), "Fichas juntadas.")) juntada(outra.id); }}>Juntar as duas fichas</button>}</div>}
    <CamposCadastro c={f} mudar={(x) => setF({ ...f, ...x })} />
    <button className="botao botao-forte" disabled={ocupado}>Salvar cadastro</button></form></Janela>;
}

function Mesclar({ c, fechar, feito }: { c: Cliente; fechar: () => void; feito: (destino: string) => void }) {
  const { dados, erro } = useDados(listarClientes, "clientes");
  const [id, setId] = useState("");
  const { ocupado, fazer } = useAcao();
  const d = dados?.find((x) => x.id === id), diferentes = !!d?.cpf && !!c.cpf && d.cpf !== c.cpf;
  return <Janela titulo="Juntar cadastro repetido" fechar={fechar}>{!dados ? <Espera erro={erro} /> : <div className="grid gap-4">
    <Campo rotulo="Juntar com qual cadastro?"><select className="entrada" value={id} onChange={(e) => setId(e.target.value)}><option value="">Escolha</option>
      {dados.filter((x) => x.id !== c.id).map((x) => <option key={x.id} value={x.id}>{x.nome}{x.cpf ? ` CPF ${cpf(x.cpf)}` : x.telefone && ` ${telefone(x.telefone)}`}</option>)}</select></Campo>
    {d && diferentes && <p className="font-semibold text-alerta">Os CPFs são diferentes: são duas pessoas. Se um deles está errado, corrija antes em Editar cadastro.</p>}
    {d && !diferentes && <p>As {c.qtd_os} OS, as receitas e os pagamentos de <strong>{c.nome}</strong> passam para <strong>{d.nome}</strong>. O cadastro de {c.nome} é arquivado. Não dá para desfazer por aqui.</p>}
    <button className="botao botao-forte" disabled={!d || diferentes || ocupado} onClick={async () => { if (await fazer(() => mesclar(c.id, id), "Cadastros juntados.")) feito(id); }}>Juntar cadastros</button></div>}</Janela>;
}
