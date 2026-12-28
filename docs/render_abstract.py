"""Render the three-page abstract draft. Requires reportlab."""
from pathlib import Path
import re
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, PageBreak

ROOT = Path(__file__).resolve().parent
styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name="BodyDraft", fontName="Helvetica", fontSize=10.2,
                         leading=14, spaceAfter=9, alignment=TA_LEFT))
styles.add(ParagraphStyle(name="Placeholder", parent=styles["BodyDraft"],
                         textColor=colors.HexColor("#475569"), borderColor=colors.HexColor("#CBD5E1"),
                         borderWidth=0.6, borderPadding=7, spaceBefore=5, spaceAfter=13))

def inline(text):
    text = escape(text).replace("→", " &gt; ")
    return re.sub(r"\[([^\]]+)\]\((https://[^)]+)\)",
                  r'<link href="\2" color="#155E75">\1</link>', text)

def footer(canvas, doc):
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(colors.HexColor("#64748B"))
    canvas.drawString(43, 25, "CivicFlow | Draft — field evidence and figures pending")
    canvas.drawRightString(A4[0] - 43, 25, str(doc.page))

story = []
for block in (ROOT / "abstract.md").read_text(encoding="utf-8").split("\n\n"):
    block = block.strip()
    if not block:
        continue
    if block == "<!-- PAGE BREAK -->":
        story.append(PageBreak())
        continue
    style = styles["BodyDraft"]
    for prefix, name in [("### ", "Heading2"), ("## ", "Heading2"), ("# ", "Title"), ("> ", "Placeholder")]:
        if block.startswith(prefix):
            block, style = block[len(prefix):], styles[name]
            break
    story.append(Paragraph(inline(block).replace("\n", "<br/>"), style))

SimpleDocTemplate(str(ROOT / "abstract.pdf"), pagesize=A4,
                  rightMargin=43, leftMargin=43, topMargin=36, bottomMargin=42,
                  title="CivicFlow — Abstract draft", author="CivicFlow team").build(
                      story, onFirstPage=footer, onLaterPages=footer)
print(ROOT / "abstract.pdf")
