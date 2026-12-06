# Pagamento com Asaas (assinatura de R$ 9,99/mês, 1ª semana grátis)

Como funciona (atualizado)
- **Cartão (principal):** o cliente informa o cartão no Checkout do Asaas. O cartão é validado na hora e **nada é cobrado nos 7 primeiros dias**; depois são R$ 9,99 por mês, sozinhos, até cancelar. O plano é liberado quando o Asaas avisa `CHECKOUT_PAID`.
- **Pix ou boleto:** o cliente recebe a cobrança todo mês e paga quando quiser (o Pix não renova sozinho).
- No Asaas, ligue no webhook os eventos de **Cobranças, Assinaturas e Checkout**. Segredo opcional `SITE_URL` (ex.: https://usuario.github.io/repo) para o cliente voltar ao site depois do cartão.
- O cliente clica em **Assinar**, informa nome e CPF/CNPJ e a função `assinar` cria a assinatura no Asaas.
  A 1ª cobrança vence em 7 dias (teste grátis); o plano já é liberado na hora, até 8 dias.
- Na página do Asaas o cliente escolhe Pix, cartão ou boleto. **Nenhum dado de cartão passa pelo nosso site.**
- Quando o pagamento é confirmado, o Asaas avisa a função `webhook-asaas`, que estende o plano em 31 dias.
- O cliente cancela em Minha conta (função `cancelar`) e segue até o fim do que já pagou.
- Quem não paga perde o plano sozinho: o site e os alertas só valem com `plano_ate` no futuro.

Segredos (Supabase > Edge Functions > Secrets)
| Nome | Valor |
|---|---|
| ASAAS_API_KEY | chave do Asaas (teste: começa com `$aact_hmlg_`; real: `$aact_prod_`) |
| ASAAS_URL | teste: `https://api-sandbox.asaas.com/v3` — real: `https://api.asaas.com/v3` |
| ASAAS_WEBHOOK_TOKEN | texto aleatório de 32+ caracteres (o mesmo que vai no Asaas) |
| CPF_PEPPER | texto aleatório longo (evita repetir o teste grátis com o mesmo CPF; nunca troque depois) |
| PRECO (opcional) | padrão 9.99 |
| DIAS_TESTE (opcional) | padrão 7 |

Funções (Supabase > Edge Functions > Deploy a new function > Via Editor): `assinar`, `cancelar`, `webhook-asaas`.
Em **webhook-asaas**, desligue "Verify JWT" (o Asaas não tem login; a proteção é o token secreto).

Webhook no Asaas: Integrações > Webhooks. URL `https://SEU-PROJETO.supabase.co/functions/v1/webhook-asaas`, token = ASAAS_WEBHOOK_TOKEN,
eventos de Cobranças e de Assinaturas ligados.

Testes: `node supabase/functions/teste_pagamento.mjs` (com Supabase e Asaas falsos).
Faça sempre primeiro no **sandbox** (sandbox.asaas.com), depois troque a chave e a URL pelas reais.
