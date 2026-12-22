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
