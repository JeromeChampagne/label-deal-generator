require('dotenv').config();
const express = require('express');
const Anthropic = require('@anthropic-ai/sdk');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '50mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// ─── Spotify Token Cache ──────────────────────────────────────────────────────
let spotifyToken = null;
let spotifyTokenExpiry = 0;

async function getSpotifyToken() {
  if (spotifyToken && Date.now() < spotifyTokenExpiry) return spotifyToken;

  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Authorization': 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64'),
    },
    body: 'grant_type=client_credentials',
  });

  if (!res.ok) return null;
  const data = await res.json();
  spotifyToken = data.access_token;
  spotifyTokenExpiry = Date.now() + (data.expires_in - 60) * 1000;
  return spotifyToken;
}

// ─── Artist Search Endpoint ───────────────────────────────────────────────────
app.get('/api/search-artist', async (req, res) => {
  const query = req.query.q?.trim();
  if (!query) return res.status(400).json({ error: 'Missing query' });

  try {
    const token = await getSpotifyToken();
    if (!token) {
      return res.json({ results: [], noSpotify: true });
    }

    const searchRes = await fetch(
      `https://api.spotify.com/v1/search?q=${encodeURIComponent(query)}&type=artist&limit=5`,
      { headers: { Authorization: `Bearer ${token}` } }
    );

    if (!searchRes.ok) throw new Error('Spotify search failed');
    const searchData = await searchRes.json();
    const artists = searchData.artists?.items || [];

    const results = artists.map(a => ({
      id: a.id,
      name: a.name,
      image: a.images?.[0]?.url || null,
      genres: a.genres?.slice(0, 3) || [],
      followers: a.followers?.total || 0,
      popularity: a.popularity || 0,
      spotifyUrl: a.external_urls?.spotify || null,
    }));

    res.json({ results });
  } catch (err) {
    console.error('Search error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Analysis Endpoint ───────────────────────────────────────────────────────

app.post('/api/analyze', async (req, res) => {
  try {
    const { artistData, dealData, images } = req.body;

    const content = [];

    // Attach screenshots if provided
    if (images && images.length > 0) {
      images.forEach(img => {
        content.push({
          type: 'image',
          source: { type: 'base64', media_type: img.mediaType, data: img.base64 }
        });
      });
    }

    content.push({ type: 'text', text: buildPrompt(artistData, dealData, images) });

    const response = await anthropic.messages.create({
      model: 'claude-opus-4-6',
      max_tokens: 4096,
      messages: [{ role: 'user', content }]
    });

    const text = response.content.find(b => b.type === 'text')?.text || '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('No JSON in model response');

    const analysis = JSON.parse(jsonMatch[0]);
    res.json({ success: true, analysis });

  } catch (err) {
    console.error('Analysis error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Prompt Builder ───────────────────────────────────────────────────────────

function buildPrompt(a, d, images) {
  const estMonthlyStreams = a.monthlyStreams || (a.monthlyListeners || 0) * 3.5;
  const estAnnualGross = (estMonthlyStreams * 12 * 0.004).toFixed(0);

  const fmt = n => n ? Number(n).toLocaleString() : 'Not provided';

  return `You are a senior A&R executive and deal analyst at a major independent label. Analyze this artist and recommend deal budgets based on real 2025 market data.

ARTIST PROFILE:
- Artist: ${a.artistName || 'Unknown'}
- Label: ${a.labelName || 'Unknown'}
- Monthly Spotify Listeners: ${fmt(a.monthlyListeners)}
- Monthly Streams (all DSPs): ${fmt(a.monthlyStreams) || `Est. ${fmt(estMonthlyStreams)}`}
- TikTok Followers: ${fmt(a.tiktokFollowers)}
- Instagram Followers: ${fmt(a.igFollowers)}
- YouTube Subscribers: ${fmt(a.youtubeSubscribers)}
- Playlist Adds: ${fmt(a.playlistAdds)}
- Saves Rate: ${a.savesRate ? a.savesRate + '%' : 'Not provided'}
- Est. Annual Gross Streaming Revenue: $${Number(estAnnualGross).toLocaleString()}
- Additional Context: ${a.additionalContext || 'None provided'}
${images?.length ? `\n${images.length} analytics screenshot(s) attached — please extract visible metrics.` : ''}

PROPOSED DEAL PARAMETERS:
- Period 1 Masters: ${d.numMasters || 1}
- Distribution Fee: ${((d.distroFee || 0.2) * 100).toFixed(0)}%
- Label/Artist Split: ${(((1 - (d.splitPercent || 0.5)) * 100)).toFixed(0)}/${((d.splitPercent || 0.5) * 100).toFixed(0)}
- Catalogue Included: ${d.catalogueIncluded ? `Yes (${d.numCatalogueTitles || 0} titles)` : 'No'}
- Option Period: ${d.optionIncluded ? `Yes (${d.numOptionMasters || 1} masters)` : 'No'}
- Cross-Collateralized: ${d.crossCollateralized ? 'Yes' : 'No'}
- All Budgets Recoupable: ${d.allRecoupable !== false ? 'Yes' : 'No'}

2025 MARKET BENCHMARKS:
- <100K monthly listeners: Advance $5K–$50K, Recording $5K–$20K/project, Marketing $10K–$30K
- 100K–500K monthly listeners: Advance $25K–$150K, Recording $15K–$40K, Marketing $25K–$75K
- 500K–2M monthly listeners: Advance $100K–$500K, Recording $30K–$80K, Marketing $50K–$200K
- 2M+ monthly listeners: Advance $500K+, Recording $75K–$150K+, Marketing $150K–$500K+
- TikTok virality (5M+ followers) adds 30–50% to advance premium
- Blended per-stream rate: ~$0.004/stream across DSPs
- Marketing always deducted from gross revenue before the split (off the top)
- Advance + recording budget = fully recoupable from artist share

Respond ONLY with valid JSON (no markdown, no prose):
{
  "extracted_metrics": {
    "confirmed_monthly_listeners": null,
    "confirmed_monthly_streams": null,
    "confirmed_tiktok_followers": null,
    "confirmed_ig_followers": null,
    "confirmed_youtube_subscribers": null,
    "notable_data_points": []
  },
  "recommendations": {
    "period1_advance": { "min": 0, "max": 0, "suggested": 0, "rationale": "" },
    "period1_recording": { "min": 0, "max": 0, "suggested": 0, "rationale": "" },
    "period1_marketing": { "min": 0, "max": 0, "suggested": 0, "rationale": "" },
    "catalogue_advance": { "min": 0, "max": 0, "suggested": 0, "rationale": "" },
    "catalogue_marketing": { "min": 0, "max": 0, "suggested": 0, "rationale": "" },
    "option_advance": { "min": 0, "max": 0, "suggested": 0, "rationale": "" },
    "option_recording": { "min": 0, "max": 0, "suggested": 0, "rationale": "" },
    "option_marketing": { "min": 0, "max": 0, "suggested": 0, "rationale": "" }
  },
  "red_flags": [
    { "flag": "", "severity": "low", "detail": "" }
  ],
  "overall_assessment": "",
  "market_context": "",
  "estimated_annual_revenue": 0,
  "estimated_recoupment_months_flat": 0,
  "estimated_recoupment_months_realistic": 0
}`;
}

// ─── Start ────────────────────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`\n🎵  Label Deal Generator running at http://localhost:${PORT}\n`);
});
