import { digitos } from "./formato";
export { montarMensagem } from "../../supabase/functions/_shared/mensagens";

export const linkWhatsApp = (tel: string, texto: string) =>
  `https://wa.me/55${digitos(tel)}?text=${encodeURIComponent(texto)}`;
