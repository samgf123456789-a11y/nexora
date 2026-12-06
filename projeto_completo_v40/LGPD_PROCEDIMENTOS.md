# LGPD: o que o site faz e o que VOCÊ precisa fazer

> Os textos de Privacidade e Termos são **modelos**. Peça a um advogado que os revise antes de divulgar o site. Este arquivo não é parecer jurídico.

## O que já está no site
| Pedido | Onde está |
|---|---|
| Política de Privacidade e Termos | `privacidade.html`, `termos.html` (links no rodapé, no cadastro e nas páginas de licitações) |
| Caixa para aceitar + registro do aceite | Cadastro (e tela de aceite para quem já tem conta ou entra pelo Google). Fica na tabela `consentimentos` (qual, versão, data/hora). O servidor (`assinar`) **recusa** assinatura sem aceite da versão atual. |
| Banner de cookies com "Recusar" | `cookies.js`. Recusar e Aceitar têm o mesmo tamanho. Sem aceite, nada de terceiros é carregado (as fontes do Google só vêm depois de "Aceitar"). Link "Cookies" no rodapé reabre a escolha. |
| Marketing separado | Caixa própria, desmarcada, opcional. Pode mudar em Minha conta > Privacidade e dados. |
| Descadastro em todo e-mail | Link de um clique no rodapé + cabeçalho `List-Unsubscribe` (RFC 8058). Função `descadastrar` + página `descadastrar.html`. Sem o segredo configurado, **nenhum e-mail sai**. |
| Prazos de guarda | Tabela na Política. A limpeza automática roda junto dos alertas (`limpar_antigos`): alertas enviados 90 dias, eventos de pagamento e segurança 180 dias, código antifraude 5 anos. |
| Acesso e exclusão | Minha conta > Privacidade e dados: **Baixar meus dados** (JSON) e **Excluir minha conta** (função `excluir-conta`; cancela a assinatura antes). |
| Encarregado / canal de contato | Preencha em `web/legal.js` (nome e e-mail). Se vazio, usa `CONTATO_EMAIL` do `config.js`. |
| Menores | O serviço é para maiores de 18 (declaração no cadastro). Se descobrir dados de menor, só com consentimento dos pais (art. 14); senão, apague pela função de exclusão ou pelo painel. |
| Cancelamento fácil | Minha conta > Plano > Cancelar assinatura (mesmo lugar onde assina). |
| Aviso da renovação | Texto "7 dias grátis, depois R$ 9,99/mês renovado automaticamente" ao lado do botão e nos Termos. Sem taxas extras. |
| Sem cronômetro falso, avaliações falsas, logos de clientes | Conferido: não existem no site. Não adicione sem prova/autorização. |
| Promessas | Removido "antes da concorrência"; "na hora" virou "em até 1 hora" (a coleta roda de hora em hora). |
| Acessibilidade | Link "Pular para o conteúdo", foco visível, rótulos nos campos, `alt` nas imagens (logo é decorativa), `Esc` e Tab funcionam nas janelas, movimento reduzido respeitado. |

## Incidente de segurança (vazamento)
Se houver acesso indevido, perda ou vazamento de dados que possa causar **risco ou dano relevante** aos titulares:
1. **Contenha**: troque as chaves (Supabase, Asaas, SMTP, GitHub), tire do ar o que for preciso.
2. **Registre** o que aconteceu (quando, quais dados, quantas pessoas). A tabela `eventos_seguranca` ajuda.
3. **Comunique a ANPD e os titulares em até 3 dias úteis** do conhecimento do incidente (Resolução CD/ANPD nº 15/2024), pelo formulário no site da ANPD (gov.br/anpd). A comunicação diz: natureza dos dados, titulares afetados, medidas de segurança, riscos, o que foi feito e o contato do encarregado.
4. Guarde o registro do incidente por pelo menos 5 anos.

## Contratos com quem processa os dados (operadores)
Aceite/guarde o aditamento de tratamento de dados (DPA) de cada um:
- **Supabase** (banco e login): DPA em supabase.com/legal/dpa (assinar pelo painel, em Organization settings > Legal).
- **Asaas** (cobrança): confira os termos de privacidade do Asaas e registre o aceite.
- **GitHub** (hospedagem): DPA do GitHub nos termos da organização/conta. Ele não recebe dados de usuários.
- **Google** (e-mail SMTP; login Google e fontes só se o usuário optar): termos de tratamento de dados do Google Workspace/Cloud.
Guarde cópias (PDF) numa pasta sua. Se um operador tratar dados fora do Brasil, a Política já informa a transferência (art. 33).

## Passos para ativar
1. Preencha `web/legal.js` (empresa, CNPJ/CPF, endereço, encarregado, e-mail). Peça a revisão jurídica e depois troque `RASCUNHO: true` por `false`.
2. Supabase > SQL Editor: rode de novo o `supabase/schema.sql` (cria `consentimentos` e `teste_usado`).
3. Crie um segredo **`DESCADASTRO_SEGREDO`** (texto aleatório de 32+ caracteres, o **mesmo** nos dois lugares): GitHub > Settings > Secrets > Actions **e** Supabase > Edge Functions > Secrets. Também confirme que `SITE_URL` está nos dois.
4. Supabase > Edge Functions: atualize `assinar` e `webhook-asaas`; crie `descadastrar` e `excluir-conta`. Na `descadastrar`, **desligue "Verify JWT"**. Nas demais, deixe ligado.
5. Suba os arquivos novos do site (todos da pasta `web/` do pacote, **menos o `config.js`**).
6. Teste: crie uma conta de teste, veja o aceite, o botão "Baixar meus dados", o link de descadastro de um e-mail e a exclusão.
