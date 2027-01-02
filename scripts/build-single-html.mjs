import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version || '3.0.0';
const distDir = path.join(root, 'dist');
const outDir = path.join(root, 'releases');
fs.mkdirSync(outDir, { recursive: true });

let html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
const iconSvg = fs.readFileSync(path.join(distDir, 'icon.svg'), 'utf8').trim();
const iconDataUri = `data:image/svg+xml;base64,${Buffer.from(iconSvg, 'utf8').toString('base64')}`;

// Inline icon & strip manifest for file:// single-file compatibility
html = html.replace(/href="\/icon\.svg"/g, `href="${iconDataUri}"`);
html = html.replace(/<link[^>]*rel="manifest"[^>]*>\s*/g, '');

// Inline stylesheets
html = html.replace(/<link\s+rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_m, href) => {
  const cssPath = path.join(distDir, href.replace(/^\//, ''));
  const css = fs.readFileSync(cssPath, 'utf8');
  return `<style>\n${css}\n</style>`;
});

// Inline module scripts (escape </script> safely)
html = html.replace(/<script\s+type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_m, src) => {
  const jsPath = path.join(distDir, src.replace(/^\//, ''));
  const js = fs.readFileSync(jsPath, 'utf8').replace(/<\/script/gi, '<\\/script');
  return `<script type="module">\n${js}\n</script>`;
});

const outFile = path.join(outDir, `EMC便捷电磁计算工具箱-v${version}.html`);
if (/(?:href|src)="\/[^"]+"/i.test(html)) {
  throw new Error('Single-file HTML still contains root-relative href/src references!');
}
fs.writeFileSync(outFile, html, 'utf8');
const stat = fs.statSync(outFile);
console.log(`SINGLE_HTML_OK: ${outFile} (${(stat.size / 1024).toFixed(1)} KB)`);
