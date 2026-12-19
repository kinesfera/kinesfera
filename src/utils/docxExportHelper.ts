import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType
} from 'docx';
import {
  ComprehensiveReport,
  FamilyObservationRelationSection,
  GoalAchievementStatus,
  HineEvaluationRecord,
  ProgressChartSeries,
  ProgressMetricRow,
  ProgressReportRecord,
  PsychomotorFamilyReport,
  SPMEvaluationRecord,
  User,
  WorkshopFamilyAreaItem
} from '../types';
import { calculatePatientAge, formatDateDMY } from './ageHelper';
import { CompanyBranding, getCompanyBranding } from './brandingConfig';
import { evaluateCranialMeasurements, formatDecimalES } from './cranialHelper';
import { generateFamilyObservationRelation } from './familyObservationRelationHelper';
import {
  getFamilyAchievements,
  getFamilyComparativeItems,
  getFamilyHomeRecommendations,
  getFamilyNextSteps,
  getFamilyThreeLineSummary
} from './familyReportHelper';
import {
  evaluateHINE,
  explainHineItemScore,
  getHineItemNumericScore,
  resolveHineEvaluations,
  HINE_SECTIONS
} from './hineHelper';
import { sanitizeFamilyLanguage } from './progressReportHelper';
import { resolveClinicalSPMForDisplay } from './spmScoringHelper';
import { getSPMQuestions } from '../data/spmQuestionnaires';

// ============================================================================
// CONSTANTS & LAYOUT TOKENS (Letter 8.5" x 11", Normal 1" / 2.54 cm margins)
// ============================================================================
const PAGE_WIDTH_TWIPS = 12240; // 8.5 in
const PAGE_HEIGHT_TWIPS = 15840; // 11.0 in
const PAGE_MARGIN_TWIPS = 1440; // 1.0 in (~2.54 cm)
const CONTENT_WIDTH_TWIPS = PAGE_WIDTH_TWIPS - PAGE_MARGIN_TWIPS * 2; // 9360 twips

const FONT_FAMILY = 'Calibri';
const BODY_SIZE = 22; // 11 pt
const TABLE_SIZE = 21; // 10.5 pt
const SMALL_SIZE = 19; // 9.5 pt
const HEADING_SIZE = 24; // 12 pt
const TITLE_SIZE = 30; // 15 pt

const COLOR_SLATE_900 = '0F172A';
const COLOR_SLATE_700 = '334155';
const COLOR_SLATE_600 = '475569';
const COLOR_SLATE_500 = '64748B';
const COLOR_CYAN_800 = '0E7490';
const COLOR_CYAN_600 = '0891B2';
const COLOR_BORDER = 'CBD5E1';
const COLOR_BORDER_LIGHT = 'E2E8F0';
const COLOR_BG_HEADER = 'F1F5F9';
const COLOR_BG_SOFT = 'F8FAFC';

// ============================================================================
// FILENAME & DATE HELPERS
// ============================================================================

export function extractIsoDateYMD(dateInput?: string): string {
  const raw = (dateInput || '').trim();
  const isoMatch = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const dmyMatch = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function sanitizeFilenameSegment(name?: string): string {
  const cleaned = (name || 'Usuario')
    .trim()
    .replace(/[/\\?%*:|"<>]/g, '')
    .replace(/\s+/g, '_');
  return cleaned || 'Usuario';
}

export function buildProgressDocxFilename(patientName?: string, createdDate?: string): string {
  const safeName = sanitizeFilenameSegment(patientName);
  const isoDate = extractIsoDateYMD(createdDate);
  return `Informe_Progreso_${safeName}_${isoDate}.docx`;
}

export function buildComprehensiveDocxFilename(patientName?: string, dateGenerated?: string): string {
  const safeName = sanitizeFilenameSegment(patientName);
  const isoDate = extractIsoDateYMD(dateGenerated);
  return `Informe_Evaluacion_${safeName}_${isoDate}.docx`;
}

function cleanText(text?: string | null): string {
  if (!text) return '';
  return sanitizeFamilyLanguage(String(text));
}

// ============================================================================
// PURE-JS VALID PNG ENCODER FALLBACK (for non-DOM test environments)
// ============================================================================

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let s1 = 1;
  let s2 = 0;
  for (let i = 0; i < bytes.length; i++) {
    s1 = (s1 + bytes[i]) % 65521;
    s2 = (s2 + s1) % 65521;
  }
  return ((s2 << 16) | s1) >>> 0;
}

function writeUint32BE(arr: Uint8Array, offset: number, val: number) {
  arr[offset] = (val >>> 24) & 0xff;
  arr[offset + 1] = (val >>> 16) & 0xff;
  arr[offset + 2] = (val >>> 8) & 0xff;
  arr[offset + 3] = val & 0xff;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  writeUint32BE(chunk, 0, data.length);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crcInput = chunk.subarray(4, 8 + data.length);
  writeUint32BE(chunk, 8 + data.length, crc32(crcInput));
  return chunk;
}

function encodeRgbaToPng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const rowStride = width * 4 + 1;
  const rawScanlines = new Uint8Array(rowStride * height);
  for (let y = 0; y < height; y++) {
    const dstOffset = y * rowStride;
    rawScanlines[dstOffset] = 0; // filter type 0
    rawScanlines.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), dstOffset + 1);
  }

  // Wrap raw scanlines in uncompressed zlib stored blocks (max 65535 bytes/block)
  const blocks: Uint8Array[] = [];
  blocks.push(new Uint8Array([0x78, 0x01])); // CMF/FLG zlib header
  let offset = 0;
  while (offset < rawScanlines.length) {
    const chunkLen = Math.min(65535, rawScanlines.length - offset);
    const isFinal = offset + chunkLen >= rawScanlines.length ? 1 : 0;
    const blockHeader = new Uint8Array(5);
    blockHeader[0] = isFinal;
    blockHeader[1] = chunkLen & 0xff;
    blockHeader[2] = (chunkLen >>> 8) & 0xff;
    const nlen = ~chunkLen & 0xffff;
    blockHeader[3] = nlen & 0xff;
    blockHeader[4] = (nlen >>> 8) & 0xff;
    blocks.push(blockHeader);
    blocks.push(rawScanlines.subarray(offset, offset + chunkLen));
    offset += chunkLen;
  }
  const adlerBuf = new Uint8Array(4);
  writeUint32BE(adlerBuf, 0, adler32(rawScanlines));
  blocks.push(adlerBuf);

  const zlibLen = blocks.reduce((acc, b) => acc + b.length, 0);
  const zlibData = new Uint8Array(zlibLen);
  let pos = 0;
  for (const b of blocks) {
    zlibData.set(b, pos);
    pos += b.length;
  }

  const ihdr = new Uint8Array(13);
  writeUint32BE(ihdr, 0, width);
  writeUint32BE(ihdr, 4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = makePngChunk('IHDR', ihdr);
  const idatChunk = makePngChunk('IDAT', zlibData);
  const iendChunk = makePngChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length);
  let outPos = 0;
  for (const part of [signature, ihdrChunk, idatChunk, iendChunk]) {
    out.set(part, outPos);
    outPos += part.length;
  }
  return out;
}

function createSolidBadgePng(width: number, height: number, r: number, g: number, b: number): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const border = x < 2 || y < 2 || x >= width - 2 || y >= height - 2;
      rgba[idx] = border ? 8 : r;
      rgba[idx + 1] = border ? 145 : g;
      rgba[idx + 2] = border ? 178 : b;
      rgba[idx + 3] = 255;
    }
  }
  return encodeRgbaToPng(width, height, rgba);
}

// ============================================================================
// BROWSER CANVAS2D RASTERIZERS (Logo + Charts -> PNG Uint8Array)
// ============================================================================

async function canvasToPngUint8Array(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async blob => {
        if (!blob) {
          reject(new Error('No fue posible rasterizar la imagen en PNG.'));
          return;
        }
        const buf = await blob.arrayBuffer();
        resolve(new Uint8Array(buf));
      },
      'image/png',
      1.0
    );
  });
}

export function getOfficialKinesferaLogoStandaloneSvg(): string {
  const rays = [0, 22.5, 45, 67.5, 90, 112.5, 135, 157.5, 180, 202.5, 225, 247.5, 270, 292.5, 315, 337.5]
    .map(deg => `<rect x="45.5" y="2" width="9" height="12" rx="4.5" transform="rotate(${deg} 50 50)" />`)
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="380" height="120" viewBox="0 0 380 120">
    <rect width="380" height="120" fill="#ffffff" />
    <g transform="translate(12, 10)">
      <g fill="#00A8B5">
        ${rays}
        <circle cx="50" cy="50" r="42" fill="none" stroke="#00A8B5" stroke-width="6" />
      </g>
      <circle cx="50" cy="50" r="38" fill="#ffffff" />
      <g fill="#00A8B5">
        <circle cx="36" cy="34" r="7.5" />
        <path d="M36 43 C31 43 27 47 28 54 L30 65 C30 67 32 68 34 68 L34 81 C34 83 37 83 37 81 L38 68 L40 81 C40 83 43 83 43 81 L43 68 C44 68 45 67 45 65 L46 54 C46 47 42 43 36 43 Z" />
        <path d="M30 46 C24 40 18 35 17 38 C16 41 21 47 27 51 Z" />
        <path d="M42 48 C46 45 49 43 50 45 C51 47 47 51 43 53 Z" />
      </g>
      <g fill="#0284C7">
        <circle cx="64" cy="34" r="7.5" />
        <path d="M64 43 C58 43 54 47 54 54 L55 65 C55 67 57 68 59 68 L59 81 C59 83 62 83 62 81 L63 68 L65 81 C65 83 68 83 68 81 L68 68 C70 68 71 67 71 65 L73 54 C74 47 70 43 64 43 Z" />
        <path d="M58 48 C54 45 51 43 50 45 C49 47 53 51 57 53 Z" />
        <path d="M70 46 C76 40 82 35 83 38 C84 41 79 47 73 51 Z" />
      </g>
    </g>
    <text x="128" y="56" font-family="Arial, Helvetica, sans-serif" font-size="34" font-weight="900" fill="#0F172A">Kinesfera</text>
    <text x="130" y="80" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#475569" letter-spacing="1.4">CREANDO SENTIDO AL JUEGO</text>
  </svg>`;
}

async function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = err => reject(err);
    img.src = src;
  });
}

export async function renderBrandingLogoPng(
  branding: CompanyBranding
): Promise<{ data: Uint8Array; width: number; height: number } | null> {
  if (!branding.showLogo) return null;

  if (typeof document === 'undefined') {
    return {
      data: createSolidBadgePng(190, 60, 0, 168, 181),
      width: 170,
      height: 54
    };
  }

  try {
    if (branding.logoType === 'custom' && branding.customLogoUrl) {
      const img = await loadImageElement(branding.customLogoUrl);
      const maxW = 190;
      const maxH = 68;
      const ratio = Math.min(maxW / Math.max(1, img.width), maxH / Math.max(1, img.height));
      const targetW = Math.max(40, Math.round(img.width * ratio));
      const targetH = Math.max(24, Math.round(img.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = targetW * 2;
      canvas.height = targetH * 2;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(2, 2);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const data = await canvasToPngUint8Array(canvas);
        return { data, width: targetW, height: targetH };
      }
    }
  } catch {
    // Fallback cleanly to official Kinesfera emblem
  }

  try {
    const svg = getOfficialKinesferaLogoStandaloneSvg();
    const svgSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    const img = await loadImageElement(svgSrc);
    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = await canvasToPngUint8Array(canvas);
      return { data, width: 175, height: 55 };
    }
  } catch {
    // Headless/canvas safety fallback
  }

  return {
    data: createSolidBadgePng(190, 60, 0, 168, 181),
    width: 170,
    height: 54
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export async function renderProgressChartToPng(
  series: ProgressChartSeries
): Promise<{ data: Uint8Array; width: number; height: number } | null> {
  const points = series.points || [];
  if (points.length === 0) return null;

  const numericVals: number[] = [];
  points.forEach(p => {
    if (typeof p.initialNumeric === 'number') numericVals.push(p.initialNumeric);
    if (typeof p.previousNumeric === 'number') numericVals.push(p.previousNumeric);
    if (typeof p.currentNumeric === 'number') numericVals.push(p.currentNumeric);
  });
  if (numericVals.length === 0) return null;

  const docDisplayW = 540;
  const docDisplayH = 216;

  if (typeof document === 'undefined') {
    // Deterministic valid PNG raster placeholder for Node/CLI tests
    const w = 540;
    const h = 216;
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const isBorder = x < 2 || y < 2 || x >= w - 2 || y >= h - 2;
        const isAccentBar = x > 60 && x < 140 && y > 55 && y < 170;
        const isCurrBar = x > 160 && x < 240 && y > 40 && y < 170;
        if (isBorder) {
          rgba[idx] = 203;
          rgba[idx + 1] = 213;
          rgba[idx + 2] = 225;
        } else if (isCurrBar) {
          rgba[idx] = 8;
          rgba[idx + 1] = 145;
          rgba[idx + 2] = 178;
        } else if (isAccentBar) {
          rgba[idx] = 148;
          rgba[idx + 1] = 163;
          rgba[idx + 2] = 184;
        } else {
          rgba[idx] = 255;
          rgba[idx + 1] = 255;
          rgba[idx + 2] = 255;
        }
        rgba[idx + 3] = 255;
      }
    }
    return {
      data: encodeRgbaToPng(w, h, rgba),
      width: docDisplayW,
      height: docDisplayH
    };
  }

  const scale = 2;
  const width = 1080;
  const height = 432;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Card background & border
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2 * scale;
  drawRoundedRect(ctx, 4, 4, width - 8, height - 8, 20);
  ctx.stroke();

  // Header & Legend
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 28px Calibri, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(cleanText(series.title), 36, 46);

  // Legend right side
  ctx.textAlign = 'right';
  ctx.font = 'bold 22px Calibri, Arial, sans-serif';
  ctx.fillStyle = '#0E7490';
  ctx.fillText('Actual', width - 40, 44);
  ctx.fillStyle = '#0891B2';
  ctx.fillRect(width - 134, 29, 18, 18);

  ctx.fillStyle = '#64748B';
  ctx.fillText('Inicial', width - 166, 44);
  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(width - 256, 29, 18, 18);

  const rawMin = Math.min(...numericVals);
  const rawMax = Math.max(...numericVals);
  const minVal = series.unit === '%' || series.unit === 'T' ? Math.max(0, Math.floor(rawMin - 5)) : 0;
  const maxVal = Math.max(minVal + 5, Math.ceil(rawMax * 1.15));
  const span = Math.max(1, maxVal - minVal);

  const padL = 88;
  const padR = 44;
  const padT = 82;
  const padB = 76;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const yPos = (v: number) => padT + chartH - ((v - minVal) / span) * chartH;

  // Gridlines
  [0, 0.25, 0.5, 0.75, 1].forEach(frac => {
    const y = padT + chartH * (1 - frac);
    const label = Math.round(minVal + span * frac);
    ctx.save();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(width - padR, y);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#64748B';
    ctx.font = '20px Calibri, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${label}`, padL - 14, y + 6);
  });

  if (series.chartType === 'line') {
    const groupW = chartW / Math.max(1, points.length);

    const drawSeriesLine = (field: 'initialNumeric' | 'currentNumeric', color: string, dashed: boolean, lineW: number) => {
      const coords = points
        .map((pt, i) => {
          const val = pt[field];
          if (typeof val !== 'number') return null;
          return { x: padL + i * groupW + groupW / 2, y: yPos(val) };
        })
        .filter((c): c is { x: number; y: number } => c !== null);

      if (coords.length < 2) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineW;
      if (dashed) ctx.setLineDash([10, 6]);
      ctx.beginPath();
      coords.forEach((c, idx) => {
        if (idx === 0) ctx.moveTo(c.x, c.y);
        else ctx.lineTo(c.x, c.y);
      });
      ctx.stroke();
      ctx.restore();
    };

    drawSeriesLine('initialNumeric', '#94A3B8', true, 5);
    drawSeriesLine('currentNumeric', '#0891B2', false, 6);

    points.forEach((pt, i) => {
      const cx = padL + i * groupW + groupW / 2;
      if (typeof pt.initialNumeric === 'number') {
        const yInit = yPos(pt.initialNumeric);
        ctx.fillStyle = '#94A3B8';
        ctx.beginPath();
        ctx.arc(cx, yInit, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = '#64748B';
        ctx.font = 'bold 20px Calibri, Arial, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(String(pt.initialNumeric), cx - 12, yInit - 14);
      }
      if (typeof pt.currentNumeric === 'number') {
        const yCurr = yPos(pt.currentNumeric);
        ctx.fillStyle = '#0891B2';
        ctx.beginPath();
        ctx.arc(cx, yCurr, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = '#0E7490';
        ctx.font = 'bold 22px Calibri, Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(String(pt.currentNumeric), cx + 12, yCurr - 14);
      }

      ctx.fillStyle = '#334155';
      ctx.font = 'bold 20px Calibri, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(pt.label.length > 18 ? `${pt.label.slice(0, 16)}…` : pt.label, cx, height - 28);
    });
  } else {
    const slotW = chartW / Math.max(1, points.length);
    const barW = Math.min(48, Math.max(20, (slotW - 28) / 2.4));

    points.forEach((pt, i) => {
      const centerX = padL + i * slotW + slotW / 2;
      const barH = (v: number) => Math.max(4, ((v - minVal) / span) * chartH);

      if (typeof pt.initialNumeric === 'number') {
        const h = barH(pt.initialNumeric);
        const xInit = centerX - barW - 4;
        const yInit = padT + chartH - h;
        ctx.fillStyle = '#94A3B8';
        drawRoundedRect(ctx, xInit, yInit, barW, h, 6);
        ctx.fill();

        ctx.fillStyle = '#64748B';
        ctx.font = 'bold 19px Calibri, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(pt.initialNumeric), xInit + barW / 2, yInit - 8);
      }

      if (typeof pt.currentNumeric === 'number') {
        const h = barH(pt.currentNumeric);
        const xCurr = centerX + 4;
        const yCurr = padT + chartH - h;
        ctx.fillStyle = '#0891B2';
        drawRoundedRect(ctx, xCurr, yCurr, barW, h, 6);
        ctx.fill();

        ctx.fillStyle = '#0E7490';
        ctx.font = 'bold 20px Calibri, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(pt.currentNumeric), xCurr + barW / 2, yCurr - 8);
      }

      ctx.fillStyle = '#334155';
      ctx.font = 'bold 19px Calibri, Arial, sans-serif';
      ctx.textAlign = 'center';
      const label = pt.label.length > 16 ? `${pt.label.slice(0, 14)}…` : pt.label;
      ctx.fillText(label, centerX, height - 28);
    });
  }

  const data = await canvasToPngUint8Array(canvas);
  return { data, width: docDisplayW, height: docDisplayH };
}

// ============================================================================
// SHARED DOCX ELEMENT BUILDERS
// ============================================================================

const STANDARD_CELL_MARGINS = {
  top: 90,
  bottom: 90,
  left: 130,
  right: 130
};

const STANDARD_TABLE_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
  left: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
  right: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
  insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER_LIGHT },
  insideVertical: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER_LIGHT }
};

const BORDERLESS_TABLE = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
};

function makeSectionHeading(text: string): Paragraph {
  return new Paragraph({
    keepNext: true,
    spacing: { before: 240, after: 120 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 10, color: COLOR_CYAN_600, space: 3 }
    },
    children: [
      new TextRun({
        text: cleanText(text).toUpperCase(),
        font: FONT_FAMILY,
        size: HEADING_SIZE,
        bold: true,
        color: COLOR_CYAN_800
      })
    ]
  });
}

function makeSubHeading(text: string, colorHex = COLOR_SLATE_900): Paragraph {
  return new Paragraph({
    keepNext: true,
    spacing: { before: 160, after: 80 },
    children: [
      new TextRun({
        text: cleanText(text),
        font: FONT_FAMILY,
        size: BODY_SIZE,
        bold: true,
        color: colorHex
      })
    ]
  });
}

function makeMultilineParagraphs(
  text: string,
  options?: {
    size?: number;
    color?: string;
    bold?: boolean;
    italics?: boolean;
    spacingAfter?: number;
    shadingFill?: string;
    borderColor?: string;
  }
): Paragraph[] {
  const cleaned = cleanText(text) || 'Sin datos';
  const lines = cleaned.split(/\r?\n/).filter((l, idx, arr) => l.trim().length > 0 || arr.length === 1);
  return lines.map((line, idx) => {
    const isLast = idx === lines.length - 1;
    return new Paragraph({
      spacing: {
        before: idx === 0 ? 40 : 20,
        after: isLast ? (options?.spacingAfter ?? 120) : 50,
        line: 276 // 1.15 line spacing
      },
      shading: options?.shadingFill
        ? { type: ShadingType.CLEAR, color: 'auto', fill: options.shadingFill }
        : undefined,
      border: options?.borderColor
        ? {
            left: { style: BorderStyle.SINGLE, size: 16, color: options.borderColor, space: 8 }
          }
        : undefined,
      indent: options?.borderColor ? { left: 120 } : undefined,
      children: [
        new TextRun({
          text: line,
          font: FONT_FAMILY,
          size: options?.size ?? BODY_SIZE,
          color: options?.color ?? COLOR_SLATE_900,
          bold: options?.bold,
          italics: options?.italics
        })
      ]
    });
  });
}

function makeBulletParagraph(labelBold: string | null, text: string): Paragraph {
  const runs: TextRun[] = [
    new TextRun({ text: '• ', font: FONT_FAMILY, size: BODY_SIZE, bold: true, color: COLOR_CYAN_800 })
  ];
  if (labelBold) {
    runs.push(
      new TextRun({
        text: `${cleanText(labelBold)}: `,
        font: FONT_FAMILY,
        size: BODY_SIZE,
        bold: true,
        color: COLOR_SLATE_900
      })
    );
  }
  runs.push(
    new TextRun({
      text: cleanText(text) || 'Sin datos',
      font: FONT_FAMILY,
      size: BODY_SIZE,
      color: COLOR_SLATE_900
    })
  );

  return new Paragraph({
    spacing: { before: 20, after: 70, line: 276 },
    indent: { left: 260, hanging: 160 },
    children: runs
  });
}

function makeCellParagraphs(
  text: string,
  opts?: { bold?: boolean; color?: string; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; size?: number }
): Paragraph[] {
  const cleaned = cleanText(text) || 'Sin datos';
  const lines = cleaned.split(/\r?\n/);
  return lines.map(
    (line, idx) =>
      new Paragraph({
        alignment: opts?.align ?? AlignmentType.LEFT,
        spacing: { before: idx === 0 ? 15 : 10, after: idx === lines.length - 1 ? 15 : 25, line: 250 },
        children: [
          new TextRun({
            text: line,
            font: FONT_FAMILY,
            size: opts?.size ?? TABLE_SIZE,
            bold: opts?.bold,
            color: opts?.color ?? COLOR_SLATE_900
          })
        ]
      })
  );
}

function makeRunningHeader(patientName: string, docSubtitle: string, clinicName: string): Header {
  return new Header({
    children: [
      new Table({
        width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
        columnWidths: [5400, 3960],
        borders: {
          top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          bottom: { style: BorderStyle.SINGLE, size: 6, color: COLOR_CYAN_600 }
        },
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: 5400, type: WidthType.DXA },
                margins: { top: 20, bottom: 60, left: 0, right: 80 },
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: `${cleanText(clinicName)} · ${cleanText(docSubtitle)}`,
                        font: FONT_FAMILY,
                        size: 18,
                        bold: true,
                        color: COLOR_SLATE_600
                      })
                    ]
                  })
                ]
              }),
              new TableCell({
                width: { size: 3960, type: WidthType.DXA },
                margins: { top: 20, bottom: 60, left: 80, right: 0 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({
                        text: 'Usuario/a: ',
                        font: FONT_FAMILY,
                        size: 18,
                        color: COLOR_SLATE_500
                      }),
                      new TextRun({
                        text: cleanText(patientName),
                        font: FONT_FAMILY,
                        size: 18,
                        bold: true,
                        color: COLOR_CYAN_800
                      })
                    ]
                  })
                ]
              })
            ]
          })
        ]
      })
    ]
  });
}

function makeRunningFooter(branding: CompanyBranding): Footer {
  return new Footer({
    children: [
      new Table({
        width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
        columnWidths: [6800, 2560],
        borders: {
          top: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER_LIGHT },
          bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
        },
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: 6800, type: WidthType.DXA },
                margins: { top: 60, bottom: 20, left: 0, right: 80 },
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: `${cleanText(branding.companyName)} · ${cleanText(branding.subtext)}`,
                        font: FONT_FAMILY,
                        size: 17,
                        color: COLOR_SLATE_500
                      })
                    ]
                  })
                ]
              }),
              new TableCell({
                width: { size: 2560, type: WidthType.DXA },
                margins: { top: 60, bottom: 20, left: 80, right: 0 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({ text: 'Página ', font: FONT_FAMILY, size: 17, color: COLOR_SLATE_500 }),
                      new TextRun({ children: [PageNumber.CURRENT], font: FONT_FAMILY, size: 17, bold: true, color: COLOR_SLATE_700 }),
                      new TextRun({ text: ' de ', font: FONT_FAMILY, size: 17, color: COLOR_SLATE_500 }),
                      new TextRun({ children: [PageNumber.TOTAL_PAGES], font: FONT_FAMILY, size: 17, bold: true, color: COLOR_SLATE_700 })
                    ]
                  })
                ]
              })
            ]
          })
        ]
      })
    ]
  });
}

async function buildTopBannerBlock(params: {
  branding: CompanyBranding;
  documentTitle: string;
  documentSubtitle: string;
  emissionDateDMY: string;
  recordNumber?: string;
}): Promise<Array<Paragraph | Table>> {
  const logoPng = await renderBrandingLogoPng(params.branding);
  const blocks: Array<Paragraph | Table> = [];

  const leftCellParagraphs: Paragraph[] = [
    new Paragraph({
      spacing: { before: 0, after: 40 },
      children: [
        new TextRun({
          text: cleanText(params.branding.companyName).toUpperCase(),
          font: FONT_FAMILY,
          size: 24,
          bold: true,
          color: COLOR_SLATE_900
        })
      ]
    }),
    new Paragraph({
      spacing: { before: 0, after: 30 },
      children: [
        new TextRun({
          text: cleanText(params.branding.subtext),
          font: FONT_FAMILY,
          size: SMALL_SIZE,
          color: COLOR_CYAN_800,
          bold: true
        })
      ]
    }),
    new Paragraph({
      spacing: { before: 0, after: 0 },
      children: [
        new TextRun({
          text: `Emisión: ${params.emissionDateDMY}${params.recordNumber ? `  ·  Ficha N°: ${params.recordNumber}` : ''}`,
          font: FONT_FAMILY,
          size: SMALL_SIZE,
          color: COLOR_SLATE_600
        })
      ]
    })
  ];

  const rightCellParagraphs: Paragraph[] = logoPng
    ? [
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [
            new ImageRun({
              type: 'png',
              data: logoPng.data,
              transformation: { width: logoPng.width, height: logoPng.height }
            })
          ]
        })
      ]
    : [
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [
            new TextRun({
              text: cleanText(params.branding.tagline).toUpperCase(),
              font: FONT_FAMILY,
              size: 18,
              bold: true,
              color: COLOR_CYAN_800
            })
          ]
        })
      ];

  blocks.push(
    new Table({
      width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
      columnWidths: [5860, 3500],
      borders: {
        ...BORDERLESS_TABLE,
        bottom: { style: BorderStyle.SINGLE, size: 12, color: COLOR_CYAN_600 }
      },
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 5860, type: WidthType.DXA },
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 40, bottom: 120, left: 0, right: 120 },
              children: leftCellParagraphs
            }),
            new TableCell({
              width: { size: 3500, type: WidthType.DXA },
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 40, bottom: 120, left: 120, right: 0 },
              children: rightCellParagraphs
            })
          ]
        })
      ]
    })
  );

  blocks.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 200, after: 40 },
      keepNext: true,
      children: [
        new TextRun({
          text: cleanText(params.documentTitle),
          font: FONT_FAMILY,
          size: TITLE_SIZE,
          bold: true,
          color: COLOR_SLATE_900
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 180 },
      children: [
        new TextRun({
          text: cleanText(params.documentSubtitle),
          font: FONT_FAMILY,
          size: SMALL_SIZE,
          italics: true,
          color: COLOR_SLATE_600
        })
      ]
    })
  );

  return blocks;
}

function buildSignatureBlock(params: {
  professionalName: string;
  professionalSpecialty: string;
  professionalRegistry: string;
  institution: string;
}): Table {
  return new Table({
    width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths: [4860, 4500],
    borders: BORDERLESS_TABLE,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 4860, type: WidthType.DXA },
            margins: { top: 240, bottom: 40, left: 0, right: 120 },
            children: [new Paragraph({ text: '' })]
          }),
          new TableCell({
            width: { size: 4500, type: WidthType.DXA },
            margins: { top: 240, bottom: 40, left: 120, right: 0 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                border: {
                  top: { style: BorderStyle.SINGLE, size: 10, color: COLOR_SLATE_900, space: 6 }
                },
                spacing: { before: 160, after: 30 },
                children: [
                  new TextRun({
                    text: cleanText(params.professionalName),
                    font: FONT_FAMILY,
                    size: BODY_SIZE,
                    bold: true,
                    color: COLOR_SLATE_900
                  })
                ]
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 20 },
                children: [
                  new TextRun({
                    text: cleanText(params.professionalSpecialty),
                    font: FONT_FAMILY,
                    size: SMALL_SIZE,
                    color: COLOR_SLATE_700
                  })
                ]
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 20 },
                children: [
                  new TextRun({
                    text: cleanText(params.professionalRegistry),
                    font: FONT_FAMILY,
                    size: SMALL_SIZE,
                    bold: true,
                    color: COLOR_SLATE_600
                  })
                ]
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 0 },
                children: [
                  new TextRun({
                    text: `${cleanText(params.institution)} · Creando Sentido Al Juego`,
                    font: FONT_FAMILY,
                    size: SMALL_SIZE,
                    bold: true,
                    color: COLOR_CYAN_800
                  })
                ]
              })
            ]
          })
        ]
      })
    ]
  });
}

function getGoalStatusCellColors(status: GoalAchievementStatus): { fill: string; text: string } {
  switch (status) {
    case 'Logrado':
      return { fill: 'ECFDF5', text: '065F46' };
    case 'En progreso':
      return { fill: 'ECFEFF', text: '155E75' };
    case 'Sin cambios':
      return { fill: 'FFFBEB', text: '92400E' };
    case 'Retroceso':
      return { fill: 'FFF1F2', text: '9F1239' };
    default:
      return { fill: 'F1F5F9', text: '475569' };
  }
}

function getMetricOutcomeCellColors(row: ProgressMetricRow): { fill: string; text: string } {
  if (row.clinicalOutcome === 'mejora') return { fill: 'ECFDF5', text: '065F46' };
  if (row.clinicalOutcome === 'retroceso') return { fill: 'FFF1F2', text: '9F1239' };
  return { fill: 'FFFBEB', text: '92400E' };
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// ============================================================================
// 1. INFORME DE PROGRESO -> NATIVE .DOCX DOCUMENT BUILDER
// ============================================================================

export async function buildProgressReportDocxDocument(
  report: ProgressReportRecord,
  patient?: User
): Promise<{ doc: Document; filename: string }> {
  const branding = getCompanyBranding();
  const emissionDateDMY = formatDateDMY(report.createdDate);
  const birthRaw = report.patientBirthDate || patient?.birthDate;
  const birthDMY = birthRaw ? formatDateDMY(birthRaw) : 'Sin datos';
  const ageInfo = birthRaw ? calculatePatientAge(birthRaw) : null;
  const ageText = ageInfo?.detailedChronologicalAge || ageInfo?.ageText || 'Sin datos';

  const periodStartDisplay =
    report.periodStartDate && report.periodStartDate !== 'Sin datos'
      ? formatDateDMY(report.periodStartDate)
      : 'Sin datos';
  const periodEndDisplay = formatDateDMY(report.periodEndDate || report.createdDate);

  const children: Array<Paragraph | Table> = [];

  // Top institutional banner + title
  const banner = await buildTopBannerBlock({
    branding,
    documentTitle: 'INFORME DE PROGRESO KINÉSICO Y PSICOMOTOR',
    documentSubtitle: 'Seguimiento de Objetivos, Patrones de Sesión y Comparación Antes / Después',
    emissionDateDMY,
    recordNumber: report.medicalRecordNumber || patient?.medicalRecordNumber
  });
  children.push(...banner);

  // --------------------------------------------------------------------------
  // SECCIÓN 1: DATOS DEL USUARIO, PERÍODO ANALIZADO Y SESIONES REALIZADAS
  // --------------------------------------------------------------------------
  children.push(makeSectionHeading('1. Datos del Usuario, Período Analizado y Sesiones Realizadas'));

  const infoRows: TableRow[] = [
    new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          width: { size: 2200, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Usuario/a', { bold: true, color: COLOR_SLATE_700 })
        }),
        new TableCell({
          width: { size: 2600, type: WidthType.DXA },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(report.patientName, { bold: true })
        }),
        new TableCell({
          width: { size: 2100, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('R.U.T.', { bold: true, color: COLOR_SLATE_700 })
        }),
        new TableCell({
          width: { size: 2460, type: WidthType.DXA },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(report.patientRut || 'Sin datos')
        })
      ]
    }),
    new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          width: { size: 2200, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Edad / Nacimiento', { bold: true, color: COLOR_SLATE_700 })
        }),
        new TableCell({
          width: { size: 2600, type: WidthType.DXA },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(`${ageText}\n(${birthDMY})`)
        }),
        new TableCell({
          width: { size: 2100, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Período Analizado', { bold: true, color: COLOR_SLATE_700 })
        }),
        new TableCell({
          width: { size: 2460, type: WidthType.DXA },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(`${periodStartDisplay} al ${periodEndDisplay}`)
        })
      ]
    }),
    new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          width: { size: 2200, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Sesiones y Asistencia', { bold: true, color: COLOR_SLATE_700 })
        }),
        new TableCell({
          width: { size: 2600, type: WidthType.DXA },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(
            `${report.sessionsCompleted} sesión(es) en período · Asistencia: ${report.attendancePercent}%`,
            { bold: true, color: COLOR_CYAN_800 }
          )
        }),
        new TableCell({
          width: { size: 2100, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Total Histórico', { bold: true, color: COLOR_SLATE_700 })
        }),
        new TableCell({
          width: { size: 2460, type: WidthType.DXA },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(
            `${report.totalSessionsAllTime ?? report.sessionsCompleted} sesión(es)${
              report.previousReportDate ? `\nInforme previo: ${formatDateDMY(report.previousReportDate)}` : ''
            }`
          )
        })
      ]
    }),
    new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          width: { size: 2200, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Diagnóstico Registrado', { bold: true, color: COLOR_SLATE_700 })
        }),
        new TableCell({
          width: { size: 7160, type: WidthType.DXA },
          columnSpan: 3,
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(report.diagnosis || 'Sin datos', { bold: true })
        })
      ]
    })
  ];

  children.push(
    new Table({
      width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
      columnWidths: [2200, 2600, 2100, 2460],
      borders: STANDARD_TABLE_BORDERS,
      rows: infoRows
    })
  );

  // --------------------------------------------------------------------------
  // SECCIÓN 2: RESUMEN GENERAL (LENGUAJE SIMPLE)
  // --------------------------------------------------------------------------
  children.push(makeSectionHeading('2. Resumen General (Lenguaje Simple)'));
  children.push(
    ...makeMultilineParagraphs(
      report.narrative.resumenGeneral || 'Sin datos suficientes para elaborar resumen.',
      { shadingFill: COLOR_BG_SOFT, borderColor: COLOR_CYAN_600 }
    )
  );

  // --------------------------------------------------------------------------
  // SECCIÓN 3: AVANCES Y LOGROS (EJEMPLOS DE NOTAS DE SESIÓN)
  // --------------------------------------------------------------------------
  children.push(makeSectionHeading('3. Avances y Logros (Ejemplos Tomados de las Notas de Sesión)'));
  children.push(
    ...makeMultilineParagraphs(report.narrative.logros || 'Sin datos', {
      shadingFill: 'F0FDF4',
      borderColor: '10B981'
    })
  );

  // --------------------------------------------------------------------------
  // SECCIÓN 4: CUMPLIMIENTO DE OBJETIVOS INICIALES Y PATRONES DETECTADOS
  // --------------------------------------------------------------------------
  children.push(makeSectionHeading('4. Cumplimiento de Objetivos Iniciales y Patrones Detectados'));

  if (report.goalAnalyses && report.goalAnalyses.length > 0) {
    const goalHeaderRow = new TableRow({
      cantSplit: true,
      tableHeader: true,
      children: [
        new TableCell({
          width: { size: 2800, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Objetivo y Origen', { bold: true, color: COLOR_SLATE_700 })
        }),
        new TableCell({
          width: { size: 1460, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Estado', { bold: true, color: COLOR_SLATE_700, align: AlignmentType.CENTER })
        }),
        new TableCell({
          width: { size: 2650, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Evidencia en Notas', { bold: true, color: COLOR_SLATE_700 })
        }),
        new TableCell({
          width: { size: 2450, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Qué Falta para Lograrlo', { bold: true, color: COLOR_SLATE_700 })
        })
      ]
    });

    const goalRows = report.goalAnalyses.map((goal, idx) => {
      const colors = getGoalStatusCellColors(goal.status);
      const sessionsNote =
        goal.sessionDatesMatched && goal.sessionDatesMatched.length > 0
          ? `\n(${goal.source} · Sesiones: ${goal.sessionDatesMatched.join(', ')})`
          : `\n(${goal.source})`;

      return new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 2800, type: WidthType.DXA },
            margins: STANDARD_CELL_MARGINS,
            children: [
              ...makeCellParagraphs(`${idx + 1}. ${goal.goalText}`, { bold: true }),
              ...makeCellParagraphs(sessionsNote.trim(), { color: COLOR_SLATE_600, size: SMALL_SIZE })
            ]
          }),
          new TableCell({
            width: { size: 1460, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: colors.fill },
            verticalAlign: VerticalAlign.CENTER,
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs(goal.status, {
              bold: true,
              color: colors.text,
              align: AlignmentType.CENTER
            })
          }),
          new TableCell({
            width: { size: 2650, type: WidthType.DXA },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs(goal.evidenceFromNotes || 'Sin datos')
          }),
          new TableCell({
            width: { size: 2450, type: WidthType.DXA },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs(goal.whatRemains || 'Sin datos')
          })
        ]
      });
    });

    children.push(
      new Table({
        width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
        columnWidths: [2800, 1460, 2650, 2450],
        borders: STANDARD_TABLE_BORDERS,
        rows: [goalHeaderRow, ...goalRows]
      })
    );
  } else {
    children.push(
      ...makeMultilineParagraphs(
        'Sin datos: no se registraron objetivos de intervención en la evaluación inicial ni en el informe inicial de este usuario.',
        { shadingFill: COLOR_BG_SOFT }
      )
    );
  }

  if (report.sessionPatterns) {
    children.push(makeSubHeading('Patrones Detectados en las Notas de Sesión'));
    const p = report.sessionPatterns;
    children.push(
      makeBulletParagraph(
        'Avances sostenidos',
        p.sustainedProgress.length > 0 ? p.sustainedProgress.join(' · ') : 'Sin datos de avances repetidos en el período.'
      ),
      makeBulletParagraph(
        'Estancamientos',
        p.stagnations.length > 0 ? p.stagnations.join(' · ') : 'Sin estancamientos reiterados registrados.'
      ),
      makeBulletParagraph(
        'Retrocesos',
        p.regressions.length > 0 ? p.regressions.join(' · ') : 'Sin retrocesos registrados en notas.'
      ),
      makeBulletParagraph(
        'Áreas / objetivos sin trabajar en sesiones',
        p.unworkedAreas.length > 0
          ? p.unworkedAreas.join(' · ')
          : 'Todas las áreas prioritarias iniciales cuentan con registro en sesión.'
      )
    );
  }

  // --------------------------------------------------------------------------
  // SECCIÓN 5: COMPARACIÓN ANTES Y DESPUÉS (INICIAL | ACTUAL | CAMBIO + GRÁFICOS)
  // --------------------------------------------------------------------------
  children.push(makeSectionHeading('5. Comparación Antes y Después por Área Evaluada (Inicial | Actual | Cambio)'));

  if (report.tables && report.tables.length > 0) {
    const metricHeaderRow = new TableRow({
      cantSplit: true,
      tableHeader: true,
      children: [
        new TableCell({
          width: { size: 4000, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Área / Parámetro Evaluado', { bold: true, color: COLOR_SLATE_700 })
        }),
        new TableCell({
          width: { size: 1700, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Inicial', { bold: true, color: COLOR_SLATE_700, align: AlignmentType.CENTER })
        }),
        new TableCell({
          width: { size: 1700, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Actual', { bold: true, color: COLOR_SLATE_700, align: AlignmentType.CENTER })
        }),
        new TableCell({
          width: { size: 1960, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Cambio', { bold: true, color: COLOR_SLATE_700, align: AlignmentType.CENTER })
        })
      ]
    });

    const metricRows = report.tables.map(row => {
      const outcomeColors = getMetricOutcomeCellColors(row);
      return new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 4000, type: WidthType.DXA },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs(row.metricLabel, { bold: true })
          }),
          new TableCell({
            width: { size: 1700, type: WidthType.DXA },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs(row.initialValue, { align: AlignmentType.CENTER })
          }),
          new TableCell({
            width: { size: 1700, type: WidthType.DXA },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs(row.currentValue, {
              bold: true,
              color: COLOR_CYAN_800,
              align: AlignmentType.CENTER
            })
          }),
          new TableCell({
            width: { size: 1960, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: outcomeColors.fill },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs(row.changeLabel, {
              bold: true,
              color: outcomeColors.text,
              align: AlignmentType.CENTER
            })
          })
        ]
      });
    });

    children.push(
      new Table({
        width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
        columnWidths: [4000, 1700, 1700, 1960],
        borders: STANDARD_TABLE_BORDERS,
        rows: [metricHeaderRow, ...metricRows]
      })
    );
  } else {
    children.push(
      ...makeMultilineParagraphs(
        'Sin datos suficientes en ambos momentos: la tabla «Inicial | Actual | Cambio» muestra mediciones únicamente cuando existen registros tanto de evaluación inicial como de reevaluación actual, sin completar ni inventar cifras.',
        { shadingFill: COLOR_BG_SOFT }
      )
    );
  }

  // Estado transparente por área
  if (report.areaComparisonStatuses && report.areaComparisonStatuses.length > 0) {
    children.push(makeSubHeading('Disponibilidad de Datos por Área Evaluada'));
    const areaRows = report.areaComparisonStatuses.map(
      st =>
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 3200, type: WidthType.DXA },
              shading: {
                type: ShadingType.CLEAR,
                color: 'auto',
                fill: st.comparable ? 'ECFDF5' : COLOR_BG_SOFT
              },
              margins: STANDARD_CELL_MARGINS,
              children: makeCellParagraphs(st.domainLabel, { bold: true })
            }),
            new TableCell({
              width: { size: 6160, type: WidthType.DXA },
              margins: STANDARD_CELL_MARGINS,
              children: makeCellParagraphs(st.detail)
            })
          ]
        })
    );
    children.push(
      new Table({
        width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
        columnWidths: [3200, 6160],
        borders: STANDARD_TABLE_BORDERS,
        rows: areaRows
      })
    );
  }

  // Embedded Charts (max 4, rendered as PNG images + explanation below)
  const chartsToEmbed = (report.charts || []).slice(0, 4);
  if (chartsToEmbed.length > 0) {
    children.push(makeSubHeading('Gráficos de Evolución (Antes vs. Ahora)'));
    for (const chart of chartsToEmbed) {
      const rendered = await renderProgressChartToPng(chart);
      if (!rendered) continue;

      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          keepNext: true,
          spacing: { before: 120, after: 60 },
          children: [
            new ImageRun({
              type: 'png',
              data: rendered.data,
              transformation: {
                width: rendered.width,
                height: rendered.height
              }
            })
          ]
        })
      );

      children.push(
        ...makeMultilineParagraphs(chart.parentExplanation, {
          size: SMALL_SIZE,
          color: COLOR_SLATE_700,
          shadingFill: COLOR_BG_SOFT,
          borderColor: COLOR_CYAN_600,
          spacingAfter: 140
        })
      );
    }
  }

  // --------------------------------------------------------------------------
  // SECCIÓN 6: ASPECTOS QUE REQUIEREN MÁS TRABAJO
  // --------------------------------------------------------------------------
  children.push(makeSectionHeading('6. Aspectos que Requieren Más Trabajo'));
  children.push(
    ...makeMultilineParagraphs(report.narrative.aspectosPorTrabajar || 'Sin datos', {
      shadingFill: 'FFFBEB',
      borderColor: 'F59E0B'
    })
  );

  // --------------------------------------------------------------------------
  // SECCIÓN 7: NUEVOS OBJETIVOS Y AJUSTES AL PLAN PARA EL SIGUIENTE PERÍODO
  // --------------------------------------------------------------------------
  children.push(makeSectionHeading('7. Nuevos Objetivos y Ajustes al Plan para el Siguiente Período'));
  children.push(makeSubHeading('Objetivos propuestos para el próximo período:', COLOR_CYAN_800));
  children.push(
    ...makeMultilineParagraphs(report.narrative.objetivosProximoPeriodo || 'Sin datos', {
      shadingFill: 'ECFEFF',
      borderColor: COLOR_CYAN_600
    })
  );
  children.push(makeSubHeading('Ajustes terapéuticos al plan de intervención:', COLOR_SLATE_900));
  children.push(
    ...makeMultilineParagraphs(report.narrative.ajustesAlPlan || 'Sin datos', {
      shadingFill: COLOR_BG_SOFT,
      borderColor: COLOR_SLATE_500
    })
  );

  // --------------------------------------------------------------------------
  // SECCIÓN 8: RECOMENDACIONES PARA EL HOGAR
  // --------------------------------------------------------------------------
  children.push(makeSectionHeading('8. Recomendaciones para el Hogar'));
  children.push(
    ...makeMultilineParagraphs(report.narrative.recomendacionesHogar || 'Sin datos', {
      shadingFill: COLOR_BG_SOFT,
      borderColor: COLOR_CYAN_600,
      spacingAfter: 200
    })
  );

  // Firma profesional
  children.push(
    buildSignatureBlock({
      professionalName: report.professionalName || 'Aldo Olivares Araya',
      professionalSpecialty: report.professionalSpecialty || 'Kinesiología Pediátrica y Psicomotricidad',
      professionalRegistry: report.professionalRegistry || 'Registro SIS 515956',
      institution: report.institution || branding.companyName
    })
  );

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: FONT_FAMILY,
            size: BODY_SIZE,
            color: COLOR_SLATE_900
          }
        }
      }
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: PAGE_WIDTH_TWIPS,
              height: PAGE_HEIGHT_TWIPS
            },
            margin: {
              top: PAGE_MARGIN_TWIPS,
              right: PAGE_MARGIN_TWIPS,
              bottom: PAGE_MARGIN_TWIPS,
              left: PAGE_MARGIN_TWIPS,
              header: 720,
              footer: 720
            }
          }
        },
        headers: {
          default: makeRunningHeader(
            report.patientName,
            'Informe de Progreso Kinésico y Psicomotor',
            report.institution || branding.companyName
          )
        },
        footers: {
          default: makeRunningFooter(branding)
        },
        children
      }
    ]
  });

  return {
    doc,
    filename: buildProgressDocxFilename(report.patientName, report.createdDate)
  };
}

export async function generateProgressReportDocxBytes(
  report: ProgressReportRecord,
  patient?: User
): Promise<{ bytes: Uint8Array; filename: string }> {
  const { doc, filename } = await buildProgressReportDocxDocument(report, patient);
  const arrayBuf = await Packer.toArrayBuffer(doc);
  return { bytes: new Uint8Array(arrayBuf), filename };
}

export async function downloadProgressReportAsDocx(
  report: ProgressReportRecord,
  patient?: User
): Promise<string> {
  const { doc, filename } = await buildProgressReportDocxDocument(report, patient);
  const blob = await Packer.toBlob(doc);
  triggerBrowserDownload(blob, filename);
  return filename;
}

// ============================================================================
// 2. INFORME FINAL DE EVALUACIÓN KINESIOLÓGICA -> NATIVE .DOCX BUILDER
// ============================================================================

function buildComprehensiveCharts(report: ComprehensiveReport, hineHistory: HineEvaluationRecord[]): ProgressChartSeries[] {
  const charts: ProgressChartSeries[] = [];
  const cranial = report.anamnesis?.cranialMeasurements;
  const evalData = report.evaluations;

  if (cranial && (cranial.d1Mm !== undefined || cranial.d2Mm !== undefined || cranial.differenceMm !== undefined)) {
    const init = evaluateCranialMeasurements(cranial, 'initial');
    const finalC = evaluateCranialMeasurements(cranial, 'final');
    const interC = evaluateCranialMeasurements(cranial, 'intermediate');
    const followDiff = finalC.differenceMm ?? interC.differenceMm ?? init.differenceMm;

    if (init.differenceMm !== null) {
      charts.push({
        id: 'comp_plagio',
        title: 'Asimetría Craneal: Diferencia |D1 - D2| (mm)',
        chartType: 'bar',
        unit: 'mm',
        higherIsBetter: false,
        points: [
          {
            label: 'Diferencia Craneal',
            initialNumeric: Number(init.differenceMm.toFixed(1)),
            currentNumeric: followDiff !== null ? Number(followDiff.toFixed(1)) : Number(init.differenceMm.toFixed(1))
          },
          ...(init.cvaiPercent !== null
            ? [
                {
                  label: 'CVAI (%)',
                  initialNumeric: Number(init.cvaiPercent.toFixed(1)),
                  currentNumeric:
                    (finalC.cvaiPercent ?? interC.cvaiPercent ?? init.cvaiPercent) !== null
                      ? Number(((finalC.cvaiPercent ?? interC.cvaiPercent ?? init.cvaiPercent) as number).toFixed(1))
                      : null
                }
              ]
            : [])
        ],
        parentExplanation:
          'Muestra la diferencia entre diagonales craneales en milímetros y el índice de asimetría CVAI. Valores más bajos indican una forma craneal más simétrica.'
      });
    }

    if (init.cephalicIndex !== null) {
      const currCI = finalC.cephalicIndex ?? interC.cephalicIndex ?? init.cephalicIndex;
      charts.push({
        id: 'comp_ic',
        title: 'Índice Cefálico [(BP / AP) × 100]',
        chartType: 'line',
        unit: '%',
        higherIsBetter: false,
        points: [
          {
            label: 'Evaluación Inicial',
            initialNumeric: Number(init.cephalicIndex.toFixed(1)),
            currentNumeric: Number(init.cephalicIndex.toFixed(1))
          },
          {
            label: 'Control Actual',
            initialNumeric: Number(init.cephalicIndex.toFixed(1)),
            currentNumeric: currCI !== null ? Number(currCI.toFixed(1)) : Number(init.cephalicIndex.toFixed(1))
          }
        ],
        parentExplanation:
          'El rango armónico del Índice Cefálico se ubica entre 75% y 85%. Acercarse a este intervalo refleja mejor proporción entre ancho y largo del cráneo.'
      });
    }
  }

  if (
    cranial &&
    (cranial.cervicalRomLeftDegInitial !== undefined || cranial.cervicalRomRightDegInitial !== undefined)
  ) {
    charts.push({
      id: 'comp_cervical',
      title: 'Movilidad Cervical Activa (Grados de Rotación)',
      chartType: 'bar',
      unit: '°',
      higherIsBetter: true,
      points: [
        {
          label: 'Rotación Derecha',
          initialNumeric: cranial.cervicalRomRightDegInitial ?? null,
          currentNumeric: cranial.cervicalRomRightDegFinal ?? cranial.cervicalRomRightDegInitial ?? null
        },
        {
          label: 'Rotación Izquierda',
          initialNumeric: cranial.cervicalRomLeftDegInitial ?? null,
          currentNumeric: cranial.cervicalRomLeftDegFinal ?? cranial.cervicalRomLeftDegInitial ?? null
        }
      ],
      parentExplanation:
        'Compara cuánto logra girar su cabeza hacia ambos lados. Alcanzar simetría cercana a 80-90° facilita la postura y el desarrollo visual y motor.'
    });
  }

  const resolvedHine = resolveHineEvaluations(hineHistory, evalData?.hineExam, evalData?.evaluationDate);
  const completeHineAsc = [...resolvedHine]
    .filter(rec => evaluateHINE(rec.hine).isComplete)
    .sort((a, b) => (a.evaluationDate || '').localeCompare(b.evaluationDate || ''));
  if (completeHineAsc.length >= 2) {
    const firstHine = evaluateHINE(completeHineAsc[0].hine);
    const firstScore = firstHine.totalScore;
    if (firstScore !== null) {
      charts.push({
        id: 'comp_hine',
        title: 'Evolución Puntaje Global HINE (/78 pts)',
        chartType: 'line',
        unit: 'pts',
        higherIsBetter: true,
        points: completeHineAsc.map(rec => {
          const evalRec = evaluateHINE(rec.hine);
          return {
            label: rec.evaluationDate ? formatDateDMY(rec.evaluationDate) : 'Sin fecha',
            initialNumeric: firstScore,
            currentNumeric: evalRec.totalScore
          };
        }),
        parentExplanation:
          'Resume el puntaje global del Examen Neurológico Infantil de Hammersmith (máximo 78 puntos). Solo incluye evaluaciones completas.'
      });
    }
  }

  if (charts.length < 4) {
    const comp = getFamilyComparativeItems(report);
    if (comp.length > 0) {
      charts.push({
        id: 'comp_bpm',
        title: 'Perfil Psicomotor Comparativo (% de Logro)',
        chartType: 'bar',
        unit: '%',
        higherIsBetter: true,
        points: comp.slice(0, 6).map(item => ({
          label: item.areaName,
          initialNumeric: item.initialScore,
          currentNumeric: item.currentScore
        })),
        parentExplanation:
          'Muestra el porcentaje de desarrollo observado en las habilidades psicomotoras principales.'
      });
    }
  }

  return charts.slice(0, 4);
}

export async function buildComprehensiveReportDocxDocument(
  report: ComprehensiveReport,
  includeContactDetails = false,
  externalSpmEval: SPMEvaluationRecord | null = null,
  hineHistory: HineEvaluationRecord[] = [],
  familyRelationOverride?: FamilyObservationRelationSection,
  selectedHineId?: string
): Promise<{ doc: Document; filename: string }> {
  const branding = getCompanyBranding();
  const { anamnesis, evaluations } = report;
  const cranial = anamnesis?.cranialMeasurements;
  const cranialEval = evaluateCranialMeasurements(cranial, 'initial');
  const interCranial = evaluateCranialMeasurements(cranial, 'intermediate');
  const finalCranial = evaluateCranialMeasurements(cranial, 'final');
  const earlyObs = anamnesis?.earlyInfantObservation;
  const psychomotor = evaluations?.psychomotorObservation;
  const criticalComm = evaluations?.criticalCommunication;
  const resolvedHineList = resolveHineEvaluations(hineHistory, evaluations?.hineExam, evaluations?.evaluationDate);
  const selectedHineRecord =
    (selectedHineId ? resolvedHineList.find(r => r.id === selectedHineId) : undefined) ||
    resolvedHineList[0] ||
    null;
  const hine = selectedHineRecord?.hine;
  const hineSummary = hine ? evaluateHINE(hine) : null;
  const spm = evaluations?.spmSensoryMeasure;
  const bpm = evaluations?.daFonsecaBpm;
  const ageInfo = calculatePatientAge(report.patientBirthDate);
  const isBaby = ageInfo.isUnderTwo || anamnesis?.ageCategory === 'bebe_hasta_18_meses';

  const formattedEmissionDate = formatDateDMY(report.dateGenerated);
  const formattedBirthDate = formatDateDMY(report.patientBirthDate);

  const summary = getFamilyThreeLineSummary(report);
  const achievements = getFamilyAchievements(report);
  const nextSteps = getFamilyNextSteps(report);
  const homeTips = getFamilyHomeRecommendations(report);

  let cleanFunctionalDiagnosis = evaluations?.functionalDiagnosisCIF || report.clinicalSummary || '';
  if (isBaby) {
    cleanFunctionalDiagnosis = cleanFunctionalDiagnosis
      .replace(/y escolares/gi, 'y familiares')
      .replace(/y aula educacional/gi, 'y su entorno familiar')
      .replace(/contexto escolar/gi, 'entorno familiar')
      .replace(/en el hogar y aula/gi, 'en el hogar');
  }

  const children: Array<Paragraph | Table> = [];
  const banner = await buildTopBannerBlock({
    branding,
    documentTitle: 'INFORME DE EVALUACIÓN KINESIOLÓGICA',
    documentSubtitle: 'Creando Sentido Al Juego · Kinesiología Pediátrica · Psicomotricidad',
    emissionDateDMY: formattedEmissionDate,
    recordNumber: report.medicalRecordNumber
  });
  children.push(...banner);

  // Resumen en 3 líneas para la familia
  children.push(makeSubHeading('Resumen del Proceso para la Familia', '166534'));
  children.push(
    makeBulletParagraph('1. ¿Cómo llegó?', summary.arrival),
    makeBulletParagraph('2. ¿Qué se trabajó?', summary.workDone),
    makeBulletParagraph('3. ¿Cómo está hoy?', summary.currentState)
  );

  // 1. Antecedentes Personales
  children.push(makeSectionHeading('1. Identificación del Usuario y Antecedentes Generales'));
  const idRows: TableRow[] = [
    new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          width: { size: 2200, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Nombre del Usuario', { bold: true })
        }),
        new TableCell({
          width: { size: 2600, type: WidthType.DXA },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(report.patientName, { bold: true })
        }),
        new TableCell({
          width: { size: 2100, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('R.U.T.', { bold: true })
        }),
        new TableCell({
          width: { size: 2460, type: WidthType.DXA },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(report.patientRut || 'Sin datos')
        })
      ]
    }),
    new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          width: { size: 2200, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Fecha de Nacimiento / Edad', { bold: true })
        }),
        new TableCell({
          width: { size: 2600, type: WidthType.DXA },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(`${formattedBirthDate}\n(${ageInfo.detailedChronologicalAge || ageInfo.ageText})`)
        }),
        new TableCell({
          width: { size: 2100, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(isBaby ? 'Modalidad de Cuidado' : 'Establecimiento / Nivel', { bold: true })
        }),
        new TableCell({
          width: { size: 2460, type: WidthType.DXA },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(
            isBaby
              ? anamnesis?.schoolOrCenter || 'Cuidado familiar en el hogar'
              : `${anamnesis?.schoolOrCenter || 'No informado'} (${anamnesis?.educationalLevel || '-'})`
          )
        })
      ]
    })
  ];

  if (includeContactDetails) {
    idRows.push(
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 2200, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs('Apoderado / Tutor', { bold: true })
          }),
          new TableCell({
            width: { size: 2600, type: WidthType.DXA },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs(anamnesis?.caregiverName || 'No informado')
          }),
          new TableCell({
            width: { size: 2100, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs('Teléfono Contacto', { bold: true })
          }),
          new TableCell({
            width: { size: 2460, type: WidthType.DXA },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs(anamnesis?.caregiverPhone || 'No informado')
          })
        ]
      }),
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 2200, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs('Dirección', { bold: true })
          }),
          new TableCell({
            width: { size: 2600, type: WidthType.DXA },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs(anamnesis?.caregiverAddress || 'No informada')
          }),
          new TableCell({
            width: { size: 2100, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs('Correo Electrónico', { bold: true })
          }),
          new TableCell({
            width: { size: 2460, type: WidthType.DXA },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs(anamnesis?.caregiverEmail || 'No informado')
          })
        ]
      })
    );
  }

  idRows.push(
    new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          width: { size: 2200, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Motivo de Consulta', { bold: true })
        }),
        new TableCell({
          width: { size: 7160, type: WidthType.DXA },
          columnSpan: 3,
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(anamnesis?.consultationReason || '-', { bold: true })
        })
      ]
    }),
    new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          width: { size: 2200, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Estado Motor Actual', { bold: true })
        }),
        new TableCell({
          width: { size: 7160, type: WidthType.DXA },
          columnSpan: 3,
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(
            anamnesis?.currentMotorStatus || evaluations?.gaitObservation || 'Sin registrar',
            { bold: true }
          )
        })
      ]
    })
  );

  children.push(
    new Table({
      width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
      columnWidths: [2200, 2600, 2100, 2460],
      borders: STANDARD_TABLE_BORDERS,
      rows: idRows
    })
  );

  // 2. Anamnesis Perinatal e Hitos
  children.push(makeSectionHeading('2. Antecedentes Perinatales e Hitos del Desarrollo'));
  const anamPairs: Array<[string, string]> = [
    ['Historia del Embarazo', anamnesis?.pregnancyHistory || 'Embarazo controlado sin complicaciones reportadas'],
    [
      'Edad Gestacional y Parto',
      `EG: ${anamnesis?.gestationalAgeWeeks || '-'} | Tipo: ${anamnesis?.birthType || '-'} | Presentación: ${anamnesis?.birthPresentation || '-'}`
    ],
    [
      'Somatometría Neonatal',
      `Peso: ${anamnesis?.birthWeightGrams || '-'} | Talla: ${anamnesis?.birthLengthCm || '-'} | CC: ${cranial?.headCircumferenceCm ? `${cranial.headCircumferenceCm} cm` : '-'}`
    ],
    ['Score APGAR', `${anamnesis?.apgarScore || '-'} | Complicaciones: ${anamnesis?.neonatalComplications || 'Ninguna'}`],
    ...(isBaby || anamnesis?.hipXrayScreening
      ? [['Radiografía / Ecografía de Caderas', anamnesis?.hipXrayScreening || 'Tamizaje de pelvis / caderas en control pediátrico'] as [string, string]]
      : []),
    ['Control Cefálico / Sedente', `Control cefálico: ${anamnesis?.headControlMonths || '-'} | Sedente autónomo: ${anamnesis?.independentSittingMonths || '-'}`],
    ['Gateo / Bipedestación / Marcha', `Gateo: ${anamnesis?.crawlingMonths || '-'} | De pie: ${anamnesis?.standingMonths || '-'} | Marcha: ${anamnesis?.walkingMonths || '-'}`],
    ['Farmacología / Suplementación', anamnesis?.pharmacology || (isBaby ? 'Vitamina D profiláctica acorde a indicación pediátrica.' : 'Sin fármacos permanentes.')]
  ];

  children.push(
    new Table({
      width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
      columnWidths: [3000, 6360],
      borders: STANDARD_TABLE_BORDERS,
      rows: anamPairs.map(
        ([k, v]) =>
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: 3000, type: WidthType.DXA },
                shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
                margins: STANDARD_CELL_MARGINS,
                children: makeCellParagraphs(k, { bold: true })
              }),
              new TableCell({
                width: { size: 6360, type: WidthType.DXA },
                margins: STANDARD_CELL_MARGINS,
                children: makeCellParagraphs(v)
              })
            ]
          })
      )
    })
  );

  // 3. Craneometría y Evolución (Inicial | Actual | Cambio ▲▼) si aplica
  const hasCranial = Boolean(
    cranial &&
      (cranial.d1Mm !== undefined ||
        cranial.d2Mm !== undefined ||
        cranial.apMm !== undefined ||
        cranial.bpMm !== undefined ||
        cranial.differenceMm !== undefined ||
        cranial.cervicalRomLeftDegInitial !== undefined ||
        cranial.cervicalRomRightDegInitial !== undefined)
  );
  if (hasCranial && cranial) {
    children.push(makeSectionHeading('3. Protocolo Clínico de Asimetrías Craneales y Movilidad Cervical'));
    const cranialRows: TableRow[] = [
      new TableRow({
        cantSplit: true,
        tableHeader: true,
        children: [
          new TableCell({
            width: { size: 3600, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs('Parámetro Craneal / Cervical', { bold: true })
          }),
          new TableCell({
            width: { size: 1800, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs('Inicial', { bold: true, align: AlignmentType.CENTER })
          }),
          new TableCell({
            width: { size: 1800, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs('Actual / Final', { bold: true, align: AlignmentType.CENTER })
          }),
          new TableCell({
            width: { size: 2160, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs('Cambio / Criterio', { bold: true, align: AlignmentType.CENTER })
          })
        ]
      })
    ];

    if (cranialEval.differenceMm !== null) {
      const currDiff = finalCranial.differenceMm ?? interCranial.differenceMm;
      const diffDelta = currDiff !== null ? Number((currDiff - cranialEval.differenceMm).toFixed(1)) : null;
      const changeStr =
        diffDelta === null
          ? cranialEval.plagiocephalySeverity
          : `${diffDelta < 0 ? '▼' : diffDelta > 0 ? '▲' : '='} ${diffDelta > 0 ? '+' : ''}${formatDecimalES(diffDelta, 1)} mm (${
              finalCranial.differenceMm !== null ? finalCranial.plagiocephalySeverity : interCranial.plagiocephalySeverity
            })`;
      const fill = diffDelta === null ? COLOR_BG_SOFT : diffDelta < 0 ? 'ECFDF5' : diffDelta > 0 ? 'FFF1F2' : 'FFFBEB';
      const txtCol = diffDelta === null ? COLOR_SLATE_900 : diffDelta < 0 ? '065F46' : diffDelta > 0 ? '9F1239' : '92400E';

      cranialRows.push(
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 3600, type: WidthType.DXA },
              margins: STANDARD_CELL_MARGINS,
              children: makeCellParagraphs(`Diferencia Craneal |D1 - D2| (D1: ${cranial.d1Mm ?? '-'}mm / D2: ${cranial.d2Mm ?? '-'}mm)`, { bold: true })
            }),
            new TableCell({
              width: { size: 1800, type: WidthType.DXA },
              margins: STANDARD_CELL_MARGINS,
              children: makeCellParagraphs(`${formatDecimalES(cranialEval.differenceMm, 1)} mm`, { align: AlignmentType.CENTER })
            }),
            new TableCell({
              width: { size: 1800, type: WidthType.DXA },
              margins: STANDARD_CELL_MARGINS,
              children: makeCellParagraphs(currDiff !== null ? `${formatDecimalES(currDiff, 1)} mm` : '—', {
                bold: true,
                align: AlignmentType.CENTER
              })
            }),
            new TableCell({
              width: { size: 2160, type: WidthType.DXA },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill },
              margins: STANDARD_CELL_MARGINS,
              children: makeCellParagraphs(changeStr, { bold: true, color: txtCol, align: AlignmentType.CENTER })
            })
          ]
        })
      );
    }

    if (cranialEval.cephalicIndex !== null) {
      const currCI = finalCranial.cephalicIndex ?? interCranial.cephalicIndex;
      const ciDelta = currCI !== null ? Number((currCI - cranialEval.cephalicIndex).toFixed(1)) : null;
      const changeStr =
        ciDelta === null
          ? cranialEval.classification.label
          : `${ciDelta < 0 ? '▼' : ciDelta > 0 ? '▲' : '='} ${ciDelta > 0 ? '+' : ''}${formatDecimalES(ciDelta, 1)}%`;

      cranialRows.push(
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 3600, type: WidthType.DXA },
              margins: STANDARD_CELL_MARGINS,
              children: makeCellParagraphs(`Índice Cefálico (AP: ${cranial.apMm ?? '-'}mm / BP: ${cranial.bpMm ?? '-'}mm)`, { bold: true })
            }),
            new TableCell({
              width: { size: 1800, type: WidthType.DXA },
              margins: STANDARD_CELL_MARGINS,
              children: makeCellParagraphs(`${formatDecimalES(cranialEval.cephalicIndex, 1)}%`, { align: AlignmentType.CENTER })
            }),
            new TableCell({
              width: { size: 1800, type: WidthType.DXA },
              margins: STANDARD_CELL_MARGINS,
              children: makeCellParagraphs(currCI !== null ? `${formatDecimalES(currCI, 1)}%` : '—', {
                bold: true,
                align: AlignmentType.CENTER
              })
            }),
            new TableCell({
              width: { size: 2160, type: WidthType.DXA },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_SOFT },
              margins: STANDARD_CELL_MARGINS,
              children: makeCellParagraphs(changeStr, { bold: true, align: AlignmentType.CENTER })
            })
          ]
        })
      );
    }

    children.push(
      new Table({
        width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
        columnWidths: [3600, 1800, 1800, 2160],
        borders: STANDARD_TABLE_BORDERS,
        rows: cranialRows
      })
    );
  }

  // 4. Evaluaciones Clínicas Aplicadas (HINE, Arnaiz, BPM, SPM-2, Relación Hogar vs Clínica)
  children.push(makeSectionHeading('4. Evaluaciones Clínicas Aplicadas'));

  if (earlyObs) {
    children.push(makeSubHeading('Observación del Primer Momento (Bebés 0-12 Meses)'));
    children.push(
      makeBulletParagraph('Relación con el adulto', earlyObs.adultInteractionProps || '-'),
      makeBulletParagraph('Iniciativa y respuesta', `${earlyObs.childInitiative || '-'} · ${earlyObs.childResponse || '-'}`),
      makeBulletParagraph('Tono y diálogo tónico', earlyObs.posturalAndTonicDevelopment || '-')
    );
  }

  if (hine && hineSummary && hineSummary.hasAnyData) {
    const hineDateLabel = selectedHineRecord?.evaluationDate
      ? ` · Fecha: ${formatDateDMY(selectedHineRecord.evaluationDate)}`
      : '';
    children.push(
      makeSubHeading(
        `Examen Neurológico Infantil de Hammersmith (HINE: ${hineSummary.displayTotal} · ${hineSummary.riskLabel}${hineDateLabel})`
      )
    );
    children.push(
      ...makeMultilineParagraphs(`Significado Clínico: ${hineSummary.clinicalMeaning}`, {
        shadingFill: COLOR_BG_SOFT,
        borderColor: COLOR_CYAN_600
      })
    );
    const hineRows: TableRow[] = HINE_SECTIONS.map(sec => {
      const secSum = hineSummary.sections[sec.key];
      const itemType = sec.key === 'tone' ? 'tone' : sec.key === 'reflexesAndReactions' ? 'reflex' : 'normal';
      const detail = sec.items
        .map(item => `• ${item.label}: ${explainHineItemScore(getHineItemNumericScore(hine, item.key), itemType, item.key)}`)
        .join('\n');
      return new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 3000, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs(`${sec.title}\n(${secSum.displayBadge})`, { bold: true })
          }),
          new TableCell({
            width: { size: 6360, type: WidthType.DXA },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs(detail)
          })
        ]
      });
    });
    children.push(
      new Table({
        width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
        columnWidths: [3000, 6360],
        borders: STANDARD_TABLE_BORDERS,
        rows: hineRows
      })
    );
  }

  if (!isBaby && psychomotor) {
    children.push(makeSubHeading('Observación de Parámetros de Psicomotricidad (Pilar Arnaiz)'));
    children.push(
      makeBulletParagraph('Movimientos y calidad', `${psychomotor.movementsFrequent || '-'} (${psychomotor.movementsQuality || '-'})`),
      makeBulletParagraph('Posturas y tono', `${psychomotor.posturesFrequent || '-'} · Tono: ${psychomotor.toneQuality || '-'}`),
      makeBulletParagraph('Espacio y objetos', `${psychomotor.spaceOccupancy || '-'} · Objetos: ${psychomotor.objectUsage || '-'}`),
      ...(psychomotor.globalSynthesis ? [makeBulletParagraph('Síntesis global', psychomotor.globalSynthesis)] : [])
    );
  }

  if (!isBaby && bpm) {
    children.push(makeSubHeading(`Batería Psicomotora (BPM) de Vítor da Fonseca: ${bpm.totalScore}/28 (${bpm.profileResult})`));
    children.push(
      makeBulletParagraph(
        'Factores psicomotores',
        `Tonicidad ${bpm.tonicityScore}/4 · Equilibrio ${bpm.equilibriumScore}/4 · Lateralidad ${bpm.lateralityScore}/4 · Noción Corporal ${bpm.bodyNotionScore}/4 · Espacio-Tiempo ${bpm.spatialTemporalScore}/4 · Praxia Global ${bpm.globalPraxiaScore}/4 · Praxia Fina ${bpm.finePraxiaScore}/4`
      ),
      ...(bpm.conclusions ? [makeBulletParagraph('Conclusiones BPM', bpm.conclusions)] : [])
    );
  }

  if (!isBaby && criticalComm && (criticalComm.reinforcersAppropriate || criticalComm.askHelpAppropriate || criticalComm.generalObservations)) {
    children.push(makeSubHeading('Complemento Funcional: Habilidades de Comunicación en Sesión'));
    children.push(
      makeBulletParagraph(
        'Habilidades clave',
        `Reforzadores: ${criticalComm.reinforcersAppropriate || '-'} · Pedir ayuda: ${criticalComm.askHelpAppropriate || '-'} · Pedir descansos: ${criticalComm.askBreaksAppropriate || '-'} · Transiciones: ${criticalComm.transitionActivitiesAppropriate || '-'}`
      ),
      ...(criticalComm.generalObservations ? [makeBulletParagraph('Observaciones', criticalComm.generalObservations)] : [])
    );
  }

  // SPM-2
  if (externalSpmEval && externalSpmEval.includeInReport) {
    children.push(makeSubHeading(`Medida de Exploración y Respuesta a Estímulos (${externalSpmEval.formTitle})`));
    const spmKeys = [
      { key: 'vis', label: 'Visión (VIS)' },
      { key: 'hea', label: 'Audición (HEA)' },
      { key: 'tou', label: 'Tacto (TOU)' },
      { key: 'ts', label: 'Gusto y Olfato (T&S)' },
      { key: 'bod', label: 'Conciencia Corporal (BOD)' },
      { key: 'bal', label: 'Equilibrio y Movimiento (BAL)' },
      { key: 'st', label: 'TOTAL ESTÍMULOS (ST)' },
      { key: 'pln', label: 'Planificación e Ideas (PLN)' },
      { key: 'soc', label: 'Participación Social (SOC)' }
    ];
    const spmHeader = new TableRow({
      cantSplit: true,
      tableHeader: true,
      children: [
        new TableCell({
          width: { size: 3600, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Escala', { bold: true })
        }),
        new TableCell({
          width: { size: 1700, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Puntaje Bruto', { bold: true, align: AlignmentType.CENTER })
        }),
        new TableCell({
          width: { size: 1700, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Puntaje T', { bold: true, align: AlignmentType.CENTER })
        }),
        new TableCell({
          width: { size: 2360, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs('Rango Interpretativo', { bold: true, align: AlignmentType.CENTER })
        })
      ]
    });
    const spmRows = spmKeys.map(item => {
      const sc = (externalSpmEval.scales as Record<string, { raw?: number; tScore?: number; range?: string } | null>)[item.key];
      return new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 3600, type: WidthType.DXA },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs(item.label, { bold: item.key === 'st' })
          }),
          new TableCell({
            width: { size: 1700, type: WidthType.DXA },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs(sc?.raw !== undefined ? String(sc.raw) : 'Sin evaluar', { align: AlignmentType.CENTER })
          }),
          new TableCell({
            width: { size: 1700, type: WidthType.DXA },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs(sc?.tScore !== undefined ? `${sc.tScore} T` : 'Sin evaluar', {
              bold: true,
              align: AlignmentType.CENTER
            })
          }),
          new TableCell({
            width: { size: 2360, type: WidthType.DXA },
            margins: STANDARD_CELL_MARGINS,
            children: makeCellParagraphs(sc?.range || 'Sin evaluar', { bold: true, align: AlignmentType.CENTER })
          })
        ]
      });
    });
    children.push(
      new Table({
        width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
        columnWidths: [3600, 1700, 1700, 2360],
        borders: STANDARD_TABLE_BORDERS,
        rows: [spmHeader, ...spmRows]
      })
    );
  } else {
    const spmResolved = resolveClinicalSPMForDisplay({
      spmData: spm,
      ageMonths: ageInfo.totalMonths,
      questionsLookup: getSPMQuestions,
      spmRecords: externalSpmEval ? [externalSpmEval] : undefined
    });
    if (spmResolved.hasData) {
      children.push(makeSubHeading(`Medida de Exploración y Respuesta a Estímulos (SPM-2 · ${spmResolved.formTitle})`));
      const spmRows = (['SOC', 'VIS', 'HEA', 'TOU', 'TS', 'BOD', 'BAL', 'PLA', 'ST'] as const)
        .map(k => {
          const sc = spmResolved.scales[k];
          if (!sc || (sc.tScore === null && sc.raw === null)) return null;
          return new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: 4360, type: WidthType.DXA },
                margins: STANDARD_CELL_MARGINS,
                children: makeCellParagraphs(sc.label, { bold: k === 'ST' })
              }),
              new TableCell({
                width: { size: 2200, type: WidthType.DXA },
                margins: STANDARD_CELL_MARGINS,
                children: makeCellParagraphs(sc.tScore !== null ? `${sc.tScore} T` : `Bruto ${sc.raw}`, {
                  bold: true,
                  align: AlignmentType.CENTER
                })
              }),
              new TableCell({
                width: { size: 2800, type: WidthType.DXA },
                margins: STANDARD_CELL_MARGINS,
                children: makeCellParagraphs(sc.range || 'Sin evaluar', { bold: true, align: AlignmentType.CENTER })
              })
            ]
          });
        })
        .filter((r): r is TableRow => r !== null);

      if (spmRows.length > 0) {
        children.push(
          new Table({
            width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
            columnWidths: [4360, 2200, 2800],
            borders: STANDARD_TABLE_BORDERS,
            rows: spmRows
          })
        );
      }
    }
  }

  // Relación entre informe familiar y observación clínica (editable)
  const rel =
    familyRelationOverride ||
    report.familyObservationRelation ||
    evaluations?.familyObservationRelation ||
    generateFamilyObservationRelation({
      childName: report.patientName,
      birthDate: report.patientBirthDate,
      anamnesis,
      evaluations,
      spmRecords: externalSpmEval ? [externalSpmEval] : undefined
    });

  children.push(
    makeSubHeading(`Relación entre Informe Familiar y Observación Clínica (Estado: ${rel.overallStatus})`)
  );
  const relHeader = new TableRow({
    cantSplit: true,
    tableHeader: true,
    children: [
      new TableCell({
        width: { size: 2100, type: WidthType.DXA },
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
        margins: STANDARD_CELL_MARGINS,
        children: makeCellParagraphs('Área Comparada', { bold: true })
      }),
      new TableCell({
        width: { size: 2800, type: WidthType.DXA },
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
        margins: STANDARD_CELL_MARGINS,
        children: makeCellParagraphs('Informe Familiar (SPM)', { bold: true })
      }),
      new TableCell({
        width: { size: 2900, type: WidthType.DXA },
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
        margins: STANDARD_CELL_MARGINS,
        children: makeCellParagraphs('Observación Clínica', { bold: true })
      }),
      new TableCell({
        width: { size: 1560, type: WidthType.DXA },
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_HEADER },
        margins: STANDARD_CELL_MARGINS,
        children: makeCellParagraphs('Relación', { bold: true, align: AlignmentType.CENTER })
      })
    ]
  });

  const relRows = rel.rows.map(r => {
    const fill = r.status === 'Coincide' ? 'ECFDF5' : r.status === 'Difiere' ? 'FFFBEB' : COLOR_BG_SOFT;
    const textCol = r.status === 'Coincide' ? '065F46' : r.status === 'Difiere' ? '92400E' : COLOR_SLATE_600;
    return new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          width: { size: 2100, type: WidthType.DXA },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(r.area, { bold: true })
        }),
        new TableCell({
          width: { size: 2800, type: WidthType.DXA },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(r.familyReportSummary)
        }),
        new TableCell({
          width: { size: 2900, type: WidthType.DXA },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(r.clinicalObservationSummary)
        }),
        new TableCell({
          width: { size: 1560, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill },
          margins: STANDARD_CELL_MARGINS,
          children: makeCellParagraphs(r.status, { bold: true, color: textCol, align: AlignmentType.CENTER })
        })
      ]
    });
  });

  children.push(
    new Table({
      width: { size: CONTENT_WIDTH_TWIPS, type: WidthType.DXA },
      columnWidths: [2100, 2800, 2900, 1560],
      borders: STANDARD_TABLE_BORDERS,
      rows: [relHeader, ...relRows]
    })
  );

  children.push(
    ...makeMultilineParagraphs(
      `Explicación para la familia: ${rel.plainLanguageExplanation}\nSíntesis para la intervención: ${rel.interventionSynthesis}`,
      { shadingFill: COLOR_BG_SOFT, borderColor: COLOR_CYAN_600 }
    )
  );

  // 5. Gráficos de Progreso y Simetría (máx. 4 PNG embebidos)
  const compCharts = buildComprehensiveCharts(report, hineHistory);
  if (compCharts.length > 0) {
    children.push(makeSectionHeading('5. Gráficos de Progreso y Simetría'));
    for (const ch of compCharts) {
      const rendered = await renderProgressChartToPng(ch);
      if (!rendered) continue;
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          keepNext: true,
          spacing: { before: 100, after: 60 },
          children: [
            new ImageRun({
              type: 'png',
              data: rendered.data,
              transformation: { width: rendered.width, height: rendered.height }
            })
          ]
        }),
        ...makeMultilineParagraphs(ch.parentExplanation, {
          size: SMALL_SIZE,
          color: COLOR_SLATE_700,
          shadingFill: COLOR_BG_SOFT,
          borderColor: COLOR_CYAN_600
        })
      );
    }
  }

  // 6. Síntesis Diagnóstica (CIF) y Objetivos
  children.push(makeSectionHeading('6. Síntesis Diagnóstica Kinésica (C.I.F.) y Objetivos Terapéuticos'));
  children.push(
    ...makeMultilineParagraphs(cleanFunctionalDiagnosis || 'Sin diagnóstico funcional registrado.', {
      shadingFill: COLOR_BG_SOFT,
      borderColor: COLOR_CYAN_600
    })
  );
  if (evaluations?.therapeuticGoalsShortTerm) {
    children.push(makeSubHeading('Objetivos Terapéuticos a Corto Plazo:', COLOR_CYAN_800));
    children.push(...makeMultilineParagraphs(evaluations.therapeuticGoalsShortTerm));
  }
  if (evaluations?.therapeuticGoalsLongTerm) {
    children.push(makeSubHeading('Objetivos Terapéuticos a Largo Plazo:', COLOR_CYAN_800));
    children.push(...makeMultilineParagraphs(evaluations.therapeuticGoalsLongTerm));
  }

  // 7. Logros, Próximos Pasos y Plan de Tratamiento
  children.push(
    makeSectionHeading(
      `7. Plan de Intervención y Recomendaciones ${ageInfo.isOlderThanThree ? 'al Hogar / Escuela' : 'al Hogar y Familia'}`
    )
  );
  children.push(
    ...makeMultilineParagraphs(evaluations?.treatmentPlan || report.planAndFollowUp || 'Plan kinésico psicomotor individualizado.')
  );

  if (achievements.length > 0) {
    children.push(makeSubHeading('Fortalezas y Logros Observados:'));
    achievements.forEach(a => children.push(makeBulletParagraph(null, a)));
  }

  if (nextSteps.length > 0) {
    children.push(makeSubHeading('Próximos Pasos en Terapia:'));
    nextSteps.forEach(s => children.push(makeBulletParagraph(null, s)));
  }

  children.push(makeSubHeading('Recomendaciones Específicas para el Hogar (Máx. 5):'));
  homeTips.slice(0, 5).forEach((tip, i) => {
    children.push(makeBulletParagraph(`${i + 1}. ${tip.title}`, tip.desc));
  });

  if (ageInfo.isOlderThanThree) {
    children.push(makeSubHeading('Recomendaciones para Jardín Infantil / Escuela / Aula PIE:'));
    children.push(
      ...makeMultilineParagraphs(
        evaluations?.schoolRecommendations || 'Pautas de adecuación postural y pausas activas de psicomotricidad para el aula.',
        { shadingFill: 'EFF6FF', borderColor: '3B82F6' }
      )
    );
  }

  // Firma profesional
  children.push(
    buildSignatureBlock({
      professionalName: report.professionalName || 'Aldo Olivares Araya',
      professionalSpecialty: report.professionalSpecialty || 'Kinesiología Pediátrica y Psicomotricidad',
      professionalRegistry: 'Registro SIS 515956',
      institution: report.institution || branding.companyName
    })
  );

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: FONT_FAMILY,
            size: BODY_SIZE,
            color: COLOR_SLATE_900
          }
        }
      }
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: PAGE_WIDTH_TWIPS,
              height: PAGE_HEIGHT_TWIPS
            },
            margin: {
              top: PAGE_MARGIN_TWIPS,
              right: PAGE_MARGIN_TWIPS,
              bottom: PAGE_MARGIN_TWIPS,
              left: PAGE_MARGIN_TWIPS,
              header: 720,
              footer: 720
            }
          }
        },
        headers: {
          default: makeRunningHeader(
            report.patientName,
            'Informe de Evaluación Kinesiológica',
            report.institution || branding.companyName
          )
        },
        footers: {
          default: makeRunningFooter(branding)
        },
        children
      }
    ]
  });

  return {
    doc,
    filename: buildComprehensiveDocxFilename(report.patientName, report.dateGenerated)
  };
}

export async function generateComprehensiveReportDocxBytes(
  report: ComprehensiveReport,
  includeContactDetails = false,
  externalSpmEval: SPMEvaluationRecord | null = null,
  hineHistory: HineEvaluationRecord[] = [],
  familyRelationOverride?: FamilyObservationRelationSection
): Promise<{ bytes: Uint8Array; filename: string }> {
  const { doc, filename } = await buildComprehensiveReportDocxDocument(
    report,
    includeContactDetails,
    externalSpmEval,
    hineHistory,
    familyRelationOverride
  );
  const arrayBuf = await Packer.toArrayBuffer(doc);
  return { bytes: new Uint8Array(arrayBuf), filename };
}

export async function downloadComprehensiveReportAsDocx(
  report: ComprehensiveReport,
  includeContactDetails = false,
  externalSpmEval: SPMEvaluationRecord | null = null,
  hineHistory: HineEvaluationRecord[] = [],
  familyRelationOverride?: FamilyObservationRelationSection,
  selectedHineId?: string
): Promise<string> {
  const { doc, filename } = await buildComprehensiveReportDocxDocument(
    report,
    includeContactDetails,
    externalSpmEval,
    hineHistory,
    familyRelationOverride,
    selectedHineId
  );
  const blob = await Packer.toBlob(doc);
  triggerBrowserDownload(blob, filename);
  return filename;
}

// ============================================================================
// TALLERES DE PSICOMOTRICIDAD: INFORME BREVE PARA FAMILIAS (1 PÁGINA .DOCX)
// ============================================================================

export function buildWorkshopFamilyDocxFilename(childName?: string, reportDate?: string): string {
  const safeName = sanitizeFilenameSegment(childName);
  const isoDate = extractIsoDateYMD(reportDate);
  return `Informe_Familia_Taller_${safeName}_${isoDate}.docx`;
}

export async function renderWorkshopFamilyChartToPng(
  scores: WorkshopFamilyAreaItem[],
  chartType: 'bar' | 'radar' = 'bar'
): Promise<{ data: Uint8Array; width: number; height: number } | null> {
  if (!scores || scores.length === 0) return null;

  const docDisplayW = 460;
  const docDisplayH = 190;

  if (typeof document === 'undefined') {
    // Deterministic valid PNG raster placeholder for Node/CLI verification
    const w = 460;
    const h = 190;
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const border = x < 2 || y < 2 || x >= w - 2 || y >= h - 2;
        const isBar = y > 22 && y < h - 22 && x > 140 && x < 390 && (y % 22) < 12;
        if (border) {
          rgba[idx] = 203;
          rgba[idx + 1] = 213;
          rgba[idx + 2] = 225;
        } else if (isBar) {
          rgba[idx] = 8;
          rgba[idx + 1] = 145;
          rgba[idx + 2] = 178;
        } else {
          rgba[idx] = 255;
          rgba[idx + 1] = 255;
          rgba[idx + 2] = 255;
        }
        rgba[idx + 3] = 255;
      }
    }
    return {
      data: encodeRgbaToPng(w, h, rgba),
      width: docDisplayW,
      height: docDisplayH
    };
  }

  const width = 920;
  const height = 380;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 4, 4, width - 8, height - 8, 16);
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 24px Calibri, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Perfil de las 7 Áreas Psicomotrices (Escala 1 a 4)', 28, 38);

  if (chartType === 'radar' && scores.length >= 3) {
    const cx = width / 2;
    const cy = 210;
    const maxR = 115;
    const n = scores.length;

    [1, 2, 3, 4].forEach(lv => {
      const r = (lv / 4) * maxR;
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      scores.forEach((_, i) => {
        const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
        const px = cx + r * Math.cos(ang);
        const py = cy + r * Math.sin(ang);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.stroke();
    });

    ctx.fillStyle = 'rgba(8, 145, 178, 0.24)';
    ctx.strokeStyle = '#0891B2';
    ctx.lineWidth = 4;
    ctx.beginPath();
    scores.forEach((item, i) => {
      const val = Math.max(0.4, item.score || 0);
      const r = (val / 4) * maxR;
      const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
      const px = cx + r * Math.cos(ang);
      const py = cy + r * Math.sin(ang);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.font = 'bold 18px Calibri, Arial, sans-serif';
    ctx.fillStyle = '#334155';
    scores.forEach((item, i) => {
      const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
      const lx = cx + (maxR + 36) * Math.cos(ang);
      const ly = cy + (maxR + 22) * Math.sin(ang);
      ctx.textAlign = Math.cos(ang) > 0.2 ? 'left' : Math.cos(ang) < -0.2 ? 'right' : 'center';
      ctx.fillText(`${item.label} (${item.score || '-'}/4)`, lx, ly);
    });
  } else {
    const startY = 66;
    const rowH = 42;
    const trackX = 330;
    const trackW = 490;

    scores.forEach((item, idx) => {
      const y = startY + idx * rowH;
      ctx.fillStyle = '#1E293B';
      ctx.font = 'bold 19px Calibri, Arial, sans-serif';
      ctx.textAlign = 'left';
      const lbl = item.label.length > 26 ? `${item.label.slice(0, 24)}…` : item.label;
      ctx.fillText(lbl, 28, y + 20);

      ctx.fillStyle = '#F1F5F9';
      drawRoundedRect(ctx, trackX, y + 4, trackW, 22, 8);
      ctx.fill();

      const fillW = Math.max(16, ((item.score || 0) / 4) * trackW);
      ctx.fillStyle =
        item.trafficLight === 'verde' ? '#10B981' : item.trafficLight === 'amarillo' ? '#F59E0B' : '#EF4444';
      drawRoundedRect(ctx, trackX, y + 4, fillW, 22, 8);
      ctx.fill();

      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 20px Calibri, Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${item.score || '-'}/4`, trackX + trackW + 16, y + 21);
    });
  }

  const data = await canvasToPngUint8Array(canvas);
  return { data, width: docDisplayW, height: docDisplayH };
}

export async function buildWorkshopFamilyReportDocxDocument(
  report: PsychomotorFamilyReport
): Promise<{ doc: Document; filename: string }> {
  const branding = getCompanyBranding();
  const emissionDateDMY = formatDateDMY(report.reportDate);
  const compactMargin = 900; // ~1.6 cm para conservar formato compacto de 1 página carta
  const compactContentW = PAGE_WIDTH_TWIPS - compactMargin * 2; // 10440 twips

  const logoPng = await renderBrandingLogoPng(branding);
  const chartPng = await renderWorkshopFamilyChartToPng(
    report.areaChartScores || [],
    report.preferredChartType || 'bar'
  );

  const children: Array<Paragraph | Table> = [];

  // Banner Compacto con Logo Kinesfera
  children.push(
    new Table({
      width: { size: compactContentW, type: WidthType.DXA },
      columnWidths: [6940, 3500],
      borders: {
        ...BORDERLESS_TABLE,
        bottom: { style: BorderStyle.SINGLE, size: 12, color: COLOR_CYAN_600 }
      },
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 6940, type: WidthType.DXA },
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 20, bottom: 70, left: 0, right: 100 },
              children: [
                new Paragraph({
                  spacing: { before: 0, after: 20 },
                  children: [
                    new TextRun({
                      text: `${cleanText(branding.companyName).toUpperCase()} · TALLERES DE PSICOMOTRICIDAD`,
                      font: FONT_FAMILY,
                      size: 21,
                      bold: true,
                      color: COLOR_CYAN_800
                    })
                  ]
                }),
                new Paragraph({
                  spacing: { before: 0, after: 20 },
                  children: [
                    new TextRun({
                      text: 'INFORME BREVE PARA FAMILIAS',
                      font: FONT_FAMILY,
                      size: 28,
                      bold: true,
                      color: COLOR_SLATE_900
                    })
                  ]
                }),
                new Paragraph({
                  spacing: { before: 0, after: 0 },
                  children: [
                    new TextRun({
                      text: `Fecha de emisión: ${emissionDateDMY}  ·  ${cleanText(report.workshopName)}`,
                      font: FONT_FAMILY,
                      size: SMALL_SIZE,
                      color: COLOR_SLATE_600
                    })
                  ]
                })
              ]
            }),
            new TableCell({
              width: { size: 3500, type: WidthType.DXA },
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 20, bottom: 70, left: 100, right: 0 },
              children: logoPng
                ? [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      children: [
                        new ImageRun({
                          type: 'png',
                          data: logoPng.data,
                          transformation: { width: Math.round(logoPng.width * 0.85), height: Math.round(logoPng.height * 0.85) }
                        })
                      ]
                    })
                  ]
                : []
            })
          ]
        })
      ]
    })
  );

  // Datos del niño y del taller (tabla compacta)
  children.push(
    new Table({
      width: { size: compactContentW, type: WidthType.DXA },
      columnWidths: [5220, 5220],
      borders: STANDARD_TABLE_BORDERS,
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 5220, type: WidthType.DXA },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_SOFT },
              margins: { top: 60, bottom: 60, left: 110, right: 110 },
              children: [
                new Paragraph({
                  spacing: { before: 0, after: 20 },
                  children: [
                    new TextRun({ text: 'Participante: ', font: FONT_FAMILY, size: 20, bold: true, color: COLOR_SLATE_600 }),
                    new TextRun({ text: cleanText(report.childName), font: FONT_FAMILY, size: 21, bold: true, color: COLOR_SLATE_900 })
                  ]
                }),
                new Paragraph({
                  spacing: { before: 0, after: 0 },
                  children: [
                    new TextRun({ text: 'Edad: ', font: FONT_FAMILY, size: 20, bold: true, color: COLOR_SLATE_600 }),
                    new TextRun({ text: cleanText(report.chronologicalAgeText), font: FONT_FAMILY, size: 20, color: COLOR_SLATE_900 })
                  ]
                })
              ]
            }),
            new TableCell({
              width: { size: 5220, type: WidthType.DXA },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLOR_BG_SOFT },
              margins: { top: 60, bottom: 60, left: 110, right: 110 },
              children: [
                new Paragraph({
                  spacing: { before: 0, after: 20 },
                  children: [
                    new TextRun({ text: 'Horario: ', font: FONT_FAMILY, size: 20, bold: true, color: COLOR_SLATE_600 }),
                    new TextRun({ text: cleanText(report.workshopSchedule), font: FONT_FAMILY, size: 20, color: COLOR_SLATE_900 })
                  ]
                }),
                new Paragraph({
                  spacing: { before: 0, after: 0 },
                  children: [
                    new TextRun({ text: 'Lugar: ', font: FONT_FAMILY, size: 20, bold: true, color: COLOR_SLATE_600 }),
                    new TextRun({ text: cleanText(report.workshopLocation), font: FONT_FAMILY, size: 20, color: COLOR_SLATE_900 })
                  ]
                })
              ]
            })
          ]
        })
      ]
    })
  );

  // Lo que observamos
  children.push(
    new Paragraph({
      keepNext: true,
      spacing: { before: 120, after: 50 },
      children: [
        new TextRun({ text: 'LO QUE OBSERVAMOS', font: FONT_FAMILY, size: 22, bold: true, color: COLOR_CYAN_800 })
      ]
    }),
    ...makeMultilineParagraphs(report.loQueObservamos, {
      size: 21,
      spacingAfter: 80,
      shadingFill: 'F0FDFA',
      borderColor: COLOR_CYAN_600
    })
  );

  // Fortalezas y Áreas a potenciar en tabla de 2 columnas (cantSplit)
  const fortalezasCellParas: Paragraph[] = [
    new Paragraph({
      spacing: { before: 0, after: 50 },
      children: [new TextRun({ text: 'FORTALEZAS DEL NIÑO', font: FONT_FAMILY, size: 21, bold: true, color: '065F46' })]
    }),
    ...(report.fortalezas || []).slice(0, 3).map(
      f =>
        new Paragraph({
          spacing: { before: 10, after: 40, line: 245 },
          indent: { left: 180, hanging: 120 },
          children: [
            new TextRun({ text: '• ', font: FONT_FAMILY, size: 20, bold: true, color: '059669' }),
            new TextRun({ text: cleanText(f), font: FONT_FAMILY, size: 20, color: COLOR_SLATE_900 })
          ]
        })
    )
  ];

  const areasCellParas: Paragraph[] = [
    new Paragraph({
      spacing: { before: 0, after: 50 },
      children: [new TextRun({ text: 'ÁREAS A POTENCIAR (SEMÁFORO)', font: FONT_FAMILY, size: 21, bold: true, color: COLOR_CYAN_800 })]
    }),
    ...(report.areasAPotenciar || []).slice(0, 3).map(a => {
      const badgeColor = a.trafficLight === 'verde' ? '065F46' : a.trafficLight === 'amarillo' ? '92400E' : '991B1B';
      const dot = a.trafficLight === 'verde' ? '● ' : a.trafficLight === 'amarillo' ? '▲ ' : '■ ';
      return new Paragraph({
        spacing: { before: 10, after: 45, line: 245 },
        children: [
          new TextRun({ text: dot, font: FONT_FAMILY, size: 20, bold: true, color: badgeColor }),
          new TextRun({ text: `${cleanText(a.label)} (${cleanText(a.levelLabel)})`, font: FONT_FAMILY, size: 20, bold: true, color: badgeColor }),
          ...(a.note
            ? [new TextRun({ text: ` — ${cleanText(a.note)}`, font: FONT_FAMILY, size: 19, color: COLOR_SLATE_700 })]
            : [])
        ]
      });
    })
  ];

  children.push(
    new Table({
      width: { size: compactContentW, type: WidthType.DXA },
      columnWidths: [5220, 5220],
      borders: STANDARD_TABLE_BORDERS,
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 5220, type: WidthType.DXA },
              margins: { top: 70, bottom: 70, left: 110, right: 110 },
              children: fortalezasCellParas
            }),
            new TableCell({
              width: { size: 5220, type: WidthType.DXA },
              margins: { top: 70, bottom: 70, left: 110, right: 110 },
              children: areasCellParas
            })
          ]
        })
      ]
    })
  );

  // Gráfico PNG de las 7 áreas + explicación breve
  if (chartPng) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        keepNext: true,
        spacing: { before: 100, after: 30 },
        children: [
          new ImageRun({
            type: 'png',
            data: chartPng.data,
            transformation: { width: Math.round(chartPng.width * 0.9), height: Math.round(chartPng.height * 0.9) }
          })
        ]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 80 },
        children: [
          new TextRun({
            text: cleanText(report.chartExplanation),
            font: FONT_FAMILY,
            size: 18,
            italics: true,
            color: COLOR_SLATE_600
          })
        ]
      })
    );
  }

  // Objetivos y Recomendaciones para el hogar (máx 3) en 2 columnas
  const goalsParas: Paragraph[] = [
    new Paragraph({
      spacing: { before: 0, after: 45 },
      children: [new TextRun({ text: 'OBJETIVOS DEL TALLER PARA ESTE NIÑO', font: FONT_FAMILY, size: 21, bold: true, color: COLOR_CYAN_800 })]
    }),
    ...(report.objetivosTaller || []).map(
      o =>
        new Paragraph({
          spacing: { before: 10, after: 35, line: 240 },
          indent: { left: 180, hanging: 120 },
          children: [
            new TextRun({ text: '• ', font: FONT_FAMILY, size: 20, bold: true, color: COLOR_CYAN_800 }),
            new TextRun({ text: cleanText(o), font: FONT_FAMILY, size: 20, color: COLOR_SLATE_900 })
          ]
        })
    )
  ];

  const homeParas: Paragraph[] = [
    new Paragraph({
      spacing: { before: 0, after: 45 },
      children: [new TextRun({ text: 'RECOMENDACIONES PARA EL HOGAR (MÁX. 3)', font: FONT_FAMILY, size: 21, bold: true, color: '065F46' })]
    }),
    ...(report.recomendacionesHogar || []).slice(0, 3).map(
      (r, idx) =>
        new Paragraph({
          spacing: { before: 10, after: 35, line: 240 },
          indent: { left: 200, hanging: 150 },
          children: [
            new TextRun({ text: `${idx + 1}. `, font: FONT_FAMILY, size: 20, bold: true, color: '059669' }),
            new TextRun({ text: cleanText(r), font: FONT_FAMILY, size: 20, color: COLOR_SLATE_900 })
          ]
        })
    )
  ];

  children.push(
    new Table({
      width: { size: compactContentW, type: WidthType.DXA },
      columnWidths: [5220, 5220],
      borders: STANDARD_TABLE_BORDERS,
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 5220, type: WidthType.DXA },
              margins: { top: 70, bottom: 70, left: 110, right: 110 },
              children: goalsParas
            }),
            new TableCell({
              width: { size: 5220, type: WidthType.DXA },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'ECFDF5' },
              margins: { top: 70, bottom: 70, left: 110, right: 110 },
              children: homeParas
            })
          ]
        })
      ]
    })
  );

  // Firma profesional compacta
  children.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 140, after: 20 },
      children: [
        new TextRun({
          text: cleanText(report.professionalName || 'Aldo Olivares Araya'),
          font: FONT_FAMILY,
          size: 21,
          bold: true,
          color: COLOR_SLATE_900
        }),
        new TextRun({
          text: `  ·  ${cleanText(report.professionalSpecialty || 'Kinesiología Pediátrica y Psicomotricidad')}  ·  ${cleanText(report.professionalRegistry || 'Registro SIS 515956')}`,
          font: FONT_FAMILY,
          size: 19,
          color: COLOR_SLATE_600
        })
      ]
    })
  );

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: FONT_FAMILY,
            size: BODY_SIZE,
            color: COLOR_SLATE_900
          }
        }
      }
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: PAGE_WIDTH_TWIPS,
              height: PAGE_HEIGHT_TWIPS
            },
            margin: {
              top: compactMargin,
              right: compactMargin,
              bottom: compactMargin,
              left: compactMargin,
              header: 500,
              footer: 500
            }
          }
        },
        headers: {
          default: makeRunningHeader(
            report.childName,
            'Informe Breve para Familias · Taller de Psicomotricidad',
            branding.companyName
          )
        },
        footers: {
          default: makeRunningFooter(branding)
        },
        children
      }
    ]
  });

  return {
    doc,
    filename: buildWorkshopFamilyDocxFilename(report.childName, report.reportDate)
  };
}

export async function generateWorkshopFamilyReportDocxBytes(
  report: PsychomotorFamilyReport
): Promise<{ bytes: Uint8Array; filename: string }> {
  const { doc, filename } = await buildWorkshopFamilyReportDocxDocument(report);
  const arrayBuf = await Packer.toArrayBuffer(doc);
  return { bytes: new Uint8Array(arrayBuf), filename };
}

export async function downloadWorkshopFamilyReportAsDocx(
  report: PsychomotorFamilyReport
): Promise<string> {
  const { doc, filename } = await buildWorkshopFamilyReportDocxDocument(report);
  const blob = await Packer.toBlob(doc);
  triggerBrowserDownload(blob, filename);
  return filename;
}
