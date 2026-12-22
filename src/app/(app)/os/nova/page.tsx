"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FormGrau, lerFormGrau, type GrauEscrito } from "@/components/grau";
import { EditorItens, itemVazio, lerItens, somaItens } from "@/components/itens";
import { EscolhaForma } from "@/components/receber";
import { Campo, Texto, recado, useAcao } from "@/components/ui";
import { abrirOS, anexar, buscarCliente, proximoNumero } from "@/lib/dados";
import { reduzirFoto } from "@/lib/foto";
import { dataCurta, digitos, escreverValor, hoje, lerValor, prazoEm, resumoGrau, telefone, telefoneValido } from "@/lib/formato";
import type { Cliente, Forma } from "@/lib/tipos";

const PRAZOS = [3, 7, 10, 15];

export default function NovaOS() {
  const rota = useRouter();
  const { ocupado, fazer } = useAcao();
  const [numero, setNumero] = useState("");
  const [mudaNumero, setMudaNumero] = useState(false);
  const [tel, setTel] = useState("");
  const [nome, setNome] = useState("");
  const [nomeReceita, setNomeReceita] = useState("");
  const [achado, setAchado] = useState<Cliente | null>(null);
  const [outro, setOutro] = useState(false);
  const [previsao, setPrevisao] = useState("");
  const [itens, setItens] = useState([itemVazio()]);
  const [total, setTotal] = useState<string | null>(null); // null: acompanha a soma dos servicos
  const [sinal, setSinal] = useState("");
  const [forma, setForma] = useState<Forma>("pix");
  const [comObs, setComObs] = useState(false);
  const [obs, setObs] = useState("");
  const [comGrau, setComGrau] = useState(false);
  const [rx, setRx] = useState<GrauEscrito>({});
  const [foto, setFoto] = useState<File | null>(null);
  const valorTotal = total ?? escreverValor(somaItens(itens));

  useEffect(() => { proximoNumero().then((n) => setNumero((x) => x || String(n)), () => {}); }, []);
  useEffect(() => {
    let vale = true;
    const curto = digitos(tel).length < 10 && nome.trim().length < 4 && nomeReceita.trim().length < 4;
    const t = setTimeout(() => {
      if (curto) setAchado(null);
      else buscarCliente(tel, nomeReceita, nome).then((c) => { if (vale) setAchado(c); }, () => {});
    }, 400);
    return () => { vale = false; clearTimeout(t); };
  }, [tel, nomeReceita, nome]);

  const salvar = () => fazer(async () => {
    const usar = achado && !outro ? achado : null;
    if (!usar && !nome.trim() && !nomeReceita.trim()) throw new Error("Informe o nome do cliente.");
    if (tel.trim() && !telefoneValido(tel)) throw new Error("Confira o telefone: precisa do DDD.");
    if (!previsao) throw new Error("Escolha a previsão de entrega.");
    const valor = lerValor(valorTotal);
    if (valor === null) throw new Error("Informe o valor total. Se ainda não sabe, coloque 0.");
    const s = lerValor(sinal) ?? 0;
    if (s > valor) throw new Error("O sinal não pode ser maior que o valor total.");
    const id = await abrirOS({
      // sem troca manual, quem numera e o banco: duas pessoas abrindo OS juntas nao colidem
      numero_os: mudaNumero && numero ? numero : null, cliente_id: usar?.id ?? null, criar_novo: outro,
      telefone: tel, nome_contato: nome, nome_receita: comGrau ? nomeReceita : "", previsao_entrega: previsao,
      valor_total: valor, observacoes: obs, itens: lerItens(itens), receita: comGrau ? lerFormGrau(rx) : null, sinal: s ? { valor: s, forma } : null,
    });
    let aviso = "OS aberta.";
    if (foto) await reduzirFoto(foto).then((b) => anexar(id, b, "pedido")).catch(() => { aviso = "OS aberta, mas a foto não subiu. Anexe de novo por aqui."; });
    recado(aviso);
    rota.replace(`/os/${id}`);
  });

  return <form className="mx-auto grid max-w-2xl gap-3" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
    <div className="flex items-center justify-between"><h1>Nova OS {!mudaNumero && numero}</h1><button type="button" className="elo" onClick={() => rota.back()}>Cancelar</button></div>
    {mudaNumero ? <div className="folha"><Campo rotulo="Número da OS"><Texto inputMode="numeric" pattern="[0-9]*" valor={numero} mudar={setNumero} /></Campo></div>
      : <button type="button" className="elo -mt-3 justify-self-start" onClick={() => setMudaNumero(true)}>Usar outro número</button>}

    <section className="folha grid gap-4">
      <Campo rotulo="WhatsApp do cliente"><Texto type="tel" autoComplete="off" valor={tel} mudar={setTel} placeholder="21 98888-7777" /></Campo>
      <Campo rotulo="Nome"><Texto autoComplete="off" valor={nome} mudar={setNome} /></Campo>
      {achado && <div className="rounded-xl bg-claro p-3" aria-live="polite">
        <span className="block">Já é cliente: <strong>{achado.nome}</strong></span>
        <span className="block text-tinta-2">{[telefone(achado.telefone), `${achado.qtd_os} OS`, resumoGrau(achado.ultimo_grau)].filter(Boolean).join(", ")}</span>
        <label className="mt-1 flex min-h-11 items-center gap-3"><input type="checkbox" className="size-6 accent-marca" checked={outro} onChange={(e) => setOutro(e.target.checked)} />É outra pessoa</label>
      </div>}
    </section>

    <section className="folha grid gap-4"><h2>Serviço</h2>
      <EditorItens itens={itens} mudar={setItens} />
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Total (R$)"><Texto inputMode="decimal" valor={valorTotal} mudar={setTotal} placeholder="0,00" /></Campo>
        <Campo rotulo="Sinal (R$)"><Texto inputMode="decimal" valor={sinal} mudar={setSinal} placeholder="0,00" /></Campo>
      </div>
      {!!lerValor(sinal) && <EscolhaForma forma={forma} mudar={setForma} />}
    </section>

    <section className="folha grid gap-3"><h2>Entrega</h2>
      <div className="grid grid-cols-4 gap-2">{PRAZOS.map((d) => {
        const dia = prazoEm(d);
        return <button key={d} type="button" aria-pressed={previsao === dia} className={`botao flex-col gap-0 rounded-xl px-1 py-2 leading-tight ${previsao === dia ? "botao-forte" : ""}`} onClick={() => setPrevisao(dia)}>{d} dias<small className="font-normal">{dataCurta(dia)}</small></button>;
      })}</div>
      <Campo rotulo="Ou outra data"><Texto type="date" valor={previsao} mudar={setPrevisao} min={hoje()} /></Campo>
    </section>

    {comGrau && <section className="folha grid gap-4"><h2>Receita</h2>
      <Campo rotulo="Nome na receita" dica="Vira o nome principal do cadastro."><Texto autoComplete="off" valor={nomeReceita} mudar={setNomeReceita} /></Campo>
      <FormGrau f={rx} mudar={setRx} /></section>}
    {comObs && <section className="folha"><Campo rotulo="Observações"><textarea className="entrada" value={obs} onChange={(e) => setObs(e.target.value)} /></Campo></section>}
    <div className="flex flex-wrap gap-2">
      <label className="botao">{foto ? "Foto escolhida, trocar" : "Foto do pedido"}<input type="file" accept="image/*" className="sr-only" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} /></label>
      {!comGrau && <button type="button" className="botao" onClick={() => setComGrau(true)}>Graus da receita</button>}
      {!comObs && <button type="button" className="botao" onClick={() => setComObs(true)}>Observação</button>}
    </div>
    <button className="botao botao-forte mt-2 min-h-14 text-[19px]" disabled={ocupado}>{ocupado ? "Abrindo OS" : "Abrir OS"}</button>
  </form>;
}
