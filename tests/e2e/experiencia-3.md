# Experiência WordPane 3

Usar o simulador local na porta 3220. Bloquear tráfego fora dessa origem. Não publicar em redes reais.

1. Abrir Prospecção com uma conta de teste e fonte padrão. Conferir Inter em fonte computada, menu compacto, preferência de expansão após recarregar e menu do perfil. Selecionar um tema escuro e uma fonte alternativa, verificar a seleção após recarregar e restaurar os padrões.
2. Em Empresas, alternar grade e lista, filtrar Qualificadas e Retornos para hoje, buscar um termo sem resultados e limpar filtros. Conferir a contagem com a lista e o fuso da agenda. Abrir a ficha e voltar, conferir a seleção e as opções de campanha e abordagem conforme as permissões. Com lista vazia não deve aparecer uma empresa fictícia.
3. Em Marketing, Redes sociais, Criar conteúdo, selecionar somente o Instagram simulado e uma imagem. Editar a legenda e conferir a prévia. Alternar Feed e Story. Conferir que Story não permite outras plataformas, carrossel ou automação de comentários. Voltar ao Feed, testar uma segunda conta e conferir a prévia individual. Executar scripts/local/testar-social-editor.mjs com o ambiente de teste para validar o ciclo de um agendamento simulado.
4. Conferir a largura de 320, 390 e 1440 px, a navegação pelo teclado e o acesso aos filtros, controles do editor e ações das empresas. Repetir nas páginas de uso diário, preservando a largura de rolagem própria dos quadros.

## Revisão visual 3.0.1

Com o simulador ativo na porta 3220 e Google Chrome instalado, executar a partir da raiz, usando o arquivo local que define LOCAL_ADMIN_EMAIL e LOCAL_ADMIN_PASSWORD.

```sh
VISUAL_DIR=/tmp/wordpane-visual node --env-file="$WPENV" scripts/local/testar-padrao-visual.mjs
```

O roteiro exige o contêiner local em modo simulador. Verifica 27 entradas em 1440, 390 e 320 px e usa Enter para alternar abas em Serviços, Contratos, Cursos, Campanhas e Formulários. Omitir VISUAL_DIR para rodar sem salvar as capturas. Manter as imagens locais, pois podem conter dados do ambiente de teste. Comparar manualmente títulos, legibilidade das ações, indicadores, abas e filtros. Verificar a rolagem própria do funil separadamente do transbordamento da página.
