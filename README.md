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
- `js/motor.js`: a conversa do modo demo, em funções puras.
- `js/app.js`: a interface do chat e do painel.

Café Aurora é uma marca fictícia: endereço, números e pedidos fazem parte do exemplo.
