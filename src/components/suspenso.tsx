import { telefone } from "@/lib/formato";
import type { Contato } from "@/lib/tipos";
import { linkWhatsApp } from "@/lib/whatsapp";

/** Aviso de quem ainda não foi autorizado ou está com o acesso retirado. Os dados continuam guardados. */
export function Suspenso({ empresa, aguardando, contato, voltar }: { empresa: string; aguardando?: boolean; contato: Contato; voltar: () => void }) {
  const { contato_nome: nome, contato_telefone: tel } = contato;
  return <section role="alert" className="folha entra grid w-full max-w-md gap-4 rounded-[26px] p-6">
    <h1>{aguardando ? "Falta autorizar seu acesso" : "Seu acesso está suspenso"}</h1>
    {aguardando ? <p>Seu e-mail e sua senha já estão cadastrados. Avise{nome ? ` ${nome}` : " quem enviou o convite"} para liberar o acesso da {empresa} e depois entre por aqui.</p>
    : <p>Entre em contato{nome ? ` com ${nome}` : ""} para liberar o acesso da {empresa}. Seus clientes, ordens e fotos continuam guardados.</p>}
    {tel && <a className="botao botao-forte" target="_blank" rel="noopener noreferrer" href={linkWhatsApp(tel, aguardando ? `Olá! Já cadastrei o acesso da ${empresa}. Pode autorizar?` : `Olá! O acesso da ${empresa} ao sistema está suspenso. Pode me ajudar?`)}>{aguardando ? "Avisar no WhatsApp" : "Chamar no WhatsApp"}</a>}
    {tel && <p className="text-center text-tinta-2">ou ligue para <a className="font-semibold whitespace-nowrap text-marca" href={`tel:+55${tel}`}>{telefone(tel)}</a></p>}
    <button className="elo justify-self-center" onClick={voltar}>Voltar para a entrada</button>
  </section>;
}
