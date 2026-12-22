import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Renova a sessao e manda para o login quem nao entrou. A protecao dos dados em si e o RLS do banco.
export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/oculos") return NextResponse.next(); // acompanhamento do cliente: sem login
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(lista) {
          lista.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          lista.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );
  const { data: { user } } = await supabase.auth.getUser();
  if (request.nextUrl.pathname === "/nova-senha") return response; // o link do e-mail cria a sessao na propria tela
  const noLogin = request.nextUrl.pathname === "/entrar";
  if (!user === noLogin) return response;
  const destino = NextResponse.redirect(new URL(user ? "/" : "/entrar", request.url));
  response.cookies.getAll().forEach((c) => destino.cookies.set(c));
  return destino;
}

export const config = { matcher: ["/((?!_next/|icon|apple-icon|manifest|favicon|fontes/).*)"] };
