"use client";
import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FaixaAvulso } from "@/components/avulso";
import { MarcaDaOtica } from "@/components/marca";
import { JanelaEntregar } from "@/components/receber";
import { CartaoOS, Espera, Seta, erroTexto, recado, semMovimento, useDados } from "@/components/ui";
import { JanelaZap } from "@/components/zap";
import { listarOrdens, mudarStatus } from "@/lib/dados";
import { digitos, dinheiro, normalizar } from "@/lib/formato";
import { DIAS_CONSERTO, diasParado } from "@/lib/periodo";
import { ETAPA, fluxoDe, type Forma, type Ordem, type Status, type TipoOS } from "@/lib/tipos";

const COLUNAS: Record<TipoOS, Status[]> = { grau: ["aguardando", "laboratorio", "montagem", "pronto"], conserto: ["aguardando", "pronto", "entregue"] };
const ENTREGUES = 30; // as mais recentes; o resto fica em Todas as OS
/** O que o botao faz, pela etapa para onde a OS vai. */
const PASSO: Partial<Record<Status, string>> = { laboratorio: "Mandar ao laboratório", montagem: "Passar para montagem", pronto: "Marcar como pronto", entregue: "Entregar ao cliente" };
const SAI = "cubic-bezier(.23,1,.32,1)";

/** Mais urgente primeiro: conserto parado, previsao mais proxima, depois sem previsao, depois numero. */
const porUrgencia = (a: Ordem, b: Ordem) =>
  diasParado(b) - diasParado(a) || (a.previsao_entrega ?? "9999").localeCompare(b.previsao_entrega ?? "9999") || a.numero_os - b.numero_os;

const porEntrega = (a: Ordem, b: Ordem) => (b.entregue_em ?? "").localeCompare(a.entregue_em ?? "") || b.numero_os - a.numero_os;

/** Colunas por etapa: a Oficina mostra as OS de grau, Consertos mostra os consertos. */
export function Bancada({ tipo, aviso }: { tipo: TipoOS; aviso?: ReactNode }) {
  const conserto = tipo === "conserto", colunas = COLUNAS[tipo], fluxo = fluxoDe(tipo);
  const { dados: todas, erro, recarregar } = useDados(listarOrdens, "ordens", true);
  const [aba, setAba] = useState(0);
  const [busca, setBusca] = useState("");
  const [indo, setIndo] = useState<string | null>(null);
  const [entregar, setEntregar] = useState<Ordem | null>(null);
  const [zap, setZap] = useState<Ordem | null>(null);
  const trilho = useRef<HTMLDivElement>(null), abas = useRef<HTMLDivElement>(null), guia = useRef<HTMLSpanElement>(null);
  const lugares = useRef(new Map<string, number>());
  const trava = useRef(false);
  const dados = useMemo(() => todas?.filter((o) => (o.tipo === "conserto") === (tipo === "conserto")), [todas, tipo]);
  const grupos = useMemo(() => COLUNAS[tipo].map((s) => (dados ?? []).filter((o) => o.status === s).sort(s === "entregue" ? porEntrega : porUrgencia)), [dados, tipo]);

  // quem ficou na coluna desliza para o lugar novo quando um cartao sai; quem chega de outro aparelho entra subindo
  useLayoutEffect(() => {
    const novos = new Map<string, number>();
    trilho.current?.querySelectorAll<HTMLElement>("[data-os]").forEach((el) => {
      const id = el.dataset.os!, topo = el.offsetTop, antes = lugares.current.get(id);
      novos.set(id, topo);
      if (semMovimento()) return;
      if (antes === undefined && lugares.current.size) el.animate([{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }], { duration: 380, easing: SAI });
      if (antes !== undefined && antes !== topo) el.animate([{ transform: `translateY(${antes - topo}px)` }, { transform: "none" }], { duration: 380, easing: SAI });
    });
    lugares.current = novos;
  }, [grupos]);

  if (!todas || !dados) return <Espera erro={erro} tentar={recarregar} />;

  const voar = (o: Ordem, para: number) => {
    const el = trilho.current?.querySelector<HTMLElement>(`[data-os="${o.id}"]`), alvo = abas.current?.children[para]?.getBoundingClientRect();
    if (!el || !alvo?.width || semMovimento()) return;
    const r = el.getBoundingClientRect(), copia = el.cloneNode(true) as HTMLElement;
    copia.inert = true;
    Object.assign(copia.style, { position: "fixed", zIndex: "30", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, margin: "0" });
    document.body.append(copia);
    const x = alvo.left + alvo.width / 2 - r.left - r.width / 2, y = alvo.top + alvo.height / 2 - r.top - r.height / 2;
    copia.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${x}px, ${y}px) scale(.12)`, opacity: .5 }], { duration: 420, easing: "cubic-bezier(.77,0,.175,1)" }).finished.finally(() => copia.remove());
  };
  const mover = async (o: Ordem, para: Status, receber: Forma | null = null, liberar = false, volta = false) => {
    if (trava.current) return;
    trava.current = true; setIndo(o.id);
    if (!volta) voar(o, colunas.indexOf(para));
    try {
      const aviso = await mudarStatus(o.id, para, receber, liberar);
      setEntregar(null);
      await recarregar();
      const nome = o.cliente_nome.split(" ")[0];
      if (volta) recado(`${nome} voltou para ${ETAPA[para].toLowerCase()}`);
      else recado(aviso ?? (para === "entregue" ? `${nome}: entregue${receber ? `, ${dinheiro(o.saldo_restante)} recebidos` : ""}` : `${nome} em ${ETAPA[para].toLowerCase()}`), () => void mover(o, o.status, null, false, true),
        para === "pronto" && !aviso && o.telefone ? () => setZap({ ...o, status: para }) : undefined);
    } catch (e) { recado(erroTexto(e)); }
    finally { trava.current = false; setIndo(null); }
  };
  const avancar = (o: Ordem) => (o.status === "pronto" && o.saldo_restante > 0 ? setEntregar(o) : void mover(o, fluxo[fluxo.indexOf(o.status) + 1]));
  const rolou = () => {
    const t = trilho.current;
    if (!t || t.scrollWidth <= t.clientWidth) return;
    const p = t.scrollLeft / t.clientWidth;
    if (guia.current) guia.current.style.transform = `translateX(${p * 100}%)`;
    setAba(Math.round(p));
  };
  const irPara = (i: number) => trilho.current?.scrollTo({ left: i * trilho.current.clientWidth, behavior: semMovimento() ? "auto" : "smooth" });

  const atrasadas = dados.filter((o) => o.atrasada).length, aReceber = dados.reduce((s, o) => s + o.saldo_restante, 0);
  const parados = todas.filter((o) => diasParado(o) > 0).length;
  const avisoParados = `${parados} ${parados === 1 ? "conserto" : "consertos"} em Aguardando há mais de ${DIAS_CONSERTO} dias`;
  const q = normalizar(busca), qd = digitos(busca);
  const achadas = q ? todas.filter((o) => String(o.numero_os).includes(q) || normalizar(`${o.cliente_nome} ${o.nome_na_os ?? ""}`).includes(q)
    || (qd.length >= 4 && (o.telefone ?? "").includes(qd))) : [];

  return <>
    <header className="cabeca">
      <MarcaDaOtica className="mb-2 lg:hidden" />
      <div className="-mr-2 flex items-center gap-1"><h1 className="flex-1 text-[30px] min-[360px]:text-[34px]">{conserto ? "Consertos" : "Oficina"}</h1>
        {conserto ? <Link href="/os/nova?tipo=conserto" className="mr-2 inline-flex min-h-11 items-center rounded-[14px] bg-white px-4 text-[16px] font-bold whitespace-nowrap text-marca">Novo conserto</Link>
        : <><Link href="/os" className="inline-flex min-h-11 items-center px-2 text-[16px] whitespace-nowrap font-semibold text-[#d3ebe3]">Todas as OS</Link>
        <Link href="/ajustes" className="inline-flex min-h-11 items-center px-2 text-[16px] whitespace-nowrap font-semibold text-[#d3ebe3] lg:hidden">Ajustes</Link></>}</div>
      <p className="mt-1 mb-4 text-[#d3ebe3]">{atrasadas > 0 && `${atrasadas} ${atrasadas === 1 ? "atrasada" : "atrasadas"} e `}{dinheiro(aReceber)} para receber.</p>
      {conserto && <FaixaAvulso />}
      <input type="search" className="entrada border-0 lg:mb-6 lg:max-w-md" aria-label="Buscar OS" placeholder="Número, cliente ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} />
      {q ? <div className="h-5 lg:hidden" /> : <div className="relative mt-4 lg:hidden">
        <div ref={abas} role="group" aria-label="Etapas" className={`grid ${conserto ? "grid-cols-3" : "grid-cols-4"}`}>{colunas.map((s, i) => <button key={s} aria-pressed={aba === i} onClick={() => irPara(i)}
          className={`pt-1.5 pb-3.5 text-[12px] font-semibold transition-colors min-[360px]:text-[14px] ${aba === i ? "text-white" : "text-[#bfe0d5]"}`}>
          <b className="block text-[38px] leading-[1.05] font-[750] tracking-tight tabular-nums">{grupos[i].length}</b>{ETAPA[s]}</button>)}</div>
        <span ref={guia} className={`absolute bottom-0 left-0 h-[5px] ${conserto ? "w-1/3" : "w-1/4"} px-[3.5%]`}><i className="block h-full rounded-t-[5px] bg-fundo" /></span>
      </div>}
    </header>
    {aviso}
    {erro && <p className="mt-3 font-semibold text-alerta">{erro} A lista pode estar desatualizada.</p>}

    {!q && parados > 0 && (conserto ? <p className="mt-4 rounded-2xl bg-[#fbe3ec] px-4 py-3 font-semibold text-alerta">{avisoParados}.</p>
      : <Link href="/consertos" className="mt-4 flex min-h-13 items-center justify-between gap-3 rounded-2xl bg-[#fbe3ec] px-4 py-2 font-semibold text-alerta">{avisoParados}<Seta className="size-5 shrink-0" /></Link>)}

    {q ? <section aria-live="polite" className="pt-4"><p className="mb-3">{achadas.length === 1 ? "1 OS encontrada" : `${achadas.length} OS encontradas`}</p>
      <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">{achadas.map((o) => <CartaoOS key={o.id} o={o} />)}</div></section>
    : <div ref={trilho} className="trilho" onScroll={rolou}>{colunas.map((s, i) => <section key={s} aria-label={ETAPA[s]}>
        <h2 className="mb-3 hidden justify-between px-1.5 lg:flex"><span>{ETAPA[s]}</span><span className="tabular-nums">{grupos[i].length}</span></h2>
        <div className="grid gap-2.5">{grupos[i].slice(0, s === "entregue" ? ENTREGUES : undefined).map((o) => <CartaoOS key={o.id} o={o} semTipo avancar={s !== "entregue" ? { nome: PASSO[fluxo[fluxo.indexOf(s) + 1]]!, ocupado: indo !== null, fazer: () => avancar(o) } : undefined} />)}</div>
        {s === "entregue" && grupos[i].length > ENTREGUES && <Link href="/os" className="elo mx-1.5 mt-2">Ver os mais antigos em Todas as OS</Link>}
        {!grupos[i].length && <p className="px-5 py-8 text-center text-tinta-2">{dados.length ? "Nada aqui agora." : conserto ? "Nenhum conserto ainda. Toque em Novo conserto para abrir o primeiro." : "Nenhuma OS ainda. Toque em Nova OS para abrir a primeira, ou importe seus dados em Ajustes."}</p>}
      </section>)}</div>}
    {zap && <JanelaZap o={zap} fechar={() => setZap(null)} />}
    {entregar && <JanelaEntregar resta={entregar.saldo_restante} ocupado={indo !== null} fechar={() => setEntregar(null)} receber={(f) => void mover(entregar, "entregue", f)} liberar={() => void mover(entregar, "entregue", null, true)} />}
  </>;
}
