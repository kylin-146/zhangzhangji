from docx import Document
from pathlib import Path
source = Path(r'D:\Desktop\wh\模拟手机软件\小手机 App 开发规格 v0.2.docx')
output = Path(__file__).parent.parent / 'docs' / 'spec-v02-outline.txt'
doc = Document(source)
lines = []
for para in doc.paragraphs:
    text = para.text.strip()
    if text:
        lines.append(text)
for table in doc.tables:
    for row in table.rows:
        values = [cell.text.strip().replace('\n', ' / ') for cell in row.cells]
        if any(values):
            lines.append(' | '.join(values))
output.write_text('\n'.join(lines), encoding='utf-8')
print(output)
