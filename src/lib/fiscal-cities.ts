// IBGE · https://servicodados.ibge.gov.br/api/v1/localidades/municipios
// Resolução local. Nenhum dado do tomador é enviado a serviços de geocodificação.
import cities from "./fiscal-cities-data.json";

export const fiscalCities: Readonly<Record<string, string>> = cities;
const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const byName = new Map(
  Object.entries(fiscalCities).map(([code, name]) => [normalize(name), code]),
);
export function cityCode(city: string, uf: string) {
  return byName.get(normalize(city + " - " + uf));
}
