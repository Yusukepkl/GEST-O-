"use client";
import { useState } from "react";
import { usePerfil } from "@/components/casca";
import { Campo, Espera, Janela, Texto, recado, useAcao, useDados } from "@/components/ui";
import { cadastrarEmpresa, cancelarConvite, criarConvite, listarEmpresas, obterContato, salvarContato, salvarEmpresa } from "@/lib/dados";
import { data, hoje, normalizarTelefone, telefone, telefoneValido } from "@/lib/formato";
import type { Contato, Empresa } from "@/lib/tipos";
import { linkWhatsApp } from "@/lib/whatsapp";

type Convidada = Pick<Empresa, "id" | "nome" | "responsavel" | "telefone" | "tem_conta">;
const mensagem = (e: Convidada, link: string) =>
  `Olá${e.responsavel ? `, ${e.responsavel}` : ""}! ${e.tem_conta ? `Para cadastrar uma senha nova no sistema da ${e.nome}, toque no link` : `Este é o convite da ${e.nome} para o sistema. Toque no link e cadastre seu e-mail e sua senha`}: ${link} (vale por 7 dias e uma vez só). Depois me avise para eu liberar o acesso.`;
const dia = (iso: string) => data(hoje(new Date(iso)));
const espera = (e: Empresa) => e.tem_conta && !e.ativa && !e.suspensa_em;
const situacao = (e: Empresa) => e.principal ? "Sua ótica" : espera(e) ? "Esperando sua autorização" : e.ativa ? "Acesso liberado"
  : e.suspensa_em ? `Acesso retirado em ${dia(e.suspensa_em)}` : e.convite_vence_em ? `Convite aberto até ${dia(e.convite_vence_em)}` : "Sem convite aberto";

/** Cadastro e acesso das oticas. Os clientes e o caixa delas nao aparecem aqui. */
export default function Oticas() {
  const { admin } = usePerfil();
  const { dados, erro, recarregar } = useDados(async () => (admin ? { oticas: await listarEmpresas(), contato: await obterContato() } : null), "oticas");
  const [aberta, setAberta] = useState<Empresa | "nova" | null>(null);
  const [suspender, setSuspender] = useState<Empresa | null>(null);
  const [convidar, setConvidar] = useState<Convidada | null>(null);
  const { ocupado, fazer } = useAcao();
  if (!admin) return <p className="folha mx-auto max-w-3xl">Esta parte é só do dono do sistema.</p>;
  if (!dados) return <Espera erro={erro} tentar={recarregar} />;

  const resumo = ([[(e) => e.ativa, "ativa", "ativas"], [espera, "esperando autorização", "esperando autorização"], [(e) => !!e.suspensa_em, "sem acesso", "sem acesso"]] as [(e: Empresa) => boolean, string, string][])
    .map(([f, um, varias]) => { const n = dados.oticas.filter(f).length; return n > 0 && `${n} ${n === 1 ? um : varias}`; }).filter(Boolean).join(", ");
  const lista = [...dados.oticas].sort((a, b) => Number(espera(b)) - Number(espera(a)));
  const acesso = (e: Empresa, ativa: boolean) => fazer(async () => { await salvarEmpresa(e.id, { ativa }); setSuspender(null); await recarregar(); },
    ativa ? `${e.nome} já pode entrar.` : `${e.nome} está sem acesso.`);

  return <div className="mx-auto grid max-w-3xl gap-4">
    <div className="flex items-end justify-between gap-3">
      <div><h1>Óticas</h1><p className="text-tinta-2">{resumo}</p></div>
      <button className="botao botao-forte shrink-0" onClick={() => setAberta("nova")}>Nova ótica</button>
    </div>
    <ul className="grid gap-3">
      {lista.map((e) => <li key={e.id} className="folha grid gap-2">
        <div className="min-w-0">
          <strong className="block text-[20px] leading-tight font-bold tracking-tight break-words">{e.nome}</strong>
          <span className={`font-semibold ${e.suspensa_em || espera(e) ? "text-alerta" : "text-marca"}`}>{situacao(e)}</span>
          {(e.responsavel || e.telefone) && <span className="block text-tinta-2">{[e.responsavel, telefone(e.telefone)].filter(Boolean).join(", ")}</span>}
          {e.email && <span className="block text-tinta-2 [overflow-wrap:anywhere]">{e.email}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          {!e.principal && (e.ativa ? <button className="elo text-alerta" disabled={ocupado} onClick={() => setSuspender(e)}>Retirar acesso</button>
            : e.tem_conta && <button className={`botao botao-forte ${espera(e) ? "w-full" : ""}`} disabled={ocupado} onClick={() => acesso(e, true)}>{espera(e) ? "Autorizar acesso" : "Liberar acesso"}</button>)}
          {!e.principal && !e.tem_conta && <button className="botao botao-forte" onClick={() => setConvidar(e)}>{e.convite_vence_em ? "Mandar outro convite" : "Enviar convite"}</button>}
          {e.convite_vence_em && <button className="elo text-alerta" disabled={ocupado} onClick={() => fazer(async () => { await cancelarConvite(e.id); await recarregar(); }, "Convite cancelado.")}>Cancelar convite</button>}
          <button className="elo" onClick={() => setAberta(e)}>Editar</button>
          {!e.principal && e.tem_conta && !e.suspensa_em && <button className="elo" onClick={() => setConvidar(e)}>Esqueceu a senha</button>}
        </div>
      </li>)}
    </ul>
    <FormContato contato={dados.contato} />
    {aberta && <FormOtica otica={aberta === "nova" ? null : aberta} fechar={() => setAberta(null)} pronto={recarregar} convidar={setConvidar} />}
    {convidar && <JanelaConvite otica={convidar} fechar={() => { setConvidar(null); void recarregar(); }} />}
    {suspender && <Janela titulo={`Retirar o acesso da ${suspender.nome}?`} fechar={() => setSuspender(null)}>
      <div className="grid gap-4"><p>A ótica para de usar o sistema na hora, mesmo que esteja com o site aberto. Os clientes, as OS, o caixa e as fotos ficam guardados. Quando você liberar, ela entra com a mesma senha e tudo volta como estava.</p>
        <button className="botao botao-perigo" disabled={ocupado} onClick={() => acesso(suspender, false)}>Retirar acesso</button></div>
    </Janela>}
  </div>;
}

/** Cria o link e manda pelo WhatsApp do proprio dono; quem recebe escolhe a senha. */
function JanelaConvite({ otica, fechar }: { otica: Convidada; fechar: () => void }) {
  const [link, setLink] = useState("");
  const { ocupado, fazer } = useAcao();
  const texto = mensagem(otica, link);
  const copiar = async () => { try { await navigator.clipboard.writeText(texto); recado("Mensagem copiada"); } catch { recado("O navegador não deixou copiar."); } };
  return <Janela titulo={otica.tem_conta ? "Senha nova" : "Convite"} fechar={fechar}><div className="grid gap-4">
    {!link ? <><p>{otica.tem_conta ? `O login atual da ${otica.nome} para de valer agora. A pessoa cadastra outro pelo link e você autoriza de novo. As OS, os clientes e o caixa ficam guardados.`
      : `Crie o link e mande para a ${otica.nome}. A pessoa cadastra o e-mail e a senha, e só entra depois que você autorizar.`}</p>
      <button className={`botao ${otica.tem_conta ? "botao-perigo" : "botao-forte"}`} disabled={ocupado} onClick={() => fazer(async () => setLink(await criarConvite(otica.id)))}>{otica.tem_conta ? "Cancelar o login e criar o link" : "Criar o link"}</button></>
    : <><p className="rounded-xl bg-claro p-3.5 [overflow-wrap:anywhere]">{texto}</p>
      {otica.telefone && <a className="botao botao-forte" target="_blank" rel="noopener noreferrer" href={linkWhatsApp(otica.telefone, texto)}>Mandar para {telefone(otica.telefone)}</a>}
      <button className={otica.telefone ? "botao" : "botao botao-forte"} onClick={() => void copiar()}>Copiar mensagem</button></>}
  </div></Janela>;
}

function FormOtica({ otica, fechar, pronto, convidar }: { otica: Empresa | null; fechar: () => void; pronto: () => Promise<void>; convidar: (e: Convidada) => void }) {
  const [f, setF] = useState({ nome: otica?.nome ?? "", responsavel: otica?.responsavel ?? "", telefone: telefone(otica?.telefone) });
  const [aviso, setAviso] = useState("");
  const { ocupado, fazer } = useAcao();
  const enviar = async () => {
    if (f.telefone && !telefoneValido(f.telefone)) return setAviso("O telefone precisa do DDD e ter 10 ou 11 números.");
    setAviso("");
    const dados = { nome: f.nome, responsavel: f.responsavel, telefone: normalizarTelefone(f.telefone) || null };
    let nova = "";
    const deu = await fazer(async () => {
      try { if (otica) await salvarEmpresa(otica.id, dados); else nova = await cadastrarEmpresa(dados); }
      catch (e) { setAviso(e instanceof Error ? e.message : ""); throw e; }
      await pronto();
    }, otica ? "Cadastro salvo." : "Ótica cadastrada.");
    if (!deu) return;
    fechar();
    if (nova) convidar({ ...dados, id: nova, tem_conta: false });
  };
  return <Janela titulo={otica ? "Editar ótica" : "Nova ótica"} fechar={fechar}>
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
      <Campo rotulo="Nome da ótica"><Texto required valor={f.nome} mudar={(nome) => setF({ ...f, nome })} /></Campo>
      <Campo rotulo="Responsável"><Texto autoComplete="off" valor={f.responsavel} mudar={(responsavel) => setF({ ...f, responsavel })} /></Campo>
      <Campo rotulo="WhatsApp"><Texto type="tel" autoComplete="off" valor={f.telefone} mudar={(telefone) => setF({ ...f, telefone })} /></Campo>
      {aviso && <p role="alert" className="font-semibold text-alerta">{aviso}</p>}
      <button className="botao botao-forte" disabled={ocupado}>{otica ? "Salvar" : "Salvar e criar convite"}</button>
    </form>
  </Janela>;
}

function FormContato({ contato }: { contato: Contato }) {
  const [nome, setNome] = useState(contato.contato_nome);
  const [tel, setTel] = useState(telefone(contato.contato_telefone));
  const [aviso, setAviso] = useState("");
  const { ocupado, fazer } = useAcao();
  const enviar = () => {
    if (tel && !telefoneValido(tel)) return setAviso("O telefone precisa do DDD e ter 10 ou 11 números.");
    setAviso("");
    void fazer(() => salvarContato({ contato_nome: nome.trim(), contato_telefone: normalizarTelefone(tel) || null }), "Contato salvo.");
  };
  return <form className="folha grid gap-4" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
    <div><h2>Seu contato</h2><p className="text-tinta-2">Aparece para quem está esperando autorização ou sem acesso.</p></div>
    <Campo rotulo="Seu nome"><Texto autoComplete="name" valor={nome} mudar={setNome} /></Campo>
    <Campo rotulo="Seu WhatsApp"><Texto type="tel" autoComplete="tel" valor={tel} mudar={setTel} /></Campo>
    {aviso && <p role="alert" className="font-semibold text-alerta">{aviso}</p>}
    <button className="botao botao-forte" disabled={ocupado}>Salvar contato</button>
  </form>;
}
