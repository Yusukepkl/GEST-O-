#!/usr/bin/env node
// Abre a cópia de segurança e prepara a volta dos dados. Não grava no banco: gera um arquivo SQL para rodar depois.
//   COPIA_SENHA=... node copia/restaurar.mjs conferir "dados 2027-01-10.otica"
//   COPIA_SENHA=... node copia/restaurar.mjs sql "dados 2027-01-10.otica" saida.sql [--otica <id>] [--voltar]
//   COPIA_SENHA=... node copia/restaurar.mjs fotos <pasta com as fotos trancadas> <pasta de saída> [--enviar]
// Sem --voltar, só repõe o que sumiu. Com --voltar, o que foi mudado também volta a ser como na cópia.
// Nada criado depois da cópia é apagado. --enviar usa SUPABASE_URL e SUPABASE_SECRET_KEY e não troca foto que já existe.
// A saída tem dados de clientes, sem senha: gere fora do repositório e apague depois de usar.
import { readFile, writeFile, readdir, mkdir } from "node:fs/promises";
import { webcrypto as c, randomUUID } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MARCA = Buffer.from("OTICA1\n");

export async function abrir(bytes, senha) {
  if (!MARCA.equals(bytes.subarray(0, 7))) throw new Error("Este arquivo não é uma cópia da ótica.");
  const sal = bytes.subarray(7, 23), iv = bytes.subarray(23, 35);
  const base = await c.subtle.importKey("raw", Buffer.from(senha), "PBKDF2", false, ["deriveKey"]);
  const chave = await c.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: 210000 }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  let claro;
  try { claro = Buffer.from(await c.subtle.decrypt({ name: "AES-GCM", iv, additionalData: MARCA }, chave, bytes.subarray(35))); }
  catch { throw new Error("Senha errada ou arquivo estragado."); }
  const n = claro.readUInt32BE(0);
  return { etiqueta: JSON.parse(claro.subarray(4, 4 + n).toString()), conteudo: claro.subarray(4 + n) };
}

/** Lê a cópia sem converter números: cada linha continua no texto exato que o Postgres gerou. */
export function lerCopia({ etiqueta, conteudo }) {
  if (etiqueta.tipo !== "dados") throw new Error("Este arquivo é de foto, não de dados.");
  const corpo = gunzipSync(conteudo).toString(), copia = JSON.parse(corpo);
  for (const [t, n] of Object.entries(etiqueta.linhas))
    if (copia.tabelas[t]?.length !== n) throw new Error(`A tabela ${t} deveria ter ${n} linhas.`);
  return { corpo, copia };
}

export function gerarSql(corpo, copia, { otica = null, voltar = false } = {}) {
  if (otica && !/^[0-9a-f-]{36}$/.test(otica)) throw new Error("O id da ótica está errado.");
  if (otica && !copia.tabelas["public.empresas"].some((e) => e.id === otica)) throw new Error("Essa ótica não está nesta cópia.");
  const cerca = `$copia_${randomUUID().replaceAll("-", "")}$`;
  return `-- Volta da cópia de ${copia.feita_em}. Tudo ou nada: qualquer erro desfaz o que foi feito.
begin;
set local session_replication_role = replica; -- sem gatilhos: as linhas voltam como estavam
set local statement_timeout = 0;
create temp table copia_json on commit drop as select ${cerca}${corpo}${cerca}::json as j;

do $volta$
declare
  v_otica uuid := ${otica ? `'${otica}'` : "null"};
  v_voltar boolean := ${voltar};
  t record; f record; v_tab regclass; v_cols text; v_pk text; v_muda text; v_filtro text; v_faltam text; n bigint;
begin
  for t in select split_part(key, '.', 1) as esquema, split_part(key, '.', 2) as tabela, value as linhas
    from copia_json, json_each(j -> 'tabelas') loop
    v_tab := to_regclass(format('%I.%I', t.esquema, t.tabela));
    if v_tab is null then raise exception 'Falta a tabela %.%: aplique antes as migrações', t.esquema, t.tabela; end if;
    continue when json_array_length(t.linhas) = 0;

    select string_agg(quote_ident(k), ', ') into v_faltam from json_object_keys(t.linhas -> 0) k
      where t.esquema <> 'auth' and not exists (select 1 from pg_attribute where attrelid = v_tab and attname = k and attnum > 0 and not attisdropped);
    if v_faltam is not null then raise exception 'Em %, o banco não tem: %', v_tab, v_faltam; end if;

    select string_agg(quote_ident(attname), ', ' order by attnum) into v_cols from pg_attribute
      where attrelid = v_tab and attnum > 0 and not attisdropped and attgenerated = '' and (t.linhas -> 0) -> attname::text is not null;
    select string_agg(quote_ident(a.attname), ', ') into v_pk from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
      where i.indrelid = v_tab and i.indisprimary;
    select string_agg(format('%1$I = excluded.%1$I', attname), ', ') into v_muda from pg_attribute a
      where attrelid = v_tab and attnum > 0 and not attisdropped and attgenerated = '' and (t.linhas -> 0) -> attname::text is not null
        and not exists (select 1 from pg_index i where i.indrelid = v_tab and i.indisprimary and a.attnum = any (i.indkey));

    -- Só uma ótica: as linhas dela e os logins da equipe dela.
    v_filtro := 'true';
    if v_otica is not null then
      if v_tab = 'public.empresas'::regclass then v_filtro := format('r.id = %L', v_otica);
      elsif exists (select 1 from pg_attribute where attrelid = v_tab and attname = 'empresa_id' and not attisdropped) then v_filtro := format('r.empresa_id = %L', v_otica);
      elsif t.esquema = 'auth' then
        v_filtro := format('r.%I in (select (e ->> %L)::uuid from copia_json, json_array_elements(j -> %L -> %L) e where e ->> %L = %L)',
          case t.tabela when 'users' then 'id' else 'user_id' end, 'user_id', 'tabelas', 'public.equipe', 'empresa_id', v_otica);
      else continue; -- tabela do sistema inteiro
      end if;
    end if;

    -- Login que já existe fica como está: a senha pode ter mudado depois da cópia.
    execute format('insert into %1$s (%2$s) overriding system value select %2$s from json_populate_recordset(null::%1$s, $1) r where %3$s on conflict %4$s',
      v_tab, v_cols, v_filtro,
      case when v_voltar and t.esquema <> 'auth' and v_muda is not null then format('(%s) do update set %s', v_pk, v_muda) else format('(%s) do nothing', v_pk) end)
      using t.linhas;
    get diagnostics n = row_count;
    raise notice '%: % de % linhas gravadas', v_tab, n, json_array_length(t.linhas);
  end loop;

  -- Com os gatilhos desligados o Postgres não confere os vínculos, então confere aqui.
  for f in select conname, conrelid::regclass as de, confrelid::regclass as para,
      (select string_agg(format('p.%I = f.%I', b.attname, a.attname), ' and ') from unnest(conkey, confkey) k(x, y)
        join pg_attribute a on a.attrelid = conrelid and a.attnum = x join pg_attribute b on b.attrelid = confrelid and b.attnum = y) as liga,
      (select string_agg(format('f.%I is not null', a.attname), ' and ') from unnest(conkey) x join pg_attribute a on a.attrelid = conrelid and a.attnum = x) as cheio
    from pg_constraint where contype = 'f' and connamespace::regnamespace::text in ('public', 'app_private') loop
    execute format('select count(*) from %s f where %s and not exists (select 1 from %s p where %s)', f.de, f.cheio, f.para, f.liga) into n;
    if n > 0 then raise exception '% linhas de % ficariam sem % (%)', n, f.de, f.para, f.conname; end if;
  end loop;
end $volta$;
commit;
`;
}

async function fotos(origem, destino, senha, enviar) {
  let n = 0;
  for (const nome of (await readdir(origem)).filter((x) => x.endsWith(".otica"))) {
    const { etiqueta, conteudo } = await abrir(await readFile(join(origem, nome)), senha);
    if (etiqueta.tipo !== "foto") continue;
    const alvo = resolve(destino, etiqueta.caminho);
    if (relative(resolve(destino), alvo).startsWith("..")) throw new Error(`Caminho estranho: ${etiqueta.caminho}`);
    await mkdir(dirname(alvo), { recursive: true });
    await writeFile(alvo, conteudo);
    if (enviar) {
      const chave = process.env.SUPABASE_SECRET_KEY;
      const r = await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/${etiqueta.caminho.split("/").map(encodeURIComponent).join("/")}`,
        { method: "POST", headers: { apikey: chave, Authorization: `Bearer ${chave}`, "Content-Type": etiqueta.mime ?? "image/jpeg", "x-upsert": "false" }, body: conteudo });
      const resposta = r.ok ? "" : await r.text();
      if (!r.ok && !/Duplicate|already exists/i.test(resposta)) throw new Error(`A foto ${etiqueta.caminho} não subiu: ${r.status} ${resposta}`);
    }
    n++;
  }
  return n;
}

async function principal() {
  const [acao, ...resto] = process.argv.slice(2), senha = process.env.COPIA_SENHA;
  const i = resto.indexOf("--otica"), otica = i < 0 ? null : resto[i + 1] ?? "";
  if (i >= 0) resto.splice(i, 2);
  const opcoes = resto.filter((x) => x.startsWith("--")), [origem, destino] = resto.filter((x) => !x.startsWith("--"));
  if (!senha || !origem || !["conferir", "sql", "fotos"].includes(acao) || (acao !== "conferir" && !destino))
    throw new Error("Veja como usar no começo deste arquivo. A senha vai em COPIA_SENHA.");
  if (acao === "fotos") return console.log(`${await fotos(origem, destino, senha, opcoes.includes("--enviar"))} fotos abertas.`);
  const { corpo, copia } = lerCopia(await abrir(await readFile(origem), senha));
  console.log(`Cópia de ${copia.feita_em}`);
  if (acao === "conferir") return console.table(Object.fromEntries(Object.entries(copia.tabelas).map(([t, l]) => [t, l.length])));
  await writeFile(destino, gerarSql(corpo, copia, { otica, voltar: opcoes.includes("--voltar") }), { mode: 0o600 });
  console.log(`SQL pronto em ${destino}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  principal().catch((e) => { console.error(e.message); process.exit(1); });
