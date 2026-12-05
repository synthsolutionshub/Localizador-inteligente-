
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const Database = require("better-sqlite3");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const BASE_URL = (process.env.BASE_URL || "").replace(/\/$/, "");
const DB_FILE = process.env.DB_FILE || "./data.sqlite";

if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 14) {
  console.error("Configure ADMIN_PASSWORD com pelo menos 14 caracteres.");
  process.exit(1);
}

if (
  process.env.NODE_ENV === "production" &&
  !BASE_URL.startsWith("https://")
) {
  console.error("Configure BASE_URL com endereço HTTPS.");
  process.exit(1);
}

app.set("trust proxy", process.env.TRUST_PROXY === "1" ? 1 : false);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.urlencoded({ extended: false, limit: "10kb" }));
app.use(express.json({ limit: "10kb" }));

app.use(rateLimit({
  windowMs: 60000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false
}));

const db = new Database(DB_FILE);
db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS links (
    slug TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL,
    visited_at TEXT NOT NULL,
    ip_hash TEXT NOT NULL,
    country TEXT,
    region TEXT,
    city TEXT
  );
`);

const insertLink = db.prepare(
  "INSERT INTO links (slug,label,created_at) VALUES (?,?,?)"
);

const insertVisit = db.prepare(`
  INSERT INTO visits
  (slug,visited_at,ip_hash,country,region,city)
  VALUES (?,?,?,?,?,?)
`);

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function page(title, body) {
  return `<!doctype html>
  <html lang="pt-BR">
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    body {
      font: 16px system-ui;
      background: #10141c;
      color: #eef2f7;
      margin: 0;
      padding: 24px;
    }
    main {
      max-width: 760px;
      margin: 5vh auto;
      background: #1b2330;
      padding: 26px;
      border-radius: 16px;
    }
    h1 { font-size: 1.6rem; }
    p { line-height: 1.55; color: #c5ceda; }
    input, button {
      font: inherit;
      padding: 12px;
      border-radius: 8px;
      border: 1px solid #596579;
    }
    input {
      background: #10141c;
      color: white;
      width: min(100%,420px);
      box-sizing: border-box;
    }
    button {
      background: #2563eb;
      color: white;
      border: 0;
      cursor: pointer;
    }
    a { color: #93c5fd; }
    table { width: 100%; border-collapse: collapse; }
    td, th {
      text-align: left;
      padding: 9px;
      border-bottom: 1px solid #3a4658;
    }
    small { color: #aab5c4; }
  </style>
  <main>${body}</main>
  </html>`;
}

function requireAdmin(req, res, next) {
  const header = req.headers.authorization || "";
  const [scheme, encoded] = header.split(" ");

  if (scheme === "Basic" && encoded) {
    const decoded = Buffer.from(encoded, "base64").toString("utf8");
    const password = decoded.slice(decoded.indexOf(":") + 1);
    const a = Buffer.from(password);
    const b = Buffer.from(ADMIN_PASSWORD);

    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return next();
    }
  }

  res.set("WWW-Authenticate", 'Basic realm="Localizador Inteligente"');

  return res.status(401).send(
    page(
      "Acesso restrito",
      "<h1>Painel administrativo</h1><p>Entre com o usuário admin e sua senha.</p>"
    )
  );
}

async function estimateLocation(ip) {
  try {
    const response = await fetch(
      `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,regionName,city`
    );

    if (!response.ok) return {};

    const data = await response.json();

    if (data.status !== "success") return {};

    return {
      country: data.country || "",
      region: data.regionName || "",
      city: data.city || ""
    };
  } catch {
    return {};
  }
}

function getClientIp(req) {
  return String(
    req.ip || req.socket.remoteAddress || "unknown"
  ).replace(/^::ffff:/, "");
}

app.get("/", (req, res) => {
  res.send(page(
    "Localizador Inteligente",
    `<h1>Localizador Inteligente</h1>
    <p>Ferramenta de criação de links e consulta de registros de acesso.</p>
    <p><a href="/admin">Abrir painel administrativo</a></p>`
  ));
});

app.get("/admin", requireAdmin, (req, res) => {
  const links = db.prepare(
    "SELECT * FROM links ORDER BY created_at DESC"
  ).all();

  const visits = db.prepare(`
    SELECT v.*,l.label
    FROM visits v
    LEFT JOIN links l ON l.slug=v.slug
    ORDER BY v.id DESC
    LIMIT 100
  `).all();

  const linkRows = links.map(l => `
    <tr>
      <td>${escapeHtml(l.label)}</td>
      <td>
        <a href="${escapeHtml(BASE_URL)}/r/${escapeHtml(l.slug)}">
          ${escapeHtml(BASE_URL)}/r/${escapeHtml(l.slug)}
        </a>
      </td>
      <td>${escapeHtml(l.created_at)}</td>
    </tr>
  `).join("");

  const visitRows = visits.map(v => `
    <tr>
      <td>${escapeHtml(v.label || v.slug)}</td>
      <td>${escapeHtml(v.visited_at)}</td>
      <td>${escapeHtml(
        [v.city, v.region, v.country].filter(Boolean).join(", ") ||
        "Indisponível"
      )}</td>
    </tr>
  `).join("");

  res.send(page(
    "Painel",
    `<h1>Painel administrativo</h1>
    <h2>Criar link</h2>
    <form method="post" action="/admin/links">
      <p>
        <input name="label" maxlength="80"
        placeholder="Nome do link" required>
      </p>
      <button type="submit">Criar link</button>
    </form>

    <h2>Links criados</h2>
    <table>
      <tr><th>Identificação</th><th>Link</th><th>Data</th></tr>
      ${linkRows || "<tr><td colspan=3>Nenhum link criado.</td></tr>"}
    </table>

    <h2>Últimos acessos</h2>
    <p><small>
      Localização aproximada por IP; pode estar incorreta.
    </small></p>

    <table>
      <tr><th>Link</th><th>Data/hora UTC</th><th>Região estimada</th></tr>
      ${visitRows || "<tr><td colspan=3>Nenhum acesso.</td></tr>"}
    </table>`
  ));
});

app.post("/admin/links", requireAdmin, (req, res) => {
  const label = String(req.body.label || "").trim().slice(0, 80);

  if (!label) {
    return res.status(400).send("Informe uma identificação.");
  }

  const slug = crypto.randomBytes(9).toString("hex");

  insertLink.run(slug, label, new Date().toISOString());

  res.redirect("/admin");
});

app.get("/r/:slug", async (req, res) => {
  const link = db.prepare(
    "SELECT slug FROM links WHERE slug=?"
  ).get(req.params.slug);

  if (!link) {
    return res.status(404).send(page(
      "Página não encontrada",
      "<h1>404 — Página não encontrada</h1><p>Endereço inexistente.</p>"
    ));
  }

  const ip = getClientIp(req);

  const ipHash = crypto.createHash("sha256")
    .update(ip + (process.env.IP_HASH_SALT || "change-this-salt"))
    .digest("hex");

  const location = await estimateLocation(ip);

  insertVisit.run(
    link.slug,
    new Date().toISOString(),
    ipHash,
    location.country || null,
    location.region || null,
    location.city || null
  );

  res.status(404).send(page(
    "Página não encontrada",
    `<h1>404 — Página não encontrada</h1>
    <p>Este endereço não possui conteúdo disponível.</p>
    <p><small>
      Este acesso foi registrado para fins de análise.
      A localização, quando disponível, é uma estimativa regional
      baseada no endereço IP, não uma localização GPS.
    </small></p>`
  ));
});

app.use((req, res) => {
  res.status(404).send(page(
    "404",
    "<h1>404 — Página não encontrada</h1>"
  ));
});

app.listen(PORT, () => {
  console.log(`Servidor ativo na porta ${PORT}`);
});
  
