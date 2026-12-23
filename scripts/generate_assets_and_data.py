#!/usr/bin/env python3
"""
Extracts and builds the complete dataset and high-res WebP visual assets for:
青岛地铁贴附式标识图册 · 智能审核、规程准则库与甲乙协同工作台 (v3.0)
"""
import json
import os
import re
from pathlib import Path
import openpyxl
import pymupdf
from PIL import Image

ROOT = Path("/home/antigravity/qd-metro-signage-workbench")
PUBLIC = ROOT / "public"
ASSETS_ALBUM = PUBLIC / "assets" / "album"
ASSETS_ICONS = PUBLIC / "assets" / "icons"
ASSETS_STD = PUBLIC / "assets" / "std"
DATA_DIR = PUBLIC / "data"

for d in (ASSETS_ALBUM, ASSETS_ICONS, ASSETS_STD, DATA_DIR):
    d.mkdir(parents=True, exist_ok=True)

HTML_V1_PATH = Path("/home/antigravity/upload/c9f6b18f-4d7d-4e27-abc6-4d07c4e1208b/校队图册.html")
XLSX_PATH = Path("/home/antigravity/upload/f0b3691b-5ce3-415e-ad41-a30b9dc8b672/青岛地铁图册校对台账(1).xlsx")
STD_PDF_PATH = Path("/home/antigravity/upload/09f03092-e94b-4fb2-b777-671aa2690c16/城市轨道交通车站和车辆贴附式标识技术规程_compressed.pdf")
ALB_PDF_PATH = Path("/home/antigravity/upload/09f03092-e94b-4fb2-b777-671aa2690c16/青岛地铁贴附式服务标志图册1126_compressed.pdf")


def parse_v1_items():
    """Parse the 64 DEFAULT_ITEMS from 校队图册.html using node for 100% fidelity."""
    import subprocess
    html = HTML_V1_PATH.read_text(encoding="utf-8")
    m = re.search(r"const DEFAULT_ITEMS\s*=\s*(\[[\s\S]*?\n\s*\]);", html)
    if not m:
        raise RuntimeError("Could not locate DEFAULT_ITEMS in 校队图册.html")
    js_expr = m.group(1)
    out = subprocess.check_output(
        ["node", "-e", f"const items = {js_expr}; console.log(JSON.stringify(items));"],
        text=True,
    )
    return json.loads(out)


def render_pdfs_and_extract_pages():
    """Render WebP pages & sign icon crops, and extract structured parameters for all 171 album pages."""
    alb = pymupdf.open(str(ALB_PDF_PATH))
    std = pymupdf.open(str(STD_PDF_PATH))

    print(f"Rendering {len(std)} standard PDF pages...")
    std_pages_meta = []
    for idx in range(len(std)):
        pno = idx + 1
        page = std[idx]
        # Render ~920px width
        scale = 920.0 / page.rect.width
        pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
        img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
        img.save(ASSETS_STD / f"p{pno}.webp", "WEBP", quality=78, method=4)
        txt = page.get_text().strip()
        std_pages_meta.append({
            "page": pno,
            "width": round(page.rect.width, 1),
            "height": round(page.rect.height, 1),
            "text": txt,
        })

    print(f"Rendering {len(alb)} album PDF pages & cropped complete sign icons...")
    album_pages_data = []
    for idx in range(len(alb)):
        pno = idx + 1
        page = alb[idx]
        pw, ph = page.rect.width, page.rect.height
        # Full page WebP (~1080px wide)
        scale = 1080.0 / pw
        pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
        img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
        img.save(ASSETS_ALBUM / f"p{pno}.webp", "WEBP", quality=78, method=4)

        # Cropped complete sign icon region:
        # Pages 26..171 (except section divider covers) have the complete rendered sign on left-top/center
        raw_txt = page.get_text()
        is_template = ("标志名称" in raw_txt and "尺寸规范" in raw_txt) or (pno >= 27 and "所属分类" in raw_txt)
        if is_template:
            # Left sign showcase box: x from 24pt to 438pt, y from 86pt to 446pt
            clip = pymupdf.Rect(24, 84, min(pw * 0.53, 446), min(ph * 0.76, 450))
        elif 10 <= pno <= 25:
            # Front rule/color specification card visual area
            clip = pymupdf.Rect(24, 65, pw - 24, ph - 35)
        else:
            clip = pymupdf.Rect(0, 0, pw, ph)

        c_scale = 760.0 / max(clip.width, 1)
        cpix = page.get_pixmap(matrix=pymupdf.Matrix(c_scale, c_scale), clip=clip, alpha=False)
        cimg = Image.frombytes("RGB", [cpix.width, cpix.height], cpix.samples)
        cimg.save(ASSETS_ICONS / f"p{pno}.webp", "WEBP", quality=82, method=4)

        # Parse structured blocks & spec table fields
        blocks = []
        for b in page.get_text("blocks"):
            if b[6] == 0 and b[4].strip():
                blocks.append({
                    "bbox": [round(b[0] / pw * 100, 2), round(b[1] / ph * 100, 2),
                             round((b[2] - b[0]) / pw * 100, 2), round((b[3] - b[1]) / ph * 100, 2)],
                    "text": " ".join(b[4].strip().split()),
                })

        parsed = parse_album_page_fields(pno, raw_txt, blocks, is_template)
        album_pages_data.append(parsed)

    return std_pages_meta, album_pages_data, alb


def parse_album_page_fields(pno, raw_txt, blocks, is_template):
    """Extract structured sign specs from an album page for baseline & live re-inspection comparison."""
    lines = [ln.strip() for ln in raw_txt.splitlines() if ln.strip()]
    joined = " | ".join(lines)

    def grab_after(label):
        for i, ln in enumerate(lines):
            if ln == label and i + 1 < len(lines):
                return lines[i + 1]
            if ln.startswith(label) and len(ln) > len(label):
                return ln[len(label):].lstrip(":： ")
        return ""

    sign_name = grab_after("标志名称")
    spec_cat = grab_after("所属分类")
    dim_str = grab_after("尺寸规范")
    r_str = grab_after("圆角参数")
    b_str = grab_after("白边参数")
    text_rule = grab_after("文字规范")
    scene = grab_after("适用场景")
    ext_rule = grab_after("扩展规则")

    # Header title & section code
    header_title = ""
    section_code = ""
    for b in blocks:
        x, y, w, h = b["bbox"]
        if y < 16 and x < 65:
            m_sec = re.search(r"\b(4\.\d+(?:\.\d+)?)\b", b["text"])
            if m_sec:
                section_code = m_sec.group(1)
            if "-" in b["text"] or "标志" in b["text"]:
                header_title = b["text"]

    # Extract W x H mm
    w_mm, h_mm = None, None
    m_dim = re.search(r"(\d+(?:\.\d+)?)\s*[xX×*]\s*(\d+(?:\.\d+)?)", dim_str or joined)
    if m_dim:
        w_mm, h_mm = float(m_dim.group(1)), float(m_dim.group(2))

    # Extract R and B
    r_mm = None
    m_r = re.search(r"R\s*=\s*(\d+(?:\.\d+)?)", r_str)
    if m_r:
        r_mm = float(m_r.group(1))

    b_mm = None
    m_b = re.search(r"B\s*=\s*(\d+(?:\.\d+)?)", b_str)
    if m_b:
        b_mm = float(m_b.group(1))

    # Extract HEX colors
    hexes = re.findall(r"#[0-9A-Fa-f]{5,6}\b", raw_txt)

    # Extract Chinese & English font heights
    cn_font = ""
    if "方正兰亭准黑_GBK" in raw_txt:
        cn_font = "方正兰亭准黑_GBK"
    elif "方正兰亭准黑简体" in raw_txt:
        cn_font = "方正兰亭准黑简体"
    elif "思源宋体" in raw_txt or "SimSun" in raw_txt or "宋体" in text_rule:
        cn_font = "非标宋体/异常字体"

    cn_h, en_h = None, None
    m_cnh = re.search(r"中文[^；;\n]*?字高\s*(\d+(?:\.\d+)?)", text_rule)
    if m_cnh:
        cn_h = float(m_cnh.group(1))
    m_enh = re.search(r"英文[^；;\n]*?字高\s*(\d+(?:\.\d+)?)", text_rule)
    if m_enh:
        en_h = float(m_enh.group(1))

    footer = ""
    for b in blocks:
        if b["bbox"][1] > 91:
            footer += " " + b["text"]

    return {
        "page": pno,
        "isTemplate": is_template,
        "sectionCode": section_code,
        "headerTitle": header_title,
        "signName": sign_name,
        "specCategory": spec_cat,
        "dimText": dim_str,
        "w": w_mm,
        "h": h_mm,
        "rText": r_str,
        "r": r_mm,
        "bText": b_str,
        "b": b_mm,
        "hexList": hexes,
        "cnFont": cn_font,
        "cnHeight": cn_h,
        "enHeight": en_h,
        "textRule": text_rule,
        "scene": scene,
        "extRule": ext_rule,
        "footer": footer.strip(),
        "blocks": blocks,
    }


def locate_error_bboxes(alb_doc, page_no, dim_type, keywords=None):
    """
    Find accurate [x%, y%, w%, h%] highlight boxes on both:
    - fullPageBboxes (relative to full A4 landscape page)
    - iconCropBboxes (relative to cropped sign icon card)
    So the client immediately sees RED HIGHLIGHT BOXES pointing at the exact error!
    """
    if page_no < 1 or page_no > len(alb_doc):
        return [], []
    page = alb_doc[page_no - 1]
    pw, ph = page.rect.width, page.rect.height
    raw_txt = page.get_text()
    is_template = ("标志名称" in raw_txt and "尺寸规范" in raw_txt) or (page_no >= 27 and "所属分类" in raw_txt)

    full_boxes = []
    icon_boxes = []

    def add_rect(rect, label, zone="spec"):
        x_pct = max(0.5, round(rect.x0 / pw * 100 - 0.6, 2))
        y_pct = max(0.5, round(rect.y0 / ph * 100 - 0.6, 2))
        w_pct = min(98 - x_pct, round((rect.x1 - rect.x0) / pw * 100 + 1.2, 2))
        h_pct = min(98 - y_pct, round((rect.y1 - rect.y0) / ph * 100 + 1.2, 2))
        full_boxes.append({"x": x_pct, "y": y_pct, "w": max(w_pct, 6.0), "h": max(h_pct, 3.6), "label": label, "zone": zone})

    # Search specific keywords first if provided
    search_terms = list(keywords or [])
    if dim_type in ("radius", "圆角参数", "圆角档位", "圆角超限"):
        search_terms.extend(["圆角参数"])
    elif dim_type in ("border", "白边参数", "白边档位", "白边取值"):
        search_terms.extend(["白边参数"])
    elif dim_type in ("color", "主色色值", "主副色层级", "副色(288)色值", "主色缺失", "位置标志主色", "安检标志主色", "综合信息主副色标签", "警告色号后缀口径"):
        search_terms.extend(["主色", "副色", "PANTONE"])
    elif dim_type in ("font", "中文字体名称"):
        search_terms.extend(["文字规范", "方正兰亭"])
    elif dim_type in ("dim",):
        search_terms.extend(["尺寸规范"])
    elif dim_type in ("分类归属",):
        search_terms.extend(["所属分类"])

    matched_any = False
    for term in search_terms:
        if not term:
            continue
        rects = page.search_for(term)
        if rects:
            # Expand horizontally across the table value cell if it's a spec row header
            r0 = rects[0]
            if term in ("圆角参数", "白边参数", "尺寸规范", "文字规范", "所属分类", "标志名称", "扩展规则"):
                expanded = pymupdf.Rect(r0.x0, r0.y0 - 1, min(pw * 0.56, r0.x0 + 360), r0.y1 + 1)
                add_rect(expanded, f"规格卡：{term}异常", "spec")
            else:
                expanded = pymupdf.Rect(r0.x0 - 2, r0.y0 - 2, min(pw - 15, r0.x1 + 130), r0.y1 + 2)
                add_rect(expanded, f"错处定位：{term}", "spec")
            matched_any = True
            break

    # Also highlight the visual sign area itself so on both full page and cropped icon it's crystal clear!
    if is_template:
        if dim_type in ("radius", "圆角参数", "圆角档位", "圆角超限"):
            # Top-left corner of the sign graphic
            full_boxes.append({"x": 11.5, "y": 19.0, "w": 11.0, "h": 14.0, "label": "标志圆角 R 核验处", "zone": "icon"})
            icon_boxes.append({"x": 14.0, "y": 8.0, "w": 22.0, "h": 24.0, "label": "圆角 R 错处"})
        elif dim_type in ("border", "白边参数", "白边档位", "白边取值"):
            full_boxes.append({"x": 11.0, "y": 18.5, "w": 31.0, "h": 50.0, "label": "外圈白边 B 核验处", "zone": "icon"})
            icon_boxes.append({"x": 12.0, "y": 7.0, "w": 74.0, "h": 82.0, "label": "外框白边 B 错处"})
        elif dim_type in ("color", "主色色值", "主副色层级", "副色(288)色值", "主色缺失"):
            full_boxes.append({"x": 12.0, "y": 20.0, "w": 29.0, "h": 46.0, "label": "标志主/副色块区域", "zone": "icon"})
            icon_boxes.append({"x": 16.0, "y": 10.0, "w": 68.0, "h": 76.0, "label": "标志色值偏差"})
        elif dim_type in ("dim",):
            full_boxes.append({"x": 54.0, "y": 19.0, "w": 39.0, "h": 49.0, "label": "制图网格与标尺核验区", "zone": "grid"})
            icon_boxes.append({"x": 8.0, "y": 6.0, "w": 84.0, "h": 86.0, "label": "尺寸/标尺冲突"})
        elif dim_type in ("font", "中文字体名称"):
            icon_boxes.append({"x": 18.0, "y": 54.0, "w": 64.0, "h": 30.0, "label": "文字字体/字高核验区"})
        else:
            # Header + graphic mismatch
            full_boxes.append({"x": 4.2, "y": 9.8, "w": 52.0, "h": 6.0, "label": "页眉标题/编号核验处", "zone": "header"})
            icon_boxes.append({"x": 12.0, "y": 10.0, "w": 76.0, "h": 78.0, "label": "图文/版式核验处"})
    else:
        if not matched_any:
            full_boxes.append({"x": 6.0, "y": 16.0, "w": 88.0, "h": 68.0, "label": "规范条文/色卡核验处", "zone": "page"})
        icon_boxes.append({"x": 6.0, "y": 12.0, "w": 88.0, "h": 74.0, "label": "规范章问题位置"})

    return full_boxes[:3], icon_boxes[:2]


def infer_std_page_for_album(album_page, category_str, clause_str):
    """Map any album sign page or clause to the most relevant《技术规程》page (1..74)."""
    c = clause_str or ""
    cat = category_str or ""
    if "1.2" in c or "4.1" in c:
        return 5
    if "第2章" in c:
        return 4
    if "4.2.7" in c or "8.7" in c:
        return 19
    if "4.2" in c:
        return 6
    if "4.3" in c or "4.4" in c or "4.5" in c:
        return 7
    if "5.2.2.1" in c or "5.2.2.2" in c:
        return 8
    if "5.2.2.3" in c or "5.2.2.4" in c or "5.2.2.5" in c or "5.2.3" in c or "5.2.4" in c or "5.2.5" in c:
        return 9
    if "5.2.6" in c or "5.2.7" in c or "5.2.8" in c:
        return 10
    if "6.1" in c:
        return 11
    if "6.2" in c or "6.3" in c:
        return 12
    if "第7章" in c or "7." in c:
        return 13
    # Map by category to Appendix A table start page
    if "禁止标志" in cat:
        return 27
    if "警告标志" in cat:
        return 20
    if "指令标志" in cat:
        return 40
    if "提示标志" in cat:
        return 42
    if "消防" in cat:
        return 44
    if "导向" in cat:
        return 48
    if "位置标志" in cat:
        return 49
    if "综合信息" in cat:
        return 55
    if "无障碍" in cat:
        return 69
    if "安检" in cat:
        return 73
    if "设备" in cat:
        return 74
    return 11


def extract_related_pages(page_label, default_page):
    """Extract all referenced album page numbers from labels like '图册 P146-P165' or 'P38/55/77'."""
    pages = []
    if default_page and 1 <= int(default_page) <= 171:
        pages.append(int(default_page))
    # Ranges like P146-165 or P167-P170
    for m in re.finditer(r"P?(\d{1,3})\s*[-~～]\s*P?(\d{1,3})", page_label or ""):
        a, b = int(m.group(1)), int(m.group(2))
        if 1 <= a <= b <= 171 and (b - a) <= 25:
            for p in range(a, b + 1):
                if p not in pages:
                    pages.append(p)
    # Slash/comma separated like P38/55/77/86
    for m in re.finditer(r"(?:P|/)(\d{1,3})\b", page_label or ""):
        p = int(m.group(1))
        if 1 <= p <= 171 and p not in pages:
            pages.append(p)
    return pages[:12] if pages else [1]


def build_merged_audit_items(v1_items, alb_doc):
    """
    Merge:
    1) Original 64 deep expert items from 校队图册.html (enriched with real cropped icons + red bboxes + multi-page gallery)
    2) All 11 front-chapter items + 284 sign-template items (295 ledger rows) from 青岛地铁图册校对台账(1).xlsx!
    """
    wb = openpyxl.load_workbook(str(XLSX_PATH), data_only=True)
    ws1 = wb["规范章校对(前24页)"]
    ws2 = wb["图集样板校对清单"]

    # Enrich original 64 items
    core_items = []
    for it in v1_items:
        pno = int(it.get("albumPage") or 1)
        vtype = it.get("visual", {}).get("visualType", "content")
        kw = []
        bad_txt = it.get("visual", {}).get("badText", "")
        if bad_txt:
            # Grab clean Chinese/English token if present
            toks = re.findall(r"[A-Za-z]{4,}|[\u4e00-\u9fa5]{3,6}", bad_txt)
            kw.extend(toks[:2])
        fboxes, iboxes = locate_error_bboxes(alb_doc, pno, vtype, kw)
        it["source"] = "core64"
        it["ledgerGrade"] = "A" if it["severity"] in ("P0", "冲突") else ("B" if it["severity"] == "P1" else "C")
        it["relatedPages"] = extract_related_pages(it.get("albumPageLabel", ""), pno)
        it["iconUrl"] = f"assets/icons/p{pno}.webp"
        it["albumImgUrl"] = f"assets/album/p{pno}.webp"
        it["stdImgUrl"] = f"assets/std/p{int(it.get('stdPage') or 11)}.webp"
        it["fullBboxes"] = fboxes
        it["iconBboxes"] = iboxes
        it["comments"] = []
        it["partyADecision"] = ""
        it["partyBProgress"] = "待整改"
        it["resolvedInVersion"] = None
        core_items.append(it)

    # Parse Sheet 1: 规范章校对(前24页) (11 rows)
    ledger_items = []
    # Check which Sheet 1 items are genuinely new vs already in core_items
    new_core_idx = 1
    for r in range(2, ws1.max_row + 1):
        vals = [str(ws1.cell(r, c).value or "").strip() for c in range(1, 9)]
        if not any(vals):
            continue
        pos, dim, clause, std_req, alb_cur, grade, proc_st, note = vals
        m_p = re.search(r"(\d+)", pos)
        pno = int(m_p.group(1)) if m_p else 6  # Default P6 overview if '缺项'
        std_p = infer_std_page_for_album(pno, "通则与规范章", clause)

        dim_tag = "color" if ("色" in dim) else ("font" if "字" in dim else "content")
        sev = "P0" if grade == "A" else ("P1" if grade == "B" else "P2")
        fboxes, iboxes = locate_error_bboxes(alb_doc, pno, dim, [dim[:4]])

        hex_std = re.findall(r"#[0-9A-Fa-f]{6}", std_req)
        hex_act = re.findall(r"#[0-9A-Fa-f]{6}", alb_cur)

        lid = f"L0-{r-1:02d}"
        entry = {
            "id": lid,
            "severity": sev,
            "ledgerGrade": grade,
            "source": "ledger_front",
            "tags": [dim_tag],
            "checkDim": dim,
            "albumPage": pno,
            "albumPageLabel": f"图册 {pos} (规范章)",
            "relatedPages": [pno],
            "signName": f"规范章 · {dim}",
            "category": "前24页规范章校对",
            "stdPage": std_p,
            "stdPageLabel": f"规程 P{std_p} ({clause})",
            "stdClause": clause,
            "albumActual": alb_cur,
            "stdRule": std_req,
            "whyModify": note or f"与规程 {clause} 要求不一致",
            "fixAction": f"按规程 {clause} 修正为：{std_req}",
            "visual": {
                "visualType": "color" if hex_std else "content",
                "actualHex": hex_act[0] if hex_act else "#DC2626",
                "stdHex": hex_std[0] if hex_std else "#1677FF",
                "badText": alb_cur[:22],
                "goodText": std_req[:22],
            },
            "iconUrl": f"assets/icons/p{pno}.webp",
            "albumImgUrl": f"assets/album/p{pno}.webp",
            "stdImgUrl": f"assets/std/p{std_p}.webp",
            "fullBboxes": fboxes,
            "iconBboxes": iboxes,
            "status": proc_st or ("确认要改" if grade == "A" else "待复审"),
            "includeInClientReport": grade in ("A", "B") or pos == "缺项",
            "clientNote": note,
            "comments": [],
            "partyADecision": "",
            "partyBProgress": "待整改",
            "resolvedInVersion": None,
        }
        ledger_items.append(entry)

        # Also promote novel front-chapter findings (P5, P11, and the 4 '缺项' missing rule sections) into Core items!
        if pos in ("P5", "P11", "缺项"):
            core_copy = dict(entry)
            core_copy["id"] = f"N-{new_core_idx:02d}"
            core_copy["source"] = "core_added_from_ledger"
            core_items.append(core_copy)
            new_core_idx += 1

    # Parse Sheet 2: 图集样板校对清单 (284 rows across 112 sign pages)
    dim_to_tag = {
        "中文字体名称": ("font", "font"),
        "白边参数": ("border", "border"),
        "白边档位": ("border", "border"),
        "白边取值": ("border", "border"),
        "圆角参数": ("radius", "radius"),
        "圆角档位": ("radius", "radius"),
        "圆角超限": ("radius", "radius"),
        "主色色值": ("color", "color"),
        "主副色层级": ("color", "color"),
        "副色(288)色值": ("color", "color"),
        "主色缺失": ("color", "color"),
        "分类归属": ("content", "content"),
    }

    for r in range(2, ws2.max_row + 1):
        vals = [str(ws2.cell(r, c).value or "").strip() for c in range(1, 12)]
        if not any(vals):
            continue
        seq, p_str, sname, scat, dim, clause, std_req, alb_cur, grade, proc_st, note = vals
        pno = int(p_str) if p_str.isdigit() else 27
        tag, vtype = dim_to_tag.get(dim, ("content", "content"))
        sev = "P0" if grade == "A" else ("P1" if grade == "B" else "P2")
        std_p = infer_std_page_for_album(pno, scat, clause)
        fboxes, iboxes = locate_error_bboxes(alb_doc, pno, dim, [sname[:6]])

        hex_std = re.findall(r"#[0-9A-Fa-f]{6}", std_req)
        hex_act = re.findall(r"#[0-9A-Fa-f]{6}", alb_cur)
        m_r_std = re.search(r"R=(\d+)", std_req)
        m_r_act = re.search(r"R=(\d+)", alb_cur)
        m_b_std = re.search(r"B=(\d+)", std_req)
        m_b_act = re.search(r"B=(\d+)", alb_cur)

        lid = f"L-{int(seq):03d}" if seq.isdigit() else f"L-{r-1:03d}"
        ledger_items.append({
            "id": lid,
            "seq": int(seq) if seq.isdigit() else (r - 1),
            "severity": sev,
            "ledgerGrade": grade,
            "source": "ledger_template",
            "tags": [tag],
            "checkDim": dim,
            "albumPage": pno,
            "albumPageLabel": f"图册 P{pno}",
            "relatedPages": [pno],
            "signName": sname,
            "category": scat.split("-")[0] if "-" in scat else scat,
            "fullCategory": scat,
            "stdPage": std_p,
            "stdPageLabel": f"规程 P{std_p} ({clause})",
            "stdClause": clause,
            "albumActual": alb_cur,
            "stdRule": std_req,
            "whyModify": note or f"{dim}与规程 {clause} 不一致",
            "fixAction": f"按规程 {clause} 调整为：{std_req}",
            "visual": {
                "visualType": vtype,
                "actualHex": hex_act[0] if hex_act else "#DC2626",
                "stdHex": hex_std[0] if hex_std else "#16A34A",
                "actualR": int(m_r_act.group(1)) if m_r_act else 0,
                "stdR": int(m_r_std.group(1)) if m_r_std else 10,
                "actualB": int(m_b_act.group(1)) if m_b_act else 0,
                "stdB": int(m_b_std.group(1)) if m_b_std else 4,
                "actualFont": alb_cur if tag == "font" else "",
                "stdFont": std_req if tag == "font" else "",
                "badText": alb_cur[:24],
                "goodText": std_req[:24],
            },
            "iconUrl": f"assets/icons/p{pno}.webp",
            "albumImgUrl": f"assets/album/p{pno}.webp",
            "stdImgUrl": f"assets/std/p{std_p}.webp",
            "fullBboxes": fboxes,
            "iconBboxes": iboxes,
            "status": proc_st or ("确认要改" if grade == "A" else "待复审"),
            "includeInClientReport": grade in ("A", "B"),
            "clientNote": "",
            "comments": [],
            "partyADecision": "",
            "partyBProgress": "待整改",
            "resolvedInVersion": None,
        })

    return core_items, ledger_items


def build_rules_knowledge_base(std_pages_meta, album_pages_data):
    """
    Build the full editable《技术规程》准则库 (Requirement 3):
    1) structuredEngineRules: directly drives Validator & New PDF Auto-Recheck!
    2) verbatimClauses: all chapters 1..8 parsed with page numbers & full text search/edit!
    3) appendixATables: 表A.1 ~ 表A.11 visual gallery & 112 sign templates baseline spec catalog!
    """
    engine_rules = {
        "version": "Q/QD I-ZG-102013J-2026 (v1.0)",
        "updatedAt": "2026-12-23T08:35:00Z",
        "updatedBy": "系统初始化（依据技术规程原文）",
        "categories": [
            {"id": "safety-warn", "name": "安全标志 - 警告标志", "clause": "5.2.2.1", "stdPage": 8, "pantone": "PANTONE 108 C", "cmyk": "C0 M11 Y94 K0", "primaryHex": "#F2D935", "secondaryHex": "#FFFFFF", "textHex": "#000000", "ruleNote": "黄底黑边黑图案，不得更改法定安全色（注：5.2.7.2安检副色写108 CP，待统一后缀）", "conflictId": "S-08"},
            {"id": "safety-forbid", "name": "安全标志 - 禁止标志", "clause": "5.2.2.2", "stdPage": 8, "pantone": "PANTONE 485 C", "cmyk": "C18 M95 Y97 K0", "primaryHex": "#C83B2B", "secondaryHex": "#FFFFFF", "textHex": "#000000", "ruleNote": "白底红圈红斜杠黑图形（GB 2894强制要求图形为黑色，严禁画成红色图形）", "conflictId": ""},
            {"id": "safety-cmd", "name": "安全标志 - 指令标志", "clause": "5.2.2.3", "stdPage": 9, "pantone": "PANTONE 2144 C", "cmyk": "C86 M56 Y10 K0", "primaryHex": "#326BAC", "secondaryHex": "#FFFFFF", "textHex": "#FFFFFF", "ruleNote": "蓝色为唯一主色，白色图形文字，禁止替换主色", "conflictId": ""},
            {"id": "safety-tip", "name": "安全标志 - 提示标志", "clause": "5.2.2.4", "stdPage": 9, "pantone": "PANTONE 347 C", "cmyk": "C80 M21 Y94 K0", "primaryHex": "#44964E", "secondaryHex": "#FFFFFF", "textHex": "#FFFFFF", "ruleNote": "绿色为唯一主色，白色图形文字，醒目柔和，适配安全引导场景", "conflictId": ""},
            {"id": "safety-fire", "name": "消防安全标志", "clause": "5.2.2.5", "stdPage": 9, "pantone": "PANTONE 485 C", "cmyk": "C18 M95 Y97 K0", "primaryHex": "#C83B2B", "secondaryHex": "#FFFFFF", "textHex": "#FFFFFF", "ruleNote": "消防红为唯一主色，符合 GB 13495.1 与 GB 15630 规定", "conflictId": ""},
            {"id": "guide", "name": "导向标志", "clause": "5.2.3", "stdPage": 9, "pantone": "PANTONE 5463 C", "cmyk": "C89 M58 Y55 K60", "primaryHex": "#0F2D34", "secondaryHex": "#E6E6E6", "textHex": "#FFFFFF", "ruleNote": "深青墨绿主色，与永久导向系统协调，贴附式标识原则上不替代永久导向", "conflictId": ""},
            {"id": "location", "name": "位置标志", "clause": "5.2.4", "stdPage": 9, "pantone": "PANTONE 288 CP", "cmyk": "C99 M88 Y34 K2", "primaryHex": "#1E3B73", "secondaryHex": "#E6E6E6", "textHex": "#FFFFFF", "ruleNote": "规程5.2.4.2为 #1E3B73（表A.7出现 #143B77，图册P16出现 #002D72，可在冲突拍板后一键统改此处）", "conflictId": "S-01"},
            {"id": "info", "name": "综合信息标志", "clause": "5.2.5", "stdPage": 9, "pantone": "PANTONE 343 C", "cmyk": "C89 M38 Y75 K36", "primaryHex": "#225240", "secondaryHex": "#E6E6E6", "textHex": "#FFFFFF", "ruleNote": "主色为墨绿 #225240，15度灰 #E6E6E6 / 纯白 #FFFFFF 为底色/副色，严禁主副色倒挂", "conflictId": "S-04"},
            {"id": "accessible", "name": "无障碍标志", "clause": "5.2.6", "stdPage": 10, "pantone": "PANTONE 2046", "cmyk": "C0 M80 Y7 K3", "primaryHex": "#CF578A", "secondaryHex": "#FFFFFF", "textHex": "#FFFFFF", "ruleNote": "规程5.2.6.2为 #CF578A（表A.9与图册第4.5章为 2046 CP / #D6618B，支持甲方拍板修改）", "conflictId": "S-03"},
            {"id": "security", "name": "安检标志", "clause": "5.2.7", "stdPage": 10, "pantone": "PANTONE 288 CP", "cmyk": "C99 M88 Y34 K2", "primaryHex": "#1E3B73", "secondaryHex": "#F2D935", "textHex": "#FFFFFF", "ruleNote": "与位置标志主色统一 #1E3B73，警示黄仅用于重点提示，不做主色", "conflictId": "S-02"},
            {"id": "facility", "name": "设备与管理区标志", "clause": "5.2.8", "stdPage": 10, "pantone": "PANTONE Black 2 CP", "cmyk": "C73 M71 Y84 K48", "primaryHex": "#3A3528", "secondaryHex": "#E6E6E6", "textHex": "#FFFFFF", "ruleNote": "设备房门牌、车辆制动缓解等专用深灰黑主色（图册P167-170写 #3B3526 且误归入4.6安检章）", "conflictId": "M-07"},
        ],
        "radiusTiers": [
            {"tier": "微型贴", "minShortMm": 0, "maxShortMm": 150, "stdR": 10, "clause": "6.1.2 表1", "scene": "设备贴、玻璃小贴、车厢小提示"},
            {"tier": "中型贴", "minShortMm": 150, "maxShortMm": 600, "stdR": 20, "clause": "6.1.2 表1", "scene": "墙面中号贴、功能服务贴"},
            {"tier": "大型贴", "minShortMm": 600, "maxShortMm": 1000, "stdR": 30, "clause": "6.1.2 表1", "scene": "公共区域墙面贴、综合信息贴"},
            {"tier": "超大型贴", "minShortMm": 1000, "maxShortMm": 9999, "stdR": 30, "clause": "6.1.2 表1", "scene": "超大墙面服务贴、公告贴"},
        ],
        "radiusLimits": {"minR": 10, "maxR": 30, "ratioDivisor": 15, "clause": "6.1.1.4"},
        "borderTiers": [
            {"tier": "微型贴", "minShortMm": 0, "maxShortMm": 150, "stdB": 4, "clause": "6.2.2 表2", "scene": "设备贴、玻璃小贴、车厢小提示"},
            {"tier": "中型贴", "minShortMm": 150, "maxShortMm": 600, "stdB": 10, "clause": "6.2.2 表2", "scene": "墙面中号贴、功能服务贴"},
            {"tier": "大型贴", "minShortMm": 600, "maxShortMm": 1000, "stdB": 30, "clause": "6.2.2 表2", "scene": "公共区域墙面贴（注：6.2.1.2写4/10/20/40而表2写30，属S-05冲突点）"},
            {"tier": "超大型贴", "minShortMm": 1000, "maxShortMm": 9999, "stdB": 40, "clause": "6.2.2 表2", "scene": "超大墙面服务贴、公告贴"},
        ],
        "borderLimits": {"minB": 4, "maxB": 40, "allowedValues": [4, 10, 15, 20, 30, 40], "clause": "6.2.1"},
        "typography": {
            "cnFonts": ["方正兰亭准黑简体"],
            "enFonts": ["Helvetica", "Helvetica Bold"],
            "authCert": "2017-YQ-05075",
            "minCnHeightMm": 5.0,
            "minEnHeightMm": 4.0,
            "forbidTrailingPunctuation": True,
            "clause": "6.3.1 ~ 6.3.6",
        },
    }

    # Parse verbatim clauses from STD Pages 4..19
    full_text_lines = []
    for pm in std_pages_meta[3:19]:
        pno = pm["page"]
        for ln in pm["text"].splitlines():
            s = ln.strip()
            if not s or s.startswith("Q/QD") or re.fullmatch(r"\d+", s):
                continue
            full_text_lines.append((pno, s))

    clauses = []
    cur = None
    clause_pat = re.compile(r"^([1-8](?:\.\d+){0,3})\s+(.+)$")
    for pno, ln in full_text_lines:
        m = clause_pat.match(ln)
        if m:
            code, rest = m.group(1), m.group(2).strip()
            # Determine chapter
            chap_num = code.split(".")[0]
            chap_names = {
                "1": "1 范围", "2": "2 规范性引用文件", "3": "3 术语和定义",
                "4": "4 技术要素", "5": "5 色彩设计", "6": "6 版面设计",
                "7": "7 规划布置", "8": "8 分类设计规范（示例）",
            }
            if cur:
                clauses.append(cur)
            # Split title vs inline content if colon/period
            title = rest[:36]
            cur = {
                "id": f"CL-{code}",
                "clause": code,
                "chapter": chap_names.get(chap_num, f"第{chap_num}章"),
                "title": title,
                "content": rest,
                "stdPage": pno,
                "stdImgUrl": f"assets/std/p{pno}.webp",
                "editableNote": "",
                "isKeyRule": code.startswith(("4.2", "4.3", "5.2", "5.3", "6.1", "6.2", "6.3", "7.", "8.")),
            }
        else:
            if cur:
                cur["content"] += "\n" + ln
    if cur:
        clauses.append(cur)

    # Appendix A Table index (表 A.1 ~ 表 A.11)
    appendix_tables = [
        {"tableId": "表A.1", "title": "安全标志 - 警告标志图例", "clause": "A.1.1", "startPage": 20, "endPage": 26, "category": "安全标志-警告标志", "primaryHex": "#F2D935"},
        {"tableId": "表A.2", "title": "安全标志 - 禁止标志图例", "clause": "A.1.2", "startPage": 26, "endPage": 40, "category": "安全标志-禁止标志", "primaryHex": "#C83B2B"},
        {"tableId": "表A.3", "title": "安全标志 - 指令标志图例", "clause": "A.1.3", "startPage": 40, "endPage": 42, "category": "安全标志-指令标志", "primaryHex": "#326BAC"},
        {"tableId": "表A.4", "title": "安全标志 - 提示标志图例", "clause": "A.1.4", "startPage": 42, "endPage": 43, "category": "安全标志-提示标志", "primaryHex": "#44964E"},
        {"tableId": "表A.5", "title": "消防安全标志图例", "clause": "A.1.5", "startPage": 43, "endPage": 48, "category": "消防安全标志", "primaryHex": "#C83B2B"},
        {"tableId": "表A.6", "title": "导向标志图例", "clause": "A.2", "startPage": 48, "endPage": 48, "category": "导向标志", "primaryHex": "#0F2D34"},
        {"tableId": "表A.7", "title": "位置标志图例", "clause": "A.3", "startPage": 48, "endPage": 54, "category": "位置标志", "primaryHex": "#1E3B73"},
        {"tableId": "表A.8", "title": "综合信息标志图例", "clause": "A.4", "startPage": 54, "endPage": 68, "category": "综合信息标志", "primaryHex": "#225240"},
        {"tableId": "表A.9", "title": "无障碍标志图例", "clause": "A.5", "startPage": 68, "endPage": 73, "category": "无障碍标志", "primaryHex": "#CF578A"},
        {"tableId": "表A.10", "title": "安检标志图例", "clause": "A.6", "startPage": 73, "endPage": 73, "category": "安检标志", "primaryHex": "#1E3B73"},
        {"tableId": "表A.11", "title": "设备与管理区标志图例", "clause": "A.7", "startPage": 73, "endPage": 74, "category": "设备与管理区标志", "primaryHex": "#3A3528"},
    ]

    # Build 112-sign catalog linking album template pages to expected standard specs
    sign_catalog = []
    for ap in album_pages_data:
        if not ap["isTemplate"]:
            continue
        short_e = min(ap["w"], ap["h"]) if (ap["w"] and ap["h"]) else 150
        std_r = 10 if short_e < 150 else (20 if short_e < 600 else 30)
        std_b = 4 if short_e < 150 else (10 if short_e < 600 else (30 if short_e < 1000 else 40))
        cat_str = ap["specCategory"] or ap["headerTitle"]
        # Infer standard hex
        std_hex = "#1E3B73"
        if "禁止" in cat_str or "消防" in cat_str:
            std_hex = "#C83B2B"
        elif "警告" in cat_str:
            std_hex = "#F2D935"
        elif "指令" in cat_str:
            std_hex = "#326BAC"
        elif "提示" in cat_str:
            std_hex = "#44964E"
        elif "导向" in cat_str:
            std_hex = "#0F2D34"
        elif "综合信息" in cat_str:
            std_hex = "#225240"
        elif "无障碍" in cat_str:
            std_hex = "#CF578A"
        elif "车站控制室" in ap["signName"] or "制动缓解" in ap["signName"] or "设备" in cat_str:
            std_hex = "#3A3528"

        std_p = infer_std_page_for_album(ap["page"], cat_str, "")
        sign_catalog.append({
            "albumPage": ap["page"],
            "signName": ap["signName"] or ap["headerTitle"],
            "category": cat_str,
            "stdW": ap["w"],
            "stdH": ap["h"],
            "stdR": std_r,
            "stdB": std_b,
            "stdHex": std_hex,
            "stdPage": std_p,
            "iconUrl": f"assets/icons/p{ap['page']}.webp",
            "stdImgUrl": f"assets/std/p{std_p}.webp",
        })

    return {
        "engineRules": engine_rules,
        "clauses": clauses,
        "appendixTables": appendix_tables,
        "signCatalog": sign_catalog,
        "revisionHistory": [
            {"time": "2026-12-23 08:35", "actor": "系统初始化", "summary": "完整导入 Q/QD I-ZG-102013J-2026《技术规程》第1~8章条文与附录A（表A.1~A.11）标准参数"}
        ],
    }


def main():
    v1_items = parse_v1_items()
    print(f"Loaded {len(v1_items)} V1 expert items.")
    std_pages_meta, album_pages_data, alb_doc = render_pdfs_and_extract_pages()
    core_items, ledger_items = build_merged_audit_items(v1_items, alb_doc)
    rules_kb = build_rules_knowledge_base(std_pages_meta, album_pages_data)

    print(f"Core items: {len(core_items)}, Full ledger items: {len(ledger_items)}, Clauses: {len(rules_kb['clauses'])}, Sign catalog: {len(rules_kb['signCatalog'])}")

    (DATA_DIR / "core_items.json").write_text(json.dumps(core_items, ensure_ascii=False, indent=2), encoding="utf-8")
    (DATA_DIR / "ledger_items.json").write_text(json.dumps(ledger_items, ensure_ascii=False, indent=2), encoding="utf-8")
    (DATA_DIR / "rules_kb.json").write_text(json.dumps(rules_kb, ensure_ascii=False, indent=2), encoding="utf-8")
    # Save compact baseline pages fingerprint (without verbose block coordinates to keep JSON super fast)
    compact_pages = [{k: v for k, v in p.items() if k != "blocks"} for p in album_pages_data]
    (DATA_DIR / "baseline_pages.json").write_text(json.dumps(compact_pages, ensure_ascii=False, indent=2), encoding="utf-8")
    print("All JSON datasets and WebP visual assets written successfully!")


if __name__ == "__main__":
    main()
