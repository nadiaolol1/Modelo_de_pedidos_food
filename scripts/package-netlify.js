const fs = require('fs');
const path = require('path');
const { buildNetlifyDist, PUBLIC_FILES } = require('./build-netlify.js');

const ROOT = path.resolve(__dirname, '..');

const BUNDLE_FILES = [
  'netlify.toml',
  'package.json',
  'package-lock.json',
  '.env.example',
  ...PUBLIC_FILES,
  'app-handler.js',
  'server.js',
  'db.js',
  'env.js',
  'security.js',
  'supabase-client.js',
  'supabase-db.js',
  path.join('scripts', 'build-netlify.js'),
  path.join('netlify', 'functions', 'api.js'),
];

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

function packageNetlifyBundle(outDir = path.join(ROOT, 'netlify-deploy')) {
  const targetDir = path.resolve(outDir);
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });

  for (const relPath of BUNDLE_FILES) {
    const srcPath = path.join(ROOT, relPath);
    if (!fs.existsSync(srcPath)) {
      throw new Error(`Arquivo obrigatório ausente para pacote Netlify: ${relPath}`);
    }
    const destPath = path.join(targetDir, relPath);
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.copyFileSync(srcPath, destPath);
  }

  const imgSrc = path.join(ROOT, 'img');
  if (fs.existsSync(imgSrc)) {
    copyDirRecursive(imgSrc, path.join(targetDir, 'img'));
  }

  buildNetlifyDist(path.join(targetDir, 'dist'));
  return {
    outDir: targetDir,
    files: [...BUNDLE_FILES, 'img/', 'dist/'],
  };
}

if (require.main === module) {
  const result = packageNetlifyBundle();
  console.log(`Pacote completo Netlify pronto em ${result.outDir} (${result.files.length} entradas)`);
}

module.exports = { packageNetlifyBundle, BUNDLE_FILES };
