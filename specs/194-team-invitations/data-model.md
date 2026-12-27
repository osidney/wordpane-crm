# Dados e ciclo de vida

A tabela `team_invite_link` contém identificador UUID, organização, membro emissor, nome e e-mail sugeridos, hash do segredo aleatório, emissão e vencimento em UTC. Há unicidade por organização e e-mail normalizado, e por hash do segredo. A URL original e a senha em texto nunca são persistidas.

A emissão serializa a reserva na organização e limpa registros vencidos dessa empresa. A reemissão troca o hash e o prazo. A revogação remove o registro. A remoção do emissor ou da empresa é propagada por chave estrangeira. A mudança de papel, usuário ou organização de quem emitiu revoga seus convites de proprietário.

O aceite consome o registro em transação e insere `user`, `account` e `member` com papel fixo `member`. Em conflito, a transação é revertida e o convite permanece disponível se ainda válido. A pessoa pode alterar o e-mail para outro que esteja disponível. Se o e-mail original já tiver sido cadastrado, o acesso pelo link fica indisponível.
