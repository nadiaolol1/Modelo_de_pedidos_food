const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC_FILES = [
  'index.html',
  'styles.css',
  'app.js',
  'menu-data.js',
  'store-client.js',
];

const NOT_FOUND_HTML = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Página não encontrada — Lu Burguers</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #121316;
      color: #f9f5ef;
      font-family: -apple-system, BlinkMacSystemFont, 'Inter', system-ui, sans-serif;
      padding: 24px;
      text-align: center;
    }
    .card {
      max-width: 420px;
      padding: 36px 28px;
      border-radius: 20px;
      background: #1b1d22;
      border: 1px solid rgba(255, 122, 0, 0.35);
      box-shadow: 0 20px 44px rgba(0, 0, 0, 0.45);
    }
    h1 {
      margin: 0 0 10px;
      font-size: 26px;
      color: #ff7a00;
    }
    p {
      margin: 0 0 22px;
      color: #d6cfc7;
      line-height: 1.5;
      font-size: 14.5px;
    }
    a {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 11px 22px;
      border-radius: 12px;
      background: #ff7a00;
      color: #121316;
      font-weight: 700;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <main class="card">
    <h1>404</h1>
    <p>Essa página não foi encontrada. Volte para o cardápio da Lu Burguers para fazer seu pedido.</p>
    <a href="/">Voltar ao cardápio</a>
  </main>
</body>
</html>
`;

const HEADERS_CONTENT = `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  X-XSS-Protection: 1; mode=block
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Resource-Policy: same-origin
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'

/img/*
  Cache-Control: public, max-age=604800, stale-while-revalidate=86400

/*.css
  Cache-Control: public, max-age=300, stale-while-revalidate=3600

/*.js
  Cache-Control: public, max-age=300, stale-while-revalidate=3600
`;

function copyDirRecursive(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function buildNetlifyDist(outDir = path.join(ROOT, 'dist')) {
  const targetDir = path.resolve(outDir);
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });

  for (const fileName of PUBLIC_FILES) {
    const srcPath = path.join(ROOT, fileName);
    if (!fs.existsSync(srcPath)) {
      throw new Error(`Arquivo público obrigatório ausente: ${fileName}`);
    }
    fs.copyFileSync(srcPath, path.join(targetDir, fileName));
  }

  const imgSrc = path.join(ROOT, 'img');
  if (fs.existsSync(imgSrc)) {
    copyDirRecursive(imgSrc, path.join(targetDir, 'img'));
  }

  fs.writeFileSync(path.join(targetDir, '404.html'), NOT_FOUND_HTML, 'utf8');
  fs.writeFileSync(path.join(targetDir, '_headers'), HEADERS_CONTENT, 'utf8');
  return { outDir: targetDir, files: [...PUBLIC_FILES, '404.html', '_headers', 'img/'] };
}

if (require.main === module) {
  const result = buildNetlifyDist();
  console.log(`Netlify dist pronto em ${result.outDir} (${result.files.join(', ')})`);
}

module.exports = { buildNetlifyDist, PUBLIC_FILES };
