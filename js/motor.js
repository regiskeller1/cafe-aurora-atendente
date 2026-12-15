// Motor do modo demo. Função pura: recebe o estado e a entrada, devolve o novo
// estado, as respostas e o que o painel "por trás do bot" deve mostrar.
// Passo 1: só a saudação; o entendimento chega no passo 2.

export const estadoInicial = () => ({ passo: 'inicio', carrinho: [], naoEntendi: 0 });

export const menuPrincipal = [
  { rotulo: 'Ver cardápio', valor: 'cardapio' },
  { rotulo: 'Horário e endereço', valor: 'horario' },
  { rotulo: 'Status do pedido', valor: 'status' },
  { rotulo: 'Falar com atendente', valor: 'humano' },
];

export const boasVindas = () => ({
  de: 'bot',
  texto: 'Oi! Eu sou a Aurora, atendente virtual do *Café Aurora* ☕\nComo posso ajudar?',
  botoes: menuPrincipal,
});

export function responder(estado) {
  return {
    estado,
    respostas: [{ de: 'bot', texto: 'Ainda estou aprendendo. Em breve eu entendo pedido, horário e status.', botoes: menuPrincipal }],
    analise: { intencao: 'em construção', confianca: null },
    eventos: [],
  };
}
