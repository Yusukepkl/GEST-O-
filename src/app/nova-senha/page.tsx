"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Aviso, FOLHA, Porta, Senha } from "@/components/entrada";
import { sb } from "@/lib/supabase";

/** Chega aqui pelo link do e-mail, que ja deixa a pessoa entrada, ou por Ajustes. */
export default function NovaSenha() {
  const [email, setEmail] = useState<string | null | undefined>(undefined); // undefined: conferindo o link
  const [senha, setSenha] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  // O codigo vem depois do # e so e gasto ao salvar: funciona em qualquer navegador e o antivirus do e-mail nao o consome.
  const [codigo, setCodigo] = useState("");
  useEffect(() => {
    const ler = () => {
      const c = new URLSearchParams(window.location.hash.slice(1)).get("token_hash");
      if (c) { history.replaceState(null, "", "/nova-senha"); setCodigo(c); setEmail(""); }
      return !!c;
    };
    if (ler()) return;
    sb.auth.getSession().then(({ data }) => setEmail(data.session?.user.email ?? null), () => setEmail(null));
  }, []);
  const salvar = async () => {
    if (senha.length < 8) return setAviso("A senha precisa ter pelo menos 8 caracteres.");
    setOcupado(true); setAviso("");
    if (codigo) {
      const { data, error } = await sb.auth.verifyOtp({ type: "recovery", token_hash: codigo });
      if (error) {
        setOcupado(false);
        if (error.status && error.status >= 400 && error.status < 500 && error.status !== 429) return setEmail(null);
        return setAviso(error.status === 429 ? "Muitas tentativas. Espere alguns minutos." : "Não deu para salvar agora. Confira a internet e tente de novo.");
      }
      setCodigo(""); setEmail(data.user?.email ?? "");
    }
    const { error } = await sb.auth.updateUser({ password: senha });
    if (!error) { window.location.href = "/"; return; }
    setOcupado(false);
    setAviso(/different|same/i.test(error.message) ? "Escolha uma senha diferente da atual."
      : /weak|password/i.test(error.message) ? "Essa senha é fraca. Misture letras e números."
      : /session|reauth/i.test(error.message) ? "O acesso venceu. Peça um link novo na tela de entrada." : "Não deu para salvar agora. Confira a internet e tente de novo.");
  };
  return <Porta>
    {email === null ? <section className={FOLHA}><h2>Este link não vale mais</h2>
      <p>Ele vence depois de um tempo e só funciona uma vez. Peça outro e abra o e-mail mais recente.</p><Link href="/entrar" className="botao botao-forte">Pedir outro link</Link></section>
    : <form className={FOLHA} onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
      <h2>Crie sua nova senha</h2>
      <input type="email" autoComplete="username" value={email ?? ""} readOnly hidden />
      <Senha nova rotulo="Senha nova" valor={senha} mudar={setSenha} />
      <Aviso texto={aviso} />
      <button className="botao botao-forte" disabled={ocupado || email === undefined}>{ocupado ? "Salvando…" : "Salvar senha"}</button>
    </form>}
  </Porta>;
}
