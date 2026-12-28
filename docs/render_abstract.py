"""Render the three-page abstract draft. Requires reportlab."""
from pathlib import Path
import re
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import SimpleDocTemplate, Paragraph, PageBreak, Flowable

ROOT = Path(__file__).resolve().parent
NAVY = colors.HexColor("#0D1C2A")
CREAM = colors.HexColor("#F5F0E9")
ORANGE = colors.HexColor("#FA6420")
GREEN = colors.HexColor("#109D58")
styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name="BodyDraft", fontName="Helvetica", fontSize=10.2,
                         leading=14, spaceAfter=9, alignment=TA_LEFT, textColor=NAVY))
styles["Title"].fontName = "Helvetica-Bold"
styles["Title"].fontSize = 36
styles["Title"].leading = 40
styles["Title"].alignment = TA_LEFT
styles["Title"].textColor = NAVY
styles["Title"].spaceAfter = 8
styles["Heading2"].fontName = "Helvetica-Bold"
styles["Heading2"].fontSize = 13
styles["Heading2"].leading = 17
styles["Heading2"].textColor = NAVY
styles["Heading2"].spaceBefore = 10
styles["Heading2"].spaceAfter = 8
styles.add(ParagraphStyle(name="Subtitle", parent=styles["Heading2"],
                         fontSize=12, leading=16, spaceBefore=0))
styles.add(ParagraphStyle(name="Metadata", parent=styles["BodyDraft"],
                         fontSize=8, leading=11, textColor=GREEN))
styles.add(ParagraphStyle(name="Placeholder", parent=styles["BodyDraft"],
                         fontSize=9, leading=12, spaceAfter=0))

class PlaceholderPanel(Flowable):
    """Outlined white card with a solid offset shadow, as in the reference."""
    def __init__(self, text):
        super().__init__()
        self.paragraph = Paragraph(text, styles["Placeholder"])
        self.spaceBefore = 5
        self.spaceAfter = 14

    def wrap(self, availWidth, availHeight):
        self.width = availWidth - 4
        _, height = self.paragraph.wrap(self.width - 26, availHeight)
        self.height = height + 22
        return self.width, self.height

    def draw(self):
        c = self.canv
        c.setFillColor(NAVY)
        c.roundRect(4, -4, self.width, self.height, 6, stroke=0, fill=1)
        c.setStrokeColor(NAVY)
        c.setLineWidth(1.2)
        c.setFillColor(colors.white)
        c.roundRect(0, 0, self.width, self.height, 6, stroke=1, fill=1)
        c.setFillColor(ORANGE)
        c.roundRect(9, self.height - 17, 3, 8, 1, stroke=0, fill=1)
        self.paragraph.drawOn(c, 17, 11)

def inline(text):
    text = escape(text).replace("→", " &gt; ")
    return re.sub(r"\[([^\]]+)\]\((https://[^)]+)\)",
                  r'<link href="\2" color="#109D58">\1</link>', text)

def footer(canvas, doc):
    canvas.saveState()
    width, height = A4
    canvas.setFillColor(CREAM)
    canvas.rect(0, 0, width, height, stroke=0, fill=1)
    canvas.setFillColor(NAVY)
    canvas.rect(0, height - 8, width, 8, stroke=0, fill=1)
    canvas.setFillColor(ORANGE)
    canvas.rect(0, height - 8, width / 3, 8, stroke=0, fill=1)
    canvas.setFillColor(GREEN)
    canvas.rect(width * 2 / 3, height - 8, width / 3, 8, stroke=0, fill=1)
    canvas.setFont("Helvetica-Bold", 9)
    canvas.setFillColor(NAVY)
    canvas.drawString(43, height - 37, "CIVICFLOW / PROJECT ABSTRACT")
    canvas.setFillColor(NAVY)
    canvas.roundRect(width - 214, height - 46, 175, 23, 5, stroke=0, fill=1)
    canvas.setFillColor(ORANGE)
    canvas.roundRect(width - 217, height - 43, 175, 23, 5, stroke=0, fill=1)
    canvas.setFillColor(colors.white)
    canvas.setFont("Helvetica-Bold", 8)
    canvas.drawCentredString(width - 129.5, height - 35, "KANPUR + SAHARANPUR")
    canvas.setStrokeColor(NAVY)
    canvas.setLineWidth(1)
    canvas.line(43, 43, width - 43, 43)
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(NAVY)
    canvas.drawString(43, 25, "CivicFlow | Draft — field evidence and figures pending")
    canvas.setFillColor(GREEN)
    canvas.circle(width - 66, 28, 3, stroke=0, fill=1)
    canvas.setFillColor(NAVY)
    canvas.setFont("Helvetica-Bold", 9)
    canvas.drawRightString(width - 43, 25, f"{doc.page:02}")
    canvas.restoreState()

story = []
source = (ROOT / "abstract.md").read_text(encoding="utf-8")
# Separate consecutive Markdown headings into independent layout elements.
source = re.sub(r"(?m)\n(?=##? )", "\n\n", source)
for block in source.split("\n\n"):
    block = block.strip()
    if not block:
        continue
    if block == "<!-- PAGE BREAK -->":
        story.append(PageBreak())
        continue
    if block.startswith("> "):
        story.append(PlaceholderPanel(inline(block[2:])))
        continue
    style = styles["BodyDraft"]
    if block.startswith("Draft for review"):
        style = styles["Metadata"]
    for prefix, name in [("### ", "Heading2"), ("## ", "Subtitle"), ("# ", "Title")]:
        if block.startswith(prefix):
            block, style = block[len(prefix):], styles[name]
            if prefix == "### ":
                block = block.upper()
            break
    story.append(Paragraph(inline(block).replace("\n", "<br/>"), style))

SimpleDocTemplate(str(ROOT / "abstract.pdf"), pagesize=A4,
                  rightMargin=43, leftMargin=43, topMargin=65, bottomMargin=56,
                  title="CivicFlow — Abstract draft", author="CivicFlow team").build(
                      story, onFirstPage=footer, onLaterPages=footer)
print(ROOT / "abstract.pdf")
