// Minimal type declarations for gifenc 1.0.3 (the package ships none).
// Only the API used by gifExport.ts is declared.
declare module 'gifenc' {
  export type GifencFormat = 'rgb565' | 'rgb444' | 'rgba4444';
  export type GifencPalette = number[][];

  export interface GifencQuantizeOptions {
    format?: GifencFormat;
    oneBitAlpha?: boolean | number;
    clearAlpha?: boolean;
    clearAlphaThreshold?: number;
    clearAlphaColor?: number;
  }

  export function quantize(
    rgba: Uint8Array | Uint8ClampedArray,
    maxColors: number,
    options?: GifencQuantizeOptions,
  ): GifencPalette;

  export function applyPalette(
    rgba: Uint8Array | Uint8ClampedArray,
    palette: GifencPalette,
    format?: GifencFormat,
  ): Uint8Array;

  export interface GifencFrameOptions {
    palette?: GifencPalette;
    first?: boolean;
    transparent?: boolean;
    transparentIndex?: number;
    /** Frame delay in milliseconds (stored as 1/100 s, rounded). */
    delay?: number;
    /** 0 = loop forever, -1 = play once. */
    repeat?: number;
    dispose?: number;
  }

  export interface GifencEncoder {
    writeFrame(
      index: Uint8Array,
      width: number,
      height: number,
      options?: GifencFrameOptions,
    ): void;
    finish(): void;
    bytes(): Uint8Array<ArrayBuffer>;
    bytesView(): Uint8Array;
    reset(): void;
  }

  export function GIFEncoder(options?: {
    auto?: boolean;
    initialCapacity?: number;
  }): GifencEncoder;
}
