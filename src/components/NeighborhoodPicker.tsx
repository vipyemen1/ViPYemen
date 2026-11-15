import { useEffect, useMemo, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { Input, Label } from "@/components/ui";
import { loadNeighborhoods, neighborhoodsFor, normalizePlace } from "@/lib/yemenNeighborhoods";

/**
 * 🏘️ حقل الحي — قائمة وطنية كاملة قابلة للبحث (42,368 حياً/قرية) مع السماح
 * بالكتابة الحرة لأي اسم جديد. القائمة تُحمَّل مرة واحدة عند أول تركيز.
 */
export function NeighborhoodPicker({
  value,
  onChange,
  governorate,
  district,
  required,
}: {
  value: string;
  onChange: (value: string) => void;
  governorate: string;
  district: string;
  required?: boolean;
}) {
  const [all, setAll] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const blurTimer = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void neighborhoodsFor(governorate, district)
      .then((names) => {
        if (!alive) return;
        setAll(names);
        setLoading(false);
      })
      .catch(() => {
        if (alive) setLoading(false);
      });
    void loadNeighborhoods().then((data) => {
      if (alive && data) setCount(data.totalNeighborhoods);
    });
    return () => {
      alive = false;
    };
  }, [governorate, district]);

  const filtered = useMemo(() => {
    const q = normalizePlace(value);
    if (!q) return all.slice(0, 40);
    return all
      .filter((name) => normalizePlace(name).includes(q))
      .slice(0, 40);
  }, [all, value]);

  return (
    <div>
      <Label>الحي / الشارع *</Label>
      <div className="relative">
        <Input
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            blurTimer.current = window.setTimeout(() => setOpen(false), 180);
          }}
          placeholder={district ? "ابحث عن الحي/القرية أو اكتبه" : "اختر المديرية أولاً أو اكتب الحي"}
          required={required}
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
        />
        {open && (
          <div className="absolute z-40 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-ink-700 bg-ink-950 p-1 shadow-2xl">
            {loading && <p className="px-3 py-2 text-[11px] text-ink-400">تُحمَّل الأحياء الوطنية…</p>}
            {!loading && filtered.length === 0 && (
              <p className="px-3 py-2 text-[11px] text-ink-400">
                لا يوجد تطابق — يمكنك كتابة الاسم يدوياً
              </p>
            )}
            {filtered.map((name) => (
              <button
                key={name}
                type="button"
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-right text-xs text-ink-100 hover:bg-gold-500/15 hover:text-gold-200"
                onMouseDown={(e) => {
                  e.preventDefault();
                  if (blurTimer.current) window.clearTimeout(blurTimer.current);
                  onChange(name);
                  setOpen(false);
                }}
              >
                <MapPin className="h-3.5 w-3.5 shrink-0 text-gold-400" />
                {name}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="mt-1 flex items-center gap-1 text-[10px] text-ink-400">
        <MapPin className="h-3 w-3" />
        {count > 0
          ? `القائمة الوطنية: ${count.toLocaleString("ar-YE")} حياً/قرية — اكتب للبحث`
          : "قائمة وطنية شاملة — اكتب اسم الحي أو اختره"}
      </p>
    </div>
  );
}
