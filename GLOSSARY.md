# Bodega Literária

Catálogo pessoal dos livros de casa: o que a pessoa tem, o que leu e onde cada livro está.

## Estado do livro

**Leitura**:
O que a pessoa fez com o livro como leitora: Não lido, Lendo, Lido ou Abandonado.
_Avoid_: Status, status de leitura

**Situação**:
Onde o livro está em relação à casa da pessoa: Em casa, Emprestado ou Doado.
_Avoid_: Status, posse, localização

**Lido**:
Livro cuja Leitura é Lido, qualquer que seja a Situação. O ano em que foi lido é um detalhe opcional dele.
_Avoid_: Emprestado com ano lido

**Em casa**:
Situação padrão: o livro está com a pessoa.
_Avoid_: Na estante, disponível

**Emprestado**:
Situação do livro que está com outra pessoa, que é quem pegou emprestado.
_Avoid_: Fora de casa, cedido

**Devolução**:
Fim de um empréstimo: o livro volta a Em casa e a sua Leitura não muda.
_Avoid_: Retorno, receber de volta

**Doado**:
Situação do livro que deixou o acervo de vez; ele continua registrado com a sua **Leitura**.
_Avoid_: Removido, excluído

**Lixeira**:
Local temporário para livros removidos do acervo; ficam fora da Estante, do Painel, da estante pública e da meta por até 90 dias, podendo ser restaurados antes da exclusão definitiva.
_Avoid_: Deletado, arquivado, Doado

## Acesso por agentes

**Agente conectado**:
Assistente externo autorizado pela pessoa a consultar ou alterar o acervo em seu nome.
_Avoid_: Bot, integração, cliente OAuth

**Permissão**:
Nível de acesso concedido a um **Agente conectado**: **Somente leitura** ou **Leitura e escrita**.
_Avoid_: Escopo, role, privilégio

**Chave de agente**:
Credencial criada pela pessoa em Configurações para conectar um **Agente conectado** com uma **Permissão** definida e validade opcional.
_Avoid_: API key, token, segredo
