"""Trusted format conversion worker. Source files and macros are never executed."""
import sys, os, json, base64, io, zipfile, pathlib, re, csv, textwrap
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape
from docx import Document
from openpyxl import Workbook, load_workbook
from pptx import Presentation
from pptx.util import Inches
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from pypdf import PdfReader
from PIL import Image
import pdfplumber

TEXT = set("txt csv json xml log html css js mjs ts tsx jsx java cpp c h hpp cs py rs go rb php sql md yaml yml toml sh kt swift".split())
OFFICE = {"docx","xlsx","pptx"}
def check_zip(data):
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        items = z.infolist()
        if len(items)>300 or sum(x.file_size for x in items)>12000000: raise ValueError("Превышены ограничения архива")
        for item in items:
            name=item.filename
            if name.startswith("/") or "\\" in name or ":" in name or ".." in pathlib.PurePosixPath(name).parts or item.flag_bits & 1: raise ValueError("Небезопасный архив")
            if name.lower().endswith((".bin",".exe",".dll",".vbs",".lnk")) and not re.fullmatch(r"ppt/printerSettings/printerSettings\d+\.bin",name): raise ValueError("Активные компоненты запрещены")
            if name.endswith((".xml",".rels")):
                xml=z.read(name).upper().replace(b"\0",b"")
                if b"<!DOCTYPE" in xml or b"<!ENTITY" in xml: raise ValueError("DTD запрещён")
def extract(name,data):
    ext=name.rsplit(".",1)[-1].lower(); buf=io.BytesIO(data); parts=[]; images=[]
    if ext in OFFICE|{"zip"}: check_zip(data)
    if ext in TEXT:
        text=data.decode("utf-8-sig")
        if "\0" in text: raise ValueError("Бинарный файл")
        if ext=="json": json.loads(text)
        if ext=="xml":
            if "<!DOCTYPE" in text.upper() or "<!ENTITY" in text.upper(): raise ValueError("DTD запрещён")
            ET.fromstring(text)
        parts=[text]
    elif ext=="zip":
        with zipfile.ZipFile(buf) as z:
            for x in z.infolist():
                if x.is_dir(): continue
                parts.append(x.filename)
                if x.filename.split(".")[-1].lower() in TEXT and x.file_size<=100000: parts.append(z.read(x).decode("utf8",errors="replace"))
    elif ext=="pdf":
        pdf=PdfReader(buf,strict=True)
        if pdf.is_encrypted or len(pdf.pages)>50: raise ValueError("PDF зашифрован или больше 50 страниц")
        with pdfplumber.open(io.BytesIO(data)) as tables:
            for number,page in enumerate(pdf.pages):
                parts += [f"Страница {number+1}",(page.extract_text() or "")[:12000]]
                for table in tables.pages[number].extract_tables()[:6]: parts.append(json.dumps(table,ensure_ascii=False)[:8000])
                for img in list(page.images.keys())[:2]:
                    if len(images)>=3: break
                    bitmap=page.images[img].image
                    if bitmap.width*bitmap.height>12000000: raise ValueError("Слишком большое изображение")
                    bitmap.thumbnail((768,768)); stream=io.BytesIO();bitmap.convert("RGB").save(stream,"JPEG",quality=75)
                    images.append({"page":number+1,"data":"data:image/jpeg;base64,"+base64.b64encode(stream.getvalue()).decode()})
    elif ext=="docx":
        d=Document(buf);parts=[p.text for p in d.paragraphs]
        for table in d.tables: parts.extend(" | ".join(c.text for c in r.cells) for r in table.rows)
    elif ext=="xlsx":
        w=load_workbook(buf,read_only=True,data_only=False,keep_links=False)
        for sh in w.worksheets[:20]:
            parts.append(sh.title)
            for row in sh.iter_rows(max_row=min(sh.max_row or 100,1000),max_col=min(sh.max_column or 20,60),values_only=True): parts.append(" | ".join("" if v is None else str(v) for v in row))
    elif ext=="pptx":
        for i,slide in enumerate(Presentation(buf).slides):
            parts.append(f"Слайд {i+1}")
            for s in slide.shapes:
                if s.has_text_frame: parts.append(s.text)
                if s.has_table: parts.extend(" | ".join(c.text for c in r.cells) for r in s.table.rows)
    else: raise ValueError("Формат не поддерживается")
    text="\n".join(parts);return {"text":text[:30000],"truncated":len(text)>30000,"images":images}
def create(name,text,files=None):
    ext=name.rsplit(".",1)[-1].lower();buf=io.BytesIO()
    if ext=="pdf":
        font=os.environ.get("PRIDE_FONT") or next((p for p in ["C:/Windows/Fonts/arial.ttf","/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"] if os.path.isfile(p)),None)
        if not font: raise ValueError("Укажите PRIDE_FONT")
        pdfmetrics.registerFont(TTFont("Body",font));c=Canvas(buf,pagesize=(595,842));y=800
        for line in text.splitlines() or [""]:
            for part in textwrap.wrap(line,82) or [""]:
                if y<45:c.showPage();y=800
                c.setFont("Body",10);c.drawString(38,y,part);y-=15
        c.save()
    elif ext=="docx":
        d=Document()
        for l in text.splitlines(): d.add_paragraph(l)
        d.save(buf)
    elif ext=="pptx":
        d=Presentation()
        for block in re.split(r"\n(?:---\s*\n|\n)",text)[:80]:
            lines=block.strip().splitlines()
            if not lines:continue
            slide=d.slides.add_slide(d.slide_layouts[1]);slide.shapes.title.text=lines[0];slide.placeholders[1].text="\n".join(lines[1:])
        d.save(buf)
    elif ext=="xlsx":
        w=Workbook();sh=w.active
        for r in csv.reader(io.StringIO(text),delimiter="\t" if "\t" in text else ","):
            if any(v.startswith("=") and re.search(r"(?i)\b(?:WEBSERVICE|HYPERLINK|IMAGE|RTD|DDE|FILTERXML|CALL|REGISTER)\s*\(|\||\[|://",v) for v in r):raise ValueError("Внешние формулы запрещены")
            sh.append([int(v) if re.fullmatch(r"-?\d{1,12}",v) else v for v in r[:100]])
        w.save(buf)
    elif ext=="zip":
        with zipfile.ZipFile(buf,"w",zipfile.ZIP_DEFLATED) as z:
            for n,v in (files or {"result.txt":text}).items():
                if n.startswith("/") or ":" in n or "\\" in n or ".." in pathlib.PurePosixPath(n).parts: raise ValueError("Недопустимый путь")
                z.writestr(n,v)
    elif ext in TEXT:
        if ext=="json":json.loads(text)
        buf.write(text.encode("utf8"))
    else:raise ValueError("Неизвестный формат")
    return {"data":base64.b64encode(buf.getvalue()).decode(),"size":len(buf.getvalue())}
if __name__=="__main__":
    try:
        args=json.load(sys.stdin);result=extract(args["name"],base64.b64decode(args["data"],validate=True)) if args["op"]=="read" else create(args["name"],args["text"],args.get("files"))
        print(json.dumps(result))
    except Exception as exc:
        print(json.dumps({"error":str(exc)[:180]}));sys.exit(1)
