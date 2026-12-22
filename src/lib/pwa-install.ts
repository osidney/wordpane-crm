export const guides = {
  ios: {
    label: "iPhone e iPad",
    steps: [
      "Abra este CRM no Safari e toque em Compartilhar.",
      "Escolha Adicionar à Tela de Início. Se necessário, abra o menu Mais.",
      "Ative Abrir como App da Web, se disponível, e toque em Adicionar.",
    ],
  },
  android: {
    label: "Android",
    steps: [
      "Abra este CRM no Chrome.",
      "No menu ⋮, escolha Adicionar à tela inicial ou Instalar aplicativo.",
      "Confirme a instalação e abra o CRM pelo novo ícone.",
    ],
  },
  desktop: {
    label: "Windows e Linux",
    steps: [
      "Abra este CRM no Chrome ou no Edge.",
      "Procure o ícone de instalação na barra de endereço ou a opção de instalar no menu do navegador.",
      "Confirme em Instalar e abra pelo menu de aplicativos.",
    ],
  },
  mac: {
    label: "Mac",
    steps: [
      "Abra este CRM no Safari.",
      "No menu Arquivo, escolha Adicionar ao Dock. No Chrome, use o ícone de instalação na barra de endereço.",
      "Confira o nome e confirme em Adicionar ou Instalar.",
    ],
  },
};
export function platformFor(ua: string, touches: number): keyof typeof guides {
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && touches > 1))
    return "ios";
  if (/Android/i.test(ua)) return "android";
  return /Macintosh/i.test(ua) ? "mac" : "desktop";
}
