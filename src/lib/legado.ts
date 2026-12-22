// Converte o backup da pagina antiga ("Ordens de Servico - Otica") para o formato deste sistema.
// Os ids saem sempre iguais para o mesmo registro: importar de novo nao duplica.
import { adivinharTipo, lerGrau, normalizarTelefone, telefoneValido } from "./formato";
import type { Forma, Status } from "./tipos";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Backup {
  versao: 1; clientes: any[]; ordens_servico: any[]; os_itens: any[];
  receitas_graus: any[]; pagamentos: any[]; os_anexos: any[]; whatsapp_logs: any[];
  fotos?: Record<string, string>;
}

export function idFixo(texto: string): string {
  let h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a];
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    h = [h[1] ^ Math.imul(h[0] ^ c, 597399067), h[2] ^ Math.imul(h[1] ^ c, 2869860233),
         h[3] ^ Math.imul(h[2] ^ c, 951274213), h[0] ^ Math.imul(h[3] ^ c, 2716044179)];
  }
  for (let i = 0; i < 4; i++) h = h.map((v, k) => Math.imul(v ^ (v >>> 15) ^ h[(k + 1) % 4], 2246822519));
  const x = h.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-5${x.slice(13, 16)}-a${x.slice(17, 20)}-${x.slice(20, 32)}`;
}

const ETAPAS: Record<string, Status> = { AGUARDANDO: "aguardando", LABORATORIO: "laboratorio", MONTAGEM: "montagem", PRONTO: "pronto" };
const ORDEM: Status[] = ["aguardando", "laboratorio", "montagem", "pronto"];
const txt = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const dia = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const junta = (...p: (string | null | false)[]) => p.filter(Boolean).join("\n") || null;

export function lerForma(t: string): Forma {
  const s = t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (s.includes("pix")) return "pix";
  if (s.includes("debito")) return "debito";
  if (s.includes("credito")) return "credito";
  if (s.includes("dinheiro")) return "dinheiro";
  return "outro";
}

function saldoAntigo(p: any): number {
  if (p.resta !== undefined && p.resta !== null) return p.resta === "" ? 0 : Math.max(0, Number(p.resta) || 0);
  return Math.max(0, (Number(p.total) || 0) - (Number(p.sinal) || 0));
}

function pagamentosDe(o: any, osId: string, clienteId: string): any[] {
  const p = o.pagamento;
  if (!p) return [];
  const total = Number(p.total) || 0, sinal = Number(p.sinal) || 0;
  // regra da loja: OS entregue conta como paga
  const pago = total ? total - (o.entregue ? 0 : saldoAntigo(p)) : sinal;
  const formaEscrita = txt(p.forma) && p.forma !== "Não anotada" ? p.forma.trim() : null;
  const parcelas = Number(p.parcelas) || null;
  const diaPadrao = dia(o.entregueEm) ?? dia(o.abertura) ?? dia(o.criadoEm); // sem data anotada: a da entrega ou a da abertura
  const base = { os_id: osId, cliente_id: clienteId, created_at: o.criadoEm };
  const linhas: any[] = [];
  const add = (valor: number, forma: Forma, detalhe: string | null, em: string | null, parc: number | null) => {
    if (valor > 0) linhas.push({ id: idFixo(`pg:${o.id}:${linhas.length}`), ...base, valor, forma_pagamento: forma, observacoes: detalhe, pago_em: `${em ?? diaPadrao}T12:00:00-03:00`, parcelas: parc });
  };
  const partes = /R\$ ?([\d.,]+) no crédito.*?R\$ ?([\d.,]+) em dinheiro/i.exec(p.obs ?? "");
  const num = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
  if (partes && num(partes[1]) + num(partes[2]) === total && !sinal) {
    add(num(partes[1]), "credito", junta(formaEscrita, txt(p.obs)), dia(p.data), parcelas);
    add(num(partes[2]), "dinheiro", null, dia(p.data), null);
    return linhas;
  }
  const forma = lerForma(formaEscrita ?? "");
  const nota = junta(formaEscrita ?? "Forma não anotada", txt(p.obs));
  const doSinal = Math.min(sinal, pago || sinal);
  add(doSinal, pago > doSinal ? "outro" : forma, pago > doSinal ? "Sinal" : junta("Sinal", nota), null, null);
  add(Math.round((pago - doSinal) * 100) / 100, forma, nota, dia(p.data), parcelas);
  return linhas;
}

function receita(r: any, chave: string, clienteId: string, osId: string | null, criado: string): any | null {
  if (!r) return null;
  const sobras: string[] = [];
  const n = (v: unknown, nome: string) => {
    if (!txt(v)) return null;
    const x = lerGrau(String(v));
    if (x === null) sobras.push(`${nome}: ${v}`);
    return x;
  };
  const eixo = (v: unknown, nome: string) => {
    const x = n(String(v ?? "").replace("°", ""), nome);
    return x === null ? null : Math.round(x);
  };
  const od = r.lod ?? {}, oe = r.loe ?? {}, add = n(r.add, "Adição");
  const saida = {
    id: idFixo(`rx:${chave}`), cliente_id: clienteId, os_id: osId, created_at: criado,
    data_receita: dia(r.data), medico: txt(r.medico),
    od_esf: n(od.esf, "OD esf"), od_cil: n(od.cil, "OD cil"), od_eixo: eixo(od.eixo, "OD eixo"), od_adicao: add,
    od_prisma: txt(od.pri), perto_od: txt(r.pod),
    oe_esf: n(oe.esf, "OE esf"), oe_cil: n(oe.cil, "OE cil"), oe_eixo: eixo(oe.eixo, "OE eixo"), oe_adicao: add,
    oe_prisma: txt(oe.pri), perto_oe: txt(r.poe),
  };
  const vazia = Object.entries(saida).every(([k, v]) => v === null || ["id", "cliente_id", "os_id", "created_at"].includes(k));
  if (vazia && !sobras.length && !txt(r.obs)) return null;
  return { ...saida, observacoes: junta(txt(r.obs), ...sobras) };
}

export function ehLegado(b: any): boolean {
  return Array.isArray(b?.ordens) && Array.isArray(b?.clientes);
}

export function converterLegado(b: { ordens: any[]; clientes: any[] }): Backup {
  const s: Backup = { versao: 1, clientes: [], ordens_servico: [], os_itens: [], receitas_graus: [], pagamentos: [], os_anexos: [], whatsapp_logs: [] };
  const porId = new Map<string, any>();
  const novoCliente = (c: any) => {
    const ok = telefoneValido(c.telefone ?? "");
    const x = {
      id: idFixo(`cli:${c.id}`), nome_receita: txt(c.nomeReceita), nome_contato: txt(c.nomeOS),
      telefone: ok ? normalizarTelefone(c.telefone) : null,
      endereco: txt(c.endereco), bairro: txt(c.bairro), cidade: txt(c.cidade),
      observacoes: junta(txt(c.obs), !ok && !!txt(c.telefone) && `Telefone sem DDD: ${c.telefone.trim()}`),
      legado_id: String(c.id), origem: c.origem ?? "página antiga", created_at: c.criadoEm ?? new Date().toISOString(),
    };
    s.clientes.push(x); porId.set(c.id, x);
    for (const r of c.receitas ?? []) {
      const g = receita(r, `${c.id}:${r.id}`, x.id, null, x.created_at);
      if (g) s.receitas_graus.push(g);
    }
    return x;
  };
  b.clientes.forEach(novoCliente);

  for (const o of b.ordens) {
    const numero = Number(o.os);
    if (!Number.isInteger(numero) || numero <= 0) throw new Error(`O número da OS "${o.os}" não é válido.`);
    const cli = porId.get(o.clienteId) ?? novoCliente({ ...o, id: `da-os-${o.id}`, obs: "", receitas: [] });
    if (!cli.telefone && telefoneValido(o.telefone ?? "")) cli.telefone = normalizarTelefone(o.telefone);
    const outroTelefone = txt(o.telefone) && normalizarTelefone(o.telefone) !== cli.telefone
      && !(cli.observacoes ?? "").includes(o.telefone.trim()) ? `Telefone na OS: ${o.telefone.trim()}` : null;
    const id = idFixo(`os:${o.id}`), servicos: any[] = o.servicos ?? [];
    const etapas = servicos.map((x) => ETAPAS[x.status] ?? "aguardando");
    const conserto = !o.receita && servicos.length > 0 && servicos.every((x) => /consert/i.test(x.desc ?? ""));
    if (conserto) etapas.forEach((e, i) => { if (e !== "pronto") etapas[i] = "aguardando"; }); // conserto nao passa por laboratorio nem montagem
    const status: Status = o.entregue ? "entregue" : etapas.length ? ORDEM[Math.min(...etapas.map((e) => ORDEM.indexOf(e)))] : "aguardando";
    const pgs = pagamentosDe(o, id, cli.id);
    s.pagamentos.push(...pgs);
    // etapas diferentes dentro da mesma OS: vale a mais atrasada, e o detalhe fica anotado
    const misto = !o.entregue && new Set(etapas).size > 1
      && "Etapa de cada serviço na importação: " + servicos.map((x, i) => `${x.desc} (${etapas[i]})`).join(", ");
    s.ordens_servico.push({
      id, numero_os: numero, cliente_id: cli.id, tipo: conserto ? "conserto" : "grau", status, nome_na_os: txt(o.nomeOS),
      data_abertura: dia(o.abertura) ?? dia(o.criadoEm), previsao_entrega: dia(o.previsao),
      entregue_em: o.entregue ? o.entregueEm ?? o.criadoEm : null, valor_total: Number(o.pagamento?.total) || 0,
      observacoes: junta(txt(o.obs), outroTelefone, misto, !pgs.length && !!txt(o.pagamento?.obs) && `Pagamento: ${o.pagamento.obs.trim()}`),
      legado_id: String(o.id), origem: o.origem ?? "página antiga", created_at: o.criadoEm,
    });
    servicos.forEach((x, i) => {
      const d = txt(x.desc);
      if (d) s.os_itens.push({ id: idFixo(`it:${o.id}:${x.id ?? i}`), os_id: id, tipo: adivinharTipo(d), descricao: d, valor: 0, ordem: i, etapa: etapas[i] });
    });
    const g = receita(o.receita, `os:${o.id}`, cli.id, id, o.criadoEm);
    if (g) s.receitas_graus.push(g);
    if (o.foto) s.os_anexos.push({ id: idFixo(`ft:${o.foto}`), os_id: id, storage_path: `os/${id}/legado-${o.foto}.jpg`, tipo_anexo: "pedido", created_at: o.criadoEm });
  }
  return s;
}
