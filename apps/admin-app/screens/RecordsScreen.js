import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';
import { fetchRows, insertRow, nowIso, patchRow, removeRow, requireAdmin, showError, statusColor } from '../lib/adminApi';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { useLiveRefresh } from '../lib/useLive';
import { useCachedQuery, usePagedList } from '../lib/useQuery';

/**
 * Generic admin list screen with server-side pagination + search + filters,
 * FlatList virtualization and cached first paint.
 */
function initialDraft(fields) {
  const out = {};
  for (const f of fields || []) out[f.col] = f.defaultValue != null ? String(f.defaultValue) : '';
  return out;
}
function useDebounced(value, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), delay); return () => clearTimeout(t); }, [value, delay]);
  return v;
}
const PAGE_SIZE = 25;

export default function RecordsScreen({ config }) {
  const [q, setQ] = useState('');
  const term = useDebounced(q.trim());
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('all');
  const [expandedId, setExpandedId] = useState(null);
  const [edit, setEdit] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [draft, setDraft] = useState(() => initialDraft(config.createFields));

  const statusCol = config.statusCol || 'status';
  const categoryCol = config.categoryCol || 'category';
  const key = useMemo(() => `records:${config.table}:${status}:${category}:${term}`, [config.table, status, category, term]);

  const fetchPage = useCallback(async ({ offset, limit }) => {
    const sb = getSupabase();
    let query = sb.from(config.table).select(config.select || '*', { count: 'exact' })
      .order(config.orderCol || 'created_at', { ascending: false }).order('id', { ascending: false });
    if (config.statusOptions && status !== 'all') query = query.eq(statusCol, status);
    if (config.categoryOptions && category !== 'all') {
      const opt = config.categoryOptions.find((o) => o.key === category);
      if (opt && Array.isArray(opt.values)) query = query.in(categoryCol, opt.values);
      else query = query.eq(categoryCol, category);
    }
    if (term && (config.searchFields || []).length) {
      const safe = term.replace(/[%,()]/g, ' ').trim();
      if (safe) query = query.or(config.searchFields.map((f) => `${f}.ilike.%${safe}%`).join(','));
    }
    const { data, error, count } = await query.range(offset, offset + limit - 1);
    if (error) throw error;
    return { items: data || [], total: count ?? (data || []).length };
  }, [config.table, config.select, config.orderCol, config.statusOptions, config.categoryOptions, config.searchFields, statusCol, categoryCol, status, category, term]);

  const list = usePagedList(key, fetchPage, { pageSize: PAGE_SIZE, screen: `records:${config.table}` });
  const { items: rows, total, loading, refreshing, loadingMore, error: loadError, reload, setItems, loadMore } = list;

  const statsQuery = useCachedQuery(
    `records:stats:${config.table}`,
    async () => {
      const sb = getSupabase();
      const out = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from(config.table).select('*').order(config.orderCol || 'created_at', { ascending: false }).range(from, from + 999);
        if (error) throw error;
        out.push(...(data || []));
        if (!data || data.length < 1000) break;
      }
      return out;
    },
    { ttl: 60000, enabled: !!config.statsOf, screen: `records_stats:${config.table}` },
  );

  useLiveRefresh(() => { reload(); if (config.statsOf) statsQuery.reload(); }, [config.table], { pollMs: 120000 });

  async function run(row, action) {
    const ask = () => {
      setBusyId(row.id);
      (async () => {
        try {
          await requireAdmin();
          const patch = typeof action.patch === 'function' ? action.patch(row) : (action.patch || {});
          const sb = getSupabase();
          const { error } = await sb.from(config.table).update({ ...patch }).eq('id', row.id);
          if (error) throw error;
          setItems((prev) => prev.map((x) => (x.id === row.id ? { ...x, ...patch } : x)));
          if (action.after) await action.after(row);
          reload();
          if (config.statsOf) statsQuery.reload();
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
      setItems((prev) => prev.map((x) => (x.id === edit.id ? { ...x, ...patch } : x)));
      setExpandedId(null);
      setEdit(null);
      if (config.statsOf) statsQuery.reload();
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
      reload();
      if (config.statsOf) statsQuery.reload();
    } catch (e) { showError(e); }
  }

  async function remove(row) {
    Alert.alert('حذف', `حذف «${config.titleOf(row)}» نهائياً؟`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف', style: 'destructive',
        onPress: async () => {
          setBusyId(row.id);
          try {
            await removeRow(config.table, row.id);
            setItems((prev) => prev.filter((x) => x.id !== row.id));
            if (config.statsOf) statsQuery.reload();
          } catch (e) { showError(e); } finally { setBusyId(null); }
        },
      },
    ]);
  }

  const statsRows = statsQuery.data || rows;

  const renderItem = useCallback(({ item: row }) => {
    const open = expandedId === row.id;
    const busy = busyId === row.id;
    const statusValue = row[statusCol];
    const actions = config.actionsOf ? config.actionsOf(row) : [];
    return (
      <View style={ui.card}>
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
  }, [expandedId, busyId, edit, statusCol, config, remove, saveEdit]);

  return (
    <FlatList
      style={ui.scroll}
      contentContainerStyle={ui.content}
      data={rows}
      keyExtractor={(row) => String(row.id)}
      renderItem={renderItem}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={7}
      removeClippedSubviews
      onEndReached={loadMore}
      onEndReachedThreshold={0.4}
      ListHeaderComponent={(
        <View>
          <View style={ui.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={ui.title}>{config.title}</Text>
              <Text style={[ui.muted, { marginTop: 4 }]}>{config.subtitle} — {rows.length}{total > rows.length ? ` من ${total}` : ''}</Text>
            </View>
            <Pressable onPress={() => reload()} style={ui.smallBtn} accessibilityRole="button">
              <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
                <Icon name="RefreshCw" size={14} color={C.goldText} />
                <Text style={ui.smallBtnText}>{refreshing ? '...' : 'تحديث'}</Text>
              </View>
            </Pressable>
          </View>

          <ErrorState message={loadError} onRetry={() => reload()} />
          {loadError && rows.length > 0 ? <View style={ui.card}><Text style={{ color: C.warning, fontSize: 12, fontWeight: '700', textAlign: 'right' }}>لا يوجد اتصال — تُعرض بيانات محفوظة. سيُحدَّث تلقائياً عند عودة الشبكة.</Text></View> : null}

          {config.statsOf ? (
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
              {(config.statsOf(statsRows) || []).map((s) => (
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
              <FlatList
                horizontal
                showsHorizontalScrollIndicator={false}
                data={[{ key: 'all', label: 'الكل' }, ...config.statusOptions]}
                keyExtractor={(o) => o.key}
                contentContainerStyle={{ gap: 8, paddingBottom: 6 }}
                renderItem={({ item: o }) => (
                  <Pressable onPress={() => setStatus(o.key)} style={[ui.chip, status === o.key ? { borderColor: C.gold500 } : null]}>
                    <Text style={ui.chipText}>{o.label}</Text>
                  </Pressable>
                )}
              />
            ) : null}
            {config.categoryOptions ? (
              <FlatList
                horizontal
                showsHorizontalScrollIndicator={false}
                data={[{ key: 'all', label: 'كل التصنيفات' }, ...config.categoryOptions]}
                keyExtractor={(o) => o.key}
                contentContainerStyle={{ gap: 8 }}
                renderItem={({ item: o }) => (
                  <Pressable onPress={() => setCategory(o.key)} style={[ui.chip, category === o.key ? { borderColor: C.gold500 } : null]}>
                    <Text style={ui.chipText}>{o.label}</Text>
                  </Pressable>
                )}
              />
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
          {!loading && rows.length === 0 ? (
            <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>{config.emptyText || 'لا توجد سجلات مطابقة.'}</Text></View>
          ) : null}
        </View>
      )}
      ListFooterComponent={loadingMore ? <ActivityIndicator color={C.gold400} style={{ marginTop: 12 }} /> : (rows.length < total ? (
        <Pressable onPress={loadMore} style={[ui.smallBtn, { justifyContent: 'center', marginTop: 8 }]} accessibilityRole="button">
          <Text style={ui.smallBtnText}>تحميل المزيد ({Math.max(0, total - rows.length)} متبقي)</Text>
        </Pressable>
      ) : null)}
    />
  );
}

export { nowIso };
