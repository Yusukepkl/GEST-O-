"use client";
import { Bancada } from "@/components/bancada";
import { usePerfil } from "@/components/casca";
import { AvisoMensalidades } from "@/components/mensalidade";

export default function Oficina() {
  const { admin } = usePerfil();
  return <Bancada tipo="grau" aviso={admin && <AvisoMensalidades />} />;
}
