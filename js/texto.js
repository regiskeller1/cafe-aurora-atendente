// Utilidades de texto para o entendimento do modo demo.

// Minúsculas, sem acento e sem pontuação: "Pão de queijo!" vira "pao de queijo".
export const normalizar = (texto) =>
  texto
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9#\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Distância de edição (Levenshtein), para tolerar um erro de digitação.
export function distancia(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let anterior = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const atual = [i];
    for (let j = 1; j <= b.length; j++) {
      atual[j] = Math.min(anterior[j] + 1, atual[j - 1] + 1, anterior[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    anterior = atual;
  }
  return anterior[b.length];
}

export const NUMEROS = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5,
  seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
};

// "2", "dois", "duas" viram número; o resto, null.
export const numero = (palavra) => {
  if (/^\d+$/.test(palavra)) return Number(palavra);
  return palavra in NUMEROS ? NUMEROS[palavra] : null;
};
