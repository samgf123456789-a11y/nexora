/* Dados legais do site. PREENCHA os campos abaixo e depois mande o texto das páginas "privacidade.html" e "termos.html" para um advogado revisar.
   Enquanto RASCUNHO for true, as páginas mostram um aviso de que o texto ainda não foi revisado (tire o aviso só depois da revisão).
   Se mudar o conteúdo dos Termos ou da Privacidade de forma que importe ao usuário, mude TERMOS_VERSAO (e o mesmo valor no segredo
   TERMOS_VERSAO das Edge Functions, se você o definiu): todos serão convidados a aceitar de novo. */
window.NEXORA_LEGAL = {
  TERMOS_VERSAO: "2026-12",
  ATUALIZADO_EM: "4 de dezembro de 2026",
  RASCUNHO: true,
  EMPRESA: "",              // razão social ou seu nome completo, ex.: "Maria Souza ME"
  CNPJ: "",                 // ex.: "12.345.678/0001-90" (ou CPF, se ainda não tiver CNPJ)
  ENDERECO: "",             // cidade/UF ou endereço completo
  ENCARREGADO_NOME: "",     // quem responde pelos dados pessoais (pode ser você mesmo)
  EMAIL_PRIVACIDADE: ""     // se vazio, usa o CONTATO_EMAIL do config.js
};
