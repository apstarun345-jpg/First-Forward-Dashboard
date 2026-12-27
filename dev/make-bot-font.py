#!/usr/bin/env python3
"""Makes bot-font.bin: ready drawn letters (alpha masks) for the table pictures of the Telegram bot, so that the server needs no font program.
Usage: python3 dev/make-bot-font.py <Regular.ttf> <Bold.ttf>   (used: DejaVu Sans / Noto Sans, both free to embed)"""
import gzip, json, struct, sys
from PIL import Image, ImageDraw, ImageFont
CH = ''.join(chr(c) for c in range(32, 127)) + '₹·–—…▲▼×•'
SET = {'r18': (sys.argv[1], 18), 'r22': (sys.argv[1], 22), 'b18': (sys.argv[2], 18), 'b22': (sys.argv[2], 22), 'b32': (sys.argv[2], 32)}
head, body = {}, bytearray()
for k, (f, size) in SET.items():
    font = ImageFont.truetype(f, size); asc, desc = font.getmetrics(); g = {}
    for ch in CH:
        x0, y0, x1, y1 = font.getbbox(ch); w, h = max(0, x1 - x0), max(0, y1 - y0); at = len(body)
        if w and h:
            im = Image.new('L', (w, h), 0); ImageDraw.Draw(im).text((-x0, -y0), ch, font=font, fill=255); body += im.tobytes()
        g[ch] = [round(font.getlength(ch), 2), x0, y0, w, h, at]
    head[k] = {'a': asc, 'd': desc, 'g': g}
j = json.dumps(head, ensure_ascii=False, separators=(',', ':')).encode()
open('bot-font.bin', 'wb').write(gzip.compress(struct.pack('<I', len(j)) + j + bytes(body), 9, mtime=0))
