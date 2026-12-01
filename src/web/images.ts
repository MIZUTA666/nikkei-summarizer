// スクリーンショットを Claude に送れる大きさの JPEG に変換する

import type { ArticleImage } from "../prompt";

/** Claude は長辺1568pxを超える画像を縮小するので、送る前にこちらで揃えて通信量を減らす */
const MAX_EDGE = 1568;
/** スマホの画面1枚分くらいの縦横比（幅に対する高さ）。これより大幅に長い画像は分割する */
const SEGMENT_RATIO = 2.2;
const OVERLAP = 0.06;
export const MAX_IMAGES = 20;

async function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // decode 完了後は描画に使えるので URL は解放してよい
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function toJpeg(img: HTMLImageElement, sy: number, sh: number): ArticleImage {
  const sw = img.naturalWidth;
  const scale = Math.min(1, MAX_EDGE / Math.max(sw, sh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  return { mediaType: "image/jpeg", data: dataUrl.slice(dataUrl.indexOf(",") + 1) };
}

/** 1つのファイルを1枚以上の JPEG にする（縦に長いスクロールキャプチャは分割） */
export async function fileToImages(file: File): Promise<ArticleImage[]> {
  const img = await loadImage(file);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const segment = Math.round(w * SEGMENT_RATIO);
  if (h <= segment * 1.2) return [toJpeg(img, 0, h)];

  const step = Math.round(segment * (1 - OVERLAP));
  const parts: ArticleImage[] = [];
  for (let y = 0; y < h; y += step) {
    const sh = Math.min(segment, h - y);
    parts.push(toJpeg(img, y, sh));
    if (y + sh >= h) break;
  }
  return parts;
}
