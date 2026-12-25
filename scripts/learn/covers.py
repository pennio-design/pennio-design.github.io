"""Lesson covers for the Learn home, cut from the real guide pictures. Run after scripts/guide/build.js:  python3 scripts/learn/covers.py"""
from PIL import Image
import os
R = os.path.join(os.path.dirname(__file__), '../../pj-studio/')
# lesson: (guide picture, left, top, width) in the 1280x800 picture; every cut is 16:9 and stays inside the 3D view
CUT = {'studio': ('m1', 400, 175, 530), 'modeling': ('m4', 440, 175, 540), 'sculpt': ('r3', 230, 170, 640), 'animation': ('a1', 290, 160, 420), 'film': ('g4', 330, 232, 500)}
for k, (f, x, y, w) in CUT.items():
    im = Image.open(R + 'docs/guide/shots/%s.jpg' % f).convert('RGB').crop((x, y, x + w, y + w * 9 // 16)).resize((800, 450), Image.LANCZOS)
    im.save(R + 'learn/covers/%s.webp' % k, quality=80); print(k, os.path.getsize(R + 'learn/covers/%s.webp' % k))
