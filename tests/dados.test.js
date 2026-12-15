import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardapio, horarios, entrega, categorias, taxaEntrega, reais } from '../js/dados.js';

test('cardápio igual ao da landing, com preço em centavos', () => {
  const precos = Object.fromEntries(cardapio.map((i) => [i.nome, i.preco]));
  assert.deepEqual(precos, {
    'Espresso Aurora': 700,
    'Cappuccino cremoso': 1200,
    'Mocha da manhã': 1500,
    'Cold brew 18 h': 1400,
    'Espresso tônica laranja': 1600,
    'Pão de queijo (6 un.)': 1300,
    'Croissant de manteiga': 1100,
    'Bolo de fubá com goiabada': 1000,
  });
});

test('ids únicos e categoria conhecida', () => {
  const ids = cardapio.map((i) => i.id);
  assert.equal(new Set(ids).size, ids.length);
  const cats = new Set(categorias.map((c) => c.id));
  cardapio.forEach((i) => assert.ok(cats.has(i.categoria), i.id));
});

test('apelidos sem acento, em minúsculas e sem repetir entre itens', () => {
  const vistos = new Map();
  cardapio.forEach((i) => i.apelidos.forEach((a) => {
    assert.equal(a, a.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(), a);
    assert.ok(!vistos.has(a), `"${a}" em ${i.id} e ${vistos.get(a)}`);
    vistos.set(a, i.id);
  }));
});

test('horário: seg a sex 7h às 20h, sáb e dom 8h às 18h', () => {
  assert.equal(horarios.length, 7);
  horarios.forEach((h, i) => {
    assert.equal(h.dia, i);
    const fimDeSemana = i === 0 || i === 6;
    assert.deepEqual([h.abre, h.fecha], fimDeSemana ? ['08:00', '18:00'] : ['07:00', '20:00']);
  });
});

test('taxa de entrega: R$ 6, grátis a partir de R$ 40', () => {
  assert.equal(entrega.taxa, 600);
  assert.equal(taxaEntrega(3999), 600);
  assert.equal(taxaEntrega(4000), 0);
  assert.equal(taxaEntrega(3800), 600);
});

test('reais formata em BRL', () => {
  assert.equal(reais(4400).replace(/\s/g, ' '), 'R$ 44,00');
});
