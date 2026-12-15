# Café Aurora · Atendente com IA

Atendente virtual estilo WhatsApp de uma cafeteria fictícia em Ribeirão Preto. Projeto de portfólio do Regis Keller.

- Chat que mostra o cardápio, monta o pedido, informa horário e entrega, consulta o status e passa para um humano.
- Painel **"por trás do bot"** ao lado: intenção entendida, carrinho, passo da conversa e eventos.
- **Modo demo** roteirizado, sem custo e sem chave. Modo IA opcional (em construção).
- HTML, CSS e JavaScript puro (módulos ES), sem framework e sem build.

## Ver localmente

```
python -m http.server 8080
```

e abrir `http://localhost:8080` (módulos ES não abrem direto do arquivo).

## Testes

```
npm test
```

Roda `node --test` (Node 20 ou mais novo), sem dependências.

## Estrutura

- `js/dados.js`: fonte única do cardápio, horário e entrega (valores em centavos).
- `js/entender.js`: entende a mensagem (intenção, itens e quantidades, um erro de digitação por palavra), sem IA.
- `js/carrinho.js`: carrinho imutável; preço e total sempre calculados a partir de `dados.js`.
- `js/horario.js`: aberto ou fechado e próxima abertura, no fuso da loja.
- `js/pedidos.js`: cria o pedido, numera (a partir de 1043) e calcula o status.
- `js/motor.js`: a conversa do modo demo, em funções puras (cardápio, carrinho, fechamento, status).
- `js/app.js`: a interface do chat e do painel.

## Transbordo para atendente

"Falar com atendente" funciona a qualquer momento; o bot também oferece depois de 2 "não entendi" seguidos.
Ao passar a conversa, o bot para de responder e monta um resumo para a equipe (motivo, carrinho com total e
as 3 últimas mensagens), que aparece no painel. Na demo, a atendente Júlia é simulada; "Encerrar atendimento"
devolve a conversa ao bot com o carrinho intacto.

## Pedido

O fechamento pede endereço (rua e número), forma de pagamento (Pix ou cartão na entrega) e confirmação.
Com a loja fechada, o pedido fica agendado para a próxima abertura. Os pedidos ficam só no `localStorage`
do navegador (`cafe-aurora:pedidos`); `#1001` e `#1002` são exemplos fixos para testar o status.

Formato (o painel de pedidos, próxima peça, lê o mesmo):

```json
{
  "numero": "1043",
  "criadoEm": "2026-12-15T13:00:00.000Z",
  "agendadoPara": null,
  "itens": [{ "id": "pao-de-queijo", "nome": "Pão de queijo (6 un.)", "qtd": 2, "preco": 1300 }],
  "subtotal": 2600, "taxa": 600, "total": 3200,
  "endereco": "Rua das Flores, 120",
  "pagamento": "Pix"
}
```

Valores em centavos e datas em ISO 8601. Na demo o status anda em minutos para dar para ver:
recebido (até 2 min), em preparo (até 5), saiu para entrega (até 10) e entregue. O controle
"Simular horário" do painel adianta o relógio.

Café Aurora é uma marca fictícia: endereço, números e pedidos fazem parte do exemplo.
