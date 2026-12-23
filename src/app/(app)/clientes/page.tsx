"use client";
import Link from "next/link";
import { useState } from "react";
import { LinhaGrau } from "@/components/grau";
import { Espera, Janela, Seta, useAcao, useDados } from "@/components/ui";
import { cpfsAnotados, listarClientes, mesclar, salvarCliente } from "@/lib/dados";
import { cpf, data, digitos, dinheiro, normalizar, telefone } from "@/lib/formato";
import type { CpfAnotado } from "@/lib/tipos";

export default function Clientes() {
  const { dados: tudo, erro, recarregar } = useDados(async () => {
    const [clientes, anotados] = await Promise.all([listarClientes(), cpfsAnotados()]);
    return { clientes, anotados };
  }, "clientes", true);
  const [busca, setBusca] = useState("");
  const [porGasto, setPorGasto] = useState(false);
  const [conferir, setConferir] = useState(false);
  if (!tudo) return <Espera erro={erro} tentar={recarregar} />;
  const { clientes: dados, anotados } = tudo;
  const q = normalizar(busca), qd = digitos(busca);
  const lista = dados.filter((c) => !q || normalizar(`${c.nome} ${c.nome_contato ?? ""}`).includes(q) || (qd.length >= 3 && ((c.telefone ?? "").includes(qd) || (c.cpf ?? "").includes(qd))))
    .sort((a, b) => (porGasto ? b.total_gasto - a.total_gasto : 0) || a.nome.localeCompare(b.nome, "pt-BR"));
  const devendo = dados.filter((c) => c.saldo_aberto > 0).length;
  return <>
    <header className="cabeca pb-5"><div className="mx-auto max-w-4xl"><h1 className="text-[34px]">Clientes</h1>
      <p className="mt-1 mb-4 text-[#d3ebe3]">{dados.length} {dados.length === 1 ? "cadastro" : "cadastros"}{devendo > 0 && `, ${devendo} com saldo em aberto`}.</p>
      <input type="search" className="entrada border-0" aria-label="Buscar cliente" placeholder="Nome, telefone ou CPF" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <div role="group" aria-label="Ordem da lista" className="relative mt-3 grid grid-cols-2 rounded-2xl bg-marca-2 p-1 sm:max-w-md">
        <i className={`absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-xl bg-white transition-transform duration-300 ease-(--sai) ${porGasto ? "translate-x-full" : ""}`} />
        {([[false, "Por nome"], [true, "Por gasto"]] as const).map(([v, r]) => <button key={r} aria-pressed={porGasto === v} onClick={() => setPorGasto(v)} className={`relative min-h-11 font-semibold transition-colors ${porGasto === v ? "text-marca" : "text-[#cfeae1]"}`}>{r}</button>)}
      </div></div></header>
    {erro && <p className="mx-auto mt-3 max-w-4xl font-semibold text-alerta">{erro} A lista pode estar desatualizada.</p>}
    <div className="mx-auto grid max-w-4xl gap-3 pt-4">
    {anotados.length > 0 && <button className="folha flex w-full items-center justify-between gap-3 text-left" onClick={() => setConferir(true)}><span><strong className="block">{anotados.length === 1 ? "1 CPF anotado fora da ficha" : `${anotados.length} CPFs anotados fora da ficha`}</strong>
      <span className="text-tinta-2">Confira e passe para o cadastro</span></span><Seta className="size-5 shrink-0 text-marca" /></button>}
    <div className="folha py-0">{lista.map((c) => <Link key={c.id} href={`/clientes/${c.id}`} className="block border-t border-linha py-3 first:border-t-0">
      <span className="flex items-baseline justify-between gap-3"><strong className="min-w-0 text-[19px] [overflow-wrap:anywhere]">{c.nome}</strong><b className="shrink-0 tabular-nums">{c.total_gasto > 0 ? dinheiro(c.total_gasto) : <span className="font-normal text-tinta-2">Sem gastos</span>}</b></span>
      <span className="block text-tinta-2">{[`${c.qtd_os} OS`, telefone(c.telefone), c.ultima_os && `última em ${data(c.ultima_os)}`].filter(Boolean).join(", ")}</span>
      {c.gasto_consertos > 0 && <span className="block text-tinta-2 tabular-nums">{dinheiro(c.gasto_consertos)} em consertos</span>}
      {c.ultimo_grau && <span className="block tabular-nums"><LinhaGrau g={c.ultimo_grau} /></span>}
      {c.saldo_aberto > 0 && <strong className="block text-alerta">Deve {dinheiro(c.saldo_aberto)}</strong>}
    </Link>)}
    {!lista.length && <p className="py-6 text-center">{dados.length ? "Ninguém com esse nome, telefone ou CPF." : "Os clientes entram aqui quando você abre uma OS."}</p>}</div>
    </div>
    {conferir && <Conferir anotados={anotados} fechar={() => setConferir(false)} feito={recarregar} />}
  </>;
}

/** O sistema so mostra o que achou. Salvar ou juntar e sempre um toque da pessoa, ficha por ficha. */
function Conferir({ anotados, fechar, feito }: { anotados: CpfAnotado[]; fechar: () => void; feito: () => Promise<void> }) {
  const { ocupado, fazer } = useAcao();
  const resolver = (a: CpfAnotado) => fazer(async () => {
    if (a.ficha_id) await mesclar(a.cliente_id, a.ficha_id); else await salvarCliente(a.cliente_id, { cpf: a.cpf });
    await feito();
  }, a.ficha_id ? "Fichas juntadas." : "CPF salvo na ficha.");
  return <Janela titulo="CPFs anotados" fechar={fechar}>
    {anotados.map((a) => <section key={a.cliente_id + a.cpf} className="grid gap-2 border-t border-linha py-4 first-of-type:border-t-0 first-of-type:pt-0">
      <div><strong className="block text-[19px] [overflow-wrap:anywhere]">{a.cliente_nome}</strong><span className="text-tinta-2 tabular-nums">CPF {cpf(a.cpf)}, {a.numero_os ? `escrito na OS ${a.numero_os}` : "escrito nas observações"}</span></div>
      {a.ficha_id && <p>A ficha de <strong>{a.ficha_nome}</strong> já tem este CPF. Ao juntar, as OS, as receitas e os pagamentos passam para ela, e a ficha de {a.cliente_nome} é arquivada. Não dá para desfazer por aqui.</p>}
      <button className="botao" disabled={ocupado} onClick={() => void resolver(a)}>{a.ficha_id ? `Juntar com ${a.ficha_nome}` : "Salvar CPF na ficha"}</button>
    </section>)}
    {!anotados.length && <p>Tudo conferido.</p>}
  </Janela>;
}
