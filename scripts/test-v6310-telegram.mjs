// Simulation test for v6.30.10 Telegram channel id handling.
// Imports the same shared helper used by telegram-admin and auto-ingest, then
// simulates save -> getChat validation -> send test -> publish with a fake API.
// This is NOT a live Telegram test.
import {
  normalizeChatId, parseChatIds, chatValidationError, channelHelp,
} from '../supabase/functions/_shared/telegram.ts';

let failed = 0;
const ok = (name, cond, extra = '') => {
  if (!cond) { console.error('FAIL:', name, extra); failed = 1; }
  else console.log('PASS:', name);
};

// --- normalization (save + read) ------------------------------------------
ok('normalize 1004412018825 -> -1004412018825', normalizeChatId('1004412018825') === '-1004412018825');
ok('normalize " 1004412018825 " with spaces', normalizeChatId('  1004412018825  ') === '-1004412018825');
ok('normalize +1004412018825', normalizeChatId('+1004412018825') === '-1004412018825');
ok('normalize already negative stays', normalizeChatId('-1004412018825') === '-1004412018825');
ok('normalize @ViPYemen77 -> @vipyemen77', normalizeChatId('@ViPYemen77') === '@vipyemen77');
ok('normalize t.me link', normalizeChatId('https://t.me/ViPYemen77') === '@vipyemen77');
ok('non-channel numeric id stays positive', normalizeChatId('441201882') === '441201882');
ok('parseChatIds splits comma list', JSON.stringify(parseChatIds('1004412018825, @ViPYemen77')) === JSON.stringify(['-1004412018825', '@vipyemen77']));
ok('parseChatIds de-duplicates', parseChatIds('1004412018825,-1004412018825').length === 1);
ok('help text mentions -100', channelHelp().includes('-100'));

// --- Arabic error messages -------------------------------------------------
const notFound = chatValidationError(new Error('TELEGRAM_API: chat not found (code 400)'), 'vipyemen_bot');
ok('chat not found -> clear Arabic message', notFound.includes('chat not found') && notFound.includes('-100') && notFound.includes('@vipyemen_bot') && notFound.includes('مشرف'));
const rights = chatValidationError(new Error('TELEGRAM_API: not enough rights to send text messages (code 400)'));
ok('missing rights -> Arabic supervisor message', rights.includes('مشرف'));

// --- simulated save/getChat/sendTest/publish flow --------------------------
const api = {
  config: {}, // app_config telegram_channel
  calls: [],
  async tg(method, payload) {
    this.calls.push({ method, payload });
    if (method === 'getMe') return { id: 1, username: 'vipyemen_bot' };
    if (method === 'getChat') {
      if (String(payload.chat_id) !== '-1004412018825') {
        throw new Error('TELEGRAM_API: chat not found (code 400)');
      }
      return { id: -1004412018825, title: 'ViP Yemen', username: null, type: 'channel' };
    }
    if (method === 'sendMessage') {
      if (String(payload.chat_id) !== '-1004412018825') throw new Error('TELEGRAM_API: chat not found (code 400)');
      return { message_id: 777, chat: { id: -1004412018825 } };
    }
    throw new Error('unexpected ' + method);
  },
};

async function saveTelegram(rawInput) {
  const ids = parseChatIds(rawInput);
  if (!ids.length) return { ok: false, error: `أدخل معرف القناة أولاً. ${channelHelp()}` };
  const me = await api.tg('getMe', {});
  for (const id of ids) {
    try { await api.tg('getChat', { chat_id: id }); }
    catch (e) { return { ok: false, error: chatValidationError(e, me.username) }; }
  }
  api.config.telegram_channel = { chat_id: ids[0], chat_ids: ids };
  return { ok: true, ready: true, channel_id: ids[0], title: 'ViP Yemen' };
}

// admin pastes the buggy positive id exactly as stored live
const saved = await saveTelegram('1004412018825');
ok('save: buggy positive id is normalized then validated by getChat', saved.ok === true && saved.channel_id === '-1004412018825', JSON.stringify(saved));
ok('save: getChat got the negative id', api.calls.some((c) => c.method === 'getChat' && c.payload.chat_id === '-1004412018825'));
ok('save: stored config is normalized', api.config.telegram_channel.chat_id === '-1004412018825');

const bad = await saveTelegram('-1009999999999');
ok('save: wrong channel rejected with Arabic message (no silent save)', bad.ok === false && bad.error.includes('chat not found') && bad.error.includes('-100'), JSON.stringify(bad));

// read path: a stale/positive stored row must still resolve negative
const stored = normalizeChatId('1004412018825');
ok('read: stale positive stored value resolves negative', stored === '-1004412018825');

const sent = await api.tg('sendMessage', { chat_id: api.config.telegram_channel.chat_id, text: '✅ ViP Yemen — رسالة تجريبية' });
ok('sendTest: message sent to normalized channel', sent.message_id === 777);

// publish path: listing accepted -> telegram message id
api.calls = [];
const pub = await api.tg('sendMessage', { chat_id: api.config.telegram_channel.chat_id, text: '📢 وظيفة جديدة على ViP Yemen' });
ok('publish: accepted listing published to channel with message_id', pub.message_id === 777 && api.calls[0].payload.chat_id === '-1004412018825');

console.log(failed ? 'TELEGRAM SIMULATION FAILED' : 'TELEGRAM SIMULATION PASSED');
process.exit(failed);
