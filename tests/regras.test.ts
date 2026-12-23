import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { montarComprovante } from "../src/lib/comprovante";
import { areaDoLogo } from "../src/lib/foto";
import { adivinharTipo, cpf, cpfValido, lerGrau, lerValor, normalizarTelefone, prazoEm, resumoGrau, telefoneValido } from "../src/lib/formato";
import { converterLegado, lerForma } from "../src/lib/legado";
import { mensagemMensalidade, prazoMensalidade, resumoMensalidades, situacaoMensalidade } from "../src/lib/mensalidade";
import { colunas, diasParado, faixa, fechar, somar } from "../src/lib/periodo";
import type { Ordem } from "../src/lib/tipos";
import { linkWhatsApp, montarMensagem } from "../src/lib/whatsapp";

test("valores e telefones brasileiros", () => {
  assert.equal(lerValor("1.250,50"), 1250.5);
  assert.equal(lerValor("1.250"), 1250);
  assert.equal(lerValor("350.5"), 350.5);
  assert.equal(lerValor(""), null);
  assert.equal(normalizarTelefone("+55 (21) 98888-7777"), "21988887777");
  assert.ok(!telefoneValido("98888-7777"));
});

test("prazo sugerido nao cai em feriado", () => {
  assert.equal(prazoEm(3, "2026-12-22"), "2026-12-26");
  assert.equal(prazoEm(7, "2026-12-22"), "2026-12-29");
});

test("graus", () => {
  assert.equal(lerGrau("-1,25"), -1.25);
  assert.equal(lerGrau("Plano"), 0);
  assert.equal(lerGrau("abc"), null);
  assert.equal(resumoGrau({ od_esf: 0, od_cil: -0.5, od_eixo: 112, oe_esf: 1.5 } as never), "OD Plano -0,50 112°  OE +1,50");
});

test("mensagens do WhatsApp: saldo so aparece quando existe", () => {
  const d = { nome: "Helena Prado", loja: "Ótica", os: 7, servico: "", previsao: null, saldo: 0 };
  assert.equal(montarMensagem("Oi, {nome}! OS {os} pronta.{saldo}", d), "Oi, Helena! OS 7 pronta.");
  assert.match(montarMensagem("OS {os} pronta.{saldo}", { ...d, saldo: 170 }), /Falta acertar R\$ 170,00/);
  assert.equal(linkWhatsApp("(21) 98888-7777", "a&b"), "https://wa.me/5521988887777?text=a%26b");
});

const os = (x: object) => ({ id: "a", os: "10", nomeOS: "Ana", nomeReceita: "", telefone: "", abertura: "2026-12-01", previsao: "", obs: "", servicos: [], receita: null, pagamento: null, clienteId: "c", entregue: false, entregueEm: null, criadoEm: "2026-12-01T12:00:00Z", ...x });
const cli = { id: "c", nomeOS: "Ana", nomeReceita: "", telefone: "", criadoEm: "2026-12-01T12:00:00Z", receitas: [] };
const conv = (x: object) => converterLegado({ ordens: [os(x)], clientes: [cli] });

test("importacao da pagina antiga", () => {
  assert.equal(lerForma("Cartão de débito"), "debito");
  assert.deepEqual(conv({}), conv({}), "importar de novo gera os mesmos ids");
  const pg = (x: object) => conv(x).pagamentos.map((p) => [p.valor, p.forma_pagamento]);
  assert.deepEqual(pg({ pagamento: { total: 350, sinal: 100, resta: 250, forma: "Pix" } }), [[100, "pix"]]);
  assert.deepEqual(pg({ entregue: true, entregueEm: "2026-12-02T12:00:00Z", pagamento: { total: 350, sinal: 100, resta: 250, forma: "Dinheiro" } }), [[100, "outro"], [250, "dinheiro"]], "entregue conta como paga");
  assert.deepEqual(pg({ pagamento: { total: 1320, sinal: 0, resta: 0, forma: "Crédito + dinheiro", obs: "R$ 1.120,00 no crédito em 3x e R$ 200,00 em dinheiro." } }), [[1120, "credito"], [200, "dinheiro"]]);
  const s = conv({ servicos: [{ id: "1", desc: "Lente", status: "PRONTO" }, { id: "2", desc: "Armação", status: "MONTAGEM" }] });
  assert.equal(s.ordens_servico[0].status, "montagem", "vale a etapa mais atrasada");
  assert.match(s.ordens_servico[0].observacoes, /Lente \(pronto\)/);
  assert.match(conv({ telefone: "98888-7777" }).ordens_servico[0].observacoes, /98888-7777/, "telefone sem DDD nao se perde");
});

test("importacao: OS so de conserto", () => {
  const c = conv({ servicos: [{ id: "1", desc: "1 conserto de charneira", status: "LABORATORIO" }] });
  assert.deepEqual([c.ordens_servico[0].tipo, c.ordens_servico[0].status, c.os_itens[0].etapa], ["conserto", "aguardando", "aguardando"]);
  const m = conv({ servicos: [{ id: "1", desc: "Conserto", status: "LABORATORIO" }, { id: "2", desc: "Lente", status: "LABORATORIO" }] });
  assert.deepEqual([m.ordens_servico[0].tipo, m.ordens_servico[0].status], ["grau", "laboratorio"], "com lente junto continua grau");
});

test("caixa: dia, semana, mes e ano", () => {
  const base = "2026-12-22"; // terca
  assert.deepEqual(faixa("dia", -1, base), { de: "2026-12-21", ate: "2026-12-22", nome: "Ontem" });
  assert.deepEqual(faixa("semana", 0, base), { de: "2026-12-21", ate: "2026-12-28", nome: "Esta semana" });
  assert.deepEqual(faixa("semana", 0, "2026-12-27"), { de: "2026-12-21", ate: "2026-12-28", nome: "Esta semana" }); // domingo fecha a semana
  assert.deepEqual(faixa("mes", 1, base), { de: "2027-01-01", ate: "2027-02-01", nome: "Janeiro 2027" });
  assert.deepEqual(faixa("mes", -1, "2027-01-31"), { de: "2026-12-01", ate: "2027-01-01", nome: "Dezembro 2026" });
  assert.deepEqual(faixa("ano", -1, base), { de: "2025-01-01", ate: "2026-01-01", nome: "2025" });
});

test("caixa: as barras somam o mesmo que o periodo", () => {
  const base = "2026-12-22";
  const pagos = [{ pago_em: "2026-12-01", valor: 0.1 }, { pago_em: "2026-12-21", valor: 0.2 }, { pago_em: "2026-12-31", valor: 50 }];
  const mes = colunas("mes", 0, pagos, base);
  assert.equal(mes.length, 31);
  assert.equal(somar(mes), 50.3);
  assert.equal(mes[20].valor, 0.2);
  assert.equal(mes[20].n, -1);
  assert.equal(colunas("mes", -10, [], base).length, 28);
  const ano = colunas("ano", 0, pagos, base);
  assert.deepEqual([ano.length, ano[11].valor, ano[11].n, ano[0].nome], [12, 50.3, 0, "Janeiro 2026"]);
  assert.deepEqual(colunas("semana", 0, pagos, base).map((c) => c.valor), [0.2, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(colunas("dia", 0, pagos, base), []);
});

test("caixa: fechamento junta credito e debito em cartao", () => {
  const p = (forma_pagamento: string, valor: number) => ({ forma_pagamento, valor }) as never;
  assert.deepEqual(fechar([p("pix", 0.1), p("pix", 0.2), p("credito", 100), p("debito", 50.5), p("dinheiro", 20), p("outro", 5)]),
    { pix: 0.3, cartao: 150.5, credito: 100, debito: 50.5, dinheiro: 20, outro: 5, total: 175.8 });
  assert.equal(fechar([]).total, 0);
});

test("conserto parado: so depois de 3 dias em Aguardando", () => {
  const o = (x: object) => ({ tipo: "conserto", status: "aguardando", aberta_em: "2026-12-18", ...x }) as never;
  const base = "2026-12-22";
  assert.equal(diasParado(o({}), base), 4);
  assert.equal(diasParado(o({ aberta_em: "2026-12-19" }), base), 0, "no terceiro dia ainda nao avisa");
  assert.equal(diasParado(o({ status: "pronto" }), base), 0);
  assert.equal(diasParado(o({ tipo: "grau" }), base), 0);
});

const mens = (x: object) => ({ empresa_id: "a", valor: 100, dia: 10, competencia: "2026-12-01", vence_em: "2026-12-10", vencidas: 0, abertas_no_mes: 1, suspensa: false, pagas: [], ...x });
test("mensalidades: atrasada, perto de vencer e em dia", () => {
  const atrasada = mens({ vencidas: 1 });
  assert.equal(situacaoMensalidade(atrasada, "2026-12-22"), "atrasada");
  assert.equal(prazoMensalidade(atrasada, "2026-12-22"), "Venceu em 10/12, há 12 dias");
  assert.equal(prazoMensalidade(mens({ vencidas: 2, competencia: "2026-11-01", vence_em: "2026-11-10", abertas_no_mes: 2 }), "2026-12-22"), "2 meses atrasados, desde 10/11");
  assert.equal(situacaoMensalidade(mens({}), "2026-12-10"), "vence");
  assert.equal(prazoMensalidade(mens({}), "2026-12-10"), "Vence hoje");
  assert.equal(prazoMensalidade(mens({}), "2026-12-09"), "Vence amanhã");
  assert.equal(situacaoMensalidade(mens({}), "2026-12-05"), "vence");
  assert.equal(situacaoMensalidade(mens({}), "2026-12-04"), "em-dia");
  assert.equal(situacaoMensalidade(mens({ valor: null, vence_em: null }), "2026-12-04"), "sem");
  assert.equal(situacaoMensalidade(undefined, "2026-12-04"), "sem");
});
test("mensalidades: somas do mes e mensagem de cobranca", () => {
  const pago = { id: "p", competencia: "2026-12-01", valor: 80, forma: "pix" as const, pago_em: "2026-12-03" };
  const r = resumoMensalidades([mens({ vencidas: 1 }), mens({ vence_em: "2026-12-28" }), mens({ competencia: "2027-01-01", vence_em: "2027-01-10", abertas_no_mes: 0, pagas: [pago, { ...pago, pago_em: "2026-11-03" }] })], "2026-12-22");
  assert.deepEqual(r, { recebido: 80, atrasado: 100, aVencer: 100 });
  const otica = { nome: "Ótica Dois", responsavel: "Bia" };
  assert.match(mensagemMensalidade(otica, mens({ vencidas: 1 }), "2026-12-22"), /^Olá, Bia! A mensalidade de dezembro da Ótica Dois, de R\$\s100,00, venceu em 10\/12\./);
  assert.match(mensagemMensalidade(otica, mens({ vence_em: "2026-12-25" }), "2026-12-22"), /vence em 25\/12\./);
  assert.match(mensagemMensalidade(otica, mens({ vencidas: 2, vence_em: "2026-11-10" }), "2026-12-22"), /2 mensalidades .* R\$\s200,00/);
  assert.match(mensagemMensalidade(otica, mens({ vencidas: 1, suspensa: true }), "2026-12-22"), /para eu liberar o acesso/);
});

const OS_TESTE: Ordem = { id: "1", numero_os: 513, tipo: "grau", cliente_id: "1", status: "montagem", nome_na_os: null, aberta_em: "2026-12-20", previsao_entrega: "2026-12-28", entregue_em: null,
  valor_total: 480, observacoes: "nota interna", created_at: "2026-12-20", cliente_nome: "Conceição 😀 Araújo", telefone: "21988887777", total_pago: 200, saldo_restante: 280, atrasada: false, resumo: "" };
const lerPdf = async (b: Blob) => Buffer.from(await b.arrayBuffer()).toString("latin1");

test("comprovante: valores, sem anotacao interna nem simbolo quebrado", async () => {
  const marca = { nome: "Ótica Teste", contato: "Rua A, 1", logo: null };
  const pago = { id: "p", os_id: "1", cliente_id: "1", valor: 200, forma_pagamento: "credito" as const, parcelas: 2, detalhe: "segredo", pago_em: "2026-12-20", created_at: "" };
  const t = await lerPdf(await montarComprovante({ marca, ordem: OS_TESTE, itens: [{ tipo: "lente", descricao: "Multifocal", valor: 480 }], pagamentos: [pago] }));
  assert.ok(t.startsWith("%PDF-"));
  for (const x of ["\u00d3tica Teste", "OS 513", "Multifocal", "Concei\u00e7\u00e3o  Ara\u00fajo", "em 2x", "Falta pagar", "R$ 480,00", "R$ 200,00", "R$ 280,00"]) assert.ok(t.includes(x), x);
  for (const x of ["nota interna", "segredo"]) assert.ok(!t.includes(x), x);
  const q = await lerPdf(await montarComprovante({ marca, ordem: { ...OS_TESTE, total_pago: 480, saldo_restante: 0 }, itens: Array.from({ length: 40 }, (_, i) => ({ tipo: "outro" as const, descricao: `Item ${i}`, valor: 12 })), pagamentos: [] }));
  assert.ok(q.includes("Tudo pago") && !q.includes("Falta pagar") && /folha 2 de \d/.test(q) && q.includes("Item 39"));
});

test("comprovante: usa as letras do site quando elas chegam", async () => {
  const [normal, bold] = ["texto", "forte"].map((n) => readFileSync(`public/fontes/hanken-${n}.ttf`).toString("base64"));
  const t = await lerPdf(await montarComprovante({ marca: { nome: "Ótica", contato: "", logo: null }, ordem: OS_TESTE, itens: [], pagamentos: [] }, new Date(), { normal, bold }));
  assert.ok(t.includes("Hanken"));
});

test("logo: corta a sobra e reconhece logo claro", () => {
  const img = (fundo: number[], tinta: number[]) => {
    const data = new Uint8ClampedArray(10 * 10 * 4);
    for (let i = 0; i < 100; i++) data.set(i % 10 >= 3 && i % 10 < 7 && i >= 20 && i < 50 ? tinta : fundo, i * 4);
    return { data, width: 10, height: 10 };
  };
  assert.deepEqual(areaDoLogo(img([255, 255, 255, 255], [10, 90, 70, 255])), { x: 3, y: 2, l: 4, a: 3, claro: false });
  assert.deepEqual(areaDoLogo(img([0, 0, 0, 0], [255, 255, 255, 255])), { x: 3, y: 2, l: 4, a: 3, claro: true });
  assert.throws(() => areaDoLogo(img([255, 255, 255, 255], [255, 255, 255, 255])), /em branco/);
});

test("CPF: confere os digitos e escreve com pontos", () => {
  assert.ok(cpfValido("529.982.247-25"));
  assert.ok(!cpfValido("529.982.247-24") && !cpfValido("111.111.111-11") && !cpfValido("5299822472") && !cpfValido(null));
  assert.equal(cpf("5299"), "529.9");
  assert.equal(cpf("52998224725999"), "529.982.247-25");
});

test("limpar lentes e servico, nao lente nova", () => {
  assert.equal(adivinharTipo("Limpar lentes"), "servico");
  assert.equal(adivinharTipo("Troca de lentes"), "lente");
});
