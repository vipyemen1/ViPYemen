/**
 * يبني قائمة الأحياء/القرى الوطنية الكاملة من بيانات التقسيم الإداري اليمني
 * (YemenOpenSource/Yemen-info) إلى ملف JSON يُحمَّل عند الطلب في نموذج الإعلان.
 * لا يُضمَّن في حزمة التطبيق حتى لا يثقل التحميل الأولي.
 */
import fs from "node:fs";
import path from "node:path";

// Paths are fixed by the build definition. Never accept an arbitrary path
// from CLI arguments: this script only transforms the checked-in source into
// the public data file, so a crafted argument cannot traverse the filesystem.
const src = path.resolve("scripts/data/yemen-info.json");
const out = path.resolve("public/data/yemen-neighborhoods.json");
const raw = JSON.parse(fs.readFileSync(src, "utf8"));
const governorates = raw.governorates ?? raw.data ?? raw;

function clean(value) {
  return String(value ?? "")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

let total = 0;
const result = governorates.map((gov) => {
  const districts = (gov.districts ?? []).map((district) => {
    const names = new Set();
    for (const uzaal of district.uzaal ?? []) {
      for (const village of uzaal.villages ?? []) {
        const name = clean(village.name_ar);
        if (name.length >= 2) names.add(name);
      }
      const uzaalName = clean(uzaal.name_ar);
      if (uzaalName.length >= 2) names.add(uzaalName);
    }
    const neighborhoods = [...names].sort((a, b) => a.localeCompare(b, "ar"));
    total += neighborhoods.length;
    return { name: clean(district.name_ar_normalized || district.name_ar), neighborhoods };
  });
  return {
    name: clean(gov.name_ar_normalized || gov.name_ar),
    districts: districts.sort((a, b) => a.name.localeCompare(b.name, "ar")),
  };
});

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(
  out,
  JSON.stringify(
    {
      source: "YemenOpenSource/Yemen-info — التقسيم الإداري اليمني",
      license: "Open Data",
      generatedAt: new Date().toISOString(),
      totalNeighborhoods: total,
      governorates: result,
    },
    null,
    0
  )
);
console.log(`Generated ${out}: ${result.length} governorates, ${total} neighborhoods`);
