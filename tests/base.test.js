import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizar, distancia, numero } from '../js/texto.js';
import { situacao } from '../js/horario.js';
import * as carrinho from '../js/carrinho.js';

// 15/dez/2026 é terça; 19 é sábado e 20 é domingo. Sempre no fuso da loja.
const em = (iso) => new Date(`${iso}-03:00`);

test('normalizar tira acento, pontuação e caixa', () => {
  assert.equal(normalizar('  Pão de QUEIJO!!  e um café? '), 'pao de queijo e um cafe');
  assert.equal(normalizar('#1001'), '#1001');
});

test('distância de edição e números por extenso', () => {
  assert.equal(distancia('capucinno', 'capucino'), 1);
  assert.equal(distancia('cappuccino', 'capuccino'), 1);
  assert.equal(distancia('croisant', 'croissant'), 1);
  assert.deepEqual(['2', 'dois', 'duas', 'dez', 'banana'].map(numero), [2, 2, 2, 10, null]);
});

test('horário: aberta e fechada nos limites', () => {
  assert.deepEqual(situacao(em('2026-12-15T10:00')), { aberta: true, fecha: '20h' });
  assert.deepEqual(situacao(em('2026-12-19T17:59')), { aberta: true, fecha: '18h' });
  assert.equal(situacao(em('2026-12-15T06:59')).abre.quando, 'hoje às 7h');
  assert.equal(situacao(em('2026-12-15T20:00')).abre.quando, 'amanhã (quarta) às 7h');
  assert.equal(situacao(em('2026-12-19T19:00')).abre.quando, 'amanhã (domingo) às 8h');
  assert.equal(situacao(em('2026-12-20T18:00')).abre.quando, 'amanhã (segunda) às 7h');
});

test('carrinho soma, altera, remove e calcula total pelos dados da loja', () => {
  let c = carrinho.adicionar([], 'pao-de-queijo', 2);
  c = carrinho.adicionar(c, 'cappuccino');
  assert.deepEqual(carrinho.totais(c), {
    linhas: [
      { id: 'pao-de-queijo', nome: 'Pão de queijo (6 un.)', qtd: 2, preco: 1300, valor: 2600 },
      { id: 'cappuccino', nome: 'Cappuccino cremoso', qtd: 1, preco: 1200, valor: 1200 },
    ],
    subtotal: 3800, taxa: 600, total: 4400,
  });
  c = carrinho.definir(c, 'cappuccino', 2);
  assert.equal(carrinho.totais(c).total, 5000);
  c = carrinho.remover(c, 'pao-de-queijo');
  assert.deepEqual(c, [{ id: 'cappuccino', qtd: 2 }]);
  assert.equal(carrinho.totais([]).total, 0);
});

test('carrinho recusa quantidade fora de 0 a 10 e item desconhecido', () => {
  assert.throws(() => carrinho.definir([], 'mocha', 11), RangeError);
  assert.throws(() => carrinho.definir([], 'mocha', -1), RangeError);
  assert.throws(() => carrinho.definir([], 'pizza', 1));
});
