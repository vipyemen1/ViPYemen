import PocketBase from 'pocketbase';

function getUrl() {
  const raw = (process.env.EXPO_PUBLIC_POCKETBASE_URL || '').trim();
  if (!raw || raw === 'undefined' || raw === 'null') throw new Error('NO_URL');
  return raw.replace(/\/$/, '');
}

function getPb() {
  const pb = new PocketBase(getUrl());
  return pb;
}

async function tryCreate(pb, collection, data) {
  try {
    return await pb.collection(collection).create(data, { requestKey: null });
  } catch (e) {
    return { __error: e?.message || String(e), __collection: collection };
  }
}

export async function createOffer({ title, image, description, price, startAt, endAt, channels, autoPublish = true }) {
  const pb = getPb();
  const payload = {
    title: title || '',
    image: image || '',
    description: description || '',
    price: price ?? '',
    startAt: startAt || new Date().toISOString(),
    endAt: endAt || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    channels: Array.isArray(channels) ? channels : [],
    status: autoPublish ? 'published' : 'draft',
  };

  const offer = await pb.collection('offers').create(payload, { requestKey: null });
  const result = { offer, published: false, feed: null, notification: null, errors: [] };

  if (autoPublish) {
    const feed = await tryCreate(pb, 'app_feed', {
      offerId: offer.id,
      type: 'offer',
      title: payload.title,
      image: payload.image,
      description: payload.description,
      price: payload.price,
      priority: 1,
      visible: true,
      expiresAt: payload.endAt,
      publishedAt: new Date().toISOString(),
    });
    if (feed?.__error) result.errors.push(`app_feed: ${feed.__error}`); else { result.feed = feed; result.published = true; }

    const notif = await tryCreate(pb, 'notifications', {
      title: `عرض جديد: ${payload.title}`,
      body: payload.description || '',
      offerId: offer.id,
      target: 'all',
      sentAt: new Date().toISOString(),
    });
    if (notif?.__error) result.errors.push(`notifications: ${notif.__error}`); else result.notification = notif;
  }

  return result;
}

export async function listOffers(limit = 20) {
  const pb = getPb();
  const res = await pb.collection('offers').getList(1, limit, { sort: '-created', requestKey: null });
  return Array.isArray(res?.items) ? res.items : [];
}

export async function publishExistingOffer(offer) {
  const pb = getPb();
  const updated = await pb.collection('offers').update(offer.id, { status: 'published' }, { requestKey: null });
  const feed = await tryCreate(pb, 'app_feed', {
    offerId: offer.id, type: 'offer', title: offer.title || '', image: offer.image || '',
    description: offer.description || '', price: offer.price ?? '', priority: 1, visible: true,
    expiresAt: offer.endAt || null, publishedAt: new Date().toISOString(),
  });
  return { offer: updated, feed };
}

export async function runScheduledPublishing() {
  const pb = getPb();
  const now = new Date().toISOString();
  const report = { published: 0, expired: 0, errors: [] };
  try {
    const toPublish = await pb.collection('offers').getList(1, 50, { filter: `status = "scheduled" && startAt <= "${now}"`, requestKey: null });
    for (const o of (toPublish.items || [])) {
      try {
        await pb.collection('offers').update(o.id, { status: 'published' }, { requestKey: null });
        await tryCreate(pb, 'app_feed', { offerId: o.id, type: 'offer', title: o.title || '', image: o.image || '', priority: 1, visible: true, expiresAt: o.endAt || null, publishedAt: now });
        report.published++;
      } catch (e) { report.errors.push(`publish ${o.id}: ${e?.message || e}`); }
    }
  } catch (e) { report.errors.push(`scheduled query: ${e?.message || e}`); }

  try {
    const expired = await pb.collection('offers').getList(1, 50, { filter: `status = "published" && endAt != "" && endAt <= "${now}"`, requestKey: null });
    for (const o of (expired.items || [])) {
      try { await pb.collection('offers').update(o.id, { status: 'expired' }, { requestKey: null }); report.expired++; }
      catch (e) { report.errors.push(`expire ${o.id}: ${e?.message || e}`); }
    }
  } catch (e) { report.errors.push(`expired query: ${e?.message || e}`); }
  return report;
}
