// Cópia de segurança: entrega todos os dados e as fotos, já trancados com senha.
// Quem chama é o script do Google (copia/google-drive.gs), uma vez por dia. Só lê, nunca grava no banco.
// Segredos no Supabase: COPIA_TOKEN (libera o download) e COPIA_SENHA (abre a cópia).
// Publicar com "Verify JWT" desligado: a conferência é pelo COPIA_TOKEN.
import postgres from "npm:postgres@3.4.7";

const texto = new TextEncoder();
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function igual(a: string, b: string) {
  const [x, y] = await Promise.all([a, b].map(async (v) => new Uint8Array(await crypto.subtle.digest("SHA-256", texto.encode(v)))));
  return x.reduce((dif, v, i) => dif | (v ^ y[i]), 0) === 0;
}

/** Formato: "OTICA1\n", sal (16), iv (12) e AES-256-GCM de [tamanho da etiqueta (4)][etiqueta em JSON][conteúdo]. */
async function trancar(senha: string, etiqueta: Record<string, unknown>, conteudo: Uint8Array) {
  const marca = texto.encode("OTICA1\n"), rotulo = texto.encode(JSON.stringify(etiqueta));
  const sal = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const base = await crypto.subtle.importKey("raw", texto.encode(senha), "PBKDF2", false, ["deriveKey"]);
  const chave = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: 210000 },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const claro = new Uint8Array(4 + rotulo.length + conteudo.length);
  new DataView(claro.buffer).setUint32(0, rotulo.length);
  claro.set(rotulo, 4);
  claro.set(conteudo, 4 + rotulo.length);
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: marca }, chave, claro));
  const saida = new Uint8Array(marca.length + 28 + cifrado.length);
  saida.set(marca); saida.set(sal, marca.length); saida.set(iv, marca.length + 16); saida.set(cifrado, marca.length + 28);
  return saida;
}

const comprimir = async (t: string) =>
  new Uint8Array(await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());

function banco() {
  return postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false, idle_timeout: 5, connect_timeout: 15 });
}

/** Todas as tabelas do sistema, inclusive as que forem criadas depois, e os logins. Tudo do mesmo instante. */
async function lerDados() {
  const sql = banco();
  try {
    return await sql.begin("isolation level repeatable read read only", async (tx) => {
      const tabelas = await tx`
        select n.nspname as esquema, c.relname as tabela from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where c.relkind in ('r', 'p') and not c.relispartition
          and (n.nspname in ('public', 'app_private') or (n.nspname = 'auth' and c.relname in ('users', 'identities')))
        order by 1, 2`;
      const partes: string[] = [], linhas: Record<string, number> = {};
      for (const { esquema, tabela } of tabelas) {
        // O texto vem pronto do Postgres: nenhum número ou horário perde precisão no caminho.
        const [r] = await tx`select count(*)::int as n, coalesce(json_agg(t), '[]')::text as dados from ${tx(esquema)}.${tx(tabela)} t`;
        linhas[`${esquema}.${tabela}`] = r.n;
        partes.push(`${JSON.stringify(`${esquema}.${tabela}`)}:${r.dados}`);
      }
      const [{ agora, fotos }] = await tx`
        select now()::text as agora, (select count(*)::int from storage.objects) as fotos`;
      return { corpo: `{"versao":1,"feita_em":${JSON.stringify(agora)},"tabelas":{${partes.join(",")}}}`, linhas, fotos };
    });
  } finally { await sql.end({ timeout: 5 }); }
}

/** Arquivos de todos os baldes do Storage, também dos que forem criados depois. Caminho: balde/arquivo. */
async function listarFotos() {
  const sql = banco();
  try {
    return await sql`select bucket_id || '/' || name as caminho, coalesce((metadata->>'size')::bigint, 0)::float8 as bytes
      from storage.objects order by created_at, name`;
  } finally { await sql.end({ timeout: 5 }); }
}

function chaveDoStorage() {
  const novas = Deno.env.get("SUPABASE_SECRET_KEYS");
  return (novas && JSON.parse(novas).default) || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ erro: "use POST" }, 405);
  const token = Deno.env.get("COPIA_TOKEN") ?? "", senha = Deno.env.get("COPIA_SENHA") ?? "";
  if (token.length < 32 || senha.length < 16) return json({ erro: "Cadastre COPIA_TOKEN (32 letras ou mais) e COPIA_SENHA (16 ou mais)" }, 503);
  if (!(await igual(req.headers.get("x-copia-token") ?? "", token))) return json({ erro: "não autorizado" }, 401);

  try {
    const { parte, caminho } = await req.json().catch(() => ({}));
    if (parte === "fotos") return json(await listarFotos());

    let pacote: Uint8Array, totais = {};
    if (parte === "dados") {
      const { corpo, linhas, fotos } = await lerDados();
      totais = { os: linhas["public.ordens_servico"], clientes: linhas["public.clientes"], oticas: linhas["public.empresas"], fotos };
      pacote = await trancar(senha, { tipo: "dados", linhas, fotos }, await comprimir(corpo));
    } else if (parte === "foto" && typeof caminho === "string" && caminho && !caminho.split("/").includes("..")) {
      const chave = chaveDoStorage();
      const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/storage/v1/object/${caminho.split("/").map(encodeURIComponent).join("/")}`,
        { headers: { apikey: chave, Authorization: `Bearer ${chave}` } });
      if (!r.ok) { await r.body?.cancel(); return json({ erro: `foto não veio (${r.status})` }, 502); }
      pacote = await trancar(senha, { tipo: "foto", caminho, mime: r.headers.get("content-type") }, new Uint8Array(await r.arrayBuffer()));
    } else return json({ erro: "parte desconhecida" }, 400);

    return new Response(pacote, { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store", "X-Copia-Totais": JSON.stringify(totais) } });
  } catch (e) {
    console.error("copia:", e instanceof Error ? e.message : e);
    return json({ erro: "a cópia falhou; veja os registros da função" }, 500);
  }
});
