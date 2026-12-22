/** Reduz a foto da camera para no maximo 1800 px antes de enviar. */
export async function reduzirFoto(arquivo: File): Promise<Blob> {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => { throw new Error("Não consegui abrir essa imagem. Tente uma foto JPEG."); });
    const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
    const tela = document.createElement("canvas");
    tela.width = Math.round(img.naturalWidth * k);
    tela.height = Math.round(img.naturalHeight * k);
    tela.getContext("2d")!.drawImage(img, 0, 0, tela.width, tela.height);
    return await new Promise((ok, falha) =>
      tela.toBlob((b) => (b ? ok(b) : falha(new Error("Não consegui preparar a foto."))), "image/jpeg", 0.85));
  } finally { URL.revokeObjectURL(url); }
}

/** Prepara o logo: corta a sobra em volta, reduz e grava em PNG. Logo claro com fundo transparente ganha fundo escuro para nao sumir no papel. */
export async function prepararLogo(arquivo: File): Promise<Blob> {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => { throw new Error("Não consegui abrir essa imagem. Tente um arquivo PNG ou JPEG."); });
    const L = img.naturalWidth || 600, A = img.naturalHeight || 600, k = Math.min(1, 1000 / Math.max(L, A));
    const tela = document.createElement("canvas");
    tela.width = Math.max(1, Math.round(L * k)); tela.height = Math.max(1, Math.round(A * k));
    const c = tela.getContext("2d", { willReadFrequently: true })!;
    c.drawImage(img, 0, 0, tela.width, tela.height);
    const { x, y, l, a, claro } = areaDoLogo(c.getImageData(0, 0, tela.width, tela.height));
    const margem = claro ? Math.round(Math.max(l, a) * 0.08) : 0, f = Math.min(1, 600 / Math.max(l, a));
    const fim = document.createElement("canvas");
    fim.width = Math.max(1, Math.round((l + 2 * margem) * f)); fim.height = Math.max(1, Math.round((a + 2 * margem) * f));
    const d = fim.getContext("2d")!;
    if (claro) { d.fillStyle = "#10231e"; d.fillRect(0, 0, fim.width, fim.height); }
    d.imageSmoothingQuality = "high";
    d.drawImage(tela, x, y, l, a, margem * f, margem * f, l * f, a * f);
    return await new Promise((ok, falha) => fim.toBlob((b) => (b ? ok(b) : falha(new Error("Não consegui preparar o logo."))), "image/png"));
  } finally { URL.revokeObjectURL(url); }
}

/** Onde esta o desenho (fora do transparente e do branco em volta) e se ele e claro demais para fundo branco. */
export function areaDoLogo({ data: p, width: L, height: A }: { data: Uint8ClampedArray; width: number; height: number }) {
  let furado = false, soma = 0, n = 0;
  for (let i = 0; i < p.length; i += 4) { if (p[i + 3] < 25) furado = true; else { soma += Math.min(p[i], p[i + 1], p[i + 2]); n++; } }
  if (!n) throw new Error("Essa imagem está vazia. Escolha outra.");
  const claro = furado && soma / n > 215;
  let x0 = L, y0 = A, x1 = -1, y1 = -1;
  for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) {
    const i = (y * L + x) * 4;
    if (p[i + 3] < 25 || (!claro && Math.min(p[i], p[i + 1], p[i + 2]) > 245)) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) throw new Error("Essa imagem está em branco. Escolha outra.");
  return { x: x0, y: y0, l: x1 - x0 + 1, a: y1 - y0 + 1, claro };
}
