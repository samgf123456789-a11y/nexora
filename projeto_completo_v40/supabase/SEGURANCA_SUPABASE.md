# Segurança do Supabase: o que fazer antes de ligar o login

O Supabase ainda não está ativado. Quando for, siga esta lista na ordem. Os nomes dos menus podem mudar um pouco
com o tempo; se algo não estiver onde está escrito, procure pelo nome da opção.

## 1. Criar o projeto e carregar o banco
1. Crie o projeto no Supabase e guarde a senha do banco em um gerenciador de senhas (não em arquivo no computador).
2. No **SQL Editor**, execute `supabase/schema.sql` inteiro.
3. **Teste as proteções no projeto real** (o teste do repositório foi feito em um banco simulado):
   crie dois usuários de teste e repita as tentativas de `supabase/testes/10_tentativas_de_ataque.sql`
   (usando o papel `authenticated` com o `sub` de cada usuário). Confira que ninguém altera o próprio `plano`
   e que um usuário não vê os dados do outro.

## 2. Chaves
- A chave **anon (public)** vai em `web/config.js`. Ela pode ser pública: quem protege os dados são as regras do banco.
- A chave **service_role** nunca vai no site, nem no repositório, nem em print. Só nos **Secrets** do GitHub
  (`SUPABASE_SERVICE_KEY`). A publicação do site é bloqueada automaticamente se uma chave service_role aparecer no site.
- Se uma chave vazar por qualquer motivo: Settings > API > gere uma nova (rotacione), atualize o Secret e avise quem usa.

## 3. Autenticação (Authentication > Settings/Providers)
- **Confirmação de e-mail**: ligada (só entra quem provou ser dono do e-mail).
- **Tamanho mínimo da senha**: 10 ou mais. Ative a proteção contra senhas vazadas, se o seu plano tiver.
- **Validade do link de redefinição de senha e do link de confirmação**: o mínimo útil (por exemplo, 1 hora ou menos).
- **Login anônimo**: desligado, a não ser que seja usado.
- **Site URL e Redirect URLs**: somente o endereço real do site. Nenhum curinga.
- **Limites de requisição (rate limits)**: reduza os de login, cadastro e envio de e-mail ao necessário.
- **CAPTCHA** no cadastro e no login (hCaptcha ou Cloudflare Turnstile): ative quando houver cadastros reais.
- **Verificação em duas etapas (MFA)**: ofereça para os clientes e exija para a sua própria conta.
- **Duração do token de acesso (JWT)**: mantenha curta (o padrão de 1 hora é razoável).

### Código de verificação por e-mail (obrigatório para o site funcionar assim)
O site pede um código de números, enviado ao e-mail, antes de liberar a conta nova. Para o e-mail chegar com o código
(e não só com um link), edite o modelo no Supabase:
1. Authentication > **Email Templates** > **Confirm signup**.
2. Em *Subject*: `Seu código de verificação - Avanço Licitações`
3. Em *Message body*, apague tudo e cole:
```html
<p>Olá!</p>
<p>Seu código de verificação do Avanço Licitações é:</p>
<h2 style="letter-spacing:4px">{{ .Token }}</h2>
<p>Digite este código no site. Ele vale por pouco tempo. Se você não pediu, ignore este e-mail.</p>
```
4. Salve. Em Authentication > Providers > **Email**, deixe *Confirm email* ligado, *Email OTP Length* em 6
   e *Email OTP Expiration* em um valor curto (por exemplo, 600 segundos).
5. Com o e-mail padrão do Supabase, o envio é limitado a poucas mensagens por hora. Para clientes de verdade, configure o seu
   próprio envio em Authentication > **SMTP Settings** (o mesmo serviço usado nos alertas).

### Esqueci a senha (também por código)
O botão "Esqueci a senha" manda um código ao e-mail e pede a nova senha. Edite também o modelo **Reset password**
(Authentication > Email Templates) com o mesmo formato, trocando o texto:
```html
<p>Olá!</p>
<p>Seu código para criar uma nova senha no Avanço Licitações é:</p>
<h2 style="letter-spacing:4px">{{ .Token }}</h2>
<p>Digite este código no site. Ele vale por pouco tempo. Se você não pediu, ignore este e-mail: a sua senha continua a mesma.</p>
```
O site responde sempre do mesmo jeito, exista a conta ou não, para ninguém descobrir quais e-mails estão cadastrados.

## 4. Banco de dados
- Nunca desligue o **Row Level Security** em nenhuma tabela.
- Toda tabela nova precisa de política própria e de `revoke`/`grant` explícitos: no Supabase, tabelas novas já nascem
  acessíveis a `anon` e `authenticated`.
- Ative os **backups** (e a recuperação a qualquer momento, se o plano permitir) e teste uma restauração.
- Limite os endereços que podem se conectar direto ao banco (Network Restrictions), se disponível.
- Veja os **logs** de autenticação e de API de vez em quando; procure muitos logins falhos ou acessos de outros países.

## 5. CORS
Pelo que sei, a API do Supabase aceita qualquer origem por padrão e não permite restringir. Isso não é uma falha:
a proteção é o token de login e o acesso por linha. Se um dia houver um servidor próprio (por exemplo, para pagamentos),
configure o CORS dele para aceitar **somente o domínio do site**.

## 6. Pagamentos (quando existirem)
- Use uma página de pagamento hospedada pelo provedor (Mercado Pago, Stripe, Pagar.me, etc.). Dados de cartão nunca
  passam pelo nosso site nem pelo nosso banco.
- O **preço e o plano são decididos no servidor**. Nunca aceite o valor vindo do navegador.
- O plano do cliente só muda quando o provedor avisa (webhook) e o servidor **confere a assinatura** do aviso.
  Trate avisos repetidos como o mesmo pagamento (idempotência).
- Só o servidor, com a chave service_role, altera a coluna `plano`. O usuário não consegue (testado).
- Guarde o registro de cada pagamento e de cada mudança de plano.

## 7. E-mails de alerta
O envio é feito pelo GitHub (`collector/enviar_alertas.py`), nunca pelo navegador. Segredos necessários em
Settings > Secrets and variables > Actions: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
`SMTP_PASS`, `ALERTA_REMETENTE`. Sem eles, nada é enviado. Só recebe quem: confirmou o e-mail, marcou "Receber alertas" e
tem plano diferente de `gratis` (a coluna `plano` só é alterada por você, pelo painel do Supabase, ou pelo sistema de pagamento).
Cada compra é enviada uma vez por pessoa (tabela `alertas_enviados`, sem acesso para clientes).

Outros cuidados:
- Configure **SPF, DKIM e DMARC** no domínio de envio, para o e-mail não cair em spam nem ser imitado.
- Todo e-mail precisa de link para **cancelar o aviso**. O cliente só recebe alertas se tiver aceitado (LGPD).
