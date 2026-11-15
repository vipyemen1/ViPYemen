/**
 * 🏘️ الأحياء/القرى الوطنية — تُحمَّل عند الطلب من ملف عام (42,368 اسماً)
 * بدل تضخيم حزمة التطبيق. تُطابق المحافظة/المديرية باسم مُطبَّع.
 */
export interface NeighborhoodData {
  source: string;
  license: string;
  generatedAt: string;
  totalNeighborhoods: number;
  governorates: {
    name: string;
    districts: { name: string; neighborhoods: string[] }[];
  }[];
}

let cache: Promise<NeighborhoodData | null> | null = null;

export function normalizePlace(value: string): string {
  return String(value ?? "")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\u0621-\u064A0-9a-zA-Z]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function loadNeighborhoods(): Promise<NeighborhoodData | null> {
  if (cache) return cache;
  cache = fetch(`${import.meta.env.BASE_URL}data/yemen-neighborhoods.json`, {
    headers: { Accept: "application/json" },
  })
    .then((res) => (res.ok ? (res.json() as Promise<NeighborhoodData>) : null))
    .catch(() => null);
  return cache;
}

export async function neighborhoodsFor(
  governorate: string,
  district: string
): Promise<string[]> {
  const data = await loadNeighborhoods();
  if (!data) return [];
  const govKey = normalizePlace(governorate);
  const districtKey = normalizePlace(district);
  const gov = data.governorates.find((g) => normalizePlace(g.name) === govKey);
  if (!gov) return [];
  if (districtKey) {
    const d = gov.districts.find((x) => normalizePlace(x.name) === districtKey);
    if (d) return d.neighborhoods;
  }
  return [...new Set(gov.districts.flatMap((d) => d.neighborhoods))];
}
