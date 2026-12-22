import React, { useEffect, useRef, useState } from 'react';
import {
  applyWhiteBackgroundKey,
  computePaperImagePlacement,
} from '../studio/paperImage';
import type { MagicSettings } from '../studio/types';

const PREVIEW_W = 448; // 14:9 at 2x of the displayed size
const PREVIEW_H = 288;

interface PaperImagePreviewProps {
  magic: MagicSettings;
}

/**
 * Small 14:9 preview of the custom paper image on the sheet: placement, size and the
 * transparent / removed-background areas (checkerboard = no paper). Uses the same placement
 * and white-key functions as the 3D paper.
 */
export const PaperImagePreview: React.FC<PaperImagePreviewProps> = ({ magic }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const url = magic.paperTextureUrl;

  useEffect(() => {
    if (!url) {
      setImage(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setImage(img);
    };
    img.onerror = () => {
      if (!cancelled) setImage(null);
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
  }, [url]);

  const {
    paperImageFit,
    paperImageScaleX,
    paperImageScaleY,
    paperImageOffsetX,
    paperImageOffsetY,
    paperWhiteKeyEnabled,
    paperWhiteKeyThreshold,
    paperWhiteKeySoftness,
    paperWhiteKeyEdgeOnly,
  } = magic;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = PREVIEW_W;
    const h = PREVIEW_H;

    // checkerboard = no paper
    const cell = 12;
    for (let y = 0; y < h; y += cell) {
      for (let x = 0; x < w; x += cell) {
        ctx.fillStyle = ((x + y) / cell) % 2 === 0 ? '#2a2f3a' : '#1c2029';
        ctx.fillRect(x, y, cell, cell);
      }
    }
    if (!image) return;

    const rect = computePaperImagePlacement(
      image.naturalWidth || image.width,
      image.naturalHeight || image.height,
      w,
      h,
      {
        fit: paperImageFit,
        scaleX: paperImageScaleX,
        scaleY: paperImageScaleY,
        offsetX: paperImageOffsetX,
        offsetY: paperImageOffsetY,
      },
    );
    const layer = document.createElement('canvas');
    layer.width = w;
    layer.height = h;
    const lctx = layer.getContext('2d', { willReadFrequently: true });
    if (!lctx) return;
    lctx.imageSmoothingEnabled = true;
    lctx.imageSmoothingQuality = 'high';
    lctx.drawImage(image, rect.x, rect.y, rect.width, rect.height);
    if (paperWhiteKeyEnabled) {
      const data = lctx.getImageData(0, 0, w, h);
      applyWhiteBackgroundKey(data.data, w, h, {
        threshold: paperWhiteKeyThreshold,
        softness: paperWhiteKeySoftness,
        edgeOnly: paperWhiteKeyEdgeOnly,
      });
      lctx.putImageData(data, 0, 0);
    }
    ctx.drawImage(layer, 0, 0);

    // image bounds (dashed) when it does not exactly match the sheet
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(229, 169, 60, 0.85)';
    ctx.strokeRect(rect.x + 1, rect.y + 1, rect.width - 2, rect.height - 2);
    ctx.restore();
  }, [
    image,
    paperImageFit,
    paperImageScaleX,
    paperImageScaleY,
    paperImageOffsetX,
    paperImageOffsetY,
    paperWhiteKeyEnabled,
    paperWhiteKeyThreshold,
    paperWhiteKeySoftness,
    paperWhiteKeyEdgeOnly,
  ]);

  return (
    <div className="space-y-1">
      <canvas
        ref={canvasRef}
        width={PREVIEW_W}
        height={PREVIEW_H}
        className="w-full aspect-[14/9] rounded-md border border-white/15 bg-[#1c2029]"
        role="img"
        aria-label="紙画像の配置プレビュー（市松模様は紙のない部分）"
        data-testid="paper-image-preview"
      />
      <p className="text-[10px] text-zinc-500 leading-relaxed">
        枠＝紙（14:9）　点線＝画像の範囲　市松模様＝紙のない部分
      </p>
    </div>
  );
};
