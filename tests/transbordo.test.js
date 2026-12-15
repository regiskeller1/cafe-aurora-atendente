import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estadoInicial, responder, ATENDENTE } from '../js/motor.js';

const ABERTA = new Date('2026-12-15T10:00-03:00');

function conversa(falas, estado = estadoInicial()) {
  const saidas = [];
  for (const f of falas) {
    const r = responder(estado, typeof f === 'string' ? { texto: f } : f, ABERTA);
    estado = r.estado;
    saidas.push({ ...r, texto: r.respostas.map((m) => m.texto).join('\n').replace(/\s/g, ' ') });
  }
  return { estado, saidas, ultima: saidas.at(-1) };
}
const botao = (valor, texto = valor) => ({ texto, valor });

test('roteiro 6: atendente no meio do pedido leva o resumo com o carrinho', () => {
  const { estado, ultima } = conversa(['quero dois pão de queijo e um cappuccino', 'finalizar', 'quero falar com um atendente']);
  assert.equal(estado.passo, 'humano');
  assert.equal(estado.fechamento, null);
  assert.deepEqual(estado.carrinho, [{ id: 'pao-de-queijo', qtd: 2 }, { id: 'cappuccino', qtd: 1 }]);
  const t = estado.transbordo;
  assert.equal(t.motivo, 'cliente pediu atendente');
  assert.deepEqual(t.carrinho, ['2× Pão de queijo (6 un.)', '1× Cappuccino cremoso']);
  assert.equal(t.total, 4400);
  assert.deepEqual(t.ultimas, ['quero dois pão de queijo e um cappuccino', 'finalizar']);
  assert.deepEqual(ultima.respostas.map((m) => m.de), ['bot', 'sistema', 'atendente']);
  assert.equal(ultima.respostas[2].autor, ATENDENTE);
  assert.match(ultima.texto, /Júlia entrou na conversa/);
  assert.match(ultima.texto, /montando um pedido \(2× Pão de queijo/);
  assert.ok(ultima.eventos.includes('resumo enviado para a equipe'));
});

test('com a atendente o bot não responde; a 1ª mensagem explica a demo e as outras só são entregues', () => {
  const { saidas, estado } = conversa(['falar com atendente', 'quero um cappuccino', 'tem sem lactose?']);
  assert.deepEqual(estado.carrinho, []);
  assert.equal(saidas[1].respostas[0].de, 'atendente');
  assert.match(saidas[1].texto, /atendente simulada/);
  assert.equal(saidas[1].analise.intencao, 'com_atendente');
  assert.deepEqual(saidas[2].respostas.map((m) => m.de), ['sistema']);
  assert.match(saidas[2].texto, /Mensagem entregue para Júlia/);
});

test('"Encerrar atendimento" devolve ao bot e mantém o carrinho', () => {
  const { estado, ultima } = conversa(['um espresso', 'falar com atendente', botao('encerrar', 'Encerrar atendimento')]);
  assert.equal(estado.passo, 'escolhendo');
  assert.deepEqual(estado.carrinho, [{ id: 'espresso', qtd: 1 }]);
  assert.equal(estado.transbordo.situacao, 'encerrado');
  assert.deepEqual(ultima.respostas.map((m) => m.de), ['atendente', 'sistema', 'bot']);
  assert.match(ultima.texto, /Voltei!/);
  const depois = conversa(['mais um espresso'], estado).estado;
  assert.deepEqual(depois.carrinho, [{ id: 'espresso', qtd: 2 }]);
});

test('"tchau" para a atendente também encerra', () => {
  const { estado } = conversa(['falar com atendente', 'tchau']);
  assert.equal(estado.passo, 'inicio');
});

test('roteiro 7 até o fim: dois "não entendi" e o botão abrem o transbordo com o motivo certo', () => {
  const { estado } = conversa(['asdfgh', 'qwerty', botao('humano', 'Falar com atendente')]);
  assert.equal(estado.passo, 'humano');
  assert.equal(estado.transbordo.motivo, 'o bot não entendeu 2 vezes seguidas');
  assert.deepEqual(estado.transbordo.ultimas, ['asdfgh', 'qwerty']);
});

test('endereço inválido duas vezes oferece atendente, e ele assume com o carrinho', () => {
  const { estado } = conversa(['um mocha', 'finalizar', 'sei lá', 'perto da praça', botao('humano', 'Falar com atendente')]);
  assert.equal(estado.passo, 'humano');
  assert.equal(estado.transbordo.motivo, 'o bot não entendeu 2 vezes seguidas');
  assert.deepEqual(estado.transbordo.carrinho, ['1× Mocha da manhã']);
});

test('botões antigos fora de hora têm resposta clara, sem "não entendi"', () => {
  let r = conversa(['falar com atendente', botao('encerrar'), botao('encerrar')]);
  assert.match(r.ultima.texto, /já foi encerrado/);
  assert.equal(r.estado.naoEntendi, 0);
  r = conversa(['um espresso', 'finalizar', 'Rua A, 1', 'pix', 'sim', botao('confirmar')]);
  assert.match(r.ultima.texto, /não está mais em andamento/);
  assert.equal(r.estado.pedidos.length, 1);
});

test('o resumo guarda só as 3 últimas mensagens digitadas', () => {
  const { estado } = conversa(['oi', 'um espresso', 'onde fica?', 'tá aberto?', 'atendente']);
  assert.deepEqual(estado.transbordo.ultimas, ['um espresso', 'onde fica?', 'tá aberto?']);
});
