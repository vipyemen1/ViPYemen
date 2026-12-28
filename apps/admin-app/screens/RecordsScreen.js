import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';
import { fetchRows, insertRow, nowIso, patchRow, removeRow, requireAdmin, showError, statusColor } from '../lib/adminApi';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { useLiveRefresh } from '../lib/useLive';

/**
 * Generic admin list screen used by the ported web tabs.
 * Real table + real rows: search, filters, details, status actions, edit, delete, create.
 *
 * config = {
 *   title, subtitle, table, select, orderCol,
 *   searchFields: string[], searchPlaceholder,
 *   statusOptions: [{ key, label }], statusCol,
 *   categoryOptions: [{ key, label, values }], categoryCol,
 *   titleOf(row), summaryOf(row) => string[], detailsOf(row) => [[label, value]],
 *   actionsOf(row) => [{ label, kind, patch, confirm, after }],
 *   editFields: [{ col, label, multiline, numeric }],
 *   createFields: [{ col, label, multiline, numeric, defaultValue }],
 *   allowDelete, emptyText
 * }
 */
function initialDraft(fields) {
  const out = {};
  for (const f of fields || []) out[f.col] = f.defaultValue != null ? String(f.defaultValue) : '';
  return out;
}

export default function RecordsScreen({ config }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('all');
  const [expandedId, setExpandedId] = useState(null);
  const [edit, setEdit] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [draft, setDraft] = useState(() => initialDraft(config.createFields));
  const [loadError, setLoadError] = useState('');

  async function load() {
    setLoading(true);
    try {
      const data = await fetchRows(config.table, { select: config.select || '*', order: config.orderCol || 'created_at', limit: 500 });
      setRows(data);
      setLoadError('');
    } catch (e) { setLoadError(String(e?.message || e)); } finally { setLoading(false); }
  }

  useEffect(() => { load(); }, [config.table]);
  useLiveRefresh(load, [config.table]);

  async function run(row, action) {
    const ask = () => {
      setBusyId(row.id);
      (async () => {
        try {
          await requireAdmin();
          const patch = typeof action.patch === 'function' ? action.patch(row) : (action.patch || {});
          const sb = getSupabase();
          const { error } = await sb.from(config.table).update({ ...patch, ...(config.table === 'contracts' ? {} : {}) }).eq('id', row.id);
          if (error) throw error;
          if (action.after) await action.after(row);
          await load();
        } catch (e) { showError(e); } finally { setBusyId(null); }
      })();
    };
    if (action.confirm) Alert.alert(action.confirm, `${action.label} — ${config.titleOf(row)}؟`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'تأكيد', onPress: ask },
    ]);
    else ask();
  }

  function openEdit(row) {
    if (expandedId === row.id) { setExpandedId(null); setEdit(null); return; }
    const next = {};
    for (const f of config.editFields || []) next[f.col] = row[f.col] != null ? String(row[f.col]) : '';
    setExpandedId(row.id);
    setEdit({ id: row.id, values: next });
  }

  async function saveEdit() {
    if (!edit) return;
    setBusyId(edit.id);
    try {
      const patch = {};
      for (const f of config.editFields || []) {
        const raw = edit.values[f.col];
        patch[f.col] = f.numeric ? (raw === '' ? null : Number(raw)) : (String(raw).trim() || null);
      }
      await patchRow(config.table, edit.id, patch);
      setExpandedId(null);
      setEdit(null);
      await load();
    } catch (e) { showError(e); } finally { setBusyId(null); }
  }

  async function create() {
    const required = (config.createFields || []).filter((f) => f.required);
    for (const f of required) {
      if (!String(draft[f.col] || '').trim()) { Alert.alert('تنبيه', `${f.label} مطلوب`); return; }
    }
    try {
      const payload = {};
      for (const f of config.createFields || []) {
        const raw = draft[f.col];
        payload[f.col] = f.numeric ? (raw === '' || raw == null ? null : Number(raw)) : (String(raw || '').trim() || null);
        if (payload[f.col] == null && f.defaultValue != null) payload[f.col] = f.defaultValue;
        if (payload[f.col] == null && f.required) payload[f.col] = '';
      }
      await insertRow(config.table, payload);
      setDraft(initialDraft(config.createFields));
      setCreateOpen(false);
      await load();
    } catch (e) { showError(e); }
  }

  async function remove(row) {
    Alert.alert('حذف', `حذف «${config.titleOf(row)}» نهائياً؟`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: async () => {
          setBusyId(row.id);
          try { await removeRow(config.table, row.id); await load(); }
          catch (e) { showError(e); } finally { setBusyId(null); }
        },
      },
    ]);
  }

  const term = q.trim();
  const filtered = useMemo(() => rows.filter((row) => {
    if (config.statusOptions && status !== 'all' && row[config.statusCol || 'status'] !== status) return false;
    if (config.categoryOptions && category !== 'all') {
      const opt = config.categoryOptions.find((o) => o.key === category);
      if (opt && Array.isArray(opt.values) && !opt.values.includes(row[config.categoryCol || 'category'])) return false;
      if (opt && !opt.values && row[config.categoryCol || 'category'] !== category) return false;
    }
    if (!term) return true;
    return (config.searchFields || [])
      .map((f) => row[f])
      .filter((v) => v != null && v !== '')
      .some((v) => String(v).includes(term));
  }), [rows, status, category, term, config]);

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <View style={ui.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={ui.title}>{config.title}</Text>
          <Text style={[ui.muted, { marginTop: 4 }]}>{config.subtitle} — {filtered.length}</Text>
        </View>
        <Pressable onPress={load} style={ui.smallBtn} accessibilityRole="button">
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
            <Icon name="RefreshCw" size={14} color={C.goldText} />
            <Text style={ui.smallBtnText}>{loading ? '...' : 'تحديث'}</Text>
          </View>
        </Pressable>
      </View>

      <ErrorState message={loadError} onRetry={load} />

      {config.statsOf ? (
        <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
          {(config.statsOf(rows) || []).map((s) => (
            <View key={s.label} style={ui.statCard}>
              <Text style={ui.statLabel}>{s.label}</Text>
              <Text style={[ui.statValue, s.color ? { color: s.color } : null]}>{s.value}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={ui.card}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: C.inputBorder, borderRadius: 12, backgroundColor: C.inputBg, paddingHorizontal: 12, marginBottom: 10 }}>
          <Icon name="Search" size={16} color={C.textMuted} />
          <TextInput
            style={{ flex: 1, color: C.text, fontSize: 14, textAlign: 'right', paddingVertical: 10 }}
            placeholder={config.searchPlaceholder || 'بحث'}
            placeholderTextColor={C.textMuted}
            value={q}
            onChangeText={setQ}
          />
        </View>
        {config.statusOptions ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 6 }}>
            {[{ key: 'all', label: 'الكل' }, ...config.statusOptions].map((o) => (
              <Pressable key={o.key} onPress={() => setStatus(o.key)} style={[ui.chip, status === o.key ? { borderColor: C.gold500 } : null]}>
                <Text style={ui.chipText}>{o.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {config.categoryOptions ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {[{ key: 'all', label: 'كل التصنيفات' }, ...config.categoryOptions].map((o) => (
              <Pressable key={o.key} onPress={() => setCategory(o.key)} style={[ui.chip, category === o.key ? { borderColor: C.gold500 } : null]}>
                <Text style={ui.chipText}>{o.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </View>

      {config.createFields ? (
        <View style={ui.card}>
          <Pressable onPress={() => setCreateOpen((v) => !v)} accessibilityRole="button" style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={ui.h2}>{config.createTitle || 'إضافة جديدة'}</Text>
            <Icon name={createOpen ? 'ChevronDown' : 'Pencil'} size={16} color={C.goldText} />
          </Pressable>
          {createOpen ? (
            <View style={{ marginTop: 8 }}>
              {config.createFields.map((f) => (
                <View key={f.col}>
                  <Text style={ui.label}>{f.label}{f.required ? ' *' : ''}</Text>
                  <TextInput
                    style={[ui.input, f.multiline ? ui.inputMultiline : null]}
                    multiline={!!f.multiline}
                    keyboardType={f.numeric ? 'numeric' : 'default'}
                    value={draft[f.col] || ''}
                    onChangeText={(v) => setDraft((d) => ({ ...d, [f.col]: v }))}
                    placeholderTextColor={C.textMuted}
                  />
                </View>
              ))}
              <Pressable onPress={create} style={ui.btnGold} accessibilityRole="button">
                <Text style={ui.btnGoldText}>حفظ</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {loading && rows.length === 0 ? <ActivityIndicator color={C.gold400} style={{ marginTop: 20 }} /> : null}
      {!loading && filtered.length === 0 ? (
        <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>{config.emptyText || 'لا توجد سجلات مطابقة.'}</Text></View>
      ) : null}

      {filtered.map((row) => {
        const open = expandedId === row.id;
        const busy = busyId === row.id;
        const statusValue = row[config.statusCol || 'status'];
        const actions = config.actionsOf ? config.actionsOf(row) : [];
        return (
          <View key={row.id} style={ui.card}>
            <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <Text style={{ flex: 1, color: C.textTitle, fontSize: 14, fontWeight: '800', textAlign: 'right' }}>{config.titleOf(row)}</Text>
              {statusValue ? (
                <View style={[ui.chip, { borderColor: statusColor(statusValue) }]}>
                  <Text style={[ui.chipText, { color: statusColor(statusValue) }]}>{config.statusOptions?.find((o) => o.key === statusValue)?.label || statusValue}</Text>
                </View>
              ) : null}
            </View>
            {(config.summaryOf ? config.summaryOf(row) : []).map((line, i) => (
              <Text key={i} style={[ui.muted, { marginTop: i === 0 ? 4 : 2 }]}>{line}</Text>
            ))}
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {actions.map((a) => (
                <Pressable key={a.label} onPress={() => run(row, a)} disabled={busy} style={
                  a.kind === 'success' ? ui.successBtn : a.kind === 'danger' ? ui.dangerBtn : a.kind === 'warn' ? ui.warnBtn : ui.smallBtn
                } accessibilityRole="button">
                  <Text style={a.kind === 'success' ? ui.successBtnText : a.kind === 'danger' ? ui.dangerBtnText : a.kind === 'warn' ? ui.warnBtnText : ui.smallBtnText}>{a.label}</Text>
                </Pressable>
              ))}
              {config.detailsOf ? (
                <Pressable onPress={() => (open ? (setExpandedId(null), setEdit(null)) : setExpandedId(row.id))} style={ui.smallBtn} accessibilityRole="button">
                  <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 4 }}>
                    <Icon name={open ? 'ChevronDown' : 'Eye'} size={13} color={C.goldText} />
                    <Text style={ui.smallBtnText}>{open ? 'إغلاق' : 'التفاصيل'}</Text>
                  </View>
                </Pressable>
              ) : null}
              {config.editFields ? (
                <Pressable onPress={() => openEdit(row)} style={ui.smallBtn} accessibilityRole="button">
                  <Text style={ui.smallBtnText}>{open && edit?.id === row.id ? 'إغلاق التعديل' : 'تعديل'}</Text>
                </Pressable>
              ) : null}
              {config.allowDelete !== false ? (
                <Pressable onPress={() => remove(row)} disabled={busy} style={ui.dangerBtn} accessibilityRole="button">
                  <Text style={ui.dangerBtnText}>حذف</Text>
                </Pressable>
              ) : null}
            </View>

            {open && config.detailsOf ? (
              <View style={{ marginTop: 10, borderTopWidth: 1, borderColor: C.divider, paddingTop: 10 }}>
                {config.detailsOf(row).map(([label, value], i) => (
                  <Text key={i} style={[ui.body, { marginTop: 2 }]}>{label}: <Text style={{ color: C.text }}>{value == null || value === '' ? '-' : String(value)}</Text></Text>
                ))}
                {config.notesOf ? config.notesOf(row) : null}
              </View>
            ) : null}

            {edit && edit.id === row.id ? (
              <View style={{ marginTop: 12, borderTopWidth: 1, borderColor: C.divider, paddingTop: 12 }}>
                {(config.editFields || []).map((f) => (
                  <View key={f.col}>
                    <Text style={ui.label}>{f.label}</Text>
                    <TextInput
                      style={[ui.input, f.multiline ? ui.inputMultiline : null]}
                      multiline={!!f.multiline}
                      keyboardType={f.numeric ? 'numeric' : 'default'}
                      value={edit.values[f.col]}
                      onChangeText={(v) => setEdit((e) => ({ ...e, values: { ...e.values, [f.col]: v } }))}
                    />
                  </View>
                ))}
                <Pressable onPress={saveEdit} disabled={busy} style={ui.btnGold} accessibilityRole="button">
                  <Text style={ui.btnGoldText}>{busy ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

export { nowIso };
