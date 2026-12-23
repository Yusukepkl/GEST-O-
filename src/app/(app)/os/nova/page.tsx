import { FormularioOS } from "./formulario";

/** O tipo e lido no servidor: numa pagina estatica ele chegava vazio e Novo conserto abria em Oculos de grau. */
export default async function NovaOS({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  const inicial = (await searchParams).tipo === "conserto" ? "conserto" : "grau";
  return <FormularioOS key={inicial} inicial={inicial} />;
}
