"""SHOOT-SCRIPT.md -> sheet.html (A4 print sheet). Then: node render-sheet.js -> pass-or-fail-shoot-sheet.pdf"""
import re, html
src = open('SHOOT-SCRIPT.md').read().split('\n')
E = html.escape
def kind_line(t):
    m = re.match(r'^(CAM|VO|B)(\s*\(([^)]*)\))?:\s*(.*)$', t)
    if not m: return None
    k, note, body = m.group(1), m.group(3), m.group(4)
    body = E(body).replace('(beat)', '<i>(pause)</i>')
    body = re.sub(r'\((your real reasons)\)', r'<b class="todo">\1</b>', body)
    return k, note, body
def row(k, note, body, tag=None):
    boxes = '' if k == 'B' else '<span class="takes">' + '<i></i>' * 5 + '</span>'
    n = f'<span class="note">{E(note)}</span>' if note else ''
    t = f'<span class="tag">{tag}</span>' if tag else ''
    return f'<div class="row"><span class="k k-{k}">{k}</span><div class="body">{t}{n}{body}</div>{boxes}</div>'
out, card, section, intro = [], None, None, []
def close():
    global card
    if card: out.append(card + '</div>'); card = None
i = 0; header_done = False
for raw in src:
    line = raw.strip()
    if line.startswith('# '): continue
    if line.startswith('## '):
        close(); section = line[3:]
        if section.startswith('Record once'):
            card = '<div class="card univ"><div class="ch"><span class="ep">Once</span><h3>Record once, used in every episode</h3></div>'
        elif section == 'Sessions':
            card = '<div class="card sess"><div class="ch"><span class="ep">Plan</span><h3>Three sessions</h3></div>'
        else:
            out.append(f'<h2>{E(section)}</h2>')
        continue
    if section is None:
        if line: intro.append(line)
        continue
    m = re.match(r'^(\d+)\.\s+(.*)$', line)
    if m:
        close(); card = f'<div class="card"><div class="ch"><span class="ep">{m.group(1)}</span></div>'; line = m.group(2)
    mu = re.match(r'^- (U\d) (.*)$', line)
    if mu:
        kl = kind_line(mu.group(2)); card += row(*kl, tag=mu.group(1)); continue
    if line.startswith('- ') and section == 'Sessions':
        card += f'<div class="row"><span class="k k-S">✓</span><div class="body">{E(line[2:])}</div><span class="takes"><i></i></span></div>'; continue
    if line.startswith('- '):
        kl = kind_line(line[2:])
        if kl: card += row(*kl); continue
    kl = kind_line(line) if line else None
    if kl: card += row(*kl)
close()
legend = '<div class="legend"><span><b class="k k-CAM">CAM</b> you, to the lens</span><span><b class="k k-VO">VO</b> your voice only, over pictures</span><span><b class="k k-B">B</b> hands or screen, no voice</span><span><b class="takes"><i></i><i></i><i></i><i></i><i></i></b> tick a box per take</span></div>'
rules = ''.join(f'<li>{E(t)}</li>' for t in ' '.join(intro[1:]).split('. ') if t)
page = f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Pass or fail. Shoot sheet</title><style>
@font-face{{font-family:Inter;font-weight:500;src:url(../../fonts/inter-500.woff2)}}
@font-face{{font-family:Inter;font-weight:600;src:url(../../fonts/inter-600.woff2)}}
@font-face{{font-family:Inter;font-weight:700;src:url(../../fonts/inter-700.woff2)}}
@font-face{{font-family:Inter;font-weight:800;src:url(../../fonts/inter-800.woff2)}}
@page{{size:A4;margin:12mm 13mm 13mm}}
*{{box-sizing:border-box}}
body{{margin:0;font-family:Inter,sans-serif;color:#0A0A0A;font-size:10.5pt;line-height:1.4;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
.top{{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:5mm}}
h1{{margin:0;font-size:30pt;font-weight:800;letter-spacing:-.035em;line-height:1}}
h1 span{{color:#F26522}}
.by{{font-size:9pt;font-weight:600;color:#555;text-align:right}}
.legend{{display:flex;flex-wrap:wrap;gap:3mm 6mm;background:rgba(10,10,10,.045);border-radius:12px;padding:3.5mm 4.5mm;margin-bottom:3mm;font-size:9pt;font-weight:500}}
.legend span{{display:flex;align-items:center;gap:2mm}}
ul.rules{{margin:0 0 5mm;padding:3.5mm 4.5mm 3.5mm 9mm;background:rgba(242,101,34,.08);border-radius:12px;font-size:9.5pt}}
ul.rules li{{margin:.6mm 0}}
h2{{font-size:15pt;font-weight:800;letter-spacing:-.02em;margin:4mm 0 2mm;break-after:avoid}}
.card{{background:rgba(10,10,10,.045);border-radius:14px;padding:3.5mm 4.5mm 3mm;margin-bottom:2.5mm;break-inside:avoid;display:grid;grid-template-columns:12mm 1fr;column-gap:2mm}}
.card .ch{{grid-row:span 20}}
.card.univ,.card.sess{{display:block;background:rgba(242,101,34,.08)}}
.card.univ .ch,.card.sess .ch{{display:flex;align-items:center;gap:3mm;margin-bottom:2mm}}
h3{{margin:0;font-size:11.5pt;font-weight:800}}
.ep{{display:inline-flex;align-items:center;justify-content:center;min-width:9mm;height:9mm;padding:0 2mm;border-radius:999px;background:#0A0A0A;color:#fff;font-weight:800;font-size:11pt}}
.univ .ep,.sess .ep{{background:#F26522;color:#0A0A0A;font-size:9pt}}
.row{{display:flex;align-items:flex-start;gap:3mm;padding:.9mm 0}}
.k{{flex:none;display:inline-flex;align-items:center;justify-content:center;width:12mm;height:5.6mm;border-radius:999px;font-size:7.5pt;font-weight:800;letter-spacing:.04em}}
.k-CAM{{background:#F26522;color:#0A0A0A}} .k-VO{{background:#0A0A0A;color:#fff}} .k-B{{background:rgba(10,10,10,.12);color:#0A0A0A}} .k-S{{background:#fff;color:#0A0A0A}}
.body{{flex:1;font-size:10.5pt;font-weight:600}}
.row:has(.k-B) .body{{font-weight:500;color:#444;font-size:10pt}}
.body .note{{display:block;font-size:8.5pt;font-weight:500;color:#666}}
.body .tag{{display:inline-block;font-size:8pt;font-weight:800;background:#fff;border-radius:999px;padding:.2mm 2mm;margin-right:2mm}}
.todo{{background:#FFE3D3;border-radius:4px;padding:0 1.5mm;font-weight:700}}
.takes{{flex:none;display:inline-flex;gap:1.2mm;margin-top:.4mm}}
.takes i{{display:block;width:4.2mm;height:4.2mm;border-radius:3px;background:#fff;box-shadow:inset 0 0 0 1.2px rgba(10,10,10,.45)}}
.foot{{margin-top:5mm;font-size:8.5pt;color:#666}}
</style></head><body>
<div class="top"><h1>Pass or fail<span>.</span><br>Shoot sheet</h1><div class="by">Season one · 16 episodes<br>PENNIO · I build expressive brands.</div></div>
{legend}
<ul class="rules">{rules}</ul>
{''.join(out)}
<div class="foot">Never say a number for your price. Stay still two seconds before and after every line.</div>
</body></html>'''
open('sheet.html', 'w').write(page); print('ok')
