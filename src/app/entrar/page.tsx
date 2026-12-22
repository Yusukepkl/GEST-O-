"use client";
import { useEffect, useState } from "react";
import { Suspenso } from "@/components/suspenso";
import { Campo, Oculos, Texto } from "@/components/ui";
import { meuAcesso, sair } from "@/lib/dados";
import { sb } from "@/lib/supabase";
import type { Acesso } from "@/lib/tipos";

const ERROS: [RegExp, string][] = [
  [/invalid login/i, "E-mail ou senha não conferem."],
  [/not confirmed/i, "Confirme seu e-mail pelo link que enviamos e entre de novo."],
  [/already registered/i, "Este e-mail já tem conta. Use outro, ou toque em Já tenho conta."],
  [/database error saving/i, "Este convite não vale mais, ou o e-mail já é de outra ótica. Fale com quem enviou o link."],
  [/sending confirmation|not authorized|email.*invalid/i, "Não deu para criar a conta agora. Avise quem fornece o sistema."],
  [/password/i, "A senha precisa ter pelo menos 8 caracteres."],
  [/rate limit/i, "Muitas tentativas. Espere alguns minutos."],
];

export default function Entrar() {
  const [convite, setConvite] = useState<string | null>(null); // "" so na instalacao nova, pelo endereco /entrar#criar
  const criar = convite !== null;
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [suspenso, setSuspenso] = useState<Acesso | null>(null);
  useEffect(() => {
    const ler = () => {
      const h = new URLSearchParams(window.location.hash.slice(1));
      if (!h.get("convite") && !h.has("criar")) return;
      setConvite(h.get("convite") ?? ""); setAviso("");
    };
    ler();
    window.addEventListener("hashchange", ler);
    return () => window.removeEventListener("hashchange", ler);
  }, []);
  const enviar = async () => {
    if (criar && senha.length < 8) return setAviso("A senha precisa ter pelo menos 8 caracteres.");
    setOcupado(true); setAviso("");
    const r = criar
      ? await sb.auth.signUp({ email, password: senha, options: { emailRedirectTo: window.location.origin, data: convite ? { convite } : undefined } })
      : await sb.auth.signInWithPassword({ email, password: senha });
    // ótica suspensa não entra: a sessão é encerrada aqui mesmo
    const acesso = r.data.session ? await meuAcesso().catch(() => null) : null;
    if (acesso && !acesso.empresa_ativa) { await sair(); setOcupado(false); setSenha(""); setConvite(null); history.replaceState(null, "", "/entrar"); setSuspenso(acesso); return; }
    setOcupado(false);
    if (r.error) return setAviso(ERROS.find(([x]) => x.test(r.error!.message))?.[1] ?? "Não deu para entrar agora. Confira a internet e tente de novo.");
    if (r.data.session) { window.location.href = "/"; return; }
    setConvite(null);
    setAviso("Conta criada. Abra o e-mail de confirmação e depois entre aqui.");
  };
  const esqueci = async () => {
    if (!email.trim()) return setAviso("Escreva seu e-mail acima e toque de novo em Esqueci a senha.");
    setOcupado(true); setAviso("");
    const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/nova-senha` });
    setOcupado(false);
    // nao diz se o e-mail tem conta
    setAviso(!error ? "Se este e-mail tiver conta, o link para criar outra senha chega em instantes. Abra neste mesmo navegador. Se não chegar, peça um convite novo a quem fornece o sistema."
      : /rate limit|security purposes/i.test(error.message) ? "Muitas tentativas. Espere alguns minutos." : "Não deu para enviar agora. Confira a internet e tente de novo.");
  };
  return <main className="grid min-h-dvh content-center justify-items-center gap-7 bg-marca p-4">
    <Oculos className="w-52" />
    {suspenso ? <Suspenso empresa={suspenso.empresa_nome} aguardando={suspenso.aguardando} contato={suspenso} voltar={() => setSuspenso(null)} /> : <form className="folha grid w-full max-w-md gap-4 rounded-[26px] p-6" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
          <h1 className="mb-1">{convite ? "Crie seu acesso" : "Gestão da Ótica"}</h1>
          {convite && <p className="-mt-2 text-tinta-2">Escolha o e-mail e a senha que você vai usar para entrar.</p>}
          <Campo rotulo="E-mail"><Texto type="email" autoComplete="email" required autoCapitalize="none" valor={email} mudar={setEmail} /></Campo>
          <Campo rotulo="Senha" dica={criar ? "Pelo menos 8 caracteres." : undefined}><Texto type="password" autoComplete={criar ? "new-password" : "current-password"} required valor={senha} mudar={setSenha} /></Campo>
          {aviso && <p role="alert" className="font-semibold">{aviso}</p>}
          <button className="botao botao-forte" disabled={ocupado}>{convite ? "Criar meu acesso" : criar ? "Criar conta" : "Entrar"}</button>
          {!criar && <button type="button" className="elo justify-self-center" disabled={ocupado} onClick={() => void esqueci()}>Esqueci a senha</button>}
          {criar && <button type="button" className="elo justify-self-center" onClick={() => { setConvite(null); setAviso(""); }}>Já tenho conta</button>}
    </form>}
  </main>;
}
