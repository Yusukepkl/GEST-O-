"use client";
import { useState } from "react";
import { usePerfil } from "@/components/casca";
import { Campo, Espera, Janela, Texto, useAcao, useDados } from "@/components/ui";
import { cadastrarEmpresa, listarEmpresas, obterContato, salvarContato, salvarEmpresa } from "@/lib/dados";
import { data, hoje, normalizarTelefone, telefone, telefoneValido } from "@/lib/formato";
import type { Contato, Empresa } from "@/lib/tipos";
import { linkWhatsApp } from "@/lib/whatsapp";

const convite = (e: Empresa) =>
  `Olá${e.responsavel ? `, ${e.responsavel}` : ""}! O sistema da ${e.nome} está pronto. Abra ${window.location.origin}/entrar, toque em Criar minha conta e use o e-mail ${e.email}. A senha é você quem escolhe.`;
const situacao = (e: Empresa) =>
  !e.ativa ? `Suspensa em ${data(e.suspensa_em && hoje(new Date(e.suspensa_em)))}` : e.principal ? "Sua ótica" : e.tem_conta ? "Acesso liberado" : "Ainda não criou a senha";

/** Cadastro e acesso das oticas. Os clientes e o caixa delas nao aparecem aqui. */
export default function Oticas() {
  const { admin } = usePerfil();
  const { dados, erro, recarregar } = useDados(async () => (admin ? { oticas: await listarEmpresas(), contato: await obterContato() } : null), "oticas");
  const [aberta, setAberta] = useState<Empresa | "nova" | null>(null);
  const [suspender, setSuspender] = useState<Empresa | null>(null);
  const { ocupado, fazer } = useAcao();
  if (!admin) return <p className="folha mx-auto max-w-3xl">Esta parte é só do dono do sistema.</p>;
  if (!dados) return <Espera erro={erro} tentar={recarregar} />;

  const suspensas = dados.oticas.filter((e) => !e.ativa).length, ativas = dados.oticas.length - suspensas;
  const acesso = (e: Empresa, ativa: boolean) => fazer(async () => { await salvarEmpresa(e.id, { ativa }); setSuspender(null); await recarregar(); },
    ativa ? `${e.nome} pode entrar de novo.` : `${e.nome} está sem acesso.`);

  return <div className="mx-auto grid max-w-3xl gap-4">
    <div className="flex items-end justify-between gap-3">
      <div><h1>Óticas</h1><p className="text-tinta-2">{ativas} {ativas === 1 ? "ativa" : "ativas"}{suspensas > 0 && `, ${suspensas} ${suspensas === 1 ? "suspensa" : "suspensas"}`}</p></div>
      <button className="botao botao-forte shrink-0" onClick={() => setAberta("nova")}>Nova ótica</button>
    </div>
    <ul className="grid gap-3">
      {dados.oticas.map((e) => <li key={e.id} className="folha grid gap-2">
        <div className="min-w-0">
          <strong className="block text-[20px] leading-tight font-bold tracking-tight break-words">{e.nome}</strong>
          <span className={`font-semibold ${e.ativa ? "text-marca" : "text-alerta"}`}>{situacao(e)}</span>
          {(e.responsavel || e.telefone) && <span className="block text-tinta-2">{[e.responsavel, telefone(e.telefone)].filter(Boolean).join(", ")}</span>}
          {e.email && <span className="block text-tinta-2 [overflow-wrap:anywhere]">{e.email}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          {!e.principal && (e.ativa
            ? <button className="elo text-alerta" disabled={ocupado} onClick={() => setSuspender(e)}>Retirar acesso</button>
            : <button className="botao botao-forte" disabled={ocupado} onClick={() => acesso(e, true)}>Liberar acesso</button>)}
          <button className="elo" onClick={() => setAberta(e)}>Editar</button>
          {!e.principal && e.ativa && !e.tem_conta && e.telefone && <a className="elo" target="_blank" rel="noopener noreferrer" href={linkWhatsApp(e.telefone, convite(e))}>Enviar convite</a>}
        </div>
      </li>)}
    </ul>
    <FormContato contato={dados.contato} />
    {aberta && <FormOtica otica={aberta === "nova" ? null : aberta} fechar={() => setAberta(null)} pronto={recarregar} />}
    {suspender && <Janela titulo={`Retirar o acesso da ${suspender.nome}?`} fechar={() => setSuspender(null)}>
      <div className="grid gap-4"><p>A ótica para de usar o sistema na hora, mesmo que esteja com o site aberto. Nada é apagado: ao liberar, tudo volta como estava.</p>
        <button className="botao botao-perigo" disabled={ocupado} onClick={() => acesso(suspender, false)}>Retirar acesso</button></div>
    </Janela>}
  </div>;
}

function FormOtica({ otica, fechar, pronto }: { otica: Empresa | null; fechar: () => void; pronto: () => Promise<void> }) {
  const [f, setF] = useState({ nome: otica?.nome ?? "", responsavel: otica?.responsavel ?? "", telefone: telefone(otica?.telefone), email: otica?.email ?? "" });
  const [aviso, setAviso] = useState("");
  const { ocupado, fazer } = useAcao();
  const fixo = !!otica && (otica.principal || otica.tem_conta);
  const enviar = async () => {
    if (f.telefone && !telefoneValido(f.telefone)) return setAviso("O telefone precisa do DDD e ter 10 ou 11 números.");
    setAviso("");
    const dados = { nome: f.nome, responsavel: f.responsavel, telefone: normalizarTelefone(f.telefone) || null };
    const deu = await fazer(async () => {
      try { await (otica ? salvarEmpresa(otica.id, fixo ? dados : { ...dados, email: f.email }) : cadastrarEmpresa({ ...dados, email: f.email })); }
      catch (e) { setAviso(e instanceof Error ? e.message : ""); throw e; }
      await pronto();
    }, otica ? "Cadastro salvo." : "Ótica cadastrada.");
    if (deu) fechar();
  };
  return <Janela titulo={otica ? "Editar ótica" : "Nova ótica"} fechar={fechar}>
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
      <Campo rotulo="Nome da ótica"><Texto required valor={f.nome} mudar={(nome) => setF({ ...f, nome })} /></Campo>
      <Campo rotulo="Responsável"><Texto autoComplete="off" valor={f.responsavel} mudar={(responsavel) => setF({ ...f, responsavel })} /></Campo>
      <Campo rotulo="WhatsApp"><Texto type="tel" autoComplete="off" valor={f.telefone} mudar={(telefone) => setF({ ...f, telefone })} /></Campo>
      {!fixo && <Campo rotulo="E-mail de entrada" dica="Só este e-mail consegue criar a conta da ótica."><Texto type="email" autoComplete="off" autoCapitalize="none" required valor={f.email} mudar={(email) => setF({ ...f, email })} /></Campo>}
      {aviso && <p role="alert" className="font-semibold text-alerta">{aviso}</p>}
      <button className="botao botao-forte" disabled={ocupado}>{otica ? "Salvar" : "Cadastrar ótica"}</button>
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
    <div><h2>Seu contato</h2><p className="text-tinta-2">Aparece para a ótica que estiver sem acesso.</p></div>
    <Campo rotulo="Seu nome"><Texto autoComplete="name" valor={nome} mudar={setNome} /></Campo>
    <Campo rotulo="Seu WhatsApp"><Texto type="tel" autoComplete="tel" valor={tel} mudar={setTel} /></Campo>
    {aviso && <p role="alert" className="font-semibold text-alerta">{aviso}</p>}
    <button className="botao botao-forte" disabled={ocupado}>Salvar contato</button>
  </form>;
}
