#!/usr/bin/env node
// Converte o export da página antiga "Ordens de Serviço — Ótica" (db do artefato Claude)
// para o modelo novo. NÃO grava nada no Supabase: só gera arquivos na pasta do export.
//
// Uso:
//   node scripts/legado/converter.mjs <pasta-do-export>
// A pasta precisa ter: ordens.raw.jsonl, clientes.raw.jsonl e fotos/os-NNN.jpg
// Gera na mesma pasta (fora do git, porque têm dados de clientes):
//   legado-normalizado.json  -> entrada do importar.mjs
//   seed-legado.sql          -> mesma coisa em SQL (para conferir ou colar no SQL Editor)
//   relatorio-conversao.md   -> o que foi convertido e o que precisa de conferência

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const pasta = process.argv[2];
if (!pasta) {
  console.error('Uso: node scripts/legado/converter.mjs <pasta-do-export>');
  process.exit(1);
}

const lerJsonl = (f) =>
  readFileSync(join(pasta, f), 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l))
    .map((x) => ({ id: x.id, ...x.data }));

const ordensRaw = lerJsonl('ordens.raw.jsonl');
const clientesRaw = lerJsonl('clientes.raw.jsonl');

// UUID estável a partir do id antigo (reimportar não duplica).
const uuid = (chave) => {
  const h = createHash('sha1').update('otica-legado:' + chave).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const avisos = [];
const aviso = (os, msg) => avisos.push(`- ${os ? `OS ${os}: ` : ''}${msg}`);

const digitos = (t) => String(t ?? '').replace(/\D/g, '');
function telefone(raw, ref) {
  let d = digitos(raw);
  if (!d) return null;
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  if (d.length === 8 || d.length === 9) {
    aviso(null, `${ref}: telefone "${raw}" sem DDD, gravado com DDD 21 (conferir).`);
    d = '21' + d;
  }
  if (d.length !== 10 && d.length !== 11) {
    aviso(null, `${ref}: telefone "${raw}" fora do padrão, não gravado (ficou na observação).`);
    return null;
  }
  return d;
}

const ETAPAS = ['aguardando', 'laboratorio', 'montagem', 'pronto'];
function forma(texto) {
  const t = String(texto ?? '').toLowerCase();
  if (!t || t.includes('não anotad')) return null;
  if (t.includes('+')) return 'outro';
  if (t.includes('pix')) return 'pix';
  if (t.includes('dinheiro')) return 'dinheiro';
  if (t.includes('déb') || t.includes('deb')) return 'debito';
  if (t.includes('créd') || t.includes('cred')) return 'credito';
  return 'outro';
}
const num = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
function grau(v) {
  const t = String(v ?? '').trim().toLowerCase();
  if (!t) return null;
  if (t.startsWith('pl')) return 0;
  const n = Number(t.replace(',', '.').replace('+', ''));
  return Number.isFinite(n) ? n : null;
}
const eixo = (v) => {
  const n = parseInt(String(v ?? '').replace(/\D/g, ''), 10);
  return Number.isFinite(n) && n >= 0 && n <= 180 ? n : null;
};
const dataSP = (iso) => (iso ? new Date(iso).toISOString() : null);
const ehTeste = (nome) => /^(eueu|wuwu|sjsj|kskd)/i.test(String(nome ?? '').trim());

// ---------------------------------------------------------------- clientes
const clientes = clientesRaw.map((c) => {
  const tel = telefone(c.telefone, `cliente ${c.nomeReceita || c.nomeOS}`);
  return {
  id: uuid('cli:' + c.id),
  legado_id: c.id,
  nome_receita: (c.nomeReceita ?? '').trim(),
  nome_contato: (c.nomeOS ?? '').trim(),
  telefone: tel,
  endereco: c.endereco ?? '',
  bairro: c.bairro ?? '',
  cidade: c.cidade ?? '',
  observacoes: [c.obs, digitos(c.telefone) && !tel ? `Telefone anotado: ${c.telefone}` : '']
    .filter(Boolean)
    .join('\n'),
  origem: 'pagina-claude' + (c.origem ? ` (${c.origem})` : ''),
  created_at: dataSP(c.criadoEm) ?? new Date().toISOString(),
  _teste: ehTeste(c.nomeOS) || ehTeste(c.nomeReceita),
  };
});
const porLegado = new Map(clientes.map((c) => [c.legado_id, c]));

// ---------------------------------------------------------------- ordens
const ordens = [];
const itens = [];
const pagamentos = [];
const receitas = [];
const anexos = [];

for (const o of ordensRaw.sort((a, b) => Number(a.os) - Number(b.os))) {
  const n = Number(o.os);
  const cli = porLegado.get(o.clienteId);
  if (!cli) {
    aviso(o.os, `cliente ${o.clienteId} não existe no export; OS não convertida.`);
    continue;
  }
  // telefone que só estava na OS vai para o cadastro
  const telOs = telefone(o.telefone, `OS ${o.os}`);
  if (telOs && !cli.telefone) cli.telefone = telOs;
  if (o.nomeReceita && !cli.nome_receita) cli.nome_receita = o.nomeReceita.trim();

  const servs = o.servicos ?? [];
  let status;
  let entregueEm = null;
  if (o.entregue) {
    status = 'entregue';
    entregueEm = dataSP(o.entregueEm) ?? dataSP(o.atualizadoEm) ?? dataSP(o.criadoEm);
    if (!o.entregueEm) aviso(o.os, 'entregue sem data de entrega anotada; usei a data do registro.');
  } else if (servs.length) {
    // a OS fica na etapa do item mais atrasado
    status = ETAPAS[Math.min(...servs.map((s) => Math.max(0, ETAPAS.indexOf(String(s.status).toLowerCase()))))];
  } else {
    status = 'aguardando';
  }

  const p = o.pagamento ?? null;
  const total = num(p?.total) ?? 0;
  const sinal = num(p?.sinal) ?? 0;
  const resta = num(p?.resta);
  const textoPago = `${o.obs ?? ''} ${p?.obs ?? ''}`;
  const id = uuid('os:' + o.id);

  ordens.push({
    id,
    legado_id: o.id,
    numero_os: n,
    cliente_id: cli.id,
    nome_na_os: (o.nomeOS ?? '').trim(),
    status,
    data_abertura: o.abertura || (o.criadoEm ?? '').slice(0, 10),
    previsao_entrega: o.previsao || null,
    entregue_em: entregueEm,
    valor_total: total,
    forma_prevista: forma(p?.forma),
    parcelas: num(p?.parcelas),
    observacoes: [o.obs, p?.obs && p.obs !== o.obs ? `Pagamento: ${p.obs}` : '', p?.forma && forma(p.forma) === 'outro' ? `Forma anotada: ${p.forma}` : '']
      .filter(Boolean)
      .join('\n'),
    origem: 'pagina-claude' + (o.origem ? ` (${o.origem})` : ''),
    created_at: dataSP(o.criadoEm) ?? new Date().toISOString(),
    _teste: ehTeste(o.nomeOS) || ehTeste(o.nomeReceita),
  });

  if (!p) aviso(o.os, 'sem dados de pagamento na página antiga.');
  if (total === 0 && p) aviso(o.os, 'valor total não anotado (ficou R$ 0,00).');
  if (!o.previsao) {/* nenhuma OS antiga tem previsão: avisado uma vez no fim */}

  servs.forEach((s, i) => {
    const d = String(s.desc ?? '');
    itens.push({
      id: uuid('item:' + o.id + ':' + (s.id ?? i)),
      os_id: id,
      tipo: /conserto|charneira/i.test(d) ? 'conserto' : /lente|multi|vis[aã]o simples|varilux|vs |blue|space/i.test(d) ? 'lente' : /arma[cç][aã]o/i.test(d) ? 'armacao' : 'servico',
      descricao: d,
      quantidade: 1,
      valor: 0,
      etapa: o.entregue ? 'entregue' : String(s.status ?? 'aguardando').toLowerCase(),
      ordem: i,
    });
  });

  // ---- quanto foi pago
  let pago = 0;
  let motivo = '';
  if (o.entregue) {
    pago = total;
    motivo = 'entregue = pago';
  } else if (resta !== null) {
    pago = Math.max(total - resta, 0);
    motivo = 'total menos o resta anotado';
  } else if (sinal > 0) {
    pago = sinal;
    motivo = 'sinal anotado';
  } else if (/\bpago\b/i.test(textoPago)) {
    pago = total;
    motivo = 'anotado como pago';
    if (total === 0) aviso(o.os, 'anotada como paga, mas sem valor; nenhum pagamento lançado.');
  }
  if (sinal > total && total > 0) aviso(o.os, `sinal (${sinal}) maior que o total (${total}).`);
  if (sinal > 0 && total === 0) aviso(o.os, `sinal de R$ ${sinal} lançado como pagamento; total da OS não anotado.`);

  const quando = dataSP(p?.data ? `${p.data}T12:00:00-03:00` : null) ?? entregueEm ?? `${o.abertura}T12:00:00-03:00`;
  if (o.os === '507') {
    // forma mista anotada na observação: R$ 1.120 no crédito em 3x + R$ 200 em dinheiro
    pagamentos.push(
      { id: uuid('pag:' + o.id + ':1'), legado_id: o.id + ':pag1', os_id: id, cliente_id: cli.id, valor: 1120, forma_pagamento: 'credito', parcelas: 3, pago_em: dataSP(quando), observacoes: 'Crédito Mastercard 3x (PagBank)', automatico: false },
      { id: uuid('pag:' + o.id + ':2'), legado_id: o.id + ':pag2', os_id: id, cliente_id: cli.id, valor: 200, forma_pagamento: 'dinheiro', parcelas: null, pago_em: dataSP(quando), observacoes: '', automatico: false },
    );
  } else if (pago > 0) {
    pagamentos.push({
      id: uuid('pag:' + o.id),
      legado_id: o.id + ':pag',
      os_id: id,
      cliente_id: cli.id,
      valor: Number(pago.toFixed(2)),
      forma_pagamento: forma(p?.forma) ?? 'outro',
      parcelas: num(p?.parcelas),
      pago_em: dataSP(quando),
      observacoes: `Trazido da página antiga (${motivo})`,
      automatico: false,
    });
  }

  // ---- receita
  const r = o.receita;
  if (r && typeof r === 'object') {
    const ad = grau(r.add);
    receitas.push({
      id: uuid('rec:' + o.id),
      legado_id: o.id + ':rec',
      cliente_id: cli.id,
      os_id: id,
      data_receita: r.data || null,
      od_esf: grau(r.lod?.esf), od_cil: grau(r.lod?.cil), od_eixo: eixo(r.lod?.eixo), od_adicao: ad,
      oe_esf: grau(r.loe?.esf), oe_cil: grau(r.loe?.cil), oe_eixo: eixo(r.loe?.eixo), oe_adicao: ad,
      perto_od: r.pod ?? '', perto_oe: r.poe ?? '',
      medico: r.medico ?? '',
      observacoes: r.obs ?? '',
      dados_originais: r,
    });
  }

  // ---- foto
  if (o.foto) {
    const arquivo = `fotos/os-${o.os}.jpg`;
    if (!existsSync(join(pasta, arquivo))) aviso(o.os, `foto ${arquivo} não encontrada na pasta do export.`);
    anexos.push({
      id: uuid('anexo:' + o.foto),
      os_id: id,
      storage_path: `os/${id}/legado-${o.foto}.jpg`,
      tipo_anexo: 'pedido',
      _arquivo_local: arquivo,
    });
  }
}

const testes = [...clientes.filter((c) => c._teste).map((c) => `cliente "${c.nome_receita || c.nome_contato}"`), ...ordens.filter((o) => o._teste).map((o) => `OS ${o.numero_os}`)];
if (testes.length) aviso(null, `parecem testes (nomes sem sentido), importados mesmo assim e marcados na observação: ${testes.join(', ')}.`);
for (const x of [...clientes, ...ordens]) {
  if (x._teste) x.observacoes = [x.observacoes, 'Parece registro de teste da página antiga.'].filter(Boolean).join('\n');
  delete x._teste;
}
aviso(null, 'nenhuma OS antiga tem previsão de entrega; o campo ficou vazio nelas (nas OS novas ele é obrigatório).');

const dados = { gerado_em: new Date().toISOString(), clientes, ordens_servico: ordens, os_itens: itens, receitas_graus: receitas, pagamentos, os_anexos: anexos };
writeFileSync(join(pasta, 'legado-normalizado.json'), JSON.stringify(dados, null, 2));

// ---------------------------------------------------------------- SQL
const lit = (v) => {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (typeof v === 'object') return `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`;
  return `'${String(v).replace(/'/g, "''")}'`;
};
const insert = (tabela, linhas) => {
  if (!linhas.length) return '';
  const cols = Object.keys(linhas[0]).filter((k) => !k.startsWith('_'));
  const vals = linhas.map((l) => `  (${cols.map((c) => lit(l[c])).join(', ')})`).join(',\n');
  return `insert into public.${tabela} (${cols.join(', ')}) values\n${vals}\non conflict (id) do nothing;\n\n`;
};
// entregue_em é exigido para status entregue; a ordem das colunas segue o objeto
const sql =
  `-- Gerado por scripts/legado/converter.mjs em ${dados.gerado_em}\n-- Contém dados de clientes: não versionar.\nbegin;\n\n` +
  insert('clientes', clientes) +
  insert('ordens_servico', ordens) +
  insert('os_itens', itens) +
  insert('receitas_graus', receitas) +
  insert('pagamentos', pagamentos) +
  insert('os_anexos', anexos) +
  `select public.sincronizar_numero_os();\n\ncommit;\n`;
writeFileSync(join(pasta, 'seed-legado.sql'), sql);

// ---------------------------------------------------------------- relatório
const cont = (arr, f) => arr.reduce((m, x) => ((m[f(x)] = (m[f(x)] ?? 0) + 1), m), {});
const relatorio = `# Conversão dos dados da página antiga

Gerado em ${dados.gerado_em}.

| Tabela | Registros |
| --- | --- |
| clientes | ${clientes.length} |
| ordens_servico | ${ordens.length} |
| os_itens | ${itens.length} |
| receitas_graus | ${receitas.length} |
| pagamentos | ${pagamentos.length} |
| os_anexos (fotos) | ${anexos.length} |

OS por etapa: ${Object.entries(cont(ordens, (o) => o.status)).map(([k, v]) => `${k} ${v}`).join(', ')}.

## Regras usadas
- Etapa da OS = etapa do serviço mais atrasado (ex.: OS 503 tem um par em montagem e dois no laboratório, ficou em laboratório; cada item guarda a sua etapa).
- OS entregue = paga (regra de 22/12): o valor total vira um pagamento.
- OS não entregue: pago = total menos o "resta" anotado; sem "resta", vale o sinal; sem sinal e anotada como "pago", vale o total.
- Forma de pagamento: textos como "Cartão de crédito Visa" viram crédito; "Não anotada" fica em branco.
- Telefones normalizados só com dígitos e DDD.
- Fotos vão para o Storage (bucket anexos), nunca para o banco.

## Para conferir
${[...new Set(avisos)].join('\n')}
`;
writeFileSync(join(pasta, 'relatorio-conversao.md'), relatorio);
console.log(relatorio);
