import { createConnection, createServer } from "node:net";

// O CRM e os provedores de teste ficam na rede interna, sem saída para a internet.
// Somente estas duas interfaces HTTP são encaminhadas ao navegador do usuário.
for (const [listen, host, port] of [[3220, "app", 3000], [3221, "simulador", 8080]]) {
  createServer(client => {
    const service = createConnection({host, port});
    client.on("error", () => service.destroy());
    service.on("error", () => client.destroy());
    service.on("close", () => client.destroy());
    client.on("close", () => service.destroy());
    client.pipe(service).pipe(client);
  }).listen(listen);
}
