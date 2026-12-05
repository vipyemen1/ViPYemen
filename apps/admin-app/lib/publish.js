import { convexMutation, convexQuery } from './convexApi';
import { getStoredToken } from './adminGuard';

async function token() {
  const t = await getStoredToken();
  if (!t) throw new Error('NO_SESSION');
  return t;
}

export async function createOffer({ title, description, imageUrl, price, discountPercent, durationDays, isFeatured, publishNow }) {
  const t = await token();
  const days = Math.max(0, Number(durationDays || 0) || 0);
  const status = publishNow ? 'published' : 'draft';
  const offerPrice = price !== '' && price !== undefined && price !== null ? Number(price) : undefined;
  const res = await convexMutation('offers:createOffer', {
    token: t,
    title: String(title || '').trim(),
    description: String(description || '').trim(),
    imageUrl: String(imageUrl || '').trim() || undefined,
    originalPrice: undefined,
    offerPrice: Number.isFinite(offerPrice) ? offerPrice : undefined,
    discountPercent: Number.isFinite(Number(discountPercent)) ? Number(discountPercent) : undefined,
    isFeatured: !!isFeatured,
    status,
    platformVisibleDays: days > 0 ? days : undefined,
  });
  return { ok: true, status, id: res?.id || null };
}

export async function createAd({ title, message, imageUrl, link, durationDays, publishNow, priority }) {
  const t = await token();
  const days = Math.max(0, Number(durationDays || 0) || 0);
  const status = publishNow ? 'active' : 'draft';
  const res = await convexMutation('ads:createAd', {
    token: t,
    title: String(title || '').trim(),
    message: String(message || '').trim(),
    status,
    priority: Number(priority || 1) || 1,
    link: String(link || '').trim() || undefined,
    imageUrl: String(imageUrl || '').trim() || undefined,
    platformVisibleDays: days > 0 ? days : undefined,
  });
  return { ok: true, status, id: res?.id || null };
}

export async function listOffers() {
  const t = await token();
  return await convexQuery('offers:listAll', { token: t });
}
export async function listAds() {
  const t = await token();
  return await convexQuery('ads:listAll', { token: t });
}
export async function publishOffer(id) {
  const t = await token();
  return await convexMutation('offers:updateOffer', { token: t, id, patch: { status: 'published' } });
}
export async function publishAd(id) {
  const t = await token();
  return await convexMutation('ads:updateAd', { token: t, id, patch: { status: 'active' } });
}
export async function deleteOffer(id) {
  const t = await token();
  return await convexMutation('offers:deleteOffer', { token: t, id });
}
export async function deleteAd(id) {
  const t = await token();
  return await convexMutation('ads:deleteAd', { token: t, id });
}
