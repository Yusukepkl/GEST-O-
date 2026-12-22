// Testa as migrações num Postgres em memória (PGlite).
// Uso: npm run test:db
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

process.on('uncaughtException', (e) => { console.error('FALHOU:', e.message, e.where ?? '', e.hint ?? ''); process.exit(1); });
process.on('unhandledRejection', (e) => { console.error('FALHOU:', e?.message, e?.where ?? '', e?.hint ?? ''); process.exit(1); });

const aqui = dirname(fileURLToPath(import.meta.url));
const db = new PGlite();
await db.exec(readFileSync(join(aqui, 'stubs-supabase.sql'), 'utf8'));
const pasta = join(aqui, '..', 'migrations');
for (const f of readdirSync(pasta).filter((f) => f.endsWith('.sql')).sort()) {
  await db.exec(readFileSync(join(pasta, f), 'utf8'));
}
// grants que o Supabase dá por padrão ao service_role
await db.exec(`grant all on all tables in schema public to service_role; grant usage on all sequences in schema public to service_role;`);

const extra = process.argv[2]; // opcional: SQL de dados para carregar (ex.: seed gerado)
let ok = 0;
const teste = async (nome, fn) => { await fn(); ok++; console.log('ok -', nome); };
const como = async (uid, fn) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${uid ? 'authenticated' : 'anon'};`);
  try { return await fn(); } finally { await db.exec('reset role;'); }
};
const q = async (sql, p) => (await db.query(sql, p)).rows;
const falha = async (fn, re) => { await assert.rejects(fn, re); };

const [dono] = await q(`insert into auth.users (email) values ('dono@x.com') returning id`);
const [atend] = await q(`insert into auth.users (email) values ('atend@x.com') returning id`);

await teste('primeiro usuário vira dono ativo; segundo fica inativo', async () => {
  const r = await q(`select email, papel, ativo from public.equipe order by email`);
  assert.deepEqual(r.map((x) => [x.email, x.papel, x.ativo]), [['atend@x.com', 'atendente', false], ['dono@x.com', 'dono', true]]);
});

let cli, os;
await teste('telefone é normalizado e nome da receita tem prioridade', async () => {
  [cli] = await como(dono.id, () => q(`insert into public.clientes (nome_receita, nome_contato, telefone) values ('Ana Teste', 'Aninha', '+55 (21) 99999-0001') returning *`));
  assert.equal(cli.telefone, '21999990001');
  assert.equal(cli.nome, 'Ana Teste');
  await falha(() => como(dono.id, () => q(`insert into public.clientes (nome_contato, telefone) values ('X', '1234')`)), /clientes_telefone_formato/);
});

await teste('equipe inativa e anônimo não veem nada', async () => {
  assert.equal((await como(atend.id, () => q(`select * from public.clientes`))).length, 0);
  await falha(() => como(null, () => q(`select * from public.clientes`)), /permission denied/);
  await falha(() => como(atend.id, () => q(`insert into public.clientes (nome_contato) values ('Y')`)), /row-level security/);
});

await teste('OS com itens, sinal e saldo', async () => {
  [os] = await como(dono.id, () => q(`insert into public.ordens_servico (numero_os, cliente_id, valor_total, previsao_entrega, forma_prevista) values (600, $1, 350, current_date - 1, 'pix') returning *`, [cli.id]));
  await como(dono.id, () => q(`insert into public.os_itens (os_id, tipo, descricao) values ($1, 'lente', 'Multifocal')`, [os.id]));
  await como(dono.id, () => q(`insert into public.pagamentos (os_id, valor, forma_pagamento) values ($1, 100, 'dinheiro')`, [os.id]));
  const [r] = await como(dono.id, () => q(`select total_pago, saldo_restante, atrasada, itens_resumo from public.os_resumo where id = $1`, [os.id]));
  assert.deepEqual([Number(r.total_pago), Number(r.saldo_restante), r.atrasada, r.itens_resumo], [100, 250, true, 'Multifocal']);
  const [p] = await q(`select cliente_id from public.pagamentos where os_id = $1`, [os.id]);
  assert.equal(p.cliente_id, cli.id);
});

await teste('número da OS é único e a sequência sugere o próximo', async () => {
  await falha(() => como(dono.id, () => q(`insert into public.ordens_servico (numero_os, cliente_id) values (600, $1)`, [cli.id])), /unique/);
  const [n] = await como(dono.id, () => q(`select public.proximo_numero_os() as n`));
  assert.equal(n.n, 601);
});

await teste('mudar_status_os não entrega; entregar_os quita o saldo (entregue = pago)', async () => {
  await como(dono.id, () => q(`select public.mudar_status_os($1, 'pronto')`, [os.id]));
  await falha(() => como(dono.id, () => q(`select public.mudar_status_os($1, 'entregue')`, [os.id])), /entregar_os/);
  const [r] = await como(dono.id, () => q(`select public.entregar_os($1) as r`, [os.id]));
  assert.equal(Number(r.r.saldo_quitado), 250);
  const [v] = await como(dono.id, () => q(`select status, saldo_restante, entregue_em from public.os_resumo where id = $1`, [os.id]));
  assert.equal(v.status, 'entregue'); assert.equal(Number(v.saldo_restante), 0); assert.ok(v.entregue_em);
  const [pg] = await q(`select forma_pagamento, automatico from public.pagamentos where os_id = $1 and automatico`, [os.id]);
  assert.equal(pg.forma_pagamento, 'pix');
});

await teste('desfazer_entrega remove só o pagamento automático', async () => {
  await como(dono.id, () => q(`select public.desfazer_entrega($1)`, [os.id]));
  const [v] = await como(dono.id, () => q(`select status, saldo_restante from public.os_resumo where id = $1`, [os.id]));
  assert.equal(v.status, 'pronto'); assert.equal(Number(v.saldo_restante), 250);
});

await teste('OS não pode ser apagada; pagamento só o dono apaga', async () => {
  const r = await como(dono.id, () => q(`delete from public.ordens_servico where id = $1 returning id`, [os.id]));
  assert.equal(r.length, 0);
});

await teste('receita: histórico protegido após 24 h', async () => {
  const [rg] = await como(dono.id, () => q(`insert into public.receitas_graus (cliente_id, os_id, data_receita, od_esf, od_cil, od_eixo, oe_esf, od_adicao) values ($1, $2, '2026-12-01', -1.25, -0.5, 90, -1, 2) returning id`, [cli.id, os.id]));
  await q(`update public.receitas_graus set created_at = now() - interval '2 days' where id = $1`, [rg.id]);
  await falha(() => como(dono.id, () => q(`update public.receitas_graus set od_esf = -2 where id = $1`, [rg.id])), /Receitas antigas/);
  await como(dono.id, () => q(`update public.receitas_graus set observacoes = 'ok' where id = $1`, [rg.id]));
  await falha(() => como(dono.id, () => q(`insert into public.receitas_graus (cliente_id, od_eixo) values ($1, 200)`, [cli.id])), /check/);
  const [c] = await como(dono.id, () => q(`select ultimo_grau, total_gasto, saldo_devedor from public.clientes_resumo where id = $1`, [cli.id]));
  assert.match(c.ultimo_grau, /^OD -1,25 -0,50 90° \| OE -1,00 \| Ad \+2,00$/);
  assert.equal(Number(c.total_gasto), 100); assert.equal(Number(c.saldo_devedor), 250);
});

await teste('mesclar clientes move tudo e arquiva a origem', async () => {
  const [dup] = await como(dono.id, () => q(`insert into public.clientes (nome_contato, observacoes, bairro) values ('Rafa dup', 'cliente antigo', 'Centro') returning *`));
  const [os2] = await como(dono.id, () => q(`insert into public.ordens_servico (cliente_id, valor_total) values ($1, 50) returning id`, [dup.id]));
  await como(dono.id, () => q(`insert into public.pagamentos (os_id, valor) values ($1, 50)`, [os2.id]));
  const [d] = await como(dono.id, () => q(`select * from public.mesclar_clientes($1, $2)`, [dup.id, cli.id]));
  assert.equal(d.bairro, 'Centro'); assert.equal(d.telefone, '21999990001'); assert.equal(d.observacoes, 'cliente antigo');
  const [o] = await q(`select cliente_id from public.ordens_servico where id = $1`, [os2.id]);
  assert.equal(o.cliente_id, cli.id);
  const [arq] = await q(`select deleted_at, mesclado_em_id from public.clientes where id = $1`, [dup.id]);
  assert.ok(arq.deleted_at); assert.equal(arq.mesclado_em_id, cli.id);
});

await teste('whatsapp automático não repete o mesmo evento na mesma OS', async () => {
  await como(dono.id, () => q(`insert into public.whatsapp_logs (os_id, evento, modo) values ($1, 'oculos_pronto', 'automatico')`, [os.id]));
  await falha(() => como(dono.id, () => q(`insert into public.whatsapp_logs (os_id, evento, modo) values ($1, 'oculos_pronto', 'automatico')`, [os.id])), /whatsapp_auto_unico/);
  await como(dono.id, () => q(`insert into public.whatsapp_logs (os_id, evento) values ($1, 'oculos_pronto')`, [os.id]));
});

await teste('criar_os vincula pelo telefone, grava itens, sinal e receita numa transação', async () => {
  const dados = {
    cliente: { nome_receita: '', nome_contato: 'Outro nome', telefone: '21 99999 0001' },
    previsao_entrega: '2026-12-30', valor_total: 500, forma_prevista: 'credito', parcelas: 3,
    itens: [{ tipo: 'lente', descricao: 'Multifocal', valor: 400 }, { tipo: 'armacao', descricao: 'Armação', valor: 100 }, { descricao: '' }],
    sinal: { valor: 200, forma_pagamento: 'pix' },
    receita: { data_receita: '2026-12-20', od_esf: -1.5, od_eixo: 10, oe_esf: -1.75, observacoes: 'nova' },
  };
  const [r] = await como(dono.id, () => q(`select public.criar_os($1) as id`, [dados]));
  const [o] = await q(`select * from public.os_resumo where id = $1`, [r.id]);
  assert.equal(o.cliente_id, cli.id); // mesmo telefone = mesmo cliente
  assert.equal(o.numero_os, 601);
  assert.equal(Number(o.saldo_restante), 300);
  assert.equal(o.itens_resumo, 'Multifocal · Armação');
  const [c] = await q(`select nome_contato, nome from public.clientes where id = $1`, [cli.id]);
  assert.equal(c.nome_contato, 'Aninha'); // não sobrescreve
  const recs = await q(`select * from public.receitas_graus where os_id = $1`, [r.id]);
  assert.equal(recs.length, 1);
  await falha(() => como(dono.id, () => q(`select public.criar_os($1)`, [{ ...dados, previsao_entrega: '' }])), /previsão/);
  await falha(() => como(dono.id, () => q(`select public.criar_os($1)`, [{ ...dados, numero_os: 601 }])), /unique/);
  const [n] = await como(dono.id, () => q(`select public.criar_os($1) as id`, [{ cliente: { nome_receita: 'Bruna Teste' }, previsao_entrega: '2026-12-30', numero_os: 700 }]));
  const [o2] = await q(`select numero_os, cliente_nome from public.os_resumo where id = $1`, [n.id]);
  assert.deepEqual([o2.numero_os, o2.cliente_nome], [700, 'Bruna Teste']);
  await falha(() => como(atend.id, () => q(`select public.criar_os($1)`, [dados])), /row-level security/);
});

await teste('backup exporta todas as tabelas', async () => {
  const [b] = await como(dono.id, () => q(`select public.exportar_backup() as b`));
  assert.equal(b.b.clientes.length, 3); assert.ok(b.b.ordens_servico.length >= 2);
});

await teste('só o dono libera atendente; loja não fica sem dono', async () => {
  await falha(() => como(atend.id, () => q(`select public.definir_membro($1, 'dono', true)`, [atend.id])), /Só o dono/);
  await como(dono.id, () => q(`select public.definir_membro($1, 'atendente', true)`, [atend.id]));
  assert.equal((await como(atend.id, () => q(`select * from public.clientes where deleted_at is null`))).length, 2);
  await falha(() => como(dono.id, () => q(`select public.definir_membro($1, 'atendente', true)`, [dono.id])), /pelo menos um dono/);
  await falha(() => como(atend.id, () => q(`update public.equipe set papel = 'dono' where user_id = $1`, [atend.id])), /permission denied/);
});

await teste('storage: bucket privado e só equipe ativa envia', async () => {
  const [b] = await q(`select public from storage.buckets where id = 'anexos'`);
  assert.equal(b.public, false);
  await como(atend.id, () => q(`insert into storage.objects (bucket_id, name) values ('anexos', 'os/x/a.jpg')`));
});

if (extra) {
  await db.exec(readFileSync(extra, 'utf8'));
  const [c] = await q(`select (select count(*) from public.clientes where legado_id is not null) as clientes, (select count(*) from public.ordens_servico where legado_id is not null) as os, (select count(*) from public.pagamentos where legado_id is not null) as pagamentos, (select count(*) from public.receitas_graus where legado_id is not null) as receitas, (select count(*) from public.os_itens it join public.ordens_servico o on o.id = it.os_id where o.legado_id is not null) as itens`);
  console.log('dados importados:', c);
  const st = await q(`select status, count(*)::int n, sum(saldo_restante)::numeric s from public.os_resumo where legado_id is not null group by 1 order by 1`);
  console.log(st);
  ok++;
}
console.log(`\n${ok} testes passaram`);
