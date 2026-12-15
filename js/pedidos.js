// Pedido fechado e status. Formato do pedido (o painel de pedidos, peça 3, lê o mesmo):
// { numero, criadoEm, agendadoPara, itens: [{ id, nome, qtd, preco }], subtotal, taxa, total,
//   endereco, pagamento, status? }  Datas em ISO 8601; valores em centavos.
import { pedidosDeExemplo } from './dados.js';
import { totais } from './carrinho.js';

export const PRIMEIRO_NUMERO = 1043;

// Na demo o status anda em minutos, para dar para ver sem esperar meia hora.
export const ETAPAS = [
  { id: 'recebido', nome: 'Recebido', emoji: '🧾', ateMinuto: 2 },
  { id: 'preparo', nome: 'Em preparo', emoji: '☕', ateMinuto: 5 },
  { id: 'saiu', nome: 'Saiu para entrega', emoji: '🛵', ateMinuto: 10 },
  { id: 'entregue', nome: 'Entregue', emoji: '✅', ateMinuto: Infinity },
];
export const AGENDADO = { id: 'agendado', nome: 'Agendado', emoji: '🗓️' };

export function criarPedido(carrinho, { endereco, pagamento, agendadoPara = null }, pedidos, agora) {
  const { linhas, subtotal, taxa, total } = totais(carrinho);
  const ultimo = Math.max(PRIMEIRO_NUMERO - 1, ...pedidos.map((p) => Number(p.numero)));
  return {
    numero: String(ultimo + 1),
    criadoEm: agora.toISOString(),
    agendadoPara: agendadoPara ? agendadoPara.toISOString() : null,
    itens: linhas.map(({ id, nome, qtd, preco }) => ({ id, nome, qtd, preco })),
    subtotal, taxa, total, endereco, pagamento,
  };
}

export const acharPedido = (numero, pedidos) =>
  [...pedidos, ...pedidosDeExemplo].find((p) => p.numero === String(numero).replace('#', '')) ?? null;

export function statusDoPedido(pedido, agora) {
  if (pedido.status) return pedido.status === 'agendado' ? AGENDADO : ETAPAS.find((e) => e.id === pedido.status);
  const inicio = new Date(pedido.agendadoPara ?? pedido.criadoEm);
  const minutos = (agora - inicio) / 60000;
  if (minutos < 0) return pedido.agendadoPara ? AGENDADO : ETAPAS[0];
  return ETAPAS.find((e) => minutos < e.ateMinuto);
}
