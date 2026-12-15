import { execFile } from "node:child_process";

function command(
  program: string,
  args: string[],
  data: Buffer,
  timeout: number,
  maxBuffer = 2000000,
) {
  return new Promise<Buffer>((resolve, reject) => {
    const child = execFile(
      program,
      args,
      {
        encoding: "buffer",
        timeout,
        maxBuffer,
        killSignal: "SIGKILL",
        env: {
          NODE_ENV: process.env.NODE_ENV,
          PATH: process.env.PATH,
          OMP_THREAD_LIMIT: "1",
          LC_ALL: "C",
        },
      },
      (err, out) => (err ? reject(err) : resolve(out)),
    );
    child.stdin?.on("error", reject);
    child.stdin?.end(data);
  });
}

export function words(tsv: string) {
  const lines: string[] = [];
  let previous = "",
    sum = 0,
    count = 0;
  for (const row of tsv.split("\n")) {
    const parts = row.split("\t");
    const value = parts[11]?.trim();
    const confidence = Number(parts[10]);
    if (
      parts[0] !== "5" ||
      !value ||
      !Number.isFinite(confidence) ||
      confidence < 0 ||
      confidence > 100
    )
      continue;
    const line = parts.slice(2, 5).join("/");
    if (line !== previous) lines.push(value);
    else lines[lines.length - 1] += " " + value;
    previous = line;
    sum += confidence;
    count++;
  }
  if (!count) throw Error("Página ilegível");
  return { text: lines.join("\n"), confidence: Math.floor(sum / count) };
}

let running = 0;
export async function pdfSource(data: Buffer) {
  if (data.length > 5000000 || running >= 2)
    throw Error("Limite de importação");
  running++;
  try {
    const deadline = Date.now() + 50000;
    const remaining = () => {
      const ms = deadline - Date.now();
      if (ms <= 0) throw Error("Tempo esgotado");
      return Math.min(ms, 9000);
    };
    const raw = await command(
      "pdftotext",
      ["-l", "61", "-", "-"],
      data,
      remaining(),
    );
    const sections = raw.toString().replace(/\f$/, "").split("\f");
    const ocr: { page: number; confidence: number }[] = [];
    const result: string[] = [];
    const pages = sections.slice(0, 60);
    if (pages.filter((p) => !p.trim()).length > 12) throw Error("Divida o PDF");
    for (const [i, part] of pages.entries()) {
      let text = part.replace(/\s+/g, " ").trim();
      const page = i + 1;
      if (!text) {
        const raster = await command(
          "pdftoppm",
          [
            "-f",
            String(page),
            "-l",
            String(page),
            "-singlefile",
            "-scale-to",
            "2000",
            "-gray",
            "-",
          ],
          data,
          remaining(),
          4500000,
        );
        const tsv = await command(
          "tesseract",
          ["stdin", "stdout", "-l", "por", "--psm", "6", "tsv"],
          raster,
          remaining(),
        );
        const reading = words(tsv.toString());
        text = reading.text;
        ocr.push({ page, confidence: reading.confidence });
      }
      result.push("[Página " + page + "]\n" + text);
    }
    return { text: result.join("\n\n"), ocr, truncated: sections.length > 60 };
  } finally {
    running--;
  }
}
