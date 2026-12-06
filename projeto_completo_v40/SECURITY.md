# Política de segurança

## Encontrou um problema de segurança?

Não abra uma "issue" pública com os detalhes. Use o botão **Report a vulnerability** na aba **Security** deste repositório
(denúncia privada do GitHub) ou escreva para o e-mail de contato do site. Responderemos o mais rápido possível.

## O que o projeto faz para se proteger

- **Site estático** (GitHub Pages, só HTTPS). A Política de Segurança de Conteúdo (CSP) só deixa o navegador executar scripts do próprio site,
  força HTTPS (`upgrade-insecure-requests`) e proíbe moldura de outros sites (anti-clickjacking).
- **XSS:** todo texto vindo do PNCP, do banco ou do usuário é escapado antes de aparecer; só links `http`/`https` são aceitos;
  links externos abrem com `noopener noreferrer`.
- **Login:** feito pelo Supabase Auth (senhas com hash bcrypt, nunca guardadas por nós). Código por e-mail com validade curta.
  A sessão fica só na aba aberta (`sessionStorage`), não em cookie; por isso não há risco de CSRF por cookie.
- **Banco:** cada usuário só enxerga os próprios dados (Row Level Security). O plano só é alterado pelo servidor.
  Limites de tamanho nos campos (restrições no banco). Todas as consultas passam pela API do Supabase, que usa parâmetros.
- **Pagamento:** o preço e o plano são decididos só no servidor. Os avisos do Asaas exigem token secreto, são conferidos no Asaas
  (cobrança existe, é do checkout certo, valor não é menor que o preço) e nunca são processados duas vezes.
- **Funções do servidor:** CORS restrito ao site, limite de pedidos por IP e por usuário, validação das variáveis secretas
  (formato, tamanho, endereço do Asaas) e registro de tentativas suspeitas na tabela `eventos_seguranca`.
- **Segredos:** nenhuma chave no repositório. Chaves ficam em Secrets do GitHub e do Supabase. A publicação do site é bloqueada
  automaticamente se aparecer uma chave service_role, chave privada ou token no que vai ao ar.
- **Coleta de dados:** roda sem permissão de escrita no repositório; a publicação é uma etapa separada.
- Não há área de administrador nem envio de arquivos pelo site.
