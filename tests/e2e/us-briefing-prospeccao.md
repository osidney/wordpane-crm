# Briefing comercial na Prospecção

## Preparação

Habilite Prospecção na demonstração local. Use um Actor Apify e um provedor de IA simulados, com uma empresa conhecida pelo nome, domínio e cidade. Prepare um resultado do site oficial, uma matéria compatível e um estabelecimento homônimo em outra cidade.

## Pesquisa e abertura pelo Pipeline

1. Abra **Prospecção → Empresas** e acesse a ficha da empresa.
2. Em **Pesquisar esta empresa**, informe o serviço da abordagem e confirme a pesquisa com o orçamento configurado.
3. Acompanhe o estado até a conclusão e reabra a ficha. Confira o briefing no histórico.
4. Valide os fatos de atividade e serviços conferindo as fontes. Confira que a matéria tem evidência e que os resultados da outra cidade ficam fora do briefing.
5. Confira se as perguntas e hipóteses aparecem separadas dos fatos e se usam o serviço informado.
6. Abra a negociação vinculada no Pipeline. Verifique o mesmo histórico e a ausência de nova execução no fornecedor.
7. Em uma segunda sessão sem acesso à Prospecção ou à negociação, consulte o histórico pelo mesmo vínculo. O conteúdo deve ficar indisponível.

## Caminhos de falha

- Dispare duas solicitações concorrentes enquanto a primeira estiver em processamento. Confira apenas uma execução do fornecedor.
- Simule falta de credenciais, erro do Actor e uma resposta da IA com evidência inexistente. Confira o retorno na interface e a preservação do histórico anterior.
- Simule uma busca que retorna apenas homônimos. Confira o estado inconclusivo e a ausência de fatos atribuídos ao lead.
