"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FormGrau, lerFormGrau, type GrauEscrito } from "@/components/grau";
import { EditorItens, itemVazio, lerItens, somaItens } from "@/components/itens";
import { EscolhaForma } from "@/components/receber";
import { Campo, Texto, recado, useAcao } from "@/components/ui";
import { abrirOS, anexar, buscarCliente, proximoNumero } from "@/lib/dados";
import { reduzirFoto } from "@/lib/foto";
import { digitos, escreverValor, hoje, lerValor, resumoGrau, telefone, telefoneValido } from "@/lib/formato";
import type { Cliente, Forma } from "@/lib/tipos";

export default function NovaOS() {
  const rota = useRouter();
  const { ocupado, fazer } = useAcao();
  const [numero, setNumero] = useState("");
  const [tel, setTel] = useState("");
  const [nomeContato, setNomeContato] = useState("");
  const [nomeReceita, setNomeReceita] = useState("");
  const [achado, setAchado] = useState<Cliente | null>(null);
  const [outro, setOutro] = useState(false);
  const [abertura, setAbertura] = useState(hoje());
  const [previsao, setPrevisao] = useState("");
  const [itens, setItens] = useState([itemVazio()]);
  const [total, setTotal] = useState<string | null>(null); // null: acompanha a soma dos itens
  const [sinal, setSinal] = useState("");
  const [forma, setForma] = useState<Forma>("pix");
  const [obs, setObs] = useState("");
  const [comGrau, setComGrau] = useState(false);
  const [rx, setRx] = useState<GrauEscrito>({});
  const [foto, setFoto] = useState<File | null>(null);
  const valorTotal = total ?? escreverValor(somaItens(itens));

  useEffect(() => { proximoNumero().then((n) => setNumero((x) => x || String(n)), () => {}); }, []);
  useEffect(() => {
    if (digitos(tel).length < 10 && nomeContato.trim().length < 4 && nomeReceita.trim().length < 4) { setAchado(null); return; }
    let vale = true;
    const t = setTimeout(() => buscarCliente(tel, nomeReceita, nomeContato).then((c) => vale && setAchado(c), () => {}), 400);
    return () => { vale = false; clearTimeout(t); };
  }, [tel, nomeReceita, nomeContato]);

  const salvar = () => fazer(async () => {
    if (!nomeContato.trim() && !nomeReceita.trim()) throw new Error("Informe o nome do cliente.");
    if (tel.trim() && !telefoneValido(tel)) throw new Error("Confira o telefone: precisa do DDD.");
    if (!previsao) throw new Error("Informe a previsão de entrega.");
    const valor = lerValor(valorTotal);
    if (valor === null) throw new Error("Informe o valor total. Se ainda não sabe, coloque 0.");
    const s = lerValor(sinal) ?? 0;
    if (s > valor) throw new Error("O sinal não pode ser maior que o valor total.");
    const id = await abrirOS({
      numero_os: numero || null, cliente_id: achado && !outro ? achado.id : null, criar_novo: outro || !achado,
      telefone: tel, nome_contato: nomeContato, nome_receita: nomeReceita, aberta_em: abertura, previsao_entrega: previsao,
      valor_total: valor, observacoes: obs, itens: lerItens(itens), receita: comGrau ? lerFormGrau(rx) : null, sinal: s ? { valor: s, forma } : null,
    });
    let aviso = "OS aberta.";
    if (foto) await reduzirFoto(foto).then((b) => anexar(id, b, "pedido")).catch(() => { aviso = "OS aberta, mas a foto não subiu. Anexe de novo por aqui."; });
    recado(aviso);
    rota.replace(`/os/${id}`);
  });

  return <form className="mx-auto grid max-w-3xl gap-4" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
    <div className="flex items-center justify-between"><h1>Nova OS</h1><button type="button" className="elo" onClick={() => rota.back()}>Cancelar</button></div>

    <section className="folha grid gap-4 border-t-3 border-numero">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Campo rotulo="Número"><Texto className="entrada numero" inputMode="numeric" pattern="[0-9]*" valor={numero} mudar={setNumero} /></Campo>
        <Campo rotulo="Aberta em"><Texto type="date" valor={abertura} mudar={setAbertura} required /></Campo>
        <Campo rotulo="Previsão de entrega"><Texto type="date" valor={previsao} mudar={setPrevisao} min={abertura} required /></Campo>
      </div>
    </section>

    <section className="folha grid gap-4"><h2>Cliente</h2>
      <Campo rotulo="Telefone com DDD"><Texto type="tel" autoComplete="off" valor={tel} mudar={setTel} placeholder="(21) 98888-7777" /></Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Nome escrito na OS"><Texto autoComplete="off" valor={nomeContato} mudar={setNomeContato} /></Campo>
        <Campo rotulo="Nome na receita" dica="Se tiver receita, este é o nome do cadastro."><Texto autoComplete="off" valor={nomeReceita} mudar={setNomeReceita} /></Campo>
      </div>
      {achado && <div className="rounded border-2 border-caneta p-3" aria-live="polite">
        <strong className="block text-[19px]">{achado.nome}</strong>
        <span className="block">{[telefone(achado.telefone), `${achado.qtd_os} OS`].filter(Boolean).join(", ")}</span>
        {achado.ultimo_grau && <span className="block text-tinta-2">{resumoGrau(achado.ultimo_grau)}</span>}
        <label className="mt-2 flex min-h-11 items-center gap-3"><input type="checkbox" className="size-6 accent-caneta" checked={outro} onChange={(e) => setOutro(e.target.checked)} />É outra pessoa, criar cadastro novo</label>
      </div>}
    </section>

    <section className="folha grid gap-4"><h2>Serviços e valor</h2>
      <EditorItens itens={itens} mudar={setItens} />
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Valor total (R$)"><Texto inputMode="decimal" valor={valorTotal} mudar={setTotal} placeholder="0,00" /></Campo>
        <Campo rotulo="Sinal (R$)"><Texto inputMode="decimal" valor={sinal} mudar={setSinal} placeholder="0,00" /></Campo>
      </div>
      {!!lerValor(sinal) && <EscolhaForma forma={forma} mudar={setForma} />}
    </section>

    <section className="folha grid gap-3"><h2>Receita</h2>
      {comGrau ? <FormGrau f={rx} mudar={setRx} /> : <button type="button" className="botao justify-self-start" onClick={() => setComGrau(true)}>Anotar os graus</button>}
    </section>

    <section className="folha grid gap-4"><h2>Foto e observações</h2>
      <label className="botao justify-self-start">{foto ? "Trocar foto do pedido" : "Tirar foto do pedido"}
        <input type="file" accept="image/*" className="sr-only" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} /></label>
      {foto && <span>Foto escolhida. Ela sobe junto com a OS.</span>}
      <Campo rotulo="Observações"><textarea className="entrada" value={obs} onChange={(e) => setObs(e.target.value)} /></Campo>
    </section>
    <button className="botao botao-forte min-h-14 text-[19px]" disabled={ocupado}>{ocupado ? "Abrindo OS" : "Abrir OS"}</button>
  </form>;
}
