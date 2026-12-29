// Thumbnail URLs + lazy image component.
// Supabase Storage supports on-the-fly resize/quality through the image
// transformation endpoint (/render/image/public/...). Any other CDN URL is
// returned unchanged, so this never breaks existing images.
import React, { useState } from 'react';
import { Image, View, ActivityIndicator } from 'react-native';

export function thumbUrl(url, width = 240, quality = 70) {
  const raw = String(url || '').trim();
  if (!raw || raw.startsWith('data:') || raw.startsWith('file:')) return raw;
  if (raw.includes('/storage/v1/object/public/')) {
    const transformed = raw
      .replace('/storage/v1/object/public/', '/storage/v1/render/image/public/')
      .replace(/\/storage\/v1\/render\/image\/public\/(.+?)(\?|$)/, (m, path, q) => `/storage/v1/render/image/public/${path}?width=${width}&quality=${quality}&resize=contain${q ? '&' : ''}`);
    return transformed;
  }
  return raw;
}

/** Lazy image: only mounts the native Image when visible (FlatList windowing)
 *  and shows a tiny placeholder while loading. */
export const LazyThumb = React.memo(function LazyThumb({ uri, width = 240, style, radius = 10 }) {
  const [loaded, setLoaded] = useState(false);
  const [triedOriginal, setTriedOriginal] = useState(false);
  const [failed, setFailed] = useState(false);
  const optimized = thumbUrl(uri, width);
  const src = triedOriginal ? String(uri || '').trim() : optimized;
  if (!src || failed) {
    return <View style={[{ width: 64, height: 48, borderRadius: radius, backgroundColor: 'rgba(255,255,255,0.06)' }, style]} />;
  }
  return (
    <View style={[{ width: 64, height: 48, borderRadius: radius, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.06)' }, style]}>
      <Image
        source={{ uri: src }}
        style={{ width: '100%', height: '100%' }}
        resizeMode="cover"
        fadeDuration={180}
        onLoad={() => setLoaded(true)}
        onError={() => {
          // Image transformation may be disabled on the Supabase project:
          // fall back once to the original URL so the image still shows.
          if (!triedOriginal && optimized !== String(uri || '').trim()) setTriedOriginal(true);
          else setFailed(true);
        }}
      />
      {!loaded && !failed ? <ActivityIndicator size="small" style={{ position: 'absolute', alignSelf: 'center', top: '30%' }} /> : null}
    </View>
  );
});
