'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseNavegador } from '@/lib/supabase/client';
import { Aviso, Botao, Campo, inputCls } from '@/components/ui';

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [modo, setModo] = useState<'entrar' | 'criar'>('entrar');
  const [erro, setErro] = useState('');
  const [msg, setMsg] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(''); setMsg(''); setEnviando(true);
    const sb = supabaseNavegador();
    const r = modo === 'entrar'
      ? await sb.auth.signInWithPassword({ email, password: senha })
      : await sb.auth.signUp({ email, password: senha });
    setEnviando(false);
    if (r.error) return setErro(r.error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : r.error.message);
    if (modo === 'criar' && !r.data.session) return setMsg('Conta criada. Confirme pelo link que chegou no seu e-mail e depois entre.');
    router.replace('/');
    router.refresh();
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-5">
      <div>
        <h1 className="text-2xl font-bold">{process.env.NEXT_PUBLIC_NOME_LOJA || 'Ótica'}</h1>
        <p className="text-sm text-zinc-600">Ordens de serviço, clientes e financeiro</p>
      </div>
      <form onSubmit={enviar} className="space-y-4">
        <Campo rotulo="E-mail"><input className={inputCls} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Campo>
        <Campo rotulo="Senha"><input className={inputCls} type="password" autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'} minLength={8} required value={senha} onChange={(e) => setSenha(e.target.value)} /></Campo>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        {msg && <Aviso tipo="ok">{msg}</Aviso>}
        <Botao type="submit" tipo="primario" disabled={enviando} className="w-full">{enviando ? 'Aguarde…' : modo === 'entrar' ? 'Entrar' : 'Criar conta'}</Botao>
      </form>
      <button className="text-sm text-zinc-600 underline" onClick={() => setModo(modo === 'entrar' ? 'criar' : 'entrar')}>
        {modo === 'entrar' ? 'Primeiro acesso? Criar conta' : 'Já tenho conta'}
      </button>
      <p className="text-xs text-zinc-500">A primeira conta criada vira a conta do dono. As outras só entram depois que o dono liberar em Ajustes.</p>
    </main>
  );
}
