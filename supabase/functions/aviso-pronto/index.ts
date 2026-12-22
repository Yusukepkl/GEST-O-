// Avisa o cliente, pela Evolution API, que os oculos estao prontos.
// Segredos no Supabase: EVOLUTION_API_URL, EVOLUTION_API_KEY, EVOLUTION_INSTANCE.
import { createClient } from "npm:@supabase/supabase-js@2.50.4";
import { montarMensagem } from "../_shared/mensagens.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  // Usa a conta de quem chamou: as regras de acesso do banco continuam valendo.
  const chave = Deno.env.get("SUPABASE_ANON_KEY")!;
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, chave, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const url = Deno.env.get("EVOLUTION_API_URL"), apikey = Deno.env.get("EVOLUTION_API_KEY"), instancia = Deno.env.get("EVOLUTION_INSTANCE");
  if (!url || !apikey || !instancia) return json({ status: "erro", erro: "Evolution API não configurada" });

  const { os_id } = await req.json().catch(() => ({}));
  if (typeof os_id !== "string") return json({ erro: "os_id ausente" }, 400);

  // A reserva no banco impede o segundo envio do mesmo aviso.
  const { data: log, error } = await sb.rpc("reservar_aviso_pronto", { p_os: os_id });
  if (error) return json({ erro: error.message }, 403);
  if (!log) return json({ status: "ignorado" });

  const [{ data: o }, { data: c }] = await Promise.all([
    sb.from("v_ordens").select("*").eq("id", os_id).single(),
    sb.from("configuracoes").select("*").single(),
  ]);
  let status = "erro", erro: string | null = null;
  if (!o || !c) erro = "Não consegui ler a OS";
  else {
    const text = montarMensagem(c.msg_pronto, {
      nome: o.cliente_nome, loja: c.nome_loja, os: o.numero_os, servico: o.resumo,
      previsao: o.previsao_entrega, saldo: Number(o.saldo_restante),
    });
    try {
      const r = await fetch(`${url.replace(/\/$/, "")}/message/sendText/${encodeURIComponent(instancia)}`, {
        method: "POST", headers: { "Content-Type": "application/json", apikey },
        body: JSON.stringify({ number: `55${o.telefone}`, text }), signal: AbortSignal.timeout(20000),
      });
      if (r.ok) status = "enviado";
      else {
        // 4xx: recusada, pode tentar de novo. 5xx: pode ter saido, fica pendente e nao repete.
        status = r.status < 500 ? "erro" : "pendente";
        erro = `Evolution respondeu ${r.status}`;
      }
    } catch (e) { status = "pendente"; erro = String(e).slice(0, 200); }
  }
  await sb.from("whatsapp_logs").update({ status_envio: status, detalhe: erro ?? "" }).eq("id", log);
  return json({ status });
});
