import { cpfValido, digitos, hoje } from "./formato";
import { sb } from "./supabase";
import { converterLegado, ehLegado, type Backup } from "./legado";
import type { Acesso, Anexo, Aviso, Avulso, Cadastro, Cliente, Config, Contato, CpfAnotado, Empresa, EventoOS, Evento, Forma, Grau, Item, Marca, Mensalidade, Ordem, Pagamento, Perfil, Recebimento, Status } from "./tipos";

type Resposta<T> = { data: T | null; error: { message: string; code?: string } | null };
function ok<T>(r: Resposta<T>): T {
  if (r.error) {
    if (/fetch|network|load failed/i.test(r.error.message)) throw new Error("Sem conexão. Confira a internet e tente de novo.");
    throw new Error(r.error.message);
  }
  return r.data as T;
}
/** O Supabase devolve no maximo 1000 linhas por vez. */
async function todas<T>(pagina: (de: number, ate: number) => PromiseLike<Resposta<unknown>>): Promise<T[]> {
  const tudo: T[] = [];
  for (let de = 0; ; de += 1000) {
    const parte = ok(await pagina(de, de + 999)) as T[];
    tudo.push(...parte);
    if (parte.length < 1000) return tudo;
  }
}

const paraGrau = ({ perto_od, perto_oe, ...g }: Grau & { perto_od?: string; perto_oe?: string }): Grau => ({ ...g, od_perto: perto_od || null, oe_perto: perto_oe || null });
type LinhaPagamento = Omit<Pagamento, "detalhe"> & { observacoes: string };
const paraPagamento = <T extends LinhaPagamento>({ observacoes, ...p }: T) => ({ ...p, detalhe: observacoes || null, pago_em: hoje(new Date(p.pago_em)) });

/* ao vivo: outro aparelho mexeu numa OS ou num pagamento, esta tela busca de novo */
const ouvintes = new Set<() => void>();
let canal: ReturnType<typeof sb.channel> | null = null, junta: ReturnType<typeof setTimeout>;
const mudou = () => {
  clearTimeout(junta); // uma entrega mexe na OS e no pagamento: uma busca so para os dois
  junta = setTimeout(() => { if (document.visibilityState === "visible") ouvintes.forEach((f) => f()); }, 400);
};
export function aoMudar(f: () => void): () => void {
  ouvintes.add(f);
  if (!canal) {
    let caiu = false;
    canal = sb.channel("loja");
    for (const table of ["ordens_servico", "pagamentos", "servicos_avulsos"]) canal.on("postgres_changes", { event: "*", schema: "public", table }, mudou);
    canal.subscribe((s) => { if (s !== "SUBSCRIBED") caiu = true; else if (caiu) { caiu = false; mudou(); } }); // o que mudou durante a queda nao e reenviado
  }
  return () => {
    ouvintes.delete(f);
    // trocar de tela nao derruba a conexao
    setTimeout(() => { if (!ouvintes.size && canal) { void sb.removeChannel(canal); canal = null; } }, 5000);
  };
}

/* ordens */
export const listarOrdens = () =>
  todas<Ordem>((a, b) => sb.from("v_ordens").select("*").order("numero_os", { ascending: false }).range(a, b));

export interface FichaOS { ordem: Ordem; itens: Item[]; graus: Grau[]; pagamentos: Pagamento[]; anexos: Anexo[]; eventos: EventoOS[]; avisos: Aviso[] }
export async function obterOS(id: string): Promise<FichaOS> {
  const [ordem, itens, graus, pagamentos, anexos, eventos, avisos] = await Promise.all([
    sb.from("v_ordens").select("*").eq("id", id).maybeSingle(),
    sb.from("os_itens").select("*").eq("os_id", id).order("ordem"),
    sb.from("receitas_graus").select("*").eq("os_id", id).order("created_at", { ascending: false }),
    sb.from("pagamentos").select("*").eq("os_id", id).order("created_at"),
    sb.from("os_anexos").select("*").eq("os_id", id).order("created_at"),
    sb.from("os_eventos").select("id,de,para,created_at").eq("os_id", id).order("created_at"),
    listarAvisos(id),
  ]);
  const o = ok(ordem) as Ordem | null;
  if (!o) throw new Error("Esta OS não foi encontrada.");
  return {
    ordem: o, itens: ok(itens) as Item[], graus: (ok(graus) as Grau[]).map(paraGrau), pagamentos: (ok(pagamentos) as LinhaPagamento[]).map(paraPagamento),
    anexos: await comLinks(ok(anexos) as Anexo[]), eventos: ok(eventos) as EventoOS[], avisos,
  };
}
/** O link vale uma hora e e reaproveitado: buscar a OS de novo nao baixa as fotos outra vez. */
const links = new Map<string, { url: string; ate: number }>();
async function comLinks(anexos: Anexo[]): Promise<Anexo[]> {
  const valido = (a: Anexo) => { const l = links.get(a.storage_path); return l && l.ate > Date.now() ? l.url : undefined; };
  const faltam = anexos.filter((a) => !valido(a)).map((a) => a.storage_path);
  if (faltam.length) {
    const { data } = await sb.storage.from("anexos").createSignedUrls(faltam, 3600);
    data?.forEach((d) => { if (d.path && d.signedUrl) links.set(d.path, { url: d.signedUrl, ate: Date.now() + 50 * 60000 }); });
  }
  return anexos.map((a) => ({ ...a, url: valido(a) }));
}
export const proximoNumero = async () => ok(await sb.rpc("proximo_numero_os")) as number;
/** A chave identifica a tentativa: repetir com a mesma chave devolve a mesma OS. */
export const abrirOS = async (chave: string, p: object) => ok(await sb.rpc("abrir_os_unica", { p_chave: chave, p })) as string;
export const editarOS = async (id: string, p: object) => { ok(await sb.rpc("editar_os", { p_os: id, p })); };
export const trocarCliente = async (os: string, cliente: string) => { ok(await sb.rpc("trocar_cliente", { p_os: os, p_cliente: cliente })); };

/** Devolve um recado quando ha algo a dizer sobre o aviso automatico. */
export async function mudarStatus(id: string, status: Status, receber: Forma | null = null, liberar = false): Promise<string | null> {
  ok(await sb.rpc("mudar_etapa", { p_os: id, p_status: status, p_receber: receber, p_liberar: liberar }));
  return avisarPronto(id, status);
}
/** Muda um servico so; a OS acompanha o mais atrasado. */
export async function mudarEtapaServico(o: Ordem, item: string, etapa: Status): Promise<{ status: Status; aviso: string | null }> {
  const status = ok(await sb.rpc("mudar_etapa_servico", { p_item: item, p_etapa: etapa })) as Status;
  return { status, aviso: status !== o.status ? await avisarPronto(o.id, status) : null };
}
async function avisarPronto(id: string, status: Status): Promise<string | null> {
  if (status !== "pronto" || !(await obterConfig()).whatsapp_automatico) return null;
  const { data, error } = await sb.functions.invoke("aviso-pronto", { body: { os_id: id } });
  if (error || data?.status === "erro") return "O aviso automático não saiu. Avise o cliente pelo botão do WhatsApp.";
  if (data?.status === "pendente") return "Não deu para confirmar se o aviso automático saiu. Confira no WhatsApp.";
  return data?.status === "enviado" ? "Cliente avisado no WhatsApp." : null;
}
export const pagar = async (chave: string, os: string, valor: number, forma: Forma, parcelas: number | null, detalhe: string, data: string) => {
  ok(await sb.rpc("registrar_pagamento_unico", { p_chave: chave, p_os: os, p_valor: valor, p_forma: forma, p_parcelas: parcelas, p_detalhe: detalhe, p_data: data }));
};
export const apagarPagamento = async (id: string) => {
  const r = ok(await sb.from("pagamentos").delete().eq("id", id).select("id")) as unknown[];
  if (!r.length) throw new Error("Só o dono pode apagar pagamentos.");
};
export const registrarReceita = async (cliente: string, os: string | null, g: Grau) => {
  const p = { ...g, perto_od: g.od_perto, perto_oe: g.oe_perto };
  ok(await sb.rpc("registrar_receita", { p_cliente: cliente, p_os: os, p }));
};

/* fotos */
export async function anexar(os: string, foto: Blob, tipo: Anexo["tipo_anexo"]) {
  const caminho = `os/${os}/${crypto.randomUUID()}.jpg`;
  ok(await sb.storage.from("anexos").upload(caminho, foto, { contentType: "image/jpeg" }));
  const r = await sb.from("os_anexos").insert({ os_id: os, storage_path: caminho, tipo_anexo: tipo });
  if (r.error) { await sb.storage.from("anexos").remove([caminho]); ok(r); }
}
export async function removerAnexo(a: Anexo) {
  const r = ok(await sb.from("os_anexos").delete().eq("id", a.id).select("id")) as unknown[];
  if (!r.length) throw new Error("Só o dono pode remover fotos.");
  await sb.storage.from("anexos").remove([a.storage_path]);
}

/* clientes */
const paraCliente = (c: Cliente): Cliente => ({ ...c, ultimo_grau: c.ultimo_grau && paraGrau(c.ultimo_grau) });
export const listarClientes = () =>
  todas<Cliente>((a, b) => sb.from("v_clientes").select("*").order("nome").order("id").range(a, b)).then((l) => l.map(paraCliente));
/** O CPF vem primeiro; sem ele, telefone e depois nome. */
export async function buscarCliente(telefone: string, nome: string, cpf: string): Promise<Cliente | null> {
  const id = ok(await sb.rpc("buscar_cliente", { p_telefone: telefone, p_nome_receita: nome, p_nome_contato: "", p_cpf: cpfValido(cpf) ? digitos(cpf) : null })) as string | null;
  const c = id ? (ok(await sb.from("v_clientes").select("*").eq("id", id).maybeSingle()) as Cliente | null) : null;
  return c && paraCliente(c);
}
export interface FichaCliente { cliente: Cliente; ordens: Ordem[]; graus: Grau[]; pagamentos: Pagamento[] }
export async function obterCliente(id: string): Promise<FichaCliente> {
  const [c, o, g, p] = await Promise.all([
    sb.from("v_clientes").select("*").eq("id", id).maybeSingle(),
    sb.from("v_ordens").select("*").eq("cliente_id", id).order("numero_os", { ascending: false }),
    sb.from("receitas_graus").select("*").eq("cliente_id", id).order("data_receita", { ascending: false, nullsFirst: false }),
    sb.from("pagamentos").select("*").eq("cliente_id", id).order("pago_em", { ascending: false, nullsFirst: false }),
  ]);
  const cliente = ok(c) as Cliente | null;
  if (!cliente) throw new Error("Este cadastro foi excluído ou juntado a outro. Na OS, use Trocar cliente para ligar a um cadastro novo.");
  return { cliente: paraCliente(cliente), ordens: ok(o) as Ordem[], graus: (ok(g) as Grau[]).map(paraGrau), pagamentos: (ok(p) as LinhaPagamento[]).map(paraPagamento) };
}
export const salvarCliente = async (id: string, c: Partial<Cadastro> & { telefone?: string; nome_receita?: string; cpf?: string }) => {
  ok(await sb.from("clientes").update({ ...c, ...(c.telefone !== undefined && { telefone: c.telefone || null }), ...(c.cpf !== undefined && { cpf: digitos(c.cpf) || null }) }).eq("id", id));
};
/** Outra ficha ativa com o mesmo CPF: e a mesma pessoa. */
export const fichaDoCpf = async (cpf: string, menos: string) =>
  ok(await sb.from("v_clientes").select("id,nome,qtd_os").eq("cpf", digitos(cpf)).neq("id", menos).maybeSingle()) as Pick<Cliente, "id" | "nome" | "qtd_os"> | null;
export const cpfsAnotados = async () => ok(await sb.rpc("cpfs_anotados")) as CpfAnotado[];
/** Tira o cadastro da lista. As OS e os pagamentos continuam guardados. */
export const excluirCliente = async (id: string, volta = false) => {
  ok(await sb.from("clientes").update({ deleted_at: volta ? null : new Date().toISOString() }).eq("id", id).is("mesclado_em_id", null));
};
export const mesclar = async (origem: string, destino: string) => { ok(await sb.rpc("juntar_clientes", { p_origem: origem, p_destino: destino })); };

/* caixa */
type PagamentoDoCaixa = LinhaPagamento & { ordens_servico: { numero_os: number }; clientes: { nome: string } };
/** Dias no horario da loja; "ate" fica de fora. */
export async function recebimentosEntre(de: string, ate: string): Promise<Recebimento[]> {
  const [pagos, avulsos] = await Promise.all([
    todas<PagamentoDoCaixa>((a, b) =>
      sb.from("pagamentos").select("*, ordens_servico(numero_os), clientes(nome)")
        .gte("pago_em", `${de}T00:00:00-03:00`).lt("pago_em", `${ate}T00:00:00-03:00`)
        .order("pago_em", { ascending: false }).order("id").range(a, b)),
    avulsosEntre(de, ate),
  ]);
  return [
    ...pagos.map((p) => ({ ...paraPagamento(p), quando: p.pago_em, nome: p.clientes.nome, os: { id: p.os_id, numero: p.ordens_servico.numero_os } })),
    ...avulsos.map((a) => ({ id: a.id, nome: a.nome, valor: a.valor, forma_pagamento: a.forma_pagamento, parcelas: null, detalhe: a.descricao, pago_em: hoje(new Date(a.feito_em)), quando: a.feito_em, os: null })),
  ].sort((a, b) => Date.parse(b.quando) - Date.parse(a.quando));
}

/* servico avulso: sem OS e sem ficha */
export const avulsosEntre = (de: string, ate: string) =>
  todas<Avulso>((a, b) => sb.from("servicos_avulsos").select("*").gte("feito_em", `${de}T00:00:00-03:00`).lt("feito_em", `${ate}T00:00:00-03:00`)
    .order("feito_em", { ascending: false }).order("id").range(a, b));
/** A chave identifica a tentativa: repetir com a mesma chave nao registra em dobro. */
export const registrarAvulso = async (chave: string, a: Pick<Avulso, "nome" | "descricao" | "valor" | "forma_pagamento">) => {
  ok(await sb.rpc("registrar_avulso", { p_chave: chave, p_nome: a.nome, p_descricao: a.descricao, p_valor: a.valor, p_forma: a.forma_pagamento }));
};
export const apagarAvulso = async (id: string) => {
  const r = ok(await sb.from("servicos_avulsos").delete().eq("id", id).select("id")) as unknown[];
  if (!r.length) throw new Error("Só o dono pode apagar um serviço avulso.");
};

/* ajustes, equipe e avisos */
export const obterConfig = async () => ok(await sb.from("configuracoes").select("*").single()) as Config;
export const salvarConfig = async (empresa: string, c: Partial<Config>) => {
  const r = ok(await sb.from("configuracoes").update(c).eq("empresa_id", empresa).select("empresa_id")) as unknown[];
  if (!r.length) throw new Error("Só o dono pode mudar os ajustes.");
};

/* marca da otica: o logo fica num bucket fechado e e baixado uma vez por arquivo */
const paraUrl = (b: Blob) => new Promise<string>((ok, falha) => {
  const r = new FileReader();
  r.onload = () => ok(r.result as string);
  r.onerror = () => falha(new Error("Não consegui ler a imagem."));
  r.readAsDataURL(b);
});
const logos = new Map<string, string>();
async function baixarLogo(caminho: string | null | undefined): Promise<string | null> {
  if (!caminho) return null;
  if (!logos.has(caminho)) {
    const { data } = await sb.storage.from("marcas").download(caminho);
    if (!data) return null; // sem o logo, o nome da loja basta
    logos.set(caminho, await paraUrl(data));
  }
  return logos.get(caminho)!;
}
export async function obterMarca(): Promise<Marca> {
  const c = await obterConfig();
  return { nome: c.nome_loja, contato: c.contato_loja ?? "", logo: await baixarLogo(c.logo_path) };
}
/** Troca ou tira o logo. O arquivo antigo so sai depois que o novo esta gravado. */
export async function trocarLogo(empresa: string, novo: Blob | null) {
  const antigo = (await obterConfig()).logo_path, caminho = novo && `${empresa}/${crypto.randomUUID()}.png`;
  if (novo) ok(await sb.storage.from("marcas").upload(caminho!, novo, { contentType: "image/png" }));
  try { await salvarConfig(empresa, { logo_path: caminho }); }
  catch (e) { if (caminho) await sb.storage.from("marcas").remove([caminho]); throw e; }
  if (antigo) await sb.storage.from("marcas").remove([antigo]);
}
export const meuAcesso = async () => ok(await sb.rpc("meu_acesso")) as Acesso | null;
export const listarEquipe = async () => ok(await sb.from("equipe").select("*").order("created_at")) as Perfil[];
export const salvarPerfil = async (p: Perfil) => { ok(await sb.rpc("definir_membro", { p_user_id: p.user_id, p_papel: p.papel, p_ativo: p.ativo })); };
export const sair = async () => { await sb.auth.signOut(); };
const EVENTO: Record<Evento, Aviso["evento"]> = { confirmacao: "confirmacao_os", pronto: "oculos_pronto", cobranca: "cobranca" };
/** O ultimo aviso deste tipo nesta OS. Os que deram erro nao contam. */
export const ultimoAviso = (avisos: Aviso[], evento: Evento) => avisos.find((a) => a.evento === EVENTO[evento] && a.status_envio !== "erro");
export const listarAvisos = async (os: string) =>
  ok(await sb.from("whatsapp_logs").select("id,evento,modo,status_envio,enviado_em").eq("os_id", os).order("enviado_em", { ascending: false })) as Aviso[];
export const registrarAviso = async (o: Ordem, evento: Evento) => {
  ok(await sb.from("whatsapp_logs").insert({ os_id: o.id, cliente_id: o.cliente_id, telefone: o.telefone, evento: EVENTO[evento], modo: "manual", status_envio: "aberto" }));
};

/* acompanhamento: o que o cliente ve pelo link, sem login */
export type Acompanhamento = "confeccionando" | "pronto" | "encerrado";
/** A OS tem sempre o mesmo codigo; ele nasce na primeira vez que alguem pede o link. */
export const linkDaOS = async (os: string) =>
  `${window.location.origin}/oculos#${ok(await sb.rpc("codigo_da_os", { p_os: os }))}`; // depois do # nada vai para o servidor
/** Entregue, cancelada e codigo errado respondem igual. */
export const acompanhar = async (codigo: string) =>
  ((codigo && (ok(await sb.rpc("acompanhar_oculos", { p_codigo: codigo })) as Acompanhamento | null)) || "encerrado") as Acompanhamento;

/* oticas: so o dono do sistema */
export const listarEmpresas = async () => ok(await sb.rpc("listar_empresas")) as Empresa[];
export type CadastroEmpresa = Pick<Empresa, "nome" | "responsavel" | "telefone">;
export const cadastrarEmpresa = async (e: CadastroEmpresa) => (ok(await sb.from("empresas").insert(e).select("id").single()) as { id: string }).id;
/** Link para a otica cadastrar e-mail e senha. Vale 7 dias, uma vez; o login antigo, se houver, sai. */
export const criarConvite = async (empresa: string) =>
  `${window.location.origin}/entrar#convite=${ok(await sb.rpc("criar_convite", { p_empresa: empresa }))}`; // depois do # nada vai para o servidor
export const cancelarConvite = async (empresa: string) => { ok(await sb.rpc("cancelar_convite", { p_empresa: empresa })); };
export const salvarEmpresa = async (id: string, e: Partial<CadastroEmpresa & { ativa: boolean }>) => {
  const r = ok(await sb.from("empresas").update(e).eq("id", id).select("id")) as unknown[];
  if (!r.length) throw new Error("Só o dono do sistema muda o cadastro das óticas.");
};
export const listarMensalidades = async () => ok(await sb.rpc("listar_mensalidades")) as Mensalidade[];
/** O inicio so vale na primeira vez; sem valor, para de cobrar. */
export const definirMensalidade = async (empresa: string, valor: number | null, dia: number | null, inicio: string | null = null) => {
  ok(await sb.rpc("definir_mensalidade", { p_empresa: empresa, p_valor: valor, p_dia: dia, p_inicio: inicio }));
};
/** O mes vai junto: tocar duas vezes nao paga dois meses. Devolve o id, para desfazer. */
export const pagarMensalidade = async (empresa: string, competencia: string, valor: number, forma: Forma, dia: string) =>
  ok(await sb.rpc("pagar_mensalidade", { p_empresa: empresa, p_competencia: competencia, p_valor: valor, p_forma: forma, p_pago_em: dia })) as string;
export const desfazerMensalidade = async (id: string) => { ok(await sb.rpc("desfazer_mensalidade", { p_id: id })); };
export const obterContato = async () => ok(await sb.from("plataforma").select("contato_nome,contato_telefone").single()) as Contato;
export const salvarContato = async (c: Contato) => {
  const r = ok(await sb.from("plataforma").update(c).eq("id", 1).select("id")) as unknown[];
  if (!r.length) throw new Error("Só o dono do sistema muda o contato.");
};

/* backup */
export async function exportar(passo: (t: string) => void): Promise<Blob> {
  const b = ok(await sb.rpc("exportar_backup")) as Backup;
  b.fotos = {};
  for (const [i, a] of b.os_anexos.entries()) {
    passo(`Baixando foto ${i + 1} de ${b.os_anexos.length}`);
    const { data } = await sb.storage.from("anexos").download(a.storage_path);
    if (!data) continue;
    b.fotos[a.storage_path] = await paraUrl(data);
  }
  return new Blob([JSON.stringify(b)], { type: "application/json" });
}
export interface Importado { clientes: number; ordens_servico: number; ordens_ignoradas: number; pagamentos: number; servicos_avulsos: number; fotos: number; fotos_falhas: number }
export async function importar(arquivo: File, passo: (t: string) => void): Promise<Importado> {
  let b: Backup;
  try { b = JSON.parse(await arquivo.text()); } catch { throw new Error("Este arquivo não é um backup válido."); }
  if (ehLegado(b)) b = converterLegado(b as never);
  const { fotos = {}, ...dados } = b;
  passo("Gravando ordens e clientes");
  const r = ok(await sb.rpc("importar_dados", { p: dados })) as Importado;
  r.fotos = 0; r.fotos_falhas = 0;
  const lista = Object.entries(fotos);
  for (const [i, [caminho, url]] of lista.entries()) {
    passo(`Enviando foto ${i + 1} de ${lista.length}`);
    const { error } = await sb.storage.from("anexos").upload(caminho, await (await fetch(url)).blob(), { contentType: "image/jpeg" });
    if (!error) r.fotos++;
    else if (!/exists|duplicate/i.test(error.message)) r.fotos_falhas++;
  }
  return r;
}
