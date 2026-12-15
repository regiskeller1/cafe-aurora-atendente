# Café Aurora · Atendente com IA

Atendente virtual estilo WhatsApp de uma cafeteria fictícia em Ribeirão Preto. Projeto de portfólio do Regis Keller.

- Chat que mostra o cardápio, monta o pedido, informa horário e entrega, consulta o status e passa para um humano.
- Painel **"por trás do bot"** ao lado: intenção entendida (ou chamadas de ferramenta, no modo IA), carrinho, passo da conversa e eventos.
- **Modo demo** roteirizado, sem custo e sem chave. **Modo IA** opcional, com o Claude e a chave do próprio visitante.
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
- `js/ia.js`: o modo IA (ferramentas, chamada à API e loop de ferramentas).
- `js/app.js`: a interface do chat e do painel.

## Modo IA

No painel, escolha **IA** e cole uma chave da API da Anthropic. O uso é cobrado na conta dona da chave.

- A chave fica em `sessionStorage` (some ao fechar a aba) e vai só para `api.anthropic.com`, direto do
  navegador (header `anthropic-dangerous-direct-browser-access`). Não há servidor nosso no caminho.
- Modelo `claude-haiku-5-5`, esforço baixo, resposta curta (`max_tokens` 1024), no máximo 20 mensagens de
  histórico anterior (mais as rodadas da pergunta atual) e 6 rodadas de ferramenta por mensagem.
- Uma Content-Security-Policy na página só deixa a chave sair para `api.anthropic.com`.
- A IA só age por ferramentas que mexem no mesmo estado do modo demo: `ver_cardapio`, `adicionar_item`,
  `remover_item`, `ver_carrinho`, `informar_horario_entrega`, `fechar_pedido`, `consultar_pedido` e
  `transferir_para_humano`. Preço, taxa, horário e status saem sempre de `dados.js`; cada chamada aparece no painel.
- `fechar_pedido` só cria o pedido com `cliente_confirmou: true`, carrinho cheio, rua com número e pagamento aceito.
- Chave recusada, falta de crédito, limite de uso, serviço sobrecarregado ou rede fora: o chat avisa e volta
  para o modo demo. Chave recusada é apagada da aba.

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

## Publicar

Não tem build: basta servir a pasta. No GitHub Pages, em *Settings → Pages*, escolher a branch `main` e a pasta
raiz. O modo IA continua funcionando, porque a chamada sai do navegador do visitante.

## Fica de fora

- Integração real com o WhatsApp (Cloud API ou Twilio), backend e banco de dados.
- Pagamento de verdade, CEP e cálculo de distância.
- Áudio, imagem e outros idiomas.
- Outros provedores de IA além da Anthropic.
- O painel de pedidos (é outra peça); aqui só o formato do pedido fica pronto para ele.

Café Aurora é uma marca fictícia: endereço, números e pedidos fazem parte do exemplo.
