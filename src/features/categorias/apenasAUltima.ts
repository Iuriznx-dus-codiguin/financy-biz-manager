/** Marca o começo de uma chamada assíncrona; o retorno diz se ela ainda é a última (senão, a resposta não vale). */
export function apenasAUltima(seq: { current: number }): () => boolean {
  const minha = ++seq.current;
  return () => minha === seq.current;
}
