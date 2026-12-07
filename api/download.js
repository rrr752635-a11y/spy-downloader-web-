const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const ALLOWED_HOST = /(tiktokcdn|tiktok|byteoversea|ibytedtos|musical\.ly)/i;
const MAX_BYTES = 4.5 * 1024 * 1024; // batas response Vercel Function

export default async function handler(req, res) {
  const src = req.query.src;
  const name = String(req.query.name || 'file').replace(/[^\w.\-]/g, '_');

  let u;
  try {
    u = new URL(src);
  } catch {
    return res.status(400).send('URL tidak valid');
  }
  if (u.protocol !== 'https:' || !ALLOWED_HOST.test(u.hostname)) {
    return res.status(400).send('Host tidak diizinkan');
  }

  try {
    const r = await fetch(u, {
      headers: { 'User-Agent': UA, Referer: 'https://www.tiktok.com/' },
    });
    if (!r.ok) return res.status(502).send(`Gagal mengambil file (HTTP ${r.status})`);

    const len = Number(r.headers.get('content-length') || 0);
    if (len > MAX_BYTES) {
      return res.status(413).send('File terlalu besar untuk proxy Vercel. Gunakan link langsung.');
    }

    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > MAX_BYTES) {
      return res.status(413).send('File terlalu besar untuk proxy Vercel. Gunakan link langsung.');
    }

    res.setHeader('Content-Type', r.headers.get('content-type') || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.status(200).send(buf);
  } catch (err) {
    res.status(500).send('Error: ' + err.message);
  }
        }
