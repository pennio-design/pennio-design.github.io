const { chromium } = require('playwright'), path = require('path');
(async () => { const b = await chromium.launch({ args: ['--allow-file-access-from-files'] }); const p = await b.newPage();
await p.goto('file://' + path.join(__dirname, 'sheet.html'), { waitUntil: 'load' }); await p.evaluate(() => document.fonts.ready);
await p.pdf({ path: path.join(__dirname, 'pass-or-fail-shoot-sheet.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
await b.close(); console.log('pdf ok'); })();
