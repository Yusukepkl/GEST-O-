"use client";
import Link from "next/link";
import { useState } from "react";
import { definirMensalidade, desfazerMensalidade, listarMensalidades, pagarMensalidade } from "@/lib/dados";
import { data, dinheiro, escreverValor, hoje, lerValor, telefone } from "@/lib/formato";
import { AVISAR_ANTES, mensagemMensalidade, nomeMes, prazoMensalidade, resumoMensalidades, situacaoMensalidade } from "@/lib/mensalidade";
import { FORMA, type Empresa, type Forma, type Mensalidade } from "@/lib/tipos";
import { linkWhatsApp } from "@/lib/whatsapp";
import { EscolhaForma } from "./receber";
import { Campo, Janela, Seta, Texto, Valor, recado, useAcao, useDados } from "./ui";

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

let ultimas: Mensalidade[] | null = null; // voltar para a Oficina ja mostra o aviso, sem empurrar a lista depois
const buscar = async () => (ultimas = await listarMensalidades());

/** Na Oficina, so para o dono do sistema e so quando ha o que resolver; quem ja esta sem acesso nao conta. Se a busca falhar, a Oficina segue normal. */
export function AvisoMensalidades() {
  const { dados: novas } = useDados(buscar, "aviso-mensalidades");
  const dados = novas ?? ultimas;
  const conta = (s: string) => dados?.filter((m) => !m.suspensa && situacaoMensalidade(m) === s).length ?? 0;
  const atrasadas = conta("atrasada"), vencem = conta("vence");
  if (!atrasadas && !vencem) return null;
  return <Link href="/oticas" className="folha mt-4 flex items-center justify-between gap-3 py-3.5 transition-transform active:scale-[.98]">
    <span><strong className={`block ${atrasadas ? "text-alerta" : "text-marca"}`}>{atrasadas ? `${atrasadas} ${atrasadas === 1 ? "ótica com mensalidade atrasada" : "óticas com mensalidade atrasada"}`
      : `${vencem} ${vencem === 1 ? "mensalidade vence" : "mensalidades vencem"} em até ${AVISAR_ANTES} dias`}</strong>
      <span className="text-tinta-2">{atrasadas > 0 && vencem > 0 ? `Mais ${vencem} ${vencem === 1 ? "vence" : "vencem"} em até ${AVISAR_ANTES} dias.` : "Ver em Óticas"}</span></span>
    <Seta className="size-6 shrink-0 text-marca" /></Link>;
}

/** Quanto entrou no mes, dentro da faixa verde. */
export function ResumoMensalidades({ lista }: { lista: Mensalidade[] }) {
  const { recebido, atrasado, aVencer } = resumoMensalidades(lista), total = recebido + atrasado + aVencer;
  return <div className="mt-4">
    <p className="text-[#d3ebe3]">Mensalidades recebidas em {nomeMes(hoje())}</p>
    <Valor valor={recebido} className="mt-1 text-[clamp(38px,11vw,54px)] leading-none font-[750] tracking-[-.04em] tabular-nums" />
    {total > 0 && <div aria-hidden="true" className="mt-4 h-2.5 overflow-hidden rounded-full bg-marca-2"><i className="block h-full origin-left rounded-full bg-[#c9efe2] transition-transform duration-500 ease-(--sai)" style={{ transform: `scaleX(${recebido / total})` }} /></div>}
    <p className="mt-2.5 text-[#d3ebe3]">{atrasado > 0 && <><b className="text-white">{dinheiro(atrasado)} em atraso</b>{aVencer > 0 && " e "}</>}{aVencer > 0 && `${dinheiro(aVencer)} a vencer neste mês`}{!atrasado && !aVencer && "Nada em aberto neste mês"}.</p>
  </div>;
}

export function JanelaPagar({ otica, m, fechar, pronto }: { otica: Empresa; m: Mensalidade; fechar: () => void; pronto: () => Promise<void> }) {
  const [valor, setValor] = useState(escreverValor(m.valor));
  const [forma, setForma] = useState<Forma>("pix");
  const [dia, setDia] = useState(hoje());
  const [aviso, setAviso] = useState("");
  const { ocupado, fazer } = useAcao();
  const mes = nomeMes(m.competencia!);
  const salvar = async () => {
    const v = lerValor(valor);
    if (!v) return setAviso("Informe o valor recebido.");
    setAviso("");
    let id = "";
    if (!(await fazer(async () => { id = await pagarMensalidade(otica.id, m.competencia!, v, forma, dia); await pronto(); }))) return;
    fechar();
    recado(`${maiuscula(mes)} pago: ${otica.nome}`, () => void fazer(async () => { await desfazerMensalidade(id); await pronto(); }, "Pagamento desfeito."));
  };
  return <Janela titulo={`Mensalidade de ${mes}`} fechar={fechar}>
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
      <p>{otica.nome}. {prazoMensalidade(m)}.{m.vencidas > 1 && " O pagamento entra no mês mais antigo."}</p>
      <Campo rotulo="Valor recebido (R$)"><Texto name="valor" autoComplete="off" inputMode="decimal" aria-invalid={!!aviso} valor={valor} mudar={setValor} /></Campo>
      {aviso && <p role="alert" className="-mt-2 font-semibold text-alerta">{aviso}</p>}
      <EscolhaForma forma={forma} mudar={setForma} />
      <Campo rotulo="Data do pagamento"><Texto type="date" valor={dia} mudar={setDia} max={hoje()} required /></Campo>
      <button className="botao botao-forte min-h-14" disabled={ocupado}>Marcar como pago</button>
    </form>
  </Janela>;
}

/** Mensagem pronta e editavel; quem envia e o dono, no WhatsApp dele. */
export function JanelaCobrar({ otica, m, fechar }: { otica: Empresa; m: Mensalidade; fechar: () => void }) {
  const [texto, setTexto] = useState(() => mensagemMensalidade(otica, m));
  const copiar = async () => { try { await navigator.clipboard.writeText(texto); recado("Mensagem copiada"); } catch { recado("O navegador não deixou copiar."); } };
  return <Janela titulo={`Mensagem para ${otica.nome}`} fechar={fechar}><div className="grid gap-4">
    <textarea className="entrada min-h-44" aria-label="Texto da mensagem" value={texto} onChange={(e) => setTexto(e.target.value)} />
    {otica.telefone ? <a className="botao botao-forte" target="_blank" rel="noopener noreferrer" href={linkWhatsApp(otica.telefone, texto)} onClick={fechar}>Abrir conversa com {telefone(otica.telefone)}</a>
      : <p>Esta ótica está sem WhatsApp no cadastro. Coloque o número em Editar ou copie a mensagem.</p>}
    <button className={otica.telefone ? "botao" : "botao botao-forte"} onClick={() => void copiar()}>Copiar mensagem</button>
  </div></Janela>;
}

/** Valor, vencimento e o que ja foi pago. */
export function JanelaMensalidade({ otica, m, fechar, pronto }: { otica: Empresa; m?: Mensalidade; fechar: () => void; pronto: () => Promise<void> }) {
  const cobrada = !!m?.valor;
  const [valor, setValor] = useState(escreverValor(m?.valor));
  const [dia, setDia] = useState(String(m?.dia ?? ""));
  const [primeiro, setPrimeiro] = useState("");
  const [parar, setParar] = useState(false);
  const [desfazer, setDesfazer] = useState("");
  const [aviso, setAviso] = useState("");
  const { ocupado, fazer } = useAcao();
  const salvar = async () => {
    const v = lerValor(valor), d = cobrada ? Number(dia) : Number(primeiro.slice(8, 10));
    if (!v) return setAviso("Informe o valor da mensalidade.");
    setAviso("");
    if (await fazer(async () => { await definirMensalidade(otica.id, v, d, cobrada ? null : primeiro); await pronto(); }, "Mensalidade salva.")) fechar();
  };
  return <Janela titulo={`Mensalidade da ${otica.nome}`} fechar={fechar}><div className="grid gap-6">
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
      <Campo rotulo="Valor por mês (R$)"><Texto name="valor" autoComplete="off" inputMode="decimal" required aria-invalid={!!aviso} valor={valor} mudar={setValor} /></Campo>
      {aviso && <p role="alert" className="-mt-2 font-semibold text-alerta">{aviso}</p>}
      {cobrada ? <Campo rotulo="Dia do vencimento" dica="Em mês mais curto, vale o último dia."><Texto type="number" inputMode="numeric" min={1} max={31} required valor={dia} mudar={setDia} /></Campo>
        : <Campo rotulo="Primeiro vencimento" dica="Depois vence todo mês no mesmo dia."><Texto type="date" required valor={primeiro} mudar={setPrimeiro} /></Campo>}
      <button className="botao botao-forte" disabled={ocupado}>Salvar</button>
    </form>
    {!!m?.pagas.length && <section><h3 className="mb-1 text-[18px]">Já pagou</h3>
      {m.pagas.map((p) => <div key={p.id} className="flex items-center justify-between gap-3 border-t border-linha py-2">
        <span className="min-w-0"><strong className="block">{maiuscula(nomeMes(p.competencia))}</strong><span className="text-tinta-2">{dinheiro(p.valor)}, {FORMA[p.forma]}, {data(p.pago_em)}</span></span>
        {desfazer === p.id ? <button className="botao botao-perigo min-h-11 shrink-0 px-3" disabled={ocupado} onClick={() => fazer(async () => { await desfazerMensalidade(p.id); setDesfazer(""); await pronto(); }, "Pagamento desfeito.")}>Confirmar</button>
          : <button className="elo shrink-0" disabled={ocupado} aria-label={`Desfazer o pagamento de ${nomeMes(p.competencia)}`} onClick={() => setDesfazer(p.id)}>Desfazer</button>}</div>)}
    </section>}
    {cobrada && (parar ? <div className="grid gap-3"><p>A ótica continua com acesso e sai da lista de cobrança. O que ela já pagou fica guardado.</p>
      <button className="botao botao-perigo" disabled={ocupado} onClick={async () => { if (await fazer(async () => { await definirMensalidade(otica.id, null, null); await pronto(); }, "Cobrança parada.")) fechar(); }}>Parar de cobrar</button></div>
      : <button className="elo justify-self-start text-alerta" onClick={() => setParar(true)}>Parar de cobrar esta ótica</button>)}
  </div></Janela>;
}
