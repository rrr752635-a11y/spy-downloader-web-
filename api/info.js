const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

async function resolveUrl(input) {
  if (/vm\.tiktok\.com|vt\.tiktok\.com|\/t\//.test(input)) {
    const r = await fetch(input, { redirect: 'follow', headers: { 'User-Agent': UA } });
    return r.url;
  }
  return input;
}

async function getLyrics(artist, title) {
  const headers = { 'User-Agent': 'SpyDownloaderWeb/1.0' };
  if (artist) {
    const q = new URLSearchParams({ track_name: title, artist_name: artist });
    const r = await fetch(`https://lrclib.net/api/get?${q}`, { headers });
    if (r.ok) {
      const d = await r.json();
      if (d.plainLyrics || d.syncedLyrics) return d;
    }
  }
  const r2 = await fetch(
    `https://lrclib.net/api/search?q=${encodeURIComponent(`${artist} ${title}`.trim())}`,
    { headers }
  );
  const list = r2.ok ? await r2.json() : [];
  return list[0] ?? null;
}

export default async function handler(req, res) {
  try {
    const input = req.query.url;
    if (!input) return res.status(400).json({ error: 'Link TikTok wajib diisi' });

    const finalUrl = await resolveUrl(input);
    const m = finalUrl.match(/\/(?:video|photo)\/(\d+)/);
    if (!m) return res.status(400).json({ error: 'ID video tidak ditemukan di URL' });
    const id = m[1];

    const page = await fetch(`https://www.tiktok.com/@user/video/${id}`, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
    });
    const html = await page.text();

    const s = html.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>(.*?)<\/script>/s);
    if (!s) return res.status(502).json({ error: 'Data halaman tidak ditemukan (diblokir atau struktur berubah)' });

    const json = JSON.parse(s[1]);
    const item = json?.__DEFAULT_SCOPE__?.['webapp.video-detail']?.itemInfo?.itemStruct;
    if (!item) return res.status(404).json({ error: 'Video tidak ditemukan atau privat' });

    // Video dengan bitrate tertinggi
    const v = item.video || {};
    const best = (v.bitrateInfo || [])
      .map((b) => ({ url: b.PlayAddr?.UrlList?.[0], score: b.Bitrate || 0 }))
      .filter((c) => c.url)
      .sort((a, b) => b.score - a.score)[0];
    const videoUrl = best?.url || v.playAddr || v.downloadAddr || null;

    const images = item.imagePost?.images?.map((i) => i.imageURL?.urlList?.[0]).filter(Boolean) ?? [];

    const artist = (item.music?.authorName || '').trim();
    const title = (item.music?.title || '').trim();
    let lyrics = null;
    if (title) {
      const l = await getLyrics(artist, title);
      if (l) lyrics = { plain: l.plainLyrics || null, synced: l.syncedLyrics || null };
    }

    res.status(200).json({
      id,
      author: item.author?.uniqueId || '',
      description: item.desc || '',
      type: images.length ? 'photo' : 'video',
      videoUrl,
      images,
      audio: {
        url: item.music?.playUrl || null,
        title,
        artist,
      },
      lyrics,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
    }
