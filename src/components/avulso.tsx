"use client";
import { useState } from "react";
import { apagarAvulso, avulsosEntre, registrarAvulso } from "@/lib/dados";
import { dataHora, dinheiro, hoje, lerValor, somarDias } from "@/lib/formato";
import { somar } from "@/lib/periodo";
import { FORMA, type Forma, type Recebimento } from "@/lib/tipos";
import { usePerfil } from "./casca";
import { COMUNS } from "./itens";
import { EscolhaForma } from "./receber";
import { Campo, Janela, Seta, Texto, recado, useAcao, useDados } from "./ui";

/** Conserto rapido, pago na hora: o que foi feito, o valor e o nome. */
export function JanelaAvulso({ fechar, feito }: { fechar: () => void; feito: () => void }) {
  const [marcados, setMarcados] = useState<string[]>([]);
  const [outro, setOutro] = useState("");
  const [valor, setValor] = useState("");
  const [nome, setNome] = useState("");
  const [forma, setForma] = useState<Forma>("pix");
  const [chave] = useState(() => crypto.randomUUID()); // tentar de novo nao registra em dobro
  const { ocupado, fazer } = useAcao();
  const v = lerValor(valor);
  const salvar = async () => {
    const descricao = [...marcados, outro.trim()].filter(Boolean).join(", ");
    if (!descricao) return recado("Informe o que foi feito.");
    if (!v) return recado("Informe o valor.");
    if (!nome.trim()) return recado("Informe o nome da pessoa.");
    if (await fazer(() => registrarAvulso(chave, { nome, descricao, valor: v, forma_pagamento: forma }), `Avulso no caixa: ${dinheiro(v)}.`)) feito();
  };
  return <Janela titulo="Serviço avulso" fechar={fechar}><form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
    <fieldset className="grid gap-2"><legend className="mb-1.5 text-[15px] font-semibold">O que foi feito</legend>
      <div className="flex flex-wrap gap-2">{COMUNS.conserto.map((d) => { const tem = marcados.includes(d); return <button key={d} type="button" aria-pressed={tem} className={`botao min-h-11 px-3.5 ${tem ? "botao-forte" : ""}`}
        onClick={() => setMarcados(tem ? marcados.filter((x) => x !== d) : [...marcados, d])}>{d}</button>; })}</div>
      <Texto aria-label="Outro serviço" autoComplete="off" placeholder="Outro serviço" maxLength={200} valor={outro} mudar={setOutro} /></fieldset>
    <div className="grid grid-cols-[7.5rem_1fr] gap-3">
      <Campo rotulo="Valor (R$)"><Texto inputMode="decimal" autoComplete="off" valor={valor} mudar={setValor} placeholder="0,00" /></Campo>
      <Campo rotulo="Nome da pessoa"><Texto autoComplete="off" maxLength={120} valor={nome} mudar={setNome} /></Campo>
    </div>
    <EscolhaForma forma={forma} mudar={setForma} />
    <button className="botao botao-forte min-h-14 text-[19px]" disabled={ocupado}>{v ? `Registrar ${dinheiro(v)}` : "Registrar"}</button>
  </form></Janela>;
}

/** Entrada do avulso em Consertos, com o que ja foi feito hoje. */
export function FaixaAvulso() {
  const [aberta, setAberta] = useState(false);
  const { dados, recarregar } = useDados(() => avulsosEntre(hoje(), somarDias(hoje(), 1)), "avulsos de hoje", true);
  return <>
    <button className="mb-3 flex min-h-15 w-full items-center justify-between gap-3 rounded-2xl bg-marca-2 px-4 py-2 text-left lg:max-w-md" onClick={() => setAberta(true)}>
      <span className="min-w-0"><strong className="block text-white">Serviço avulso</strong><span className="block text-[15px] text-[#d3ebe3] tabular-nums">{dados?.length ? `Hoje: ${dados.length}, ${dinheiro(somar(dados))}` : "Pago na hora, sem OS e sem ficha"}</span></span>
      <Seta className="size-5 shrink-0" />
    </button>
    {aberta && <JanelaAvulso fechar={() => setAberta(false)} feito={() => { setAberta(false); void recarregar(); }} />}
  </>;
}

export function DetalheAvulso({ a, fechar, feito }: { a: Recebimento; fechar: () => void; feito: () => void }) {
  const dono = usePerfil().papel === "dono";
  const [certeza, setCerteza] = useState(false);
  const { ocupado, fazer } = useAcao();
  return <Janela titulo="Serviço avulso" fechar={fechar}>
    <strong className="block text-[20px] [overflow-wrap:anywhere]">{a.nome}</strong>
    <p className="[overflow-wrap:anywhere]">{a.detalhe}</p>
    <p className="mt-2 text-tinta-2"><b className="text-tinta tabular-nums">{dinheiro(a.valor)}</b> em {FORMA[a.forma_pagamento].toLowerCase()}, {dataHora(a.quando)}</p>
    {dono && (certeza ? <div className="mt-4"><p className="mb-3">O valor sai do caixa. Não dá para desfazer.</p>
      <button className="botao botao-perigo w-full" disabled={ocupado} onClick={async () => { if (await fazer(() => apagarAvulso(a.id), "Serviço avulso apagado.")) feito(); }}>Apagar do caixa</button></div>
      : <button className="elo mt-3 text-alerta" onClick={() => setCerteza(true)}>Apagar</button>)}
  </Janela>;
}
