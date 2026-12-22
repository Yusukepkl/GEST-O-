// Ensaia a cópia de segurança de ponta a ponta, com dados inventados: a função de verdade no Deno, o script do Google
// com um Drive simulado, e a volta dos dados em outro banco. Rode depois de rodar.sh, que deixa o banco otica_teste pronto.
// Uso: PGHOST=... PGUSER=postgres PGPASSWORD=... node supabase/tests/copia.mjs
import { execFileSync, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import assert from "node:assert/strict";
import { abrir, lerCopia, gerarSql } from "../../copia/restaurar.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), ".."), tmp = mkdtempSync(join(tmpdir(), "copia-"));
process.env.PGTZ = "UTC"; // o banco tem fuso próprio; a comparação é sempre no mesmo
const senha = "Senha-De-Teste-Com-Acento-é-123", token = randomBytes(32).toString("hex");
const sql = (banco, q) => execFileSync("psql", ["-d", banco, "-v", "ON_ERROR_STOP=1", "-qAtX", "-f", "-"], { input: q, maxBuffer: 1e9, stdio: ["pipe", "pipe", "pipe"] }).toString().trim();
const falha = (banco, q) => { try { sql(banco, q); } catch (e) { return String(e.stderr); } return ""; };
const ok = (m) => console.log("ok ", m);

// O auth de verdade tem mais colunas do que o do teste de regras.
const auth = `
  alter table auth.users add encrypted_password varchar, add email_confirmed_at timestamptz, add phone_confirmed_at timestamptz, add created_at timestamptz default now(),
    add confirmed_at timestamptz generated always as (least(email_confirmed_at, phone_confirmed_at)) stored;
  create table auth.identities (provider_id text not null, user_id uuid not null references auth.users on delete cascade, identity_data jsonb not null, provider text not null,
    created_at timestamptz, email text generated always as (lower(identity_data ->> 'email')) stored, id uuid primary key default gen_random_uuid(), unique (provider_id, provider));
  alter table storage.objects add metadata jsonb, add created_at timestamptz default now();`;
const migracoes = readdirSync(join(raiz, "migrations")).sort().map((f) => readFileSync(join(raiz, "migrations", f), "utf8"));
function bancoNovo(nome) {
  sql("postgres", `drop database if exists ${nome};`); sql("postgres", `create database ${nome};`);
  sql(nome, readFileSync(join(raiz, "tests/ambiente.sql"), "utf8")); sql(nome, auth);
  for (const m of migracoes) sql(nome, m);
}
const TABELAS = `select n.nspname || '.' || quote_ident(c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'r' and (n.nspname in ('public', 'app_private') or (n.nspname = 'auth' and c.relname in ('users', 'identities'))) order by 1`;
const retrato = (banco) => Object.fromEntries(sql(banco, TABELAS).split("\n").map((t) => [t, sql(banco, `select to_jsonb(t)::text from ${t} t order by 1`)]));

// Diz só quais tabelas diferem, sem despejar as linhas.
const mesmo = (x, y) => assert.deepEqual(Object.keys({ ...x, ...y }).filter((t) => x[t] !== y[t]), []);

// ---------- origem: o banco do teste de regras, com fotos e dados difíceis ----------
sql("postgres", "drop database if exists copia_origem;"); sql("postgres", "create database copia_origem template otica_teste;");
sql("copia_origem", auth);
sql("copia_origem", `
  update auth.users set encrypted_password = '$2a$10$' || md5(id::text), email_confirmed_at = now();
  insert into auth.identities (provider_id, user_id, identity_data, provider, created_at) select id::text, id, jsonb_build_object('email', upper(email)), 'email', now() from auth.users;
  update clientes set observacoes = E'linha 1\\nlinha "2" \\\\ $$ $copia$ '' é 👓' where id = (select id from clientes order by id limit 1);
  delete from storage.objects; delete from os_anexos;
  insert into os_anexos (os_id, storage_path, tipo_anexo, empresa_id) select o.id, 'os/' || o.id || '/' || gen_random_uuid() || '.jpg', 'pedido', o.empresa_id from ordens_servico o;
  insert into storage.objects (bucket_id, name, metadata) select 'anexos', storage_path, '{"size": 5000}' from os_anexos;
  insert into storage.objects (bucket_id, name) values ('outro-balde', 'logo da loja.png');`);
const arquivos = new Map(sql("copia_origem", "select bucket_id || '/' || name from storage.objects").split("\n").map((n) => [n, randomBytes(5000)]));
assert.ok(arquivos.size >= 3 && Number(sql("copia_origem", "select count(*) from empresas")) >= 2, "a origem precisa ter fotos e mais de uma ótica");

// ---------- Storage simulado e a função de verdade ----------
// O storage roda em outro processo, com os arquivos em disco: o curl do Drive simulado trava este aqui enquanto espera.
const balde = join(tmp, "balde"); mkdirSync(balde);
const encher = (m) => { rmSync(balde, { recursive: true }); mkdirSync(balde); for (const [n, b] of m) writeFileSync(join(balde, encodeURIComponent(n)), b); };
const lerBalde = () => new Map(readdirSync(balde).sort().map((n) => [decodeURIComponent(n), readFileSync(join(balde, n))]));
encher(arquivos);
const porta = 18000 + Math.floor(Math.random() * 2000), portaStorage = porta + 2000;
const storage = spawn(process.execPath, ["-e", `
  const fs = require("fs"), path = require("path"), [balde, porta] = process.argv.slice(1);
  require("http").createServer((q, s) => {
    const a = path.join(balde, encodeURIComponent(decodeURIComponent(q.url.replace("/storage/v1/object/", "")))), tem = fs.existsSync(a);
    if (q.headers.apikey !== "chave-secreta") return s.writeHead(403).end();
    if (q.method === "GET") return s.writeHead(tem ? 200 : 404, { "content-type": "image/jpeg" }).end(tem ? fs.readFileSync(a) : "");
    const p = []; q.on("data", (d) => p.push(d)).on("end", () => {
      if (tem) return s.writeHead(400).end('{"error":"Duplicate"}');
      fs.writeFileSync(a, Buffer.concat(p)); s.writeHead(200).end("{}");
    });
  }).listen(Number(porta), "127.0.0.1");`, balde, String(portaStorage)], { stdio: ["ignore", "inherit", "inherit"] });
const e = process.env, urlBanco = `postgres://${e.PGUSER}:${encodeURIComponent(e.PGPASSWORD ?? "")}@${e.PGHOST}:${e.PGPORT ?? 5432}/copia_origem`;
const deno = spawn(e.DENO ?? "deno", ["run", "--no-lock", "--node-modules-dir=none", "-A", join(raiz, "functions/copia/index.ts")], {
  env: { ...e, DENO_NO_UPDATE_CHECK: "1", DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${porta}`, SUPABASE_DB_URL: urlBanco, SUPABASE_URL: `http://127.0.0.1:${portaStorage}`, SUPABASE_SECRET_KEYS: '{"default":"chave-secreta"}', COPIA_TOKEN: token, COPIA_SENHA: senha }, stdio: ["ignore", "inherit", "inherit"] });
const fim = () => { deno.kill(); storage.kill(); rmSync(tmp, { recursive: true, force: true }); };
process.on("exit", fim);
const pedir = (corpo, t = token) => fetch(`http://127.0.0.1:${porta}/`, { method: "POST", headers: { "x-copia-token": t }, body: JSON.stringify(corpo) });
for (let i = 0; ; i++) { try { await (await pedir({})).text(); break; } catch { if (i > 60 || deno.exitCode !== null) throw new Error("a função não subiu"); await new Promise((r) => setTimeout(r, 500)); } }

try {
  assert.equal((await pedir({ parte: "dados" }, "x")).status, 401);
  assert.equal((await pedir({ parte: "dados" }, "")).status, 401);
  assert.equal((await pedir({ parte: "foto", caminho: "../segredo" })).status, 400);
  ok("sem o token ninguém baixa nada");

  // ---------- script do Google com Drive simulado ----------
  // O UrlFetchApp é síncrono; aqui cada chamada vai por curl.
  let agora = Date.now(), emails = [], foraDoAr = false, gatilhos = [];
  const props = {};
  class Arq { constructor(nome, b) { this.nome = nome; this.b = b; this.lixo = false; this.desc = ""; } getName() { return this.nome; } getSize() { return this.b.length; }
    isTrashed() { return this.lixo; } setTrashed(v) { this.lixo = v; } getDescription() { return this.desc; } setDescription(d) { this.desc = d; } }
  const iter = (l) => { let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; };
  class Pasta { constructor(nome) { this.nome = nome; this.id = randomUUID(); this.arq = []; this.sub = []; } getId() { return this.id; } isTrashed() { return false; } getUrl() { return "https://drive.google.com/pasta"; }
    vivos() { return this.arq.filter((a) => !a.lixo); } getFiles() { return iter(this.vivos()); } getFilesByName(n) { return iter(this.vivos().filter((a) => a.nome === n)); }
    getFoldersByName(n) { return iter(this.sub.filter((s) => s.nome === n)); } createFolder(n) { const p = new Pasta(n); this.sub.push(p); return p; }
    createFile(b) { const a = new Arq(b.nome, Buffer.from(b.getBytes())); this.arq.push(a); return a; } }
  const pastas = [];
  const blob = (b) => ({ nome: "", getBytes: () => [...new Int8Array(b)], setName(n) { this.nome = n; return this; }, getDataAsString: () => Buffer.from(b).toString() });
  class Data extends Date { constructor(...a) { super(...(a.length ? a : [agora])); } static now() { return agora; } }
  const mundo = { console: { log() {} }, Date: Data, JSON, Number, Object, String, Error,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    Utilities: { getUuid: randomUUID, sleep() {}, newBlob: (b) => blob(Buffer.from(b)), formatDate: (d, fuso) => new Intl.DateTimeFormat("en-CA", { timeZone: fuso }).format(d) },
    ScriptApp: { WeekDay: { MONDAY: 1 }, getProjectTriggers: () => [...gatilhos], deleteTrigger: (t) => { gatilhos = gatilhos.filter((x) => x !== t); },
      newTrigger: (f) => { const t = { f }; const g = new Proxy({}, { get: (_, k) => (k === "create" ? () => { gatilhos.push(t); return t; } : () => g) }); return g; } },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) }, Session: { getEffectiveUser: () => ({ getEmail: () => "dono@teste" }) },
    MailApp: { sendEmail: (...m) => emails.push(m) }, DriveApp: { createFolder: (n) => { const p = new Pasta(n); pastas.push(p); return p; }, getFolderById: (i) => pastas.find((p) => p.id === i) },
    UrlFetchApp: { fetch: (_, o) => {
      if (foraDoAr) return { getResponseCode: () => 503, getContentText: () => "fora do ar" };
      writeFileSync(join(tmp, "pedido"), o.payload);
      execFileSync("curl", ["-s", "--noproxy", "*", "-D", join(tmp, "cab"), "-o", join(tmp, "corpo"), "-H", `x-copia-token: ${o.headers["x-copia-token"]}`, "--data-binary", `@${join(tmp, "pedido")}`, `http://127.0.0.1:${porta}/`]);
      const cab = readFileSync(join(tmp, "cab"), "utf8"), b = readFileSync(join(tmp, "corpo"));
      return { getResponseCode: () => Number(cab.match(/HTTP\/\S+ (\d+)/)[1]), getContentText: () => b.toString(), getBlob: () => blob(b),
        getAllHeaders: () => Object.fromEntries(cab.split("\r\n").slice(1).filter(Boolean).map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1).trim()])) };
    } } };
  vm.createContext(mundo); vm.runInContext(readFileSync(join(raiz, "../copia/google-drive.gs"), "utf8"), mundo);
  mundo.comecar(); mundo.comecar();
  assert.ok(props.TOKEN.length === 64 && gatilhos.length === 2, "token e dois agendamentos, sem repetir");
  props.TOKEN = token;
  mundo.copiar();
  const [dados, fotos] = ["dados", "fotos"].map((n) => pastas[0].sub.find((s) => s.nome === n));
  assert.equal(dados.vivos().length, 1); assert.equal(fotos.vivos().length, arquivos.size); assert.equal(emails.length, 0);
  ok(`a cópia chegou ao Drive com ${arquivos.size} fotos`);
  const guardada = Buffer.from(dados.vivos()[0].b), fotosGuardadas = [...fotos.vivos()];
  assert.ok(!guardada.includes("clientes") && !fotosGuardadas.some((f) => [...arquivos.values()].some((a) => f.b.includes(a.subarray(0, 64)))));
  ok("no Drive tudo está trancado");
  mundo.copiar();
  assert.ok(dados.vivos().length === 1 && fotosGuardadas.every((f) => !f.lixo) && fotos.arq.length === arquivos.size);
  ok("repetir no mesmo dia não duplica nem baixa as fotos de novo");

  foraDoAr = true; assert.throws(() => mundo.copiar(), /503/); foraDoAr = false;
  assert.ok(emails.length === 1 && /falhou/.test(emails[0][1]) && dados.vivos().length === 1);
  ok("falha vira e-mail e mantém a cópia anterior");
  props.TOTAIS = JSON.stringify({ os: 1000, clientes: 1000, oticas: 2, fotos: 3 }); mundo.copiar();
  assert.ok(emails.length === 2 && /menos dados/.test(emails[1][1]) && Number(props.SEM_LIMPEZA_ATE) > agora);
  ok("queda grande nos dados avisa e segura as cópias antigas");
  props.SEM_LIMPEZA_ATE = "0";
  const dia = (n) => new Date(agora - n * 864e5).toISOString().slice(0, 10);
  for (let i = 1; i <= 500; i++) dados.arq.push(new Arq(`dados ${dia(i)}.otica`, Buffer.alloc(1)));
  dados.arq.push(new Arq("anotação minha.txt", Buffer.alloc(1)));
  mundo.copiar();
  const ficou = dados.vivos().filter((a) => a.nome.startsWith("dados"));
  assert.ok(Array.from({ length: 34 }, (_, i) => dia(i + 1)).every((d) => ficou.some((a) => a.nome.includes(d))) && ficou.length >= 44 && ficou.length <= 49, `ficaram ${ficou.length}`);
  assert.ok(dados.vivos().some((a) => a.nome === "anotação minha.txt"));
  ok(`a limpeza guarda 35 dias e o começo de cada mês (${ficou.length} arquivos)`);
  const sumida = [...arquivos.keys()][0]; sql("copia_origem", `delete from storage.objects where bucket_id || '/' || name = '${sumida}'`);
  mundo.copiar(); assert.equal(fotos.vivos().length, arquivos.size); agora += 91 * 864e5; mundo.copiar(); assert.equal(fotos.vivos().length, arquivos.size - 1);
  sql("copia_origem", `insert into storage.objects (bucket_id, name) values ('${sumida.split("/")[0]}', '${sumida.slice(sumida.indexOf("/") + 1)}')`);
  ok("foto apagada no sistema só sai da cópia depois de 90 dias");
  mundo.resumoDaSemana(); assert.match(emails.at(-1)[1], /em dia/); agora += 3 * 864e5; mundo.resumoDaSemana(); assert.match(emails.at(-1)[1], /parada/);
  ok("o resumo de segunda diz se a cópia parou");

  // ---------- a volta ----------
  await assert.rejects(abrir(guardada, "outra senha"), /Senha errada/);
  const mexida = Buffer.from(guardada); mexida[mexida.length - 30] ^= 1; await assert.rejects(abrir(mexida, senha), /Senha errada/);
  ok("senha errada ou arquivo mexido não abre");
  const { corpo, copia } = lerCopia(await abrir(guardada, senha)), original = retrato("copia_origem");

  bancoNovo("copia_volta");
  sql("copia_volta", "delete from configuracoes; delete from empresas; delete from plataforma;"); // o que as migrações plantam
  const antes = retrato("copia_volta");
  sql("copia_volta", gerarSql(corpo, copia));
  mesmo(retrato("copia_volta"), original);
  ok(`desastre total: ${Object.values(original).join("\n").split("\n").filter(Boolean).length} linhas de ${Object.keys(original).length} tabelas voltaram idênticas num banco novo`);
  assert.notDeepEqual(antes, original);
  const usuario = sql("copia_volta", "select user_id from equipe where ativo limit 1");
  assert.ok(Number(sql("copia_volta", `set role authenticated; set request.jwt.claim.sub = '${usuario}'; select count(*) from v_ordens`)) > 0);
  ok("a conta da loja enxerga as OS no banco restaurado");
  bancoNovo("copia_volta"); sql("copia_volta", gerarSql(corpo, copia, { voltar: true }));
  mesmo(retrato("copia_volta"), original);
  ok("também volta por cima das linhas que as migrações criam");

  // Uma ótica perde dados; a outra continuou trabalhando e não pode ser mexida.
  const [a, b] = sql("copia_volta", "select empresa_id from ordens_servico group by 1 order by count(*) desc").split("\n");
  assert.ok(a && b, "as duas óticas precisam de OS");
  sql("copia_volta", `set session_replication_role = replica;
    delete from ordens_servico where empresa_id = '${a}'; delete from os_itens where empresa_id = '${a}'; delete from pagamentos where empresa_id = '${a}';
    delete from os_itens where empresa_id = '${b}'; update clientes set observacoes = 'mudou depois' where empresa_id = '${a}'; update clientes set observacoes = 'mudou na B' where empresa_id = '${b}';
    update auth.users set encrypted_password = 'senha nova';`);
  const daB = () => sql("copia_volta", `select to_jsonb(c)::text from clientes c where empresa_id = '${b}' union all select to_jsonb(o)::text from ordens_servico o where empresa_id = '${b}' union all select to_jsonb(i)::text from os_itens i where empresa_id = '${b}' order by 1`);
  const dadosB = daB(), da = (t, banco) => sql(banco, `select to_jsonb(t)::text from ${t} t where empresa_id = '${a}' order by 1`);
  sql("copia_volta", gerarSql(corpo, copia, { otica: a }));
  for (const t of ["ordens_servico", "os_itens", "pagamentos"]) assert.equal(da(t, "copia_volta"), da(t, "copia_origem"));
  assert.equal(sql("copia_volta", `select count(*) from clientes where empresa_id = '${a}' and observacoes <> 'mudou depois'`), "0");
  assert.equal(daB(), dadosB); assert.equal(sql("copia_volta", "select count(*) from auth.users where encrypted_password <> 'senha nova'"), "0");
  ok("uma ótica só: repõe o que sumiu, sem mexer no que mudou, na outra ótica nem nas senhas");
  sql("copia_volta", gerarSql(corpo, copia, { otica: a, voltar: true }));
  assert.equal(da("clientes", "copia_volta"), da("clientes", "copia_origem")); assert.equal(daB(), dadosB);
  ok("com --voltar, o que foi mudado nela também volta");
  sql("copia_volta", `set session_replication_role = replica; delete from clientes where empresa_id = '${b}';`);
  const meio = retrato("copia_volta"); assert.match(falha("copia_volta", gerarSql(corpo, copia, { otica: a })), /ficariam sem/); mesmo(retrato("copia_volta"), meio);
  ok("se um vínculo não fecha, nada é gravado");

  const pastaFotos = join(tmp, "fotos"), saida = join(tmp, "abertas"); mkdirSync(pastaFotos);
  for (const f of fotosGuardadas) writeFileSync(join(pastaFotos, f.nome), f.b);
  encher([[...arquivos][1]]); // uma das fotos ainda existe
  await new Promise((r, x) => spawn(process.execPath, [join(raiz, "../copia/restaurar.mjs"), "fotos", pastaFotos, saida, "--enviar"],
    { stdio: "inherit", env: { ...e, COPIA_SENHA: senha, SUPABASE_URL: `http://127.0.0.1:${portaStorage}`, SUPABASE_SECRET_KEY: "chave-secreta" } }).on("exit", (n) => (n ? x(new Error("fotos")) : r())));
  const agoraTem = lerBalde(); assert.equal(agoraTem.size, arquivos.size); for (const [n, b] of arquivos) assert.ok(b.equals(agoraTem.get(n)));
  ok("as fotos voltaram byte por byte");
  console.log("Cópia de segurança: tudo certo.");
} finally { fim(); }
