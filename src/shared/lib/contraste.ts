// Contraste WCAG 2.1 entre cores no formato dos tokens do tema ('matiz saturação% luminosidade%').

type Tema = 'claro' | 'escuro';
/** Token do tema ou canais sRGB de 0 a 1 (o que `misturar` devolve). */
type Cor = string | number[];

function rgbDoToken(cor: string): number[] {
  const partes = /^\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*$/.exec(cor);
  if (!partes) throw new Error(`Cor fora do formato "H S% L%": ${cor}`);
  const [h, s, l] = [Number(partes[1]), Number(partes[2]) / 100, Number(partes[3]) / 100];
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => {
    const k = (n + h / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  });
}

const rgb = (cor: Cor) => (typeof cor === 'string' ? rgbDoToken(cor) : cor);

function luminancia(cor: Cor): number {
  const [r, g, b] = rgb(cor).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Cor resultante de `cor` com opacidade `alfa` sobre `fundo`, como em `bg-primary/10`. */
export function misturar(cor: Cor, fundo: Cor, alfa: number): number[] {
  const base = rgb(fundo);
  return rgb(cor).map((canal, i) => alfa * canal + (1 - alfa) * base[i]);
}

export function razaoDeContraste(a: Cor, b: Cor): number {
  const [clara, escura] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (clara + 0.05) / (escura + 0.05);
}

/** Variáveis CSS do tema, lidas dos blocos `:root` e `.dark`; o escuro herda o que não redefine. */
export function tokensDoCss(css: string, tema: Tema): Record<string, string> {
  const semComentarios = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const tokens: Record<string, string> = {};
  for (const seletor of tema === 'claro' ? [':root'] : [':root', '\\.dark']) {
    for (const [, bloco] of semComentarios.matchAll(new RegExp(`(?<![^\\s{}])${seletor}\\s*\\{([^}]*)\\}`, 'g'))) {
      for (const [, nome, valor] of bloco.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) tokens[nome] = valor.trim();
    }
  }
  return tokens;
}
