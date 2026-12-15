import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estadoInicial, responder } from '../js/motor.js';
import { situacao } from '../js/horario.js';
import { statusDoPedido } from '../js/pedidos.js';
import { pedidosDeExemplo } from '../js/dados.js';
import { totais } from '../js/carrinho.js';

const em = (iso) => new Date(`${iso}-03:00`);
const ABERTA = em('2026-12-15T10:00');
const mais = (d, min) => new Date(d.getTime() + min * 60000);

// Conversa que pode mudar de hora no meio: cada fala é texto, { texto, valor } ou [fala, hora].
function conversa(falas, agora = ABERTA, estado = estadoInicial()) {
  const saidas = [];
  for (const f of falas) {
    const [fala, hora] = Array.isArray(f) ? f : [f, agora];
    const entrada = typeof fala === 'string' ? { texto: fala } : fala;
    const r = responder(estado, entrada, hora);
    estado = r.estado;
    saidas.push({ ...r, texto: r.respostas.map((m) => m.texto).join('\n').replace(/\s/g, ' ') });
  }
  return { estado, saidas, ultima: saidas.at(-1) };
}
const botao = (valor, texto = valor) => ({ texto, valor });
const PEDIDO_COMPLETO = [
  botao('add:pao-de-queijo'), botao('add:pao-de-queijo'), botao('add:cappuccino'),
  botao('finalizar'), 'Rua das Flores, 120', botao('pag:pix'), botao('confirmar'),
];

test('roteiro 1 completo: cria o pedido #1043 com R$ 44 e esvazia o carrinho', () => {
  const { estado, saidas, ultima } = conversa(PEDIDO_COMPLETO);
  assert.match(saidas[3].texto, /Para onde entregamos/);
  assert.match(saidas[5].texto, /Confere o pedido.*Total: R\$ 44,00.*Rua das Flores, 120.*Pix.*até 30 min/);
  assert.match(ultima.texto, /Pedido \*#1043\* confirmado/);
  assert.deepEqual(estado.carrinho, []);
  assert.equal(estado.passo, 'inicio');
  const [p] = estado.pedidos;
  assert.equal(p.numero, '1043');
  assert.equal(p.total, 4400);
  assert.deepEqual(p.itens.map((i) => [i.id, i.qtd, i.preco]), [['pao-de-queijo', 2, 1300], ['cappuccino', 1, 1200]]);
  assert.equal(p.criadoEm, ABERTA.toISOString());
  assert.ok(ultima.eventos.some((e) => e.startsWith('pedido #1043 criado')));
});

test('o próximo pedido ganha o número seguinte e o estado sobrevive a JSON', () => {
  const primeiro = conversa(PEDIDO_COMPLETO).estado;
  const salvo = JSON.parse(JSON.stringify(primeiro.pedidos));
  const { estado } = conversa(['um espresso', 'finalizar', 'Av. Brasil 300', 'cartão', 'sim'], ABERTA, estadoInicial(salvo));
  assert.deepEqual(estado.pedidos.map((p) => p.numero), ['1043', '1044']);
  assert.equal(estado.pedidos[1].pagamento, 'Cartão na entrega');
});

test('roteiro 5 completo: fechado no sábado 19h agenda para domingo 8h', () => {
  const sab = em('2026-12-19T19:00');
  const { estado, saidas, ultima } = conversa(['quero um espresso', 'pode fechar', 'Rua das Flores, 120', 'pix', 'confirmo'], sab);
  assert.match(saidas[1].texto, /agendado para amanhã \(domingo\) às 8h/);
  assert.match(saidas[3].texto, /Agendado para domingo, 20\/12, 08:00/);
  assert.match(ultima.texto, /Agendado para domingo/);
  assert.equal(estado.pedidos[0].agendadoPara, '2026-12-20T11:00:00.000Z');
});

test('roteiro 8: status de exemplo e status que anda com o tempo', () => {
  const { estado } = conversa(PEDIDO_COMPLETO);
  const r = conversa([
    'status do pedido 1001',
    ['status 1043', mais(ABERTA, 1)],
    ['status 1043', mais(ABERTA, 4)],
    ['status 1043', mais(ABERTA, 7)],
    ['status 1043', mais(ABERTA, 12)],
  ], ABERTA, estado);
  assert.match(r.saidas[0].texto, /#1001\* · 🛵 \*Saiu para entrega/);
  assert.deepEqual(r.saidas.slice(1).map((s) => s.eventos[0]), ['consulta #1043: recebido', 'consulta #1043: preparo', 'consulta #1043: saiu', 'consulta #1043: entregue']);
  assert.match(r.saidas[1].texto, /Feito às 10:00/);
});

test('status de pedido agendado fica "Agendado" até a abertura', () => {
  const sab = em('2026-12-19T19:00');
  const { estado } = conversa(['um espresso', 'finalizar', 'Rua A, 1', 'pix', 'sim'], sab);
  const [p] = estado.pedidos;
  assert.equal(statusDoPedido(p, mais(sab, 30)).id, 'agendado');
  assert.equal(statusDoPedido(p, em('2026-12-20T08:03')).id, 'preparo');
});

test('relógio simulado voltando para antes do pedido mostra "Recebido", não "Agendado"', () => {
  const { estado } = conversa(PEDIDO_COMPLETO);
  assert.equal(statusDoPedido(estado.pedidos[0], mais(ABERTA, -5)).id, 'recebido');
});

test('status sem número pergunta; número inexistente avisa e deixa tentar de novo', () => {
  const { saidas, estado } = conversa(['qual o status do meu pedido?', '9999', '1002']);
  assert.match(saidas[0].texto, /Qual o número do pedido/);
  assert.match(saidas[1].texto, /Não encontrei o pedido \*#9999/);
  assert.match(saidas[2].texto, /#1002\* · ✅ \*Entregue/);
  assert.equal(estado.passo, 'inicio');
});

test('status sem número usa o último pedido feito neste navegador', () => {
  const { estado } = conversa(PEDIDO_COMPLETO);
  const { ultima } = conversa([botao('status', 'Status do pedido')], ABERTA, estado);
  assert.match(ultima.texto, /#1043/);
});

test('roteiro 9: endereço sem número pede de novo e, na segunda, oferece atendente', () => {
  const { saidas, estado } = conversa(['um espresso', 'finalizar', 'Rua das Flores', 'perto da praça']);
  assert.match(saidas[2].texto, /rua \*e do número/);
  assert.ok(saidas[3].respostas[0].botoes.some((b) => b.valor === 'humano'));
  assert.equal(estado.passo, 'endereco');
});

test('pagamento inválido explica as opções', () => {
  const { ultima, estado } = conversa(['um espresso', 'finalizar', 'Rua A, 10', 'cheque']);
  assert.match(ultima.texto, /Aceitamos \*Pix\* ou \*cartão\*/);
  assert.equal(estado.passo, 'pagamento');
});

test('cancelar no meio do fechamento mantém o carrinho', () => {
  const { estado, ultima } = conversa(['um espresso', 'finalizar', 'Rua A, 10', botao('cancelar')]);
  assert.equal(estado.passo, 'escolhendo');
  assert.deepEqual(estado.carrinho, [{ id: 'espresso', qtd: 1 }]);
  assert.equal(estado.fechamento, null);
  assert.match(ultima.texto, /parei o fechamento/);
});

test('"não" na confirmação também cancela; "alterar endereço" volta ao endereço', () => {
  let r = conversa(['um espresso', 'finalizar', 'Rua A, 10', 'pix', 'não']);
  assert.equal(r.estado.passo, 'escolhendo');
  r = conversa(['um espresso', 'finalizar', 'Rua A, 10', 'pix', botao('endereco'), 'Rua B, 20', 'pix', 'sim']);
  assert.equal(r.estado.pedidos[0].endereco, 'Rua B, 20');
});

test('botão de outra mensagem no meio do fechamento sai do fechamento', () => {
  const { estado, ultima } = conversa(['um espresso', 'finalizar', botao('cardapio')]);
  assert.equal(estado.passo, 'escolhendo');
  assert.match(ultima.texto, /Cafés/);
});

test('finalizar com carrinho vazio não abre o fechamento', () => {
  const { estado, ultima } = conversa([botao('finalizar')]);
  assert.equal(estado.passo, 'inicio');
  assert.match(ultima.texto, /carrinho está vazio/);
});

test('próxima abertura em data exata', () => {
  assert.equal(situacao(em('2026-12-19T19:00')).abre.em.toISOString(), '2026-12-20T11:00:00.000Z');
  assert.equal(situacao(em('2026-12-15T06:59')).abre.em.toISOString(), '2026-12-15T10:00:00.000Z');
  assert.equal(situacao(em('2026-12-15T23:30')).abre.em.toISOString(), '2026-12-16T10:00:00.000Z');
});

test('pedidos de exemplo batem com os preços e a taxa da loja', () => {
  for (const p of pedidosDeExemplo) {
    const t = totais(p.itens.map(({ id, qtd }) => ({ id, qtd })));
    assert.deepEqual([p.subtotal, p.taxa, p.total], [t.subtotal, t.taxa, t.total], p.numero);
    p.itens.forEach((i) => assert.equal(i.preco, t.linhas.find((l) => l.id === i.id).preco));
  }
});
