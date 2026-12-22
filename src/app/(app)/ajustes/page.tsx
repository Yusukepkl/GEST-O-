"use client";
import Link from "next/link";
import { useState } from "react";
import { usePerfil } from "@/components/casca";
import { Campo, Espera, Seta, Texto, erroTexto, useAcao, useDados } from "@/components/ui";
import { exportar, importar, listarEquipe, obterConfig, sair, salvarConfig, salvarPerfil } from "@/lib/dados";
import { hoje } from "@/lib/formato";
import type { Config } from "@/lib/tipos";

const MSG = [["msg_confirmacao", "Confirmação da OS"], ["msg_pronto", "Óculos prontos"], ["msg_cobranca", "Lembrete de saldo"]] as const;

export default function Ajustes() {
  const eu = usePerfil(), dono = eu.papel === "dono";
  const { dados, erro, recarregar } = useDados(async () => ({ config: await obterConfig(), equipe: await listarEquipe() }), "ajustes");
  const [rascunho, setC] = useState<Config | null>(null);
  const c = rascunho ?? dados?.config;
  const [passo, setPasso] = useState("");
  const [resultado, setResultado] = useState("");
  const { ocupado, fazer } = useAcao();
  if (!dados || !c) return <Espera erro={erro} tentar={recarregar} />;

  const baixar = () => fazer(async () => {
    try {
      const url = URL.createObjectURL(await exportar(setPasso));
      Object.assign(document.createElement("a"), { href: url, download: `backup-otica-${hoje()}.json` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } finally { setPasso(""); }
  }, "Backup pronto.");
  const trazer = async (f?: File) => {
    if (!f) return;
    setResultado("");
    await fazer(async () => {
      try {
        const r = await importar(f, setPasso);
        setResultado([`${r.ordens_servico} OS, ${r.clientes} clientes, ${r.pagamentos} pagamentos e ${r.fotos} fotos novas.`,
          r.ordens_ignoradas > 0 && `${r.ordens_ignoradas} OS já estavam aqui e ficaram como estavam.`,
          r.fotos_falhas > 0 && `${r.fotos_falhas} fotos não subiram. Importe o mesmo arquivo de novo para tentar outra vez.`].filter(Boolean).join(" "));
      } catch (e) { setResultado(erroTexto(e)); }
      finally { setPasso(""); }
    });
  };

  return <div className="mx-auto grid max-w-3xl gap-4">
    <div className="flex items-center justify-between"><h1>Ajustes</h1><button className="elo" onClick={async () => { await sair(); window.location.href = "/entrar"; }}>Sair da conta</button></div>
    {eu.admin && <Link href="/oticas" className="folha flex items-center justify-between gap-3"><span><strong className="block">Óticas</strong><span className="text-tinta-2">Cadastrar uma ótica, suspender ou liberar o acesso.</span></span><Seta className="size-6 shrink-0 text-marca" /></Link>}
    <Link href="/nova-senha" className="folha flex items-center justify-between gap-3"><span><strong className="block">Trocar minha senha</strong><span className="text-tinta-2">{eu.email}</span></span><Seta className="size-6 shrink-0 text-marca" /></Link>
    {!dono && <p className="folha">Só o dono muda os ajustes e baixa o backup.</p>}
    {dono && <>
      <section className="folha grid gap-4"><h2>Backup e importação</h2>
        <p>O backup leva tudo: ordens, clientes, receitas, pagamentos e fotos. Para importar, use um backup deste sistema ou o da página antiga; importar de novo não duplica.</p>
        <div className="flex flex-wrap gap-2"><button className="botao botao-forte" disabled={ocupado} onClick={baixar}>Baixar backup</button>
          <label className={`botao ${ocupado ? "opacity-45" : ""}`}>Importar arquivo<input type="file" accept=".json,application/json" className="sr-only" disabled={ocupado} onChange={(e) => { void trazer(e.target.files?.[0]); e.target.value = ""; }} /></label></div>
        <p role="status" className="font-semibold empty:hidden">{passo || resultado}</p>
      </section>
      <form className="folha grid gap-4" onSubmit={(e) => { e.preventDefault(); void fazer(() => salvarConfig(eu.empresa_id, { nome_loja: c.nome_loja, msg_confirmacao: c.msg_confirmacao, msg_pronto: c.msg_pronto, msg_cobranca: c.msg_cobranca, whatsapp_automatico: c.whatsapp_automatico }), "Ajustes salvos."); }}>
        <h2>Loja e mensagens</h2>
        <Campo rotulo="Nome da loja"><Texto required valor={c.nome_loja} mudar={(v) => setC({ ...c, nome_loja: v })} /></Campo>
        {MSG.map(([k, r]) => <Campo key={k} rotulo={r}><textarea className="entrada" required value={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.value })} /></Campo>)}
        <p className="text-tinta-2">O sistema troca {"{nome}, {loja}, {os}, {servico}, {previsao}, {saldo} e {valor_saldo}"} pelos dados da OS. {"{saldo}"} só aparece quando falta pagar.</p>
        {eu.whatsapp_liberado && <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-6 shrink-0 accent-marca" checked={c.whatsapp_automatico} onChange={(e) => setC({ ...c, whatsapp_automatico: e.target.checked })} />
          <span>Avisar o cliente sozinho quando a OS ficar pronta <span className="block text-tinta-2">Precisa da Evolution API configurada no Supabase.</span></span></label>}
        <button className="botao botao-forte" disabled={ocupado}>Salvar ajustes</button>
      </form>
      <section className="folha"><h2 className="mb-2">Equipe</h2><p>Só e-mails liberados pelo dono do sistema conseguem criar conta.</p>
        {dados.equipe.map((p) => <div key={p.user_id} className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-linha pt-3">
          <span><strong className="block">{p.email}</strong>{p.user_id === eu.user_id ? "Você, dono" : p.ativo ? (p.papel === "dono" ? "Dono" : "Atendente") : "Esperando liberação"}</span>
          {p.user_id !== eu.user_id && <span className="flex gap-4">
            {p.ativo && <button className="elo" disabled={ocupado} onClick={() => fazer(async () => { await salvarPerfil({ ...p, papel: p.papel === "dono" ? "atendente" : "dono" }); await recarregar(); })}>{p.papel === "dono" ? "Tornar atendente" : "Tornar dono"}</button>}
            <button className={p.ativo ? "elo text-alerta" : "botao"} disabled={ocupado} onClick={() => fazer(async () => { await salvarPerfil({ ...p, ativo: !p.ativo }); await recarregar(); }, p.ativo ? "Acesso bloqueado." : "Acesso liberado.")}>{p.ativo ? "Bloquear" : "Liberar"}</button></span>}
        </div>)}
      </section></>}
  </div>;
}
