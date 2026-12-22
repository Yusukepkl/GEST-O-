"use client";
import { useState } from "react";
import { Campo, Texto } from "@/components/ui";
import { sb } from "@/lib/supabase";

const ERROS: [RegExp, string][] = [
  [/invalid login/i, "E-mail ou senha não conferem."],
  [/not confirmed/i, "Confirme seu e-mail pelo link que enviamos e entre de novo."],
  [/already registered/i, "Esse e-mail já tem conta. Use Entrar."],
  [/password/i, "A senha precisa ter pelo menos 8 caracteres."],
  [/rate limit/i, "Muitas tentativas. Espere alguns minutos."],
];

export default function Entrar() {
  const [criar, setCriar] = useState(false);
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const enviar = async () => {
    if (criar && senha.length < 8) return setAviso("A senha precisa ter pelo menos 8 caracteres.");
    setOcupado(true); setAviso("");
    const r = criar
      ? await sb.auth.signUp({ email, password: senha, options: { emailRedirectTo: window.location.origin } })
      : await sb.auth.signInWithPassword({ email, password: senha });
    setOcupado(false);
    if (r.error) return setAviso(ERROS.find(([x]) => x.test(r.error!.message))?.[1] ?? "Não deu para entrar agora. Confira a internet e tente de novo.");
    if (r.data.session) { window.location.href = "/"; return; }
    setCriar(false);
    setAviso("Conta criada. Abra o e-mail de confirmação e depois entre aqui.");
  };
  return <main className="grid min-h-dvh content-center justify-items-center p-4">
    <form className="talao w-full max-w-md" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
      <div className="talao-moldura">
        <h1 className="px-4 py-5 text-[30px]">Gestão da Ótica</h1>
        <div className="talao-linha grid gap-4 bg-white p-4">
          <Campo rotulo="E-mail"><Texto type="email" autoComplete="email" required valor={email} mudar={setEmail} /></Campo>
          <Campo rotulo="Senha"><Texto type="password" autoComplete={criar ? "new-password" : "current-password"} required valor={senha} mudar={setSenha} /></Campo>
          {aviso && <p role="alert" className="font-semibold">{aviso}</p>}
          <button className="botao botao-forte" disabled={ocupado}>{criar ? "Criar conta" : "Entrar"}</button>
          <button type="button" className="elo justify-self-center" onClick={() => { setCriar(!criar); setAviso(""); }}>{criar ? "Já tenho conta" : "Criar minha conta"}</button>
        </div>
      </div>
    </form>
  </main>;
}
