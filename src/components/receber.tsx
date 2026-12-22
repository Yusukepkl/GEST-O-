"use client";
import { useState } from "react";
import { pagar } from "@/lib/dados";
import { dinheiro, escreverValor, hoje, lerValor } from "@/lib/formato";
import { FORMA, type Forma, type Ordem } from "@/lib/tipos";
import { Campo, Janela, Texto, useAcao, recado } from "./ui";

export function EscolhaForma({ forma, mudar }: { forma: Forma; mudar: (f: Forma) => void }) {
  return <div role="radiogroup" aria-label="Forma de pagamento" className="flex flex-wrap gap-2">
    {(Object.keys(FORMA) as Forma[]).map((f) => <button key={f} type="button" role="radio" aria-checked={forma === f}
      className={`botao min-h-11 px-3 ${forma === f ? "botao-forte" : ""}`} onClick={() => mudar(f)}>{FORMA[f]}</button>)}
  </div>;
}

export function JanelaReceber({ o, fechar, feito }: { o: Ordem; fechar: () => void; feito: () => void }) {
  const [valor, setValor] = useState(escreverValor(o.saldo_restante));
  const [forma, setForma] = useState<Forma>("pix");
  const [parcelas, setParcelas] = useState("1");
  const [dia, setDia] = useState(hoje());
  const [detalhe, setDetalhe] = useState("");
  const [chave] = useState(() => crypto.randomUUID()); // tentar de novo nao registra em dobro
  const { ocupado, fazer } = useAcao();
  const metade = Math.round(o.saldo_restante / 2);
  const salvar = async () => {
    const v = lerValor(valor);
    if (!v) return recado("Informe o valor recebido.");
    if (await fazer(() => pagar(chave, o.id, v, forma, forma === "credito" ? Number(parcelas) : null, detalhe, dia), "Pagamento registrado.")) feito();
  };
  return <Janela titulo="Registrar pagamento" fechar={fechar}>
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
      {metade > 0 && <div className="flex flex-wrap gap-2">{([["Tudo", o.saldo_restante], ["Metade", metade]] as const).map(([r, v]) => <button key={r} type="button" aria-pressed={lerValor(valor) === v}
        className={`botao min-h-11 px-4 ${lerValor(valor) === v ? "botao-forte" : ""}`} onClick={() => setValor(escreverValor(v))}>{r}, {dinheiro(v)}</button>)}</div>}
      <Campo rotulo="Valor recebido (R$)" dica={`Resta ${dinheiro(o.saldo_restante)}`}><Texto inputMode="decimal" valor={valor} mudar={setValor} /></Campo>
      <EscolhaForma forma={forma} mudar={setForma} />
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Data"><Texto type="date" valor={dia} mudar={setDia} max={hoje()} required /></Campo>
        {forma === "credito" && <Campo rotulo="Parcelas"><select className="entrada" value={parcelas} onChange={(e) => setParcelas(e.target.value)}>
          {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}x</option>)}</select></Campo>}
      </div>
      <Campo rotulo="Anotação"><Texto valor={detalhe} mudar={setDetalhe} /></Campo>
      <button className="botao botao-forte" disabled={ocupado}>Registrar pagamento</button>
    </form>
  </Janela>;
}

/** Na entrega com saldo: receber o restante e o caminho normal; liberar devendo e a excecao. */
export function JanelaEntregar({ resta, ocupado, fechar, receber, liberar }: { resta: number; ocupado: boolean; fechar: () => void; receber: (f: Forma) => void; liberar: () => void }) {
  const [forma, setForma] = useState<Forma>("pix");
  return <Janela titulo={`Ainda resta ${dinheiro(resta)}`} fechar={fechar}><div className="grid gap-4">
    <p>Como o cliente pagou o restante?</p><EscolhaForma forma={forma} mudar={setForma} />
    <button className="botao botao-forte min-h-14" disabled={ocupado} onClick={() => receber(forma)}>Receber {dinheiro(resta)} e entregar</button>
    <button className="elo justify-self-center" disabled={ocupado} onClick={liberar}>Entregar com saldo em aberto</button>
  </div></Janela>;
}
