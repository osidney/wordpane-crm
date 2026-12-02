/**
 * 041 — Catálogo local del selector de emojis: caracteres Unicode que dibuja
 * el sistema del operador, com nomes em português do Brasil. Sin imágenes ni peticiones
 * a ningún sitio. La búsqueda y la inserción viven aquí para probarlas sin DOM.
 */
export const EMOJI_CATEGORIES = [
  { id: "faces", label: "Rostos", icon: "😀" },
  { id: "gestures", label: "Gestos", icon: "👋" },
  { id: "hearts", label: "Corações", icon: "❤️" },
  { id: "party", label: "Celebração", icon: "🎉" },
  { id: "nature", label: "Natureza", icon: "🌸" },
  { id: "food", label: "Alimentos", icon: "🍕" },
  { id: "objects", label: "Objetos", icon: "💡" },
] as const;

export type EmojiCategory = (typeof EMOJI_CATEGORIES)[number]["id"];
export type Emoji = { value: string; label: string; category: EmojiCategory };

const groups: Record<EmojiCategory, readonly (readonly [string, string])[]> = {
  faces: [
    ["😀", "Rosto risonho"], ["😃", "Rosto risonho com olhos bem abertos"], ["😄", "Rosto risonho com olhos sorridentes"], ["😁", "Rosto contente com olhos sorridentes"],
    ["😆", "Rosto risonho com olhos semicerrados"], ["😅", "Rosto risonho com gota de suor"], ["😂", "Rosto chorando de rir"],
    ["🤣", "Rolando no chão de rir"], ["😊", "Rosto sorridente com olhos sorridentes"], ["😉", "Rosto com olho piscando"], ["😍", "Rosto sorridente com olhos de coração"],
    ["🥰", "Rosto sorridente com 3 corações"], ["😘", "Rosto mandando um beijo"], ["😗", "Rosto beijando"], ["😋", "Rosto saboreando comida"],
    ["😛", "Rosto mostrando a língua"], ["😜", "Rosto piscando e com língua para fora"], ["🤪", "Rosto bizarro"],
    ["😎", "Rosto sorridente com óculos escuros"], ["🤩", "Rosto com olhar maravilhado"], ["🥳", "Rosto festivo"],
    ["🙂", "Rosto levemente sorridente"], ["🙃", "Rosto de cabeça para baixo"], ["🤗", "Rosto abraçando"], ["🤭", "Rosto com a mão sobre a boca"],
    ["🤔", "Rosto pensativo"], ["🤫", "Rosto fazendo sinal de silêncio"], ["😐", "Rosto neutro"], ["😑", "Rosto inexpressivo"],
    ["🙄", "Rosto com olhos revirados"], ["😏", "Rosto com sorriso maroto"], ["😌", "Rosto aliviado"], ["😴", "Rosto dormindo"],
    ["🥱", "Rosto bocejando"], ["😔", "Rosto deprimido"], ["😢", "Rosto chorando"], ["😭", "Rosto chorando aos berros"],
    ["🥺", "Rosto implorando"], ["😮", "Rosto com boca aberta"], ["😱", "Rosto gritando de medo"], ["😬", "Rosto expressando desagrado"],
    ["😳", "Rosto ruborizado"], ["😤", "Rosto soltando vapor pelo nariz"], ["😡", "Rosto furioso"], ["🤯", "Cabeça explodindo"],
    ["🤒", "Rosto com termômetro"], ["🤕", "Rosto com atadura na cabeça"], ["🤢", "Rosto nauseado"], ["🤧", "Rosto espirrando"],
    ["😇", "Rosto sorridente com auréola"], ["🤠", "Rosto com chapéu de caubói"], ["🤡", "Rosto de palhaço"], ["👻", "Fantasma"],
    ["🤖", "Rosto de robô"], ["💩", "Cocô"], ["😺", "Rosto de gato sorrindo"], ["😻", "Rosto de gato sorridente com olhos de coração"],
  ],
  gestures: [
    ["👋", "Mão acenando"], ["🤚", "Dorso da mão levantado"], ["✋", "Mão levantada"], ["🖐️", "Mão aberta com os dedos separados"],
    ["👌", "Sinal de ok"], ["🤌", "Dedos comprimidos"], ["✌️", "Mão em V de vitória"], ["🤞", "Dedos cruzados"],
    ["🤟", "Gesto de te amo"], ["🤘", "Saudação do rock"], ["🤙", "Sinal de me liga"], ["👈", "Dorso da mão com indicador apontando para a esquerda"],
    ["👉", "Dorso da mão com indicador apontando para a direita"], ["👆", "Dorso da mão com indicador apontando para cima"], ["👇", "Dorso da mão com indicador apontando para baixo"],
    ["☝️", "Indicador apontando para cima"], ["👍", "Polegar para cima"], ["👎", "Polegar para baixo"], ["✊", "Punho levantado"],
    ["👊", "Soco"], ["👏", "Mãos aplaudindo"], ["🙌", "Mãos para cima"],
    ["👐", "Mãos abertas"], ["🤲", "Palmas unidas para cima"], ["🤝", "Aperto de mãos"],
    ["🙏", "Mãos juntas"], ["💪", "Bíceps"], ["✍️", "Escrevendo à mão"], ["👀", "Olhos"], ["🫶", "Mãos de coração"],
  ],
  hearts: [
    ["❤️", "Coração vermelho"], ["🧡", "Coração laranja"], ["💛", "Coração amarelo"],
    ["💚", "Coração verde"], ["💙", "Coração azul"], ["💜", "Coração roxo"],
    ["🖤", "Coração preto"], ["🤍", "Coração branco"], ["🤎", "Coração marrom"],
    ["💖", "Coração brilhante"], ["💕", "Dois corações"], ["💗", "Coração crescendo"],
    ["💓", "Coração pulsante"], ["💞", "Corações girando"], ["💘", "Coração com flecha"],
    ["💝", "Coração com fita"], ["💔", "Coração partido"], ["❤️‍🔥", "Coração em chamas"],
    ["❤️‍🩹", "Coração remendado"], ["💌", "Carta de amor"], ["💋", "Marca de beijo"], ["💯", "Cem pontos"],
  ],
  party: [
    ["🎉", "Cone de festa"], ["🎊", "Confete"], ["🎈", "Balão"], ["🎁", "Presente"],
    ["🎀", "Laço de fita"], ["🎂", "Bolo de aniversário"], ["🧁", "Cupcake"], ["🕯️", "Vela"],
    ["✨", "Brilhos"], ["🌟", "Estrela brilhante"], ["⭐", "Estrela branca média"], ["💫", "Zonzo"],
    ["🎆", "Fogos de artifício"], ["🎇", "Vela estrela"], ["🪅", "Pinhata"], ["🪩", "Globo de espelhos"],
    ["🥂", "Taças brindando"], ["🍾", "Garrafa de champanhe"], ["🎵", "Nota musical"], ["🎶", "Notas musicais"],
    ["🎤", "Microfone"], ["💃", "Mulher dançando"], ["🕺", "Homem dançando"], ["👑", "Coroa"],
    ["🏆", "Troféu"], ["🏅", "Medalha esportiva"], ["🎓", "Chapéu de formatura"], ["💍", "Anel"],
  ],
  nature: [
    ["🌸", "Flor de cerejeira"], ["🌷", "Tulipa"], ["🌹", "Rosa"], ["🌻", "Girassol"],
    ["💐", "Buquê"], ["🌺", "Hibisco"], ["🌼", "Flor"], ["🌿", "Erva"],
    ["🍀", "Trevo de quatro folhas"], ["🌵", "Cacto"], ["🌴", "Palmeira"], ["🌳", "Árvore caidiça"],
    ["☀️", "Sol"], ["🌈", "Arco-íris"], ["☁️", "Nuvem"], ["🌧️", "Nuvem com chuva"],
    ["❄️", "Floco de neve"], ["🔥", "Fogo"], ["💧", "Gota"], ["🌙", "Lua crescente"],
    ["🌎", "Globo mostrando as Américas"], ["🐶", "Rosto de cachorro"], ["🐱", "Rosto de gato"], ["🐰", "Rosto de coelho"],
    ["🐻", "Rosto de urso"], ["🦄", "Rosto de unicórnio"], ["🦋", "Borboleta"], ["🐝", "Abelha"],
    ["🐥", "Pintinho de frente"], ["🐢", "Tartaruga"], ["🐬", "Golfinho"], ["🦖", "Tiranossauro rex"],
  ],
  food: [
    ["🍎", "Maçã vermelha"], ["🍊", "Tangerina"], ["🍋", "Limão"], ["🍌", "Banana"],
    ["🍉", "Melancia"], ["🍇", "Uvas"], ["🍓", "Morango"], ["🍒", "Cereja"],
    ["🍍", "Abacaxi"], ["🥑", "Abacate"], ["🌽", "Milho"], ["🌮", "Taco"],
    ["🌯", "Burrito"], ["🍕", "Pizza"], ["🍔", "Hambúrguer"], ["🍟", "Batata frita"],
    ["🌭", "Cachorro-quente"], ["🍿", "Pipoca"], ["🍩", "Donut"], ["🍪", "Biscoito"],
    ["🍫", "Chocolate"], ["🍬", "Bala"], ["🍭", "Pirulito"], ["🍦", "Sorvete italiano"],
    ["☕", "Café"], ["🫖", "Bule"], ["🧃", "Suco de caixa"], ["🥤", "Copo com canudo"],
  ],
  objects: [
    ["✅", "Marca de seleção branca"], ["✔️", "Marca de seleção"], ["❌", "Xis"], ["❗", "Ponto de exclamação vermelho"],
    ["❓", "Ponto de interrogação vermelho"], ["⚠️", "Aviso"], ["🔔", "Sino"], ["📌", "Tacha"],
    ["📍", "Tacha redonda"], ["📅", "Calendário"], ["⏰", "Despertador"], ["⌛", "Ampulheta"],
    ["📦", "Pacote"], ["🛍️", "Sacolas de compras"], ["🛒", "Carrinho de compras"], ["🚚", "Caminhão de entrega"],
    ["🚗", "Carro"], ["🏠", "Casa"], ["🏪", "Loja de conveniência"], ["💡", "Lâmpada"],
    ["📱", "Telefone celular"], ["☎️", "Telefone no gancho"], ["💻", "Laptop"], ["📷", "Câmera"],
    ["📝", "Memorando"], ["📚", "Livros"], ["✉️", "Envelope"], ["🔑", "Chave"],
    ["🔒", "Cadeado"], ["🔗", "Link"], ["🔧", "Chave inglesa"], ["🔨", "Martelo"],
    ["⚽", "Bola de futebol"], ["🏀", "Bola de basquete"],
  ],
};

export const EMOJIS: readonly Emoji[] = EMOJI_CATEGORIES.flatMap(({ id }) =>
  groups[id].map(([value, label]) => ({ value, label, category: id }))
);

/** Minúsculas y sin acentos: «corazon» encuentra «Corazón». */
export function emojiSearchText(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");
}

/**
 * Lo que enseña el selector: con búsqueda, en todo el catálogo (la búsqueda
 * manda sobre la categoría); sin ella, la categoría elegida o todo.
 */
export function filterEmojis(search: string, category: EmojiCategory | "all"): readonly Emoji[] {
  const query = emojiSearchText(search.trim());
  if (query) {
    return EMOJIS.filter(
      (emoji) => emojiSearchText(emoji.label).includes(query) || emoji.value === search.trim()
    );
  }
  return category === "all" ? EMOJIS : EMOJIS.filter((emoji) => emoji.category === category);
}

/**
 * Inserta en el cursor o reemplaza la selección, y dice dónde queda el cursor:
 * justo detrás del emoji, en unidades UTF-16 (lo que usa `setSelectionRange`).
 */
export function insertAtSelection(
  text: string,
  start: number,
  end: number,
  emoji: string
): { text: string; caret: number } {
  const from = Math.max(0, Math.min(start, end, text.length));
  const to = Math.max(from, Math.min(Math.max(start, end), text.length));
  return { text: text.slice(0, from) + emoji + text.slice(to), caret: from + emoji.length };
}
