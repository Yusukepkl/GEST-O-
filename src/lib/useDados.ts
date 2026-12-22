'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { erroAmigavel } from './formato';

/** Carrega dados no cliente e expõe recarregar(). Recarrega quando `deps` mudam. */
export function useDados<T>(carregar: () => Promise<T>, deps: unknown[] = []) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const fn = useRef(carregar);
  useEffect(() => {
    fn.current = carregar;
  });
  const chave = JSON.stringify(deps);

  const recarregar = useCallback(async () => {
    setCarregando(true);
    try {
      setDados(await fn.current());
      setErro('');
    } catch (e) {
      setErro(erroAmigavel(e));
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    let vivo = true;
    fn.current()
      .then((d) => { if (vivo) { setDados(d); setErro(''); } })
      .catch((e) => { if (vivo) setErro(erroAmigavel(e)); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [chave]);

  return { dados, erro, carregando, recarregar };
}

/** Lança o erro do Supabase, se houver, e devolve os dados. */
export function ok<T>(r: { data: T | null; error: unknown }): T {
  if (r.error) throw r.error;
  return r.data as T;
}
