import { copyFile, readFile, writeFile } from 'node:fs/promises';

const files = [
  ['pwa/manifest.json', 'dist/manifest.json'],
  ['pwa/icon-192.png', 'dist/icon-192.png'],
  ['pwa/icon-512.png', 'dist/icon-512.png'],
  ['assets/apple-touch-icon.png', 'dist/apple-touch-icon.png'],
];

for (const [source, destination] of files) await copyFile(source, destination);

const htmlPath = 'dist/index.html';
let html = await readFile(htmlPath, 'utf8');
const mobileTags = [
  '<link rel="manifest" href="/manifest.json" />',
  '<link rel="apple-touch-icon" href="/apple-touch-icon.png" />',
  '<meta name="apple-mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default" />',
];
if (!html.includes('rel="manifest"')) {
  html = html.replace('</head>', `  ${mobileTags.join('\n  ')}\n</head>`);
  await writeFile(htmlPath, html);
}
