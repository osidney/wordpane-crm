export async function mailboxFetch<T>(url:string,body?:unknown): Promise<T> {
  const response = await fetch(url, body ? {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)} : {cache:"no-store"});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "Não foi possível concluir a operação.");
  return data;
}
