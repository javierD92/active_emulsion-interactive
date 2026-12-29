"""Write index.html: one self-contained page, usable without a network connection."""
import base64
import re
from pathlib import Path

here = Path(__file__).parent
katex = here / "vendor" / "katex"


def data_uri(match):
    font = (katex / match.group(1)).read_bytes()
    return "url(data:font/woff2;base64," + base64.b64encode(font).decode() + ")"


css = (katex / "katex.min.css").read_text()
# keep only the woff2 source of each font and embed it
css = re.sub(r'src:url\((fonts/[^)]+\.woff2)\) format\("woff2"\)[^;}]*', r'src:url(\1) format("woff2")', css)
css = re.sub(r"url\((fonts/[^)]+\.woff2)\)", data_uri, css)
library = ("<!-- KaTeX 0.16.9, MIT licence, https://katex.org -->\n<style>" + css + "</style>\n<script>"
           + (katex / "katex.min.js").read_text() + "</script>\n")

page = (here / "template.html").read_text()
for tag, text in (("<!--KATEX-->\n", library),
                  ("//KERNEL\n", (here / "kernel.js").read_text()),
                  ("//RENDER\n", (here / "render.js").read_text()),
                  ("//FLUX\n", (here / "flux.js").read_text()),
                  ("//STATE\n", (here / "states" / "hex128.js").read_text())):
    assert tag in page, tag
    page = page.replace(tag, text)
(here / "index.html").write_text(page)
