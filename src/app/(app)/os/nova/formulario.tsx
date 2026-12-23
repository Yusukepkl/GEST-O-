"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CamposCadastro, cadastroVazio } from "@/components/cadastro";
import { FormGrau, lerFormGrau, type GrauEscrito } from "@/components/grau";
import { EditorItens, ServicosComuns, itemVazio, lerItens, somaItens } from "@/components/itens";
import { JanelaAvulso } from "@/components/avulso";
import { EscolhaForma } from "@/components/receber";
import { Campo, Seta, Texto, recado, useAcao } from "@/components/ui";
import { abrirOS, anexar, buscarCliente, proximoNumero } from "@/lib/dados";
import { reduzirFoto } from "@/lib/foto";
import { cpf as escreverCpf, cpfValido, dataCurta, digitos, escreverValor, hoje, lerValor, prazoEm, resumoGrau, telefone, telefoneValido } from "@/lib/formato";
import type { Cliente, Forma, TipoOS } from "@/lib/tipos";

const PRAZOS: Record<TipoOS, number[]> = { grau: [3, 7, 10, 15], conserto: [0, 1, 3, 7] };
const TIPOS: [TipoOS, string][] = [["grau", "Óculos de grau"], ["conserto", "Conserto"]];

export function FormularioOS({ inicial }: { inicial: TipoOS }) {
  const [tipo, setTipo] = useState<TipoOS>(inicial);
  const conserto = tipo === "conserto";
  const rota = useRouter();
  const { ocupado, fazer } = useAcao();
  const [numero, setNumero] = useState("");
  const [mudaNumero, setMudaNumero] = useState(false);
  const [tel, setTel] = useState("");
  const [nome, setNome] = useState("");
  const [cpf, setCpf] = useState("");
  const [avulso, setAvulso] = useState(false);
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
  const [foto, setFoto] = useState<{ arquivo: File; url: string } | null>(null);
  const [cadastro, setCadastro] = useState<ReturnType<typeof cadastroVazio> | null>(null);
  const [chave] = useState(() => crypto.randomUUID()); // se a internet cair, tentar de novo nao abre outra OS
  const valorTotal = total ?? escreverValor(somaItens(itens));

  useEffect(() => { proximoNumero().then((n) => setNumero((x) => x || String(n)), () => {}); }, []);
  useEffect(() => {
    let vale = true;
    const curto = digitos(tel).length < 10 && nome.trim().length < 4 && !cpfValido(cpf);
    const t = setTimeout(() => {
      if (curto) setAchado(null);
      else buscarCliente(tel, nome, cpf).then((c) => { if (vale) setAchado(c); }, () => {});
    }, 400);
    return () => { vale = false; clearTimeout(t); };
  }, [tel, nome, cpf]);
  useEffect(() => () => { if (foto) URL.revokeObjectURL(foto.url); }, [foto]);

  const mesmoCpf = !!achado?.cpf && achado.cpf === digitos(cpf); // CPF igual e a mesma pessoa: nao ha o que perguntar
  const usar = achado && (!outro || mesmoCpf) ? achado : null;
  const salvar = () => fazer(async () => {
    if (!usar && !nome.trim()) throw new Error("Informe o nome do cliente.");
    if (tel.trim() && !telefoneValido(tel)) throw new Error("Confira o telefone: precisa do DDD.");
    if (cpf && !cpfValido(cpf)) throw new Error("Confira o CPF: os números não batem.");
    if (!previsao) throw new Error("Escolha a previsão de entrega.");
    const valor = lerValor(valorTotal);
    if (valor === null) throw new Error("Informe o valor total. Se ainda não sabe, coloque 0.");
    const s = lerValor(sinal) ?? 0;
    if (s > valor) throw new Error("O sinal não pode ser maior que o valor total.");
    // em quem ja e cliente, so um nome vindo com receita pode virar o nome principal
    const oficial = !usar || (comGrau && !conserto);
    const id = await abrirOS(chave, {
      tipo,
      // sem troca manual, quem numera e o banco: duas pessoas abrindo OS juntas nao colidem
      numero_os: mudaNumero && numero ? numero : null, cliente_id: usar?.id ?? null, criar_novo: outro && !mesmoCpf,
      telefone: tel, cpf: digitos(cpf), nome_contato: oficial ? "" : nome, nome_receita: oficial ? nome : "", cadastro, previsao_entrega: previsao,
      valor_total: valor, observacoes: obs, itens: lerItens(itens), receita: comGrau && !conserto ? lerFormGrau(rx) : null, sinal: s ? { valor: s, forma } : null,
    });
    let aviso = "OS aberta.";
    if (foto) await reduzirFoto(foto.arquivo).then((b) => anexar(id, b, "pedido")).catch(() => { aviso = "OS aberta, mas a foto não subiu. Anexe de novo por aqui."; });
    recado(conserto ? aviso.replace("OS aberta", "Conserto aberto") : aviso);
    rota.replace(`/os/${id}`);
  });

  return <><form className="mx-auto grid max-w-2xl gap-3" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
    <div className="flex items-center justify-between"><h1>{conserto ? "Conserto" : "Nova OS"} {!mudaNumero && numero}</h1><button type="button" className="elo" onClick={() => rota.back()}>Cancelar</button></div>
    {mudaNumero ? <div className="folha"><Campo rotulo="Número da OS"><Texto inputMode="numeric" pattern="[0-9]*" valor={numero} mudar={setNumero} /></Campo></div>
      : <button type="button" className="elo -mt-3 justify-self-start" onClick={() => setMudaNumero(true)}>Usar outro número</button>}

    <div role="group" aria-label="Tipo da OS" className="relative grid grid-cols-2 rounded-2xl bg-claro p-1">
      <i className={`absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-xl bg-marca transition-transform duration-300 ease-(--sai) ${conserto ? "translate-x-full" : ""}`} />
      {TIPOS.map(([t, r]) => <button key={t} type="button" aria-pressed={tipo === t} onClick={() => setTipo(t)} className={`relative min-h-11 font-semibold transition-colors ${tipo === t ? "text-white" : "text-marca"}`}>{r}</button>)}
    </div>

    {conserto && <button type="button" className="folha flex w-full items-center justify-between gap-3 text-left" onClick={() => setAvulso(true)}><span><strong className="block">Serviço avulso</strong><span className="text-tinta-2">Pago na hora, sem OS e sem ficha</span></span><Seta className="size-5 shrink-0 text-marca" /></button>}

    <section className="folha grid gap-4">
      <Campo rotulo="WhatsApp do cliente"><Texto type="tel" autoComplete="off" valor={tel} mudar={setTel} placeholder="21 98888-7777" /></Campo>
      <Campo rotulo="Nome do cliente" dica={conserto ? undefined : "Se tiver receita, use o nome que está nela."}><Texto autoComplete="off" valor={nome} mudar={setNome} /></Campo>
      <Campo rotulo="CPF" dica="Se souber. É o que evita duas fichas da mesma pessoa."><Texto inputMode="numeric" autoComplete="off" valor={cpf} mudar={(v) => setCpf(escreverCpf(v))} placeholder="000.000.000-00" /></Campo>
      {achado && <div className="rounded-xl bg-claro p-3" aria-live="polite">
        <span className="block">{mesmoCpf ? "Mesmo CPF, é a ficha de " : "Já é cliente: "}<strong>{achado.nome}</strong></span>
        <span className="block text-tinta-2">{[telefone(achado.telefone), `${achado.qtd_os} OS`, resumoGrau(achado.ultimo_grau)].filter(Boolean).join(", ")}</span>
        {!mesmoCpf && <label className="mt-1 flex min-h-11 items-center gap-3"><input type="checkbox" className="size-6 accent-marca" checked={outro} onChange={(e) => setOutro(e.target.checked)} />É outra pessoa</label>}
      </div>}
    </section>

    <section className="folha grid gap-4"><h2>{conserto ? "O que consertar" : "Serviço"}</h2>
      <ServicosComuns tipo={tipo} itens={itens} mudar={setItens} />
      <EditorItens itens={itens} mudar={setItens} exemplo={conserto ? "Ex.: solda da haste" : undefined} />
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Total (R$)"><Texto inputMode="decimal" valor={valorTotal} mudar={setTotal} placeholder="0,00" /></Campo>
        <Campo rotulo="Sinal (R$)"><Texto inputMode="decimal" valor={sinal} mudar={setSinal} placeholder="0,00" /></Campo>
      </div>
      {!!lerValor(sinal) && <EscolhaForma forma={forma} mudar={setForma} />}
    </section>

    <section className="folha grid gap-3"><h2>Entrega</h2>
      <div className="grid grid-cols-4 gap-2">{PRAZOS[tipo].map((d) => {
        const dia = prazoEm(d);
        return <button key={d} type="button" aria-pressed={previsao === dia} className={`botao flex-col gap-0 rounded-xl px-1 py-2 leading-tight ${previsao === dia ? "botao-forte" : ""}`} onClick={() => setPrevisao(dia)}>{d === 0 ? "Hoje" : d === 1 ? "1 dia" : `${d} dias`}<small className="font-normal">{dataCurta(dia)}</small></button>;
      })}</div>
      <Campo rotulo="Ou outra data"><Texto type="date" valor={previsao} mudar={setPrevisao} min={hoje()} /></Campo>
    </section>

    {comGrau && !conserto && <section className="folha grid gap-4"><h2>Grau da receita</h2>
      <FormGrau f={rx} mudar={setRx} /></section>}
    {comObs && <section className="folha"><Campo rotulo="Observações da OS"><textarea className="entrada" value={obs} onChange={(e) => setObs(e.target.value)} /></Campo></section>}
    {cadastro && <section className="folha grid gap-4"><h2>Mais dados do cliente</h2><CamposCadastro c={cadastro} mudar={setCadastro} /></section>}
    {foto && <section className="folha flex items-center gap-4"><img src={foto.url} alt="Foto escolhida" className="size-24 shrink-0 rounded-xl object-cover" />
      <div><h2>{conserto ? "Foto da peça" : "Foto do pedido"}</h2><button type="button" className="elo text-alerta" onClick={() => setFoto(null)}>Tirar foto da OS</button></div></section>}
    <div className="flex flex-wrap gap-2">
      <label className="botao">{foto ? "Trocar a foto" : conserto ? "Foto da peça" : "Foto do pedido"}<input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) setFoto({ arquivo: f, url: URL.createObjectURL(f) }); e.target.value = ""; }} /></label>
      {!comGrau && !conserto && <button type="button" className="botao" onClick={() => setComGrau(true)}>Grau da receita</button>}
      {!comObs && <button type="button" className="botao" onClick={() => setComObs(true)}>Observação</button>}
      {!cadastro && <button type="button" className="botao" onClick={() => setCadastro(cadastroVazio(usar))}>Mais dados do cliente</button>}
    </div>
    <button className="botao botao-forte mt-2 min-h-14 text-[19px]" disabled={ocupado}>{ocupado ? "Abrindo" : conserto ? "Abrir conserto" : "Abrir OS"}</button>
  </form>
  {avulso && <JanelaAvulso fechar={() => setAvulso(false)} feito={() => rota.replace("/consertos")} />}</>;
}
