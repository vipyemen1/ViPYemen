import PocketBase from 'pocketbase';
import * as Notifications from 'expo-notifications';

const pb = new PocketBase(process.env.EXPO_PUBLIC_POCKETBASE_URL);

export async function createOffer({ title, image, description, price, startAt, endAt, channels, autoPublish = true }) {
  const offer = await pb.collection('offers').create({
    title, image, description, price, startAt, endAt, channels,
    status: autoPublish ? 'published' : 'draft',
    createdBy: pb.authStore.model?.id,
  });
  if (autoPublish) {
    await publishToApp(offer);
    await sendNotification(offer);
  }
  return offer;
}

export async function publishToApp(offer) {
  await pb.collection('app_feed').create({
    offerId: offer.id, type: 'offer', title: offer.title, image: offer.image,
    priority: 1, visible: true, expiresAt: offer.endAt,
  });
}

export async function sendNotification(offer) {
  await pb.collection('notifications').create({
    title: `عرض جديد: ${offer.title}`,
    body: offer.description, offerId: offer.id, target: 'all',
    sentAt: new Date().toISOString(),
  });
  await Notifications.scheduleNotificationAsync({
    content: { title: `🔥 ${offer.title}`, body: offer.description },
    trigger: null,
  });
}

export async function runScheduledPublishing() {
  const now = new Date().toISOString();
  const toPublish = await pb.collection('offers').getList(1, 50, { filter: `status = "scheduled" && startAt <= "${now}"` });
  for (const o of toPublish.items) {
    await pb.collection('offers').update(o.id, { status: 'published' });
    await publishToApp(o); await sendNotification(o);
  }
  const expired = await pb.collection('offers').getList(1, 50, { filter: `status = "published" && endAt <= "${now}"` });
  for (const o of expired.items) {
    await pb.collection('offers').update(o.id, { status: 'expired' });
  }
}
