const runButton = document.getElementById('run-check');
const downloadCsvButton = document.getElementById('download-csv');
const downloadJsonButton = document.getElementById('download-json');
const includeContentCheckbox = document.getElementById('include-content');
const input = document.getElementById('subdomain-input');
const status = document.getElementById('status');
const resultsBody = document.getElementById('results-body');

const categoryPatterns = {
  adult: ['porn', 'xxx', 'sex', 'nsfw', 'hentai', 'escort', 'camgirl', 'onlyfans'],
  gambling: ['casino', 'bet', 'sportsbook', 'poker', 'lottery', 'roulette'],
  weapons: ['gun', 'ammo', 'firearm', 'weapon', 'tactical'],
  drugs: ['weed', 'cannabis', 'drug', 'vape', 'kratom', 'psychedelic'],
  proxy_vpn: ['proxy', 'vpn', 'unblock', 'bypass', 'tunnel', 'hidemy', 'croxy'],
  games: ['game', 'games', 'roblox', 'minecraft', 'fortnite', 'poki', 'coolmath'],
  social_media: ['discord', 'snapchat', 'tiktok', 'instagram', 'reddit', 'twitter', 'x.com'],
  streaming: ['netflix', 'hulu', 'disney', 'twitch', 'stream', 'anime'],
};

const categoryWeights = {
  adult: 70,
  gambling: 50,
  weapons: 35,
  drugs: 35,
  proxy_vpn: 65,
  games: 20,
  social_media: 15,
  streaming: 15,
};

let latestResults = [];

runButton.addEventListener('click', async () => {
  const hosts = parseHosts(input.value);
  if (hosts.length === 0) {
    setStatus('Enter at least one subdomain.', true);
    return;
  }

  runButton.disabled = true;
  downloadCsvButton.disabled = true;
  downloadJsonButton.disabled = true;
  setStatus(`Checking ${hosts.length} subdomain(s)...`, false);

  const includeContent = includeContentCheckbox.checked;
  const results = [];

  for (let index = 0; index < hosts.length; index += 1) {
    const host = hosts[index];
    setStatus(`Checking ${index + 1}/${hosts.length}: ${host}`, false);
    // eslint-disable-next-line no-await-in-loop
    const result = await analyzeHost(host, includeContent);
    results.push(result);
  }

  latestResults = results;
  renderResults(results);
  runButton.disabled = false;
  downloadCsvButton.disabled = false;
  downloadJsonButton.disabled = false;
  setStatus(`Done. ${results.length} subdomain(s) analyzed.`, false);
});

downloadCsvButton.addEventListener('click', () => {
  const rows = [
    ['subdomain', 'risk', 'score', 'resolved', 'reasons'],
    ...latestResults.map((item) => [
      item.subdomain,
      item.risk,
      item.score,
      String(item.resolved),
      item.reasons.join(' | '),
    ]),
  ];

  const csv = rows
    .map((row) =>
      row
        .map((cell) => `"${String(cell).replaceAll('"', '""')}"`)
        .join(',')
    )
    .join('\n');

  downloadFile(csv, 'goguardian-risk-report.csv', 'text/csv;charset=utf-8;');
});

downloadJsonButton.addEventListener('click', () => {
  downloadFile(JSON.stringify(latestResults, null, 2), 'goguardian-risk-report.json', 'application/json');
});

function parseHosts(text) {
  const seen = new Set();

  return text
    .split('\n')
    .map((line) => normalizeHost(line))
    .filter((host) => {
      if (!host || seen.has(host)) return false;
      seen.add(host);
      return true;
    });
}

function normalizeHost(value) {
  const raw = value.trim();
  if (!raw) return '';

  try {
    const withScheme = raw.includes('://') ? raw : `https://${raw}`;
    const parsed = new URL(withScheme);
    return (parsed.hostname || '').replace(/^\.+|\.+$/g, '').toLowerCase();
  } catch {
    return '';
  }
}

async function analyzeHost(host, includeContent) {
  const reasons = [];
  let score = 0;

  const domainSignals = scoreText(host);
  score += domainSignals.score;
  reasons.push(...domainSignals.reasons.map((reason) => `domain: ${reason}`));

  let resolved = false;
  if (includeContent) {
    const content = await fetchPageText(host);
    if (content) {
      resolved = true;
      const contentSignals = scoreText(content);
      score += Math.floor(contentSignals.score * 0.6);
      reasons.push(...contentSignals.reasons.map((reason) => `content: ${reason}`));
    } else {
      reasons.push('content: not fetched or blocked by browser/CORS');
    }
  }

  if (!reasons.length) {
    reasons.push('no matching risk indicators');
  }

  return {
    subdomain: host,
    risk: labelRisk(score),
    score: Math.min(score, 100),
    resolved,
    reasons,
  };
}

function scoreText(text) {
  let score = 0;
  const reasons = [];
  const lower = text.toLowerCase();

  Object.entries(categoryPatterns).forEach(([category, patterns]) => {
    const hits = patterns.filter((pattern) => lower.includes(pattern.toLowerCase()));
    if (!hits.length) return;

    score += categoryWeights[category];
    reasons.push(`${category}: matched ${hits.slice(0, 3).join(', ')}`);
  });

  return { score, reasons };
}

function labelRisk(score) {
  if (score >= 70) return 'high_likely_blocked';
  if (score >= 35) return 'medium_possible_block';
  return 'low_unlikely_blocked';
}

async function fetchPageText(host) {
  const urls = [`https://${host}`, `http://${host}`];

  for (const url of urls) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const response = await fetch(url, { mode: 'cors' });
      if (!response.ok) continue;

      // eslint-disable-next-line no-await-in-loop
      const html = (await response.text()).slice(0, 80000);
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const metaMatch = html.match(/<meta\s+name=["']description["']\s+content=["'](.*?)["']/i);
      const extracted = `${titleMatch?.[1] || ''} ${metaMatch?.[1] || ''}`.trim();
      if (extracted) return extracted.toLowerCase();
      return '';
    } catch {
      // try next URL
    }
  }

  return '';
}

function renderResults(results) {
  if (!results.length) {
    resultsBody.innerHTML = '<tr><td colspan="5" class="empty">No results yet.</td></tr>';
    return;
  }

  resultsBody.innerHTML = '';

  results.forEach((result) => {
    const row = document.createElement('tr');

    row.innerHTML = `
      <td>${escapeHtml(result.subdomain)}</td>
      <td><span class="pill ${riskClass(result.risk)}">${escapeHtml(result.risk)}</span></td>
      <td>${result.score}</td>
      <td>${result.resolved ? 'yes' : 'no'}</td>
      <td>${escapeHtml(result.reasons.join(' | '))}</td>
    `;

    resultsBody.append(row);
  });
}

function riskClass(risk) {
  if (risk === 'high_likely_blocked') return 'high';
  if (risk === 'medium_possible_block') return 'medium';
  return 'low';
}

function setStatus(message, isError) {
  status.textContent = message;
  status.classList.toggle('error', isError);
}

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();

  URL.revokeObjectURL(url);
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
