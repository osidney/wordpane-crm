/** O primeiro pacote OpusHead identifica o codec e a quantidade de canais. */
export function isOggOpusMono(data: Buffer) {
  const header = data.indexOf("OpusHead", 0, "ascii");
  return data.toString("ascii", 0, 4) === "OggS" && header >= 0 && header <= 300 && data[header + 9] === 1;
}
