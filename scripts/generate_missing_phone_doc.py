import os
import shutil
import docx
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml import parse_xml
from docx.oxml.ns import nsdecls

def set_cell_margins(cell, top=100, bottom=100, left=150, right=150):
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = parse_xml(
        f'<w:tcBorders {nsdecls("w")}>'
        f'<w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
        f'<w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
        f'<w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
        f'<w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
        f'</w:tcBorders>'
    )
    tcPr.append(tcMar)

def create_missing_phone_document():
    source_path = r'C:/Users/oybek/.gemini/antigravity/brain/3e6329db-4723-496a-af76-fafdd115b18c/.user_uploaded/media_1793252229074_12b1b52a.docx'
    src_doc = docx.Document(source_path)
    table = src_doc.tables[1]

    no_phone_list = []
    incomplete_list = []

    for row in table.rows[1:]:
        cells = [c.text.strip() for c in row.cells]
        if len(cells) < 4:
            continue
        num = cells[0]
        name = cells[1].replace('\n', ' ')
        role = cells[2].replace('\n', ' ')
        phone = cells[3]
        duties = cells[4] if len(cells) > 4 else ''
        
        digits = ''.join(c for c in phone if c.isdigit())
        national_digits = digits[3:] if digits.startswith('998') else digits
        if '_' in phone or len(digits) <= 3 or not digits:
            no_phone_list.append({
                'num': num,
                'name': name,
                'role': role,
                'phone': phone,
                'duties': duties
            })
        elif len(national_digits) != 9:
            incomplete_list.append({
                'num': num,
                'name': name,
                'role': role,
                'phone': phone,
                'duties': duties,
                'digits_count': len(national_digits)
            })

    # Create new clean professional document
    doc = docx.Document()

    # Set margins
    for section in doc.sections:
        section.top_margin = Inches(0.7)
        section.bottom_margin = Inches(0.7)
        section.left_margin = Inches(0.7)
        section.right_margin = Inches(0.7)

    # Document Header
    p_header = doc.add_paragraph()
    p_header.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r_clinic = p_header.add_run("ЎЗБЕКИСТОН РЕСПУБЛИКАСИ СУРХОНДАРЁ ВИЛОЯТИ ТЕРМИЗ ТУМАНИ\n«OQTOSH» ТИББИЁТ МАРКАЗИ\n")
    r_clinic.bold = True
    r_clinic.font.size = Pt(11)
    r_clinic.font.name = "Times New Roman"
    r_clinic.font.color.rgb = RGBColor(30, 41, 59)

    # Title
    p_title = doc.add_paragraph()
    p_title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r_title = p_title.add_run("ТЕЛЕФОН РАҚАМИ КИРИТИЛМАГАН ХОДИМЛАР РЎЙХАТИ\n(Face ID ва GPS Давомат тизимига улаш учун)")
    r_title.bold = True
    r_title.font.size = Pt(13)
    r_title.font.name = "Times New Roman"
    r_title.font.color.rgb = RGBColor(14, 116, 144)

    # Note
    p_note = doc.add_paragraph()
    p_note.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    r_note = p_note.add_run(
        "Мазкур маълумотнома «Oqtosh» клиникасининг 89 нафар ходимлар реестри таҳлили асосида шакллантирилди. "
        "Қуйидаги ходимларнинг телефон рақамлари реестрда кўрсатилмаганлиги ёки нотўлиқ ёзилганлиги сабабли, "
        "улар Telegram бот (@oqtosh_hodimlaribot) ва mobil Mini App тизимига улана олмайди. "
        "Илтимос, ушбу ходимларнинг ҳақиқий Telegram уланган телефон рақамларини тўлдириб беришингизни сўраймиз."
    )
    r_note.font.size = Pt(10)
    r_note.font.name = "Times New Roman"
    r_note.font.italic = True
    r_note.font.color.rgb = RGBColor(71, 85, 105)

    # Section 1 Header
    p_sec1 = doc.add_paragraph()
    p_sec1.paragraph_format.space_before = Pt(8)
    p_sec1.paragraph_format.space_after = Pt(4)
    r_sec1 = p_sec1.add_run(f"1. ТЕЛЕФОН РАҚАМИ УМУМАН КИРИТИЛМАГАН ХОДИМЛАР ({len(no_phone_list)} нафар):")
    r_sec1.bold = True
    r_sec1.font.size = Pt(11)
    r_sec1.font.name = "Times New Roman"
    r_sec1.font.color.rgb = RGBColor(180, 83, 9)

    # Table 1
    t1 = doc.add_table(rows=1, cols=5)
    t1.alignment = WD_TABLE_ALIGNMENT.CENTER
    t1.autofit = False

    headers = ['Т/р', 'Реестр №', 'Ходим Ф.И.О.', 'Лавозими ва Бўлими', 'Тўлдириладиган янги рақам']
    widths = [Inches(0.45), Inches(0.8), Inches(2.3), Inches(2.3), Inches(1.8)]

    hdr_cells = t1.rows[0].cells
    for i, h_text in enumerate(headers):
        hdr_cells[i].text = h_text
        hdr_cells[i].width = widths[i]
        shading = parse_xml(r'<w:shd {} w:fill="0284C7"/>'.format(nsdecls('w')))
        hdr_cells[i]._tc.get_or_add_tcPr().append(shading)
        set_cell_margins(hdr_cells[i])
        p = hdr_cells[i].paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        for run in p.runs:
            run.font.bold = True
            run.font.size = Pt(9.5)
            run.font.color.rgb = RGBColor(255, 255, 255)
            run.font.name = "Times New Roman"

    for idx, item in enumerate(no_phone_list, 1):
        row = t1.add_row()
        cells = row.cells
        cells[0].text = str(idx)
        cells[1].text = f"№ {item['num']}"
        cells[2].text = item['name']
        cells[3].text = item['role']
        cells[4].text = "+998 __ ___ __ __"

        for i, c in enumerate(cells):
            c.width = widths[i]
            set_cell_margins(c)
            p = c.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER if i in (0, 1, 4) else WD_ALIGN_PARAGRAPH.LEFT
            for run in p.runs:
                run.font.size = Pt(9.5)
                run.font.name = "Times New Roman"
                if i == 4:
                    run.font.bold = True
                    run.font.color.rgb = RGBColor(180, 83, 9)
            if idx % 2 == 0:
                shading = parse_xml(r'<w:shd {} w:fill="F8FAFC"/>'.format(nsdecls('w')))
                c._tc.get_or_add_tcPr().append(shading)

    # Section 2 Header: Incomplete/suspicious numbers
    if incomplete_list:
        p_sec2 = doc.add_paragraph()
        p_sec2.paragraph_format.space_before = Pt(14)
        p_sec2.paragraph_format.space_after = Pt(4)
        r_sec2 = p_sec2.add_run(f"2. ТЕЛЕФОН РАҚАМИ НОТЎЛИҚ ЁКИ ХАТО КИРИТИЛГАН ХОДИМЛАР ({len(incomplete_list)} нафар):")
        r_sec2.bold = True
        r_sec2.font.size = Pt(11)
        r_sec2.font.name = "Times New Roman"
        r_sec2.font.color.rgb = RGBColor(194, 65, 12)

        p_sec2_desc = doc.add_paragraph()
        p_sec2_desc.paragraph_format.space_after = Pt(4)
        r_sec2_desc = p_sec2_desc.add_run(
            "Қуйидаги ходимларнинг ҳужжатдаги рақамларида рақамлар сони кам (9 талик стандарт мобил рақам форматга тўғри келмайди):"
        )
        r_sec2_desc.font.size = Pt(9.5)
        r_sec2_desc.font.name = "Times New Roman"
        r_sec2_desc.font.italic = True

        t2 = doc.add_table(rows=1, cols=6)
        t2.alignment = WD_TABLE_ALIGNMENT.CENTER
        t2.autofit = False

        headers2 = ['Т/р', 'Реестр №', 'Ходим Ф.И.О.', 'Лавозими ва Бўлими', 'Ҳужжатдаги рақам', 'Тўғри / Янги рақам']
        widths2 = [Inches(0.45), Inches(0.8), Inches(2.0), Inches(2.1), Inches(1.4), Inches(1.6)]

        hdr_cells2 = t2.rows[0].cells
        for i, h_text in enumerate(headers2):
            hdr_cells2[i].text = h_text
            hdr_cells2[i].width = widths2[i]
            shading = parse_xml(r'<w:shd {} w:fill="EA580C"/>'.format(nsdecls('w')))
            hdr_cells2[i]._tc.get_or_add_tcPr().append(shading)
            set_cell_margins(hdr_cells2[i])
            p = hdr_cells2[i].paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            for run in p.runs:
                run.font.bold = True
                run.font.size = Pt(9.5)
                run.font.color.rgb = RGBColor(255, 255, 255)
                run.font.name = "Times New Roman"

        for idx, item in enumerate(incomplete_list, 1):
            row = t2.add_row()
            cells = row.cells
            cells[0].text = str(idx)
            cells[1].text = f"№ {item['num']}"
            cells[2].text = item['name']
            cells[3].text = item['role']
            cells[4].text = f"{item['phone']} ({item['digits_count']} та рақам)"
            cells[5].text = "+998 __ ___ __ __"

            for i, c in enumerate(cells):
                c.width = widths2[i]
                set_cell_margins(c)
                p = c.paragraphs[0]
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER if i in (0, 1, 4, 5) else WD_ALIGN_PARAGRAPH.LEFT
                for run in p.runs:
                    run.font.size = Pt(9.5)
                    run.font.name = "Times New Roman"
                    if i == 4:
                        run.font.color.rgb = RGBColor(220, 38, 38)
                        run.font.bold = True
                    elif i == 5:
                        run.font.bold = True
                        run.font.color.rgb = RGBColor(180, 83, 9)

    # Signature line at bottom
    p_sign = doc.add_paragraph()
    p_sign.paragraph_format.space_before = Pt(24)
    p_sign.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    r_sign = p_sign.add_run(
        "«Oqtosh» клиникаси кадрлар бўлими: __________________________\n\n"
        "Тўлдирилган сана: «____» ________________ 2026 йил"
    )
    r_sign.font.size = Pt(10)
    r_sign.font.name = "Times New Roman"
    r_sign.font.color.rgb = RGBColor(51, 65, 85)

    # Output paths
    scratch_path = r'C:/Users/oybek/.gemini/antigravity/scratch/Oqtosh_Telefon_Raqami_Kiritilmagan_Hodimlar.docx'
    artifact_path = r'C:/Users/oybek/.gemini/antigravity/brain/3e6329db-4723-496a-af76-fafdd115b18c/Oqtosh_Telefon_Raqami_Kiritilmagan_Hodimlar.docx'
    desktop_path = r'C:/Users/oybek/Desktop/Oqtosh_Telefon_Raqami_Kiritilmagan_Hodimlar.docx'
    
    os.makedirs(os.path.dirname(scratch_path), exist_ok=True)
    os.makedirs(os.path.dirname(artifact_path), exist_ok=True)
    
    doc.save(scratch_path)
    doc.save(artifact_path)
    try:
        shutil.copy2(scratch_path, desktop_path)
    except Exception as e:
        print("Desktop copy notice:", e)

    print(f"Document successfully created at:")
    print(f"  1. {scratch_path}")
    print(f"  2. {artifact_path}")
    print(f"  3. {desktop_path}")
    print(f"Missing count: {len(no_phone_list)}, Incomplete count: {len(incomplete_list)}")

if __name__ == '__main__':
    create_missing_phone_document()
