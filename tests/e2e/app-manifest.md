# Descoberta pública da instalação

Com o CRM de teste instalado e sem sessão, solicitar `GET /api/app/manifest`.
A resposta 200 deve ser JSON com `Cache-Control: no-store` e somente os campos abaixo.

| Campo | Protocolo 1 |
| --- | --- |
| protocol | Número 1 |
| product | `wordpane-crm` |
| version | Mesma versão do CRM retornada por `/api/health` |
| name | Nome público exibido no login |
| accent | Cor da marca em hexadecimal de seis dígitos com # |
| login | `/login` |
| icon | Caminho local do PNG de 512 px |
| logo | Caminho local da logo horizontal ou null |

1. Conferir os caminhos na origem escolhida pelo usuário, sem seguir redirecionamentos para outro domínio. Comparar com a identidade de `/login`.
2. Sem logo horizontal ou com imagem incompatível, apresentar o ícone e o nome. Uma imagem indisponível não deve impedir o acesso.
3. Na instalação de teste com marca personalizada, repetir a consulta. Conferir os sufixos de versão das imagens e a ausência de dados internos.
4. Em ambiente isolado sem organização ou com falha de leitura, esperar HTTP 503 sem detalhes internos. Não iniciar login nesse estado.

O manifesto descreve a interface pública. Não autentica a origem nem a pessoa.
