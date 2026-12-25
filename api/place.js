// Vercel Serverless Function: GET /api/place?id=<placeId>
// Server-side proxy for Google Places API (New) GetPlace.
// Uses GOOGLE_PLACES_API_KEY (falls back to GOOGLE_MAPS_API_KEY).

const PLACES_TIMEOUT_MS = 8000;

const FIELDS = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'priceLevel',
  'businessStatus',
  'currentOpeningHours.openNow',
  'currentOpeningHours.weekdayDescriptions',
  'nationalPhoneNumber',
  'websiteUri',
  'googleMapsUri'
].join(',');

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method && req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = (process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '').trim();
  if (!apiKey) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'GOOGLE_PLACES_API_KEY not configured' });
  }

  const url = new URL(req.url || '/', 'http://localhost');
  const id = String((req.query && req.query.id) || url.searchParams.get('id') || '').trim();
  if (!id || !/^[A-Za-z0-9_-]{8,}$/.test(id)) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(400).json({ error: 'Invalid or missing place id' });
  }

  try {
    const resp = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}`, {
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': FIELDS
      },
      signal: AbortSignal.timeout(PLACES_TIMEOUT_MS)
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(resp.status).json({ error: data.error?.message || 'Places API error' });
    }
    // Cache valid responses at Vercel's edge for 30 min (stale-while-revalidate 24h) to protect quota
    res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=86400');
    return res.status(200).json(data);
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    const code = err.name === 'TimeoutError' || err.name === 'AbortError' ? 504 : 500;
    return res.status(code).json({ error: err.message });
  }
};
