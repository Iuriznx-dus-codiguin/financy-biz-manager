// Reduz a foto do comprovante antes de enviar: lado maior limitado e JPEG a 80%, para caber nos 4 MB da function.

function carregar(arquivo: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Não foi possível ler a imagem.'));
    };
    img.src = url;
  });
}

/** Data URL JPEG (qualidade 0,8) com o lado maior de no máximo `ladoMaximo` pixels. */
export async function reduzirImagem(arquivo: File, ladoMaximo = 1600): Promise<string> {
  if (!arquivo.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem.');
  const img = await carregar(arquivo);
  const escala = Math.min(1, ladoMaximo / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * escala));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * escala));
  const contexto = canvas.getContext('2d');
  if (!contexto) throw new Error('Não foi possível processar a imagem.');
  contexto.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8);
}
