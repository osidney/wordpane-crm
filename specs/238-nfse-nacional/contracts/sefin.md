# Contrato do conector

A versão 1.01 recebe uma DPS assinada em XML, compactada em gzip e codificada em Base64. POST /nfse envia o documento. GET /dps/{id} recupera a chave. GET /nfse/{chave} recupera a nota. POST /nfse/{chave}/eventos registra um pedido de cancelamento. O cliente lê eventos vinculados e verifica ambiente, identificadores, prestador, tomador e serviço antes de aceitar a resposta.

A camada da aplicação aceita issued, cancelled, cancelling, error e unknown. Respostas inconclusivas exigem consulta. A aplicação preserva o XML original ao receber o evento. Endereços e restrições no [guia](../../../docs/notas-fiscais.md).
