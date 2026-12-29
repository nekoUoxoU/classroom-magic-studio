import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Crosshair,
  Eye,
  EyeOff,
  Loader2,
  PackagePlus,
  Replace,
  RotateCcw,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_CANDLE_FLAME_OFFSET,
  DEFAULT_MATERIAL_OVERRIDE,
  MAX_DROOP_DEG,
  REAR_SHELF,
  REAR_SHELF_POSITIONS,
  isAtRearShelfX,
  isOnRearShelf,
  DEFAULT_SLOT_ADJUSTMENT,
  ADJUSTABLE_SLOTS,
  REPLACEMENT_SLOT_INFO,
  CANDLE_FLAME_OFFSET_LIMITS,
  resolveCandleFlameOffset,
  resolveSlotAdjustment,
  evaluateAssetBudget,
  formatBytes,
} from '../studio/assets';
import { BUILTIN_TREE_SPECIES, EXTERIOR_BUILDING_DEFAULTS, type TreeSpeciesOption } from '../studio/exterior';
import type { SlotModelHistory } from '../studio/modelChoice';
import { DESK_DIMENSIONS } from '../studio/presets';
import {
  EXTERIOR_POSITION_RANGE,
  EXTERIOR_SCALE_RANGE,
  MODEL_FILE_ACCEPT,
  type ModelUnitMode,
} from '../studio/modelFiles';
import { NumericSlider } from './NumericSlider';
import type { ModelLoadProgress } from '../three/loaders/modelLoaders';

const LOAD_STAGE_LABEL: Record<ModelLoadProgress['stage'], string> = {
  unzip: 'ZIPを展開中',
  parse: 'モデルを解析中',
  textures: 'テクスチャを読み込み中',
  finish: '仕上げ中',
};

const UNIT_MODE_OPTIONS: Array<{ id: ModelUnitMode; label: string }> = [
  { id: 'auto', label: '自動' },
  { id: 'm', label: 'm' },
  { id: 'cm', label: 'cm' },
];
import type {
  AssetMaterialOverride,
  AssetTransform,
  ImportedAssetMeta,
  PlacedAssetInstance,
  ReplacementSlot,
  SlotReplacementMap,
  ExteriorBuildingSettings,
  SlotAdjustment,
  CandleFlameOffset,
  SlotAdjustmentMap,
} from '../studio/types';

interface AssetManagerPanelProps {
  assets: ImportedAssetMeta[];
  placedInstances: PlacedAssetInstance[];
  slotReplacements: SlotReplacementMap;
  selectedAssetId: string | null;
  selectedInstanceId: string | null;
  isImporting: boolean;
  importError: string | null;
  importProgress?: ModelLoadProgress | null;
  onImportFiles: (files: FileList | File[], options?: { unitMode: ModelUnitMode }) => void;
  onSelectAsset: (assetId: string | null) => void;
  onUpdateAssetMeta: (
    assetId: string,
    patch: Partial<Pick<ImportedAssetMeta, 'author' | 'license' | 'notes'>>,
  ) => void;
  onUpdateAssetMaterial: (
    assetId: string,
    patch: Partial<AssetMaterialOverride>,
  ) => void;
  onResetAssetMaterial: (assetId: string) => void;
  onRemoveAsset: (assetId: string) => void;
  onPlaceInstance: (assetId: string, mode: 'floor' | 'ritualDesk' | 'rearShelf' | 'exterior') => void;
  onSelectInstance: (instanceId: string | null) => void;
  onMoveInstanceOnShelf: (instanceId: string, x: number) => void;
  onUpdateInstanceTransform: (
    instanceId: string,
    patch: Partial<AssetTransform>,
  ) => void;
  onToggleInstanceVisibility: (instanceId: string) => void;
  onFocusInstance: (instanceId: string) => void;
  onRemoveInstance: (instanceId: string) => void;
  onReplaceSlot: (slot: ReplacementSlot, assetId: string | null) => void;
  loadingSlots?: Partial<Record<ReplacementSlot, string>>;
  slotHistory?: SlotModelHistory;
  exteriorBuilding?: ExteriorBuildingSettings;
  onUpdateExteriorBuilding?: (patch: Partial<ExteriorBuildingSettings>) => void;
  /** Trees outside the window: the built-in species, and models imported straight onto them. */
  treeSpeciesId: string;
  onPickTreeSpecies: (species: TreeSpeciesOption) => void;
  isImportingTree: boolean;
  treeImportError: string | null;
  onImportTreeFiles: (files: FileList | File[]) => void;
  slotAdjustments?: SlotAdjustmentMap;
  onAdjustSlot?: (slot: ReplacementSlot, patch: Partial<SlotAdjustment> | null) => void;
  candleFlameOffset?: CandleFlameOffset;
  /** Whether the replacement candle model stands on the built-in saucer. */
  candleSaucer?: boolean;
  onToggleCandleSaucer?: (show: boolean) => void;
  onAdjustCandleFlame?: (patch: Partial<CandleFlameOffset> | null) => void;
}

const SLOT_ORDER: ReplacementSlot[] = [
  'studentDesk',
  'studentChair',
  'candle',
  'chalkboard',
  'window',
  'curtain',
  'exteriorBuilding',
  'exteriorTree',
];

export const AssetManagerPanel: React.FC<AssetManagerPanelProps> = ({
  assets,
  placedInstances,
  slotReplacements,
  selectedAssetId,
  selectedInstanceId,
  isImporting,
  importError,
  importProgress = null,
  onImportFiles,
  onSelectAsset,
  onUpdateAssetMeta,
  onUpdateAssetMaterial,
  onResetAssetMaterial,
  onRemoveAsset,
  onPlaceInstance,
  onSelectInstance,
  onUpdateInstanceTransform,
  onMoveInstanceOnShelf,
  onToggleInstanceVisibility,
  onFocusInstance,
  onRemoveInstance,
  onReplaceSlot,
  loadingSlots,
  slotHistory,
  exteriorBuilding,
  onUpdateExteriorBuilding,
  treeSpeciesId,
  onPickTreeSpecies,
  isImportingTree,
  treeImportError,
  onImportTreeFiles,
  slotAdjustments,
  onAdjustSlot,
  candleFlameOffset,
  candleSaucer = true,
  onToggleCandleSaucer,
  onAdjustCandleFlame,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const treeFileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [unitMode, setUnitMode] = useState<ModelUnitMode>('auto');

  const selectedInstance =
    placedInstances.find((i) => i.id === selectedInstanceId) ?? null;
  const exterior = selectedInstance?.zone === 'exterior';
  const initial = selectedInstance?.initialTransform;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onImportFiles(e.target.files, { unitMode });
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onImportFiles(e.dataTransfer.files, { unitMode });
    }
  };

  const updatePosAxis = (
    inst: PlacedAssetInstance,
    axis: 0 | 1 | 2,
    val: number,
  ) => {
    const next: [number, number, number] = [...inst.transform.position];
    next[axis] = val;
    onUpdateInstanceTransform(inst.id, { position: next });
  };

  const updateRotAxis = (
    inst: PlacedAssetInstance,
    axis: 0 | 1 | 2,
    val: number,
  ) => {
    const next: [number, number, number] = [...inst.transform.rotationDeg];
    next[axis] = val;
    onUpdateInstanceTransform(inst.id, { rotationDeg: next });
  };

  return (
    <div className="space-y-5">
      {/* 1. Upload Zone */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
            <PackagePlus className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
            <span>3Dモデル読み込み (GLB / glTF / FBX)</span>
          </h3>
          <span className="text-[10px] text-zinc-400 font-mono-tabular">
            {assets.length} 件登録
          </span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={MODEL_FILE_ACCEPT}
          onChange={handleFileChange}
          className="hidden"
          aria-label="GLB・glTF・FBX・ZIPのモデルファイルを選択"
        />
        <input
          ref={(el) => {
            folderInputRef.current = el;
            if (el) {
              el.setAttribute('webkitdirectory', '');
              el.setAttribute('directory', '');
            }
          }}
          type="file"
          multiple
          onChange={handleFileChange}
          className="hidden"
          aria-label="モデルとテクスチャが入ったフォルダを選択"
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          className={`rounded-lg border border-dashed p-3 text-center transition-colors ${
            dragOver
              ? 'border-[#e5a93c] bg-[#e5a93c]/10'
              : 'border-white/15 bg-[#171b24]'
          }`}
        >
          <button
            type="button"
            disabled={isImporting}
            onClick={() => fileInputRef.current?.click()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold bg-[#e5a93c] text-zinc-950 rounded-md hover:bg-[#eeb955] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
          >
            {isImporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {isImporting ? 'モデルを読み込み中...' : 'ファイルを選ぶ（GLB / glTF / FBX / ZIP）'}
            </span>
          </button>
          <button
            type="button"
            disabled={isImporting}
            onClick={() => folderInputRef.current?.click()}
            className="w-full mt-1.5 px-3 py-1.5 text-[11px] font-medium bg-[#222836] hover:bg-[#2b3244] text-zinc-100 border border-white/10 rounded-md disabled:opacity-60 transition-colors cursor-pointer"
          >
            フォルダごと選ぶ（テクスチャ込み）
          </button>
          {isImporting && importProgress && (
            <div className="mt-2 space-y-1" aria-live="polite">
              <div className="flex justify-between text-[10px] text-zinc-300">
                <span>{LOAD_STAGE_LABEL[importProgress.stage]}</span>
                <span className="font-mono-tabular">
                  {importProgress.ratio === null ? '' : `${Math.round(importProgress.ratio * 100)}%`}
                </span>
              </div>
              <div className="h-1 rounded bg-white/10 overflow-hidden">
                <div
                  className={`h-full bg-[#e5a93c] transition-[width] ${importProgress.ratio === null ? 'w-1/3 animate-pulse' : ''}`}
                  style={importProgress.ratio === null ? undefined : { width: `${Math.round(importProgress.ratio * 100)}%` }}
                />
              </div>
            </div>
          )}
          <div className="mt-2 flex items-center justify-center gap-1.5 text-[10px] text-zinc-400">
            <span>FBXの単位</span>
            {UNIT_MODE_OPTIONS.map((o) => (
              <button
                key={o.id}
                type="button"
                aria-pressed={unitMode === o.id}
                onClick={() => setUnitMode(o.id)}
                className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                  unitMode === o.id
                    ? 'border-[#e5a93c] text-[#f5ca73] bg-[#e5a93c]/15'
                    : 'border-white/10 text-zinc-300 bg-[#12151c]'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-zinc-400 mt-2 leading-relaxed">
            .glb 推奨。.gltf・.fbx はテクスチャ（.png/.jpg/.tga など）と一緒に選ぶか、フォルダごと・ZIPで読み込めます。Draco圧縮にも対応。
            読み込んだモデルはこのブラウザの中だけに保存され、次に開いたときも使えます（外部には送信されません）。複数のモデルをまとめて選べます。
          </p>
        </div>

        {importError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-rose-500/40 bg-rose-950/35 px-2.5 py-2 text-[11px] text-rose-200"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{importError}</span>
          </div>
        )}
      </section>

      {/* 2. Imported Asset Library */}
      <section className="pt-3 border-t border-white/10 space-y-2.5">
        <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
          <Box className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
          <span>読み込んだモデル一覧</span>
        </h3>

        {assets.length === 0 ? (
          <p className="text-[11px] text-zinc-400 bg-[#171b24] border border-white/8 rounded-md px-3 py-3">
            まだ外部モデルは読み込まれていません。GLB/glTFファイルを追加すると、教室への配置や既存家具との置き換えが行えます。
          </p>
        ) : (
          <div className="space-y-2.5">
            {assets.map((asset) => {
              const isSelected = selectedAssetId === asset.id;
              const budget = evaluateAssetBudget(asset.stats);
              const channels: string[] = [];
              if (asset.stats.pbrChannels.baseColor) channels.push('BaseColor');
              if (asset.stats.pbrChannels.roughness) channels.push('Roughness');
              if (asset.stats.pbrChannels.metalness) channels.push('Metalness');
              if (asset.stats.pbrChannels.normalMap) channels.push('Normal');
              if (asset.stats.pbrChannels.emissiveMap) channels.push('Emissive');

              return (
                <div
                  key={asset.id}
                  className={`rounded-lg border p-2.5 space-y-2.5 transition-colors ${
                    isSelected
                      ? 'bg-[#1a1f2b] border-[#e5a93c]/70'
                      : 'bg-[#171b24] border-white/10'
                  }`}
                >
                  <div className="flex gap-2.5">
                    {/* 3D Preview Thumbnail */}
                    <div className="w-[72px] h-[54px] shrink-0 rounded border border-white/10 bg-[#0d1016] overflow-hidden flex items-center justify-center">
                      {asset.previewUrl ? (
                        <img
                          src={asset.previewUrl}
                          alt={`${asset.name} プレビュー`}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Box className="w-5 h-5 text-zinc-500" aria-hidden="true" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-100 truncate">
                            {asset.name}
                          </div>
                          <div className="text-[10px] text-zinc-400 font-mono-tabular mt-0.5">
                            {asset.format.toUpperCase()} · {formatBytes(asset.fileSizeBytes)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveAsset(asset.id)}
                          aria-label={`モデル「${asset.name}」を削除`}
                          className="p-1 text-zinc-400 hover:text-rose-400 rounded transition-colors cursor-pointer shrink-0"
                          title="モデルをこのブラウザから削除（置換スロットも標準に戻ります）"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="text-[10px] text-zinc-400 font-mono-tabular mt-1">
                        {asset.stats.triangles.toLocaleString()} tris ·{' '}
                        {asset.stats.meshCount} mesh ·{' '}
                        {asset.stats.textureCount} tex
                      </div>
                      <div className="text-[10px] text-zinc-400 truncate mt-0.5">
                        PBR: {channels.length > 0 ? channels.join(' / ') : 'Standard Color'}
                      </div>
                    </div>
                  </div>

                  {budget.level === 'heavy' && (
                    <div className="flex items-center gap-1.5 text-[10px] text-amber-300 bg-amber-950/35 border border-amber-500/30 rounded px-2 py-1">
                      <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>{budget.message}</span>
                    </div>
                  )}

                  {asset.missingTextures && asset.missingTextures.length > 0 && (
                    <div className="flex items-start gap-1.5 text-[10px] text-amber-300 bg-amber-950/35 border border-amber-500/30 rounded px-2 py-1">
                      <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" aria-hidden="true" />
                      <span className="break-all">
                        見つからないテクスチャ {asset.missingTextures.length} 件（白で表示）:{' '}
                        {asset.missingTextures.slice(0, 6).join(', ')}
                        {asset.missingTextures.length > 6 ? ' ほか' : ''}
                      </span>
                    </div>
                  )}

                  {/* Placement + Material/License Expand Controls */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onPlaceInstance(asset.id, 'floor')}
                      className="px-2 py-1.5 text-[11px] font-medium bg-[#222836] hover:bg-[#2b3244] text-zinc-100 border border-white/10 rounded transition-colors whitespace-nowrap cursor-pointer"
                    >
                      床に配置
                    </button>
                    <button
                      type="button"
                      onClick={() => onPlaceInstance(asset.id, 'ritualDesk')}
                      className="px-2 py-1.5 text-[11px] font-medium bg-[#222836] hover:bg-[#2b3244] text-zinc-100 border border-white/10 rounded transition-colors whitespace-nowrap cursor-pointer"
                    >
                      机上に配置
                    </button>
                    <button
                      type="button"
                      onClick={() => onPlaceInstance(asset.id, 'rearShelf')}
                      title="教室後方の棚（生徒ロッカー）の上の、空いている場所に、見やすい大きさ（実寸の1.5倍まで）で置きます"
                      className="px-2 py-1.5 text-[11px] font-medium bg-[#222836] hover:bg-[#2b3244] text-zinc-100 border border-white/10 rounded transition-colors whitespace-nowrap cursor-pointer"
                    >
                      後ろの棚に飾る
                    </button>
                    <button
                      type="button"
                      onClick={() => onPlaceInstance(asset.id, 'exterior')}
                      title="窓の外（校舎の外側）に建物として配置。壁を突き抜けない位置に自動で調整します"
                      className="px-2 py-1.5 text-[11px] font-medium bg-[#222836] hover:bg-[#2b3244] text-zinc-100 border border-white/10 rounded transition-colors whitespace-nowrap cursor-pointer"
                    >
                      屋外に建物として配置
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectAsset(isSelected ? null : asset.id)}
                      aria-expanded={isSelected}
                      className={`col-span-2 flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium border rounded transition-colors whitespace-nowrap cursor-pointer ${
                        isSelected
                          ? 'bg-[#e5a93c]/20 border-[#e5a93c] text-[#f5ca73]'
                          : 'bg-[#12151c] border-white/10 text-zinc-300 hover:text-white'
                      }`}
                    >
                      <Sliders className="w-3 h-3" aria-hidden="true" />
                      <span>材質・情報</span>
                    </button>
                  </div>

                  {/* Expanded Material Overrides & Author/License Info */}
                  {isSelected && (
                    <div className="pt-2.5 border-t border-white/10 space-y-3">
                      {/* Author & License */}
                      <div className="space-y-1.5">
                        <span className="block text-[11px] font-semibold text-zinc-200">
                          作者・ライセンス情報
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          <div>
                            <label
                              htmlFor={`asset-author-${asset.id}`}
                              className="block text-[10px] text-zinc-400 mb-0.5"
                            >
                              作者
                            </label>
                            <input
                              id={`asset-author-${asset.id}`}
                              type="text"
                              value={asset.author}
                              onChange={(e) =>
                                onUpdateAssetMeta(asset.id, { author: e.target.value })
                              }
                              placeholder="作者名"
                              className="w-full bg-[#0d1016] border border-white/12 rounded px-2 py-1 text-[11px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#e5a93c]"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`asset-license-${asset.id}`}
                              className="block text-[10px] text-zinc-400 mb-0.5"
                            >
                              ライセンス
                            </label>
                            <input
                              id={`asset-license-${asset.id}`}
                              type="text"
                              value={asset.license}
                              onChange={(e) =>
                                onUpdateAssetMeta(asset.id, { license: e.target.value })
                              }
                              placeholder="CC-BY / 商用可 など"
                              className="w-full bg-[#0d1016] border border-white/12 rounded px-2 py-1 text-[11px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#e5a93c]"
                            />
                          </div>
                        </div>
                      </div>

                      {/* PBR Material Adjustment */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-zinc-200">
                            PBR マテリアル調整
                          </span>
                          <button
                            type="button"
                            onClick={() => onResetAssetMaterial(asset.id)}
                            className="flex items-center gap-1 text-[10px] text-zinc-400 hover:text-zinc-100 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" aria-hidden="true" />
                            <span>初期化</span>
                          </button>
                        </div>

                        <div className="flex items-center justify-between py-1">
                          <label
                            htmlFor={`mat-tint-${asset.id}`}
                            className="text-[11px] text-zinc-300"
                          >
                            ベースカラー補正
                          </label>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-zinc-400 font-mono-tabular">
                              {asset.materialOverride.colorTint}
                            </span>
                            <input
                              id={`mat-tint-${asset.id}`}
                              type="color"
                              value={asset.materialOverride.colorTint}
                              onChange={(e) =>
                                onUpdateAssetMaterial(asset.id, {
                                  colorTint: e.target.value,
                                })
                              }
                              className="w-6 h-5 bg-transparent border border-white/20 rounded cursor-pointer"
                            />
                          </div>
                        </div>

                        <NumericSlider
                          id={`mat-rough-${asset.id}`}
                          label="Roughness 倍率"
                          decimals={2}
                          unit="x"
                          defaultValue={DEFAULT_MATERIAL_OVERRIDE.roughnessFactor}
                          value={asset.materialOverride.roughnessFactor}
                          min={0}
                          max={2}
                          step={0.05}
                          onChange={(v) =>
                            onUpdateAssetMaterial(asset.id, { roughnessFactor: v })
                          }
                        />
                        <NumericSlider
                          id={`mat-metal-${asset.id}`}
                          label="Metalness 倍率"
                          decimals={2}
                          unit="x"
                          defaultValue={DEFAULT_MATERIAL_OVERRIDE.metalnessFactor}
                          value={asset.materialOverride.metalnessFactor}
                          min={0}
                          max={2}
                          step={0.05}
                          onChange={(v) =>
                            onUpdateAssetMaterial(asset.id, { metalnessFactor: v })
                          }
                        />
                        <NumericSlider
                          id={`mat-normal-${asset.id}`}
                          label="Normal Map 強度"
                          decimals={2}
                          unit="x"
                          defaultValue={DEFAULT_MATERIAL_OVERRIDE.normalScale}
                          value={asset.materialOverride.normalScale}
                          min={0}
                          max={3}
                          step={0.1}
                          onChange={(v) =>
                            onUpdateAssetMaterial(asset.id, { normalScale: v })
                          }
                        />
                        <NumericSlider
                          id={`mat-emissive-${asset.id}`}
                          label="Emissive 強度"
                          decimals={2}
                          unit="x"
                          defaultValue={DEFAULT_MATERIAL_OVERRIDE.emissiveFactor}
                          value={asset.materialOverride.emissiveFactor}
                          min={0}
                          max={3}
                          step={0.1}
                          onChange={(v) =>
                            onUpdateAssetMaterial(asset.id, { emissiveFactor: v })
                          }
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Replace Existing Classroom Objects */}
      <section className="pt-3 border-t border-white/10 space-y-2.5">
        <div>
          <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
            <Replace className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
            <span>既存オブジェクトの置き換え</span>
          </h3>
          <p className="text-[10px] text-zinc-400 mt-1">
            一度使ったモデルはボタンで標準と切り替えられます。向きや大きさの調整はモデルごとに覚えます。
          </p>
          <p className="text-[10px] text-zinc-400 mt-1">
            数値を押すと初期値に戻り、もう一度押すと元の値になります。鉛筆で入力、↑↓キーで微調整（Shift で10倍）できます。
          </p>
        </div>

        <div className="space-y-2">
          {SLOT_ORDER.map((slot) => {
            const info = REPLACEMENT_SLOT_INFO[slot];
            const currentId = slotReplacements[slot] ?? '';
            const loadingId = loadingSlots?.[slot];
            const shownId = loadingId ?? currentId;
            const usedModels = (slotHistory?.[slot] ?? []).flatMap((id) => assets.find((a) => a.id === id) ?? []);
            return (
              <div
                key={slot}
                id={`slot-card-${slot}`}
                className="bg-[#171b24] border border-white/10 rounded-md p-2 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`slot-select-${slot}`}
                    className="text-[11px] font-semibold text-zinc-200"
                  >
                    {info.labelJa}
                  </label>
                  {currentId && (
                    <button
                      type="button"
                      onClick={() => onReplaceSlot(slot, null)}
                      className="text-[10px] text-[#e5a93c] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      標準に戻す
                    </button>
                  )}
                </div>

                {slot === 'exteriorTree' && (
                  <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="標準の木の種類">
                    {BUILTIN_TREE_SPECIES.map((sp) => {
                      const active = !shownId && treeSpeciesId === sp.id;
                      return (
                        <button
                          key={sp.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onPickTreeSpecies(sp)}
                          className={`min-w-0 text-left px-2 py-1.5 rounded border cursor-pointer ${
                            active
                              ? 'border-[#e5a93c] text-[#f5ca73] bg-[#e5a93c]/15'
                              : 'border-white/10 text-zinc-300 bg-[#12151c] hover:bg-[#222836]'
                          }`}
                        >
                          <div className="text-[11px] font-semibold">{sp.labelJa}</div>
                          <div className="text-[10px] text-zinc-400 truncate">{sp.descJa}</div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {usedModels.length > 0 && (
                  <div className="flex flex-wrap gap-1" role="group" aria-label={`${info.labelJa}のモデル`}>
                    {[...(slot === 'exteriorTree' ? [] : [{ id: '', name: '標準' }]), ...usedModels].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={shownId === m.id}
                        onClick={() => onReplaceSlot(slot, m.id || null)}
                        className={`flex items-center gap-1 px-2 py-1 text-[11px] rounded border cursor-pointer ${
                          shownId === m.id
                            ? 'border-[#e5a93c] text-[#f5ca73] bg-[#e5a93c]/15'
                            : 'border-white/10 text-zinc-300 bg-[#12151c] hover:bg-[#222836]'
                        }`}
                      >
                        {loadingId === m.id && <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />}
                        {m.name}
                      </button>
                    ))}
                  </div>
                )}

                <select
                  id={`slot-select-${slot}`}
                  value={shownId}
                  disabled={assets.length === 0 && !currentId}
                  onChange={(e) =>
                    onReplaceSlot(slot, e.target.value ? e.target.value : null)
                  }
                  className="w-full bg-[#0d1016] border border-white/12 rounded px-2 py-1.5 text-[11px] text-zinc-100 focus:outline-none focus:border-[#e5a93c] disabled:opacity-50"
                >
                  <option value="">標準モデル（デフォルト）</option>
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.format.toUpperCase()})
                    </option>
                  ))}
                </select>
                {slot === 'exteriorTree' && (
                  <>
                    <input
                      ref={treeFileInputRef}
                      type="file"
                      accept={MODEL_FILE_ACCEPT}
                      multiple
                      onChange={(e) => {
                        if (e.target.files?.length) onImportTreeFiles(e.target.files);
                        e.target.value = '';
                      }}
                      className="hidden"
                      aria-label="樹木3Dモデルファイルを選択"
                    />
                    <button
                      type="button"
                      onClick={() => treeFileInputRef.current?.click()}
                      disabled={isImportingTree}
                      className="w-full flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] rounded border border-white/10 text-zinc-200 bg-[#12151c] hover:bg-[#222836] cursor-pointer disabled:opacity-50"
                    >
                      {isImportingTree ? (
                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <Upload className="w-3 h-3" aria-hidden="true" />
                      )}
                      <span>木のモデルを追加して使う</span>
                    </button>
                    {treeImportError && (
                      <p className="text-[11px] text-rose-400 leading-snug">{treeImportError}</p>
                    )}
                  </>
                )}
                <p className="text-[10px] text-zinc-400">{info.hint}</p>
                {currentId && onAdjustSlot && ADJUSTABLE_SLOTS.includes(slot) && (() => {
                  const adj = resolveSlotAdjustment(slotAdjustments?.[slot]);
                  return (
                    <div className="pt-1.5 border-t border-white/8 space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] text-zinc-300">向き</span>
                        <div className="flex gap-1">
                          {[0, 90, 180, 270].map((deg) => (
                            <button
                              key={deg}
                              type="button"
                              aria-pressed={adj.rotationDeg === deg}
                              onClick={() => onAdjustSlot(slot, { rotationDeg: deg })}
                              className={`px-1.5 py-0.5 text-[10px] rounded border cursor-pointer ${
                                adj.rotationDeg === deg
                                  ? 'border-[#e5a93c] text-[#f5ca73] bg-[#e5a93c]/15'
                                  : 'border-white/10 text-zinc-300 bg-[#12151c]'
                              }`}
                            >
                              {deg}°
                            </button>
                          ))}
                        </div>
                      </div>
                      <NumericSlider
                        key={`rot-${currentId}`}
                        id={`slot-rot-${slot}`}
                        label="回転（細かく）"
                        decimals={0}
                        unit="°"
                        wrap
                        defaultValue={DEFAULT_SLOT_ADJUSTMENT.rotationDeg}
                        value={adj.rotationDeg}
                        min={0}
                        max={359}
                        step={1}
                        onChange={(v) => onAdjustSlot(slot, { rotationDeg: v })}
                      />
                      <NumericSlider
                        key={`scale-${currentId}`}
                        id={`slot-scale-${slot}`}
                        label="大きさ"
                        decimals={2}
                        unit="x"
                        defaultValue={DEFAULT_SLOT_ADJUSTMENT.scale}
                        value={adj.scale}
                        min={0.25}
                        max={3}
                        step={0.01}
                        onChange={(v) => onAdjustSlot(slot, { scale: v })}
                      />
                      <NumericSlider
                        key={`y-${currentId}`}
                        id={`slot-y-${slot}`}
                        label="高さ"
                        decimals={1}
                        factor={100}
                        unit=" cm"
                        signed
                        defaultValue={DEFAULT_SLOT_ADJUSTMENT.offsetY}
                        value={adj.offsetY}
                        min={-0.5}
                        max={0.5}
                        step={0.01}
                        onChange={(v) => onAdjustSlot(slot, { offsetY: v })}
                      />
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] text-zinc-500">
                          {slot === 'studentDesk'
                            ? '全部の机に同じ調整が入ります。儀式セットは机の天板に乗ったままです。'
                            : '置き換えた全部のモデルに同じ調整が入ります。'}
                        </p>
                        <button
                          type="button"
                          onClick={() => onAdjustSlot(slot, null)}
                          className="text-[10px] text-[#e5a93c] hover:underline whitespace-nowrap cursor-pointer"
                        >
                          調整を戻す
                        </button>
                      </div>
                    </div>
                  );
                })()}
                {slot === 'candle' && currentId && onToggleCandleSaucer && (
                  <div className="pt-1.5 border-t border-white/8 flex items-center justify-between gap-2">
                    <label htmlFor="candle-saucer" className="text-[11px] text-zinc-300 cursor-pointer">
                      受け皿を残す
                    </label>
                    <button
                      id="candle-saucer"
                      type="button"
                      role="switch"
                      aria-checked={candleSaucer}
                      onClick={() => onToggleCandleSaucer(!candleSaucer)}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                        candleSaucer ? 'bg-[#e5a93c] border-[#e5a93c]' : 'bg-zinc-800 border-white/15'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                          candleSaucer ? 'translate-x-4.5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>
                )}
                {slot === 'candle' && currentId && onAdjustCandleFlame && (() => {
                  const f = resolveCandleFlameOffset(candleFlameOffset);
                  const h = CANDLE_FLAME_OFFSET_LIMITS.horizontal;
                  const v = CANDLE_FLAME_OFFSET_LIMITS.vertical;
                  return (
                    <div className="pt-1.5 border-t border-white/8 space-y-1">
                      <span className="text-[11px] text-zinc-300">炎の位置</span>
                      <NumericSlider
                        key={`y-${currentId}`}
                        id="candle-flame-y"
                        label="高さ（上下）"
                        decimals={1}
                        factor={100}
                        unit=" cm"
                        signed
                        defaultValue={DEFAULT_CANDLE_FLAME_OFFSET.y}
                        value={f.y}
                        min={-v}
                        max={v}
                        step={0.001}
                        onChange={(val) => onAdjustCandleFlame({ y: val })}
                      />
                      <NumericSlider
                        key={`x-${currentId}`}
                        id="candle-flame-x"
                        label="左右"
                        decimals={1}
                        factor={100}
                        unit=" cm"
                        signed
                        defaultValue={DEFAULT_CANDLE_FLAME_OFFSET.x}
                        value={f.x}
                        min={-h}
                        max={h}
                        step={0.001}
                        onChange={(val) => onAdjustCandleFlame({ x: val })}
                      />
                      <NumericSlider
                        key={`z-${currentId}`}
                        id="candle-flame-z"
                        label="前後"
                        decimals={1}
                        factor={100}
                        unit=" cm"
                        signed
                        defaultValue={DEFAULT_CANDLE_FLAME_OFFSET.z}
                        value={f.z}
                        min={-h}
                        max={h}
                        step={0.001}
                        onChange={(val) => onAdjustCandleFlame({ z: val })}
                      />
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] text-zinc-500">
                          4本すべての炎・光・煙が一緒に動きます。0 は自動の位置（モデルの上端）です。炎の大きさは「CANDLES」タブの「炎のサイズ」で変えられます。
                        </p>
                        <button
                          type="button"
                          onClick={() => onAdjustCandleFlame(null)}
                          className="text-[10px] text-[#e5a93c] hover:underline whitespace-nowrap cursor-pointer"
                        >
                          位置を戻す
                        </button>
                      </div>
                    </div>
                  );
                })()}
                {slot === 'exteriorBuilding' && currentId && exteriorBuilding && onUpdateExteriorBuilding && (
                  <div className="pt-1.5 border-t border-white/8 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] text-zinc-300">向き</span>
                      <div className="flex gap-1">
                        {[0, 90, 180, 270].map((deg) => (
                          <button
                            key={deg}
                            type="button"
                            aria-pressed={exteriorBuilding.rotationDeg === deg}
                            onClick={() => onUpdateExteriorBuilding({ rotationDeg: deg })}
                            className={`px-1.5 py-0.5 text-[10px] rounded border cursor-pointer ${
                              exteriorBuilding.rotationDeg === deg
                                ? 'border-[#e5a93c] text-[#f5ca73] bg-[#e5a93c]/15'
                                : 'border-white/10 text-zinc-300 bg-[#12151c]'
                            }`}
                          >
                            {deg}°
                          </button>
                        ))}
                      </div>
                    </div>
                    <NumericSlider
                      key={`rot-${currentId}`}
                      id="ext-building-rot"
                      label="回転（細かく）"
                      decimals={0}
                      unit="°"
                      wrap
                      defaultValue={EXTERIOR_BUILDING_DEFAULTS.rotationDeg}
                      value={exteriorBuilding.rotationDeg}
                      min={0}
                      max={359}
                      step={1}
                      onChange={(v) => onUpdateExteriorBuilding({ rotationDeg: v })}
                    />
                    <NumericSlider
                      key={`scale-${currentId}`}
                      id="ext-building-scale"
                      label="大きさ"
                      decimals={2}
                      unit="x"
                      defaultValue={EXTERIOR_BUILDING_DEFAULTS.scale}
                      value={exteriorBuilding.scale}
                      min={0.25}
                      max={4}
                      step={0.05}
                      onChange={(v) => onUpdateExteriorBuilding({ scale: v })}
                    />
                    <NumericSlider
                      key={`x-${currentId}`}
                      id="ext-building-x"
                      label="窓からの距離（+で近く）"
                      decimals={1}
                      unit=" m"
                      defaultValue={EXTERIOR_BUILDING_DEFAULTS.offsetX}
                      value={exteriorBuilding.offsetX}
                      min={-25}
                      max={20}
                      step={0.1}
                      onChange={(v) => onUpdateExteriorBuilding({ offsetX: v })}
                    />
                    <NumericSlider
                      key={`z-${currentId}`}
                      id="ext-building-z"
                      label="左右の位置"
                      decimals={1}
                      unit=" m"
                      defaultValue={EXTERIOR_BUILDING_DEFAULTS.offsetZ}
                      value={exteriorBuilding.offsetZ}
                      min={-30}
                      max={30}
                      step={0.1}
                      onChange={(v) => onUpdateExteriorBuilding({ offsetZ: v })}
                    />
                    <NumericSlider
                      key={`y-${currentId}`}
                      id="ext-building-y"
                      label="高さ"
                      decimals={1}
                      unit=" m"
                      defaultValue={EXTERIOR_BUILDING_DEFAULTS.offsetY}
                      value={exteriorBuilding.offsetY}
                      min={-5}
                      max={10}
                      step={0.1}
                      onChange={(v) => onUpdateExteriorBuilding({ offsetY: v })}
                    />
                    <p className="text-[10px] text-zinc-500">
                      近づけても窓側の壁から0.3m以上外に留まります。
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Placed Scene Instances & Transform Controls */}
      <section className="pt-3 border-t border-white/10 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-zinc-200">
            シーン配置済みモデル
          </h3>
          <span className="text-[10px] text-zinc-400 font-mono-tabular">
            {placedInstances.length} 個
          </span>
        </div>

        {placedInstances.length === 0 ? (
          <p className="text-[11px] text-zinc-400">
            モデル一覧の「床に配置」「机上に配置」「後ろの棚に飾る」「屋外に建物として配置」から追加できます。
          </p>
        ) : (
          <div className="space-y-2">
            {placedInstances.map((inst) => {
              const isSelected = inst.id === selectedInstanceId;
              return (
                <div
                  key={inst.id}
                  className={`flex items-center justify-between gap-1.5 rounded-md border px-2.5 py-1.5 ${
                    isSelected
                      ? 'bg-[#e5a93c]/12 border-[#e5a93c]/70'
                      : 'bg-[#171b24] border-white/10'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectInstance(inst.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="text-[11px] font-medium text-zinc-100 truncate">
                      {inst.zone === 'exterior' && (
                        <span className="mr-1 px-1 rounded bg-sky-900/60 text-sky-200 text-[9px]">屋外</span>
                      )}
                      {inst.label}
                    </div>
                    <div className="text-[10px] text-zinc-400 font-mono-tabular">
                      ({inst.transform.position[0].toFixed(2)},{' '}
                      {inst.transform.position[1].toFixed(2)},{' '}
                      {inst.transform.position[2].toFixed(2)}) ·{' '}
                      {inst.transform.scale.toFixed(2)}x
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onFocusInstance(inst.id)}
                    aria-label={`「${inst.label}」にカメラを合わせる`}
                    title="カメラをモデルにフォーカス"
                    className="p-1 text-zinc-400 hover:text-[#e5a93c] rounded cursor-pointer shrink-0"
                  >
                    <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleInstanceVisibility(inst.id)}
                    aria-label={
                      inst.visible
                        ? `「${inst.label}」を非表示`
                        : `「${inst.label}」を表示`
                    }
                    className="p-1 text-zinc-400 hover:text-white rounded cursor-pointer shrink-0"
                  >
                    {inst.visible ? (
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveInstance(inst.id)}
                    aria-label={`配置「${inst.label}」を削除`}
                    className="p-1 text-zinc-400 hover:text-rose-400 rounded cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}

            {selectedInstance && (
              <div className="bg-[#151922] border border-white/12 rounded-lg p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-zinc-100 truncate">
                    位置・回転・サイズ調整
                  </span>
                  {selectedInstance.zone !== 'exterior' && (
                  <div className="flex gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updatePosAxis(selectedInstance, 1, 0)}
                      className="px-1.5 py-0.5 text-[10px] bg-[#222836] text-zinc-200 rounded hover:bg-[#2c3446] cursor-pointer"
                    >
                      床面
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updatePosAxis(selectedInstance, 1, DESK_DIMENSIONS.height)
                      }
                      className="px-1.5 py-0.5 text-[10px] bg-[#222836] text-zinc-200 rounded hover:bg-[#2c3446] cursor-pointer"
                    >
                      机面
                    </button>
                    <button
                      type="button"
                      onClick={() => updatePosAxis(selectedInstance, 1, REAR_SHELF.topY)}
                      className="px-1.5 py-0.5 text-[10px] bg-[#222836] text-zinc-200 rounded hover:bg-[#2c3446] cursor-pointer"
                    >
                      棚面
                    </button>
                  </div>
                  )}
                </div>
                {selectedInstance.zone === 'exterior' && (
                  <p className="text-[10px] text-zinc-400 leading-relaxed">
                    窓側の壁から0.3m以上外に置かれます（回転・サイズを変えても壁を突き抜けません）。地面の高さは -3.8m です。
                  </p>
                )}

                {isOnRearShelf(selectedInstance) && (
                  <div className="grid grid-cols-2 gap-1" role="group" aria-label="棚の上の飾る場所">
                    {REAR_SHELF_POSITIONS.map((p) => {
                      const active = isAtRearShelfX(selectedInstance, p.x);
                      const taken = placedInstances.some(
                        (i) => i.id !== selectedInstance.id && isAtRearShelfX(i, p.x, 0.25),
                      );
                      return (
                        <button
                          key={p.id}
                          type="button"
                          aria-pressed={active}
                          disabled={taken && !active}
                          title={taken && !active ? '別のモデルが飾られています' : undefined}
                          onClick={() => onMoveInstanceOnShelf(selectedInstance.id, p.x)}
                          className={`min-w-0 text-left px-2 py-1.5 rounded border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                            active
                              ? 'border-[#e5a93c] text-[#f5ca73] bg-[#e5a93c]/15'
                              : 'border-white/10 text-zinc-300 bg-[#12151c] hover:bg-[#222836]'
                          }`}
                        >
                          <div className="text-[11px] font-semibold">{p.label}</div>
                          <div className="text-[10px] text-zinc-400 truncate">{p.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                )}

                <NumericSlider
                  key={`pos-x-${selectedInstance.id}`}
                  id="inst-pos-x"
                  label="位置 X (左右)"
                  decimals={2}
                  unit=" m"
                  defaultValue={initial?.position[0]}
                  value={selectedInstance.transform.position[0]}
                  min={exterior ? EXTERIOR_POSITION_RANGE.x[0] : -4.7}
                  max={exterior ? EXTERIOR_POSITION_RANGE.x[1] : 4.7}
                  step={exterior ? 0.1 : 0.02}
                  onChange={(v) => updatePosAxis(selectedInstance, 0, v)}
                />
                <NumericSlider
                  key={`pos-y-${selectedInstance.id}`}
                  id="inst-pos-y"
                  label="位置 Y (高さ)"
                  decimals={2}
                  unit=" m"
                  defaultValue={initial?.position[1]}
                  value={selectedInstance.transform.position[1]}
                  min={exterior ? EXTERIOR_POSITION_RANGE.y[0] : 0}
                  max={exterior ? EXTERIOR_POSITION_RANGE.y[1] : 2.8}
                  step={exterior ? 0.05 : 0.02}
                  onChange={(v) => updatePosAxis(selectedInstance, 1, v)}
                />
                <NumericSlider
                  key={`pos-z-${selectedInstance.id}`}
                  id="inst-pos-z"
                  label="位置 Z (前後)"
                  decimals={2}
                  unit=" m"
                  defaultValue={initial?.position[2]}
                  value={selectedInstance.transform.position[2]}
                  min={exterior ? EXTERIOR_POSITION_RANGE.z[0] : -6.2}
                  max={exterior ? EXTERIOR_POSITION_RANGE.z[1] : 6.2}
                  step={exterior ? 0.1 : 0.02}
                  onChange={(v) => updatePosAxis(selectedInstance, 2, v)}
                />

                <div className="pt-1.5 border-t border-white/8">
                  <NumericSlider
                    key={`rot-x-${selectedInstance.id}`}
                    id="inst-rot-x"
                    label="回転 X"
                    decimals={0}
                    unit="°"
                    wrap
                    defaultValue={initial?.rotationDeg[0]}
                    value={selectedInstance.transform.rotationDeg[0]}
                    min={-180}
                    max={180}
                    step={1}
                    onChange={(v) => updateRotAxis(selectedInstance, 0, v)}
                  />
                  <NumericSlider
                    key={`rot-y-${selectedInstance.id}`}
                    id="inst-rot-y"
                    label="回転 Y"
                    decimals={0}
                    unit="°"
                    wrap
                    defaultValue={initial?.rotationDeg[1]}
                    value={selectedInstance.transform.rotationDeg[1]}
                    min={-180}
                    max={180}
                    step={1}
                    onChange={(v) => updateRotAxis(selectedInstance, 1, v)}
                  />
                  <NumericSlider
                    key={`rot-z-${selectedInstance.id}`}
                    id="inst-rot-z"
                    label="回転 Z"
                    decimals={0}
                    unit="°"
                    wrap
                    defaultValue={initial?.rotationDeg[2]}
                    value={selectedInstance.transform.rotationDeg[2]}
                    min={-180}
                    max={180}
                    step={1}
                    onChange={(v) => updateRotAxis(selectedInstance, 2, v)}
                  />
                </div>

                {selectedInstance.transform.droopDeg !== undefined && (
                  <div className="pt-1.5 border-t border-white/8">
                    <NumericSlider
                      key={`droop-${selectedInstance.id}`}
                      id="inst-droop"
                      label="花のうつむき"
                      decimals={0}
                      unit="°"
                      defaultValue={initial?.droopDeg}
                      value={selectedInstance.transform.droopDeg}
                      min={0}
                      max={MAX_DROOP_DEG}
                      step={1}
                      onChange={(v) => onUpdateInstanceTransform(selectedInstance.id, { droopDeg: v })}
                    />
                    <NumericSlider
                      key={`flower-light-${selectedInstance.id}`}
                      id="inst-flower-light"
                      label="花に当てる光（花瓶には当たりません）"
                      decimals={0}
                      unit="%"
                      factor={100}
                      defaultValue={initial?.flowerLight}
                      value={selectedInstance.transform.flowerLight ?? 0}
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={(v) => onUpdateInstanceTransform(selectedInstance.id, { flowerLight: v })}
                    />
                  </div>
                )}

                <div className="pt-1.5 border-t border-white/8">
                  <NumericSlider
                    key={`scale-${selectedInstance.id}`}
                    id="inst-scale"
                    label="サイズ (Scale)"
                    decimals={2}
                    unit="x"
                    defaultValue={initial?.scale}
                    value={selectedInstance.transform.scale}
                    min={exterior ? EXTERIOR_SCALE_RANGE[0] : 0.02}
                    max={exterior ? EXTERIOR_SCALE_RANGE[1] : 5.0}
                    step={exterior ? 0.05 : 0.02}
                    onChange={(v) =>
                      onUpdateInstanceTransform(selectedInstance.id, { scale: v })
                    }
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
