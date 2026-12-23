/**
 * rules_engine.js
 * 1) 6维 SVG 规则剖面渲染器 (保留并增强 V1 视觉对比)
 * 2) 动态规程准则核验引擎 (实时读取可编辑的 rulesKb.engineRules)
 * 3) 新版《图册》PDF 浏览器端全量自动解析、新版图标切片与历史错误“已解决”自动核销引擎
 */

if (typeof pdfjsLib !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

function escapeXml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// =========================================================================
// 1. 6 维 SVG 标志规则剖面渲染引擎
// =========================================================================
function renderIssueSVG(item, mode = 'card') {
  const v = item.visual || {
    visualType: 'content',
    actualHex: '#DC2626',
    stdHex: '#16A34A',
    badText: (item.albumActual || '').slice(0, 22),
    goodText: (item.stdRule || item.fixAction || '').slice(0, 22)
  };
  const isDrawer = mode === 'drawer';
  const H = isDrawer ? 168 : 112;

  if (v.visualType === 'color') {
    const lightSet = new Set(['#FFFFFF', '#E6E6E6', '#F2D935', '#F0B700']);
    const txtCol1 = lightSet.has((v.actualHex || '').toUpperCase()) ? '#1E293B' : '#FFFFFF';
    const txtCol2 = lightSet.has((v.stdHex || '').toUpperCase()) ? '#1E293B' : '#FFFFFF';
    return `
      <svg viewBox="0 0 420 ${H}" class="w-full h-auto block rounded-lg bg-white border border-slate-200/80">
        <rect x="10" y="10" width="185" height="${H - 20}" rx="10" fill="#FFF5F5" stroke="#FCA5A5" stroke-dasharray="4 3" stroke-width="1.5"/>
        <text x="20" y="26" font-size="10" font-weight="700" fill="#DC2626">✕ 现行图册问题色</text>
        <rect x="20" y="34" width="165" height="${H - 66}" rx="8" fill="${escapeXml(v.actualHex || '#E6E6E6')}" stroke="#CBD5E1"/>
        ${v.actualHex2 ? `<rect x="148" y="42" width="28" height="20" rx="4" fill="${escapeXml(v.actualHex2)}" stroke="#FFFFFF" stroke-width="1.5"/>` : ''}
        <text x="102" y="${34 + (H - 66) / 2 + 4}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${txtCol1}">${escapeXml((v.badText || v.actualHex || '').slice(0, 20))}</text>
        <text x="102" y="${H - 16}" text-anchor="middle" font-size="9.5" fill="#991B1B">现状 ${escapeXml(v.actualHex || '-')}</text>
        <text x="210" y="${H / 2 + 4}" text-anchor="middle" font-size="16" font-weight="700" fill="#94A3B8">→</text>
        <rect x="225" y="10" width="185" height="${H - 20}" rx="10" fill="#F0FDF4" stroke="#86EFAC" stroke-width="1.5"/>
        <text x="235" y="26" font-size="10" font-weight="700" fill="#16A34A">✓ 规程标准要求色</text>
        <rect x="235" y="34" width="165" height="${H - 66}" rx="8" fill="${escapeXml(v.stdHex || '#16A34A')}" stroke="#CBD5E1"/>
        ${v.stdHex2 ? `<rect x="363" y="42" width="28" height="20" rx="4" fill="${escapeXml(v.stdHex2)}" stroke="#FFFFFF" stroke-width="1.5"/>` : ''}
        <text x="317" y="${34 + (H - 66) / 2 + 4}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${txtCol2}">${escapeXml((v.goodText || v.stdHex || '').slice(0, 20))}</text>
        <text x="317" y="${H - 16}" text-anchor="middle" font-size="9.5" fill="#166534">标准 ${escapeXml(v.stdHex || '-')}</text>
      </svg>`;
  }

  if (v.visualType === 'radius') {
    const aR = Math.min(68, Math.max(2, (v.actualR || 0) * 1.6));
    const sR = Math.min(68, Math.max(8, (v.stdR || 10) * 1.6));
    const shortE = (v.w && v.h) ? Math.min(v.w, v.h) : '-';
    return `
      <svg viewBox="0 0 420 ${H}" class="w-full h-auto block rounded-lg bg-white border border-slate-200/80">
        <rect x="12" y="10" width="170" height="${H - 20}" rx="8" fill="#F8FAFC" stroke="#E2E8F0"/>
        <text x="22" y="25" font-size="10" font-weight="700" fill="#334155">左上角圆角弧度叠合剖面</text>
        <line x1="30" y1="36" x2="160" y2="36" stroke="#E2E8F0" stroke-dasharray="2 2"/>
        <line x1="30" y1="36" x2="30" y2="${H - 18}" stroke="#E2E8F0" stroke-dasharray="2 2"/>
        <path d="M 30 ${36 + sR} Q 30 36 ${30 + sR} 36 L 155 36" fill="none" stroke="#16A34A" stroke-width="3" stroke-dasharray="5 3"/>
        <path d="M 30 ${36 + aR} Q 30 36 ${30 + aR} 36 L 155 36" fill="none" stroke="#DC2626" stroke-width="2.5"/>
        <text x="200" y="30" font-size="10.5" font-weight="700" fill="#1E293B">短边基准：${shortE}mm</text>
        <rect x="200" y="40" width="206" height="28" rx="6" fill="#FEF2F2" stroke="#FECACA"/>
        <text x="210" y="58" font-size="10" font-weight="700" fill="#DC2626">✕ 图册：${escapeXml((v.badText || ('R=' + v.actualR + 'mm')).slice(0, 22))}</text>
        <rect x="200" y="${H - 44}" width="206" height="28" rx="6" fill="#F0FDF4" stroke="#BBF7D0"/>
        <text x="210" y="${H - 26}" font-size="10" font-weight="700" fill="#16A34A">✓ 规程：${escapeXml((v.goodText || ('R=' + v.stdR + 'mm')).slice(0, 22))}</text>
      </svg>`;
  }

  if (v.visualType === 'border') {
    const aB = Math.min(24, Math.max(0, (v.actualB || 0) * 2.0));
    const sB = Math.min(24, Math.max(6, (v.stdB || 4) * 2.0));
    return `
      <svg viewBox="0 0 420 ${H}" class="w-full h-auto block rounded-lg bg-white border border-slate-200/80">
        <text x="16" y="23" font-size="10" font-weight="700" fill="#DC2626">✕ 现行：${escapeXml((v.badText || ('B=' + v.actualB + 'mm')).slice(0, 20))}</text>
        <rect x="16" y="30" width="176" height="${H - 42}" rx="8" fill="#FFFFFF" stroke="#DC2626" stroke-width="1.5"/>
        <rect x="${16 + aB}" y="${30 + aB}" width="${Math.max(40, 176 - aB * 2)}" height="${Math.max(20, H - 42 - aB * 2)}" rx="4" fill="#334155"/>
        <text x="104" y="${30 + (H - 42) / 2 + 4}" text-anchor="middle" font-size="10" fill="#FFFFFF">B=${v.actualB ?? '?'}mm</text>
        <text x="210" y="${H / 2 + 6}" text-anchor="middle" font-size="15" font-weight="700" fill="#94A3B8">→</text>
        <text x="228" y="23" font-size="10" font-weight="700" fill="#16A34A">✓ 规程：${escapeXml((v.goodText || ('B=' + v.stdB + 'mm')).slice(0, 20))}</text>
        <rect x="228" y="30" width="176" height="${H - 42}" rx="8" fill="#FFFFFF" stroke="#16A34A" stroke-width="1.5"/>
        <rect x="${228 + sB}" y="${30 + sB}" width="${Math.max(40, 176 - sB * 2)}" height="${Math.max(20, H - 42 - sB * 2)}" rx="4" fill="#1E3B73"/>
        <text x="316" y="${30 + (H - 42) / 2 + 4}" text-anchor="middle" font-size="10" fill="#FFFFFF">标准 B=${v.stdB ?? 4}mm</text>
      </svg>`;
  }

  if (v.visualType === 'font') {
    const isHeightIssue = (v.actualCnH && v.actualCnH < (v.minCnH || 5)) || (v.actualEnH && v.actualEnH < (v.minEnH || 4));
    if (isHeightIssue) {
      const isCn = v.actualCnH && v.actualCnH < (v.minCnH || 5);
      const curVal = isCn ? v.actualCnH : v.actualEnH;
      const minVal = isCn ? (v.minCnH || 5) : (v.minEnH || 4);
      const maxScale = Math.max(minVal * 1.4, curVal * 1.2);
      const curW = Math.round((curVal / maxScale) * 240);
      const minX = 110 + Math.round((minVal / maxScale) * 240);
      return `
        <svg viewBox="0 0 420 ${H}" class="w-full h-auto block rounded-lg bg-white border border-slate-200/80">
          <text x="16" y="24" font-size="10.5" font-weight="700" fill="#DC2626">✕ 最小字高红线标尺（规程 6.3.6.1）</text>
          <text x="16" y="56" font-size="10" fill="#475569">实测字高</text>
          <rect x="110" y="42" width="${curW}" height="18" rx="4" fill="#EF4444"/>
          <text x="${116 + curW}" y="55" font-size="10.5" font-weight="700" fill="#DC2626">${curVal}mm</text>
          <text x="16" y="86" font-size="10" fill="#475569">最低红线</text>
          <rect x="110" y="72" width="${minX - 110}" height="18" rx="4" fill="#22C55E"/>
          <text x="${minX + 6}" y="85" font-size="10.5" font-weight="700" fill="#16A34A">≥${minVal}mm</text>
          <line x1="${minX}" y1="32" x2="${minX}" y2="${H - 10}" stroke="#DC2626" stroke-width="2" stroke-dasharray="4 2"/>
        </svg>`;
    }
  }

  return `
    <svg viewBox="0 0 420 ${H}" class="w-full h-auto block rounded-lg bg-white border border-slate-200/80">
      <rect x="12" y="12" width="184" height="${H - 24}" rx="8" fill="#FEF2F2" stroke="#FCA5A5" stroke-dasharray="4 2"/>
      <rect x="12" y="12" width="184" height="22" rx="6" fill="#DC2626"/>
      <text x="104" y="27" text-anchor="middle" font-size="10" font-weight="700" fill="#FFFFFF">✕ 现行图册问题</text>
      <text x="104" y="${H / 2 + 12}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#991B1B">${escapeXml((v.badText || '').slice(0, 22))}</text>
      <text x="210" y="${H / 2 + 8}" text-anchor="middle" font-size="16" font-weight="700" fill="#94A3B8">→</text>
      <rect x="224" y="12" width="184" height="${H - 24}" rx="8" fill="#F0FDF4" stroke="#86EFAC"/>
      <rect x="224" y="12" width="184" height="22" rx="6" fill="#16A34A"/>
      <text x="316" y="27" text-anchor="middle" font-size="10" font-weight="700" fill="#FFFFFF">✓ 规程标准修正</text>
      <text x="316" y="${H / 2 + 12}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#166534">${escapeXml((v.goodText || '').slice(0, 22))}</text>
    </svg>`;
}

// =========================================================================
// 2. 动态规程准则计算辅助函数 (100% 读取最新可编辑的 engineRules)
// =========================================================================
function getExpectedRadiusAndBorder(shortEdgeMm, engineRules) {
  const rTiers = engineRules?.radiusTiers || [];
  const bTiers = engineRules?.borderTiers || [];
  let tierName = '中型贴';
  let stdR = 20;
  let stdB = 10;

  for (const t of rTiers) {
    if (shortEdgeMm >= t.minShortMm && (shortEdgeMm < t.maxShortMm || (t.minShortMm === 0 && shortEdgeMm <= 150))) {
      tierName = t.tier;
      stdR = Number(t.stdR);
      break;
    }
  }
  for (const t of bTiers) {
    if (shortEdgeMm >= t.minShortMm && (shortEdgeMm < t.maxShortMm || (t.minShortMm === 0 && shortEdgeMm <= 150))) {
      stdB = Number(t.stdB);
      break;
    }
  }
  return { tierName, stdR, stdB };
}

function findCategoryRule(catText, signName, engineRules) {
  const cats = engineRules?.categories || [];
  const s = `${catText || ''} ${signName || ''}`;
  const matchById = id => cats.find(c => c.id === id);
  if (s.includes('车站控制室') || s.includes('制动缓解') || s.includes('设备')) return matchById('facility');
  if (s.includes('禁止')) return matchById('safety-forbid');
  if (s.includes('警告')) return matchById('safety-warn');
  if (s.includes('指令')) return matchById('safety-cmd');
  if (s.includes('提示') && s.includes('安全')) return matchById('safety-tip');
  if (s.includes('消防')) return matchById('safety-fire');
  if (s.includes('导向')) return matchById('guide');
  if (s.includes('无障碍') || s.includes('轮椅') || s.includes('爱心座椅') || s.includes('优先通道') || s.includes('搭载板')) return matchById('accessible');
  if (s.includes('安检')) return matchById('security');
  if (s.includes('综合信息') || s.includes('票务') || s.includes('限重')) return matchById('info');
  if (s.includes('位置')) return matchById('location');
  return cats[0];
}

// =========================================================================
// 3. 新版《图册》PDF 浏览器端自动解析与“已解决”核销引擎 (需求 4 & 8)
// =========================================================================
const KNOWN_TYPOS_MAP = {
  38: ['停止倚靠'],
  55: ['39.6xmm'],
  77: ['紧急解说'],
  81: ['松开卡扣'],
  86: ['重要部位'],
  88: ['远程控制装置'],
  94: ['紧急情况请勿操作'],
  95: ['紧急情况请勿操作'],
  123: ['形变上理'],
  127: ['No professional doors'],
  138: ['please contact call'],
  154: ['改设备'],
  163: ['sheelchair'],
  13: ['色为唯一主色']
};

async function parseUploadedAlbumPDF(file, onProgress) {
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  const total = pdf.numPages;
  const pagesMap = new Map();

  for (let p = 1; p <= total; p++) {
    if (onProgress) onProgress(p, total, `正在扫描第 ${p} / ${total} 页参数与标志图面...`);
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const strings = tc.items.map(it => (it.str || '').trim()).filter(Boolean);
    const rawText = strings.join(' ');

    const grabAfter = (label) => {
      const idx = strings.findIndex(s => s === label || s.startsWith(label));
      if (idx === -1) return '';
      if (strings[idx].length > label.length) return strings[idx].slice(label.length).replace(/^[:：\s]+/, '');
      return strings[idx + 1] || '';
    };

    const isTemplate = rawText.includes('标志名称') && (rawText.includes('尺寸规范') || rawText.includes('所属分类'));
    const signName = grabAfter('标志名称');
    const specCategory = grabAfter('所属分类');
    const dimText = grabAfter('尺寸规范');
    const rText = grabAfter('圆角参数');
    const bText = grabAfter('白边参数');
    const textRule = grabAfter('文字规范');
    const extRule = grabAfter('扩展规则');

    let w = null, h = null;
    const mDim = (dimText || rawText).match(/(\d+(?:\.\d+)?)\s*[xX×*]\s*(\d+(?:\.\d+)?)/);
    if (mDim) { w = parseFloat(mDim[1]); h = parseFloat(mDim[2]); }

    let r = null;
    const mR = (rText || rawText).match(/R\s*=\s*(\d+(?:\.\d+)?)/i);
    if (mR) r = parseFloat(mR[1]);

    let b = null;
    const mB = (bText || rawText).match(/B\s*=\s*(\d+(?:\.\d+)?)/i);
    if (mB) b = parseFloat(mB[1]);

    const hexList = (rawText.match(/#[0-9A-Fa-f]{5,6}\b/g) || []).map(x => x.toUpperCase());

    let cnFont = '';
    if (rawText.includes('方正兰亭准黑简体')) cnFont = '方正兰亭准黑简体';
    else if (rawText.includes('方正兰亭准黑_GBK')) cnFont = '方正兰亭准黑_GBK';
    else if (rawText.includes('宋体') || rawText.includes('SimSun')) cnFont = '非标宋体';

    let cnHeight = null, enHeight = null;
    const mCnH = rawText.match(/中文[^；;]*?字高\s*(\d+(?:\.\d+)?)/);
    if (mCnH) cnHeight = parseFloat(mCnH[1]);
    const mEnH = rawText.match(/英文[^；;]*?字高\s*(\d+(?:\.\d+)?)/);
    if (mEnH) enHeight = parseFloat(mEnH[1]);

    // Render cropped sign thumbnail for pages so UI updates with the NEW icon
    let newIconDataUrl = null;
    if (isTemplate || p <= 25) {
      const vp = page.getViewport({ scale: 0.9 });
      const off = document.createElement('canvas');
      off.width = vp.width;
      off.height = vp.height;
      await page.render({ canvasContext: off.getContext('2d'), viewport: vp }).promise;

      const cropCanvas = document.createElement('canvas');
      if (isTemplate) {
        const sx = vp.width * 0.028, sy = vp.height * 0.145;
        const sw = vp.width * 0.47, sh = vp.height * 0.61;
        cropCanvas.width = sw; cropCanvas.height = sh;
        cropCanvas.getContext('2d').drawImage(off, sx, sy, sw, sh, 0, 0, sw, sh);
      } else {
        cropCanvas.width = vp.width; cropCanvas.height = vp.height;
        cropCanvas.getContext('2d').drawImage(off, 0, 0);
      }
      newIconDataUrl = cropCanvas.toDataURL('image/webp', 0.78);
    }

    pagesMap.set(p, {
      page: p,
      isTemplate,
      signName,
      specCategory,
      w, h, r, b,
      hexList,
      cnFont,
      cnHeight,
      enHeight,
      extRule,
      rawText,
      newIconDataUrl
    });
  }
  return { totalPages: total, pagesMap };
}

/**
 * Evaluate whether a specific audit/ledger item is now RESOLVED given a parsed page (or current baseline + updated rulesKb)!
 */
function checkItemResolvedOnPage(item, pageData, engineRules) {
  if (!pageData) return false;
  const rLim = engineRules.radiusLimits || { minR: 10, maxR: 30 };
  const bLim = engineRules.borderLimits || { minB: 4, maxB: 40, allowedValues: [4, 10, 15, 20, 30, 40] };
  const typo = engineRules.typography || { cnFonts: ['方正兰亭准黑简体'], minCnHeightMm: 5, minEnHeightMm: 4 };
  const catRule = findCategoryRule(pageData.specCategory || item.fullCategory || item.category, pageData.signName || item.signName, engineRules);

  const shortE = (pageData.w && pageData.h) ? Math.min(pageData.w, pageData.h) : 150;
  const { stdR, stdB } = getExpectedRadiusAndBorder(shortE, engineRules);
  const dim = item.checkDim || '';
  const tags = item.tags || [];

  // 1. Font name check (e.g. 112 rows of 方正兰亭准黑_GBK)
  if (dim === '中文字体名称') {
    return pageData.cnFont && typo.cnFonts.includes(pageData.cnFont);
  }
  if (tags.includes('font') && !tags.includes('dim')) {
    const fontOk = !pageData.cnFont || typo.cnFonts.includes(pageData.cnFont);
    const hOk = (!pageData.cnHeight || pageData.cnHeight >= typo.minCnHeightMm) &&
                (!pageData.enHeight || pageData.enHeight >= typo.minEnHeightMm);
    return fontOk && hOk && !pageData.rawText.includes('宋体');
  }

  // 2. Radius checks
  if (dim === '圆角超限') {
    return pageData.r !== null && pageData.r >= rLim.minR && pageData.r <= rLim.maxR;
  }
  if (dim === '圆角档位' || dim === '圆角参数' || (tags.includes('radius') && tags.length === 1)) {
    return pageData.r !== null && pageData.r === stdR && pageData.r >= rLim.minR && pageData.r <= rLim.maxR;
  }

  // 3. Border checks
  if (dim === '白边取值') {
    return pageData.b !== null && bLim.allowedValues.includes(pageData.b);
  }
  if (dim === '白边档位' || dim === '白边参数' || (tags.includes('border') && tags.length === 1)) {
    return pageData.b !== null && pageData.b === stdB && pageData.b >= bLim.minB && pageData.b <= bLim.maxB;
  }

  // 4. Color checks
  if (dim === '主色色值' || dim === '位置标志主色' || dim === '安检标志主色' || (tags.includes('color') && !tags.includes('content'))) {
    if (!catRule) return false;
    const targetHex = (catRule.primaryHex || '').toUpperCase();
    return pageData.hexList.includes(targetHex) && !pageData.rawText.includes('#14377') && !pageData.rawText.includes('#002d72');
  }
  if (dim === '副色(288)色值') {
    const locRule = engineRules.categories.find(c => c.id === 'location');
    return locRule && pageData.hexList.includes(locRule.primaryHex.toUpperCase());
  }
  if (dim === '主色缺失') {
    return pageData.hexList.length > 0 && pageData.rawText.includes('主色');
  }

  // 5. Category & Typo / Content checks
  if (dim === '分类归属' || item.id === 'M-07') {
    return (pageData.specCategory || '').includes('设备') && !(pageData.specCategory || '').includes('安检');
  }
  if (item.id === 'M-08') {
    return (pageData.extRule || '').includes('无障碍') && !(pageData.extRule || '').includes('综合信息');
  }
  if (item.id === 'M-02' || dim === '提示标志使用要求脱字') {
    return pageData.rawText.includes('绿色为唯一主色');
  }
  if (item.id === 'M-06') {
    return !pageData.rawText.includes('紧急情况请勿操作') || pageData.rawText.includes('非紧急情况请勿操作');
  }
  const pageTypos = KNOWN_TYPOS_MAP[item.albumPage];
  if (pageTypos && pageTypos.length) {
    return pageTypos.every(bad => !pageData.rawText.includes(bad));
  }

  return false;
}
