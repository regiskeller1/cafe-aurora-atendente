// Carrinho como lista imutável de { id, qtd }. Preço e total vêm sempre de dados.js.
import { cardapio, taxaEntrega } from './dados.js';

export const QTD_MAX = 10;

export const item = (id) => cardapio.find((c) => c.id === id);
export const qtdNoCarrinho = (carrinho, id) => carrinho.find((l) => l.id === id)?.qtd ?? 0;

export function definir(carrinho, id, qtd) {
  if (!item(id)) throw new Error(`item desconhecido: ${id}`);
  if (!Number.isInteger(qtd) || qtd < 0 || qtd > QTD_MAX) throw new RangeError(`quantidade fora de 0 a ${QTD_MAX}`);
  const resto = carrinho.filter((l) => l.id !== id);
  if (!qtd) return resto;
  const i = carrinho.findIndex((l) => l.id === id);
  const linha = { id, qtd };
  return i < 0 ? [...carrinho, linha] : carrinho.map((l) => (l.id === id ? linha : l));
}

export const adicionar = (carrinho, id, qtd = 1) => definir(carrinho, id, qtdNoCarrinho(carrinho, id) + qtd);
export const remover = (carrinho, id) => definir(carrinho, id, 0);

export function totais(carrinho) {
  const linhas = carrinho.map(({ id, qtd }) => {
    const { nome, preco } = item(id);
    return { id, nome, qtd, preco, valor: preco * qtd };
  });
  const subtotal = linhas.reduce((s, l) => s + l.valor, 0);
  const taxa = subtotal ? taxaEntrega(subtotal) : 0;
  return { linhas, subtotal, taxa, total: subtotal + taxa };
}
