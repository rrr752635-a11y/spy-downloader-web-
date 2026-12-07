const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const HEADERS = { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' };

function extractData(html) {
  const s = html.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>(.*?)<\/script>/s);
  return s ? JSON.parse(s[1]) : null;
}

async function resolveUrl(input) {
  if (/vm\.tiktok\.com|vt\.tiktok\.com|\/t\//.test(input)) {
    const r = await fetch(input, { redirect: 'follow', headers: { 'User-Agent': UA } });
    return r.url;
  }
  return input;
}

async function getProfile(uniqueId) {
  try {
    const r = await fetch(`https://www.tiktok.com/@${encodeURIComponent(uniqueId)}`, { headers: HEADERS });
    const j = extractData(await r.text());
    const info = j?.__DEFAULT_SCOPE__?.['webapp.user-detail']?.userInfo;
    if (!info) return null;
    const u = info.user || {};
    const st = info.stats || {};
    return {
      nickname: u.nickname || '',
      avatar: u.avatarLarger || u.avatarMedium || '',
      signature: u.signature || '',
      verified: !!u.verified,
      live: !!u.roomId && u.roomId !== '0',
      followers: st.followerCount ?? 0,
      following: st.followingCount ?? 0,
      likes: st.heartCount ?? 0,
      videos: st.videoCount ?? 0,
    };
  } catch {
    return null;
  }
}

async function getLyrics(artist, title) {
  try {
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
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  try {
    const input = req.query.url;
    if (!input) return res.status(400).json({ error: 'Link TikTok wajib diisi' });

    const finalUrl = await resolveUrl(input);
    const m = finalUrl.match(/\/(?:video|photo)\/(\d+)/);
    if (!m) return res.status(400).json({ error: 'ID video tidak ditemukan di URL' });
    const id = m[1];

    const page = await fetch(`https://www.tiktok.com/@user/video/${id}`, { headers: HEADERS });
    const json = extractData(await page.text());
    if (!json) return res.status(502).json({ error: 'Data halaman tidak ditemukan (diblokir atau struktur berubah)' });

    const item = json?.__DEFAULT_SCOPE__?.['webapp.video-detail']?.itemInfo?.itemStruct;
    if (!item) return res.status(404).json({ error: 'Video tidak ditemukan atau privat' });

    const v = item.video || {};
    const best = (v.bitrateInfo || [])
      .map((b) => ({ url: b.PlayAddr?.UrlList?.[0], score: b.Bitrate || 0 }))
      .filter((c) => c.url)
      .sort((a, b) => b.score - a.score)[0];
    const videoUrl = best?.url || v.playAddr || v.downloadAddr || null;

    const images = item.imagePost?.images?.map((i) => i.imageURL?.urlList?.[0]).filter(Boolean) ?? [];
    const artist = (item.music?.authorName || '').trim();
    const title = (item.music?.title || '').trim();
    const uniqueId = item.author?.uniqueId || '';

    // Profil dan lirik diambil bersamaan agar lebih cepat
    const [profile, lyrics] = await Promise.all([
      uniqueId ? getProfile(uniqueId) : null,
      title ? getLyrics(artist, title) : null,
    ]);

    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    res.status(200).json({
      id,
      author: uniqueId,
      description: item.desc || '',
      type: images.length ? 'photo' : 'video',
      videoUrl,
      images,
      profile,
      audio: { url: item.music?.playUrl || null, title, artist },
      lyrics: lyrics ? { plain: lyrics.plainLyrics || null, synced: lyrics.syncedLyrics || null } : null,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
      }
