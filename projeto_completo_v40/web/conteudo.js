/* Textos editáveis do Avanço Licitações: perguntas e respostas (guardadas, hoje sem tela própria) e plano (mostrado em Quem somos).
   Pode editar à vontade, sem mexer no app.js. Regras:
   - use só texto puro (sem HTML);
   - uma linha em branco dentro da resposta ("\n\n") vira um novo parágrafo;
   - mantenha as respostas honestas: onde a regra varia por edital, diga isso. */
window.NEXORA_CONTEUDO = {
  faq: [
    {
      grupo: "Sobre o Avanço Licitações",
      itens: [
        { p: "O que esta ferramenta faz, na prática?",
          r: "Órgãos públicos do Brasil inteiro publicam suas compras no PNCP, o Portal Nacional de Contratações Públicas. O problema é que o portal tem milhares de avisos, escritos em linguagem de edital, e ninguém consegue ler tudo todos os dias.\n\nO Avanço Licitações lê esses avisos por você, separa os que ainda aceitam proposta e organiza por categoria de produto, estado, valor e prazo. Cada compra tem um botão que leva ao edital oficial no PNCP.\n\nNão somos um órgão do governo e não participamos das licitações por você. A proposta é enviada por você, no sistema do órgão. Nosso trabalho é encurtar o caminho até a compra certa." },
        { p: "De onde vêm os dados e posso confiar neles?",
          r: "Todos os dados vêm da consulta pública do PNCP, que é o portal oficial do governo federal para divulgar contratações de órgãos federais, estaduais e municipais. Nada é inventado nem estimado por nós, com uma exceção: a classificação em categoria (cadeiras, material de limpeza, medicamentos e assim por diante) e em tipo (compra de produtos, serviço ou obra) é feita pela nossa ferramenta, lendo o texto do objeto da compra.\n\nComo essa classificação é automática, ela pode errar em objetos que misturam compra e serviço. Por isso, antes de decidir qualquer coisa, abra o edital. O edital é o único documento que vale: se houver diferença entre o que mostramos e o que está nele, vale o edital." },
        { p: "Com que frequência as informações são atualizadas?",
          r: "O site consulta o PNCP de hora em hora, buscando o que foi publicado nas últimas 24 horas, e uma vez por dia, de manhã cedo, faz uma conferência completa de tudo o que está aberto. A data e a hora da última atualização aparecem no topo das telas.\n\nA compra que acabou de ser publicada ganha a marca “Nova” por 24 horas. O serviço que roda essas consultas pertence ao GitHub, que às vezes atrasa a execução em alguns minutos ou até algumas horas. Por isso a hora mostrada pode não ser exatamente de hora em hora." },
        { p: "Aqui estão todas as licitações do Brasil?",
          r: "Não, e é importante você saber disso. Mostramos compras que estão aceitando proposta agora, nas modalidades que coletamos e que se encaixam nas categorias que acompanhamos. O que fica de fora são compras de outras modalidades, compras que não se encaixam em nenhuma categoria e compras já encerradas.\n\nAlém disso, nem toda compra pública é publicada no PNCP. Alguns órgãos ainda usam apenas o próprio portal ou um sistema particular. Use o Avanço Licitações como um ponto de partida para achar oportunidades, e não como a lista completa do que existe." },
        { p: "Preciso ter empresa ou criar conta para usar?",
          r: "Para pesquisar produtos, ver o radar e consultar os órgãos, não. Qualquer pessoa pode usar, sem cadastro. Tudo o que você configura (perfil da empresa, oportunidades que acompanha) fica guardado no seu próprio navegador. Se você limpar os dados do navegador ou usar outro computador, essas informações não aparecem.\n\nPara participar de uma licitação, porém, é preciso ter CNPJ. O login, que guardará seus dados na nuvem e permitirá os alertas por e-mail, está em desenvolvimento junto com o plano pago." },
        { p: "A ferramenta garante que vou ganhar licitações?",
          r: "Não, e desconfie de quem prometer isso. Ganhar depende do seu preço, da qualidade da proposta, dos documentos da sua empresa e das regras de cada edital. O que a ferramenta faz é poupar o seu tempo de procurar e reduzir a chance de você perder um prazo por não ter visto a compra a tempo." },
      ],
    },
    {
      grupo: "Entendendo as compras públicas",
      itens: [
        { p: "Qual a diferença entre pregão, concorrência, dispensa e credenciamento?",
          r: "São jeitos diferentes de o governo escolher de quem comprar, e a lei define quando usar cada um.\n\nO pregão eletrônico serve para comprar bens e serviços comuns, como cadeiras, papel ou material de limpeza. A disputa é feita por lances na internet e, em regra, vence o menor preço entre as empresas que cumprem as exigências do edital.\n\nA concorrência é usada em compras maiores ou mais complexas e em obras de engenharia. Costuma pedir mais documentos de qualificação e o julgamento pode levar em conta, além do preço, a técnica.\n\nA dispensa de licitação é a compra feita sem o processo tradicional, nos casos que a lei permite, como valores baixos ou emergências. Costuma ter prazo curto, mas ainda tem regras, e muitas vezes há disputa entre fornecedores em uma plataforma.\n\nNo credenciamento, a empresa se cadastra para ser chamada quando o órgão tiver demanda. Quem é chamado e quando é definido pelas regras do edital." },
        { p: "O que é registro de preços e por que o valor mostrado não é garantido?",
          r: "No registro de preços, o órgão faz a licitação uma vez e deixa os preços vencedores registrados por um período, geralmente de um ano. Durante esse tempo ele compra conforme a necessidade, sem licitar de novo.\n\nO valor que aparece na compra é uma estimativa do total máximo previsto. O órgão não é obrigado a comprar toda a quantidade registrada, e pode comprar bem menos. Por isso, nessas compras, o valor serve para dar uma ideia de tamanho, não de quanto você vai de fato faturar." },
        { p: "O valor mostrado é o que eu vou receber?",
          r: "Não. É o valor total estimado pelo órgão para a compra inteira, somando todos os itens. O preço de cada item está no edital, e a proposta vencedora muitas vezes fica abaixo do estimado, porque a disputa por lances derruba o preço.\n\nQuando aparece “Valor não informado”, significa que o órgão não publicou a estimativa ou que o orçamento é sigiloso, o que a lei permite em alguns casos. Isso não quer dizer que a compra vale zero." },
        { p: "O que significa o que aparece como “Compra de produtos”, “Serviços” e “Obras”?",
          r: "É o tipo da compra, e ele é importante para saber se ela serve para você. Compra de produtos é quando o órgão quer adquirir bens, como móveis, equipamentos ou materiais. Serviços é quando contrata uma atividade, como limpeza ou manutenção. Obras é construção, reforma ou ampliação.\n\nObras de engenharia exigem registro da empresa e de um responsável técnico no CREA ou no CAU, além de comprovação de obras parecidas já feitas. Por isso, quem vende produtos costuma usar o filtro de compra de produtos." },
      ],
    },
    {
      grupo: "Participando de uma licitação",
      itens: [
        { p: "Como participo de uma licitação, do começo ao fim?",
          r: "Primeiro, abra o edital pelo botão “Ver edital” e leia o termo de referência, que descreve exatamente o que o órgão quer comprar, em que quantidade e com que especificações. Se o seu produto não atende, não perca tempo.\n\nSegundo, cadastre-se na plataforma onde a disputa acontece. O botão “Enviar proposta” leva até ela quando o órgão informou o endereço. Cada plataforma tem o próprio cadastro, e algumas pedem certificado digital ou conta gov.br com determinado nível, então faça isso com antecedência, porque pode levar dias.\n\nTerceiro, se tiver dúvida sobre o edital, mande um pedido de esclarecimento por escrito pelo canal indicado nele. Isso precisa ser feito antes de um prazo definido no próprio edital.\n\nQuarto, envie a proposta no sistema até o prazo e participe da disputa de lances, se houver.\n\nPor fim, se a sua proposta for a melhor, o órgão confere os seus documentos. Estando tudo certo, ele assina o contrato ou emite a nota de empenho, e você entrega o que vendeu." },
        { p: "Preciso de CNPJ? MEI, ME e EPP podem participar?",
          r: "Em regra, sim, é preciso ter CNPJ ativo e com atividade econômica compatível com o que será vendido. O MEI, a microempresa (ME) e a empresa de pequeno porte (EPP) podem participar e têm vantagens previstas na Lei Complementar 123: em alguns casos há itens reservados só para elas, e existe o chamado empate ficto, em que a proposta de uma ME ou EPP que fique até 5% acima da melhor (no pregão) pode ter a chance de cobrir a oferta.\n\nSe você é MEI, confira duas coisas antes: se a sua atividade cobre o que o órgão quer comprar e se o valor da venda cabe dentro do limite anual de faturamento do MEI, que muda com o tempo. Em caso de dúvida, converse com um contador, e sempre confirme as regras no edital." },
        { p: "Quais documentos o órgão costuma pedir?",
          r: "Os mais comuns são as certidões de regularidade fiscal: federal (Receita e PGFN), FGTS e trabalhista (CNDT), além da estadual e da municipal quando o edital exige. Também podem pedir contrato social, comprovação de que a empresa pode funcionar naquela atividade e, para alguns serviços ou obras, atestados de capacidade técnica.\n\nCada órgão define as próprias exigências, por isso a lista que vale é a do edital. Cada oportunidade na ferramenta tem um guia “O que você precisa para participar”, que resume o que costuma ser pedido naquele tipo de compra." },
        { p: "Posso ligar ou escrever para o órgão para oferecer meu produto?",
          r: "Enquanto a licitação está em andamento, as dúvidas devem ir por escrito, pelo canal oficial indicado no edital. A resposta fica pública para todos os concorrentes, para que ninguém leve vantagem. Um contato particular com o órgão para oferecer o produto naquele processo não é o caminho correto.\n\nFora de um processo aberto, apresentar a sua empresa é possível, mas lembre que uma compra pública só acontece por licitação, dispensa ou outra via prevista em lei. Nenhum servidor pode simplesmente escolher você." },
      ],
    },
    {
      grupo: "Conta, perfil e plano pago",
      itens: [
        { p: "O que é a “compatibilidade” que aparece nas oportunidades?",
          r: "É uma nota de 0 a 100 que compara cada oportunidade com o perfil da sua empresa. Ela leva em conta as categorias que você vende, os estados em que atua, as suas palavras-chave e a faixa de valor que lhe interessa. Quanto mais perto de 100, mais a compra combina com o seu perfil.\n\nA nota só aparece depois que você preenche o perfil na tela Minha conta. É uma ajuda para você priorizar a leitura, não uma garantia de que você pode participar: o edital ainda precisa ser conferido." },
        { p: "Quanto custa o plano pago e o que ele inclui?",
          r: "O plano pago custa R$ 9,99 por mês, com a primeira semana grátis, e tem uma função: avisar você por e-mail, em até 1 hora depois da atualização dos dados, quando surgir uma compra pública nova que combina com a sua empresa. Você diz o que vende, em quais estados e cidades atua, a faixa de valor, as palavras que não quer e a modalidade. Escolhe se prefere o aviso na hora ou um resumo por dia ou por semana. Também avisamos 3 dias e 1 dia antes do prazo das compras que você acompanha, e quando o edital delas muda (prazo, valor ou situação).\n\nTodo o resto da ferramenta é gratuito: pesquisar produtos, ver os preços pagos pelo governo, usar o radar, consultar órgãos e fornecedores.\n\nHoje nada é cobrado. O plano só começa quando o login, o pagamento e o envio de e-mails estiverem ativados." },
      ],
    },
  ],

  // status: agora | parcial | andamento | planejado
  planos: {
    preco: { valor: "R$ 9,99", periodo: "por mês" },
    gratis: [
      { t: "Pesquisa de produtos: onde e quanto o governo compra", s: "agora" },
      { t: "Radar com filtros por estado, categoria, tipo, valor e prazo", s: "agora" },
      { t: "Compras novas de hora em hora, com a marca “Nova”", s: "agora",
        d: "O site confere o PNCP de hora em hora e destaca o que acabou de ser publicado." },
      { t: "Mercado: órgãos que compram e fornecedores que vendem", s: "agora" },
      { t: "Guia “O que você precisa para participar” em cada oportunidade", s: "agora" },
      { t: "Exportar a lista em CSV e salvar em PDF", s: "agora" },
      { t: "Preço por item: quanto o governo pagou", s: "parcial",
        d: "Na pesquisa de produtos, mostramos o preço unitário que o governo realmente pagou em compras já concluídas (preço típico, faixa comum, menor e maior). Os dados são coletados uma vez por dia e a cobertura cresce a cada coleta." },
      { t: "Quem ganhou compras parecidas", s: "parcial",
        d: "Na aba Mercado, “Fornecedores que vendem” lista as empresas com contratos recentes, o que vendem e onde. Na pesquisa de produtos, mostramos quem mais vendeu aquele item." },
      { t: "Acompanhamento das oportunidades de interesse", s: "parcial",
        d: "Marque as oportunidades de interesse e acompanhe cada uma até o resultado. Por enquanto isso fica salvo só neste navegador; com o login, passará a ficar salvo na sua conta, em qualquer aparelho." },
      { t: "Resumo do edital em linguagem simples", s: "planejado",
        d: "O edital costuma ter dezenas de páginas. A ideia é destacar o que importa: prazo, documentos, como enviar a proposta." },
    ],
    pago: [
      { t: "Aviso por e-mail quando sair uma compra que combina com a sua empresa", s: "andamento",
        d: "Você escolhe o que vende, onde atua e com que frequência quer receber. Mandamos as compras novas que combinam, o aviso de prazo e o aviso de edital alterado, sem você precisar entrar no site." },
    ],
  },

  /* Página "Quem somos". Edite à vontade: texto puro, uma linha em branco separa parágrafos. */
  quemsomos: {
    titulo: "O governo compra todos os dias. Nós ajudamos você a ver onde, a tempo de participar.",
    intro: "O Avanço Licitações reúne em um só lugar as compras públicas que estão aceitando propostas, organiza tudo por produto, estado, valor e prazo, e leva você ao edital oficial.",
    oque: {
      titulo: "O que é uma licitação, em poucas palavras",
      paragrafos: [
        "Prefeituras, governos estaduais e órgãos federais precisam comprar de tudo: papel, cadeiras, computadores, material de limpeza, merenda, obras. Por lei, essa compra é aberta. O órgão publica um edital e qualquer empresa que cumpra as regras pode mandar uma proposta. Isso é uma licitação (ou uma dispensa, quando a lei permite um processo mais simples).",
        "Para o pequeno empresário, o difícil quase nunca é vender bem. É descobrir a compra a tempo. Os avisos ficam espalhados e, quando você encontra, o prazo às vezes está acabando. É esse problema que o Avanço Licitações quer resolver.",
      ],
    },
    objetivo: {
      titulo: "Nosso objetivo",
      texto: "Fazer com que empresas pequenas e médias, e quem está pensando em abrir uma, encontrem as compras públicas certas a tempo de participar, sem precisar vasculhar dezenas de portais.",
    },
    passos: [
      { t: "Buscamos no PNCP", d: "O site confere o Portal Nacional de Contratações Públicas, a base oficial do governo, de hora em hora. O que acabou de ser publicado ganha a marca “Nova”." },
      { t: "Organizamos para você", d: "Separamos por categoria, estado, tipo (produtos, serviços ou obras), valor e prazo, para você ver só o que interessa." },
      { t: "Você escolhe o que importa", d: "Filtre pelo que a sua empresa vende, acompanhe as oportunidades de interesse e veja o que costuma ser exigido para participar." },
      { t: "Você envia a proposta", d: "Levamos você ao edital oficial e ao sistema onde a disputa acontece. A proposta é sua e é feita direto com o órgão." },
    ],
    publico: [
      { t: "Empresas que já vendem ao governo", d: "Encontre mais compras, mais cedo, e acompanhe cada uma até o resultado." },
      { t: "MEI e pequenas empresas que querem começar", d: "Veja quais órgãos compram o que você vende e quanto costumam gastar, antes de investir tempo em uma proposta." },
      { t: "Quem ainda não tem empresa", d: "Use a pesquisa de produtos, sem cadastro, para medir a demanda antes de abrir o negócio." },
    ],
    fazemos: [
      "Reunimos compras públicas de 15 categorias em um só lugar.",
      "Mostramos a data limite, o valor estimado e o órgão que está comprando.",
      "Indicamos se a compra é de produtos, serviços ou obras.",
      "Explicamos, em cada oportunidade, o que costuma ser pedido para participar.",
      "Deixamos qualquer pessoa pesquisar quanto o governo compra de um produto.",
    ],
    naoFazemos: [
      "Não somos um órgão do governo.",
      "Não participamos das licitações por você nem enviamos propostas em seu nome.",
      "Não garantimos que você vai ganhar.",
      "Não substituímos a leitura do edital: confirme sempre as regras no documento oficial.",
      "Não mostramos todas as compras do país, só as do PNCP, nas categorias que acompanhamos. A classificação é automática e pode errar.",
    ],
    fonte: "Todos os dados vêm do PNCP (pncp.gov.br), o portal oficial das compras públicas do Brasil, que publica dados abertos. Cada oportunidade tem link para o edital original.",
    // Preencha para mostrar a seção "Quem está por trás": nome da empresa, quem são vocês, cidade, CNPJ etc.
    equipe: "",
  },
};
