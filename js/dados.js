// Café Aurora: fonte única dos dados da loja. Preço, horário e regra de entrega
// saem só daqui, no modo demo e no modo IA. Valores em centavos.

export const loja = {
  nome: 'Café Aurora',
  endereco: 'Rua das Manhãs, 700',
  cidade: 'Ribeirão Preto',
  uf: 'SP',
  fuso: 'America/Sao_Paulo',
  site: 'https://regiskeller1.github.io/cafe-aurora/',
};

// Índice do dia como em Date.getDay(): 0 = domingo.
export const horarios = [
  { dia: 0, abre: '08:00', fecha: '18:00' },
  { dia: 1, abre: '07:00', fecha: '20:00' },
  { dia: 2, abre: '07:00', fecha: '20:00' },
  { dia: 3, abre: '07:00', fecha: '20:00' },
  { dia: 4, abre: '07:00', fecha: '20:00' },
  { dia: 5, abre: '07:00', fecha: '20:00' },
  { dia: 6, abre: '08:00', fecha: '18:00' },
];

export const entrega = {
  cidade: 'Ribeirão Preto',
  taxa: 600,
  gratisAPartirDe: 4000,
  prazoMinutos: 30,
  pagamentos: ['Pix', 'Cartão na entrega'],
};

export const categorias = [
  { id: 'cafes', nome: 'Cafés' },
  { id: 'comidas', nome: 'Comidas' },
];

// `apelidos`: jeitos comuns de pedir o item, sem acento e em minúsculas.
export const cardapio = [
  { id: 'espresso', categoria: 'cafes', nome: 'Espresso Aurora', preco: 700,
    descricao: 'Blend da casa, notas de chocolate e caramelo.',
    apelidos: ['espresso', 'expresso', 'cafezinho', 'espresso aurora'] },
  { id: 'cappuccino', categoria: 'cafes', nome: 'Cappuccino cremoso', preco: 1200,
    descricao: 'Espresso, leite vaporizado e canela na medida.',
    apelidos: ['cappuccino', 'capuccino', 'capuchino', 'capucino'] },
  { id: 'mocha', categoria: 'cafes', nome: 'Mocha da manhã', preco: 1500,
    descricao: 'Café, chocolate 50% e chantilly da casa.',
    apelidos: ['mocha', 'moca', 'mocca'] },
  { id: 'cold-brew', categoria: 'cafes', nome: 'Cold brew 18 h', preco: 1400,
    descricao: 'Extração a frio por 18 horas. Leve e sem amargor.',
    apelidos: ['cold brew', 'coldbrew', 'cafe gelado'] },
  { id: 'tonica', categoria: 'cafes', nome: 'Espresso tônica laranja', preco: 1600,
    descricao: 'Tônica, laranja-bahia e um shot por cima.',
    apelidos: ['espresso tonica', 'tonica', 'cafe com tonica'] },
  { id: 'pao-de-queijo', categoria: 'comidas', nome: 'Pão de queijo (6 un.)', preco: 1300,
    descricao: 'Canastra meia-cura, assado a cada 20 minutos.',
    apelidos: ['pao de queijo', 'paes de queijo', 'pao de queijos', 'paozinho de queijo'] },
  { id: 'croissant', categoria: 'comidas', nome: 'Croissant de manteiga', preco: 1100,
    descricao: 'Massa folhada de 3 dias. Crocante por fora.',
    apelidos: ['croissant', 'croassant', 'croissan'] },
  { id: 'bolo', categoria: 'comidas', nome: 'Bolo de fubá com goiabada', preco: 1000,
    descricao: 'Receita de vó, fatia generosa.',
    apelidos: ['bolo', 'bolo de fuba', 'fatia de bolo'] },
];

export const reais = (centavos) =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const taxaEntrega = (subtotal) => (subtotal >= entrega.gratisAPartirDe ? 0 : entrega.taxa);

// Pedidos de exemplo para a demo de status. Os do visitante ficam no localStorage dele.
export const pedidosDeExemplo = [
  { numero: '1001', status: 'saiu', criadoEm: null, agendadoPara: null,
    itens: [{ id: 'cappuccino', nome: 'Cappuccino cremoso', qtd: 2, preco: 1200 }, { id: 'pao-de-queijo', nome: 'Pão de queijo (6 un.)', qtd: 1, preco: 1300 }],
    subtotal: 3700, taxa: 600, total: 4300, endereco: 'Rua das Flores, 120', pagamento: 'Pix', exemplo: true },
  { numero: '1002', status: 'entregue', criadoEm: null, agendadoPara: null,
    itens: [{ id: 'cold-brew', nome: 'Cold brew 18 h', qtd: 2, preco: 1400 }, { id: 'bolo', nome: 'Bolo de fubá com goiabada', qtd: 2, preco: 1000 }],
    subtotal: 4800, taxa: 0, total: 4800, endereco: 'Avenida Central, 45', pagamento: 'Cartão na entrega', exemplo: true },
];
