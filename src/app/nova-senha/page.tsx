"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Campo, Oculos, Texto } from "@/components/ui";
import { sb } from "@/lib/supabase";

/** Chega aqui pelo link do e-mail, que ja deixa a pessoa entrada, ou por Ajustes. */
export default function NovaSenha() {
  const [email, setEmail] = useState<string | null | undefined>(undefined); // undefined: conferindo o link
  const [senha, setSenha] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { sb.auth.getSession().then(({ data }) => setEmail(data.session?.user.email ?? null), () => setEmail(null)); }, []);
  const salvar = async () => {
    if (senha.length < 8) return setAviso("A senha precisa ter pelo menos 8 caracteres.");
    setOcupado(true); setAviso("");
    const { error } = await sb.auth.updateUser({ password: senha });
    if (!error) { window.location.href = "/"; return; }
    setOcupado(false);
    setAviso(/different|same/i.test(error.message) ? "Escolha uma senha diferente da atual."
      : /weak|password/i.test(error.message) ? "Essa senha é fraca. Misture letras e números."
      : /session|reauth/i.test(error.message) ? "O acesso venceu. Peça um link novo na tela de entrada." : "Não deu para salvar agora. Confira a internet e tente de novo.");
  };
  return <main className="grid min-h-dvh content-center justify-items-center gap-7 bg-marca p-4">
    <Oculos className="w-52" />
    {email === null ? <section className="folha grid w-full max-w-md gap-4 rounded-[26px] p-6"><h1>Este link não vale mais</h1>
      <p>Ele vence depois de um tempo, só funciona uma vez e precisa abrir no mesmo navegador em que você pediu.</p><Link href="/entrar" className="botao botao-forte">Pedir outro link</Link></section>
    : <form className="folha grid w-full max-w-md gap-4 rounded-[26px] p-6" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
      <h1 className="mb-1">Nova senha</h1>
      <input type="email" autoComplete="username" value={email ?? ""} readOnly hidden />
      <Campo rotulo="Senha nova" dica="Pelo menos 8 caracteres."><Texto type="password" autoComplete="new-password" required valor={senha} mudar={setSenha} /></Campo>
      {aviso && <p role="alert" className="font-semibold">{aviso}</p>}
      <button className="botao botao-forte" disabled={ocupado || !email}>Salvar senha</button>
    </form>}
  </main>;
}
