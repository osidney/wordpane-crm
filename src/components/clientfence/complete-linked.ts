type Pair = {id:string; clientId:number};
type Batch = { revision:string; rows:Pair[]; more:boolean };
export async function completeLinked(
  progress: (message:string)=>void,
  imported?: {revision:string; bindings:Pair[]}
) {
  let processed=0, updated=0, fields=0, conflicts=0, failures=0, after="", revision=imported?.revision;
  let more=true;
  while (more) {
    let page:Batch;
    if (imported) page={revision:imported.revision,rows:imported.bindings,more:false};
    else {
      const res=await fetch("/api/settings/clientfence/linked?after="+encodeURIComponent(after),{cache:"no-store"});
      if (!res.ok) throw Error("Não foi possível listar os vínculos. Tente novamente.");
      page=await res.json();
    }
    if (revision && page.revision !== revision) throw Error("A conexão mudou. Os cadastros já completados foram salvos.");
    revision=page.revision;
    for (const pair of page.rows) {
      try {
        const res=await fetch("/api/contacts/"+encodeURIComponent(pair.id)+"/clientfence",{
          method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({action:"completeProfile",revision,clientId:pair.clientId})
        });
        if (!res.ok) failures++;
        else {
          const data=await res.json();
          if (data.conflict) conflicts++;
          else if (data.count) {updated++; fields+=data.count;}
        }
      } catch { failures++; }
      processed++;
      progress(processed+" contato(s) verificado(s) · "+updated+" atualizado(s)");
    }
    more=page.more && page.rows.length>0;
    after=page.rows.at(-1)?.id || "";
  }
  return processed ? [
    processed+" contato(s) verificado(s)",updated+" atualizado(s)",fields+" campo(s) preenchido(s)",
    ...(conflicts?[conflicts+" divergência(s) de documento ou tipo de cadastro"]:[]),
    ...(failures?[failures+" consulta(s) com falha. Execute novamente para tentar os campos pendentes"]:[])
  ].join(" · ")+".":"Nenhum contato vinculado à Área de clientes.";
}
