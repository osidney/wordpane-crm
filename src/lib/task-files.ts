export const taskFileTypes = ".pdf,.jpg,.jpeg,.png,.webp,.txt";
export const taskFileLimit = 5 * 1024 * 1024;
export const taskBatchLimit = 8 * 1024 * 1024;
export const taskBatchCount = 5;
export const taskBatchError = "Envie até 5 anexos por vez, com no máximo 8 MB no total.";

export function taskFileError(files: Pick<File, "size" | "name">[]) {
  if (files.length > taskBatchCount) return taskBatchError;
  for (const file of files) {
    if (!file.size) return "Escolha um arquivo que não esteja vazio.";
    if (file.size > taskFileLimit) return "O anexo pode ter até 5 MB.";
    if (!taskFileTypes.split(",").some(ext => file.name.toLowerCase().endsWith(ext)))
      return "Envie um arquivo PDF, PNG, JPEG, WebP ou TXT válido.";
  }
  return files.reduce((sum, file) => sum + file.size, 0) > taskBatchLimit ? taskBatchError : null;
}
